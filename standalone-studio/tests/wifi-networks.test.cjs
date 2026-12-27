'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../src/wifi-networks.cjs'),'utf8');

function macScanner(t,states,requestStarted=()=>true){
 const responses=states.values();
 const wifi={
  authorization:t.mock.fn(()=>responses.next().value),
  requestAuthorization:t.mock.fn(requestStarted),
  scan:t.mock.fn(async()=>JSON.stringify({nearby:['Office','Lab','Office'],current:['Office']}))
 };
 const module={exports:{}};
 const resourcesPath='/test/Contents/Resources';
 const binding=path.join(resourcesPath,'..','MacOS','wifi-networks.node');
 vm.runInNewContext(source,{
  module,
  require:name=>{
   if(name===binding)return wifi;
   if(name==='node:timers/promises')return {setTimeout:async()=>{}};
   return require(name);
  },
  process:{platform:'darwin',resourcesPath},
  Buffer
 });
 return {wifi,scan:module.exports.createWifiScanner(true)};
}

test('granted macOS access scans again in a new session without requesting permission',async t=>{
 for(let launch=0;launch<2;launch++){
  const {wifi,scan}=macScanner(t,['authorized','authorized']);
  const result=await scan();
  assert.deepEqual([...result.networks],['Office','Lab']);
  assert.equal(result.connected,'Office');
  assert.equal(wifi.requestAuthorization.mock.callCount(),0);
 }
});

test('opening Wi-Fi setup observes revoked access before using the startup result',async t=>{
 const {wifi,scan}=macScanner(t,['authorized','authorized','required','required']);
 assert.equal((await scan()).locationRequired,false);
 const revoked=await scan();
 assert.equal(revoked.locationRequired,true);
 assert.equal(revoked.networks.length,0);
 assert.equal(wifi.scan.mock.callCount(),1);
 assert.equal(wifi.requestAuthorization.mock.callCount(),0);
});

test('undetermined access can be requested at startup',async t=>{
 const {wifi,scan}=macScanner(t,['undetermined','undetermined','authorized','authorized']);
 assert.equal((await scan()).connected,'Office');
 assert.equal(wifi.requestAuthorization.mock.callCount(),1);
});

test('startup waits for the Mac app to come to the foreground before requesting access',async t=>{
 const foreground=[false,true].values();
 const {wifi,scan}=macScanner(t,['undetermined','undetermined','undetermined','authorized','authorized'],()=>foreground.next().value);
 assert.equal((await scan()).connected,'Office');
 assert.equal(wifi.requestAuthorization.mock.callCount(),2);
 assert.equal(wifi.scan.mock.callCount(),1);
});

test('the wizard shares a pending startup scan and reuses the result until explicitly refreshed',async t=>{
 const {wifi,scan}=macScanner(t,Array(5).fill('authorized'));
 const startup=scan();
 assert.equal(scan(),startup);
 const results=await startup;
 assert.equal(await scan(),results);
 assert.equal(wifi.scan.mock.callCount(),1);
 await scan(true);
 assert.equal(wifi.scan.mock.callCount(),2);
});

test('access revoked during the scan hides the Wi-Fi names',async t=>{
 const {wifi,scan}=macScanner(t,['authorized','required']);
 const result=await scan();
 assert.equal(wifi.scan.mock.callCount(),1);
 assert.equal(result.locationRequired,true);
 assert.equal(result.networks.length,0);
});

