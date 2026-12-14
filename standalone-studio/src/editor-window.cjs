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

module.exports={isStudioEditorUrl,isStudioEditorSender};
