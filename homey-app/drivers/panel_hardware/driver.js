'use strict';
const AppliedDesigns=require('../../lib/StudioAppliedDesigns');
const {Driver}=require('homey');
const {isIPv4}=require('node:net');
const {panelSubnet,discoverPanelAddresses}=require('../../lib/native/PanelDiscovery');
const {networkInterfaces}=require('node:os');
const {pairCode,pairingIdentity}=require('../../lib/native/PanelPairing');
const {newPanelTemperatureOffset}=require('../../settings/system-values');
const {localized,translate}=require('../../lib/StudioLanguage');
const macKey=value=>String(value||'').replace(/[:-]/g,'').toLowerCase();

/** Render transport observations in the Homey session language. */
function pairingIssue(homey,error){
  return require('../../settings/studio-language').pairingIssue(error.message,homey.i18n?.getLanguage?.());
}

/** Return the ownership warning as data so the pairing page can offer a retry. */
async function pairingResponse(homey,identify) {
  try {
    return await identify();
  } catch(error) {
    const issue=pairingIssue(homey,error);
    if(issue)return issue;
    if(error.code!=='PANEL_OWNED_BY_HOME_ASSISTANT')throw error;
    return {ownershipConflict:true,message:translate(homey,error.message)};
  }
}

class StudioDriver extends Driver {
  #usbRegistrations=new Set();
  /** Verify subnet replies, Desktop handovers and nearby HTTP-only panels before listing. */
  async discoverPairingPanels() {
    const installed=new Set(this.getDevices().flatMap(device=>[device.getData().id,device.nativeId]));
    const remembered=this.desktopDiscoveries??=new Map();
    for(const [id,panel] of remembered)if(panel.expires<=Date.now())remembered.delete(id);
    const candidates=new Map([...remembered.values()].map(({address,mac})=>[address,mac]));
    const localAddress=this.homey.app?.runtime?.localAddress;
    if(isIPv4(localAddress)){
      const localInterface=Object.values(networkInterfaces()).flat().find(item=>item.address===localAddress);
      const subnet=panelSubnet(localInterface||{address:localAddress,netmask:'255.255.255.0'});
      if(localInterface){
        for(const address of await discoverPanelAddresses(localAddress,subnet))
          if(!candidates.has(address))candidates.set(address,null);
      }
      // Keep direct checks for nearby panels with firmware predating UDP discovery.
      const prefix=localAddress.split('.').slice(0,3).join('.');
      for(let suffix=1;suffix<255;suffix++){
        const address=prefix+'.'+suffix;
        if(subnet?.contains(address)&&!candidates.has(address))
          candidates.set(address,null);
      }
    }
    const found=new Map();
    const addresses=[...candidates];
    for(let index=0;index<addresses.length;index+=48){
      await Promise.all(addresses.slice(index,index+48).map(async([address,mac])=>{
        const panel=await pairingIdentity(address,{timeout:mac?1200:550}).catch(()=>null);
        if(panel?.state==='ready'&&!installed.has(panel.id)&&(!mac||macKey(panel.mac)===macKey(mac)))
          found.set(panel.id,{id:panel.id,address,mac:panel.mac});
      }));
    }
    return [...found.values()];
  }
  async rememberDesktopDiscovery({address,mac}={}) {
    const panel=await pairingIdentity(address);
    if(panel.state!=='ready'||panel.mac!==mac)throw new Error('Het paneel is niet klaar voor beveiligde koppeling.');
    const remembered=this.desktopDiscoveries??=new Map();
    for(const [id,item] of remembered)if(item.expires<=Date.now())remembered.delete(id);
    if(remembered.size>=13&&!remembered.has(panel.id))remembered.delete(remembered.keys().next().value);
    remembered.set(panel.id,{address,mac,expires:Date.now()+110000});
    return {id:panel.id};
  }
  panelNames() {
    return new Set([
      ...this.getDevices().map(d=>d.getName()),
      ...(AppliedDesigns.draft(this.homey.settings,{layoutOnly:true})?.panels||[]).map(p=>p.name),
    ]);
  }
  async identify(address,code,names=this.panelNames(),expectedMac,{newPanel=true,verifiedUnpairedUsb=false}={}) {
    await this.homey.app.ready;
    const {runtime,studio}=this.homey.app;
    const config = await runtime.pairPanel(address,code, ({id,mac}) => {
      if(expectedMac&&mac!==expectedMac)throw new Error('Het IP-adres hoort bij een ander paneel.');
      if (this.getDevices().some(device => device.nativeId === id || device.getData().id === id))
        throw new Error('Dit paneel is al gekoppeld.');
    },{newPanel,verifiedUsbMac:verifiedUnpairedUsb?expectedMac:undefined});
    const {id,mac,firmware}=config.info;
    const StarterDesign=require('../../settings/starter-design');
    const savedDraft=AppliedDesigns.draft(this.homey.settings,{layoutOnly:true})?.panels.some(panel=>panel.id===id);
    if(savedDraft&&studio.canPlaceStarter(config)&&
      StarterDesign.firmwareBuild(firmware)>=StarterDesign.minimumFirmware){
      studio.rememberDesktopHandover(id,{mac,designToken:config.designToken,newDevice:true});
    }else if(config.designSize>0&&!studio.desktopHandover(id)&&
      require('../../lib/native/ConfigurationArchive').supported(firmware)){
      const archive=await runtime.native.readConfiguration(id).catch(()=>null);
      if(archive?.panelId===id&&archive.controller.kind==='desktop'&&!archive.controller.host)
        studio.rememberDesktopHandover(id,{mac,designToken:config.designToken,newDevice:true});
    }
    return this.pairingDevice(address,config,names);
  }
  pairingDevice(address,config,names=this.panelNames()) {
    const settings={address,mac:config.info.mac||'',firmware:config.info.firmware};
    for(let i=0;i<8;i++)settings[`connect${i}Type`]=config.info.connectors.find(c=>c.id===i)?.type||0;
    const saved=AppliedDesigns.draft(this.homey.settings,{layoutOnly:true})?.panels.find(p=>p.id===config.info.id);
    let name=saved?.name;
    if(!name) {
      let number=1;
      while(names.has(`Panel ${number}`))number++;
      name=`Panel ${number}`;
    }
    names.add(name);
    return {name,data:{id:config.info.id,nativeId:config.info.id},settings,store:{temperatureOffset:newPanelTemperatureOffset}};
  }
  /** Register only a USB-verified new panel through our own Homey pairing session. */
  async #registerUsbPanel(address,mac,id,code) {
    const call=require('../../lib/homey-manager-request')(this.homey.api);
    const base='/manager/drivers/pairsession';
    const driverUri='homey:app:'+this.homey.manifest.id;
    const driver=this.homey.platformVersion===1?{driverUri,driverId:this.manifest.id}:{driverId:driverUri+':'+this.manifest.id};
    const session=await call('post',base,{type:'pair',...driver});
    if(!session?.id)throw new Error('Homey kon geen koppelsessie starten.');
    const path=base+'/'+encodeURIComponent(session.id);
    try{
      const device=await this.identify(address,code,this.panelNames(),mac,{verifiedUnpairedUsb:true});
      if(device.data.id!==id||device.settings.mac!==mac)throw new Error('Het IP-adres hoort bij een ander paneel.');
      await call('post',path+'/device',device);
      return {id};
    }finally{
      await call('delete',path).catch(error=>this.error('USB pairing session',error.message));
    }
  }

  /** Reconnect existing devices, register new USB panels, or offer a manual handover. */
  async installFromDesktop({address,mac,code,designToken,design,unpaired}={},handover=false) {
    if(!isIPv4(address)||typeof mac!=='string'||!/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/.test(mac))
      throw new Error('Ongeldige paneelgegevens.');
    const id=mac.replaceAll(':','').slice(-6);
    if(handover&&!/^[a-f0-9]{8}$/.test(designToken||''))throw new Error('Ongeldige ontwerpidentificatie.');
    if(handover&&design!==undefined){
      if(!['starter','preserve'].includes(design?.mode)||design.saved?.panels?.length!==1||
         design.saved.panels[0].id!==id||Buffer.byteLength(JSON.stringify(design))>4*1024*1024||
         design.mode==='starter'&&designToken!=='00000000'&&!/^[a-f0-9]{64}$/.test(design.fingerprint||''))
        throw new Error('Ongeldige Desktop-configuratie voor de overdracht.');
    }
    const devices=this.getDevices();
    const identities=this.homey.settings?.get('studioPanelIdentities')||{};
    const savedMac=device=>macKey(device.getSetting('mac')||identities[device.getData().id]?.mac);
    const existing=devices.find(device=>savedMac(device)===macKey(mac))||
      devices.find(device=>device.getData().id===id||device.nativeId===id);
    if(existing) {
      if(savedMac(existing)!==macKey(mac))throw new Error('Homey heeft al een paneel met dit ID.');
      const existingId=existing.getData().id;
      const {studio,runtime}=this.homey.app;
      if(!handover&&code){
        if(existing.disabled||existing.getSetting('disabled')===true)throw new Error('Hervat het gepauzeerde paneel in Homey.');
        await existing.repair(address,pairCode(code));
        const starter=await studio.placeUsbRecoveryStarter(existing);
        return {id:existingId,alreadyAdded:true,reconnected:true,...starter};
      }
      if(handover&&code){
        const normalized=pairCode(code);
        if(existing.disabled||existing.getSetting('disabled')===true)throw new Error('Hervat het gepauzeerde paneel in Homey.');
        if(existing.getAvailable?.()!==false&&runtime.httpPanels?.status(id).connected)
          return {id:existingId,alreadyAdded:true};
        const previous=studio.desktopHandover(existingId);
        const transfer={mac,designToken,design};
        studio.rememberDesktopHandover(existingId,transfer);
        try {
          await existing.repair(address,normalized);
        }catch(error){
          const current=runtime.httpPanels?.status(id);
          if(!current?.connected)studio.rememberDesktopHandover(existingId,previous);
          throw error;
        }
      }
      return {id:existingId,alreadyAdded:true,handoverPending:!!studio.desktopHandover(existingId)};
    }
    if(devices.some(device=>device.getSetting('address')===address))
      throw new Error('Dit IP-adres hoort al bij een ander Homey-paneel. De MAC-adressen verschillen.');
    const pending=handover&&this.homey.app.studio.desktopHandover(id);
    const resume=pending?.mac===mac&&pending.designToken===designToken&&this.homey.app.runtime.httpPanels?.selected(id);
    const offers=this.desktopOffers??=new Map();
    const previous=offers.get(id);
    if(!code&&!resume&&previous?.expires>Date.now()&&previous.designToken===designToken)
      return {id,confirmationRequired:true};
    if(!resume&&!code)
      throw Object.assign(new Error('Open de beveiligde koppelmodus op het paneel.'),{code:'PAIR_CODE_REQUIRED'});
    const normalized=resume?undefined:pairCode(typeof code==='string'?code:'');
    if(!resume){
      const observed=await pairingIdentity(address);
      if(observed.id!==id||observed.mac!==mac||observed.state!=='ready')
        throw new Error('Het paneel is niet klaar voor beveiligde koppeling.');
    }
    if(!handover&&unpaired===true){
      if(previous?.claiming||this.#usbRegistrations.has(id))throw new Error('Homey voegt dit paneel al toe.');
      offers.delete(id);
      this.#usbRegistrations.add(id);
      try{return await this.#registerUsbPanel(address,mac,id,normalized);}
      finally{this.#usbRegistrations.delete(id);}
    }
    for(const [key,value] of offers)if(value.expires<=Date.now())offers.delete(key);
    if(!offers.has(id)&&offers.size>=13)throw new Error('Er staan te veel panelen klaar om toe te voegen.');
    offers.set(id,{address,mac,designToken:handover?designToken:undefined,design:design||pending?.design,code:normalized,
      verifiedUnpairedUsb:!handover&&unpaired===true,
      expires:Date.now()+110000});
    return {id,confirmationRequired:true};
  }
  async acceptDesktopPanel(id) {
    const offer=this.desktopOffers?.get(id);
    if(!offer||offer.expires<=Date.now())throw new Error('De Desktop-koppeling is verlopen. Probeer het opnieuw in Desktop.');
    if(offer.claiming)throw new Error('Homey voegt dit paneel al toe.');
    if(this.getDevices().some(device=>device.getData().id===id||device.nativeId===id))
      throw new Error('Dit paneel is al gekoppeld.');
    offer.claiming=true;
    const {address,mac,code,designToken,design,verifiedUnpairedUsb}=offer;
    const {studio,runtime}=this.homey.app;
    try {
      if(designToken)studio.rememberDesktopHandover(id,{mac,designToken,design,newDevice:true});
      if(code){
        const device=await this.identify(address,code,this.panelNames(),mac,{newPanel:!designToken,verifiedUnpairedUsb});
        delete offer.code;
        return device;
      }
      const config=await runtime.native.read(id);
      const actualMac=config.info.diagnostics?.mac||config.info.mac;
      if(!runtime.httpPanels?.selected(id)||actualMac?.toLowerCase()!==mac)
        throw new Error('De beveiligde paneelverbinding is niet beschikbaar.');
      return this.pairingDevice(runtime.httpPanels.pairing(id).address,{...config,info:{...config.info,mac}});
    }catch(error){
      if(designToken&&!runtime.httpPanels?.selected(id))studio.rememberDesktopHandover(id);
      throw error;
    }finally{
      offer.claiming=false;
    }
  }
  /** Register discovery and secure pairing for the Homey pairing session. */
  async onPair(session) {
    let selected=[];
    const desktopClaims=new Map();
    let discovered=new Map();
    const register=(id,run)=>session.setHandler(id,(...args)=>localized(this.homey,()=>run(...args)));
    register('list_devices',async()=>{
      const existing=new Set(this.getDevices().map(device=>device.getData().id));
      const offered=[...(this.desktopOffers||[])].filter(([id,offer])=>offer.expires>Date.now()&&!existing.has(id));
      const offers=new Set(offered.map(([id])=>id));
      discovered=new Map((await this.discoverPairingPanels()).filter(panel=>!offers.has(panel.id))
        .map(panel=>['discovered-'+panel.id,panel]));
      return [
        ...offered.map(([id])=>({name:'Button+ '+id+' · Button+ Studio Desktop',data:{id:'desktop-'+id}})),
        ...[...discovered].map(([id,panel])=>({name:'Button+ '+panel.id,data:{id}})),
        {name:translate(this.homey,'Handmatig verbinden'),data:{id:'manual_connection'}},
      ];
    });
    register('list_devices_selection',async devices=>{selected=devices;});
    register('manual_connection_setup',async()=>selected);
    register('discovered_connection',async({id,code})=>{
      const panel=discovered.get(id);
      if(!panel||!selected.some(device=>device.data.id===id))
        throw new Error('Kies het paneel in de Homey-koppellijst.');
      return pairingResponse(this.homey,()=>this.identify(panel.address,code,this.panelNames(),panel.mac));
    });
    register('desktop_connection',({id}={})=>{
      if(!/^desktop-[a-f0-9]{6}$/.test(id||'')||!selected.some(device=>device.data.id===id))
        throw new Error('Kies het paneel in de Homey-koppellijst.');
      const current=desktopClaims.get(id);
      if(!current||current.error) {
        const job={pending:true};
        desktopClaims.set(id,job);
        void this.acceptDesktopPanel(id.slice(8)).then(device=>{job.device=device;})
          .catch(error=>{job.error=translate(this.homey,error.message);})
          .finally(()=>{job.pending=false;});
      }
      return {started:true};
    });
    register('desktop_connection_status',({id}={})=>{
      const job=desktopClaims.get(id);
      if(!job)throw new Error('Kies het paneel in de Homey-koppellijst.');
      return job;
    });
    register('manual_connection',({ip,code})=>pairingResponse(this.homey,async()=>{
      const device=await this.identify(ip,code);
      if(this.getDevices().some(d=>d.getData().id===device.data.id))throw new Error('Dit paneel is al gekoppeld.');
      return device;
    }));
  }
  async onRepair(session,device) {
    const register=(id,run)=>session.setHandler(id,(...args)=>localized(this.homey,()=>run(...args)));
    let status;
    register('set_ip_setup',async()=>device.ip);
    register('set_ip_connection',({ip,code})=>{
      if(status?.pending)return status;
      status={stage:'checking',pending:true};
      void repair(ip,code);
      return status;
    });
    register('set_ip_status',()=>status);

    const repair=async (ip,code)=>{
      try {
        const result=await device.repair(ip,code,stage=>{ status={stage,pending:true}; });
        status={stage:result.available?'connected':'paused'};
      } catch (error) {
        const issue=pairingIssue(this.homey,error);
        if(issue)status={error:issue.message,retry:issue.retry};
        else if (error.type === 'system' || error.type === 'request-timeout' ||
            error.message === 'Open de beveiligde koppelmodus op het paneel.') {
          status={errorKey:'repairUnreachable'};
        } else if (error.code === 'PANEL_REPLY_TIMEOUT') {
          status={errorKey:'repairNoReply'};
        } else {
          status={error:translate(this.homey,error.message || String(error))};
        }
      }
    };
  }
}
module.exports=StudioDriver;
