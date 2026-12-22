'use strict';

const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {isHueSource,usesHue,hueClock}=require('../../hue-lights.cjs');
const StarterDesign=require('../../../vendor/studio/settings/starter-design');
const StudioLanguage=require('../../../vendor/studio/settings/studio-language');
const DevicePages=require('../../../vendor/studio/settings/device-pages');
const Archive=require('../../../vendor/studio/lib/native/ConfigurationArchive');
const {hasClockRecord}=require('../../../vendor/studio/lib/native/panel-clock');
const Display=require('../../../vendor/studio/settings/display-model');
const SystemValues=require('../../../vendor/studio/settings/system-values');
const {restoreNtpServer}=require('../../../vendor/studio/lib/StudioConfiguration');
const OpenMeteo=require('../../../vendor/studio/lib/OpenMeteo');
const WeatherTemplates=require('../../../vendor/studio/settings/weather-templates');
const MqttModel=require('../../../vendor/studio/settings/mqtt-model');
const ButtonFaces=require('../../../vendor/studio/settings/button-faces');
const IconLibrary=require('../../../vendor/studio/settings/icon-library');
const {bundledFirmware}=require('../../bundled-firmware.cjs');

/** Owns Desktop placement requests, confirmed designs and configuration archive recovery. */
class DesktopPlacement {
  /** Tracks local placement requests for the lifetime of the runtime. */
  constructor(runtime) {
    this.runtime=runtime;
    this.jobs=new Map();
  }

  /** Reads the active profile through the existing Desktop runtime. */
  get data() { return this.runtime.data; }

  /** Starts or reuses the requested placement and records its final status. */
  async start(panelId,operationId,resetDefault=false) {
    const previous=this.jobs.get(operationId);
    if(previous){
      if(previous.panelId!==panelId||previous.resetDefault!==resetDefault)throw new Error('Ongeldige plaatsingsopdracht.');
      return {operationId};
    }
    if(this.runtime.operationBusy||this.runtime.usbBusy||resetDefault&&this.runtime.firmware.busy)throw new Error("Wait for the firmware or USB operation to finish.");
    if([...this.jobs.values()].some(job=>job.panelId===panelId&&job.status==='running'))throw new Error("Wait for deployment to finish.");
    const p=this.data.state.panels.find(p=>p.id===panelId);
    if(!p||resetDefault&&p.demo)throw new Error("Panel not found.");
    if(!p.demo)this.runtime.operationBusy=true;
    if(resetDefault)this.runtime.resettingPanel=panelId;
    for(const [key,job]of this.jobs)if(job.status!=='running'&&this.jobs.size>=8){
      this.jobs.delete(key);
      job.storedResult?.close();
    }
    const job={operationId,panelId,resetDefault,templateIds:DevicePages.templateIdsForPanel(this.data.state,panelId),status:'running',progress:{stage:'preparing'}};this.jobs.set(operationId,job);
    try {
      let result;
      if(p.demo){
        const hardware={info:{firmware:bundledFirmware().version,connectors:[{id:0,type:2},...Array.from({length:p.count},(_,i)=>({id:i+1,type:1}))]}};
        const snapshot=structuredClone(this.data.state);
        const {compileSavedDesign}=require('../../../vendor/studio/lib/native/CompileDesignInWorker');
        result=await compileSavedDesign(snapshot,panelId,hardware);
        this.data.applied[panelId]=this.signature(panelId,snapshot);
      }else{
        result=await this.deployToPanel(this.runtime.panels,panelId,progress=>{job.progress=progress;},resetDefault);
      }
      const current=this.data.state.panels.find(panel=>panel.id===panelId);
      current.dirty=this.data.applied[panelId]!==this.signature(panelId);
      current.lastSave=new Date().toLocaleTimeString('en-GB');
      this.runtime.persist();
      const publication=this.runtime.publication();
      if(!this.runtime.closing){
        const storedResult=require('../../../vendor/studio/lib/StudioDeploymentResult')({state:this.data.state,syncRevision:this.runtime.revision(),status:{panels:publication,publication},
          warnings:p.demo?["Preview compiled. No changes sent to a physical panel."]:result.warnings,
          bytes:result.wire?.length||result.bytes,timings:result.timings});
        Object.assign(job,{status:'succeeded',storedResult});
      }
    }catch(error){Object.assign(job,{status:'failed',error:error.message});}
    finally{
      if(resetDefault)this.runtime.resettingPanel=null;
      if(!p.demo)this.runtime.operationBusy=false;
    }
    return {operationId};
  }

