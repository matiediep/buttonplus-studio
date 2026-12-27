'use strict';

const WebSocket=require('ws');
const {linkStudioPeers,revokeStudioPeers}=require('./studio-peer-link.cjs');
const panelSummary=require('../vendor/studio/lib/StudioPanelSummary');
const normalizeHomeAssistantAddress=require('../vendor/studio/settings/home-assistant-address');

function websocketAddress(input) {
 let url;
 try{url=new URL(normalizeHomeAssistantAddress(input));}catch{throw new Error('Enter the base URL of Home Assistant.');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||
    url.search||url.hash||url.pathname!=='/')throw new Error('Enter the base URL of Home Assistant.');
 const local=/^(?:localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname);
 if(url.protocol==='http:'&&!local)throw new Error('Use HTTPS or the local IP address of Home Assistant.');
 url.protocol=url.protocol==='https:'?'wss:':'ws:';
 url.pathname='/api/websocket';
 return url;
}

 /** Authenticate and, for Desktop profiles, verify the HA installation on this socket before sending any panel data. */
function exchangeRequests(url,token,first,next,maxPayload=1024*1024,timeoutMs=12000,identify) {
 return new Promise((resolve,reject)=>{
  const socket=new WebSocket(websocketAddress(url),{handshakeTimeout:5000,maxPayload});
  let finished=false,id=0,authenticated=false;
  const timeout=setTimeout(()=>finish(new Error('Home Assistant did not respond.')),timeoutMs);
  function finish(error,result){
   if(finished)return;
   finished=true;
   clearTimeout(timeout);
   socket.close();
   if(error)reject(error);else resolve(result);
  }
  function send({method,route,body,message}){
   socket.send(JSON.stringify({...(message||{type:'buttonplus_studio/request',method,route,body}),id:++id}));
  }
  socket.on('error',()=>finish(new Error('Could not connect to Home Assistant.')));
  socket.on('close',()=>finish(new Error('Home Assistant closed the connection.')));
  socket.on('message',bytes=>{
   if(finished)return;
   try{
    const message=JSON.parse(bytes);
    if(message?.type==='auth_required'&&!authenticated){
     socket.send(JSON.stringify({type:'auth',access_token:token}));
    }else if(message?.type==='auth_ok'&&!authenticated){
     authenticated=true;
     send(identify?{method:'GET',route:'/studio/controller/identity',body:{}}:first);
    }else if(message?.type==='auth_invalid')finish(new Error('Home Assistant refused the access token.'));
    else if(authenticated&&message?.type==='result'&&message.id===id){
     // Only an authenticated response to our Studio command can identify a missing handler.
     if(message.success===false&&message.error?.code==='unknown_command')
      return finish(new Error('Home Assistant accepted your token but could not find the Button+ Studio integration. Check that it is installed, enabled and up to date, then try again.'));
     if(!message.success)return finish(new Error(message.error?.message||'Install the current Button+ Studio integration in Home Assistant.'));
     if(identify&&id===1){
      if(message.result?.kind!=='home-assistant')throw new Error('Choose the matching installation.');
      identify('home-assistant',message.result.id);
      return send(first);
     }
     if(id===(identify?2:1)&&next)return send(next(message.result));
     finish(null,message.result);
    }
   }catch(error){finish(error);}
  });
 });
}

async function exchange(url,token,panels,identify){
 let registeredIds;
 const result=await exchangeRequests(url,token,{method:'GET',route:'/studio/configuration',body:{}},configuration=>{
  if(!Array.isArray(configuration?.panels))throw new Error('Invalid panel list from Home Assistant.');
  registeredIds=configuration.panels.filter(panel=>panel?.demo===false).map(panel=>panel.id);
  return {method:'POST',route:'/ha/controller/link',body:{panels}};
 },undefined,undefined,identify);
 return {panels:result?.panels,registeredIds};
}

