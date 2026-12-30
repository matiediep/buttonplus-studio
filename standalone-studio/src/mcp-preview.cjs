'use strict';

const path=require('node:path');
const {BrowserWindow}=require('electron');

/** Load only the passive preview shell, wait for layout and capture its device rectangle in CSS pixels. */
async function renderPanel(contents,markup){
  await contents.loadFile(path.join(__dirname,'../vendor/studio/settings/desktop-mcp-preview.html'));
  const rect=await contents.executeJavaScript(`(async()=>{
    const root=document.getElementById('app');
    root.innerHTML=${JSON.stringify(markup)};
    const device=root.firstElementChild;
    if(root.childElementCount!==1||!device.classList.contains('device'))throw Error('Invalid preview.');
    await Promise.all([...document.images].map(image=>image.decode()));
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    const {x,y,width,height}=device.getBoundingClientRect();
    return {x:Math.floor(x),y:Math.floor(y),width:Math.ceil(width),height:Math.ceil(height)};
  })()`);
  if(rect.x!==0||rect.y!==0||rect.width!==448||rect.height<100||rect.height>1536)
    throw Error('Invalid panel size.');
  const image=await contents.capturePage(rect,{stayHidden:true});
  if(image.isEmpty())throw Error('Empty panel preview.');
  const png=image.toPNG();
  if(png.length>4000000)throw Error('Panel image too large.');
  return png.toString('base64');
}

/** Keep all screenshots off the user's desktop. No preload, network access, OS screen capture or image file. */
async function capturePanel(editor,input){
  let target,timer;
  try{
    const model=JSON.stringify(input);
    if(model.length>32000000)throw Error('Oversized preview data.');
    const markup=await editor.executeJavaScript('mcpPanelMarkup(JSON.parse('+JSON.stringify(model)+'))');
    if(typeof markup!=='string'||markup.length>12000000)throw Error('Invalid preview markup.');
    target=new BrowserWindow({show:false,width:800,height:1536,useContentSize:true,focusable:false,skipTaskbar:true,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,offscreen:true,backgroundThrottling:false}});
    const contents=target.webContents;
    contents.setWindowOpenHandler(()=>({action:'deny'}));
    contents.on('will-navigate',event=>event.preventDefault());
    return await Promise.race([renderPanel(contents,markup),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Preview timeout.')),12000);})]);
  }catch{
    throw Error('Studio could not render this panel preview. Check that the editor is ready.');
  }finally{
    clearTimeout(timer);
    if(target&&!target.isDestroyed())target.destroy();
  }
}
module.exports={capturePanel};
