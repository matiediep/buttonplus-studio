'use strict';

const checkBundledFirmware=require('../../scripts/check-bundled-firmware.cjs');
const {legacyUsbFirmware,bundledFirmware}=require('../src/bundled-firmware.cjs');
const fs=require('node:fs');
const path=require('node:path');
const {prepareMacUpdates,verifyUpdates}=require('./verify-updates.cjs');
const macNetworkIdentity=require('./mac-network-identity.cjs');

// Inspect literal path components, independently of the builder's glob patterns.
function checkPath(name){
 const sensitive=/^(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.git|secrets\.ya?ml|id_(?:rsa|ed25519|ecdsa|dsa)|.*\.(?:pfx|p12|key|jks|keystore|mobileprovision))$/i;
 if(name.split(/[\\/]/).some(part=>sensitive.test(part))){
  throw new Error('Sensitive path in Desktop package: '+name);
 }
}

// Inspect loose files and ASAR entries before packaging the installers.
async function verifyPackage(context){
 await macNetworkIdentity(context);
 const root=context.electronPlatformName==='darwin'
  ? path.join(context.appOutDir,context.packager.appInfo.productFilename+'.app','Contents')
  : context.appOutDir;
 const {listPackage,uncache}=await import('@electron/asar');
 const expected=context.electronPlatformName==='darwin'?'Resources/app.asar':'resources/app.asar';
 // Keep the extension outside ASAR so the operating system can launch Claude's installer.
 require('node:child_process').execFileSync(process.platform==='win32'?'python':'python3',
  [path.join(__dirname,'claude-extension.py'),path.join(root,path.dirname(expected),'ButtonPlus-Studio.mcpb')]);
 const firmware=[];
 let checked=false;
 for(const entry of fs.readdirSync(root,{recursive:true,withFileTypes:true})){
  const file=path.join(entry.parentPath,entry.name);
  const relative=path.relative(root,file).split(path.sep).join('/');
  checkPath(relative);
  if(/\.bpf$/i.test(relative))firmware.push(relative);
  if(!entry.isFile()||!entry.name.endsWith('.asar'))continue;
  try{
   const names=listPackage(file);
   for(const name of names){
    checkPath(name);
    if(/\.bpf$/i.test(name)){
     const item=name.split(path.sep).slice(1).join('/');
     firmware.push(relative===expected?item:relative+'/'+item);
    }
   }
   if(relative===expected){
    if(!names.includes(path.sep+'package.json'))throw new Error('Missing Desktop package manifest');
    checked=true;
   }
  }finally{uncache(file);}
 }
 if(!checked)throw new Error('Missing Desktop archive: '+expected);
 const resources=path.dirname(path.join(root,expected));
 const mac=context.electronPlatformName==='darwin';
 if(mac)prepareMacUpdates(resources,context.packager);
 if(mac||context.targets.some(target=>target.name==='nsis')){
  await verifyUpdates(resources,context.electronPlatformName,mac&&context.packager.platformSpecificBuildOptions.identity==='-');
 }
 checkBundledFirmware(firmware,legacyUsbFirmware().build);
 if(!firmware.includes('vendor/upgrade-firmware/Studio-'+bundledFirmware().version+'.bpf')){
  throw new Error('Desktop network firmware differs from the packaged target');
 }
 console.log('Verified Desktop package paths including '+expected);
}

module.exports=verifyPackage;
