'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
 /** Safe errors for the connection dialogs, without remote response content. */
class InstallationConflict extends Error{
 /** Return only a local profile reference after a verified identity match. */
 constructor(message,match){
  super(message);
  if(match)this.match=match;
 }
}
const validHomeyId=value=>typeof value==='string'&&/^[a-f0-9]{24}$/i.test(value);
const platforms=['homey','home-assistant','hue'];
const validId=id=>typeof id==='string'&&(id==='default'||/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id));

/** Keep labels out of file paths and reject control characters. */
function label(value){
 if(typeof value!=='string'||!value.trim()||value.length>60||/[\x00-\x1f\x7f]/.test(value))throw new Error('Enter a name of up to 60 characters.');
 return value.trim();
}

/** One original Studio profile per home, with isolated additional installations. */
function home(id,name){
 return {id,name,profiles:[{id,type:'primary',names:{},identities:{}}]};
}

/** Reject corrupt indexes instead of opening a different home with empty settings. */
function validate(data){
 const ids=new Set();
 if(data?.version!==1||!Array.isArray(data.homes)||!data.homes.length)throw new Error('Invalid Studio homes.');
 for(const h of data.homes){
  label(h.name);
  if(!Array.isArray(h.profiles)||h.profiles[0]?.id!==h.id)throw new Error('Invalid Studio home.');
  for(const [i,p] of h.profiles.entries()){
   if(!validId(p.id)||(p.id==='default'&&(i!==0||h!==data.homes[0]))||ids.has(p.id)||!(i?platforms.includes(p.type):p.type==='primary'))throw new Error('Invalid installation.');
   if(p.homeyId!==undefined&&(!validHomeyId(p.homeyId)||!p.identities.homey))throw new Error('Invalid Homey identity.');
   ids.add(p.id);
   for(const [key,value] of Object.entries(p.names)){if(!platforms.includes(key))throw new Error('Invalid installation.');label(value);}
   for(const [key,value] of Object.entries(p.identities)){
    if(!platforms.includes(key)||typeof value!=='string'||!value||value.length>200)throw new Error('Invalid installation.');
   }
  }
 }
 if(!ids.has(data.selected))throw new Error('Invalid installation.');
 return data;
}

