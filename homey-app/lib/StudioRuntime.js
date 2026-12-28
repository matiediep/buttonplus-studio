'use strict';

const StudioHomeyApi = require('./StudioHomeyApi');
const Studio = require('./Studio');
const StudioFlows = require('./StudioFlows');
const {randomBytes,randomUUID}=require('node:crypto');
const StudioPanelConnection=require('./features/panel-connection/StudioPanelConnection');
const StudioDiagnostics = require('./StudioDiagnostics');
const StudioInsights = require('./StudioInsights');
const StudioPanelDiscovery = require('./StudioPanelDiscovery');
const StudioDiagnosticLog = require('./StudioDiagnosticLog');
const AppliedDesigns = require('./StudioAppliedDesigns');
const {getHeapStatistics}=require('node:v8');
const workerClosed=require('node:diagnostics_channel').channel('buttonplus.homey.rasterizer.closed');
const {hasPanelClock}=require('./native/panel-clock');
// Coalesce bursts of editor and inventory work, leaving the panel input guard in charge.
const EDITOR_CLEANUP_DELAY=5000;
const PRESSURE_CLEANUP_DELAY=1000;
const HEAP_PRESSURE=48*1024*1024;
const MEMORY_CLEANUP_INTERVAL=10000;
const TRANSFER_CLEANUP_INTERVAL=2000;
const BACKGROUND_INTERVAL=10000;
const BACKGROUND_COOLDOWN=30000;
const NATIVE_TRIM_INTERVAL=60000;
const BACKGROUND_GROWTH=4*1024*1024;
const SLOW_GROWTH_INTERVAL=120000;
const MIN_RELEASE=1024*1024;
const INPUT_QUIET_PERIOD=1500;
const INCIDENT_STARTUP_DELAY=60000;


function traceMemory(diagnostics,phase) {
  if (!diagnostics?.enabled) return;
  const {used_heap_size, total_physical_size, external_memory, malloced_memory}=getHeapStatistics();
  diagnostics.record('runtime-memory-phase',{
    phase, heapUsed:used_heap_size, heapPhysical:total_physical_size,
    external:external_memory, v8Malloc:malloced_memory,
  });
}

// Measures pressure from physical V8 heap pages and externally allocated memory.
function hasHeapPressure({total_physical_size,external_memory}) {
  return total_physical_size+external_memory>=HEAP_PRESSURE;
}

/** Compare the same physical pages and external allocations before and after idle work. */
function footprint() {
  const {total_physical_size,external_memory}=getHeapStatistics();
  return total_physical_size+external_memory;
}

/** Keep one low-frequency check per runtime. A stable working set needs no collection. */
function monitorBackground(runtime) {
  runtime.cleanedBytes=footprint();
  if(runtime.backgroundCheck||runtime.closed)return;
  runtime.backgroundCheck=setInterval(()=>{
    if(runtime.closed||runtime.editorCleanupUnavailable||runtime.memoryCollecting||runtime.editorCleanupTimer||
       performance.now()-runtime.lastMemoryCleanup<BACKGROUND_COOLDOWN||!runtime.memoryCleanupIdle())return;
    const elapsed=performance.now()-runtime.lastMemoryCleanup;
    const growth=footprint()-runtime.cleanedBytes;
    const slow=elapsed>=SLOW_GROWTH_INTERVAL;
    if(growth>=(slow?BACKGROUND_GROWTH/2:BACKGROUND_GROWTH)&&(!runtime.lowYield||slow)){
      void runtime.collectEditorGarbage('background');
    }else if(!runtime.nativeTrimUnavailable&&performance.now()-(runtime.lastNativeTrim??runtime.lastMemoryCleanup)>=NATIVE_TRIM_INTERVAL){
      // Native allocator pages can remain resident even when the JavaScript heap is stable.
      runtime.trimIdleNativeMemory();
    }
  },BACKGROUND_INTERVAL);
  runtime.backgroundCheck.unref();
}

