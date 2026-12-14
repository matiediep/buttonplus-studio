'use strict';

const StudioHomeySelection=require('./StudioHomeySelection');
const Pages=require('../settings/device-pages');
const fields=['measure_power','measure_battery','measure_battery_capacity'];
const battery=device=>device.energyObj?.homeBattery===true||device.energy?.homeBattery===true;

function reading(id,value,units){
  return {id,value,units,type:'number',getable:true};
}

function batteryLevel(devices) {
  let weighted=0,total=0;
  for(const device of devices){
    const percent=device.capabilitiesObj?.measure_battery?.value;
    if(device.available===false||!Number.isFinite(percent)||percent<0||percent>100)return null;
    if(devices.length===1)return percent;
    const capacity=device.capabilitiesObj.measure_battery_capacity;
    const factor=Pages.solarUnit('today',capacity?.units);
    if(!factor||!Number.isFinite(capacity?.value)||capacity.value<=0)return null;
    const kwh=capacity.value*factor;
    weighted+=percent*kwh;
    total+=kwh;
  }
  return total?weighted/total:null;
}

class StudioHomeyEnergy {
  constructor(api,onError) {
    this.api=api;
    this.onError=onError;
    this.listeners=new Set();
    this.watches=new Map();
    this.meters=new Set();
    this.cumulative=new Set();
    this.selection=new StudioHomeySelection({
      api,fields:['energyObj','energy','available','capabilities','capabilitiesObj'],
      project:(device,id)=>this.project(device,id),
      projectEvent:(device,id,current)=>{
        if(device.capabilitiesObj&&(Object.hasOwn(device,'energyObj')||Object.hasOwn(device,'energy')))
          return this.project(device,id)??null;
        if(!current&&!battery(device)&&!this.meters.has(id))return null;
      },
      rescanOnEvent:(event,device,id)=>{
        if(event==='device.delete')return this.cumulative.delete(id);
        const energy=device?.energyObj||device?.energy;
        if(!Object.hasOwn(energy||{},'cumulative'))return false;
        const isMeter=energy.cumulative===true;
        if(isMeter===this.cumulative.has(id))return false;
        if(isMeter)this.cumulative.add(id);
        else this.cumulative.delete(id);
        return true;
      },
      load:()=>this.load(),
      onChange:(records,started)=>this.updateWatches(records,started),onError,
    });
  }

  project(device,id,registered=battery(device),isMeter=this.meters.has(id)){
    if(!registered&&!isMeter)return;
    const capabilitiesObj={};
    for(const key of fields){
      const capability=device.capabilitiesObj?.[key];
      if(capability)capabilitiesObj[key]={value:capability.value,units:capability.units};
    }
    return {id,registered,available:device.available,reportedPower:device.energyObj?.W,capabilitiesObj};
  }