/** Store only routing metadata. The existing per-profile credential provider owns all secrets. */
class DesktopHomes{
 constructor(directory,defaultName,storage=fs){
  this.root=directory;
  this.storage=storage;
  this.file=path.join(directory,'studio-homes.json');
  this.data=validate(storage.existsSync(this.file)?JSON.parse(storage.readFileSync(this.file,'utf8')):
   {version:1,selected:'default',homes:[home('default',defaultName)]});
 }
 /** Commit a complete validated selection before exposing it to callers. */
 commit(next){
  validate(next);
  const temp=this.file+'.tmp';
  this.storage.writeFileSync(temp,JSON.stringify(next),{mode:0o600});
  this.storage.renameSync(temp,this.file);
  this.data=next;
 }
 /** Resolve a known ID, never a renderer-supplied path. */
 locate(id=this.data.selected,data=this.data){
  for(const h of data.homes){
   const profile=h.profiles.find(p=>p.id===id);
   if(profile)return {home:h,profile,directory:id==='default'?this.root:path.join(this.root,'installations',id)};
  }
  throw new Error('Unknown installation.');
 }
 /** Plan a change without making an unavailable profile the startup target. */
 plan({action,id,name,type,expected}){
  if(expected!==this.data.selected)throw new Error('Open the current home again.');
  const next=structuredClone(this.data);
  const current=this.locate(expected,next).home;
  if(action==='remove-home'){
   if(id!==current.id||next.homes.length<2)throw new Error('Invalid home action.');
   // Only the index changes. The original directory also owns global Studio files.
   next.homes=next.homes.filter(h=>h!==current);
   next.selected=next.homes[0].id;
  }else if(action==='cancel-empty'){
   const profile=this.locate(expected,next).profile;
   if(profile.type==='primary'||Object.keys(profile.identities).length)throw new Error('Invalid home action.');
   current.profiles=current.profiles.filter(p=>p!==profile);
   next.selected=current.id;
  }else if(action==='select')next.selected=this.locate(id,next).profile.id;
  else if(action==='home'||action==='rename-home'){
   const title=label(name);
   if(next.homes.some(h=>h.name.toLowerCase()===title.toLowerCase()&&(action==='home'||h!==current)))throw new Error('Choose a different name.');
   if(action==='home'){
    next.selected=randomUUID();
    next.homes.push(home(next.selected,title));
   }else current.name=title;
  }else if((action==='add'||action==='rename')&&platforms.includes(type)){
   const title=label(name);
   if(current.profiles.some(p=>p.names[type]?.toLowerCase()===title.toLowerCase()&&(action==='add'||p.id!==id)))throw new Error('Choose a different name.');
   if(action==='add'){
    next.selected=randomUUID();
    current.profiles.push({id:next.selected,type,names:{[type]:title},identities:{}});
   }else{
    const p=current.profiles.find(item=>item.id===id);
    if(!p||p.type!=='primary'&&p.type!==type)throw new Error('Unknown installation.');
    p.names[type]=title;
   }
  }else throw new Error('Invalid home action.');
  return validate(next);
 }
 /** Resolve a duplicate across homes without handing any controller credentials to the editor. */
 #rejectDuplicate(profileId,type,identity,homeyId){
  for(const home of this.data.homes){
   const match=home.profiles.find(p=>p.id!==profileId&&(
    homeyId&&p.homeyId?p.homeyId===homeyId:p.identities[type]===identity));
   if(homeyId&&home.profiles.some(p=>p.id!==profileId&&p.homeyId&&p.homeyId!==homeyId&&p.identities[type]===identity))
    throw new InstallationConflict('Choose the matching installation.');
   if(match)throw new InstallationConflict('This installation is already saved. Select it under My home.',
    {home:home.id,id:match.id,type});
  }
 }
 /** Pin controller identity before importing designs or sharing peer data, independently of IP. */
 identify(profileId,type,identity){
  const {profile}=this.locate(profileId);
  if(!platforms.includes(type)||profile.type!=='primary'&&profile.type!==type||
    typeof identity!=='string'||!identity||identity.length>200)throw new InstallationConflict('Choose the matching installation.');
  if(profile.identities[type]===identity)return;
  this.#rejectDuplicate(profileId,type,identity);
  if(profile.identities[type])throw new InstallationConflict('This is a different installation. Add it under My home.');
  const next=structuredClone(this.data);
  this.locate(profileId,next).profile.identities[type]=identity;
  this.commit(next);
 }
 /** Keep the original app ID as a recovery anchor for profiles written before the first hub pin. */
 identifyHomey(profileId,controllerId,homeyId,confirmed=false){
  const {profile}=this.locate(profileId);
  const original=profile.identities.homey;
  if(!['primary','homey'].includes(profile.type)||!validHomeyId(homeyId)||
    typeof controllerId!=='string'||!controllerId||controllerId.length>200)
   throw new InstallationConflict('Choose the matching installation.');
  if(profile.homeyId===homeyId)return true;
  this.#rejectDuplicate(profileId,'homey',controllerId,homeyId);
  if(profile.homeyId)
   throw new InstallationConflict('This is a different installation. Add it under My home.');
  if(original&&original!==controllerId&&!confirmed)return false;
  const next=structuredClone(this.data);
  const target=this.locate(profileId,next).profile;
  target.identities.homey=original||controllerId;
  target.homeyId=homeyId;
  this.commit(next);
  return true;
 }
 /** Return only names, opaque IDs and the active home's panel summaries to the editor. */
 overview(runtimes){
  const {home}=this.locate();
  return {selected:this.data.selected,home:home.id,homes:this.data.homes.map(({id,name,profiles})=>({
    id,name,installations:profiles.flatMap(p=>platforms.filter(type=>p.identities[type]).map(type=>({type,id:p.id}))),
   })),
   profiles:home.profiles.map(({id,type,names,identities})=>{
    const runtime=runtimes.get(id);
    const data=runtime?.data||{};
    const links={homey:data.homeyConnection,'home-assistant':data.homeAssistantConnection,hue:data.hueConnection};
    const connected={homey:runtime?.homey.status.connected,'home-assistant':runtime?.homeAssistant.connected,hue:runtime?.bridgeOnline};
    const services=platforms.filter(key=>links[key]||identities[key]||type===key).map(key=>({
     type:key,name:names[key],saved:Boolean(links[key]),online:Boolean(links[key]&&connected[key]),
    }));
    const panels=[];
    if(id!==this.data.selected){
     const add=(list,controller)=>{
      for(const panel of list||[]){
       if(typeof panel?.id!=='string'||panel.demo||panels.some(p=>p.id.replace(/^btn_/,'')===panel.id.replace(/^btn_/,'')))continue;
       panels.push({id:panel.id,name:String(panel.name||panel.id),controller});
      }
     };
     if(links.homey)add(data.homeySnapshot?.state?.panels,'homey');
     add(data.state?.panels.filter(p=>!data.hardware?.panels?.[p.id]?.homeyControllerId),'desktop');
     add(data.linkedHaPanels,'home-assistant');
    }
    return {id,type,services,panels,unavailable:!runtime};
   })};
 }
}
module.exports={DesktopHomes,InstallationConflict};
