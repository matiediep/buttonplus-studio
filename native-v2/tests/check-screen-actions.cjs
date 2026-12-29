'use strict';
const assert = require('node:assert/strict');
const {spawn, spawnSync} = require('node:child_process');
const {once} = require('node:events');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {createInterface} = require('node:readline');
const homey = require('../../homey-app/lib/native/CompileDesign');
const desktop = require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
const archive = require('../../homey-app/lib/native/ConfigurationArchive');
const {decodeInput} = require('../../homey-app/lib/native/PanelActions');
const palette = require('../../homey-app/settings/color-palette');
const StudioLanguage = require('../../homey-app/settings/studio-language');

const clockSettings = {langCode:StudioLanguage.normalize(Intl.DateTimeFormat().resolvedOptions().locale)};
const localLabel = label => StudioLanguage.text(label,clockSettings.langCode);

function fixture() {
  const screens = ['Home','Other','Lamp 1','Lamp 2','Lamp 3','Lamp 4','Lamp 5','Lamp 6']
    .map((name,i)=>({id:String(i),name,elements:[{type:'text',text:name,x:5,y:5,width:75}]}));
  screens[2].elements.push({type:'value',source:'lamp|dim',x:5,y:30,width:75,unit:'%'});
  screens[0].mainButtons = {actions:['screen|0','next']};
  const modules = [0,1,2].map(i=>({id:'bar'+i,name:'Bar '+i,left:'Left',right:'Right',
    actions:['screen|'+(2+i*2),'screen|'+(3+i*2)]}));
  Object.assign(modules[2],{doubleActions:['screen|2','none'],tripleActions:['screen|3','none'],
    longpressActions:['screen|4','none']});
  const pages = [
    {id:'first',name:'First',screen:'1',modules:[],enabled:true},
    {id:'second',name:'Second',screen:'0',modules:modules.map(module=>module.id),enabled:true},
  ];
  return {version:1,palette:palette.defaults(),screens,modules,panels:[{id:'panel',name:'Panel',count:3,pages}]};
}

// Group each lamp card with its title and icon in firmware drawing order.
async function lampOverviewTiles(call) {
  const tiles=[];
  const [count]=await call('q');
  for(let index=0;index<count;index++){
    const [type,valueId,...text]=await call('Z',Buffer.of(index));
    if(type===3){
      tiles.push({background:index,valueId});
      continue;
    }
    const tile=tiles.at(-1);
    if(!tile)continue;
    if(type===1&&!valueId){
      tile.title=index;
      tile.name=Buffer.from(text).toString();
    }
    if(type===2&&valueId===tile.valueId)tile.icon=index;
  }
  return tiles;
}

async function checkScreenSideButtons({call,clicks,edge,verify,hardware}) {
  const lighting = fixture();
  const colors = {id:'colors',name:'Color controls',elements:[{type:'text',text:'Color controls',x:5,y:5}],
    mainButtons:{actions:['none','none']}};
  lighting.screens.push(colors);
  lighting.modules[0].actions[1] = 'screen|colors|screen';
  lighting.modules[2].doubleActions[0] = 'screen|colors|current';
  const currentHardware = {info:{...hardware.info,firmware:'0.3.163'}};
  const design = await homey.compileDesign(lighting,'panel',currentHardware);
  assert.deepEqual(await desktop.compileDesign(lighting,'panel',currentHardware),design);
  await assert.rejects(homey.compileDesign(lighting,'panel',{info:{...hardware.info,firmware:'0.3.162'}}),/0\.3\.163/);
  const contextId = Number(Object.keys(design.contextButtons)[0]);
  assert(contextId > 0);
  const sceneToken = Buffer.from('bcde5690','hex');
  assert.equal((await call('S',Buffer.concat([sceneToken,design.wire])))[0],0);
  assert.equal((await call('C',sceneToken))[4],0);
  await edge(1,2,1);
  await call('P',Buffer.of(2));
  await clicks(3,1);
  await verify(2,'Lamp 1');
  await clicks(7,2);
  await verify(2,'Color controls');
  await clicks(1,1);
  await verify(2,'Home');
  await clicks(4,1);
  await verify(2,'Color controls');
  await clicks(2,1);
  await verify(2,'Color controls');
  const packet = Buffer.concat([await call('J'),Buffer.alloc(8)]);
  assert.deepEqual(decodeInput(packet),{page:2,button:2,code:2,context:contextId});
  await edge(2,0,65);
  await call('P',Buffer.of(1));
  assert.deepEqual(decodeInput(Buffer.concat([await call('J'),Buffer.alloc(8)])),
    {page:2,button:2,code:1,context:contextId});
  await edge(2,1,65);
  await verify(1,'Other');
}

async function checkFavoriteCategories({call,clicks,edge,connectors}) {
  const categorized=fixture();
  const pages=require('../../homey-app/settings/device-pages');
  const sonos={id:'node',name:'Sonos',icon:'speaker',status:'node|speaker_playing',playingStatus:true,
    playback:true,level:'node|volume_set',actions:['toggle|node|speaker_playing',null,null,null,null,
      'adjust|node|volume_set|-5','adjust|node|volume_set|5']};
  categorized.pageTemplates=[{id:'media',name:'Multimedia',kind:'media'}];
  categorized.panels[0].pages[1]={id:'media-page',name:'Multimedia',screen:null,modules:[],
    enabled:true,templateId:'media',returnPage:'first',devices:[sonos]};
  sonos.favoriteCategories=true;
  sonos.favorites=[
    {id:'album',name:'Studio Album',category:'albums'},
    {id:'playlist1',name:'Evening Playlist',category:'playlists'},
    {id:'playlist2',name:'Morning Playlist',category:'playlists'},
    {id:'track',name:'Single Track'},
  ];
  const compileCategories=(client,build)=>client.compileDesign(categorized,'panel',
    {info:{firmware:'0.3.'+build,connectors}},undefined,undefined,{langCode:'nl'});
  // Compile shared references without a raster, then let the actual firmware validator accept them.
  const refs=pages.favoriteReferences({node:sonos.favorites.map((row,i)=>({...row,image:'https://test.invalid/'+(i%2)}))});
  const dynamic=async client=>client.compileDesign(categorized,'panel',
    {info:{firmware:'0.3.383',diagnostics:{favoriteCache:1},connectors}},undefined,undefined,{langCode:'nl'},refs);
  const live=await dynamic(homey);
  assert.deepEqual((await dynamic(desktop)).wire,live.wire);
  assert.deepEqual({...live.favoriteArtwork.node},{album:1,playlist1:2,playlist2:1,track:2});
  const marker=Buffer.of(20,0,0,2,0,0,0,80,2);
  assert(live.wire.includes(marker));
  assert(!live.wire.includes(Buffer.from('test.invalid')));
  const liveToken=Buffer.from('bcde5700','hex');
  assert.equal((await call('S',Buffer.concat([liveToken,live.wire])))[0],0);
  assert.equal((await call('C',liveToken))[4],0);
  // Compare identical 44-image inputs with and without the new capability.
  const sample=structuredClone(categorized);
  const items=Array.from({length:44},(_,i)=>({id:'s'+i,name:'Station '+i,image:'https://test.invalid/'+i}));
  sample.panels[0].pages[1].devices[0].favorites=pages.mediaFavorites(items);
  const images=items.map((_,i)=>Buffer.alloc(12800,i+1).toString('base64'));
  const references=pages.favoriteReferences({node:items});
  const compare=(client,enabled)=>client.compileDesign(sample,'panel',
    {info:{firmware:'0.3.383',connectors,diagnostics:enabled?{favoriteCache:1}:{}}},
    undefined,undefined,{langCode:'nl'},enabled?references:{...references,images,edge:80});
  const embedded=await compare(homey,false),cached=await compare(homey,true);
  assert.equal(embedded.wire.length-cached.wire.length,44*12800-1);
  assert.deepEqual((await compare(desktop,true)).wire,cached.wire);
  assert.deepEqual(cached.favoriteArtwork,embedded.favoriteArtwork);
  assert(cached.wire.includes(Buffer.of(20,0,0,2,0,0,0,80,44)));
  const categories=await compileCategories(homey,226);
  assert.deepEqual((await compileCategories(desktop,226)).wire,categories.wire);
  const iconIds=require('node:fs').readFileSync(path.join(__dirname,'../main/studio_icon_ids.inc'),'utf8');
  const icons=[...iconIds.matchAll(/"([^"]+)"/g)].map(match=>match[1]);
  const face=async()=>(await call('U',Buffer.of(3)))[1];
  const led=async button=>(await call('l',Buffer.of(button))).some(Boolean);
  const {encodeValueId}=require('../../homey-app/lib/native/value-id.cjs');
  const status=categories.values.find(value=>value.source===sonos.status&&value.valueMedia?.text);
  const report=async(text,id=status.id)=>{
    const chars=Buffer.from(text);
    const encodedId=encodeValueId(id);
    assert.deepEqual(await call('V',Buffer.concat([encodedId,Buffer.of(chars.length),chars])),
      Buffer.concat([encodedId,Buffer.of(0)]));
  };
  const categoriesToken=Buffer.from('bcde5701','hex');
  assert.equal((await call('S',Buffer.concat([categoriesToken,categories.wire])))[0],0);
  assert.equal((await call('C',categoriesToken))[4],0);
  await edge(1,2,1);
  await call('P',Buffer.of(2));
  await clicks(3,1);
  await call('j');
  await report('40%',categories.values.find(value=>value.source===sonos.level).id);
  // Shared values can already occupy the local IDs for the favorite name and navigation labels.
  await report('Paused',1);
  await report('december',3);
  await edge(2,0,45);
  assert.deepEqual(await call('j'),Buffer.of(2,2,28,0,0));
  assert.equal((await call('Z',Buffer.of(4))).subarray(2).toString(),'40%');
  await edge(2,1,45);
  assert.deepEqual(await call('j'),Buffer.alloc(5));
  await clicks(4,1);
  const favoriteText=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
  assert.equal(await favoriteText(1),'Radiostations');
  assert.equal(await favoriteText(2),'Geen favoriete radiostations');
  assert.equal(await led(4),true);
  assert.equal(await led(5),false);
  assert.equal(await led(6),false);
  await report('Gepauzeerd');
  await call('j');
  await clicks(2,1);
  await clicks(3,1);
  assert.deepEqual(await call('j'),Buffer.alloc(5));
  await clicks(5,1);
  assert.equal(await favoriteText(1),'Afspeellijsten');
  assert.equal(await favoriteText(2),'Evening Playlist');
  assert.equal(await favoriteText(3),'‹ Vorige');
  assert.equal(await favoriteText(4),'Volgende ›');
  assert.equal(await led(4),false);
  assert.equal(await led(5),true);
  assert.equal(await led(6),false);
  assert.equal(await face(),icons.indexOf('play'));
  await clicks(2,1);
  assert.equal(await favoriteText(2),'Morning Playlist');
  assert.equal(await favoriteText(5),'2/2');
  await clicks(1,1);
  assert.equal(await favoriteText(2),'Evening Playlist');
  await clicks(2,1);
  assert.equal(await favoriteText(2),'Morning Playlist');
  await clicks(3,1);
  const categoryEvent=await call('j');
  assert.deepEqual(categoryEvent.subarray(0,3),Buffer.of(2,3,66));
  assert.equal(pages.action(categorized.panels[0],pages.WIDE_DEVICE_CONTEXT+categoryEvent.readUInt16LE(3),3,2,categoryEvent[2]),
    'media-favorite|node|speaker_playing|playlist2');
  assert.equal(await face(),icons.indexOf('pause'));
  await report('Gepauzeerd');
  assert.equal(await face(),icons.indexOf('play'));
  await edge(3,0,45);
  assert.equal((await call('j'))[2],66);
  assert.equal(await face(),icons.indexOf('pause'));
  await edge(3,1,45);
  assert.deepEqual(await call('j'),Buffer.alloc(5));
  await report('Speelt');
  assert.equal(await face(),icons.indexOf('pause'));
  await edge(3,0,45);
  assert.equal((await call('j'))[2],2);
  assert.equal(await face(),icons.indexOf('play'));
  await edge(3,1,45);
  assert.deepEqual(await call('j'),Buffer.alloc(5));
  await report('Gepauzeerd');
  assert.equal(await face(),icons.indexOf('play'));
  await clicks(6,1);
  assert.equal(await led(4),false);
  assert.equal(await led(5),false);
  assert.equal(await led(6),true);
  assert.equal(await face(),icons.indexOf('play'));
  assert.equal(await favoriteText(1),'Albums');
  assert.equal(await favoriteText(2),'Studio Album');
  await clicks(8,1);
  await clicks(4,1);
  assert.equal(await favoriteText(1),'Radiostations');

  // A preset with an opaque BluOS source remains playable from All favorites.
  sonos.favorites[3]={id:'1',name:'Player Preset'};
  const all=await compileCategories(homey,246);
  assert.deepEqual((await compileCategories(desktop,246)).wire,all.wire);
  const allToken=Buffer.from('bcde5703','hex');
  assert.equal((await call('S',Buffer.concat([allToken,all.wire])))[0],0);
  assert.equal((await call('C',allToken))[4],0);
  await edge(1,2,1);
  await call('P',Buffer.of(2));
  await clicks(3,1);
  await clicks(4,1);
  assert.equal(await favoriteText(1),'Radiostations');
  await clicks(7,1);
  assert.equal(await favoriteText(1),'Alle favorieten');
  assert.equal(await led(7),true);
  await clicks(1,1);
  assert.equal(await favoriteText(2),'Player Preset');
  await clicks(3,1);
  const presetEvent=await call('j');
  assert.equal(presetEvent[2],67);
  assert.equal(pages.action(categorized.panels[0],pages.WIDE_DEVICE_CONTEXT+presetEvent.readUInt16LE(3),3,2,presetEvent[2]),
    'media-favorite|node|speaker_playing|1');
  await clicks(6,1);
  assert.equal(await favoriteText(2),'Studio Album');
  // A panel that cannot display All favorites keeps its unfiltered list.
  const legacyPreset=await compileCategories(homey,245);
  delete sonos.favoriteCategories;
  assert.deepEqual((await compileCategories(homey,245)).wire,legacyPreset.wire);
  sonos.favoriteCategories=true;

  const legacyCategories=(await compileCategories(homey,224)).wire;
  delete sonos.favoriteCategories;
  assert.deepEqual((await compileCategories(homey,224)).wire,legacyCategories);
  sonos.favoriteCategories=true;
  sonos.favorites=[];
  const emptyCategories=await compileCategories(homey,225);
  const emptyCategoriesToken=Buffer.from('bcde5702','hex');
  assert.equal((await call('S',Buffer.concat([emptyCategoriesToken,emptyCategories.wire])))[0],0);
  assert.equal((await call('C',emptyCategoriesToken))[4],0);
  await edge(1,2,1);
  await call('P',Buffer.of(2));
  await clicks(3,1);
  await report('Paused',1);
  await clicks(4,1);
  assert.equal(await favoriteText(2),'Geen favoriete radiostations');
}

