'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Runtime,seed}=require('../src/runtime.cjs');
const {Panels}=require('../src/panels.cjs');
const {inspectController}=require('../src/controller-inspection.cjs');
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'controller-guard-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const r=new Runtime(dir);r.data.state.panels=seed({demo:true}).panels;r.panels=new Panels(r);return r;}
const candidate={id:'112233',address:'192.0.2.1',mac:'aa:bb:cc:11:22:33'};
test('Homey association is detected on firmware without an archive, including cached offline Homey',async t=>{
 const r=fixture(t);r.data.homeyConnection={};
 const data={state:{panels:[{id:'btn_112233'}]}};
 r.homey.call=async()=>data;
 assert.deepEqual(await inspectController(r,candidate),{kind:'homey',source:'homey',message:'This panel belongs to Homey. Connect through Homey to keep its values and actions.'});
 r.homey.call=async()=>{throw new Error('offline');};r.data.homeySnapshot=data;
 assert.equal((await inspectController(r,candidate)).source,'homey-cache');
});
test('Homey and unconfirmed unknown ownership never write a broker or create credentials',async t=>{
 const r=fixture(t),p=r.panels;let writes=0;
 p.connection.inspect=async()=>({...candidate,kind:'studio',pairingReady:true});
 p.connection.panelHttp=async()=>{writes++;throw new Error('unexpected transport');};
 p.connection.inspectController=async()=>({kind:'homey'});
 await assert.rejects(r.dispatch('POST','/desktop/pair',{address:candidate.address,expectedId:candidate.id,confirmStandalone:true}),/Connect.*Homey/);
 p.connection.inspectController=async()=>({kind:'unknown'});
 await assert.rejects(r.dispatch('POST','/desktop/pair',{address:candidate.address,expectedId:candidate.id}),/Confirm standalone/);
 assert.equal(writes,0);assert.equal(r.data.hardware.credentials,undefined);assert.equal(r.operationBusy,false);
});
test('Desktop verifies direct and relayed registrations before an independent pairing',async t=>{
 const r=fixture(t),p=r.panels;
 r.data.homeyConnection={};
 r.data.linkedHaPanelIds=[candidate.id];
 r.homey.call=async()=>({ownedPanelIds:[]});
 r.homey.peerWorkspace=async()=>({ownedPanelIds:[],complete:false});
 p.connection.inspect=async()=>({...candidate,kind:'studio',pairingReady:true});
 p.connection.panelHttp=async()=>assert.fail('Pairing cannot start until every linked inventory is verified.');
 await assert.rejects(p.pair({address:candidate.address,expectedId:candidate.id,confirmStandalone:true}),
  /belongs to Home Assistant/);
 r.homey.peerWorkspace=async()=>({ownedPanelIds:[candidate.id],complete:false});
 await assert.rejects(p.pair({address:candidate.address,expectedId:candidate.id,confirmStandalone:true}),
  /belongs to Home Assistant/);
 r.homey.peerWorkspace=async()=>({ownedPanelIds:[],complete:true});
 r.data.homeAssistantConnection={};
 r.homeAssistant.request=async()=>({ownedPanelIds:[candidate.id]});
 assert.equal((await p.inspectForPair(candidate.address,{verifyOwnership:true})).controller.kind,'home-assistant');
 r.homeAssistant.request=async()=>({ownedPanelIds:[]});
 assert.equal((await p.inspectForPair(candidate.address,{verifyOwnership:true})).controller.kind,'unknown');
});
test('a new Desktop panel can be paired when the linked controller is offline',async t=>{
 const r=fixture(t);
 r.data.homeyConnection={};
 r.homey.call=async()=>assert.fail('The controller catalogue is not needed for a free panel');
 r.homey.peerWorkspace=r.homey.call;
 assert.equal((await inspectController(r,candidate,{verifyOwnership:true,newPanel:true,verifyUnpaired:async()=>true})).kind,'unknown');
 r.data.linkedHaPanelIds=[candidate.id];
 assert.equal((await inspectController(r,candidate,{verifyOwnership:true,newPanel:true,verifyUnpaired:async()=>true})).kind,'home-assistant');
});
test('pair rechecks ownership after preview and rejects simultaneous removal',async t=>{
 const r=fixture(t),p=r.panels;let finish;
 p.connection.inspect=async()=>({...candidate,kind:'studio',pairingReady:true});
 p.connection.inspectController=async()=>new Promise(resolve=>{finish=()=>resolve({kind:'homey'});});
 const pair=p.pair({address:candidate.address,expectedId:candidate.id,confirmStandalone:true});
 await new Promise(resolve=>setImmediate(resolve));
 await assert.rejects(r.dispatch('POST','/studio/panel/remove',{panelId:'desktop-demo'}),/operation/);
 finish();await assert.rejects(pair,/Homey/);assert.equal(r.data.state.panels.length,1);
});
test('local removal clears physical subscriptions and credentials, preserves library and never writes hardware',async t=>{
 const r=fixture(t),p=r.panels,id='112233';
 const panel=structuredClone(r.data.state.panels[0]);panel.id=id;panel.demo=false;r.data.state.panels.push(panel);
 r.data.hardware.panels[id]={id,kind:'studio'};
 r.data.applied[id]='old';r.data.nativeApplied={[id]:{token:'old'}};
 let destroyed=0,closed=0;p.liveValues.instances.set(id,[{destroy(){destroyed++;}}]);p.live.set(id,{available:true});
 p.httpPanels={status:()=>({selected:false,connected:false}),remove:async panelId=>{assert.equal(panelId,id);closed++;}};
 p.native.transport.publishBinary=async()=>assert.fail('No hardware writes');
 const library=JSON.stringify([r.data.state.screens,r.data.state.modules]);
 const result=await r.dispatch('POST','/studio/panel/remove',{panelId:id});
 assert.equal(result.state.panels.some(p=>p.id===id),false);assert.equal(destroyed,1);assert.equal(closed,1);
 assert.equal(JSON.stringify([r.data.state.screens,r.data.state.modules]),library);
 for(const records of [r.data.hardware.panels,r.data.applied,r.data.nativeApplied])assert.equal(records[id],undefined);
 const saved=new Runtime(r.directory);assert.equal(saved.data.beforePanelRemoval,undefined);
 assert.ok(!saved.data.state.panels.some(item=>item.id===id));
 await assert.rejects(r.dispatch('POST','/studio/panel/remove',{panelId:id}),/no longer exists/);
});
test('missing panels can be saved before removal and local removal also works for demo panels',async t=>{
 const r=fixture(t),panel=structuredClone(r.data.state.panels[0]);panel.id='orphan';panel.demo=false;r.data.state.panels.push(panel);
 r.save(r.bootstrap().state);
 await r.dispatch('POST','/studio/panel/remove',{panelId:'orphan'});
 await r.dispatch('POST','/studio/panel/remove',{panelId:'desktop-demo'});
 assert.equal(r.data.state.panels.length,0);
});
test('Homey mode keeps removal on Homey and cannot accidentally remove a local record',async t=>{
 const r=fixture(t);r.data.homeyConnection={};let forwarded;
 r.homey.dispatch=async(...args)=>{forwarded=args;return {ok:true};};
 await r.dispatch('POST','/studio/panel/remove',{panelId:'btn_112233'});
 assert.deepEqual(forwarded,['POST','/studio/panel/remove',{panelId:'btn_112233'}]);assert.equal(r.data.state.panels.length,1);
});
/** Uses the real sidebar icons and names in the isolated pairing dialog tests. */
function pairingIcons(){
 const source=fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/connections-ui.js'),'utf8');
 return source.slice(0,source.indexOf('function studioSourceController'));
}

