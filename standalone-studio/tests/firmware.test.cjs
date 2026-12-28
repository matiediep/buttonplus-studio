'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {UsbInstaller,loadFiles,layout,md5}=require('../src/usb.cjs');
const {verifyPackage,inspectImage,trustedKeys}=require('../src/firmware-package.cjs');
const {bundledFirmware,latestFirmware}=require('../src/bundled-firmware.cjs');
const {Runtime}=require('../src/runtime.cjs');
const {DesktopFirmware}=require('../src/desktop-firmware.cjs');
const keys=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const identity={mac:'aa:bb:cc:11:22:33',chip:'ESP32-S3',flashSize:'16MB',security:{chipId:9,flags:0,flashCryptCnt:0,parsedFlags:{SECURE_BOOT_EN:false,SECURE_DOWNLOAD_ENABLE:false}}};
function signed(version=1000){
 const image=Buffer.alloc(592);image[0]=0xe9;image[1]=1;image.writeUInt16LE(9,12);image[23]=1;image.writeUInt32LE(512,28);image.writeUInt32LE(0xabcd5432,32);image.write('0.3.'+version,48);image.write('buttonplus-native',80);
 let sum=0xef;for(const byte of image.subarray(32,544))sum^=byte;image[559]=sum;crypto.createHash('sha256').update(image.subarray(0,560)).digest().copy(image,560);
 const manifest=Buffer.alloc(44);manifest.write('BPF1');manifest.writeUInt32LE(image.length,4);manifest.writeUInt32LE(version,8);crypto.createHash('sha256').update(image).digest().copy(manifest,12);
 const signature=crypto.sign('sha256',manifest,keys.privateKey);return Buffer.concat([manifest,Buffer.of(signature.length),signature,image]);
}
const verify=bytes=>verifyPackage(bytes,[keys.publicKey]);
function dir(t){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'studio-firmware-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));return directory;}
function vendor(){const flash=Buffer.alloc(0x1000000,0xff);flash[0]=0xe9;flash[0x10000]=0xe9;loadFiles().find(f=>f.name==='partitions.bin').bytes.subarray(0,192).copy(flash,0x8000);return flash;}
function studio(){const flash=vendor();for(const f of loadFiles())f.bytes.copy(flash,f.address);return flash;}
function prepare(usb,flash,mode,more={}){return usb.prepare({...identity,flash,readMd5:md5(flash),mode,...more});}
function authorize(usb,session,flash){return usb.authorize(session.id,{...identity,currentMd5:md5(flash)});}
test('firmware package rejects untrusted signatures and modified images',()=>{
 const bytes=signed();assert.equal(verify(bytes).version,'0.3.1000');assert.ok(trustedKeys().length>0);assert.throws(()=>verifyPackage(bytes),/signature/);
 const bad=Buffer.from(bytes);bad[bad.length-1]^=1;assert.throws(()=>verify(bad));const wrong=Buffer.from(bytes);wrong.writeUInt32LE(1001,8);assert.throws(()=>verify(wrong),/version/);
 assert.equal(inspectImage(loadFiles().find(f=>f.name==='studio-app1.bin').bytes).version,'0.3.89');
});
test('USB setup defaults follow the verified panel and whether recovery erases settings',t=>{
 const usb=new UsbInstaller(dir(t),{verify});
 const flash=vendor();
 assert.equal(prepare(usb,flash,'install',{deferFirmware:true}).setupDefault,true);
 assert.equal(prepare(usb,studio(),'update',{deferFirmware:true}).setupDefault,false);
 loadFiles().find(file=>file.address===0x210000).bytes.copy(flash,0x210000);
 assert.equal(prepare(usb,flash,'install',{deferFirmware:true}).setupDefault,true);
 const recovery={...identity,mode:'update',force:true,package:signed()};
 assert.equal(usb.prepare(recovery).setupDefault,false);
 assert.equal(usb.prepare({...recovery,resetData:true}).setupDefault,true);

 const saved=prepare(usb,vendor(),'install',{deferFirmware:true});
 const manifestPath=path.join(saved.directory,'manifest.json');
 const previous=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
 fs.writeFileSync(manifestPath,JSON.stringify({...previous,status:'written-and-verified'}));
 assert.equal(prepare(usb,vendor(),'install',{deferFirmware:true}).setupDefault,true);
});
test('USB update keeps bootloader, partition table and app0 outside the write plan',t=>{
 const usb=new UsbInstaller(dir(t),{verify}),flash=studio();assert.equal(layout(flash),'studio');
 const session=prepare(usb,flash,'update',{package:signed()}),plan=authorize(usb,session,flash);assert.deepEqual(plan.files.map(f=>f.address),[0x810000,0xa000]);assert.equal(session.version,'0.3.1000');
 const changed=Buffer.from(flash);changed[0x220000]^=1;const next=prepare(usb,flash,'update',{package:signed()});assert.throws(()=>authorize(usb,next,changed),/Panel flash/);
});
test('normal USB firmware selection reuses the verified backup and requires the current flash to match',t=>{
 const usb=new UsbInstaller(dir(t),{verify}),flash=studio();
 const session=prepare(usb,flash,'update',{deferFirmware:true});
 assert.equal(session.awaitingFirmware,true);
 assert.equal(session.version,undefined);
 assert.deepEqual(fs.readFileSync(path.join(session.directory,'flash-full.bin')),flash);
 assert.throws(()=>authorize(usb,session,flash),/again/);
 assert.throws(()=>usb.selectFirmware(session.id,{package:Buffer.alloc(900)}));
 const bundled=usb.selectFirmware(session.id);
 assert.equal(bundled.version,require('../src/bundled-firmware.cjs').legacyUsbFirmware().version);
 const custom=usb.selectFirmware(session.id,{package:signed()});
 assert.equal(custom.directory,session.directory);
 assert.equal(custom.version,'0.3.1000');
 assert.deepEqual(fs.readdirSync(path.join(usb.directory,'usb-backups')),[path.basename(session.directory)]);
 assert.throws(()=>usb.authorize(custom.id,{...identity,currentMd5:'mismatch'}),/Panel flash changed/);
 assert.equal(authorize(usb,custom,flash).version,'0.3.1000');
 assert.throws(()=>usb.selectFirmware(session.id),/fresh USB backup/);
});
test('USB update from app2 preserves the active image and selector while staging app1',t=>{
 const usb=new UsbInstaller(dir(t),{verify}),flash=studio();
 const initial=authorize(usb,prepare(usb,flash,'update',{package:signed(1001)}),flash);
 for(const file of initial.files)Buffer.from(file.data).copy(flash,file.address);
 const retry=authorize(usb,prepare(usb,flash,'update',{package:signed(1001)}),flash);
 assert.deepEqual(retry.files.map(f=>f.address),[0x210000,0xb000]);
 assert.equal(Buffer.from(retry.files[1].data).readUInt32LE(0),5);
 assert(retry.protectedRegions.some(region=>region.address===0x810000));
});
test('forced Studio recovery works without flash contents and still enforces signed image and chip identity',t=>{
 const usb=new UsbInstaller(dir(t),{verify});
 const input={...identity,mode:'update',force:true,package:signed(1)};
 const session=usb.prepare(input);
 assert.equal(session.forced,true);
 assert.equal(session.backupSha256,undefined);
 assert(!fs.existsSync(path.join(session.directory,'flash-full.bin')));
 assert.throws(()=>usb.authorize(session.id,{...identity,mac:'aa:bb:cc:44:55:66'}),/Different panel/);
 assert.throws(()=>usb.prepare({...input,expectedMac:'aa:bb:cc:44:55:66'}),/not the selected panel/);
 assert.throws(()=>usb.prepare({...input,package:Buffer.alloc(900)}));
 assert.throws(()=>usb.prepare({...input,flashSize:'8MB'}));
 const plan=usb.authorize(session.id,identity);
 assert.deepEqual(plan.files.map(f=>f.address),[0,0x8000,0x210000,0xa000]);
 assert.equal(plan.version,'0.3.1');
 assert.deepEqual(plan.protectedRegions,[]);
});
test('forced USB data reset erases the approved stores before switching boot slots',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const usb=new UsbInstaller(dir(t),{verify});
 const input={...identity,mode:'update',force:true,resetData:true,package:signed()};
 assert.throws(()=>usb.prepare({...input,force:false}),/requires forced USB/);
 const session=usb.prepare(input),plan=usb.authorize(session.id,identity);
 const flash=Buffer.alloc(0x1000000,0x42),operations=[];
 const loader={
  writeFlash:async({phase,fileArray})=>{
   operations.push(phase);
   for(const file of fileArray)Buffer.from(file.data).copy(flash,file.address);
  },
  eraseFlashRegion:async(address,size)=>{operations.push(address);flash.fill(0xff,address,address+size);},
  flashMd5sum:async(address,size)=>md5(flash.subarray(address,address+size)),
  chip:{readMac:async()=>identity.mac}
 };
 const bad={...plan,eraseRegions:plan.eraseRegions.map((region,index)=>index?region:{...region,address:0x10000})};
 await assert.rejects(writeAndVerify(loader,bad),/erase region/);
 assert.deepEqual(operations,[]);
 const result=await writeAndVerify(loader,plan);
 assert.deepEqual(operations,['image','image',0x410000,0x614000,0x620000,0xa10000,'selector']);
 assert.equal(flash[0x10000],0x42);
 assert.equal(flash[0x810000],0x42);
 assert.throws(()=>usb.finish(session.id,{...result,success:true,erased:[]}),/all panel data/);
 usb.finish(session.id,{...result,success:true});
});
test('vendor restore uses the original same-device snapshot even with damaged boot metadata',t=>{
 const usb=new UsbInstaller(dir(t),{verify}),original=vendor(),installed=prepare(usb,original,'install'),migrated=studio();migrated[0]=0;migrated[0x8000]=0;
 const restore=prepare(usb,migrated,'restore'),plan=authorize(usb,restore,migrated);assert.equal(restore.originalBackupDirectory,installed.directory);assert.deepEqual(plan.files.map(f=>f.address),[0,0x8000,0xa000]);assert.equal(plan.files[0].data[0],0xe9);assert.equal(plan.files[2].data[0],1);
 const missing=new UsbInstaller(dir(t)),backupOnly=prepare(missing,studio(),'restore');assert(backupOnly.backupOnly);assert.match(backupOnly.error,/original vendor backup/);assert.throws(()=>authorize(missing,backupOnly,studio()),/already used|again/);
});
test('ordinary vendor USB restore rewrites verified originals after an interrupted flash migration',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const transitionFile=path.join(__dirname,'../vendor/upgrade-firmware/Studio-0.3.240.bpf');
 const transition=verifyPackage(fs.readFileSync(transitionFile));
 assert.equal(transition.version,'0.3.240');
 const original=vendor();
 original[0x410000]=0x23;
 original[0x414000]=0x45;
 original[0xffffff]=0x67;
 const usb=new UsbInstaller(dir(t));
 const backup=prepare(usb,original,'install');
 const source=usb.registerOriginal(backup.directory);
 const scenarios=[
  ['transition copied but table unchanged',flash=>transition.image.copy(flash,0x10000)],
  ['power lost after erasing the vendor app',flash=>flash.fill(0xff,0x10000,0x210000)],
  ['vendor settings differ under the legacy table',flash=>{flash[0x410000]^=1;}],
 ];
 for(const [name,interrupt] of scenarios){
  await t.test(name,async()=>{
   const flash=studio();
   original.copy(flash,0x410000,0x410000,0x614000);
   interrupt(flash);
   assert.equal(layout(flash),'studio');
   const restore=prepare(usb,flash,'restore',{sourceId:source.id});
   assert.equal(restore.originalBackupDirectory,backup.directory);
   const plan=authorize(usb,restore,flash);
   assert.equal(plan.snapshotMd5,md5(original));
   const loader={
    eraseFactoryFlash:async()=>flash.fill(0xff),
    writeFlash:async({fileArray})=>{for(const {address,data} of fileArray)Buffer.from(data).copy(flash,address);},
    flashMd5sum:async(address,size)=>md5(flash.subarray(address,address+size)),
    chip:{readMac:async()=>identity.mac},
   };
   const result=await writeAndVerify(loader,plan);
   assert.throws(()=>usb.finish(restore.id,{...result,success:true,snapshotMd5:md5(Buffer.alloc(1))}),/restored original firmware could not be verified/);
   usb.finish(restore.id,{...result,success:true});
   assert(flash.equals(original));
   assert.equal(layout(flash),'vendor');
  });
 }
});
test('original backup import works on another computer and rejects the wrong MAC or checksum',t=>{
 const first=new UsbInstaller(dir(t)),session=prepare(first,vendor(),'install'),second=new UsbInstaller(dir(t)),source=second.registerOriginal(session.directory);assert.equal(source.mac,identity.mac);assert.equal(prepare(second,studio(),'restore',{sourceId:source.id}).mode,'restore');
 assert.throws(()=>second.prepare({...identity,mac:'aa:bb:cc:44:55:66',mode:'restore',flash:studio(),readMd5:md5(studio()),sourceId:source.id}),/different MAC/);
 const changed=fs.readFileSync(path.join(session.directory,'flash-full.bin'));changed[0x10001]=0;fs.writeFileSync(path.join(session.directory,'flash-full.bin'),changed);assert.throws(()=>second.registerOriginal(session.directory),/changed or is corrupt/);
});
test('a same-panel USB snapshot restores every byte and verifies the whole flash',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const original=studio();
 original[0x410000]=0x23;
 original[0x614000]=0x45;
 original[0xa10000]=0x67;
 original[0xffffff]=0x89;
 const first=new UsbInstaller(dir(t)),saved=prepare(first,original,'update',{deferFirmware:true});
 const snapshotFile=path.join(saved.directory,'flash-full.bin');
 const usb=new UsbInstaller(dir(t)),source=usb.registerSnapshot(saved.directory);
 const picked=usb.registerSnapshot(saved.directory);
 assert.throws(()=>usb.getSnapshotSource(source.id),/again/);
 assert.equal(picked.mac,identity.mac);
 const current=Buffer.alloc(original.length,0x55),before=Buffer.from(current);
 assert.throws(()=>prepare(usb,current,'snapshot',{snapshotId:picked.id,mac:'aa:bb:cc:44:55:66'}),/different MAC/);
 const changed=Buffer.from(original);changed[0xffffff]^=1;
 fs.writeFileSync(snapshotFile,changed);
 assert.throws(()=>prepare(usb,current,'snapshot',{snapshotId:picked.id}),/changed or is corrupt/);
 fs.writeFileSync(snapshotFile,original);
 const prepared=prepare(usb,current,'snapshot',{snapshotId:picked.id});
 assert.equal(prepared.version,'0.3.89');
 assert.deepEqual(fs.readFileSync(path.join(prepared.directory,'flash-full.bin')),before);
 const plan=authorize(usb,prepared,current),operations=[];
 const loader={
  async eraseFactoryFlash(){operations.push('erase');current.fill(0xff);},
  async writeFlash({phase,fileArray}){
   operations.push(phase);
   for(const {address,data} of fileArray)current.set(data,address);
  },
  async flashMd5sum(address,size){return md5(current.subarray(address,address+size));},
  chip:{readMac:async()=>identity.mac}
 };
 const invalidPlan={...plan,files:plan.files.slice(1)};
 await assert.rejects(writeAndVerify(loader,invalidPlan),/backup plan/);
 assert.deepEqual(operations,[]);
 const result=await writeAndVerify(loader,plan);
 assert.deepEqual(current,original);
 assert.equal(operations.at(-1),'selector');
 assert.throws(()=>usb.finish(prepared.id,{...result,success:true,snapshotMd5:'different'}),/verified/);
 usb.finish(prepared.id,{...result,success:true});
 assert.equal(usb.previouslyInstalled(identity.mac),true);
 loader.flashMd5sum=async(address,size)=>size===original.length?'different':md5(current.subarray(address,address+size));
 await assert.rejects(writeAndVerify(loader,plan),/restored panel backup/);
});
test('a full USB snapshot can use the older checksum and MAC sidecars',t=>{
 const flash=vendor(),directory=dir(t),filename=path.join(directory,'flash-full.bin');
 const usb=new UsbInstaller(dir(t));
 fs.writeFileSync(filename,flash);
 assert.throws(()=>usb.registerSnapshot(directory),/folder containing flash-full.bin/);
 fs.writeFileSync(path.join(directory,'mac.txt'),identity.mac+'\n');
 const checksum=crypto.createHash('sha256').update(flash).digest('hex');
 fs.writeFileSync(path.join(directory,'flash-full.bin.sha256'),checksum+'  flash-full.bin\n');
 assert.equal(usb.registerSnapshot(directory).mac,identity.mac);
 assert.throws(()=>usb.registerSnapshot(dir(t)),/folder containing flash-full.bin/);
});
test('simulated USB write verifies bytes and commits start selection last, preserving supplier regions',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');const usb=new UsbInstaller(dir(t),{verify}),flash=studio(),before=Buffer.from(flash),session=prepare(usb,flash,'update',{package:signed()}),plan=authorize(usb,session,flash);let writes=[];
 const loader={writeFlash:async options=>{assert.equal(options.eraseAll,false);writes.push(...options.fileArray.map(f=>f.address));for(const f of options.fileArray)Buffer.from(f.data).copy(flash,f.address);},flashMd5sum:async(address,size)=>md5(flash.subarray(address,address+size)),readFlash:async(address,size)=>new Uint8Array(flash.subarray(address,address+size)),chip:{readMac:async()=>identity.mac}};
 const result=await writeAndVerify(loader,plan);usb.finish(session.id,{success:true,...result});assert.deepEqual(writes,[0x810000,0xa000]);assert.ok(flash.subarray(0x10000,0x210000).equals(before.subarray(0x10000,0x210000)));assert.ok(flash.subarray(0x410000,0x614000).equals(before.subarray(0x410000,0x614000)));
 const badPlan={...plan,files:[{...plan.files[0],address:0x10000},plan.files[1]]};await assert.rejects(writeAndVerify(loader,badPlan),/write region/);
});
test('failed USB readback cannot be marked successful and retains the full snapshot',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs'),usb=new UsbInstaller(dir(t),{verify}),flash=studio(),session=prepare(usb,flash,'update',{package:signed()}),plan=authorize(usb,session,flash);
 const phases=[];
 await assert.rejects(writeAndVerify({writeFlash:async({phase})=>phases.push(phase),flashMd5sum:async()=> 'bad'},plan),/verification failed/);
 assert.deepEqual(phases,['image']);assert.throws(()=>usb.finish(session.id,{success:true,mac:identity.mac,files:[],regions:[]}));usb.finish(session.id,{success:false,error:'simulated transfer failure'});assert.ok(fs.existsSync(path.join(session.directory,'flash-full.bin')));
});
async function networkFixture(t,{wrongMac=false}={}){
 const r=new Runtime(dir(t));r.panels={live:new Map(),native:{}};r.data.hardware.panels['112233']={id:'112233',kind:'studio',address:'192.168.1.50',mac:identity.mac,firmware:'0.3.70'};const events=[];let committed=false,confirmed=false;
 r.panels.native={readDiagnostics:async()=>({mac:wrongMac?'aa:bb:cc:44:55:66':identity.mac,firmware:'0.3.70'}),serial:async(_id,work)=>work(),retryRequest:async(_id,_send,wire,_reply,accept)=>{
  const op=wire[0];events.push(op);const reply=Buffer.alloc(24);wire.subarray(0,5).copy(reply);reply[6]=1;reply[7]=1;reply.writeUInt32LE(70,8);if(op===2){reply.writeUInt32LE(wire.readUInt32LE(5)+wire.length-9,16);reply.writeUInt32LE(wire.readUInt32LE(5),20);}if(op===3)committed=true;if(op===4)confirmed=true;
  if(committed){reply[6]=confirmed?1:3;reply[7]=2;reply.writeUInt32LE(1000,8);reply.writeUInt32LE(99,12);}assert.ok(accept(reply));return reply;
 }};
 r.panels.native.transport={uploadBulk:async (_id,kind,parts,progress)=>{
  assert.equal(kind,'firmware');
  const total=parts.reduce((sum,part)=>sum+part.length,0);
  progress(total,total);
  return {receiveMs:12};
 }};
 r.firmware=new DesktopFirmware(r,{verify});const packet=signed(),id='firmware-test-operation';r.firmware.upload({panelId:'112233',operationId:id,size:packet.length,offset:0,chunk:packet.toString('base64')});return {r,events,id};
}
test('network update verifies MAC, transfers firmware and confirms the running trial version',async t=>{
 const {r,events,id}=await networkFixture(t);assert.equal((await r.firmware.start(id)).status,'running');for(let n=0;n<100&&r.firmware.status(id).status==='running';n++)await new Promise(resolve=>setTimeout(resolve,30));const result=r.firmware.status(id);assert.equal(result.status,'succeeded');assert.equal(result.result.firmware,'0.3.1000');assert.ok(events.includes(4));assert.equal(r.data.hardware.panels['112233'].firmware,'0.3.1000');
});
test('network updater refuses a different MAC before any firmware write request',async t=>{
 const {r,events,id}=await networkFixture(t,{wrongMac:true});await assert.rejects(r.firmware.start(id),/MAC address/);assert.deepEqual(events,[]);assert.equal(r.operationBusy,false);r.usbBusy=true;await assert.rejects(r.firmware.start(id),/panel operation/);
});
test('Desktop releases an abandoned firmware upload and can stage another package',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout']});
 const {r,id}=await networkFixture(t);
 t.mock.timers.tick(60000);
 assert.equal(r.firmware.updater.get(id).file,null);
 assert.equal(r.firmware.status(id).status,'failed');
 const packet=signed(),next='firmware-next-operation';
 r.firmware.upload({panelId:'112233',operationId:next,size:packet.length,offset:0,chunk:packet.toString('base64')});
 r.firmware.cancel(next);
 assert.equal(r.firmware.updater.get(next).file,null);
 assert.equal(r.firmware.status(next).status,'cancelled');
});
test('USB restoration actually writes the saved boot environment while retaining supplier firmware and data',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs'),usb=new UsbInstaller(dir(t)),original=vendor();prepare(usb,original,'install');
 const memory=studio();memory[0]=0;memory[0x8000]=0;const before=Buffer.from(memory),session=prepare(usb,memory,'restore'),plan=authorize(usb,session,memory);
 const loader={writeFlash:async options=>{for(const f of options.fileArray)Buffer.from(f.data).copy(memory,f.address);},flashMd5sum:async(address,size)=>md5(memory.subarray(address,address+size)),readFlash:async(address,size)=>new Uint8Array(memory.subarray(address,address+size)),chip:{readMac:async()=>identity.mac}};
 const result=await writeAndVerify(loader,plan);usb.finish(session.id,{success:true,...result});assert.ok(memory.subarray(0,0x9000).equals(original.subarray(0,0x9000)));assert.ok(memory.subarray(0x10000,0x210000).equals(before.subarray(0x10000,0x210000)));assert.ok(memory.subarray(0x410000,0x614000).equals(before.subarray(0x410000,0x614000)));
});
test('Desktop firmware view offers original vendor restore even without a reachable panel',()=>{
 const vm=require('node:vm');
 const live={firmware:'0.3.241',available:true};
 const context=vm.createContext({
  studioT:text=>text,desktopUsbDialog(){},panelId:'real',
  controllerConnectionButton:action=>'<button data-action="'+action+'"></button>',
  sharedPanelIndex:[],homeAssistantStatus:null,configuration:{},
  state:{panels:[{id:'real',name:'Keuken'}]},esc:text=>text,
  panelPresence:()=>live,configurationPanel:()=>live,
  configurationCard:(_icon,_title,_hint,body)=>body,
  document:{addEventListener(){}},
 });
 for(const script of ['firmware-update-ui.js','desktop-firmware-ui.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../vendor/studio/settings',script),'utf8'),context);
 }
 const view=context.firmwareConfigurationView();
 assert.match(view,/data-action="firmware-update-start"[^>]*>Bijwerken/);
 assert.match(view,/data-panel="real"/);
 assert.doesNotMatch(view,/firmware supplied by the connected Homey/);
 context.configuration.homeyConnection={connected:true};
 assert.match(context.firmwareConfigurationView(),/firmware supplied by the connected Homey/);
 for(const mode of ['restore','vendor','install','snapshot'])
  assert(view.includes(`data-desktop-usb-mode="${mode}"`));
 live.available=false;
 delete live.firmware;
 assert.match(context.firmwareConfigurationView(),/data-desktop-usb-mode="restore"/);
 context.state.panels=[];
 assert.match(context.firmwareConfigurationView(),/data-desktop-usb-mode="restore"/);
 assert.match(context.firmwareConfigurationView(),/Koppel eerst een paneel/);
 context.sharedPanelIndex=[{id:'aabbcc',name:'Shared panel',controller:'home-assistant'}];
 context.homeAssistantStatus={url:'http://homeassistant.local:8123'};
 assert.match(context.firmwareConfigurationView(),/data-action="controller-ha-open"/);
 assert.doesNotMatch(context.firmwareConfigurationView(),/Koppel eerst een paneel|data-action="firmware-update-start"/);
 context.homeAssistantStatus={viaHomey:true};
 assert.match(context.firmwareConfigurationView(),/panels managed by Home Assistant/);
 assert.doesNotMatch(context.firmwareConfigurationView(),/data-action="controller-ha-open"/);
});
test('USB boot metadata is confirmed by actual diagnostic identity and version after reconnect',async t=>{
 const {Panels}=require('../src/panels.cjs'),r=new Runtime(dir(t));r.data.hardware.panels['112233']={kind:'studio',mac:identity.mac,firmware:'0.3.89',pendingUsbVersion:'0.3.1000'};
 const p=new Panels(r);p.live.set('112233',{available:true});p.restoreBindings=async()=>{};p.native.readDiagnostics=async()=>({mac:identity.mac,firmware:'0.3.1000'});await p.verifyUsbBoot('112233');assert.equal(r.data.hardware.panels['112233'].firmware,'0.3.1000');assert.equal(r.data.hardware.panels['112233'].pendingUsbVersion,undefined);
 r.data.hardware.panels['112233'].pendingUsbVersion='0.3.1001';await p.verifyUsbBoot('112233');assert.ok(r.data.hardware.panels['112233'].usbBootWarning.includes('expected 0.3.1001'));
});

