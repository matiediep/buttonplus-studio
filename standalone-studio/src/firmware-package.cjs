'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {readPackage}=require('../vendor/studio/lib/native/FirmwareUpdate');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest();
function inspectEspImage(image,allowTrailing=false){
 if(image.length<32||image[0]!==0xe9||image.readUInt16LE(12)!==9||image[23]!==1||image[1]<1||image[1]>16)throw new Error("Unsupported ESP32-S3 image.");
 let offset=24,checksum=0xef;
 for(let n=0;n<image[1];n++){
  if(offset+8>image.length)throw new Error("Incomplete firmware image.");
  const size=image.readUInt32LE(offset+4);offset+=8;if(offset+size>image.length)throw new Error("Incomplete firmware segment.");
  for(const byte of image.subarray(offset,offset+size))checksum^=byte;offset+=size;
 }
 const checkOffset=Math.ceil((offset+1)/16)*16-1;
 if(checkOffset+33>image.length||!allowTrailing&&checkOffset+33!==image.length||image[checkOffset]!==checksum||!sha(image.subarray(0,checkOffset+1)).equals(image.subarray(checkOffset+1,checkOffset+33)))throw new Error("Firmware checksum mismatch.");
 return checkOffset+33;
}
function inspectImage(image){
 if(image.length<288||image.length>0x300000)throw new Error("Firmware image exceeds the slot size.");
 inspectEspImage(image);
 const version=image.subarray(48,80).toString().split('\0')[0],project=image.subarray(80,112).toString().split('\0')[0];
 if(image.readUInt32LE(32)!==0xabcd5432||project!=='buttonplus-native'||!/^0\.3\.[1-9][0-9]*$/.test(version))throw new Error("Not a Button+ Studio firmware image.");
 return {version,build:Number(version.split('.').at(-1))};
}
function trustedKeys(){
 const image=fs.readFileSync(path.join(__dirname,'../vendor/usb-0.3.89/bins/studio-app1.bin'));
 const candidates=image.toString().match(/-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----/g)||[];
 return candidates.flatMap(pem=>{try{return [crypto.createPublicKey(pem)];}catch{return [];}});
}
function verifyPackage(file,keys=trustedKeys()){
 file=Buffer.from(file);const parsed=readPackage(file),info=inspectImage(parsed.image);
 if(info.build!==parsed.version)throw new Error("Package and image versions differ.");
 const signature=file.subarray(45,45+file[44]);
 if(!keys.some(key=>crypto.verify('sha256',file.subarray(0,44),key,signature)))throw new Error("Firmware signature is not trusted.");
 return {...info,image:Buffer.from(parsed.image),file};
}
module.exports={verifyPackage,inspectImage,inspectEspImage,trustedKeys};
