'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const mqtt=require('mqtt');
const startMqttServer=require('./helpers/mqtt-server');
const Runtime=require('../lib/StudioRuntime');

test('Homey drops its former panel broker and sends native traffic only via HTTP',async()=>{
 const stored=[{brokerid:'homey',protected:true,enabled:true}];
 const data=new Map([['brokerConfigurationItems',stored]]);
 const runtime=new Runtime({homey:{settings:{get:key=>data.get(key),set:(key,value)=>data.set(key,value)}}});
 runtime.configureMqtt();
 assert.deepEqual(data.get('brokerConfigurationItems'),[]);
 assert.equal(runtime.mqtt,undefined);
 assert.throws(()=>runtime.publishPanel('buttonplus/a63fe4/core/page/get',Buffer.of(0)),/beveiligde paneelverbinding/);
 const calls=[];
 runtime.panelConnection.httpPanels={selected:id=>id==='a63fe4',send:(...args)=>calls.push(args)};
 await runtime.publishPanel('buttonplus/a63fe4/core/page/get',Buffer.of(0));
 assert.deepEqual(calls,[['a63fe4','core/page/get',Buffer.of(0)]]);
});

test('Studio transport uses the registered native identity for repair and Wi-Fi',async()=>{
 const api=require('../api');
 const calls=[];
 const panel={nativeId:'a63fe4',ip:'192.0.2.20',startupSyncPending:true,switchSyncState:Buffer.of(1),
  repair:async(...args)=>{calls.push(['repair',...args]);return {available:true};},
  updateDiscoveryAddress:async address=>calls.push(['address',address])};
 const homey={settings:new Map()};
 const app={homey,studio:{busy:false,uploading:new Set(),device:id=>{
  assert.equal(id,'panel-record');
  return panel;
 }}};
 homey.app=app;
 const runtime=app.runtime=new Runtime(app);
 runtime.panelConnection.httpPanels={
  selected:id=>id===panel.nativeId,
  status:id=>({selected:id===panel.nativeId,connected:true}),
  startWifi:async(id,options,update)=>{
   calls.push([options.diagnostics?'diagnostics':'wifi',id,options.scan]);
   if(!options.scan)await update('192.0.2.21');
   return {ok:true};
  },
 };
 const transport=(action,body={})=>api.studioPanelTransport({homey,body:{id:'panel-record',action,...body}});
 assert.deepEqual(await transport('status'),{selected:true,connected:true,switchSyncPending:true,switchSyncKnown:true});
 assert.deepEqual(await transport('pair',{code:'ABCDE'}),{available:true});
 app.studio.uploading.add('other');
 await assert.rejects(transport('wifi-change'),/paneelbewerking/);
 app.studio.uploading.clear();
 await transport('wifi-scan');
 await transport('wifi-diagnostics');
 await transport('wifi-change',{ssid:'Test network'});
 assert.deepEqual(calls,[
  ['repair',panel.ip,'ABCDE'],['wifi',panel.nativeId,true],['diagnostics',panel.nativeId,true],['wifi',panel.nativeId,false],['address','192.0.2.21'],
 ]);
 runtime.panelConnection.httpPanels.selected=()=>false;
 await assert.rejects(transport('wifi-change'),/Gebruik Repareren/);
 assert.equal(calls.length,5);
});

test('a fresh Homey process leaves MQTT modules unloaded for unused and inactive brokers', () => {
 const lib=path.resolve(__dirname,'../lib');
 execFileSync(process.execPath,['-e',`
  const assert=require('node:assert/strict');
  const Runtime=require(${JSON.stringify(lib+'/StudioRuntime.js')});
  const model=require(${JSON.stringify(path.resolve(__dirname,'../settings/mqtt-model.js'))});
  const brokers=[
   {brokerid:'idle',url:'mqtt://127.0.0.1',port:1883,enabled:true},
   {brokerid:'off',url:'mqtt://127.0.0.1',port:1883,enabled:false},
  ];
  const runtime=new Runtime({homey:{settings:{get:()=>brokers}}});
  runtime.configureMqtt();
  assert.equal(runtime.mqtt,undefined);
  const source=model.encode({broker:'off',topic:'sensor/value',type:'number',format:'plain',path:''});
  const subscribed=runtime.externalMqtt().subscribeSource(source,()=>{},{allowInactive:true});
  assert.equal(runtime.mqtt.clients.size,0);
  assert.equal(require.cache[require.resolve('mqtt')],undefined);
  assert.equal(require.cache[require.resolve('mqtt-packet')],undefined);
  subscribed.destroy();
 `],{cwd:path.resolve(__dirname,'..'),stdio:'pipe'});
});

