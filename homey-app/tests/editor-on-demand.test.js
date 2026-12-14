'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Studio=require('../lib/Studio');

test('selective Homey preview only reads requested devices and capabilities',async()=>{
 const reads=[];
 const weatherSource='studio-open-meteo:52,6|measure_temperature';
 const rainSource='studio-homey-buienalarm|rain-chart';
 const context={
  app:{api:{devices:{async getDevice({id}){
   reads.push(id);
   return {name:'Device',capabilitiesObj:{onoff:{type:'boolean',value:true},dim:{type:'number',value:0.4},noise:{value:42}}};
  }}}},
  weather:{async readSources(sources){assert.deepEqual(sources,[weatherSource]);return new Map([[weatherSource,{id:'measure_temperature',value:12}],['not-requested|x',{value:123}]]);}},
  homeyWeather:{async readSources(sources){assert.deepEqual(sources,[rainSource]);return new Map([[rainSource,{id:'rain-chart',value:'dry'}]]);}},
 };
 const {devices}=await Studio.prototype.previewValues.call(context,['d|onoff','d|dim','d|dim','studio-system|time',weatherSource,rainSource]);
 assert.deepEqual(reads,['d']);
 assert.deepEqual(devices.map(device=>device.capabilities.map(cap=>[cap.id,cap.value])),
  [[['onoff',true],['dim',0.4]],[['measure_temperature',12]],[['rain-chart','dry']]]);
 await assert.rejects(Studio.prototype.previewValues.call(context,Array(129).fill('d|dim')),/Ongeldige lijst/);
});

