'use strict';

const {createSocket}=require('node:dgram');
const {isIP}=require('node:net');
const fetch=require('./StudioFetch');
const parseXml=xml=>require('@rgrove/parse-xml').parseXml(xml);

const zonePlayer='urn:schemas-upnp-org:device:ZonePlayer:1';
const upnp='urn:schemas-upnp-org:service:';
const qualified={
  ContentDirectory:[upnp+'ContentDirectory:1','/MediaServer/ContentDirectory/Control'],
  AVTransport:[upnp+'AVTransport:1','/MediaRenderer/AVTransport/Control'],
  GroupRenderingControl:[upnp+'GroupRenderingControl:1','/MediaRenderer/GroupRenderingControl/Control'],
};
const playerId=/^RINCON_[0-9A-F]{12,24}$/;
const localDriver='homey:app:nl.xiut.sonoslocal:sonos_speaker';
const sonosId=device=>{
  const id=device?.data?.playerId;
  return typeof id==='string'&&playerId.test(id.toUpperCase())?id.toUpperCase():null;
};
const pairedHosts=devices=>[...new Set((devices||[]).filter(device=>device.driverId===localDriver)
  .map(device=>device.settings?.ip).filter(address=>typeof address==='string'&&isPrivateIPv4(address)))];
const isPrivateIPv4=ip=>isIP(ip)===4&&/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip);
const nodes=(node,name)=>(node?.children||[]).filter(child=>child.type==='element'&&(!name||child.name.split(':').at(-1)===name));
const content=node=>node?.children.filter(child=>child.type==='text').map(child=>child.text).join('')||'';
const field=(node,name)=>content(nodes(node,name)[0]);
const xmlRoot=xml=>nodes(parseXml(xml))[0];
const xmlText=value=>String(value).replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]));

let cache,discovery;
// One shared scan continues collecting rooms after the requested player has answered.
function discover(target){
  if(cache&&cache.until>Date.now())return Promise.resolve(cache.hosts);
  if(!discovery){
    const hosts=new Map(),listeners=new Map();
    const done=scan(hosts,listeners).finally(()=>{discovery=null;});
    discovery={hosts,listeners,done};
  }
  const {hosts,listeners,done}=discovery;
  if(!target)return done;
  if(hosts.has(target))return Promise.resolve(hosts);
  const ready=new Promise(resolve=>{
    if(!listeners.has(target))listeners.set(target,new Set());
    listeners.get(target).add(resolve);
  });
  return Promise.race([done,ready]);
}

