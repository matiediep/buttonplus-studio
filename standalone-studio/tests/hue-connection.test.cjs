'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const feedback=require('node:fs').readFileSync(require('node:path').join(__dirname,'../vendor/studio/settings/desktop-connection-feedback.js'),'utf8');
const HueConnection=require('../src/hue-connection.cjs');
const {Runtime}=require('../src/runtime.cjs');
const {randomUUID}=require('node:crypto');

/** Exercises the Desktop dispatch boundary without a physical link-button press. */
test('Hue registration stays local, survives offline checks and cannot be redirected',async()=>{
 const id='1234567890abcdef',key=randomUUID(),address='192.168.1.20';
 let encrypted,requests=0,mode='button';
 const runtime={data:{},persist(){assert.ok(!JSON.stringify(this.data).includes(key));}};
 runtime.hue=new HueConnection(runtime,{encrypt:value=>{encrypted=value;return 'wrapped';},decrypt:()=>encrypted},
  async(ip,registration)=>{
   requests++;assert.equal(ip,address);
   if(mode==='button')return {id,result:[{error:{type:101}}]};
   if(mode==='register')return {id,result:[{success:{username:key}}]};
   if(mode==='offline')throw new Error(key);
   assert.equal(registration.key,key);
   return {id,result:{data:[{bridge_id:id}]}};
  });
 const call=(method,suffix='',ip=address)=>Runtime.prototype.dispatchRequest.call(runtime,method,'/desktop/hue'+suffix,{address:ip});
 for(const ip of ['127.0.0.1','169.254.169.254','1.1.1.1','10.1.1.1/path','localhost','172.32.0.1'])
  await assert.rejects(call('POST','/link',ip),/private IPv4/);
 assert.equal(requests,0);
 assert.equal((await call('POST','/link')).pressButton,true);
 assert.deepEqual(runtime.data,{});
 mode='register';
 assert.deepEqual(await call('POST','/link'),{linked:true,connected:true,address});
 await assert.rejects(call('POST','/link'));
 mode='offline';
 assert.deepEqual(await call('GET'),{linked:true,connected:false,address});
 mode='online';
 assert.equal((await call('GET')).connected,true);
 runtime.data.hueConnection.address='10.1.1.2';
 assert.equal((await call('GET')).connected,false);
 assert.equal(requests,4);
 await call('POST','/disconnect');
 assert.deepEqual(runtime.data,{});
});

test('Hue clock uses the last valid zone of the paired Bridge and isolates other panels',async()=>{
 const {hueClock}=require('../src/hue-lights.cjs');
 const {lightRoomId}=require('../vendor/studio/settings/device-pages');
 const id='1234567890abcdef',other='abcdef1234567890',address='192.168.1.20';
 const registration={id,address};
 const runtime={data:{hueConnection:{address,secret:'wrapped'},dateTime:{timeZone:'UTC'}},persist(){writes++;}};
 let writes=0,requests=0,online=true,reported=id,certificate=id,timeZone='Europe/Amsterdam';
 const hue=new HueConnection(runtime,{decrypt:()=>JSON.stringify(registration)},async()=>{
  requests++;
  if(!online)throw new Error('offline');
  return {id:certificate,result:{data:[{bridge_id:reported,time_zone:{time_zone:timeZone}}]}};
 });
 const status=()=>hue.run('GET','/desktop/hue');
 const panel=(bridge='')=>({pages:[{devices:bridge?[{id:lightRoomId('hue-room-'+bridge+'-'+randomUUID())+'|onoff'}]:[]}]});
 const direct=panel(id);
 assert.equal(hueClock(runtime.data,direct).timeZone,'UTC');
 assert.deepEqual((await Promise.all([status(),status()])).map(value=>value.connected),[true,true]);
 assert.equal(requests,1);
 assert.equal(writes,1);
 assert.equal(hueClock(runtime.data,direct).timeZone,'Europe/Amsterdam');
 assert.equal(hueClock(runtime.data,panel(other)).timeZone,'UTC');
 assert.equal(hueClock(runtime.data,panel()).timeZone,'UTC');
 timeZone='Europe/Invalid';
 assert.equal((await status()).connected,true);
 timeZone='America/New_York';
 reported=other;
 assert.equal((await status()).connected,false);
 reported=id;certificate=other;
 assert.equal((await status()).connected,false);
 certificate=id;online=false;
 assert.equal((await status()).connected,false);
 assert.equal(writes,1);
 assert.equal(hueClock(runtime.data,direct).timeZone,'Europe/Amsterdam');
 online=true;
 assert.equal((await status()).connected,true);
 assert.equal(hueClock(runtime.data,direct).timeZone,'America/New_York');
 await hue.run('POST','/desktop/hue/disconnect');
 assert.equal(hueClock(runtime.data,direct).timeZone,'UTC');
});

