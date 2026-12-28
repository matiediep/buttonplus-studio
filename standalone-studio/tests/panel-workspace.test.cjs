'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const PanelWorkspace=require('../src/panel-workspace.cjs');
const HomeyConnection=require('../src/homey-connection.cjs');
const {linkStudioPeers,revokeStudioPeers}=require('../src/studio-peer-link.cjs');
const workspace=require('../../homey-app/lib/StudioPanelWorkspace');
const Bridge=require('../../homey-app/lib/StudioDesktopBridge');
const first='btn_000001',second='btn_000002';
const panel=(id,screen)=>({id,name:screen,pages:[{id:'p1',name:'Start',screen,modules:[]}]});
const owner={kind:'homey',id:'homey-a'};
const data=()=>({version:1,panels:[panel(first,'first'),panel(second,'second')],screens:[
 {id:'first',name:'Keuken',elements:[]},{id:'second',name:'Hal',elements:[]}],modules:[],palette:[]});

test('a saved PIN template is selectable in a reopened workspace and travels only with referenced designs',()=>{
 const source=data();
 const archivePaths=['../../homey-app/lib/native/ConfigurationArchive','../vendor/studio/lib/native/ConfigurationArchive'];
 const before=workspace.read(source,first,owner);
 const draft=structuredClone(before.state);
 const pin={id:'pin',kind:'pin',name:'PIN-proef'};
 draft.pageTemplates.push(pin);
 const saved=workspace.merge(source,first,draft,before.revision);
 const reopened=workspace.read(saved,first,owner);
 assert.deepEqual(reopened.state.pageTemplates,[pin]);
 for(const path of archivePaths)assert.deepEqual(require(path).selectState(saved,first).pageTemplates,[]);
 const linked=structuredClone(reopened.state);
 linked.panels[0].pages[0].navigation={1:{page:'p2',gesture:'click',pin:{templateId:'pin',codes:['0123']}}};
 linked.panels[0].pages.push({id:'p2',name:'Proef',screen:'first',modules:[]});
 const placed=workspace.merge(saved,first,linked,reopened.revision);
 for(const path of archivePaths)assert.deepEqual(require(path).selectState(placed,first).pageTemplates,[pin]);
 const other=workspace.read(placed,second,owner);
 const unrelatedEdit=structuredClone(other.state);
 unrelatedEdit.pageTemplates[0].name='Andere naam';
 assert.throws(()=>workspace.merge(placed,second,unrelatedEdit,other.revision),/gedeeld/);
});

test('a Home Assistant pairing refreshes an open panel overview even during an older empty request',async()=>{
 const pending=[];
 const card={id:'a63fe4',name:'Keuken',controller:'home-assistant'};
 let rendered=0;
 const environment={
  api:(_method,route)=>new Promise(resolve=>{
   assert.equal(route,'/desktop/panel-workspaces');
   pending.push(resolve);
  }),
  document:{addEventListener(){}},
  controllerConnections:{'home-assistant':{details:()=>({})}},
  view:'panels',render(){rendered++;},
 };
 const source=readFileSync(require.resolve('../vendor/studio/settings/panel-workspace-ui.js'),'utf8');
 runInNewContext(source,environment);
 const earlier=environment.refreshSharedPanelIndex('desktop');
 const paired=environment.refreshSharedPanelIndex('desktop',true);
 assert.equal(pending.length,1);
 pending.shift()([]);
 await earlier;
 assert.equal(pending.length,1);
 pending.shift()([card]);
 await paired;
 assert.deepEqual(runInNewContext('JSON.stringify(sharedPanelIndex)',environment),JSON.stringify([card]));
 assert.equal(rendered,2);
 const unchanged=environment.refreshSharedPanelIndex('desktop');
 pending.shift()([card]);
 await unchanged;
 assert.equal(rendered,2);
});

test('the conflict dialog only overwrites the version presented to the user',async()=>{
 const pending=[];
 const saved={version:1,panels:[{id:first,name:'Remote'}]};
 let revision='first';
 const message={textContent:''};
 const buttons=['saved','mine'].map(value=>({dataset:{conflictKeep:value}}));
 const dialog={id:'',open:false,setAttribute(){},addEventListener(){},
  querySelector:()=>message,querySelectorAll:()=>buttons,
  showModal(){this.open=true;},close(){this.open=false;}};
 const environment={
  api:async(method,route,body)=>{
   if(method==='GET')return {syncRevision:revision,state:saved};
   assert.equal(route,'/studio/state');
   assert.equal(body.expectedRevision,revision);
   pending.push(body);
   return {saved:true};
  },
  $:selector=>selector==='#modal'?{close(){}}:dialog.id?dialog:null,
  document:{addEventListener(){},createElement:()=>dialog,body:{append(){}}},
  structuredClone,clearTimeout,saveTimer:null,studioT:value=>value,toast(){},editor:null,
  savePromise:Promise.resolve(),state:{version:1,panels:[{id:first,name:'Local'}]},
  async boot(){environment.state=structuredClone(saved);},
 };
 const source=readFileSync(require.resolve('../vendor/studio/settings/panel-workspace-ui.js'),'utf8');
 runInNewContext(source,environment);
 environment.reportDesignRevisionConflict({message:'De configuratie is elders gewijzigd.'});
 await new Promise(resolve=>setImmediate(resolve));
 assert(dialog.open);
 revision='second';
 await buttons[1].onclick();
 assert.match(message.textContent,/Kies nogmaals/);
 assert.deepEqual(pending,[]);
 await buttons[1].onclick();
 assert.equal(pending[0].expectedRevision,'second');
 assert.equal(pending[0].state.panels[0].name,'Local');
 assert(!dialog.open);
 environment.reportDesignRevisionConflict({code:'CONFIGURATION_CONFLICT'});
 await new Promise(resolve=>setImmediate(resolve));
 await buttons[0].onclick();
 assert.equal(pending.length,1);
 assert.equal(environment.state.panels[0].name,'Remote');
});

