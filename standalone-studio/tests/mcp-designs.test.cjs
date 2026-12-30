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

test('chat checks and saves only the selected slot without prompting and rejects replay',async t=>{
  const {runtime,service,target}=fixture(t);
  const original=structuredClone(runtime.data.state);
  const read=await service.call('get_panel',target);
  assert.equal(read.bars[0].buttons[0].click,'MQTT (existing binding)');
  assert.ok(!JSON.stringify(read).includes('studio/demo'));
  const args={panelId:target.panelId,revision:read.revision,mode:'check',changes:[
    {op:'button',pageId:'home',bar:1,side:'left',label:'Light',click:'page|relax',ledOn:'soft-yellow',double:'next'},
    {op:'button',pageId:'home',bar:0,side:'right',click:'previous'},
    {op:'setting',key:'autoBrightnessEnabled',value:false},
    {op:'page',pageId:'home',brightness:55},
  ]};
  assert.equal((await service.call('configure_panel',args)).valid,true);
  let checks=0;
  service.controls.confirmPlacement=async()=>assert.fail('Only placement may prompt');
  service.controls.checkEditor=async()=>{checks++;};
  args.mode='save';
  assert.deepEqual(runtime.data.state,original);
  assert.equal((await service.call('configure_panel',args)).saved,true);
  const next=await service.call('get_panel',target);
  assert.equal(next.mainButtons[1].click,'previous');
  assert.equal(next.bars[0].buttons[0].label,'Light');
  assert.equal(next.bars[0].buttons[0].double,'next');
  assert.equal(next.bars[0].buttons[0].ledOn,'soft-yellow');
  assert.equal(next.pages[0].brightness,55);
  assert.equal(next.pages[1].modules[0],'demo-light');
  await assert.rejects(service.call('configure_panel',args),/changed/);
  assert.equal(checks,1);
});

test('rejects invalid chat input, unavailable devices and expired approval before any write',async t=>{
  const {runtime,service,target}=fixture(t);
  const {revision}=await service.call('get_panel',target);
  const call=change=>service.call('configure_panel',{panelId:target.panelId,revision,mode:'place',changes:[change]});
  await assert.rejects(call({op:'setting',key:'__proto__',value:true}),/Unknown/);
  await assert.rejects(call({op:'panel',pinSettings:{}}),/Invalid/);
  await assert.rejects(call({op:'button',bar:1,side:'left',pageId:'home',click:'toggle|lost|onoff'}),/supported/);
  await assert.rejects(call({op:'module',bar:8,pageId:'home',moduleId:'pages'}),/Unknown/);
  service.controls.confirmPlacement=async()=>{runtime.data.state.panels[0].name='Changed';return true;};
  await assert.rejects(call({op:'panel',name:'Overwrite'}));
  assert.equal(runtime.data.state.panels[0].name,'Changed');
});

test('chat places only an approved draft and reports status through the owning controller',async t=>{
  const {service,target,runtime}=fixture(t);
  const {revision}=await service.call('get_panel',target);
  const screen=await service.call('get_screen',target);
  const draft=await service.call('edit_screen_draft',{...target,revision:screen.revision,changes:[{op:'update',index:2,text:'Test'}]});
  const args={panelId:target.panelId,revision,mode:'place',changes:[],draftId:draft.draftId,draftRevision:draft.revision};
  service.controls.confirmPlacement=async()=>false;
  assert.equal((await service.call('configure_panel',args)).cancelled,true);
  assert.equal(runtime.placement.jobs.size,0);
  service.controls.confirmPlacement=async()=>true;
  const {operationId,saved}=await service.call('configure_panel',args);
  assert.equal(saved,true);
  assert.equal((await service.call('placement_status',{operationId})).status,'succeeded');
  assert.equal(service.preview(draft.draftId),null);
});

