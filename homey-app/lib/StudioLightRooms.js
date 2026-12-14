'use strict';

const {deviceClass,lightRoomId}=require('../settings/device-pages');
const {lampColor}=require('../settings/button-faces');
const StudioHomeySelection=require('./StudioHomeySelection');

const numericKeys=['dim','light_hue','light_temperature','light_saturation'];
const labels={onoff:'Aan / uit',dim:'Dimmen',light_hue:'Kleur',light_temperature:'Wittint',
  light_saturation:'Verzadiging',lamp_color:'Actuele lampkleur'};

function projectLight(device,id) {
  const zone=typeof device.zone==='string'?device.zone:device.zone?.id;
  if(!zone||deviceClass(device)!=='light')return;
  const capabilitiesObj={};
  for(const [key,{type,value,getable,setable}] of Object.entries(device.capabilitiesObj||{})){
    if(/^(?:onoff|dim|light_hue|light_temperature|light_saturation|light_mode)(?:\.|$)/.test(key))
      capabilitiesObj[key]={type,value,getable,setable};
  }
  return {id,zone,class:'light',capabilitiesObj};
}

function groups(devices) {
  const rooms=new Map();
  for (const device of Object.values(devices)) {
    const zone=typeof device.zone==='string'?device.zone:device.zone?.id;
    if (!zone || deviceClass(device)!=='light') continue;
    const capabilities=device.capabilitiesObj||{};
    for (const [id,power] of Object.entries(capabilities)) {
      if (!/^onoff(?:\.|$)/.test(id) || power.type!=='boolean' || !power.getable) continue;
      const suffix=id.slice(5);
      const member={device,id,suffix,capabilities};
      const room=lightRoomId(zone);
      if (!rooms.has(room)) rooms.set(room,[]);
      rooms.get(room).push(member);
    }
  }
  for (const members of rooms.values())
    members.sort((a,b)=>(a.device.id+'|'+a.id).localeCompare(b.device.id+'|'+b.id));
  return rooms;
}

function compatible(members,key) {
  return members.flatMap(member=>{
    const id=key+member.suffix, capability=member.capabilities[id];
    return capability?.getable && capability.setable ? [{...member,id,capability}] : [];
  });
}

function capabilities(members) {
  const statuses=members.map(member=>member.capabilities[member.id].value);
  const on=statuses.includes(true)?true:statuses.includes(false)?false:null;
  const result=[{id:'onoff',type:'boolean',getable:true,setable:compatible(members,'onoff').length>0,value:on}];
  const lit=members.filter(member=>member.capabilities[member.id].value===true);
  for (const id of numericKeys) {
    const targets=compatible(members,id);
    if (!targets.length) continue;
    const current=compatible(lit,id).find(item=>Number.isFinite(item.capability.value))||
      targets.find(item=>Number.isFinite(item.capability.value));
    result.push({id,type:'number',getable:true,setable:true,min:0,max:1,value:current?.capability.value??null});
  }
  const leader=lit.find(member=>Number.isFinite(member.capabilities['light_hue'+member.suffix]?.value) ||
    Number.isFinite(member.capabilities['light_temperature'+member.suffix]?.value))||lit[0];
  const related=Object.fromEntries(['hue','temperature','saturation','mode'].map(id=>
    [id,leader?.capabilities['light_'+id+leader.suffix]?.value]));
  result.push({id:'lamp_color',type:'string',getable:true,setable:false,value:on===null?null:lampColor(on,related)});
  return result.map(cap=>({...cap,title:labels[cap.id]}));
}

function catalogue(rooms,zones) {
  return zones.flatMap(zone=>{
    const id=lightRoomId(zone.id), members=rooms.get(id);
    if (!members) return [];
    const caps=capabilities(members);
    return caps[0].setable?[{id,name:zone.name,zone:zone.parent,capabilities:caps}]:[];
  });
}

