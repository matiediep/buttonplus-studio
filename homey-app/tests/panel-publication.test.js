'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const storedApplied=(store,id)=>DesignStorage.get({get:key=>store[key]})[id];
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Studio=require('../lib/Studio'),{compile}=require('../lib/StudioCompiler');
const Starter=require('../settings/starter-design');
const playback={id:'speaker_playing',type:'boolean',getable:true,setable:true};
const speaker={id:'audio',name:'Music',class:'speaker'};
function fixture(){
 const store={},d={firmwareVersion:'0.3.194',getData:()=>({id:'new'}),getName:()=> 'Panel 1',getSettings:()=>({}),refresh:async()=>{},
  readPanelConfiguration:async()=>({info:{id:'new',firmware:d.firmwareVersion},designToken:'00000000',designSize:0})};
 const homey={settings:{get:key=>store[key],set:(key,val)=>{store[key]=val;}},drivers:{getDriver:()=>({getDevices:()=>[d]})}};
 const app={homey,log(){}},studio=new Studio(app);
 const create=state=>Starter.create(state,{id:'new',name:d.getName(),slots:[1,2,3],firmware:d.firmwareVersion,
  catalog:{devices:[{...speaker,capabilities:[playback]}]},weather:[],clock:{langCode:'nl'},t:key=>key});
 return {store,d,studio,create};
}
test('a saved design with a missing reading and Flow is placed and confirmed without checking either source',async()=>{
 const {studio,d,store}=fixture();
 studio.homey.clock={getTimezone:()=> 'Europe/Amsterdam'};
 const source='removed-device|measure_temperature';
 const design={version:1,screens:[{id:'s',name:'Scherm',elements:[{type:'value',source,x:0,y:0}]}],
  modules:[{id:'m',name:'Knop',actions:['flow|removed-flow','none']}],
  panels:[{id:'new',name:'Panel 1',count:1,pages:[{id:'p',name:'Home',enabled:true,screen:'s',modules:['m']}]}]};
 studio.save(design);
 const originalDraft=store.studioState;
 const writes=[];
 const set=studio.homey.settings.set;
 studio.homey.settings.set=(key,value)=>{writes.push(key);set(key,value);};
 d.readPanelConfiguration=async()=>({info:{id:'new',firmware:'0.3.266',connectors:[{id:0,type:2},{id:1,type:1}]},
  designToken:'00000000',designSize:0});
 d.bindings={stop(){}};
 studio.resumeNativeBindings=()=>{};
 studio.icons={merge(){},readPanel:async()=>[]};
 studio.placement.prepareArchive=async(_device,_state,_hardware,compiled)=>compiled.wire;
 studio.status=()=>({});
 studio.app.api=new Proxy({},{get(){assert.fail('Consulted Homey sources during placement');}});
 studio.app.runtime={native:{deploy:async(_id,_payload,_size,_progress,placement)=>{
  placement.beforeCommit('aabbccdd');
  placement.confirmed('aabbccdd');
 }}};
 await studio.deploy('new');
 assert.equal(store.studioState,originalDraft);
 assert.equal(store.studioApplied.new.designVersion,originalDraft.designVersion);
 assert(!writes.includes('studioState'));
 assert(!writes.some(key=>key.startsWith('studioDesignVersion_')));
 assert.equal(store.studioApplied.new.native.token,'aabbccdd');
 assert(store.studioApplied.new.native.values.some(binding=>binding.source===source));
 assert.equal(storedApplied(store,'new').state.modules[0].actions[0],'flow|removed-flow');
});
test('a new panel receives isolated defaults instead of inheriting existing personal device actions',()=>{
 const {studio,create}=fixture(),state=studio.seed();
 state.screens[0].elements=[{type:'text',text:'Personal design',x:0,y:0}];
 state.modules[0].actions[0]='toggle|personal-lamp|onoff';
 const next=create(state), p=next.panels[0];
 assert.notEqual(p.pages[0].screen,state.screens[0].id);
 assert.deepEqual(next.screens[0],state.screens[0]);assert.deepEqual(next.modules[0],state.modules[0]);
 assert.deepEqual(p.pages.map(page=>page.id),['home-new','media-new']);
 assert.deepEqual(p.pages[0].modules.map(id=>next.modules.find(module=>module.id===id).actions),[['none','none']]);
 assert.deepEqual(p.pages[0].navigation,{3:{page:'media-new',gesture:'click'}});
 const homeScreen=next.screens.find(screen=>screen.id===p.pages[0].screen);
 const calendar=require('../settings/screen-objects').templates.find(template=>template.id==='calendar-clock-columns');
 assert.deepEqual(homeScreen.elements,calendar.elements);
 assert.notEqual(homeScreen.elements[0],calendar.elements[0]);
 const keys=p.pages[0].modules.flatMap(id=>{
  const module=next.modules.find(item=>item.id===id);
  return module.topLabels.flatMap((label,side)=>label?[[label,module.icons[side],module.iconColors[side],module.buttonLayouts[side].type]]:[]);
 });
 assert.deepEqual(keys,[['AUDIO','home-color-audio','#00FFFF',3]]);
 assert.equal(compile(next,'new',{}).buttons[0][1].leftDevice,'none');
 assert.equal(p.initialDeployPending,true);
});
test('a personalized initial draft is preserved instead of being published automatically',async()=>{
 const {studio,d,store,create}=fixture();store.studioState=create(studio.seed());
 const p=store.studioState.panels[0];
 d.firmwareVersion='0.3.'+Starter.bundledFirmware;
 p.starterBase='00000000';
 p.initialDesignSignature=studio.designSignature(store.studioState,'new');
 const id=p.pages[0].modules[0],module=store.studioState.modules.find(m=>m.id===id);
 module.left='My pending edit';
 let sends=0;studio.placement.deploy=async()=>{sends++;};
 await studio.installStarter(d);assert.equal(sends,0);assert.equal(module.left,'My pending edit');
});
test('USB recovery only places a starter on an empty panel with a saved design',async()=>{
 const {studio,d,store,create}=fixture();
 d.firmwareVersion='0.3.'+Starter.bundledFirmware;
 d.readPanelConfiguration=async()=>({info:{id:'new',firmware:d.firmwareVersion},designToken:'11223344',designSize:65});
 store.studioState=create(studio.seed());
 const draft=structuredClone(store.studioState);
 const starter=structuredClone(draft);
 studio.createStarterDesign=async(actual,hardware,current,options)=>{
  assert.equal(actual,d);
  assert.equal(hardware.designToken,'00000000');
  assert.deepEqual(current(),draft);
  assert.deepEqual(options,{rebuild:true});
  return starter;
 };
 let placements=0;
 studio.placement.deploy=async(id,options)=>{
  assert.equal(id,'new');
  assert.deepEqual(options,{state:starter,blankRecovery:true});
  placements++;
 };
 assert.deepEqual(await studio.placeUsbRecoveryStarter(d),{});
 assert.equal(placements,0);
 d.readPanelConfiguration=async()=>({info:{id:'new',firmware:d.firmwareVersion},designToken:'00000000',designSize:0});
 assert.deepEqual(await studio.placeUsbRecoveryStarter(d),{starterPlaced:true});
 assert.equal(placements,1);
 assert.deepEqual(store.studioState,draft);
});
test('a pending Desktop transfer takes precedence over automatic starter placement',()=>{
 const {studio,d}=fixture();
 const handover={mac:'b8:1f:3f:a6:3f:e4',designToken:'11223344'};
 studio.rememberDesktopHandover('new',handover);
 let starts=0;
 studio.placement.startDeployment=(id,operationId,resetDefault,transfer)=>{
  assert.equal(id,'new');
  assert.equal(resetDefault,false);
  assert.equal(transfer,handover);
  starts++;
  return {panelId:id,operationId,status:'running'};
 };
 assert.equal(studio.starterRequired(d),false);
 studio.queueStarter(d);
 studio.queueStarter(d);
 assert.equal(starts,1);
 assert.deepEqual(studio.startDesktopHandover('new','desktop-retry'),{
  panelId:'new',operationId:'desktop-retry',status:'running',
 });
});
test('reverting a saved edit clears the pending status against the verified published layout',()=>{
 const {studio,d,store,create}=fixture();store.studioState=require('../lib/StudioCompiler').validateState(create(studio.seed()));
 d.confirmedDesignToken='11223344';
 store.studioApplied={new:{active:true,verified:true,native:{token:'11223344'},state:structuredClone(store.studioState)}};
 const id=store.studioState.panels[0].pages[0].modules[0];
 const edit=(state,left)=>{state.modules.find(module=>module.id===id).left=left;return state;};
 const original=store.studioState.modules.find(module=>module.id===id).left;
 studio.save(edit(structuredClone(store.studioState),'Changed'));
 assert.equal(storedDraft(store).panels[0].dirty,true);
 studio.save(edit(structuredClone(storedDraft(store)),original));
 assert.equal(storedDraft(store).panels[0].dirty,false);assert.equal(studio.publication(storedDraft(store),'new').needsDeploy,false);
 d.confirmedDesignToken='55667788';
 assert.equal(studio.publication(storedDraft(store),'new').needsDeploy,true);
});
test('a second controller installation cannot generate or publish a starter over an active panel',async()=>{
 const {studio,d,store}=fixture();
 d.readPanelConfiguration=async()=>({info:{id:'new',firmware:d.firmwareVersion},designToken:'114477aa',designSize:65});
 studio.placement.deploy=async()=>assert.fail('An existing panel must not be written');
 await studio.installStarter(d);
 assert.equal(store.studioState,undefined);
});
test('a newly selected blank panel on current firmware receives one automatic starter',async()=>{
 const {studio,d,store,create}=fixture();
 d.firmwareVersion='0.3.'+Starter.bundledFirmware;
 studio.createStarterDesign=async(device,hardware,current)=>create(current());
 const placed=[];
 studio.placement.deploy=async(id,options)=>placed.push({id,options});
 studio.queueStarter(d);
 studio.queueStarter(d);
 await studio.starterQueue;
 assert.deepEqual(placed,[{id:'new',options:{starter:true}}]);
 assert.equal(storedDraft(store).panels[0].starterBase,'00000000');
});
for(const owned of [false,true])test(
 `a ${owned?'managed':'blank'} 0.3.158 panel receives a starter only after firmware confirmation`,async()=>{
 const {studio,d,store,create}=fixture();
 const token=owned?'11223344':'00000000';
 d.connectors=[{id:1,type:1},{id:2,type:1},{id:3,type:1}];
 d.readPanelConfiguration=async()=>({info:{id:'new',firmware:d.firmwareVersion,connectors:d.connectors},
  designToken:token,designSize:owned?332:0});
 const initial=studio.seed();
 store.studioState=owned?create(initial):initial;
 const old=store.studioState;
 d.firmwareVersion='0.3.158';
 if(owned){
  old.panels[0].pages=[{id:'custom',name:'Eigen indeling',enabled:true,screen:old.screens[0].id,modules:[old.modules[0].id]}];
  old.panels[0].initialDeployPending=false;
  store.studioApplied={new:{active:true,verified:true,native:{token},state:structuredClone(old)}};
 }
 const library=structuredClone([old.screens,old.modules]);
 studio.app.runtime={controllerId:'owner'};
 studio.sync.read=async()=>({controller:{kind:'homey',id:'owner'}});
 studio.app.api={devices:{getDevices:async()=>({audio:{...speaker,capabilitiesObj:{speaker_playing:playback}}})},
  zones:{getZones:async()=>({})}};
 studio.weatherHome=async()=>null;
 studio.gridPower=async()=>null;
 const seen=[];
 const expectedFirmware=`0.3.${Starter.bundledFirmware}`;
 const job={status:'running'};
 studio.firmwareService={
  stage(id,operation,file){
   assert.equal(studio.starterMigration(id).token,token);
   assert.equal(file.readUInt32LE(8),Starter.bundledFirmware);
   seen.push('firmware');
  },
  start(){
   job.finished=Promise.resolve().then(()=>{
    job.status='succeeded';
    d.firmwareVersion=expectedFirmware;
   });
  },
  get:()=>job,
 };
 studio.placement.deploy=async(id,opts)=>{
  assert.equal(d.firmwareVersion,expectedFirmware);
  assert.equal(opts.starter,true);
  assert.equal(storedDraft(store).panels[0].starterBase,token);
  assert.deepEqual(storedDraft(store).screens.slice(0,library[0].length),library[0]);
  assert.deepEqual(storedDraft(store).modules.slice(0,library[1].length),library[1]);
  const pages=storedDraft(store).panels[0].pages;
  assert.deepEqual(pages.map(page=>page.id),['home-new','media-new']);
  assert.deepEqual(pages[1].devices.map(device=>device.name),['Music']);
  assert(pages.every(page=>page.screen!==library[0][0].id&&!page.modules.includes(library[1][0].id)));
  const templates=storedDraft(store).pageTemplates;
  const home=templates.find(template=>template.id===pages[0].templateId);
  assert.notEqual(home.screen,library[0][0].id);
  assert(!home.modules.includes(library[1][0].id));
  seen.push('design');
 };
 studio.queueStarter(d);
 await studio.starterQueue;
 assert.deepEqual(seen,['firmware','design']);
 studio.rememberStarterMigration('new',{token,from:'0.3.158',completed:true});
 const placed=storedDraft(store);placed.panels[0].initialDeployPending=false;studio.sync.writeDraft(placed);
 assert.equal(studio.starterRequired(d),false);
});
test('multiple additions publish in sequence and a failed panel does not block the next panel',async()=>{
 const {studio}=fixture(),started=[];let running=0,maxRunning=0;
 studio.reconnectPanelNow=async d=>{running++;maxRunning=Math.max(maxRunning,running);started.push(d.getData().id);await Promise.resolve();running--;if(d.getData().id==='a')throw new Error('offline');};
 const results=await Promise.allSettled(['a','b'].map(id=>studio.reconnectPanel({getData:()=>({id})})));
 assert.deepEqual(started,['a','b']);assert.equal(maxRunning,1);assert.equal(results[0].status,'rejected');assert.equal(results[1].status,'fulfilled');assert.equal(studio.pairingPanels.size,0);
});
function ui(settings="../settings"){
 const context={document:{hidden:false,addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]},studioT:s=>s,esc:s=>String(s),studioVisible:()=>true,homeyReady:true,designRevision:0,lastSavedRevision:0};vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,settings,'configuration.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,settings,'panel-hardware-ui.js'),'utf8'),context);
 vm.runInContext("state={panels:[{id:'one',dirty:false}]};configuration={panels:[{id:'one',missing:false,available:true,needsDeploy:false,publishing:false}]}",context);return context;
}
test('panel controls distinguish pending, sending and verified status',()=>{
 const context=ui(),render=()=>vm.runInContext('panelPublicationControl(state.panels[0])',context);
 assert.match(render(),/Paneel is bijgewerkt/);assert.doesNotMatch(render(),/data-action="send-panel"/);
 vm.runInContext('state.panels[0].dirty=true',context);assert.match(render(),/Nog niet op paneel geplaatst/);assert.match(render(),/Op paneel plaatsen/);
 vm.runInContext('configuration.panels[0].publishing=true',context);assert.match(render(),/Wordt geplaatst/);assert.match(render(),/disabled/);
});
test('automatic publication status refresh preserves local unsaved changes',async()=>{
 const context=ui();context.api=async()=>({publication:[{id:'one',needsDeploy:false,hasApplied:true,publishing:false}]});
 vm.runInContext('state.panels[0].dirty=true;configuration.panels[0].publishing=true;designRevision=1;lastSavedRevision=0',context);
 await vm.runInContext('pollPanelPublication()',context);assert.equal(vm.runInContext('state.panels[0].dirty',context),true);
 vm.runInContext('configuration.panels[0].publishing=true;lastSavedRevision=designRevision',context);
 await vm.runInContext('pollPanelPublication()',context);assert.equal(vm.runInContext('state.panels[0].dirty',context),false);
});

