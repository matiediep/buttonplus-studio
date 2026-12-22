'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const HomeyDefaultWeather=require('../lib/HomeyDefaultWeather');
const {value:displayValue,elementSize}=require('../settings/display-model');

const cap=(id,value,units='')=>({id,value,units,type:typeof value,getable:true});
const now=Date.parse('2026-12-01T08:18:56.420Z');
const rawWeather={when:new Date(now).toISOString(),city:'Schalkhaar',temperatureCelsius:3.1,
 humidity:0.9,temperatureMin:1,temperatureMax:5,iconId:'clouds_heavy_day',
 forecast:[{time:Date.parse('2026-12-02T11:00Z')/1000,temperatureMax:7,temperatureMin:3,iconId:'rain_light_day'},
  {time:Date.parse('2026-12-04T11:00Z')/1000,temperatureMax:8}]};

test('Homey default checks for live weather, keeps gaps in the daily forecast and expires old data',async()=>{
 let at=now,reads=0,raw=rawWeather;
 const weather=new HomeyDefaultWeather({read:async()=>{reads++;return raw;},timeZone:()=>'Europe/Amsterdam',now:()=>at});
 const [[device]]=await Promise.all([weather.catalogue(),weather.catalogue()]);
 assert.equal(reads,1);
 const samples=new Map(device.capabilities.map(capability=>[capability.id,capability]));
 assert.equal(samples.get('image').value,'zwaarbewolkt');
 assert.equal(samples.get('humidity').value,90);
 assert.equal(samples.get('expected_tomorrow_min_temp').value,3);
 assert.equal(samples.get('expected_tomorrow_image').value,'regen');
 assert(!samples.has('expected_day_after_tomorrow_max_temp'));
 assert.equal(samples.get('expected_day4_max_temp').value,8);
 assert.equal(displayValue({type:'value',valueFormat:'weather-day-1-short'},samples.get('timestamp'),
  {langCode:'nl',timeZone:'Europe/Amsterdam'}),'WO');
 raw={when:rawWeather.when};
 at+=61*60_000;
 assert.deepEqual(await weather.catalogue(),[]);
 assert.equal((await weather.readSources([`${device.id}|current_temp`])).get(`${device.id}|current_temp`).value,null);
 const unavailable=new HomeyDefaultWeather({read:async()=>{throw new Error('Forbidden');},timeZone:()=> 'UTC',now:()=>now});
 assert.deepEqual(await unavailable.catalogue(),[]);
});

