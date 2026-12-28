'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {WebSocketServer}=require('ws');
const {HomeAssistantConnection,websocketAddress}=require('../src/home-assistant-link.cjs');
const {discoverHomeAssistant,verifyHomeAssistantHttps}=require('../src/discovery.cjs');
const {inspectController}=require('../src/controller-inspection.cjs');
const {Panels}=require('../src/panels.cjs');
const {installHomeAssistantStarter}=require('../src/home-assistant-starter.cjs');
const Palette=require('../vendor/studio/settings/color-palette');

test('a linked Home Assistant installs its lighting starter without opening the sidebar',async()=>{
 const origin='http://127.0.0.1:8123',panelId='abcdef';
 const inventory={info:{id:panelId,firmware:'0.3.223',connectors:[{id:0,type:2},{id:1,type:1},{id:2,type:1}]},
  designToken:'00000000',designSize:0,canPlaceStarter:true,core:{},previousValues:[]};
 const initialPanel={id:panelId,name:'Keuken',count:2,barSlots:[1,2],pages:[]};
 const state={version:1,screens:[],modules:[],panels:[initialPanel],palette:Palette.defaults(),pageTemplates:[]};
 let saved=state,revision='1',submitted,recovery=false;
 const connection={status:()=>({url:origin}),async request(method,route,body){
  if(route==='/studio/editor')return {state:structuredClone(saved),syncRevision:revision,
   starterPanels:[{id:panelId,name:'Keuken',newPanel:!recovery,usbRecovery:recovery,pending:!recovery&&revision==='2'}],
   configuration:{panels:[{...initialPanel,activeRevision:recovery?1:null}],dateTime:{langCode:'nl',timeZone:'Europe/Amsterdam'}}};
  if(route==='/ha/hardware'){
   assert.equal(!!body.resetDefault,recovery);
   return inventory;
  }
  if(route==='/ha/starter/catalogue')return {devices:[
   {id:'studio-light-room:kitchen',name:'Keuken',capabilities:[{id:'onoff',type:'boolean',getable:true,setable:true}]},
   {id:'ha-entity:light.floor',name:'Staande lamp',capabilities:[{id:'onoff.light.floor',type:'boolean',getable:true}]},
   {id:'ha-entity:light.built_in',name:'Inbouwspot',capabilities:[{id:'onoff.light.built_in',zone:'kitchen',type:'boolean',getable:true}]},
  ]};
  if(route==='/studio/weather/home')return {};
  if(route==='/ha/starter/weather')return [];
  if(route==='/studio/state'){
   assert.equal(body.expectedRevision,'1');
   saved=body.state;
   revision='2';
   return {};
  }
  if(route==='/ha/media/favorites'||route==='/ha/media/groups')return {};
  if(route==='/studio/deploy/start'){
   assert.equal(body.expectedRevision,'2');
   assert.equal(body.designToken,'00000000');
   if(recovery){
    assert.equal(body.resetDefault,true);
    assert.equal(body.usbRecovery,true);
    assert.equal(body.resetFirmware,inventory.info.firmware);
    assert.equal(body.resetDesign.panel.initialDeployPending,undefined);
    assert.deepEqual(body.resetDesign.panel.pages.map(page=>page.id),['home-abcdef','lamp-abcdef']);
   }else assert.equal(body.starter,true);
   assert.ok(Buffer.from(body.wire,'base64').length>0);
   submitted=body.operationId;
   return {};
  }
  assert.equal(route,'/studio/deploy/status/'+submitted);
  return {status:'succeeded'};
 }};
 await installHomeAssistantStarter(connection,origin,panelId);
 assert.ok(submitted);
 assert.deepEqual(saved.panels[0].pages.map(page=>page.id),['home-abcdef','lamp-abcdef']);
 assert.deepEqual(saved.panels[0].pages[1].devices.map(device=>device.name),['Keuken','Staande lamp']);
 delete saved.panels[0].initialDeployPending;
 recovery=true;
 submitted=undefined;
 await installHomeAssistantStarter(connection,origin,panelId);
 assert.ok(submitted);
 inventory.designSize=1;
 await assert.rejects(installHomeAssistantStarter(connection,origin,panelId),/not empty/);
 inventory.designSize=0;
 inventory.info.id='123456';
 await assert.rejects(installHomeAssistantStarter(connection,origin,panelId),/geïdentificeerd/);
});

