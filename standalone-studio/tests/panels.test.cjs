'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {once}=require('node:events');
const {PanelHttp,encode}=require('../vendor/studio/lib/native/PanelHttp');
const {Runtime,seed}=require('../src/runtime.cjs');
const {Panels,interfaces,discoveryNetworks}=require('../src/panels.cjs');
const {UsbInstaller,validateBackup,checkSecurity,loadFiles,md5}=require('../src/usb.cjs');
function temp(t){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'desktop-panels-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));return directory;}
const setup={state:'ready',firmware:'0.3.139',challenge:'ab'.repeat(16),spake2:'04'+'ab'.repeat(64)};
const identity={mac:'aa:bb:cc:11:22:33',chip:'ESP32-S3',flashSize:'16MB',security:{chipId:9,flags:0,flashCryptCnt:0,parsedFlags:{SECURE_BOOT_EN:false,SECURE_DOWNLOAD_ENABLE:false}}};
test('network discovery offers one choice per subnet and keeps an already bound adapter',()=>{
 const network=(name,address,netmask='255.255.255.0')=>({name,address,netmask});
 const wifi=network('Wi-Fi','192.168.1.10'),ethernet=network('Ethernet','192.168.1.40');
 const other=network('Office','192.168.2.10');
 assert.deepEqual(discoveryNetworks([]),[]);
 assert.deepEqual(discoveryNetworks([wifi]),[wifi]);
 assert.deepEqual(discoveryNetworks([wifi,ethernet]),[wifi]);
 assert.deepEqual(discoveryNetworks([wifi,ethernet,other],ethernet.address),[ethernet,other]);
});
test('Desktop assigns free HTTP and action ports and reuses them after restart',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const directory=temp(t),id='112233';
 const start=()=>new Panels(new Runtime(directory));
 const getPorts=async panels=>{
  const transport=await panels.panelHttp(network.address);
  await transport.startActions();
  return {transport,port:transport.port,actionPort:transport.actions.port};
 };
 let panels=start();
 t.after(()=>panels.close());
 const {transport,port,actionPort}=await getPorts(panels);
 assert(port>0&&actionPort>0&&port!==actionPort);
 await transport.save({[id]:{address:network.address,key:'ab'.repeat(32),actionPort}});
 await panels.close();
 panels=start();
 await panels.start();
 assert.equal(panels.httpPanels.port,port);
 assert.equal(panels.httpPanels.actions.port,actionPort);
 await panels.close();
 for(const busyPort of [port,actionPort]){
  const blocker=require('node:net').createServer().listen(busyPort,network.address);
  t.after(()=>new Promise(resolve=>blocker.close(resolve)));
  await once(blocker,'listening');
 }
 panels=start();
 const fallback=await getPorts(panels);
 assert.notEqual(fallback.port,port);
 assert.notEqual(fallback.actionPort,actionPort);
 await fallback.transport.save({[id]:{address:network.address,key:'ab'.repeat(32),actionPort:fallback.actionPort}});
 await panels.close();
 panels=start();
 const repaired=await getPorts(panels);
 assert.equal(repaired.port,fallback.port);
 assert.equal(repaired.actionPort,fallback.actionPort);
});
function backup(){const bytes=Buffer.alloc(0x1000000,0xff);bytes[0]=0xe9;bytes[0x10000]=0xe9;loadFiles().find(f=>f.name==='partitions.bin').bytes.subarray(0,192).copy(bytes,0x8000);return bytes;}
test('discovery distinguishes native, vendor, and unrelated devices without writes',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=runtime.panels=new Panels(runtime,{requestJson:async url=>url.includes(':8081')?{id:'112233',mac:identity.mac,...setup}:null});
 const inspect=()=>runtime.dispatch('POST','/desktop/inspect',{address:'192.168.1.5'});
 assert.equal((await inspect()).kind,'studio');
 panels.connection.requestJson=async url=>{if(url.includes(':8081'))throw new Error('closed');return {info:{id:'btn_112233',firmware:'3.1.8-V2',mac:identity.mac,connectors:[{id:1,type:1}]}};};
 assert.equal((await inspect()).kind,'vendor');
 panels.connection.requestJson=async()=>({info:{name:'Not a Button+'}});await assert.rejects(inspect());
 assert.equal(Object.keys(runtime.data.hardware.panels).length,0);
});
test('Desktop discovery routes report the detected panel and finish without registering it',async t=>{
 const network=interfaces().find(entry=>entry.netmask==='255.255.255.0');
 if(!network){t.skip('No LAN interface with a /24 subnet');return;}
 const address=network.prefix+(network.address.endsWith('.31')?'.32':'.31');
 const runtime=new Runtime(temp(t));
 const panels=runtime.panels=new Panels(runtime,{requestJson:async url=>
  url===`http://${address}:8081/studio/pair`?{id:'112233',mac:identity.mac,...setup}:null,
 });
 t.after(()=>panels.close());
 const started=await runtime.dispatch('POST','/desktop/discover',{localAddress:network.address});
 assert.equal(started.status,'running');
 await panels.connection.scans.get(started.id).promise;
 const result=await runtime.dispatch('GET',`/desktop/discover/${started.id}`);
 assert.equal(result.status,'finished');
 assert.equal(result.checked,result.total);
 assert(result.results.some(panel=>panel.id==='112233'&&panel.address===address&&panel.pairingReady));
 assert.deepEqual(runtime.data.hardware.panels,{});
});
test('manual Desktop pairing reaches secure transport across subnets',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const address=network.address.startsWith('10.')?'192.168.248.202':'10.248.8.202';
 const runtime=new Runtime(temp(t));
 const panels=new Panels(runtime);
 const candidate={id:'112233',mac:identity.mac,kind:'studio',pairingReady:true};
 panels.connection.inspectForPair=async ip=>{assert.equal(ip,address);return candidate;};
 const transportReached=new Error('Secure transport reached');
 panels.connection.panelHttp=async ip=>{
  assert.equal(ip,network.address);
  return {pair:async ({panelAddress,code,verify})=>{
   assert.equal(panelAddress,address);
   assert.equal(code,'7K3PX');
   assert.throws(()=>verify({...candidate,id:'445566'}),/identity changed/i);
   verify(candidate);
   throw transportReached;
  }};
 };
 await assert.rejects(panels.pair({address,localAddress:network.address,expectedId:candidate.id,
  expectedMac:candidate.mac,confirmStandalone:true,code:'7K3PX'}),error=>error===transportReached);
});
test('USB pairing deploys the standalone starter only to an empty panel with the original design token',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const id='112233',code='7K3PX';
 for(const scenario of ['empty','empty-no-bars','existing','changed','reinstalled']){
  const runtime=new Runtime(temp(t));
  await runtime.dispatch('POST','/desktop/pair',{weather:{controller:'desktop',action:'select',location:{
   name:'Diepenveen',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'}}});
  const background=Buffer.alloc(320*240*2).toString('base64');
  runtime.data.state.backgroundAssets=Array.from({length:3},(_,i)=>({
   id:`bg-${i}`,name:`Achtergrond ${i+1}`,target:'main',format:'rgb565',data:background,
  }));
  const panels=runtime.panels=new Panels(runtime);
  const connectors=[{id:0,type:2}];
  if(scenario!=='empty-no-bars')connectors.push({id:1,type:1});
  const info={id,mac:identity.mac,firmware:'0.3.214',connectors,diagnostics:{temperatureC:20}};
  if(scenario==='reinstalled'){
   runtime.data.hardware.panels[id]={id,kind:'vendor',mac:identity.mac,name:'Behouden paneel'};
   runtime.data.state.panels.push({...seed({demo:true}).panels[0],id,name:'Behouden paneel',demo:false});
   runtime.data.applied[id]='stale';
   runtime.data.nativeApplied={[id]:{token:'11111111'}};
  }
  let reads=0,uploaded,placing=false;
  panels.connection.inspectForPair=async()=>({...info,name:'Test',kind:'studio',pairingReady:true});
  panels.httpPanels={address:network.address,status:()=>({connected:true}),
   pair:async options=>{assert.equal(options.code,code);options.verify(info);return {id};}};
  panels.native.read=async()=>({info,designSize:scenario==='existing'?123:0,
   designToken:++reads>2&&scenario==='changed'?'12345678':'00000000'});
  panels.native.readConfiguration=async()=>null;
  panels.native.deploy=async(_id,wire)=>{assert.equal(placing,true);uploaded=wire;return '89abcdef';};
  panels.restoreBindings=async()=>{};
  panels.liveValues.refreshStandbyClocks=async()=>{};
  runtime.usbBusy=true;
  const result=await panels.pairFromUsb({address:network.address,mac:identity.mac,code,unpaired:true},()=>{placing=true;});
  const panel=result.state.panels.find(panel=>panel.id===id);
  const publication=result.configuration.panels.find(panel=>panel.id===id);
  assert.equal(result.panelId,id);
  if(scenario==='reinstalled'){
   assert.equal(result.state.panels.filter(item=>item.id===id).length,1);
   assert.equal(panel.name,'Behouden paneel');
   assert.equal(result.starterPlaced,true);
   assert.equal(publication.hasApplied,true);
   assert.equal(publication.needsDeploy,true);
   assert.notDeepEqual(panel.pages,runtime.data.nativeApplied[id].state.panels.find(item=>item.id===id).pages);
   continue;
  }
  if(scenario==='existing'){
   assert.equal(panel.pages[0].screen,null);
   assert.equal(placing,false);
   assert.equal(result.starterPlaced,undefined);
   assert.equal(uploaded,undefined);
   continue;
  }
  const home=result.state.screens.find(screen=>screen.id===panel.pages[0].screen);
  for(const key of ['date-day','time','panel_temperature'])
   assert(home.elements.some(element=>element.source==='studio-system|'+key),key);
  assert(Object.values(panel.pages[0].navigation).some(route=>route.page==='weather-'+id));
  const weather=result.state.pageTemplates.find(template=>template.kind==='weather');
  assert.equal(weather.forecast.id,'studio-open-meteo:52.29,6.15');
  assert.equal(weather.radar.id,'studio-buienradar-gps:52.29,6.15');
  if(scenario==='changed'){
   assert.equal(uploaded,undefined);
   assert.equal(result.starterPlaced,undefined);
   assert.match(result.starterError,/different configuration|changed elsewhere/);
   assert.equal(publication.needsDeploy,true);
  }else{
   assert(uploaded?.length>0,result.starterError);
   assert.equal(result.starterPlaced,true);
   assert.equal(publication.needsDeploy,false);
   assert.equal(panel.dirty,false);
   const sources=runtime.data.nativeApplied[id].values.map(entry=>entry.source);
   assert(sources.some(source=>source.startsWith(weather.forecast.id+'|')));
   assert(sources.some(source=>source.startsWith(weather.radar.id+'|')));
   assert.equal(new Runtime(runtime.directory).data.nativeApplied[id].token,'89abcdef');
  }
 }
});
test('pairing passes the setup code and never copies simulated actions to hardware',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const runtime=new Runtime(temp(t));let sent;
 const panels=runtime.panels=new Panels(runtime);
 panels.connection.inspectForPair=async address=>({address,kind:'studio',id:'112233',mac:identity.mac,pairingReady:true,controller:{kind:'unknown'}});
 panels.recoverConfiguration=async()=>false;
 panels.connection.panelHttp=async()=>({pair:async options=>{sent=options;options.verify({id:'112233',mac:identity.mac});return {id:'112233'};}});
 panels.native.read=async()=>({info:{id:'112233',firmware:'0.3.89',connectors:[{id:1,type:1},{id:2,type:1}]}});
 await assert.rejects(runtime.dispatch('POST','/desktop/pair',{address:network.address,name:'Test',localAddress:network.address,confirmStandalone:true,expectedId:'other'}));assert.equal(sent,undefined);
 await runtime.dispatch('POST','/desktop/pair',{address:network.address,name:'Echt paneel',localAddress:network.address,confirmStandalone:true,expectedId:'112233',code:'7K3PX'});
 assert.equal(sent.panelAddress,network.address);assert.equal(sent.code,'7K3PX');
 const panel=runtime.data.state.panels.find(p=>p.id==='112233');assert.equal(panel.demo,false);assert.deepEqual(panel.pages[0].modules,['','']);assert.equal(panel.pages[0].screen,null);
 assert.equal(new Runtime(runtime.directory).data.hardware.panels['112233'].mac,identity.mac);
});
test('standalone Desktop forwards retained panel sensor values to designs',async t=>{
 const runtime=new Runtime(temp(t)),panels=new Panels(runtime),id='112233',sent=[];
 runtime.panels=panels;
 runtime.data.hardware.panels[id]={kind:'studio',address:'192.0.2.2'};
 runtime.data.state.panels.push({...seed({demo:true}).panels[0],id,name:'Testpanel',demo:false});
 runtime.data.nativeApplied={[id]:{values:[
  {id:1,source:'studio-system|panel_lux',raw:true},
  {id:2,source:'studio-system|panel_temperature',raw:true}
 ]}};
 panels.native.value=async(...args)=>sent.push(args);
 const update=(sensor,value)=>panels.receive(`buttonplus/${id}/core/${sensor}/state`,Buffer.from(value),true);
 await update('illuminance','0');
 await update('temperature','-0.25');
 assert.equal(runtime.configuration().panels.find(panel=>panel.id===id).diagnostics.temperatureC,-0.25);
 assert.deepEqual(sent,[[id,1,'0 lx'],[id,2,'-0.3 °C']]);
 const saved=await runtime.dispatch('POST','/studio/configuration',{section:'panelTemperature',panelId:id,temperatureOffset:1.2});
 assert.deepEqual(saved,{temperatureOffset:1.2});
 assert.equal(new Runtime(runtime.directory).data.hardware.panels[id].temperatureOffset,1.2);
 assert.deepEqual(sent.at(-1),[id,2,'1.0 °C']);
 await update('temperature','-0.25');
 await update('temperature','false');
 assert.equal(sent.length,3);
 await update('temperature','null');
 assert.equal(runtime.configuration().panels.find(panel=>panel.id===id).diagnostics.temperatureC,null);
 assert.deepEqual(sent.at(-1),[id,2,'—']);
});
test('reconnecting a cleared panel preserves its saved design and enables placement again',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const runtime=new Runtime(temp(t)),id='112233';
 const panels=runtime.panels=new Panels(runtime);
 const design={...seed({demo:true}).panels[0],id,demo:false};
 runtime.data.state.panels.push(design);
 runtime.data.hardware.panels[id]={id,kind:'studio',address:network.address,localAddress:network.address,mac:identity.mac,configurationRevision:5};
 runtime.data.applied[id]=runtime.signature(id);
 runtime.data.nativeApplied={[id]:{token:'1234abcd',values:[]}};
 const before=structuredClone(runtime.data.state);
 let mac='01:02:03:11:22:33',provisions=0,designToken='1234abcd';
 panels.connection.inspectForPair=async()=>({id,mac,kind:'studio',pairingReady:true,controller:{kind:'desktop'}});
 panels.connection.panelHttp=async()=>({pair:async options=>{
  options.verify({id,mac});
  assert.equal(options.code,'7K3PX');
  provisions++;
  return {id,mac};
 }});
 panels.native.read=async()=>({designToken,info:{id,firmware:'0.3.157',connectors:[]}});
 panels.restoreBindings=async()=>{};
 panels.recoverConfiguration=async()=>assert.fail('Reconnect should keep the saved design');
 const reconnect=()=>runtime.dispatch('POST','/studio/panel-transport',{id,action:'pair',address:network.address,code:'7K3PX'});
 await assert.rejects(reconnect,/MAC address differs/);
 assert.equal(provisions,0);
 mac=identity.mac;
 assert.deepEqual(await reconnect(),{available:true});
 assert.equal(runtime.publication().find(p=>p.id===id).needsDeploy,false);
 designToken='00000000';
 assert.deepEqual(await reconnect(),{available:true});
 assert.equal(runtime.publication().find(p=>p.id===id).needsDeploy,true);
 assert.deepEqual(runtime.data.state,before);
 assert.equal(runtime.data.nativeApplied[id],undefined);
 assert.deepEqual(new Runtime(runtime.directory).data.state,before);
});
test('USB rejects changed partitions, occupied app2, encryption and wrong chips',()=>{
 const bytes=backup();assert.equal(validateBackup(bytes).length,4);
 const bad=Buffer.from(bytes);bad[0x8000]=0;assert.throws(()=>validateBackup(bad));
 bytes[0x810000]=1;assert.throws(()=>validateBackup(bytes));
 assert.throws(()=>checkSecurity({...identity,chip:'ESP32'}));
 assert.throws(()=>checkSecurity({...identity,security:{...identity.security,flashCryptCnt:1}}));
 assert.throws(()=>checkSecurity({...identity,security:{...identity.security,flags:1}}));
});
test('a manual USB update requires a signed package and respects the active slot size',t=>{
 const directory=temp(t),flash=backup();
 const installer=new UsbInstaller(path.join(directory,'install'));
 const installation=installer.prepare({...identity,flash,readMd5:md5(flash)});
 const expanded=installer.authorize(installation.id,{...identity,currentMd5:md5(flash)});
 const migrated=Buffer.from(flash);
 for(const {address,data} of expanded.files)Buffer.from(data).copy(migrated,address);

 const usb=new UsbInstaller(path.join(directory,'update'));
 const legacy=Buffer.from(flash);
 for(const {address,bytes} of loadFiles())bytes.copy(legacy,address);
 const options={...identity,mode:'update',deferFirmware:true,requirePackage:true};
 const legacyBackup=usb.prepare({...options,flash:legacy,readMd5:md5(legacy)});
 const {bundledFirmware}=require('../src/bundled-firmware.cjs');
 const firmware=bundledFirmware();
 assert.throws(()=>usb.selectFirmware(legacyBackup.id,{package:firmware.file}),/exceeds the connected panel/);

 const digest=md5(migrated);
 const backupInfo=usb.prepare({...options,flash:migrated,readMd5:digest});
 assert.throws(()=>usb.selectFirmware(backupInfo.id),/Choose a signed \.bpf package/);
 assert.throws(()=>usb.selectFirmware(backupInfo.id,{package:Buffer.from('invalid')}));
 const selected=usb.selectFirmware(backupInfo.id,{package:firmware.file});
 assert.equal(selected.version,firmware.version);
 assert.equal(selected.requirePackage,true);
 const plan=usb.authorize(selected.id,{...identity,currentMd5:digest});
 assert.equal(plan.resetData,false);
 assert.deepEqual(Buffer.from(plan.files[0].data),firmware.image);
});
test('USB installation can reinstall an existing Studio panel after its backup',t=>{
 const directory=temp(t),bytes=backup();
 for(const {address,bytes:file} of loadFiles())file.copy(bytes,address);
 for(const damaged of [false,true]){
  const flash=Buffer.from(bytes);
  if(damaged)flash.fill(0xff,0xa000,0xc000);
  const usb=new UsbInstaller(path.join(directory,damaged?'damaged':'working'));
  const backup=usb.prepare({...identity,mode:'install',deferFirmware:true,flash,readMd5:md5(flash)});
  assert.equal(backup.reinstall,true);
  assert.equal(backup.firstStudioInstall,false);
  const selected=usb.selectFirmware(backup.id);
  assert.equal(selected.mode,'install');
  assert.equal(selected.layout,'studio-expanded');
  assert.equal(backup.setupDefault,true);
  assert.equal(selected.resetData,false);
  assert.equal(usb.jobs.get(backup.id).manifest.status,'backup-saved');
  const plan=usb.authorize(backup.id,{...identity,currentMd5:md5(flash)});
  assert.ok(plan.snapshotMd5);
  assert.deepEqual(plan.files.map(file=>file.address),[0xc000,0x400000,0x800000,0xc00000,0,0xa000]);
 }
});
test('USB requires a saved complete backup and the same MAC before authorizing bounded writes',t=>{
 const usb=new UsbInstaller(temp(t)),prepared=usb.prepare({...identity,flash:backup(),readMd5:md5(backup())});
 assert.ok(fs.existsSync(path.join(prepared.directory,'flash-full.bin')));assert.ok(fs.existsSync(path.join(prepared.directory,'herstel/start-originele-app0.bin')));
 assert.throws(()=>usb.authorize(prepared.id,{...identity,mac:'aa:bb:cc:11:22:44'}));
 const plan=usb.authorize(prepared.id,{...identity,currentMd5:md5(backup())});assert.equal(plan.layout,'studio-expanded');
 assert.deepEqual(plan.files.map(f=>f.address),[0xc000,0x400000,0x800000,0xc00000,0,0xa000]);
 assert.equal(plan.files.reduce((sum,file)=>sum+file.data.length,0),0x1000000);
 assert.throws(()=>usb.finish(prepared.id,{success:true,regions:[]}));
 usb.finish(prepared.id,{success:true,mac:identity.mac,regions:plan.protectedRegions,files:plan.files,snapshotMd5:plan.snapshotMd5});
 assert.equal(JSON.parse(fs.readFileSync(path.join(prepared.directory,'manifest.json'))).status,'written-and-verified');
 assert.throws(()=>usb.authorize(prepared.id,{...identity,currentMd5:md5(backup())}));
});
test('a simulated physical panel completes secure HTTP inventory, placement, live values and button actions',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const runtime=new Runtime(temp(t));
 t.after(()=>runtime.close());
 await runtime.start();
 const panels=runtime.panels,id='112233',key='ab'.repeat(32),firmware='0.3.152';
 const current={token:Buffer.alloc(4),wire:Buffer.alloc(0),values:[],uploads:0};
 const records={};
 const transport=new PanelHttp({address:network.address,load:()=>records,
  receive:(...args)=>panels.receiveTransport(...args),observe:error=>runtime.log(error.message)});
 panels.httpPanels=transport;
 panels.connection.inspectForPair=async address=>({address,id,kind:'studio',mac:identity.mac,pairingReady:true,controller:{kind:'unknown'}});
 transport.pair=async ({verify})=>{
  verify({id,mac:identity.mac});
  records[id]={address:network.address,key,actionPort:49881};
  return {id};
 };
 // Simulate the panel at the outgoing request boundary and authenticate its replies through PanelHttp.
 const reply=(route,bytes)=>transport.event(id,encode(key,'event',id,transport.getChallenge(id).challenge,route,bytes));
 transport.request=async (_id,_record,_state,route,bytes)=>{
  switch(route){
   case 'probe/info/get':
    return reply('probe/info/result',JSON.stringify({requestId:JSON.parse(bytes).requestId,ok:true,firmware,mac:identity.mac}));
   case 'core/hardware/get': return reply('core/hardware/state',Buffer.of(1,0,2,1,1,0));
   case 'core/config/get': return reply('core/config/state',Buffer.alloc(65));
   case 'core/page/get': return reply('core/page/state',Buffer.of(1,1));
   case 'core/design/get': {
    const status=Buffer.alloc(8);
    current.token.copy(status);
    status.writeUInt32LE(current.wire.length,4);
    return reply('core/design/state',status);
   }
   case 'core/design/archive/get': return reply('core/design/archive/state',Buffer.concat([bytes,Buffer.alloc(4)]));
   case 'core/design/commit':
    assert.deepEqual(bytes,current.pending.token);
    Object.assign(current,current.pending);
    return reply('core/design/ack',Buffer.concat([bytes,Buffer.of(0)]));
   case 'core/values/set':
    current.values.push({id:bytes[0],text:bytes.subarray(2).toString()});
    return reply('core/values/ack',Buffer.of(bytes[0],0));
   default: assert.fail('Unexpected panel command: '+route);
  }
 };
 transport.uploadBulk=async (_id,kind,[token,wire])=>{
  assert.equal(kind,'design');
  current.uploads++;
  current.pending={token:Buffer.from(token),wire:Buffer.from(wire)};
  return {bytes:token.length+wire.length};
 };
 const config=await panels.pair({address:network.address,localAddress:network.address,name:'Gesimuleerd paneel',confirmStandalone:true,expectedId:id,code:'7K3PX'});
 assert.deepEqual(config.configuration.panels.find(panel=>panel.id===id).connectors.map(c=>c.type),[2,1,1]);
 const state=runtime.bootstrap().state,p=state.panels.find(panel=>panel.id===id);
 p.pages[0].screen='welcome';
 p.pages[0].modules=['demo-light','pages'];
 runtime.save(state);
 const placement={panelId:id,operationId:'http-placement'};
 assert.deepEqual(await runtime.dispatch('POST','/studio/deploy/start',placement),{operationId:'http-placement'});
 const job=await runtime.dispatch('GET','/studio/deploy/status/http-placement');
 assert.equal(job.status,'succeeded',job.error);
 assert.deepEqual(await runtime.dispatch('POST','/studio/deploy/start',placement),{operationId:'http-placement'});
 await assert.rejects(runtime.dispatch('POST','/studio/deploy/start',{...placement,resetDefault:true}),/Ongeldige plaatsingsopdracht/);
 assert.equal(current.uploads,1);
 assert.ok(current.wire.length>100);
 assert.equal(runtime.publication().find(panel=>panel.id===id).needsDeploy,false);
 const deployed=runtime.data.nativeApplied[id];
 assert.equal(deployed.ntpClock,true);
 const timeFields=deployed.values.filter(row=>row.source==='studio-system|time').map(row=>row.id);
 assert(timeFields.length);
 assert(current.values.every(value=>!timeFields.includes(value.id)));
 await runtime.mqtt.sendAction(runtime.data.state.modules[0].actions[1]);
 const input=Buffer.of(1,3,2,1,0,0,0,1,0,0,0);
 assert.equal(transport.acceptAction(id,key,input),true);
 const model=require('../vendor/studio/settings/mqtt-model');
 const source=model.encode({broker:'desktop',topic:'studio/demo/lamp/state',type:'text',format:'plain',path:''});
 let value;
 for(let i=0;i<20;i++){
  value=await runtime.mqtt.preview(source);
  if(value.value==='ON')break;
  await new Promise(resolve=>setTimeout(resolve,25));
 }
 assert.equal(value.value,'ON');
});
test('Desktop reads back a stable panel archive and rejects a design change during read-back',async t=>{
 const runtime=new Runtime(temp(t)),id='112233';
 const panels=runtime.panels=new Panels(runtime);
 const panel={...seed({demo:true}).panels[0],id,demo:false};
 runtime.data.state.panels.push(panel);
 runtime.data.hardware.panels[id]={id,kind:'studio',firmware:'0.3.236'};
 const local=structuredClone(runtime.data.state);
 const onPanel=structuredClone(local);
 onPanel.panels.find(panel=>panel.id===id).pages[0].name='From the panel';
 const {create}=require('../vendor/studio/lib/native/ConfigurationArchive');
 const archive=create(onPanel,id,{revision:5,controller:{kind:'desktop'},bindings:{values:[]}});
 panels.native.readConfiguration=async()=>archive;
 const token='abcd1234';
 const changing=[token,'changed'];
 panels.native.read=async()=>({designToken:changing.shift()});
 const read=()=>runtime.dispatch('POST','/desktop/configuration/read',{panelId:id});
 await assert.rejects(read,/Design changed while reading/);
 assert.deepEqual(runtime.data.state,local);
 assert.equal(runtime.data.nativeApplied,undefined);

 panels.native.read=async()=>({designToken:token});
 const restored=await read();
 assert.equal(restored.state.panels.find(panel=>panel.id===id).pages[0].name,'From the panel');
 assert.equal(runtime.data.hardware.panels[id].configurationRevision,5);
 const reopened=new Runtime(runtime.directory);
 assert.equal(reopened.data.nativeApplied[id].token,token);
 assert.equal(reopened.data.state.panels.find(panel=>panel.id===id).pages[0].name,'From the panel');
});
test('an edit saved during deployment remains pending against the confirmed panel configuration',async t=>{
 const fixture=require('../../Docs/examples/studio-verification/placement.json');
 const runtime=new Runtime(temp(t)),panels=new Panels(runtime);
 const state=structuredClone(fixture.state),[{id}]=state.panels;
 runtime.panels=panels;
 runtime.data.hardware.panels[id]={kind:'studio',firmware:fixture.hardware.info.firmware};
 runtime.data.state=state;
 panels.native.read=async()=>({
  ...structuredClone(fixture.hardware),
  designToken:runtime.data.nativeApplied?.[id]?.token??'00000000',
  designSize:runtime.data.nativeApplied?.[id]?.size??0,
 });
 panels.restoreBindings=async()=>{};
 panels.native.readConfiguration=async()=>null;
 panels.native.deploy=async()=>{
  const draft=await runtime.dispatch('GET','/studio/editor');
  draft.state.screens[0].elements[0].text=fixture.laterText;
  await runtime.dispatch('POST','/studio/state',{state:draft.state,expectedRevision:draft.syncRevision});
  return 'aabbccdd';
 };
 await runtime.dispatch('POST','/studio/deploy/start',{panelId:id,operationId:'edit-during-placement'});
 const result=await runtime.dispatch('GET','/studio/deploy/status/edit-during-placement');
 assert.equal(result.status,'succeeded',result.error);
 assert.equal(runtime.data.nativeApplied[id].state.screens[0].elements[0].text,fixture.state.screens[0].elements[0].text);
 assert.equal(result.result.state.screens[0].elements[0].text,fixture.laterText);
 assert.equal(result.result.status.publication.find(panel=>panel.id===id).needsDeploy,true);
 panels.native.deploy=async()=> 'bbccddee';
 await runtime.deploy(id,'send-edited-version');
 assert.equal(runtime.publication().find(panel=>panel.id===id).needsDeploy,false);
});
test('legacy vendor mDNS remains recognizable without an open web API',()=>{
 const {vendorFromMdns}=require('../src/discovery.cjs');
 const panel=vendorFromMdns({name:'ButtonPlus woonkamer',txt:{id:'btn_112233',fw:'3.1.8-V2',md:'V2'}},'192.168.1.50');
 assert.equal(panel.kind,'vendor');assert.equal(panel.firmware,'3.1.8-V2');assert.equal(panel.discovery,'mdns');assert.equal(panel.verified,false);
 assert.equal(vendorFromMdns({name:'Other HTTP server',txt:{}},'192.168.1.50'),null);
});

