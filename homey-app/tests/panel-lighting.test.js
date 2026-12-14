'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const StudioFlows=require('../lib/StudioFlows');
const editions={homey:require('../lib/native/PanelClient'),desktop:require('../../standalone-studio/vendor/studio/lib/native/PanelClient')};

for(const [edition,PanelClient] of Object.entries(editions)){
 test(edition+' keeps screen auto dimming independent from the separate rear mode',async()=>{
  let rear=Buffer.of(0,0x11,0x22,0x33,75,25);
  const writes=[];
  const prefix='buttonplus/aabbcc/core/';
  const client=new PanelClient({publishBinary:async(topic,payload)=>{
   const route=topic.slice(prefix.length);
   writes.push([route,payload]);
   if(route==='hardware/get')client.receive(prefix+'hardware/state',Buffer.of(1,3,3,1,0,0),false);
   else if(route==='rear-light/get')client.receive(prefix+'rear-light/state',rear,false);
   else if(route==='rear-light/set'){
    rear=Buffer.concat([payload,Buffer.of(33)]);
    client.receive(prefix+'rear-light/ack',Buffer.concat([Buffer.of(0),payload]),false);
   }else client.receive(topic.replace('/set','/ack'),Buffer.of(0),false);
  }});
  await client.setAutoDimming('aabbcc',true);
  assert.deepEqual(await client.updateRearLighting('aabbcc',{mode:'auto',percent:50}),
   {mode:'auto',color:'#112233',percent:50,actual:33});
  await client.setBrightness('aabbcc',{main:0,mini:undefined,led:75});
  assert.deepEqual(writes.map(([route])=>route),['auto-dim/set','hardware/get','rear-light/get','rear-light/set',
   'rear-light/get','hardware/get','brightness/main/set','brightness/led/set']);
  assert.deepEqual(writes[0][1],Buffer.of(1));
  assert.equal(String(writes[6][1]),'0');
  await assert.rejects(client.setBrightness('aabbcc',{main:25,mini:101}),/helderheid/);
  assert.equal(writes.length,8);
 });
 test(edition+' rejects an RGB command on a V1 screen without bars before changing screen brightness',async()=>{
  const prefix='buttonplus/aabbcc/core/';
  const writes=[];
  const client=new PanelClient({publishBinary:async topic=>{
   writes.push(topic);
   client.receive(prefix+'hardware/state',Buffer.of(1,1,3,0,0,0),false);
  }});
  await assert.rejects(client.setBrightness('aabbcc',{main:20,led:50}),/geen RGB-leds/);
  await assert.rejects(client.updateRearLighting('aabbcc',{mode:'fixed',color:'#112233'}),/geen RGB-leds/);
  assert.deepEqual(writes,[prefix+'hardware/get',prefix+'hardware/get']);
 });

}

test('Homey brightness Flow accepts partial levels and routes the fixed or automatic modes',async()=>{
 const calls=[];
 const native={
  setBrightness:async(id,levels)=>calls.push([id,levels]),
  setAutoDimming:async()=>{},
  updateRearLighting:async(_,changes)=>changes,
  readRearLighting:async()=>({mode:'fixed'}),
 };
 const panel={getData:()=>({id:'p'}),nativeId:'aabbcc',autoBrightness:{enabled:false},
  homey:{app:{runtime:{native}}},
  applyAutoBrightnessState:async state=>{panel.autoBrightness=state;},
  applyRearLightingState:async lighting=>{panel.rearLighting=lighting;}};
 const flows=new StudioFlows({homey:{},studio:{devices:()=>[panel]}});
 await flows.action('set_dim',{device:panel,large:33.4,led:0});
 assert.deepEqual(calls,[['aabbcc',{main:33,mini:undefined,led:0}]]);
 await flows.action('set_panel_auto_dim',{device:panel,mode:'auto'});
 assert.equal(await flows.condition('panel_auto_dim',{device:panel}),true);
 await flows.action('set_panel_rear_lighting',{device:panel,mode:'auto',percent:30});
 assert.deepEqual(panel.rearLighting,{mode:'auto',percent:30});
 assert.equal(await flows.condition('panel_rear_lighting_mode',{device:panel,mode:'fixed'}),true);
 assert.equal(await flows.condition('panel_auto_dim',{device:panel}),true);
});

test('Homey RGB card only offers panels with detected RGB LEDs',()=>{
 const panel=(id, types)=>({
  getData:()=>({id}),getName:()=>id,
  configuration:types&&{info:{connectors:types.map((type,id)=>({type,id}))}},
 });
 const panels=[panel('V1-scherm',[3]),panel('Gemengd',[3,1]),panel('V2-scherm',[2]),
  panel('Onbekend',[4]),panel('Nog niet uitgelezen')];
 const flows=new StudioFlows({homey:{},studio:{devices:()=>panels}});
 assert.deepEqual(flows.choices('rgb_panel',{}).map(({id})=>id),['Gemengd','V2-scherm']);
});
