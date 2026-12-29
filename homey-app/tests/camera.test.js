'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const camera=require('../lib/StudioCamera');
const source='gate|camera.snapshot';

test('Homey camera catalogue excludes artwork, credentials and other origins',()=>{
 const device={id:'gate',name:'Poort',images:[
  {type:'camera',id:'snapshot',imageObj:{url:'/api/image/123-456',token:'secret'}},
  {type:'camera',id:'external',imageObj:{url:'https://example.org/api/image/1'}},
  {type:'media',id:'album',imageObj:{url:'/api/image/123'}}]};
 assert.deepEqual(camera.choices(device),[{source,name:'Poort'}]);
});

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' camera requires compatible firmware and stores only an authenticated source binding',async()=>{
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const obj={type:'artwork',preference:'camera',source,x:0,y:0,width:100,boxHeight:240,pause:false,fit:'fit',fallback:'hide',radius:0};
  const page={id:'a',name:'Gate',screen:'s',enabled:true,modules:[null]};
  const state={version:1,screens:[{id:'s',name:'Camera',elements:[obj]}],modules:[],panels:[{id:'p',name:'Panel',count:1,pages:[page]}]};
  const info={firmware:'0.3.397',connectors:[{id:0,type:2},{id:1,type:1}]};
  await assert.rejects(compileDesign(state,'p',{info}),/398/);
  info.firmware='0.3.398';
  const design=await compileDesign(state,'p',{info});
  const binding=design.values.find(v=>v.mediaArt);
  assert.equal(binding.source,source);
  assert.ok(design.wire.includes(Buffer.from([1,0,1,binding.id,0,0,64,1,240,0,8,0,0,0])));
  assert.ok(!design.wire.includes(Buffer.from(source)));
  obj.source='http://invalid|camera.snapshot';
  await assert.rejects(compileDesign(state,'p',{info}),/bron|media/);
 });
}

test('visible cameras count acquisition time towards 500 ms and never overlap',async t=>{
 const fetchPath=require.resolve('../lib/StudioFetch'),path=require.resolve('../lib/StudioCamera');
 const original=require.cache[path];
 const starts=[];
 let finish;
 // Replace only the HTTP boundary and exercise the real scheduler with a controlled clock.
 t.mock.method(require.cache[fetchPath],'exports',async()=>{
  starts.push(Date.now());
  await new Promise(resolve=>{finish=resolve;});
  return {ok:true,arrayBuffer:async()=>Buffer.from('ffd8ffc00011080010001003012200021101031101ffd9','hex')};
 });
 delete require.cache[path];
 const subject=require(path);
 require.cache[path]=original;
 t.mock.timers.enable({apis:['Date','setTimeout'],now:10000});
 const device={id:'gate',images:[{id:'snapshot',type:'camera',imageObj:{url:'/api/image/123'}}]};
 const app={api:{devices:{getDevice:async()=>device}},homey:{api:{
  getLocalUrl:()=> 'https://homey.invalid',getOwnerApiToken:()=> 'test'}}};
 const observer=subject.observe(app,{token:'01020304',values:[{source,id:1,mediaArt:{slot:1,preference:'camera'}}]},
  {canUpload:()=>true,upload:async()=>{}});
 t.after(()=>observer.destroy());
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 t.mock.timers.tick(0);await flush();
 t.mock.timers.tick(350);finish();await flush();
 t.mock.timers.tick(149);await flush();assert.deepEqual(starts,[10000]);
 t.mock.timers.tick(1);await flush();assert.deepEqual(starts,[10000,10500]);
 t.mock.timers.tick(900);await flush();assert.equal(starts.length,2);
 finish();await flush();observer.destroy();t.mock.timers.tick(500);await flush();
 assert.equal(starts.length,2);
});