/** Share verified inventories only while the home owning this request is active. */
async function linkHomeAssistant(runtime,{url,token},connect=exchange) {
 if(typeof token!=='string'||!token||token.length>2048)throw new Error('Enter a Home Assistant access token.');
 const homey=runtime.data.homeyConnection;
 const homeyPanels=homey?await runtime.homey.call('GET','/studio/controller/panels',{},AbortSignal.timeout(3000)).catch(()=>[]):[];
 if(runtime.homeReads?.signal.aborted)throw new Error('Open the current home again.');
 const homeyPanelIds=new Set(homeyPanels.map(panel=>panel.id.replace(/^btn_/,'')));
 const localPanels=(await Promise.all(Object.entries(runtime.data.nativeApplied||{}).map(async([id,placed])=>{
  const record=runtime.data.hardware.panels[id];
  if(!record||record.homeyControllerId||homeyPanelIds.has(id)||record.controller?.host==='home-assistant'||
     !runtime.panels?.httpPanels?.selected(id))return null;
  const status=await runtime.panels.native.readDesign(id).catch(()=>null);
  if(status?.subarray(0,4).toString('hex')!==placed.token)return null;
  const summary=panelSummary('desktop',id,placed.state,placed.token,record.firmware);
  if(!summary)return null;
  const {savedRevision,activeRevision}=runtime.publication().find(item=>item.id===id)||{};
  return {...summary,savedRevision,activeRevision};
 }))).filter(Boolean);
 if(runtime.homeReads?.signal.aborted)throw new Error('Open the current home again.');
 const panels=[...homeyPanels,...localPanels];
 const result=await connect(url,token,panels,runtime.identifyInstallation);
 const validId=id=>typeof id==='string'&&/^[a-f0-9]{6}$/.test(id);
 if(!Array.isArray(result?.registeredIds)||result.registeredIds.length>100||!result.registeredIds.every(validId)||
    !Array.isArray(result?.panels)||result.panels.length>100||
    result.panels.some(panel=>!panel||!validId(panel.id)||panel.controller!=='home-assistant'||
     !Array.isArray(panel.pages)||panel.pages.some(page=>!page||!Array.isArray(page.devices))))
  throw new Error('Invalid panel list from Home Assistant.');
 // A panel can be registered while offline. Only the displayed summaries require a confirmed design.
 const ids=[...new Set(result.registeredIds)].sort();
 if(homey&&homey===runtime.data.homeyConnection){
  const last=runtime.linkedHaHomey;
  if(last?.connection!==homey||last.ids.join()!==ids.join()){
   try{
    await runtime.homey.call('POST','/studio/controller/linked-ha',{ids},AbortSignal.timeout(3000));
    runtime.linkedHaHomey={connection:homey,ids};
   }catch{/* Retry the inventory update when Homey is reachable again. */}
  }
 }
 if(JSON.stringify(runtime.data.linkedHaPanels)!==JSON.stringify(result.panels)||
    JSON.stringify(runtime.data.linkedHaPanelIds)!==JSON.stringify(ids)){
  runtime.data.linkedHaPanels=result.panels;
  runtime.data.linkedHaPanelIds=ids;
  runtime.persist();
 }
 return {shared:panels.length,panels:result.panels};
}