test('scoped Homey workspace reads a single panel and rejects unrelated edits and stale writes',async()=>{
 const store={studioState:data(),studioPanelWorkspaceClients:{[first]:'dedicated-key'}};
 const homey={settings:{get:key=>store[key]}};
 const studio={homey,sync:{profile:()=>owner,revision:()=> 'global'},
  save(state,revision){assert.equal(revision,'global');store.studioState=state;}};
 const bridge=new Bridge(studio,{});
 const request=(method,payload,route='/studio/controller/panel-workspace')=>
  bridge.request({method,payload,route,token:'dedicated-key'});
 const snapshot=await request('GET',{panelId:first});
 assert.deepEqual(snapshot.state.panels.map(item=>item.id),[first]);
 assert.deepEqual(snapshot.state.screens.map(item=>item.id),['first']);
 const unchanged=await request('GET',{panelId:first,knownRevision:snapshot.revision});
 assert.equal(unchanged.unchanged,true);
 assert.equal(unchanged.designSupport.platform,'homey');
 assert.deepEqual(unchanged.designSupport,snapshot.designSupport);
 assert.ok(unchanged.designSupport.features.includes('artwork'));
 await assert.rejects(request('GET',{panelId:second}),/opnieuw toegang/);
 await assert.rejects(request('GET',{},'/studio/controller/identity'),/opnieuw toegang/);
 const edit=structuredClone(snapshot.state);
 edit.panels[0].pages[0].name='Nieuw';
 const body={panelId:first,expectedRevision:snapshot.revision,expectedOwner:owner,state:edit};
 const invalid=structuredClone(body);
 invalid.state.screens.push({id:'second',name:'Onbedoelde wijziging',elements:[]});
 await assert.rejects(request('POST',invalid),/gedeeld/);
 const changed=await request('POST',body);
 assert.notEqual(changed.revision,snapshot.revision);
 assert.equal(store.studioState.panels[0].pages[0].name,'Nieuw');
 assert.deepEqual(store.studioState.panels[1],data().panels[1]);
 assert.equal(store.studioState.screens[1].name,'Hal');
 await assert.rejects(request('POST',body),/elders gewijzigd/);
});

test('Desktop resolves a Homey conflict against the saved revision instead of its retained draft',async()=>{
 const proposed=data();
 const draft={state:proposed,expectedRevision:'old'};
 const runtime={data:{homeyConnection:{},homeyDraft:draft,homeyRetainedDraft:draft,homeySnapshot:{}},persist(){}};
 const homey=new HomeyConnection(runtime);
 const writes=[];
 homey.call=async(method,route,body)=>{
  if(method==='GET')return {syncRevision:'saved'};
  assert.equal(route,'/studio/state');
  assert.equal(body.expectedRevision,'saved');
  writes.push(body.state);
  return {syncRevision:'chosen'};
 };
 await assert.rejects(homey.resolveConflict({expectedRevision:'old'}),{code:'CONFIGURATION_CONFLICT'});
 assert.equal(runtime.data.homeyDraft,draft);
 await homey.resolveConflict({expectedRevision:'saved'});
 assert.equal(runtime.data.homeyDraft,undefined);
 assert.equal(runtime.data.homeyRetainedDraft,undefined);
 runtime.data.homeyDraft=draft;
 await homey.resolveConflict({expectedRevision:'saved',state:proposed});
 assert.deepEqual(writes,[proposed]);
 assert.equal(runtime.data.homeySnapshot.syncRevision,'chosen');
 assert.equal(runtime.data.homeyDraft,undefined);
});

test('a change to another panel does not invalidate this panel revision',()=>{
 const source=data();
 const before=workspace.read(source,first,owner);
 source.panels[1].pages[0].name='Andere pagina';
 assert.equal(workspace.read(source,first,owner).revision,before.revision);
 source.panels[0].lastSave='only presentation';
 assert.equal(workspace.read(source,first,owner).revision,before.revision);
});

test('a shared design keeps the source controller of each value',()=>{
 const entries=[
  ['04d80bc2-9bf3-40c1-8e8d-e1bbcdbfda61|measure_temperature','Homey'],
  ['ha-entity:weather.home|measure_temperature.weather.home','Home Assistant'],
  ['ha-device:123|measure_rain.sensor.precipitation_forecast_total','Home Assistant'],
  ['mqtt|%7B%7D','MQTT'],
  ['studio-system|panel_temperature','Button+'],
 ];
 const source=data();
 source.screens[0].elements=entries.map(([source],index)=>({type:'value',source,x:0,y:index*20,width:80}));
 const {state:copy,revision}=workspace.read(source,first,owner);
 const merged=workspace.merge(source,first,copy,revision);
 const design=workspace.read(merged,first,owner).state;
 for(const model of [require('../../homey-app/settings/display-model'),require('../vendor/studio/settings/display-model')]){
  assert.deepEqual(design.screens[0].elements.map(item=>model.sourceController(item.source)),entries.map(([,origin])=>origin));
  assert.equal(model.sourceController('other-source|state'),undefined);
  assert.equal(model.sourceController('ha-entity:weather.home'),undefined);
 }
});

