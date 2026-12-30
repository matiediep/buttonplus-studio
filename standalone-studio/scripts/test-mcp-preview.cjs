'use strict';

const {app,BrowserWindow,nativeImage}=require('electron');
const path=require('node:path');
const assert=require('node:assert/strict');
const {capturePanel}=require('../src/mcp-preview.cjs');
const {seed}=require('../src/runtime.cjs');

/** Render demo data using the actual editor scripts without connecting a controller or loading credentials. */
async function verify(){
  const target=new BrowserWindow({show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
  const editor=target.webContents;
  await editor.loadFile(path.join(__dirname,'../vendor/studio/settings/index.html'));
  await editor.executeJavaScript("homeyReady=true; studioLanguage='en'; true");
  const state=seed({demo:true});
  const input={state,catalog:{devices:[],flows:[],zones:[]},customIcons:[],panelId:state.panels[0].id,pageId:'home'};
  for(const camera of [false,true]){
    if(camera)state.screens[0].elements=[{type:'artwork',source:'front|camera.demo',preference:'camera',
      x:0,y:0,width:100,boxHeight:240,align:1,fit:'fit',radius:0,pause:false,fallback:'hide'}];
    const markup=await editor.executeJavaScript('mcpPanelMarkup('+JSON.stringify(input)+')');
    assert.equal(markup.includes('>CAM<'),camera);
    assert.doesNotMatch(markup,/data-stream-art|camera\.demo/);
    const png=await capturePanel(editor,input);
    const image=nativeImage.createFromBuffer(Buffer.from(png,'base64'));
    const {width,height}=image.getSize();
    assert.ok(width>=448&&height>=448);
    assert.ok(new Set(image.toBitmap()).size>64);
    assert.equal(BrowserWindow.getAllWindows().length,1);
    console.log(camera?'Camera placeholder':'Demo panel',width,height,png.length);
  }
  assert.equal(await editor.executeJavaScript("view==='panels'&&editor===null&&state.panels.length===0"),true);
  await assert.rejects(capturePanel({executeJavaScript:async()=>'<div>invalid</div>'},input),/could not render/);
  assert.equal(BrowserWindow.getAllWindows().length,1);
  target.destroy();
}
app.whenReady().then(verify).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
