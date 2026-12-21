'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Studio=require('../lib/Studio');
const StudioDesktopBridge=require('../lib/StudioDesktopBridge');
test('promotion preserves the exact pending version across a restart and a later draft save',()=>{
 const versions=require('../lib/StudioAppliedDesigns'),data=new Map(),written=[];
 const settings=()=>({
  get:key=>structuredClone(data.get(key)),set:(key,value)=>{written.push(key);data.set(key,structuredClone(value));},
  getKeys:()=>[...data.keys()],unset:key=>data.delete(key),
 });
 const original={version:1,panels:[{id:'p',dirty:true}],screens:[{id:'screen',name:'Original'}],modules:[]};
 const store=settings();
 versions.saveDraft(store,original);
 const makeJob=(state,token)=>({size:48,snapshot:{active:true,state,native:{token}}});
 versions.savePending(store,'p',makeJob(original,'aabbccdd'));
 assert.equal(data.get('studioState').designVersion,data.get('studioPendingPlacement').p.snapshot.designVersion);
 const edited=structuredClone(original);edited.screens[0].name='Later draft';
 versions.saveDraft(store,edited);
 const restarted=settings();
 written.length=0;
 versions.activatePending(restarted,'p');
 versions.clearPending(restarted,'p');
 assert.deepEqual(written,['studioApplied','studioPendingPlacement']);
 assert.deepEqual(versions.get(restarted).p.state,original);
 assert.deepEqual(versions.draft(restarted),edited);
 versions.savePending(restarted,'p',makeJob(edited,'ddeeff00'));
 versions.activatePending(restarted,'p');
 versions.clearPending(restarted,'p');
 assert.deepEqual(versions.previous(restarted,'p'),original);
 assert.deepEqual(versions.get(restarted).p.state,edited);
 assert.equal(data.get('studioApplied').p.designVersion,data.get('studioState').designVersion);
 assert.equal([...data.keys()].filter(key=>key.startsWith('studioDesignVersion_')).length,2);
});
test('a failed artwork worker leaves optional covers out without downloading in the main process',async t=>{
 const threads=require('node:worker_threads');
 t.mock.method(threads,'Worker',function(){throw new Error('test worker failure');});
 const fetchPath=require.resolve('../lib/StudioFetch');
 require(fetchPath);
 const fetch=t.mock.method(require.cache[fetchPath],'exports',async()=>{throw new Error('unexpected download');});
 const {prepareInWorker}=require('../lib/StudioFavoriteArtwork');
 const result=await prepareInWorker({device:[{id:'one',image:'https://example.test/cover.png'}]},56);
 assert.deepEqual(result.images,[]);
 assert.equal(fetch.mock.callCount(),0);
});
test('a scoped request can explicitly place the active saved design again',()=>{
 const bridge=Object.create(StudioDesktopBridge.prototype);
 const panelId='btn_123abc', operationId='a'.repeat(32), expectedRevision='b'.repeat(64);
 const options={panelId,operationId,expectedRevision};
 bridge.panelStatus=()=>({available:true,savedRevision:'saved',activeRevision:'saved'});
 bridge.studio={startDeployment:(...args)=>args};
 assert.throws(()=>bridge.panelPlacement('POST',options),/al actief/);
 assert.deepEqual(bridge.panelPlacement('POST',{...options,reapply:true}),
  [panelId,operationId,false,undefined,expectedRevision]);
});
test('placement acknowledges immediately, deduplicates retries and exposes the confirmed result separately',async t=>{
 const settings=new Map();
 const studio=new Studio({homey:{settings}});studio.device=()=>({});studio.devices=()=>[];let complete,calls=0;
 studio.deploy=(_id,{onProgress})=>{calls++;onProgress({stage:'sending',sent:4096,total:8192});return new Promise(resolve=>{complete=resolve;});};
 const job=studio.startDeployment('panel','placement-one');assert.equal(job.status,'running');assert.equal(studio.publication(undefined,'panel').publishing,true);
 assert.deepEqual(studio.publication(undefined,'panel').progress,{stage:'sending',sent:4096,total:8192});
 assert.equal(studio.startDeployment('panel','placement-one').operationId,job.operationId);
 assert.equal(studio.startDeployment('panel','placement-two').operationId,job.operationId);assert.equal(calls,1);
 settings.set('studioState',{panels:[{id:'panel',name:'Newer draft'}]});
 assert.throws(()=>studio.startDeployment('panel','placement-three'),/Er loopt al een paneelbewerking/);
 assert.equal(studio.startDeployment('panel','placement-one').operationId,job.operationId);
 assert.equal(calls,1);
 const response={state:{panels:[{id:'panel',dirty:false}],backgroundAssets:[{data:'image'.repeat(20000)}]}};
 complete(response);await new Promise(resolve=>setImmediate(resolve));
 let cleanups=0;
 studio.app.runtime={schedulePlacementCleanup:()=>{cleanups++;}};
 const result=studio.deploymentStatus(job.operationId);
 assert.equal(result.status,'succeeded');
 assert.equal(cleanups,1);
 assert.deepEqual(result.result,response);
 const stored=studio.deploymentJobs.get(job.operationId).storedResult;
 t.after(()=>stored.close());
 assert.equal(stored.bufferBytes,0);
 result.result.state.panels[0].dirty=true;
 assert.equal(studio.deploymentStatus(job.operationId).result.state.panels[0].dirty,false);
 assert.equal(studio.startDeployment('panel','placement-one').status,'succeeded');assert.equal(calls,1);
});
test('USB installation retries share the work and preserve the original result',async()=>{
 const bridge=new StudioDesktopBridge({homey:{settings:new Map()}},{address:'192.0.2.1'});
 bridge.studio.app={runtime:{controllerId:'homey'}};
 bridge.code='test-code';
 bridge.codeUntil=Date.now()+1000;
 const {token}=bridge.connect({code:'test-code'});
 let calls=0,finish;
 bridge.studio.homey.drivers={getDriver:()=>({installFromDesktop(){calls++;return new Promise(resolve=>{finish=resolve;});}})};
 const body={token,method:'POST',route:'/studio/panel/install-from-usb',requestId:'a'.repeat(32),payload:{mac:'b8:1f:3f:a6:3f:e4'}};
 const original=bridge.request(body),retry=bridge.request(body);
 await assert.rejects(bridge.request({...body,payload:{mac:'b8:1f:3f:a6:3f:e5'}}),/Ongeldig actieverzoek/);
 assert.equal(calls,1);
 const result={id:'a63fe4',reconnected:true,starterPlaced:true};
 finish(result);
 assert.deepEqual(await Promise.all([original,retry,bridge.request(body)]),[result,result,result]);
 assert.equal(calls,1);
});
test('a repeated handover confirms the original pending placement instead of uploading again',async()=>{
 const settings=new Map();
 const studio=new Studio({homey:{settings},runtime:{}});
 const device={getData:()=>({id:'panel'})};
 const handover={mac:'b8:1f:3f:a6:3f:e4',designToken:'11111111'};
 settings.set('studioState',{panels:[{id:'panel'}]});
 settings.set('studioPendingPlacement',{panel:{handover:true,handoverSource:handover.designToken}});
 studio.readConfirmed=async()=>({info:{mac:handover.mac},designToken:'22222222',designSize:1500});
 studio.status=()=>({busy:true});
 let checks=0;
 studio.placement.confirmPanelPlacement=(actual,token,size)=>{
  assert.equal(actual,device);
  assert.equal(token,'22222222');
  assert.equal(size,1500);
  checks++;
  return true;
 };
 assert.equal((await studio.placement.deployNative(device,{handover})).status.busy,false);
 await assert.rejects(studio.placement.deployNative(device,{handover:{...handover,designToken:'33333333'}}),/gewijzigd sinds de overdracht/);
 assert.equal(checks,1);
});
test('a late token-only switch message cannot invalidate a confirmed placement',()=>{
 const settings=new Map();
 const studio=new Studio({homey:{settings}});
 const device={getData:()=>({id:'panel'}),confirmedDesignToken:'22222222',nativeDesignReady:true};
 settings.set('studioApplied',{panel:{active:true,verified:true,state:{panels:[]},native:{token:'22222222'}}});
 studio.placement.recoverArchive=()=>assert.fail('The switch message has no package size for archive recovery');
 assert.equal(studio.observePanelDesign(device,'11111111'),true);
 assert.equal(device.confirmedDesignToken,'22222222');
 assert.equal(studio.placement.designConflicts.has('panel'),false);
});
test('native placement checks memory before preparation and still schedules cleanup when preparation fails',async()=>{
 const steps=[];
 const settings={get(key){if(key==='studioState'){steps.push(['read']);throw Error('draft read failed');}}};
 const studio=new Studio({homey:{settings},runtime:{
  preparePlacementMemory:async id=>{steps.push(['cleanup',id]);assert(studio.busy);assert(studio.placement.uploading.has(id));},
  schedulePlacementCleanup:()=>steps.push(['cleanup-after']),
 }});
 await assert.rejects(studio.placement.deployNative({getData:()=>({id:'panel'})},{}),/draft read failed/);
 assert.deepEqual(steps,[['cleanup','panel'],['read'],['cleanup-after']]);
 assert.equal(studio.busy,false);
 assert.equal(studio.placement.uploading.size,0);
});