test('onboarding shows the controller first and keeps managed panels protected in the connection list',async()=>{
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const start=source.indexOf('async function desktopSelectCandidate(index)'),end=source.indexOf('function desktopUsbDialog',start);
 for(const kind of ['homey','home-assistant','unknown','desktop']){
  let shown;
  const context={clearTimeout,desktopScanId:'',desktopScanTimer:null,$:()=>({open:true,isConnected:true}),studioT:(text,tokens)=>require('../vendor/studio/settings/studio-language').text(text,'en',tokens),studioError:text=>text,desktopCandidates:[candidate],desktopNetwork:'192.168.1.2',api:async()=>({...candidate,kind:'studio',pairingReady:true,controller:{kind,message:'Controller checked'}}),esc:x=>x||'',modal:(...args)=>{shown=args;},toast:message=>assert.fail(message),desktopUsbDialog:()=>assert.fail('Not vendor')};
  const instruction=source.match(/^const desktopPairingInstruction = .+;$/m)[0];
  vm.createContext(context);vm.runInContext(pairingIcons()+instruction+'\n'+source.slice(start,end),context);await context.desktopSelectCandidate(0);
  assert.equal((shown[2].match(/id="desktop-panel-code"/g)||[]).length,1);
  assert.ok(shown[2].indexOf('desktop-panel-code')<shown[2].indexOf('desktop-connection-list'));
  const rows=shown[2].split('<div class="desktop-connection-row">').slice(1);
  assert.equal(rows.length,3);
  for(const [index,[name,action]] of [['Homey','controller-connect'],['Home Assistant','controller-ha-link'],['Philips Hue','desktop-hue']].entries()){
   const row=rows[index];
   assert.match(row,/data-platform-index="0"/);
   assert.ok(row.includes('<strong>'+name+'</strong>'));
   assert.ok(row.includes('data-action="'+action+'"'));
   assert.ok(row.includes('aria-label="Connect to '+name+'…">Connect</button>'));
   assert.match(row,index===2?/philips-hue.svg/:/<svg aria-hidden/);
  }
  assert.doesNotMatch(shown[3],/controller-connect|controller-ha-link|desktop-hue/);
  if(kind==='homey'||kind==='home-assistant'){assert.doesNotMatch(shown[3],/data-desktop-pair=/);assert.doesNotMatch(shown[2],/desktop-takeover-consent/);}
  else{assert.match(shown[2],/type="checkbox"/);assert.doesNotMatch(shown[2],/type="checkbox" checked/);assert.match(shown[2],/data-desktop-pair="0" disabled/);}
 }
});

