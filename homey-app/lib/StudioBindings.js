'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const Waste=require('./StudioWaste');
const PanelControls=require('./features/panel-control/StudioPanelControls');
const {expiryFirmware}=require('./native/PanelNotifications.cjs');
const {StudioMediaValues,mediaEntries,mediaLabel}=require('./StudioMediaValues');
const {isDeepStrictEqual}=require('node:util');
const {supportsValueBatches}=require('./native/PanelValueQueue');
const {initialValuesFor,initialGroupSize}=require('./InitialValueQueue');
const StudioInitialValues=require('./features/live-values/StudioInitialValues');
const {isEnergyValue,isSystemValue,bindingSources,isClock,isBatterySource,isPolledSource,isMediaGroupSource}=require('./features/live-values/binding-sources');
const {readDeviceOnce,readStartupSources}=require('./features/live-values/startup-sources');
const recentValues=require('./RecentValues');
const {dynamicValue}=require('../settings/value-color-scale');
const formatBoundItem=require('./features/live-values/format-bound-item');

const DevicePages = require('../settings/device-pages');
const LightRooms = require('./StudioLightRooms');
const {measureValue,lampColor} = require('../settings/button-faces');
const DisplayModel = require('../settings/display-model');
const ValueLayouts = require('../settings/value-layouts');
const Configuration = require('./StudioConfiguration');
const panelClock=require('./native/panel-clock');
const SystemValues = require('../settings/system-values');
const MqttModel = require('../settings/mqtt-model');
const WeatherTemplates = require('../settings/weather-templates');
const PanelWeather=require('./PanelWeather');
const isPagePrice=(source,template)=>template?.kind==='energy'&&DevicePages.isPriceSource(source)&&
  (DevicePages.priceTemplateId(source)??template.id)===template.id;


// Homey delivers Logic changes on the manager, even for uncached variable reads.
const logicStreams=new WeakMap();

/** Share one pair of listeners across all panels on this Homey. */
function watchVariable(logic,id,receive) {
  let stream=logicStreams.get(logic);
  if(!stream){
    const listeners=new Map();
    const update=variable=>{
      for(const notify of listeners.get(variable.id)||[])notify(variable);
    };
    const remove=({id})=>update({id,value:undefined});
    logic.on('variable.update',update);
    logic.on('variable.delete',remove);
    stream={listeners,update,remove,ready:Promise.resolve().then(()=>logic.connect())};
    logicStreams.set(logic,stream);
  }
  const {listeners,ready}=stream;
  if(!listeners.has(id))listeners.set(id,new Set());
  const group=listeners.get(id);
  group.add(receive);
  return {ready,async destroy(){
    if(!group.delete(receive)||group.size)return;
    listeners.delete(id);
    if(listeners.size)return;
    logicStreams.delete(logic);
    logic.removeListener('variable.update',stream.update);
    logic.removeListener('variable.delete',stream.remove);
    await ready.catch(()=>{});
    if(!logicStreams.has(logic))await logic.disconnect();
  }};
}

