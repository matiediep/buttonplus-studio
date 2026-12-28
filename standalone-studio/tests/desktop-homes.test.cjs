'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {DesktopHomes}=require('../src/features/homes/DesktopHomes.cjs');
const {HomeSessions}=require('../src/features/homes/HomeSessions.cjs');
const HomeyConnection=require('../src/homey-connection.cjs');

/** Memory-only settings adapter for crash and restart tests. */
function fixture(){
 const files=new Map();
 const storage={
  existsSync:file=>files.has(file),readFileSync:file=>files.get(file),writeFileSync:(file,value)=>files.set(file,value),
  renameSync:(temp,file)=>{files.set(file,files.get(temp));files.delete(temp);},
 };
 const restart=()=>new DesktopHomes('/original','Mijn huis',storage);
 const homes=restart();
 const apply=command=>homes.commit(homes.plan({expected:homes.data.selected,...command}));
 return {storage,restart,homes,apply};
}

test('the original installation stays in place and the chosen home survives restart',()=>{
 const {homes,apply,restart}=fixture();
 assert.equal(homes.locate().directory,'/original');
 apply({action:'rename-home',name:'Diepenveen'});
 apply({action:'home',name:'Chevigny'});
 assert.equal(restart().locate().home.name,'Chevigny');
 assert.match(homes.locate().directory,/^\/original\/installations\/[0-9a-f-]{36}$/);
 apply({action:'select',id:'default'});
 assert.equal(homes.locate().home.name,'Diepenveen');
 assert.equal(homes.locate().directory,'/original');
});

test('reject unknown addresses as IDs, duplicate names, stale edits and failed writes',()=>{
 const {homes,apply,storage,restart}=fixture();
 assert.throws(()=>apply({action:'select',id:'../elsewhere'}));
 assert.throws(()=>apply({action:'home',name:' mijn Huis '}));
 assert.throws(()=>apply({action:'add',type:'../homey',name:'bad'}));
 assert.throws(()=>apply({action:'rename-home',name:'bad',expected:'old'}));
 storage.renameSync=()=>{throw new Error('disk full');};
 assert.throws(()=>apply({action:'home',name:'New'}),/disk full/);
 assert.deepEqual(restart().data,homes.data);
});

for(const type of ['homey','home-assistant','hue']){
 test(type+' remembers independent identities, rejects accidental replacement and keeps addresses private',()=>{
  const {homes,apply,restart}=fixture();
  homes.identify('default',type,'first');
  apply({action:'add',type,name:'Boven'});
  const next=homes.data.selected;
  assert.throws(()=>homes.identify(next,type,'first'),/already saved/);
  homes.identify(next,type,'second');
  assert.throws(()=>homes.identify(next,type,'other'),/different installation/);
  apply({action:'home',name:'Chevigny'});
  assert.throws(()=>homes.identify(homes.data.selected,type,'first'),/already saved/);
  homes.identify(homes.data.selected,type,'third');
  assert.equal(restart().locate(next).profile.identities[type],'second');
  assert.doesNotMatch(JSON.stringify(homes.overview(new Map())),/Boven|first|second|third/);
 });
}

test('two Homeys with the same LAN address never share a draft or grant',async()=>{
 const {homes,apply}=fixture();
 const url='buttonplus-studio://192.168.1.1:443/'+'1'.repeat(48)+'?api=2';
 const connect=async id=>{
  const selected=homes.data.selected;
  const runtime={data:{},persist(){},identifyInstallation:(type,key)=>homes.identify(selected,type,key)};
  const adapter=new HomeyConnection(runtime);
  adapter.request=async()=>({token:'grant-'+id,controllerId:id});
  adapter.load=async()=>({});
  await adapter.connect(url);
  return runtime;
 };
 const first=await connect('first');
 first.data.homeyDraft={state:'private'};
 await assert.rejects(connect('second'),/different installation/);
 apply({action:'home',name:'Chevigny'});
 const second=await connect('second');
 assert.equal(first.data.homeyConnection.address,second.data.homeyConnection.address);
 assert.equal(first.data.homeyConnection.token,'grant-first');
 assert.equal(second.data.homeyDraft,undefined);
});