test('Hue registration rejects concurrent changes and rolls back a failed save',async()=>{
 const runtime={data:{},persist(){throw new Error('disk');}};
 const hue=new HueConnection(runtime,{encrypt:()=> 'wrapped'},async()=>({id:'1234567890abcdef',result:[{success:{username:randomUUID()}}]}));
 const pending=hue.run('POST','/desktop/hue/link','10.0.1.1');
 await assert.rejects(hue.run('POST','/desktop/hue/disconnect'),/busy/);
 await assert.rejects(pending,/unavailable/);
 assert.equal(runtime.data.hueConnection,undefined);
});

test('Hue discovery shares scans, verifies identities, drops duplicates and sends no credentials',async()=>{
 const runtime={data:{},persist(){assert.fail('read only');}};
 const checked=[];
 runtime.hue=new HueConnection(runtime,null,async(address,registration,inspect)=>{
  assert.equal(registration,null);assert.equal(inspect,true);
  checked.push(address);
  if(address.endsWith('.5'))throw new Error('offline');
  const id=address.endsWith('.2')?'1122334455667788':'aabbccddeeff0011';
  return {id,result:{name:address.endsWith('.2')?'Attic':'Kitchen',bridgeid:address.endsWith('.4')?'other':id.toUpperCase(),modelid:'BSB003',other:'omit'}};
 });
 let scans=0;
 runtime.hue.browse=async()=>{scans++;return ['127.0.0.1','::1','8.8.8.8','192.168.1.1','192.168.1.2','192.168.1.1','192.168.1.3','192.168.1.4','192.168.1.5'];};
 const scan=()=>Runtime.prototype.dispatchRequest.call(runtime,'GET','/desktop/hue/discover',{});
 const [first,second]=await Promise.all([scan(),scan()]);
 assert.equal(scans,1);assert.equal(checked.length,5);
 assert.deepEqual(first,second);
 assert.deepEqual(first,[{name:'Attic',address:'192.168.1.2',pro:true},{name:'Kitchen',address:'192.168.1.1',pro:true}]);
 runtime.hue.browse=async()=>{throw new Error('network');};
 await assert.rejects(scan(),/network/);
 for(const address of runtime.hue.recent.keys())runtime.hue.recent.set(address,0);
 runtime.hue.browse=async()=>[];
 assert.deepEqual(await scan(),[]);
});

test('Hue selection fills one result, requires a choice for multiple and respects typing and rescan',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const context={};
 require('node:vm').runInNewContext(source.slice(source.indexOf('function desktopHueSelection'),source.indexOf('async function desktopSearchHue')),context);
 const choose=context.desktopHueSelection;
 const one={address:'192.168.1.1'},two={address:'192.168.1.2'};
 assert.equal(choose([],''),'');
 assert.equal(choose([one],''),one.address);
 assert.equal(choose([one,two],''),'');
 assert.equal(choose([one,two],'',two.address),two.address);
 assert.equal(choose([one],two.address),two.address);
 assert.equal(choose([two],'',one.address),two.address);
 assert.equal(choose([],'',one.address),'');
});

test('Hue scan retries an empty first browse, verifies recent addresses again and never shows stale results',async()=>{
 const address='192.168.1.23',id='0011223344556677';
 let calls=0,online=true,reads=0;
 const hue=new HueConnection({},null,async(ip,registration,inspect)=>{
  assert.equal(ip,address);assert.equal(registration,null);assert.equal(inspect,true);
  reads++;
  if(!online)throw new Error('offline');
  return {id,result:{bridgeid:id,name:'Bridge'}};
 });
 hue.browse=async()=>++calls===2?[address]:[];
 const scan=()=>hue.run('GET','/desktop/hue/discover');
 assert.equal((await scan())[0]?.address,address);
 assert.equal(calls,2);
 assert.equal((await scan())[0]?.address,address);
 assert.equal(reads,2);
 online=false;
 assert.deepEqual(await scan(),[]);
});

