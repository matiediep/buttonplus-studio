'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {setImmediate:tick}=require('node:timers/promises');

const roots=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)roots.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

// Drive the actual change and click listeners with controllable controller responses.
function fixture(root){
 const events={},handlers={},requests=[];
 const dialog={
  addEventListener:(name,fn)=>{handlers[name]=fn;},
  querySelectorAll:selector=>selector==='.device-picker-columns span'?[{},{}]:[],
  showModal(){this.open=true;},close(){this.open=false;handlers.close();}
 };
 const search={value:'',focus(){}},list={replaceChildren(){this.innerHTML='';}},count={},refresh={hasAttribute:key=>key==='data-refresh-action-choices'};
 const nodes={'#device-picker':dialog,'#device-search':search,'#device-picker-list':list,'#device-picker-count':count,
  '#device-zone':{value:'',options:[]},'[data-refresh-action-choices]':refresh};
 let time=0;
 const context={
  document:{addEventListener:(name,fn)=>{(events[name]??=[]).push(fn);}},$:key=>nodes[key],
  ButtonFaces:require(root+'/button-faces'),NumericActions:require(root+'/numeric-actions'),DisplayModel:require(root+'/display-model'),
  SystemValues:{id:'panel'},studioSourceLocked:()=>false,studioActionLocked:()=>false,
  studioT:String,esc:String,studioSourceBadge:()=>'',studioSourceController:()=>'',actionOption:String,
  studioVisible:()=>true,toast(){},redrawEditorAt(){},state:{},Date:{now:()=>time},
  editor:{kind:'modules',item:{actions:['none','none']}},catalog:{selectiveLive:true,devices:[],zones:[]},
  api:(method,path,body)=>new Promise((resolve,reject)=>requests.push({resolve,reject,method,path,body}))
 };
 const source=name=>readFileSync(require.resolve(root+'/'+name),'utf8');
 const sync=source('controller-sync-ui');
 runInNewContext([sync.slice(sync.indexOf('let catalogueLoad;'),sync.indexOf('function previewSources')),
  source('button-actions-ui'),source('device-picker')].join('\n'),context);
 const opener={dataset:{devicePicker:'action'},isConnected:true,focus(){}};
 const open=()=>events.click.at(-1)({target:{closest:()=>opener}});
 const change=value=>events.change[0]({target:{dataset:{buttonActionMode:'0'},value}});
 const renew=()=>handlers.click({target:{closest:()=>refresh}});
 const respond=async(...names)=>{
  requests.at(-1).resolve({devices:names.map(name=>({id:name,name,capabilities:[{id:'onoff',type:'boolean',title:'Power',setable:true,getable:true}]}))});
  await tick();
 };
 return {change,open,renew,respond,requests,dialog,search,list,count,context,expire(){time+=60000;}};
}

for(const root of roots){
 test(root+' requests writable targets separately and avoids a duplicate read on opening',async()=>{
  const f=fixture(root);
  f.context.catalog.deviceChoices=true;
  f.change('toggle');
  await f.open();
  assert.equal(f.requests.length,1);
  assert.equal(f.requests[0].path,'/studio/editor/devices');
  assert.equal(f.requests[0].body.kind,'switch');
  await f.respond('Keuken');
  assert.match(f.list.innerHTML,/Keuken/);
  assert.ok(!f.context.catalog.complete);
  f.dialog.close();
  f.change('adjust');
  assert.equal(f.requests[1].body.kind,'numeric');
  await f.respond();
 });

 test(root+' opens immediately, shares a pending read and filters locally until expiry',async()=>{
  const f=fixture(root);
  f.change('off');
  assert.equal(f.requests.length,1);
  await f.open();
  assert.ok(f.dialog.open);
  assert.match(f.count.textContent,/laden/);
  assert.equal(f.requests.length,1);
  f.search.value='keuken';
  await f.respond('Keuken','Hal');
  assert.match(f.list.innerHTML,/Keuken/);
  assert.doesNotMatch(f.list.innerHTML,/Hal/);
  f.dialog.close();
  f.search.value='';
  f.change('on');
  await f.open();
  assert.equal(f.requests.length,1);
  assert.match(f.list.innerHTML,/Hal/);
  f.dialog.close();
  f.expire();
  await f.open();
  assert.equal(f.requests.length,2);
  assert.equal(f.list.innerHTML,'');
  await f.respond('Tuin');
  assert.match(f.list.innerHTML,/Tuin/);
 });
 test(root+' retries safely, refreshes explicitly and ignores closed or replaced workspaces',async()=>{
  const f=fixture(root);
  f.change('toggle');
  await f.open();
  f.requests[0].reject(new Error('offline'));
  await tick();
  assert.match(f.count.textContent,/mislukt/);
  f.renew();
  await f.respond('Keuken');
  assert.match(f.list.innerHTML,/Keuken/);
  f.renew();
  f.dialog.close();
  await f.respond('Hal');
  assert.equal(f.list.innerHTML,'');
  f.context.state={};
  await f.open();
  assert.equal(f.requests.length,4);
  f.context.state={};
  await f.respond('Tuin');
  assert.equal(f.dialog.open,false);
  assert.equal(f.list.innerHTML,'');
 });
}
