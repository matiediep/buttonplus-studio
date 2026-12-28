'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

for(const base of ['../settings','../../standalone-studio/vendor/studio/settings']){
 /** Load the editor with a minimal dialog host and a disposable draft. */
 function picker(){
  const dialog={setAttribute(){},showModal(){},close(){}};
  const document={addEventListener(){},querySelector:()=>({addEventListener(){}}),
   createElement:()=>dialog,body:{append(){}}};
  const context=vm.createContext({document,window:{},setInterval(){},Event,
   studioT:key=>key,DisplayModel:require(base+'/display-model')});
  const run=source=>vm.runInContext(source,context);
  run(readFileSync(join(__dirname,base,'studio.js'),'utf8'));
  run('editor={}; addScreenElement=item=>editor.item=item; toast=message=>editor.warning=message;');
  return {run,open(value,field){
   context.trigger={dataset:{value},closest:()=>field&&{querySelector:()=>field}};
   run('openEmojiPicker(trigger)');
   return emoji=>dialog.onclick({target:{closest:()=>({dataset:{emoji}})}});
  }};
 }

 test(base+' offers only complete, distinct sequences from the firmware atlas',()=>{
  const {run}=picker();
  const atlas=readFileSync(join(__dirname,base,'../lib/native/emoji-v1.bin'));
  const supported=new Set(atlas.subarray(15868,64745).toString().split('\0'));
  const entries=run("emojiGroups.flatMap(([,items])=>items.split(' '))");
  assert.ok(entries.includes('❤️')&&entries.includes('😀'));
  assert.equal(new Set(entries).size,entries.length);
  for(const entry of entries)assert.ok(entry&&supported.has(entry),entry);
 });

 test(base+' adds editable text, ignores cancellation and stale drafts',()=>{
  const {open,run}=picker();
  open('screen')(undefined);
  assert.equal(run('editor.item'),undefined);
  open('screen')('😀');
  assert.equal(run('editor.item.type'),'text');
  assert.equal(run('editor.item.text'),'😀');
  assert.equal(run('editor.item.textFit.mode'),'shrink');
  const choose=open('screen');
  run('editor={}');
  choose('💡');
  assert.equal(run('editor.item'),undefined);
  run("function addFreeField(type,content){editor.item={type,...content}}");
  open('button')('💡');
  assert.equal(run('editor.item.type'),'text');
  assert.equal(run('editor.item.text'),'💡');
  assert.equal(run('editor.item.textFit.mode'),'shrink');
 });

 test(base+' respects field limits and replaces a selection via the normal input event',()=>{
  const {open,run}=picker();
  const events=[];
  const field={isConnected:true,focus(){},value:'ABC',maxLength:3,selectionStart:1,selectionEnd:1,
   setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);},
   dispatchEvent(event){events.push(event.type);}};
  open(undefined,field)('❤️');
  assert.equal(run('editor.warning'),'Tekst is te lang.');
  assert.equal(field.value,'ABC');
  field.selectionEnd=3;
  open(undefined,field)('❤️');
  assert.equal(field.value,'A❤️');
  assert.deepEqual(events,['input']);
 });

 test(base+' inserts at the caret and commits the page key label without a screen draft',()=>{
  const {open,run}=picker();
  run('editor=null');
  const events=[];
  const field={dataset:{sheetLabel:''},isConnected:true,focus(){},value:'A&B',maxLength:-1,selectionStart:1,selectionEnd:1,
   setRangeText(text,start,end,mode){
    assert.equal(mode,'end');
    this.value=this.value.slice(0,start)+text+this.value.slice(end);
   },
   dispatchEvent(event){events.push(event.type);}};
  open(undefined,field)('💡');
  assert.equal(field.value,'A💡&B');
  assert.deepEqual(events,['input','change']);
  field.isConnected=false;
  open(undefined,field)('🎉');
  assert.equal(field.value,'A💡&B');
 });

 test(base+' fits tall system emoji in a row and renders the measured font size',()=>{
  const {run}=picker();
  run(`valueFontContext={measureText(){
   const size=parseFloat(this.font.split(' ')[1]);
   return {actualBoundingBoxAscent:size,actualBoundingBoxDescent:size*.3,actualBoundingBoxRight:size};
  }}`);
  for(const [text,width,height] of [['👋',54,52],['💡',28,28],['A❤️',92,24]]){
   const svg=run(`fittedSpans('${text}',${width},${height},DisplayModel.fontFamily({}),'center','auto',{mode:'shrink'})`);
   assert.ok(svg.includes('>'+text+'</tspan>'),svg);
   assert.ok(parseFloat(svg.split('font-size:')[1])*1.3<=height);
  }
 });
}