class StudioRuntime {
  constructor(app) {
    this.app=app;this.homey=app.homey;this.panels=new Map();this.queues=new Map();
    this.panelConnection=new StudioPanelConnection({
      settings:this.homey.settings,
      getStudio:()=>app.studio,
      getAddress:()=>this.localAddress,
      acceptsAction:id=>[...this.panels.values()].some(panel=>panel.nativeId===id),
      receivePanel:(...args)=>this.dispatchPanelMessage(...args),
      onError:(subsystem,error)=>this.diagnostics.error(subsystem,error),
      onPairFinished:()=>this.scheduleEditorCleanup(),
    });
    this.incidentStartAt=performance.now()+INCIDENT_STARTUP_DELAY;
    let logKey;
    const log=new StudioDiagnosticLog({
      file:'/userdata/studio-diagnostics.log',
      key:()=>{
        if(logKey)return logKey;
        const stored=this.homey.settings.get('studioDiagnosticsKey');
        if(stored)return logKey=Buffer.from(stored,'hex');
        const generated=randomBytes(32);
        this.homey.settings.set('studioDiagnosticsKey',generated.toString('hex'));
        return logKey=generated;
      },
      loadLegacy:()=>this.homey.settings.get('studioDiagnostics'),
      clearLegacy:()=>this.homey.settings.unset('studioDiagnostics'),
    });
    const insights=this.homey.insights&&new StudioInsights(this.homey.insights,error=>this.diagnostics.error('homey-insights',error));
    this.diagnostics=new StudioDiagnostics({
      sampleHistory:insights?sample=>insights.sample(sample):undefined,
      app:{controller:'homey',version:app.homey.manifest?.version||require('../package.json').version,
        homeyVersion:app.homey.version, platformVersion:app.homey.platformVersion, node:process.version},
      log,
      onStorageError:()=>app.error('Studio-diagnostiek kon niet worden opgeslagen of gelezen.'),
      metrics:()=>({
        editorRequests:this.editorRequests||0, placementMemoryPending:!!this.placementMemoryPending,
        deploymentResultBytes:[...(app.studio?.deploymentJobs?.values()||[])].reduce((bytes,job)=>bytes+(job.storedResult?.bufferBytes||0),0),
        visibleArtworkChecks:[...this.panels.values()].reduce((sum,panel)=>sum+(panel.bindings?.artwork?.checks||0),0),
        homeyDeviceInventoryReads:app.api?.deviceInventoryReads||0,
        homeyBatteryDevices:app.studio?.energyLive?.batteryCount()||0,
        panels:this.panels.size, mqttLibraryLoaded:!!require.cache[require.resolve('mqtt')],
        mqttClients:this.mqtt?.clients.size||0,
        mqttConnected:[...(this.mqtt?.clients.values()||[])].filter(client=>client.connected).length,
        mqttSubscriptions:this.mqtt?.subscriptions.size||0, panelRepliesPending:this.native?.pending.size||0,
        incomingPanelQueues:this.queues.size,
        renderQueueDepth:[...this.panels.values()].reduce((sum,panel)=>sum+(panel.bindings?.queueDepth||0),0),
        renderUpdatesCoalesced:[...this.panels.values()].reduce((sum,panel)=>sum+(panel.bindings?.coalesced||0),0),
        panelWeatherReads:[...this.panels.values()].reduce((sum,panel)=>sum+(panel.bindings?.weather.pending.size||0),0),
        radarRequests:this.app.studio?.weather.radar.pending.size||0,
        roomCapabilityListeners:[...(app.api?.watches?.values()||[])].reduce((count,watch)=>count+(watch.roomListeners||0),0),
        rasterizer:require.cache[require.resolve('./native/SvgRasterizer')]?.exports.lastBackend,
      }),
    });
    this.memoryWarning=data=>this.onMemoryWarning(data);
    this.cpuWarning=data=>{if(this.diagnostics.enabled){
      this.diagnostics.record('homey-cpu-warning',{count:data?.count,limit:data?.limit});
      this.diagnostics.sample();
    }};
  }
  async start() {
    const {app,homey}=this;
    if(homey.settings.get('logEnabled')===true)this.diagnostics.enable({startup:true});
    // Coalesce image work with editor cleanup, including failed renders and background media.
    this.onRasterizerClosed=backend=>{
      this.scheduleEditorCleanup();
      this.diagnostics.limited('rasterizer-closed','worker',{backend});
    };
    workerClosed.subscribe(this.onRasterizerClosed);
    homey.on('memwarn',this.memoryWarning);
    homey.on('cpuwarn',this.cpuWarning);
    app.studio=new Studio(app);
    await require('./StudioImageStore').migrate(homey.settings,async()=>{
      await new Promise(resolve=>setImmediate(resolve));
      await this.collectEditorGarbage('image-storage');
    });
    app.studio.designs.migrateDraft();
    AppliedDesigns.runtime(homey.settings);
    const discovery=homey.discovery?.getStrategy('buttonplus-mac');
    if(discovery)this.discovery=new StudioPanelDiscovery(discovery,this.panels,error=>app.error(error));
    app.studio.weather.radar.observe=(event,provider,detail)=>this.diagnostics.limited(event,provider,detail);
    app.api=new StudioHomeyApi(homey,error=>app.error(error));
    const settingKeys=homey.settings.getKeys();
    for(const key of ['studioMqttTopics','studioIncidents','studioIncidentMqttTimes']){
      if(settingKeys.includes(key))homey.settings.unset(key);
    }
    this.panelConnection.initializeClient();
    const address=String(await homey.cloud.getLocalAddress()).split(':')[0];
    if(!require('node:net').isIP(address))throw new Error('Homey heeft geen lokaal IP-adres.');
    // The hub survives an app reinstall. Panel and peer grants still belong to this installation.
    this.homeyId=await homey.cloud.getHomeyId();
    this.localAddress=address;this.controllerId=homey.settings.get('studioControllerId')||randomUUID();homey.settings.set('studioControllerId',this.controllerId);
    this.configureMqtt();
    app.studio.syncIncidentSources();
    await this.panelConnection.startPairedPanels();
    this.settingsListener=key=>{
      if(key===AppliedDesigns.key)AppliedDesigns.invalidate(homey.settings);
      if(key==='studioState'||key===AppliedDesigns.key)app.studio.sync.invalidate();
      if(key==='studioState')app.studio.syncIncidentSources();
      if(key==='logEnabled')this.setDiagnostics(homey.settings.get(key)===true);
      if(key==='brokerConfigurationItems') {
        this.configureMqtt();
      }
    };
    homey.settings.on('set',this.settingsListener);
    this.settingsUnsetListener=key=>{
      if(key===AppliedDesigns.key)AppliedDesigns.invalidate(homey.settings);
      if(key==='studioState'||key===AppliedDesigns.key)app.studio.sync.invalidate();
      if(key==='studioState')app.studio.syncIncidentSources();
      if(key==='brokerConfigurationItems')this.configureMqtt();
    };
    homey.settings.on('unset',this.settingsUnsetListener);
    this.flows=new StudioFlows(app);this.flows.register();
    if(homey.settings.get('studioFirmwareReleases')?.token)app.studio.firmwareReleases.start();
    this.standbyClock=setInterval(()=>void this.refreshStandbyClocks(),3600000);
    this.standbyClock.unref();
    // Discard migration and discovery temporaries once initial panel traffic has settled.
    this.scheduleEditorCleanup();
  }
  get bridge(){
    if(!this.desktopBridge){
      const StudioDesktopBridge=require('./StudioDesktopBridge');
      this.desktopBridge=new StudioDesktopBridge(this.app.studio,{address:this.localAddress});
    }
    return this.desktopBridge;
  }
  async refreshStandbyClocks() {
    if(this.closed)return;
    const applied=AppliedDesigns.runtime(this.homey.settings);
    const panels=[...this.panels.values()].filter(panel=>!panel.stopped&&!panel.disabled&&!panel.repairing&&
      panel.getAvailable?.()!==false&&!this.app.studio.uploading?.has(panel.getData().id)&&
      !hasPanelClock(applied[panel.getData().id]?.native,panel.firmwareVersion));
    if(!panels.length)return;
    const date=new Date(),timeZone=this.homey.clock?.getTimezone()||'UTC';
    await Promise.all(panels.map(panel=>this.native.syncStandbyClock(panel.nativeId,panel.firmwareVersion,date,timeZone)
      .catch(error=>this.diagnostics.error('panel-standby-clock',error))));
  }
  memoryCleanupIdle(preparingPanel) {
    const {studio}=this.app;
    const preparing=preparingPanel!==undefined&&studio.busy&&
      studio.uploading?.size===1&&studio.uploading.has(preparingPanel);
    return !this.closed&&!this.editorRequests&&!this.queues.size&&
      (preparing||!studio.busy&&!studio.uploading?.size)&&!studio.pairingPanels?.size&&
      !['uploading','running'].includes(studio.firmwareService?.job?.status)&&!this.app.v8Profiler?.token&&
      performance.now()-(this.lastPanelInput??-Infinity)>=INPUT_QUIET_PERIOD;
  }
  onMemoryWarning(data) {
    this.memoryPressurePending=true;
    this.scheduleEditorCleanup(0);
    if(this.diagnostics.enabled){
      this.diagnostics.record('homey-memory-warning',{count:data?.count,limit:data?.limit});
      this.diagnostics.sample();
    }
  }
  /** Exposes the existing native client to transport consumers. */
  get native() {return this.panelConnection.native;}
  /** Exposes the current HTTP transport without creating a new one. */
  get httpPanels() {return this.panelConnection.httpPanels;}
  /** Keeps the existing transport entry point available to Studio and its integrations. */
  panelHttp() {return this.panelConnection.panelHttp();}
  /** Forwards the Homey callback route to the panel connection. */
  panelHttpCallback(id,body) {return this.panelConnection.panelHttpCallback(id,body);}
  /** Forwards Studio's pairing, Wi-Fi and diagnostics requests. */
  panelTransport(request) {return this.panelConnection.panelTransport(request);}
  /** Forwards pairing with the caller's existing identity check. */
  async pairPanel(address,code,verify,options) {
    return this.panelConnection.pairPanel(address,code,verify,options);
  }
  /** Forwards outgoing native messages to the panel connection. */
  publishPanel(topic,bytes,frames=false) {
    return this.panelConnection.publishPanel(topic,bytes,frames);
  }
  externalMqtt() {
    if (this.mqtt) return this.mqtt;
    const StudioMqtt=require('./StudioMqtt');
    const mqtt=new StudioMqtt(()=>{},(error,connection='mqtt-external')=>{
      this.diagnostics.error(connection,error);
      this.app.error(error);
    });
    mqtt.observe=(event,connection)=>this.diagnostics.limited(event,connection);
    mqtt.observeTraffic=(direction,bytes)=>this.diagnostics.mqtt(direction,bytes);
    mqtt.configure(this.app.brokerItems || []);
    this.mqtt=mqtt;
    return mqtt;
  }
  configureMqtt() {
    const stored=this.homey.settings.get('brokerConfigurationItems')||[];
    const external=stored.filter(b=>typeof b?.brokerid==='string'&&b.brokerid.toLowerCase()!=='homey'&&!b.protected);
    if(external.length!==stored.length)this.homey.settings.set('brokerConfigurationItems',external);
    this.app.brokerItems=external;
    this.mqtt?.configure(external);
  }
  setDiagnostics(enabled) {
    if(enabled)this.diagnostics.enable();
    else this.diagnostics.stop('diagnostics-disabled');
  }
  async attach(panel) { this.panels.set(panel.getData().id,panel);this.discovery?.attach(panel); }
  /** Runs editor work and schedules cleanup after the last request settles. */
  async editorWork(work) {
    clearTimeout(this.editorCleanupTimer);
    this.editorCleanupTimer=undefined;
    this.editorRequests=(this.editorRequests||0)+1;
    try { return await work(); }
    finally {
      if(--this.editorRequests===0){
        const canExpedite=performance.now()-(this.lastMemoryCleanup??-Infinity)>=MEMORY_CLEANUP_INTERVAL;
        const delay=canExpedite&&hasHeapPressure(getHeapStatistics())?PRESSURE_CLEANUP_DELAY:undefined;
        this.scheduleEditorCleanup(delay);
      }
    }
  }
  /** Release placement data on the next idle turn after response serialization. */
  schedulePlacementCleanup() {
    this.placementMemoryPending=true;
    this.scheduleEditorCleanup(0);
  }
  preparePlacementMemory(id, heap) {
    return this.placementMemoryCheckpoint(id,'placement-preparation',heap);
  }
  /** Reclaims memory at a placement checkpoint when pressure and timing permit. */
  placementMemoryCheckpoint(id, reason, heap=getHeapStatistics()) {
    const interval=reason==='placement-preparation'?MEMORY_CLEANUP_INTERVAL:TRANSFER_CLEANUP_INTERVAL;
    traceMemory(this.diagnostics,reason);
    if(reason!=='placement-after-upload'&&!this.memoryPressurePending&&
        (!hasHeapPressure(heap)||
         performance.now()-(this.lastMemoryCleanup??-Infinity)<interval))return;
    return this.collectEditorGarbage(reason,id);
  }
  /** Coalesce requests, delaying retries while input or panel work is active. */
  scheduleEditorCleanup(delay=this.placementMemoryPending||this.memoryPressurePending?PRESSURE_CLEANUP_DELAY:EDITOR_CLEANUP_DELAY) {
    if(this.closed||this.editorRequests||this.editorCleanupUnavailable||this.app.v8Profiler?.token)return;
    const at=performance.now()+delay;
    if(this.editorCleanupTimer&&this.editorCleanupAt<=at)return;
    clearTimeout(this.editorCleanupTimer);
    this.editorCleanupAt=at;
    this.editorCleanupTimer=setTimeout(()=>{
      this.editorCleanupTimer=undefined;
      if(this.memoryCollecting||!this.memoryCleanupIdle()){
        this.scheduleEditorCleanup(delay||PRESSURE_CLEANUP_DELAY);
        return;
      }
      void this.collectEditorGarbage(this.memoryPressurePending?'memory-warning':this.placementMemoryPending?'placement':'editor');
    },delay);
    this.editorCleanupTimer.unref();
  }
  async collectEditorGarbage(reason,preparingPanel) {
    if(this.memoryCollecting||this.editorCleanupUnavailable||!this.memoryCleanupIdle(preparingPanel))return;
    clearTimeout(this.editorCleanupTimer);
    this.editorCleanupTimer=undefined;
    this.memoryCollecting=true;
    this.lastMemoryCleanup=performance.now();
    const {total_physical_size:physicalBefore,external_memory:externalBefore}=getHeapStatistics();
    let session;
    try {
      traceMemory(this.diagnostics,'collection-start');
      const {Session}=require('node:inspector/promises');
      session=new Session();
      session.connect();
      await session.post('HeapProfiler.collectGarbage');
      traceMemory(this.diagnostics,'collection-finish');
      const physicalAfter=getHeapStatistics().total_physical_size;
      const released=this.trimIdleNativeMemory(preparingPanel);
      if (released.nativeTrim!==undefined || this.nativeTrimUnavailable) {
        this.memoryPressurePending=false;
        this.placementMemoryPending=false;
      }
      monitorBackground(this);
      // Back off only discretionary collections when little memory was recovered.
      this.lowYield=reason==='background'&&physicalBefore+externalBefore-this.cleanedBytes<MIN_RELEASE;
      this.diagnostics.record('editor-memory-released',{reason,physicalBefore,physicalAfter,elapsedMs:Math.round(performance.now()-this.lastMemoryCleanup),...released});
    } catch(error) {
      this.editorCleanupUnavailable=true;
      this.diagnostics.error('editor-memory-release',error);
    } finally {
      session?.disconnect();
      this.memoryCollecting=false;
      if(this.memoryPressurePending||this.placementMemoryPending)this.scheduleEditorCleanup(PRESSURE_CLEANUP_DELAY);
    }
  }
  trimIdleNativeMemory(preparingPanel) {
    if (!this.memoryCleanupIdle(preparingPanel) || this.nativeTrimUnavailable) return {};
    if (process.platform !== 'linux' || !['arm64','x64'].includes(process.arch)) {
      this.nativeTrimUnavailable=true;
      return {};
    }
    try {
      const {heapTrim}=require('@photostructure/heap-trim');
      const started=performance.now();
      traceMemory(this.diagnostics,'allocator-trim-start');
      const nativeTrim=heapTrim();
      this.lastNativeTrim=started;
      traceMemory(this.diagnostics,'allocator-trim-finish');
      return {nativeTrim,nativeTrimMs:Math.round(performance.now()-started)};
    } catch (error) {
      this.nativeTrimUnavailable=true;
      this.diagnostics.error('native-memory-trim',error);
      return {};
    }
  }
  detach(panel) { this.discovery?.detach(panel);if(this.panels.get(panel.getData().id)===panel)this.panels.delete(panel.getData().id); }
  /** Forwards incoming messages to the protocol client and device dispatcher. */
  receive(name,data,retained) {
    return this.panelConnection.receive(name,data,retained);
  }
  /** Preserves per-device event order and immediate release notifications. */
  dispatchPanelMessage(nativeId,path,data,retained) {
    const panel=[...this.panels.values()].find(device=>device.nativeId===nativeId);
    if(!panel)return;
    const message={id:panel.getData().id,path,data,retained};
    panel.observeSwitchSyncAvailability?.(message);
    if (message.path==='core/switch-sync/state') return panel.receive(message);
    if (panel.observeNativeInput?.(message) === false) return;
    if(message.path==='core/button/input')this.lastPanelInput=performance.now();
    const previous=this.queues.get(message.id)||Promise.resolve();
    const next=previous.catch(()=>{}).then(()=>{
      if (this.panels.get(message.id) === panel) return panel.receive(message);
    });
    this.queues.set(message.id,next);
    return next.finally(()=>{if(this.queues.get(message.id)===next)this.queues.delete(message.id);});
  }
  /** Stops Studio services before releasing shared Homey resources. */
  async close() {
    if(this.closed)return;this.closed=true;
    for(const job of this.app.studio?.deploymentJobs?.values()||[])job.storedResult?.close();
    this.app.studio?.backupService?.close();
    this.app.studio?.releaseService?.close();
    this.app.studio?.incidentPages?.close();
    this.app.studio?.energyLive?.close();
    if(this.onRasterizerClosed)workerClosed.unsubscribe(this.onRasterizerClosed);
    clearTimeout(this.editorCleanupTimer);
    clearInterval(this.standbyClock);
    clearInterval(this.backgroundCheck);
    this.homey.removeListener('memwarn',this.memoryWarning);
    this.homey.removeListener('cpuwarn',this.cpuWarning);
    if(this.settingsListener)this.homey.settings.removeListener('set',this.settingsListener);
    if(this.settingsUnsetListener)this.homey.settings.removeListener('unset',this.settingsUnsetListener);
    AppliedDesigns.invalidate(this.homey.settings);
    await Promise.allSettled([...this.panels.values()].map(panel=>panel.onUninit()));
    this.discovery?.close();
    await this.panelConnection.close();
    await this.mqtt?.close();
    await this.app.api?.destroy?.();
  }
}
module.exports=StudioRuntime;
