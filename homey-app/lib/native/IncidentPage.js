'use strict';

const Pages=require('../../settings/device-pages');
const {text:translate}=require('../../settings/studio-language');
const Incidents=require('../StudioIncidents');
const {iconCode}=require('./encode-views');
const {createHash,randomBytes}=require('node:crypto');
const MIN_BUILD=263;
const RECENT_MIN_BUILD=289;
const RECENT_LABELS=128;
const STARTED_AT=2;
const PERMANENT_DISMISS_BUILD=299;
const STABLE_KEY_SIZE=16;
const STABLE_KEY=4;
const FRAME_ROUTE='core/incidents/set';
const DISMISS_ROUTE='core/incidents/dismiss';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Encodes the incident layout and its display windows for the target firmware.
function design(panel,template,state,pages,page,firmwareBuild,wireIcon) {
  const supportsAll=firmwareBuild>=Pages.INCIDENT_BANNER_BUILD;
  if(panel.incidentBannerMode==='all'&&!supportsAll)throw new Error(Pages.incidentBannerFirmwareError);
  const muted=panel.incidentBannerMode==='none';
  if(muted&&!(firmwareBuild>=require('../../settings/design-support').features.incidentBannerOff.firmware))
    throw new Error('Voor het uitschakelen van de storingsbalk is paneelfirmware 0.3.387 of nieuwer nodig.');
  const bannerFlag=muted?0x20:supportsAll&&panel.incidentBannerMode!=='urgent'?0x80:0;
  const {recent,banner}=Pages.incidentDisplayHours(page);
  const timed=firmwareBuild>=Pages.INCIDENT_HOURS_BUILD;
  if(!timed&&(recent!==Pages.incidentDefaultRecentHours||banner!==null))
    throw new Error(Pages.incidentHoursFirmwareError);
  const keys=Pages.layout(panel);
  const look=Pages.templateStyle(template,state);
  const color=value=>Buffer.from(value.slice(1),'hex');
  const customColors=firmwareBuild>=264;
  const roles=Pages.incidentIconFields;
  const overrides=roles.some(({key})=>template.appearance?.[key]);
  if(overrides&&!(firmwareBuild>=373))throw new Error('Aangepaste storingsiconen vereisen paneelfirmware 0.3.373 of nieuwer.');
  const bytes=Buffer.alloc(overrides?44+roles.length:timed?44:customColors?40:31);
  const version=overrides?4:timed?3:customColors?2:1;
  const labelTop=page.buttonLabelPosition==='top';
  if(labelTop&&!(firmwareBuild>=372))throw Error('Deze labelpositie vereist paneelfirmware 0.3.372 of nieuwer.');
  bytes.set([version|bannerFlag|(labelTop?0x40:0),keys.back,keys.next,pages[0]===page?0:1,keys.select.length,...keys.select]);
  const colors=[look.background,look.card,look.text,look.buttonText,look.banner,look.buttonBackground];
  if(customColors)colors.push(look.back,look.on,look.off);
  for(const [index,value] of colors.entries())color(value).copy(bytes,13+3*index);
  if(timed){
    bytes.writeUInt16LE(recent,40);
    bytes.writeUInt16LE(banner??0,42);
  }
  if(overrides)for(const [index,{key}] of roles.entries()){
    const id=template.appearance[key];
    const code=id?iconCode(wireIcon?wireIcon(id):id):255;
    if(code<0||id&&code>=255)throw new Error('Controleer de kleuren en iconen van het paginasjabloon.');
    bytes[44+index]=code;
  }
  return bytes;
}

// Encodes a bounded UTF-8 field, marking a shortened device name in the existing format.
function field(value,max,markTruncation=false) {
  // eslint-disable-next-line no-control-regex -- The panel expects printable characters in display text.
  const text=Buffer.from(String(value??'').replace(/[\x00-\x1f\x7f]/g,' '));
  if(text.length<=max)return Buffer.concat([Buffer.of(text.length),text]);
  const suffix=markTruncation?Buffer.from('…'):Buffer.alloc(0);
  let end=max-suffix.length;
  while(end>0&&(text[end]&0xc0)===0x80)end--;
  return Buffer.concat([Buffer.of(end+suffix.length),text.subarray(0,end),suffix]);
}

// Gives the same source identity to different occurrences, independent of display text.
function stableSourceKey(category,subject) {
  return createHash('sha256').update(JSON.stringify([category,subject])).digest().subarray(0,STABLE_KEY_SIZE);
}

