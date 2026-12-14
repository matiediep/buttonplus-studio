'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const {translate}=require('./StudioLanguage');
const DisplayModel = require('../settings/display-model');
const ButtonFaces = require('../settings/button-faces');
const NumericActions = require('../settings/numeric-actions');
const BluOSVolume = require('./BluOSVolume');
const ColorPalette = require('../settings/color-palette');
const {StudioIcons}=require('./StudioIcons');
const {MIN_BUILD: CUSTOM_ICON_BUILD}=require('../settings/custom-icons');
const Configuration = require('./StudioConfiguration');
const SystemValues = require('../settings/system-values');
const {removeRetiredDiagnostics} = require('./RetiredDiagnostics');
const MqttModel = require('../settings/mqtt-model');
const clone = v => JSON.parse(JSON.stringify(v));

class Studio {
  constructor(app) { this.app = app; this.homey = app.homey; this.icons=new StudioIcons(this); this.uploading = new Set(); this.designConflicts = new Set(); this.busy = false; this.events = []; this.lastClicks = new Map(); this.numericWrites = new Map(); this.relativeFlowDenied = false; }
  get backup() {
    const {StudioBackup}=require('./StudioBackup');
    return this.backupService??=new StudioBackup(this);
  }
  get firmwareUpdates() {
    const {FirmwareUpdates}=require('./native/FirmwareUpdate');
    return this.firmwareService??=new FirmwareUpdates(this);
  }
  devices() { return Object.values(this.homey.drivers.getDriver('panel_hardware').getDevices()); }
  device(id) { const d = this.devices().find(d => d.getData().id === id); if (!d) throw new Error('Dit paneel is niet gekoppeld aan Button+ Studio.'); return d; }
  renamePanel(id,name) {
    if(typeof name!=='string'||!name.trim())return;
    const rename=state=>{
      const panel=state?.panels.find(p=>p.id===id);
      if(!panel||panel.name===name)return false;
      panel.name=name;return true;
    };
    const state=this.homey.settings.get('studioState');
    if(rename(state))this.homey.settings.set('studioState',state);
    const applied=AppliedDesigns.get(this.homey.settings);
    const placed=applied[id];
    const placedPanel=placed?.state?.panels.find(panel=>panel.id===id);
    if(placedPanel&&placedPanel.name!==name){
      const state={...placed.state,panels:placed.state.panels.map(panel=>panel===placedPanel?{...panel,name}:panel)};
      AppliedDesigns.save(this.homey.settings,{...applied,[id]:{...placed,state}});
    }
  }
  refreshPanelNames() { for(const d of this.devices())this.renamePanel(d.getData().id,d.getName?.()); }
  verifyPanelIdentity(d,config) {
    const identities=this.homey.settings.get('studioPanelIdentities')||{};
    const normalize=value=>String(value||'').replace(/[:-]/g,'').toLowerCase();
    const saved=identities[d.getData().id]?.mac;
    if(saved && config.info.mac && normalize(saved)!==normalize(config.info.mac))throw new Error('Het MAC-adres komt niet overeen met het opgeslagen paneel.');
  }
  rememberPanel(d, config) {
    this.verifyPanelIdentity(d,config);
    const identities=this.homey.settings.get('studioPanelIdentities')||{};
    identities[d.getData().id]={mac:config.info.mac||identities[d.getData().id]?.mac||'',address:d.ip};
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
    const state = this.homey.settings.get('studioState') || this.seed();
    this.addDefaultPanel(state,device);
    this.homey.settings.set('studioState',state);
    return {reconnected:true};
  }
  addDefaultPanel(state,d) {
    const id=d.getData().id,existing=state.panels.find(p=>p.id===id);
    if(existing)return existing;
    state.palette??=ColorPalette.defaults();
    const settings=d.getSettings(),defaults=this.seed(state.palette);
    const count=Array.from({length:8},(_,i)=>settings[`connect${i}Type`]).filter(type=>type===1).length;
    if(count>3)throw new Error('Deze opbouw heeft meer dan drie knopmodules.');
    const add=(items,source)=>{
      const item=clone(source);if(item.elements)item.elements=item.elements.map(DisplayModel.normalize);
      const original=items.find(value=>value.id===item.id);
      const comparable=original?.elements?{...original,elements:original.elements.map(DisplayModel.normalize)}:original;
      if(original&&JSON.stringify(comparable)!==JSON.stringify(item)) {
        const base=`starter-${id}-${item.id}`;item.id=base;
        for(let n=2;items.some(value=>value.id===item.id);n++)item.id=base+'-'+n;
      }
      if(!items.some(value=>value.id===item.id))items.push(item);
      return item.id;
    };
    const screens=defaults.screens.map(s=>add(state.screens,s));
    const modules=defaults.modules.slice(0,3).map(m=>add(state.modules,m));
    const panel={id,name:d.getName(),room:translate(this.homey,'Mijn huis'),count,demo:false,mainColorId:ColorPalette.defaultId(state,'bright-white'),deviceSettings:{},pages:[
      {id:'home-'+id,name:translate(this.homey,'Thuis'),screen:screens[0],modules:modules.slice(0,count),enabled:true},
      {id:'weather-'+id,name:translate(this.homey,'Buiten'),screen:screens[1],modules:modules.slice(0,count),enabled:true},
    ],dirty:true,initialDeployPending:true};
    state.panels.push(panel);panel.initialDesignSignature=this.designSignature(state,id);
    return panel;
  }
  publication(state,id) {
    const applied=AppliedDesigns.get(this.homey.settings)[id];
    const hasApplied=applied?.active===true&&applied?.verified===true&&!!applied.native;
    const job=[...(this.deploymentJobs?.values()||[])].find(job=>job.panelId===id&&job.status==='running');
    const designConflict=this.designConflicts.has(id);
    return {hasApplied,designConflict,needsDeploy:designConflict||!hasApplied||this.designSignature(state,id)!==this.designSignature(applied.state,id),
      publishing:this.uploading.has(id)||this.pairingPanels?.has(id)===true||!!job,progress:job?.progress??null};
  }
  canUpload(id) {
    const applied = AppliedDesigns.get(this.homey.settings)[id];
    return !!(applied?.native?.token && applied.active);
  }
  configuration() {
    this.refreshPanelNames();
    const stored=this.homey.settings.get('brokerConfigurationItems')||[];
    const panels=this.devices().map(d=>({id:d.getData().id,name:d.getName?.(),missing:false,available:d.getAvailable?.()!==false,ip:d.ip||d.getSetting?.('address'),firmware:d.firmwareVersion,brightness:Math.round((d.getCapabilityValue('dim')??1)*100),settings:Object.fromEntries(Configuration.schema.map(f=>[f.id,d.getSettings()[f.id]??f.value]))}));
    for (const panel of panels) {
      const device=this.device(panel.id);
      panel.diagnostics=device.diagnostics?.();
      panel.rearLighting=device.rearLighting;
      panel.autoBrightness=panel.available ? device.autoBrightness : null;
    }
    for(const p of this.homey.settings.get('studioState')?.panels||[])if(!panels.some(d=>d.id===p.id))panels.push({id:p.id,name:p.name,missing:true,available:false,ip:this.homey.settings.get('studioPanelIdentities')?.[p.id]?.address||'',settings:p.deviceSettings||{}});
    const state=this.homey.settings.get('studioState');
    for(const p of panels)Object.assign(p,this.publication(state,p.id),{deviceSettings:state?.panels?.find(panel=>panel.id===p.id)?.deviceSettings||{}});
    return {schema:Configuration.schema, dateTime:Configuration.dateTime(this.homey), logEnabled:this.homey.settings.get('logEnabled')===true, defaultBroker:this.homey.settings.get('defaultBroker')||'homey',brokers:stored.map(({password,...b})=>({...b,hasPassword:!!password,connected:this.app.getMqttClient(b.brokerid)?.connected===true})),panels};
  }
  async inspectPanels() {
    const checks=await Promise.all(this.devices().map(async d=>{
      const id=d.getData().id;
      const barSlots=connectors=>connectors?.filter(c=>c.type===1).map(c=>c.id).sort((a,b)=>a-b);
      const previousBarSlots=barSlots(d.configuration?.info?.connectors);
      try {
        const config=await d.readPanelInventory();
        if(config.info.id!==id) throw new Error('Paneel kon niet betrouwbaar worden geïdentificeerd.');
        this.verifyPanelIdentity(d,config);
        const firmware=config.info.firmware;
        const rearLighting=await d.refreshRearLighting?.(firmware);
        return {id,available:true,firmware,rearLighting,barSlots:barSlots(config.info.connectors),previousBarSlots};
      } catch {
        return {id,available:false};
      }
    }));
    const result=this.configuration();
    for (const panel of result.panels) {
      const checked=checks.find(d=>d.id===panel.id);
      if (checked) Object.assign(panel,checked);
    }
    return result;
  }
  removeMissingPanel(id) {
    if(this.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
    if(this.devices().some(d=>d.getData().id===id))throw new Error('Dit paneel is nog gekoppeld aan Homey. Verwijder eerst het apparaat in Homey.');
    const state=clone(this.homey.settings.get('studioState'));
    if(!state?.panels.some(p=>p.id===id))throw new Error('Deze paneelconfiguratie bestaat niet meer.');
    const keys=['studioApplied','studioSlots','studioPanelIdentities','studioNativePrevious','studioPendingPlacement'];
    this.homey.settings.set('studioBeforePanelRemoval',{at:new Date().toISOString(),panelId:id,state:clone(state),settings:Object.fromEntries(keys.map(key=>[key,clone(this.homey.settings.get(key)||{})]))});
    state.panels=state.panels.filter(p=>p.id!==id);
    this.homey.settings.set('studioState',state);
    for(const key of keys){
      const values=clone(this.homey.settings.get(key)||{});
      if(!Object.hasOwn(values,id))continue;
      delete values[id];
      if(key===AppliedDesigns.key)AppliedDesigns.save(this.homey.settings,values);
      else this.homey.settings.set(key,values);
    }
    return {state,configuration:this.configuration(),status:this.status()};
  }
  saveConfiguration(body) {
    if(this.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
    if(body.section==='rearLighting') return this.saveRearLighting(body);
    if(body.section==='manage') {
      if(typeof body.logEnabled!=='boolean')throw new Error('Ongeldige loginstelling.');
      this.homey.settings.set('logEnabled',body.logEnabled);
    } else if(body.section==='mqtt') {
      const current=this.homey.settings.get('brokerConfigurationItems')||[];
      const brokers=Configuration.brokersFromInput(body.brokers,current);
      this.homey.settings.set('brokerConfigurationItems',brokers);
      this.app.brokerItems=brokers;
    } else throw new Error('Onbekend configuratieonderdeel.');
    return this.configuration();
  }
  async saveRearLighting({panelId,lighting}) {
    const device = this.device(panelId);
    if (!device.rearLighting || device.getAvailable?.()===false)
      throw new Error('Het paneel met geschikte firmware moet verbonden zijn.');
    if (!['button','fixed','auto'].includes(lighting?.mode) ||
        typeof lighting.color!=='string' || !/^#[0-9a-f]{6}$/i.test(lighting.color) ||
        !Number.isInteger(lighting.percent) || lighting.percent<0 || lighting.percent>100)
      throw new Error('Kies een kleur en een helderheid van 0 tot 100%.');
    const result = await this.app.runtime.native.setRearLighting(device.nativeId,lighting);
    if (result.mode!==lighting.mode || result.color!==lighting.color.toLowerCase() || result.percent!==lighting.percent)
      throw new Error('De instelling voor de achterleds is niet bevestigd.');
    device.rearLighting = result;
    return {rearLighting:result};
  }
  testMqttConnection(body) {
    const current=this.homey.settings.get('brokerConfigurationItems')||[];
    const incoming={...body?.broker,enabled:true};
    const broker=Configuration.brokersFromInput([incoming],current).find(b=>b.brokerid===incoming.brokerid);
    return this.app.runtime.mqtt.testConnection(broker);
  }
  log(type, panelId, message) { this.events.push({ time: new Date().toISOString(), type, panelId, message }); this.events = this.events.slice(-40); this.app.log('[Studio]', type, panelId, message); }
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
  async catalogue(includeZones = false) {
    const uncached = {$cache:false,$updateCache:false};
    const [devices, flows, advanced, zones, actionCards, variables] = await Promise.all([
      this.app.api.devices.getDevices(uncached),
      this.app.api.flow.getFlows(uncached),
      this.app.api.flow.getAdvancedFlows(uncached),
      includeZones ? this.app.api.zones.getZones(uncached).catch(error => {
        this.app.log('[Studio] Homey-ruimtes ophalen mislukt:', error.message);
        return {};
      }) : {},
      this.relativeFlowDenied ? {} : this.app.api.flow.getFlowCardActions(uncached).catch(error => {
        this.app.log('[Studio] Relatieve Homey-acties ophalen mislukt:', error.message);
        return {};
      }),
      this.logicCapabilities(),
    ]);
    const cardsById = new Map(Object.values(actionCards).map(card => [card.id,card]));
    return {
      devices: [{id:SystemValues.id,name:translate(this.homey,'Homey en dit paneel'),zone:null,capabilities:SystemValues.capabilities(Configuration.dateTime(this.homey)).map(c=>({...c,title:translate(this.homey,c.title)}))},
        {id:DisplayModel.VARIABLE_SOURCE_ID,name:translate(this.homey,'Homey-variabelen'),zone:null,capabilities:variables},...Object.values(devices).map(d => ({
        id: d.id, name: d.name, driverId: d.driverId, zone: typeof d.zone === 'string' ? d.zone : d.zone?.id ?? null,
        capabilities: Object.values(d.capabilitiesObj || {}).map(c => ({
          id: c.id, title: c.title || c.id, type: c.type, getable: c.getable, setable: c.setable,
          value: c.value, units: c.units || '', min:c.min, max:c.max, values:c.values,
          readsPlayerVolume: BluOSVolume.supports(d, c.id),
          relative: this.relativeFlowDenied || BluOSVolume.supports(d, c.id)
            ? null : NumericActions.relativeRange(cardsById.get(NumericActions.relativeCardId(d.id, c.id)), c.id),
        })),
      }))],
      zones: Object.values(zones).map(zone => ({id:zone.id, name:zone.name})),
      flows: [
        ...Object.values(flows).filter(f => f.triggerable).map(f => ({id:f.id, name:f.name, type:'flow'})),
        ...Object.values(advanced).filter(f => f.triggerable).map(f => ({id:f.id, name:f.name, type:'advancedflow'})),
      ],
    };
  }
  async bootstrap() {
    const catalog = await this.catalogue(true);
    let state = this.homey.settings.get('studioState');
    if (!state) state = this.seed();
    removeRetiredDiagnostics(state);
    this.refreshPanelNames();
    for(const p of state.panels){const name=this.devices().find(d=>d.getData().id===p.id)?.getName?.();if(name)p.name=name;}
    state.palette??=ColorPalette.defaults();
    if(!this.homey.settings.get('studioBrightPaletteVersion')) {
      ColorPalette.addBrightColors(state);
      this.homey.settings.set('studioBrightPaletteVersion',1);
    }
    if(!this.homey.settings.get('studioMediumPaletteVersion')) {
      ColorPalette.addMediumColors(state);
      this.homey.settings.set('studioMediumPaletteVersion',1);
    }
    if(!this.homey.settings.get('studioLibraryPresetsVersion')) {
      for(const module of require('./StudioPresets').modules(this.homey,state.palette))if(!state.modules.some(m=>m.id===module.id))state.modules.push(module);
      this.homey.settings.set('studioLibraryPresetsVersion',1);
    }
    for (const d of this.devices()) {
      const settings = d.getSettings();
      const count = Array.from({length:8},(_,i)=>settings[`connect${i}Type`]).filter(t => t === 1).length;
      if (count > 3) continue;
      this.addDefaultPanel(state,d);
    }
    for (const screen of state.screens) screen.elements=screen.elements.map(DisplayModel.normalize);
    if(state.globalElements)state.globalElements=state.globalElements.map(DisplayModel.normalize);
    for(const p of state.panels)p.dirty=this.publication(state,p.id).needsDeploy;
    this.homey.settings.set('studioState', state);
    await this.icons.recoverMissing(state);
    return { state, catalog, customIcons:this.icons.list(), paired: this.devices().map(d => ({id:d.getData().id,ip:d.ip,firmware:d.firmwareVersion})), status: this.status(), configuration:this.configuration() };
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
  save(incoming) {
    const next = incoming && clone(incoming);
    removeRetiredDiagnostics(next);
    const validated = require('./StudioDesignModel').validateState(next);validated.palette??=ColorPalette.defaults();
    const old = this.homey.settings.get('studioState');
    for (const p of validated.panels) {
      const before = old?.panels.find(x => x.id === p.id);
      if(!before)this.device(p.id);
      const name=this.devices().find(d=>d.getData().id===p.id)?.getName?.();if(name)p.name=name;
      p.lastSave = before?.lastSave;
      p.dirty = this.publication(validated,p.id).needsDeploy;
    }
    this.homey.settings.set('studioState', validated);
    return { saved: true,publication:validated.panels.map(p=>({id:p.id,...this.publication(validated,p.id)})) };
  }
  designSignature(state,id) {
    const p=state?.panels.find(p=>p.id===id);if(!p)return '';
    const screens=new Set(p.pages.map(pg=>pg.screen)),modules=new Set(p.pages.flatMap(pg=>pg.modules.slice(0,p.count)));
    const deviceSettings=p.deviceSettings && {...p.deviceSettings};
    if (deviceSettings) delete deviceSettings.displayButtonEvents;
    return JSON.stringify({panel:{...p,deviceSettings,name:undefined,dirty:undefined,lastSave:undefined,initialDeployPending:undefined,initialDesignSignature:undefined,barSlots:undefined,pages:p.pages.map(({parkedModules,...page})=>page)},screens:state.screens.filter(s=>screens.has(s.id)).map(s=>({...s,elements:s.elements.map(DisplayModel.normalize)})),modules:state.modules.filter(m=>modules.has(m.id)),...(state.globalElements?.length?{globalElements:state.globalElements.map(DisplayModel.normalize)}:{}),palette:ColorPalette.colors(state)});
  }
  status() {
    const applied = AppliedDesigns.get(this.homey.settings);
    const state=this.homey.settings.get('studioState');
    return { busy:this.busy, mqttDiagnostics:{clients:Object.values(this.app.runtime?.mqtt?.broker?.clients||{}).map(client=>({id:client.id,address:client.conn?.remoteAddress})),subscriptions:[...(this.app.runtime?.mqtt?.subscriptions?.values()||[])].map(source=>({broker:source.config.broker,waiting:source.latest?.value==null}))}, events:this.events.slice(-15), publication:(state?.panels||[]).map(p=>({id:p.id,...this.publication(state,p.id)})),panels:Object.entries(applied).map(([id,a]) => ({id,at:a.at,pageCount:a.pageCount,active:a.active,verified:a.verified,brokerConnected:this.app.getMqttClient('homey')?.connected||false})) };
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
    return this.app.runtime.mqtt.preview(source);
  }
  async readConfirmed(d, options) {
    const c = await d.readPanelConfiguration(options);
    if (!c || typeof c !== 'object' || c.info?.id !== d.getData().id) throw new Error('Paneel kon niet betrouwbaar worden geïdentificeerd. Er is niets verstuurd.');
    return c;
  }
  deploymentInfo(job) { return {operationId:job.id,panelId:job.panelId,status:job.status,startedAt:job.startedAt,error:job.error,timings:job.result?.timings,progress:job.progress}; }
  startDeployment(id,operationId=require('node:crypto').randomUUID()) {
    if(typeof operationId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(operationId))throw new Error('Ongeldige plaatsingsopdracht.');
    this.deploymentJobs??=new Map();
    const previous=this.deploymentJobs.get(operationId);
    if(previous){if(previous.panelId!==id)throw new Error('Ongeldige plaatsingsopdracht.');return this.deploymentInfo(previous);}
    const running=[...this.deploymentJobs.values()].find(job=>job.panelId===id&&job.status==='running');
    if(running)return this.deploymentInfo(running);
    if(this.busy)throw new Error('Er loopt al een paneelbewerking.');
    this.device(id);
    for(const [key,job]of this.deploymentJobs)if(job.status!=='running'&&this.deploymentJobs.size>=8)this.deploymentJobs.delete(key);
    const job={id:operationId,panelId:id,status:'running',startedAt:new Date().toISOString(),progress:{stage:'preparing'}};
    this.deploymentJobs.set(operationId,job);
    this.deploy(id,{onProgress:progress=>{job.progress=progress;}}).then(result=>{job.result=clone(result);job.status='succeeded';}).catch(error=>{
      job.status='failed';
      job.error=error.code==='PANEL_REPLY_TIMEOUT'
        ?'Het paneel reageerde niet op het plaatsen van de configuratie. Controleer de verbinding en probeer opnieuw.':error.message;
    });
    return this.deploymentInfo(job);
  }
  deploymentStatus(operationId) {
    const job=this.deploymentJobs?.get(operationId);
    if(!job)throw new Error('Deze plaatsingsopdracht is niet meer beschikbaar. Open de configuratie opnieuw om de paneelstatus te controleren.');
    return {...this.deploymentInfo(job),...(job.status==='succeeded'?{result:job.result}:{})};
  }
  async deployNative(device, options) {
    this.busy = true;
    const started = Date.now();
    const timings = {};
    const id = device.getData().id;
    this.uploading.add(id);
    try {
      const design = clone(options.state || this.homey.settings.get('studioState'));
      removeRetiredDiagnostics(design);
      const native = this.app.runtime.native;
      const hardware = await this.readConfirmed(device);
      const build = Number(/^0\.3\.(\d+)$/.exec(hardware.info.firmware || '')?.[1]);
      if (build >= CUSTOM_ICON_BUILD) {
        try { this.icons.merge(await this.icons.readPanel(device)); }
        catch (error) {
          if(error.code!=='PANEL_CUSTOM_ICONS_UNAVAILABLE') throw error;
          hardware.customIconsAvailable=false;
        }
      }
      const state = design;
      const panel = state.panels.find(p => p.id === id);
      if(!panel)throw new Error('Paneel bestaat niet.');
      timings.preflightMs = Date.now() - started;
      const previous = AppliedDesigns.get(this.homey.settings)[id];
      const slots = this.homey.settings.get('studioSlots') || {};
      if (!slots[id]) {
        const occupied = new Set(Object.values(slots).map(slot => slot.display));
        const display = Array.from({length:13}, (_value, i) => i).find(i => !occupied.has(i));
        if (display === undefined) throw new Error('Studio ondersteunt maximaal 13 paneelconfiguraties.');
        slots[id] = {display,buttons:[display*3,display*3+1,display*3+2]};
      }
      const compiler=require('./native/CompileDesignInWorker');
      const compile=options.state?compiler.compileDesign:compiler.compileSavedDesign;
      const {wire,values,switches,customIconIds,pageCount,warnings:designWarnings} =
        await compile(state,id,hardware,previous?.native?.values,undefined,Configuration.dateTime(this.homey));
      timings.compiledMs = Date.now() - started;
      const {sections,payload} = require('./native/DesignDelta').prepareDesign(wire,previous?.native,hardware.designToken);
      panel.initialDeployPending = false;
      delete panel.initialDesignSignature;
      panel.dirty = false;
      panel.lastSave = new Date().toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit',
        timeZone:this.homey.clock.getTimezone()});
      const snapshot = {at:new Date().toISOString(),pageCount,state,active:true,verified:true,
        native:{values,switches,sections,customIconIds}};
      let commitStarted = false;
      try {
        await native.deploy(device.nativeId,payload,wire.length,options.onProgress,{
          beforeCommit:token=>{
            const pending = {...this.homey.settings.get('studioPendingPlacement')};
            pending[id] = {snapshot:{...snapshot,native:{...snapshot.native,token}},size:wire.length,slot:slots[id]};
            this.homey.settings.set('studioPendingPlacement',pending);
            commitStarted = true;
            device.nativeDesignReady = false;
          },
          confirmed:token=>{
            if (!this.confirmPanelPlacement(device,token,wire.length))
              throw new Error('De plaatsing is bevestigd door het paneel. Studio kon de actieve indeling niet opslaan.');
          },
        });
      } catch (error) {
        if (commitStarted) this.designConflicts.add(id);
        throw error;
      }
      timings.confirmedMs = Date.now() - started;
      device.configuration = hardware;
      device.connectors = hardware.info.connectors;
      const messages = designWarnings;
      this.log('deployed',id,`${pageCount} pagina’s samen geactiveerd via WSS.`);
      return {state:this.homey.settings.get('studioState') || state,status:{...this.status(),busy:false},warnings:messages,timings};
    } finally {
      this.uploading.delete(id);
      this.busy = false;
      if (this.designConflicts.has(id)) device.refresh?.().catch(error=>this.log('error',id,error.message));
    }
  }
  confirmPanelPlacement(device,token,size) {
    const id=device.getData().id;
    const pending={...this.homey.settings.get('studioPendingPlacement')};
    const candidate=pending[id];
    if (!candidate || candidate.snapshot.native.token!==token || candidate.size!==size) return false;
    const snapshot=candidate.snapshot;
    const applied={...AppliedDesigns.get(this.homey.settings)};
    if (applied[id]?.native && applied[id].state && applied[id].native.token!==token) {
      const backups={...this.homey.settings.get('studioNativePrevious'),[id]:applied[id].state};
      this.homey.settings.set('studioNativePrevious',backups);
    }
    applied[id]=snapshot;
    AppliedDesigns.save(this.homey.settings,applied);
    this.homey.settings.set('studioSlots',{...this.homey.settings.get('studioSlots'),[id]:candidate.slot});
    delete pending[id];
    this.homey.settings.set('studioPendingPlacement',pending);
    this.designConflicts.delete(id);

    const draft=this.homey.settings.get('studioState');
    if (draft?.panels.some(panel=>panel.id===id)) {
      const placed=snapshot.state.panels.find(panel=>panel.id===id);
      const dirty=this.designSignature(draft,id)!==this.designSignature(snapshot.state,id);
      this.homey.settings.set('studioState',{...draft,panels:draft.panels.map(panel=>panel.id===id ?
        {...panel,initialDeployPending:false,initialDesignSignature:undefined,lastSave:placed.lastSave,dirty} : panel)});
    }
    for (const {page,index} of snapshot.native.switches) {
      const key=`${index%2?'right':'left'}_${Math.floor(index/2)}_${page}`;
      device.stateOverrides.delete(key);
      device.buttonValues.delete(key);
    }
    const stopping=device.bindings.stop();
    device.nativeDesignReady=true;
    this.resumeNativeBindings(device,id,stopping,token,snapshot.pageCount);
    return true;
  }
  observePanelDesign(device,token,size) {
    const id=device.getData().id;
    if (this.uploading.has(id)) return device.nativeDesignReady;
    if (this.confirmPanelPlacement(device,token,size)) return true;
    const applied=AppliedDesigns.get(this.homey.settings)[id];
    const expected=applied?.active && applied.native?.token;
    const matches=!!expected && expected===token;
    if (matches || (!expected && (!token || token==='00000000'))) this.designConflicts.delete(id);
    else this.designConflicts.add(id);
    return matches;
  }
  resumeNativeBindings(device,id,stopping,token,pageCount) {
    const generation = device.bindings.generation;
    const stillCurrent = () => device.bindings.generation === generation &&
      AppliedDesigns.get(this.homey.settings)[id]?.native?.token === token;
    const job = Promise.resolve(stopping).then(async () => {
      if (!stillCurrent() || device.stopped) return;
      if (pageCount !== undefined) {
        await device.syncModeCapabilities();
        if (!stillCurrent() || device.stopped) return;
        await device.safeSetCapabilityValue('page.max',String(pageCount));
      }
      if (stillCurrent() && !device.stopped) await device.bindings.start(device.getCompiled());
    }).catch(error => this.log('error',id,`Live koppelingen: ${error.message}`));
    device.nativeBindingJob = job;
    job.finally(() => { if (device.nativeBindingJob === job) device.nativeBindingJob = null; });
  }
  async deploy(id, options={}) {
    if (this.busy) throw new Error('Er loopt al een paneelbewerking.');
    return this.deployNative(this.device(id), options);
  }
  async retireDiagnosticsOnPanel(device) {
    const id = device.getData().id;
    const draft = this.homey.settings.get('studioState');
    if (removeRetiredDiagnostics(draft)) this.homey.settings.set('studioState',draft);
    if (this.busy || !device.nativeDesignReady || device.startupSyncPending) return;
    const applied = AppliedDesigns.get(this.homey.settings)[id];
    if (!applied?.active || !applied.verified) return;
    const design = clone(applied.state);
    if (removeRetiredDiagnostics(design)) await this.deploy(id,{state:design});
  }
  async restore(id) {
    const previous = this.homey.settings.get('studioNativePrevious')?.[id];
    if (!previous) throw new Error('Er is nog geen eerder toegepast Studio-ontwerp voor dit paneel.');
    await this.deploy(id,{state:previous});
    return {restored:true};
  }
  async runNumericButtonAction(action, stillHeld=()=>true) {
    const {deviceId, capabilityId, type} = action;
    return this.queueCapabilityAction(deviceId, capabilityId, async (device, capability) => {
      if (!stillHeld()) return;
      if (type === 'adjust' && capability.type === 'number' && capability.setable === true) {
        if (BluOSVolume.supports(device, capabilityId)) {
          // Homey's relative card uses its reported value, which may lag behind the player.
          capability = {...capability,value:await BluOSVolume.readVolume(device)};
        } else {
          const result = await this.tryRelativeButtonAction(action, capability, stillHeld);
          if (result) return result;
        }
      }
      if (!stillHeld()) return;
      const result = await this.writeCapability(device, capability, deviceId, capabilityId,
        NumericActions.nextValue(action, {...capability,id:capabilityId}));
      return type === 'adjust' && this.relativeFlowDenied ? {...result,relativeFlowDenied:true} : result;
    });
  }

  async tryRelativeButtonAction({deviceId,capabilityId,value}, capability, stillHeld) {
    const id = NumericActions.relativeCardId(deviceId, capabilityId);
    const relative = await this.relativeActionRange(id, capabilityId);
    if (!relative || !stillHeld()) return null;
    const scale = NumericActions.scale({...capability,id:capabilityId});
    const delta = Math.max(relative.min, Math.min(relative.max, value / scale));
    if (!await this.runRelativeFlow(id, capabilityId, delta)) return null;
    const refreshed = await this.app.api.devices.getDevice({id:deviceId,$cache:false,$updateCache:false})
      .then(latest => latest.capabilitiesObj?.[capabilityId]?.value).catch(() => undefined);
    return {deviceId,capabilityId,value:Number.isFinite(refreshed) && refreshed !== capability.value ? refreshed : undefined};
  }

  async relativeActionRange(id, capabilityId) {
    if (this.relativeFlowDenied) return null;
    try {
      return NumericActions.relativeRange(await this.app.api.flow.getFlowCardAction({id}), capabilityId);
    } catch (error) {
      if (!this.markRelativeFlowDenied(error) && error.statusCode !== 404) throw error;
      return null;
    }
  }

  markRelativeFlowDenied(error) {
    if (!/^missing scopes(?:$|[:.])/i.test(String(error?.message || '').trim())) return false;
    this.relativeFlowDenied = true;
    return true;
  }

  async runRelativeFlow(id, capabilityId, delta) {
    if (this.relativeFlowDenied) return false;
    try {
      const result = await this.app.api.flow.runFlowCardAction({id,args:{[capabilityId]:delta}});
      if (result === false) throw new Error('Homey heeft de relatieve actie niet uitgevoerd.');
      return true;
    } catch (error) {
      // The missing-scope response is returned before Homey runs the action.
      // Other failures may follow a successful write, so do not send a second one.
      if (!this.markRelativeFlowDenied(error)) throw error;
      return false;
    }
  }

  async writeCapability(device, capability, deviceId, capabilityId, value) {
    if (value !== capability.value) await device.setCapabilityValue({capabilityId,value});
    return {deviceId,capabilityId,value};
  }

  async runCapabilityButtonAction(deviceId, capabilityId, nextValue) {
    return this.queueCapabilityAction(deviceId, capabilityId,
      (device, capability) => this.writeCapability(device, capability, deviceId, capabilityId, nextValue(capability)));
  }

  async queueCapabilityAction(deviceId, capabilityId, perform) {
    const key = `${deviceId}|${capabilityId}`;
    const previous = this.numericWrites.get(key) || Promise.resolve();
    const write = previous.catch(() => {}).then(async () => {
      const device = await this.app.api.devices.getDevice({id:deviceId, $cache:false, $updateCache:false});
      const capability = device.capabilitiesObj?.[capabilityId];
      if (!capability) throw new Error('De apparaatfunctie is niet beschikbaar.');
      return perform(device, capability);
    });
    this.numericWrites.set(key, write);
    try {
      return await write;
    } finally {
      if (this.numericWrites.get(key) === write) this.numericWrites.delete(key);
    }
  }
  async runButtonFlow(type, id) {
    try {
      if (type === 'flow') await this.app.api.flow.triggerFlow({id});
      else await this.app.api.flow.triggerAdvancedFlow({id});
    } catch(error) {
      if(/^missing scopes(?:$|[:.])/i.test(String(error.message).trim()))throw new Error('Deze directe Flow-start is niet beschikbaar met de apprechten. Koppel de knop via een Homey Flow-triggerkaart.');
      throw error;
    }
  }
  async testButtonAction(action) {
    if (this.busy) throw new Error('Wacht tot de paneelbewerking klaar is.');
    if (typeof action !== 'string' || action.length > (MqttModel.isMqtt(action)?30000:500)) throw new Error('Ongeldige testactie.');
    return this.executeButtonAction(action);
  }
  async executeButtonAction(action) {
    if(MqttModel.isMqtt(action)) {this.verifyMqtt(action,true);return this.app.runtime.mqtt.sendAction(action);}
    const numeric = NumericActions.parse(action);
    if (numeric) return this.runNumericButtonAction(numeric);

    const [type, id, capabilityId, ...rest] = action.split('|');
    if (['toggle','on','off'].includes(type) && id && capabilityId && rest.length === 0) {
      return this.runCapabilityButtonAction(id, capabilityId, capability => {
        if (capability.type !== 'boolean' || capability.setable !== true) {
          throw new Error('Deze apparaatfunctie kan niet worden geschakeld.');
        }
        if (type!=='toggle') return type==='on';
        if (typeof capability.value !== 'boolean') throw new Error('De actuele schakelstand is niet beschikbaar.');
        return !capability.value;
      });
    }
    if ((type === 'flow' || type === 'advancedflow') && id && capabilityId === undefined) {
      await this.runButtonFlow(type, id);
      return {flowStarted:true};
    }
    throw new Error('Kies eerst een geldige knopactie.');
  }
  runHeldStep(device, applied, buttons, side, message) {
    const version = Number(/^0\.3\.(\d+)$/.exec(device.firmwareVersion || '')?.[1]);
    if (!(version >= 80) || !message.stillHeld) return false;
    const adjustment = NumericActions.holdAdjustment(ButtonFaces.action(buttons,side),buttons?.holdSteps?.[side]);
    if (!adjustment) return false;

    this.heldWrites ??= new Set();
    const key = `${adjustment.deviceId}|${adjustment.capabilityId}`;
    const stillHeld = () => message.stillHeld() &&
      AppliedDesigns.get(this.homey.settings)[message.id]?.native?.token === applied.native?.token;
    // A slow device can finish its current step; it never accumulates a backlog of repeat writes.
    if (!stillHeld() || this.heldWrites.has(key)) return true;
    this.heldWrites.add(key);
    this.runNumericButtonAction(adjustment,stillHeld).catch(error=>{
      this.log('error',message.id,`Knopwaarde aanpassen mislukt: ${error.message}`);
    }).finally(()=>this.heldWrites.delete(key));
    return true;
  }
  async runGestureAction(device,message,action) {
    if (action==='none') return false;
    try {
      if (action==='next' || action==='previous') await device.setPage(action);
      else await this.executeButtonAction(action);
      this.log('button',message.id,'Knopactie uitgevoerd.');
    } catch (error) {
      this.log('error',message.id,`Knopactie mislukt: ${error.message}`);
    }
    return true;
  }
  handleHeldButton(device,applied,buttons,side,message) {
    if (!ButtonFaces.canAssignLongPress(buttons,side))
      return this.runHeldStep(device,applied,buttons,side,message);
    if (message.event==='repeat') return false;
    const version = Number(/^0\.3\.(\d+)$/.exec(device.firmwareVersion || '')?.[1]);
    return version >= 80 && this.runGestureAction(device,message,ButtonFaces.action(buttons,side,'longpress'));
  }
  async handleButton(d,message){
    if(message.id!==d.getData().id)return false;
    const a=AppliedDesigns.get(this.homey.settings)[message.id];
    if(!a?.active)return false;
    const connector=Math.floor(message.idx/2),side=message.idx%2;
    const settings=d.getSettings();
    const multi = message.event==='double' || message.event==='triple';
    const held = message.event==='longpress' || message.event==='repeat';
    let deferredNavigation = false;
    let action;
    const mainConnector = d.connectors?.some(c => c.id===connector && c.type===2) ??
      [2,3].includes(settings[`connect${connector}Type`]);
    if (mainConnector) {
      if (!message.page || !held && !['click','double','triple'].includes(message.event)) return false;
      const panel = a.state.panels.find(panel=>panel.id===message.id);
      const page = panel?.pages.filter(page=>page.enabled)[message.page-1];
      const buttons = a.state.screens.find(screen=>screen.id===page?.screen)?.mainButtons;
      if (!buttons) return false;
      if (held) return this.handleHeldButton(d,a,buttons,side,message);
      if (multi) return this.runGestureAction(d,message,ButtonFaces.action(buttons,side,message.event));
      action = ButtonFaces.action(buttons,side,message.event);
      if (action==='none') return false;
      try {
        if (action==='next' || action==='previous') {
          // The panel handles navigation on contact only when no other gesture is configured.
          if (ButtonFaces.defersNavigation(buttons,side)) await d.setPage(action);
        } else await this.executeButtonAction(action);
        this.log('button',message.id,'Knopactie uitgevoerd.');
      } catch (error) {
        this.log('error',message.id,`Knopactie mislukt: ${error.message}`);
      }
      return true;
    } else {
      const p=a.state.panels.find(p=>p.id===message.id),pg=p.pages.filter(pg=>pg.enabled)[message.page-1];
      const connectors=Array.from({length:8},(_,i)=>i).filter(i=>settings[`connect${i}Type`]===1);
      const m=a.state.modules.find(m=>m.id===pg?.modules[connectors.indexOf(connector)]);
      if (multi) return this.runGestureAction(d,message,ButtonFaces.action(m,side,message.event));
      action=m?.actions[side]||'none';
      deferredNavigation=ButtonFaces.defersNavigation(m,side);
      if (held && await this.handleHeldButton(d,a,m,side,message)) return true;
      if (ButtonFaces.isMeasurement(m, side)) return true;
    }
    const numeric = NumericActions.parse(action);
    if(MqttModel.isMqtt(action)){
      const config=this.verifyMqtt(action,true);
      if(message.event!==config.event)return true;
      const key=`${message.id}:${message.idx}:mqtt:${message.event}`,now=Date.now();
      if(now-(this.lastClicks.get(key)||0)<350)return true;
      this.lastClicks.set(key,now);
      await this.app.runtime.mqtt.sendAction(action);
      this.log('button',message.id,'MQTT-bericht verstuurd.');
      return true;
    }
    if(!numeric&&!['next','previous'].includes(action)&&!/^(on|off|flow|advancedflow)\|/.test(action))return false;
    if(message.event!=='click'){return true;}
    const key=message.id+':'+message.idx,now=Date.now();if(now-(this.lastClicks.get(key)||0)<350)return true;this.lastClicks.set(key,now);
    if (numeric) {
      try {
        await this.runNumericButtonAction(numeric);
        this.log('button',message.id,'Waarde aangepast');
      } catch (error) {
        this.log('error',message.id,`Knopwaarde aanpassen mislukt: ${error.message}`);
      }
      return true;
    }
    if(action==='next'||action==='previous') {
      if (deferredNavigation) await d.setPage(action);
      return true;
    }
    if (/^(on|off)\|/.test(action)) {
      await this.executeButtonAction(action);
      return true;
    }
    const [type,id]=action.split('|');await this.runButtonFlow(type,id);
    this.log('button',message.id,'Flow gestart');
    return true;
  }
}
module.exports=Studio;