test('an external broker disconnects only after the final subscription is gone',async t=>{
 const {port}=await startMqttServer(t);
 const service=new (require('../lib/StudioMqtt'))(()=>{},assert.fail);
 t.after(()=>service.close());
 service.configure([{brokerid:'external',url:'mqtt://127.0.0.1',port,enabled:true}]);
 const model=require('../settings/mqtt-model');
 const source=model.encode({broker:'external',topic:'sensor/value',type:'number',format:'plain',path:''});
 const first=service.subscribeSource(source,()=>{});
 const second=service.subscribeSource(source,()=>{});
 const client=service.clients.get('external');
 await once(client,'connect');
 first.destroy();
 assert.equal(service.clients.get('external'),client);
 const ended=once(client,'end');
 second.destroy();
 await ended;
 assert.equal(service.clients.has('external'),false);
 assert.equal(service.received.has('external'),false);
});

test('an emulator MQTT action opens its broker on demand and a source reads a retained value',async t=>{
 const {port}=await startMqttServer(t);
 const brokers=[{brokerid:'external',url:'mqtt://127.0.0.1',port,enabled:true}];
 const app={homey:{settings:{get:()=>brokers}},error:error=>assert.fail(error)};
 const runtime=app.runtime=new Runtime(app);
 runtime.configureMqtt();
 assert.equal(runtime.mqtt,undefined);
 const client=mqtt.connect('mqtt://127.0.0.1:'+port,{reconnectPeriod:0});
 t.after(async()=>{await client.endAsync(true);await runtime.mqtt?.close();});
 await once(client,'connect');
 await client.subscribeAsync('actuator/set');
 const arrival=once(client,'message');
 const model=require('../settings/mqtt-model');
 const Studio=require('../lib/Studio');
 const emulator=new Studio(app);
 const action=model.encode({broker:'external',topic:'actuator/set',payload:'on',event:'click'});
 assert.deepEqual(await emulator.testButtonAction(action),{mqttSent:true});
 assert.equal((await arrival)[1].toString(),'on');
 assert.equal(runtime.mqtt.clients.size,1);

 await client.publishAsync('sensor/value','85',{retain:true,qos:1});
 const encoded=model.encode({broker:'external',topic:'sensor/value',type:'number',format:'plain',path:''});
 assert.equal((await emulator.previewMqtt(encoded)).value,85);
 brokers[0].enabled=false;
 runtime.configureMqtt();
 assert.equal(runtime.mqtt.clients.size,0);
});

for(const base of ['../lib','../../standalone-studio/vendor/studio/lib']){
 test(base+' reads narrow and wide button states and rejects inconsistent snapshots',async()=>{
  const Client=require(base+'/native/PanelClient');
  let response;
  const client=new Client({publishBinary:async(topic,payload)=>{
   assert.equal(topic,'buttonplus/a63fe4/core/button/states/get');
   assert.deepEqual(payload,Buffer.of(0));
   client.receive('buttonplus/a63fe4/core/button/states',response,false);
  }});
  response=Buffer.of(1,2,1,3,2,2,4,0);
  assert.deepEqual(await client.readButtonStates('a63fe4'),new Map([[1,{mask:3,on:2}],[2,{mask:4,on:0}]]));
  response=Buffer.of(2,1,1,1,2,0,2);
  assert.deepEqual((await client.readButtonStates('a63fe4')).get(1),{mask:513,on:512});
  for(response of [Buffer.of(1,0),Buffer.of(1,1,1,1),Buffer.of(1,1,2,1,1),
    Buffer.of(1,1,1,1,2),Buffer.of(2,1,1,0,4,0,0),Buffer.of(3,1)]){
   await assert.rejects(client.readButtonStates('a63fe4'),/Invalid panel button state/);
  }
 });
}
