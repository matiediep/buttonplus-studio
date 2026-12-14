'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fileURLToPath}=require('node:url');
const {isStudioEditorUrl,isStudioEditorSender}=require('../src/editor-window.cjs');

const editorUrl='file:///C:/Users/STUDIO~1/Button%2B%20Studio/resources/app.asar/vendor/studio/settings/index.html';
const editorPath=fileURLToPath(editorUrl);

test('the bundled editor is trusted with either URL representation of its path',()=>{
 assert.equal(isStudioEditorUrl(editorUrl,editorPath),true);
 assert.equal(isStudioEditorUrl(editorUrl.replace('~','%7E').replace('%2B','+'),editorPath),true);
});

test('other files and network URLs cannot become the Studio editor',()=>{
 for(const candidate of [undefined,editorUrl.replace('file:','https:'),editorUrl.replace('index.html','preview.html'),
  editorUrl.replace('settings/','settings%2F'),editorUrl+'?other=1',editorUrl+'#preview']){
  assert.equal(isStudioEditorUrl(candidate,editorPath),false);
 }
});

test('only the main editor frame of the current window can invoke Studio IPC',()=>{
 const frame={url:editorUrl};
 const contents={mainFrame:frame};
 assert.equal(isStudioEditorSender({sender:contents,senderFrame:frame},contents,editorPath),true);
 assert.equal(isStudioEditorSender({sender:{mainFrame:frame},senderFrame:frame},contents,editorPath),false);
 assert.equal(isStudioEditorSender({sender:contents,senderFrame:{url:editorUrl}},contents,editorPath),false);
 assert.equal(isStudioEditorSender({sender:contents,senderFrame:null},contents,editorPath),false);
 assert.equal(isStudioEditorSender({sender:contents,senderFrame:frame},undefined,editorPath),false);
});
