'use strict';
{
 let sequence=0;
 let revision;
 let starterJob;
 let firmwarePoll;
 const starterAttempts=new Map();
 const pending=new Map();
 addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==parent||event.data?.channel!=='buttonplus-native-response')return;
  const callback=pending.get(event.data.id);
  if(!callback)return;
  pending.delete(event.data.id);
  clearTimeout(callback.timeout);
  if(event.data.error)callback.reject(new Error(event.data.error));else callback.resolve(event.data.result);
 });
 function call(method, route, body) {
  return new Promise((resolve,reject)=>{
   const id=++sequence;
   const timeout=setTimeout(()=>{
    pending.delete(id);
    reject(new Error('Home Assistant heeft de aanvraag van Button+ Studio niet beantwoord.'));
   },65000);
   pending.set(id,{resolve,reject,timeout});
   parent.postMessage({channel:'buttonplus-native-request',id,method,route,body},location.origin);
  });
 }
 function b64(wire){
  let raw='';
  for(let i=0;i<wire.length;i+=8192)raw+=String.fromCharCode(...wire.subarray(i,i+8192));
  return btoa(raw);
 }
 const starterSources=snapshot=>HomeAssistantStarter.starterSources(call,snapshot,{StarterDesign,StudioLanguage});
 const starterDesign=(state,panel,info,sources)=>HomeAssistantStarter.starterDesign(StarterDesign,state,panel,info,sources);
 async function installStarter(initial,targets){
  let snapshot=initial;
  const recovering=targets.filter(panel=>panel.usbRecovery);
  targets=targets.filter(panel=>!panel.usbRecovery);
  const create=targets.filter(panel=>!panel.pending);
  if(create.length){
   const sources=await starterSources(snapshot);
   const selected=[];
   let next=snapshot.state;
   for(const panel of create){
    try{
     const inventory=await call('POST','/ha/hardware',{id:panel.id});
     if(!inventory.canPlaceStarter)continue;
     next=starterDesign(next,panel,inventory.info,sources);
     next.panels.find(item=>item.id===panel.id).starterBase=inventory.designToken;
     selected.push(panel);
    }catch(error){console.warn('Button+ starter design',error);}
   }
   if(selected.length){
    await call('POST','/studio/state',{
     state:window.buttonPlusCompiler.validateState(structuredClone(next)),expectedRevision:snapshot.syncRevision,
    });
    snapshot=await call('GET','/studio/editor');
   }
   targets=[...targets.filter(panel=>panel.pending),...selected];
  }
  for(const panel of [...targets,...recovering]){
   const bytes=crypto.getRandomValues(new Uint8Array(16));
   const operationId=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
   try{
    await request('POST','/studio/deploy/start',{panelId:panel.id,operationId,
     ...(panel.usbRecovery?{resetDefault:true,usbRecovery:true}:{starter:true})},snapshot.syncRevision);
    for(let i=0;i<90;i++){
     await new Promise(resolve=>setTimeout(resolve,1000));
     const job=await call('GET','/studio/deploy/status/'+operationId);
     if(job.status==='failed')throw new Error(job.error);
     if(job.status==='succeeded')break;
    }
   }catch(error){
    console.warn('Button+ starter placement',error);
    if(typeof toast==='function')toast(studioError(error.message));
   }
  }
 }

 function queueStarter(snapshot){
  if(starterJob)return;
  const candidates=snapshot.starterPanels||[];
  if(candidates.length&&!firmwarePoll){
   firmwarePoll=setTimeout(async()=>{
    firmwarePoll=null;
    try{queueStarter(await call('GET','/studio/editor'));}
    catch(error){console.warn('Button+ firmware check',error);}
   },8000);
  }
  const targets=candidates.filter(panel=>!panel.waitingFirmware&&(starterAttempts.get(panel.id)||0)<=Date.now());
  if(!targets.length)return;
  targets.forEach(panel=>starterAttempts.set(panel.id,Date.now()+30000));
  starterJob=installStarter(snapshot,targets)
   .catch(error=>console.warn('Button+ starter setup',error))
   .finally(()=>{
    starterJob=null;
    const latest=call('GET','/studio/editor');
    latest.then(queueStarter).catch(()=>{});
    if(typeof boot==='function'&&typeof designRevision==='number'&&designRevision===lastSavedRevision&&!editor)
     void boot();
   });
 }

 async function request(method,route,body,placementRevision=revision) {
  if(route==='/studio/deploy/start'){
   placementRevision=body.expectedRevision??placementRevision;
   const inventory=await call('POST','/ha/hardware',{id:body.panelId,resetDefault:body.resetDefault});
   if(inventory.canDeploy===false)throw new Error('Dit paneel heeft al een ontwerp van een andere installatie.');
   // The visible editor holds the saved configuration at this revision.
   const studio=await call('GET','/studio/editor');
   if(studio.syncRevision!==placementRevision)throw new Error('Het ontwerp is elders gewijzigd. Herlaad Button+ Studio.');
   window.buttonPlusCompiler.setCustomIcons(studio.customIcons||[]);
   if(body.resetDefault){
    const target=studio.state.panels.find(item=>item.id===body.panelId&&!item.demo);
    if(!target||inventory.info.id!==target.id)throw new Error('Paneel kon niet betrouwbaar worden geïdentificeerd.');
    const retained=StarterDesign.withoutUnused(studio.state,target.id);
    studio.state=window.buttonPlusCompiler.validateState(starterDesign(studio.state,target,inventory.info,{...await starterSources(studio),rebuild:true}));
    const panel=studio.state.panels.find(item=>item.id===target.id);
    delete panel.initialDeployPending;
    body={...body,resetFirmware:inventory.info.firmware,resetDesign:{panel,
     ...Object.fromEntries(['screens','modules','pageTemplates'].map(key=>[
      key,(studio.state[key]||[]).slice((retained[key]||[]).length),
     ]))}};
   }
   body=await HomeAssistantStarter.preparePlacement(call,studio,inventory,body,placementRevision,{
    StarterDesign,DevicePages,DisplayModel,MqttModel,compileDesign:window.buttonPlusCompiler.compileSavedDesign,b64,
   });
  }
  if(method==='POST'&&route==='/studio/state'){
   body={state:body.state,expectedRevision:body.expectedRevision??revision};
  }
  if(method==='POST'&&['/studio/backup/preview','/studio/backup/import'].includes(route)){
   const backup=body.backup;
   if(backup?.format!=='buttonplus-native-ha'||backup.version!==1)throw new Error('Kies een Button+ Studio-back-up uit Home Assistant.');
   const studio=await call('GET','/studio/editor');
   const icons=studio.customIcons||[];
   if(!Array.isArray(backup.customIcons??[]))throw new Error('De eigen iconen in de reservekopie zijn ongeldig.');
   try{
    window.buttonPlusCompiler.setCustomIcons([...icons,...(backup.customIcons||[])]);
    body={...body,expectedRevision:revision,backup:{...backup,state:window.buttonPlusCompiler.validateState(structuredClone(backup.state))}};
   }finally{window.buttonPlusCompiler.setCustomIcons(icons);}
  }
  if(method==='POST'&&route==='/studio/panel/remove')body={...body,expectedRevision:revision};
  const result=await call(method,route,body);
  if(result?.result?.syncRevision)revision=result.result.syncRevision;
  if(result?.syncRevision&&((method==='GET'&&['/studio','/studio/editor'].includes(route))||method==='POST')){
   revision=result.syncRevision;
  }
  if((method==='GET'&&route==='/studio/editor')||route==='/desktop/pair')queueStarter(result);
  if(route==='/studio/panel-transport'&&body?.action==='pair'){
   const latest=await call('GET','/studio/editor');
   queueStarter(latest);
  }
  const icons=result?.customIcons||result?.icons;
  if(Array.isArray(icons))window.buttonPlusCompiler.setCustomIcons(icons);
  if(result?.configuration)result.configuration.schema=window.buttonPlusCompiler.schema;
  if(route==='/studio/configuration'&&result)result.schema=window.buttonPlusCompiler.schema;
  if(route==='/studio/editor/catalogue'||route==='/studio/live'){
   result.devices.push({id:'studio-system',name:'Dit paneel',zone:null,capabilities:window.buttonPlusCompiler.system.capabilities()});
  }
  return result;
 }
 async function saveBackup(previous){
  const data=await call('POST','/studio/backup/export',{previous:previous===true});
  data.requiredFeatures=DesignSupport.used(data.state).map(item=>item.id);
  downloadJson(data,'ButtonPlus-Studio-Home-Assistant.json');
  return {saved:true};
 }
 function downloadJson(data, filename){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 window.desktopStudio={
  request,saveBackup,
  saveDiagnostics:async()=>downloadJson(await call('POST','/studio/diagnostics',{action:'download'}),'ButtonPlus-Studio-diagnostiek.json'),
  shareDiagnostics:async()=>{location.href='mailto:info@tielemanbeheer.nl?subject=Button%2B%20Studio%20diagnostics';},
  onMcpPreview:()=>{},onUsbProgress:()=>{},
  usbStatus:async()=>({busy:false,canCancel:false}),usbDisconnect:async()=>{},
 };
}
