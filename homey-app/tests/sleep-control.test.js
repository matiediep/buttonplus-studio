'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const Flows=require('../lib/StudioFlows');
for(const [name,Client]of Object.entries({homey:require('../lib/native/PanelClient'),desktop:require('../../standalone-studio/vendor/studio/lib/native/PanelClient')})){
 test(`${name}: sleep commands use fresh correlated acknowledgments and read actual state`,async()=>{
  let mode=0,asleep=false,automatic=false;
  const client=new Client({publishBinary:async(topic,bytes)=>{
   const prefix='buttonplus/aabbcc/core/sleep/';
   if(topic===prefix+'set'){
    mode=bytes[4]===4?mode:bytes[4];asleep=bytes[4]===1;automatic=mode===2;
    const stale=Buffer.from(bytes);stale[0]^=1;client.receive(prefix+'ack',Buffer.concat([stale,Buffer.of(0)]),false);
    client.receive(prefix+'ack',Buffer.concat([bytes,Buffer.of(0)]),true);
    client.receive(prefix+'ack',Buffer.concat([bytes,Buffer.of(0)]),false);
   }else{
    const state=Buffer.of(1,+asleep,+automatic,mode);
    client.receive(prefix+'state',state,false);
    client.receive(prefix+'state',Buffer.concat([bytes,state]),false);
   }
  }});
  assert.deepEqual(await client.controlSleep('aabbcc','once'),{asleep:true,automatic:false,mode:'once'});
  assert.deepEqual(await client.controlSleep('aabbcc','auto'),{asleep:false,automatic:true,mode:'auto'});
  assert.deepEqual(await client.controlSleep('aabbcc','wake'),{asleep:false,automatic:true,mode:'auto'});
  assert.deepEqual(await client.controlSleep('aabbcc','awake'),{asleep:false,automatic:false,mode:'awake'});
  await assert.rejects(client.controlSleep('aabbcc','invalid'),/Onbekende/);
  assert.equal(Client.decodeSleepState(Buffer.of(1,2,0,1)),null);
 });
}
function device(){
 const filename=path.join(__dirname,'../drivers/panel_hardware/device.js'),local=createRequire(filename),context={Buffer,module:{exports:{}},require:id=>id==='homey'?{Device:class{}}:local(id)};
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),context);const p=new context.module.exports();
 const caps={},events=[];p.nativeId='aabbcc';p.buttonId='p';p.firmwareVersion='0.3.118';p.getSetting=()=>'';
 p.safeSetCapabilityValue=async(k,v)=>{caps[k]=v;};p.homey={app:{studio:{busy:false},runtime:{native:{readSleepState:async()=>({asleep:false,automatic:true,mode:'auto'}),controlSleep:async()=>({asleep:true,automatic:false,mode:'once'})},flows:{fire:async(...args)=>events.push(args)}}}};
 return {p,caps,events};
}
test('device keeps asleep and automatic separate; ignores retained status and blocks old firmware',async()=>{
 const {p,caps,events}=device();
 await p.readSleepState();assert.equal(caps.panel_sleeping,false);assert.equal(caps.panel_sleep_automatic,true);assert.equal(events.length,0);
 await p.receive({id:'p',path:'core/sleep/state',data:Buffer.of(1,1,0,1),retained:true});assert.equal(caps.panel_sleeping,false);
 await p.controlSleep('once');assert.equal(caps.panel_sleeping,true);assert.equal(caps.panel_sleep_automatic,false);assert.equal(events[0][0],'sleep_state_changed');
 p.firmwareVersion='0.3.116';await assert.rejects(p.controlSleep('awake'),/0\.3\.118/);await assert.rejects(p.readSleepState(),/0\.3\.118/);
});
test('Flow actions and conditions use live device state and propagate unavailable status',async()=>{
 const modes=[],p={getData:()=>({id:'p'}),controlSleep:async mode=>modes.push(mode),readSleepState:async()=>({asleep:true,automatic:false})};
 const f=new Flows({studio:{devices:()=>[p]},homey:{}});
 for(const action of ['once','auto','wake','awake'])assert.equal(await f.action('panel_sleep_'+action,{device:p}),true);
 assert.deepEqual(modes,['once','auto','wake','awake']);
 assert.equal(await f.condition('panel_is_sleeping',{device:p}),true);assert.equal(await f.condition('panel_sleep_automatic',{device:p}),false);
 p.readSleepState=async()=>{throw new Error('offline');};await assert.rejects(f.condition('panel_is_sleeping',{device:p}),/offline/);
});
test('lighting mode triggers are scoped and disregard changes to percentages alone',async()=>{
 const {p,events}=device();
 await p.applyAutoBrightnessState({enabled:false,main:60,mini:35});
 await p.applyRearLightingState({mode:'fixed',actual:25});
 await p.applyAutoBrightnessState({enabled:false,main:35,mini:15});
 assert.equal(events.length,0);
 await p.applyAutoBrightnessState({enabled:true,main:20,mini:8});
 await p.applyRearLightingState({mode:'auto',actual:10});
 assert.deepEqual(events.map(([, ,tokens,state])=>[tokens.mode,state.target]),[['auto','screens'],['auto','rear']]);
 const f=new Flows({homey:{}});
 assert.equal(f.matches({target:'rear'},events[0][3]),false);
 assert.equal(f.matches({target:'rear'},events[1][3]),true);
});