// Distinguishes two topics reporting the same subject in a shared MQTT group.
function stableSnapshotSubject(row) {
  return row.source?.startsWith('mqtt:')&&row.source!==row.category
    ?JSON.stringify([row.source,row.subject]):row.subject;
}

// Encodes one bounded snapshot, including the optional Recent metadata.
function snapshot(token,pageNumber,categories,rows,language='nl',styled=false,recent=false,permanent=false) {
  const header=Buffer.concat([Buffer.from(token,'hex'),Buffer.of(pageNumber,categories.length|(styled?128:0),0)]);
  const fields=categories.flatMap((category,index)=>styled?[field(category.name,80),
    Buffer.of(Pages.incidentTone(category.id)|(recent&&index===0?RECENT_LABELS:0))]:[field(category.name,80)]);
  if(recent&&categories.length){
    const clock=Buffer.alloc(4);
    clock.writeUInt32LE(Math.floor(Date.now()/1000));
    fields.push(field(translate('Recent',language),24),field(translate('Sinds',language),24),clock);
  }
  let size=header.length+fields.reduce((length,chunk)=>length+chunk.length,0);
  for(const row of rows){
    const category=categories.findIndex(item=>item.id===row.category);
    if(category<0||!UUID.test(row.generation))continue;
    let label=row.category.endsWith(':unavailable')?translate('Onbeschikbaar',language):
      row.detail||categories[category].name;
    if(styled&&Pages.incidentTone(row.category)===2&&/^\d+(?:[.,]\d+)?%$/.test(label)) {
      label=`${translate('Batterijniveau',language)} ${label}`;
    }
    const icon=typeof row.icon==='string'&&iconCode(row.icon)>=0?row.icon:'';
    const seconds=Math.floor(row.startedAt/1000);
    const timestamp=recent&&seconds>0&&seconds<=0xffffffff?Buffer.alloc(4):null;
    timestamp?.writeUInt32LE(seconds);
    const stableKey=styled&&permanent&&typeof row.subject==='string'&&row.subject&&row.name
      ?row.stableKey||stableSourceKey(row.category,stableSnapshotSubject(row)):null;
    const flags=Number(Boolean(row.urgent))|(timestamp?STARTED_AT:0)|(stableKey?STABLE_KEY:0);
    const data=Buffer.concat([Buffer.of(category,flags),Buffer.from(row.generation),
      field(row.name,56,true),field(label,48),field(row.area,65),...(styled?[field(icon,32)]:[]),...(timestamp?[timestamp]:[]),...(stableKey?[stableKey]:[])]);
    if(header[6]===64||size+data.length>8192)break;
    fields.push(data);
    size+=data.length;
    header[6]++;
  }
  return Buffer.concat([header,...fields],size);
}

// Localizes built-in categories while preserving user-defined source names.
function categoryNames(ids,sources,language='nl') {
  return ids.map(id=>({id,name:Pages.incidentCategoryLabels[id]
    ?translate(Pages.incidentCategoryLabels[id],language):incidentGroupLabel(sources.get(id),language)||id}));
}

/** Displays unavailable MQTT groups using the existing category label. */
function incidentGroupLabel(source,language) {
  if(!source?.stale)return source?.name;
  const labels={nl:'Bronstatus onbekend',en:'Source status unknown',fr:'État de la source inconnu'};
  const status=labels[language]||labels.en;
  return status+' · '+source.name;
}

function frames(panel,state,token,records,external=[],language,firmware) {
  if(!/^[a-f0-9]{8}$/i.test(token||'')||token==='00000000'||!panel)return [];
  const sources=new Map(external.map(item=>[item.id,item]));
  return panel.pages.filter(page=>page.enabled).flatMap((page,index)=>{
    if(Pages.pageKind(state,page)!=='incidents')return [];
    const categories=categoryNames(page.incidentCategories,sources,language);
    const visible=categories.filter(category=>!sources.get(category.id)?.stale).map(category=>category.id);
    const build=Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1]);
    return [snapshot(token,index+1,categories,Incidents.active(records,visible),language,build>=250,build>=RECENT_MIN_BUILD,build>=PERMANENT_DISMISS_BUILD)];
  });
}

