'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

for(const base of ['..','../../standalone-studio/vendor/studio']){
 const scale=require(base+'/settings/value-color-scale');
 const source='washer|phase';
 const style={mode:'exact',show:'both',rules:[
  {value:'washing',icon:'wind',text:'Wassen',color:'#123456'},
  {value:'spinning',icon:'sun',text:'Draaien',color:'#654321'}]};
 test(base+' matches exact raw keys and inclusive thresholds independently of text',()=>{
  assert.equal(scale.matchRule({mode:'exact',rules:[{value:'off'}]},false),0);
  assert.equal(scale.matchRule({mode:'exact',rules:[{value:'0'}]},0),0);
  assert.equal(scale.dynamicValue(style,'spinning'),'Draaien');
  assert.equal(scale.dynamicValue(style,'unknown'),null);
  const ranges={mode:'ranges',selector:true,rules:[0,30,90.5].map(value=>({value}))};
  for(const [key,result] of [[null,-1],['',-1],[-1,-1],[0,0],[29.99,0],[30,1],['90,5',2],[100,2]])
   assert.equal(scale.dynamicValue(ranges,key),String(result));
  assert(scale.checkStyle({...style,rules:[...style.rules,style.rules[0]]}));
  assert(scale.checkStyle({...style,rules:[{value:'x',text:'ë'.repeat(25)}]}));
 });
 test(base+' compiles dynamic text and icons on the main screen and a free button',async()=>{
  const {compileDesign}=require(base+'/lib/native/CompileDesign');
  const obj={type:'value',source,x:0,y:0,width:80,height:40,size:16,color:'#ffffff',dynamicStyle:style};
  const layout={type:5,size:'auto',objects:[{...obj,decimals:0,unit:'',showUnit:true,source:'gate|state',dynamicStyle:{...style,show:'icon',rules:[{value:'0',icon:'driveway-gate-closed-white',color:'#123456'},{value:'1',icon:'driveway-gate-open-white',color:'#654321'}]}}]};
  const data={version:1,screens:[{id:'s',name:'Reading',elements:[obj]}],
   modules:[{id:'m',name:'Gate',actions:['none','none'],buttonLayouts:[layout,null]}],
   panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Reading',screen:'s',modules:['m'],enabled:true}]}]};
  const hardware={info:{firmware:'0.3.395',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const {values,wire,customIconIds}=await compileDesign(data,'p',hardware);
  assert.equal(customIconIds.length,2);
  assert(wire.includes(Buffer.from([0x12,0x34,0x56])));
  assert.equal(values.filter(v=>v.dynamic?.selector).length,2);
  assert.equal(values.filter(v=>v.source==='gate|state').length,1);
  assert.equal(scale.dynamicValue(values.find(v=>v.dynamic&&!v.dynamic.selector).dynamic,'washing'),'Wassen');
  obj.dynamicStyle={...style,show:'text',mode:'ranges',rules:[{value:0,text:'Dicht'},{value:1,text:'Open'}]};
  const next=await compileDesign(data,'p',hardware);
  assert.equal(scale.dynamicValue(next.values.find(v=>v.dynamic&&!v.dynamic.selector).dynamic,1),'Open');
 });
 test(base+' recent values are unique, bounded, clearable and isolated',()=>{
  const recent=require(base+'/lib/RecentValues');
  const owner={data:{},persist(){}},other={data:{},persist(){}};
  for(let i=0;i<20;i++)recent(owner).remember(source,i);
  recent(owner).remember(source,8);
  recent(owner).remember(source,null);
  const list=recent(owner).request({source}).values;
  assert.equal(list.length,16);
  assert.deepEqual(list.slice(0,2),['8','19']);
  assert.deepEqual(recent(other).request({source}).values,[]);
  assert.deepEqual(recent(owner).request({source,clear:true}).values,[]);
  assert.deepEqual(recent(owner).request({source}).values,[]);
 });
}

test('Homey and Desktop deliver selector, label and original readings to separate destinations',async()=>{
 const source='washer|phase',rules=[{value:'spinning',text:'Centrifugeren'},{value:'finished',text:'Klaar'}];
 const values=[true,false].map((selector,i)=>({id:i+1,source,item:{device:'washer',capability:'phase',hideUnit:true},dynamic:{mode:'exact',selector,rules}}));
 const StudioBindings=require('../lib/StudioBindings');
 const Desktop=require('../../standalone-studio/src/features/live-values/DesktopLiveValues.cjs');
 const sent=[],out=[];
 const homey={app:{runtime:{native:{value:async(_,id,text)=>sent.push([id,text])}}},settings:{get(){},set(){}}};
 const bindings=new StudioBindings({homey,page:2,getData:()=>({id:'p'}),error:assert.fail});
 const runtime={data:{},persist(){}};
 const desktop=new Desktop(runtime,{data:{}});
 desktop.queueValueWrite=(_,id,text)=>out.push([id,text]);
 for(const value of ['spinning','finished',null]){
  const cap={value,type:'string'};
  bindings.setValue(source,cap);
  await bindings.renderNative({native:{values,switches:[]}},false,()=>true,false,null,new Set([source]));
  for(const entry of values)await desktop.sendValue('p',entry,value,cap);
 }
 assert.deepEqual(sent,[[1,'0'],[2,'Centrifugeren'],[1,'1'],[2,'Klaar'],[1,'-1'],[2,'—']]);
 assert.deepEqual(out,sent);
 for(const [owner,file] of [[runtime,'../../standalone-studio/vendor/studio/lib/RecentValues'],[homey,'../lib/RecentValues']])
  assert.deepEqual(require(file)(owner).request({source}).values,['finished','spinning']);
});