const reads=new WeakMap();
function read(api) {
  const shared=selections.get(api);
  if(shared)return Promise.resolve(shared.selection.start()).then(()=>groups([...shared.selection.records.values()]));
  if (!reads.has(api))
    reads.set(api,Promise.resolve().then(()=>api.devices.projectDevices(projectLight)).then(groups).finally(()=>reads.delete(api)));
  return reads.get(api);
}
const selections=new WeakMap();
function lightSelection(api,onError) {
  let shared=selections.get(api);
  if(!shared){
    const listeners=new Set();
    const selection=new StudioHomeySelection({
      api,project:projectLight,fields:['zone','class','virtualClass','capabilities','capabilitiesObj'],
      projectEvent:(device,id)=>{
        if(Object.hasOwn(device,'class')&&Object.hasOwn(device,'zone')&&device.capabilitiesObj)
          return projectLight(device,id)??null;
      },
      onChange:(records,started)=>{
        const rooms=groups([...records.values()]);
        for(const listener of listeners)listener(rooms,started);
      },onError,
    });
    shared={selection,listeners};
    selections.set(api,shared);
  }
  return shared;
}

async function readRoom(api,id) {
  const shared=selections.get(api);
  if(!shared)return (await read(api)).get(id)||[];
  await shared.selection.start();
  const members=groups([...shared.selection.records.values()]).get(id)||[];
  const devices=await Promise.all([...new Set(members.map(({device})=>device.id))].map(async id=>{
    try{
      const device=await api.devices.getDevice({id});
      return device?projectLight(device,id):undefined;
    }
    catch(error){if(error.statusCode!==404)throw error;}
  }));
  return groups(devices.filter(Boolean)).get(id)||[];
}

function notify(api,ids) {
  const selection=selections.get(api)?.selection;
  if(selection)for(const id of ids)void selection.queue(id);
}

function bind(api,roomIds,update,onError) {
  let rooms=new Map();
  const subscriptions=new Map();
  const shared=lightSelection(api,onError);
  const {selection,listeners}=shared;
  let closed=false,initial=true;
  const publish=id=>{if(!closed)update(rooms,true,id);};
  function apply(all,started) {
    if(closed)return;
    const next=new Map();
    const active=new Map();
    for(const id of roomIds){
      const members=[];
      for(const {device,id:power,suffix,capabilities:raw} of all.get(id)||[]){
        const capabilities={};
        members.push({id:power,suffix,capabilities});
        for(const name of [power,...[...numericKeys,'light_mode'].map(key=>key+suffix)]){
          if(!raw[name])continue;
          const key=device.id+'|'+name;
          let subscription=subscriptions.get(key);
          const cap={...raw[name]};
          capabilities[name]=cap;
          if(!subscription){
            subscription={cap,source:raw[name],roomId:id,updatedAt:-Infinity};
            const subject=subscription;
            const onValue=value=>{
              if(closed||subscriptions.get(key)!==subject)return;
              const changed=!Object.is(subject.cap.value,value);
              subject.cap.value=value;
            subject.source.value=value;
              subject.updatedAt=performance.now();
              if(changed)publish(subject.roomId);
            };
            try {
              subscription.instance=api.devices.observeRoomCapability(device.id,name,cap.value,onValue);
            } catch(error) {
              onError(error);
              continue;
            }
          } else {
            if(subscription.source===raw[name]||subscription.updatedAt>started){
            cap.value=subscription.cap.value;
            raw[name].value=cap.value;
          }
            subscription.source=raw[name];
            subscription.cap=cap;
            subscription.roomId=id;
          }
          active.set(key,subscription);
        }
      }
      next.set(id,members);
    }
    for(const [key,subscription] of subscriptions)
      if(!active.has(key))subscription.instance?.destroy();
    subscriptions.clear();
    for(const [key,subscription] of active)subscriptions.set(key,subscription);
    rooms=next;
    update(rooms,!initial);
    initial=false;
  }
  listeners.add(apply);
  const ready=Promise.resolve(selection.start()).then(()=>{
    if(initial)apply(groups([...selection.records.values()]),-Infinity);
  });
  return {ready,destroy(){
    closed=true;
    listeners.delete(apply);
    if(!listeners.size){
      selection.close();
      selections.delete(api);
    }
    for(const {instance} of subscriptions.values())instance?.destroy();
    subscriptions.clear();
    rooms.clear();
  }};
}
module.exports={groups,compatible,capabilities,catalogue,read,readRoom,notify,bind,numericKeys};
