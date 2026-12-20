'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

for(const base of ['../settings','../../standalone-studio/vendor/studio/settings']){
 // Run the real editor and translation helpers with local sample devices.
 function editorContext(){
  const file=name=>path.resolve(__dirname,base,name+'.js');
  const context=vm.createContext({
   document:{addEventListener(){},querySelector:selector=>selector==='#module-settings'?null:{addEventListener(){}}},window:{},setInterval(){},
   studioT:(text,args={})=>text.replace('⟦0⟧',args[0]),studioActionLocked:()=>false,
   DisplayModel:require(file('display-model')),ButtonFaces:require(file('button-faces')),NumericActions:require(file('numeric-actions')),
   MqttModel:require(file('mqtt-model')),DevicePages:require(file('device-pages')),
  });
  const run=source=>vm.runInContext(source,context);
  for(const name of ['studio','button-actions-ui','button-module-ui'])run(fs.readFileSync(file(name),'utf8'));
  run(`catalog.devices=[{id:'desk',name:'Lamp <bureau>',capabilities:[{id:'dim',title:'Licht'}]}];
   editor={kind:'modules',item:{actions:['toggle|desk|onoff','none'],doubleActions:['next','none']}};
   function activeFreeButtonLayout(){return null}
   function buttonLayoutChoice(){return 'layout'}
   function fixedButtonLayoutSections(){return []}
   function buttonStatusEditor(){return 'led'}
   buttonActionEditor=()=>'';`);
  return run;
 }

 test(base+' clamps oversized button icons before validation and previews the saved page link size',()=>{
  const run=editorContext();
  run(fs.readFileSync(path.resolve(__dirname,base,'button-layout-ui.js'),'utf8'));
  run(`function iconImage(){return '<img>'}
   const item=editor.item;
   item.icons=['sun','sun'];
   item.buttonLayouts=[{type:3,size:24},{type:2,size:24}];
   const input={dataset:{layoutField:'size',buttonIconSize:''},
    get validity(){return {rangeOverflow:Number(this.value)>Number(this.max)}},
    checkValidity(){return !this.validity.rangeOverflow}};`);
  for(const [side,max] of [[0,50],[1,72]]){
   run(`editor.moduleSide=${side};input.max=String(ButtonFaces.maxSize(item.buttonLayouts[editor.moduleSide].type));input.value='999'`);
   assert.equal(run('applyButtonLayoutInput(input)'),true);
   assert.equal(run('input.value'),String(max));
   assert.equal(run('item.buttonLayouts[editor.moduleSide].size'),max);
   assert.ok(run("shortcutIconPreview(item,editor.moduleSide,{icon:'sun',keepLayout:true})").includes('--face-size:'+max/1.6+'cqw'));
   assert.equal(run("input.value='';applyButtonLayoutInput(input);item.buttonLayouts[editor.moduleSide].size"),'auto');
  }
  run(`const object={type:'icon',size:24};
   item.buttonLayouts[1]={type:5,objects:[object]};
   input.dataset={objectField:'size',layoutObject:'0',buttonIconSize:''};
   document.querySelector=()=>null;
   input.max='160';input.value='161';`);
  assert.equal(run('applyButtonLayoutInput(input)'),true);
  assert.equal(run('object.size'),160);
  assert.equal(run("delete input.dataset.buttonIconSize;input.value='999';applyButtonLayoutInput(input)"),false);
 });

 test(base+' opens with four escaped action summaries and keeps the selected group on side changes',()=>{
  const run=editorContext();
  const first=run('moduleEditor(editor.item)');
  assert.match(first,/data-module-group="actions" aria-pressed="true"/);
  assert.match(first,/2 van 4 ingesteld/);
  assert.equal(first.match(/class="module-assignment"/g).length,4);
  assert.match(first,/1× indrukken.*Lamp &lt;bureau&gt; aan\/uit/);
  assert.match(first,/2× indrukken.*Volgende pagina/);
  assert.match(first,/3× indrukken.*data-empty>Actie kiezen/);
  assert.match(first,/Lang indrukken.*Actie kiezen/);
  const right=run('selectModuleGroup("display");editor.moduleSide=1;moduleEditor(editor.item)');
  assert.match(right,/Rechterknop/);
  assert.match(right,/0 van 4 ingesteld/);
  assert.match(right,/data-module-group="display" aria-pressed="true"/);
  assert.match(right,/id="module-actions" hidden/);
  assert.doesNotMatch(right,/Lamp &lt;bureau&gt;/);
  assert.match(run('selectModuleGroup("lighting");moduleEditor(editor.item)'),/id="module-lighting" *>led/);
 });

 test(base+' distinguishes hold settings, unassigned targets and locked actions',()=>{
  const run=editorContext();
  run("editor.item.actions[0]='adjust|desk|dim|5'");
  assert.equal(run("buttonActionSummary(editor.item,0,'longpress')"),'Zie 1× indrukken');
  assert.equal(run("buttonActionSummary(editor.item,0,'click')"),'Lamp <bureau> · Licht verhogen (5)');
  run("editor.item.actions[0]='toggle||onoff'");
  assert.equal(run("buttonActionSummary(editor.item,0,'click')"),'Apparaat aan/uit');
  run("studioActionLocked=()=>true;editor.item.actions[0]='on|foreign|onoff'");
  assert.equal(run("buttonActionSummary(editor.item,0,'click')"),'Apparaat inschakelen');
 });
}
