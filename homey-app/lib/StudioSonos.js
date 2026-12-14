'use strict';

const local=require('./SonosFavorites');

const flowPermissionDenied='SONOS_FLOW_PERMISSION_DENIED';
const isSonos=device=>/^homey:app:com\.sonos:(?:cloud|sonos)$/.test(device?.driverId||'');
const card=(device,action)=>'homey:device:'+device.id+':cloud_'+action;
const favoriteCard=device=>card(device,'play_sonos_favorite');
const addressesSetting='studioSonosAddresses';
const household=device=>device?.data?.householdId||device?.settings?.householdId;
const automaticPeers=new WeakMap();

function addressRecord(settings,device){
  const addresses=settings?.get(addressesSetting)||{};
  const id=household(device);
  if(!id||!Object.hasOwn(addresses,id))return {};
  const value=addresses[id];
  return typeof value==='string'?{address:value}:value||{};
}
function localAddress(settings,device){
  const {address}=addressRecord(settings,device);
  return local.isPrivateIPv4(address)?address:undefined;
}

function rememberTopology(settings,device,members,address=localAddress(settings,device)){
  const id=household(device);
  if(!settings||!id||!members||address!==localAddress(settings,device))return;
  const peers=Object.fromEntries([...members].map(([uid,node])=>[uid,node.host]));
  if(address){
    const {peers:previous={},seedId}=addressRecord(settings,device);
    const source=seedId||Object.keys(peers).find(uid=>peers[uid]===address);
    if(source!==seedId||Object.entries(peers).some(([uid,host])=>previous[uid]!==host))
      settings.set(addressesSetting,{...settings.get(addressesSetting),[id]:{address,seedId:source||null,peers:{...previous,...peers}}});
    return;
  }
  if(!automaticPeers.has(settings))automaticPeers.set(settings,new Map());
  const bySystem=automaticPeers.get(settings);
  bySystem.set(id,{...bySystem.get(id),...peers});
}

async function addressSettings(api,settings,input){
  const devices=Object.values(await api.devices.getDevices({$cache:false}));
  const systems=new Map();
  for(const device of devices){
    const id=household(device);
    if(!isSonos(device)||typeof id!=='string'||!id||!local.sonosId(device))continue;
    if(!systems.has(id))systems.set(id,[]);
    systems.get(id).push(device);
  }
  if(!input)return {systems:[...systems].map(([id,players])=>({
    id, rooms:players.map(player=>player.name).sort(), address:localAddress(settings,players[0])||'',
  }))};
  const players=systems.get(input.id);
  if(!players||!['test','save'].includes(input.operation)||typeof input.address!=='string')
    throw new Error('Kies een Sonos-systeem.');
  const address=input.address.trim();
  let members;
  if(address||input.operation==='test'){
    if(!local.isPrivateIPv4(address))throw new Error('Vul een geldig lokaal IPv4-adres in.');
    members=await local.topologyAt(players,address).catch(()=>{
      throw new Error('Homey kon geen Sonos-speaker bereiken op dit adres.');
    });
    if(!members)throw new Error('Deze speaker hoort bij een ander Sonos-systeem.');
  }
  if(input.operation==='save'){
    const addresses=Object.fromEntries(Object.entries(settings.get(addressesSetting)||{})
      .filter(([id])=>id!==input.id));
    if(address){
      automaticPeers.get(settings)?.delete(input.id);
      const peers=Object.fromEntries([...members].map(([uid,node])=>[uid,node.host]));
      const seedId=Object.keys(peers).find(uid=>peers[uid]===address);
      await settings.set(addressesSetting,{...addresses,[input.id]:{address,seedId,peers}});
    }
    else await settings.set(addressesSetting,addresses);
  }
  return {address};
}

async function localTopology(settings,device,devices,request,failed){
  const address=localAddress(settings,device);
  const record=addressRecord(settings,device);
  const known=address?record.peers:automaticPeers.get(settings)?.get(household(device));
  const seed=address&&(known?.[record.seedId]||address);
  const usable=members=>members&&(!failed||
    (members.has(failed.sonosPlayer)&&members.get(failed.sonosPlayer).host!==failed.sonosHost));
  const read=async (host,expected)=>{
    if(!local.isPrivateIPv4(host)||host===failed?.sonosHost)return;
    const members=await local.topologyAt(device,host,request,expected).catch(()=>null);
    if(usable(members))return members;
  };
  let members=await read(seed,record.seedId||undefined);
  const peers=Object.entries(known||{}).filter(([,host])=>host!==seed);
  for(let offset=0;!members&&offset<peers.length;offset+=4){
    const replies=await Promise.all(peers.slice(offset,offset+4).map(([uid,host])=>read(host,uid)));
    members=replies.find(Boolean);
  }
  if(!members){
    const available=failed?devices?.filter(item=>item.settings?.ip!==failed.sonosHost):devices;
    const paired=await local.pairedTopology(device,available,request);
    if(usable(paired))members=paired;
  }
  rememberTopology(settings,device,members,address);
  return members||null;
}