test('one endpoint survives restart with a fresh token and refuses unauthenticated or browser calls',async t=>{
  const {startLocalMcp}=require('../src/mcp-local.cjs');
  const {dir,service}=fixture(t);
  const first=await startLocalMcp(dir,service);
  const old=JSON.parse(fs.readFileSync(first.endpoint));
  first.close();
  const next=await startLocalMcp(dir,service);
  t.after(()=>next.close());
  assert.equal(first.endpoint,next.endpoint);
  const {port,token}=JSON.parse(fs.readFileSync(next.endpoint));
  assert.notEqual(old.token,token);
  const request=headers=>fetch('http://127.0.0.1:'+port+'/call',{method:'POST',headers,body:JSON.stringify({name:'list_panels',args:{}})});
  assert.equal((await request({})).status,403);
  assert.equal((await request({Authorization:'Bearer '+old.token})).status,403);
  const headers={Authorization:'Bearer '+token};
  assert.equal((await request({...headers,Origin:'https://example.org'})).status,403);
  assert.equal((await (await request(headers)).json()).value.panels.length,1);
});

test('Homey save and placement use successive revisions and preserve the saved result after a lost response',async t=>{
  const {runtime,service,target}=fixture(t);
  const remote=runtime.bootstrap();
  remote.catalog.devices=[{id:'dev',name:'Lamp',capabilities:[
    {id:'onoff',type:'boolean',setable:true,getable:true,value:false},
    {id:'dim',type:'number',setable:true,getable:true,value:0.2}]}];
  runtime.data.homeyConnection={url:'http://test-controller'};
  const writes=[];
  runtime.homey.call=async(method,route,body)=>{
    if(method==='GET')return structuredClone(remote);
    writes.push({route,body});
    if(route==='/studio/state')return {syncRevision:'saved'};
    throw Error('Disconnected');
  };
  service.controls.confirmPlacement=async()=>true;
  const {items}=await service.call('find_actions',{query:'Lamp'});
  assert.ok(items[0].actions.includes('toggle|dev|onoff'));
  const {revision}=await service.call('get_panel',target);
  const result=await service.call('configure_panel',{panelId:target.panelId,revision,mode:'place',changes:[
    {op:'button',pageId:'home',side:'left',bar:1,click:'toggle|dev|onoff',longpress:'set|dev|dim|30',layout:3,topLabel:'Lamp'},
    {op:'button',pageId:'home',side:'right',bar:1,source:'dev|dim',decimals:0,unit:'%'},
  ]});
  assert.equal(result.saved,true);
  assert.equal(result.status,'unconfirmed');
  assert.deepEqual(writes.map(w=>[w.route,w.body.expectedRevision]),[['/studio/state',remote.syncRevision],['/studio/deploy/start','saved']]);
  assert.equal(writes[1].body.operationId,result.operationId);
});

test('one local decision covers parallel calls and restarts, revocation blocks automatic reauthorization',async t=>{
  const {McpAccess}=require('../src/mcp-access.cjs');
  const {dir}=fixture(t);
  let prompts=0;
  const ask=async()=>{prompts++;return true;};
  const first=new McpAccess(dir,ask);
  assert.deepEqual(await Promise.all([first.authorize(),first.authorize()]),[true,true]);
  const restarted=new McpAccess(dir,ask);
  assert.equal(await restarted.authorize(),true);
  assert.equal(prompts,1);
  restarted.revoke();
  const blocked=new McpAccess(dir,ask);
  assert.equal(await blocked.authorize(),false);
  assert.equal(prompts,1);
  assert.equal(await blocked.authorize(true),true);
  assert.equal(prompts,2);
  assert.deepEqual(JSON.parse(fs.readFileSync(first.file)),{version:1,allowed:true});
});

test('denial and damaged permission files never grant access to chat',async t=>{
  const {McpAccess}=require('../src/mcp-access.cjs');
  const {dir}=fixture(t);
  const denied=new McpAccess(dir,async()=>false);
  assert.equal(await denied.authorize(),false);
  for(const record of ['{"allowed":true}','{"allowed":"true","version":1}','broken']){
    fs.writeFileSync(denied.file,record);
    const blocked=new McpAccess(dir,async()=>assert.fail('Only Studio may reconnect'));
    assert.equal(await blocked.authorize(),false);
  }
});

