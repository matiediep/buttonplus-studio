'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {McpDesigns} = require('../src/mcp-designs.cjs');
const {Runtime,seed} = require('../src/runtime.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'buttonplus-mcp-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const runtime = new Runtime(dir);
  runtime.data.state.panels=seed({demo:true}).panels;
  const previews = [];
  const service = new McpDesigns(runtime,id=>previews.push(id));
  const target = {panelId:'desktop-demo',pageId:'home'};
  return {dir,runtime,service,target,previews};
}

test('draft stays separate, persists, and adoption only changes its target page',async t=>{
  const {runtime,service,target,previews} = fixture(t);
  runtime.data.state.panels[0].pages[1].screen='welcome';
  const original=structuredClone(runtime.data.state);
  const screen=await service.call('get_screen',target);
  const {revision,draftId} = await service.call('edit_screen_draft',{
    ...target,revision:screen.revision,changes:[{op:'update',index:2,text:'Energy',fontSize:3}],
  });
  assert.deepEqual(previews,[draftId]);
  assert.deepEqual(runtime.data.state,original);
  assert.equal(new McpDesigns(runtime,()=>{}).preview(draftId).screen.elements[2].text,'Energy');
  await assert.rejects(service.call('edit_screen_draft',{
    ...target,revision:screen.revision,changes:[{op:'remove',index:0}],
  }),/changed/);
  const result=await service.adopt({id:draftId,revision});
  assert.equal(result.pageId,'home');
  const [home,relax] = runtime.data.state.panels[0].pages;
  assert.notEqual(home.screen,relax.screen);
  assert.equal(runtime.data.state.screens.find(s=>s.id===home.screen).elements[2].text,'Energy');
  assert.deepEqual(runtime.data.state.screens.find(s=>s.id===relax.screen),original.screens[0]);
  assert.deepEqual(runtime.data.applied,{});
  assert.equal(service.preview(draftId),null);
});

test('create a page, resolve sources and reject unsupported MCP routes',async t=>{
  const {runtime,service,target} = fixture(t);
  const {sources} = await service.call('find_sources',{query:'time'});
  assert.ok(sources.some(source=>source.id==='studio-system|time'));
  assert.ok((await service.call('find_icons',{query:'home'})).icons.some(icon=>icon.id==='home'));
  await assert.rejects(service.call('deploy',target),/Unknown/);
  await assert.rejects(service.call('create_page_draft',{panelId:target.panelId,pageName:'Energy',changes:[
    {op:'add',type:'value',x:0,y:0,source:'unknown|value'},
  ]}),/readable source/);
  const draft = await service.call('create_page_draft',{panelId:target.panelId,pageName:'Energy',changes:[
    {op:'add',type:'value',x:0,y:0,source:'studio-system|time',fontSize:4},
    {op:'navigation',side:'left',action:'previous'},
  ]});
  assert.equal(runtime.data.state.panels[0].pages.length,2);
  const screen = await service.call('get_screen',{panelId:target.panelId,pageId:draft.pageId});
  assert.equal(screen.elements[0].source,'studio-system|time');
  assert.deepEqual(screen.navigation,['previous','none']);
  await service.adopt({id:draft.draftId,revision:draft.revision});
  assert.equal(runtime.data.state.panels[0].pages.at(-1).name,'Energy');
});

test('Homey mode saves through the paired controller with its latest revision',async t=>{
  const {runtime,service,target}=fixture(t);
  const original=structuredClone(runtime.data.state);
  const remote=runtime.bootstrap();
  runtime.data.homeyConnection={url:'http://test-controller',token:'test'};
  const calls=[];
  runtime.homey.call=async (method,route,body)=>{
    calls.push({method,route,body});
    if (method==='GET') return {...structuredClone(remote),syncRevision:'current-homey-revision'};
    return {saved:true,syncRevision:'next-homey-revision',publication:[]};
  };
  const read=await service.call('get_screen',target);
  const draft=await service.call('edit_screen_draft',{
    ...target,revision:read.revision,changes:[{op:'update',index:2,text:'Energy'}],
  });
  assert.ok(calls.every(call=>call.method==='GET'));
  remote.state.panels[0].pages[0].name='Remote rename';
  await assert.rejects(service.adopt({id:draft.draftId,revision:draft.revision}),/changed in Studio/);
  const reread=await service.call('get_screen',target);
  const fresh=await service.call('edit_screen_draft',{
    ...target,revision:reread.revision,changes:[{op:'update',index:2,text:'Energy'}],
  });
  const result=await service.adopt({id:fresh.draftId,revision:fresh.revision});
  const writes=calls.filter(call=>call.method==='POST');
  assert.equal(writes.length,1);
  assert.equal(writes[0].route,'/studio/state');
  assert.equal(writes[0].body.expectedRevision,'current-homey-revision');
  assert.equal(result.data.syncRevision,'next-homey-revision');
  assert.deepEqual(runtime.data.state,original);
});

test('a saved Homey edit permits MCP drafting and is preserved until resolved',async t=>{
  const {runtime,service,target}=fixture(t);
  const remote=runtime.bootstrap();
  remote.syncRevision='revision';
  runtime.data.homeyConnection={url:'http://test-controller',token:'test'};
  runtime.data.homeySnapshot=structuredClone(remote);
  runtime.data.homeyDraft={expectedRevision:'revision',state:structuredClone(remote.state)};
  runtime.data.homeyDraft.state.screens[0].elements[2].text='Unsaved manual edit';
  let writes=0;
  runtime.homey.call=async method=>{
    if (method==='GET') return structuredClone(remote);
    writes++;
    return {syncRevision:'saved',publication:[]};
  };
  const screen=await service.call('get_screen',target);
  const draft=await service.call('edit_screen_draft',{
    ...target,revision:screen.revision,changes:[{op:'update',index:2,text:'Chat edit'}],
  });
  await assert.rejects(service.adopt({id:draft.draftId,revision:draft.revision}),/locally saved Homey edit/);
  assert.equal(writes,0);
  assert.equal(runtime.data.homeyDraft.state.screens[0].elements[2].text,'Unsaved manual edit');
  runtime.data.homeyDraft.state=structuredClone(remote.state);
  runtime.data.homeyRetainedDraft=structuredClone(runtime.data.homeyDraft);
  await service.adopt({id:draft.draftId,revision:draft.revision});
  assert.equal(writes,1);
  assert.equal(runtime.data.homeyDraft,undefined);
  assert.equal(runtime.data.homeyRetainedDraft.state.screens[0].elements[2].text,'Welcome home');
});
