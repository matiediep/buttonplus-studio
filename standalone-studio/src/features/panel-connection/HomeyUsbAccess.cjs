'use strict';

const fetch=require('../../../vendor/studio/lib/StudioFetch');
const {setTimeout:wait}=require('node:timers/promises');
const driverId='homey:app:nl.tielemanbeheer.buttonplus.studio:panel_hardware';
const invalid='Use a Homey API key with permission to manage devices.';
const failed='Homey could not complete device registration.';
const changed='Confirm the selected panel and controller again.';

/** Keep Homey's management grant on this computer, separate from the Studio connection code. */
class HomeyUsbAccess {
 #homey;
 #secrets;
 /** Use the same HTTPS target and credential store as this Desktop installation. */
 constructor(homey,secrets){this.#homey=homey;this.#secrets=secrets;}

 /** Check the live Studio identity before sending a device key to a local address. */
 async #connection(mac){
  const config=this.#homey.runtime.data.homeyConnection;
  if(!config?.controllerId||!config.token||!/^([a-f0-9]{2}:){5}[a-f0-9]{2}$/.test(mac))throw new Error(changed);
  const identity=await this.#homey.call('GET','/studio/controller/identity');
  if(identity?.kind!=='homey'||identity.id!==config.controllerId||this.#homey.runtime.data.homeyConnection!==config)
   throw new Error(changed);
  return config;
 }

 /** Open only our own driver and always end its short-lived session. No key goes to the Studio app. */
 async #session(config,key,work){
  if(typeof key!=='string'||!/^[\x21-\x7e]{16,512}$/.test(key))throw new Error(invalid);
  const base=new URL(this.#homey.nativeTransport(config.address).url).origin+'/api/manager/drivers/pairsession';
  const agent=this.#homey.agent(config.address);
  /** Keep response bodies and credentials out of errors, redirects and logs. */
  const request=async(method,path,body)=>{
   const response=await fetch(base+path,{agent,method,redirect:'error',timeout:30000,size:1024*1024,
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)})}).catch(()=>{throw new Error(failed);});
   if([401,403].includes(response.status))throw new Error(invalid);
   if(!response.ok)throw new Error(failed);
   const text=await response.text();
   try{return text?JSON.parse(text):null;}catch{throw new Error(failed);}
  };
  try{
   if(config!==this.#homey.runtime.data.homeyConnection)throw new Error(changed);
   const session=await request('POST','',{type:'pair',driverId});
   if(typeof session?.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(session.id))throw new Error(failed);
   const path='/'+session.id;
   try{
    if(config!==this.#homey.runtime.data.homeyConnection)throw new Error(changed);
    if(work)return await work((event,data)=>request('POST',path+'/emit',{event,data}),
     device=>request('POST',path+'/device',device));
   }finally{await request('DELETE',path).catch(()=>{});}
  }finally{agent.destroy();}
 }

 /** Reject a saved key moved between installations or addresses. */
 async #read(config){
  try{
   const grant=JSON.parse(await this.#secrets.decrypt(config.usbGrant));
   if(grant.controllerId===config.controllerId&&grant.address===config.address)return grant.key;
  }catch{}
  throw new Error(invalid);
 }

 /** A repair needs only the Studio link. Test new-device access before the panel is erased. */
 async check(mac,input,expectedController){
  const config=await this.#connection(mac);
  if(input!==undefined&&config.controllerId!==expectedController)throw new Error(changed);
  // A fresh device list is needed only if no management grant can cover the registration.
  const snapshot=this.#homey.runtime.data.homeySnapshot;
  const known=editor=>editor?.paired?.some(panel=>panel.mac?.toLowerCase()===mac);
  const refresh=input!==undefined&&(!config.usbGrant||known(snapshot));
  const editor=refresh?await this.#homey.call('GET','/studio/editor'):snapshot;
  if(config!==this.#homey.runtime.data.homeyConnection)throw new Error(changed);
  if(known(editor))return {existing:true,controllerId:config.controllerId};
  if(input===undefined)return {authorised:!!config.usbGrant,controllerId:config.controllerId};
  const provided=typeof input==='string'?input.trim():'';
  const key=provided||(config.usbGrant&&await this.#read(config));
  await this.#session(config,key);
  if(provided){
   const encrypted=await this.#secrets?.encrypt(JSON.stringify({controllerId:config.controllerId,address:config.address,key}));
   if(!encrypted)throw new Error('Secure storage for the Homey API key is unavailable.');
   if(config!==this.#homey.runtime.data.homeyConnection)throw new Error(changed);
   const previous=config.usbGrant;
   config.usbGrant=encrypted;
   try{this.#homey.runtime.persist();}catch(error){config.usbGrant=previous;throw error;}
  }
  return {authorised:true};
 }

 /** Claim only the exact Desktop offer through Homey's standard pairing events. */
 async register(mac,address,panel){
  const id=mac.replaceAll(':','').slice(-6);
  if(panel.id!==id||!panel.confirmationRequired)throw new Error(changed);
  const config=await this.#connection(mac);
  return this.#session(config,await this.#read(config),async(emit,add)=>{
   const list=await emit('list_devices');
   const offer=Array.isArray(list)&&list.find(item=>item.data?.id==='desktop-'+id);
   if(!offer)throw new Error('Homey could not find the verified Desktop panel.');
   await emit('list_devices_selection',[offer]);
   await emit('desktop_connection',{id:offer.data.id});
   const deadline=Date.now()+45000;
   while(Date.now()<deadline){
    const status=await emit('desktop_connection_status',{id:offer.data.id});
    if(status?.error)throw new Error(status.error);
    if(status?.device){
     const device=status.device;
     if(device.data?.id!==id||device.settings?.mac?.toLowerCase()!==mac||device.settings.address!==address||
        config!==this.#homey.runtime.data.homeyConnection)throw new Error(changed);
     await add(device);
     return {id};
    }
    await wait(500);
   }
   throw new Error(failed);
  });
 }
}
module.exports=HomeyUsbAccess;
