'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const roots=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)roots.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

// Exercise the actual picker against a mixed device and independent Homey capabilities.
function fixture(root){
 const catalog={zones:[{id:'k',name:'Keuken',parent:'f'},{id:'f',name:'Boven'},{id:'w',name:'Woonkamer'}]};
 const source=readFileSync(require.resolve(root+'/device-picker'),'utf8');
 const api=runInNewContext(source+'\n({deviceChoices,preparePickerFilters,narrowPickerChoices})',{
  $:()=>({addEventListener(){}}),document:{addEventListener(){}},studioT:String,catalog,
 });
 const devices=[{id:'ha-device:one',name:'Meter',zone:'w',entityFilters:{
  'sensor.temp':{integration:'mqtt',labels:['West','Oost']},
  'sensor.bat':{integration:'mqtt',category:'diagnostic',unavailable:true},
  'switch.relay':{integration:'mqtt',category:'config'},
 },capabilities:[
  {id:'measure_temperature.sensor.temp',zone:'k',title:'Binnen'},
  {id:'attribute_61.sensor.temp',zone:'k',title:'Gegevens'},
  {id:'measure_battery.sensor.bat',title:'Accu'},
  {id:'onoff.switch.relay',title:'Relais'},
 ]},{id:'two',name:'Lamp',class:'light',zone:'k',capabilities:[{id:'dim',title:'Helderheid'},{id:'onoff',title:'Aan'}]}];
 const choices=api.deviceChoices(devices,()=>true,true);
 const session={editor:{},choices};
 api.preparePickerFilters(session);
 return {session,api,filters:session.facets.filters,find:(query='')=>api.narrowPickerChoices(session,query)};
}

for(const root of roots){
 test(root+' combines room, category, device, feature, labels, integration and text with self-excluding counts',()=>{
  const {filters,find}=fixture(root);
  assert.equal(find().counts.get('zone').get('k'),4);
  Object.assign(filters,{floor:'f',zone:'k',category:'Sensoren',device:'ha-device:one',label:'Oost',integration:'mqtt'});
  assert.equal(find().matches.length,2);
  filters.feature='Temperatuur';
  assert.equal(find().counts.get('feature').size,2);
  assert.equal(find('binnen').matches[0].value,'ha-device:one|measure_temperature.sensor.temp');
  assert.equal(find('lamp').matches.length,0);
  assert.equal(find().counts.get('label').get('West'),1);
 });
 test(root+' excludes only the requested rows and retains filters per editor and action kind',()=>{
  const {filters,find,session,api}=fixture(root);
  for(const key of ['unavailable','diagnostic','attribute','config']){
   filters[key]=true;
   assert.equal(find().matches.length,5);
   delete filters[key];
  }
  Object.assign(filters,{category:'Verlichting',feature:'Dimniveau'});
  assert.equal(find().matches[0].value,'two|dim');
  api.preparePickerFilters(session);
  assert.equal(find().matches.length,1);
  api.preparePickerFilters({...session,actionKind:'switch'});
  const next={...session,editor:{}};
  api.preparePickerFilters(next);
  assert.equal(api.narrowPickerChoices(next,'').matches.length,6);
 });
}
