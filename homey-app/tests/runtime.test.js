'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const storedApplied=(store,id)=>DesignStorage.get({get:key=>store[key]})[id];
const test=require('node:test');
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const {EventEmitter}=require('node:events');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const Bindings=require('../lib/StudioBindings');
const StudioFlows=require('../lib/StudioFlows');
const Mqtt=require('../lib/StudioMqtt');
const PanelClient=require('../lib/native/PanelClient');
const {compile}=require('../lib/StudioCompiler');

function loadHomeyClass(file,base=class {}) {
  const filename=join(__dirname,'..',file),local=createRequire(filename);
  const context={Buffer,module:{exports:{}},require:id=>id==='homey'?{Device:base,Driver:base,App:base}:local(id)};
  vm.runInNewContext(readFileSync(filename,'utf8'),context,{filename});return context.module.exports;
}
const design=()=>({version:1,screens:[{id:'screen',name:'Overview',elements:[{type:'text',text:'Home',x:0,y:0},{type:'value',source:'sensor|measure_temperature',x:0,y:20,unit:'°C'}]}],
  modules:[{id:'module',name:'Lights',left:'Light',right:'Next',actions:['toggle|lamp|onoff','next']}],
  panels:[{id:'panel',name:'Panel',count:1,pages:[{id:'pg',name:'Home',screen:'screen',modules:['module'],enabled:true}]}]});
function panelFixture() {
  const Panel=loadHomeyClass('drivers/panel_hardware/device.js'),panel=new Panel(),store={studioApplied:{panel:{active:true,verified:true,pageCount:1,native:{token:"aa",values:[],switches:[]},state:design()}},studioSlots:{panel:{display:0,buttons:[0]}}};
  const sent=[],flows=[],writes=[],caps=new Map(),settings={address:'192.0.2.2',connect0Type:2,connect1Type:1};
  Object.assign(panel,{buttonId:'panel',ip:'192.0.2.2',page:2,connectors:[{id:0,type:2},{id:1,type:1}],nativeId:'a63fe4',buttonValues:new Map(),stateOverrides:new Map(),
    getData:()=>({id:'panel'}),getName:()=> 'Panel',getSettings:()=>settings,getSetting:key=>settings[key],setSettings:async next=>Object.assign(settings,next),
    hasCapability:()=>true,setCapabilityValue:async(key,val)=>caps.set(key,val),getCapabilityValue:key=>caps.get(key),
    setAvailable:async()=>{},setUnavailable:async()=>{},error:error=>{throw error;}});
  const appSettings=new EventEmitter();
  appSettings.get=key=>store[key];
  appSettings.set=(key,value)=>{store[key]=value;appSettings.emit('set',key);};
  panel.homey={settings:appSettings,setTimeout,clearTimeout,clock:{getTimezone:()=> 'Europe/Amsterdam'},clearInterval:()=>{},
    app:{studio:{canUpload:()=>store.studioApplied.panel.active,observePanelDesign:(_panel,token)=>token===store.studioApplied.panel.native.token,handleButton:async(_panel,msg)=>{writes.push(msg);return true;}},runtime:{native:{command:async(...args)=>sent.push(args),syncStandbyClock:PanelClient.prototype.syncStandbyClock},flows:{button:async(...args)=>flows.push(args),page:async()=>{},state:async()=>{}},detach:()=>{}}}};
  panel.bindings=new Bindings(panel);return {panel,store,sent,flows,writes,caps,settings};
}

test('panel messages use one applied snapshot and ignore non-button traffic before reading it',async t=>{
  const AppliedDesigns=require('../lib/StudioAppliedDesigns');
  const {panel,store}=panelFixture();
  const settings=panel.homey.settings;
  const original=settings.get;
  const read=t.mock.method(settings,'get',key=>structuredClone(original(key)));
  panel.nativeDesignReady=true;
  await panel.receiveNative({path:'core/unused/state',data:Buffer.alloc(0),holdSession:undefined});
  assert.equal(read.mock.callCount(),0);
  const button={path:'core/button/input',data:Buffer.from([1,3,0]),holdSession:undefined};
  await panel.receiveNative(button);
  await panel.receiveNative(button);
  assert.equal(read.mock.calls.filter(call=>call.arguments[0]===AppliedDesigns.key).length,1);
  const replacement={...store.studioApplied,panel:{...store.studioApplied.panel,native:{token:'bb',switches:[]}}};
  AppliedDesigns.save(settings,replacement);
  assert.equal(AppliedDesigns.get(settings).panel.native.token,'bb');
  settings.set(AppliedDesigns.key,{});
  AppliedDesigns.invalidate(settings);
  assert.deepEqual(AppliedDesigns.get(settings),{});
});

// Homey supplies the panel separately and expects every other argument once per language.
test('formatted Flow titles include every input in each supported language',()=>{
  for(const card of Object.values(require('../app.json').flow).flat()){
    const args=card.args??[];
    const panel=args.find(arg=>arg.type==='device'&&/(^|&)(driver_id|driverId)=/.test(arg.filter));
    const inputs=args.filter(arg=>arg!==panel).map(arg=>arg.name).sort();
    if(!inputs.length)continue;
    for(const language of Object.keys(card.title)){
      const title=card.titleFormatted?.[language]??'';
      const fields=Array.from(title.matchAll(/\[\[(.*?)\]\]/g),match=>match[1]).sort();
      assert.deepEqual(fields,inputs,card.id+' '+language);
    }
  }
});

test('every declared Flow card registers; filters isolate panels, connectors, pages and config slots',async()=>{
  const {panel}=panelFixture(),cards=new Map(),flow={},deviceTriggers=[];
  for(const method of ['getTriggerCard','getDeviceTriggerCard','getActionCard','getConditionCard'])flow[method]=id=>{
    if(method==='getDeviceTriggerCard')deviceTriggers.push(id);
    const card={autocomplete:new Map(),registerRunListener(fn){this.run=fn;},
      registerArgumentAutocompleteListener(name,fn){this.autocomplete.set(name,fn);},async trigger(){}};
    cards.set(id,card);return card;
  };
  const app=panel.homey.app;app.homey=panel.homey;panel.homey.flow=flow;app.studio.devices=()=>[panel];
  const bridge=new StudioFlows(app);bridge.register();
  const manifest=require('../app.json').flow;
  const declared=Object.values(manifest).flat().map(card=>card.id);
  assert.deepEqual([...cards.keys()].sort(),declared.sort());
  for(const [kind,id] of [['actions','open_pin_prompt'],['triggers','pin_prompt_result']]){
    const card=manifest[kind].find(entry=>entry.id===id);
    assert.deepEqual(card.args.filter(arg=>arg.name==='device').map(({type,filter})=>({type,filter})),
      [{type:'device',filter:'driver_id=panel_hardware'}]);
  }
  const pickIcon=cards.get('open_pin_prompt').autocomplete.get('icon');
  assert.deepEqual(pickIcon('',{}).slice(0,3).map(({id})=>id),['lock','unlock','alarm']);
  const lock=pickIcon('op slot',{}).find(({id})=>id==='lock');
  assert.equal(lock.name,'Op slot');
  assert.match(lock.icon,/^data:image\/svg\+xml;base64,/);
  assert.deepEqual(pickIcon('mdi:niet-ondersteund',{}),[]);
  assert(deviceTriggers.includes('pin_prompt_result'));
  assert(!cards.has('pin_prompt_result_app'));
  const state={device:'panel',side:'left',connector:1,page:1,event:'clicked',type:'button',config:0};
  assert.equal(await cards.get('connector_button_event_app').run({device:{id:'other'},connector:{id:'1'},state:'clicked'},state),false);
  assert.equal(await cards.get('connector_button_event_app').run({device:{id:'panel'},connector:{id:'1'},state:'clicked'},state),true);
  assert.equal(bridge.matches({page:{id:'2'}},state),false);
  await assert.rejects(bridge.action('switch_display_configuration',{device:panel,configurationId:99}),/Studio/);
});

test('main display button events reach Flows even with the retired setting disabled',async()=>{
  const {panel,store,flows,writes}=panelFixture();
  panel.nativeDesignReady=true;
  panel.displayButtonEvents=false;
  store.studioApplied.panel.state.panels[0].deviceSettings={displayButtonEvents:false};
  const input=(button,code,id)=>{
    const data=Buffer.alloc(11);
    data.set([1,button,code,id]);
    return panel.receiveNative({path:'core/button/input',data});
  };
  await input(1,2,1);
  await input(2,3,2);
  await input(3,2,3);
  await input(5,2,4); // No module on this connector.
  assert.deepEqual(flows.map(([,message,{event}])=>[message.idx,event]),[[0,'clicked'],[1,'double'],[2,'clicked']]);
  assert.deepEqual(writes.map(({idx,event})=>[idx,event]),[[0,'click'],[1,'double'],[2,'click']]);
});