test('Desktop accepts a USB recovery already confirmed by the Home Assistant sidebar',async()=>{
 const origin='http://127.0.0.1:8123',id='abcdef';
 let placed=false;
 const connection={status:()=>({url:origin}),async request(method,route){
  if(route==='/studio/editor')return {state:{panels:[{id}]},starterPanels:placed?[]:[{id,usbRecovery:true}],
   configuration:{panels:[{id,hasApplied:placed,activeRevision:null}]}};
  assert.equal(route,'/ha/hardware');
  placed=true;
  return {designToken:'12345678',designSize:300};
 }};
 await installHomeAssistantStarter(connection,origin,id);
 assert.ok(placed);
});

test('Desktop shows Homey setup, mirrors placed Homey pages to HA and recognises HA-owned panels',async t=>{
 const sent=[];
 const homeyPanel={id:'112233',controller:'homey',token:'55aabb99',name:'Panel Homey',
  firmware:'0.3.194',pages:[{name:'Multimedia',devices:['Keuken radio']}]};
 const haPanel={id:'abcdef',controller:'home-assistant',token:'1155cc99',name:'Panel HA',
  firmware:'0.3.194',pages:[{name:'Verwarming',devices:['Badkamer']}]};
 const offlinePanelId='dbcdef';
 const homeyConnection={};
 let homeyOffline=false,haOffline=false;
 const runtime={data:{homeyConnection},persist(){},homey:{async call(method,route,body){
  sent.push([method,route,body]);
  if(route==='/studio/controller/panels'){
   if(homeyOffline)throw new Error('Homey is offline');
   return [homeyPanel];
  }
  if(route==='/studio')return {state:{panels:[{id:homeyPanel.id}]}};
  return {saved:true};
 }}};
 const server=new WebSocketServer({port:0,host:'127.0.0.1'});
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>{for(const client of server.clients)client.terminate();server.close();});
 server.on('connection',ws=>{
  ws.send(JSON.stringify({type:'auth_required'}));
  ws.on('message',data=>{
   const message=JSON.parse(data);
   if(message.type==='auth'){
    const accepted=message.access_token==='integration-test-token'&&!haOffline;
    ws.send(JSON.stringify({type:accepted?'auth_ok':'auth_invalid'}));
    return;
   }
   if(message.route==='/studio/configuration'){
    const panels=[{id:haPanel.id,demo:false},{id:offlinePanelId,demo:false},{id:'demo',demo:true}];
    ws.send(JSON.stringify({type:'result',id:message.id,success:true,result:{panels}}));
    return;
   }
   assert.equal(message.route,'/ha/controller/link');
   assert.deepEqual(message.body.panels,homeyOffline?[]:[homeyPanel]);
   ws.send(JSON.stringify({type:'result',id:message.id,success:true,result:{panels:[haPanel]}}));
  });
 });
 const url='http://127.0.0.1:'+server.address().port;
 const secrets={encrypt:async()=>'encrypted-fixture',decrypt:async value=>{
  assert.equal(value,'encrypted-fixture');
  return 'integration-test-token';
 }};
 const result=await new HomeAssistantConnection(runtime,secrets).link(url,'integration-test-token');
 assert.equal(result.shared,1);
 assert.deepEqual(result.panels[0].pages,haPanel.pages);
 assert.deepEqual(sent[1],['POST','/studio/controller/linked-ha',{ids:[haPanel.id,offlinePanelId]}]);
 assert.equal(JSON.stringify(runtime.data).includes('integration-test-token'),false);
 assert.equal((await inspectController(runtime,haPanel)).kind,'home-assistant');
 runtime.data.state={panels:[]};
 const panels=new Panels(runtime);
 panels.connection.inspectForPair=async()=>({...haPanel,kind:'studio',pairingReady:true,controller:await inspectController(runtime,haPanel)});
 await assert.rejects(panels.pairStandalone({address:'192.168.1.9',expectedId:haPanel.id,confirmStandalone:true}),/belongs to Home Assistant/);
 assert.equal((await inspectController(runtime,{id:offlinePanelId})).kind,'home-assistant');

 const reopened=new HomeAssistantConnection(runtime,secrets);
 assert.equal(reopened.status().connected,false);
 homeyOffline=true;
 assert.equal((await reopened.refresh()).connected,true);
 haOffline=true;
 await assert.rejects(reopened.refresh(),/refused the access token/);
 assert.deepEqual(reopened.status(),{url,connected:false,panels:[haPanel]});
 await assert.rejects(reopened.link(url,'rejected-token'),/refused the access token/);
 haOffline=false;
 assert.equal((await reopened.refresh()).connected,true);
 runtime.homeAssistant=reopened;
 assert.equal((await reopened.disconnect()).url,undefined);
 assert.equal(runtime.data.homeyConnection,homeyConnection);
 assert.equal(runtime.data.homeAssistantConnection,undefined);
 assert.equal((await inspectController(runtime,{id:offlinePanelId})).kind,'unknown');
});

