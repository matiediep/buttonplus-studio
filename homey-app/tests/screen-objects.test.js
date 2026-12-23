'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
for(const [name,api]of [['Homey',require('../settings/screen-objects')],['Desktop',require('../../standalone-studio/vendor/studio/settings/screen-objects')]]){
 const fixture=()=>{const original={type:'value',x:12,y:34,width:45,fontSize:3,source:'device|measure_temperature',nativeMedia:{options:[{value:'on',image:{id:'custom-icon',version:4}}]},colorScale:{rules:[{value:10,colorId:'red'}]}};const state={screens:[{id:'one',name:'First',elements:[structuredClone(original)]},{id:'two',name:'Second',elements:[]}],panels:[{pages:[{screen:'one'}]},{pages:[{screen:'two'}]},{pages:[{screen:null}]}]};const editor={kind:'screens',item:structuredClone(state.screens[0])};return {state,editor,original};};
 test(name+': same-screen duplicate shifts the copy without altering the original or aliasing nested data',()=>{
  const {state,editor,original}=fixture(),index=api.duplicate(state,editor,0,'one');
  const copy=editor.item.elements[index];
  assert.equal(index,1);
  assert.deepEqual(copy,{...original,x:15.625,y:39.1667});
  copy.nativeMedia.options[0].image.id='changed';
  assert.deepEqual(editor.item.elements[0],original);
  assert.equal(state.screens[0].elements.length,1);
 });
 test(name+': a duplicate at the bottom right nudges back inside the display',()=>{
  const {state,editor}=fixture();
  const original=editor.item.elements[0]={type:'rectangle',x:90,y:90,width:10,boxHeight:24};
  const copy=editor.item.elements[api.duplicate(state,editor,0,'one')];
  assert.deepEqual(copy,{...original,x:86.25,y:85});
 });
 test(name+': send backward swaps one painted layer and preserves the selected object',()=>{
  const first={type:'text',text:'First'};
  const rectangle={type:'rectangle'};
  const circle={type:'circle'};
  const second={type:'image'};
  const third={type:'value'};
  const shared={type:'text',allScreens:true};
  const screen={id:'one',elements:[first,rectangle,second,circle,third,shared]};
  assert.equal(api.moveBack(screen,4),2);
  assert.deepEqual(screen.elements,[first,rectangle,third,circle,second,shared]);
  assert.equal(api.moveBack(screen,2),0);
  assert.equal(screen.elements[0],third);
  assert.equal(api.previousLayerIndex(screen,0),-1);
  assert.equal(api.previousLayerIndex(screen,5),-1);
  assert.equal(api.moveBack(screen,3),1);
  assert.equal(screen.elements[1],circle);
  assert.equal(screen.elements[3],rectangle);
 });
 test(name+': send backward skips hidden shared shapes and keeps page-specific objects in their existing view',()=>{
  const visible={type:'rectangle',allScreens:true};
  const hidden={type:'rectangle',allScreens:true,hiddenOnScreens:['one']};
  const circle={type:'circle',allScreens:true};
  const sharedValue={type:'value',allScreens:true,hiddenOnScreens:['two']};
  const everyPage={type:'value',allScreens:true};
  const screen={id:'one',elements:[visible,hidden,circle,sharedValue,everyPage]};
  assert.equal(api.moveBack(screen,2),0);
  assert.deepEqual(screen.elements,[circle,hidden,visible,sharedValue,everyPage]);
  assert.equal(api.previousLayerIndex(screen,4),-1);
 });
 test(name+': cross-screen copies stay staged until save and mark only destination panels dirty',()=>{const {state,editor,original}=fixture();api.duplicate(state,editor,0,'two');assert.equal(state.screens[1].elements.length,0);editor.item.elements[0].source='changed';api.commit(state,editor);assert.deepEqual(state.screens[1].elements[0],original);assert.equal(state.panels[0].dirty,undefined);assert.equal(state.panels[1].dirty,true);assert.equal(state.panels[2].dirty,undefined);assert.equal(state.screens[0].elements.length,1);});
 test(name+': copying a global object creates an independent local object only on the chosen screen',()=>{const {state,editor}=fixture();editor.item.elements[0].allScreens=true;editor.item.elements[0].hiddenOnScreens=['two'];api.duplicate(state,editor,0,'two');api.commit(state,editor);assert.equal(state.screens[1].elements[0].allScreens,undefined);assert.equal(state.screens[1].elements[0].hiddenOnScreens,undefined);assert.equal(editor.item.elements[0].allScreens,true);});
 test(name+': invalid destination and capacity errors cannot partially save earlier staged copies',()=>{const {state,editor}=fixture();api.duplicate(state,editor,0,'two');editor.objectCopies.push({targetId:'deleted',element:{type:'text'}});assert.throws(()=>api.commit(state,editor),/bestaat/);assert.equal(state.screens[1].elements.length,0);assert.throws(()=>api.duplicate(state,editor,-1,'one'),/Selecteer/);editor.objectCopies=[];state.screens[1].elements=Array.from({length:40},()=>({type:'text'}));assert.throws(()=>api.duplicate(state,editor,0,'two'),/40/);assert.equal(editor.objectCopies.length,0);});
}
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const root of ['homey-app/settings','standalone-studio/vendor/studio/settings']){
 // Exercise the same list, layer selection and position controls in both editors.
 test(root+': object rows retain layer indices and escape names when a shared object is hidden',()=>{
  const directory=path.resolve(__dirname,'../..',root);
  const context=vm.createContext({
   document:{addEventListener(){},querySelector:selector=>selector.startsWith('#canvas')?null:{addEventListener(){}}},
   window:{},setInterval(){},studioT:key=>key,DisplayModel:require(path.join(directory,'display-model')),
  });
  const run=source=>vm.runInContext(source,context);
  run(fs.readFileSync(path.join(directory,'studio.js'),'utf8'));
  run(`editor={kind:'screens',item:{id:'s',elements:[
   {type:'text',text:'<Lamp>',x:10,y:15,width:20},
   {type:'text',text:'hidden',allScreens:true,hiddenOnScreens:['s']},
   {type:'text',text:'Clock',x:10,y:15,width:20}
  ]}};setScreenSelection([])`);
  const list=run('screenObjectList(editor.item)');
  assert.match(list,/data-action="screen-object" data-value="0"[^]*&lt;Lamp&gt;/);
  assert.match(list,/data-action="screen-object" data-value="2"[^]*Clock/);
  assert.doesNotMatch(list,/data-action="screen-object" data-value="1"/);
  assert.match(list,/data-action="select-hidden-element" data-value="1"/);
  const multi=run('editor.selectByTap=true;setScreenSelection([2,0]);screenSelectionProps(editor.item)');
  assert.equal((multi.match(/aria-pressed="true"/g)||[]).length,2);
  assert.match(multi,/data-align-objects="baseline"/);
  run("editor.selectByTap=false;setScreenSelection([2]);editor.objectGroup='position'");
  assert.match(run('screenPositionFields(editor.item.elements[2])'),/max="256" value="32" data-position-axis="x"/);
  run(`updateObjectPosition({dataset:{positionAxis:'x'},valueAsNumber:80,value:'80',closest:()=>({querySelector:()=>({})})})`);
  assert.equal(run('editor.item.elements[2].x'),25);
  assert.equal(run('editor.item.elements[0].x'),10);
  assert.equal(run('setScreenSelection([]);editor.objectGroup'),null);
  const empty=run("screenObjectList({id:'s',elements:[]})");
  assert.match(empty,/Objecten op dit scherm<\/h3><small>0<\/small>/);
  assert.doesNotMatch(empty,/<button|screen-add-first/);
 });
 test(root+': the add menu and selection-specific object controls use their own groups',()=>{
  const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',root,file),'utf8');
  const source=read('studio.js'),snippet=source.slice(source.indexOf('function screenSelection()'),source.indexOf('function hiddenScreenElementsHTML'));
  const actions=read('button-actions-ui.js');
  const rgb=actions.slice(actions.indexOf('function mainButtonRgbAvailable()'),actions.indexOf('function mainButtonFields()'));
  const item={id:'one',elements:[{type:'text',text:'hello'}]};
  const context=vm.createContext({
   editor:{kind:'screens',item,inlineKey:true,inlineScreen:true}, selected:-1, view:'config', sharedPanelEditor:null, state:{panels:[]},
   studioT:x=>x, esc:x=>x, screenHTML:()=>'<div>preview</div>',
   document:{addEventListener(){}},
   ScreenObjects:require(path.resolve(__dirname,'../..',root,'screen-objects')),
   DisplayModel:require(path.resolve(__dirname,'../..',root,'display-model')),
   IconLibrary:require(path.resolve(__dirname,'../..',root,'icon-library')),
   iconDisplayName:icon=>icon.name,iconImage:()=>'',hiddenScreenElementsHTML:()=>'', screenBackgroundProperties:()=>'', mainButtonFields:()=>'', elementProps:()=>'',
  });
  vm.runInContext(read('artwork-ui.js')+rgb+snippet,context);
  assert.match(context.screenObjectToolbar(item),/MQTT-afbeelding[\s\S]*Streammedia-afbeelding/);
  assert.doesNotMatch(source,/data-action="media-images"/);
  const preview=()=>context.screenObjectToolbar(item)+context.screenMultiSelectButton()+context.screenLayerControls()+context.mainScreenTrashButton(), fields=()=>context.screenEditorFields(item);
  assert.match(preview(),/<details class="screen-add-menu">[\s\S]*?<summary[^>]*aria-label="Object toevoegen"/);
  assert.equal((preview().match(/data-action="add-element"/g)||[]).length,1);
  assert.equal((preview().match(/data-open-value-layouts/g)||[]).length,1);
  assert.doesNotMatch(preview(),/Apparaten|data-value="value"/);
  assert.match(preview(),/data-value="text"[\s\S]*data-open-value-layouts[\s\S]*data-action="pick-icon"/);
  const options=context.screenObjectToolbar(item).split('class="screen-add-options">')[1];
  assert.deepEqual(Array.from(options.matchAll(/<button[^>]*data-action="([^"]+)"/g),match=>match[1]).slice(0,3),
   ['open-date-time-templates','open-weather-templates','add-element']);
  assert.match(options,/data-value="text"[^]*data-open-value-layouts/);
  assert.match(preview(),/data-action="upload-image"[\s\S]*data-action="upload-background"/);
  assert.match(preview(),/data-action="screen-multiselect"/);
  assert.doesNotMatch(fields(),/data-action="(?:duplicate-screen-object|remove-element)"/);
  context.selected=0;
  assert.doesNotMatch(fields(),/duplicate-screen-object|back-screen-object|remove-element/);
  assert.match(preview(),/data-action="duplicate-screen-object"[\s\S]*data-action="back-screen-object"[\s\S]*data-action="remove-element"/);
  item.elements.push({type:'icon',icon:'sun'});
  context.editor.screenSelection=[0,1];
  assert.match(preview(),/data-action="duplicate-screen-object"[^>]*aria-label="Dupliceren \(2\)"/);
  assert.match(preview(),/data-action="back-screen-object"[^>]* disabled>/);
  assert.match(preview(),/data-action="remove-element"[^>]+aria-label="Geselecteerde onderdelen verwijderen"/);
  assert.match(fields(),/role="status">⟦0⟧ onderdelen geselecteerd/);
  context.editor.editMainButtons=true;
  assert.doesNotMatch(fields(),/data-action="(?:duplicate-screen-object|remove-element)"/);
  const index=read('index.html');
  assert(index.includes('screen-objects.js')&&index.indexOf('screen-objects.js')<index.indexOf('src="studio.js'));
 });
 test(root+': sending an object back moves it one layer and preserves the order after save',()=>{
  const directory=path.resolve(__dirname,'../..',root);
  const model=require(path.join(directory,'display-model'));
  const {moveBack}=require(path.join(directory,'screen-objects'));
  const local=(text,extra)=>({type:'text',text,x:0,y:0,...extra});
  const state={
   screens:[{id:'one',elements:[local('Text'),local('Middle'),local('Overlay')]},{id:'two',elements:[local('Other page')]}],
   globalElements:[local('Shared',{allScreens:true})],
  };
  const draft=model.editScreen(state,state.screens[0]);
  assert.equal(moveBack(draft,2),1);
  assert.deepEqual(draft.elements.map(e=>e.text),['Text','Overlay','Middle','Shared']);
  assert.deepEqual(state.screens[0].elements.map(e=>e.text),['Text','Middle','Overlay']);
  assert.equal(moveBack(draft,3),3);
  model.saveScreen(state,draft);
  const reopened=model.editScreen(state,state.screens[0]);
  assert.deepEqual(reopened.elements.map(e=>e.text),['Text','Overlay','Middle','Shared']);
  const panel={pages:[{enabled:true,screen:'one'},{enabled:true,screen:'two'}]};
  assert.deepEqual(model.displayEntries(state,panel).map(({element,page})=>[element.text,page]),
   [['Shared',0],['Text',1],['Overlay',1],['Middle',1],['Other page',2]]);
 });
 test(root+': delete removes the entire selection and leaves unselected objects in order',()=>{
  const source=fs.readFileSync(path.resolve(__dirname,'../..',root,'studio.js'),'utf8');
  const elements=['a','b','c','d','e'].map(text=>({type:'text',text}));
  const item={id:'one',elements};
  const editor={kind:'screens',item,screenSelection:[3,0,2]};
  const focus=[];
  const context=vm.createContext({editor,selected:2,DisplayModel:require('../settings/display-model'),redrawEditorAt:selector=>focus.push(selector)});
  vm.runInContext(source.slice(source.indexOf('function screenSelection()'),source.indexOf('const screenAddGlyphs')),context);
  assert.equal(context.removeScreenElement(),true);
  assert.deepEqual(item.elements.map(object=>object.text),['b','e']);
  assert.equal(editor.screenSelection.length,0);
  assert.equal(focus.at(-1),':is(#modal[open],.compose-foot) .screen-add-menu > summary');
  assert.equal(context.removeScreenElement(),false);
  context.setScreenSelection([1]);
  assert.equal(context.removeScreenElement(),true);
  assert.deepEqual(Array.from(editor.screenSelection),[0]);
  assert.equal(focus.at(-1),'[data-element="0"]');
  editor.inlineScreen=true;
  editor.selectByTap=true;
  item.elements.push({type:'text',text:'F'});
  context.setScreenSelection([1]);
  assert.equal(context.removeScreenElement(),true);
  assert.equal(editor.screenSelection.length,0);
  assert.equal(editor.selectByTap,false);
  assert.equal(item.elements.length,1);

 });
}
for(const root of ['homey-app/settings','standalone-studio/vendor/studio/settings']){
 test(root+': applying the panel draft commits cross-screen copies together with the source draft',async()=>{
  const handlers={},nodes=new Map(),node=selector=>{if(!nodes.has(selector))nodes.set(selector,{innerHTML:'',focus(){},addEventListener(){},classList:{add(){},remove(){},toggle(){}},close(){},showModal(){}});return nodes.get(selector);};
  const context=vm.createContext({structuredClone,ButtonFaces:require('../settings/button-faces'),ScreenObjects:require('../settings/screen-objects'),ColorPalette:require('../settings/color-palette'),DisplayModel:require('../settings/display-model'),IconLibrary:require('../settings/icon-library'),SystemValues:require('../settings/system-values'),MqttModel:require('../settings/mqtt-model'),document:{addEventListener:(name,fn)=>{(handlers[name]??=[]).push(fn);},querySelector:node,querySelectorAll:()=>[]},window:{setTimeout(){},clearTimeout(){}},setInterval(){},setTimeout(){},clearTimeout(){},studioT:s=>s,backupAction:async()=>false,paletteAction:async()=>false,configurationAction:async()=>false});
  context.ValueColorScale=require('../settings/value-color-scale');
  for(const file of ['studio.js','preview-actions.js','value-color-scale-ui.js','artwork-ui.js']){
   vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../..',root,file),'utf8'),context);
  }
  const reading=context.ScreenObjects.templates.find(template=>template.id==='calendar-clock-columns').elements
   .find(element=>element.source==='studio-system|panel_temperature');
  context.fixture={screens:[{id:'a',name:'Source',elements:[reading]},{id:'b',name:'Destination',elements:[]}],modules:[],panels:[{pages:[{screen:'b'}]}]};
  vm.runInContext("state=fixture;editorRender=()=>{};render=()=>{};prepareDesignDraft('a','screens');selected=0;ScreenObjects.duplicate(state,editor,selected,'b')",context);
  assert.equal(context.fixture.screens[1].elements.length,0);
  assert.equal(vm.runInContext('applyDesignEditor()',context),true);
  assert.equal(context.fixture.screens[1].elements.length,1);assert.deepEqual(context.fixture.screens[1].elements[0],context.DisplayModel.normalize(reading));assert.equal(context.fixture.panels[0].dirty,true);assert.equal(context.fixture.screens[0].elements.length,1);
 });
}

