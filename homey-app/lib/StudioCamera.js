'use strict';

const {createHash}=require('node:crypto');
const fetch=require('./StudioFetch');
const {transmit}=require('./MediaArtwork');
const feeds=new WeakMap();
const snapshotIntervalMs=500;
let generation=0;

// Only a registered camera image can select an authenticated, same-Homey resource.
function images(device){
 return (device.images||[]).filter(i=>i.type==='camera'&&typeof i.id==='string'&&i.id.length&&
  /^\/api\/image\/[a-z\d-]{1,128}$/i.test(i.imageObj?.url));
}

// The editor receives stable device/image references, never Homey URLs or tokens.
function choices(device){
 const list=images(device);
 return list.flatMap(i=>{
  const key=encodeURIComponent(i.id);
  if(key.length>384)return [];
  const title=typeof i.title==='string'?i.title:i.id;
  return [{source:device.id+'|camera.'+key,name:list.length>1&&title!==device.name?device.name+' · '+title:device.name}];
 });
}

// Resolve through the existing SDK session. Refresh the path after transient failures.
async function resolve(app,source){
 const [id,key]=source.split('|');
 const device=await app.api.devices.getDevice({id});
 const image=images(device).find(i=>'camera.'+encodeURIComponent(i.id)===key);
 if(!image||device.available===false||device.id!==id)throw Error('Camera unavailable');
 const api=app.homey.api;
 const [origin,token]=await Promise.all([api.getLocalUrl(),api.getOwnerApiToken()]);
 return async signal=>{
  const response=await fetch(new URL(image.imageObj.url,origin),{signal,timeout:4000,size:230400,
   redirect:'error',headers:{Authorization:'Bearer '+token,'Cache-Control':'no-cache'}});
  if(!response.ok){response.body?.destroy();throw Error('Camera unavailable');}
  const bytes=Buffer.from(await response.arrayBuffer());
  const {width,height,type}=require('image-size').imageSize(bytes);
  if(type!=='jpg'||!width||!height||width>1280||height>1280||width*height>1280*960||
     bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw Error('Unsupported camera image');
  return {bytes,width,height};
 };
}

// One non-overlapping acquisition per visible source, shared across panels.
function subscribe(app,entry,token,send){
 let active=feeds.get(app);
 if(!active)feeds.set(app,active=new Map());
 const {source}=entry;
 let feed=active.get(source);
 const controller=new AbortController();
 const client={controller,entry,token,send};
 if(!feed){
  const abort=new AbortController(),clients=new Set();
  let snapshot,until=0,delay=snapshotIntervalMs;
  // Wait for delivery before requesting another picture. Retain only a short-lived digest.
  async function tick(){
   const start=Date.now();
   try{
    if(!snapshot||start>=until){snapshot=await resolve(app,source);until=start+30000;}
    abort.signal.throwIfAborted();
    const {bytes,width,height}=await snapshot(abort.signal);
    const digest=createHash('sha256').update(bytes).digest('hex');
    for(const target of [...clients]){
     const {signal}=target.controller;
     if(signal.aborted||target.digest===digest&&Date.now()-target.at<3000)continue;
     generation=Math.max(generation+1,Date.now()*1000);
     try{
      await transmit(target.token,target.entry,target.send,signal,generation,width,height,bytes);
      target.digest=digest;
      target.at=Date.now();
     }catch{target.at=0;}
    }
    delay=snapshotIntervalMs;
   }catch{snapshot=null;delay=Math.min(15000,Math.max(2000,delay*2));}
   if(!abort.signal.aborted)feed.timer=setTimeout(tick,Math.max(0,delay-(Date.now()-start)));
  }
  feed={clients,abort,timer:setTimeout(tick,0)};
  active.set(source,feed);
 }
 feed.clients.add(client);
 return ()=>{
  controller.abort();
  if(!feed.clients.delete(client)||feed.clients.size)return;
  clearTimeout(feed.timer);
  feed.abort.abort();
  active.delete(source);
 };
}

// The binding owner releases all subscriptions on page change, sleep and shutdown.
function observe(app,design,send){
 const stop=design.values.filter(e=>e.mediaArt?.preference==='camera'&&!e.peerId)
  .map(entry=>subscribe(app,entry,design.token,send));
 return {destroy(){for(const cancel of stop)cancel();}};
}
const previewing=new WeakSet();
// Return a transient JPEG only for a changed frame from a registered camera.
async function preview(app,{source,key}){
 if(typeof source!=='string'||!/^([\w.:-]{1,128})\|camera\.[\w.!~*'()%-]{1,384}$/.test(source))return {};
 if(previewing.has(app))return {retry:true};
 previewing.add(app);
 try{
  const snapshot=await resolve(app,source);
  const {bytes}=await snapshot(AbortSignal.timeout(4500));
  const digest=createHash('sha256').update(bytes).digest('hex');
  return key===digest?{key:digest}:{key:digest,jpeg:bytes.toString('base64')};
 }catch{return {};}
 finally{previewing.delete(app);}
}
module.exports={choices,observe,preview};