test('Home Assistant link uses a local address or TLS and refuses URL credentials',()=>{
 assert.equal(websocketAddress(' 192.168.1.174:8123 ').href,'ws://192.168.1.174:8123/api/websocket');
 assert.equal(websocketAddress('https://example.net').href,'wss://example.net/api/websocket');
 assert.throws(()=>websocketAddress(''),/base URL/);
 assert.throws(()=>websocketAddress('http://example.net'),/HTTPS/);
 assert.throws(()=>websocketAddress('https://user:password@example.net'),/base URL/);
});

test('Home Assistant discovery uses the advertised port and confirms the WebSocket greeting without authentication',async t=>{
 const assistant=new WebSocketServer({host:'127.0.0.1',port:0});
 const other=new WebSocketServer({host:'127.0.0.1',port:0});
 const {once}=require('node:events');
 await Promise.all([once(assistant,'listening'),once(other,'listening')]);
 t.after(()=>{assistant.close();other.close();});
 const port=assistant.address().port;
 const url=`http://127.0.0.1:${port}`;
 let received=0;
 assistant.on('connection',(socket,request)=>{
  assert.equal(request.url,'/api/websocket');
  socket.on('message',()=>{received++;});
  socket.send(JSON.stringify({type:'auth_required',ha_version:'2026.12.0'}));
 });
 other.on('connection',socket=>socket.send(JSON.stringify({type:'auth_required'})));
 const results=await discoverHomeAssistant([url,`http://127.0.0.1:${other.address().port}`],{
  browse:async()=>[{name:'Thuis',port,addresses:['127.0.0.1']}],
 });
 assert.deepEqual(results,[{name:'Thuis',url}]);
 assert.equal(received,0);
});

test('Desktop places only the verified Home Assistant draft through the existing action',async t=>{
 const {once}=require('node:events');
 const server=new WebSocketServer({host:'127.0.0.1',port:0});
 await once(server,'listening');
 t.after(()=>server.close());
 const panelId='a63fe4',revision='a'.repeat(64),owner={kind:'home-assistant',id:'ha-test'};
 const requests=[];
 server.on('connection',socket=>{
  socket.send(JSON.stringify({type:'auth_required'}));
  socket.on('message',bytes=>{
   const message=JSON.parse(bytes);
   if(message.type==='auth')return socket.send(JSON.stringify({type:'auth_ok'}));
   requests.push(message);
   const result=message.type==='buttonplus_studio/request'?{panelId,owner,revision,unchanged:true}:
    message.type==='config/device_registry/list'?[{id:'wrong',config_entries:['another'],identifiers:[['buttonplus_studio',panelId]]},
     {id:'right',config_entries:[owner.id],identifiers:[['buttonplus_studio',panelId]]}]:{response:{status:'placed'}};
   socket.send(JSON.stringify({type:'result',id:message.id,success:true,result}));
  });
 });
 const runtime={data:{homeAssistantConnection:{url:`http://127.0.0.1:${server.address().port}`,token:'encrypted'}}};
 const link=new HomeAssistantConnection(runtime,{decrypt:async()=> 'test-token'});
 assert.deepEqual(await link.placePanel(panelId,owner.id,revision),{status:'placed'});
 await assert.rejects(link.placePanel(panelId,owner.id,'b'.repeat(64)),/ontwerp.*gewijzigd/);
 assert.equal(requests.filter(row=>row.type==='call_service').length,1);
 assert.deepEqual(requests[2],{id:2,type:'call_service',domain:'buttonplus_studio',service:'deploy_design',
  service_data:{device_id:'right'},return_response:true});
});

test('discovery offers an advertised proxy URL without opening a connection to it',async t=>{
 const net=require('node:net');
 const {once}=require('node:events');
 let connections=0;
 const proxy=net.createServer(socket=>{connections++;socket.destroy();}).listen(0,'127.0.0.1');
 t.after(()=>proxy.close());
 await once(proxy,'listening');
 const url=`https://localhost:${proxy.address().port}`;
 const service={name:'Thuis',port:0,addresses:['192.168.10.2'],txt:{external_url:url,base_url:url,internal_url:'https://user:password@localhost'}};
 const options={browse:async()=>[service]};
 assert.deepEqual(await discoverHomeAssistant([],options),[]);
 assert.deepEqual(await discoverHomeAssistant([],{...options,includeUnverified:true}),[
  {name:'Thuis',url,requiresConfirmation:true},
 ]);
 assert.equal(connections,0);
 for(const invalid of ['http://localhost','https://user:password@localhost',url+'?demo=1',url+'/profile'])
  assert.equal(await verifyHomeAssistantHttps(invalid),false);
 assert.equal(connections,0);
 assert.equal(await verifyHomeAssistantHttps(url),false);
 assert.equal(connections,1);
});

