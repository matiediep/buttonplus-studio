'use strict';

const {randomUUID}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const {join}=require('node:path');
const AppliedDesigns=require('../../StudioAppliedDesigns');
const StarterDesign=require('../../../settings/starter-design');

/** Owns placement setup for newly paired, USB-recovered and transferred panels. */
class PlacementSetup {
  #automaticHandovers=new Set();
  #starterJobs=new Map();

  /** Uses the placement feature and its existing firmware and design integrations. */
  constructor(placement) {
    this.studio=placement.studio;
  }

  /** Reads the recorded firmware migration for the panel. */
  starterMigration(id) {
    return this.studio.homey.settings.get('studioStarterMigration195')?.[id];
  }

  /** Stores migration progress so placement can resume after a restart. */
  rememberStarterMigration(id,record) {
    const previous=this.studio.homey.settings.get('studioStarterMigration195')||{};
    this.studio.homey.settings.set('studioStarterMigration195',{...previous,[id]:record});
  }

  /** Checks whether the panel still needs automatic starter placement. */
  starterRequired(device) {
    const id=device.getData().id;
    if(this.desktopHandover(id))return false;
    const panel=AppliedDesigns.draft(this.studio.homey.settings,{layoutOnly:true})?.panels.find(item=>item.id===id);
    const build=StarterDesign.firmwareBuild(device.firmwareVersion);
    const migration=this.starterMigration(id);
    const observed=device.confirmedDesignToken??device.configuration?.designToken;
    const placed=AppliedDesigns.runtime(this.studio.homey.settings)[id];
    const initialPending=panel?.initialDeployPending===true&&
      !(observed&&placed?.active&&placed.verified&&placed.native?.token===observed);
    return Number.isInteger(build)&&(!panel||initialPending||
      !!migration&&!migration.completed||build<StarterDesign.minimumFirmware);
  }

