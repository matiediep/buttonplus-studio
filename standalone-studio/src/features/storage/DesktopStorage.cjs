'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const DesignVersions=require('../../design-versions.cjs');
const BackupFirmware=require('../../../vendor/studio/lib/BackupFirmware');
const {validateState}=require('../../../vendor/studio/lib/StudioDesignModel');
const DevicePages=require('../../../vendor/studio/settings/device-pages');
const Palette=require('../../../vendor/studio/settings/color-palette');
const IconLibrary=require('../../../vendor/studio/settings/icon-library');
const OpenMeteo=require('../../../vendor/studio/lib/OpenMeteo');

/** Removes the bundled demo panel only if it was never changed or placed. */
function removeUnusedDefaultPanel(data, seed) {
  const index=data.state.panels.findIndex(panel=>panel.id==='desktop-demo'&&panel.demo);
  if(index<0||Object.hasOwn(data.applied||{},'desktop-demo'))return false;
  const example=validateState(seed({demo:true}));
  if(!isDeepStrictEqual(data.state.panels[index],example.panels[0]))return false;
  for(const key of ['screens','modules']){
    if(!example[key].every(item=>isDeepStrictEqual(item,data.state[key].find(value=>value.id===item.id))))return false;
  }
  data.state.panels.splice(index,1);
  return true;
}

/** Owns the local Desktop profile, design saves and configuration backup workflow. */
class DesktopStorage {
  #credentials;

