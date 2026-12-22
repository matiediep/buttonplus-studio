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