test('Desktop routes HA and Homey independently and retains an unconfirmed draft offline',async()=>{
 const stored=data();
 const assistant={kind:'home-assistant',id:'ha-a'};
 const homey=workspace.read(stored,first,owner);
 const ha={...workspace.read(stored,second,assistant),panelId:'000002'};
 ha.state.panels[0].id=ha.panelId;
 let offline=false,homeyCalls=0,haCalls=0;
 const runtime={data:{},persist(){},homey:{async call(){homeyCalls++;return homey;}},
  homeAssistant:{async workspace(method,body){
   haCalls++;
   assert.equal(body.panelId,'000002');
   if(offline)throw new Error('offline');
   return method==='GET'?ha:{...ha,state:body.state,revision:'a'.repeat(64)};
  }}};
 const client=new PanelWorkspace(runtime);
 await client.request('GET',{controller:'homey',panelId:first});
 const {snapshot}=await client.request('GET',{controller:'home-assistant',panelId:ha.panelId});
 const change={controller:'home-assistant',panelId:ha.panelId,expectedOwner:assistant,
  expectedRevision:snapshot.revision,state:structuredClone(snapshot.state)};
 change.state.panels[0].pages[0].name='Doorgaan';
 offline=true;
 await assert.rejects(client.request('POST',change),/offline/);
 const cached=await client.request('GET',change);
 assert.equal(cached.offline,true);
 assert.equal(cached.draft.state.panels[0].pages[0].name,'Doorgaan');
 assert.equal(cached.snapshot.state.panels[0].pages[0].name,'Start');
 offline=false;
 const saved=await client.request('POST',change);
 assert.equal(saved.draft,undefined);
 assert.equal(saved.snapshot.state.panels[0].pages[0].name,'Doorgaan');
 assert.deepEqual([homeyCalls,haCalls],[1,4]);
});

test('Desktop discards only the current draft after confirming the latest owner revision',async()=>{
 const assistant={kind:'home-assistant',id:'ha-a'};
 const panelId='000001',revision='a'.repeat(64),nextRevision='b'.repeat(64);
 let current={panelId,owner:assistant,revision,state:{panels:[panel(panelId,'first')]}};
 const draft={state:current.state,expectedRevision:revision};
 const previousDraft={state:current.state,expectedRevision:'c'.repeat(64)};
 const key='home-assistant:'+panelId;
 const runtime={data:{panelWorkspaces:{[key]:{snapshot:current,draft,previousDraft}}},persist(){},
  homeAssistant:{async workspace(method,body){
   assert.equal(method,'GET');
   return body.knownRevision===current.revision?{...current,state:undefined,unchanged:true}:current;
  }}};
 const client=new PanelWorkspace(runtime);
 const choice={controller:'home-assistant',panelId,expectedOwner:assistant,expectedRevision:revision};
 current={...current,revision:nextRevision};
 await assert.rejects(client.request('GET',choice,true),/elders gewijzigd/);
 assert.equal(runtime.data.panelWorkspaces[key].draft,draft);
 const result=await client.request('GET',{...choice,expectedRevision:nextRevision},true);
 assert.equal(result.draft,undefined);
 assert.equal(result.previousDraft,previousDraft);
 assert.equal(result.snapshot.revision,nextRevision);
});

test('Desktop exchanges different scoped keys in both directions and retries the same grant',async()=>{
 const homey={address:'192.168.1.80',controllerId:'homey-a'};
 const assistant={url:'http://127.0.0.1:8123'};
 let left,right,fail=true,assistantOffline=false,saved;
 const attempts={homey:0,'home-assistant':0};
 const makeRequest=kind=>async(method,route,body)=>{
  if(route.endsWith('/identity'))return kind==='homey'?owner:{kind,id:'ha-a',address:'192.168.1.81',studioPort:49880};
  if(route.endsWith('/peer/revoke')){
   attempts[kind]++;
   assert.equal(body.id,kind==='homey'?'ha-a':'homey-a');
   assert.equal(body.expectedController,kind==='homey'?'homey-a':'ha-a');
   assert.equal(body.expectedGrant,left.outboundGrant);
   if(kind==='home-assistant'&&assistantOffline)throw new Error('offline');
   return {revoked:true};
  }
  if(route.endsWith('/peer')){
   if(kind==='homey')left=body;else right=body;
   return {linked:true};
  }
  assert.equal(method,'GET');
  if(fail&&kind==='homey')throw new Error('not reachable');
  assert.equal(body.peerId,kind==='homey'?'ha-a':'homey-a');
  return {panels:[]};
 };
 const runtime={data:{homeyConnection:homey,homeAssistantConnection:assistant},persist(){saved=structuredClone(this.data);},
  homey:{call:makeRequest('homey')},homeAssistant:{request:makeRequest('home-assistant'),
   secrets:{encrypt:s=>Buffer.from(s).toString('base64'),decrypt:s=>Buffer.from(s,'base64').toString()}}};
 await assert.rejects(linkStudioPeers(runtime,homey,assistant),/reachable/);
 const initial=left;
 fail=false;
 assert.equal(await linkStudioPeers(runtime,homey,assistant),true);
 assert.deepEqual(left,initial);
 assert.equal(left.outboundGrant,right.inboundGrant);
 assert.equal(left.outboundKey,right.inboundKey);
 assert.equal(left.inboundKey,right.outboundKey);
 assert.notEqual(left.inboundKey,left.outboundKey);
 assert.equal(left.url,'http://192.168.1.81:49880');
 assistantOffline=true;
 // Simulate an interrupted disconnect from the previous Desktop version.
 runtime.data.studioPeerLink.revocation={homey:true,assistant:false};
 const {HomeAssistantConnection}=require('../src/home-assistant-link.cjs');
 runtime.homeAssistant=new HomeAssistantConnection(runtime,runtime.homeAssistant.secrets);
 runtime.homeAssistant.request=makeRequest('home-assistant');
 runtime.homeAssistant.connected=true;
 assert.equal((await runtime.homeAssistant.refresh()).connected,false);
 assert.equal(saved.studioPeerLink,undefined);
 assert.equal(saved.homeAssistantConnection,undefined);
 assert.deepEqual(saved.homeyConnection,homey);
 assert.equal(saved.pendingPeerRevocations[0].homey,false);
 assert.equal(saved.pendingPeerRevocations[0].assistant,true);
 assert.ok(!JSON.stringify(saved).includes(left.outboundGrant));
 // A restart reloads only the grant reference. A new login can retry the missing acknowledgment.
 runtime.data=structuredClone(saved);
 runtime.data.homeAssistantConnection=assistant;
 assistantOffline=false;
 await revokeStudioPeers(runtime,'assistant');
 assert.deepEqual(attempts,{homey:0,'home-assistant':1});
 assert.equal(saved.pendingPeerRevocations,undefined);
 assert.equal(runtime.data.homeAssistantConnection,assistant);
});