test('a verified backup remains exportable without an original vendor backup; writing stays blocked',t=>{
 const usb=new UsbInstaller(dir(t),{verify}),flash=studio(),backup=prepare(usb,flash,'restore');assert.equal(backup.backupOnly,true);
 assert.equal(fs.statSync(path.join(backup.directory,'flash-full.bin')).size,0x1000000);assert.equal(usb.jobs.get(backup.id).manifest.status,'backup-only');assert.throws(()=>authorize(usb,backup,flash),/not approved|already used|again/);
});
test('reinstall after vendor restore recognizes previous Studio and preserves its complete update slot including design bytes',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs'),flash=vendor(),oldImage=verify(signed(116)).image;
 oldImage.copy(flash,0x810000);Buffer.from('saved Studio design and opaque trailing bytes').copy(flash,0xa00000);
 const savedSlot=Buffer.from(flash.subarray(0x810000,0xa10000)),usb=new UsbInstaller(dir(t),{verify});
 async function apply(session){const plan=authorize(usb,session,flash),addresses=[];const loader={writeFlash:async options=>{for(const f of options.fileArray){addresses.push(f.address);Buffer.from(f.data).copy(flash,f.address);}},flashMd5sum:async(a,n)=>md5(flash.subarray(a,a+n)),readFlash:async(a,n)=>new Uint8Array(flash.subarray(a,a+n)),chip:{readMac:async()=>identity.mac}};const result=await writeAndVerify(loader,plan,()=>{});usb.finish(session.id,{success:true,...result});assert(!addresses.includes(0x810000));assert(flash.subarray(0x810000,0xa10000).equals(savedSlot));return plan;}
 const first=prepare(usb,flash,'install',{package:signed(238)});const plan=await apply(first);assert.equal(plan.protectedRegions.find(r=>r.address===0x810000).sha256,crypto.createHash('sha256').update(savedSlot).digest('hex'));assert.equal(usb.jobs.get(first.id).manifest.previousStudioUpdateSlot.version,'0.3.116');
 const restored=prepare(usb,flash,'restore');await apply(restored);assert.equal(layout(flash),'vendor');
 const second=prepare(usb,flash,'install',{package:signed(239)});await apply(second);assert.equal(second.version,'0.3.239');
});
test('reinstall still blocks unknown or corrupt data in the reserved update slot',t=>{
 const usb=new UsbInstaller(dir(t),{verify}),unknown=vendor();unknown[0x810000]=1;assert.throws(()=>prepare(usb,unknown,'install',{package:signed()}),/unrecognized data/);
 const corrupt=vendor();verify(signed(116)).image.copy(corrupt,0x810000);corrupt[0x810000+100]^=1;assert.throws(()=>prepare(usb,corrupt,'install',{package:signed()}),/unrecognized data/);
 const foreign=vendor();loadFiles().find(f=>f.name==='bootloader.bin').bytes.copy(foreign,0x810000);assert.throws(()=>prepare(usb,foreign,'install',{package:signed()}),/unrecognized data/);
});
test('reinstall fails verification if the preserved previous Studio slot changes',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs'),usb=new UsbInstaller(dir(t),{verify}),flash=vendor();verify(signed(116)).image.copy(flash,0x810000);
 const session=prepare(usb,flash,'install',{package:signed(239)}),plan=authorize(usb,session,flash);const loader={writeFlash:async options=>{for(const f of options.fileArray)Buffer.from(f.data).copy(flash,f.address);flash[0xa00000]=1;},flashMd5sum:async(a,n)=>md5(flash.subarray(a,a+n)),readFlash:async(a,n)=>new Uint8Array(flash.subarray(a,a+n)),chip:{readMac:async()=>identity.mac}};
 await assert.rejects(writeAndVerify(loader,plan,()=>{}),/Previous Studio update slot/);assert.notEqual(usb.jobs.get(session.id).manifest.status,'written-and-verified');
});
/** Drive the native install path with a byte-addressable USB panel and the real installer. */
async function installFixture(t,flash=vendor(),setupApplication){
 const {createUsbSession}=await import('../src/usb-session.mjs');
 const root=dir(t),usb=new UsbInstaller(root),reads=[],progress=[];
 const loader={
  chip:{CHIP_NAME:identity.chip,readMac:async()=>identity.mac},
  getSecurityInfo:async()=>identity.security,detectFlashSize:async()=>identity.flashSize,
  detectChip:async()=>{},runStub:async()=>{},changeBaud:async()=>{},
  readFlash:async(address,size)=>{reads.push(size);return flash.subarray(address,address+size);},
  readFullFlash:async size=>{reads.push(size);return flash;},
  flashMd5sum:async(address,size)=>md5(flash.subarray(address,address+size)),
  eraseFactoryFlash:async()=>flash.fill(0xff),
  writeFlash:async({fileArray})=>{for(const f of fileArray)Buffer.from(f.data).copy(flash,f.address);},
 };
 const bridge={usbBusy:async()=>{},usbPrepare:p=>usb.prepare(p),
  usbSelectFirmware:(id,selection)=>usb.selectFirmware(id,selection),
  usbAuthorize:(id,info)=>usb.authorize(id,info),usbFinish:(id,result)=>usb.finish(id,result)};
 const session=createUsbSession({bridge,setupApplication,requestPort:async()=>({}),createLoader:()=>loader,
  createTransport:()=>({resetToApplication:async()=>{},disconnect:async()=>{}}),progress:text=>progress.push(text)});
 const connect=()=>session.connect({mode:'install',deferFirmware:true});
 return {root,usb,session,connect,reads,progress,flash,loader,bridge};
}

