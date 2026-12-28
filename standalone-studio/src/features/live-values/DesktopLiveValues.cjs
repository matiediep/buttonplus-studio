'use strict';

const {isHueSource,isHueRoom,hueClock}=require('../../hue-lights.cjs');
const DevicePages=require('../../../vendor/studio/settings/device-pages');
const WasteTemplates=require('../../../vendor/studio/settings/waste-templates');
const {supportsValueBatches}=require('../../../vendor/studio/lib/native/PanelValueQueue');
const {hasPanelClock,MIN_BUILD:MIN_NTP_BUILD}=require('../../../vendor/studio/lib/native/panel-clock');
const {initialValuesFor,initialGroupSize}=require('../../../vendor/studio/lib/InitialValueQueue');
const {initialPage}=require('../../../vendor/studio/lib/InitialValuePage');
const LiveValueCache=require('../../../vendor/studio/lib/native/LiveValueCache');
const Display=require('../../../vendor/studio/settings/display-model');
const ValueLayouts=require('../../../vendor/studio/settings/value-layouts');
const SystemValues=require('../../../vendor/studio/settings/system-values');
const OpenMeteo=require('../../../vendor/studio/lib/OpenMeteo');
const PanelWeather=require('../../../vendor/studio/lib/PanelWeather');
const WeatherTemplates=require('../../../vendor/studio/settings/weather-templates');
const MqttModel=require('../../../vendor/studio/settings/mqtt-model');
const recentValues=require('../../../vendor/studio/lib/RecentValues');
const {dynamicValue}=require('../../../vendor/studio/settings/value-color-scale');
const Faces=require('../../../vendor/studio/settings/button-faces');

/** Owns Desktop subscriptions, initial values, refreshes and queued writes for confirmed designs. */
class DesktopLiveValues {
 /** Wires the live values to the active panel adapter and runtime. */
 constructor(runtime,adapter){
  this.runtime=runtime;
  this.adapter=adapter;
  this.instances=new Map();
  this.values=new Map();
  this.valueWrites=new Map();
  this.initialRestores=new Map();
  this.trendValues=new Map();
  this.weatherUpdates=new Map();
  this.coalesced=0;
  this.displayValues=new LiveValueCache({
   load:()=>this.adapter.data.liveValueCache,
   save:value=>{this.adapter.data.liveValueCache=value;this.runtime.persist();},
   onError:error=>this.runtime.log(error.message),
  });
 }

 /** Releases a panel's current subscriptions and invalidates work started by its initial replay. */
 releaseBindings(id){
  const instances=this.instances.get(id);
  this.initialRestores.delete(id);
  this.instances.delete(id);
  for(const instance of instances||[])instance.destroy();
 }

 /** Drops staged writes and a pending weather refresh for a panel registration. */
 resetPendingValues(id){
  this.resetValueWrites(id);
  this.weatherUpdates.delete(id);
 }

 /** Removes persisted display values for a deleted panel registration. */
 removeCachedValues(id){this.displayValues.remove(id);}

 /** Writes cached display values before the transport is closed. */
 flushCache(){this.displayValues.flush();}

 /** Projects queue and refresh counters for the existing runtime diagnostics. */
 metrics(){
  return {
   renderQueueDepth:[...this.valueWrites.values()].reduce((sum,write)=>sum+1+Number(write.pending.size>0),0),
   renderUpdatesCoalesced:this.coalesced,
   panelWeatherReads:[...this.weatherUpdates.values()].reduce((sum,update)=>sum+update.weather.pending.size,0),
  };
 }

 /** Updates a panel sensor only when its decoded value changes. */
 receiveSensor(id,sensor,bytes){
  const value=SystemValues.readSensorPayload(String(bytes)),current=this.adapter.live.get(id);
  if(value!==undefined&&value!==current?.[sensor]){
   this.adapter.live.set(id,{...current,[sensor]:value});
   return this.refreshValues(id,sensor==='lux'?'panel_lux':'panel_temperature');
  }
 }

