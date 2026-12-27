'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const HomeyConnection=require('../src/homey-connection.cjs');

const id='a63fe4', mac='b8:1f:3f:a6:3f:e4', address='192.0.2.21';
const designToken='12345678';
const firmware='0.3.218';

function fixture(){
 const events=[];
 const runtime={
  data:{homeyConnection:{controllerId:'homey-test'}},
  persist(){},
  panels:{
   data:{panels:{[id]:{id,mac,kind:'studio',name:'Desktop panel'}}},live:new Map(),
   httpPanels:{selected:()=>true,pairing:()=>({address}),async remove(id){events.push(['remove',id]);}},
   native:{
    read:async()=>({info:{firmware,diagnostics:{mac}},designToken,designSize:3136}),
    readConfiguration:async()=>({panelId:id,controller:{kind:'desktop'}}),
    async openPairing(){events.push(['open',id]);return 'ABCDE';},
   },
  },
 };
 const homey=new HomeyConnection(runtime);
 const editor={syncRevision:'homey-revision',paired:[],configuration:{desktopHandover:true,panels:[]},state:{panels:[]}};
 homey.load=async()=>structuredClone(editor);
 return {homey,editor,runtime,events};
}
test('Desktop omits USB setup only for a live Studio response from the expected MAC',async()=>{
 const {homey,runtime}=fixture();
 Object.assign(runtime.panels.data.panels[id],{address});
 const reports=[];
 homey.call=async(_method,route,body)=>reports.push([route,body]);
 runtime.panels.inspect=async()=>({kind:'studio',address,mac});
 assert.equal((await homey.prepareHomeyPairing()).studioPanelReachable,false);
 runtime.panels.inspect=async()=>({kind:'studio',discovery:'http',address,mac});
 assert.equal((await homey.prepareHomeyPairing()).studioPanelReachable,true);
 assert.deepEqual(reports,[['/studio/panel/discovery',{address,mac}]]);
});

test('USB installation reports the overview refresh only after Homey responds',async()=>{
 const {homey,editor,events}=fixture();
 homey.call=async(_method,route,payload)=>{
  assert.equal(route,'/studio/panel/install-from-usb');
  assert.equal(payload.unpaired,true);
  events.push('Homey finished pairing and placing');
  return {id,reconnected:true,starterPlaced:true};
 };
 homey.load=async()=>{
  events.push('load overview');
  return editor;
 };
 const result=await homey.installPanel({address,mac,code:'ABCDE',unpaired:true},()=>events.push('show overview refresh'));
 assert.deepEqual(events,['Homey finished pairing and placing','show overview refresh','load overview']);
 assert.equal(result.starterPlaced,true);
});

test('Desktop reuses the same USB request ID when Homey loses the reply',async()=>{
 const {homey,editor,runtime}=fixture();
 runtime.data.homeyConnection.token='paired-client';
 homey.load=async()=>editor;
 const attempts=[];
 homey.request=async(_path,body)=>{
  attempts.push(body);
  if(attempts.length===1)throw Object.assign(new Error('Homey timed out'),{statusCode:504});
  return {id,reconnected:true,starterPlaced:true};
 };
 const result=await homey.installPanel({address,mac,code:'ABCDE',unpaired:true});
 assert.equal(result.starterPlaced,true);
 assert.equal(attempts.length,2);
 assert.deepEqual(attempts[0],attempts[1]);
});
test('Desktop offers a standalone panel in Homey and resumes placement after the user adds it',async()=>{
 const {homey,editor,runtime,events}=fixture();
 assert.deepEqual(homey.setupPanels(editor),[{id,name:'Desktop panel',target:'desktop'}]);
 homey.call=async(_method,route,body)=>{
  events.push([route,body]);
  if(route==='/studio/panel/handover'){
   return {id,confirmationRequired:true};
  }
  assert.equal(route,'/studio/panel/handover/start');
  editor.state.panels=[{id}];
  return {status:'succeeded'};
 };
 // An unaccepted offer does not register a device or start placement.
 assert.deepEqual(await homey.syncPanel(id),{id,addInHomey:true});
 assert.deepEqual(await homey.syncPanel(id),{id,addInHomey:true});
 assert.deepEqual(events,[
  ['open',id],
  ['/studio/panel/handover',{address,mac,code:'ABCDE',designToken}],
  ['/studio/panel/handover',{address,mac,designToken}],
 ]);
 assert.equal(runtime.operationBusy,false);
 assert.equal(runtime.panels.data.panels[id].homeyControllerId,undefined);
 editor.paired=[{id,mac,handoverPending:true}];
 editor.configuration.panels=[{id,name:'Panel 1',available:true,needsDeploy:true,firmware}];
 const result=await homey.syncPanel(id);
 assert.deepEqual(result.editor.state.panels,[{id}]);
 assert.equal(events[3][0],'/studio/panel/handover/start');
 assert.equal(events[3][1].expectedRevision,'homey-revision');
 assert.deepEqual(events[4],['remove',id]);
 assert.equal(runtime.panels.data.panels[id].homeyControllerId,'homey-test');
 assert.deepEqual(runtime.data.homeyPanelHandover,{});
});

