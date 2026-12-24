'use strict';

const {isIPv4}=require('node:net');

const PanelClient=require('../../native/PanelClient');

/** Owns Homey's secured panel connection and its protocol clients. */
class StudioPanelConnection {
  /** Uses the Homey settings and callbacks supplied by the app lifecycle. */
  constructor({settings,getStudio,getAddress,acceptsAction,receivePanel,onError,onPairFinished}) {
    this.settings=settings;
    this.getStudio=getStudio;
    this.getAddress=getAddress;
    this.acceptsAction=acceptsAction;
    this.receivePanel=receivePanel;
    this.addressChanges=new Set();
    this.onError=onError;
    this.onPairFinished=onPairFinished;
  }

  /** Wires the native command client to the selected transport. */
  initializeClient() {
    this.native=new PanelClient({
      uploadBulk:(...args)=>this.httpPanels.uploadBulk(...args),
      publishValueBatch:(id,bytes)=>this.httpPanels.send(id,'core/values/batch',bytes),
      replyTimeout:timeout=>Math.max(timeout,4500),
      publishBinary:(topic,bytes)=>this.publishPanel(topic,bytes),
      publishFrames:(topic,frames)=>this.publishPanel(topic,frames,true),
    });
  }

  /** Reopens the action receiver for panels that are already paired. */
  async startPairedPanels() {
    const paired=Object.values(this.settings.get('studioPanelHttp')||{});
    if(!paired.length)return;
    const transport=this.panelHttp();
    if(paired.some(record=>record.actionPort))
      await transport.startActions().catch(error=>this.onError('panel-actions',error));
  }

  /** Prevents transport changes while Studio is placing an active design. */
  requireIdle(studio) {
    if(studio.busy||studio.uploading.size)throw new Error('Wacht tot de paneelbewerking klaar is.');
  }

  /** Creates the authenticated HTTP transport only when it is needed. */
  panelHttp() {
    const {PanelHttp}=require('../../native/PanelHttp');
    return this.httpPanels??=new PanelHttp({
      load:()=>this.settings.get('studioPanelHttp'),
      save:value=>this.settings.set('studioPanelHttp',value),
      address:this.getAddress(),
      observe:error=>this.onError('panel-http',error),
      requireActionSourceAddress:true,
      acceptsAction:this.acceptsAction,
      receive:(...args)=>this.receive(...args),
    });
  }
  /** Handles the existing authenticated panel callback. */
  panelHttpCallback(id, body) {
    if(!this.httpPanels)throw new Error('De HTTP-paneelproef is niet actief.');
    return body===undefined ? this.httpPanels.getChallenge(id) : this.httpPanels.event(id,body?.message);
  }
  /** Routes the existing Studio commands to the selected Homey panel. */
  panelTransport({id,action='status',field,address,code,expected,ssid,password,mode,token} = {}) {
    const studio=this.getStudio();
    const panel=studio.device(id);
    if(action==='status')return {...(this.httpPanels?.status(panel.nativeId)||{selected:false,connected:false}),
      switchSyncPending:panel.startupSyncPending===true, switchSyncKnown:!!panel.switchSyncState};
    if(action==='pair') {
      this.requireIdle(studio);
      return panel.repair(address||panel.ip,code);
    }
    if(this.httpPanels?.selected(panel.nativeId)){
      if(action==='ethernet-status')return this.native.readDiagnostics(panel.nativeId);
      if(action==='ethernet-set'||action==='ethernet-confirm'){
        this.requireIdle(studio);
        return this.native.ethernetCommand(panel.nativeId,action,mode,token).then(()=>({accepted:true}));
      }
      if(action==='wifi-status')return this.httpPanels.wifiStatus(panel.nativeId);
      if(action==='wifi-diagnostics'||action==='wifi-scan'||action==='wifi-change'){
        this.requireIdle(studio);
        return this.httpPanels.startWifi(panel.nativeId,{scan:action!=='wifi-change',diagnostics:action==='wifi-diagnostics',ssid,password},
          ip=>panel.updateDiscoveryAddress(ip));
      }
      if(action==='firmware-probe'){
        this.requireIdle(studio);
        if(expected && (!Number.isInteger(expected.version) || ![1,2].includes(expected.slot)))
          throw new Error('Ongeldige opstartversie of app-partitie.');
        return require('../../native/FirmwareUpdate').inspectFirmware(this.native,panel.nativeId,expected);
      }
      if(action==='diagnostics')return this.native.readDiagnostics(panel.nativeId);
      if(action==='archive-timing') {
        this.requireIdle(studio);
        return this.native.measureArchives(panel.nativeId);
      }
      if(action==='value')return this.native.readValue(panel.nativeId,field);
    }
    throw new Error('Gebruik Repareren bij het paneel in Homey om de installatiecode in te voeren.');
  }
  /** Verifies identity and ownership before granting the panel a Homey connection. */
  async pairPanel(address,code,verify,{newPanel=false,verifiedUsbMac}={}) {
    try {
      const panel=await this.panelHttp().pair({panelAddress:address,code,verify:async identity=>{
        await verify?.(identity);
        const StudioPanelPeers=require('../../StudioPanelPeers');
        if(newPanel&&code!=='@retry'){
          const {confirmUnpaired}=require('../../native/PanelPairing');
          await StudioPanelPeers.checkNewPanelOwner(this.settings,identity.id,
            ()=>identity.mac===verifiedUsbMac||confirmUnpaired(address));
        }else{
          await StudioPanelPeers.checkPairingOwner(this.settings,identity.id);
        }
      }});
      const config=await this.native.read(panel.id);
      return {...config,info:{...config.info,mac:panel.mac}};
    } finally {
      this.onPairFinished();
    }
  }
  /** Sends an outbound command through the selected secured connection. */
  publishPanel(topic, bytes, frames=false) {
    const panel=/^buttonplus\/([a-f0-9]{6})\/(.+)$/.exec(topic);
    if (!panel || !this.httpPanels?.selected(panel[1])) throw new Error('Koppel dit paneel via de beveiligde paneelverbinding.');
    return frames ? this.httpPanels.sendFrames(panel[1],panel[2],bytes) : this.httpPanels.send(panel[1],panel[2],bytes);
  }
  /** Resolves pending protocol requests before dispatching device events. */
  receive(topic,data,retained) {
    this.native?.receive(topic,data,retained);
    const route=/^buttonplus\/([a-f0-9]{6})\/(core\/.+|probe\/availability)$/.exec(topic);
    if(route?.[2]==='core/network/address')return this.observeNetworkAddress(route[1],data);
    if(route)return this.receivePanel(route[1],route[2],data,retained);
  }

  /** Applies a signed address reported by the currently paired panel. */
  async observeNetworkAddress(nativeId, bytes) {
    const address=bytes.toString('ascii');
    const panel=this.getStudio().devices().find(device=>device.nativeId===nativeId);
    if(!panel||address===panel.ip||!isIPv4(address)||/^(0|127|22[4-9]|23[0-9]|24[0-9]|25[0-5])\./.test(address)
      ||this.addressChanges.has(nativeId))return;
    this.addressChanges.add(nativeId);
    try { await panel.updateDiscoveryAddress(address); }
    finally { this.addressChanges.delete(nativeId); }
  }

  /** Shuts down the panel transport and its listener. */
  async close() {
    await this.httpPanels?.close();
  }
}

module.exports=StudioPanelConnection;