test('first vendor installation reads only four sectors, writes both slots and retains no flash backup',async t=>{
 const f=await installFixture(t);
 const prepared=await f.connect();
 assert.equal(prepared.firstStudioInstall,true);
 assert.equal(prepared.setupDefault,true);
 assert.equal(prepared.backupSha256,undefined);
 assert.deepEqual(f.reads,[4096,4096,4096,4096]);
 assert.match(f.progress.at(-1),/without a backup/);
 const originalAuthorize=f.bridge.usbAuthorize;
 f.bridge.usbAuthorize=()=>({canceled:true});
 assert.equal((await f.session.install({})).canceled,true);
 assert.equal(layout(f.flash),'vendor');
 f.bridge.usbAuthorize=originalAuthorize;
 assert.equal((await f.session.install({})).success,true);
 assert.equal(layout(f.flash),'studio-expanded');
 assert.ok(f.usb.previouslyInstalled(identity.mac));
 assert.deepEqual(fs.readdirSync(f.root,{recursive:true}).filter(name=>name.endsWith('.bin')),[]);
 assert.equal(fs.existsSync(path.join(f.root,'usb-backups')),false);
 for(const address of [0x10000,0x310000]){
  const image=bundledFirmware().image;
  assert.ok(f.flash.subarray(address,address+image.length).equals(image));
 }
 vendor().copy(f.flash);
 assert.ok((await f.connect()).backupSha256);
 await f.session.disconnect();
});

