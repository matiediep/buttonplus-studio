'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const roots=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)roots.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const root of roots){
 test(root+' shows live art, preserves paused covers and ignores an earlier player',async()=>{
  const node={setAttribute(){},style:{},firstElementChild:{style:{}},dataset:{pause:'true'}};
  const source='one|speaker_playing';
  const binding={type:'artwork',source,preference:'auto'};
  const select=id=>{node.dataset.streamArt=JSON.stringify([id,'auto']);};
  select(source);
  const bytes=new Uint8ClampedArray(8);
  const context=vm.createContext({editor:{},catalog:{},DevicePages:{mediaDevices:()=>[]},window:{},setTimeout(){},clearTimeout(){},
   studioVisible:()=>true,studioT:x=>x,esc:String,atob,document:{
    addEventListener(){},querySelectorAll:()=>[node],createElement:()=>({
     getContext:()=>({createImageData:()=>({data:bytes}),putImageData(){}}),toDataURL:()=> 'data:image/png;base64,test'
    })}});
  vm.runInContext(fs.readFileSync(require.resolve(root+'/artwork-ui.js'),'utf8'),context);
  assert.equal(context.localArtworkName('Bluesound TV KAMER'),context.localArtworkName('TV Kamer'));
  assert.match(context.artworkPreview(binding),/Streammedia-afbeelding/);
  assert.doesNotMatch(context.artworkPreview({...binding,preference:'mqtt'}),/data-stream-art/);
  const frame={key:'abc',width:1,height:2,pixels:Buffer.from([248,0,0,31]).toString('base64')};
  context.api=async(method,path,request)=>{
   assert.equal(path,'/studio/live/artwork');
   assert.equal(request.source,source);
   return frame;
  };
  await context.refreshArtworkPreview();
  assert.deepEqual([...bytes],[0,0,255,255,255,0,0,255]);
  assert.match(node.style.backgroundImage,/data:image/);
  assert.equal(binding.pixels,undefined);
  vm.runInContext('liveArtwork.frames.values().next().value.next=0',context);
  context.api=async()=>({paused:true});
  await context.refreshArtworkPreview();
  assert.match(node.style.backgroundImage,/data:image/);
  select('two|speaker_playing');
  node.style.backgroundImage='';
  context.api=async()=>{select('three|speaker_playing');return frame;};
  await context.refreshArtworkPreview();
  assert.equal(node.style.backgroundImage,'');
 });
}
for(const root of roots.slice(0,2)){
 test(root+' never resolves an arbitrary media URL or MQTT binding',async()=>{
  const art=require(root+'/../lib/MediaArtwork');
  let calls=0;
  for(const source of ['http://example.org','unknown','mqtt|topic']){
   await art.preview({source,preference:'auto'},()=>calls++);
  }
  assert.equal(calls,0);
 });
}