test('Desktop sends the standby clock to an online panel even without known live bindings',async t=>{
 const runtime=new Runtime(temp(t));
 runtime.data.dateTime.timeZone='Europe/Amsterdam';
 const panels=new Panels(runtime);
 panels.data.panels={aabbcc:{kind:'studio',firmware:'0.3.116'},aabbdd:{kind:'studio',firmware:'0.3.116'}};
 panels.live.set('aabbcc',{available:true});
 const published=[];
 panels.native.transport.publishBinary=async(topic,bytes)=>published.push([topic,bytes.readUInt32LE()]);
 await panels.restoreBindings('aabbcc');
 await panels.refreshStandbyClocks();
 assert.equal(published.length,2);
 assert(published.every(([topic,seconds])=>topic==='buttonplus/aabbcc/core/sleep/clock'&&seconds<86400));
});

test('Desktop skips startup, standby and displayed clock pushes for a deployed NTP clock',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=new Panels(runtime),id='112233',token='12345678';
 panels.data.panels[id]={kind:'studio',firmware:'0.3.266'};
 panels.live.set(id,{available:true});
 runtime.data.nativeApplied={[id]:{token,ntpClock:true,values:[{id:2,source:'studio-system|time',raw:true}]}};
 panels.native.readDesign=async()=>Buffer.from(token,'hex');
 panels.native.syncStandbyClock=async()=>assert.fail('unexpected standby clock push');
 panels.native.value=async()=>assert.fail('unexpected screen clock push');
 panels.liveValues.refreshWeather=()=>{};
 await panels.restoreBindings(id);
 await panels.refreshStandbyClocks();
 await panels.refreshValues();
});

