'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const peers=require('./StudioPanelPeers');
const {detectedRgbConnectors}=require('../settings/display-model');
const editorRoutes=new Set(['/studio','/studio/editor','/studio/editor/catalogue','/studio/editor/devices','/studio/live','/studio/state']);
const same=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return !!x.length&&x.length===y.length&&timingSafeEqual(x,y);};
const matchesPanelGrant=(grants,payload,token)=>typeof token==='string'&&typeof payload?.panelId==='string'&&
 Object.hasOwn(grants,payload.panelId)&&same(grants[payload.panelId],token);
class StudioDesktopBridge {
 constructor(studio,{address}){
  this.studio=studio;this.address=address;
  this.clients=studio.homey.settings.get('studioDesktopClients')||[];
  this.inflight=new Map();
 }
 hello(){return {service:'buttonplus-studio-homey',version:2,controllerId:this.studio.app.runtime.controllerId};}
 pairing(){
  this.code=randomBytes(24).toString('hex');this.codeUntil=Date.now()+300000;
  return {connection:`buttonplus-studio://${this.address}:443/${this.code}?api=2`,expiresAt:new Date(this.codeUntil).toISOString()};
 }
 revoke(){this.clients=[];this.code=null;this.inflight.clear();this.studio.homey.settings.set('studioDesktopClients',[]);return {revoked:true};}
 connect({code,name}={}){
  if(Date.now()>this.codeUntil||!same(code,this.code))
   throw Object.assign(new Error('Deze verbindingscode is ongeldig of verlopen. Maak in Homey een nieuwe code.'),{statusCode:401});
  const token=randomBytes(32).toString('hex');
  const clients=[...this.clients.slice(-9),{token,name:String(name||'Studio Desktop').slice(0,80)}];
  this.studio.homey.settings.set('studioDesktopClients',clients);
  this.clients=clients;this.code=null;
  const {controllerId,homeyId}=this.studio.app.runtime;
  return {token,controllerId,homeyId};
 }
 panelStatus(panelId,state){
  const stored=state===undefined;
  const panels=stored?this.studio.sync.storedPublication():state?.panels;
  const panel=panels?.find(item=>item.id===panelId&&!item.demo);
  if(!panel)throw Object.assign(new Error('Paneel niet gevonden.'),{statusCode:404});
  const device=this.studio.devices().find(item=>item.getData().id===panelId);
  const {savedRevision,activeRevision,designConflict,publishing}=this.studio.publication(state,panelId,stored?panel:undefined);
  return {id:panelId.replace(/^btn_/,''),name:panel.name,controller:'homey',savedRevision,activeRevision,
   available:!!device&&device.getAvailable?.()!==false,designConflict,publishing,firmware:device?.firmwareVersion,
   connectors:device?.configuration?.info?.connectors,pages:[]};
 }
 panelPlacement(method,{panelId,operationId,expectedRevision,reapply=false}){
  if(method==='GET'&&operationId===undefined){
   const status=this.panelStatus(panelId);
   const device=this.studio.devices().find(item=>item.getData().id===panelId);
   const activeDesignToken=status.activeRevision?(device?.confirmedDesignToken??device?.configuration?.designToken??null):null;
   return {...status,activeDesignToken,expectedRevision:this.studio.sync.revision()};
  }
  if(typeof operationId!=='string'||!/^[a-f0-9]{32}$/.test(operationId))throw new Error('Ongeldige plaatsingsopdracht.');
  const job=this.studio.deploymentJobs?.get(operationId);
  if(method==='GET'){
   if(!job||job.panelId!==panelId||job.expectedRevision===undefined)
    throw Object.assign(new Error('Deze plaatsingsopdracht is niet beschikbaar.'),{statusCode:404});
   return this.studio.deploymentInfo(job);
  }
  if(typeof expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(expectedRevision))
   throw new Error('Open eerst de nieuwste versie van het ontwerp.');
  if(!job){
   const panel=this.panelStatus(panelId);
   if(!panel.available||panel.designConflict)throw new Error('Het paneel is niet bereikbaar of heeft een ander ontwerp.');
   if(reapply!==true&&panel.savedRevision===panel.activeRevision)throw new Error('Dit ontwerp is al actief op het paneel.');
  }
  return this.studio.startDeployment(panelId,operationId,false,undefined,expectedRevision);
 }
 panelWorkspace(method,{panelId,knownRevision,expectedRevision,expectedOwner,state,hardwareOnly}){
  const workspace=require('./StudioPanelWorkspace');
  const profile=this.studio.sync.profile();
  const owner={kind:profile.kind,id:profile.id};
  if(method==='GET'&&hardwareOnly===true)
   return this.studio.panelHardware(panelId).then(hardware=>({panelId,owner,hardware}));
  const stored=()=>AppliedDesigns.draft(this.studio.homey.settings);
  if(method==='POST'){
   if(expectedOwner?.kind!==owner.kind||expectedOwner?.id!==owner.id)throw new Error('Het ontwerp van dit paneel staat op een andere installatie. Open het ontwerp opnieuw.');
   const current=stored();
   const updated=workspace.merge(current,panelId,state,expectedRevision);
   this.studio.save(updated,this.studio.sync.revision(current));
  }
  const current=stored();
  const result=workspace.read(current,panelId,owner,method==='GET'?knownRevision:undefined);
  result.designSupport=require('../settings/design-support').describe('homey',require('../package.json').version);
  if(!result.unchanged){
   result.customIcons=this.studio.icons?.list()||[];
   if(this.studio.publication&&this.studio.devices)result.panelStatus=this.panelStatus(panelId,current);
  }
  return result;
 }
 /** Reuses an authorized operation when Desktop retries after losing the HTTP response. */
 requestOnce({token,route,requestId,payload},handler,retention=120000){
  if(!/^[a-f0-9-]{16,64}$/.test(requestId||''))throw new Error('Ongeldig actieverzoek.');
  for(const [key,item]of this.inflight)if(item.expires<Date.now())this.inflight.delete(key);
  const key=route+':'+token+':'+requestId;
  const fingerprint=require('node:crypto').createHash('sha256').update(JSON.stringify(payload??{})).digest('hex');
  let item=this.inflight.get(key);
  if(item){
   if(item.fingerprint!==fingerprint)throw new Error('Ongeldig actieverzoek.');
   return item.result;
  }
  if(this.inflight.size>=500)throw new Error('Te veel actieverzoeken.');
  item={fingerprint,expires:Infinity};
  item.result=Promise.resolve().then(handler).finally(()=>{item.expires=Date.now()+retention;});
  this.inflight.set(key,item);
  return item.result;
 }
 async request(body={}){
  const {token,method,route,payload={}}=body;
  const readers=this.studio.homey.settings.get('studioPanelStatusClients')||{};
  if(method==='GET'&&route==='/studio/controller/panel-status'&&matchesPanelGrant(readers,payload,token))
   return this.panelStatus(payload.panelId);
  const settings=this.studio.homey.settings;
  if(method==='POST'&&route==='/studio/controller/peer-address'){
   const peerId=peers.authorizedPeer(settings,token,same);
   if(!peerId)throw new Error('Geen toegang tot de Studio-koppeling.');
   return peers.refreshAddress(settings,peerId,payload.address);
  }
  if(method==='POST'&&route==='/studio/controller/panel-incident'){
   const peerId=peers.authorizedPeer(settings,token,same);
   if(peerId)return this.studio.incidents.setPeerIncident(peerId,payload);
  }
  if(method==='POST'&&route==='/studio/controller/panel-control-grant'&&peers.authorize(settings,token,same))
   return this.grantPanelControl(payload);
  if(method==='POST'&&route==='/studio/controller/firmware-grant'&&peers.authorize(settings,token,same))
   return this.grantFirmware(payload);
  if(method==='GET'&&route==='/studio/controller/panel-icons'&&peers.authorize(settings,token,same)){
   const id=typeof payload?.panelId==='string'&&/^(?:btn_)?([a-f0-9]{6})$/.exec(payload.panelId)?.[1];
   const device=id&&this.studio.devices().find(item=>item.getData().id.replace(/^btn_/,'')===id);
   if(!device)
    throw new Error('Kies een gekoppeld Homey-paneel.');
   return this.studio.icons.sync(device.getData().id,{readOnly:true});
  }
  if(method==='POST'&&['/studio/controller/template-read','/studio/controller/template-action'].includes(route)){
   const peerId=peers.authorizedPeer(settings,token,same);
   if(peerId)return route.endsWith('/template-read')?peers.templateRead(this.studio,peerId,payload):
    peers.runTemplateAction(this.studio,peerId,payload);
  }
  const peerRoute=route==='/studio/controller/panel-workspace'||route==='/studio/controller/workspaces';
  const desktop=typeof token==='string'&&this.clients.some(client=>same(client.token,token));
  if(method==='POST'&&route==='/studio/controller/panel-preview'&&
     (desktop||peers.authorize(settings,token,same))){
   const preview=()=>require('./StudioPanelPreview').request(this.studio,payload);
   return payload.action===undefined?preview():this.requestOnce(body,preview);
  }
  if(peerRoute&&['GET','POST'].includes(method)){
   const grants=settings.get('studioPanelWorkspaceClients')||{};
   if(desktop||peers.authorize(settings,token,same)||matchesPanelGrant(grants,payload,token)){
    if(route==='/studio/controller/panel-workspace')return this.panelWorkspace(method,payload);
    if(method==='GET'&&(desktop||peers.authorize(settings,token,same))){
     const devices=new Map(this.studio.devices().map(device=>[device.getData().id.replace(/^btn_/,''),device]));
     const panels=(AppliedDesigns.draft(settings)?.panels||[]).filter(panel=>!panel.demo)
      .map(({id,name})=>{
       const device=devices.get(id.replace(/^btn_/,''));
       return {id,name,controller:'homey',directControl:!!device&&this.studio.app.runtime.panelHttp()?.selected(device.nativeId)===true,
        rgbConnectors:detectedRgbConnectors(device?.configuration?.info?.connectors),
        iconReadback:this.studio.icons?.canReadFrom(device)===true,
        available:!!device&&device.getAvailable?.()!==false,firmware:device?.firmwareVersion||device?.getSetting?.('firmware')};
      });
     const ownedPanelIds=[...devices.keys()].filter(id=>/^[a-f0-9]{6}$/.test(id));
     return {panels,ownedPanelIds};
    }
   }
  }
  if(route==='/studio/controller/panel-placement'&&['GET','POST'].includes(method)){
   const grants=this.studio.homey.settings.get('studioPanelPlacementClients')||{};
   if(matchesPanelGrant(grants,payload,token))return this.panelPlacement(method,payload);
  }
  if(route==='/studio/controller/panel-design'&&typeof token==='string'&&typeof payload?.panelId==='string'){
   const editors=this.studio.homey.settings.get('studioPanelEditorClients')||{};
   if(Object.hasOwn(editors,payload.panelId)&&same(editors[payload.panelId],token)){
    const design=require('./StudioSharedPanelDesign');
    if(method==='GET')return design.read(this.studio,payload.panelId);
    if(method==='POST')return design.save(this.studio,payload.panelId,payload);
   }
  }
  if(!desktop)
   throw Object.assign(new Error('Geef deze computer opnieuw toegang in Homey.'),{statusCode:401});
  if(typeof route!=='string'||!['GET','POST'].includes(method)||!payload||typeof payload!=='object')
   throw new Error('Ongeldig Studio-verzoek.');
   // Explicit allowlist: never expose arbitrary Homey APIs or publish arbitrary panel input.
   const handlers={
    'GET /desktop/version':()=>this.studio.homey.manifest?.version||require('../package.json').version,
    'GET /studio/controller/identity':()=>({kind:'homey',id:this.studio.sync.profile().id}),
    'POST /studio/controller/allow-template-devices':()=>peers.allowTemplateDevices(this.studio,payload),
    'POST /studio/controller/peer':()=>peers.install(settings,payload),
    'POST /studio/controller/peer/revoke':()=>{
     if(payload.expectedController!==undefined&&payload.expectedController!==this.studio.sync.profile().id)
      throw new Error('Open dezelfde Homey om de koppeling in te trekken.');
     return peers.revoke(settings,payload.id,payload.expectedGrant);
    },
    'GET /studio/controller/peer-workspaces':()=>peers.index(settings),
    'GET /studio/controller/peer-workspace':()=>peers.request(settings,method,payload),
    'POST /studio/controller/peer-workspace':()=>peers.request(settings,method,payload),
    'GET /studio':()=>this.studio.bootstrap(true),
    'GET /studio/live':()=>this.studio.catalogue(),
    'POST /studio/editor/devices':()=>this.studio.editorDevices(payload.kind),
    'GET /studio/editor/catalogue':()=>this.studio.catalogue(true),
    'GET /studio/editor':()=>this.studio.bootstrap(false),
    'POST /studio/live/artwork':()=>this.studio.previewArtwork(payload),
    'POST /studio/live/recent':()=>require('./RecentValues')(this.studio.homey).request(payload),
    'POST /studio/live/values':()=>this.studio.previewValues(payload.sources),
    'GET /studio/weather/home':()=>this.studio.weatherHome(),
    'POST /studio/weather/search':()=>this.studio.weather.search(payload.query,payload.provider),
    'POST /studio/weather/select':()=>this.studio.weather.select(payload.location),
    'GET /studio/status':()=>this.studio.status(),
    'GET /studio/controller/panels':()=>this.studio.confirmedPanelSummaries(),
    'POST /studio/controller/linked-ha':()=>{
     if(!Array.isArray(payload.ids)||payload.ids.length>100||
       payload.ids.some(id=>typeof id!=='string'||!/^[a-f0-9]{6}$/.test(id)))
      throw new Error('Ongeldige lijst met Home Assistant-panelen.');
     this.studio.homey.settings.set('studioLinkedHaPanels',[...new Set(payload.ids)]);
     return {saved:true};
    },
    'GET /studio/revision':()=>({syncRevision:this.studio.sync.revision()}),
    'GET /studio/configuration':()=>this.studio.configuration(),
    'POST /studio/panel/remove':()=>this.studio.removePanel(payload.panelId,payload.expectedRevision),
    'POST /studio/state':()=>this.studio.save(payload.state,payload.expectedRevision),
    'POST /studio/deploy/start':()=>{this.studio.sync.check(payload.expectedRevision);return this.studio.startDeployment(payload.panelId,payload.operationId,payload.resetDefault===true);},
    'POST /studio/preview/action':()=>this.studio.testButtonAction(payload.action),
    'POST /studio/panel/install-from-usb':()=>this.studio.homey.drivers.getDriver('panel_hardware').installFromDesktop(payload),
    'POST /studio/panel/discovery':()=>this.studio.homey.drivers.getDriver('panel_hardware').rememberDesktopDiscovery(payload),
    'POST /studio/panel/handover':()=>this.studio.homey.drivers.getDriver('panel_hardware').installFromDesktop(payload,true),
    'POST /studio/panel/handover/start':()=>{
     this.studio.sync.check(payload.expectedRevision);
     return this.studio.startDesktopHandover(payload.panelId,payload.operationId);
    },
    'POST /studio/panel-transport':()=>this.studio.app.runtime.panelTransport(payload),
    'POST /studio/mqtt/test':()=>this.studio.testMqttConnection(payload),
    'POST /studio/mqtt/preview':()=>this.studio.previewMqtt(payload.source),
    'POST /studio/configuration':()=>this.studio.saveConfiguration(payload),
    'POST /studio/icons/upload':()=>this.studio.icons.upload(payload),
    'POST /studio/icons/remove':()=>this.studio.icons.remove(payload.id),
    'POST /studio/diagnostics':()=>{
     if(payload.action==='panel-permanent-incidents')return this.studio.incidents.permanentForPanel(this.studio.device(payload.panelId),payload.key);
     if(payload.action==='panel-permanent-selection')return this.studio.incidents.permanentForPanel(this.studio.device(payload.panelId),undefined,payload);
     if(payload.action==='panel-restart')return require('./features/panel-control/StudioPanelControls').restartPanel(this.studio.device(payload.panelId));
     if(payload.action==='panel-hardware')return this.studio.panelHardware(payload.panelId);
     if(payload.action==='migrate-layout')return this.studio.migrateFirmwareLayout(payload);
     const result=this.studio.app.runtime.diagnostics.request(payload);
     if(payload.action==='reset')this.studio.backup.clearDiagnosticsDownloads();
     return result;
    },
    'POST /studio/backup/preview':()=>this.studio.backup.previewChecked(payload.backup),
    'POST /studio/backup/import':()=>this.studio.backup.importChecked(payload.backup),
    'POST /studio/backup/export':()=>this.studio.backup.export(payload.previous===true),
    'POST /studio/firmware/releases':()=>payload.action?.startsWith('upgrade-')?this.studio.firmwareUpgrade.request(payload):this.studio.firmwareReleases.request(payload),
    'POST /studio/firmware/upload':()=>this.studio.firmwareUpdates.upload(payload),
    'POST /studio/firmware/start':()=>this.studio.firmwareUpdates.start(payload.operationId),
    'POST /studio/sync/draft':()=>this.studio.homey.settings.get('studioSyncDrafts')?.[payload.panelId]||null,
   };
   if(method==='GET'&&/^\/studio\/firmware\/status\/[a-zA-Z0-9_-]+$/.test(route))return this.studio.firmwareUpdates.status(route.split('/').at(-1));
   if(method==='GET'&&/^\/studio\/deploy\/status\/[a-zA-Z0-9_-]+$/.test(route))return this.studio.deploymentStatus(route.split('/').at(-1));
   if(method==='GET'&&/^\/studio\/panel\/[^/]+\/brightness$/.test(route)){const d=this.studio.device(route.split('/')[3]);return {autoBrightness:d.autoBrightness??null,rearBrightness:d.rearLighting?.actual??null};}
   const handler=handlers[method+' '+route];if(!handler)throw Object.assign(new Error('Deze bewerking is niet beschikbaar via Homey.'),{statusCode:404});
   if(method==='POST'&&route==='/studio/preview/action')return this.requestOnce(body,handler);
   if(method==='POST'&&route==='/studio/panel/install-from-usb'&&body.requestId!==undefined)
    return this.requestOnce(body,handler,300000);
   const runtime=this.studio.app.runtime;
   const work=()=>runtime?.diagnostics?runtime.diagnostics.route(method,route,handler):handler();
   return editorRoutes.has(route)&&runtime?.editorWork?runtime.editorWork(work):work();
 }
 async grantPanelControl({panelId,key}={}){
  if(typeof panelId!=='string'||!/^[a-f0-9]{6}$/.test(panelId)||
     typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))
   throw new Error('Ongeldige paneelbedieningstoestemming.');
  const device=this.studio.devices().find(item=>item.nativeId===panelId);
  const transport=this.studio.app.runtime.panelHttp();
  const record=transport.pairing(panelId);
  if(!device||device.getAvailable?.()===false||!record||!transport.selected(panelId))
   throw new Error('Kies een bereikbaar, aan Homey gekoppeld paneel.');
  const wire=Buffer.from(key,'hex');
  try{
   await transport.send(panelId,'core/control/grant',wire);
   return {address:record.address,lifetime:900};
  }finally{wire.fill(0);}
 }
 async grantFirmware({panelId,key,hash,version,transfer}={}){
  if(typeof panelId!=='string'||!/^(?:btn_)?[a-f0-9]{6}$/.test(panelId)||
     typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||
     !Number.isInteger(transfer)||transfer<1||transfer>0xffffffff||!Number.isInteger(version)||version>999999)
   throw new Error('Ongeldige firmwaretoestemming.');
  const nativeId=panelId.replace(/^btn_/,'');
  const device=this.studio.devices().find(item=>item.nativeId===nativeId);
  if(!device||device.getAvailable?.()===false||this.studio.busy)
   throw new Error('Kies een bereikbaar Homey-paneel en wacht tot de vorige bewerking klaar is.');
  const current=Number(/^0\.3\.(\d+)$/.exec(device.firmwareVersion||device.getSetting?.('firmware')||'')?.[1]||0);
  if(current<242)throw new Error('Rechtstreeks bijwerken via Home Assistant vereist paneelfirmware 0.3.242 of nieuwer.');
  if(version<=current)throw new Error('Kies een nieuwere, ondertekende Studio-firmwareversie.');
  const transport=this.studio.app.runtime.panelHttp();
  const record=transport.pairing(nativeId);
  if(!record||!transport.selected(nativeId))throw new Error('Kies een rechtstreeks aan Homey gekoppeld paneel.');
  const wire=Buffer.alloc(72);
  Buffer.from(key,'hex').copy(wire,0);
  Buffer.from(hash,'hex').copy(wire,32);
  wire.writeUInt32LE(version,64);
  wire.writeUInt32LE(transfer,68);
  try{
   await transport.send(nativeId,'core/firmware/grant',wire);
   return {address:record.address};
  }finally{wire.fill(0);}
 }
}
module.exports=StudioDesktopBridge;
