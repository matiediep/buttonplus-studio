'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const HomeyConnection=require('../../standalone-studio/src/homey-connection.cjs');
const oldMessage='Aanraakknoppen in het hoofdscherm worden nog niet ondersteund. Gebruik de fysieke knoppen.';

/** Build a library with a media screen, a hidden global and an unused MQTT button. */
function library(){
 return {version:1,screens:[{id:'s',name:'Sonos',elements:[{type:'text',x:0,y:0},{type:'artwork'}]}],
  globalElements:[{type:'artwork',preference:'mqtt',allScreens:true,hiddenOnScreens:['s']}],
  modules:[{id:'b',buttonLayouts:[{type:5,objects:[{type:'artwork',preference:'mqtt'}]}]}],
  panels:[{id:'p',name:'Kantoor',pages:[{enabled:true,screen:'s',modules:[]},{enabled:false,modules:['b']}]}]};
}

/** Exercise the editor entry points without opening an external update page. */
function editor(root,version){
 const ui=fs.readFileSync(require.resolve(root+'/settings/design-support-ui'),'utf8');
 const language=require(root+'/settings/studio-language');
 const elements=[];
 const context={window:{desktopStudio:{appUpdate:async()=>version}},workspaceEnvironment:()=> 'desktop',
  document:{body:{append(){}},createElement(tag){
   const el={tag,setAttribute(){},append(){},showModal(){this.open=true;},remove(){}};
   elements.push(el);return el;
  }},studioT:(key,args)=>language.text(key,'en',args),studioError:m=>language.message(m,'en'),
  DesignSupport:require(root+'/settings/design-support'),DisplayModel:require(root+'/settings/display-model'),
  DevicePages:require(root+'/settings/device-pages'),state:library(),sharedPanelEditor:null,publishingPanelId:null,panelPresence:()=>({firmware:'0.3.349'})};
 const advice=vm.runInNewContext(ui+'\nDesignAdvice',context);
 advice.adopt({homeyConnected:true});
 return {advice,context,elements};
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const model=require(root+'/settings/design-support');
 const display=require(root+'/settings/display-model');
 test(root+' validates feature metadata and isolates the owning controller',()=>{
  const header=model.describe('homey','0.1.741');
  assert.equal(model.read(header,'homey'),header);
  for(const payload of [null,{...header,platform:'desktop'},{...header,schema:2},{...header,features:['<script>']},
   {...header,installed:'1x2x3'},{...header,features:Array(129).fill('a')}]){
   assert.equal(model.read(payload,'homey'),null);
  }
 });
 test(root+' advertises the 64-page contract and checks disabled pages too',()=>{
  const state=library(),panel=state.panels[0];
  panel.pages=Array.from({length:16},()=>({enabled:false}));
  assert.ok(model.describe('desktop','0.3.501').features.includes('pages64'));
  const used=model.used(state,panel,display);
  assert.equal(model.firmwareIssue(used,'0.3.383').minimum,384);
  assert.equal(model.firmwareIssue(used,'0.3.384'),undefined);
 });
 test(root+' checks the full library for saves, active visible objects for placement',()=>{
  const state=library(),panel=state.panels[0];
  const check=()=>model.used(state,panel,display);
  assert.deepEqual(model.used(state).map(x=>x.id),['artwork','mqttArtwork']);
  assert.deepEqual(check(),[{id:'artwork',name:'Sonos',index:2}]);
  assert.equal(model.firmwareIssue(check(),'0.3.351'),undefined);
  assert.equal(model.firmwareIssue(check(),'0.3.350').minimum,351);
  panel.pages[1].enabled=true;
  assert.equal(model.firmwareIssue(check(),'0.3.351').minimum,355);
  assert.equal(model.firmwareIssue(check(),'0.3.355'),undefined);
  assert.equal(model.firmwareIssue(check(),null),undefined);
  state.modules[0].measurements=[{labelFit:{mode:'wrap'}}];
  assert.deepEqual(check().map(x=>x.id),['artwork','textFit']);
 });
 test(root+' old Homey without version reports the actual screen and leaves the draft intact',async()=>{
  const {advice,context,elements}=editor(root);
  await Promise.resolve();
  const before=structuredClone(context.state);
  const error=advice.failure(new Error(oldMessage),context.state);
  assert.match(error.message,/Homey.*Sonos · object 2.*0\.1\.740.*still in the editor/);
  assert.match(elements.find(x=>x.tag==='a').href,/homey\.app.*\/test\/$/);
  assert.deepEqual(context.state,before);
 });
 test(root+' preserves unrelated errors, avoids speculative updates and accepts 0.1.740',async()=>{
  const {advice,context,elements}=editor(root,'0.1.740');
  await new Promise(resolve=>setImmediate(resolve));
  advice.adding('artwork');
  assert.equal(elements.length,0);
  assert.equal(advice.failure(new Error('offline'),context.state).message,'offline');
  context.state.screens[0].elements[0].type='other';
  assert.equal(model.legacyObject(context.state).type,'other');
  assert.match(advice.failure(new Error(oldMessage),context.state).message,/Unknown element in Sonos, object 1/);
  assert.equal(elements.length,0);
  assert.throws(()=>require(root+'/lib/StudioDesignModel').validateState({...context.state,modules:[],panels:[]}),/Sonos, object 1 \(other\)/);
 });
 test(root+' shared Home Assistant, panel and future backup each get their own advice',()=>{
  const {advice,context,elements}=editor(root);
  context.sharedPanelEditor={snapshot:{owner:{kind:'home-assistant'},designSupport:{
   ...model.describe('home-assistant','0.1.281'),features:[]}}};
  advice.saving(context.state);
  assert.match(elements.find(x=>x.tag==='a').href,/my.home-assistant.io/);
  assert.throws(()=>advice.placement('p'),/0\.3\.351.*Kantoor/);
  assert.throws(()=>advice.preview({requiredFeatures:['future']}),/newer version.*Desktop/);
 });
}

test('Desktop retains a rejected Homey draft across retries until acceptance',async()=>{
 const state=library(),runtime={data:{homeySnapshot:{state:{}}},persist(){}};
 const adapter=new HomeyConnection(runtime);
 adapter.call=async()=>{throw new Error(oldMessage);};
 const save=()=>adapter.dispatch('POST','/studio/state',{state,expectedRevision:'1'});
 await assert.rejects(save(),/Aanraak/);
 assert.deepEqual(runtime.data.homeyDraft.state,state);
 assert.deepEqual(runtime.data.homeySnapshot.state,{});
 adapter.call=async()=>({syncRevision:'2'});
 await save();
 assert.deepEqual(runtime.data.homeySnapshot.state,state);
 assert.equal(runtime.data.homeyDraft,undefined);
});
