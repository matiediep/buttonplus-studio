'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

for(const base of ['../settings','../../standalone-studio/vendor/studio/settings']){
 // Run the same view functions as the editor with an empty local library.
 const file=name=>path.resolve(__dirname,base,name+'.js');
 const source=name=>fs.readFileSync(file(name),'utf8');
 test(base+' opens Pages first and keeps both routes after closing the introduction',()=>{
  const context=vm.createContext({
   document:{addEventListener(){},querySelector:()=>({addEventListener(){}})},window:{},setInterval(){},studioT:key=>key,
   panelAvailabilityView:()=>'',DisplayModel:require(file('display-model')),DevicePages:require(file('device-pages')),localStorage:{getItem:()=>null,setItem(){}},
  });
  for(const name of ['studio','device-pages-ui','quick-start','screen-groups-ui'])vm.runInContext(source(name),context);
  const render=expression=>vm.runInContext(expression,context);
  assert.equal(render('tab'),'pages');
  for(const kind of render('Object.keys(pageTemplateTitles)')){
   const custom=['fixed','switch'].includes(kind);
   assert.equal(context.belongsToPageRoute(kind,false),custom);
   assert.equal(context.belongsToPageRoute(kind,true),kind==='pin');
  }
  const first=render('libraryView()');
  assert.match(first,/data-studio-tip="panel-library-intro"/);
  assert.match(first,/Sjablonen[\s\S]*Onderdelen beheren/);
  assert.doesNotMatch(first,/role="tablist"/);
  assert.match(render("tab='screens';libraryView()"),/Hoofdschermen[\s\S]*Knopschermen/);
  render("tab='pages'");
  assert.match(first,/data-value="custom"/);
  assert.match(first,/data-value="pin"/);
  assert.doesNotMatch(first,/data-value="modules"/);
  render("state.pageTemplates=[{id:'energy',kind:'energy',name:'Mijn energiepagina'}]");
  assert.doesNotMatch(render('libraryView()'),/Mijn energiepagina/);
  render("dismissStudioTip('panel-library-intro')");
  const next=render('libraryView()');
  assert.doesNotMatch(next,/class="library-help"/);
  assert.match(next,/Hoe werkt het\?/);
  assert.match(next,/Zelf samenstellen[\s\S]*PIN-scherm/);
  assert.match(render('panelLibraryIntro(true)'),/Begrepen/);
  const panels=render('panelsView()');
  assert.doesNotMatch(panels,/library-routes|footnote|addcard/);
  assert.equal(panels.match(/data-action="new-panel"/g).length,1);
  context.StudioLanguage=require(file('studio-language'));
  for(const lang of ['nl','en','de','es']){
   const html=context.StudioQuickStart.view('homey',lang);
   assert.match(html,/class="quick-start-steps"/);
   assert.match(html,/data-action="controller-usb-access"/);
   assert.doesNotMatch(html,/data-action="new-page-template"/);
   assert.doesNotMatch(html,/class="library-routes"/);
  }
 });
 test(base+' keeps draft and panel progress independent',()=>{
  const context=vm.createContext({document:{addEventListener(){}},studioT:key=>key,designRevision:3,lastSavedRevision:2});
  vm.runInContext(source('configuration'),context);
  const p={id:'a',dirty:false};
  const live={id:'a',available:true,needsDeploy:false,hasApplied:true};
  context.live=live;
  vm.runInContext('configuration={panels:[live]}',context);
  assert.equal(context.draftNotice(),'Nog niet opgeslagen');
  assert.equal(context.panelDelivery(p).label,'Paneel is bijgewerkt');
  p.dirty=true;
  context.lastSavedRevision=3;
  assert.equal(context.draftNotice(),'Opgeslagen in Studio');
  assert.equal(context.panelDelivery(p).label,'Nog niet op paneel geplaatst');
  live.designConflict=true;
  assert.equal(context.panelDelivery(p).label,'Ander ontwerp op paneel');
  live.available=false;
  assert.equal(context.panelDelivery(p).label,'Paneel niet bereikbaar');
  assert.equal(context.panelSendStatus(p).disabled,true);
 });
}
