'use strict';

const net=require('node:net');
const fetch=require('../../../vendor/studio/lib/StudioFetch');
const {randomBytes}=require('node:crypto');
const {Bonjour}=require('bonjour-service');
const {vendorFromMdns}=require('../../discovery.cjs');
const panelRoute=require('../../panel-route.cjs');
const {interfaces,discoveryNetworks,localScanHosts}=require('../../local-networks.cjs');
const {panelSubnet,discoverPanelAddresses}=require('../../../vendor/studio/lib/native/PanelDiscovery');
const StarterDesign=require('../../../vendor/studio/settings/starter-design');
const ColorPalette=require('../../../vendor/studio/settings/color-palette');
const DevicePages=require('../../../vendor/studio/settings/device-pages');
const Display=require('../../../vendor/studio/settings/display-model');
const SystemValues=require('../../../vendor/studio/settings/system-values');
const PanelClient=require('../../../vendor/studio/lib/native/PanelClient');

const panelTopic=/^buttonplus\/([a-f0-9]{6})\/(.*)$/;
/** Checks the local IPv4 address accepted by the panel routes. */
function validIP(address){if(net.isIP(address)!==4||/^(0|127|224|255)\./.test(address))throw new Error("Enter the panel’s local IPv4 address.");return address;}
/** Reads a bounded panel discovery response without following redirects. */
async function getJson(url,timeout=1800){const result=await fetch(url,{timeout,size:1024*1024,redirect:'error'});if(!result.ok)throw new Error(`HTTP ${result.status}`);return result.json();}
/** Builds the initial registration design for a panel without a starter placement. */
function defaultPanel(state,id,name,barSlots,homeReturnSeconds){
 return {id,name,room:'Physical panel',count:barSlots.length,demo:false,
  mainColorId:ColorPalette.defaultId(state,'bright-white'),barSlots,deviceSettings:{autoBrightnessEnabled:false},dirty:true,
  ...(homeReturnSeconds!==undefined?{homeReturnSeconds}:{}),
  pages:[{id:'home',name:'Home',enabled:true,screen:null,modules:Array(barSlots.length).fill('')}]};
}

/** Owns Desktop panel registration, discovery and the authenticated HTTP connection. */
class DesktopPanelConnection {
 /** Wires the Desktop transport and the callbacks used by the panel workflows. */
 constructor(runtime,options,workflows){
  this.runtime=runtime;
  this.workflows=workflows;
  this.requestJson=options.requestJson||getJson;
  this.inspectController=options.inspectController||require('../../controller-inspection.cjs').inspectController;
  this.data=runtime.data.hardware??={panels:{}};
  this.live=new Map();
  this.scans=new Map();
  this.discovered=new Map();
  this.addressChanges=new Set();
  const publish=(topic,bytes,frames=false)=>{
   const panel=panelTopic.exec(topic);
   if (!panel || !this.httpPanels?.selected(panel[1])) throw new Error('Pair the panel over the secure HTTP connection.');
   return frames ? this.httpPanels.sendFrames(panel[1],panel[2],bytes) : this.httpPanels.send(panel[1],panel[2],bytes);
  };
  this.native=new PanelClient({
   uploadBulk:(...args)=>this.httpPanels.uploadBulk(...args),
   publishValueBatch:(id,bytes)=>this.httpPanels.send(id,'core/values/batch',bytes),
   replyTimeout:timeout=>Math.max(timeout,4500),
   publishBinary:async (topic,bytes)=>publish(topic,bytes),
   publishFrames:async (topic,frames)=>publish(topic,frames,true),
  });
 }
 /** Reopens saved pairings when the recorded local address is available. */
 async start(){
  await this.#checkListener();
  this.networkTimer=setInterval(()=>{
   if(this.stopped||this.checking||this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)return;
   this.checking=this.#checkListener().catch(error=>this.runtime.log(error.message)).finally(()=>{this.checking=null;});
  },15000);
  this.networkTimer.unref();
 }

