'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../settings/display-model'),{compile,validateState}=require('../lib/StudioCompiler'),Studio=require('../lib/Studio');
function fixture(){return {version:1,screens:[{id:'a',name:'First',elements:[{type:'text',text:'Previous',x:0,y:90}]},{id:'b',name:'Second',elements:[]}],modules:[],panels:[{id:'panel',name:'Panel',count:0,pages:[{id:'p1',name:'First',screen:'a',modules:[],enabled:true},{id:'p2',name:'Second',screen:'b',modules:[],enabled:true}]}]};}
test('an element moves to page zero once and back to the screen where it is unchecked',()=>{
 const s=fixture(),draft=D.editScreen(s,s.screens[0]);draft.elements[0].allScreens=true;
 assert.equal(s.screens[0].elements[0].allScreens,undefined);assert.equal(D.saveScreen(s,draft),true);
 assert.equal(s.screens[0].elements.length,0);assert.deepEqual(compile(s,'panel',{}).display.items.map(i=>i.page),['0']);
 assert.equal(D.elements(s,s.screens[1])[0].text,'Previous');
 const second=D.editScreen(s,s.screens[1]);second.elements[0].allScreens=false;D.saveScreen(s,second);
 assert.equal(s.globalElements.length,0);assert.equal(D.elements(s,s.screens[0]).length,0);
 assert.deepEqual(compile(s,'panel',{}).display.items.map(i=>i.page),['2']);
});
test('shared edits, deletion and new screens preserve one shared copy; cancellation leaves it untouched',()=>{
 const s=fixture();s.globalElements=[{type:'text',text:'Date',x:0,y:0,allScreens:true}];
 const cancelled=D.editScreen(s,s.screens[1]);cancelled.elements[0].text='Cancelled';assert.equal(s.globalElements[0].text,'Date');
 const draft=D.editScreen(s,s.screens[1]);draft.elements[0].text='Updated';D.saveScreen(s,draft);
 D.saveScreen(s,D.editScreen(s,{id:'c',name:'Third',elements:[]}));
 assert.equal(s.globalElements.length,1);assert.equal(D.elements(s,s.screens[0])[1].text,'Updated');
 const remove=D.editScreen(s,s.screens[1]);remove.elements=[];D.saveScreen(s,remove);assert.equal(s.globalElements.length,0);
});
test('page zero retains live sources, icons and SVG and validates them',()=>{
 const s=fixture();s.globalElements=[{type:'value',source:'sensor|measure_temperature',x:0,y:0,allScreens:true},{type:'icon',icon:'previous',x:0,y:80,width:15,allScreens:true},{type:'image',svg:'<svg viewBox="0 0 2 2"><path d="M0 0L2 2"/></svg>',x:10,y:0,allScreens:true}];
 const c=compile(s,'panel',{});assert.equal(c.display.items.length,4);assert(c.display.items.slice(0,3).every(i=>i.page==='0'));
 assert.equal(c.display.items[0].device,'sensor');assert.equal(c.display.items[0].capability,'measure_temperature');assert.equal(c.display.items[1].isSvg,true);assert.equal(c.display.items[2].isSvg,true);
 s.globalElements[0].source='';assert.throws(()=>validateState(s),/gegevensbron/);s.globalElements={};assert.throws(()=>validateState(s),/gedeelde/);
});
test('shared changes affect publication signatures and empty globals retain old signatures',()=>{
 const s=fixture(),studio=new Studio({}),before=studio.designSignature(s,'panel');s.globalElements=[{type:'text',text:'Date',allScreens:true,x:0,y:0}];
 assert.notEqual(studio.designSignature(s,'panel'),before);s.globalElements=[];assert.equal(studio.designSignature(s,'panel'),before);
});
test('backup preserves shared elements and strips imported image URLs',()=>{
 const store={},homey={settings:{get:k=>store[k],set:(k,v)=>{store[k]=v;}},drivers:{getDriver:()=>({getDevices:()=>[]})},clock:{getTimezone:()=> 'Europe/Amsterdam'},i18n:{getLanguage:()=> 'nl'}};
 const studio=new Studio({homey,log(){}});store.studioState=fixture();store.studioState.panels=[];
 store.studioState.globalElements=[{type:'image',svg:'<svg viewBox="0 0 2 2"><path d="M0 0L2 2"/></svg>',src:'https://invalid.example/image',hiddenOnScreens:['b'],allScreens:true,x:0,y:0}];
 studio.backup.import(studio.backup.export());const loaded=storedDraft(store);assert.equal(loaded.globalElements.length,1);assert.equal(loaded.globalElements[0].src,undefined);assert.equal(D.elements(loaded,loaded.screens[1]).length,0);assert.deepEqual(loaded.globalElements[0].hiddenOnScreens,['b']);
});
test('actual editor checkbox, save action and previews move shared content between screens',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),handlers={},nodes=new Map();
 const node=selector=>{if(!nodes.has(selector))nodes.set(selector,{innerHTML:'',outerHTML:'',matches:()=>false,closest:()=>null,focus(options){this.focusOptions=options;},addEventListener(){},classList:{add(){},remove(){},toggle(){}},close(){},showModal(){},scrollTop:0});return nodes.get(selector);};
 const context={structuredClone,DevicePages:require('../settings/device-pages'),ButtonFaces:require('../settings/button-faces'),ColorPalette:require('../settings/color-palette'),DisplayModel:D,BackgroundAssets:require('../settings/background-assets'),IconLibrary:require('../settings/icon-library'),SystemValues:require('../settings/system-values'),MqttModel:require('../settings/mqtt-model'),document:{addEventListener:(event,fn)=>{(handlers[event]??=[]).push(fn);},querySelector:node,querySelectorAll:()=>[]},window:{setTimeout(){},clearTimeout(){}},setInterval(){},setTimeout(){},clearTimeout(){},studioT:s=>s,designColorField:()=>'',actionOption:()=>'',configuration:{},updatePublicationControls(){},backupAction:async()=>false,paletteAction:async()=>false,configurationAction:async()=>false};
 vm.createContext(context);
 for(const file of ['studio.js','background-library-ui.js','button-layout-ui.js','preview-actions.js','artwork-ui.js'])
  vm.runInContext(fs.readFileSync(require.resolve('../settings/'+file),'utf8'),context);
 context.fixture=fixture();vm.runInContext("state=fixture;editorRender=()=>{};render=()=>{};editDesign('a','screens')",context);
 vm.runInContext('selected=0',context);
 context.resetEditorScroll=()=>{for(const selector of ['#modal','#modal .modalbody'])node(selector).scrollTop=0;};
 vm.runInContext('editorRender=resetEditorScroll',context);
 const checkScroll=async(prop,checked)=>{
  const selectors=['#modal','#modal .modalbody'];
  selectors.forEach((selector,index)=>{node(selector).scrollTop=100+index*50;});
  await handlers.input[0]({target:{id:'',dataset:{prop},checked,matches:()=>false}});
  selectors.forEach((selector,index)=>assert.equal(node(selector).scrollTop,100+index*50));
  assert.equal(node(`[data-prop="${prop}"]`).focusOptions.preventScroll,true);
 };
 for(const prop of ['allScreens','hiddenOnScreen']){
  await checkScroll(prop,true);await checkScroll(prop,false);
 }
 const props=vm.runInContext('elementProps({...editor.item.elements[0],allScreens:true})',context);
 assert.doesNotMatch(props,/Dit onderdeel is gedeeld|Zet het vinkje aan/);

 await handlers.input[0]({target:{id:'',dataset:{prop:'allScreens'},checked:true,matches:()=>false}});
 assert.match(vm.runInContext('elementProps(editor.item.elements[0])',context),/data-prop="allScreens" checked/);
 const click=()=>handlers.click[0]({target:{closest:selector=>selector==='[data-action]'?{dataset:{action:'save-design'}}:null}});
 await click();vm.runInContext("editDesign('b','screens');selected=0",context);
 assert.equal(vm.runInContext('editor.item.elements[0].text',context),'Previous');
 assert.match(vm.runInContext('screenHTML(state.screens[1])',context),/Previous/);
 await handlers.input[0]({target:{id:'',dataset:{prop:'hiddenOnScreen'},checked:true,matches:()=>false}});
 assert.match(vm.runInContext('elementProps(editor.item.elements[0])',context),/data-prop="hiddenOnScreen" checked/);
 assert.doesNotMatch(vm.runInContext('screenHTML(editor.item,undefined,{editing:true})',context),/Previous/);
 assert.match(vm.runInContext('hiddenScreenElementsHTML(editor.item)',context),/Previous/);
 await click();
 assert.doesNotMatch(vm.runInContext('screenHTML(state.screens[1])',context),/Previous/);
 assert.match(vm.runInContext('screenHTML(state.screens[0])',context),/Previous/);
 vm.runInContext("editDesign('b','screens')",context);
 await handlers.click[0]({target:{closest:selector=>selector==='[data-action]'?{dataset:{action:'select-hidden-element',value:'0'}}:null}});
 await handlers.input[0]({target:{id:'',dataset:{prop:'hiddenOnScreen'},checked:false,matches:()=>false}});
 assert.match(vm.runInContext('screenHTML(editor.item,undefined,{editing:true})',context),/Previous/);

 await handlers.input[0]({target:{id:'',dataset:{prop:'allScreens'},checked:false,matches:()=>false}});await click();
 assert.equal(vm.runInContext('state.globalElements.length',context),0);
 assert.equal(vm.runInContext('state.screens[1].elements[0].text',context),'Previous');
 vm.runInContext("panelId='panel';pageId='p1';state.globalElements=[{type:'text',text:'Shared clock',allScreens:true,x:0,y:0}];editDesign(null,'screens',true)",context);
 assert.equal(vm.runInContext('editor.item.elements.length',context),1);
 assert.equal(vm.runInContext('editor.item.elements[0].text',context),'Shared clock');
 const templateEditor=fs.readFileSync(require.resolve('../settings/device-pages-ui.js'),'utf8');
 vm.runInContext(templateEditor.slice(templateEditor.indexOf('function placeTemplatePage('),
  templateEditor.indexOf('function bindTemplateDeviceDrag(')),context);
 context.crypto={getRandomValues:require('node:crypto').getRandomValues};
 vm.runInContext(fs.readFileSync(require.resolve('../settings/studio-uuid.js'),'utf8'),context);
 vm.runInContext("blankScreen=editor.item.id;editor.item.name='Blank screen'",context);
 await click();
 vm.runInContext(`
  state.pageTemplates=[{id:'blank-page',kind:'fixed',name:'Blank page',screen:blankScreen,modules:[]}];
  placeTemplatePage(panel(),state.pageTemplates[0])
 `,context);
 assert.equal(vm.runInContext('page().name',context),'Blank page');
 assert.equal(vm.runInContext('screen(page().screen).elements.length',context),0);
 assert.equal(vm.runInContext('DisplayModel.elements(state,screen(page().screen))[0].text',context),'Shared clock');
 assert.equal(vm.runInContext('state.screens[0].elements.length',context),0);
 assert.equal(vm.runInContext('state.screens[1].elements[0].text',context),'Previous');
 // Simulate entering settings on a phone while panel metadata is still loading.
 context.compactSettings=()=>true;
 context.settingsOverview=false;
 let releaseMetadata;
 context.metadataPending=new Promise(resolve=>{releaseMetadata=resolve;});
 vm.runInContext("navigationRenders=[];render=()=>navigationRenders.push(view);refreshPanelMetadata=()=>metadataPending",context);
 const navigation=handlers.click[0]({target:{closest:selector=>selector==='[data-action]'?{dataset:{action:'nav',value:'configuration'}}:null}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(vm.runInContext('navigationRenders[0]',context),'configuration');
 assert.equal(context.settingsOverview,true);
 releaseMetadata();await navigation;

});
test('shared live values subscribe once and update every allowed page copy after page changes',async()=>{
 for(const withException of [false,true]){
 const Bindings=require('../lib/StudioBindings'),{compileDesign}=require('../lib/native/CompileDesign'),sent=[];let update,subscriptions=0,destroyed=0;
 const s=fixture();s.globalElements=[{type:'value',source:'sensor|measure_temperature',allScreens:true,x:0,y:0}];
 const settings={};
 const panel={nativeId:'a63fe4',nativeDesignReady:true,getData:()=>({id:'panel'}),connectors:[],page:2,homey:{settings:{get:key=>settings[key],set:(key,value)=>{settings[key]=value;}},app:{studio:{canUpload:()=>true},runtime:{native:{value:async(...args)=>sent.push(args)}},getHomeyDeviceById:async()=>({capabilitiesObj:{measure_temperature:{type:'number',value:20}},makeCapabilityInstance:(_id,fn)=>{update=fn;subscriptions++;return {destroy(){destroyed++;}};}})}}};
 if(withException){s.globalElements[0].hiddenOnScreens=['b'];s.panels[0].pages.push({...s.panels[0].pages[0],id:'repeat'});}
 const native=await compileDesign(s,'panel',{info:{connectors:[]}});
 settings.studioApplied={panel:{native}};
 const bindings=new Bindings(panel);await bindings.start();
 const layout=compile(s,'panel',{});
 assert.equal(subscriptions,1);assert.equal(layout.display.items.find(i=>i.device==='sensor').page,withException?'1':'0');
 panel.page=3;update(23);await bindings.queue;
 assert.deepEqual(native.values.map(entry=>entry.source),['sensor|measure_temperature']);
 assert.deepEqual(sent.at(-1),['a63fe4',native.values[0].id,'23']);
 if(withException){const copies=layout.display.items.map((item,index)=>({item,index})).filter(({item})=>item.device==='sensor');assert.deepEqual(copies.map(({item})=>item.page),['1','3']);}
 await bindings.stop();assert.equal(destroyed,1);
 }
});

