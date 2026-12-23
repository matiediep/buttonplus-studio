'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Exercise the actual settings renderer and key handler without connecting to a controller.
function createSettings(edition){
 const desktop=edition!=='Homey';
 const root=edition==='HA'&&process.env.TEST_STAGED_HA?
  '../../home-assistant-studio/native/custom_components/buttonplus_studio/www':desktop?'../../standalone-studio/vendor/studio/settings':'../settings';
 const context=vm.createContext({
  window:desktop?{desktopStudio:edition==='Desktop'?{appUpdate:true}:{}}:{},
  catalog:{nativeHomeAssistant:edition==='HA'},
  document:{
   addEventListener(type,handler){if(type==='keydown')context.keydown=handler;},
   querySelector(selector){return {focus(){context.focus=selector;}};},
  },
  matchMedia:()=>({matches:context.compact}),
  studioT:value=>value,esc:value=>value,studioHostController:()=>'homey',
  controllerConnections:{homey:{},ha:{title:'Home Assistant',details:()=>true}},
  controllerConnectionStatus:()=> 'Connected',
  IconLibrary:{all:()=>[]},state:{panels:[]},paletteView:()=>'<h2>Palette</h2>',
  render(){context.html=run('configurationView()');},
 });
 const run=script=>vm.runInContext(script,context);
 run(fs.readFileSync(path.join(__dirname,root,'configuration.js'),'utf8'));
 run('configuration={panels:[]}');
 return {context,run};
}

for(const edition of ['Homey','Desktop','HA']){
 test(edition+' groups settings and moves focus in visible tab order',()=>{
  const {context,run}=createSettings(edition);
  context.render();
  assert.match(context.html,/Vormgeving[\s\S]*Verbindingen[\s\S]*Systeem/);
  const ids=Array.from(context.html.matchAll(/id="configuration-tab-(\w+)" role="tab"/g),match=>match[1]);
  assert.deepEqual(ids,['colors','icons','backgrounds','connections','mqtt',
   ...edition==='Homey'?[]:['dateTime'],...edition==='Desktop'?['appUpdates']:[],'firmware','manage']);
  const tabs=ids.map(value=>({dataset:{value},closest:()=>({querySelectorAll:()=>tabs})}));
  run('managementConfigurationView=()=>""');
  context.keydown({key:'ArrowUp',target:{closest:()=>tabs[0]},preventDefault(){}});
  assert.equal(context.focus,'#configuration-tab-manage');
  context.keydown({key:'Home',target:{closest:()=>tabs.at(-1)},preventDefault(){}});
  assert.equal(context.focus,'#configuration-tab-colors');
  context.keydown({key:'ArrowDown',target:{closest:()=>tabs[0]},preventDefault(){}});
  assert.equal(context.focus,'#configuration-tab-icons');
  assert.match(context.html,/data-action="custom-icon-choose"/);
 });
 test(edition+' separates the mobile overview, connection status and detail',()=>{
  const {context,run}=createSettings(edition);
  context.compact=true;
  run('selectSettingsSection("colors",true)');
  assert.match(context.html,/Home Assistant · <span data-connection-status="ha">Connected/);
  assert.doesNotMatch(context.html,/role="tab"|Palette|settings-back/);
  run('selectSettingsSection("colors")');
  assert.match(context.html,/Alle instellingen[\s\S]*Palette/);
  assert.doesNotMatch(context.html,/configuration-tabs/);
  assert.equal(context.focus,'.settings-back');
  run('selectSettingsSection("colors",true)');
  assert.equal(context.focus,'#configuration-tab-colors');
  context.compact=false;
  context.render();
  assert.match(context.html,/role="tablist"[\s\S]*role="tabpanel"[\s\S]*Palette/);
 });
}

test('Desktop keeps the same icon tab after connecting Homey',()=>{
 const {context,run}=createSettings('Desktop');
 run('configuration.homeyConnection={connected:true};selectSettingsSection("icons")');
 assert.equal(context.html.match(/id="configuration-tab-icons"/g).length,1);
 assert.match(context.html,/data-action="custom-icon-choose"/);
});
