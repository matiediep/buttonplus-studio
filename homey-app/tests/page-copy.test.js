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
  const ui=vm.createContext({DevicePages,DisplayModel,structuredClone,state,sharedPanelEditor:null,sharedPanelIndex:[{id:'btn_to'},{id:'remote'}],
   ButtonFaces:require(file('button-faces')),ColorPalette:require(file('color-palette')),BackgroundAssets:require(file('background-assets')),
   studioT:key=>key,newStudioUuid:require('node:crypto').randomUUID,document:{addEventListener(){}}});
  for(const name of ['device-pages-ui','page-copy-ui'])vm.runInContext(readFileSync(file(name),'utf8'),ui);
  return {state,source,target,pg,ui};
 }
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
 test(edition+' lists the draft first and preserves links on the same panel',()=>{
  const {ui,state,source,pg,target}=fixture();
  assert.deepEqual(Array.from(ui.copyPageSources(target),item=>(item.panel||item.target).id),['to','from','remote']);
  const {library,next}=ui.preparePageCopy(state,source,pg,source);
  assert.equal(library,state);
  assert.notEqual(next.id,pg.id);
  assert.deepEqual(next.navigation,pg.navigation);
  assert.equal(next.screen,pg.screen);
 });
 test(edition+' transfers nested screens, parks missing bars and resolves only unique routes without writes',()=>{
  const {ui,state,source,target,pg}=fixture();
  const before=structuredClone(state);
  const {library,next,missing}=ui.preparePageCopy(state,source,pg,target);
  assert.deepEqual(state,before);
  assert.notEqual(next.screen,'s');
  assert.equal(next.modules[0],null);
  assert.equal(next.parkedModules[1],library.modules.at(-1).id);
  assert.equal(library.modules.at(-1).actions[0],'page|l');
  assert.equal(library.screens.at(-2).mainButtons.actions[0],'screen|'+library.screens.at(-1).id);
  assert.equal(next.navigation[1].page,'l');
  assert.equal(next.navigation[1].gesture,'double');
  assert.equal(next.navigation[2],undefined);
  assert.deepEqual([...missing],['Overig']);
  target.pages.push({...target.pages[0],id:'dup'});
  assert.equal(ui.preparePageCopy(state,source,pg,target).next.navigation[1],undefined);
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
  target.pages.length=15;
  assert.throws(()=>ui.preparePageCopy(state,source,pg,target),/vijftien/);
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
  remote.screens[0].backgroundId='img';
  remote.screens[0].elements=[{type:'text',colorId:'a',color:'#445566'}];
  const source=remote.panels[0];
  const {library,next}=ui.preparePageCopy(remote,source,source.pages[0],target);
  const screen=library.screens.find(s=>s.id===next.screen);
  assert.equal(library.palette.length,defaults.length+2);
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
   modal(){},$:key=>key==='#modal'?dialog:form,esc:String,studioError:String,designRevision:1,editor:null,panelDesign:{},
   rememberPanelChange:scope=>assert.equal(scope,'page-copy'),mark(){},selectPage:id=>{selected=id;},
   IntersectionObserver:class{observe(){watched++;}},
   document:{createElement(tag){
    if(tag==='section')return {lastElementChild:{replaceWith(grid){this.grid=grid;}},
     querySelectorAll(){return this.lastElementChild.grid.children;},querySelector(){return this.querySelectorAll().find(b=>!b.hidden);}};
    if(tag==='div')return {children:[],append(button){this.children.push(button);}};
    return {dataset:{},setAttribute(){},closest(){return this;}};
   }}});
  await ui.openPageCopy(target);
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
  assert.equal(target.pages.length,2);
  assert.equal(target.pages.at(-1).id,selected);
  assert.equal(target.pages.at(-1).name,'Nieuwe naam');
  assert.equal(source.pages[0].name,'Thuis');
 });
}
