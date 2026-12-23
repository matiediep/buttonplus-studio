'use strict';

const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 test(edition+' keeps the button picker stable through mouse press and dismisses on click or Tab',()=>{
  const listeners={};
  const inside={closest:selector=>selector==='.button-layout-options label'?inside:null};
  const outside={closest:()=>null,matches:()=>false};
  const picker={open:true,contains:target=>target===inside};
  const document={
   querySelector:selector=>selector==='.button-layout-picker[open]'&&picker.open?picker:null,
   addEventListener(type,listener){(listeners[type]??=[]).push(listener);},
  };
  const editor={kind:'modules'};
  vm.runInNewContext(readFileSync(resolve(__dirname,edition,'button-layout-ui.js'),'utf8'),{document,editor});
  // Simulate the native mouse selection stage separately from radio activation.
  const press=(target,button=0)=>{
   let cancelled=false;
   for(const listener of listeners.mousedown||[])listener({button,target,preventDefault(){cancelled=true;}});
   return cancelled;
  };
  assert.equal(press(inside),true);
  assert.equal(press(inside,2),false);
  assert.equal(press(outside),false);
  for(const type of ['pointerdown','focusin'])
   for(const listener of listeners[type]||[])listener({target:outside,button:0});
  assert.equal(picker.open,true);
  for(const listener of listeners.click)listener({target:outside});
  assert.equal(picker.open,false);
  picker.open=true;
  for(const listener of listeners.keyup)listener({type:'keyup',target:outside,key:'Tab'});
  assert.equal(picker.open,false);
 });
}

for(const edition of editions){
 test(edition+' captures a multi-select click before selection reflows the button preview',()=>{
  const calls=[],listeners=[];
  const canvas={},node={dataset:{freeField:'1'},closest:()=>canvas,setPointerCapture:id=>calls.push(id)};
  const ui={editor:{kind:'modules',freeSelectByTap:true},document:{addEventListener(type,fn){if(type==='pointerdown')listeners.push(fn);}}};
  vm.runInNewContext(readFileSync(resolve(__dirname,edition,'button-layout-ui.js'),'utf8'),ui);
  Object.assign(ui,{editableLayout:()=>({objects:[{},{}]}),objectPointerTarget:()=>({node}),toggleFreeObject:i=>calls.push(i)});
  for(const listener of listeners)listener({target:{closest:()=>node},button:0,isPrimary:true,pointerId:47,preventDefault(){}});
  assert.deepEqual(calls,[47,1]);
 });
}
