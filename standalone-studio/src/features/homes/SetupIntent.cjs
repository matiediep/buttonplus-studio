'use strict';
const {isIPv4}=require('node:net');
const {websocketAddress}=require('../../home-assistant-link.cjs');

/** Cross-home USB setup carries only the chosen platform. Panel codes stay inside one home. */
function setupIntent(intent,homes,command){
 if(!intent)return null;
 const {action,type,id,panel,address}=intent;
 const invalid=()=>new Error('Invalid home action.');
 if(!['panel','usb','connect','pair'].includes(action)||!['homey','home-assistant','hue','desktop'].includes(type))throw invalid();
 const next={action,type};
 if(action==='panel'){
  if(typeof id!=='string'||id.length>120)throw invalid();
  return {...next,id};
 }
 if(command.action==='select'&&homes.locate(command.id).home!==homes.locate().home){
  const {profile}=homes.locate(command.id);
  if(action!=='usb'||type==='desktop'||address||panel||!profile.identities?.[type])throw invalid();
  if(intent.choose===true)next.choose=true;
  return next;
 }
 if(command.action!=='add'&&command.action!=='select')throw invalid();
 const target=command.action==='add'?command.type:homes.locate(command.id).profile.type;
 if(target!=='primary'&&target!==type)throw invalid();
 if(action==='pair'){
  if(!isIPv4(panel?.address)||typeof panel.mac!=='string'||typeof panel.id!=='string'||!/^([a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(panel.mac)||
     !/^[a-f0-9]{6}$/.test(panel.id)||panel.mac.replaceAll(':','').slice(-6).toLowerCase()!==panel.id||
     panel.code!=null&&(typeof panel.code!=='string'||!/^[a-zA-Z0-9]{0,5}$/.test(panel.code))||panel.network&&!isIPv4(panel.network))throw invalid();
  next.panel={id:panel.id,address:panel.address,mac:panel.mac,network:panel.network||'',code:panel.code||''};
 }
 if(address){
  if(typeof address!=='string'||address.length>2048)throw invalid();
  if(type==='home-assistant')websocketAddress(address);
  else if(type!=='hue'||!isIPv4(address))throw invalid();
  next.address=address;
 }
 return next;
}
module.exports={setupIntent};