test('all button triggers expose the applied source page even when the action navigates away',async()=>{
  const {panel,store}=panelFixture(),app=panel.homey.app;
  const applied=store.studioApplied.panel,layout=applied.state.panels[0];
  const [first]=layout.pages;
  layout.pages.unshift({...first,id:'hidden',enabled:false,name:'Hidden'});
  for(let n=2;n<=64;n++)layout.pages.push({...first,id:'pg'+n,name:'Room '+n});
  applied.pageCount=64;
  store.studioState=design();
  panel.nativeDesignReady=true;
  const bridge=app.runtime.flows=new StudioFlows({homey:panel.homey});
  bridge.definitions=require('../app.json').flow;
  const seen=new Set();
  let expectedPage=64;
  for(const card of bridge.definitions.triggers.filter(card=>card.id.includes('button'))){
    assert.equal(card.tokens.find(token=>token.name==='page').title.nl,'Paginanummer');
    assert.equal(card.tokens.find(token=>token.name==='page_name').title.nl,'Paginanaam');
    bridge.cards.set(card.id,{trigger:async(...args)=>{
      const [tokens,state]=args.slice(-2);
      assert.equal(state.page,expectedPage);
      assert.equal(tokens.page,expectedPage);
      assert.equal(tokens.page_name,expectedPage===64?'Room 64':'Home');
      seen.add(card.id);
    }});
  }
  app.studio.handleButton=async()=>{panel.page=2;};
  for(const [id,code] of [0,2,3,4,7,8,1].entries()){
    panel.page=65;
    const data=Buffer.alloc(12);
    data.set([64,4,code,id+1]);
    await panel.receiveNative({path:'core/button/input',data});
    if(code===2)assert.equal(panel.page,2);
  }
  await bridge.state(panel,'right',1,64,true);
  await bridge.state(panel,'right',1,64,false);
  assert.equal(seen.size,11);
  expectedPage=1;
  await panel.receiveNative({path:'core/button/input',data:Buffer.from([1,1,2,9,0,0,0,0,0,0,0])});
});

test('old designs accept and discard the obsolete Flow checkbox',()=>{
  const {validateState}=require('../lib/StudioCompiler');
  const Studio=require('../lib/Studio');
  const state=design();
  state.panels[0].deviceSettings={displayButtonEvents:false,autoBrightnessEnabled:true};
  const clean=validateState(state);
  assert.deepEqual(clean.panels[0].deviceSettings,{autoBrightnessEnabled:true});
  const studio=new Studio({homey:{}});
  assert.equal(studio.designSignature(state,'panel'),studio.designSignature(clean,'panel'));
});

test('MQTT queues only retained state while disconnected, and never replays offline commands',async()=>{
  const service=new Mqtt(()=>{},()=>{});service.clients.set('homey',{connected:false});
  assert.equal(await service.publish('homey','buttonplus/panel/displayitem/0/value/set','A'),false);
  assert.equal(await service.publish('homey','buttonplus/panel/displayitem/0/value/set','B'),false);
  assert.equal(service.pending.get('homey').size,1);
  await assert.rejects(service.publish('homey','buttonplus/panel/page/set','next',false,false),/niet verbonden/);
  assert.equal(service.pending.get('homey').size,1);
});

test('a Homey rename updates Studio metadata, preserves designs and defeats a stale browser save',()=>{
  const Studio=require('../lib/Studio'),{panel,store}=panelFixture(),app=panel.homey.app;
  app.homey=panel.homey;app.log=()=>{};
  panel.homey.drivers={getDriver:()=>({getDevices:()=>[panel]})};
  const studio=new Studio(app);app.studio=studio;
  store.studioState=require('../lib/StudioCompiler').validateState(design());store.studioState.panels[0].dirty=false;
  store.studioApplied.panel.state=structuredClone(store.studioState);
  panel.confirmedDesignToken=store.studioApplied.panel.native.token='11223344';
  store.studioState.panels[0].lastSave='09:00';
  const stale=JSON.parse(JSON.stringify(store.studioState));
  const signature=studio.designSignature(storedDraft(store),'panel');
  panel.getName=()=> 'Nieuwe keuken Studio';panel.onRenamed('Nieuwe keuken Studio');
  assert.equal(storedDraft(store).panels[0].name,'Nieuwe keuken Studio');
  assert.equal(storedApplied(store,'panel').state.panels[0].name,'Nieuwe keuken Studio');
  assert.equal(studio.designSignature(storedDraft(store),'panel'),signature);
  studio.save(stale);
  assert.equal(storedDraft(store).panels[0].name,'Nieuwe keuken Studio');
  assert.equal(storedDraft(store).panels[0].dirty,false);assert.equal(storedDraft(store).panels[0].lastSave,'09:00');
  panel.getName=()=> 'Keuken';
  assert.equal(studio.configuration().panels[0].name,'Keuken');
  assert.equal(storedDraft(store).panels[0].name,'Nieuwe keuken Studio');
  panel.onRenamed('Keuken');
  assert.equal(storedDraft(store).panels[0].name,'Keuken');
});

test('rear lighting retries a failed read and shares concurrent requests',async()=>{
 const {panel}=panelFixture(),reads=[];
 const native=panel.homey.app.runtime.native;
 panel.error=error=>reads.push(error.message);
 native.readRearLighting=async()=>{throw Error('timeout');};
 assert.equal(await panel.refreshRearLighting('0.3.89'),undefined);
 assert.deepEqual(reads,['timeout']);
 const lighting={mode:'button',color:'#ffdeab',percent:25,actual:25};
 let requests=0;
 native.readRearLighting=async()=>{requests++;return lighting;};
 assert.deepEqual(await Promise.all([panel.refreshRearLighting('0.3.89'),panel.refreshRearLighting('0.3.89')]),[lighting,lighting]);
 assert.equal(requests,1);
 assert.deepEqual(panel.rearLighting,lighting);
 assert.equal(await panel.refreshRearLighting('0.3.88'),undefined);
 assert.equal(panel.rearLighting,undefined);
});

test('Homey startup reads the current MQTT design and resumes live sources without uploading',async()=>{
  const {panel,store,settings,caps,sent}=panelFixture();
  const {app}=panel.homey;
  const live=[],removed=[],subscriptions=[];
  panel.getStoreValue=key=>key==='nativeId'?'a63fe4':undefined;
  panel.registerCapabilityListener=()=>{};
  panel.removeCapability=async id=>removed.push(id);
  panel.setAvailable=async()=>{panel.available=true;};
  panel.setUnavailable=async reason=>{throw new Error(reason);};
  const timers=new Map();
  panel.homey.setInterval=(callback,interval)=>{timers.set(interval,callback);return interval;};
  panel.homey.clearInterval=interval=>timers.delete(interval);
  app.runtime.attach=async()=>{};
  app.runtime.native.read=async id=>{
    assert.equal(id,'a63fe4');
    return {info:{id,firmware:'0.3.65',connectors:[{id:0,type:2},{id:1,type:1}]},
      designToken:'aa',core:{brightness:70},page:1};
  };
  app.runtime.native.value=async(...args)=>live.push(args);
  app.getHomeyDeviceById=async id=>({
    capabilitiesObj:id==='lamp'?{onoff:{value:false}}:{measure_temperature:{value:21.6}},
    makeCapabilityInstance:()=>({destroy:()=>subscriptions.push(id)}),
  });
  store.studioApplied.panel.native.values=[{id:5,source:'sensor|measure_temperature',raw:true}];
  await panel.onInit();
  assert.equal(panel.available,true);
  assert.equal(settings.firmware,'0.3.65');
  assert.equal(caps.get('page.max'),'1');
  assert.deepEqual(live,[['a63fe4',5,'21.6']]);
  assert.deepEqual(sent,[]);
  assert(removed.includes('button.update_firmware'));
  assert.deepEqual([...timers.keys()],[30000]);
  let switchChecks=0;
  panel.syncVisibleSwitches=async()=>{switchChecks++;};
  panel.homey.settings.set('switchSyncPollingEnabled',true);
  const check=timers.get(5000);
  assert.equal(typeof check,'function');
  panel.homey.settings.set('switchSyncPollingEnabled',true);
  assert.equal(timers.get(5000),check);
  check();
  assert.equal(switchChecks,1);
  panel.homey.settings.set('switchSyncPollingEnabled',false);
  assert.equal(timers.has(5000),false);
  panel.homey.settings.set('switchSyncPollingEnabled',true);
  await panel.onUninit();
  assert.equal(timers.size,0);
  assert.equal(panel.homey.settings.listenerCount('set'),0);
  assert.equal(panel.homey.settings.listenerCount('unset'),0);
  assert.deepEqual(subscriptions,['sensor']);
});

test('activation shares each Homey device lookup and delivers every capability update',async()=>{
  const {panel,store}=panelFixture();
  const values=store.studioApplied.panel.native.values=[
    {id:1,source:'sensor|measure_temperature',raw:true},
    {id:2,source:'sensor|measure_humidity',raw:true},
  ];
  const reads=[],listeners=new Map(),writes=[];
  panel.nativeDesignReady=true;
  panel.homey.app.runtime.native.value=async(_id,id,value)=>writes.push([id,value]);
  panel.homey.app.getHomeyDeviceById=async id=>{
    reads.push(id);
    return {
      capabilitiesObj:{measure_temperature:{value:16},measure_humidity:{value:50}},
      makeCapabilityInstance(capability,callback){
        listeners.set(capability,callback);
        return {destroy:()=>listeners.delete(capability)};
      },
    };
  };
  await panel.bindings.start();
  assert.deepEqual(panel.bindings.compiled,{pageCount:1});
  assert.deepEqual(reads,['sensor']);
  assert.equal(listeners.size,2);
  writes.length=0;
  for(const {id,source} of values)listeners.get(source.split('|')[1])(id+22);
  await panel.bindings.queue;
  assert.deepEqual(writes,[[1,'23'],[2,'24']]);
  await panel.bindings.start();
  assert.deepEqual(reads,['sensor','sensor']);
  assert.equal(listeners.size,2);
  await panel.bindings.stop();
  assert.equal(listeners.size,0);
});