test('a fresh laptop reuses Homey’s existing Home Assistant link without receiving a peer or HA token',async()=>{
 const HomeyConnection=require('../src/homey-connection.cjs');
 const {HomeAssistantConnection}=require('../src/home-assistant-link.cjs');
 const peers=require('../../homey-app/lib/StudioPanelPeers');
 const assistant={kind:'home-assistant',id:'ha-a'};
 const panelId='000012';
 const status={id:panelId,name:'Keuken',controller:assistant.kind,peerId:assistant.id};
 let current={panelId,owner:assistant,revision:'a'.repeat(64),state:{panels:[panel(panelId,'first')]}};
 const store={studioDesktopClients:[{token:'first-laptop'}]};
 const studio={homey:{settings:{get:key=>store[key],set:(key,value)=>{store[key]=value;}}},
  app:{runtime:{controllerId:'homey-a'}},sync:{profile:()=>owner}};
 const bridge=new Bridge(studio,{address:'192.168.1.80'});
 const pairing=bridge.pairing();
 const {token,controllerId}=bridge.connect({code:new URL(pairing.connection).pathname.slice(1),name:'Tweede laptop'});
 assert.notEqual(token,'first-laptop');

 const runtime={data:{homeyConnection:{token,controllerId}},persist(){}};
 runtime.homey=new HomeyConnection(runtime);
 runtime.homey.request=async(path,body,usedToken)=>{
  assert.equal(path,'/request');
  assert.equal(usedToken,token);
  return bridge.request({...body,token:usedToken});
 };
 runtime.homeAssistant=new HomeAssistantConnection(runtime,{decrypt(){throw Error('No direct HA token expected');}});
 const originalIndex=peers.index,originalRequest=peers.request;
 let inventoryCalls=0,workspaceCalls=0;
 peers.index=async()=>{
  inventoryCalls++;
  return {configured:true,connected:true,panels:[status]};
 };
 peers.request=async(_settings,method,payload)=>{
  workspaceCalls++;
  assert.equal(payload.peerId,assistant.id);
  assert.equal(payload.panelId,panelId);
  if(method==='GET'){
   if(payload.knownRevision===current.revision)return {panelId,owner:assistant,revision:current.revision,unchanged:true};
   return structuredClone(current);
  }
  assert.equal(payload.expectedRevision,current.revision);
  assert.deepEqual(payload.expectedOwner,assistant);
  current={...current,revision:'b'.repeat(64),state:payload.state};
  return structuredClone(current);
 };
 try{
  const connection=await runtime.homeAssistant.refresh();
  assert.deepEqual(connection,{connected:true,viaHomey:true,panels:[status]});
  assert.deepEqual(await runtime.homeAssistant.panels(),[status]);
  assert.equal(inventoryCalls,1);
  const route={controller:assistant.kind,peerId:assistant.id,panelId};
  const client=new PanelWorkspace(runtime);
  const opened=await client.request('GET',route);
  const state=structuredClone(opened.snapshot.state);
  state.panels[0].pages[0].name='Op de tweede laptop';
  await client.request('POST',{...route,state,expectedOwner:assistant,expectedRevision:opened.snapshot.revision});
  await client.request('GET',route);
  assert.equal(workspaceCalls,3);
  assert.equal(current.state.panels[0].pages[0].name,'Op de tweede laptop');
  assert.equal(runtime.data.homeAssistantConnection,undefined);
  await assert.rejects(bridge.request({method:'GET',route:'/studio/controller/peer-workspaces',token:'untrusted'}),/opnieuw toegang/);
  runtime.data.homeyConnection={controllerId:'another-homey',token:'another'};
  assert.equal(runtime.homeAssistant.status().viaHomey,undefined);
 }finally{
  peers.index=originalIndex;
  peers.request=originalRequest;
 }
});