test('discovery falls back to local port 8123 when the advertised address cannot be verified',async()=>{
 const network={address:'192.168.10.5',netmask:'255.255.255.252',prefix:'192.168.10'};
 const url='http://192.168.10.6:8123';
 const proxy='https://ha.example.test:8443';
 const probed=[];
 const results=await discoverHomeAssistant([],{
  includeUnverified:true,
  browse:async()=>[{name:'Thuis',port:0,txt:{external_url:proxy}}],
  getScanNetworks:()=>[
   {address:'203.0.113.5',netmask:network.netmask,prefix:'203.0.113'},
   network,network,
  ],
  checkAddress:async candidate=>{probed.push(candidate);return candidate===url;},
 });
 assert.deepEqual(probed,[url]);
 assert.deepEqual(results,[
  {name:'Thuis',url:proxy,requiresConfirmation:true},
  {name:'Home Assistant',url},
 ]);
});

test('a local HA and an advertised HA do not hide another installation on the same network',async()=>{
 const url='http://127.0.0.1:8123',advertised='http://192.168.10.2:8123',other='http://192.168.10.3:8123';
 const calls=[];
 const results=await discoverHomeAssistant([url],{
  browse:async()=>[{name:'Thuis',port:8123,addresses:['192.168.10.2']}],
  getScanNetworks:()=>[{address:'192.168.10.1',netmask:'255.255.255.248',prefix:'192.168.10'}],
  checkAddress:async candidate=>{calls.push(candidate);return [url,advertised,other].includes(candidate);},
 });
 assert.deepEqual(results,[{name:'Thuis',url:advertised},{name:'Home Assistant',url},{name:'Home Assistant',url:other}]);
 assert.equal(calls.filter(candidate=>candidate===advertised).length,1);
});

test('the fallback caps the local subnet, connection count and port',async()=>{
 const probed=[];
 let active=0,peak=0;
 const results=await discoverHomeAssistant([],{
  browse:async()=>[],
  getScanNetworks:()=>Array.from({length:5},(_,index)=>{
   const prefix=`192.168.${10+index}`;
   return {address:prefix+'.5',netmask:'255.255.0.0',prefix};
  }),
  async checkAddress(url,lookup,timeoutMs){
   assert.equal(timeoutMs,400);
   probed.push(url);
   peak=Math.max(peak,++active);
   await Promise.resolve();
   active--;
   return false;
  },
 });
 assert.deepEqual(results,[]);
 assert.equal(probed.length,4*253);
 assert.equal(peak,48);
 assert.ok(probed.every(url=>/^http:\/\/192\.168\.1[0-3]\.\d+:8123$/.test(url)));
});

test('only an authenticated unknown Studio command points to the integration', async t=>{
 const server=new WebSocketServer({port:0,host:'127.0.0.1'});
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port;
 const runtime={data:{}};
 const connection=new HomeAssistantConnection(runtime,{encrypt:async()=>'encrypted-fixture'});
 let code='unknown_command';
 server.on('connection',ws=>{
  ws.send(JSON.stringify({type:'auth_required'}));
  ws.on('message',data=>{
   const request=JSON.parse(data);
   if(request.type==='auth'){
    ws.send(JSON.stringify({type:request.access_token==='accepted'?'auth_ok':'auth_invalid'}));
    return;
   }
   assert.equal(request.type,'buttonplus_studio/request');
   ws.send(JSON.stringify({type:'result',id:request.id,success:false,error:{code,message:'Unknown command.'}}));
  });
 });
 await assert.rejects(connection.link(url,'rejected'),/Home Assistant refused the access token/);
 await assert.rejects(connection.link(url,'accepted'),/accepted your token.*Button\+ Studio integration.*enabled/);
 code='other_error';
 await assert.rejects(connection.link(url,'accepted'),{message:'Unknown command.'});
 await new Promise(resolve=>server.close(resolve));
 await assert.rejects(connection.link(url,'accepted'),/Could not connect to Home Assistant/);
 assert.equal(runtime.data.homeAssistantConnection,undefined);
});

test('the additional HA search keeps verified HTTPS instead of offering HTTP on the same host',async()=>{
 const url='https://ha.example.test',calls=[];
 const results=await discoverHomeAssistant([],{
  browse:async()=>[{name:'Thuis',port:8123,addresses:['192.168.10.2'],txt:{internal_url:url}}],
  getScanNetworks:()=>[{address:'192.168.10.1',netmask:'255.255.255.252',prefix:'192.168.10'}],
  checkAddress:async candidate=>{calls.push(candidate);return true;},
 });
 assert.deepEqual(results,[{name:'Thuis',url}]);
 assert.deepEqual(calls,[url]);
});
