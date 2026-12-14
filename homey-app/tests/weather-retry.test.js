'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const harness=api=>{
  let now=0,next=0;const timers=new Map(),listeners={};const dialog={open:true,innerHTML:'',focus(){}};
  const context=vm.createContext({catalog:{devices:[]},configuration:{dateTime:{}},WeatherTemplates:{sources:()=>[],providers:[{id:'open-meteo',name:'Open-Meteo',online:true}]},studioT:v=>v,studioError:v=>v,esc:String,document:{addEventListener:(name,fn)=>{(listeners[name]??=[]).push(fn)}},$:q=>q.includes('data-weather-source')?null:dialog,api,
   setTimeout:(fn,ms)=>{const id=++next;timers.set(id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});
  vm.runInContext(fs.readFileSync(path.join(__dirname,base,'settings/weather-templates-ui.js'),'utf8'),context);
  const run=code=>vm.runInContext(code,context);
  async function advance(ms){now+=ms;for(const [id,t]of [...timers])if(t.at<=now){timers.delete(id);t.fn();}await turn();}
  return {run,dialog,listeners,advance,timers,time:()=>now};
 };
 test(base+' weather retries after 1s and 5s, then enables every result and accepts a different place',async()=>{
  let h,calls=[];h=harness(async(_method,_route,body)=>{calls.push({at:h.time(),name:body.location.name});throw Error("Error invoking remote method 'studio:request': Error: timeout");});
  h.run("weatherTemplateProvider='open-meteo';weatherPlaceResults=[{name:'First'},{name:'Other'}]");
  const click=index=>h.listeners.click[0]({target:{closest:()=>({dataset:{weatherPlace:String(index)}})}});
  const first=click(0);await turn();assert.equal(calls.length,1);
  await h.advance(999);assert.equal(calls.length,1);await h.advance(1);assert.equal(calls.length,2);
  await h.advance(4999);assert.equal(calls.length,2);await h.advance(1);await first;
  assert.deepEqual(calls.map(c=>c.at),[0,1000,6000]);assert.equal(h.run('weatherPlaceBusy'),false);
  assert.equal(h.run('weatherPlaceResults.length'),2);assert(!h.dialog.innerHTML.includes(' disabled'),'all place and search controls are enabled');assert(!h.dialog.innerHTML.includes('studio:request'));assert(h.dialog.innerHTML.includes('Probeer opnieuw'));
  const second=click(1);await turn();assert.equal(calls.at(-1).name,'Other');
  await h.advance(1000);await h.advance(5000);await second;assert.equal(h.run('weatherPlaceBusy'),false);assert.equal(h.timers.size,0);
 });
 test(base+' KNMI quota explains the limit without retries and leaves source selection enabled',async()=>{
  let calls=0;const h=harness(async()=>{calls++;throw Error("Error invoking remote method 'studio:request': Error: KNMI anonymous request quota temporarily reached.");});
  h.run("weatherTemplateProvider='open-meteo';weatherPlaceResults=[{name:'First'},{name:'Other'}]");
  await h.listeners.click[0]({target:{closest:()=>({dataset:{weatherPlace:'0'}})}});
  assert.equal(calls,1);assert.equal(h.run('weatherPlaceBusy'),false);assert.equal(h.timers.size,0);
  assert(h.dialog.innerHTML.includes('KNMI: gedeeld toegangsquotum bereikt.'));assert(!h.dialog.innerHTML.includes(' disabled'));
 });
 test(base+' a hung weather request has a deadline and still releases the picker',async()=>{
  let calls=0;const h=harness(()=>{calls++;return new Promise(()=>{});});
  h.run("weatherTemplateProvider='open-meteo';weatherPlaceResults=[{name:'First'}]");
  const job=h.listeners.click[0]({target:{closest:()=>({dataset:{weatherPlace:'0'}})}});await turn();
  await h.advance(12000);await h.advance(1000);await h.advance(12000);await h.advance(5000);await h.advance(12000);await job;
  assert.equal(calls,3);assert.equal(h.run('weatherPlaceBusy'),false);assert.equal(h.timers.size,0);
 });
 test(base+' switching source stops retries and ignores the old result',async()=>{
  let calls=0;const h=harness(async()=>{calls++;throw Error('offline');});
  h.run("weatherPlaceResults=[{name:'First'}]");const job=h.listeners.click[0]({target:{closest:()=>({dataset:{weatherPlace:'0'}})}});await turn();
  h.listeners.change[0]({target:{matches:s=>s==='[data-weather-provider]',value:''}});await h.advance(1000);await job;
  assert.equal(calls,1);assert.equal(h.run('weatherPlaceBusy'),false);assert.equal(h.run('weatherPlaceError'),'');
 });
 test(base+' explicit weather retries bypass failed background cache backoff',async()=>{
  const O=require(path.join(__dirname,base,'lib/OpenMeteo'));let calls=0;
  const service=new O({request:async()=>{calls++;throw Error('timeout');}});
  const place={name:'Test',latitude:1,longitude:2};for(let i=0;i<3;i++)await assert.rejects(service.select(place),/timeout/);
  assert.equal(calls,3);assert.equal(service.list().length,0);
 });
}