/** Drives the actual Desktop pairing loop with a controllable clock and Bridge responses. */
function pairingDialog(request,clock=Date){
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const dialog=new EventTarget(),timers=new Map(),output={},retry={hidden:true},states=[],updates=[],calls=[];
 const input={value:'192.168.1.83',dataset:{selected:'192.168.1.83'},isConnected:true};
 const classes=new Set();
 dialog.open=true;
 const elements={'#modal':dialog,'#hue-message':output,'[data-action="desktop-hue-retry"]':retry,
  '.hue-device':{classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}}};
 const context={Date:clock,$:selector=>elements[selector],studioT:x=>x,studioError:x=>x,
  desktopSetHueState:status=>{updates.push(status);return status;},desktopHueStatus:status=>states.push(status),
  setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout:fn=>timers.delete(fn),
  api:async(method,route,body)=>{
   assert.equal(method,'POST');assert.equal(route,'/desktop/hue/link');
   calls.push(body.address);return request(calls.length);
  }};
 require('node:vm').runInNewContext(feedback+source.slice(source.indexOf('let desktopHueWait')),context);
 return {dialog,classes,input,retry,states,updates,calls,timers,output,start:()=>context.desktopWaitForHue(input),
  tick(ms){
   assert.equal(timers.size,1);
   const [[fn,delay]]=timers;
   assert.equal(delay,ms);timers.delete(fn);return fn();
  }};
}

test('Hue pulses until the physical button is accepted without a second click',async()=>{
 const ui=pairingDialog(count=>count<3?{pressButton:true}:{linked:true});
 ui.start();assert.ok(ui.classes.has('waiting'));assert.match(ui.output.textContent,/automatically/);
 await ui.tick(0);await ui.tick(2000);await ui.tick(2000);
 assert.equal(ui.states.length,1);assert.equal(ui.calls.length,3);
 assert.equal(ui.classes.size,0);assert.equal(ui.timers.size,0);
});

test('Hue updates the sidebar without reopening a closed dialog after late registration',async()=>{
 let release;
 const ui=pairingDialog(()=>new Promise(resolve=>{release=resolve;}));
 ui.start();
 const pending=ui.tick(0);
 ui.dialog.dispatchEvent(new Event('close'));
 release({linked:true,connected:true});
 await pending;
 assert.equal(ui.updates.length,1);
 assert.equal(ui.updates[0].connected,true);
 assert.equal(ui.states.length,0);
 assert.equal(ui.timers.size,0);
});

test('Hue waits for selection, debounces manual input and stops on failure or dialog close',async()=>{
 const ui=pairingDialog(()=>{throw new Error('offline');});
 ui.input.value='';ui.start();assert.equal(ui.timers.size,0);
 ui.input.value='192.168.1.';ui.start();assert.equal(ui.timers.size,0);
 ui.input.value='192.168.1.2';ui.start();ui.input.value+='4';ui.start();
 await ui.tick(1000);
 assert.deepEqual(ui.calls,['192.168.1.24']);assert.equal(ui.output.textContent,'offline');
 assert.equal(ui.retry.hidden,false);assert.equal(ui.timers.size,0);assert.equal(ui.classes.size,0);
 ui.start();ui.dialog.dispatchEvent(new Event('close'));
 assert.equal(ui.timers.size,0);assert.equal(ui.classes.size,0);
});

test('Hue serializes selection changes and ignores delayed button responses after leaving',async()=>{
 let release;
 const ui=pairingDialog(()=>new Promise(resolve=>{release=resolve;}));
 ui.start();const first=ui.tick(0);
 ui.input.value='192.168.1.42';ui.start();const second=ui.tick(1000);
 assert.equal(ui.calls.length,1);
 release({pressButton:true});await first;
 assert.equal(ui.calls.length,2);
 ui.dialog.dispatchEvent(new Event('close'));
 release({pressButton:true});await second;
 assert.equal(ui.timers.size,0);assert.equal(ui.states.length,0);
});

