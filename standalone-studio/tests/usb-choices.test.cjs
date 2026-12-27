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
test('Hue follow-up requires a fresh starter and the same panel and owner',async()=>{
 const {context,calls}=setup();
 const button={isConnected:true},label={parentElement:{append(){calls.push('offer');}}};
 Object.assign(context,{document:{createElement:()=>button},desktopUsbSession:{mac:'aa'}});
 const pairing={panelId:'abc',configuration:{panels:[{id:'abc',ip:'192.168.1.1'}]}};
 context.offerUsbHueDesign(pairing,label);assert.equal(calls.length,0);
 context.offerUsbHueDesign({...pairing,starterPlaced:true},label);
 for(const [id,mac,kind] of [['def','aa','desktop'],['abc','bb','desktop'],['abc','aa','homey'],['abc','aa','desktop']]){
  context.api=async()=>({id,mac,controller:{kind}});
  context.studioError=x=>x;
  await button.onclick();
 }
 assert.deepEqual(calls,['offer','hue']);
});