test('a missing device during activation leaves other live bindings working',async()=>{
  const {panel,store}=panelFixture();
  store.studioApplied.panel.native.values=[
    {id:1,source:'missing|measure_temperature',raw:true},
    {id:2,source:'sensor|measure_humidity',raw:true},
  ];
  const errors=[],writes=[];
  panel.error=error=>errors.push(error.message);
  panel.nativeDesignReady=true;
  panel.homey.app.runtime.native.value=async(_id,id,value)=>writes.push([id,value]);
  panel.homey.app.getHomeyDeviceById=async id=>{
    if(id==='missing')throw new Error('Device unavailable');
    return {capabilitiesObj:{measure_humidity:{value:50}},makeCapabilityInstance:()=>({destroy(){}})};
  };
  await panel.bindings.start();
  assert.deepEqual(errors,['Device unavailable']);
  assert.deepEqual(writes,[[1,'—'],[2,'50']]);
  await panel.bindings.stop();
});

test('a pending Homey source lookup cannot install stale subscriptions after a panel stops',async()=>{
  const {panel,sent,store}=panelFixture();let resolve;let subscriptions=0;
  panel.homey.app.getHomeyDeviceById=()=>new Promise(done=>{resolve=done;});
  store.studioApplied.panel.native.switches=[{page:1,index:2,source:'lamp|onoff'}];
  const start=panel.bindings.start();
  await new Promise(done=>setImmediate(done));await panel.bindings.stop();
  resolve({capabilitiesObj:{onoff:{value:true}},makeCapabilityInstance:()=>{subscriptions++;return {destroy:()=>{}};}});
  await start;assert.equal(subscriptions,0);assert.equal(sent.length,0);
});

test('a panel watchdog only reloads configuration when the design or the boot changed',async()=>{
  const {panel}=panelFixture();
  const native=panel.homey.app.runtime.native;
  let revision=Buffer.from('1234567801000000','hex'),probes=0,reloads=0;
  native.serial=async(_id,work)=>work();
  native.readDesign=async()=>{probes++;return revision;};
  panel.configuration={designToken:'12345678',designSize:1};
  panel.configurationBoot=1;
  panel.switchSyncState=Buffer.of(1,0,0,0);
  panel.getAvailable=()=>true;
  panel.refresh=async()=>{reloads++;};
  await panel.refreshAvailability();
  assert.equal(probes,1);
  assert.equal(reloads,0);
  revision=Buffer.from('1234567802000000','hex');
  await panel.refreshAvailability();
  assert.equal(reloads,1);
  revision=Buffer.from('1234567801000000','hex');
  panel.switchSyncState=Buffer.of(2,0,0,0);
  await panel.refreshAvailability();
  assert.equal(reloads,2);
});

test('ambient dimming telemetry updates the effective brightness separately from the configured level',async()=>{
  const {panel,caps}=panelFixture();
  const modes=[];
  panel.homey.app.runtime.flows.fire=async (name,device,tokens,state)=>{
    assert.equal(device,panel);
    modes.push({name,tokens:{...tokens},state:{...state}});
  };
  const send=(path,data)=>panel.receiveNative({path,data:Buffer.from(JSON.stringify(data)),retained:true});
  await send('core/brightness/state',{main:80});
  await send('core/auto-dim/state',{enabled:true,main:16,mini:10});
  assert.equal(panel.autoBrightness.enabled,true);
  assert.equal(panel.autoBrightness.main,16);
  assert.equal(caps.get('dim'),0.8);
  await send('core/auto-dim/state',{enabled:true,main:32,mini:20});
  assert.equal(panel.autoBrightness.main,32);
  await send('core/auto-dim/state',{enabled:true,main:101});
  assert.equal(panel.autoBrightness.main,32);
  await send('core/auto-dim/state',{enabled:false,main:80});
  assert.equal(panel.autoBrightness.enabled,false);
  assert.equal(panel.autoBrightness.main,80);
  assert.deepEqual(modes,[{name:'panel_lighting_mode_changed',
    tokens:{mode:'fixed',automatic:false},state:{device:panel.buttonId,target:'screens'}}]);
});

test('local panel temperature and lux reach Homey without being sent back',async()=>{
  const {panel,store,caps}=panelFixture();
  const native=panel.homey.app.runtime.native;
  const sent=[];
  native.value=async(...values)=>sent.push(values);
  panel.nativeDesignReady=true;
  store.studioApplied.panel.native.values.push(
    {id:3,source:'studio-system|panel_lux',panelLocal:'sensor',raw:true},
    {id:4,source:'studio-system|panel_temperature',panelLocal:'sensor',raw:true});
  await panel.receiveNative({path:'core/illuminance/state',data:Buffer.from('95')});
  await panel.receiveNative({path:'core/temperature/state',data:Buffer.from('20.5')});
  await panel.bindings.refreshSystemValues(true);
  await panel.bindings.queue;
  assert.equal(caps.get('measure_luminance'),95);
  assert.equal(caps.get('measure_temperature'),20.5);
  assert.deepEqual(sent,[]);
});
test('temperature telemetry updates the Homey sensor and panel design value',async()=>{
  const {panel,store,caps}=panelFixture(),sent=[];
  panel.homey.app.runtime.native.value=async(_id,key,value)=>sent.push([key,value]);
  panel.nativeDesignReady=true;
  store.studioApplied.panel.native.values.push({id:4,source:'studio-system|panel_temperature',raw:true});
  const temperature=value=>panel.receiveNative({path:'core/temperature/state',data:Buffer.from(value),retained:true});
  await temperature('-0.25');
  await panel.bindings.queue;
  assert.equal(caps.get('measure_temperature'),-0.25);
  assert.equal(panel.diagnostics().temperatureC,-0.25);
  assert.deepEqual(sent,[[4,'-0.3 °C']]);
  const panelSettings = {};
  panel.getStoreValue = key => panelSettings[key];
  panel.setStoreValue = async (key,value) => { panelSettings[key] = value; };
  const setCorrection = require('../lib/Studio').prototype.savePanelTemperature.bind({device:()=>panel,publication:()=>({needsDeploy:false,temperaturePlacementPending:false})});
  assert.deepEqual(await setCorrection({panelId:'panel',temperatureOffset:1.2}),{temperatureOffset:1.2});
  assert.equal(caps.get('measure_temperature'),0.95);
  assert.equal(panel.diagnostics().temperatureC,-0.25);
  assert.deepEqual(sent.at(-1),[4,'1.0 °C']);
  await assert.rejects(setCorrection({panelId:'panel',temperatureOffset:1.23}),/één decimaal/);
  await temperature('false');
  assert.equal(panel.diagnostics().temperatureC,-0.25);
  await temperature('null');
  await panel.bindings.queue;
  assert.equal(panel.diagnostics().temperatureC,null);
  assert.deepEqual(sent.at(-1),[4,'—']);
});

test('a panel switch immediately selects matching dynamic icons until the source reports back',async t=>{
  const {panel,store,flows}=panelFixture();
  const {studio,runtime:{native}}=panel.homey.app;
  const source='lamp|onoff',writes=[];
  const dynamic={mode:'exact',selector:true,rules:[{value:'off'},{value:'on'}]};
  const design=store.studioApplied.panel.native;
  design.switches=[{page:1,index:2,source}];
  design.values=[{id:1,source,dynamic},{id:2,source,dynamic},{id:3,source,raw:true}];
  panel.nativeDesignReady=true;
  let update;
  panel.homey.app.getHomeyDeviceById=async()=>({
    capabilitiesObj:{onoff:{type:'boolean',value:false}},
    makeCapabilityInstance(_id,listener){update=listener;return {destroy(){}};},
  });
  native.value=async(_panel,id,value)=>writes.push([id,value]);
  native.button=async()=>{};
  await panel.bindings.start();
  t.after(()=>panel.bindings.stop());
  writes.length=0;
  let reject;
  studio.runCapabilityButtonAction=()=>new Promise((_resolve,fail)=>{reject=fail;});
  studio.readNativeSwitchStates=async()=>new Map([[source,false]]);
  const press=(sequence,code)=>panel.receive({id:'panel',path:'core/button/input',
    data:Buffer.from([1,3,code,sequence,0,0,0,0,0,0,0])});
  const first=press(1,6);
  await panel.bindings.queue;
  assert.deepEqual(writes,[[1,'1'],[2,'1']]);
  assert.equal(panel.bindings.values.get(source).value,false);
  assert.deepEqual(flows,[]);
  reject(new Error('offline'));
  await assert.rejects(first,/offline/);
  await panel.bindings.queue;
  assert.deepEqual(writes.slice(2),[[1,'0'],[2,'0']]);
  studio.runCapabilityButtonAction=async()=>{};
  await press(2,6);
  await panel.bindings.queue;
  assert.deepEqual(writes.slice(4),[[1,'1'],[2,'1']]);
  update(false);
  await panel.bindings.queue;
  assert.deepEqual(writes.slice(6),[[1,'0'],[2,'0']]);

  t.mock.timers.enable({apis:['setTimeout']});
  const old=panel.bindings.previewSwitchIcons(source,true);
  await panel.bindings.queue;
  panel.bindings.previewSwitchIcons(source,false);
  await panel.bindings.queue;
  assert.deepEqual(writes.slice(-2),[[1,'0'],[2,'0']]);
  panel.bindings.previewSwitchIcons(source,true);
  old();
  await panel.bindings.queue;
  assert.deepEqual(writes.slice(-2),[[1,'1'],[2,'1']]);
  t.mock.timers.tick(15000);
  await panel.bindings.queue;
  assert.deepEqual(writes.slice(-2),[[1,'0'],[2,'0']]);
  assert.equal(panel.bindings.previewSwitchIcons('other|onoff',true),undefined);
  await press(3,6);
  await panel.bindings.queue;
  update(true);
  await panel.bindings.queue;
  const count=writes.length;
  t.mock.timers.tick(15000);
  await panel.bindings.queue;
  assert.equal(writes.length,count);
  assert.equal(panel.bindings.values.get(source).value,true);
});

