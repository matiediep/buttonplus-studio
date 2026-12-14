'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const Pages=require('../vendor/studio/settings/device-pages');
const code=readFileSync(require.resolve('../vendor/studio/settings/panel-workspace-ui.js'),'utf8');

for(const controller of ['desktop','home-assistant','homey']){
 test(controller+' starter keeps Weather linked to its editable library entry',async()=>{
  const base=controller==='homey'?'../../homey-app':'../vendor/studio';
  const Starter=require(base+'/settings/starter-design');
  const OpenMeteo=require(base+'/lib/OpenMeteo');
  const provider=new OpenMeteo({load:()=>[],save:()=>{}});
  const clock={langCode:'en',timeZone:'Europe/Amsterdam'};
  const location={name:'Amsterdam',latitude:52.37,longitude:4.89,timeZone:clock.timeZone,radar:true};
  const weather=await Starter.weatherSources(async()=>location,input=>provider.select(input,{validate:false}),key=>key);
  const initial={version:1,screens:[],modules:[],panels:[],palette:require(base+'/settings/color-palette').defaults()};
  const panel={id:'abcdef',name:'Test'};
  const slots=[1,2,3],firmware='0.3.343';
  const sources={clock,weather,t:key=>key,catalog:{homey:controller==='homey',nativeHomeAssistant:controller==='home-assistant',devices:[]}};
  const state=controller==='home-assistant'
   ?require('../vendor/studio/settings/home-assistant-starter').starterDesign(Starter,initial,panel,
     {connectors:slots.map(id=>({id,type:1})),firmware},sources)
   :Starter.create(initial,{...panel,slots,firmware,...sources});
  const forecast=state.pageTemplates.find(item=>item.kind==='weather');
  assert.ok(forecast);
  assert.ok(Pages.templateIdsForPanel(state,panel.id).has(forecast.id));
  for(const page of state.panels[0].pages)assert.ok(state.pageTemplates.some(item=>item.id===page.templateId));
 });
}

test('general library shows a cached panel only once and keeps identical IDs isolated',async()=>{
 const state={panels:[{id:'btn_123456'}],pageTemplates:[{id:'same',name:'Primary'}]};
 const target={id:'abcdef',controller:'desktop',name:'Test'};
 const snapshot={owner:{kind:'desktop'},panelId:target.id,state:{panels:[{...target,pages:[{templateId:'same'}]}],
  pageTemplates:[{id:'same',name:'Weather (2)'},{id:'other',name:'Unused'}]}};
 const sections=[];
 const host={parentElement:{querySelector(){}},isConnected:true,append:item=>sections.push(item)};
 const grid={dataset:{},children:[{}],querySelectorAll:()=>[]};
 let html;
 const context={api:()=>assert.fail('unexpected request'),target,snapshot,state,view:'library',tab:'pages',
  configuration:{},catalog:{},panelId:'btn_123456',DevicePages:Pages,IconLibrary:{withCustom:(_,render)=>render()},
  ensureVisualExamples:async()=>{},$:()=>host,esc:value=>value,studioT:value=>value,
  pageTemplatesLibrary:()=>context.state.pageTemplates.map(item=>item.name).join(','),
  document:{addEventListener(){},createElement:tag=>tag==='template'
   ?{set innerHTML(value){html=value;},content:{querySelector:()=>grid}}:{append(item){this.grid=item;}}}};
 runInNewContext(code,context);
 runInNewContext("desktopPanelLogos=()=>'';sharedPanelIndex=[{id:'123456'},target];sharedPanelPreviews.set(target,{snapshot})",context);
 await context.mountDesktopPanelLibraries();
 assert.equal(html,'Weather (2)');
 assert.equal(sections.length,1);
 assert.equal(sections[0].grid.dataset.libraryPanel,target.id);
 assert.equal(snapshot.state.pageTemplates.length,2);
 assert.equal(context.state,state);
 assert.throws(()=>context.withWorkspaceDesign({snapshot},target,()=>{throw Error('preview');}),/preview/);
 assert.equal(context.state,state);
});