for(const root of ['../settings','../../standalone-studio/vendor/studio/settings']){
 test(root+' opens Pages when the initial HTML did not load the example module',async()=>{
  const folder=path.resolve(__dirname,root);
  const source=fs.readFileSync(path.join(folder,'studio.js'),'utf8');
  const script=source.slice(source.indexOf("let infoGuide=''",source.indexOf('function render()')),source.indexOf('function infoGuideReady'));
  const card={dataset:{lampTemplatePreview:'lamp'},innerHTML:''};
  const lamp={id:'lamp',kind:'lamp'};
  const context=vm.createContext({
   view:'library',tab:'screens',state:{pageTemplates:[lamp]},studioVisible:()=>true,studioT:s=>s,
   render(){vm.runInContext('loadVisiblePreviewExamples()',context);},
   DevicePages:{resolve:(_state,id)=>id===lamp.id?lamp:null},
   pageTemplatePreview:template=>template.id,
   document:{querySelectorAll:()=>[card]}
  });
  context.loadStudioAsset=async name=>{
   assert.match(name,/^visual-examples\.js\?v=/);
   context.StudioVisualExamples={templateLampOverview(){},dispose(){}};
  };
  vm.runInContext(script+'; selectLibraryTab("pages")',context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(context.tab,'pages');
  assert.equal(card.innerHTML,lamp.id);
 });
 test(root+' releases a guide when its scripts finish loading after leaving Info',async()=>{
  const source=fs.readFileSync(path.resolve(__dirname,root,'studio.js'),'utf8');
  const script=source.slice(source.indexOf("let infoGuide=''"),source.indexOf('function infoView()'));
  const requests=new Map();
  let disposed=false;
  const context=vm.createContext({
   view:'info',studioVisible:()=>true,devicePagePreviewState:{selected:null},
   render(){assert.fail('An inactive guide must not render again');},
   loadStudioAsset(name){return new Promise(resolve=>requests.set(name,resolve));},
  });
  vm.runInContext(script,context);
  const load=vm.runInContext("infoGuide='developer'; loadInfoGuide(infoGuide)",context);
  context.view='panels';
  context.StudioDocumentation={dispose(){disposed=true;}};
  context.StudioDeveloperDocumentation={html:'Guide'};
  for(const resolve of requests.values())resolve();
  await load;
  assert.equal(requests.size,2);
  assert.equal(disposed,true);
  assert.equal(context.StudioDocumentation,undefined);
  assert.equal(context.StudioDeveloperDocumentation,undefined);
 });
 test(root+' refreshes each new catalogue choice and retries after a failed read',async()=>{
  const source=fs.readFileSync(path.resolve(__dirname,root,'controller-sync-ui.js'),'utf8');
  const pending=[],messages=[],opened=[];
  const button=()=>({dataset:{},isConnected:true,setAttribute(){},removeAttribute(){}});
  const context=vm.createContext({
   state:{},editor:{},catalog:{selectiveLive:true,complete:true,devices:[{id:'old-lamp'}]},
   studioVisible:()=>true,toast:message=>messages.push(message),
   api(method,route){
    assert.equal(method,'GET');
    assert.equal(route,'/studio/editor/catalogue');
    return new Promise((resolve,reject)=>pending.push({resolve,reject}));
   },
  });
  vm.runInContext(source.slice(source.indexOf('let catalogueLoad;'),source.indexOf('function previewSources')),context);
  const open=opener=>vm.runInContext('openWithEditorCatalogue(opener, onOpen)',Object.assign(context,{
   opener,onOpen:()=>opened.push(context.catalog.devices.map(device=>device.id)),
  }));
  const first=open(button()),second=open(button());
  assert.equal(pending.length,1);
  assert.deepEqual(opened,[]);
  pending.shift().resolve({devices:[{id:'old-lamp'},{id:'new-lamp'}]});
  await Promise.all([first,second]);
  assert.deepEqual(opened,[['old-lamp','new-lamp'],['old-lamp','new-lamp']]);

  const failed=open(button());
  pending.shift().reject(new Error('Controller unavailable'));
  await failed;
  assert.deepEqual(messages,['Controller unavailable']);
  assert.equal(opened.length,2);

  const obsolete=open(button());
  context.state={};
  const retry=open(button());
  assert.equal(pending.length,2);
  pending.shift().resolve({devices:[{id:'other-workspace'}]});
  await obsolete;
  assert.equal(opened.length,2);
  pending.shift().resolve({devices:[{id:'renamed-lamp'}]});
  await retry;
  assert.deepEqual(opened[2],['renamed-lamp']);
 });
 test(root+' loads editor assets and the full catalogue on demand',async()=>{
  const folder=path.resolve(__dirname,root);
  const index=fs.readFileSync(path.join(folder,'index.html'),'utf8');
  assert.doesNotMatch(index,/<script src="(?:custom-icon-font|developer-documentation|documentation|visual-examples)\.js/);
  const calls=[];
  const context=vm.createContext({
   state:{},catalog:{selectiveLive:true,devices:[],flows:[]},
   studioVisible:()=>true,studioPoll(){},toast:message=>assert.fail(message),
   document:{querySelectorAll:selector=>selector==='[data-energy-live-preview]'?[]:[
    {dataset:{previewSource:'d|onoff'},closest:()=>null},
    {dataset:{previewSources:'d|onoff d|dim studio-system|time'},closest:()=>null},
    {dataset:{previewSource:'hidden|temperature'},closest:()=>({})},
   ]},
   MqttModel:require('../settings/mqtt-model'),SystemValues:require('../settings/system-values'),refreshActionPreviews(){},
   async api(method,route,body){
    calls.push({method,route,body});
    if(method==='GET')return {devices:[],flows:[{id:'flow'}],zones:[]};
    return {devices:[{id:'d',capabilities:[{id:'onoff',value:true}]}]};
   },
  });
  const source=fs.readFileSync(path.join(folder,'controller-sync-ui.js'),'utf8');
  vm.runInContext(source.slice(source.indexOf('let catalogueLoad;'),source.indexOf('let controllerRefreshBusy')),context);
  await vm.runInContext('refreshControllerValues()',context);
  assert.equal(calls[0].route,'/studio/live/values');
  assert.deepEqual(Array.from(calls[0].body.sources),['d|onoff','d|dim']);
  await vm.runInContext('Promise.all([ensureEditorCatalogue(),ensureEditorCatalogue()])',context);
  await vm.runInContext('ensureEditorCatalogue()',context);
  assert.deepEqual(calls.map(call=>call.method),['POST','GET']);
  vm.runInContext("catalog.devices = [{id:'d',capabilities:[{id:'onoff'},{id:'unused'}]},{id:'all-unused',capabilities:[{id:'x'}]}]; releaseEditorCatalogue()",context);
  assert.equal(context.catalog.complete,undefined);
  assert.equal(context.catalog.flows.length,0);
  assert.deepEqual(Array.from(context.catalog.devices,device=>[device.id,Array.from(device.capabilities,cap=>cap.id)]),[['d',['onoff']]]);
 });
}

test('editor catalogue reads only relative cards for numeric writable functions and keeps only triggerable Flow choices',async()=>{
 const calls=[];
 const context={
  app:{log:assert.fail,api:{
   devices:{getDevices:async()=>({room:{id:'room',capabilitiesObj:{
    dim:{id:'dim',type:'number',setable:true},onoff:{id:'onoff',type:'boolean',setable:true},
    measure:{id:'measure',type:'number',setable:false},
   }}})},
   flow:{getFlows:async()=>({yes:{id:'yes',name:'Yes',triggerable:true},no:{id:'no'}}),
    getAdvancedFlows:async()=>({a:{id:'a',name:'Advanced',triggerable:true}})},
  }},
  homey:{settings:{get:()=>({})}},
  incidents:{categories:()=>[]},
  logicCapabilities:async()=>[],
  homeyWeather:{catalogue:async()=>[]},homeyDefaultWeather:{catalogue:async()=>[]},weather:{catalogue:async()=>[]},
  buttonActions:{async relativeActionRange(id,capability){calls.push([id,capability]);return {min:-1,max:1};}},
 };
 const result=await Studio.prototype.catalogue.call(context);
 assert.deepEqual(calls,[['homey:device:room:dim_relative','dim']]);
 assert.deepEqual(result.flows.map(flow=>flow.id),['yes','a']);
 assert.deepEqual(result.devices.find(device=>device.id==='room').capabilities[0].relative,{min:-1,max:1});
});

test('both library renderers count direct and button-linked screens once per panel',()=>{
 const state={
  screens:[
   {id:'main',mainButtons:{actions:['screen|target']}},
   {id:'target'},
   {id:'parked-target'},
   {id:'unused'},
  ],
  modules:[{id:'parked-module',longpressActions:['screen|parked-target']}],
  panels:[
   {name:'Kitchen',pages:[
    {screen:'main',modules:[],parkedModules:{2:'parked-module'}},
    {screen:'target',modules:[]},
   ]},
   {name:'Hall',pages:[{screen:'target',modules:[]}]},
  ],
 };
 for(const settings of ['../settings','../../standalone-studio/vendor/studio/settings']){
  const ButtonFaces=require(settings+'/button-faces.js');
  const source=fs.readFileSync(path.join(__dirname,settings,'studio.js'),'utf8');
  const start=source.indexOf('function libraryScreenUsage()');
  const end=source.indexOf('function libraryDesignCard(',start);
  const context={ButtonFaces,state};
  vm.createContext(context);
  const usage=vm.runInContext(source.slice(start,end)+'\nlibraryScreenUsage()',context);
  assert.deepEqual(Array.from(usage.get('main')),['Kitchen']);
  assert.deepEqual(Array.from(usage.get('target')),['Kitchen','Hall']);
  assert.deepEqual(Array.from(usage.get('parked-target')),['Kitchen']);
  assert.equal(usage.has('unused'),false);
 }
});
