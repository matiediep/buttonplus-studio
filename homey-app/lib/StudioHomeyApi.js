'use strict';

const {randomUUID}=require('node:crypto');
const fetch=require('./StudioFetch');
const segment=encodeURIComponent;
const deviceUri='homey:device:';

/** Keep the SDK socket and reconnect logic without constructing unused REST managers. */
async function createDeviceEvents(homey) {
  if(homey.platform!=='local'||homey.platformVersion!==2)
    return require('homey-api/lib/HomeyAPI/HomeyAPI').createAppAPI({homey});

  // Match createAppAPI in the pinned homey-api. Only subscribe and destroy are used here.
  const HomeyAPIV3=require('homey-api/lib/HomeyAPI/HomeyAPIV3');
  /** Local v3 device events without the developer upload client. */
  class LocalEvents extends HomeyAPIV3 {
    /** Preserve the platform identity of HomeyAPIV3Local. */
    get platform(){return 'local';}
    /** Report the local v3 platform generation. */
    get platformVersion(){return 2;}
    /** Studio uses the Homey SDK for all manager requests. */
    getSpecification(){return {managers:{}};}
  }
  return new LocalEvents({
    token:await homey.api.getOwnerApiToken(),
    baseUrl:await homey.api.getLocalUrl(),
    strategy:[],
    properties:{id:await homey.cloud.getHomeyId(),softwareVersion:homey.version},
  });
}

function updateMetadata(feed,reading,replace=false) {
  const changes=Object.entries(reading).filter(([key,value])=>key!=='value'&&
    (replace?!Object.is(feed.reading[key],value):!Object.hasOwn(feed.reading,key)));
  if(changes.length)feed.reading={...feed.reading,...Object.fromEntries(changes)};
  return changes.length>0;
}

function publishReading(feed,value,repeat=false,skip,metadataChanged=false) {
  const valueChanged=!Object.is(feed.reading.value,value);
  if(valueChanged)feed.reading={...feed.reading,value};
  const changed=valueChanged||metadataChanged;
  if(!changed&&!repeat)return;
  for(const subscriber of feed.listeners)
    if(subscriber!==skip&&(changed||!subscriber.distinct))subscriber.listener(value,feed.reading);
}


