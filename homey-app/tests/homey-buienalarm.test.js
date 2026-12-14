'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Service=require('../lib/HomeyRainSources'),W=require('../settings/weather-templates');
const start=Date.parse('2026-11-24T12:00:00Z');
const data=()=>({unix_timestamp:start/1000,rainData:Array(25).fill(12),levels:{light:'0.25',moderate:'1',heavy:'2.5'}});
test('Buienalarm uses only its installed Homey app API, coalesces polls and supplies a real graph source',async()=>{
 let now=start,installed=true,reads=0,checks=0;
 const service=new Service({now:()=>now,getApp:async id=>{checks++;assert.equal(id,Service.APP);return installed?{get:async({path})=>{reads++;assert.equal(path,'/getRainData');return data();}}:null;},placeName:()=> 'Homey location'});
 const [devices]=await Promise.all(Array.from({length:8},()=>service.catalogue()));assert.equal(reads,1);assert.equal(checks,1);
 const source=W.sources({devices})[0];assert.equal(source.provider,'Buienalarm');assert.equal(source.device.weather.origin,'homey');assert(source.radar);
 const caps=new Map(devices[0].capabilities.map(c=>[c.id,c.value]));assert.equal(caps.get('chart_series').length,24);assert.equal(caps.get('sum_60'),12);assert.equal(caps.get('sum_120'),24,'mm/h integrates once over the five-minute intervals');
 assert(W.available(source).some(l=>l.id==='rain-chart'));assert(W.isHomeyAppSource(Service.ID+'|chart_series'));
 const values=await service.readSources([Service.ID+'|chart_series']);assert.equal(values.get(Service.ID+'|chart_series').value.length,24);assert.equal(reads,1);
 installed=false;now+=60001;assert.deepEqual(await service.catalogue(),[]);assert.equal(reads,1,'no API/data fallback after uninstall');
 const missing=await service.readSources([Service.ID+'|chart_series']);assert.equal(missing.get(Service.ID+'|chart_series').value,null);
});
test('missing Buienalarm is not queried; invalid, stale and negative values cannot appear as dry',async()=>{
 let calls=0;
 const absent=new Service({now:()=>start,getApp:async()=>{calls++;return null;}});
 assert.equal((await absent.readSources(['unrelated|value'])).size,0);assert.equal(calls,0);assert.deepEqual(await absent.catalogue(),[]);
 for(const payload of [{}, {...data(),unix_timestamp:(start-31*60000)/1000},{...data(),rainData:[-1]},{...data(),rainData:['0']},{...data(),rainData:Array(26).fill(0)}])assert.throws(()=>Service.points(payload,start));
 const gaps=Service.points({...data(),rainData:[0,null,.5]},start);assert.equal(gaps.length,2);assert.equal(gaps[1][0],start+600000);assert.equal(gaps[1][1],.5);
 const service=new Service({now:()=>start,getApp:async()=>({get:async()=>({})})});assert.deepEqual(await service.catalogue(),[]);assert.equal(service.device().capabilities.find(c=>c.id==='chart_series').value,null);
});
test('late replies after a Homey API timeout cannot replace the current source data',async()=>{
 let resolve;const service=new Service({now:()=>start,timeoutMs:5,getApp:async()=>({get:()=>new Promise(r=>{resolve=r;})})});
 assert.deepEqual(await service.catalogue(),[]);resolve(data());await new Promise(r=>setTimeout(r,1));assert.equal(service.data,undefined);
});
test('Studio routes Buienalarm through the permission-scoped SDK and rejects unsupported installed versions',async()=>{
 const Studio=require('../lib/Studio');let installed=true,version='4.0.0',reads=0;
 const studio=new Studio({homey:{settings:{get:()=>undefined},clock:{getTimezone:()=> 'Europe/Amsterdam'},i18n:{getLanguage:()=> 'en'},api:{getApiApp(id){assert.equal(id,Service.APP);return{getInstalled:async()=>installed,getVersion:async()=>version,get:async path=>{assert.equal(path,'/getRainData');reads++;return data();}};}}}});
 studio.homeyWeather.now=()=>start;
 assert.equal((await studio.homeyWeather.catalogue())[0].name,'Homey location');assert.equal(reads,1);
 installed=false;studio.homeyWeather.nextRead=0;assert.deepEqual(await studio.homeyWeather.catalogue(),[]);assert.equal(reads,1);
 installed=true;version='1.1.7';studio.homeyWeather.nextRead=0;assert.deepEqual(await studio.homeyWeather.catalogue(),[]);assert.equal(reads,1);
});
