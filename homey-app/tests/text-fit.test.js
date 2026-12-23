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

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' sends plain free labels with the requested alignment and existing fit codes',()=>{
  const {encodeButtons}=require(root+'/lib/native/encode-views');
  const label={type:'text',x:0,y:0,width:150,height:48,text:'A',size:24,color:'#ffffff'};
  const encode=object=>encodeButtons(1,{3:{type:5,objects:[object]}});
  const ui={DisplayModel:require(root+'/settings/display-model'),document:{addEventListener(){}}};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve(root+'/settings/button-layout-ui'),'utf8'),ui);
  for(const [textAlign,code] of [['left',1],['center',0],['right',3]]){
   const object={...label,textAlign};
   ui.ensureButtonTextFit(object);
   const payload=encode(object);
   assert.equal((payload[4]>>5)&3,code);
   if(!code)assert.deepEqual(payload,encode(label));
  }
 });
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' encodes vertical placement independently of button fonts and live bindings',()=>{
  const {encodeButtons}=require(root+'/lib/native/encode-views');
  const label={type:'text',x:0,y:0,width:150,height:48,text:'A',size:24,color:'#ffffff'};
  const encode=object=>encodeButtons(1,{3:{type:5,objects:[object]}});
  const support=require(root+'/settings/design-support');
  for(const valueId of [undefined,42]){
   for(const fontFamily of ['inter','inter-tight']){
    const object={...label,valueId,fontFamily};
    assert.deepEqual(encode({...object,verticalAlign:'middle'}),encode(object));
    assert.throws(()=>encode({...object,verticalAlign:'invalid'}));
    for(const [verticalAlign,bits] of [['top',4],['bottom',8]]){
     const item={...object,verticalAlign};
     const wire=encode(item);
     assert.equal(wire[4]&16,16);
     assert.equal(wire[13],bits+(fontFamily==='inter'?0:3));
     const used=support.used({modules:[{buttonLayouts:[{type:5,objects:[item]}]}]});
     assert.equal(support.firmwareIssue(used,'0.3.386').minimum,387);
     assert.equal(support.firmwareIssue(used,'0.3.387'),undefined);
    }
   }
  }
 });
}
