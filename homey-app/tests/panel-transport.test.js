'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pairingIdentity}=require('../lib/native/PanelPairing');

test('Homey and Desktop distribute the same pairing protocol',()=>{
  const fs=require('node:fs');
  assert.deepEqual(fs.readFileSync(require.resolve('../lib/native/PairingSpake')),
    fs.readFileSync(require.resolve('../../standalone-studio/vendor/studio/lib/native/PairingSpake')));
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
