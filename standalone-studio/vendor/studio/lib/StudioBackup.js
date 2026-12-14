'use strict';
const crypto=require('node:crypto');
const OpenMeteo=require('./OpenMeteo');
const {validateState}=require('./StudioDesignModel');
const {removeRetiredDiagnostics}=require('./RetiredDiagnostics');
const Configuration=require('./StudioConfiguration');
const ButtonFaces=require('../settings/button-faces');
const ColorPalette=require('../settings/color-palette');
const DisplayModel=require('../settings/display-model');
const IconLibrary=require('../settings/icon-library');
const FORMAT='buttonplus-studio-backup',FORMAT_VERSION=1,MAX_BYTES=1000000;
const DOWNLOAD_TTL_MS=120000;
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
function unavailableDownload(){
 return Object.assign(new Error('Deze downloadlink is verlopen. Maak een nieuwe export in Studio.'),{code:'BACKUP_DOWNLOAD_UNAVAILABLE'});
}
class StudioBackup {
 constructor(studio){this.studio=studio;this.downloads=new Map();}
 export(){
  const {homey}=this.studio,state=clone(homey.settings.get('studioState'));
  if(!state)throw new Error('Open eerst Studio om je ontwerpen te laden.');
  state.palette??=ColorPalette.defaults();
  for(const p of state.panels){let d;try{d=this.studio.device(p.id)}catch{/* Preserve detached panel designs in the backup too. */}const settings=d?.getSettings()||p.deviceSettings||{};p.deviceSettings={...Object.fromEntries(Configuration.schema.map(f=>[f.id,settings[f.id]??f.value])),...p.deviceSettings};p.brightness??=Math.round((d?.getCapabilityValue('dim')??1)*100);}
  Configuration.restoreNtpServer(state.panels,Configuration.dateTime(homey));
  validateState(state);
  return {format:FORMAT,formatVersion:FORMAT_VERSION,appVersion:homey.manifest?.version||require('../package.json').version,exportedAt:new Date().toISOString(),data:{state,customIcons:this.studio.icons?.list()||[],settings:{weatherLocations:clone(homey.settings.get('studioWeatherLocations')||[]),logEnabled:homey.settings.get('logEnabled')===true,defaultBroker:homey.settings.get('defaultBroker')||'homey',brokers:clone(homey.settings.get('brokerConfigurationItems')||[])}}};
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
  for(const s of [...(state.screens||[]),{elements:state.globalElements||[]}])for(let i=0;i<(s.elements||[]).length;i++){const e=DisplayModel.normalize(s.elements[i]);delete e.src;s.elements[i]=e;}
  state=validateState(state);
  for(const p of state.panels){try{this.studio.device(p.id)}catch(e){throw new Error(`Paneel “${p.name}” is niet gekoppeld aan deze Homey. Koppel dat paneel voordat je deze reservekopie importeert.`);}}
  Configuration.restoreNtpServer(state.panels,settings?.dateTime);
  const current=this.studio.homey.settings.get('studioState');
  // Panels added after this backup retain their configuration and required designs.
  const extraPanels=(current?.panels||[]).filter(p=>!state.panels.some(x=>x.id===p.id));
  for(const p of extraPanels){state.panels.push(clone(p));for(const pg of p.pages){const screen=current.screens.find(s=>s.id===pg.screen);if(screen&&!state.screens.some(s=>s.id===screen.id))state.screens.push(clone(screen));for(const mid of pg.modules){const m=current.modules.find(m=>m.id===mid);if(m&&!state.modules.some(x=>x.id===mid))state.modules.push(clone(m));}}}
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
 preview(input){return this.prepare(input).summary;}
 import(input){
  if(this.studio.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
  const prepared=this.prepare(input),{homey}=this.studio;
  const before=this.export();
  homey.settings.set('studioBeforeImport',before);
  const previousState=homey.settings.get('studioState'), previousIcons=this.studio.icons?.list(),previousWeather=homey.settings.get('studioWeatherLocations');
  try{
   if(prepared.settings){this.studio.saveConfiguration({section:'mqtt',brokers:prepared.brokers.filter(b=>!b.protected&&b.brokerid!=='homey')});this.studio.saveConfiguration({section:'manage',logEnabled:prepared.settings.logEnabled});}
   for(const p of prepared.state.panels){p.dirty=true;p.lastSave=previousState?.panels.find(x=>x.id===p.id)?.lastSave;}
   if(prepared.customIcons)this.studio.icons.write(prepared.customIcons);
   if(prepared.settings?.weatherLocations)homey.settings.set('studioWeatherLocations',prepared.settings.weatherLocations);
   homey.settings.set('studioState',prepared.state);
  }catch(error){
   homey.settings.set('studioWeatherLocations',previousWeather);
   if(prepared.customIcons)this.studio.icons.write(previousIcons);
   homey.settings.set('studioState',previousState);
   try{this.studio.saveConfiguration({section:'mqtt',brokers:before.data.settings.brokers.filter(b=>!b.protected&&b.brokerid!=='homey')});this.studio.saveConfiguration({section:'manage',logEnabled:before.data.settings.logEnabled});}catch(rollback){this.studio.log('error','backup','Herstellen van app-instellingen na importfout is mislukt.');}
   throw error;
  }
  this.studio.log('imported','backup','Reservekopie geïmporteerd als concept.');
  return {state:prepared.state,customIcons:this.studio.icons?.list()||[],configuration:this.studio.configuration(),summary:prepared.summary};
 }
 removeDownload(token){
  clearTimeout(this.downloads.get(token)?.timer);
  this.downloads.delete(token);
 }
 storeDownload(filename,data,diagnostics=false){
  const now=Date.now(),token=crypto.randomBytes(32).toString('hex');
  for(const [id,item] of this.downloads)if(item.expires<=now)this.removeDownload(id);
  while(this.downloads.size>=5)this.removeDownload(this.downloads.keys().next().value);
  const content=JSON.stringify(data,null,2);
  const timer=setTimeout(()=>this.removeDownload(token),DOWNLOAD_TTL_MS);
  timer.unref();
  this.downloads.set(token,{expires:Date.now()+DOWNLOAD_TTL_MS,filename,content,diagnostics,timer});
  return {token,filename};
 }
 createDiagnosticsDownload(report){
  return this.storeDownload('buttonplus-diagnostiek-'+report.exportedAt.slice(0,10)+'.json',report,true);
 }
 clearDiagnosticsDownloads(){
  for(const [id,item]of this.downloads)if(item.diagnostics)this.removeDownload(id);
 }
 createDownload(previous=false){
  const backup=previous?this.studio.homey.settings.get('studioBeforeImport'):this.export();if(!backup)throw new Error('Er is nog geen reservekopie van vóór een import.');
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
  if(item.diagnostics)this.removeDownload(token);
  return {filename:item.filename,content:item.content};
 }
}
module.exports={StudioBackup,FORMAT,FORMAT_VERSION};
