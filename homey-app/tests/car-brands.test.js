'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Studio=require('../lib/Studio');
const PanelInput=require('../lib/features/panel-control/StudioPanelInput');

// Representative Homey capability IDs, including spelling, case and sub-capabilities.
const profiles=[
 ['Audi','range:measure_range.electric heat:is_climating remaining:measure_remaining_charge_time','hy_start_climatisation'],
 ['BYD','range:byd_range home:byd_at_home location:byd_location heat:byd_climate remaining:byd_time_to_full','start_charging','stop_charging'],
 ...['Citroen','DS','Opel','Peugeot'].map(name=>[name,'range:measure_range_km charging:ev_charging_state','startairco_my'+name.toLowerCase(),'startcharging_my'+name.toLowerCase(),'stopcharging_my'+name.toLowerCase()]),
 ...['Dacia','Renault'].map(name=>[name,'range:measure_batteryAutonomy plug:measure_plugStatus charging:measure_chargingStatus remaining:measure_chargingRemainingTime','start-charge','stop-charge']),
 ['Fiat','range:fiat_vehicle_measurement_distance_to_empty plug:fiat_vehicle_state_plugged_in','fiat_vehicle_flow_action_hvac'],
 ...['Hyundai','Kia'].map(name=>[name,'range:measure_range power:measure_power.charge heat:climate_control speed:measure_speed','charge_on','charge_off']),
 ['Mercedes','range:measure_range_electric lock:locked heat:climate_active goal:measure_max_soc','start_precond'],
 ['MG','range:mg_range home:mg_home location:mg_address speed:mg_speed power:mg_charge_power goal:mg_target_soc heat:mg_climate tyre:alarm_mg_tyre remaining:mg_charge_time_left','charging_start','charging_stop'],
 ['MyNissan','charging:car_charging plug:car_plugged heat:hvac_on_off home:car_at_home location:car_location lock:car_locked'],
 ['Nissan Connect','range:measure_range heat:onoff.climate charging:onoff_charging remaining:charging_time_remaining','start_charging','stop_charging'],
 ['Polestar','goal:target_polestarChargeLimit home:measure_polestarAtHome tyre:alarm_polestarTyrePressure heat:onoff.climate','climate_start_simple','charge_start','charge_stop'],
 ['Porsche','goal:porsche_target_soc plug:porsche_plug_connected lock:porsche_locked remaining:porsche_remaining_charge_time location:porsche_location heat:porsche_climate_on tyre:alarm_generic.tires','climate_start','direct_charge_start','direct_charge_stop'],
 ['Škoda','lock:car_locked driving:in_motion remaining:measure_remaining_charging_time heat:toggle_air_conditioning charging:toggle_charging','start_charging','stop_charging'],
 ...[1,3,5].map(n=>['Smart #'+n,'range:measure_ev_range goal:measure_target_soc charging:ev_charging_status remaining:measure_charging_time_remaining','start_charging_vehicle_'+n,'stop_charging_vehicle_'+n]),
 ['Tesla','range:measure_distance.range tyre:tpms_warning remaining:time_to_full_charge power:measure_power','start_charging','stop_charging'],
];
for(const root of ['..','../../standalone-studio/vendor/studio']){
 const car=require(root+'/settings/car-template');
 for(const [name,fields,...cards] of profiles)test(root+' '+name,()=>{
  const expected=Object.fromEntries(fields.split(' ').map(pair=>pair.split(':')));
  const capabilities=Object.entries(expected).map(([field,id])=>({id,getable:true,
   type:['goal','range','speed','power','remaining'].includes(field)?'number':field==='location'?'string':id==='tpms_warning'?'enum':'boolean',
   units:field==='power'?'kW':''}));
  const result=car.describe({id:'ev',class:'car',capabilities,carCards:cards});
  assert.deepEqual(result?.fields,expected);
  assert.deepEqual(result.controls,Object.fromEntries(cards.map(id=>[/stop|_off/.test(id)?'stop':/airco|clima|hvac|precond/.test(id)?'warm':'start',id])));
  assert(car.valid(result));
 });
 test(root+' separates commands, electric range and unrelated measurements',()=>{
  const caps=['measure_range','measure_range.electric','measure_battery.12V','mg_battery_power','byd_battery_power','mg_battery_heating','charge_target_slow','charge_target_fast','mg_charge_port_locked','planner_target_soc'].map(id=>({id,type:'number',getable:true,setable:true,units:'kW'}));
  const result=car.describe({id:'ev',class:'car',capabilities:caps,carCards:['start_manual_preconditioning','charge_port_open']});
  assert.deepEqual(result.fields,{range:'measure_range.electric'});
  assert.deepEqual(result.controls,{});
  assert(!result.target);
  assert.equal(car.describe({id:'ha-device:ev',class:'car',capabilities:[{id:'onoff.switch.garage_toggle_charging',type:'boolean',setable:true}]}),null);
 });
}

