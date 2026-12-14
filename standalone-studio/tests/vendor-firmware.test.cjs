'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const {VendorFirmware,latest,validate,unzip,crc32}=require('../src/vendor-firmware.cjs');
const {UsbInstaller,loadFiles,md5}=require('../src/usb.cjs');
function archive(files){let offset=0;const local=[],central=[];for(const [name,data]of Object.entries(files)){const nameBytes=Buffer.from(name),packed=zlib.deflateRawSync(data),header=Buffer.alloc(30),entry=Buffer.alloc(46);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(8,8);header.writeUInt32LE(crc32(data),14);header.writeUInt32LE(packed.length,18);header.writeUInt32LE(data.length,22);header.writeUInt16LE(nameBytes.length,26);entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(8,10);entry.writeUInt32LE(crc32(data),16);entry.writeUInt32LE(packed.length,20);entry.writeUInt32LE(data.length,24);entry.writeUInt16LE(nameBytes.length,28);entry.writeUInt32LE(offset,42);local.push(header,nameBytes,packed);central.push(entry,nameBytes);offset+=30+nameBytes.length+packed.length;}const c=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(c.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,c,end]);}
function fixture(){const image=Buffer.alloc(592);image[0]=0xe9;image[1]=1;image.writeUInt16LE(9,12);image[23]=1;image.writeUInt32LE(512,28);image.writeUInt32LE(0xabcd5432,32);image.write('official-test-build',48);image.write('button30',80);let sum=0xef;for(const b of image.subarray(32,544))sum^=b;image[559]=sum;crypto.createHash('sha256').update(image.subarray(0,560)).digest().copy(image,560);const table=Buffer.alloc(3072,255);loadFiles().find(f=>f.name==='partitions.bin').bytes.subarray(0,192).copy(table);return {'button30.bin':image,'bootloader.bin':loadFiles().find(f=>f.name==='bootloader.bin').bytes,'partition-table.bin':table,'ota_data_initial.bin':Buffer.alloc(8192,255)};}
const stable={Id:48,Version:'3.1.8-V2',Stable:true,PSRAM:true,FirmwareType:0};
test('automatic selection chooses the latest stable production Button+ V2 release across version series',()=>{
 const rows=[{...stable,Id:90,Version:'4.0.0-V1'},{...stable,Id:89,Version:'3.2.0-V2'},
  {...stable,Id:88,Version:'3.2.99-V2',Stable:false},{...stable,Id:87,Version:'3.2.98-V2',PSRAM:false},
  {...stable,Id:86,Version:'3.2.97-V2',FirmwareType:1},{...stable,Version:'3.1.9-V2'},
  {...stable,Id:49,Version:'3.1.10-V2',Url:'https://untrusted.invalid'}];
 assert.equal(latest(rows).version,'3.2.0-V2');
 assert.equal(latest(rows.filter(row=>row.Id!==89)).url,'https://backend.button.plus/firmware/download/49');
 assert.throws(()=>latest([rows[0]]),/No stable/);
});
test('official ZIP preserves the bootloader, application, partition table and initial OTA data',()=>{
 const files=fixture(),zip=archive(files),release=validate(latest([stable]),zip);
 assert.deepEqual(release.image,files['button30.bin']);
 assert.deepEqual(release.bootloader,files['bootloader.bin']);
 assert.deepEqual(release.partitions,files['partition-table.bin']);
 assert.deepEqual(release.selector,files['ota_data_initial.bin']);
 assert.equal(release.zipSha256,crypto.createHash('sha256').update(zip).digest('hex'));
});
test('corrupt archives, traversal, foreign images and partition changes are rejected',()=>{const f=fixture(),r=latest([stable]);assert.throws(()=>unzip(archive({...f,'../evil.bin':Buffer.of(1)})),/Unexpected/);const zip=archive(f);zip[35]^=1;assert.throws(()=>validate(r,zip));const changed=fixture();changed['partition-table.bin'].writeUInt32LE(0x420000,4*32+4);assert.throws(()=>validate(r,archive(changed)),/layout/);const wrong=fixture();wrong['button30.bin'][100]^=1;assert.throws(()=>validate(r,archive(wrong)),/checksum/);assert.throws(()=>validate({...r,version:'3.2.0-V1'},archive(f)),/V2/);assert.throws(()=>validate(r,archive({...f,'ota_data_initial.bin':Buffer.alloc(8192)})),/package/);});
test('catalogue and official download are fetched through fixed backend URLs and held outside renderer control',async()=>{const urls=[],f=fixture(),service=new VendorFirmware({fetchBytes:async url=>{urls.push(url);return url.endsWith('/list')?Buffer.from(JSON.stringify([stable])):archive(f);}});const release=await service.download();assert.equal(release.version,'3.1.8-V2');assert.deepEqual(urls,['https://backend.button.plus/firmware/list','https://backend.button.plus/firmware/download/48']);assert(service.get(release.id).image.equals(f['button30.bin']));assert.throws(()=>service.get('untrusted'),/again/);assert(!('image'in release));});
test('factory recovery backs up the old flash, erases it and verifies a complete official layout',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'studio-vendor-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=validate(latest([stable]),archive(fixture()));
 const usb=new UsbInstaller(directory,{vendorRelease:id=>{assert.equal(id,'trusted-id');return release;}});
 const flash=Buffer.alloc(0x1000000,0x55),oldMd5=md5(flash);
 const identity={mac:'aa:bb:cc:11:22:33',chip:'ESP32-S3',flashSize:'16MB',
  security:{chipId:9,flags:0,flashCryptCnt:0,parsedFlags:{SECURE_BOOT_EN:false,SECURE_DOWNLOAD_ENABLE:false}}};
 const backups=path.join(directory,'usb-backups'),previous=path.join(backups,'aabbcc112233-previous');
 fs.mkdirSync(previous,{recursive:true});
 fs.writeFileSync(path.join(previous,'manifest.json'),JSON.stringify({
  mac:identity.mac,mode:'install',status:'written-and-verified',finishedAt:'2026-01-01T00:00:00Z'
 }));
 assert.equal(usb.previouslyInstalled(identity.mac),true);
 const prepared=usb.prepare({...identity,mode:'vendor',vendorReleaseId:'trusted-id',flash,readMd5:oldMd5});
 assert.equal(prepared.version,'3.1.8-V2');
 assert.throws(()=>usb.authorize(prepared.id,{...identity,currentMd5:'bad'}),/changed/);
 const plan=usb.authorize(prepared.id,{...identity,currentMd5:oldMd5});
 assert.deepEqual(plan.files.map(file=>file.address),[0,0x8000,0x10000,0xa000]);
 assert.deepEqual(plan.protectedRegions,[]);
 const {writeAndVerify}=await import('../src/usb-transfer.mjs');
 const calls=[];
 const loader={
  async eraseFactoryFlash(){calls.push('erase');flash.fill(0xff);},
  async writeFlash({phase,fileArray}){
   calls.push(phase);
   for(const {address,data} of fileArray)flash.set(data,address);
  },
  async flashMd5sum(address,size){return md5(flash.subarray(address,address+size));},
  chip:{readMac:async()=>identity.mac}
 };
 const result=await writeAndVerify(loader,plan);
 assert.deepEqual(calls,['erase','vendor-image','vendor-image','selector']);
 assert.equal(md5(fs.readFileSync(path.join(prepared.directory,'flash-full.bin'))),oldMd5);
 assert.deepEqual(flash.subarray(0x10000,0x10000+release.image.length),release.image);
 assert.equal(flash[0x410000],0xff);
 assert.equal(flash[0x810000],0xff);
 assert.equal(flash.at(-1),0xff);
 assert.throws(()=>usb.finish(prepared.id,{success:true,...result,factoryMd5:'bad'}),/factory flash/);
 usb.finish(prepared.id,{success:true,...result});
 assert.equal(usb.prepare({...identity,mode:'install',deferFirmware:true,flash,readMd5:md5(flash)}).setupDefault,true);
 const flashMd5sum=loader.flashMd5sum;
 loader.flashMd5sum=(address,size)=>size===flash.length?'bad':flashMd5sum(address,size);
 await assert.rejects(writeAndVerify(loader,plan),/factory flash/);
});
module.exports={archive,fixture};
test('factory restore downloads automatically and uses the existing USB operation and confirmation',async()=>{
 const vm=require('node:vm'),statusClasses=new Set(),handlers=[],calls=[];
 const label={textContent:'',classList:{add:name=>statusClasses.add(name),remove:name=>statusClasses.delete(name)}};
 let shown;
 const context=vm.createContext({
  studioT:(text,tokens)=>require('../vendor/studio/settings/studio-language').text(text,'en',tokens),
  studioError:text=>text,desktopUsbDialog:(...args)=>calls.push(args),toast(){},
  modal:(title,subtitle,body,foot)=>{shown={title,subtitle,body,foot};},
  document:{addEventListener:(_name,fn)=>handlers.push(fn)},$:()=>label,
  StudioUsb:{isBusy:()=>false,connect:async options=>calls.push(options.vendorReleaseId??options.snapshotId),
   install:async()=>{calls.push('install');return {success:true,status:'Verified'};}},
  window:{desktopStudio:{usbVendorDownload:async()=>{calls.push('download');return {id:'trusted'};}}},
  refreshPanelMetadata:async()=>calls.push('refresh')
 });
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/desktop-usb-recovery-ui.js'),'utf8'),context);
 context.desktopUsbDialog(null,'install');
 assert.deepEqual(calls.pop(),[null,'install']);
 context.desktopUsbDialog(null,'vendor');
 assert.equal(shown.title,'Return to vendor firmware');
 assert.match(shown.body,/All settings and designs on the panel are erased/);
 assert.doesNotMatch(shown.body,/checkbox/);
 assert.match(shown.foot,/Continue/);
 const button={isConnected:true,disabled:false,closest:()=>({open:true}),dataset:{firmwareRecoveryMode:'vendor'}};
 const click=()=>handlers[0]({target:{closest:()=>button},stopImmediatePropagation(){}});
 await click();
 assert.deepEqual(calls,['download','trusted','install','refresh']);
 assert.equal(label.textContent,'Verified');
 assert.equal(button.hidden,true);
 button.disabled=false;button.hidden=false;
 context.window.desktopStudio.usbVendorDownload=async()=>{throw Error('Offline');};
 await click();
 assert.equal(label.textContent,'Offline');
 assert.ok(statusClasses.has('desktop-usb-error'));
 assert.equal(button.disabled,false);
 calls.length=0;
 context.desktopUsbDialog(null,'snapshot');
 assert.equal(shown.title,'Restore USB panel backup');
 assert.match(shown.body,/firmware and configuration together/);
 assert.match(shown.foot,/Choose USB panel backup folder/);
 button.dataset.firmwareRecoveryMode='snapshot';
 context.window.desktopStudio.usbPickSnapshot=async()=>({canceled:true});
 await click();
 assert.deepEqual(calls,[]);
 assert.ok(!statusClasses.has('desktop-usb-error'));
 assert.equal(button.disabled,false);
 context.window.desktopStudio.usbPickSnapshot=async()=>{calls.push('pick');return {id:'backup'};};
 await click();
 assert.deepEqual(calls,['pick','backup','install','refresh']);
});