class StudioHomeyApi {
  constructor(homey,onError,openDeviceEvents=createDeviceEvents) {
    this.sdk=homey.api;
    this.onError=onError;
    let session;
    this.watches=new Map();
    this.capabilityFeeds=new Map();
    this.deviceInventoryReads=0;
    this.openDeviceEvents=()=>openDeviceEvents(homey);
    const call=async(method,path,body)=>{
      try {
        return body===undefined ? await this.sdk[method](path) : await this.sdk[method](path,body);
      } catch(error) {
        if(!/^missing session$/i.test(error.message)) {
          if(!error.statusCode && typeof error.status==='number')error.statusCode=error.status;
          throw error;
        }
        // Manager endpoints can require an authenticated local session even from the SDK.
        session??=Promise.all([this.sdk.getLocalUrl(),this.sdk.getOwnerApiToken()])
          .catch(failure=>{session=null;throw failure;});
        const pending=session;
        const [url,token]=await pending;
        const response=await fetch(new URL('/api'+path,url),{
          method:method.toUpperCase(),signal:AbortSignal.timeout(10000),redirect:'error',
          headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
          ...(body===undefined?{}:{body:JSON.stringify(body)}),
        });
        if(response.status===204)return;
        const result=await response.json();
        if(!response.ok){
          if(response.status===401&&session===pending)session=null;
          throw Object.assign(new Error(result?.message||result?.error||response.statusText),{statusCode:response.status});
        }
        return result;
      }
    };
    const get=path=>call('get',path);
    const transform=(items,convert)=>Object.fromEntries(Object.entries(items).map(([id,item])=>[id,convert(item,id)]));
    const deviceShape=(device,id)=>({...device,id:device.id||id,
      driverId:homey.platformVersion===1&&device.driverUri?`${device.driverUri}:${device.driverId}`:device.driverId});
    const cardShape=(action,id)=>({...action,id:homey.platformVersion===1&&action.uri?`${action.uri}:${action.id}`:action.id||id});
    const post=(path,body)=>call('post',path,body);
    const devices='/manager/devices/device';
    const logic='/manager/logic/variable';
    const flow='/manager/flow';
    const identify=(item,id)=>({...item,id:item.id||id});
    const card=(id,type='flowcardaction')=>{
      const uri=id.split(':',3).join(':');
      const action=homey.platformVersion===1?id.slice(uri.length+1):id;
      return flow+'/'+type+'/'+segment(uri)+'/'+segment(action);
    };
    const readDevice=id=>get(devices+'/'+segment(id));
    const deviceReads=new Map();
    const deviceRequest=id=>{
      if(!deviceReads.has(id)){
        const watch=this.watches.get(deviceUri+id);
        const result=readDevice(id).finally(()=>deviceReads.delete(id));
        deviceReads.set(id,{watch,revision:watch?.revision,result});
      }
      return deviceReads.get(id);
    };
    const readDevices=()=>{
      this.deviceInventoryReads++;
      return get(homey.platformVersion===1?devices+'/':devices);
    };
    let inventoryRead;
    // Share only the pending SDK read. Release it before processing or retrying.
    const inventory=async()=>{
      inventoryRead??=readDevices().finally(()=>{inventoryRead=null;});
      const raw=await inventoryRead;
      if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Homey-apparaatlijst ontbreekt.');
      return raw;
    };
    const projectDevices=async project=>{
      const raw=await inventory();
      const selected=[];
      for(const id of Object.keys(raw)){
        const device=raw[id];
        const item=project(device,device.id||id);
        if(item)selected.push([item.id,item]);
      }
      return Object.fromEntries(selected);
    };
    const observeCapability=(id,capabilityId,initial,listener,options)=>
      this.observeCapability(id,capabilityId,initial,listener,()=>readDevice(id),options);
    const observeValue=(id,capabilityId,initial,listener,options)=>{
      const {value,destroy}=observeCapability(id,capabilityId,initial,value=>listener(value),options);
      return {value,destroy};
    };
    this.devices={
      deleteDevice:({id})=>call('delete',devices+'/'+segment(id)),
      getDevices:async()=>transform(await inventory(),deviceShape),
      projectDevices,
      observeRoomCapability:(id,capabilityId,value,listener)=>observeValue(id,capabilityId,{value},listener,{reconcile:false,room:true}),
      observeLiveCapability:(id,capabilityId,value,listener)=>observeValue(id,capabilityId,{value},listener,{reconcile:false}),
      observeDeviceCapability:observeCapability,
      getObservedCapability:(id,capabilityId)=>this.capabilityFeeds.get(deviceUri+id)?.values.get(capabilityId)?.reading,
      getDevice:async({id,refreshObserved=false})=>{
        const {watch,revision,result}=deviceRequest(id);
        const device=deviceShape(await result,id);
        if(refreshObserved&&watch&&this.watches.get(deviceUri+id)===watch)
          for(const callback of watch.listeners)callback('snapshot',device,revision);
        return {...device,
          setCapabilityValue:({capabilityId,value})=>call('put',devices+'/'+segment(id)+'/capability/'+segment(capabilityId),
            {value,transactionId:'studio-'+randomUUID()}),
          makeCapabilityInstance:(capabilityId,listener)=>
            observeValue(id,capabilityId,device.capabilitiesObj?.[capabilityId],listener),
        };
      },
    };
    this.logic={
      getVariables:async()=>transform(await get(logic),identify),
      getVariable:async({id})=>{
        const read=()=>get(logic+'/'+segment(id));
        const variable=await read(), listeners=new Map();
        let stop,lastEvent=0;
        return {
          ...variable,
          on(event,listener){listeners.set(event,listener);},
          removeListener(event,listener){if(listeners.get(event)===listener)listeners.delete(event);},
          connect:async()=>{
            stop??=this.watch('homey:variable:'+id,read,(event,data,revision)=>{
              if(event==='delete') {
                lastEvent=revision;
                if(variable.value===undefined)return;
                variable.value=undefined;
                listeners.get('delete')?.();
              } else if((event==='update'||event==='snapshot') && data && Object.hasOwn(data,'value')) {
                if(event==='update')lastEvent=revision;
                if(lastEvent>revision||event==='snapshot'&&Object.is(variable.value,data.value))return;
                variable.value=data.value;
                listeners.get('update')?.();
              }
            });
          },
          async disconnect(){stop?.();stop=null;},
          get value(){return variable.value;},
        };
      },
    };
    this.moods={
      getMoods:async()=>transform(await get('/manager/moods/mood'),identify),
      setMood:({id})=>post('/manager/moods/mood/'+segment(id)+'/set',{}),
    };
    this.flow={
      getFlow:async({id})=>identify(await get(flow+'/flow/'+segment(id)),id),
      getAdvancedFlow:async({id})=>identify(await get(flow+'/advancedflow/'+segment(id)),id),
      getFlows:async()=>transform(await get(flow+'/flow'),identify),
      getAdvancedFlows:async()=>transform(await get(flow+'/advancedflow'),identify),
      getFlowCardActions:async()=>transform(await get(flow+'/flowcardaction'),cardShape),
      getFlowCardAction:async({id})=>cardShape(await get(card(id)),id),
      getFlowCardAutocomplete:({id,name,query=''})=>
        get(card(id,'action')+'/autocomplete?'+new URLSearchParams({name,query}).toString()),
      runFlowCardAction:({id,args})=>post(card(id)+'/run',{args}),
      triggerFlow:({id})=>post(flow+'/flow/'+segment(id)+'/trigger',{}),
      triggerAdvancedFlow:({id})=>post(flow+'/advancedflow/'+segment(id)+'/trigger',{}),
    };
    this.insights={getDeviceHistory:(device,capability)=>{
      const id=`homey:device:${device}:${capability}`;
      return get(`/manager/insights/log/${segment('homey:log:'+id)}/${segment(id)}/entry?resolution=last24Hours`);
    }};
    this.weather={getWeather:()=>get('/manager/weather/weather')};
    this.energy={getLiveReport:()=>get('/manager/energy/live'),
      fetchDynamicElectricityPrices:({date})=>get('/manager/energy/price/electricity/dynamic?date='+encodeURIComponent(date))};
    this.zones={
      getZones:async()=>transform(await get('/manager/zones/zone'),identify),
      getZone:async({id})=>identify(await get('/manager/zones/zone/'+segment(id)),id),
    };
    const appSettings=id=>'/manager/apps/app/'+segment(id)+'/setting';
    this.apps={
      getAppSettings:({id})=>get(appSettings(id)),
      getAppSetting:({id,name})=>get(appSettings(id)+'/'+segment(name)),
      setAppSetting:({id,name,value})=>call('put',appSettings(id)+'/'+segment(name),{value}),
    };
  }

