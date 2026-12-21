'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const BackupFirmware=require('./BackupFirmware');
const BackgroundAssets=require('../settings/background-assets');
const crypto=require('node:crypto');
const {existsSync}=require('node:fs');
const temporaryFile=require('./StudioTemporaryFile');
const OpenMeteo=require('./OpenMeteo');
const {validateState,normalizeEditorElements}=require('./StudioDesignModel');
const {removeRetiredDiagnostics}=require('./RetiredDiagnostics');
const Configuration=require('./StudioConfiguration');
const ButtonFaces=require('../settings/button-faces');
const ColorPalette=require('../settings/color-palette');
const DevicePages=require('../settings/device-pages');
const {mergePageTemplates}=require('./native/ConfigurationArchive');
const IconLibrary=require('../settings/icon-library');
const FORMAT='buttonplus-studio-backup',FORMAT_VERSION=1,MAX_BYTES=1000000;
const DOWNLOAD_TTL_MS=120000;
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
function unavailableDownload(){
 return Object.assign(new Error('Deze downloadlink is verlopen. Maak een nieuwe export in Studio.'),{code:'BACKUP_DOWNLOAD_UNAVAILABLE'});
}
class StudioBackup {
 constructor(studio){this.studio=studio;this.downloads=new Map();}
 backupSettings(){
  const {homey}=this.studio;
  return {weatherLocations:clone(homey.settings.get('studioWeatherLocations')||[]),dateTime:Configuration.dateTime(homey),
   logEnabled:homey.settings.get('logEnabled')===true,defaultBroker:homey.settings.get('defaultBroker')||'homey',
   brokers:clone(homey.settings.get('brokerConfigurationItems')||[])};
 }
 export(previous=false){
  const {homey}=this.studio;
  if(previous){
   const backup=require('./StudioImageStore').read(homey.settings,'studioBeforeImport');
   if(!backup)throw new Error('Er is nog geen reservekopie van vóór een import.');
   return clone(backup);
  }
  const state=clone(AppliedDesigns.draft(homey.settings));
  if(!state)throw new Error('Open eerst Studio om je ontwerpen te laden.');
  state.palette??=ColorPalette.defaults();
  for(const p of state.panels){let d;try{d=this.studio.device(p.id)}catch{/* Preserve detached panel designs in the backup too. */}const settings=d?.getSettings()||p.deviceSettings||{};p.deviceSettings={...Object.fromEntries(Configuration.schema.map(f=>[f.id,settings[f.id]??f.value])),...p.deviceSettings};p.brightness??=Math.round((d?.getCapabilityValue('dim')??1)*100);}
  BackupFirmware.stamp(state,id=>{
   try{const device=this.studio.device(id);return device.firmwareVersion||device.getSetting?.('firmware');}
   catch{return undefined;}
  });
  Configuration.restoreNtpServer(state.panels,Configuration.dateTime(homey));
  validateState(state);
  return {format:FORMAT,formatVersion:FORMAT_VERSION,requiredFeatures:require('../settings/design-support').used(state).map(item=>item.id),appVersion:homey.manifest?.version||require('../package.json').version,exportedAt:new Date().toISOString(),data:{state,customIcons:this.studio.icons?.list()||[],settings:this.backupSettings()}};
 }
 prepare(input){
  const incoming=input?.format===FORMAT?input.data?.customIcons??[]:[];
  if(!Array.isArray(incoming))throw new Error('De eigen iconen in de reservekopie zijn ongeldig.');
  if(!incoming.length)return this.prepareDesign(input);
  const manager=this.studio.icons, previous=manager.list();
  const {icons}=manager.combined(incoming);
  IconLibrary.setCustom(icons);
  try {return {...this.prepareDesign(input),customIcons:icons};}
  finally {IconLibrary.setCustom(previous);}
 }
 prepareDesign(input){
  if(!input||typeof input!=='object'||JSON.stringify(input).length>MAX_BYTES)throw new Error('Gebruik een Studio-reservekopie van maximaal 1 MB.');
  let state,settings=null,legacy=false;
  if(input.format===FORMAT){
   if(input.formatVersion!==FORMAT_VERSION)throw new Error(`Bestandsformaat ${String(input.formatVersion)} wordt niet ondersteund. Deze app ondersteunt formaat ${FORMAT_VERSION}. Werk de app bij voor een nieuwer formaat.`);
   state=clone(input.data?.state);settings=clone(input.data?.settings);
   if(!settings||typeof settings.logEnabled!=='boolean'||!Array.isArray(settings.brokers))throw new Error('De app-instellingen in de reservekopie zijn ongeldig.');
  }else if(input.version===1&&Array.isArray(input.screens)&&Array.isArray(input.modules)&&Array.isArray(input.panels)){state=clone(input);legacy=true;}
  else throw new Error('Dit is geen Button+ Studio-reservekopie.');
  if(!state)throw new Error('De ontwerpen ontbreken in de reservekopie.');
  removeRetiredDiagnostics(state);
  state.palette??=ColorPalette.defaults();
  normalizeEditorElements(state,{stripSource:true});
  state=validateState(state);
  for(const p of state.panels){try{this.studio.device(p.id)}catch(e){throw new Error(`Paneel “${p.name}” is niet gekoppeld aan deze Homey. Koppel dat paneel voordat je deze reservekopie importeert.`);}}
  Configuration.restoreNtpServer(state.panels,settings?.dateTime);
  const current=AppliedDesigns.draft(this.studio.homey.settings);
  // Panels added after this backup retain their configuration and required designs.
  const extraPanels=(current?.panels||[]).filter(p=>!state.panels.some(x=>x.id===p.id));
  const retainedTemplateIds=new Set(extraPanels.flatMap(panel=>[...DevicePages.templateIdsForPanel(current,panel.id)]));
  if(retainedTemplateIds.size){
   const retained={panels:extraPanels,pageTemplates:clone(current.pageTemplates.filter(template=>retainedTemplateIds.has(template.id)))};
   mergePageTemplates(retained,state);
   state.pageTemplates=retained.pageTemplates;
  }else DevicePages.normalizeTemplateNames(state);
  for(const p of extraPanels){state.panels.push(clone(p));for(const pg of p.pages){const screen=current.screens.find(s=>s.id===pg.screen);if(screen&&!state.screens.some(s=>s.id===screen.id))state.screens.push(clone(screen));for(const mid of pg.modules){const m=current.modules.find(m=>m.id===mid);if(m&&!state.modules.some(x=>x.id===mid))state.modules.push(clone(m));}}}
  if(extraPanels.length&&current?.backgroundAssets?.length){
   const defaults=[...state.panels.flatMap(p=>p.pages),...(state.pageTemplates||[])].map(item=>item.defaultButton).filter(Boolean);
   const used=BackgroundAssets.references(state.screens,[...state.modules,...defaults],state.globalElements);
   const assets=state.backgroundAssets??=[];
   for(const asset of current.backgroundAssets)
    if(used.has(asset.id)&&!assets.some(known=>known.id===asset.id))assets.push(clone(asset));
  }
  // Keep colors referenced by designs from newly added panels.
  const ids=new Set(state.palette.map(c=>c.id));
  const designColors=new Set([...ColorPalette.designFields(state)].map(([object,key])=>object[key+'Id']));
  for(const c of ColorPalette.colors(current||{}))if(!ids.has(c.id)&&(designColors.has(c.id)||state.modules.some(m=>[0,1].some(i=>{const v=ColorPalette.button(m,i);return [v.on,v.off,v.pulseColor,...ButtonFaces.colorRefs(m,i)].includes(c.id)})))){state.palette.push(clone(c));ids.add(c.id);}
  removeRetiredDiagnostics(state);
  state=validateState(state);

  if(settings?.weatherLocations!==undefined)settings.weatherLocations=OpenMeteo.locations(settings.weatherLocations);
  let brokers=null;
  if(settings){const external=settings.brokers.filter(b=>b.brokerid!=='homey'&&!b.protected).map(b=>({...b,password:b.password||''}));brokers=Configuration.brokersFromInput(external,this.studio.homey.settings.get('brokerConfigurationItems')||[]);}
  for(const p of state.panels){const d=this.studio.device(p.id);Configuration.validateBrightness({...d.getSettings(),...p.deviceSettings});}
  return {state,settings,brokers,summary:{formatVersion:legacy?0:input.formatVersion,appVersion:legacy?'Oude export':input.appVersion||'Onbekend',exportedAt:input.exportedAt||null,legacy,panels:state.panels.map(p=>p.name),screens:state.screens.length,modules:state.modules.length,colors:state.palette.length,externalBrokers:brokers?brokers.filter(b=>!b.protected&&b.brokerid!=='homey').length:null,includesAppSettings:!!settings,preservedPanels:extraPanels.map(p=>p.name)}};
 }
 async checkFirmware(input){
  const panels=input.format===FORMAT?input.data.state.panels:input.panels;
  return BackupFirmware.verify(panels,async id=>{
   const device=this.studio.device(id);
   return (await device.readPanelConfiguration()).info.firmware;
  });
 }
 async previewChecked(input){
  const summary=this.preview(input);
  return {...summary,...await this.checkFirmware(input)};
 }
 async importChecked(input){
  const busy=()=>this.studio.busy||['uploading','running'].includes(this.studio.firmwareService?.job?.status);
  if(busy())throw new Error('Wacht tot de paneelbewerking klaar is.');
  const revision=this.studio.sync.revision();
  this.preview(input);
  await this.checkFirmware(input);
  if(busy())throw new Error('Wacht tot de paneelbewerking klaar is.');
  this.studio.sync.check(revision);
  return this.import(input);
 }
 preview(input){return this.prepare(input).summary;}
 import(input){
  if(this.studio.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
  const prepared=this.prepare(input),{homey}=this.studio;
  const before=this.export();
  require('./StudioImageStore').write(homey.settings,'studioBeforeImport',before);
  const previousState=AppliedDesigns.draft(homey.settings), previousIcons=this.studio.icons?.list(),previousWeather=homey.settings.get('studioWeatherLocations');
  try{
   if(prepared.settings){this.studio.saveConfiguration({section:'mqtt',brokers:prepared.brokers.filter(b=>!b.protected&&b.brokerid!=='homey')});this.studio.saveConfiguration({section:'manage',logEnabled:prepared.settings.logEnabled});}
   for(const p of prepared.state.panels){p.dirty=true;p.lastSave=previousState?.panels.find(x=>x.id===p.id)?.lastSave;}
   if(prepared.customIcons)this.studio.icons.write(prepared.customIcons);
   if(prepared.settings?.weatherLocations)homey.settings.set('studioWeatherLocations',prepared.settings.weatherLocations);
   this.studio.sync.writeDraft(prepared.state);
  }catch(error){
   homey.settings.set('studioWeatherLocations',previousWeather);
   if(prepared.customIcons)this.studio.icons.write(previousIcons);
   this.studio.sync.writeDraft(previousState);
   try{this.studio.saveConfiguration({section:'mqtt',brokers:before.data.settings.brokers.filter(b=>!b.protected&&b.brokerid!=='homey')});this.studio.saveConfiguration({section:'manage',logEnabled:before.data.settings.logEnabled});}catch(rollback){this.studio.log('error','backup','Herstellen van app-instellingen na importfout is mislukt.');}
   throw error;
  }
  this.studio.log('imported','backup','Reservekopie geïmporteerd als concept.');
  return {state:prepared.state,syncRevision:this.studio.sync.revision(prepared.state),customIcons:this.studio.icons?.list()||[],configuration:this.studio.configuration(),summary:prepared.summary};
 }
 removeDownload(token){
  const item=this.downloads.get(token);
  if(!item)return;
  this.downloads.delete(token);
  clearTimeout(item.timer);
  item.file.close();
 }
 storeDownload(filename,data,diagnostics=false){
  const now=Date.now(),token=crypto.randomBytes(32).toString('hex');
  for(const [id,item] of this.downloads)if(item.expires<=now)this.removeDownload(id);
  while(this.downloads.size>=5)this.removeDownload(this.downloads.keys().next().value);
  const directory=existsSync('/userdata')?'/userdata':undefined;
  const file=temporaryFile(Buffer.from(JSON.stringify(data,null,2)),{directory,prefix:'buttonplus-download-'});
  const timer=setTimeout(()=>this.removeDownload(token),DOWNLOAD_TTL_MS);
  timer.unref();
  this.downloads.set(token,{expires:Date.now()+DOWNLOAD_TTL_MS,filename,file,diagnostics,timer});
  return {token,filename};
 }
 createDiagnosticsDownload(report){
  return this.storeDownload('buttonplus-diagnostiek-'+report.exportedAt.slice(0,10)+'.json',report,true);
 }
 close(){
  for(const token of this.downloads.keys())this.removeDownload(token);
 }
 clearDiagnosticsDownloads(){
  for(const [id,item]of this.downloads)if(item.diagnostics)this.removeDownload(id);
 }
 createDownload(previous=false){
  const backup=this.export(previous);
  const filename=`buttonplus-studio-v${FORMAT_VERSION}-${backup.exportedAt.slice(0,19).replace(/[:T]/g,'-')}.json`;
  return this.storeDownload(filename,backup);
 }
 download(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw unavailableDownload();
  const item=this.downloads.get(token);
  if(!item||item.expires<=Date.now()){
   this.removeDownload(token);
   throw unavailableDownload();
  }
  try {return {filename:item.filename,content:item.file.read().toString('utf8')};}
  finally {if(item.diagnostics)this.removeDownload(token);}
 }
}
module.exports={StudioBackup,FORMAT,FORMAT_VERSION};