/** One responsive Bridge must not erase the address of a temporarily unavailable peer. */
test('Hue scan rediscovers a missing peer without displaying an offline result',async()=>{
 const addresses=['192.168.1.2','192.168.1.3'];
 let offline=false;
 const hue=new HueConnection({},null,async address=>{
  if(offline&&address===addresses[1])throw new Error('offline');
  const id=address===addresses[0]?'0011223344556677':'0011223344556688';
  return {id,result:{bridgeid:id}};
 });
 const scan=()=>hue.run('GET','/desktop/hue/discover');
 hue.browse=async()=>addresses;
 assert.equal((await scan()).length,2);
 hue.browse=async()=>addresses.slice(0,1);
 offline=true;
 assert.deepEqual((await scan()).map(item=>item.address),addresses.slice(0,1));
 offline=false;
 assert.deepEqual((await scan()).map(item=>item.address),addresses);
});

/** Exercise the real dropdown handlers with one result and two different models. */
test('Hue dropdown keeps address, model photo and pairing target together',async()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const input={dataset:{},value:'',isConnected:true},found={replaceChildren(select){this.select=select;}};
 const model={parentElement:{classList:{toggle(_,value){model.hidden=value;}}},getAttribute(){return this.src;}};
 const nodes={'#modal':{open:true},'#hue-address':input,'#hue-found':found,'#hue-model':model,
  '[data-action="desktop-hue-search"]':{},'#hue-message':{}};
 const bridges=[{name:'West',address:'10.0.0.2'}];
 let target;
 const context={$:selector=>nodes[selector],api:async()=>bridges,studioT:text=>text,
  desktopStopHueWait(){},desktopWaitForHue(field){target=field.value;},
  document:{createElement(){return {options:[],setAttribute(){},add(option){this.options.push(option);}};}},
  Option:class{constructor(text,value){this.text=text;this.value=value;}}};
 require('node:vm').runInNewContext(feedback+source.slice(source.indexOf('function desktopHueSelection'),source.indexOf('let desktopHueWait')),context);
 await context.desktopSearchHue();
 assert.equal(found.select.value,bridges[0].address);
 assert.equal(found.select.options[1].text,'West · Hue Bridge');
 bridges.push({name:'East',address:'10.0.0.3',pro:true});
 await context.desktopSearchHue();
 assert.equal(found.select.options[2].text,'East · Hue Bridge Pro');
 for(const bridge of [bridges[1],bridges[0]]){
  found.select.value=bridge.address;
  found.select.onchange();
  assert.equal(input.value,bridge.address);
  assert.equal(target,bridge.address);
  assert.equal(model.src,bridge.pro?'hue-bridge-pro.jpg':'hue-bridge.jpg');
  assert.equal(model.hidden,false);
 }
 found.select.value='';
 found.select.onchange();
 assert.equal(model.hidden,true);
 assert.equal(target,'');
 bridges.push({name:'West',address:'10.0.0.4'});
 await context.desktopSearchHue();
 assert.equal(found.select.options[1].text,'10.0.0.2 · West · Hue Bridge');
 assert.equal(found.select.options[3].text,'10.0.0.4 · West · Hue Bridge');
});

/** Exercise sidebar updates, shared status requests and the connected dialog. */
test('Hue sidebar follows the registration and success offers only Continue',async()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const label={},dialog={open:false},connected={linked:true,connected:true,address:'192.168.1.2'};
 let calls=0,reply=connected,poll,shown,shortcut;
 const context={desktopPlatformOrigin:null,studioPoll:callback=>{poll=callback;},studioT:key=>key,esc:text=>text,
  controllerConnectionStatus:status=>status.connected?'Connected':'Disconnected',
  $:selector=>selector==='#modal'?dialog:label,modal:(...args)=>{shown=args;},
  api:async(method,route)=>{
   assert.equal(method,'GET');assert.equal(route,'/desktop/hue');calls++;return reply;
  }};
 require('node:vm').runInNewContext(feedback+source.slice(source.indexOf('let desktopHueState'),source.indexOf('function desktopHueSelection')),context);
 context.compactSettings=()=>false;
 context.desktopHueShortcut({querySelector:()=>({querySelector:()=>null,insertAdjacentHTML:(_,html)=>{shortcut=html;}})});
 assert.match(shortcut,/Philips Hue/);
 context.compactSettings=()=>true;
 let mobileShortcut;
 context.document={querySelector:selector=>selector==='.controller-connection-cards'?
  {querySelector:()=>null,insertAdjacentHTML:(_,html)=>{mobileShortcut=html;}}:null};
 context.desktopHueShortcut({});
 assert.equal(mobileShortcut,shortcut);
 await context.desktopCheckHue();
 assert.equal(calls,1);
 assert.equal(label.textContent,'Connected');
 context.desktopHueStatus(connected);
 assert.match(shown[3],/Verder/);
 assert.equal(shown[3].match(/<button/g).length,1);
 reply={linked:true,connected:false};
 poll();await context.desktopCheckHue();
 assert.equal(calls,2);
 assert.equal(label.textContent,'Disconnected');
 context.desktopSetHueState({linked:false});
 poll();assert.equal(calls,2);
});

