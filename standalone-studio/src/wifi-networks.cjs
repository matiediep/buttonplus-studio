'use strict';

const {execFile}=require('node:child_process');
const {readFile}=require('node:fs/promises');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {promisify}=require('node:util');

const run=promisify(execFile);
const isSsid=name=>typeof name==='string'&&name.length>0&&Buffer.byteLength(name)<=32&&!/[\0\r\n]/.test(name);

let macWifi;
function macWifiModule(packaged){
 if(macWifi)return macWifi;
 if(packaged){
  macWifi=require(path.join(process.resourcesPath,'..','MacOS','wifi-networks.node'));
 }else{
  const directory=mkdtempSync(path.join(tmpdir(),'buttonplus-wifi-'));
  try{
   const modulePath=path.join(directory,'wifi-networks.node');
   require('../native-tools/build-wifi.cjs')(modulePath,process.arch==='x64'?'x86_64':process.arch);
   macWifi=require(modulePath);
  }finally{rmSync(directory,{recursive:true,force:true});}
 }
 return macWifi;
}

async function readNetworks(packaged){
 if(process.platform==='darwin'){
  const wifi=macWifiModule(packaged);
  let state=wifi.authorization();
  let requested=false;
  const deadline=Date.now()+45000;
  while(state==='undetermined'&&Date.now()<deadline){
   // At startup the app may still be coming to the foreground. The native
   // binding requests at most once, when the system can show its dialog.
   requested ||= wifi.requestAuthorization();
   await delay(200,undefined,{ref:false});
   state=wifi.authorization();
  }
  if(state!=='authorized')return {locationRequired:true};
  const result=await wifi.scan();
  return wifi.authorization()==='authorized'?JSON.parse(result):{locationRequired:true};
 }
 if(process.platform==='win32'){
  const {bundledUsbCommand}=await import('./usb-native.mjs');
  const {executable}=bundledUsbCommand();
  const script=await readFile(path.join(__dirname,'wifi-networks-win.py'),'utf8');
  const {stdout}=await run(executable,['-I','-c',script],{timeout:10000,windowsHide:true});
  return JSON.parse(stdout);
 }
 return {};
}

/** List every SSID, but only suggest a connected network automatically if seen on 2.4 GHz. */
async function listWifiNetworks(packaged){
 const read=readNetworks(packaged).catch(()=>({}));
 const {nearby=[],other=[],current=[],locationRequired=false}=await read;
 const active=current.filter(isSsid);
 const connected=active.find(name=>nearby.includes(name))||'';
 const names=new Set([...nearby,...other].filter(isSsid));
 const first=new Set(active);
 for(const name of first)names.delete(name);
 const networks=[...first,...[...names].sort((a,b)=>a.localeCompare(b))];
 return {networks,connected,locationRequired};
}

/** Share pending scans and reuse only recent results from startup or the active wizard. */
function createWifiScanner(packaged){
 let pending,cached,expires=0;
 return function scanWifiNetworks(refresh=false){
  if(pending)return pending;
  if(!refresh&&Date.now()<expires&&cached?.networks.length&&
     (process.platform!=='darwin'||macWifiModule(packaged).authorization()==='authorized'))return Promise.resolve(cached);
  pending=listWifiNetworks(packaged).then(result=>{
   cached=result;
   expires=Date.now()+120000;
   return result;
  }).finally(()=>{pending=null;});
  return pending;
 };
}

module.exports={createWifiScanner};