/** Track active per-home controllers without opening a network listener. */
function pool(homes){
 const active=new Set(),reads=[];
 const create=async directory=>{
  return {directory,firmware:{},data:{state:{panels:[]},homeyConnection:{token:'private'},
   homeySnapshot:{state:{panels:[{id:'btn_123456',name:'Keuken'}]}}},
   homey:{status:{connected:true},load:async()=>reads.push(directory)},
   homeAssistant:{},hue:{},log(){},
   async start(){assert(!active.has(directory));active.add(directory);},
   async close(){active.delete(directory);},
  };
 };
 return {sessions:new HomeSessions(homes,{},create),active,reads};
}
test('all installations run together, with one overview scoped to the current home',async t=>{
 const {homes}=fixture(),{sessions,active,reads}=pool(homes);
 t.after(()=>sessions.close());
 await sessions.start();
 const change=command=>sessions.change({expected:homes.data.selected,...command});
 const first=sessions.current;
 for(const type of ['homey','home-assistant','hue'])await change({action:'add',type,name:'Boven'});
 assert.equal(active.size,4);
 assert(reads.includes('/original'));
 const result=homes.overview(sessions.sessions);
 assert.equal(result.profiles.flatMap(p=>p.panels).length,3);
 assert.equal(new Set(result.profiles.map(p=>p.id)).size,4);
 assert.doesNotMatch(JSON.stringify(result),/private|\/original/);
 await change({action:'select',id:'default'});
 assert.equal(sessions.current,first);
 first.operationBusy=true;
 await assert.rejects(change({action:'home',name:'Chevigny'}),/Wait/);
 first.operationBusy=false;
 await change({action:'home',name:'Chevigny'});
 assert.equal(active.size,1);
 assert(!active.has('/original'));
 await change({action:'select',id:'default'});
 assert.equal(active.size,4);
});
test('failed home activation restores the original connections',async t=>{
 const {homes,storage}=fixture(),{sessions,active}=pool(homes);
 t.after(()=>sessions.close());
 await sessions.start();
 storage.renameSync=()=>{throw new Error('disk full');};
 await assert.rejects(sessions.change({action:'home',expected:'default',name:'New'}),/disk full/);
 assert.deepEqual([...active],['/original']);
 assert.equal(sessions.current.directory,'/original');
});

test('the first HA request on each socket verifies ownership before sharing data',async t=>{
 const {WebSocketServer}=require('ws');
 const {HomeAssistantConnection}=require('../src/home-assistant-link.cjs');
 const server=new WebSocketServer({host:'127.0.0.1',port:0});
 await require('node:events').once(server,'listening');
 t.after(()=>server.close());
 const calls=[];
 let identity='first';
 server.on('connection',ws=>{
  ws.send(JSON.stringify({type:'auth_required'}));
  ws.on('message',raw=>{
   const request=JSON.parse(raw);
   if(request.type==='auth')return ws.send(JSON.stringify({type:'auth_ok'}));
   calls.push(request.route);
   const result=request.route==='/studio/controller/identity'?{kind:'home-assistant',id:identity}:{panels:[]};
   ws.send(JSON.stringify({type:'result',id:request.id,success:true,result}));
  });
 });
 const {homes}=fixture();
 const runtime={data:{},persist(){},identifyInstallation:(type,key)=>homes.identify('default',type,key)};
 const client=new HomeAssistantConnection(runtime,{encrypt:async()=>'protected',decrypt:async()=>'fixture'});
 await client.link('http://127.0.0.1:'+server.address().port,'fixture');
 assert.deepEqual(calls,['/studio/controller/identity','/studio/configuration','/ha/controller/link']);
 identity='second';
 await assert.rejects(client.refresh(),/different installation/);
 await assert.rejects(client.request('POST','/studio/panel/remove',{}),/different installation/);
 assert.deepEqual(calls.slice(3),['/studio/controller/identity','/studio/controller/identity']);
});

