'use strict';
const {createHash}=require('node:crypto');
const {isIP}=require('node:net');
const {lookup}=require('node:dns/promises');
const {parseXml}=require('@rgrove/parse-xml');
const fetch=require('./StudioFetch');
const {imageSize}=require('image-size');
const rasterizer=require('./native/SvgRasterizer');
const local=ip=>isIP(ip)===4&&/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip);
const maxBytes=524288;
let serial=0, queue=Promise.resolve();

// Read one XML field from a bounded device response.
function field(node,key){
 if(node.type==='element'&&node.name.split(':').pop()===key)return node.children.map(c=>c.text||'').join('');
 for(const child of node.children||[]){
  const found=field(child,key);
  if(found!==undefined)return found;
 }
}

// Read the playing track and, when available, the stream's station artwork.
async function readPlayer(player,preference,signal){
 if(!player||!local(player.host))return {};
 const sonos=player.type==='sonos';
 const base='http://'+player.host+':'+(sonos?1400:11000);
 const xml=async(path,options={})=>{
  const result=await fetch(base+path,{timeout:2500,size:131072,signal,redirect:'error',...options});
  if(!result.ok)throw new Error('Media unavailable');
  return parseXml(await result.text());
 };
 let state,cover,station,title;
 if(sonos){
  const service='urn:schemas-upnp-org:service:AVTransport:1';
  const ask=action=>xml('/MediaRenderer/AVTransport/Control',{method:'POST',
   headers:{'Content-Type':'text/xml; charset="utf-8"',SOAPAction:'"'+service+'#'+action+'"'},
   body:'<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:'+action+' xmlns:u="'+service+'"><InstanceID>0</InstanceID></u:'+action+'></s:Body></s:Envelope>'});
  state=field(await ask('GetTransportInfo'),'CurrentTransportState');
  if(state!=='PLAYING')return {paused:state==='PAUSED_PLAYBACK'};
  const metadata=async(action,key)=>{
   const raw=field(await ask(action),key);
   return raw?.trim().startsWith('<')?parseXml(raw):{};
  };
  const position=await ask('GetPositionInfo');
  const group=/^x-rincon:RINCON_([0-9a-f]{12})/i.exec(field(position,'TrackURI')||'');
  if(group&&player.peers){
   const master=player.peers.get('sonos-'+group[1].toLowerCase()+'|speaker_playing');
   if(master&&master.host!==player.host)return readPlayer(master,preference,signal);
  }
  const raw=field(position,'TrackMetaData');
  const track=raw?.trim().startsWith('<')?parseXml(raw):{};
  cover=field(track,'albumArtURI');
  title=field(track,'title');
  if(!cover||preference==='station')station=field(await metadata('GetMediaInfo','CurrentURIMetaData'),'albumArtURI');
 }else{
  const status=await xml('/Status');
  state=field(status,'state');
  if(!['play','stream'].includes(state))return {paused:state==='pause'};
  cover=field(status,'image');
  station=field(status,'stationImage');
  title=field(status,'title1');
 }
 const path=preference==='station'?station||cover:cover||station;
 if(!path)return {};
 const url=new URL(path,base);
 if(url.username||url.password||url.href.length>4096)return {};
 if(url.origin!==base){
  if(url.protocol==='http:')url.protocol='https:';
  if(url.protocol!=='https:'||url.port||isIP(url.hostname)||url.hostname.includes(':'))return {};
 }
 return {url,base,key:createHash('sha256').update(JSON.stringify([url.href,url.origin===base&&!url.search?title:''])).digest('hex')};
}

// Pin an external HTTPS request to a public address. Never follow redirects.
async function download({url,base},signal){
 const options={signal,timeout:4000,size:maxBytes,redirect:'error',headers:{'Cache-Control':'no-store'}};
 if(url.origin!==base){
  const {address}=await lookup(url.hostname,{family:4});
  if(local(address)||/^(0|127|169\.254|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|19[28]\.0|198\.1[89]|2[2-5]\d)\./.test(address))throw new Error('Invalid media address');
  options.agent=new (require('node:https').Agent)({family:4,lookup:(_host,_options,done)=>done(null,address,4)});
 }
 const response=await fetch(url.href,options);
 if(!response.ok){response.body?.destroy();throw new Error('Artwork unavailable');}
 return response.buffer();
}

// Size one raster for all destinations and bypass the persistent SVG cache.
async function raster(data,boxes,alpha=false){
 const {width:w,height:h,type}=imageSize(data);
 if(!['jpg','png','gif','webp'].includes(type)||!w||!h||w>2048||h>2048)throw new Error('Invalid media image');
 const scale=Math.min(1,320/w,320/h,Math.sqrt(76800/(w*h)),Math.max(...boxes.map(([x,y,fit])=>(fit==='fit'?Math.min:Math.max)(x/w,y/h))));
 const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
 const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+width+'" height="'+height+'"><image preserveAspectRatio="none" width="'+width+'" height="'+height+'" xlink:href="data:image/'+(type==='jpg'?'jpeg':type)+';base64,'+data.toString('base64')+'"/></svg>';
 const worker=rasterizer();
 try{return await worker.render(svg,width,height,alpha?undefined:'#000000',true,alpha);}
 finally{await worker.close();}
}

