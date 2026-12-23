'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vehicle={id:'ev',name:'EV',class:'car',capabilities:[
 ['measure_battery','number','%'],['measure_range','number','km'],['measure_power.charge','number','W'],
 ['locked','boolean'],['charge','boolean','',true],['climate_control','boolean','',true],
 ['measure_max_soc','number','%'],['time_to_full_charge','number','min'],['is_plugged_in','boolean'],
 ['driving','boolean'],['location','string'],['alarm_generic','boolean'],
].map(([id,type,units,setable=false])=>({id,type,units,getable:true,setable}))};
for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages'),car=Pages.car;
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 test(root+' vehicle capabilities, actions and detail screen compile for each layout',async()=>{
  const t={id:'vehicle',kind:'car',name:'Auto',...car.describe(vehicle)};
  assert.deepEqual(t.controls,{heat:'climate_control',charge:'charge'});
  assert(car.valid(t));
  assert(!car.valid({...t,controls:{heat:'locked'}}));
  for(const slots of [[],[1],[2,3]]){
   const page={id:'car',name:'Auto',enabled:true,screen:null,modules:slots.map(()=>null),templateId:t.id};
   const panel={id:'panel',name:'Panel',count:slots.length,barSlots:slots,pages:[page]};
   const state={version:1,screens:[],modules:[],pageTemplates:[t],panels:[panel]};
   assert.equal(Pages.check(state),'');
   const hardware={info:{firmware:'0.3.379',connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]}};
   const result=await compileDesign(state,panel.id,hardware);
   for(const cap of vehicle.capabilities)assert(result.values.some(v=>v.source==='ev|'+cap.id),cap.id);
  }
 });
 test(root+' native ring replaces both image sets with one precise live reading from build 380',async()=>{
  const t={id:'vehicle',kind:'car',name:'Auto',...car.describe(vehicle)};
  const page={id:'car',name:'Auto',enabled:true,screen:null,modules:[],templateId:t.id};
  const panel={id:'panel',name:'Panel',count:0,barSlots:[],pages:[page]};
  const state={version:1,screens:[],modules:[],pageTemplates:[t],panels:[panel]};
  const compile=firmware=>compileDesign(state,panel.id,{info:{firmware,connectors:[{id:0,type:2}]}});
  const old=await compile('0.3.379'),native=await compile('0.3.380');
  const media=native.values.find(v=>v.source==='ev|measure_battery'&&v.valueMedia)?.valueMedia;
  assert(media?.position);
  const layouts=require(root+'/settings/value-layouts');
  assert.equal(layouts.bindingValue(media,{value:44,units:'%'}),'440');
  assert.equal(layouts.bindingValue(media,{value:null}),'—');
  assert.equal(layouts.bindingValue(media,{value:0}),'0');
  assert.equal(layouts.bindingValue(media,{value:100}),'1000');
  assert(old.wire.length-native.wire.length>23000);
  for(let i=1;i<native.wire.length;i+=7+native.wire.readUInt32LE(i+3))
   assert.notEqual(native.wire[i],4);
  const ring=car.elements(t,k=>k,false,Pages.templateStyle(t,state),panel).find(e=>e.meter);
  assert.equal(layouts.meterPreviewLevel(ring,{value:44,units:'%'}),4.4);
  assert.equal(layouts.meterPreviewLevel(ring,{value:null}),'—');
  const current=await compile('0.3.381');
  const targets=current.values.filter(v=>v.source==='ev|measure_max_soc'&&v.valueMedia?.position);
  assert.equal(targets.length,1);
  assert.equal(layouts.bindingValue(targets[0].valueMedia,{value:70,units:'%'}),'700');
  assert.equal(layouts.bindingValue(targets[0].valueMedia,{value:null}),'—');
  assert(!native.values.some(v=>v.source==='ev|measure_max_soc'&&v.valueMedia?.position));
  const preview=(charge,value)=>layouts.meterSvg(charge/10,132,132,'#ffffff',ring.meter,null,{value,units:'%'});
  assert.match(preview(44,70),/rotate\(324 66 66\)/);
  assert.match(preview(70,70),/rgb\(16,227,99\)/);
  assert.match(preview(85,70),/rgb\(16,227,99\)/);
  assert.doesNotMatch(preview(70,null),/<line|rgb\(16,227,99\)/);
  assert.doesNotMatch(preview(44,0),/<line/);
 });
 test(root+' HA groups do not confuse locks and status sensors with switches',()=>{
  const device={id:'ha-device:ev',capabilities:[
   ['measure_battery.sensor.eqe_battery_level','number','%'],['state.sensor.eqe_electric_range','number','km'],
   ['state.lock.eqe_lock','string'],['onoff.binary_sensor.eqe_charging','boolean'],['onoff.switch.eqe_preconditioning','boolean','',true],
  ].map(([id,type,units,setable=false])=>({id,type,units,getable:true,setable}))};
  const t=car.describe(device);
  assert(car.valid(t));
  assert.deepEqual(t.controls,{heat:'onoff.switch.eqe_preconditioning'});
  assert.equal(t.fields.lock,'state.lock.eqe_lock');
  assert.equal(car.describe({...device,capabilities:device.capabilities.slice(0,1)}),null);
  const lite=car.describe({...vehicle,capabilities:vehicle.capabilities.slice(0,2)});
  assert(!car.detail(lite));
  assert(!car.keys({count:1},lite).some(k=>k.role||k.view));
 });
}

