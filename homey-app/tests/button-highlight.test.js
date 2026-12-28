'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Palette=require('../settings/color-palette'),Faces=require('../settings/button-faces');
for(const variant of ['homey','desktop'])test(variant+': screen-highlight checkbox follows LED pulse and changes a boolean without accessing a colour picker',()=>{
 const file=variant==='homey'?path.join(__dirname,'../settings/palette-ui.js'):path.join(__dirname,'../../standalone-studio/vendor/studio/settings/palette-ui.js');const handlers={};let rendered=0;
 const item={actions:['none','none'],ledColors:[{pulse:true,pulseScreen:false},{}]};
 const context={actionOption:(id,label)=>label,ColorPalette:Palette,ButtonFaces:Faces,state:{palette:Palette.defaults()},editor:{item},studioT:s=>s,esc:s=>String(s??''),editorRender:()=>rendered++,document:{addEventListener:(name,handler)=>handlers[name]=handler}};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),context);
 let html=context.buttonStatusEditor(item,0);assert(html.includes('data-led-field="pulseScreen"'));assert.doesNotMatch(html,/0\.3\.119|0,6 seconde|configuration-hint/);
 handlers.input({target:{dataset:{ledField:'pulseScreen',ledSide:'0'},type:'checkbox',checked:true}});assert.equal(item.ledColors[0].pulseScreen,true);assert.equal(rendered,1);
 item.ledColors[0].pulse=false;html=context.buttonStatusEditor(item,0);assert(!html.includes('data-led-field="pulseScreen"'));assert.equal(item.ledColors[0].pulseScreen,true);
});

for(const variant of ['homey','desktop'])test(variant+': inline light colour immediately updates the selected panel LED without opening the library',()=>{
 const file=variant==='homey'?'../settings/palette-ui.js':'../../standalone-studio/vendor/studio/settings/palette-ui.js';
 const item={actions:['none','toggle|lamp|onoff']};
 const handlers={},state={palette:Palette.defaults()};
 const editor={kind:'modules',item,inlineKey:true,moduleSide:1};
 let color,lit;
 const led={style:{setProperty:(name,value)=>{assert.equal(name,'--button-led-color');color=value;}},
  classList:{toggle:(name,on)=>{assert.equal(name,'is-lit');lit=on;}}};
 const context={editor,state,ColorPalette:Palette,ButtonFaces:Faces,canSimulateModuleState:()=>true,buttonActionSide:()=>1,
  document:{addEventListener:(name,handler)=>handlers[name]=handler,querySelector:selector=>{
   assert.match(selector,/data-compose-canvas.*aria-pressed.*button-led-preview/);return led;
  }}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context);
 for(const [field,id] of [['off','soft-blue'],['on','warm-white'],['pulseColor','soft-blue'],['off','']]){
  handlers.input({target:{dataset:{ledSide:'1',ledField:field},value:id}});
  assert.equal(color,Palette.resolve(state,id||null));
  assert.equal(lit,!!id);
  assert.equal(item.ledColors[1][field],id||null);
  assert.equal(item.ledColors[0].off,null);
 }
});

for (const root of ['..','../../standalone-studio/vendor/studio']) {
 test(root+': panel-wide RGB remains available when only the bars have LEDs',()=>{
  const Display=require(root+'/settings/display-model');
  const v1={id:0,type:3}, v2={id:0,type:2}, bar={id:1,type:1};
  assert.equal(Display.hasMainDisplayRgb([v1,bar]),false);
  assert.equal(Display.hasPanelRgb([v1,bar]),true);
  assert.equal(Display.hasPanelRgb([v1]),false);
  assert.equal(Display.hasMainDisplayRgb([v2]),true);
  assert.equal(Display.hasPanelRgb([v2]),true);
  assert.equal(Display.hasPanelRgb(undefined),true);
 });
 test(root+': V1 keeps screen routes and bar LEDs while omitting main-button RGB',async()=>{
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const modules=[1,2,3].map(id=>({
   id:'bar'+id, name:'Bar '+id, left:'Left', right:'Right', actions:['none','none'],
   ledColors:[{off:'soft-blue'},{off:'soft-blue'}],
  }));
  const mainButtons={actions:['screen|details','next'],
   lights:[{frontColorId:'soft-blue',rearColorId:'soft-blue',glow:true},{}]};
  const makeScreen=(id,name)=>({id,name,elements:[{type:'text',text:name,x:5,y:5,width:75}]});
  const savedLights=structuredClone(mainButtons.lights);
  const first={...makeScreen('main','Main'),mainButtons};
  const screens=[first,makeScreen('details','Details')];
  const pages=screens.map(screen=>({id:'page-'+screen.id,name:screen.name,screen:screen.id,
   modules:modules.map(module=>module.id),enabled:true}));
  const state={version:1,palette:Palette.defaults(),screens,modules,
   panels:[{id:'test',name:'Test',count:3,pages}]};
  const compile=(type,firmware='0.3.236')=>compileDesign(state,'test',{
   info:{firmware,connectors:[{id:0,type},...modules.map((_,index)=>({id:index+1,type:1}))]},
  },undefined,undefined,{langCode:'en'});
  await assert.rejects(compile(3,'0.3.235'),/0\.3\.236/);
  const v1=await compile(3), v2=await compile(2);
  // Wire marker (1), core record header (7), core header (5), brightness (4).
  const firstButton=17, barButtons=firstButton+14;
  assert.equal(v1.wire[1],1);
  assert.deepEqual(v1.wire.subarray(firstButton,firstButton+6),Buffer.alloc(6));
  assert(v2.wire.subarray(firstButton,firstButton+6).some(Boolean));
  assert.equal(v1.wire[firstButton+6]&12,0);
  assert.equal(v2.wire[firstButton+6]&12,12);
  assert(v1.wire.subarray(barButtons,barButtons+42).some(Boolean));
  assert.deepEqual(v1.wire.subarray(barButtons,barButtons+42),v2.wire.subarray(barButtons,barButtons+42));
  assert.deepEqual(v1.contextButtons,v2.contextButtons);
  assert.deepEqual(first.mainButtons.lights,savedLights);
 });
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+': More uses the same rest and press colours on every sheet, only on the last left key',async()=>{
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const pages=['home','extra'].map(id=>({id,name:id,enabled:true,modules:[null,null],screen:null}));
  pages[1].buttonSheetOf='home';
  const state={version:1,palette:Palette.defaults(),screens:[],modules:[],
   panels:[{id:'p',name:'Panel',count:2,pages}]};
  const compile=()=>compileDesign(state,'p',{info:{firmware:'0.3.372',connectors:[{id:0,type:2},{id:1,type:1},{id:3,type:1}]}});
  const plain=await compile();
  pages[0].buttonSheetAppearance={offColorId:'soft-green',pulse:true,pulseColorId:'soft-red',pulseScreen:true};
  const {wire}=await compile();
  for(const page of [1,2]){
   const key=17+(page-1)*60+6*7;
   assert.equal(wire.subarray(key,key+7).toString('hex'),'7f9e877f9e870c');
   assert.deepEqual(wire.subarray(key+7,key+14),plain.wire.subarray(key+7,key+14));
   let offset=1;
   while(offset<wire.length&&(wire[offset]!==9||wire[offset+1]!==page))offset+=7+wire.readUInt32LE(offset+3);
   assert.equal(wire.subarray(offset+7+16,offset+7+20).toString('hex'),'03b87570');
  }
  pages[0].buttonSheetAppearance.pulse=false;
  delete pages[0].buttonSheetAppearance.offColorId;
  assert.deepEqual((await compile()).wire,plain.wire);
 });
}
