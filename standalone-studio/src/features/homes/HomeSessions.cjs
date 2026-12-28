'use strict';

const {openDesktopProfile}=require('../../profile-credentials.cjs');
const {Runtime}=require('../../runtime.cjs');
const {createHash}=require('node:crypto');
/** Compare a new installation with its initial state without retaining credentials. */
const initialState=r=>createHash('sha256').update(JSON.stringify(r.data)).digest('hex');
const Icons=require('../../../vendor/studio/settings/icon-library.js');

/** Run the controllers of one home together. Never share credentials, drafts or panel listeners. */
class HomeSessions{
 constructor(homes,secrets,create=async directory=>{
  const profile=await openDesktopProfile(directory,secrets);
  return new Runtime(directory,{secrets,profile});
 }){
  this.homes=homes;
  this.create=create;
  this.secrets=secrets;
  this.sessions=new Map();
  this.fresh=new WeakMap();
 }
 /** The foreground editor targets exactly one authenticated installation. */
 get current(){return this.sessions.get(this.homes.data.selected);}
 /** A POST used only to fetch preview data must not block switching an offline home. */
 static blocksSwitch(method,route,body){
  if(method!=='POST')return false;
  if(route==='/studio/firmware/releases')return body?.action!=='state';
  return !['/ha/discover','/ha/discover/verify','/desktop/ha/refresh','/studio/live/values','/studio/live/artwork','/studio/mqtt/preview',
   '/studio/editor/devices','/desktop/ha/panel-values','/desktop/ha/panel-artwork'].includes(route);
 }
 /** Keep switching and shutdown outside firmware, USB and pairing operations. */
 get busy(){
  return this.switching||[...this.sessions.values()].some(r=>r.operationBusy||r.usbBusy||r.firmware.busy||r.hue.pendingAction||r.homeAssistant.revoking);
 }
 /** Load verified metadata before accepting a new controller in this slot. */
 async open(id,data){
  const {directory}=this.homes.locate(id,data);
  const runtime=await this.create(directory);
  try{
   runtime.homeReads=new AbortController();
   const stored=runtime.data;
   const remember=(type,key)=>{
    if(runtime.closing)throw new Error('Open the current home again.');
    this.homes.identify(id,type,key);
   };
   // Only a new, authorised link can request confirmation for an unrecognised legacy install.
   runtime.identifyHomey=(controllerId,homeyId,confirmed=false)=>{
    if(runtime.closing)throw new Error('Open the current home again.');
    return this.homes.identifyHomey(id,controllerId,homeyId,confirmed);
   };
   runtime.confirmLegacyHomey=address=>{
    const {home,profile}=this.homes.locate(id);
    return this.homes.data.selected===id&&this.confirmLegacyHomey?.(home.name,profile.names.homey,address);
   };
   const saved=stored.homeyConnection;
   if(saved?.homeyId){
    if(!runtime.identifyHomey(saved.controllerId,saved.homeyId))throw new Error('Choose the matching installation.');
   }else if(saved?.controllerId)remember('homey',saved.controllerId);
   if(stored.homeAssistantConnection&&stored.studioPeerLink?.fingerprint)
    remember('home-assistant',JSON.parse(stored.studioPeerLink.fingerprint)[1]);
   if(stored.hueConnection?.secret){
    const registration=JSON.parse(await this.secrets.decrypt(stored.hueConnection.secret));
    remember('hue',registration.id);
   }
   runtime.identifyInstallation=remember;
   // Do not let a different Homey adopt a pending offline draft.
   runtime.forgetInstallation=type=>{
    if(type==='homey'&&runtime.data.homeyDraft)return;
    const next=structuredClone(this.homes.data);
    const {profile}=this.homes.locate(id,next);
    delete profile.identities[type];
    if(type==='homey')delete profile.homeyId;
    this.homes.commit(next);
   };
   // Only the active home's opaque profile ID can accompany an authenticated discovery result.
   runtime.bridgeProfile=bridge=>this.homes.locate(id).home.profiles.find(p=>p.identities.hue===bridge)?.id;
   await runtime.start();
   // Earlier versions kept the HA token while waiting for the other controller.
   if(stored.studioPeerLink?.revocation)await runtime.homeAssistant.disconnect();
   return runtime;
  }catch(error){await runtime.close().catch(()=>{});throw error;}
 }
 /** Load the selected editor first so another unavailable profile cannot block it. */
 async start(){
  const {selected}=this.homes.data;
  const {home}=this.homes.locate();
  this.sessions.set(selected,await this.open(selected,this.homes.data));
  await this.startOthers(home);
  this.activate();
 }
 /** Isolate startup failures to one installation and keep its entry visible. */
 async startOthers(home){
  for(const p of home.profiles){
   if(this.sessions.has(p.id))continue;
   try{this.sessions.set(p.id,await this.open(p.id,this.homes.data));}
   catch(error){this.current.log('Installation unavailable: '+error.message);}
  }
 }
 /** The foreground editor polls its own controllers. Poll only the other installations here. */
 activate(){
  Icons.setCustom(this.current.data.customIcons||[]);
  clearInterval(this.timer);
  if(this.sessions.size<2)return;
  this.refresh();
  this.timer=setInterval(()=>this.refresh(),60000);
  this.timer.unref();
 }
 /** Avoid reading the entire design repeatedly when the cached Homey revision is current. */
 async refreshHomey(r){
  const signal=AbortSignal.timeout(10000);
  const known=r.data.homeySnapshot?.syncRevision;
  if(known&&(await r.homey.call('GET','/studio/status',{},signal)).syncRevision===known)return;
  await r.homey.load(false,true,signal);
 }
 /** Update only saved links and keep their last successful inventory on failure. */
 refresh(){
  for(const r of this.sessions.values()){
   if(r===this.current||r.homeReading||r.closing||r.operationBusy)continue;
   const tasks=[];
   if(r.data.homeyConnection)tasks.push(this.refreshHomey(r));
   if(r.data.homeAssistantConnection)tasks.push(r.homeAssistant.refresh());
   if(r.data.hueConnection)tasks.push(r.hue.run('GET','/desktop/hue'));
   r.homeReading=Promise.allSettled(tasks).finally(()=>{r.homeReading=null;});
  }
 }
 /** Allow only an untouched new entry to be cancelled. No files are deleted. */
 get canCancel(){
  const r=this.current;
  if(!r||!this.fresh.has(r))return false;
  const {profile}=this.homes.locate();
  return profile.type!=='primary'&&!Object.keys(profile.identities).length&&
   !r.data.homeyConnection&&!r.data.homeAssistantConnection&&!r.data.hueConnection&&!r.data.state.panels.length&&
   !Object.keys(r.data.hardware?.panels||{}).length&&this.fresh.get(r)===initialState(r);
 }
 /** Keep all same-home listeners running and recover the original home if startup fails. */
 async change(command){
  if(this.busy)throw new Error('Wait for the current panel operation to finish.');
  const previous=this.homes.data;
  if(command.action==='cancel-empty'&&!this.canCancel)throw new Error('Invalid home action.');
  const next=this.homes.plan(command);
  const target=this.homes.locate(next.selected,next);
  const otherHome=target.home.id!==this.homes.locate().home.id;
  this.switching=true;
  let opened;
  try{
   if(next.selected===previous.selected){
    this.homes.commit(next);
    return false;
   }
   if(otherHome)await this.close();
   if(!this.sessions.has(next.selected))opened=await this.open(next.selected,next);
   // Merge identities verified while the new profile was opening.
   if(this.homes.data!==previous){
    const profiles=new Map(this.homes.data.homes.flatMap(h=>h.profiles.map(p=>[p.id,p])));
    for(const h of next.homes)for(const p of h.profiles){
     const verified=profiles.get(p.id);
     if(verified)p.identities={...verified.identities};
     if(verified?.homeyId)p.homeyId=verified.homeyId;
     else if(verified)delete p.homeyId;
    }
   }
   this.homes.commit(next);
   if(command.action==='cancel-empty'&&!otherHome){
    const removed=this.sessions.get(previous.selected);
    this.sessions.delete(previous.selected);
    this.fresh.delete(removed);
    await removed.close();
   }
   if(opened)this.sessions.set(next.selected,opened);
   if(command.action==='add')this.fresh.set(opened,initialState(opened));
   if(otherHome)await this.startOthers(target.home);
   this.activate();
   return true;
  }catch(error){
   if(opened&&!this.sessions.has(next.selected))await opened.close();
   if(otherHome&&!this.current)await this.start();
   else if(this.current)Icons.setCustom(this.current.data.customIcons||[]);
   throw error;
  }finally{this.switching=false;}
 }
 /** Drain pending inventory reads before releasing the home and its panel endpoints. */
 async close(){
  clearInterval(this.timer);
  const active=[...this.sessions.values()];
  // Unreachable Homeys must not hold up the next home. Let all writes finish.
  for(const runtime of active)runtime.homeReads.abort();
  await Promise.allSettled(active.flatMap(r=>[r.homeReading,r.homeAssistant.pending,r.homeAssistant.peerPending,r.hue.statusReading]));
  await Promise.all(active.map(r=>r.close()));
  this.sessions.clear();
  this.fresh=new WeakMap();
 }
}
module.exports={HomeSessions};