test('two saves need no placement consent, a busy editor blocks saving and each placement prompts again',async t=>{
  const {service,target,runtime}=fixture(t);
  let prompts=0,busy=true;
  service.controls.checkEditor=async()=>{if(busy)throw Error('Editor busy');};
  service.controls.confirmPlacement=async()=>{prompts++;return false;};
  const run=async(mode,brightness)=>{
    const {revision}=await service.call('get_panel',target);
    return service.call('configure_panel',{panelId:target.panelId,revision,mode,changes:[{op:'panel',brightness}]});
  };
  await assert.rejects(run('save',25),/busy/);
  busy=false;
  for(const value of [35,45])assert.equal((await run('save',value)).saved,true);
  assert.equal(prompts,0);
  for(const value of [55,65])assert.equal((await run('place',value)).cancelled,true);
  assert.equal(prompts,2);
  assert.equal(runtime.data.state.panels[0].brightness,45);
  assert.equal(runtime.placement.jobs.size,0);
});

/** Simulate registered devices without opening a network connection or fetching live images. */
function cameraFixture(t){
  const setup=fixture(t);
  const {runtime,service}=setup;
  const remote=runtime.bootstrap();
  const source='gate|camera.front';
  remote.catalog.devices.push({id:'gate',name:'Gate',cameras:[{name:'Doorbell',source,url:'private'}],
    capabilities:[{id:'onoff',type:'boolean',getable:true,setable:true}]});
  const writes=[];
  runtime.data.homeyConnection={url:'http://test-controller'};
  runtime.homey.call=async(method,route,body)=>{
    if(method==='GET')return structuredClone(remote);
    writes.push({route,body});
    if(route==='/studio/state')remote.state=body.state;
    if(route==='/studio/live/artwork')return {jpeg:'/9j/AP/Z',key:'private'};
    return {syncRevision:'saved'};
  };
  service.controls.checkEditor=async()=>{};
  return {...setup,remote,writes,source};
}

test('two camera concepts, navigation, free button art and shared edits validate and save together',async t=>{
  const {service,target,writes,source}=cameraFixture(t);
  const {panelId}=target;
  const camera={type:'artwork',source,x:0,y:0,width:100,boxHeight:240};
  const found=await service.call('find_sources',{kind:'camera',query:'bell'});
  assert.equal(found.sources[0].id,source);
  assert.ok(!JSON.stringify(found).includes('private'));
  const a=await service.call('create_page_draft',{panelId,pageName:'Gate',changes:[{op:'add',...camera}]});
  const b=await service.call('create_page_draft',{panelId,pageName:'Camera',changes:[{op:'add',type:'text',x:0,y:0,text:'temporary'}]});
  const read=await service.call('get_screen',{panelId,pageId:a.pageId});
  assert.equal(read.elements[0].sourceName,'Doorbell');
  const {revision}=await service.call('get_panel',target);
  const args={mode:'check',panelId,revision,drafts:[a,b].map(d=>({draftId:d.draftId,draftRevision:d.revision})),changes:[
    {op:'screen',pageId:b.pageId,changes:[{op:'remove',index:0},{op:'add',...camera}]},
    ...[a,b].flatMap(({pageId})=>['left','right'].map((side,i)=>({op:'button',pageId,bar:2,side,label:side,click:'page|'+[a,b][i].pageId}))),
    {op:'button',pageId:a.pageId,bar:1,side:'left',layout:5,objects:[{type:'artwork',source,x:0,y:0,width:160,height:80}]},
    {op:'shared',changes:[{op:'add',type:'rectangle',x:1,y:1,width:5,boxHeight:10}]},
    {op:'palette',name:'Chat test',id:'chat-test',color:'#112233'},
  ]};
  assert.equal((await service.call('configure_panel',args)).valid,true);
  assert.equal(writes.length,0);
  assert.equal((await service.call('configure_panel',{...args,mode:'save'})).saved,true);
  assert.equal(writes.length,1);
  assert.equal(service.drafts.length,0);
  const saved=await service.call('get_panel',{panelId,pageId:a.pageId});
  assert.equal(saved.bars[0].buttons[0].objects[0].sourceName,'Doorbell');
  assert.equal(saved.bars[1].buttons[1].click,'page|'+b.pageId);
  assert.equal(saved.shared.at(-1).type,'rectangle');
});

