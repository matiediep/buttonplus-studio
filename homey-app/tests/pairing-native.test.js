'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),loader=fs.readFileSync(path.join(root,'drivers/panel_hardware/pair/list_devices.html'),'utf8');
// The selection branch comes from Homey's standard template, with its default multi-select mode.
const native=`<style>/* Homey styles */</style><div id="$HY_TMPL_ID">Homey tiles</div><script>
function initialSelection(device,singular,devices){let selected=false;if (!singular || (singular && devices.length === 1)) { selected=true; } return selected;}
</script>`;
async function transform(template=native){let result,error;
 const Homey={constructor:{getFile:async url=>{assert.equal(url,'/pair/templates/list_devices.html');return template;}},__:key=>key,error:e=>{error=e;}};
 await vm.runInNewContext(loader.match(/<script>([\s\S]*)<\/script>/)[1],{Homey,Date,$:selector=>{assert.equal(selector,'#homey-standard-device-list');return {html:value=>{result=value;}};}});
 return {result,error};
}
test('the pairing view reuses native Homey markup and changes only the initial manual selection',async()=>{
 const {result,error}=await transform();assert.equal(error,undefined);assert.match(result,/Homey tiles/);assert.match(result,/Homey styles/);
 const context={};vm.createContext(context);vm.runInContext(result.match(/<script>([\s\S]*)<\/script>/)[1],context);
 for(const ids of [['manual_connection'],['one','manual_connection'],['one','two','manual_connection']]){
  context.devices=ids.map(id=>({data:{id}}));
  for(const device of context.devices){context.device=device;assert.equal(vm.runInContext('initialSelection(device,false,devices)',context),device.data.id!=='manual_connection');}
 }
 const manifest=require('../drivers/panel_hardware/driver.compose.json');assert.equal(manifest.pair[0].navigation.next,'my_connect');assert.notEqual(manifest.pair[0].options?.singular,true);
});
test('an incompatible native template fails visibly instead of silently selecting manual connection',async()=>{
 const {result,error}=await transform('<div>Incompatible template</div>');assert.equal(result,undefined);assert.match(error.message,/selectionError/);
});
test('continuing without a selection returns to the device tiles and never creates a device',async()=>{
 const html=fs.readFileSync(path.join(root,'drivers/panel_hardware/pair/my_connect.html'),'utf8'),elements=new Map();let returned=false,created=false;
 const element=id=>{if(!elements.has(id))elements.set(id,{hidden:true,addEventListener(){}});return elements.get(id);};
 const Homey={__:key=>key,setTitle(){},emit:async()=>[],showView:id=>{assert.equal(id,'list_devices');returned=true;},createDevice:async()=>{created=true;}};
 vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1],{Homey,document:{getElementById:element}});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(returned,true);assert.equal(created,false);assert.equal(element('connection').hidden,true);
});
test('returning to the list and continuing again does not redeclare pairing scripts or block device creation',async()=>{
 const html=fs.readFileSync(path.join(root,'drivers/panel_hardware/pair/my_connect.html'),'utf8'),script=html.match(/<script>([\s\S]*)<\/script>/)[1],elements=new Map();let selected=[],created=0;
 const element=id=>{if(!elements.has(id))elements.set(id,{hidden:true,addEventListener(){}});return elements.get(id);};
 const Homey={__:key=>key,setTitle(){},emit:async()=>selected,showView(){},done(){},createDevice:async()=>{created++;}};
 const context={Homey,document:{getElementById:element}};vm.createContext(context);
 vm.runInContext(script,context);await new Promise(resolve=>setImmediate(resolve));
 selected=[{name:'Panel 1',data:{id:'panel'}}];vm.runInContext(script,context);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(created,1);assert.equal(element('connection').hidden,true);
});
test('native pairing headings, loading and selection controls resolve in Dutch, English and French',async()=>{
 const keys=['title','subtitle','loading','subtitle-singular','nonew','select_all','deselect_all'];
 const template=native.replace('</script>',keys.map(key=>`Homey.__('__tmpl.list_devices.${key}');`).join('\n')+'</script>');
 const {result,error}=await transform(template);assert.equal(error,undefined);assert.doesNotMatch(result,/__tmpl\.list_devices/);
 for(const language of ['nl','en','fr']){
  const strings=require('../locales/'+language+'.json'),seen=[];
  const Homey={__:key=>{const text=key.split('.').reduce((value,part)=>value?.[part],strings);assert.equal(typeof text,'string',language+': '+key);assert(!text.startsWith('_'));seen.push(text);return text;}};
  vm.runInNewContext(result.match(/<script>([\s\S]*)<\/script>/)[1],{Homey});assert.equal(seen.length,keys.length);
 }
});