test('an actual panel timeout stays a failed placement with a readable message and no automatic rewrite',async()=>{
 const studio=new Studio({homey:{settings:new Map()}});studio.device=()=>({});let calls=0;
 studio.deploy=async()=>{calls++;throw Object.assign(new Error('MQTT connection timed out while placing design'),{code:'PANEL_REPLY_TIMEOUT'});};
 const job=studio.startDeployment('panel','placement-timeout');await new Promise(resolve=>setImmediate(resolve));
 const status=studio.deploymentStatus(job.operationId);assert.equal(status.status,'failed');assert.match(status.error,/paneel reageerde niet/);assert.doesNotMatch(status.error,/http|undefined/);
 studio.startDeployment('panel','placement-timeout');assert.equal(calls,1);
});
for (const base of ['../lib/native/', '../../standalone-studio/vendor/studio/lib/native/']) {
 const PanelClient = require(base + 'PanelClient');
 const missing = () => Object.assign(new Error('missing reply'), {code:'PANEL_REPLY_TIMEOUT'});
 const token = Buffer.from('abcdef12','hex');
 const status = (size, id=token) => {
  const bytes=Buffer.alloc(8);
  id.copy(bytes);
  bytes.writeUInt32LE(size,4);
  return bytes;
 };
 test(base+' confirms the exact design after lost commit and status replies', async () => {
  const client=new PanelClient({});
  let commits=0,checks=0,confirmed=0;
  const result=await client.commitDesign('panel',token,1024,1024,()=>{},{confirmed(){confirmed++;}},
   async()=>{commits++;throw missing();},
   async()=>{if(++checks<3)throw missing();return status(1024);});
  assert.equal(result,'abcdef12');
  assert.equal(commits,1);
  assert.equal(confirmed,1);
 });
 test(base+' keeps a large activation pending past four missing readbacks', async () => {
  const client=new PanelClient({});
  let checks=0,confirmed=0;
  const size=128*1024;
  const result=await client.commitDesign('panel',token,size,size,()=>{},{confirmed(){confirmed++;}},
   async()=>{throw missing();},async()=>{if(++checks<=4)throw missing();return status(size);});
  assert.equal(result,'abcdef12');
  assert.equal(confirmed,1);
 });
 test(base+' checks status after a timed-out repeat commit and rejects a wrong size', async () => {
  const client=new PanelClient({});
  let commits=0,checks=0,confirmed=0;
  await assert.rejects(client.commitDesign('panel',token,1024,1024,()=>{},{confirmed(){confirmed++;}},
   async()=>{commits++;throw missing();},
   async()=>++checks===1?status(1024,Buffer.alloc(4)):status(2048)),/niet actief/);
  assert.equal(commits,2);
  assert.equal(confirmed,0);
 });
}
function ui(source='../settings/configuration.js'){
 const messages=[],button={disabled:false,isConnected:true};
 const alert={isConnected:true,hidden:true,textContent:'',scrollIntoView(){this.scrolled=true;}};
 const context={document:{hidden:false,addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]},studioT:(s,t)=>s.replace('⟦0⟧',t?.[0]??''),studioError:s=>s,esc:s=>String(s),panelId:'panel',designRevision:0,lastSavedRevision:0,queueSave:async()=>{},render(){},toast:s=>messages.push(s),$:()=>({open:true,querySelector:()=>alert,close(){context.closed=true;}}),setTimeout:fn=>fn()};
 const studioSource=fs.readFileSync(path.join(__dirname,path.dirname(source),'studio.js'),'utf8');
 const adopt=studioSource.slice(studioSource.indexOf('function adoptStudioState('),studioSource.indexOf('function api('));
 vm.createContext(context);
 vm.runInContext(adopt+fs.readFileSync(path.join(__dirname,source),'utf8'),context);
 vm.runInContext("state={panels:[{id:'panel',name:'Keuken',dirty:true}]};configuration={panels:[{id:'panel',needsDeploy:true,hasApplied:false,publishing:false}]}",context);
 return {context,messages,button,alert};
}
test('deploy saves before opening confirmation and stops if the save fails',async()=>{
 const {context}=ui(),steps=[];
 context.view='config';
 context.queueSave=async()=>{steps.push('save');};
 context.showPanelPublishDialog=(id,error)=>steps.push(error||'confirm '+id);
 await vm.runInContext("preparePanelDeployment('panel')",context);
 assert.deepEqual(steps,['save','confirm panel']);
 context.queueSave=async()=>{steps.push('save failed');throw new Error('save failed');};
 await vm.runInContext("preparePanelDeployment('panel')",context);
 assert.deepEqual(steps,['save','confirm panel','save failed','Niet opgeslagen: save failed']);
});
test('a missing start response does not produce reading-state-undefined or leave a successful panel pending',async()=>{
 const {context,messages,button}=ui();let posts=0,polls=0;
 context.api=async(method,url)=>{
  if(method==='POST'){posts++;assert.equal(url,'/studio/deploy/start');return undefined;}
  assert.match(url,/\/studio\/deploy\/status\//);polls++;
  return polls===1?{status:'running'}:{status:'succeeded',result:{state:{panels:[{id:'panel',name:'Keuken',dirty:false}]}}};
 };
 context.button=button;await vm.runInContext('publishSelectedPanel(button)',context);
 assert.equal(posts,1);assert.equal(context.closed,true);assert.equal(vm.runInContext('state.panels[0].dirty',context),false);
 assert.equal(vm.runInContext('configuration.panels[0].needsDeploy',context),false);
 assert(messages.some(s=>s.includes('geplaatst en gecontroleerd')));assert(messages.every(s=>!s.includes('undefined')));
});
for (const [edition,source] of [
 ['Homey','../settings/configuration.js'],
 ['Desktop and native Home Assistant','../../standalone-studio/vendor/studio/settings/configuration.js'],
]) {
 test(edition+' keeps a newer draft pending after the previous design is confirmed',async()=>{
  const {context,messages,button}=ui(source);
  const publication={id:'panel',needsDeploy:true,hasApplied:true,available:true,
   savedRevision:'draft',activeRevision:'confirmed'};
  context.api=async method=>method==='POST'?{operationId:'placement-older-design'}:
   {status:'succeeded',result:{state:{panels:[{id:'panel',name:'Keuken',dirty:true}]},
    status:{publication:[publication]}}};
  context.button=button;
  await vm.runInContext('publishSelectedPanel(button)',context);
  assert.equal(context.closed,true);
  assert.match(vm.runInContext('panelPublicationControl(state.panels[0])',context),/Nog niet op paneel geplaatst/);
  assert.deepEqual(messages,['Configuratie op Keuken geplaatst en gecontroleerd. Het concept bevat nog wijzigingen.']);
 });
}
test('a firmware error is visible inside deployment confirmation before status refresh',async()=>{
 const {context,messages,button,alert}=ui();
 const firmwareError='Voor apparaatoverzichten is paneelfirmware 0.3.164 of nieuwer nodig.';
 context.api=async(method,url)=>{
  if(method==='POST')return {operationId:'placement-failed'};
  if(url==='/studio/status'){
   assert.equal(alert.hidden,false);
   return {publication:[{id:'panel',needsDeploy:true,publishing:false}]};
  }
  return {status:'failed',error:firmwareError};
 };
 context.button=button;await vm.runInContext('publishSelectedPanel(button)',context);
 assert.equal(context.closed,undefined);
 assert.equal(button.disabled,false);
 assert.equal(vm.runInContext('state.panels[0].dirty',context),true);
 assert.equal(alert.scrolled,true);
 assert.equal(alert.textContent,'Ontwerp opgeslagen. Plaatsen mislukt: '+firmwareError);
 assert.deepEqual(messages,[]);
});
test('acknowledged bytes show progress even after closing the publish dialog',async()=>{
 const {context,button}=ui();
 let polls=0;
 context.api=async method=>{
  if(method==='POST')return {operationId:'placement-progress'};
  if(++polls===1)return {status:'running',progress:{stage:'sending',sent:4096,total:8192}};
  assert.match(button.textContent,/50%/);
  assert.match(vm.runInContext('panelPublicationControl(state.panels[0])',context),/50%/);
  button.isConnected=false;
  return {status:'succeeded',result:{state:{panels:[{id:'panel',name:'Keuken',dirty:false}]}}};
 };
 context.button=button;
 await vm.runInContext('publishSelectedPanel(button)',context);
 assert.equal(context.closed,undefined);
 assert.equal(vm.runInContext('configuration.panels[0].progress',context),null);
});
test('a transient placement status error is retried without leaving the confirmation open', async () => {
 const {context,button,messages}=ui();
 let checks=0;
 context.api=async(method)=>{
  if(method==='POST')return {operationId:'transient-status'};
  if(++checks===1)throw new Error('Tijdelijk geen antwoord');
  if(checks===2)return {};
  return {status:'succeeded',result:{state:{panels:[{id:'panel',name:'Keuken',dirty:false}]}}};
 };
 context.button=button;
 await vm.runInContext('publishSelectedPanel(button)',context);
 assert.equal(checks,3);
 assert.equal(context.closed,true);
 assert.equal(messages.some(message=>message.includes('Tijdelijk')),false);
});

test('native placement can report success while subscriptions are still starting', async () => {
 const values=new Map([['studioApplied',{panel:{native:{token:'new'}}}]]);
 const studio=new Studio({log(){},homey:{settings:{get:key=>values.get(key)}}});
 let finish, started=false;
 const device={
  syncModeCapabilities:async()=>{},
  safeSetCapabilityValue:async()=>{},
  getCompiled:()=>({}),
  bindings:{generation:4,start:()=>{started=true;return new Promise(resolve=>{finish=resolve;});}},
 };
 studio.resumeNativeBindings(device,'panel',Promise.resolve(),'new',3);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started,true);
 assert(device.nativeBindingJob);
 finish();
 await device.nativeBindingJob;
 assert.equal(device.nativeBindingJob,null);
});

