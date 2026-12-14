'use strict';

const {randomBytes}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {validateState}=require('../vendor/studio/lib/StudioDesignModel');
const StarterDesign=require('../vendor/studio/settings/starter-design');
const DevicePages=require('../vendor/studio/settings/device-pages');
const DisplayModel=require('../vendor/studio/settings/display-model');
const MqttModel=require('../vendor/studio/settings/mqtt-model');
const StudioLanguage=require('../vendor/studio/settings/studio-language');
const Icons=require('../vendor/studio/settings/icon-library');
const {starterSources,starterDesign,preparePlacement}=require('../vendor/studio/settings/home-assistant-starter');

async function installHomeAssistantStarter(connection,origin,panelId){
 const call=(method,route,body)=>{
  if(connection.status().url!==origin)throw new Error('The Home Assistant connection changed during panel setup.');
  return connection.request(method,route,body);
 };
 const deadline=Date.now()+180000;
 let operationId;
 while(Date.now()<deadline){
  if(operationId){
   const job=await call('GET','/studio/deploy/status/'+operationId);
   if(job.status==='succeeded')return;
   if(job.status==='failed')throw new Error(job.error);
  }else{
   const studio=await call('GET','/studio/editor');
   const target=studio.starterPanels.find(panel=>panel.id===panelId);
   const panel=studio.state.panels.find(panel=>panel.id===panelId);
   const hardware=studio.configuration.panels.find(panel=>panel.id===panelId);
   if(hardware?.foreignDesign)throw new Error('This panel already has a design from another installation.');
   if(panel?.starterVersion===StarterDesign.version&&!panel.initialDeployPending&&hardware?.activeRevision!=null)return;
   if(target&&!target.waitingFirmware&&!target.usbRecovery){
    const inventory=await call('POST','/ha/hardware',{id:panelId});
    if(inventory.canPlaceStarter){
     try{
      if(!target.pending){
       const sources=await starterSources(call,studio,{StarterDesign,StudioLanguage});
       const state=starterDesign(StarterDesign,studio.state,target,inventory.info,sources);
       state.panels.find(panel=>panel.id===panelId).starterBase=inventory.designToken;
       await call('POST','/studio/state',{
        state:Icons.withCustom(studio.customIcons||[],()=>validateState(state)),
        expectedRevision:studio.syncRevision,
       });
       continue;
      }
      const id=randomBytes(16).toString('hex');
      const body=await preparePlacement(call,studio,inventory,{panelId,operationId:id,starter:true},studio.syncRevision,{
       StarterDesign,DevicePages,DisplayModel,MqttModel,compileDesign:require('../vendor/studio/lib/native/CompileDesignInWorker').compileDesign,
       b64:wire=>Buffer.from(wire).toString('base64'),
      });
      await call('POST','/studio/deploy/start',body);
      operationId=id;
     }catch(error){
      // The open Home Assistant editor can begin the same placement.
      if(!/configuratie is elders gewijzigd|er loopt al een paneelbewerking/i.test(error.message))throw error;
     }
    }
   }
  }
  await delay(2000);
 }
 throw new Error('Home Assistant has not confirmed the starter design yet.');
}

module.exports={installHomeAssistantStarter};
