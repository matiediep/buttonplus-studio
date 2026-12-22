'use strict';

const {createCipheriv,createDecipheriv,randomBytes}=require('node:crypto');
const fetch=require('./StudioFetch');

const setting='studioPanelWorkspacePeers';
const inventorySetting='studioPeerPanelInventory';
const keyPattern=/^[a-f0-9]{64}$/;
const grantPattern=/^[a-f0-9]{32}$/;
const peerIdPattern=/^[a-zA-Z0-9_-]{1,80}$/;
const prefix='buttonplus-studio-peer/v1/';
const workspaceRoute='/studio/controller/panel-workspace';

function peerAddress(input){
 const url=new URL(input);
 const local=/^(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname);
 if(url.pathname!=='/'||url.username||url.password||url.search||url.hash||
    (url.protocol!=='https:'&&(url.protocol!=='http:'||!local)))throw new Error('Gebruik het lokale adres of een HTTPS-adres van Home Assistant.');
 return url.origin;
}

function install(settings,body){
 const {id,url,inboundKey,outboundGrant,outboundKey}=body;
 if(typeof id!=='string'||!peerIdPattern.test(id)||
    typeof inboundKey!=='string'||!keyPattern.test(inboundKey)||
    typeof outboundKey!=='string'||!keyPattern.test(outboundKey)||
    typeof outboundGrant!=='string'||!grantPattern.test(outboundGrant)||inboundKey===outboundKey)
  throw new Error('Ongeldige Studio-koppeling.');
 const peers=settings.get(setting)||{};
 const entry={id,url:peerAddress(url),inboundKey,outboundGrant,outboundKey};
 if(!Object.hasOwn(peers,id)&&Object.keys(peers).length>=8)throw new Error('Er zijn te veel gekoppelde Studio-installaties.');
 if(JSON.stringify(peers[id])!==JSON.stringify(entry))settings.set(setting,{...peers,[id]:entry});
 return {linked:true};
}

function revoke(settings,id,expectedGrant){
 if(typeof id!=='string'||!peerIdPattern.test(id)||
    (expectedGrant!==undefined&&(typeof expectedGrant!=='string'||!grantPattern.test(expectedGrant))))
  throw new Error('Ongeldige Studio-koppeling.');
 const peers={...(settings.get(setting)||{})};
 if(expectedGrant!==undefined&&Object.hasOwn(peers,id)&&peers[id].outboundGrant!==expectedGrant)
  return {revoked:true};
 for(const key of [inventorySetting,'studioTemplateDevices']){
  const entries=settings.get(key)||{};
  if(Object.hasOwn(entries,id)){
   const next={...entries};
   delete next[id];
   settings.set(key,next);
  }
 }
 if(Object.hasOwn(peers,id)){
  delete peers[id];
  if(!Object.keys(peers).length)settings.set('studioLinkedHaPanels',[]);
  settings.set(setting,peers);
 }
 return {revoked:true};
}

function authorizedPeer(settings,token,same){
 if(typeof token!=='string'||!keyPattern.test(token))return undefined;
 return Object.values(settings.get(setting)||{}).find(entry=>same(entry.inboundKey,token))?.id;
}

function authorize(settings,token,same){
 return Boolean(authorizedPeer(settings,token,same));
}

function templateTarget(source){
 const Model=require('../settings/display-model');
 if(Model.templateSourceController(source)!=='Homey'||typeof source!=='string')return undefined;
 const [id,capability]=source.split('|');
 return capability&&/^(?:studio-light-room:)?[a-f0-9-]{36}$/i.test(id)?id:undefined;
}

function templateScope(settings,peerId,panelId){
 if(typeof peerId!=='string'||!Object.hasOwn(settings.get(setting)||{},peerId)||
    typeof panelId!=='string'||!/^[a-f0-9]{6}$/.test(panelId))
  throw new Error('Kies een gekoppeld Home Assistant-paneel.');
 return settings.get('studioTemplateDevices')?.[peerId]?.[panelId]||[];
}

async function allowTemplateDevices(studio,{peerId,panelId,sources}){
 const settings=studio.homey.settings;
 templateScope(settings,peerId,panelId);
 if(!Array.isArray(sources)||!sources.length||sources.length>128||sources.some(source=>!templateTarget(source)))
  throw new Error('Kies geldige Homey-apparaten voor dit paneel.');
 const {devices}=await studio.previewValues(sources);
 const readable=new Set(devices.flatMap(device=>device.capabilities.filter(cap=>cap.getable).map(cap=>device.id+'|'+cap.id)));
 if(sources.some(source=>!readable.has(source)))throw new Error('Kies beschikbare Homey-apparaten voor dit paneel.');
 const previous=templateScope(settings,peerId,panelId);
 const selected=[...new Set([...previous,...sources.map(templateTarget)])];
 const records=settings.get('studioTemplateDevices')||{};
 const panels=records[peerId]||{};
 if(selected.length>256||(!Object.hasOwn(panels,panelId)&&Object.keys(panels).length>=13))
  throw new Error('Te veel gedeelde Homey-apparaten.');
 settings.set('studioTemplateDevices',{...records,[peerId]:{...panels,[panelId]:selected}});
 return {configured:true};
}