test('placement releases a pending panel handshake before replaying dynamic values',async()=>{
  const Placement=require('../lib/features/placement/StudioPlacement');
  const {panel,store}=panelFixture();
  const studio=panel.homey.app.studio, placement=new Placement(studio), seen=[];
  Object.assign(studio,{app:panel.homey.app,homey:panel.homey,uploading:placement.uploading});
  store.studioApplied.panel.native.token='78563412';
  panel.bindings.compiled={};
  const source='gate|onoff';
  store.studioApplied.panel.native.values=[{id:43,source,item:{hideUnit:true},
    dynamic:{mode:'exact',selector:true,rules:[{value:'off'},{value:'on'}]}}];
  panel.bindings.values.set(source,{value:false});
  panel.homey.app.runtime.native.value=async(_id,field,text)=>seen.push([field,text]);
  panel.refresh=async()=>{};
  studio.readNativeSwitchStates=async()=>new Map();
  panel.homey.app.runtime.native.confirmSwitchSync=async()=>{
    assert.equal(studio.uploading.has('panel'),false);
    seen.push('ack');
    return true;
  };
  const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,0,1);
  studio.readConfirmed=async()=>{
    await panel.receiveSwitchSync(state);
    await panel.receiveSwitchSync(state);
    assert.equal(panel.startupSyncPending,true);
    assert.deepEqual(seen,[]);
    return {designToken:'78563412'};
  };
  // A superseded placement still has to release the active design's handshake.
  await placement.deployNative(panel,{audioUpgradeToken:'deadbeef'});
  await new Promise(resolve=>setImmediate(resolve));
  await panel.initialRecovery;
  assert.equal(panel.startupSyncPending,false);
  assert.deepEqual(seen,['ack',[43,'0']]);
  panel.bindings.values.set(source,{value:true});
  await panel.bindings.render();
  assert.deepEqual(seen.at(-1),[43,'1']);
});

test('visible switches are confirmed before Homey replays other startup values',async()=>{
  const {panel,store}=panelFixture();
  const studio=panel.homey.app.studio, native=panel.homey.app.runtime.native;
  const applied=store.studioApplied.panel.native, seen=[];
  applied.token='78563412';
  applied.switches=[{page:1,index:2,source:'lamp|onoff'},{page:2,index:3,source:'hall|onoff'}];
  panel.firmwareVersion='0.3.84';
  panel.nativeDesignReady=true;
  panel.bindings.compiled={};
  panel.bindings.replay=async()=>seen.push('replay');
  panel.refresh=async()=>{};
  let valid=false;
  studio.readNativeSwitchStates=async switches=>{
    assert.equal(switches.length,1);
    assert.equal(switches[0].source,'lamp|onoff');
    return new Map([['lamp|onoff',true]]);
  };
  native.confirmSwitchSync=async(_id,state,on)=>{
    assert.equal(state[8],1);assert.equal(state[9],1);assert.equal(on,1);
    seen.push('ack');return valid;
  };
  const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,1,1);
  await panel.receiveSwitchSync(state);
  assert.equal(panel.startupSyncPending,true);
  assert.deepEqual(seen,['ack']);
  valid=true;
  await panel.syncVisibleSwitches();
  await panel.initialRecovery;
  assert.equal(panel.startupSyncPending,false);
  assert.equal(panel.bindings.nativeSent.get('left_1_1'),true);
  assert.deepEqual(seen,['ack','ack','replay']);
});

test('reconnect sends time, date and active screen readings while switch lookup is pending',async()=>{
  const {panel,store}=panelFixture();
  const {studio,runtime:{native}}=panel.homey.app;
  const {native:applied}=store.studioApplied.panel;
  applied.token='78563412';
  applied.values=[
    {id:1,source:'studio-system|panel_ram',raw:true},
    {id:2,source:'studio-system|time',raw:true},
    {id:3,source:'studio-system|date',raw:true},
    {id:4,source:'sensor|measure_temperature',raw:true},
    {id:5,source:'cold|measure_temperature',raw:true},
  ];
  applied.switches=[{page:1,index:2,source:'lamp|onoff'}];
  const traffic=[];
  panel.bindings.compiled={};
  panel.bindings.values.set('sensor|measure_temperature',{value:16});
  panel.bindings.values.set('cold|measure_temperature',{value:8});
  let resolveSwitches;
  studio.readNativeSwitchStates=()=>new Promise(resolve=>{resolveSwitches=resolve;});
  native.value=async(_id,id,text)=>traffic.push(['value',id,text]);
  native.button=async()=>assert.fail('switch already confirmed in startup handshake');
  native.confirmSwitchSync=async()=>{traffic.push(['switch']);return true;};
  panel.refresh=async()=>{};
  await panel.receiveSwitchSync(Buffer.of(1,0,0,0,0,0,0,1,1,1,1));
  await panel.initialDisplayReplay;
  assert.deepEqual(traffic,[],'A different design token must never receive values');
  const syncing=panel.receiveSwitchSync(Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,1,1));
  await panel.initialDisplayReplay;
  assert.deepEqual(traffic.map(([kind,id])=>[kind,id]),[['value',2],['value',3],['value',4]]);
  assert.equal(traffic[2][2],'16');
  assert.equal(panel.startupSyncPending,true);
  resolveSwitches(new Map([['lamp|onoff',true]]));
  await syncing;
  await panel.initialRecovery;
  assert.deepEqual(traffic.slice(3).map(([kind,id])=>[kind,id]),[['switch',undefined],['value',1],['value',5]]);
});

test('initial synchronization divides large configurations into at most ten groups',()=>{
 const {initialGroupSize}=require('../lib/InitialValueQueue');
 for(const phases of [[16,430],[4,9,180,210],[71,82,113,199],[0,932]]){
  const size=initialGroupSize(phases);
  const groups=phases.reduce((count,items)=>count+Math.ceil(items/size),0);
  assert(groups<=10);
 }
});

test('one Homey startup queue serves both visible pages before background and yields to live values',async()=>{
  const {panel:first,store}=panelFixture();
  const {panel:second}=panelFixture();
  const app=first.homey.app, trace=[];
  second.homey=first.homey;
  second.getData=()=>({id:'second'});
  second.nativeId='b63fe4';
  const base=store.studioApplied.panel;
  const fields=[
    {id:1,source:'sensor|measure_temperature',raw:true},
    ...Array.from({length:8},(_,index)=>({id:index+2,source:'hidden|field_'+index,raw:true})),
  ];
  base.native.values=fields;
  const replace=(snapshot,id)=>({...snapshot,state:{...snapshot.state,panels:[{...snapshot.state.panels[0],id}]}});
  DesignStorage.save(first.homey.settings,{panel:base,second:replace(base,'second')});
  let release,ready;
  const paused=new Promise(resolve=>{release=resolve;});
  const firstHidden=new Promise(resolve=>{ready=resolve;});
  app.runtime.native.value=async(id,field,value)=>{
    trace.push([id,field,value]);
    if(id===first.nativeId&&field===2){ready();await paused;}
  };
  for(const panel of [first,second]){
    panel.nativeDesignReady=true;
    panel.bindings.compiled={};
    for(const field of fields)panel.bindings.values.set(field.source,{value:15});
  }
  const replays=[first.bindings.replay(),second.bindings.replay()];
  await firstHidden;
  assert.deepEqual(trace.slice(0,3),[[first.nativeId,1,'15'],[second.nativeId,1,'15'],[first.nativeId,2,'15']]);
  first.bindings.setValue(fields[0].source,{value:16});
  const live=first.bindings.enqueueSource(first.bindings.generation,fields[0].source);
  release();
  await live;
  await Promise.all(replays);
  assert(trace.findIndex(([,field,value])=>field===1&&value==='16')<trace.findIndex(([id,field])=>id===second.nativeId&&field===2));
});

test('Homey leaves a returning panel unavailable until a fresh status read succeeds',async()=>{
  const {panel}=panelFixture();
  panel.firmwareVersion='0.3.131';
  let available=false,checks=0,responding=false;
  panel.getAvailable=()=>available;
  panel.setAvailable=async()=>{available=true;};
  panel.setUnavailable=async()=>{available=false;};
  panel.refresh=async()=>{
    checks++;
    if(!responding)throw new Error('No fresh panel reply');
    await panel.setAvailable();
  };
  const online={path:'probe/availability',data:Buffer.from('online'),retained:true};
  await panel.receiveNative(online);
  assert.equal(available,false);
  responding=true;
  await panel.receiveNative(online);
  assert.equal(available,true);
  await panel.receiveNative(online);
  assert.equal(checks,2);
});

test('a live reconnect requests a fresh handshake after an in-flight panel refresh',async()=>{
  const {panel}=panelFixture();
  panel.firmwareVersion='0.3.222';
  panel.nativeDesignReady=true;
  panel.switchSyncState=Buffer.alloc(12);
  const online={path:'probe/availability',data:Buffer.from('online'),retained:false};
  let release,checked,checks=0;
  panel.refreshing=new Promise(resolve=>{release=resolve;});
  const refreshed=new Promise(resolve=>{checked=resolve;});
  panel.homey.app.runtime.native.readSwitchSync=async()=>{};
  panel.refreshAvailability=async()=>{
    assert.equal(panel.refreshing,null);
    assert.equal(panel.startupSyncPending,true);
    assert.equal(panel.switchSyncState,undefined);
    checks++;
    checked();
  };
  panel.observeSwitchSyncAvailability(online);
  await panel.receiveNative(online);
  assert.equal(checks,0);
  panel.refreshing=null;
  release();
  await refreshed;
  assert.equal(checks,1);
});