test('Hue registration for another profile never overwrites an existing Bridge',async()=>{
 const HueConnection=require('../src/hue-connection.cjs');
 const {homes,apply}=fixture();
 const id='1234567890abcdef';
 homes.identify('default','hue',id);
 apply({action:'add',type:'hue',name:'Boven'});
 const runtime={data:{},identifyInstallation:(type,key)=>homes.identify(homes.data.selected,type,key)};
 const hue=new HueConnection(runtime,{encrypt:async()=>'wrapped'},async()=>({id,result:[{success:{username:'a'.repeat(20)}}]}));
 await assert.rejects(hue.run('POST','/desktop/hue/link','192.168.1.2'),/already saved/);
 assert.equal(runtime.data.hueConnection,undefined);
});

test('only untouched newly added entries can be cancelled',async t=>{
 const {homes}=fixture();
 const create=async()=>({data:{state:{panels:[]}},homey:{status:{}},homeAssistant:{},hue:{},firmware:{},async start(){},async close(){}});
 const sessions=new HomeSessions(homes,{},create);
 await sessions.start();
 t.after(()=>sessions.close());
 const change=command=>sessions.change({expected:homes.data.selected,...command});
 await assert.rejects(change({action:'cancel-empty'}));
 await change({action:'home',name:'Nieuw'});
 assert.equal(sessions.canCancel,false);
 await assert.rejects(change({action:'cancel-empty'}));
 await change({action:'remove-home',id:homes.data.selected});
 await change({action:'add',type:'homey',name:'Nieuw'});
 assert.equal(sessions.canCancel,true);
 await change({action:'cancel-empty'});
 assert.equal(homes.data.selected,'default');
 assert.equal(sessions.sessions.size,1);
 await change({action:'add',name:'Tweede',type:'hue'});
 sessions.current.data.state.panels.push({id:'123456'});
 await assert.rejects(change({action:'cancel-empty'}));
});

test('background reads do not block switches, writes and firmware updates do',()=>{
 for(const route of ['/studio/mqtt/preview','/studio/editor/devices','/studio/live/values','/studio/firmware/releases'])
  assert.equal(HomeSessions.blocksSwitch('POST',route,{action:'state'}),false);
 for(const route of ['/studio/state','/studio/deploy/start','/desktop/pair','/studio/firmware/releases'])
  assert.equal(HomeSessions.blocksSwitch('POST',route,{action:'install'}),true);
});

test('USB installation choices stay inside the dialog even with another list behind it',async()=>{
 const vm=require('node:vm');
 const source=require('node:fs').readFileSync(__dirname+'/../vendor/studio/settings/desktop-homes-ui.js','utf8');
 const background=[],dialog=[],calls=[];
 const grid={isConnected:true},back={};
 const elements={'#modal':{open:true},'#modal .home-list':{append:item=>dialog.push(item)},'.home-list':{append:item=>background.push(item)},'#home-back':back};
 const profiles=['default','second'].map(id=>({id,services:[{type:'homey',name:id,saved:true}]}));
 const data={selected:'second',home:'default',homes:[{id:'default',name:'House'}],profiles};
 const context={window:{addEventListener(){},desktopStudio:{request:async()=>data}},
  studioT:value=>value,studioPoll(){},controllerConnectionStatus:()=>'',modal(){},
  document:{createElement:()=>({setAttribute(){},append(first,button){this.name=first.name||first.textContent;this.button=button;}})},
  $:selector=>elements[selector],startDesktopUsbChoice:(type,panel)=>calls.push([type,panel]),
  toast:assert.fail,studioError:value=>value};
 const ui=vm.runInNewContext(source+';DesktopHomesUI',context);
 const panel={name:'Keuken'};
 await ui.usb('homey',panel,grid);
 assert.deepEqual(dialog.map(row=>row.name),['Koppelingen','default','second']);
 assert.deepEqual(background,[]);
 dialog[2].button.onclick();
 assert.deepEqual(calls,[['homey',panel]]);
 data.profiles=[profiles[1]];
 await ui.usb('homey',panel,grid);
 assert.equal(calls.length,1);
 assert.deepEqual(dialog.slice(-2).map(row=>row.name),['Koppelingen','second']);
 dialog.at(-1).button.onclick();
 assert.equal(calls.length,2);
});

