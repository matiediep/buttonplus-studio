'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
for(const root of ['..','../../standalone-studio/vendor/studio']){
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const mqtt=require(root+'/settings/mqtt-model');
 const display=require(root+'/settings/display-model');
 const pages=require(root+'/settings/device-pages');
 const source=mqtt.encode({broker:'demo',topic:'demo/weer',type:'text',format:'plain',path:''});
 const image={type:'artwork',source,preference:'mqtt',fit:'fit',pause:false,fallback:'hide',x:10,y:12,width:40,height:40,radius:3};
 const main={...image,x:10/3.2,y:5,width:12.5,boxHeight:40};
 const page={id:'a',name:'A',enabled:true,screen:'s',modules:['m',null]};
 const state={version:1,screens:[{id:'s',name:'S',elements:[main]}],
  modules:[{id:'m',name:'M',left:'',right:'',actions:['none','none'],buttonLayouts:[null,{type:5,size:'auto',objects:[image]}]}],
  panels:[{id:'p',name:'P',count:2,pages:[page,{...page,id:'b',name:'B',modules:[null,'m']}]}]};
 const hardware={info:{firmware:'0.3.355',connectors:[{id:0,type:2},{id:1,type:1},{id:2,type:1}]}};
 test(root+' binds reusable artwork to the correct physical destinations',async()=>{
  const before=structuredClone(state);
  assert.deepEqual(state.panels[0].pages.map(p=>pages.artworkTargets(state,p,display).map(t=>[t.button,t.x,t.y,t.width,t.height])),
   [[[0,10,12,40,40],[2,10,12,40,40]],[[0,10,12,40,40],[4,10,12,40,40]]]);
  const result=await compileDesign(state,'p',hardware);
  assert.deepEqual(result.values.find(v=>v.mediaArt).mediaArt.boxes,Array(4).fill([40,40,'fit']));
  assert.deepEqual(state,before);
 });
 test(root+' protects existing media placements and rejects invalid library images',async()=>{
  const old={...image,source:'player|speaker_playing',preference:'cover',button:0};
  delete old.type;
  assert.deepEqual(pages.artworkTargets(state,{mediaImages:[old]},display),[old]);
  for(const target of ['screens','modules']){
   const copy=structuredClone(state);
   const item=target==='screens'?copy.screens[0].elements[0]:copy.modules[0].buttonLayouts[1].objects[0];
   item.source='broken';
   await assert.rejects(compileDesign(copy,'p',hardware),/Controleer de bron/);
  }
  await assert.rejects(compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.354'}}),/0.3.355/);
 });
}

test('Homey keeps only the visible player bindings in the confirmed runtime design',()=>{
 const project=require('../lib/StudioRuntimeDesign');
 const binding={source:'player|speaker_playing',preference:'cover',pause:true};
 const image={...binding,type:'artwork',x:0,y:0,width:25,boxHeight:80,fit:'fit',radius:0,fallback:'hide'};
 const state={version:1,screens:[{id:'one',elements:[image]},{id:'two',elements:[]}],modules:[],
  panels:[{id:'p',count:0,pages:['one','two'].map(screen=>({id:screen,enabled:true,screen,modules:[]}))}]};
 const result=project({state,active:true,pageCount:2},'p');
 assert.deepEqual(result.initialPages[1].artwork,[binding]);
 assert.equal(result.initialPages[2].artwork,undefined);
});