test('Desktop restores the active design after restart and invalidates confirmation on mismatch',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=runtime.panels=new Panels(runtime),id='112233',token='12345678';
 panels.data.panels[id]={kind:'studio',firmware:'0.3.266'};
 panels.live.set(id,{available:true});
 runtime.data.nativeApplied={[id]:{token,ntpClock:true,values:[]}};
 panels.native.readDesign=async()=>Buffer.from(token,'hex');
 panels.liveValues.refreshWeather=()=>{};
 assert.equal(runtime.confirmedPlacement(id),false);
 await panels.restoreBindings(id);
 assert.equal(runtime.confirmedPlacement(id),true);
 assert.equal(panels.live.get(id).available,true);
 panels.native.readDesign=async()=>Buffer.from('87654321','hex');
 await panels.restoreBindings(id);
 assert.equal(runtime.confirmedPlacement(id),false);
});

test('Desktop restores overview statuses before cached device details',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=new Panels(runtime),id='112233',token='12345678';
 runtime.data.hardware.panels[id]={kind:'studio',firmware:'0.3.223'};
 runtime.data.nativeApplied={[id]:{token,values:[
  {id:2,source:'device|dim',devicePage:true},
  {id:3,source:'device|onoff',devicePage:true,valueMedia:{text:{choices:[['true','Aan']]}}},
 ]}};
 panels.liveValues.refreshStandbyClocks=async()=>{};
 panels.refreshValues=async()=>{};
 panels.liveValues.refreshWeather=()=>{};
 panels.native.readDesign=async()=>Buffer.from(token,'hex');
 panels.liveValues.displayValues.get=(_id,_token,field)=>field===2?'25%':'Aan';
 const sent=[];
 panels.native.value=async(_id,field,text,_limit,design,initial)=>sent.push([field,text,design.token,initial]);
 await panels.restoreBindings(id);
 assert.deepEqual(sent,[[3,'Aan',token,false],[2,'25%',token,false]]);
});

