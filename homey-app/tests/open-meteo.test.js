'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const OpenMeteo=require(path.join(__dirname,base,'lib/OpenMeteo'));
 const W=require(path.join(__dirname,base,'settings/weather-templates'));
 const Display=require(path.join(__dirname,base,'settings/display-model'));
 const place={name:'Borne',latitude:52.3,longitude:6.75,timezone:'Europe/Amsterdam',country:'Netherlands',admin1:'Overijssel'};
 const forecast=(date='2026-11-24')=>({current:{time:date+'T12:00',temperature_2m:8,weather_code:3},daily:{time:Array.from({length:7},(_,i)=>new Date(Date.parse(date+'T12:00Z')+86400000*i).toISOString().slice(0,10)),weather_code:[0,61,95,71,45,3,2],temperature_2m_max:[10,11,12,13,14,15,16],temperature_2m_min:[1,2,3,4,5,6,7],precipitation_probability_max:[0,10,20,30,40,50,60]}});
 test(base+' searches places and exposes real forecast sources without credentials',async()=>{
  let saved=[],requests=[],now=Date.parse('2026-11-24T10:00Z');
  const service=new OpenMeteo({load:()=>saved,save:v=>saved=v,now:()=>now,request:async url=>{requests.push(url);return url.hostname.startsWith('geocoding')?{results:[place]}:forecast();}});
  const results=await service.search('Borne');assert.equal(results[0].region,'Overijssel');assert.equal(requests[0].searchParams.get('name'),'Borne');
  await service.search('Borne');assert.equal(requests.length,1);
  const result=await service.select(results[0]);assert.equal(saved.length,1);assert(!requests[1].searchParams.has('apikey'));
  assert.equal(requests[1].searchParams.get('timezone'),'Europe/Amsterdam');assert.equal(result.device.capabilities.find(c=>c.id==='expected_today_precipitation').value,0);
  const source=W.sources({devices:[result.device]})[0];assert.equal(source.provider,'Open-Meteo');assert(W.available(source).some(l=>l.id==='five-columns'));
  const elements=W.elements(source,'three-columns','short');assert(elements.some(e=>e.source===result.sourceId+'|timestamp'));
  const values=await service.readSources(elements.filter(e=>e.source).map(e=>e.source));assert.equal(values.get(result.sourceId+'|expected_tomorrow_image').value,'regen');assert.equal(requests.length,2);
  const timestamp=result.device.capabilities.find(c=>c.id==='timestamp');
  assert.equal(Display.value({type:'value',valueFormat:'weather-day-0-short'},timestamp,{langCode:'en',timeZone:'Pacific/Honolulu'}),'TUE');
 });
 test(base+' deduplicates concurrent requests and reloads saved places after restart',async()=>{
  let saved=[],calls=0,release;const now=()=>Date.parse('2026-11-24T10:00Z');
  const request=async()=>{calls++;await new Promise(r=>release=r);return forecast();};
  const service=new OpenMeteo({load:()=>saved,save:v=>saved=v,now,request});
  const selected=service.select(place);await Promise.resolve();release();await selected;
  const restarted=new OpenMeteo({load:()=>saved,now,request});const one=restarted.catalogue(),two=restarted.readSources([saved[0].id+'|image']);
  await Promise.resolve();release();await Promise.all([one,two]);assert.equal(calls,2);
 });
 test(base+' handles outages, stale data and date rollover without mislabelling yesterday',async()=>{
  let saved=[],now=Date.parse('2026-11-24T10:00Z'),fail=false,calls=0;
  const service=new OpenMeteo({load:()=>saved,save:v=>saved=v,now:()=>now,request:async()=>{calls++;if(fail)throw Error('offline');return forecast();}});
  await service.select(place);fail=true;now+=16*60000;let devices=await service.catalogue();assert.equal(devices[0].capabilities.find(c=>c.id==='current_temp').value,8);
  await service.catalogue();assert.equal(calls,2,'backoff prevents repeated offline requests');
  now+=2*3600000;devices=await service.catalogue();assert.equal(devices[0].capabilities.find(c=>c.id==='current_temp').value,null);
  const nextDay=OpenMeteo.capabilities(forecast(),saved[0],Date.parse('2026-11-25T10:00Z'));
  assert.equal(nextDay.find(c=>c.id==='timestamp').value,'2026-11-25');assert.equal(nextDay.find(c=>c.id==='expected_today_max_temp').value,11);assert.equal(nextDay.find(c=>c.id==='current_temp').value,null);
  const empty=new OpenMeteo({request:async()=>{throw Error('offline');}});await assert.rejects(empty.select(place));assert.equal(empty.list().length,0);
 });
 test(base+' bounds and validates persisted locations and weather responses',()=>{
  for(const bad of [{...place,latitude:Infinity},{...place,longitude:181},{...place,name:''},{...place,timezone:'invalid/timezone'}])assert.throws(()=>OpenMeteo.location(bad));
  assert.throws(()=>OpenMeteo.locations(Array(9).fill(place)));assert.throws(()=>OpenMeteo.locations([place,place]));
  const caps=OpenMeteo.capabilities(forecast(),OpenMeteo.location(place),Date.parse('2026-12-24T10:00Z'));assert.equal(caps.find(c=>c.id==='timestamp').value,null);
  assert.equal(OpenMeteo.condition(0),'zonnig');assert.equal(OpenMeteo.condition('0'),'unknown');
 });
 test(base+' reads built-in sources without geocoding or using a saved-place slot',async()=>{
  const saved=Array.from({length:8},(_,index)=>({...place,latitude:index,name:'Place '+index}));
  const defaultPlaces=[place,{...place,provider:'buienradar-gps'}];
  const requests=[];
  const service=new OpenMeteo({defaultPlaces,load:()=>saved,save:()=>assert.fail('Unexpected place write'),
   now:()=>Date.parse('2026-11-24T10:00Z'),request:async url=>{requests.push(url);return forecast();}});
  const [outside,radar]=service.defaultPlaces;
  assert.equal(service.availablePlaces().length,10);
  service.radar.request=async url=>{
   requests.push(url);
   return Array.from({length:25},(_,index)=>{
    const time=new Date(Date.UTC(2026,10,24,11,index*5)).toISOString().slice(11,16);
    return '000|'+time;
   }).join('\n');
  };
  const readings=await service.readSources([outside.id+'|current_temp',radar.id+'|rain_chart']);
  assert.equal(readings.get(outside.id+'|current_temp').value,8);
  assert.equal(service.radar.device(radar).weather.error,null);
  assert.deepEqual(requests.map(url=>url.hostname),['api.open-meteo.com','gadgets.buienradar.nl']);
  assert.equal(service.list().length,8);
 });
}
test('Desktop stores weather places in backups and routes requests locally',async t=>{
 const {Runtime}=require('../../standalone-studio/src/runtime.cjs');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-weather-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const runtime=new Runtime(dir);runtime.weather.request=async()=>({daily:{time:[new Intl.DateTimeFormat('en-CA',{timeZone:'UTC'}).format()]},current:{}});
 const result=await runtime.dispatch('POST','/studio/weather/select',{location:{name:'Test place',latitude:1,longitude:2,timeZone:'UTC'}});
 assert.equal(runtime.bootstrap().catalog.devices.at(-1).id,result.sourceId);assert.equal(runtime.exportBackup().weatherLocations.length,1);
 const restored=new Runtime(dir);assert.equal(restored.weather.list()[0].id,result.sourceId);
 let proxied=false;restored.data.homeyConnection={};restored.homey.dispatch=async(method,route)=>{proxied=route==='/studio/weather/search';return [];};await restored.dispatch('POST','/studio/weather/search',{query:'Borne'});assert(proxied);
});
test('provider and UI are shared; each environment exposes both authenticated routes',()=>{
 assert.equal(fs.readFileSync(path.join(__dirname,'../lib/OpenMeteo.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../../standalone-studio/vendor/studio/lib/OpenMeteo.js'),'utf8'));
 for(const name of ['../app.json','../.homeycompose/app.json']){const api=JSON.parse(fs.readFileSync(path.join(__dirname,name))).api;assert.equal(api.studioWeatherSearch.public,false);assert.equal(api.studioWeatherSelect.public,false);}
});
