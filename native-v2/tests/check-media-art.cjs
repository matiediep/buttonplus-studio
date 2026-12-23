'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
// Validate each compiler and its transient transfer against the same source layout.
async function check(root){
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const art=require(root+'/lib/MediaArtwork');
 const source='musc-123456abcdef|speaker_playing';
 const image={source,x:0,y:0,width:117,height:117,radius:8,button:0,fit:'fit',preference:'auto',pause:true,fallback:'hide'};
 const pg={id:'home',name:'Home',enabled:true,screen:null,modules:[],mediaImages:[image,{...image,button:1,width:62,height:62}]};
 const input={version:1,screens:[],modules:[],panels:[{id:'a',name:'Panel',count:1,pages:[pg]}]};
 const info={firmware:'0.3.349',connectors:[{id:0,type:2},{id:1,type:1}]};
 await assert.rejects(compileDesign(input,'a',{info}),/351/);
 info.firmware='0.3.351';
 const design=await compileDesign(input,'a',{info});
 const rows=design.values.filter(e=>e.mediaArt);
 assert.equal(rows.length,1);
 assert.equal(rows[0].mediaArt.boxes.length,2);
 assert(!design.wire.includes(Buffer.from(source)));
 const frames=[];
 await art.transmit('01020304',rows[0],async frame=>frames.push(frame),new AbortController().signal,123,117,78,Buffer.alloc(117*78*2));
 assert.equal(frames.length,5);
 assert.equal(frames[1].readUIntLE(18,3),4075);
 assert.equal(frames[0].readUInt32BE(),0x01020304);
 image.pixels='invalid';await assert.rejects(compileDesign(input,'a',{info}),/media-afbeelding/);
 delete image.pixels;
 const model=require(root+'/settings/mqtt-model');
 const binding=topic=>model.encode({broker:'demo',topic,type:'text',format:'plain',path:''});
 for(const item of pg.mediaImages)Object.assign(item,{source:binding('weather/image'),preference:'mqtt',pause:false});
 await assert.rejects(compileDesign(input,'a',{info}),/355/);
 info.firmware='0.3.355';
 const result=await compileDesign(input,'a',{info});
 assert.equal(result.values.length,1);
 assert.equal(result.values[0].mediaArt.boxes.length,2);
 assert(result.wire.includes(Buffer.from([1,0,1,result.values[0].id,0,0,117,0,117,0,4,8,0,0])));
 image.source=binding('weather/#');
 await assert.rejects(compileDesign(input,'a',{info}),/media-afbeelding/);
 return [design.wire,result.wire];
}
// Keep host binaries outside the checkout.
async function run(){
 const cwd=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'art-'));
 try{
  const bin=path.join(dir,'check');
  for(const test of ['media-art','favorite-cache']){
   execFileSync('cc',['-std=c11','-Wall','-Werror','-Itests/host','-Imain','tests/'+test+'.c','-o',bin],{cwd});
   execFileSync(bin,[],{stdio:'inherit'});
  }
  assert.deepEqual(await check('../../homey-app'),await check('../../standalone-studio/vendor/studio'));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
