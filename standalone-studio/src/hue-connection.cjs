'use strict';
const {lightCatalogue,withRooms,lightingWrites,isHueRoom}=require('./hue-lights.cjs');
const fs=require('node:fs');
const {InstallationConflict}=require('./features/homes/DesktopHomes.cjs');
const https=require('node:https');
const net=require('node:net');
const path=require('node:path');
const fetch=require('../vendor/studio/lib/StudioFetch');
const {Bonjour}=require('bonjour-service');
const {setTimeout:delay}=require('node:timers/promises');
const roots=fs.readFileSync(path.join(__dirname,'hue-roots.crt'));

/** Restricts the fixed Hue endpoints to private IPv4 networks. */
function privateAddress(address){
 return typeof address==='string'&&net.isIPv4(address)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
}

/** Authenticates the Hue certificate chain and the registered Bridge ID before sending a key. */
async function exchange(address,registration,inspect=false,lights=false,update){
 let id;
 const agent=new https.Agent({ca:roots,maxCachedSessions:0,
  checkServerIdentity(_host,cert){
   id=cert.subject.CN?.toLowerCase();
   if(!/^[a-f0-9]{16}$/.test(id)||registration&&registration.id!==id)return new Error('Invalid Hue Bridge identity');
  }});
 try{
  const resource=lights==='scene'?'/clip/v2/resource/scene'+(update?'/'+update.id:''):update?.grouped?'/clip/v2/resource/grouped_light/'+update.id:lights==='device'?'/clip/v2/resource/device':
   lights==='room'?'/clip/v2/resource/room':lights?'/clip/v2/resource/light'+(update?'/'+update.id:''):'';
  const response=await fetch('https://'+address+(resource||(inspect?'/api/config':registration?'/clip/v2/resource/bridge':'/api')),{
   agent,redirect:'error',size:lights?2*1024*1024:65536,signal:AbortSignal.timeout(inspect?2500:6000),
   ...inspect?{}:registration?{headers:{'hue-application-key':registration.key,'Content-Type':'application/json'},
     ...(update?{method:'PUT',body:JSON.stringify(update.body)}:{})}:
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({devicetype:'ButtonPlusStudio#Desktop'})},
  });
  if(!response.ok)throw new Error('Hue Bridge unavailable');
  return {id,result:await response.json()};
 }finally{agent.destroy();}
}

/** Collects Hue advertisements for a bounded interval without contacting a cloud service. */
async function browseHue(){
 let bonjour,browser;
 try{
  bonjour=new Bonjour({},()=>{});
  browser=bonjour.find({type:'hue'});
  await delay(1000);
  browser.update();
  await delay(800);
  return browser.services.flatMap(service=>[...(service.addresses||[]),service.referer?.address]);
 }finally{
  browser?.stop();
  bonjour?.destroy();
 }
}

/** Checks only local advertised addresses and trusts the identity confirmed by Hue TLS. */
async function discoverBridges(connection){
 const {browse,request,recent}=connection;
 const now=Date.now();
 for(const [address,until] of recent)if(until<=now)recent.delete(address);
 const known=[...recent.keys()];
 const addresses=new Set();
 for(let attempt=0;attempt<2;attempt++){
  for(const address of await browse()){
   if(privateAddress(address))addresses.add(address);
   if(addresses.size===12)break;
  }
  if(addresses.size)break;
 }
 for(const address of known){
  if(addresses.size===12)break;
  addresses.add(address);
 }
 const checks=await Promise.allSettled([...addresses].map(async address=>{
  const {id,result}=await request(address,null,true);
  if(!id||typeof result?.bridgeid!=='string'||result.bridgeid.toLowerCase()!==id)return;
  const name=typeof result.name==='string'?result.name.trim().slice(0,64):'';
  return {id,address,name:name||'Hue Bridge',pro:result.modelid==='BSB003'};
 }));
 const bridges=new Map();
 for(const {value} of checks){
  if(!value||bridges.has(value.id))continue;
  const {id,...display}=value;
  const profile=connection.runtime.bridgeProfile?.(id);
  bridges.set(id,profile?{...display,profile}:display);
 }
 // Retain only verified address hints, never a result or a credential.
 for(const {address} of bridges.values()){
  recent.delete(address);
  recent.set(address,Date.now()+300000);
 }
 while(recent.size>12)recent.delete(recent.keys().next().value);
 return [...bridges.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.address.localeCompare(b.address));
}

const hueUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** Hue rooms contain devices. Join each light through its owner, never through a display name. */
function roomCatalogue(snapshot,rooms,archetypes){
 const {devices,targets}=snapshot;
 const zones=new Map(),membership=new Map(),groups=new Map();
 for(const room of rooms){
  const name=typeof room?.metadata?.name==='string'?room.metadata.name.trim().slice(0,100):'';
  if(room?.type!=='room'||!hueUuid.test(room.id)||!name||zones.has(room.id))continue;
  const id='hue-room:'+room.id;
  zones.set(room.id,{id,name});
  const owners=new Set();
  const group=Array.isArray(room.services)&&room.services.find(service=>
   service?.rtype==='grouped_light'&&hueUuid.test(service.rid));
  if(group)groups.set(id,{name,group:group.rid,owners,excluded:new Set()});
  for(const child of Array.isArray(room.children)?room.children:[]){
   if(child?.rtype!=='device'||!hueUuid.test(child.rid))continue;
   owners.add(child.rid);
   membership.set(child.rid,id);
  }
 }
 const classified=devices.map(device=>{
  const light=targets.get(device.id),owner=light?.owner;
  const zone=owner?.rtype==='device'?membership.get(owner.rid):undefined;
  // A Hue icon can be edited. Prefer the physical product over the displayed archetype.
  const product=owner?.rtype==='device'?archetypes.get(owner.rid):undefined;
  const plug=(product||light?.metadata?.archetype)==='plug'&&!light?.dimming;
  if(plug||(!light.dimming&&(!product||product==='unknown_archetype')))
   groups.get(zone)?.excluded.add(owner.rid);
  return {...device,zone:zone??null,...(plug?{class:'socket',
   capabilities:device.capabilities.filter(cap=>cap.id==='onoff')}:{})};
 });
 return {...withRooms(snapshot,classified,groups),zones:[...zones.values()]};
}

// Join only explicit, nonempty room scenes whose entire target set is trusted lighting.
function roomScenes(snapshot,scenes){
 const rooms=new Map();
 for(const device of snapshot.devices){
  if(device.class!=='hue-room')continue;
  const target=snapshot.targets.get(device.id);
  rooms.set(target.id,{members:new Set(target.lights.map(light=>light.id)),items:new Map()});
 }
 for(const scene of scenes){
  const room=scene?.group?.rtype==='room'&&rooms.get(scene.group.rid);
  if(!room||scene.type!=='scene'||typeof scene.id!=='string'||!hueUuid.test(scene.id)||typeof scene.metadata?.name!=='string')continue;
  const name=scene.metadata.name.trim().slice(0,64);
  if(name&&Array.isArray(scene.actions)&&scene.actions.length&&scene.actions.every(action=>
   action?.target?.rtype==='light'&&room.members.has(action.target.rid)))
   room.items.set(scene.id,{id:scene.id,name});
 }
 return rooms;
}