for (const root of ['homey-app','standalone-studio/vendor/studio']) {
 const dir = path.resolve(__dirname,'../..',root);
 const {templates,insertTemplate} = require(path.join(dir,'settings/screen-objects'));
 const system = require(path.join(dir,'settings/system-values'));
 const display = require(path.join(dir,'settings/display-model'));
 const {compileDesign} = require(path.join(dir,'lib/native/CompileDesign'));

 test(root+': auto text resizing constrains both axes and keeps the opposite corner anchored',()=>{
  const text={type:'text',x:25,y:25,width:20,boxHeight:32,fontPixels:'auto'};
  const viewport={width:320,height:240};
  const fit=item=>{
   const box=display.elementSize(item);
   const height=Math.min(box.height,Math.floor(box.width/2));
   return {width:height*2,height};
  };
  const topLeft=display.screenResize(text,[],'nw',false,undefined,fit);
  assert.deepEqual(topLeft(0,-24,viewport).geometry,{});
  assert.deepEqual(topLeft(-24,-12,viewport).geometry,{x:17.5,y:20,width:27.5,boxHeight:44});
  const bottomRight=display.screenResize(text,[],'se',false,undefined,fit);
  assert.deepEqual(bottomRight(24,0,viewport).geometry,{});
  assert.deepEqual(bottomRight(24,36,viewport).geometry,{width:27.5,boxHeight:44});
 });

 test(root+': a date preview refits live digits inside the compiled object rectangle', () => {
  const source=fs.readFileSync(path.join(dir,'settings/studio.js'),'utf8');
  const metrics={
   measureText(value) {
    const size=Number(this.font.match(/([\d.]+)px/)[1]);
    return {actualBoundingBoxLeft:-.05*size,actualBoundingBoxRight:(value.length===1?.58:1.18)*size,
     actualBoundingBoxAscent:.75*size,actualBoundingBoxDescent:0};
   },
  };
  const context=vm.createContext({DisplayModel:display,document:{createElement:()=>({getContext:()=>metrics})}});
  vm.runInContext('let valueFontContext;'+source.slice(source.indexOf('function measurePanelText'),source.indexOf('function panelTextPreview')),context);
  const [day]=templates.find(template=>template.id==='calendar-clock-columns').elements;
  const {x,y,width,height}=display.mainBox(day);
  assert.deepEqual({x,y,width,height},{x:10,y:34,width:147,height:102});

  const text={textContent:'',style:{},setAttribute(key,value){this[key]=value;}};
  const preview={dataset:{fontFamily:'inter',alignment:'center',pixels:'auto'},viewBox:{baseVal:{width,height}},
   querySelector:()=>text};
  const element={dataset:{},querySelector:selector=>selector==='.display-text'?text:preview};
  context.setPreviewText(element,'6');
  const singleDigitSize=parseFloat(text.style.fontSize);
  context.setPreviewText(element,'26');
  const size=parseFloat(text.style.fontSize);
  assert.equal(text.textContent,'26');
  assert(size<singleDigitSize,'wider live content must refit');
  assert(text.x+size*1.18<=width-2,'the complete last digit must fit inside the inset');
  assert(Math.abs((text.y-size*.75)+text.y-height)<=2,'the visible ink must be vertically centered');
 });

 test(root+': all 24 date and time templates fit and compile with live sources', async () => {
  const dateTime = {langCode:'nl',timeZone:'Europe/Amsterdam',timeFormat:'T24',
   dateFormat:'2-digit',monthFormat:'short',yearFormat:'numeric',weekdayFormat:'long'};
  const caps = new Map(system.capabilities(dateTime,undefined,new Date('2026-12-31T23:30:00Z'),{temperatureC:21.5})
   .map(capability=>[system.id+'|'+capability.id,capability.value]));
  assert.equal(caps.get(system.id+'|time'),'00:30');
  assert.equal(caps.get(system.id+'|date-day'),'1');
  assert.equal(caps.get(system.id+'|date-year'),'2027');
  assert.equal(caps.get(system.id+'|date-month'),'januari');
  const temperatureSource=system.id+'|panel_temperature';
  assert.equal(caps.get(temperatureSource),'21,5 °C');
  const offsets = new Set(['panel_temperature']);
  assert.equal(system.capabilities(dateTime,undefined,new Date(),{temperatureC:21.55,temperatureOffset:-1.2},offsets)[0].value,'20,4 °C');
  assert.equal(system.capabilities(dateTime,undefined,new Date(),{temperatureC:null,temperatureOffset:4},offsets)[0].value,'—');
  assert.equal(system.validTemperatureOffset(-2.3),true);
  assert.equal(system.validTemperatureOffset(-2.33),false);
  assert.equal(templates.length,24);
  assert.equal(new Set(templates.map(template=>template.id)).size,24);
  assert.equal(templates.filter(template=>template.elements.some(e=>e.source===temperatureSource)).length,6);
  for (const template of templates) {
   if(template.elements.some(e=>e.source===temperatureSource))
    assert(template.elements.some(e=>e.type==='icon'&&e.icon==='temperature'||e.valueIcon==='temperature'),template.id);
   const item={id:'screen',name:'Test',elements:[]};
   const selected=insertTemplate({kind:'screens',item},template.id);
   assert.equal(selected,item.elements.length-1);
   assert.deepEqual(item.elements,template.elements);
   assert.notEqual(item.elements[0],template.elements[0]);
   for (const element of item.elements) {
    const {width,height}=display.elementSize(element);
    assert(element.x>=0 && element.x*display.WIDTH/100+width<=display.WIDTH,template.id);
    assert(element.y>=0 && element.y*display.HEIGHT/100+height<=display.HEIGHT,template.id);
    if(element.type==='value') {
     assert(system.isClockSource(element.source)||element.source===temperatureSource,element.source);
     assert(caps.get(element.source),element.source);
    }
   }
   const state={version:1,screens:[item],modules:[],panels:[
    {id:'panel',name:'Test panel',count:0,pages:[{id:'page',name:'Page',enabled:true,screen:item.id,modules:[]}]},
   ]};
   const {wire,values,warnings}=await compileDesign(state,'panel',{info:{firmware:'0.3.128',connectors:[{id:0,type:2}]}});
   assert(wire.length>0,template.id);
   assert.deepEqual(warnings,[]);
   assert.deepEqual([...new Set(values.map(binding=>binding.source))].sort(),
    [...new Set(item.elements.filter(e=>e.type==='value').map(e=>e.source))].sort());
  }
 });

 test(root+': clock objects encode type 6 only on firmware with separator support', async () => {
  const time={type:'value',source:system.id+'|time',x:0,y:0,width:50,fontSize:2,unit:'ignored',unitMode:'clock'};
  const state={version:1,screens:[{id:'s',name:'Clock',elements:[time]}],modules:[],panels:[
   {id:'p',name:'Panel',count:0,pages:[{id:'page',name:'Page',enabled:true,screen:'s',modules:[]}]},
  ]};
  const hardware={info:{firmware:'0.3.127',connectors:[{id:0,type:2}]}};
  const previous=await compileDesign(state,'p',hardware);
  assert.equal(previous.warnings.length,1);
  assert.match(previous.warnings[0],/0\.3\.128/);
  assert.equal(previous.values[0].item.hideUnit,true);
  hardware.info.firmware='0.3.128';
  const current=await compileDesign(state,'p',hardware);
  assert.deepEqual(current.warnings,[]);
  const {encodeMain}=require(path.join(dir,'lib/native/encode-views'));
  const text={id:1,type:'text',text:'12:34',x:0,y:0,width:100,height:40,size:35,valueId:1,color:'#FFFFFF'};
  assert.equal(encodeMain(1,{objects:[text]})[7] & 7,3);
  assert.equal(encodeMain(1,{objects:[{...text,clockBlink:true}]})[7] & 7,6);
  assert.throws(()=>encodeMain(1,{objects:[{...text,valueId:undefined,clockBlink:true}]}));
  assert.notDeepEqual(current.wire,previous.wire);
 });

 test(root+': an empty free button layout encodes the same blank view as an empty text button', async () => {
  const faces=require(path.join(dir,'settings/button-faces'));
  const layout={type:5,size:'auto',objects:[]};
  assert.equal(faces.checkLayout(layout,''),'');
  const module={id:'m',name:'Buttons',left:'',right:'Right',actions:['none','none'],buttonLayouts:[layout,null]};
  const state={version:1,screens:[],modules:[module],panels:[
   {id:'p',name:'Panel',count:1,pages:[{id:'page',name:'Page',enabled:true,screen:null,modules:['m']}]},
  ]};
  const hardware={info:{firmware:'0.3.128',connectors:[{id:1,type:1}]}};
  const empty=await compileDesign(state,'p',hardware);
  module.buttonLayouts[0]={type:1,size:'auto'};
  const blank=await compileDesign(state,'p',hardware);
  assert.deepEqual(empty.wire,blank.wire);
 });

 test(root+': quadrant layouts use most of one quadrant and leave the other three free', () => {
  const quadrantTemplates=templates.filter(template=>template.id.startsWith('quarter-'));
  assert.equal(quadrantTemplates.length,4);
  for(const {id,elements} of quadrantTemplates) {
   const x=id.endsWith('-left') ? 0 : display.WIDTH/2;
   const y=id.includes('-top-') ? 0 : display.HEIGHT/2;
   const bounds=elements.map(element=>{
    const {width,height}=display.elementSize(element);
    const left=element.x*display.WIDTH/100,top=element.y*display.HEIGHT/100;
    return {left,top,right:left+width,bottom:top+height};
   });
   assert(bounds.every(box=>box.left>=x&&box.right<=x+display.WIDTH/2&&box.top>=y&&box.bottom<=y+display.HEIGHT/2),id);
   assert(Math.max(...bounds.map(box=>box.right))-Math.min(...bounds.map(box=>box.left))>=display.WIDTH*.45,id);
   assert(Math.max(...bounds.map(box=>box.bottom))-Math.min(...bounds.map(box=>box.top))>=display.HEIGHT*.45,id);
  }
 });

 test(root+': template insertion is atomic at the local screen limit', () => {
  const editor={kind:'screens',item:{elements:Array.from({length:39},()=>({type:'text'}))}};
  assert.throws(()=>insertTemplate(editor,'full-clock'),/40/);
  assert.equal(editor.item.elements.length,39);
  editor.item.elements[0].allScreens=true;
  assert.equal(insertTemplate(editor,'full-clock'),40);
  assert.equal(editor.item.elements.filter(element=>!element.allScreens).length,40);
 });
}

