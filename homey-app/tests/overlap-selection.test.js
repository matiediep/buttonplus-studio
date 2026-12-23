'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

/** Exercise the pointer handlers with a deterministic hit list and a real selection on each canvas. */
function fixture(root,free){
 const read=name=>readFileSync(resolve(__dirname,root,name+'.js'),'utf8');
 const studio=read('studio'),layout=read('button-layout-ui');
 const listeners={};
 let active=[],layers=[],capture,drags=0,corner;
 const objects=[{type:'text'},{type:'text'},{type:'text'}];
 const editor={kind:free?'modules':'screens',item:{elements:objects}};
 const guide={classList:{remove(){}}};
 const canvas={classList:{contains:name=>name==='multiple'&&active.length>1},ownerDocument:{elementsFromPoint:()=>layers},querySelector:()=>null,
  querySelectorAll:()=>[guide,guide],getBoundingClientRect:()=>({width:160,height:80}),
  setPointerCapture(){capture=this;}};
 const makeNode=index=>({
  dataset:free?{freeField:String(index)}:{element:String(index)},
  classList:{contains:()=>false},hasAttribute:attr=>free&&attr==='data-free-field',
  closest(selector){
   if(selector==='[data-resize-corner]')return null;
   if(selector==='#canvas'||selector==='[data-free-canvas]')return canvas;
   return this;
  },
  setPointerCapture(){capture=this;},setAttribute(){},
  focus(){if(free)listeners.focusin({target:this});},
 });
 const nodes=canvas.children=objects.map((_,i)=>makeNode(i));
 layers=nodes.slice().reverse();
 const select=i=>{active=[i];editor.buttonBackgroundOpen=[false];};
 const track=(_,__,grip)=>{corner=grip;return ()=>{drags++;return {changes:[],geometry:{}};};};
 const ui=vm.createContext({editor,document:{addEventListener:(type,fn)=>{listeners[type]=fn;}},
  screenSelection:()=>active,setScreenSelection:indices=>{active=Array.from(indices);editor.backgroundSelected=false;},
  screenGestureMembers:()=>active.map(i=>({node:nodes[i],element:objects[i]})),
  screenGestureTrack:(_,grip)=>track(null,null,grip),syncScreenCanvasSelection(){},applyScreenGesture(){},
  dragBaseline(){},syncPositionFields(){},screenSelectionProps:()=>'',showScreenGuide(){},
  editableLayout:()=>({objects}),freeIndices:()=>active,selectedFreeField:()=>active[0]??-1,
  selectFreeCanvasObject:select,refreshButtonLayoutPreview(){},
  refreshFreeField(){},freeFieldStyle:()=>'',DisplayModel:{buttonLayoutGesture:track},$:()=>({focus(){},scrollIntoView(){}})});
 const helper=studio.slice(studio.indexOf('function objectPointerTarget('),studio.indexOf("document.addEventListener('pointerdown'",studio.indexOf('function objectPointerTarget(')));
 const src=free?layout:studio;
 const start=free?src.lastIndexOf("document.addEventListener('focusin'"):src.lastIndexOf("document.addEventListener('pointerdown'");
 const end=src.indexOf(free?"document.addEventListener('keydown'":"document.addEventListener('contextmenu'",start);
 const reveal=free?layout.slice(layout.indexOf('function showFreeObjectProperties('),layout.indexOf('function selectFreeField(')):'';
 vm.runInContext(helper+reveal+src.slice(start,end),ui);
 /** Drive one gesture, including a return to the start after a drag. */
 function press({target=layers[0],drag=false,type='pointerup'}={}){
  const event={target,button:0,isPrimary:true,pointerId:1,clientX:40,clientY:45,preventDefault(){}};
  listeners.pointerdown(event);
  capture.onpointermove(event);
  if(drag)capture.onpointermove({...event,clientX:55});
  capture.onpointerup({...event,type});
  return active[0];
 }
 return {nodes,press,select,hit:items=>{layers=items;},corner:()=>corner,drags:()=>drags,ui,canvas};
}
for(const edition of editions)for(const free of [false,true]){
 const name=edition+(free?' free button':' main screen');
 test(name+' cycles on each stationary click through only the layers under the pointer',()=>{
  const f=fixture(edition,free),[bottom,middle,top]=f.nodes;
  assert.equal(f.press(),2);
  assert.equal(f.press(),1);
  f.hit([middle,top,middle,bottom]);
  assert.equal(f.press(),0);
  assert.equal(f.press(),2);
  f.hit([top,bottom]);
  assert.equal(f.press(),0);
  f.hit([bottom]);
  assert.equal(f.press(),0);
  assert.equal(f.drags(),0);
 });
 test(name+' selects the fixed background last and then returns to the front',()=>{
  const f=fixture(edition,free),[bottom,middle,top]=f.nodes;
  const background={click(){f.ui.setScreenSelection([]);f.ui.editor.buttonBackgroundOpen=[true];}};
  f.canvas.querySelector=selector=>selector.includes(free?'.free-canvas-background':'.display-background')?background:null;
  const selected=()=>Boolean(free?f.ui.editor.buttonBackgroundOpen?.[0]:f.ui.editor.backgroundSelected);
  assert.deepEqual([f.press(),f.press(),f.press()],[2,1,0]);
  assert.equal(f.press({drag:true}),0);
  assert.equal(f.press({type:'pointercancel'}),0);
  const grip={dataset:{resizeCorner:'se'},parentElement:bottom,hasAttribute:k=>k==='data-resize-corner',
   closest:sel=>sel==='[data-resize-corner]'?grip:bottom.closest(sel),focus(){}};
  f.hit([top,middle,grip,bottom]);
  assert.equal(f.press(),0);
  assert.equal(f.corner(),'se');
  f.hit([top,middle,bottom]);
  assert.equal(selected(),false);
  assert.equal(f.press(),undefined);
  assert.equal(selected(),true);
  assert.equal(f.press(),2);
  assert.equal(selected(),false);
  f.hit([top]);
  assert.equal(f.press(),undefined);
  assert.equal(selected(),true);
  assert.equal(f.press(),2);
  assert.equal(selected(),false);
  const api=require(resolve(__dirname,edition,'screen-objects.js'));
  const screen={backgroundId:'fixed',elements:f.ui.editor.item.elements};
  const item=screen.elements[2];
  assert.equal(api.moveBack(screen,2),1);
  assert.equal(api.moveBack(screen,1),0);
  assert.equal(api.moveBack(screen,0),0);
  assert.equal(screen.elements[0],item);
  assert.equal(screen.backgroundId,'fixed');
  assert.equal(screen.elements.length,3);
 });
 test(name+' preserves covered drag targets, cancellation, multi-select and all four resize grips',()=>{
  const f=fixture(edition,free),[bottom,middle,top]=f.nodes;
  f.select(1);
  assert.equal(f.press({drag:true}),1);
  assert.equal(f.press({type:'pointercancel'}),1);
  assert.equal(f.press({type:'lostpointercapture'}),1);
  for(const key of ['nw','ne','sw','se']){
   const grip={dataset:{resizeCorner:key},parentElement:middle,hasAttribute:k=>k==='data-resize-corner',
    closest:sel=>sel==='[data-resize-corner]'?grip:middle.closest(sel),focus(){}};
   f.hit([top,grip,middle,bottom]);
   assert.equal(f.press({target:grip}),1);
   assert.equal(f.press({drag:true}),1);
   assert.equal(f.corner(),key);
  }
  assert.equal(f.drags(),5);
  for(const opts of [{ctrlKey:true},{metaKey:true},{}])
   assert.equal(f.ui.objectPointerTarget({target:top,...opts},f.canvas,top,[1],!Object.keys(opts).length).next,undefined);
 });
 if(free)test(name+' keeps a shape behind text regardless of its index',()=>{
  const f=fixture(edition,true),[first,second,shape]=f.nodes;
  f.canvas.children=[shape,first,second];
  f.hit([second,first,shape]);
  assert.deepEqual([f.press(),f.press(),f.press(),f.press()],[1,0,2,1]);
 });
}

for(const edition of editions){
 test(edition+' keeps the panel still when selecting a tall artwork inspector or a layer beneath it',()=>{
  const f=fixture(edition,true);
  f.ui.editor.item.elements[2]={type:'artwork',preference:'auto'};
  let scrolls=0;
  f.ui.$=()=>({scrollIntoView(){scrolls++;}});
  f.ui.editor.inlineKey=true;
  f.ui.editor.placement={panel:'test'};
  f.ui.editor.defaultButton=true;
  assert.equal(f.press(),2);
  assert.equal(f.press(),1);
  f.ui.editor.defaultButton=false;
  assert.equal(f.press(),0);
  assert.equal(scrolls,0);
  f.ui.editor.inlineKey=false;
  delete f.ui.editor.placement;
  f.ui.showFreeObjectProperties();
  assert.equal(scrolls,1);
 });
}
