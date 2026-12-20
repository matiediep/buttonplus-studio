'use strict';
const {Bonjour}=require('bonjour-service');
const {local}=require('../vendor/studio/lib/MediaArtwork');
const {setTimeout:wait}=require('node:timers/promises');

// Discover supported local services by identity. No addresses are read from imported designs.
async function discover(){
 const bonjour=new Bonjour();
 const players=new Map();
 const browsers=[];
 try{
  for(const type of ['musc','sonos'])browsers.push(bonjour.find({type},service=>{
   const host=service.addresses?.find(local);
   const id=type==='musc'?service.txt?.mac:service.name?.replace(/^Sonos-/i,'');
   if(!host||!/^[a-f0-9]{12}$/i.test(id)||type==='musc'&&service.port!==11000)return;
   const source=type+'-'+id.toLowerCase()+'|speaker_playing';
   players.set(source,{type,host,name:service.name,status:source});
  }));
  await wait(1400);
  return players;
 }finally{
  for(const browser of browsers)browser.stop();
  bonjour.destroy();
 }
}

// Limit address reuse to the active observer and refresh periodically after network changes.
function resolver(){
 let until=0,devices;
 return async (source,localName)=>{
  if(Date.now()>until){
   devices=await discover();
   until=Date.now()+60000;
  }
  // Older Homey versions cannot preview. Match only a unique local BluOS service by name.
  const matches=localName?[...devices.values()].filter(p=>p.type==='musc'&&p.name.trim().toLowerCase().replace(/^bluesound\s+/,'')===localName):[];
  const player=localName?(matches.length===1?matches[0]:null):devices.get(source);
  return player&&{...player,peers:devices};
 };
}
module.exports={discover,resolver};
