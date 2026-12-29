'use strict';

const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 test(edition+' navigates the three columns without applying intermediate choices',()=>{
  const keys=[];
  const document={addEventListener(type,fn,capture){if(type==='keydown'&&capture)keys.push(fn);}};
  vm.runInNewContext(readFileSync(resolve(__dirname,edition,'button-layout-ui.js'),'utf8'),{document,editor:null});
  let focus=0,selected=0;
  const grid={querySelectorAll:()=>options};
  const options=Array.from({length:9},(_,i)=>({
   closest:selector=>selector==='[data-button-layout]'?options[i]:selector==='.button-layout-options'?grid:null,
   focus(){focus=i;},click(){selected=i;},
  }));
  const key=name=>{
   const target=options[focus];
   for(const fn of keys)fn({key:name,target,preventDefault(){}});
  };
  key('ArrowDown');assert.equal(focus,3);
  key('ArrowRight');assert.equal(focus,4);
  key('ArrowRight');assert.equal(focus,5);
  assert.equal(selected,0);
  key('Enter');assert.equal(selected,5);
  key('End');assert.equal(focus,8);
  key('ArrowUp');assert.equal(focus,5);
  key('Home');assert.equal(focus,0);
  assert.equal(selected,5);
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