test('Homey retries only a missing startup handshake and shares an in-flight read',async()=>{
  const {panel}=panelFixture();
  panel.firmwareVersion='0.3.222';
  let release,reads=0;
  panel.homey.app.runtime.native.readSwitchSync=()=>{
    reads++;
    return new Promise(resolve=>{release=resolve;});
  };
  await panel.syncVisibleSwitches();
  assert.equal(reads,0);
  panel.startupSyncPending=true;
  const first=panel.syncVisibleSwitches();
  await panel.syncVisibleSwitches();
  assert.equal(reads,1);
  release();
  await first;
  const retry=panel.syncVisibleSwitches();
  assert.equal(reads,2);
  panel.startupSyncPending=false;
  release();
  await retry;
  await panel.syncVisibleSwitches();
  assert.equal(reads,2);
});

test('a live overview change skips ahead of remaining startup replay writes',async()=>{
  const {panel,store}=panelFixture();
  const native=panel.homey.app.runtime.native;
  const bindings=panel.bindings;
  const sources=['first|onoff','second|onoff','changed|onoff'];
  store.studioApplied.panel.native.values=sources.map((source,index)=>({
    id:index+1,source,devicePage:true,valueMedia:{text:{choices:[],fallback:'status'}},
  }));
  panel.nativeDesignReady=true;
  bindings.compiled={};
  const traffic=[];
  let release,started;
  const writing=new Promise(resolve=>{started=resolve;});
  const writingFirst=new Promise(resolve=>{release=resolve;});
  native.value=async(_id,id)=>{
    traffic.push(id);
    if(id===1){started();await writingFirst;}
  };
  const replay=bindings.replay();
  await writing;
  bindings.setValue(sources[2],{value:true});
  const update=bindings.enqueueSource(bindings.generation,sources[2]);
  release();
  await replay;
  await update;
  assert.deepEqual(traffic,[1,3,2]);
  assert.equal(bindings.overviewReplay,undefined);
});

test('pairing view uses Homey promise API for discovered and manually addressed panels',async()=>{
  for(const manual of [false,true]) {
    const elements=new Map(),created=[],events=[];let done=false;
    const element=id=>{if(!elements.has(id))elements.set(id,{hidden:true,value:'192.0.2.2',addEventListener(_event,fn){this.submit=fn;}});return elements.get(id);};
    const Homey={__:key=>key,setTitle:()=>{},done:()=>{done=true;},
      emit:async(name,args)=>{events.push([name,args]);return name==='manual_connection_setup'?[{data:{id:manual?'manual_connection':'panel'},name:'Panel'}]:{data:{id:'panel'},name:'Panel'};},
      createDevice:async device=>{created.push(device);}};
    const html=readFileSync(join(__dirname,'../drivers/panel_hardware/pair/my_connect.html'),'utf8');
    vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1],{Homey,document:{getElementById:element}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(element('connection').hidden,!manual);
    if(manual){assert.equal(done,false);await element('connection').submit({preventDefault:()=>{}});}
    assert.equal(done,true);assert.equal(created.length,1);assert.equal(created[0].data.id,'panel');
    assert.equal(events.length,manual?2:1);
  }
});

test('pairing view offers another ownership check only after an ownership warning',async()=>{
 const elements=new Map(),created=[],events=[];
 let result;
 const element=id=>{
  if(!elements.has(id))elements.set(id,{hidden:true,value:'',addEventListener(_type,fn){this.submit=fn;}});
  return elements.get(id);
 };
 const Homey={__:key=>key,setTitle(){},done(){},
  async emit(name,input){
   if(name==='manual_connection_setup')return [{data:{id:'manual_connection'}}];
   events.push(input);
   if(result instanceof Error)throw result;
   return result;
  },
  async createDevice(device){created.push(device);}
 };
 const html=readFileSync(join(__dirname,'../drivers/panel_hardware/pair/my_connect.html'),'utf8');
 assert.match(html,/<button[^>]+id="check-owner"[^>]+type="submit"[^>]+form="connection"[^>]+hidden/);
 vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1],{Homey,document:{getElementById:element}});
 await new Promise(resolve=>setImmediate(resolve));
 const retry=element('check-owner'),submit=()=>element('connection').submit({preventDefault(){}});
 assert.equal(retry.hidden,true);
 element('address').value='192.0.2.21';element('pair-code').value='ABCDE';
 result={ownershipConflict:true,message:'Still owned'};
 await submit();
 assert.equal(retry.hidden,false);
 assert.equal(element('status').textContent,'Still owned');
 assert.equal(created.length,0);
 result=new Error('Expired');
 await submit();
 assert.equal(retry.hidden,true);
 assert.equal(element('status').textContent,'Expired');
 result={name:'Panel',data:{id:'a63fe4'}};
 await submit();
 assert.equal(retry.hidden,true);
 assert.deepEqual(created,[result]);
 assert.deepEqual(events.map(event=>event.code),['ABCDE','ABCDE','ABCDE']);
});

test('measurement buttons omit dormant static text and icons from the firmware configuration',()=>{
  const state=design(),module=state.modules[0];
  module.right='Testversie';module.actions[1]='none';module.icons=[null,'bulb'];
  module.measurements=[null,{source:'meter|measure_power',unit:'W',decimals:0,color:'soft-blue',ranges:[]}];
  const compiled=compile(state,'panel',{}),row=compiled.buttons[0][1];
  for(const field of ['rightOnText','rightOffText','rightOnSVG','rightOffSVG'])assert.equal(row[field],'');
  assert.equal(module.right,'Testversie','the stored design is preserved when its static face is inactive');
});

test('relative page commands send explicit page numbers with first/last wrapping',async()=>{
  const {panel,sent}=panelFixture();panel.bindings.compiled={pageCount:3};
  for(const [current,command,expected] of [[1,'previous',3],[3,'next',1],[2,'previous',1],[1,'next',2],[3,'first',1]]) {
    panel.page=current+1;await panel.setPage(command);
    assert.equal(sent.at(-1)[2][0],expected);assert.equal(sent.at(-1)[1],'page/set');
  }
  await assert.rejects(panel.setPage(0),/pagina/);
});

test('only a single click changes a switch and held presses still reach Homey',async()=>{
  const {panel,store,flows,writes}=panelFixture();
  const StudioPanelInput=require('../lib/features/panel-control/StudioPanelInput');
  const studio=panel.homey.app.studio;
  studio.homey=panel.homey;
  studio.log=()=>{};
  const panelInput=new StudioPanelInput(studio,{executeButtonAction:async action=>writes.push(action)});
  studio.handleButton=(device,message)=>panelInput.handleButton(device,message);
  store.studioApplied.panel.native={switches:[{page:1,index:2,source:'lamp|onoff'}]};
  store.studioApplied.panel.state.modules[0].longpressActions=['on|other|onoff','none'];
  panel.firmwareVersion='0.3.80';
  panel.nativeDesignReady=true;
  panel.homey.app.studio.runCapabilityButtonAction=async(id,capability,action)=>{
    writes.push([id,capability,action({type:'boolean',setable:true})]);
  };
  const input=(sequence,code,id='panel',retained=false)=>
    panel.receive({id,path:'core/button/input',data:Buffer.from([1,3,code,sequence,0,0,0,0,0,0,0]),retained});
  await input(1,6,'other');
  await input(1,6,'panel',true);
  await input(1,6);
  await input(1,6);
  await input(2,3);
  await input(3,4);
  await input(4,7);
  await input(4,7);
  await input(5,8);
  assert.deepEqual(writes,[['lamp','onoff',true],'on|other|onoff']);
  assert.deepEqual(flows.map(([, , event])=>({...event})),[
    {event:'double',repeatCount:0},{event:'triple',repeatCount:0},
    {event:'long',repeatCount:0},{event:'long',repeatCount:1},
  ]);
  await input(6,5);
  assert.deepEqual(writes.at(-1),['lamp','onoff',false]);
});

test('Homey dim and Flow brightness use the panel controls without changing the level contracts',async()=>{
  const {panel}=panelFixture();
  const calls=[];
  const capabilities=[];
  const app=panel.homey.app;
  app.homey=panel.homey;
  app.studio={devices:()=>[panel]};
  app.runtime.native.setBrightness=async(id,levels)=>calls.push([id,levels]);
  panel.safeSetCapabilityValue=async(id,value)=>capabilities.push([id,value]);
  const Flows=require('../lib/StudioFlows');
  await panel.setBrightness(.4);
  await new Flows(app).action('set_dim',{device:panel,large:33.4,led:0});
  assert.deepEqual(calls,[
    [panel.nativeId,{main:40,mini:40,led:undefined}],
    [panel.nativeId,{main:33,mini:undefined,led:0}],
  ]);
  assert.deepEqual(capabilities,[['dim',.4]]);
  await assert.rejects(panel.setBrightness(1.1),/Ongeldige helderheid/);
  assert.equal(calls.length,2);
});

test('release cancels pending numeric hold events before the Homey message queue catches up',async()=>{
  const {panel,writes,flows}=panelFixture();
  panel.nativeDesignReady=true;
  const Runtime=require('../lib/StudioRuntime');
  const runtime=new Runtime({homey:panel.homey});
  runtime.panels.set('panel',panel);
  const input=(seq,code)=>runtime.receive('buttonplus/a63fe4/core/button/input',
    Buffer.from([1,3,code,seq,0,0,0,0,0,0,0]),false);

  await input(1,7);
  assert.equal(writes[0].event,'longpress');
  assert.equal(writes[0].stillHeld(),true);
  const queuedRepeat=input(2,8);
  const queuedRelease=input(3,1);
  assert.equal(writes[0].stillHeld(),false);
  await Promise.all([queuedRepeat,queuedRelease]);
  assert.equal(writes[1].event,'repeat');
  assert.equal(writes[1].stillHeld(),false);
  assert.deepEqual(flows.map(([, ,event])=>event.repeatCount),[0,1,0]);
  await input(4,7);
  assert.equal(writes.at(-1).stillHeld(),true);
});