test('returning from Homey leaves its already placed design alone',async()=>{
 const {homey,editor,runtime,events}=fixture();
 homey.call=async()=>({id,confirmationRequired:true});
 assert.deepEqual(await homey.syncPanel(id),{id,addInHomey:true});
 editor.paired=[{id,mac}];
 editor.configuration.panels=[{id,name:'Panel 1',available:true,needsDeploy:true,firmware}];
 editor.state.panels=[{id}];
 homey.call=async(_method,route)=>{
  assert.equal(route,'/studio/panel/handover/start','Verify the handover instead of placing a Homey draft');
  return {status:'succeeded'};
 };
 assert.equal((await homey.syncPanel(id)).id,id);
 assert.deepEqual(events,[['open',id],['remove',id]]);
 assert.equal(runtime.panels.data.panels[id].homeyControllerId,'homey-test');
});

test('a known unavailable Homey device is repaired by MAC and keeps its Homey ID and saved design',async()=>{
 const {homey,editor,runtime,events}=fixture();
 const homeyId='btn_a63fe4';
 editor.paired=[{id:homeyId,mac:'B8-1F-3F-A6-3F-E4'}];
 editor.configuration.panels=[{id:homeyId,name:'Original panel',available:false,needsDeploy:true,firmware}];
 editor.state.panels=[{id:homeyId,pages:[{id:'my-original-page'}]}];
 assert.deepEqual(homey.setupPanels(editor),[{id:homeyId,name:'Original panel',sourceId:id,target:'repair',pending:false}]);
 homey.call=async(method,route,body)=>{
  if(route==='/studio/panel/handover'){
   assert.equal(body.mac,mac);
   editor.configuration.panels[0].available=true;
   return {id:homeyId,alreadyAdded:true,handoverPending:true};
  }
  assert.equal(route,'/studio/panel/handover/start');
  assert.equal(body.panelId,homeyId);
  return {status:'succeeded'};
 };
 const result=await homey.syncPanel(homeyId);
 assert.equal(result.editor.state.panels[0].pages[0].id,'my-original-page');
 assert.deepEqual(events,[['open',id],['remove',id]]);
 assert.equal(runtime.panels.data.panels[id].homeyControllerId,'homey-test');
});

test('a failed placement keeps the transfer recoverable without requesting another code',async()=>{
 const {homey,editor,runtime,events}=fixture();
 editor.paired=[{id,mac,handoverPending:true}];
 editor.configuration.panels=[{id,name:'Panel 1',available:true,needsDeploy:true,firmware}];
 const routes=[];
 homey.call=async(method,route)=>{
  routes.push(route);
  return {status:'failed',error:'Paneel is niet bereikbaar'};
 };
 await assert.rejects(homey.syncPanel(id),/niet bereikbaar/);
 assert.deepEqual(routes,['/studio/panel/handover/start']);
 assert.deepEqual(events,[]);
 assert.equal(runtime.operationBusy,false);
});

test('saved Homey panels are selectable and only the selected Homey design is placed',async()=>{
 const {homey,editor,runtime}=fixture();
 const other='221100';
 runtime.panels.data.panels={};
 editor.configuration.panels=[id,other].map(id=>({id,name:id,available:true,needsDeploy:true}));
 editor.state.panels=[{id},{id:other}];
 editor.paired=[{id,mac},{id:other,mac:'00:00:00:22:11:00'}];
 assert.deepEqual(homey.setupPanels(editor).map(panel=>panel.id),[id,other]);
 homey.call=async(method,route,body)=>{
  assert.equal(route,'/studio/deploy/start');
  assert.equal(body.panelId,other);
  return {status:'succeeded'};
 };
 assert.equal((await homey.syncPanel(other)).id,other);
});

test('a fresh Desktop connection only downloads existing Homey designs, even if a draft needs placement',async()=>{
 const {homey,editor,runtime}=fixture();
 const other='221100';
 runtime.panels.data.panels={};
 editor.configuration.panels=[id,other].map(id=>({id,name:id,available:true,needsDeploy:true}));
 editor.state.panels=[{id},{id:other}];
 editor.paired=[{id,mac},{id:other,mac:'00:00:00:22:11:00'}];
 homey.connect=async()=>editor;
 homey.call=async()=>assert.fail('Fresh Desktop must not call a panel operation');
 assert.deepEqual(await homey.connectForSetup('test'),{editor,panels:[],downloadOnly:true});
});

test('a local panel still enters setup when Homey has other panels',async()=>{
 const {homey,editor}=fixture();
 const other='221100';
 editor.configuration.panels=[{id:other,name:'Existing Homey panel'}];
 editor.paired=[{id:other,mac:'00:00:00:22:11:00'}];
 homey.connect=async()=>editor;
 const result=await homey.connectForSetup('test');
 assert.equal(result.downloadOnly,false);
 assert.deepEqual(result.panels,[{id,name:'Desktop panel',target:'desktop'}]);
});

