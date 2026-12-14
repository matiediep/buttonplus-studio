'use strict';

const {createHash}=require('node:crypto');
const {layout,UsbInstaller}=require('./usb.cjs');
const {verifyPackage}=require('./firmware-package.cjs');

const FLASH=0x1000000, SECTOR=0x1000, TABLE=0x8000, SELECTOR=0xa000;
const SLOT_A=0x10000, SLOT_B=0x310000, SLOT_BYTES=0x300000;
const SETTINGS=0x614000, DESIGN=0x810000, OLD_DESIGN=0xa10000, OLD_DESIGN_END=0xe10000;

function digest(bytes, algorithm='sha256'){return createHash(algorithm).update(bytes).digest();}
function requireThat(value,message){if(!value)throw new Error(message);}

function expandedTable(bytes){
 const specification=[
  [1,1,0x9000,SECTOR,'phy_init'], [1,0,SELECTOR,2*SECTOR,'otadata'],
  [0,16,SLOT_A,SLOT_BYTES,'app1'], [0,17,SLOT_B,SLOT_BYTES,'app2'],
 ];
 requireThat(bytes.length>=160&&bytes.length<=SECTOR,'Invalid Studio partition table size.');
 for(const [index,[type,subtype,address,size,name]] of specification.entries()){
  const entry=bytes.subarray(index*32,index*32+32);
  requireThat(entry.readUInt16LE(0)===0x50aa&&entry[2]===type&&entry[3]===subtype&&
   entry.readUInt32LE(4)===address&&entry.readUInt32LE(8)===size&&
   entry.subarray(12,28).toString().split('\0')[0]===name&&entry.readUInt32LE(28)===0,
  'The partition table is not the Studio-only layout.');
 }
 requireThat(bytes.readUInt16LE(128)===0xebeb&&bytes.subarray(130,144).every(b=>b===255)&&
  digest(bytes.subarray(0,128),'md5').equals(bytes.subarray(144,160))&&bytes.subarray(160).every(b=>b===255),
 'The Studio partition table checksum is invalid.');
 return bytes;
}

function verifySupplierSnapshot(snapshot, original){
 requireThat(original.mac===snapshot.mac,'Both backups must belong to the same panel.');
 for(const [start,end] of [[SLOT_A,0x210000],[0x410000,SETTINGS]]){
  requireThat(snapshot.flash.subarray(start,end).equals(original.flash.subarray(start,end)),
   'The original backup does not match the saved supplier firmware and data.');
 }
}

function copyDesignStorage(source, target, active){
 const journal=OLD_DESIGN_END;
 const magic=source.readUInt32LE(journal)===0x314d5042;
 if(active==='unknown'&&!magic)
  throw new Error('The saved flash has neither a recognized layout nor a Studio migration journal.');
 if((active==='studio-expanded'&&!magic)||(magic&&source.readUInt32LE(journal+4)===0)){
  source.copy(target,DESIGN,DESIGN,OLD_DESIGN_END);
  return;
 }
 if(active==='vendor')return;
 if(!magic){
  source.copy(target,DESIGN,OLD_DESIGN,OLD_DESIGN_END);
  return;
 }
 const sourceBlocks=(OLD_DESIGN_END-OLD_DESIGN)/SECTOR;
 let encounteredPending=false;
 for(let block=0;block<sourceBlocks;block++){
  const pending=(source.readUInt32LE(journal+8+Math.floor(block/32)*4)&(1<<(block%32)))!==0;
  if(pending)encounteredPending=true;
  else requireThat(!encounteredPending,'Invalid Studio migration journal.');
  const from=(pending?OLD_DESIGN:DESIGN)+block*SECTOR;
  source.copy(target,DESIGN+block*SECTOR,from,from+SECTOR);
 }
}

function prepareStudioImage(snapshot, original, table, packageFile){
 requireThat(original.mac===snapshot.mac,'Both backups must belong to the same panel.');
 let active;
 try{active=layout(snapshot.flash);}catch{active='unknown';}
 const firmware=verifyPackage(packageFile);
 requireThat(firmware.build>=239,'Choose firmware with Studio-only layout support.');
 const flash=Buffer.alloc(FLASH,0xff);
 // Reuse the verified Studio bootloader from our installation bundle, even when the source ran vendor firmware.
 const {loadFiles}=require('./usb.cjs');
 loadFiles().find(file=>file.address===0).bytes.copy(flash);
 expandedTable(table).copy(flash,TABLE);
 firmware.image.copy(flash,SLOT_A);
 firmware.image.copy(flash,SLOT_B);
 if(active!=='vendor')snapshot.flash.copy(flash,SETTINGS,SETTINGS,DESIGN);
 copyDesignStorage(snapshot.flash,flash,active);
 // An erased selector makes the bootloader select and validate the first available OTA image.
 return {flash,mac:snapshot.mac,version:firmware.version,kind:'studio'};
}

function readMigrationSources(workspace, snapshot, original){
 const installer=new UsbInstaller(workspace);
 return {snapshot:installer.readBackup(snapshot),original:installer.readOriginal(original)};
}

module.exports={expandedTable,prepareStudioImage,readMigrationSources,verifySupplierSnapshot};
