'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Display=require(root+'/settings/display-model');
 const {encodeMain}=require(root+'/lib/native/encode-views');
 test(root+' fits live values and manual breaks within one rectangle',()=>{
  const measure=(s,size)=>({width:Array.from(s).length*size/2,height:size});
  const fit=(value,mode,lines=2,min=10)=>Display.fitTextRows(value,64,40,20,{mode,lines,min},measure);
  assert.deepEqual(fit('een twee','wrap').lines,['een','twee']);
  assert.deepEqual(fit('a\nb','wrap').lines,['a','b']);
  assert.deepEqual(fit('abcdefghi','wrap').lines,['abcdef','ghi']);
  assert.equal(fit('abcdefghi','shrink').size,13);
  assert.deepEqual(fit('abcdefghi','ellipsis').lines,['abcde…']);
  assert.deepEqual(fit('a b c d e f g h','wrapShrink').lines,['a b c d','e f g h']);
  assert.equal(fit('a b c d e f g h','wrapShrink').size,17);
  assert.deepEqual(fit('a\nb\nc','wrap').lines,['a','b…']);
  assert.deepEqual(fit('a\nb\nc','wrapShrink',0).lines,['a','b','c']);
  assert.equal(fit('é'.repeat(90),'wrapShrink').size,10);
  assert.equal(fit('OK','wrapShrink').size,20);
 });
 test(root+' preserves old bytes and rejects malformed policies',()=>{
  const obj={id:1,type:'text',x:0,y:0,width:150,height:48,text:'A',size:24,color:'#ffffff'};
  const wire=textFit=>encodeMain(1,{background:'#000000',objects:[{...obj,textFit}]});
  assert.deepEqual([...wire().subarray(-2)],[1,65]);
  assert.deepEqual([...wire({mode:'wrapShrink',lines:2,min:12}).subarray(-4)],[129,138,1,65]);
  for(const fit of [{mode:'bad'},{mode:'wrap',lines:1},{mode:'wrap',min:321},{mode:'wrap',lines:5}])
   assert.throws(()=>wire(fit));
 });
}