/** Manages a single local Bridge credential independently of the panel controller. */
class HueConnection {
 /** Keeps credentials and transport in the main process. */
 constructor(runtime,secrets,request=exchange){
  this.runtime=runtime;this.secrets=secrets;this.request=request;this.browse=browseHue;this.recent=new Map();this.listeners=new Set();this.roomListeners=new Set();
 }
 /** Shares a single refresh timer across all active Hue panel bindings. */
 subscribe(listener,rooms=false){
  if(rooms)this.roomListeners.add(listener);
  this.listeners.add(listener);
  if(!this.timer){
   this.timer=setInterval(()=>{
    if(!this.runtime.data.hueConnection||this.pendingAction||this.reading)return;
    this.lights(this.roomListeners.size>0).then(snapshot=>this.#publish(snapshot)).catch(()=>{/* Retry on the next interval. */});
   },5000);
   this.timer.unref();
  }
  return {destroy:()=>{
   this.listeners.delete(listener);this.roomListeners.delete(listener);
   if(!this.listeners.size){clearInterval(this.timer);this.timer=null;}
  }};
 }
 /** Publishes confirmed readings to all still-active panels. */
 #publish(snapshot){
  for(const listener of this.listeners)listener(snapshot.values);
 }
 /** Reads the inventory once for concurrent panels without exposing credentials to the renderer. */
 lights(rooms=false){
  if(rooms)return this.#roomSnapshot();
  this.reading??=this.#lighting().finally(()=>{this.reading=null;});
  return this.reading;
 }
 /** Share product and room discovery across concurrent editor and starter requests. */
 async editorCatalogue(requireRooms=false){
  const connection=this.runtime.data.hueConnection;
  const snapshot=await this.#roomSnapshot();
  const {devices,zones,roomReadFailed}=snapshot;
  if(requireRooms&&roomReadFailed)throw new Error('Hue rooms unavailable. Please try again.');
  if(!devices.some(device=>device.class==='hue-room'))return {devices,zones};
  // Keep the five-second lighting poll independent of the scene catalogue.
  this.sceneReading??=this.#lighting(undefined,'scene').catch(()=>[]).finally(()=>{this.sceneReading=null;});
  const scenes=await this.sceneReading;
  if(connection!==this.runtime.data.hueConnection)throw new Error('Hue Bridge unavailable');
  const rooms=roomScenes(snapshot,scenes);
  return {zones,devices:devices.map(device=>{
   const items=device.class==='hue-room'&&rooms.get(snapshot.targets.get(device.id)?.id)?.items;
   return items?.size?{...device,scenes:[...items.values()]}:device;
  })};
 }
 /** Internal snapshots retain the target map for command validation. */
 #roomSnapshot(){
  this.catalogueReading??=this.#catalogue().finally(()=>{this.catalogueReading=null;});
  return this.catalogueReading;
 }
 /** Cache only physical product types for known on/off owners, never their room membership. */
 async #products(connection,targets){
  const owners=new Set();
  for(const light of targets.values()){
   if(!light.dimming&&light.owner?.rtype==='device')owners.add(light.owner.rid);
  }
  if(!owners.size)return new Map();
  const cached=this.productTypes;
  if(cached?.connection===connection&&cached.until>Date.now()&&[...owners].every(id=>cached.types.has(id)))return cached.types;
  const types=new Map();
  const products=await this.#lighting(undefined,'device').catch(()=>[]);
  for(const product of products){
   if(product?.type==='device'&&owners.has(product.id))types.set(product.id,product.product_data?.product_archetype);
  }
  if(types.size&&connection===this.runtime.data.hueConnection)this.productTypes={connection,types,until:Date.now()+60000};
  return types;
 }
 /** Load current membership in parallel with live lights for room readers. */
 async #catalogue(){
  const connection=this.runtime.data.hueConnection;
  const roomRead=this.#lighting(undefined,'room').catch(()=>null);
  const snapshot=await this.lights();
  const [rooms,products]=await Promise.all([roomRead,this.#products(connection,snapshot.targets)]);
  if(!connection||connection!==this.runtime.data.hueConnection)throw new Error('Hue Bridge unavailable');
  return {...roomCatalogue(snapshot,rooms||[],products),roomReadFailed:!rooms};
 }

 /** Serializes relative actions so a second press uses the preceding confirmed value. */
 async control(action){
  const previous=this.pendingAction;
  const stored=this.runtime.data.hueConnection;
  const run=async()=>{
   if(previous)await previous.catch(()=>{});
   if(!stored||stored!==this.runtime.data.hueConnection)throw new Error('Hue Bridge unavailable');
   const [verb,device,key,scene,...extra]=action.split('|');
   const room=isHueRoom(device+'|'+key);
   if(room&&this.catalogueReading)await this.catalogueReading.catch(()=>{});
   const snapshot=await this.lights(room);
   if(stored!==this.runtime.data.hueConnection)throw new Error('Hue Bridge unavailable');
   let writes;
   if(verb==='scene'){
    if(!room||key!=='onoff'||extra.length||!hueUuid.test(scene))throw new Error('Invalid Hue scene');
    const rooms=roomScenes(snapshot,await this.#lighting(undefined,'scene'));
    if(!rooms.get(snapshot.targets.get(device)?.id)?.items.has(scene))throw new Error('Invalid Hue scene');
    writes=[{id:scene,body:{recall:{action:'active'}}}];
   }else writes=lightingWrites(snapshot,action);
   for(const update of writes){
    if(stored!==this.runtime.data.hueConnection)throw new Error('Hue Bridge unavailable');
    await this.#lighting(update,verb==='scene'?'scene':true);
   }
   await Promise.allSettled([this.reading,this.catalogueReading]);
   if(stored===this.runtime.data.hueConnection)this.#publish(await this.lights(this.roomListeners.size>0));
  };
  const pending=this.pendingAction=run();
  try{return await pending;}finally{if(this.pendingAction===pending)this.pendingAction=null;}
 }
 /** Returns only encrypted placement data to the Desktop placement service. */
 async panelRecord(panel,values,link){
  const stored=this.runtime.data.hueConnection;
  const snapshot=await this.#roomSnapshot();
  const registration=JSON.parse(await this.secrets.decrypt(stored.secret));
  if(stored!==this.runtime.data.hueConnection||!privateAddress(stored.address)||registration.address!==stored.address)
   throw Error('Hue Bridge unavailable');
  return require('./hue-panel.cjs').hueRecord(panel,values,snapshot,registration,link);
 }

 /** Uses only the registered private address and the certificate-bound application key. */
 async #lighting(update,resource=true){
  const stored=this.runtime.data.hueConnection;
  try{
   if(!stored||!privateAddress(stored.address))throw new Error();
   const registration=JSON.parse(await this.secrets.decrypt(stored.secret));
   if(stored!==this.runtime.data.hueConnection||registration.address!==stored.address||!/^[a-f0-9]{16}$/.test(registration.id))throw new Error();
   const {id,result}=await this.request(stored.address,registration,false,resource,update);
   if(stored!==this.runtime.data.hueConnection||id!==registration.id||result.errors?.length||!Array.isArray(result.data))throw new Error();
   if(update){
    if(!result.data.some(item=>item.rid===update.id))throw new Error();
    return;
   }
   if(resource==='scene'||resource==='room'||resource==='device')return result.data;
   return lightCatalogue(id,result.data);
  }catch{throw new Error('Hue Bridge unavailable');}
 }
 /** Checks the paired Bridge and retains its last valid time zone across outages. */
 async #checkBridge(stored){
  const registration=JSON.parse(await this.secrets.decrypt(stored.secret));
  if(!privateAddress(stored.address)||registration.address!==stored.address)return false;
  const {id,result}=await this.request(stored.address,registration);
  if(stored!==this.runtime.data.hueConnection||id!==registration.id||result.errors?.length)return false;
  const bridge=result.data?.find(item=>typeof item?.bridge_id==='string'&&item.bridge_id.toLowerCase()===registration.id);
  if(!bridge)return false;
  const timeZone=bridge.time_zone?.time_zone;
  if(typeof timeZone==='string'&&/^[a-zA-Z][a-zA-Z0-9_+/-]{0,99}$/.test(timeZone)&&
    (stored.clock?.timeZone!==timeZone||stored.clock?.bridgeId!==id)){
   try{new Intl.DateTimeFormat('en',{timeZone});}
   catch{return true;}
   const previous=stored.clock;
   stored.clock={bridgeId:id,timeZone};
   try{this.runtime.persist();}
   catch{
    if(previous)stored.clock=previous;else delete stored.clock;
   }
  }
  return true;
 }

 /** Reads the current status for concurrent consumers of the same Bridge check. */
 async #status(stored){
  if(!stored){this.runtime.bridgeOnline=false;return {linked:false};}
  const status={linked:true,address:stored.address,connected:false};
  try{status.connected=await this.#checkBridge(stored);}
  catch{/* Preserve the saved registration while offline. */}
  this.runtime.bridgeOnline=status.connected;
  return status;
 }

 /** Saves a protected registration atomically, retaining the old state on failure. */
 save(value){
  const data=this.runtime.data,previous=data.hueConnection;
  this.productTypes=null;
  if(value)data.hueConnection=value;else delete data.hueConnection;
  try{this.runtime.persist();}catch(error){data.hueConnection=previous;throw error;}
 }
 /** Accept a changed LAN address only after the pinned certificate and authenticated Bridge agree. */
 async #relocate(stored,address){
  if(!stored||!privateAddress(address)||this.runtime.operationBusy||this.pendingAction)throw new Error('Hue Bridge unavailable');
  if(address===stored.address)return this.#status(stored);
  const registration=JSON.parse(await this.secrets.decrypt(stored.secret));
  if(registration.address!==stored.address||!/^[a-f0-9]{16}$/.test(registration.id))throw new Error('Hue Bridge unavailable');
  const {id,result}=await this.request(address,registration);
  if(id!==registration.id||result.errors?.length||!result.data?.some(item=>item.bridge_id?.toLowerCase()===id))
   throw new Error('Hue Bridge unavailable');
  const secret=await this.secrets.encrypt(JSON.stringify({...registration,address}));
  if(!secret||stored!==this.runtime.data.hueConnection||this.runtime.operationBusy||this.pendingAction)throw new Error('Hue Bridge unavailable');
  this.save({...stored,address,secret});
  this.runtime.bridgeOnline=true;
  return {linked:true,connected:true,address};
 }
 /** Serializes checks and changes and exposes only display state. */
 async run(method,route,address){
  if(method==='GET'&&route==='/desktop/hue/discover'){
   this.discovery??=discoverBridges(this).finally(()=>{this.discovery=null;});
   return this.discovery;
  }
  const checking=method==='GET'&&route==='/desktop/hue';
  if(checking&&this.statusReading)return this.statusReading;
  if(this.busy)throw new Error('Hue Bridge busy');
  this.busy=true;
  try{
   const stored=this.runtime.data.hueConnection;
   if(method==='POST'&&route==='/desktop/hue/relocate')return await this.#relocate(stored,address);
   if(method==='POST'&&route==='/desktop/hue/disconnect'){
    if(this.runtime.operationBusy||this.pendingAction)throw new Error('Hue Bridge busy');
    if(stored)this.save(null);
    return {linked:false};
   }
   if(checking){
    this.statusReading=this.#status(stored);
    try{return await this.statusReading;}
    finally{this.statusReading=null;}
   }
   if(method!=='POST'||route!=='/desktop/hue/link'||stored||!this.secrets?.encrypt)throw new Error('Hue Bridge unavailable');
   if(!privateAddress(address))throw new Error('Enter a private IPv4 address.');
   const {id,result}=await this.request(address);
   if(result?.[0]?.error?.type===101)return {linked:false,pressButton:true};
   const key=result?.[0]?.success?.username;
   if(!/^[a-f0-9]{16}$/.test(id)||typeof key!=='string'||!/^[a-zA-Z0-9_-]{10,128}$/.test(key))throw new Error('Hue Bridge unavailable');
   const secret=await this.secrets.encrypt(JSON.stringify({id,address,key}));
   if(!secret)throw new Error('Hue Bridge unavailable');
   this.runtime.identifyInstallation?.('hue',id);
   this.save({address,secret});
   this.runtime.bridgeOnline=true;
   return {linked:true,connected:true,address};
  }catch(error){
   if(error instanceof InstallationConflict)throw error;
   throw new Error(error.message==='Enter a private IPv4 address.'?error.message:'Hue Bridge unavailable');
  }finally{this.busy=false;}
 }
}
module.exports=HueConnection;
