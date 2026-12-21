'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const roots=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)roots.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
const source='jasper|speaker_playing';
const jasper={id:'jasper',name:'Jasper',class:'speaker',capabilities:[{id:'speaker_playing',getable:true}]};

/** Mount a single property picker without an image preview or playback APIs. */
function fixture(root){
 const retry={remove(){this.hidden=true;}};
 const picker={value:source,disabled:true,isConnected:true,options:[{}],closest:()=>({nextElementSibling:retry}),
  setAttribute(){},removeAttribute(){},replaceChildren(...options){this.options=options;}};
 const ctx=vm.createContext({editor:{},state:{},window:{},catalog:{selectiveLive:true,devices:[]},
  DevicePages:require(root+'/device-pages'),DisplayModel:require(root+'/display-model'),MqttModel:require(root+'/mqtt-model'),
  Option:class{constructor(text,value,defaultSelected,selected){Object.assign(this,{text,value,selected});}},
  queueMicrotask,document:{addEventListener(){},querySelectorAll:()=>[picker]},esc:String,studioT:x=>x,
  screenEditorSections:(_name,sections)=>sections[0][2]});
 vm.runInContext(fs.readFileSync(require.resolve(root+'/artwork-ui.js'),'utf8'),ctx);
 return {ctx,picker,retry};
}
for(const root of roots){
 for(const button of [false,true])test(root+' restores the saved player without a preview, button='+button,async()=>{
  const {ctx,picker}=fixture(root);
  const object={type:'artwork',source,preference:'auto',fit:'fit',x:0,y:0,width:40,height:40,boxHeight:40,radius:0,pause:true,fallback:'hide'};
  let calls=0;
  ctx.ensureEditorCatalogue=async()=>{calls++;ctx.catalog={...ctx.catalog,complete:true,devices:[jasper]};return true;};
  const loading=ctx.artworkFields(object,button);
  assert.match(loading,/disabled.*jasper\|speaker_playing.*Mediaspelers laden…/);
  assert.doesNotMatch(loading,/Niet beschikbaar/);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(picker.disabled,false);
  assert.equal(picker.options.find(o=>o.selected).text,'Jasper');
  assert.match(ctx.artworkFields(object,button),/selected>Jasper/);
  assert.equal(calls,1);
  assert.equal(object.source,source);
 });
 test(root+' distinguishes errors from a missing player and keeps the original value',async()=>{
  const {ctx,picker,retry}=fixture(root);
  ctx.ensureEditorCatalogue=async()=>false;
  await ctx.fillArtworkPlayer(picker);
  assert.match(picker.options[0].text,/mislukt/);
  assert.equal(retry.hidden,false);
  ctx.ensureEditorCatalogue=async()=>true;
  await retry.onclick();
  assert.equal(picker.options[0].text,'Niet beschikbaar');
  assert.equal(picker.options[0].value,source);
  assert.equal(retry.hidden,true);
 });
 test(root+' uses HA entities and ignores detached properties',async()=>{
  const {ctx,picker}=fixture(root);
  ctx.catalog={nativeHomeAssistant:true,homey:false,devices:[{id:'ha',capabilities:[{id:'state.media_player.jasper',title:'Jasper',getable:true}]}]};
  picker.value='ha|state.media_player.jasper';
  ctx.ensureEditorCatalogue=async()=>true;
  await ctx.fillArtworkPlayer(picker);
  assert.equal(picker.options.find(o=>o.selected).text,'Jasper');
  picker.isConnected=false;
  ctx.catalog.devices=[];
  const options=picker.options;
  await ctx.fillArtworkPlayer(picker);
  assert.equal(picker.options,options);
 });
 test(root+' shares Desktop discovery and discards results after an editor switch',async()=>{
  const {ctx,picker}=fixture(root);
  ctx.catalog.homey=false;
  let calls=0;
  ctx.window.desktopStudio={request:async(method,path)=>{
   calls++;assert.equal(method,'GET');assert.equal(path,'/desktop/media-players');
   return [{name:'Jasper',status:source}];
  }};
  const pending=Promise.all([ctx.fillArtworkPlayer(picker),ctx.loadArtworkPlayers(ctx.editor)]);
  ctx.editor={};
  await pending;
  assert.equal(calls,1);
  assert.equal(ctx.catalog.localMedia,undefined);
  await ctx.fillArtworkPlayer(picker);
  assert.equal(picker.options.find(o=>o.selected).text,'Jasper');
 });
}
