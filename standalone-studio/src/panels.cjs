'use strict';
const PanelClient=require('../vendor/studio/lib/native/PanelClient');
const DesktopLiveValues=require('./features/live-values/DesktopLiveValues.cjs');
const DesktopButtonActions=require('./features/panel-control/DesktopButtonActions.cjs');
const {DesktopPanelConnection,interfaces,discoveryNetworks,validIP,getJson}=require('./features/panel-connection/DesktopPanelConnection.cjs');
const Pin=require('../vendor/studio/lib/native/PinPrompt');
const {DISMISS_ROUTE}=require('../vendor/studio/lib/native/IncidentPage');
/** Exposes the existing panel workflows and coordinates placement and live values. */
class Panels {
 /** Wires the panel connection to placement, recovery and live-value operations. */
 constructor(runtime,options={}){
  this.runtime=runtime;
  this.connection=new DesktopPanelConnection(runtime,options,{
   receive:(...args)=>this.receive(...args),
   releaseBindings:id=>this.releaseBindings(id),
   removeCachedValues:id=>this.liveValues.removeCachedValues(id),
   resetPendingValues:id=>this.liveValues.resetPendingValues(id),
   restoreBindings:id=>this.restoreBindings(id),
   starterDesign:(...args)=>this.starterDesign(...args),
   recoverConfiguration:id=>this.recoverConfiguration(id),
   deploy:(...args)=>this.deploy(...args),
   refreshStandbyClocks:id=>this.refreshStandbyClocks(id),
   verifyUsbBoot:id=>this.verifyUsbBoot(id),
   sendIncidentPages:id=>this.sendIncidentPages(id),
  });
  this.data=this.connection.data;this.live=this.connection.live;
  this.liveValues=new DesktopLiveValues(runtime,this);
  this.buttonActions=new DesktopButtonActions(runtime,this);
 }
 /** Exposes the transport used by the existing firmware and panel operations. */
 get httpPanels(){return this.connection.httpPanels;}
 /** Supplies the transport for existing callers that provide an instance. */
 set httpPanels(transport){this.connection.httpPanels=transport;}
 /** Exposes the authenticated protocol client to placement and maintenance. */
 get native(){return this.connection.native;}
 /** Supplies the protocol client for existing integrations. */
 set native(client){this.connection.native=client;}
 /** Shares the stop flag with discovery and live-value operations. */
 get stopped(){return this.connection.stopped;}
 /** Stops accepting new discovery or live-value work. */
 set stopped(value){this.connection.stopped=value;}
 /** Opens recorded connections, then starts the panel's live-value work. */
 async start(){
  await this.connection.start();
  this.standbyClock=setInterval(()=>void this.refreshStandbyClocks(),3600000);
  this.standbyClock.unref();
  this.clock=setInterval(()=>{
   for(const [id,record]of Object.entries(this.data.panels)){
    if(record.kind!=='studio'||this.live.get(id)?.available!==true)continue;
    this.refreshWeather(id);
    this.sendIncidentPages(id).catch(error=>this.runtime.log(error.message));
    if(Number(record.firmware?.split('.').at(-1))>=118)this.readSleepState(id).catch(error=>this.runtime.log(error.message));
   }
   this.refreshValues().catch(error=>this.runtime.log(error.message));
  },30000);
  for(const [id,record]of Object.entries(this.data.panels))if(record.kind==='studio')this.restoreBindings(id).catch(error=>this.runtime.log(error.message));
 }
 /** Opens the authenticated HTTP connection on the selected adapter. */
 panelHttp(address){return this.connection.panelHttp(address);}
 /** Handles the existing panel transport route. */
 panelTransport(options={}){return this.connection.panelTransport(options);}
 /** Passes a transport message through authentication and event dispatch. */
 receiveTransport(topic,bytes,retained){return this.connection.receiveTransport(topic,bytes,retained);}
 /** Detects a panel at the given IPv4 address. */
 inspect(address,timeout=1800,allowCached=true){return this.connection.inspect(address,timeout,allowCached);}
 /** Detects the panel and checks controller ownership. */
 inspectForPair(address,options){return this.connection.inspectForPair(address,options);}
 /** Removes the local registration through the connection component. */
 remove(id){return this.connection.remove(id);}
 /** Starts the existing network discovery operation. */
 startScan(address){return this.connection.startScan(address);}
 /** Returns discovery progress for the existing route. */
 scanStatus(id){return this.connection.scanStatus(id);}
 /** Pairs a panel or reconnects its existing registration. */
 pair(options,reconnect=false){return this.connection.pair(options,reconnect);}
 /** Registers a panel verified by USB setup. */
 pairFromUsb(options,onStarter){return this.connection.pairFromUsb(options,onStarter);}
 /** Applies an existing standalone pairing request. */
 pairStandalone(options,reconnect,unpairedFromUsb=false,onStarter){return this.connection.pairStandalone(options,reconnect,unpairedFromUsb,onStarter);}
 /** Reads an existing panel design through the Desktop placement component. */
 recoverConfiguration(id){return this.runtime.placement.recoverConfiguration(this,id);}
 /** Forwards an active panel's incident refresh to the Desktop incidents feature. */
 async sendIncidentPages(id){
  return this.runtime.incidents?.sendPanel(id);
 }
 /** Forwards the paired panel's dismissal to the Desktop incidents feature. */
 async dismissPanelIncident(id,bytes){
  return this.runtime.incidents?.dismissPanel(id,bytes);
 }
 /** Dispatches an incoming message from a known panel to its owner. */
 async receive(topic,bytes,retained){
  const match=/^buttonplus\/([a-f0-9]{6})\/(.*)$/.exec(topic);if(!match)return;
  const [,id,route]=match;if(!this.data.panels[id])return;
  if(route===Pin.RESULT&&!retained){
   const result=Pin.result(bytes);
   if(result?.outcome==='accepted')this.runtime.log(`PIN access (${id}): ${result.name||'—'} → ${result.title}`);
   return;
  }
  if(route===DISMISS_ROUTE&&!retained)return this.dismissPanelIncident(id,bytes);
  if(route==='core/sleep/state'&&!retained&&bytes.length===4){const state=PanelClient.decodeSleepState(bytes);if(state)this.live.set(id,{...this.live.get(id),sleepState:state});return;}
  if(route==='probe/availability')return this.connection.receiveAvailability(id,bytes,retained);
  const sensor=route==='core/illuminance/state'?'lux':route==='core/temperature/state'?'temperatureC':null;
  if(sensor)return this.liveValues.receiveSensor(id,sensor,bytes);
  if(route==='core/button/input'&&!retained)return this.handleInput(id,bytes);
 }
 /** Dispatches an authenticated input event to the configured button workflow. */
 handleInput(id,bytes){return this.buttonActions.handleInput(id,bytes);}
 /** Prepares an initial design for the existing panel setup path. */
 starterDesign(state,record,slots,rebuild=false){return this.runtime.placement.starterDesign(state,record,slots,rebuild);}
 /** Places a design through the existing panel adapter entry point. */
 deploy(id,onProgress,resetDefault=false,initialHardware,initialDesign){
  return this.runtime.placement.deployToPanel(this,id,onProgress,resetDefault,initialHardware,initialDesign);
 }
 /** Validates local design sources through the placement component. */
 validateSources(state,id){return this.runtime.placement.validateSources(state,id);}
 async readSleepState(id){
  const record=this.data.panels[id];
  if(!record||!(Number(/^0\.3\.(\d+)$/.exec(record.firmware||'')?.[1])>=118))throw new Error("Sleep control needs firmware 0.3.118 or later.");
  const state=await this.native.readSleepState(id);this.live.set(id,{...this.live.get(id),sleepState:state});return state;
 }
 /** Restart a locally managed panel when no other operation is active. */
 async restartPanel(id){
  const record=this.data.panels[id];
  if(record?.kind!=='studio'||record.homeyControllerId||record.controller?.host==='home-assistant')
   throw new Error('Dit paneel is niet gekoppeld aan Button+ Studio.');
  if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)
   throw new Error('Wacht tot de paneelbewerking klaar is.');
  return this.native.restartPanel(id,record.firmware);
 }
 async controlSleep(id,mode){
  if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error("Wait for the panel operation to finish.");
  const record=this.data.panels[id];
  if(!record||!(Number(/^0\.3\.(\d+)$/.exec(record.firmware||'')?.[1])>=118))throw new Error("Sleep control needs firmware 0.3.118 or later.");
  const state=await this.native.controlSleep(id,mode);this.live.set(id,{...this.live.get(id),sleepState:state});return state;
 }
 /** Restarts bound panel sources after connection or placement. */
 restoreBindings(id){return this.liveValues.restoreBindings(id);}
 /** Releases the subscriptions when a panel is detached or reconfigured over USB. */
 releaseBindings(id){this.liveValues.releaseBindings(id);}
 /** Formats and sends a live value through the existing adapter entry point. */
 sendValue(id,entry,value,sourceCapability,referenceCapability,initial=false){
  return this.liveValues.sendValue(id,entry,value,sourceCapability,referenceCapability,initial);
 }
 /** Refreshes the weather bindings for a connected panel. */
 refreshWeather(id){return this.liveValues.refreshWeather(id);}
 async verifyUsbBoot(id){
  const record=this.data.panels[id];if(!record?.pendingUsbVersion||this.runtime.firmware?.busy||this.runtime.usbBusy||this.live.get(id)?.available!==true)return;
  this.usbBootChecks??=new Set();if(this.usbBootChecks.has(id))return;this.usbBootChecks.add(id);
  try{
   const info=await this.native.readDiagnostics(id);
   if(info.mac?.toLowerCase()!==record.mac.toLowerCase()||!/^0\.3\.\d+$/.test(info.firmware))throw new Error("Panel identity mismatch after USB update.");
   record.usbBootWarning=info.firmware===record.pendingUsbVersion?'':`After USB update, running ${info.firmware} ; expected ${record.pendingUsbVersion}.`;
   record.firmware=info.firmware;delete record.pendingUsbVersion;this.live.set(id,{...this.live.get(id),firmware:info.firmware});this.runtime.persist();await this.restoreBindings(id);
  }catch(error){this.runtime.log(error.message);}finally{this.usbBootChecks.delete(id);}
 }
 /** Refreshes the clocks for connected panels that use controller time. */
 refreshStandbyClocks(only){return this.liveValues.refreshStandbyClocks(only);}
 /** Refreshes system values through the existing adapter entry point. */
 refreshValues(only,onlyCapability){return this.liveValues.refreshValues(only,onlyCapability);}
 /** Closes the connection and releases live-value timers and subscriptions. */
 async close(){
  this.stopped=true;
  this.liveValues.flushCache();
  clearInterval(this.clock);
  clearInterval(this.standbyClock);
  await this.connection.close();
  this.liveValues.close();
 }
}
module.exports={Panels,interfaces,discoveryNetworks,validIP,getJson};
