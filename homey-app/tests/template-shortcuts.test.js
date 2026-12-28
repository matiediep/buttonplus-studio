'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');

const sourcePage=(id,templateId)=>({id,name:id,enabled:true,screen:null,modules:[],templateId});
const light=index=>({id:'lamp'+index,name:'Lamp '+index,status:'lamp'+index+'|onoff',power:'toggle|lamp'+index+'|onoff',
 actions:['toggle|lamp'+index+'|onoff',null,null,null,null]});

function readRecords(wire){
 const records=new Map();
 for(let offset=1;offset<wire.length;){
  const length=wire.readUInt32LE(offset+3);
  records.set(wire[offset]+':'+wire[offset+1],wire.subarray(offset+7,offset+7+length));
  offset+=7+length;
 }
 return records;
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages');
 const Weather=require(root+'/settings/weather-templates');
 const Icons=require(root+'/settings/icon-library');
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const hardware={info:{firmware:'0.3.219',connectors:[{id:0,type:2},{id:1,type:1},{id:2,type:1},{id:4,type:1}]}};
 const shortcut={page:'local',gesture:'click',templateButton:true};

 const [station]=Weather.sources({devices:[{id:'local-weather',name:'Local station',class:'weather',driverId:'homey:app:local:weather',
  capabilities:[{id:'current_temp',type:'number',getable:true,value:12},
   {id:'recap',type:'string',getable:true,value:'Onbewolkt'}]}]});
 const forecast=Weather.pageSource(station);
 function fixture(){
  const local={id:'local-template',name:'Local weather station',buttonName:'Lokaal weer',buttonIcon:'sun',kind:'fixed',screen:null,modules:[]};
  const fixed={...sourcePage('home'),modules:['module']};
  const weather={...sourcePage('weather','weather-template'),navigation:{7:shortcut}};
  // Non-contiguous physical connectors cover the same layout rules as a standard panel.
  const lamp={...sourcePage('lights','lamp-template'),returnPage:'home',devices:[light(1)],navigation:{9:shortcut}};
  const heat={...sourcePage('heat','heat-template'),devices:[{}]};
  const panel={id:'panel',name:'Panel',count:3,barSlots:[1,2,4],
   pages:[fixed,weather,lamp,sourcePage('local',local.id)]};
  const state={version:1,screens:[],modules:[{id:'module',name:'Module',left:'',right:'',actions:['none','none']}],
   pageTemplates:[local,{id:'weather-template',name:'Weer',kind:'weather',today:'today-full',forecast},
    {id:'lamp-template',name:'Licht',kind:'lamp',overview:'status',controls:Pages.defaultLampControls,fields:[]},
    {id:'heat-template',name:'Warmte',kind:'heat'}],panels:[panel]};
  return {state,local,fixed,weather,lamp,heat,panel};
 }

 test(root+' resolves the page status light only on active generated shortcuts',async()=>{
  const {state,local,panel,weather,lamp}=fixture();
  const weatherButton=Pages.navigationKeys(panel).find(button=>Pages.shortcutSlot(state,panel,weather,button));
  weather.navigation={[weatherButton]:shortcut};
  const status={source:'washer|state',matches:[{value:'Run',colorId:'bright-red',brightness:35}]};
  local.defaultButton={id:'default',name:'Page',left:'Weather',right:'',actions:['none','none'],
   buttonLayouts:[{type:1,size:'auto'},null],ledColors:[{status},null]};
  for(const [page,button] of [[weather,weatherButton],[lamp,9]])
   assert.equal(Pages.shortcutOptions(state,panel,page,button).lighting.status,status);
  const compiled=await compileDesign(state,panel.id,{info:{...hardware.info,firmware:'0.3.396'}});
  const records=readRecords(compiled.wire);
  for(const [page,button] of [[2,weatherButton],[3,9]]){
   const table=records.get('30:'+page);
   assert.equal(table.readUInt16LE(2*(button-1)),24);
   assert.equal(table[30],89);
  }
  assert.equal(compiled.values.filter(item=>item.source===status.source).length,1);
  lamp.devices=Array.from({length:10},(_,i)=>light(i+1));
  assert.equal(Pages.shortcutOptions(state,panel,lamp,9),undefined);
 });
 test(root+' updates all linked lighting pages by ID and keeps each page’s devices',async()=>{
  const {state,panel,lamp}=fixture();
  const linked=Pages.resolve(state,lamp.templateId);
  const copy={...linked,id:'unlinked-copy'};
  state.pageTemplates.unshift(copy);
  function addPanel(id,templateId,device){
   const next=structuredClone(panel);
   next.id=id;
   Object.assign(next.pages[2],{templateId,devices:[light(device)]});
   state.panels.push(next);
   return next;
  }
  const second=addPanel('second-panel',linked.id,2);
  const other=addPanel('unrelated-panel',copy.id,3);
  const DesktopPlacement=require('../../standalone-studio/src/features/placement/DesktopPlacement.cjs');
  const Studio=require('../lib/Studio');
  const desktopPlacement=new DesktopPlacement({data:{state}});
  const signature=id=>root==='..'?Studio.prototype.designSignature(state,id):desktopPlacement.signature(id);
  assert.deepEqual(Pages.references(state,copy.id).panels.map(item=>item.id),[other.id]);
  assert.deepEqual(Pages.references(state,linked.id).panels.map(item=>item.id),[panel.id,second.id]);
  const listHardware={info:{...hardware.info,firmware:'0.3.235'}};
  async function compilePanel(item){
   const design=await compileDesign(state,item.id,listHardware);
   const records=readRecords(design.wire);
   return {lighting:records.get('15:3'),sources:design.values.map(binding=>binding.source)};
  }
  const before=await Promise.all(state.panels.map(compilePanel));
  const savedRevisions=state.panels.map(item=>signature(item.id));
  linked.name='Nieuwe naam';
  linked.lampPress='toggle';
  linked.appearance={background:'#243547'};
  const after=await Promise.all(state.panels.map(compilePanel));
  for(const [index,item] of [panel,second].entries()){
   assert.notEqual(signature(item.id),savedRevisions[index]);
   assert.equal(after[index].lighting[3]&0x60,0x60);
   assert(after[index].lighting.includes(Buffer.from([0x24,0x35,0x47])));
   assert(!before[index].lighting.includes(Buffer.from([0x24,0x35,0x47])));
   const device='lamp'+(index+1);
   assert(after[index].sources.includes(device+'|onoff'));
   assert(!after[index].sources.includes('lamp'+(2-index)+'|onoff'));
   assert.equal(Pages.applyFixed(state,item).pages[2].templateId,linked.id);
   assert.deepEqual(Pages.applyFixed(state,item).pages[2].devices,[light(index+1)]);
  }
  assert.equal(signature(other.id),savedRevisions[2]);
  assert.deepEqual(after[2],before[2]);
 });

 test(root+' uses a template face only on available buttons',()=>{
  const {state,local,fixed,weather,lamp,heat,panel}=fixture();
  const freeWeather=Pages.navigationKeys(panel).filter(button=>button>2&&
   !Weather.pageKeys(panel,state.pageTemplates[1]).some(key=>key.button===button));
  assert(freeWeather.length);
  for(const button of Pages.navigationKeys(panel)){
   assert.equal(Pages.shortcutSlot(state,panel,weather,button),freeWeather.includes(button));
   assert.equal(Pages.shortcutSlot(state,panel,lamp,button),button===9);
   assert.equal(Pages.shortcutSlot(state,panel,heat,button),button===9);
  }
  assert.equal(Pages.shortcutSlot(state,{count:1},lamp,3),false);
  fixed.navigation={3:shortcut};
  assert.deepEqual(Pages.shortcutFace(state,panel,fixed,3),{page:'local',label:'Lokaal weer',icon:'sun'});
  delete local.buttonName;
  delete local.buttonIcon;
  assert.deepEqual(Pages.shortcutFace(state,panel,fixed,3),{page:'local',label:'Local weather station',icon:'next'});
  state.modules[0].doubleActions=['back','none'];
  assert.equal(Pages.shortcutFace(state,panel,fixed,3),undefined);
  assert.equal(Pages.activeNavigationEntry(state,panel,fixed,3),undefined);
  for(const id of Object.values(Pages.shortcutIcons))assert(Icons.get(id),id);
 });

 test(root+' updates the existing static navigation label and icon from its target template',async()=>{
  const {state,local,fixed,panel}=fixture();
  fixed.navigation={3:{page:'local',gesture:'click'}};
  const module=state.modules[0];
  Object.assign(module,{icons:['next',null],topLabels:['Old label',''],buttonLayouts:[{type:3,size:28,labelSize:18},{type:1,size:'auto'}]});
  assert.deepEqual(Pages.shortcutFace(state,panel,fixed,3),{page:'local',label:'Lokaal weer',icon:'sun',keepLayout:true});
  const first=readRecords((await compileDesign(state,panel.id,hardware)).wire).get('3:1');
  assert(first.includes('Lokaal weer'));
  delete local.buttonName;
  local.buttonIcon='moon';
  assert.equal(Pages.shortcutFace(state,panel,fixed,3).label,'Old label');
  const second=readRecords((await compileDesign(state,panel.id,hardware)).wire).get('3:1');
  assert(second.includes('Old label'));
  assert.notDeepEqual(first,second);
  delete local.buttonIcon;
  assert.equal(Pages.shortcutFace(state,panel,fixed,3),undefined);
 });

 test(root+' recompiles changes to the appearance of a weather template shared by two placed pages',async()=>{
  const {state,weather,panel}=fixture();
  const second=structuredClone(panel);
  second.id='second-panel';
  second.pages=[{...weather,id:'weather-copy',navigation:undefined}];
  state.panels.push(second);
  const template=Pages.resolve(state,weather.templateId);
  template.appearance={backgroundId:'bright-red',buttonText:'#112233'};
  const palette=require(root+'/settings/color-palette');
  state.palette=palette.defaults();
  const old=state.panels.map(item=>Pages.templateAppearanceSignature(state,item));
  state.palette.find(color=>color.id==='bright-red').color='#243547';
  for(const [index,item] of state.panels.entries()){
   assert.notEqual(Pages.templateAppearanceSignature(state,item),old[index]);
   const records=readRecords((await compileDesign(state,item.id,hardware)).wire);
   assert(records.get('2:'+(index===0?2:1)).includes(Buffer.from([0x24,0x35,0x47])));
  }
  const before=Pages.templateAppearanceSignature(state,panel);
  state.palette.find(color=>color.id==='bright-red').name='Renamed without changing the color';
  assert.equal(Pages.templateAppearanceSignature(state,panel),before);
 });

 test(root+' follows the shared screen and module colors used by a fixed template',()=>{
  const {state,fixed,panel}=fixture();
  fixed.templateId='fixed-template';
  state.pageTemplates.push({id:fixed.templateId,name:'Home template',kind:'fixed',screen:'home-screen',modules:['module']});
  state.screens.push({id:'home-screen',name:'Home screen',elements:[{type:'text',colorId:'bright-red'}]});
  const palette=require(root+'/settings/color-palette');
  state.palette=palette.defaults();
  const ids=Pages.templateDesignIds(state,panel);
  assert(ids.screens.has('home-screen'));
  assert(ids.modules.has('module'));
  const before=Pages.templateAppearanceSignature(state,panel);
  state.palette.find(color=>color.id==='bright-red').color='#243547';
  assert.notEqual(Pages.templateAppearanceSignature(state,panel),before);
 });

 test(root+' prevents deleting a template that is only on a placed design',()=>{
  const {state,local,panel}=fixture();
  const draft=structuredClone(state);
  draft.panels[0].pages=draft.panels[0].pages.filter(page=>page.templateId!==local.id);
  const appliedTemplateIds=[...Pages.templateIdsForPanel(state,panel.id)];
  assert.deepEqual(Pages.references(draft,local.id,[{id:panel.id,name:panel.name,appliedTemplateIds}]).panels.map(panel=>panel.id),[panel.id]);
  draft.pageTemplates=draft.pageTemplates.filter(template=>template.id!==local.id);
  assert.throws(()=>Pages.checkTemplateRemoval(state,draft,new Set(appliedTemplateIds)),/staat nog op een paneel/);
  assert.doesNotThrow(()=>Pages.checkTemplateRemoval(state,draft,new Set()));
 });

 test(root+' compiles shortcut faces and leaves reserved buttons to their templates',async()=>{
  const {state,fixed,weather,lamp,panel}=fixture();
  const weatherTemplate=Pages.resolve(state,weather.templateId);
  const weatherButton=Pages.navigationKeys(panel).find(button=>Pages.shortcutSlot(state,panel,weather,button));
  weather.navigation={[weatherButton]:shortcut};
  fixed.navigation={3:shortcut};
  const compile=async(firmware='0.3.219')=>readRecords((await compileDesign(state,panel.id,
   {info:{...hardware.info,firmware}})).wire);
  const records=await compile();
  for(const position of ['top','bottom']){
   for(const page of [fixed,weather,lamp])page.buttonLabelPosition=position;
   const expanded=await compile('0.3.377');
   const {label}=Pages.templateButtonLayout('Lokaal weer',position);
   for(const key of ['3:1','3:2','15:3']){
    const bytes=expanded.get(key);
    assert(bytes.includes(Buffer.of(label.x,label.y,label.width,label.height,label.size)),key);
    assert(bytes.includes('Lokaal weer'));
   }
  }
  for(const page of [fixed,weather,lamp])delete page.buttonLabelPosition;
  for(const [page,button,faceRecord] of [[1,3,3],[2,weatherButton,3],[3,9,15]]){
   assert.equal(records.get('13:'+page)[(button-1)*4],0x84);
   assert(records.get(faceRecord+':'+page).includes('Lokaal weer'));
  }
  await assert.rejects(compile('0.3.218'),/0\.3\.219/);
  lamp.devices=Array.from({length:5},(_,i)=>light(i+1));
  assert.equal(Pages.shortcutFace(state,panel,lamp,9),undefined);
  const withPaging=await compile('0.3.218');
  assert.equal(withPaging.get('13:3')?.[(9-1)*4]??0,0);
  assert.equal(withPaging.get('15:3').includes('Lokaal weer'),false);
  assert(Weather.pageKeys(panel,weatherTemplate).some(key=>key.id==='back'));
 });
}
