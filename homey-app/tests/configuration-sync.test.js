'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Archive=require('../lib/native/ConfigurationArchive'),Studio=require('../lib/Studio'),Bridge=require('../lib/StudioDesktopBridge');
const {Runtime,seed}=require('../../standalone-studio/src/runtime.cjs');const fetch=require('../lib/StudioFetch');
const http=require('node:http'),api=require('../api');
const {createCipheriv,randomBytes}=require('node:crypto');
const StudioRuntime=require('../lib/StudioRuntime');
function fixture(){const s=seed({demo:true});s.panels[0].id='a63fe4';return s;}
function controller(){const store=new Map([['studioState',fixture()]]),settings={get:k=>structuredClone(store.get(k)),set:(k,v)=>store.set(k,structuredClone(v))};const app={homey:{settings},runtime:{controllerId:'homey-test'}};const s=new Studio(app);app.studio=s;s.devices=()=>[];s.publication=()=>({hasApplied:false});s.configuration=()=>({panels:[],brokers:[]});s.bootstrap=async()=>({state:DesignStorage.draft(settings),syncRevision:s.sync.revision(),catalog:{devices:[],flows:[]},customIcons:[],configuration:s.configuration()});return s;}
test('Homey rejects pairing an existing Home Assistant workspace before provisioning',async t=>{
 const id='a63fe4',grant='1'.repeat(32),key=randomBytes(32);
 let offline=false,ownedPanelIds=[id,'a63fe6'],legacy=false,verified=false,inventoryReads=0;
 const server=http.createServer(async(req,res)=>{
  inventoryReads++;
  if(offline){res.writeHead(503).end();return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const requestNonce=Buffer.concat(chunks).subarray(0,12),nonce=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.concat([Buffer.from('buttonplus-studio-peer/v1/'+grant+'/response/'),requestNonce]));
  const payload=JSON.stringify({result:{
   panels:[{id,name:'Existing design',controller:'home-assistant'}],
   ...(legacy?{}:{ownedPanelIds}),
  }});
  res.end(Buffer.concat([nonce,cipher.update(payload),cipher.final(),cipher.getAuthTag()]));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const runtime=new StudioRuntime({homey:controller().homey});
 runtime.homey.settings.set('studioPanelWorkspacePeers',{'ha-test':{
  url:'http://127.0.0.1:'+server.address().port,outboundGrant:grant,outboundKey:key.toString('hex'),
 }});
 runtime.scheduleEditorCleanup=()=>{};
 runtime.panelConnection.httpPanels={async pair({verify}){
  await verify({id});
  verified=true;
  throw new Error('test stops before provisioning');
 }};
 await assert.rejects(runtime.pairPanel('192.0.2.21','ABCDE'),/beheerd door Home Assistant/);
 offline=true;
 await assert.rejects(runtime.pairPanel('192.0.2.21','ABCDE'),/beheerd door Home Assistant/);
 const peer=require('../lib/StudioPanelPeers');
 await assert.rejects(peer.checkPairingOwner(runtime.homey.settings,'a63fe6'),/beheerd door Home Assistant/);
 await assert.rejects(peer.checkPairingOwner(runtime.homey.settings,'a63fe5'),/paneeleigenaar niet controleren/);
 await peer.checkPairingOwner(runtime.homey.settings,'a63fe5',{verifiedUnpairedUsb:true});
 const readsBeforeUncachedPairing=inventoryReads;
 await peer.checkNewPanelOwner(runtime.homey.settings,'a63fe5',()=>true);
 await assert.rejects(peer.checkNewPanelOwner(runtime.homey.settings,'a63fe5',()=>false),/op het paneel/);
 assert.equal(inventoryReads,readsBeforeUncachedPairing);
 await assert.rejects(peer.checkNewPanelOwner(runtime.homey.settings,'a63fe6',
  ()=>assert.fail('Unavailable ownership cannot unlock pairing')),{code:'PANEL_OWNED_BY_HOME_ASSISTANT'});
 await assert.rejects(peer.checkPairingOwner(runtime.homey.settings,'a63fe6',{verifiedUnpairedUsb:true}),/beheerd door Home Assistant/);
 assert.equal(verified,false);
 offline=false;
 legacy=true;
 await assert.rejects(peer.checkPairingOwner(runtime.homey.settings,'a63fe5'),/paneeleigenaar niet controleren/);
 legacy=false;
 ownedPanelIds=[];
 runtime.homey.settings.set('studioLinkedHaPanels',[id]);
 await peer.checkNewPanelOwner(runtime.homey.settings,id,()=>true);
 await assert.rejects(peer.checkNewPanelOwner(runtime.homey.settings,id,()=>false),/op het paneel/);
 await assert.rejects(runtime.pairPanel('192.0.2.21','ABCDE'),/test stops before provisioning/);
 assert.equal(verified,true);
 ownedPanelIds=[id];
 await assert.rejects(peer.checkNewPanelOwner(runtime.homey.settings,id,
  ()=>assert.fail('Active ownership must block pairing')),{code:'PANEL_OWNED_BY_HOME_ASSISTANT'});
 await assert.rejects(peer.checkPairingOwner(runtime.homey.settings,id),/beheerd door Home Assistant/);
 peer.revoke(runtime.homey.settings,'ha-test','2'.repeat(32));
 await assert.rejects(peer.checkPairingOwner(runtime.homey.settings,id),/beheerd door Home Assistant/);
 peer.revoke(runtime.homey.settings,'ha-test',grant);
 await peer.checkPairingOwner(runtime.homey.settings,id);
});
async function mountHomeyApi(t,studio){
 const address='127.0.0.1',bridge=new Bridge(studio,{address});
 studio.app.runtime.bridge=bridge;studio.homey.app=studio.app;
 const prefix='/api/app/nl.tielemanbeheer.buttonplus.studio/studio/desktop';
 const routes={'GET /hello':api.studioDesktopHello,'POST /connect':api.studioDesktopConnect,'POST /request':api.studioDesktopRequest};
 const server=http.createServer(async(req,res)=>{
  const handler=routes[req.method+' '+req.url.slice(prefix.length)];
  if(!req.url.startsWith(prefix)||!handler){res.writeHead(404).end();return;}
  const chunks=[];for await(const part of req)chunks.push(part);
  const body=chunks.length?JSON.parse(Buffer.concat(chunks)):undefined;
  const result=await handler({homey:studio.homey,body});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));
 });
 await new Promise(resolve=>server.listen(0,address,resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url=`http://${address}:${server.address().port}${prefix}`;
 const attach=client=>{
  // Exercise the Homey bridge over a loopback test server, without changing production TLS validation.
  client.homey.request=async(route,body,token)=>{
   const response=await fetch(url+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(token?{...body,token}:body)});
   const result=await response.json();
   if(result?.ok===false)throw Object.assign(new Error(result.error),{statusCode:result.statusCode});
   return result?.ok===true?result.result:result;
  };
  return client;
 };
 return {bridge,url,attach};
}
test('archive roundtrips state, runtime bindings, revision and broker information and rejects corruption',()=>{
 const state=fixture(),value=Archive.create(state,'a63fe4',{controller:{kind:'homey',id:'homey',broker:{url:'mqtt://192.0.2.1',port:49877}},bindings:{values:[],switches:[],pageCount:2}}),bytes=Archive.encode(value,7,'12345678'),result=Archive.decode(bytes);
 assert.equal(result.revision,7);assert.equal(result.baseToken,'12345678');assert.deepEqual(result.state,state);assert.equal(result.controller.broker.port,49877);const broken=Buffer.from(bytes);broken[20]^=1;assert.throws(()=>Archive.decode(broken),/beschadigd/);assert.throws(()=>Archive.decode(Buffer.alloc(600000)),/Ongeldige/);
});
test('recovery remaps shared library collisions and preserves other panels',()=>{
 const current=fixture(),incoming=structuredClone(current);incoming.panels[0].id='bbccdd';incoming.modules[0].left='Gewijzigd';const restored=Archive.mergeState(current,incoming);assert.equal(restored.panels.length,2);assert.equal(restored.modules.find(m=>m.id==='demo-light').left,current.modules.find(m=>m.id==='demo-light').left);assert.equal(restored.modules.find(m=>m.id===restored.panels[1].pages[0].modules[0]).left,'Gewijzigd');
});
test('a remote Homey status token can read only the chosen physical panel',async()=>{
 const studio=controller();
 const state=studio.homey.settings.get('studioState');
 state.panels[0].demo=false;
 studio.homey.settings.set('studioState',state);
 studio.homey.settings.set('studioPanelStatusClients',{a63fe4:'scoped-status-token'});
 studio.publication=()=>({savedRevision:'aaaaaaaaaaaa',activeRevision:'bbbbbbbbbbbb'});
 const bridge=new Bridge(studio,{address:'192.0.2.1'});
 const query={method:'GET',route:'/studio/controller/panel-status',payload:{panelId:'a63fe4'},token:'scoped-status-token'};
 const result=await bridge.request(query);
 assert.deepEqual({saved:result.savedRevision,active:result.activeRevision},{saved:'aaaaaaaaaaaa',active:'bbbbbbbbbbbb'});
 await assert.rejects(bridge.request({...query,payload:{panelId:'000000'}}),{statusCode:401});
 await assert.rejects(bridge.request({...query,route:'/studio/editor'}),{statusCode:401});
 await assert.rejects(bridge.request({...query,method:'POST',route:'/studio/state'}),{statusCode:401});
});

test('Homey panel status reads the saved design once per revision and still reports live state',async()=>{
 const studio=controller();
 const settings=studio.homey.settings;
 const state=settings.get('studioState');
 const [panel]=state.panels;
 panel.demo=false;
 studio.sync.writeDraft(state);
 settings.set('studioPanelStatusClients',{[panel.id]:'scoped-status-token'});
 studio.publication=Studio.prototype.publication;
 let available=true;
 studio.devices=()=>[{getData:()=>({id:panel.id}),getAvailable:()=>available}];
 let designReads=0;
 const read=settings.get;
 settings.get=key=>{
  if(key==='studioState')designReads++;
  return read(key);
 };
 const bridge=new Bridge(studio,{address:'192.0.2.1'});
 const query={method:'GET',route:'/studio/controller/panel-status',payload:{panelId:panel.id},token:'scoped-status-token'};
 const before=await bridge.request(query);
 available=false;
 assert.deepEqual(await bridge.request(query),{...before,available:false});
 assert.equal(designReads,1);
 panel.name='Nieuwe naam';
 panel.pages[0].name='Gewijzigde pagina';
 studio.sync.writeDraft(state);
 const after=await bridge.request(query);
 assert.equal(after.name,panel.name);
 assert.notEqual(after.savedRevision,before.savedRevision);
 assert.equal(designReads,2);
});

test('a Homey design grant saves one panel and rejects stale edits and shared screen changes',async()=>{
 const studio=controller();
 const state=studio.homey.settings.get('studioState');
 state.panels[0].demo=false;
 state.panels.push({...structuredClone(state.panels[0]),id:'bbccdd'});
 studio.homey.settings.set('studioState',state);
 studio.homey.settings.set('studioPanelEditorClients',{a63fe4:'editor-test'});
 const bridge=new Bridge(studio,{address:'192.0.2.1'});
 const query={route:'/studio/controller/panel-design',payload:{panelId:'a63fe4'},token:'editor-test'};
 const design=await bridge.request({...query,method:'GET'});
 const page=design.pages[0];
 assert.equal(page.sharedScreen,true);
 const update={...query,method:'POST',payload:{...query.payload,pageId:page.id,name:'Proefnaam',expectedRevision:design.revision,elements:[]}};
 await assert.rejects(bridge.request({...update,payload:{...update.payload,elements:[{...page.elements[0],x:20}]}}),/ander paneel/);
 await assert.rejects(bridge.request({...update,payload:{...update.payload,expectedRevision:undefined}}),/nieuwste versie/);
 const saved=await bridge.request(update);
 assert.equal(saved.pages[0].name,'Proefnaam');
 assert.equal(DesignStorage.draft(studio.homey.settings).panels[1].pages[0].name,page.name);
 await assert.rejects(bridge.request(update),{code:'CONFIGURATION_CONFLICT'});
 await assert.rejects(bridge.request({...query,method:'GET',payload:{panelId:'bbccdd'}}),{statusCode:401});
 await assert.rejects(bridge.request({...query,method:'POST',route:'/studio/deploy/start'}),{statusCode:401});
});

test('a shared placement grant pins a revision and exposes only its own panel jobs',async()=>{
 const studio=controller();
 const state=studio.homey.settings.get('studioState');
 state.panels[0].demo=false;
 studio.homey.settings.set('studioState',state);
 studio.homey.settings.set('studioPanelPlacementClients',{a63fe4:'placement-token'});
 studio.homey.settings.set('studioPanelEditorClients',{a63fe4:'editor-token'});
 studio.devices=()=>[{getData:()=>({id:'a63fe4'})}];
 studio.device=()=>studio.devices()[0];
 studio.publication=()=>({savedRevision:'aaaaaaaaaaaa',activeRevision:'bbbbbbbbbbbb'});
 let finish;
 studio.deploy=(_panel,options)=>{
  assert.equal(options.expectedRevision,studio.sync.revision(state));
  return new Promise(resolve=>{finish=resolve;});
 };
 const bridge=new Bridge(studio,{address:'192.0.2.1'});
 const query={route:'/studio/controller/panel-placement',payload:{panelId:'a63fe4'},token:'placement-token'};
 await assert.rejects(bridge.request({...query,method:'GET',token:'editor-token'}),{statusCode:401});
 const snapshot=await bridge.request({...query,method:'GET'});
 const operationId='a'.repeat(32);
 const payload={...query.payload,operationId,expectedRevision:snapshot.expectedRevision};
 await assert.rejects(bridge.request({...query,method:'POST',payload:{...payload,expectedRevision:'0'.repeat(64)}}),{code:'CONFIGURATION_CONFLICT'});
 const job=await bridge.request({...query,method:'POST',payload});
 assert.equal(job.status,'running');
 assert.equal((await bridge.request({...query,method:'POST',payload})).operationId,operationId);
 await assert.rejects(bridge.request({...query,method:'POST',payload:{...payload,operationId:'b'.repeat(32)}}),/loopt al/);
 await assert.rejects(bridge.request({...query,method:'GET',payload:{...payload,panelId:'bbccdd'}}),{statusCode:401});
 studio.deploymentJobs.set('c'.repeat(32),{id:'c'.repeat(32),panelId:'a63fe4',status:'succeeded'});
 await assert.rejects(bridge.request({...query,method:'GET',payload:{...payload,operationId:'c'.repeat(32)}}),{statusCode:404});
 finish({state});
 await Promise.resolve();
 const result=await bridge.request({...query,method:'GET',payload});
 assert.equal(result.status,'succeeded');
 assert.equal(result.result,undefined);
});

test('two Desktop clients edit Homey without broker transfer; conflicts preserve the local draft',async t=>{
 const studio=controller(),{bridge,attach}=await mountHomeyApi(t,studio);const clients=[];
 for(let i=0;i<2;i++){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bp-homey-sync-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const r=attach(new Runtime(dir));clients.push(r);await r.homey.connect(bridge.pairing().connection);}
 const [a,b]=clients,base=a.data.homeySnapshot.syncRevision,first=structuredClone(a.data.homeySnapshot.state);first.screens[0].name='Desktop A';await a.dispatch('POST','/studio/state',{state:first,expectedRevision:base});
 const second=structuredClone(b.data.homeySnapshot.state);second.screens[0].name='Concept B';await assert.rejects(b.dispatch('POST','/studio/state',{state:second,expectedRevision:base}),/elders gewijzigd/);assert.equal(b.data.homeyDraft.state.screens[0].name,'Concept B');assert.equal(DesignStorage.draft(studio.homey.settings).screens[0].name,'Desktop A');await b.homey.load(false);await b.dispatch('POST','/studio/state',{state:b.data.homeySnapshot.state,expectedRevision:b.data.homeySnapshot.syncRevision});assert.equal((await b.dispatch('GET','/desktop/homey/draft')).state.screens[0].name,'Concept B');const reopened=new Runtime(b.directory);assert.equal(reopened.data.homeyRetainedDraft.state.screens[0].name,'Concept B');
 assert.equal(a.data.hardware.panels.a63fe4,undefined);assert.equal(a.data.brokers.length,0);a.homey.disconnect();assert.equal(a.data.homeyConnection,undefined);
});
test('bridge uses one-time access, deduplicates emulator actions and revokes existing clients',async t=>{
 const studio=controller();
 studio.app.runtime.homeyId='1'.repeat(24);
 let clicks=0;studio.testButtonAction=async()=>({clicks:++clicks});
 const {bridge,url}=await mountHomeyApi(t,studio);
 const code=new URL(bridge.pairing().connection).pathname.slice(1);
 const post=async(route,data)=>(await fetch(url+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json();
 const {result}=await post('/connect',{code});
 assert.equal(result.homeyId,studio.app.runtime.homeyId);
 assert.equal(bridge.hello().homeyId,undefined);
 const editor={method:'GET',route:'/studio/editor',payload:{}};
 assert.equal((await post('/request',editor)).homeyId,undefined);
 assert.equal((await post('/request',{...editor,token:result.token})).homeyId,result.homeyId);
 assert.equal((await post('/connect',{code})).statusCode,401);
 const request={method:'POST',route:'/studio/preview/action',payload:{action:'flow|test'},requestId:'12345678-1234-1234-1234-123456789012',token:result.token};
 const replies=await Promise.all([post('/request',request),post('/request',request)]);
 assert.deepEqual(replies,[{ok:true,result:{clicks:1}},{ok:true,result:{clicks:1}}]);
 assert.equal(clicks,1);
 const unauthorized=[undefined,'wrong'];
 for(const token of unauthorized){
  assert.equal((await post('/request',{...request,token})).statusCode,401);
  assert.equal((await post('/request',{...request,token,route:'/studio/state',payload:{state:{}}})).statusCode,401);
 }
 bridge.revoke();
 assert.equal((await post('/request',request)).statusCode,401);
 assert.equal(clicks,1);
});
test('Desktop rejects old Homey connection codes and stored HTTP settings',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bp-homey-transport-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const desktop=new Runtime(dir);
 const currentCode=new URL(new Bridge(controller(),{address:'127.0.0.1'}).pairing().connection);
 assert.equal(desktop.homey.nativeTransport(currentCode.hostname).url,
  'https://127-0-0-1.homey.homeylocal.com/api/app/nl.tielemanbeheer.buttonplus.studio/studio/desktop');
 currentCode.search='';
 currentCode.port='49879';
 await assert.rejects(desktop.homey.connect(currentCode.href),/Paste the full connection code from Button\+ Studio on Homey/);
 for(const transport of [undefined,'homey']){
  const old={url:'http://127.0.0.1:49879',token:'test-token',transport};
  desktop.data.homeyConnection=old;
  await assert.rejects(desktop.homey.load(),/connect securely/);
  assert.deepEqual(desktop.data.homeyConnection,old);
 }
});
test('standalone Desktop returns only the saved-password indicator to settings',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bp-mqtt-settings-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const desktop=new Runtime(directory);
 desktop.data.brokers=[{brokerid:'example',url:'mqtt://127.0.0.1',port:1883,username:'user',password:'test-secret',enabled:false}];
 const {brokers}=await desktop.dispatch('GET','/studio/configuration');
 assert.equal(brokers[0].hasPassword,true);
 assert.equal(Object.hasOwn(brokers[0],'password'),false);
});
test('connected Desktop reads only WSS connection status from Homey',async t=>{
 const studio=controller();
 const requested=[];
 studio.app.runtime.panelTransport=body=>{requested.push(body);return {selected:true,connected:true};};
 const {bridge,attach}=await mountHomeyApi(t,studio);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bp-homey-wss-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const desktop=attach(new Runtime(dir));
 await desktop.homey.connect(bridge.pairing().connection);
 assert.deepEqual(await desktop.dispatch('POST','/studio/panel-transport',{id:'a63fe4'}),{selected:true,connected:true});
 assert.deepEqual(requested,[{id:'a63fe4'}]);
});
test('Homey rejects an outdated editor revision before modifying the saved state',()=>{const s=controller(),rev=s.sync.revision(),changed=fixture();changed.modules[0].name='Nieuw';s.save(changed,rev);assert.throws(()=>s.save(fixture(),rev),/elders gewijzigd/);assert.equal(DesignStorage.draft(s.homey.settings).modules[0].name,'Nieuw');});
test('Homey can replace a verified Desktop archive only for a matching transfer',async()=>{
 const studio=controller(),id='a63fe4',designToken='aabbccdd',state=fixture();
 const device={nativeId:id,getData:()=>({id})};
 const hardware={info:{firmware:'0.3.218'},designToken,designSize:1234};
 const compiled={wire:Buffer.alloc(64),values:[],switches:[],pageCount:2};
 let archive={panelId:id,controller:{kind:'desktop'},revision:7};
 studio.app.runtime.native={readConfiguration:async()=>archive,readDesign:async()=>Buffer.from(designToken,'hex')};
 studio.backup.backupSettings=()=>({});
 studio.homey.clock={getTimezone:()=> 'Europe/Amsterdam'};
 await assert.rejects(studio.sync.prepare(device,state,hardware,compiled),/nieuwere configuratie/);
 await assert.rejects(studio.sync.prepare(device,state,hardware,compiled,{designToken:'11223344'}),/Studio Desktop/);
 await studio.sync.prepare(device,state,hardware,compiled,{designToken});
 assert.equal(compiled.configurationRevision,8);
 archive={...archive,controller:{kind:'desktop',host:'home-assistant'}};
 await assert.rejects(studio.sync.prepare(device,state,hardware,compiled,{designToken}),/Studio Desktop/);
});

test('Homey reuses the known archive revision and checks only the active token for an owned design',async()=>{
 const studio=controller(),id='a63fe4',designToken='aabbccdd',state=fixture();
 const device={nativeId:id,getData:()=>({id})};
 const hardware={info:{firmware:'0.3.218'},designToken,designSize:1234};
 const compiled={wire:Buffer.alloc(64),values:[],switches:[],pageCount:2};
 studio.homey.settings.set('studioApplied',{[id]:{active:true,native:{token:designToken,configurationRevision:7}}});
 studio.app.runtime.native={
  readConfiguration:async()=>assert.fail('read the entire archive again'),
  readDesign:async()=>Buffer.from(designToken,'hex'),
 };
 studio.backup.backupSettings=()=>({});
 studio.homey.clock={getTimezone:()=> 'Europe/Amsterdam'};
 await studio.sync.prepare(device,state,hardware,compiled);
 assert.equal(compiled.configurationRevision,8);
 studio.app.runtime.native.readDesign=async()=>Buffer.from('00112233','hex');
 await assert.rejects(studio.sync.prepare(device,state,hardware,compiled),/intussen gewijzigd/);
});
test('a newly registered panel generates a starter even with a saved draft, while a repair keeps that draft',async()=>{
 const studio=controller(),id='a63fe4',mac='b8:1f:3f:a6:3f:e4',token='aabbccdd';
 const device={getData:()=>({id})};
 const hardware={info:{mac,firmware:'0.3.218'},designToken:token};
 studio.readConfirmed=async()=>hardware;
 let generated=0;
 studio.createStarterDesign=async(actual,inventory,current,options)=>{
  assert.equal(actual,device);
  assert.equal(inventory,hardware);
  assert.equal(current().panels[0].id,id);
  assert.equal(options.handover,true);
  generated++;
  throw new Error('starter generated');
 };
 studio.icons.readPanel=async()=>{throw new Error('compiling the saved design');};
 await assert.rejects(studio.deployNative(device,{handover:{mac,designToken:token,newDevice:true}}),/starter generated/);
 await assert.rejects(studio.deployNative(device,{handover:{mac,designToken:token}}),/compiling the saved design/);
 assert.equal(generated,1);
});
function panelDriver(pairing={}){
 const filename=require.resolve('../drivers/panel_hardware/driver');
 const requireDriver=require('node:module').createRequire(filename);
 const module={exports:{}};
 require('node:vm').runInNewContext(fs.readFileSync(filename,'utf8'),{
  module,require:name=>name==='homey'?{Driver:class {}}:
   name==='../../lib/native/PanelPairing'?{...requireDriver(name),...pairing}:requireDriver(name),
 });
 return new module.exports();
}
test('Homey finds a new panel on its network without a MAC discovery strategy',async()=>{
 const ready={id:'7c3184',mac:'d4:05:92:7c:31:84',address:'192.0.2.21'};
 const driver=panelDriver({
  pairingIdentity:async address=>{
   if(address===ready.address)return {...ready,state:'ready'};
   if(address==='192.0.2.22')return {id:'aabbcc',mac:'00:11:22:aa:bb:cc',state:'checking'};
   throw new Error('No pairing endpoint');
  },
 });
 driver.homey={app:{runtime:{localAddress:'192.0.2.1'}}};
 driver.getDevices=()=>[];
 driver.identify=async(address,code,_names,mac)=>({address,code,mac});
 const handlers=new Map();
 await driver.onPair({setHandler:(name,handler)=>handlers.set(name,handler)});
 const list=await handlers.get('list_devices')();
 assert.equal(Array.from(list,device=>device.data.id).join(','),'discovered-7c3184,manual_connection');
 const request={id:list[0].data.id,code:'ABCDE'};
 await assert.rejects(handlers.get('discovered_connection')(request),/koppellijst/);
 await handlers.get('list_devices_selection')([list[0]]);
 assert.deepEqual(await handlers.get('discovered_connection')(request),{address:ready.address,mac:ready.mac,code:'ABCDE'});
});
test('Homey pairing acknowledges the Desktop selection while the panel reconnects',async()=>{
 const driver=panelDriver();
 const handlers=new Map();
 driver.homey={};
 driver.getDevices=()=>[];
 driver.desktopOffers=new Map([['a63fe4',{expires:Date.now()+10000}]]);
 let complete;
 let attempts=0;
 driver.acceptDesktopPanel=id=>{
  assert.equal(id,'a63fe4');
  attempts++;
  return new Promise(resolve=>{complete=resolve;});
 };
 await driver.onPair({setHandler:(name,handler)=>handlers.set(name,handler)});
 const offers=await handlers.get('list_devices')();
 const offer=offers.find(device=>device.data.id==='desktop-a63fe4');
 await assert.rejects(async()=>handlers.get('desktop_connection')({id:offer.data.id}),/koppellijst/);
 await handlers.get('list_devices_selection')([offer]);
 const start=()=>handlers.get('desktop_connection')({id:offer.data.id});
 const status=()=>handlers.get('desktop_connection_status')({id:offer.data.id});
 assert.equal((await start()).started,true);
 assert.equal((await status()).pending,true);
 await start();
 assert.equal(attempts,1);
 complete({data:{id:'a63fe4'}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await status()).pending,false);
 assert.equal((await status()).device.data.id,'a63fe4');
});
test('Homey repairs the same physical device and rejects an IP shared by another panel',async()=>{
 const driver=panelDriver(),id='btn_a63fe4',address='192.0.2.21',mac='b8:1f:3f:a6:3f:e4';
 const pending=new Map(),repairs=[];
 const device={nativeId:'a63fe4',getData:()=>({id}),getAvailable:()=>false,getSetting:key=>key==='address'?address:'',
  async repair(address,code){repairs.push([address,code]);}};
 driver.getDevices=()=>[device];
 driver.homey={
  settings:{get:()=>({[id]:{mac}})},
  app:{
   studio:{desktopHandover:id=>pending.get(id),rememberDesktopHandover:(id,record)=>pending.set(id,record),
    placeUsbRecoveryStarter:async target=>{assert.equal(target,device);return {starterPlaced:true};}},
   runtime:{httpPanels:{status:()=>({connected:false})}},
  },
 };
 const result=await driver.installFromDesktop({address,mac,code:'ABCDE',designToken:'aabbccdd'},true);
 assert.equal(result.id,id);
 assert.equal(result.alreadyAdded,true);
 assert.equal(result.handoverPending,true);
 assert.deepEqual(repairs,[[address,'ABCDE']]);
 assert.equal(pending.get(id).designToken,'aabbccdd');
 const recovered=await driver.installFromDesktop({address:'192.0.2.22',mac,code:'ABCDE'});
 assert.deepEqual({...recovered},{id,alreadyAdded:true,reconnected:true,starterPlaced:true});
 assert.deepEqual(repairs.at(-1),['192.0.2.22','ABCDE']);
 await assert.rejects(driver.installFromDesktop({address,mac:'00:11:22:33:44:55',code:'ABCDE',designToken:'aabbccdd'},true),/MAC-adressen verschillen/);
});
test('a freshly reinstalled Homey restores editor state, runtime indices and revision from its paired panel',async()=>{
 const s=controller(),state=fixture();state.panels[0].demo=false;
 const hardware={info:{firmware:'0.3.117',connectors:[{id:0,type:2},{id:1,type:1},{id:2,type:1}]},designToken:'aabbccdd',designSize:1234};
 const compiled=await require('../lib/native/CompileDesign').compileDesign(state,'a63fe4',hardware);
 const dateTime={ntpServer:'clock.lan',timeFormat:'T12'};
 s.homey.settings.set('studioDateTime',{...dateTime,langCode:'nl'});
 const archive=Archive.decode(Archive.encode(Archive.create(state,'a63fe4',{controller:{kind:'homey',id:'before-reinstall'},bindings:{values:compiled.values,switches:compiled.switches,pageCount:compiled.pageCount},settings:{brokers:[],dateTime:{...dateTime,langCode:'fr'},logEnabled:true},customIcons:[]}),4,'11223344'));
 s.homey.settings.set('studioState',{...structuredClone(state),screens:[],modules:[],panels:[]});
 const device={nativeId:'a63fe4',firmwareVersion:'0.3.117',ip:'192.0.2.1',getData:()=>({id:'a63fe4'}),bindings:{stop:()=>Promise.resolve()}};
 s.app.runtime.native={readConfiguration:async()=>archive,read:async()=>hardware};s.log=()=>{};let resumed=false;s.resumeNativeBindings=()=>{resumed=true;};
 assert.equal(await s.sync.recover(device,'aabbccdd',1234),true);assert.equal(DesignStorage.draft(s.homey.settings).panels[0].id,'a63fe4');assert.equal(s.homey.settings.get('studioConfigurationRevisions').a63fe4,4);assert.deepEqual(s.homey.settings.get('studioApplied').a63fe4.native.values,JSON.parse(JSON.stringify(compiled.values)));assert.equal(DesignStorage.draft(s.homey.settings).panels[0].ntpServer,'clock.lan');assert.equal(require('../lib/StudioConfiguration').dateTime(s.homey).timeFormat,'T24');assert.equal(s.homey.settings.get('logEnabled'),true);assert.equal(resumed,true);assert.equal(s.homey.settings.get('studioApplied').a63fe4.native.sections,undefined);
});
test('Homey legacy btn_ editor IDs are preserved while the archive uses the physical MQTT identity',async()=>{
 const s=controller(),state=fixture();state.panels[0].id='btn_a63fe4';s.homey.settings.set('studioState',state);s.app.runtime.localAddress='192.0.2.1';s.app.brokerItems=[{brokerid:'homey',url:'mqtt://192.0.2.1',port:49877}];
 const hardware={info:{firmware:'0.3.117'},designToken:'00000000'},device={nativeId:'a63fe4',ip:'192.0.2.2',getData:()=>({id:'btn_a63fe4'})};
 s.app.runtime.native={readConfiguration:async()=>null,readDesign:async()=>Buffer.from(hardware.designToken,'hex')};s.backup.export=()=>({data:{settings:{brokers:[]}}});
 const wire=await s.sync.prepare(device,state,hardware,{wire:Buffer.of(1),values:[],switches:[],pageCount:2});
 const source=Archive.decode(wire.subarray(8));assert.equal(source.panelId,'a63fe4');assert.equal(source.state.panels[0].id,'btn_a63fe4');assert.equal(source.revision,1);
});

test('saving a shared energy tariff refreshes each placed chart that uses it', () => {
 const studio=controller();
 const applied=require('../lib/StudioAppliedDesigns');
 const state=fixture();
 const shared={id:'energy-shared',name:'Gedeeld',kind:'energy',gridSource:'studio-energy|net_power'};
 const other={...shared,id:'energy-other',name:'Apart',energyTaxCtPerKwh:7};
 state.pageTemplates=[shared,other];
 state.panels=['panel-one','panel-two','panel-other'].map(id=>({
  id,name:id,count:0,pages:[{id:'energy',name:'Energie',enabled:true,screen:null,modules:[],
   templateId:id==='panel-other'?other.id:shared.id}],
 }));
 studio.homey.settings.set('studioState',state);
 applied.save(studio.homey.settings,Object.fromEntries(state.panels.map(panel=>[panel.id,{
  active:true,state,native:{values:[{source:'studio-energy-prices|today_title@template:'+panel.pages[0].templateId}]},
 }])));
 const refreshed=[];
 studio.devices=()=>state.panels.map(panel=>({getData:()=>({id:panel.id}),
  bindings:{refreshWeather:priceOnly=>refreshed.push([panel.id,priceOnly])}}));
 const edited=structuredClone(state);
 edited.pageTemplates[0].supplierSurchargeCtPerKwh=2;
 edited.pageTemplates[0].energyTaxCtPerKwh=11.08;
 studio.save(edited,studio.sync.revision());
 assert.deepEqual(refreshed,[['panel-one',true],['panel-two',true]]);
 assert.equal(DesignStorage.draft(studio.homey.settings).pageTemplates[1].energyTaxCtPerKwh,7);
 refreshed.length=0;
 edited.pageTemplates[0].energyVatPercent=9;
 studio.save(edited,studio.sync.revision());
 assert.deepEqual(refreshed,[['panel-one',true],['panel-two',true]]);
});

test('a Studio peer can read and operate only the Homey devices chosen for its panel', async()=>{
 const studio=controller();
 const peers=require('../lib/StudioPanelPeers');
 const peerId='assistant-test', panelId='781234';
 const device='01234567-1234-1234-1234-123456789abc';
 const source=device+'|onoff';
 const action='toggle|'+source;
 const calls=[];
 peers.install(studio.homey.settings,{id:peerId,url:'http://192.168.10.20',inboundKey:'1'.repeat(64),
  outboundGrant:'2'.repeat(32),outboundKey:'3'.repeat(64)});
 studio.previewValues=async()=>({devices:[{id:device,capabilities:[{id:'onoff',getable:true,value:false}]}]});
 studio.executeButtonAction=async action=>calls.push(action);
 await assert.rejects(peers.templateRead(studio,peerId,{panelId,sources:[source]}),/eerst/);
 await peers.allowTemplateDevices(studio,{peerId,panelId,sources:[source]});
 assert.equal((await peers.templateRead(studio,peerId,{panelId,sources:[source]})).devices[0].id,device);
 await assert.rejects(peers.runTemplateAction(studio,peerId,{panelId:'ffffff',action}),/niet gedeeld/);
 await assert.rejects(peers.runTemplateAction(studio,peerId,{panelId,action:'toggle|other|onoff'}),/niet gedeeld/);
 await assert.rejects(peers.runTemplateAction(studio,peerId,{panelId,action:'flow|'+source}),/niet gedeeld/);
 assert.deepEqual(await peers.runTemplateAction(studio,peerId,{panelId,action}),{ok:true});
 assert.deepEqual(calls,[action]);
});

test('the verified Homey panel routes only its chosen Home Assistant lamp to the peer',async t=>{
 const peers=require('../lib/StudioPanelPeers');
 const designs=require('../lib/StudioAppliedDesigns');
 const Pages=require('../settings/device-pages');
 const studio=controller();
 const panelId='a63fe4';
 const homeySource='01234567-1234-1234-1234-123456789abc|onoff';
 const assistantSource='ha-device:abc|onoff.light.desk';
 const state=studio.homey.settings.get('studioState');
 state.panels[0].count=2;
 state.panels[0].barSlots=[1,2];
 state.panels[0].pages=[{enabled:true,devices:[homeySource,assistantSource].map(id=>({
  id,power:'toggle|'+id,actions:[null,null,null,null,null],
 }))}];
 const applied={state,active:true,verified:true,native:{token:'deadbeef',values:[{peerId:'ha-test',source:assistantSource}]}};
 designs.save(studio.homey.settings,{[panelId]:applied});
 const relays=t.mock.method(peers,'templateAction',async()=>({ok:true}));
 const local=t.mock.method(studio.panelInput,'runGestureAction',async()=>true);
 studio.log=()=>{};
 const device={nativeId:panelId,getData:()=>({id:panelId}),getSettings:()=>({}),connectors:[]};
 const event={id:panelId,idx:2,code:19,event:'click',page:1};
 assert.equal(await studio.handleButton(device,{...event,context:Pages.WIDE_DEVICE_CONTEXT}),true);
 assert.equal(relays.mock.callCount(),0);
 assert.equal(local.mock.calls[0].arguments[2],'toggle|'+homeySource);
 assert.equal(await studio.handleButton(device,{...event,context:Pages.WIDE_DEVICE_CONTEXT+1}),true);
 assert.deepEqual(relays.mock.calls[0].arguments[1],{
  peerId:'ha-test',panelId,token:'deadbeef',action:'toggle|'+assistantSource,
 });
 assert.equal(local.mock.callCount(),1);
});

test('live applied designs exclude image data while the stored design remains complete',()=>{
 const designs=require('../lib/StudioAppliedDesigns');
 const store=new Map();
 let reads=0;
 const settings={get(key){reads++;return structuredClone(store.get(key));},set:(key,value)=>store.set(key,structuredClone(value))};
 const backgroundAssets=[{id:'image',rgba:'data'}];
 const original={active:true,state:{panels:[{id:'panel'}],backgroundAssets},native:{token:'deadbeef',values:[]}};
 settings.set(designs.key,{panel:original});
 const live=designs.live(settings);
 assert.deepEqual(live.panel.state.panels,original.state.panels);
 assert.equal(Object.hasOwn(live.panel.state,'backgroundAssets'),false);
 assert.equal(designs.live(settings),live);
 assert.equal(reads,1);
 assert.deepEqual(designs.get(settings).panel.state.backgroundAssets,backgroundAssets);
 designs.save(settings,{panel:{...original,native:{...original.native,token:'aabbccdd'}}});
 assert.equal(designs.live(settings).panel.native.token,'aabbccdd');
 assert.deepEqual(designs.get(settings).panel.state.backgroundAssets,backgroundAssets);
 designs.invalidate(settings);
 assert.notEqual(designs.live(settings),live);
});

test('compact runtime keeps a confirmed projection per panel and replaces only the panel that confirms',()=>{
 const designs=require('../lib/StudioAppliedDesigns');
 const {initialPage}=require('../lib/InitialValuePage');
 const Faces=require('../settings/button-faces');
 const store=new Map();
 const reads=[];
 const settings={
  get(key){reads.push(key);return structuredClone(store.get(key));},
  getKeys(){return [...store.keys()];},
  set(key,value){store.set(key,structuredClone(value));},
  unset(key){store.delete(key);},
 };
 const source='device|measure_temperature';
 const template={id:'incidents',kind:'incidents',autoDismissDays:8};
 const screen={id:'home',elements:[{type:'value',source},{type:'image',svg:'editor-svg'}],
  mainButtons:{actions:['none','flow|main'],tripleActions:['flow|triple','none'],left:'editor-label'}};
 const module={id:'bar',actions:['toggle|device|onoff','none'],measurements:[null,{source}]};
 const panels=[
  {id:'a',count:1,pages:[
   {id:'home',enabled:true,screen:'home',modules:['bar']},
   {id:'incidents',enabled:true,templateId:'incidents',modules:[],incidentCategories:['battery']},
   {id:'disabled',enabled:false,screen:'unused',modules:[]},
  ]},
  {id:'b',count:0,pages:[{id:'home',enabled:true,screen:'home',modules:[]}]},
 ];
 const state={panels,screens:[screen,{id:'unused',elements:[]}],modules:[module],pageTemplates:[template],
  backgroundAssets:[{id:'asset',rgba:'editor-background'}]};
 const active={active:true,verified:true,state,native:{
  token:'12345678',values:[{id:2,source}],switches:[],sections:{'0b0000':'clock','010000':'screen'},
  favoriteArtwork:[{id:'editor-artwork'}],
 }};
 settings.set(designs.key,{a:active,b:active});
 const runtime=designs.runtime(settings);
 assert.deepEqual(reads,[designs.key]);
 assert.strictEqual(designs.runtime(settings),runtime);
 assert.deepEqual(reads,[designs.key]);
 assert.deepEqual(runtime.a.state.panels.map(panel=>panel.id),['a']);
 assert.deepEqual(runtime.a.state.panels[0].pages.map(page=>page.id),['home','incidents']);
 assert.deepEqual(runtime.a.state.pageTemplates,[template]);
 assert.deepEqual(runtime.b.state.pageTemplates,[]);
 assert.equal(Faces.action(runtime.a.state.screens[0].mainButtons,0,'triple'),'flow|triple');
 assert.equal(Faces.isMeasurement(runtime.a.state.modules[0],1),true);
 assert.deepEqual(runtime.a.native.values,active.native.values);
 assert.deepEqual(runtime.a.native.sections,{'0b0000':true});
 for(let number=0;number<=2;number++){
  const {page,kind,sources}=initialPage(state,'a',number);
  assert.deepEqual(runtime.a.initialPages[number],{page:!!page,kind,sources});
 }
 assert.deepEqual(runtime.a.sourcesByScreen.get('home'),new Set([source,undefined]));
 assert.doesNotMatch(JSON.stringify(runtime),/editor-(?:svg|label|background|artwork)/);
 const changed=structuredClone(state);
 changed.screens[0].mainButtons.actions[1]='flow|changed';
 designs.saveDraft(settings,changed);
 const favoriteArtwork={player:{station:1,shared:1,playlist:255}};
 designs.savePending(settings,'a',{snapshot:{...active,state:changed,native:{...active.native,token:'aabbccdd',favoriteArtwork}}});
 assert.strictEqual(designs.runtime(settings),runtime);
 designs.activatePending(settings,'a');
 const confirmed=designs.runtime(settings);
 assert.strictEqual(confirmed.b,runtime.b);
 assert.notStrictEqual(confirmed.a,runtime.a);
 assert.equal(confirmed.a.native.token,'aabbccdd');
 assert.deepEqual(confirmed.a.native.favoriteArtwork,favoriteArtwork);
 assert.equal(confirmed.b.native.favoriteArtwork,undefined);
 assert.equal(Faces.action(confirmed.a.state.screens[0].mainButtons,1),'flow|changed');
 assert.equal(Faces.action(runtime.a.state.screens[0].mainButtons,1),'flow|main');
 assert.deepEqual(designs.get(settings).a.state.backgroundAssets,state.backgroundAssets);
 designs.invalidate(settings);
 assert.strictEqual(designs.runtime(settings).a,confirmed.a);
 assert.strictEqual(designs.runtime(settings).b,confirmed.b);
});

test('shared previews only read and execute bindings from the confirmed panel design',async()=>{
 const Bridge=require('../lib/StudioDesktopBridge');
 const panelId='781234', lamp='abcd1234-0000-0000-0000-000000000001|onoff';
 const other='abcd1234-0000-0000-0000-000000000002|onoff';
 const page={id:'lights',enabled:true,screen:null,modules:[],templateId:'lights',
  devices:[{id:lamp,name:'Lamp',status:lamp,power:'toggle|'+lamp,actions:['toggle|'+lamp,null,null,null,null]}]};
 const template={id:'lights',kind:'lamp',controls:['power','dimDown','dimUp','color','warmer']};
 const panel={id:panelId,name:'Panel',count:3,pages:[page]};
 const active={panels:[panel],screens:[],modules:[],pageTemplates:[template]};
 const stored={studioState:{...active,panels:[{...panel,pages:[{...page,devices:[{
  ...page.devices[0],status:other,power:'toggle|'+other,actions:['toggle|'+other],
 }]}]}]},
  studioApplied:{[panelId]:{active:true,verified:true,state:active,native:{values:[{source:lamp}]}}},
  studioPanelWorkspacePeers:{assistant:{id:'assistant',inboundKey:'1'.repeat(64)}}};
 const calls=[];
 const studio={homey:{settings:{get:key=>stored[key]}},
  previewValues:async sources=>({devices:sources}),
  testButtonAction:async action=>{calls.push(action);return {value:true};}};
 const bridge=new Bridge(studio,{});
 const send=(payload,requestId='a'.repeat(16),token='1'.repeat(64))=>
  bridge.request({token,requestId,method:'POST',route:'/studio/controller/panel-preview',payload:{panelId,...payload}});
 assert.deepEqual(await send({sources:[lamp,other]}),{devices:[lamp]});
 await assert.rejects(send({action:'on|'+other},'b'.repeat(16)),/actieve ontwerp/);
 await assert.rejects(send({action:'on|'+lamp},'c'.repeat(16),'2'.repeat(64)),/opnieuw toegang/);
 assert.deepEqual(await send({action:'on|'+lamp}),{value:true});
 assert.deepEqual(await send({action:'on|'+lamp}),{value:true});
 assert.deepEqual(calls,['on|'+lamp]);
});
