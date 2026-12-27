'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const storedApplied=(store,id)=>DesignStorage.get({get:key=>store[key]})[id];
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Studio=require('../lib/Studio');
function fixture(){
 const store={},devices=[{getData:()=>({id:'live'}),getName:()=> 'Keuken',getSettings:()=>({}),getCapabilityValue:()=>1,ip:'192.0.2.1',getAvailable:()=>false}];
 const homey={settings:{get:key=>store[key],set:(key,val)=>{store[key]=val;}},drivers:{getDriver:()=>({getDevices:()=>devices})},clock:{getTimezone:()=> 'Europe/Amsterdam'}};
 const app={homey,getMqttClient:()=>({connected:true}),log(){}};
 devices[0].readPanelInventory=async()=>({info:{id:'live',firmware:'0.3.64',mac:'aa:bb:cc:dd:ee:ff',connectors:[{id:0,type:2},{id:3,type:1},{id:1,type:1}]}});
 const studio=new Studio(app);store.studioState=studio.seed();
 const panel=id=>({id,name:id==='live'?'Keuken':'Oud paneel',count:0,pages:[{id:'home',name:'Home',screen:'home',modules:[],enabled:true}],dirty:false});
 store.studioState.panels=[panel('live'),panel('gone')];
 store.studioApplied={live:{active:true,state:structuredClone(store.studioState)},gone:{active:true,state:structuredClone(store.studioState)}};
 for(const key of ['studioSlots','studioNativePrevious','studioPanelIdentities'])store[key]={live:{keep:true},gone:{address:'192.0.2.2'}};
 return {store,devices,app,studio};
}
test('configuration uses known hardware metadata and distinguishes offline and deleted panels',async()=>{
 const {studio,devices,store,app}=fixture();
 const device=devices[0];
 let reads=0;
 const read=device.readPanelInventory;
 device.readPanelInventory=()=>{reads++;return read();};
 device.configuration=await read();
 const {studioConfiguration}=require('../api');
 app.homey.app={studio};
 const result=await studioConfiguration({homey:app.homey});
 assert.equal(reads,0);
 const live=result.panels.find(p=>p.id==='live');
 assert.equal(live.available,false);
 assert.equal(live.missing,false);
 assert.deepEqual(live.barSlots,[1,3]);
 const gone=result.panels.find(p=>p.id==='gone');
 assert.equal(gone.missing,true);
 assert.equal(gone.ip,'192.0.2.2');
 const before=JSON.stringify(store);
 assert.throws(()=>studio.removeMissingPanel('live'),/nog gekoppeld/);
 assert.equal(JSON.stringify(store),before);
});
test('management defaults periodic switch checks off and updates only a supplied setting',()=>{
 const {studio,store}=fixture();
 assert.equal(studio.configuration().switchSyncPollingEnabled,false);
 const manage={section:'manage',logEnabled:false};
 assert.equal(studio.saveConfiguration({...manage,switchSyncPollingEnabled:true}).switchSyncPollingEnabled,true);
 assert.equal(studio.saveConfiguration(manage).switchSyncPollingEnabled,true);
 assert.throws(()=>studio.saveConfiguration({...manage,logEnabled:true,switchSyncPollingEnabled:'true'}),/schakelaarcontrole/);
 assert.equal(store.logEnabled,false);
 assert.equal(studio.saveConfiguration({...manage,switchSyncPollingEnabled:false}).switchSyncPollingEnabled,false);
});
test('configuration polling reuses saved design metadata and follows a rename or revision change',()=>{
 const {studio,app,store,devices}=fixture();
 const read=app.homey.settings.get;
 let draftReads=0;
 app.homey.settings.get=key=>{
  if(key!=='studioState')return read(key);
  draftReads++;
  return structuredClone(read(key));
 };
 const first=studio.configuration().panels;
 const loaded=draftReads;
 assert.ok(loaded>0);
 assert.deepEqual(studio.configuration().panels,first);
 assert.equal(draftReads,loaded);
 devices[0].getName=()=> 'Nieuwe keuken';
 assert.equal(studio.configuration().panels[0].name,'Nieuwe keuken');
 assert.equal(storedDraft(store).panels[0].name,'Keuken');
 assert.equal(draftReads,loaded);
 studio.renamePanel(devices[0].getData().id,'Nieuwe keuken');
 assert.equal(storedDraft(store).panels[0].name,'Nieuwe keuken');
 const draft=structuredClone(storedDraft(store));
 draft.panels[0].deviceSettings={autoBrightnessEnabled:false};
 studio.sync.writeDraft(draft);
 assert.deepEqual(studio.configuration().panels[0].deviceSettings,{autoBrightnessEnabled:false});
 const reloaded=draftReads;
 studio.configuration();
 assert.equal(draftReads,reloaded);
});
test('explicit hardware diagnostics reads only the selected panel and does not cache the sample',async()=>{
 const {studio,devices}=fixture(),device=devices[0];
 const initial={info:{connectors:[]}};
 device.configuration=initial;
 let reads=0;
 device.readPanelInventory=async()=>{reads++;return {info:{id:'live',firmware:'0.3.266',connectors:[],diagnostics:{cpu0Percent:10}}};};
 const report=await studio.panelHardware('live');
 assert.equal(reads,1);
 assert.equal(report.diagnostics.cpu0Percent,10);
 assert.equal(device.configuration,initial);
});
test('the hardware dialog reads only while visible, including clicks on the button background',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const requests=[],listeners=new Map(),dialogListeners=new Map();
 const content={isConnected:true,setAttribute(){},removeAttribute(){}};
 const refresh={disabled:false,addEventListener(){}};
 const dialog={open:false,querySelector:selector=>selector.includes('content')?content:refresh,
  addEventListener:(event,listener)=>dialogListeners.set(event,listener),showModal(){this.open=true;}};
 const document={hidden:false,getElementById:()=>dialog,
  addEventListener:(event,listener)=>listeners.set(event,listener),
  removeEventListener:event=>listeners.delete(event)};
 const context=vm.createContext({document,studioT:text=>text,esc:text=>String(text),studioError:text=>text,
  studioLanguage:'nl',sharedPanelEditor:null,state:{panels:[{id:'one',name:'One'},{id:'two',name:'Two'}]},
  setTimeout,clearTimeout,localStudioRequest:async(method,route,body)=>{
   requests.push([method,route,body.panelId]);
   return {connectors:[],slotCount:4,initializedDisplays:0,firmware:'0.3.266'};
  }});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/panel-hardware-ui.js'),'utf8'),context);
 const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
 await tick(10000);
 assert.deepEqual(requests,[]);
 listeners.get('click')({target:{closest:()=>({dataset:{panelHardware:'two'}})}});
 await tick(0);
 assert.deepEqual(requests,[['POST','/studio/diagnostics','two']]);
 await tick(5000);
 assert.equal(requests.length,2);
 document.hidden=true;
 listeners.get('visibilitychange')();
 await tick(10000);
 assert.equal(requests.length,2);
 document.hidden=false;
 listeners.get('visibilitychange')();
 await tick(0);
 assert.equal(requests.length,3);
 dialog.open=false;
 dialogListeners.get('close')();
 await tick(10000);
 assert.equal(requests.length,3);
});
test('rear lighting separates older firmware from a temporarily missing status',()=>{
 const context=vm.createContext({document:{addEventListener(){}},studioT:s=>s,DisplayModel:require('../settings/display-model')});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 const render=(firmware,available)=>vm.runInContext(
  `panelId='one';configuration={panels:[{id:'one',firmware:'${firmware}',available:${available}}]};rearLightingView()`,context);
 assert.match(render('0.3.88',true),/Beschikbaar vanaf firmware 0\.3\.89/);
 assert.match(render('0.3.89',true),/nog niet opgehaald/);
 assert.match(render('0.3.89',true),/data-action="check-panels"/);
 assert.doesNotMatch(render('0.3.89',true),/Beschikbaar vanaf/);
 assert.match(render('0.3.89',false),/Maak verbinding/);
});
test('removing a detached panel preserves shared designs and other panels, and retains a recovery snapshot',()=>{
 const {studio,store}=fixture(),before=structuredClone(store);
 const backup=studio.backup.export();assert(backup.data.state.panels.some(p=>p.id==='gone'));
 const result=studio.removeMissingPanel('gone');
 assert.deepEqual(result.state.panels.map(p=>p.id),['live']);
 for(const key of ['screens','modules','palette'])assert.deepEqual(result.state[key],before.studioState[key]);
 for(const key of ['studioApplied','studioSlots','studioNativePrevious','studioPanelIdentities']){
  assert.equal(store[key].gone,undefined);assert.deepEqual(key==='studioApplied'?storedApplied(store,'live'):store[key].live,before[key].live);
 }
 assert.deepEqual(store.studioBeforePanelRemoval.state,before.studioState);
 assert.equal(result.configuration.panels.some(p=>p.id==='gone'),false);
 assert.throws(()=>studio.removeMissingPanel('gone'),/bestaat niet meer/);
});
test('the configuration shows a red missing-panel notice and offers deletion only for detached panels',()=>{
 const context={document:{addEventListener(){}},studioT:s=>s,esc:s=>String(s)};vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 const render=missing=>vm.runInContext(`state={panels:[{id:'one',name:'Keuken'}]};configuration={panels:[{id:'one',missing:${missing},available:false}]};panelAvailabilityView()`,context);
 const missing=render(true);assert.match(missing,/panel-not-found/);assert.match(missing,/Paneel niet gevonden/);assert.match(missing,/data-action="remove-missing-panel"/);
 const offline=render(false);assert.match(offline,/Paneel niet bereikbaar/);assert.doesNotMatch(offline,/data-action="remove-missing-panel"/);
});

