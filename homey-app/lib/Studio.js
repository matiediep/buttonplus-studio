'use strict';
const {createHash}=require('node:crypto');
const DevicePages=require('../settings/device-pages');
const Controls=require('./features/panel-control/StudioPanelControls');
const LightScenes=require('./StudioLightScenes');
const LightRooms=require('./StudioLightRooms');
const Waste=require('./StudioWaste');
const AppliedDesigns=require('./StudioAppliedDesigns');
const {translate}=require('./StudioLanguage');
const DisplayModel = require('../settings/display-model');
const ButtonFaces = require('../settings/button-faces');
const NumericActions = require('../settings/numeric-actions');
const BluOSVolume = require('./BluOSVolume');
const ColorPalette = require('../settings/color-palette');
const {StudioIcons}=require('./StudioIcons');
const Configuration = require('./StudioConfiguration');
const SystemValues = require('../settings/system-values');
const MqttModel = require('../settings/mqtt-model');
const StudioSync=require('./StudioSync');
const StudioPlacement=require('./features/placement/StudioPlacement');
const StudioButtonActions=require('./features/panel-control/StudioButtonActions');
const StudioPanelInput=require('./features/panel-control/StudioPanelInput');
const OpenMeteo=require('./OpenMeteo');
const WeatherTemplates=require('../settings/weather-templates');
const HomeyDefaultWeather=require('./HomeyDefaultWeather');
const panelSummary=require('./StudioPanelSummary');
const HomeyRainSources=require('./HomeyRainSources');
const StudioEnergyPrices=require('./StudioEnergyPrices');
const clone = v => JSON.parse(JSON.stringify(v));
const designRevisionLabel = signature => signature ? createHash('sha256').update(signature).digest('hex').slice(0,12) : null;
function coverMetadata(device) {
  const driver=device.driverId||'';
  if(!driver.startsWith('homey:app:com.somfy.tahoma:'))return {};
  // Follow the configured Homey Up/Open endpoint for both the direction button and the slider.
  const reversePosition=device.settings?.invertPosition===true;
  const reverseUpDown=device.settings?.invertUpDown===true;
  const opensAtFullDeployment=device.data?.controllableName?.toLowerCase()==='ogp:awning';
  return {
    coverClosedAtZero:(reversePosition===reverseUpDown)!==opensAtFullDeployment,
    ...(/(?:^|_)roller_shutter(?:_|$)/.test(driver.split(':').at(-1))?{coverClass:'shutter'}:{}),
  };
}
const StudioHomeyEnergy=require('./StudioHomeyEnergy');
const isHomeBattery=device=>device.energyObj?.homeBattery===true||device.energy?.homeBattery===true;

/** Resolve only adjustable cards used by the requested editor controls. */
async function relativeRanges(studio,devices,unreadableOnly=false){
  const relative = devices.flatMap(device=>device.capabilities.filter(cap=>NumericActions.supports(cap,'set')&&!cap.readsPlayerVolume&&(!unreadableOnly||!cap.getable))
    .map(cap=>({id:NumericActions.relativeCardId(device.id,cap.id),cap})));
  for(let offset=0;offset<relative.length&&!studio.buttonActions.relativeFlowDenied;offset+=8){
    await Promise.all(relative.slice(offset,offset+8).map(async({id,cap})=>{
      try { cap.relative=await studio.buttonActions.relativeActionRange(id,cap.id); }
      catch(error) { studio.app.log('[Studio] Relatieve Homey-actie ophalen mislukt:',error.message); }
    }));
  }
  if(studio.buttonActions.relativeFlowDenied)for(const {cap} of relative)cap.relative=null;
}

/** Project editor metadata without settings. Only action pickers need live values. */
function choiceDevice(device,kind,scenes,homey){
  const capabilities=Object.values(device.capabilitiesObj||{});
  const action=kind==='switch'||kind==='numeric';
  if(kind==='switch'){
    const mute=require('./StudioMediaGroups').muteCapability(device);
    if(mute)capabilities.push({...mute,title:translate(homey,mute.title)});
  }
  const lamp=kind==='lamp';
  const player=kind==='media'||kind==='artwork';
  const keep=cap=>{
    const base=cap.id.split('.')[0];
    if(action)return cap.setable&&cap.type===(kind==='switch'?'boolean':'number');
    if(kind==='heat')return base==='measure_temperature'||base==='target_temperature'||base==='onoff'||cap.type==='enum';
    if(kind==='cover')return base.startsWith('windowcoverings_');
    if(player)return base.startsWith('speaker_')||['onoff','volume_set','media_source','media_playing','media_power','media_title','media_artist','media_next','media_previous'].includes(base);
    if(lamp||kind==='list')return ['onoff','dim','light_hue','light_saturation','light_temperature'].includes(base);
    return true;
  };
  return {id:device.id,name:device.name,driverId:device.driverId,class:device.class,virtualClass:device.virtualClass,
    ...(kind==='cover'?coverMetadata(device):{}),
    ...(action?{zone:typeof device.zone==='string'?device.zone:device.zone?.id??null}:{}),
    capabilities:capabilities.filter(keep).map(c=>({
      id:c.id,title:c.title||c.id,type:c.type,getable:c.getable,setable:c.setable,
      units:c.units||'',min:c.min,max:c.max,step:c.step,values:c.values,
      ...(action?{value:c.value,readsPlayerVolume:BluOSVolume.supports(device,c.id),relative:null}:{}),
      ...(lamp?{scenes:LightScenes.labels(scenes,device.id+'|'+c.id)}:{}),
    }))};
}

/** Read placed designs once per batch, releasing them before unrelated editor work. */
function panelPublications(studio,state) {
  if(!state?.panels?.length)return [];
  const applied=AppliedDesigns.get(studio.homey.settings);
  return state.panels.map(({id})=>({id,...studio.publication(state,id,studio.panelDesignVersions(state,id,applied[id]))}));
}

/** Project independent pickers at the inventory boundary, retaining no SDK device records. */
async function independentChoices(studio,kind) {
  const {devices}=studio.app.api;
  const project=(device,id)=>{
    if(kind==='heat'&&!Object.values(device.capabilitiesObj||{}).some(c=>/^measure_temperature(?:\.|$)/.test(c.id)))return;
    const item=choiceDevice(device.id?device:{...device,id},kind,null,studio.homey);
    if(kind==='cover'&&!item.capabilities.length)return;
    if(kind==='artwork'&&!DevicePages.mediaDevices([item],false).length)return;
    return item;
  };
  // Older Homeys supply split driver IDs. Keep driver normalization with the SDK adapter.
  return studio.homey.platformVersion===2
    ? Object.values(await devices.projectDevices(project))
    : Object.values(await devices.getDevices()).map(device=>project(device,device.id)).filter(Boolean);
}

class Studio {
  constructor(app) { this.weather=new OpenMeteo({load:()=>app.homey.settings.get('studioWeatherLocations')||[],save:value=>app.homey.settings.set('studioWeatherLocations',value)}); this.homeyWeather=new HomeyRainSources({getApp:async id=>{const api=app.homey.api.getApiApp(id);if(!await api.getInstalled()||Number(String(await api.getVersion()).split('.')[0])<4)return null;return {get:({path})=>api.get(path)};},timeZone:()=>app.homey.clock?.getTimezone?.()||'Europe/Amsterdam',placeName:()=>translate(app.homey,'Homey-locatie')}); this.sync=new StudioSync(this); this.app = app; this.homey = app.homey; this.icons=new StudioIcons(this); this.placement=new StudioPlacement(this); this.busy = false; this.events = []; this.buttonActions=new StudioButtonActions(this); this.panelInput=new StudioPanelInput(this,this.buttonActions); }
  get deploymentJobs() { return this.placement.deploymentJobs; }
  get uploading() { return this.placement.uploading; }
  get designConflicts() { return this.placement.designConflicts; }
  get resettingPanel() { return this.placement.resettingPanel; }

