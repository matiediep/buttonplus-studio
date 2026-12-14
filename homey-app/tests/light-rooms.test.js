'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Studio=require('../lib/Studio');
const LightRooms=require('../lib/StudioLightRooms');
const Pages=require('../settings/device-pages');

const capability=(type,value)=>({type,value,getable:true,setable:true});
const lamp=(id,zone,on,dim)=>({
  id,zone,class:'light',
  capabilitiesObj:{
    onoff:capability('boolean',on),
    ...(dim===undefined?{}:{dim:capability('number',dim)}),
  },
  async setCapabilityValue({capabilityId,value}) {this.capabilitiesObj[capabilityId].value=value;},
});
const projectDevices=(devices,project)=>devices.map(device=>project(device,device.id)).filter(Boolean);

test('a room controls its lamps as a single entry and adjusts compatible lamps only',async()=>{
  const first=lamp('a','room',false,.3);
  const second=lamp('b','room',true,.6);
  const fixed={...lamp('c','room',false),class:'socket',virtualClass:'light'};
  const elsewhere=lamp('d','other',true,.8);
  const socket={...lamp('socket','room',true),class:'socket'};
  const devices=[first,second,fixed,elsewhere,socket];
  const room=Pages.lightRoomId('room');
  const catalogue=LightRooms.catalogue(LightRooms.groups(devices),[{id:'room',name:'Living room'}]);
  assert.equal(catalogue.length,1);
  assert.deepEqual(catalogue[0].capabilities.map(({id,value})=>[id,value]),
    [['onoff',true],['dim',.6],['lamp_color','#FFD17B']]);

  const studio=Object.assign(Object.create(Studio.prototype),{
    app:{api:{devices:{projectDevices:async project=>projectDevices(devices,project),getDevice:async({id})=>devices.find(device=>device.id===id)}}},
  });
  studio.buttonActions=new (require('../lib/features/panel-control/StudioButtonActions'))(studio);
  await studio.executeButtonAction(`toggle|${room}|onoff`);
  assert.deepEqual(devices.map(item=>item.capabilitiesObj.onoff.value),[false,false,false,true,true]);
  assert.equal((await studio.executeButtonAction(`adjust|${room}|dim|5`)).value,.05);
  assert.deepEqual(devices.map(item=>item.capabilitiesObj.dim?.value),[.05,.05,undefined,.8,undefined]);
  await studio.executeButtonAction(`on|${room}|onoff`);
  assert.deepEqual(devices.slice(0,3).map(item=>item.capabilitiesObj.onoff.value),[true,true,true]);

  const entry={id:room,name:'Living room',status:room+'|onoff',level:room+'|dim',actions:[null,null,null],power:'toggle|'+room+'|onoff'};
  assert.equal(Pages.lampModeAction(entry,'on',-1),'off|'+room+'|onoff');
  assert.equal(Pages.lampModeAction(entry,'hue',1),null);
});

test('active rooms react to lamp events without refetching the device list',async()=>{
  const selected=lamp('selected','room',false,.3);
  const unrelated=lamp('unrelated','other',false,.3);
  const listeners=new Map();
  const destroyed=[];
  let deviceReads=0,events;
  const api={
    async subscribeDeviceEvents(_uri,handlers){events=handlers;return {unsubscribe(){}};},
    devices:{
    projectDevices:async project=>{deviceReads++;return projectDevices([selected,unrelated],project);},
    getDevice:async({id})=>[selected,unrelated].find(lamp=>lamp.id===id),
    observeRoomCapability(id,name,_value,listener){
      const key=id+'|'+name;
      listeners.set(key,listener);
      return {destroy(){destroyed.push(key);listeners.delete(key);}};
    },
  }};
  const id=Pages.lightRoomId('room');
  const states=[];
  const subscription=LightRooms.bind(api,new Set([id]),(rooms,live)=>{
    states.push([LightRooms.capabilities(rooms.get(id)||[])[0].value,live]);
  },error=>{throw error;});
  try {
    await subscription.ready;
    assert.deepEqual([...listeners.keys()],['selected|onoff','selected|dim']);
    listeners.get('selected|onoff')(true);
    assert.deepEqual(states,[[false,false],[true,true]]);
    selected.zone='other';
    events.onEvent('device.update',{id:'selected',zone:'other'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual([...listeners.keys()],[]);
    unrelated.zone='room';
    events.onEvent('device.update',unrelated);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual([...listeners.keys()],['unrelated|onoff','unrelated|dim']);
    assert.equal(states.at(-1)[0],false);
    assert.equal(deviceReads,1);
    unrelated.capabilitiesObj.onoff.value=true;
    events.onDisconnect();
    events.onReconnect();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(deviceReads,2);
    assert.equal(states.at(-1)[0],true);
  } finally {
    subscription.destroy();
  }
  assert.deepEqual(destroyed,['selected|onoff','selected|dim','unrelated|onoff','unrelated|dim']);
  LightRooms.notify(api,['selected']);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(deviceReads,2);
});

test('a room action refreshes only the changed lamp',async()=>{
  const room=Pages.lightRoomId('room');
  const first=lamp('a','room',false);
  let inventory=0;
  const deviceReads=[];
  const api={
    async subscribeDeviceEvents(){return {unsubscribe(){}};},
    devices:{
      projectDevices:async project=>{inventory++;return projectDevices([first],project);},
      getDevice:async({id})=>{deviceReads.push(id);return first;},
      observeRoomCapability:()=>({destroy(){}}),
    },
  };
  const states=[];
  const binding=LightRooms.bind(api,new Set([room]),rooms=>{
    states.push(LightRooms.capabilities(rooms.get(room))[0].value);
  },error=>{throw error;});
  try {
    await binding.ready;
    first.capabilitiesObj.onoff.value=true;
    LightRooms.notify(api,['a']);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(inventory,1);
    assert.deepEqual(deviceReads,['a']);
    assert.deepEqual(states,[false,true]);
  } finally {
    binding.destroy();
  }
});

test('initial render sends device overview status before device detail values',async()=>{
  const StudioBindings=require('../lib/StudioBindings');
  const writes=[];
  const panel={
    getData:()=>({id:'panel'}),
    homey:{app:{runtime:{native:{value:async(id,field,text)=>writes.push([field,text])}}}},
  };
  const bindings=new StudioBindings(panel);
  const status=Pages.lightRoomId('room')+'|onoff';
  const colour=Pages.lightRoomId('room')+'|lamp_color';
  bindings.setValue(status,{type:'boolean',value:true});
  bindings.setValue(colour,{type:'string',value:'#FFD17B'});
  const snapshot={native:{values:[
    {id:256,source:colour,devicePage:true,raw:true},
    {id:257,source:status,devicePage:true,raw:true,
      valueMedia:{text:{choices:[['true','Aan'],['false','Uit']],fallback:'—'}}},
  ],switches:[]}};
  await bindings.renderNative(snapshot,false,()=>true,false);
  assert.deepEqual(writes,[[257,'Aan'],[256,'#FFD17B']]);
});
