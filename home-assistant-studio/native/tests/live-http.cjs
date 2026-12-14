'use strict';
// Place designs through Home Assistant on a dedicated local panel simulator.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes,timingSafeEqual}=require('node:crypto');
const {createRequire}=require('node:module');
const path=require('node:path');
const fromStudio=createRequire(path.resolve(__dirname,'../../../standalone-studio/package.json'));
const {p256}=fromStudio('@noble/curves/nist.js');
const WebSocket=fromStudio('ws');
const {confirmationKeys}=fromStudio('./vendor/studio/lib/native/PairingSpake');
const {encode,decode}=fromStudio('./vendor/studio/lib/native/PanelHttp');
const {compileDesign}=fromStudio('./vendor/studio/lib/native/CompileDesign');
const layouts=fromStudio('./vendor/studio/settings/value-layouts');
const archiveCodec=fromStudio('./vendor/studio/lib/native/ConfigurationArchive');
const mqtt=fromStudio('./vendor/studio/settings/mqtt-model');
const {version}=require('../custom_components/buttonplus_studio/manifest.json');
const {bundledFirmware:homeyBundledFirmware}=fromStudio('./vendor/studio/settings/starter-design');
let bundledFirmware=homeyBundledFirmware;
let bundledVersion='0.3.'+bundledFirmware;
const HA=process.env.BUTTONPLUS_TEST_HA_URL||'http://127.0.0.1:8123';
const testPin=process.env.BUTTONPLUS_TEST_PIN==='1';
const testSources=process.env.BUTTONPLUS_TEST_EDITOR_SOURCES==='1';
const testStarter=process.env.BUTTONPLUS_TEST_STARTER==='1';
const testUsb=process.env.BUTTONPLUS_TEST_USB_ONBOARDING==='1';
const testFirmware=process.env.BUTTONPLUS_TEST_FIRMWARE==='1';
const testIcons=process.env.BUTTONPLUS_TEST_ICONS==='1';
const testHomeyIcons=process.env.BUTTONPLUS_TEST_HOMEY_ICONS==='1';
const testHomeyStarter=process.env.BUTTONPLUS_TEST_HOMEY_STARTER==='1';
const testExisting=process.env.BUTTONPLUS_TEST_EXISTING==='1';
let firmware=testPin?'0.3.299':testFirmware||testIcons?'0.3.235':testUsb?'0.3.214':testExisting?'0.3.195':'0.3.158';
let firmwareSlot=1, firmwareState=1, firmwareTransfers=0;
let expectedFirmwareUpload, rollbackFirmware=false;
const firmwareTrial=Buffer.from('ad0bc2d1','hex');
const ip=process.argv[2];
const session=JSON.parse(fs.readFileSync(process.argv[3]));
const panel=testPin?'0bac25':testIcons?'0bac23':testFirmware?'0bac22':testUsb?'0bac21':testHomeyStarter?'b12c34':'aabbcc';
const mac='02:00:00:'+panel.match(/.{2}/g).join(':');
const code='B7R4X';
const challenge=randomBytes(16).toString('hex');
const identity=Buffer.from('buttonplus-pair/v2/'+panel+'/'+challenge);
const order=p256.Point.CURVE().n;
const password=BigInt('0x'+createHash('sha256').update(identity).update('/'+code).digest('hex'))%order||1n;
const pkey=BigInt('0x'+Buffer.from(p256.utils.randomSecretKey()).toString('hex'));
const point=value=>typeof value==="string"?p256.Point.fromHex(value):p256.Point.fromBytes(value);
const M=point('02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f');
const N=point('03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49');
const sharedOffer=Buffer.from(p256.Point.BASE.multiply(pkey).add(N.multiply(password)).toBytes(false));
let peer, sessionKey, controller, sharedKey;
let active=Buffer.alloc(8), staged, archived=Buffer.alloc(0), lostCommitReply=false, pairingPosts=0;
let commandNonce=randomBytes(16).toString('hex'), eventNonce;
let callbackTail=Promise.resolve();
let iconArchive=Buffer.alloc(0);
const values=new Map();
const sign=(secret,data)=>createHmac('sha256',secret).update(data).digest();
const closeServers=()=>{peer?.terminate();pairing.close();commands.close();};
const binary=async request=>{
 const chunks=[];
 for await(const chunk of request)chunks.push(chunk);
 return Buffer.concat(chunks);
};
const post=(url,body)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

const controllerHost=()=>process.env.BUTTONPLUS_TEST_CALLBACK_HOST||controller.host;

function callbackUrl(){
 return `http://${controllerHost()}:${controller.port}/api/app/nl.tielemanbeheer.buttonplus.studio/studio/panel-http/${panel}`;
}

function event(route,payload){
 callbackTail=callbackTail.then(async()=>{
  const endpoint=callbackUrl();
  eventNonce??=(await (await fetch(endpoint)).json()).challenge;
  for(let attempt=0;attempt<2;attempt++){
   const message=encode(controller.token,'event',panel,eventNonce,route,payload);
   const response=await post(endpoint,{message});
   assert.equal(response.status,200,route+' callback HTTP status');
   const receipt=await response.json();
   eventNonce=receipt.challenge;
   if(!receipt.retry)return message;
  }
  assert.fail('Panel callback challenge was retried twice for '+route);
 });
 return callbackTail;
}

function connectActions(){
 return new Promise((resolve,reject)=>{
  peer=new WebSocket(`ws://${controllerHost()}:${controller.actionPort}/buttonplus/actions/v1/${panel}`);
  peer.on('error',reject);
  peer.on('message',frame=>{
   if(frame[0]===1){
    sessionKey=sign(sharedKey,Buffer.concat([Buffer.from('BP-ACTIONS/1 '+panel),frame.subarray(1)]));
    peer.send(Buffer.concat([Buffer.of(2),sign(sessionKey,Buffer.of(2))]));
   }else if(frame[0]===3){
    assert.deepEqual(frame.subarray(1),sign(sessionKey,Buffer.of(3)));
    resolve();
   }
  });
 });
}

async function emit(gesture,sequence){
 const payload=Buffer.alloc(11);
 payload.set([1,3,gesture]);
 payload.writeUInt32LE(173,3);
 payload.writeUInt32LE(sequence,7);
 const iv=randomBytes(12), type=Buffer.of(4);
 const cipher=createCipheriv('aes-256-gcm',sign(sessionKey,type),iv);
 cipher.setAAD(type);
 const frame=Buffer.concat([type,iv,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
 let timer;
 const ack=new Promise((resolve,reject)=>{
  timer=setTimeout(()=>reject(new Error('No action acknowledgement')),3000);
  peer.once('message',resolve);
 });
 try {
  peer.send(frame);
  assert.deepEqual(await ack,Buffer.concat([Buffer.of(5),sign(sessionKey,Buffer.concat([Buffer.of(5),frame]))]));
 } finally {
  clearTimeout(timer);
 }
}

function server(handler){
 return http.createServer((request,response)=>handler(request,response).catch(error=>{
  console.error('Panel simulator:',error.message);
  if(!response.headersSent)response.writeHead(403).end('{}');
 }));
}

function listen(server,port){
 return new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(port,ip,resolve);
 });
}