  /** Opens the profile or creates the initial data for a new installation. */
  constructor(directory,{profile,seed,onCleanupError}) {
    this.file=path.join(directory,'studio.json');
    this.designVersions=new DesignVersions(directory);
    this.seed=seed;
    this.onCleanupError=onCleanupError;
    this.#credentials=profile?.credentials;
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    // A damaged file must never silently replace an existing design with defaults.
    const stored=profile ? profile.data : (fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):null);
    if(stored && Object.hasOwn(stored,'protectedCredentials'))throw new Error('Open the protected profile in Studio Desktop.');
    this.data=stored?this.designVersions.load(stored):{
      format:'buttonplus-desktop',version:1,independentPagesV1:true,state:seed(),applied:{},brokers:[],
      credential:randomBytes(24).toString('hex'),
    };
  }

  /** Normalizes saved designs and placement references during startup. */
  initializeDesigns(dateTime,placedTemplateIds) {
    this.data.dateTime=dateTime;
    for(const [id,signature] of Object.entries(this.data.applied||{}))
      if(typeof signature==='string'&&!/^[a-f0-9]{64}$/.test(signature))
        this.data.applied[id]=createHash('sha256').update(signature).digest('hex');
    this.data.hardware??={panels:{}};
    IconLibrary.setCustom(this.data.customIcons||[]);
    this.data.state=validateState(this.data.state);
    DevicePages.normalizeTemplateNames(this.data.state,{preferredIds:this.data.state.panels.flatMap(panel=>placedTemplateIds(panel.id))});
    Palette.addTemplateColors(this.data.state);
  }

  /** Removes obsolete startup data after the runtime has wired its services. */
  cleanupLegacyProfile() {
    const removedDefaultPanel=removeUnusedDefaultPanel(this.data,this.seed);
    if(!this.data.independentPagesV1){
      try{
        const state=require('../../../vendor/studio/settings/page-ownership').separate(this.data.state);
        if(state!==this.data.state)validateState(state);
        const changed={state,previous:this.exportBackup(),independentPagesV1:true};
        this.#writeProfile({...this.data,...changed});
        Object.assign(this.data,changed);
      }catch(error){
        // Never activate a partially converted profile or discard the old recovery point.
        this.onCleanupError(error);
      }
    }
    if (removedDefaultPanel||Object.hasOwn(this.data,'mqttTopics')) {
      delete this.data.mqttTopics;
      this.persist();
    }
  }

  /** Commits the active profile and its referenced designs. */
  persist() {
    this.#writeProfile(this.data);
  }
  /** Commits a complete profile after writing the designs it references. */
  #writeProfile(profile) {
    const {encoded,retained}=this.designVersions.prepare(profile);
    const temp=this.file+'.tmp';
    const contents=this.#credentials ? this.#credentials.seal(encoded) : encoded;
    fs.writeFileSync(temp,JSON.stringify(contents,null,2),{mode:0o600});
    fs.renameSync(temp,this.file);
    try {this.designVersions.collect(retained);}
    catch(error){this.onCleanupError(error);}
  }

  /** Computes the editor revision without transient panel display metadata. */
  revision() {
    const state=this.data.state;
    const panels=state.panels.map(({dirty,lastSave,...panel})=>panel);
    return createHash('sha256').update(JSON.stringify({...state,panels})).digest('hex');
  }
  /** Rejects a save or restore based on a stale configuration. */
  checkRevision(expectedRevision) {
    if(expectedRevision!==this.revision())throw Object.assign(
      new Error('De configuratie is elders gewijzigd. Bewaar je concept en laad eerst de nieuwste configuratie.'),
      {statusCode:409,code:'CONFIGURATION_CONFLICT'});
  }
  /** Validates and saves a local design using the current panel rules. */
  save(state,{busy,placedTemplateIds,validateSources,syncSources}) {
    if(busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
    const checked=validateState(structuredClone(state));
    DevicePages.assertUniqueTemplateNames(checked);
    const previous=this.data.state;
    const placed=new Set(previous.panels.flatMap(panel=>placedTemplateIds(panel.id)));
    DevicePages.checkTemplateRemoval(previous,checked,placed);
    if(checked.panels.some(p=>!this.data.state.panels.some(old=>old.id===p.id&&old.demo===p.demo)))throw new Error("Pair physical panels first.");
    for(const panel of checked.panels)if(this.data.hardware.panels[panel.id]?.kind==='studio')
      validateSources(checked,panel.id);
    const pending=this.data.homeAssistantHandovers;
    if(pending&&Object.keys(pending).length){
      const {designFingerprint}=require('../../../vendor/studio/lib/native/ConfigurationArchive');
      for(const id of Object.keys(pending)){
        if(!checked.panels.some(panel=>panel.id===id)||
           designFingerprint(checked,id)!==designFingerprint(previous,id))
          throw new Error('Rond de overdracht van dit paneel eerst af.');
      }
    }
    this.data.state=checked;
    try { this.persist();syncSources(); }
    catch(error) { this.data.state=previous; throw error; }
    return {saved:true,syncRevision:this.revision()};
  }
  /** Validates broker settings and preserves passwords omitted by the editor. */
  validateBrokers(brokers) {
    if(!Array.isArray(brokers)||brokers.length>20)throw new Error("Maximum 20 extra MQTT servers.");
    const ids=new Set(['desktop']);
    return brokers.map(b=>{
      if(!/^[a-zA-Z0-9_-]{1,40}$/.test(b.brokerid)||ids.has(b.brokerid))throw new Error("Use unique MQTT server names.");
      ids.add(b.brokerid);
      const url=new URL(b.url);
      if(!['mqtt:','mqtts:'].includes(url.protocol)||!url.hostname||url.username||url.password)throw new Error("Enter an mqtt:// or mqtts:// address without credentials.");
      if(!Number.isInteger(b.port)||b.port<1||b.port>65535)throw new Error("Invalid MQTT port.");
      const old=this.data.brokers.find(item=>item.brokerid===b.brokerid);
      return {brokerid:b.brokerid,url:b.url,port:b.port,wsport:0,username:String(b.username||''),password:b.clearPassword?'':String(b.password||old?.password||''),enabled:b.enabled===true};
    });
  }
  /** Commits broker settings before making them available to the active MQTT runtime. */
  saveBrokers(input) {
    const brokers=this.validateBrokers(input);
    this.#writeProfile({...this.data,brokers});
    this.data.brokers=brokers;
  }
  /** Validates an existing Desktop backup without changing the open profile. */
  parseBackup(backup,{validateIcons,formatDateTime}) {
    if(backup?.format!=='buttonplus-desktop'||backup.version!==1)throw new Error("Choose a Studio Desktop backup.");
    const customIcons=validateIcons(backup.customIcons||this.data.customIcons||[]);
    let state;
    try{IconLibrary.setCustom(customIcons);state=validateState(structuredClone(backup.state));}
    finally{IconLibrary.setCustom(this.data.customIcons||[]);}
    DevicePages.normalizeTemplateNames(state);
    if(!state.panels.length&&this.data.state.panels.length)
      throw new Error("Import a backup without panels before adding panels to Studio Desktop.");
    for(const p of state.panels)if(!p.demo&&!this.data.hardware.panels[p.id])throw new Error("Pair the physical panel with this computer before importing.");
    const brokers=this.validateBrokers(backup.brokers||[]);
    const dateTime=formatDateTime(backup.dateTime);
    const weatherLocations=OpenMeteo.locations(backup.weatherLocations||this.data.weatherLocations||[]);
    return {state,brokers,dateTime,customIcons,weatherLocations};
  }
  /** Returns a portable export of the current or pre-import configuration. */
  exportBackup(previous=false) {
    if(previous){if(!this.data.previous)throw new Error("No earlier backup.");return structuredClone(this.data.previous);}
    return {format:'buttonplus-desktop',version:1,
      requiredFeatures:require('../../../vendor/studio/settings/design-support').used(this.data.state).map(item=>item.id),
      exportedAt:new Date().toISOString(),appVersion:require('../../../package.json').version,state:BackupFirmware.stamp(structuredClone(this.data.state),id=>this.data.hardware.panels[id]?.firmware),brokers:structuredClone(this.data.brokers),dateTime:structuredClone(this.data.dateTime),customIcons:structuredClone(this.data.customIcons||[]),weatherLocations:structuredClone(this.data.weatherLocations||[])};
  }
  /** Checks the backup requirements against the current firmware of each paired panel. */
  checkBackupFirmware(state,readFirmware) {
    return BackupFirmware.verify(state.panels,readFirmware);
  }
  /** Returns the existing preview response after validating content and firmware. */
  async previewBackup(backup,options) {
    const parsed=this.parseBackup(backup,options);
    const firmware=await options.checkFirmware(parsed.state);
    return {
      ...firmware,formatVersion:1,appVersion:backup.appVersion,exportedAt:backup.exportedAt,
      screens:parsed.state.screens.length,modules:parsed.state.modules.length,
      colors:parsed.state.palette?.length||0,panels:parsed.state.panels.map(panel=>panel.name),
      includesAppSettings:true,preservedPanels:[],
    };
  }
  /** Commits a validated local restore before invoking the runtime activation callback. */
  async restoreBackup(backup,options) {
    const revision=this.revision();
    const fields=['brokers','dateTime','customIcons','weatherLocations','hardware','previous','homeyConnection'];
    const before=fields.map(field=>this.data[field]);
    const parsed=this.parseBackup(backup,options);
    await options.checkFirmware(parsed.state);
    this.checkRevision(revision);
    if(fields.some((field,index)=>this.data[field]!==before[index]))
      throw new Error('The Studio configuration changed. Try restoring the backup again.');
    if(options.isBusy())
      throw new Error("Wait for the panel operation to finish.");

    const changes={...parsed,previous:this.exportBackup(),applied:{}};
    this.#writeProfile({...this.data,...changes});
    Object.assign(this.data,changes);
    IconLibrary.setCustom(this.data.customIcons);
    return options.activate();
  }
}

module.exports=DesktopStorage;
