'use strict';
const HueConnection=require('./hue-connection.cjs');
const LocalPreview=require('./local-preview.cjs');
const PanelWorkspace=require('./panel-workspace.cjs');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const StudioMqtt = require('../vendor/studio/lib/StudioMqtt');
const DesktopIncidentPages=require('./features/incidents/DesktopIncidentPages.cjs');
const Palette = require('../vendor/studio/settings/color-palette');
const MqttModel = require('../vendor/studio/settings/mqtt-model');
const ConfigSchema = require('../vendor/studio/settings/config-schema');
const DateTimeLanguage=require('../vendor/studio/settings/date-time-language');
const {DEFAULT_SERVER,validateServer}=require('../vendor/studio/lib/native/panel-clock');
const SystemValues = require('../vendor/studio/settings/system-values');
const StudioLanguage = require('../vendor/studio/settings/studio-language');
const {Panels}=require('./panels.cjs');
const panelRoute=require('./panel-route.cjs');
const {interfaces,discoveryNetworks}=require('./local-networks.cjs');
const HomeyConnection=require('./homey-connection.cjs');
const {HomeAssistantConnection,websocketAddress}=require('./home-assistant-link.cjs');
const {discoverHomeAssistant,verifyHomeAssistantHttps}=require('./discovery.cjs');
const {DesktopFirmware}=require('./desktop-firmware.cjs');
const {bundledFirmware}=require('./bundled-firmware.cjs');
const OpenMeteo=require('../vendor/studio/lib/OpenMeteo');
const StudioDiagnostics=require('../vendor/studio/lib/StudioDiagnostics');
const StudioDiagnosticLog=require('../vendor/studio/lib/StudioDiagnosticLog');
const DesktopStorage=require('./features/storage/DesktopStorage.cjs');
const DesktopPlacement=require('./features/placement/DesktopPlacement.cjs');
const amsterdam={name:'Amsterdam',latitude:52.3676,longitude:4.9041,timeZone:'Europe/Amsterdam',countryCode:'NL'};
// Keep resolving the source IDs already used by older designs. Never infer a home from them.
const legacyWeatherPlaces=[amsterdam,{...amsterdam,provider:'buienradar-gps'}];
const clone = value => structuredClone(value);
const sameSecret = (left, right) => {
  const a = Buffer.from(String(left || '')), b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
};
function seed({demo=false}={}) {
  const source = MqttModel.encode({broker:'desktop',topic:'studio/demo/temperature',type:'number',format:'plain',path:''});
  const lamp = MqttModel.encode({broker:'desktop',topic:'studio/demo/lamp/set',payload:'ON',event:'click'});
  const off = MqttModel.encode({broker:'desktop',topic:'studio/demo/lamp/set',payload:'OFF',event:'click'});
  return {version:1,palette:Palette.defaults(),screens:[
    {id:'welcome',name:"Welcome home",elements:[
      {type:'icon',icon:'home',x:7,y:8,width:22,iconColorId:'soft-yellow',align:1},
      {type:'value',source:'studio-system|time',x:34,y:10,width:58,fontSize:2,align:1,showUnit:false},
      {type:'text',text:"Welcome home",x:8,y:43,width:84,fontSize:1,align:1},
      {type:'value',source,x:8,y:65,width:84,fontSize:2,align:1,unit:'°C',showUnit:true,rounding:1}]},
    {id:'quiet',name:"Relax",elements:[
      {type:'icon',icon:'music',x:36,y:12,width:28,iconColorId:'soft-blue',align:1},
      {type:'text',text:"Time to relax",x:8,y:57,width:84,fontSize:1,align:1}]}],
    modules:[
      {id:'demo-light',name:"MQTT demo lamp",top:"Demo lamp",left:"On",right:"Off",icons:['bulb','bulb'],faceColors:['soft-yellow','slate'],actions:[lamp,off]},
      {id:'pages',name:"Browse",top:"Pages",left:"Previous",right:"Next",icons:['home','music'],actions:['previous','next']}],
    panels:demo?[{id:'desktop-demo',name:"My first Button+",room:"Demo panel · local",count:2,demo:true,mainColorId:'bright-white',deviceSettings:{},dirty:true,pages:[
      {id:'home',name:"Home",enabled:true,screen:'welcome',modules:['demo-light','pages']},
      {id:'relax',name:"Relax",enabled:true,screen:'quiet',modules:['demo-light','pages']}]}]:[]};
}
class Runtime {
  #storage;