/** Tracks panel sources and invalidates callbacks from previous designs. */
class StudioBindings {
  constructor(panel) {
    this.panel=panel; this.initialValues=new StudioInitialValues(this); this.generation=0; this.instances=[]; this.values=new Map(); this.trendSources=new Set(); this.nativeSent=new Map();
    this.queue=Promise.resolve(); this.energyQueue=Promise.resolve(); this.queueDepth=0; this.coalesced=0; this.weather=new PanelWeather();
  }
  /** Show the requested switch face until a device event, failure or timeout supersedes it. */
  previewSwitchIcons(source,on) {
    const {panel}=this;
    const design=AppliedDesigns.runtime(panel.homey.settings)[panel.getData().id]?.native;
    if(!this.compiled||!design?.values?.length)return;
    const values=this.selectBindings(design,new Set([source])).values.filter(row=>
      row.source===source&&row.dynamic?.selector&&!row.peerId&&!row.panelLocal);
    if(!values.length)return;
    const previews=this.switchIcons??=new Map();
    const refresh=()=>this.enqueue(this.generation,false,false,undefined,
      {ordered:true,selected:{design,values,switches:[]}});
    const cancel=()=>{
      if(previews.get(source)!==preview)return;
      this.#clearSwitchIcon(source);
      refresh();
    };
    this.#clearSwitchIcon(source);
    const preview={design,on,timer:setTimeout(cancel,15000)};
    previews.set(source,preview);
    refresh();
    return cancel;
  }
  /** Discard pending display state without changing the last actual reading. */
  #clearSwitchIcon(source) {
    const preview=this.switchIcons?.get(source);
    if(!preview)return;
    clearTimeout(preview.timer);
    this.switchIcons.delete(source);
  }
  setValue(source, capability) {
    const value=this.trendSources.has(source) ? ValueLayouts.previous(capability,this.values.get(source)) : capability;
    this.values.set(source,value);
    return value;
  }
  /** Stops the active bindings and invalidates their queued work. */
  async stop() {
    this.generation++;
    for(const source of this.switchIcons?.keys()||[])this.#clearSwitchIcon(source);
    this.images?.destroy();
    this.images=null;
    this.replayingArtwork=null;
    this.stopArtwork();
    clearTimeout(this.clockTimer);
    clearTimeout(this.priceTimer);
    clearTimeout(this.wasteTimer);
    this.stopEnergySubscription();
    this.pendingRender=null;
    this.weather=new PanelWeather();
    const old=this.instances.splice(0);
    this.values.clear();
    this.trendSources.clear();
    this.nativeSent.clear();
    this.compiled=null;
    this.bindingIndex=null;
    const media=this.media;
    this.media=null;
    const mediaStopped=media?.stop();
    await Promise.allSettled([...old.map(instance=>instance.destroy()),mediaStopped]);
  }
  /** Cancels all work belonging to the previous visible page or design token. */
  stopArtwork(){
    clearTimeout(this.artworkTimer);
    this.artwork?.destroy();
    this.artwork=null;
    this.artworkPage=null;
  }
  /** Share the transport selection for player and MQTT artwork. */
  artworkSender(){
    const panel=this.panel;
    const frame=require('./MediaArtwork').sender(()=>panel.homey.app.runtime.panelHttp(),panel.nativeId,
      ()=>panel.firmwareVersion||panel.getSetting?.('firmware'));
    const upload=frame.upload;
    // Release the raster after the last retry, without collecting on lease renewals.
    frame.upload=async(...args)=>{
      try{return await upload(...args);}
      finally{panel.homey.app.runtime.scheduleEditorCleanup?.(0);}
    };
    return frame;
  }
  /** Start only confirmed, local destinations once the initial live bindings have settled. */
  syncArtwork(){
    const {panel}=this;
    if(!this.compiled||this.boundGeneration!==this.generation||this.replayingArtwork||!panel.pageConfirmed)
      return this.stopArtwork();
    const id=panel.getData().id;
    const app=panel.homey.app;
    const ready=panel.nativeDesignReady&&!panel.startupSyncPending&&!panel.stopped&&
      !panel.disabled&&!panel.sleepState?.asleep&&panel.getAvailable?.()!==false&&!app.studio?.uploading?.has(id);
    const snapshot=ready&&AppliedDesigns.runtime(panel.homey.settings)[id];
    const native=snapshot?.active&&snapshot.native;
    const targets=native&&snapshot.initialPages?.[panel.page-1]?.artwork;
    const page=targets&&native.token?native.token+':'+panel.page:null;
    if(page===this.artworkPage)return;
    this.stopArtwork();
    if(!page)return;
    const values=native.values.filter(row=>row.mediaArt&&row.mediaArt.preference!=='mqtt'&&!row.peerId&&targets.some(item=>
      item.source===row.source&&item.preference===row.mediaArt.preference&&item.pause===row.mediaArt.pause));
    if(!values.length)return;
    this.artworkPage=page;
    // Coalesce fast navigation and keep rasterization out of the activation burst.
    this.artworkTimer=setTimeout(()=>{
      this.syncArtwork();
      if(this.artworkPage!==page)return;
      const design={token:native.token,values};
      const players=values.filter(row=>row.mediaArt.preference!=='camera');
      const media=players.length?require('./MediaArtwork').observe({...design,values:players},require('./StudioArtworkPlayer')(app),this.artworkSender()):null;
      const cameras=players.length===values.length?null:require('./StudioCamera').observe(app,design,
        require('./MediaArtwork').sender(()=>app.runtime.panelHttp(),panel.nativeId,()=>panel.firmwareVersion||panel.getSetting?.('firmware')));
      this.artwork={destroy(){media?.destroy();cameras?.destroy();}};
    },350);
    this.artworkTimer.unref?.();
  }
  /** Subscribe across pages, renewing retained MQTT publications after a panel reboot. */
  syncImages(){
    this.images?.destroy();
    this.images=null;
    const panel=this.panel;
    const design=AppliedDesigns.runtime(panel.homey.settings)[panel.getData().id];
    const native=design?.active&&design.native;
    if(!native?.token||!native.values.some(row=>row.mediaArt?.preference==='mqtt'&&!row.peerId))return;
    const runtime=panel.homey.app.runtime;
    this.images=require('./MediaArtwork').observeImages(native,runtime.mqtt||runtime.externalMqtt(),
      this.artworkSender());
  }
  /** Checks whether both designs use the same live values and media configuration. */
  canReuse(previous,next) {
    // Artwork is restarted separately and never owns a capability subscription.
    const live=rows=>rows?.some(row=>row.mediaArt)?rows.filter(row=>!row.mediaArt):rows;
    if([previous,next].some(snapshot=>snapshot?.native?.values?.some(row=>row.mediaArt?.preference==='mqtt')))return false;
    if(this.boundGeneration!==this.generation||!this.compiled||!previous?.native||
      this.compiled.pageCount!==next.pageCount||
      !isDeepStrictEqual(live(previous.native.values),live(next.native.values))||
      !isDeepStrictEqual(previous.native.switches,next.native.switches))return false;
    const id=this.panel.getData().id;
    return isDeepStrictEqual(mediaEntries(previous,id),mediaEntries(next,id))&&
      isDeepStrictEqual(Waste.reminderModes(previous.state,id),Waste.reminderModes(next.state,id));
  }
  /** Binds the confirmed design and schedules its initial values. */
  async start(initial=false) {
    const generation=this.generation+1;
    await this.stop();
    if (generation !== this.generation) return;
    const {panel}=this;
    const panelId=panel.getData().id;
    const applied=AppliedDesigns.runtime(panel.homey.settings)[panelId];
    const native = applied?.native;
    if (!native) return;
    this.compiled={pageCount:applied.pageCount ?? native.pageCount};
    if(!initial)this.syncEnergySubscriptions();
    const entries=mediaEntries(applied,panelId);
    if(entries.length){
      const groupSources=new Set(native.values.filter(value=>isMediaGroupSource(value.source)).map(value=>value.source));
      this.media=new StudioMediaValues(panel.homey.app,panelId,entries,groupSources,{
        canRefreshGroups:()=>panel.nativeDesignReady&&!panel.stopped&&!panel.disabled&&!panel.startupSyncPending,
        firmwareVersion:()=>panel.firmwareVersion,
        readValue:source=>this.values.get(source),
        publishValues:readings=>this.publishSourceValues(generation,readings),
      });
      this.media.subscribeGroups();
    }
    // Read audio topology alongside the initial sources, ahead of background replay.
    void this.media?.refreshGroups({startup:true});
    if(!initial)this.refreshWeather();
    this.updatePriceClock(applied);
    const clockSources=this.controllerClockSources(native);
    if(clockSources.size)this.scheduleClockValues(generation,clockSources);
    if(!initial)await this.refreshSystemValues();
    if (generation !== this.generation) return;
    this.trendSources=new Set(native.values.filter(binding=>binding.valueMedia?.trend||binding.trendChart).map(binding=>binding.source));
    const sources=new Set([...native.values.filter(binding=>!binding.mediaArt&&!binding.peerId).flatMap(bindingSources),...native.switches.map(entry=>entry.source)]);
    const wasteSources=[...sources].filter(Waste.isSource);
    for(const source of wasteSources)sources.delete(source);
    await this.refreshWaste(generation,wasteSources,!initial,Waste.reminderModes(applied.state,panelId));
    if(generation!==this.generation)return;
    const switchOverrides=new Map();
    for(const {source,index,page} of native.switches){
      const side=index%2?'right':'left';
      const key=side+'_'+Math.floor(index/2)+'_'+page;
      if(!switchOverrides.has(source))switchOverrides.set(source,[]);
      switchOverrides.get(source).push(key);
    }
    const requiredSources=new Set([...native.values.filter(binding=>!binding.mediaArt&&!binding.heatTarget&&!binding.peerId).flatMap(binding=>[...DevicePages.derivedSources(binding.source),
      binding.valueMedia?.meter?.reference]),...switchOverrides.keys()]);
    const primed=this.initialValues.takePrimed();
    const deviceReads=initial&&primed?.token===native.token&&primed.expires>Date.now()?primed.devices:new Map();
    const bindSource=async source=>{
      const [id,capabilityId]=source.split('|');
      if(DisplayModel.sourceController(source)==='Home Assistant')return;
      if(id===SystemValues.id||isMediaGroupSource(source)||isPolledSource(source)||DevicePages.isLightRoom(id))return;
      if(id===DisplayModel.VARIABLE_SOURCE_ID) {
        await this.bindVariable(source,capabilityId,generation,switchOverrides.has(source)).catch(error=>{
          if(generation===this.generation)this.panel.error(error);
        });
        return;
      }
      if(MqttModel.isMqtt(source)) {
        const config=MqttModel.decode(source);
        let subscribing=true;
        const instance=(this.panel.homey.app.runtime.mqtt || this.panel.homey.app.runtime.externalMqtt()).subscribeSource(source,result=>{
          if(generation!==this.generation)return;
          this.setValue(source,{id:capabilityId,type:config.type,value:result.value});
          if(!initial||!subscribing)this.enqueueSource(generation,source,switchOverrides.has(source));
        },{allowInactive:true});
        subscribing=false;
        if(generation!==this.generation)instance.destroy();else this.instances.push(instance);
        return;
      }
      const observe=this.panel.homey.app.api?.devices?.observeDeviceCapability;
      const watchSwitch=observe && switchOverrides.has(source) && capabilityId!=='sonos_group_mute';
      let device;
      try { device=await readDeviceOnce(this.panel.homey.app,deviceReads,id); }
      catch(error){
        // Keep listening by device ID even if the first Homey lookup failed.
        if(!watchSwitch)throw error;
      }
      if(capabilityId==='sonos_group_mute'){
        if(generation!==this.generation)return;
        this.instances.push(panel.homey.app.studio.mediaGroups.observeMute(device,reading=>{
          if(generation!==this.generation)return;
          this.#clearSwitchIcon(source);
          for(const key of switchOverrides.get(source)||[])panel.stateOverrides?.delete(key);
          this.setValue(source,reading);
          this.enqueueSource(generation,source,switchOverrides.has(source));
        }));
        return;
      }
      const capability=device?.capabilitiesObj?.[capabilityId] ?? (watchSwitch ? {value:null} : null);
      if(!capability && !requiredSources.has(source))return;
      if(!capability)throw new Error('Een gekoppelde apparaatfunctie is niet beschikbaar.');
        if(generation!==this.generation)return;
      const refreshMedia=device && this.media?.capabilityRefresh(source,device);
      let legacyCapability;
      const update=(value,reading)=>{
          if(generation!==this.generation)return;
          this.#clearSwitchIcon(source);
          if(refreshMedia){
            void refreshMedia();
            return;
          }
          this.setValue(source,reading??{...legacyCapability,id:capabilityId,value});
          for(const key of switchOverrides.get(source)||[])this.panel.stateOverrides?.delete(key);
          this.enqueueSource(generation,source,switchOverrides.has(source));
        };
      const instance=observe ? observe(id,capabilityId,capability,update) : device.makeCapabilityInstance(capabilityId,update);
        this.instances.push(instance);
      if(!instance.reading)legacyCapability=capability;
      this.setValue(source,instance.reading??{...capability,id:capabilityId,value:instance.value ?? capability.value});
    };
    const bind=async group=>{
      const rooms=group.filter(Array.isArray).flat();
      const tasks=group.filter(source=>!Array.isArray(source)).map(bindSource);
      if(rooms.length)tasks.push(this.bindRooms(rooms,generation,initial));
      const subscriptions=await Promise.allSettled(tasks);
      if(generation!==this.generation)return;
      for(const result of subscriptions)if(result.status==='rejected')this.panel.error(result.reason);
    };
    const roomTasks=new Map(), tasks=[];
    for(const source of sources){
      const room=source.split('|')[0];
      if(!DevicePages.isLightRoom(room)){
        tasks.push(source);
        continue;
      }
      if(!roomTasks.has(room)){
        roomTasks.set(room,[]);
        tasks.push(roomTasks.get(room));
      }
      roomTasks.get(room).push(source);
    }
    try {
      if(initial){
        const {visible,background}=this.initialValues.plan(applied,panelId,panel.page-1,panel.firmwareVersion);
        const priority=new Set(visible.flatMap(({binding,entry})=>binding?bindingSources(binding):[entry.source]));
        const current=()=>generation===this.generation&&!this.panel.stopped&&!this.panel.disabled&&!this.panel.deleted;
        const queue=initialValuesFor(this.panel.homey.app);
        const first=tasks.filter(task=>[].concat(task).some(source=>priority.has(source)));
        const remaining=tasks.filter(task=>!first.includes(task));
        const size=initialGroupSize([first.length,visible.length,remaining.length,background.length],primed?.visibleSent?9:10);
        await queue.run(first,bind,{visible:true,current,size});
        await this.renderInitialGroups(visible,{visible:true,current,size});
        if(current()){
          this.syncEnergySubscriptions();
          this.refreshWeather();
        }
        await queue.run(remaining,bind,{current,size});
        await this.renderInitialGroups(background,{current,size});
      }else{
        await bind(tasks);
        if(generation!==this.generation)return;
        await this.enqueue();
      }
    } finally {
      // Listener closures outlive setup. Keep shared reads only through the last binding group.
      deviceReads.clear();
    }
    if(generation===this.generation){
      this.boundGeneration=generation;
      this.syncImages();
      this.syncArtwork();
      this.syncEnergySubscriptions();
    }
  }
  openedPage(snapshot) {
    const {panel}=this;
    const state=snapshot?.state;
    const design=state?.panels.find(entry=>entry.id===panel.getData().id);
    const page=design?.pages.filter(entry=>entry.enabled)[panel.page-2];
    const template=page&&DevicePages.resolve(state,page.templateId);
    const screen=state?.screens?.find(entry=>entry.id===page?.screen);
    const sources=new Set(snapshot?.sourcesByScreen?.get(screen?.id)??
      DisplayModel.elements(state,screen).map(entry=>entry.nativeMedia?.source||entry.source));
    return {template,sources};
  }

  /** Refreshes sources used by the newly opened page. */
  refreshOpenedPage(){
    const {panel}=this;
    const snapshot=AppliedDesigns.runtime(panel.homey.settings)[panel.getData().id];
    const {template,sources}=this.openedPage(snapshot);
    const kind=template?.kind;
    if(kind==='weather'){
      const settings=Configuration.dateTime(panel.homey);
      for(const tab of WeatherTemplates.pageViews(template))
        for(const entry of WeatherTemplates.pageElements(template,tab.id,settings))sources.add(entry.source);
    }
    if(kind==='energy'||[...sources].some(source=>typeof source==='string'&&isPolledSource(source))){
      const selected=source=>sources.has(source)||isPagePrice(source,template);
      this.#refreshWeather(false,selected);
    }
    this.updatePriceClock(snapshot);
    if(kind==='media')this.media?.queueGroupRefresh();
    const energy=panel.homey.app.studio.energyLive;
    if(kind==='energy'&&energy&&!energy.liveGrid&&this.energySubscription?.grid)
      void energy.selection.resync();
  }

  /** Applies a confirmed player volume and resends its bound values. */
  confirmMediaVolume(item,value) {
    const source=item.level;
    if(!this.compiled||!source||!Number.isFinite(value))return;
    const capability=this.values.get(source);
    if(!capability)return;
    this.setValue(source,{...capability,value});
    void this.resendMediaSource(source).catch(()=>{});
  }
  /** Refreshes approved waste sources and reconciles the panel’s separate collection reminders. */
  async refreshWaste(generation,sources,send=true,modes=new Map()) {
    const {panel}=this;
    const active=()=>generation===this.generation&&!panel.stopped&&!panel.disabled&&!panel.deleted;
    if(!active()||!sources.length&&!this.wasteMessages)return;
    const keys=[...new Set(sources.map(source=>source.split('|')[0]))];
    try {
      const clock=Configuration.dateTime(panel.homey);
      const results=await Promise.all(keys.map(id=>Waste.read(panel.homey.app.api,id,clock,panel.homey.settings)));
      if(!active())return;
      const readings=new Map();
      for(const source of sources){
        const [id,capability]=source.split('|');
        const value=results[keys.indexOf(id)].values[capability]??'';
        if(this.values.get(source)?.value!==value)readings.set(source,{id:capability,type:'string',value});
      }
      if(send&&readings.size)this.publishSourceValues(generation,readings);
      else for(const [source,reading] of readings)this.setValue(source,reading);
      const firmware=Number(/^0\.3\.(\d+)$/.exec(panel.firmwareVersion||panel.getSetting('firmware'))?.[1]);
      if(!(firmware>=expiryFirmware)||results.some(result=>!result.available))return;
      const messages=Waste.reminderMessages(keys,results,modes);
      const expires=results.find(result=>result.expires)?.expires;
      // The panel retains slots across restarts. Reconcile unknown slots once, then only changes.
      const sent=this.wasteMessages??=new Array(Waste.maxNotifications);
      for(let index=0;index<sent.length&&active();index++){
        const message=messages[index];
        const identity=message?JSON.stringify([expires,message.color,message.text]):'';
        if(sent[index]===identity)continue;
        const notification_id=index?'studio-waste-tomorrow-'+(index+1):'studio-waste-tomorrow';
        await PanelControls.updateNotification(panel,message?'upsert_notification':'remove_notification',
          message?{notification_id,...message,expires_at:expires}:{notification_id});
        if(active())sent[index]=identity;
      }
      if(active()&&!sources.length)this.wasteMessages=undefined;
    }catch(error){
      if(active())panel.error('Afvalplanning bijwerken mislukt:',error.message);
    }finally{
      if(active()&&(sources.length||this.wasteMessages))
        this.wasteTimer=setTimeout(()=>void this.refreshWaste(generation,sources,true,modes),60000);
    }
  }

  /** Applies changed readings and sends only the bindings that depend on them. */
  publishSourceValues(generation,readings) {
    if(generation!==this.generation)return;
    const sources=new Set();
    for(const [source,reading] of readings){
      this.setValue(source,reading);
      sources.add(source);
    }
    if(sources.size)void this.enqueue(generation,false,false,undefined,{sources}).catch(()=>{});
  }
  /** Refreshes group readings for the active media sources. */
  refreshMediaGroups() {
    return this.media?.refreshGroups();
  }
  /** Runs a media-group command or refreshes one player's group reading. */
  refreshMediaGrouping(item,options) {
    return this.media?.refreshGrouping(item,options)??Promise.resolve();
  }
  /** Invalidates and resends the reported value for a media source. */
  resendMediaSource(source) {
    const id=this.panel.getData().id;
    const design=AppliedDesigns.runtime(this.panel.homey.settings)[id]?.native;
    for(const entry of design?.values||[])if(entry.source===source)this.nativeSent.delete(`value:${entry.id}`);
    return this.enqueueSource(this.generation,source);
  }
  /** Refreshes the player's readings after a media event or command. */
  refreshMedia(item,options) {
    return this.media?.refreshPlayer(item,options)??Promise.resolve();
  }
  async bindRooms(sources,generation,initial=false) {
    const api=this.panel.homey.app.api;
    const roomSources=new Map();
    for(const source of sources){
      const [id,capability]=source.split('|');
      if(!roomSources.has(id))roomSources.set(id,[]);
      roomSources.get(id).push({source,capability});
    }
    const binding=LightRooms.bind(api,new Set(roomSources.keys()),(rooms,live,changedRoom)=>{
      if(generation!==this.generation)return;
      const ids=changedRoom===undefined?roomSources.keys():[changedRoom];
      const changed=new Set();
      for(const id of ids){
        const capabilities=LightRooms.capabilities(rooms.get(id)||[]);
        for(const {source,capability} of roomSources.get(id)||[]){
          const next=capabilities.find(item=>item.id===capability)||{id:capability,value:null};
          if(this.values.get(source)?.value===next.value)continue;
          this.setValue(source,next);
          changed.add(source);
        }
      }
      if(changed.size&&(!initial||live))void this.enqueue(generation,false,false,undefined,{sources:changed}).catch(()=>{});
    },error=>{if(generation===this.generation)this.panel.error(error);});
    this.instances.push(binding);
    await binding.ready;
  }
  /** Subscribe before reading so a late snapshot cannot overwrite a newer event. */
  async bindVariable(source,id,generation,ordered=false) {
    const logic=this.panel.homey.app.api.logic;
    let changed=false;
    const receive=({type,value},live=false)=>{
      if(generation!==this.generation)return;
      this.setValue(source,{id,type,units:'',value});
      if(live)this.enqueueSource(generation,source,ordered);
    };
    const subscription=watchVariable(logic,id,variable=>{
      changed=true;
      receive(variable,true);
    });
    this.instances.push(subscription);
    try {
      await subscription.ready;
      if(generation!==this.generation||changed)return;
      const current=await logic.getVariable({id,$cache:false,$updateCache:false});
      if(!changed)receive(current);
    } catch(error) {
      const index=this.instances.indexOf(subscription);
      if(index!==-1){
        this.instances.splice(index,1);
        await subscription.destroy();
      }
      throw error;
    }
  }
  energyPlan() {
    const {panel}=this;
    if(!this.compiled||panel.stopped||panel.disabled||panel.sleepState?.asleep||
       panel.nativeDesignReady===false||panel.getAvailable?.()===false)return;
    const id=panel.getData().id;
    const snapshot=AppliedDesigns.runtime(panel.homey.settings)[id];
    if(!snapshot?.active||!snapshot.native?.token)return;
    const state=snapshot.state;
    const configured=state?.panels.find(item=>item.id===id);
    const templates=configured?.pages.filter(page=>page.enabled).map(page=>DevicePages.resolve(state,page.templateId))||[];
    const grid=templates.some(template=>template?.kind==='energy'&&template.gridSource===DevicePages.gridPowerSource)||
      snapshot.native.values?.some(binding=>binding.source===DevicePages.gridPowerSource);
    const battery=templates.some(template=>template?.kind==='energy'&&template.battery?.mode==='auto');
    if(grid||battery)return {key:snapshot.native.token,grid,battery};
  }
  stopEnergySubscription() {
    this.energySubscription?.instance?.destroy();
    this.energySubscription=null;
  }
  queueEnergyValues(generation,sources) {
    const send=this.energyQueue.catch(()=>{}).then(()=>{
      if(generation!==this.generation||this.panel.deleted||this.panel.disabled)return;
      return this.render(false,false,undefined,new Set(sources),true);
    });
    this.energyQueue=send;
    return send;
  }
  syncEnergySubscriptions() {
    const plan=this.energyPlan();
    if(plan?.key===this.energySubscription?.key)return;
    this.stopEnergySubscription();
    if(!plan)return;
    this.energySubscription=plan;
    const {studio,runtime}=this.panel.homey.app;
    const generation=this.generation;
    plan.instance=studio.homeyEnergy().subscribe((grid,battery)=>{
      if(this.energySubscription!==plan||this.energyPlan()?.key!==plan.key)return;
      const readings=[
        ...(plan.grid?[[DevicePages.gridPowerSource,grid]]:[]),
        ...(plan.battery?battery.map(cap=>[DevicePages.batteryId+'|'+cap.id,cap]):[]),
      ];
      const changed=[];
      for(const [source,capability] of readings){
        if(this.values.get(source)?.value===capability.value)continue;
        this.setValue(source,capability);
        changed.push(source);
      }
      if(changed.length)void this.queueEnergyValues(generation,changed)
        .catch(error=>runtime.diagnostics?.error('panel-energy-read',error));
    });
  }
  controllerClockSources(design) {
    const localClock=panelClock.hasPanelClock(design,this.panel.firmwareVersion);
    return new Set(design.values.filter(binding=>!binding.panelLocal&&isClock(binding)&&
      !(localClock&&SystemValues.isPanelTimeSource(binding.source))).map(binding=>binding.source));
  }

  scheduleClockValues(generation,sources) {
    this.clockTimer=setTimeout(()=>{
      if(generation!==this.generation)return;
      this.scheduleClockValues(generation,sources);
      void this.enqueue(generation,false,true,undefined,{sources})
        .catch(error=>this.panel.homey.app.runtime.diagnostics?.error('panel-clock-values',error));
    },60000-Date.now()%60000);
    this.clockTimer.unref();
  }

  updatePriceClock(snapshot) {
    clearTimeout(this.priceTimer);
    const {panel,generation}=this;
    const {template,sources}=this.openedPage(snapshot);
    const matches=source=>sources.has(source)||isPagePrice(source,template);
    const relevant=snapshot?.native?.values.some(({source})=>DevicePages.isPriceClockSource(source)&&matches(source));
    if(!relevant)return;
    this.priceTimer=setTimeout(()=>{
      if(generation!==this.generation)return;
      const current=AppliedDesigns.runtime(panel.homey.settings)[panel.getData().id];
      if(current?.native===snapshot.native&&!panel.sleepState?.asleep)this.#refreshWeather(true,matches);
      this.updatePriceClock(current);
    },60000-Date.now()%60000);
    this.priceTimer.unref();
  }

  refreshWeather(priceOnly=false) {
    this.#refreshWeather(priceOnly);
  }

  #refreshWeather(priceOnly,matches=()=>true) {
    const {panel,generation}=this;
    if(panel.stopped||panel.disabled)return;
    const {studio,runtime}=panel.homey.app;
    const id=panel.getData().id;
    const applied=AppliedDesigns.runtime(panel.homey.settings)[id];
    const design=applied?.native;
    if(!design || !studio.canUpload(id))return;
    const pending=this.weather.pending.get(DevicePages.priceId);
    if(priceOnly&&pending){
      void pending.then(()=>{if(generation===this.generation)this.#refreshWeather(true,matches);});
      return;
    }
    const sources=design.values.filter(binding=>!isBatterySource(binding.source)&&binding.source!==DevicePages.gridPowerSource)
      .map(binding=>binding.source).filter(priceOnly?DevicePages.isPriceSource:isPolledSource).filter(matches);
    this.weather.refresh(sources,async group=>{
      if(DevicePages.isPriceSource(group[0]))return studio.priceReadings(group,applied.state);
      const service=WeatherTemplates.isHistorySource(group[0])?studio.weatherHistory:WeatherTemplates.isHomeyAppSource(group[0])?(studio.weatherSource?.(group[0])||studio.homeyWeather):studio.weather;
      return service?.readSources(group) ?? new Map();
    },values=>{
      if(generation!==this.generation||panel.stopped||panel.disabled ||
        AppliedDesigns.runtime(panel.homey.settings)[id]?.native?.token!==design.token)return;
      const changed=new Set();
      for(const [source,cap] of values) {
        const previous=this.values.get(source);
        if(previous && previous.value===cap.value && previous.units===cap.units && previous.type===cap.type)continue;
        this.setValue(source,cap);
        changed.add(source);
      }
      if(changed.size)this.enqueue(generation,false,true,undefined,{sources:changed});
    },(kind,elapsedMs)=>runtime.diagnostics?.limited('panel-weather-read',kind,{elapsedMs}),
    error=>runtime.diagnostics?.error('panel-weather-read',error));
  }
  refreshSystemValues(force=false,source) {
    if(source){
      const {panel}=this;
      const {id}=panel.getData();
      const native=AppliedDesigns.runtime(panel.homey.settings)[id]?.native;
      if(native&&!this.selectBindings(native,new Set([source])).values.some(binding=>!binding.panelLocal))
        return Promise.resolve();
    }
    return this.enqueue(this.generation,force,true,undefined,source?{sources:new Set([source])}:undefined);
  }
  refreshStartupValues(state) {
    return this.replayInitialValues(state);
  }
  invalidateNativeValues() { this.nativeSent.clear(); }
  /** Claims the initial replay window for this panel boot and design. */
  claimInitialValueWindow(token) {
    return this.initialValues.claimInitialValueWindow(token);
  }
  /** Records only verified device readings, excluding retained panel bits. */
  confirmSwitches(switches,actual,before) {
    for (const {page,index,source} of switches) {
      if(!actual.has(source))continue;
      const value=actual.get(source);
      const cap=this.values.get(source);
      if (cap && cap===before.get(source) && !Object.is(cap.value,value)) this.setValue(source,{...cap,value});
      this.nativeSent.set(`${index%2?'right':'left'}_${Math.floor(index/2)}_${page}`,value);
    }
  }
  /** Keep live subscriptions but restart the image lease for the confirmed token. */
  async replay(initial=true) {
    this.stopArtwork();
    const replay=this.replayingArtwork=Symbol();
    // A new design clears the panel's wide values. A reconnect can reuse the
    // acknowledgements already received during the boot handshake.
    if(initial){this.bindingIndex=null;this.invalidateNativeValues();}
    try {
      this.syncEnergySubscriptions();
      return await this.replayInitialValues(undefined,!initial);
    }
    finally {
      if(this.replayingArtwork===replay){
        this.replayingArtwork=null;
        this.syncImages();
        this.syncArtwork();
      }
    }
  }
  /** Sends initial values or replays unconfirmed values after reconnecting. */
  replayInitialValues(startup,recovering=false) {
    return this.initialValues.replayInitialValues(startup,recovering);
  }
  /** Renders the selected initial bindings through the controller queue. */
  renderInitialGroups(items,options) {
    return this.initialValues.renderInitialGroups(items,options);
  }
  enqueueSource(generation,source,ordered=false) {
    return this.enqueue(generation,false,false,undefined,ordered?{ordered}:{sources:new Set([source])});
  }
  enqueueOrdered() {
    return this.enqueue(this.generation,false,false,undefined,{ordered:true});
  }
  enqueue(generation=this.generation,force=false,systemOnly=false,startup,{sources,ordered=false,initial=!!startup,selected}={}) {
    if(generation!==this.generation)return Promise.resolve();
    if(this.initialRenderDepth&&!initial)
      this.panel.homey.app.runtime.native.valueQueue?.prioritize(this.panel.nativeId);
    if(!systemOnly&&sources&&this.overviewReplay?.generation===generation) {
      const replay=this.overviewReplay;
      for(const source of sources)if(replay.sources.has(source))replay.pending.add(source);
      if(replay.pending.size)this.panel.homey.app.runtime.native.valueQueue?.prioritize(this.panel.nativeId);
    }
    const mergeable=!force&&!startup&&!ordered&&!initial;
    const pending=this.pendingRender;
    if(mergeable && pending) {
      pending.systemOnly &&= systemOnly;
      if(pending.sources && sources) for(const source of sources)pending.sources.add(source);
      else pending.sources=undefined;
      this.coalesced++;
      return pending.promise;
    }
    const work={systemOnly,sources};
    if(mergeable)this.pendingRender=work;
    const next=this.queue.catch(()=>{}).then(()=>{
      if(this.pendingRender===work)this.pendingRender=null;
      if(generation!==this.generation || this.panel.deleted || this.panel.disabled)return;
      return this.render(force,work.systemOnly,startup,work.sources,false,initial,selected);
    });
    work.promise=next;
    this.queue=next;
    this.queueDepth++;
    next.then(()=>this.queueDepth--,error=>{
      this.queueDepth--;
      this.panel.homey?.app?.runtime?.diagnostics?.error('panel-render',error);
      this.panel.error(error);
    });
    return next;
  }
  /** Formats a bound display item using the current source value. */
  formatItem(item,reading) {
    return formatBoundItem(this.panel,this.values,item,reading);
  }
  /** Reads the requested bindings through the startup source reader. */
  readStartupSources(values,devices) {
    return readStartupSources(this.panel.homey.app,values,this.values,devices);
  }
  selectBindings(design,sources) {
    if(!sources)return {values:design.values,switches:design.switches||[]};
    if(this.bindingIndex?.design!==design){
      const index=(rows,dependenciesFor)=>{
        const bySource=new Map();
        for(const [position,row] of rows.entries()){
          for(const source of new Set(dependenciesFor(row))){
            if(!bySource.has(source))bySource.set(source,[]);
            bySource.get(source).push({position,row});
          }
        }
        return bySource;
      };
      this.bindingIndex={design,values:index(design.values,row=>row.carLabel||row.source.startsWith('studio-car|remaining:')?[row.source,...bindingSources(row)]:bindingSources(row)),switches:index(design.switches||[],row=>[row.source])};
    }
    const select=bySource=>[...new Set([...sources].flatMap(source=>bySource.get(source)||[]))]
      .sort((left,right)=>left.position-right.position).map(({row})=>row);
    return {values:select(this.bindingIndex.values),switches:select(this.bindingIndex.switches)};
  }

  /** Renders the selected bindings and sends them through the panel client. */
  async renderNative(snapshot, force, current, systemOnly, startup, sources, energyOnly=false, overviewOnly=false, initial=false, selected=this.selectBindings(snapshot.native,sources),prepared=false) {
    const {panel} = this;
    const applied = snapshot.native;
    const client = panel.homey.app.runtime.native;
    const pageNumber = startup ? startup[8] : panel.page - 1;
    const pages = prepared?undefined:snapshot.state?.panels.find(p=>p.id===panel.getData().id)?.pages?.filter(page=>page.enabled);
    const screen = pages&&snapshot.state.screens?.find(s=>s.id===pages[pageNumber-1]?.screen);
    const visibleSources = snapshot.sourcesByScreen?.get(screen?.id) ??
      new Set(DisplayModel.elements(snapshot.state,screen).map(element=>element.nativeMedia?.source || element.source));
    const energySubscription=this.energySubscription;
    const managedEnergy=source=>source===DevicePages.gridPowerSource?energySubscription?.grid:isBatterySource(source)&&energySubscription?.battery;
    const eligible = selected.values.filter(binding=>!binding.mediaArt&&!binding.panelLocal&&!binding.peerId&&DisplayModel.sourceController(binding.source)!=='Home Assistant'&&
      (!overviewOnly||DevicePages.isOverviewStatusBinding(binding))&&
      (!systemOnly||isSystemValue(binding))&&(energyOnly||startup||!managedEnergy(binding.source)));
    const clocks = [], statuses = [], energy = [], visible = [], other = [];
    for (const binding of eligible) {
      if (isClock(binding)) clocks.push(binding);
      else if (DevicePages.isOverviewStatusBinding(binding)) statuses.push(binding);
      else if (isEnergyValue(binding)) energy.push(binding);
      else if (prepared||visibleSources.has(binding.source)||binding.lampColor||binding.devicePage) visible.push(binding);
      else if (!startup) other.push(binding);
    }
    const values = [...clocks,...statuses,...energy,...visible,...other];
    // Let live overview changes take a turn between individual replay writes.
    // Both paths share the same render and HTTP queues to preserve write order.
    const replay=!sources&&!systemOnly&&statuses.length?{
      generation:this.generation,sources:new Set(statuses.map(binding=>binding.source)),pending:new Set(),
    }:undefined;
    if(replay)this.overviewReplay=replay;
    let initialReads;
    if (startup&&!prepared) {
      const primed=this.initialValues.primedFor(applied.token);
      initialReads=this.readStartupSources(values,primed?.devices);
    }
    if (force) {
      if (systemOnly) for (const {id} of eligible) this.nativeSent.delete(`value:${id}`);
      else this.nativeSent.clear();
    }
    const supportsScrolling=Number(/^0\.3\.(\d+)$/.exec(panel.firmwareVersion||panel.getSetting?.('firmware')||'')?.[1])>=DevicePages.AUDIO_SCROLL_BUILD;
    const firmware=panel.firmwareVersion||panel.getSetting?.('firmware');
    const batch=client.valueQueue&&supportsValueBatches(firmware)&&/^(?!00000000)[a-f0-9]{8}$/.test(applied.token||'');
    const batchDesign=batch?{firmware,token:applied.token}:undefined;
    const pendingWrites=[];
    const send = async (binding,text,audioLabel) => {
      const maxBytes=(supportsScrolling&&audioLabel)||binding.dayBars?DevicePages.AUDIO_SCROLL_BYTES:48;
      if(audioLabel)text=mediaLabel(text,maxBytes)||'—';
      const key = `value:${binding.id}`;
      if (this.nativeSent.get(key) === text) return;
      try {
        if(batch) {
          const first=initial&&!prepared&&this.claimInitialValueWindow(applied.token);
          initial=false;
          if(await client.value(panel.nativeId,binding.id,text,maxBytes,batchDesign,first)===false)return;
        } else if(maxBytes===48)await client.value(panel.nativeId,binding.id,text);
        else await client.value(panel.nativeId,binding.id,text,maxBytes);
        if (!current()) return;
        this.nativeSent.set(key,text);
      } catch (error) {
        if (current()) panel.error(error);
      }
    };
    const write=(binding,text,audioLabel)=>{
      const job=send(binding,text,audioLabel);
      if(!batch)return job;
      pendingWrites.push(job);
      if(pendingWrites.length>=100)return Promise.all(pendingWrites.splice(0));
    };
    const flushOverview=()=>{
      if(!replay?.pending.size||!panel.nativeDesignReady||panel.startupSyncPending)return;
      const pending=replay.pending;
      replay.pending=new Set();
      return this.renderNative(snapshot,false,current,false,undefined,pending,false,true);
    };
    const readValue=async source=>{
      let cap=this.values.get(source);
      const pending=initialReads?.get(source);
      if (pending) {
        const fresh = await pending.read;
        if (!current()) return undefined;
        cap=this.values.get(source);
        if (cap === pending.before && fresh?.value != null) {
          cap=this.setValue(source,fresh);
        }
      }
      return cap;
    };
    for (const binding of values) {
      if(replay?.pending.size)await flushOverview();
      if (!current()) return;
      const dependencies=binding.carGoal?[binding.carGoal]:DevicePages.derivedSources(binding.source);
      if(initialReads)await Promise.all(dependencies.map(readValue));
      if(isMediaGroupSource(binding.source)&&!this.values.has(binding.source))continue;
      const choice=binding.carLabel&&this.values.get(binding.source)?.value;
      const cap=binding.carLabel?{value:choice&&choice!==binding.carLabel?choice:
        DevicePages.car.targetCaption(binding,this.values.get(binding.carGoal)?.value)}:
        binding.source.startsWith('studio-car|')?require('./StudioCar')(binding.source,source=>this.values.get(source),panel.homey):
        DevicePages.derivedReading(binding.source,source=>this.values.get(source))||this.values.get(binding.source);
      const referenceSource=binding.valueMedia?.meter?.reference;
      const reference=referenceSource ? initialReads?await readValue(referenceSource):this.values.get(referenceSource) : undefined;
      if (!current()) return;
      // A newly placed design may reuse a field that still holds text from the previous design.
      // Initialize energy fields before the first live Energy reading.
      if (!cap && isPolledSource(binding.source) && !isEnergyValue(binding)) continue;
      if (startup && !binding.dynamic && cap?.value == null && !isEnergyValue(binding)) continue;
      let liveLamp;
      if(binding.lampColor){
        const extras=await Promise.all(Object.entries(binding.lampColor).map(async ([name,source])=>
          [name,(initialReads?await readValue(source):this.values.get(source))?.value]));
        if(!current())return;
        liveLamp=lampColor(cap?.value,Object.fromEntries(extras));
      }
      if(binding.dynamic?.selector||binding.dynamic?.remember)recentValues(panel.homey).remember(binding.source,cap?.value);
      const preview=binding.dynamic?.selector&&this.switchIcons?.get(binding.source);
      const displayed=preview && preview.design===applied ? preview.on : cap?.value;
      const mapped=binding.dynamic?dynamicValue(binding.dynamic,displayed):null;
      const formatted = mapped??(binding.lampColor ? liveLamp : binding.lampReading ? DevicePages.lampReadingText(binding.lampReading,cap?.value,binding.source) : binding.trendChart ? ValueLayouts.trendSeries(cap) : binding.valueMedia ? ValueLayouts.bindingValue(binding.valueMedia,cap,reference) : binding.weather ? WeatherTemplates.condition(cap?.value) : binding.dayBars ? cap?.value : binding.raw ? (DisplayModel.iconValueKey(cap?.value) || '—') :
        binding.measurement ? measureValue(binding.measurement, cap, cap?.value, Configuration.dateTime(panel.homey)).text :
        this.formatItem(binding.item,cap));
      const audioLabel=binding.raw&&this.media?.isLabelSource(binding.source);
      const rendered=audioLabel?cap?.value:formatted;
      const blank=!binding.raw&&Waste.isSource(binding.source)&&!cap?.value;
      const text = blank ? '\u00a0' : String(rendered || (rendered === 0 ? 0 : '—'));
      await write(binding,text,audioLabel);
    }
    if(pendingWrites.length)await Promise.all(pendingWrites);
    if (systemOnly || startup || energyOnly || overviewOnly) return;
    for (const entry of selected.switches) {
      if (!current()) return;
      const connector = Math.floor(entry.index/2), side = entry.index%2 ? 'right' : 'left';
      const key = `${side}_${connector}_${entry.page}`;
      if(panel.missingSwitches?.has(entry.source) && !panel.stateOverrides.has(key))continue;
      const on = panel.stateOverrides.has(key) ? panel.stateOverrides.get(key) : this.values.get(entry.source)?.value;
      if (typeof on !== 'boolean') continue;
      const previous = panel.buttonValues.get(key);
      if (this.nativeSent.get(key) !== on) {
        try { await client.button(panel.nativeId,entry.page,entry.index,on); }
        catch (error) {
          if(current()){
            if(panel.recoveringSwitches?.has(entry.source))panel.missingSwitches?.add(entry.source);
            panel.error(error);
          }
          continue;
        }
        if (!current()) return;
        this.nativeSent.set(key,on);
      }
      panel.buttonValues.set(key,on);
      if (previous !== undefined && previous !== on)
        await panel.homey.app.runtime.flows.state(panel,side,connector,entry.page,on);
      if (entry.page === panel.page-1) await panel.safeSetCapabilityValue(`${side}_button.connector${connector}`,on);
    }
  }
  async render(force=false,systemOnly=false,startup,sources,energyOnly=false,initial=false,selection) {
    const {panel} = this, generation = this.generation;
    const id = panel.getData().id, studio = panel.homey.app.studio;
    const snapshot = AppliedDesigns.runtime(panel.homey.settings)[id];
    if ((!startup && !systemOnly && !this.compiled) || !snapshot?.native || !studio.canUpload(id)) return;
    const current = () => generation === this.generation && !panel.stopped &&
      AppliedDesigns.runtime(panel.homey.settings)[id]?.native?.token===snapshot.native.token &&
      (startup ? panel.switchSyncState?.subarray(0,9).equals(startup.subarray(0,9)) &&
        snapshot.native.token === startup.subarray(4,8).toString('hex') &&
        !studio.uploading?.has(id) : panel.nativeDesignReady && !panel.startupSyncPending);
    if (!current()) return;
    if(selection?.design && selection.design!==snapshot.native)return;
    const selected=selection||this.selectBindings(snapshot.native,sources);
    const localClock=panelClock.hasPanelClock(snapshot.native,panel.firmwareVersion);
    if(localClock)selected.values=selected.values.filter(binding=>!SystemValues.isPanelTimeSource(binding.source));
    if(!selected.values.length&&!selected.switches.length)return;
    const ids=SystemValues.selectedIds(selected.values.filter(binding=>!binding.panelLocal),sources);
    if(ids.size){
      for(const capability of SystemValues.capabilities(Configuration.dateTime(panel.homey),panel.ip,new Date(),panel.diagnostics?.(),ids))
        this.setValue(SystemValues.id+'|'+capability.id,capability);
    }
    if(sources||systemOnly)return this.renderNative(snapshot,force,current,systemOnly,startup,sources,energyOnly,false,false,selected);
    try { await this.renderNative(snapshot,force,current,systemOnly,startup,sources,energyOnly,false,initial,selected,!!selection); }
    finally { this.overviewReplay=undefined; }
  }

}
module.exports=StudioBindings;