 /** Wait for a saved interface to return. Never replace a panel's stored endpoint silently. */
 async #checkListener(){
  const saved=this.data.http;
  if(!Object.keys(saved?.panels||{}).length)return;
  const address=this.httpPanels?.address||saved.address;
  const missing=!interfaces().some(network=>network.address===address);
  if(missing&&!this.networkMissing)
   this.runtime.log('Saved panel network unavailable. Restore the address or reconnect panels with a new CONFIG code.');
  this.networkMissing=missing;
  if(!missing&&!this.httpPanels){
   try{await this.panelHttp(address);}
   catch(error){if(error.code!=='EADDRNOTAVAIL')throw error;}
  }
 }

 /** Creates or reuses the authenticated listener on the selected network interface. */
 async panelHttp(address){
  if(this.httpPanels){
   if(this.httpPanels.address!==address)throw new Error('Select the network interface already used by the HTTP pilot.');
   return this.httpPanels;
  }
  if(!interfaces().some(network=>network.address===address)){
   const error=new Error('Select a local IPv4 network interface.');
   error.code='EADDRNOTAVAIL';
   throw error;
  }
  const {PanelHttp}=require('../../../vendor/studio/lib/native/PanelHttp');
  const {createServer}=require('node:http');
  const {once}=require('node:events');
  const saved=this.data.http;
  const pairs=Object.values(saved?.panels||{});
  const transport=new PanelHttp({
   address,port:pairs.length?(saved.port??49880):0,
   actionPort:pairs.length?(saved.actionPort??pairs.find(record=>record.actionPort)?.actionPort??0):0,
   allowActionPortFallback:true,
   load:()=>this.data.http?.panels,
   save:panels=>{
    this.data.http={address,port:transport.port,actionPort:transport.actions?.port??transport.actionPort,panels};
    this.runtime.persist();
   },
   receive:(...args)=>this.receiveTransport(...args),
   observe:error=>this.runtime.log(error.message),
   acceptsAction:id=>!!this.data.panels[id],
  });
  const server=createServer({requestTimeout:5000,headersTimeout:5000},async (request,response)=>{
   try {
    const id=/^\/api\/app\/nl\.tielemanbeheer\.buttonplus\.studio\/studio\/panel-http\/([a-f0-9]{6})$/.exec(request.url)?.[1];
    if(!id || !['GET','POST'].includes(request.method)){response.writeHead(404).end();return;}
    let result;
    if(request.method==='GET')result=transport.getChallenge(id);
    else{
     const chunks=[];
     let size=0;
     for await(const chunk of request){
      size+=chunk.length;
      if(size>16700){response.writeHead(413).end();return;}
      chunks.push(chunk);
     }
     result=transport.event(id,JSON.parse(Buffer.concat(chunks)).message);
    }
    response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
   }catch{response.writeHead(403).end();}
  });
  server.listen(transport.port,address);
  try{await once(server,'listening');}
  catch(error){
   if(error.code!=='EADDRINUSE'||!transport.port)throw error;
   server.listen(0,address);
   await once(server,'listening');
  }
  transport.port=server.address().port;
  server.on('error',error=>this.runtime.log(error.message));
  this.httpServer=server;
  this.httpPanels=transport;
  if (Object.values(transport.records).some(record=>record.actionPort))
   await transport.startActions().catch(error=>this.runtime.log(error.message));
  return transport;
 }
 /** Dispatches the existing connection, Wi-Fi and diagnostic operations. */
 async panelTransport({id,action='status',field,expected,address,code,ssid,password,mode,token}={}){
  const record=this.data.panels[id];
  if(!record||record.kind!=='studio')throw new Error('Select a paired Studio panel.');
  if(action==='status')return this.httpPanels?.status(id)||{selected:false,connected:false};
  if(this.httpPanels?.selected(id)){
   if(action==='ethernet-status')return this.native.readDiagnostics(id);
   if(action==='ethernet-set'||action==='ethernet-confirm'){
    if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
    await this.native.ethernetCommand(id,action,mode,token);
    return {accepted:true};
   }
  }
  if(action==='wifi-status')return this.httpPanels?.wifiStatus(id)||{status:'idle'};
  if((action==='wifi-diagnostics'||action==='wifi-scan'||action==='wifi-change')&&this.httpPanels?.selected(id)){
   if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
   return this.httpPanels.startWifi(id,{scan:action!=='wifi-change',diagnostics:action==='wifi-diagnostics',ssid,password},ip=>{
    record.address=ip;
    this.runtime.persist();
   });
  }
  if(action==='pair'){
   const result=await this.pair({address:address||record.address,code,expectedId:id},true);
   return {available:result.configuration.panels.find(panel=>panel.id===id)?.available===true};
  }
  if(action==='firmware-probe'&&this.httpPanels?.selected(id)){
   if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
   if(expected&&(!Number.isInteger(expected.version)||![1,2].includes(expected.slot)))throw new Error('Invalid trial version or app slot.');
   return require('../../../vendor/studio/lib/native/FirmwareUpdate').inspectFirmware(this.native,id,expected);
  }
  if(action==='archive-timing'&&this.httpPanels?.selected(id)){
   if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error('Wait for the panel operation to finish.');
   return this.native.measureArchives(id);
  }
  if(action==='value'&&this.httpPanels?.selected(id))return this.native.readValue(id,field);
  throw new Error('Unknown panel operation.');
 }
 /** Delivers authenticated replies to the client and events to the panel workflows. */
 async receiveTransport(topic,bytes,retained){
  const match=panelTopic.exec(topic);
  if(match?.[2]==='core/network/address')return this.observeNetworkAddress(match[1],bytes);
  this.native.receive(topic,bytes,retained);
  return this.workflows.receive(topic,bytes,retained);
 }
 /** Restores the existing paired connection to the panel's signed active address. */
 async observeNetworkAddress(id,bytes){
  const address=bytes.toString('ascii'), record=this.data.panels[id];
  if(!record||record.address===address||!net.isIPv4(address)||/^(0|127|22[4-9]|23[0-9]|24[0-9]|25[0-5])\./.test(address)
    ||this.addressChanges.has(id))return;
  this.addressChanges.add(id);
  try{
   await this.httpPanels.updateAddress(id,address);
   record.address=address;
   this.runtime.persist();
   this.httpPanels.announce(id);
  }finally{this.addressChanges.delete(id);}
 }
 /** Check the Studio identity without probing the vendor API for UDP responders. */
 async #studioCandidate(address,timeout){
  const info=await this.requestJson(`http://${address}:8081/studio/pair`,timeout);
  if(/^[a-f0-9]{6}$/.test(info?.id)&&/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(info?.mac)&&/^[a-f0-9]{32}$/.test(info?.challenge)&&/^04[a-f0-9]{128}$/.test(info?.spake2)){
   const {id,mac,state,firmware}=info;
   return {address,kind:'studio',id,mac,state,firmware,name:`Button+ ${id}`,description:'Studio · secure pairing',discovery:'http',pairingReady:state==='ready',verified:true,paired:!!this.data.panels[id]};
  }
  return null;
 }
 /** Detects a Studio or vendor panel and falls back to known discovery data. */
 async inspect(address,timeout=1800,allowCached=true){
  validIP(address);
  const [secure,vendor]=await Promise.allSettled([
   this.#studioCandidate(address,timeout),
   this.requestJson(`http://${address}/config`,timeout),
  ]);
  if(secure.status==='fulfilled'&&secure.value)return secure.value;
  if(vendor.status==='fulfilled'){
   const info=vendor.value?.info;
   if(info&&/^btn_[a-z0-9]+$/i.test(info.id)&&typeof info.firmware==='string'&&Array.isArray(info.connectors))return {address,kind:'vendor',id:info.id,mac:info.mac,firmware:info.firmware,name:info.name||`Button+ ${info.id}`,description:"Vendor firmware · web API available",discovery:'http',verified:true,pairingReady:false,count:info.connectors.filter(c=>c.type===1).length};
  }
  const discovered=this.discovered.get(address);if(allowCached&&discovered&&Date.now()-discovered.seenAt<30000)return {...discovered,pairingReady:false};
  const known=Object.values(this.data.panels).find(p=>p.address===address);
  // A transferred record is not a discovery result. Only the current transport proves a local pairing.
  if(known&&this.httpPanels?.selected(known.id)&&this.httpPanels.status(known.id).connected)
   return {...known,address,known:true,pairingReady:false,description:"Paired with this Studio installation."};
  throw new Error("No Button+ found. Check IP and Wi-Fi. Press CONFIG twice on a Studio panel to pair.");
 }
 /** Adds the current controller ownership to a detected Studio panel. */
 async inspectForPair(address,options){
  const candidate=await this.inspect(address,1800,true);
  if(candidate.kind!=='studio')return candidate;
  candidate.controller=await this.inspectController(this.runtime,candidate,options);
  return candidate;
 }
 /** Removes a local registration and preserves the existing recovery snapshot. */
 remove(id){
  if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error("Wait for the panel operation to finish.");
  const panel=this.runtime.data.state.panels.find(p=>p.id===id);if(!panel)throw new Error("Panel configuration no longer exists.");
  // Retain a local recovery snapshot. No MQTT or HTTP command is sent to hardware.
  this.runtime.data.beforePanelRemoval={at:new Date().toISOString(),panelId:id,state:structuredClone(this.runtime.data.state),record:structuredClone(this.data.panels[id]||null)};
  this.workflows.releaseBindings(id);
  this.runtime.data.state.panels=this.runtime.data.state.panels.filter(p=>p.id!==id);
  for(const records of [this.data.panels,this.runtime.data.applied,this.runtime.data.nativeApplied||{},this.runtime.data.nativePrevious||{}])delete records[id];
  this.workflows.removeCachedValues(id);
  if(this.httpPanels)this.httpPanels.remove(id).catch(error=>this.runtime.log(error.message));
  else if(this.data.http?.panels)delete this.data.http.panels[id];
  this.live.delete(id);
  this.workflows.resetPendingValues(id);
  this.runtime.persist();return this.runtime.bootstrap();
 }
 /** Starts bounded network discovery and updates an authenticated matching panel address. */
 startScan(address){
  const network=interfaces().find(i=>i.address===address);if(!network)throw new Error("Select a local network adapter.");
  for(const previous of this.scans.values())if(previous.status==='running')previous.cancelled=true;
  const subnet=panelSubnet(network);
  if(!subnet)throw new Error("Select a local network adapter.");
  const id=randomBytes(8).toString('hex'),job={id,status:'running',checked:0,total:0,results:[],network:subnet.label,message:"Searching the network for existing panels…"};this.scans.set(id,job);
  const nearby=new Set(localScanHosts(network));
  const replies=discoverPanelAddresses(address,subnet);
  job.total=nearby.size;
  const merge=result=>{
   if(job.cancelled||this.stopped)return;
   result={...result,paired:!!this.data.panels[result.id],seenAt:result.seenAt||Date.now()};
   const index=job.results.findIndex(p=>p.id===result.id);
   let entry=result;
   if(index>=0){
    const old=job.results[index];
    // A verified web endpoint adds pairing readiness to an independently detected identity.
    entry={...old,...result,pairingReady:old.pairingReady===true||result.pairingReady===true,
     firmware:result.firmware||old.firmware,verified:old.verified||result.verified};
    job.results[index]=entry;
   }else{
    job.results.push(entry);
   }
   this.discovered.set(result.address,entry);
   const record=this.data.panels[result.id];
   if(this.httpPanels?.selected(result.id)&&record?.mac&&result.mac?.toLowerCase()===record.mac.toLowerCase()&&
      record.address!==result.address) {
    this.httpPanels.updateAddress(result.id,result.address).then(()=>{
     record.address=result.address;
     this.runtime.persist();
    }).catch(error=>this.runtime.log(error.message));
   }
  };
  const pending=[];
  let bonjour,browser;
  try{
   bonjour=new Bonjour({interface:network.address},error=>this.runtime.log('mDNS: '+error.message));
   browser=bonjour.find({type:'button'},service=>{
    for(const ip of service.addresses||[])if(subnet.contains(ip)){
     const result=vendorFromMdns(service,ip);if(result)merge(result);
     pending.push(this.inspect(ip,1800,false).then(merge).catch(()=>{}));
    }
   });
  }catch{/* Unicast discovery remains available. */}
  // Verify replies with the same HTTP inspection as nearby and manually entered panels.
  job.promise=replies.then(async addresses=>{
   const candidates=[...new Set([...addresses,...nearby])];
   job.total=candidates.length;
   let cursor=0;
   await Promise.all(Array.from({length:24},async()=>{
    while(cursor<candidates.length&&!this.stopped&&!job.cancelled){
     const ip=candidates[cursor++];
     if(nearby.has(ip))await this.inspect(ip,750,false).then(merge).catch(()=>{});
     else{
      const panel=await this.#studioCandidate(ip,1000).catch(()=>null);
      if(panel?.pairingReady&&panel.mac.replace(/:/g,'').toLowerCase().endsWith(panel.id))merge(panel);
     }
     job.checked++;
    }
   }));
   for(let count=0;count<pending.length;){const batch=pending.slice(count);count=pending.length;await Promise.allSettled(batch);}
   job.status=job.cancelled?'cancelled':'finished';job.message=job.results.length?"Scan complete.":"No panels found. Check Wi-Fi and press CONFIG twice to open pairing.";
  }).catch(error=>{job.status='failed';job.message=error.message;}).finally(()=>{browser?.stop();bonjour?.destroy();});
  return this.scanStatus(id);
 }
 /** Reports discovery progress without returning the running promise. */
 scanStatus(id){const job=this.scans.get(id);if(!job)throw new Error("Scan not found.");const {promise,...result}=job;return result;}
 /** Serializes pairing and reconnection with other panel operations. */
 async pair(options,reconnect=false){
  if(this.runtime.operationBusy||this.runtime.usbBusy||this.runtime.firmware?.busy)throw new Error("Wait for the panel operation to finish.");
  this.runtime.operationBusy=true;
  try{return await this.pairStandalone(options,reconnect);}finally{this.runtime.operationBusy=false;}
 }
 /** Registers the panel that the USB installer identified. */
 async pairFromUsb({address,mac,code,unpaired,starter},onStarter){
  if(starter==='hue'&&unpaired!==true)throw new Error("This panel already has a controller. Use manual pairing or repair.");
  validIP(address);
  const expectedId=mac.replaceAll(':','').slice(-6);
  const saved=Object.values(this.data.panels).find(record=>record.mac?.toLowerCase()===mac);
  if(saved&&saved.id!==expectedId)throw new Error("Panel identity changed. Scan again.");
  if(saved?.homeyControllerId)throw new Error("This panel belongs to Homey. Choose Connect to Homey to keep its connection.");
  const result=await this.pairStandalone({address,expectedId,expectedMac:mac,confirmStandalone:true,code,starter},false,unpaired===true,onStarter);
  return {...result,panelId:expectedId};
 }
 /** Verifies identity and ownership before updating the registration and design. */
 async pairStandalone({address,name,localAddress,expectedId,expectedMac,confirmStandalone=false,code,starter,expectedController,prepareHue=false},reconnect,unpairedFromUsb=false,onStarter){
  if(prepareHue){
   if(starter!=='hue'||reconnect||unpairedFromUsb||!expectedMac||!expectedId)throw new Error('Confirm the selected panel and controller again.');
   const {devices}=await this.runtime.hue.lights();
   if(!devices.length)throw new Error('No lights found on this Hue Bridge.');
   return {lightCount:devices.length};
  }
  const previous=this.data.panels[expectedId];
  const panel=this.runtime.data.state.panels.find(p=>p.id===expectedId);
  if(reconnect&&(!panel||panel.demo||previous?.kind!=='studio'||!previous.mac))throw new Error("Select a paired Studio panel.");
  const retry=code==='@retry';
  if(retry&&!this.httpPanels)throw new Error('Open CONFIG opnieuw en gebruik een nieuwe installatiecode.');
  const candidate=retry?{...this.httpPanels.retryIdentity(address),address,kind:'studio'}:
   await this.inspectForPair(address,{verifyOwnership:!unpairedFromUsb,newPanel:!reconnect&&(unpairedFromUsb||starter!=='hue')});
  if(retry)candidate.controller=await this.inspectController(this.runtime,candidate,{verifyOwnership:true});
  if(candidate.kind!=='studio')throw new Error("Vendor firmware detected. Install Studio via USB first.");
  const hue=starter==='hue'&&!reconnect;
  const reuse=hue&&!unpairedFromUsb&&candidate.controller?.kind==='desktop'&&previous?.kind==='studio'&&previous.address===address&&this.httpPanels?.selected(expectedId);
  if(hue&&!unpairedFromUsb&&(!expectedMac||!expectedController||expectedController!==candidate.controller?.kind))
   throw new Error('Confirm the selected panel and controller again.');
  if(!reuse&&candidate.pairingReady===false)throw new Error("Press CONFIG twice and check pairing mode before connecting.");
  if(candidate.id!==expectedId||(expectedMac&&candidate.mac.toLowerCase()!==expectedMac))throw new Error("Panel identity changed. Scan again.");
  if(!hue&&!unpairedFromUsb&&candidate.controller?.kind==='home-assistant')throw new Error("This panel belongs to Home Assistant. Keep its current connection.");
  if(!hue&&!unpairedFromUsb&&candidate.controller?.kind==='homey')throw new Error("This panel belongs to Homey. Choose Connect to Homey to keep its connection.");
  if(!reconnect&&!hue&&confirmStandalone!==true)throw new Error("Confirm standalone use first. This disconnects the previous controller.");
  if(this.checking)await this.checking;
  const networks=interfaces();
  const route=await panelRoute(address);
  const bound=this.httpPanels?.address;
  const active=networks.some(network=>network.address===bound);
  if(!route)throw new Error("No local network found. Connect to Wi-Fi or Ethernet.");
  if(retry||reuse){
   if(!active)throw new Error('Open CONFIG opnieuw en gebruik een nieuwe installatiecode.');
   localAddress=bound;
  }else if(!localAddress){
   // USB and reconnection have no adapter selector. Keep a working endpoint if possible.
   localAddress=active?bound:route;
  }
  if(!networks.some(network=>network.address===localAddress))throw new Error("Select this computer’s network address.");
  if(previous?.mac&&previous.mac.toLowerCase()!==candidate.mac.toLowerCase())throw new Error("MAC address differs from the paired panel.");
  let lights;
  if(hue){
   if(!(StarterDesign.firmwareBuild(candidate.firmware)>=StarterDesign.minimumFirmware))
    throw new Error('Hue requires panel firmware 0.3.195 or later.');
   lights=await this.runtime.hue.editorCatalogue(true);
   if(lights.devices.length>DevicePages.LEGACY_DEVICE_LIMIT&&StarterDesign.firmwareBuild(candidate.firmware)<DevicePages.WIDE_DEVICE_LIST_BUILD)
    throw new Error('This Hue design requires panel firmware 0.3.'+DevicePages.WIDE_DEVICE_LIST_BUILD+' or later.');
   if(lights.devices.some(device=>device.class==='socket')&&StarterDesign.firmwareBuild(candidate.firmware)<DevicePages.OVERVIEW_SHORTCUTS_BUILD)
    throw new Error('Hue smart plugs require panel firmware 0.3.'+DevicePages.OVERVIEW_SHORTCUTS_BUILD+' or later.');
   if(!lights.devices.length)throw new Error('No lights found on this Hue Bridge.');
  }
  const moving=bound&&bound!==localAddress;
  if(moving){
   if(active&&Object.keys(this.data.http?.panels||{}).some(id=>id!==expectedId))
    throw new Error('Other panels still use this network. Select their adapter.');
   await this.#closeListener();
  }
  let pair;
  try{
   const transport=await this.panelHttp(localAddress);
   pair=reuse?{id:expectedId}:await transport.pair({panelAddress:address,code,verify:identity=>{
    if(identity.id!==candidate.id||identity.mac.toLowerCase()!==candidate.mac.toLowerCase())throw new Error("Panel identity changed. Scan again.");
   }});
  }catch(error){
   // A confirmed offer needs the new listener for @retry. Restore the old one if provisioning failed.
   if(moving&&active&&!this.#canResume(address,expectedId)){
    await this.#closeListener();
    await this.panelHttp(bound).catch(failure=>this.runtime.log(failure.message));
   }
   throw error;
  }
  const inventory=await this.native.read(pair.id);
  if(hue&&(inventory.info.id!==expectedId||(inventory.info.mac&&inventory.info.mac.toLowerCase()!==expectedMac.toLowerCase())))
   throw new Error('Panel identity changed. Scan again.');
  const barSlots=inventory.info.connectors.filter(c=>c.type===1).map(c=>c.id).sort();
  const count=barSlots.length, {firmware,connectors}=inventory.info;
  if(count>DevicePages.MAX_BARS)throw new Error("This panel has more than five button modules.");
  this.live.set(pair.id,{...inventory.info.diagnostics,available:true,firmware,barSlots,connectors,designToken:inventory.designToken,lastSeen:Date.now()});
  const token=this.runtime.data.nativeApplied?.[pair.id]?.token;
  const designChanged=!token||token!==inventory.designToken;
  if(designChanged){
   delete this.runtime.data.applied[pair.id];
   delete this.runtime.data.nativeApplied?.[pair.id];
  }
  if(reconnect){
   this.data.panels[pair.id]={...previous,address,localAddress,firmware,count,connectors};
   if(designChanged)delete this.data.panels[pair.id].configurationRevision;
   this.runtime.persist();
   await this.workflows.restoreBindings(pair.id).catch(error=>this.runtime.log(error.message));
   return this.runtime.bootstrap();
  }
  const record={id:candidate.id,kind:'studio',address,mac:candidate.mac,firmware,count,localAddress,connectors,
   temperatureOffset:previous?SystemValues.temperatureOffset(previous.temperatureOffset):SystemValues.newPanelTemperatureOffset,
   name:String(name||previous?.name||candidate.name).slice(0,80)};
  this.data.panels[record.id]=record;
  const blank=inventory.designSize===0&&inventory.designToken==='00000000';
  // Only an explicit manual replacement may overwrite an existing design.
  if(hue&&(!unpairedFromUsb||blank&&!panel)){
   // Pairing is durable even if building or sending the new design fails. Keep the prior draft until activation.
   this.runtime.persist();
   if(!barSlots.length)throw new Error('Connect a button module to use Hue lighting.');
   const design=this.workflows.starterDesign(this.runtime.data.state,{...record,hueDevices:lights.devices},barSlots,true);
   const target=design.panels.find(item=>item.id===record.id);
   if(!target.pages.some(page=>page.devices?.length&&DevicePages.resolve(design,page.templateId)?.kind==='lamp'))
    throw new Error('No lights found on this Hue Bridge.');
   onStarter?.();
   await this.workflows.deploy(record.id,undefined,false,{...inventory,hueReplacement:true},design);
   return {...this.runtime.bootstrap(),starterPlaced:true};
  }
  const placeStarter=!hue&&(!panel||unpairedFromUsb)&&blank&&
   StarterDesign.firmwareBuild(firmware)>=StarterDesign.minimumFirmware;
  if(!panel){
   const state=this.runtime.data.state;
   if(placeStarter)
    this.runtime.data.state=this.workflows.starterDesign(state,record,barSlots);
   else {
    const homeReturnSeconds=inventory.designSize===0?StarterDesign.defaultHomeReturnSeconds(firmware):undefined;
    state.panels.push(defaultPanel(state,record.id,record.name,barSlots,homeReturnSeconds));
   }
  }else{panel.name=record.name;Display.syncPanelBars(panel,barSlots);}
  const recovered=(!panel||!unpairedFromUsb)&&inventory.designSize>0&&await this.workflows.recoverConfiguration(record.id);
  this.runtime.persist();
  let starterError,starterPlaced=false;
  if(placeStarter&&!recovered){
   try{
    onStarter?.();
    const starter=panel?this.workflows.starterDesign(this.runtime.data.state,record,barSlots,true):undefined;
    await this.workflows.deploy(record.id,undefined,false,inventory,starter);
    starterPlaced=true;
   }
   catch(error){starterError=error.message;this.runtime.log(error.message);}
  }else await this.workflows.refreshStandbyClocks(record.id);
  return {...this.runtime.bootstrap(),...(starterError?{starterError}:starterPlaced?{starterPlaced}:{})};
 }
 /** Updates the recorded availability and resumes connected panel workflows. */
 async receiveAvailability(id,bytes,retained){
  if(!retained)this.runtime.incidents?.forgetPanel(id);
  const available=String(bytes)==='online';
  this.live.set(id,{...this.live.get(id),available,lastSeen:Date.now()});
  if(!available)delete this.live.get(id).designToken;
  if(available&&!this.runtime.firmware?.busy&&!this.runtime.usbBusy){
   if(this.data.panels[id].pendingUsbVersion)return this.workflows.verifyUsbBoot(id);
   await this.workflows.restoreBindings(id);
   return this.workflows.sendIncidentPages(id);
  }
 }

 /** Stops the listeners and lets active discovery scans release their resources. */
 async close(){
  this.stopped=true;
  clearInterval(this.networkTimer);
  await this.checking;
  await this.#closeListener();
  for(const job of this.scans.values())await job.promise;
 }

 /** Retain the new listener only when the transport has a matching confirmed offer. */
 #canResume(address,id){
  try{return this.httpPanels?.retryIdentity(address)?.id===id;}
  catch{return false;}
 }

 /** Release both ports before switching adapters or shutting down. */
 async #closeListener(){
  await this.httpPanels?.close();
  if(this.httpServer)await new Promise(resolve=>this.httpServer.close(resolve));
  this.httpServer=this.httpPanels=null;
 }
}

module.exports={DesktopPanelConnection,interfaces,discoveryNetworks,validIP,getJson};