test('a Homey variable publishes its initial value and live updates to a button display',async()=>{
 const {EventEmitter}=require('node:events');
 const Bindings=require('../lib/StudioBindings'),{compileDesign}=require('../lib/native/CompileDesign');
 const s=fixture(), source=D.VARIABLE_SOURCE_ID+'|volume-reference',sent=[];
 s.panels[0].count=1;
 s.panels[0].pages[0].modules=['reading'];
 s.modules=[{id:'reading',name:'Logic',actions:['none','none'],measurements:[{source,decimals:0,unit:'W'},null]}];
 const native=await compileDesign(s,'panel',{info:{connectors:[{id:1,type:1}]}});
 const variable=Object.assign(new EventEmitter(),{type:'number',value:30,async connect(){},async disconnect(){}});
 const app={api:{logic:{getVariable:async()=>variable}},studio:{canUpload:()=>true},
  runtime:{native:{value:async(_panel,_id,text)=>sent.push(text)}}};
 const panel={homey:{app,settings:{get:()=>({panel:{native}})}},getData:()=>({id:'panel'}),
  nativeDesignReady:true,error:error=>assert.fail(error.message)};
 const bindings=new Bindings(panel);
 await bindings.start();
 assert.deepEqual(sent,['30 W']);
 variable.value=42;
 variable.emit('update');
 await bindings.queue;
 assert.deepEqual(sent,['30 W','42 W']);
 await bindings.stop();
 assert.equal(variable.listenerCount('update'),0);
});

