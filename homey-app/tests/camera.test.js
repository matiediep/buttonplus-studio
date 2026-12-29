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

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' camera layouts share slots across pages without separate source or placement quotas',async()=>{
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const mediaImages=Array.from({length:7},(_,i)=>({source:'gate'+i+'|camera.snapshot',preference:'camera',
   x:i*40,y:0,width:40,height:30,button:0,pause:false,fit:'fit',fallback:'hide',radius:0}));
  const pages=Array.from({length:6},(_,i)=>({id:'a'+i,name:'Gate '+i,enabled:true,screen:null,modules:[null],mediaImages}));
  const state={version:1,screens:[],modules:[],panels:[{id:'p',name:'Panel',count:1,pages}]};
  const info={firmware:'0.3.402',connectors:[{id:0,type:2},{id:1,type:1}]};
  const compile=()=>compileDesign(state,'p',{info});
  const rows=(await compile()).values.filter(v=>v.mediaArt);
  assert.deepEqual(rows.map(r=>r.mediaArt.slot),[1,2,3,4,5,6,7]);
  assert.ok(rows.every(r=>r.mediaArt.boxes.length===6));
  info.firmware='0.3.401';
  await assert.rejects(compile(),/0\.3\.402/);
  pages.splice(1);
  await assert.rejects(compile(),/0\.3\.402/);
  pages[0].mediaImages=Array(33).fill(mediaImages[0]);
  await assert.rejects(compile(),/0\.3\.402/);
  info.firmware='0.3.402';
  assert.equal((await compile()).values.find(v=>v.mediaArt).mediaArt.boxes.length,33);
 });
}

test('editor only returns changed JPEG bytes from a registered Homey image',async t=>{
 const fetchPath=require.resolve('../lib/StudioFetch'),path=require.resolve('../lib/StudioCamera');
 const original=require.cache[path];
 const bytes=Buffer.from('ffd8ffc00011080010001003012200021101031101ffd9','hex');
 t.mock.method(require.cache[fetchPath],'exports',async()=>({ok:true,arrayBuffer:async()=>bytes}));
 delete require.cache[path];
 const subject=require(path);
 require.cache[path]=original;
 let calls=0;
 const device={id:'gate',images:[{id:'snapshot',type:'camera',imageObj:{url:'/api/image/123'}}]};
 const app={api:{devices:{getDevice:async()=>{calls++;return device;}}},homey:{api:{
  getLocalUrl:()=> 'https://homey.invalid',getOwnerApiToken:()=> 'test'}}};
 assert.deepEqual(await subject.preview(app,{source:'https://invalid|camera.snapshot'}),{});
 assert.equal(calls,0);
 const frame=await subject.preview(app,{source});
 assert.equal(frame.jpeg,bytes.toString('base64'));
 assert.deepEqual(await subject.preview(app,{source,key:frame.key}),{key:frame.key});
 device.available=false;
 assert.deepEqual(await subject.preview(app,{source}),{});
});