test('Homey recognises a vehicle classified as other and dispatches only verified controls',async()=>{
 const Studio=require('../lib/Studio');
 const PanelInput=require('../lib/features/panel-control/StudioPanelInput');
 const car=require('../settings/car-template');
 const data={measure_battery:51,measure_range_electric:281,measure_max_soc:100,measure_charge_power:0,
  engine_running:true,average_speed:40,locked:true,alarm_generic:false,climate_active:false,onoff_precond:false,
  onoff_connector:false,onoff_charging:false,text_end_charge_time:'03:34',measure_latitude:52,measure_longitude:5};
 const capabilitiesObj=Object.fromEntries(Object.entries(data).map(([id,value])=>[id,{id,value,type:typeof value,
  getable:true,setable:['climate_active','onoff_charging','locked'].includes(id),units:id==='measure_charge_power'?'kW':''}]));
 const device={id:'ev',class:'other',capabilitiesObj};
 const api={devices:{getDevices:async()=>({ev:device}),getDevice:async()=>device},
  flow:{getFlowCardActions:async()=>[{id:'homey:device:ev:start_precond',args:[{}]}]}};
 const result=await Studio.prototype.editorDevices.call({app:{api},homey:{}},'car');
 assert.equal(result.devices.length,1);
 assert(!result.devices[0].capabilities.some(c=>'value' in c));
 const t={kind:'car',id:'t',...car.describe(result.devices[0])};
 assert.deepEqual(t.controls,{heat:'climate_active',charge:'onoff_charging'});
 assert.deepEqual(t.fields,{battery:'measure_battery',range:'measure_range_electric',goal:'measure_max_soc',
  power:'measure_charge_power',lock:'locked',warning:'alarm_generic',heat:'climate_active',plug:'onoff_connector',
  charging:'onoff_charging',home:'@home',remaining:'@remaining'});
 const panel={id:'p',count:0,pages:[{id:'one',enabled:true,templateId:'t',modules:[]}]};
 const state={panels:[panel],modules:[],screens:[],pageTemplates:[t]};
 const settings={get:()=>({p:{active:true,state,native:{values:[]}}})};
 const input=new PanelInput({homey:{settings},app:{api}},{}),sent=[];
 input.runGestureAction=async(d,m,action)=>sent.push(action);
 const press=idx=>input.dispatchButton({getData:()=>({id:'p'}),getSettings:()=>({connect0Type:2})},
  {id:'p',idx,event:'click',page:1});
 await press(0);
 await press(1);
 capabilitiesObj.onoff_charging.setable=false;
 await press(1);
 assert.deepEqual(sent,['on|ev|climate_active','toggle|ev|onoff_charging']);
});
test('Homey derives proximity and connected charging minutes across midnight',()=>{
 const reading=require('../lib/StudioCar');
 const homey={clock:{getTimezone:()=>'Europe/Amsterdam'},geolocation:{getLatitude:()=>52,getLongitude:()=>5}};
 const values={measure_latitude:52,measure_longitude:5,onoff_connector:true,onoff_charging:true,text_end_charge_time:'00:45'};
 const read=name=>reading('studio-car|'+name+':ev',key=>({value:values[key.split('|')[1]]}),homey,new Date('2026-12-22T22:30:00Z')).value;
 assert.equal(read('home'),true);
 values.measure_longitude=6;
 assert.equal(read('home'),false);
 assert.equal(read('remaining'),75);
 values.onoff_connector=false;
 assert.equal(read('remaining'),null);
 values.onoff_connector=true;
 values.onoff_charging=false;
 assert.equal(read('remaining'),null);
});
test('Reject unrelated sources, charging stations and ambiguous or scheduled switches',()=>{
 const car=require('../settings/car-template');
 const t=car.describe(vehicle);
 assert.equal(car.describe({...vehicle,class:'evcharger'}),null);
 assert(!car.valid({...t,fields:{battery:'locked'}}));
 assert(!car.valid({...t,controls:{warm:'unlock'}}));
 const choices=['one_charging','two_charging','scheduled_preheat'].map(key=>({
  id:'onoff.switch.'+key,type:'boolean',setable:true,getable:true,
 }));
 const ha=car.describe({id:'ha-device:ev',capabilities:[
  ...choices,{id:'measure_battery.sensor.ev_battery',type:'number',getable:true,units:'%'},
  {id:'state.sensor.ev_range',type:'number',getable:true,units:'km'},
 ]});
 assert(car.valid(ha));
 assert.deepEqual(ha.controls,{});
 assert(!car.valid({...ha,controls:{heat:'onoff.switch.scheduled_preheat'}}));
});
test('Homey car picker filters deprecated, parameterised and unrelated device cards',async()=>{
 const Studio=require('../lib/Studio');
 const device={id:'ev',class:'car',capabilitiesObj:{}};
 const api={devices:{getDevices:async()=>({ev:device})},flow:{getFlowCardActions:async()=>[
  {id:'homey:device:ev:start_precond',args:[]},{id:'homey:device:ev:charge_start',args:[],deprecated:true},
  {id:'homey:device:ev:charge_stop',args:[{}]},{id:'homey:device:other:start_charge',args:[]},
 ]}};
 const {devices}=await Studio.prototype.editorDevices.call({app:{api},homey:{}},'car');
 assert.deepEqual(devices[0].carCards,['start_precond']);
});