test('confirmed removal deletes only the matched Studio device and removes its saved layout',async()=>{
 const {studio,app,store}=fixture();
 const driverId='homey:app:nl.tielemanbeheer.buttonplus.studio:panel_hardware';
 app.homey.manifest={id:'nl.tielemanbeheer.buttonplus.studio'};
 const calls=[];
 app.api={devices:{
  getDevices:async()=>[
   {driverId:'homey:app:other:panel_hardware',data:{id:'live'},id:'unrelated'},
   {driverId,data:{id:'gone'},id:'other-studio-device'},
   {driverId,data:{id:'live'},id:'homey-registry-device'},
  ],
  deleteDevice:async({id})=>calls.push(id),
 }};
 await assert.rejects(studio.removePanel('live',studio.sync.revision()),/nog gekoppeld/);
 assert.deepEqual(calls,[]);
 const result=await studio.removePanel('live',studio.sync.revision(),true);
 assert.deepEqual(calls,['homey-registry-device']);
 assert.deepEqual(result.state.panels.map(panel=>panel.id),['gone']);
 assert.equal(result.configuration.panels.some(panel=>panel.id==='live'),false);
 assert.equal(result.syncRevision,studio.sync.revision());
 assert.equal(store.studioBeforePanelRemoval.panelId,'live');
});