for(const base of ['..','../../standalone-studio/vendor/studio']){
 const from=module=>require(path.join(__dirname,base,module));
 const W=from('settings/weather-templates');
 const {validateState}=from('lib/StudioCompiler');
 const {compileDesign}=from('lib/native/CompileDesign');
 const station={id:'station',name:'WeatherLink Live',class:'sensor',driverId:'homey:app:example:station',capabilities:[
  cap('measure_temperature',6.5,'°C'),cap('measure_temperature.indoor',20,'°C'),cap('measure_wind_strength',15,'km/u'),
  cap('measure_gust_strength',24.3,'km/u'),cap('measure_wind_angle',0,'°'),cap('measure_humidity',92,'%'),
  cap('measure_pressure',1023,'mbar'),cap('measure_ultraviolet',0,'UVI'),cap('measure_solar_radiation',35,'W/m²'),
  cap('measure_rain',0,'mm'),cap('measure_rain_intensity',0,'mm/u'),
 ]};
 const radar={id:'studio-homey-buienalarm',name:'Homey-locatie',driverId:'homey:app:com.cyclone-software.buienalarm:forecast',capabilities:[]};
 function template(forecast,radarSource){
  return {id:'w',kind:'weather',name:'Weer',today:'weather-adaptive',forecast,radar:radarSource};
 }
 function design(template){
  return {version:1,screens:[],modules:[],pageTemplates:[template],panels:[{
   id:'panel',name:'Panel',count:1,pages:[{id:'p',name:'Weather',templateId:'w',screen:null,modules:[],enabled:true}],
  }]};
 }
 async function compile(template){
  return compileDesign(validateState(design(template)),'panel',{info:{firmware:'0.3.213',connectors:[{id:0,type:2},{id:1,type:1}]}});
 }
 test(base+' uses one service for both screens without forecasts leaking into current readings',async()=>{
  const service=new HomeyDefaultWeather({read:async()=>rawWeather,timeZone:()=> 'Europe/Amsterdam',now:()=>now});
  const page=template(W.pageSource(W.pageSources({devices:await service.catalogue()},false)[0]),radar);
  page.localStation=page.forecast;
  page.weatherPrimary='local';
  const readings=W.pageElements(page,'local');
  assert(readings.some(item=>item.source?.endsWith('|current_temp')));
  assert(!readings.some(item=>item.source?.includes('|expected_')));
  assert(W.pageElements(page,'forecast').some(item=>item.source?.includes('|expected_tomorrow')));
  assert.equal(W.pageTabText('local',{langCode:'nl'}),'Nu');
  await compile(page);
 });
 test(base+' keeps the station, forecast and radar independently accessible from each opening screen',async()=>{
  const service=new HomeyDefaultWeather({read:async()=>rawWeather,timeZone:()=> 'Europe/Amsterdam',now:()=>now});
  const page=template(W.pageSource(W.pageSources({devices:await service.catalogue()},false)[0]),radar);
  page.localStation=W.pageSource(W.sources({devices:[station]})[0]);
  for(const first of ['today','radar','local']){
   if(first!=='today')page.weatherPrimary=first;
   assert.equal(W.pageViews(page)[0].id,first);
   assert(W.pageElements(page,'local').some(e=>e.source==='station|measure_wind_strength'));
   for(const tab of ['today','forecast'])assert(W.pageElements(page,tab).some(e=>e.source?.startsWith(page.forecast.id+'|')));
   for(const count of [0,1,2,3,4]){
    const keys=W.pageKeys({count},page);
    assert.equal(new Set(keys.map(key=>key.button+key.gesture)).size,keys.length);
    for(const id of ['today','forecast','local','history','radar','back'])assert(keys.some(key=>key.id===id));
   }
   const result=await compile(page);
   assert(result.values.some(it=>it.source==='station|measure_wind_strength'));
   assert(result.values.some(it=>it.source.startsWith(page.forecast.id+'|')));
  }
  delete page.localStation;
  assert.throws(()=>validateState(design(page)));
  page.weatherPrimary='radar';
  assert.equal(W.pageViews(page)[0].id,'radar');
  await compile(page);
  delete page.radar;
  assert.throws(()=>validateState(design(page)));
 });
 test(base+' lets the appearance editor replace every forecast and station measurement icon',async()=>{
  const forecast={id:'forecast',name:'Forecast',driverId:'open-meteo:forecast',capabilities:[
   cap('expected_today_image','zonnig'),cap('expected_today_max_temp',12),cap('expected_today_min_temp',4),
   cap('expected_today_precipitation',40,'%'),cap('expected_today_uv_index',2),cap('humidity',78,'%'),
   cap('expected_today_wind_force',2),cap('gr_sun',50),cap('expected_today_precipitation_amount',2)]};
  const page=template(W.pageSource(W.sources({devices:[forecast]})[0]),null);
  page.today='today-full';
  page.localStation=W.pageSource(W.sources({devices:[station]})[0]);
  const readings=()=>['today','local'].flatMap(view=>W.pageElements(page,view)).filter(e=>e.valueIcon);
  const keys=from('settings/device-pages').appearanceIconFields('weather').filter(key=>key.startsWith('metric-'));
  assert.deepEqual(new Set(readings().map(e=>'metric-'+e.valueIcon)),new Set(keys));
  page.appearance=Object.fromEntries(keys.map(key=>[key,'snow']));
  assert.ok(readings().every(e=>e.valueIcon==='snow'));
  assert.ok(W.pageElements(page,'today').some(e=>e.nativeMedia?.options.some(o=>o.icon==='weather-clear-day')));
  await compile(page);
 });
 test(base+' applies weather gestures and icons to the preview and compiled design',async()=>{
  const service=new HomeyDefaultWeather({read:async()=>rawWeather,timeZone:()=> 'Europe/Amsterdam',now:()=>now});
  const page=template(W.pageSource(W.pageSources({devices:await service.catalogue()},false)[0]),radar);
  const original=W.pageKeys({count:1},page);
  page.weatherActions={'3-click':'none','1-double':'radar','4-triple':'today','2-longpress':'forecast'};
  page.appearance={'condition-weather-clear-day':'snow','metric-weather-wind-speed':'snow',radarIcon:'sun'};
  const keys=W.pageKeys({count:1},page);
  assert(!keys.some(key=>key.button===3&&key.gesture==='click'));
  assert(keys.some(key=>key.button===1&&key.gesture==='double'&&key.id==='radar'&&key.icon==='sun'));
  assert(keys.some(key=>key.button===2&&key.gesture==='longpress'&&key.id==='forecast'));
  assert(keys.some(key=>key.button===4&&key.gesture==='triple'&&key.id==='today'));
  assert(W.pageElements(page,'today').some(e=>e.nativeMedia?.options.some(o=>o.value==='zonnig'&&o.icon==='snow')));
  await compile(page);
  const local=template(W.pageSource(W.sources({devices:[station]})[0]),null);
  local.appearance={'metric-weather-wind-speed':'snow'};
  assert(W.pageElements(local,'today').some(e=>e.valueIcon==='snow'));
  await compile(local);
  delete page.weatherActions;
  delete page.appearance;
  assert.deepEqual(W.pageKeys({count:1},page),original);
  page.weatherActions={'1-double':'invalid'};
  assert.throws(()=>validateState(design(page)));
 });
 test(base+' shows live Davis fields on a full page and omits the unavailable forecast view',async()=>{
  const unrelated={...station,id:'inside',capabilities:[station.capabilities[1],cap('measure_humidity',36,'%')]};
  const sources=W.sources({devices:[station,unrelated]});
  assert.deepEqual(sources.map(source=>source.id),['station']);
  const page=template(W.pageSource(sources[0]),null);
  assert.deepEqual(W.pageViews(page).map(tab=>tab.id),['today','history']);
  const elements=W.pageElements(page,'today',{langCode:'nl'});
  for(const element of elements){
   const box=elementSize(element);
   assert(element.x*3.2+box.width<=321 && element.y*2.4+box.height<=241);
  }
  assert(elements.some(it=>it.source==='station|measure_solar_radiation'&&it.unit==='W/m²'));
  assert(elements.some(it=>it.source==='station|measure_rain_intensity'&&it.unit==='mm/u'));
  assert(elements.some(it=>it.source==='station|measure_rain'&&it.unit==='mm'));
  assert(!elements.some(it=>it.source?.endsWith('.indoor')));
  const result=await compile(page);
  assert(result.values.some(it=>it.source==='station|measure_wind_strength'));
  assert(!result.values.some(it=>it.source.includes('tomorrow')));
  assert(result.values.some(it=>it.source==='studio-weather-history:station|series~measure_wind_strength'));
  assert.equal(W.pageKeys({count:1},page).find(key=>key.id==='history').gesture,'click');
 });
 test(base+' adapts to a partial daily forecast and a standalone rain chart',async()=>{
  const service=new HomeyDefaultWeather({read:async()=>rawWeather,timeZone:()=> 'Europe/Amsterdam',now:()=>now});
  const sources=W.pageSources({devices:await service.catalogue()},false);
  const page=template(W.pageSource(sources[0]),radar);
  assert.deepEqual(W.pageViews(page).map(tab=>tab.id),['today','forecast','radar']);
  const compiled=await compile(page);
  assert(compiled.values.some(it=>it.source.endsWith('|expected_day4_max_temp')));
  assert(!compiled.values.some(it=>it.source.endsWith('|expected_day_after_tomorrow_max_temp')));
  const rainOnly=template(null,radar);
  assert.deepEqual(W.pageViews(rainOnly).map(tab=>tab.id),['today']);
  const rain=await compile(rainOnly);
  assert(rain.values.some(it=>it.source.endsWith('|chart_series')));
  assert(rain.values.some(it=>it.source.endsWith('|next_shower')));
  assert(rain.values.some(it=>it.source.endsWith('|wet')));
 });
}
