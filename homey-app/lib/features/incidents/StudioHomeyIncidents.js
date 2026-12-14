'use strict';

const {homeySnapshot,projectHomeyDevice}=require('../../StudioIncidents');
const source='homey:local';
const categories=['homey:unavailable','homey:battery','homey:alarm'];
const deviceFields=['name','available','unavailableMessage','lastSeenAt','zone','capabilitiesObj',
  'capabilities','class','virtualClass','driverId','icon','iconObj'];
const iconFields=['capabilities','class','virtualClass','driverId','icon','iconObj'];
const retryDelay=30000;

function hasDeviceMetadata(device) {
  return typeof device?.name==='string' && typeof device.available==='boolean' &&
    device.capabilitiesObj && typeof device.capabilitiesObj==='object';
}

class StudioHomeyIncidents {
  constructor({api,configuration,canDeliver,deliver,onError,onSync,startAt=0,clock=()=>performance.now()}) {
    Object.assign(this,{api,configuration,canDeliver,deliver,onError,onSync,startAt,clock});
    this.watches=new Map();
    this.devices=new Map();
    this.zones=Object.create(null);
    this.pending=new Map();
    this.baselineTargets=new Set();
    this.needsSnapshot=true;
    this.needsFullSnapshot=true;
  }

  waiting() {
    return this.clock()<this.startAt;
  }

  tick() {
    if(this.closed)return;
    if(this.waiting()){
      this.startTimer??=setTimeout(()=>{
        this.startTimer=null;
        this.tick();
      },Math.ceil(this.startAt-this.clock()));
      this.startTimer.unref();
      return;
    }
    clearTimeout(this.startTimer);
    this.startTimer=null;
    if(!this.subscription&&!this.connecting){
      this.connecting=this.api.subscribeDeviceEvents('homey:manager:devices',{
        onEvent:(event,device)=>{
          const id=typeof device==='string'?device:device?.id;
          if(['device.create','device.update','device.delete'].includes(event))
            this.schedule(id,event==='device.delete',typeof device==='object'?device:undefined);
        },
        onReconnect:()=>{this.connected=true;this.resync();},
        onDisconnect:()=>{this.connected=false;this.needsSnapshot=true;this.needsFullSnapshot=true;this.pending.clear();},
        onReconnectError:error=>{
          this.connected=false;
          this.subscription?.unsubscribe();
          this.subscription=null;
          this.retry(error);
        },
      }).then(subscription=>{
        if(this.closed){subscription.unsubscribe();return;}
        this.subscription=subscription;
        this.connected=true;
        this.resync();
      }).catch(error=>this.retry(error)).finally(()=>{this.connecting=null;});
    }
    return this.flush();
  }

  resync(target) {
    if(target)this.baselineTargets.add(target);
    else this.needsFullSnapshot=true;
    this.needsSnapshot=true;
    return this.flush();
  }

  retry(error) {
    if(this.closed)return;
    this.onError(error);
    this.retryTimer??=setTimeout(()=>{
      this.retryTimer=null;
      this.tick();
    },retryDelay);
    this.retryTimer.unref();
  }

  schedule(id,deleted=false,device,live=false) {
    if(this.closed||!this.connected||typeof id!=='string')return;
    if(deleted){
      this.pending.set(id,{deleted:true});
    }else{
      const previous=this.pending.get(id);
      const change=previous&&!previous.deleted?previous:{};
      if(device&&deviceFields.some(field=>Object.hasOwn(device,field))){
        const fields=deviceFields.filter(field=>Object.hasOwn(device,field));
        change.device={...change.device,...Object.fromEntries(fields.map(field=>[field,device[field]]))};
        if(device.zone&&typeof device.zone==='object'&&typeof device.zone.name==='string')
          this.zones[device.zone.id]={name:device.zone.name};
      }else if(!live){
        change.read=true;
      }
      this.pending.set(id,change);
    }
    this.flush();
  }

  flush() {
    if(this.closed||this.waiting()||!this.connected||!this.canDeliver()||!(this.needsSnapshot||this.pending.size))return this.syncing;
    if(this.syncing)return this.syncing;
    if(this.retryTimer)return;
    let completed=false;
    this.syncing=this.drain().then(()=>{completed=true;}).catch(error=>{
      if(!this.closed){
        this.needsSnapshot=true;
        this.retry(error);
      }
    }).finally(()=>{
      this.syncing=null;
      if(completed)this.flush();
    });
    return this.syncing;
  }