class HomeAssistantConnection {
 constructor(runtime,secrets){
  this.runtime=runtime;
  this.secrets=secrets;
  this.connected=false;
 }
 status(){
  const url=this.runtime.data.homeAssistantConnection?.url;
  const inherited=this.inherited;
  const disconnecting=Boolean(this.runtime.data.studioPeerLink?.revocation)||this.revoking;
  if(!url&&inherited?.homey===this.runtime.data.homeyConnection&&inherited?.configured)
   return {connected:inherited.connected,panels:inherited.panels,viaHomey:true};
  return {url,connected:this.connected,panels:url?this.runtime.data.linkedHaPanels||[]:[],
   ...(disconnecting?{peerLink:'disconnecting'}:this.connected&&this.peerLink?{peerLink:this.peerLink}:{})};
 }
 /** Connect the verified installation and remember the encrypted grant. */
 async link(url,token){
  if(this.runtime.transferringPanel)throw new Error('Wait for the panel operation to finish.');
  const address=websocketAddress(url);
  address.protocol=address.protocol==='wss:'?'https:':'http:';
  return this.run(async()=>{
   if(typeof token!=='string'||!token||token.length>2048)throw new Error('Enter a Home Assistant access token.');
   const encrypted=await this.secrets?.encrypt(token);
   if(!encrypted)throw new Error('Secure storage for the Home Assistant access token is unavailable.');
   const revocation=this.runtime.data.studioPeerLink;
   if(revocation?.revocation){
    const [,id]=JSON.parse(revocation.fingerprint);
    const identity=await exchangeRequests(address.origin,token,{method:'GET',route:'/studio/controller/identity',body:{}});
    if(identity?.kind!=='home-assistant'||identity.id!==id)
     throw new Error('Open dezelfde Home Assistant-installatie om de koppeling in te trekken.');
    this.runtime.data.homeAssistantConnection={url:address.origin,token:encrypted};
    this.runtime.persist();
    return this.finishDisconnect();
   }
   const result=await linkHomeAssistant(this.runtime,{url:address.origin,token});
   this.runtime.data.homeAssistantConnection={url:address.origin,token:encrypted};
   this.runtime.persist();
   this.connected=true;
   void this.connectPeers();
   return result;
  });
 }
 async refreshInherited(force=false){
  const {homeyConnection:homey,homeAssistantConnection:direct}=this.runtime.data;
  if(direct||!homey)return this.status();
  if(this.inheritedPending?.homey===homey)return this.inheritedPending.request;
  if(!force&&this.inherited?.homey===homey&&Date.now()-this.inherited.checkedAt<60000)
   return this.status();
  const previous=this.inherited?.homey===homey?this.inherited:null;
  const update=({configured,connected,panels})=>{
   if(this.runtime.data.homeyConnection===homey&&!this.runtime.data.homeAssistantConnection)
    this.inherited={homey,configured,connected,panels,checkedAt:Date.now()};
  };
  const entry={homey};
  this.inheritedPending=entry;
  entry.request=(async()=>{
   try{
    const result=await this.runtime.homey.peerWorkspace('GET');
    if(!Array.isArray(result?.panels))throw new Error('Invalid Studio panel list.');
    const panels=result.panels.filter(panel=>panel?.controller==='home-assistant'&&
     typeof panel.id==='string'&&/^[a-f0-9]{6}$/.test(panel.id)&&
     typeof panel.peerId==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(panel.peerId)&&typeof panel.name==='string');
    update({configured:result.configured===true,connected:result.connected===true,
     panels:result.connected===true||!result.configured?panels:previous?.panels||[]});
   }catch{
    update({configured:previous?.configured||false,connected:false,panels:previous?.panels||[]});
   }finally{
    if(this.inheritedPending===entry)this.inheritedPending=null;
   }
   return this.status();
  })();
  return entry.request;
 }
 async panels(){
  if(!this.runtime.data.homeAssistantConnection){
   const status=await this.refreshInherited();
   return status.panels;
  }
  const result=await this.request('GET','/studio/controller/workspaces',{});
  return result.panels||[];
 }
 async refresh(){
  if(this.pending)return this.pending;
  if(this.runtime.data.studioPeerLink?.revocation)return this.disconnect();
  const config=this.runtime.data.homeAssistantConnection;
  if(!config)return this.refreshInherited(true);
  return this.run(async()=>{
   try{
    const token=await this.secrets.decrypt(config.token);
    await linkHomeAssistant(this.runtime,{url:config.url,token});
    this.connected=true;
    void this.connectPeers();
    return this.status();
   }catch(error){
    this.connected=false;
    throw error;
   }
  });
 }
 async request(method,route,body){
  const config=this.runtime.data.homeAssistantConnection;
  if(!config)throw new Error('Connect to Home Assistant first.');
  const token=await this.secrets.decrypt(config.token);
  return exchangeRequests(config.url,token,{method,route,body},undefined,6*1024*1024,undefined,this.runtime.identifyInstallation);
 }
 workspace(method,body){
  return this.request(method,'/studio/controller/panel-workspace',body);
 }
 /** Places the verified draft using the existing Home Assistant action. */
 async placePanel(panelId,ownerId,revision){
  const config=this.runtime.data.homeAssistantConnection;
  if(!config)throw new Error('Koppel Home Assistant rechtstreeks aan Desktop.');
  const checked=await this.workspace('GET',{panelId,knownRevision:revision});
  if(checked?.owner?.kind!=='home-assistant'||checked.owner.id!==ownerId||
     checked.panelId!==panelId||checked.revision!==revision||!checked.unchanged||
     config!==this.runtime.data.homeAssistantConnection)
   throw new Error('Het ontwerp van dit paneel is gewijzigd. Open de nieuwste versie.');
  const token=await this.secrets.decrypt(config.token);
  const result=await exchangeRequests(config.url,token,{message:{type:'config/device_registry/list'}},devices=>{
   const matches=Array.isArray(devices)?devices.filter(device=>device.config_entries?.includes(ownerId)&&
    device.identifiers?.some(id=>id[0]==='buttonplus_studio'&&id[1]===panelId)):[];
   if(matches.length!==1||!matches[0].id||config!==this.runtime.data.homeAssistantConnection)
    throw new Error('Home Assistant kon het gekoppelde paneel niet vinden.');
   return {message:{type:'call_service',domain:'buttonplus_studio',service:'deploy_design',
    service_data:{device_id:matches[0].id},return_response:true}};
  },6*1024*1024,180000);
  if(result?.response?.status!=='placed')throw new Error('Home Assistant heeft de plaatsing niet bevestigd.');
  return result.response;
 }

