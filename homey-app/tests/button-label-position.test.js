'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const palette=require('../settings/color-palette');

/** Extract actual button payloads from a compiled multi-page design. */
function buttonRecords(wire){
 const records=[];
 for(let offset=1;offset<wire.length;){
  const length=wire.readUInt32LE(offset+3);
  if(wire[offset]===3)records.push(wire.subarray(offset+7,offset+7+length));
  offset+=length+7;
 }
 return records;
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const pages=require(root+'/settings/device-pages');
 test(root+' uses the active page for all six keys of shared modules',async()=>{
  const modules=['a','b','c'].map(id=>({id,name:id,topLabels:['L','R'],left:'1',right:'2',actions:['none','none']}));
  const panel={id:'p',name:'Test',count:3,pages:['first','second'].map(id=>({id,name:id,enabled:true,screen:'s',modules:['a','b','c']}))};
  const state={version:1,palette:palette.defaults(),panels:[panel],modules,screens:[{id:'s',name:'Home',elements:[]}]};
  const design=(build=372)=>compileDesign(state,'p',{info:{firmware:'0.3.'+build,
   connectors:[{id:0,type:2},...[1,2,3].map(id=>({id,type:1}))]}});
  const compile=async build=>buttonRecords((await design(build)).wire);
  const defaults=await compile();
  for(const page of panel.pages)page.buttonLabelPosition='top';
  const original=await compile(371);
  panel.pages[1].buttonLabelPosition='bottom';
  const support=require(root+'/settings/design-support');
  assert.ok(support.used(state).some(feature=>feature.id==='buttonLabelPosition'));
  const [first,second]=await compile();
  assert.deepEqual(first,original[0]);
  const expected=Buffer.from(original[1]);
  for(let offset=2;offset<expected.length;offset+=12){
   assert.equal(expected[offset],4);
   expected[offset+1]|=128;
  }
  assert.equal(expected.length,74);
  assert.deepEqual(second,expected);
  assert.deepEqual(second,defaults[1]);
  await assert.rejects(compile(371),/0.3.372/);
  delete panel.pages[1].buttonLabelPosition;
  const legacy=await design(371);
  assert.deepEqual(buttonRecords(legacy.wire),original);
  assert.equal(legacy.warnings.filter(text=>text.includes('0.3.372')).length,1);
  modules[0].measurements=[{source:'station|wind',topLabel:'L',unit:'Bft',decimals:0},null];
  const [above,below]=await compile();
  // First object is the caption, second the live value. Only their vertical positions change.
  assert.deepEqual([...above.subarray(2,9)],[5,2,1,0,0,160,23]);
  assert.deepEqual([...below.subarray(2,9)],[5,2,1,0,57,160,23]);
  assert.equal(above[17],23);
  assert.equal(below[17],0);
  panel.pages[1].buttonLabelPosition='invalid';
  await assert.rejects(compile(),/Ongeldige labelpositie/);
 });
 test(root+' keeps multi-line captions readable above the same icon',()=>{
  for(const kind of ['lamp','heat','media','cover','incident','incident-dismiss']){
   const layout=position=>pages.deviceOverviewButtonLayout('Woonkamer linkerzijde',kind,position);
   const original=layout(),top=layout('top'),bottom=layout('bottom');
   if(kind==='lamp'||kind==='cover'||kind==='heat'||kind==='media'){
    assert.deepEqual(original,pages.deviceOverviewButtonLayout('Woonkamer linkerzijde','lamp'));
    assert.equal(original.lines.length,2);
    assert.ok(original.icon.x+original.icon.width<=original.label.x);
    assert.ok(bottom.icon.y+bottom.icon.height<=bottom.label.y);
   }else assert.deepEqual(original,bottom);
   assert.deepEqual(top.lines,bottom.lines);
   assert.ok(top.label.y>=0&&top.label.y+top.label.height*top.lines.length<=top.icon.y);
   assert.ok(top.icon.y+top.icon.height<=80);
  }
 });
}
