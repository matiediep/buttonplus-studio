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

/** Place a new or USB recovery starter through the existing linked Home Assistant. */
async function installHomeAssistantStarter(connection,origin,panelId){
 const call=(method,route,body)=>{
  if(connection.status().url!==origin)throw new Error('The Home Assistant connection changed during panel setup.');
  return connection.request(method,route,body);
 };
 const deadline=Date.now()+180000;
 let operationId,recovering=false;
 // A simultaneous sidebar placement clears the recovery flag without replacing the draft revision.
 const recoveryConfirmed=studio=>studio.configuration.panels.some(item=>item.id===panelId&&item.hasApplied&&!item.foreignDesign)&&
  !studio.starterPanels.some(item=>item.id===panelId);
 while(Date.now()<deadline){
  if(operationId){
   const job=await call('GET','/studio/deploy/status/'+operationId);
   if(job.status==='succeeded')return;
   if(job.status==='failed'){
    if(recovering&&recoveryConfirmed(await call('GET','/studio/editor')))return;
    throw new Error(job.error);
   }
  }else{
   const studio=await call('GET','/studio/editor');
   const target=studio.starterPanels.find(panel=>panel.id===panelId);
   const panel=studio.state.panels.find(panel=>panel.id===panelId);
   const hardware=studio.configuration.panels.find(panel=>panel.id===panelId);
   if(hardware?.foreignDesign)throw new Error('This panel already has a design from another installation.');
   if(recovering&&recoveryConfirmed(studio))return;
   const recovery=target?.usbRecovery===true;
   recovering ||= recovery;
   if(!recovery&&panel?.starterVersion===StarterDesign.version&&!panel.initialDeployPending&&hardware?.activeRevision!=null)return;
   if(target&&!target.waitingFirmware){
    const inventory=await call('POST','/ha/hardware',{id:panelId,...(recovery?{resetDefault:true}:{})});
    if(recovery&&(inventory.designToken!=='00000000'||inventory.designSize!==0||inventory.canDeploy===false)){
     if(recoveryConfirmed(await call('GET','/studio/editor')))return;
     throw new Error('The panel is not empty or cannot accept a starter design.');
    }
    if(inventory.canPlaceStarter){
     const validate=state=>Icons.withCustom(studio.customIcons||[],()=>validateState(state));
     try{
      if(!recovery&&!target.pending){
       const sources=await starterSources(call,studio,{StarterDesign,StudioLanguage});
       const state=starterDesign(StarterDesign,studio.state,target,inventory.info,sources);
       state.panels.find(panel=>panel.id===panelId).starterBase=inventory.designToken;
       await call('POST','/studio/state',{
        state:validate(state),
        expectedRevision:studio.syncRevision,
       });
       continue;
      }
      const id=randomBytes(16).toString('hex');
      const body=await preparePlacement(call,studio,inventory,{panelId,operationId:id,...(recovery?{resetDefault:true,usbRecovery:true}:{starter:true})},studio.syncRevision,{
       StarterDesign,StudioLanguage,validateState:validate,
       DevicePages,DisplayModel,MqttModel,compileDesign:require('../vendor/studio/lib/native/CompileDesignInWorker').compileDesign,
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