// Retain the full discovery window for other players and for a missing target.
function scan(hosts,listeners){
  return new Promise((resolve,reject)=>{
    const socket=createSocket('udp4');
    const finish=error=>{
      clearTimeout(timer);
      if(socket.listenerCount('error'))socket.removeListener('error',finish);
      try{socket.close();}catch{/* The socket can already be closed. */}
      if(error)reject(error);
      else{
        cache={until:Date.now()+(hosts.size?30000:5000),hosts};
        resolve(hosts);
      }
    };
    const timer=setTimeout(()=>finish(),2200);
    socket.once('error',finish);
    socket.on('message',(message,peer)=>{
      const headers=message.toString('ascii');
      const location=/^location:\s*http:\/\/([\d.]+):1400\/xml\/device_description\.xml\s*$/im.exec(headers);
      const id=/^usn:\s*uuid:(RINCON_[0-9a-f]+)(?:::|\s*$)/im.exec(headers)?.[1]?.toUpperCase();
      if(location?.[1]===peer.address&&isPrivateIPv4(peer.address)&&playerId.test(id||'')){
        hosts.set(id,peer.address);
        for(const ready of listeners.get(id)||[])ready(hosts);
        listeners.delete(id);
      }
    });
    socket.bind(0,()=>{
      socket.setMulticastTTL(1);
      socket.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: ${zonePlayer}\r\n\r\n`,1900,'239.255.255.250');
    });
  });
}

async function soap(host,service,operation,parameters,request=fetch){
  const [type,path]=qualified[service];
  const args=Object.entries(parameters).map(([name,value])=>`<${name}>${xmlText(value)}</${name}>`).join('');
  const body=`<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${operation} xmlns:u="${type}">${args}</u:${operation}></s:Body></s:Envelope>`;
  const response=await request('http://'+host+':1400'+path,{method:'POST',body,timeout:3000,size:1048576,redirect:'error',
    headers:{'Content-Type':'text/xml; charset="utf-8"',SOAPAction:`"${type}#${operation}"`}});
  if(!response.ok)throw new Error('Sonos heeft '+operation+' niet bevestigd.');
  const envelope=xmlRoot(await response.text());
  const result=nodes(nodes(envelope,'Body')[0],operation+'Response')[0];
  if(!result)throw new Error('Ongeldig Sonos-antwoord op '+operation+'.');
  return result;
}

/** Adjusts the verified Sonos group's relative volume without changing its membership. */
async function adjustGroupVolume(id,node,step,request=fetch) {
  await verifyPlayer(node?.host,id,request);
  await soap(node.host,'GroupRenderingControl','SetRelativeGroupVolume',{InstanceID:0,Adjustment:step},request);
}

/** Reads and optionally changes the coordinator's mute flag without touching volume levels. */
async function groupMute(id,node,next,request=fetch) {
  await verifyPlayer(node?.host,id,request);
  /** Only a valid Sonos boolean may drive a toggle. */
  const read=async()=>{
    const result=await soap(node.host,'GroupRenderingControl','GetGroupMute',{InstanceID:0},request);
    const value=field(result,'CurrentMute').trim();
    if(!/^(0|1|true|false)$/i.test(value))throw new Error('Ongeldige dempstatus van Sonos.');
    return /^(1|true)$/i.test(value);
  };
  const current=await read();
  if(!next)return current;
  const target=next(current);
  if(typeof target!=='boolean')throw new Error('Ongeldige dempstand.');
  if(target===current)return current;
  await soap(node.host,'GroupRenderingControl','SetGroupMute',{InstanceID:0,DesiredMute:Number(target)},request);
  const confirmed=await read();
  if(confirmed!==target)throw new Error('Sonos heeft de groepsstand niet bevestigd.');
  return confirmed;
}

async function entries(host,request){
  const favorites=[];
  for(let offset=0;offset<128;){
    const result=await soap(host,'ContentDirectory','Browse',{ObjectID:'FV:2',BrowseFlag:'BrowseDirectChildren',
      Filter:'*',StartingIndex:offset,RequestedCount:Math.min(32,128-offset),SortCriteria:''},request);
    const count=Number(field(result,'NumberReturned'));
    if(!count)break;
    const didl=xmlRoot(field(result,'Result'));
    for(const item of nodes(didl,'item')){
      const id=item.attributes.id;
      const name=field(item,'title');
      const art=field(item,'albumArtURI');
      const uri=field(item,'res');
      const metadata=field(item,'resMD');
      if(!id||!name)continue;
      let image;
      if(art)try{
        const url=new URL(art,'http://'+host+':1400');
        // Older Sonos favorites still carry Spotify's plain-HTTP image address.
        if(url.protocol==='http:'&&url.hostname==='o.scdn.co'&&!url.port)url.protocol='https:';
        image=url.href;
      }catch{/* This favorite can be listed without artwork. */}
      favorites.push({id,name,image,uri,metadata});
    }
    offset+=count;
    if(offset>=Number(field(result,'TotalMatches')))break;
  }
  return favorites;
}

async function readTopology(host,request){
  const type='urn:schemas-upnp-org:service:ZoneGroupTopology:1';
  const action='GetZoneGroupState';
  const response=await request(`http://${host}:1400/ZoneGroupTopology/Control`,{
    method:'POST',timeout:2800,size:262144,redirect:'error',
    headers:{'Content-Type':'text/xml; charset="utf-8"',SOAPACTION:`"${type}#${action}"`},
    body:`<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${action} xmlns:u="${type}"/></s:Body></s:Envelope>`,
  });
  if(!response.ok)throw new Error('Sonos kon de groepsindeling niet bevestigen.');
  return topology(await response.text());
}
function find(node,name){
  if(node.type==='element'&&node.name.split(':').at(-1)===name)return node;
  for(const child of node.children||[]){
    const match=find(child,name);
    if(match)return match;
  }
}
function topology(xml){
  const body=find(parseXml(xml),'ZoneGroupState');
  const groups=body&&find(parseXml(body.children.map(child=>child.text||'').join('')),'ZoneGroups');
  if(!groups)return new Map();
  const players=new Map();
  for(const group of nodes(groups,'ZoneGroup')){
    const coordinator=group.attributes.Coordinator?.toUpperCase();
    if(!playerId.test(coordinator||''))continue;
    for(const member of nodes(group,'ZoneGroupMember')){
      const id=member.attributes.UUID?.toUpperCase();
      const match=/^http:\/\/([0-9.]+):1400\/xml\/device_description\.xml(?:\?.*)?$/.exec(member.attributes.Location||'');
      if(playerId.test(id||'')&&match&&isPrivateIPv4(match[1])&&member.attributes.Invisible!=='1')
        players.set(id,{host:match[1],coordinator,software:member.attributes.SWGen});
    }
  }
  return players;
}

async function verifyPlayer(host,expected,request=fetch){
  if(!host||!isPrivateIPv4(host))throw new Error('De Sonos-speler is lokaal niet bereikbaar.');
  const response=await request('http://'+host+':1400/xml/device_description.xml',{
    timeout:2000,size:131072,redirect:'error',
  });
  const reply=response.ok&&await response.text();
  const actual=reply&&/^uuid:(RINCON_[0-9A-F]{12,24})$/i.exec(content(find(parseXml(reply),'UDN')))?.[1]?.toUpperCase();
  if(!actual||expected&&actual!==expected)throw new Error('Het IP-adres hoort niet bij de gekozen Sonos-speler.');
  return actual;
}

async function pairedTopology(device,devices,request=fetch){
  const id=sonosId(device);
  if(!id)return null;
  const candidates=pairedHosts(devices);
  for(let offset=0;offset<candidates.length;offset+=4){
    const results=await Promise.allSettled(candidates.slice(offset,offset+4).map(host=>topologyAt(device,host,request)));
    const found=results.find(result=>result.status==='fulfilled'&&result.value);
    if(found)return found.value;
  }
  return null;
}

async function topologyAt(device,host,request=fetch,expected){
  const source=await verifyPlayer(host,expected,request);
  const members=await readTopology(host,request);
  const devices=Array.isArray(device)?device:[device];
  return members.get(source)?.host===host&&devices.some(item=>members.has(sonosId(item)))?members:null;
}

async function discoveredTopology(device,devices,request=fetch,find=discover){
  const id=sonosId(device);
  if(!id)return null;
  const hosts=await find(id);
  const ids=new Set([id,...devices.filter(peer=>peer.driverId===device.driverId&&
    (peer.data?.householdId||peer.settings?.householdId)===(device.data?.householdId||device.settings?.householdId))
    .map(sonosId)]);
  for(const uid of ids){
    const host=hosts.get(uid);
    if(!host)continue;
    const members=await topologyAt(device,host,request,uid).catch(()=>null);
    if(members)return members;
  }
  return null;
}

async function findPlayer(device,{devices,address,request=fetch,find=discover}={}){
  const id=sonosId(device);
  if(!id)throw new Error('Het Sonos-speler-ID is niet beschikbaar in Homey.');
  const configured=address&&await topologyAt(device,address,request).catch(()=>null);
  const paired=configured||await pairedTopology(device,devices,request);
  if(paired){
    const {host}=paired.get(id);
    return {id,host};
  }
  const host=(await find(id)).get(id);
  if(!host)throw new Error('De gekoppelde Sonos-speler is lokaal niet bereikbaar.');
  return {id,host};
}

function addressFailure(error,id,host){
  return Object.assign(new Error(error.message,{cause:error}),{sonosPlayer:id,sonosHost:host});
}

async function atPlayer(id,host,operation){
  try{return await operation();}
  catch(error){throw addressFailure(error,id,host);}
}

const connectionUnavailable=new Set(['ECONNREFUSED','EHOSTUNREACH','ENETUNREACH']);

async function transport(node,id,request){
  const host=node?.host;
  await atPlayer(id,host,()=>verifyPlayer(host,id,request));
  let wrote=false;
  return async(operation,params)=>{
    try{
      const response=await soap(host,'AVTransport',operation,{InstanceID:0,...params},request);
      wrote=true;
      return response;
    }catch(error){
      // A refused connection sent no command. Once a write succeeds, never replay the sequence.
      if(!wrote&&connectionUnavailable.has(error.code))throw addressFailure(error,id,host);
      throw error;
    }
  };
}

async function playPaired(device,favoriteId,members,request){
  const id=sonosId(device);
  const player=members.get(id);
  if(!player)throw new Error('De gekoppelde Sonos-speler is lokaal niet bereikbaar.');
  const entriesAtPlayer=await atPlayer(id,player.host,async()=>{
    await verifyPlayer(player.host,id,request);
    return entries(player.host,request);
  });
  const favorite=entriesAtPlayer.find(item=>item.id===favoriteId&&item.uri&&item.metadata);
  if(!favorite)throw new Error('Deze Sonos-favoriet is lokaal niet beschikbaar.');
  const coordinator=player.coordinator;
  const send=await transport(members.get(coordinator),coordinator,request);
  const reference=nodes(xmlRoot(favorite.metadata))[0];
  const direct=/^(?:x-rincon-mp3radio|x-sonosapi-(?:stream|radio|hls)|x-sonos-http|aac|hls-radio|x-rincon-stream):/i.test(favorite.uri)||
    /audioBroadcast|audioBook/i.test(field(reference,'class'));
  if(direct){
    await send('SetAVTransportURI',{CurrentURI:favorite.uri,CurrentURIMetaData:favorite.metadata});
  }else{
    const queued=await send('AddURIToQueue',{EnqueuedURI:favorite.uri,EnqueuedURIMetaData:favorite.metadata,
      DesiredFirstTrackNumberEnqueued:0,EnqueueAsNext:0});
    const index=field(queued,'FirstTrackNumberEnqueued');
    if(!/^[1-9]\d*$/.test(index))throw new Error('Sonos gaf geen positie in de afspeelwachtrij terug.');
    await send('SetAVTransportURI',{CurrentURI:'x-rincon-queue:'+coordinator+'#0',CurrentURIMetaData:''});
    await send('Seek',{Unit:'TRACK_NR',Target:index});
  }
  await send('Play',{Speed:1});
}

async function changePaired(device,peer,join,members,request){
  const id=sonosId(device),peerId=sonosId(peer);
  const first=members.get(id),second=members.get(peerId);
  if(!first||!second)throw addressFailure(new Error('Deze Sonos-kamer is lokaal niet bereikbaar.'),first?peerId:id);
  if(first.software&&second.software&&first.software!==second.software)
    throw new Error('Deze Sonos-kamers zijn lokaal niet samen beschikbaar.');
  if((first.coordinator===second.coordinator)===join)return;
  if(join&&second.coordinator===peerId&&[...members.values()].filter(node=>node.coordinator===peerId).length>1)
    throw new Error('Deze kamer is de hoofdspeler van een andere groep.');
  if(join){
    const host=members.get(first.coordinator)?.host;
    await atPlayer(first.coordinator,host,()=>verifyPlayer(host,first.coordinator,request));
    const send=await transport(second,peerId,request);
    await send('SetAVTransportURI',{CurrentURI:'x-rincon:'+first.coordinator,CurrentURIMetaData:''});
  }else{
    const removeSelf=second.coordinator===peerId;
    const send=await transport(removeSelf?first:second,removeSelf?id:peerId,request);
    await send('BecomeCoordinatorOfStandaloneGroup',{});
  }
}

const favoriteCategories=new Map([
  ['object.item.audioItem.audioBroadcast','stations'],
  ['object.container.playlistContainer','playlists'],
  ['object.container.album.musicAlbum','albums'],
]);

function favoriteCategory(metadata,uri){
  if(metadata)try {
    const category=favoriteCategories.get(field(nodes(xmlRoot(metadata))[0],'class'));
    if(category)return category;
  }catch{/* An invalid reference has no reliable class. */}
  if(/^(?:x-rincon-mp3radio|x-sonosapi-(?:stream|radio)|hls-radio):/i.test(uri))return 'stations';
}

async function readFavorites(host,request,expected){
  if(expected)await verifyPlayer(host,expected,request);
  return (await entries(host,request)).map(({id,name,image,metadata,uri})=>{
    const category=favoriteCategory(metadata,uri);
    return {id,name,image,...(category?{category}:{})};
  });
}

module.exports={groupMute,readFavorites,adjustGroupVolume,findPlayer,pairedHosts,pairedTopology,readTopology,topology,sonosId,playPaired,changePaired,topologyAt,isPrivateIPv4,atPlayer,discoveredTopology};