  /** Loads the Homey incidents feature on its first use. */
  get incidents() {
    const StudioIncidentPages=require('./features/incidents/StudioIncidentPages');
    return this.incidentPages??=new StudioIncidentPages(this.app,()=>this.devices());
  }
  /** Updates incident sources after the Studio draft changes. */
  syncIncidentSources() {
    this.incidents.syncIncidentSources();
  }
  /** Restores incident data after a panel reports readiness. */
  async sendIncidentPages(device,options) {
    return this.incidents.sendIncidentPages(device,options);
  }
  /** Receives the existing incident page confirmation from the panel driver. */
  confirmIncidentPage(device,bytes) {
    return this.incidents.confirmIncidentPage(device,bytes);
  }
  /** Executes the existing Flow action for a custom incident. */
  async setCustomIncident(id,report) {
    return this.incidents.setCustomIncident(id,report);
  }

  get homeyDefaultWeather(){
    return this.defaultWeatherService??=new HomeyDefaultWeather({read:()=>this.app.api.weather?.getWeather(),
      timeZone:()=>this.homey.clock?.getTimezone?.()||'UTC'});
  }
  get weatherHistory(){
    const WeatherHistory=require('./WeatherHistory');
    return this.weatherHistoryService??=new WeatherHistory({read:(id,cap)=>this.app.api.insights?.getDeviceHistory(id,cap)});
  }
  weatherSource(source){
    return source.startsWith(WeatherTemplates.homeyDefaultId+'|')?this.homeyDefaultWeather:this.homeyWeather;
  }
  async weatherHome(){
    const location=this.homey.geolocation;
    let latitude,longitude;
    try{
      latitude=location.getLatitude();
      longitude=location.getLongitude();
    }catch{return null;}
    return this.weather.homeLocation({latitude,longitude,timeZone:this.homey.clock?.getTimezone?.()||'UTC'});
  }