test('Homey editor opens the cached setup before the renderer times out when the network is unavailable',async()=>{
 const HomeyConnection=require('../src/homey-connection.cjs');
 const state={screens:[{id:'cached'}]};
 const runtime={data:{homeyConnection:{token:'fixture'},homeySnapshot:{state,configuration:{},syncRevision:'cached'}},
  persist(){assert.fail('The offline startup must preserve the saved Homey setup.');}};
 const connection=new HomeyConnection(runtime);
 connection.request=async(path,body,_token,_config,signal)=>{
  assert.equal(path,'/request');
  assert.equal(body.route,'/studio/editor');
  assert(signal instanceof AbortSignal);
  assert.equal(signal.aborted,false);
  throw new Error('network unavailable');
 };
 const editor=await connection.dispatch('GET','/studio/editor');
 assert.deepEqual(editor.state,state);
 assert.equal(editor.configuration.homeyConnection.connected,false);
 assert.equal(editor.syncRevision,'cached');
 assert.notEqual(editor.state,runtime.data.homeySnapshot.state);
});

test('a synchronous TCP routing failure goes through the Homey request error handler',async t=>{
 const HomeyConnection=require('../src/homey-connection.cjs');
 const {TCP}=process.binding('tcp_wrap');
 // Return the same immediate error as the OS when there is no route to Homey.
 t.mock.method(TCP.prototype,'connect',()=>process.binding('uv').UV_ENETUNREACH);
 const state={screens:[{id:'cached'}]};
 const draft={screens:[{id:'edited-offline'}]};
 const runtime={data:{
  homeySnapshot:{state,configuration:{},syncRevision:'cached'},
  homeyDraft:{state:draft,expectedRevision:'cached'},
 },persist(){assert.fail('Offline reads must not overwrite saved data.');}};
 const connection=new HomeyConnection(runtime);
 runtime.data.homeyConnection={...connection.nativeTransport('192.0.2.10'),token:'fixture'};

 const editor=await connection.dispatch('GET','/studio/editor');
 assert.equal(editor.offline,true);
 assert.equal(editor.configuration.homeyConnection.connected,false);
 assert.equal(editor.localDraft,true);
 assert.deepEqual(editor.state,draft);
 await assert.rejects(connection.dispatch('GET','/studio/status'),{code:'ENETUNREACH'});
});

