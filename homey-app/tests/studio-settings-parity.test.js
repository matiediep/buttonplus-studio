'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');

const desktop='../../standalone-studio/vendor/studio/settings';
const editions=[
 ['Homey','../settings',{homey:true}],
 ['Desktop',desktop,{homey:false}],
 ['Desktop + Homey',desktop,{homey:true}],
];
if(process.env.TEST_STAGED_HA)editions.push(['Home Assistant','../../home-assistant-studio/native/custom_components/buttonplus_studio/www',{nativeHomeAssistant:true,homey:false}]);

for(const [name,root,catalog] of editions){
 test(name+' exposes the icon library once under appearance',()=>{
  const window=name.startsWith('Desktop')?{desktopStudio:{}}:{};
  const context=vm.createContext({window,catalog,document:{addEventListener(){}}});
  vm.runInContext(readFileSync(resolve(__dirname,root,'configuration.js'),'utf8'),context);
  context.config=window.desktopStudio&&catalog.homey?{homeyConnection:{connected:true}}:{};
  const groups=vm.runInContext('configuration=config;settingsGroups()',context);
  assert.equal(groups.find(([group])=>group==='Vormgeving')[1].filter(([key])=>key==='icons').length,1);
 });
}