test('double and triple clicks run their own actions even when the single click is a local toggle',async()=>{
  const {panel,store,flows}=panelFixture();
  const Studio=require('../lib/Studio'),app=panel.homey.app;
  app.homey=panel.homey;app.log=()=>{};
  const studio=new Studio(app);app.studio=studio;
  const applied=store.studioApplied.panel;
  applied.state.modules[0].doubleActions=['adjust|speaker|volume_set|20','previous'];
  applied.state.modules[0].tripleActions=['off|speaker|onoff','none'];
  applied.native.switches=[{page:1,index:2,source:'lamp|onoff'}];
  panel.nativeDesignReady=true;
  const actions=[];
  studio.buttonActions.runNumericButtonAction=async action=>actions.push(action.type);
  studio.buttonActions.runCapabilityButtonAction=async(id,capability,next)=>actions.push([id,capability,next({type:'boolean',setable:true,value:true})]);
  panel.setPage=async page=>actions.push(page);
  const input=(seq,button,code)=>panel.receive({id:'panel',path:'core/button/input',
    data:Buffer.of(1,button,code,seq,0,0,0,0,0,0,0)});
  await input(1,3,3);
  await input(1,3,3);
  await input(2,3,4);
  await input(3,4,3);
  await input(4,4,2);
  await input(5,3,6);
  assert.deepEqual(actions,['adjust',['speaker','onoff',false],'previous','next',['lamp','onoff',true]]);
  assert.deepEqual(flows.map(([, , event])=>event.event),['double','triple','double','clicked']);
});

test('only navigation buttons with their own multi-click action wait for click recognition',async()=>{
  const state=design();
  const {compileDesign}=require('../lib/native/CompileDesign');
  const hardware={info:{firmware:'0.3.77',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const flags=async()=> (await compileDesign(state,'panel',hardware)).wire[8+5+4+3*7+6]&3;
  assert.equal(await flags(),2);
  state.modules[0].doubleActions=['none','previous'];
  assert.equal(await flags(),0);
});

test('main screen buttons run the placed screen’s six actions through native events',async()=>{
  const {panel,store}=panelFixture();
  const Studio=require('../lib/Studio'),app=panel.homey.app;
  app.homey=panel.homey;app.log=()=>{};
  const studio=new Studio(app);app.studio=studio;
  panel.nativeDesignReady=true;
  const [screen]=store.studioApplied.panel.state.screens;
  screen.mainButtons={
    actions:['previous','toggle|lamp|onoff'],
    doubleActions:['on|left-double|onoff','off|right-double|onoff'],
    tripleActions:['flow|left-triple','next'],
  };
  const calls=[];
  panel.setPage=async action=>calls.push(action);
  studio.buttonActions.runButtonFlow=async(type,id)=>calls.push([type,id]);
  studio.buttonActions.runCapabilityButtonAction=async(id,capability,next)=>
    calls.push([id,capability,next({type:'boolean',setable:true,value:false})]);
  const input=(seq,button,code)=>panel.receive({id:'panel',path:'core/button/input',
    data:Buffer.of(1,button,code,seq,0,0,0,0,0,0,0)});
  for(const [seq,button,code] of [[1,1,2],[2,1,3],[2,1,3],[3,1,4],[4,2,2],[5,2,3],[6,2,4],[7,1,7]])
    await input(seq,button,code);
  assert.deepEqual(calls,['previous',['left-double','onoff',true],['flow','left-triple'],
    ['lamp','onoff',true],['right-double','onoff',false],'next']);
  delete screen.mainButtons.doubleActions;
  delete screen.mainButtons.tripleActions;
  DesignStorage.invalidate(panel.homey.settings);
  await input(8,1,2);
  assert.equal(calls.length,6,'a lone navigation click is handled by the firmware');
});

test('main screen lighting and deferred navigation are included in the native design',async()=>{
  const state=design();
  const {compileDesign}=require('../lib/native/CompileDesign');
  const hardware={info:{firmware:'0.3.78',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const [screen]=state.screens;
  state.screens.push({id:'other',name:'Other',elements:[]});
  state.panels[0].pages.push({id:'other',name:'Other',screen:'other',modules:[],enabled:true});
  screen.mainButtons={
    actions:['previous','next'],doubleActions:['none','previous'],
    highlightColorId:'bright-blue',
    lights:[{frontColorId:'bright-orange',rearColorId:'soft-blue',glow:true},{}],
  };
  const {wire}=await compileDesign(state,'panel',hardware);
  const core=wire.subarray(8,8+wire.readUInt32LE(4));
  const first=5+4,other=first+60;
  assert.deepEqual([...core.subarray(2,5)],[0,0,255]);
  assert.deepEqual([...core.subarray(first,first+7)],[255,128,0,111,145,173,13]);
  assert.equal(core[first+13],0);
  assert.equal(core[other+6],1);
  assert.equal(core[other+13],2);
  state.screens[1].mainButtons={actions:['previous','next'],highlightColorId:'bright-red',lights:[{glow:true},{}]};
  await assert.rejects(compileDesign(state,'panel',hardware),/dezelfde highlightkleur/);
});

test('editor cleanup is armed only after the final overlapping editor request finishes',async()=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.create(Runtime.prototype);
 let scheduled=0,finishFirst,finishSecond;
 runtime.scheduleEditorCleanup=()=>{scheduled++;};
 const first=runtime.editorWork(()=>new Promise(resolve=>{finishFirst=resolve;}));
 const second=runtime.editorWork(()=>new Promise(resolve=>{finishSecond=resolve;}));
 finishFirst('first');
 assert.equal(await first,'first');
 assert.equal(scheduled,0);
 finishSecond('second');
 assert.equal(await second,'second');
 assert.equal(scheduled,1);
 await assert.rejects(runtime.editorWork(()=>Promise.reject(new Error('timeout'))),/timeout/);
 assert.equal(scheduled,2);
});

test('editor work expedites cleanup under heap pressure at most once per cooldown',async()=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.create(Runtime.prototype);
 const delays=[];
 runtime.scheduleEditorCleanup=delay=>delays.push(delay);
 const externalBuffer=Buffer.alloc(48*1024*1024);
 assert.equal(await runtime.editorWork(async()=>externalBuffer),externalBuffer);
 runtime.lastMemoryCleanup=performance.now();
 assert.equal(await runtime.editorWork(async()=>externalBuffer),externalBuffer);
 assert.deepEqual(delays,[1000,undefined]);
});

test('a live value selects only the matching display and switch bindings',()=>{
 const bindings=Object.create(Bindings.prototype);
 const temperature={id:1,source:'sensor|measure_temperature'};
 const lamp={id:2,source:'lamp|onoff'};
 const switchBinding={page:1,index:0,source:'lamp|onoff'};
 const design={values:[temperature,lamp],switches:[switchBinding]};
 assert.deepEqual(bindings.selectBindings(design,new Set([temperature.source])),
   {values:[temperature],switches:[]});
 assert.deepEqual(bindings.selectBindings(design,new Set([lamp.source])),
   {values:[lamp],switches:[switchBinding]});
 assert.deepEqual(bindings.selectBindings(design,new Set([lamp.source,temperature.source])),
   {values:[temperature,lamp],switches:[switchBinding]});
 assert.deepEqual(bindings.selectBindings({values:[lamp]},new Set([temperature.source])),
   {values:[],switches:[]});
});

test('Homey never schedules a controller time for the active NTP design',()=>{
 const panel={firmwareVersion:'0.3.266'};
 const bindings=new Bindings(panel);
 const time={id:1,source:'studio-system|time',item:{valueFormat:'raw'}};
 const date={id:2,source:'studio-system|date-line-full',item:{valueFormat:'raw'}};
 const day={id:3,source:'studio-system|weather-day-1-relative',item:{valueFormat:'raw'}};
 const design={values:[time,date,day],sections:{'0b0000':'confirmed'}};
 assert.deepEqual([...bindings.controllerClockSources(design)],[day.source]);
 assert.deepEqual([...bindings.controllerClockSources({values:design.values})],[time.source,date.source,day.source]);
 panel.firmwareVersion='0.3.128';
 assert.deepEqual([...bindings.controllerClockSources(design)],[time.source,date.source,day.source]);
});

test('Homey leaves old NTP clock bindings to the panel on initialization and replay',async()=>{
 const {panel,store}=panelFixture();
 const native=store.studioApplied.panel.native;
 native.token='12345678';
 native.sections={'0b0000':'confirmed'};
 native.values=[
  {id:2,source:'studio-system|date-day',raw:true},
  {id:3,source:'studio-system|date-month',raw:true},
  {id:5,source:'studio-system|time',raw:true},
  {id:6,source:'studio-system|date-weekday',raw:true},
  {id:7,source:'studio-system|panel_ip',raw:true},
 ];
 const writes=[];
 panel.nativeDesignReady=true;
 panel.firmwareVersion='0.3.266';
 panel.bindings.compiled={};
 panel.homey.app.runtime.native.value=async(_panel,id)=>writes.push(id);
 panel.homey.app.runtime.native.syncStandbyClock=async()=>assert.fail('NTP panels do not get host time');
 await panel.updateDateAndTime(new Date());
 await panel.bindings.replay();
 assert.deepEqual(writes,[7]);
});

test('price refresh stays idle on the Home screen and stops when leaving Energy',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout']});
 const readings=[];
 const source='studio-energy-prices|today_position@template:prices';
 const design={state:{panels:[{id:'p',pages:[{enabled:true},{enabled:true,templateId:'prices'}]}],
   pageTemplates:[{id:'prices',kind:'energy'}]},native:{values:[{source}]}};
 const panel={page:2,getData:()=>({id:'p'}),homey:{
   settings:{get:()=>({p:design})},
   app:{studio:{canUpload:()=>true,priceReadings:async group=>{readings.push(group);return new Map();}},runtime:{}},
 }};
 const bindings=new Bindings(panel);
 const applied=DesignStorage.runtime(panel.homey.settings).p;
 t.after(()=>bindings.stop());
 bindings.updatePriceClock(applied);
 t.mock.timers.tick(60000);
 assert.deepEqual(readings,[]);
 panel.page=3;
 bindings.updatePriceClock(applied);
 t.mock.timers.tick(60000);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(readings,[[source]]);
 panel.page=2;
 bindings.updatePriceClock(applied);
 t.mock.timers.tick(60000);
 assert.deepEqual(readings,[[source]]);
});

test('Homey corrects the standby clock only on available panels outside placement',async()=>{
 const Runtime=require('../lib/StudioRuntime');
 const calls=[];
 const panel=(id,options={})=>({nativeId:id,firmwareVersion:'0.3.266',getData:()=>({id}),...options});
 const ids=[
   panel('online'),panel('offline',{getAvailable:()=>false}),panel('disabled',{disabled:true}),
   panel('repairing',{repairing:true}),panel('placing'),panel('stopped',{stopped:true}),panel('ntp'),
 ];
 const homey={clock:{getTimezone:()=> 'Europe/Amsterdam'},settings:{get:key=>key==='studioApplied'?
   {ntp:{active:true,native:{sections:{'0b0000':'confirmed'}}}}:undefined}};
 const runtime=new Runtime({homey,studio:{uploading:new Set(['placing'])}});
 runtime.panels=new Map(ids.map(panel=>[panel.nativeId,panel]));
 runtime.panelConnection.native={syncStandbyClock:async(...args)=>calls.push(args)};
 await runtime.refreshStandbyClocks();
 assert.equal(calls.length,1);
 const [id,firmware,date,zone]=calls[0];
 assert.deepEqual([id,firmware,zone],['online','0.3.266','Europe/Amsterdam']);
 assert(date instanceof Date);
 runtime.closed=true;
 await runtime.refreshStandbyClocks();
 assert.equal(calls.length,1);
});

test('memory cleanup stays out of recent button work',()=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.assign(Object.create(Runtime.prototype),{
   app:{studio:{busy:false}},queues:new Map(),lastPanelInput:performance.now(),
 });
 assert.equal(runtime.memoryCleanupIdle(),false);
 runtime.lastPanelInput=performance.now()-2000;
 assert.equal(runtime.memoryCleanupIdle(),true);
});