test('exceptions split one shared item across allowed pages and removing the last exception restores page zero',()=>{
 const s=fixture();s.screens[0].elements=[];s.screens.push({id:'c',name:'Third',elements:[]});
 s.panels[0].pages.push({id:'p3',name:'Third',screen:'c',modules:[],enabled:true});
 s.globalElements=[{type:'text',text:'Clock',allScreens:true,x:0,y:0}];
 const edit=D.editScreen(s,s.screens[1]);D.setHiddenOn(edit.elements[0],'b',true);D.saveScreen(s,edit);
 let output=compile(s,'panel',{});
 assert.deepEqual(output.display.items.filter(i=>i.text==='Clock').map(i=>i.page),['1','3']);
 assert.equal(output.display.items.some(i=>i.page==='0'),false);
 assert.equal(output.display.items.find(i=>i.page==='2').text,'','an empty excluded page remains navigable');
 const cancelled=D.editScreen(s,s.screens[1]);D.setHiddenOn(cancelled.elements[0],'b',false);
 assert.deepEqual(s.globalElements[0].hiddenOnScreens,['b']);
 D.saveScreen(s,cancelled);output=compile(s,'panel',{});
 assert.deepEqual(output.display.items.map(i=>i.page),['0']);
});
test('exceptions follow screen designs through disabled pages, reuse, reordering and other panels',()=>{
 const s=fixture();s.screens[0].elements=[];
 s.globalElements=[{type:'text',text:'Clock',allScreens:true,hiddenOnScreens:['b'],x:0,y:0}];
 const p=s.panels[0];p.pages.push({...p.pages[0],id:'repeat'});p.pages.reverse();p.pages[1].enabled=false;
 assert.deepEqual(compile(s,'panel',{}).display.items.filter(i=>i.text==='Clock').map(i=>i.page),['1','2']);
 p.pages[1].enabled=true;
 assert.deepEqual(compile(s,'panel',{}).display.items.filter(i=>i.text==='Clock').map(i=>i.page),['1','3']);
 s.panels.push({...p,id:'other',name:'Other',pages:[{...p.pages[1]}]});
 assert.equal(compile(s,'other',{}).display.items.some(i=>i.text==='Clock'),false);
 const local=D.editScreen(s,s.screens[1]);local.elements[0].allScreens=false;D.saveScreen(s,local);
 assert.equal(s.screens[1].elements[0].hiddenOnScreens,undefined);
 assert.equal(D.elements(s,s.screens[1])[0].text,'Clock');
});
test('invalid exclusions are rejected before publishing or importing',()=>{
 for(const ids of [null,{},'a',['a','a'],[1],[''],Array.from({length:101},(_,i)=>String(i))]){
  const s=fixture();s.globalElements=[{type:'text',text:'Clock',allScreens:true,hiddenOnScreens:ids,x:0,y:0}];
  assert.throws(()=>validateState(s),/schermuitzonderingen/);
 }
 const s=fixture();s.screens[0].elements[0].hiddenOnScreens=['a'];assert.throws(()=>validateState(s),/schermuitzonderingen/);
});

