'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:flush}=require('node:timers/promises');
const Bindings=require('../lib/StudioBindings');
const Applied=require('../lib/StudioAppliedDesigns');
const artwork=require('../lib/MediaArtwork');
const selected=require('../lib/native/panel-references');

/** Simulate a saved placement predating page-aware image polling. */
function fixture(){
  const target={source:'player|speaker_playing',preference:'auto',pause:true};
  const page={id:'music',modules:[],enabled:true,mediaImages:[target,{...target,button:1}]};
  const pages=[{...page,id:'disabled',enabled:false},{id:'empty',modules:[],enabled:true},page];
  const state={panels:[{id:'p',pages}],screens:[],modules:[]};
  const values=[{id:1,source:target.source,mediaArt:{...target,slot:1}},
    {id:2,source:target.source,mediaArt:{...target,slot:2,preference:'station'}},
    {id:3,source:target.source,mediaArt:{...target,slot:3},peerId:'remote'}];
  const design={state,active:true,pageCount:2,native:{values,switches:[],token:'01020304'}};
  const settings={get:key=>key==='studioApplied'?{p:design}:undefined};
  const panel={getData:()=>({id:'p'}),page:2,pageConfirmed:true,nativeDesignReady:true,
    homey:{settings,app:{studio:{uploading:new Set()}}}};
  const bindings=new Bindings(panel);
  bindings.compiled={pageCount:2};
  bindings.boundGeneration=bindings.generation;
  return {panel,bindings,design,settings};
}

test('poll only matching local artwork on the confirmed visible page, cancel on sleep and reuse subscriptions',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {panel,bindings,design,settings}=fixture();
  const starts=[],stops=[];
  t.mock.method(artwork,'observe',native=>{
    starts.push([native.token,...native.values.map(row=>row.id)]);
    return {destroy(){stops.push(native.token);}};
  });
  const sync=()=>{bindings.syncArtwork();t.mock.timers.tick(500);};
  sync();
  panel.page=3;
  bindings.syncArtwork();
  panel.page=2;
  sync();
  panel.page=3;
  panel.pageConfirmed=false;
  sync();
  assert.deepEqual(starts,[]);
  panel.pageConfirmed=true;
  sync();sync();
  assert.deepEqual(starts,[['01020304',1]]);
  panel.sleepState={asleep:true};
  sync();
  assert.equal(stops.length,1);
  panel.sleepState.asleep=false;
  sync();
  panel.getAvailable=()=>false;
  sync();
  assert.equal(stops.length,2);
  panel.getAvailable=()=>true;
  const before=Applied.runtime(settings).p;
  design.native={...design.native,token:'02020304',values:design.native.values.slice(0,1)};
  assert.equal(bindings.canReuse(before,design),true);
  Applied.invalidate(settings);
  sync();
  assert.deepEqual(starts.at(-1),['02020304',1]);
  panel.page=2;
  sync();
  assert.equal(stops.length,3);
  assert.equal(bindings.artwork,null);
});

test('visible checks share a player address only for a bounded interval and stop on exit',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']});
  let resolves=0;
  const entry={id:1,source:'p',mediaArt:{slot:1}};
  const observer=artwork.observe({token:'01020304',values:[entry]},async()=>{
    resolves++;
    return {type:'musc',host:'invalid'};
  },async()=>{});
  await flush();
  for(let i=0;i<8;i++){t.mock.timers.tick(4000);await flush();}
  assert.equal(resolves,2);
  assert.equal(observer.checks,9);
  observer.destroy();
  t.mock.timers.tick(60000);
  await flush();
  assert.equal(observer.checks,9);
});

test('leaving during player resolution cancels pending work before a status request',async()=>{
  let finish;
  const pending=new Promise(resolve=>{finish=resolve;});
  let writes=0;
  const observer=artwork.observe({token:'01020304',values:[{id:1,source:'p',mediaArt:{slot:1}}]},
    ()=>pending,async()=>{writes++;});
  await flush();
  observer.destroy();
  finish({host:'invalid'});
  await flush();
  assert.equal(observer.checks,0);
  assert.equal(writes,0);
});

test('compiler input shares selected data until the worker copy and drops unrelated panels',()=>{
  const {design:{state}}=fixture();
  state.panels.push({id:'other',pages:[]});
  state.screens.push({id:'unused'});
  const view=selected(state,'p');
  assert.equal(view.panels.length,1);
  assert.equal(view.panels[0],state.panels[0]);
  assert.deepEqual(view.screens,[]);
  assert.equal(state.panels.length,2);
});

test('camera follows the confirmed visible page only and cancels on sleep',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {panel,bindings,design}=fixture();
 const camera=require('../lib/StudioCamera');
 const entry=design.native.values[0];
 entry.source='gate|camera.snapshot';
 entry.mediaArt.preference='camera';
 entry.mediaArt.pause=false;
 Object.assign(design.state.panels[0].pages[2].mediaImages[0],{source:entry.source,preference:'camera',pause:false});
 let count=0;
 t.mock.method(camera,'observe',(_app,native)=>{
  assert.deepEqual(native.values,[entry]);
  count++;
  return {destroy(){count--;}};
 });
 bindings.syncArtwork();t.mock.timers.tick(500);assert.equal(count,0);
 panel.page=3;
 bindings.syncArtwork();t.mock.timers.tick(500);assert.equal(count,1);
 panel.sleepState={asleep:true};
 bindings.syncArtwork();assert.equal(count,0);
});
