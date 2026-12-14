'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {Runtime,seed}=require('../src/runtime.cjs');
const Archive=require('../vendor/studio/lib/native/ConfigurationArchive');
const {offers,starterMode,transfer}=require('../src/home-assistant-handover.cjs');

const id='abcdef',token='1234aabb',mac='00:11:22:ab:cd:ef',url='http://127.0.0.1:8123';
function fixture(){
 const state=seed({demo:true});
 Object.assign(state.panels[0],{id,demo:false});
 const fingerprint=Archive.designFingerprint(state,id);
 const runtime={data:{
  state,hardware:{panels:{[id]:{id,mac,starterFingerprint:fingerprint}}},
  nativeApplied:{[id]:{token,state:structuredClone(state)}},applied:{[id]:'original'},
  homeAssistantConnection:{url},
 },panels:{httpPanels:{selected:()=>true},live:new Map()},persist(){}};
 return {runtime,fingerprint};
}

test('starter classification protects separately saved changes and pre-existing unmarked designs',()=>{
 const {runtime,fingerprint}=fixture(),panel=runtime.data.state.panels[0];
 assert.equal(starterMode(runtime,id,{starterFingerprint:fingerprint}),'starter');
 panel.lastSave='17:05';
 panel.dirty=true;
 assert.equal(offers(runtime)[0].mode,'starter');
 panel.pages[0].name='Changed locally';
 assert.equal(offers(runtime)[0].mode,'preserve');
 panel.pages[0].name=runtime.data.nativeApplied[id].state.panels[0].pages[0].name;
 assert.equal(starterMode(runtime,id,{}),'preserve');
 delete runtime.data.hardware.panels[id].starterFingerprint;
 assert.equal(offers(runtime)[0].mode,'preserve');
});

test('a failed takeover keeps the local pairing and a retry retires it only after confirmation',async()=>{
 const {runtime}=fixture();
 const events=[];
 const details={url,mode:'starter',token,mac,address:'192.168.1.77',snapshots:{}};
 runtime.data.homeAssistantHandovers={[id]:details};
 runtime.panels.native={openPairing:()=>assert.fail('an authenticated handover should resume')};
 runtime.panels.httpPanels.remove=async()=>events.push('remove');
 runtime.bootstrap=()=>runtime.data.state;
 runtime.configure=()=>{};
 let confirmed=false;
 runtime.homeAssistant={
  connected:true,
  async link(){return {shared:1};},
  async refresh(){runtime.data.linkedHaPanelIds=[id];return {connected:true};},
  async request(method,route,body){
   assert.equal(route,'/ha/handover');
   if(body.action==='complete')assert.fail('the existing placement should be reused');
   events.push('status');
   return confirmed?{status:'completed'}:{status:'failed',error:'transport interrupted'};
  },
 };
 await assert.rejects(transfer(runtime,id,'starter'),/transport interrupted/);
 assert.equal(runtime.data.homeAssistantHandovers[id],details);
 assert.equal(runtime.data.state.panels[0].id,id);
 assert.deepEqual(events,['status']);
 const request=(route,body)=>Runtime.prototype.dispatchRequest.call(runtime,'POST',route,body);
 assert.deepEqual(await request('/desktop/ha/link',{url,token:'test-token'}),{shared:1});
 confirmed=true;
 await request('/desktop/ha/refresh',{});
 await request('/desktop/ha/refresh',{retryTransfer:true});
 assert.deepEqual(events,['status']);
 await request('/desktop/ha/transfer-panel',{panelId:id,mode:'starter'});
 assert.deepEqual(events,['status','status','remove']);
 assert.deepEqual(runtime.data.state.panels,[]);
 assert.equal(runtime.data.beforeHomeAssistantHandover[id],details.snapshots);
});