/** Run the Desktop wizard against controlled permission results without changing host settings. */
function wifiWizard(platform='MacIntel'){
 const source=fs.readFileSync(require.resolve('../vendor/studio/settings/desktop-firmware-ui.js'),'utf8');
 const listeners={},results=[],calls=[],events={};
 let timer;
 const nodes={};
 const node=id=>nodes[id]??={hidden:true,isConnected:true,dataset:{},value:'',options:['placeholder'],
  replaceChildren(first){this.options=[first];},append(...rows){this.options.push(...rows);},
  addEventListener(name,fn){events[name]=fn;}};
 const get=suffix=>node('#desktop-usb-'+suffix);
 node('#modal').open=true;
 get('setup').contains=()=>!get('setup').hidden;
 const context={document:{addEventListener(){}},window:{
  addEventListener(name,fn){listeners[name]=fn;},removeEventListener(name){delete listeners[name];},
  desktopStudio:{async usbWifiNetworks(refresh){calls.push(refresh);return results.shift();},
   async request(...args){calls.push(args);}}},
  setTimeout(fn){timer=fn;return fn;},clearTimeout(){timer=null;},navigator:{platform},
  $:node,studioT:s=>s,esc:s=>s,modal(){},desktopUsbDialog(){},firmwareConfigurationView(){},
  desktopUsbTransitionSummary:()=>'',StudioUsb:{isBusy:()=>false},
  Option:class{constructor(name){this.value=name;}}};
 vm.runInNewContext(source,context);
 return {get,context,calls,results,listeners,events,tick:()=>timer?.(),pending:()=>!!timer};
}

test('denied access hides the empty selector, opens only the settings route and resumes without replacing typed input',async()=>{
 const w=wifiWizard();
 const {get,context,results,calls}=w;
 results.push({networks:[],locationRequired:true});
 context.desktopUsbDialog(null,'install','homey');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(get('location').hidden,false);
 assert.equal(get('wifi-choice').hidden,true);
 assert.equal(get('wifi-rescan').hidden,true);
 assert.ok(w.pending());
 await context.openDesktopWifiSettings({nextElementSibling:{}});
 assert.deepEqual(calls[1],['POST','/desktop/wifi/open-location-settings']);
 get('setup').hidden=false;
 get('wifi').checked=true;
 get('wifi-ssid').value='Manual';
 results.push({networks:['Office','Lab'],connected:'Office',locationRequired:false});
 w.tick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(get('wifi-choice').hidden,false);
 assert.equal(get('location').hidden,true);
 assert.equal(get('wifi-networks').options.length,3);
 assert.equal(get('wifi-ssid').value,'Manual');
 assert.equal(w.pending(),false);
 assert.equal(w.listeners.focus,undefined);
 assert.equal(calls.at(-1),true);
});

test('return from Windows settings refreshes once and keeps manual entry for an empty scan',async()=>{
 const w=wifiWizard('Win32');
 w.results.push({locationRequired:true,networks:[]},{locationRequired:false,networks:[]});
 await w.context.loadDesktopUsbWifiNetworks();
 assert.equal(w.pending(),false);
 w.listeners.focus();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(w.calls,[false,true]);
 assert.equal(w.get('location').hidden,true);
 assert.equal(w.get('wifi-choice').hidden,true);
 assert.equal(w.get('wifi-rescan').hidden,false);
 assert.match(w.get('wifi-status').textContent,/Enter the network name/);
});

test('closing the USB wizard releases the timer and the focus listener',async()=>{
 const w=wifiWizard();
 w.results.push({locationRequired:true,networks:[]});
 w.context.desktopUsbDialog(null,'install','homey');
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(w.pending());
 w.events.close();
 assert.equal(w.pending(),false);
 assert.equal(w.listeners.focus,undefined);
});

test('a late permission response cannot restart scans after Wi-Fi setup is disabled',async()=>{
 const w=wifiWizard();
 w.get('setup').hidden=false;
 w.get('wifi').checked=true;
 w.results.push({locationRequired:true,networks:[]});
 const loading=w.context.loadDesktopUsbWifiNetworks();
 w.get('wifi').checked=false;
 await loading;
 assert.equal(w.pending(),false);
 assert.equal(w.listeners.focus,undefined);
});

test('USB CSS keeps hidden network controls out of the layout despite the shared field display rule',()=>{
 const css=fs.readFileSync(require.resolve('../vendor/studio/settings/desktop.css'),'utf8');
 assert.match(css,/#modal :is\(#desktop-usb-wifi-choice,[^)]*\)\[hidden\]\{display:none\}/);
});