for(const root of ['homey-app/settings','standalone-studio/vendor/studio/settings']){
 const directory=path.resolve(__dirname,'../..',root);
 const display=require(path.join(directory,'display-model'));
 test(root+': dragging shows both centre guides and gives screen edges precedence over neighbours',()=>{
  const viewport={width:320,height:240};
  const icon={type:'icon',x:25,y:25,width:25,boxHeight:40};
  const drag=display.screenDrag(icon,[]);
  assert.deepEqual(drag(40,0,viewport),{x:37.5,y:25,guideX:50,guideY:null});
  assert.deepEqual(drag(40,40,viewport),{x:37.5,y:41.6667,guideX:50,guideY:50});
  assert.deepEqual(display.screenDrag(icon,[])(0,40,viewport),{x:25,y:41.6667,guideX:null,guideY:50});

  const text={type:'text',x:1.5625,y:50,width:25,boxHeight:32};
  const nearText=display.screenDrag(icon,[text]);
  assert.equal(nearText(-75,0,viewport).x,text.x);
  assert.equal(nearText(-82,0,viewport).x,0);
  assert.deepEqual(nearText(-200,-200,viewport),{x:0,y:0,guideX:0,guideY:0});

  const group=display.screenSelectionGesture([icon,{...icon,x:50,y:50}],[]);
  const centered=group(0,10,viewport);
  assert.equal(centered.guideX,50);
  assert.equal(centered.guideY,50);
 });
 test(root+': moving and resizing a selection preserves its shared geometry',()=>{
  const elements=[
   {type:'text',x:10,y:10,width:25,boxHeight:24,fontPixels:20},
   {type:'icon',x:40,y:30,width:12.5,boxHeight:24},
  ];
  const viewport={width:320,height:240};
  const boxes=changes=>elements.map((element,index)=>display.mainBox({...element,...changes[index]}));
  const drag=display.screenSelectionGesture(elements,[]);
  assert.deepEqual(boxes(drag(20,10,viewport).changes),[
   {x:52,y:34,width:80,height:24},{x:148,y:82,width:40,height:24},
  ]);
  const scale=display.screenSelectionGesture(elements,[],'se',false);
  const larger=scale(68,36,viewport).changes;
  assert.deepEqual(boxes(larger),[
   {x:32,y:24,width:120,height:36},{x:176,y:96,width:60,height:36},
  ]);
  assert.equal(larger[0].fontPixels,30);
  assert.equal(scale(-68,-36,viewport).changes[0].fontPixels,10);
  assert.deepEqual(scale(0,0,viewport).changes,[{},{}]);
  const fromTopLeft=display.screenSelectionGesture(elements,[],'nw',false);
  const anchored=boxes(fromTopLeft(68,36,viewport).changes);
  assert.equal(anchored[1].x+anchored[1].width,168);
  assert.equal(anchored[1].y+anchored[1].height,96);
  const chart={type:'value',x:15,y:25,width:25,fontBoxHeight:32,trendChart:true};
  const withChart=[elements[0],chart];
  const minimum=display.screenSelectionGesture(withChart,[],'se',false)(-500,-500,viewport).changes;
  const size=display.elementSize({...chart,...minimum[1]});
  assert(size.width>=26&&size.height>=8);
 });
 test(root+': each template path selects all newly inserted objects',()=>{
  const extract=(file,start,end)=>{
   const source=fs.readFileSync(path.join(directory,file),'utf8');
   return source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  };
  const editor={kind:'screens',item:{elements:[{type:'text',text:'Existing'}]},editMainButtons:true};
  const template=[{type:'text',text:'A'},{type:'text',text:'B'}];
  const focus=[];
  const context=vm.createContext({
   editor,selected:-1,$:()=>({close(){}}),redrawEditorAt:selector=>focus.push(selector),
   ScreenObjects:require(path.join(directory,'screen-objects')),
   catalog:{},weatherTemplateSource:'weather',weatherTemplateDayStyle:'short',configuration:{},
   WeatherTemplates:{sources:()=>[{id:'weather'}],insert:()=>editor.item.elements.push(...template)},
   valueLayoutSession:{editor},valueLayoutObjects:()=>template,deviceTemplateValid:()=>true,
  });
  vm.runInContext([
   extract('studio.js','function screenSelection()','function hasSelectedScreenObject'),
   extract('studio.js','function insertDateTimeTemplate','function addScreenElement'),
   extract('weather-templates-ui.js','function insertWeatherTemplate',"document.addEventListener('change'"),
   extract('value-layouts-ui.js','function insertValueLayout',"document.addEventListener('click'"),
  ].join('\n'),context);
  for(const action of ["insertDateTimeTemplate('calendar-clock-columns')","insertWeatherTemplate('weather')","insertValueLayout()"]){
   const first=editor.item.elements.length;
   vm.runInContext(action,context);
   assert.deepEqual(Array.from(editor.screenSelection),editor.item.elements.slice(first).map((_,index)=>first+index));
   assert(editor.screenSelection.length>1);
   assert.equal(focus.at(-1),'[data-screen-selection-frame]');
   assert.equal(editor.editMainButtons,false);
  }
 });
}