 /** Start peer verification only while both controller sessions are active. */
 async connectPeers(){
  if(this.runtime.homeReads?.signal.aborted)return;
  const homey=this.runtime.data.homeyConnection,assistant=this.runtime.data.homeAssistantConnection;
  if(!homey||!assistant||!this.connected||this.revoking||this.runtime.data.studioPeerLink?.revocation)return;
  if(this.peerPending)return this.peerPending;
  if(this.verifiedPeers?.homey===homey&&this.verifiedPeers.assistant===assistant)return;
  this.peerLink='connecting';
  this.peerPending=(async()=>{
   try{
    if(await linkStudioPeers(this.runtime,homey,assistant)){
     this.verifiedPeers={homey,assistant};
     this.peerLink='connected';
    }
   }catch{
    if(this.runtime.data.homeyConnection===homey&&this.runtime.data.homeAssistantConnection===assistant)
     this.peerLink='unavailable';
   }
  })().finally(()=>{this.peerPending=null;});
  return this.peerPending;
 }
 async run(operation){
  if(this.pending)throw new Error('A Home Assistant connection check is already running.');
  this.pending=operation();
  try{return await this.pending;}
  finally{this.pending=null;}
 }
 async disconnect(){
  if(this.runtime.transferringPanel)throw new Error('Wait for the panel operation to finish.');
  return this.run(()=>this.finishDisconnect());
 }
 async finishDisconnect(){
  this.revoking=true;
  try{
   if(this.peerPending)await this.peerPending;
   await revokeStudioPeers(this.runtime);
   delete this.runtime.data.homeAssistantConnection;
   delete this.runtime.data.linkedHaPanels;
   delete this.runtime.data.linkedHaPanelIds;
   this.runtime.linkedHaHomey=null;
   this.runtime.persist();
   this.connected=false;
   this.peerLink=null;
   this.verifiedPeers=null;
  }finally{this.revoking=false;}
  return this.status();
 }
}

module.exports={HomeAssistantConnection,linkHomeAssistant,websocketAddress};
