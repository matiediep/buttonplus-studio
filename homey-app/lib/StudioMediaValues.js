'use strict';

const {setTimeout:wait}=require('node:timers/promises');
const BluOS=require('./BluOSVolume');
const DevicePages=require('../settings/device-pages');

const pendingPlayers=new WeakMap();

/** Share a read across panels, repeating it once per burst of changes during the request. */
function readPlayer(app,device,afterCommand) {
  const origin=BluOS.playerOrigin(device);
  let reads=pendingPlayers.get(app);
  if(!reads)pendingPlayers.set(app,reads=new Map());
  const previous=reads.get(origin);
  if(previous&&!afterCommand)return previous.promise;
  const job={deviceId:device.id};
  reads.set(origin,job);
  job.promise=(async()=>{
    try{
      do{
        job.changed=false;
        try{
          const values=await BluOS.readMedia(device);
          if(!job.changed&&!job.replacement)return values;
        }catch(error){
          if(!job.changed&&!job.replacement)throw error;
        }
      }while(!job.replacement);
      // A newer command owns the result for every panel still awaiting the previous snapshot.
      return job.replacement;
    }finally{
      if(reads.get(origin)===job)reads.delete(origin);
      if(!reads.size)pendingPlayers.delete(app);
    }
  })();
  if(previous)previous.replacement=job.promise;
  return job.promise;
}

/** Selects the configured players from the confirmed panel design. */
function mediaEntries(snapshot,panelId) {
  const panel=snapshot.state?.panels?.find(item=>item.id===panelId);
  return panel?DevicePages.entries(panel).filter(item=>item.actions?.length===7):[];
}

/** Lists the capabilities that make up a player's current state. */
function playerSources(item) {
  return [item.status,item.level,item.title,item.artist,item.input].filter(Boolean);
}

/** Lists the player and peers needed to determine group membership. */
function groupPlayerIds(item) {
  return [DevicePages.mediaPlayerId(item.status),...item.groups.map(peer=>peer.id)];
}

/** Normalizes player text and truncates it at a complete character. */
function mediaLabel(value,maxBytes) {
  // eslint-disable-next-line no-control-regex -- Panel labels cannot contain control characters.
  const clean=String(value??'').normalize('NFC').replace(/[\u0000-\u001f\u007f\uD800-\uDFFF]/gu,' ').trim();
  if(Buffer.byteLength(clean)<=maxBytes)return clean;
  let shortened='',bytes=0;
  for(const char of clean){
    bytes+=Buffer.byteLength(char);
    if(bytes>maxBytes-3)break;
    shortened+=char;
  }
  return shortened.trimEnd()+'…';
}

/** Observes the media sources selected for one active design. */
class StudioMediaValues {
  #groupRetry;

  /**
   * Reads current source values and reports batches of changed capabilities.
   * The consumer owns value IDs, delivery and the readiness check for automatic group reads.
   */
  constructor(app,panelId,entries,groupSources,{canRefreshGroups,firmwareVersion,readValue,publishValues}) {
    this.app=app;
    this.panelId=panelId;
    this.canRefreshGroups=canRefreshGroups;
    this.firmwareVersion=firmwareVersion;
    this.readValue=readValue;
    this.publishValues=publishValues;
    this.sources=new Map(entries.flatMap(item=>playerSources(item).map(source=>[source,item])));
    const groups=new Map();
    for(const item of entries){
      if(item.groups?.length&&groupSources.has(DevicePages.mediaGroupSource(item.status)))groups.set(item.status,item);
    }
    this.groupEntries=[...groups.values()];
    this.groupSubscriptions=[];
    this.groupReads=new Map();
    this.groupRows=new Map();
    this.playerReads=new Map();
  }

  /** Adds listeners for configured players and peers, including reconnections. */
  subscribeGroups() {
    const {api,runtime}=this.app;
    const ids=new Set(this.groupEntries.flatMap(groupPlayerIds));
    for(const id of ids){
      void api.subscribeDeviceEvents('homey:device:'+id,{
        onEvent:(event,data)=>{
          if((event==='capability'&&data?.capabilityId==='sonos_group')||event==='delete')
            this.queueGroupRefresh();
        },
        onReconnect:()=>this.queueGroupRefresh(),
      }).then(subscription=>{
        if(this.stopped)return subscription.unsubscribe();
        this.groupSubscriptions.push(subscription);
      }).catch(error=>runtime?.diagnostics?.error('media-group-subscription',error));
    }
  }

