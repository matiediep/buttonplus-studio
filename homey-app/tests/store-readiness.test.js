'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Language=require('../settings/studio-language');
const {localized}=require('../lib/StudioLanguage');
const root=path.join(__dirname,'..');
const strip=value=>Array.isArray(value)?value.map(strip):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>!['title','titleFormatted','hint','placeholder'].includes(key)).map(([key,val])=>[key,strip(val)])):value;
test('store text changes preserve all existing Flow IDs, arguments, tokens, values and filters',()=>{
 const baseline=require('./flow-contract.json');
 for(const [rel,expected] of Object.entries(baseline)){
  const card=JSON.parse(fs.readFileSync(path.join(root,'.homeycompose/flow',rel),'utf8'));
  const contract = structuredClone(expected);
  if (/^actions\/(?:switch_|.*(?:led_rgb|_svg|_label|_text))/.test(rel)) contract.deprecated=true;
  if (rel==='actions/set_dim.json') delete contract.deprecated;
  for (const argument of contract.args || []) {
   const index = argument.values?.findIndex(value => value.id === 'double') ?? -1;
   if (index >= 0) argument.values.splice(index + 1, 0, {id:'triple'});
  }
  if (rel.startsWith('triggers/') && rel.includes('button')) {
   if (!contract.tokens.some(token=>token.name==='page')) contract.tokens.push({name:'page',type:'number',example:'1'});
   contract.tokens.push({name:'page_name',type:'string',example:'Home'});
  }
  assert.deepEqual(strip(card),contract,rel);
  for(const lang of ['en','nl','fr']){
   assert.ok(card.title[lang],rel+lang);assert.doesNotMatch(card.title[lang],/[()]/);
   if(card.titleFormatted){assert.ok(card.titleFormatted[lang]);assert.doesNotMatch(card.titleFormatted[lang],/[()]/);}
  }
 }
});
test('shared language engine uses fallback, translates validation labels and preserves user names and error identity',async()=>{
 assert.equal(Language.normalize('FR-be'),'fr');assert.equal(Language.normalize('de-AT'),'de');
 assert.equal(Language.normalize('es-MX'),'es');assert.equal(Language.normalize('sv-SE'),'en');
 assert.equal(Language.text('Mijn huis','fr'),'Ma maison');
 assert.equal(Language.message('A user supplied name','fr'),'A user supplied name');
 const err=Object.assign(new Error('Het paneel is niet verbonden.'),{code:'PANEL_OFFLINE'});
 await assert.rejects(localized({i18n:{getLanguage:()=> 'en'}},()=>{throw err;}),error=>error===err&&error.code==='PANEL_OFFLINE'&&error.message==='The panel is disconnected.');
 const phrase='Ongeldige waarde voor ⟦0⟧.';
 if(Language.text(phrase,'en')!==phrase)assert.doesNotMatch(Language.message('Ongeldige waarde voor Temperatuurcorrectie.','en'),/Temperatuurcorrectie/);
});

test('the Node language engine loads a catalogue only when that language is used',()=>{
 const filename=path.join(root,'settings/studio-language.js');
 const source=fs.readFileSync(filename,'utf8');
 const load=require('node:module').createRequire(filename);
 const requests=[];
 const context={module:{exports:{}},require(file){requests.push(file);return load(file);}};
 require('node:vm').runInNewContext(source,context,{filename});
 const engine=context.module.exports;
 assert.deepEqual(requests,[]);
 assert.equal(engine.text('Mijn huis','fr'),'Ma maison');
 assert.equal(engine.text('Mijn huis','fr'),'Ma maison');
 assert.deepEqual(requests,['./studio-server-locales/fr.json']);
 assert.equal(engine.text('Mijn huis','nl'),'Mijn huis');
 assert.deepEqual(requests,['./studio-server-locales/fr.json','./studio-server-locales/nl.json']);
});
test('neutral first-run design has no personal devices or automatic device actions',()=>{
 const Studio=require('../lib/Studio');
 const app={homey:{i18n:{getLanguage:()=> 'en'}}};
 const state=new Studio(app).seed();
 assert.equal(state.screens[0].name,'Home overview');
 assert.doesNotMatch(JSON.stringify(state),/Diepenveen|Hue motion|Spotjes/);
 assert.ok(state.modules.flatMap(m=>m.actions).every(a=>a==='none'));
 assert.equal(state.modules.length,8);
 assert.ok(state.modules.every(m=>m.icons?.length===2));
 assert.ok(state.screens[0].elements.some(e=>e.type==='icon'&&e.icon==='home'));
 assert.ok(state.screens[0].elements.some(e=>e.source==='studio-system|panel_ip'));
});

