'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../src/wifi-networks.cjs'),'utf8');

function macScanner(t,states,requestStarted=()=>true){
 const responses=states.values();
 const wifi={
  authorization:t.mock.fn(()=>responses.next().value),
  requestAuthorization:t.mock.fn(requestStarted),
  scan:t.mock.fn(async()=>JSON.stringify({nearby:['Office','Lab','Office'],current:['Office']}))
 };
 const module={exports:{}};
 const resourcesPath='/test/Contents/Resources';
 const binding=path.join(resourcesPath,'..','MacOS','wifi-networks.node');
 vm.runInNewContext(source,{
  module,
  require:name=>{
   if(name===binding)return wifi;
   if(name==='node:timers/promises')return {setTimeout:async()=>{}};
   return require(name);
  },
  process:{platform:'darwin',resourcesPath},
  Buffer
 });
 return {wifi,scan:module.exports.createWifiScanner(true)};
}

test('granted macOS access scans again in a new session without requesting permission',async t=>{
 for(let launch=0;launch<2;launch++){
  const {wifi,scan}=macScanner(t,['authorized','authorized']);
  const result=await scan();
  assert.deepEqual([...result.networks],['Office','Lab']);
  assert.equal(result.connected,'Office');
  assert.equal(wifi.requestAuthorization.mock.callCount(),0);
 }
});

test('opening Wi-Fi setup observes revoked access before using the startup result',async t=>{
 const {wifi,scan}=macScanner(t,['authorized','authorized','required','required']);
 assert.equal((await scan()).locationRequired,false);
 const revoked=await scan();
 assert.equal(revoked.locationRequired,true);
 assert.equal(revoked.networks.length,0);
 assert.equal(wifi.scan.mock.callCount(),1);
 assert.equal(wifi.requestAuthorization.mock.callCount(),0);
});

test('undetermined access can be requested at startup',async t=>{
 const {wifi,scan}=macScanner(t,['undetermined','undetermined','authorized','authorized']);
 assert.equal((await scan()).connected,'Office');
 assert.equal(wifi.requestAuthorization.mock.callCount(),1);
});

test('startup waits for the Mac app to come to the foreground before requesting access',async t=>{
 const foreground=[false,true].values();
 const {wifi,scan}=macScanner(t,['undetermined','undetermined','undetermined','authorized','authorized'],()=>foreground.next().value);
 assert.equal((await scan()).connected,'Office');
 assert.equal(wifi.requestAuthorization.mock.callCount(),2);
 assert.equal(wifi.scan.mock.callCount(),1);
});

test('the wizard shares a pending startup scan and reuses the result until explicitly refreshed',async t=>{
 const {wifi,scan}=macScanner(t,Array(5).fill('authorized'));
 const startup=scan();
 assert.equal(scan(),startup);
 const results=await startup;
 assert.equal(await scan(),results);
 assert.equal(wifi.scan.mock.callCount(),1);
 await scan(true);
 assert.equal(wifi.scan.mock.callCount(),2);
});

test('access revoked during the scan hides the Wi-Fi names',async t=>{
 const {wifi,scan}=macScanner(t,['authorized','required']);
 const result=await scan();
 assert.equal(wifi.scan.mock.callCount(),1);
 assert.equal(result.locationRequired,true);
 assert.equal(result.networks.length,0);
});
