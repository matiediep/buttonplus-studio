'use strict';

const {isDeepStrictEqual}=require('node:util');
const MqttModel=require('../settings/mqtt-model');

/** Lists subscriptions with separate topic identities inside each selectable category. */
function sourceTopics(groups) {
  return groups.flatMap(group=>(group.topics||[{id:'legacy',broker:group.broker,topic:group.topic,
    allowUrgent:group.allowUrgent}]).map(topic=>({
    ...topic,id:topic.id==='legacy'?group.id:group.id+'/'+topic.id,category:'mqtt:'+group.id,
  })));
}

/** Parses the existing timestamped JSON list contract. */
function snapshot(entry, payload, now) {
  if(typeof payload!=='string'||Buffer.byteLength(payload)>32768)return null;
  let input;
  try { input=JSON.parse(payload); } catch { return null; }
  const timestamp=typeof input?.timestamp==='string'?Date.parse(input.timestamp):NaN;
  const validUntil=typeof input?.validUntil==='string'?Date.parse(input.validUntil):NaN;
  if(!Number.isFinite(timestamp)||timestamp>now||!Number.isFinite(validUntil)||validUntil<=now||
      validUntil<=timestamp||!Array.isArray(input.incidents)||input.incidents.length>100)return null;
  const subjects=new Set();
  const observations=[];
  const source='mqtt:'+entry.id,category=entry.category||source;
  for(const item of input.incidents){
    if(!item||typeof item.id!=='string'||!item.id.trim()||item.id.length>120||subjects.has(item.id)||
        typeof item.name!=='string'||!item.name.trim()||item.name.length>120||
        item.detail!==undefined&&(typeof item.detail!=='string'||item.detail.length>250))return null;
    subjects.add(item.id);
    observations.push({source,category,subject:item.id,status:'active',name:item.name,detail:item.detail,
      startedAt:typeof item.startedAt==='string'?Date.parse(item.startedAt):undefined,
      urgent:entry.allowUrgent===true&&item.severity==='urgent'});
  }
  return {timestamp,validUntil,source,observations,subjects:[...subjects],complete:true};
}

/** Treats one configured value as an open incident and the recovery value as an empty list. */
function valueSnapshot(entry,payload,now) {
  if(typeof payload!=='string'||Buffer.byteLength(payload)>32768)return null;
  const {value}=MqttModel.extract({type:'text',path:entry.path},payload);
  if(value!==entry.activeValue&&value!==entry.healthyValue)return null;
  const source='mqtt:'+entry.id,subject='status';
  const date=entry.startedAtPath?Date.parse(MqttModel.extract({type:'text',path:entry.startedAtPath},payload).value):NaN;
  const active=value===entry.activeValue;
  return {source,subjects:active?[subject]:[],complete:true,
    validUntil:entry.expireSeconds?now+entry.expireSeconds*1000:null,
    observations:active?[{source,category:entry.category,subject,status:'active',name:entry.name,detail:entry.detail,
      icon:entry.icon,urgent:entry.allowUrgent===true,startedAt:Number.isFinite(date)?date:undefined}]:[]};
}