test('library deletion clears linked main screens and preserves their pages and module assignments',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const nodes=new Map(),saves=[];
 const node=selector=>{
  if (!nodes.has(selector)) nodes.set(selector,{
   innerHTML:'',value:'',open:false,focus(){},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},
   classList:{toggle(){},add(){},remove(){}},
  });
  return nodes.get(selector);
 };
 let onClick;
 const context=vm.createContext({structuredClone,ButtonFaces:require('../settings/button-faces'),DisplayModel:D,fixture:fixture(),
  document:{querySelector:node,addEventListener:(event,handler)=>{if(event==='click'&&!onClick)onClick=handler;}},
  studioT:text=>text,window:{},setInterval(){},setTimeout(){},clearTimeout(){},mergePanelPublication(){},
  livePreviewHint(){return '';},actionOption(){return '';},DevicePages:require('../settings/device-pages'),
  bridge:{api(method,path,body,callback){saves.push({method,path,state:validateState(body.state)});callback(null,{});}},
 });
 vm.runInContext(fs.readFileSync(require.resolve('../settings/studio.js'),'utf8'),context);
 for(const file of ['screen-groups-ui.js','preview-actions.js'])
  vm.runInContext(fs.readFileSync(require.resolve('../settings/'+file),'utf8'),context);
 vm.runInContext(`
  state=fixture;homeyReady=true;homeyBridge=bridge;render=()=>{};
  screenHTML=modulePreview=()=>'';view='library';
  state.modules.push({id:'bar',name:'Bar',left:'A',right:'B',actions:['none','none']});
  state.screenGroups=[{id:'home',name:'Home',screenIds:['a','b']}];
  state.moduleGroups=[{id:'home',name:'Home',moduleIds:['bar']}];
  state.panels[0].count=1;
  state.panels[0].pages[0].modules=['bar'];
  state.panels[0].pages[1].parkedModules={2:'bar'};
  state.screens.push({id:'unused',name:'Unused',elements:[]});
 `,context);
 const click=(action,kind,value)=>onClick({target:{closest:selector=>selector==='[data-action]'?
  {dataset:{action,kind,value}}:null}});
 assert.match(vm.runInContext("tab='screens';libraryView()",context),/data-action="delete-design" data-kind="screens"/);
 assert.match(vm.runInContext("tab='modules';libraryView()",context),/data-action="delete-design" data-kind="modules"/);

 await click('delete-design','screens','unused');
 assert.doesNotMatch(node('#modal').innerHTML,/delete-design-replacement/);
 await click('confirm-delete-design','screens','unused');
 await click('delete-design','screens','a');
 assert.match(node('#modal').innerHTML,/Gebruikt op Panel/);
 assert.match(node('#modal').innerHTML,/ook van de gekoppelde paneelpagina’s verwijderd/);
 assert.doesNotMatch(node('#modal').innerHTML,/delete-design-replacement/);
 await click('confirm-delete-design','screens','a');
 assert.equal(context.fixture.panels[0].pages[0].screen,null);
 assert.equal(context.fixture.panels[0].pages[0].modules[0],'bar');
 await click('delete-design','screens','b');
 await click('confirm-delete-design','screens','b');
 assert.equal(context.fixture.panels[0].pages[1].parkedModules[2],'bar');

 await click('delete-design','modules','bar');
 assert.match(node('#modal').innerHTML,/plekken voor dit knopscherm worden leeggemaakt/);
 await click('confirm-delete-design','modules','bar');
 await vm.runInContext('queueSave()',context);
 assert.equal(saves.length,1);
 const {method,path,state}=saves[0];
 assert.equal(method,'POST');
 assert.equal(path,'/studio/state');
 assert.equal(state.screens.length,0);
 assert.equal(state.modules.length,0);
 assert.equal(state.screenGroups[0].screenIds.length,0);
 assert.equal(state.moduleGroups[0].moduleIds.length,0);
 assert.deepEqual(Array.from(state.panels[0].pages,page=>[page.id,page.screen]),[['p1',null],['p2',null]]);
 assert.equal(state.panels[0].pages[0].modules[0],null);
 assert.equal(Object.keys(state.panels[0].pages[1].parkedModules).length,0);
});