const DELTA_MIN_BUILD=262;
const RELAY_MIN_BUILD=MIN_BUILD;
const BATCH_INTERVAL=60000;
const RELAY_SYNCING=128;
const RELAY_SYNC_COMPLETE=64;
const REPLY_ROUTE='core/incidents/state';

function supportsDeltas(firmware) {
  return Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1])>=DELTA_MIN_BUILD;
}

function supportsRelay(firmware) {
  return Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1])>=RELAY_MIN_BUILD;
}

// Formats the stable key as the legacy relay row ID.
function relayId(key) {
  const hex=key.toString('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
}

function relayFrames(panel,state,token,{observations,replaces=[],syncing=false,syncComplete=false},external=[],language,firmware) {
  if(!/^[a-f0-9]{8}$/i.test(token||'')||token==='00000000'||!panel)return [];
  const sources=new Map(external.map(item=>[item.id,item]));
  const stableSources=new Map(external.map(item=>[item.id,{...item,stale:false}]));
  const replaced=new Set(replaces);
  const at=Date.now();
  return panel.pages.filter(page=>page.enabled).flatMap((page,index)=>{
    if(Pages.pageKind(state,page)!=='incidents')return [];
    const categories=categoryNames(page.incidentCategories,page.incidentCategories.length===1?sources:stableSources,language);
    if(!categories.length)return [];
    const mask=categories.reduce((bits,{id},i)=>replaced.has(id)?bits|(1<<i):bits,0);
    const available=new Set(categories.map(row=>row.id));
    const rows=[];
    const removals=[];
    for(const row of observations){
      if(!available.has(row.category))continue;
      const occurrenceKey=stableSourceKey(row.category,row.subject);
      const generation=relayId(occurrenceKey);
      if(row.status==='active'){
        const stableKey=row.stableSubject
          ?stableSourceKey(row.category,row.stableSubject):occurrenceKey;
        rows.push({...row,generation,stableKey,startedAt:Math.min(at,row.startedAt||at)});
      }
      if(row.status==='healthy'&&!replaced.has(row.category))removals.push(Buffer.from(generation,'ascii'));
    }
    if(!syncing&&!syncComplete&&!mask&&!rows.length&&!removals.length)return [];
    rows.sort((a,b)=>Number(b.urgent)-Number(a.urgent));
    const build=Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1]);
    const encoded=readSnapshot(snapshot(token,index+1,categories,rows,language,true,build>=RECENT_MIN_BUILD,build>=PERMANENT_DISMISS_BUILD));
    const header=Buffer.alloc(19);
    Buffer.from(token,'hex').copy(header);
    header.set([index+1,255],4);
    randomBytes(4).copy(header,7);
    if(syncing){header[11]=RELAY_SYNCING;return [header];}
    header[11]=categories.length|(syncComplete?RELAY_SYNC_COMPLETE:0);
    header.writeUInt32LE(mask>>>0,12);
    header[16]=Math.min(removals.length,64);
    header.writeUInt16LE(Incidents.dismissDays(Pages.resolve(state,page))??0,17);
    const parts=[header,encoded.categories,...removals.slice(0,64)];
    let size=parts.reduce((sum,part)=>sum+part.length,0);
    for(const entry of encoded.rows.values()){
      if(size+entry.length>8192)break;
      parts.push(entry);
      size+=entry.length;
      header[6]++;
    }
    return [Buffer.concat(parts,size)];
  });
}

function readSnapshot(frame) {
  let offset=7;
  const skipField=()=>{offset+=1+frame[offset];};
  const recent=(frame[5]&127)>0&&(frame[8+frame[7]]&RECENT_LABELS);
  for(let i=0;i<(frame[5]&127);i++){skipField();offset++;}
  if(recent){skipField();skipField();offset+=4;}
  const categories=frame.subarray(7,offset);
  const rows=new Map();
  for(let i=0;i<frame[6];i++){
    const start=offset;
    const id=frame.toString('ascii',offset+2,offset+38);
    const flags=frame[offset+1];
    offset+=38;
    for(let n=0;n<4;n++)skipField();
    if(flags&STARTED_AT)offset+=4;
    if(flags&STABLE_KEY)offset+=STABLE_KEY_SIZE;
    if(offset>8123)break; // Leave room for the transaction and up to 64 update positions.
    rows.set(id,frame.subarray(start,offset));
  }
  return {categories,rows,labels:recent?categories.subarray(0,-4):categories};
}