test('adding Homey leaves the shared Home Assistant design out of panel setup',async()=>{
 const {homey,editor,runtime,events}=fixture();
 const inherited={viaHomey:true,panels:[{id,name:'Existing Home Assistant design'}]};
 runtime.homeAssistant={status:()=>inherited,refreshInherited:()=>new Promise(()=>{})};
 homey.connect=async(_connection,sync)=>{
  assert.equal(sync,false);
  return editor;
 };
 homey.call=async()=>assert.fail('Linking Homey must not access the physical panel');
 assert.deepEqual(await homey.connectForSetup('test'),{editor,panels:[],downloadOnly:true});
 await assert.rejects(homey.syncPanel(id));
 assert.deepEqual(events,[]);
});

test('no physical panel yields no target, and a foreign archive cannot be transferred',async()=>{
 const {homey,editor,runtime,events}=fixture();
 const local=runtime.panels.data.panels;
 runtime.panels.data.panels={};
 editor.state.panels=[{id}];
 assert.deepEqual(homey.setupPanels(editor),[]);
 runtime.panels.data.panels=local;
 runtime.panels.native.readConfiguration=async()=>({panelId:id,controller:{kind:'desktop',host:'home-assistant'}});
 await assert.rejects(homey.syncPanel(id),/verified Desktop configuration/);
 assert.deepEqual(events,[]);
});

test('Desktop protects an existing design when Homey cannot preserve drafts',async()=>{
 const {homey,runtime,events}=fixture();
 runtime.data.state={version:1,panels:[{id,pages:[]}],screens:[],modules:[],palette:[]};
 runtime.data.hardware=runtime.panels.data;
 await assert.rejects(homey.transferPanel(runtime.panels.data.panels[id],'homey-test'),/without replacing it/);
 assert.deepEqual(events,[]);
 homey.call=async(_method,_route,body)=>body;
 const result=await homey.transferPanel(runtime.panels.data.panels[id],'homey-test',{preserveSupported:true});
 assert.equal(result.design.mode,'preserve');
 assert.equal(result.design.saved.panels[0].id,id);
});

test('Homey rejects missing and incomplete codes before contacting a controller',async()=>{
 const {homey,runtime}=fixture();
 const previous=runtime.data.homeyConnection;
 homey.request=()=>assert.fail('unexpected request');
 await assert.rejects(homey.connect('  '),/Enter the connection code/);
 for(const code of ['12345','https://example.org','buttonplus-studio://192.0.2.1:443/short?api=2'])
  await assert.rejects(homey.connect(code),/Paste the full connection code/);
 assert.equal(runtime.data.homeyConnection,previous);
});

test('Homey distinguishes code, installation and network failures without replacing saved credentials',async()=>{
 const {homey,runtime}=fixture();
 const previous=runtime.data.homeyConnection;
 const connection='buttonplus-studio://192.0.2.1:443/'+'b'.repeat(48)+'?api=2';
 for(const [statusCode,expected] of [[401,/expired/],[404,/installed and running/],[undefined,/local network/]]){
  homey.request=async()=>{throw Object.assign(new Error('private data'),{statusCode});};
  await assert.rejects(homey.connect(connection),expected);
  assert.equal(runtime.data.homeyConnection,previous);
 }
 homey.request=async()=>({token:'fixture',controllerId:'next'});
 homey.load=async()=>{throw new Error('load failed');};
 await assert.rejects(homey.connect(connection),/load failed/);
 assert.equal(runtime.data.homeyConnection,previous);
});

test('a late Homey reply cannot overwrite a newer connection',async()=>{
 const {homey,runtime}=fixture();
 const pending=Promise.withResolvers();
 homey.request=()=>pending.promise;
 const linking=homey.connect('buttonplus-studio://192.0.2.1:443/'+'a'.repeat(48)+'?api=2');
 const replacement=runtime.data.homeyConnection={controllerId:'newer'};
 pending.resolve({token:'fixture'});
 await assert.rejects(linking,{code:'CONFIGURATION_CONFLICT'});
 assert.equal(runtime.data.homeyConnection,replacement);
});

test('USB offers are shown before refreshing the Homey device list',async()=>{
 const {homey}=fixture();
 homey.call=async()=>({id,confirmationRequired:true});
 homey.load=async()=>assert.fail('premature refresh');
 const result=await homey.installPanel({address,mac,code:'ABCDE',unpaired:true},()=>assert.fail('premature refresh'));
 assert.equal(result.confirmationRequired,true);
 assert.equal(result.homeyConnected,true);
});

test('new Homey panels wait for the verified starter on the USB MAC without repeating registration',async()=>{
 for(const expected of [true,false]){
  const {homey}=fixture();
  const routes=[];
  const status={panels:[{id,active:true,verified:true,connected:true}],publication:[{id,hasApplied:true}]};
  homey.call=async(method,route)=>{
   routes.push(route);
   if(method==='POST')return {id};
   return status;
  };
  homey.load=async()=>({status,paired:[{id,mac:expected?mac:'other'}],state:{panels:[{id,starterVersion:1}]}});
  const result=await homey.installPanel({address,mac,code:'ABCDE',unpaired:true});
  assert.equal(result.starterPlaced,expected);
  assert.deepEqual(routes,['/studio/panel/install-from-usb','/studio/status']);
 }
});
