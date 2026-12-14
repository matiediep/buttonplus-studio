'use strict';

const {isDeepStrictEqual}=require('node:util');

const deviceManager='homey:manager:devices';
const topologyEvents=new Set(['device.create','device.update','device.delete']);

class StudioHomeySelection {
  constructor({api,project,projectEvent,rescanOnEvent,load=()=>api.devices.projectDevices(project),fields,onChange=()=>{},onError}) {
    Object.assign(this,{api,project,projectEvent,rescanOnEvent,load,fields,onChange,onError});
    this.records=new Map();
    this.pending=new Map();
    this.full=true;
    this.generation=0;
  }

  start() {
    if(this.closed||this.retry)return this.work;
    if(this.subscription)return this.flush();
    this.connecting??=this.api.subscribeDeviceEvents(deviceManager,{
      onEvent:(event,device)=>{
        if(!topologyEvents.has(event))return;
        const id=typeof device==='string'?device:device?.id;
        if(typeof id!=='string')return;
        if(this.rescanOnEvent?.(event,device,id)){
          void this.resync();
          return;
        }
        if(event==='device.update'&&device&&typeof device==='object'&&Object.keys(device).some(key=>key!=='id')&&
           !this.fields.some(key=>Object.hasOwn(device,key)))return;
        const projected=event==='device.delete'?null:
          device&&typeof device==='object'?this.projectEvent?.(device,id,this.records.get(id)):undefined;
        this.queue(id,projected);
      },
      onDisconnect:()=>{this.connected=false;this.full=true;this.generation++;this.pending.clear();},
      onReconnect:()=>{this.connected=true;this.full=true;void this.flush();},
      onReconnectError:error=>{
        this.connected=false;
        this.full=true;
        this.generation++;
        this.subscription?.unsubscribe();
        this.subscription=null;
        this.retryAfter(error);
      },
    }).then(subscription=>{
      if(this.closed){subscription.unsubscribe();return;}
      this.subscription=subscription;
      this.connected=true;
      return this.flush();
    }).catch(error=>this.retryAfter(error)).finally(()=>{this.connecting=null;});
    return this.connecting;
  }

  resync() {
    this.full=true;
    return this.flush();
  }

  queue(id,projected) {
    if(this.closed||typeof id!=='string')return;
    this.pending.set(id,projected);
    return this.flush();
  }

  flush() {
    if(this.closed||!this.connected||this.retry)return this.work;
    this.work??=this.drain().catch(error=>this.retryAfter(error)).finally(()=>{
      this.work=null;
      if(this.full||this.pending.size)void this.flush();
    });
    return this.work;
  }

  async drain() {
    while(!this.closed&&this.connected&&(this.full||this.pending.size)){
      const generation=this.generation;
      const started=performance.now();
      if(this.full){
        this.full=false;
        this.pending.clear();
        try{
          const projected=await this.load();
          if(this.closed||generation!==this.generation)continue;
          this.records=new Map(Object.values(projected).map(item=>[item.id,item]));
          this.onChange(this.records,started);
        }catch(error){this.full=true;throw error;}
      }else{
        const [id,projected]=this.pending.entries().next().value;
        this.pending.delete(id);
        let next=projected??undefined;
        try{
          if(projected===undefined){
            const device=await this.api.devices.getDevice({id});
            next=device?this.project(device,id):undefined;
          }
        }catch(error){
          if(error.statusCode!==404){
            if(!this.pending.has(id))this.pending.set(id,projected);
            throw error;
          }
        }
        if(this.closed||generation!==this.generation||this.pending.has(id)||
           isDeepStrictEqual(this.records.get(id),next))continue;
        if(next)this.records.set(id,next);
        else this.records.delete(id);
        this.onChange(this.records,started);
      }
    }
  }

  retryAfter(error) {
    if(this.closed||this.retry)return;
    this.onError(error);
    this.retry=setTimeout(()=>{
      this.retry=null;
      void this.start();
    },5000);
    this.retry.unref();
  }

  close() {
    this.closed=true;
    clearTimeout(this.retry);
    this.subscription?.unsubscribe();
    this.pending.clear();
    this.records.clear();
  }
}

module.exports=StudioHomeySelection;