async function retryAtNewAddress(settings,device,devices,request,members,operation){
  try{return await operation(members);}
  catch(error){
    if(!error.sonosPlayer)throw error;
    const updated=await localTopology(settings,device,devices,request,error);
    if(!updated)throw error;
    return operation(updated);
  }
}

async function options(api,id,name){
  const rows=await api.flow.getFlowCardAutocomplete({id,name});
  if(!Array.isArray(rows))throw new Error('Homey heeft geen geldige Sonos-keuzelijst teruggegeven.');
  return rows.filter(row=>typeof row?.id==='string'&&row.id&&typeof row.name==='string'&&row.name.trim());
}

async function run(api,id,args){
  let result;
  try {
    result=await api.flow.runFlowCardAction({id,args});
  }catch(error){
    if(!/^missing scopes(?:$|[:.])/i.test(String(error.message).trim()))throw error;
    throw Object.assign(new Error('Homey kan de Sonos-speaker niet lokaal bereiken.'),{code:flowPermissionDenied});
  }
  if(result===false)throw new Error('Homey heeft de Sonos-actie niet uitgevoerd.');
}

function artwork(image,origin){
  if(typeof image!=='string'||!image)return;
  try {
    const url=new URL(image,origin);
    if(url.protocol==='http:'&&url.host==='o.scdn.co')url.protocol='https:';
    if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;
  }catch{
    // Relative or malformed artwork is unavailable without a usable origin.
  }
}

async function favorites(api,device,{includeArtwork=false,includeCategories=false,devices,settings}={}){
  const rows=await options(api,favoriteCard(device),'favorite');
  const needsLocal=rows.length&&(includeCategories||includeArtwork&&rows.some(row=>!artwork(row.image)));
  let host,localRows=[];
  if(needsLocal){
    const id=local.sonosId(device);
    const members=household(device)&&await localTopology(settings,device,devices).catch(()=>null);
    if(members){
      localRows=await retryAtNewAddress(settings,device,devices,undefined,members,async current=>{
        host=current.get(id).host;
        if(includeCategories||rows.some(row=>!artwork(row.image,'http://'+host+':1400')))
          return local.atPlayer(id,host,()=>local.readFavorites(host,undefined,id));
        return [];
      }).catch(()=>[]);
    }else{
      host=await local.findPlayer(device,{devices}).then(result=>result.host,()=>undefined);
      if(host&&(includeCategories||rows.some(row=>!artwork(row.image,'http://'+host+':1400'))))
        localRows=await local.readFavorites(host).catch(()=>[]);
    }
  }
  const origin=host?'http://'+host+':1400':undefined;
  const byId=new Map(localRows.map(row=>[row.id,row]));
  let categorized=includeCategories&&!rows.length;
  const items=rows.map(({id,name,image})=>{
    const match=byId.get('FV:2/'+id.replace(/^FV:2\//,''));
    if(includeCategories&&match)categorized=true;
    const category=includeCategories&&match?.category;
    return {id,name,image:artwork(image,origin)||match?.image,...(category?{category}:{})};
  });
  return categorized?{items}:items;
}

async function play(api,settings,device,id){
  const rows=await options(api,favoriteCard(device),'favorite');
  // Older placed designs stored the UPnP ContentDirectory prefix.
  const favorite=rows.find(row=>row.id===id.replace(/^FV:2\//,''));
  if(!favorite)throw new Error('Deze Sonos-favoriet is niet meer beschikbaar. Plaats de Audiopagina opnieuw.');
  try{
    await run(api,favoriteCard(device),{favorite});
  }catch(error){
    if(error.code!==flowPermissionDenied)throw error;
    const devices=Object.values(await api.devices.getDevices({$cache:false}));
    const members=await localTopology(settings,device,devices)||await local.discoveredTopology(device,devices).catch(()=>null);
    if(!members)throw error;
    rememberTopology(settings,device,members);
    await retryAtNewAddress(settings,device,devices,undefined,members,current=>local.playPaired(device,'FV:2/'+favorite.id,current));
  }
}

async function changeGroup(api,device,anchor){
  if(!anchor)return run(api,card(device,'leave_current_group'),{});
  const id=card(device,'join_household_player');
  const player=(await options(api,id,'player')).find(row=>row.id===anchor.id);
  if(!player)throw new Error('De Sonos-app biedt deze kamer niet aan om te koppelen.');
  await run(api,id,{player});
}

module.exports={flowPermissionDenied,isSonos,favorites,play,changeGroup,addressSettings,localAddress,localTopology,rememberTopology,retryAtNewAddress};