  /** Wires the Desktop services to the local profile and platform connections. */
  constructor(directory,{secrets,profile}={}) {
    this.directory=directory;this.logs=[];
    this.placement=new DesktopPlacement(this);
    this.jobs=this.placement.jobs;
    this.#storage=new DesktopStorage(directory,{profile,seed,onCleanupError:error=>this.log(error.message)});
    this.file=this.#storage.file;
    this.designVersions=this.#storage.designVersions;
    this.#storage.initializeDesigns(this.dateTime(),id=>this.placedTemplateIds(id));
    this.weather=new OpenMeteo({defaultPlaces:legacyWeatherPlaces,load:()=>this.data.weatherLocations||[],save:value=>{this.data.weatherLocations=value;this.persist();}});
    this.homey=new HomeyConnection(this);
    this.homeAssistant=new HomeAssistantConnection(this,secrets);
    this.hue=new HueConnection(this,secrets);
    this.firmware=new DesktopFirmware(this);
    this.icons=new (require('./custom-icons.cjs').DesktopIcons)(this);
    const diagnosticsFile=path.join(directory,'studio-diagnostics.json');
    this.diagnostics=new StudioDiagnostics({
      app:{controller:'desktop',version:require('../package.json').version,platform:process.platform,node:process.version},
      log:new StudioDiagnosticLog({
        file:path.join(directory,'studio-diagnostics.ndjson'),
        loadLegacy:()=>fs.existsSync(diagnosticsFile)?JSON.parse(fs.readFileSync(diagnosticsFile,'utf8')):null,
        clearLegacy:()=>fs.rmSync(diagnosticsFile,{force:true}),
      }),
      onStorageError:()=>this.log('Studio diagnostics storage failed.'),
      metrics:()=>({mqttClients:this.mqtt.clients.size,mqttConnected:[...this.mqtt.clients.values()].filter(client=>client.connected).length,
        mqttSubscriptions:this.mqtt.subscriptions.size, panelRepliesPending:this.panels?.native?.pending.size||0,
        ...(this.panels?.liveValues?.metrics()??{renderQueueDepth:0,renderUpdatesCoalesced:0,panelWeatherReads:0}),
        radarRequests:this.weather.radar.pending.size, panelOperation:this.operationBusy===true, usbOperation:this.usbBusy===true}),
    });
    this.weather.radar.observe=(event,provider,detail)=>this.diagnostics.limited(event,provider,detail);
    this.mqtt=new StudioMqtt(()=>{}, error=>{this.diagnostics.error('mqtt',error);this.log(error.message);});
    this.incidents=new DesktopIncidentPages({
      data:this.data,mqtt:this.mqtt,persist:()=>this.persist(),
      getPanels:()=>this.panels,onError:error=>this.diagnostics.error('studio-incidents',error),
    });
    this.mqtt.observe=(event)=>this.diagnostics.limited(event,'mqtt');
    this.mqtt.observeTraffic=(direction,bytes)=>this.diagnostics.mqtt(direction,bytes);
    this.#storage.cleanupLegacyProfile();
  }
  /** Provides the active profile to the existing Desktop adapters. */
  get data() { return this.#storage.data; }
  /** Sets the active profile for existing callers that replace it. */
  set data(value) { this.#storage.data=value; }
  log(message) { this.logs.push({at:new Date().toISOString(),message});this.logs=this.logs.slice(-100); }
  /** Persists the active configuration through the Desktop storage component. */
  persist() { this.#storage.persist(); }
  /** Starts the local broker and periodic runtime work. */
  async start() {
    if(this.data.logEnabled===true)this.diagnostics.enable({startup:true});
    try {
      await this.startController();
      this.diagnostics.record('process-ready');
    } catch(error) {
      this.diagnostics.error('startup',error);
      this.diagnostics.stop('startup-failed');
      throw error;
    }
  }
  async startController() {
    require('mqtt-packet').writeToStream.cacheNumbers = false;
    const {Aedes}=await import('aedes');
    this.broker=await Aedes.createBroker();
    this.broker.authenticate=(client,user,password,done)=>{
      if(user==='studio'&&sameSecret(password?.toString(),this.data.credential)){client.studioOwner=true;return done(null,true);}
      done(null,false);
    };
    this.broker.authorizePublish=(client,_packet,done)=>done(client?.studioOwner?null:new Error("MQTT topic not allowed."));
    this.broker.authorizeSubscribe=(client,subscription,done)=>done(null,client?.studioOwner?subscription:null);
    this.broker.on('clientError',(_client,error)=>this.log(error.message));
    this.server=net.createServer(this.broker.handle);
    await new Promise((resolve,reject)=>{this.server.once('error',reject);this.server.listen(0,'127.0.0.1',resolve);});
    this.local={brokerid:'desktop',url:'mqtt://127.0.0.1',port:this.server.address().port,wsport:0,username:'studio',password:this.data.credential,enabled:true,protected:true};
    this.configure();
    const client=this.mqtt.clients.get('desktop');
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Local MQTT server could not start.")),8000);
      client.once('connect',()=>{clearTimeout(timer);resolve();});
    });
    client.subscribe('studio/demo/lamp/set');
    client.on('message',(topic,payload)=>{
      if(topic!=='studio/demo/lamp/set')return;
      const value=payload.toString();if(!['ON','OFF'].includes(value))return;
      this.mqtt.publish('desktop','studio/demo/lamp/state',value,false,true).catch(error=>this.log(error.message));
    });
    this.temperature=21.4;
    await this.mqtt.publish('desktop','studio/demo/temperature',this.temperature,false,true);
    await this.mqtt.publish('desktop','studio/demo/lamp/state','OFF',false,true);
    this.timer=setInterval(()=>{
      this.incidents.tick();
      this.temperature=Math.round((21.4+Math.sin(Date.now()/30000)*0.5)*10)/10;
      this.mqtt.publish('desktop','studio/demo/temperature',this.temperature,false,true).catch(error=>this.log(error.message));
    },5000);
    if(this.data.hueConnection)this.hue.run('GET','/desktop/hue').catch(()=>{/* Retry on status check or placement. */});
    this.panels=new Panels(this);await this.panels.start();
    if(this.data.firmwareReleases?.token)this.firmware.releases.start();
    this.persist();return this;
  }
  /** Applies the broker settings before refreshing incident subscriptions. */
  configure() {
    this.mqtt.configure([this.local,...this.data.brokers].filter(Boolean),{eager:['desktop']});
    this.incidents.syncSources();
  }
  /** Reports templates retained by active or pending placement. */
  placedTemplateIds(id) { return this.placement.placedTemplateIds(id); }
  /** Indicates whether a changed temperature correction requires placement. */
  temperaturePlacementPending(id) { return this.placement.temperaturePlacementPending(id); }
  /** Combines panel connectivity with the current placement status. */
  publication() {
    return this.data.state.panels.map(panel=>{
      const {id,demo}=panel;
      const record=this.data.hardware.panels[id];
      const live=this.panels?.live.get(id);
      return {
        id,appliedTemplateIds:this.placedTemplateIds(id),
        missing:!demo&&!record,available:demo||live?.available===true,barSlots:live?.barSlots,
        connectors:live?.connectors??record?.connectors,firmware:demo?"Demo panel":live?.firmware||record?.firmware,
        demo:demo===true,ip:record?.address,usbBootWarning:record?.usbBootWarning,
        configurationRevision:record?.configurationRevision,sleepState:live?.sleepState,
        diagnostics:{...live,temperatureOffset:SystemValues.temperatureOffset(record?.temperatureOffset)},
        ...this.placement.publicationStatus(panel),transport:this.panels?.httpPanels?.status(id),
        settings:panel.deviceSettings||{},brightness:80,
      };
    });
  }
  /** Checks the applied design against the confirmation from the panel. */
  confirmedPlacement(id) { return this.placement.confirmedPlacement(id); }
  /** Lists the templates used by one saved or applied design. */
  templatesForPanel(id,state=this.data.state) { return this.placement.templatesForPanel(id,state); }
  /** Compares the saved revision with the last placement. */
  matchesPlacement(id) { return this.placement.matchesPlacement(id); }
  /** Returns the stable signature for a panel design. */
  signature(id,state=this.data.state,includeTemplates=true) { return this.placement.signature(id,state,includeTemplates); }
  configuration() { return {schema:ConfigSchema,dateTime:this.data.dateTime,logEnabled:this.data.logEnabled===true,defaultBroker:'desktop',panels:this.publication(),
    brokers:[this.local,...this.data.brokers].filter(Boolean).map(({password,...b})=>{
      const client=this.mqtt.clients.get(b.brokerid);
      return {...b,hasPassword:!!password,active:!!client,connected:client?.connected===true};
    })}; }
  /** Returns the device and incident data expected by the local editor. */
  editorCatalogue(includeWeather = true) {
    const capabilities=SystemValues.capabilities(this.data.dateTime)
      .map(capability=>({...capability,title:StudioLanguage.message(capability.title,'en')}));
    const device={id:SystemValues.id,name:'This panel',zone:null,capabilities};
    const weather=includeWeather?this.weather.availablePlaces().map(place=>this.weather.device(place)):[];
    return {homey:false,selectiveLive:true,devices:[device,...weather],flows:[],zones:[],...this.incidents.catalogue()};
  }
  bootstrap(includeCatalogue = true) {
    return {designSupport:require('../vendor/studio/settings/design-support').describe('desktop',require('../package.json').version),
      state:clone(this.data.state),syncRevision:this.revision(),catalog:this.editorCatalogue(includeCatalogue),
      customIcons:this.data.customIcons||[],configuration:this.configuration()};
  }
  /** Returns the revision used by the existing local editor routes. */
  revision() { return this.#storage.revision(); }
  /** Applies the editor's existing revision check. */
  checkRevision(expectedRevision) { this.#storage.checkRevision(expectedRevision); }
  /** Saves a local design and returns the current panel publication status. */
  save(state) {
    const saved=this.#storage.save(state,{
      busy:this.resettingPanel||this.transferringPanel,
      placedTemplateIds:id=>this.placedTemplateIds(id),
      validateSources:(design,id)=>this.panels.validateSources(design,id),
      syncSources:()=>this.incidents.syncSources(),
    });
    return {...saved,publication:this.publication()};
  }
  /** Validates MQTT settings using the rules shared with backup import. */
  validateBrokers(brokers) { return this.#storage.validateBrokers(brokers); }
  /** Prepares an uploaded backup using the configured icon and clock adapters. */
  parseBackup(backup) { return this.#storage.parseBackup(backup,this.#backupOptions()); }
  dateTime(value) {
    const current=this.data.dateTime;
    const langCode=DateTimeLanguage.standalone(value?.langCode??current?.langCode);
    const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    return {
      ...DateTimeLanguage.automatic(langCode,timeZone),
      ntpServer:validateServer(value?.ntpServer??current?.ntpServer??DEFAULT_SERVER),
    };
  }
  /** Exports the current or pre-import backup through the existing Desktop entry point. */
  exportBackup(previous=false) { return this.#storage.exportBackup(previous); }
  /** Supplies the panel firmware read-back for the existing backup check. */
  async checkBackupFirmware(state) {
    return this.#storage.checkBackupFirmware(state,async id=>(await this.panels.native.readDiagnostics(id)).firmware);
  }
  /** Supplies runtime adapters used by the local backup workflow. */
  #backupOptions() {
    return {
      validateIcons:icons=>this.icons.validateBackup(icons),
      formatDateTime:value=>this.dateTime(value),
      checkFirmware:state=>this.checkBackupFirmware(state),
      isBusy:()=>this.operationBusy||this.usbBusy||this.firmware.busy,
      activate:()=>{
        this.configure();
        return this.bootstrap();
      },
    };
  }
  /** Starts placement through the existing Desktop entry point. */
  deploy(panelId,operationId,resetDefault=false) { return this.placement.start(panelId,operationId,resetDefault); }
  #homeAssistantDiscovery;
  /** Shares the active search if the connection dialog was opened again while it was running. */
  #discoverHomeAssistant() {
    this.#homeAssistantDiscovery??=discoverHomeAssistant(['http://127.0.0.1:8123'],{
      includeUnverified:true,
      getScanNetworks:()=>discoveryNetworks(interfaces(),this.panels?.httpPanels?.address),
      accepts:url=>{
        try{websocketAddress(url);return true;}
        catch{return false;}
      },
    }).finally(()=>{this.#homeAssistantDiscovery=undefined;});
    return this.#homeAssistantDiscovery;
  }
  async dispatch(method,route,body={}) {
    const work=()=>this.dispatchRequest(method,route,body);
    return this.data.homeyConnection&&route.startsWith('/studio')?work():this.diagnostics.route(method,route,work);
  }
  /** Saves both local weather sources together without contacting a connected controller. */
  async #starterWeather({controller,action,query,location}) {
    if(!['home','search','select'].includes(action))throw new Error('Invalid weather request.');
    if(controller!=='desktop')throw new Error('Invalid controller.');
    if(action==='search')return this.weather.search(query);
    if(this.data.starterHome||action==='home')return this.data.starterHome||null;
    const place=OpenMeteo.location({...location,provider:'open-meteo'});
    if(!place.latitude&&!place.longitude)throw new Error('Choose a valid place.');
    const previous=this.data.weatherLocations;
    const places=new Map(this.weather.list().map(item=>[item.id,item]));
    for(const source of [place,OpenMeteo.location({...place,provider:'buienradar-gps'})])places.set(source.id,source);
    this.data.weatherLocations=OpenMeteo.locations([...places.values()]);
    this.data.starterHome={...place,radar:true};
    try{this.persist();}
    catch(error){delete this.data.starterHome;this.data.weatherLocations=previous;throw error;}
    return this.data.starterHome;
  }
  async dispatchRequest(method,route,body) {
    if(method==='POST'&&route==='/desktop/pair-controller')
      return require('./features/panel-connection/PairController.cjs').pairController(this,body);
    if(method==='POST'&&route==='/desktop/pair'&&body.weather)return this.#starterWeather(body.weather);
    if(method==='GET'&&route==='/desktop/firmware/bundled')return {version:bundledFirmware().version};
    if(method==='GET'&&route==='/desktop/firmware/bundled/file')return Uint8Array.from(bundledFirmware().file);
    if(route==='/desktop/panel-workspaces'&&method==='GET'){
      this.panelWorkspace??=new PanelWorkspace(this);
      return this.panelWorkspace.index();
    }
    if(route==='/desktop/allow-template-devices'&&method==='POST')
      return this.homey.call(method,'/studio/controller/allow-template-devices',body);
    if(route==='/desktop/panel-workspace'&&['GET','POST'].includes(method)){
      this.panelWorkspace??=new PanelWorkspace(this);
      return this.panelWorkspace.request(method,body);
    }
    const assistantWorkspaceRoutes={'/desktop/ha/panel-devices':'devices','/desktop/ha/panel-catalogue':'catalogue',
      '/desktop/ha/panel-artwork':'artwork','/desktop/ha/panel-values':'values','/desktop/ha/panel-place':'place'};
    if(Object.hasOwn(assistantWorkspaceRoutes,route)){
      this.panelWorkspace??=new PanelWorkspace(this);
      return this.panelWorkspace.assistant(method,body,assistantWorkspaceRoutes[route]);
    }
    if(route==='/desktop/panel-preview'&&method==='POST'){
      const {panelId,sources,action}=body;
      return this.homey.call('POST','/studio/controller/panel-preview',{panelId,sources,action});
    }
    if(route==='/desktop/panel-workspace/discard'&&method==='POST'){
      this.panelWorkspace??=new PanelWorkspace(this);
      return this.panelWorkspace.request('GET',body,true);
    }
    if(route==='/desktop/hue'||route.startsWith('/desktop/hue/'))return this.hue.run(method,route,body.address);
    if(method==='GET'&&route==='/desktop/ha/link')return this.homeAssistant.status();
    if(method==='POST'&&route==='/desktop/ha/link')return this.homeAssistant.link(body.url,body.token);
    if(method==='POST'&&route==='/ha/discover')return this.#discoverHomeAssistant();
    if(method==='POST'&&route==='/ha/discover/verify')return verifyHomeAssistantHttps(body.url);
    if(method==='POST'&&route==='/desktop/ha/refresh')return this.homeAssistant.refresh();
    if(method==='GET'&&route==='/desktop/ha/transfer-panels')
      return this.homeAssistant.connected ? require('./home-assistant-handover.cjs').offers(this) : [];
    if(method==='POST'&&route==='/desktop/ha/transfer-panel')
      return require('./home-assistant-handover.cjs').transfer(this,body.panelId,body.mode);
    if(method==='POST'&&route==='/desktop/ha/disconnect')return this.homeAssistant.disconnect();
    if(method==='POST'&&route==='/desktop/homey/connect'){
      if(this.operationBusy||this.usbBusy||this.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
      const result=await this.homey.connectForSetup(body.connection);
      void this.homeAssistant.connectPeers();
      return result;
    }
    if(method==='POST'&&route==='/desktop/homey/sync-panel')return this.homey.syncPanel(body.panelId);
    if(method==='GET'&&route==='/desktop/homey/sync-panels')return this.homey.setupPanels(await this.homey.load(false,true));
    if(method==='GET'&&route==='/desktop/homey/prepare-pairing')return this.homey.prepareHomeyPairing();
    if(method==='GET'&&route==='/desktop/homey/reload')return this.homey.load(false,true);
    if(method==='POST'&&route==='/desktop/homey/resolve-conflict')return this.homey.resolveConflict(body);
    if(method==='POST'&&route==='/desktop/homey/disconnect')return this.homey.disconnect();
    if(method==='POST'&&route==='/desktop/configuration/read'){await this.panels.recoverConfiguration(body.panelId);return this.bootstrap();}
    if(method==='GET'&&route==='/desktop/homey/draft')return this.data.homeyDraft||this.data.homeyRetainedDraft||null;
    if(method==='POST'&&route==='/studio/firmware/releases'&&body.action?.startsWith('upgrade-')){
      if(!this.data.homeyConnection){
        if(body.action==='upgrade-status')return this.firmware.status(body.operationId);
        return this.firmware.upgrade.request(body);
      }
      const result=await this.homey.dispatch(method,route,body);
      if(body.action==='upgrade-plan'&&result.requiresBackup){
        const original=this.firmware.originalBackup(result.mac);
        if(original)return this.homey.dispatch(method,route,{...body,action:'upgrade-backup',mac:original.mac,sha256:original.backupSha256});
      }
      return result;
    }
    if(method==='POST'&&route==='/studio/live/artwork'){
      if(this.data.homeyConnection){
        try{return await this.homey.request('/request',{method,route,payload:{source:body.source,preference:body.preference,key:body.key}},
          this.data.homeyConnection.token,this.data.homeyConnection,AbortSignal.timeout(11000));}
        catch(error){if(error.statusCode!==404)throw error;}
      }
      if(body.preference==='camera')return {};
      this.artworkResolver??=require('./media-players.cjs').resolver();
      return require('../vendor/studio/lib/MediaArtwork').preview(body,source=>this.artworkResolver(source,this.data.homeyConnection?body.localName:undefined));
    }
    if(this.data.homeyConnection&&route.startsWith('/studio'))return this.homey.dispatch(method,route,body);

    if(method==='POST'&&route==='/studio/incidents/dismiss')
      return this.incidents.dismissEditor(body?.key,body?.generation);
    if(method==='POST'&&route==='/studio/diagnostics'){
      if(body.action==='migrate-layout'){
        if(!/^[a-f0-9]{64}$/.test(body.backupSha256||'')||this.operationBusy||this.usbBusy||this.firmware?.busy||
           this.data.hardware.panels[body.panelId]?.kind!=='studio')
          throw new Error('Controleer de geverifieerde USB-back-up en wacht tot Studio klaar is.');
        const hardware=await this.panels.native.readInventory(body.panelId);
        if(hardware.firmware!=='0.3.237'||hardware.diagnostics?.appBytes!==0x200000)
          throw new Error('Dit paneel draait de overgangsfirmware niet op de oude indeling.');
        const {migrateFirmwareLayout}=require('../vendor/studio/lib/native/FirmwareUpdate');
        return migrateFirmwareLayout(this.panels.native,body.panelId);
      }
      if(body.action==='panel-permanent-incidents')return this.incidents.permanentForPanel(body.panelId,body.key);
      if(body.action==='panel-permanent-selection')return this.incidents.permanentForPanel(body.panelId,undefined,body);
      if(body.action==='panel-restart')return this.panels.restartPanel(body.panelId);
      if(body.action==='panel-hardware'){
        if(this.data.hardware.panels[body.panelId]?.kind!=='studio')throw new Error('Dit paneel is niet gekoppeld aan Button+ Studio.');
        return this.panels.native.readInventory(body.panelId);
      }
      return this.diagnostics.request(body);
    }
    if(method==='GET'&&route==='/studio/weather/home')return null;
    if(method==='POST'&&route==='/studio/weather/search')return this.weather.search(body.query,body.provider);
    if(method==='POST'&&route==='/studio/weather/select')return this.weather.select(body.location);
    if(method==='GET'&&route==='/studio/editor')return this.bootstrap(false);
    if(method==='POST'&&route==='/studio/live/recent')return require('../vendor/studio/lib/RecentValues')(this).request(body);
    if(method==='POST'&&route==='/studio/live/values')return LocalPreview.values(this,body.sources);
    if(method==='GET'&&['/studio/live','/studio/editor/catalogue'].includes(route)){
      await this.weather.catalogue();return LocalPreview.catalogue(this);
    }
    if(method==='POST'&&route==='/studio/icons/upload')return this.icons.upload(body);
    if(method==='POST'&&route==='/studio/icons/remove')return this.icons.remove(body.id);
    if(method==='POST'&&route==='/studio/icons/sync')return this.icons.sync(body.panelId);

    if(method==='POST'&&['/desktop/pair','/studio/backup/import','/studio/configuration'].includes(route)&&(this.operationBusy||this.usbBusy))throw new Error("Wait for the panel operation to finish.");
    if(method==='POST'&&route==='/studio/firmware/releases')return this.firmware.releases.request(body);
    if(method==='POST'&&route==='/studio/firmware/upload')return this.firmware.upload(body);
    if(method==='POST'&&route==='/studio/firmware/start')return this.firmware.start(body.operationId);
    if(method==='GET'&&route.startsWith('/studio/firmware/status/'))return this.firmware.status(decodeURIComponent(route.split('/').at(-1)));

    if(method==='GET'&&route==='/studio'){await this.weather.catalogue();return this.bootstrap();}
    if(method==='GET'&&route==='/desktop/networks'){
      const networks=interfaces();
      const bound=this.panels?.httpPanels?.address;
      // Preserve a working listener, otherwise prefer the default route without sending traffic.
      const preferred=networks.some(item=>item.address===bound)?bound:
        networks.length>1?await panelRoute('192.0.2.1'):null;
      networks.sort((a,b)=>Number(b.address===preferred)-Number(a.address===preferred));
      return {networks};
    }
    if(method==='POST'&&route==='/desktop/discover')return this.panels.startScan(body.localAddress);
    if(method==='GET'&&route.startsWith('/desktop/discover/'))return this.panels.scanStatus(route.split('/').at(-1));
    if(method==='POST'&&route==='/desktop/inspect')return this.panels.inspectForPair(body.address,{verifyOwnership:true});
    if(method==='POST'&&route==='/desktop/sleep')return body.mode?this.panels.controlSleep(body.panelId,body.mode):this.panels.readSleepState(body.panelId);
    if(method==='POST'&&route==='/desktop/pair')return this.panels.pair(body);
    if(method==='POST'&&route==='/studio/panel/remove')return this.panels.remove(body.panelId);
    if(method==='GET'&&route==='/desktop/media-players'){
      const players=await require('./media-players.cjs').discover();
      return [...players.values()].map(({name,status})=>({name,status}));
    }
    if(method==='GET'&&route==='/desktop/info')return {version:require('../package.json').version,directory:this.directory,port:this.local.port,temperature:this.temperature,logs:this.logs.slice(-10)};
    if(method==='GET'&&route==='/studio/configuration')return this.configuration();
    if(method==='GET'&&route==='/studio/status'){
      const publication=this.publication();
      return {panels:publication,publication,busy:this.operationBusy===true||this.usbBusy===true};
    }
    if(method==='POST'&&route==='/desktop/panels'){
      if(typeof body.name!=='string'||!body.name.trim()||body.name.length>40||![1,2,3,4,5].includes(body.count))throw new Error("Enter a panel name and 1–5 button modules.");
      if(this.data.state.panels.length>=13)throw new Error("Maximum 13 demo panels.");
      const panel=seed({demo:true}).panels[0];panel.id='demo-'+randomBytes(6).toString('hex');panel.name=body.name.trim();panel.count=body.count;
      for(const page of panel.pages)page.modules=Array.from({length:body.count},(_,i)=>this.data.state.modules[i%this.data.state.modules.length]?.id||'');
      this.data.state.panels.push(panel);this.persist();return this.bootstrap();
    }
    if(method==='POST'&&route==='/studio/state'){
      this.checkRevision(body.expectedRevision);
      return this.save(body.state);
    }
    if(method==='POST'&&route==='/studio/configuration'){
      if(body.section==='panelTemperature'){
        const record=this.data.hardware.panels[body.panelId];
        if(record?.kind!=='studio')throw new Error('Select a paired Studio panel.');
        if(!SystemValues.validTemperatureOffset(body.temperatureOffset))
          throw new Error('Enter a value from −30.0 to +30.0 °C with at most one decimal place.');
        const previous=record.temperatureOffset;
        record.temperatureOffset=body.temperatureOffset;
        try{this.persist();}
        catch(error){if(previous===undefined)delete record.temperatureOffset;else record.temperatureOffset=previous;throw error;}
        await this.panels?.refreshValues(body.panelId,'panel_temperature').catch(error=>this.log(error.message));
        if(!this.data.nativeApplied?.[body.panelId]?.values?.some(entry=>entry.panelTemperatureOffset!==undefined))
          return {temperatureOffset:record.temperatureOffset};
        const {needsDeploy,temperaturePlacementPending}=this.publication().find(panel=>panel.id===body.panelId);
        return {temperatureOffset:record.temperatureOffset,needsDeploy,temperaturePlacementPending};
      }
      if(body.section==='mqtt'){
        this.#storage.saveBrokers(body.brokers);
        this.configure();
        return this.configuration();
      }
      if(body.section==='dateTime'){
        this.data.dateTime=this.dateTime({langCode:body.dateTime?.langCode});
        await this.panels?.refreshStandbyClocks();
      }
      else if(body.section==='manage')this.data.logEnabled=body.logEnabled===true;
      else throw new Error("Setting unavailable in this version.");
      this.persist();
      if(body.section==='manage') {
        if(this.data.logEnabled)this.diagnostics.enable();
        else this.diagnostics.stop('diagnostics-disabled');
      }
      return this.configuration();
    }
    if(method==='POST'&&route==='/studio/mqtt/preview')return this.mqtt.preview(body.source);
    if(method==='POST'&&route==='/studio/panel-transport')return this.panels.panelTransport(body);
    if(method==='POST'&&route==='/studio/mqtt/test'){
      const saved=this.data.brokers.find(b=>b.brokerid===body.broker?.brokerid);
      return this.mqtt.testConnection({...body.broker,password:body.broker?.clearPassword?'':body.broker?.password||saved?.password||''});
    }
    if(method==='POST'&&route==='/studio/preview/action'){
      if(!MqttModel.isMqtt(body.action))throw new Error("Without Homey, use MQTT actions or page navigation.");
      return this.mqtt.sendAction(body.action);
    }
    if(method==='POST'&&route==='/studio/deploy/start')return this.deploy(body.panelId,body.operationId,body.resetDefault===true);
    if(method==='GET'&&route.startsWith('/studio/deploy/status/'))return this.placement.status(decodeURIComponent(route.split('/').at(-1)));
    if(method==='POST'&&route==='/desktop/backup/export')return this.exportBackup(body.previous);
    if(method==='POST'&&route==='/studio/backup/preview')return this.#storage.previewBackup(body.backup,this.#backupOptions());
    if(method==='POST'&&route==='/studio/backup/import')return this.#storage.restoreBackup(body.backup,this.#backupOptions());
    if(method==='GET'&&/^\/studio\/panel\/[^/]+\/brightness$/.test(route))return {autoBrightness:null,rearBrightness:null};
    throw new Error("Function unavailable for this panel.");
  }
  /** Stops Desktop services and their shared connections. */
  async close() {
    this.closing=true;
    this.firmware.releaseService?.close();
    this.incidents.close();
    try {
      clearInterval(this.timer);
      if(this.panels){this.panels.stopped=true;clearInterval(this.panels.clock);}
      await this.mqtt.close();
      if(this.broker)await new Promise(resolve=>this.broker.close(resolve));
      await this.panels?.close();
      if(this.server?.listening)await new Promise(resolve=>this.server.close(resolve));
    } finally {
      this.placement.close();
      this.diagnostics.stop();
    }
  }
}
module.exports={Runtime,seed};