test('a signed legacy first installation erases supplier regions without a full backup',async t=>{
 const f=await installFixture(t);
 f.flash[0x410000]=1;
 f.flash[0x414000]=2;
 f.usb.verify=verify;
 await f.connect();
 const authorize=f.bridge.usbAuthorize;
 let plan;
 f.bridge.usbAuthorize=(...args)=>{plan=authorize(...args);return plan;};
 assert.equal((await f.session.install({package:signed(238)})).success,true);
 assert.deepEqual(f.reads,[4096,4096,4096,4096]);
 assert.deepEqual(plan.protectedRegions,[]);
 assert.equal(f.flash[0x210000],0xe9);
 assert.ok(f.flash.subarray(0x10000,0x210000).every(byte=>byte===0xff));
 assert.ok(f.flash.subarray(0x410000).every(byte=>byte===0xff));
 assert.equal(fs.existsSync(path.join(f.root,'usb-backups')),false);
});

test('Add panel on an existing Studio installation backs up, clears, pairs and places for each target',async t=>{
 const flash=studio();
 for(const target of ['homey','home-assistant','hue','desktop']){
  flash[0xb08000]=42;
  const setup={target,pair:true,wifi:{ssid:'network',password:crypto.randomBytes(8).toString('hex')}};
  const f=await installFixture(t,flash,async(_port,panel,request)=>{
   assert.deepEqual(request,setup);
   assert.equal(panel.mode,'install');
   assert.equal(flash[0xb08000],0xff);
   return {wifiConnected:true,address:'192.168.10.8',code:'ABCD1',unpaired:true};
  });
  const prepared=await f.connect();
  assert.equal(prepared.firstStudioInstall,false);
  assert.equal(prepared.setupDefault,true);
  assert.equal(prepared.reinstall,true);
  assert.equal(prepared.mode,'install');
  assert.ok(fs.readFileSync(path.join(prepared.directory,'flash-full.bin')).equals(flash));
  f.bridge.usbPair=async(details,controller,newPanel)=>{
   assert.equal(controller,target);
   assert.equal(newPanel,true);
   assert.equal(details.mac,identity.mac);
   return {panelId:'112233',starterPlaced:true};
  };
  if(target==='homey'){
   f.usb.verify=verify;
   assert.match((await f.session.install({setup,package:signed(213)})).selectionError,/0.3.214/);
   assert.equal(flash[0xb08000],42);
  }
  const result=await f.session.install({setup});
  assert.equal(result.pairing?.starterPlaced,true,result.status);
  assert.equal(result.pairing.panelId,'112233');
  assert.equal(layout(flash),'studio-expanded');
 }
});