/** Enforce the Bridge and lamp identity even when a design is restored on another computer. */
test('Hue controls address only advertised lights and apply supported levels, colors and white',()=>{
 const {isHueSource,lightCatalogue,lightUpdate}=require('../src/hue-lights.cjs');
 const id=randomUUID(),bridge='1234567890abcdef';
 const inventory=lightCatalogue(bridge,[{id:'../other',type:'light',on:{on:true}},
  {id,type:'light',on:{on:true},metadata:{name:'Spot'},dimming:{brightness:99},
   color_temperature:{mirek:250,mirek_schema:{mirek_minimum:153,mirek_maximum:500}},
   color:{xy:{x:0.4,y:0.35}}}]);
 assert.equal(inventory.devices.length,1);
 const target=inventory.devices[0].id;
 for(const source of inventory.values.keys())assert.ok(isHueSource(source));
 assert.deepEqual(lightUpdate(inventory,'adjust|'+target+'|dim|5').body.dimming,{brightness:100});
 assert.ok(lightUpdate(inventory,'adjust|'+target+'|light_temperature|-0.05').body.color_temperature.mirek>250);
 for(const key of ['light_hue','light_saturation']){
  const {x,y}=lightUpdate(inventory,'adjust|'+target+'|'+key+'|0.05').body.color.xy;
  assert.ok(x>0&&y>0&&x+y<=1);
 }
 assert.throws(()=>lightUpdate(inventory,'toggle|'+target.replace(bridge,'0000000000000000')+'|onoff'));
 assert.throws(()=>lightUpdate(inventory,'adjust|'+target+'|dim|100'));
 assert.throws(()=>lightUpdate(inventory,'off|'+target+'|onoff|other'));
});

/** Avoid polling once the last physical panel has released its bindings. */
test('Hue shares a single inventory request and releases the refresh timer',async()=>{
 const id='1234567890abcdef',address='192.168.1.3';
 let reads=0;
 const hue=new HueConnection({data:{hueConnection:{address}}},{decrypt:()=>JSON.stringify({id,address})},
  async()=>{reads++;return {id,result:{data:[]}};});
 const a=hue.subscribe(()=>{}),timer=hue.timer,b=hue.subscribe(()=>{});
 await Promise.all([hue.lights(),hue.lights()]);
 assert.equal(reads,1);
 a.destroy();assert.equal(hue.timer,timer);
 b.destroy();assert.equal(hue.timer,null);
});

