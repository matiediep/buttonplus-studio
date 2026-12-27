'use strict';

const {randomBytes}=require('node:crypto');
const LocalPreview=require('./local-preview.cjs');
const Design=require('./local-panel-design.cjs');
const {usesHue,hueClock}=require('./hue-lights.cjs');
const owners=['homey','home-assistant'];
const sameOwner=(left,right)=>left?.kind===right?.kind&&left?.id===right?.id;

class PanelWorkspace {
 constructor(runtime){
  this.runtime=runtime;
  this.pending=new Set();
 }

 /** Uses the controller of an open Home Assistant workspace for reads and placement. */
 async assistant(method,{panelId,revision,sources,source,preference,key,kind},action){
  const runtime=this.runtime;
  const entry=runtime.data.panelWorkspaces?.['home-assistant:'+panelId];
  const snapshot=entry?.snapshot;
  if(!snapshot||snapshot.owner.kind!=='home-assistant'||!runtime.data.homeAssistantConnection)
   throw new Error('Open het paneel dat rechtstreeks in Home Assistant is gekoppeld.');
  if(action==='artwork'&&method==='POST')
   return runtime.homeAssistant.request('POST','/studio/live/artwork',{source,preference,key});
  if(action==='devices'&&method==='POST'&&snapshot.deviceChoices===true)
   return runtime.homeAssistant.request('POST','/studio/editor/devices',{kind});
  if(action==='catalogue'&&method==='GET')return runtime.homeAssistant.request('GET','/studio/editor/catalogue',{});
  if(action==='values'&&method==='POST'&&Array.isArray(sources)&&sources.length<=128)
   return runtime.homeAssistant.request('POST','/studio/live/values',{sources});
  if(action==='place'&&method==='POST'&&!entry.draft&&revision===snapshot.revision)
   return runtime.homeAssistant.placePanel(panelId,snapshot.owner.id,revision);
  throw new Error('Open de nieuwste versie van het paneelontwerp.');
 }

