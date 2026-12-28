'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const dgram=require('node:dgram');
const {panelSubnet,discoverPanelAddresses}=require('../lib/native/PanelDiscovery');

test('discovery covers the whole adapter subnet without expanding the IPv4 range',()=>{
 const lan=panelSubnet({address:'192.168.2.105',netmask:'255.255.252.0'});
 assert.equal(lan.label,'192.168.0.0/22');
 for(const ip of ['192.168.1.69','192.168.1.0','192.168.2.255'])assert.ok(lan.contains(ip));
 for(const ip of ['192.168.2.105','192.168.0.0','192.168.3.255','192.168.4.1'])assert.ok(!lan.contains(ip));
 const large=panelSubnet({address:'10.0.0.1',netmask:'255.0.0.0'});
 assert.equal(large.broadcast,'10.255.255.255');
 assert.ok(large.contains('10.255.255.254'));
 assert.equal(panelSubnet({address:'10.0.0.1',netmask:'255.0.255.0'}),null);
});

test('accept only matching local UDP replies once and close the temporary socket',async t=>{
 const host='192.168.2.105',lan=panelSubnet({address:host,netmask:'255.255.252.0'});
 const socket=new EventEmitter();
 let closed=0;
 const sends=[];
 socket.bind=(port,ip,ready)=>{socket.bound=[port,ip];ready();};
 socket.setBroadcast=enabled=>{socket.broadcast=enabled;};
 socket.close=()=>closed++;
 socket.send=(data,port,address)=>{
  sends.push([data.toString('ascii',0,8),data.length,port,address]);
  const reply=Buffer.concat([Buffer.from('BP+HERE1'),data.subarray(8)]);
  const peer={address:'192.168.1.69',port:8081};
  socket.emit('message',reply,peer);
  socket.emit('message',reply,{...peer,address:'192.168.4.5'});
  socket.emit('message',reply,{address:'192.168.1.7',port:8082});
  const stale=Buffer.from(reply);stale[15]^=1;
  socket.emit('message',stale,{...peer,address:'192.168.1.9'});
 };
 t.mock.method(dgram,'createSocket',()=>socket);
 assert.deepEqual(await discoverPanelAddresses(host,lan),['192.168.1.69']);
 assert.equal(closed,1);
 assert.deepEqual(socket.bound,[0,host]);
 assert.equal(socket.broadcast,true);
 assert.deepEqual(sends,Array(2).fill(['BP+FIND1',16,8081,'192.168.3.255']));
 socket.bind=()=>socket.emit('error',new Error('unavailable'));
 assert.deepEqual(await discoverPanelAddresses(host,lan),[]);
 assert.equal(closed,2);
});

test('Homey verifies distant replies before offering a device and excludes installed panels',async t=>{
 const Module=require('node:module');
 const load=Module._load;
 const host='192.168.2.105',address='192.168.1.69',mac='aa:bb:cc:70:64:d4',id='7064d4';
 const checked=[];
 t.mock.method(Module,'_load',function(name,...args){
  if(name==='homey')return {Driver:class {}};
  if(name==='node:os')return {networkInterfaces:()=>({lan:[{address:host,netmask:'255.255.252.0'}]})};
  if(name==='../../lib/native/PanelDiscovery')return {panelSubnet,discoverPanelAddresses:async(ip,subnet)=>{
   assert.equal(ip,host);
   assert.equal(subnet.broadcast,'192.168.3.255');
   return [address,'192.168.1.12','192.168.1.13'];
  }};
  if(name==='../../lib/native/PanelPairing')return {pairingIdentity:async ip=>{
   checked.push(ip);
   if(ip===address)return {id,mac,state:'ready'};
   if(ip==='192.168.1.12')return {id:'123456',mac:'aa:bb:cc:12:34:56',state:'ready'};
   if(ip==='192.168.1.13')return {id:'ffffff',mac:'aa:bb:cc:ff:ff:ff',state:'checking'};
   return null;
  }};
  return load.call(this,name,...args);
 });
 const Driver=require('../drivers/panel_hardware/driver');
 const driver=new Driver();
 driver.homey={app:{runtime:{localAddress:host}}};
 driver.getDevices=()=>[{getData:()=>({id:'123456'})}];
 assert.deepEqual(await driver.discoverPairingPanels(),[{address,mac,id}]);
 assert.equal(checked.filter(ip=>ip===address).length,1);
});
