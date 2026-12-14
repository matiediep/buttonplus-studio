'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:wait}=require('node:timers/promises');
const StudioHomeyIncidents=require('../lib/features/incidents/StudioHomeyIncidents');
const StudioIncidentDelivery=require('../lib/features/incidents/StudioIncidentDelivery');
const StudioHomeyApi=require('../lib/StudioHomeyApi');

test('Homey sends one inventory and uses capability and device events without rereading known metadata',async t=>{
  const subscriptions=new Map(),reports=[],reads=[];
  let now=0;
  let inventory={sensor:{id:'sensor',name:'Sensor',available:true,zone:'room',
    capabilitiesObj:{measure_battery:{value:40},measure_temperature:{value:18}}}};
  const api=new StudioHomeyApi({platformVersion:2,api:{
    async get(path){
      switch(path){
      case '/manager/devices/device':reads.push('inventory');return structuredClone(inventory);
      case '/manager/devices/device/sensor':reads.push('sensor');return structuredClone(inventory.sensor);
      case '/manager/zones/zone':reads.push('zones');return {room:{name:'Woonkamer'}};
      case '/manager/zones/zone/new-room':reads.push('new-room');return {name:'Nieuwe kamer'};
      default:assert.fail('Unexpected Homey read '+path);
      }
    },
  }},error=>{throw error;},()=>({
    async subscribe(uri,handlers){
      assert.equal(subscriptions.has(uri),false);
      subscriptions.set(uri,handlers);
      return {unsubscribe(){subscriptions.delete(uri);}};
    },
    destroy(){},
  }));
  const monitor=new StudioHomeyIncidents({
    api,
    startAt:60000,clock:()=>now,configuration:()=>({}),canDeliver:()=>true,deliver:async report=>reports.push(report),
    onError:error=>{throw error;},onSync:()=>{},
  });
  t.after(()=>monitor.close());
  monitor.tick();
  await wait();
  now=59999;
  monitor.tick();
  monitor.resync('panel');
  assert.equal(subscriptions.size,0);
  assert.deepEqual(reads,[]);
  now=60000;
  monitor.tick();
  await wait();
  await monitor.syncing;
  assert.deepEqual(reads,['inventory','zones']);
  assert.equal(reports[0].syncComplete,true);
  assert.deepEqual(reports[0].replaces,['homey:unavailable','homey:battery','homey:alarm']);
  assert.equal(monitor.pending.size,0);

  monitor.tick();
  assert.equal(reports.length,1);
  subscriptions.get('homey:device:sensor').onEvent('capability',{capabilityId:'measure_battery',value:15});
  await monitor.syncing;
  assert.deepEqual(reads,['inventory','zones']);
  assert.equal(reports[1].observations.find(row=>row.category==='homey:battery').detail,'15%');
  assert.equal(reports[1].replaces,undefined);
  assert.equal(reports[1].observations.find(row=>row.category==='homey:battery').area,'Woonkamer');
  const panelReadings=[];
  const first=api.devices.observeDeviceCapability('sensor','measure_battery',{value:40},(_value,reading)=>panelReadings.push(reading));
  const second=api.devices.observeDeviceCapability('sensor','measure_battery',{value:40},(_value,reading)=>panelReadings.push(reading));
  assert.equal(first.reading,second.reading);
  assert.equal(first.reading.value,15);
  assert.equal(subscriptions.size,2);
  subscriptions.get('homey:device:sensor').onEvent('capability',{capabilityId:'measure_battery',value:15});
  await monitor.syncing;
  assert.equal(panelReadings[0],panelReadings[1]);
  assert.equal(panelReadings[0],monitor.devices.get('sensor').capabilitiesObj.measure_battery);
  first.destroy();
  second.destroy();
  assert.equal(reports.length,2);
  assert.deepEqual(reads,['inventory','zones']);
  const manager=subscriptions.get('homey:manager:devices');
  manager.onEvent('device.update',{id:'sensor',name:'Nieuwe naam',zone:'new-room'});
  await monitor.syncing;
  assert.deepEqual(reads,['inventory','zones','new-room']);
  assert.equal(reports[2].observations.find(row=>row.category==='homey:battery').detail,'15%');
  assert.equal(reports[2].observations.find(row=>row.category==='homey:battery').area,'Nieuwe kamer');
  await monitor.resync('new-panel');
  assert.deepEqual(reports[3].targets,['new-panel']);
  assert.deepEqual(reads,['inventory','zones','new-room']);
  manager.onEvent('device.update','sensor');
  await monitor.syncing;
  assert.deepEqual(reads,['inventory','zones','new-room','sensor']);
  manager.onEvent('device.delete','sensor');
  await monitor.syncing;
  assert.ok(reports[5].observations.every(row=>row.status==='healthy'));
  assert.equal(subscriptions.has('homey:device:sensor'),false);
  assert.equal(monitor.pending.size,0);

  manager.onDisconnect();
  manager.onReconnect();
  await monitor.syncing;
  assert.deepEqual(reads,['inventory','zones','new-room','sensor','inventory','zones']);
  assert.equal(reports.length,7);
});