test('Audi status is independent of remembered commands and the last right key returns',async()=>{
 const PanelInput=require('../lib/features/panel-control/StudioPanelInput');
 const Actions=require('../lib/features/panel-control/StudioButtonActions');
 const car=require('../settings/car-template');
 const data={measure_battery:50,measure_range:280,ev_charging_state:'plugged_in',is_charging:null,
  is_climating:false,is_plug_connected:true,measure_charge_target_num:80,measure_remaining_charge_time:0,
  is_moving:false,alarm_warning_light:false,remote_climatisation_v3:true,remote_battery_charge:true};
 const capabilitiesObj=Object.fromEntries(Object.entries(data).map(([id,value])=>[id,{id,value,
  type:id==='ev_charging_state'?'enum':typeof value==='number'?'number':'boolean',getable:true,setable:id.startsWith('remote_')}]));
 const sent=[];
 const device={id:'ev',class:'car',capabilitiesObj,setCapabilityValue:async command=>sent.push(command)};
 const t={id:'car',kind:'car',...car.describe({...device,capabilities:Object.values(capabilitiesObj)})};
 assert(car.valid(t));
 assert.deepEqual(t.controls,{heat:'remote_climatisation_v3',charge:'remote_battery_charge'});
 assert.deepEqual(t.fields,{battery:'measure_battery',range:'measure_range',charging:'ev_charging_state',
  heat:'is_climating',plug:'is_plug_connected',goal:'measure_charge_target_num',remaining:'measure_remaining_charge_time',
  driving:'is_moving',warning:'alarm_warning_light'});
 const panel={id:'p',count:3,barSlots:[1,3,4],pages:[{id:'one',enabled:true,templateId:'car',modules:[null,null,null]}]};
 const state={panels:[panel],screens:[],modules:[],pageTemplates:[t]};
 const settings={get:()=>({p:{active:true,state,native:{values:[]}}})};
 const studio={homey:{settings},app:{api:{devices:{getDevice:async()=>device}}},log:()=>{}};
 const input=new PanelInput(studio,new Actions(studio));
 for(const button of [1,2,3,4,7,8,9,10]){
  await input.dispatchButton({getData:()=>({id:'p'}),getSettings:()=>({connect0Type:2})},
   {id:'p',idx:button-1,event:'click',page:1});
 }
 assert.deepEqual(sent,[{capabilityId:'remote_climatisation_v3',value:true},
  {capabilityId:'remote_battery_charge',value:true},{capabilityId:'remote_battery_charge',value:false}]);
 for(const slots of [[],[2],[1,3],[1,2,3],[1,3,4,5]]){
  const keys=car.keys({count:slots.length,barSlots:slots},t);
  assert.equal(keys.find(k=>k.back).button,(slots.at(-1)||0)*2+2);
  assert.equal(keys.find(k=>k.view).gesture,slots.length>=2?'click':'double');
  assert.equal(new Set(keys.map(k=>[k.button,k.gesture].join(':'))).size,keys.length);
  assert(keys.every(k=>!slots.length||k.button>2));
  assert.deepEqual(keys.filter(k=>k.role==='charge').map(k=>k.command),['on','off']);
 }
});