  get backup() {
    const {StudioBackup}=require('./StudioBackup');
    return this.backupService??=new StudioBackup(this);
  }
  /** Runs the panel upgrade with the placement follow-up owned by Studio. */
  get firmwareUpdates() {
    const {FirmwareUpdates}=require('./native/FirmwareUpdate');
    return this.firmwareService??=new FirmwareUpdates(this,(...args)=>this.firmwareUpgrade.sendSelected(...args),
      (device,firmware)=>this.placement.upgradeAudioDesign(device,firmware));
  }
  // Provide firmware upgrades through Homey's panel diagnostics and updater.
  get firmwareUpgrade() {
    const {FirmwareUpgrade}=require('./native/FirmwareUpgrade');
    return this.firmwareUpgradeService??=new FirmwareUpgrade({
      updates:this.firmwareUpdates,
      directory:require('node:path').join(__dirname,'../vendor/upgrade-firmware'),
      device:id=>this.device(id),
      diagnostics:async device=>(await this.panelHardware(device.getData().id)).diagnostics,
    });
  }
  get firmwareReleases() {
    const {FirmwareReleases}=require('./native/FirmwareReleases');
    const {bundledVersion}=require('./native/FirmwareUpgrade');
    return this.releaseService??=new FirmwareReleases({
      version:this.homey.manifest?.version||require('../package.json').version,
      minimum:138,
      bundled:()=>bundledVersion,
      load:()=>this.homey.settings.get('studioFirmwareReleases'),
      save:value=>this.homey.settings.set('studioFirmwareReleases',value),
      active:()=>true,
      panelsReady:()=>false, // Homey initializes devices after the app.
      panels:()=>this.devices().map(device=>({
        id:device.getData().id,
        firmware:device.firmwareVersion||device.getSetting('firmware'),
        available:device.getAvailable?.()!==false &&
          this.app.runtime.httpPanels?.status(device.nativeId).connected===true,
      })),
      busy:()=>this.busy || ['uploading','running'].includes(this.firmwareUpdates.job?.status),
      apply:(id,operationId,file)=>{
        this.firmwareUpdates.stage(id,operationId,file);
        return this.firmwareUpdates.start(operationId);
      },
      status:operationId=>this.firmwareUpdates.status(operationId),
    });
  }
  devices() { return Object.values(this.homey.drivers.getDriver('panel_hardware').getDevices()).filter(device=>!device.deleted); }
  device(id) { const d = this.devices().find(d => d.getData().id === id); if (!d) throw new Error('Dit paneel is niet gekoppeld aan Button+ Studio.'); return d; }
  /** Exposes Homey-specific design commands and draft reads. */
  get designs() {
    const StudioDesigns=require('./features/designs/StudioDesigns');
    return this.designManager??=new StudioDesigns(this);
  }
  /** Handles a Homey device name change via design management. */
  renamePanel(id,name) {
    return this.designs.renamePanel(id,name);
  }
  verifyPanelIdentity(d,config) {
    const identities=this.homey.settings.get('studioPanelIdentities')||{};
    const normalize=value=>String(value||'').replace(/[:-]/g,'').toLowerCase();
    const saved=identities[d.getData().id]?.mac;
    if(saved && config.info.mac && normalize(saved)!==normalize(config.info.mac))throw new Error('Het MAC-adres komt niet overeen met het opgeslagen paneel.');
  }
  rememberPanel(d, config) {
    this.verifyPanelIdentity(d,config);
    const identities=this.homey.settings.get('studioPanelIdentities')||{};
    const id=d.getData().id, previous=identities[id];
    const mac=config.info.mac||previous?.mac||'';
    if(previous?.mac===mac&&previous.address===d.ip)return;
    identities[id]={mac,address:d.ip};
    this.homey.settings.set('studioPanelIdentities',identities);
  }
  reconnectPanel(d) {
    this.pairingPanels??=new Set();this.pairingPanels.add(d.getData().id);
    const job=(this.pairingQueue||Promise.resolve()).catch(()=>{}).then(()=>this.reconnectPanelNow(d));
    this.pairingQueue=job;
    return job.finally(()=>this.pairingPanels.delete(d.getData().id));
  }
  async reconnectPanelNow(device) {
    await device.refresh();
    return {reconnected:true};
  }
  /** Reads the recorded starter migration through the placement feature. */
  starterMigration(id) { return this.placement.setup.starterMigration(id); }
  /** Saves starter migration progress through the placement feature. */
  rememberStarterMigration(id,record) { return this.placement.setup.rememberStarterMigration(id,record); }
  /** Checks whether the placement feature needs to install a starter. */
  starterRequired(device) { return this.placement.setup.starterRequired(device); }
  /** Schedules setup for a paired panel. */
  queueStarter(device) { return this.placement.setup.queueStarter(device); }
  /** Returns the current automatic starter queue. */
  get starterQueue() { return this.placement.setup.starterQueue; }
  /** Runs automatic starter installation for a panel. */
  async installStarter(device) { return this.placement.setup.installStarter(device); }
  /** Composes a starter with the panel hardware and available Homey sources. */
  async createStarterDesign(device,hardware,current,{handover=false,rebuild=false}={}) {
    const id=device.getData().id;
    const t=source=>translate(this.homey,source);
    const uncached={$cache:false,$updateCache:false};
    const [devices,zones,grid,weather]=await Promise.all([
      this.app.api.devices.getDevices(uncached),
      this.app.api.zones.getZones(uncached),
      this.gridPower(),
      require('../settings/starter-design').weatherSources(()=>this.weatherHome(),location=>this.weather.select(location,{validate:false}),t,
        error=>this.log('error',id,`Weer voor thuislocatie: ${error.message}`)),
    ]);
    const slots=hardware.info.connectors.filter(connector=>connector.type===1).map(connector=>connector.id);
    const inventory=Object.values(devices);
    const automaticBattery=inventory.some(isHomeBattery);
    const catalog={homey:true,devices:[...inventory.map(item=>({...item,...coverMetadata(item),capabilities:Object.values(item.capabilitiesObj||{})})),
      ...LightRooms.catalogue(LightRooms.groups(devices),Object.values(zones))],
      automaticBattery,
      gridPower:grid?.value!=null||automaticBattery?{gridSource:DevicePages.gridPowerSource}:null};
    const state=current();
    const newPanel=handover||this.canPlaceStarter(hardware)&&!state.panels.some(panel=>panel.id===id);
    return require('../settings/starter-design').create(state,{id,name:device.getName(),slots,firmware:hardware.info.firmware,newPanel,rebuild,
      catalog,weather,clock:Configuration.dateTime(this.homey),t});
  }
  /** Checks whether the panel reports an empty active design. */
  canPlaceStarter(hardware) { return this.placement.setup.canPlaceStarter(hardware); }
  /** Places the starter that a USB-recovered panel needs. */
  async placeUsbRecoveryStarter(device) { return this.placement.setup.placeUsbRecoveryStarter(device); }
  /** Reads the pending Desktop handover for a panel. */
  desktopHandover(id) { return this.placement.setup.desktopHandover(id); }
  /** Records or clears an authorized Desktop handover. */
  rememberDesktopHandover(id,handover) { return this.placement.setup.rememberDesktopHandover(id,handover); }
  /** Starts placement for a pending Desktop handover. */
  startDesktopHandover(id,operationId) { return this.placement.setup.startDesktopHandover(id,operationId); }
  /** Checks that the panel is running a design confirmed for this Homey. */
  async ownsActiveDesign(device,hardware) { return this.placement.setup.ownsActiveDesign(device,hardware); }
  async confirmedPanelSummaries() {
    const applied=AppliedDesigns.get(this.homey.settings);
    const state=AppliedDesigns.draft(this.homey.settings);
    const rows=await Promise.all(this.devices().filter(device=>device.getAvailable?.()!==false).map(async device=>{
      const id=device.getData().id,placed=applied[id];
      if(!placed?.active||!placed.verified||placed.native?.foreignController)return null;
      const {native}=this.app.runtime;
      const status=await native.serial(device.nativeId,()=>native.readDesign(device.nativeId)).catch(()=>null);
      if(status?.subarray(0,4).toString('hex')!==placed.native?.token)return null;
      const summary=panelSummary('homey',id,placed.state,placed.native.token,device.firmwareVersion);
      if(!summary)return null;
      const {savedRevision,activeRevision}=this.publication(state,id);
      return {...summary,savedRevision,activeRevision};
    }));
    return rows.filter(Boolean);
  }
  placedTemplateIds(id) {
    const active=AppliedDesigns.runtime(this.homey.settings)[id];
    const running=[...(this.deploymentJobs?.values()||[])].find(job=>job.panelId===id&&job.status==='running');
    return [...new Set([...(running?.templateIds||[]),
      ...(active?.templateIds||[]),...AppliedDesigns.pendingTemplateIds(this.homey.settings,id)])];
  }
  panelDesignVersions(state,id,applied) {
    const livePriceTemplates=new Set((applied?.native?.values||[]).map(binding=>DevicePages.priceTemplateId(binding.source)).filter(Boolean));
    const saved=this.designSignature(state,id,livePriceTemplates);
    const active=this.designSignature(applied?.state,id,livePriceTemplates);
    return {savedRevision:designRevisionLabel(saved),placedRevision:designRevisionLabel(active),changed:saved!==active};
  }
  publication(state,id,versions) {
    const applied=AppliedDesigns.runtime(this.homey.settings)[id];
    const device=this.devices().find(device=>device.getData().id===id);
    const observed=device?.confirmedDesignToken??device?.configuration?.designToken;
    const hasApplied=applied?.active===true&&applied?.verified===true&&!!applied.native&&
      (!device||!!observed&&observed===applied.native.token);
    const job=[...(this.deploymentJobs?.values()||[])].find(job=>job.panelId===id&&job.status==='running');
    const designConflict=this.designConflicts.has(id);
    const temperatureOffset=SystemValues.temperatureOffset(device?.getStoreValue?.('temperatureOffset'));
    const localTemperature=applied?.native?.values?.find(binding=>binding.panelTemperatureOffset!==undefined);
    const temperaturePlacementPending=Boolean(localTemperature&&localTemperature.panelTemperatureOffset!==temperatureOffset);
    const heatActivities=Object.fromEntries((applied?.native?.values||[]).filter(binding=>binding.heatTarget)
      .map(binding=>[binding.heatTarget,{source:binding.source,kind:binding.heatActivityKind}]));
    const {savedRevision,placedRevision,changed}=versions??this.panelDesignVersions(
      state??AppliedDesigns.draft(this.homey.settings),id,applied&&AppliedDesigns.get(this.homey.settings)[id]);
    return {savedRevision,activeRevision:hasApplied&&device?.getAvailable?.()!==false?placedRevision:null,
      appliedTemplateIds:this.placedTemplateIds(id),configurationRevision:applied?.native?.configurationRevision||null,hasApplied,heatActivities,designConflict,localTemperature:Boolean(localTemperature),temperaturePlacementPending,needsDeploy:designConflict||!hasApplied||changed||temperaturePlacementPending,
      publishing:this.uploading.has(id)||this.pairingPanels?.has(id)===true||!!job,progress:job?.progress??null};
  }
  canUpload(id) {
    const applied = AppliedDesigns.runtime(this.homey.settings)[id];
    return !!(applied?.native?.token && applied.active);
  }
  configuration(state, publication) {
    const devices=this.devices();
    let versions;
    if(!state){
      const current=this.sync.storedPublication();
      if(this.configurationDraft?.publication!==current){
        const draft=AppliedDesigns.draft(this.homey.settings);
        this.configurationDraft={
          publication:current,
          state:{panels:(draft?.panels||[]).map(({id,name,deviceSettings})=>({id,name,deviceSettings}))},
        };
      }
      state=this.configurationDraft.state;
      versions=new Map(current.map(panel=>[panel.id,panel]));
    }
    const pending=new Map(publication?.map(entry=>[entry.id,entry]));
    const stored=this.homey.settings.get('brokerConfigurationItems')||[];
    const panels=devices.map(d=>{
      const settings=d.getSettings();
      return {id:d.getData().id,name:d.getName?.(),missing:false,available:d.getAvailable?.()!==false,
        ip:d.ip||d.getSetting?.('address'),firmware:d.firmwareVersion,brightness:Math.round((d.getCapabilityValue('dim')??1)*100),
        settings:Object.fromEntries(Configuration.schema.map(f=>[f.id,settings[f.id]??f.value]))};
    });
    for (const panel of panels) {
      const device=this.device(panel.id);
      panel.diagnostics=device.diagnostics?.();
      panel.transport=this.app.runtime?.httpPanels?.status(device.nativeId);
      panel.rearLighting=device.rearLighting;
      panel.sleepState=device.sleepState;
      panel.autoBrightness=panel.available ? device.autoBrightness : null;
      panel.connectors=device.configuration?.info?.connectors;
      panel.barSlots=panel.connectors?.filter(connector=>connector.type===1).map(connector=>connector.id).sort((a,b)=>a-b);
    }
    for(const p of state?.panels||[])if(!panels.some(d=>d.id===p.id))panels.push({id:p.id,name:p.name,missing:true,available:false,ip:this.homey.settings.get('studioPanelIdentities')?.[p.id]?.address||'',settings:p.deviceSettings||{}});
    for(const p of panels)Object.assign(p,pending.get(p.id)||this.publication(state,p.id,versions?.get(p.id)),{deviceSettings:state?.panels?.find(panel=>panel.id===p.id)?.deviceSettings||{}});
    return {schema:Configuration.schema, desktopHandover:true, desktopHandoverPreservesDraft:true, dateTime:Configuration.dateTime(this.homey), logEnabled:this.homey.settings.get('logEnabled')===true,
      switchSyncPollingEnabled:this.homey.settings.get('switchSyncPollingEnabled')===true, defaultBroker:stored.find(b=>b.enabled)?.brokerid||'',brokers:stored.map(({password,...b})=>{
      const client=this.app.getMqttClient(b.brokerid);
      return {...b,hasPassword:!!password,active:!!client,connected:client?.connected===true};
    }),panels};
  }
  async panelHardware(id) {
    const device = this.device(id);
    const {info} = await device.readPanelInventory();
    this.verifyPanelIdentity(device, {info:{mac:info.diagnostics?.mac}});
    return info;
  }
  async migrateFirmwareLayout({panelId,backupSha256}) {
    if (!/^[a-f0-9]{64}$/.test(backupSha256||'') || this.busy ||
        ['uploading','running'].includes(this.firmwareUpdates.job?.status))
      throw new Error('Bevestig de geverifieerde USB-back-up en wacht tot Studio klaar is.');
    const device = this.device(panelId);
    const hardware = await this.panelHardware(panelId);
    if (hardware.firmware !== '0.3.237' || hardware.diagnostics?.appBytes !== 0x200000)
      throw new Error('Dit paneel draait de overgangsfirmware niet op de oude indeling.');
    const {migrateFirmwareLayout}=require('./native/FirmwareUpdate');
    return migrateFirmwareLayout(this.app.runtime.native, device.nativeId);
  }
  removeMissingPanel(id) {
    if(this.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
    if(this.devices().some(d=>d.getData().id===id))throw new Error('Dit paneel is nog gekoppeld aan Homey. Verwijder eerst het apparaat in Homey.');
    return this.discardPanelConfiguration(id);
  }
  async removePanel(id,expectedRevision,detachHomey=false) {
    this.sync.check(expectedRevision);
    if(this.busy||this.pairingPanels?.has(id)||this.uploading.has(id)||
      ['uploading','running'].includes(this.firmwareService?.job?.status))throw new Error('Wacht tot de paneelbewerking klaar is.');
    const paired=this.devices().find(device=>device.getData().id===id);
    if(!paired||detachHomey!==true)return this.removeMissingPanel(id);
    if(!AppliedDesigns.draft(this.homey.settings)?.panels.some(panel=>panel.id===id))
      throw new Error('Deze paneelconfiguratie bestaat niet meer.');
    this.busy=true;
    try {
      const driverId=`homey:app:${this.homey.manifest.id}:panel_hardware`;
      const devices=await this.app.api.devices.getDevices();
      const matches=Object.values(devices).filter(device=>device.driverId===driverId&&device.data?.id===id);
      if(matches.length!==1||!matches[0].id)throw new Error('Studio kan het bijbehorende Homey-apparaat niet eenduidig bepalen.');
      await this.app.api.devices.deleteDevice({id:matches[0].id});
      paired.deleted=true;
    } finally {
      this.busy=false;
    }
    return this.discardPanelConfiguration(id);
  }
  discardPanelConfiguration(id) {
    const current=AppliedDesigns.draft(this.homey.settings);
    if(!current?.panels.some(p=>p.id===id))throw new Error('Deze paneelconfiguratie bestaat niet meer.');
    const state=clone(current);
    const settings=this.homey.settings;
    const keys=['studioApplied','studioSlots','studioPanelIdentities','studioNativePrevious','studioPendingPlacement'];
    const backupSettings=Object.fromEntries(keys.map(key=>[key,clone(settings.get(key)||{})]));
    backupSettings.studioApplied=AppliedDesigns.get(settings);
    for(const panelId of Object.keys(backupSettings.studioPendingPlacement))
      backupSettings.studioPendingPlacement[panelId]=AppliedDesigns.pending(settings,panelId);
    for(const panelId of Object.keys(backupSettings.studioNativePrevious))
      backupSettings.studioNativePrevious[panelId]=AppliedDesigns.previous(settings,panelId);
    require('./StudioImageStore').write(settings,'studioBeforePanelRemoval',{at:new Date().toISOString(),panelId:id,state:current,settings:backupSettings});
    state.panels=state.panels.filter(p=>p.id!==id);
    this.sync.writeDraft(state);
    for(const key of keys){
      const values=key===AppliedDesigns.key?AppliedDesigns.get(settings):clone(settings.get(key)||{});
      if(!Object.hasOwn(values,id))continue;
      delete values[id];
      if(key===AppliedDesigns.key){AppliedDesigns.save(this.homey.settings,values);this.sync.invalidate();}
      else this.homey.settings.set(key,values);
    }
    AppliedDesigns.collect(settings);
    return {state,configuration:this.configuration(),status:this.status(),syncRevision:this.sync.revision(state)};
  }
  saveConfiguration(body) {
    if(this.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
    if(body.section==='rearLighting') return this.saveRearLighting(body);
    if(body.section==='panelTemperature') return this.savePanelTemperature(body);
    if(body.section==='manage') {
      if(typeof body.logEnabled!=='boolean')throw new Error('Ongeldige loginstelling.');
      if(Object.hasOwn(body,'switchSyncPollingEnabled')&&typeof body.switchSyncPollingEnabled!=='boolean')
        throw new Error('Ongeldige instelling voor de periodieke schakelaarcontrole.');
      this.homey.settings.set('logEnabled',body.logEnabled);
      if(Object.hasOwn(body,'switchSyncPollingEnabled'))
        this.homey.settings.set('switchSyncPollingEnabled',body.switchSyncPollingEnabled);
      this.app.runtime?.setDiagnostics?.(body.logEnabled);
      this.app.runtime?.scheduleEditorCleanup?.(0);
    } else if(body.section==='mqtt') {
      const current=this.homey.settings.get('brokerConfigurationItems')||[];
      const brokers=Configuration.brokersFromInput(body.brokers,current);
      this.homey.settings.set('brokerConfigurationItems',brokers);
      this.app.brokerItems=brokers;
    } else throw new Error('Onbekend configuratieonderdeel.');
    return this.configuration();
  }
  async savePanelTemperature({panelId,temperatureOffset}) {
    if(!SystemValues.validTemperatureOffset(temperatureOffset))
      throw new Error('Vul een waarde van −30,0 tot +30,0 °C in met maximaal één decimaal.');
    const panel=this.device(panelId);
    await panel.setStoreValue('temperatureOffset',temperatureOffset);
    await Promise.all([
      panel.refreshTemperatureCapability(),
      panel.bindings?.refreshSystemValues(false,SystemValues.id+'|panel_temperature'),
    ]).catch(error=>this.log('error',panelId,error.message));
    const {localTemperature,needsDeploy,temperaturePlacementPending}=this.publication(undefined,panelId);
    return localTemperature?{temperatureOffset,needsDeploy,temperaturePlacementPending}:{temperatureOffset};
  }
  /** Updates rear lighting using the same operations as the Flow cards. */
  async saveRearLighting({panelId,lighting}) {
    return {rearLighting:await Controls.setRearLighting(this.device(panelId),lighting)};
  }
  testMqttConnection(body) {
    const current=this.homey.settings.get('brokerConfigurationItems')||[];
    const incoming={...body?.broker,enabled:true};
    const broker=Configuration.brokersFromInput([incoming],current).find(b=>b.brokerid===incoming.brokerid);
    return (this.app.runtime.mqtt || this.app.runtime.externalMqtt()).testConnection(broker);
  }
  log(type, panelId, message) { this.events.push({ time: new Date().toISOString(), type, panelId, message }); this.events = this.events.slice(-40); this.app.log('[Studio]', type, panelId, message); this.app.runtime?.diagnostics?.limited('studio-event',type); }
  async logicCapabilities() {
    try {
      const variables = await this.app.api.logic.getVariables({$cache:false,$updateCache:false});
      return Object.values(variables).filter(v=>['number','string','boolean'].includes(v.type)).map(v=>({
        id:v.id,title:v.name,type:v.type,value:v.value,units:'',getable:true,setable:false,
      }));
    } catch (error) {
      this.app.log('[Studio] Homey-variabelen ophalen mislukt:', error.message);
      return [];
    }
  }
  sonosAddresses(input){return require('./StudioSonos').addressSettings(this.app.api,this.homey.settings,input);}
  /** Use the current placement inventory when favorites and grouping share one read. */
  async mediaFavorites(deviceIds,options) {
    const {players, ...preferences}=options||{};
    const devices=players??await this.mediaGroups.devices();
    return require('./StudioMediaFavorites').byDevice(this.app.api,devices.filter(device=>!deviceIds||deviceIds.has(device.id)),{...preferences,settings:this.homey.settings},devices);
  }
  get mediaGroups(){
    const {StudioMediaGroups}=require('./StudioMediaGroups');
    return this.mediaGroupsService??=new StudioMediaGroups(this.app.api,{settings:this.homey.settings});
  }
  /** Dispatches a live-group control against an existing Homey player. */
  async controlMediaGroup(action,allowed){
    const [,id,status,operation,encoded,...rest]=action.split('|');
    if(!id||!['speaker_playing','onoff'].includes(status)||encoded===undefined||rest.length)
      throw new Error('Kies een geldige groepsbediening.');
    const raw=decodeURIComponent(encoded);
    return this.mediaGroups.control(id,operation,(operation==='volume'||operation==='volume-repeat')?Number(raw):raw,
      command=>this.buttonActions.executeButtonAction(command),allowed);
  }
  async mediaGroupCommand(action){
    const [kind,source,peer,...rest]=action.split('|');
    if(!source||rest.length||!['media-group-read','media-group-join','media-group-leave'].includes(kind))
      throw new Error('Ongeldige groepsactie.');
    const id=DevicePages.mediaPlayerId(decodeURIComponent(source));
    if(kind==='media-group-read'&&!peer)return this.mediaGroups.snapshot(id);
    if(kind==='media-group-read'||!peer)throw new Error('Kies een kamer.');
    const target=decodeURIComponent(peer),join=kind==='media-group-join';
    await this.mediaGroups.change(id,target,join);
    // Homey can publish the Sonos group state several seconds after the action completes.
    for(const delay of [0,250,600,1000,1500,2000,2000]){
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      const rows=await this.mediaGroups.snapshot(id);
      if(rows.find(row=>row.id===target)?.linked===join)return rows;
    }
    throw new Error('De speler heeft de groepswijziging nog niet bevestigd.');
  }
  async playMediaFavorite(action) {
    const [,id,status,favorite,...rest]=action.split('|');
    if(!id||!['speaker_playing','onoff'].includes(status)||!favorite||rest.length)
      throw new Error('Kies een geldige mediafavoriet.');
    const device=await this.app.getHomeyDeviceById(id);
    await require('./StudioMediaFavorites').play(this.app.api,this.homey.settings,device,decodeURIComponent(favorite));
    return {favoriteStarted:true};
  }
  priceReadings(sources,appliedState) {
    this.energyPrices??=new StudioEnergyPrices(date=>this.app.api.energy.fetchDynamicElectricityPrices({date}));
    return this.energyPrices.readSources(sources,Configuration.dateTime(this.homey),undefined,id=>
      this.sync.priceTemplate(id)||DevicePages.resolve(appliedState||{},id));
  }
  async gridPower(maxAge=3000) {
    const now=Date.now();
    const previous=this.gridPowerRequest;
    if(!previous||(!previous.pending&&now-previous.started>=maxAge)){
      const entry={started:now,pending:true};
      entry.read=Promise.resolve().then(()=>this.app.api.energy?.getLiveReport()).then(report=>{
        const value=report?.totalCumulative?.W;
        return Number.isFinite(value)&&Array.isArray(report.items)&&report.items.some(item=>item.type==='cumulative'&&item.includedInTotal!==false)?value:null;
      }).catch(()=>null).finally(()=>{entry.pending=false;});
      this.gridPowerRequest=entry;
    }
    const value=await this.gridPowerRequest.read;
    return {id:'net_power',title:translate(this.homey,'Netafname / teruglevering (W)'),value,type:'number',getable:true,units:'W'};
  }
  homeyEnergy() {
    return this.energyLive??=new StudioHomeyEnergy(this.app.api,
      error=>this.app.runtime.diagnostics.error('homey-energy',error));
  }
  async batteryReadings() {
    const energy=this.homeyEnergy();
    await energy.selection.start();
    return energy.batteryReadings();
  }
  async energyOverviewCharger() {
    const devices=await this.app.api.devices.getDevices({$cache:false,$updateCache:false});
    return DevicePages.overviewCharger(Object.values(devices));
  }
  /** Read only the providers needed to populate one page or artwork picker. */
  async editorDevices(kind){
    if(!['heat','cover','lamp','list','media','artwork','car','charger','waste','switch','numeric'].includes(kind))
      throw new Error('Ongeldige apparaatkeuze.');
    const api=this.app.api,uncached={$cache:false,$updateCache:false};
    const action=kind==='switch'||kind==='numeric';
    const needsInventory=action||kind==='lamp'||kind==='media';
    const items=needsInventory?await api.devices.getDevices(uncached):null;
    const inventory=needsInventory?Object.values(items):null;
    const [zones,scenes]=await Promise.all([
      action||kind==='lamp'?api.zones.getZones(uncached).catch(()=>({})):null,
      kind==='lamp'?LightScenes.catalogue(api,this.homey.settings,items):null,
    ]);
    const devices=inventory?inventory.map(device=>choiceDevice(device,kind,scenes,this.homey))
      :await independentChoices(this,kind);
    if(action){
      const choices=devices.filter(d=>d.capabilities.length);
      if(kind==='numeric')await relativeRanges(this,choices);
      const areas=Object.values(zones).map(({id,name,parent})=>({id,name,parent:typeof parent==='string'?parent:parent?.id??null}));
      const rooms=LightRooms.catalogue(LightRooms.groups(items),areas);
      return {devices:[...choices,...rooms],zones:areas};
    }
    if(kind==='car'){
      const candidates=devices.map(item=>({item,selection:DevicePages.car.describe(item)}));
      const byId=new Map(candidates.filter(({item,selection})=>selection?
        !selection.controls.heat||!selection.controls.charge:['car','vehicle'].includes(item.class))
        .map(({item})=>[item.id,item]));
      // Reuse the inventory when we already need it for climate or charging.
      const limits=candidates.filter(({item,selection})=>selection&&!selection.target&&DevicePages.car.limitCard(item));
      if((!byId.size||!api.flow?.getFlowCardActions)&&api.flow?.getFlowCardAction){
        await Promise.all(limits.map(async({item})=>{
          const id='homey:device:'+item.id+':'+DevicePages.car.limitCard(item).source;
          const card=await api.flow.getFlowCardAction({id}).catch(()=>null);
          const preset=DevicePages.car.targetCard(card,item);
          if(preset)item.carTarget=preset;
        }));
      }
      for(const {item} of limits)if(!item.carTarget)byId.set(item.id,item);
      // Never send the full Flow inventory to the editor or retain card arguments.
      if(byId.size&&api.flow?.getFlowCardActions){
        const cards=await api.flow.getFlowCardActions().catch(()=>({}));
        for(const card of Object.values(cards||{})){
          const [,id,name]=/^homey:device:([^:]+):([a-z0-9_-]+)$/.exec(card.id)||[];
          const target=byId.get(id);
          if(!target||card.deprecated)continue;
          if(name===DevicePages.car.limitCard(target)?.source){
            const preset=DevicePages.car.targetCard(card,target);
            if(preset)target.carTarget=preset;
          }else if(DevicePages.car.cardRole(name)&&Array.isArray(card.args)&&!card.args.length)
            (target.carCards??=[]).push(name);
        }
      }
      return {devices:candidates.filter(({item,selection})=>selection||item.carCards?.length).map(({item})=>item)};
    }
    if(kind==='waste')return {devices:Waste.catalogue(devices)};
    if(kind==='charger')return {devices:DevicePages.chargerDevices({homey:true,devices})};
    if(kind==='media'){
      const players=devices.filter(d=>DevicePages.mediaDevices([d],false).length);
      const favorites=await require('./StudioMediaFavorites').byDevice(api,inventory,{settings:this.homey.settings});
      for(const player of players)player.mediaFavorites=favorites[player.id];
      return {devices:players};
    }
    if(kind!=='list'&&kind!=='lamp')return {devices};
    const choices=devices.filter(d=>DevicePages.availablePageDevices({devices:[d]},kind==='lamp').length);
    await relativeRanges(this,choices,true);
    if(kind==='lamp'){
      for(const room of LightRooms.catalogue(LightRooms.groups(items),Object.values(zones)))
        choices.push({...room,scenes:LightScenes.labels(scenes,room.id+'|onoff')});
    }
    return {devices:choices};
  }

  /** Assembles the existing Studio editor catalogue and device capabilities. */
  async catalogue(includeZones = false) {
    const uncached = {$cache:false,$updateCache:false};
    const flowChoices=(items,type)=>Object.values(items).filter(f=>f.triggerable).map(({id,name})=>({id,name,type}));
    let lightRooms,mediaFavorites,scenes;
    const [devices, flows, advanced, zones, variables, rain, weather, grid, homeyDefault] = await Promise.all([
      this.app.api.devices.getDevices(uncached).then(async items=>{
        const inventory=Object.values(items);
        mediaFavorites=includeZones?await require('./StudioMediaFavorites').byDevice(this.app.api,inventory,{settings:this.homey.settings}):{};
        const mediaGroups=includeZones?this.mediaGroups.catalogue(inventory):{};
        if(includeZones){
          lightRooms=LightRooms.groups(items);
          scenes=await LightScenes.catalogue(this.app.api,this.homey.settings,items);
        }
        const {muteCapability}=require('./StudioMediaGroups');
        return inventory.map(d=>{
          const capabilities=Object.values(d.capabilitiesObj||{});
          const mute=muteCapability(d);
          if(mute)capabilities.push({...mute,title:translate(this.homey,mute.title)});
          return {
            id:d.id,name:d.name,driverId:d.driverId,class:d.class,virtualClass:d.virtualClass,...coverMetadata(d),mediaFavorites:mediaFavorites[d.id],mediaGroups:mediaGroups[d.id],zone:typeof d.zone==='string'?d.zone:d.zone?.id??null,
            capabilities:capabilities.map(c=>({
              id:c.id,title:c.title||c.id,type:c.type,getable:c.getable,setable:c.setable,scenes:LightScenes.labels(scenes,d.id+"|"+c.id),
              value:c.value,units:c.units||'',min:c.min,max:c.max,step:c.step,values:c.values,
              readsPlayerVolume:BluOSVolume.supports(d,c.id),relative:null,
            })),
          };
        });
      }),
      this.app.api.flow.getFlows(uncached).then(items=>flowChoices(items,'flow')),
      this.app.api.flow.getAdvancedFlows(uncached).then(items=>flowChoices(items,'advancedflow')),
      includeZones ? this.app.api.zones.getZones(uncached).then(items=>Object.values(items).map(({id,name,parent})=>({id,name,parent:typeof parent==='string'?parent:parent?.id??null}))).catch(error => {
        this.app.log('[Studio] Homey-ruimtes ophalen mislukt:', error.message);
        return [];
      }) : [],
      this.logicCapabilities(),
      this.homeyWeather.catalogue(),
      this.weather.catalogue(),
      includeZones?this.gridPower():null,
      this.homeyDefaultWeather.catalogue(),
    ]);
    await relativeRanges(this,devices);
    return {
      homey:true,
      incidentCategories:this.incidents.categories(),
      incidentsOnPanel:true,
      gridPower:grid?.value!=null?{gridSource:DevicePages.gridPowerSource}:null,
      devices:[...homeyDefault,...rain,...weather,
        ...(grid?.value!=null?[{id:'studio-energy',name:translate(this.homey,'Energie'),zone:null,capabilities:[grid]}]:[]),
        {id:SystemValues.id,name:translate(this.homey,'Homey en dit paneel'),zone:null,capabilities:SystemValues.capabilities(Configuration.dateTime(this.homey)).map(c=>({...c,title:translate(this.homey,c.title)}))},
        {id:DisplayModel.VARIABLE_SOURCE_ID,name:translate(this.homey,'Homey-variabelen'),zone:null,capabilities:variables},
        ...devices,...Waste.catalogue(devices),...(lightRooms?LightRooms.catalogue(lightRooms,zones)
          .map(room=>({...room,scenes:LightScenes.labels(scenes,room.id+'|onoff')})):[])],
      zones,
      flows:[...flows,...advanced],
    };
  }

  /** Return transient pixels without changing a design or contacting a panel. */
  previewArtwork(body) {
    return require('./MediaArtwork').preview(body||{},require('./StudioArtworkPlayer')(this.app));
  }
  /** Reads current preview values using targeted media-player lookups. */
  async previewValues(sources,allowed) {
    if(!Array.isArray(sources)||sources.length>128)throw new Error('Ongeldige lijst met previewbronnen.');
    const isAggregate=source=>DevicePages.car.dependencies(source)||DevicePages.solarSpec(source)||DevicePages.energyFlowSpec(source);
    const aggregates=[...new Set(sources)].filter(isAggregate);
    const requested=[...new Set(sources.flatMap(DevicePages.derivedSources))]
      .filter(source=>typeof source==='string'&&/^[^|]{1,128}\|[^|]{1,128}$/.test(source));
    const groups = new Map(), weatherSources=[],homeyWeatherSources=[],defaultWeatherSources=[],weatherHistorySources=[];
    const groupSources=requested.filter(source=>source.startsWith('studio-media-group|'));
    const groupReads=groupSources.length?Promise.resolve().then(async()=>{
      const groups=groupSources.map(source=>{
        const id=source.split('|')[1];
        try{return {id,playerId:DevicePages.mediaPlayerId(decodeURIComponent(id))};}
        catch{return {id};}
      });
      const playerIds=groups.flatMap(({playerId})=>playerId?[playerId]:[]);
      if(!playerIds.length)return groups.map(({id})=>({id,value:[]}));
      const devices=await this.mediaGroups.previewDevices(playerIds);
      return Promise.all(groups.map(async ({id,playerId})=>{
        const rows=playerId?await this.mediaGroups.snapshot(playerId,undefined,devices).catch(()=>[]):[];
        return {id,value:rows.filter(row=>row.linked===true).map(row=>row.id)};
      }));
    }).catch(()=>groupSources.map(source=>({id:source.split('|')[1],value:[]}))):null;
    for(const source of requested) {
      const [id,capability]=source.split('|');
      if(id===SystemValues.id||id==='studio-media-group'||MqttModel.isMqtt(source))continue;
      if(OpenMeteo.isSource(source)){weatherSources.push(source);continue;}
      if(WeatherTemplates.isHistorySource(source)){weatherHistorySources.push(source);continue;}
      if(WeatherTemplates.isHomeyAppSource(source)){
        (id===WeatherTemplates.homeyDefaultId?defaultWeatherSources:homeyWeatherSources).push(source);
        continue;
      }
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(capability);
    }
    const rooms = [...groups.keys()].some(DevicePages.isLightRoom) ?
      LightRooms.read(this.app.api).catch(()=>new Map()) : null;
    const devices = await Promise.all([...groups].map(async ([id,ids])=>{
      if(Waste.isSource(id)){
        const schedule=await Waste.read(this.app.api,id,Configuration.dateTime(this.homey));
        return Waste.descriptor(id,'',schedule.values);
      }
      if(id===DevicePages.priceId)return {id,capabilities:[...(await this.priceReadings(ids.map(key=>id+'|'+key))).values()]};
      if(id==='studio-energy')return {id,capabilities:[await this.gridPower(750)]};
      if(id===DevicePages.batteryId)return {id,capabilities:await this.batteryReadings(750)};
      if(DevicePages.isLightRoom(id)){
        const capabilities=LightRooms.capabilities((await rooms).get(id)||[]);
        return {id,capabilities:ids.map(id=>capabilities.find(cap=>cap.id===id)||{id,value:null})};
      }
      if(id===DisplayModel.VARIABLE_SOURCE_ID){
        const variables=await Promise.allSettled(ids.map(id=>this.app.api.logic.getVariable({id})));
        return {id,name:translate(this.homey,'Homey-variabelen'),capabilities:variables.flatMap((result,index)=>
          result.status==='fulfilled'?[{id:ids[index],title:result.value.name,value:result.value.value,type:result.value.type,getable:true}]:[])};
      }
      const device=await this.app.api.devices.getDevice({id,$cache:false,$updateCache:false}).catch(()=>null);
      if(!device)return null;
      const mute=ids.includes('sonos_group_mute')?
        await this.mediaGroups.mute(device,null,allowed).catch(()=>require('./StudioMediaGroups').muteCapability(device)):null;
      return {id,name:device.name,capabilities:ids.flatMap(id=>{
        if(id==='sonos_group_mute')return mute?[{...mute,title:translate(this.homey,mute.title)}]:[];
        const cap=device.capabilitiesObj?.[id];
        return cap?[{id,title:cap.title||id,value:cap.value,type:cap.type,units:cap.units||'',getable:cap.getable,
          ...(cap.type==='enum'?{values:cap.values}:{})}]:[];
      })};
    }));
    const weatherReads=[];
    if(weatherSources.length)weatherReads.push(this.weather.readSources(weatherSources));
    if(homeyWeatherSources.length)weatherReads.push(this.homeyWeather.readSources(homeyWeatherSources));
    if(weatherHistorySources.length)weatherReads.push(this.weatherHistory.readSources(weatherHistorySources));
    if(defaultWeatherSources.length)weatherReads.push(this.homeyDefaultWeather.readSources(defaultWeatherSources));
    for(const result of await Promise.allSettled(weatherReads)){
      if(result.status!=='fulfilled')continue;
      for(const source of requested){
        const capability=result.value.get(source);
        if(!capability)continue;
        const [id]=source.split('|');
        let device=devices.find(item=>item?.id===id);
        if(!device){device={id,capabilities:[]};devices.push(device);}
        device.capabilities.push(capability);
      }
    }
    if(aggregates.length){
      const capabilities=new Map(devices.filter(Boolean).flatMap(device=>
        device.capabilities.map(cap=>[device.id+'|'+cap.id,cap])));
      for(const id of [DevicePages.solarId,DevicePages.energyFlowId,'studio-car']){
        const items=aggregates.filter(source=>source.startsWith(id+'|')).map(source=>
          id==='studio-car'?require('./StudioCar')(source,key=>capabilities.get(key),this.homey):
            DevicePages.derivedReading(source,key=>capabilities.get(key)));
        if(items.length)devices.push({id,capabilities:items});
      }
    }
    // Keep intermediate coordinates and raw charging times inside the controller.
    if(aggregates.some(source=>DevicePages.car.dependencies(source))){
      const visible=new Set(sources);
      for(const device of devices)if(device)device.capabilities=device.capabilities.filter(c=>visible.has(device.id+'|'+c.id));
    }
    if(groupReads)devices.push({id:'studio-media-group',capabilities:await groupReads});
    return {devices:devices.filter(Boolean)};
  }
  /** Reads the editor draft and its persisted revision. */
  async bootstrap(includeCatalogue = true) {
    const catalog=includeCatalogue ? await this.catalogue(true) : {homey:true,deviceChoices:true,selectiveLive:true,revisionOnly:true,devices:[],flows:[],zones:[]};
    const {state,syncRevision}=this.designs.readEditorDraft();
    const publication=panelPublications(this,state);
    const usesEnergy=state.panels.some(panel=>panel.pages?.some(page=>page.enabled&&
      DevicePages.resolve(state,page.templateId)?.kind==='energy'));
    await Promise.all([this.icons.recoverMissing(state),...(!includeCatalogue&&usesEnergy?[
      this.energyOverviewCharger().then(charger=>{catalog.energyCharger=charger;}).catch(error=>
        this.app.log('[Studio] Laadpaal ophalen mislukt:',error.message)),
    ]:[])]);
    const identities=this.homey.settings.get('studioPanelIdentities')||{};
    const devices=this.devices();
    const names=new Map(devices.map(device=>[device.getData().id,device.getName?.()]));
    const editable=this.placementDisplayState(state,publication);
    for(const panel of editable.panels)panel.name=names.get(panel.id)||panel.name;
    return { designSupport:require('../settings/design-support').describe('homey',require('../package.json').version),
      syncRevision, state:editable, catalog, customIcons:this.icons.list(), paired: devices.map(d => {
      const id=d.getData().id;
      return {id,ip:d.ip,firmware:d.firmwareVersion,mac:d.getSetting('mac')||identities[id]?.mac||'',
        handoverPending:!!this.desktopHandover(id)};
    }),
      status:this.status(state,publication,syncRevision), configuration:this.configuration(state,publication) };
  }
  placementDisplayState(state,publication=[]) {
    const byId=new Map(publication.map(status=>[status.id,status]));
    const applied=AppliedDesigns.runtime(this.homey.settings);
    return {...state,panels:state.panels.map(panel=>{
      const {dirty,lastSave,...layout}=panel;
      const status=byId.get(panel.id);
      const placed=applied[panel.id]?.state?.panels.find(item=>item.id===panel.id);
      if(status?.hasApplied&&layout.initialDeployPending===true){
        layout.initialDeployPending=false;
        delete layout.initialDesignSignature;
        delete layout.starterBase;
      }
      return {...layout,dirty:status?.needsDeploy??dirty,lastSave:placed?.lastSave??lastSave};
    })};
  }
  seed(palette=ColorPalette.defaults()) {
    const t=source=>translate(this.homey,source);
    const color=id=>ColorPalette.defaultId({palette},id);
    const icon=(name,x,y,width,id)=>({type:'icon',icon:name,x,y,width,iconColorId:color(id),align:1});
    const value=(name,x,y,width,fontSize=1)=>({type:'value',source:`${SystemValues.id}|${name}`,x,y,width,fontSize,align:1,showUnit:false});
    const screens=[
      {id:'home',name:t('Thuisoverzicht'),elements:[
        icon('home',6,6,17,'soft-yellow'),
        value('time',30,8,64,2),
        value('date',6,38,88),
        value('time_zone',6,58,88),
        value('panel_ip',6,78,88),
      ]},
      {id:'weather',name:t('Buiten'),elements:[icon('sun',7,9,30,'soft-yellow'),icon('temperature',59,14,19,'soft-blue'),value('time',7,65,86,2)]},
    ];
    const modules=[
      {id:'kitchen-lights',name:t('Keuken'),top:t('Keuken'),left:t('Licht'),right:t('Verwarming'),icons:['bulb','heat'],faceColors:[color('soft-yellow'),color('bright-orange')],actions:['none','none']},
      {id:'living-room',name:t('Woonkamer'),top:t('Woonkamer'),left:t('Televisie'),right:t('Muziek'),icons:['tv','music'],faceColors:[color('soft-blue'),color('lavender')],actions:['none','none']},
      {id:'outside',name:t('Buiten'),top:t('Buiten'),left:t('Verlichting'),right:t('Voordeur'),icons:['sun','door'],faceColors:[color('soft-yellow'),color('soft-green')],actions:['none','none']},
    ];
    if (!palette.some(c=>c.id==='soft-blue') || !palette.some(c=>c.id==='warm-white')) {
      for (const module of modules) module.ledColors=[0,1].map(()=>({on:color('soft-blue'),off:null,pulseColor:color('warm-white')}));
    }
    return {version:1,screens,modules:[...modules,...require('./StudioPresets').modules(this.homey,palette)],panels:[],palette:clone(palette)};
  }
  /** Preserves the existing Studio save entry point. */
  save(incoming,expectedRevision) {
    return this.designs.save(incoming,expectedRevision);
  }
  designSignature(state,id,livePriceTemplates=new Set()) {
    const p=state?.panels.find(p=>p.id===id);if(!p)return '';
    const screens=new Set(p.pages.flatMap(pg=>ButtonFaces.pageScreenIds(state,pg))),modules=new Set(p.pages.flatMap(pg=>pg.modules.slice(0,p.count)));
    const deviceSettings=p.deviceSettings && {...p.deviceSettings};
    if (deviceSettings) delete deviceSettings.displayButtonEvents;
    const templateIds=DevicePages.templateIdsForPanel(state,id);
    const pageTemplates=(state.pageTemplates||[]).filter(template=>templateIds.has(template.id)).map(template=>{
      if(!livePriceTemplates.has(template.id)||template.kind!=='energy')return template;
      const design={...template};
      for(const field of DevicePages.energyPriceSettings)delete design[field];
      return design;
    });
    const pages=p.pages.map(({parkedModules,canvasPosition,...page})=>{
      const kind=DevicePages.resolve(state,page.templateId)?.kind;
      if(page.devices&&kind==='media'){
        page.devices=page.devices.map(({favorites,favoriteCategories,groups,...device})=>device);
      }
      if(page.devices&&kind==='cover'){
        page.devices=page.devices.map(({id,name})=>({id,name}));
      }
      return page;
    });
    return JSON.stringify({...(pageTemplates.length?{pageTemplates}:{}),panel:{...p,deviceSettings,name:undefined,dirty:undefined,lastSave:undefined,initialDeployPending:undefined,initialDesignSignature:undefined,starterBase:undefined,barSlots:undefined,pages},screens:state.screens.filter(s=>screens.has(s.id)).map(s=>({...s,elements:s.elements.map(DisplayModel.normalize)})),modules:state.modules.filter(m=>modules.has(m.id)),...(state.globalElements?.length?{globalElements:state.globalElements.map(DisplayModel.normalize)}:{}),palette:ColorPalette.colors(state)});
  }
  /** Reports the published designs and their last known panel status. */
  status(state,publication=state!==undefined?panelPublications(this,state):
    this.sync.storedPublication().map(({id,...versions})=>({id,...this.publication(null,id,versions)})),
    syncRevision=state===undefined?this.sync.revision():this.sync.revision(state)) {
    const applied=Object.entries(AppliedDesigns.runtime(this.homey.settings));
    const transport=this.app.runtime?.httpPanels;
    const devices=applied.length&&(transport||this.incidentPages)?this.devices():[];
    const panels=applied.map(([id,design])=>{
      const device=devices.find(candidate=>candidate.getData().id===id);
      return {id,at:design.at,pageCount:design.pageCount,active:design.active,verified:design.verified,
        connected:transport?.status(device?.nativeId||id).connected||false,
        incidentPage:this.incidentPages?.pageConfirmation(device)};
    });
    return {syncRevision,busy:this.busy,
      mqttDiagnostics:{subscriptions:[...(this.app.runtime?.mqtt?.subscriptions?.values()||[])].map(source=>({broker:source.config.broker,waiting:source.latest?.value==null}))},
      events:this.events.slice(-15),publication,panels};
  }
  verifyMqtt(encoded,action=false,warnings) {
    const config=MqttModel.decode(encoded),error=MqttModel.check(config,action);
    if(error)throw new Error(error);
    const brokers=this.homey.settings.get('brokerConfigurationItems')||[];
    if(!brokers.some(b=>b.brokerid===config.broker&&b.enabled)) {
      if(!warnings)throw new Error('De gekozen MQTT-server bestaat niet of is uitgeschakeld.');
      warnings.add(`MQTT-server “${config.broker}” bestaat niet of is uitgeschakeld. Dit ontwerp gebruikt nog waarden of acties van deze server. Deze werken niet zolang de server ontbreekt of uitgeschakeld is. De configuratie wordt wel verstuurd.`);
    }
    return config;
  }
  previewMqtt(source) {
    this.verifyMqtt(source);
    return (this.app.runtime.mqtt || this.app.runtime.externalMqtt()).preview(source);
  }
  async readConfirmed(d, options) {
    const c = await d.readPanelConfiguration(options);
    if (!c || typeof c !== 'object' || c.info?.id !== d.getData().id) throw new Error('Paneel kon niet betrouwbaar worden geïdentificeerd. Er is niets verstuurd.');
    return c;
  }
  deploymentInfo(job) {
    return this.placement.deploymentInfo(job);
  }
  startDeployment(id,operationId=undefined,resetDefault=false,handover,expectedRevision) {
    return this.placement.startDeployment(id,operationId,resetDefault,handover,expectedRevision);
  }
  deploymentStatus(operationId) {
    return this.placement.deploymentStatus(operationId);
  }
  async readNativeSwitchStates(switches) {
    const sources = new Set(switches.map(entry => entry.source));
    const devices = new Map();
    const states = new Map();
    await Promise.all([...sources].map(async source => {
      const [id, capability] = source.split('|');
      if (!devices.has(id))
        devices.set(id, Promise.resolve().then(() => this.app.getHomeyDeviceById(id)).catch(() => null));
      const device = await devices.get(id);
      const value = capability==='sonos_group_mute'?
        await this.mediaGroups.mute(device).then(item=>item.value).catch(()=>undefined):
        device?.capabilitiesObj?.[capability]?.value;
      if (device?.available !== false && typeof value === 'boolean') states.set(source,value);
    }));
    return states;
  }
  async deployNative(device,options) {
    return this.placement.deployNative(device,options);
  }
  confirmPanelPlacement(device,token,size) {
    return this.placement.confirmPanelPlacement(device,token,size);
  }
  observePanelDesign(device,token,size) {
    return this.placement.observePanelDesign(device,token,size);
  }
  resumeNativeBindings(device,id,stopping,token,pageCount,reuse=false) {
    return require('./features/live-values/resume-placement')(this,device,id,stopping,token,pageCount,reuse);
  }
  async deploy(id, options={}) {
    return this.placement.deploy(id,options);
  }
  async retireDiagnosticsOnPanel(device) {
    return this.placement.retireDiagnosticsOnPanel(device);
  }
  async restore(id) {
    return this.placement.restore(id);
  }
  /** Executes a preview action from Studio or a linked editor. */
  testButtonAction(action) {
    return this.buttonActions.testButtonAction(action);
  }
  /** Executes an action granted to a linked controller. */
  executeButtonAction(action) {
    return this.buttonActions.executeButtonAction(action);
  }
  /** Applies a capability command received by a Homey panel device. */
  runCapabilityButtonAction(deviceId,capabilityId,nextValue) {
    return this.buttonActions.runCapabilityButtonAction(deviceId,capabilityId,nextValue);
  }
  /** Routes input received from a physical panel. */
  handleButton(device,message) {
    return this.panelInput.handleButton(device,message);
  }

}
module.exports=Studio;