const alignmentEditors=['homey-app/settings','standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)alignmentEditors.push('home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const root of alignmentEditors){
 const source=fs.readFileSync(path.resolve(__dirname,'../..',root,'studio.js'),'utf8');
 const DisplayModel=require(path.resolve(__dirname,'../..',root,'display-model'));
 const context=vm.createContext({studioT:key=>key,DisplayModel});
 vm.runInContext(source.slice(source.indexOf('function textBaselineOffset'),source.indexOf('function dragBaseline'))+
  source.slice(source.indexOf('function alignmentTools'),source.indexOf('function screenSelectionProps')),context);
 const boxes=[{x:2,y:8,width:20,height:30,baseline:21},{x:40,y:18,width:12,height:20,baseline:13},
  {x:90,y:54,width:24,height:22,baseline:15}];
 test(root+': align edges, centres, first baselines and equal gaps in panel pixels',()=>{
  const align=(action,axis)=>Array.from(context.alignedPositions(boxes,action,160,80),p=>p[axis]);
  assert.deepEqual(align('baseline','y'),[8,16,14]);
  assert.deepEqual(align('left','x'),[2,2,2]);
  assert.deepEqual(align('center','x'),[48,52,46]);
  assert.deepEqual(align('right','x'),[94,102,90]);
  assert.deepEqual(align('top','y'),[8,8,8]);
  assert.deepEqual(align('middle','y'),[27,32,31]);
  assert.deepEqual(align('bottom','y'),[46,56,54]);
  assert.deepEqual(align('spaceX','x'),[0,72,136]);
  assert.deepEqual(align('spaceY','y'),[0,34,58]);
  const spread=boxes.map(box=>({...box,height:10}));
  assert.deepEqual(Array.from(context.alignedPositions(spread,'spaceY',160,80),p=>p.y),[0,35,70]);
  assert.equal(context.alignedPositions([...boxes,{...boxes[0],baseline:null}],'baseline',160,80),null);
  assert.doesNotMatch(context.alignmentTools([{type:'icon'},{type:'text'}]),/baseline|spaceX/);
  assert.match(context.alignmentTools([{type:'value'},{type:'text'}]),/baseline/);
 });
 test(root+': distribution uses the full button even for nested and overlapping objects',()=>{
  const nested=[{x:18,y:5,width:10,height:50},{x:12,y:5,width:80,height:50},{x:15,y:5,width:15,height:50}];
  const before=structuredClone(nested);
  assert.deepEqual(Array.from(context.alignedPositions(nested,'spaceX',160,80),p=>p.x),[150,0,108]);
  assert.deepEqual(Array.from(context.alignedPositions(nested,'spaceY',160,80),p=>p.y),[0,15,30]);
  assert.deepEqual(nested,before);
 });
 test(root+': every multi-object clock and calendar can be spread across either display axis',()=>{
  const {templates}=require(path.resolve(__dirname,'../..',root,'screen-objects'));
  const groups=templates.filter(t=>t.elements.length>=3);
  assert.ok(groups.length);
  for(const template of groups){
   const items=template.elements.map(e=>context.alignmentBox({querySelector:()=>null},e,false));
   for(const [action,axis,size,limit] of [['spaceX','x','width',DisplayModel.WIDTH],['spaceY','y','height',DisplayModel.HEIGHT]]){
    const changes=context.alignedPositions(items,action,DisplayModel.WIDTH,DisplayModel.HEIGHT);
    const label=template.name+' '+action;
    assert.ok(changes,label);
    const moved=items.map((item,index)=>({...item,...changes[index]}));
    assert.deepEqual(context.alignedPositions(moved,action,DisplayModel.WIDTH,DisplayModel.HEIGHT),changes,label);
    const starts=Array.from(changes,delta=>delta[axis]);
    const ends=starts.map((start,i)=>start+items[i][size]);
    assert.equal(Math.min(...starts),0,label);
    assert.equal(Math.max(...ends),limit,label);
    assert.ok(changes.every(delta=>Object.keys(delta).length===1&&Number.isInteger(delta[axis])),label);
   }
  }
 });
 test(root+': baseline takes precedence, holds and releases at either canvas scale',()=>{
  for(const button of [true,false]){
   const height=button?80:240;
   const track=context.baselineMagnet(boxes[0],[boxes[1]],height,button);
   let active;
   const guide={classList:{toggle:(name,on)=>{active=on;}}};
   for(const dy of [3,12,16]){
    const result={geometry:{y:7},changes:[{y:7}],guideY:null};
    track(result,dy,{height:height*2},guide);
    assert.equal(active,dy!==16);
    assert.equal(result.guideY,active?31*100/height:null);
    assert.equal(button?result.geometry.y:result.changes[0].y,active?(button?10:4.1667):7);
   }
  }
 });
 test(root+': fixed-size live readings keep their baseline when descenders appear',()=>{
  const metrics={measureText:value=>({actualBoundingBoxAscent:15,actualBoundingBoxDescent:value.includes('g')?4:0,
   actualBoundingBoxLeft:0,actualBoundingBoxRight:50,width:50})};
  const layout=vm.createContext({valueFontContext:metrics});
  vm.runInContext(source.slice(source.indexOf('function measurePanelText'),source.indexOf('function screenAutoTextSize'))+
   source.slice(source.indexOf('function panelTextLayout'),source.indexOf('const previewFontLoads')),layout);
  for(const font of require(path.resolve(__dirname,'../..',root,'display-model')).FONT_FAMILIES){
   const baseline=text=>layout.panelTextLayout(text,90,32,font,'left',24).y;
   assert.equal(baseline('Zon'),baseline('Regen'));
  }
 });
}

