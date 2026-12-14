'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const radar=(body,status=403)=>{
  let requests=0;const module={exports:{}};
  const https={get(_url,_options,callback){requests++;const req=new EventEmitter();req.destroy=error=>{if(error)req.emit('error',error);req.emit('close');};process.nextTick(()=>{const res=new EventEmitter();res.statusCode=status;res.headers={};res.destroy=()=>{};callback(res);res.emit('data',Buffer.from(body));res.emit('end');req.emit('close');});return req;}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,base,'lib/RainRadar.js'),'utf8'),{require:id=>id==='node:https'?https:require(id.startsWith('.')?path.resolve(__dirname,base,'lib',id):id),module,URL,URLSearchParams,Buffer,AbortController,setTimeout,clearTimeout,console});
  return {service:new module.exports({now:()=>1000000}),requests:()=>requests};
 };
 const place={id:'knmi-test',provider:'knmi-wms',latitude:52.2892,longitude:6.1528,timeZone:'Europe/Amsterdam'};
 test(base+' recognizes the real KNMI 403 quota body and pauses requests across cities',async()=>{
  const {service,requests}=radar('{\n    "error": "Quota exceeded"\n}');
  await assert.rejects(service.refresh(place,true),e=>e.code==='KNMI_QUOTA_EXCEEDED'&&e.message==='KNMI anonymous request quota temporarily reached.');
  assert.equal(service.cooldown,1000000+15*60000);
  await assert.rejects(service.refresh({...place,id:'other-town'},true),/KNMI anonymous request quota/);
  await assert.rejects(service.refresh(place,true),/KNMI anonymous request quota/);
  assert.equal(requests(),1,'changing cities and retrying do not consume more shared quota');
 });
 test(base+' does not misclassify ordinary forbidden responses as quota exhaustion',async()=>{
  const {service}=radar('{"error":"Forbidden"}');await assert.rejects(service.refresh(place,true),e=>e.status===403&&e.code!=='KNMI_QUOTA_EXCEEDED');assert.equal(service.cooldown,0);
 });
 test(base+' also reports HTTP 429 as a KNMI quota failure',async()=>{
  const {service}=radar('',429);await assert.rejects(service.refresh(place,true),e=>e.code==='KNMI_QUOTA_EXCEEDED');assert(service.cooldown>1000000);
 });
}
