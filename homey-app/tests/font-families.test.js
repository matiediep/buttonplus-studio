'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const directory of ['..','../../standalone-studio/vendor/studio']) {
 const base=path.resolve(__dirname,directory),load=file=>require(path.join(base,file));
 test(`${directory}: selected fonts survive compilation on main text, clock, buttons and labels`,async()=>{
  const {compileDesign}=load('lib/native/CompileDesign');
  const state={version:1,screens:[{id:'s',name:'Screen',elements:[
   {type:'text',text:'Roboto',fontFamily:'roboto',fontSize:1,x:0,y:0,width:90},
   {type:'value',source:'clock|time',fontFamily:'roboto-condensed',fontPixels:32,x:0,y:30,width:90},
  ]}],modules:[{id:'m',name:'Buttons',left:'Hello',right:'Next',actions:['none','next'],topLabels:['Label',''],
   buttonLayouts:[{type:4,size:27,fontFamily:'roboto-condensed',labelFontFamily:'roboto',labelSize:16},null]}],
   panels:[{id:'p',name:'Panel',count:1,pages:[{id:'page',name:'Page',screen:'s',modules:['m'],enabled:true}]}]};
  const hardware={info:{firmware:'0.3.121',connectors:[{id:0,type:2},{id:1,type:1}]}};
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.123/);
  hardware.info.firmware='0.3.122';
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.123/);
  hardware.info.firmware='0.3.123';
  const result=await compileDesign(state,'p',hardware);
  assert(result.wire.length>0);
  const D=load('settings/display-model');
  assert.equal(D.fontFamily({}).id,'inter');
  assert.equal(D.fontFamily(state.screens[0].elements[1]).code,2);
  const {encodeMain,encodeButtons}=load('lib/native/encode-views');
  const object={id:1,type:'text',text:'12:34',x:0,y:0,width:100,height:40,size:32,color:'#ffffff',fontFamily:'roboto-condensed'};
  assert.equal(encodeMain(1,{objects:[object]}).readUInt16LE(16),(2<<14)|32);
  const button=encodeButtons(1,{3:{type:5,objects:[object]}});
  assert.equal(button[4],0x11);assert.equal(button[13],2);
  assert.throws(()=>encodeMain(1,{objects:[{...object,fontFamily:'unknown'}]}));
 });
 test(`${directory}: editor exposes font and size for text, dynamic values and free button objects`,()=>{
  const context=vm.createContext({document:{addEventListener(){},querySelector:()=>({addEventListener(){}})},setInterval(){},
   studioT:text=>text,IconLibrary:load('settings/icon-library'),ColorPalette:load('settings/color-palette'),
   DisplayModel:load('settings/display-model')});
  for(const file of ['button-actions-ui.js','button-layout-ui.js','value-color-scale-ui.js','studio.js'])
   vm.runInContext(fs.readFileSync(path.join(base,'settings',file),'utf8'),context);
  for(const type of ['text','value']) {
   const html=vm.runInContext(`elementFontField({type:'${type}',fontFamily:'roboto-condensed'})`,context);
   assert.match(html,/class="text-font-row"/);assert.match(html,/value="roboto-condensed" selected/);
   assert.match(html,/data-prop="fontSize"/);assert.match(html,/data-prop="fontFamily"/);
  }
  assert.match(vm.runInContext(`textFontFields({size:27,fontFamily:'roboto'},160,'data-object-field="size"','data-object-field="fontFamily"')`,context),/value="27"/);
 });
}