  observeCapability(id,capabilityId,initial,listener,read,{reconcile=true,room=false,distinct=false}={}) {
    const uri=deviceUri+id;
    let device=this.capabilityFeeds.get(uri);
    if(!device){
      const values=new Map();
      const receive=(event,data,revision)=>{
        if(event==='capability'){
          const feed=values.get(data?.capabilityId);
          if(!feed)return;
          if(!Object.hasOwn(data,'value')){
            void this.reconcileWatch(uri,this.watches.get(uri));
            return;
          }
          feed.lastEvent=revision;
          publishReading(feed,data.value,true);
        }else if(event==='delete'||event==='snapshot'){
          for(const [key,feed] of values){
            if(event==='delete')feed.lastEvent=revision;
            if(feed.lastEvent>revision)continue;
            const current=data?.capabilitiesObj?.[key];
            const metadataChanged=event==='snapshot'&&current?updateMetadata(feed,current,true):false;
            publishReading(feed,event==='delete'?null:current?.value??null,false,undefined,metadataChanged);
          }
        }
      };
      device={values,stop:this.watch(uri,read,receive,{reconcile:false})};
      this.capabilityFeeds.set(uri,device);
    }
    let feed=device.values.get(capabilityId);
    if(!feed){
      feed={reading:{...initial,id:capabilityId},lastEvent:0,listeners:new Set()};
      device.values.set(capabilityId,feed);
    }else if(initial)updateMetadata(feed,initial);
    const deviceWatch=this.watches.get(uri);
    if(reconcile)deviceWatch.reconciliations++;
    if(room)deviceWatch.roomListeners++;
    const notify={listener,distinct};
    feed.listeners.add(notify);
    return {
      get value(){return feed.reading.value;},
      get reading(){return feed.reading;},
      get revision(){return feed.lastEvent;},
      accept:reading=>{
        if(!feed.listeners.has(notify))return;
        const metadataChanged=updateMetadata(feed,reading,true);
        if(Object.hasOwn(reading,'value')){
          feed.lastEvent=++deviceWatch.revision;
          publishReading(feed,reading.value,false,notify,metadataChanged);
        }
      },
      destroy:()=>{
        if(!feed.listeners.delete(notify))return;
        if(reconcile)deviceWatch.reconciliations--;
        if(room)deviceWatch.roomListeners--;
        if(feed.listeners.size)return;
        device.values.delete(capabilityId);
        if(device.values.size)return;
        device.stop();
        this.capabilityFeeds.delete(uri);
      },
    };
  }