async function checkLightFeedback({call,clicks,edge,connectors}) {
  const pages=require('../../homey-app/settings/device-pages');
  const StudioBindings=require('../../homey-app/lib/StudioBindings');
  const {encodeValueId}=require('../../homey-app/lib/native/value-id.cjs');
  const state=fixture();
  const lamp={id:'light',name:'Test light',status:'light|onoff',level:'light|dim',
    hue:'light|light_hue',color:'light|onoff',temperature:'light|light_temperature',
    saturation:'light|light_saturation',actions:['toggle|light|onoff',null,null]};
  const template={id:'lights',name:'Lights',kind:'lamp',overview:'status',devices:[lamp],
    controls:pages.defaultLampControls,fields:pages.defaultLampFields};
  state.pageTemplates=[template];
  state.panels[0].pages[1]={id:'lights-page',name:'Lights',templateId:'lights',screen:null,modules:[],
    enabled:true,returnPage:'first',devices:pages.lampDevices(template)};
  const hardware={info:{firmware:'0.3.227',connectors}};
  const compiled=await homey.compileDesign(state,'panel',hardware);
  const desktopDesign=await desktop.compileDesign(state,'panel',hardware);
  assert.deepEqual(desktopDesign.wire,compiled.wire);
  const colorBinding=compiled.values.find(value=>value.source===lamp.status&&value.lampColor);
  assert(colorBinding);
  assert.equal(colorBinding.lampColor.hue,lamp.hue);
  assert.deepEqual(desktopDesign.values.find(value=>value.id===colorBinding.id),colorBinding);
  const token=Buffer.from('bcde5710','hex');
  assert.equal((await call('S',Buffer.concat([token,compiled.wire])))[0],0);
  assert.equal((await call('C',token))[4],0);
  const modeBinding=mode=>compiled.values.find(value=>value.lampReading===mode).id;
  const report=async(id,text)=>{
    const bytes=Buffer.from(text);
    assert.equal((await call('V',Buffer.concat([encodeValueId(id),Buffer.of(bytes.length),bytes]))).at(-1),0);
  };
  const bindings=new StudioBindings({
    getData:()=>({id:'panel'}),
    homey:{app:{runtime:{native:{value:async(_panel,id,text)=>report(id,text)}}}},
  });
  const colorSnapshot={native:{values:[colorBinding],switches:[]}};
  bindings.setValue(lamp.status,{type:'boolean',value:true});
  bindings.setValue(lamp.saturation,{type:'number',value:1});
  const reportHue=async hue=>{
    bindings.setValue(lamp.hue,{type:'number',value:hue});
    await bindings.renderNative(colorSnapshot,false,()=>true,false);
  };
  await reportHue(2/3);
  await report(compiled.values.find(value=>value.source===lamp.status&&value.valueMedia?.text).id,'On');
  await edge(1,2,1);
  await call('P',Buffer.of(2));
  await clicks(3,1);
  assert.equal((await call('Z',Buffer.of(1))).subarray(2).toString(),'Test light');
  const shown=async()=>(await call('Z',Buffer.of(9))).subarray(2).toString();
  for(const [button,mode,start,first,latest] of [
    [4,'dim','40%','45%','50%'],
    [5,'hue','345°','0°','15°'],
    [6,'saturation','25%','35%','45%'],
    [7,'tint','3100 K','3200 K','3300 K'],
  ]){
    const id=modeBinding(mode);
    await report(id,start);
    await clicks(button,1);
    const heading=(await call('E')).subarray(1).toString();
    assert.equal(heading,'Test light',mode);
    await edge(2,0,45);
    assert.equal(await shown(),first,mode+' first press');
    if(mode==='hue')assert.match((await call('Z',Buffer.of(8))).subarray(2).toString(),/^#[0-9A-F]{6}$/);
    const firstEvent=await call('j');
    assert.equal(firstEvent[1],2);
    await edge(2,1,45);
    assert.deepEqual(await call('j'),Buffer.alloc(5));
    assert.equal(await shown(),first,mode+' first release leaves the value as is');
    await edge(2,0,45);
    assert.equal(await shown(),latest,mode+' second press');
    assert.deepEqual(await call('j'),firstEvent);
    await edge(2,1,45);
    assert.deepEqual(await call('j'),Buffer.alloc(5));
    await report(id,first);
    await edge(2,2,4000);
    assert.equal(await shown(),latest,mode+' intermediate response');
    await report(id,latest);
    await report(id,first);
    await edge(2,2,3100);
    assert.equal(await shown(),latest,mode+' delayed response after confirmation');
    await report(id,latest);
    await edge(2,2,1);
    await report(id,start);
    assert.equal(await shown(),start,mode+' current value after settlement');
    await edge(2,0,45);
    await edge(2,1,45);
    await edge(2,2,10001);
    assert.equal(await shown(),start,mode+' timeout restores the reported value');
    if(mode==='hue'){
      const swatch=async()=>(await call('Z',Buffer.of(8))).subarray(2).toString();
      assert.equal(await swatch(),'#0000FF');
      await reportHue(1/3);
      assert.equal(await swatch(),'#00FF00');
    }
  }
}

// Compare preview lines with the decoded button objects and the panel's rendered glyphs.
async function checkOverviewWrapping({call,connectors,edge}){
  const state=fixture();
  const names=['Gezinskamer-TV','STK1 - Audio/TV Keuken'];
  state.pageTemplates=[{id:'audio',name:'Audio',kind:'media'}];
  state.panels[0].pages[1]={id:'audio-page',name:'Audio',templateId:'audio',screen:null,modules:[],
    enabled:true,returnPage:'first',devices:names.map((name,i)=>({
      id:'music'+i,name,icon:'speaker',status:'music'+i+'|onoff',playingStatus:false,playback:false,
      actions:['toggle|music'+i+'|onoff',null,null,null,null,null,null]}))};
  const hardware={info:{firmware:'0.3.384',connectors}};
  const {wire}=await homey.compileDesign(state,'panel',hardware);
  assert.deepEqual((await desktop.compileDesign(state,'panel',hardware)).wire,wire);
  const token=Buffer.from('abcdf321','hex');
  assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
  assert.equal((await call('C',token))[4],0);
  await edge(1,2,1);
  await call('P',Buffer.of(2));
  const layouts=require('../../homey-app/settings/device-pages').overviewButtonLayouts(names,'media');
  for(const [slot,name] of names.entries()){
    const {lines,label}=layouts.get(name);
    assert.deepEqual(lines,slot?['STK1 - Audio/','TV Keuken']:['Gezinskamer-','TV']);
    assert.equal(label.size,19);
    for(const [index,line] of lines.entries()){
      const actual=await call('F',Buffer.of(slot+3,index+1,1));
      assert.deepEqual(actual,Buffer.concat([Buffer.of(label.size,label.y+index*label.height),Buffer.from(line)]));
    }
  }
}

async function checkOverviewGestures({call,clicks,edge,connectors}) {
  const pages=require('../../homey-app/settings/device-pages');
  const desktopPages=require('../../standalone-studio/vendor/studio/settings/device-pages');
  const {encodeValueId}=require('../../homey-app/lib/native/value-id.cjs');
  const codes=pages.overviewShortcuts;
  const state=fixture();
  const lamp={id:'light',name:'Lamp',status:'light|onoff',level:'light|dim',temperature:'light|light_temperature',
    actions:['toggle|light|onoff',null,null]};
  const lighting={id:'lights',name:'Lights',kind:'lamp',overview:'temperature',
    controls:pages.defaultLampControls,fields:pages.defaultLampFields};
  const media={id:'music',name:'Music',icon:'speaker',playingStatus:true,status:'music|speaker_playing',level:'music|volume_set',playback:true,
    actions:['toggle|music|speaker_playing',null,null,null,null,'adjust|music|volume_set|-5','adjust|music|volume_set|5']};
  const cover={id:'shade',name:'Shade',coverType:'blind',status:'shade|windowcoverings_state',level:'shade|windowcoverings_set',
    adjustPosition:true,adjustTilt:false,tiltSet:false,tiltDirections:[null,null],actions:['cover|shade|windowcoverings_state|up','cover|shade|windowcoverings_state|down',null,null]};
  state.pageTemplates=[lighting,{id:'audio',name:'Audio',kind:'media'},{id:'cover',name:'Cover',kind:'cover'}];
  state.panels[0].pages.splice(1,1,...[
    ['lights',pages.lampDevices(lighting,[lamp])],['audio',[media]],['cover',[cover]],
  ].map(([templateId,devices])=>({id:templateId+'-page',name:templateId,templateId,screen:null,modules:[],
    enabled:true,returnPage:'first',devices})));
  const compile=(client,build=pages.OVERVIEW_SHORTCUTS_BUILD,bars=connectors)=>client.compileDesign(
    state,'panel',{info:{firmware:'0.3.'+build,connectors:bars}});
  let token=0x57500000;
  async function activate(compiled){
    const value=Buffer.alloc(4);
    value.writeUInt32LE(++token);
    assert.equal((await call('S',Buffer.concat([value,compiled.wire])))[0],0);
    assert.equal((await call('C',value))[4],0);
    await edge(1,2,1);
  }
  async function report(id,text){
    const bytes=Buffer.from(text);
    await call('V',Buffer.concat([encodeValueId(id),Buffer.of(bytes.length),bytes]));
  }
  async function event(page,key,code,action){
    assert.deepEqual(await call('j'),Buffer.of(page,key,code,0,0));
    for(const editor of [pages,desktopPages])
      assert.equal(editor.action(state.panels[0],pages.WIDE_DEVICE_CONTEXT,key,page,code),action);
  }
  const compiled=await compile(homey);
  assert.deepEqual((await compile(desktop)).wire,compiled.wire);
  assert(compiled.values.some(value=>value.source===lamp.temperature&&value.lampReading==='tint'));
  await activate(compiled);
  await call('P',Buffer.of(2));
  await clicks(3,2);
  await event(2,3,codes.primary,'toggle|light|onoff');
  await edge(3,0,50);
  await edge(3,2,1000);
  await event(2,3,codes.lower,'adjust|light|dim|-5');
  await edge(3,2,500);
  await event(2,3,codes.lower,'adjust|light|dim|-5');
  await edge(3,1,25);
  await edge(3,0,750);
  await edge(3,2,1000);
  await event(2,3,codes.raise,'adjust|light|dim|5');
  await edge(3,1,25);
  await edge(3,0,1050);
  await edge(3,2,1000);
  await event(2,3,codes.lower,'adjust|light|dim|-5');
  await edge(3,1,25);
  await clicks(3,1);
  assert.deepEqual(await call('j'),Buffer.alloc(5));
  // Once detail has opened, the power button uses the original detail event.
  await edge(3,0,50);
  await event(2,3,19,'toggle|light|onoff');
  await edge(3,1,25);

  await call('P',Buffer.of(3));
  await clicks(3,2);
  await event(3,3,codes.primary,media.actions[0]);
  await edge(3,0,50);
  await edge(3,2,1000);
  await event(3,3,codes.lower,media.actions[5]);
  await edge(3,1,25);
  await edge(3,0,400);
  await edge(3,2,1000);
  await event(3,3,codes.raise,media.actions[6]);
  await edge(3,1,25);

  await call('P',Buffer.of(4));
  const coverBinding=compiled.values.find(value=>value.source===pages.coverStateSource(cover)&&value.raw);
  await report(coverBinding.id,'closed');
  await clicks(3,2);
  await event(4,3,codes.primary,cover.actions[0]);
  await report(coverBinding.id,'open');
  await clicks(3,2);
  await event(4,3,codes.close,cover.actions[1]);

  // A short power press toggles on release. Holding opens the selector without sending power.
  const source='studio-light-room:hue-room-1234567890abcdef-00000000-0000-0000-0000-000000000001|onoff';
  const scenes=['Reading','Evening'].map((name,i)=>({name,id:'00000000-0000-0000-0000-00000000000'+i}));
  const room={id:source,status:source,name:'Room',level:source.replace('|onoff','|dim'),actions:['toggle|'+source,null,null],scenes};
  const page=state.panels[0].pages[1],original=page.devices;
  page.devices=pages.lampDevices(lighting,[room,lamp]);
  assert(!(await compile(homey,pages.LAMP_SCENES_BUILD-1)).wire.includes(Buffer.from('Evening')));
  const sceneText=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
  for(const count of [5,4,3,2,1]){
    state.panels[0].count=count;
    const args=[pages.LAMP_SCENES_BUILD,Array.from({length:count+1},(_,id)=>({id,type:id?1:2}))];
    const design=await compile(desktop,...args);
    assert.deepEqual(design.wire,(await compile(homey,...args)).wire);
    assert(design.wire.includes(Buffer.from('Evening')));
    await activate(design);
    await call('P',Buffer.of(2));
    await clicks(3,1);
    await edge(3,0,50);
    assert.deepEqual(await call('j'),Buffer.alloc(5));
    await edge(3,1,65);
    await event(2,3,19,'toggle|'+source);
    assert.match(await sceneText(8),/sc[eè]nes/i);
    if(count>1)await clicks(4,1); // The hold must also work from dimming.
    await edge(3,0,100);
    await edge(3,2,1000);
    await edge(3,1,65);
    assert.deepEqual(await call('j'),Buffer.alloc(5));
    assert.equal(await sceneText(3),'Reading');
    assert.equal(await sceneText(2),'1/2');
    await edge(2,0,75);
    await edge(2,2,1000);
    await edge(2,1,65);
    assert.deepEqual(await call('j'),Buffer.alloc(5));
    assert.equal(await sceneText(3),'Evening');
    assert.equal(await sceneText(2),'2/2');
    await clicks(3,1);
    await event(2,3,65,'scene|'+source+'|'+scenes[1].id);
    await edge(3,0,100);
    await edge(3,2,1000);
    await edge(3,1,65);
    await clicks(2*count+2,1);
    await clicks(3,1);
    await event(2,3,19,'toggle|'+source);
  }
  // A single tap opens scenes. Paging changes the keys without leaving the selected mode.
  const full={...room,hue:'light|light_hue',saturation:'light|light_saturation',temperature:'light|light_temperature'};
  for(const count of [2,3,4,5]){
    state.panels[0].count=count;
    page.devices=pages.lampDevices(lighting,[full,{...room,id:source.replace('1|','2|'),status:source.replace('1|','2|'),temperature:full.temperature},lamp]);
    const args=[pages.LAMP_SCENE_KEYS_BUILD,Array.from({length:count+1},(_,id)=>({id,type:id?1:2}))];
    const design=await compile(desktop,...args);
    assert.deepEqual(design.wire,(await compile(homey,...args)).wire);
    await activate(design);
    await call('P',Buffer.of(2));
    await clicks(3,1);
    await clicks(4,1);
    assert.equal(await sceneText(3),'Reading');
    assert.deepEqual(await call('j'),Buffer.alloc(5));
    await clicks(2,1);
    await clicks(3,1);
    await event(2,3,65,'scene|'+source+'|'+scenes[1].id);
    const heading=await sceneText(5);
    if(count===2)await clicks(5,1);
    await clicks(count===2?3:5,1);
    const dim=await sceneText(5);
    assert.notEqual(dim,heading);
    if(count===3){
      await clicks(7,1);
      assert.equal(await sceneText(5),dim);
      await clicks(3,1);
      const tint=await sceneText(5);
      assert.notEqual(tint,dim);
      await clicks(7,1);
      assert.equal(await sceneText(5),tint);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      await clicks(8,1);
      await clicks(4,1);
      await clicks(6,1);
      assert.equal(await sceneText(5),tint);
      await clicks(4,1);
      assert.equal(await sceneText(3),'Reading');
      await clicks(8,1);
      assert.equal(await sceneText(5),tint);
    }
  }
  // The scene shortcut can open a scene list without a scene key on the detail page.
  state.panels[0].count=3;
  lighting.lampGestures=['detail','on','scenes','hue'];
  lighting.lampLayout={slots:['on','dim',null,null,null],start:'on'};
  await activate(await compile(homey,pages.LAMP_GESTURE_BUILD));
  await call('P',Buffer.of(2));
  await clicks(3,3);
  assert.equal(await sceneText(3),'Reading');
  await clicks(3,1);
  assert.deepEqual(await call('j'),Buffer.of(2,3,64,0,0));
  delete lighting.lampGestures;
  delete lighting.lampLayout;
  page.devices=original;
  // A single bar still has the overview's dim shortcut even without a dim detail key.
  state.panels[0].count=1;
  await activate(await compile(homey,pages.OVERVIEW_SHORTCUTS_BUILD,connectors.slice(0,2)));
  await call('P',Buffer.of(2));
  await edge(3,0,50);
  await edge(3,2,1000);
  await event(2,3,codes.lower,'adjust|light|dim|-5');
  await edge(3,1,25);

  lighting.lampPress='toggle';
  await assert.rejects(compile(homey,pages.OVERVIEW_SHORTCUTS_BUILD-1,connectors.slice(0,2)),/0\.3\.235/);
  const direct=await compile(homey,pages.OVERVIEW_SHORTCUTS_BUILD,connectors.slice(0,2));
  assert.deepEqual((await compile(desktop,pages.OVERVIEW_SHORTCUTS_BUILD,connectors.slice(0,2))).wire,direct.wire);
  await activate(direct);
  await call('P',Buffer.of(2));
  await clicks(3,1);
  await event(2,3,codes.primary,'toggle|light|onoff');
  await clicks(3,1);
  await event(2,3,codes.primary,'toggle|light|onoff');
}

async function check() {
  const state = fixture();
  const connectors = Array.from({length:4},(_,id)=>({id,type:id ? 1 : 2}));
  const hardware = {info:{connectors,firmware:'0.3.156'}};
  for (const compiler of [homey,desktop]) {
    await assert.rejects(compiler.compileDesign(state,'panel',{info:{...hardware.info,firmware:'0.3.155'}}),/0\.3\.156/);
  }
  const {wire,values} = await homey.compileDesign(state,'panel',hardware);
  assert(values.some(value=>value.source==='lamp|dim'));
  assert.deepEqual((await desktop.compileDesign(state,'panel',hardware)).wire,wire);

  const exported = archive.selectState(state,'panel');
  assert.equal(exported.screens.length,8);
  const existing = fixture();
  existing.screens[2].elements[0].text = 'Existing lamp';
  const restored = archive.mergeState(existing,exported);
  assert.equal(restored.modules.find(module=>module.id===restored.panels[0].pages[1].modules[0]).actions[0],'screen|2-panel');
  assert.equal(archive.mergeState(restored,exported).screens.length,restored.screens.length);
  assert.equal(existing.modules[0].actions[0],'screen|2');

  const cwd = path.resolve(__dirname,'..');
  const temp = mkdtempSync(path.join(tmpdir(),'bp-screen-actions-'));
  let firmware;
  try {
    const stubs = path.join(temp,'stubs.o');
    const binary = path.join(temp,'firmware');
    for (const args of [
      ['-Dmain=toggle_test','-Dmain_views_show=test_main_views_show',
        '-Dmain_views_alternate=test_main_views_alternate','-c','tests/button-toggle.c','-o',stubs],
      ['tests/design-firmware.c',...['panel_pin','panel_media_overview','panel_notifications','panel_incidents_render','panel_http_incidents','main_view_format','button_view_format','panel_design','panel_design_format','panel_http_design','main_views','panel_clock','button_views','panel_core','panel_navigation','panel_buttons','panel_lighting','panel_device_page',
        'panel_sleep','panel_model','panel_incidents','shared_values','font_fit','startup_lights'].map(name=>'main/'+name+'.c'),
        'tests/host/design-store-stub.c',stubs,'-lm',...(process.platform==='darwin'?[]:['-lcrypto']),'-o',binary],
    ]) {
      const results = spawnSync('cc',['-std=c11','-Itests/host','-Imain',...args],{cwd,encoding:'utf8'});
      assert.equal(results.status,0,results.stderr);
    }
    firmware = spawn(binary,{cwd,stdio:['pipe','pipe','inherit']});
    const lines = createInterface({input:firmware.stdout});
    async function call(op,bytes = Buffer.alloc(0)) {
      const reply = once(lines,'line');
      firmware.stdin.write(op+' '+bytes.toString('hex')+'\n');
      return Buffer.from((await reply)[0],'hex');
    }
    const token = Buffer.from('bcde1234','hex');
    assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
    assert.equal((await call('C',token))[4],0);
    const verify = async (page,name) => assert.deepEqual(await call('E'),Buffer.concat([Buffer.of(page),Buffer.from(name)]));
    let now = 1000;
    async function edge(button,kind,wait) {
      const bytes = Buffer.of(button,kind,0,0,0,0);
      now += wait;
      bytes.writeUInt32LE(now,2);
      await call('E',bytes);
    }
    async function clicks(button,count) {
      for (let i=0; i<count; i++) {
        await edge(button,0,65);
        await edge(button,1,65);
      }
      await edge(button,2,400);
    }
    if(process.argv.includes('--overview-wrapping')){
      await checkOverviewWrapping({call,connectors,edge});
      console.log('Overview button wrapping matches firmware');
      return;
    }
    if(process.argv.includes('--overview-gestures')){
      await checkOverviewGestures({call,clicks,edge,connectors});
      console.log('Both Studio compilers and firmware passed device overview gestures.');
      return;
    }
    if(process.argv.includes('--light-feedback')){
      await checkLightFeedback({call,clicks,edge,connectors});
      console.log('Both Studio compilers and firmware passed fast light adjustment and delayed feedback.');
      return;
    }
    if(process.argv.includes('--media-favorite-categories')){
      await checkFavoriteCategories({call,clicks,edge,connectors});
      console.log('Both Studio compilers and firmware passed Sonos favorite category navigation.');
      return;
    }
    const shortcutsOnly=process.argv.includes('--template-shortcuts');
    if (shortcutsOnly || process.argv.includes('--template-home')) {
      const Pages=require('../../homey-app/settings/device-pages');
      const Weather=require('../../homey-app/settings/weather-templates');
      const OpenMeteo=require('../../homey-app/lib/OpenMeteo');
      const sample=OpenMeteo.location({name:'Test',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'});
      const forecast=Weather.pageSource(Weather.sources({devices:[{id:sample.id,name:sample.name,
        driverId:'open-meteo:forecast',capabilities:OpenMeteo.capabilities(null,sample,Date.now())} ]})[0]);
      const nav=fixture(), panel=nav.panels[0];
      const [middle,home]=panel.pages;
      panel.startPageId=home.id;
      panel.homeReturnSeconds=30;
      panel.pages.push(
        {id:'lights',name:'Lights',enabled:true,screen:null,modules:[],templateId:'lights',returnPage:middle.id,
          devices:Pages.lampDevices({kind:'lamp',controls:Pages.defaultLampControls},[{id:'lamp',name:'Deep light',status:'lamp|onoff',
            power:'toggle|lamp|onoff',actions:['toggle|lamp|onoff']}])},
        {id:'weather',name:'Weather',enabled:true,screen:null,modules:[],templateId:'weather'},
        {id:'energy',name:'Energy',enabled:true,screen:null,modules:[],templateId:'energy',
          navigation:Object.fromEntries([1,2,3,4,5,6,7].map(button=>[button,home.id]))},
      );
      nav.pageTemplates=[
        {id:'fixed-home',name:'Home',kind:'fixed',screen:home.screen,modules:['bar0']},
        {id:'lights',name:'Lights',kind:'lamp',overview:'status',controls:Pages.defaultLampControls,fields:Pages.defaultLampFields},
        {id:'weather',name:'Weather',kind:'weather',today:'today-full',forecast,
          radar:{id:'studio-buienradar-gps:test',name:'Test',driverId:'buienradar-gps:forecast',capabilities:[]}},
        {id:'energy',name:'Energy',kind:'energy',gridSource:'meter|power',solar:[{name:'Roof',power:'solar|power'}],battery:{mode:'auto'}},
      ];
      Object.assign(home,{templateId:'fixed-home',modules:['bar0']});
      const forecastTitle=Weather.pageElements(nav.pageTemplates[2],'forecast',clockSettings)[0].text;
      const radarTitle=Weather.pageElements(nav.pageTemplates[2],'radar',clockSettings)[0].text;
      nav.screens[0].mainButtons={actions:['none','none']};
      nav.screens[1].mainButtons={actions:['screen|2','screen|1'],doubleActions:['screen|3','none']};
      nav.modules[0].actions=['page|first','back'];
      nav.modules[1].actions=['page|lights','back'];
      middle.modules=['bar1'];
      const viewGeneration=async ()=>(await call('t')).readUInt32LE();
      const tokenFor=counter=>Buffer.of(counter,0x07,0x03,0x5b);
      const load=async (compiled,counter)=>{
        const token=tokenFor(counter);
        assert.equal((await call('S',Buffer.concat([token,compiled.wire])))[0],0);
        assert.equal((await call('C',token))[4],0);
        await edge(1,2,1);
      };
      const version=build=>({info:{...hardware.info,firmware:'0.3.'+build}});
      for(const [index,compiler] of [homey,desktop].entries()){
        if(shortcutsOnly){
          const shortcuts=structuredClone(nav);
          const lights=shortcuts.panels[0].pages[2];
          lights.navigation={7:{page:'weather',gesture:'click',templateButton:true}};
          await load(await compiler.compileDesign(shortcuts,'panel',version(Pages.LIST_SHORTCUT_BUILD)),7+index*2);
          await call('P',Buffer.of(3));
          await clicks(3,1);
          await clicks(7,1);
          assert.equal((await call('P'))[0],3,'the detail view keeps the paging key unassigned to navigation');
          await clicks(8,1);
          await clicks(7,1);
          assert.equal((await call('P'))[0],4,'the single-sheet list opens the linked weather page');
          await clicks(8,1);
          await verify(3,'Lights');

          lights.devices=Array.from({length:5},(_,i)=>({...lights.devices[0],id:'lamp'+i,name:'Lamp '+i}));
          await load(await compiler.compileDesign(shortcuts,'panel',version(Pages.LIST_SHORTCUT_BUILD)),8+index*2);
          await call('P',Buffer.of(3));
          const firstSheet=await viewGeneration();
          await clicks(7,1);
          assert.equal((await call('P'))[0],3);
          assert.notEqual(await viewGeneration(),firstSheet,'the second sheet restores the paging function');
          continue;
        }
        await load(await compiler.compileDesign(nav,'panel',version(Pages.TEMPLATE_HOME_BUILD-1),[],undefined,clockSettings),index*3+1);
        await clicks(3,1);
        await clicks(3,1);
        await clicks(3,1);
        await clicks(8,2);
        assert.equal((await call('P'))[0],3,'older firmware retains its original Back handling');
        const homeDesign=await compiler.compileDesign(nav,'panel',version(Pages.TEMPLATE_HOME_BUILD),[],undefined,clockSettings);
        await load(homeDesign,index*3+2);
        await verify(2,'Home');
        await clicks(3,1);
        await clicks(3,1);
        await verify(3,'Lights');
        const overviewView=await viewGeneration();
        await clicks(3,1);
        const lightView=await viewGeneration();
        assert.notEqual(lightView,overviewView);
        const onOff=homeDesign.values
          .find(value=>value.source==='lamp|onoff' && value.valueMedia?.text).id;
        const {encodeValueId}=require('../../homey-app/lib/native/value-id.cjs');
        await call('V',Buffer.concat([encodeValueId(onOff),Buffer.of(2),Buffer.from('On')]));
        assert.equal(await viewGeneration(),lightView);
        await clicks(8,1);
        assert.notEqual(await viewGeneration(),lightView);
        await verify(3,'Lights');
        await clicks(3,1);
        await clicks(8,2);
        await verify(2,'Home');
        await clicks(4,1);
        await verify(2,'Home');
        await call('P',Buffer.of(4));
        const today=await call('Z',Buffer.of(0));
        let weatherView=await viewGeneration();
        for(let i=0;i<18;i++){
          await clicks(4,1);
          const forecastView=await viewGeneration();
          assert.notEqual(forecastView,weatherView);
          assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),forecastTitle);
          await clicks(4,1);
          assert.equal(await viewGeneration(),forecastView);
          await clicks(5,1);
          weatherView=await viewGeneration();
          assert.notEqual(weatherView,forecastView);
          assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),radarTitle);
        }
        await clicks(8,1);
        assert.notEqual(await viewGeneration(),weatherView);
        assert.equal((await call('P'))[0],4);
        assert.deepEqual(await call('Z',Buffer.of(0)),today);
        await clicks(8,1);
        await verify(2,'Home');
        await call('P',Buffer.of(4));
        await clicks(4,1);
        await clicks(3,1);
        await clicks(8,1);
        await verify(2,'Home');
        await call('P',Buffer.of(4));
        await clicks(4,1);
        await clicks(8,2);
        await verify(2,'Home');
        await call('P',Buffer.of(5));
        await clicks(8,3);
        await verify(5,localLabel('Zonnepanelen'));
        await edge(8,0,65);
        await edge(8,2,1000);
        await verify(5,localLabel('Accu’s'));
        await edge(8,1,10);
        await clicks(8,3);
        await verify(5,localLabel('Zonnepanelen'));
        await clicks(8,1);
        await verify(5,localLabel('Energie'));
        await clicks(8,1);
        await verify(2,'Home');
        await call('P',Buffer.of(5));
        await clicks(8,3);
        await clicks(8,2);
        await verify(2,'Home');
        await call('P',Buffer.of(1));
        await clicks(1,1);
        await verify(1,'Lamp 1');
        await clicks(1,2);
        await verify(1,'Lamp 2');
        await clicks(2,1);
        await verify(1,'Other');
        await clicks(4,1);
        await verify(2,'Home');
        await call('P',Buffer.of(1));
        await call('P',Buffer.of(2));
        await clicks(4,2);
        await clicks(4,1);
        await verify(2,'Home');
        // Exercise the configured start page from a free page and two template details.
        for(const [page,button] of [[1,0],[3,3],[4,4]]){
          await call('P',Buffer.of(page));
          if(button)await clicks(button,1);
          for(const second of [0,20,29,30]){
            const current=await call('h',Buffer.of(second));
            assert.equal(current[0],second===30?2:page,'home timer on page '+page+' at '+second+'s');
          }
          await verify(2,'Home');
        }
        const compact=fixture();
        const small=compact.panels[0];
        small.count=0;
        small.pages[1]={...panel.pages[3]};
        small.pages[0].modules=[];
        compact.pageTemplates=[nav.pageTemplates[2]];
        await load(await compiler.compileDesign(compact,'panel',{info:{firmware:'0.3.'+Pages.TEMPLATE_HOME_BUILD,
          connectors:[connectors[0]]}},[],undefined,clockSettings),index*3+3);
        await call('P',Buffer.of(2));
        await clicks(2,1);
        assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),forecastTitle);
        await clicks(1,2);
        await verify(1,'Other');
      }
      console.log(shortcutsOnly?
        'Single-sheet device shortcuts, return navigation, and normal paging passed in both compilers.':
        'Template Back: start page, weather and energy sibling navigation, and returning from Today passed in both compilers.');
      return;
    }
    await edge(1,2,1);
    await verify(1,'Other');
    await call('P',Buffer.of(2));
    await verify(2,'Home');
    for (let button=3; button<=8; button++) {
      await clicks(button,1);
      await verify(2,'Lamp '+(button-2));
    }
    await clicks(7,2);
    await verify(2,'Lamp 1');
    await clicks(7,3);
    await verify(2,'Lamp 2');
    await edge(7,0,65);
    await edge(7,2,1000);
    await verify(2,'Lamp 3');
    await edge(7,1,10);
    await clicks(1,1);
    await verify(2,'Home');
    await clicks(3,1);
    await clicks(2,1);
    await verify(1,'Other');
    await call('P',Buffer.of(2));
    await verify(2,'Home');
    const local=fixture();
    local.panels[0].pages[0].modules=[local.modules[0].id];
    local.modules[0].actions=['page|second','page|first'];
    local.modules[0].doubleActions=['page|first','none'];
    local.modules[0].longpressActions=['page|second','none'];
    for(const compiler of [homey,desktop]){
      const previous=await compiler.compileDesign(local,'panel',hardware);
      assert.equal(previous.localPageRoutes,false);
      const current=await compiler.compileDesign(local,'panel',{info:{...hardware.info,firmware:'0.3.160'}});
      assert.equal(current.localPageRoutes,true);
      const nextToken=Buffer.from(compiler===homey?'bcde5678':'bcde5679','hex');
      assert.equal((await call('S',Buffer.concat([nextToken,current.wire])))[0],0);
      assert.equal((await call('C',nextToken))[4],0);
      await edge(1,2,1);
      await call('P',Buffer.of(1));
      await clicks(3,1);
      await verify(2,'Home');
      await clicks(3,2);
      await verify(1,'Other');
      await edge(3,0,65);
      await edge(3,2,1000);
      await verify(2,'Home');
      await edge(3,1,10);
      await clicks(4,1);
      await verify(1,'Other');
    }
    for(const compiler of [homey,desktop]){
      const energy=fixture(), panel=energy.panels[0];
      const energyName=localLabel('Energie');
      energy.pageTemplates=[{id:'energy',name:energyName,kind:'energy',gridSource:'meter|power',
        solar:[{name:'Roof',power:'solar|power'}]}];
      Object.assign(panel.pages[1],{name:energyName,screen:null,modules:[],templateId:'energy',
        navigation:{6:'third'}});
      panel.pages.push({id:'third',name:'Third',screen:'2',modules:[null,'bar1'],enabled:true});
      panel.pages[0].modules=['bar0'];
      energy.modules[0].actions=['page|second','none'];
      energy.modules[1].actions=['back','none'];
      const design=await compiler.compileDesign(energy,'panel',{info:{...hardware.info,firmware:'0.3.197'}},[],undefined,clockSettings);
      const token=Buffer.from(compiler===homey?'bcde57e1':'bcde57e2','hex');
      assert.equal((await call('S',Buffer.concat([token,design.wire])))[0],0);
      assert.equal((await call('C',token))[4],0);
      await edge(1,2,1);
      await call('P',Buffer.of(1));
      await clicks(3,1);
      await verify(2,energyName);
      await clicks(3,1);
      await verify(2,localLabel('Zonnepanelen'));
      await clicks(3,1);
      await clicks(6,1);
      await verify(3,'Lamp 1');
      await clicks(5,1);
      await verify(2,localLabel('Zonnepanelen'));
      await clicks(8,1);
      await verify(2,energyName);
      await clicks(8,1);
      await verify(1,'Other');
    }
    await checkScreenSideButtons({call,clicks,edge,verify,hardware});
    const devicePages = fixture();
    const panel = devicePages.panels[0];
    panel.pages[0].modules = ['bar0'];
    devicePages.modules[0].actions = ['page|second','none'];
    panel.pages[0].deviceLinks = [null,null,null,{page:'second',device:'d6'},null,null,null,null];
    devicePages.pageTemplates = [
      {id:'lamp-detail',name:'Lamp detail',kind:'detail',level:true},
      {id:'lights',name:'Lights',kind:'list',detail:'lamp-detail'},
    ];
    Object.assign(panel.pages[1],{name:'Lights',screen:null,modules:[],templateId:'lights',returnPage:'first',
      devices:Array.from({length:10},(_,i)=>({id:'d'+i,name:'Lamp '+(i+1),status:'d'+i+'|onoff',
        ...(i?{level:'d'+i+'|dim'}:{}),actions:['toggle|d'+i+'|onoff',null,i?'adjust|d'+i+'|dim|5':null]}))});
    const listing = await homey.compileDesign(devicePages,'panel',{info:{...hardware.info,firmware:'0.3.164'}});
    const listToken = Buffer.from('bcde5691','hex');
    assert.equal((await call('S',Buffer.concat([listToken,listing.wire])))[0],0);
    assert.equal((await call('C',listToken))[4],0);
    await edge(1,2,1);
    await call('P',Buffer.of(1));
    await clicks(3,1);
    await verify(2,'Lights');
    await clicks(7,1);
    await clicks(5,1);
    await verify(2,'Lamp 7');
    await clicks(5,1);
    assert.deepEqual(decodeInput(Buffer.concat([await call('J'),Buffer.alloc(8)])),
      {page:2,button:5,code:2,context:107});
    await clicks(8,1);
    await verify(2,'Lights');
    await clicks(5,1);
    await verify(2,'Lamp 7');
    await clicks(8,1);
    await clicks(8,1);
    await verify(1,'Other');
    await clicks(4,1);
    await verify(2,'Lamp 7');
    await clicks(8,1);
    await verify(1,'Other');
    panel.count=1;
    panel.barSlots=[3];
    panel.pages[0].deviceLinks=undefined;
    panel.pages[1].devices=Array.from({length:30},(_,i)=>({id:'d'+i,name:'Lamp '+(i+1),
      status:'d'+i+'|onoff',level:'d'+i+'|dim',actions:['toggle|d'+i+'|onoff',null,'adjust|d'+i+'|dim|5']}));
    const slim = await homey.compileDesign(devicePages,'panel',{info:{firmware:'0.3.165',connectors:[connectors[0],connectors[3]]}});
    const slimToken = Buffer.from('bcde5692','hex');
    assert.equal((await call('S',Buffer.concat([slimToken,slim.wire])))[0],0);
    assert.equal((await call('C',slimToken))[4],0);
    await edge(1,2,1);
    await call('P',Buffer.of(1));
    await clicks(7,1);
    await verify(2,'Lights');
    for(let i=0;i<29;i++)await clicks(2,1);
    await clicks(7,1);
    await verify(2,'Lamp 30');
    await clicks(7,1);
    assert.deepEqual(decodeInput(Buffer.concat([await call('J'),Buffer.alloc(8)])),
      {page:2,button:7,code:2,context:100});
    await clicks(8,1);
    await clicks(2,1);
    await clicks(7,1);
    await verify(2,'Lamp 1');
    panel.count=3;
    panel.barSlots=[1,2,3];
    const {defaultLampControls,defaultLampFields,lampDevices,deviceOverviewButtonLayout}=require('../../homey-app/settings/device-pages');
    const light=panel.pages[1];
    const lamps=light.devices.slice(0,10).map((lamp,index)=>index===0?
      {id:lamp.id,name:lamp.name,status:lamp.status,actions:[lamp.actions[0],null,null]}:lamp);
    lamps[2].name='Buiten spotjes woonkamer';
    Object.assign(lamps[6],{hue:'d6|light_hue',color:'d6|onoff',temperature:'d6|light_temperature',saturation:'d6|light_saturation'});
    const lampTemplate={id:'lights',name:'Lights',kind:'lamp',overview:'status',devices:lamps,
      controls:defaultLampControls,fields:defaultLampFields};
    devicePages.pageTemplates=[lampTemplate];
    light.devices=lampDevices(lampTemplate);
    const editable=await homey.compileDesign(devicePages,'panel',{info:{firmware:'0.3.167',connectors}});
    const editableToken=Buffer.from('bcde5693','hex');
    assert.equal((await call('S',Buffer.concat([editableToken,editable.wire])))[0],0);
    assert.equal((await call('C',editableToken))[4],0);
    await edge(1,2,1);
    await call('P',Buffer.of(1));
    await clicks(3,1);
    assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),'Lights');
    assert.equal((await call('Z',Buffer.of(1))).subarray(2).toString(),'1 / 3');
    const tiles=await lampOverviewTiles(call);
    assert.equal(tiles.length,4);
    const {icons}=require('../../homey-app/lib/native/catalog.json');
    const face=(icon,color)=>Buffer.concat([Buffer.of(2,icons.indexOf(icon)),Buffer.from(color,'hex')]);
    const lampIcon=async button=>(await call('U',Buffer.of(button,0,0))).subarray(0,5);
    for (const [slot,lamp] of lamps.slice(0,4).entries()) {
      const current=tiles[slot];
      const status=editable.values.find(value=>value.source===lamp.status&&value.valueMedia?.text);
      assert.ok(status, `Missing on/off source for ${lamp.name}`);
      assert.ok(Number.isInteger(current.icon), `Missing linked icon for ${lamp.name}`);
      assert.equal(current.valueId,status.id);
      assert.equal(current.name,slot===2?'Buiten spotjes…':lamp.name);
      const title=await call('N',Buffer.of(current.title));
      assert.equal(title[4],21);
      assert.equal(title[8],0);
      assert.deepEqual(title.subarray(5,8),Buffer.from('A6B7C3','hex'));
      assert.deepEqual([...(await call('N',Buffer.of(current.icon))).subarray(2,5)],[24,24,24]);
      for (const [line,label] of deviceOverviewButtonLayout(lamp.name,'lamp').lines.entries()) {
        const heading=await call('F',Buffer.of(slot+3,line+1));
        assert.deepEqual(heading.subarray(0,3),title.subarray(5,8));
        assert.equal(heading.subarray(3).toString(),label);
      }
    }
    assert.equal((await call('F',Buffer.of(7))).length,3);
    assert.equal((await call('F',Buffer.of(8))).length,3);
    assert.deepEqual(await call('U',Buffer.of(7)),face('next','91BAFF'));
    assert.deepEqual(await call('U',Buffer.of(8)),face('back','FFC38D'));
    const [first,second]=tiles;
    const firstStatus=first.valueId;
    const tile=await call('N',Buffer.of(first.background));
    const adjacentTile=await call('N',Buffer.of(second.background));
    assert.deepEqual([...tile],[3,128,138,84,0,255,255,255,0]);
    assert.deepEqual(await lampIcon(3),face('bulb','A6B7C3'));
    await call('V',Buffer.concat([Buffer.of(firstStatus,2),Buffer.from('On')]));
    assert.deepEqual([...(await call('N',Buffer.of(first.background)))],[3,129,138,84,0,255,255,255,0]);
    assert.deepEqual(await call('N',Buffer.of(second.background)),adjacentTile);
    const activeTitle=await call('N',Buffer.of(first.title));
    assert.equal(activeTitle[4],21);
    assert.deepEqual(activeTitle.subarray(5,8),Buffer.from('FFD17B','hex'));
    assert.deepEqual((await call('F',Buffer.of(3,1))).subarray(0,3),activeTitle.subarray(5,8));
    assert.deepEqual(await lampIcon(3),face('bulb-on','FFD17B'));
    assert.deepEqual(await lampIcon(4),face('bulb','A6B7C3'));
    await call('V',Buffer.concat([Buffer.of(firstStatus,3),Buffer.from('Off')]));
    assert.deepEqual(await call('N',Buffer.of(first.background)),tile);
    assert.deepEqual(await lampIcon(3),face('bulb','A6B7C3'));
    await clicks(3,1);
    assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Lamp 1');
    assert.equal((await call('Z',Buffer.of(6))).subarray(2).toString(),'Power');
    for(const [object,label] of [[7,'Off'],[8,'On']]){
      assert.equal((await call('Z',Buffer.of(object))).subarray(2).toString(),label);
      assert.equal((await call('N',Buffer.of(object)))[4],42);
    }
    assert((await call('M',Buffer.of(3)))[0]);
    for(const button of [4,5,6,7])assert.equal((await call('M',Buffer.of(button)))[0],0);
    const input=async()=>decodeInput(Buffer.concat([await call('J'),Buffer.alloc(8)]));
    const reading=async id=>(await call('Z',Buffer.of(id))).subarray(2).toString();
    const {encodeValueId}=require('../../homey-app/lib/native/value-id.cjs');
    const report=async(id,text)=>{
      const bytes=Buffer.from(text);
      await call('V',Buffer.concat([encodeValueId(id),Buffer.of(bytes.length),bytes]));
    };
    const previousInput=await input();
    await edge(2,0,45);
    await edge(2,1,45);
    assert.notDeepEqual(await input(),previousInput);
    assert.deepEqual(await input(),{page:2,button:2,code:10,context:101});
    assert.equal(await reading(4),'On'); // predicted while the actual lamp is still reported off
    await edge(2,2,5000);
    assert.equal(await reading(4),'On');
    await clicks(1,2);
    await edge(1,0,50);
    await edge(1,2,1100);
    await edge(1,1,50);
    await edge(1,2,400);
    assert.deepEqual(await input(),{page:2,button:1,code:9,context:101});
    assert.equal(await reading(5),'Off');
    await report(firstStatus,'On');
    await clicks(3,1);
    assert.deepEqual(await input(),{page:2,button:3,code:19,context:101});
    assert.equal(await reading(5),'Off');
    await edge(2,2,5000);
    assert.equal(await reading(5),'Off');
    await report(firstStatus,'On'); // an authoritative repeat can correct the projected value
    assert.equal(await reading(4),'On');
    await clicks(8,1);
    await clicks(7,1);
    await clicks(5,1);
    assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Lamp 7');
    await clicks(4,1);
    assert.equal((await call('Z',Buffer.of(6))).subarray(2).toString(),'Dim');
    for(const [object,symbol] of [[7,'−'],[8,'+']]){
      assert.equal(await reading(object),symbol);
      assert.equal((await call('N',Buffer.of(object)))[4],42);
    }
    const levelId=editable.values.find(value=>value.source==='d6|dim'&&value.lampReading==='dim').id;
    const statusId=editable.values.find(value=>value.source==='d6|onoff'&&value.valueMedia?.text).id;
    await report(statusId,'On');
    await report(levelId,'40%');
    await clicks(2,1);
    assert.deepEqual(await input(), {page:2,button:2,code:12,context:107});
    assert.equal(await reading(10),'45%');
    await clicks(2,1);
    assert.equal(await reading(10),'50%');
    await edge(1,2,5000);
    assert.equal(await reading(10),'50%');
    await report(levelId,'47%');
    assert.equal(await reading(10),'50%');
    await edge(2,2,5100);
    assert.equal(await reading(10),'47%');
    const hueId=editable.values.find(value=>value.lampReading==='hue').id;
    await report(hueId,'7°');
    await clicks(5,1);
    assert.equal(await reading(6),'Color');
    await clicks(1,1);
    assert.deepEqual(await input(),{page:2,button:1,code:13,context:107});
    assert.equal(await reading(10),'352°');
    const tintId=editable.values.find(value=>value.lampReading==='tint').id;
    await report(tintId,'6400 K');
    await clicks(6,1);
    await clicks(2,1);
    assert.equal(await reading(10),'6500 K');
    const saturationId=editable.values.find(value=>value.lampReading==='saturation').id;
    await report(saturationId,'25%');
    await clicks(7,1);
    await clicks(1,1);
    assert.equal(await reading(10),'15%');
    await edge(1,2,5000);
    assert.equal(await reading(10),'15%');
    await clicks(8,1);
    await report(saturationId,'20%'); // the last report is visible after the pending change expires
    await edge(1,2,5100);
    await clicks(5,1);
    assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Lamp 7');
    await clicks(7,1);
    assert.equal(await reading(10),'20%');
    const pairedHardware={info:{firmware:'0.3.169',connectors}};
    const [paired,pairedDesktop]=await Promise.all([
      homey.compileDesign(devicePages,'panel',pairedHardware),
      desktop.compileDesign(devicePages,'panel',pairedHardware),
    ]);
    assert.deepEqual(pairedDesktop.wire,paired.wire);
    const pairedToken=Buffer.from('bcde5694','hex');
    assert.equal((await call('S',Buffer.concat([pairedToken,paired.wire])))[0],0);
    assert.equal((await call('C',pairedToken))[4],0);
    await edge(1,2,1);
    await call('P',Buffer.of(1));
    await clicks(3,1);
    await clicks(7,1);
    await clicks(5,1);
    await clicks(5,1);
    assert.equal(await reading(6),'Color');
    await clicks(6,1);
    assert.equal(await reading(6),'Saturation');
    assert.deepEqual(await call('U',Buffer.of(6)),face('humidity','FFD17B'));
    assert.deepEqual(await call('U',Buffer.of(5)),face('color-saturation','91BAFF'));
    await clicks(2,1);
    assert.deepEqual(await input(),{page:2,button:2,code:18,context:107});
    await clicks(7,1);
    assert.equal(await reading(6),'White tone');
    await clicks(1,1);
    assert.deepEqual(await input(),{page:2,button:1,code:15,context:107});
    const homeState=fixture();
    const homePanel=homeState.panels[0];
    homePanel.startPageId='second';
    homePanel.homeReturnSeconds=5;
    const homeHardware={info:{firmware:'0.3.175',connectors}};
    const homeDesign=await homey.compileDesign(homeState,'panel',homeHardware);
    assert.deepEqual((await desktop.compileDesign(homeState,'panel',homeHardware)).wire,homeDesign.wire);
    const homeToken=Buffer.from('bcde5695','hex');
    assert.equal((await call('S',Buffer.concat([homeToken,homeDesign.wire])))[0],0);
    assert.equal((await call('C',homeToken))[4],0);
    await verify(2,'Home');
    const firstAlternate=homeDesign.wire[homeDesign.wire.indexOf(Buffer.of(12,0,1))+2];
    assert.equal(firstAlternate,1);
    assert.deepEqual(await call('O',Buffer.of(firstAlternate)),Buffer.of(0,2,1));
    await verify(2,'Home');
    await call('P',Buffer.of(1));
    assert.deepEqual(await call('O'),Buffer.of(0,2,1));
    await verify(2,'Home');
    const mediaState=fixture();
    const mediaPanel=mediaState.panels[0];
    mediaState.pageTemplates=[{id:'media',name:'Multimedia',kind:'media'}];
    mediaPanel.pages[1]={id:'media-page',name:'Multimedia',screen:null,modules:[],enabled:true,templateId:'media',returnPage:'first',
      devices:[
        {id:'node',name:'Bluesound NODE',icon:'speaker',status:'node|speaker_playing',level:'node|volume_set',
          playingStatus:true,playback:true,title:'node|speaker_track',artist:'node|speaker_artist',favorites:[{id:'7',name:'Jazz24'},{id:'3',name:'Sublime'}],actions:[
            'toggle|node|speaker_playing',null,'on|node|speaker_prev','on|node|speaker_next',null,
            'adjust|node|volume_set|-5','adjust|node|volume_set|5']},
        {id:'tv',name:'Television',icon:'tv',status:'tv|onoff',playingStatus:false,playback:false,
          actions:['toggle|tv|onoff',null,null,null,null,null,null]},
      ]};
    const oldMediaHardware={info:{firmware:'0.3.179',connectors}};
    const pixels=Buffer.alloc(80*80*2);
    pixels.writeUInt16BE(0xf800);
    pixels.writeUInt16BE(0x001f,pixels.length-2);
    const artwork={edge:80,images:[pixels.toString('base64')],devices:{node:{7:0}}};
    const compileMedia=(client,hardware,covers)=>client.compileDesign(mediaState,'panel',hardware,undefined,undefined,undefined,covers);
    assert.deepEqual((await compileMedia(homey,oldMediaHardware,artwork)).wire,(await compileMedia(homey,oldMediaHardware)).wire);
    const mediaHardware={info:{firmware:'0.3.186',connectors}};
    const mediaDesign=await compileMedia(homey,mediaHardware,artwork);
    assert.deepEqual((await compileMedia(desktop,mediaHardware,artwork)).wire,mediaDesign.wire);
    const mediaToken=Buffer.from('bcde5696','hex');
    assert.equal((await call('S',Buffer.concat([mediaToken,mediaDesign.wire])))[0],0);
    assert.equal((await call('C',mediaToken))[4],0);
    await edge(1,2,1);
    await call('P',Buffer.of(2));
    const volumeId=mediaDesign.values.find(value=>value.source==='node|volume_set').id;
    const playbackStatus=mediaDesign.values.find(value=>value.source==='node|speaker_playing'&&value.valueMedia?.text);
    assert(playbackStatus);
    const defaultCard=await call('N',Buffer.of(2));
    await report(playbackStatus.id,'Playing');
    const playingCard=await call('N',Buffer.of(2));
    assert.equal(playingCard[0],3);
    assert.notEqual(playingCard[1],defaultCard[1]);
    assert.deepEqual((await call('N',Buffer.of(4))).subarray(0,5),Buffer.of(2,icons.indexOf('play'),22,22,22));
    assert.equal((await call('N',Buffer.of(5)))[0],0);
    await report(playbackStatus.id,'Paused');
    assert.deepEqual(await call('N',Buffer.of(2)),defaultCard);
    assert.deepEqual((await call('N',Buffer.of(4))).subarray(0,5),Buffer.of(2,icons.indexOf('pause'),22,22,22));
    assert.equal((await call('N',Buffer.of(5)))[0],0);
    await report(volumeId,'40%');
    await clicks(3,1);
    assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),'Bluesound NODE');
    assert.deepEqual(await call('b'),Buffer.of(0,0,0));
    for(const [state,symbol] of [['Playing','play'],['Paused','pause']]){
      await report(playbackStatus.id,state);
      const statusIcon=await call('N',Buffer.of(1));
      assert.deepEqual(statusIcon.subarray(0,5),Buffer.of(2,icons.indexOf(symbol),22,22,22));
      assert.equal((await call('N',Buffer.of(10)))[0],0);
    }
    assert.deepEqual(await input(),{page:2,button:3,code:29,context:101});
    const playbackButton=async()=> (await call('U',Buffer.of(3)))[1];
    assert.equal(await playbackButton(),icons.indexOf('play'));
    await clicks(3,1);
    assert.deepEqual(await input(),{page:2,button:3,code:2,context:101});
    assert.equal(await playbackButton(),icons.indexOf('pause'));
    await report(playbackStatus.id,'Paused');
    assert.equal(await playbackButton(),icons.indexOf('play'));
    await clicks(3,1);
    await report(playbackStatus.id,'Playing');
    assert.equal(await playbackButton(),icons.indexOf('pause'));
    await clicks(3,1);
    assert.equal(await playbackButton(),icons.indexOf('play'));
    await edge(3,2,16000);
    assert.equal(await playbackButton(),icons.indexOf('pause'));
    await input();
    await report(playbackStatus.id,'Paused');
    const trackId=mediaDesign.values.find(value=>value.source==='node|speaker_track').id;
    const artistId=mediaDesign.values.find(value=>value.source==='node|speaker_artist').id;
    const programme='The late show with an unusually long programme description and a guest';
    await report(trackId,programme);
    await report(artistId,'Broadcasting now on Jazz24');
    assert.equal((await call('a')).length,0);
    await report(playbackStatus.id,'Playing');
    assert.deepEqual(await call('a'),pixels);
    assert.equal(await reading(2),'Broadcasting now on Jazz24');
    assert.match(await reading(3),/^The late show.+…$/);
    assert.deepEqual(await call('y',Buffer.of(2)),Buffer.of(24,126,36,2));
    assert.deepEqual(await call('y',Buffer.of(3)),Buffer.of(28,164,22,2));
    await report(artistId,'Broadcasting now on Jazz240');
    assert.equal((await call('a')).length,0);
    await report(trackId,'Jazz24');
    assert.deepEqual(await call('a'),pixels);
    await report(trackId,'Sublime');
    assert.equal((await call('a')).length,0);
    await report(playbackStatus.id,'Paused');
    await edge(2,0,65);
    await edge(2,1,65);
    assert.deepEqual(await input(),{page:2,button:2,code:28,context:101});
    assert.equal(await reading(4),'40%');
    assert.equal(await reading(5),'40%');
    assert.equal((await call('N',Buffer.of(5)))[4],9);
    await report(volumeId,'45%');
    assert.equal(await reading(4),'45%');
    await clicks(5,1);
    assert.deepEqual(await input(),{page:2,button:5,code:2,context:101});
    await clicks(4,1);
    assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Jazz24');
    assert.deepEqual(await call('a'),pixels);
    assert.deepEqual(await call('b'),Buffer.of(0,0,0));
    assert.equal((await call('Z',Buffer.of(5))).subarray(2).toString(),'1/2');
    assert.deepEqual(await call('y',Buffer.of(2)),Buffer.of(22,133,52,2));
    await clicks(1,1);
    assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Sublime');
    assert.equal((await call('a')).length,0);
    assert.equal((await call('Z',Buffer.of(5))).subarray(2).toString(),'2/2');
    assert.deepEqual(await call('y',Buffer.of(2)),Buffer.of(22,77,86,2));
    await clicks(3,1);
    const favoriteInput={page:2,button:3,code:65,context:101};
    assert.deepEqual(await input(),favoriteInput);
    const pages=require('../../homey-app/settings/device-pages');
    assert.equal(pages.action(mediaPanel,101,3,2,65),'media-favorite|node|speaker_playing|3');
    assert.equal(pages.action(mediaPanel,101,4,2,65),null);
    await clicks(2,1);
    assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Jazz24');
    await clicks(8,1);
    assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),'Bluesound NODE');
    await clicks(8,1);
    await clicks(4,1);
    assert.equal((await call('Z',Buffer.of(0))).subarray(2).toString(),'Television');
    const powerStatus=mediaDesign.values.find(value=>value.source==='tv|onoff'&&value.valueMedia?.text);
    await report(powerStatus.id,'Off');
    assert.equal((await call('N',Buffer.of(1)))[0],0);
    assert.equal((await call('Z',Buffer.of(10))).subarray(2).toString(),'Off');
    await clicks(3,1);
    assert.deepEqual(await input(),{page:2,button:3,code:2,context:102});
    await clicks(2,1);
    assert.deepEqual(await input(),{page:2,button:3,code:2,context:102});
    const {MEDIA_VOLUME_HOLD_BUILD,MEDIA_VOLUME_REPEAT}=pages;
    const mediaDevices=mediaPanel.pages[1].devices;
    mediaDevices[0]=pages.withMediaVolumeStep(mediaDevices[0],1);
    for(const build of [MEDIA_VOLUME_HOLD_BUILD-1,MEDIA_VOLUME_HOLD_BUILD,348,349]){
      const hasLocalStep=build>=349;
      const holdHardware={info:{firmware:'0.3.'+build,connectors}};
      const holdDesign=await compileMedia(homey,holdHardware,artwork);
      assert.deepEqual((await compileMedia(desktop,holdHardware,artwork)).wire,holdDesign.wire);
      const holdToken=Buffer.from([build&255,build>>>8,0xa1,0xb2]);
      assert.equal((await call('S',Buffer.concat([holdToken,holdDesign.wire])))[0],0);
      assert.equal((await call('C',holdToken))[4],0);
      await edge(1,2,1);
      await call('P',Buffer.of(2));
      await clicks(3,1);
      assert.deepEqual(await call('j'),Buffer.of(2,3,29,0,0));
      await report(holdDesign.values.find(value=>value.source==='node|volume_set').id,'40%');
      await edge(2,0,65);
      assert.deepEqual(await call('j'),Buffer.of(2,2,28,0,0));
      await edge(2,2,999);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      await edge(2,2,1);
      const enabled=build>=MEDIA_VOLUME_HOLD_BUILD;
      assert.deepEqual(await call('j'),enabled?Buffer.of(2,2,MEDIA_VOLUME_REPEAT,0,0):Buffer.alloc(5));
      await edge(2,2,499);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      await edge(2,2,1);
      assert.deepEqual(await call('j'),enabled?Buffer.of(2,2,MEDIA_VOLUME_REPEAT,0,0):Buffer.alloc(5));
      await edge(2,1,65);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      assert.equal(await reading(4),hasLocalStep?'43%':'40%');
      await edge(2,2,500);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      if(!enabled)continue;
      await edge(1,0,65);
      await edge(1,2,1000);
      assert.deepEqual(await call('j'),Buffer.of(2,1,MEDIA_VOLUME_REPEAT,0,0));
      await edge(1,1,65);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      assert.equal(await reading(4),hasLocalStep?'41%':'40%');
      await clicks(1,1);
      assert.deepEqual(await call('j'),Buffer.of(2,1,28,0,0));
      assert.equal(await reading(4),'40%');
      await clicks(4,1);
      await edge(2,0,65);
      await edge(2,2,1500);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
      await edge(2,1,65);
      assert.equal((await call('Z',Buffer.of(2))).subarray(2).toString(),'Sublime');
      await clicks(8,1);
      await clicks(8,1);
      await clicks(4,1);
      assert.deepEqual(await call('j'),Buffer.of(2,4,29,1,0));
      await edge(2,0,65);
      await edge(2,2,1500);
      await edge(2,1,65);
      assert.deepEqual(await call('j'),Buffer.alloc(5));
    }
    const appearance={background:'#123456',text:'#ADDED0',card:'#345678',cardOn:'#654321',
      on:'#12AB34',off:'#AB1234',icon:'sun',iconOn:'heart',iconOff:'moon'};
    async function activateAppearance(state,hardware,token,artwork){
      const styled=structuredClone(state);
      styled.pageTemplates[0].appearance=appearance;
      const args=[styled,'panel',hardware,undefined,undefined,undefined,artwork];
      const compiled=await homey.compileDesign(...args);
      assert.deepEqual((await desktop.compileDesign(...args)).wire,compiled.wire);
      assert.equal((await call('S',Buffer.concat([token,compiled.wire])))[0],0);
      assert.equal((await call('C',token))[4],0);
      await edge(1,2,1);
      await call('P',Buffer.of(2));
      assert.deepEqual(await call('b'),Buffer.from('123456','hex'));
      return compiled;
    }
    const styledLamp=await activateAppearance(devicePages,pairedHardware,Buffer.from('bcde5697','hex'));
    const lampStatus=styledLamp.values.find(value=>value.source===devicePages.panels[0].pages[1].devices[0].status&&value.valueMedia?.text);
    assert(lampStatus);
    await report(lampStatus.id,'On');
    assert.deepEqual(await lampIcon(3),face('heart','12AB34'));
    await report(lampStatus.id,'Off');
    assert.deepEqual(await lampIcon(3),face('moon','AB1234'));
    await clicks(3,1);
    assert.deepEqual(await call('b'),Buffer.from('123456','hex'));
    const styledMedia=await activateAppearance(mediaState,mediaHardware,Buffer.from('bcde5698','hex'),artwork);
    const styledPlayback=styledMedia.values.find(value=>value.source==='node|speaker_playing'&&value.valueMedia?.text);
    await report(styledPlayback.id,'Playing');
    assert.deepEqual((await call('N',Buffer.of(4))).subarray(0,2),Buffer.of(2,icons.indexOf('heart')));
    await report(styledPlayback.id,'Paused');
    assert.deepEqual((await call('N',Buffer.of(4))).subarray(0,2),Buffer.of(2,icons.indexOf('moon')));
    await clicks(3,1);
    assert.deepEqual(await call('b'),Buffer.from('123456','hex'));
    await checkFavoriteCategories({call,clicks,edge,connectors});
    const large=structuredClone(devicePages);
    const [sourcePage,listPage]=large.panels[0].pages;
    const firstLamp=listPage.devices[0];
    listPage.devices=Array.from({length:260},(_,i)=>{
      const id='room-'+i,status=id+'|onoff';
      return {...firstLamp,id,name:'Room '+(i+1),status,level:id+'|dim',color:id+'|lamp_color',
        actions:['toggle|'+status,null,null,null,null],power:'toggle|'+status};
    });
    sourcePage.deviceLinks=[null,null,null,{page:listPage.id,device:listPage.devices.at(-1).id},null,null,null,null];
    const wideHardware={info:{...pairedHardware.info,firmware:'0.3.196'}};
    const compiled=await homey.compileDesign(large,'panel',wideHardware);
    assert.deepEqual((await desktop.compileDesign(large,'panel',wideHardware)).wire,compiled.wire);
    assert(compiled.values.length>255);
    const wideToken=Buffer.from('bcde5699','hex');
    assert.equal((await call('S',Buffer.concat([wideToken,compiled.wire])))[0],0);
    assert.equal((await call('C',wideToken))[4],0);
    await edge(1,2,1);
    await call('P',Buffer.of(1));
    await clicks(4,1);
    const last=listPage.devices.at(-1);
    const status=compiled.values.find(value=>value.source===last.status&&value.valueMedia?.text);
    assert.deepEqual(await call('V',Buffer.concat([encodeValueId(status.id),Buffer.of(2),Buffer.from('On')])),
      Buffer.concat([encodeValueId(status.id),Buffer.of(0)]));
    await clicks(3,1);
    const event=await call('j');
    assert.deepEqual(event,Buffer.of(2,3,19,3,1));
    const wideInput=decodeInput(Buffer.concat([event.subarray(0,3),Buffer.alloc(8),event.subarray(3)]));
    assert.equal(pages.action(large.panels[0],wideInput.context,wideInput.button,wideInput.page,wideInput.code),last.power);
    await clicks(8,1);
    await verify(1,'Other');
    console.log('Both compilers and the firmware passed light and media controls, appearance and 16-bit device routes.');
  } finally {
    firmware?.kill();
    rmSync(temp,{recursive:true,force:true});
  }
}

check().catch(error=>{console.error(error);process.exitCode=1;});
