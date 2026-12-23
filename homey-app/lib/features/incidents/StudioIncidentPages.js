'use strict';

const AppliedDesigns=require('../../StudioAppliedDesigns');
const Configuration=require('../../StudioConfiguration');
const DevicePages=require('../../../settings/device-pages');

/** Owns Homey incident sources, editor categories and incident page delivery. */
class StudioIncidentPages {
  #homeyIncidents;
  #delivery;
  #mqtt;
  #sourceTimes;
  #manualUpdate=Promise.resolve();
  #incidentStarts;
  #panels=new WeakMap();

  /** Uses the existing Homey services and the current list of Studio devices. */
  constructor(app,listDevices) {
    this.app=app;
    this.homey=app.homey;
    this.listDevices=listDevices;
  }

  /** Previews, confirms, reads or lifts permanent dismissals on the directly paired panel. */
  permanentForPanel(device,key,selection) {
    return this.app.runtime.native.permanentIncidents(device.nativeId,key,selection);
  }

  /** Keeps delivery and confirmation state for the lifetime of a paired device instance. */
  #stateFor(device) {
    let state=this.#panels.get(device);
    if(!state){
      state={};
      this.#panels.set(device,state);
    }
    return state;
  }

  /** Synchronizes Homey and MQTT sources with the saved incident templates. */
  syncIncidentSources() {
    const current=AppliedDesigns.draft(this.homey.settings,{layoutOnly:true});
    if(current?.pageTemplates?.some(template=>template.kind==='incidents')){
      const StudioHomeyIncidents=require('./StudioHomeyIncidents');
      const StudioIncidentDelivery=require('./StudioIncidentDelivery');
      const runtime=this.app.runtime;
      this.#delivery??=new StudioIncidentDelivery(this.homey.settings);
      this.#homeyIncidents??=new StudioHomeyIncidents({
        api:this.app.api,startAt:runtime.incidentStartAt,canDeliver:()=>this.#incidentTargets().length>0,
        configuration:()=>this.homey.settings.get('studioIncidentConfiguration')||{},
        deliver:change=>this.#relayIncidents(change,{homeyEvents:true}),
        onError:error=>runtime.diagnostics.error('studio-incidents',error),
        // The delayed inventory runs after startup cleanup. Release its transient data once idle.
        onSync:count=>{
          runtime.diagnostics.record('incident-inventory-synchronized',{devices:count});
          runtime.scheduleEditorCleanup();
        },
      });
      this.#homeyIncidents.tick();
    }else if(this.#homeyIncidents){
      this.#homeyIncidents.close();
      this.#homeyIncidents=null;
    }
    if(!this.#mqtt&&!current?.incidentSources?.length)return;
    const {StudioIncidentMqtt}=require('../../StudioIncidentMqtt');
    const StudioIncidentStore=require('../../StudioIncidentStore');
    this.#mqtt??=new StudioIncidentMqtt({
      store:new StudioIncidentStore({
        read:()=>this.homey.settings.get('studioMqttIncidentRecords'),
        write:records=>this.homey.settings.set('studioMqttIncidentRecords',records),
      }),
      deliver:change=>this.#relayMqttIncidents(change),getState:()=>AppliedDesigns.draft(this.homey.settings,{layoutOnly:true})||{},
      readTimes:()=>this.#sourceTimes,
      writeTimes:times=>{this.#sourceTimes=times;},
      mqtt:this.app.runtime.externalMqtt(),
      onError:error=>this.app.runtime.diagnostics.error('studio-incidents-mqtt',error),
    });
    this.#mqtt.sync();
  }
  /** Preserves panel dismissals on reconnect and opens a new identity on confirmed recurrence. */
  #relayMqttIncidents(change) {
    const observations=change.observations.map(row=>row.source!==row.category&&row.generation
      ?{...row,stableSubject:row.subject,subject:JSON.stringify([row.subject,row.generation])}:row);
    return this.#relayIncidents({...change,observations});
  }
  /** Identifies verified panels with an enabled incident page in the active design. */
  #incidentTargets(devices=this.listDevices()) {
    const applied=AppliedDesigns.runtime(this.homey.settings);
    const transport=this.app.runtime.httpPanels;
    return devices.flatMap(device=>{
      const id=device.getData().id,design=applied[id];
      if(!design?.active||!device.nativeDesignReady||!transport?.selected(device.nativeId))return [];
      const panel=design.state.panels.find(item=>item.id===id);
      const boot=device.switchSyncState?.readUInt32LE(0);
      return boot&&panel?.pages.some(page=>page.enabled&&DevicePages.pageKind(design.state,page)==='incidents')&&
        require('../../native/IncidentPage').supportsRelay(device.firmwareVersion)?
        [{device,design,panel,boot,baseline:design.native?.token+':'+boot}]:[];
    });
  }
  /** Restores the baseline for a new design or a returning panel. */
  async sendIncidentPages(device,{reconnected=false}={}) {
    const [target]=this.#incidentTargets([device]);
    if(!target)return;
    const state=this.#stateFor(device);
    if((!reconnected&&target.baseline===state.baseline)||target.baseline===state.pendingBaseline)return;
    state.pendingBaseline=target.baseline;
    try {
      const newBaseline=!this.#delivery?.hasBaseline(device.nativeId,target.baseline);
      await this.#homeyIncidents?.resync(device.nativeId);
      if(newBaseline)this.#mqtt?.reload();
    } finally {
      if(state.pendingBaseline===target.baseline)state.pendingBaseline=null;
    }
  }
  /** Keeps one start per active source report across deliveries and Homey restarts. */
  #withIncidentStarts(change) {
    this.#incidentStarts??=this.homey.settings.get('studioIncidentStarts')||{};
    const starts={...this.#incidentStarts};
    const now=Date.now();
    let changed=false;
    const retained=new Set();
    const observations=change.observations.map(row=>{
      const key=JSON.stringify([row.category,row.subject]);
      if(row.status==='healthy'){
        if(Object.hasOwn(starts,key)){delete starts[key];changed=true;}
        return row;
      }
      retained.add(key);
      if(row.status!=='active')return row;
      const startedAt=starts[key]??(row.startedAt>0&&row.startedAt<=now?row.startedAt:now);
      if(starts[key]!==startedAt){starts[key]=startedAt;changed=true;}
      return {...row,startedAt};
    });
    const replaced=new Set(change.replaces||[]);
    if(replaced.size)for(const key of Object.keys(starts)){
      if(!retained.has(key)&&replaced.has(JSON.parse(key)[0])){delete starts[key];changed=true;}
    }
    if(changed){
      this.homey.settings.set('studioIncidentStarts',starts);
      this.#incidentStarts=starts;
    }
    return {...change,observations};
  }

  /** Sends incident updates against the confirmed design and panel boot. */
  async #relayIncidents(change,{homeyEvents=false,requiredCategory}={}) {
    const native=this.app.runtime.native;
    const liveGroups=new Map((this.#mqtt?.catalogue()||[]).map(group=>[group.id,group]));
    const language=Configuration.dateTime(this.homey).langCode;
    const targets=this.#incidentTargets().filter(({device})=>!change.targets||change.targets.includes(device.nativeId));
    if(requiredCategory&&!targets.some(({design,panel})=>panel.pages.some(page=>page.enabled&&
        DevicePages.pageKind(design.state,page)==='incidents'&&page.incidentCategories?.includes(requiredCategory))))
      return 0;
    change=this.#withIncidentStarts(change);
    const results=await Promise.allSettled(targets.map(async({device,design,panel,boot,baseline})=>{
      const IncidentPage=require('../../native/IncidentPage');
      const token=design.native?.token;
      const external=(design.state.incidentSources||[]).map(group=>{
        const id='mqtt:'+group.id;
        return {id,name:group.name,stale:liveGroups.get(id)?.stale??true};
      });
      const deliver=async update=>{
        const frames=IncidentPage.relayFrames(panel,design.state,token,update,external,language,device.firmwareVersion);
        for(const frame of frames){
          const ack=Buffer.concat([frame.subarray(0,5),frame.subarray(7,11)]);
          await native.serial(device.nativeId,async()=>{
            if(AppliedDesigns.runtime(this.homey.settings)[panel.id]?.native?.token!==token||
                device.switchSyncState?.readUInt32LE(0)!==boot)
              throw new Error('Het actieve paneel of ontwerp is gewijzigd.');
            await native.request(device.nativeId,IncidentPage.FRAME_ROUTE,frame,IncidentPage.REPLY_ROUTE,bytes=>bytes.equals(ack));
          });
          this.app.runtime.diagnostics?.record('incident-frame-acknowledged',{
            kind:update.replaces?.length?'initial':'delta',page:frame[4],updates:frame[6],removals:frame[16],bytes:frame.length,
          });
        }
        return frames.length;
      };
      if(!homeyEvents)return deliver(change);
      const categories=new Set(panel.pages.filter(page=>page.enabled&&DevicePages.pageKind(design.state,page)==='incidents')
        .flatMap(page=>page.incidentCategories));
      const count=await this.#delivery.send(device.nativeId,baseline,categories,change,deliver);
      if(this.#delivery.hasBaseline(device.nativeId,baseline))this.#stateFor(device).baseline=baseline;
      return count;
    }));
    const failed=results.find(result=>result.status==='rejected');
    if(failed)throw failed.reason;
    return results.reduce((total,result)=>total+result.value,0);
  }
  /** Accepts a panel confirmation only for the current design and an incident page. */
  confirmIncidentPage(device,bytes) {
    if(bytes.length!==5&&bytes.length!==9)return;
    const id=device.getData().id, applied=AppliedDesigns.runtime(this.homey.settings)[id];
    if(!applied?.active||bytes.subarray(0,4).toString('hex')!==applied.native?.token)return;
    const panel=applied.state.panels.find(item=>item.id===id);
    const page=panel?.pages.filter(item=>item.enabled)[bytes[4]-1];
    if(DevicePages.pageKind(applied.state,page)!=='incidents')return;
    this.#stateFor(device).confirmation={page:bytes[4],token:applied.native.token,at:new Date().toISOString()};
  }
  /** Delivers manual incidents in Flow order and preserves their existing default-category panel IDs. */
  async setCustomIncident(id, report) {
    const {customCategory,customObservations}=require('../../StudioIncidents');
    const observations=customObservations(id,report).map(row=>row.category===customCategory?row:
      // A NUL cannot occur in a device or user-supplied ID.
      {...row,subject:customCategory+'\0'+row.subject});
    await this.#deliverManualIncident(observations,report);
  }

  /** Applies a peer's incident to one Homey-owned panel and returns the number of panel acknowledgements. */
  async setPeerIncident(peerId,{panelId,incidentId,report}={}) {
    if(typeof panelId!=='string'||!/^[a-f0-9]{6}$/.test(panelId)||
        !(report===null||typeof report?.title==='string')||
        (report&&(typeof report.detail!=='string'||typeof report.icon!=='string'||
          typeof report.category!=='string'||typeof report.severity!=='string')))
      throw new Error('Ongeldige storingsopdracht voor een Homey-paneel.');
    const {customObservations}=require('../../StudioIncidents');
    const observations=customObservations(incidentId,report).map(row=>({
      ...row,subject:['peer',peerId,panelId,row.subject].join('\0'),
    }));
    const acknowledgedFrames=await this.#deliverManualIncident(observations,report,[panelId]);
    return {panelId,acknowledgedFrames};
  }

  /** Serializes manual updates and waits for the selected panel pages to acknowledge them. */
  async #deliverManualIncident(observations,report,targets) {
    const requiredCategory=report?observations[0].category:undefined;
    const update=this.#manualUpdate.then(async()=>{
      const count=await this.#relayIncidents({observations,targets},{requiredCategory});
      if(!count)
        throw new Error('Kies de meldingscategorie op een aangesloten storingspagina met paneelfirmware 0.3.263 of nieuwer.');
      return count;
    });
    this.#manualUpdate=update.catch(()=>{});
    return update;
  }

  /** Returns the categories already exposed in the Homey editor catalogue. */
  categories() {
    const {customCategory}=require('../../StudioIncidents');
    const mqttCategories=this.#mqtt?.catalogue()||[];
    return Object.entries(DevicePages.incidentCategoryLabels)
      .filter(([id])=>id.startsWith('homey:')||id===customCategory)
      .map(([id,name])=>({id,name})).concat(mqttCategories);
  }

  /** Returns the last valid incident page confirmation for the given device. */
  pageConfirmation(device) {
    return this.#panels.get(device)?.confirmation;
  }

  /** Resynchronizes incident content after placement records the active design. */
  placementConfirmed(device) {
    if(this.#homeyIncidents)
      void this.sendIncidentPages(device).catch(error=>this.app.runtime.diagnostics?.error('studio-incidents',error))
        .finally(()=>this.app.runtime?.schedulePlacementCleanup?.());
  }

  /** Stops the feature's subscriptions and source watchers when Studio closes. */
  close() {
    this.#mqtt?.close();
    this.#homeyIncidents?.close();
  }
}

module.exports=StudioIncidentPages;
