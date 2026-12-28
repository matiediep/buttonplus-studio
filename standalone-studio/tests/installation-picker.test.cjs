'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Hue=require('../src/hue-connection.cjs');
const source=fs.readFileSync(require.resolve('../vendor/studio/settings/desktop-homes-ui.js'),'utf8');

/** Exercise the real chooser with a saved but unreachable installation. */
function picker(type,found=[]){
 const calls=[],rows=[],grid={isConnected:true},dialog={open:true};
 const element=tag=>({tag,isConnected:true,append(...items){this.children=items;this.lastElementChild=items.at(-1);},setAttribute(key,value){this[key]=value;},replaceChildren(){}});
 const list={...element(),append(...items){rows.push(...items);}};
 const data={selected:'default',home:'default',homes:[{id:'default',name:'Home'}],
  profiles:[{id:'default',type:'primary',services:[{type,name:'Old',saved:true,online:false}]}]};
 const context={window:{addEventListener(){},desktopStudio:{request:async()=>data}},document:{createElement:element},
  studioPoll(){},studioT:t=>t,controllerConnectionStatus:()=> 'Offline',studioError:t=>t,toast:t=>assert.fail(t),
  modal(){},$:s=>s==='#modal'?dialog:s==='#modal .home-list'?list:element(),startDesktopUsbChoice:t=>calls.push(t),
  api:async(_,path)=>{calls.push(path);return found;}};
 vm.runInNewContext(source+'\nthis.ui=DesktopHomesUI;',context);
 return {rows,calls,open:()=>context.ui.usb(type,null,grid)};
}
for(const type of ['homey','home-assistant','hue'])test(type+' offers the first saved installation and adding another even when offline',async()=>{
 const p=picker(type);
 await p.open();
 const [header,line]=p.rows;
 const [info,choose]=line.children;
 assert.equal(info.tag,'div');
 assert.equal(info.children[0].textContent,'Old');
 assert.match(info.lastElementChild.textContent,/Offline$/);
 assert.equal(choose.tag,'button');
 assert.equal(choose.textContent,'Kiezen');
 assert.equal(choose.className,'primary');
 assert.equal(header.lastElementChild['aria-label'],'Add installation');
 assert.equal(header.lastElementChild.className,'primary');
 assert.ok(!p.calls.includes(type));
 if(type==='hue')assert.ok(p.calls.includes('/desktop/hue/discover'));
});

