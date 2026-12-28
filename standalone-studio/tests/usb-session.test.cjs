'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
/** Simulate a USB read and capture the messages displayed in the wizard. */
async function fixture(options={}){
 const {createUsbSession}=await import('../src/usb-session.mjs');let calls=[],updates=[],reads=0,start;const started=new Promise(resolve=>start=resolve);
 const transport={setDTR:async value=>calls.push(['dtr',value]),setRTS:async value=>calls.push(['rts',value]),disconnect:async()=>{calls.push(['disconnect']);if(options.stuckCleanup)return new Promise(()=>{});if(options.delayCleanup){await new Promise(r=>setTimeout(r,3));calls.push(['closed']);}}};
 const loader={chip:{CHIP_NAME:'ESP32-S3',readMac:async()=> 'b8:1f:3f:a6:3f:e4'},getSecurityInfo:async()=>({chipId:9,flashCryptCnt:0,parsedFlags:{}}),detectFlashSize:async()=> '16MB',detectChip:async()=>{},runStub:async()=>{},changeBaud:async()=>{},readFlash:async(_address,size,onPacket)=>{reads++;start();if(options.stall)return new Promise(()=>{});if(options.fail&&reads===1)throw new Error('read failed');if(options.reportPackets)for(let n=4096;n<=size;n+=4096)onPacket?.(null,n);return new Uint8Array(size);},flashMd5sum:async()=>{if(options.checksumDelay)await new Promise(r=>setTimeout(r,options.checksumDelay));return 'md5';}};
 const session=createUsbSession({progress:message=>updates.push(message),requestPort:async()=>{calls.push(['request']);return {};},createTransport:()=>transport,createLoader:()=>loader,bridge:{usbBusy:async value=>calls.push(['busy',value]),usbPrepare:async()=>({id:'session',mode:'restore',mac:'b8:1f:3f:a6:3f:e4',...options.prepared})},stepTimeout:options.timeout||500,cleanupTimeout:10});
 return {session,started,calls,updates,get reads(){return reads;}};
}
test('USB status keeps the backup location private for installation and recovery',async()=>{
 const directory='/Users/test/usb-backups/private';
 for(const prepared of [{awaitingFirmware:true},{},{backupOnly:true,error:'Select the original backup.'}]){
  const f=await fixture({prepared:{...prepared,directory}});
  assert.equal((await f.session.connect()).directory,directory);
  assert.ok(f.updates.every(message=>!message.includes(directory)));
  if(prepared.backupOnly)assert.equal(f.updates.at(-1),prepared.error);
  await f.session.disconnect();
 }
});

test('a stalled backup can be cancelled, resets the panel and releases both busy flags',async()=>{
 const f=await fixture({stall:true}),pending=f.session.connect();const error=assert.rejects(pending,/cancelled/);await f.started;assert.equal(f.session.canCancel(),true);await f.session.cancel();await error;
 assert.equal(f.session.isBusy(),false);assert.deepEqual(f.calls.filter(c=>c[0]==='busy'),[['busy',true],['busy',false]]);assert(f.calls.some(c=>c[0]==='rts'&&c[1]===true));assert(f.calls.some(c=>c[0]==='disconnect'));
});
test('a stalled backup times out even if cleanup also hangs; the user can start again',async()=>{
 const f=await fixture({stall:true,stuckCleanup:true,timeout:20});await assert.rejects(f.session.connect(),/timed out|stopped responding/);assert.equal(f.session.isBusy(),false);await assert.rejects(f.session.connect(),/timed out|stopped responding/);assert.equal(f.session.isBusy(),false);
});
test('a failed read releases the dialog lock and a subsequent backup succeeds',async()=>{
 const f=await fixture({fail:true});await assert.rejects(f.session.connect(),/read failed/);const result=await f.session.connect();assert.equal(result.mode,'restore');assert.equal(f.session.isBusy(),false);await f.session.disconnect();
});
test('forced recovery can prepare without reading the existing flash',async()=>{
 const f=await fixture({fail:true});
 await assert.rejects(f.session.connect({mode:'update'}),/read failed/);
 await f.session.connect({mode:'update',force:true});
 assert.equal(f.reads,1);
 assert.match(f.updates.at(-1),/without a new backup/);
 await f.session.disconnect();
});
test('writing cannot be cancelled and does not release the guard until authorization returns',async()=>{
 const {createUsbSession}=await import('../src/usb-session.mjs');let release;
 const transport={setDTR:async()=>{},setRTS:async()=>{},disconnect:async()=>{}};
 const loader={chip:{CHIP_NAME:'ESP32-S3',readMac:async()=> 'b8:1f:3f:a6:3f:e4'},getSecurityInfo:async()=>({chipId:9,flashCryptCnt:0,parsedFlags:{}}),detectFlashSize:async()=> '16MB',detectChip:async()=>{},runStub:async()=>{},changeBaud:async()=>{},readFlash:async(_addr,size)=>new Uint8Array(size),flashMd5sum:async()=> 'md5'};
 let entered;const started=new Promise(r=>entered=r);
 const session=createUsbSession({requestPort:async()=>({}),createTransport:()=>transport,createLoader:()=>loader,bridge:{usbBusy:async()=>{},usbPrepare:async()=>({id:'session',mode:'restore'}),usbAuthorize:async()=>{entered();return new Promise(r=>release=r);}}});
 await session.connect();const pending=session.install();await started;assert.equal(session.canCancel(),false);await assert.rejects(session.cancel(),/writing/);assert.equal(session.isBusy(),true);release({canceled:true});await pending;assert.equal(session.isBusy(),false);await session.disconnect();
});