// Select the installed firmware at send time, including upgrades with an unchanged design.
function sender(transport,id,version){
 const frame=bytes=>transport().send(id,'core/media/frame',bytes);
 frame.canUpload=()=>Number(/^0\.3\.(\d+)$/.exec(version()||'')?.[1])>=359;
 frame.upload=(header,pixels,signal)=>transport().uploadBulk(id,'artwork',[header,pixels],undefined,signal);
 return frame;
}

// Keep clear and renewal messages small. Only older panels need individual pixel chunks.
async function transmit(token,entry,send,signal,stamp,width,height,pixels=Buffer.alloc(0)){
 signal.throwIfAborted();
 const header=Buffer.alloc(21);
 header.write(token,0,4,'hex');
 header.writeBigUInt64LE(BigInt(stamp),4);
 header[12]=entry.mediaArt.slot;header[13]=entry.id;
 header.writeUInt16LE(width,14);header.writeUInt16LE(height,16);
 if(!pixels.length)return send(header);
 if(send.canUpload?.())return send.upload(header,pixels,signal);
 for(let offset=0;offset<pixels.length;offset+=4075){
  signal.throwIfAborted();
  header.writeUIntLE(offset,18,3);
  await send(Buffer.concat([header,pixels.subarray(offset,offset+4075)]));
 }
}

// Track only the active digest and lease. Serialise conversions across panels.
function observe(design,resolve,send){
 const rows=design.values.filter(e=>e.mediaArt&&e.mediaArt.preference!=='mqtt'&&!e.peerId);
 if(!rows.length)return;
 const controller=new AbortController(),{signal}=controller;
 // Retain only successful player endpoints for this visible page, never image bytes.
 const endpoints=new Map();
 const leases=new Map();
 let timer,checks=0;
 const update=async entry=>{
  const previous=leases.get(entry.id);
  let endpoint=endpoints.get(entry.source);
  if(!endpoint||endpoint.until<=Date.now()){
   const player=await resolve(entry.source,signal);
   signal.throwIfAborted();
   endpoint={player,until:Date.now()+30000};
   if(player)endpoints.set(entry.source,endpoint);
  }
  const {player}=endpoint;
  checks++;
  const result=await readPlayer(player,entry.mediaArt.preference,signal);
  signal.throwIfAborted();
  const keep=result.paused&&entry.mediaArt.pause;
  const key=keep?previous?.key:result.key;
  const push=(...args)=>transmit(design.token,entry,send,signal,...args);
  if(previous&&previous.key===key){
   if(!key||Date.now()-previous.time<15000)return;
   await push(previous.stamp,previous.width,previous.height);
   previous.time=Date.now();
   return;
  }
  serial=Math.max(serial+1,Date.now()*1000);
  const stamp=serial;
  if(!key){await push(stamp,0,0);leases.set(entry.id,{key});return;}
  // A binary replacement swaps the visible raster atomically.
  if(previous?.key&&!send.canUpload?.()){
   await push(stamp,0,0);
   leases.delete(entry.id);
  }
  const input=await download(result,signal);
  signal.throwIfAborted();
  const bytes=await raster(input,entry.mediaArt.boxes);
  signal.throwIfAborted();
  const width=bytes.readUInt16LE(),height=bytes.readUInt16LE(2);
  if(bytes.length!==4+width*height*2)throw new Error('Invalid artwork size');
  const latest=await readPlayer(player,entry.mediaArt.preference,signal);
  if(latest.key!==key)return;
  const completed=++serial;
  await push(completed,width,height,bytes.subarray(4));
  leases.set(entry.id,{key,width,height,stamp:completed,time:Date.now()});
 };
 const tick=async()=>{
  for(const entry of rows){
   if(signal.aborted)return;
   queue=queue.then(()=>signal.aborted?undefined:update(entry)).catch(async()=>{
    endpoints.delete(entry.source);
    if(!signal.aborted&&leases.get(entry.id)?.key){
     serial=Math.max(serial+1,Date.now()*1000);
     await transmit(design.token,entry,send,signal,serial,0,0).catch(()=>{});
    }
    leases.delete(entry.id);
   });
   await queue;
  }
  if(!signal.aborted)timer=setTimeout(tick,4000);
 };
 void tick();
 return {
  get checks(){return checks;},
  // No new player requests on exit. Clear the displayed slots, with expiry as offline fallback.
  destroy(){
   controller.abort();
   clearTimeout(timer);
   const clear=AbortSignal.timeout(3000);
   for(const entry of rows)if(leases.get(entry.id)?.key){
    serial=Math.max(serial+1,Date.now()*1000);
    void transmit(design.token,entry,send,clear,serial,0,0).catch(()=>{});
   }
   leases.clear();
   endpoints.clear();
  },
 };
}
// A renderer can silently skip damaged embedded images. Check all PNG chunks first.
function validChunks(data){
 const {crc32}=require('node:zlib');
 let pixels=false;
 for(let offset=8;offset+12<=data.length;){
  const length=data.readUInt32BE(offset),end=offset+8+length;
  if(end+4>data.length||crc32(data.subarray(offset+4,end))!==data.readUInt32BE(end))return false;
  const kind=data.toString('latin1',offset+4,offset+8);
  if(offset===8&&(kind!=='IHDR'||length!==13))return false;
  if(kind==='IDAT'&&length)pixels=true;
  if(kind==='IEND')return pixels&&length===0&&end+4===data.length;
  offset=end+4;
 }
 return false;
}

