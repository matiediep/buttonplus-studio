'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Flows=require('../lib/StudioFlows');
const HomeyClient=require('../lib/native/PanelClient');
const DesktopClient=require('../../standalone-studio/vendor/studio/lib/native/PanelClient');

for(const Client of [HomeyClient,DesktopClient]){
 test((Client===HomeyClient?'Homey':'Desktop')+' only accepts a fresh restart acknowledgement',async()=>{
  let sends=0;
  const client=new Client({publishBinary:async(topic,nonce)=>{
   assert.equal(topic,'buttonplus/aabbcc/core/restart/set');
   assert.equal(nonce.length,4);
   const ack=topic.replace('/set','/ack');
   const stale=Buffer.from(nonce);
   stale[0]^=1;
   client.receive(ack,Buffer.concat([stale,Buffer.of(1)]),false);
   client.receive(ack,Buffer.concat([nonce,Buffer.of(1)]),true);
   client.receive(ack,Buffer.concat([nonce,Buffer.of(sends++)]),false);
  }});
  await assert.rejects(client.restartPanel('aabbcc','0.3.394'),/0.3.395/);
  assert.equal(await client.restartPanel('aabbcc','0.3.395'),true);
  await assert.rejects(client.restartPanel('aabbcc','0.3.396'),/bezig/);
  assert.equal(sends,2);
 });
}
test('Restart Flow selects one device and refuses a busy or paused panel',async()=>{
 const card=require('../app.json').flow.actions.find(item=>item.id==='panel_restart');
 assert.deepEqual(card.args.map(arg=>arg.filter),['driver_id=panel_hardware']);
 const sent=[];
 const app={studio:{busy:true},runtime:{native:{restartPanel:(...args)=>sent.push(args)}}};
 const device={getData:()=>({}),nativeId:'aabbcc',firmwareVersion:'0.3.395',homey:{app}};
 const flow=new Flows(app);
 await assert.rejects(flow.action(card.id,{device}),/paneelbewerking/);
 app.studio.busy=false;
 device.disabled=true;
 await assert.rejects(flow.action(card.id,{device}),/gepauzeerd/);
 device.disabled=false;
 await flow.action(card.id,{device});
 assert.deepEqual(sent,[['aabbcc','0.3.395']]);
});