test('native MQTT retries one missing reply with the same request', async () => {
 const PanelClient=require('../lib/native/PanelClient');
 let client,publishes=0;
 const payload=Buffer.from([42]);
 client=new PanelClient({async publishBinary(topic,bytes){
  assert.equal(topic,'buttonplus/a63fe4/core/values/get');
  assert.deepEqual(bytes,payload);
  if(++publishes===2)client.receive('buttonplus/a63fe4/core/values/state',Buffer.from([42,0]),false);
 }});
 const result=await client.retryRequest('a63fe4','core/values/get',payload,'core/values/state',b=>b[0]===42,5);
 assert.deepEqual([...result],[42,0]);
 assert.equal(publishes,2);
});

test('a binary placement is staged once and stale writes cannot cross the commit', async () => {
 const PanelClient=require('../lib/native/PanelClient');
 const client=new PanelClient({});
 const messages=[];
 let oldQueued;
 const id='panel',wire=Buffer.alloc(10000);
 client.transport.uploadBulk=async (_id,kind,[token,bytes])=>{
  assert.equal(kind,'design');
  assert.equal(token.length,4);
  assert.equal(bytes,wire);
  messages.push('upload');
  void client.value(id,1,'old-live');
  return {receiveMs:8};
 };
 client.retryRequest=async (_id,kind,data)=>{
  messages.push(kind);
  return Buffer.from([data[0],0]);
 };
 let target;
 client.request=async (_id,kind,token)=>{
  messages.push(kind);
  target=token;
  const ack=Buffer.alloc(5);
  token.copy(ack);
  return ack;
 };
 client.readDesign=async()=>{
  const state=Buffer.alloc(8);
  target.copy(state);
  state.writeUInt32LE(wire.length,4);
  return state;
 };
 await client.deploy(id,wire,wire.length,()=>{},{
  beforeCommit:()=>{oldQueued=client.value(id,2,'stale');},
  confirmed:()=>messages.push('confirmed'),
 });
 await oldQueued;
 await client.value(id,3,'new-live');
 assert.deepEqual(messages,['upload','core/values/set',
  'core/design/commit','confirmed','core/values/set']);
});