test('new panels omit the retired diagnostics page and keep selectable diagnostics sources',async()=>{
 const Studio=require('../lib/Studio');
 const SystemValues=require('../settings/system-values');
 const {compileDesign}=require('../lib/native/CompileDesign');
 const studio=new Studio({homey:{i18n:{getLanguage:()=> 'nl'}}});
 const Starter=require('../settings/starter-design');
 const state=Starter.create(studio.seed(),{id:'p',name:'Panel 1',slots:[1],firmware:'0.3.77',
  catalog:{},weather:[],clock:{langCode:'nl'},t:key=>key});
 assert.equal(state.panels[0].pages[0].name,'Thuis');
 assert(state.panels[0].pages.every(page=>!page.id.startsWith('diagnostics')));
 assert(!state.screens.some(screen=>screen.id==='panel-diagnostics'));
 const {pageCount,values}=await compileDesign(state,'p',{info:{firmware:'0.3.77',connectors:[{type:2,id:0},{type:1,id:1}]}});
 assert.equal(pageCount,state.panels[0].pages.length);
 assert(!values.some(value=>value.source==='studio-system|panel_cpu0'));
 const diagnostics={cpu0Percent:0,cpu1Percent:9,flashBytes:16777216,unassignedFlashBytes:4194304,
   instructionCacheBytes:16384,dataCacheBytes:32768,firmware:'0.3.77',slot:'app1',lux:0};
 const caps=new Map(SystemValues.capabilities(undefined,'192.168.1.12',new Date(),diagnostics).map(c=>[c.id,c.value]));
 for(const key of ['cpu0','cpu1','ram','psram','flash','slot_free','icache','dcache','lux','firmware','mac','ip'])
   assert(caps.has('panel_'+key),key);
 assert.equal(caps.get('panel_cpu0'),'0%');
 assert.equal(caps.get('panel_lux'),'0 lx');
 assert.equal(caps.get('panel_flash'),'4.00 / 16.00 MiB');
 assert.equal(caps.get('panel_icache'),'16 KiB');
 assert.equal(caps.get('panel_firmware'),'0.3.77 · app1');
});


test('retired diagnostics are removed from the draft and applied snapshot independently',async()=>{
 const Studio=require('../lib/Studio');
 const store=new Map();
 const studio=new Studio({homey:{i18n:{getLanguage:()=> 'nl'},settings:{get:key=>store.get(key),set:(key,value)=>store.set(key,value)}}});
 const device={getName:()=> 'Panel 1',getData:()=>({id:'p'}),getSettings:()=>({}),nativeDesignReady:true};
 const applied=studio.seed();
 const panel={id:'p',name:'Panel 1',count:0,pages:[
  {id:'home-p',name:'Thuis',screen:'home',modules:[],enabled:true},
  {id:'weather-p',name:'Buiten',screen:'weather',modules:[],enabled:true},
 ]};
 applied.panels.push(panel);
 const retired='starter-p-panel-diagnostics-2';
 applied.screens.push({id:retired,name:'Oude diagnose',elements:[]},{id:'custom',name:'Diagnose',elements:[]});
 applied.globalElements=[{type:'text',text:'Label',allScreens:true,hiddenOnScreens:[retired,'custom']}];
 panel.pages.push({id:'diagnostics-p',name:'Diagnose',screen:retired,modules:[],enabled:true},
   {id:'custom-page',name:'Diagnose',screen:'custom',modules:[],enabled:true});
 const draft=structuredClone(applied);
 draft.panels[0].pages[0].name='Concept';
 store.set('studioState',draft);
 store.set('studioApplied',{p:{state:applied,active:true,verified:true}});
 studio.deploy=async(id,{state})=>{
   assert.equal(id,'p');
   assert.equal(state.panels[0].pages[0].name,'Thuis');
   assert.deepEqual(state.panels[0].pages.map(page=>page.screen),['home','weather','custom']);
   assert.deepEqual(state.globalElements[0].hiddenOnScreens,['custom']);
 };
 studio.designs.migrateDraft();
 await studio.retireDiagnosticsOnPanel(device);
 assert.equal(DesignStorage.draft(store).panels[0].pages[0].name,'Concept');
 assert.deepEqual(DesignStorage.draft(store).panels[0].pages.map(page=>page.screen),['home','weather','custom']);
});

test('system values for an applied design format only the requested date and weather labels',t=>{
 const SystemValues=require('../settings/system-values');
 const weather=require('../settings/weather-templates');
 const formatDay=t.mock.method(weather,'dayLabel');
 const bindings=['date-day','weather-day-0-relative','weather-day-1-relative'].map(id=>({source:SystemValues.id+'|'+id}));
 bindings.push({source:'device|temperature'},{});
 const selected=SystemValues.selectedIds(bindings,new Set(bindings.slice(0,2).map(binding=>binding.source)));
 const now=new Date('2026-11-25T12:00:00Z');
 const values=SystemValues.capabilities(undefined,undefined,now,undefined,selected);
 assert.deepEqual(values.map(value=>value.id),['date-day','weather-day-0-relative']);
 assert.equal(formatDay.mock.callCount(),1);
 assert.deepEqual(SystemValues.capabilities(undefined,undefined,now,undefined,new Set()),[]);
 const choices=SystemValues.capabilities(undefined,undefined,now);
 assert.equal(choices.filter(value=>value.id.startsWith('weather-day-')).length,15);
 assert.deepEqual(values,choices.filter(value=>selected.has(value.id)));
});