test('One cycle button on the third bar preserves Back and binds the live choice',async()=>{
 for(const root of ['..','../../standalone-studio/vendor/studio']){
  const Pages=require(root+'/settings/device-pages'),car=Pages.car;
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const target={id:'measure_charge_target',type:'enum',getable:true,setable:true,
   values:['100','90','80','70','60','50'].map(id=>({id}))};
  const t={id:'auto',kind:'car',name:'Auto',...car.describe({...vehicle,capabilities:[...vehicle.capabilities,target]})};
  assert.deepEqual(t.target,{source:target.id,levels:[80,100,70,90]});
  assert(!car.valid({...t,target:{source:'locked',levels:[80]}}));
  assert(!car.valid({...t,target:{source:target.id,levels:[80,110]}}));
  assert(!car.valid({...t,target:{source:target.id,levels:[100,80]}}));
  for(const slots of [[1,2],[1,2,3],[1,3,4],[1,2,3,4],[1,2,3,4,5]]){
   const page={id:'car',name:'Auto',enabled:true,screen:null,modules:slots.map(()=>null),templateId:t.id};
   const panel={id:'panel',name:'Panel',count:slots.length,barSlots:slots,pages:[page]};
   const state={version:1,screens:[],modules:[],pageTemplates:[t],panels:[panel]};
   const keys=car.keys(panel,t),goals=keys.filter(k=>k.role==='target');
   assert.deepEqual(goals.map(k=>k.levels),slots.length===2?[]:[[70,80,90,100]]);
   assert.equal(keys.find(k=>k.back).button,slots.at(-1)*2+2);
   assert.equal(new Set(keys.map(k=>k.button+'-'+k.gesture)).size,keys.length);
   if(slots.length>=3)assert.deepEqual(goals.map(k=>[k.button,k.gesture]),[[slots[2]*2+1,'click']]);
   assert.equal(Pages.check(state),'');
   const result=await compileDesign(state,panel.id,{info:{firmware:'0.3.379',connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]}});
   assert.deepEqual(result.values.filter(v=>v.carLabel).map(v=>v.source),goals.map(k=>k.source));
   assert.deepEqual(result.values.filter(v=>v.carLabel).map(v=>v.carGoal),goals.map(()=>'ev|measure_max_soc'));
  }
 }
});

test('Homey picker and confirmed keys send exactly one supported vehicle target',async()=>{
 const Studio=require('../lib/Studio');
 const PanelInput=require('../lib/features/panel-control/StudioPanelInput');
 const car=require('../settings/car-template');
 for(const cardMode of [true,false]){
  const caps=[...vehicle.capabilities];
  const target={id:'measure_charge_target',type:'enum',getable:true,setable:true,values:['80','100'].map(id=>({id}))};
  if(!cardMode)caps.push(target);
  const writes=[];
  const device={id:'ev',class:'car',capabilitiesObj:Object.fromEntries(caps.map(c=>[c.id,c])),
   setCapabilityValue:async value=>writes.push(value)};
  const card={id:'homey:device:ev:configure_max_soc',args:[{name:'max_soc',type:'number',min:30,max:100,step:10}]};
  const api={devices:{getDevices:async()=>({ev:device}),getDevice:async()=>device},
   flow:{getFlowCardActions:async()=>[card],getFlowCardAction:async()=>card,runFlowCardAction:async args=>writes.push(args)}};
  const {devices}=await Studio.prototype.editorDevices.call({app:{api},homey:{}},'car');
  const t={kind:'car',id:'t',...car.describe(devices[0])};
  assert(car.valid(t));
  assert.equal(t.target.source,cardMode?'configure_max_soc':target.id);
  const panel={id:'p',count:3,pages:[{id:'one',enabled:true,templateId:'t',modules:[null,null,null]}]};
  const state={panels:[panel],screens:[],modules:[],pageTemplates:[t]};
  const settings={get:()=>({p:{active:true,state,native:{values:[]}}})};
  const input=new PanelInput({homey:{settings},app:{api},log:()=>{}},{});
  const press=event=>input.dispatchButton({getData:()=>({id:'p'}),getSettings:()=>({connect0Type:2})},{id:'p',idx:6,event,page:1});
  await press('click');
  await press('longpress');
  await press('repeat');
  target.values.pop();
  card.args[0].max=90;
  await press('longpress');
  card.deprecated=true;
  target.setable=false;
  await press('click');
  assert.deepEqual(writes,[80,100].map(level=>cardMode?{id:card.id,args:{max_soc:level}}:{capabilityId:target.id,value:String(level)}));
 }
});