test('Desktop prioritizes the current page and never replays over a live update',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=new Panels(runtime),id='112233',token='12345678';
 runtime.data.hardware.panels[id]={kind:'studio',firmware:'0.3.223'};
 const MqttModel=require('../vendor/studio/settings/mqtt-model');
 const source=MqttModel.encode({broker:'external',topic:'living/temperature',type:'number',format:'plain',path:''});
 let event;
 runtime.mqtt.subscribeSource=(_source,callback)=>{event=callback;return {destroy(){}};};
 runtime.data.nativeApplied={[id]:{token,state:{
  panels:[{id,pages:[{id:'home',enabled:true,screen:'home'},{id:'living',enabled:true,screen:'living'}]}],
  screens:[{id:'home',elements:[]},{id:'living',elements:[{type:'value',source}]}],
 },values:[{id:2,source:'cache|other',raw:true},{id:3,source,raw:true}]}};
 panels.liveValues.refreshStandbyClocks=async()=>{};
 panels.liveValues.refreshWeather=()=>{};
 panels.native.readDesign=async()=>Buffer.from(token,'hex');
 panels.native.retryRequest=async()=>Buffer.of(2,2);
 panels.liveValues.displayValues.get=(_id,_token,field)=>field===2?'cached':'15';
 const sent=[];
 panels.native.value=async(_id,field,text)=>{
  sent.push([field,text]);
  if(field===3&&text==='15')event({value:16});
 };
 await panels.restoreBindings(id);
 assert.deepEqual(sent,[[3,'15'],[3,'16'],[2,'cached']]);
});