test('only a new panel boot gets a full list, including after Homey restarts',async()=>{
  const store=new Map();
  const settings={get:key=>store.get(key),set:(key,value)=>store.set(key,value)};
  const category='homey:battery';
  const categories=new Set([category]);
  const row=(subject,detail)=>({category,subject,status:'active',detail});
  const full=(...observations)=>({observations,replaces:[category],syncComplete:true});
  const frames=[];
  const deliver=async change=>frames.push(change)&&1;
  const first=new StudioIncidentDelivery(settings);
  const send=(delivery,boot,change)=>delivery.send('panel',boot,categories,change,deliver);
  const initial=full(row('one','20%'),row('two','18%'));
  await send(first,'design:1',initial);
  assert.deepEqual(frames.splice(0),[{observations:initial.observations,syncComplete:true}]);
  const restarted=new StudioIncidentDelivery(settings);
  await send(restarted,'design:1',initial);
  assert.deepEqual(frames,[]);
  const updated=row('one','10%');
  await send(restarted,'design:1',full(updated));
  assert.deepEqual(frames.splice(0),[{observations:[{category,subject:'two',status:'healthy'},updated]}]);
  await send(restarted,'design:1',{observations:[row('one','9%')]});
  assert.deepEqual(frames.splice(0),[{observations:[row('one','9%')]}]);
  await send(restarted,'design:2',full(updated));
  assert.deepEqual(frames,[{observations:[updated],syncComplete:true}]);
});

test('a restart recovers an incident update that may have reached the panel without an acknowledgement',async()=>{
  const store=new Map();
  const settings={get:key=>store.get(key),set:(key,value)=>store.set(key,value)};
  const category='homey:battery',categories=new Set([category]);
  const initial={observations:[],replaces:[category],syncComplete:true};
  const first=new StudioIncidentDelivery(settings);
  await first.send('panel','design:1',categories,initial,async()=>1);
  await assert.rejects(first.send('panel','design:1',categories,
    {observations:[{category,subject:'one',status:'active',detail:'9%'}]},async()=>{throw new Error('Offline');}),/Offline/);
  const after=new StudioIncidentDelivery(settings);
  const frames=[];
  await after.send('panel','design:1',categories,initial,async change=>frames.push(change));
  assert.deepEqual(frames,[{observations:[{category,subject:'one',status:'healthy'}]}]);
});

test('the first inventory preserves Flow incidents and retries only known automatic IDs',async()=>{
  const store=new Map();
  const settings={get:key=>store.get(key),set:(key,value)=>store.set(key,value)};
  const category='homey:battery',categories=new Set([category]);
  const automatic={category,subject:'sensor',status:'active',detail:'9%'};
  const snapshot={observations:[automatic],replaces:[category],syncComplete:true};
  const first=new StudioIncidentDelivery(settings);
  await assert.rejects(first.send('panel','design:1',categories,snapshot,async change=>{
    assert.equal(change.replaces,undefined);
    assert.deepEqual(change.observations,[automatic]);
    throw new Error('Offline');
  }),/Offline/);
  const restarted=new StudioIncidentDelivery(settings);
  assert.equal(restarted.hasBaseline('panel','design:1'),false);
  const frames=[];
  await restarted.send('panel','design:1',categories,{...snapshot,observations:[]},async change=>frames.push(change));
  assert.deepEqual(frames,[
    {observations:[{category,subject:'sensor',status:'healthy'}]},
    {observations:[],syncComplete:true},
  ]);
  assert.equal(restarted.hasBaseline('panel','design:1'),true);
});
