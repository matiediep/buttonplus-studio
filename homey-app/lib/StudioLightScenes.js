'use strict';

const {createHash}=require('node:crypto');
const Rooms=require('./StudioLightRooms');
const Pages=require('../settings/device-pages');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hue='homey:app:nl.philips.hue:';
const uncached={$cache:false,$updateCache:false};

/** Match older Hue endpoints by device only if Homey exposes a single endpoint. */
function bulbKey(device){
  const value=String(device.data?.id||'').toLowerCase();
  if(UUID.test(value))return value;
  if(!/^(?:[a-f0-9]{2}:){7}[a-f0-9]{2}-[a-f0-9]{2}$/.test(value))return;
  return 'z:'+createHash('sha256').update(value.slice(0,-3)).digest('hex').slice(0,32);
}

/** Resolve only complete Hue rooms confirmed by the paired HA registry. */
async function hueScenes(api,settings,devices,add,peers){
  const lights=new Map();
  for(const device of Object.values(devices)){
    if(device.driverId!==hue+'bulb')continue;
    const key=bulbKey(device);
    if(key)lights.set(key,lights.has(key)?null:device);
  }
  for(const [key,device] of lights)if(!device)lights.delete(key);
  if(!lights.size)return;
  const peerId=peers.livePeer(settings);
  const read=(id,name)=>api.flow.getFlowCardAutocomplete({id:hue+id,name,query:''});
  const [scenes,groups]=await Promise.all([read('setScene','scene'),read('groupOn','group')]);
  const ids=rows=>rows.map(row=>row.id).filter(id=>UUID.test(id));
  const links=await peers.request(settings,'POST',{peerId},{
    lights:[...lights.keys()],groups:ids(groups),scenes:ids(scenes),
  },'/studio/controller/hue-scene-links');
  for(const scene of scenes){
    const link=links?.[scene.id];
    if(!scene.bridge_id||!link?.lights?.length||!groups.some(g=>g.id===link.group&&g.bridge_id===scene.bridge_id))continue;
    const members=link.lights.map(id=>lights.get(id));
    if(members.some(device=>device?.data.bridge_id!==scene.bridge_id))continue;
    add('homey-hue',scene,members.map(device=>device.id));
  }
}

/** Build only zone-local choices. Keep raw Flow arguments inside the controller. */
async function catalogue(api,settings,devices,peers=require('./StudioPanelPeers'),only){
  const rooms=Rooms.groups(devices);
  const result=new Map();
  const add=(type,row,ids,zone)=>{
    if(!UUID.test(row.id)||typeof row.name!=='string'||!row.name.trim()||!ids.length)return;
    const entry={id:type+':'+row.id,name:row.name.trim(),row};
    for(const [room,members] of rooms){
      if(zone!==undefined&&room!==Pages.lightRoomId(zone))continue;
      if(!ids.every(id=>members.some(member=>member.device.id===id)))continue;
      const targets=[room+'|onoff'];
      const single=members.filter(m=>m.device.id===ids[0]);
      if(ids.length===1&&single.length===1)targets.push(ids[0]+'|'+single[0].id);
      for(const source of targets){
        if(!result.has(source))result.set(source,[]);
        result.get(source).push(entry);
      }
    }
  };
  // Either optional provider may be missing on this Homey.
  await Promise.allSettled([
    (async()=>{
      if(only&&only!=='mood')return;
      for(const mood of Object.values(await api.moods.getMoods())){
        if(typeof mood.zone==='string'&&mood.zone)add('mood',mood,Object.keys(mood.devices||{}),mood.zone);
      }
    })(),
    only==='mood'?undefined:hueScenes(api,settings,devices,add,peers),
  ]);
  for(const rows of result.values())rows.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  return result;
}

/** Never expose Flow metadata to the editor or firmware. */
function labels(index,source){
  const rows=index?.get(source);
  return rows&&rows.length<=128?rows.map(({id,name})=>({id,name})):undefined;
}