  async load(){
    const report=await this.api.energy.getLiveReport();
    if(!Array.isArray(report?.items))throw new Error('Homey Energy heeft geen apparatenoverzicht teruggegeven.');
    const cumulative=report.items.filter(item=>item.type==='cumulative');
    const meters=cumulative.filter(item=>item.includedInTotal!==false);
    const gridSnapshot=meters.length&&Number.isFinite(report.totalCumulative?.W)?report.totalCumulative.W:null;
    const meterIds=new Set(meters.map(item=>item.id).filter(id=>typeof id==='string'));
    const batteries=new Set(report.items.filter(item=>item.isHomeBattery===true&&typeof item.id==='string')
      .map(item=>item.id));
    const selected=[...new Set([...meterIds,...batteries])];
    const records=await Promise.all(selected.map(async id=>{
      try{return this.project(await this.api.devices.getDevice({id}),id,batteries.has(id),meterIds.has(id));}
      catch(error){
        if(error.statusCode!==404)throw error;
        return {id,registered:batteries.has(id),available:false,capabilitiesObj:{}};
      }
    }));
    const meterRecords=new Map(records.filter(Boolean).map(record=>[record.id,record]));
    const reportPower=meters.map(item=>item.values?.W);
    const livePower=meters.map(item=>meterRecords.get(item.id)?.capabilitiesObj.measure_power?.value);
    const reportMatches=reportPower.every(Number.isFinite)&&
      Math.abs(reportPower.reduce((sum,value)=>sum+value,0)-gridSnapshot)<=1;
    const sourceMatches=meters.every((item,index)=>{
      const power=meterRecords.get(item.id)?.reportedPower;
      return Number.isFinite(power)&&Math.abs(power-livePower[index])<=1;
    });
    this.cumulative=new Set([...this.cumulative,...cumulative.map(item=>item.id).filter(id=>typeof id==='string')]);
    this.meters=meterIds;
    this.gridSnapshot=gridSnapshot;
    // A meter can change between the Energy report and the individual device read.
    this.liveGrid=gridSnapshot!==null&&livePower.length>0&&livePower.every(Number.isFinite)&&
      (reportMatches&&sourceMatches||Math.abs(livePower.reduce((sum,value)=>sum+value,0)-gridSnapshot)<=1);
    return records.filter(Boolean);
  }

  updateWatches(records,started){
    for(const [id,watched] of this.watches){
      if(records.has(id))continue;
      for(const {instance} of watched.values())instance.destroy();
      this.watches.delete(id);
    }
    for(const [id,record] of records){
      const watched=this.watches.get(id)||new Map();
      for(const [key,watch] of watched){
        if(record.capabilitiesObj[key])continue;
        watch.instance.destroy();
        watched.delete(key);
      }
      this.watches.set(id,watched);
      for(const [key,capability] of Object.entries(record.capabilitiesObj)){
        let watch=watched.get(key);
        if(watch){
          if(watch.at>started)capability.value=watch.capability.value;
          watch.capability=capability;
          continue;
        }
        watch={capability,at:-Infinity};
        const tracked=watch;
        watched.set(key,tracked);
        tracked.instance=this.api.devices.observeLiveCapability(id,key,capability.value,value=>{
          if(watched.get(key)!==tracked)return;
          tracked.at=performance.now();
          if(Object.is(tracked.capability.value,value))return;
          tracked.capability.value=value;
          this.publish();
        });
      }
    }
    this.publish();
  }

  batteryCount(){
    return [...this.selection.records.values()].filter(device=>device.registered).length;
  }

  batteryReadings(){
    const batteries=[...this.selection.records.values()].filter(device=>device.registered);
    const power=batteries.map(device=>device.available===false?null:
      device.capabilitiesObj.measure_power?.value??device.reportedPower);
    const complete=power.length>0&&power.every(Number.isFinite);
    const sum=sign=>complete?power.reduce((total,watts)=>total+Math.max(0,sign*watts),0):null;
    return [reading('charge',sum(1),'W'),reading('discharge',sum(-1),'W'),reading('level',batteryLevel(batteries),'%')];
  }

  gridReading(){
    if(!this.liveGrid)return reading('net_power',this.gridSnapshot??null,'W');
    const values=[...this.meters].map(id=>{
      const device=this.selection.records.get(id);
      return device?.available===false?null:device?.capabilitiesObj.measure_power?.value;
    });
    return reading('net_power',values.every(Number.isFinite)?values.reduce((sum,value)=>sum+value,0):null,'W');
  }

  publish(){
    for(const listener of this.listeners)listener(this.gridReading(),this.batteryReadings());
  }

  subscribe(listener){
    this.listeners.add(listener);
    if(this.selection.subscription)listener(this.gridReading(),this.batteryReadings());
    void this.selection.start();
    return {destroy:()=>this.listeners.delete(listener)};
  }

  close(){
    this.selection.close();
    for(const watched of this.watches.values())for(const {instance} of watched.values())instance.destroy();
    this.watches.clear();
    this.listeners.clear();
  }
}

module.exports=StudioHomeyEnergy;