  /** Queues starter placement or starts a pending Desktop handover. */
  queueStarter(device) {
    const id=device.getData().id;
    if(this.desktopHandover(id)){
      if(this.studio.busy||device.stopped||device.disabled||device.repairing)return;
      if(this.#automaticHandovers.has(id))return;
      try{
        this.studio.startDesktopHandover(id);
        this.#automaticHandovers.add(id);
      }catch(error){this.studio.log('error',id,error.message);}
      return;
    }
    if(!this.starterRequired(device))return;
    if(this.#starterJobs.has(id))return;
    const job=(this.starterQueue||Promise.resolve()).then(async()=>{
        if(await this.studio.installStarter(device)==='updated')await this.studio.installStarter(device);
      }).catch(error=>this.studio.log('error',id,`Standaardconfiguratie: ${error.message}`))
      .finally(()=>this.#starterJobs.delete(id));
    this.starterQueue=job;
    this.#starterJobs.set(id,job);
  }

  /** Updates prerequisite firmware when needed and places the unedited starter draft. */
  async installStarter(device) {
    const {studio}=this;
    const ready=()=>!studio.busy&&!['uploading','running'].includes(studio.firmwareService?.job?.status)&&
      !device.stopped&&!device.disabled&&!device.repairing&&this.starterRequired(device);
    if(!ready())return;
    const id=device.getData().id, settings=studio.homey.settings;
    const current=()=>AppliedDesigns.draft(settings)||studio.seed();
    const hardware=await studio.readConfirmed(device);
    if(!ready())return;
    const build=StarterDesign.firmwareBuild(hardware.info.firmware);
    const blank=this.canPlaceStarter(hardware);
    let migration=this.starterMigration(id);
    const needsStarterFirmware=build<StarterDesign.minimumFirmware||
      build<StarterDesign.bundledFirmware&&(blank||migration&&!migration.completed);
    if(needsStarterFirmware){
      const owned=await this.ownsActiveDesign(device,hardware);
      if(!blank&&!owned)return;
      if(!migration){
        migration={token:hardware.designToken,from:hardware.info.firmware};
        this.rememberStarterMigration(id,migration);
      }
      if(!migration.completed&&migration.token!==hardware.designToken)return;
      const file=await readFile(join(__dirname,'../../../vendor/firmware/Studio-0.3.'+StarterDesign.bundledFirmware+'.bpf'));
      if(!ready())return;
      const operationId=randomUUID();
      studio.firmwareUpdates.stage(id,operationId,file);
      studio.firmwareUpdates.start(operationId);
      await studio.firmwareUpdates.get(operationId).finished;
      const result=studio.firmwareUpdates.get(operationId);
      if(result.status!=='succeeded')throw new Error(result.error);
      await device.refresh();
      return 'updated';
    }
    if(!blank&&!(migration&&!migration.completed&&migration.token===hardware.designToken&&
      await this.ownsActiveDesign(device,hardware)))return;
    let state=current();
    let panel=state.panels.find(item=>item.id===id);
    if(panel?.starterBase!==hardware.designToken||panel?.initialDeployPending!==true){
      state=await studio.createStarterDesign(device,hardware,current);
      if(!ready())return;
      state=require('../../StudioDesignModel').validateState(state);
      panel=state.panels.find(item=>item.id===id);
      panel.starterBase=hardware.designToken;
      panel.initialDesignSignature=studio.designSignature(state,id);
      studio.sync.writeDraft(state);
    }
    if(studio.designSignature(state,id)===panel.initialDesignSignature)await studio.deploy(id,{starter:true});
  }

  /** Checks whether the panel reports an empty active design. */
  canPlaceStarter(hardware) {
    return hardware.designToken==='00000000'&&hardware.designSize===0;
  }

  /** Restores a starter after USB recovery has left a paired panel empty. */
  async placeUsbRecoveryStarter(device) {
    const {studio}=this;
    const id=device.getData().id;
    try {
      const hardware=await studio.readConfirmed(device);
      if(!this.canPlaceStarter(hardware))return {};
      if(!(StarterDesign.firmwareBuild(hardware.info.firmware)>=StarterDesign.minimumFirmware))return {};
      const draft=AppliedDesigns.draft(studio.homey.settings);
      if(!draft?.panels.some(panel=>panel.id===id)){
        this.queueStarter(device);
        return {};
      }
      const state=await studio.createStarterDesign(device,hardware,()=>draft,{rebuild:true});
      await studio.deploy(id,{state,blankRecovery:true});
      return {starterPlaced:true};
    }catch(error){
      studio.log('error',id,`Standaardconfiguratie: ${error.message}`);
      return {starterError:error.message};
    }
  }

  /** Reads the pending Desktop handover for the panel. */
  desktopHandover(id) {
    return this.studio.homey.settings.get('studioDesktopHandovers')?.[id];
  }

  /** Records or clears a transfer after the controller authorizes it. */
  rememberDesktopHandover(id,handover) {
    const pending={...this.studio.homey.settings.get('studioDesktopHandovers')};
    if(handover)pending[id]=handover;
    else{
      delete pending[id];
      this.#automaticHandovers.delete(id);
    }
    this.studio.homey.settings.set('studioDesktopHandovers',pending);
  }

  /** Starts the pending transfer or reports the already placed design. */
  startDesktopHandover(id,operationId) {
    const {studio}=this;
    const handover=this.desktopHandover(id);
    if(!handover){
      studio.device(id);
      if(studio.publication(AppliedDesigns.draft(studio.homey.settings),id).hasApplied)
        return {panelId:id,status:'succeeded'};
      throw new Error('Er staat geen overdracht klaar voor dit paneel.');
    }
    return studio.startDeployment(id,operationId,false,handover);
  }

  /** Checks the confirmed token and archive controller before replacing an active design. */
  async ownsActiveDesign(device,hardware) {
    const {studio}=this;
    const applied=AppliedDesigns.runtime(studio.homey.settings)[device.getData().id];
    if(!applied?.active||!applied.verified||applied.native?.foreignController||
       applied.native?.token!==hardware.designToken)return false;
    const archive=await studio.sync.read(device);
    return !archive||archive.controller.kind==='homey'&&archive.controller.id===studio.app.runtime.controllerId;
  }
}

module.exports=PlacementSetup;