  watch(uri,read,listener,{reconcile=true,room=false}={}) {
    let watch=this.watches.get(uri);
    if(!watch) {
      watch={read,listeners:new Set(),revision:0,reconciliations:0,roomListeners:0};
      watch.receive=(event,data)=>{
        watch.revision++;
        for(const callback of watch.listeners)callback(event,data,watch.revision);
      };
      this.watches.set(uri,watch);
    }
    this.connectDeviceWatch(uri,watch);
    watch.listeners.add(listener);
    if(reconcile)watch.reconciliations++;
    if(room)watch.roomListeners++;
    return ()=>{
      if(!watch.listeners.delete(listener))return;
      if(reconcile)watch.reconciliations--;
      if(room)watch.roomListeners--;
      if(!watch.listeners.size && this.watches.get(uri)===watch)this.unwatch(uri,watch);
    };
  }

  subscribeDeviceEvents(uri,handlers) {
    this.deviceEvents??=Promise.resolve().then(this.openDeviceEvents).catch(error=>{
      this.deviceEvents=null;
      throw error;
    });
    return this.deviceEvents.then(api=>api.subscribe(uri,handlers));
  }

  connectDeviceWatch(uri,watch) {
    if(watch.opening||watch.subscription)return;
    const current=()=>this.watches.get(uri)===watch;
    watch.opening=this.subscribeDeviceEvents(uri,{
      onEvent:(event,data)=>{if(current())watch.receive(event,data);},
      onReconnect:()=>current()?this.reconcileWatch(uri,watch):undefined,
      onReconnectError:error=>{
        if(!current())return;
        watch.subscription?.unsubscribe();
        watch.subscription=null;
        watch.needsSnapshot=true;
        this.retryWatch(uri,watch,error);
      },
    }).then(subscription=>{
      if(!current()){subscription.unsubscribe();return;}
      watch.subscription=subscription;
      if(watch.needsSnapshot)return this.reconcileWatch(uri,watch);
    }).catch(error=>{
      if(!current())return;
      watch.needsSnapshot=true;
      this.retryWatch(uri,watch,error);
    }).finally(()=>{watch.opening=null;});
  }

  retryWatch(uri,watch,error) {
    this.onError(error);
    if(watch.retry)return;
    watch.retry=setTimeout(()=>{
      watch.retry=null;
      if(this.watches.get(uri)!==watch)return;
      if(!watch.subscription)this.connectDeviceWatch(uri,watch);
      else if(watch.needsSnapshot)void this.reconcileWatch(uri,watch);
    },30000);
    watch.retry.unref();
  }

  unwatch(uri,watch) {
    this.watches.delete(uri);
    clearTimeout(watch.retry);
    watch.subscription?.unsubscribe();
  }

  async reconcileWatch(uri,watch) {
    if(this.watches.get(uri)!==watch)return;
    if(watch.pending){watch.needsSnapshot=true;return;}
    watch.needsSnapshot=false;
    if(!watch.reconciliations)return;
    watch.pending=true;
    const revision=watch.revision;
    try {
      const item=await watch.read();
      if(this.watches.get(uri)!==watch)return;
      for(const callback of watch.listeners)callback('snapshot',item,revision);
    } catch(error) {
      if(this.watches.get(uri)!==watch||watch.revision!==revision)return;
      if(error.statusCode===404)watch.receive('delete');
      else{
        watch.needsSnapshot=true;
        this.retryWatch(uri,watch,error);
      }
    } finally {
      watch.pending=false;
      if(watch.needsSnapshot&&watch.subscription&&!watch.retry)
        queueMicrotask(()=>void this.reconcileWatch(uri,watch));
    }
  }

  refresh() {
    // Recover failed subscriptions or recovery reads. Healthy watches are event-driven.
    const recoveries=[];
    for(const [uri,watch] of this.watches){
      this.connectDeviceWatch(uri,watch);
      if(watch.needsSnapshot&&watch.subscription&&!watch.opening)
        recoveries.push(this.reconcileWatch(uri,watch));
    }
    return Promise.all(recoveries);
  }

  async destroy() {
    for(const [uri,watch] of this.watches)this.unwatch(uri,watch);
    this.capabilityFeeds.clear();
    const api=await this.deviceEvents?.catch(()=>null);
    api?.destroy();
  }
}
module.exports=StudioHomeyApi;
