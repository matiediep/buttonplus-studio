'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const W=require(path.join(__dirname,base,'settings/weather-templates')),D=require(path.join(__dirname,base,'settings/display-model')),{compileDesign}=require(path.join(__dirname,base,'lib/native/CompileDesign'));
 const fixture=(count=5)=>({id:'forecast',driverId:'open-meteo:forecast',capabilities:[{id:'timestamp',type:'string',getable:true,value:'2026-11-24'},...['today','tomorrow','day_after_tomorrow','day4','day5'].slice(0,count).flatMap((day,i)=>[['image','string','halfbewolkt'],['max_temp','number',10-i],['min_temp','number',2-i],['precipitation','number',i===0?0:25*i]].map(([field,type,value])=>({id:'expected_'+day+'_'+field,type,value,getable:true})))]});
 const state=elements=>({version:1,screens:[{id:'s',name:'Rain forecast',elements}],modules:[],panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Forecast',screen:'s',modules:[],enabled:true}]}]});
 test(base+' offers six rain combinations only when every required forecast field exists',()=>{
  const device=fixture(),source=W.sources({devices:[device]})[0];assert.equal(W.available(source).filter(l=>l.rain).length,8);
  device.capabilities=device.capabilities.filter(c=>c.id!=='expected_day5_precipitation');const partial=W.sources({devices:[device]})[0];assert(!W.available(partial).some(l=>l.rain&&l.count===5));assert(W.available(partial).some(l=>l.id==='five-columns'));
  const three=W.sources({devices:[fixture(3)]})[0];assert.equal(W.available(three).filter(l=>l.rain).length,3);
  const noMin=fixture();noMin.capabilities=noMin.capabilities.filter(c=>!c.id.endsWith('_min_temp'));const simple=W.sources({devices:[noMin]})[0];assert.equal(W.available(simple).filter(l=>l.rain).length,7);
 });
 test(base+' rain layouts compile with correct day-specific sources, percent units and screen bounds',async()=>{
  const source=W.sources({devices:[fixture()]})[0];
  for(const layout of W.available(source).filter(l=>l.rain)){
   const elements=W.elements(source,layout.id,'long',{langCode:'nl'});assert(elements.length<=40);assert(elements.every(e=>e.fontFamily==='roboto-condensed'));
   const rain=elements.filter(e=>e.unit==='%');assert.equal(rain.length,layout.count);assert.equal(elements.filter(e=>e.nativeMedia).length,layout.count);
   for(const [i,e]of rain.entries()){assert.equal(e.source,'forecast|'+source.forecast[i].rain);assert.equal(e.valueIcon,'weather-rain-chance');assert.equal(e.rounding,0);}
   assert.equal(D.value(rain[0],{value:0,type:'number'}),'0');
   for(const e of elements){const box=D.elementSize(e);assert(e.x>=0&&e.y>=0);assert(e.x*3.2+box.width<=321);assert(e.y*2.4+box.height<=241);}
   const compiled=await compileDesign(state(elements),'p',{info:{firmware:'0.3.129',connectors:[{id:0,type:2},{id:1,type:1}]}});
   assert.equal(compiled.values.filter(v=>v.item?.unit==='%').length,layout.count);
   if(layout.id==='three-rain-range')assert.equal(elements.filter(e=>e.unit==='°C').length,6);else assert.equal(elements.filter(e=>e.unit==='°C').length,layout.count);
   if(layout.id==='five-rain-footer')assert(elements.every(e=>e.y>=56));
  }
 });
}
