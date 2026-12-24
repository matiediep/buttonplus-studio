'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const StudioHomeyApi=require('../lib/StudioHomeyApi');

function fixture(platformVersion=2){
  const calls=[], active=new Map(), reads=new Map(), errors=[];
  let deviceClients=0, deviceClientsClosed=0;
  const sdk=new StudioHomeyApi({platformVersion,api:{
    async get(path){
      calls.push(['get',path]);
      const value=reads.get(path);
      if(typeof value==='function')return value();
      if(reads.has(path))return structuredClone(value);
      throw Object.assign(new Error('Not Found'),{status:404});
    },
    async put(path,body){calls.push(['put',path,body]);},
    async post(path,body){calls.push(['post',path,body]);},
    getApi(uri){
      calls.push(['subscribe',uri]);
      assert(!active.has(uri));
      const api=new EventEmitter();
      api.unregister=()=>{assert.equal(api.listenerCount('realtime'),0);active.delete(uri);};
      active.set(uri,api);
      return api;
    },
  }},error=>errors.push(error),()=>{
    deviceClients++;
    return {
      async subscribe(uri,{onEvent,onReconnect}){
        calls.push(['subscribe',uri]);
        assert(!active.has(uri));
        const feed=new EventEmitter();
        feed.on('realtime',onEvent);
        feed.reconnect=onReconnect;
        active.set(uri,feed);
        return {unsubscribe(){feed.removeListener('realtime',onEvent);active.delete(uri);}};
      },
      destroy(){deviceClientsClosed++;},
    };
  });
  const ready=()=>Promise.all([...sdk.watches.values()].map(watch=>watch.opening));
  return {sdk,calls,active,reads,errors,ready,clientCounts:()=>[deviceClients,deviceClientsClosed]};
}

test('concurrent projected inventories share one request and the raw list expires on completion',async()=>{
  const {sdk,calls,reads}=fixture();
  const path='/manager/devices/device';
  let release;
  reads.set(path,()=>new Promise(resolve=>{release=resolve;}));
  const full=sdk.devices.getDevices();
  const names=sdk.devices.projectDevices((device,id)=>({id,name:device.name}));
  const battery=sdk.devices.projectDevices((device,id)=>device.battery&&{id,battery:device.battery});
  assert.deepEqual(calls,[['get',path]]);
  release({sensor:{name:'Sensor',battery:23,settings:{large:'data'}},lamp:{name:'Lamp'}});
  assert.equal((await full).sensor.settings.large,'data');
  assert.deepEqual(await names,{sensor:{id:'sensor',name:'Sensor'},lamp:{id:'lamp',name:'Lamp'}});
  assert.deepEqual(await battery,{sensor:{id:'sensor',battery:23}});
  reads.set(path,{lamp:{name:'New lamp'}});
  assert.deepEqual(await sdk.devices.projectDevices((device,id)=>({id,name:device.name})),
    {lamp:{id:'lamp',name:'New lamp'}});
  assert.equal(calls.length,2);
});

test('ten device values share one Web API subscription and reconcile only the watched device',async()=>{
  const {sdk,calls,active,reads,errors,ready,clientCounts}=fixture();
  const path='/manager/devices/device/sensor';
  const capabilitiesObj=Object.fromEntries(Array.from({length:10},(_,n)=>['cap'+n,{value:n}]));
  reads.set(path,{capabilitiesObj});
  const device=await sdk.devices.getDevice({id:'sensor'});
  const observed=[];
  const instances=Object.keys(capabilitiesObj).map(id=>device.makeCapabilityInstance(id,value=>observed.push([id,value])));
  await ready();
  assert.deepEqual(instances.map(instance=>instance.value),Array.from({length:10},(_,n)=>n));
  assert.deepEqual(calls,[['get',path],['subscribe','homey:device:sensor']]);

  const feed=active.get('homey:device:sensor');
  feed.emit('realtime','capability',{capabilityId:'cap0',value:100});
  capabilitiesObj.cap0.value=100;
  capabilitiesObj.cap9.value=990;
  await sdk.refresh();
  assert.deepEqual(observed,[['cap0',100]]);
  await feed.reconnect();
  assert.deepEqual(observed,[['cap0',100],['cap9',990]]);
  assert.deepEqual(calls.slice(2),[['get',path]]);
  await device.setCapabilityValue({capabilityId:'cap0',value:0});
  const [method,target,body]=calls.at(-1);
  assert.equal(method,'put');
  assert.equal(target,path+'/capability/cap0');
  assert.equal(body.value,0);
  assert.match(body.transactionId,/^studio-/);

  for(const instance of instances.slice(0,-1))instance.destroy();
  assert.equal(active.size,1);
  instances.at(-1).destroy();
  assert.equal(active.size,0);
  await sdk.refresh();
  await sdk.destroy();
  assert.deepEqual(clientCounts(),[1,1]);
  assert.deepEqual(errors,[]);
});