/** Continue sends one placement for the inspected identity, with no second placement action. */
test('Hue Continue retains the panel code without a second field, count or confirmation',async()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../vendor/studio/settings/desktop-ui.js'),'utf8');
 const candidate={name:'Hal',id:'112233',mac:'aa:bb:cc:11:22:33',address:'192.168.1.23',controller:{kind:'homey'}};
 const dialog=new EventTarget(),calls=[];
 dialog.open=true;
 const next={isConnected:true,disabled:false,dataset:{desktopPair:'1'},hasAttribute:name=>name==='data-hue-starter'};
 const nodes={'#modal':dialog,'[data-hue-starter]':next,'#desktop-pair-result':{},'#desktop-physical-name':{value:'Hal'},'#desktop-panel-code':{value:'7K3PX'}};
 let click,shown;
 const context={document:{addEventListener:(_,handler)=>{click=handler;}},$:selector=>nodes[selector],
  location:{protocol:'file:'},desktopCandidates:[{},candidate],desktopPairBusy:false,desktopNetwork:'192.168.1.10',desktopPairingInstruction:()=>'',studioT:key=>key,
  esc:text=>text,modal:(...args)=>{shown=args;},designRevision:1,lastSavedRevision:1,configuration:{homeyConnection:{}},
  api:async(method,route,body)=>{
   assert.equal(method,'POST');assert.equal(route,'/desktop/pair');if(body.weather){assert.equal(body.weather.controller,'desktop');return {name:'Stored'};}calls.push(body);
   return body.prepareHue?{lightCount:2}:{state:{panels:[candidate]},starterPlaced:true};
  }};
 const vm=require('node:vm');
 vm.runInNewContext(feedback+source.slice(source.indexOf('let desktopPlatformOrigin;'),source.indexOf('firmwareConfigurationView=function',source.indexOf('let desktopPlatformOrigin;')))+
 source.slice(source.indexOf('function desktopHuePanel'),source.indexOf('function desktopHueSelection')),context);
 context.desktopRememberPlatform({dataset:{platformIndex:'1',action:'desktop-hue'}});
 await context.desktopHueStatus({connected:true,linked:true,address:'192.168.1.83'});
 delete nodes['#desktop-panel-code'];
 delete nodes['#desktop-physical-name'];
 assert.equal(calls.length,0);
 assert.doesNotMatch(shown[2],/input|CONFIG|Hue lights|Continue replaces|7K3PX/);
 assert.match(shown[3],/Verder/);assert.doesNotMatch(shown[2]+shown[3],/checkbox|desktop-hue-forget|desktop-pair-back/);
 assert.equal(next.disabled,false);
 await click({target:{closest:()=>next},stopImmediatePropagation(){}});
 assert.equal(calls.length,1);
 assert.equal(calls[0].code,'7K3PX');
 assert.equal(calls[0].starter,'hue');assert.equal(calls[0].expectedId,candidate.id);
 assert.equal(calls[0].expectedMac,candidate.mac);assert.equal(calls[0].expectedController,'homey');
 assert.match(shown[2],/Paneel gekoppeld/);
});

test('only local Desktop starters can request a town, including when Homey is connected',async()=>{
 const source=require('node:fs').readFileSync(require.resolve('../vendor/studio/settings/desktop-ui.js'),'utf8');
 const vm=require('node:vm');
 const requests=[];
 const context={location:{protocol:'file:'},configuration:{homeyConnection:{}},api:async(method,path,body)=>{
  requests.push([method,path,body.weather.controller,body.weather.action]);
  return {name:'Stored'};
 }};
 vm.runInNewContext(source.slice(source.indexOf('async function chooseDesktopStarterHome'),source.indexOf('/** Drops the temporary')),context);
 for(const controller of ['homey','home-assistant'])await context.chooseDesktopStarterHome(controller);
 context.location.protocol='https:';
 await context.chooseDesktopStarterHome('desktop');
 assert.deepEqual(requests,[]);
 context.location.protocol='file:';
 assert.equal((await context.chooseDesktopStarterHome('desktop')).name,'Stored');
 assert.deepEqual(requests,[['POST','/desktop/pair','desktop','home']]);
});

/** Exercise the local editor catalogue with multiple lights per owner and independent live polling. */
test('Hue rooms filter by device owner, including empty rooms and unassigned lights',async()=>{
 const preview=require('../src/local-preview.cjs');
 const id='1234567890abcdef',address='192.168.1.3',owner=randomUUID(),room=randomUUID(),empty=randomUUID();
 const runtime={data:{hueConnection:{address}},editorCatalogue:()=>({devices:[{id:'weather'}],zones:[]})};
 const lights=[owner,owner,randomUUID()].map(rid=>({type:'light',id:randomUUID(),on:{on:true},
  metadata:{name:'Spot'},owner:{rid,rtype:'device'}}));
 const rooms=[{id:room,type:'room',metadata:{name:' Schuur '},children:[{rid:owner,rtype:'device'}]},
  {id:empty,type:'room',metadata:{name:'Gang'},children:[{rid:lights[2].owner.rid,rtype:'scene'}]},
  {id:randomUUID(),type:'zone',metadata:{name:'Andere groep'}},null];
 let reads=0,roomReads=0,offline=false;
 const hue=runtime.hue=new HueConnection(runtime,{decrypt:()=>JSON.stringify({id,address})},
  async(ip,registration,inspect,resource)=>{
   if(resource==='device')return {id,result:{data:[]}};
   if(resource==='room'){
    roomReads++;
    if(offline)throw new Error('Offline');
    return {id,result:{data:rooms}};
   }
   reads++;
   return {id,result:{data:lights}};
  });
 const [catalog,,live]=await Promise.all([preview.catalogue(runtime),preview.catalogue(runtime),hue.lights()]);
 assert.equal(reads,1);
 assert.equal(roomReads,1);
 assert.deepEqual(catalog.zones,[{id:'hue-room:'+room,name:'Schuur'},{id:'hue-room:'+empty,name:'Gang'}]);
 assert.deepEqual(catalog.devices.map(d=>d.zone),[undefined,'hue-room:'+room,'hue-room:'+room,null]);
 assert.equal(live.devices[0].zone,undefined);
 assert.ok(!JSON.stringify(catalog).includes(owner));
 await preview.values({...runtime,weather:{readSources:async()=>new Map()}},[live.devices[0].id+'|onoff']);
 assert.equal(roomReads,1);
 offline=true;
 const fallback=await preview.catalogue(runtime);
 assert.equal(fallback.devices.length,4);
 assert.deepEqual(fallback.zones,[]);
 offline=false;
 rooms[0].metadata.name='Berging';
 assert.equal((await preview.catalogue(runtime)).zones[0].name,'Berging');
});

