'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

// Read one section of the real placement payload.
function section(wire,kind){
 for(let pos=1;pos<wire.length;){
  const next=pos+7+wire.readUInt32LE(pos+3);
  if(wire[pos]===kind)return wire.subarray(pos+7,next);
  pos=next;
 }
}

// Exercise a toggle, measurement and main key with independent light sources.
function design(){
 const status={source:'washer|state',matches:[{value:'true',colorId:'bright-red',brightness:50},{value:'2',colorId:'bright-green'},{value:'Klaar'}]};
 return {version:1,screens:[{id:'s',name:'Screen',elements:[],mainButtons:{actions:['none','none'],lights:[{status},{}]}}],
  modules:[{id:'m',name:'Module',left:'Test',right:'',actions:['toggle|bulb|onoff','none'],
   measurements:[null,{source:'meter|power',unit:'',decimals:1}],ledColors:[{status,pulse:true},{status}]}],
  panels:[{id:'panel',name:'Panel',count:1,pages:[{id:'p',name:'Home',enabled:true,screen:'s',modules:['m']}]}]};
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const palette=require(root+'/settings/color-palette');
 const compile=(state,firmware='0.3.396')=>compileDesign(state,'panel',{info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
 test(root+' shares a raw source across key types and preserves the toggle and pulse',async()=>{
  const state=design();
  await assert.rejects(compile(state,'0.3.395'),/0\.3\.396/);
  const {wire,values,switches}=await compile(state);
  const bindings=values.filter(v=>v.source==='washer|state');
  assert.equal(bindings.length,1);
  assert.equal(bindings[0].raw,true);
  assert.equal(switches[0].source,'bulb|onoff');
  assert.equal(section(wire,9)[0],1);
  const table=section(wire,30);
  assert.equal(table.readUInt16LE(0),24);
  assert.equal(table.readUInt16LE(2),0);
  for(const key of [0,2,3]){
   const at=table.readUInt16LE(key*2);
   assert.deepEqual([...table.subarray(at,at+10)],[bindings[0].id,3,4,...Buffer.from('true'),128,0,0]);
   assert.deepEqual([...table.subarray(at+10,at+15)],[1,50,0,255,0]);
   assert.deepEqual([...table.subarray(at+15,at+24)],[5,...Buffer.from('Klaar'),0,0,0]);
  }
 });
 test(root+' keeps fixed lights on legacy firmware and leaves old measurements dark',async()=>{
  const state=design();
  const light={off:'bright-red',status:{brightness:40}};
  state.modules[0].ledColors=[null,light];
  state.screens[0].mainButtons.lights=[{frontColorId:'bright-green',status:{brightness:20}},{}];
  const {wire}=await compile(state,'0.3.395');
  assert.equal(section(wire,30),undefined);
  assert.deepEqual([...section(wire,1).subarray(9,12)],[0,51,0]);
  assert.deepEqual([...section(wire,1).subarray(30,33)],[102,0,0]);
  delete light.status;
  assert.deepEqual([...section((await compile(state)).wire,1).subarray(30,33)],[0,0,0]);
 });
 test(root+' rejects ambiguous, missing, oversized or malformed rules',()=>{
  const {status}=design().modules[0].ledColors[0];
  for(const patch of [{source:''},{source:'mqtt|bad'},{matches:[]},{matches:[{value:'é'},{value:'e\u0301'}]},
   {matches:[{value:'—'}]},{matches:[{value:'a'.repeat(49)}]},{matches:[{value:'x',colorId:'missing'}]},
   {brightness:101},{onBrightness:-1},{matches:[{value:'x',brightness:1.5}]},
   {matches:Array.from({length:17},(_,i)=>({value:String(i)}))}]){
   assert.equal(palette.validStatus({},{...status,...patch}),false);
  }
 });
}

const settings=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)settings.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const root of settings)test(root+' edits two boolean rules and previews brightness, Off and missing data',()=>{
 const palette=require(root+'/color-palette');
 const item=design().modules[0];
 delete item.ledColors[0].status;
 const cap={type:'boolean',value:true};
 const ui={
  state:{},editor:{item,kind:'modules'},ColorPalette:palette,DisplayModel:require(root+'/display-model'),
  ButtonFaces:require(root+'/button-faces'),buttonActionDraft:()=>item,buttonActionSide:()=>0,
  document:{querySelector:()=>null,addEventListener(){}},redrawEditorAt(){},refreshButtonLayoutPreview(){},
  valueSourceEditor:()=>'<button>Source</button>',capabilityFor:()=>cap,esc:String,studioT:key=>key,
  actionOption:(id,label)=>'<option value="'+id+'">'+label+'</option>',
 };
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve(root+'/palette-ui'),'utf8'),ui);
 // Drive the editor through its normal field and row identifiers.
 function change(field,value,index){
  ui.editStatusField({value,valueAsNumber:Number(value),dataset:{statusLevel:field==='status-level'?'brightness':''},
   closest:selector=>selector==='[data-status-target]'?{dataset:{statusTarget:'status-module'}}:
    index===undefined?null:{dataset:{statusIndex:String(index)}},
   hasAttribute:key=>key==='data-'+field});
 }
 change('front-light-mode','values');
 const light=item.ledColors[0];
 light.status.source='lamp|onoff';
 assert.match(ui.buttonStatusEditor(item,0),/value="true">Aan/);
 change('status-value','true',0);
 change('status-color','bright-red',0);
 change('status-level',40,0);
 change('status-add');
 change('status-value','false',1);
 assert.equal(palette.validStatus({},light.status),true);
 assert.equal(ui.statusPreview(light),'#660000');
 cap.value=false;
 assert.equal(ui.statusPreview(light),'#000000');
 change('status-color','bright-green',1);
 assert.equal(ui.statusPreview(light),'#00FF00');
 cap.value=null;
 assert.equal(ui.statusPreview(light),'#000000');
 change('status-remove',null,0);
 assert.equal(light.status.matches.length,1);
 change('front-light-mode','fixed');
 assert.equal(light.status.source,undefined);
 assert.equal(light.pulse,true);
});