test('device subscriptions retry after connection failure and close pending subscriptions',async()=>{
  const errors=[];
  let attempts=0, finish, unsubscribed=0;
  const sdk=new StudioHomeyApi({api:{async get(){return {capabilitiesObj:{onoff:{value:false}}};}}},
    error=>errors.push(error.message),async()=>{
      if(++attempts===1)throw new Error('Socket temporarily unavailable');
      return {
        subscribe:()=>new Promise(resolve=>{finish=resolve;}),
        destroy(){},
      };
    });
  const lamp=await sdk.devices.getDevice({id:'lamp'});
  const watcher=lamp.makeCapabilityInstance('onoff',()=>{});
  const watch=sdk.watches.get('homey:device:lamp');
  await watch.opening;
  assert.deepEqual(errors,['Socket temporarily unavailable']);
  await sdk.refresh();
  assert.equal(attempts,2);
  await new Promise(resolve=>setImmediate(resolve));
  watcher.destroy();
  finish({unsubscribe(){unsubscribed++;}});
  await watch.opening;
  assert.equal(unsubscribed,1);
  await sdk.destroy();
});

test('a realtime change during a device read wins for that value only',async()=>{
  const {sdk,active,reads,ready}=fixture();
  const path='/manager/devices/device/sensor';
  reads.set(path,{capabilitiesObj:{first:{value:0},second:{value:0}}});
  const device=await sdk.devices.getDevice({id:'sensor'});
  const observed=[];
  for(const id of ['first','second'])device.makeCapabilityInstance(id,value=>observed.push([id,value]));
  await ready();
  let finish;
  reads.set(path,()=>new Promise(resolve=>{finish=resolve;}));
  const refresh=active.get('homey:device:sensor').reconnect();
  active.get('homey:device:sensor').emit('realtime','capability',{capabilityId:'first',value:2});
  finish({capabilitiesObj:{first:{value:1},second:{value:3}}});
  await refresh;
  assert.deepEqual(observed,[['first',2],['second',3]]);
});
test('variable events, reconciliation, deletion and cleanup work through the SDK',async()=>{
  const {sdk,reads,active,ready}=fixture();
  const path='/manager/logic/variable/threshold';
  reads.set(path,{id:'threshold',type:'number',value:3});
  const first=await sdk.logic.getVariable({id:'threshold'});
  const second=await sdk.logic.getVariable({id:'threshold'});
  const observed=[];
  first.on('update',()=>observed.push(first.value));
  first.on('delete',()=>observed.push('removed'));
  await first.connect();
  await second.connect();
  await ready();
  assert.equal(active.size,1);
  active.get('homey:variable:threshold').emit('realtime','update',{value:4});
  reads.get(path).value=5;
  await sdk.refresh();
  assert.deepEqual(observed,[4]);
  await active.get('homey:variable:threshold').reconnect();
  reads.delete(path);
  await active.get('homey:variable:threshold').reconnect();
  assert.deepEqual(observed,[4,5,'removed']);
  await second.disconnect();
  assert.equal(active.size,1);
  await sdk.destroy();
  assert.equal(active.size,0);
});

test('direct SDK routes preserve legacy device IDs, relative Flow cards and Flow triggers',async()=>{
  const {sdk,reads,calls}=fixture(1);
  const id='homey:device:light:dim_relative';
  const path='/manager/flow/flowcardaction/homey%3Adevice%3Alight/dim_relative';
  reads.set(path,{uri:'homey:device:light',id:'dim_relative'});
  reads.set('/manager/flow/flowcardaction',{relative:{uri:'homey:device:light',id:'dim_relative'}});
  reads.set('/manager/devices/device/',{light:{driverUri:'homey:app:lights',driverId:'lamp'}});
  assert.equal((await sdk.devices.getDevices()).light.driverId,'homey:app:lights:lamp');
  assert.equal((await sdk.flow.getFlowCardActions()).relative.id,id);
  assert.equal((await sdk.flow.getFlowCardAction({id})).id,id);
  await sdk.flow.runFlowCardAction({id,args:{dim:0.1}});
  await sdk.flow.triggerAdvancedFlow({id:'night'});
  assert.deepEqual(calls.slice(-2),[['post',path+'/run',{args:{dim:0.1}}],['post','/manager/flow/advancedflow/night/trigger',{}]]);
});

