'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('ws');
const {PanelWss,frame,parse,pairingIdentity} = require('../lib/native/PanelWss');

test('panel WSS authenticates the paired endpoint and exchanges only binary protocol frames', async t=>{
  const id='123abc', token='ab'.repeat(32);
  let data, provisioned, peer;
  const traffic=[];
  const server=new PanelWss({
    load:()=>data,save:value=>{data=value;},receive:(...args)=>traffic.push(args),
    port:0,host:'127.0.0.1',
  });
  t.after(()=>server.close());

  await server.register({id,address:'127.0.0.1',token,provision:async config=>{
    provisioned=config;
    assert.equal(provisioned.host,'127.0.0.1');
    assert.match(provisioned.cert,/BEGIN CERTIFICATE/);
    assert.deepEqual(Object.keys(provisioned).sort(),['cert','host','port']);
    const url='wss://127.0.0.1:'+provisioned.port+'/buttonplus/v1/'+id;
    const options={ca:provisioned.cert,servername:'buttonplus-studio.local'};
    const rejected=new WebSocket(url,{...options,headers:{authorization:'Bearer '+'0'.repeat(64)}});
    await once(rejected,'error');
    const untrusted=new WebSocket(url,{servername:'buttonplus-studio.local',headers:{authorization:'Bearer '+token}});
    await once(untrusted,'error');
    peer=new WebSocket(url,{...options,headers:{authorization:'Bearer '+token}});
    await once(peer,'open');
  }});

  const command=once(peer,'message');
  await server.send(id,'core/values/set',Buffer.from([1,1,50]));
  assert.deepEqual(parse((await command)[0]),{path:'core/values/set',payload:Buffer.from([1,1,50])});
  const info=once(peer,'message');
  await server.send(id,'probe/info/get','{"requestId":"test"}');
  assert.deepEqual(parse((await info)[0]),{path:'probe/info/get',payload:Buffer.from('{"requestId":"test"}')});
  const bulk = [Buffer.alloc(4105,11), Buffer.alloc(4105,12), Buffer.alloc(4105,13)];
  const received = [];
  const batch = new Promise(resolve=>{
    const onMessage = data=>{
      received.push(parse(data));
      if (received.length===bulk.length) {
        peer.off('message',onMessage);
        resolve();
      }
    };
    peer.on('message',onMessage);
  });
  await server.sendFrames(id,'firmware/request',bulk);
  await batch;
  assert.deepEqual(received,bulk.map(payload=>({path:'firmware/request',payload})));
  peer.send(frame('core/values/ack',Buffer.from([1,0])));
  peer.send(frame('core/button/input',Buffer.from([1,1,2,0,0,0,0,1,0,0,0])));
  peer.send('invalid', {binary:false});
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(server.status(id),{selected:true,connected:true,valueWrites:1,valueAcknowledgements:1,buttonInputs:1,buttonClicks:1});
  assert.deepEqual(traffic.map(x=>x[0]),['buttonplus/'+id+'/probe/availability','buttonplus/'+id+'/core/values/ack','buttonplus/'+id+'/core/button/input']);
  await server.remove(id);
  assert.equal(server.status(id).selected,false);
});

test('Homey and Desktop distribute the same WSS protocol',()=>{
  for (const module of ['PanelWss', 'PairingSpake']) {
    const desktop = path.resolve(__dirname, '../../standalone-studio/vendor/studio/lib/native', module + '.js');
    assert.deepEqual(fs.readFileSync(require.resolve('../lib/native/' + module)), fs.readFileSync(desktop));
  }
});

test('pairing rejects an identity from the retired setup protocol', async t => {
 const fetchPath = require.resolve('../lib/StudioFetch');
 const module = require.cache[fetchPath];
 const original = module?.exports ?? require(fetchPath);
 t.after(() => { require.cache[fetchPath].exports = original; });
 require.cache[fetchPath].exports = async () => ({ok:true,json:async () => ({
   id:'123abc', mac:'01:02:03:12:3a:bc', challenge:'ab'.repeat(16), state:'ready', firmware:'0.3.137',
 })});
 await assert.rejects(pairingIdentity('192.0.2.1'), /paneelidentiteit is ongeldig/);
});

test('secure firmware readback and placement do not open the HTTP transfer server',async()=>{
 const PanelClient=require('../lib/native/PanelClient');
 const id='a63fe4', bytes=Buffer.alloc(4601,71);
 const paths=[];
 let client;
 client=new PanelClient({publishBinary:async(topic,body)=>{
  paths.push(topic);
  assert.equal(topic,'buttonplus/'+id+'/core/design/archive/get');
  const offset=body.readUInt32LE(5);
  const size=Buffer.alloc(4);
  size.writeUInt32LE(bytes.length);
  client.receive('buttonplus/'+id+'/core/design/archive/state',
   Buffer.concat([body,size,bytes.subarray(offset,offset+2048)]),false);
 }});
 assert.deepEqual(await client.readIcons(id),bytes);
 assert.equal(paths.length,3);
});