// Decode bounded MQTT bytes without interpreting binary images as UTF-8 text.
function imagePayload(data){
 if(!Buffer.isBuffer(data)||!data.length||data.length>699100)return;
 let mime;
 if(data[0]!==137&&data[0]!==255){
  const text=data.toString('latin1');
  const prefix=/^data:image\/(png|jpeg|jpg);base64,/i.exec(text);
  mime=prefix?.[1].toLowerCase();
  const encoded=text.slice(prefix?.[0].length||0);
  data=Buffer.from(encoded,'base64');
  if(data.toString('base64')!==encoded)return;
 }
 if(data.length>maxBytes||data.length<12)return;
 const png=data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
 if(png){
  if(mime&&mime!=='png'||!validChunks(data))return;
 }else if(mime==='png'||data.readUIntBE(0,3)!==0xffd8ff||data.readUInt16BE(data.length-2)!==0xffd9)return;
 return data;
}

// Keep one pending publication per bound slot and share the existing conversion queue.
function observeImages(design,mqtt,send){
 const controller=new AbortController(),{signal}=controller;
 const subscriptions=[];
 for(const entry of design.values){
  if(entry.mediaArt?.preference!=='mqtt'||entry.peerId)continue;
  let pending,busy=false;
  // A superseded or invalid sample cannot clear the last completed frame.
  const processLatest=async()=>{
   const data=pending;
   pending=undefined;
   if(signal.aborted||!data)return;
   const input=imagePayload(data);
   if(!input)return;
   const bytes=await raster(input,entry.mediaArt.boxes,true);
   signal.throwIfAborted();
   const w=bytes.readUInt16LE(),h=bytes.readUInt16LE(2);
   if(bytes.length!==4+3*w*h)return;
   // A JPEG cannot legitimately decode to a transparent frame.
   if(input[0]===255&&!bytes[6])return;
   serial=Math.max(serial+1,Date.now()*1000);
   await transmit(design.token,entry,send,signal,serial,w,h,bytes.subarray(4));
  };
  // Queue at most one job, giving other panels a turn between publications.
  const schedule=()=>{
   if(busy||signal.aborted||!pending)return;
   busy=true;
   queue=queue.then(processLatest).catch(()=>{/* Drop malformed images and interrupted frames. */})
    .finally(()=>{busy=false;schedule();});
  };
  subscriptions.push(mqtt.subscribeSource(entry.source,data=>{pending=data;schedule();},{binary:true,allowInactive:true}));
 }
 return {destroy(){controller.abort();for(const subscription of subscriptions)subscription.destroy();}};
}

// Preview one registered player using the same bounded decoder as the panel.
let previewBusy=false;
async function preview({source,preference,key},resolve){
 if(typeof source!=='string'||!/^[-a-zA-Z0-9._:]{1,128}\|(?:speaker_playing|onoff)$/.test(source)||
    !['auto','station','cover'].includes(preference))return {};
 if(previewBusy)return {retry:true};
 previewBusy=true;
 try{
  const signal=AbortSignal.timeout(9000);
  const player=await resolve(source,signal);
  signal.throwIfAborted();
  const current=await readPlayer(player,preference,signal);
  if(!current.key)return {paused:!!current.paused};
  if(current.key===key)return {key};
  const frame=await raster(await download(current,signal),[[160,160,'fit']]);
  const width=frame.readUInt16LE(),height=frame.readUInt16LE(2);
  if(!width||!height||width>160||height>160||frame.length!==4+width*height*2)return {};
  signal.throwIfAborted();
  if((await readPlayer(player,preference,signal)).key!==current.key)return {retry:true};
  return {key:current.key,width,height,pixels:frame.subarray(4).toString('base64')};
 }catch{return {};}
 finally{previewBusy=false;}
}
module.exports={preview,sender,imagePayload,observeImages,observe,readPlayer,raster,download,transmit,local};