test('Homey Flow autocomplete encodes the action route for both API versions',async()=>{
  const id='homey:device:speaker:cloud_play_sonos_favorite';
  for(const [version,action] of [[1,'cloud_play_sonos_favorite'],[2,encodeURIComponent(id)]]){
    const {sdk,reads,calls}=fixture(version);
    const path='/manager/flow/action/homey%3Adevice%3Aspeaker/'+action+'/autocomplete?name=favorite&query=';
    reads.set(path,[{id:'7',name:'Radio'}]);
    assert.deepEqual(await sdk.flow.getFlowCardAutocomplete({id,name:'favorite'}),[{id:'7',name:'Radio'}]);
    assert.deepEqual(calls,[['get',path]]);
  }
});

test('a later caller sharing an in-flight device read cannot overwrite a newer event',async()=>{
  const {sdk,calls,active,reads,ready}=fixture();
  const path='/manager/devices/device/sensor';
  let release;
  reads.set(path,()=>new Promise(resolve=>{release=resolve;}));
  const instance=sdk.devices.observeDeviceCapability('sensor','measure_battery',{value:80},()=>{});
  await ready();
  const first=sdk.devices.getDevice({id:'sensor',refreshObserved:true});
  active.get('homey:device:sensor').emit('realtime','capability',{capabilityId:'measure_battery',value:15});
  const second=sdk.devices.getDevice({id:'sensor',refreshObserved:true});
  release({capabilitiesObj:{measure_battery:{value:80}}});
  await Promise.all([first,second]);
  assert.equal(instance.reading.value,15);
  assert.deepEqual(calls,[['subscribe','homey:device:sensor'],['get',path]]);
  instance.destroy();
  assert.equal(sdk.devices.getObservedCapability('sensor','measure_battery'),undefined);
  assert.equal(active.size,0);
});

test('room capabilities share the live device feed without adding separate snapshot reads',async()=>{
  const {sdk,calls,active,reads,ready}=fixture();
  const path='/manager/devices/device/lamp';
  reads.set(path,{capabilitiesObj:{onoff:{value:false},dim:{value:.5}}});
  const values=[];
  const room=sdk.devices.observeRoomCapability('lamp','onoff',false,value=>values.push(value));
  await ready();
  const feed=active.get('homey:device:lamp');
  feed.emit('realtime','capability',{capabilityId:'onoff',value:true});
  assert.deepEqual(values,[true]);
  await sdk.refresh();
  assert.deepEqual(calls,[['subscribe','homey:device:lamp']]);
  const direct=(await sdk.devices.getDevice({id:'lamp'})).makeCapabilityInstance('dim',()=>{});
  await sdk.refresh();
  assert.deepEqual(calls.slice(1),[['get',path]]);
  await feed.reconnect();
  assert.deepEqual(calls.slice(1),[['get',path],['get',path]]);
  direct.destroy();
  room.destroy();
  assert.equal(active.size,0);
});

test('local device events use the v3 subscription transport without upload or REST managers',async()=>{
  const sdk=new StudioHomeyApi({
    platform:'local',platformVersion:2,version:'13.7.0',
    api:{getOwnerApiToken:async()=> 'fixture',getLocalUrl:async()=> 'http://127.0.0.1'},
    cloud:{getHomeyId:async()=> 'fixture-homey'},
  });
  const events=await sdk.openDeviceEvents();
  try{
    const V3=require('homey-api/lib/HomeyAPI/HomeyAPIV3');
    assert.equal(events.subscribe,V3.prototype.subscribe);
    assert.equal(events.destroy,V3.prototype.destroy);
    assert.equal(events.id,'fixture-homey');
    assert.equal(await events.baseUrl,'http://127.0.0.1');
    assert.equal(events.platform,'local');
    assert.equal(events.platformVersion,2);
    assert.equal(events.devices,undefined);
    assert.equal(events.devkit,undefined);
    assert.ok(!require.cache[require.resolve('homey-api/lib/HomeyAPI/HomeyAPIV3Local/ManagerDevkit')]);
  }finally{events.destroy();}
});