 /** Rebuilds subscriptions and replays values after confirming the active design. */
 async restoreBindings(id){
  if(this.runtime.firmware?.busy||this.runtime.usbBusy)return;
  await this.refreshStandbyClocks(id);
  this.releaseBindings(id);
  const applied=this.runtime.data.nativeApplied?.[id];if(!applied)return;
  const restore={changed:new Set()};
  this.initialRestores.set(id,restore);
  const current=()=>this.runtime.data.nativeApplied?.[id]===applied&&!this.adapter.stopped&&this.initialRestores.get(id)===restore;
  try {
   const status=await this.adapter.native.serial(id,()=>this.adapter.native.readDesign(id));
   if(!current())return;
   // Reuse the authenticated read for publication status, including a changed design.
   const designToken=status.subarray(0,4).toString('hex');
   this.adapter.live.set(id,{...this.adapter.live.get(id),designToken});
   if(designToken!==applied.token)return;
   await this.restoreInitialValues(id,applied,restore,current);
  } finally {
   if(this.initialRestores.get(id)===restore)this.initialRestores.delete(id);
  }
 }
 /** Subscribes to sources and sends visible initial values before the remaining values. */
 async restoreInitialValues(id,applied,restore,current){
  this.resetValueWrites(id);
  this.weatherUpdates.delete(id);
  const layout=applied.state?.panels?.find(panel=>panel.id===id);
  const enabled=layout?.pages?.filter(page=>page.enabled)||[];
  let pageNumber=1;
  if(enabled.length>1){
   const start=DevicePages.startPage(layout,applied.state);
   pageNumber=enabled.indexOf(start)+1;
   try {
    pageNumber=(await this.adapter.native.serial(id,()=>this.adapter.native.retryRequest(id,'core/page/get',Buffer.of(0),'core/page/state',bytes=>bytes.length===2)))[0];
   }catch(error){this.runtime.log(error.message);}
  }
  if(!current())return;
  const {page,kind,sources}=initialPage(applied.state,id,pageNumber);
  const priority=entry=>DevicePages.isOverviewStatusBinding(entry)?0:
   DevicePages.isEnergyValueFormat(entry.item?.valueFormat)?1:2;
  const localClock=this.panelClock(id,applied);
  const rows=applied.values.filter(entry=>!entry.mediaArt&&!entry.panelLocal&&!(localClock&&SystemValues.isPanelTimeSource(entry.source))).sort((a,b)=>priority(a)-priority(b));
  const groups=[[],[]];
  for(const entry of rows){
   const visible=!page||sources.has(entry.source)||sources.has(entry.valueMedia?.meter?.reference)||
    SystemValues.isClockSource(entry.source)||kind==='energy'&&DevicePages.isEnergyValueFormat(entry.item?.valueFormat)||
    kind==='weather'&&OpenMeteo.isSource(entry.source);
   groups[visible?0:1].push(entry);
  }
  let subscribing=true;
  const subscriptions=[];
  const readings=new Map();
  const lights=rows.filter(entry=>isHueSource(entry.source));
  let hueValues;
  if(lights.length){
   // A late Bridge response must never update a superseded design.
   const publish=values=>{
    if(this.instances.get(id)!==subscriptions||this.runtime.data.nativeApplied?.[id]!==applied||this.adapter.stopped)return;
    for(const entry of lights){
     const cap=values.get(entry.source);
     if(cap)this.sendValue(id,entry,cap.value,cap).catch(error=>this.runtime.log(error.message));
    }
   };
   const rooms=lights.some(entry=>isHueRoom(entry.source));
   subscriptions.push(this.runtime.hue.subscribe(publish,rooms));
   this.instances.set(id,subscriptions);
   try{hueValues=(await this.runtime.hue.lights(rooms)).values;}catch(error){this.runtime.log(error.message);}
   if(!current())return;
  }
  for(const entry of applied.values){
   if(entry.mediaArt)continue;
   const reference=entry.valueMedia?.meter?.reference;
   for(const source of new Set([entry.source,reference].filter(MqttModel.isMqtt))){
    subscriptions.push(this.runtime.mqtt.subscribeSource(source,result=>{
     if(this.adapter.stopped||this.runtime.data.nativeApplied?.[id]!==applied||
        (!subscribing&&this.instances.get(id)!==subscriptions)||
        result.value===null&&!entry.dynamic&&!reference&&!entry.lampColor&&!DevicePages.isEnergyValueFormat(entry.item?.valueFormat))return;
     readings.set(source,result.value);
     if(subscribing)return;
     const value=readings.get(entry.source),duration=reference?{value:readings.get(reference)}:undefined;
     this.sendValue(id,entry,value,undefined,duration).catch(error=>this.runtime.log(error.message));
    },{allowInactive:true}));
   }
  }
  // Resolve the installed version again after a firmware upgrade.
  const artworkSender=()=>require('../../../vendor/studio/lib/MediaArtwork').sender(()=>this.adapter.httpPanels,id,
   ()=>this.adapter.live?.get(id)?.firmware||this.adapter.data?.panels?.[id]?.firmware);
  if(applied.values.some(entry=>entry.mediaArt?.preference==='mqtt')){
   subscriptions.push(require('../../../vendor/studio/lib/MediaArtwork').observeImages(applied,this.runtime.mqtt,
    artworkSender()));
  }
  if(applied.values.some(entry=>entry.mediaArt&&entry.mediaArt.preference!=='mqtt')){
   const observer=require('../../../vendor/studio/lib/MediaArtwork').observe(applied,
    require('../../media-players.cjs').resolver(),artworkSender());
   if(observer)subscriptions.push(observer);
  }
  subscribing=false;
  this.instances.set(id,subscriptions);
  const queue=initialValuesFor(this);
  const write=async group=>{
   const capabilities=this.systemCapabilities(id,group);
   await Promise.all(group.map(entry=>{
    if(!current()||restore.changed.has(entry.id))return;
    if(isHueSource(entry.source)){
     const cap=hueValues?.get(entry.source);
     if(cap)return this.sendValue(id,entry,cap.value,cap,undefined,true);
     return;
    }
    if(capabilities.has(entry.source))
     return this.sendValue(id,entry,capabilities.get(entry.source).value,undefined,undefined,true);
    if(readings.has(entry.source)){
     const reference=entry.valueMedia?.meter?.reference;
     return this.sendValue(id,entry,readings.get(entry.source),undefined,reference?{value:readings.get(reference)}:undefined,true);
    }
    if(entry.source.startsWith(SystemValues.id+'|')||entry.trendChart||entry.valueMedia?.trend||entry.valueMedia?.meter?.reference)return;
    const text=DevicePages.isEnergyValueFormat(entry.item?.valueFormat)?'—':this.displayValues.get(id,applied.token,entry.id);
    if(text!==undefined)return this.queueValueWrite(id,entry.id,text,false);
   })).catch(error=>this.runtime.log(error.message));
  };
  const size=initialGroupSize(groups.map(group=>group.length));
  await queue.run(groups[0],write,{visible:true,current,size});
  if(current())this.refreshWeather(id);
  await queue.run(groups[1],write,{current,size});
 }
 /** Formats a live or initial value before queueing it for the panel. */
 async sendValue(id,entry,value,sourceCapability,referenceCapability,initial=false){
  if(this.adapter.stopped||this.runtime.firmware?.busy||this.runtime.usbBusy)return;
  const format=entry.item||entry.measurement||{};
  const config=MqttModel.decode(entry.source);
  let capability=sourceCapability||{value,type:config?.type||'text'};
  const isTrend=entry.trendChart||entry.valueMedia?.trend;
  if(isTrend){
   const applied=this.runtime.data.nativeApplied?.[id];
   let trends=this.trendValues.get(id);
   if(!trends||trends.applied!==applied){
    trends={applied,sources:new Map()};
    this.trendValues.set(id,trends);
   }
   capability=ValueLayouts.previous(capability,trends.sources.get(entry.source));
   trends.sources.set(entry.source,capability);
  }
  if(entry.dynamic?.selector||entry.dynamic?.remember)recentValues(this.runtime).remember(entry.source,value);
  let text;
  const mapped=entry.dynamic?dynamicValue(entry.dynamic,value):null;
  if(mapped!==null)text=mapped;
  else if(entry.lampColor)text=Faces.lampColor(capability.value);
  else if(entry.trendChart)text=ValueLayouts.trendSeries(capability);
  else if(entry.lampReading)text=DevicePages.lampReadingText(entry.lampReading,capability.value,entry.source);
  else if(entry.valueMedia)text=ValueLayouts.bindingValue(entry.valueMedia,capability,referenceCapability);
  else if(entry.weather)text=WeatherTemplates.condition(value);
  else if(entry.raw)text=Display.iconValueKey(value)||'—';
  else if(entry.measurement)text=Faces.measureValue(entry.measurement,capability,value,this.runtime.data.dateTime).text;
  else {
   text=Display.value({type:'value',rounding:format.rounding,valueFormat:format.valueFormat},capability,this.runtime.data.dateTime);
   const unit=format.hideUnit||capability.type==='text'||format.valueFormat==='grid-power'?'':Display.unit(format);
   text+=Display.unitSuffix(unit);
  }
  if(text===null||text===undefined)return;
  const blank=!entry.raw&&WasteTemplates.blankReading(entry.source,value);
  if(blank)text='\u00a0';
  else if(text!==' '||!entry.valueMedia)text=String(text).replace(/[\x00-\x1f\x7f]/g,' ').trim()||'—';
  while(Buffer.byteLength(text)>48)text=[...text].slice(0,-1).join('');
  const restore=this.initialRestores?.get(id);
  if(restore&&!initial){
   restore.changed.add(entry.id);
   this.adapter.native.valueQueue?.prioritize(id);
  }
  return this.queueValueWrite(id,entry.id,text,
   value!=null&&!isTrend&&!entry.valueMedia?.meter?.reference&&!entry.source.startsWith(SystemValues.id+'|'));
 }
 /** Coalesces pending writes for the same value field. */
 queueValueWrite(id,entryId,text,remember){
  const key=id+':'+entryId;
  let writes=this.valueWrites.get(id);
  if(!writes){
   if(this.values.get(key)===text)return;
   writes={pending:new Map(),revision:0};
   this.valueWrites.set(id,writes);
   writes.job=Promise.resolve().then(()=>this.flushValues(id,writes));
  }
  if(writes.pending.has(entryId))this.coalesced++;
  writes.pending.set(entryId,{text,remember,revision:writes.revision,applied:this.runtime.data.nativeApplied?.[id]});
  return writes.job;
 }
 /** Drops cached and pending values for the previous write generation. */
 resetValueWrites(id){
  this.trendValues?.delete(id);
  for(const key of this.values.keys())if(key.startsWith(id+':'))this.values.delete(key);
  const writes=this.valueWrites.get(id);
  if(writes){writes.revision++;writes.pending.clear();}
 }
 /** Transfers the pending writes while their applied design is still current. */
 async flushValues(id,writes){
  let failure;
  const firmware=this.adapter.data?.panels?.[id]?.firmware;
  const batch=supportsValueBatches(firmware);
  try{
   while(writes.pending.size){
    const jobs=[];
    for(const [entryId,update]of writes.pending){
     writes.pending.delete(entryId);
     const current=()=>!this.adapter.stopped&&!this.runtime.firmware?.busy&&!this.runtime.usbBusy&&
      update.applied===this.runtime.data.nativeApplied?.[id]&&update.revision===writes.revision;
     const key=id+':'+entryId;
     if(!current()||this.values.get(key)===update.text)continue;
     jobs.push((async()=>{
      try{
       const sent=await (batch?this.adapter.native.value(id,entryId,update.text,48,{firmware,token:update.applied?.token},false):
        this.adapter.native.value(id,entryId,update.text));
       if(sent!==false&&current()){
        this.values.set(key,update.text);
        if(update.remember)this.displayValues?.remember(id,update.applied?.token,entryId,update.text);
       }
      }catch(error){failure??=error;}
     })());
     if(!batch||jobs.length===100)break;
    }
    await Promise.all(jobs);
   }
  }finally{this.valueWrites.delete(id);}
  if(failure)throw failure;
 }
 /** Refreshes the weather bindings for the active panel design. */
 refreshWeather(id){
  const applied=this.runtime.data.nativeApplied?.[id];
  if(!applied||this.adapter.stopped||this.runtime.firmware?.busy||this.runtime.usbBusy)return;
  const bindings=applied.values.filter(entry=>!entry.panelLocal&&OpenMeteo.isSource(entry.source));
  if(!bindings.length){
   this.weatherUpdates.delete(id);
   return;
  }
  let update=this.weatherUpdates.get(id);
  if(update?.applied!==applied){
   update={applied,weather:new PanelWeather()};
   this.weatherUpdates.set(id,update);
  }
  update.weather.refresh(bindings.map(entry=>entry.source),group=>this.runtime.weather.readSources(group),values=>{
   if(this.adapter.stopped||this.weatherUpdates.get(id)!==update||this.runtime.data.nativeApplied?.[id]!==applied||
     this.runtime.firmware?.busy||this.runtime.usbBusy)return;
   Promise.all(bindings.filter(entry=>values.has(entry.source)).map(entry=>{
    const capability=values.get(entry.source);
    return this.sendValue(id,entry,capability.value,capability);
   })).catch(error=>this.runtime.log(error.message));
  },(kind,elapsedMs)=>this.runtime.diagnostics?.limited('panel-weather-read',kind,{elapsedMs}),
  error=>this.runtime.diagnostics?.error('panel-weather-read',error));
 }
 /** Checks whether the panel renders its clock locally. */
 panelClock(id,applied=this.runtime.data.nativeApplied?.[id]){
  const firmware=this.adapter.live.get(id)?.firmware||this.adapter.data.panels[id]?.firmware;
  if(hasPanelClock(applied,firmware))return true;
  if(applied?.ntpClock===false)return false;
  const panel=applied?.state?.panels?.find(panel=>panel.id===id);
  const build=Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1]);
  return build>=MIN_NTP_BUILD&&!!panel?.ntpServer;
 }
 /** Uses the Hue clock only for the confirmed design on this panel. */
 #clockSettings(id){
  const panel=this.runtime.data.nativeApplied?.[id]?.state?.panels.find(panel=>panel.id===id);
  return hueClock(this.runtime.data,panel);
 }
 /** Sends the clock to panels that need controller time. */
 async refreshStandbyClocks(only) {
  if(this.runtime.firmware?.busy||this.runtime.usbBusy)return;
  const date=new Date();
  await Promise.all(Object.entries(this.adapter.data.panels).filter(([id,record])=>record.kind==='studio'&&!this.panelClock(id)&&
   (only ? id===only : this.adapter.live.get(id)?.available===true)).map(([id,record])=>
   this.adapter.native.syncStandbyClock(id,this.adapter.live.get(id)?.firmware||record.firmware,date,this.#clockSettings(id).timeZone)
    .catch(error=>this.runtime.log(error.message))));
 }
 /** Projects the system values requested by the current bindings. */
 systemCapabilities(id,values,sources){
  const record=this.adapter.data.panels[id];
  const ids=SystemValues.selectedIds(values,sources);
  if(!record||!ids.size)return new Map();
  const capabilities=SystemValues.capabilities(this.#clockSettings(id),record.address,new Date(),
   {...this.adapter.live.get(id),temperatureOffset:record.temperatureOffset},ids);
  return new Map(capabilities.map(capability=>[SystemValues.id+'|'+capability.id,capability]));
 }
 /** Updates system bindings for the selected panel or capability. */
 async refreshValues(only,onlyCapability){
  if(this.runtime.firmware?.busy||this.runtime.usbBusy)return;
  for(const [id,applied]of Object.entries(this.runtime.data.nativeApplied||{})){
   if(only&&id!==only)continue;
   const sources=onlyCapability?new Set([SystemValues.id+'|'+onlyCapability]):undefined;
   const localClock=this.panelClock(id,applied);
   const values=applied.values.filter(entry=>!entry.mediaArt&&!entry.panelLocal&&!(localClock&&SystemValues.isPanelTimeSource(entry.source)));
   const bySource=this.systemCapabilities(id,values,sources);
   const sends=[];
   for(const entry of values){
    const capability=bySource.get(entry.source);
    if(capability && (!onlyCapability || capability.id===onlyCapability)) sends.push(this.sendValue(id,entry,capability.value));
   }
   await Promise.all(sends);
  }
 }
 /** Releases all live subscriptions when Desktop closes. */
 close(){
  for(const id of this.instances.keys())this.releaseBindings(id);
  this.initialRestores.clear();
 }
}

module.exports=DesktopLiveValues;
