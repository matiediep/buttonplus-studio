'use strict';
const fetch=require('../vendor/studio/lib/StudioFetch');
const net=require('node:net');
const {disconnectController,revokeStudioPeers}=require('./studio-peer-link.cjs');
const https=require('node:https');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {setTimeout:wait}=require('node:timers/promises');
const {isHomeAssistantPanel}=require('./controller-inspection.cjs');
const configurationConflict=()=>Object.assign(new Error('De configuratie is elders gewijzigd. Bewaar je concept en laad eerst de nieuwste configuratie.'),
 {code:'CONFIGURATION_CONFLICT',statusCode:409});
const editorConnectionTimeoutMs=6000;
const macKey=value=>String(value||'').replace(/[:-]/g,'').toLowerCase();
class HomeyConnection {
 constructor(runtime){this.runtime=runtime;this.status={connected:false};}
 async request(path,body,token,config=this.runtime.data.homeyConnection,signal){
  if(!config)throw new Error("Connect to Homey first.");
  if(config.transport!=='homey'||net.isIP(config.address)!==4||config.url!==this.nativeTransport(config.address).url)
   throw new Error("Create a new connection code in Homey to connect securely.");
  const agent=this.agent(config.address);
  const response=await fetch(config.url+path,{
   agent,signal,method:body===undefined?'GET':'POST',redirect:'error',timeout:30000,size:8*1024*1024,
   headers:{'Content-Type':'application/json'},
   ...(body===undefined?{}:{body:JSON.stringify(token?{...body,token}:body)}),
  });
  const result=await response.json().catch(error=>{
   if(response.ok)throw error;
   return null;
  });
  if(!response.ok||result?.ok===false){
   const message=typeof result?.error==='string'?result.error:result?.error?.message??result?.message;
   throw Object.assign(new Error(typeof message==='string'?message:"Homey is offline."),
    {code:result?.code,statusCode:result?.statusCode||response.status});
  }
  if(result?.ok&&result.homeyId&&path==='/request'&&config===this.runtime.data.homeyConnection&&
     body?.method==='GET'&&['/studio','/studio/editor'].includes(body.route)&&this.runtime.identifyHomey){
   if(!this.runtime.identifyHomey(config.controllerId,result.homeyId))throw configurationConflict();
  }
  return result?.ok===true?result.result:result;
 }
 agent(address){
  return new https.Agent({
   // Match dns.lookup's asynchronous callback so TLS has installed its error handlers before connecting.
   lookup:(_hostname,options,done)=>process.nextTick(()=>{
    if(options.all)done(null,[{address,family:4}]);
    else done(null,address,4);
   }),
  });
 }
 nativeTransport(address){
  if(net.isIP(address)!==4)throw new Error("The saved Homey address is invalid.");
  return {transport:'homey',address,url:`https://${address.replaceAll('.','-')}.homey.homeylocal.com/api/app/nl.tielemanbeheer.buttonplus.studio/studio/desktop`};
 }
 /** Validate the one-time link locally and preserve the previous Homey on failure. */
 async connect(connection,useDraft=true){
  const value=String(connection??'').trim();
  if(!value)throw new Error('Enter the connection code from Button+ Studio on Homey.');
  const invalid='Paste the full connection code from Button+ Studio on Homey.';
  let url;
  try{url=new URL(value);}catch{throw new Error(invalid);}
  const native=url.searchParams.get('api')==='2';
  if(url.protocol!=='buttonplus-studio:'||url.username||url.password||net.isIP(url.hostname)!==4||
    !/^\/[a-f0-9]{48}$/.test(url.pathname)||!native||url.port!=='443')
   throw new Error(invalid);
  const old=this.runtime.data.homeyConnection;
  const target=this.nativeTransport(url.hostname);
  // Keep the existing connection available until Homey accepts the one-time code.
  let result;
  try{result=await this.request('/connect',{code:url.pathname.slice(1),name:'Studio Desktop'},undefined,target);}
  catch(error){
   if(error.statusCode===401)throw new Error('Invalid or expired code. Create a new connection code on Homey.');
   if(error.statusCode===404)throw new Error('Check that Button+ Studio is installed and running on Homey.');
   throw new Error('Could not connect to Homey. Check that Homey is on and reachable on your local network.');
  }
  if(!result?.token||typeof result.token!=='string')throw new Error('Check that Button+ Studio is installed and running on Homey.');
  if(this.runtime.data.homeyConnection!==old)throw configurationConflict();
  const {controllerId,homeyId}=result;
  if(homeyId!==undefined&&this.runtime.identifyHomey){
   if(!this.runtime.identifyHomey(controllerId,homeyId)){
    if(!await this.runtime.confirmLegacyHomey?.(target.address))throw new Error('Connection cancelled.');
    if(this.runtime.data.homeyConnection!==old)throw configurationConflict();
    this.runtime.identifyHomey(controllerId,homeyId,true);
   }
  }else this.runtime.identifyInstallation?.('homey',controllerId);
  const previousStatus=this.status;
  try{
   this.runtime.data.homeyConnection={...target,token:result.token,controllerId,...(homeyId&&{homeyId})};
   this.runtime.persist();
   return await this.load(useDraft,true);
  }catch(error){this.status=previousStatus;this.runtime.data.homeyConnection=old;this.runtime.persist();throw error;}
 }
 /** Cancel outstanding Homey reads when their home closes, retaining individual deadlines. */
 async call(method,route,payload={},signal){
  const closing=this.runtime.homeReads?.signal;
  if(method==='GET'&&closing)signal=signal?AbortSignal.any([signal,closing]):closing;
  const config=this.runtime.data.homeyConnection;if(!config?.token)throw new Error("Authorise this computer in Homey.");
  const body={method,route,payload,requestId:randomUUID()};
  try {
   for(let attempt=0;;attempt++){
    try {
     const result=await this.request('/request',body,config.token,config,signal);
     if(this.runtime.data.homeyConnection===config){
      this.status={connected:true};
      if(method==='GET'&&this.runtime.data.pendingPeerRevocations)void revokeStudioPeers(this.runtime,'homey');
     }
     return result;
    }catch(error){
     const lostReply=error.statusCode>=500||['request-timeout','body-timeout','system'].includes(error.type);
     if(method!=='POST'||route!=='/studio/panel/install-from-usb'||!lostReply||attempt>=7||signal?.aborted)throw error;
     await wait(1000);
    }
   }
  }catch(error){
   // Translate transport deadlines after retries, before Electron serializes the error.
   if(error.name==='AbortError'||['request-timeout','body-timeout'].includes(error.type))
    error=new Error('Homey reageert niet.',{cause:error});
   if(this.runtime.data.homeyConnection===config)this.status={connected:false,error:error.message};
   throw error;
  }
 }
 /** Read the Studio version with the existing Desktop grant, independent of editor health. */
 readAppVersion(){
  const config=this.runtime.data.homeyConnection;
  return this.request('/request',{method:'GET',route:'/desktop/version',payload:{}},
   config?.token,config,AbortSignal.timeout(editorConnectionTimeoutMs));
 }
 async peerWorkspace(method,payload={}){
  const config=this.runtime.data.homeyConnection;
  if(!config?.token)throw new Error('Authorise this computer in Homey.');
  const route=payload.peerId?'/studio/controller/peer-workspace':'/studio/controller/peer-workspaces';
  return this.request('/request',{method,route,payload},config.token,config,AbortSignal.timeout(15000));
 }
 /** Confirm the publication against the live Homey device before refreshing the editor. */
 async #waitForUsbStarter(id,mac){
  const signal=AbortSignal.timeout(180000);
  while(!signal.aborted){
   try{
    const status=await this.call('GET','/studio/status',{},signal);
    if(status.panels?.some(panel=>panel.id===id&&panel.active&&panel.verified&&panel.connected)&&
       status.publication?.some(panel=>panel.id===id&&panel.hasApplied&&!panel.publishing&&!panel.designConflict)){
     const editor=await this.load(false,true,signal);
     const panel=editor.state.panels.find(item=>item.id===id);
     if(!editor.paired?.some(item=>item.id===id&&macKey(item.mac)===macKey(mac)))return null;
     if(panel?.starterVersion&&!panel.initialDeployPending&&
        editor.status.publication.some(item=>item.id===id&&item.hasApplied&&!item.designConflict))return editor;
    }
   }catch(error){
    if(signal.aborted||[401,403].includes(error.statusCode))break;
   }
   await wait(2000,undefined,{signal}).catch(()=>{});
  }
  return null;
 }
 /** Register once, then observe the existing Homey placement job without resending the pairing code. */
 async installPanel({address,mac,code,unpaired},onRefresh) {
  const panel=await this.call('POST','/studio/panel/install-from-usb',{address,mac,code,unpaired:unpaired===true});
  if(panel.confirmationRequired)return {...panel,homeyConnected:true,editor:null};
  if(!panel.starterPlaced&&!panel.starterError&&unpaired===true&&panel.id){
   const editor=await this.#waitForUsbStarter(panel.id,mac);
   return {...panel,homeyConnected:true,editor,starterPlaced:!!editor};
  }
  onRefresh?.();
  const editor=await this.load(false,true).catch(()=>null);
  return {...panel,homeyConnected:true,editor};
 }
 setupPanels(editor){
  const pairedPanels=(editor.paired||[]).filter(panel=>!isHomeAssistantPanel(this.runtime,panel.id));
  const panels=new Map(pairedPanels.map(panel=>{
   const label=editor.configuration.panels.find(item=>item.id===panel.id)?.name||panel.id;
   return [panel.id,{id:panel.id,name:label,target:'homey',pending:panel.handoverPending===true}];
  }));
  for(const record of Object.values(this.runtime.panels.data.panels)){
   if(record.kind!=='studio'||!record.mac||record.homeyControllerId||
     isHomeAssistantPanel(this.runtime,record.id)||
     !this.runtime.panels.httpPanels?.selected(record.id))continue;
   const paired=pairedPanels.find(panel=>macKey(panel.mac)===macKey(record.mac));
   if(paired){
    const status=editor.configuration.panels.find(panel=>panel.id===paired.id);
    const candidate=panels.get(paired.id);
    const needsRepair=!candidate.pending&&(status?.available===false||status?.transport?.connected===false);
    panels.set(paired.id,{...candidate,sourceId:record.id,target:needsRepair?'repair':'homey'});
    continue;
   }
   if(panels.has(record.id))continue;
   panels.set(record.id,{id:record.id,name:record.name,target:'desktop'});
  }
  return [...panels.values()];
 }
 async connectForSetup(connection){
  const editor=await this.connect(connection,false);
  const inherited=this.runtime.homeAssistant?.status?.();
  void this.runtime.homeAssistant?.refreshInherited().catch(()=>{});
  const panels=this.setupPanels(editor).filter(panel=>panel.target!=='homey'||panel.pending&&panel.sourceId);
  return {editor,panels,downloadOnly:panels.length===0&&Boolean(editor.paired?.length||inherited?.viaHomey&&inherited.panels.length)};
 }
 async prepareHomeyPairing(){
  const known=[...Object.values(this.runtime.panels.data.panels),this.runtime.usbSetupPanel];
  const addresses=new Map(known.filter(record=>record&&net.isIPv4(record.address)&&record.mac)
   .map(record=>[record.address,record]));
  const checked=await Promise.allSettled([...addresses.values()].map(async record=>{
   const panel=await this.runtime.panels.inspect(record.address);
   if(panel.kind!=='studio'||panel.discovery!=='http'||macKey(panel.mac)!==macKey(record.mac))return false;
   await this.call('POST','/studio/panel/discovery',{address:panel.address,mac:panel.mac},AbortSignal.timeout(4500)).catch(()=>{});
   return true;
  }));
  return {studioPanelReachable:checked.some(result=>result.status==='fulfilled'&&result.value)};
 }
 async syncPanel(id){
  const runtime=this.runtime;
  if(runtime.operationBusy||runtime.usbBusy||runtime.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
  runtime.operationBusy=true;
  runtime.transferringPanel=id;
  try{
   const config=runtime.data.homeyConnection;
   let editor=await this.load(false,true);
   const selection=this.setupPanels(editor).find(panel=>panel.id===id);
   if(!selection)throw new Error('Select a panel to sync with Homey.');
   const standalone=runtime.panels.data.panels[selection.sourceId||id];
   let handover=selection.pending;
   if(selection.target==='desktop'||selection.target==='repair'){
    if(!editor.configuration.desktopHandover)throw new Error('Update Button+ Studio on Homey to transfer a Desktop panel.');
    const repair=selection.target==='repair';
    const preparation=await this.transferPanel(standalone,config.controllerId,{
     repair,preserveSupported:editor.configuration.desktopHandoverPreservesDraft===true,
    });
    if(!repair&&preparation.id!==id)throw new Error('Homey returned a different panel identity.');
    if(preparation.confirmationRequired)return {id,addInHomey:true};
    handover=preparation.handoverPending??true;
    id=preparation.id||id;
   }else if(standalone&&runtime.panels.httpPanels?.selected(standalone.id)){
    const paired=editor.paired.find(panel=>panel.id===id);
    if(macKey(standalone.mac)!==macKey(paired.mac))throw new Error('The saved panel and Homey report different MAC addresses.');
    const transfer=runtime.data.homeyPanelHandover?.[standalone.id];
    handover||=transfer?.controllerId===config.controllerId&&transfer.mac===standalone.mac.toLowerCase();
   }
   const deadline=Date.now()+(handover?210000:150000);
   let job,synchronized=false;
   while(Date.now()<deadline){
    editor=await this.load(false,true);
    const physical=editor.configuration.panels.find(panel=>panel.id===id&&!panel.missing);
    const design=editor.state.panels.some(panel=>panel.id===id);
    if(!physical||physical.publishing||editor.status?.busy||handover&&(!physical.firmware||!physical.available)){
     await wait(1000);
     continue;
    }
    if(!physical.available)throw new Error('The panel is unavailable in Homey. Check its connection and try again.');
    if(!handover&&!design){
     await wait(1000);
     continue;
    }
    if(!handover&&!physical.needsDeploy){synchronized=true;break;}
    const route=handover?'/studio/panel/handover/start':'/studio/deploy/start';
    job=await this.call('POST',route,{panelId:id,expectedRevision:editor.syncRevision,operationId:randomUUID()});
    break;
   }
   while(job?.status==='running'&&Date.now()<deadline){
    await wait(1000);
    job=await this.call('GET','/studio/deploy/status/'+job.operationId);
   }
   if(!synchronized&&job?.status!=='succeeded')
    throw new Error(job?.error||'Homey is still preparing the panel. Try again.');
   if(standalone&&runtime.panels.httpPanels?.selected(standalone.id)){
    standalone.homeyControllerId=config.controllerId;
    runtime.persist();
    await runtime.panels.httpPanels.remove(standalone.id);
    runtime.panels.live.delete(standalone.id);
   }
   if(standalone&&runtime.data.homeyPanelHandover?.[standalone.id]?.controllerId===config.controllerId){
    delete runtime.data.homeyPanelHandover[standalone.id];
    runtime.persist();
   }
   return {id,editor:await this.load(false,true)};
  }finally{runtime.transferringPanel=null;runtime.operationBusy=false;}
 }
 async transferPanel(record,controllerId,{repair=false,preserveSupported=false}={}){
  const {native,httpPanels}=this.runtime.panels;
  const address=httpPanels.pairing(record.id).address;
  const mac=record.mac.toLowerCase();
  const journal=this.runtime.data.homeyPanelHandover??={};
  const previous=journal[record.id];
  if(!repair&&previous?.controllerId===controllerId&&previous.mac===mac){
   // Homey may already hold the secure connection after a lost registration reply.
   const resumed=await this.call('POST','/studio/panel/handover',{address,mac,designToken:previous.designToken})
    .catch(error=>{if(error.code!=='PAIR_CODE_REQUIRED')throw error;});
   if(resumed)return resumed;
  }
  const hardware=await native.read(record.id);
  const {firmware,diagnostics}=hardware.info;
  if(diagnostics?.mac?.toLowerCase()!==mac)throw new Error('Panel identity changed. Connect to the panel again.');
  if(!/^0\.3\.\d+$/.test(firmware)||Number(firmware.split('.').at(-1))<218)
   throw new Error('Update the panel to firmware 0.3.218 or later to transfer it to Homey.');
  const archive=await native.readConfiguration(record.id);
  const status=await native.read(record.id);
  if(status.designToken!==hardware.designToken||
    (hardware.designSize>0&&(archive?.controller.kind!=='desktop'||archive.controller.host||archive.panelId!==record.id)))
   throw new Error('The panel does not have a verified Desktop configuration.');
  const {starterMode}=require('./home-assistant-handover.cjs');
  const Archive=require('../vendor/studio/lib/native/ConfigurationArchive');
  const state=this.runtime.data.state;
  const mode=hardware.designSize===0||state&&starterMode(this.runtime,record.id,archive)==='starter'
   ?'starter':'preserve';
  if(state&&mode==='preserve'&&!preserveSupported)
   throw new Error('Update Button+ Studio on Homey to transfer this design without replacing it.');
  const design=state?.panels.some(panel=>panel.id===record.id)?{
   mode,fingerprint:record.starterFingerprint,
   saved:Archive.selectState(state,record.id),
  }:undefined;
  journal[record.id]={controllerId,mac,designToken:hardware.designToken,design};
  this.runtime.persist();
  const code=await native.openPairing(record.id);
  return this.call('POST','/studio/panel/handover',{address,mac,code,designToken:hardware.designToken,
   ...(design?{design}:{})});
 }
 /** Loads the online editor and persists the offline copy only when its contents change. */
 async load(useDraft=true,editorOnly=false,signal){
  let data;
  try{data=await this.call('GET',editorOnly?'/studio/editor':'/studio',{},signal);}
  catch(error){if(!editorOnly||error.statusCode!==404)throw error;data=await this.call('GET','/studio',{},signal);}
  const profile=this.runtime.data;
  const previous=profile.homeySnapshot;
  if(!isDeepStrictEqual(previous,data)){
   profile.homeySnapshot=structuredClone(data);
   try{this.runtime.persist();}catch(error){
    if(previous===undefined)delete profile.homeySnapshot;
    else profile.homeySnapshot=previous;
    throw error;
   }
  }
  return {...data,...(useDraft&&this.runtime.data.homeyDraft?{state:structuredClone(this.runtime.data.homeyDraft.state),syncRevision:this.runtime.data.homeyDraft.expectedRevision,localDraft:true}:{}),configuration:{...data.configuration,homeyConnection:{...this.status,url:this.runtime.data.homeyConnection.url}},homeyConnected:true};
 }
 async resolveConflict({expectedRevision,state}){
  if(typeof expectedRevision!=='string'||!expectedRevision)throw configurationConflict();
  const {data}=this.runtime;
  const connection=data.homeyConnection,draft=data.homeyDraft;
  if(state!==undefined){
   await this.dispatch('POST','/studio/state',{expectedRevision,state});
  }else{
   const latest=await this.load(false,true,AbortSignal.timeout(editorConnectionTimeoutMs));
   if(latest.syncRevision!==expectedRevision||data.homeyConnection!==connection||data.homeyDraft!==draft)
    throw configurationConflict();
   delete data.homeyDraft;
  }
  delete data.homeyRetainedDraft;
  this.runtime.persist();
 }
 async dispatch(method,route,body){
  if(method==='GET'&&['/studio','/studio/editor'].includes(route)){
   // The editor must get the cached setup before its 15-second startup deadline.
   const signal=this.runtime.data.homeySnapshot?AbortSignal.timeout(editorConnectionTimeoutMs):undefined;
   try{return await this.load(true,route==='/studio/editor',signal);}catch(error){const cached=this.runtime.data.homeySnapshot;if(!cached)throw error;return {...structuredClone(cached),...(this.runtime.data.homeyDraft?{state:structuredClone(this.runtime.data.homeyDraft.state),syncRevision:this.runtime.data.homeyDraft.expectedRevision,localDraft:true}:{}),offline:true,homeyConnected:true,configuration:{...cached.configuration,homeyConnection:{...this.status,url:this.runtime.data.homeyConnection.url}}};}
  }
  if(method==='POST'&&route==='/studio/state'){
   // Preserve the offline edit before attempting network access, and never overwrite the cached remote baseline.
   this.runtime.data.homeyDraft={state:structuredClone(body.state),expectedRevision:body.expectedRevision,at:new Date().toISOString()};this.runtime.persist();
   try{const result=await this.call(method,route,body);this.runtime.data.homeySnapshot.state=structuredClone(body.state);this.runtime.data.homeySnapshot.syncRevision=result.syncRevision;delete this.runtime.data.homeyDraft;this.runtime.persist();return result;}catch(error){this.runtime.data.homeyRetainedDraft=structuredClone(this.runtime.data.homeyDraft);this.runtime.persist();throw error;}
  }
  if(method==='POST'&&route==='/studio/panel/remove'){
   const result=await this.call(method,route,body);
   const snapshot=this.runtime.data.homeySnapshot;
   if(snapshot){
    Object.assign(snapshot,{state:structuredClone(result.state),configuration:structuredClone(result.configuration),syncRevision:result.syncRevision});
    this.runtime.persist();
   }
   return {...result,configuration:{...result.configuration,homeyConnection:{...this.status,url:this.runtime.data.homeyConnection.url}}};
  }
  return this.call(method,route,body);
 }
 /** Leave the Homey editor and continue with the local profile. */
 async disconnect(){
  await disconnectController(this.runtime,'homey');
  return this.runtime.bootstrap();
 }
}
module.exports=HomeyConnection;