test('HA percentage entities use their reported range, step and device ID',()=>{
 const car=require('../settings/car-template');
 const id='state.number.ev_charge_limit';
 const d={id:'ha-device:ev',class:'car',capabilities:[{id,type:'number',units:'%',setable:true,getable:true,min:40,max:100,step:20}]};
 const t=car.describe(d);
 assert(car.valid(t));
 assert.deepEqual(t.target,{source:id,levels:[80,100]});
 assert(!car.valid({...t,target:{source:'state.number.ev_temperature',levels:[80]}}));
});

test('Cycle starts at the reported target, wraps and skips unsupported percentages',()=>{
 for(const root of ['..','../../standalone-studio/vendor/studio']){
  const car=require(root+'/settings/car-template');
  const levels=[70,80,90,100];
  assert.deepEqual([undefined,70,80,85,90,100].map(n=>car.nextTarget(levels,n)),[70,80,90,90,100,70]);
  assert.equal(car.nextTarget([80,100],80,3),100);
  assert.equal(car.currentTarget({fields:{goal:'@goal'}},()=>0.8),80);
 }
});

test('Homey shows every choice but only writes a changed, still supported limit after five quiet seconds',async context=>{
 context.mock.timers.enable({apis:['setTimeout']});
 const PanelInput=require('../lib/features/panel-control/StudioPanelInput');
 const car=require('../settings/car-template');
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 for(const cardMode of [true,false]){
  const target={id:'measure_charge_target',type:'enum',getable:true,setable:true,values:['70','80','90','100'].map(id=>({id}))};
  const caps=cardMode?vehicle.capabilities:[...vehicle.capabilities,target];
  const writes=[],labels=[];
  const device={id:'ev',class:'car',capabilitiesObj:Object.fromEntries(caps.map(c=>[c.id,{...c,value:c.id==='measure_max_soc'?80:null}])),
   setCapabilityValue:async value=>writes.push(value)};
  const card={id:'homey:device:ev:configure_max_soc',args:[{name:'max_soc',type:'number',min:30,max:100,step:10}]};
  const api={devices:{getDevice:async()=>device},flow:{getFlowCardAction:async()=>card,runFlowCardAction:async args=>writes.push(args)}};
  const t={kind:'car',id:'t',...car.describe({...vehicle,capabilities:caps,carTarget:car.targetCard(card,device)})};
  const panel={id:'p',count:3,pages:[{id:'one',enabled:true,templateId:'t',modules:[null,null,null]}]};
  const state={panels:[panel],screens:[],modules:[],pageTemplates:[t]};
  const settings={get:()=>({p:{active:true,state,native:{values:[{source:car.choiceSource(t),carLabel:'Laaddoel'}]}}})};
  const input=new PanelInput({homey:{settings},app:{api},log:()=>{}},{});
  const d={getData:()=>({id:'p'}),getSettings:()=>({connect0Type:2}),bindings:{
   values:new Map([['ev|measure_max_soc',{value:100}]]),setValue:(_,cap)=>labels.push(cap.value),enqueueSource:async()=>{}}};
  const press=async(event='click')=>{
   await input.dispatchButton(d,{id:'p',idx:6,event,page:1});
   await flush();
  };
  await press();
  context.mock.timers.tick(4900);
  await press();
  await press();
  assert.deepEqual(labels,['90%','100%','70%']);
  context.mock.timers.tick(4999);
  await flush();
  assert.deepEqual(writes,[]);
  context.mock.timers.tick(1);
  await flush();
  assert.deepEqual(writes,[cardMode?{id:card.id,args:{max_soc:70}}:{capabilityId:target.id,value:'70'}]);
  assert.equal(labels.at(-1),'Laaddoel');
  await press('triple');
  await press();
  context.mock.timers.tick(5000);
  await flush();
  await press('double');
  card.args[0].max=90;
  target.values.pop();
  context.mock.timers.tick(5000);
  await flush();
  await press();
  d.disabled=true;
  context.mock.timers.tick(5000);
  await flush();
  assert.equal(writes.length,1);
 }
});

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages'),car=Pages.car;
 test(root+' each car page owns its menu name and screen title',()=>{
  const t={id:'a',kind:'car',name:'Auto (3)',...car.describe(vehicle)};
  const pg={id:'p',templateId:'a',name:'Auto (2)'};
  const menu={modules:[null,null,'m'],navigation:{8:{page:'p',gesture:'click',localButton:true}}};
  const bar={id:'m',topLabels:['Anders','AUDI'],buttonLayouts:[null,{type:3}]};
  const panel={count:3,pages:[menu,pg]},state={pageTemplates:[t],panels:[panel],modules:[bar]};
  Pages.syncCarNames(state,panel);
  assert.equal(pg.name,'AUDI');
  assert.equal(t.name,'AUDI');
  Pages.syncCarNames(state,panel,{page:pg,name:'Mijn auto'});
  assert.deepEqual(bar.topLabels,['Anders','Mijn auto']);
  assert.equal(t.name,'Mijn auto');
  panel.pages.push({...pg,id:'other',name:'Andere auto'});
  bar.topLabels[1]='E-tron';
  Pages.syncCarNames(state,panel,{module:bar,side:1});
  assert.equal(pg.name,'E-tron');
  assert.equal(t.name,'Mijn auto');
  assert.equal(panel.pages.at(-1).name,'Andere auto');
 });
 test(root+' goal captions follow measurements, including fractional and missing values',()=>{
  assert.equal(car.targetCaption({carLabel:'Doel'},80),'80%');
  assert.equal(car.targetCaption({carLabel:'Doel',carFraction:true},.9),'90%');
  for(const value of [null,undefined,'',false,120])assert.equal(car.targetCaption({carLabel:'Doel'},value),'Doel');
 });
}