test('first-install inspection refuses a bad read and blocks a change anywhere in flash',async t=>{
 const f=await installFixture(t);
 const checksum=f.loader.flashMd5sum;
 f.loader.flashMd5sum=async()=> '0'.repeat(32);
 await assert.rejects(f.connect(),/Read checksum/);
 f.loader.flashMd5sum=checksum;
 await f.connect();
 f.flash[0x710000]=0;
 await assert.rejects(f.session.install({}),/Panel flash changed/);
 assert.equal(layout(f.flash),'vendor');
});

test('Studio, restored vendor layouts and unknown slots retain a verified full backup',async t=>{
 for(const kind of ['studio','previous','unknown','table']){
  const flash=kind==='studio'?studio():vendor();
  if(kind==='previous')loadFiles().find(file=>file.address===0x210000).bytes.copy(flash,0x210000);
  if(kind==='unknown')flash[0x810000]=1;
  if(kind==='table')flash[0x8000]=0;
  const f=await installFixture(t,flash);
  const prepared=await f.connect();
  assert.equal(f.reads.at(-1),flash.length);
  assert.ok(fs.readFileSync(path.join(prepared.directory,'flash-full.bin')).equals(flash));
  if(kind==='studio')assert.equal(prepared.reinstall,true);
  if(kind==='unknown')assert.match((await f.session.install({})).selectionError,/unrecognized/);
  await f.session.disconnect();
 }
});

