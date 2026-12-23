'use strict';

const StudioIncidentStore=require('../../../vendor/studio/lib/StudioIncidentStore');
const {dismiss}=require('../../../vendor/studio/lib/StudioIncidents');
const {StudioIncidentMqtt}=require('../../../vendor/studio/lib/StudioIncidentMqtt');
const IncidentPage=require('../../../vendor/studio/lib/native/IncidentPage');
const DevicePages=require('../../../vendor/studio/settings/device-pages');

// A full firmware event queue resumes after 250 ms.
const PANEL_DISMISSAL_QUIET_MS=600;

/** Owns Desktop incident sources, editor data and delivery to paired panels. */
class DesktopIncidentPages {
  #store;
  #mqtt;
  #delivery;
  #pendingDismissals=new Map();
  #dismissalTimer;
  #deliveryPending=false;

  /** Uses the existing Desktop data, persistence, broker and panel adapter. */
  constructor({data,mqtt,persist,getPanels,onError}) {
    this.data=data;
    this.getPanels=getPanels;
    this.onError=onError;
    this.#store=new StudioIncidentStore({
      read:()=>this.data.incidents,
      write:records=>{
        const previous=this.data.incidents;
        this.data.incidents=records;
        try { persist(); }
        catch(error) { this.data.incidents=previous; throw error; }
      },
    });
    this.#mqtt=new StudioIncidentMqtt({
      store:this.#store,getState:()=>this.data.state,
      readTimes:()=>this.data.incidentMqttTimes,
      writeTimes:times=>{this.data.incidentMqttTimes=times;persist();},
      mqtt,
    });
  }

  /** Previews, confirms, reads or lifts permanent dismissals on the directly paired panel. */
  permanentForPanel(id,key,selection) {
    const panels=this.getPanels();
    if(typeof id!=='string'||!Object.hasOwn(panels.data.panels,id)||panels.data.panels[id].kind!=='studio')
      throw new Error('Dit paneel is niet gekoppeld aan Button+ Studio.');
    return panels.native.permanentIncidents(id,key,selection);
  }

  /** Updates incident subscriptions after a broker or draft change. */
  syncSources() {
    this.#mqtt.sync();
  }

  /** Applies the existing expiry rules on the runtime's periodic tick. */
  tick() {
    try { this.#store.tick(this.data.state); }
    catch(error) { this.onError(error); }
  }

  /** Projects incident categories and reports for the existing editor catalogue. */
  catalogue() {
    const incidentCategories=this.#mqtt.catalogue();
    const liveSources=new Set(incidentCategories.flatMap(category=>category.topics
      .filter(topic=>!topic.stale).map(topic=>'mqtt:'+topic.id)));
    const incidents=this.#store.forPage({incidentCategories:incidentCategories.map(category=>category.id)})
      .filter(row=>liveSources.has(row.source));
    return {incidentCategories,incidents};
  }

  /** Sends the current incident content for an enabled page on a directly paired panel. */
  async sendPanel(id) {
    const panels=this.getPanels();
    const applied=this.data.nativeApplied?.[id];
    if(!applied||!panels?.httpPanels?.selected(id))return;
    const panel=applied.state.panels.find(item=>item.id===id);
    if(!panel?.pages.some(page=>page.enabled&&DevicePages.pageKind(applied.state,page)==='incidents'))return;
    this.#delivery??=new IncidentPage.IncidentDelivery();
    const firmware=panels.live.get(id)?.firmware||panels.data.panels[id]?.firmware;
    const categories=this.#mqtt.catalogue();
    const language=this.data.dateTime?.langCode;
    const revision=JSON.stringify([this.#store.revision,language,categories]);
    await this.#delivery.send(id,applied.token,firmware,()=>{
      const unknown=new Set(categories.flatMap(category=>category.topics
        .filter(topic=>topic.stale).map(topic=>'mqtt:'+topic.id)));
      const records=Object.fromEntries(Object.entries(this.data.incidents||{})
        .filter(([,row])=>!unknown.has(row.source)));
      return IncidentPage.frames(panel,applied.state,applied.token,records,categories,language,firmware);
    },async(frame,ack)=>{
      if(this.data.nativeApplied[id]!==applied)throw new Error('Het actieve ontwerp is gewijzigd.');
      if(ack)await panels.native.serial(id,()=>panels.native.request(id,IncidentPage.FRAME_ROUTE,frame,
       IncidentPage.REPLY_ROUTE,bytes=>bytes.equals(ack)));
      else await panels.httpPanels.send(id,IncidentPage.FRAME_ROUTE,frame);
    },revision);
  }

  /** Collects validated physical dismissals sent as a burst by the panel. */
  async dismissPanel(id,bytes) {
    const applied=this.data.nativeApplied?.[id];
    if(!applied)return;
    const panel=applied.state.panels.find(item=>item.id===id);
    const row=IncidentPage.dismissal(bytes,panel,applied.state,applied.token,this.data.incidents||{});
    if(!row||row.dismissedAt!=null)return;
    const occurrence=JSON.stringify([id,applied.token,row.key,row.generation]);
    if(this.#pendingDismissals.has(occurrence))return;
    this.#pendingDismissals.set(occurrence,{id,token:applied.token,key:row.key,generation:row.generation});
    this.#scheduleDismissals();
  }

  /** Confirm the exact editor occurrence after persistence, batching only panel updates. */
  dismissEditor(key,generation) {
    const revision=this.#store.revision;
    const dismissed=this.#store.dismiss(key,generation);
    if(this.#store.revision!==revision){
      this.#deliveryPending=true;
      this.#scheduleDismissals();
    }
    return {dismissed};
  }

  /** Share one quiet period for physical gestures and multi-selection in Studio. */
  #scheduleDismissals() {
    if(this.#dismissalTimer)this.#dismissalTimer.refresh();
    else this.#dismissalTimer=setTimeout(()=>this.#flushDismissals(),PANEL_DISMISSAL_QUIET_MS);
  }

  /** Save physical dismissals together and deliver committed changes from either source. */
  #flushDismissals() {
    this.#dismissalTimer=undefined;
    const occurrences=[...this.#pendingDismissals.values()].filter(({id,token})=>
      this.data.nativeApplied?.[id]?.token===token);
    this.#pendingDismissals.clear();
    const revision=this.#store.revision;
    try {
      if(occurrences.length)this.#store.update((records,now)=>{
        for(const {key,generation} of occurrences)dismiss(records,key,generation,now);
      });
    } catch(error) {
      this.onError(error);
    }
    if(this.#deliveryPending||this.#store.revision!==revision){
      this.#deliveryPending=false;
      for(const id of Object.keys(this.data.nativeApplied||{}))this.sendPanel(id).catch(this.onError);
    }
  }

  /** Clears delivery state when a panel reports fresh availability. */
  forgetPanel(id) {
    this.#delivery?.forget(id);
  }

  /** Closes the feature's MQTT subscriptions before the shared broker stops. */
  close() {
    clearTimeout(this.#dismissalTimer);
    this.#flushDismissals();
    this.#mqtt.close();
  }
}

module.exports=DesktopIncidentPages;
