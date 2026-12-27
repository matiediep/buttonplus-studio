'use strict';

const {fileURLToPath}=require('node:url');

/** Matches the bundled editor by filesystem path, independent of URL escaping. */
function isStudioEditorUrl(value,editorPath){
 const url=typeof value==='string'?URL.parse(value):null;
 if(url?.protocol!=='file:'||url.search||url.hash)return false;
 try{return fileURLToPath(url)===editorPath;}catch{return false;}
}

/** Accepts requests from the current Studio window's main editor frame. */
function isStudioEditorSender(event,contents,editorPath){
 const frame=event.senderFrame;
 return Boolean(contents&&event.sender===contents&&frame&&frame===contents.mainFrame&&
  isStudioEditorUrl(frame.url,editorPath));
}

/**
 * Keep the previous screen until the new editor renders content or its retry
 * message. A stalled controller must never leave the old screen blocking input.
 */
function waitForEditor(contents){
 return contents.executeJavaScript(`new Promise(resolve=>{
  if(!document.getElementById('studio-loading'))return resolve();
  const observer=new MutationObserver(()=>{
   if(!document.getElementById('studio-loading'))finish();
  });
  const timer=setTimeout(finish,16000);
  function finish(){clearTimeout(timer);observer.disconnect();resolve();}
  observer.observe(document.getElementById('app'),{childList:true});
 })`);
}

module.exports={isStudioEditorUrl,isStudioEditorSender,waitForEditor};
