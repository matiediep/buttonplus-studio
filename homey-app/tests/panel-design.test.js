'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const file=name=>resolve(__dirname,edition,name+'.js');
 const DevicePages=require(file('device-pages'));
 const DisplayModel=require(file('display-model'));
 const source=readFileSync(file('panel-design-ui'),'utf8');
 /** Load the editor with a real panel model and no connected hardware. */
 function fixture(){
  const pg={id:'a',name:'Thuis',enabled:true,modules:['m',null]};
  const p={id:'p',count:2,barSlots:[1,3],pages:[pg,{...pg,id:'b',name:'Zolder',modules:[]}]};
  const state={panels:[p],screens:[],modules:[{id:'m',name:'Keuken'}],pageTemplates:[]};
  const ui=vm.createContext({WasteTemplates:require(file('waste-templates')),WeatherTemplates:require(file("weather-templates")),IconLibrary:require(file("icon-library")),DevicePages,DisplayModel,TextEncoder,TextDecoder,structuredClone,state,selected:-1,ScreenObjects:require(file('screen-objects')),
   ButtonFaces:require(file('button-faces')),studioActionLocked:()=>false,studioT:key=>key,view:'config',pageId:pg.id,panelId:p.id,editor:null,api(){},
   iconImage:id=>`<img data-icon="${id}">`,screen:()=>null,moduleBy:id=>state.modules.find(x=>x.id===id),panel:()=>p,page:()=>pg,
   document:{addEventListener(){}},render(){},mark(){},selectPage(){},$:()=>null,
   deviceHTML:panel=>String(panel.count),esc:String,actionOption:id=>id,studioError:String,toast:assert.fail});
  ui.document.addEventListener=(type,listener)=>{if(type==='change'&&!ui.actionChange)ui.actionChange=listener;};
  vm.runInContext(readFileSync(file('button-actions-ui'),'utf8'),ui);
  ui.document.addEventListener=(type,listener)=>{if(type==='toggle')ui.toggleSection=listener;};
  vm.runInContext(readFileSync(file('device-pages-ui'),'utf8'),ui);
  vm.runInContext(readFileSync(file('panel-workspace-ui'),'utf8'),ui);
  vm.runInContext(readFileSync(file('preview-actions'),'utf8'),ui);
  vm.runInContext(readFileSync(file('button-module-ui'),'utf8'),ui);
  const buttonFields=readFileSync(file('button-layout-ui'),'utf8');
  vm.runInContext(buttonFields.slice(buttonFields.indexOf('function emojiFieldButton('),buttonFields.indexOf('function fixedButtonFaceFields(')),ui);
  const palette=readFileSync(file('palette-ui'),'utf8');
  ui.ColorPalette=require(file('color-palette'));
  vm.runInContext(palette,ui);
  ui.newStudioUuid=require('node:crypto').randomUUID;
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenEditorSections('),studio.indexOf("document.addEventListener('toggle',event=>",studio.indexOf('function revealEditorSection('))),ui);
  vm.runInContext('let valueFontContext;'+studio.slice(studio.indexOf('function autoValueFontSize('),studio.indexOf('function measurePanelText(')),ui);
  vm.runInContext(studio.slice(studio.indexOf('function hasSelectedScreenObject()'),studio.indexOf('function syncScreenObjectTools()')),ui);
  vm.runInContext(studio.slice(studio.indexOf('function inlineDesignChanged()'),studio.indexOf('function closeModal()')),ui);
  vm.runInContext(studio.slice(studio.indexOf('const screenAddGlyphs'),studio.indexOf('function screenMultiSelectButton'))+
   studio.slice(studio.indexOf('function screenObjectToolbar'),studio.indexOf('function inlineScreenFields')),ui);
  vm.runInContext(readFileSync(file('artwork-ui'),'utf8'),ui);
  vm.runInContext(source,ui);
  vm.runInContext(readFileSync(file('incident-pages-ui'),'utf8'),ui);
  Object.assign(ui,{catalog:{homey:true},sharedPanelEditor:null,panelPresence:()=>({firmware:'0.3.340'}),previewFirmwareSupports:()=>true});
  return {ui,p,pg};
 }
 test(edition+' offers library targets only when editing that existing action',()=>{
  const {ui}=fixture();
  for(const main of [false,true])for(const gesture of DevicePages.navigationGestures){
   const choices=current=>Array.from(ui.availableButtonModes(main,gesture,current),row=>row[0]);
   assert.ok(choices().includes('other'));
   for(const kind of ['screen','switch']){
    assert.ok(!choices().includes(kind));
    assert.ok(choices(kind).includes(kind));
   }
  }
 });
 test(edition+' edits independent main sheets, pauses without losing data and protects the base',async()=>{
  const {ui,p,pg}=fixture();
  pg.screen=null;
  ui.screen=id=>ui.state.screens.find(s=>s.id===id);
  ui.closeModal=()=>{};
  await ui.panelDesignAction({},'screen-settings');
  ui.panelDesignChange({checked:true,hasAttribute:k=>k==='data-main-sheets'});
  assert.equal(pg.mainSheets.length,1);
  const base=pg.screen,extra=pg.mainSheets[0];
  pg.navigation={2:'b'};
  assert.equal(DevicePages.activeNavigationEntry(ui.state,p,pg,2),undefined);
  assert.ok(!ui.reachableDesignPages(p).has('b'));
  ui.screen(base).mainButtons={actions:['next','previous']};
  assert.equal(ui.panelPart(p,pg,-1).id,extra);
  assert.equal(ui.panelPart(p,pg,0).id,base);
  ui.changeMainSheets(p,pg,'add-main-sheet');
  const third=pg.mainSheets[1];
  ui.changeMainSheets(p,pg,'main-earlier');
  assert.deepEqual(Array.from(pg.mainSheets),[third,extra]);
  ui.changeMainSheets(p,pg,'disable');
  assert.equal(ui.selectedMainSheet(pg),base);
  assert.equal(DevicePages.activeNavigationEntry(ui.state,p,pg,2).page,'b');
  assert.deepEqual(ui.screen(base).mainButtons.actions,['next','previous']);
  ui.changeMainSheets(p,pg,'enable');
  assert.equal(ui.state.screens.length,3);
  ui.changeMainSheets(p,pg,'confirm-main-sheet',base);
  assert.equal(pg.screen,base);
  for(const id of [extra,third]){
   ui.changeMainSheets(p,pg,'select-main-sheet',id);
   ui.changeMainSheets(p,pg,'confirm-main-sheet',id);
  }
  assert.ok(!pg.mainSheets);
  assert.equal(ui.state.screens.length,1);
  assert.equal(p.pages.length,2);
 });
 test(edition+' keeps the tested overview sheet selectable after 1× and live redraws',async()=>{
  for(const kind of ['heat','lamp','cover','media'])for(const count of [3,1]){
   const {ui,p,pg}=fixture();
   Object.assign(p,{count,barSlots:Array.from({length:count},(_,i)=>i+1)});
   Object.assign(pg,ui.heatPreviewExample('a','Kamers'),{templateId:kind});
   ui.state.pageTemplates.push({id:kind,kind});
   if(kind==='cover'){
    const covers=ui.coverPreviewExample('a','Kamers').devices;
    pg.devices=pg.devices.map((device,i)=>({...covers[i%4],id:device.id,name:device.name}));
    ui.coverPreviewPage=page=>page;
   }
   for(const device of pg.devices)device.status='demo|state';
   ui.catalog.devices=[];
   Object.assign(ui,{studioLanguage:'nl',capabilityFor:()=>null,visualExamplesReady:()=>null,displayPreviewRgbAttribute:()=>'',refreshControllerValues:async()=>{},
    screenHTML:(_,__,{content,mapKey})=>content+(mapKey?.(1,'','display-key')||''),
    templateShortcutBars:(_p,_pg,options)=>JSON.stringify(options)});
   ui.document.querySelectorAll=()=>[];
   const draw=()=>ui.devicePagePreview(p,pg,false,ui.panelTestDetail(p,pg));
   const index=count===1?1:6;
   if(count===1)assert.match(draw(),/data-face-id="next"/);
   ui.inspectDesignKey(index,'Volgende','next');
   const total=count===1?5:2;
   let html,task;
   ui.render=()=>{html=draw();};
   ui.panelKeyNodes=()=>Array.from({length:index+1},()=>({click(){
    task=ui.navigateDevicePagePreview('next',{closest:()=>null});
   }}));
   for(let i=1;i<=total;i++){
    ui.testSelectedKey(p,pg,'click',{isConnected:true});
    await task;
    const shown=(i%total+1)+' / '+total;
    assert.ok(html.includes(shown),shown);
    assert.ok(draw().includes(shown));
    assert.equal(ui.panelTestDetail(p,pg),false);
    assert.ok(ui.devicePagePreview(p,pg,true,false).includes('1 / '+total));
    if(i===1){
     const replacement={closest:()=>null};
     const next={content:{firstElementChild:replacement}};
     const preview={dataset:{devicePreviewPanel:p.id,devicePreviewPage:pg.id,previewSources:'demo|state',
      devicePreviewInteractive:'false'},classList:{contains:()=>false},contains:()=>false,
      replaceWith:node=>assert.equal(node,replacement)};
     ui.document.createElement=()=>next;
     ui.document.querySelectorAll=selector=>selector==='[data-device-preview-panel]'?[preview]:[];
     ui.refreshDevicePagePreviews('demo|state');
     assert.ok(next.innerHTML.includes(shown));
     const device=pg.devices[count===1?1:4];
     ui.inspectDesignKey(2,device.name,device.id);
     assert.ok(draw().includes(device.name));
     // The inline source form redraws the same page with its own draft panel ID.
     const draft={...p,id:'draft:'+p.id};
     assert.ok(ui.devicePagePreview(draft,{...pg},false,false).includes(shown));
     assert.ok(ui.devicePagePreview(draft,{...pg,id:'other'},false,false).includes('1 / '+total));
     assert.equal(vm.runInContext('panelDesign.deviceId',ui),device.id);
     ui.inspectDesignKey(index,'Volgende','next');
    }
   }
  }
 });
 test(edition+' saves the label position only on the current page and restores the default',()=>{
  const {ui,p,pg}=fixture();
  const preview={dataset:{}};
  ui.$=selector=>selector==='[data-compose-canvas] .device'?preview:null;
  const choose=value=>ui.panelDesignChange({value,hasAttribute:name=>name==='data-button-label-position'});
  ui.actionOption=(id,label,current)=>id===current?'selected:'+label:label;
  assert.match(ui.buttonLabelField(pg),/selected:Label onder/);
  choose('top');
  assert.match(ui.buttonLabelField(pg),/selected:Label boven/);
  choose('bottom');
  assert.equal(pg.buttonLabelPosition,'bottom');
  assert.equal(preview.dataset.labelPosition,'bottom');
  assert.equal(p.pages[1].buttonLabelPosition,undefined);
  choose('<invalid>');
  assert.equal(pg.buttonLabelPosition,'bottom');
  assert.match(ui.buttonLabelField(pg),/selected:Label onder/);
 });
 test(edition+' selects weather keys without switching views and tests each press from the same bar',async()=>{
  const {ui,p,pg}=fixture();
  const cap=id=>({id,type:id==='recap'?'string':'number'});
  const model={kind:'weather',name:'Weer',id:'w',
   forecast:{id:'app',name:'KNMI',driverId:'homey:app:nl.bochove.knmi:knmi',
    capabilities:['current_temp','recap','expected_today_max_temp','expected_tomorrow_max_temp'].map(cap)},
   localStation:{id:'station',name:'Station',driverId:'homey:app:test:station',
    capabilities:['measure_temperature','measure_wind_strength'].map(cap)},
   weatherActions:{'6-double':'forecast','6-triple':'today','6-longpress':'history'}};
  ui.state.pageTemplates.push(model);
  pg.templateId=model.id;
  p.count=3;p.barSlots=[1,2,3];
  const root={classList:{contains:()=>false},querySelector:()=>null,querySelectorAll:()=>[]};
  const keys=ui.fixedGestureKeys(p,pg);
  const nodes=DevicePages.navigationKeys(p).map(button=>{
   const key=keys.find(k=>k.button===button&&k.gesture==='click');
   return {dataset:{faceId:key?'weather:'+key.id:'',faceLabel:key?.name},textContent:'',style:{},setAttribute(){},getAttribute(){},removeAttribute(){},
    addEventListener(type,fn){if(type==='click')this.click=()=>fn({preventDefault(){},stopPropagation(){}});}};
  });
  ui.document.querySelector=q=>q.includes('data-compose-canvas')?root:null;
  ui.panelKeyNodes=()=>nodes;
  ui.mountDesignKeys();
  const button={isConnected:true,closest:()=>null};
  const active=()=>ui.activePreviewSubview(p,pg,false);
  const test=gesture=>ui.testSelectedKey(p,pg,gesture,button);
  nodes[5].click();
  assert.equal(active(),undefined);
  assert.match(ui.panelInspector(p,pg,false),/data-screen-section="weather-actions" open>[^]*data-weather-key="6" >[^]*data-weather-action="6-longpress"/);
  const bar=ui.panelTestBar(p,pg);
  for(const name of ['Nu','Voorspelling','Vandaag','Historie'])assert.ok(bar.includes(' · '+name+'"'),bar);
  for(const [gesture,view] of [['click','local'],['double','forecast'],['longpress','history'],['triple','today']]){
   await test(gesture);
   assert.equal(active(),view==='today'?undefined:'weather:'+view);
   assert.equal(ui.panelTestDetail(p,pg),false);
   assert.equal(ui.panelTestBar(p,pg),bar);
   let shown;
   ui.screenHTML=({elements})=>{shown=elements;return '';};
   ui.displayPreviewRgbAttribute=ui.templateShortcutBars=()=>'';ui.studioLanguage='nl';ui.configuration={};
   ui.weatherPagePreview(p,pg,model,false,false);
   assert.deepEqual(shown,ui.WeatherTemplates.pageElements(model,view,{langCode:'nl'},DevicePages.templateStyle(model,ui.state)));
  }
  await test('click');
  nodes[7].click();
  assert.equal(active(),'weather:local');
  assert.match(ui.panelTestBar(p,pg),/ · Terug"/);
  await test('click');
  assert.equal(active(),undefined);
  nodes[0].click();
  assert.equal(ui.panelTestBar(p,pg).match(/ disabled/g)?.length,4);
  assert.equal(pg.dirty,undefined);
 });
 test(edition+' opens saved weather settings synchronously for the assigned key without a catalogue request',async()=>{
  const {ui,p,pg}=fixture();
  const localStation={id:'station',name:'Station',driverId:'station',capabilities:[
   {id:'measure_temperature',type:'number'},{id:'measure_wind_strength',type:'number'}]};
  const template={id:'weather',name:'Weather',kind:'weather',localStation,forecast:{...localStation,id:'forecast'}};
  ui.state.pageTemplates.push(template);
  pg.templateId=template.id;
  p.count=3;p.barSlots=[1,2,3];
  ui.catalog={selectiveLive:true,devices:[]};
  let loads=0,opened;
  ui.editorDeviceChoices=async()=>{loads++;return ui.catalog;};
  ui.mountTemplateForm=(_id,_options,host)=>{opened=ui.weatherTemplateEditor(ui.weatherSourceSection(template,host.selection));};
  const host={isConnected:true,querySelector:()=>null,removeAttribute(){}};
  ui.inspectDesignKey(5);
  const ready=ui.mountModuleSource(host);
  assert.equal(loads,0);
  assert.match(opened,/data-screen-section="current" open>/);
  await ready;
  template.weatherActions={'3-click':'local'};
  assert.equal(ui.weatherSourceSection(template,{slot:2}),'current');
  delete template.forecast;
  delete template.weatherActions;
  assert.equal(ui.weatherSourceSection(template,{slot:2}),'current');
  delete template.localStation;
  await ui.mountModuleSource(host);
  assert.equal(loads,1);
 });
 test(edition+' keeps the 24-byte limit and clears the toolbar alert after correction',()=>{
  const {ui,p,pg}=fixture();
  const bar={firstElementChild:{textContent:''},classList:{toggle(_,open){bar.open=open;}},parentElement:{scrollIntoView(){}}};
  const fields=[];
  ui.$=selector=>selector==='#app .compose-errors'?bar:null;
  ui.document.querySelectorAll=()=>fields;
  ui.NumericActions=require(file('numeric-actions'));
  ui.MqttModel=require(file('mqtt-model'));
  ui.artworkError=()=>'';
  ui.editor=ui.defaultButtonEditor(pg);
  const item=ui.editor.item;
  item.buttonLayouts[0]=ui.ButtonFaces.newLayout(4);
  assert.match(ui.panelDesignToolbar(p,pg),/compose-errors" role="alert" aria-atomic="true"/);
  assert.equal(ui.applyDesignEditor(),false);
  assert.equal(bar.firstElementChild.textContent,'Vul een label in.');
  item.topLabels[0]='é'.repeat(13);
  fields.push({dataset:{},textContent:'Kleurschaal'},{dataset:{panelError:'Kleurschaal'}});
  ui.refreshPanelErrors();
  assert.equal(bar.firstElementChild.textContent,'Vul een label in.\nKleurschaal');
  item.topLabels[0]='é'.repeat(12);
  ui.refreshPanelErrors();
  assert.equal(bar.firstElementChild.textContent,'Kleurschaal');
  fields.length=0;
  ui.refreshPanelErrors();
  assert.equal(bar.open,false);
  assert.equal(bar.firstElementChild.textContent,'');
  const form={isConnected:true,dataset:{}};
  fields.push(form);
  ui.panelFormError(form,'Kies een apparaat.');
  assert.equal(bar.firstElementChild.textContent,'Kies een apparaat.');
 });
 test(edition+' keeps all nine layouts visible for every selection',()=>{
  const {ui}=fixture();
  ui.iconImage=()=>'<img>';
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const item={buttonLayouts:[null,{type:5,objects:[{type:'text',text:'Test'}]}]};
  for(const id of [1,2,3,4,'value-with-label','value',5,'icon-value','icon-value-label']){
   if(typeof id==='number')item.buttonLayouts[1].type=id;
   if(String(id).startsWith('icon-'))item.buttonLayouts[1].objects=[{type:'value',x:0,y:0,width:160,height:id==='icon-value'?80:57,
    textFit:{mode:'ellipsis'},textAlign:'center',valueIconPosition:'above',dynamicStyle:{mode:'exact',show:'icon',rules:[]}}];
   if(id==='icon-value-label')item.buttonLayouts[1].objects.push({type:'text',x:0,y:57,width:160,height:23,text:'POORT'});
   ui.buttonMeasurementLayout=()=>String(id).startsWith('value')?id:null;
   const html=ui.buttonLayoutChoice(item,1);
   assert.doesNotMatch(html,/<details|<summary/);
   assert.match(html,/<div class="button-layout-options">/);
   assert.equal(html.match(/class="button-layout-name"/g).length,9);
   assert.match(html,/Icoon op basis van een waarde/);
   assert.match(html,/Icoon op basis van een waarde met vast label/);
   assert.equal(html.match(/data-button-layout="1"/g).length,9);
   assert.equal(html.match(/layout-thumbnail/g).length,9);
   assert.equal(html.match(/checked/g).length,1);
   const chosen=html.replace(/\s+checked>/g,' checked>').split('<label>').find(row=>row.includes('value="'+id+'" checked'));
   assert.match(chosen,/<span class="button-layout-name">[^<]+<\/span><\/label>/);
   assert.match(chosen,/mini-button-right/);
  }
 });
 test(edition+' selects visible fixed button parts and only enables deletion for the selected background',()=>{
  const {ui}=fixture();
  const rect=(left,top,right,bottom)=>({getBoundingClientRect:()=>({left,top,right,bottom})});
  const icon=rect(50,30,90,70);
  const label={...rect(0,0,160,23),querySelector:()=>null,childNodes:[{nodeType:3,textContent:'Test'}]};
  const row={querySelectorAll:()=>[icon],querySelector:key=>key==='img'?icon:rect(90,35,135,65)};
  const screen={dataset:{},querySelector:key=>key==='.mini-top'?label:row};
  ui.document.createRange=()=>({selectNodeContents(){},getClientRects:()=>[{left:40,top:2,right:120,bottom:22}]});
  const hit=(x,y)=>ui.fixedButtonHit(screen,x,y,true,true);
  assert.equal(hit(80,10),'label');
  assert.equal(hit(5,10),'background');
  assert.equal(hit(65,35),'icon');
  assert.equal(hit(120,50),'value');
  assert.equal(hit(150,55),'background');
  const trash={setAttribute(){}};
  const section={dataset:{},querySelector:()=>null};
  ui.document.querySelector=()=>({querySelector:key=>key==='[data-fixed-trash]'?trash:key.startsWith('details')?section:screen});
  ui.editor={kind:'modules',inlineKey:true,moduleGroup:'display',item:{backgroundIds:['photo',null]}};
  for(const part of ['background','text','icon','value','display','background']){
   section.dataset.screenSection=part;
   ui.syncFixedButtonSelection();
   assert.equal(trash.disabled,part!=='background');
  }
  ui.editor.moduleSide=1;
  ui.syncFixedButtonSelection();
  assert.ok(trash.disabled);
 });
 test(edition+' moves selected layers back together and disables the icon at the back',()=>{
  const {ui}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenSelection()'),studio.indexOf('function screenSelectionFrameHTML')),ui);
  const layers=()=>['text','rectangle','text','icon','circle','text'].map((type,id)=>({type,id}));
  const elements=layers();
  let draws=0;
  ui.redrawEditorAt=()=>draws++;
  ui.editor={kind:'screens',item:{elements}};
  assert.match(ui.screenObjectBackButton(),/ disabled>/);
  ui.setScreenSelection([3,4,2]);
  assert.doesNotMatch(ui.screenObjectBackButton(),/disabled|<span/);
  assert.match(ui.screenObjectBackButton(),/aria-label="Object naar achteren \(3\)">\s*<svg/);
  ui.moveScreenObjectBack();
  assert.deepEqual(elements.map(e=>e.id),[2,4,3,0,1,5]);
  assert.deepEqual(Array.from(ui.editor.screenSelection),[2,1,0]);
  assert.match(ui.screenObjectBackButton(),/ disabled>/);
  ui.moveScreenObjectBack();
  assert.equal(draws,1);
  ui.setScreenSelection([0,5]);
  ui.moveScreenObjectBack();
  assert.deepEqual(elements.map(e=>e.id),[2,4,3,5,1,0]);
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const objects=layers();
  ui.editor={kind:'modules',inlineKey:true,moduleSide:1,freeMulti:[null,[3,2]],item:{buttonLayouts:[null,{type:5,objects}]}};
  ui.selectFreeField=(index,group)=>{ui.editor.freeMulti[1]=group;};
  ui.moveFreeSelectionBack();
  assert.deepEqual(objects.map(e=>e.id),[2,1,3,0,4,5]);
  assert.deepEqual(Array.from(ui.editor.freeMulti[1]),[2,0]);
  assert.match(ui.freeObjectTools(-1),/data-back-free-objects[^>]* disabled>/);
 });
 test(edition+' keeps the selected button content in preview order after single and multiple layer moves',()=>{
  const {ui}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  Object.assign(ui,{BackgroundAssets:{get:()=>null},freeFieldContent:o=>'item-'+o.id,
   freeFieldStyle:()=>'',resizeHandlesHTML:()=>'',screenDragGuidesHTML:()=>'',redrawEditorAt(){}});
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  for(const selection of [[2],[2,3]]){
   const objects=['icon','rectangle','artwork','text','circle'].map((type,id)=>({type,id}));
   const layout={type:5,objects};
   ui.editor={kind:'modules',inlineKey:true,moduleSide:0,freeFields:[2],freeMulti:[selection.length>1?selection:null],
    item:{buttonLayouts:[layout]}};
   ui.selectFreeField=(index,multi)=>{ui.editor.freeFields[0]=index;ui.editor.freeMulti[0]=multi;};
   ui.moveFreeSelectionBack();
   const canvas=ui.freeButtonEditorCanvas(ui.editor.item,0);
   const preview=ui.freeButtonPreview(layout);
   const order=markup=>markup.match(/item-\d/g);
   assert.deepEqual(order(canvas),selection.length===1?['item-1','item-4','item-2','item-0','item-3']:
    ['item-1','item-4','item-2','item-3','item-0']);
   assert.deepEqual(order(canvas),order(preview));
   assert.equal(canvas.match(/free-canvas-field selected/g).length,selection.length);
   for(const match of canvas.matchAll(/data-free-field="(\d+)"[^>]*>\s*<span[^>]*>item-(\d+)/g))
    assert.equal(objects[Number(match[1])].id,Number(match[2]));
  }
  assert.equal(/\.free-canvas-field\.selected(?!::)[^{}]*\{[^}]*z-index\s*:/.test(css),false);
  assert.match(css,/\.free-canvas-field\.selected::after\s*\{[^}]*pointer-events: none;[^}]*z-index: 19;/);
 });
 test(edition+' copies selected objects in layer order as one operation',()=>{
  const {ui}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenSelection()'),studio.indexOf('function screenSelectionFrameHTML'))+
   studio.slice(studio.indexOf('function copyOffset('),studio.indexOf('function openDateTimeTemplates')),ui);
  let error='',target='a';
  Object.assign(ui,{screenObjectError:()=>'',screenObjectDuplicateError:message=>{error=message;},
   redrawEditorAt(){},$:()=>({value:target,close(){}})});
  const elements=[10,80].map(x=>({type:'text',x,y:10,width:40,height:20,text:String(x)}));
  ui.editor={kind:'screens',item:{id:'a',elements}};
  ui.setScreenSelection([1,0]);
  assert.match(ui.screenObjectDuplicateButton(),/aria-label="Dupliceren \(2\)">\s*<svg[^]*<\/svg><\/button>/);
  ui.confirmScreenObjectDuplicate();
  assert.deepEqual(Array.from(ui.editor.screenSelection),[2,3]);
  assert.equal(elements[3].x-elements[2].x,70);
  assert.notEqual(elements[2].x,elements[0].x);
  assert.equal(elements[2].text,'10');
  target='b';
  ui.state.screens=[{id:target,elements:Array(39).fill({})}];
  ui.confirmScreenObjectDuplicate();
  assert.match(error,/40/);
  assert.equal(ui.editor.objectCopies,undefined);
  ui.state.screens[0].elements.pop();
  ui.confirmScreenObjectDuplicate();
  assert.equal(ui.editor.objectCopies.length,2);
  assert.notEqual(ui.editor.objectCopies[0].element,elements[2]);
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const objects=[5,140].map(x=>({type:'text',x,y:10,width:20,height:20,text:String(x)}));
  ui.editor={kind:'modules',inlineKey:true,item:{buttonLayouts:[{type:5,objects}]}};
  assert.match(ui.freeObjectTools(-1),/data-duplicate-free-objects[^>]* disabled/);
  ui.editor.freeMulti=[[1,0]];
  ui.selectFreeField=(index,group)=>{ui.editor.freeMulti=[group];};
  ui.duplicateFreeObjects();
  assert.deepEqual(Array.from(ui.editor.freeMulti[0]),[2,3]);
  assert.deepEqual(objects.map(o=>o.x),[5,140,0,135]);
 });
 test(edition+' labels only pages outside the start page routes, including isolated cycles and renamed pages',()=>{
  const {ui,p}=fixture();
  ui.state.screens=[{id:'fixed',mainButtons:{actions:['none','none']}}];
  p.pages=['a','b','c','d','e','f'].map(id=>({id,name:id.toUpperCase(),screen:'fixed',enabled:id!=='f',modules:[]}));
  const [a,b,c,d,e]=p.pages;
  p.startPageId=b.id;
  b.navigation={3:{page:c.id,gesture:'longpress'},4:'f'};
  c.navigation={7:a.id};
  a.navigation={3:b.id};
  d.navigation={3:e.id};
  e.navigation={3:d.id};
  const picker=()=>ui.designPagePicker(p,d);
  assert.match(picker(),/selected>D \(ongebruikt\)<\/option>/);
  assert.deepEqual([...picker().matchAll(/>(.) \(ongebruikt\)</g)].map(m=>m[1]),['D','E','F']);
  assert.doesNotMatch(ui.panelStartPageField(p),/ongebruikt/);
  const option={};
  ui.page=()=>d;
  ui.$=key=>key==='[data-compose-page]'?{selectedOptions:[option]}:null;
  ui.panelPagesError=()=>null;
  vm.runInContext("panelDesign.mode='page-settings'",ui);
  ui.panelDesignChange({value:'Nieuw',hasAttribute:key=>key==='data-compose-title'});
  assert.equal(option.textContent,'Nieuw (ongebruikt)');
  assert.equal(d.name,'Nieuw');
  c.navigation[8]='d';
  assert.equal(picker().match(/ongebruikt/g).length,1);
  delete c.navigation[8];
  const options=p.pages.map(page=>({value:page.id}));
  ui.$=key=>key==='[data-compose-page]'?{options}:null;
  ui.choosePanelStartPage(p,d.id);
  assert.equal(options[0].textContent,'A (ongebruikt)');
  assert.equal(options[3].textContent,'Nieuw');
  assert.equal(picker().match(/ongebruikt/g).length,4);
 });
 test(edition+' follows active sheets, physical gesture actions and device links but ignores parked bars',()=>{
  const {ui,p,pg}=fixture();
  ui.state.screens=[{id:'fixed',mainButtons:{actions:['none','none']}}];
  pg.screen='fixed';
  pg.parkedModules={2:'parked'};
  pg.navigation={5:'orphan'};
  ui.state.modules.push({id:'extra',doubleActions:['page|b','none']},{id:'parked',actions:['page|orphan','none']});
  p.pages[1].screen='fixed';
  p.pages[1].deviceLinks=[null,null,{page:'lamp',device:'light'}];
  p.pages.push({id:'sheet',buttonSheetOf:'a',name:'Blad',enabled:true,modules:['extra',null]},
   {id:'lamp',name:'Lamp',templateId:'lights',enabled:true,devices:[{id:'light'}]},
   {id:'orphan',name:'Los',enabled:true,modules:[]});
  ui.state.pageTemplates.push({id:'lights',kind:'lamp',name:'Lamp'});
  const html=ui.designPagePicker(p,pg);
  assert.doesNotMatch(html,/Blad|Lamp \(ongebruikt\)|Zolder \(ongebruikt\)/);
  assert.match(html,/Los \(ongebruikt\)/);
  assert.equal(html.match(/ongebruikt/g).length,1);
 });
 test(edition+' follows a component switch and the fixed page action on its replacement bar',()=>{
  const {ui,p,pg}=fixture();
  pg.screen='stop';
  ui.state.screens=[{id:'stop',mainButtons:{actions:['none','none']}}];
  ui.state.modules[0].tripleActions=['switch|part','none'];
  ui.state.modules.push({id:'replacement',actions:['page|b','none']});
  ui.state.pageTemplates.push({id:'swap',kind:'switch',modules:['replacement',null]});
  p.pages.push({id:'part',name:'Wissel',templateId:'swap',enabled:true});
  assert.doesNotMatch(ui.designPagePicker(p,pg),/ongebruikt/);
  pg.navigation={3:{page:'b',gesture:'triple'}};
  assert.match(ui.designPagePicker(p,pg),/Wissel \(ongebruikt\)/);
 });
 test(edition+' counts previous and next actions unless a navigation link replaces them',()=>{
  const {ui,p,pg}=fixture();
  p.pages.push({id:'c',name:'Derde',enabled:true,modules:[],screen:'stop'});
  ui.state.screens=[{id:'stop',mainButtons:{actions:['none','none']}}];
  p.pages[1].screen='stop';
  assert.doesNotMatch(ui.designPagePicker(p,pg),/ongebruikt/);
  pg.navigation={1:'b'};
  assert.match(ui.designPagePicker(p,pg),/Derde \(ongebruikt\)/);
 });
 test(edition+' provides the same navigation on the panel and inside its editors',()=>{
  const {ui,p,pg}=fixture();
  for(const inside of [false,true]){
   const toolbar=ui.panelDesignToolbar(p,pg,inside);
   assert.doesNotMatch(toolbar,/data-compose-panel|← Panelen/);
   if(!inside)assert.doesNotMatch(toolbar,/data-compose-page/);
   const html=toolbar+(inside?'':ui.designPagePicker(p,pg));
   assert.doesNotMatch(toolbar,/compose-modes|compose-live|compose-edit|Bewerken|Live testen/);
   for(const text of ['Paneel ontwerpen','data-compose-page','Paneelinstellingen'])
    assert.ok(html.includes(text),text);
   if(inside)assert.match(html,/← Terug/);
  }
 });
 test(edition+' returns to the same page or follows the explicit editor destination',async()=>{
  const {ui,pg}=fixture();
  ui.closeModal=()=>{ui.editor=null;};
  ui.editor={placement:{}};
  await ui.panelDesignAction({},'back');
  assert.equal(ui.editor,null);
  assert.equal(ui.page(),pg);
  ui.editor={placement:{}};
  let selected;
  ui.selectPage=id=>{selected=id;};
  ui.panelDesignChange({value:'b',hasAttribute:k=>k==='data-compose-page'});
  assert.equal(selected,'b');
 });
 test(edition+' identifies a template and follows its fixed return arrow without sending actions',async()=>{
  const {ui,p,pg}=fixture();
  const target=p.pages[1];
  const home={...pg,id:'home',name:'Start'};
  p.pages.push(home);
  p.startPageId=home.id;
  assert.doesNotMatch(ui.routeCard(p,{page:target.id}),/Sjabloon/);
  const template={kind:'waste',id:'w',name:'Afvalbeheer'};
  target.templateId=template.id;
  target.returnPage=home.id;
  ui.state.pageTemplates.push(template);
  assert.match(ui.routeCard(p,{page:target.id}),/Open pagina · Zolder <small>Sjabloon · Afvalbeheer/);
  target.name=template.name;
  assert.match(ui.routeCard(p,{page:target.id}),/Afvalbeheer <small>Sjabloon<\/small>/);
  let current=pg;
  ui.page=()=>current;
  ui.selectPage=(id,preview)=>{assert.equal(preview,true);current=p.pages.find(q=>q.id===id);};
  const source=readFileSync(file('device-pages-ui'),'utf8');
  vm.runInContext(source.slice(source.indexOf('function wastePagePreview'),source.indexOf('function chargerPagePreview')),ui);
  ui.WasteTemplates={overflowSource:()=>'',elements:()=>[]};
  ui.capabilityFor=()=>null;
  ui.screenHTML=()=>'';
  vm.runInContext(source.slice(source.indexOf('function templateShortcutBars'),source.indexOf('function watchPlacementPreview')),ui);
  ui.devicePageButtonFace=label=>label;
  const html=ui.wastePagePreview(p,target,template,false,false);
  const faceId=html.match(/data-face-label="Terug" data-face-id="([^"]+)"/)?.[1];
  assert.equal(faceId,'back');
  let press;
  const arrow={dataset:{faceId},setAttribute(){},style:{},removeAttribute(){},addEventListener:(type,fn)=>{if(type==='click')press=()=>fn({preventDefault(){},stopPropagation(){}});}};
  const root={classList:{contains:()=>false},querySelector:()=>null,querySelectorAll:()=>[]};
  ui.document.querySelector=()=>root;
  ui.panelKeyNodes=()=>[null,null,null,null,null,arrow];
  const back=()=>{ui.mountDesignKeys();press();};
  await ui.panelDesignAction({},'open',target.id);
  assert.equal(current,target);
  back();
  assert.equal(current,pg);
  ui.panelDesignChange({value:target.id,hasAttribute:k=>k==='data-compose-page'});
  back();
  assert.equal(current,pg);
  current=target;
  back();
  assert.equal(current,home);
  current=target;
  target.returnPage='deleted';
  await ui.testPreviewButton({getAttribute:()=>null,closest:()=>null},'back');
  assert.equal(current,home);
  assert.equal(p.dirty,undefined);
 });
 test(edition+' carries changes to page choices without saving, and blocks invalid fields without discarding them',async()=>{
  const {ui}=fixture();
  ui.editor={inlineKey:true,placement:{},item:{name:'Updated'},original:'{}'};
  let staged=0;
  ui.persist=()=>staged++;
  ui.closeModal=()=>assert.fail('unexpected discard prompt');
  ui.applyDesignEditor=()=>false;
  await ui.panelDesignAction({},'add');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
  assert.ok(ui.editor);
  ui.applyDesignEditor=()=>true;
  await ui.panelDesignAction({},'add');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'add');
  assert.equal(staged,1);
  assert.equal(ui.editor,null);
 });
 test(edition+' counts an open edit once, saves explicitly and discards only later changes',async()=>{
  const {ui,p,pg}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  const sent=[];
  Object.assign(ui,{panelId:p.id,designRevision:0,lastSavedRevision:0,homeyReady:true,
   clearTimeout(){},setTimeout(){assert.fail('autosave while designing');},saveTimer:null,
   controllerRevision:1,savePromise:Promise.resolve(),updateDraftNotice(){},mergePanelPublication(){},
   api:async(method,url,body)=>{sent.push(body);return {syncRevision:2};}});
  vm.runInContext(studio.slice(studio.indexOf('function persist('),studio.indexOf('const studioAppTitle')),ui);
  ui.trackPanelSession();
  assert.equal(ui.panelChangeCount(),0);
  ui.editor={inlineKey:true,placement:{},item:{name:'First'},original:'{}'};
  assert.equal(ui.panelChangeCount(),1);
  ui.editor.item.name='Second';
  assert.equal(ui.panelChangeCount(),1);
  ui.applyDesignEditor=()=>{pg.name=ui.editor.item.name;return true;};
  await ui.stagePanelFields(true);
  assert.equal(ui.panelChangeCount(),1);
  assert.equal(sent.length,0);
  await ui.queueSave();
  assert.equal(sent.length,1);
  assert.equal(ui.panelChangeCount(),0);
  ui.editor.item.name='Third';
  ui.leavePanelEditor(()=>{});
  ui.state.modules[0].name='Changed';
  ui.persist();
  assert.equal(ui.panelChangeCount(),2);
  ui.discardPanelSession();
  assert.equal(ui.state.panels[0].pages[0].name,'Second');
  assert.equal(ui.state.modules[0].name,'Keuken');
  assert.equal(ui.panelChangeCount(),0);
  assert.equal(sent.length,1);
 });
 test(edition+' keeps left and right physical key numbers with one to five bars and gaps',()=>{
  const {ui,p,pg}=fixture();
  assert.equal(ui.panelPart(p,pg,5).button,8);
  for(let n=1;n<=5;n++){
   DisplayModel.syncPanelBars(p,Array.from({length:n},(_,i)=>i+1));
   for(let i=0;i<2*n+2;i++){
    const part=ui.panelPart(p,pg,i);
    assert.equal(part.button,i+1);
    assert.equal(part.slot,Math.floor(i/2)-1);
    assert.equal(part.side,i%2);
   }
  }
 });
 test(edition+' shows the current action immediately for each test gesture without native tooltips',()=>{
  const {ui,p,pg}=fixture();
  const labels=['Licht aan',null,'Volgende pagina','Volume hoger'];
  ui.selectedKeyTest=(_p,_pg,gesture)=>{
   const label=labels[DevicePages.navigationGestures.indexOf(gesture)];
   return label?{label}:undefined;
  };
  const bar=ui.panelTestBar(p,pg);
  assert.doesNotMatch(bar,/\stitle=/);
  const tips=[...bar.matchAll(/class="compose-test-tip" aria-hidden="true">([^<]+)</g)];
  assert.deepEqual(tips.map(match=>match[1]),['Licht aan','Geen actie','Volgende pagina','Volume hoger']);
  assert.match(bar,/data-value="double"[^>]+aria-label="Knoptesten · 2× indrukken · Geen actie" disabled/);
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  assert.match(css,/compose-test-trigger[^{}]*:hover[^{}]*compose-test-tip[^{}]*\{[^}]*visibility:visible/);
  assert.match(css,/compose-test-trigger[^{}]*:focus-visible[^{}]*compose-test-tip/);
 });
 test(edition+' joins adjacent appearance sections independently of the template fields',()=>{
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8').replace(/\s+/g,'');
  const sections='.screen-editor-sections',appearance='[data-module-sections]';
  const visible=appearance+':not([hidden])';
  assert.ok(css.includes(`[data-compose-options]:has(>${sections}+${visible}){row-gap:0}`));
  assert.ok(css.includes(`${sections}:has(+${visible}){border-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0}`));
  assert.ok(css.includes(`${sections}+${appearance}>${sections}{border-top-left-radius:0;border-top-right-radius:0}`));
 });
 test(edition+' enables only runnable test presses and tests the selected side without changing its edit tab',async()=>{
  const {ui,p,pg}=fixture();
  const calls=[];
  Object.assign(ui,{actionLabel:key=>key,MqttModel:require(file('mqtt-model')),NumericActions:require(file('numeric-actions')),
   testPreviewButton:(_,action)=>calls.push(action)});
  const module=ui.state.modules[0];
  module.actions=['none','on|lamp|onoff'];
  module.doubleActions=['off|lamp|onoff','none'];
  module.tripleActions=['none','toggle|lamp|onoff'];
  module.longpressActions=['none','off|lamp|onoff'];
  const bar=()=>ui.panelTestBar(p,pg);
  assert.doesNotMatch(bar(),/compose-live/);
  assert.match(bar(),/>Knoptesten<\/span>/);
  assert.doesNotMatch(bar(),/Live testen/);
  assert.equal((bar().match(/disabled/g)||[]).length,4);
  ui.inspectDesignKey(3);
  assert.equal((bar().match(/disabled/g)||[]).length,1);
  assert.match(bar(),/data-value="double"[^>]+disabled/);
  const press=gesture=>ui.panelDesignAction({isConnected:true},'test-key',gesture);
  for(const gesture of DevicePages.navigationGestures)await press(gesture);
  assert.deepEqual(calls,['on|lamp|onoff','toggle|lamp|onoff','off|lamp|onoff']);
  assert.equal(vm.runInContext('panelDesign.gesture',ui),'click');
  ui.editor={inlineKey:true,kind:'modules',item:{actions:['none','toggle|new|onoff']}};
  await press('click');
  assert.equal(calls.at(-1),'toggle|new|onoff');
  assert.equal(module.actions[1],'on|lamp|onoff');
  ui.studioActionLocked=()=>true;
  assert.equal((bar().match(/disabled/g)||[]).length,4);
  await press('click');
  assert.equal(calls.length,4);
 });
 test(edition+' assigns the back arrow only to the chosen key and leaves empty neighbours blank',()=>{
  for(const side of [0,1]){
   const {ui,p,pg}=fixture();
   const studio=readFileSync(file('studio'),'utf8');
   vm.runInContext(studio.slice(studio.indexOf('function prepareDesignDraft'),studio.indexOf('function redrawEditorAt')),ui);
   Object.assign(ui,{catalog:{devices:[]},NumericActions:require(file('numeric-actions')),redrawEditorAt(){}});
   const index=4+side;
   ui.inspectDesignKey(index);
   ui.preparePanelPart(p,pg,ui.panelPart(p,pg,index),false);
   const item=ui.editor.item;
   const change=gesture=>ui.actionChange({target:{dataset:{buttonActionMode:side+'-'+gesture},value:'back'}});
   change('click');
   assert.equal(item.left,'');
   assert.equal(item.right,'');
   assert.equal(item.actions[side],'back');
   assert.equal(item.actions[1-side],'none');
   assert.equal(ui.ButtonFaces.layoutFace(ui.state,item,side,false).icon,'back');
   assert.equal(ui.ButtonFaces.layoutFace(ui.state,item,1-side,false).icon,null);
   item.icons[side]='home';
   change('double');
   assert.equal(item.icons[side],'home');
   assert.equal(item.doubleActions[side],'back');
   ui.actionChange({target:{dataset:{buttonActionMode:(1-side)+'-click'},value:'back'}});
   assert.equal(item.icons[side],'home');
   assert.equal(item.icons[1-side],'back');
  }
 });
 test(edition+' keeps the designer while testing a media key and returns through favorites to the editable overview',async()=>{
  const {ui,p,pg}=fixture();
  ui.state.pageTemplates.push({id:'music',kind:'media',name:'Media'});
  pg.templateId='music';
  pg.devices=[{id:'room',name:'Badkamer',status:'room|playing'}];
  ui.catalog={homey:true,devices:[]};
  let finish;
  ui.editorDeviceChoices=kind=>{assert.equal(kind,'media');return new Promise(resolve=>{finish=resolve;});};
  ui.visualExamplesReady=()=>true;
  ui.document.querySelectorAll=()=>[];
  ui.refreshControllerValues=async()=>{};
  ui.audioPreviewFavorites=()=>({items:[]});
  ui.liveAudioOverview=()=>({entries:[]});
  ui.moduleKeySummary=()=>'Detailpagina';
  ui.moduleInspector=()=>'<h2>Instellingen</h2>';
  ui.inspectDesignKey(2,'Badkamer','room');
  const button={isConnected:true,closest:()=>null,click:()=>ui.navigateDevicePagePreview('room',button)};
  const form={sourcePage:pg,selection:vm.runInContext('panelDesign',ui)};
  const preview={innerHTML:'',querySelector:()=>preview.innerHTML.includes('compose-end-test')};
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function render(){'),studio.indexOf('let infoGuide=')),ui);
  ui.document.querySelector=selector=>selector==='#app [data-compose-devices]'?form:preview;
  ui.trackPanelSession=()=>{};
  ui.mountDesignKeys=()=>{};
  ui.deviceHTML=(_p,_pg,_compact,interactive)=>interactive?'interactive':'selectable';
  ui.panelKeyNodes=()=>[null,null,preview.innerHTML.includes('interactive')?button:null];
  vm.runInContext("devicePagePreviewState={id:'p:a',sheet:0,selected:null}",ui);
  await ui.panelDesignAction(button,'test-key','click');
  const selected=()=>vm.runInContext('devicePagePreviewState.selected',ui);
  assert.equal(selected(),'room');
  finish({devices:[{id:'room',mediaGroups:['Kitchen']}]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ui.previewPlayerMetadata('room').mediaGroups,['Kitchen']);
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
  assert.match(ui.panelDesignView(p,pg,false),/Instellingen/);
  const late=vm.runInContext("loadPreviewPlayers(devicePagePreviewState,'room')",ui);
  vm.runInContext('devicePagePreviewState.favorite=0',ui);
  await ui.navigateDevicePagePreview('back',button);
  assert.equal(selected(),'room');
  await ui.navigateDevicePagePreview('back',button);
  assert.equal(selected(),null);
  finish({devices:[{id:'room',mediaGroups:['Late']}]});
  await late;
  assert.deepEqual(ui.previewPlayerMetadata('room').mediaGroups,['Kitchen']);
  assert.match(preview.innerHTML,/selectable/);
  assert.match(preview.innerHTML,/compose-test-key/);
  assert.equal(form.selection,vm.runInContext('panelDesign',ui));
  const html=ui.panelDesignView(p,pg,false);
  assert.match(html,/compose-add/);
  assert.match(html,/compose-test-key/);
  assert.match(html,/Instellingen/);
  assert.doesNotMatch(html,/compose-live|compose-edit/);
 });
 test(edition+' returns to the origin without reopening the previous bar over its own keys',async()=>{
  const {ui,p,pg}=fixture();
  const origin=p.pages[1];
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function prepareDesignDraft'),studio.indexOf('function redrawEditorAt'))+
   studio.slice(studio.indexOf('function selectPage(id,'),studio.indexOf('// Apply the same coordinates')),ui);
  Object.assign(ui,{catalog:{devices:[]},pageId:pg.id,page:()=>p.pages.find(q=>q.id===ui.pageId),
   MqttModel:require(file('mqtt-model')),NumericActions:require(file('numeric-actions')),actionLabel:String,
   panelKeyNodes:()=>Array(6).fill({getAttribute:()=>null,closest:()=>null}),fixedGestureKeys:()=>[]});
  ui.state.modules[0].actions=['none','back'];
  const original=structuredClone(p.pages);
  ui.rememberPreviewLocation(p,origin,false);
  ui.render=()=>ui.prepareAssignedPanelAction(p,ui.page());
  ui.inspectDesignKey(3);
  assert.equal(ui.editor.placement.page,pg.id);
  await ui.panelDesignAction({isConnected:true},'test-key','click');
  assert.equal(ui.page(),origin);
  assert.equal(ui.editor,null);
  assert.deepEqual(p.pages,original);
 });
 test(edition+' keeps the PIN interstitial on navigation tests and ignores disconnected buttons',async()=>{
  const {ui,pg}=fixture();
  pg.navigation={8:{page:'b',gesture:'triple',pin:{templateId:'pin'}}};
  ui.inspectDesignKey(5);
  const seen=[];
  ui.panelKeyNodes=()=>Array(6).fill({});
  ui.testPanelPin=(node,panel,page,link,action)=>seen.push([link.pin.templateId,action]);
  ui.testPreviewButton=()=>assert.fail('bypassed PIN');
  await ui.panelDesignAction({isConnected:false},'test-key','triple');
  assert.equal(seen.length,0);
  await ui.panelDesignAction({isConnected:true},'test-key','triple');
  assert.deepEqual(seen,[['pin','page|b']]);
 });
 test(edition+' keeps page commands together and preserves the selected object while viewing panel settings',async()=>{
  const {ui,p,pg}=fixture();
  const original={id:'main',name:'Shared screen',elements:[{type:'text',text:'Value'}]};
  pg.screen=original.id;
  ui.state.screens.push(original);
  ui.screen=id=>ui.state.screens.find(s=>s.id===id);
  ui.panelCanvas=()=>'<div>preview</div>';
  ui.panelSettingsView=()=>'<section>Paneelinstellingen</section>';
  ui.inlineScreenFields=()=>'<div>Objectvelden</div>';
  ui.inlineScreenActions=()=>'<button>Opslaan</button>';
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenSelection()'),studio.indexOf('function screenSelectionFrameHTML'))+
   studio.slice(studio.indexOf('function screenMultiSelectButton()'),studio.indexOf('function screenObjectToolbar')),ui);
  const html=()=>ui.panelDesignView(p,pg,false);
  assert.match(html(),/Paneel ontwerpen<\/h2><button[^>]*data-action="compose-manage"[^>]*aria-label="Paneelinstellingen"[^]*data-compose-page[^]*compose-add[^]*compose-screen-settings/);
  assert.equal(html().match(/data-action="compose-screen-settings"/g).length,1);
  assert.doesNotMatch(ui.panelObjectControls(),/compose-settings/);
  const picker=ui.designPagePicker(p,pg);
  assert.doesNotMatch(picker,/Startpagina|•••/);
  assert.match(picker,/data-action="compose-add"[^>]*aria-label="Pagina toevoegen"[^>]*>\s*<svg[^>]*aria-hidden="true">\s*<path[^>]+>\s*<path/);
  assert.doesNotMatch(picker,/compose-manage/);
  assert.doesNotMatch(picker,/compose-screen-settings|compose-close-settings/);
  assert.doesNotMatch(html(),/screen-multiselect|Naam in de bibliotheek/);
  assert.match(html(),/compose-tests[^]*compose-foot[^]*data-action="remove-element" disabled[^]*class="object-plus"[^>]*disabled/);
  ui.editor={kind:'screens',inlineKey:true,inlineScreen:true,item:structuredClone(original),screenSelection:[]};
  assert.match(html(),/data-action="screen-multiselect"\s+hidden/);
  assert.match(html(),/compose-foot[^]*screen-trash[^]*summary class="object-plus"[^]*Datum- en tijdsjablonen[^]*Weersjablonen/);
  assert.doesNotMatch(html().split('compose-inspector')[1],/screen-add-menu/);
  assert.match(html(),/data-action="duplicate-screen-object"[^>]* disabled>/);
  assert.match(html(),/data-action="back-screen-object"[^>]* disabled>/);
  ui.setScreenSelection([0]);
  assert.match(html(),/compose-foot[^]*screen-trash[^]*duplicate-screen-object[^]*back-screen-object[^>]*disabled[^]*compose-inspector/);
  ui.editor.item.elements[0].text='Pending';
  const draft=ui.editor;
  assert.match(html(),/compose-foot[^]*screen-trash[^]*summary class="object-plus"[^]*data-action="screen-overview"[^>]*aria-label="Alle objecten">[^]*<svg[^]*screen-multiselect"\s+aria-pressed="false"[^]*duplicate-screen-object[^]*back-screen-object/);
  assert.doesNotMatch(html(),/Naam in de bibliotheek/);
  assert.doesNotMatch(html(),/data-action="remove-element" disabled/);
  assert.doesNotMatch(html(),/compose-copy|Bestaande pagina kopiëren/);
  assert.match(html(),/compose-foot[^]*screen-trash[^]*Onderdeel verwijderen/);
  await ui.panelDesignAction({},'manage');
  assert.match(html(),/Paneelinstellingen/);
  assert.doesNotMatch(html(),/Naam in de bibliotheek|design-name|compose-library-name/);
  assert.doesNotMatch(html(),/screen-multiselect|Objectvelden/);
  await ui.panelDesignAction({},'back');
  assert.equal(ui.editor,draft);
  assert.equal(draft.item.elements[0].text,'Pending');
  assert.match(html(),/Objectvelden/);
  assert.equal(original.elements[0].text,'Value');
  ui.editor=null;
  await ui.panelDesignAction({},'manage');
  assert.equal(original.name,'Shared screen');
  assert.equal(pg.name,'Thuis');
  p.pages.push(...Array(62).fill(pg));
  assert.match(ui.designPagePicker(p,pg),/compose-add[^>]*disabled/);
 });
 test(edition+' keeps both empty keys selectable without a plus overlay',()=>{
  const {ui,p,pg}=fixture();
  ui.displayPreviewRgbAttribute=ui.screenHTML=ui.pageKeyColor=()=>'';
  ui.miniScreenHTML=()=>'<span class="mini-screen"></span>';
  const html=ui.panelCanvas(p,pg);
  for(const key of [4,5]){
   assert.ok(html.includes('class="preview-key compose-vacant" data-action="compose-select" data-value="'+key+'"'));
  }
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  assert.doesNotMatch(css,/\.compose-vacant[^{]*\{[^}]*content:\s*['"][＋+]/);
 });
 test(edition+' spaces standalone panel sections like grouped settings with or without Ethernet',()=>{
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  const gap=css.match(/\.compose-panel-options \.configuration-cards\{[^}]*gap:([\d.]+px)/)[1];
  const rule=css.split('}').find(block=>block.includes('.compose-panel-options .panel-settings>.screen-editor-sections'));
  assert.ok(rule?.includes('margin-top:'+gap));
  assert.ok(rule.includes('[data-ethernet-panel]:not(:empty)'));
 });

 test(edition+' sizes source buttons to their labels and wraps narrow picker rows',()=>{
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  const row=css.match(/\.device-picker-source-kinds\s*\{([^}]+)\}/)[1];
  const button=css.match(/\.device-picker-source-kinds button\s*\{([^}]+)\}/)[1];
  assert.match(row,/display:\s*flex;/);
  assert.match(row,/flex-wrap:\s*wrap;/);
  assert.match(button,/flex:\s*1 1 auto;/);
  assert.match(button,/overflow-wrap:\s*anywhere;/);
 });
 test(edition+' offers Button volgorde on free and stored fixed pages only',()=>{
  const {ui,p,pg}=fixture();
  const template={id:'starter',kind:'fixed',name:'Thuis',screen:null,modules:[...pg.modules]};
  ui.state.pageTemplates.push(template);
  assert.match(ui.pageSettingsInspector(pg),/Button volgorde/);
  pg.templateId=template.id;
  assert.match(ui.pageSettingsInspector(pg),/Button volgorde/);
  template.kind='switch';
  assert.doesNotMatch(ui.pageSettingsInspector(pg),/Button volgorde/);
  template.kind='fixed';
  p.count=0;
  assert.doesNotMatch(ui.pageSettingsInspector(pg),/Button volgorde/);
 });
 test(edition+' compiles both reordered bars of a stored fixed page without changing another instance',()=>{
  const {ui,p,pg}=fixture();
  const {validateState}=require('../lib/StudioDesignModel');
  ui.state.version=1;
  p.name='Panel';
  for(const item of p.pages)Object.assign(item,{screen:null,modules:['m',null],templateId:'starter'});
  ui.state.pageTemplates.push({id:'starter',kind:'fixed',name:'Thuis',screen:null,modules:[...pg.modules]});
  Object.assign(ui.state.modules[0],{top:'Pages',left:'Previous',right:'Next',actions:['previous','next']});
  ui.swapPageButtons(p,pg,0,3);
  const saved=JSON.parse(JSON.stringify(ui.state));
  validateState(saved);
  const [first,other]=DevicePages.applyFixed(saved,saved.panels[0]).pages;
  assert.equal(ui.moduleBy(first.modules[1])?.right,'Previous');
  assert.equal(ui.moduleBy(first.modules[0]).left,'');
  assert.equal(ui.moduleBy(other.modules[0]).left,'Previous');
  const count=ui.state.modules.length;
  ui.swapPageButtons(p,p.pages[0],3,0);
  assert.equal(ui.state.modules.length,count);
  assert.equal(ui.moduleBy(DevicePages.applyFixed(ui.state,p).pages[0].modules[0]).left,'Previous');
 });
 test(edition+' swaps fixed keys across sparse bars without changing a shared original',()=>{
  const {ui,p,pg}=fixture();
  const {validateState}=require('../lib/StudioDesignModel');
  ui.state.version=1;
  p.name='Panel';
  for(const item of p.pages)Object.assign(item,{screen:null,modules:['m',null]});
  Object.assign(ui.state.modules[0],{top:'Pages',left:'Previous',right:'Next',actions:['previous','next'],doubleActions:['next','none']});
  ui.swapPageButtons(p,pg,0,3);
  const [left,right]=p.pages[0].modules.map(ui.moduleBy);
  assert.equal(left.right,'Next');
  assert.equal(left.left,'');
  assert.equal(right.right,'Previous');
  assert.equal(right.doubleActions[1],'next');
  assert.equal(ui.moduleBy(p.pages[1].modules[0]).left,'Previous');
  validateState(JSON.parse(JSON.stringify(ui.state)));
  ui.swapPageButtons(p,p.pages[0],3,2);
  assert.equal(ui.moduleBy(p.pages[0].modules[1]).left,'Previous');
  validateState(JSON.parse(JSON.stringify(ui.state)));
 });
 test(edition+' carries a shortcut across sheets and protects the paging key',()=>{
  const {ui,p,pg}=fixture();
  pg.modules=[null,null];
  pg.navigation={3:{page:'b',gesture:'click'}};
  ui.changeButtonSheets(p,pg,'enable');
  ui.swapPageButtons(p,p.pages[0],0,6);
  assert.ok(p.pages[0].navigation[3]);
  ui.swapPageButtons(p,p.pages[0],0,7);
  assert.equal(p.pages[0].navigation,undefined);
  assert.equal(p.pages[2].navigation[8].page,'b');
 });
 for(const fixed of [false,true])test(edition+(fixed?' fixed':' free')+' saves sheets with shared legacy labels and restores the original key',()=>{
  const {ui,p,pg}=fixture();
  const {validateState}=require('../lib/StudioDesignModel');
  Object.assign(ui.state,{version:1});
  p.name='Panel';
  for(const item of p.pages)Object.assign(item,{screen:null,modules:[null,'m']});
  Object.assign(ui.state.modules[0],{top:'Pages',left:'Previous',right:'Next',actions:['previous','next']});
  if(fixed){
   pg.templateId='starter';
   ui.state.pageTemplates.push({id:'starter',kind:'fixed',name:'Thuis',screen:null,modules:[...pg.modules]});
  }
  const snapshot=()=>JSON.parse(JSON.stringify(ui.state));
  validateState(snapshot());
  ui.changeButtonSheets(p,pg,'enable');
  const saved=snapshot();
  validateState(saved);
  assert.equal(saved.panels[0].pages[2].buttonSheetOf,pg.id);
  const parent=saved.panels[0].pages[0];
  assert.equal(parent.templateId,pg.templateId);
  assert.equal(DevicePages.applyFixed(saved,saved.panels[0]).pages[0].modules[1],parent.modules[1]);
  assert.equal(DevicePages.shortcutFace(saved,saved.panels[0],parent,7).page,saved.panels[0].pages[2].id);
  assert.equal(saved.modules[0].left,'Previous');
  assert.equal(saved.panels[0].pages[1].modules[1],'m');
  ui.changeButtonSheets(p,p.pages[0],'disable');
  validateState(snapshot());
  assert.equal(p.pages.length,2);
  assert.equal(ui.moduleBy(p.pages[0].modules[1]).left,'Previous');
 });
 /** Navigate only via the single-press test on the selected More key. */
 async function testNextSheet(ui,p){
  await ui.panelDesignAction({},'select',String(2*p.count));
  await ui.panelDesignAction({isConnected:true},'test-key','click');
 }
 test(edition+' shares the More status light across sheets and keeps the edited section open',async()=>{
  const {ui,p,pg}=fixture();
  ui.pageId=pg.id;
  ui.page=()=>p.pages.find(page=>page.id===ui.pageId);
  ui.selectPage=id=>{ui.pageId=id;};
  await ui.panelDesignAction({},'screen-settings');
  ui.changeButtonSheets(p,pg,'enable');
  const root=ui.page(),child=p.pages.at(-1),key=DevicePages.navigationKeys(p).at(-2);
  const fields=()=>ui.panelInspector(p,ui.page(),true);
  assert.match(fields(),/<summary>Weergave<[^]*<summary>Statuslampje<[^]*Kleur in rust/);
  await testNextSheet(ui,p);
  const change=(sheetLight,value)=>ui.panelDesignChange({value,checked:value,dataset:{sheetLight},hasAttribute:k=>k==='data-sheet-light'});
  change('offColorId','soft-green');
  change('pulse',true);
  assert.match(fields(),/data-screen-section="lighting" open[^]*data-sheet-light="pulseColorId"[^]*data-sheet-light="pulseScreen"/);
  change('pulseColorId','soft-red');
  change('pulseScreen',true);
  change('offColorId','missing');
  for(const sheet of [root,child]){
   const light=DevicePages.shortcutOptions(ui.state,p,sheet,key).lighting;
   assert.deepEqual({...light},{off:'soft-green',pulse:true,pulseColor:'soft-red',pulseScreen:true});
  }
  assert.equal(child.buttonSheetAppearance,undefined);
  const invalid=structuredClone(ui.state);
  invalid.panels[0].pages[0].buttonSheetAppearance.pulse='true';
  assert.equal(DevicePages.check(invalid),'Ongeldig knopblad.');
  change('pulse',false);
  assert.doesNotMatch(fields(),/data-sheet-light="pulseScreen"/);
  change('offColorId','');
  assert.equal(DevicePages.shortcutOptions(ui.state,p,child,key).lighting,undefined);
 });
 test(edition+' edits the shared sheet icon and palette colours only on the parent',async()=>{
  const {ui,p,pg}=fixture();
  ui.pageId=pg.id;
  ui.page=()=>p.pages.find(page=>page.id===ui.pageId);
  ui.selectPage=id=>{ui.pageId=id;};
  await ui.panelDesignAction({},'screen-settings');
  const fields=()=>ui.panelInspector(p,ui.page(),true);
  assert.match(fields(),/Meer knoppen op deze pagina/);
  assert.doesNotMatch(fields(),/data-sheet-color/);
  ui.changeButtonSheets(p,pg,'enable');
  const root=ui.page(),child=p.pages.at(-1),key=DevicePages.navigationKeys(p).at(-2);
  assert.match(fields(),/Label[^]*data-sheet-label value="" placeholder="1 \/ 2"/);
  assert.match(fields(),/<summary>Weergave<[^]*compose-sheet-icon[^]*Icoonkleur[^]*Tekstkleur/);
  const face=page=>DevicePages.shortcutOptions(ui.state,p,page,key);
  assert.equal(face(child).icon,'next');
  await ui.panelDesignAction({},'select',String(p.count*2));
  assert.equal(ui.page(),root);
  const moreHeading=/<summary>Knoppenbalk 2 · Linkerknop<\/summary>/;
  assert.match(fields(),moreHeading);
  assert.match(fields(),/data-screen-section="4" open[^]*data-screen-section="appearance" open/);
  await ui.panelDesignAction({isConnected:true},'test-key','click');
  assert.equal(ui.page(),child);
  assert.match(fields(),moreHeading);
  assert.match(fields(),/data-sheet-label value="" placeholder="2 \/ 2"/);
  ui.openIconPicker=(target,select)=>{assert.equal(target,'sheet-icon');select('sun');};
  await ui.panelDesignAction({},'sheet-icon');
  const color=(key,value)=>ui.panelDesignChange({value,dataset:{sheetColor:key},hasAttribute:k=>k==='data-sheet-color'});
  color('colorId','soft-green');
  color('labelColorId','soft-red');
  for(const item of [root,child]){
   assert.equal(face(item).icon,'sun');
   assert.equal(face(item).color,'#7F9E87');
   assert.equal(face(item).labelColor,'#B87570');
  }
  assert.equal(child.buttonSheetAppearance,undefined);
  assert.equal(p.pages[1].buttonSheetAppearance,undefined);
  assert.match(fields(),/data-screen-section="appearance" open/);
  const invalid=JSON.parse(JSON.stringify(ui.state));
  invalid.panels[0].pages[0].buttonSheetAppearance.icon='missing-icon';
  assert.equal(DevicePages.check(invalid),'Ongeldig knopblad.');
  await ui.panelDesignAction({},'sheet-reset');
  color('colorId','');
  color('labelColorId','');
  assert.equal(root.buttonSheetAppearance,undefined);
  assert.equal(face(child).icon,'next');
 });
 test(edition+' previews one optional caption on every sheet and restores the counter when cleared',()=>{
  const {ui,p,pg}=fixture();
  ui.pageId=pg.id;
  ui.page=()=>p.pages.find(page=>page.id===ui.pageId);
  ui.selectPage=id=>{ui.pageId=id;};
  ui.changeButtonSheets(p,pg,'enable');
  const root=ui.page(),child=p.pages.at(-1),key=DevicePages.navigationKeys(p).at(-2);
  const label=page=>DevicePages.shortcutFace(ui.state,p,page,key).label;
  const preview={};
  ui.$=selector=>selector.endsWith('.mini-top')?preview:null;
  const input={value:' Méér ',placeholder:'1 / 2',defaultValue:'',dataset:{},hasAttribute:k=>k==='data-sheet-label'};
  ui.previewSheetLabel(input);
  assert.equal(preview.textContent,'Méér');
  assert.equal(label(root),'1 / 2');
  ui.panelDesignChange(input);
  assert.equal(label(root),'Méér');
  assert.equal(label(child),'Méér');
  assert.equal(child.buttonSheetAppearance,undefined);
  assert.equal(DevicePages.shortcutFace(ui.state,p,p.pages[1],key),undefined);
  input.value='é'.repeat(12);
  ui.panelDesignChange(input);
  assert.equal(label(child),input.value);
  const invalid=JSON.parse(JSON.stringify(ui.state));
  const warnings=[];
  ui.toast=message=>warnings.push(message);
  invalid.panels[0].pages[0].buttonSheetAppearance.label='Meer😀';
  assert.notEqual(DevicePages.check(invalid),'Ongeldig knopblad.');
  for(const value of ['é'.repeat(13),'😀'.repeat(7),'a\nb']){
   invalid.panels[0].pages[0].buttonSheetAppearance.label=value;
   assert.equal(DevicePages.check(invalid),'Ongeldig knopblad.');
   input.value=value;
   ui.previewSheetLabel(input);
   assert.equal(input.value,'é'.repeat(12));
  }
  assert.equal(warnings.length,3);
  input.value=' ';
  ui.panelDesignChange(input);
  assert.equal(root.buttonSheetAppearance,undefined);
  assert.equal(preview.textContent,'1 / 2');
  assert.equal(label(child),'2 / 2');
 });
 test(edition+' keeps More selected for single presses until another key is selected',async()=>{
  const {ui,p,pg}=fixture();
  ui.pageId=pg.id;
  ui.page=()=>p.pages.find(page=>page.id===ui.pageId);
  ui.selectPage=id=>{ui.pageId=id;};
  ui.changeButtonSheets(p,pg,'enable');
  ui.changeButtonSheets(p,ui.page(),'add');
  const sheets=DevicePages.buttonSheets(p,ui.page());
  const bar=()=>ui.panelTestBar(p,ui.page());
  const press=gesture=>ui.panelDesignAction({isConnected:true},'test-key',gesture);
  const snapshot=JSON.stringify(ui.state);
  assert.equal((bar().match(/disabled/g)||[]).length,4);
  await ui.panelDesignAction({},'select',String(p.count*2));
  assert.equal(ui.page(),sheets[2]);
  await ui.panelDesignAction({},'collapse-key');
  assert.equal((bar().match(/disabled/g)||[]).length,4);
  await ui.panelDesignAction({},'select',String(p.count*2));
  await press('click');
  for(const sheet of sheets){
   await ui.panelDesignAction({},'select',String(p.count*2));
   assert.equal(ui.page(),sheet);
   assert.match(bar(),/data-value="click" aria-label="Knoptesten · 1× indrukken · Volgend knopblad" >/);
   assert.equal((bar().match(/disabled/g)||[]).length,3);
   for(const gesture of ['double','triple','longpress'])await press(gesture);
   assert.equal(ui.page(),sheet);
   await press('click');
  }
  assert.equal(ui.page(),sheets[0]);
  assert.equal(JSON.stringify(ui.state),snapshot);
  ui.inspectDesignKey(2);
  assert.doesNotMatch(bar(),/Volgend knopblad/);
  assert.equal((bar().match(/disabled/g)||[]).length,4);
 });
 test(edition+' confirms only the active extra sheet and keeps the main page and other sheets',async()=>{
  const {ui,p,pg}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function studioTrashIcon('),studio.indexOf('function screenLayerControls(')),ui);
  ui.pageId=pg.id;
  ui.page=()=>p.pages.find(page=>page.id===ui.pageId);
  ui.selectPage=id=>{ui.pageId=id;};
  ui.studioT=(key,args)=>key.replace(/⟦(\d+)⟧/g,(_,n)=>args[n]);
  let dialog;
  ui.modal=(...args)=>{dialog=args;};
  ui.closeModal=()=>{dialog=null;};
  p.startPageId='b';
  pg.screen='s';
  ui.changeButtonSheets(p,pg,'enable');
  ui.changeButtonSheets(p,ui.page(),'add');
  const sheets=DevicePages.buttonSheets(p,ui.page());
  const controls=()=>ui.buttonSheetControls(p,ui.page());
  assert.match(controls(),/compose-remove-sheet[^>]*aria-label="Knopblad verwijderen"/);
  const before=JSON.stringify(ui.state);
  await ui.panelDesignAction({},'remove-sheet');
  assert.match(dialog[1],/knopblad 3 van ‘Thuis’/);
  assert.match(dialog[3],/data-action="close" autofocus/);
  ui.closeModal();
  assert.equal(JSON.stringify(ui.state),before);
  await testNextSheet(ui,p);
  assert.doesNotMatch(controls(),/compose-remove-sheet/);
  ui.confirmRemovePanelPage(sheets[2].id);
  assert.equal(JSON.stringify(ui.state),before);
  await testNextSheet(ui,p);
  ui.page().modules[0]='m';
  ui.editor={inlineKey:true,placement:{page:ui.page().id}};
  await ui.panelDesignAction({},'remove-sheet');
  assert.match(dialog[1],/knopblad 2 van ‘Thuis’/);
  assert.ok(ui.editor);
  ui.confirmRemovePanelPage(sheets[1].id);
  assert.equal(ui.editor,null);
  assert.equal(ui.page().id,pg.id);
  assert.equal(ui.page().screen,'s');
  assert.equal(p.startPageId,'b');
  assert.match(controls(),/Knopblad 1 \/ 2/);
  await testNextSheet(ui,p);
  assert.equal(ui.page().id,sheets[2].id);
  await ui.panelDesignAction({},'remove-sheet');
  assert.match(dialog[2],/bladerknop linksonder verdwijnt/);
  ui.confirmRemovePanelPage(sheets[2].id);
  assert.equal(ui.page().id,pg.id);
  assert.equal(p.pages.length,2);
  assert.equal(controls(),'');
  assert.equal(DevicePages.shortcutFace(ui.state,p,ui.page(),7),undefined);
 });
 test(edition+' reserves lower left, preserves the existing key and cycles only the bars',async()=>{
  for(const slots of [[2],[1,3],[1,2,3],[1,2,3,4,5]]){
   const {ui,p,pg}=fixture();
   p.count=slots.length;
   p.barSlots=slots;
   pg.modules=slots.map((_,i)=>i===slots.length-1?'m':null);
   pg.screen='s';
   ui.state.screens=[{id:'s',name:'S',elements:[]}];
   ui.screen=id=>ui.state.screens.find(item=>item.id===id);
   const more=slots.at(-1)*2+1;
   pg.navigation={[more]:{page:'b',gesture:'double',localButton:true}};
   Object.assign(ui.state.modules[0],{top:'Pages',left:'Light',right:'Keep',actions:['none','back'],tripleActions:['next','none']});
   ui.pageId=pg.id;
   ui.page=()=>p.pages.find(page=>page.id===ui.pageId);
   ui.selectPage=id=>{ui.pageId=id;};
   ui.catalog={};
   await ui.panelDesignAction({},'screen-settings');
   assert.match(ui.panelInspector(p,pg,true),/<summary>Meerdere subschermen<[^]*data-compose-sheets/);
   ui.panelDesignChange({checked:true,hasAttribute:k=>k==='data-compose-sheets'});
   const root=ui.page();
   const sheets=DevicePages.buttonSheets(p,root);
   assert.equal(sheets.length,2);
   assert.equal(DevicePages.navigable(ui.state,p).length,2);
   assert.equal(ui.moduleBy(root.modules.at(-1)).right,'Keep');
   assert.equal(DevicePages.shortcutFace(ui.state,p,root,more).page,sheets[1].id);
   assert.doesNotMatch(ui.designPagePicker(p,root),/Thuis · 2/);
   await testNextSheet(ui,p);
   assert.equal(ui.page(),sheets[1]);
   assert.equal(ui.panelPart(p,ui.page(),0).design.id,'s');
   const moved=ui.panelPart(p,ui.page(),slots.length===1?3:2);
   assert.equal(moved.design[moved.side?'right':'left'],'Light');
   assert.equal(moved.design.tripleActions[moved.side],'next');
   assert.equal(ui.page().navigation[moved.button].gesture,'double');
   const overview=ui.panelInspector(p,ui.page(),true);
   assert.equal(overview.match(/screen-editor-page-keys/g).length,slots.length*2+2);
   assert.ok(overview.includes(`<summary>Knoppenbalk ${slots.length} · Linkerknop</summary>`));
   await testNextSheet(ui,p);
   assert.equal(ui.page(),root);
   await ui.panelDesignAction({},'screen-settings');
   ui.panelDesignChange({checked:false,hasAttribute:k=>k==='data-compose-sheets'});
   assert.equal(p.pages.length,2);
   assert.equal(ui.moduleBy(ui.page().modules.at(-1)).left,'Light');
   assert.equal(ui.page().navigation[more].page,'b');
  }
 });
 test(edition+' keeps the free page interactive across tabs and mirrors every mounted key',async()=>{
  for(const bars of [[],[3],[1,3],[1,2,3,4,5]]){
   const {ui,p,pg}=fixture();
   p.count=bars.length;
   p.barSlots=bars;
   pg.modules=bars.map(()=>null);
   const before=structuredClone(pg);
   ui.panelMainDisplayRgb=()=>false;
   ui.displayPreviewRgbAttribute=ui.pageKeyColor=ui.miniScreenHTML=()=>'';
   ui.screenHTML=(_,color,{mapKey})=>mapKey(0,'','')+mapKey(1,'','');
   const html=()=>ui.panelInspector(p,pg,true);
   const keys=()=>[...html().matchAll(/name="screen-editor-page-keys" data-screen-section="(\d+)" (open)?>\s*<summary>([^<]+)<\/summary>/g)];
   await ui.panelDesignAction({},'screen-settings');
   const preview=ui.panelDesignPreview(p,pg,true);
   assert.doesNotMatch(preview,/inert|compose-close-settings|compose-screen-settings/);
   assert.match(preview,/data-compose-canvas[^]*compose-select[^]*compose-tests/);
   assert.match(html(),/data-page-tabs[^]*aria-pressed="true">Instellingen<[^]*>Hoofdscherm<[^]*>Knoppen</);
   await ui.panelDesignAction({},'buttons');
   ui.prepareDefaultPanelScreen(p,pg);
   assert.equal(ui.editor,null);
   assert.equal(keys().length,2+2*bars.length);
   assert.ok(keys().every(key=>!key[2]));
   for(const [,id,,label] of keys()){
    const index=Number(id);
    await ui.panelDesignAction({},'select',String(index));
    assert.deepEqual(keys().filter(key=>key[2]).map(key=>key[3]),[label]);
    assert.ok(ui.panelCanvas(p,pg).replace(/\s+/g,' ').includes('data-value="'+index+'" aria-pressed="true" aria-label="'+label+'"'));
    assert.equal(html().match(/>Acties</g)?.length,1);
    assert.equal(html().includes('>Weergave<'),index>=2);
    assert.equal(html().includes('>Statuslampje<'),index>=2);
   }
   await ui.panelDesignAction({},'collapse-key');
   assert.ok(keys().every(key=>!key[2]));
   assert.deepEqual(pg,before);
  }
 });
 test(edition+' opens one press type at a time for main and module keys without changing assignments',()=>{
  for(const slot of [0,2]){
   const {ui,p,pg}=fixture();
   ui.panelMainDisplayRgb=()=>false;
   ui.inspectDesignKey(slot);
   const before=structuredClone(pg);
   const section={isConnected:true,open:true,name:'screen-editor-panel-gesture',dataset:{}};
   let renders=0;
   ui.render=()=>renders++;
   for(const [index,gesture] of ['click','double','triple','longpress'].entries()){
    section.dataset.screenSection=gesture;
    ui.toggleSection({target:section});
    ui.toggleSection({target:section});
    assert.equal(renders,index);
    const html=ui.panelInspector(p,pg,true);
    assert.deepEqual([...html.matchAll(/name="screen-editor-panel-gesture"[^>]*>\s*<summary>([^<]+)<\/summary>/g)].map(match=>match[1]),
     ['1× indrukken','2× indrukken','3× indrukken','Lang indrukken']);
    assert.deepEqual([...html.matchAll(/name="screen-editor-panel-gesture" data-screen-section="(\w+)" open/g)].map(match=>match[1]),[gesture]);
    assert.equal(html.match(/summary class="object-plus"/g)?.length,1);
    assert.doesNotMatch(html,/compose-gestures/);
    ui.toggleSection({target:{...section,open:false}});
    assert.equal(renders,index);
   }
   assert.deepEqual(pg,before);
  }
 });
 test(edition+' keeps selected detail tabs green even under the pointer',()=>{
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  for(const group of ['#modal .module-groups','#app .compose-inspector .compose-tabs']){
   const rule=css.split('}').find(block=>block.includes(group+' button[aria-pressed='));
   assert.ok(rule?.includes('background:var(--green)')&&rule.includes('color:white'),group);
   assert.ok(!css.includes(group+' button:hover'),group);
  }
 });
 test(edition+' keeps a selectable background separate from the movable layers and the asset library',()=>{
  const {ui}=fixture(),{state}=ui;
  const studio=readFileSync(file('studio'),'utf8');
  const asset={id:'bg',name:'<Woning>',target:'main',format:'svg',data:'<svg/>'};
  state.backgroundAssets=[asset,{...asset,id:'mini',target:'button'}];
  const screen={id:'s',elements:[{type:'text',text:'Jaar'}]};
  const editor=ui.editor={kind:'screens',inlineScreen:true,item:screen,screenSelection:[0]};
  Object.assign(ui,{BackgroundAssets:require(file('background-assets')),selected:0,
   hiddenScreenElementsHTML:()=>'',elementProps:()=>'<input name="year">',redrawEditorAt(){},
   $:()=>({close(){}}),window:{},esc:value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;')});
  vm.runInContext(studio.slice(studio.indexOf('function screenSelection()'),studio.indexOf('function screenSelectionFrameHTML'))+
   studio.slice(studio.indexOf('function screenObjectInfo('),studio.indexOf('function selectInsertedScreenObjects('))+
   studio.slice(studio.indexOf('function removeScreenElement('),studio.indexOf('function screenEditorButton('))+
   studio.slice(studio.indexOf('function screenEditorFields('),studio.indexOf('function screenEditorSections(')),ui);
  vm.runInContext(readFileSync(file('background-library-ui'),'utf8'),ui);
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const fields=()=>ui.screenEditorFields(screen);
  ui.setBackground({target:'main',draft:editor},asset);
  assert.match(fields(),/Objecten op dit scherm<\/h3><small>2<\/small>[^]*Jaar[^]*data-action="screen-background"[^]*&lt;Woning&gt;/);
  assert.doesNotMatch(fields(),/Achtergrond vervangen|<details/);
  editor.backgroundSelected=true;
  assert.match(fields(),/Alle objecten[^]*Achtergrond vervangen/);
  assert.match(ui.mainScreenTrashButton(),/remove-background/);
  ui.setScreenSelection([0]);
  assert.match(fields(),/name="year"/);
  assert.doesNotMatch(fields(),/Achtergrond|screen-background/);
  ui.setScreenSelection([]);
  editor.backgroundSelected=true;
  assert.equal(ui.removeScreenElement(),true);
  assert.equal(screen.backgroundId,undefined);
  assert.equal(screen.elements[0].text,'Jaar');
  assert.equal(state.backgroundAssets[0],asset);
  screen.background='<svg/>';
  assert.match(fields(),/data-action="screen-background"/);
  ui.editor={kind:'modules',item:{backgroundIds:['mini',null]},moduleSide:0};
  ui.freeSelectedFields=()=>'object-fields';
  assert.match(ui.freeSelectionProperties([],0,[]),/data-free-background/);
  assert.equal(ui.freeSelectionProperties([{}],0,[0]),'object-fields');
  assert.equal(ui.freeSelectionProperties([],1,[]),'');
  ui.editor.inlineKey=true;
  const objects=[{type:'text',text:'Titel'},{type:'circle'}];
  assert.match(ui.freeSelectionProperties(objects,0,[]),/Objecten op dit scherm<\/h3><small>3[^]*data-free-list-object data-value="0"[^]*Titel[^]*Cirkel[^]*data-free-background/);
  assert.doesNotMatch(ui.freeSelectionProperties(objects,1,[]),/data-free-background|data-action="screen-object"/);
 });
 test(edition+' uses the same labelled icon for both selection switches and keeps the last object',()=>{
  const {ui}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenSelection()'),studio.indexOf('function screenSelectionFrameHTML'))+
   studio.slice(studio.indexOf('function screenMultiSelectButton()'),studio.indexOf('function screenObjectToolbar')),ui);
  ui.editor={kind:'screens',inlineScreen:true,inlineKey:true,screenSelection:[1]};
  ui.redrawEditorAt=()=>{};
  const action=studio.slice(studio.indexOf("case'screen-multiselect':"),studio.indexOf("case'add-rectangle':",studio.indexOf("case'screen-multiselect':")));
  const toggle=()=>vm.runInContext("(()=>{switch('screen-multiselect'){"+action+"}})()",ui);
  const icon=ui.screenMultiSelectButton();
  assert.match(icon,/aria-pressed="false" aria-label="Meerdere selecteren"[^]*<svg[^]*selection-check/);
  assert.doesNotMatch(icon,/<span|>Meerdere selecteren</);
  toggle();
  assert.match(ui.screenMultiSelectButton(),/aria-pressed="true"/);
  ui.setScreenSelection([1,0]);
  toggle();
  assert.deepEqual([...ui.screenSelection()],[0]);
  assert.equal(ui.screenMultiSelectButton(),icon);
  const handlers=[];
  ui.document.querySelector=()=>null; // No open layout picker during multi-selection.
  ui.document.addEventListener=(type,fn)=>{if(type==='click')handlers.push(fn);};
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  ui.editor={kind:'modules',inlineKey:true,item:{buttonLayouts:[{type:5,objects:[]}]}};
  const button={setAttribute(key,value){this[key]=value;}};
  const click=()=>handlers.forEach(fn=>fn({target:{closest:key=>key==='[data-free-multiple]'?button:null}}));
  const markup=ui.freeButtonAddMenu(ui.editor.item,0);
  assert.ok(markup.includes(icon.replace('data-action="screen-multiselect"','data-free-multiple')));
  click();
  assert.equal(button['aria-pressed'],true);
  ui.editor.freeMulti=[[2,0]];
  ui.selected=2;
  ui.selectFreeCanvasObject=index=>{ui.selected=index;};
  click();
  assert.equal(button['aria-pressed'],false);
  assert.equal(ui.selected,0);
  ui.editor.item.buttonLayouts[0].objects=[{type:'text'}];
  ui.editor.freeSelectByTap=true;
  ui.selectFreeField=index=>{ui.selected=index;};
  const command=(name,value)=>handlers.forEach(fn=>fn({target:{closest:key=>key===name?{dataset:{value}}:null}}));
  command('[data-free-overview]');
  assert.equal(ui.selected,-1);
  assert.equal(ui.editor.freeSelectByTap,false);
  command('[data-free-list-object]','0');
  assert.equal(ui.selected,0);
 });
 test(edition+' shows only the default button object list at the start of the footer',()=>{
  const {ui}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  ui.fixedButtonTrash=()=>'<button data-fixed-trash></button>';
  const layout={type:5,objects:[]};
  ui.editor={kind:'modules',inlineKey:true,defaultButton:true,moduleSide:0,item:{buttonLayouts:[layout]}};
  for(const objects of [[],[{type:'text',text:'Titel'}]]){
   layout.objects=objects;
   const footer=ui.panelObjectControls();
   assert.match(footer,/^<button[^>]*data-free-overview[^]*data-layout-remove[^]*object-plus/);
   assert.equal(footer.match(/class="object-overview"/g).length,1);
   assert.doesNotMatch(footer,/compose-object-list|screen-overview/);
  }
  ui.editor.item.buttonLayouts[0]={type:1};
  assert.equal(ui.panelObjectControls(),ui.fixedButtonTrash());
 });
 test(edition+' enables the object plus only for editable screens, independent of selection',()=>{
  const {ui}=fixture();
  const layout=readFileSync(file('button-layout-ui'),'utf8');
  vm.runInContext(layout,ui);
  const controls=()=>ui.panelObjectControls();
  const disabled=/button[^>]*object-plus[^>]*disabled/;
  assert.match(controls(),disabled);
  ui.editor={kind:'modules',inlineKey:true,moduleGroup:'display',moduleSide:0,
   item:{buttonLayouts:[{type:1},{type:5,objects:[]}]}};
  assert.match(controls(),disabled);
  ui.editor.moduleSide=1;
  assert.match(controls(),/data-layout-remove="-1" disabled[^]*summary class="object-plus"[^]*data-layout-add="text"[^]*MQTT-afbeelding[^]*data-free-overview[^>]*aria-label="Alle objecten"[^]*data-free-multiple[^]*data-duplicate-free-objects[^]*data-back-free-objects/);
  assert.doesNotMatch(controls(),/Weersjablonen/);
  ui.editor.item.buttonLayouts[1].objects.push({type:'text'});
  ui.editor.freeFields=[-1,0];
  assert.match(controls(),/data-layout-remove="0"[^]*summary class="object-plus"[^]*data-free-multiple/);
  ui.editor.freeFields[1]=-1;
  assert.match(controls(),/summary class="object-plus"/);
  for(const group of ['lighting','actions']){
   ui.editor.moduleGroup=group;
   assert.match(controls(),disabled);
  }
 });
 test(edition+' renders screen properties in the same tabs as the key inspector',()=>{
  const {ui}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenPropertyTabs('),studio.indexOf('function syncPositionFields(')),ui);
  ui.screenObjectInfo=()=>({name:'Title'});
  ui.screenObjectsBack=()=>'Back';
  ui.screenEditorSections=key=>key;
  ui.editor={inlineScreen:true,objectGroup:'style'};
  const groups=[['content','Eigenschappen',[]],['style','Opmaak',[]],['position','Positie',[]]];
  const tabs=()=>ui.screenPropertyTabs({},groups);
  assert.match(tabs(),/^<div class="compose-tabs"[^]*Eigenschappen[^]*aria-pressed="true"[^]*Opmaak[^]*Positie[^]*Title/);
  ui.editor.inlineScreen=false;
  assert.match(tabs(),/^<div class="module-groups"/);
 });
 test(edition+' loads panel options only when the panel gear is open',async()=>{
  const {ui,p,pg}=fixture();
  let settings=0;
  ui.panelCanvas=()=>'<div>preview</div>';
  ui.panelSettingsView=()=>{settings++;return '<section>Paneelinstellingen</section>';};
  const view=(remote=false)=>ui.panelDesignView(p,pg,remote,'');
  const absent=/Navigatiekaart|Indeling vervangen|<section>Paneelinstellingen|compose-nav/;
  assert.doesNotMatch(view(),absent);
  assert.doesNotMatch(view(),/compose-live/);
  assert.match(view(),/compose-tests[^]*data-action="compose-test-key"/);
  assert.doesNotMatch(view(),absent);
  assert.equal(settings,0);
  ui.state.pageTemplates.push({id:'home',name:'Home',kind:'fixed',modules:['m',null]});
  pg.templateId='home';
  ui.inspectDesignKey(3);
  await ui.panelDesignAction({},'manage');
  const html=view();
  assert.match(html,/aria-expanded="true"/);
  assert.match(html,/preview[^]*Paneelinstellingen/);
  assert.doesNotMatch(html,/data-panel-section="page"|Naam wijzigen|Als startpagina instellen|Indeling vervangen|Pagina verwijderen|data-action="remove-page"/);
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenEditorSections('),studio.indexOf('function revealEditorSection(')),ui);
  ui.panelPinSettings=()=>'<form data-panel-pin-form></form>';
  assert.match(view(true),/data-compose-start-page[^]*data-panel-pin-form/);
  assert.doesNotMatch(html,/Paneelopbouw|data-compose-bars|Voorbeeld openen|Paneelhardware|data-compose-sample|Navigatiekaart|Eerder|Later|Sjabloon bewerken|Knop kopiëren|Rechterknop|compose-nav/);
  assert.doesNotMatch(view(true),absent);
  assert.equal(settings,1);
  await ui.panelDesignAction({},'sample');
  await ui.panelDesignAction({},'back');
  assert.match(view(),/Paneelinstellingen/);
  await ui.panelDesignAction({},'manage');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
  assert.equal(ui.page(),pg);
 });
 test(edition+' switching modes preserves the draft and stale bar selections cannot change physical panels',()=>{
  const {ui,p}=fixture();
  const original=structuredClone(p);
  for(const mode of ['edit','add','manage'])ui.showPanelDesign(mode);
  ui.panelDesignChange({value:'5',hasAttribute:name=>name==='data-compose-bars'});
  assert.deepEqual(p,original);
 });
 test(edition+' parks and restores hidden bar designs on a demo panel',()=>{
  const {ui,p}=fixture();
  p.demo=true;
  const bars=value=>ui.panelDesignChange({value,hasAttribute:name=>name==='data-compose-bars'});
  bars('3');
  p.pages[0].modules[2]='m';
  bars('1');
  assert.equal(p.count,1);
  assert.equal(p.pages[0].parkedModules[3],'m');
  bars('3');
  assert.equal(p.pages[0].modules[2],'m');
 });
 test(edition+' checks the selected page and component before attaching a draft',()=>{
  const {ui,p,pg}=fixture();
  const placement={panel:p.id,page:pg.id,slot:0,previous:'m'};
  const newPage=ui.withPanelPart(pg,0,'copy');
  assert.equal(pg.modules[0],'m');
  assert.equal(newPage.modules[0],'copy');
  assert.equal(ui.placementCurrent(placement),true);
  assert.equal(ui.placementCurrent({...placement,page:'b'}),false);
  assert.equal(ui.placementCurrent({...placement,slot:2}),false);
  ui.attachPanelPart(placement,'copy');
  assert.equal(ui.placementCurrent(placement),false);
  assert.equal(p.dirty,true);
 });
 test(edition+' edits destinations without mounting a page diagram or handling its events',()=>{
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  assert.doesNotMatch(source+css+readFileSync(file('studio'),'utf8')+readFileSync(file('device-pages-ui'),'utf8'),
   /page-map-|data-map-wire|data-page-map|mountPageMap|pageMapView|mapPort|compose-map/);
  assert.match(readFileSync(resolve(__dirname,edition,'index.html'),'utf8'),/panel-design-ui\.js/);
 });
 test(edition+' edits a single link from the selected key and leaves the other side alone',async()=>{
  const {ui,pg}=fixture();
  ui.showPanelDesign('edit',5);
  const input=(key,value)=>ui.panelDesignChange({value,hasAttribute:name=>name==='data-compose-'+key});
  input('link','b');
  assert.equal(pg.navigation[8].page,'b');
  assert.equal(pg.navigation[7],undefined);
  input('gesture','double');
  assert.equal(pg.navigation[8].gesture,'double');
  await ui.panelDesignAction({},'unlink');
  assert.equal(pg.navigation,undefined);
 });
 test(edition+' picks the first eligible start page and changes it without switching the editor',()=>{
  const {ui,p,pg}=fixture();
  const config=readFileSync(file('configuration'),'utf8');
  vm.runInContext(config.slice(config.indexOf('function panelHomeReturnView('),config.indexOf('function applyPanelHomeReturn(')),ui);
  ui.configurationCard=(_icon,_name,_note,body)=>body;
  ui.state.pageTemplates.push({id:'swap',kind:'switch'});
  p.pages.unshift({...pg,id:'disabled',enabled:false,name:'Disabled'},{...pg,id:'part',name:'Partial',templateId:'swap'});
  p.homeReturnSeconds=90;
  ui.designRevision=2;
  ui.mark=()=>ui.designRevision++;
  ui.showPanelDesign('manage');
  const html=()=>ui.panelHomeReturnView(p);
  assert.match(html(),/data-compose-start-page[^]*value="a" selected>Thuis[^]*value="b" [^]*data-home-return-seconds[^>]*value="90"/);
  assert.doesNotMatch(html(),/Disabled|Partial/);
  const change=value=>ui.panelDesignChange({value,hasAttribute:key=>key==='data-compose-start-page'});
  change('a');
  change('part');
  change('disabled');
  change('missing');
  assert.equal(ui.designRevision,2);
  p.pages.splice(0,2);
  ui.state.pageTemplates=[];
  change('b');
  assert.equal(ui.designRevision,3);
  assert.equal(p.startPageId,'b');
  assert.equal(ui.page(),pg);
  assert.equal(p.homeReturnSeconds,90);
  assert.match(html(),/value="b" selected>Zolder/);
 });
 test(edition+' retains start and links without showing undo after a page reorder',()=>{
  const {ui,p,pg}=fixture();
  ui.designRevision=4;
  ui.mark=()=>ui.designRevision++;
  ui.resetPreviewHistory=()=>{};
  pg.navigation={3:{page:'b',gesture:'double'}};
  ui.moveDesignPage(p,pg,1);
  assert.equal(p.startPageId,'a');
  assert.equal(p.pages[1],pg);
  assert.equal(pg.navigation[3].page,'b');
  assert.equal(ui.designRevision,5);
  ui.panelCanvas=()=>'<div>preview</div>';
  ui.showPanelDesign('edit');
  for(const current of p.pages){
   assert.doesNotMatch(ui.panelDesignView(p,current,false),/compose-undo|compose-nav|Ongedaan maken/);
  }
 });
 test(edition+' resolves the actual destination for each gesture without touching other assignments',()=>{
  const {ui,p,pg}=fixture();
  ui.state.pageTemplates.push({id:'pin',name:'Nacht',kind:'pin'});
  ui.pinTemplatePreview=()=>'<b>pin-preview</b>';
  for(const gesture of DevicePages.navigationGestures){
   pg.navigation={8:{page:'b',gesture,pin:{templateId:'pin'}}};
   ui.inspectDesignKey(5);
   const html=ui.panelInspector(p,pg,true);
   assert.match(html,/Open pagina · Zolder/);
   assert.match(html,/Bestemming wijzigen[\s\S]*Pincode vragen[\s\S]*Nacht[\s\S]*pin-preview/);
   assert.doesNotMatch(html,/Koppeling verwijderen|compose-remove-link/);
   assert.match(ui.panelObjectControls(),/screen-trash[^>]+compose-remove-link[^>]+title="Koppeling verwijderen"/);
   assert.doesNotMatch(html,/Knop kopiëren|Nieuw sjabloon|Sjabloon bewerken|Koppeling bewerken|data-compose-link/);
   ui.inspectDesignKey(4);
   assert.doesNotMatch(ui.panelInspector(p,pg,true),/Open pagina · Zolder/);
   const next=ui.linkedPageDraft(p,pg,{id:'c'},8);
   assert.equal(next[0].navigation[8].page,'c');
   assert.equal(next[0].navigation[8].gesture,gesture);
   assert.equal(next[0].navigation[8].pin.templateId,'pin');
   assert.equal(pg.navigation[8].page,'b');
  }
 });
 test(edition+' opens the plus menu without a cancel bar or draft changes',async()=>{
  const {ui,p,pg}=fixture();
  const before=structuredClone(ui.state);
  ui.esc=value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;');
  await ui.panelDesignAction({},'add');
  const html=ui.panelInspector(p,pg,true);
  assert.match(html,/Pagina toevoegen[^]*Lege pagina[^]*compose-copy[^]*Bestaande pagina kopiëren[^]*Kant-en-klare module toevoegen<[^]*Verlichting[^]*Verwarming[^]*Weer/);
  assert.doesNotMatch(html,/Sjabloon gebruiken|Pagina kopiëren|Nieuw sjabloon|Zelf samenstellen|PIN-scherm/);
  assert.doesNotMatch(html,/Annuleren|compose-edit|primary|Module kiezen|<span>Kant-en-klare module/);
  assert.doesNotMatch(html,/<select|data-compose-module/);
  const buttons=[...html.matchAll(/data-action="compose-module" data-value="([^"]+)"[^>]*>\s*<span aria-hidden="true"><img data-icon="([^"]+)"><\/span>([^<]+)<\/button>/g)];
  const kinds=vm.runInContext('modulePageKinds',ui);
  assert.deepEqual(buttons.map(match=>match[1]),Array.from(kinds));
  for(const [,kind,icon,title] of buttons){
   assert.equal(icon,ui.defaultButtonDraft(pg,{kind,name:title}).icons[0]);
   assert.ok(require(file('icon-library')).get(icon));
  }
  ui.inspectDesignKey(0);
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
  assert.deepEqual(ui.state,before);
 });
 test(edition+' starts every built-in page in its inline source tab without requiring a library',async()=>{
  for(const [kind,label] of Object.entries({lamp:'Lampen',heat:'Kamers',media:'Spelers',cover:'Raambekleding',weather:'Weerbron',energy:'Bronnen',waste:'Afvalapp',incidents:'Storingen',charger:'Laadpaal'})){
   const {ui,p,pg}=fixture();
   ui.newStudioUuid=require('node:crypto').randomUUID;
   ui.ensureEditorCatalogue=async()=>true;
   await ui.panelDesignAction({},'add');
   await ui.panelDesignAction({dataset:{value:kind},isConnected:true},'module',kind);
   const draft=vm.runInContext('panelDesign.draft',ui);
   if(kind==='charger'){
    const html=ui.panelInspector(p,pg,true);
    assert.match(html,/aria-pressed="true">Instellingen<[^]*data-screen-section="source" open>[^]*<summary>Laadpaal<[^]*data-compose-devices/);
    assert.doesNotMatch(html,/data-value="source"|data-compose-options/);
   }
   const preview=ui.panelDesignPreview(p,pg,true);
   assert.match(preview,/data-compose-page[^]*compose-add/);
   assert.doesNotMatch(preview,/compose-screen-settings|compose-close-settings/,kind);
   assert.equal(draft.template.kind,kind);
   assert.equal(draft.page.templateId,draft.template.id);
   if(kind==='incidents'){
    assert.match(ui.panelInspector(p,pg,true),/<summary>Algemeen<[^]*data-compose-title/);
    const initialTitle=pg.name,templateName=draft.template.name;
    ui.panelDesignChange({value:'  Alarmen  ',hasAttribute:key=>key==='data-compose-title'});
    assert.equal(draft.page.name,'Alarmen');
    assert.equal(pg.name,initialTitle);
    assert.equal(draft.template.name,templateName);
   }
   assert.ok(ui.panelInspector(p,pg,true).includes('data-compose-devices="'+label+'"'));
   assert.equal(ui.state.pageTemplates.length,0);
   assert.equal(p.pages.length,2);
   await ui.panelDesignAction({},'back');
   assert.match(ui.panelInspector(p,pg,true),/data-action="compose-module"/);
  }
 });
 test(edition+' links a new module from the icon list to the selected empty physical key',async()=>{
  for(const index of [0,1,2,3,4,5]){
   const {ui,p,pg}=fixture();
   vm.runInContext(readFileSync(file('page-copy-ui'),'utf8'),ui);
   ui.catalog={devices:[]};
   ui.designRevision=2;
   ui.mark=()=>ui.designRevision++;
   ui.resetPreviewHistory=()=>{};
   ui.inspectDesignKey(index);
   const gesture=DevicePages.navigationGestures[index%4];
   ui.mainButtonRgbAvailable=()=>true;
   await ui.panelDesignAction({},'gesture',gesture);
   const html=ui.panelInspector(p,pg,true);
   const menu=ui.panelObjectControls().slice(ui.panelObjectControls().indexOf('<details'));
   assert.ok(html.includes(menu));
   assert.doesNotMatch(html,/compose-action-list/);
   assert.match(ui.panelObjectControls(),/summary class="object-plus"[\s\S]*compose-link-module[\s\S]*compose-choose-action/);
   await ui.panelDesignAction({},'link-module');
   assert.doesNotMatch(ui.panelPageChoices(p),/compose-blank|compose-copy|<select/);
   assert.match(ui.panelPageChoices(p),/data-action="compose-module" data-value="energy"/);
   ui.startModulePage({dataset:{value:'energy'},isConnected:true},p,pg);
   const draft=vm.runInContext('panelDesign.draft',ui);
   const place=()=>ui.placeTemplatePage(p,{...draft.template,gridSource:'meter|measure_power'},{existing:draft.page});
   const button=[1,2,3,4,7,8][index];
   pg.navigation={[button]:{page:'b',gesture:'click'}};
   assert.throws(place,/vrije knop/);
   delete pg.navigation;
   assert.throws(()=>ui.placeTemplatePage(p,draft.template,{existing:draft.page}),/netvermogensbron/);
   assert.equal(p.pages.length,2);
   assert.equal(ui.state.pageTemplates.length,0);
   assert.equal(ui.state.modules.length,1);
   assert.equal(pg.modules[1],null);
   place();
   const route=p.pages[0].navigation[button];
   assert.equal(route.page,p.pages[2].id);
   assert.equal(route.gesture,gesture);
   assert.equal(Object.keys(p.pages[0].navigation).length,1);
   if(index>=2){
    assert.equal(route.localButton,true);
    const item=ui.moduleBy(p.pages[0].modules[(index-2)>>1]);
    assert.equal(item.topLabels[index%2],draft.page.name);
    assert.equal(item.icons[index%2],DevicePages.shortcutIcons.energy);
    assert.equal(item.topLabels[1-index%2],'');
   }else assert.equal(route.templateButton,undefined);
   assert.equal(ui.designRevision,3);
   assert.equal(ui.state.pageTemplates.length,1);
  }
 });
 test(edition+' cancels module creation back to the empty key and guards the page limit',async()=>{
  const {ui,p,pg}=fixture();
  ui.inspectDesignKey(5);
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  assert.match(css,/button\[data-action="compose-link-module"\]:enabled\{[^}]*color:#000;/);
  assert.match(ui.panelObjectControls(),/data-action="compose-link-module"[^>]*>Kant-en-klare module toevoegen/);
  await ui.panelDesignAction({},'link-module');
  ui.startModulePage({dataset:{value:'weather'},isConnected:true},p,pg);
  await ui.panelDesignAction({},'back');
  assert.equal(vm.runInContext('panelDesign.slot',ui),5);
  assert.equal(p.pages.length,2);
  assert.equal(pg.navigation,undefined);
  while(p.pages.length<64)p.pages.push({...pg,id:String(p.pages.length)});
  assert.match(ui.panelObjectControls(),/data-action="compose-link-module"[^>]+disabled/);
  await ui.panelDesignAction({},'link-module');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
  pg.navigation={8:{page:'b',gesture:'click'}};
  assert.doesNotMatch(ui.panelObjectControls(),/compose-link-module/);
 });
 test(edition+' groups energy inputs in five green source sections without hiding the page preview',()=>{
  const {ui}=fixture();
  Object.assign(ui,{studioLanguage:'nl',showStudioSourceIcons:()=>false,studioSourceController:()=>undefined,
   controllerConnections:{},catalog:{devices:[]}});
  const html=ui.energyTemplateEditor({kind:'energy'});
  const groups=[...html.matchAll(/<details name="screen-editor-energy-source" data-screen-section="(.*?)" (open)?>\s*<summary>(.*?)<\/summary>([^]*?)<\/details>/g)];
  assert.deepEqual(groups.map(([,id,open,label])=>[id,!!open,label]),[
   ['grid',true,'Netvermogensbron'],['solar',false,'Zonnepanelen'],['battery',false,'Accu’s'],
   ['charger',false,'Laadpaalvermogen'],['prices',false,'Stroomprijzen']]);
  ['grid-source','data-energy-solar-add','battery-mode','energy-charger-power','energyTaxCtPerKwh'].forEach(
   (field,index)=>assert.ok(groups[index][4].includes(field),field));
  assert.ok(html.indexOf('data-template-energy-preview')>html.lastIndexOf('</details>'));
 });
 test(edition+' asks for current solar power separately from daily production on every installation',()=>{
  const {ui}=fixture();
  const rows={children:[],append(node){this.children.push(node);},addEventListener(){}};
  Object.assign(ui,{studioLanguage:'nl',catalog:{devices:[]},showStudioSourceIcons:()=>false,studioTrashIcon:()=>''});
  ui.document.createElement=()=>({dataset:{},querySelectorAll:()=>[]});
  ui.bindSolarTemplate({querySelector:()=>rows},{solar:[{},{}]},()=>{});
  assert.equal(rows.children.length,2);
  for(const row of rows.children){
   assert.match(row.innerHTML,/data-solar-power><option value="">Kies het actuele vermogen van je zonnepanelen<\/option>/);
   assert.match(row.innerHTML,/data-solar-today><option value="">Geen<\/option>/);
  }
 });
 test(edition+' defaults only an unconfigured energy grid to the available controller suggestion',async()=>{
  const {ui,p,pg}=fixture();
  Object.assign(ui,{studioLanguage:'nl',showStudioSourceIcons:()=>false,studioSourceController:()=>undefined,
   controllerConnections:{},catalog:{devices:[]}});
  await ui.panelDesignAction({},'add');
  ui.startModulePage({dataset:{value:'energy'},isConnected:true},p,pg);
  const draft=vm.runInContext('panelDesign.draft.template',ui);
  const grid=item=>ui.energyTemplateEditor(item).match(/<select name="grid-source">([^]*?)<\/select>/)[1];
  for(const suggestion of [{gridSource:DevicePages.gridPowerSource},
   {gridSource:'ha-entity:meter|measure_power.grid',reverseGrid:true},
   {gridSource:'ha-entity:meter|measure_power.in',exportSource:'ha-entity:meter|measure_power.out'}]){
   ui.catalog={devices:[],homey:suggestion.gridSource===DevicePages.gridPowerSource,
    nativeHomeAssistant:suggestion.gridSource!==DevicePages.gridPowerSource,gridPower:suggestion};
   assert.match(grid(draft),/value="automatic" selected>Automatisch via Energie/);
   assert.doesNotMatch(ui.energyTemplateEditor(draft),/name="battery-mode"[^]*?value="auto" selected/);
   const saved={...draft,gridSource:'meter|power',reverseGrid:true};
   assert.match(grid(saved),/value="meter[|]power" selected/);
   assert.doesNotMatch(grid(saved),/value="automatic" selected/);
   ui.catalog.gridPower=null;
   assert.match(grid(draft),/^<option value="">Kies je actuele stroomafname en teruglevering<\/option>/);
   assert.doesNotMatch(grid(draft),/value="automatic"| selected/);
   assert.match(grid({...draft,...suggestion,automaticGrid:true}),/value="automatic" selected/);
  }
  assert.equal(draft.gridSource,undefined);
 });
 test(edition+' keeps a new charger draft open when no PowerWizard matches and supports retry and cancel',async()=>{
  for(const homey of [true,false]){
   const {ui,p,pg}=fixture();
   ui.catalog={homey,devices:[]};
   let requests=0;
   ui.editorDeviceChoices=async kind=>{
    assert.equal(kind,'charger');
    requests++;
    return requests===2?null:ui.catalog;
   };
   await ui.panelDesignAction({},'add');
   ui.startModulePage({dataset:{value:'charger'},isConnected:true},p,pg);
   const cancel={},retry={};
   const host={isConnected:true,removeAttribute(){},setAttribute(){},
    remove(){this.isConnected=false;},querySelector:key=>key==='[data-cancel-source]'?cancel:
     key==='[data-retry-source]'&&homey?retry:null};
   await ui.mountModuleSource(host);
   assert.match(host.innerHTML,/PowerWizard/);
   assert.doesNotMatch(host.innerHTML,/Kies een beschikbare|<select|type="submit"/);
   assert.equal(host.innerHTML.includes('data-retry-source'),homey);
   assert.equal(requests,Number(homey));
   if(homey){
    await retry.onclick();
    assert.equal(requests,2);
    assert.equal(retry.disabled,false);
    await retry.onclick();
    assert.equal(requests,3);
   }
   cancel.onclick();
   assert.equal(vm.runInContext('panelDesign.mode',ui),'add');
   assert.equal(p.pages.length,2);
   assert.equal(ui.state.pageTemplates.length,0);
  }
 });
 test(edition+' adds a validated module and its page together, retaining the previous page on failure',async()=>{
  const {ui,p,pg}=fixture();
  ui.newStudioUuid=require('node:crypto').randomUUID;
  ui.ensureEditorCatalogue=async()=>true;
  ui.catalog={devices:[]};
  let selected;
  ui.selectPage=id=>{selected=id;};
  await ui.panelDesignAction({},'add');
  await ui.startModulePage({dataset:{value:'energy'},isConnected:true},p,pg);
  const draft=vm.runInContext('panelDesign.draft',ui);
  assert.throws(()=>ui.placeTemplatePage(p,draft.template,{existing:draft.page}),/netvermogensbron/);
  assert.equal(ui.state.pageTemplates.length,0);
  assert.equal(p.pages.length,2);
  ui.placeTemplatePage(p,{...draft.template,gridSource:'meter|measure_power'},{existing:draft.page});
  assert.equal(p.pages.length,3);
  assert.equal(selected,p.pages[2].id);
  assert.equal(p.pages[2].templateId,ui.state.pageTemplates[0].id);
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
 });
 test(edition+' reserves library names without offering saved templates as new modules',async()=>{
  const {ui,p,pg}=fixture();
  ui.newStudioUuid=require('node:crypto').randomUUID;
  p.pages[1].name='Verlichting';
  const saved={id:'lights',kind:'lamp',name:'Verlichting (2)',overview:'status',fields:[],controls:ui.DevicePages.defaultLampControls};
  ui.state.pageTemplates.push(saved);
  await ui.panelDesignAction({},'add');
  const pick=value=>ui.startModulePage({dataset:{value},isConnected:true},p,pg);
  assert.doesNotMatch(ui.panelPageChoices(p),/saved:|Uit bibliotheek|optgroup|Verlichting \(2\)/);
  await pick('lamp');
  const draft=vm.runInContext('panelDesign.draft',ui);
  assert.equal(draft.template.name,'Verlichting (3)');
  assert.equal(draft.page.name,'Verlichting (2)');
  await ui.panelDesignAction({},'back');
  await pick('saved:lights');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'add');
  assert.equal(ui.state.pageTemplates[0],saved);
  assert.equal(ui.state.pageTemplates.length,1);
 });
 test(edition+' rejects a stale or full module picker without editing the panel',async()=>{
  const {ui,p,pg}=fixture();
  await ui.panelDesignAction({},'add');
  await ui.startModulePage({dataset:{value:'heat'},isConnected:false},p,pg);
  while(p.pages.length<64)p.pages.push({...pg,id:String(p.pages.length)});
  await ui.startModulePage({dataset:{value:'heat'},isConnected:true},p,pg);
  assert.equal(vm.runInContext('panelDesign.mode',ui),'add');
  assert.equal(p.pages.length,64);
  assert.equal(ui.state.pageTemplates.length,0);
 });
 test(edition+' offers destinations on an empty key without a cancel bar or any draft changes',async()=>{
  const {ui,p,pg}=fixture();
  ui.panelMainDisplayRgb=()=>false;
  const before=structuredClone(ui.state);
  for(const key of [0,2,5]){
   ui.inspectDesignKey(key);
   await ui.panelDesignAction({},'destination');
   const html=ui.panelInspector(p,pg,true);
   assert.match(html,/data-compose-link[^]*Nieuwe pagina koppelen/);
   assert.doesNotMatch(html,/compose-cancel-link|Annuleren/);
   let rendered=false;
   ui.render=()=>{rendered=true;};
   await ui.panelDesignAction({getAttribute:()=> 'true'},'properties','actions');
   assert.ok(rendered);
   assert.match(ui.panelInspector(p,pg,true),/Actie kiezen/);
   assert.deepEqual(ui.state,before);
  }
 });
 test(edition+' secures a link immediately without a library and reuses the panel default',()=>{
  const {ui,p,pg}=fixture();
  pg.navigation={3:{page:'b',gesture:'click'},4:{page:'b',gesture:'click'}};
  ui.iconImage=()=>'<i></i>';
  const toggle=(key,checked)=>{
   ui.inspectDesignKey(key);
   ui.panelDesignChange({checked,hasAttribute:name=>name==='data-compose-pin'});
  };
  toggle(2,true);
  assert.equal(ui.state.pageTemplates.length,1);
  const [standard]=ui.state.pageTemplates;
  assert.equal(standard.kind,'pin');
  assert.equal(pg.navigation[3].pin.templateId,standard.id);
  assert.equal(pg.navigation[4].pin,undefined);
  const html=ui.panelInspector(p,pg,true);
  assert.match(html,/data-compose-pin checked[^]*pin-screen-preview[^]*Zolder[^]*PIN-scherm instellen/);
  assert.doesNotMatch(html,/data-compose-pin-template|bibliotheek/);
  assert.match(readFileSync(file('studio'),'utf8'),/\[data-compose-pin-attention\].*panelDesignChange/);
  assert.match(html,/data-compose-pin-attention [^>]*>[^<]*Aandachtsmelding/);
  for(const checked of [true,false]){
   ui.panelDesignChange({checked,hasAttribute:name=>name==='data-compose-pin-attention'});
   assert.equal(pg.navigation[3].pin.attention,checked||undefined);
   assert.equal(/data-compose-pin-attention checked/.test(ui.panelInspector(p,pg,true)),checked);
   assert.equal(pg.navigation[4].pin,undefined);
  }
  assert.match(html,/ten minste één pincode/);
  toggle(3,true);
  toggle(2,false);
  assert.equal(pg.navigation[3].pin,undefined);
  assert.equal(pg.navigation[4].pin.templateId,standard.id);
  toggle(2,true);
  assert.equal(ui.state.pageTemplates.length,1);
  assert.equal(pg.navigation[3].pin.templateId,standard.id);
  assert.notEqual(ui.panelPinTemplate({...p,id:'other'}).id,standard.id);
  assert.equal(p.pinSettings,undefined);
 });
 test(edition+' creates the first PIN link and does not create dangling links at the template limit',()=>{
  const {ui,pg}=fixture();
  ui.designRevision=4;
  ui.mark=()=>ui.designRevision++;
  ui.resetPreviewHistory=()=>{};
  pg.navigation={3:{page:'b',gesture:'click'}};
  ui.inspectDesignKey(2);
  const enable=()=>ui.panelDesignChange({checked:true,hasAttribute:name=>name==='data-compose-pin'});
  ui.state.pageTemplates=Array.from({length:100},(_,i)=>({id:String(i),kind:'pin',name:String(i)}));
  let warning='';
  ui.toast=message=>{warning=message;};
  enable();
  assert.match(warning,/Geen ruimte/);
  assert.equal(pg.navigation[3].pin,undefined);
  assert.equal(ui.designRevision,4);
  ui.state.pageTemplates=[];
  enable();
  assert.ok(pg.navigation[3].pin);
  assert.equal(ui.state.pageTemplates.length,1);
  assert.equal(pg.navigation[3].pin.templateId,ui.state.pageTemplates[0].id);
 });
 test(edition+' changes a destination with its PIN intact and offers actual actions on other presses',async()=>{
  const {ui,p,pg}=fixture();
  ui.state.pageTemplates.push({id:'pin',name:'Klassiek',kind:'pin'});
  ui.pinTemplatePreview=()=>'';
  pg.navigation={3:{page:'b',gesture:'click'}};
  p.pages.push({id:'c',name:'Buiten',enabled:true,modules:[]});
  ui.inspectDesignKey(2);
  const input=(key,value,checked)=>ui.panelDesignChange({value,checked,hasAttribute:name=>name==='data-compose-'+key});
  const html=()=>ui.panelInspector(p,pg,true);
  input('pin','',true);
  assert.equal(pg.navigation[3].pin.templateId,'panel-pin-p');
  assert.match(html(),/data-compose-pin-template/);
  input('pin-template','pin');
  await ui.panelDesignAction({},'destination');
  assert.match(html(),/data-compose-link[\s\S]*Buiten[\s\S]*compose-cancel-link/);
  input('link','c');
  assert.equal(pg.navigation[3].page,'c');
  assert.equal(pg.navigation[3].pin.templateId,'pin');
  assert.match(html(),/Open pagina · Buiten/);
  await ui.panelDesignAction({},'gesture','double');
  assert.match(html(),/Actie kiezen[\s\S]*Apparaat aan\/uit[\s\S]*MQTT-bericht versturen/);
  assert.doesNotMatch(html(),/Knop kopiëren|Nieuw sjabloon|Sjabloon bewerken|Koppeling bewerken|Koppeling verwijderen|compose-part"/);
  await ui.panelDesignAction({},'gesture','click');
  input('pin','',false);
  assert.equal(pg.navigation[3].pin,undefined);
  await ui.panelDesignAction({},'remove-link');
  assert.match(ui.panelObjectControls(),/compose-unlink[\s\S]*compose-cancel-link/);
  assert.doesNotMatch(html(),/Koppeling verwijderen|compose-unlink/);
  await ui.panelDesignAction({},'cancel-link');
  assert.match(ui.panelObjectControls(),/compose-remove-link/);
  assert.equal(pg.navigation[3].page,'c');
  await ui.panelDesignAction({},'remove-link');
  await ui.panelDesignAction({},'unlink');
  assert.equal(pg.navigation,undefined);
  assert.equal(p.pages[2].id,'c');
 });
 test(edition+' opens the start display in place and preserves its selection across metadata refreshes',async()=>{
  const {ui,p,pg}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('async function openLocalDesignPanel'),studio.indexOf('function pageUsesDesign'))+
   studio.slice(studio.indexOf('function prepareDesignDraft'),studio.indexOf('function redrawEditorAt'))+
   studio.slice(studio.indexOf('function screenSelection()'),studio.indexOf('function screenSelectionFrameHTML'))+
   studio.slice(studio.indexOf('function screenMultiSelectButton()'),studio.indexOf('function screenObjectToolbar')),ui);
  ui.catalog={};
  ui.panelAvailabilityView=()=>'';
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  assert.match(css,/#app \.compose-device > \.display-housing > \.canvas,\s*#app \.compose-device \[aria-pressed=true\][^{]*\{outline:2px solid #65caa7/);
  ui.displayPreviewRgbAttribute=ui.miniScreenHTML=ui.pageKeyColor=ui.mainBackgroundImage=()=>'';
  ui.screenDragGuidesHTML=ui.screenSelectionFrameHTML=ui.elementHTML=()=>'';
  ui.ColorPalette=require(file('color-palette'));
  vm.runInContext(studio.slice(studio.indexOf('function screenHTML('),studio.indexOf('function barHTML(')),ui);
  ui.inlineScreenFields=item=>'object-list-'+item.elements.length;
  ui.screen=id=>ui.state.screens.find(s=>s.id===id);
  ui.state.screens.push({id:'s',name:'Home',elements:[{type:'text',text:'Value'}]});
  pg.screen='s';
  const original=structuredClone(ui.state);
  let draft;
  ui.render=()=>{
   const html=ui.configView();
   assert.match(html,/compose-device compose-screen[^]*display-housing[^]*canvas firmware-display[^]*object-list-1/);
   assert.doesNotMatch(html,/data-action="compose-select"[^>]*>Hoofdscherm</);
   if(draft)assert.equal(ui.editor,draft);
   draft=ui.editor;
  };
  ui.refreshPanelMetadata=async()=>{draft.screenSelection=[0];};
  await ui.openLocalDesignPanel(p.id);
  assert.deepEqual(ui.editor.screenSelection,[0]);
  assert.equal(ui.inlineDesignChanged(),false);
  assert.deepEqual(ui.state,original);
  ui.editor=null;
  ui.render=()=>{};
  ui.inspectDesignKey(2);
  assert.doesNotMatch(ui.panelCanvas(p,pg),/canvas firmware-display/);
  ui.inspectDesignKey(-1);
  pg.screen=null;
  assert.match(ui.configView(),/canvas firmware-display[^]*object-list-0/);
  assert.equal(ui.inlineDesignChanged(),false);
  assert.equal(pg.screen,null);
  ui.editor=null;
  ui.state.pageTemplates.push({id:'lighting',kind:'lamp'});
  pg.templateId='lighting';
  ui.moduleInspector=()=>'lamp-fields';
  assert.match(ui.configView(),/lamp-fields/);
  assert.equal(ui.editor,null);
 });
 test(edition+' validates default button layouts and rejects executable actions',()=>{
  const {ui,p,pg}=fixture(),{state}=ui;
  const {validateState}=require(resolve(__dirname,edition.startsWith('../settings')?'../lib/StudioDesignModel':'../../standalone-studio/vendor/studio/lib/StudioDesignModel'));
  p.name='Panel';state.version=1;state.modules=[];
  for(const page of p.pages){page.modules=[null,null];page.screen=null;}
  const draft=pg.defaultButton=ui.defaultButtonDraft(pg);
  assert.equal(validateState(state).panels[0].pages[0].defaultButton.left,'Thuis');
  draft.actions[0]='next';
  assert.throws(()=>validateState(state),/knopindeling/);
  draft.actions[0]='none';
  draft.buttonLayouts[0].type=99;
  assert.throws(()=>validateState(state),/knopindeling/);
 });
 test(edition+' opens the relevant settings on repeated ready-made button clicks and keeps settings page-wide',async()=>{
  for(const kind of ['lamp','heat','media','cover','weather','energy','waste','charger','incidents']){
   const {ui,p,pg}=fixture();
   const model={id:'model',name:'Example',kind};
   ui.state.pageTemplates.push(model);
   Object.assign(pg,{templateId:model.id,screen:null,modules:[]});
   if(['lamp','media','heat','cover'].includes(kind))pg.returnPage='b';
   const html=()=>ui.panelInspector(p,pg,false);
   for(const index of [2,2,3]){
    ui.inspectTemplateButton(index,'Selected key',kind+':today',{target:{closest:()=>true}});
    if(kind==='waste')assert.match(html(),/data-waste-app/);
    else if(kind==='weather'){
     assert.match(html(),/data-screen-section="weather-actions" open>/);
     assert.doesNotMatch(html(),/data-compose-devices/);
    }
    else if(kind==='incidents')assert.match(html(),/data-page-options[^]*data-inline-page-button/);
    else assert.ok(html().includes('data-compose-devices="'+ui.moduleSourceTitle(model)+'"'),kind);
    await ui.panelDesignAction({},'module-tab','actions');
    assert.doesNotMatch(html(),/Selected key|Linkerknop|Rechterknop|Vast in sjabloon|module-assignments|compose-result/);
    assert.deepEqual([...html().matchAll(/data-screen-section="([^"]+)" open/g)].map(match=>match[1]),kind==='weather'?['weather-actions']:[]);
    assert.match(html(),/screen-editor-sections/);
   }
   if(kind==='lamp'){
    assert.match(html(),/<summary>Algemeen<[^]*data-compose-title[^]*<summary>Terugkeerpagina<[^]*<summary>Knopacties</);
    assert.equal(html().match(/data-compose-title/g).length,1);
   }
   if(kind==='cover'){
    assert.match(html(),/Terugkeerpagina/);
    assert.doesNotMatch(html(),/cover-overview/);
    await ui.panelDesignAction({},'module-tab','look');
    assert.doesNotMatch(html(),/Paginaknop/);
    assert.match(html(),/<summary>Weergave op tegels<[^]*name="cover-overview"[^]*Percentage[^]*Stand[^]*data-template-appearance data-module-sections/);
   }
   if(kind==='media'){
    assert.match(html(),/data-compose-options[^]*data-compose-title[^]*data-inline-page-button[^]*<summary>Volume<[^]*media-default-volume-step/);
    await ui.panelDesignAction({},'module-tab','look');
    assert.doesNotMatch(html(),/Paginaknop|media-default-volume-step/);
   }
   if(kind==='incidents')assert.match(html(),/<summary>Afmelden<[^]*incident-dismiss-days/);
   if(kind==='weather'){
    assert.match(html(),/data-compose-title[^]*data-inline-page-button[^]*Knopacties[^]*data-weather-action="7-triple"/);
    assert.doesNotMatch(html(),/data-weather-action="5-click"/);
    const fields=ui.weatherTemplateEditor();
    assert.match(fields,/<summary>Weersvoorspelling<[^]*data-weather-page-source="forecast"[^]*<summary>Actuele weersgegevens<[^]*data-weather-page-source="current"/);
    assert.doesNotMatch(fields,/name="weather-(today|forecast|primary)"/);
    assert.match(fields,/<summary>Regenradar<[^]*data-weather-page-source="radar"[^]*name="weather-radar"/);
    assert.doesNotMatch(fields,/data-weather-home|data-weather-manual-location|Gebruik thuislocatie|Plaats kiezen|weather-local|Lokaal weerstation|data-clear-weather-page-source|five-footer|today-quarter|five-rain-footer|value="now"/);
    await ui.panelDesignAction({},'module-tab','look');
    assert.match(html(),/<summary>Hoofdscherm<[^]*name="weather-primary"[^]*Weersvoorspelling[^]*Actuele weersgegevens[^]*Buienradar[^]*Indeling hoofdscherm[^]*name="weather-today"[^]*Indeling voorspellingsscherm[^]*name="weather-forecast"/);
    assert.doesNotMatch(html(),/Paginaknop|data-compose-title/);
   }
   if(['energy','waste','charger'].includes(kind))assert.match(html(),/<summary>Algemeen<[^]*data-compose-title/);
  }
 });
 test(edition+' updates the incident overview title and retains it after changing categories',()=>{
  const {ui,pg}=fixture();
  const model={id:'alerts',kind:'incidents',name:'Storingsmeldingen'};
  ui.state.pageTemplates.push(model);
  Object.assign(pg,{templateId:model.id,screen:null,modules:[],incidentCategories:['homey:battery']});
  const preview={},caption={},option={};
  ui.$=key=>key.includes('data-compose-preview-title')?preview:key.includes('compose-caption')?caption:
   key==='[data-compose-page]'?{selectedOptions:[option]}:null;
  ui.panelDesignChange({value:'  Overzicht  ',hasAttribute:key=>key==='data-compose-title'});
  for(const field of [caption,option,preview])assert.equal(field.textContent,'Overzicht');
  assert.equal(pg.name,'Overzicht');
  assert.equal(model.name,'Storingsmeldingen');
  ui.FormData=class{getAll(){return ['homey:alarm'];}get(){return null;}};
  ui.incidentPagePreview=(_panel,shown)=>shown.name;
  assert.equal(ui.incidentPlacementPreview({},pg,model),'Overzicht');
  Object.assign(ui,{overviewNameFont:()=>1});
  const tiles=overview=>ui.incidentTilesMarkup('Titel','1/1',[],2,0,{},overview,false,'');
  assert.match(tiles(true),/data-compose-preview-title/);
  assert.doesNotMatch(tiles(false),/data-compose-preview-title/);
 });
 test(edition+' validates a module page title without renaming its template',()=>{
  const {ui,pg}=fixture();
  const model={id:'waste',kind:'waste',name:'Afvalbeheer',device:'studio-waste-homey:device-id'};
  ui.state.pageTemplates.push(model);
  Object.assign(pg,{templateId:model.id,screen:null,modules:[]});
  const input={hasAttribute:key=>key==='data-compose-title',value:'Nieuwe naam'};
  ui.panelDesignChange(input);
  assert.equal(pg.name,'Nieuwe naam');
  assert.equal(model.name,'Afvalbeheer');
  input.value='  ';
  ui.panelDesignChange(input);
  assert.equal(input.value,'Nieuwe naam');
 });
 test(edition+' keeps the appearance shortcut on device lists outside ready-made modules',()=>{
  const {ui,pg}=fixture();
  pg.templateId='list';
  ui.state.pageTemplates.push({id:'list',name:'Apparaten',kind:'list'});
  let focused='';
  const section={open:false,parentElement:{closest:()=>null}};
  const field={dataset:{appearanceIcon:'icon'},closest:q=>q.includes('details')||q.includes('compose-options')?section:null,
   focus(){assert.ok(section.open);focused='icon';},scrollIntoView(){}};
  const form={querySelectorAll:()=>[field]};
  const tab={click(){vm.runInContext("panelDesign.moduleTab='look'",ui);}};
  ui.$=key=>key.includes('data-module-tabs')?tab:key.includes('data-template-appearance')?form:null;
  const event={target:{closest:key=>key==='[data-face-icon]'?{dataset:{faceIcon:'icon'}}:key.includes('mini-bottom')||key==='.mini-screen'?{}:null}};
  const click=index=>ui.inspectTemplateButton(index,'Apparaat','device',event);
  click(2);
  assert.equal(vm.runInContext('panelDesign.slot',ui),2);
  assert.equal(focused,'');
  click(2);
  assert.equal(focused,'icon');
  focused='';
  click(3);
  assert.equal(focused,'');
  assert.equal(vm.runInContext('panelDesign.moduleTab',ui),undefined);
  assert.equal(ui.editor,null);
 });
 test(edition+' opens Hallo and Kleurtoon on Nieuw directly from Actions and LED settings',()=>{
  const {ui,pg}=fixture();
  pg.name='Nieuw';
  pg.modules=[null,'m'];
  const bar=ui.state.modules[0];
  Object.assign(bar,{topLabels:['','Hallo'],icons:[null,'color-hue'],buttonLayouts:[null,{type:3,size:50}]});
  const rect=(top,bottom)=>({getBoundingClientRect:()=>({left:0,right:100,top,bottom})});
  const icon=rect(20,50);
  const row={querySelectorAll:()=>[icon],querySelector:()=>icon};
  const screen={textContent:'Hallo',querySelector:key=>key==='.mini-top'?rect(0,20):row};
  const hit=clientY=>ui.panelButtonField(5,{clientX:50,clientY,target:{closest:key=>key==='.mini-screen'?screen:null}});
  ui.activeFreeButtonLayout=()=>null;
  const draft=ui.editor={inlineKey:true,kind:'modules',item:structuredClone(bar),moduleSide:1,placement:{slot:1}};
  vm.runInContext("panelDesign={mode:'edit',slot:5}",ui);
  vm.runInContext('panelDesign.slot=4',ui);
  assert.equal(hit(10),null);
  assert.equal(hit(30),null);
  vm.runInContext('panelDesign.slot=5',ui);
  let opened;
  ui.focusFixedButtonPart=(_root,side,field)=>{opened=[side,field];};
  for(const group of ['actions','lighting'])for(const [y,part] of [[10,'label'],[30,'icon']]){
   draft.moduleGroup=group;
   opened=null;
   assert.equal(hit(y),part);
   ui.openPanelButtonObject(5,hit(y));
   assert.equal(ui.editor,draft);
   assert.equal(draft.moduleGroup,'display');
   assert.deepEqual(opened,[1,part]);
  }
  assert.equal(ui.panelButtonField(5,{target:{closest:()=>null}}),null);
  assert.deepEqual(draft.item,bar);
 });
 test(edition+' selects the key before opening a free layer and keeps an active action draft',()=>{
  const {ui}=fixture();
  const bar=ui.state.modules[0];
  bar.buttonLayouts=[0,1].map(()=>({type:5,objects:[{type:'text'},{type:'icon'}]}));
  ui.prepareDesignDraft=()=>{ui.editor={kind:'modules',item:structuredClone(bar)};};
  ui.activeFreeButtonLayout=(item,side)=>item.buttonLayouts[side];
  for(const side of [0,1]){
   ui.editor=null;
   vm.runInContext("panelDesign={mode:'edit',slot:-1}",ui);
   const event={target:{closest:key=>key==='.mini-screen'?{}:{dataset:{previewObject:'1'}}}};
   assert.equal(ui.panelButtonField(2+side,event),null);
   ui.openPanelButtonObject(2+side,1);
   assert.equal(ui.editor,null);
   ui.inspectDesignKey(2+side);
   assert.equal(ui.panelButtonField(2+side,event),1);
   assert.equal(ui.panelButtonField(3-side,event),null);
   ui.openPanelButtonObject(2+side,1);
   const draft=ui.editor;
   assert.equal(draft.moduleSide,side);
   assert.equal(draft.moduleGroup,'display');
   assert.equal(draft.freeFields[side],1);
   draft.moduleGroup='actions';
   ui.openPanelButtonObject(2+side,0);
   assert.equal(ui.editor,draft);
   assert.equal(draft.moduleGroup,'display');
   assert.equal(draft.freeFields[side],0);
   assert.equal(draft.freeFields[1-side],-1);
  }
 });
 test(edition+' edits only the chosen free button in the panel without a competing key or second canvas',()=>{
  const {ui,p,pg}=fixture();
  const bar={id:'m',buttonLayouts:[{type:5,objects:[]},{type:5,objects:[]}]};
  Object.assign(ui,{screenHTML:()=>'',miniScreenHTML:()=>'<span>preview</span>',pageKeyColor:()=>null,
   moduleLedColor:()=>'#000000',displayPreviewRgbAttribute:()=>'',moduleBy:()=>bar,
   freeButtonEditorCanvas:(_item,side)=>`<div data-free-canvas>${side}</div>`,
   buttonLayoutChoice:()=>'',screenEditorSections:()=>'',freeButtonFields:()=>'properties',
   moduleEditorScreenPreview:()=>'<div data-free-canvas>duplicate</div>',activeFreeButtonLayout:()=>bar.buttonLayouts[0]});
  for(const slot of [0,1])for(const side of [0,1]){
   const index=2+2*slot+side;
   vm.runInContext(`panelDesign={mode:'edit',slot:${index}}`,ui);
   ui.editor={kind:'modules',inlineKey:true,moduleSide:side,placement:{slot},moduleGroup:'display',item:bar};
   const html=ui.panelCanvas(p,pg);
   assert.equal(html.match(/data-free-canvas/g)?.length,1);
   assert.ok(html.includes('data-free-canvas>'+side));
   assert.ok(!html.includes('data-action="compose-select" data-value="'+index+'"'));
   assert.ok(html.includes('data-action="compose-select" data-value="'+(index+(side?-1:1))+'"'));
   assert.equal(ui.moduleEditor(bar),'properties');
   for(const group of ['actions','lighting']){
    ui.editor.moduleGroup=group;
    assert.doesNotMatch(ui.panelCanvas(p,pg),/data-free-canvas/);
   }
  }
 });
 test(edition+' opens layout first for new and cleared buttons and remembers the selected section',()=>{
  const {ui}=fixture();
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('function screenEditorSections('),studio.indexOf('function revealEditorSection(')),ui);
  ui.activeFreeButtonLayout=()=>null;
  ui.buttonLayoutChoice=()=>'<fieldset>Layouts</fieldset>';
  ui.fixedButtonLayoutSections=()=>[['text','Tekst','Label']];
  ui.redrawEditorAt=()=>{};
  const item={left:'Example',right:'',actions:['none','none']};
  ui.editor={kind:'modules',item,inlineKey:true,moduleGroup:'display',isNew:true};
  const fields=()=>ui.moduleEditor(item);
  assert.match(fields(),/data-screen-section="display" open>[\s\S]*Schermindeling[\s\S]*data-screen-section="text"/);
  ui.editor.screenSections={'module-0':'text'};
  assert.match(fields(),/data-screen-section="text" open>/);
  ui.activeFreeButtonLayout=()=>({objects:[]});
  ui.freeButtonFields=()=>'Objectvelden';
  ui.editor.defaultButton=true;
  assert.match(fields(),/Schermindeling[\s\S]*Objectvelden/);
 });
 test(edition+' fits the default page name and supplies both rows when changing layouts',()=>{
  const {ui,pg}=fixture();
  pg.name='Media-afbeelding';
  const draft=ui.editor=ui.defaultButtonEditor(pg);
  const item=draft.item,layout=item.buttonLayouts[0];
  assert.equal(layout.textFit.mode,'shrink');
  const choose=type=>{
   ui.prepareDefaultButtonLayout(layout,type);
   layout.type=type;
   assert.equal(ui.ButtonFaces.checkLayout(layout,item.topLabels[0],[item.left]),'');
  };
  choose(2);
  assert.equal(ui.ButtonFaces.topLabel(item,0),'');
  choose(3);
  assert.equal(ui.ButtonFaces.topLabel(item,0),pg.name);
  assert.equal(layout.labelFit.mode,'shrink');
  choose(4);
  assert.equal(ui.ButtonFaces.topLabel(item,0),'Label');
  assert.equal(item.left,pg.name);
  item.topLabels[0]='Eigen label';
  item.left='Eigen tekst';
  layout.labelSize=14;
  layout.labelFit={mode:'ellipsis'};
  choose(1);choose(3);choose(4);
  assert.equal(ui.ButtonFaces.topLabel(item,0),'Eigen label');
  assert.equal(item.left,'Eigen tekst');
  assert.equal(layout.labelSize,14);
  assert.equal(layout.labelFit.mode,'ellipsis');
  assert.equal(pg.defaultButton,undefined);
 });
 test(edition+' uses the measured width for a new text key and carries its fit to a page link',()=>{
  const {ui,p,pg}=fixture();
  const target=p.pages[1];
  const measure=text=>({actualBoundingBoxLeft:0,actualBoundingBoxRight:[...text].reduce((n,c)=>n+(c==='i'?20:70),0),
   actualBoundingBoxAscent:72,actualBoundingBoxDescent:20});
  ui.document.createElement=()=>({getContext:()=>({measureText:measure})});
  target.name='i'.repeat(18);
  assert.equal(ui.defaultButtonDraft(target).buttonLayouts[0].textFit.mode,'shrink');
  target.name='Verlichting keuken';
  assert.equal(target.name.length,18);
  const button=DevicePages.navigationKeys(p)[4];
  assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
  const saved=ui.moduleBy(pg.modules[1]);
  assert.equal(saved.left,target.name);
  const {textFit,size}=saved.buttonLayouts[0];
  assert.equal(textFit.mode,'wrapShrink');
  assert.equal(textFit.lines,2);
  const em=DisplayModel.fontFamily(saved.buttonLayouts[0]).em;
  const fit=DisplayModel.fitTextRows(saved.left,160,80,size,textFit,(line,n)=>({width:measure(line).actualBoundingBoxRight*n*em/100,height:n}));
  assert.deepEqual(fit.lines,['Verlichting','keuken']);
  assert.ok(fit.complete);
  assert.ok(fit.size>ui.autoValueFontSize(saved.left,160,80,saved.buttonLayouts[0]));
 });
 test(edition+' fits long and accented titles within the panel byte limits',()=>{
  const {ui,pg}=fixture();
  pg.name='Verlichting van de woonkamer';
  const item=ui.defaultButtonDraft(pg);
  assert.equal(item.left,pg.name);
  assert.equal(item.buttonLayouts[0].textFit.mode,'wrapShrink');
  pg.name='é'.repeat(40);
  const long=ui.defaultButtonDraft(pg);
  assert.ok(Buffer.byteLength(long.left)<=48);
  assert.match(long.left,/^é+…$/);
  const template={name:'Verlichting beneden',kind:'lamp'};
  ui.editor=ui.defaultButtonEditor(pg,template);
  const face=ui.editor.item;
  assert.equal(face.buttonLayouts[0].labelFit.mode,'shrink');
  ui.prepareDefaultButtonLayout(face.buttonLayouts[0],4);
  assert.equal(face.left,long.left);
  assert.ok(face.topLabels[0]);
 });
 /** Expand the actual inline editor through its details listener. */
 function expandPageButton(ui){
  const section={open:true,addEventListener(type,listener){this[type]=listener;}};
  ui.document.querySelector=()=>null;
  ui.bindInlinePageButton({closest:()=>section,isConnected:true,replaceChildren(){}});
  section.toggle();
  return section;
 }
 for(const kind of ['fixed','switch'])test(edition+' keeps '+kind+' settings and page button inline',async()=>{
  const {ui,p,pg}=fixture();
  pg.templateId='starter';
  ui.state.pageTemplates.push({id:'starter',kind,name:'Thuis',screen:'s',modules:[...pg.modules]});
  await ui.panelDesignAction({},'screen-settings');
  const initial=ui.panelInspector(p,pg,true);
  assert.match(initial,/data-page-tabs[^]*>Instellingen<[^]*>Hoofdscherm<[^]*>Knoppen</);
  assert.match(initial,/<summary>Paginanaam<[^]*<summary>Paginaknop<[^]*<summary>Weergave</);
  assert.equal(initial.includes('data-compose-sheets'),kind==='fixed');
  assert.doesNotMatch(initial+ui.designPagePicker(p,pg),/compose-settings|compose-close-settings|data-default-tab|← Terug/);
  await ui.panelDesignAction({},'buttons');
  assert.match(ui.panelInspector(p,pg,true),/aria-pressed="true">Knoppen/);
  assert.equal(pg.templateId,'starter');
 });
 test(edition+' edits one default button and returns to the screen object list',async()=>{
  const {ui,p,pg}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  ui.freeButtonEditorCanvas=ui.freeButtonAddMenu=()=>'';
  ui.miniScreenHTML=item=>'<span>'+item.left+'</span>';
  ui.buttonLayoutChoice=()=>'<fieldset>Layout</fieldset>';
  ui.fixedButtonLayoutSections=()=>[['text','Tekst','<fieldset>Label</fieldset>']];
  ui.catalog={};
  ui.prepareDesignDraft=()=>{ui.editor={item:{id:'s',elements:[]}};};
  ui.checkButtonActionInputs=ui.artworkError=()=>'';
  ui.persist=()=>{};
  await ui.panelDesignAction({},'screen-settings');
  const initial=ui.panelInspector(p,pg,true);
  assert.match(initial,/data-screen-section="name" open>[^]*<summary>Paginanaam<[^]*data-compose-title[^]*data-screen-section="shortcut" >[^]*<summary>Paginaknop</);
  assert.doesNotMatch(initial,/data-default-tab|data-page-button-preview/);
  assert.equal(ui.editor,null);
  ui.panelDesignChange({hasAttribute:key=>key==='data-compose-title',value:'Wonen'});
  assert.equal(pg.name,'Wonen');
  const section=expandPageButton(ui);
  assert.match(ui.inlinePageButtonFields(),/default-button-preview.*Wonen/);
  ui.freeButtonEditorCanvas=()=>'<div data-free-canvas></div>';
  const free=ui.inlinePageButtonFields();
  assert.match(free,/default-button-preview.*mini-button.*button-led-preview.*data-free-canvas/);
  assert.equal(free.match(/button-led-preview/g).length,1);
  const html=ui.panelInspector(p,pg,true);
  assert.match(html,/data-page-tabs[^]*>Instellingen<[^]*>Hoofdscherm<[^]*>Knoppen</);
  assert.doesNotMatch(html+ui.designPagePicker(p,pg),/compose-close-settings|← Terug/);
  const css=readFileSync(resolve(__dirname,edition,'studio.css'),'utf8');
  assert.doesNotMatch(css,/compose-close-settings|page-button-sample/);
  assert.match(html,/aria-pressed="true">Instellingen[^]*<summary>Paginaknop<[^]*data-page-button-preview/);
  assert.doesNotMatch(html,/Objectenlijst|data-default-tab/);
  assert.match(html,/data-compose-title[^]*data-default-section="style"[^]*Indeling paginaknop[^]*Layout[^]*Tekst/);
  assert.equal(html.match(/Indeling paginaknop/g).length,1);
  assert.doesNotMatch(html,/compose-gestures/);
  assert.match(html,/<summary>Statuslampje<[^]*data-front-light-mode[^]*Kleur per waarde[^]*data-status-level/);
  assert.equal(ui.inlineDesignChanged(),false);
  ui.editor.item.left='Naar huis';
  section.open=false;
  section.toggle();
  assert.equal(ui.editor,null);
  assert.equal(pg.defaultButton.left,'Naar huis');
  await ui.panelDesignAction({},'object-list');
  assert.doesNotMatch(ui.designPagePicker(p,pg),/compose-screen-settings/);
  assert.equal(pg.defaultButton.left,'Naar huis');
  assert.equal(ui.editor.inlineScreen,true);
  assert.equal(ui.state.modules.length,1);
 });
 test(edition+' limits the inline object list to free default buttons and keeps the list out of appearance',async()=>{
  const {ui,pg}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  await ui.panelDesignAction({},'screen-settings');
  ui.freeButtonEditorCanvas=ui.freeButtonAddMenu=ui.miniScreenHTML=()=>'';
  ui.editor={...ui.placedButtonEditor(ui.panel(),pg,null,'style'),inlinePageButton:true};
  const layout={type:5,objects:[{type:'text',text:'Voorbeeld'}]};
  ui.editor.item.buttonLayouts[0]=layout;
  ui.buttonLayoutChoice=()=>'<fieldset>Layout</fieldset>';

  ui.screenObjectList=({elements},free)=>free?elements[0].text:'wrong list';
  const inspect=()=>ui.pageSettingsInspector(pg);
  assert.match(inspect(),/>Instellingen<[^]*>Paginaknop<[^]*>Weergave<[^]*>Objectenlijst</);
  assert.doesNotMatch(inspect(),/Voorbeeld|Eigenschappen/);
  assert.match(inspect(),/data-default-section="style"[^]*Indeling paginaknop[^]*Layout[^]*data-free-selected-object/);
  assert.match(inspect(),/data-screen-section="name"[^]*data-action="remove-page" class="danger" data-value="a" >Pagina verwijderen[^]*data-default-section="style"/);
  ui.panel().pages=[pg];
  assert.match(inspect(),/data-action="remove-page"[^>]+disabled>/);
  ui.editor.defaultTab='objects';
  assert.match(inspect(),/data-default-section="objects" >Voorbeeld/);
  assert.equal(inspect().match(/Voorbeeld/g).length,1);
 });
 test(edition+' offers a separate alignment section for free text with or without fitting',()=>{
  const {ui}=fixture(),studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  vm.runInContext(studio.slice(studio.indexOf('function readingAlignmentField'),studio.indexOf('function screenElementPosition'))+
    studio.slice(studio.indexOf('function screenTextFields'),studio.indexOf('function screenIconFields')),ui);
  const blank=()=>'';
  Object.assign(ui,{editor:{},objectTextIconFields:blank,designColorField:blank,textFitFields:blank,
   elementUnderlineField:blank,elementFontField:blank,textFontFields:blank,DisplayModel,
   actionOption:(id,label,current)=>label+(id===current?'*':''),
   screenEditorSections:(_id,fields)=>fields});
  for(const textAlign of [undefined,'left','center','right']){
   const text={type:'text',text:'Keuken',textAlign};
   for(const [fields,attr,fallback] of [[ui.screenTextFields(text),'data-prop','left'],[ui.freeSelectedFields(text,0),'data-object-field','center']]){
    const html=String(fields);
    assert.match(html,/Tekstopmaak[\s\S]*alignment,Tekstuitlijning/);
    assert.ok(html.includes(attr+'="textAlign"'));
    assert.ok(html.includes(attr+'="verticalAlign"'));
    assert.match(html,/Verticaal.*?[^]*BovenMidden\*Onder/);
    assert.ok(html.includes(({left:'Links',center:'Midden',right:'Rechts'})[textAlign||fallback]+'*'));
   }
   ui.ensureButtonTextFit(text);
   if(!textAlign||textAlign==='center')assert.equal(text.textFit,undefined);
   else assert.equal(text.textFit.mode,'wrap');
  }
 });
 test(edition+' separates value settings and formatting on displays and free buttons',()=>{
  const {ui}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const studio=readFileSync(file('studio'),'utf8');
  vm.runInContext(studio.slice(studio.indexOf('const readingValueFormats ='),studio.indexOf('function objectTextIconFields('))+
   studio.slice(studio.indexOf('function objectPropertyTabs('),studio.indexOf("document.addEventListener('click'",studio.indexOf('function objectPropertyTabs('))),ui);
  vm.runInContext(readFileSync(file('value-color-scale-ui'),'utf8'),ui);
  const blank=()=>'';
  Object.assign(ui,{editor:{},valueSourceEditor:()=>'SOURCE',capabilityFor:e=>({type:e.kind||'number'}),
   MqttModel:{isMqtt:s=>s==='mqtt'},iconValueDrafts:new WeakMap(),elementFontField:blank,readingAlignmentField:blank,
   elementUnderlineField:blank,elementUnderlineColorField:blank,textFitFields:blank,valueIconFields:blank,
   colorScaleFields:blank,unitOptions:blank,actionOption:blank,textFontFields:blank,designColorField:blank,
   screenEditorSections:(_id,fields)=>fields.map(([,label,body])=>label+body).join(''),elementPageFields:blank,screenPositionFields:blank});
  const value={type:'value',source:'device',unit:'kW',rounding:2,decimals:2};
  for(const mode of ['screen','button','page']){
   ui.editor.placement={defaultButton:mode==='page'};
   const render=e=>mode==='screen'?ui.objectPropertyTabs(e,ui.screenMeasurementFields(e)):ui.freeSelectedFields(e,0);
   const html=render(value);
   const [content,style]=html.split('data-object-group="style"');
   assert.match(content,/Waarde-instellingenSOURCE[^]*kW/);
   assert.doesNotMatch(content,/Afronding|Waardeweergave/);
   assert.match(style,/Waardeopmaak[^]*Afronding[^]*data-dyn="style"[^]*Tekstopmaak/);
   assert.doesNotMatch(style,/Waardeweergave/);
   assert.match(style,/Tekstopmaak[^]*Tekstuitlijning/);
   assert.match(style,mode==='screen'?/data-prop="rounding"/:/data-object-field="decimals"/);
   const mqtt=render({...value,source:'mqtt'});
   assert.match(mqtt,/Waardeopmaak[^]*Afronding/);
   assert.doesNotMatch(mqtt,/Waardeweergave/);
   assert.match(render({...value,source:'mqtt',kind:'text'}),/Waardeopmaak[^]*data-dyn="style"/);
   assert.doesNotMatch(render({...value,source:'mqtt',kind:'text'}),/Waardeweergave|Afronding/);
  }
 });
 test(edition+' uses the display property tabs with button pixel bounds for a free default button',async()=>{
  const {ui}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const studio=readFileSync(file('studio'),'utf8');
  const start=studio.indexOf('function updateObjectPosition(');
  vm.runInContext(studio.slice(studio.indexOf('function objectPropertyTabs('),studio.indexOf("document.addEventListener('click'",studio.indexOf('function objectPropertyTabs(')))+studio.slice(start,studio.indexOf("document.addEventListener('input'",start)),ui);
  ui.editor={...ui.placedButtonEditor(ui.panel(),ui.page(),null,'style'),inlinePageButton:true};
  ui.screenEditorSections=(_group,fields)=>fields.map(([,label,body])=>label+body).join('');
  ui.$=()=>null;
  const object={type:'text',x:10,y:15,width:90,height:30};
  ui.editor.item.buttonLayouts[0]={type:5,objects:[object]};
  const html=ui.objectPropertyTabs(object,[['settings','Tekst','body'],['text','Tekstopmaak','font']],true);
  assert.match(html,/>Eigenschappen<[^]*>Opmaak<[^]*>Positie</);
  assert.doesNotMatch(html,/Zichtbaarheid/);
  assert.match(html,/max="70" value="10"/);
  assert.match(html,/max="50" value="15"/);
  ui.updateObjectPosition({dataset:{positionAxis:'x'},valueAsNumber:63,value:'63',closest:sel=>sel==='label'?{querySelector:()=>({})}:{dataset:{freeObject:'0'}}});
  assert.equal(object.x,63);
  assert.equal(object.y,15);
 });
 test(edition+' sets both displays per page and restores inheritance without mutating panel defaults',()=>{
  const {ui,p,pg}=fixture();
  p.brightness=65;
  p.deviceSettings={autoBrightnessEnabled:true};
  const before=structuredClone(p);
  assert.match(ui.pageSettingsInspector(pg),/data-page-level-mode[^]*value="default" selected[^]*value="65"/);
  const wrapper={},output={},mode={value:'fixed'};
  const slider={value:'0',closest:()=>wrapper,setAttribute(){}};
  const input={closest:()=>({querySelector:name=>({select:mode,input:slider,output})[name]})};
  ui.changePageBrightness(input);
  assert.equal(pg.brightness,0);
  assert.equal(output.textContent,'0%');
  assert.match(ui.pageBrightnessSection(pg)[2],/value="fixed" selected/);
  slider.value='100';
  ui.changePageBrightness(input);
  assert.equal(pg.brightness,100);
  mode.value='default';
  ui.changePageBrightness(input);
  assert.equal(wrapper.hidden,true);
  assert.deepEqual(p,before);
 });
 test(edition+' uses inline page settings for every placed module',async()=>{
  for(const kind of ['lamp','heat','media','cover','weather','energy','waste','charger','incidents','list','detail']){
   const {ui,p,pg}=fixture();
   vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
   const item={id:'template',name:'Module',kind};
   ui.state.pageTemplates.push(item);
   pg.templateId=item.id;
   const before=structuredClone(ui.state);
   await ui.panelDesignAction({},'screen-settings');
   ui.moduleEditor=ui.buttonLayoutChoice=()=>'';
   const studio=readFileSync(file('studio'),'utf8');
   vm.runInContext(studio.slice(studio.indexOf('function screenEditorSections('),studio.indexOf('function revealEditorSection(')),ui);
   const html=()=>ui.panelInspector(p,pg,false);
   assert.match(html(),/data-page-level-mode/);
   assert.match(html(),/>Algemeen<[^]*data-compose-title[^]*remove-page[^]*>Paginaknop<[^]*data-inline-page-button/);
   assert.doesNotMatch(html(),/Sjablooninstellingen|data-default-tab|Pagina-instellingen/);
   assert.doesNotMatch(ui.designPagePicker(p,pg),/compose-screen-settings|compose-close-settings/);
   assert.equal(ui.editor,null);
   assert.deepEqual(ui.state,before);
  }
 });
 test(edition+' isolates copied page labels and clears only the unlinked side on a sparse bar',async()=>{
  for(const side of [0,1]){
   const {ui,p,pg}=fixture();
   const target=p.pages[1],template={kind:'heat',id:'heat',name:'Verwarming',buttonName:'Verwarming'};
   target.templateId=template.id;
   ui.state.pageTemplates.push(template);
   const button=DevicePages.navigationKeys(p)[4+side];
   assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
   const bar=()=>ui.moduleBy(pg.modules[1]);
   assert.equal(ui.ButtonFaces.topLabel(bar(),side),'Verwarming');
   assert.equal(ui.ButtonFaces.topLabel(bar(),1-side),'');
   assert.ok(DevicePages.shortcutSlot(ui.state,p,pg,DevicePages.navigationKeys(p)[5-side]));
   bar().backgroundIds=['left','right'];
   bar().doubleActions=['next','next'];
   bar().buttonLayouts[side]={type:5,size:'auto',objects:[{type:'text',text:'Warm'}]};
   bar()[side?'right':'left']='Warm';
   ui.inspectDesignKey(4+side);
   await ui.panelDesignAction({},'unlink');
   assert.equal(pg.navigation,undefined);
   assert.equal(bar()[side?'right':'left'],'');
   assert.equal(bar().topLabels[side],'');
   assert.equal(bar().icons[side],null);
   assert.equal(bar().buttonLayouts[side].type,1);
   assert.equal(bar().backgroundIds[side],null);
   assert.equal(bar().doubleActions[side],'none');
   assert.equal(bar().doubleActions[1-side],'next');
   assert.equal(bar().backgroundIds[1-side],side?'left':'right');
   assert.ok(DevicePages.shortcutSlot(ui.state,p,pg,button));
  }
 });
 test(edition+' clears a text-only bar key on either side without touching the neighbour or a shared bar',async()=>{
  for(const side of [0,1]){
   const {ui,p,pg}=fixture();
   const bar=ui.state.modules[0];
   Object.assign(bar,{left:'Linker knop',right:'Rechter knop',actions:side?['back','none']:['none','back']});
   const original=structuredClone(bar);
   pg.modules=[null,'m'];
   p.pages[1].modules=['m',null];
   ui.designRevision=2;
   ui.mark=()=>ui.designRevision++;
   ui.inspectDesignKey(4+side);
   assert.match(ui.panelObjectControls(),/data-action="compose-clear-button" +title="Knop leegmaken"/);
   await ui.panelDesignAction({},'clear-button');
   const local=ui.moduleBy(pg.modules[1]);
   assert.notEqual(local.id,bar.id);
   assert.equal(local[side?'right':'left'],'');
   assert.equal(local[side?'left':'right'],original[side?'left':'right']);
   assert.equal(local.actions[1-side],'back');
   assert.deepEqual(bar,original);
   assert.doesNotMatch(ui.panelObjectControls(),/compose-clear-button/);
   await ui.panelDesignAction({},'clear-button');
   assert.equal(ui.designRevision,3);
   assert.equal(p.pages[1].modules[0],'m');
   assert.equal(ui.state.modules.length,2);
  }
 });
 test(edition+' clears gestures and the local link together and protects fixed keys and object editing',async()=>{
  const {ui,p,pg}=fixture();
  const bar=ui.state.modules[0];
  Object.assign(bar,{left:'',right:'',actions:['back','none'],doubleActions:['none','back'],icons:['back',null]});
  pg.navigation={3:{page:'b',gesture:'triple'},4:{page:'b',gesture:'click'}};
  ui.inspectDesignKey(2);
  assert.match(ui.panelObjectControls(),/compose-remove-link/);
  ui.studioActionLocked=action=>action==='back';
  assert.doesNotMatch(ui.panelObjectControls(),/compose-clear-button/);
  ui.studioActionLocked=()=>false;
  pg.templateId='fixed';
  assert.doesNotMatch(ui.panelObjectControls(),/compose-clear-button/);
  delete pg.templateId;
  ui.editor={kind:'modules',inlineKey:true,moduleGroup:'display',item:bar};
  assert.equal(ui.selectedPanelButton(p,pg),undefined);
  ui.editor=null;
  await ui.panelDesignAction({},'clear-button');
  const current=ui.moduleBy('m');
  assert.equal(current.actions[0],'none');
  assert.equal(current.icons[0],null);
  assert.equal(pg.navigation[3],undefined);
  assert.equal(pg.navigation[4].page,'b');
  assert.equal(current.doubleActions[1],'back');
  ui.inspectDesignKey(0);
  assert.doesNotMatch(ui.panelObjectControls(),/compose-clear-button/);
 });
 test(edition+' removes the face and link together while keeping the target page',async()=>{
  const {ui,p,pg}=fixture();
  ui.designRevision=4;
  ui.mark=()=>ui.designRevision++;
  ui.resetPreviewHistory=()=>{};
  const target=p.pages[1];
  target.defaultButton=ui.defaultButtonDraft(target);
  assert.ok(ui.linkPanelButton({page:pg.id,button:4},target.id));
  ui.inspectDesignKey(3);
  await ui.panelDesignAction({},'unlink');
  assert.equal(ui.moduleBy('m').right,'');
  assert.equal(pg.navigation?.[4],undefined);
  assert.equal(p.pages[1],target);
 });
 test(edition+' shares a legacy top label only when the bar has no individual layouts',()=>{
  const bar={topLabels:['','Keuken']};
  assert.deepEqual(DisplayModel.topLabels(bar),['Keuken','Keuken']);
  bar.buttonLayouts=[null,{type:3,size:'auto'}];
  assert.deepEqual(DisplayModel.topLabels(bar),['','Keuken']);
 });
 test(edition+' keeps the second local shortcut on a fixed page and isolates other pages when unlinking',async()=>{
  const {ui,p,pg}=fixture();
  const menu={id:'menu',kind:'fixed',name:'Menu',screen:null,modules:['m',null]};
  ui.state.pageTemplates.push(menu);
  pg.templateId=menu.id;
  const target=p.pages[1];
  target.defaultButton=ui.defaultButtonDraft(target);
  for(const button of [3,4])assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
  const shared=ui.moduleBy(pg.modules[0]);
  target.modules=[shared.id,null];
  ui.inspectDesignKey(3);
  assert.match(ui.panelObjectControls(),/compose-remove-link/);
  await ui.panelDesignAction({},'unlink');
  const current=ui.moduleBy(pg.modules[0]);
  assert.equal(current.left,'Zolder');
  assert.equal(current.right,'');
  assert.equal(shared.right,'Zolder');
  assert.equal(pg.navigation[3].page,target.id);
  assert.equal(DevicePages.applyFixed(ui.state,p).pages[0].modules[0],current.id);
  ui.inspectDesignKey(2);
  await ui.panelDesignAction({},'unlink');
  assert.equal(pg.modules[0],'m');
 });
 test(edition+' preserves a configured face on first link and when switching destinations',()=>{
  for(const fields of [{left:'My key'},{icons:['sun',null]},{backgroundIds:['sky',null]},
   {textsOn:['On',null]},{buttonLayouts:[{type:1,size:24},null]},
   {ledColors:[{off:'bright-blue'},null]},{topLabels:['Custom','']},
   {buttonLayouts:[{type:5,objects:[{type:'value',source:'gate|onoff'}]},null]}]){
   const {ui,p,pg}=fixture(),bar=ui.moduleBy('m');
   Object.assign(bar,{left:'',right:'Neighbour',actions:['none','none']},fields);
   const before=structuredClone(bar);
   const template={kind:'lamp',id:'light',name:'Lights',buttonIcon:'bulb',buttonName:'Lights'};
   ui.state.pageTemplates.push(template);
   p.pages.push({id:'c',name:'Lights',templateId:'light',enabled:true,modules:[]});
   for(const destination of ['b','c']){
    assert.ok(ui.linkPanelButton({page:pg.id,button:3},destination));
    assert.equal(pg.navigation[3].page,destination);
    assert.equal(DevicePages.shortcutFace(ui.state,p,pg,3),undefined);
    assert.deepEqual(structuredClone(ui.moduleBy(pg.modules[0])),before);
   }
  }
 });
 test(edition+' copies default lighting once for either side, leaving neighbours and actions alone',()=>{
  for(const side of [0,1]){
   const {ui,p,pg}=fixture(),target=p.pages[1];
   const bar=ui.state.modules[0];
   const prior={off:'bright-blue'};
   Object.assign(bar,{left:'',right:'',actions:['none','none'],ledColors:side?[prior,null]:[null,prior],doubleActions:side?['back','none']:['none','back']});
   const draft=target.defaultButton=ui.defaultButtonDraft(target);
   const light={off:'bright-red',pulse:true,pulseColor:'soft-blue',status:{brightness:40,source:'washer|state',
    matches:[{value:'Run',colorId:'bright-green',brightness:25},{value:'Done'}]}};
   draft.ledColors=[light,null];
   const button=DevicePages.navigationKeys(p)[2+side];
   const link=()=>ui.linkPanelButton({page:pg.id,button},target.id);
   assert.ok(link());
   const copy=ui.moduleBy(pg.modules[0]);
   assert.deepEqual(copy.ledColors[side],light);
   assert.deepEqual(copy.ledColors[1-side],prior);
   assert.equal(copy.doubleActions[1-side],'back');
   copy.ledColors[side].status.matches[0].brightness=90;
   assert.equal(light.status.matches[0].brightness,25);
   assert.ok(link());
   assert.equal(ui.moduleBy(pg.modules[0]).ledColors[side].status.matches[0].brightness,90);
   p.pages.push({id:'dark',name:'Dark',enabled:true,modules:[]});
   assert.ok(ui.linkPanelButton({page:pg.id,button},'dark'));
   assert.equal(ui.moduleBy(pg.modules[0]).ledColors[side].status.matches[0].brightness,90);
   assert.deepEqual(ui.moduleBy(pg.modules[0]).ledColors[1-side],prior);
  }
 });
 test(edition+' copies a default only to the chosen face and leaves a shared bar intact',()=>{
  const {ui,p,pg}=fixture(),{state}=ui;
  ui.newStudioUuid=()=>'independent';
  const original=state.modules[0],target=p.pages[1];
  Object.assign(original,{actions:['none','none'],left:'Left',right:'',doubleActions:['custom','none']});
  target.modules=['m',null];
  target.defaultButton=ui.defaultButtonDraft(target);
  target.defaultButton.buttonLayouts[0].size=24;
  const button=DevicePages.navigationKeys(p)[3];
  assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
  const copy=ui.moduleBy(pg.modules[0]);
  assert.notEqual(copy.id,original.id);
  assert.equal(copy.left,'Left');
  assert.equal(copy.right,'Zolder');
  assert.equal(original.right,'');
  assert.equal(copy.doubleActions[0],'custom');
  assert.equal(DevicePages.activeNavigationEntry(state,p,pg,button).page,target.id);
  copy.buttonLayouts[1].size=36;
  assert.equal(target.defaultButton.buttonLayouts[0].size,24);
  assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
  assert.equal(copy.buttonLayouts[1].size,36);
 });
 test(edition+' only fills an inherited shortcut after clearing it and keeps its face when relinking',async()=>{
  for(const mode of ['unlink','clear-button','replace','reselect']){
   const {ui,p,pg}=fixture(),{state}=ui;
   const menu={id:'fixed',kind:'fixed',name:'Thuis',screen:null,modules:[null,'m']};
   state.pageTemplates.push(menu);
   const other={...pg,id:'other',templateId:menu.id,modules:[...menu.modules]};
   p.pages.push(other);
   const bar=ui.moduleBy('m');
   Object.assign(bar,{left:'',right:'',actions:['none','none'],icons:['temperature','sun'],topLabels:['HEATING','WEATHER'],
    buttonLayouts:[ui.ButtonFaces.newLayout(3),ui.ButtonFaces.newLayout(3)]});
   const original=structuredClone(bar);
   const [key,right]=DevicePages.navigationKeys(p).slice(4);
   Object.assign(pg,{templateId:menu.id,modules:[...menu.modules],navigation:{[right]:{page:'b',gesture:'click'}}});
   if(mode==='reselect')pg.navigation[key]={page:'b',gesture:'click'};
   if(mode==='unlink')pg.navigation[key]={page:'other',gesture:'click'};
   const current=()=>ui.moduleBy(DevicePages.applyFixed(state,p).pages[0].modules[1]);
   if(mode==='unlink'||mode==='clear-button'){
    ui.inspectDesignKey(4);
    assert.match(ui.panelObjectControls(),mode==='unlink'?/compose-remove-link/:/compose-clear-button/);
    await ui.panelDesignAction({},mode);
    assert.ok(DevicePages.shortcutSlot(state,p,pg,key));
   }
   assert.ok(ui.linkPanelButton({page:pg.id,button:key},'b'));
   const cleared=mode==='unlink'||mode==='clear-button';
   assert.equal(current().left,cleared?'Zolder':'');
   assert.equal(current().icons[0]||null,cleared?null:'temperature');
   const linked=structuredClone(current());
   assert.ok(ui.linkPanelButton({page:pg.id,button:key},'other'));
   assert.equal(pg.navigation[key].page,'other');
   assert.deepEqual(structuredClone(current()),linked);
   ui.updatePanelLink(pg,key);
   assert.ok(DevicePages.shortcutSlot(state,p,pg,key));
   assert.equal(pg.navigation[key],undefined);
   assert.equal(pg.navigation[right].page,'b');
   assert.equal(current().icons[1],'sun');
   assert.equal(current().topLabels[1],'WEATHER');
   assert.equal(other.templateId,menu.id);
   assert.deepEqual(ui.moduleBy(menu.modules[1]),original);
  }
 });
 test(edition+' keeps a copied key on a fixed menu local during template application',()=>{
  const {ui,p,pg}=fixture();
  const menu={id:'menu',kind:'fixed',name:'Menu',screen:null,modules:['m',null]};
  ui.state.pageTemplates.push(menu);
  pg.templateId=menu.id;
  const target=p.pages[1];
  target.defaultButton=ui.defaultButtonDraft(target);
  const button=DevicePages.navigationKeys(p)[2];
  assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
  const copy=pg.modules[0];
  assert.notEqual(copy,'m');
  assert.equal(menu.modules[0],'m');
  assert.equal(DevicePages.applyFixed(ui.state,p).pages[0].modules[0],copy);
  assert.equal(ui.panelPart(p,pg,2).design.left,'Zolder');
 });
 test(edition+' template and regular page defaults use independent editable copies',()=>{
  const {ui,p,pg}=fixture(),{state}=ui;
  ui.newStudioUuid=()=>'bar';
  const template={kind:'lamp',id:'light',name:'Verlichting',buttonName:'Licht',buttonIcon:'bulb'};
  state.pageTemplates.push(template);
  const target=p.pages[1];
  target.templateId=template.id;
  const draft=ui.defaultButtonDraft(target,template);
  assert.equal(draft.topLabels[0],'Licht');
  assert.equal(draft.icons[0],'bulb');
  template.defaultButton=draft;
  const button=DevicePages.navigationKeys(p)[4];
  assert.ok(ui.linkPanelButton({page:pg.id,button},target.id));
  const copy=ui.moduleBy(pg.modules[1]);
  assert.equal(copy.topLabels[0],'Licht');
  copy.icons[0]='sun';
  assert.equal(DevicePages.shortcutFace(state,p,pg,button),undefined);
  assert.equal(draft.icons[0],'bulb');
  assert.equal(DevicePages.activeNavigationEntry(state,p,pg,button).gesture,'click');
  const other=DevicePages.navigationKeys(p)[5];
  assert.ok(ui.linkPanelButton({page:pg.id,button:other,gesture:'double'},target.id));
  assert.equal(DevicePages.activeNavigationEntry(state,p,pg,other).gesture,'double');
  assert.equal(copy.icons[0],'sun');
 });
 test(edition+' keeps page copying in Add page and removes the design shelf',()=>{
  const {ui,p}=fixture();
  ui.showPanelDesign('manage',2);
  ui.panelSettingsView=()=>'<section>Paneelinstellingen</section>';
  const management=ui.panelOptions(p,false);
  assert.doesNotMatch(management,/compose-shelf|compose-clone/);
  assert.equal(ui.designShelf,undefined);
  assert.match(ui.panelPageChoices(p),/Bestaande pagina kopiëren/);
 });
 test(edition+' edits the main display in place and leaves button and module selection intact',async()=>{
  const {ui,p,pg}=fixture();
  ui.catalog={};
  ui.prepareDesignDraft=(id,kind,fresh)=>{ui.editor={kind,item:{id:id||'new',elements:[]},isNew:fresh};};
  ui.editorRender=()=>assert.ok(ui.editor.inlineKey&&ui.editor.inlineScreen);
  ui.inlineScreenFields=item=>'inline-fields-'+item.id;
  ui.displayPreviewRgbAttribute=ui.miniScreenHTML=ui.pageKeyColor=()=>'';
  ui.screenHTML=(item,color,options)=>options.editing?'editing-'+item.id:'preview';
  ui.state.screens.push({id:'original',name:'Woonkamer'});
  for(const id of [null,'original']){
   pg.screen=id;
   ui.screen=key=>key?{id:key,name:'Woonkamer'}:null;
   await ui.panelDesignAction({},'select','-1');
   assert.equal(ui.editor.isNew,!id);
   assert.equal(ui.editor.placement.slot,-1);
   assert.match(ui.panelCanvas(p,pg),/editing-(new|original).*compose-select/s);
   assert.match(ui.panelInspector(p,pg,true),/inline-fields-(new|original)/);
   assert.doesNotMatch(ui.panelInspector(p,pg,true),/Hoofdscherm bewerken|Uit bibliotheek|Onderdeel losmaken|compose-clone/);
   await ui.panelDesignAction({},'cancel-key');
   assert.equal(pg.screen,id);
  }
  ui.state.pageTemplates.push({id:'lamp',kind:'lamp'});
  pg.templateId='lamp';
  await ui.panelDesignAction({},'select','-1');
  assert.equal(ui.editor,null);
 });
 test(edition+' opens a saved switch immediately and reads only its missing device function',async()=>{
  const {ui,p,pg}=fixture();
  const original=ui.state.modules[0];
  original.actions=['toggle|speaker|mute','none'];
  ui.catalog={selectiveLive:true,devices:[],flows:[]};
  ui.prepareDesignDraft=()=>{ui.editor={item:structuredClone(original),kind:'modules'};};
  ui.useCount=()=>[];
  ui.openWithEditorCatalogue=ui.ensureEditorCatalogue=assert.fail;
  const sources=[];
  let finish;
  ui.refreshControllerValues=request=>new Promise(resolve=>{sources.push(...request);finish=resolve;});
  ui.buttonActionEditor=(item,side,gesture)=>'inline-'+ui.ButtonFaces.action(item,side,gesture);
  ui.inspectDesignKey(2);
  ui.prepareAssignedPanelAction(p,pg);
  assert.deepEqual(sources,['speaker|mute']);
  const html=ui.panelInspector(p,pg,true);
  assert.match(html,/inline-toggle\|speaker\|mute/);
  assert.doesNotMatch(html,/Wijzigen|compose-destination/);
  const draft=ui.editor;
  ui.editor=null;
  ui.$=assert.fail;
  finish();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(draft.loadingAction,undefined);
  ui.catalog.devices=[{id:'speaker',capabilities:[{id:'mute'}]}];
  ui.prepareAssignedPanelAction(p,pg);
  assert.equal(sources.length,1);
  assert.equal(ui.editor.moduleSide,0);
  assert.equal(original.actions[0],'toggle|speaker|mute');
 });
 test(edition+' keeps an incomplete action editable across tabs and press types until leaving the key',async()=>{
  for(const index of [0,1,2,3]){
   const {ui,p,pg}=fixture();
   ui.MqttModel=require(file('mqtt-model'));
   ui.NumericActions=require(file('numeric-actions'));
   ui.artworkError=()=>'';
   ui.mainButtonRgbAvailable=()=>true;
   ui.moduleEditor=ui.mainKeyLighting=()=>'settings';
   ui.buttonActionEditor=(item,side,gesture)=>'editing-'+ui.ButtonFaces.action(item,side,gesture);
   ui.inspectDesignKey(index);
   const main=index<2,side=index%2;
   const buttons={actions:['none','none']};
   const item=main?{name:'Screen',elements:[],mainButtons:buttons}:{name:'Bar',...buttons};
   const draft=ui.editor={item,kind:main?'screens':'modules',original:JSON.stringify(item),
    placement:{panel:p.id,page:pg.id,slot:main?-1:0,previous:main?undefined:'m'},
    inlineKey:true,editMainButtons:main,moduleGroup:'actions',moduleSide:side,mainButtonSide:side};
   ui.ButtonFaces.setAction(ui.buttonActionDraft(),side,'on||');
   assert.equal(ui.designSettingsError(draft).message,'Kies een functie bij elke knopactie.');
   let attempts=0;
   ui.applyDesignEditor=()=>{attempts++;return false;};
   for(const tab of main?['lighting']:['display','lighting']){
    await ui.panelDesignAction({},'properties',tab);
    await ui.panelDesignAction({},'properties','actions');
    assert.match(ui.panelInspector(p,pg,true),/editing-on\|\|/);
   }
   await ui.panelDesignAction({},'gesture','double');
   assert.match(ui.panelInspector(p,pg,true),/summary class="object-plus"/);
   ui.numericTarget=()=>null;
   ui.redrawEditorAt=()=>{};
   await ui.panelDesignAction({dataset:{}},'choose-action','other');
   assert.equal(ui.ButtonFaces.action(ui.buttonActionDraft(),side,'double'),'other');
   ui.ButtonFaces.setAction(ui.buttonActionDraft(),side,'none','double');
   await ui.panelDesignAction({},'gesture','click');
   assert.match(ui.panelInspector(p,pg,true),/editing-on\|\|/);
   assert.equal(ui.editor,draft);
   assert.equal(attempts,0);
   await ui.panelDesignAction({},'collapse-key');
   assert.equal(attempts,1);
   assert.equal(ui.editor,draft);
   await ui.panelDesignAction({},'select','4');
   assert.equal(attempts,2);
   assert.equal(ui.editor,draft);
   ui.ButtonFaces.setAction(ui.buttonActionDraft(),side,'none');
   assert.equal(ui.designSettingsError(draft).message||'','');
  }
 });
 test(edition+' edits the chosen gesture in place without calling the workspace dialog',async()=>{
  const {ui,p,pg}=fixture();
  const original=ui.state.modules[0];
  original.actions=['none','none'];
  ui.openWithEditorCatalogue=(_,open)=>open();
  ui.prepareDesignDraft=()=>{ui.editor={item:structuredClone(original),kind:'modules'};};
  ui.editorRender=()=>assert.ok(ui.editor.inlineKey);
  ui.useCount=()=>[];
  ui.buttonActionEditor=(_,side,gesture)=>'inline-'+side+'-'+gesture;
  ui.moduleEditor=()=>ui.editor.moduleGroup;
  ui.inspectDesignKey(3);
  await ui.panelDesignAction({},'gesture','double');
  ui.NumericActions=require(file('numeric-actions'));
  ui.numericTarget=()=>null;
  ui.redrawEditorAt=()=>{};
  await ui.panelDesignAction({dataset:{}},'choose-action','other');
  assert.equal(ui.ButtonFaces.action(ui.buttonActionDraft(),1,'double'),'other');
  assert.match(ui.panelInspector(p,pg,true),/inline-1-double/);
  assert.equal(ui.editor.placement.slot,0);
  assert.equal(ui.editor.moduleSide,1);
  for(const tab of ['display','lighting']){
   await ui.panelDesignAction({},'properties',tab);
   assert.ok(ui.panelInspector(p,pg,true).includes('id="module-settings">'+tab));
  }
  await ui.panelDesignAction({},'cancel-key');
  assert.equal(ui.editor,null);
  assert.deepEqual(original.actions,['none','none']);
  assert.match(ui.panelInspector(p,pg,true),/Actie kiezen/);
 });
 test(edition+' keeps local key controls independent of the device catalogue',async()=>{
  for(const [command,value] of [['properties','lighting'],['properties','display'],['choose-action','mqtt'],['choose-action','toggle'],['choose-action','other']]){
   const {ui}=fixture();
   ui.inspectDesignKey(2);
   let count=0;
   ui.openWithEditorCatalogue=assert.fail;
   ui.editPanelPart=()=>count++;
   await ui.panelDesignAction({},command,value);
   assert.equal(count,1);
  }
 });
 test(edition+' uses the real layout for nine lights and does not mutate hardware or page state',()=>{
  const {ui,p,pg}=fixture();
  const saved=structuredClone(p);
  ui.lampOverviewPreview=(_,sample)=>String(sample.previewSheet);
  for(let bars=1;bars<=5;bars++){
   vm.runInContext(`panelDesign={mode:'sample',exercise:true,sheet:100,bars:${bars}}`,ui);
   const html=ui.panelSample(p,pg);
   const count=Math.ceil(9/Math.max(1,2*bars-2));
   assert.ok(html.includes('data-sheets="'+count+'"'));
   assert.ok(html.includes(count+' / '+count));
   assert.deepEqual(p,saved);
  }
 });
 test(edition+' simulates a PIN failure then resumes navigation only after the test code',()=>{
  const {ui,p,pg}=fixture();
  ui.state.pageTemplates.push({id:'pin',kind:'pin'});
  p.pinSettings={length:5};
  const output={},box={querySelectorAll:()=>[],querySelector:()=>output};
  let resumed;
  ui.$=()=>box;
  ui.modal=()=>{};
  ui.pinTemplatePreview=()=>'';
  ui.closeModal=()=>{};
  ui.testPreviewButton=(_,action)=>{resumed=action;};
  ui.testPanelPin({isConnected:true},p,pg,{page:'b',pin:{templateId:'pin'}},'page|b');
  const enter=code=>{for(const testDigit of code)box.onclick({target:{closest:()=>({dataset:{testDigit}})}});};
  enter('00000');
  assert.equal(output.textContent,'Probeer opnieuw');
  assert.equal(resumed,undefined);
  enter('12345');
  assert.equal(resumed,'page|b');
 });
 test(edition+' copies a side including alternate actions and layout without sharing nested objects',()=>{
  const {ui}=fixture();
  const from={left:'Example',top:'Legacy',doubleActions:['back','none'],buttonLayouts:[{objects:[{x:10}]},null]};
  const to={left:'Keep',topLabels:['Keep','Clear'],doubleActions:['next','none']};
  ui.copyButtonFields(from,0,to,1);
  assert.equal(to.right,'Example');
  assert.equal(to.topLabels[1],'Legacy');
  assert.deepEqual(to.doubleActions,['next','back']);
  assert.equal(to.left,'Keep');
  to.buttonLayouts[1].objects[0].x=0;
  assert.equal(from.buttonLayouts[0].objects[0].x,10);
 });
 test(edition+' keeps incident navigation editable without a button summary',()=>{
  const {ui,p,pg}=fixture();
  ui.state.pageTemplates.push({id:'alerts',kind:'incidents',name:'Alerts'},{id:'forecast',kind:'weather',name:'Forecast'});
  pg.templateId='alerts';
  pg.modules=[];
  pg.incidentCategories=['battery'];
  p.pages[1].templateId='forecast';
  pg.navigation={3:{page:'b',gesture:'click',templateButton:true}};
  vm.runInContext("panelDesign={mode:'edit',slot:2,face:'Recent'}",ui);
  const html=ui.panelInspector(p,pg,false);
  assert.doesNotMatch(html,/>Recent<|Vast in sjabloon/);
  for(const name of ['<summary>Naar pagina</summary>','Open pagina','Zolder'])assert.ok(html.includes(name),name);
  assert.doesNotMatch(html,/data-compose-gesture|Koppeling verwijderen/);
  assert.match(ui.panelObjectControls(),/compose-remove-link/);
 });
 test(edition+' stages incident categories, banner and automatic dismissal only for the edited page',()=>{
  const {ui,p,pg}=fixture();
  const model={id:'alerts',kind:'incidents',name:'Storingen',autoDismissDays:28};
  ui.state.pageTemplates.push(model);
  for(const item of p.pages)Object.assign(item,{templateId:model.id,screen:null,modules:[],incidentCategories:['homey:battery']});
  const settings={existing:pg,name:pg.name,incidentCategories:['homey:alarm'],incidentRecentHours:48,
   incidentBannerHours:null,incidentBannerMode:'urgent',autoDismissDays:14};
  ui.document.querySelector=()=>({staging:true});
  const before=structuredClone(ui.state);
  assert.throws(()=>ui.placeTemplatePage(p,model,{...settings,incidentCategories:[]}));
  assert.deepEqual(ui.state,before);
  ui.placeTemplatePage(p,model,settings);
  assert.equal(p.incidentBannerMode,'urgent');
  assert.equal(p.pages[0].incidentRecentHours,48);
  assert.deepEqual(p.pages[0].incidentCategories,['homey:alarm']);
  assert.equal(DevicePages.resolve(ui.state,p.pages[0].templateId).autoDismissDays,14);
  assert.equal(DevicePages.resolve(ui.state,p.pages[1].templateId).autoDismissDays,28);
  assert.deepEqual(p.pages[1].incidentCategories,['homey:battery']);
 });
 for(const order of ['button first','button last','button open'])test(edition+' isolates a shared incident button and preserves its settings: '+order,async()=>{
  const {ui,p,pg}=fixture();
  const model={id:'alerts',kind:'incidents',name:'Storingen',autoDismissDays:28};
  ui.state.pageTemplates.push(model);
  for(const entry of p.pages)Object.assign(entry,{templateId:model.id,modules:[],screen:null,incidentCategories:['homey:battery']});
  const listeners={},options={querySelector:()=>({})};
  const form={isConnected:true,addEventListener:(name,fn)=>{listeners[name]=fn;},
   elements:{namedItem:()=>({value:'14',valueAsNumber:14})},
   querySelector:q=>q==='[data-permanent-list]'?null:{addEventListener(){}}};
  Object.assign(ui,{page:()=>p.pages[0],bindInlinePageButton(){},FormData:class{
   getAll(){return ['homey:alarm'];}
   get(key){return {'recent-hours':'38','banner-hours':'',incidentBannerMode:'urgent','incident-dismiss-days':'14'}[key];}
  }});
  ui.document.querySelector=q=>q==='[data-compose-options]'?form:q==='[data-page-options]'?options:null;
  ui.bindDesignOptions();
  ui.editor={...ui.placedButtonEditor(p,pg,model,'style'),inlinePageButton:true};
  ui.editor.item.topLabels[0]='Alarmen';
  if(order==='button first')assert.ok(ui.saveDefaultButton(ui.editor.item));
  listeners.change();
  if(order==='button last')assert.ok(ui.saveDefaultButton(ui.editor.item));
  if(order!=='button open')ui.editor=null;
  assert.ok(await form.stagePanel());
  if(order==='button open'){
   assert.ok(ui.placementCurrent(ui.editor.placement));
   assert.ok(ui.saveDefaultButton(ui.editor.item));
  }
  const edited=DevicePages.resolve(ui.state,ui.page().templateId);
  assert.equal(edited.defaultButton.topLabels[0],'Alarmen');
  assert.equal(edited.autoDismissDays,14);
  assert.equal(ui.page().incidentRecentHours,38);
  assert.equal(p.incidentBannerMode,'urgent');
  assert.equal(p.pages[1].templateId,model.id);
  assert.equal(model.defaultButton,undefined);
  assert.equal(model.autoDismissDays,28);
 });
 test(edition+' fetches permanent dismissals only on the first expansion',()=>{
  const {ui,p,pg}=fixture();
  let listener,reads=0;
  const section={isConnected:true,open:false,addEventListener:(type,fn)=>{listener=fn;},removeEventListener:()=>{listener=null;}};
  const form={addEventListener(){},querySelector:()=>({closest:()=>section,addEventListener(){}})};
  ui.document.querySelector=()=>({querySelector:()=>form});
  ui.bindIncidentPermanentDismissals=target=>{assert.equal(target,p);reads++;};
  ui.openIncidentPlacement({},pg,p,assert.fail);
  assert.equal(reads,0);
  section.open=true;
  listener();
  assert.equal(reads,1);
  assert.equal(listener,null);
 });
 test(edition+' opens and focuses categories when adding an incident page',async()=>{
  const {ui,p,pg}=fixture();
  ui.newStudioUuid=require('node:crypto').randomUUID;
  await ui.panelDesignAction({},'add');
  const calls=[];
  const summary={focus:options=>calls.push(options.preventScroll),scrollIntoView:options=>calls.push(options.block)};
  ui.document.querySelector=selector=>selector==='.compose-inspector'?{
   querySelector:query=>query.includes('#place-incident-template')?summary:null,
   focus(){},getBoundingClientRect:()=>({top:-1}),scrollIntoView(){}
  }:null;
  ui.startModulePage({dataset:{value:'incidents'},isConnected:true},p,pg);
  const html=ui.panelInspector(p,pg,false);
  assert.match(html,/data-screen-section="incident-categories" open>\s*<summary>Storingscategorieën<\/summary>/);
  assert.equal(html.match(/data-screen-section="[^"]+" open/g).length,1);
  assert.deepEqual(calls,[true,'center']);
  assert.equal(p.pages.length,2);
 });
 test(edition+' groups incident sources under Settings and keeps other source tabs and appearance',async()=>{
  for(const [kind,label] of Object.entries({lamp:'Lampen',media:'Spelers',cover:'Raambekleding',heat:'Kamers',list:'Apparaten',detail:'Apparaten',energy:'Bronnen',weather:'Weerbron',charger:'Laadpaal',waste:'Afvalapp',incidents:'Storingen'})){
   const {ui,p,pg}=fixture();
   const model={id:'model',name:'Example',kind};
   ui.state.pageTemplates.push(model);
   pg.templateId=model.id;
   const hasReturn=['lamp','media','cover','heat','list','detail'].includes(kind);
   if(hasReturn)pg.returnPage='b';
   const html=()=>ui.panelInspector(p,pg,false);
   assert.equal(html().includes('name="return-page"'),hasReturn);
   assert.match(html(),/module-badge[\s\S]*Sjabloon/);
   if(kind==='charger'){
    assert.match(html(),/>Instellingen<[^]*>Weergave<[^]*data-page-options[^]*<summary>Algemeen<[^]*<summary>Paginaknop<[^]*data-inline-page-button[^]*<summary>Laadpaal<[^]*data-module-source/);
    assert.doesNotMatch(html(),/data-value="source"|data-compose-devices|data-compose-options|data-screen-section="source" open/);
   }else if(kind==='waste'){
    assert.match(html(),/>Instellingen<[^]*>Weergave<[^]*data-inline-page-button[^]*<summary>Afvalapp<[^]*data-waste-app[^]*<summary>Notificaties<[^]*waste-notification-days/);
    assert.doesNotMatch(html(),/data-value="source"|data-compose-devices/);
   }else if(kind==='incidents'){
    assert.doesNotMatch(html(),/data-screen-section="incident-categories" open/);
    assert.match(html(),/>Instellingen<[^]*>Weergave</);
    assert.doesNotMatch(html(),/>Storingen<\/button>|data-value="source"/);
    assert.match(html(),/<summary>Afmelden<[^]*incident-dismiss-days[^]*<summary>Storingscategorieën<[^]*name="category"[^]*<summary>Notificatie-instellingen<[^]*incidentBannerMode[^]*recent-hours[^]*banner-hours[^]*<summary>Permanente afmeldingen<[^]*data-permanent-list/);
    assert.equal(html().match(/<form/g).length,1);
   }else{
    assert.match(html(),new RegExp('>Instellingen</button>[\\s\\S]*>'+label+'</button>[\\s\\S]*>Weergave</button>'));
    assert.doesNotMatch(html(),/compose-gestures|compose-placed|data-compose-devices/);
    await ui.panelDesignAction({},'module-tab','source');
    assert.doesNotMatch(html(),/return-page/);
    assert.ok(html().includes('data-compose-devices="'+label+'"'));
   }
   await ui.panelDesignAction({},'module-tab','look');
   assert.doesNotMatch(html(),/data-screen-section="shortcut"|Paginaknop bewerken/);
   assert.doesNotMatch(html(),/data-screen-section="[^"]+" open/);
   if(DevicePages.templateAppearance(kind))assert.match(html(),/data-template-appearance data-module-sections/);
   assert.doesNotMatch(html(),/data-compose-devices/);
  }
 });
 test(edition+' reorders thermostat modes, removes a mode and restores automatic order',()=>{
  const {ui,p,pg}=fixture();
  const modes=['eco','cool','off'].map(value=>({value,label:value,source:'room|thermostat_mode'}));
  const room={name:'Room',modes};
  pg.devices=[room];
  const events={},buttons={},picker={selectedIndex:0};
  const grid={addEventListener:(type,fn)=>events[type]=fn,querySelector:()=>null};
  const controls=['auto','custom'].map(layoutChoice=>({dataset:{layoutChoice},setAttribute(){},
   addEventListener:(_,fn)=>buttons[layoutChoice]=fn}));
  const editor={querySelectorAll:()=>controls,querySelector:key=>key==='[data-layout-slots]'?grid:
   {closest:()=>({}),addEventListener(){}}};
  ui.bindHeatDetail({querySelector:key=>key==='select'?picker:editor},pg);
  buttons.custom();
  events.dragstart({target:{closest:()=>({dataset:{position:'1'}})},dataTransfer:{setData(){}}});
  events.drop({target:{closest:()=>({dataset:{position:'0'}})},preventDefault(){}});
  assert.deepEqual(Array.from(room.controls,m=>m.value),['cool','eco','off']);
  events.change({target:{matches:()=>true,dataset:{lampSlot:'1'},value:''}});
  assert.deepEqual(Array.from(room.controls,m=>m.value),['cool','off']);
  assert.equal(DevicePages.heatActions(room,p)[0],'heat-mode|room|thermostat_mode|cool');
  buttons.auto();
  assert.equal(room.controls,undefined);
 });
 for(const kind of ['cover','lamp','media','heat','weather','charger','incidents','waste','energy'])test(edition+' edits a '+kind+' page button in its own accordion and keeps the panel visible',async()=>{
  const {ui,p,pg}=fixture();
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const model={id:kind,kind,name:kind};
  ui.state.pageTemplates.push(model);
  Object.assign(pg,{templateId:model.id,returnPage:'b',screen:null,modules:[]});
  const html=()=>ui.panelInspector(p,pg,false);
  assert.match(html(),/data-compose-title[^]*<summary>Paginaknop<[^]*data-inline-page-button[^]*<summary>Terugkeerpagina</);
  assert.doesNotMatch(html(),/default-button-preview/);
  let toggle;
  const section={open:false,addEventListener:(type,fn)=>{if(type==='toggle')toggle=fn;}};
  const holder={isConnected:true,closest:()=>section,replaceChildren(){this.innerHTML='';}};
  const preview={};
  Object.assign(ui,{catalog:{},buttonLayoutChoice:()=>'Layout',fixedButtonLayoutSections:()=>[],
   freeButtonAddMenu:()=>'',freeButtonEditorCanvas:()=>'',miniScreenHTML:item=>item.topLabels[0],
   panelTestBar:()=>'',deviceHTML:()=>'Panel preview',panelPagesError:()=>'',persist(){},
   checkButtonActionInputs:()=>'',artworkError:()=>'',syncFixedButtonSelection(){},
   $:q=>q==='[data-page-button-preview]'?preview:null});
  ui.bindInlinePageButton(holder);
  section.open=true;
  toggle();
  assert.match(holder.innerHTML,/default-button-preview[^]*Thuis[^]*Indeling paginaknop/);
  assert.match(ui.panelDesignPreview(p,pg,false),/data-compose-canvas[^]*Panel preview/);
  assert.doesNotMatch(ui.panelDesignPreview(p,pg,false),/default-button-preview/);
  ui.editor.item.topLabels[0]='Zonwering';
  ui.refreshPanelKeyPreview();
  assert.match(preview.innerHTML,/Zonwering/);
  assert.match(html(),/data-screen-section="shortcut" open[^]*Zonwering/);
  if(kind==='charger'){
   // Clicking the next summary precedes the native close event on the page button.
   let click,loaded;
   const source={name:'screen-editor-module-settings',open:false,matches:()=>true};
   const root={addEventListener:(_,handler)=>{click=handler;},querySelector:()=>holder};
   ui.document.createElement=()=>({dataset:{},setAttribute(){}});
   ui.mountModuleSource=()=>{loaded=DevicePages.resolve(ui.state,pg.templateId);};
   ui.bindModuleSourceSection({closest:q=>q==='details'?source:root,querySelector:()=>null,replaceChildren(){}});
   await click({target:{closest:()=>({parentElement:source,textContent:'Laadpaal'})}});
   assert.equal(loaded.defaultButton.topLabels[0],'Zonwering');
   assert.equal(ui.editor,null);
  }
  section.open=false;
  toggle();
  assert.equal(ui.editor,null);
  assert.equal(holder.innerHTML,'');
  assert.equal(DevicePages.resolve(ui.state,pg.templateId).defaultButton.topLabels[0],'Zonwering');
  section.open=true;
  toggle();
  assert.equal(ui.editor.item.topLabels[0],'Zonwering');
  ui.editor.item.buttonLayouts[0]={type:5,objects:[{type:'text',text:'Voorbeeld'}]};
  ui.editor.defaultTab='objects';
  ui.screenObjectList=({elements})=>elements[0].text;
  ui.freeButtonEditorCanvas=()=>'<div data-free-canvas></div>';
  assert.match(html(),/data-free-canvas[^]*Objectenlijst[^]*data-default-section="objects" >Voorbeeld/);
 });
 for(const order of ['button first','button last','button open'])test(edition+' preserves media options and a private page button on a shared template: '+order,async()=>{
  const {ui,p,pg}=fixture();
  const model={id:'audio',kind:'media',name:'Media',volumeStep:3};
  ui.state.pageTemplates.push(model);
  for(const entry of p.pages)Object.assign(entry,{templateId:model.id,returnPage:'home',modules:[],screen:null,
   devices:[{id:'a|speaker_playing',name:'Audio',status:'a|speaker_playing',icon:'speaker',playingStatus:true,playback:true,actions:['toggle|a|speaker_playing',null,null,null,null,null,null]}]});
  p.pages.push({id:'home',name:'Start',enabled:true,modules:[],screen:null});
  const listeners={},actions={querySelector:()=>({})};
  const options={querySelector:()=>({})};
  const form={isConnected:true,addEventListener:(name,fn)=>{listeners[name]=fn;},
   elements:{namedItem:()=>({valueAsNumber:7})},querySelector:q=>q==='.compose-apply'?actions:{closest:()=>null}};
  vm.runInContext('panelSession={}',ui);
  Object.assign(ui,{panel:()=>ui.state.panels[0],page:()=>ui.panel().pages[0],persist(){},
   bindInlinePageButton(){}});
  ui.document.querySelector=q=>q==='[data-compose-options]'?form:q==='[data-page-options]'?options:null;
  ui.bindDesignOptions();
  ui.editor={...ui.placedButtonEditor(p,pg,model,'style'),inlinePageButton:true};
  ui.editor.item.topLabels[0]='Avond';
  listeners.input({target:{closest:selector=>selector.includes('[data-inline-page-button]')}});
  assert.equal(vm.runInContext('panelDesign.pending',ui),undefined);
  if(order==='button first')assert.ok(ui.saveDefaultButton(ui.editor.item));
  listeners.change();
  if(order==='button last')assert.ok(ui.saveDefaultButton(ui.editor.item));
  if(order!=='button open')ui.editor=null;
  assert.ok(await form.stagePanel());
  if(order==='button open'){
   assert.ok(ui.placementCurrent(ui.editor.placement));
   assert.ok(ui.saveDefaultButton(ui.editor.item));
  }
  const edited=DevicePages.resolve(ui.state,ui.page().templateId);
  assert.notEqual(edited.id,model.id);
  assert.equal(edited.volumeStep,7);
  assert.equal(edited.defaultButton.topLabels[0],'Avond');
  assert.equal(ui.panel().pages[1].templateId,model.id);
  assert.equal(model.defaultButton,undefined);
  assert.equal(model.volumeStep,3);
 });
 for(const order of ['button first','button last','button open'])test(edition+' preserves lamp options and a private page button on a shared template: '+order,async()=>{
  const {ui,p,pg}=fixture();
  const model={id:'lights',kind:'lamp',name:'Lampen',overview:'status',lampPress:'detail',fields:[],controls:DevicePages.defaultLampControls};
  ui.state.pageTemplates.push(model);
  for(const entry of p.pages)Object.assign(entry,{templateId:model.id,returnPage:'home',modules:[],screen:null,
   devices:[{id:'a|onoff',name:'Lamp',status:'a|onoff',actions:['toggle|a|onoff',null,null,null,null]}]});
  p.pages.push({id:'home',name:'Start',enabled:true,modules:[],screen:null});
  const listeners={},actions={querySelector:()=>({})};
  const options={querySelector:()=>({})};
  const form={isConnected:true,addEventListener:(name,fn)=>{listeners[name]=fn;},
   closest:()=>null,elements:{namedItem:name=>name==='lamp-overview'?{value:'level'}:null},
   querySelector:q=>q==='.compose-apply'?actions:{closest:()=>null,
    value:q.includes('triple')?'hueUp':q.includes('longpress')?'dim':q.includes('double')?'toggle':'detail'}};
  vm.runInContext('panelSession={}',ui);
  Object.assign(ui,{panel:()=>ui.state.panels[0],page:()=>ui.panel().pages[0],persist(){},
   bindInlinePageButton(){},bindLampLayout:()=>({draw(){},read:()=>null})});
  ui.document.querySelector=q=>q==='[data-compose-options]'?form:q==='[data-page-options]'?options:null;
  ui.bindDesignOptions();
  ui.editor={...ui.placedButtonEditor(p,pg,model,'style'),inlinePageButton:true};
  ui.editor.item.topLabels[0]='Avond';
  listeners.input({target:{closest:selector=>selector.includes('[data-inline-page-button]')}});
  assert.equal(vm.runInContext('panelDesign.pending',ui),undefined);
  if(order==='button first')assert.ok(ui.saveDefaultButton(ui.editor.item));
  listeners.change();
  if(order==='button last')assert.ok(ui.saveDefaultButton(ui.editor.item));
  if(order!=='button open')ui.editor=null;
  assert.ok(await form.stagePanel());
  if(order==='button open'){
   assert.ok(ui.placementCurrent(ui.editor.placement));
   assert.ok(ui.saveDefaultButton(ui.editor.item));
  }
  const edited=DevicePages.resolve(ui.state,ui.page().templateId);
  assert.notEqual(edited.id,model.id);
  assert.equal(edited.overview,'level');
  assert.equal(model.overview,'status');
  assert.deepEqual([...edited.lampGestures],['detail','toggle','hueUp','dim']);
  assert.equal(edited.defaultButton.topLabels[0],'Avond');
  assert.equal(ui.panel().pages[1].templateId,model.id);
  assert.equal(model.defaultButton,undefined);
  assert.equal(model.lampGestures,undefined);
  assert.equal(model.lampPress,'detail');
 });
 for(const kind of ['list','detail'])test(edition+' edits the '+kind+' shortcut inline with the panel visible',async()=>{
  const {ui,p,pg}=fixture();
  const model={id:'legacy',kind,name:'Lijst'};
  pg.templateId=model.id;
  ui.state.pageTemplates.push(model);
  model.defaultButton=structuredClone(ui.defaultButtonDraft(pg,model));
  model.defaultButton.topLabels[0]='Zonwering';
  const before=structuredClone(ui.state);
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  ui.moduleEditor=ui.buttonLayoutChoice=ui.miniScreenHTML=()=>'';
  const section=expandPageButton(ui);
  assert.equal(ui.editor.item.topLabels[0],'Zonwering');
  assert.match(ui.panelInspector(p,pg,false),/data-inline-page-button[^]*data-page-button-preview/);
  assert.doesNotMatch(ui.panelDesignPreview(p,pg,false),/default-button-preview|compose-close-settings|inert/);
  section.open=false;
  section.toggle();
  assert.equal(ui.editor,null);
  assert.deepEqual(ui.state,before);
 });
 test(edition+' saves the fallback on just the selected page and rejects invalid destinations',()=>{
  const {ui,p,pg}=fixture();
  pg.returnPage='b';
  p.pages.push({...pg,id:'c'});
  const select={isConnected:true,value:'c'};
  let marks=0;
  ui.mark=()=>marks++;
  ui.panelPagesError=(_,next)=>next.pages[0].returnPage==='c'?null:'invalid';
  ui.toast=message=>assert.equal(message,'invalid');
  ui.bindReturnPage(select,p,pg);
  select.onchange();
  assert.equal(pg.returnPage,'c');
  assert.equal(p.pages[2].returnPage,'b');
  select.value='a';
  select.onchange();
  assert.equal(select.value,'c');
  assert.equal(marks,1);
 });
 test(edition+' shares the lamp layout and tile fields without exposing gesture settings',async()=>{
  const {ui,p,pg}=fixture();
  const lamp={id:'a|onoff',name:'Staande lamp',status:'a|onoff',level:'a|dim',actions:['toggle|a|onoff',null,null,null,null]};
  const model={id:'lights',kind:'lamp',name:'Lampen',overview:'status',lampPress:'detail',fields:[],controls:DevicePages.defaultLampControls};
  ui.state.pageTemplates.push(model);
  Object.assign(pg,{templateId:model.id,screen:null,modules:[],devices:[lamp]});
  ui.inspectDesignKey(2,lamp.name,lamp.id);
  const html=()=>ui.panelInspector(p,pg,false);
  assert.match(html(),/data-compose-devices="Lampen"/);
  pg.returnPage='b';
  await ui.panelDesignAction({},'module-tab','actions');
  ui.panelDesignChange({hasAttribute:key=>key==='data-compose-title',value:'Leeshoek'});
  assert.equal(pg.name,'Leeshoek');
  assert.equal(model.name,'Lampen');
  assert.doesNotMatch(html(),/Staande lamp|Linkerknop|Rechterknop|Vast in sjabloon|module-assignments|compose-result|data-screen-section="[^"]+" open/);
  for(const text of ['Terugkeerpagina','Knopacties','Detailpagina'])assert.ok(html().includes('<summary>'+text+'</summary>'),text);
  ui.inspectTemplateButton(2,lamp.name,lamp.id,{target:{closest:()=>true}});
  assert.match(html(),/data-compose-devices="Lampen"/);
  await ui.panelDesignAction({},'module-tab','actions');
  assert.match(html(),/data-compose-title[^>]*value="Leeshoek"/);
  for(const text of ['Detailpagina','data-lamp-press="triple"','Actieve functie bij pagina openen','data-layout-slots'])assert.ok(html().includes(text),text);
  assert.doesNotMatch(html(),/compose-gestures|data-action="compose-device"/);
  assert.equal(ui.moduleKeySummary(p,pg,model,ui.panelPart(p,pg,2),lamp,'double'),'Aan / uit');
  assert.equal(ui.moduleKeySummary(p,pg,model,ui.panelPart(p,pg,2),lamp,'longpress'),'Dimmen');
  assert.match(html(),/data-screen-section="overview"[^]*<summary>Verlichtingswaarde op de tegel<\/summary>[^]*name="lamp-overview"[^]*Dimniveau/);
  assert.equal(html().match(/name="lamp-overview"/g).length,1);
  await ui.panelDesignAction({},'module-tab','look');
  assert.doesNotMatch(html(),/lamp-overview|<summary>Weergave<\/summary>/);
  assert.match(html(),/data-template-appearance/);
  ui.capabilityFor=({source})=>({value:source===lamp.level?0.43:true});
  const reading=(compact=false,live=false)=>ui.lampOverviewRoom(lamp,ui.previewDeviceTemplate(p,pg,compact,live).overview).reading;
  assert.equal(reading(),'Aan');
  vm.runInContext("panelDesign.pending={original:state.pageTemplates[0],values:{...state.pageTemplates[0],overview:'level'}}",ui);
  assert.equal(reading(),'43%');
  assert.equal(reading(true),'Aan');
  assert.equal(reading(false,true),'Aan');
  assert.equal(model.overview,'status');
  vm.runInContext("delete panelDesign.pending",ui);
  assert.equal(reading(),'Aan');
  assert.equal(model.lampPress,'detail');
 });
 test(edition+' opens colours and icons without the full template dialog',()=>{
  const {ui}=fixture();
  Object.assign(ui,{ColorPalette:require(file('color-palette')),paletteColorName:c=>c.name,
   palettePickerField:(label,attrs)=>attrs,iconImage:()=>''});
  for(const value of ['lamp','media','heat','cover','energy']){
   const group={addEventListener(){},hasAttribute:()=>true,querySelector:()=>null};
   const form={hasAttribute:()=>true,elements:{namedItem:()=>({value,addEventListener(){}})},
    querySelector:q=>q==='[data-template-appearance]'?group:null};
   ui.bindPageTemplateAppearance(form,{kind:value});
   assert.match(group.innerHTML,/data-appearance-color="background"/);
   assert.match(group.innerHTML,/data-appearance-icon=/);
   if(value==='energy'){
    const rows=[...group.innerHTML.matchAll(/<div class="battery-level-row">([^]*?)<\/div>/g)];
    assert.equal(rows.length,3);
    for(const [index,[key,percent]] of DevicePages.batteryLevelStops.entries()){
     assert.ok(rows[index][1].includes('data-battery-threshold="'+key+'At" value="'+percent+'"'));
     assert.ok(rows[index][1].includes('data-appearance-color="'+key+'"'));
    }
   }
   if(value==='cover')assert.match(group.innerHTML,/data-screen-section="icons"[^]*data-cover-icon-group/);
   assert.doesNotMatch(group.innerHTML,/data-reset-appearance>/);
  }
 });
 // Exercise every icon exposed by the appearance editor, including light sockets.
 const iconKinds=Object.keys(DevicePages.appearanceColors).filter(kind=>DevicePages.appearanceIconFields(kind).length);
 for(const type of [...iconKinds,'socket'])test(edition+' previews and resets all '+type+' icons without leaving Appearance',()=>{
  const {ui,p,pg}=fixture();
  const model={id:'template',kind:type==='socket'?'lamp':type,name:type};
  if(type==='socket')model.deviceType='socket';
  const keys=DevicePages.appearanceIconFields(model.kind);
  pg.templateId=model.id;
  ui.state.pageTemplates.push(model);
  const canvas={},events={},controls={};
  const group={isConnected:true,addEventListener:(name,fn)=>{controls[name]=fn;},querySelector:()=>null};
  const form={hasAttribute:()=>true,elements:{namedItem:()=>({value:model.kind,addEventListener(){}})},
   addEventListener:(name,fn)=>{events[name]=fn;},dispatchEvent:event=>events[event.type](event),
   querySelectorAll:()=>[],closest:()=>({querySelector:()=>canvas}),querySelector:q=>q==='[data-template-appearance]'?group:
    q==='.compose-apply'?{querySelector:()=>({})}:null};
  ui.document.querySelector=q=>q==='[data-compose-options]'?form:null;
  Object.assign(ui,{Event,WasteTemplates:require(file('waste-templates')),WeatherTemplates:require(file('weather-templates')),
   ColorPalette:require(file('color-palette')),paletteColorName:c=>c.name,
   palettePickerField:()=>'',openIconPicker:(_,choose)=>choose('snow'),mountDesignKeys(){},
   // Read the same draft and icon defaults as the page being refreshed.
   deviceHTML:()=>{
    const draft=ui.previewDeviceTemplate(p,pg,false,false);
    const style=DevicePages.templateStyle(draft,ui.state);
    if(model.kind==='energy'||model.kind==='charger')return keys.map(key=>style[model.kind+'Faces'][key].icon);
    if(model.kind==='car')return keys.map(key=>draft.appearance?.[key]||DevicePages.car.icons[key].icon);
    if(model.kind==='weather')return keys.map(key=>draft.appearance?.[key]||
     ui.WeatherTemplates.pageControls.find(tab=>tab.id+'Icon'===key)?.icon||key.slice(key.indexOf('-')+1));
    if(model.kind==='heat')return keys.map(key=>style[key]);
    if(model.kind==='lamp')return [style.icon,...[true,false].map(on=>DevicePages.lampOverviewIcon(on,style).icon)];
    return keys.map(key=>style[key]);
   }});
  vm.runInContext("panelDesign={mode:'edit',moduleTab:'look',slot:-1}",ui);
  ui.bindDesignOptions();
  const original=ui.deviceHTML();
  if(type==='heat')ui.iconImage=(id,color)=>`<img data-ink="${color}" data-icon="${id}">`;
  for(const [index,key] of keys.entries()){
   if(type==='car'&&index===0){
    assert.match(group.innerHTML,/>Overzicht<[^]*>Laaddetails<[^]*>Knoppen</);
    assert.equal(group.innerHTML.match(/data-appearance-icon=/g).length,12);
   }
   if(type==='weather'&&index===0){
    assert.doesNotMatch(group.innerHTML,/data-cover-icon-group/);
    assert.match(group.innerHTML,/>Meetwaarden<[^]*>Knoppen<[^]*>Weerbeeld</);
    assert.deepEqual([...group.innerHTML.matchAll(/data-appearance-icon="([^"]+)"/g)].map(match=>match[1]).sort(),[...keys].sort());
   }
   if(['cover','media','heat'].includes(type)){
    const entry=DevicePages[type+'IconGroups'].find(group=>group.fields.some(field=>field.key===key));
    controls.change({target:{dataset:{coverIconGroup:''},value:entry.type}});
    assert.ok(group.innerHTML.includes('value="'+entry.type+'" selected'));
   }
   assert.ok(group.innerHTML.includes('data-appearance-icon="'+key+'"'));
   if(type==='heat'&&['coolingIcon','coolModeIcon','heatingIcon'].includes(key)){
    const ink=key==='heatingIcon'?'#FF654F':'#FFFFFF';
    assert.match(group.innerHTML,new RegExp('data-appearance-icon="'+key+'"[^>]*>\\s*<img data-ink="'+ink+'"'));
   }
   const click=reset=>controls.click({target:{closest:q=>q.includes('reset')===reset?
    {dataset:{appearanceIcon:key,resetAppearanceIcon:key}}:null}});
   click(false);
   assert.deepEqual(canvas.innerHTML,original.map((icon,i)=>i===index?'snow':icon));
   click(true);
   assert.deepEqual(canvas.innerHTML,original);
   assert.equal(model.appearance,undefined);
  }
 });
 test(edition+' stages one shared gesture set from the first customized covering without changing the saved design',()=>{
  const {ui,p,pg}=fixture();
  const model={kind:'cover',name:'Raambekleding',id:'cover'};
  ui.state.pageTemplates.push(model);
  const choices=['detail','toggle','open','none'];
  const devices=['a','b','c'].map(id=>({id,coverType:'blind',actions:['open','close',null,null]}));
  devices[1].coverPress=choices;
  devices[2].coverPress=['detail','toggle','close','none'];
  Object.assign(pg,{templateId:model.id,screen:null,devices});
  let changes=0;
  Object.assign(ui,{panelId:p.id,lastSavedRevision:0,mark(){changes++;}});
  ui.trackPanelSession();
  ui.trackPanelSession();
  assert.equal(changes,1);
  for(const device of devices)assert.deepEqual(device.coverPress,choices);
  assert.equal(ui.retainCoverActions(devices,[],pg),false);
  const original=vm.runInContext('panelSession.baseline.panels[0].pages[0].devices',ui);
  assert.equal(original[0].coverPress,undefined);
  assert.equal(original[2].coverPress[2],'close');
 });
 test(edition+' shows actual detail tests without reusing the overview action or sending a selection',async()=>{
  const {ui,p,pg}=fixture();
  const level='a|windowcoverings_set';
  const actions=[100,0,50,null].map(value=>value==null?null:'set|'+level+'|'+value);
  ui.state.pageTemplates.push({kind:'cover',name:'Raambekleding',id:'cover'});
  Object.assign(p,{count:3,barSlots:[1,2,3]});
  Object.assign(pg,{templateId:'cover',devices:[{id:'a',level,status:level,coverType:'shutter',actions}]});
  Object.assign(ui,{catalog:{devices:[]},studioLanguage:'nl',activePreviewSubview:()=>false});
  vm.runInContext("panelDesign={mode:'edit',testPage:'a',slot:2};devicePagePreviewState={id:'p:a',selected:'a'}",ui);
  const cursor=ui.coverDetailCursor(p,pg);
  assert.match(ui.panelDesignPreview(p,pg,false),/Knoptesten · Kies een knop/);
  const calls=[];
  ui.testTemplateDeviceCommand=(_,device,step)=>calls.push(step);
  ui.panelKeyNodes=()=>[];
  for(const [key,label] of [[5,'Kwart open (25%)'],[6,'Half open (50%)'],[7,'Driekwart open (75%)'],[3,'Open'],[4,'Dicht']]){
   const node={dataset:{value:'cover-control:'+key},getAttribute:()=>label};
   ui.selectCoverTestKey({},p,pg,node,cursor);
   assert.ok(ui.panelTestBar(p,pg).includes('Knoptesten · 1× indrukken · '+label));
   assert.equal(ui.selectedKeyTest(p,pg,'double',[]),undefined);
   if(key>4)assert.equal(ui.selectedKeyTest(p,pg,'longpress',[]),undefined);
   else await ui.testSelectedKey(p,pg,'longpress',{isConnected:true});
  }
  assert.deepEqual(calls,['adjust|'+level+'|5','adjust|'+level+'|-5']);
  pg.coverLayout={slots:['threeQuarter',null,'half','close','open']};
  cursor.testKey={device:'a',action:'cover-control:3'};
  assert.equal(ui.selectedKeyTest(p,pg,'longpress',[]),undefined);
  assert.match(ui.panelTestBar(p,pg),/Driekwart open/);
  cursor.testKey.action='cover-control:7';
  assert.equal(ui.selectedKeyTest(p,pg,'longpress',[]).step,'adjust|'+level+'|5');
 });
 test(edition+' repeats fixed position steps only while the same key is held',async()=>{
  const {ui}=fixture(),commands=[],button={isConnected:true};
  const device={coverType:'shutter',level:'a|windowcoverings_set',actions:['open','close','set|a|windowcoverings_set|50',null]};
  let repeat;
  Object.assign(ui,{performance:{now:()=>100},clearTimeout,clearInterval,setInterval:fn=>{repeat=fn;return 77;},
   testTemplateDeviceCommand:async(_,item,command)=>commands.push(command)});
  for(const direction of ['open','close']){
   device.coverPress=['detail','toggle','none',direction];
   for(let press=0;press<2;press++){
    ui.beginCoverPreviewHold({button,device,key:'fixed'},4,true);
    await new Promise(done=>setImmediate(done));
    await repeat();
    ui.endOverviewPreviewHold({pointerId:4,type:'pointercancel'});
    await repeat();
   }
   assert.deepEqual(commands.splice(0),Array(4).fill('adjust|'+device.level+'|'+(direction==='open'?5:-5)));
  }
 });
 test(edition+' releases fixed covering holds without reversing or sending an endpoint click',async()=>{
  const {ui,p,pg}=fixture();
  ui.state.pageTemplates.push({kind:'cover',name:'Raambekleding',id:'cover'});
  const device={id:'a|state',status:'a|state',name:'A',coverType:'blind',actions:['open','close',null,'cover|a|state|idle']};
  Object.assign(pg,{templateId:'cover',screen:null,devices:[device],returnPage:'b'});
  ui.inspectDesignKey(2,'A',device.id);
  const commands=[],button={isConnected:true};
  let now=0;
  Object.assign(ui,{performance:{now:()=>now},clearTimeout,clearInterval,
   testTemplateDeviceCommand:async(_,item,command)=>commands.push(command)});
  for(const direction of ['open','close']){
   ui.changeCoverAction({dataset:{coverPress:'longpress'},value:direction});
   assert.equal(ui.panelTestBar(p,pg).match(/data-cover-hold-test/g)?.length,1);
   for(let press=0;press<2;press++){
    ui.beginCoverPreviewHold({button,device,key:'fixed'},4,true);
    ui.endOverviewPreviewHold({pointerId:4});
    ui.endOverviewPreviewHold({pointerId:4});
    await ui.testSelectedKey(p,pg,'longpress',button);
    await new Promise(done=>setImmediate(done));
    now+=100;
   }
   assert.deepEqual(commands.splice(0),[direction,device.actions[3],direction,device.actions[3]]);
  }
 });
 test(edition+' shares covering actions across the page and stops a held test even after redraw',async()=>{
  const {ui,p,pg}=fixture();
  const model={kind:'cover',name:'Raambekleding',id:'cover'};
  ui.state.pageTemplates.push(model);
  const blind={id:'a|state',status:'a|state',name:'A',coverType:'blind',actions:['open','close',null,'cover|a|state|idle']};
  const shade={...blind,id:'b|state',name:'B',actions:['open','close',null,'cover|b|state|idle']};
  Object.assign(pg,{templateId:model.id,screen:null,devices:[blind,shade],returnPage:'b'});
  assert.match(ui.panelInspector(p,pg,false),/Knopacties/);
  ui.inspectDesignKey(2,'A',blind.id);
  await ui.panelDesignAction({},'module-tab','actions');
  const html=ui.panelInspector(p,pg,false);
  assert.match(html,/Knopacties[^]*1× indrukken[^]*2× indrukken[^]*3× indrukken[^]*Lang indrukken/);
  assert.equal(html.match(/data-cover-press=/g).length,4);
  assert.match(html,/Detailpagina[^]*data-cover-layout[^]*Zelf samenstellen[^]*data-layout-slots/);
  assert.doesNotMatch(html,/<strong>A<\/strong>/);
  assert.equal(html.match(/Openen \/ sluiten \(tot loslaten\)/g).length,1);
  assert.match(ui.panelTestBar(p,pg),/1× indrukken · Detailpagina[^]*2× indrukken · Openen \/ sluiten/);
  const set=(coverPress,value)=>ui.changeCoverAction({dataset:{coverPress},value});
  set('triple','move');
  assert.equal(blind.coverPress,undefined);
  set('triple','close');
  set('longpress','move');
  assert.match(ui.panelTestBar(p,pg),/3× indrukken · Sluiten[^]*Openen \/ sluiten \(tot loslaten\)/);
  const ordered=[{...shade},{...blind,coverPress:undefined}];
  ui.retainCoverActions(ordered,[],pg);
  assert.deepEqual(ordered[1].coverPress,['detail','toggle','close','move']);
  assert.deepEqual(ordered[0].coverPress,blind.coverPress);
  assert.deepEqual(shade.coverPress,blind.coverPress);
  const added={...shade,id:'c',coverPress:undefined};
  const group={id:'g',members:[blind.id,added.id]};
  ui.retainCoverActions([...ordered,added],[group],pg);
  assert.deepEqual(group.coverPress,blind.coverPress);
  assert.deepEqual(added.coverPress,blind.coverPress);
  added.actions=['open','close',null,null];
  ui.retainCoverActions([...ordered,added],[group],pg);
  for(const entry of [...ordered,added,group])assert.deepEqual(entry.coverPress,['detail','toggle','close','none']);
  const commands=[],button={isConnected:true};
  let now=0;
  Object.assign(ui,{performance:{now:()=>now},clearTimeout,clearInterval,capabilityFor:()=>({value:'open'}),
   testTemplateDeviceCommand:async(_,device,command)=>commands.push(command)});
  for(const time of [0,999,2000]){
   now=time;
   button.isConnected=true;
   ui.beginCoverPreviewHold({button,device:blind,key:'a'},4,true);
   button.isConnected=false;
   ui.endOverviewPreviewHold({pointerId:4});
   ui.endOverviewPreviewHold({pointerId:4});
   await new Promise(done=>setImmediate(done));
  }
  assert.deepEqual(commands,['close',blind.actions[3],'open',blind.actions[3],'close',blind.actions[3]]);
  const positionOnly={...blind,level:'a|windowcoverings_set',actions:['open','close','set|a|windowcoverings_set|50',null]};
  let level=.25,repeat;
  Object.assign(ui,{capabilityFor:()=>({value:level}),setInterval:fn=>{repeat=fn;return 77;}});
  commands.length=0;
  for(const [time,value] of [[4000,.25],[5000,.25],[6001,.75],[8000,.5]]){
   now=time;level=value;button.isConnected=true;
   ui.beginCoverPreviewHold({button,device:positionOnly,key:'steps'},4,true);
   await new Promise(done=>setImmediate(done));
   repeat();
   ui.endOverviewPreviewHold({pointerId:4});
   repeat();
  }
  assert.deepEqual(commands.map(action=>action.split('|').at(-1)),['5','5','-5','-5','-5','-5','-5','-5']);
  positionOnly.coverClosedAtZero=false;
  assert.equal(ui.coverPreviewDirection(positionOnly,true),'close');
  level=.8;
  assert.equal(ui.coverPreviewDirection(positionOnly,true),'open');
  shade.actions[3]=null;
  ui.retainCoverActions(pg.devices,[],pg);
  ui.inspectDesignKey(3,'B',shade.id);
  await ui.panelDesignAction({},'module-tab','actions');
  assert.doesNotMatch(ui.panelInspector(p,pg,false),/Openen \/ sluiten \(tot loslaten\)/);
  assert.deepEqual(shade.coverPress,['detail','toggle','close','none']);
  assert.deepEqual(blind.coverPress,shade.coverPress);
  Object.assign(shade,{coverType:'shutter',id:'b|windowcoverings_state'});
  ui.catalog={devices:[{id:'b',name:'B',class:'shutter',capabilities:[
   {id:'windowcoverings_state',getable:true,setable:true,values:['up','down','idle'].map(id=>({id}))}
  ]}]};
  ui.inspectDesignKey(3,'B',shade.id);
  await ui.panelDesignAction({},'module-tab','actions');
  assert.match(ui.panelInspector(p,pg,false),/Openen \/ sluiten \(tot loslaten\)/);
  assert.equal(shade.actions[3],null);
  set('longpress','move');
  assert.equal(shade.actions[3],'cover|b|windowcoverings_state|idle');
  assert.equal(shade.coverPress[3],'move');
 });
 test(edition+' separates waste app and notifications from the display size',()=>{
  const {ui}=fixture();
  ui.WasteTemplates=require(file('waste-templates'));
  ui.catalog={homey:true};
  const item={kind:'waste',device:'studio-waste-homey:test',notificationDays:'both',largeText:true};
  const choices=[{id:item.device,name:'Test'}];
  const source=ui.wasteSourceFields(item,choices,true,true);
  assert.match(source,/<summary>Afvalapp<[^]*name="waste-device"[^]*<summary>Notificaties<[^]*name="waste-notification-days"[^]*value="both" selected/);
  assert.doesNotMatch(source,/waste-large-text/);
  assert.match(ui.wasteSourceFields(item,[],true,false),/Installeer en configureer eerst een afvalapp/);
  assert.match(ui.wasteSourceFields(item,choices,null,true),/name="waste-large-text" checked/);
  const look=ui.moduleOptionSections(item,[],false);
  assert.match(look,/<summary>Tekst- en icoongrootte<[^]*name="waste-large-text" checked[^]*data-template-appearance/);
  assert.doesNotMatch(look,/waste-device|waste-notification-days/);
  assert.match(look,/<summary>Notificaties<[^]*data-waste-color="gft"[^]*data-waste-color="trees"/);
  assert.equal(look.match(/data-waste-color=/g).length,9);
 });
 for(const [kind,key,name,value] of [['cover','overview','cover-overview','status'],['waste','largeText','waste-large-text',true],
  ['waste','largeText','waste-large-text',false]])test(edition+' previews '+name+' '+value+' and saves only the edited page',async()=>{
  const {ui,p,pg}=fixture();
  const model={id:kind,kind,name:kind};
  if(kind==='waste')Object.assign(model,{device:'studio-waste-homey:test',notificationDays:'both',...(value?{}:{largeText:true})});
  const initial=model[key];
  ui.state.pageTemplates.push(model);
  for(const entry of p.pages)entry.templateId=model.id;
  const canvas={},listeners={},select={value,checked:value,tagName:kind==='cover'?'SELECT':'INPUT',closest:()=>null};
  const fields={kind:{value:kind,addEventListener(){}},[name]:select};
  const nodes={'[data-template-appearance]':{addEventListener(){}},'.compose-apply':{querySelector:()=>({})},'button[type=submit]':{}};
  const form={isConnected:true,hasAttribute:()=>true,addEventListener:(name,fn)=>{listeners[name]=fn;},
   querySelectorAll:()=>[{dataset:{wasteColor:'pmd'},value:'violet'}],
   elements:{namedItem:name=>fields[name]},closest:()=>({querySelector:()=>canvas}),querySelector:q=>nodes[q]};
  ui.document.querySelector=q=>q==='[data-compose-options]'?form:null;
  ui.trackPanelSession=()=>{};
  ui.mountDesignKeys=()=>{};
  ui.deviceHTML=()=>ui.previewDeviceTemplate(p,pg,false,false)[key]??false;
  ui.panelPagesError=()=>null;
  ui.persist=()=>{};
  ui.queueSave=async()=>{};
  vm.runInContext("panelDesign={mode:'edit',moduleTab:'look',slot:-1}",ui);
  Object.assign(ui,{WasteTemplates:require(file('waste-templates')),ColorPalette:require(file('color-palette')),paletteColorName:c=>c.name,palettePickerField:()=>''});
  ui.bindDesignOptions();
  listeners.change({target:select,type:'change'});
  assert.equal(canvas.innerHTML,value);
  assert.equal(model[key],initial);
  assert.equal(await form.stagePanel(),true);
  const saved=JSON.parse(JSON.stringify(ui.state));
  const [first,other]=saved.panels[0].pages;
  assert.equal(DevicePages.resolve(saved,first.templateId)[key],value||undefined);
  if(kind==='waste'){
   assert.equal(DevicePages.resolve(saved,first.templateId).notificationDays,'both');
   assert.deepEqual(DevicePages.resolve(saved,first.templateId).notificationColors,{pmd:'violet'});
  }
  assert.equal(DevicePages.resolve(saved,other.templateId)[key],initial);
 });
 test(edition+' stages page options until save and keeps the original on cancel',async()=>{
  const {ui,pg}=fixture();
  const model={id:'music',kind:'media',name:'Audio',volumeStep:3};
  ui.state.pageTemplates.push(model);
  pg.templateId=model.id;
  const actions={querySelector:()=>({})},listeners={},button={};
  const form={isConnected:true,addEventListener:(name,fn)=>{listeners[name]=fn;},
   elements:{namedItem:()=>({value:'7',valueAsNumber:7})},
   querySelector:q=>q==='.compose-look'?null:q==='.compose-apply'?actions:button};
  ui.document.querySelector=q=>q==='[data-compose-options]'?form:null;
  let saved;
  ui.saveTemplateForm=async value=>{saved=value;return true;};
  ui.bindDesignOptions();
  assert.ok(actions.hidden);
  listeners.input();
  assert.equal(actions.hidden,false);
  const event={preventDefault(){}};
  form.onreset(event);
  ui.bindDesignOptions();
  assert.ok(actions.hidden);
  assert.equal(saved,undefined);
  listeners.change();
  // Navigation must still stage the pending option when the preview hides the footer.
  actions.hidden=true;
  assert.equal(await form.stagePanel(),true);
  assert.equal(saved.volumeStep,7);
  assert.equal(model.volumeStep,3);
 });
 test(edition+' keeps the player, actual step and gesture-specific actions together',async()=>{
  const {ui,p,pg}=fixture();
  const player={id:'room',name:'Keuken',status:'room|speaker_playing',playback:true,level:'room|volume_set',
   actions:['toggle|room|speaker_playing',null,null,null,null,'adjust|room|volume_set|-5','adjust|room|volume_set|5']};
  const template={id:'music',kind:'media',name:'Audio',volumeStep:3};
  ui.state.pageTemplates.push(template);
  Object.assign(pg,{templateId:template.id,modules:[],devices:[player]});
  ui.inspectDesignKey(2,player.name,player.id);
  const html=()=>ui.panelInspector(p,pg,false);
  assert.match(html(),/data-compose-devices="Spelers"/);
  assert.equal(vm.runInContext('panelDesign.deviceId',ui),player.id);
  await ui.panelDesignAction({},'module-tab','actions');
  assert.match(html(),/Standaard volumestap/);
  assert.doesNotMatch(html(),/Keuken/);
  assert.match(html(),/Knopacties[^]*data-media-press="longpress"[^]*Detailpagina[^]*data-media-layout/);
  assert.doesNotMatch(html(),/compose-gestures/);
  for(const [gesture,expected] of [['double','Afspelen / pauzeren'],['triple','Geen actie'],['longpress','Volume afwisselend zachter en harder']])
   assert.equal(ui.moduleKeySummary(p,pg,template,ui.panelPart(p,pg,2),player,gesture),expected);
  assert.match(html(),/binnen één seconde opnieuw ingedrukt/);
  assert.equal(template.volumeStep,3);
  assert.equal(DevicePages.mediaVolumeStep(player),5);
 });
 test(edition+' starts on the assigned gesture and keeps inspecting separate from moving a link',async()=>{
  const {ui,pg}=fixture();
  pg.navigation={3:{page:'b',gesture:'triple'}};
  ui.inspectDesignKey(2);
  assert.equal(vm.runInContext('panelDesign.gesture',ui),'triple');
  await ui.panelDesignAction({},'gesture','double');
  assert.equal(pg.navigation[3].gesture,'triple');
  ui.inspectDesignKey(3);
  assert.equal(vm.runInContext('panelDesign.gesture',ui),'click');
 });

}
