'use strict';

const {randomBytes}=require('node:crypto');

const identity='/studio/controller/identity';
const establish='/studio/controller/peer';
const discover='/studio/controller/peer-workspace';

function peerUrl(address,port){
 const local=/^(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(address);
 if(!local||require('node:net').isIP(address)!==4||port!==49880)
  throw new Error('Home Assistant needs a LAN address reachable from Homey.');
 return `http://${address}:${port}`;
}

async function linkStudioPeers(runtime,homey,assistant){
 const homeyRequest=(method,route,body)=>runtime.homey.call(method,route,body,AbortSignal.timeout(12000));
 const haRequest=(method,route,body)=>runtime.homeAssistant.request(method,route,body);
 const [left,right]=await Promise.all([homeyRequest('GET',identity,{}),haRequest('GET',identity,{})]);
 if(left?.kind!=='homey'||right?.kind!=='home-assistant'||typeof left.id!=='string'||typeof right.id!=='string')
  throw new Error('Install compatible versions of Button+ Studio on both controllers.');
 const url=peerUrl(right.address,right.studioPort);
 const fingerprint=JSON.stringify([left.id,right.id,homey.address,url]);
 let link=runtime.data.studioPeerLink;
 if(link?.revocation)return false;
 const current=()=>!runtime.homeAssistant.revoking&&homey===runtime.data.homeyConnection&&assistant===runtime.data.homeAssistantConnection;
 if(!current())return false;
 if(link?.fingerprint!==fingerprint){
  const pair={toHa:randomBytes(32).toString('hex'),toHomey:randomBytes(32).toString('hex'),grant:randomBytes(16).toString('hex')};
  const encrypted=await runtime.homeAssistant.secrets.encrypt(JSON.stringify(pair));
  if(!encrypted)throw new Error('Secure storage for the Studio connection keys is unavailable.');
  if(!current())return false;
  link={fingerprint,encrypted};
  runtime.data.studioPeerLink=link;
  runtime.persist();
 }
 const {toHa,toHomey,grant}=JSON.parse(await runtime.homeAssistant.secrets.decrypt(link.encrypted));
 if(!current())return false;
 await Promise.all([
  homeyRequest('POST',establish,{id:right.id,url,inboundKey:toHomey,outboundGrant:grant,outboundKey:toHa}),
  haRequest('POST',establish,{id:left.id,address:homey.address,inboundGrant:grant,inboundKey:toHa,outboundKey:toHomey}),
 ]);
 if(!current())return false;
 const discovered=await Promise.all([
  homeyRequest('GET',discover,{peerId:right.id}),
  haRequest('GET',discover,{peerId:left.id}),
 ]);
 if(!discovered.every(result=>Array.isArray(result?.panels)))throw new Error('The controllers could not verify the Studio link.');
 return current();
}

// A pending withdrawal contains controller IDs and the old grant ID, never either access key.
const attempts=new WeakMap();

/** Retry only the original grant, once per side at a time, using an available authenticated session. */
async function revokeStudioPeers(runtime,side,session=runtime,entries=runtime.data.pendingPeerRevocations){
 const {data}=session;
 if(runtime.closing||!entries?.length||!['homey','assistant'].includes(side))return;
 const homey=side==='homey';
 const connection=homey?data.homeyConnection:data.homeAssistantConnection;
 if(!connection)return;
 for(const entry of entries){
  if(!entry[side]||homey&&connection.controllerId!==entry.homeyId)continue;
  const next=attempts.get(entry)||{};
  if(next[side]>Date.now())continue;
  attempts.set(entry,next);
  next[side]=Date.now()+60000;
  try{
   const expectedGrant=await runtime.homeAssistant.secrets.decrypt(entry.grant);
   if(!/^[a-f0-9]{32}$/.test(expectedGrant)||runtime.closing||
      connection!==(homey?data.homeyConnection:data.homeAssistantConnection))continue;
   const body={id:homey?entry.assistantId:entry.homeyId,
    expectedController:homey?entry.homeyId:entry.assistantId,expectedGrant};
   const reply=homey?await session.homey.call('POST',establish+'/revoke',body,AbortSignal.timeout(12000)):
    await session.homeAssistant.request('POST',establish+'/revoke',body);
   if(!runtime.closing&&reply?.revoked===true)confirm(runtime,entry,side);
  }catch{/* Retry after a successful controller refresh. */}
 }
}

/** Ignore late replies from a closed profile and keep newer grants untouched. */
function confirm(runtime,entry,side){
 const {data}=runtime;
 if(runtime.closing||!data.pendingPeerRevocations?.includes(entry))return;
 entry[side]=false;
 if(!entry.homey&&!entry.assistant){
  data.pendingPeerRevocations=data.pendingPeerRevocations.filter(item=>item!==entry);
  if(!data.pendingPeerRevocations.length)delete data.pendingPeerRevocations;
 }
 runtime.persist();
}

/** Commit local sign-out and its retry record together before contacting either controller. */
async function disconnectController(runtime,side){
 const {data,homeAssistant:ha}=runtime;
 const homey=side==='homey';
 if(runtime.transferringPanel||runtime.operationBusy||runtime.usbBusy||runtime.firmware?.busy||ha.revoking)
  throw new Error('Wait for the panel operation to finish.');
 ha.revoking=true;
 try{
  const link=data.studioPeerLink;
  const previous={homeyConnection:data.homeyConnection,homeAssistantConnection:data.homeAssistantConnection};
  let entry;
  if(link){
   const [homeyId,assistantId]=JSON.parse(link.fingerprint);
   const {grant}=JSON.parse(await ha.secrets.decrypt(link.encrypted));
   if(!/^[a-f0-9]{32}$/.test(grant))throw new Error('Invalid Studio link.');
   entry={homeyId,assistantId,grant:await ha.secrets.encrypt(grant),
    homey:!link.revocation?.homey,assistant:!link.revocation?.assistant};
   if(!entry.grant)throw new Error('Secure storage is unavailable.');
  }
  if(runtime.closing||link!==data.studioPeerLink||previous.homeyConnection!==data.homeyConnection||
     previous.homeAssistantConnection!==data.homeAssistantConnection)throw new Error('Open the current home again.');
  const fields=homey?['homeyConnection']:['homeAssistantConnection','linkedHaPanels','linkedHaPanelIds'];
  fields.push('studioPeerLink');
  const rollback=Object.fromEntries(fields.map(key=>[key,data[key]]));
  const pending=data.pendingPeerRevocations;
  for(const key of fields)delete data[key];
  if(entry&&(entry.homey||entry.assistant))data.pendingPeerRevocations=[...(data.pendingPeerRevocations||[]),entry];
  try{runtime.persist();}
  catch(error){
   if(pending)data.pendingPeerRevocations=pending;else delete data.pendingPeerRevocations;
   Object.assign(data,rollback);
   throw error;
  }
  ha.inherited=null;
  ha.peerLink=null;
  ha.verifiedPeers=null;
  runtime.linkedHaHomey=null;
  if(homey)runtime.homey.status={connected:false};
  else ha.connected=false;
  // One bounded attempt may use the session being closed. Never persist its credentials for retry.
  if(entry&&(entry.homey||entry.assistant)){
   const session={data:previous};
   session.homey=homey?new (require('./homey-connection.cjs'))(session):runtime.homey;
   session.homeAssistant=homey?ha:new (require('./home-assistant-link.cjs').HomeAssistantConnection)(session,ha.secrets);
   // Finish any peer installation already sent before withdrawing that exact grant.
   const cleanup=async()=>{
    await ha.peerPending;
    await Promise.all(['homey','assistant'].map(key=>revokeStudioPeers(runtime,key,key===side?session:runtime,[entry])));
   };
   void cleanup().catch(()=>{/* Pending work survives restart. */});
  }
  runtime.forgetInstallation?.(homey?'homey':'home-assistant');
 }finally{ha.revoking=false;}
}

module.exports={linkStudioPeers,revokeStudioPeers,disconnectController,peerUrl};