  async drain() {
    while(!this.closed&&this.connected&&this.canDeliver()){
      if(this.needsFullSnapshot){
        this.needsFullSnapshot=false;
        this.needsSnapshot=true;
        this.baselineTargets.clear();
        this.pending.clear();
        try { await this.readInventory(); }
        catch(error){ this.needsFullSnapshot=true;throw error; }
      }else if(this.pending.size){
        const [id,change]=this.pending.entries().next().value;
        this.pending.delete(id);
        try { await this.sendDevice(id,change); }
        catch(error){
          if(!this.pending.has(id))this.pending.set(id,change);
          throw error;
        }
      }else if(this.needsSnapshot){
        const targets=this.baselineTargets.size?[...this.baselineTargets]:undefined;
        this.needsSnapshot=false;
        this.baselineTargets.clear();
        const {observations}=homeySnapshot(source,[...this.devices.values()],this.zones,this.configuration());
        try { await this.deliver({observations,replaces:categories,targets,syncComplete:true}); }
        catch(error){
          for(const target of targets||[])this.baselineTargets.add(target);
          throw error;
        }
        await this.onSync(this.devices.size);
      }else return;
    }
  }

  async readInventory() {
    const before=new Map([...this.watches].map(([id])=>[id,this.capabilitySnapshot(id)]));
    const [devices,zones]=await Promise.all([
      this.api.devices.projectDevices(projectHomeyDevice),this.api.zones.getZones(),
    ]);
    if(this.closed||!this.connected)return;
    this.devices=new Map(Object.entries(devices));
    this.zones=Object.assign(Object.create(null),Object.fromEntries(
      Object.entries(zones).map(([id,{name}])=>[id,{name}])));
    for(const id of this.watches.keys())if(!this.devices.has(id))this.unwatch(id);
    for(const device of this.devices.values())this.watchCapabilities(device,before.get(device.id));
  }

  async sendDevice(id,{deleted,read,device:payload}) {
    const previous=this.devices.get(id);
    let before;
    let device=deleted?undefined:previous;
    if(!deleted){
      if(read||(!previous&&!hasDeviceMetadata(payload))){
        before=this.capabilitySnapshot(id);
        try { device=projectHomeyDevice(await this.api.devices.getDevice({id})); }
        catch(error){if(error.statusCode!==404)throw error;device=undefined;}
      }else if(payload){
        const projected=projectHomeyDevice(payload,id);
        device={...previous,id};
        for(const key of ['name','available','unavailableMessage','lastSeenAt','zone'])
          if(Object.hasOwn(payload,key))device[key]=projected[key];
        if(!previous||iconFields.some(key=>Object.hasOwn(payload,key)))
          device.incidentIcon=projected.incidentIcon??previous?.incidentIcon;
        const capabilities=previous?.capabilitiesObj||{};
        device.capabilitiesObj={...capabilities,...projected.capabilitiesObj};
        if(Array.isArray(payload.capabilities))
          for(const key of Object.keys(device.capabilitiesObj))
            if(!payload.capabilities.includes(key))delete device.capabilitiesObj[key];
      }
    }
    const zone=device?.zone;
    if(zone&&!Object.hasOwn(this.zones,zone)){
      try { this.zones[zone]={name:(await this.api.zones.getZone({id:zone})).name}; }
      catch(error){if(error.statusCode!==404)throw error;this.zones[zone]=null;}
    }
    if(this.closed||!this.connected)return;
    if(!device){
      this.devices.delete(id);
      this.unwatch(id);
      await this.deliver({observations:categories.map(category=>({category,subject:id,status:'healthy'}))});
      return;
    }
    if(device!==previous){
      this.devices.set(id,device);
      this.watchCapabilities(device,before);
    }
    const {observations}=homeySnapshot(source,[device],this.zones,this.configuration());
    await this.deliver({observations});
  }

  capabilitySnapshot(id) {
    return new Map([...this.watches.get(id)||[]].map(([key,subscription])=>[key,subscription.revision]));
  }

  watchCapabilities(device,before) {
    const {id,capabilitiesObj}=device;
    const subscriptions=this.watches.get(id)||new Map();
    for(const [key,subscription] of subscriptions){
      if(Object.hasOwn(capabilitiesObj,key))continue;
      subscription.destroy();
      subscriptions.delete(key);
    }
    const shared={};
    for(const [key,reading] of Object.entries(capabilitiesObj)){
      let subscription=subscriptions.get(key);
      if(!subscription){
        subscription=this.api.devices.observeDeviceCapability(id,key,reading,()=>{
          this.schedule(id,false,undefined,true);
        },{distinct:true});
        subscriptions.set(key,subscription);
      }else if(!before||before.get(key)===subscription.revision){
        if(subscription.reading!==reading)subscription.accept(reading);
      }
      Object.defineProperty(shared,key,{enumerable:true,get:()=>subscription.reading});
    }
    if(subscriptions.size)this.watches.set(id,subscriptions);
    else this.watches.delete(id);
    device.capabilitiesObj=shared;
  }

  unwatch(id) {
    const watch=this.watches.get(id);
    this.watches.delete(id);
    for(const subscription of watch?.values()||[])subscription.destroy();
  }

  close() {
    this.closed=true;
    clearTimeout(this.startTimer);
    clearTimeout(this.retryTimer);
    this.subscription?.unsubscribe();
    for(const id of this.watches.keys())this.unwatch(id);
    this.pending.clear();
    this.baselineTargets.clear();
    this.devices.clear();
    this.zones=Object.create(null);
  }
}

module.exports=StudioHomeyIncidents;