test('a failed Homey device removal leaves the panel layout intact and releases the busy flag',async()=>{
 const {studio,app,store}=fixture();
 app.homey.manifest={id:'nl.tielemanbeheer.buttonplus.studio'};
 app.api={devices:{
  getDevices:async()=>[{driverId:'homey:app:nl.tielemanbeheer.buttonplus.studio:panel_hardware',data:{id:'live'},id:'homey-registry-device'}],
  deleteDevice:async()=>{throw new Error('Permission denied');},
 }};
 const before=structuredClone(store);
 await assert.rejects(studio.removePanel('live',studio.sync.revision(),true),/Permission denied/);
 assert.deepEqual(store,before);
 assert.equal(studio.busy,false);
});

const cardEditors=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)cardEditors.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const folder of cardEditors){
 test(folder+' shows removal directly after editing and waits for confirmation on the named panel',async()=>{
  const read=name=>fs.readFileSync(path.resolve(__dirname,folder,name+'.js'),'utf8');
  const studio=read('studio'),config=read('configuration');
  const p={id:'test',name:'Keuken',pages:[{}],count:0};
  let dialog;
  const ui=vm.createContext({state:{panels:[p]},catalog:{homey:true},panelPresence:()=>({available:false}),
   DevicePages:{navigable:()=>p.pages},panelFirmwareLabel:()=>'',panelPublicationControl:()=>'',
   overviewPreviewPage:()=>p.pages[0],deviceHTML:()=>'',studioTrashIcon:()=>'*',esc:String,
   studioT:(key,fields)=>key.replace(/⟦(\d+)⟧/g,(_,n)=>fields[n]),api:assert.fail,
   modal:(title,name,body,footer)=>{dialog={title,name,body,footer};}});
  vm.runInContext(studio.slice(studio.indexOf('function panelCard('),studio.indexOf('function panelsView(')),ui);
  const html=ui.panelCard(p);
  assert.match(html,/primary open-panel[^]*data-action="remove-panel" data-value="test"[^]*aria-label="Paneel Keuken verwijderen"[^]*Verwijderen<\/button>/);
  assert.doesNotMatch(html,/<details|confirm-remove-panel/);
  const start=config.includes('function panelRemovalDialog(')?'function panelRemovalDialog(':'async function configurationAction(';
  vm.runInContext(config.slice(config.indexOf(start),config.indexOf("case'confirm-remove-panel'"))+'}}',ui);
  await ui.configurationAction('remove-panel',p.id);
  assert.equal(dialog.name,p.name);
  assert.match(dialog.body,/Flows/);
  assert.match(dialog.footer,/data-action="close" autofocus[^]*data-action="confirm-remove-panel" data-value="test"/);
  assert.deepEqual(ui.state.panels,[p]);
 });
}
