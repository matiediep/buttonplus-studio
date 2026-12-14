'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mqtt=require('mqtt'),startBroker=require('./helpers/mqtt-server');
const {setTimeout:delay}=require('node:timers/promises');
// Eight red pixels per side, PNG at half opacity and an opaque JPEG.
const samples=['iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFklEQVR42mP8z8DQwIAHMDEQAMNDAQCRUAGP0PPiPgAAAABJRU5ErkJggg==','/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCLAGVxf//Z'];
// Exercise each edition's normal live-value activation up to its authenticated transport.
async function activate(root,service,entry,frames){
 const native={token:'01020304',values:[entry],switches:[],ntpClock:false};
 const http={async send(id,route,frame){
  assert.equal(route,'core/media/frame');
  frames.push(frame);
 }};
 if(root==='..'){
  const Bindings=require('../lib/StudioBindings');
  const settings={get:key=>key==='studioApplied'?{panel:{active:true,native}}:undefined};
  const runtime={mqtt:service,panelHttp:()=>http};
  const panel={nativeId:'a63fe4',nativeDesignReady:true,getData:()=>({id:'panel'}),page:1,buttonValues:new Map(),
   homey:{settings,app:{runtime,studio:{canUpload:()=>true}}}};
  const bindings=new Bindings(panel);
  await bindings.start(true);
  return ()=>bindings.stop();
 }
 const Live=require('../../standalone-studio/src/features/live-values/DesktopLiveValues.cjs');
 const runtime={data:{nativeApplied:{panel:native}},mqtt:service};
 const live=new Live(runtime,{data:{panels:{}},live:new Map(),httpPanels:http});
 await live.restoreInitialValues('panel',native,{changed:new Set()},()=>true);
 return ()=>live.releaseBindings('panel');
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' sends mixed image formats on a single topic without scalar caching',{timeout:15000},async t=>{
  const art=require(root+'/lib/MediaArtwork'),Model=require(root+'/settings/mqtt-model');
  const StudioMqtt=require(root+'/lib/StudioMqtt');
  let shutdown;
  const {port}=await startBroker({after:fn=>{shutdown=fn;}});
  const peer=await mqtt.connectAsync('mqtt://127.0.0.1:'+port);
  const service=new StudioMqtt(()=>{},assert.fail);
  service.configure([{brokerid:'demo',enabled:true,url:'mqtt://127.0.0.1',port}]);
  const topic='weather/image',source=Model.encode({broker:'demo',topic,type:'text',format:'plain',path:''});
  const entry={id:1,source,mediaArt:{slot:1,preference:'mqtt',boxes:[[320,240,'fit'],[160,80,'fit']]}};
  const frames=[];
  await peer.publishAsync(topic,Buffer.from(samples[0],'base64'),{retain:true});
  let stop;
  t.after(async()=>{await stop?.();await peer.endAsync();await service.close();await shutdown();});
  stop=await activate(root,service,entry,frames);
  let count=0;
  for(const [index,sample] of samples.entries()){
   for(const payload of [Buffer.from(sample,'base64'),sample,'data:image/'+(index?'jpeg':'png')+';base64,'+sample]){
    if(count)await peer.publishAsync(topic,payload);
    count++;
    for(let i=0;i<200&&frames.length<count;i++)await delay(15);
    assert.equal(frames.length,count);
    assert.equal(frames.at(-1).length,21+8*8*3);
    assert.deepEqual([...frames.at(-1).subarray(21,24)],[248,0,index?255:128]);
   }
  }
  const damaged=Buffer.from(samples[0],'base64');
  damaged[42]^=1;
  for(const invalid of [damaged,'bad',samples[0].slice(0,-4),Buffer.alloc(699101),'data:image/jpeg;base64,'+samples[0]])
   assert.equal(art.imagePayload(Buffer.from(invalid)),undefined);
  assert.equal(service.received.size,0);
  await stop();
  await peer.publishAsync(topic,damaged);
  stop=await activate(root,service,entry,frames);
  for(let i=0;i<200&&frames.length===count;i++)await delay(15);
  assert.equal(frames.length,count+1);
  assert.equal(frames.at(-1)[23],128);
  await stop();
  assert.equal(service.subscriptions.size,0);
 });
}