for(const [name,settings] of [['Homey','../settings'],['Desktop','../../standalone-studio/vendor/studio/settings']]){
 test(name+' keeps send available and shows pending first placements too',()=>{
  const context=ui(settings);
  const render=()=>vm.runInContext('panelSendControl(state.panels[0])',context);
  const update=patch=>{context.patch=patch;vm.runInContext('Object.assign(configuration.panels[0],patch)',context);};
  const label='Nog niet op paneel geplaatst';
  update({needsDeploy:true,hasApplied:false});
  assert.match(render(),/data-action="save-panel-draft"/);
  assert.match(render(),/data-action="prepare-panel-deploy"/);
  assert.ok(render().includes(label));
  update({hasApplied:true});
  assert.ok(render().includes(label));
  update({needsDeploy:false});
  assert.ok(!render().includes(label));
  assert.doesNotMatch(render(),/disabled/);
  update({publishing:true});
  assert.doesNotMatch(render(),/data-action="save-panel-draft" disabled/);
  assert.match(render(),/data-action="prepare-panel-deploy" disabled/);
  assert.match(render(),/Wordt geplaatst/);
  update({publishing:false,available:false});
  assert.match(render(),/data-action="prepare-panel-deploy" disabled/);
  update({missing:true});
  assert.doesNotMatch(render(),/data-action="save-panel-draft" disabled/);
  assert.match(render(),/data-action="prepare-panel-deploy" disabled/);
 });
}

