'use strict';

const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const Archive=require('../vendor/studio/lib/native/ConfigurationArchive');
const {validateState}=require('../vendor/studio/lib/StudioDesignModel');
const Icons=require('../vendor/studio/settings/icon-library');
const StarterDesign=require('../vendor/studio/settings/starter-design');
const DevicePages=require('../vendor/studio/settings/device-pages');
const DisplayModel=require('../vendor/studio/settings/display-model');
const MqttModel=require('../vendor/studio/settings/mqtt-model');
const {preparePlacement}=require('../vendor/studio/settings/home-assistant-starter');
const {installHomeAssistantStarter}=require('./home-assistant-starter.cjs');

function starterMode(runtime,id,archive){
 const placed=runtime.data.nativeApplied?.[id];
 const fingerprint=runtime.data.hardware.panels[id]?.starterFingerprint;
 return fingerprint&&placed&&(!archive||archive.starterFingerprint===fingerprint)&&
  fingerprint===Archive.designFingerprint(placed.state,id)&&
  fingerprint===Archive.designFingerprint(runtime.data.state,id)?'starter':'preserve';
}

function offers(runtime){
 const journal=runtime.data.homeAssistantHandovers||{};
 return runtime.data.state.panels.flatMap(({id,name,demo})=>{
  const record=runtime.data.hardware.panels[id];
  const pending=journal[id];
  if(demo||!record||record.homeyControllerId||record.controller?.host||!runtime.data.nativeApplied?.[id])return [];
  if(pending?pending.url!==runtime.data.homeAssistantConnection?.url:!runtime.panels?.httpPanels?.selected(id))return [];
  return [{id,name,mode:pending?.mode||starterMode(runtime,id),pending:Boolean(pending)}];
 });
}

function mqttInDesign(value){
 if(typeof value==='string')return MqttModel.isMqtt(value);
 return value&&typeof value==='object'&&Object.values(value).some(mqttInDesign);
}

function mergeDesign(studio,source){
 const incoming=structuredClone(source);
 const panel=incoming.panels[0];
 for(const key of ['starterVersion','starterBase','initialDesignSignature','initialDeployPending'])delete panel[key];
 panel.dirty=true;
 return Icons.withCustom(studio.customIcons||[],()=>validateState(Archive.mergeState(studio.state,incoming)));
}

async function placePreserved(call,id,snapshots){
 let studio=await call('GET','/studio/editor');
 let inventory=await call('POST','/ha/hardware',{id});
 if(!inventory.canDeploy){
  const state=mergeDesign(studio,snapshots.active);
  await call('POST','/studio/state',{state,expectedRevision:studio.syncRevision});
  studio=await call('GET','/studio/editor');
  const operationId=randomUUID();
  const body=await preparePlacement(call,studio,inventory,{panelId:id,operationId,preserveDesktop:true},
   studio.syncRevision,{StarterDesign,DevicePages,DisplayModel,MqttModel,
    compileDesign:require('../vendor/studio/lib/native/CompileDesignInWorker').compileDesign,
    b64:wire=>Buffer.from(wire).toString('base64')});
  await call('POST','/studio/deploy/start',body);
  const deadline=Date.now()+150000;
  do{
   const job=await call('GET','/studio/deploy/status/'+operationId);
   if(job.status==='succeeded')break;
   if(job.status==='failed')throw new Error(job.error);
   await delay(1000);
  }while(Date.now()<deadline);
  inventory=await call('POST','/ha/hardware',{id});
  if(!inventory.canDeploy)throw new Error('Home Assistant has not confirmed the transferred design yet.');
 }
 if(Archive.designFingerprint(snapshots.active,id)!==Archive.designFingerprint(snapshots.saved,id)){
  studio=await call('GET','/studio/editor');
  await call('POST','/studio/state',{state:mergeDesign(studio,snapshots.saved),expectedRevision:studio.syncRevision});
 }
}

