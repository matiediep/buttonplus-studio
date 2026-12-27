'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const Module=require('node:module');
const HomeyConnection=require('../src/homey-connection.cjs');
const mac='aa:bb:cc:12:34:56',address='192.0.2.21',id='123456',controllerId='test-homey';

/** Run the real Homey driver's offer and pairing handlers against simulated USB and Web API transports. */
function fixture(t){
 const key=randomUUID(),vault=new Map(),events=[],devices=[];
 const original=Module._load;
 let Driver;
 try{
  Module._load=function(name,...args){
   if(name==='homey')return {Driver:class {}};
   if(name==='../../lib/native/PanelPairing')return {...original.call(this,name,...args),
    pairingIdentity:async()=>({id,mac,state:'ready'})};
   return original.call(this,name,...args);
  };
  Driver=require('../../homey-app/drivers/panel_hardware/driver');
 }finally{Module._load=original;}
 const driver=new Driver();
 driver.getDevices=()=>[];
 driver.homey={settings:new Map(),app:{studio:{},runtime:{pairPanel:async(ip,code,verify)=>{
  assert.equal(ip,address);
  assert.equal(code,'ABCDE');
  await verify({id,mac});
  return {info:{id,mac,firmware:'0.3.394',connectors:[]}};
 }}}};
 const handlers=new Map();
 const control={};
 const transport=async(url,{method,headers,body,redirect})=>{
  assert.equal(redirect,'error');
  assert.equal(headers.Authorization,'Bearer '+key);
  assert.ok(url.startsWith('https://192-0-2-1.homey.homeylocal.com/api/manager/drivers/pairsession'));
  const input=body&&JSON.parse(body);
  events.push(input?.event||method);
  if(control.denied)return {ok:false,status:403};
  let result;
  if(method==='DELETE')handlers.clear();
  else if(url.endsWith('/pairsession')){
   assert.equal(input.driverId,'homey:app:nl.tielemanbeheer.buttonplus.studio:panel_hardware');
   await driver.onPair({setHandler:(name,fn)=>handlers.set(name,fn)});
   result={id:'usb'};
  }else if(url.endsWith('/emit')){
   result=await handlers.get(input.event)(input.data);
   if(control.mismatch&&result?.device)result.device.settings.mac='aa:bb:cc:00:00:00';
  }else if(url.endsWith('/usb/device'))devices.push(input);
  else assert.fail(url);
  return {ok:true,text:async()=>JSON.stringify(result)||''};
 };
 const file=require.resolve('../vendor/studio/lib/StudioFetch');
 const component=require.resolve('../src/features/panel-connection/HomeyUsbAccess.cjs');
 const saved=require.cache[file].exports;
 let homey;
 const runtime={data:{},persist(){assert.ok(!JSON.stringify(this.data).includes(key));}};
 try{
  require.cache[file].exports=transport;
  delete require.cache[component];
  homey=new HomeyConnection(runtime,{
   encrypt:async value=>{const handle=randomUUID();vault.set(handle,value);return handle;},
   decrypt:async handle=>vault.get(handle),
  });
 }finally{
  require.cache[file].exports=saved;
  delete require.cache[component];
 }
 t.after(()=>{delete require.cache[require.resolve('../../homey-app/drivers/panel_hardware/driver')];});
 const config=runtime.data.homeyConnection={...homey.nativeTransport('192.0.2.1'),controllerId,token:randomUUID()};
 const status={panels:[{id,active:true,verified:true,connected:true}],publication:[{id,hasApplied:true}]};
 homey.call=async(method,route,body)=>{
  assert.ok(!JSON.stringify(body||{}).includes(key));
  if(route==='/studio/controller/identity')return {kind:'homey',id:control.other?'other':controllerId};
  if(route==='/studio/editor')return {paired:control.known?[{id,mac}]:[]};
  if(route==='/studio/status')return status;
  assert.equal(route,'/studio/panel/install-from-usb');
  assert.equal(body.unpaired,undefined);
  return driver.installFromDesktop(body);
 };
 homey.load=async()=>({status,paired:[{id,mac}],state:{panels:[{id,starterVersion:1}]}});
 return {homey,key,control,devices,events,config,install:()=>homey.installPanel({mac,address,code:'ABCDE',unpaired:true})};
}

test('one Homey grant supports repeated preflight and automatic placement through the real driver',async t=>{
 const {homey,key,devices,events,install}=fixture(t);
 assert.equal((await homey.usbAccess.check(mac)).authorised,false);
 await homey.usbAccess.check(mac,key,controllerId);
 assert.equal((await homey.usbAccess.check(mac)).authorised,true);
 await homey.usbAccess.check(mac,'',controllerId);
 assert.deepEqual(events,['POST','DELETE','POST','DELETE']);
 assert.equal((await install()).starterPlaced,true);
 assert.equal(devices.length,1);
 assert.equal(devices[0].settings.mac,mac);
 assert.ok(!JSON.stringify(devices).includes('ABCDE'));
 assert.equal(events.at(-1),'DELETE');
});

test('missing rights stop before setup and existing panels do not require a key',async t=>{
 const {homey,key,control,config,events}=fixture(t);
 await assert.rejects(homey.usbAccess.check(mac,'',controllerId),/API key/);
 control.denied=true;
 await assert.rejects(homey.usbAccess.check(mac,key,controllerId),/API key/);
 assert.equal(config.usbGrant,undefined);
 control.known=true;
 assert.ok((await homey.usbAccess.check(mac,'',controllerId)).existing);
 assert.deepEqual(events,['POST']);
});

test('a different Homey never receives the key and a different USB MAC cannot be added',async t=>{
 const {homey,key,control,events,devices,install}=fixture(t);
 control.other=true;
 await assert.rejects(homey.usbAccess.check(mac,key,controllerId),/controller/);
 assert.equal(events.length,0);
 control.other=false;
 await homey.usbAccess.check(mac,key,controllerId);
 control.mismatch=true;
 await assert.rejects(install(),/controller/);
 assert.equal(events.at(-1),'DELETE');
 assert.equal(devices.length,0);
});
