'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const OpenMeteo=require('../lib/OpenMeteo');

for(const root of ['../settings','../../standalone-studio/vendor/studio/settings']){
 test(root+' shows searchable sources and distinct functions without changing bindings',()=>{
  const language=require(root+'/studio-language');
  const weather=require(root+'/weather-templates');
  const place={name:'Amsterdam',latitude:52.37,longitude:4.9};
  const service=new OpenMeteo({defaultPlaces:[place,{...place,provider:'buienradar-gps'}]});
  const devices=service.availablePlaces().map(entry=>service.device(entry));
  const lamp={id:'studio-light-room:hue-1',name:'Fatboy',capabilities:
   ['onoff','dim','light_temperature','light_hue','light_saturation','lamp_color'].map(id=>({id}))};
  devices.push(lamp,{id:'custom',name:'Sensor',capabilities:[{id:'dim',title:'Eigen titel'},{id:'other_value',title:' '}]});
  const source=readFileSync(require.resolve(root+'/device-picker'),'utf8');
  for(const lang of ['nl','en','fr','de','es']){
   const picker=runInNewContext(source+'\n({deviceChoices,searchDeviceChoices,deviceChoiceField})',{
    $:()=>({addEventListener(){}}),document:{addEventListener(){}},studioT:key=>language.text(key,lang),
    WeatherTemplates:weather,catalog:{devices},ButtonFaces:{actionGesture:()=>false},SystemValues:{id:'panel'},esc:String,
   });
   const rows=picker.deviceChoices(devices,()=>true,true);
   const find=query=>picker.searchDeviceChoices(rows,query,'device');
   const lights=find('fatboy');
   assert.equal(new Set(lights.map(row=>row.title)).size,6);
   assert.ok(rows.every(row=>row.title && !row.title.includes('_')));
   assert.equal(find('open-meteo amsterdam').length,devices[0].capabilities.length);
   assert.equal(find('buienradar amsterdam').length,devices[1].capabilities.length);
   assert.equal(find('eigen titel').length,1);
   if(lang==='nl'){
    assert.equal(find('buienradar amsterdam volgende bui')[0].capability.id,'next_shower');
    assert.equal(find('fatboy dimniveau')[0].value,lamp.id+'|dim');
    assert.match(picker.deviceChoiceField('screen-value',lamp.id+'|dim','Bron'),/Philips Hue · Fatboy · Dimniveau/);
    assert.equal(find('amsterdam maximumtemperatuur vandaag')[0].capability.id,'expected_today_max_temp');
    assert.equal(find('amsterdam 09:00 neerslagkans').length,1);
   }
  }
 });
}
