'use strict';

const AppliedDesigns=require('../../StudioAppliedDesigns');
const Configuration=require('../../StudioConfiguration');

class PlacementArchive {
 constructor(placement){
  this.placement=placement;
  this.studio=placement.studio;
  this.jobs=new Map();
 }

 /** Verifies the active archive and appends the configuration to the compiled design. */
 async prepare(device,state,hardware,compiled,handover){
  const Archive=require('../../native/ConfigurationArchive');
  if(handover&&!Archive.supported(hardware.info.firmware))throw new Error('Het paneel ondersteunt geen beveiligde configuratieoverdracht.');
  if(!Archive.supported(hardware.info.firmware))return compiled.wire;
  const native=this.studio.app.runtime.native;
  const applied=AppliedDesigns.get(this.studio.homey.settings)[device.getData().id];
  if(!handover&&hardware.designSize>0&&(!applied?.active||applied.native?.token!==hardware.designToken))
   throw new Error('Het paneel bevat een nieuwere configuratie. Laat Studio deze eerst teruglezen.');
  const savedRevision=!handover&&applied?.active&&applied.native?.token===hardware.designToken?
   applied.native.configurationRevision:undefined;
  const knownRevision=Number.isInteger(savedRevision)&&savedRevision>0?savedRevision:undefined;
  const current=handover||hardware.designSize>0&&knownRevision===undefined?
   await native.readConfiguration(device.nativeId):null;
  // The status token anchors the archive revision in the same active design.
  const status=await native.readDesign(device.nativeId);
  if(status.subarray(0,4).toString('hex')!==hardware.designToken)
   throw new Error('Het paneel is intussen gewijzigd. Open de nieuwste configuratie.');
  if(handover){
   if(handover.designToken!==hardware.designToken||
      (!this.placement.setup.canPlaceStarter(hardware)&&
       (current?.controller.kind!=='desktop'||current.controller.host||current.panelId!==device.nativeId)))
    throw new Error('De actieve configuratie komt niet van Studio Desktop.');
  }
  const value=Archive.create(state,device.getData().id,{panelId:device.nativeId,controller:this.studio.sync.profile(),settings:this.studio.backup.backupSettings(),
   customIcons:this.studio.icons.list(),bindings:{values:compiled.values,switches:compiled.switches,pageCount:compiled.pageCount,sortedCoverPresets:compiled.sortedCoverPresets,localPageRoutes:compiled.localPageRoutes,contextButtons:compiled.contextButtons}});
  Configuration.restoreNtpServer(value.state.panels,Configuration.dateTime(this.studio.homey));
  compiled.configurationRevision=(knownRevision??current?.revision??0)+1;
  return Archive.append(compiled.wire,Archive.encode(value,compiled.configurationRevision,hardware.designToken));
 }
 recover(device,token,size){
  const id=device.getData().id;if(this.jobs.has(id))return this.jobs.get(id);
  const job=this.recoverNow(device,token,size).finally(()=>this.jobs.delete(id));this.jobs.set(id,job);return job;
 }
 async recoverNow(device,token,size){
  if(this.studio.busy)return false;
  this.studio.busy=true;
  try{return await this.recoverUnlocked(device,token,size);}
  finally{this.studio.busy=false;}
 }
 async recoverUnlocked(device,token,size){
  const Archive=require('../../native/ConfigurationArchive');
  const studio=this.studio;
  const id=device.getData().id;
  if(!Archive.supported(device.firmwareVersion)||this.placement.uploading.has(id))return false;
  const archive=await studio.sync.read(device);if(!archive)return false;
  if(!archive.bindings||!Array.isArray(archive.bindings.values)||!Array.isArray(archive.bindings.switches))throw new Error('De live koppelingen ontbreken in de herstelconfiguratie.');
  if(archive.panelId!==device.nativeId)throw new Error('De herstelconfiguratie hoort bij een ander paneel.');
  const native=studio.app.runtime.native;
  const hardware=await native.read(device.nativeId);
  if(hardware.designToken!==token||hardware.designSize!==size)throw new Error('Het ontwerp veranderde tijdens het uitlezen. Probeer opnieuw.');
  const value=archive;
  if(value.controller.kind==='homey'&&value.controller.id!==studio.app.runtime.controllerId){
   // A reinstall has a new controller ID. Only an explicitly paired, MAC-checked device reaches recovery.
   studio.log('recovery',id,'Configuratie van de eerdere Homey-koppeling hersteld.');
  }
  const incoming=structuredClone(value.state);incoming.panels[0].id=id;
  const current=AppliedDesigns.draft(studio.homey.settings)||studio.seed();
  const known=AppliedDesigns.get(studio.homey.settings)[id];
  if(known&&studio.designSignature(current,id)!==studio.designSignature(known.state,id))studio.homey.settings.set('studioSyncDrafts',{...studio.homey.settings.get('studioSyncDrafts'),[id]:{at:new Date().toISOString(),state:current}});
  const originalIcons=studio.icons.list();
  const restoredIcons=studio.icons.combined(value.customIcons||[]).icons;
  Configuration.restoreNtpServer(incoming.panels,value.settings?.dateTime);
  const fresh=Object.keys(AppliedDesigns.get(studio.homey.settings)).length===0;
  const state=Archive.mergeState(current,incoming);
  const appliedState=structuredClone(state),placed=appliedState.panels.find(p=>p.id===id);placed.dirty=false;delete placed.initialDeployPending;delete placed.initialDesignSignature;delete placed.starterBase;
  const slots=studio.homey.settings.get('studioSlots')||{};
  if(!slots[id]){const used=new Set(Object.values(slots).map(v=>v.display));const display=Array.from({length:13},(_,i)=>i).find(i=>!used.has(i));if(display===undefined)throw new Error('Geen vrije paneelpositie.');slots[id]={display,buttons:[display*3,display*3+1,display*3+2]};}
  const stored=structuredClone(studio.homey.settings.get('brokerConfigurationItems')||[]);
  for(const broker of value.settings?.brokers||[])if(broker.brokerid!=='homey'&&!broker.protected&&!stored.some(b=>b.brokerid===broker.brokerid))stored.push(broker);
  const Icons=require('../../../settings/icon-library');Icons.setCustom(restoredIcons);
  const {compileDesign}=require('../../native/CompileDesignInWorker');
  try{await compileDesign(appliedState,id,hardware,value.bindings.values);}
  finally{Icons.setCustom(originalIcons);}
  // Do not reconstruct delta hashes from a newer compiler: the first subsequent deployment is full.
  // Runtime indices must be those actually stored with the installed binary, not newly allocated indices.
  const foreignController=value.controller.kind!=='homey';
  const snapshot={at:new Date().toISOString(),state:appliedState,pageCount:value.bindings.pageCount,active:!foreignController,verified:true,native:{...value.bindings,token,configurationRevision:archive.revision,foreignController}};
  studio.icons.write(restoredIcons);
  studio.homey.settings.set('brokerConfigurationItems',stored);
  if(fresh&&value.settings){
   if(typeof value.settings.logEnabled==='boolean')studio.homey.settings.set('logEnabled',value.settings.logEnabled);
   if(stored.some(b=>b.brokerid===value.settings.defaultBroker))studio.homey.settings.set('defaultBroker',value.settings.defaultBroker);
  }
  studio.sync.writeDraft(state);studio.homey.settings.set('studioSlots',slots);
  AppliedDesigns.save(studio.homey.settings,{...AppliedDesigns.get(studio.homey.settings),[id]:snapshot});
  studio.sync.invalidate();
  studio.homey.settings.set('studioConfigurationRevisions',{...studio.homey.settings.get('studioConfigurationRevisions'),[id]:archive.revision});
  if(foreignController){
   this.placement.designConflicts.add(id);
   return false;
  }
  this.placement.designConflicts.delete(id);const stopping=device.bindings.stop();device.nativeDesignReady=true;studio.resumeNativeBindings(device,id,stopping,token,snapshot.pageCount);
  studio.log('recovered',id,`Configuratieversie ${archive.revision} vanaf het paneel geladen.`);return true;
 }
}

module.exports=PlacementArchive;