test('the home selector uses home IDs, keeps add and remove inside settings and restores selection on failure',async()=>{
 const vm=require('node:vm');
 const source=require('node:fs').readFileSync(__dirname+'/../vendor/studio/settings/desktop-homes-ui.js','utf8');
 const data={selected:'extra',home:'second',homes:[{id:'default',name:'A & B'},{id:'second',name:'<Other>'}],
  profiles:[{id:'second',services:[]},{id:'extra',services:[]}]};
 const calls=[],errors=[];
 let controls;
 const crumb={replaceWith(group){controls=group.children;}};
 let icons,confirmation,createHome;
 const back={focus(){},before(button){createHome=button;}},remove={},list={append(){}};
 const element=()=>({after(...items){icons=items;},setAttribute(){},removeAttribute(){},append(...children){this.children=children;},add(item){(this.options??=[]).push(item);}});
 const body=element();
 const context={window:{addEventListener(){},desktopStudio:{request:async(method,route,command)=>{
  if(method==='GET')return data;
  calls.push(command);throw Error('offline');
 }}},document:{body,createElement:element,querySelector:()=>null,querySelectorAll:()=>[]},
 Option:class{constructor(label,id){this.label=label;this.value=id;}},pageGear:()=>'<svg/>',
 studioPoll(){},homeyReady:true,studioAutoQuickStart:false,view:'panels',studioT:t=>t,studioError:t=>t,toast:t=>errors.push(t),
 studioTrashIcon:()=>'<svg/>',esc:s=>s,modal(title,name){confirmation={title,name};},
 $:selector=>({'#home-back':back,'#home-remove':remove,'#modal .home-list':list}[selector])||(selector.includes('.home-link')?crumb:selector==='#modal'?{}:selector==='#home-picker'?controls[0]:null),
 StudioUsb:{isBusy:()=>false},configurationSaving:false,publishingPanelId:null,configurationEdits:new Set(),
 rearLightingDrafts:new Set(),hasPaletteEdits:()=>false,editor:null,designConflictChoice:null,desktopPairBusy:false,
 designRevision:0,lastSavedRevision:0,savePromise:Promise.resolve()};
 const ui=vm.runInNewContext(source+';DesktopHomesUI',context);
 await ui.refresh();
 assert.equal(controls.length,2);
 const [select,settings]=controls;
 assert.equal(select.value,'second');
 assert.deepEqual(select.options.map(item=>item.label),['A & B','<Other>']);
 assert.equal(settings.title,'Manage home');
 select.onchange();assert.equal(calls.length,0);
 select.value='default';select.onchange();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual({...calls[0]},{expected:'extra',action:'select',id:'default'});
 assert.deepEqual(errors,['offline']);assert.equal(select.value,'second');assert.equal(body.inert,false);
 settings.onclick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(icons.length,1);
 assert.equal(createHome.className,'primary home-create');
 assert.deepEqual(createHome.children,['Add a new home']);
 assert.match(createHome.innerHTML,/<svg/);
 assert.equal(icons[0].title,'Remove home');
 icons[0].onclick();
 assert.deepEqual(confirmation,{title:'Remove home',name:'<Other>'});
 back.onclick();
 assert.equal(calls.length,1);
 icons[0].onclick();
 await remove.onclick();
 assert.deepEqual({...calls[1]},{action:'remove-home',id:'second',expected:'extra'});
 data.homes.shift();
 back.onclick();
 assert.equal(icons[0].disabled,true);
});

test('closing a home cancels a pending Homey read without cancelling a write',async()=>{
 const {homes}=fixture(),{sessions}=pool(homes);
 await sessions.start();
 const runtime=sessions.current;
 const homey=new HomeyConnection(runtime);
 const deadline=AbortSignal.timeout(10000);
 let writing;
 homey.request=async(_,body,token,config,signal)=>{
  if(body.method==='POST'){writing=signal;return {};}
  return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 };
 await homey.call('POST','/studio/state',{},deadline);
 runtime.homeReading=homey.call('GET','/studio/status',{},deadline);
 await sessions.close();
 await assert.rejects(runtime.homeReading,/Homey reageert niet/);
 assert.equal(writing.aborted,false);
});

