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

test('USB installation dialog omits the automatic backup location',()=>{
 assert.doesNotMatch(source,/desktop-usb-backup-location|desktopUsbSession\.directory/);
});

test('Homey asks once and clears the key before sending it to the Desktop process',async()=>{
 const guide={dataset:{},isConnected:true},input={value:''},session={mac:'aa:bb:cc:12:34:56'};
 const key=require('node:crypto').randomUUID();
 let denied=false;
 const context={desktopUsbSession:session,$:id=>id==='#usb-homey-access'?guide:input,
  window:{desktopStudio:{async request(method,route,body){
   assert.equal(route,'/desktop/homey/usb-access');
   assert.equal(body.mac,session.mac);
   if(method==='GET')return {controllerId:'one',authorised:false};
   assert.equal(body.controllerId,'one');
   assert.equal(input.value,'');
   if(denied)throw new Error('denied');
   assert.equal(body.key,key);
   return {authorised:true};
  }}}};
 vm.runInNewContext(source.slice(source.indexOf('async function desktopUsbHomeyAccess'),source.indexOf('// Run the USB wizard')),context);
 await context.desktopUsbHomeyAccess(session,false);
 assert.equal(guide.hidden,false);
 input.value=key;
 await context.desktopUsbHomeyAccess(session,true);
 assert.equal(guide.hidden,true);
 denied=true;
 await assert.rejects(context.desktopUsbHomeyAccess(session,true),/denied/);
 assert.equal(guide.hidden,false);
});