test('each frame and each real action needs fresh consent and a registered source',async t=>{
  const {service,source,writes}=cameraFixture(t);
  const prompts=[];
  let yes=false;
  service.controls.confirm=async(name,detail)=>{prompts.push({name,detail});return yes;};
  await assert.rejects(service.call('camera_snapshot',{source:'https://example.test'}),/registered/);
  await assert.rejects(service.call('run_action',{action:'on|other|onoff'}),/concrete/);
  assert.equal(prompts.length,0);
  const action='on|gate|onoff';
  for(const [name,args] of [['camera_snapshot',{source}],['run_action',{action}]]){
    assert.ok((await service.call(name,args)).cancelled);
  }
  assert.equal(writes.length,0);
  yes=true;
  assert.equal((await service.call('run_action',{action})).status,'requested');
  assert.deepEqual(await service.call('camera_snapshot',{source}),{jpeg:'/9j/AP/Z'});
  yes=false;
  assert.ok((await service.call('camera_snapshot',{source})).cancelled);
  assert.equal(prompts.length,5);
  assert.deepEqual(writes.map(item=>item.route),['/studio/preview/action','/studio/live/artwork']);
});

test('workspace edits use the matching owner and revision and block pending drafts',async t=>{
  const {service,runtime,target}=fixture(t);
  const {state,catalog}=runtime.bootstrap();
  const args={panelId:target.panelId,controller:'home-assistant'};
  const owner={kind:args.controller,id:'house'};
  const snapshot={owner,state,panelId:target.panelId,revision:'remote'};
  const writes=[];
  let draft=false;
  runtime.dispatch=async(method,route,body)=>{
    if(method==='POST')writes.push({route,body});
    return route.endsWith('catalogue')?catalog:{snapshot,draft};
  };
  service.controls.checkEditor=async()=>{};
  const {revision}=await service.call('get_panel',args);
  const update={...args,revision,mode:'save',changes:[{op:'addPage',newPageId:'extra',name:'Extra'},
    {op:'screen',pageId:'extra',changes:[{op:'add',type:'text',text:'Hi',x:0,y:0}]}]};
  assert.equal((await service.call('configure_panel',update)).saved,true);
  assert.deepEqual(writes[0].body.expectedOwner,owner);
  assert.equal(writes[0].body.expectedRevision,'remote');
  draft=true;
  await assert.rejects(service.call('configure_panel',update),/pending/);
  assert.equal(writes.length,1);
});

test('only named local workflows can open, without file paths or final confirmation commands',async t=>{
  const {service,target}=fixture(t);
  service.controls.task=async args=>({opened:true,task:args.task});
  assert.ok((await service.call('studio_task',{task:'restore'})).opened);
  await assert.rejects(service.call('studio_task',{task:'restore',file:'/tmp/x'}),/Invalid/);
  await assert.rejects(service.call('studio_task',{task:'confirm-remove-panel',panelId:target.panelId}),/Invalid/);
  await assert.rejects(service.call('studio_task',{task:'restart-panel',panelId:target.panelId}),/physical/);
});

test('the bundled client returns Studio PNGs and separately approved JPEGs as image content',async t=>{
  const {startLocalMcp}=require('../src/mcp-local.cjs');
  const {spawn}=require('node:child_process');
  const {once}=require('node:events');
  const {createInterface}=require('node:readline');
  const {dir,service,source,target}=cameraFixture(t);
  const local=await startLocalMcp(dir,service);
  const client=spawn(process.execPath,[require.resolve('../src/mcp-client.cjs'),local.endpoint]);
  const lines=createInterface({input:client.stdout});
  t.after(()=>{lines.close();client.kill();local.close();});
  /** Execute a single protocol request over stdin, never passing credentials in the arguments. */
  async function send(id,method,params){
    const reply=once(lines,'line');
    client.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    return JSON.parse((await reply)[0]).result;
  }
  const {tools}=await send(1,'tools/list');
  assert.ok(tools.some(t=>t.name==='camera_snapshot'));
  assert.ok(tools.some(t=>t.name==='preview_panel'&&t.annotations.readOnlyHint));
  service.controls.preview=async()=> 'iVBORw0KGgo=';
  assert.deepEqual(await send(4,'tools/call',{name:'preview_panel',arguments:target}),
    {content:[{type:'image',mimeType:'image/png',data:'iVBORw0KGgo='}]});
  const params={name:'camera_snapshot',arguments:{source}};
  service.controls.confirm=async()=>false;
  assert.equal((await send(2,'tools/call',params)).structuredContent.cancelled,true);
  service.controls.confirm=async()=>true;
  assert.deepEqual(await send(3,'tools/call',params),{content:[{type:'image',mimeType:'image/jpeg',data:'/9j/AP/Z'}]});
});