test('switching to an empty home keeps Panels open without restarting Quick Start',async()=>{
 const source=require('node:fs').readFileSync(__dirname+'/../vendor/studio/settings/desktop-homes-ui.js','utf8');
 const context={window:{addEventListener(){},desktopStudio:{request:async()=>({intent:{action:'overview'},profiles:[{panels:[]}]})}},
  studioPoll(){},homeyReady:true,studioAutoQuickStart:true,studioInitialViewPending:true,view:'info',
  $:()=>null,document:{querySelectorAll:()=>[]},render(){},queueMicrotask,toast:assert.fail,studioError:value=>value};
 const ui=require('node:vm').runInNewContext(source+';DesktopHomesUI',context);
 await ui.refresh();
 assert.equal(context.view,'panels');
 assert.equal(context.studioAutoQuickStart,false);
 assert.equal(context.studioInitialViewPending,false);
});

test('removing the original home from an extra installation stops all its sessions and keeps the remaining home after restart',async t=>{
 const {homes,restart}=fixture(),{sessions,active}=pool(homes);
 t.after(()=>sessions.close());
 await sessions.start();
 const change=command=>sessions.change({expected:homes.data.selected,...command});
 await assert.rejects(change({action:'remove-home',id:'default'}));
 await change({action:'home',name:'Second'});
 const second=homes.data.selected;
 await change({action:'select',id:'default'});
 await change({action:'add',name:'Extra',type:'hue'});
 homes.identify(homes.data.selected,'hue','bridge');
 await assert.rejects(change({action:'remove-home',id:second}));
 await assert.rejects(change({action:'remove-home',id:'default',expected:'default'}));
 sessions.current.operationBusy=true;
 await assert.rejects(change({action:'remove-home',id:'default'}));
 sessions.current.operationBusy=false;
 await change({action:'remove-home',id:'default'});
 assert.deepEqual([...active],['/original/installations/'+second]);
 assert.equal(restart().locate().home.name,'Second');
 assert.throws(()=>restart().locate('default'));
 assert.equal(restart().data.homes.length,1);
 await assert.rejects(change({action:'remove-home',id:second}));
 homes.identify(second,'hue','bridge');
});

test('failed removal restores the selected home and its connections',async t=>{
 const {homes,storage,restart}=fixture(),{sessions,active}=pool(homes);
 t.after(()=>sessions.close());
 await sessions.start();
 await sessions.change({action:'home',name:'Second',expected:'default'});
 const id=homes.data.selected;
 storage.renameSync=()=>{throw Error('disk full');};
 await assert.rejects(sessions.change({action:'remove-home',id,expected:id}),/disk full/);
 assert.equal(restart().data.homes.length,2);
 assert.equal(sessions.current.directory,restart().locate().directory);
 assert.deepEqual([...active],[sessions.current.directory]);
});

test('a physical Homey survives reinstall, address change and restart without sharing another home',async()=>{
 const {homes,apply,restart}=fixture();
 const hub='a'.repeat(24),other='b'.repeat(24);
 const id=homes.data.selected;
 assert.equal(homes.identifyHomey(id,'before',hub),true);
 assert.equal(restart().identifyHomey(id,'after',hub),true);
 assert.throws(()=>homes.identifyHomey(id,'before',other,true),/different installation/);
 assert.throws(()=>homes.identifyHomey(id,'before','bad'),/matching installation/);
 apply({action:'home',name:'Second'});
 assert.throws(()=>homes.identifyHomey(homes.data.selected,'after',hub),/already saved/);
 assert.equal(homes.identifyHomey(homes.data.selected,'second',other),true);
});

