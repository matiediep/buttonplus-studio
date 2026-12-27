'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');

const {measureValue} = require('../settings/button-faces');
const Numeric = require('../settings/numeric-actions');
const DisplayModel = require('../settings/display-model');
const ValueLayouts = require('../settings/value-layouts');
const Configuration = require('./StudioConfiguration');
const SystemValues = require('../settings/system-values');
const isSystemValue = binding => binding.source.startsWith(SystemValues.id + '|');
const isClock = ({source}) => SystemValues.isClockSource(source);
const MqttModel = require('../settings/mqtt-model');
const WeatherTemplates = require('../settings/weather-templates');

function readDeviceOnce(app, reads, id) {
  if (!reads.has(id)) reads.set(id, Promise.resolve().then(() => app.getHomeyDeviceById(id)));
  return reads.get(id);
}

// One subscription per source per panel. A generation invalidates callbacks from an
// old design, including callbacks already waiting for a Homey request to finish.
class StudioBindings {
  constructor(panel) { this.panel=panel; this.generation=0; this.instances=[]; this.values=new Map(); this.trendSources=new Set(); this.nativeSent=new Map(); this.queue=Promise.resolve(); }
  setValue(source, capability) {
    const value=this.trendSources.has(source) ? ValueLayouts.previous(capability,this.values.get(source)) : capability;
    this.values.set(source,value);
    return value;
  }
  async stop() {
    this.generation++;
    const old=this.instances.splice(0);
    this.values.clear();
    this.trendSources.clear();
    this.nativeSent.clear();
    this.compiled=null;
    await Promise.allSettled(old.map(instance=>instance.destroy()));
  }
  async start(compiled) {
    const generation=this.generation+1;
    await this.stop();
    if (generation !== this.generation) return;
    this.compiled=compiled;
    await this.refreshSystemValues();
    if (generation !== this.generation) return;
    const sources=new Set();
    for(const item of compiled.display.items) if(item.device!=='none')sources.add(`${item.device}|${item.capability}`);
    for(const pages of compiled.buttons)for(const row of pages.slice(1))for(const side of ['left','right']) {
      if(row[side+'Device'] && row[side+'Device']!=='none')sources.add(`${row[side+'Device']}|${row[side+'Capability']}`);
      if(row[side+'StudioMeasurement'])sources.add(row[side+'StudioMeasurement'].source);
    }
    const native = AppliedDesigns.get(this.panel.homey.settings)[this.panel.getData().id]?.native;
    this.trendSources=new Set((native?.values||[]).filter(binding=>binding.valueMedia?.trend||binding.trendChart).map(binding=>binding.source));
    if (native) for (const entry of [...native.values,...native.switches]) sources.add(entry.source);
    const deviceReads=new Map();
    const subscriptions=await Promise.allSettled([...sources].map(async source=>{
      const [id,capabilityId]=source.split('|');
      if(id===SystemValues.id)return;
      if(id===DisplayModel.VARIABLE_SOURCE_ID) {
        await this.bindVariable(source,capabilityId,generation).catch(error=>{
          if(generation===this.generation)this.panel.error(error);
        });
        return;
      }
      if(MqttModel.isMqtt(source)) {
        const config=MqttModel.decode(source);
        const instance=this.panel.homey.app.runtime.mqtt.subscribeSource(source,result=>{
          if(generation!==this.generation)return;
          this.setValue(source,{id:capabilityId,type:config.type,value:result.value});
          this.enqueue(generation);
        },{allowInactive:true});
        if(generation!==this.generation)instance.destroy();else this.instances.push(instance);
        return;
      }
      const device=await readDeviceOnce(this.panel.homey.app,deviceReads,id);
        const capability=device.capabilitiesObj?.[capabilityId];
        if(!capability)throw new Error('Een gekoppelde apparaatfunctie is niet beschikbaar.');
        if(generation!==this.generation)return;
        const update=value=>{
          if(generation!==this.generation)return;
          this.setValue(source,{...capability,id:capabilityId,value});
          for (const entry of native?.switches || []) {
            if (entry.source !== source) continue;
            const side = entry.index % 2 ? 'right' : 'left';
            this.panel.stateOverrides?.delete(`${side}_${Math.floor(entry.index/2)}_${entry.page}`);
          }
          this.enqueue(generation);
        };
        const instance=device.makeCapabilityInstance(capabilityId, update);
        this.instances.push(instance);
        this.setValue(source,{...capability,id:capabilityId,value:instance.value ?? capability.value});
    }));
    if (generation !== this.generation) return;
    for(const result of subscriptions)if(result.status==='rejected')this.panel.error(result.reason);
    await this.enqueue(generation);
  }
  async bindVariable(source,id,generation) {
    const logic=this.panel.homey.app.api.logic;
    const read=() => logic.getVariable({id,$cache:false,$updateCache:false});
    const variable=await read();
    if(generation!==this.generation)return;
    let changed=false;
    const receive=(value,live=false)=>{
      if(generation!==this.generation)return;
      this.setValue(source,{id,type:variable.type,units:'',value});
      if(live)this.enqueue(generation);
    };
    const update=()=>{
      changed=true;
      receive(variable.value,true);
    };
    const remove=()=>{
      changed=true;
      receive(undefined,true);
    };
    const subscription={destroy:async()=>{
      variable.removeListener('update',update);
      variable.removeListener('delete',remove);
      await variable.disconnect();
    }};
    variable.on('update',update);
    variable.on('delete',remove);
    this.instances.push(subscription);
    receive(variable.value);
    try {
      await variable.connect();
      if(generation!==this.generation||changed)return;
      // Close the gap between the initial read and the event subscription.
      const current=await read();
      if(!changed)receive(current.value);
    } catch(error) {
      const index=this.instances.indexOf(subscription);
      if(index!==-1) {
        this.instances.splice(index,1);
        await subscription.destroy();
      }
      throw error;
    }
  }
  refreshSystemValues(force=false) { return this.enqueue(this.generation,force,true); }
  refreshStartupValues(state) { return this.enqueue(this.generation,false,false,state); }
  invalidateNativeValues() { this.nativeSent.clear(); }
  /** Records only verified device readings, excluding retained panel bits. */
  confirmSwitches(switches,actual,before) {
    for (const {page,index,source} of switches) {
      if(!actual.has(source))continue;
      const value=actual.get(source);
      const cap=this.values.get(source);
      if (cap && cap===before.get(source)) this.setValue(source,{...cap,value});
      this.nativeSent.set(`${index%2?'right':'left'}_${Math.floor(index/2)}_${page}`,value);
    }
  }
  replay() { return this.enqueue(this.generation,true); }
  enqueue(generation=this.generation,force=false,systemOnly=false,startup) {
    const next=this.queue.catch(()=>{}).then(()=>{
      if(generation!==this.generation || this.panel.deleted || this.panel.disabled)return;
      return this.render(force,systemOnly,startup);
    });
    this.queue=next;
    next.catch(error=>this.panel.error(error));
    return next;
  }
  formatItem(item) {
    const {panel}=this;
    const source=`${item.device}|${item.capability}`;
    const cap=this.values.get(source);
    let value=item.text||'';
    if(item.device!=='none') {
      const missingMqttValue=MqttModel.isMqtt(source) && cap?.value==null;
      if(missingMqttValue)value='?';
      else if(cap?.value===undefined || cap.value===null)value='—';
      else if(typeof cap.value==='number') {
        value=cap.value*Numeric.scale({...cap,id:item.capability});
        if(item.rounding!==null)value=Number(value.toFixed(Number(item.rounding ?? 1)));
      }else value=DisplayModel.value({type:'value'},cap);
      if(!missingMqttValue && item.valueFormat && item.valueFormat!=='raw')value=DisplayModel.value({type:'value',valueFormat:item.valueFormat},cap,Configuration.dateTime(panel.homey));
      const unit=item.hideUnit || cap?.type==='string' || cap?.type==='enum' || item.valueFormat==='grid-power' ? '' : DisplayModel.unit(item,cap?.units);
      if(unit) {
        if(typeof value==='number' && item.rounding!==null)value=value.toFixed(Number(item.rounding ?? 1));
        value=`${value} ${unit}`;
      }
    }
    return value;
  }
  async renderNative(snapshot, force, current, systemOnly, startup) {
    const {panel} = this;
    const applied = snapshot.native;
    const client = panel.homey.app.runtime.native;
    const pageNumber = startup ? startup[8] : panel.page - 1;
    const pages = snapshot.state?.panels.find(p=>p.id===panel.getData().id)?.pages.filter(page=>page.enabled);
    const screen = snapshot.state?.screens.find(s=>s.id===pages?.[pageNumber-1]?.screen);
    const visibleSources = new Set();
    if (screen) for (const element of DisplayModel.elements(snapshot.state,screen))
      visibleSources.add(element.nativeMedia?.source || element.source);
    const eligible = systemOnly ? applied.values.filter(isSystemValue) : applied.values;
    const clocks = [], visible = [], other = [];
    for (const binding of eligible) {
      if (isClock(binding)) clocks.push(binding);
      else if (visibleSources.has(binding.source)) visible.push(binding);
      else if (!startup) other.push(binding);
    }
    const values = [...clocks,...visible,...other];
    const initialReads = startup ? new Map() : null;
    if (startup) {
      const deviceReads = new Map();
      for (const {source} of values) {
        if (this.values.get(source)?.value != null || source.startsWith(DisplayModel.VARIABLE_SOURCE_ID+'|') ||
            MqttModel.isMqtt(source) || initialReads.has(source)) continue;
        const [id,capability] = source.split('|');
        initialReads.set(source,readDeviceOnce(panel.homey.app,deviceReads,id)
          .then(device=>device.capabilitiesObj?.[capability]).catch(()=>undefined));
      }
    }
    if (force) {
      if (systemOnly) for (const {id} of eligible) this.nativeSent.delete(`value:${id}`);
      else this.nativeSent.clear();
    }
    for (const binding of values) {
      if (!current()) return;
      let cap = this.values.get(binding.source);
      const read = initialReads?.get(binding.source);
      if (read && cap?.value == null) {
        const initial = await read;
        if (!current()) return;
        cap = this.values.get(binding.source);
        if (cap?.value == null && initial?.value != null) {
          cap=this.setValue(binding.source,initial);
        }
      }
      if (startup && cap?.value == null) continue;
      const formatted = binding.trendChart ? ValueLayouts.trendSeries(cap) : binding.valueMedia ? ValueLayouts.bindingValue(binding.valueMedia,cap) : binding.weather ? WeatherTemplates.condition(cap?.value) : binding.raw ? (DisplayModel.iconValueKey(cap?.value) || '—') :
        binding.measurement ? measureValue(binding.measurement, cap, cap?.value).text :
        this.formatItem(binding.item);
      const text = String(formatted || (formatted === 0 ? 0 : '—'));
      const key = `value:${binding.id}`;
      if (this.nativeSent.get(key) === text) continue;
      try {
        await client.value(panel.nativeId,binding.id,text);
        if (current()) this.nativeSent.set(key,text);
      } catch (error) {
        if (current()) panel.error(error);
      }
    }
    if (systemOnly || startup) return;
    for (const entry of applied.switches) {
      if (!current()) return;
      const connector = Math.floor(entry.index/2), side = entry.index%2 ? 'right' : 'left';
      const key = `${side}_${connector}_${entry.page}`;
      if(panel.missingSwitches?.has(entry.source) && !panel.stateOverrides.has(key))continue;
      const on = panel.stateOverrides.has(key) ? panel.stateOverrides.get(key) : this.values.get(entry.source)?.value;
      if (typeof on !== 'boolean') continue;
      const previous = panel.buttonValues.get(key);
      if (this.nativeSent.get(key) !== on) {
        try { await client.button(panel.nativeId,entry.page,entry.index,on); }
        catch (error) { if (current()) panel.error(error); continue; }
        if (!current()) return;
        this.nativeSent.set(key,on);
      }
      panel.buttonValues.set(key,on);
      if (previous !== undefined && previous !== on)
        await panel.homey.app.runtime.flows.state(panel,side,connector,entry.page,on);
      if (entry.page === panel.page-1) await panel.safeSetCapabilityValue(`${side}_button.connector${connector}`,on);
    }
  }
  async render(force=false,systemOnly=false,startup) {
    const {panel} = this, generation = this.generation;
    const id = panel.getData().id, studio = panel.homey.app.studio;
    const snapshot = AppliedDesigns.get(panel.homey.settings)[id];
    if ((!startup && !systemOnly && !this.compiled) || !snapshot?.native || !studio.canUpload(id)) return;
    const current = () => generation === this.generation && !panel.stopped &&
      AppliedDesigns.get(panel.homey.settings)[id]?.native?.token===snapshot.native.token &&
      (startup ? panel.switchSyncState?.subarray(0,9).equals(startup.subarray(0,9)) &&
        snapshot.native.token === startup.subarray(4,8).toString('hex') &&
        !studio.uploading?.has(id) : panel.nativeDesignReady && !panel.startupSyncPending);
    if (!current()) return;
    const ids=SystemValues.selectedIds(snapshot.native.values);
    if(ids.size){
      for(const capability of SystemValues.capabilities(Configuration.dateTime(panel.homey),panel.ip,new Date(),panel.diagnostics?.(),ids))
        this.setValue(SystemValues.id+'|'+capability.id,capability);
    }
    await this.renderNative(snapshot,force,current,systemOnly,startup);
  }

}
module.exports=StudioBindings;