test('set_page_camera replaces placeholder text on an unadopted page without a frame or controller write',async t=>{
  const {service,target:{panelId},source,writes,remote,previews}=cameraFixture(t);
  const draft=await service.call('create_page_draft',{panelId,pageName:'Gate camera',changes:[
    {op:'add',type:'text',x:0,y:0,text:'placeholder'},{op:'add',type:'text',x:0,y:80,text:'caption'}]});
  const args={panelId,pageId:draft.pageId,revision:draft.revision,camera:'doorbell',replaceIndex:0,mode:'check'};
  assert.equal((await service.call('set_page_camera',args)).draftChanged,false);
  assert.equal(previews.length,1);
  assert.equal(service.preview(draft.draftId).screen.elements[0].text,'placeholder');
  await assert.rejects(service.call('set_page_camera',{...args,replaceIndex:3}),/index/);
  remote.catalog.devices.at(-1).cameras.push({name:'Doorbell',source:'gate|camera.back'});
  await assert.rejects(service.call('set_page_camera',args),/unique/);
  const result=await service.call('set_page_camera',{...args,camera:source,mode:'draft'});
  assert.equal(result.draftId,draft.draftId);
  assert.equal(result.draftRevision,result.revision);
  const read=await service.call('get_screen',{panelId,pageId:draft.pageId});
  assert.equal(read.elements[0].source,source);
  assert.equal(read.elements[0].width,100);
  assert.equal(read.elements[0].boxHeight,240);
  assert.equal(read.elements[1].text,'caption');
  await assert.rejects(service.call('set_page_camera',args),/changed/);
  assert.equal(writes.length,0);
});

test('panel preview selects saved or draft state without adoption, placement, frame access or editor changes',async t=>{
  const {service,target,remote,writes,previews}=cameraFixture(t);
  const original=structuredClone(remote.state);
  const {revision}=await service.call('get_screen',target);
  const {draftId}=await service.call('edit_screen_draft',{...target,revision,changes:[{op:'update',index:2,text:'Draft only'}]});
  const received=[];
  service.controls.preview=async input=>{
    const panel=input.state.panels.find(p=>p.id===input.panelId);
    const page=panel.pages.find(p=>p.id===input.pageId);
    received.push(input.state.screens.find(s=>s.id===page.screen).elements[2].text);
    return 'preview';
  };
  await service.call('preview_panel',target);
  await service.call('preview_panel',{...target,draftId});
  assert.deepEqual(received,['Welcome home','Draft only']);
  assert.deepEqual(remote.state,original);
  assert.deepEqual(previews,[draftId]);
  assert.deepEqual(writes,[]);
  await assert.rejects(service.call('preview_panel',{...target,draftId,pageId:'relax'}),/matching/);
  await assert.rejects(service.call('preview_panel',{...target,includeCamera:true}),/Invalid arguments/);
  remote.state.screens[0].elements[2].text='Updated';
  await assert.rejects(service.call('preview_panel',{...target,draftId}),/changed/);
  assert.equal(received.length,2);
});

test('preview of a new concept has its own page and leaves the saved panel alone',async t=>{
  const {service,runtime,target:{panelId}}=fixture(t);
  const {draftId,pageId}=await service.call('create_page_draft',{panelId,pageName:'New page',
    changes:[{op:'add',type:'text',x:0,y:0,text:'Hello'}]});
  service.controls.preview=async input=>{
    assert.equal(input.state.panels[0].pages.at(-1).id,pageId);
    return 'preview';
  };
  await assert.rejects(service.call('preview_panel',{panelId,pageId}),/not found/);
  assert.deepEqual(await service.call('preview_panel',{panelId,pageId,draftId}),{png:'preview'});
  assert.equal(runtime.data.state.panels[0].pages.length,2);
  assert.equal(service.drafts.length,1);
});
