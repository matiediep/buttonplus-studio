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
 const current=()=>homey===runtime.data.homeyConnection&&assistant===runtime.data.homeAssistantConnection;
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

async function revokeStudioPeers(runtime){
 const link=runtime.data.studioPeerLink;
 if(!link)return;
 const [homeyId,assistantId]=JSON.parse(link.fingerprint);
 if(!link.revocation){
  link.revocation={homey:false,assistant:false};
  runtime.persist();
 }
 const route=establish+'/revoke';
 const {grant:expectedGrant}=JSON.parse(await runtime.homeAssistant.secrets.decrypt(link.encrypted));
 const requests={
  homey:()=>runtime.homey.call('POST',route,{id:assistantId,expectedController:homeyId,expectedGrant},AbortSignal.timeout(12000)),
  assistant:()=>runtime.homeAssistant.request('POST',route,{id:homeyId,expectedController:assistantId,expectedGrant}),
 };
 await Promise.allSettled(Object.entries(requests).map(async ([side,request])=>{
  if(link.revocation[side])return;
  const reply=await request();
  if(reply?.revoked!==true)return;
  link.revocation[side]=true;
  runtime.persist();
 }));
 if(!link.revocation.homey||!link.revocation.assistant)
  throw new Error('Loskoppelen wacht op bevestiging van Homey en Home Assistant.');
 if(runtime.data.studioPeerLink===link){
  delete runtime.data.studioPeerLink;
 }
}

module.exports={linkStudioPeers,revokeStudioPeers,peerUrl};
