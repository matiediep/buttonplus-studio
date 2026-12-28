// Transport-independent write/verify sequence, shared with the simulated USB tests.
import imageMessages from './usb-image-messages.cjs';
import usbReset from './usb-data-reset.cjs';
import usbInstaller from './usb.cjs';
import StudioLanguage from '../vendor/studio/settings/studio-language.js';

/** Write and verify the authorized regions in order, selecting the boot slot last. */
export async function writeAndVerify(loader,plan,progress=()=>{},translate=(source,tokens)=>StudioLanguage.text(source,'en',tokens)){
 const files=[];
 const fullImage=plan.mode==='snapshot'||(['restore','install'].includes(plan.mode)&&plan.snapshotMd5);
 const image=fullImage?imageMessages[plan.mode]:null;
 const installing=fullImage&&plan.mode==='install';
 let completed=0,lastPercent=-1;
 /** Weight each region by flash size, ignore retries and reserve 100% for the completed selector. */
 function uploadProgress(bytes){
  const percent=Math.floor(100*bytes/0x1000000);
  if(percent<=lastPercent)return;
  lastPercent=percent;
  progress(translate(image.write,{0:percent}));
 }
 /** Verify each region before writing the next, without exposing internal blocks during installation. */
 async function writeAndCheck(group,phase,block){
  if(!group.length)return;
  const selector=phase==='selector';
  const status=installing?null:block?translate(image.write,block):translate(selector?"Switching boot slot…":"Uploading firmware via USB…");
  if(installing)uploadProgress(completed);
  else progress(status);
  await loader.writeFlash({phase,fileArray:group.map(file=>({address:file.address,data:new Uint8Array(file.data)})),flashSize:'keep',flashMode:'keep',flashFreq:'keep',eraseAll:false,compress:true,
   reportProgress:(index,written,total)=>{
    if(installing){
     if(total>0&&written>0&&written<total)uploadProgress(completed+group[0].data.length*written/total);
     return;
    }
    const percent=Math.floor(100*written/total);
    progress(image?status+' · '+percent+'%':translate('Writing firmware · file ⟦0⟧/⟦1⟧ · ⟦2⟧%',{0:index+1,1:group.length,2:percent}));
   }});
  for(const file of group){
   if(installing){
    completed+=file.data.length;
    uploadProgress(completed);
    if(selector)progress(translate(image.complete));
   }else progress(block?translate(image.check,block):translate(selector?"Verifying boot selection…":"Verifying firmware…"));
   const md5=(await loader.flashMd5sum(file.address,file.data.length)).toLowerCase();
   if(md5!==file.md5){
    if(image)throw new Error(translate(image.failed)+' '+translate("Reconnect via USB to inspect the panel."));
    throw new Error("Firmware verification failed. Reconnect via USB to inspect the panel.");
   }
   files.push({address:file.address,md5});
  }
 }

 if(fullImage){
  const {SNAPSHOT_REGIONS}=usbInstaller;
  if(!/^[a-f0-9]{32}$/.test(plan.snapshotMd5)||plan.protectedRegions.length||plan.eraseRegions?.length||
     plan.files.length!==SNAPSHOT_REGIONS.length||plan.files.some((file,index)=>{
      const [address,size]=SNAPSHOT_REGIONS[index];
      return file.address!==address||file.data?.length!==size;
     }))throw new Error(image.invalid);
  progress(translate(installing?image.prepare:"Erasing the entire panel flash…"));
  await loader.eraseFactoryFlash();
  const blocks=plan.files.slice(0,-1);
  for(const [index,block] of blocks.entries()){
   await writeAndCheck([block],'backup-image',{0:index+1,1:blocks.length});
  }
  await writeAndCheck([plan.files.at(-1)],'selector');
  if(!installing)progress(translate(image.complete));
  const snapshotMd5=(await loader.flashMd5sum(0,0x1000000)).toLowerCase();
  if(snapshotMd5!==plan.snapshotMd5)throw new Error(image.failed);
  return {files,regions:[],snapshotMd5,mac:await loader.chip.readMac(loader)};
 }
 const selectors=new Set([0xa000,0xb000]);
 const allowed=new Map([[0,0x8000],[0x8000,0x1000],[0xa000,0x2000],[0xb000,0x1000],[0x210000,0x200000],[0x810000,0x200000]]);
 const factory=plan.mode==='vendor';
 if(factory)allowed.set(0x10000,0x200000);
 if(plan.layout==='studio-expanded'){allowed.set(0x10000,0x300000);allowed.set(0x310000,0x300000);}
 const addresses=new Set();
 for(const file of plan.files){
  if(!allowed.has(file.address)||!file.data?.length||file.data.length>allowed.get(file.address)||addresses.has(file.address))throw new Error("USB write region is not allowed.");addresses.add(file.address);
 }
 const boot=plan.files.at(-1);
 if(!selectors.has(boot?.address)||plan.files.slice(0,-1).some(file=>selectors.has(file.address))||
    ![0x1000,0x2000].includes(boot.data.length))throw new Error("Boot selection must be written last.");
 if(factory&&(!/^[a-f0-9]{32}$/.test(plan.factoryMd5)||plan.protectedRegions.length||
    addresses.size!==4||[0,0x8000,0xa000,0x10000].some(address=>!addresses.has(address))||
    boot.data.length!==0x2000||!boot.data.every(byte=>byte===0xff))){
  throw new Error("Invalid Button+ factory flash plan.");
 }
 const erase=plan.eraseRegions??[];
 const expectedErase=plan.resetData===true&&plan.mode==='update'?usbReset.resetPlan():[];
 if(erase.length!==expectedErase.length||erase.some((region,index)=>
    ['address','size','md5'].some(key=>region[key]!==expectedErase[index][key]))){
  throw new Error("USB erase region is not allowed.");
 }
 if(factory){
  progress(translate("Erasing the entire panel flash…"));
  await loader.eraseFactoryFlash();
 }
 const firmware=plan.files.slice(0,-1);
 // Verify the application image before writing boot metadata.
 const applicationStart=factory||plan.layout==='studio-expanded'?0x10000:0x210000;
 const phase=factory?'vendor-image':'image';
 await writeAndCheck(firmware.filter(file=>file.address>=applicationStart),phase);
 await writeAndCheck(firmware.filter(file=>file.address<applicationStart),phase);
 const regions=[];
 for(const region of plan.protectedRegions){
  progress(translate('Verifying ⟦0⟧…',{0:region.name}));const bytes=await loader.readFlash(region.address,region.size);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==region.sha256)throw new Error(translate('⟦0⟧ differs from the backup. Keep USB connected for recovery.',{0:region.name}));regions.push({address:region.address,sha256:hash});
 }
 const erased=[];
 for(const {name,address,size,md5:expected} of erase){
  progress(translate('Erasing ⟦0⟧…',{0:name}));
  await loader.eraseFlashRegion(address,size);
  const md5=(await loader.flashMd5sum(address,size)).toLowerCase();
  if(md5!==expected)throw new Error("Panel data could not be verified as erased. Reconnect via USB and repeat recovery.");
  erased.push({address,size,md5});
 }
 await writeAndCheck([boot],'selector');
 let factoryMd5;
 if(factory){
  progress(translate("Verifying the complete factory flash…"));
  factoryMd5=(await loader.flashMd5sum(0,0x1000000)).toLowerCase();
  if(factoryMd5!==plan.factoryMd5)throw new Error("The complete factory flash could not be verified.");
 }
 return {files,regions,erased,factoryMd5,mac:await loader.chip.readMac(loader)};
}