const car=require('../settings/car-template');
test('Tesla scales only fractional limits and uses the reported home and cabin status',()=>{
 const capabilities=[
  {id:'charge_limit',type:'number',units:'%',min:0.5,max:1,step:0.01,setable:true},
  {id:'alarm_presence',type:'boolean'},{id:'thermostat_mode',type:'enum',setable:true},
 ].map(c=>({...c,getable:true}));
 const device={id:'ev',class:'car',driverId:'homey:app:com.teslemetry:vehicle',capabilities};
 const t=car.describe(device);
 assert(car.valid(t));
 assert.deepEqual(t.fields,{goal:'@goal',home:'alarm_presence',heat:'thermostat_mode'});
 assert.deepEqual(t.controls,{});
 const source='studio-car|goal:ev';
 assert.deepEqual(car.dependencies(source),['ev|charge_limit']);
 const read=value=>require('../lib/StudioCar')(source,()=>({value})).value;
 assert.equal(read(0.8),80);
 assert.equal(read(80),null);
 assert.equal(read(null),null);
 capabilities[0].max=100;
 assert.deepEqual(car.describe({...device,driverId:''}).fields,{goal:'charge_limit'});
});

test('Planner and unrelated drivers cannot supply vehicle limit cards',()=>{
 for(const id of ['eu.nissanconnect:planner','other:car','be.mgismart:other']){
  assert.equal(car.limitCard({driverId:'homey:app:'+id}),undefined);
 }
});

const limits=[
 ['be.mgismart:car','set_target_soc','soc','dropdown'],
 ['be.functor.skoda:car','set_active_target_soc','value','range'],
 ['nl.error404.porsche:cayenne-e4','set_target_soc','target','number'],
 ['com.Coderax.Polestar:vehicle','set_target_soc','level','number'],
 ['com.teslemetry:vehicle','set_charge_limit','percentage','range'],
 ['eu.nissanconnect:ev','set_charge_limit','value','number'],
 ['com.audi.etron:audi-ev','ev_set_charge_target_value','target','number'],
 ['com.mercedes.mbapi:mercedes-vehicle','configure_max_soc','max_soc','number'],
];
for(const [driver,source,name,type] of limits)test(driver+' verifies the active card on every press',async()=>{
 const writes=[];
 const device={id:'ev',class:driver.startsWith('eu.')?'sensor':'car',driverId:'homey:app:'+driver,
  capabilitiesObj:{measure_battery:{id:'measure_battery',type:'number',getable:true,units:'%'}}};
 const arg=type==='dropdown'?{type,name,values:[{id:'80'},{id:'100'}]}:{type,name,min:80,max:100,step:20};
 const card={id:'homey:device:ev:'+source,args:[arg]};
 const api={devices:{getDevices:async()=>({ev:device}),getDevice:async()=>device},
  flow:{getFlowCardActions:async()=>[card],getFlowCardAction:async()=>card,runFlowCardAction:async action=>writes.push(action)}};
 const {devices}=await Studio.prototype.editorDevices.call({app:{api},homey:{}},'car');
 const t={kind:'car',id:'t',...car.describe(devices[0])};
 assert(car.valid(t));
 assert.deepEqual(t.target,{source,levels:[80,100]});
 const panel={id:'p',count:3,pages:[{id:'one',enabled:true,templateId:'t',modules:[null,null,null]}]};
 const state={panels:[panel],screens:[],modules:[],pageTemplates:[t]};
 const settings={get:()=>({p:{active:true,state,native:{values:[]}}})};
 const input=new PanelInput({homey:{settings},app:{api},log:()=>{}},{});
 const press=()=>input.dispatchButton({getData:()=>({id:'p'}),getSettings:()=>({connect0Type:2})},{id:'p',idx:6,event:'click',page:1});
 await press();
 card.args.push({name:'profile'});
 await press();
 card.args.pop();
 if(type==='dropdown')arg.values.shift();else arg.min=100;
 await press();
 assert.deepEqual(writes,[{id:card.id,args:{[name]:type==='dropdown'?'80':80}}]);
});

test('Škoda prefers cabin control and supports auxiliary heating alone',()=>{
 const capabilities=['toggle_auxiliary_heating','toggle_air_conditioning','toggle_charging'].map(id=>({id,getable:true,setable:true,type:'boolean'}));
 const device={id:'ev',class:'car',capabilities};
 assert.deepEqual(car.describe(device).controls,{heat:'toggle_air_conditioning',charge:'toggle_charging'});
 assert.equal(car.describe({...device,capabilities:capabilities.slice(0,1)}).controls.heat,'toggle_auxiliary_heating');
});

test('Writable Polestar charge level uses the original mixed-case capability ID',()=>{
 const id='target_polestarChargeLimit';
 const t=car.describe({id:'ev',class:'car',capabilities:[{id,type:'number',getable:true,setable:true,units:'%',min:50,max:100,step:1}]});
 assert.deepEqual(t.target,{source:id,levels:[80,100,70,90]});
 assert(car.valid(t));
});