test('placement checks memory pressure before cleaning and keeps the panel work reservation',async()=>{
 const Runtime=require('../lib/StudioRuntime');
 const studio={busy:true,uploading:new Set(['panel'])};
 const runtime=Object.assign(Object.create(Runtime.prototype),{app:{studio},queues:new Map()});
 const low={total_physical_size:32*1024*1024,external_memory:4*1024*1024};
 const high={...low,total_physical_size:52*1024*1024};
 const collections=[];
 runtime.collectEditorGarbage=async(reason,panel)=>{
  if(runtime.memoryCleanupIdle(panel))collections.push([reason,panel]);
 };
 await runtime.preparePlacementMemory('panel',low);
 await runtime.preparePlacementMemory('panel',high);
 assert.deepEqual(collections,[['placement-preparation','panel']]);
 runtime.lastMemoryCleanup=performance.now();
 await runtime.preparePlacementMemory('panel',high);
 assert.equal(collections.length,1);
 runtime.memoryPressurePending=true;
 await runtime.preparePlacementMemory('panel',low);
 assert.equal(collections.length,2);
 runtime.queues.set('panel',{});
 await runtime.preparePlacementMemory('panel',high);
 runtime.queues.clear();
 await runtime.preparePlacementMemory('other',high);
 studio.firmwareService={job:{status:'running'}};
 await runtime.preparePlacementMemory('panel',high);
 assert.equal(collections.length,2);
 assert.equal(runtime.memoryCleanupIdle(),false);
});

test('memory warnings request earlier cleanup with diagnostics off and repeated requests share a timer',()=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.assign(Object.create(Runtime.prototype),{app:{},diagnostics:{enabled:false}});
 try{
  runtime.scheduleEditorCleanup();
  const routine=runtime.editorCleanupTimer;
  const routineTime=runtime.editorCleanupAt;
  runtime.onMemoryWarning({count:1});
  assert.equal(runtime.memoryPressurePending,true);
  assert.notEqual(runtime.editorCleanupTimer,routine);
  assert(runtime.editorCleanupAt<routineTime);
  const urgent=runtime.editorCleanupTimer;
  runtime.onMemoryWarning({count:2});
  runtime.schedulePlacementCleanup();
  assert.equal(runtime.editorCleanupTimer,urgent);
 }finally{
  clearTimeout(runtime.editorCleanupTimer);
 }
});

test('routine editor polls do not reset memory cleanup in Homey or the Desktop bridge',async()=>{
 const Api=require('../api');
 const DesktopBridge=require('../lib/StudioDesktopBridge');
 let heavyRequests=0;
 const homey={settings:{get:key=>key==='studioDesktopClients'?[{token:'fixture-token'}]:undefined}};
 const studio={homey,sync:{revision:()=> 'fixture-revision'},previewValues:sources=>({sources}),catalogue:()=>({devices:[]})};
 homey.app={studio,runtime:{editorWork:work=>{heavyRequests++;return work();}}};
 studio.app=homey.app;
 const bridge=new DesktopBridge(studio,{address:'192.0.2.1'});
 const request=(method,route,payload={})=>bridge.request({token:'fixture-token',method,route,payload});
 assert.deepEqual(await Api.studioRevision({homey}),{syncRevision:'fixture-revision'});
 assert.deepEqual(await Api.studioPreviewValues({homey,body:{sources:[]}}),{sources:[]});
 assert.deepEqual(await request('GET','/studio/revision'),{syncRevision:'fixture-revision'});
 assert.deepEqual(await request('POST','/studio/live/values',{sources:[]}),{sources:[]});
 assert.equal(heavyRequests,0);
 await Api.studioEditorCatalogue({homey});
 await request('GET','/studio/editor/catalogue');
 assert.equal(heavyRequests,2);
});


test('Homey reuses SDK Flow definitions and defers placement and PIN modules until needed',()=>{
  const flows=new StudioFlows({homey:{manifest:{flow:{triggers:[]}}}});
  flows.register();
  assert.equal(flows.cards.size,0);
  const {execFileSync}=require('node:child_process');
  const loaded=JSON.parse(execFileSync(process.execPath,['-e',`
    require('./lib/StudioRuntime');
    console.log(JSON.stringify(['./app.json','./lib/native/PinPrompt','./lib/features/placement/PlacementArchive']
      .filter(name=>require.cache[require.resolve(name)])));
  `],{cwd:join(__dirname,'..'),encoding:'utf8'}));
  assert.deepEqual(loaded,[]);
});

test('startup releases shared device reads while live listeners keep receiving values',async t=>{
  const {panel,store}=panelFixture();
  const values=store.studioApplied.panel.native.values=[
    {id:1,source:'sensor|measure_temperature',raw:true},
    {id:2,source:'sensor|measure_humidity',raw:true},
  ];
  const callbacks=new Map();
  const devices=new Map([['sensor',Promise.resolve({
    capabilitiesObj:{measure_temperature:{value:16},measure_humidity:{value:50}},
    makeCapabilityInstance(id,callback){
      callbacks.set(id,callback);
      return {destroy:()=>callbacks.delete(id)};
    },
  })]]);
  const bindings=panel.bindings;
  t.after(()=>bindings.stop());
  bindings.initialValues.takePrimed=()=>({token:'aa',expires:Date.now()+10000,devices});
  panel.nativeDesignReady=true;
  const sent=[];
  panel.homey.app.runtime.native.value=async(_id,id,value)=>sent.push([id,value]);
  await bindings.start(true);
  assert.equal(devices.size,0);
  assert.equal(callbacks.size,2);
  sent.length=0;
  callbacks.get('measure_temperature')(29);
  await bindings.queue;
  assert.equal(bindings.values.get(values[0].source).value,29);
  assert.deepEqual(sent,[[1,'29']]);
});

test('background collection requires new growth, cooldown and idle panel input',async t=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.assign(Object.create(Runtime.prototype),{
  app:{studio:{}},queues:new Map(),diagnostics:{record(){},error:assert.fail},nativeTrimUnavailable:true,
 });
 let check;
 t.mock.method(global,'setInterval',fn=>{check=fn;return {unref(){}};});
 await runtime.collectEditorGarbage('editor');
 const calls=[];
 runtime.collectEditorGarbage=reason=>calls.push(reason);
 runtime.cleanedBytes=0;
 check();
 runtime.lastMemoryCleanup=-Infinity;
 runtime.cleanedBytes=Infinity;
 check();
 runtime.cleanedBytes=0;
 runtime.lastPanelInput=performance.now();
 check();
 runtime.lastPanelInput=-Infinity;
 runtime.editorCleanupTimer={};
 check();
 runtime.editorCleanupTimer=null;
 assert.deepEqual(calls,[]);
 check();
 assert.deepEqual(calls,['background']);
 runtime.closed=true;
 check();
 assert.equal(calls.length,1);
});

