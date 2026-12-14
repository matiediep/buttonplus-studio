'use strict';
const {StudioIcons}=require('../vendor/studio/lib/StudioIcons');
// Reuse validation, IDs, quotas, HTTP readback and deletion rules with Desktop storage.
class DesktopIcons extends StudioIcons {
 constructor(runtime){
  const settings={
   get(key){
    if(key==='studioCustomIcons')return runtime.data.customIcons||[];
    if(key==='studioState')return runtime.data.state;
    if(key==='studioApplied')return Object.fromEntries(Object.entries(runtime.data.nativeApplied||{}).map(([id,value])=>[id,{native:{customIconIds:[...new Set(JSON.stringify(value.state).match(/custom-[a-f0-9]{64}/g)||[])]}}]));
    return undefined;
   },
   set(key,value){if(key!=='studioCustomIcons')throw new Error('Unknown icon setting.');runtime.data.customIcons=value;runtime.persist();},
  };
  const studio={homey:{settings},
   get busy(){return runtime.operationBusy===true||runtime.usbBusy===true||runtime.firmware.busy===true;},
   set busy(value){runtime.operationBusy=value;},
   app:{runtime:{get native(){return runtime.panels?.native;}}},
   device(id){const record=runtime.data.hardware.panels[id];if(!record||record.kind!=='studio')throw new Error('Panel not found.');return {ip:record.address,nativeId:id,firmwareVersion:record.firmware,getData:()=>({id}),getAvailable:()=>runtime.panels?.live.get(id)?.available!==false};},
   devices(){return Object.entries(runtime.data.hardware.panels).filter(([,r])=>r.kind==='studio').map(([id])=>this.device(id));},
   log(...args){runtime.log(args.join(' '));},
  };
  super(studio);
 }
 validateBackup(incoming=[]){
  if(!Array.isArray(incoming))throw new Error('Choose a valid icon library.');
  // A fresh manager validates an incoming library without merging the current one.
  const manager=Object.create(StudioIcons.prototype);manager.studio={homey:{settings:{get:()=>[]}}};
  return manager.combined(incoming).icons;
 }
}
module.exports={DesktopIcons};
