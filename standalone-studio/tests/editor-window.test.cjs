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

test('renderer termination records the reason without calling a second diagnostic writer',()=>{
 const source=require('node:fs').readFileSync(require.resolve('../src/main.cjs'),'utf8');
 const start=source.indexOf("contents.on('render-process-gone'");
 const end=source.indexOf("contents.on('console-message'",start);
 assert.ok(start>=0&&end>start);
 const events=new (require('node:events').EventEmitter)();
 const StudioDiagnostics=require('../vendor/studio/lib/StudioDiagnostics');
 const entries=[];
 const diagnostics=new StudioDiagnostics({log:{append:entry=>entries.push(entry)}});
 require('node:vm').runInNewContext(source.slice(start,end),{contents:events,owner:{diagnostics}});
 const stop=()=>events.emit('render-process-gone',{}, {reason:'crashed',exitCode:5});
 stop();
 assert.equal(entries.length,0);
 diagnostics.enabled=true;
 stop();
 assert.equal(entries.length,1);
 const {event,reason,exitCode}=entries[0];
 assert.deepEqual({event,reason,exitCode},{event:'renderer-stopped',reason:'crashed',exitCode:5});
});

test('the previous view waits for the editor or its error screen, then releases the observer',async()=>{
 const {waitForEditor}=require('../src/editor-window.cjs');
 let loading=true,callback,stopped=0,cleared=0,deadline;
 const contents={executeJavaScript:script=>require('node:vm').runInNewContext(script,{
  document:{getElementById:id=>id==='app'||loading},
  MutationObserver:class{
   constructor(fn){callback=fn;}
   observe(){}
   disconnect(){stopped++;}
  },
  setTimeout(fn){deadline=fn;return 5;},clearTimeout:id=>{assert.equal(id,5);cleared++;},
 })};
 const pending=waitForEditor(contents);
 callback();
 assert.equal(stopped,0);
 loading=false;
 callback();
 await pending;
 assert.equal(stopped,1);
 await waitForEditor(contents);
 assert.equal(stopped,1);
 loading=true;
 const slow=waitForEditor(contents);
 deadline();await slow;
 assert.equal(stopped,2);
 assert.equal(cleared,2);
});
