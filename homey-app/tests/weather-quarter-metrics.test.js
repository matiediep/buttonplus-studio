'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const W=require(path.join(__dirname,base,'settings/weather-templates')),D=require(path.join(__dirname,base,'settings/display-model')),{compileDesign}=require(path.join(__dirname,base,'lib/native/CompileDesign'));
 const cap=(id,value=1,type='number')=>({id,type,value,getable:true});
 const fixture=()=>({id:'forecast',driverId:'open-meteo:forecast',capabilities:[cap('timestamp','2026-11-24','string'),cap('expected_today_image','halfbewolkt','string'),cap('expected_today_max_temp',12),cap('expected_today_min_temp',3),cap('expected_today_precipitation',0),cap('expected_today_uv_index',1.2),cap('expected_today_wind_force',4)]});
 const state=elements=>({version:1,screens:[{id:'s',name:'Quarter',elements}],modules:[],panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Today',screen:'s',modules:[],enabled:true}]}]});
 test(base+' quarter weather selects UV or wind without confusing units, and preserves zero UV',()=>{
  const device=fixture(),source=()=>W.sources({devices:[device]})[0];assert.equal(W.available(source()).filter(l=>l.quarterMetrics).length,8);
  assert.equal(W.quarterMetric(source(),'auto').label,'uv_max');assert.equal(W.quarterMetric(source(),'wind').label,'wind_max');
  device.capabilities.find(c=>c.id==='expected_today_uv_index').value=0;assert.equal(W.quarterMetric(source(),'auto').label,'uv_max');
  device.capabilities.find(c=>c.id==='expected_today_uv_index').value=null;assert.equal(W.quarterMetric(source(),'auto').label,'wind_max');
  device.capabilities=device.capabilities.filter(c=>c.id!=='expected_today_uv_index');assert.equal(W.quarterMetric(source(),'auto').label,'wind_max');
  const items=W.elements(source(),'today-quarter-metrics-auto-top-left','relative',{langCode:'nl'});assert(items.some(e=>e.unit==='Bft'));assert(!items.some(e=>e.text==='UV max'));
  device.capabilities=device.capabilities.filter(c=>c.id!=='expected_today_wind_force');assert.equal(W.available(source()).filter(l=>l.quarterMetrics).length,0);
 });
 test(base+' every compact metric layout compiles and stays within its selected quarter',async()=>{
  const source=W.sources({devices:[fixture()]})[0];
  for(const layout of W.available(source).filter(l=>l.quarterMetrics)){
   const elements=W.elements(source,layout.id,'relative',{langCode:'nl'});assert.equal(elements.length,7);const q=layout.quarterMetrics;
   for(const e of elements){const box=D.elementSize(e);assert.equal(e.fontFamily,'roboto-condensed');assert(e.x>=q.x&&e.y>=q.y);assert(e.x*3.2+box.width<=(q.x+48)*3.2+1);assert(e.y*2.4+box.height<=(q.y+48)*2.4+1);}
   const chance=elements.find(e=>e.source==='forecast|expected_today_precipitation');assert.equal(chance.unit,'%');assert.equal(D.value(chance,{value:0,type:'number'}),'0');
   const compiled=await compileDesign(state(elements),'p',{info:{firmware:'0.3.129',connectors:[{id:0,type:2},{id:1,type:1}]}});
   assert(compiled.values.some(v=>v.source.endsWith('|expected_today_precipitation')));
   const extra=elements.find(e=>e.source==='forecast|expected_today_uv_index'||e.source==='forecast|expected_today_wind_force');assert.equal(extra.unit,layout.quarterMetrics.mode==='wind'?'Bft':'');
  }
 });
 test(base+' compact metric captions use the panel language and distinguish current versus forecast wind',()=>{
  const device=fixture();device.driverId='homey:app:nl.bochove.knmi:knmi';device.capabilities=device.capabilities.filter(c=>c.id!=='expected_today_uv_index'&&c.id!=='expected_today_wind_force');device.capabilities.push(cap('wind_force',2));
  const source=W.sources({devices:[device]})[0];for(const [lang,word]of [['nl','Wind nu'],['en','Wind now'],['fr','Vent act.']])assert(W.elements(source,'today-quarter-metrics-auto-bottom-right','relative',{langCode:lang}).some(e=>e.text===word));
 });
}
