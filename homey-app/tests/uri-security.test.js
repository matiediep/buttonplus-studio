'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {createRequire}=require('node:module');
const parse=require('parseuri');
const fixtures=require('./uri-compat-fixtures.json');

test('replacement URI parser preserves legacy fields for Homey and Socket.IO addresses',()=>{
  for(const {input,expected}of fixtures)assert.deepEqual(parse(input),expected,input);
});

test('both Homey realtime dependencies resolve the replacement parser',()=>{
  for(const name of ['engine.io-client','socket.io-client']) {
    const local=createRequire(require.resolve(`${name}/package.json`));
    assert.equal(local('parseuri'),parse);
    assert.equal(local('parseuri/package.json').name,'@tielemanbeheer/parseuri-compat');
  }
  const url=require('socket.io-client/lib/url');
  assert.equal(url('https://192-168-1-174.homey.homeylocal.com').host,'192-168-1-174.homey.homeylocal.com');
  assert.equal(url('https://[2001:db8::1]:8443/api').id,'https://[2001:db8::1]:8443');
  const io=require('socket.io-client');
  const socket=io('https://homey.local:8443/test',{autoConnect:false,forceNew:true});
  assert.equal(socket.io.engine,undefined);assert.equal(socket.nsp,'/test');socket.close();
});

test('crafted ReDoS URLs complete within a bounded subprocess without blocking the test runner',()=>{
  const entry=require.resolve('parseuri');
  const result=spawnSync(process.execPath,['-e',`
    const parse=require(${JSON.stringify(entry)});
    for(const input of [
      'http://example.com/'+'a'.repeat(30000)+'?key=value',
      'http://example.com/'+'a'.repeat(300000)+'?key=value',
      'http://example.com/'+'a/'.repeat(30000)+'?key=value',
      'https://[2001:db8::1]:443/'+'a.'.repeat(30000)+'?x=1'
    ]) {
      const result=parse(input);
      if(!result.host || result.query==='')throw new Error('Parser dropped address fields');
    }
  `],{timeout:3000,encoding:'utf8'});
  assert.equal(result.error,undefined,result.error?.message);
  assert.equal(result.status,0,result.stderr);
});

test('query keys remain raw and prototype-like names are inert own data',()=>{
  const uri=parse('https://homey.local/?token=a%2Fb&raw=a+b&__proto__=value&constructor=test');
  assert.equal(uri.queryKey.token,'a%2Fb');assert.equal(uri.queryKey.raw,'a+b');
  assert.equal(Object.getPrototypeOf(uri.queryKey),Object.prototype);
  assert.equal(Object.hasOwn(uri.queryKey,'__proto__'),true);
  assert.equal(uri.queryKey.__proto__,'value');assert.equal(uri.queryKey.constructor,'test');
});