test('reset keeps the saved panel until placement is confirmed and preserves the library',async()=>{
 const {studio,d,store,create}=fixture();
 studio.homey.clock={getTimezone:()=> 'Europe/Amsterdam'};
 store.studioState=require('../lib/StudioCompiler').validateState(create(studio.seed()));
 const draft=store.studioState;
 const target=draft.panels[0];
 target.pages=[{id:'custom',name:'Eigen indeling',enabled:true,screen:draft.screens[0].id,modules:[]}];
 target.deviceSettings={autoBrightnessEnabled:true};
 draft.panels.push({...structuredClone(target),id:'other'});
 const hardware={info:{id:'new',firmware:'0.3.194',connectors:[{id:0,type:2},{id:2,type:1}]},
  designToken:'00000000',designSize:0};
 d.readPanelConfiguration=async()=>hardware;
 d.bindings={stop(){}};
 studio.resumeNativeBindings=()=>{};
 studio.icons={merge(){},readPanel:async()=>[]};
 studio.placement.prepareArchive=async(_device,_state,_hardware,compiled)=>compiled.wire;
 studio.status=()=>({});
 studio.app.api={devices:{getDevices:async()=>({
  simulator:{id:'simulator',name:'Testaccu',class:'battery',energyObj:{homeBattery:true},capabilitiesObj:{
   measure_power:{id:'measure_power',value:1200,type:'number',units:'W',getable:true},
  }},
 })},zones:{getZones:async()=>({})}};
 studio.weatherHome=async()=>null;
 studio.gridPower=async()=>null;
 let sends=0;
 studio.app.runtime={native:{deploy:async(_id,_payload,_size,_progress,placement)=>{
  sends++;
  assert.equal(store.studioState,draft);
  placement.beforeCommit('aabbccdd');
  assert.equal(store.studioState,draft);
  placement.confirmed('aabbccdd');
 }}};
 await assert.rejects(studio.deploy('new',{resetDefault:true}),/0\.3\.195/);
 assert.equal(sends,0);
 assert.equal(store.studioState,draft);
 hardware.info.firmware='0.3.195';
 const result=await studio.deploy('new',{resetDefault:true});
 const reset=result.state.panels[0];
 assert.equal(sends,1);
 assert.deepEqual(reset.barSlots,[2]);
 assert.deepEqual(reset.deviceSettings,{autoBrightnessEnabled:false});
 assert.equal(reset.pages[0].id,'home-new');
 const energy=result.state.pageTemplates.find(template=>template.id===reset.pages.find(page=>page.id==='energy-new').templateId);
 assert.deepEqual(energy.battery,{mode:'auto'});
 assert.equal(energy.gridSource,'studio-energy|net_power');
 assert(store.studioApplied.new.native.values.some(binding=>binding.source==='studio-battery|charge'));
 assert(store.studioApplied.new.native.values.some(binding=>binding.source==='studio-battery|discharge'));
 assert(!reset.pages.some(page=>page.id==='custom'));
 assert.equal(reset.dirty,false);
 const retained=Starter.withoutUnused(draft,'new');
 assert.deepEqual(result.state.screens.slice(0,retained.screens.length),retained.screens);
 assert.deepEqual(result.state.modules.slice(0,retained.modules.length),retained.modules);
 assert(!result.state.modules.some(module=>module.id==='starter-new-energy-back'));
 assert.equal(result.state.pageTemplates.find(template=>template.id===reset.pages[0].templateId)?.kind,'fixed');
 assert.deepEqual(result.state.panels[1].pages,draft.panels[1].pages);
});

