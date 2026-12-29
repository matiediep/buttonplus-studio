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
