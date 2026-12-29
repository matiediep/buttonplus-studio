'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const file=name=>resolve(__dirname,edition,name+'.js');
 test(edition+' shows all nine previews directly and marks the active layout',()=>{
  const ui=vm.createContext({document:{addEventListener(){}},ButtonFaces:require(file('button-faces')),studioT:String,esc:String});
  ui.iconImage=()=>'<img>';
  vm.runInContext(readFileSync(file('button-layout-ui'),'utf8'),ui);
  const item={buttonLayouts:[null,{type:5,objects:[{type:'text',text:'Test'}]}]};
  for(const id of [1,2,3,4,'value-with-label','value',5,'icon-value','icon-value-label']){
   if(typeof id==='number')item.buttonLayouts[1].type=id;
   if(String(id).startsWith('icon-'))item.buttonLayouts[1].objects=[{type:'value',x:0,y:0,width:160,height:id==='icon-value'?80:57,
    textFit:{mode:'ellipsis'},textAlign:'center',valueIconPosition:'above',dynamicStyle:{mode:'exact',show:'icon',rules:[]}}];
   if(id==='icon-value-label')item.buttonLayouts[1].objects.push({type:'text',x:0,y:57,width:160,height:23,text:'POORT'});
   ui.buttonMeasurementLayout=()=>String(id).startsWith('value')?id:null;
   const html=ui.buttonLayoutChoice(item,1);
   assert.doesNotMatch(html,/<details|<summary/);
   assert.match(html,/<div class="button-layout-options">/);
   assert.equal(html.match(/class="button-layout-name"/g).length,9);
   assert.match(html,/Icoon op basis van een waarde/);
   assert.match(html,/Icoon op basis van een waarde met vast label/);
   assert.equal(html.match(/data-button-layout="1"/g).length,9);
   assert.equal(html.match(/layout-thumbnail/g).length,9);
   assert.equal(html.match(/checked/g).length,1);
   const selected=html.split('<label>').find(row=>row.includes('value="'+id+'"'));
   assert.match(selected,/\schecked>/);
   assert.match(selected,/mini-button-right/);
   assert.match(selected,/<span class="button-layout-name">[^<]+<\/span><\/label>/);
  }
 });
}