for(const [name,settings] of [['Homey','../settings'],['Desktop en Home Assistant','../../standalone-studio/vendor/studio/settings']]){
 test(name+' keeps Ethernet in the module list and offers the green action on an active owned link',()=>{
  const context=ui(settings);
  context.studioLanguage='nl';
  const render=(diagnostics,ownsPanel=true)=>{
   Object.assign(context,{diagnostics,ownsPanel});
   return vm.runInContext(`panelHardwareReport({
    connectors:[{id:0,type:2}],slotCount:4,initializedDisplays:1,firmware:'0.3.293',diagnostics
   },ownsPanel)`,context);
  };
  const ethernet={present:true,link:true,speed:100,fullDuplex:true,mode:0,testing:false};
  const owned=render({network:'ethernet',ethernet});
  assert.match(owned,/^<div class="panel-hardware-summary">/);
  assert.match(owned,/<tbody>[\s\S]*J3[\s\S]*<tr data-hardware-ethernet-row>[\s\S]*WIZnet W5500[\s\S]*100 Mbit\/s · full duplex[\s\S]*class="primary" data-hardware-ethernet-speed[^>]*>Snelheid wijzigen<\/button>[\s\S]*<\/tbody>/);
  assert.match(owned,/Actieve netwerkverbinding<\/dt><dd>Ethernet/);
  assert.doesNotMatch(owned,/<details|PoE-voeding/);
  const fallback=render({network:'wifi',ethernet:{...ethernet,link:false}});
  assert.match(fallback,/Actieve netwerkverbinding<\/dt><dd>Wifi/);
  assert.match(fallback,/Geen Ethernet-link/);
  for(const report of [fallback,render({network:'wifi',ethernet}),render({network:'ethernet',ethernet},false),
   render({network:'ethernet',ethernet:{...ethernet,testing:true}}),render({ethernet:{present:false}}),render({})])
   assert.doesNotMatch(report,/data-hardware-ethernet-speed/);
  assert.match(render({ethernet:{present:false}}),/Geen module gedetecteerd/);
  assert.match(render({}),/Detectie niet beschikbaar/);
  const clocks=render({hardware:{cpuMHz:240,psramMHz:80,displaySpiKHz:40000,moduleI2cKHz:400}});
  assert.match(clocks,/CPU-klok<\/dt><dd>240 MHz/);
  assert.match(clocks,/PSRAM-klok<\/dt><dd>80 MHz/);
  assert.match(clocks,/Schermbus \(SPI\)<\/dt><dd>40 MHz/);
  assert.match(clocks,/Modulebus \(I²C\)<\/dt><dd>400 kHz/);
  const old=render({hardware:{displaySpiKHz:10000}});
  assert.match(old,/CPU-klok<\/dt><dd>—/);
  assert.match(old,/PSRAM-klok<\/dt><dd>—/);
  assert.match(old,/Schermbus \(SPI\)<\/dt><dd>10 MHz/);
  assert.match(old,/Modulebus \(I²C\)<\/dt><dd>—/);
 });
}

test('a publication batch resolves the placed designs only once and preserves every revision',t=>{
 const {studio,store}=fixture();
 const state={panels:['new','second'].map(id=>({id,name:id,count:1,pages:[]})),screens:[],modules:[]};
 store.studioApplied={new:{active:true,verified:true,state,native:{values:[]}}};
 const expected=state.panels.map(({id})=>({id,...studio.publication(state,id)}));
 const read=t.mock.method(DesignStorage,'get');
 assert.deepEqual(studio.status(state).publication,expected);
 assert.equal(read.mock.callCount(),1);
});