test('Homey keeps the Audi and Mercedes readings separate and restores feedback after a choice',async()=>{
 const Bindings=require('../lib/StudioBindings'),sent=[];
 const bindings=new Bindings({nativeId:'p',page:1,getData:()=>({id:'p'}),
  homey:{app:{runtime:{native:{value:async(_panel,id,text)=>sent.push([id,text])}}}},error:assert.fail});
 const audi={id:1,source:'studio-car|choice:a',raw:true,carLabel:'Laaddoel',carGoal:'a|measure_charge_target_num'};
 const mercedes={...audi,id:2,source:'studio-car|choice:b',carGoal:'b|measure_max_soc'};
 const snapshot={native:{values:[audi,mercedes],switches:[]}};
 const change=(source,value)=>{
  bindings.setValue(source,{value});
  return bindings.renderNative(snapshot,false,()=>true,false,null,new Set([source]));
 };
 await change(audi.carGoal,80);
 await change(mercedes.carGoal,100);
 await change(audi.source,'90%');
 await change(audi.carGoal,70);
 await change(audi.source,'Laaddoel');
 await change(audi.carGoal,null);
 assert.deepEqual(sent,[[1,'80%'],[2,'100%'],[1,'90%'],[1,'70%'],[1,'Laaddoel']]);
});

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages'),Display=require(root+'/settings/display-model');
 test(root+' vehicle overview reserves the footer for warnings and aligns power under the ring',()=>{
  const t={kind:'car',name:'Auto',...Pages.car.describe(vehicle)};
  const look=Pages.templateStyle(t,{});
  for(const count of [0,1,2,3,5]){
   const elements=Pages.car.elements(t,x=>x,false,look,{count});
   const from=key=>elements.find(e=>e.source==='ev|'+t.fields[key]);
   assert(!from('charging'));
   const power=from('power'),warning=from('warning');
   assert.equal(power.valueFormat,'car-charge-power');
   const ring=Display.mainBox(elements.find(e=>e.meter));
   const box=Display.mainBox(power),footer=Display.mainBox(warning);
   assert.equal(box.x+box.width/2,ring.x+ring.width/2);
   assert.equal(footer.x+footer.width/2,160);
   assert.equal(footer.width,304);
   assert(box.y+box.height<=footer.y);
   for(const e of elements.filter(e=>e.text&&Display.mainBox(e).y>=198))
    assert(footer.y+footer.height<=Display.mainBox(e).y);
   assert.deepEqual(warning.options.map(o=>o.text),['Alarm actief','Geen alarm']);
   const detail=Pages.car.elements(t,x=>x,true,look,{count});
   assert(detail.some(e=>e.source==='ev|'+t.fields.charging));
   assert(detail.some(e=>e.valueFormat==='battery-positive'));
  }
  const noRing={...t,fields:{...t.fields,battery:null,range:null,lock:'locked',driving:'driving',plug:'plug',heat:'heat'}};
  const compact=Pages.car.elements(noRing,x=>x,false,look,{count:1});
  const last=Display.mainBox(compact.find(e=>e.source==='ev|heat'));
  assert(last.y+last.height<=Display.mainBox(compact.find(e=>e.valueFormat==='car-charge-power')).y);
  const sparse={...t,fields:{battery:'measure_battery',power:'measure_power.charge',charging:'charge'}};
  const items=Pages.car.elements(sparse,x=>x,false,look,{count:3});
  const box=Display.mainBox(items.find(e=>e.valueFormat==='car-charge-power'));
  assert.equal(box.x+box.width/2,160);
  assert(!items.some(e=>e.source==='ev|charge'));
 });
 test(root+' suppress rounded zero only for the overview charge power',()=>{
  const format=(value,units='kW',valueFormat='car-charge-power')=>
   Display.value({type:'value',valueFormat},{type:'number',value,units},{langCode:'nl'});
  assert(Pages.isEnergyValueFormat('car-charge-power'));
  for(const n of [0,-5,4,null])assert.equal(format(n,'W'),'—');
  assert.equal(format(7360,'W'),'7,36 kW');
  assert.equal(format(7.36),'7,36 kW');
  assert.equal(format(0,'kW','battery-positive'),'0,00 kW');
  assert.equal(format(-7.36,'kW','battery-negative'),'7,36 kW');
 });
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages'),car=Pages.car;
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 test(root+' saved car icons are independent across screens, keys and shortcuts',async()=>{
  const template={kind:'car',id:'ev',name:'EV',...car.describe(vehicle),buttonIcon:'lock',
   target:{source:'measure_charge_target',levels:[80,100,70,90]}};
  const page={id:'a',name:'EV',templateId:'ev',enabled:true,screen:null,modules:[null,null,null]};
  const panel={id:'p',name:'Panel',count:3,barSlots:[1,2,3],pages:[page]};
  const state={version:1,screens:[],modules:[],pageTemplates:[template],panels:[panel]};
  const hardware={info:{firmware:'0.3.383',connectors:[{id:0,type:2},...panel.barSlots.map(id=>({id,type:1}))]}};
  const compile=async design=>(await compileDesign(design,panel.id,hardware)).wire;
  const screen=(t,detail=false,count=3)=>car.elements(t,x=>x,detail,Pages.templateStyle(t,state),{count})
   .filter(e=>e.type==='icon').map(e=>e.icon);
  assert.equal(Pages.check(state),'');
  const original=await compile(state);
  const fields=Pages.appearanceIconFields('car');
  assert.equal(fields.length,12);
  for(const key of fields){
   const saved=JSON.parse(JSON.stringify(state)),t=saved.pageTemplates[0];
   t.appearance={[key]:'snow'};
   assert.equal(Pages.check(saved),'');
   const expected=k=>k===key?'snow':car.icons[k].icon;
   assert.deepEqual(screen(t),['titleIcon','lockIcon','drivingIcon','plugIcon','heatIcon'].map(expected));
   assert.deepEqual(screen(t,true),['chargeTitleIcon','plugIcon'].map(expected));
   assert.deepEqual(car.keys(panel,t).map(k=>k.icon),['warmIcon','startIcon','stopIcon','detailsIcon','targetIcon','backIcon'].map(expected));
   assert.equal(screen(t,false,0).at(-2),expected('warmIcon'));
   assert.equal(t.buttonIcon,'lock');
   assert.notDeepEqual(await compile(saved),original,key);
  }
  template.appearance={titleIcon:'nonexistent-icon'};
  assert(Pages.check(state));
 });
}
