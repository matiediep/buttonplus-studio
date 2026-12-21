'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const mqtt=require('mqtt');
const {Runtime,seed}=require('../src/runtime.cjs');
const MqttModel=require('../vendor/studio/settings/mqtt-model');
function fixture(t,{demo=true}={}){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'buttonplus-desktop-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const runtime=new Runtime(directory);runtime.data.state.panels=seed({demo}).panels;return runtime;}
test('Desktop opens a saved profile when its panel interface is unavailable',async t=>{
 const saved=fixture(t),id='112233',localAddress='192.0.2.123',address='192.0.2.124';
 const panel={...saved.data.state.panels[0],id,demo:false};
 saved.data.state.panels=[panel];
 saved.data.hardware.panels[id]={id,kind:'studio',address,localAddress};
 const http={address:localAddress,port:49880,panels:{[id]:{address,key:'ab'.repeat(32)}}};
 saved.data.hardware.http=http;
 saved.persist();

 const runtime=new Runtime(saved.directory);
 t.after(()=>runtime.close());
 await runtime.start();
 const editor=await runtime.dispatch('GET','/studio/editor');
 assert.equal(editor.state.panels[0].name,panel.name);
 assert.deepEqual(await runtime.dispatch('POST','/studio/panel-transport',{id}),{selected:false,connected:false});
 assert.deepEqual(new Runtime(saved.directory).data.hardware.http,http);

 await runtime.dispatch('POST','/studio/panel/remove',{panelId:id});
 const reopened=new Runtime(saved.directory);
 assert.equal(reopened.data.hardware.panels[id],undefined);
 assert.deepEqual(reopened.data.hardware.http.panels,{});
});
test('a fresh installation shows no panel and an untouched built-in example is removed on upgrade',async t=>{
 const runtime=fixture(t,{demo:false});
 assert.deepEqual(runtime.bootstrap().configuration.panels,[]);
 const before=fixture(t);
 before.persist();
 const upgraded=new Runtime(before.directory);
 assert.deepEqual(upgraded.bootstrap().configuration.panels,[]);
 assert.deepEqual(upgraded.data.state.screens,before.data.state.screens);
 const demo=await upgraded.dispatch('POST','/desktop/panels',{name:'My demo',count:2});
 assert.equal(demo.state.panels[0].name,'My demo');
 assert.equal(new Runtime(upgraded.directory).data.state.panels[0].name,'My demo');
 before.data.state.screens[0].elements[2].text='My own welcome screen';
 before.persist();
 assert.equal(new Runtime(before.directory).data.state.panels[0].id,'desktop-demo');
});
test('designs survive restart; a damaged file is not overwritten',t=>{
 const r=fixture(t),state=r.bootstrap().state;state.screens[0].name='Mijn eigen scherm';r.save(state);
 const next=new Runtime(r.directory);assert.equal(next.data.state.screens[0].name,'Mijn eigen scherm');
 fs.writeFileSync(r.file,'broken json');assert.throws(()=>new Runtime(r.directory));assert.equal(fs.readFileSync(r.file,'utf8'),'broken json');
});
test('Desktop stores shared draft and placed content as one file and restores both records',t=>{
 const runtime=fixture(t);
 runtime.data.nativeApplied={'desktop-demo':{token:'11111111',state:structuredClone(runtime.data.state)}};
 runtime.data.nativeApplied['desktop-demo'].state.panels[0].lastSave='22:01';
 runtime.persist();
 const persisted=JSON.parse(fs.readFileSync(runtime.file,'utf8'));
 assert.equal(persisted.state.designVersion,persisted.nativeApplied['desktop-demo'].state.designVersion);
 assert.equal(fs.readdirSync(runtime.designVersions.directory).length,1);
 const restored=runtime.designVersions.load(persisted);
 assert.equal(restored.nativeApplied['desktop-demo'].state.panels[0].lastSave,'22:01');
 assert.equal(restored.state.panels[0].lastSave,undefined);
});
test('opening an old installation removes only the MQTT scan catalog',t=>{
 const runtime=fixture(t,{demo:false});
 const data={...runtime.data,brokers:[{brokerid:'example',url:'mqtt://localhost',port:1883,enabled:true}],
  mqttTopics:{example:{topics:[{topic:'old/discovery',text:'sample'}]}}};
 fs.writeFileSync(runtime.file,JSON.stringify(data));
 const reopened=new Runtime(runtime.directory);
 delete data.mqttTopics;
 assert.deepEqual(reopened.data,data);
 const persisted=JSON.parse(fs.readFileSync(runtime.file,'utf8'));
 assert.match(persisted.state.designVersion,/^[a-f0-9]{64}$/);
 assert.deepEqual(reopened.designVersions.load(persisted),data);
});
test('foreign hardware and invalid backups cannot change stored designs',async t=>{
 const r=fixture(t);r.persist();const before=fs.readFileSync(r.file,'utf8');
 const state=r.bootstrap().state;state.panels[0].demo=false;assert.throws(()=>r.save(state));
 await assert.rejects(r.dispatch('POST','/studio/backup/import',{backup:{format:'homey',version:1}}));
 assert.equal(fs.readFileSync(r.file,'utf8'),before);
});
test('MQTT broker names cannot collide; hidden credentials survive editing',t=>{
 const r=fixture(t);
 assert.throws(()=>r.validateBrokers([{brokerid:'desktop',url:'mqtt://localhost',port:1883}]));
 r.data.brokers=[{brokerid:'outside',password:'old-secret'}];
 const b={brokerid:'outside',url:'mqtt://localhost',port:1883,password:'',enabled:true};
 assert.equal(r.validateBrokers([b])[0].password,'old-secret');
 assert.equal(r.validateBrokers([{...b,clearPassword:true}])[0].password,'');
});
test('real broker authenticates clients and carries simulated lamp commands',async t=>{
 const r=fixture(t);await r.start();t.after(()=>r.close());
 const denied=mqtt.connect(`mqtt://127.0.0.1:${r.local.port}`,{username:'studio',password:'wrong',reconnectPeriod:0});
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Authentication did not reject')),3000);denied.once('error',()=>{clearTimeout(timer);resolve();});});denied.end(true);
 const source=MqttModel.encode({broker:'desktop',topic:'studio/demo/lamp/state',type:'text',format:'plain',path:''});
 await r.dispatch('POST','/studio/preview/action',{action:r.data.state.modules[0].actions[0]});
 let preview;for(let n=0;n<8;n++){preview=await r.mqtt.preview(source);if(preview.value==='ON')break;await new Promise(resolve=>setTimeout(resolve,30));}
 assert.equal(preview.value,'ON');
 assert.equal((await r.mqtt.preview(r.data.state.screens[0].elements[3].source)).value,21.4);
 assert.equal(r.bootstrap().configuration.brokers[0].password,undefined);
});
test('design compiler produces a confirmed local example; changes mark it dirty',async t=>{
 const r=fixture(t);
 await r.deploy('desktop-demo','job-1');const job=await r.dispatch('GET','/studio/deploy/status/job-1');assert.equal(job.status,'succeeded');
 assert.ok(job.result.bytes>0);
 const preview=r.publication()[0];
 assert.equal(preview.hasApplied,true);
 assert.equal(preview.needsDeploy,false);
 assert.equal(preview.savedRevision,null);
 assert.equal(preview.activeRevision,null);
 const state=r.bootstrap().state;
 state.screens[0].elements[2].text='Gewijzigd';
 r.save(state);
 assert.equal(r.publication()[0].needsDeploy,true);
});
test('one status request reuses the saved revision and reports pending placement changes',async t=>{
 const runtime=fixture(t);
 const [panel]=runtime.data.state.panels;
 panel.demo=false;
 const {id}=panel;
 const token='ca1e17a1';
 runtime.panels={live:new Map([[id,{designToken:token,available:true}]])};
 runtime.data.hardware.panels[id]={temperatureOffset:0};
 runtime.data.nativeApplied={[id]:{token,values:[{panelTemperatureOffset:0}]}};
 runtime.data.applied[id]=runtime.signature(id);
 const signature=t.mock.method(runtime.placement,'signature');

 const status=await runtime.dispatch('GET','/studio/status');
 assert.deepEqual(status.publication,status.panels);
 assert.equal(signature.mock.callCount(),1);
 const [placed]=status.panels;
 assert.equal(placed.hasApplied,true);
 assert.equal(placed.needsDeploy,false);
 assert.equal(placed.activeRevision,placed.savedRevision);

 runtime.data.hardware.panels[id].temperatureOffset=1;
 const [newOffset]=(await runtime.dispatch('GET','/studio/status')).panels;
 assert.equal(newOffset.temperaturePlacementPending,true);
 assert.equal(newOffset.needsDeploy,true);
 assert.equal(newOffset.activeRevision,placed.activeRevision);

 runtime.data.state.screens[0].elements[2].text='Updated';
 const [edited]=(await runtime.dispatch('GET','/studio/status')).panels;
 assert.notEqual(edited.savedRevision,edited.activeRevision);
 assert.equal(edited.activeRevision,placed.activeRevision);
});
test('Desktop routes save, preview and restore a backup with a recoverable previous version',async t=>{
 const r=fixture(t);
 const original=await r.dispatch('GET','/studio/editor');
 original.state.screens[0].name='Teruggezet';
 const saved=await r.dispatch('POST','/studio/state',{state:original.state,expectedRevision:original.syncRevision});
 assert.equal(saved.saved,true);
 const backup=await r.dispatch('POST','/desktop/backup/export',{});
 assert.equal(backup.state.screens[0].name,'Teruggezet');
 const edited=structuredClone(backup.state);
 edited.screens[0].name='Gewijzigd na de reservekopie';
 await r.dispatch('POST','/studio/state',{state:edited,expectedRevision:saved.syncRevision});
 await assert.rejects(r.dispatch('POST','/studio/state',{state:edited,expectedRevision:saved.syncRevision}),{code:'CONFIGURATION_CONFLICT'});

 const preview=await r.dispatch('POST','/studio/backup/preview',{backup});
 assert.equal(preview.formatVersion,1);
 assert.equal(preview.screens,backup.state.screens.length);
 assert.equal((await r.dispatch('GET','/studio/editor')).state.screens[0].name,'Gewijzigd na de reservekopie');
 const credential=r.data.credential;
 const restored=await r.dispatch('POST','/studio/backup/import',{backup});
 assert.equal(restored.state.screens[0].name,'Teruggezet');

 const reopened=new Runtime(r.directory);
 assert.equal((await reopened.dispatch('GET','/studio/editor')).state.screens[0].name,'Teruggezet');
 const previous=await reopened.dispatch('POST','/desktop/backup/export',{previous:true});
 assert.equal(previous.state.screens[0].name,'Gewijzigd na de reservekopie');
 assert.equal(reopened.data.credential,credential);
});
test('a failed backup commit keeps the open and reopened profile intact and permits retry',async t=>{
 const runtime=fixture(t);
 const original=await runtime.dispatch('GET','/studio/editor');
 original.state.screens[0].name='Existing library design';
 await runtime.dispatch('POST','/studio/state',{state:original.state,expectedRevision:original.syncRevision});
 const broker={brokerid:'example',url:'mqtt://localhost',port:1883,enabled:false,password:require('node:crypto').randomUUID()};
 await runtime.dispatch('POST','/studio/configuration',{section:'mqtt',brokers:[broker]});
 const homeAssistantConnection={url:'http://localhost:8123',token:'fixture-encrypted-value'};
 const homeyRetainedDraft={state:original.state,expectedRevision:'fixture-revision'};
 runtime.data.homeAssistantConnection=homeAssistantConnection;
 runtime.data.homeyRetainedDraft=homeyRetainedDraft;
 runtime.persist();

 const before=await runtime.dispatch('GET','/studio/editor');
 const originalBrokers=structuredClone(runtime.data.brokers);
 const backup=runtime.exportBackup();
 backup.state.screens[0].name='Restored library design';
 backup.brokers=[{...broker,password:'',enabled:true}];
 const rename=fs.renameSync;
 const renameProfile=t.mock.method(fs,'renameSync',(from,to)=>{
  if(to===runtime.file)throw new Error('Simulated profile commit failure');
  return rename(from,to);
 });
 try {
  await assert.rejects(runtime.dispatch('POST','/studio/backup/import',{backup}),/profile commit failure/);
 } finally {
  renameProfile.mock.restore();
 }
 assert.deepEqual(await runtime.dispatch('GET','/studio/editor'),before);
 assert.deepEqual(runtime.data.brokers,originalBrokers);
 assert.throws(()=>runtime.exportBackup(true),/No earlier backup/);
 const reopened=new Runtime(runtime.directory);
 assert.deepEqual(await reopened.dispatch('GET','/studio/editor'),before);
 assert.deepEqual(reopened.data.homeAssistantConnection,homeAssistantConnection);
 assert.deepEqual(reopened.data.homeyRetainedDraft,homeyRetainedDraft);

 const restored=await runtime.dispatch('POST','/studio/backup/import',{backup});
 assert.equal(restored.state.screens[0].name,'Restored library design');
 const restarted=new Runtime(runtime.directory);
 const reopenedEditor=await restarted.dispatch('GET','/studio/editor');
 assert.deepEqual(reopenedEditor.state,restored.state);
 assert.equal(reopenedEditor.syncRevision,restored.syncRevision);
 assert.equal(restarted.exportBackup(true).state.screens[0].name,'Existing library design');
 assert.equal(restarted.data.brokers[0].password,broker.password);
 assert.equal(restarted.data.brokers[0].enabled,true);
 assert.deepEqual(restarted.data.homeAssistantConnection,homeAssistantConnection);
 assert.deepEqual(restarted.data.homeyRetainedDraft,homeyRetainedDraft);
});

test('backup import keeps a broker edit saved while firmware verification is pending',async t=>{
 const runtime=fixture(t);
 const backup=runtime.exportBackup();
 let finishCheck;
 t.mock.method(runtime,'checkBackupFirmware',()=>new Promise(resolve=>{finishCheck=resolve;}));
 const restoring=runtime.dispatch('POST','/studio/backup/import',{backup});
 await runtime.dispatch('POST','/studio/configuration',{section:'mqtt',brokers:[
  {brokerid:'new-broker',url:'mqtt://localhost',port:1883,enabled:false},
 ]});
 finishCheck();
 await assert.rejects(restoring,/configuration changed/);
 assert.equal(new Runtime(runtime.directory).data.brokers[0].brokerid,'new-broker');
});

test('a linked Homey receives its own backup import without writing the Desktop profile',async t=>{
 const runtime=fixture(t);
 runtime.data.homeyConnection={controllerId:'fixture-homey',token:'fixture-credential'};
 runtime.persist();
 const before=fs.readFileSync(runtime.file);
 const backup={format:'buttonplus-studio-backup'};
 t.mock.method(runtime.homey,'call',async(method,route,body)=>{
  assert.equal(method,'POST');
  assert.equal(route,'/studio/backup/import');
  assert.deepEqual(body,{backup});
  return {restored:true};
 });
 assert.deepEqual(await runtime.dispatch('POST','/studio/backup/import',{backup}),{restored:true});
 assert.deepEqual(fs.readFileSync(runtime.file),before);
});

test('Desktop rechecks the paired panel firmware before restoring a configuration backup',async t=>{
 const r=fixture(t),panel=r.data.state.panels[0];
 delete panel.demo;
 panel.id='aabbcc';
 r.data.hardware.panels[panel.id]={kind:'studio',firmware:'0.3.216',address:'192.0.2.10',mac:'000000aabbcc'};
 const registration=structuredClone(r.data.hardware.panels[panel.id]);
 let firmware='0.3.216';
 r.panels={live:new Map(),native:{readDiagnostics:async()=>({firmware})}};
 const backup=r.exportBackup();
 assert.equal(backup.state.panels[0].backupFirmware,'0.3.216');
 backup.state.screens[0].name='Teruggezet';
 const preview=await r.dispatch('POST','/studio/backup/preview',{backup});
 assert.equal(preview.firmwareChecks[0].required,'0.3.216');
 firmware='0.3.99';
 await assert.rejects(r.dispatch('POST','/studio/backup/import',{backup}),/draait 0\.3\.99.*0\.3\.216/);
 assert.equal(r.data.previous,undefined);
 assert.equal(r.data.state.screens[0].name,'Welcome home');
 firmware='0.3.217';
 const result=await r.dispatch('POST','/studio/backup/import',{backup});
 assert.equal(result.state.screens[0].name,'Teruggezet');
 assert.equal(result.state.panels[0].backupFirmware,'0.3.216');
 assert.deepEqual(new Runtime(r.directory).data.hardware.panels[panel.id],registration);
 const {compileDesign}=require('../vendor/studio/lib/native/CompileDesign');
 await assert.rejects(compileDesign(result.state,panel.id,{info:{firmware:'0.3.99',connectors:[]}}),/vereist firmware 0\.3\.216/);
});
test('demo designs discard obsolete physical locks without writing hardware',async t=>{
 const r=fixture(t);r.data.state.panels[0].authentication={enabled:true,scope:'panel'};
 r.save(r.bootstrap().state);assert.equal(r.bootstrap().state.panels[0].authentication,undefined);await r.deploy('desktop-demo','authentication-demo');
 const job=await r.dispatch('GET','/studio/deploy/status/authentication-demo');assert.equal(job.status,'succeeded',job.error);assert(job.result.bytes>0);
});

test('demo rain chart uses the bundled firmware capabilities without touching hardware',async t=>{
 const r=fixture(t),W=require('../vendor/studio/settings/weather-templates');
 const state=r.bootstrap().state,source={id:'studio-buienradar-gps:52,6',provider:'Buienradar GPS',name:'Diepenveen',radar:true};
 state.screens[0].elements=W.elements(source,'rain-chart','relative',{langCode:'en'});
 r.save(state);await r.deploy('desktop-demo','rain-chart-demo');
 const job=await r.dispatch('GET','/studio/deploy/status/rain-chart-demo');assert.equal(job.status,'succeeded',job.error);assert(job.result.bytes>0);
 assert(job.result.warnings.some(w=>w.includes('No changes sent to a physical panel')));
});

test('Desktop diagnostics is opt-in, survives closing and resets separately from settings',async t=>{
 const first=fixture(t);
 await first.dispatch('POST','/studio/configuration',{section:'manage',logEnabled:true});
 t.after(()=>first.diagnostics.stop());
 await first.dispatch('POST','/studio/diagnostics',{action:'menu',group:'nav',choice:'configuration'});
 await first.close();
 const reopened=new Runtime(first.directory);
 const before=await reopened.dispatch('POST','/studio/diagnostics',{action:'report'});
 assert(before.events.some(row=>row.operation==='nav:configuration'));
 assert(before.events.some(row=>row.event==='process-stop'));
 await reopened.dispatch('POST','/studio/diagnostics',{action:'reset'});
 assert.equal((await reopened.dispatch('POST','/studio/diagnostics',{action:'summary'})).count,0);
 assert.equal(reopened.data.logEnabled,true);
});

test('reset uses Desktop’s first-pairing layout and only adopts it after confirmed placement',async t=>{
 const runtime=fixture(t),id='abcdef';
 await runtime.dispatch('POST','/desktop/pair',{weather:{controller:'desktop',action:'select',
  location:{name:'Diepenveen',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'}}});
 const {Panels}=require('../src/panels.cjs');
 runtime.panels=new Panels(runtime);
 const native=runtime.panels.native;
 const draft=runtime.data.state;
 draft.panels.push({id,name:'My panel',room:'Kitchen',count:0,demo:false,homeReturnSeconds:0,deviceSettings:{autoBrightnessEnabled:true},
  pages:[{id:'custom',name:'Custom',enabled:true,screen:null,modules:[]}]});
 runtime.data.hardware.panels[id]={kind:'studio',id,name:'My panel'};
 const hardware={info:{id,firmware:'0.3.194',connectors:[{id:0,type:2},{id:2,type:1}]},
  designToken:'00000000',designSize:0};
 native.read=async()=>hardware;
 native.readConfiguration=async()=>null;
 runtime.panels.restoreBindings=async()=>{};
 let sends=0;
 native.deploy=async()=>{sends++;throw new Error('Panel rejected upload.');};
 await runtime.dispatch('POST','/studio/deploy/start',{panelId:id,operationId:'reset-old-firmware',resetDefault:true});
 assert.match(runtime.jobs.get('reset-old-firmware').error,/0\.3\.195/);
 assert.equal(sends,0);
 hardware.info.firmware='0.3.197';
 await runtime.deploy(id,'reset-transfer-failed',true);
 assert.equal(sends,1);
 assert.equal(runtime.jobs.get('reset-transfer-failed').status,'failed');
 assert.equal(runtime.data.state,draft);
 native.deploy=async()=>{
  assert.equal(runtime.data.state,draft);
  return 'aabbccdd';
 };
 await runtime.deploy(id,'reset-confirmed',true);
 const job=await runtime.dispatch('GET','/studio/deploy/status/reset-confirmed');
 assert.equal(job.status,'succeeded',job.error);
 const reset=job.result.state.panels.find(panel=>panel.id===id);
 assert.equal(reset.pages[0].id,'home-abcdef');
 assert(!reset.pages.some(page=>page.id==='custom'));
 const template=job.result.state.pageTemplates.find(item=>item.id===reset.pages[0].templateId);
 assert.equal(template.kind,'fixed');
 const start=job.result.state.screens.find(screen=>screen.id===template.screen);
 assert.deepEqual(start.mainButtons.actions,['none','none']);
 assert.deepEqual(reset.pages.map(page=>page.id),['home-abcdef','weather-abcdef']);
 assert(Object.values(reset.pages[0].navigation).some(route=>route.page==='weather-abcdef'));
 assert.equal(start.elements.some(item=>['weather-clear-day','bolt'].includes(item.icon)),false);
 assert.equal(template.modules.length,1);
 assert.deepEqual(reset.barSlots,[2]);
 assert.deepEqual(reset.deviceSettings,{autoBrightnessEnabled:false});
 assert.equal(reset.dirty,false);
 assert.equal(reset.homeReturnSeconds,0);
 assert.deepEqual(job.result.state.screens.slice(0,draft.screens.length),draft.screens);
 assert.deepEqual(job.result.state.modules.slice(0,draft.modules.length),draft.modules);
 assert.deepEqual(job.result.state.panels[0],draft.panels[0]);
});

test('the panel adapter restores incident content after fresh availability',async t=>{
 const runtime=fixture(t);
 const {Panels}=require('../src/panels.cjs');
 const id='cafe01';
 const token='ca1e17a1';
 const template={id:'alerts',kind:'incidents'};
 const panel={id,pages:[{id:'alerts',enabled:true,templateId:template.id,incidentCategories:['homey:battery']}]};
 runtime.data.hardware.panels[id]={kind:'studio',firmware:'0.3.266'};
 runtime.data.nativeApplied={[id]:{state:{panels:[panel],pageTemplates:[template]},token}};
 const panels=runtime.panels=new Panels(runtime);
 panels.httpPanels={selected:target=>target===id};
 const frames=[];
 panels.native.serial=async(target,run)=>run();
 panels.native.request=async(target,route,frame,reply,accept)=>{
  assert.equal(target,id);
  assert.equal(route,'core/incidents/set');
  assert.equal(reply,'core/incidents/state');
  assert(accept(Buffer.concat([frame.subarray(0,5),frame.subarray(7,11)])));
  frames.push(frame);
 };

 await panels.sendIncidentPages(id);
 await panels.sendIncidentPages(id);
 assert.equal(frames.length,1);
 await panels.receive('buttonplus/'+id+'/probe/availability',Buffer.from('offline'),false);
 await panels.sendIncidentPages(id);
 assert.equal(frames.length,2);
 assert.equal(frames[1].subarray(0,4).toString('hex'),token);
});

test('Desktop starter town is explicit, persistent and isolated from the foreground controller',async t=>{
 const runtime=fixture(t);
 runtime.data.homeyConnection={controllerId:'other'};
 runtime.homey.call=async()=>({name:'Other'});
 const request=(action,location,controller='desktop')=>runtime.dispatch('POST','/desktop/pair',{weather:{controller,action,location}});
 assert.equal(await request('home'),null);
 for(const owner of ['homey','home-assistant'])
  await assert.rejects(request('home',undefined,owner),/Invalid controller/);
 await assert.rejects(request('select',{name:'Unknown',latitude:0,longitude:0}),/valid place/);
 const town={name:'Diepenveen',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'};
 await request('select',town);
 const restored=new Runtime(runtime.directory);
 assert.equal(restored.data.starterHome.name,town.name);
 assert.equal((await request('select',{...town,name:'Other'})).name,town.name);
 assert.deepEqual(restored.weather.list().map(item=>item.id),['studio-open-meteo:52.29,6.15','studio-buienradar-gps:52.29,6.15']);
 assert.equal(restored.data.homeyConnection.controllerId,'other');
});

test('a full weather list cannot leave only one of the two starter sources saved',async t=>{
 const runtime=fixture(t);
 runtime.data.weatherLocations=Array.from({length:7},(_,i)=>({name:'Town '+i,latitude:i+1,longitude:1}));
 await assert.rejects(runtime.dispatch('POST','/desktop/pair',{weather:{controller:'desktop',action:'select',
  location:{name:'Town',latitude:52,longitude:6}}}),/eight/);
 assert.equal(runtime.weather.list().length,7);
 assert.equal(runtime.data.starterHome,undefined);
});

test('legacy profile upgrades the draft and previous backup together and keeps them stable on restart',async t=>{
 const previous=fixture(t);
 const original=previous.data.state;
 original.panels[0].name='My customised panel';
 original.panels[0].pages[1].screen=original.panels[0].pages[0].screen;
 original.pageTemplates=[{id:'free',name:'Saved layout',kind:'fixed',screen:original.screens[1].id,modules:[null,null]}];
 delete previous.data.independentPagesV1;
 previous.persist();
 const upgraded=new Runtime(previous.directory);
 const backup=upgraded.exportBackup(true);
 assert.deepEqual(backup.state,original);
 const [first,second]=upgraded.data.state.panels[0].pages;
 assert.notEqual(first.screen,second.screen);
 assert.notEqual(first.modules[0],second.modules[0]);
 assert.deepEqual(upgraded.data.state.pageTemplates,original.pageTemplates);
 const reopened=new Runtime(previous.directory);
 assert.deepEqual(reopened.data.state,upgraded.data.state);
 assert.deepEqual(reopened.exportBackup(true),backup);
 const preview=await reopened.dispatch('POST','/studio/backup/preview',{backup});
 assert.ok(preview);
});