/** Prevent a late room response from adding data after the Bridge is disconnected. */
test('Hue editor drops both inventories if the connection changes while fetching rooms',async()=>{
 const id='1234567890abcdef',address='192.168.1.3';
 const runtime={data:{hueConnection:{address}}};
 let finish;
 const hue=new HueConnection(runtime,{decrypt:()=>JSON.stringify({id,address})},
  async(ip,registration,inspect,resource)=>{
   if(resource==='room')await new Promise(resolve=>{finish=resolve;});
   return {id,result:{data:[]}};
  });
 const pending=hue.editorCatalogue();
 await new Promise(resolve=>setImmediate(resolve));
 delete runtime.data.hueConnection;
 finish();
 await assert.rejects(pending,/unavailable/);
});

/** A non-dimmable lamp stays a lamp even when the owner chose a plug icon. */
test('Hue classifies only smart plugs and does not request products for live readings',async()=>{
 const id='1234567890abcdef',address='192.168.1.3';
 const runtime={data:{hueConnection:{address}}};
 const devices=['plug','classic_bulb'].map(product_archetype=>({
  id:randomUUID(),type:'device',product_data:{product_archetype},
 }));
 const lights=devices.map(device=>({id:randomUUID(),type:'light',on:{on:false},
  owner:{rtype:'device',rid:device.id},metadata:{name:'Bureau',archetype:'plug'}}));
 let products=0;
 const hue=new HueConnection(runtime,{decrypt:()=>JSON.stringify({id,address})},
  async(ip,registration,inspect,resource)=>{
   if(resource==='device')products++;
   return {id,result:{data:resource==='device'?devices:resource==='room'?[]:lights}};
  });
 const [catalog]=await Promise.all([hue.editorCatalogue(),hue.editorCatalogue()]);
 assert.equal(products,1);
 assert.equal(catalog.devices[0].class,'socket');
 assert.deepEqual(catalog.devices[0].capabilities.map(c=>c.id),['onoff']);
 assert.equal(catalog.devices[1].class,undefined);
 await hue.lights();
 assert.equal(products,1);
});

test('Hue adds a reminder only while the bridge confirms that it is waiting',async()=>{
 let time=0;
 const ui=pairingDialog(()=>({pressButton:true}),{now:()=>time});
 ui.start();
 await ui.tick(0);
 assert.match(ui.output.className,/progress/);
 assert.doesNotMatch(ui.output.textContent,/Still waiting/);
 time=20000;
 await ui.tick(2000);
 assert.match(ui.output.textContent,/Still waiting.*right Bridge/);
 assert.equal(ui.calls.length,2);
 ui.dialog.dispatchEvent(new Event('close'));
 assert.equal(ui.timers.size,0);
});

test('Hue retry clears the previous warning before polling again',async()=>{
 const ui=pairingDialog(()=>{throw new Error('Hue Bridge unavailable');});
 ui.start();
 await ui.tick(0);
 assert.match(ui.output.className,/error/);
 assert.match(ui.output.textContent,/local network/);
 ui.start();
 assert.match(ui.output.className,/progress/);
 assert.equal(ui.retry.hidden,true);
});