test('Desktop reconnect replaces the subscription and discards a callback from the previous connection',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=new Panels(runtime),id='112233',token='12345678';
 const source=require('../vendor/studio/settings/mqtt-model').encode({
  broker:'external',topic:'living/temperature',type:'number',format:'plain',path:'',
 });
 panels.data.panels[id]={kind:'studio',firmware:'0.3.116'};
 runtime.data.nativeApplied={[id]:{token,values:[{id:3,source,raw:true}]}};
 panels.liveValues.refreshStandbyClocks=async()=>{};
 panels.native.readDesign=async()=>Buffer.from(token,'hex');
 const callbacks=[],destroyed=[],sent=[];
 runtime.mqtt.subscribeSource=(_source,callback)=>{
  const index=callbacks.push(callback)-1;
  return {destroy(){destroyed.push(index);}};
 };
 panels.native.value=async(_id,field,text)=>sent.push([field,text]);
 const availability=(status)=>panels.receive(`buttonplus/${id}/probe/availability`,Buffer.from(status),false);
 await availability('online');
 await availability('offline');
 await availability('online');
 assert.deepEqual(destroyed,[0]);
 assert.equal(callbacks.length,2);
 callbacks[0]({value:40});
 callbacks[1]({value:17});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(sent,[[3,'17']]);
 panels.releaseBindings(id);
 assert.deepEqual(destroyed,[0,1]);
});