test('idle native trim returns allocator pages independently without collecting JavaScript',async t=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.assign(Object.create(Runtime.prototype),{
  app:{studio:{}},queues:new Map(),diagnostics:{record(){},error:assert.fail},
 });
 let check,trimmed=0;
 t.mock.method(global,'setInterval',fn=>{check=fn;return {unref(){}};});
 runtime.trimIdleNativeMemory=()=>{trimmed++;runtime.lastNativeTrim=performance.now();return {nativeTrim:true};};
 await runtime.collectEditorGarbage('editor');
 runtime.collectEditorGarbage=assert.fail;
 runtime.lastMemoryCleanup=-Infinity;
 runtime.cleanedBytes=Infinity;
 check();
 assert.equal(trimmed,1);
 runtime.lastNativeTrim=-Infinity;
 runtime.lastPanelInput=performance.now();
 check();
 runtime.lastPanelInput=-Infinity;
 runtime.queues.set('panel',{});
 check();
 runtime.queues.clear();
 assert.equal(trimmed,1);
 check();
 check();
 assert.equal(trimmed,2);
 runtime.lastNativeTrim=-Infinity;
 runtime.nativeTrimUnavailable=true;
 check();
 assert.equal(trimmed,2);
});

test('background collection backs off after a low yield and detects slower growth',async t=>{
 const Runtime=require('../lib/StudioRuntime');
 const runtime=Object.assign(Object.create(Runtime.prototype),{
  app:{studio:{}},queues:new Map(),diagnostics:{record(){},error:assert.fail},nativeTrimUnavailable:true,
 });
 let check;
 t.mock.method(global,'setInterval',fn=>{check=fn;return {unref(){}};});
 await runtime.collectEditorGarbage('editor');
 const calls=[];
 runtime.collectEditorGarbage=reason=>calls.push(reason);
 runtime.lastMemoryCleanup=performance.now()-45000;
 runtime.lowYield=true;
 runtime.cleanedBytes=0;
 check();
 assert.deepEqual(calls,[]);
 runtime.lowYield=false;
 const {total_physical_size,external_memory}=require('node:v8').getHeapStatistics();
 runtime.cleanedBytes=total_physical_size+external_memory-3*1024*1024;
 check();
 assert.deepEqual(calls,[]);
 runtime.lastMemoryCleanup=performance.now()-125000;
 check();
 runtime.lastMemoryCleanup=performance.now()-45000;
 runtime.cleanedBytes-=2*1024*1024;
 check();
 assert.deepEqual(calls,['background','background']);
});

test('failed switch confirmation retries automatically and stops on success or disconnect',async()=>{
  const {panel,store}=panelFixture();
  const {studio,runtime:{native}}=panel.homey.app;
  const applied=store.studioApplied.panel.native;
  applied.token='78563412';
  applied.switches=[{page:1,index:2,source:'lamp|onoff'}];
  panel.firmwareVersion='0.3.394';
  panel.refresh=async()=>{};
  const timers=new Map();
  panel.homey.setTimeout=(fn,ms)=>{timers.set(fn,ms);return fn;};
  panel.homey.clearTimeout=fn=>timers.delete(fn);
  let attempts=0;
  studio.readNativeSwitchStates=async()=>new Map([['lamp|onoff',true]]);
  native.confirmSwitchSync=async()=>++attempts===2;
  const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,1,1);
  await panel.receiveSwitchSync(state);
  await panel.receiveSwitchSync(state);
  assert.equal(attempts,1);
  assert.deepEqual([...timers.values()],[5000]);
  const [retry]=timers.keys();
  timers.delete(retry);
  await retry();
  await panel.initialRecovery;
  assert.equal(attempts,2);
  assert.equal(panel.startupSyncPending,false);
  assert.equal(timers.size,0);
  state[0]++;
  await panel.receiveSwitchSync(state);
  assert.equal(timers.size,1);
  panel.observeSwitchSyncAvailability({path:'probe/availability',retained:false});
  assert.equal(timers.size,0);
  await panel.receiveSwitchSync(state);
  assert.equal(timers.size,1);
  await panel.onUninit();
  assert.equal(timers.size,0);
});

test('one unavailable switch preserves its panel bit and recovers without optional polling',async()=>{
  const {panel,store}=panelFixture();
  const {studio,runtime}=panel.homey.app;
  const applied=store.studioApplied.panel.native;
  applied.token='78563412';
  applied.switches=[{page:1,index:2,source:'lamp|onoff'},{page:1,index:3,source:'hall|onoff'}];
  panel.bindings.compiled={};
  panel.bindings.setValue('hall|onoff',{value:false});
  panel.refresh=async()=>{};
  const timers=new Map(),traffic=[],reads=[];
  panel.homey.setTimeout=(fn,ms)=>{timers.set(fn,ms);return fn;};
  panel.homey.clearTimeout=fn=>timers.delete(fn);
  let available=false;
  studio.app={getHomeyDeviceById:async id=>{
    reads.push(id);
    return {available:id==='lamp'||available,capabilitiesObj:{onoff:{value:id==='lamp'}}};
  }};
  studio.readNativeSwitchStates=require('../lib/Studio').prototype.readNativeSwitchStates;
  const client=runtime.native=new PanelClient({});
  let failOnce=true;
  const errors=[];
  panel.error=error=>errors.push(error.message);
  client.retryRequest=async(id,path,data,reply,accept)=>{
    traffic.push([path,...data]);
    if(path==='core/button/set' && failOnce){
      failOnce=false;
      throw new Error('Interrupted write');
    }
    const response=path==='core/button/states/get'?Buffer.of(1,1,1,3,2):
      path==='core/switch-sync/set'?Buffer.concat([data,Buffer.of(0)]):Buffer.of(data[0],data[1],0);
    assert.ok(accept(response));
    return response;
  };
  const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,3,1);
  await panel.receiveSwitchSync(state);
  await panel.initialRecovery;
  assert.equal(panel.startupSyncPending,false);
  assert.deepEqual(traffic,[['core/button/states/get',0],['core/switch-sync/set',...state.subarray(0,10),3]]);
  await panel.bindings.render();
  assert.equal(traffic.length,2,'a stale Homey value must not overwrite the retained bit');
  assert.equal(timers.size,1);
  available=true;
  const [retry]=timers.keys();
  timers.delete(retry);
  await retry();
  await panel.bindings.queue;
  assert.deepEqual(reads,['lamp','hall','hall']);
  assert.deepEqual(errors,['Interrupted write']);
  assert.equal(timers.size,1);
  const [resend]=timers.keys();
  timers.delete(resend);
  await resend();
  assert.deepEqual(traffic.slice(2),[['core/button/set',1,4,0],['core/button/set',1,4,0]]);
  assert.equal(timers.size,0);
});

test('a late panel snapshot from an old session cannot confirm the new session',async()=>{
  const {panel,store}=panelFixture();
  const {studio,runtime:{native}}=panel.homey.app;
  const applied=store.studioApplied.panel.native;
  applied.token='78563412';
  applied.switches=[{page:1,index:11,source:'office|onoff'}];
  panel.firmwareVersion='0.3.394';
  panel.refresh=async()=>{};
  const confirmations=[];
  const delayed=Promise.withResolvers();
  const reading=Promise.withResolvers();
  studio.readNativeSwitchStates=async()=>new Map();
  native.readButtonStates=()=>{reading.resolve();return delayed.promise;};
  native.confirmSwitchSync=async(_id,state,on)=>{confirmations.push([state[0],on]);return true;};
  const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,0,1,2);
  const old=panel.receiveSwitchSync(state);
  await reading.promise;
  panel.observeSwitchSyncAvailability({path:'probe/availability',retained:false});
  delayed.resolve(new Map([[1,{mask:512,on:0}]]));
  await old;
  assert.deepEqual(confirmations,[]);
  state[0]++;
  native.readButtonStates=async()=>new Map([[1,{mask:512,on:512}]]);
  await panel.receiveSwitchSync(state);
  await panel.initialRecovery;
  assert.deepEqual(confirmations,[[2,512]]);
  await panel.onUninit();
});

test('a failed first switch lookup keeps the Homey subscription for later changes',async()=>{
  const {panel,store}=panelFixture();
  store.studioApplied.panel.native.switches=[{page:1,index:2,source:'lamp|onoff'}];
  const writes=[];
  let update;
  panel.nativeDesignReady=true;
  panel.homey.app.getHomeyDeviceById=async()=>{throw new Error('Offline');};
  panel.homey.app.api={devices:{observeDeviceCapability:(id,key,reading,callback)=>{
    update=callback;
    return {reading,destroy(){}};
  }}};
  panel.homey.app.runtime.native.button=async(...args)=>writes.push(args.slice(1));
  await panel.bindings.start();
  assert.deepEqual(writes,[]);
  update(true,{value:true});
  await panel.bindings.queue;
  update(false,{value:false});
  await panel.bindings.queue;
  assert.deepEqual(writes,[[1,2,true],[1,2,false]]);
  await panel.bindings.stop();
});

test('only the Homey device deletion event triggers layout cleanup, even after shutdown',async()=>{
 const {panel}=panelFixture();
 const removed=[];
 Object.assign(panel.homey.app.studio,{rememberDesktopHandover(){},panelDeleted:id=>removed.push(id)});
 await panel.onUninit();
 assert.deepEqual(removed,[]);
 await panel.onDeleted();
 assert.equal(panel.deleted,true);
 assert.deepEqual(removed,['panel']);
});