test('foreign sources remain identifiable without controller badges in a single-installation editor',()=>{
 const vm=require('node:vm');
 const fs=require('node:fs');
 const path=require('node:path');
 const homey='04d80bc2-9bf3-40c1-8e8d-e1bbcdbfda61|measure_temperature';
 const assistant='ha-entity:sensor.outside|measure_temperature.sensor.outside';
 const system='studio-system|panel_temperature';
 for(const root of ['../../homey-app/settings','../vendor/studio/settings']){
  const directory=path.resolve(__dirname,root);
  const context=vm.createContext({
   DisplayModel:require(path.join(directory,'display-model.js')),
   DevicePages:require(path.join(directory,'device-pages.js')),
   MqttModel:require(path.join(directory,'mqtt-model.js')),
   NumericActions:require(path.join(directory,'numeric-actions.js')),
   catalog:{homey:false,nativeHomeAssistant:true,devices:[]},
   sharedPanelEditor:null,location:{protocol:'http:'},
   esc:String,studioT:(key,args)=>args?key.replace('⟦0⟧',args[0]):key,
  });
  vm.runInContext(fs.readFileSync(path.join(directory,'connections-ui.js'),'utf8'),context);
  context.source=homey;
  context.assistant=assistant;
  context.system=system;
  assert.equal(vm.runInContext('studioSourceLocked(source)',context),true);
  assert.equal(vm.runInContext('studioSourceLocked(assistant)||studioSourceLocked(system)',context),false);
  assert.equal(vm.runInContext('studioSourceBadges(assistant)',context),'');
  const locked=vm.runInContext('studioLockedSourceField(source)',context);
  assert.match(locked,/Bewerken in Homey/);
  assert.doesNotMatch(locked,/<svg/);
  vm.runInContext("controllerConnections.homey.details=()=>({configured:true})",context);
  assert.match(vm.runInContext('studioSourceBadges(assistant)',context),/<svg/);
  assert.match(vm.runInContext('studioLockedSourceField(source)',context),/<svg/);
  context.catalog={homey:true,devices:[]};
  assert.equal(vm.runInContext('studioSourceLocked(source)||studioActionLocked("page|local")',context),false);
  assert.equal(vm.runInContext('studioActionLocked(MqttModel.encode({broker:"ha-api",topic:"light.desk",payload:"toggle",event:"click"}))',context),true);
 }
});

test('shared panel hardware is read live without changing the saved design or using its cached status',async()=>{
 const snapshot=workspace.read(data(),first,owner);
 const cache={snapshot,draft:{expectedRevision:snapshot.revision,state:snapshot.state}};
 const hardware={id:first,firmware:'0.3.236',slotCount:4,initializedDisplays:3,connectors:[{id:0,type:3},{id:1,type:1}]};
 let reachable=true, reads=0;
 const runtime={
  data:{panelWorkspaces:{['homey:'+first]:cache},homeyConnection:{controllerId:owner.id}},
  persist(){throw new Error('Hardware reads must not persist a workspace.');},
  homey:{async call(method,route,payload){
   assert.equal(method,'GET');
   assert.equal(route,'/studio/controller/panel-workspace');
   assert.deepEqual(payload,{panelId:first,hardwareOnly:true});
   reads++;
   if(!reachable)throw new Error('offline');
   return {panelId:first,owner,hardware};
  }},
 };
 const client=new PanelWorkspace(runtime);
 const request={controller:'homey',panelId:first,hardwareOnly:true};
 assert.deepEqual(await client.request('GET',request),{panelId:first,owner,hardware});
 reachable=false;
 await assert.rejects(client.request('GET',request),/offline/);
 assert.equal(reads,2);
 assert.equal(runtime.data.panelWorkspaces['homey:'+first],cache);
});

test('Desktop routes the open Home Assistant panel to its own sources and saved placement',async()=>{
 const panelId='a63fe4',revision='a'.repeat(64),owner={kind:'home-assistant',id:'ha-test'};
 const calls=[];
 const workspace=new PanelWorkspace({data:{homeyConnection:{},homeAssistantConnection:{},
  panelWorkspaces:{['home-assistant:'+panelId]:{snapshot:{owner,revision,panelId,deviceChoices:true}}}},
  homey:{call:()=>assert.fail('Homey must not supply a Home Assistant panel')},
  homeAssistant:{request:async(...args)=>calls.push(args),placePanel:async(...args)=>calls.push(args)}});
 const sources=['studio-waste-ha:calendar.collections|waste-label-0'];
 await workspace.assistant('GET',{panelId},'catalogue');
 await workspace.assistant('POST',{panelId,kind:'heat',ignored:true},'devices');
 await workspace.assistant('POST',{panelId,sources},'values');
 await assert.rejects(workspace.assistant('POST',{panelId,revision:'b'.repeat(64)},'place'),/nieuwste versie/);
 await workspace.assistant('POST',{panelId,revision},'place');
 assert.deepEqual(calls,[
  ['GET','/studio/editor/catalogue',{}],
  ['POST','/studio/editor/devices',{kind:'heat'}],
  ['POST','/studio/live/values',{sources}],
  [panelId,owner.id,revision],
 ]);
});