test('Desktop performs distinct button gestures and suppresses duplicate, busy and stale inputs',async t=>{
 const runtime=new Runtime(temp(t));
 const panels=new Panels(runtime),id='112233',token='12345678';
 const MqttModel=require('../vendor/studio/settings/mqtt-model');
 const {EVENT_BASE,MEDIA_VOLUME_REPEAT}=require('../vendor/studio/settings/device-pages');
 const action=(payload)=>MqttModel.encode({broker:'desktop',topic:'studio/test/buttons',payload,event:'click'});
 const click=action('click'),double=action('double'),longpress=action('longpress'),repeat=action('repeat');
 const panel={...seed({demo:true}).panels[0],id,demo:false};
 panel.pages[0].devices=[{actions:['none','none','none','none','none',repeat,'none']}];
 const module={id:'demo-light',actions:[click],doubleActions:[double],longpressActions:[longpress]};
 const confirmed={token,state:{panels:[panel],screens:[],modules:[module]}};
 runtime.data.nativeApplied={[id]:confirmed};
 panels.data.panels[id]={kind:'studio'};
 panels.native.readDesign=async()=>Buffer.from(token,'hex');
 const seen=[];
 let finishRepeat;
 runtime.mqtt.sendAction=command=>{
  seen.push(command);
  if(command===repeat)return new Promise(resolve=>{finishRepeat=resolve;});
 };
 const input=(code,nonce,button=3,context=0)=>panels.receive(`buttonplus/${id}/core/button/input`,
  Buffer.of(1|((context>>4)<<5),button|((context&15)<<4),code,nonce,0,0,0,0,0,0,0),false);
 await input(2,1);
 await input(2,1);
 await input(3,2);
 await input(7,3);
 const repeating=input(MEDIA_VOLUME_REPEAT,4,1,EVENT_BASE);
 await new Promise(resolve=>setImmediate(resolve));
 await input(MEDIA_VOLUME_REPEAT,5,1,EVENT_BASE);
 assert.deepEqual(seen,[click,double,longpress,repeat]);
 finishRepeat();
 await repeating;

 let reply;
 panels.native.readDesign=()=>new Promise(resolve=>{reply=resolve;});
 const late=input(2,6);
 await new Promise(resolve=>setImmediate(resolve));
 runtime.data.nativeApplied[id]={...confirmed,token:'abcdef01'};
 reply(Buffer.from(token,'hex'));
 await late;
 assert.deepEqual(seen,[click,double,longpress,repeat]);
});

