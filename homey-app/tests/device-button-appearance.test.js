'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {validateState,compile}=require('../lib/StudioCompiler');
const roots=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)roots.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

// Bind a device through the same action editor as the plus menu.
function fixture(root){
 const ButtonFaces=require(root+'/button-faces');
 const bar={id:'bar',name:'Bar',actions:['none','none'],left:'',right:'',topLabels:['',''],
  buttonLayouts:[ButtonFaces.newLayout(),ButtonFaces.newLayout()]};
 const context={ButtonFaces,DisplayModel:require(root+'/display-model'),DevicePages:require(root+'/device-pages'),
  NumericActions:require(root+'/numeric-actions'),studioActionLocked:()=>false,structuredClone,
  document:{addEventListener(){}},editor:{kind:'modules',item:bar},catalog:{devices:[]}};
 vm.createContext(context);
 for(const name of ['button-module-ui','button-actions-ui'])
  vm.runInContext(fs.readFileSync(require.resolve(root+'/'+name),'utf8'),context);
 // Supply the chosen function together with other entities from the same device.
 function bind(device,cap='onoff',type='toggle',side=1,gesture='click'){
  const capability={id:cap,type:type==='set'?'number':'boolean',value:1,setable:true,getable:true};
  const source={id:'device',name:'Hue Play 1',...device,capabilities:[capability,...(device.capabilities||[])]};
  context.catalog.devices=[source];
  ButtonFaces.setAction(bar,side,type+'|||',gesture);
  context.setButtonDeviceTarget(side,source.id+'|'+cap,capability,gesture);
 }
 return {bind,bar,ButtonFaces,context};
}

for(const root of roots){
 test(root+' shows the light name on the selected key only, including after compilation',()=>{
  const {bar,bind,ButtonFaces}=fixture(root);
  bind({class:'socket',virtualClass:'light'});
  assert.deepEqual(bar.topLabels,['','Hue Play 1']);
  assert.equal(bar.actions[1],'toggle|device|onoff');
  assert.equal(bar.icons[0],null);
  assert.equal(bar.buttonLayouts[1].type,3);
  assert.equal(ButtonFaces.layoutFace({},bar,1,false).icon,'bulb');
  assert.equal(ButtonFaces.layoutFace({},bar,1,true).icon,'bulb-on');
  assert.notEqual(bar.iconColors[1],bar.iconColorsOn[1]);
  const state={version:1,screens:[],modules:[bar],panels:[{id:'p',name:'Panel',count:1,
   pages:[{id:'one',name:'One',enabled:true,screen:null,modules:['bar']}]}]};
  validateState(state);
  const row=compile(state,'p',{}).buttons[0][1];
  assert.equal(row.leftDevice,'none');
  assert.equal(row.leftOffSVG,'');
  assert.ok(row.rightOnSVG&&row.rightOffSVG&&row.rightOnSVG!==row.rightOffSVG);
  assert.deepEqual([row.leftTopText,row.rightTopText],['','Hue Play 1']);
 });
 test(root+' respects entity domains, classes, fallback and valid UTF-8 labels',()=>{
  for(const [device,cap,type,icon] of [
   [{id:'ha-device:multi',capabilities:[{id:'dim.light.strip'}]},'onoff.fan.desk','toggle','fan'],
   [{id:'ha-entity:light.wall'},'onoff.light.wall','on','bulb-on'],
   [{id:'ha-device:multi',capabilities:[{id:'dim.light.strip'}]},'onoff.switch.plug','off','power'],
   [{id:'ha-device:tv',capabilities:[{id:'state.media_player.tv',mediaClass:'tv'}]},'media_power.media_player.tv','on','tv'],
   [{class:'socket'},'onoff','off','plug'],[{class:'speaker'},'volume_set','set','speaker'],
   [{capabilities:[{id:'dim'}]},'onoff','toggle','bulb'],[{class:'unknown'},'onoff','toggle','power']
  ]){
   const {bar,bind,ButtonFaces}=fixture(root);
   bind({...device,name:'Éclairage 🔆 très très très long'},cap,type,0);
   assert.equal(bar.icons[0],icon);
   assert.ok(require(root+'/icon-library').get(icon));
   assert.equal(ButtonFaces.checkLayout(bar.buttonLayouts[0],bar.topLabels[0]),'');
   assert.ok(Buffer.byteLength(bar.topLabels[0])<=24);
   assert.equal(bar.topLabels[1],'');
  }
 });
 test(root+' preserves custom artwork on extra gestures or a replacement and after clearing one key',()=>{
  const {bind,bar,context}=fixture(root);
  bar.left='Buren';
  bar.topLabels[0]='Links';
  bind({class:'light'});
  bar.topLabels[1]='Bureau';
  bar.icons[1]='moon';
  bind({class:'socket'},'onoff','off',1,'double');
  bind({class:'fan'});
  assert.equal(bar.icons[1],'moon');
  assert.equal(bar.topLabels[1],'Bureau');
  context.resetModuleSide(bar,1);
  bind({name:'Ventilator',class:'fan'},'onoff','on',1,'longpress');
  assert.equal(bar.topLabels[1],'Ventilator');
  assert.equal(bar.icons[1],'fan');
  assert.equal(bar.left,'Buren');
  assert.equal(bar.topLabels[0],'Links');
 });
}