  /** Reads the saved response for an existing placement operation. */
  status(operationId) {
    const job=this.jobs.get(operationId);
    if(!job)throw new Error("Deployment not found.");
    const {storedResult,...status}=job;
    return storedResult ? {...status,result:storedResult.read()} : status;
  }

  /** Returns templates retained by active or pending placement. */
  placedTemplateIds(id) {
    const running=[...(this.jobs?.values()||[])].find(job=>job.panelId===id&&job.status==='running');
    return [...new Set([...DevicePages.templateIdsForPanel(this.data.nativeApplied?.[id]?.state,id),...(running?.templateIds||[])])];
  }
  /** Checks whether the applied design still contains the previous temperature correction. */
  temperaturePlacementPending(id) {
    const offset=SystemValues.temperatureOffset(this.data.hardware.panels[id]?.temperatureOffset);
    return this.data.nativeApplied?.[id]?.values?.some(entry=>
      entry.panelTemperatureOffset!==undefined&&entry.panelTemperatureOffset!==offset)===true;
  }
  /** Checks the observed panel token against the confirmed design. */
  confirmedPlacement(id) {
    if(this.data.state.panels.find(panel=>panel.id===id)?.demo)return Boolean(this.data.applied[id]);
    const token=this.data.nativeApplied?.[id]?.token;
    return !!token&&this.runtime.panels?.live.get(id)?.designToken===token;
  }
  /** Selects the saved templates used by one panel. */
  templatesForPanel(id,state=this.data.state) {
    const ids=DevicePages.templateIdsForPanel(state,id);
    return (state.pageTemplates||[]).filter(template=>ids.has(template.id));
  }
  /** Reports revision labels and placement status from the current profile and panel confirmation. */
  publicationStatus(panel) {
    const {id,demo}=panel;
    const hasApplied=this.confirmedPlacement(id);
    const savedSignature=demo?undefined:this.signature(id);
    const matches=hasApplied&&this.#matchesSavedSignature(id,savedSignature);
    const activeSignature=!demo&&hasApplied?(matches?savedSignature:this.data.applied[id]):undefined;
    const temperaturePlacementPending=this.temperaturePlacementPending(id);
    return {
      savedRevision:savedSignature?.slice(0,12)||null,
      activeRevision:activeSignature?.slice(0,12)||null,
      hasApplied,
      temperaturePlacementPending,
      needsDeploy:!matches||temperaturePlacementPending,
    };
  }
  /** Compares a saved design with its last placed version. */
  matchesPlacement(id) {
    return this.#matchesSavedSignature(id);
  }
  /** Reuses a computed signature when available and accepts compatible older signatures. */
  #matchesSavedSignature(id,savedSignature) {
    const signature=this.data.applied[id];
    if(!signature)return false;
    if(signature===(savedSignature??this.signature(id)))return true;
    const state=this.data.nativeApplied?.[id]?.state;
    return !!state&&signature===this.signature(id,this.data.state,false)&&
      isDeepStrictEqual(this.templatesForPanel(id,state),this.templatesForPanel(id));
  }
  /** Builds the stable signature for a saved or applied design. */
  signature(id,state=this.data.state,includeTemplates=true) {
    const p=structuredClone(state.panels.find(p=>p.id===id));delete p.dirty;delete p.lastSave;
    for(const page of p.pages)delete page.canvasPosition;
    const screens=new Set(p.pages.flatMap(page=>ButtonFaces.pageScreenIds(state,page,true)));
    const modules=new Set(p.pages.flatMap(page=>[...page.modules,...Object.values(page.parkedModules||{})]));
    const pageTemplates=includeTemplates?this.templatesForPanel(id,state):[];
    return createHash('sha256').update(JSON.stringify({panel:p,palette:state.palette,screens:state.screens.filter(s=>screens.has(s.id)),
      modules:state.modules.filter(m=>modules.has(m.id)),...(pageTemplates.length?{pageTemplates}:{})})).digest('hex');
  }

  /** Recovers a verified configuration archive through the existing panel adapter. */
  async recoverConfiguration(adapter,id){
   const record=adapter.data.panels[id];if(!Archive.supported(record.firmware))return false;
   const before=await adapter.native.read(id);
   const archive=await adapter.native.readConfiguration(id);if(!archive)return false;
   if(archive.panelId!==id)throw new Error("Configuration belongs to another panel.");
   const status=await adapter.native.read(id);
   if(before.designToken!==status.designToken)throw new Error("Design changed while reading. Try again.");
   // Homey actions remain visible. Placement is refused until their sources are migrated or Homey is reconnected.
   const incoming=structuredClone(archive.state);incoming.panels[0].id=id;
   restoreNtpServer(incoming.panels,archive.settings?.dateTime);
   const clockFormat={...archive.settings?.dateTime};
   delete clockFormat.ntpServer;
   const dateTime=archive.controller.kind==='desktop'?this.runtime.dateTime(clockFormat):this.runtime.data.dateTime;
   const state=Archive.mergeState(this.runtime.data.state,incoming);
   this.runtime.data.state=state;
   const external=(archive.settings?.brokers||[]).filter(b=>!b.protected&&!['homey','desktop'].includes(b.brokerid));
   for(const broker of external)if(!this.runtime.data.brokers.some(b=>b.brokerid===broker.brokerid))this.runtime.data.brokers.push(broker);
   this.runtime.data.customIcons=archive.customIcons||[];
   IconLibrary.setCustom(this.runtime.data.customIcons);
   if(archive.controller.kind==='desktop'&&archive.controller.host!=='home-assistant'){
    this.runtime.data.dateTime=dateTime;
    this.runtime.data.nativeApplied??={};this.runtime.data.nativeApplied[id]={...archive.bindings,token:status.designToken,state};
    this.runtime.data.applied[id]=this.signature(id);
   }
   record.configurationRevision=archive.revision;record.controller=archive.controller;
   this.runtime.configure();this.runtime.persist();return true;
  }
  /** Creates the existing hardware-specific initial or default design. */
  starterDesign(state,record,slots,rebuild=false){
   const clock=this.runtime.data.dateTime;
   const t=source=>StudioLanguage.message(source,clock.langCode);
   const home=this.runtime.data.starterHome;
   const weather=home?this.runtime.weather.availablePlaces().filter(place=>
    place.latitude===home.latitude&&place.longitude===home.longitude&&(!place.provider||place.provider==='buienradar-gps')
   ).map(place=>this.runtime.weather.device(place)):[];
   const next=StarterDesign.create(state,{id:record.id,name:record.name,slots,firmware:record.firmware,
    catalog:{homey:false,devices:record.hueDevices||[]},weather,clock,t,rebuild});
   const panel=next.panels.find(item=>item.id===record.id);
   panel.demo=false;
   delete panel.initialDeployPending;
   return next;
  }
  /** Compiles, transfers and records a design after confirmation from the panel. */
  async deployToPanel(adapter,id,onProgress,resetDefault=false,initialHardware,initialDesign){
   const record=adapter.data.panels[id];if(record?.kind!=='studio')throw new Error("Panel is not paired with Studio Desktop.");
   const hardware=await adapter.native.read(id);
   const replacing=initialHardware?.hueReplacement===true&&!!initialDesign;
   if(initialHardware&&(hardware.designSize!==(replacing?initialHardware.designSize:0)||hardware.designToken!==initialHardware.designToken||
      replacing&&(hardware.info.id!==id||hardware.info.mac!==initialHardware.info.mac||!isDeepStrictEqual(hardware.info.connectors,initialHardware.info.connectors))))
    throw new Error("Panel has a different configuration. Read it again first.");
   record.firmware=hardware.info.firmware;
   record.connectors=hardware.info.connectors;
   const barSlots=hardware.info.connectors.filter(connector=>connector.type===1).map(connector=>connector.id);
   adapter.live.set(id,{...adapter.live.get(id),firmware:record.firmware,barSlots,connectors:record.connectors});
   let snapshot=structuredClone(initialDesign||this.runtime.data.state);
   if(resetDefault){
    if(hardware.info.id!==id)throw new Error('Paneel kon niet betrouwbaar worden geïdentificeerd.');
    if(!(StarterDesign.firmwareBuild(record.firmware)>=StarterDesign.minimumFirmware))
     throw new Error('Voor het herstellen van de standaardconfiguratie is paneelfirmware 0.3.195 of hoger nodig. Werk het paneel bij en probeer opnieuw.');
    const slots=hardware.info.connectors.filter(connector=>connector.type===1).map(connector=>connector.id).sort();
    if(slots.length>DevicePages.MAX_BARS)throw new Error('This panel has more than five button modules.');
    snapshot=this.starterDesign(snapshot,{...record,id},slots,true);
   }
   const panel=snapshot.panels.find(panel=>panel.id===id);
   if(this.runtime.data.hueConnection&&usesHue(panel))
    await this.runtime.hue.run('GET','/desktop/hue').catch(()=>{/* Use the last verified zone. */});
   const dateTime=hueClock(this.runtime.data,panel);
   const compiler=require('../../../vendor/studio/lib/native/CompileDesignInWorker');
   const compile=resetDefault||initialDesign?compiler.compileDesign:compiler.compileSavedDesign;
   const compiled=await compile(snapshot,id,{...hardware,sceneController:'Hue',energyPrices:false,temperatureOffset:adapter.data.panels[id]?.temperatureOffset},this.runtime.data.nativeApplied?.[id]?.values,undefined,dateTime);
   const localSource=source=>isHueSource(source)||MqttModel.isMqtt(source)||source.startsWith(SystemValues.id+'|')||OpenMeteo.isSource(source);
   if(compiled.switches.length||compiled.values.some(entry=>!localSource(entry.source)||
     entry.valueMedia?.meter?.reference&&!MqttModel.isMqtt(entry.valueMedia.meter.reference)))
    throw new Error("Replace Homey values with MQTT or system values before deploying.");
   const fingerprint=Archive.designFingerprint(snapshot,id);
   const starterFingerprint=initialHardware||resetDefault?fingerprint:record.starterFingerprint;
   const ntpClock=hasClockRecord(compiled.wire),build=StarterDesign.firmwareBuild(record.firmware);
   const services=[];
   if(build>=347&&compiled.values.some(v=>v.devicePage&&isHueSource(v.source))){
    const hue=await this.runtime.hue.panelRecord(panel,compiled.values,adapter.httpPanels.pairing(id)?.key);
    services.push(hue);
   }
   if(build>=348&&ntpClock&&compiled.values.some(v=>OpenMeteo.isSource(v.source))){
    const weather=require('../../weather-panel.cjs').weatherRecord(compiled.values,this.runtime.weather.availablePlaces(),this.runtime.data.dateTime);
    if(weather)services.push(weather);
   }
   let wire=services.length?Buffer.concat([compiled.wire,...services]):compiled.wire,configurationRevision;
   if(Archive.supported(record.firmware)){
    const current=await adapter.native.readConfiguration(id);
    const status=await adapter.native.read(id);
    if(status.designToken!==hardware.designToken)throw new Error("Panel changed elsewhere. Read its configuration again.");
    const value=Archive.create(snapshot,id,{controller:{kind:'desktop'},starterFingerprint:fingerprint===starterFingerprint?starterFingerprint:undefined,
     settings:{brokers:this.runtime.data.brokers,dateTime},customIcons:this.runtime.data.customIcons||[],bindings:{values:compiled.values,switches:[],pageCount:compiled.pageCount,sortedCoverPresets:compiled.sortedCoverPresets,localPageRoutes:compiled.localPageRoutes,contextButtons:compiled.contextButtons}});
    restoreNtpServer(value.state.panels,dateTime);
    const expected=this.runtime.data.nativeApplied?.[id]?.token;
    if(!replacing&&(current||hardware.designSize>0)&&expected!==hardware.designToken)throw new Error("Panel has a different configuration. Read it again first.");
    configurationRevision=(current?.revision||0)+1;
    wire=Archive.append(wire,Archive.encode(value,configurationRevision,hardware.designToken));
   }
   compiled.wire=undefined;
   const wireSize=wire.length;
   const transferStarted=Date.now();
   const timings={transferBytes:wireSize};
   const token=await adapter.native.deploy(id,wire,wireSize,progress=>{
    if(progress.stage==='received')wire=undefined;
    if(progress.stage==='confirming')timings.transferMs=Date.now()-transferStarted;
    onProgress?.(progress);
   });
   adapter.live.set(id,{...adapter.live.get(id),designToken:token});
   if(timings.transferMs!==undefined)timings.activationMs=Date.now()-transferStarted-timings.transferMs;
   if(configurationRevision)record.configurationRevision=configurationRevision;
   if(starterFingerprint)record.starterFingerprint=starterFingerprint;
   this.runtime.data.nativeApplied??={};
   const previous=this.runtime.data.nativeApplied[id];
   if(previous?.state){
    this.runtime.data.nativePrevious??={};
    this.runtime.data.nativePrevious[id]={state:previous.state,token:previous.token};
   }
   this.runtime.data.nativeApplied[id]={token,values:compiled.values,ntpClock,state:snapshot,pageCount:compiled.pageCount,sortedCoverPresets:compiled.sortedCoverPresets,localPageRoutes:compiled.localPageRoutes,contextButtons:compiled.contextButtons};
   if(replacing)this.runtime.data.state=initialDesign;
   if(resetDefault)this.runtime.data.state=snapshot;
   this.runtime.data.applied[id]=this.signature(id,snapshot);
   if(initialHardware){
    const current=this.runtime.data.state.panels.find(panel=>panel.id===id);
    current.dirty=this.runtime.data.applied[id]!==this.signature(id);
    current.lastSave=new Date().toLocaleTimeString('en-GB');
   }
   this.runtime.persist();
   await adapter.restoreBindings(id).catch(error=>this.runtime.log(error.message));
   return {warnings:compiled.warnings,bytes:wireSize,timings};
  }
  /** Checks that a standalone design uses the existing supported source and action types. */
  validateSources(state,id){
   const panel=state.panels.find(p=>p.id===id);
   for(const page of panel.pages.filter(p=>p.enabled)){
    const screen=state.screens.find(s=>s.id===page.screen);
    const screens = new Set(ButtonFaces.pageScreenIds(state,page));
    const elements = state.screens.filter(item=>screens.has(item.id)).flatMap(item=>Display.elements(state,item));
    const template=DevicePages.resolve(state,page.templateId);
    if(template?.kind==='weather')elements.push(...WeatherTemplates.pageViews(template).flatMap(tab=>WeatherTemplates.pageElements(template,tab.id)));
    const objects=[...elements,screen,...page.modules.map(mid=>state.modules.find(m=>m.id===mid))].filter(Boolean);
    for(const object of objects){
     if(object.source&&!MqttModel.isMqtt(object.source)&&!object.source.startsWith(SystemValues.id+'|')&&!OpenMeteo.isSource(object.source))throw new Error("Replace Homey sources with MQTT or system values.");
     for(const buttons of [object,object.mainButtons].filter(Boolean))for(const field of ['actions','doubleActions','tripleActions','longpressActions'])for(const action of buttons[field]||[])if(!['none','previous','next','back'].includes(action)&&!ButtonFaces.screenTarget(action)&&!ButtonFaces.pageTarget(action)&&!MqttModel.isMqtt(action))throw new Error("Replace Homey button actions with MQTT actions.");
    }
   }
  }

  /** Releases retained placement responses during runtime shutdown. */
  close() {
    for(const job of this.jobs.values())job.storedResult?.close();
  }
}

module.exports=DesktopPlacement;