/** Owns reading, freshness and reconciliation for MQTT incident groups. */
class StudioIncidentMqtt {
  constructor({store,deliver,getState,readTimes,writeTimes,clock=Date.now,mqtt,onError=()=>{}}) {
    Object.assign(this,{store,deliver,getState,readTimes,writeTimes,clock,mqtt,onError});
    this.subscriptions=new Map();
    this.latest=new Map();
    this.groups=[];
  }
  /** Updates only subscriptions whose exact topic or interpretation changed. */
  sync(){
    this.groups=this.getState()?.incidentSources||[];
    const wanted=new Map(sourceTopics(this.groups).map(entry=>[entry.id,entry]));
    const changed=new Set();
    const times={...this.readTimes()};
    let timesChanged=false;
    for(const [id,current] of this.subscriptions){
      const entry=wanted.get(id);
      if(isDeepStrictEqual(current.entry,entry))continue;
      current.connection.destroy();
      this.subscriptions.delete(id);
      this.latest.delete(id);
      if(!entry||!isDeepStrictEqual(
        [current.entry.broker,current.entry.topic,current.entry.mode,current.entry.path,current.entry.activeValue,current.entry.healthyValue],
        [entry.broker,entry.topic,entry.mode,entry.path,entry.activeValue,entry.healthyValue])){
        this.store?.collect({source:'mqtt:'+id,observations:[],subjects:[],complete:true},this.getState());
        if(Object.hasOwn(times,id)){delete times[id];timesChanged=true;}
      }
      changed.add(current.entry.category);
    }
    for(const id of Object.keys(times)){
      if(wanted.has(id))continue;
      delete times[id];
      timesChanged=true;
      this.store?.collect({source:'mqtt:'+id,observations:[],subjects:[],complete:true},this.getState());
    }
    if(timesChanged)this.writeTimes(times);
    for(const entry of wanted.values()){
      if(this.subscriptions.has(entry.id))continue;
      const subscription={entry,connection:null};
      this.subscriptions.set(entry.id,subscription);
      subscription.connection=this.mqtt.subscribePayload(entry,payload=>{
        if(this.subscriptions.get(entry.id)===subscription)this.receive(entry,payload);
      });
    }
    for(const category of changed)this.deliverGroup(category);
    this.scheduleExpiry();
  }
  /** Reconciles only a valid reading. An unrecognized value has unknown status. */
  receive(entry,payload){
    const value=entry.mode==='value'?valueSnapshot(entry,payload,this.clock()):snapshot(entry,payload,this.clock());
    const previous=this.latest.get(entry.id);
    const category=entry.category||'mqtt:'+entry.id;
    if(!value){
      if((payload===undefined||entry.mode==='value')&&this.latest.delete(entry.id))this.deliverGroup(category);
      this.scheduleExpiry();
      return;
    }
    const last=this.readTimes()?.[entry.id]?.timestamp;
    if(value.timestamp!==undefined&&last!==undefined&&(last>value.timestamp||last===value.timestamp&&previous))return;
    const changed=!previous||!isDeepStrictEqual(previous.observations,value.observations);
    if(value.timestamp!==undefined&&last!==value.timestamp)
      this.writeTimes({...this.readTimes(),[entry.id]:{timestamp:value.timestamp,validUntil:value.validUntil}});
    if(changed)this.store?.collect(value,this.getState());
    this.latest.set(entry.id,{...value,category});
    if(changed)this.deliverGroup(category);
    this.scheduleExpiry();
  }
  /** Replaces one group on the relay using the latest valid records of its individual topics. */
  deliverGroup(category){
    if(!this.deliver)return;
    const readings=[...this.latest.values()].filter(item=>item.category===category);
    const ids=new Set(readings.map(item=>item.source));
    const rows=this.store?.forPage({incidentCategories:[category]})||readings.flatMap(item=>item.observations);
    const observations=rows.filter(row=>ids.has(row.source)).map(row=>({...row,status:'active',
      subject:row.source===category?row.subject:JSON.stringify([row.source,row.subject])}));
    void this.deliver({observations,replaces:[category]}).catch(this.onError);
  }
  /** Arms one timer for the next topic expiry, independent of the number of subject rows. */
  scheduleExpiry(){
    clearTimeout(this.expiry);
    const next=Math.min(...[...this.latest.values()].map(({validUntil})=>validUntil??Infinity));
    if(!Number.isFinite(next))return;
    this.expiry=setTimeout(()=>this.expire(),Math.min(2147483647,Math.max(1,next-this.clock())));
    this.expiry.unref();
  }
  /** Expires topics independently so healthy siblings stay available. */
  expire(){
    const affected=new Set();
    const now=this.clock();
    for(const [id,value] of this.latest){
      if(value.validUntil===null||value.validUntil>now)continue;
      this.latest.delete(id);
      affected.add(value.category);
    }
    for(const category of affected)this.deliverGroup(category);
    this.scheduleExpiry();
  }
  /** Replays live categories for a panel baseline without losing received start times. */
  reload(){
    for(const group of this.catalogue())this.deliverGroup(group.id);
  }
  /** Returns a compact health projection without the raw MQTT message. */
  catalogue(){
    const byCategory=new Map(this.groups.map(group=>['mqtt:'+group.id,{id:'mqtt:'+group.id,name:group.name,topics:[]}]));
    for(const {entry} of this.subscriptions.values()){
      byCategory.get(entry.category)?.topics.push({id:entry.id,stale:!this.latest.has(entry.id)});
    }
    return [...byCategory.values()].map(group=>({...group,stale:group.topics.every(topic=>topic.stale)}));
  }
  /** Detaches topic listeners and stops the expiry timer. */
  close(){
    clearTimeout(this.expiry);
    for(const {connection} of this.subscriptions.values())connection.destroy();
    this.subscriptions.clear();
    this.latest.clear();
    this.groups=[];
  }
}

module.exports={StudioIncidentMqtt,snapshot};
