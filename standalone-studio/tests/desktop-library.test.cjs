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
  const layout=state.panels[0],home=layout.pages[0];
  const sheets=Pages.buttonSheets(layout,home);
  assert.equal(sheets.length,controller==='desktop'?1:2);
  for(const page of layout.pages){
   if(page.buttonSheetOf){
    assert.equal(page.buttonSheetOf,home.id);
    assert.equal(page.templateId,undefined);
    assert.equal(page.screen,null);
   }else assert.ok(state.pageTemplates.some(item=>item.id===page.templateId));
  }
 });
}

test('panel previews keep identical IDs isolated without a separate library',async()=>{
 const state={panels:[{id:'btn_123456'}],pageTemplates:[{id:'same',name:'Primary'}]};
 const target={id:'abcdef',controller:'desktop',name:'Test'};
 const snapshot={owner:{kind:'desktop'},panelId:target.id,state:{panels:[{...target,pages:[{templateId:'same'}]}],
  pageTemplates:[{id:'same',name:'Weather (2)'},{id:'other',name:'Unused'}]}};
 const context={api:assert.fail,state,configuration:{},catalog:{},panelId:'btn_123456',DevicePages:Pages,
  IconLibrary:{withCustom:(_,render)=>render()},document:{addEventListener(){}}};
 runInNewContext(code,context);
 assert.equal(context.mountDesktopPanelLibraries,undefined);
 assert.equal(context.withWorkspaceDesign({snapshot},target,()=>context.state.pageTemplates[0].name),'Weather (2)');
 assert.equal(snapshot.state.pageTemplates.length,2);
 assert.equal(context.state,state);
 assert.throws(()=>context.withWorkspaceDesign({snapshot},target,()=>{throw Error('preview');}),/preview/);
 assert.equal(context.state,state);
});
