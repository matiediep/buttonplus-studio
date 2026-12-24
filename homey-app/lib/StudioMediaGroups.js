'use strict';

const {createSocket}=require('node:dgram');
const {isIPv4}=require('node:net');
const fetch=require('./StudioFetch');
const BluOS=require('./BluOSVolume');
const Sonos=require('./StudioSonos');

const SONOS='homey:app:com.sonos:cloud';
const {groupMute,readTopology,topology,sonosId,changePaired}=require('./SonosFavorites');
function system(device){
  if(BluOS.isPlayer(device)){
    try{BluOS.playerOrigin(device);return 'bluos';}catch{return null;}
  }
  const household=device?.data?.householdId||device?.settings?.householdId;
  return device?.driverId===SONOS&&household?'sonos:'+household:null;
}
function discoverSonos(){
  const socket=createSocket('udp4'),hosts=new Set();
  return new Promise(resolve=>{
    const timer=setTimeout(done,1500);
    let closed=false;
    function done(){if(closed)return;closed=true;clearTimeout(timer);socket.close();resolve([...hosts]);}
    socket.once('error',done);
    socket.on('message',(raw,remote)=>{
      if(isIPv4(remote.address)&&/^HTTP\/1\.1 200/i.test(raw.toString())&&
          /urn:schemas-upnp-org:device:ZonePlayer:1/i.test(raw.toString()))hosts.add(remote.address);
    });
    socket.send('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: urn:schemas-upnp-org:device:ZonePlayer:1\r\n\r\n',1900,'239.255.255.250');
  });
}
const groupLabel=device=>device?.capabilitiesObj?.sonos_group?.value;

function cloudGroup(device,household){
  const label=groupLabel(device);
  if(typeof label!=='string'||!label)return null;
  const members=household.filter(peer=>groupLabel(peer)===label);
  const candidates=members.flatMap(peer=>{
    if(label===peer.name)return [{coordinator:peer.id,size:1}];
    const prefix=peer.name+' + ';
    const suffix=label.startsWith(prefix)?label.slice(prefix.length):'';
    return /^[1-9]\d*$/.test(suffix)?[{coordinator:peer.id,size:Number(suffix)+1}]:[];
  });
  if(candidates.length!==1||candidates[0].size!==members.length)return null;
  const coordinator=members.find(peer=>peer.id===candidates[0].coordinator);
  if(household.filter(peer=>peer.name===coordinator.name).length!==1)return null;
  return {coordinator:coordinator.id,members:new Set(members.map(peer=>peer.id))};
}

const GROUP_MUTE='sonos_group_mute';
/** Supplies the same boolean to action pickers and value objects. */
function muteCapability(device,value=null){
  if(system(device)?.startsWith('sonos:')&&sonosId(device))
    return {id:GROUP_MUTE,title:'Groep dempen',type:'boolean',getable:true,setable:true,value};
}