for(const root of alignmentEditors){
 test(root+': match both dimensions, keep text size, fit edges and resize together',()=>{
  const read=name=>fs.readFileSync(path.resolve(__dirname,'../..',root,name+'.js'),'utf8');
  const studio=read('studio'),button=read('button-layout-ui');
  const DisplayModel=require(path.resolve(__dirname,'../..',root,'display-model'));
  const ctx=vm.createContext({DisplayModel,esc:String,studioT:String});
  vm.runInContext(studio.slice(studio.indexOf('function objectCopyLabel'),studio.indexOf('function screenObjectDuplicateButton'))+
    studio.slice(studio.indexOf('function equalBoxSizes'),studio.indexOf('function alignedPositions'))+
    button.slice(button.indexOf('function equalButtonResize'),button.indexOf("document.addEventListener('pointerdown'",button.indexOf('function equalButtonResize'))),ctx);
  assert.doesNotMatch(ctx.objectCopyButton(1,''),/equalSize/);
  assert.match(ctx.objectCopyButton(2,''),/equalSize/);
  const items=[{type:'text',x:0,y:0,width:100,height:20},{type:'value',x:100,y:50,width:60,height:30}];
  const matched=ctx.equalBoxSizes(items,true);
  assert.deepEqual({...matched[1]},{x:60,y:50,width:100,height:30});
  const track=ctx.equalButtonResize(matched.map(element=>({element})),'se');
  for(const g of track(-10,-5,{width:160,height:80}).geometry)assert.deepEqual([g.width,g.height],[90,25]);
  for(const g of track(10,5,{width:160,height:80}).geometry)assert.deepEqual([g.width,g.height],[100,30]);
  assert.equal(ctx.equalBoxSizes([...items,{type:'circle',width:10,height:10}],true),null);
  const screen=items.map(({height,width,...e})=>({...e,fontPixels:15,width:width/3.2,boxHeight:height}));
  const changes=ctx.equalBoxSizes(screen,false);
  screen.forEach((e,i)=>Object.assign(e,changes[i]));
  assert.deepEqual(DisplayModel.screenRectangle(screen[1]),{x:220,y:120,width:100,height:30});
  assert.equal(screen[1].fontPixels,15);
  screen.splice(1,0,{...screen[0],x:32,y:20});
  const resize=DisplayModel.screenSelectionGesture(screen,[],'se',false);
  for(let i=1;i<30;i++){
   const result=resize(-i,i,{width:320,height:240});
   const sizes=screen.map((e,j)=>DisplayModel.elementSize({...e,...result.changes[j]}));
   assert.deepEqual(sizes,[sizes[0],sizes[0],sizes[0]]);
  }
 });
}