test('Desktop handover waits for selection while verified USB registers the device automatically',async t=>{
 const Module=require('node:module');
 const original=Module._load;
 const address='192.0.2.21',mac='aa:bb:cc:12:34:56',id='123456';
 const calls=[],devices=[],handovers=new Map();
 Module._load=function(name,...args){
  if(name==='homey')return {Driver:class {}};
  if(name==='../../lib/native/PanelPairing')return {
   ...original.call(this,name,...args),
   pairingIdentity:async(candidate)=>{
    if(candidate!==address)throw new Error('No pairing endpoint');
    return {id,mac,state:'ready'};
   },
  };
  return original.call(this,name,...args);
 };
 try{
  const Driver=require('../drivers/panel_hardware/driver');
  const Bridge=require('../lib/StudioDesktopBridge');
  const driver=new Driver();
  driver.getDevices=()=>devices;
  const settings=new Map([['studioDesktopClients',[{token:'approved-desktop'}]]]);
  driver.homey={
   settings,drivers:{getDriver(driverId){assert.equal(driverId,'panel_hardware');return driver;}},
   app:{
    ready:Promise.resolve(),
    studio:{
     desktopHandover:panelId=>handovers.get(panelId),
     rememberDesktopHandover:(panelId,record)=>handovers.set(panelId,record),
    },
    runtime:{async pairPanel(panelAddress,code,verify){
     assert.equal(panelAddress,address);
     assert.equal(code,'ABCDE');
     calls.push('pair');
     await verify({id,mac});
     return {info:{id,mac,firmware:'0.3.223',connectors:[]}};
    }},
   },
  };
  driver.homey.app.runtime.localAddress='192.0.2.1';
  assert.deepEqual(await driver.discoverPairingPanels(),[{id,address,mac}]);
  assert.equal(driver.homey.discovery,undefined);
  delete driver.homey.app.runtime.localAddress;
  const bridge=new Bridge({homey:driver.homey,app:driver.homey.app},{address:'192.0.2.1'});
  const design={mode:'starter',fingerprint:'a'.repeat(64),saved:{panels:[{id}]}};
  const request={token:'approved-desktop',method:'POST',route:'/studio/panel/handover',
   payload:{address,mac,code:'ABCDE',designToken:'12345678',design}};
  await assert.rejects(bridge.request({...request,token:'unknown'}),/opnieuw toegang/);
  await assert.rejects(bridge.request({...request,payload:{...request.payload,mac:'00:11:22:12:34:56'}}),/niet klaar/);
  assert.deepEqual(await bridge.request(request),{id,confirmationRequired:true});
  assert.deepEqual(calls,[]);
  assert.deepEqual(devices,[]);

  const handlers=new Map();
  await driver.onPair({setHandler:(name,handler)=>handlers.set(name,handler)});
  const [offer]=await handlers.get('list_devices')();
  assert.deepEqual(offer,{name:'Button+ 123456 · Button+ Studio Desktop',data:{id:'desktop-123456'}});
  await assert.rejects(async()=>handlers.get('desktop_connection')(offer.data),/koppellijst/);
  await handlers.get('list_devices_selection')([offer]);
  await handlers.get('desktop_connection')(offer.data);
  await new Promise(resolve=>setImmediate(resolve));
  const {pending,device,error}=await handlers.get('desktop_connection_status')(offer.data);
  assert.equal(error,undefined);
  assert.equal(pending,false);
  assert.equal(device.data.id,id);
  assert.equal(device.settings.mac,mac);
  assert.deepEqual(handovers.get(id),{mac,designToken:'12345678',design,newDevice:true});
  assert.deepEqual(calls,['pair']);
  assert.deepEqual(devices,[]);
  assert.equal(typeof driver.onRepair,'function');

  // A first USB install uses the same verified identity without user interaction.
  handovers.clear();
  const sessions=[];
  driver.manifest={id:'panel_hardware'};
  driver.homey.manifest={id:'nl.tielemanbeheer.buttonplus.studio'};
  const base='/manager/drivers/pairsession';
  let denied=false,issued=0;
  const server=require('node:http').createServer(async(req,res)=>{
   const path=req.url.slice(4);
   assert.equal(req.headers.authorization,'Bearer fixture');
   sessions.push(req.method==='DELETE'?'delete '+path:path);
   if(req.method==='DELETE'){res.writeHead(204).end();return;}
   let raw='';
   for await(const chunk of req)raw+=chunk;
   const body=JSON.parse(raw);
   if(path===base){
    assert.deepEqual(body,{type:'pair',driverId:'homey:app:nl.tielemanbeheer.buttonplus.studio:panel_hardware'});
    if(denied){res.writeHead(403).end(JSON.stringify({message:'Missing Scopes'}));return;}
    res.end(JSON.stringify({id:'usb'}));return;
   }
   assert.equal(body.settings.mac,mac);
   assert.equal(body.data.id,id);
   assert(!raw.includes('ABCDE'));
   res.end('{}');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  driver.homey.api={
   getLocalUrl:async()=>`http://127.0.0.1:${server.address().port}`,
   getOwnerApiToken:async()=>{issued++;return 'fixture';},
  };
  const usb={...request,route:'/studio/panel/install-from-usb',payload:{address,mac,code:'ABCDE',unpaired:true}};
  await assert.rejects(bridge.request({...usb,payload:{...usb.payload,mac:'00:11:22:12:34:56'}}),/niet klaar/);
  assert.deepEqual(sessions,[]);
  assert.deepEqual(await bridge.request(usb),{id});
  assert.deepEqual(sessions,[base,base+'/usb/device','delete '+base+'/usb']);
  assert.equal(driver.desktopOffers.has(id),false);
  assert.equal(issued,1);
  denied=true;
  assert.deepEqual(await bridge.request(usb),{id,confirmationRequired:true});
  assert.equal(driver.desktopOffers.get(id).verifiedUnpairedUsb,true);
  assert.equal((await driver.acceptDesktopPanel(id)).data.id,id);
  assert.deepEqual(sessions.splice(3),[base]);
  denied=false;
  driver.homey.app.runtime.pairPanel=async()=>{throw new Error('pairing failed');};
  await assert.rejects(bridge.request(usb),/pairing failed/);
  assert.deepEqual(sessions.slice(3),[base,'delete '+base+'/usb']);
 }finally{Module._load=original;}
});

test('new-panel verification accepts only a closed command port',async()=>{
 const {confirmUnpaired}=require('../lib/native/PanelPairing');
 const closed=async()=>{throw Object.assign(new Error('refused'),{code:'ECONNREFUSED'});};
 const timeout=async()=>{throw Object.assign(new Error('timeout'),{code:'ETIMEDOUT'});};
 assert.equal(await confirmUnpaired('192.0.2.21',closed),true);
 assert.equal(await confirmUnpaired('192.0.2.21',timeout),false);
 assert.equal(await confirmUnpaired('192.0.2.21',async()=>({status:200})),false);
});

test('only an authenticated Studio peer can grant scoped runtime control of a Homey panel', async () => {
  const Bridge = require('../lib/StudioDesktopBridge');
  const panelId = '12abcd';
  const token = 'a'.repeat(64);
  const key = 'b'.repeat(64);
  const sent = [];
  const settings = {get(name) {
    if (name === 'studioPanelWorkspacePeers') return {assistant: {id: 'assistant', inboundKey: token}};
  }};
  const panelHttp = {
    pairing: id => id === panelId ? {address: '192.168.1.20'} : undefined,
    selected: id => id === panelId,
    send: async (id, route, payload) => sent.push([id, route, payload.toString('hex')]),
  };
  const bridge = new Bridge({
    homey: {settings},
    app: {runtime: {panelHttp: () => panelHttp}},
    devices: () => [{nativeId: panelId, getAvailable: () => true}],
  }, {});
  const request = {token, method: 'POST', route: '/studio/controller/panel-control-grant', payload: {panelId, key}};
  await assert.rejects(bridge.request({...request, token: 'c'.repeat(64)}), {statusCode: 401});
  await assert.rejects(bridge.request({...request, payload: {panelId: 'abcdef', key}}), /Homey gekoppeld/);
  assert.deepEqual(await bridge.request(request), {address: '192.168.1.20', lifetime: 900});
  assert.deepEqual(sent, [[panelId, 'core/control/grant', key]]);
});