const pairing=server(async(req,res)=>{
 if(req.url!=='/studio/pair'){res.writeHead(404).end();return;}
 res.setHeader('Content-Type','application/json');
 if(req.method==='GET'){
  res.end(JSON.stringify({state:'ready',id:panel,mac,firmware,challenge,spake2:sharedOffer.toString('hex')}));
  return;
 }
 pairingPosts++;
 const data=await binary(req),client=data.subarray(0,65);
 const secret=point(client).subtract(M.multiply(password)).multiply(pkey).toBytes(false);
 const keys=confirmationKeys(Buffer.from('studio'),identity,client,sharedOffer,secret,Buffer.from(password.toString(16).padStart(64,'0'),'hex'));
 if(!timingSafeEqual(data.subarray(65,97),sign(keys.confirmation.subarray(0,16),sharedOffer))){
  res.writeHead(403).end('{}');
  return;
 }
 const decipher=createDecipheriv('aes-128-gcm',keys.encryption,data.subarray(97,109));
 decipher.setAAD(identity);decipher.setAuthTag(data.subarray(-16));
 controller=JSON.parse(Buffer.concat([decipher.update(data.subarray(109,-16)),decipher.final()]));
 assert.equal(controller.http,true);
 assert.equal(controller.port,testHomeyStarter?80:49880);
 assert.equal(controller.actionPort,49881);
 eventNonce=undefined;
 sharedKey=Buffer.from(controller.token,'hex');
 const confirmation=sign(keys.confirmation.subarray(16),client).toString('hex');
 if(!commands.listening)await listen(commands,8082);
 res.writeHead(202).end(JSON.stringify({confirmation}));
 await connectActions();
 const first=await event('probe/availability',Buffer.from('online:00000001'));
 const replay=await post(callbackUrl(),{message:first});
 assert.deepEqual(await replay.json(),{challenge:eventNonce,retry:true});
 const forged=await post(callbackUrl(),{message:first.slice(0,-1)+(first.endsWith('0')?'1':'0')});
 assert.equal(forged.status,testHomeyStarter?500:403);
});