for(const root of alignmentEditors){
 test(root+': toolbar centering only moves unequal boxes horizontally, including fitted text',()=>{
  const studio=fs.readFileSync(path.resolve(__dirname,'../..',root,'studio.js'),'utf8');
  const DisplayModel=require(path.resolve(__dirname,'../..',root,'display-model'));
  const part=(from,to)=>studio.slice(studio.indexOf(from),studio.indexOf(to,studio.indexOf(from)));
  let click;
  const ctx=vm.createContext({DisplayModel,esc:String,studioT:String,$:()=>({}),
   document:{addEventListener:(type,fn)=>{if(type==='click')click=fn;}},
   moveScreenElement(){},updateScreenSelectionFrame(){},freeFieldStyle:()=>'',refreshButtonLayoutPreview(){}});
  vm.runInContext(part('function objectCopyLabel','function screenObjectDuplicateButton')+
   part('function textBaselineOffset','function dragBaseline')+
   part('// Reuse the normal editor updates','function screenDragGuidesHTML')+
   part('function applyScreenGesture','function objectPointerTarget'),ctx);
  assert.doesNotMatch(ctx.objectCopyButton(1,''),/data-align-objects/);
  const html=ctx.objectCopyButton(2,'');
  assert.match(html,/data-align-objects="center"[^>]*aria-label="Horizontaal centreren"/);
  assert.match(html,/data-align-objects="equalSize"[^>]*aria-label="Even groot"/);
  for(const button of [false,true]){
   const elements=[
    {type:'text',text:'Mercedes',x:28,y:5,width:120,height:22,fontSize:1,textAlign:'center'},
    {type:'text',text:'Accuniveau',x:12,y:32,width:136,height:30,fontSize:2,textAlign:'center',textFit:{mode:'wrap'}}
   ];
   if(!button)for(const e of elements)Object.assign(e,{x:e.x*100/320,width:e.width*100/320,boxHeight:e.height});
   const expected=structuredClone(elements);
   expected[0].x=button?20:6.25;
   ctx.editor={kind:button?'modules':'screens'};
   ctx.screenGestureMembers=ctx.freeAlignmentMembers=()=>elements.map(element=>({element,node:{querySelector:()=>null,setAttribute(){}}}));
   const event={target:{closest:()=>({dataset:{alignObjects:'center'}})}};
   click(event);
   assert.deepEqual(elements,expected);
   click(event);
   assert.deepEqual(elements,expected);
  }
 });
}
