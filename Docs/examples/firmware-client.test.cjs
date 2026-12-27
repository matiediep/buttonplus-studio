'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const path=require('node:path');
const {FirmwareClient,buildDemoDesign,u32}=require('./firmware-client.cjs');
const {encodeMain,encodeButtons}=require('../../homey-app/lib/native/encode-views');
class Broker extends EventEmitter{
 constructor(){super();this.sent=[];}
 subscribe(topic,options,callback){callback(null,[{topic,qos:1}]);}
 publish(topic,bytes,options,callback){this.sent.push({topic,bytes,options});callback();}
}
test('demo layouts match the existing Studio wire encoders',()=>{
 const design=buildDemoDesign(),records=new Map();let offset=1;
 while(offset<design.length){const length=design.readUInt32LE(offset+3);records.set(design[offset],design.subarray(offset+7,offset+7+length));offset+=7+length;}
 assert.equal(offset,design.length);
 assert.deepEqual(records.get(2),encodeMain(1,{background:'#000000',objects:[{id:1,type:'text',valueId:1,text:'Hello from your app',x:0,y:0,width:320,height:240,size:32,color:'#ffffff'}]},1));
 assert.deepEqual(records.get(3),encodeButtons(1,{3:{type:1,size:24,color:'#ffffff',text:'Press'}}));
 assert.equal(records.get(1).length,65);
});
test('commands are serialized, non-retained and ignore stale retained replies',async()=>{
 const mqtt=new Broker(),client=new FirmwareClient(mqtt,'a1b2c3');await client.subscribe();
 const first=client.request('core/page/get',Buffer.of(0),'core/page/state',b=>b.length===2);
 const second=client.request('core/hardware/get',Buffer.of(0),'core/hardware/state',b=>b.length===6);
 await new Promise(setImmediate);assert.equal(mqtt.sent.length,1);
 mqtt.emit('message',client.base+'core/page/state',Buffer.of(1,1),{retain:true});
 await new Promise(setImmediate);assert.equal(mqtt.sent.length,1);
 mqtt.emit('message',client.base+'core/page/state',Buffer.of(1,1),{retain:false});await first;
 await new Promise(setImmediate);assert.equal(mqtt.sent.length,2);
 mqtt.emit('message',client.base+'core/hardware/state',Buffer.alloc(6),{retain:false});await second;
 assert(mqtt.sent.every(m=>m.options.qos===1&&m.options.retain===false));client.dispose();
});
test('HTTP deployment verifies status after a lost commit response and closes its lease',async()=>{
 const mqtt=new Broker(),client=new FirmwareClient(mqtt,'a1b2c3');const operations=[];
 mqtt.publish=(topic,bytes,options,callback)=>{operations.push(bytes[0]);callback();queueMicrotask(()=>mqtt.emit('message',client.base+'firmware/reply',Buffer.concat([bytes,Buffer.of(0)]),{retain:false}));};
 const saved=global.fetch;const design=buildDemoDesign();let active=Buffer.alloc(8),staged;
 global.fetch=async(url,options)=>{
  assert.equal(options.headers['X-ButtonPlus-ID'],'a1b2c3');
  if(url.endsWith('/stage')){staged=options.body;assert.deepEqual(staged.subarray(4),design);}
  if(url.endsWith('/commit')){assert.deepEqual(options.body,staged.subarray(0,4));active=Buffer.concat([options.body,u32(design.length)]);throw Error('Lost HTTP response');}
  return {ok:true,arrayBuffer:async()=>active};
 };
 try{const result=await client.deploy('192.168.1.50',design);assert.equal(result.bytes,design.length);assert.deepEqual(operations,[5,6]);}finally{global.fetch=saved;client.dispose();}
});
test('developer reference covers every panel command and its HTTP and WebSocket routes',()=>{
 const root=path.resolve(__dirname,'../..');
 const source=fs.readFileSync(path.join(root,'native-v2/main/mqtt_probe.c'),'utf8');
 const suffixes=[...source.match(/paths\[TOPIC_COUNT\] = \{([\s\S]*?)\n    \};/)[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 const documented=JSON.parse(fs.readFileSync(path.join(root,'Docs/firmware-api-topics.json')));
 const dedicated=['panel_http_design.c','panel_http_probe.c','panel_http_incidents.c','panel_pin.c']
  .flatMap(file=>[...fs.readFileSync(path.join(root,'native-v2/main',file),'utf8')
   .matchAll(/strcmp\((?:path|route), "([^"]+)"\)/g)].map(match=>match[1]));
 const controls=fs.readFileSync(path.join(root,'native-v2/main/panel_control.h'),'utf8');
 dedicated.push(controls.match(/#define PANEL_RESTART_COMMAND "([^"]+)"/)[1]);
 assert.deepEqual(documented.sort(),[...suffixes.slice(0,suffixes.indexOf('probe/config/result')),...dedicated].sort());
 const html=fs.readFileSync(path.join(root,'Docs/Firmware-Developer-Reference.html'),'utf8');
 for(const suffix of documented)assert(html.includes(suffix),'Missing '+suffix);
 const pairing=fs.readFileSync(path.join(root,'native-v2/main/mqtt_pair.c'),'utf8');
 for(const [,route] of pairing.matchAll(/\.uri="([^"]+)"/g))assert(html.includes(route),'Missing '+route);
 const http=fs.readFileSync(path.join(root,'native-v2/main/panel_http.c'),'utf8');
 const commandBase=http.match(/#define COMMAND_BASE "([^"]+)"/)[1];
 for(const [,suffix] of http.matchAll(/\.uri=COMMAND_BASE "([^"]+)"/g))
  assert(html.includes(commandBase+suffix),'Missing '+commandBase+suffix);
 const actions=fs.readFileSync(path.join(root,'native-v2/main/panel_actions.c'),'utf8');
 const actionBase=actions.match(/"(\/buttonplus\/[^"]+\/)%s"/)[1];
 assert(html.includes(actionBase+'&lt;panel-id&gt;'),'Missing '+actionBase);
 for(const file of ['documentation.js','documentation.css','developer-documentation.js'])assert.equal(fs.readFileSync(path.join(root,'homey-app/settings',file),'utf8'),fs.readFileSync(path.join(root,'standalone-studio/vendor/studio/settings',file),'utf8'));
});
test('documentation switches between English developer content and all user-guide languages',()=>{
 const vm=require('node:vm');const root=path.resolve(__dirname,'../..');
 const reference=fs.readFileSync(path.join(root,'Docs/Firmware-Developer-Reference.html'),'utf8');
 for(const language of ['nl','en','fr']){
  const context={studioLanguage:language,window:{desktopStudio:{}}};
  vm.createContext(context);
  for(const file of ['developer-documentation.js','documentation.js'])vm.runInContext(fs.readFileSync(path.join(root,'homey-app/settings',file),'utf8'),context);
  assert(context.StudioDocumentation.view().includes(`class="studio-guide" lang="${language}"`));
  const developer=context.StudioDocumentation.view('developer');
  assert(developer.includes('class="studio-guide developer-guide" lang="en"'));
  assert.equal((developer.match(/class="guide-section"/g)||[]).length,(reference.match(/class="guide-section"/g)||[]).length);
  assert(context.StudioDocumentation.view('user').includes(`class="studio-guide" lang="${language}"`));
 }
});