async function templateRead(studio,peerId,{panelId,sources}){
 const allowed=templateScope(studio.homey.settings,peerId,panelId);
 if(!Array.isArray(sources)||!sources.length||sources.length>128||
    sources.some(source=>!allowed.includes(templateTarget(source))))
  throw new Error('Kies deze Homey-bronnen eerst in Studio voor Homey.');
 return studio.previewValues(sources,allowed);
}

async function runTemplateAction(studio,peerId,{panelId,action}){
 const allowed=templateScope(studio.homey.settings,peerId,panelId);
 if(typeof action!=='string'||action.length>1024)throw new Error('Ongeldige paneelactie.');
 const [verb,id,capability]=action.split('|');
 if(verb==='scene-list'&&allowed.includes(templateTarget(id+'|'+capability)))
  return require('./StudioLightScenes').peerChoices(studio,id+'|'+capability);
 if(verb==='scene'&&allowed.includes(templateTarget(id+'|'+capability)))
  return require('./StudioLightScenes').activate(studio,action);
 if(verb==='media-group-control'&&allowed.includes(templateTarget(id+'|'+capability)))
  return studio.controlMediaGroup(action,allowed);
 if(!['toggle','on','off','set','adjust','cover','heat-mode'].includes(verb)||
    !allowed.includes(templateTarget(id+'|'+capability)))
  throw new Error('Dit apparaat is niet gedeeld voor dit paneel.');
 if(capability==='sonos_group_mute'){
  if(!['toggle','on','off'].includes(verb))throw new Error('Ongeldige groepsactie.');
  await studio.buttonActions.executeButtonAction(action,allowed);
 }else await studio.executeButtonAction(action);
 return {ok:true};
}

async function request(settings,method,{peerId,panelId,knownRevision,expectedRevision,expectedOwner,state,hardwareOnly},liveInputs,routeOverride){
 const peers=settings.get(setting)||{};
 if(typeof peerId!=='string'||!Object.hasOwn(peers,peerId))throw new Error('Koppel eerst Home Assistant met Studio.');
 return exchange(peers[peerId],method,{panelId,knownRevision,expectedRevision,expectedOwner,state,hardwareOnly},liveInputs,routeOverride);
}

/** Verify the existing grant at the proposed LAN address before updating only its endpoint. */
async function refreshAddress(settings,peerId,address){
 const peer=settings.get(setting)?.[peerId];
 if(!peer||typeof address!=='string'||!require('node:net').isIPv4(address))
  throw new Error('Ongeldig Home Assistant-adres.');
 const url=peerAddress('http://'+address+':49880');
 const reply=await exchange({...peer,url},'GET',{});
 if(!Array.isArray(reply?.panels))throw new Error('Home Assistant heeft de koppeling niet bevestigd.');
 const peers=settings.get(setting)||{};
 const current=peers[peerId];
 if(!current||current.outboundGrant!==peer.outboundGrant||current.outboundKey!==peer.outboundKey||
    current.inboundKey!==peer.inboundKey||current.url!==peer.url)
  throw new Error('De Studio-koppeling is gewijzigd.');
 if(url!==current.url)settings.set(setting,{...peers,[peerId]:{...current,url}});
 return {verified:true};
}

