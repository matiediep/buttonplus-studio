'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const {crc32}=require('node:zlib');
const {verifyPackage,inspectImage,inspectEspImage}=require('./firmware-package.cjs');
const {bundledFirmware,legacyUsbFirmware}=require('./bundled-firmware.cjs');
const imageMessages=require('./usb-image-messages.cjs');
const {resetPlan}=require('./usb-data-reset.cjs');
const FLASH=0x1000000,APP0=0x10000,APP1=0x210000,APP2=0x810000,SLOT=0x200000;
const SELECTORS=[0xa000,0xb000], SECTOR=0x1000;
const SNAPSHOT_REGIONS=[[0xc000,0x3f4000],[0x400000,0x400000],[0x800000,0x400000],[0xc00000,0x400000],[0,0xa000],[0xa000,0x2000]];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const md5=bytes=>createHash('md5').update(bytes).digest('hex');
const bundle=path.join(__dirname,'../vendor/usb-0.3.89');
const files=[['bootloader.bin',0],['partitions.bin',0x8000],['studio-app1.bin',0x210000],['otadata-app1.bin',0xa000]];
function requireThat(value,message){if(!value)throw new Error(message);}
function checkSecurity({mac,security,chip,flashSize}){
 requireThat(/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(mac),"Could not verify the MAC address.");
 requireThat(chip==='ESP32-S3'&&security?.chipId===9&&flashSize==='16MB',"Requires Button+ V2 with ESP32-S3 and 16 MiB flash.");
 requireThat(Number.isInteger(security.flags)&&Number.isInteger(security.flashCryptCnt)&&security.parsedFlags?.SECURE_BOOT_EN===false&&security.parsedFlags?.SECURE_DOWNLOAD_ENABLE===false&&(security.flags&5)===0&&security.flashCryptCnt.toString(2).replace(/0/g,'').length%2===0,"Security settings are active or could not be verified.");
}
function loadFiles(){
 const hashes=new Map(fs.readFileSync(path.join(bundle,'SHA256SUMS'),'utf8').trim().split('\n').map(line=>{const [hash,name]=line.trim().split(/\s+/);return [path.basename(name),hash];}));
 return files.map(([name,address])=>{const bytes=fs.readFileSync(path.join(bundle,'bins',name));const maximum={'bootloader.bin':0x8000,'partitions.bin':0x1000,'studio-app1.bin':SLOT,'otadata-app1.bin':0x2000}[name];requireThat(bytes.length>0&&bytes.length<=maximum,"Firmware exceeds the allowed write region.");requireThat(sha(bytes)===hashes.get(name),"USB firmware package is corrupt.");return file(name,address,bytes);});
}
function file(name,address,bytes){return {name,address,bytes:Buffer.from(bytes),sha256:sha(bytes),md5:md5(bytes)};}
/** Validate the table in a complete snapshot. */
function layout(flash){
 requireThat(flash.length===FLASH,"A full 16 MiB backup is required.");
 return partitionLayout(flash.subarray(0x8000,0x9000));
}
/** Apply the same partition checks to a short USB read and a full backup. */
function partitionLayout(table){
 const expected=loadFiles().find(f=>f.name==='partitions.bin').bytes;
 try {
  require('./usb-layout-migration.cjs').expandedTable(table);
  return 'studio-expanded';
 } catch {}
 let length=0;while(length+32<=table.length&&table.readUInt16LE(length)===0x50aa)length+=32;
 requireThat([192,224].includes(length)&&table.subarray(0,length).equals(expected.subarray(0,length)),"Unsupported partition layout.");
 const tail=table.subarray(length,length+32),marker=Buffer.concat([Buffer.from([0xeb,0xeb]),Buffer.alloc(14,0xff),Buffer.from(md5(table.subarray(0,length)),'hex')]);
 requireThat(tail.equals(Buffer.alloc(32,0xff))||tail.equals(marker),"Partition table or checksum mismatch.");
 requireThat(table.subarray(length+32).every(b=>b===0xff),"Unexpected partition table data.");
 return length===192?'vendor':'studio';
}
function hasStudioImage(flash){
 return [APP1,APP2].some(address=>{
  try{
   const slot=flash.subarray(address,address+SLOT);
   inspectImage(slot.subarray(0,inspectEspImage(slot,true)));
   return true;
  }catch{return false;}
 });
}
function inspectUpdateSlot(flash){
 const bytes=flash.subarray(0x810000,0xa10000);
 if(bytes.every(b=>b===0xff))return null;
 try{
  const imageBytes=inspectEspImage(bytes,true),info=inspectImage(bytes.subarray(0,imageBytes));
  // Trailing bytes may contain Studio's saved design. Keep the entire slot intact.
  return {version:info.version,imageBytes,sha256:sha(bytes)};
 }catch{throw new Error("The reserved update slot contains unrecognized data. It will not be erased. Use USB recovery with the original backup.");}
}
function validateBackup(flash){
 requireThat(layout(flash)==='vendor',"Use USB update or recovery for Studio panels.");
 requireThat(flash[0]===0xe9&&flash[APP0]===0xe9,"Original bootloader or app missing.");
 inspectUpdateSlot(flash);return loadFiles();
}
const vendorRegions=[{name:"Vendor app app0",address:APP0,size:SLOT},{name:"Vendor settings",address:0x410000,size:0x4000},{name:"Vendor data",address:0x414000,size:SLOT}];
/** Record the supplier regions protected by older Studio firmware. */
function protectedRegions(flash){
 return vendorRegions.map(region=>({...region,sha256:sha(flash.subarray(region.address,region.address+region.size))}));
}
function readBootSelection(flash,expanded=false){
 const count=expanded?2:3;
 const candidates=SELECTORS.flatMap(address=>{
  const record=flash.subarray(address,address+32);
  const sequence=record.readUInt32LE(0),state=record.readUInt32LE(24);
  if(!sequence||sequence===0xffffffff||![0,1,2,0xffffffff].includes(state)||
     record.readUInt32LE(28)!==crc32(record.subarray(0,4),0xffffffff))return [];
  return [{address,sequence,state,slot:(sequence-1)%count+(expanded?1:0)}];
 }).sort((a,b)=>b.sequence-a.sequence);
 const active=candidates[0]??(expanded&&flash.subarray(0xa000,0xc000).every(value=>value===255)
  ?{address:0xa000,sequence:1,state:2,slot:1}:null);
 requireThat(active&&active.sequence!==candidates[1]?.sequence&&[2,0xffffffff].includes(active.state),
  "Could not determine a stable boot slot. Finish the trial boot or use forced USB recovery.");
 const current=(expanded?[0,APP0,0x310000]:[APP0,APP1,APP2])[active.slot],image=flash.subarray(current,current+(expanded?0x300000:SLOT));
 if(active.slot===0)inspectEspImage(image,true);
 else inspectImage(image.subarray(0,inspectEspImage(image,true)));
 return active;
}
function describeSnapshot(flash){
 let kind;
 try{kind=layout(flash);}catch{return {kind:'unknown'};}
 if(kind==='vendor')return {kind,version:'Vendor firmware'};
 try{
  const expanded=kind==='studio-expanded';
  const {slot}=readBootSelection(flash,expanded);
  if(!slot)return {kind:'vendor',version:'Vendor firmware'};
  const image=flash.subarray((expanded?[0,APP0,0x310000]:[0,APP1,APP2])[slot]);
  return {kind:'studio',version:image.subarray(48,80).toString().split('\0')[0]};
 }catch{return {kind};}
}
function alternateStudioPlan(flash,image,job,active){
 const expanded=job.manifest.layout==='studio-expanded';
 const addresses=expanded?[0,APP0,0x310000]:[0,APP1,APP2];
 const limit=expanded?0x300000:SLOT, count=expanded?2:3;
 active??=readBootSelection(flash,expanded);
 requireThat(image.length<=limit,"Firmware exceeds the connected panel’s slot size.");
 const target=active.slot===1?2:1,address=addresses[target];
 const index=expanded?target-1:target;
 const sequence=active.sequence+1+(index-(active.sequence%count)+count)%count;
 requireThat(sequence<0xffffffff,"Boot sequence is exhausted. Use forced USB recovery.");
 const selector=Buffer.alloc(SECTOR,0xff);
 selector.writeUInt32LE(sequence);
 // USB recovery is independent of the network confirmation protocol.
 selector.writeUInt32LE(2,24);
 selector.writeUInt32LE(crc32(selector.subarray(0,4),0xffffffff),28);
 if(active.slot){
  const previous=addresses[active.slot];
  job.protectedRegions.push({name:'Previous Studio firmware',address:previous,size:limit,sha256:sha(flash.subarray(previous,previous+limit))});
 }
 return [file('studio-app'+target+'.bin',address,image),
  file('boot-selection.bin',SELECTORS.find(offset=>offset!==active.address),selector)];
}
class UsbInstaller {
 constructor(directory,options={}){this.directory=directory;this.jobs=new Map();this.sources=new Map();this.snapshotSource=null;this.verify=options.verify||verifyPackage;this.vendorRelease=options.vendorRelease||(()=>{throw new Error("Download official firmware first.");});}
 readBackup(directory,mac,{original=false}={}){
  directory=path.resolve(directory);
  const filename=path.join(directory,'flash-full.bin'),stat=fs.statSync(filename);
  requireThat(stat.isFile()&&stat.size===FLASH,"A full 16 MiB backup is required.");
  const flash=fs.readFileSync(filename);requireThat(flash.length===FLASH,"A full 16 MiB backup is required.");
  const manifestPath=path.join(directory,'manifest.json');
  let manifest;
  if(fs.existsSync(manifestPath)){
   const stat=fs.statSync(manifestPath);
   requireThat(stat.isFile()&&stat.size<1000000,"Invalid recovery manifest.");
   manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
   requireThat(manifest&&typeof manifest==='object',"Invalid recovery manifest.");
   if(original)requireThat(!['unsupported','backup-only'].includes(manifest.status),"Backup is not approved.");
  }else{
   const readSidecar=name=>{
    const filename=path.join(directory,name),stat=fs.statSync(filename);
    requireThat(stat.isFile()&&stat.size<1024,"Invalid recovery manifest.");
    return fs.readFileSync(filename,'utf8').trim();
   };
   manifest={mac:readSidecar('mac.txt'),backupSha256:readSidecar('flash-full.bin.sha256').split(/\s+/)[0]};
  }
  requireThat(typeof manifest.mac==='string'&&/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(manifest.mac)&&
   (!mac||manifest.mac.toLowerCase()===mac.toLowerCase()),"Backup belongs to a different MAC address.");
  requireThat(sha(flash)===manifest.backupSha256,"Backup changed or is corrupt.");
  if(manifest.readMd5!==undefined)requireThat(manifest.readMd5===md5(flash),"Backup read could not be verified.");
  else if(manifest.status!==undefined)requireThat(['backup-saved','write-authorized','written-and-verified','failed'].includes(manifest.status),"Backup has not been verified.");
  return {directory,flash,mac:manifest.mac.toLowerCase(),backupSha256:manifest.backupSha256};
 }
 readOriginal(directory,mac){
  const source=this.readBackup(directory,mac,{original:true});
  validateBackup(source.flash);
  return source;
 }
 registerSnapshot(selectedDirectory){
  let backup;
  try{backup=this.readBackup(selectedDirectory);}catch(error){
   if(['ENOENT','ENOTDIR'].includes(error.code))
    throw new Error("Choose the folder containing flash-full.bin and its backup metadata.");
   throw error;
  }
  const {directory,flash,mac,backupSha256}=backup;
  const {kind,version}=describeSnapshot(flash);
  const id=randomBytes(12).toString('hex');
  this.snapshotSource={id,directory,mac,backupSha256,kind,version};
  return {id,mac};
 }
 getSnapshotSource(id){
  requireThat(this.snapshotSource&&this.snapshotSource.id===id,"Select the full USB panel backup again.");
  return this.snapshotSource;
 }
 registerOriginal(directory){const source=this.readOriginal(directory);const id=randomBytes(12).toString('hex');this.sources.set(id,source.directory);return {id,mac:source.mac,directory:source.directory};}
 findOriginal(mac,sourceId){
  if(sourceId){requireThat(this.sources.has(sourceId),"Select the original backup again.");return this.readOriginal(this.sources.get(sourceId),mac);}
  const root=path.join(this.directory,'usb-backups');
  const candidates=[...this.sources.values(),...(fs.existsSync(root)?fs.readdirSync(root).sort().reverse().map(name=>path.join(root,name)):[])];
  for(const directory of candidates){try{return this.readOriginal(directory,mac);}catch{}}
  throw Object.assign(new Error("Select this panel’s original vendor backup. A Studio backup cannot replace it."),{code:'ORIGINAL_BACKUP_REQUIRED'});
 }
 /** Count verified installations with or without a backup, including later factory restores. */
 previouslyInstalled(mac){
  const prefix=mac.replaceAll(':','')+'-';
  let latest;
  for(const folder of ['usb-backups','usb-installs']){
   const backups=path.join(this.directory,folder);
   if(!fs.existsSync(backups))continue;
   for(const name of fs.readdirSync(backups).filter(name=>name.startsWith(prefix))){
    try{
     const previous=JSON.parse(fs.readFileSync(path.join(backups,name,'manifest.json'),'utf8'));
     const changesInstallation=['install','update'].includes(previous.mode)||previous.mode==='vendor'&&previous.factoryMd5||previous.mode==='snapshot';
     if(previous.mac===mac&&changesInstallation&&previous.status==='written-and-verified'&&
        (!latest||previous.finishedAt>=latest.finishedAt))latest=previous;
    }catch{}
   }
  }
  return Boolean(latest&&latest.mode!=='vendor'&&(latest.mode!=='snapshot'||latest.snapshotKind==='studio'));
 }
 /** A short, verified read is sufficient only for a first install on an original V2 layout. */
 async #inspectFirstInstall({mac,security,readRegion,checksum}){
  mac=mac.toLowerCase();
  if(this.previouslyInstalled(mac))return null;
  const table=await readRegion(0x8000,SECTOR);
  try{if(partitionLayout(table)!=='vendor')return null;}catch{return null;}
  for(const address of [0,APP0,APP1]){
   const header=await readRegion(address,SECTOR);
   if(address!==APP1&&header[0]!==0xe9)return null;
   if(header.subarray(80,112).toString().split('\0')[0]==='buttonplus-native')return null;
  }
  // An old Studio slot or unrecognized data requires the normal backup and inspection path.
  if(await checksum(APP2,SLOT)!==md5(Buffer.alloc(SLOT,0xff)))return null;
  const readMd5=await checksum(0,FLASH);
  requireThat(/^[a-f0-9]{32}$/.test(readMd5),"Read checksum mismatch. Read the panel again.");
  const id=randomBytes(12).toString('hex');
  const directory=path.join(this.directory,'usb-installs',mac.replaceAll(':','')+'-'+Date.now()+'-'+id);
  const manifest={id,mac,security,mode:'install',layout:'vendor',readMd5,createdAt:new Date().toISOString(),
   status:'awaiting-firmware',newPanel:true,firstInstallWithoutBackup:true,forced:false,resetData:false};
  this.jobs.set(id,{id,directory,manifest,bins:[],protectedRegions:[],eraseRegions:[]});
  return {id,mac,mode:'install',firstStudioInstall:true,setupDefault:true,awaitingFirmware:true};
 }
 /** Prepare a verified installation or retain the existing backup and recovery path. */
 prepare(payload){
  checkSecurity(payload);const mode=payload.mode||'install';requireThat(['install','update','restore','vendor','snapshot'].includes(mode),"Invalid USB operation.");
  const forced=payload.force===true;
  const deferFirmware=payload.deferFirmware===true;
  requireThat(!deferFirmware||(!forced&&['install','update'].includes(mode)),"Only normal Studio USB operations can defer firmware selection.");
  requireThat(!forced||mode==='update',"Forced USB is only available for Studio recovery.");
  const resetData=payload.resetData===true;
  requireThat(!resetData||forced,"Erasing panel data requires forced USB recovery.");
  if(payload.expectedMac)requireThat(payload.mac.toLowerCase()===payload.expectedMac.toLowerCase(),"The connected USB panel is not the selected panel.");
  if(mode==='install'&&deferFirmware&&typeof payload.readRegion==='function')return this.#inspectFirstInstall(payload);
  const flash=forced?null:Buffer.from(payload.flash);requireThat(forced||flash.length===FLASH,"Flash read is incomplete.");
  const id=randomBytes(12).toString('hex'),directory=path.join(this.directory,'usb-backups',payload.mac.replace(/:/g,'').toLowerCase()+'-'+Date.now()+'-'+id);
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  if(flash)fs.writeFileSync(path.join(directory,'flash-full.bin'),flash,{mode:0o600});
  const manifest={id,mode,forced,resetData,mac:payload.mac.toLowerCase(),createdAt:new Date().toISOString(),backupSha256:flash?sha(flash):undefined,readMd5:payload.readMd5,security:payload.security,status:forced?'force-prepared':'backup-saved'};
  if(mode==='install'&&deferFirmware)manifest.newPanel=true;
  const job={id,directory,manifest,bins:[],protectedRegions:flash&&!manifest.newPanel?protectedRegions(flash):[],eraseRegions:resetData?resetPlan():[]};
  this.record(job);
  try{
   if(flash){
    requireThat(typeof payload.readMd5==='string'&&payload.readMd5.toLowerCase()===md5(flash),"Read checksum mismatch. Read the panel again.");
    try{manifest.layout=layout(flash);}catch{manifest.layout='unknown';}
   }
   const reinstall=mode==='install'&&['studio','studio-expanded'].includes(manifest.layout);
   // The Add panel wizard requests a fresh setup even if this chip already runs Studio.
   if(reinstall){
    manifest.reinstall=true;
    if(!manifest.newPanel)manifest.mode='update';
   }
   const studioOperation=['install','update'].includes(mode);
   const firstStudioInstall=studioOperation&&manifest.layout==='vendor'&&
    !hasStudioImage(flash)&&!this.previouslyInstalled(manifest.mac);
   const setupDefault=resetData||manifest.newPanel===true||firstStudioInstall;
   if(deferFirmware){
    const requirePackage=mode==='update'&&payload.requirePackage===true;
    if(requirePackage)manifest.requirePackage=true;
    manifest.status='awaiting-firmware';
    job.sourceId=payload.sourceId;
    this.record(job);this.jobs.set(id,job);
    return {id,directory,mac:manifest.mac,mode:manifest.mode,setupDefault,firstStudioInstall,reinstall,requirePackage,awaitingFirmware:true,backupSha256:manifest.backupSha256};
   }
   const plan=this.plan(job,flash,payload);
   return {...plan,setupDefault:setupDefault||plan.mode==='install'&&plan.layout==='studio-expanded',firstStudioInstall};
  }catch(error){manifest.status='backup-only';manifest.error=error.message;this.record(job);
   if(mode==='restore'&&error.code==='ORIGINAL_BACKUP_REQUIRED'){this.jobs.set(id,job);return {id,directory,mac:manifest.mac,mode,layout:manifest.layout,backupOnly:true,error:error.message,backupSha256:manifest.backupSha256};}
   throw new Error(error.message+(flash?' The current flash is saved in '+directory:''));}
 }
 /** Bind the signed firmware to the original inspection, including after a cancelled confirmation. */
 selectFirmware(id,selection={}){
  const current=this.jobs.get(id);
  const backup=['backup-saved','inspected'].includes(current?.manifest.status)?current.backup:current;
  requireThat(backup?.manifest.status==='awaiting-firmware',"Create a fresh USB backup first.");
  requireThat(!backup.manifest.requirePackage||selection.package?.length,"Choose a signed .bpf package first.");
  if(backup.manifest.firstInstallWithoutBackup){
   const selected=selection.package?this.verify(Buffer.from(selection.package)):bundledFirmware();
   const job={...backup,backup,manifest:{...backup.manifest,status:'inspected'},protectedRegions:[]};
   return this.plan(job,null,{selected});
  }
  const flash=fs.readFileSync(path.join(backup.directory,'flash-full.bin'));
  requireThat(sha(flash)===backup.manifest.backupSha256,"Backup changed.");
  const job={...backup,backup,manifest:{...backup.manifest,status:'backup-saved'},protectedRegions:[...backup.protectedRegions]};
  return this.plan(job,flash,{package:selection.package,sourceId:selection.sourceId??backup.sourceId});
 }
 /** Build the write plan only from verified firmware and an inspected or backed-up device. */
 plan(job,flash,payload){
   const {id,directory,manifest}=job;
   const {forced,resetData,mode}=manifest;
   const bundled=['vendor','snapshot'].includes(mode)?null:loadFiles();let original;
   if(forced){
    const selected=payload.package?this.verify(Buffer.from(payload.package)):legacyUsbFirmware();
    manifest.version=selected.version;manifest.repairsBoot=true;
    job.bins=bundled.map(f=>f.address===APP1?file(f.name,f.address,selected.image):f);
   }else if(mode==='vendor'){
    const release=this.vendorRelease(payload.vendorReleaseId);
    requireThat(/^\d+\.\d+\.\d+-V2$/.test(release.version),"Only stable official Button+ V2 firmware is allowed.");
    manifest.version=release.version;
    manifest.vendorSource={url:release.url,zipSha256:release.zipSha256,imageSha256:release.imageSha256};
    job.bins=[file('official-bootloader.bin',0,release.bootloader),file('official-partitions.bin',0x8000,release.partitions),
     file('official-button30.bin',APP0,release.image),file('official-ota-data.bin',0xa000,release.selector)];
    job.protectedRegions=[];
    const factoryFlash=Buffer.alloc(FLASH,0xff);
    for(const bin of job.bins)bin.bytes.copy(factoryFlash,bin.address);
    manifest.factoryMd5=md5(factoryFlash);
   }else if(mode==='snapshot'){
    const selected=this.getSnapshotSource(payload.snapshotId);
    const source=this.readBackup(selected.directory,manifest.mac);
    requireThat(source.backupSha256===selected.backupSha256&&source.mac===selected.mac,"Backup changed or is corrupt.");
    manifest.snapshotSource=source.directory;
    manifest.snapshotMd5=md5(source.flash);
    manifest.snapshotKind=selected.kind;
    manifest.version=selected.version;
    job.bins=SNAPSHOT_REGIONS.map(([address,size])=>file('flash-full.bin',address,source.flash.subarray(address,address+size)));
    job.protectedRegions=[];
   }else if(mode==='install'){
    const selected=manifest.firstInstallWithoutBackup?payload.selected:
     payload.package?this.verify(Buffer.from(payload.package)):bundledFirmware();
    const fromVendor=flash&&manifest.layout==='vendor';
    if(flash&&!fromVendor)requireThat(manifest.newPanel&&manifest.reinstall,"Unsupported partition layout.");
    job.bins=fromVendor?validateBackup(flash):bundled;
    if(fromVendor)original={directory,flash,mac:manifest.mac,backupSha256:manifest.backupSha256};
    let cleanImage;
    if(selected.build>=241){
     const {prepareStudioImage}=require('./usb-layout-migration.cjs');
     const table=fs.readFileSync(path.join(__dirname,'../vendor/upgrade-firmware/partitions-studio.bin'));
     const image=original&&!manifest.newPanel?prepareStudioImage(original,original,table,selected.file):
      require('./usb-studio-image.cjs')(table,selected.file);
     manifest.layout='studio-expanded';
     cleanImage=image.flash;
    }else if(manifest.newPanel){
     manifest.layout='studio';
     // Older firmware boots from app1. Keep its slot layout but start with an empty chip.
     requireThat(selected.image.length<=SLOT,"Firmware image exceeds the slot size.");
     cleanImage=Buffer.alloc(FLASH,0xff);
     for(const entry of bundled){
      const bytes=entry.address===APP1?selected.image:entry.bytes;
      bytes.copy(cleanImage,entry.address);
     }
    }
    if(cleanImage){
     manifest.snapshotMd5=md5(cleanImage);
     job.bins=SNAPSHOT_REGIONS.map(([address,size])=>file('flash-full.bin',address,cleanImage.subarray(address,address+size)));
     job.protectedRegions=[];
    }else{
     job.bins=job.bins.map(f=>f.name==='studio-app1.bin'?file(f.name,f.address,selected.image):f);
     const previous=inspectUpdateSlot(flash);
     if(previous){manifest.previousStudioUpdateSlot=previous;job.protectedRegions.push({name:'Previous Studio update slot',address:0x810000,size:SLOT,sha256:previous.sha256});}
    }
    manifest.version=selected.version;
   }else if(mode==='restore'){
    original=this.findOriginal(manifest.mac,payload.sourceId);
    // Migration can erase supplier regions before switching the partition table.
    const fullRestore=manifest.layout==='studio-expanded'||job.protectedRegions.some(({address,size})=>
     !flash.subarray(address,address+size).equals(original.flash.subarray(address,address+size)));
    if(!fullRestore){
     const selector=bundled.find(f=>f.name==='otadata-app1.bin').bytes;
     job.bins=[file('originele-bootloader.bin',0,original.flash.subarray(0,0x8000)),file('originele-partitions.bin',0x8000,original.flash.subarray(0x8000,0x9000)),file('start-originele-app0.bin',0xa000,Buffer.concat([selector.subarray(0,0x1000),Buffer.alloc(0x1000,0xff)]))];
    }else{
     manifest.snapshotSource=original.directory;
     manifest.snapshotMd5=md5(original.flash);
     job.bins=SNAPSHOT_REGIONS.map(([address,size])=>file('flash-full.bin',address,original.flash.subarray(address,address+size)));
     job.protectedRegions=[];
    }
    manifest.version="Vendor firmware";
   }else{
    const expanded=manifest.layout==='studio-expanded';
    const selected=payload.package?this.verify(Buffer.from(payload.package)):
     expanded?bundledFirmware():legacyUsbFirmware();
    manifest.version=selected.version;
    if(expanded)job.protectedRegions=[];
    const builds=(expanded?[APP0,0x310000]:[APP1,APP2]).map(address=>flash.subarray(address+48,address+80).toString().split('\0')[0]).filter(version=>/^0\.3\.\d+$/.test(version));
    manifest.downgrade=builds.some(version=>Number(version.split('.').at(-1))>selected.build);
    let active;
    if(manifest.reinstall){
     try{active=readBootSelection(flash,expanded);}catch{}
    }
    let needsRepair=!['studio','studio-expanded'].includes(manifest.layout);try{inspectEspImage(flash.subarray(0,0x8000),true);}catch{needsRepair=true;}
    if(expanded&&(needsRepair||manifest.reinstall&&!active))throw new Error('Gebruik de geverifieerde Studio USB-migratieback-up om de opstartindeling te herstellen.');
    if(manifest.layout==='vendor'&&flash[0]===0xe9){
     job.bins=validateBackup(flash).map(f=>f.address===APP1?file(f.name,f.address,selected.image):f);
     original={directory,flash,mac:manifest.mac,backupSha256:manifest.backupSha256};
     const previous=inspectUpdateSlot(flash);
     if(previous)job.protectedRegions.push({name:'Previous Studio update slot',address:APP2,size:SLOT,sha256:previous.sha256});
     manifest.repairsBoot=true;
    }else if(manifest.reinstall&&(!active||needsRepair)){
     job.bins=bundled.filter(f=>f.address!==0x8000&&(needsRepair||f.address!==0))
      .map(f=>f.address===APP1?file(f.name,f.address,selected.image):f);
     job.protectedRegions.push({name:'Previous Studio update slot',address:APP2,size:SLOT,sha256:sha(flash.subarray(APP2,APP2+SLOT))});
     manifest.repairsBoot=true;
    }else if(needsRepair){
     original=this.findOriginal(manifest.mac,payload.sourceId);
     requireThat(sha(flash.subarray(APP0,APP0+SLOT))===sha(original.flash.subarray(APP0,APP0+SLOT)),"Vendor app does not match the backup.");
     job.bins=bundled.map(f=>f.address===APP1?file(f.name,f.address,selected.image):f);
     manifest.repairsBoot=true;
    }else{
     job.bins=alternateStudioPlan(flash,selected.image,job,active);
     try{original=this.findOriginal(manifest.mac,payload.sourceId);}catch(error){if(payload.sourceId)throw error;}
    }
   }
   manifest.originalBackupDirectory=original?.directory;manifest.originalBackupSha256=original?.backupSha256;
   if(original){job.original=original;if(original.directory===directory)this.writeRestoreFiles(original);}
   // Start selection is written last, only after all application bytes were sent.
   if(!manifest.snapshotMd5){
    job.bins.sort((a,b)=>Number(SELECTORS.includes(a.address))-Number(SELECTORS.includes(b.address))||a.address-b.address);
    for(const f of job.bins)requireThat((f.address===0&&f.bytes.length<=0x8000)||(f.address===0x8000&&f.bytes.length<=SECTOR)||
     (SELECTORS.includes(f.address)&&(f.bytes.length===SECTOR||f.address===SELECTORS[0]&&f.bytes.length===SECTOR*2))||
     (([APP1,APP2].includes(f.address)||mode==='vendor'&&f.address===APP0)&&f.bytes.length<=SLOT)||
     (manifest.layout==='studio-expanded'&&[APP0,0x310000].includes(f.address)&&f.bytes.length<=0x300000),"Write region is not allowed.");
   }
   manifest.files=job.bins.map(({bytes,...info})=>info);manifest.eraseRegions=job.eraseRegions;this.record(job);this.jobs.set(id,job);
   return {id,directory,mac:manifest.mac,mode,forced,resetData,version:manifest.version,layout:manifest.layout,reinstall:manifest.reinstall===true,requirePackage:manifest.requirePackage===true,repairsBoot:!!manifest.repairsBoot,originalBackupDirectory:original?.directory,protectedRegions:job.protectedRegions,backupSha256:manifest.backupSha256};
 }
 writeRestoreFiles(original){
  const restore=path.join(original.directory,'herstel');fs.mkdirSync(restore,{recursive:true,mode:0o700});const selector=loadFiles().find(f=>f.name==='otadata-app1.bin').bytes,flash=original.flash;
  for(const [name,bytes]of [['originele-bootloader.bin',flash.subarray(0,0x8000)],['originele-partitions.bin',flash.subarray(0x8000,0x9000)],['originele-otadata.bin',flash.subarray(0xa000,0xc000)],['start-originele-app0.bin',Buffer.concat([selector.subarray(0,0x1000),Buffer.alloc(0x1000,0xff)])]])fs.writeFileSync(path.join(restore,name),bytes,{mode:0o600});
 }
 /** Recheck the panel, its full flash checksum and any backup before authorizing writes. */
 authorize(id,identity){
  const job=this.jobs.get(id);requireThat(job,"Create a fresh USB backup first.");checkSecurity(identity);
  requireThat(identity.mac.toLowerCase()===job.manifest.mac,"Different panel connected. Create a new backup.");
  requireThat(job.manifest.status===(job.manifest.forced?'force-prepared':job.manifest.firstInstallWithoutBackup?'inspected':'backup-saved'),"Session already used. Read the panel again.");
  if(!job.manifest.forced){
   if(!job.manifest.firstInstallWithoutBackup)requireThat(sha(fs.readFileSync(path.join(job.directory,'flash-full.bin')))===job.manifest.backupSha256,"Backup changed.");
   requireThat(identity.currentMd5?.toLowerCase()===job.manifest.readMd5.toLowerCase(),"Panel flash changed. Read the panel again.");
  }
  if(job.original)this.readOriginal(job.original.directory,job.manifest.mac);
  job.manifest.status='write-authorized';this.record(job);
  return {mode:job.manifest.mode,layout:job.manifest.layout,version:job.manifest.version,resetData:job.manifest.resetData,factoryMd5:job.manifest.factoryMd5,snapshotMd5:job.manifest.snapshotMd5,
   files:job.bins.map(({bytes,...f})=>({...f,data:Uint8Array.from(bytes)})),
   protectedRegions:job.protectedRegions,eraseRegions:job.eraseRegions.map(region=>({...region}))};
 }
 finish(id,result){
  const job=this.jobs.get(id);requireThat(job,"USB session not found.");
  requireThat(job.manifest.status==='write-authorized',"USB write not authorised for this session.");
  if(result.success){
   requireThat(result.mac?.toLowerCase()===job.manifest.mac,"MAC address not verified after writing.");
   requireThat(Array.isArray(result.regions)&&job.protectedRegions.every(expected=>result.regions.some(actual=>actual.address===expected.address&&actual.sha256===expected.sha256)),"Vendor firmware and data preservation not verified.");
   requireThat(Array.isArray(result.files)&&job.bins.every(expected=>result.files.some(actual=>actual.address===expected.address&&actual.md5===expected.md5)),"Not all written files were verified.");
   if(job.manifest.factoryMd5)requireThat(result.factoryMd5===job.manifest.factoryMd5,"The complete factory flash could not be verified.");
   if(job.manifest.snapshotMd5)requireThat(result.snapshotMd5===job.manifest.snapshotMd5,imageMessages[job.manifest.mode].failed);
   if(job.manifest.resetData)requireThat(Array.isArray(result.erased)&&job.eraseRegions.every(expected=>
    result.erased.some(actual=>actual.address===expected.address&&actual.size===expected.size&&actual.md5===expected.md5)),
    "Could not verify that all panel data was erased.");
  }
  job.manifest.status=result.success?'written-and-verified':'failed';job.manifest.error=result.error;job.manifest.finishedAt=new Date().toISOString();this.record(job);return {directory:job.directory};
 }
 /** Keep the installation receipt separate from selectable USB backups. */
 record(job){
  if(job.manifest.firstInstallWithoutBackup)fs.mkdirSync(job.directory,{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(job.directory,'manifest.json'),JSON.stringify(job.manifest,null,2),{mode:0o600});}
}
module.exports={SNAPSHOT_REGIONS,UsbInstaller,checkSecurity,validateBackup,inspectUpdateSlot,loadFiles,sha,md5,layout};
