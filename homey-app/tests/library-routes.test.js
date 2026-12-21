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
 test(base+' has no library route or template launcher in the menu or panel overview',()=>{
  const context=vm.createContext({
   document:{addEventListener(){},querySelector:()=>({addEventListener(){}})},window:{},setInterval(){},studioT:key=>key,
   panelAvailabilityView:()=>'',DisplayModel:require(file('display-model')),DevicePages:require(file('device-pages')),localStorage:{getItem:()=>null,setItem(){}},
  });
  for(const name of ['studio','device-pages-ui','quick-start'])vm.runInContext(source(name),context);
  assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname,base,'index.html'),'utf8'),/screen-groups-ui/);
  assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname,base,'studio.css'),'utf8'),/librarygrid|library-tab|library-group|libcard/);
  assert.doesNotMatch(source('studio')+source('device-pages-ui'),/delete-design|deleteLibraryDesign|save-design|screenEditorWorkspace|design-workspace/);
  assert.doesNotMatch(source('device-picker')+source('button-module-ui'),/new-module-device|module-create-review/);
  const render=expression=>vm.runInContext(expression,context);
  assert.doesNotMatch(source('studio'),/libraryView|library-help|data-value="library"|panel-library-intro/);
  assert.doesNotMatch(source('panel-workspace-ui'),/workspaceLibraryGrid|data-library-workspace/);
  assert.match(source('panel-design-ui'),/Kant-en-klare module toevoegen/);
  assert.match(source('panel-design-ui'),/Bestaande pagina kopiëren/);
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
