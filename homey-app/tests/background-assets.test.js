'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const path=require('node:path');
const {readFileSync}=require('node:fs');
const {webcrypto}=require('node:crypto');
const vm=require('node:vm');
const {inflateSync}=require('node:zlib');

const svg=(width,height)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="gradient"><stop stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#gradient)"/></svg>`;
const records=wire=>{
 const items=[];
 for(let at=1;at<wire.length;){
  const size=wire.readUInt32LE(at+3);
  items.push({kind:wire[at],page:wire[at+1],id:wire[at+2],payload:wire.subarray(at+7,at+7+size)});
  at+=7+size;
 }
 return items;
};

for(const repo of ['..','../../standalone-studio/vendor/studio']){
 const load=file=>require(path.join(__dirname,repo,file));
 const Assets=load('settings/background-assets');
 const Display=load('settings/display-model');
 const Palette=load('settings/color-palette');
 const {validateState}=load('lib/StudioCompiler');
 const {compileDesign}=load('lib/native/CompileDesign');
 const Archive=load('lib/native/ConfigurationArchive');
 const raw=(target,id)=>{
  const [width,height]=Assets.sizes[target];
  const bytes=Buffer.alloc(width*height*2);
  for(let k=0;k<bytes.length;k+=2)bytes.writeUInt16BE(0xf800,k);
  bytes.writeUInt16BE(0x07e0,2*(width*(height-1)));
  bytes.writeUInt16BE(0x001f,2*(width*height-1));
  return {id,name:id,format:'rgb565',target,data:Assets.raster(bytes,target)};
 };
 const state=({rawMain=false,rectangles=false,free=false}={})=>{
  const main=rawMain?raw('main','mainRaw'):{id:'mainSvg',name:'Main',target:'main',format:'svg',data:svg(320,240)};
  const button=raw('button','buttonRaw');
  return {version:1,palette:Palette.defaults(),backgroundAssets:[main,button,{id:'unused',name:'Unused',target:'button',format:'svg',data:svg(160,80)}],
   screens:[{id:'main',name:'Main',backgroundId:main.id,elements:rectangles?[{type:'rectangle',x:0,y:0,width:20,height:20,color:'#0000ff'}]:[]}],
   modules:[{id:'pair',name:'Pair',left:'One',right:'Two',actions:['none','none'],backgroundIds:[button.id,null],
    ...(free?{buttonLayouts:[{type:5,size:'auto',objects:[]},null]}:{})}],
   panels:[{id:'panel',name:'Panel',count:1,pages:[{id:'p',name:'P',screen:'main',modules:['pair'],enabled:true}]}]};
 };
 const hardware={info:{firmware:'0.3.163',connectors:[{id:0,type:2},{id:1,type:1}]}};
 test(repo+' saves a background when the browser exposes only getRandomValues',async()=>{
  const listeners={};
  const library=state();
  const saved=[];
  const byteLength=160*80*2;
  const file={name:'Local artwork.rgb565',size:byteLength,arrayBuffer:async()=>new ArrayBuffer(byteLength)};
  const button={disabled:false};
  const error={textContent:''};
  const form={
   dataset:{backgroundUpload:'rgb565'},
   elements:{target:{value:'button'},file:{files:[file]},endian:{value:'big'}},
   matches:selector=>selector==='[data-background-upload]',
   closest:()=>null,
   querySelector:selector=>selector==='button[type=submit]'?button:error,
  };
  const browser=vm.createContext({
   document:{addEventListener:(type,listener)=>{listeners[type]=listener;}},
   crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)},
   BackgroundAssets:Assets,state:library,view:'configuration',configurationSection:'other',
   persist(){},queueSave:async()=>{saved.push(library.backgroundAssets.at(-1));},studioError:message=>message,
  });
  for(const script of ['studio-uuid.js','background-library-ui.js'])
   vm.runInContext(readFileSync(path.join(__dirname,repo,'settings',script),'utf8'),browser);
  const event={target:form,preventDefault(){}};
  await listeners.submit(event);
  await listeners.submit(event);
  assert.equal(error.textContent,'');
  assert.equal(saved.length,2);
  for(const asset of saved){
   assert.match(asset.id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
   assert.equal(asset.name,'Local artwork');
   assert(Assets.valid(asset));
  }
  assert.notEqual(saved[0].id,saved[1].id);
  assert.equal(button.disabled,false);
  file.size--;
  await listeners.submit(event);
  assert.match(error.textContent,/past niet exact/);
  assert.equal(saved.length,2);
 });
 test(repo+' saves a third background for the main screen within the controller budget',async()=>{
  const listeners={};
  const library=state({rawMain:true});
  library.backgroundAssets.push(raw('main','secondMain'));
  const [width,height]=Assets.sizes.main;
  const bytes=new ArrayBuffer(width*height*2);
  const error={textContent:''};
  const button={disabled:false};
  const form={
   dataset:{backgroundUpload:'rgb565'},
   elements:{target:{value:'main'},file:{files:[{name:'Third.rgb565',size:bytes.byteLength,arrayBuffer:async()=>bytes}]},
    endian:{value:'big'}},
   matches:()=>true,closest:()=>null,
   querySelector:selector=>selector==='button[type=submit]'?button:error,
  };
  let saved,saveError;
  const browser=vm.createContext({
   document:{addEventListener:(type,listener)=>{listeners[type]=listener;}},
   crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)},
   BackgroundAssets:Assets,state:library,view:'configuration',configurationSection:'other',
   persist(){},queueSave:async()=>{
    if(saveError)throw saveError;
    saved=validateState(structuredClone(library));
   },studioError:message=>message,
  });
  for(const script of ['studio-uuid.js','background-library-ui.js'])
   vm.runInContext(readFileSync(path.join(__dirname,repo,'settings',script),'utf8'),browser);
  const event={target:form,preventDefault(){}};
  await listeners.submit(event);
  assert.equal(error.textContent,'');
  assert.equal(saved.backgroundAssets.filter(asset=>asset.target==='main').length,3);
  assert(Buffer.byteLength(JSON.stringify(saved))>600000);
  saveError=new Error('De configuratie is te groot.');
  const accepted=library.backgroundAssets;
  await listeners.submit(event);
  assert.equal(error.textContent,saveError.message);
  assert.equal(library.backgroundAssets,accepted);
 });
 test(repo+' accepts locally referenced SVG artwork and exact-size RGB565, converts byte order and preview',()=>{
  assert(Assets.validSvg(svg(320,240)));
  assert(!Assets.validSvg('<svg><use href="https://example.org/x.svg#shape"/></svg>'));
  assert(!Assets.validSvg('<svg><script>alert(1)</script></svg>'));
  assert.throws(()=>Assets.raster(new Uint8Array(4),'button'),/exact/);
  const mini=raw('button','button');
  assert(Assets.valid(mini));
  const wire=Buffer.from(Assets.wire(mini));
  assert.equal(wire.readUInt16LE(),160);
  assert.equal(wire.readUInt16LE(2),80);
  assert.equal(wire.readUInt16BE(4),0x07e0);
  assert.equal(wire.readUInt16BE(6),0xf800);
  const bytes=Buffer.alloc(25600);bytes.writeUInt16LE(0x07e0);
  assert.equal(Buffer.from(Assets.raster(bytes,'button',true),'base64').readUInt16BE(),0x07e0);
  const png=Buffer.from(Assets.preview(mini).split(',')[1],'base64');
  assert.equal(png.readUInt32BE(16),160);
  assert.deepEqual(inflateSync(png.subarray(41,41+png.readUInt32BE(33))).subarray(0,4),Buffer.from([0,255,0,0]));
 });
 test(repo+' emits full-size assets for both display types and layers a button face above its background',async()=>{
  const design=state();
  assert.doesNotThrow(()=>validateState(design));
  const items=records((await compileDesign(design,'panel',hardware)).wire);
  const main=items.find(r=>r.kind===4&&r.page===0).payload;
  const mini=items.find(r=>r.kind===4&&r.page===1).payload;
  assert.equal(main.length,4+320*240*2);
  assert.equal(mini.length,4+160*80*2);
  const view=items.find(r=>r.kind===3&&r.page===1).payload;
  assert.equal(view[2],5);
  assert.equal(view[3],2);
  assert.equal(view[4],3); // The background is the first free-layout image.
  assert.equal(view[14],1); // Existing text remains a separate foreground object.
  const selected=Archive.selectState(design,'panel');
  assert.deepEqual(selected.backgroundAssets.map(asset=>asset.id),['mainSvg','buttonRaw']);
  const empty=state({free:true});
  assert.doesNotThrow(()=>validateState(empty));
  const legacy={...design,screens:[{...design.screens[0],backgroundId:undefined,background:svg(320,240)}]};
  await assert.doesNotReject(compileDesign(legacy,'panel',hardware));
 });
 test(repo+' flattens transparent button SVGs onto the background of the target firmware',async()=>{
  const design=state();
  design.backgroundAssets[1]={id:'buttonRaw',name:'Transparent button',format:'svg',target:'button',
   data:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="40" height="40" fill="#ff0000"/></svg>'};
  for(const [version,expected] of [['0.3.183',0x0862],['0.3.184',0x0000]]){
   const hardwareForVersion={info:{...hardware.info,firmware:version}};
   const items=records((await compileDesign(design,'panel',hardwareForVersion)).wire);
   const mini=items.find(r=>r.kind===4&&r.page===1).payload;
   const pixel=(x,y)=>mini.readUInt16BE(4+(x*80+79-y)*2);
   assert.equal(pixel(0,79),expected);
   assert.equal(pixel(0,0),0xf800);
  }
 });
 test(repo+' uses the same SVG library asset in previews, compilation and imported panel archives',async()=>{
  const design=state();
  const asset={id:'library-image',name:'Reusable',target:'image',format:'svg',data:svg(48,48)};
  design.backgroundAssets.push(asset);
  const element={type:'image',x:10,y:15,width:20,imageAssetId:asset.id};
  design.screens[0].elements=[element];
  assert(Assets.valid(asset));
  assert(!Assets.valid({...raw('button','wrong'),target:'image'}));
  assert.equal(Assets.imageSvg(design,element),asset.data);
  assert.equal(Assets.get(design,asset.id,'main'),undefined);
  const validated=validateState(design);
  const archived=Archive.selectState(validated,'panel');
  assert(archived.backgroundAssets.some(saved=>saved.id===asset.id));
  const inline=structuredClone(validated);
  delete inline.screens[0].elements[0].imageAssetId;
  inline.screens[0].elements[0].svg=asset.data;
  assert.deepEqual((await compileDesign(validated,'panel',hardware)).wire,
   (await compileDesign(inline,'panel',hardware)).wire);
  const current=structuredClone(validated);
  current.backgroundAssets.find(saved=>saved.id===asset.id).data=svg(44,44);
  const merged=Archive.mergeState(current,archived);
  const restored=merged.screens.find(screen=>screen.id===merged.panels[0].pages[0].screen).elements[0];
  assert.notEqual(restored.imageAssetId,asset.id);
  assert.equal(Assets.imageSvg(merged,restored),asset.data);
  element.imageAssetId='mainSvg';
  assert.throws(()=>validateState(design),/SVG/);
 });
 test(repo+' compiles circles and rectangles over the existing RGB565 background',async()=>{
  const design=state({rawMain:true,rectangles:true});
  const circle={type:'circle',x:25,y:25,width:20,color:'#00ff00'};
  design.screens[0].elements.push(circle);
  assert.doesNotThrow(()=>validateState(design));
  const compiled=await compileDesign(design,'panel',hardware);
  const main=records(compiled.wire).find(r=>r.kind===4&&r.page===0).payload;
  const pixel=(x,y)=>main.readUInt16BE(4+(x*240+239-y)*2);
  assert.equal(pixel(10,10),0x001f);
  assert.equal(pixel(80,60),0xf800);
  assert.equal(pixel(112,92),0x07e0);
  assert.equal(pixel(80,92),0x07e0);
  assert.equal(pixel(112,60),0x07e0);
  circle.color='invalid';
  assert.throws(()=>validateState(design),/vulkleur/);
 });
 test(repo+' uses the new order when compiling overlapping shapes and live objects',async()=>{
  const design=state({rawMain:true});
  const rectangle={type:'rectangle',x:10,y:10,width:20,boxHeight:64,color:'#0000ff'};
  const circle={type:'circle',x:10,y:10,width:20,color:'#00ff00'};
  const text={type:'text',x:12,y:12,width:20,text:'First'};
  const icon={type:'icon',x:12,y:12,width:20,icon:'sun'};
  const screen=design.screens[0];
  screen.elements=[rectangle,circle,text,icon];
  const ScreenObjects=load('settings/screen-objects');
  const overlapColor=async()=>{
   const compiled=await compileDesign(design,'panel',hardware);
   const main=records(compiled.wire).find(r=>r.kind===4&&r.page===0).payload;
   return main.readUInt16BE(4+(64*240+239-56)*2);
  };
  assert.equal(await overlapColor(),0x07e0);
  ScreenObjects.moveBack(screen,1);
  ScreenObjects.moveBack(screen,3);
  assert.equal(await overlapColor(),0x001f);
  assert.deepEqual(Display.displayEntries(design,design.panels[0]).slice(1).map(entry=>entry.element),[icon,text]);
 });
 test(repo+' keeps circles round when resizing one object or a group',()=>{
  const circle={type:'circle',x:25,y:25,width:20};
  const viewport={width:640,height:480};
  const resize=Display.screenResize(circle,[],'nw',false);
  const larger={...circle,...resize(-40,0,viewport).geometry};
  assert.deepEqual(Display.mainBox(larger),{x:60,y:40,width:84,height:84});
  const rectangle={type:'rectangle',x:50,y:50,width:10,boxHeight:42};
  const group=Display.screenSelectionGesture([circle,rectangle],[],'se',false);
  const {changes}=group(0,-60,viewport);
  const resized=Display.elementSize({...circle,...changes[0]});
  assert(resized.width<64);
  assert.equal(resized.width,resized.height);
 });
 test(repo+' preserves RGB565 under main-screen rectangles and blocks cross-size assignments',async()=>{
  const design=state({rawMain:true,rectangles:true});
  const compiled=await compileDesign(design,'panel',hardware);
  const main=records(compiled.wire).find(r=>r.kind===4&&r.page===0).payload;
  assert.equal(main.readUInt16BE(4),0x07e0);
  const pixel=(x,y)=>main.readUInt16BE(4+(x*240+239-y)*2);
  assert.equal(pixel(1,1),0x001f);
  assert.equal(pixel(100,100),0xf800);
  assert.deepEqual(Display.mainBox(Display.screenBackground(design.screens[0],design)),{x:0,y:0,width:320,height:240});
  design.screens[0].backgroundId='buttonRaw';
  assert.throws(()=>validateState(design),/hoofdscherm/);
 });
}