class StudioMediaGroups {
  constructor(api,{request=fetch,discover=discoverSonos,settings}={}){
    this.api=api;
    this.settings=settings;
    this.request=request;
    this.discover=discover;
    this.sonosHosts=new Map();
    this.sonosSnapshots=new WeakMap();
    this.writes=new Map();
    this.muteObservers=new Map();
  }
  async devices(){
    return Object.values(await this.api.devices.getDevices({$cache:false}));
  }
  /** Refreshes the compact index of media player IDs and their systems on demand. */
  #previewIndex(){
    if(this.previewIndex?.expires>Date.now())return Promise.resolve(this.previewIndex.players);
    this.previewIndexRead??=this.api.devices.projectDevices((device,id)=>{
      const driverId=device.driverUri&&!device.driverId?.startsWith('homey:')?
        `${device.driverUri}:${device.driverId}`:device.driverId;
      const provider=system(driverId===device.driverId?device:{...device,driverId});
      return provider?{id,provider}:undefined;
    }).then(entries=>{
      const players=Object.values(entries);
      this.previewIndex={players,expires:Date.now()+60000};
      return players;
    }).finally(()=>{this.previewIndexRead=null;});
    return this.previewIndexRead;
  }
  /** Reads current player and peer data only for the systems in the preview. */
  async previewDevices(ids){
    const index=await this.#previewIndex();
    const wanted=new Set(ids);
    const systems=new Set(index.filter(player=>wanted.has(player.id)).map(player=>player.provider));
    return this.readPlayers(index.filter(player=>systems.has(player.provider)).map(player=>player.id));
  }
  catalogue(devices){
    const systems=new Map();
    for(const device of devices){
      const provider=system(device);
      if(!provider)continue;
      if(!systems.has(provider))systems.set(provider,[]);
      systems.get(provider).push(device);
    }
    return Object.fromEntries([...systems.values()].flatMap(items=>items.map(player=>[player.id,
      items.filter(peer=>peer.id!==player.id).map(peer=>({id:peer.id,name:peer.name}))])));
  }
  /** Share topology only among rows of the same refresh, never with a command or a later refresh. */
  #snapshotTopology(player,devices){
    let snapshots=this.sonosSnapshots.get(devices);
    if(!snapshots)this.sonosSnapshots.set(devices,snapshots=new Map());
    const provider=system(player);
    if(!snapshots.has(provider)){
      const read=this.readSonos(player,devices).finally(()=>snapshots.delete(provider));
      snapshots.set(provider,read);
    }
    return snapshots.get(provider);
  }
  /** Discover the current coordinator independently of pending display reads. */
  async readSonos(device,devices){
    const id=sonosId(device);
    if(!id)throw new Error('Het Sonos-speler-ID is niet beschikbaar in Homey.');
    const read=async hosts=>{
      const results=await Promise.allSettled([...new Set(hosts)].map(async host=>
        readTopology(host,this.request)));
      return results.find(result=>result.status==='fulfilled'&&result.value.has(id))?.value;
    };
    const inventory=devices??await this.devices();
    const cached=this.sonosHosts.get(id);
    const nodes=await Sonos.localTopology(this.settings,device,inventory,this.request)||
      (cached&&await read([cached]))||await read(await this.discover());
    if(!nodes)throw new Error('De lokale Sonos-speler is niet gevonden.');
    if(!Sonos.localAddress(this.settings,device)){
      for(const [uid,node] of nodes)this.sonosHosts.set(uid,node.host);
      Sonos.rememberTopology(this.settings,device,nodes);
    }
    return nodes;
  }
  /** Resolve the current coordinator inside the same queue as joins and group volume. */
  async mute(player,next,allowed){
    const provider=system(player);
    if(!muteCapability(player))throw new Error('Kies een Sonos-speler.');
    const previous=this.writes.get(provider)||Promise.resolve();
    const job=previous.catch(()=>{}).then(async()=>{
      const players=allowed?await this.readPlayers(allowed):[player];
      const nodes=await this.readSonos(player,players);
      const coordinator=nodes.get(sonosId(player))?.coordinator;
      if(!coordinator||!nodes.has(coordinator))throw new Error('De hoofdspeler is niet beschikbaar.');
      if(allowed){
        const shared=new Set(players.filter(item=>system(item)===provider).map(sonosId));
        for(const [id,node] of nodes)if(node.coordinator===coordinator&&!shared.has(id))
          throw new Error('Een of meer spelers van deze groep zijn niet gedeeld voor het paneel.');
      }
      const value=await groupMute(coordinator,nodes.get(coordinator),
        next?current=>next(muteCapability(player,current)):null,this.request);
      const reading=muteCapability(player,value);
      for(const observer of this.muteObservers.values()){
        if(system(observer.player)===provider&&nodes.get(sonosId(observer.player))?.coordinator===coordinator)
          observer.publish(reading);
      }
      return reading;
    });
    this.writes.set(provider,job);
    try{return await job;}finally{if(this.writes.get(provider)===job)this.writes.delete(provider);}
  }
  /** Share one bounded refresh per subscribed player, including changes made outside Studio. */
  observeMute(player,listener){
    if(!muteCapability(player))throw new Error('Kies een Sonos-speler.');
    // Retain only the identities used to rediscover the current coordinator.
    player={id:player.id,driverId:player.driverId,data:{playerId:sonosId(player),
      householdId:player.data?.householdId||player.settings?.householdId}};
    let observer=this.muteObservers.get(player.id);
    if(!observer){
      const listeners=new Set();
      observer={player,listeners,checked:0,
        /** Notify all active panels once per actual change. */
        publish(reading){
          this.checked=Date.now();
          if(this.reading?.value===reading.value)return;
          this.reading=reading;
          for(const notify of listeners)notify(reading);
        },
      };
      this.muteObservers.set(player.id,observer);
      /** Schedule only after completion so a slow network cannot build a backlog. */
      const refresh=async()=>{
        if(Date.now()-observer.checked>=5000){
          try{await this.mute(player);}catch{observer.publish(muteCapability(player));}
        }
        if(listeners.size)observer.timer=setTimeout(refresh,Math.max(100,observer.checked+5000-Date.now()));
      };
      void refresh();
    }
    observer.listeners.add(listener);
    if(observer.reading)listener(observer.reading);
    return {destroy:()=>{
      observer.listeners.delete(listener);
      if(!observer.listeners.size){
        clearTimeout(observer.timer);
        this.muteObservers.delete(player.id);
      }
    }};
  }
  async readPlayers(ids){
    const results=await Promise.allSettled([...ids].map(id=>this.api.devices.getDevice({id,$cache:false,$updateCache:false})));
    return results.filter(result=>result.status==='fulfilled').map(result=>result.value);
  }
  async snapshot(id,orderedIds,playerRead){
    const devices=await (playerRead??this.devices());
    const player=devices.find(device=>device.id===id);
    if(!system(player))throw new Error('Deze speler ondersteunt geen kamergroepen.');
    const catalog=this.catalogue(devices)[id]||[];
    const peers=orderedIds?orderedIds.map(peerId=>catalog.find(peer=>peer.id===peerId)||{id:peerId}):catalog;
    const known=new Map(devices.filter(device=>system(device)===system(player)).map(device=>[device.id,device]));
    let linked;
    if(BluOS.isPlayer(player)){
      const group=await BluOS.readGroup(player,this.request);
      linked=peer=>group.members.has(BluOS.playerOrigin(peer));
    }else{
      const household=[...known.values()];
      const group=cloudGroup(player,household);
      const unresolved=peers.some(peer=>known.has(peer.id)&&!cloudGroup(known.get(peer.id),household));
      const nodes=(!group||unresolved)?await this.#snapshotTopology(player,devices).catch(()=>null):null;
      const current=nodes?.get(sonosId(player));
      linked=peer=>{
        const other=nodes?.get(sonosId(peer));
        if(current&&other)return !other.software||!current.software||other.software===current.software?
          current.coordinator===other.coordinator:null;
        return group&&cloudGroup(peer,household)?group.members.has(peer.id):null;
      };
    }
    return peers.map(peer=>({...peer,linked:known.has(peer.id)?linked(known.get(peer.id)):null}));
  }
  /** Resolve player membership again after waiting for a command on this music system. */
  async #withPlayers(id,operation,run){
    let devices=await this.devices();
    const provider=system(devices.find(device=>device.id===id));
    if(!provider)throw new Error('Deze speler ondersteunt geen kamergroepen.');
    const previous=this.writes.get(provider);
    if(operation==='volume-repeat'&&previous)return {members:[]};
    const write=(async()=>{
      if(previous){
        devices=null; // Release the obsolete device inventory while the previous command runs.
        await previous.catch(()=>{});
        devices=await this.devices();
      }
      const player=devices.find(device=>device.id===id);
      if(system(player)!==provider)throw new Error('Het muzieksysteem van deze speler is gewijzigd.');
      return run(player,devices,provider);
    })();
    this.writes.set(provider,write);
    try{return await write;}finally{if(this.writes.get(provider)===write)this.writes.delete(provider);}
  }
  /** Applies a control to the currently confirmed group and its coordinator. */
  async control(id,operation,value,execute,allowed) {
    return this.#withPlayers(id,operation,async(player,devices,provider)=>{
      const peers=devices.filter(item=>system(item)===provider);
      const volume=operation==='volume'||operation==='volume-repeat';
      const bluos=BluOS.isPlayer(player);
      const group=bluos?await BluOS.readGroup(player,this.request):cloudGroup(player,peers);
      const nodes=bluos?null:(!group||volume?await this.readSonos(player,devices).catch(()=>null):null);
      const node=nodes?.get(sonosId(player));
      const coordinator=bluos?group.coordinator:node?.coordinator||group?.coordinator;
      const nativeMembers=node&&[...nodes].filter(([,item])=>item.coordinator===coordinator);
      const linked=bluos?peers.filter(item=>group.members.has(BluOS.playerOrigin(item))):
        node?peers.filter(item=>nodes.get(sonosId(item))?.coordinator===coordinator):
        peers.filter(item=>group?.members.has(item.id));
      const count=bluos?group.members.size:nativeMembers?.length||linked.length;
      const master=peers.find(item=>(bluos?BluOS.playerOrigin(item):node?sonosId(item):item.id)===coordinator);
      if(count<2||!master)throw new Error('De groep is gewijzigd of de hoofdspeler is niet beschikbaar.');
      if(allowed&&(count!==linked.length||linked.some(item=>!allowed.includes(item.id))))
        throw new Error('Een of meer spelers van deze groep zijn niet gedeeld voor het paneel.');
      if(volume){
        if(!Number.isInteger(value)||!value||Math.abs(value)>100)throw new Error('Ongeldige volumestap.');
        if(bluos)await BluOS.adjustGroupVolume(group,value,this.request);
        else if(node)await require('./SonosFavorites').adjustGroupVolume(coordinator,nodes.get(coordinator),value,this.request);
        else {
          if(linked.some(item=>!item.capabilitiesObj?.volume_set?.setable))
            throw new Error('Het groepsvolume is niet beschikbaar.');
          const results=await Promise.allSettled(linked.map(item=>execute('adjust|'+item.id+'|volume_set|'+value)));
          if(results.some(result=>result.status==='rejected'))throw new Error('Een of meer spelers hebben het groepsvolume niet bevestigd.');
        }
      }else if(operation==='favorite'&&typeof value==='string'&&value){
        await require('./StudioMediaFavorites').playGroup(this.api,this.settings,player,master,value);
      }else{
        const capabilities={play:'speaker_playing',pause:'speaker_playing',playback:'speaker_playing',previous:'speaker_prev',next:'speaker_next'};
        if(!Object.hasOwn(capabilities,operation))throw new Error('Ongeldige groepsbediening.');
        const capability=capabilities[operation];
        const verb=operation==='playback'?'toggle':operation==='pause'?'off':'on';
        if(bluos)await BluOS.controlPlayback(master,capability,this.request,verb);
        else await execute(verb+'|'+master.id+'|'+capability);
      }
      return {members:linked.map(item=>item.id),...(operation==='favorite'?{favoriteStarted:true}:{})};
    });
  }
  /** Join or leave only after verifying the peer against the current household. */
  async change(id,peerId,join){
    return this.#withPlayers(id,'change',async(player,devices,provider)=>{
      const peer=devices.find(device=>device.id===peerId);
      if(provider!==system(peer)||id===peerId)throw new Error('Kies een compatibele kamer.');
      if(BluOS.isPlayer(player)){
        const group=await BluOS.readGroup(player,this.request);
        const removeSelf=!join&&BluOS.playerOrigin(peer)===group.coordinator;
        if(join&&!group.members.has(BluOS.playerOrigin(peer))){
          const other=await BluOS.readGroup(peer,this.request);
          if(other.coordinator===BluOS.playerOrigin(peer)&&other.members.size>1)
            throw new Error('Deze kamer is de hoofdspeler van een andere groep.');
        }
        await BluOS.changeGroup(group,removeSelf?player:peer,join,this.request);
        return;
      }
      const household=devices.filter(item=>system(item)===provider);
      const group=cloudGroup(player,household),other=cloudGroup(peer,household);
      let linked,peerLeads,peerHasMembers;
      if(group&&other){
        linked=group.members.has(peer.id);
        peerLeads=other.coordinator===peer.id;
        peerHasMembers=other.members.size>1;
      }else{
        const nodes=await this.readSonos(player,devices);
        const first=nodes.get(sonosId(player)),second=nodes.get(sonosId(peer));
        if(!first||!second||first.software&&second.software&&first.software!==second.software)
          throw new Error('De huidige groep van deze Sonos-kamers is niet beschikbaar.');
        linked=first.coordinator===second.coordinator;
        peerLeads=second.coordinator===sonosId(peer);
        peerHasMembers=[...nodes.values()].filter(node=>node.coordinator===second.coordinator).length>1;
      }
      if(linked===join)return;
      if(join&&peerLeads&&peerHasMembers)throw new Error('Deze kamer is de hoofdspeler van een andere groep.');
      try{
        await Sonos.changeGroup(this.api,join||!peerLeads?peer:player,join?player:undefined);
      }catch(error){
        if(error.code!==Sonos.flowPermissionDenied)throw error;
        const members=await this.readSonos(player,devices).catch(()=>null);
        if(!members)throw error;
        await Sonos.retryAtNewAddress(this.settings,player,devices,this.request,members,
          current=>changePaired(player,peer,join,current,this.request));
      }
    });
  }
}
module.exports = {GROUP_MUTE,muteCapability,StudioMediaGroups,system,topology};
