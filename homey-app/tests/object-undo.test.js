'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const vm=require('node:vm');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const source=readFileSync(resolve(__dirname,edition,'studio.js'),'utf8');
 /** Exercise the toolbar and the same completion events used by both canvases. */
 function fixture(){
  const handlers={},control={};
  const listen=(name,fn)=>(handlers[name]??=[]).push(fn);
  const ui=vm.createContext({
   editor:{kind:'screens',item:{elements:[]}},pageId:'a',panelId:'p',selected:-1,
   studioT:String,esc:String,document:{querySelector:()=>control,addEventListener:listen},
   window:{addEventListener:listen},redrawEditorAt:draw,
  });
  vm.runInContext(source.slice(source.indexOf('function setScreenSelection('),source.indexOf('function screenSelectionFrameHTML'))+
   source.slice(source.indexOf('const objectUndo='),source.indexOf('function objectCopyLabel'))+
   source.slice(source.indexOf('// Observe completed edits after')),ui);
  // A redraw replaces the button, exactly as it does after inserting an object.
  function draw(){
   const html=ui.panelObjectListButton('');
   assert.match(html,/data-object-undo .*aria-label="Ongedaan maken"[^>]*>\s*<svg/);
   control.disabled=html.includes('disabled');
  }
  const fire=(type,target={closest:selector=>selector.includes('#canvas')})=>{
   for(const fn of handlers[type]||[])fn({type,target});
  };
  const undo=()=>fire('click',{closest:s=>s==='[data-object-undo]'});
  draw();
  return {ui,control,draw,fire,undo};
 }

 test(edition+' restores placement, dragging and sizing in separate steps',()=>{
  const {ui,control,draw,fire,undo}=fixture();
  const item=ui.editor.item;
  assert.ok(control.disabled);
  item.elements.push({x:1,width:20,style:{color:'red'}});
  draw();
  assert.ok(!control.disabled);
  for(let i=2;i<=25;i++)item.elements[0].x=i;
  fire('pointerup');
  fire('lostpointercapture');
  item.elements[0].width=30;
  fire('pointerup');
  item.name='Nieuw';
  ui.editor.screenSelection=[0];
  draw();
  undo();
  assert.equal(item.elements[0].width,20);
  assert.equal(item.elements[0].x,25);
  undo();
  assert.equal(item.elements[0].x,1);
  undo();
  assert.equal(item.elements.length,0);
  assert.equal(item.name,'Nieuw');
  assert.ok(control.disabled);
 });

 test(edition+' keeps only the last 100 changes in memory',()=>{
  const {ui,control,draw,fire,undo}=fixture();
  ui.editor.item.elements.push({x:0});
  draw();
  for(let x=1;x<=101;x++){
   ui.editor.item.elements[0].x=x;
   fire('pointerup');
  }
  assert.equal(JSON.stringify(ui.editor.item),'{"elements":[{"x":101}]}');
  for(let i=0;i<100;i++)undo();
  assert.equal(ui.editor.item.elements[0].x,1);
  assert.ok(control.disabled);
 });

 test(edition+' forgets history on focus loss, page navigation and switching button screens',()=>{
  const {ui,control,draw,fire,undo}=fixture();
  const layouts=[{objects:[]},{objects:[]}];
  ui.editor={kind:'modules',item:{buttonLayouts:layouts},moduleSide:0};
  draw();
  layouts[0].objects.push({width:10});
  draw();
  layouts[0].objects[0].width=20;
  fire('pointerup');
  undo();
  assert.equal(layouts[0].objects[0].width,10);
  for(const reset of [
   ()=>{fire('blur');fire('focus');},
   ()=>{ui.pageId='b';draw();ui.pageId='a';},
   ()=>{ui.editor.moduleSide=1;draw();ui.editor.moduleSide=0;},
   ()=>{ui.editor={...ui.editor};},
   ()=>{ui.document.hidden=true;fire('visibilitychange');ui.document.hidden=false;fire('visibilitychange');},
  ]){
   layouts[0].objects[0].width++;
   fire('pointerup');
   assert.ok(!control.disabled);
   reset();draw();
   assert.ok(control.disabled);
  }
  assert.equal(layouts[1].objects.length,0);
 });
}