test('USB install writes both expanded slots and its saved vendor backup restores the complete flash',async t=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const original=vendor(),flash=Buffer.from(original),usb=new UsbInstaller(dir(t)),bundled=bundledFirmware();
 const loader={
  eraseFactoryFlash:async()=>flash.fill(0xff),
  writeFlash:async({fileArray})=>{for(const f of fileArray)Buffer.from(f.data).copy(flash,f.address);},
  flashMd5sum:async(address,size)=>md5(flash.subarray(address,address+size)),
  chip:{readMac:async()=>identity.mac},
 };
 const install=prepare(usb,flash,'install');
 assert.equal(install.version,bundled.version);
 assert.equal(install.layout,'studio-expanded');
 const plan=authorize(usb,install,flash);
 usb.finish(install.id,{success:true,...await writeAndVerify(loader,plan)});
 assert.equal(layout(flash),'studio-expanded');
 for(const address of [0x10000,0x310000])
  assert(flash.subarray(address,address+bundled.image.length).equals(bundled.image));
 const restore=prepare(usb,flash,'restore');
 usb.finish(restore.id,{success:true,...await writeAndVerify(loader,authorize(usb,restore,flash))});
 assert(flash.equals(original));
});
test('Desktop firmware source works locally even while connected to Homey',async t=>{
 const runtime=new Runtime(dir(t)),bundled=bundledFirmware();
 runtime.data.homeyConnection={};
 runtime.homey.dispatch=()=>assert.fail('A Desktop firmware source was forwarded to Homey');
 assert.deepEqual(await runtime.dispatch('GET','/desktop/firmware/bundled'),{version:bundled.version});
 assert(Buffer.from(await runtime.dispatch('GET','/desktop/firmware/bundled/file')).equals(bundled.file));
});
// Exercise the Desktop routes that display and install the same signed bundle.
test('Desktop network updates plan and stage the displayed bundled firmware', async t => {
 const runtime = new Runtime(dir(t));
 const panelId = '112233';
 const {version} = await runtime.dispatch('GET', '/desktop/firmware/bundled');
 const build = bundledFirmware().build;
 const hardware = runtime.data.hardware.panels[panelId] = {
  kind:'studio', mac:identity.mac, firmware:`0.3.${build - 1}`,
 };
 const info = {mac:hardware.mac, firmware:hardware.firmware, appBytes:0x300000};
 runtime.panels = {native:{readDiagnostics:async () => ({...info})}};
 const request = action => runtime.dispatch('POST', '/studio/firmware/releases', {action, panelId});
 const updater = runtime.firmware.updater;
 t.mock.method(updater, 'start', operationId => {
  const job = updater.get(operationId);
  assert.deepEqual(job.file, bundledFirmware().file);
  updater.clearUpload(job);
  job.status = 'running';
 });

 const plan = await request('upgrade-plan');
 assert.equal(plan.version, version);
 assert.equal(plan.available, true);
 assert.equal(plan.migration, false);
 assert.equal((await request('upgrade-start')).started, true);

 updater.job = null;
 info.appBytes = 0x200000;
 info.firmware = '0.3.279';
 const migration = await request('upgrade-plan');
 assert.equal(migration.version, version);
 assert.equal(migration.migration, true);
 assert.equal((await request('upgrade-start')).started, true);

 updater.job = null;
 info.appBytes = 0x300000;
 for (const installed of [build, build + 1]) {
  info.firmware = `0.3.${installed}`;
  assert.equal((await request('upgrade-plan')).available, false);
  await assert.rejects(request('upgrade-start'), /al geïnstalleerd/);
  assert.equal(updater.job, null);
 }
 assert.equal(updater.start.mock.callCount(), 2);
});
test('the ordinary firmware button starts exactly once and only requests a missing backup',async()=>{
 const vm=require('node:vm');
 for(const requiresBackup of [false,true]){
  const actions=[];
  const button={},progress={},input={},backup={hidden:true,querySelector:()=>input};
  const context=vm.createContext({
   document:{addEventListener(){}},studioT:key=>key,refreshPanelMetadata:async()=>{},toast(){},
   api:async(_method,_route,body)=>{
    actions.push(body.action);
    if(body.action==='upgrade-plan')return {available:true,requiresBackup};
    return {started:true,status:'succeeded',result:{firmware:'0.3.241'}};
   },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/firmware-update-ui.js'),'utf8'),context);
  await context.runFirmwareUpgradeControls({dataset:{panel:'real'},querySelector:selector=>({
   '[data-action=firmware-update-start]':button,'[data-firmware-upgrade-progress]':progress,'[data-firmware-upgrade-backup]':backup,
  })[selector]});
  assert.equal(backup.hidden,!requiresBackup);
  assert.deepEqual(actions, requiresBackup?['upgrade-plan']:['upgrade-plan','upgrade-start']);
 }
});
// The shared editor uses the owner’s plan even when a different bundle ships with Desktop.
test('the firmware screen identifies an older controller bundle without starting an update', async () => {
 const vm = require('node:vm');
 for (const settings of ['../vendor/studio/settings', '../../homey-app/settings']) {
  const button = {}, progress = {}, input = {}, backup = {querySelector:() => input};
  const controls = {
   '[data-action=firmware-update-start]':button,
   '[data-firmware-upgrade-progress]':progress,
   '[data-firmware-upgrade-backup]':backup,
  };
  const labels = require(path.join(__dirname, settings, 'studio-language'));
  for (const installed of [306, 307]) {
   const context = vm.createContext({
    document:{addEventListener() {}},
    studioT:(key, tokens) => labels.text(key, 'en', tokens),
    api:async (_method, _route, {action}) => {
     assert.equal(action, 'upgrade-plan');
     return {available:false, installed, version:'0.3.306'};
    },
   });
   vm.runInContext(fs.readFileSync(path.join(__dirname, settings, 'firmware-update-ui.js'), 'utf8'), context);
   await context.runFirmwareUpgradeControls({dataset:{panel:'real'}, querySelector:selector => controls[selector]});
   assert.equal(progress.textContent, installed === 306
    ? 'This panel already has the bundled firmware.'
    : 'The active panel firmware is newer than the bundled package (0.3.306).');
   assert.equal(button.disabled, false);
  }
 }
});
test('release selection checks version and integrity of the newest package',t=>{
 const directory=dir(t),{version,file}=bundledFirmware();
 fs.writeFileSync(path.join(directory,`Studio-${version}-release.bpf`),file);
 fs.writeFileSync(path.join(directory,'Studio-0.3.9.bpf'),Buffer.of(0));
 assert.equal(latestFirmware(directory).version,version);
 fs.writeFileSync(path.join(directory,'Studio-0.3.999999.bpf'),file);
 assert.throws(()=>latestFirmware(directory),/version does not match/);
 fs.writeFileSync(path.join(directory,'Studio-0.3.999999.bpf'),Buffer.of(0));
 assert.throws(()=>latestFirmware(directory));
});

test('USB restores name the operation during each block, boot check and final verification in all five translations',async()=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const {SNAPSHOT_REGIONS}=require('../src/usb.cjs');
 const language=require('../vendor/studio/settings/studio-language.js');
 const {DesktopMessages}=require('../vendor/studio/settings/desktop-locales.js');
 language.addMessages(DesktopMessages);
 const hash='a'.repeat(32);
 const files=SNAPSHOT_REGIONS.map(([address,size])=>({address,data:Buffer.alloc(size),md5:hash}));
 const loader={async eraseFactoryFlash(){},async writeFlash({reportProgress}){reportProgress(0,1,2);},
  async flashMd5sum(){return hash;},chip:{readMac:()=>identity.mac}};
 const expected={

  restore:['Originele firmware herstellen','Originele firmware controleren','Herstelde originele firmware controleren…','The restored original firmware could not be verified.'],
  snapshot:['Paneelback-up terugzetten','Paneelback-up controleren','De volledige paneelback-up controleren…','The restored panel backup could not be verified.']
 };
 for(const [mode,[write,check,complete,failed]] of Object.entries(expected)){
  const plan={mode,snapshotMd5:hash,files,protectedRegions:[]};
  const messages=[];
  await writeAndVerify(loader,plan,message=>messages.push(message),(source,tokens)=>{
   for(const lang of ['nl','en','fr','de','es']){
    const value=language.text(source,lang,tokens);
    assert.doesNotMatch(value,/⟦|Button\+ Button\+/);
    if(lang!=='en')assert.notEqual(value,source,lang+' '+source);
    if(tokens)assert.ok(value.endsWith(tokens[0]+'/5'));
   }
   return language.text(source,'nl',tokens);
  });
  assert.deepEqual(messages.slice(1,-4),Array.from({length:5},(_,i)=>[
   write+' · '+(i+1)+'/5',write+' · '+(i+1)+'/5 · 50%',check+' · '+(i+1)+'/5'
  ]).flat());
  assert.deepEqual(messages.slice(-2),['Opstartinstellingen controleren…',complete]);
  if(mode!=='snapshot')assert.doesNotMatch(messages.join(' '),/back-up/i);
  const mismatch={...loader,async flashMd5sum(address,size){return size===0x1000000?'wrong':hash;}};
  await assert.rejects(writeAndVerify(mismatch,plan),{message:failed});
  await assert.rejects(writeAndVerify({...loader,flashMd5sum:async()=>''},plan),{message:failed+' Reconnect via USB to inspect the panel.'});
  for(const lang of ['nl','fr','de','es'])assert.notEqual(language.message(failed,lang),failed);
 }
});

test('one USB upload advances across retries, region checks and the boot selector before final verification',async()=>{
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const {SNAPSHOT_REGIONS}=require('../src/usb.cjs');
 const language=require('../vendor/studio/settings/studio-language.js');
 language.addMessages(require('../vendor/studio/settings/desktop-locales.js').DesktopMessages);
 const {install}=require('../src/usb-image-messages.cjs');
 for(const key of [install.prepare,install.write,install.complete,install.restart,install.wifi,install.detect,...Object.values(install.targets)]){
  for(const lang of ['nl','fr','de','es']){
   const value=language.text(key,lang,{0:42});
   assert.doesNotMatch(value,/⟦|^Step /);
  }
 }
 const hash='a'.repeat(32),messages=[],checks=[];
 const files=SNAPSHOT_REGIONS.map(([address,size])=>({address,data:Buffer.alloc(size),md5:hash}));
 const plan={mode:'install',snapshotMd5:hash,files,protectedRegions:[]};
 const loader={async eraseFactoryFlash(){},async writeFlash({reportProgress}){
  for(const n of [0,20,20,10,50,100])reportProgress(0,n,100);
 },async flashMd5sum(address,size){checks.push([address,size]);return hash;},chip:{readMac:()=>identity.mac}};
 await writeAndVerify(loader,plan,message=>messages.push(message),(source,tokens)=>language.text(source,'nl',tokens));
 assert.deepEqual(checks,[...SNAPSHOT_REGIONS,[0,0x1000000]]);
 assert.equal(messages.shift(),'Stap 1 van 5 — Paneelgeheugen voorbereiden');
 assert.equal(messages.pop(),'Stap 3 van 5 — Firmware controleren');
 const values=messages.map(message=>Number(/^Stap 2 van 5 — Button\+ Studio-firmware uploaden · (\d+)%$/.exec(message)[1]));
 assert.equal(values[0],0);
 assert.equal(values.at(-1),100);
 assert.ok(values.length>6&&values.every((n,i)=>!i||n>values[i-1]));
 await assert.rejects(writeAndVerify({...loader,flashMd5sum:async()=>''},plan),/installation could not be verified/);
 await assert.rejects(writeAndVerify({...loader,flashMd5sum:async(a,s)=>s===0x1000000?'':hash},plan),/installation could not be verified/);
});
