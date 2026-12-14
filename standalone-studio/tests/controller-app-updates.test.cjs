'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {ControllerAppUpdates} = require('../src/features/app-updates/ControllerAppUpdates.cjs');

const homeyPayload = {id:'nl.tielemanbeheer.buttonplus.studio',liveVersion:'0.1.20',testVersion:'0.1.35'};
const release = (tag_name,prerelease,changes={})=>({tag_name,prerelease,draft:false,
  assets:[{name:'ButtonPlus-Studio-Home-Assistant.zip',state:'uploaded'}],...changes});
const assistantPayload = [release('0.1.99',true,{draft:true}),release('0.1.95',false,{assets:[]}),
  release('0.1.40',false),release('0.1.50',true),release('0.1.18',false)];

/** Model linked installs and release responses without controller changes. */
function fixture() {
  const versions={homey:'0.1.25','home-assistant':'0.1.19'};
  const connections={homey:{},'home-assistant':{}};
  const reads=[],requests=[];
  let now=0;
  const service=new ControllerAppUpdates(Object.fromEntries(Object.keys(versions).map(platform=>[platform,{
    connection:()=>connections[platform],version:()=>{reads.push(platform);return versions[platform];},
  }])),{now:()=>now,fetch:async(url,options)=>{
    requests.push({url,options});
    const payload=url.includes('athom.com')?homeyPayload:assistantPayload;
    return {ok:true,json:async()=>payload};
  }});
  return {service,versions,connections,reads,requests,advance:time=>{now+=time;}};
}

test('controller releases respect the selected channel and require published versions above the installed version',async()=>{
  const {service,requests}=fixture();
  assert.deepEqual(await service.status('regular'),[{platform:'home-assistant',installed:'0.1.19',available:'0.1.40'}]);
  assert.deepEqual(await service.status('beta'),[
    {platform:'homey',installed:'0.1.25',available:'0.1.35'},
    {platform:'home-assistant',installed:'0.1.19',available:'0.1.50'},
  ]);
  assert.equal(requests.length,2);
  assert.ok(requests.every(({options})=>!options.headers.Authorization && options.redirect==='error'));
});

test('installed versions refresh independently and removed connections clear the matching recommendation',async()=>{
  const f=fixture();
  const [first,second]=await Promise.all([f.service.status('beta'),f.service.status('beta')]);
  assert.deepEqual(first,second);
  assert.equal(f.requests.length,2);
  assert.equal(f.reads.length,2);
  f.versions.homey='0.1.35';
  f.advance(5*60*1000);
  assert.deepEqual(await f.service.status('beta'),[first[1]]);
  assert.equal(f.requests.length,2);
  f.connections['home-assistant']=null;
  assert.deepEqual(await f.service.status('beta'),[]);
  f.advance(24*60*60*1000);
  await f.service.status('beta');
  assert.equal(f.requests.length,3);
});

test('an unknown installed version or an unavailable platform creates no warning',async()=>{
  const f=fixture();
  f.versions.homey='unknown';
  f.service.platforms['home-assistant'].version=()=>Promise.reject(new Error('offline'));
  assert.deepEqual(await f.service.status('beta'),[]);
});

test('a previous controller response cannot follow the user to a new connection',async()=>{
  const f=fixture();
  let reply;
  f.service.platforms.homey.version=()=>new Promise(resolve=>{reply=resolve;});
  const pending=f.service.status('beta');
  await Promise.resolve();
  f.connections.homey={};
  reply('0.1.25');
  assert.deepEqual(await pending,[{platform:'home-assistant',installed:'0.1.19',available:'0.1.50'}]);
});