test('legacy Homey asks once only after the installation changed and keeps the original on cancel',async()=>{
 const {homes,restart}=fixture();
 const id=homes.data.selected,hub='a'.repeat(24);
 homes.identify(id,'homey','original');
 const old={controllerId:'original',address:'192.0.2.1'};
 const draft={state:'private'};
 const runtime={data:{homeyConnection:old,homeyDraft:draft},persist(){},async start(){},async close(){}};
 const sessions=new HomeSessions(homes,{},async()=>runtime);
 await sessions.open(id);
 const client=new HomeyConnection(runtime);
 const link=address=>'buttonplus-studio://'+address+':443/'+'1'.repeat(48)+'?api=2';
 let controllerId='reinstalled',answer=false,questions=0;
 sessions.confirmLegacyHomey=()=>{questions++;return answer;};
 client.request=async()=>({token:'grant',controllerId,homeyId:hub});
 client.load=async()=>({});
 await assert.rejects(client.connect(link(old.address)),/cancelled/);
 assert.equal(runtime.data.homeyConnection,old);
 assert.equal(restart().locate().profile.homeyId,undefined);
 answer=true;
 await client.connect(link(old.address));
 assert.equal(restart().locate().profile.homeyId,hub);
 controllerId='third';
 await client.connect(link('192.0.2.2'));
 assert.equal(questions,2);
 assert.equal(runtime.data.homeyConnection.controllerId,'third');
 assert.equal(runtime.data.homeyConnection.address,'192.0.2.2');
 assert.equal(runtime.data.homeyDraft,draft);
 await new HomeSessions(restart(),{},async()=>runtime).open(id);
 client.request=async()=>({token:'invalid',controllerId:'third',homeyId:'b'.repeat(24)});
 await assert.rejects(client.connect(link('192.0.2.2')),/different installation/);
 assert.equal(runtime.data.homeyConnection.token,'grant');
 assert.equal(questions,2);
});

test('a still recognised installation can pin its Homey without another question',()=>{
 const {homes,restart}=fixture();
 homes.identify('default','homey','original');
 assert.equal(homes.identifyHomey('default','original','c'.repeat(24)),true);
 assert.equal(restart().identifyHomey('default','reinstalled','c'.repeat(24)),true);
});

for(const type of ['homey','home-assistant','hue'])test(type+' redirects verified duplicates without moving credentials or changing homes',()=>{
 const {homes,apply}=fixture();
 const {setupIntent}=require('../src/features/homes/SetupIntent.cjs');
 const identify=(id,key)=>type==='homey'?homes.identifyHomey(id,key,key.repeat(24)):homes.identify(id,type,key.repeat(24));
 identify('default','a');
 apply({action:'home',name:'Chevigny'});
 const current=homes.data.selected;
 identify(current,'b');
 const before=structuredClone(homes.data);
 assert.throws(()=>identify(current,'a'),error=>{
  assert.deepEqual(error.match,{id:'default',type,home:'default'});
  return true;
 });
 assert.deepEqual(homes.data,before);
 const summary=homes.overview(new Map()).homes[0];
 assert.deepEqual(summary.installations,[{id:'default',type}]);
 assert.ok(!JSON.stringify(summary).includes('a'.repeat(24)));
 const command={action:'select',id:'default'};
 const task={type,action:'usb'};
 assert.deepEqual(setupIntent({...task,token:'never pass'},homes,command),task);
 for(const extra of [{panel:{}},{address:'10.0.0.4'},{type:'desktop'},{action:'pair'}])
  assert.throws(()=>setupIntent({...task,...extra},homes,command),/Invalid home/);
});

test('opening a home completes an interrupted HA disconnect while Homey stays offline',async()=>{
 const {homes,restart}=fixture();
 const {HomeAssistantConnection}=require('../src/home-assistant-link.cjs');
 const secrets={encrypt:value=>Buffer.from(value).toString('base64'),decrypt:value=>Buffer.from(value,'base64').toString()};
 const data={homeyConnection:{controllerId:'hub'},homeAssistantConnection:{token:'old'},
  studioPeerLink:{fingerprint:JSON.stringify(['hub','ha']),encrypted:secrets.encrypt(JSON.stringify({grant:'a'.repeat(32)})),
   revocation:{homey:false,assistant:true}}};
 let attempts=0;
 const r={data,homey:{async call(){attempts++;throw new Error('offline');}},persist(){},async start(){},async close(){}};
 r.homeAssistant=new HomeAssistantConnection(r,secrets);
 const sessions=new HomeSessions(homes,secrets,async()=>r);
 await sessions.start();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(attempts,1);
 assert.equal(data.homeAssistantConnection,undefined);
 assert.equal(data.studioPeerLink,undefined);
 assert.equal(data.pendingPeerRevocations[0].homey,true);
 assert.equal(data.pendingPeerRevocations[0].assistant,false);
 assert.deepEqual(restart().locate().profile.identities,{homey:'hub'});
 assert.equal(r.homeAssistant.status().connected,false);
});