  /** Invalidates pending reads and tears down the media event listeners. */
  stop() {
    this.stopped=true;
    clearTimeout(this.#groupRetry);
    return Promise.allSettled(this.groupSubscriptions.splice(0).map(subscription=>subscription.unsubscribe()));
  }

  /** Coalesces Homey events and rereads the groups after current jobs finish. */
  queueGroupRefresh() {
    if(this.stopped||this.groupRefreshQueued||!this.groupEntries.length)return;
    this.groupRefreshQueued=true;
    queueMicrotask(async()=>{
      await Promise.all([...this.groupReads.values()].map(job=>job.promise));
      await this.groupRefresh;
      this.groupRefreshQueued=false;
      void this.refreshGroups();
    });
  }

  /** Coalesces incomplete snapshots into one read-only retry per panel. */
  #retryGroups(incomplete) {
    if(!incomplete){
      clearTimeout(this.#groupRetry);
      this.#groupRetry=undefined;
      return;
    }
    if(this.#groupRetry)return;
    this.#groupRetry=setTimeout(async()=>{
      // Keep the timer registered during the retry so a permanent outage cannot start a poll loop.
      try{await this.refreshGroups();}
      finally{this.#groupRetry=undefined;}
    },2000);
    this.#groupRetry.unref?.();
  }

  /** Publishes changed group rows and badge numbers as source readings. */
  publishGroups() {
    const build=Number(/^0\.3\.(\d+)$/.exec(this.firmwareVersion()||'')?.[1]);
    const numbers=build>=DevicePages.MEDIA_GROUP_BADGE_BUILD?DevicePages.mediaGroupNumbers(new Map(this.groupEntries.map(item=>[
      DevicePages.mediaPlayerId(item.status),
      [...(this.groupRows.get(item.status)||[])].filter(([,linked])=>linked===true).map(([id])=>id),
    ]))):new Map();
    const readings=[];
    let incomplete=false;
    for(const item of this.groupEntries){
      const source=DevicePages.mediaGroupSource(item.status);
      const rows=this.groupRows.get(item.status);
      // Other players can confirm membership even when this player cannot report its own links.
      const number=numbers.get(DevicePages.mediaPlayerId(item.status));
      const bitmap=item.groups.map(({id})=>rows?.get(id)===true?'1':rows?.get(id)===false?'0':'-').join('');
      incomplete ||= bitmap.includes('-');
      const value=number?bitmap+':'+number:bitmap;
      if(this.readValue(source)?.value!==value)readings.push([source,{id:'media-group',type:'string',value}]);
    }
    this.#retryGroups(incomplete);
    if(readings.length)this.publishValues(readings);
  }

  /** Reads the group topology once for concurrent startup and refresh requests. */
  refreshGroups({startup=false}={}) {
    if(this.stopped||!this.groupEntries.length||!startup&&!this.canRefreshGroups())return;
    if(this.groupRefresh)return this.groupRefresh;
    const entries=this.groupEntries.filter(item=>!this.groupReads.has(item.status));
    if(!entries.length)return;
    const readPlayers=this.app.studio.mediaGroups.readPlayers(new Set(entries.flatMap(groupPlayerIds)));
    this.groupRefresh=Promise.all(entries.map(item=>this.refreshGrouping(item,{readPlayers}))).then(()=>{
      if(!this.stopped)this.publishGroups();
    }).finally(()=>{this.groupRefresh=null;});
    return this.groupRefresh;
  }

  /** Reads one group, or serializes a group command with earlier commands for that player. */
  refreshGrouping(item,{command,readPlayers}={}) {
    if(this.stopped)return Promise.resolve();
    const {studio,runtime}=this.app;
    const key=item.status;
    const previous=this.groupReads.get(key);
    if(!command&&previous?.command)return previous.promise;
    const job={command};
    const current=()=>!this.stopped&&this.groupReads.get(key)===job;
    this.groupReads.set(key,job);
    job.promise=Promise.resolve().then(async()=>{
      if(command&&previous?.command)await previous.promise;
      if(this.stopped)return;
      const rows=command?await studio.mediaGroupCommand(command):
        await studio.mediaGroups.snapshot(DevicePages.mediaPlayerId(item.status),item.groups.map(peer=>peer.id),readPlayers);
      if(current())this.groupRows.set(key,new Map(rows.map(row=>[row.id,row.linked])));
    }).catch(error=>{
      if(!current())return;
      this.groupRows.delete(key);
      if(!readPlayers)studio.log('error',this.panelId,error.message);
      else runtime?.diagnostics?.limited('media-group-read',this.panelId,{error:error.message});
    }).finally(()=>{
      if(!current())return;
      this.groupReads.delete(key);
      if(!readPlayers){
        this.publishGroups();
        if(command)void this.refreshGroups();
      }
    });
    return job.promise;
  }

  /** Returns a refresh callback when a Homey capability event must read a BluOS player. */
  capabilityRefresh(source,device) {
    const item=this.sources.get(source);
    if(!item||!BluOS.isPlayer(device))return;
    // Match aliases by address and follow address changes by ID. Do not retain the device.
    const id=device.id;
    let origin;
    try{origin=BluOS.playerOrigin(device);}catch{
      // The next read resolves the device again and reports an invalid address if it persists.
    }
    return ()=>{
      if(this.stopped)return;
      const reads=pendingPlayers.get(this.app);
      if(reads)for(const [address,job] of reads){
        if(job.deviceId===id||address===origin)job.changed=true;
      }
      return this.refreshPlayer(item);
    };
  }

  /** Identifies player text fields that can use the firmware's scrolling labels. */
  isLabelSource(source) {
    const item=this.sources.get(source);
    return item&&(source===item.title||source===item.artist||source===item.input);
  }

  /** Refreshes player capabilities, retrying after a command when requested. */
  refreshPlayer(item,{afterCommand=false,waitFor}={}) {
    if(this.stopped)return Promise.resolve();
    const [id]=item.status.split('|');
    const key=item.status;
    const old=this.playerReads.get(key);
    if(old&&!afterCommand)return old.promise;
    const sources=playerSources(item);
    const previous=this.readValue(waitFor)?.value;
    const job={};
    const current=()=>!this.stopped&&this.playerReads.get(key)===job;
    const run=async()=>{
      for(const delay of waitFor?[0,240,650,1100]:[0]){
        if(delay)await wait(delay);
        if(!current())return;
        const before=new Map(sources.map(source=>[source,this.readValue(source)]));
        const device=await this.app.getHomeyDeviceById(id);
        if(!current())return;
        const isBluOSPlayer=BluOS.isPlayer(device);
        const direct=isBluOSPlayer?await readPlayer(this.app,device,afterCommand):{};
        if(!current())return;
        const readings=[];
        for(const source of sources){
          const capabilityId=source.split('|')[1];
          const hardware=Object.hasOwn(direct,capabilityId);
          const live=device.capabilitiesObj?.[capabilityId];
          if(!hardware&&!live)continue;
          const active=this.readValue(source);
          if(!hardware&&active!==before.get(source))continue;
          // Keep the acknowledged volume until the player confirms it; Homey's cache can lag.
          if(isBluOSPlayer&&!hardware&&capabilityId==='volume_set'&&active?.value!=null)continue;
          const value=hardware?direct[capabilityId]:live.value;
          if(value!==active?.value)readings.push([source,{...active,...live,id:capabilityId,value}]);
        }
        if(readings.length)this.publishValues(readings);
        if(!waitFor||this.readValue(waitFor)?.value!==previous)break;
      }
    };
    this.playerReads.set(key,job);
    job.promise=run().catch(error=>{
      if(current())this.app.runtime?.diagnostics?.error('media-refresh',error);
    }).finally(()=>{if(current())this.playerReads.delete(key);});
    return job.promise;
  }
}

module.exports={StudioMediaValues,mediaEntries,mediaLabel};