test('a re-placement keeps live subscriptions when the compiled sources are identical',async()=>{
 const StudioBindings=require('../lib/StudioBindings');
 const bindings=new StudioBindings({getData:()=>({id:'panel'})});
 bindings.compiled={pageCount:1};
 bindings.boundGeneration=bindings.generation;
 const previous={pageCount:1,state:{panels:[{id:'panel',pages:[]}]},
  native:{token:'old',values:[{id:1,source:'lamp|onoff'}],switches:[]}};
 const next=structuredClone(previous);
 next.native.token='new';
 assert.equal(bindings.canReuse(previous,next),true);
 next.native.values[0].source='different|onoff';
 assert.equal(bindings.canReuse(previous,next),false);
 next.native.values[0].source='lamp|onoff';
 bindings.generation++;
 assert.equal(bindings.canReuse(previous,next),false);

 const values=new Map([['studioApplied',{panel:{native:{token:'new'}}}]]);
 const studio=new Studio({log(){},homey:{settings:{get:key=>values.get(key)}}});
 let replays=0;
 const device={syncModeCapabilities:async()=>{},safeSetCapabilityValue:async()=>{},
  bindings:{generation:4,start:()=>assert.fail('Existing subscriptions should be kept'),replay:()=>{replays++;}}};
 studio.resumeNativeBindings(device,'panel',undefined,'new',1,true);
 await device.nativeBindingJob;
 assert.equal(replays,1);
});


