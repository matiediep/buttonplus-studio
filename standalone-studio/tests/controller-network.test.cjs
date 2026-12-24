'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const {interfaces}=require('../src/local-networks.cjs');
const panelRoute=require('../src/panel-route.cjs');
const {DesktopPanelConnection}=require('../src/features/panel-connection/DesktopPanelConnection.cjs');

/** Model physical and virtual adapters without changing any host settings. */
function adapter(address){
 return [{family:'IPv4',address,netmask:'255.255.255.0',internal:false}];
}

test('hide virtual and link-local interfaces without hiding distinct physical adapters',t=>{
 t.mock.method(os,'networkInterfaces',()=>({
  'vEthernet (WSL)':adapter('172.21.1.1'),en2:adapter('169.254.1.1'),docker0:adapter('172.17.0.1'),
  en0:adapter('192.168.10.1'),en1:adapter('192.168.10.2'),
 }));
 assert.deepEqual(interfaces().map(item=>item.address),['192.168.10.1','192.168.10.2']);
});

test('route lookup uses only numeric IPv4 and resolves a real local interface',async t=>{
 assert.equal(await panelRoute('example.org'),null);
 const network=interfaces()[0];
 if(!network)return t.skip('No LAN');
 assert.equal(await panelRoute(network.address),network.address);
});

test('a stale saved listener stays untouched until a new code is used',async t=>{
 const network=interfaces()[0];
 if(!network)return t.skip('No LAN');
 const id='123456',mac='00:11:22:12:34:56',old='192.0.2.23';
 const runtime={data:{hardware:{panels:{[id]:{kind:'studio',mac,localAddress:old}},
  http:{address:old,panels:{[id]:{}}}},state:{panels:[{id}]}},log:t.mock.fn()};
 const connection=new DesktopPanelConnection(runtime,{},{});
 t.after(()=>connection.close());
 await connection.start();
 assert.equal(runtime.log.mock.callCount(),1);
 assert.equal(runtime.data.hardware.http.address,old);
 const options={address:network.address,expectedId:id,code:'@retry'};
 await assert.rejects(connection.pair(options,true),/CONFIG/);
 connection.inspectForPair=async()=>({kind:'studio',id,mac});
 connection.panelHttp=async address=>{
  assert.equal(address,network.address);
  throw new Error('new listener selected');
 };
 await assert.rejects(connection.pair({...options,code:'ABCDE'},true),/new listener selected/);
});

test('switching adapter restores the listener on rejection and keeps a confirmed offer for retry',async t=>{
 const id='123456',mac='00:11:22:12:34:56',old='192.168.10.1',selected='192.168.10.2';
 t.mock.method(os,'networkInterfaces',()=>({en0:adapter(old),en1:adapter(selected)}));
 const runtime={data:{hardware:{panels:{},http:{address:old,panels:{[id]:{}}}},state:{panels:[]}}};
 const connection=new DesktopPanelConnection(runtime,{},{});
 t.after(()=>connection.close());
 connection.inspectForPair=async()=>({kind:'studio',id,mac});
 let reason='wrong code',confirmed=false;
 connection.panelHttp=async address=>connection.httpPanels={address,close:async()=>{},retryIdentity:()=>confirmed?{id}:null,pair:async()=>{throw new Error(reason);}};
 await connection.panelHttp(old);
 const options={address:'127.0.0.1',localAddress:selected,expectedId:id,confirmStandalone:true,code:'ABCDE'};
 await assert.rejects(connection.pair(options),/wrong code/);
 assert.equal(connection.httpPanels.address,old);
 confirmed=true;
 reason='[BP-LINK 192.168.10.2 0 1234 1235 000 00]';
 await assert.rejects(connection.pair(options),/BP-LINK/);
 assert.equal(connection.httpPanels.address,selected);
});
