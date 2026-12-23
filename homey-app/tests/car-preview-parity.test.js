'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');

const desktop='../../standalone-studio/vendor/studio/settings';
const editions=[['Homey','../settings',{homey:true}],['Desktop + Homey',desktop,{homey:true}],
 ['Desktop',desktop,{homey:false}]];
if(process.env.TEST_STAGED_HA)editions.push(['Home Assistant','../../home-assistant-studio/native/custom_components/buttonplus_studio/www',{nativeHomeAssistant:true,homey:false}]);

for(const [name,root,catalog] of editions){
 test(name+' routes vehicle preview clicks only for its own controller',async()=>{
  const dir=resolve(__dirname,root);
  const ha=catalog.nativeHomeAssistant||!catalog.homey;
  const device=ha?'ha-device:ev':'ev',heat=ha?'onoff.switch.ev_preheating':'climate_control',charge=ha?'onoff.switch.ev_charging':'charge';
  const template={id:'ev',kind:'car',device,fields:{charging:charge},controls:{heat,charge}};
  const pg={id:'pg',name:'Auto',templateId:'ev'},p={id:'p',count:3,pages:[pg]};
  let entries;
  const calls=[];
  const context=vm.createContext({catalog,sharedPanelEditor:null,location:{protocol:'file:'},
   state:{panels:[p],pageTemplates:[template]},DevicePages:require(dir+'/device-pages'),
   DisplayModel:require(dir+'/display-model'),MqttModel:require(dir+'/mqtt-model'),
   document:{addEventListener(){}},studioT:String,activePreviewSubview:()=>null,
   screenHTML:()=>'',displayPreviewRgbAttribute:()=>'',esc:String,testPreviewButton:(_,action)=>calls.push(action)});
  for(const file of ['connections-ui','device-pages-ui'])vm.runInContext(readFileSync(dir+'/'+file+'.js','utf8'),context);
  context.templateShortcutBars=(_,__,items)=>{entries=items;return '';};
  context.carPagePreview(p,pg,template,false,true);
  assert.equal(entries[4][0],'car:charge');
  const button={closest:()=>({dataset:{devicePreviewPanel:'p',devicePreviewPage:'pg'}})};
  for(const i of [3,5,6])if(entries[i][0])await context.navigateDevicePagePreview(entries[i][0],button);
  assert.deepEqual(calls,name==='Desktop'?[]:['on|'+device+'|'+heat,'on|'+device+'|'+charge,'off|'+device+'|'+charge]);
  p.count=1;
  context.carPagePreview(p,pg,template,false,true);
  assert.equal(entries[4][0],name==='Desktop'?'':'toggle|'+device+'|'+charge);
 });
}
