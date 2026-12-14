'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const W=require(path.join(__dirname,base,'settings/weather-templates'));
 const Display=require(path.join(__dirname,base,'settings/display-model'));
 const System=require(path.join(__dirname,base,'settings/system-values'));
 const Icons=require(path.join(__dirname,base,'settings/icon-library'));
 const {validateState}=require(path.join(__dirname,base,'lib/StudioCompiler'));
 const {compileDesign}=require(path.join(__dirname,base,'lib/native/CompileDesign'));
 const cap=(id,type='number',value=1)=>({id,type,getable:true,value});
 const device=(modern=false,count=3)=>({id:modern?'modern':'old',name:'Weather <home>',driverId:`homey:app:${W.providers[modern?1:0].id}:knmi`,capabilities:[cap('current_temp'),cap(modern?'image':'recap','string','Onbewolkt'),...(modern?[cap('timestamp','number',1795518000)]:[]),...['today','tomorrow','day_after_tomorrow','day4','day5'].slice(0,count).flatMap(d=>[cap(`expected_${d}_${modern?'image':'recap'}`,'string','halfbewolkt'),cap(`expected_${d}_max_temp`),cap(`expected_${d}_min_temp`)])]});
 const state=elements=>({version:1,screens:[{id:'s',name:'Weather',elements}],modules:[],panels:[{id:'p',name:'Panel',count:1,pages:[{id:'page',name:'Weather',screen:'s',modules:[],enabled:true}]}]});
 test(base+' weather sources recognise forecast fields on listed and unknown apps',()=>{
  const old=device(),modern=device(true,5),unrelated={...old,id:'other',driverId:'homey:app:unknown:knmi'};
  const sources=W.sources({devices:[old,modern,unrelated]});assert.equal(sources.length,3);assert.equal(sources[2].provider,'Weerapp');
  assert(W.available(sources[0]).some(l=>l.id==='today-horizon'));assert(!W.available(sources[0]).some(l=>l.count>3));
  assert(!W.available(sources[1]).some(l=>l.range||l.periods),'KNMI supplies daily temperatures but lacks range and hourly bindings');
  modern.capabilities=modern.capabilities.filter(c=>c.id!=='expected_day5_min_temp');
  assert(!W.available(W.sources({devices:[modern]})[0]).some(l=>l.count===5&&l.minimum!==false));assert(W.available(W.sources({devices:[modern]})[0]).some(l=>l.id==='five-footer'));
  assert.deepEqual(W.sources({devices:[]}),[]);
 });
 test(base+' all layouts compile with bounded geometry and automatic KNMI bindings',async()=>{
  const source=W.sources({devices:[device(true,5)]})[0];
  for(const layout of W.available(source)){
   const elements=W.elements(source,layout.id,'short'),data=state(elements);
   assert.doesNotThrow(()=>validateState(data));assert(elements.length<=40);
   for(const el of elements){const box=Display.elementSize(el);assert(el.x*3.2+box.width<=321);assert(el.y*2.4+box.height<=241);}
   const compiled=await compileDesign(data,'p',{info:{firmware:'0.3.128',connectors:[{id:0,type:2},{id:1,type:1}]}});
   assert.equal(compiled.values.filter(v=>v.weather).length,layout.daily?5:layout.count||1);
   for(const binding of compiled.values)assert(binding.source.startsWith(source.id+'|'));
   for(const el of elements.filter(el=>el.nativeMedia)){
    assert.equal(Display.checkIconValues(el.nativeMedia,c=>c.mode==='text'||!!Icons.get(c.icon)),'');
    assert.equal(el.nativeMedia.fallback.text,'—');
   }
  }
 });
 test(base+' all weekday spellings and label styles are correct in Dutch, English and French',()=>{
  const names={nl:['maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag','zondag'],en:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],fr:['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche']};
  const shorts={nl:['MA','DI','WO','DO','VR','ZA','ZO'],en:['MON','TUE','WED','THU','FRI','SAT','SUN'],fr:['LUN','MAR','MER','JEU','VEN','SAM','DIM']};
  for(const lang of ['nl','en','fr']){
   const cfg={langCode:lang,timeZone:'Europe/Amsterdam'};
   for(let day=0;day<7;day++){
    const date=new Date(Date.UTC(2026,10,23+day,12));
    assert.equal(W.dayLabel(date,0,'long',cfg),names[lang][day]);
    assert.equal(W.dayLabel(date,0,'short',cfg),shorts[lang][day]);
   }
   for(let offset=2;offset<5;offset++)assert.equal(W.dayLabel(new Date('2026-11-24T12:00:00Z'),offset,'relative',cfg),names[lang][(1+offset)%7]);
   assert.equal(Display.value({type:'value',valueFormat:'weather-day-2-long'},{value:Date.parse('2026-11-24T12:00:00Z')/1000},cfg),names[lang][3]);
   const caps=System.capabilities(cfg,null,new Date('2026-11-24T12:00:00Z'));
   assert.equal(caps.find(c=>c.id==='weather-day-2-long').value,names[lang][3]);
  }
 });
 test(base+' quarter blocks use today forecast, stay in one quarter, and all inserted text uses Roboto Condensed',()=>{
  const source=W.sources({devices:[device(true,5)]})[0];
  for(const layout of W.available(source)){
   const elements=W.elements(source,layout.id,'long');
   assert(elements.filter(e=>e.type!=='image').every(e=>e.fontFamily==='roboto-condensed'));
   if(layout.quarter){
    assert.equal(elements.length,2);assert.equal(elements[1].source,source.id+'|expected_today_max_temp');
    for(const e of elements){const box=Display.elementSize(e);assert(e.x>=layout.quarter.x);assert(e.y>=layout.quarter.y);assert(e.x*3.2+box.width<=(layout.quarter.x+48)*3.2+1);assert(e.y*2.4+box.height<=(layout.quarter.y+48)*2.4+1);}
   }
  }
  const footer=W.elements(source,'five-footer','short');assert.equal(footer.length,15);assert(footer.every(e=>e.y>=64));
  assert.equal(W.elements(source,'four-columns').filter(e=>e.nativeMedia).length,4);
 });
 test(base+' four- and five-day variants hide only the temperature unit',()=>{
  const forecast=device(true,5);
  for(const day of ['today','tomorrow','day_after_tomorrow','day4','day5']){
   forecast.capabilities.push(cap(`expected_${day}_precipitation`));
  }
  const source=W.sources({devices:[forecast]})[0];
  for(const id of ['four-columns','five-columns','four-rain-columns','five-rain-columns']){
   const standard=W.elements(source,id,'short');
   const variant=W.elements(source,id+'-no-temperature-unit','short');
   assert(standard.some(element=>element.unit==='°C'&&element.showUnit));
   assert.deepEqual(variant,standard.map(element=>element.unit==='°C'?{...element,showUnit:false}:element));
  }
 });
 test(base+' weather normalization covers official image names and legacy descriptions without guessing unknown weather',()=>{
  for(const key of Object.keys(W.icons))assert.equal(W.condition(key),key);
  assert.equal(W.condition('Onbewolkt'),'zonnig');assert.equal(W.condition('HALF BEWOLKT'),'halfbewolkt');assert.equal(W.condition('lichte motregen en regen'),'regen');
  for(const value of [null,'unavailable','Droog na regen','Droog na motregen'])assert.equal(W.condition(value),'unknown');
 });
 test(base+' calendar labels follow the configured timezone, DST and provider timestamp',()=>{
  const cfg={langCode:'nl',timeZone:'Europe/Amsterdam'};
  assert.equal(W.dayLabel(new Date('2026-11-24T12:00:00Z'),1,'short',cfg),'WO');
  assert.equal(W.dayLabel(new Date('2026-11-24T23:30:00Z'),0,'short',cfg),'WO');
  assert.equal(W.dayLabel(new Date('2026-10-24T22:30:00Z'),1,'short',cfg),'MA');
  assert.equal(W.dayLabel(new Date('2026-12-31T12:00:00Z'),1,'short',cfg),'VR');
  assert.equal(W.dayLabel(new Date('2026-11-24T12:00:00Z'),1,'relative',cfg),'Morgen');
  assert.equal(Display.value({type:'value',valueFormat:'weather-day-1-short'},{value:Date.parse('2026-11-24T12:00:00Z')/1000},cfg),'WO');
  assert.equal(Display.value({type:'value',valueFormat:'weather-day-1-short'},{value:null},cfg),'—');
  const caps=System.capabilities(cfg,null,new Date('2026-11-24T12:00:00Z'));
  assert.equal(caps.find(c=>c.id==='weather-day-2-short').value,'DO');
  assert(System.isClockSource('studio-system|weather-day-2-short'));
 });
 test(base+' template insertion retains existing objects and fails atomically at the screen limit',()=>{
  const source=W.sources({devices:[device()]})[0],editor={kind:'screens',item:{elements:[{type:'text',text:'Keep me'}]}};
  const index=W.insert(editor,source,'three-columns','relative');assert.equal(index,1);assert.equal(editor.item.elements[0].text,'Keep me');
  assert(editor.item.elements.some(e=>e.source==='studio-system|weather-day-2-relative'));
  editor.item.elements=Array.from({length:39},()=>({type:'text',text:'Keep'}));
  assert.throws(()=>W.insert(editor,source,'now'),/40/);assert.equal(editor.item.elements.length,39);
  assert.throws(()=>W.insert(editor,source,'five-columns'),/niet beschikbaar/);
 });
}
test('shared weather models and UI stay in sync while Desktop keeps its integration',()=>{
 for(const file of ['weather-templates.js','weather-templates-ui.js','system-values.js','display-model.js'])assert.equal(fs.readFileSync(path.join(__dirname,'../settings',file),'utf8'),fs.readFileSync(path.join(__dirname,'../../standalone-studio/vendor/studio/settings',file),'utf8'));
});
test('Homey sends canonical weather conditions and neutral missing values through native bindings',async()=>{
 const Bindings=require('../lib/StudioBindings'),sent=[];
 const panel={nativeId:'panel',page:2,getData:()=>({id:'p'}),homey:{app:{runtime:{native:{value:async(_panel,id,text)=>sent.push([id,text])}}}},error:assert.fail};
 const bindings=new Bindings(panel);
 const snapshot={native:{values:[{id:1,source:'weather|recap',raw:true,weather:true},{id:2,source:'weather|expected_today_image',raw:true,weather:true}],switches:[]}};
 bindings.values.set('weather|recap',{value:'Onbewolkt'});
 await bindings.renderNative(snapshot,false,()=>true,false);
 assert.deepEqual(sent,[[1,'zonnig'],[2,'unknown']]);
 bindings.values.set('weather|recap',{value:'halfbewolkt'});
 await bindings.renderNative(snapshot,false,()=>true,false);
 assert.deepEqual(sent.at(-1),[1,'halfbewolkt']);
});
test('Desktop native sender uses the same normalization when a weather binding is replayed',async()=>{
 const {Panels}=require('../../standalone-studio/src/panels.cjs'),sent=[];
 const panel=new Panels({data:{},firmware:{busy:false}});
 panel.native={value:async(...args)=>sent.push(args)};
 await panel.sendValue('p',{id:7,source:'weather|recap',raw:true,weather:true},'Zwaar bewolkt');
 assert.deepEqual(sent,[['p',7,'zwaarbewolkt']]);
});
test('Homey and Desktop send weather percentages without a space before the sign',async()=>{
 const Bindings=require('../lib/StudioBindings');
 const {Panels}=require('../../standalone-studio/src/panels.cjs');
 const source='weather|expected_today_precipitation';
 const capability={type:'number',value:30,units:'%'};
 const item={device:'weather',capability:'expected_today_precipitation',unit:'%',rounding:0};
 const bindings=new Bindings({});
 bindings.values.set(source,capability);
 assert.equal(bindings.formatItem(item),'30%');
 assert.equal(bindings.formatItem({...item,unit:'% RV'}),'30% RV');
 assert.equal(bindings.formatItem({...item,unit:'°C'}),'30 °C');
 assert.equal(bindings.formatItem({...item,hideUnit:true}),30);

 const sent=[];
 const panel=new Panels({data:{},firmware:{busy:false}});
 panel.native={value:async(...args)=>sent.push(args)};
 await panel.sendValue('p',{id:7,source,item},30,capability);
 assert.deepEqual(sent,[['p',7,'30%']]);
});