test('Desktop keeps local, Homey and Assistant panel edits isolated, including stale placement',async()=>{
 const state=data(),id='000002',other='000001';
 state.panels[0].id=other;
 state.panels[1].id=id;
 const light='studio-light-room:hue-0123456789abcdef-12345678-1234-1234-1234-123456789012|onoff';
 state.panels[1].pages[0].devices=[{id:light}];
 const remote={id:'000003',name:'Assistant',controller:'home-assistant'};
 const placed=[];
 const runtime={
  data:{state,hardware:{panels:{[id]:{kind:'studio'},[other]:{kind:'studio'}},
   http:{panels:{[id]:{key:true},[other]:{key:true}}}},homeyConnection:{},homeySnapshot:{paired:[{id:first}]},
   homeAssistantConnection:{},linkedHaPanelIds:[other],hueConnection:{}},
  homeAssistant:{panels:async()=>[remote],status:()=>({panels:[]})},
  publication:()=>[{id,available:true,firmware:'0.3.300',configurationRevision:1,savedRevision:'a',activeRevision:'a',needsDeploy:false}],save:updated=>runtime.data.state=updated,
  deploy:async target=>placed.push(target),placement:{status:()=>({status:'succeeded'})},
  weather:{readSources:async()=>new Map(),search:async q=>[q]},
  hue:{lights:async()=>({values:new Map([[light,{id:'onoff',value:true}]])})}
 };
 const service=new PanelWorkspace(runtime);
 const target={controller:'desktop',panelId:id};
 assert.deepEqual(await service.index(),{panels:[{id,name:'second',controller:'desktop',hue:true,statusKey:[true,'0.3.300',1,'a','a',false]},remote],assistantIds:[other]});
 runtime.homeAssistant.panels=async()=>{throw new Error('offline');};
 assert.equal((await service.index()).panels[0].id,id);
 await assert.rejects(service.request('GET',{...target,panelId:other}),/niet gevonden/);
 const {snapshot}=await service.request('GET',target);
 assert.deepEqual(snapshot.state.panels.map(p=>p.id),[id]);
 const edit={...target,expectedOwner:snapshot.owner,expectedRevision:snapshot.revision,state:snapshot.state};
 edit.state.panels[0].pages[0].name='Lamp';
 const saved=await service.request('POST',edit);
 assert.deepEqual(runtime.data.state.panels[0],state.panels[0]);
 assert.equal((await service.request('GET',target)).snapshot.state.panels[0].pages[0].name,'Lamp');
 await assert.rejects(service.request('POST',edit),/elders/);
 await assert.rejects(service.request('POST',{...edit,action:'place'}),/elders/);
 await service.request('POST',{...target,expectedOwner:snapshot.owner,expectedRevision:saved.snapshot.revision,action:'place'});
 assert.deepEqual(placed,[id]);
 assert.deepEqual(await service.request('POST',{...target,action:'search',query:'Diepenveen'}),['Diepenveen']);
 const result=await service.request('POST',{...target,action:'values',sources:[light]});
 assert.equal(result.devices[0].capabilities[0].value,true);
 const removed=[];
 runtime.panels={remove:async panelId=>removed.push(panelId)};
 const remove={...target,action:'remove',expectedOwner:snapshot.owner,expectedRevision:saved.snapshot.revision};
 await assert.rejects(service.request('POST',remove),/Controleer/);
 remove.confirm=true;
 await assert.rejects(service.request('POST',{...remove,expectedRevision:snapshot.revision}),/elders/);
 await assert.rejects(service.request('POST',{...remove,panelId:other}),/niet gevonden/);
 await assert.rejects(service.request('POST',{...remove,expectedOwner:owner}),/opnieuw/);
 assert.deepEqual(removed,[]);
 assert.deepEqual(await service.request('POST',remove),{removed:true});
 assert.deepEqual(removed,[id]);
 delete runtime.data.hardware.http.panels[id];
 await assert.rejects(service.request('GET',target),/niet gevonden/);
});

test('Desktop shows controller logos per panel and keeps Hue sources locally editable',()=>{
 const environment={api(){},document:{addEventListener(){}},location:{protocol:'file:'},catalog:{homey:true},
  configuration:{homeyConnection:{}},esc:value=>value,DevicePages:require('../vendor/studio/settings/device-pages'),
  DisplayModel:require('../vendor/studio/settings/display-model'),MqttModel:require('../vendor/studio/settings/mqtt-model')};
 for(const file of ['connections-ui','panel-workspace-ui'])
  runInNewContext(readFileSync(require.resolve('../vendor/studio/settings/'+file+'.js'),'utf8'),environment);
 const card={id:first,pages:[]};
 assert.match(environment.desktopPanelLogos(card),/Homey/);
 assert.doesNotMatch(environment.desktopPanelLogos(card),/Home Assistant/);
 runInNewContext("desktopAssistantIds=['000001']",environment);
 assert.match(environment.desktopPanelLogos(card),/Homey.*Home Assistant/);
 assert.doesNotMatch(environment.desktopPanelLogos({id:'000003'},'home-assistant'),/Homey/);
 const source='studio-light-room:hue-0123456789abcdef-12345678-1234-1234-1234-123456789012|onoff';
 const html=environment.desktopPanelLogos({id:'000002',pages:[{devices:[{id:source}]}]},'desktop');
 assert.match(html,/Philips Hue/);
 assert.doesNotMatch(html,/Homey|Home Assistant/);
 assert.equal(environment.studioSourceController(source),undefined);
});