test('a deferred placement replay still resends unchanged wide values after switch sync', async () => {
 const StudioBindings=require('../lib/StudioBindings');
 const snapshot={active:true,native:{token:'new',values:[{id:256,source:'lamp|onoff',raw:true}],switches:[]}};
 const settings={get:key=>key==='studioApplied'?{panel:snapshot}:undefined};
 const writes=[];
 const panel={getData:()=>({id:'panel'}),nativeId:'panel',nativeDesignReady:true,startupSyncPending:true,
  homey:{settings,app:{studio:{canUpload:()=>true},runtime:{native:{value:async(...args)=>writes.push(args)}}}}};
 const bindings=new StudioBindings(panel);
 bindings.compiled={pageCount:1};
 bindings.values.set('lamp|onoff',{type:'boolean',value:true});
 bindings.nativeSent.set('value:256','true');
 await bindings.replay();
 assert.deepEqual(writes,[]);
 panel.startupSyncPending=false;
 await bindings.enqueue();
 assert.deepEqual(writes,[['panel',256,'true']]);
});

for(const [edition,file] of [
 ['Homey','../settings/configuration.js'],
 ['Desktop and Home Assistant','../../standalone-studio/vendor/studio/settings/configuration.js'],
]){
 test(edition+' offers a green replacement button with standard and other-panel choices',()=>{
  const {context}=ui(file);
  context.esc=value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;');
  const target={id:'panel',name:'Panel 1',pages:[{id:'home',enabled:true}]};
  const source={id:'kitchen',name:'<Keuken>',pages:[{id:'home-kitchen',enabled:true}]};
  const demo={...source,id:'demo',demo:true};
  context.example={panels:[target,source,demo]};
  let chooser;
  context.modal=(...args)=>{chooser=args;};
  vm.runInContext(`
   state=example;
   configuration={panels:[{id:'panel',available:true},{id:'kitchen',available:false},{id:'demo',available:true}]};
   showPanelReplacementDialog('panel')
  `,context);
  assert.match(vm.runInContext('panelReplacementControl(state.panels[0])',context),/class="primary".*>Indeling vervangen</);
  assert.equal(chooser[0],'Indeling vervangen');
  assert.match(chooser[1],/Panel 1/);
  assert.match(chooser[2],/<option value="">Standaardconfiguratie/);
  assert.match(chooser[2],/&lt;Keuken&gt;/);
  assert.doesNotMatch(chooser[2],/value="(?:demo|panel)"/);
  assert.match(chooser[3],/Vervangen en plaatsen/);
 });

 test(edition+' confirms only blank or factory reset and blocks unavailable panels',()=>{
  const {context}=ui(file);
  let popup;
  context.modal=(...args)=>{popup=args;};
  vm.runInContext("showPanelReplacementDialog('panel',true)",context);
  assert.equal(popup,undefined);
  vm.runInContext("configuration.panels[0].available=true;showPanelReplacementDialog('panel',true)",context);
  assert.match(popup[1],/Keuken/);
  assert.deepEqual([...popup[2].matchAll(/<option value="([^"]+)"/g)].map(match=>match[1]),['empty','default']);
  assert.match(popup[2],/concept en de pincodes/);
  assert.match(popup[2],/Weet je zeker/);
  assert.match(popup[3],/Annuleren/);
  assert.match(popup[3],/confirm-panel-reset/);
 });

 for(const mode of ['empty','default'])test(edition+' places the confirmed '+mode+' reset once',async()=>{
  const {context,button,alert}=ui(file);
  const root=path.resolve(__dirname,path.dirname(file),'..');
  const target={id:'panel',name:'Hall',count:1,barSlots:[1],brightness:45,
   pages:[{id:'old',name:'Old',enabled:true,screen:null,modules:[null]}]};
  const selector={disabled:false};
  Object.assign(context,{button:{...button,dataset:{}},controllerRevision:'current',target,structuredClone,
   DisplayModel:require(root+'/settings/display-model'),DevicePages:require(root+'/settings/device-pages'),
   panelPreviewPages:new Map(),resetPreviewHistory(){},chooseDesktopStarterHome(){assert.fail('second dialog');}});
  context.$=()=>({open:true,querySelector:key=>key==='#panel-layout-source'?selector:alert,
   querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},close(){context.closed=true;}});
  vm.runInContext("state.panels=[target];configuration.panels[0].available=true;configuration.panels[0].barSlots=[2,4]",context);
  let saved,started;
  context.queueSave=async({replacement})=>{saved=replacement;context.controllerRevision='saved';};
  context.api=async(method,url,body)=>{
   if(method==='POST'){
    assert.equal(selector.disabled,true);
    assert.equal(started,undefined);
    started=body;
    return {operationId:'reset'};
   }
   return {status:'succeeded',result:{state:{panels:[saved||target]}}};
  };
  await vm.runInContext("publishSelectedPanel(button,{resetMode:'"+mode+"'})",context);
  assert.equal(started.panelId,'panel');
  assert.equal(context.closed,true,alert.textContent);
  assert.equal(target.pages[0].id,'old');
  if(mode==='default'){
   assert.equal(started.resetDefault,true);
   assert.equal(saved,undefined);
   return;
  }
  assert.equal(started.expectedRevision,'saved');
  assert.equal(started.resetDefault,undefined);
  assert.equal(saved.brightness,undefined);
  assert.equal(saved.pages.length,1);
  assert.equal(saved.pages[0].screen,null);
  assert.deepEqual([...saved.pages[0].modules],[null,null]);
  const design=require(root+'/lib/StudioDesignModel').validateState({version:1,panels:[saved],screens:[],modules:[]});
  const {wire}=await require(root+'/lib/native/CompileDesign').compileDesign(design,'panel',
   {info:{firmware:'0.3.434',connectors:[{id:0,type:2},{id:2,type:1},{id:4,type:1}]}});
  assert.ok(wire.length);
 });

 test(edition+' copies the page graph, adapts physical slots and retries the saved layout',async()=>{
  const {context,button,alert}=ui(file);
  const target={id:'panel',name:'Panel 1',room:'Hall',count:1,barSlots:[2],pages:[{id:'old',enabled:true}]};
  const source={id:'kitchen',name:'Keuken',room:'Kitchen',count:2,barSlots:[1,2],startPageId:'media',
   pages:[
    {id:'home',enabled:true,modules:['m1','m2'],navigation:{1:'media',2:{page:'media',gesture:'double',pin:{templateId:'pin'}}},
     deviceLinks:[{page:'media',device:'device'},null]},
    {id:'media',enabled:true,modules:['m1','m2'],returnPage:'home',templateId:'media-template'},
   ]};
  const original=structuredClone(source);
  const selector={disabled:false};
  const editorSource=fs.readFileSync(path.resolve(__dirname,path.dirname(file),'studio.js'),'utf8');
  context.example={panels:[target,source]};
  context.button={...button,dataset:{}};
  context.structuredClone=structuredClone;
  context.clearTimeout=()=>{};
  context.savePromise=Promise.resolve();
  context.saveTimer=null;
  context.DisplayModel=require(path.resolve(__dirname,path.dirname(file),'display-model.js'));
  context.DevicePages={startPage:panel=>panel.pages.find(page=>page.id===panel.startPageId)};
  context.panelPreviewPages=new Map();
  context.resetPreviewHistory=()=>{};
  context.$=()=>({open:true,querySelector:selectorName=>selectorName==='#panel-layout-source'?selector:alert,
   querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},close(){context.closed=true;}});
  vm.runInContext(editorSource.slice(editorSource.indexOf('function queueSave('),editorSource.indexOf('async function boot(')),context);
  vm.runInContext(`
   state=example;controllerRevision='before';
   configuration={panels:[{id:'panel',available:true,barSlots:[2]},{id:'kitchen',available:true}]};
  `,context);
  let snapshot,saves=0,placements=0,rejectSave=true;
  context.api=async(method,url,body)=>{
   if(url==='/studio/state'){
    saves++;
    assert.equal(body.expectedRevision,'before');
    if(rejectSave)throw new Error('Afgewezen concept');
    snapshot=structuredClone(body.state);
    return {syncRevision:'saved'};
   }
   if(url==='/studio/deploy/start'){
    placements++;
    assert.equal(body.panelId,'panel');
    assert.equal(body.expectedRevision,'saved');
    assert.equal(body.resetDefault,undefined);
    return {operationId:'copy-job'};
   }
   if(url==='/studio/status')return {publication:[]};
   if(placements===1)return {status:'failed',error:'Paneel tijdelijk offline'};
   return {status:'succeeded',result:{state:snapshot,syncRevision:'placed'}};
  };
  const publish=()=>vm.runInContext("publishSelectedPanel(button,{copyFrom:'kitchen'})",context);
  await publish();
  assert.equal(placements,0);
  assert.equal(context.example.panels[0].pages[0].id,'old');
  assert.equal(selector.disabled,false);

  rejectSave=false;
  await publish();
  assert.equal(selector.disabled,true);
  assert.match(alert.textContent,/Ontwerp opgeslagen/);
  const [copied,untouched]=snapshot.panels;
  const [home,media]=copied.pages;
  assert.equal(copied.id,target.id);
  assert.equal(copied.name,target.name);
  assert.equal(copied.room,target.room);
  assert.deepEqual(copied.barSlots,[2]);
  assert.deepEqual(home.modules,['m2']);
  assert.deepEqual(home.parkedModules,{1:'m1'});
  assert.equal(home.navigation[1],media.id);
  assert.equal(home.navigation[2].page,media.id);
  assert.deepEqual(home.navigation[2].pin,{templateId:'pin'});
  assert.equal(home.deviceLinks[0].page,media.id);
  assert.equal(media.returnPage,home.id);
  assert.equal(copied.startPageId,media.id);
  assert.deepEqual(untouched,original);

  await publish();
  assert.equal(context.closed,true);
  assert.equal(saves,2);
  assert.equal(placements,2);
  assert.equal(context.pageId,media.id);
 });
}

test('the installed Homey app version requires a Desktop grant and returns only the version',async()=>{
 const settings=new Map([['studioDesktopClients',[{token:'approved-desktop'}]]]);
 const studio={homey:{settings,manifest:{version:'0.1.735'}},app:{}};
 const bridge=new StudioDesktopBridge(studio,{address:'192.0.2.1'});
 const request={method:'GET',route:'/desktop/version',payload:{}};
 await assert.rejects(bridge.request(request),{statusCode:401});
 assert.equal(await bridge.request({...request,token:'approved-desktop'}),'0.1.735');
 await assert.rejects(bridge.request({...request,method:'POST',token:'approved-desktop'}),/niet beschikbaar|Onbekend|niet ondersteund/);
});
