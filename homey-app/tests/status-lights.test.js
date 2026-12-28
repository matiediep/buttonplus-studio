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
  state:{},editor:{item,kind:'modules'},ColorPalette:palette,ValueColorScale:require(root+'/value-color-scale'),DisplayModel:require(root+'/display-model'),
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
 // Switch to a numeric source and use the same controls as the page button.
 cap.type='number';cap.value=10;
 change('front-light-mode','values');
 light.status.source='meter|power';
 change('status-op','between',0);
 assert.match(ui.buttonStatusEditor(item,0),/data-status-to/);
 change('status-value','0',0);
 change('status-to','10',0);
 change('status-color','bright-red',0);
 change('status-color','bright-blue',-1);
 change('status-level',40,-1);
 assert.equal(ui.statusPreview(light),'#000066');
 change('status-add');
 change('status-op','ge',1);
 change('status-value','5',1);
 change('status-color','bright-green',1);
 cap.value=5;
 assert.equal(ui.statusPreview(light),'#FF0000');
 change('status-up',null,1);
 assert.equal(ui.statusPreview(light),'#00FF00');
 cap.value='invalid';
 assert.equal(ui.statusPreview(light),'#000000');
 assert(palette.validStatus({},light.status));
});

for(const root of settings)test(root+' uses ordered comparisons for both dynamic faces and LEDs',()=>{
 const scale=require(root+'/value-color-scale'),palette=require(root+'/color-palette');
 const rules=[{op:'eq',value:'0'},{op:'lt',value:'0'},{op:'between',value:'0',to:'10,5'},{op:'ge',value:'10.5'}];
 const style={mode:'comparisons',numeric:true,rules,show:'text'};
 assert(!scale.checkStyle(style));
 for(const [x,index] of [[-1,1],[0,0],['0,01',2],[10.49,2],[10.5,3],[20,3],[null,-1],['bad',-1]]){
  assert.equal(scale.matchRule(style,x),index);
  assert.equal(Math.max(-1,scale.firstMatch(rules,x,true)),index);
 }
 for(const [op,hits] of Object.entries({eq:[1],ne:[0,2],lt:[0],le:[0,1],gt:[2],ge:[1,2],between:[1]})){
  const rule={op,value:'1',...(op==='between'?{to:'2'}:{})};
  for(const x of [0,1,2])assert.equal(scale.firstMatch([rule],x,true)===0,hits.includes(x));
 }
 assert.equal(scale.firstMatch([{op:'ne',value:'Off'}],'—',false),-2);
 const status={source:'a|b',numeric:true,matches:rules};
 assert(palette.validStatus({},status));
 for(const rule of [{op:'bogus',value:'0'},{op:'between',value:'1',to:'1'},{value:'1kW'},{value:'1e309'}])
  assert(!palette.validStatus({},{...status,matches:[rule]}));
});

for(const base of ['..','../../standalone-studio/vendor/studio'])test(base+' gates comparison records and reuses a single raw reading',async()=>{
 const state=design(),{compileDesign}=require(base+'/lib/native/CompileDesign');
 const status=state.modules[0].ledColors[0].status;
 Object.assign(status,{numeric:true,matches:[{op:'between',value:'-2,5',to:'10',colorId:'bright-red',brightness:20}],fallback:{colorId:'bright-blue'}});
 const compile=firmware=>compileDesign(state,'panel',{info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
 await assert.rejects(compile('0.3.396'),/0\.3\.397/);
 const {wire,values}=await compile('0.3.397'),block=section(wire,30).subarray(24);
 assert.equal(values.filter(v=>v.source===status.source).length,1);
 assert.deepEqual([...block.subarray(1,6)],[193,0,0,255,6]);
 assert.equal(block.readDoubleLE(6),-2.5);
 assert.equal(block.readDoubleLE(14),10);
 assert.deepEqual([...block.subarray(22,25)],[51,0,0]);
});

for(const root of settings)test(root+' edits comparisons in place on free fields with the light controls',async()=>{
 const object={source:'meter|power',type:'value'},cap={type:'number',value:30};
 const ui={TextEncoder,valueSourceEditor:()=>'',state:{},editor:{kind:'screens',item:{elements:[object]}},selected:0,
  document:{querySelector:()=>null,addEventListener(){}},redrawEditorAt(){},capabilityFor:()=>cap,
  studioT:key=>key,esc:String,screenTextContent:(_,v)=>({text:v.value}),studioTrashIcon:()=>''};
 const vm=require('node:vm');
 vm.createContext(ui);
 for(const file of ['color-palette','value-color-scale','palette-ui','button-actions-ui','value-color-scale-ui'])
  vm.runInContext(require('node:fs').readFileSync(require.resolve(root+'/'+file),'utf8'),ui);
 const input={value:'30'},form={querySelector:s=>s.includes('test')?input:{},querySelectorAll:()=>[]};
 // Route input, selection and button events through the real free-field editor.
 const edit=(key,value,tagName='BUTTON',row=0)=>ui.editDynamic({
  type:{BUTTON:'click',SELECT:'change',INPUT:'input'}[tagName],
  target:{closest:()=>({dataset:{dyn:key},tagName,value,closest:s=>s==='[data-dynamic]'?form:
   s==='[data-dyn-row]'?{dataset:{dynRow:row}}:null})}});
 await edit('style','dynamic','SELECT');
 await edit('blank');
 await edit('op','between','SELECT');
 await edit('value','30','INPUT');
 await edit('to','90','INPUT');
 await edit('text','Midden','INPUT');
 const style=object.dynamicStyle;
 assert.equal(style.mode,'comparisons');
 assert.equal(style.numeric,true);
 const html=ui.dynamicFields(object,cap);
 assert.match(html,/data-dyn="to" required maxlength="48" value="90"/);
 const lights=ui.frontLightFields('status-main',{status:{source:object.source,matches:style.rules}},[]);
 assert.equal(html.match(/<select data-dyn="op">([^]*?)<\/select>/)[1],lights.match(/<select data-status-op>([^]*?)<\/select>/)[1]);
 assert.equal(ui.dynamicFace(object,cap,false).text,'Midden');
 assert.equal(ui.dynamicFace(object,{...cap,value:90},false).index,-1);
 await edit('add');
 await edit('up',null,'BUTTON',1);
 assert.equal(style.rules[1].text,'Midden');
 assert.equal(ui.dynamicFace(object,cap,false).text,30);
 await edit('op','le','SELECT',1);
 assert.equal(style.rules[1].to,undefined);
 await edit('remove');
 assert.equal(ui.dynamicFace(object,cap,false).text,'Midden');
});