 /** Local drafts left after a handover are not registrations. */
 #local(id){
  const {hardware,state,homeyConnection,homeySnapshot}=this.runtime.data;
  const record=hardware?.panels?.[id];
  if(!/^[a-f0-9]{6}$/.test(id)||record?.kind!=='studio'||record.homeyControllerId||
     record.controller?.host==='home-assistant'||!hardware.http?.panels?.[id]?.key||
     (homeyConnection&&homeySnapshot?.paired?.some(item=>String(item?.id||item).replace(/^btn_/,'')===id)))return;
  return state.panels.find(panel=>panel.id===id&&!panel.demo);
 }

 /** Combines registrations without transferring design ownership or querying physical panels. */
 async index(){
  const runtime=this.runtime;
  const remote=await runtime.homeAssistant.panels().catch(()=>runtime.homeAssistant.status().panels||[]);
  const {state,linkedHaPanelIds,homeAssistantConnection}=runtime.data;
  const registered=state.panels.filter(panel=>this.#local(panel.id));
  const statuses=registered.length&&runtime.data.homeyConnection?runtime.publication():[];
  const local=registered.map(panel=>({
   id:panel.id,name:panel.name,controller:'desktop',
   statusKey:statuses.filter(item=>item.id===panel.id).map(item=>[
    item.available,item.firmware,item.configurationRevision,item.savedRevision,item.activeRevision,item.needsDeploy,
   ]).flat(),
   hue:usesHue(panel),
  }));
  const panels=[...local,...remote.filter(panel=>panel.controller==='home-assistant'&&!local.some(item=>item.id===panel.id))];
  return {panels,assistantIds:homeAssistantConnection?linkedHaPanelIds||[]:[]};
 }

 /** Keeps catalogue, weather, writes and placement on the selected panel's local controller. */
 async #desktop(method,body){
  const {panelId,action,expectedOwner,expectedRevision,state,sources,hardwareOnly}=body;
  const runtime=this.runtime;
  if(typeof panelId!=='string'||!this.#local(panelId))throw new Error('Paneel niet gevonden.');
  const owner={kind:'desktop',id:'local'};
  if(method==='GET'&&hardwareOnly)return {owner,panelId,hardware:await runtime.panels.native.readInventory(panelId)};
  if(method==='POST'&&action==='search')return runtime.weather.search(body.query,body.provider);
  if(method==='POST'&&action==='select')return runtime.weather.select(body.location);
  if(method==='GET'&&action==='catalogue')return LocalPreview.catalogue(runtime);
  if(method==='POST'&&action==='values')return LocalPreview.values(runtime,sources);
  if(method==='POST'&&!sameOwner(owner,expectedOwner))throw new Error('Open het paneel opnieuw.');
  if(method==='POST'&&action==='restart')return runtime.panels.restartPanel(panelId);
  if(method==='POST'&&['place','remove'].includes(action)){
   if(Design.read(runtime.data.state,panelId,owner).revision!==expectedRevision)
    throw new Error('Dit paneelontwerp is elders gewijzigd. Open de nieuwste versie.');
   if(action==='remove'){
    await runtime.panels.remove(panelId);
    return {removed:true};
   }
   const operationId=randomBytes(16).toString('hex');
   await runtime.deploy(panelId,operationId);
   const job=runtime.placement.status(operationId);
   if(job.status!=='succeeded')throw new Error(job.error||'Plaatsen mislukt.');
   return {placed:true,panelStatus:runtime.publication().find(item=>item.id===panelId)};
  }
  if(action)throw new Error('Ongeldige paneelbewerking.');
  if(method==='POST')runtime.save(Design.merge(runtime.data.state,panelId,state,expectedRevision));
  const snapshot=Design.read(runtime.data.state,panelId,owner);
  snapshot.designSupport=require('../vendor/studio/settings/design-support').describe('desktop',require('../package.json').version);
  snapshot.panelStatus=runtime.publication().find(item=>item.id===panelId);
  snapshot.customIcons=runtime.data.customIcons||[];
  snapshot.dateTime=hueClock(runtime.data,snapshot.state.panels[0]);
  return {snapshot};
 }

 /** Dispatches each workspace to the installation that stores its design. */
 async request(method,body,discard=false){
  const {controller,panelId,peerId,expectedOwner,expectedRevision,state,hardwareOnly}=body;
  if(body.action==='remove'&&(method!=='POST'||discard||body.confirm!==true||peerId!==undefined||
     !['desktop','home-assistant'].includes(controller)))throw new Error('Controleer het gekozen paneel.');
  if(controller==='desktop')return this.#desktop(method,body);
  if(!owners.includes(controller)||typeof panelId!=='string'||!/^(?:btn_)?[a-f0-9]{6}$/.test(panelId)||
     (controller==='home-assistant'&&panelId.startsWith('btn_'))||
     (peerId!==undefined&&(controller!=='home-assistant'||typeof peerId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(peerId))))
   throw new Error('Choose a panel and its controller.');
  const {runtime}=this;
  const homey=runtime.data.homeyConnection;
  if(peerId&&!homey?.controllerId)throw new Error('Authorise this computer in Homey.');
  const key=peerId?'via-homey:'+homey.controllerId+':'+peerId+':'+panelId:controller+':'+panelId;
  // Keep the draft and the last confirmed snapshot apart until the owner acknowledges the save.
  const entries=runtime.data.panelWorkspaces??={};
  if(this.pending.has(key))throw new Error('Wait for the current panel request.');
  this.pending.add(key);
  try{
   const cached=entries[key];
   if(body.action==='restart'){
    if(method!=='POST'||peerId||controller!=='home-assistant'||!sameOwner(cached?.snapshot?.owner,expectedOwner)||
       cached.snapshot.panelId!==panelId)throw new Error('Controleer het gekozen paneel.');
    return runtime.homeAssistant.request('POST','/studio/diagnostics',{action:'panel-restart',panelId,ownerId:expectedOwner.id});
   }
   if(body.action==='remove'){
    const config=runtime.data.homeAssistantConnection;
    if(!config||!sameOwner(cached?.snapshot?.owner,expectedOwner)||cached.snapshot.revision!==expectedRevision||
       cached.snapshot.panelId!==panelId||cached.draft)throw new Error('Open de nieuwste versie van het paneelontwerp.');
    const {syncRevision}=await runtime.homeAssistant.request('GET','/studio/status',{});
    const latest=await runtime.homeAssistant.workspace('GET',{panelId,knownRevision:expectedRevision});
    if(!syncRevision||!latest?.unchanged||latest.panelId!==panelId||!sameOwner(latest.owner,expectedOwner)||
       latest.revision!==expectedRevision||config!==runtime.data.homeAssistantConnection)
     throw new Error('Dit paneelontwerp is elders gewijzigd. Open de nieuwste versie.');
    await runtime.homeAssistant.request('POST','/studio/panel/remove',{panelId,expectedRevision:syncRevision});
    if(config===runtime.data.homeAssistantConnection){
     delete entries[key];
     runtime.data.linkedHaPanelIds=runtime.data.linkedHaPanelIds?.filter(id=>id!==panelId);
     runtime.data.linkedHaPanels=runtime.data.linkedHaPanels?.filter(panel=>panel.id!==panelId);
     runtime.persist();
    }
    return {removed:true};
   }
   const put=entry=>{entries[key]=entry;runtime.persist();};
   const retain=entry=>{
    if(!discard)return entry;
    if(!sameOwner(entry.snapshot.owner,expectedOwner)||entry.snapshot.revision!==expectedRevision)
     throw new Error('Dit paneelontwerp is elders gewijzigd. Open de nieuwste versie.');
    const updated={snapshot:entry.snapshot,...(entry.previousDraft?{previousDraft:entry.previousDraft}:{})};
    put(updated);
    return updated;
   };
   const write=method==='POST';
   if(write&&(!cached?.snapshot||!sameOwner(cached.snapshot.owner,expectedOwner)||
              cached.snapshot.revision!==expectedRevision||!state||state.panels?.length!==1||
              state.panels[0]?.id!==cached.snapshot.panelId))
    throw new Error('Open the latest version of the panel design.');
   const payload={panelId:cached?.snapshot?.panelId||panelId,...(peerId?{peerId}:{})};
   if(method==='GET'&&hardwareOnly===true)payload.hardwareOnly=true;
   if(write){
    Object.assign(payload,{expectedOwner,expectedRevision,state});
    const previousDraft=cached.draft&&cached.draft.expectedRevision!==expectedRevision?cached.draft:cached.previousDraft;
    put({...cached,...(previousDraft?{previousDraft}:{}),draft:{expectedOwner,expectedRevision,state:structuredClone(state)}});

   }else if(cached?.snapshot&&!payload.hardwareOnly)payload.knownRevision=cached.snapshot.revision;
   let response;
   try{
    response=controller==='homey'
     ?await runtime.homey.call(method,'/studio/controller/panel-workspace',payload,AbortSignal.timeout(12000))
     :peerId?await runtime.homey.peerWorkspace(method,payload):await runtime.homeAssistant.workspace(method,payload);
   }catch(error){
    if(method==='GET'&&!payload.hardwareOnly&&!discard&&cached?.snapshot)return {...cached,offline:true};
    throw error;
   }
   if(peerId&&runtime.data.homeyConnection!==homey)throw new Error('The Homey connection changed. Open the panel again.');
   if(payload.hardwareOnly){
    if(response?.panelId!==payload.panelId||response.owner?.kind!==controller||
       (peerId&&response.owner.id!==peerId)||(cached?.snapshot&&!sameOwner(response.owner,cached.snapshot.owner))||!response.hardware)
     throw new Error('De controller kon de hardware van dit paneel niet uitlezen.');
    return response;
   }
   if(!response||response.owner?.kind!==controller||typeof response.owner.id!=='string'||!response.owner.id||
      typeof response.revision!=='string'||!/^[a-f0-9]{64}$/.test(response.revision)||
      response.panelId!==payload.panelId||(peerId&&response.owner.id!==peerId)||
      (write&&(!sameOwner(response.owner,expectedOwner)||response.unchanged)))
    throw new Error('The controller returned a different panel.');
   if(response.unchanged){
    if(!cached?.snapshot||!sameOwner(response.owner,cached.snapshot.owner)||response.revision!==cached.snapshot.revision)
     throw new Error('The controller returned an unknown panel version.');
    // An app update can leave the design revision untouched.
    const refreshed={...cached,snapshot:{...cached.snapshot,designSupport:response.designSupport,deviceChoices:response.deviceChoices}};
    if(controller==='home-assistant'&&!peerId&&!discard){
     // A deployment may change status without changing the editable workspace revision.
     const status=await runtime.homeAssistant.request('GET','/studio/status',{}).catch(()=>null);
     const panelStatus=status?.panels?.find(panel=>panel.id===panelId);
     if(panelStatus)refreshed.snapshot.panelStatus=panelStatus;
    }
    return retain(refreshed);
   }
   if(response.state?.panels?.length!==1||response.state.panels[0]?.id!==payload.panelId)
    throw new Error('The controller returned an invalid panel design.');
   const pending=entries[key];
   const entry={snapshot:response,...(!write&&pending?.draft?{draft:pending.draft}:{}),
    ...(pending?.previousDraft?{previousDraft:pending.previousDraft}:{})};
   if(discard)return retain(entry);
   put(entry);
   return entry;
  }finally{this.pending.delete(key);}
 }
}

module.exports=PanelWorkspace;
