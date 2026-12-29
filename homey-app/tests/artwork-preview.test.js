'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const roots=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)roots.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const root of roots){
 test(root+' uses canvas handles for stream artwork in both editors and retains MQTT controls',()=>{
  const context=vm.createContext({
   DevicePages:require(root+'/device-pages'),DisplayModel:require(root+'/display-model'),
   MqttModel:require(root+'/mqtt-model'),catalog:{devices:[]},configuration:{brokers:[]},
   studioT:key=>key,esc:String,editor:{inlineScreen:true},document:{addEventListener(){}},
   screenEditorSections:(_id,sections)=>sections[0][2],screenPropertyTabs:(_object,groups)=>groups.flat(Infinity).join('')
  });
  vm.runInContext(fs.readFileSync(require.resolve(root+'/artwork-ui.js'),'utf8'),context);
  for(const button of [true,false]){
   const item={type:'artwork',source:'one|speaker_playing',preference:'auto',fit:'fit',
    x:10,y:15,width:25,height:40,boxHeight:80,radius:2,pause:true,fallback:'hide'};
   for(const preference of ['auto','cover','station']){
    const fields=context.artworkFields({...item,preference},button);
    assert.doesNotMatch(fields,/data-art="(x|y|width|height)"|Positie/);
    assert.match(fields,/data-art-square/);
    for(const key of ['source','preference','fit','pause','fallback','radius'])
     assert.ok(fields.includes('data-art="'+key+'"'));
   }
   const mqtt=context.artworkFields({...item,preference:'mqtt',source:context.artworkSource('test','camera')},button);
   assert.match(mqtt,/Breedte/);
  }
 });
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

for(const root of roots){
 test(root+' shares a transient camera JPEG across visible placements and stops when hidden',async()=>{
  const source='gate|camera.snapshot',preference='camera',binding={source,preference,fit:'fill'};
  const nodes=[1,2].map(()=>({setAttribute(){},style:{},firstElementChild:{style:{}},
   dataset:{streamArt:JSON.stringify([source,preference])}}));
  let calls=0,visible=true;
  const context=vm.createContext({editor:{},catalog:{devices:[]},window:{desktopStudio:{}},
   setTimeout(){},clearTimeout(){},studioVisible:()=>visible,studioT:x=>x,esc:String,
   document:{addEventListener(){},querySelectorAll:()=>nodes},
   api:async(method,path,request)=>{
    calls++;
    assert.equal(request.source,source);
    assert.equal(request.preference,preference);
    return request.key?{key:'a'}:{key:'a',jpeg:'/9j/2Q=='};
   }});
  vm.runInContext(fs.readFileSync(require.resolve(root+'/artwork-ui.js'),'utf8'),context);
  assert.match(context.artworkPreview(binding),/data-stream-art=.*cover/);
  await context.refreshArtworkPreview();
  assert.equal(calls,1);
  for(const node of nodes)assert.match(node.style.backgroundImage,/data:image\/jpeg/);
  assert.doesNotMatch(context.artworkPreview(binding),/base64/);
  assert.equal(context.cameraThumbnail('https://invalid'),undefined);
  vm.runInContext('liveArtwork.frames.values().next().value.next=0',context);
  visible=false;
  await context.refreshArtworkPreview();
  assert.equal(calls,1);
  visible=true;
  await context.refreshArtworkPreview();
  assert.equal(calls,2);
  assert.match(nodes[0].style.backgroundImage,/data:image\/jpeg/);
  context.editor=null;
  await context.refreshArtworkPreview();
  assert.equal(vm.runInContext('liveArtwork.frames.size',context),0);
  context.view='config';
  context.panelDesign={slot:-1};
  assert.match(context.artworkPreview(binding),/data-camera-preview/);
  await context.refreshArtworkPreview();
  assert.equal(calls,3);
  context.view='panels';
  assert.doesNotMatch(context.artworkPreview(binding),/data-camera-preview/);
 });
}