test('only the confirmed direct Assistant controller may remove its current panel',async()=>{
 const panelId='abcdef',expectedRevision='a'.repeat(64),expectedOwner={kind:'home-assistant',id:'ha'};
 const key='home-assistant:'+panelId,deleted=[];
 const snapshot={owner:expectedOwner,panelId,revision:expectedRevision};
 const runtime={data:{homeAssistantConnection:{},panelWorkspaces:{[key]:{snapshot}}},persist(){},
  homeAssistant:{workspace:async()=>({...snapshot,unchanged:true}),request:async(method,route,body)=>{
   if(method==='GET')return {syncRevision:'17'};
   deleted.push({route,body});
  }}};
 const service=new PanelWorkspace(runtime);
 const request={controller:'home-assistant',panelId,expectedOwner,expectedRevision,action:'remove',confirm:true};
 await assert.rejects(service.request('POST',{...request,peerId:'other'}),/Controleer/);
 await assert.rejects(service.request('POST',{...request,controller:'homey'}),/Controleer/);
 await assert.rejects(service.request('POST',{...request,expectedRevision:'old'}),/nieuwste/);
 assert.deepEqual(deleted,[]);
 await service.request('POST',request);
 assert.deepEqual(deleted,[{route:'/studio/panel/remove',body:{panelId,expectedRevision:'17'}}]);
 assert.equal(runtime.data.panelWorkspaces[key],undefined);
});

test('both Desktop card types use the same controls, details and confirmed publication status',()=>{
 const script=name=>readFileSync(require.resolve('../vendor/studio/settings/'+name+'.js'),'utf8');
 const studio=script('studio'),config=script('configuration');
 const p={id:'abcdef',name:'Test',room:'My home',pages:[{}],count:3};
 const live={available:true,needsDeploy:false,hasApplied:true};
 const env={state:{panels:[p]},panelPresence:()=>live,studioT:(key,fields)=>key.replace(/⟦(\d+)⟧/g,(_,n)=>fields[n]),
  publishingPanelId:null,esc:value=>value,overviewPreviewPage:()=>p.pages[0],deviceHTML:()=>'',svg:()=>'<svg></svg>',studioTrashIcon:()=>'*',
  panelFirmwareLabel:()=>'Firmware 0.3.343 · configuratie 2',DevicePages:{navigable:()=>p.pages}};
 runInNewContext(config.slice(config.indexOf('function panelPublicationControl('),config.indexOf('function panelSendStatus('))+
  studio.slice(studio.indexOf('function panelRestartButton('),studio.indexOf('function panelsView(')),env);
 const shared={target:{controller:'desktop'},index:1};
 for(const target of [undefined,shared]){
  const html=env.panelCard(p,target);
  assert.match(html,/Firmware 0.3.343 · configuratie 2.*Paneel is bijgewerkt.*Gekoppeld/);
  assert.match(html,/Mijn huis · Hoofdscherm \+ 3 knopmodules[\s\S]*1 actieve pagina[\s\S]*primary open-panel[\s\S]*panel-card-remove/);
  assert.doesNotMatch(html,/send-panel/);
  live.needsDeploy=true;
  assert.match(env.panelCard(p,target),/Nog niet op paneel geplaatst.*send-panel.*Op paneel plaatsen/);
  live.available=false;
  assert.match(env.panelCard(p,target),/send-panel.*disabled/);
  live.available=true;
  live.needsDeploy=false;
 }
 env.desktopAssistantWorkspace=()=>false;
 assert.doesNotMatch(env.panelCard(p,{target:{controller:'homey'},index:2}),/panel-card-remove|panel-more/);
 assert.doesNotMatch(env.panelCard(p,shared),/data-action="remove-panel"/);
 const peer={target:{controller:'homey',id:p.id,name:p.name},environment:'home-assistant',index:0};
 assert.doesNotMatch(env.panelCard(p,peer),/restart-panel/);
 peer.target.directControl=true;
 assert.match(env.panelCard(p,peer),/restart-panel/);
});

test('direct Assistant, local Hue and Homey cards share the layout and show the archive revision',()=>{
 const env={state:{panels:[]},catalog:{homey:true},configuration:{homeyConnection:{},panels:[]},api(){},
  document:{addEventListener(){}},location:{protocol:'file:'},esc:String,publishingPanelId:null,panelId:'original',
  studioT:(key,fields)=>key.replace(/⟦(\d+)⟧/g,(_,n)=>fields[n]),overviewPreviewPage:p=>p.pages[0],
  deviceHTML:()=>'',svg:()=>'<svg></svg>',studioTrashIcon:()=>'*',DevicePages:{navigable:(_,p)=>p.pages},IconLibrary:{withCustom:(_,render)=>render()}};
 for(const [name,start,end] of [
  ['configuration','function panelPresence','function panelMainDisplayRgb'],
  ['configuration','function panelPublicationControl','function panelSendStatus'],
  ['configuration','function panelFirmwareLabel','function applyPanelSetting'],
  ['controller-sync-ui','const versionedPanelFirmwareLabel','// Preserve'],
  ['studio','function panelRestartButton(','function panelsView('],['connections-ui'],['panel-workspace-ui'],
 ]){
  const source=readFileSync(require.resolve('../vendor/studio/settings/'+name+'.js'),'utf8');
  runInNewContext(start?source.slice(source.indexOf(start),source.indexOf(end)):source,env);
 }
 for(const needsDeploy of [false,true]){
  let reference;
  for(const [controller,title] of [['homey','Homey'],['home-assistant','Home Assistant'],['desktop','Philips Hue']]){
   const target={controller,id:'112233',name:'Test',hue:controller==='desktop'};
   const p={id:target.id,name:'Test',pages:[{}],count:3,room:'My home'};
   const status={id:p.id,available:true,needsDeploy,hasApplied:true,firmware:'0.3.343',
    configurationRevision:18,savedRevision:'3',activeRevision:needsDeploy?'2':'3'};
   env.configuration.panels=[status];
   env.state.panels=[p];
   env.list=controller==='homey'?[]:[target];
   runInNewContext('sharedPanelIndex=list;',env);
   const snapshot={owner:{kind:controller},panelId:p.id,panelStatus:status,state:{panels:[p]}};
   const html=controller==='homey'?env.panelCard(p):env.workspaceCardHTML({snapshot},target,0,'desktop');
   const classes=[...html.matchAll(/class="([^"]+)"/g)].map(match=>match[1]);
   reference??=classes;
   assert.deepEqual(classes,reference);
   assert.ok(html.includes('aria-label="'+title+'"'));
   assert.ok(html.includes('configuratie 18'));
   assert.equal(html.includes('Op paneel plaatsen'),needsDeploy);
   assert.equal(html.includes('Paneel is bijgewerkt'),!needsDeploy);
   assert.match(html,/Gekoppeld[\s\S]*open-panel[\s\S]*panel-card-remove/);
   if(controller==='home-assistant'){
    delete status.configurationRevision;
    assert.doesNotMatch(env.workspaceCardHTML({snapshot},target,0,'desktop'),/configuratie \d/);
   }
  }
 }
});

