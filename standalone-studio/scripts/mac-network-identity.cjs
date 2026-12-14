'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const buildWifi=require('../native-tools/build-wifi.cjs');

// TN3179: local-network privacy uses the main executable UUID. Electron's stock
// UUID must not identify Button+ Studio as the same program as other Electron apps.
// This hook runs before electron-builder signs the modified app.
function identifyExecutable(input,appId){
 const data=Buffer.from(input);
 if(data.length<32||data.readUInt32LE(0)!==0xfeedfacf)throw new Error('Expected a 64-bit little-endian Mach-O executable.');
 const count=data.readUInt32LE(16),end=32+data.readUInt32LE(20);
 if(end>data.length||count>data.length/8)throw new Error('Invalid Mach-O load commands.');
 let position=32,uuidOffset,signatureOffset=data.length;
 for(let i=0;i<count;i++){
  if(position+8>end)throw new Error('Truncated Mach-O load command.');
  const command=data.readUInt32LE(position),size=data.readUInt32LE(position+4);
  if(size<8||position+size>end)throw new Error('Invalid Mach-O load command size.');
  if(command===0x1b){if(size!==24||uuidOffset!==undefined)throw new Error('Invalid Mach-O UUID command.');uuidOffset=position+8;}
  if(command===0x1d){
   if(size!==16)throw new Error('Invalid Mach-O signature command.');
   signatureOffset=data.readUInt32LE(position+8);
   if(signatureOffset<end||signatureOffset>data.length)throw new Error('Invalid Mach-O signature offset.');
  }
  position+=size;
 }
 if(uuidOffset===undefined||position!==end)throw new Error('Missing Mach-O executable UUID.');
 const normalized=Buffer.from(data.subarray(0,signatureOffset));
 normalized.fill(0,uuidOffset,uuidOffset+16);
 const uuid=crypto.createHash('sha256').update('ButtonPlusMacNetworkIdentity:v1\0'+appId+'\0').update(normalized).digest().subarray(0,16);
 uuid[6]=(uuid[6]&0x0f)|0x80;uuid[8]=(uuid[8]&0x3f)|0x80;
 uuid.copy(data,uuidOffset);
 return {data,uuid:uuid.toString('hex'),uuidOffset};
}
async function macNetworkIdentity(context){
 if(context.electronPlatformName!=='darwin')return;
 const info=context.packager.appInfo;
 const executable=path.join(context.appOutDir,info.productFilename+'.app','Contents','MacOS',info.productFilename);
 const input=fs.readFileSync(executable),result=identifyExecutable(input,info.id);
 if(!result.data.equals(input))fs.writeFileSync(executable,result.data);
 console.log('Button+ Studio local-network executable identity: '+result.uuid);
 const {Arch}=require('electron-builder');
 const arch=context.arch===Arch.arm64?'arm64':'x86_64';
 buildWifi(path.join(path.dirname(executable),'wifi-networks.node'),arch);
}
module.exports=macNetworkIdentity;
module.exports.identifyExecutable=identifyExecutable;
