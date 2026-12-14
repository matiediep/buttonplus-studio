'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const O=require(path.join(__dirname,base,'lib/OpenMeteo')),W=require(path.join(__dirname,base,'settings/weather-templates')),D=require(path.join(__dirname,base,'settings/display-model'));
 const {compileDesign}=require(path.join(__dirname,base,'lib/native/CompileDesign'));
 const place=O.location({name:'Example',latitude:52.52,longitude:13.41,timeZone:'Europe/Berlin'}),now=Date.parse('2026-11-24T10:00Z');
 const fixture=()=>({current:{time:'2026-11-24T12:00',temperature_2m:8,weather_code:2,relative_humidity_2m:76,shortwave_radiation:120},daily:{time:['2026-11-24'],weather_code:[2],temperature_2m_max:[11],temperature_2m_min:[3],precipitation_probability_max:[60],wind_speed_10m_max:[25],uv_index_max:[1.2],precipitation_sum:[2.5]}});
 const source=data=>W.sources({devices:[{id:place.id,driverId:'open-meteo:forecast',capabilities:O.capabilities(data,place,now)}]})[0];
 const state=elements=>({version:1,screens:[{id:'s',name:'Today',elements}],modules:[],panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Today',screen:'s',modules:[],enabled:true}]}]});
 test(base+' requests the detailed weather fields in explicit units and binds daily versus current values',async()=>{
  let url;const service=new O({now:()=>now,request:async input=>{url=input;return fixture();}});const selected=await service.select(place);
  assert.equal(url.searchParams.get('wind_speed_unit'),'kmh');
  for(const field of ['relative_humidity_2m','shortwave_radiation'])assert(url.searchParams.get('current').split(',').includes(field));
  for(const field of ['uv_index_max','wind_speed_10m_max','precipitation_sum'])assert(url.searchParams.get('daily').split(',').includes(field));
  const caps=new Map(selected.device.capabilities.map(c=>[c.id,c]));
  assert.equal(caps.get('humidity').value,76);assert.equal(caps.get('gr_sun').units,'W/m²');assert.equal(caps.get('expected_today_wind_force').value,4);
  assert.equal(caps.get('expected_today_uv_index').value,1.2);assert.equal(caps.get('expected_today_precipitation_amount').value,2.5);
 });
 test(base+' preserves valid zero readings, clears missing/stale measurements and handles Beaufort boundaries',()=>{
  const data=fixture();Object.assign(data.current,{relative_humidity_2m:0,shortwave_radiation:0});Object.assign(data.daily,{uv_index_max:[0],wind_speed_10m_max:[0],precipitation_sum:[0]});
  const caps=new Map(O.capabilities(data,place,now).map(c=>[c.id,c.value]));for(const key of ['humidity','gr_sun','expected_today_uv_index','expected_today_wind_force','expected_today_precipitation_amount'])assert.equal(caps.get(key),0);
  const stale=new Map(O.capabilities(data,place,now+86400000).map(c=>[c.id,c.value]));for(const key of ['humidity','gr_sun','expected_today_uv_index','expected_today_wind_force','expected_today_precipitation_amount'])assert.equal(stale.get(key),null);
  for(const value of [null,undefined,NaN,-1])assert.equal(O.beaufort(value),null);
  assert.equal(O.beaufort(0),0);assert.equal(O.beaufort(3.6*8),5);assert.equal(O.beaufort(3.6*32.7),12);
  delete data.current.relative_humidity_2m;delete data.daily.uv_index_max;const missing=new Map(O.capabilities(data,place,now).map(c=>[c.id,c.value]));assert.equal(missing.get('humidity'),null);assert.equal(missing.get('expected_today_uv_index'),null);
 });
 test(base+' full today screen compiles in NL EN FR with correct units, bounded geometry and labelled max/min',async()=>{
  const selected=source(fixture());assert.equal(selected.details.length,6);assert(W.available(selected).some(l=>l.id==='today-full'));
  for(const [lang,humidity,rain]of [['nl','Vocht nu','Regenkans'],['en','Humidity now','Rain chance'],['fr','Humid. act.','Risque pluie']]){
   const elements=W.elements(selected,'today-full','relative',{langCode:lang});assert.equal(elements.length,18);
   assert(elements.some(e=>e.text===humidity));assert(elements.some(e=>e.text===rain));assert(elements.every(e=>e.fontFamily==='roboto-condensed'));
   for(const e of elements){const box=D.elementSize(e);assert(e.x>=0&&e.y>=0);assert(e.x*3.2+box.width<=321);assert(e.y*2.4+box.height<=241);}
   const compiled=await compileDesign(state(elements),'p',{info:{firmware:'0.3.129',connectors:[{id:0,type:2},{id:1,type:1}]}});
   assert(compiled.values.some(v=>v.source.endsWith('|expected_today_uv_index')));assert(compiled.values.some(v=>v.source.endsWith('|humidity')));
   assert.equal(elements.find(e=>e.source?.endsWith('|humidity')).unit,'%');assert.equal(elements.find(e=>e.source?.endsWith('|gr_sun')).unit,'W/m²');assert.equal(elements.find(e=>e.source?.endsWith('|expected_today_uv_index')).showUnit,false);
  }
 });
 test(base+' KNMI falls back to source-available sunshine and pressure without inventing UV or solar power',()=>{
  const caps=[['expected_today_recap','string'],['expected_today_max_temp','number'],['expected_today_min_temp','number'],['expected_today_precipitation','number'],['expected_today_wind_force','number'],['humidity','number'],['expected_today_sunshine','number'],['air_pressure','number']].map(([id,type])=>({id,type,getable:true}));
  const selected=W.sources({devices:[{id:'knmi',driverId:'homey:app:nl.bochove.knmi:knmi',capabilities:caps}]})[0];
  assert.equal(selected.details.length,5);assert(!selected.details.some(d=>d.label==='uv_max'||d.label==='solar_now'));assert(selected.details.some(d=>d.label==='sun_chance'&&d.unit==='%'));assert(selected.details.some(d=>d.label==='pressure_now'&&d.unit==='hPa'));assert(selected.details.some(d=>d.label==='wind_today'));
  const editor={kind:'screens',item:{elements:Array.from({length:30},()=>({type:'text',text:'Keep'}))}};assert.throws(()=>W.insert(editor,selected,'today-full'),/40/);assert.equal(editor.item.elements.length,30);
 });
}
