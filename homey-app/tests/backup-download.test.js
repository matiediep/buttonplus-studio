'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const settings=path.join(__dirname,'../settings');
async function loadDownloadPage(response,kind) {
 const elements=new Map(),requests=[],clicks=[];
 const element=selector=>{if(!elements.has(selector))elements.set(selector,{hidden:true,setAttribute(){},click(){clicks.push(this.download);}});return elements.get(selector);};
 class PageURL extends URL {static createObjectURL(){return 'blob:backup';}static revokeObjectURL(){}}
 const context={URL:PageURL,URLSearchParams,Blob,navigator:{language:'nl'},location:{search:kind?'?lang=nl&kind='+kind:'?lang=nl',hash:'#'+'a'.repeat(64)},window:{addEventListener(){}},document:{documentElement:{},querySelectorAll:()=>[],querySelector:element},fetch:async(url,options)=>{requests.push({url,options});return response;}};
 vm.createContext(context);
 const html=fs.readFileSync(path.join(settings,'backup-download.html'),'utf8');
 for(const [,file]of html.matchAll(/<script src="([^"]+)"><\/script>/g))await vm.runInContext(fs.readFileSync(path.join(settings,file.split('?')[0]),'utf8'),context,{filename:file});
 return {elements,requests,clicks};
}
test('the actual standalone backup page loads its dependencies and offers the complete downloaded JSON',async()=>{
 const content=JSON.stringify({format:'buttonplus-studio-backup',formatVersion:1,data:{state:{panels:[]},settings:{dateTime:{langCode:'nl'}}}});
 const {elements,requests,clicks}=await loadDownloadPage({ok:true,json:async()=>({filename:'backup.json',content})});
 assert.equal(requests.length,1);assert.match(requests[0].url,/\/studio\/backup\/download\/[a-f0-9]{64}$/);
 assert.equal(elements.get('#download-json').value,content);assert.equal(elements.get('#download-text').hidden,false);
 assert.equal(elements.get('#download-file').hidden,false);assert.deepEqual(clicks,['backup.json']);
});
test('the actual backup page shows an expired-ticket error instead of an empty download',async()=>{
 const {elements,clicks}=await loadDownloadPage({ok:true,json:async()=>({ok:false,message:'Deze downloadlink is verlopen. Maak een nieuwe export in Studio.'})});
 assert.match(elements.get('#download-status').textContent,/verlopen/);assert.equal(clicks.length,0);
});
test('the complete exported backup survives the download page and can be imported again',async()=>{
 const Studio=require('../lib/Studio');
 const store={brokerConfigurationItems:[{brokerid:'test',url:'mqtt://127.0.0.1',port:1883,wsport:0,username:'test',password:'backup-secret',enabled:false}]},homey={settings:{get:key=>store[key],set:(key,val)=>{store[key]=val;}},drivers:{getDriver:()=>({getDevices:()=>[]})},clock:{getTimezone:()=> 'Europe/Amsterdam'},i18n:{getLanguage:()=> 'nl'}};
 const studio=new Studio({homey,log(){},getMqttClient(){}});store.studioState=studio.seed();store.studioState.screens[0].name='Saved overview';
 const ticket=studio.backup.createDownload(),download=studio.backup.download(ticket.token);
 const {elements}=await loadDownloadPage({ok:true,json:async()=>download});
 const backup=JSON.parse(elements.get('#download-json').value);
 assert.equal(backup.data.state.screens[0].name,'Saved overview');assert.equal(backup.data.settings.dateTime.timeFormat,'T24');
 assert.equal(backup.data.settings.brokers[0].password,'backup-secret');
 assert.equal(studio.backup.preview(backup).includesAppSettings,true);
 store.studioState.screens[0].name='Changed after export';
 studio.backup.import(backup);
 assert.equal(storedDraft(store).screens[0].name,'Saved overview');
 assert.equal(store.studioBeforeImport.data.state.screens[0].name,'Changed after export');
});

test('a diagnostics download grants one use and reset revokes outstanding links',async t=>{
 const api=require('../api'),Diagnostics=require('../lib/StudioDiagnostics'),{StudioBackup}=require('../lib/StudioBackup');
 const Log=require('../lib/StudioDiagnosticLog');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'buttonplus-diagnostics-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const diagnostics=new Diagnostics({app:{controller:'test'},log:new Log({file:path.join(dir,'log.ndjson')})});
 try{
  diagnostics.enable();
  const backup=new StudioBackup({});
  const homey={app:{runtime:{diagnostics},studio:{backup}}};
  const ticket=await api.studioDiagnostics({homey,body:{action:'download'}});
  const file=await api.studioBackupDownload({homey,params:ticket});
  const {elements,clicks}=await loadDownloadPage({ok:true,json:async()=>file},'diagnostics');
  assert.equal(JSON.parse(elements.get('#download-json').value).format,'buttonplus-studio-diagnostics');
  assert.deepEqual(clicks,[ticket.filename]);
  const refused=await api.studioBackupDownload({homey,params:ticket});
  assert.equal(refused.ok,false);
  assert.match(refused.message,/verlopen/);
  for(const token of ['bad','0'.repeat(64)])
   assert.deepEqual(await api.studioBackupDownload({homey,params:{token}}),refused);
  const revoked=await api.studioDiagnostics({homey,body:{action:'download'}});
  await api.studioDiagnostics({homey,body:{action:'reset'}});
  assert.deepEqual(await api.studioBackupDownload({homey,params:revoked}),refused);
 }finally{diagnostics.stop();}
});

test('expired export content is released even when no download follows',t=>{
 t.mock.timers.enable({apis:['Date','setTimeout']});
 const {StudioBackup}=require('../lib/StudioBackup');
 const backup=new StudioBackup({});
 const ticket=backup.storeDownload('test-backup.json',{value:'saved data'});
 t.mock.timers.tick(119999);
 assert.equal(JSON.parse(backup.download(ticket.token).content).value,'saved data');
 t.mock.timers.tick(1);
 assert.equal(backup.downloads.size,0);
 assert.throws(()=>backup.download(ticket.token),/verlopen/);
});

test('temporary exports hold a file handle and release it when a ticket is removed',()=>{
 const {StudioBackup}=require('../lib/StudioBackup');
 const backup=new StudioBackup({});
 const {token}=backup.storeDownload('export.json',{content:'private'});
 const stored=backup.downloads.get(token);
 assert.equal(stored.content,undefined);
 assert.equal(JSON.parse(backup.download(token).content).content,'private');
 backup.close();
 assert.equal(backup.downloads.size,0);
 assert.throws(()=>stored.file.read(),{code:process.platform==='win32'?'ENOENT':'EBADF'});
});
