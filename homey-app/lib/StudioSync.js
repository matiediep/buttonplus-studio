'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const DevicePages=require('../settings/device-pages');
const {createHash}=require('node:crypto');
class StudioSync {
 constructor(studio){this.studio=studio;}
 revision(state){
  if(arguments.length===0)return this.draftRevision??=this.revision(AppliedDesigns.draft(this.studio.homey.settings));
  return createHash('sha256').update(JSON.stringify(state||null)).digest('hex');
 }
 invalidate(){this.draftRevision=undefined;this.draftPublication=undefined;this.priceTemplates=undefined;}
 priceTemplate(id){
  if(!this.priceTemplates){
   const state=AppliedDesigns.draft(this.studio.homey.settings,{layoutOnly:true});
   this.priceTemplates=new Map((state?.pageTemplates||[]).filter(template=>template.kind==='energy')
    .map(template=>[template.id,Object.fromEntries(DevicePages.energyPriceSettings.map(field=>[field,template[field]]))]));
  }
  return this.priceTemplates.get(id);
 }
 writeDraft(state){
  AppliedDesigns.saveDraft(this.studio.homey.settings,state);
  this.invalidate();
 }
 // Only retain the small status summary. Action and recovery paths still use the saved design.
 storedPublication(){
  if(!this.draftPublication){
   const studio=this.studio,state=AppliedDesigns.draft(studio.homey.settings);
   const applied=AppliedDesigns.get(studio.homey.settings);
   this.draftPublication=(state?.panels||[]).map(({id,name,demo})=>({
    id,name,demo,...studio.panelDesignVersions(state,id,applied[id]),
   }));
   this.draftRevision=this.revision(state);
  }
  return this.draftPublication;
 }
 check(expected){if(expected!==undefined&&expected!==this.revision(AppliedDesigns.draft(this.studio.homey.settings)))throw Object.assign(new Error('De configuratie is elders gewijzigd. Bewaar je concept en laad eerst de nieuwste configuratie.'),{statusCode:409,code:'CONFIGURATION_CONFLICT'});}
 read(device){
  return this.studio.app.runtime.native.readConfiguration(device.nativeId);
 }
 profile(){
  const {app}=this.studio;
  return {kind:'homey',id:app.runtime.controllerId,address:app.runtime.localAddress};
 }
 prepare(device,state,hardware,compiled,handover){
  return this.studio.placement.prepareArchive(device,state,hardware,compiled,handover);
 }
 recover(device,token,size){
  return this.studio.placement.recoverArchive(device,token,size);
 }
}
module.exports=StudioSync;