/** Exchange a protected Studio request with an existing peer or a candidate address. */
async function exchange({url,outboundGrant,outboundKey},method,{panelId,knownRevision,expectedRevision,expectedOwner,state,hardwareOnly},liveInputs,routeOverride){
 const key=Buffer.from(outboundKey,'hex');
 const nonce=randomBytes(12);
 const aad=prefix+outboundGrant;
 const body=liveInputs??(method==='POST'?{panelId,expectedRevision,expectedOwner,state}:{panelId,knownRevision,...(hardwareOnly===true?{hardwareOnly}: {})});
 const route=routeOverride||(liveInputs?'/studio/controller/live-inputs':panelId===undefined?'/studio/controller/workspaces':workspaceRoute);
 const request=Buffer.from(JSON.stringify({time:Date.now(),method,route,body}));
 if(request.length>5*1024*1024)throw new Error('Het Studio-ontwerp is te groot.');
 const cipher=createCipheriv('aes-256-gcm',key,nonce);
 cipher.setAAD(Buffer.from(aad+'/request'));
 const packet=Buffer.concat([nonce,cipher.update(request),cipher.final(),cipher.getAuthTag()]);
 const response=await fetch(url+'/api/buttonplus_studio/peer/'+outboundGrant,{
  method:'POST',redirect:'error',headers:{'Content-Type':'application/octet-stream'},body:packet,timeout:12000,size:6*1024*1024,
 });
 if(!response.ok)throw new Error('Home Assistant accepteert de Studio-koppeling niet.');
 const encrypted=Buffer.from(await response.arrayBuffer());
 if(encrypted.length<28)throw new Error('Ongeldig antwoord van Home Assistant.');
 const decipher=createDecipheriv('aes-256-gcm',key,encrypted.subarray(0,12));
 decipher.setAAD(Buffer.concat([Buffer.from(aad+'/response/'),nonce]));
 decipher.setAuthTag(encrypted.subarray(-16));
 const result=JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(12,-16)),decipher.final()]));
 if(result.error)throw new Error(result.error);
 return result.result;
}
function templateAction(settings,{peerId,panelId,token,action}){
 return request(settings,'POST',{peerId},{panelId,token,action},'/studio/controller/template-action');
}
/** Reads the active remote lamps before resolving a group toggle. */
function readTemplatePower(settings,{peerId,panelId,token,sources}){
 return request(settings,'POST',{peerId},{panelId,token,sources},'/studio/controller/template-read');
}
function livePeer(settings){
 const ids=Object.keys(settings.get(setting)||{});
 if(ids.length!==1)throw new Error('Koppel één Home Assistant-installatie voor deze Home Assistant-bronnen.');
 return ids[0];
}
async function index(settings){
 const entries=Object.entries(settings.get(setting)||{});
 const results=await Promise.allSettled(entries.map(async ([peerId,peer])=>{
  const result=await request(settings,'GET',{peerId});
  if(!Array.isArray(result?.panels))throw new Error('Ongeldige paneellijst van Home Assistant.');
  const panels=result.panels.filter(panel=>panel?.controller==='home-assistant'&&
   typeof panel.id==='string'&&/^[a-f0-9]{6}$/.test(panel.id));
  const current=settings.get(setting)?.[peerId];
  if(current?.outboundGrant!==peer.outboundGrant||current?.outboundKey!==peer.outboundKey)
   throw new Error('De Studio-koppeling is gewijzigd.');
  const inventory=settings.get(inventorySetting)||{};
  const complete=Array.isArray(result.ownedPanelIds)&&result.ownedPanelIds.every(id=>typeof id==='string'&&/^[a-f0-9]{6}$/.test(id));
  const ids=[...new Set(complete?result.ownedPanelIds:[...(inventory[peerId]||[]),...panels.map(panel=>panel.id)])].sort();
  if(JSON.stringify(inventory[peerId]||[])!==JSON.stringify(ids))settings.set(inventorySetting,{...inventory,[peerId]:ids});
  return {complete,panels:panels.map(panel=>({...panel,peerId}))};
 }));
 const current=settings.get(setting)||{};
 const inventoryCurrent=Object.keys(current).length===entries.length&&entries.every(([id,peer])=>
  current[id]?.outboundGrant===peer.outboundGrant&&current[id]?.outboundKey===peer.outboundKey);
 const inventory=settings.get(inventorySetting)||{};
 return {panels:results.flatMap(result=>result.status==='fulfilled'?result.value.panels:[]),
  ownedPanelIds:[...new Set(Object.keys(current).flatMap(id=>inventory[id]||[]))].sort(),
  configured:entries.length>0,connected:results.some(result=>result.status==='fulfilled'),
  complete:inventoryCurrent&&results.every(result=>result.status==='fulfilled'&&result.value.complete)};
}

function cachedOwner(settings,id) {
 const peers=settings.get(setting)||{};
 const inventory=settings.get(inventorySetting)||{};
 return settings.get('studioLinkedHaPanels')?.includes(id)||
  Object.keys(peers).some(peerId=>inventory[peerId]?.includes(id));
}

/** Recheck a cached ownership conflict before verifying the panel is free to pair. */
async function checkNewPanelOwner(settings,id,verifyUnpaired) {
 if(cachedOwner(settings,id)){
  const owner=await index(settings);
  if(!owner.configured||!owner.complete||owner.ownedPanelIds.includes(id))
   throw Object.assign(new Error('Dit paneel wordt beheerd door Home Assistant. Open het gedeelde paneel in Studio.'),{
    code:'PANEL_OWNED_BY_HOME_ASSISTANT',
   });
 }
 if(Object.keys(settings.get(setting)||{}).length&&!await verifyUnpaired())
  throw new Error('Studio kan op het paneel niet bevestigen dat het nog vrij is om te koppelen.');
}

async function checkPairingOwner(settings,id,{verifiedUnpairedUsb=false}={}){
 const result=await index(settings);
 const peers=settings.get(setting)||{};
 const inventory=settings.get(inventorySetting)||{};
 const hint=(!result.configured||!result.complete)&&settings.get('studioLinkedHaPanels')?.includes(id);
 if(hint||Object.keys(peers).some(peerId=>inventory[peerId]?.includes(id)))
  throw new Error('Dit paneel wordt beheerd door Home Assistant. Open het gedeelde paneel in Studio.');
 if(!result.complete&&!verifiedUnpairedUsb)
  throw new Error('Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde Home Assistant bereikbaar en probeer opnieuw.');
}

module.exports={refreshAddress,install,revoke,authorize,authorizedPeer,allowTemplateDevices,templateRead,runTemplateAction,request,templateAction,readTemplatePower,index,checkPairingOwner,checkNewPanelOwner,livePeer};