/** Pairs the chosen hardware, compiles the real Hue starter and drives its deployed light button. */
for(const usb of [true,false])test((usb?'USB':'Manual')+' Hue pairing uses the verified panel, actual bar slots and lamp template without replacing Homey data',async t=>{
 const network=interfaces()[0];if(!network){t.skip('No LAN interface');return;}
 const runtime=new Runtime(temp(t));
 const panels=runtime.panels=new Panels(runtime);
 const id='112233',mac=identity.mac,bridge='1122334455667788',lampId=require('node:crypto').randomUUID();
 const info={id,firmware:'0.3.342',connectors:[{id:0,type:2},{id:1,type:1},{id:3,type:1}],diagnostics:{}};
 const candidate={...info,mac,kind:'studio',controller:{kind:'homey'},pairingReady:true,name:'Test'};
 panels.connection.inspectForPair=async()=>candidate;
 const options={address:network.address,localAddress:network.address,expectedId:id,expectedMac:mac,
  starter:'hue',expectedController:'unknown',code:'7K3PX'};
 const [roomId,lampOwner,groupId]=Array.from({length:3},()=>require('node:crypto').randomUUID());
 const plugId=require('node:crypto').randomUUID(),ownerId=require('node:crypto').randomUUID();
 let paired=0,uploaded,lights=[],writes=[],bridgeReads=0;
 runtime.data.homeyConnection={controllerId:'unchanged'};
 await runtime.dispatch('POST','/desktop/pair',{weather:{controller:'desktop',action:'select',location:{
  name:'Diepenveen',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'}}});
 runtime.data.hueConnection={address:'192.168.1.2',secret:'wrapped'};
 runtime.hue.secrets={decrypt:()=>JSON.stringify({id:bridge,address:'192.168.1.2'})};
 runtime.hue.request=async(address,registration,inspect,read,update)=>{
  if(read==='room')return {id:bridge,result:{data:[{id:roomId,type:'room',metadata:{name:'Beneden'},
   children:[{rtype:'device',rid:lampOwner}],services:[{rtype:'grouped_light',rid:groupId}]}]}};
  if(read==='device')return {id:bridge,result:{data:[{id:ownerId,type:'device',product_data:{product_archetype:'plug'}}]}};
  if(read===undefined){
   bridgeReads++;
   return {id:bridge,result:{data:[{bridge_id:bridge,time_zone:{time_zone:'America/New_York'}}]}};
  }
  assert.equal(read,true);
  if(update){writes.push(update);return {id:bridge,result:{data:[{rid:update.id}]}};}
  return {id:bridge,result:{data:lights}};
 };
 panels.httpPanels={address:network.address,status:()=>({connected:true}),
  pair:async args=>{paired++;args.verify(candidate);return {id};}};
 panels.native.read=async()=>usb?{info,designSize:0,designToken:'00000000'}:{info,designSize:350,designToken:'01234567'};
 panels.native.readConfiguration=async()=>null;
 panels.native.deploy=async(target,wire)=>{assert.equal(target,id);uploaded=wire;return '89abcdef';};
 panels.restoreBindings=async()=>{};
 const pair=()=>runtime.dispatchRequest('POST','/desktop/pair',options);
 await assert.rejects(pair(),/Confirm the selected/);
 options.expectedController='homey';
 await assert.rejects(pair(),/No lights/);
 assert.equal(paired,0);
 lights=[{id:lampId,type:'light',owner:{rtype:'device',rid:lampOwner},metadata:{name:'Keuken'},on:{on:true},dimming:{brightness:75}}];
 const prepared=await runtime.dispatchRequest('POST','/desktop/pair',{...options,prepareHue:true});
 assert.deepEqual(prepared,{lightCount:1});
 assert.equal(paired,0);
 assert.equal(uploaded,undefined);
 lights.push({id:plugId,type:'light',owner:{rtype:'device',rid:ownerId},metadata:{name:'Koffie',archetype:'bulb'},on:{on:false}});
 candidate.firmware='0.3.234';
 await assert.rejects(pair(),/0.3.235/);
 assert.equal(paired,0);
 candidate.firmware=info.firmware;
 const details={address:network.address,mac,code:options.code,starter:'hue'};
 if(usb)await assert.rejects(panels.pairFromUsb(details),/already has a controller/);
 const result=usb?await panels.pairFromUsb({...details,unpaired:true}):await pair();
 assert.equal(paired,1);assert.equal(result.starterPlaced,true);assert.ok(uploaded.length);
 assert.equal(bridgeReads,1);
 let offset=1;
 while(offset+7<=uploaded.length&&uploaded[offset]!==11)offset+=7+uploaded.readUInt32LE(offset+3);
 assert.equal(uploaded[offset],11);
 const clock=uploaded.subarray(offset+7);
 assert.equal(clock.readInt16LE(6),-300);
 assert.equal(clock.readInt16LE(11+clock[1]+4),-240);
 const applied=runtime.data.nativeApplied[id],panel=applied.state.panels.find(panel=>panel.id===id);
 assert.deepEqual(panel.barSlots,[1,3]);
 const home=panel.pages[0],lighting=panel.pages.find(page=>page.devices?.[0]?.name==='Keuken');
 const elements=applied.state.screens.find(s=>s.id===home.screen).elements;
 assert.ok(elements.some(e=>e.source==='studio-system|date-day'));
 assert.ok(elements.some(e=>e.source==='studio-system|time'));
 assert.ok(Object.values(home.navigation).some(item=>item.page===lighting.id));
 const Pages=require('../vendor/studio/settings/device-pages');
 const forecast=applied.state.pageTemplates.find(template=>template.kind==='weather');
 assert.equal(forecast.forecast.id,'studio-open-meteo:52.29,6.15');
 assert.equal(forecast.radar.id,'studio-buienradar-gps:52.29,6.15');
 assert.equal(Pages.resolve(applied.state,lighting.templateId).kind,'lamp');
 assert.ok(applied.values.some(value=>value.source===lighting.devices[0].status));
 assert.equal(runtime.data.homeyConnection.controllerId,'unchanged');
 assert.equal(writes.length,0);
 panels.native.serial=(_id,fn)=>fn();
 panels.native.readDesign=async()=>Buffer.from('89abcdef','hex');
 const input=Buffer.alloc(13);
 input[0]=panel.pages.indexOf(lighting)+1;
 input[1]=Pages.lampKeys(panel)[0];
 input[2]=19;
 await panels.handleInput(id,input);
 await panels.handleInput(id,input);
 assert.deepEqual(writes,[{id:lampId,body:{on:{on:false}}}]);
 const plugs=panel.pages.find(page=>page.id==='plugs-'+id);
 assert.deepEqual(lighting.devices.map(d=>d.name),['Keuken']);
 assert.deepEqual(plugs.devices.map(d=>d.name),['Koffie']);
 assert.ok(Object.values(home.navigation).some(item=>item.page===plugs.id));
 assert.ok(applied.values.some(value=>value.source===plugs.devices[0].status));
 input[0]=panel.pages.indexOf(plugs)+1;
 input[1]=Pages.layout(panel).select[0];
 input[2]=Pages.overviewShortcuts.primary;
 input[3]=1;
 await panels.handleInput(id,input);
 await panels.handleInput(id,input);
 assert.deepEqual(writes[1],{id:plugId,body:{on:{on:true}}});
 lights[1].on.on=true;
 input[3]=2;
 await panels.handleInput(id,input);
 assert.deepEqual(writes[2],{id:plugId,body:{on:{on:false}}});
 const rooms=panel.pages.find(page=>page.id==='rooms-'+id);
 assert.deepEqual(rooms.devices.map(d=>d.name),['Beneden']);
 assert.ok(Object.values(home.navigation).some(item=>item.page===rooms.id));
 assert.equal(Pages.resolve(applied.state,rooms.templateId).deviceType,'room');
 assert.ok(applied.values.some(value=>value.source===rooms.devices[0].status));
 input[0]=panel.pages.indexOf(rooms)+1;
 input[3]=3;
 await panels.handleInput(id,input);
 assert.deepEqual(writes[3],{id:groupId,grouped:true,body:{on:{on:false}}});
 assert.equal(writes.length,4);
 const standbyZones=[];
 panels.native.syncStandbyClock=async(target,_firmware,_date,timeZone)=>{
  assert.equal(target,id);
  standbyZones.push(timeZone);
 };
 await panels.liveValues.refreshStandbyClocks(id);
 assert.deepEqual(standbyZones,[]);
 applied.ntpClock=false;
 await panels.liveValues.refreshStandbyClocks(id);
 assert.deepEqual(standbyZones,['America/New_York']);
 if(usb){
  delete runtime.data.nativeApplied[id];
  delete runtime.data.applied[id];
  uploaded=undefined;
  const repeated=await panels.pairFromUsb({...details,unpaired:true});
  assert.equal(repeated.starterPlaced,true);
  assert.ok(uploaded?.length);
  assert.equal(runtime.data.state.panels.filter(item=>item.id===id).length,1);
  uploaded=undefined;
  panels.native.read=async()=>({info,designSize:350,designToken:'89abcdef'});
  await panels.pairFromUsb({...details,unpaired:true});
  assert.equal(uploaded,undefined);
 }
});

/** History alone never makes a transferred or disconnected panel a live scan result. */
test('Desktop distinguishes a ready panel from stale history and an authenticated local panel',async t=>{
 const runtime=new Runtime(temp(t));
 const id='112233',address='192.168.1.23';
 const panels=new Panels(runtime,{requestJson:async()=>null});
 panels.data.panels[id]={id,address,name:'Old',mac:identity.mac,kind:'studio',homeyControllerId:'test'};
 const inspect=()=>panels.connection.inspect(address);
 await assert.rejects(inspect(),/No Button/);
 let connected=false;
 panels.httpPanels={selected:key=>key===id,status:()=>({connected})};
 await assert.rejects(inspect(),/No Button/);
 connected=true;
 assert.equal((await inspect()).pairingReady,false);
 panels.connection.requestJson=async url=>url.endsWith('/studio/pair')?{...setup,id,mac:identity.mac}:null;
 const fresh=await inspect();
 assert.equal(fresh.pairingReady,true);
 assert.equal(fresh.firmware,setup.firmware);
});

test('Desktop verifies broadcast replies across the selected /22 before nearby probes',async t=>{
 const host='192.168.2.105',address='192.168.1.69';
 t.mock.method(os,'networkInterfaces',()=>({en0:[{family:'IPv4',address:host,netmask:'255.255.252.0'}]}));
 const socket=new (require('node:events').EventEmitter)();
 socket.bind=(_port,_ip,ready)=>ready();
 socket.setBroadcast=()=>{};
 socket.close=()=>{};
 socket.send=(data,port,destination)=>{
  socket.destination=destination;
  const reply=Buffer.concat([Buffer.from('BP+HERE1'),data.subarray(8)]);
  for(const ip of [address,'192.168.4.3','192.168.1.7'])socket.emit('message',reply,{address:ip,port});
 };
 t.mock.method(require('node:dgram'),'createSocket',()=>socket);
 t.mock.method(require('bonjour-service').Bonjour.prototype,'find',()=>({stop(){}}));
 const runtime=new Runtime(temp(t));
 const calls=[];
 const panels=runtime.panels=new Panels(runtime,{requestJson:async url=>{
  calls.push(url);
  return url==='http://'+address+':8081/studio/pair'?{id:'112233',mac:identity.mac,...setup}:null;
 }});
 t.after(()=>panels.close());
 const job=await runtime.dispatch('POST','/desktop/discover',{localAddress:host});
 await panels.connection.scans.get(job.id).promise;
 const result=await runtime.dispatch('GET','/desktop/discover/'+job.id);
 assert.equal(socket.destination,'192.168.3.255');
 assert.equal(result.network,'192.168.0.0/22');
 assert.equal(result.checked,result.total);
 assert.deepEqual(result.results.map(panel=>panel.address),[address]);
 assert.equal(calls.filter(url=>url.includes(address+':8081')).length,1);
 assert.ok(!calls.some(url=>url.includes('192.168.4.3')||url.includes(address+'/config')));
 assert.deepEqual(runtime.data.hardware.panels,{});
});
