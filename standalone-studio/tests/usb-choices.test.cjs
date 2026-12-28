'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/../vendor/studio/settings/desktop-firmware-ui.js','utf8');
/** Exercise the actual chooser and return path without starting USB hardware. */
function setup(homey,assistant={}){
 const dialog={open:true,addEventListener(){}},grid={isConnected:true},calls=[];
 const context={controllerConnections:{},controllerConnectionIcon:()=>'',esc:x=>x,studioT:x=>x,
  configuration:{homeyConnection:homey},api:async()=>assistant,$:id=>id==='#modal'?dialog:grid,
  desktopClearPlatformOrigin(){context.desktopPlatformOrigin=null;},
  modal:(_,__,body)=>{context.body=body;},desktopUsbDialog:(...args)=>calls.push(args),
  showDesktopHomeyConnection:()=>calls.push('homey'),showHomeAssistantConnection:()=>calls.push('home-assistant'),
  desktopHueDialog:()=>calls.push('hue'),desktopUsbSession:null};
 vm.runInNewContext(source.slice(source.indexOf('function chooseDesktopUsbController'),source.indexOf('desktopUsbDialog=function')),context);
 const candidate={name:'Panel'};
 context.chooseDesktopUsbController(candidate);
 return {context,calls,dialog,candidate,select:usbChoice=>grid.onclick({target:{closest:()=>({dataset:{usbChoice}})}})};
}
test('all four choices are equal buttons even without connections',async()=>{
 const {context,select,calls,candidate}=setup();
 assert.deepEqual([...context.body.matchAll(/data-usb-choice="([^"]+)"/g)].map(m=>m[1]),['homey','home-assistant','hue','desktop']);
 assert.doesNotMatch(context.body,/primary|quiet/);
 await select('desktop');
 assert.deepEqual(calls,[[candidate,'install','desktop']]);
});
for(const target of ['homey','home-assistant','hue']){
 test(target+' offers help then resumes the same USB candidate only once',async()=>{
  const {context,calls,select,candidate}=setup({connected:false});
  await select(target);
  assert.deepEqual(calls,[target]);
  assert.equal(context.resumeDesktopUsb('other'),false);
  assert.equal(context.resumeDesktopUsb(target),true);
  assert.equal(context.resumeDesktopUsb(target),false);
  assert.deepEqual(calls[1],[candidate,'install',target,target==='home-assistant']);
 });
}
test('a late success after closing cannot start USB setup',async()=>{
 const {context,select,dialog}=setup();
 await select('homey');dialog.open=false;
 assert.equal(context.resumeDesktopUsb('homey'),false);
});
test('existing direct links bypass help while inherited HA still needs a direct link',async()=>{
 for(const target of ['homey','home-assistant']){
  const {select,calls}=setup({connected:true},{connected:true,url:'http://ha.local'});
  await select(target);assert.equal(calls[0][2],target);
 }
 const {select,calls}=setup(null,{connected:true,viaHomey:true});
 await select('home-assistant');assert.deepEqual(calls,['home-assistant']);
});
test('Add panel always includes Wi-Fi and pairing even with previous Studio firmware',()=>{
 for(const desktopUsbTarget of ['desktop','hue','homey','home-assistant']){
  const controls={};
  const context={desktopUsbTarget,$:id=>controls[id]??={style:{}},setDesktopUsbWifiPasswordVisible(){}};
  vm.runInNewContext(source.slice(source.indexOf('function showDesktopUsbSetup'),source.indexOf(" const warning=$('#desktop-usb-location')"))+'}',context);
  for(const firstStudioInstall of [true,false]){
   context.showDesktopUsbSetup({mode:'install',firstStudioInstall,reinstall:!firstStudioInstall});
   assert.equal(controls['#desktop-usb-wifi'].checked,true);
   assert.equal(controls['#desktop-usb-wifi'].disabled,true);
   assert.equal(controls['#desktop-usb-pair'].checked,true);
   assert.equal(controls['#desktop-usb-pair'].disabled,true);
  }
 }
});

test('controller handoffs show the next USB step while failed setup remains visible',async()=>{
 for(const [pairing,failed] of [
  [{confirmationRequired:true,homeyConnected:true},false],[{homeyConnected:true},true],
  [{homeAssistant:true},false],[{homeAssistant:true,starterPlaced:true},false],
  [{homeAssistant:true,starterPlaced:false,starterError:'Offline'},true],
 ]){
  const classes=new Set(),label={isConnected:true,classList:{remove:key=>classes.delete(key),add:key=>classes.add(key)}};
  const button={dataset:{action:'firmware-usb-write'}},controls={
   '#desktop-usb-progress':label,'#desktop-usb-setup':{},'#desktop-usb-pair':{checked:true},
   '#desktop-usb-wifi':{checked:false},'#desktop-usb-wifi-password':{},
  };
  let click;
  const context={document:{addEventListener:(_,handler)=>{click=handler;}},$:id=>controls[id],
   desktopUsbMode:'install',desktopUsbTarget:'homey',desktopUsbSession:{},desktopUsbLinkedHomeAssistant:false,
   configuration:{homeyConnection:{}},setDesktopUsbFirmwareDisabled(){},stopDesktopWifiRetry(){},
   studioT:text=>text,studioError:text=>text,setDesktopUsbWifiPasswordVisible(){},
   StudioUsb:{isBusy:()=>false,install:async()=>({success:true,status:'USB status',pairing})}};
  vm.runInNewContext(source.slice(source.indexOf('// Run the USB wizard actions')),context);
  await click({target:{closest:selector=>selector.includes('data-desktop-usb-mode')?button:null},stopImmediatePropagation(){}});
  assert.equal(classes.has('desktop-usb-error'),failed);
  assert.equal(label.textContent,failed?'Panel setup incomplete. USB status':'USB status');
 }
});
test('USB installation dialog omits the automatic backup location',()=>{
 assert.doesNotMatch(source,/desktop-usb-backup-location|desktopUsbSession\.directory/);
});

test('the installed USB renderer keeps a single progress bar until verification',async()=>{
 let report;
 const label={set textContent(text){this.firstChild={textContent:text};this.meter=null;},
  querySelector(){return this.meter;},append(el){this.meter=el;}};
 const bridge={onUsbProgress:fn=>{report=fn;},usbStatus:async()=>({}),usbInstall:async()=>{
  report('Stap 2 van 5 — Button+ Studio-firmware uploaden · 0%');
  const meter=label.meter;
  assert.equal(meter.value,0);
  report('Stap 2 van 5 — Button+ Studio-firmware uploaden · 67%');
  assert.equal(meter,label.meter);
  assert.equal(meter.value,67);
  assert.match(label.firstChild.textContent,/67%$/);
  report('Stap 3 van 5 — Firmware controleren');
  assert.equal(label.meter,null);
 }};
 const context={window:{desktopStudio:bridge},document:{querySelector:()=>label,createElement:()=>({setAttribute(){}})}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../vendor/studio/settings/usb-bundle.js','utf8'),context);
 await Promise.resolve();
 await context.StudioUsb.install({});
});