test('Homey editor saves a changed offline copy even when the design revision stays the same',async t=>{
 const runtime=fixture(t);
 runtime.data.homeyConnection={url:'https://192.0.2.10'};
 const persist=t.mock.method(runtime,'persist');
 const remote={state:runtime.bootstrap().state,syncRevision:'same-revision',
  configuration:{},catalog:{devices:[]}};
 runtime.homey.call=async()=>structuredClone(remote);

 await runtime.dispatch('GET','/studio/editor');
 await runtime.dispatch('GET','/studio/editor');
 assert.equal(persist.mock.callCount(),1);

 remote.catalog.devices.push({id:'lamp',name:'Lamp'});
 const current=await runtime.dispatch('GET','/studio/editor');
 assert.deepEqual(current.catalog,remote.catalog);
 assert.equal(persist.mock.callCount(),2);

 const reopened=new Runtime(runtime.directory);
 reopened.homey.call=async()=>{throw new Error('offline');};
 const cached=await reopened.dispatch('GET','/studio/editor');
 assert.equal(cached.offline,true);
 assert.deepEqual(cached.catalog,remote.catalog);
 assert.equal(cached.syncRevision,remote.syncRevision);
});

test('inspection retries a failed read once and stops on a changed identity, closure or persistent failure',async()=>{
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 for(const outcome of ['recover','fail','changed','closed']){
  let calls=0,shown;
  const dialog={open:true,isConnected:true};
  const context={clearTimeout,desktopScanId:'',desktopScanTimer:null,$:()=>dialog,desktopCandidates:[candidate],modal:(...args)=>{shown=args;},
   studioT:x=>x,studioError:x=>x,esc:x=>x,api:async(method,route)=>{
    calls++;assert.equal(route,'/desktop/inspect');
    if(outcome==='closed')dialog.open=false;
    if(outcome==='changed')return {...candidate,id:'different'};
    if(calls===1||outcome==='fail')throw new Error('offline');
    return {...candidate,kind:'studio',controller:{kind:'homey',message:'checked'}};
   }};
  vm.runInNewContext(pairingIcons()+source.slice(source.indexOf('async function desktopSelectCandidate(index)'),source.indexOf('function desktopUsbDialog')),context);
  await context.desktopSelectCandidate(0);
  assert.equal(calls,['closed','changed'].includes(outcome)?1:2);
  if(outcome==='fail'){assert.match(shown[2],/offline/);assert.match(shown[3],/Try again/);}
  if(outcome==='changed')assert.match(shown[3],/Scan again/);
  if(outcome==='recover')assert.match(shown[2],/controller-connect/);
  if(outcome==='closed')assert.match(shown[2],/desktop-reading/);
 }
});

