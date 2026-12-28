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
test('removing a detached panel preserves shared designs and other panels, without making a recovery snapshot',()=>{
 const {studio,store}=fixture(),before=structuredClone(store);
 const backup=studio.backup.export();assert(backup.data.state.panels.some(p=>p.id==='gone'));
 const result=studio.removeMissingPanel('gone');
 assert.deepEqual(result.state.panels.map(p=>p.id),['live']);
 for(const key of ['screens','modules','palette'])assert.deepEqual(result.state[key],before.studioState[key]);
 for(const key of ['studioApplied','studioSlots','studioNativePrevious','studioPanelIdentities']){
  assert.equal(store[key].gone,undefined);assert.deepEqual(key==='studioApplied'?storedApplied(store,'live'):store[key].live,before[key].live);
 }
 assert.equal(store.studioBeforePanelRemoval,undefined);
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

test('a stale Desktop cannot delete a paired Homey device or its design',async()=>{
 const {studio,store,app}=fixture();
 const before=structuredClone(store);
 app.homey.app={studio};
 const {studioRemovePanel}=require('../api');
 await assert.rejects(studioRemovePanel({homey:app.homey,body:{panelId:'live',expectedRevision:studio.sync.revision(),detachHomey:true}}),/nog gekoppeld/);
 assert.deepEqual(store,before);
});

test('Homey deletion changes the revision, removes only the target and creates no recovery copy',()=>{
 const {studio,store,devices}=fixture();
 const revision=studio.sync.revision();
 store.studioDesktopHandoverDrafts={live:{name:'First'},gone:{name:'Other'}};
 store.studioStarterMigration195={live:{completed:true},gone:{completed:true}};
 studio.panelDeleted('live');
 assert.equal(studio.sync.revision(),revision);
 devices[0].deleted=true;
 studio.panelDeleted('live');
 assert.notEqual(studio.sync.revision(),revision);
 assert.throws(()=>studio.sync.check(revision),/elders gewijzigd/);
 assert.deepEqual(storedDraft(store).panels.map(panel=>panel.id),['gone']);
 assert.equal(storedApplied(store,'live'),undefined);
 assert.ok(storedApplied(store,'gone'));
 assert.deepEqual(require('../lib/StudioImageStore').read(studio.homey.settings,'studioDesktopHandoverDrafts'),{gone:{name:'Other'}});
 assert.deepEqual(store.studioStarterMigration195,{gone:{completed:true}});
 assert.equal(store.studioBeforePanelRemoval,undefined);
 const after=studio.sync.revision();
 studio.panelDeleted('live');
 assert.equal(studio.sync.revision(),after);
});

test('a pending Homey deletion waits for placement and never deletes a replacement',()=>{
 const {studio,store,app,devices}=fixture();
 let resume;
 app.homey.setTimeout=callback=>{resume=callback;};
 devices[0].deleted=true;
 studio.busy=true;
 studio.panelDeleted('live');
 studio.busy=false;
 devices[0].deleted=false;
 resume();
 assert.equal(storedDraft(store).panels.length,2);
 devices[0].deleted=true;
 studio.busy=true;
 studio.panelDeleted('live');
 studio.busy=false;
 resume();
 assert.equal(storedDraft(store).panels.length,1);
});

for(const desktop of [false,true])test('Homey trash shows instructions and a safe link without sending a delete request in '+(desktop?'Desktop':'Homey'),async()=>{
 let dialog;
 const context={document:{addEventListener(){}},studioT:s=>s,esc:String,modal:(...args)=>{dialog=args;},
  catalog:{homey:true},state:{panels:[{id:'p',name:'Kitchen'}]},api:()=>assert.fail('unexpected API request')};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,desktop?'../../standalone-studio/vendor/studio/settings/configuration.js':'../settings/configuration.js'),'utf8'),context);
 vm.runInContext('configuration={panels:[{id:"p",missing:false,available:false}],homeyConnection:{connected:true}}',context);
 await context.configurationAction('remove-panel','p');
 assert.deepEqual(dialog.slice(0,2),['Paneel verwijderen in Homey','Kitchen']);
 assert.match(dialog[2],/Apparaat verwijderen/);
 assert.match(dialog[3],/<a class="primary" href="https:\/\/my\.homey\.app\/"/);
 assert.doesNotMatch(dialog[3],/confirm-remove-panel|data-detach-homey/);
 vm.runInContext('configuration.panels[0].missing=true',context);
 await context.configurationAction('remove-missing-panel','p');
 assert.match(dialog[3],/confirm-remove-panel/);
 if(desktop){
  vm.runInContext('configuration={panels:[{id:"p",missing:false}]}',context);
  await context.configurationAction('remove-panel','p');
  assert.match(dialog[3],/confirm-remove-panel/);
 }
});