test('panel compilation blanks the deleted display including shared fields and keeps the button bar',async()=>{
 const {compileDesign}=require('../lib/native/CompileDesign');
 const {encodeMain}=require('../lib/native/encode-views');
 const s=fixture();
 const panel=s.panels[0];
 panel.count=1;
 s.globalElements=[{type:'text',text:'Clock',allScreens:true,x:0,y:0}];
 s.modules=[{id:'bar',name:'Bar',left:'A',right:'B',actions:['next','previous']}];
 panel.pages[0].modules=['bar'];
 const hardware={info:{connectors:[{id:0,type:2},{id:1,type:1}]}};
 const sections=wire=>{
  const entries=new Map();
  for(let offset=1;offset<wire.length;) {
   const length=wire.readUInt32LE(offset+3);
   entries.set(`${wire[offset]}:${wire[offset+1]}`,wire.subarray(offset+7,offset+7+length));
   offset+=7+length;
  }
  return entries;
 };
 const before=sections((await compileDesign(s,'panel',hardware)).wire);
 panel.pages[0].screen=null;
 s.screens.shift();
 assert.deepEqual(D.displayEntries(s,panel).map(({element,page})=>[element.text,page]),[['Clock',2]]);
 const compiled=await compileDesign(s,'panel',hardware);
 const after=sections(compiled.wire);
 assert.equal(compiled.pageCount,2);
 assert.equal(after.has('2:0'),false);
 assert.deepEqual(after.get('2:1'),encodeMain(1,{background:'#000000',objects:[]}));
 assert.deepEqual(after.get('3:1'),before.get('3:1'));
 panel.pages[1].screen=null;
 s.screens=[];
 assert.equal((await compileDesign(s,'panel',hardware)).pageCount,2);
});