test('panel cards put the accessible restart action between Edit and Remove',()=>{
 for(const root of ['../vendor/studio/settings','../../homey-app/settings']){
  const source=readFileSync(require.resolve(root+'/studio.js'),'utf8');
  const panel={id:'123456',name:'Keuken',pages:[]};
  const env={state:{},panelPresence:()=>({}),studioT:(key,fields)=>key.replace(/⟦(\d+)⟧/g,(_,n)=>fields[n]),
   esc:String,panelFirmwareLabel:()=>'',panelPublicationControl:()=>'',overviewPreviewPage:()=>null,
   deviceHTML:()=>'',svg:()=>'<svg></svg>',studioTrashIcon:()=>'<svg></svg>',DevicePages:{navigable:()=>[]}};
  runInNewContext(source.slice(source.indexOf('function panelRestartButton('),source.indexOf('function panelsView(')),env);
  const html=env.panelCard(panel);
  assert.match(html,/Paneel bewerken<\/button>\s*<button [^>]*data-action="restart-panel" data-value="123456" [^>]*aria-label="Paneel Keuken herstarten"[^>]*><svg><\/svg><\/button>\s*<button [^>]*data-action="remove-panel" data-value="123456" aria-label="Paneel Keuken verwijderen" title="Paneel verwijderen"><svg><\/svg><\/button>/);
  assert.doesNotMatch(html,/panel-more|Meer opties/);
 }
});

for(const side of ['homey','assistant'])test('disconnect '+side+' immediately and retry only the old grant on the offline peer',async t=>{
 const {HomeAssistantConnection}=require('../src/home-assistant-link.cjs');
 const secrets={encrypt:value=>Buffer.from(value).toString('base64'),decrypt:value=>Buffer.from(value,'base64').toString()};
 const grant='a'.repeat(32),other=side==='homey'?'assistant':'homey';
 const data={homeyConnection:{controllerId:'hub',token:'homey-token'},homeAssistantConnection:{token:'assistant-token'},
  studioPeerLink:{fingerprint:JSON.stringify(['hub','ha']),encrypted:secrets.encrypt(JSON.stringify({grant,toHa:'first',toHomey:'second'}))}};
 let stored,release,forgotten;
 const waiting=new Promise(resolve=>{release=resolve;});
 const runtime={data,persist(){stored=structuredClone(data);},bootstrap:()=>({}),forgetInstallation:type=>{forgotten=type;}};
 runtime.homey=new HomeyConnection(runtime);
 runtime.homeAssistant=new HomeAssistantConnection(runtime,secrets);
 const requests=[];
 for(const [key,client,method] of [['homey',HomeyConnection,'call'],['assistant',HomeAssistantConnection,'request']]){
  t.mock.method(client.prototype,method,async function(verb,route,body){
   requests.push({key,verb,route,body});
   if(key===other)await waiting;
   return {revoked:true};
  });
 }
 await (side==='homey'?runtime.homey:runtime.homeAssistant).disconnect();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(forgotten,side==='homey'?'homey':'home-assistant');
 assert.equal(stored.studioPeerLink,undefined);
 assert.ok(!JSON.stringify(stored).includes(side+'-token'));
 assert.ok(JSON.stringify(stored).includes(other+'-token'));
 assert.equal(stored.pendingPeerRevocations[0][side],false);
 assert.equal(stored.pendingPeerRevocations[0][other],true);
 assert.equal(requests.length,2);
 const fresh={fingerprint:JSON.stringify(['hub','ha']),encrypted:secrets.encrypt(JSON.stringify({grant:'b'.repeat(32)}))};
 data.studioPeerLink=fresh;
 runtime.persist();
 const restart={...runtime,data:structuredClone(stored),persist(){}};
 release();
 await revokeStudioPeers(restart,other);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests.length,3);
 assert.equal(requests.at(-1).key,other);
 for(const {key,verb,route,body} of requests){
  assert.equal(verb,'POST');
  assert.equal(route,'/studio/controller/peer/revoke');
  assert.equal(body.expectedGrant,grant);
  assert.equal(body.expectedController,key==='homey'?'hub':'ha');
 }
 for(const profile of [restart.data,stored]){
  assert.equal(profile.pendingPeerRevocations,undefined);
  assert.deepEqual(profile.studioPeerLink,fresh);
 }
});
