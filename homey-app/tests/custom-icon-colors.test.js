'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const wrap=body=>`<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" viewBox="0 0 96 96">${body}</svg>`;
const linear=wrap('<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/>');
const radial=wrap('<defs><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="48" cy="48" r="45" gradientTransform="translate(1 0)" spreadMethod="pad"><stop offset="0%" style="stop-color:white;stop-opacity:1"/><stop offset="100%" stop-color="#00f" stop-opacity="0.4"/></radialGradient></defs><circle cx="48" cy="48" r="45" fill="url(#g)"/>');
const colour=wrap('<rect width="48" height="96" fill="#f00"/><rect x="48" width="48" height="96" style="fill:rgb(0, 0, 255);stroke:white;stroke-width:1"/>');
for(const location of ['../','../../standalone-studio/vendor/studio/']){
 const base=path.resolve(__dirname,location),Custom=require(base+'/settings/custom-icons'),Icons=require(base+'/settings/icon-library'),{entry,encodeIcon,decodeIcons,StudioIcons}=require(base+'/lib/StudioIcons'),{compileDesign}=require(base+'/lib/native/CompileDesign');
 test(location+' preserves fixed paints, gradients, white details and canonical identity across readback',()=>{
  for(const source of [colour,linear,radial]){
   const item=entry('Colours',source);assert(Custom.isColored(item.svg));assert.equal(Custom.validate(item.svg),item.svg);
   const record=encodeIcon(item),length=Buffer.alloc(4);length.writeUInt32LE(record.length);assert.deepEqual(decodeIcons(Buffer.concat([length,record])),[item]);
   Icons.setCustom([item]);assert(Icons.isMulticolor(item.id));const preview=Icons.svg(item.id,'#00ff00',48);assert(!preview.includes('#00ff00'));assert.equal(preview.replace('width="48" height="48"','width="96" height="96"'),item.svg);
  }
  Icons.setCustom([]);
 });
 test(location+' keeps legacy tintable SVG bytes and IDs unchanged',()=>{
  const legacy='<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" width="96" height="96" viewBox="0 0 24 24" fill="#ffffff"><circle cx="12" cy="12" r="8"/></svg>';
  assert.equal(Custom.validate(legacy),legacy);const icon=entry('Legacy',legacy);assert(!Custom.isColored(icon.svg));Icons.setCustom([icon]);assert(!Icons.isMulticolor(icon.id));assert.match(Icons.svg(icon.id,'#ff8000',48),/fill="#ff8000"/);Icons.setCustom([]);
 });
 test(location+' retains eight nested legacy groups and rejects a ninth group',()=>{
  const nested=wrap('<g fill="white">'.repeat(8)+'<circle cx="48" cy="48" r="30"/>'+'</g>'.repeat(8));
  const clean=Custom.validate(nested);assert.equal(Custom.validate(clean),clean);
  assert.throws(()=>Custom.validate(wrap('<g>'.repeat(9)+'<circle r="30"/>'+'</g>'.repeat(9))));
 });
 test(location+' outlines static text with a bundled font and rejects unsupported glyphs/fonts',()=>{
  const text=wrap('<text x="48" y="60" text-anchor="middle" font-size="20" font-family="Roboto SemiBold" fill="red">Hi <tspan fill="blue">é&amp;</tspan></text>');
  const svg=Custom.validate(text);assert(!/<text|<tspan|font-family/.test(svg));assert.match(svg,/<path/);assert.match(svg,/#ff0000/);assert.match(svg,/#0000ff/);assert.equal(Custom.validate(svg),svg);
  for(const body of ['<text font-family="Missing font">Hi</text>','<text>😀</text>','<text>&unknown;</text>','<text font-size="Infinity">Hi</text>'])assert.throws(()=>Custom.validate(wrap(body)),/SVG-tekst/);
 });
 test(location+' omits a plain title without changing the canonical SVG or icon ID',()=>{
  const titled=colour.replace('<rect','<title>Bewolkt &amp; helder</title><rect');
  const details={};
  assert.equal(Custom.validate(titled,details),Custom.validate(colour));
  assert.equal(details.titleRemoved,true);
  assert.equal(entry('Weather',titled).id,entry('Weather',colour).id);
  const shape='<circle r="5"><title>Cloud</title></circle>';
  assert.equal(Custom.validate(wrap(shape)),Custom.validate(wrap('<circle r="5"/>')));
  assert.throws(()=>Custom.validate(wrap('<title><path d="M 0 0"/></title>'+shape)),/titel mag alleen tekst/);
  assert.throws(()=>Custom.validate(wrap('<title>Just metadata</title>')),/geen tekenbare/);
 });
 test(location+' reports the actual import rejection and translates element names in context',()=>{
  const cases=[
   ['<rect width="10" height="10"><animate attributeName="fill"/></rect>',/bevat animatie/],
   ['<image href="https://example.com/icon.svg"/>',/externe bron/],
   ['<rect width="10" height="10" onload="x"/>',/script of gebeurtenisactie/],
   ['<g><circle r="2"/></path>',/opmaak is ongeldig/],
   ['<path d="M 0 0 A 5 5 0 0 0 10 10"/>',/SVG-pad/],
   ['<rect width="10" height="10" fill="url(#absent)"/>',/verloop #absent ontbreekt/],
   ['<use href="#cloud"/>',/element <use> wordt niet ondersteund/],
  ];
  for(const [body,message] of cases)assert.throws(()=>Custom.validate(wrap(body)),message);
  const language=require(base+'/settings/studio-language');
  assert.equal(language.message('Het SVG-element <use> wordt niet ondersteund. Verwijder het of zet het om naar vectorpaden.','en'),
   'The SVG element <use> is unsupported. Remove it or convert it to vector paths.');
 });
 test(location+' localizes the custom icons configuration in English, Dutch and French',()=>{
  const language=require(base+'/settings/studio-language');
  const configuration=fs.readFileSync(base+'/settings/configuration.js','utf8');
  for(const [lang,title,subtitle,help] of [
   ['en','Custom icons','Import and retrieve SVG icons','Use static SVG Tiny 1.2 icons up to 16 KiB.'],
   ['nl','Eigen iconen','SVG toevoegen en terughalen','Gebruik statische SVG Tiny 1.2-iconen tot 16 KiB.'],
   ['fr','Icônes personnalisées','Importer et récupérer des icônes SVG','Utilisez des icônes SVG Tiny 1.2 statiques de 16 Kio maximum.'],
  ]){
   const context=vm.createContext({
    document:{addEventListener(){}},
    IconLibrary:{all:()=>[]},state:{panels:[]},
    studioT:key=>language.text(key,lang),esc:value=>value,
   });
   vm.runInContext(configuration,context);
   const html=vm.runInContext("configuration={panels:[]}; configurationSection='icons'; configurationView()",context);
   assert(html.includes('<strong>'+title+'</strong><small>'+subtitle+'</small>'));
   assert(html.includes('<h2>'+title+'</h2>'));
   assert(html.includes('<p>'+help));
   if(lang!=='nl')assert.doesNotMatch(html,/Eigen iconen|SVG toevoegen en terughalen|Gebruik statische SVG/);
  }
 });
 test(location+' rejects animation, external references, malformed XML and broken gradient definitions',()=>{
  for(const body of ['<script>alert(1)</script>','<rect width="96" height="96"><animate attributeName="fill"/></rect>','<image href="https://example.com/a.png"/>','<use href="#a"/>','<rect width="96" height="96" fill="url(https://example.com/g)"/>','<rect width="96" height="96" fill="url(#missing)"/>','<defs><linearGradient id="g"/></defs><rect width="96" height="96" fill="url(#g)"/>','<rect width="96" height="96" onload="x"/>','<g><circle r="8"/></path>'])assert.throws(()=>Custom.validate(wrap(body)),undefined,body);
  assert.throws(()=>Custom.validate(colour+' '.repeat(16384)),/16 KiB/);
 });
 test(location+' checks the firmware boundary for fixed-colour SVGs on main, buttons and media maps',async()=>{
  const icon=entry('Colours',linear);Icons.setCustom([icon]);
  try{
   const state={version:1,screens:[{id:'s',name:'Screen',elements:[{type:'icon',icon:icon.id,x:0,y:0,width:30},{type:'value',source:'sensor|value',x:40,y:0,width:30,nativeMedia:{fallback:{icon:icon.id,color:'#00ff00'},options:[{value:'1',icon:icon.id}]}}]}],modules:[{id:'m',name:'Button',actions:['none','none'],icons:[icon.id,icon.id]}],panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Page',screen:'s',modules:['m'],enabled:true}]}]};
   const hardware={info:{firmware:'0.3.124',connectors:[{id:0,type:2},{id:1,type:1}]}};
   await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.125/);hardware.info.firmware='0.3.125';
   const compiled=await compileDesign(state,'p',hardware);assert.deepEqual(compiled.customIconIds,[icon.id]);assert(compiled.wire.includes(Buffer.from('linearGradient')));
   const settings=new Map(),manager=new StudioIcons({homey:{settings}});assert.equal(manager.upload({name:'Colours',svg:linear}).added,1);assert.equal(manager.upload({name:'Colours',svg:linear}).added,0);
  }finally{Icons.setCustom([]);}
 });
 test(location+' browser and Node produce identical paths and IDs without system fonts',()=>{
  const browser={TextEncoder};vm.createContext(browser);
  for(const name of ['custom-icon-font.js','custom-icons.js'])vm.runInContext(fs.readFileSync(base+'/settings/'+name,'utf8'),browser);
  for(const source of [linear,radial,colour,wrap('<text x="5" y="48" font-size="20">Tiny 1.2</text>')])assert.equal(browser.CustomIcons.validate(source),Custom.validate(source));
 });
}
