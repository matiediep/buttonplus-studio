'use strict';
const {join}=require('node:path');
class DesktopFirmware {
 constructor(runtime,options={}){
  this.runtime=runtime;this.verify=options.verify|| (file=>require('./firmware-package.cjs').verifyPackage(file));
  const self=this;
  this.facade={
   device(id){return self.device(id);},
   get busy(){return runtime.operationBusy===true||runtime.usbBusy===true;},
   set busy(value){runtime.operationBusy=value;},
   app:{runtime:{get native(){return runtime.panels.native;}}},
  };
 }
 get updater(){
  const {FirmwareUpdates}=require('../vendor/studio/lib/native/FirmwareUpdate');
  return this.updateService??=new FirmwareUpdates(this.facade,(...args)=>this.upgrade.sendSelected(...args));
 }
 // Provide firmware upgrades through the paired Desktop panel and its diagnostics.
 get upgrade(){
  const {FirmwareUpgrade}=require('../vendor/studio/lib/native/FirmwareUpgrade');
  const runtime=this.runtime;
  return this.upgradeService??=new FirmwareUpgrade({
   updates:this.updater,
   directory:join(__dirname,'../vendor/upgrade-firmware'),
   device:id=>this.device(id),
   diagnostics:async device=>{
    const report=await runtime.panels.native.readDiagnostics(device.nativeId);
    if(report.mac?.toLowerCase()!==runtime.data.hardware.panels[device.nativeId].mac?.toLowerCase())
     throw new Error('De MAC-identiteit van het gekoppelde paneel is gewijzigd.');
    return report;
   },
  });
 }
 get releases(){
  const runtime=this.runtime;
  const {FirmwareReleases}=require('../vendor/studio/lib/native/FirmwareReleases');
  const {bundledFirmware}=require('./bundled-firmware.cjs');
  return this.releaseService??=new FirmwareReleases({
   version:require('../package.json').version,
   minimum:138,
   bundled:()=>bundledFirmware().version,
   load:()=>runtime.data.firmwareReleases,
   save:value=>{runtime.data.firmwareReleases=value;runtime.persist();},
   active:()=>!runtime.data.homeyConnection,
   panelsReady:()=>Boolean(runtime.panels),
   panels:()=>runtime.publication().filter(panel=>!panel.demo && !panel.missing),
   busy:()=>this.facade.busy || this.busy || this.updateService?.job?.status==='uploading',
   apply:async(id,operationId,file)=>{
    this.updater.stage(id,operationId,file);
    try{
     const status=await this.start(operationId);
     this.updater.get(operationId).finished?.then(()=>this.status(operationId)).catch(error=>runtime.log(error.message));
     return status;
    }catch(error){this.cancel(operationId);throw error;}
   },
   status:id=>this.status(id),
  });
 }
 originalBackup(mac){
  const {UsbInstaller}=require('./usb.cjs');
  this.backupReader??=new UsbInstaller(this.runtime.directory);
  try{return this.backupReader.findOriginal(mac);}
  catch(error){if(error.code!=='ORIGINAL_BACKUP_REQUIRED')throw error;return null;}
 }
 device(id){
  const runtime=this.runtime,record=runtime.data.hardware.panels[id];
  if(record?.kind!=='studio')throw new Error("Pair a physical panel first.");
  return {ip:record.address,nativeId:id,
   get firmwareVersion(){return record.firmware;},
   set firmwareVersion(value){record.firmware=value;runtime.panels.live.set(id,{...runtime.panels.live.get(id),available:true,firmware:value});try{runtime.persist();}catch(error){runtime.log('Firmware actief, opslaan mislukt: '+error.message);}},
   getSetting(key){return key==='firmware'?record.firmware:undefined;}};
 }
 get busy(){return this.preparing===true||this.updateService?.job?.status==='running';}
 upload(body){if(this.runtime.usbBusy)throw new Error("Wait for USB to finish.");return this.updater.upload(body);}
 describe(id){
  const job=this.updater.get(id);if(job.status!=='uploading'||job.offset!==job.size)throw new Error("Upload the full firmware package first.");
  const image=this.verify(job.file),device=this.device(job.panelId);
  if(image.build<=Number(device.firmwareVersion.split('.').at(-1)))throw new Error("Network updates require a newer firmware version.");
  return {panelId:job.panelId,name:this.runtime.data.state.panels.find(p=>p.id===job.panelId)?.name||job.panelId,address:device.ip,mac:this.runtime.data.hardware.panels[job.panelId].mac,version:image.version,currentVersion:device.firmwareVersion};
 }
 async start(id){
  if(this.facade.busy)throw new Error("Wait for the panel operation to finish.");
  const description=this.describe(id);this.preparing=true;this.runtime.operationBusy=true;
  try{
   const info=await this.runtime.panels.native.readDiagnostics(description.panelId);
   if(typeof info.mac!=='string'||info.mac.toLowerCase()!==description.mac.toLowerCase())throw new Error("Panel MAC address changed. Scan and pair again.");
   if(!/^0\.3\.\d+$/.test(info.firmware))throw new Error("Unsupported panel firmware.");
   this.device(description.panelId).firmwareVersion=info.firmware;this.describe(id);
   this.runtime.operationBusy=false;return this.updater.start(id);
  }finally{this.preparing=false;if(this.updater.job?.status!=='running')this.runtime.operationBusy=false;}
 }
 cancel(id){const job=this.updater.get(id);if(job.status==='uploading'){job.status='cancelled';job.error="Firmware update cancelled.";this.updater.clearUpload(job);}}
 status(id){const status=this.updater.status(id);if(['succeeded','failed'].includes(status.status)&&this.refreshed!==id){this.refreshed=id;Promise.resolve(this.runtime.panels.restoreBindings?.(this.updater.job.panelId)).catch(error=>this.runtime.log(error.message));}return status;}
}
module.exports={DesktopFirmware};
