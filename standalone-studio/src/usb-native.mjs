import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createUsbSession} from './usb-session.mjs';
import {checkAbort} from './usb-read.mjs';
export function bundledUsbCommand(platform=process.platform,architecture=process.arch,base=new URL('../vendor/esptool-native/',import.meta.url)){
 const directory=fileURLToPath(new URL(`${platform}-${architecture}/`,base)).replace(/\.asar([/\\])/,'.asar.unpacked$1');
 return platform==='win32'
  ? {executable:path.join(directory,'python.exe'),args:['-I','-u',path.join(directory,'esptool-worker.py')]}
  : {executable:path.join(directory,'esptool-worker'),args:[]};
}
const bundled=bundledUsbCommand();
export class EspToolWorker{
 constructor({executable=bundled.executable,args=executable===bundled.executable?bundled.args:[],onProgress=()=>{}}={}){
  if(!existsSync(executable))throw new Error("USB engine missing. Install the Studio package for this platform.");
  this.child=spawn(executable,args,{stdio:['pipe','pipe','pipe'],windowsHide:true});this.pending=new Map();this.sequence=0;this.onProgress=onProgress;
  createInterface({input:this.child.stdout}).on('line',line=>{
   let reply;try{reply=JSON.parse(line);}catch{return;}
   if(reply.event==='progress'){this.onProgress(reply.received,reply.total);return;}
   const item=this.pending.get(reply.id);if(!item)return;item.finish();reply.error?item.reject(new Error(reply.error)):item.resolve(reply.result);
  });
  this.child.stdin.on('error',()=>{});this.child.stderr.on('data',()=>{}); // SDK diagnostics never share the JSON transport.
  const failed=error=>{for(const item of [...this.pending.values()]){item.finish();item.reject(error);}};
  this.exitPromise=new Promise(resolve=>{this.child.on('error',error=>{this.exited=true;failed(error);resolve();});this.child.on('exit',()=>{this.exited=true;failed(new Error("USB engine stopped."));resolve();});});
 }
 request(op,payload={},signal){
  checkAbort(signal);if(this.exited)throw new Error("USB engine stopped.");
  return new Promise((resolve,reject)=>{
   const id=++this.sequence;const abort=()=>{this.child.kill('SIGINT');finish();reject(signal.reason||new Error("USB read cancelled."));};
   const finish=()=>{this.pending.delete(id);signal?.removeEventListener('abort',abort);};
   this.pending.set(id,{resolve,reject,finish});signal?.addEventListener('abort',abort,{once:true});
   this.child.stdin.write(JSON.stringify({id,op,...payload})+'\n',error=>{if(error){finish();reject(error);}});
  });
 }
 async close(verifiedRecovery=false){
  if(this.closing)return this.closing;
  this.closing=(async()=>{let timer;try{
   const stopped=new Promise((_,reject)=>{timer=setTimeout(()=>{this.child.kill('SIGTERM');reject(new Error("USB engine shutdown timed out."));},verifiedRecovery?16000:8000);});
   await Promise.race([(async()=>{
    try{if(!this.exited)await this.request('close',{verifiedRecovery});}
    finally{this.child.stdin.end();await this.exitPromise;}
   })(),stopped]);
  }finally{clearTimeout(timer);}})();return this.closing;
 }
}
export async function listNativeUsbPorts(){const worker=new EspToolWorker();try{return await worker.request('list');}finally{await worker.close();}}
export class EspToolLoader{
 constructor(descriptor,{worker=new EspToolWorker()}={}){
  this.descriptor=descriptor;this.worker=worker;this.directory=mkdtempSync(path.join(os.tmpdir(),'buttonplus-usb-'));this.fileId=0;
  this.transport={signal:null,resetToApplication:verifiedRecovery=>this.close(verifiedRecovery),disconnect:()=>this.close()};
  this.chip={CHIP_NAME:'ESP32-S3',readMac:async()=>{this.meta=await this.call('identity');return this.meta.mac;}};
 }
 call(op,payload={}){return this.worker.request(op,payload,this.transport.signal);}
 async detectChip(){this.meta=await this.call('connect',{port:this.descriptor.path});this.chip.CHIP_NAME=this.meta.chip;}
 async getSecurityInfo(){return this.meta.security;}
 async detectFlashSize(){return this.meta.flashSize;}
 async runStub(){} // Official esptool loads its own bundled RAM stub during connect.
 async changeBaud(){} // The worker sets both the chip and OS port to 460800 in place.
 async readFlash(address,size,onPacket){
  const file=path.join(this.directory,'read-'+this.fileId+++'.bin');this.worker.onProgress=(received,total)=>onPacket?.(null,received,total);
  const result=await this.call('read',{address,size,file});const bytes=readFileSync(file);rmSync(file);
  if(bytes.length!==size||result.size!==size)throw new Error("Full USB read missing.");return new Uint8Array(bytes);
 }
 readFullFlash(size,onPacket){return this.readFlash(0,size,onPacket);}
 async flashMd5sum(address,size){return (await this.call('md5',{address,size})).md5;}
 async eraseFactoryFlash(){await this.call('erase-factory-flash');}
 async eraseFlashRegion(address,size){await this.call('erase-region',{address,size});}
 async writeFlash(options){
  if(options.eraseAll!==false)throw new Error("Full USB erase is not allowed.");
  const files=options.fileArray.map(item=>{const file=path.join(this.directory,'write-'+this.fileId+++'.bin');writeFileSync(file,item.data,{mode:0o600});return {address:item.address,file};});
  // A full image is sent one region at a time. Never reuse the previous backup read callback.
  this.worker.onProgress=(written,total)=>options.reportProgress?.(0,written,total);
  try{await this.call('write',{files,phase:options.phase});}
  finally{this.worker.onProgress=()=>{};}
 }
 async close(verifiedRecovery=false){if(this.closed)return;this.closed=true;try{await this.worker.close(verifiedRecovery);}finally{rmSync(this.directory,{recursive:true,force:true});}}
}
export function createNativeUsbSession({requestPort,bridge,progress,translate,localizeError}){
 return createUsbSession({requestPort,bridge,progress,translate,localizeError,cleanupTimeout:10000,recoveryTimeout:18000,
  setupApplication:async(port,panel,setup,signal)=>{
   const worker=new EspToolWorker();
   try{return await worker.request('setup-application',{port,mac:panel.mac,version:panel.version,setup},signal);}
   finally{await worker.close();}
  },createTransport:descriptor=>({descriptor}),createLoader:placeholder=>{
  const loader=new EspToolLoader(placeholder.descriptor);Object.assign(placeholder,{...loader.transport,signal:placeholder.signal});loader.transport=placeholder;return loader;
 }});
}