/** Refresh only local lamp pages on the copy used for compilation. */
async function populate(studio,state,panel){
  const devices=panel.pages.filter(p=>p.enabled&&Pages.resolve(state,p.templateId)?.kind==='lamp')
    .flatMap(p=>p.devices||[]).filter(d=>d.status&&require('../settings/display-model').templateSourceController(d.status)==='Homey');
  if(!devices.length)return;
  const api=studio.app.api;
  const index=await catalogue(api,studio.homey.settings,await api.devices.getDevices(uncached));
  for(const device of devices){
    delete device.scenes;
    const items=labels(index,device.status);
    if(items?.length)device.scenes=items;
  }
}

/** Resolve the placed identity again before dispatching via Homey only. */
async function activate(studio,action,placed){
  const [,device,capability,id,...extra]=action.split('|');
  const api=studio.app.api;
  const source=device+'|'+capability;
  const index=await catalogue(api,studio.homey.settings,await api.devices.getDevices(uncached),undefined,id?.split(':')[0]);
  const match=index.get(source)?.find(entry=>entry.id===id);
  if(extra.length||!match||placed&&!placed.some(item=>item.id===id&&item.name===match.name))
    throw new Error('Deze scène is niet meer beschikbaar.');
  return dispatch(api,match);
}

/** Call exactly one native Homey action. */
async function dispatch(api,match){
  if(match.id.startsWith('mood:'))await api.moods.setMood({id:match.row.id});
  else await api.flow.runFlowCardAction({id:hue+'setScene',args:{scene:match.row}});
  return {ok:true};
}
/** Build bounded packets with the same version on every fragment. */
function packets(message,rows,version){
  const names=Buffer.concat(rows.map(({name})=>{
    const text=Buffer.from(name.replace(/\p{Cc}/gu,' ').trim());
    if(!text.length||text.length>96)throw new Error('Ongeldige scènenaam.');
    return Buffer.concat([Buffer.of(text.length),text,Buffer.of(0)]);
  }));
  const result=[];
  for(let offset=0;offset<Math.max(1,names.length);offset+=4000){
    const header=Buffer.alloc(21);
    header.write(message.sceneToken+version,0,'hex');
    header[12]=255;
    header[13]=message.page;
    header.writeUInt16LE(message.context-Pages.WIDE_DEVICE_CONTEXT,14);
    header.writeUInt16LE(names.length,16);
    header.writeUInt16LE(offset,18);
    header[20]=rows.length;
    result.push(Buffer.concat([header,names.subarray(offset,offset+4000)]));
  }
  return result;
}

/** Re-read one catalogue per overlapping request and reject changed lists atomically. */
const pending=new WeakMap();
async function current(studio,status){
  const {api}=studio.app;
  if(!pending.has(studio)){
    const read=api.devices.getDevices(uncached).then(items=>catalogue(api,studio.homey.settings,items))
      .finally(()=>pending.delete(studio));
    pending.set(studio,read);
  }
  const rows=(await pending.get(studio)).get(status)||[];
  if(rows.length>128)throw new Error('Deze kamer heeft meer dan 128 scènes.');
  return rows;
}

/** Resolve foreign choices only through the authorized source controller. */
async function handle(studio,panel,message,status,request){
  const {api,runtime}=studio.app;
  const rows=request?await request('scene-list|'+status):await current(studio,status);
  if(!Array.isArray(rows)||rows.length>128||request&&rows.some(r=>!/^ha:[a-f0-9]{32}$/.test(r.id)))
    throw new Error('Ongeldige scènelijst.');
  const version=createHash('sha256')
    .update(JSON.stringify([status,rows.map(({id,name})=>[id,name])])).digest('hex').slice(0,16);
  if(message.code!==228&&message.sceneVersion===version){
    const match=rows[message.code-64];
    if(match&&request)await request('scene|'+status+'|'+match.id);
    else if(match)await dispatch(api,match);
    return;
  }
  await runtime.native.serial(panel,async()=>{
    for(const bytes of packets(message,rows,version))await runtime.native.transport.publishValueBatch(panel,bytes);
  });
}
/** Return the same opaque choices as the local picker. */
async function peerChoices(studio,status){
  return (await current(studio,status)).map(({id,name})=>({id,name}));
}
module.exports={catalogue,labels,populate,activate,handle,peerChoices};
