'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const WeatherHistory=require('../lib/WeatherHistory');
const StudioHomeyApi=require('../lib/StudioHomeyApi');

const day=Date.parse('2026-12-01T10:00Z');
const minute=60_000;
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const timestamp=offset=>new Date(day+offset*minute).toISOString();
const rows=[{t:timestamp(-1450),v:99},{t:timestamp(-90),v:-2},{t:timestamp(-70),v:0},
 {t:timestamp(-10),v:3},{t:timestamp(-3),v:null},{t:timestamp(1),v:99}];

test('history bins measured values over 24 hours and keeps empty hours distinct from zero',()=>{
 const result=WeatherHistory.summarize(rows,day);
 assert.equal(result.series,'-'.repeat(22)+'1z');
 assert.equal(result.min,-1);
 assert.equal(result.max,3);
 assert.deepEqual(WeatherHistory.summarize([],day),{series:'-'.repeat(24),min:null,max:null});
});

test('the chart shares one Insights read with its limits and refreshes after five minutes',async()=>{
 const calls=[];
 const api=new StudioHomeyApi({api:{async get(path){calls.push(path);return {values:rows};}}});
 let now=day;
 const history=new WeatherHistory({read:api.insights.getDeviceHistory,now:()=>now});
 const fields=['series','min','max'].map(field=>`studio-weather-history:${id}|${field}~measure_temperature`);
 const samples=await history.readSources(fields);
 assert.deepEqual([...samples.values()].map(cap=>cap.value),['-'.repeat(22)+'1z',-1,3]);
 await history.readSources([...fields,`studio-weather-history:${id}|series~onoff`]);
 assert.equal(calls.length,1);
 assert.equal(decodeURIComponent(calls[0]),`/manager/insights/log/homey:log:homey:device:${id}:measure_temperature/homey:device:${id}:measure_temperature/entry?resolution=last24Hours`);
 now+=5*minute;
 await history.readSources(fields);
 assert.equal(calls.length,2);
});
