'use strict';

const {createCipheriv,createDecipheriv,randomBytes}=require('node:crypto');
const {isIPv4}=require('node:net');
const fetch=require('../vendor/studio/lib/StudioFetch');

function homeAssistantOrigin(value){
 const url=new URL(value);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||url.pathname!=='/')
  throw new Error('Invalid Home Assistant address.');
 if(url.protocol==='http:'){
  const host=url.hostname;
  const local=host==='localhost'||host.endsWith('.local')||
   (isIPv4(host)&&/^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(host));
  if(!local)throw new Error('Use HTTPS or a local Home Assistant address.');
 }
 return url.origin;
}

function parseHomeAssistantSetup(url){
 if(url.protocol!=='buttonplus-studio:'||url.host!=='home-assistant'||url.pathname!=='/setup'||url.username||url.password||url.search)
  throw new Error('Invalid Home Assistant installation link.');
 const match=/^#([a-zA-Z0-9_-]{1,400})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(url.hash);
 if(!match)throw new Error('Invalid Home Assistant installation link.');
 const [,encoded,id,key]=match;
 const origin=homeAssistantOrigin(Buffer.from(encoded,'base64url').toString('utf8'));
 return {controller:'home-assistant',origin,id,key:Buffer.from(key,'hex')};
}

async function setupRequest(grant,body){
 const aad=Buffer.from('buttonplus-usb-ha/v1/'+grant.id);
 const nonce=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',grant.key,nonce);
 cipher.setAAD(Buffer.concat([aad,Buffer.from('/request')]));
 const packet=Buffer.concat([nonce,cipher.update(JSON.stringify(body),'utf8'),cipher.final(),cipher.getAuthTag()]);
 let response;
 try{
  response=await fetch(grant.origin+'/api/buttonplus_studio/usb-setup/'+grant.id,{
   method:'POST',headers:{'Content-Type':'application/octet-stream'},body:packet,redirect:'error',timeout:55000,size:2048,
  });
 }catch{
  throw new Error('Could not reach Home Assistant. Check the address and open the Quick Start guide again.');
 }
 if(!response.ok)throw new Error('Home Assistant refused the installation link. Open the Quick Start guide again.');
 let result;
 try{
  const bytes=await response.buffer();
  const decipher=createDecipheriv('aes-256-gcm',grant.key,bytes.subarray(0,12));
  decipher.setAAD(Buffer.concat([aad,Buffer.from('/response/'),nonce]));
  decipher.setAuthTag(bytes.subarray(-16));
  result=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]));
 }catch{
  throw new Error('Could not verify the Home Assistant reply.');
 }
 if(typeof result?.error==='string')throw new Error(result.error);
 return result;
}

async function claimHomeAssistantSetup(grant){
 if((await setupRequest(grant,{action:'claim'}))?.controller!=='home-assistant')
  throw new Error('Home Assistant did not confirm the USB installation.');
}

async function claimLinkedHomeAssistantSetup(connection){
 const {url}=connection.status();
 if(!url)throw new Error('Connect to Home Assistant first.');
 const origin=homeAssistantOrigin(url);
 const grant=await connection.request('POST','/ha/usb-setup',{});
 if(connection.status().url!==url)throw new Error('The Home Assistant connection changed. Open the USB wizard again.');
 if(!/^[a-f0-9]{32}$/.test(grant?.id)||!/^[a-f0-9]{64}$/.test(grant?.key))
  throw new Error('Invalid USB installation link.');
 const setup={controller:'home-assistant',origin,id:grant.id,key:Buffer.from(grant.key,'hex')};
 await claimHomeAssistantSetup(setup);
 return setup;
}

async function installHomeAssistantPanel(grant,{address,mac,code,unpaired}){
 const result=await setupRequest(grant,{action:'pair',address,mac,code,unpaired:unpaired===true});
 if(result?.id!==mac.replaceAll(':','').slice(-6))
  throw new Error('Home Assistant did not confirm the panel.');
 return {homeAssistant:true,id:result.id};
}

module.exports={parseHomeAssistantSetup,claimHomeAssistantSetup,claimLinkedHomeAssistantSetup,installHomeAssistantPanel};