test('closing a prepared session and immediately retrying waits for the old port cleanup',async()=>{
 const f=await fixture({delayCleanup:true});await f.session.connect();const closing=f.session.disconnect();await f.session.connect();await closing;
 const requests=f.calls.map((c,i)=>c[0]==='request'?i:-1).filter(i=>i>=0);assert(f.calls.findIndex(c=>c[0]==='closed')<requests[1]);await f.session.disconnect();
});

test('the complete checksum can exceed the normal command timeout without aborting a backup',async()=>{
 const f=await fixture({timeout:20,checksumDelay:50});await f.session.connect();assert.equal(f.session.isBusy(),false);await f.session.disconnect();
});
test('USB backup updates progress per percentage instead of every 4 KiB packet',async()=>{
 const f=await fixture({reportPackets:true});await f.session.connect();const read=f.updates.filter(v=>v.startsWith('USB backup'));
 assert(read.length<=101);assert(read.at(-1).includes('100%'));assert(read[0].includes('panel screen'));await f.session.disconnect();
});


test('USB setup runs after flash verification and reset, and errors retain flash success',async()=>{
 const {createUsbSession}=await import('../src/usb-session.mjs');
 const mac='b8:1f:3f:a6:3f:e4';
 const port={path:'simulated-usb'},steps=[],messages=[];
 const transport={
  resetToApplication:async verifiedRecovery=>steps.push(verifiedRecovery?'recovery reset':'reset'),
  disconnect:async()=>steps.push('close'),
 };
 const loader={
  chip:{CHIP_NAME:'ESP32-S3',readMac:async()=>mac},
  getSecurityInfo:async()=>({chipId:9,flashCryptCnt:0,parsedFlags:{}}),
  detectFlashSize:async()=> '16MB',
  detectChip:async()=>{},runStub:async()=>{},changeBaud:async()=>{},
  flashMd5sum:async(_address,size)=>size===0x1000000?'a'.repeat(32):'md5',
  eraseFactoryFlash:async()=>{},
  writeFlash:async()=>steps.push('write'),
 };
 let outcome={wifiConnected:true,address:'192.168.10.8',code:'ABCD1',unpaired:true};
 const ssid=' é'+'🙂'.repeat(7)+' ';
 assert.equal(Buffer.byteLength(ssid),32);
 let viaSidebar=false,firstStudioInstall=false,expectedTarget='desktop',mode='update';
 const session=createUsbSession({
  progress:message=>messages.push(message),requestPort:async()=>port,createTransport:()=>transport,createLoader:()=>loader,
  setupApplication:async(actualPort,panel,setup)=>{
   assert.equal(actualPort,port);assert.equal(panel.mac,mac);assert.equal(panel.version,'0.3.214');
   assert.equal(setup.wifi.password,'secret123');
   assert.equal(setup.wifi.ssid,ssid);
   steps.push('setup');return outcome;
  },
  bridge:{
   usbBusy:async()=>{},
   usbPrepare:async()=>({id:'job',mac,mode,layout:'studio-expanded',version:'0.3.214',forced:true,firstStudioInstall}),
   usbAuthorize:async()=>mode==='install'?{mode,snapshotMd5:'a'.repeat(32),protectedRegions:[],
    files:require('../src/usb.cjs').SNAPSHOT_REGIONS.map(([address,size])=>({address,data:new Uint8Array(size),md5:'md5'}))}:({files:[{address:0xa000,data:new Uint8Array(0x1000),md5:'md5'}],protectedRegions:[]}),
   usbFinish:async()=>steps.push('verified'),
   usbPair:async (details,target)=>{assert.equal(target,expectedTarget);assert.deepEqual(details,{address:'192.168.10.8',mac,code:'ABCD1',unpaired:true});steps.push('pair');if(viaSidebar)return {homeAssistant:true,id:'a63fe4'};return target==='homey'?{confirmationRequired:true,id:'a63fe4'}:{starterPlaced:true};},
  }
 });
 await session.connect({force:true});
 assert.equal((await session.install({setup:{wifi:{ssid:'',password:'secret123'},pair:true}})).selectionError,
  'Enter a valid Wi-Fi network name and password.');
 assert.equal((await session.install({setup:{wifi:{ssid:ssid+'a',password:'secret123'},pair:true}})).selectionError,
  'The Wi-Fi network name may be at most 32 bytes in UTF-8.');
 assert.deepEqual(steps,[]);
 const setup={wifi:{ssid,password:'secret123'},pair:true};
 const {status,...result}=await session.install({setup});
 assert.deepEqual(result,{success:true,reset:true,pairing:{starterPlaced:true}});
 assert.equal(status,messages.at(-1));
 assert.match(status,/written and verified.*Starter design installed/);
 assert.deepEqual(steps,['write','verified','reset','close','setup','pair']);
 assert(!messages.some(message=>message.includes('secret123')||message.includes('ABCD1')));

 steps.length=0;
 outcome={error:'The panel could not join Wi-Fi.'};
 await session.connect({force:true});
 assert.equal((await session.install({setup})).success,true);
 assert.deepEqual(steps,['write','verified','reset','close','setup']);
 assert.match(messages.at(-1),/written and verified.*could not join Wi-Fi/);

 steps.length=0;
 await session.connect({force:true});
 await session.install({setup:{pair:false}});
 assert.deepEqual(steps,['write','verified','reset','close']);

 steps.length=0;
 const homeySetup={...setup,target:'homey'};
 await session.connect({force:true});
 assert.match((await session.install({setup:homeySetup})).selectionError,/first installation/);
 assert.deepEqual(steps,[]);
 await session.disconnect();

 steps.length=0;
 firstStudioInstall=true;mode='install';messages.length=0;
 expectedTarget='homey';
 outcome={wifiConnected:true,address:'192.168.10.8',code:'ABCD1',unpaired:true};
 await session.connect({force:true});
 assert.equal((await session.install({setup:homeySetup})).success,true);
 assert.deepEqual(steps,[...Array(6).fill('write'),'verified','recovery reset','close','setup','pair']);
 assert.deepEqual([...new Set(messages.filter(m=>m.startsWith('Step ')).map(m=>m.slice(0,6)))],['Step 1','Step 2','Step 3','Step 4','Step 5']);
 assert.match(messages.at(-3),/Step 5 of 5 — Setting up Wi-Fi/);
 assert.match(messages.at(-2),/Step 5 of 5 — Preparing the panel for Homey/);
 assert.match(messages.at(-1),/Add a device in Homey via Devices → New device → Button\+ Studio.*Button\+ a63fe4 · Button\+ Studio Desktop.*110 seconds/);
 assert.doesNotMatch(messages.at(-1),/Installation successful|Starter design installed/);
 for(expectedTarget of ['hue','home-assistant','desktop']){
  await session.connect({force:true});
  const result=await session.install({setup:{...setup,target:expectedTarget}});
  assert.equal(messages.at(-2),'Step 5 of 5 — '+{hue:'Pairing the panel with Philips Hue','home-assistant':'Pairing the panel with Home Assistant',desktop:'Installing the starter design'}[expectedTarget]);
  assert.match(result.status,/Starter design installed/);
 }

 expectedTarget='home-assistant';
 viaSidebar=true;
 await session.connect({force:true});
 const sidebar=await session.install({setup:{...setup,target:expectedTarget}});
 assert.match(sidebar.status,/Open Home Assistant.*sidebar/);
 assert.doesNotMatch(sidebar.status,/Starter design (installed|not confirmed)/);
 viaSidebar=false;
 outcome={...outcome,unpaired:false};
 await session.connect({force:true});
 const occupied=await session.install({setup});
 assert.match(occupied.status,/already has a controller/);
 assert.doesNotMatch(occupied.status,/Installation successful|Starter design installed/);
 steps.length=0;
 mode='vendor';
 await session.connect({force:true});
 const recovery=await session.install({});
 assert.equal(recovery.reset,true);
 assert.deepEqual(steps,['write','verified','recovery reset','close']);
 assert.match(recovery.status,/If the screen stays black, press RESET/);
});