test('discovery keeps a pressed or focused button alive across progress, new panels and readiness changes',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const list={children:[],append(row){this.children.push(row);},replaceChildren(){this.children=[];}};
 const document={createElement(){
  const nodes={strong:{},p:{},small:{},button:{dataset:{}}};
  return {querySelector:key=>nodes[key]};
 }};
 const context={document,$:()=>list,desktopCandidates:[{...candidate,pairingReady:false}],studioT:x=>x,studioError:x=>x};
 require('node:vm').runInNewContext(source.slice(source.indexOf('function desktopDiscoveryResults'),source.indexOf('async function desktopStartSearch')),context);
 context.desktopDiscoveryResults();
 const button=list.children[0].querySelector('button');
 assert.equal(button.textContent,'View / pair…');
 context.desktopDiscoveryResults();
 context.desktopCandidates.push({id:'another'});
 context.desktopCandidates[0].pairingReady=true;
 context.desktopDiscoveryResults();
 assert.equal(list.children[0].querySelector('button'),button);
 assert.equal(button.textContent,'Pair…');
 assert.equal(list.children[1].querySelector('button').dataset.desktopSelect,'1');
 context.desktopCandidates=[];
 context.desktopDiscoveryResults();
 assert.equal(list.children.length,0);
});

test('platform Back restores the same inspected candidate and focus without reopening discovery',async()=>{
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const start=source.indexOf('let desktopPlatformOrigin;');
 const end=source.indexOf('firmwareConfigurationView=function',start);
 for(const action of ['controller-connect','controller-ha-link','desktop-hue']){
  const dialog=new EventTarget(),calls=[];
  dialog.open=true;
  const opener={dataset:{action,platformIndex:'1'},hasAttribute:()=>false};
  const back={dataset:{action:action==='desktop-hue'?'desktop-pair-back':'close'},hasAttribute:name=>name==='data-platform-back'};
  dialog.querySelectorAll=()=>[{dataset:{action:'other'},focus:()=>assert.fail('wrong focus')},
   {dataset:{action},focus:()=>calls.push('focus')}];
  let click;
  const context={document:{addEventListener:(_,handler)=>{click=handler;}},$:()=>dialog,
   desktopPairBusy:false,desktopCandidates:[{id:'other'},candidate],desktopScanTimer:null,desktopScanId:'',clearTimeout,
   desktopHueDialog(){},desktopStopHueWait:()=>calls.push('stop'),desktopShowCandidate:index=>calls.push(index)};
  vm.runInNewContext(source.slice(start,end),context);
  const press=button=>click({target:{closest:()=>button},preventDefault(){},stopImmediatePropagation(){}});
  await press(opener);
  await press(back);
  assert.deepEqual(calls,['stop',1,'focus']);
  assert.equal(context.desktopReturnToPlatforms(),false);
  await press(opener);
  dialog.dispatchEvent(new Event('close'));
  assert.equal(context.desktopReturnToPlatforms(),false);
  await press(opener);
  context.desktopCandidates[1]={id:'replacement'};
  assert.equal(context.desktopReturnToPlatforms(),false);
 }
});

test('incomplete owner checks name the failed connection without exposing request errors',async()=>{
 const runtime={data:{homeAssistantConnection:{}},homeAssistant:{request:async()=>{throw new Error('private');}}};
 const inspect=()=>inspectController(runtime,candidate,{verifyOwnership:true});
 await assert.rejects(inspect(),/Maak de gekoppelde Home Assistant bereikbaar/);
 runtime.data.homeyConnection={};
 runtime.homey={call:async()=>({}),peerWorkspace:async()=>({ownedPanelIds:[],complete:true})};
 await assert.rejects(inspect(),/gekoppelde controllers/);
 runtime.homeAssistant.request=async()=>({ownedPanelIds:[]});
 await assert.rejects(inspect(),/Maak de gekoppelde Homey bereikbaar/);
 runtime.homey.call=async()=>({ownedPanelIds:[]});
 runtime.homey.peerWorkspace=async()=>({ownedPanelIds:[],complete:false});
 await assert.rejects(inspect(),/gekoppelde controllers/);
});