function updateFrames(frame,current,previous) {
  const identity=frame.subarray(0,5);
  const header=Buffer.concat([identity,Buffer.of(frame[5]|64,0),Buffer.alloc(4)]);
  if(!previous||!current.labels.equals(previous.labels)){
    header[6]=current.rows.size;
    return [Buffer.concat([header,current.categories,...current.rows.values()])];
  }
  const removed=[...previous.rows.keys()].filter(id=>!current.rows.has(id));
  const unchanged=[...current.rows].filter(([id,row])=>previous.rows.has(id)&&row.equals(previous.rows.get(id))).map(([id])=>id);
  const same=new Set(unchanged);
  const oldOrder=[...previous.rows.keys()].filter(id=>same.has(id));
  for(let index=0;index<unchanged.length;index++)
    if(unchanged[index]!==oldOrder[index])same.delete(unchanged[index]);
  const updates=[];
  let index=0;
  for(const [id,row] of current.rows){
    if(!same.has(id))updates.push(Buffer.of(index),row);
    index++;
  }
  if(!updates.length&&!removed.length)return [];
  header[5]=192;
  header[6]=updates.length/2;
  const deletions=removed.map(id=>Buffer.from(id,'ascii'));
  const changes=[Buffer.of(removed.length),...deletions,...updates];
  if(header.length+changes.reduce((size,part)=>size+part.length,0)>8192){
    const removeHeader=Buffer.from(header);
    removeHeader[6]=0;
    return [
      Buffer.concat([removeHeader,Buffer.of(removed.length),...deletions]),
      Buffer.concat([header,Buffer.of(0),...updates]),
    ];
  }
  return [Buffer.concat([header,...changes])];
}

class IncidentDelivery {
  constructor(clock=Date.now,nonce=()=>randomBytes(4)){
    Object.assign(this,{clock,nonce});
    this.panels=new Map();
  }
  forget(id){this.panels.delete(id);}
  /** Delivers acknowledged changes, prioritising the removal of previously displayed incidents. */
  async send(id,token,firmware,frames,transmit,revision){
    if(!supportsDeltas(firmware)){
      for(const frame of frames())await transmit(frame,null);
      return;
    }
    let panel=this.panels.get(id);
    if(!panel||panel.token!==token){
      panel={token,pages:new Map(),last:-Infinity};
      this.panels.set(id,panel);
    }
    if(panel.sending||revision!==undefined&&revision===panel.revision)return;
    const updates=[];
    let hasRemoval=false;
    for(const frame of frames()){
      const page=frame[4];
      const current=readSnapshot(frame);
      const previous=panel.pages.get(page);
      const wires=updateFrames(frame,current,previous);
      if(wires.length){
        updates.push({page,current,wires});
        hasRemoval||=previous&&Array.from(previous.rows.keys()).some(id=>!current.rows.has(id));
      }
    }
    if(!updates.length){panel.revision=revision;return;}
    if(!hasRemoval&&this.clock()-panel.last<BATCH_INTERVAL)return;
    panel.sending=true;
    panel.last=this.clock();
    try {
      for(const {page,current,wires} of updates){
        if(this.panels.get(id)!==panel)return;
        try {
          for(const wire of wires){
            const nonce=this.nonce();
            nonce.copy(wire,7);
            await transmit(wire,Buffer.concat([wire.subarray(0,5),nonce]));
          }
          panel.pages.set(page,current);
        } catch(error) {
          panel.pages.delete(page); // The next attempt establishes a new baseline after an uncertain delivery.
          throw error;
        }
      }
      panel.revision=revision;
    } finally {panel.sending=false;}
  }
}

function dismissal(data,panel,state,token,records) {
  if(!panel||!Buffer.isBuffer(data)||data.length!==41||data.subarray(0,4).toString('hex')!==token)return null;
  const page=panel.pages.filter(p=>p.enabled)[data[4]-1];
  if(Pages.pageKind(state,page)!=='incidents')return null;
  const generation=data.toString('ascii',5);
  if(!UUID.test(generation))return null;
  return Object.values(records).find(row=>row.generation===generation&&page.incidentCategories.includes(row.category))||null;
}

module.exports={MIN_BUILD,RELAY_MIN_BUILD,FRAME_ROUTE,DISMISS_ROUTE,REPLY_ROUTE,design,frames,dismissal,snapshot,IncidentDelivery,supportsDeltas,supportsRelay,relayFrames};
