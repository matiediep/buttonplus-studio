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

for(const base of ['..','../../standalone-studio/vendor/studio']){
 test(base+' keeps the symbol, size and rules when switching icon properties on either canvas',async()=>{
  const vm=require('node:vm');
  const read=file=>require('node:fs').readFileSync(require.resolve(base+'/settings/'+file+'.js'),'utf8');
  const ctx=vm.createContext({
   TextEncoder,ColorPalette:require(base+'/settings/color-palette'),state:{},ValueColorScale:require(base+'/settings/value-color-scale'),
   DisplayModel:require(base+'/settings/display-model'),ButtonFaces:require(base+'/settings/button-faces'),
   editor:{},document:{addEventListener(){}},$:()=>({addEventListener(){}}),studioT:key=>key
  });
  for(const file of ['palette-ui','value-color-scale-ui','button-layout-ui','device-picker'])vm.runInContext(read(file),ctx);
  const gate={value:'gate|contact',capability:{type:'boolean',value:false}};
  for(const button of [false,true]){
   const item={type:'icon',icon:'sun',x:5,y:7,width:20,...(button?{height:20,colorId:'red'}:{iconColorId:'red'})};
   ctx.switchIconMode(item,button,true);
   assert.equal(item.type,'value');
   assert.equal(item.valueIcon,'sun');
   assert.equal(item.colorId,'red');
   assert.equal(item.dynamicStyle.show,'icon');
   ctx.assignReadingSource(item,gate);
   assert.deepEqual(Array.from(item.dynamicStyle.rules,r=>r.value),['off','on']);
   item.dynamicStyle.rules[0].icon='driveway-gate-closed-white';
   ctx.switchIconMode(item,button,false);
   assert.equal(item.icon,'sun');
   assert.equal(item[button?'colorId':'iconColorId'],'red');
   assert(!item.source&&!item.dynamicStyle);
   ctx.switchIconMode(item,button,true);
   assert.equal(item.source,gate.value);
   assert.equal(ctx.dynamicFace(item,gate.capability,button).icon,'driveway-gate-closed-white');
   assert.deepEqual([item.x,item.y,item.width],[5,7,20]);
  }
  const original=[{type:'text',text:'POORT'}],layout={...ctx.ButtonFaces.newLayout(5),objects:original};
  ctx.switchButtonIconPreset(layout,1,'icon-value-label');
  const field=layout.objects[0];
  ctx.assignReadingSource(field,gate);
  field.dynamicStyle.rules[0].icon='driveway-gate-closed-white';
  field.dynamicStyle.rules[1].icon='driveway-gate-open-white';
  assert.equal(ctx.ButtonFaces.checkLayout(layout,''),'');
  assert.equal(ctx.buttonIconPreset(structuredClone(layout)),'icon-value-label');
  for(const value of [false,true,undefined]){
   const face=ctx.dynamicFace(field,{type:'boolean',value},true);
   assert.equal(face.text,'');
   if(value!==undefined)assert.equal(face.icon,field.dynamicStyle.rules[Number(value)].icon);
   assert.equal(layout.objects[1].text,'POORT');
  }
  assert.equal(field.height+layout.objects[1].height,80);
  const legacy=structuredClone(layout);
  legacy.objects[0].dynamicStyle.show='both';
  assert.equal(ctx.buttonIconPreset(legacy),null);
  vm.runInContext(read('button-module-ui'),ctx);
  Object.assign(ctx,{esc:String,actionOption:(id,label)=>`<option value="${id}">${label}</option>`,capabilityFor:()=>gate.capability,valueSourceEditor:()=>'<source>',studioTrashIcon:()=>'',IconLibrary:require(base+'/settings/icon-library'),iconImage:()=>'<img>'});
  const html=ctx.iconPresetFields(layout.objects);
  assert.equal(html.match(/Vast label/g).length,1);
  assert.equal(html.match(/data-dyn="icon"/g).length,2);
  assert.equal(html.match(/data-dyn="color"/g).length,2);
  assert.equal(html.match(/data-dyn="op"/g).length,2);
  assert.match(html,/<option value="on">Aan/);
  assert.match(html,/<option value="off">Uit/);
  assert.doesNotMatch(html,/data-dyn="(history|test|mode|text|current)"|data-dyn-preview/);
  const {compileDesign}=require(base+'/lib/native/CompileDesign');
  const data={version:1,screens:[{id:'s',name:'Gate',elements:[]}],
   modules:[{id:'m',name:'Gate',actions:['none','none'],buttonLayouts:[null,layout]}],
   panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Gate',screen:'s',modules:['m'],enabled:true}]}]};
  const hardware={info:{firmware:'0.3.397',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const compile=async()=> (await compileDesign(structuredClone(data),'p',hardware)).values.filter(v=>v.source===gate.value);
  const labelled=await compile();
  assert.equal(labelled.length,1);
  assert.equal(labelled[0].dynamic.selector,true);
  assert.ok((await compileDesign(structuredClone(data),'p',hardware)).wire.includes(Buffer.from('POORT')));
  ctx.switchButtonIconPreset(layout,1,'icon-value');
  const plain=await compile();
  assert.equal(plain.length,1);
  assert.equal(plain[0].dynamic.selector,true);
  assert.equal(ctx.dynamicFace(field,gate.capability,true).text,'');
  assert.equal(ctx.buttonIconPreset(structuredClone(layout)),'icon-value');
  ctx.switchButtonIconPreset(layout,1,'5');
  assert.equal(layout.objects,original);
  ctx.switchButtonIconPreset(layout,1,'icon-value-label');
  assert.equal(layout.objects[1].text,'POORT');

  // A single, inherited symbol uses the numeric reading before rounding.
  const minutes={value:'washer|numeric_time_remaining',capability:{type:'number',value:111}};
  ctx.capabilityFor=()=>minutes.capability;
  field.dynamicStyle=ctx.newDynamicStyle(null,'icon');
  ctx.assignReadingSource(field,minutes);
  field.valueIcon='sun';
  field.dynamicStyle.rules.push({value:'0',colorId:'bright-white'},{value:'0',op:'gt',colorId:'bright-orange'});
  assert.equal(ctx.buttonIconPreset(structuredClone(layout)),'icon-value-label');
  const controls=ctx.iconPresetFields(layout.objects);
  for(const op of ctx.ValueColorScale.comparisons)assert.ok(controls.includes(`<option value="${op}">`));
  assert.equal(controls.match(/data-palette-open/g).length,3);
  assert.doesNotMatch(controls,/data-dyn="(history|test|mode|text|current)"/);
  for(const [value,index] of [[0,0],[0.5,1],[111,1],[null,-1],['01:51',-1]]){
   const face=ctx.dynamicFace(field,{type:'number',value},true);
   assert.equal(face.icon,'sun');
   assert.equal(face.index,index);
   assert.equal(face.color,index===1?'#FF8000':'#FFFFFF');
  }
  ctx.switchButtonIconPreset(layout,1,'icon-value');
  assert.equal(ctx.buttonIconPreset(layout),'icon-value');
  const screen={type:'icon',x:0,y:0,width:40,boxHeight:40,icon:'sun'};
  ctx.switchIconMode(screen,false,true);
  ctx.assignReadingSource(screen,minutes);
  screen.dynamicStyle.rules=structuredClone(field.dynamicStyle.rules);
  data.screens[0].elements=[screen];
  data.palette=ctx.ColorPalette.defaults();
  const compiled=await compileDesign(structuredClone(data),'p',hardware);
  const binding=compiled.values.find(v=>v.source===minutes.value);
  assert.equal(ctx.ValueColorScale.dynamicValue(binding.dynamic,0),'0');
  assert.equal(ctx.ValueColorScale.dynamicValue(binding.dynamic,111),'1');
  assert.ok(compiled.wire.includes(Buffer.from('FF8000','hex')));
  const old=structuredClone(layout);
  old.objects[0].dynamicStyle={mode:'exact',show:'icon',rules:[{value:'0',icon:'wind'}]};
  assert.equal(ctx.buttonIconPreset(old),'icon-value');
  assert.match(ctx.iconPresetFields(old.objects),/data-dyn="op"/);
  assert.equal(old.objects[0].dynamicStyle.mode,'exact');
 });
}
