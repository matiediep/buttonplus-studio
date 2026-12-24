'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const dir=path.resolve(__dirname,base),R=require(dir+'/settings/rain-chart'),W=require(dir+'/settings/weather-templates');
 const now=Date.parse('2026-11-24T23:55:00Z');
 test(base+' rain chart keeps dry, missing, peaks, timezone and midnight distinct',()=>{
  const points=Array.from({length:24},(_,i)=>[now+i*300000,i===4?5:0]);points.splice(8,1);
  const result=R.readings(points,now,'Europe/Amsterdam');
  assert.equal(result.chart_series.length,24);assert.equal(Buffer.byteLength(result.chart_series),24);
  assert.equal(result.chart_max,5);assert.equal(result.chart_mid,2.5);
  assert.equal(result.chart_series[4],'z');assert.equal(result.chart_series[8],'-');assert.equal(result.chart_series[0],'0');
  assert.equal(result.chart_time_0,'00:55');assert.equal(result.chart_time_120,'02:55');
  assert(R.levels(null).every(n=>n===null));assert(R.levels('0'.repeat(23)+'!').every(n=>n===null));
  assert.equal(R.readings([],now).chart_series,'-'.repeat(24));assert.equal(R.readings([],now).chart_max,null);
  const dry=R.readings(points.map(([at])=>[at,0]),now);assert.equal(dry.chart_series[0],'0');assert.equal(dry.chart_max,1);
  assert(!R.svg(result.chart_series).includes('NaN'));assert(R.svg(null).includes('<path'));
 });
 test(base+' chart template retains place, binds all values and requires firmware 130',async t=>{
  const source={id:'studio-buienradar-gps:52,6',provider:'Buienradar GPS',name:'Diepenveen',radar:true};
  const elements=W.elements(source,'rain-chart','relative',{langCode:'nl'});
  assert(elements[0].text.includes('Diepenveen'));assert(elements[0].text.includes('Buienradar'));
  assert.equal(elements.filter(e=>e.rainChart).length,1);assert(elements.length<40);
  const D=require(dir+'/settings/display-model');
  const radar={id:source.id,name:source.name,driverId:'buienradar-gps:forecast',capabilities:[]};
  const radarPage=W.pageElements({radar},'radar',{langCode:'nl'});
  assert(radarPage.some(e=>e.source?.endsWith('|next_shower')));
  assert(radarPage.some(e=>e.text?.includes('Diepenveen')));
  assert.deepEqual(radarPage,W.pageElements({radar},'today',{langCode:'nl'}));
  const bounds=elements.map(e=>D.mainBox(e));
  bounds.forEach((box,i)=>assert.deepEqual({width:box.width,height:box.height},D.elementSize(elements[i])));
  assert(Math.max(...bounds.map(box=>box.y+box.height))>=235,'rainfall total uses the bottom of the display');
  const plot=D.mainBox(elements.find(e=>e.rainChart));
  const firstTime=D.mainBox(elements.find(e=>e.source?.endsWith('|chart_time_0')));
  const total=D.mainBox(elements.find(e=>e.source?.endsWith('|sum_120')));
  assert(plot.y+plot.height<firstTime.y,'plot clears time labels');
  assert(firstTime.y+firstTime.height<total.y,'time labels clear rainfall total');
  const zero=elements.find(e=>e.type==='text'&&e.text==='0'),tick=elements.find(e=>e.source?.endsWith('|chart_time_0'));
  assert(zero.y*2.4+D.elementSize(zero).height+1<=tick.y*2.4,'zero label clears first clock label');
  // Observe the actual encoder inputs after firmware-specific text handling.
  const encoder=require(dir+'/lib/native/encode-views');
  const main=t.mock.method(encoder,'encodeMain');
  const {compileDesign}=require(dir+'/lib/native/CompileDesign');
  const state={version:1,screens:[{id:'s',name:'Rain',elements}],modules:[],panels:[{id:'p',name:'Panel',count:0,pages:[{id:'pg',name:'Rain',screen:'s',enabled:true,modules:[]}]}]};
  const hw=firmware=>({info:{firmware,connectors:[{id:0,type:2}]}});
  await assert.rejects(compileDesign(state,'p',hw('0.3.129')),/0\.3\.130/);
  const compiled=await compileDesign(state,'p',hw('0.3.130'));
  const chart=main.mock.calls.flatMap(call=>call.arguments[1].objects).find(o=>o.type==='rainChart');assert(chart);assert.equal(chart.height,128);
  const binding=compiled.values.find(v=>v.id===chart.valueId);assert.equal(binding.source,source.id+'|chart_series');assert(binding.raw);
  const wire=encoder.encodeMain(1,{objects:[{id:1,type:'rainChart',x:0,y:0,width:288,height:114,size:'auto',color:'#40A9FF',valueId:9}]});
  assert.equal(wire[7],7);assert.equal(wire.at(-1),9);assert.equal(wire.length,22);
 });
}