test('Hue matches the saved Bridge by identity and keeps a replacement at the old IP separate',async()=>{
 const old='0011223344556677',other='0011223344556688';
 const data={hueConnection:{address:'10.0.0.2',secret:'wrapped'}};
 const runtime={data,bridgeProfile:id=>id===old?'default':undefined,persist(){}};
 const secrets={decrypt:()=>JSON.stringify({id:old,address:'10.0.0.2',key:'test'}),encrypt:value=>JSON.parse(value).address};
 const hue=new Hue(runtime,secrets,async(address,registration,inspect)=>{
  const id=address==='10.0.0.2'?other:old;
  if(inspect){assert.equal(registration,null);return {id,result:{name:'Light',bridgeid:id}};}
  assert.equal(registration.id,old);
  return {id,result:{data:[{bridge_id:id}]}};
 });
 hue.browse=async()=>['10.0.0.2','10.0.0.3'];
 const rows=await hue.run('GET','/desktop/hue/discover');
 assert.deepEqual(rows.map(row=>row.profile),[undefined,'default']);
 assert.doesNotMatch(JSON.stringify(rows),/00112233|wrapped/);
 const p=picker('hue',rows);await p.open();
 assert.equal(p.rows[1].children[0].lastElementChild.textContent,'Light · 10.0.0.3');
 assert.equal(p.rows.at(-1).children[0].children[0].lastElementChild.textContent,'10.0.0.2');
 assert.match(p.rows[1].lastElementChild['aria-label'],/10\.0\.0\.3/);
 assert.equal(p.rows.at(-1).children[0].lastElementChild.textContent,'Kiezen');
 assert.equal(p.rows[2].lastElementChild.textContent,'Scan again');
 assert.equal((await hue.run('POST','/desktop/hue/relocate','10.0.0.3')).connected,true);
 assert.equal(data.hueConnection.address,'10.0.0.3');
});
test('wrong Bridge and failed persistence preserve the previous registration',async()=>{
 const id='0000111122223333',address='10.1.1.2';
 const data={hueConnection:{address,secret:'original'}};
 const runtime={data,persist(){throw Error('full');}};
 const secrets={decrypt:()=>JSON.stringify({id,address}),encrypt:()=> 'wrapped'};
 const hue=new Hue(runtime,secrets,async ip=>({id,result:{data:[{bridge_id:ip.endsWith('.4')?id:'other'}]}}));
 for(const ip of ['127.0.0.1','10.1.1.3','10.1.1.4']){
  await assert.rejects(hue.run('POST','/desktop/hue/relocate',ip));
  assert.deepEqual(data.hueConnection,{address,secret:'original'});
 }
});
const panel={address:'192.168.1.9',mac:'10:20:30:ab:cd:ef',id:'abcdef',code:'Ab123'};
test('switches pass only validated one-shot panel information within one home',()=>{
 const {setupIntent}=require('../src/features/homes/SetupIntent.cjs');
 const home={},homes={locate:id=>({home:id==='elsewhere'?{}:home,profile:{type:'primary'}})};
 const command={action:'select',id:'here'};
 for(const type of ['homey','home-assistant','hue']){
  const task={type,action:'pair',panel:{...panel,unknown:'private'}};
  assert.deepEqual(setupIntent(task,homes,command).panel,{...panel,network:''});
  assert.throws(()=>setupIntent(task,homes,{...command,id:'elsewhere'}));
  for(const field of ['code','mac','id','address'])assert.throws(()=>setupIntent({...task,panel:{...panel,[field]:'!'}},homes,command));
 }
});
for(const type of ['homey','home-assistant'])test(type+' network setup checks the physical panel before contacting only its selected controller',async()=>{
 const {pairController}=require('../src/features/panel-connection/PairController.cjs');
 const calls=[];
 const inspected={...panel,kind:'studio',controller:{kind:'unknown'},pairingReady:true};
 const runtime={data:{homeyConnection:{},homeAssistantConnection:{}},panels:{inspectForPair:async()=>inspected},
  homey:{installPanel:async details=>{calls.push(['homey',details.mac]);return {confirmationRequired:true};}},
  homeAssistant:{request:async(method,route,body)=>{assert.equal(route,'/desktop/pair');calls.push(['home-assistant',body.expectedMac]);}}};
 const request={...panel,type,confirm:true};
 await assert.rejects(pairController(runtime,{...request,confirm:false}));
 await assert.rejects(pairController(runtime,{...request,mac:'01:02:03:ab:cd:ef'}));
 inspected.controller.kind='desktop';
 await assert.rejects(pairController(runtime,request));
 assert.equal(runtime.operationBusy,false);
 assert.equal(calls.length,0);
 inspected.controller.kind='unknown';
 assert.equal((await pairController(runtime,request)).confirmationRequired,type==='homey');
 assert.deepEqual(calls,[[type,panel.mac]]);
});
test('a saved HA installation does not restrict a new search to its current URL',async()=>{
 const p=picker('home-assistant',[{name:'Upstairs',url:'http://192.168.1.3:8123'}]);
 await p.open();
 await p.rows.find(row=>row.lastElementChild?.textContent==='Find Home Assistant').lastElementChild.onclick();
 assert.deepEqual(p.calls,['/ha/discover']);
 assert.equal(p.rows.at(-1).children[0].children[0].lastElementChild.textContent,'http://192.168.1.3:8123');
});

for(const type of ['homey','home-assistant','hue'])test(type+' offers another home before asking for credentials and confirms USB continuation',async()=>{
 const rows=[],writes=[],dialog={open:true,append(){}},grid={isConnected:true};
 const elements={'#modal':dialog,'#modal .home-list':{append:item=>rows.push(item)},'#home-back':{},'#saved-cancel':{},'#saved-continue':{}};
 const data={home:'here',selected:'here',profiles:[{id:'here',type:'primary',services:[]}],
  homes:[{id:'here',name:'Chevigny'},{id:'default',name:'Mijn huis',installations:[{type,id:'default'}]}]};
 const context={window:{addEventListener(){},desktopStudio:{request:async(method,route,body)=>{
  assert.equal(route,'/desktop/homes');
  if(method==='GET')return data;
  writes.push(body);
 }}},document:{body:{setAttribute(){},removeAttribute(){}},querySelector(){},
  createElement:()=>({setAttribute(){},append(a,b){this.button=b;}})},
  $:selector=>elements[selector],studioPoll(){},studioT:t=>t,esc:String,modal(){},toast:assert.fail,studioError:String,
  StudioUsb:{isBusy:()=>false},configurationSaving:false,publishingPanelId:null,configurationEdits:new Set(),
  rearLightingDrafts:new Set(),hasPaletteEdits:()=>false,editor:null,designConflictChoice:false,desktopPairBusy:false,
  designRevision:1,lastSavedRevision:1,savePromise:Promise.resolve()};
 const ui=vm.runInNewContext(source+';DesktopHomesUI',context);
 await ui.usb(type,null,grid);
 rows.at(-1).button.onclick();
 assert.equal(writes.length,0);
 await elements['#saved-cancel'].onclick();
 assert.equal(writes.length,0);
 rows.at(-1).button.onclick();
 await elements['#saved-continue'].onclick();
 assert.deepEqual(JSON.parse(JSON.stringify(writes)),[{action:'select',id:'default',expected:'here',intent:{type,action:'usb'}}]);
});