const commands=server(async(req,res)=>{
 if(!sharedKey){res.writeHead(403).end();return;}
 if(req.url==='/buttonplus/v1/challenge'){
  res.end(commandNonce);
  return;
 }
 if(req.url==='/buttonplus/v1/upload'){
  const headers=req.headers;
  if(headers['x-bp-challenge']!==commandNonce){res.writeHead(409).end();return;}
  const kind=headers['x-bp-kind'];
  assert(['design','firmware'].includes(kind));
  const sealed=await binary(req),size=sealed.length-16,iv=headers['x-bp-iv'];
  const bound=`BP-BULK/1 ${panel}${commandNonce}.${kind}.${iv}.${size}`;
  assert.equal(headers['x-bp-authorization'],sign(sharedKey,Buffer.from(bound)).toString('hex'));
  const decipher=createDecipheriv('aes-256-gcm',sign(sharedKey,Buffer.from('BP-HTTP/2 encryption')),Buffer.from(iv,'hex'));
  decipher.setAuthTag(sealed.subarray(-16));
  const payload=Buffer.concat([decipher.update(sealed.subarray(0,-16)),decipher.final()]);
  if(kind==='firmware'){
   assert.equal(payload.subarray(5,9).toString(),'BPF1');
   assert.equal(payload.readUInt32LE(13),expectedFirmwareUpload??bundledFirmware);
   const image=payload.subarray(5+payload[4]);
   assert.equal(createHash('sha256').update(image).digest('hex'),payload.subarray(17,49).toString('hex'));
   firmwareTransfers++;
  }else{
   if(testStarter||testHomeyStarter){assert.equal(firmware,bundledVersion);assert.equal(firmwareState,1);}
   staged=payload;
  }
  commandNonce=randomBytes(16).toString('hex');
  res.writeHead(202,{'Content-Type':'application/json'}).end(JSON.stringify({challenge:commandNonce,bytes:size,receiveMs:8}));
  return;
 }
 if(req.url!=='/buttonplus/v1/command'){res.writeHead(404).end();return;}
 const incoming=await binary(req);
 const {route,bytes}=decode(controller.token,'command',panel,commandNonce,incoming.toString())||{};
 if(!route){res.writeHead(409).end();return;}
 commandNonce=randomBytes(16).toString('hex');
 res.writeHead(202).end(commandNonce);
 if(route==='probe/info/get')await event('probe/info/result',Buffer.from(JSON.stringify({
  requestId:JSON.parse(bytes).requestId,firmware,mac,appBytes:0x300000,
 })));
 if(route==='firmware/request'){
  const operation=bytes[0];
  if(operation===3){
   assert(firmwareTransfers>0);
   if(!rollbackFirmware){
    firmware=expectedFirmwareUpload?'0.3.'+expectedFirmwareUpload:bundledVersion;
    firmwareSlot=3-firmwareSlot;
    firmwareState=3;
   }
  }else if(operation===4){
   assert(bytes.subarray(5).equals(firmwareTrial));
   firmwareState=1;
  }
  const reply=Buffer.alloc(24);
  bytes.copy(reply,0,0,5);
  reply[6]=firmwareState;
  reply[7]=firmwareSlot;
  reply.writeUInt32LE(Number(firmware.split('.').at(-1)),8);
  firmwareTrial.copy(reply,12);
  await event('firmware/reply',reply);
 }
 if(route==='core/wifi/scan'){
  const networks=Buffer.from(JSON.stringify({networks:[{ssid:'ButtonPlus test',rssi:-45,secure:true}]}));
  await event('core/wifi/networks',Buffer.concat([bytes,networks]));
 }
 if(route==='core/config/get')await event('core/config/state',Buffer.alloc(65));
 if(route==='core/page/get')await event('core/page/state',Buffer.of(1,0));
 if(route==='core/rear-light/get')await event('core/rear-light/state',Buffer.of(0,0,0,0,0,0));
 if(route==='core/sleep/get')await event('core/sleep/state',Buffer.concat([bytes,Buffer.of(1,0,0,0)]));
 if(route==='core/switch-sync/get'){
  await event('core/switch-sync/state',Buffer.concat([Buffer.alloc(4),active.subarray(0,4),Buffer.of(1,0,1)]));
 }
 if(route==='core/hardware/get')await event('core/hardware/state',Buffer.of(1,0,2,1,1,testHomeyStarter?1:0));
 if(route==='core/design/get')await event('core/design/state',active);
 if(route==='core/design/archive/get'){
  const archive=bytes[0]===1?iconArchive:archived;
  const count=Buffer.alloc(4);count.writeUInt32LE(archive.length);
  const offset=bytes.readUInt32LE(5);
  await event('core/design/archive/state',Buffer.concat([bytes,count,archive.subarray(offset,offset+8179)]));
 }
 if(route==='core/design/commit'){
  assert(staged.subarray(0,4).equals(bytes));
  const wire=staged.subarray(4);
  for(let offset=1;offset<wire.length;){
   const length=wire.readUInt32LE(offset+3);
   if(wire[offset]===8)archived=wire.subarray(offset+7,offset+7+length);
   offset+=7+length;
  }
  bytes.copy(active);
  active.writeUInt32LE(wire.length,4);
  if(lostCommitReply)await event('core/design/ack',Buffer.concat([bytes,Buffer.of(0)]));
  lostCommitReply=true;
 }
 if(route==='core/pin/open'&&testPin){
  const Pin=fromStudio('./vendor/studio/lib/native/PinPrompt');
  const id=bytes.subarray(1,1+bytes[0]).toString();
  const codes=[{code:'012',name:'Matthijs'},'098765'];
  const heading='Alarm',instruction='Alarm uitschakelen';
  assert.deepEqual(bytes,Pin.request({id,title:heading,instruction,icon:'lock',seconds:2,codes,allowCancel:false,language:'en'}));
  await event('core/pin/ack',Buffer.concat([Buffer.of(0),Buffer.from(id)]));
  const result={accepted:4,expired:3}[id];
  assert(result);
  const name=result===4?'Matthijs':'';
  await event('core/pin/result',Buffer.concat([Buffer.of(255,result,id.length,name.length,heading.length),
    Buffer.from(id+name+heading)]));
 }
 if(route==='core/values/set'){
  const extended=bytes[0]===0;
  const sizeOffset=extended?3:1;
  const index=extended?bytes.readUInt16LE(1):bytes[0];
  assert.equal(bytes[sizeOffset],bytes.length-sizeOffset-1);
  values.set(index,bytes.subarray(sizeOffset+1).toString());
  await event('core/values/ack',Buffer.concat([bytes.subarray(0,sizeOffset),Buffer.of(0)]));
 }
});
async function apiAccess(){
 if(session.access_token)return session.access_token;
 const response=await fetch(HA+'/auth/token',{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:session.refresh_token,client_id:HA+'/'})});
 assert(response.ok);
 return (await response.json()).access_token;
}
async function client(access){
 let next=0;
 const pending=new Map(), listeners=new Map();
 const socket=new WebSocket(HA.replace('http','ws')+'/api/websocket');
 const ready=await new Promise((resolve,reject)=>{
  socket.once('error',reject);
  socket.on('message',data=>{
   const message=JSON.parse(data);
   if(message.type==='auth_required')socket.send(JSON.stringify({type:'auth',access_token:access}));
   if(message.type==='auth_ok')resolve(true);
   if(message.type==='auth_invalid')reject(new Error('HA login failed'));
   if(message.type==='event')listeners.get(message.id)?.(message.event.data);
   if(message.type==='result'&&pending.has(message.id)){
    const callback=pending.get(message.id);pending.delete(message.id);
    if(message.success)callback.resolve(message.result);else callback.reject(new Error(message.error.message));
   }
  });
 });
 assert(ready);
 return {
  close:()=>socket.close(),
  call:(method,route,body={})=>request({type:'buttonplus_studio/request',route,method,body}),
  devices:()=>request({type:'config/device_registry/list'}),
  subscribe:eventType=>{
   const outcomes=[];
   listeners.set(next+1,record=>outcomes.push(record));
   return request({type:'subscribe_events',event_type:eventType}).then(()=>outcomes);
  },
 };
 function request(message){
  return new Promise((resolve,reject)=>{
   const id=++next;
   const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Timed out on '+(message.route||message.type)));},55000);
   pending.set(id,{resolve:result=>{clearTimeout(timer);resolve(result);},reject:error=>{clearTimeout(timer);reject(error);}});
   socket.send(JSON.stringify({id,...message}));
  });
 }
}
function nativeBrowser(client) {
 const vm=require('node:vm'),handlers={},timers=new Set();
 const later=(callback,delay)=>{
  const timer=setTimeout(()=>{timers.delete(timer);return callback();},delay);
  timers.add(timer);
  return timer;
 };
 const cancel=timer=>{timers.delete(timer);clearTimeout(timer);};
 const parent={postMessage:({id,method,route,body})=>{
  client.call(method,route,body).then(
   result=>handlers.message({origin:'http://studio.test',source:parent,
    data:{channel:'buttonplus-native-response',id,result}}),
   error=>handlers.message({origin:'http://studio.test',source:parent,
    data:{channel:'buttonplus-native-response',id,error:error.message}}),
  );
 }};
 const window={buttonPlusCompiler:{compileDesign,validateState:fromStudio('./vendor/studio/lib/StudioCompiler').validateState,
  setCustomIcons:fromStudio('./vendor/studio/settings/icon-library').setCustom}};
 const context={window,parent,location:{origin:'http://studio.test'},
  addEventListener:(name,handler)=>{handlers[name]=handler;},
  setTimeout:later,clearTimeout:cancel,structuredClone,crypto:require('node:crypto').webcrypto,btoa,console,
  DevicePages:fromStudio('./vendor/studio/settings/device-pages'),
  StarterDesign:fromStudio('./vendor/studio/settings/starter-design'),
  StudioLanguage:fromStudio('./vendor/studio/settings/studio-language'),MqttModel:mqtt};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../frontend/native-browser.js'),'utf8'),context);
 return {...window.desktopStudio,close:()=>{for(const timer of timers)cancel(timer);}};
}
function liveHomey(){
 const cli=process.env.BUTTONPLUS_TEST_HOMEY_CLI;
 assert(cli,'Set BUTTONPLUS_TEST_HOMEY_CLI to the Homey CLI');
 const run=require('node:util').promisify(require('node:child_process').execFile);
 const json=async(...args)=>{
  const {stdout}=await run(cli,['api',...args,'--json'],{timeout:30000});
  return stdout.trim()?JSON.parse(stdout):null;
 };
 const Homey=fromStudio('./src/homey-connection.cjs');
 const data=JSON.parse(fs.readFileSync(path.join(require('node:os').homedir(),
  'Library/Application Support/Button+ Studio Desktop/studio.json')));
 const runtime={data,persist(){}};
 runtime.homey=new Homey(runtime);
 return {runtime,run,json,bundle:'nl.tielemanbeheer.buttonplus.studio'};
}
function checkStarterPages(state,panel) {
 assert.equal(panel.pages[0].id,'home-'+panel.id);
 for(const page of panel.pages.slice(1)){
  const template=state.pageTemplates.find(item=>item.id===page.templateId);
  if(/^(media|lamp|heat)-/.test(page.id))assert(page.devices?.length,page.id);
  if(page.id==='weather-'+panel.id)assert.equal(template?.kind,'weather');
  if(page.id==='energy-'+panel.id)assert.equal(template?.kind,'energy');
 }
}
async function homeyStarter() {
 const {runtime,json,bundle}=liveHomey(),homey=runtime.homey;
 const prior=await homey.load(false,true);
 assert(!prior.state.panels.some(record=>record.id===panel));
 const pair=await json('drivers','create-pair-session','--body',JSON.stringify({
  type:'pair',driverId:'homey:app:'+bundle+':panel_hardware',
 }));
 try{
  const device=await json('raw','-X','POST','--path','/api/manager/drivers/pairsession/'+pair.id+'/emit',
   '--body',JSON.stringify({event:'manual_connection',data:{ip,code}}));
  assert.equal(device.data.id,panel);
  await json('drivers','create-pair-session-device','--id',pair.id,'--body',
   JSON.stringify({...device,name:'Button+ starter test simulator'}));
  for(let attempt=0;attempt<60&&!archived.length;attempt++)await new Promise(resolve=>setTimeout(resolve,1000));
  assert(archived.length>45,'Homey did not place the initial layout');
  await until(async()=>(await homey.call('GET','/studio/controller/panels'))
   .some(record=>record.id===panel&&record.token===active.subarray(0,4).toString('hex')));
  const archive=archiveCodec.decode(archived);
  assert.equal(archive.controller.kind,'homey');
  assert.equal(archive.revision,1);
  assert.equal(firmwareTransfers,1);
  assert.equal(firmware,bundledVersion);
  const target=archive.state.panels[0];
  checkStarterPages(archive.state,target);
  const desktop=await homey.load(false,true);
  const shown=desktop.state.panels.find(p=>p.id===panel);
  assert(shown);
  assert.deepEqual(shown.pages.map(p=>p.name),target.pages.map(p=>p.name));
  assert(shown.pages.some(p=>p.devices?.length));
  console.log('Homey first: blank panel received '+shown.pages.length+' pages and '+
   shown.pages.reduce((sum,p)=>sum+(p.devices?.length||0),0)+' configured items. Desktop read the same Homey design.');
 }finally{
  await json('drivers','delete-pair-session','--id',pair.id).catch(()=>{});
  const simulatorId=await json('devices','get-devices','--jq',
   '[.[] | select(.data.id=="'+panel+'" and .name=="Button+ starter test simulator") | .id] | if length==1 then .[0] else null end');
  if(simulatorId)await json('devices','delete-device','--id',simulatorId);
  const latest=await homey.load(false,true);
  if(latest.state.panels.some(record=>record.id===panel)){
   await homey.call('POST','/studio/panel/remove',{panelId:panel,expectedRevision:latest.syncRevision});
   const after=await homey.load(false,true);
   const created=item=>item.id.startsWith('starter-'+panel+'-');
   after.state.screens=after.state.screens.filter(item=>!created(item));
   after.state.modules=after.state.modules.filter(item=>!created(item));
   after.state.pageTemplates=after.state.pageTemplates?.filter(item=>!created(item));
   await homey.call('POST','/studio/state',{state:after.state,expectedRevision:after.syncRevision});
  }
 }
}
async function checkHomeyRejectsLinkedPanel(ha,access) {
 const cli=process.env.BUTTONPLUS_TEST_HOMEY_CLI;
 if(!cli)return;
 const {execFile}=require('node:child_process');
 const {promisify}=require('node:util');
 const run=promisify(execFile);
 const call=async(manager,operation,...args)=>{
  const {stdout}=await run(cli,['api',manager,operation,'--json',...args],{timeout:20000});
  return stdout.trim()?JSON.parse(stdout):null;
 };
 const Homey=fromStudio('./src/homey-connection.cjs');
 const {linkHomeAssistant}=fromStudio('./src/home-assistant-link.cjs');
 const data=JSON.parse(fs.readFileSync(path.join(require('node:os').homedir(),
  'Library/Application Support/Button+ Studio Desktop/studio.json')));
 const runtime={data,persist(){}};
 runtime.homey=new Homey(runtime);
 const homeyBundle='nl.tielemanbeheer.buttonplus.studio';
 const prior=await call('apps','get-app-setting','--id',homeyBundle,'--name','studioLinkedHaPanels');
 let pair;
 try{
  const linked=await linkHomeAssistant(runtime,{url:HA,token:access});
  assert(linked.panels.some(row=>row.id===panel));
  pair=await call('drivers','create-pair-session','--body',JSON.stringify({
   type:'pair',driverId:'homey:app:'+homeyBundle+':panel_hardware',
  }));
  const before=pairingPosts,token=active.subarray(0,4).toString('hex');
  const attempt=run(cli,['api','raw','--json','-X','POST','--path',
   '/api/manager/drivers/pairsession/'+pair.id+'/emit','--body',JSON.stringify({
    event:'manual_connection',data:{ip,code},
   })],{timeout:20000});
  await assert.rejects(attempt,error=>{
   const detail=[error.stdout,error.stderr,error.message].join(' ');
   assert.match(detail,/beheerd door Home Assistant|managed by Home Assistant/i);
   return true;
  });
  assert.equal(pairingPosts,before);
  const after=(await ha.call('POST','/ha/controller/link',{panels:[]})).panels.find(row=>row.id===panel);
  assert.equal(after.token,token);
  console.log('Homey refused the Home Assistant panel before sending a pairing offer. The active token stayed the same.');
 }finally{
  if(pair?.id)await call('drivers','delete-pair-session','--id',pair.id).catch(()=>{});
  await runtime.homey.call('POST','/studio/controller/linked-ha',{ids:Array.isArray(prior)?prior:[]});
 }
}
async function until(check) {
 for(let retry=0;retry<280;retry++){
  if(await check())return;
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 throw new Error('Timed out waiting for simulated panel effect.');
}
async function usbOnboarding(client){
 const {parseHomeAssistantSetup,claimHomeAssistantSetup,installHomeAssistantPanel}=fromStudio('./src/home-assistant-usb.cjs');
 assert.equal(await client.call('GET','/desktop/version'),version);
 const original=await client.call('GET','/studio/editor');
 assert(!original.state.panels.some(item=>item.id===panel),'USB simulation ID is already in use');
 const issue=async()=>{
  const {id,key}=await client.call('POST','/ha/usb-setup');
  const link=new URL('buttonplus-studio://home-assistant/setup#'+Buffer.from(HA).toString('base64url')+'.'+id+'.'+key);
  return parseHomeAssistantSetup(link);
 };
 const details={address:ip,mac,code};
 const wrongMac='04'+mac.slice(2);
 try{
  const {address:controllerAddress}=await client.call('GET','/studio/controller/identity');
  const found=await client.call('GET','/ha/discover-panels');
  assert(Array.isArray(found.panels));
  // Discovery excludes the controller's address. The simulator can share that address on Docker hosts.
  if(ip===controllerAddress)assert(!found.panels.some(item=>item.address===controllerAddress));
  else assert(found.panels.some(item=>item.id===panel&&item.mac===mac&&item.address===ip));
  const grant=await issue();
  await assert.rejects(installHomeAssistantPanel(grant,details),/installatie opnieuw/);
  const forged={...grant,key:randomBytes(32)};
  await assert.rejects(claimHomeAssistantSetup(forged),/refused/);
  await claimHomeAssistantSetup(grant);
  await assert.rejects(installHomeAssistantPanel(grant,{...details,mac:wrongMac}),/ander Button/);
  assert.equal(pairingPosts,0);
  assert.deepEqual(await installHomeAssistantPanel(grant,details),{homeAssistant:true,id:panel});
  assert.deepEqual(await installHomeAssistantPanel(grant,details),{homeAssistant:true,id:panel});
  await assert.rejects(installHomeAssistantPanel(grant,{...details,mac:wrongMac}),/al gebruikt/);
  assert.equal(pairingPosts,1,'an acknowledged grant must not pair twice');
  const second=await issue();
  await claimHomeAssistantSetup(second);
  await assert.rejects(installHomeAssistantPanel(second,{...details,mac:wrongMac}),/ander Button/);
  assert.equal(pairingPosts,1);
  assert.deepEqual(await installHomeAssistantPanel(second,details),{homeAssistant:true,id:panel});
  assert.equal(pairingPosts,2,'a fresh grant can repair the same panel after checking its identity');
  const result=await client.call('GET','/studio/editor');
  assert(result.state.panels.some(item=>item.id===panel));
  assert(result.configuration.panels.some(item=>item.id===panel&&item.available&&item.transport==='http'));
  const registered=devices=>devices.some(device=>device.identifiers.some(
   ([domain,id])=>domain==='buttonplus_studio'&&id===panel));
  assert(registered(await client.devices()));
  const wifi=(action,fields={})=>client.call('POST','/studio/panel-transport',{id:panel,action,...fields});
  assert.deepEqual(await wifi('wifi-status'),{status:'idle'});
  await assert.rejects(wifi('wifi-change',{ssid:'ButtonPlus test',password:'x'.repeat(5)}),/Controleer de wifi/);
  assert.deepEqual(await wifi('wifi-status'),{status:'idle'});
  assert.deepEqual(await wifi('wifi-scan'),{status:'pending'});
  await until(async()=>(await wifi('wifi-status')).status==='succeeded');
  assert.deepEqual(await wifi('wifi-status'),{
   status:'succeeded',networks:[{ssid:'ButtonPlus test',rssi:-45,secure:true}],
  });
  eventNonce=undefined;
  const repair=await client.call('POST','/studio/panel-transport',{action:'pair',id:panel,address:ip,code});
  assert.equal(repair.available,true);
  assert.equal(pairingPosts,3);
  const repaired=await client.call('GET','/studio/editor');
  assert(registered(await client.devices()));
  await client.call('POST','/studio/panel/remove',{panelId:panel,expectedRevision:repaired.syncRevision});
  assert(!registered(await client.devices()));
  // A fresh panel has no command listener until it accepts a controller.
  await new Promise((resolve,reject)=>commands.close(error=>error?reject(error):resolve()));
  eventNonce=undefined;
  const manual=await client.call('POST','/desktop/pair',{address:ip,code,confirmStandalone:true});
  assert(manual.configuration.panels.some(item=>item.id===panel&&item.available));
  assert.equal(pairingPosts,4);
  console.log('Docker Home Assistant: discovery response, USB registration, wifi validation and scan, re-pairing, registry cleanup and manual pairing passed.');
 }finally{
  const current=await client.call('GET','/studio/editor');
  if(current.state.panels.some(item=>item.id===panel))
   await client.call('POST','/studio/panel/remove',{panelId:panel,expectedRevision:current.syncRevision});
 }
}
// Update only the temporary simulator through the deployed Home Assistant routes.
async function firmwareMaintenance(client){
 assert.equal(await client.call('GET','/desktop/version'),version);
 const editor=await client.call('GET','/studio/editor');
 assert(!editor.state.panels.some(item=>item.id===panel),'Firmware simulation ID is already in use');
 const request=(action,body={})=>client.call('POST','/studio/firmware/releases',{panelId:panel,action,...body});
 const status=operation=>client.call('GET','/studio/firmware/status/'+operation);
 const start=operationId=>client.call('POST','/studio/firmware/start',{operationId});
 // The first heartbeat also queries panel status on the same connection.
 const whenIdle=async action=>{
  let result;
  await until(async()=>{
   try{
    result=await action();
    return true;
   }catch(error){
    if(!/Er loopt al een paneelbewerking|klaar zijn met de vorige bewerking/.test(error.message))throw error;
    return false;
   }
  });
  return result;
 };
 const wait=async read=>{
  let job;
  await until(async()=>{
   job=await read();
   return ['succeeded','failed'].includes(job.status);
  });
  return job;
 };
 try{
  await client.call('POST','/desktop/pair',{address:ip,code,name:'Firmwaretests simulator',confirmStandalone:true});
  const releases=await request('state');
  assert.equal(releases.installed,'0.3.235');
  assert.equal(releases.paired,true);
  assert(!('token' in releases));
  const plan=await whenIdle(()=>request('upgrade-plan'));
  assert.equal(plan.requiresBackup,false);
  assert.equal(plan.migration,false);

  expectedFirmwareUpload=240;
  const file=fs.readFileSync(path.join(__dirname,'../custom_components/buttonplus_studio/upgrade-firmware/Studio-0.3.240.bpf'));
  for(const shouldRollback of [true,false]){
   const operationId=shouldRollback?'ha-firmware-rollback':'ha-firmware-retry';
   const upload=async(offset,end)=>client.call('POST','/studio/firmware/upload',{
    operationId,panelId:panel,size:file.length,offset,chunk:file.subarray(offset,end).toString('base64'),
   });
   rollbackFirmware=shouldRollback;
   const first=await upload(0,24576);
   assert.deepEqual(await upload(0,24576),first);
   assert.deepEqual(await status(operationId),first);
   await assert.rejects(start(operationId),/nog niet volledig/);
   for(let offset=first.offset;offset<file.length;){
    ({offset}=await upload(offset,offset+24576));
   }
   assert.equal((await whenIdle(()=>start(operationId))).status,'running');
   const job=await wait(()=>status(operationId));
   if(shouldRollback){
    assert.equal(job.status,'failed');
    assert.match(job.error,/0\.3\.235 is actief/);
    assert.equal((await request('state')).installed,'0.3.235');
   }else{
    assert.equal(job.status,'succeeded',job.error);
    assert.deepEqual(job.result,{firmware:'0.3.240',slot:'app2'});
    assert.equal((await request('state')).installed,'0.3.240');
   }
  }
  assert.equal(firmwareTransfers,2);
  expectedFirmwareUpload=Number(plan.version.split('.').at(-1));
  const upgrade=await whenIdle(()=>request('upgrade-start'));
  assert.equal(upgrade.started,true);
  const completed=await wait(()=>request('upgrade-status',{operationId:upgrade.operationId}));
  assert.equal(completed.status,'succeeded',completed.error);
  assert.deepEqual(completed.result,{firmware:plan.version,slot:'app1'});
  assert.equal(firmwareTransfers,3);
  assert.equal((await request('state')).installed,plan.version);
  console.log('HA firmware: exact chunk retry, incomplete upload, rollback, successful retry and bundled upgrade confirmed.');
 }finally{
  const current=await client.call('GET','/studio/editor');
  if(current.state.panels.some(item=>item.id===panel))
   await client.call('POST','/studio/panel/remove',{panelId:panel,expectedRevision:current.syncRevision});
 }
}

// Compare synthetic source data through the existing routes without pairing a panel.
async function editorSources(client,access){
 const entity='sensor.buttonplus_editor_test_grid';
 const source='ha-entity:'+entity+'|measure_power.'+entity;
 const attributes={friendly_name:'Button+ editor testvermogen',device_class:'power',unit_of_measurement:'W'};
 const url=HA+'/api/states/'+entity;
 const headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const term=encodeURIComponent(JSON.stringify([[source,1,0]]));
 const solar='power:'+encodeURIComponent(JSON.stringify([source]));
 const capability=(devices,id,cap)=>devices.find(device=>device.id===id)?.capabilities.find(item=>item.id===cap);
 const preview=()=>client.call('POST','/studio/live/values',{
  sources:[source,'studio-solar|'+solar,'studio-energy-flow|power:'+term,'studio-energy-flow|direction:'+term],
 });
 const set=async state=>{
  const result=await fetch(url,{headers,method:'POST',body:JSON.stringify({state,attributes})});
  assert(result.ok);
 };
 assert.equal((await fetch(url,{headers})).status,404);
 try{
  await set('750');
  const catalogue=await client.call('GET','/studio/editor/catalogue');
  const starter=await client.call('GET','/ha/starter/catalogue');
  const liveCatalogue=await client.call('GET','/studio/live');
  assert.equal(catalogue.selectiveLive,true);
  assert.equal(liveCatalogue.nativeHomeAssistant,true);
  const names=device=>device.id==='ha-entity:'+entity;
  const editorDevice=catalogue.devices.find(names);
  const starterDevice=starter.devices.find(names);
  assert(editorDevice&&starterDevice,'The temporary HA sensor must appear in both catalogues');
  const read=async expected=>{
   const {devices}=await preview();
   const live=capability(devices,'ha-entity:'+entity,'measure_power.'+entity);
   const pv=capability(devices,'studio-solar',solar);
   const flow=capability(devices,'studio-energy-flow','power:'+term);
   const direction=capability(devices,'studio-energy-flow','direction:'+term);
   assert.equal(live?.value,expected);
   assert.equal(pv?.value,Math.max(0,expected));
   assert.equal(flow?.value,Math.abs(expected));
   assert.equal(direction?.value,expected<0?'out':'in');
   return [live,pv,flow,direction];
  };
  const initial=await read(750);
  await set('-425');
  const updated=await read(-425);
  console.log(JSON.stringify({editorDevice,starterDevice,initial,updated}));
 }finally{
  const result=await fetch(url,{headers,method:'DELETE'});
  assert(result.ok);
 }
}

// Upload and recover temporary artwork through the normal HA Studio routes.
async function customIconLibrary(client){
 assert.equal(await client.call('GET','/desktop/version'),version);
 const editor=await client.call('GET','/studio/editor');
 assert(!editor.state.panels.some(item=>item.id===panel),'Icon simulation ID is already in use');
 const icon=(name,path)=>{
  const svg='<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  return {name,svg,id:'custom-'+createHash('sha256').update(svg).digest('hex')};
 };
 const uploaded=icon('HA test icoon upload','M4 3h13v9H4z');
 const recovered=icon('HA test icoon paneel','M6 4h11v13H6z');
 const baseline=new Set(editor.customIcons.map(entry=>entry.id));
 const temporary=new Set([uploaded.id,recovered.id]);
 assert([...temporary].every(id=>!baseline.has(id)),'Test icon ID already exists');
 const icons=(action,body)=>client.call('POST','/studio/icons/'+action,body);
 try{
  await assert.rejects(icons('upload',{name:'HA afkeurtest',svg:'<svg><image/></svg>'}),/actieve SVG/);
  const result=await icons('upload',{name:uploaded.name,svg:uploaded.svg});
  assert.equal(result.added,1);
  assert.equal(result.id,uploaded.id);
  assert.deepEqual(result.icons.find(item=>item.id===uploaded.id),uploaded);
  assert.equal((await icons('upload',{name:uploaded.name,svg:uploaded.svg})).added,0);
  await client.call('POST','/desktop/pair',{address:ip,code,name:'Icoontest simulator',confirmStandalone:true});
  const name=Buffer.from(recovered.name);
  const record=Buffer.concat([Buffer.from(recovered.id.slice(7),'hex'),Buffer.of(name.length),name,
   Buffer.from(recovered.svg),Buffer.of(0)]);
  const size=Buffer.alloc(4);
  size.writeUInt32LE(record.length);
  iconArchive=Buffer.concat([size,record]);
  const sync=await icons('sync',{panelId:panel});
  assert.equal(sync.read,1);
  assert.equal(sync.added,1);
  assert.deepEqual(sync.icons.find(item=>item.id===recovered.id),recovered);
  const retry=await icons('sync',{panelId:panel});
  assert.equal(retry.read,1);
  assert.equal(retry.added,0);
  console.log('HA custom icons: SVG validation, upload, exact retry and authenticated local archive recovery passed.');

  if(testHomeyIcons){
   const panels=await client.call('GET','/studio/controller/peer-workspaces');
   const homey=panels.find(entry=>entry.name==='Panel 1')||panels[0];
   assert(homey?.peerId,'A linked Homey panel is required for the Homey test');
   const shared=await icons('sync',{panelId:homey.id,peerId:homey.peerId});
   assert(Number.isInteger(shared.read)&&shared.read>=0);
   if(shared.added)for(const entry of shared.icons.slice(-shared.added))temporary.add(entry.id);
   console.log('HA custom icons: connected Homey panel archive read '+shared.read+' icons.');
  }
 }finally{
  const open=await client.call('GET','/studio/editor');
  for(const entry of open.customIcons)
   if(temporary.has(entry.id)&&!baseline.has(entry.id))await icons('remove',{id:entry.id});
  if(open.state.panels.some(item=>item.id===panel))
   await client.call('POST','/studio/panel/remove',{panelId:panel,expectedRevision:open.syncRevision});
  const cleaned=await client.call('GET','/studio/editor');
  assert(!cleaned.state.panels.some(item=>item.id===panel));
  assert(cleaned.customIcons.every(entry=>!temporary.has(entry.id)||baseline.has(entry.id)));
  for(const id of baseline)assert(cleaned.customIcons.some(entry=>entry.id===id));
 }
}

const sensors={
 'sensor.buttonplus_test_solar':{friendly_name:'Studio test solar',device_class:'power',unit_of_measurement:'W'},
 'sensor.buttonplus_test_load':{friendly_name:'Studio test load',device_class:'power',unit_of_measurement:'W'},
 'climate.buttonplus_test_thermostat':{friendly_name:'Studio test climate',current_temperature:20.5,temperature:22,hvac_action:'heating'},
 'cover.buttonplus_test_curtain':{friendly_name:'Studio test curtain',current_position:70},
 'sensor.buttonplus_test_co2':{friendly_name:'Studio test CO₂',device_class:'carbon_dioxide',unit_of_measurement:'ppm'},
 'media_player.buttonplus_test_player':{friendly_name:'Studio test player',media_title:'Studio track',media_artist:'Studio',
  media_position:45,media_duration:180},
};
const initial=['725','-350','heat','closing','875','playing'];
const ids=['thermostat','energy-flow','shade-position','air-quality','now-playing'].map(name=>'ha-http-'+name);
const moduleId='ha-http-action';

/** Verifies the integration action and emitted events through real HA and secured HTTP. */
async function pinPrompts(client,access){
 await client.call('POST','/desktop/pair',{address:ip,code,name:'PIN test simulator',confirmStandalone:true});
 const outcomes=await client.subscribe('buttonplus_studio_pin_prompt_result');
 const audit=await client.subscribe('logbook_entry');
 const headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const service=async(request_id,codes)=>fetch(HA+'/api/services/buttonplus_studio/open_pin_prompt',{
  method:'POST',headers,body:JSON.stringify({panel_id:panel,request_id,title:'Alarm',instruction:'Alarm uitschakelen',allow_cancel:false,icon:'lock',seconds:2,codes}),
 });
 assert(!(await service('invalid',[1234])).ok);
 for(const outcome of ['accepted','expired']){
  const response=await service(outcome,[{code:'012',name:'Matthijs'},'098765']);
  assert(response.ok,await response.text());
 }
 const start=Date.now();
 while(outcomes.length<2 && Date.now()-start<5000)await new Promise(resolve=>setTimeout(resolve,30));
 assert.deepEqual(outcomes,['accepted','expired'].map(outcome=>({
  panel_id:panel,request_id:outcome,outcome,name:outcome==='accepted'?'Matthijs':'',title:'Alarm',
 })));
 assert(audit.some(entry=>entry.domain==='buttonplus_studio'&&entry.message==='Matthijs → Alarm'));
 console.log('Home Assistant: PIN action, secured transport, correlated outcomes and audit passed.');
}

(async()=>{
 if(testSources){
  const access=await apiAccess(),sourcesClient=await client(access);
  try{await editorSources(sourcesClient,access);}finally{sourcesClient.close();}
  return;
 }
 await listen(pairing,8081);
 if(!testUsb&&!testFirmware&&!testIcons)await listen(commands,8082);
 if(testHomeyStarter){
  try{await homeyStarter();}finally{closeServers();}
  return;
 }
 const access=await apiAccess(),a=await client(access);
 if(testPin){
  try{await pinPrompts(a,access);}finally{a.close();closeServers();}
  return;
 }
 if(testUsb){
  try{await usbOnboarding(a);}finally{a.close();closeServers();}
  return;
 }
 if(testFirmware){
  try{await firmwareMaintenance(a);}finally{a.close();closeServers();}
  return;
 }
 if(testIcons){
  try{await customIconLibrary(a);}finally{a.close();closeServers();}
  return;
 }
 const b=await client(access);
 let browser;
 const stateUrl=id=>HA+'/api/states/'+id;
 const headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const write=async(id,state,attributes=sensors[id])=>{
  const response=await fetch(stateUrl(id),{method:'POST',headers,body:JSON.stringify({state,attributes})});
  assert(response.ok,id);
 };
 const entity='input_boolean.button_testschakelaar';
 const source=mqtt.encode({broker:'ha-api',topic:entity,type:'text',format:'plain',path:''});
 const action=payload=>mqtt.encode({broker:'ha-api',topic:entity,payload,event:'click'});
 const read=async()=>(await a.call('POST','/studio/mqtt/preview',{source})).value;
 const original=testStarter?null:await read();
 if(!testStarter)assert(['on','off'].includes(original));
 try{
  assert.equal(await a.call('GET','/desktop/version'),version);
  ({version:bundledVersion}=await a.call('GET','/desktop/firmware/bundled'));
  bundledFirmware=Number(bundledVersion.split('.').at(-1));
  const current=await a.call('GET','/studio/editor');
  assert(!current.state.panels.some(item=>item.id===panel),'Simulation ID is already in use');
  for(const id of Object.keys(sensors))assert.equal((await fetch(stateUrl(id),{headers})).status,404);
  try{
   await Promise.all(Object.keys(sensors).map((id,index)=>write(id,initial[index])));
   await assert.rejects(a.call('POST','/desktop/pair',{address:ip,code,name:'HTTP simulation'}),/Bevestig/);
   await assert.rejects(a.call('POST','/desktop/pair',{address:ip,code:'BAAAA',confirmStandalone:true}),/geweigerd/);
   const result=await a.call('POST','/desktop/pair',{address:ip,code,name:'HTTP simulation',confirmStandalone:true});
   assert(result.configuration.panels.some(item=>item.id===panel&&item.available&&item.transport==='http'));
   const other=await b.call('GET','/studio/editor');
   assert(other.state.panels.some(item=>item.id===panel));
   assert.equal(other.syncRevision,result.syncRevision);
   await assert.rejects(a.call('POST','/studio/state',{state:current.state,expectedRevision:current.syncRevision}),/elders gewijzigd/);
   if(testStarter){
    let originalToken,originalScreen,originalModule;
    if(testExisting){
     const edit=structuredClone(other.state);
     const target=edit.panels.find(p=>p.id===panel);
     originalScreen={id:'ha-http-preserved-screen',name:'Handmatig scherm',
      elements:[{type:'text',text:'Eigen ontwerp',x:5,y:6,width:88}]};
     originalModule={id:moduleId,name:'Handmatige knoppenbalk',left:'L',right:'R',actions:['none','none']};
     ids.push(originalScreen.id);
     edit.screens.push(originalScreen);
     edit.modules.push(originalModule);
     target.pages=[{id:'custom',name:'Eigen indeling',enabled:true,screen:originalScreen.id,modules:[moduleId]}];
     const {syncRevision}=await a.call('POST','/studio/state',{state:edit,expectedRevision:other.syncRevision});
     const inventory=await a.call('POST','/ha/hardware',{id:panel});
     const design=await compileDesign(edit,panel,inventory);
     const operationId='existing-'+randomBytes(4).toString('hex');
     await a.call('POST','/studio/deploy/start',{panelId:panel,operationId,wire:design.wire.toString('base64'),
      values:design.values,designToken:inventory.designToken,expectedRevision:syncRevision});
     await until(async()=>{
      const job=await a.call('GET','/studio/deploy/status/'+operationId);
      if(job.status==='failed')throw new Error(job.error);
      return job.status==='succeeded';
     });
     originalToken=active.subarray(0,4).toString('hex');
     firmware='0.3.158';
     await event('probe/availability',Buffer.from('online:00000002'));
     await until(async()=>(await a.call('GET','/studio/editor')).configuration.panels.find(p=>p.id===panel)?.firmware==='0.3.158');
    }
    browser=nativeBrowser(a);
    await browser.request('GET','/studio/editor');
    const completed=()=>archived.length>45&&active.subarray(0,4).toString('hex')!==originalToken&&firmware===bundledVersion;
    for(let attempt=0;attempt<110&&!completed();attempt++)await new Promise(resolve=>setTimeout(resolve,1000));
    assert(completed(),'Home Assistant did not place the initial layout after the OTA update');
    assert.equal(firmwareTransfers,1);
    const placed=archiveCodec.decode(archived);
    const pages=placed.state.panels[0].pages;
    checkStarterPages(placed.state,placed.state.panels[0]);
    assert(pages.find(p=>p.id.startsWith('media-')).devices.some(d=>d.name==='Studio test player'));
    await until(async()=>!(await a.call('GET','/studio/editor')).starterPanels.some(p=>p.id===panel));
    const token=active.subarray(0,4).toString('hex');
    const result=await a.call('POST','/ha/controller/link',{panels:[]});
    const controller=result.panels.find(row=>row.id===panel);
    assert.equal(controller.token,token);
    assert.equal(controller.controller,'home-assistant');
    assert.deepEqual(controller.pages.map(p=>p.name),pages.map(p=>p.name));
    assert.equal(archiveCodec.decode(archived).revision,testExisting?2:1);
    if(testExisting){
     const updated=(await a.call('GET','/studio/editor')).state;
     assert.deepEqual(updated.screens.find(s=>s.id===originalScreen.id),originalScreen);
     assert.deepEqual(updated.modules.find(m=>m.id===originalModule.id),originalModule);
    }
    const runtime={data:{hardware:{panels:{}}},persist(){}};
    const {linkHomeAssistant}=fromStudio('./src/home-assistant-link.cjs');
    const link=await linkHomeAssistant(runtime,{url:HA,token:access});
    assert(link.panels.some(p=>p.id===panel&&p.token===token));
    assert.equal(active.subarray(0,4).toString('hex'),token);
    await checkHomeyRejectsLinkedPanel(a,access);
    console.log(testExisting?
     'HA replaced the placed 0.3.158 design once after confirmation of '+bundledVersion+' and preserved the custom screen and button bar.':
     'HA first: confirmed '+bundledVersion+', populated the blank panel; Desktop read the placed design without a second commit.');
    return;
   }
   const {devices}=await a.call('GET','/studio/editor/catalogue');
   const readings=devices.flatMap(device=>device.capabilities.map(capability=>({
    value:device.id+'|'+capability.id,name:device.name,title:capability.title,capability,
   })));
   const fixture=(kind,id)=>readings.find(choice=>choice.capability.id===kind+'.'+id);
   const measured=fixture('measure_temperature','climate.buttonplus_test_thermostat');
   const target=fixture('target_temperature','climate.buttonplus_test_thermostat');
   const heating=fixture('heating_active','climate.buttonplus_test_thermostat');
   const solar=fixture('measure_power','sensor.buttonplus_test_solar');
   const load=fixture('measure_power','sensor.buttonplus_test_load');
   const curtain=fixture('windowcoverings_set','cover.buttonplus_test_curtain');
   const motion=fixture('windowcoverings_state','cover.buttonplus_test_curtain');
   const co2=fixture('measure_co2','sensor.buttonplus_test_co2');
   const track=fixture('media_title','media_player.buttonplus_test_player');
   const elapsed=fixture('media_position','media_player.buttonplus_test_player');
   const duration=fixture('media_duration','media_player.buttonplus_test_player');
   const fixtures=[
    ['thermostat',measured,{target,heating}],
    ['energy-flow',solar,{first:load}],
    ['shade-position',curtain,{motion}],
    ['air-quality',co2,{}],
    ['now-playing',track,{elapsed,duration}],
   ];
   const design=structuredClone(other.state);
   const physical=design.panels.find(item=>item.id===panel);
   physical.pages=fixtures.map(([kind,choice,sources],index)=>{
    const elements=layouts.elements(kind,choice,{sources});
    design.screens.push({id:ids[index],name:kind,elements});
    return {id:'page-'+index,name:kind,enabled:true,screen:ids[index],modules:[moduleId,'']};
   });
   design.modules.push({...design.modules[0],id:moduleId,name:'HTTP simulation module',actions:[action('turn_on'),'none'],
    doubleActions:[action('turn_off'),'none'],tripleActions:[action('toggle'),'none']});
   const {syncRevision}=await a.call('POST','/studio/state',{state:design,expectedRevision:other.syncRevision});
   const inventory=await a.call('POST','/ha/hardware',{id:panel});
   const compiled=await compileDesign(design,panel,inventory);
   const operationId='simulation-'+randomBytes(4).toString('hex');
   await a.call('POST','/studio/deploy/start',{panelId:panel,operationId,wire:compiled.wire.toString('base64'),
    values:compiled.values,designToken:inventory.designToken,expectedRevision:syncRevision});
   await until(async()=>{
    const result=await a.call('GET','/studio/deploy/status/'+operationId);
    if(result.status==='failed')throw new Error(result.error);
    if(result.status!=='succeeded')return false;
    assert(!result.result.state.panels.find(p=>p.id===panel).dirty);
    return true;
   });
   assert(staged.length>compiled.wire.length&&lostCommitReply);
   assert.equal(archiveCodec.decode(archived).panelId,panel);
   const readValue=(choice,predicate)=>values.get(compiled.values.find(entry=>entry.source===choice.value&&predicate(entry)).id);
   const text=entry=>entry.item;
   const sign=entry=>entry.valueMedia?.sign;
   const meter=style=>entry=>entry.valueMedia?.meter?.style===style;
   const expectedValues=[
    [measured,text,'20.5 °C'], [solar,text,'725 W'], [load,sign,'negative'],
    [curtain,meter('shade-position'),'8'], [co2,meter('air-quality'),'1'],
    [elapsed,meter('track-progress'),'2'], [elapsed,text,'0:45'], [track,text,'Studio track'],
   ];
   await until(async()=>values.size===compiled.values.length);
   for(const [choice,binding,expected] of expectedValues)
    assert.equal(readValue(choice,binding),expected,choice.capability.id);
   await write('sensor.buttonplus_test_load','410');
   await write('media_player.buttonplus_test_player','playing',{...sensors['media_player.buttonplus_test_player'],media_duration:90});
   await until(async()=>readValue(load,sign)==='positive'&&readValue(load,text)==='410 W'&&readValue(elapsed,meter('track-progress'))==='6');
   await write('sensor.buttonplus_test_load','unavailable');
   await until(async()=>readValue(load,sign)==='—'&&readValue(load,text)==='—');
   for(const [gesture,number,expected] of [[2,1,'on'],[3,2,'off'],[4,3,'on']]){
    await emit(gesture,number);
    await until(async()=>await read()===expected);
   }
   await emit(4,3);
   await new Promise(resolve=>setTimeout(resolve,150));
   assert.equal(await read(),'on');
   console.log('HTTP SPAKE2 pairing, signed callbacks, encrypted bulk, active-token verification after lost acknowledgement, five templates, live updates and action deduplication passed.');
  }finally{
   if(!testStarter)await a.call('POST','/studio/preview/action',{action:action('turn_'+original)});
   const newest=await a.call('GET','/studio/editor');
   if(newest.state.panels.some(item=>item.id===panel)){
    await a.call('POST','/studio/panel/remove',{panelId:panel,expectedRevision:newest.syncRevision});
    const remaining=await a.call('GET','/studio/editor');
    const starter=item=>item.id.startsWith('starter-'+panel+'-');
    remaining.state.screens=remaining.state.screens.filter(item=>!ids.includes(item.id)&&!starter(item));
    remaining.state.modules=remaining.state.modules.filter(item=>item.id!==moduleId&&!starter(item));
    if(remaining.state.pageTemplates)remaining.state.pageTemplates=remaining.state.pageTemplates.filter(item=>!starter(item));
    await a.call('POST','/studio/state',{state:remaining.state,expectedRevision:remaining.syncRevision});
   }
   await Promise.all(Object.keys(sensors).map(id=>fetch(stateUrl(id),{method:'DELETE',headers})));
  }
 }finally{browser?.close();a.close();b.close();closeServers();}
})().catch(error=>{console.error(error);closeServers();process.exitCode=1;});