test('Homey settings boot in the main document and stops when the document is hidden',async()=>{
 const vm=require('node:vm'),document={hidden:false},calls=[];
 const index=fs.readFileSync(path.join(root,'settings/index.html'),'utf8');
 assert.doesNotMatch(index,/studio-host|<iframe/);
 assert(index.indexOf('src="homey-bootstrap.js')<index.indexOf('src="/homey.js"'));
 // The platform script checks $.fn before Studio declares its DOM selector.
 const homeyScript='<script src="/homey.js" data-origin="settings"></script>';
 assert(index.includes(homeyScript));
 assert(index.indexOf(homeyScript)<index.indexOf('src="studio.js'));

 const source=fs.readFileSync(path.join(root,'settings/studio.js'),'utf8');
 const script=source.slice(source.indexOf('let homeyBridge'),source.indexOf('function api'));
 const context=vm.createContext({IntersectionObserver:class {},document,setInterval,clearInterval,homeyReady:false,
  boot:async()=>calls.push('open')});
 vm.runInContext(script,context);
 await vm.runInContext('homeyBridge={};syncStudioVisibility();studioOpening',context);
 assert.deepEqual(calls,['open']);
 document.hidden=true;
 assert.equal(vm.runInContext('studioVisible()',context),false);
});

test('the Homey webview is shown even while Studio bootstrap is pending',()=>{
 const vm=require('node:vm'),calls=[];
 const homey={ready:()=>calls.push('ready')};
 const context=vm.createContext({window:{},startStudio:()=>calls.push('start')});
 const run=file=>vm.runInContext(fs.readFileSync(path.join(root,'settings',file),'utf8'),context);
 run('homey-bootstrap.js');
 context.window.onHomeyReady(homey);
 assert.deepEqual(calls,['ready']);
 run('homey-settings-ready.js');
 assert.deepEqual(calls,['ready','start']);
});

test('returning to a shared panel reloads unseen covers only when the device picker needs them',async()=>{
 const vm=require('node:vm');
 for(const edition of ['../settings','../../standalone-studio/vendor/studio/settings']){
  const source=fs.readFileSync(path.resolve(__dirname,edition,'studio.js'),'utf8');
  const script=source.slice(source.indexOf('let homeyBridge'),source.indexOf('function api'));
  const document={hidden:true,querySelectorAll:()=>[]};
  const calls=[];
  const covers=['bath','right','bedroom','left'].map(id=>({id,name:id,capabilities:[
   {id:'windowcoverings_set',type:'number',getable:true,setable:true},
  ]}));
  const sync=fs.readFileSync(path.resolve(__dirname,edition,'controller-sync-ui.js'),'utf8');
  const pages=require(path.resolve(__dirname,edition,'device-pages.js'));
  const design={panels:[{id:'p',name:'Panel 1'}]};
  const context=vm.createContext({
   document,setInterval,clearInterval,homeyReady:true,state:design,configuration:{},
   sharedPanelEditor:{},catalog:{selectiveLive:true,complete:true,devices:covers,flows:[{}]},releaseUnusedInfoAssets(){},
   configurationSaving:false,publishingPanelId:null,customIconsBusy:false,editor:null,
   configurationEdits:new Map(),rearLightingDrafts:new Map(),hasPaletteEdits:()=>false,$:()=>null,
   refreshControllerValues:async()=>{context.catalog.devices=covers.slice(0,3);calls.push('values');},
   api:async(method,route)=>{calls.push(route);return {devices:covers,flows:[]};},
   refreshPanelMetadata:async()=>calls.push('metadata'),
   render:()=>calls.push('render'),boot:async()=>assert.fail('shared workspace should not boot again'),
  });
  vm.runInContext(script,context);
  vm.runInContext(sync.slice(sync.indexOf('let catalogueLoad;'),sync.indexOf('async function openWithEditorCatalogue')),context);
  vm.runInContext('homeyBridge={};syncStudioVisibility();',context);
  assert.equal(context.state,design);
  assert.equal(context.catalog.devices.length,0);
  assert.equal(context.homeyReady,true);
  document.hidden=false;
  await vm.runInContext('syncStudioVisibility();studioOpening',context);
  assert.deepEqual(calls,['values','metadata','render']);
  await vm.runInContext('ensureEditorCatalogue()',context);
  const used=new Set(pages.coverDevices(covers.slice(0,3)).map(device=>device.id));
  const available=pages.coverDevices(context.catalog.devices).filter(device=>!used.has(device.id));
  assert.deepEqual(available.map(device=>device.name),['left']);
  await vm.runInContext('ensureEditorCatalogue()',context);
  assert.deepEqual(calls,['values','metadata','render','/studio/editor/catalogue']);
  assert.equal(context.state,design);
 }
});
