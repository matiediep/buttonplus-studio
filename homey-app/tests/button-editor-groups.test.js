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
  assert.equal(run("moduleActionSummary(editor.item,0,'longpress')"),'Zie 1× indrukken');
  assert.equal(run("moduleActionSummary(editor.item,0,'click')"),'Lamp <bureau> · Licht verhogen (5)');
  run("editor.item.actions[0]='toggle||onoff'");
  assert.equal(run("moduleActionSummary(editor.item,0,'click')"),'Apparaat aan/uit');
  run("studioActionLocked=()=>true;editor.item.actions[0]='on|foreign|onoff'");
  assert.equal(run("moduleActionSummary(editor.item,0,'click')"),'Apparaat inschakelen');
 });
}