async function transfer(runtime,id,mode){
 const connection=runtime.homeAssistant;
 const config=runtime.data.homeAssistantConnection;
 if(!config||!connection.connected)throw new Error('Connect to Home Assistant first.');
 if(runtime.operationBusy||runtime.usbBusy||runtime.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
 if(!offers(runtime).some(offer=>offer.id===id&&offer.mode===mode))
  throw new Error('The saved panel design changed. Reopen the Home Assistant connection to review it.');
 runtime.operationBusy=true;
 runtime.transferringPanel=id;
 try{
  const {native,httpPanels}=runtime.panels;
  const journal=runtime.data.homeAssistantHandovers??={};
  let saved=journal[id];
  const call=(method,route,body)=>{
   if(runtime.data.homeAssistantConnection!==config)throw new Error('The Home Assistant connection changed during the transfer.');
   return connection.request(method,route,body);
  };
  if(!saved){
   const identity=await call('GET','/studio/controller/identity');
   if(identity?.kind!=='home-assistant'||typeof identity.id!=='string')
    throw new Error('Connect to the Button+ Studio integration in Home Assistant first.');
   const version=await call('GET','/desktop/version');
   if(!/^0\.1\.\d+$/.test(version)||Number(version.split('.').at(-1))<182)
    throw new Error('Update Button+ Studio in Home Assistant to transfer this panel.');
   const record=runtime.data.hardware.panels[id];
   const mac=record.mac.toLowerCase();
   const hardware=await native.read(id);
   const archive=await native.readConfiguration(id);
   const confirmed=await native.read(id);
   const token=hardware.designToken;
   const placed=runtime.data.nativeApplied[id];
   if(confirmed.info.diagnostics?.mac?.toLowerCase()!==mac||token!==confirmed.designToken||token!==placed.token||
      archive?.panelId!==id||archive.controller.kind!=='desktop'||archive.controller.host)
    throw new Error('The panel does not have a verified Desktop configuration.');
   if(StarterDesign.firmwareBuild(hardware.info.firmware)<223)
    throw new Error('Update the panel to firmware 0.3.223 or later before transferring it.');
   if(starterMode(runtime,id,archive)!==mode)
    throw new Error('The saved panel design changed. Reopen the Home Assistant connection to review it.');
   const snapshots={active:Archive.selectState(placed.state,id),
    saved:Archive.selectState(runtime.data.state,id),icons:runtime.data.customIcons||[]};
   if(mode==='preserve'){
    if(mqttInDesign(snapshots.active)||mqttInDesign(snapshots.saved))
     throw new Error('This design uses Desktop MQTT bindings. Change these sources and actions before transferring.');
    // Check library collisions, saved draft and compiler compatibility before changing the pairing.
    for(const {name,svg} of snapshots.icons)await call('POST','/studio/icons/upload',{name,svg});
    const studio=await call('GET','/studio/editor');
    const active=mergeDesign(studio,snapshots.active);
    mergeDesign(studio,snapshots.saved);
    const compiled=await require('../vendor/studio/lib/native/CompileDesignInWorker')
     .compileDesign(active,id,hardware,undefined,undefined,studio.configuration.dateTime);
    if(compiled.switches.length)throw new Error('This design has button actions that Home Assistant cannot use.');
   }
   await connection.refresh();
   saved={url:config.url,owner:identity.id,mode,token,mac,address:httpPanels.pairing(id).address,
    fingerprint:record.starterFingerprint,snapshots};
   journal[id]=saved;
   runtime.persist();
  }
  const {url,owner,snapshots,...details}=saved;
  if(owner){
   const identity=await call('GET','/studio/controller/identity');
   if(identity?.kind!=='home-assistant'||identity.id!==owner)
    throw new Error('Reconnect to the Home Assistant installation where the transfer started.');
  }
  const body={panelId:id,...details,snapshots};
  let status=await call('POST','/ha/handover',body);
  const deadline=Date.now()+100000;
  while(!['paired','completed'].includes(status.status)&&Date.now()<deadline){
   if(status.status==='code-required'){
    const code=await native.openPairing(id);
    status=await call('POST','/ha/handover',{...body,code});
   }else if(status.status==='failed'){
    throw new Error(status.error);
   }else{
    await delay(1000);
    status=await call('GET','/ha/handover',{panelId:id});
   }
  }
  if(status.status!=='completed'){
   if(status.status!=='paired')throw new Error('Home Assistant has not confirmed pairing yet.');
   if(mode==='starter')await installHomeAssistantStarter(connection,url,id);
   else await placePreserved(call,id,snapshots);
   await call('POST','/ha/handover',{panelId:id,mac:saved.mac,token:saved.token,action:'complete'});
  }
  await connection.refresh();
  if(!runtime.data.linkedHaPanelIds?.includes(id))throw new Error('The panel has not appeared in Home Assistant yet.');
  runtime.data.beforeHomeAssistantHandover??={};
  runtime.data.beforeHomeAssistantHandover[id]=saved.snapshots;
  await httpPanels.remove(id);
  delete runtime.data.hardware.panels[id];
  delete runtime.data.nativeApplied[id];
  delete runtime.data.applied[id];
  runtime.data.state.panels=runtime.data.state.panels.filter(panel=>panel.id!==id);
  runtime.panels.live.delete(id);
  delete journal[id];
  runtime.configure();
  runtime.persist();
  return runtime.bootstrap();
 }finally{
  runtime.transferringPanel=null;
  runtime.operationBusy=false;
 }
}


module.exports={offers,starterMode,transfer};
