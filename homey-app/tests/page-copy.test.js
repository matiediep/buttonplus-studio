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
 /** Use the edition's real validation and button actions on a disposable draft. */
 function fixture(){
  const blank=(id,name)=>({id,name,enabled:true,screen:null,modules:[null]});
  const pg={...blank('home','Thuis'),screen:'s',modules:['m'],navigation:{1:{page:'d',gesture:'double'},2:'x'}};
  const source={id:'from',name:'Keuken',count:1,barSlots:[1],pages:[pg,blank('d','Verlichting'),blank('x','Overig')]};
  const target={id:'to',name:'Panel',count:1,barSlots:[2],pages:[blank('l','Verlichting')]};
  const state={panels:[source,target],screens:[{id:'s',name:'S',elements:[],mainButtons:{actions:['screen|alt','none']}},{id:'alt',name:'Extra',elements:[]}],
   modules:[{id:'m',name:'M',actions:['page|d','none']}],pageTemplates:[]};
  const ui=vm.createContext({PageOwnership:require(file('page-ownership')),DevicePages,DisplayModel,structuredClone,state,sharedPanelEditor:null,sharedPanelIndex:[{id:'btn_to'},{id:'remote'}],
   ButtonFaces:require(file('button-faces')),ColorPalette:require(file('color-palette')),BackgroundAssets:require(file('background-assets')),
   studioT:key=>key,newStudioUuid:require('node:crypto').randomUUID,document:{addEventListener(){}}});
  for(const name of ['device-pages-ui','page-copy-ui'])vm.runInContext(readFileSync(file(name),'utf8'),ui);
  return {state,source,target,pg,ui};
 }
 test(edition+' copies extra main screens and rejects missing or repeated references',()=>{
  const {ui,state,source,target,pg}=fixture();
  state.screens.push({id:'extra',name:'Extra',elements:[]});
  pg.mainSheets=['extra'];
  const {library,next}=ui.preparePageCopy(state,source,pg,target);
  assert.notEqual(next.mainSheets[0],'extra');
  assert.ok(library.screens.some(s=>s.id===next.mainSheets[0]&&s.name==='Extra'));
  assert.ok(!ui.PageOwnership.earlier(state).some(entry=>entry.item.id==='extra'));
  for(const ids of [['missing'],['s'],['extra','extra'],[]]){
   pg.mainSheets=ids;
   assert.match(DevicePages.check(state),/hoofdschermen/);
  }
 });
 test(edition+' copies sheet ownership and removes the entire group with its parent',()=>{
  const {ui,state,source,target,pg}=fixture();
  pg.modules=[null];
  source.pages.push({id:'extra',buttonSheetOf:pg.id,name:'Second',screen:null,modules:[null],enabled:true});
  const {pages,next}=ui.preparePageCopy(state,source,pg,target);
  const extra=pages.find(page=>page.buttonSheetOf);
  assert.equal(extra.buttonSheetOf,next.id);
  assert.notEqual(extra.id,'extra');
  assert.ok(!DevicePages.removePage({...target,pages},next.id,state).some(page=>page.buttonSheetOf));
  assert.equal(DevicePages.check({...state,panels:[{...target,pages:[...target.pages,extra]}]}),'Ongeldig knopblad.');
 });
 test(edition+' reopens unplaced layouts, bars, screens and configured modules without consuming the originals',()=>{
  const {ui,state,target}=fixture();
  state.screens.push({id:'s2',name:'Saved display',elements:[]});
  state.modules.push({id:'bar',name:'Saved bar',actions:['none','none']});
  state.pageTemplates.push({id:'custom',kind:'fixed',name:'My layout',screen:'s2',modules:['bar']},
   {id:'old-energy',kind:'energy',name:'Old energy',gridSource:'meter|measure_power'});
  const before=structuredClone(state);
  const source=ui.earlierPageSource(target);
  assert.deepEqual(Array.from(source.records.values(),r=>r.item.id),['s2','bar','custom','old-energy']);
  for(const pg of source.panel.pages.slice(0,3)){
   const {next,library}=ui.preparePageCopy(state,{...target,pages:[...target.pages,pg]},pg,target);
   if(pg.name!=='Saved bar')assert.equal(library.screens.find(s=>s.id===next.screen).name,'Saved display');
   if(pg.name!=='Saved display')assert.equal(library.modules.find(m=>m.id===next.modules[0]).name,'Saved bar');
   assert.notEqual(next.screen,'s2');
   assert.notEqual(next.modules[0],'bar');
  }
  const draft=ui.earlierModuleDraft(state.pageTemplates[1],target);
  assert.equal(draft.template.gridSource,'meter|measure_power');
  assert.notEqual(draft.template.id,'old-energy');
  assert.deepEqual(state,before);
 });
 test(edition+' carries a detached button appearance across panels and page copies',()=>{
  const {ui,state,source,pg,target}=fixture();
  pg.defaultButton={left:'Home',buttonLayouts:[{type:5,objects:[{type:'text',text:'Hi'}]},null]};
  for(const panel of [source,target]){
   const {next}=ui.preparePageCopy(state,source,pg,panel);
   assert.deepEqual(next.defaultButton,pg.defaultButton);
   next.defaultButton.buttonLayouts[0].objects[0].text='Local';
   assert.equal(pg.defaultButton.buttonLayouts[0].objects[0].text,'Hi');
  }
 });
 test(edition+' clones nested pages, shared descendants, cycles, screens and settings once per copy',()=>{
  const {ui,state,source,pg,target}=fixture();
  assert.deepEqual(Array.from(ui.copyPageSources(target),item=>(item.panel||item.target).id),['to','from','remote']);
  const [,left,right]=source.pages;
  const leaf={id:'leaf',name:'Detail',modules:[null],enabled:true,screen:null,navigation:{1:pg.id}};
  source.pages.push(leaf);
  left.navigation={2:leaf.id};
  right.navigation={1:{page:leaf.id,gesture:'longpress'}};
  state.screens[1].mainButtons={actions:['page|leaf','none']};
  const before=structuredClone(state);
  const {library,next,pages}=ui.preparePageCopy(state,source,pg,source);
  const [root,a,b,c]=pages.slice(4);
  assert.equal(pages.length,8);
  assert.equal(next,root);
  assert.equal(root.navigation[1].page,a.id);
  assert.equal(root.navigation[2],b.id);
  assert.equal(a.navigation[2],c.id);
  assert.equal(b.navigation[1].page,c.id);
  assert.equal(c.navigation[1],root.id);
  assert.notEqual(root.screen,pg.screen);
  assert.notEqual(root.modules[0],pg.modules[0]);
  assert.equal(library.screens.at(-1).mainButtons.actions[0],'page|'+c.id);
  assert.equal(library.modules.at(-1).actions[0],'page|'+a.id);
  library.modules.at(-1).actions[0]='none';
  library.screens.at(-1).elements.push({});
  a.navigation[2]=root.id;
  assert.deepEqual(state,before);
 });
 test(edition+' returns to the new origin without importing ancestors or siblings',()=>{
  const {ui,state,source,target,pg}=fixture();
  const child=source.pages[1];
  child.navigation={1:pg.id,2:'leaf'};
  source.pages.push({id:'leaf',name:'Detail',modules:[null],screen:null,enabled:true,navigation:{1:child.id}});
  target.pages.push({...target.pages[0],id:'origin',name:'Hal'});
  ui.pageId='origin';
  const {pages,next}=ui.preparePageCopy(state,source,child,target);
  assert.equal(pages.length,4);
  assert.equal(next.navigation[1],'origin');
  assert.equal(next.navigation[2],pages[3].id);
  assert.equal(pages[3].navigation[1],next.id);
  assert.notEqual(next.name,target.pages[0].name);
 });
 test(edition+' transfers nested screens, parks missing bars and never links by name',()=>{
  const {ui,state,source,target,pg}=fixture();
  const before=structuredClone(state);
  const {library,next,pages}=ui.preparePageCopy(state,source,pg,target);
  assert.deepEqual(state,before);
  assert.notEqual(next.screen,'s');
  assert.equal(next.modules[0],null);
  assert.equal(next.parkedModules[1],library.modules.at(-1).id);
  assert.equal(library.modules.at(-1).actions[0],'page|'+pages[2].id);
  assert.equal(library.screens.at(-2).mainButtons.actions[0],'screen|'+library.screens.at(-1).id);
  assert.equal(next.navigation[1].page,pages[2].id);
  assert.equal(next.navigation[1].gesture,'double');
  assert.equal(next.navigation[2],pages[3].id);
  assert.notEqual(pages[2].id,'l');
  while(target.pages.length<61)target.pages.push({...target.pages[0],id:String(target.pages.length)});
  assert.equal(ui.preparePageCopy(state,source,pg,target).pages.length,64);
  target.pages.push({...target.pages[0],id:'overflow'});
  assert.throws(()=>ui.preparePageCopy(state,source,pg,target),/64/);
  assert.equal(target.pages.length,62);
  assert.equal(state.modules.length,1);
 });
 test(edition+' resolves fixed layouts and rewrites routes found only on alternate displays and gestures',()=>{
  const {ui,state,source,pg}=fixture();
  const fixed={id:'old',name:'Old',kind:'fixed',screen:'s',modules:['m'],defaultButton:{left:'A'}};
  state.pageTemplates.push(fixed);
  Object.assign(pg,{templateId:fixed.id,screen:null,modules:[null],navigation:{}});
  state.modules[0].actions=['none','none'];
  state.modules[0].tripleActions=['page|d','none'];
  state.screens[1].mainButtons={longpressActions:['none','page|x']};
  const {library,next,pages}=ui.preparePageCopy(state,source,pg,source);
  assert.equal(pages.length,6);
  assert.equal(next.templateId,undefined);
  assert.equal(next.defaultButton.left,'A');
  assert.equal(next.screen,library.screens.at(-2).id);
  assert.equal(next.modules[0],library.modules.at(-1).id);
  assert.equal(library.modules.at(-1).tripleActions[0],'page|'+pages[4].id);
  assert.equal(library.screens.at(-1).mainButtons.longpressActions[1],'page|'+pages[5].id);
 });
 test(edition+' copies PIN appearance, leaving the original and panel credentials untouched',()=>{
  const {ui,state,source,pg}=fixture();
  state.pageTemplates.push({id:'panel-pin-from',kind:'pin',name:'PIN'});
  pg.navigation[1].pin={templateId:'panel-pin-from'};
  const {library,next}=ui.preparePageCopy(state,source,pg,source);
  const pin=next.navigation[1].pin;
  assert.notEqual(pin.templateId,pg.navigation[1].pin.templateId);
  assert.equal(DevicePages.resolve(library,pin.templateId).kind,'pin');
  assert.equal(state.pageTemplates.length,1);
 });
 test(edition+' copies a module with its own settings and respects the page limit',()=>{
  const {ui,state,source,target,pg}=fixture();
  state.pageTemplates.push({id:'energy',kind:'energy',name:'Energie',gridSource:'meter|measure_power'});
  Object.assign(pg,{templateId:'energy',modules:[],screen:null,navigation:{}});
  const {library,next}=ui.preparePageCopy(state,source,pg,target);
  assert.notEqual(next.templateId,'energy');
  const template=DevicePages.resolve(library,next.templateId);
  assert.equal(template.gridSource,'meter|measure_power');
  assert.notEqual(template.name,'Energie');
  target.pages.length=64;
  assert.throws(()=>ui.preparePageCopy(state,source,pg,target),/64/);
 });
 test(edition+' copies module settings independently both within and between panels',()=>{
  const {ui,state,source,target,pg}=fixture();
  const original={id:'energy',kind:'energy',name:'Energie',gridSource:'meter|measure_power',appearance:{text:'#123456'}};
  state.pageTemplates.push(original);
  Object.assign(pg,{templateId:original.id,modules:[],screen:null,navigation:{}});
  for(const panel of [source,target]){
   const {library,next}=ui.preparePageCopy(state,source,pg,panel);
   const item=DevicePages.resolve(library,next.templateId);
   assert.notEqual(item.id,original.id);
   assert.equal(item.appearance.text,'#123456');
   item.appearance.text='#abcdef';
   assert.equal(original.appearance.text,'#123456');
   assert.equal(state.pageTemplates.length,1);
  }
 });
 test(edition+' edits a legacy shared module locally and reuses its private settings on later edits',async()=>{
  const {ui,state,target,pg}=fixture();
  const original={id:'energy',kind:'energy',name:'Energie',gridSource:'meter|measure_power',appearance:{text:'#123456'}};
  state.pageTemplates.push(original);
  const other=target.pages[0];
  for(const page of [pg,other])Object.assign(page,{templateId:original.id,modules:[],screen:null,navigation:{}});
  Object.assign(ui,{panel:()=>ui.state.panels[0],persist(){},queueSave:async()=>{}});
  const save=(page,item,color)=>ui.saveTemplateForm({...item,appearance:{text:color}},item,{},[],assert.fail,page);
  assert.ok(await save(pg,original,'#abcdef'));
  const current=ui.panel().pages[0];
  const local=DevicePages.resolve(ui.state,current.templateId);
  assert.notEqual(local.id,original.id);
  assert.equal(local.appearance.text,'#abcdef');
  assert.equal(ui.state.panels[1],target);
  assert.equal(DevicePages.resolve(ui.state,other.templateId).appearance.text,'#123456');
  assert.ok(await save(current,local,'#000000'));
  assert.equal(ui.state.pageTemplates.length,2);
  assert.equal(DevicePages.resolve(ui.state,current.templateId).appearance.text,'#000000');
  assert.equal(original.appearance.text,'#123456');
 });
 test(edition+' detaches a legacy module once when only the remote panel is visible',async()=>{
  const {ui,state,source,pg}=fixture();
  const original={id:'legacy',kind:'energy',name:'Energie',gridSource:'meter|measure_power'};
  state.panels=[source];
  state.pageTemplates.push(original);
  Object.assign(pg,{templateId:original.id,modules:[],screen:null,navigation:{}});
  Object.assign(ui,{panel:()=>ui.state.panels[0],sharedPanelEditor:{snapshot:{state}},persist(){},queueSave:async()=>{}});
  const save=(page,item)=>ui.saveTemplateForm({...item,appearance:{text:'#010203'}},item,{},[],assert.fail,page);
  assert.ok(await save(pg,original));
  const detached=ui.panel().pages[0];
  assert.notEqual(detached.templateId,original.id);
  assert.equal(original.appearance,undefined);
  assert.ok(await save(detached,DevicePages.resolve(ui.state,detached.templateId)));
  assert.equal(ui.panel().pages[0].templateId,detached.templateId);
  assert.equal(ui.state.pageTemplates.length,2);
 });
 test(edition+' imports only referenced controller assets and preserves local colors with conflicting IDs',()=>{
  const {ui,state,target}=fixture();
  const remote=structuredClone(state);
  const local={id:'a',name:'A',color:'#112233'};
  const defaults=ui.ColorPalette.colors(state);state.palette=[...defaults,local];
  remote.palette=[...defaults,{...local,color:'#445566'},{id:'b',name:'B',color:'#223344'}];
  state.backgroundAssets=[{id:'img',target:'screen',format:'png',data:'original'}];
  remote.backgroundAssets=[{...state.backgroundAssets[0],data:'other'},{id:'unused'}];
  remote.panels[0].pages[0].buttonSheetAppearance={colorId:'a',labelColorId:'b',offColorId:'a',pulseColorId:'b',pulse:true};
  remote.screens[0].backgroundId='img';
  remote.screens[0].elements=[{type:'text',colorId:'a',color:'#445566'}];
  const source=remote.panels[0];
  const {library,next}=ui.preparePageCopy(remote,source,source.pages[0],target);
  const screen=library.screens.find(s=>s.id===next.screen);
  assert.equal(next.buttonSheetAppearance.colorId,screen.elements[0].colorId);
  assert.equal(next.buttonSheetAppearance.offColorId,screen.elements[0].colorId);
  assert.equal(next.buttonSheetAppearance.pulseColorId,next.buttonSheetAppearance.labelColorId);
  assert.equal(ui.ColorPalette.resolve(library,next.buttonSheetAppearance.labelColorId),'#223344');
  assert.equal(library.palette.length,defaults.length+3); // Local A, remapped A and the sheet label B.
  assert.equal(library.backgroundAssets.length,2);
  assert.equal(library.backgroundAssets.find(a=>a.id===screen.backgroundId).data,'other');
  assert.equal(library.palette.find(c=>c.id===screen.elements[0].colorId).color,'#445566');
  assert.deepEqual(state.palette,[...defaults,local]);
  assert.equal(state.backgroundAssets.length,1);
 });
 test(edition+' filters by panel, names the selected page and adds it to the draft only on submit',async()=>{
  const {ui,target,source}=fixture();
  const desktop=edition.includes('standalone');
  const search={value:'',focus(){}},name={focus(){},select(){}},submit={},status={};
  const list={children:[],append(group){this.children.push(group);},querySelector(){return this.children.find(group=>!group.hidden);}};
  const fields={'.copy-page-list':list,'[type=search]':search,'[type=submit]':submit,'[role=status]':status,'[data-copy-empty]':{}};
  const form={isConnected:true,elements:{namedItem:()=>name},querySelector:key=>fields[key]};
  const dialog={open:true,addEventListener(){},close(){this.open=false;}};
  let selected,watched=0;
  Object.assign(ui,{view:'config',sharedPanelIndex:[],workspaceEnvironment:()=>desktop?'desktop':'homey',panel:()=>target,
   modal(title,panelName,body){
    assert.equal(title,'Bestaande pagina kopiëren');
    assert.equal(panelName,target.name);
    assert.match(body,/id="copy-page-form"/);
   },$:key=>key==='#modal'?dialog:form,esc:String,studioError:String,designRevision:1,editor:null,panelDesign:{},
   mark(){},selectPage:id=>{selected=id;},
   IntersectionObserver:class{observe(){watched++;}},
   document:{createElement(tag){
    if(tag==='section')return {lastElementChild:{replaceWith(grid){this.grid=grid;}},
     querySelectorAll(){return this.lastElementChild.grid.children;},querySelector(){return this.querySelectorAll().find(b=>!b.hidden);}};
    if(tag==='div')return {children:[],append(button){this.children.push(button);}};
    return {dataset:{},setAttribute(){},closest(){return this;}};
   }}});
  await ui.openPageCopy(target);
  assert.match(list.children[0].innerHTML,/<h3>Panel<\/h3>/);
  assert.match(list.children[1].innerHTML,/<h3>Keuken<\/h3>/);
  assert.equal(watched,desktop?source.pages.length+target.pages.length:0);
  const option=list.children[1].querySelectorAll()[0];
  assert.equal(option.innerHTML.includes('copy-page-image'),desktop);
  search.value='keuken';
  search.oninput();
  assert.equal(list.children[0].hidden,true);
  await list.onclick({target:option});
  assert.equal(name.value,'Thuis');
  assert.equal(target.pages.length,1);
  name.value='Nieuwe naam';
  form.onsubmit({preventDefault(){}});
  assert.equal(target.pages.length,4);
  assert.equal(target.pages[1].id,selected);
  assert.equal(target.pages[1].name,'Nieuwe naam');
  assert.equal(source.pages[0].name,'Thuis');
 });
}
