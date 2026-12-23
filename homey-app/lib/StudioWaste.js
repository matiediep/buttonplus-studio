'use strict';
const {formatter}=require('../settings/weather-templates');

const Waste=require('../settings/waste-templates');
const {isDeepStrictEqual}=require('node:util');

const prefix='studio-waste-homey:';
const fields=Waste.capabilities();
const maxNotifications=12;
const klikoCacheKey='studioWasteConfirmedPickups';
let monthNames;
/** Build month labels only for textual dates. Discard the six temporary formatters afterwards. */
function monthNumber(name){
 if(!monthNames){
  const names=new Map();
  for(const locale of ['en','nl','fr'])for(const month of ['long','short']){
   const format=new Intl.DateTimeFormat(locale,{month,timeZone:'UTC'});
   for(let index=0;index<12;index++){
    const label=format.format(Date.UTC(2020,index,1)).toLowerCase().replace(/\.$/,'');
    names.set(label,index+1);
   }
  }
  monthNames=names;
 }
 return monthNames.get(name);
}
const labels={gft:'GFT',papier:'Papier',pmd:'PMD',rest:'Restafval',glas:'Glas',textiel:'Textiel',kca:'KCA',kerstbomen:'Kerstbomen'};
// Trash Checker reports nearby pickups using its translated time indicators.
const relativeDays=new Map([
 ['gisteren',-1],['yesterday',-1],['hier',-1],['i går',-1],
 ['vandaag',0],['today',0],["aujourd'hui",0],['i dag',0],['idag',0],
 ['morgen',1],['tomorrow',1],['demain',1],['i morgen',1],['imorgon',1],
 ['overmorgen',2],['the day after tomorrow',2],['après-demain',2],
 ['dagen etter i morgen',2],['i övermorgon',2],
]);

/** Finds the installed waste app responsible for a Homey device. */
function provider(device){
 const id=String(device?.driverId||'').split(':').at(-2);
 return Object.hasOwn(Waste.providers,id)&&id.includes('.')?id:null;
}

/** Represents each configured location as a single read-only Studio catalogue choice. */
function catalogue(devices){
 return devices.filter(device=>provider(device)&&device.capabilities?.some(cap=>
  ['upcoming_json','collection_tomorrow','trash_collection_gft','trash_collection_next_on'].includes(cap.id)))
  .map(device=>descriptor(prefix+device.id,Waste.providers[provider(device)][0]+' · '+device.name));
}

/** Creates an editor descriptor without fetching or exposing the schedule. */
function descriptor(id,name,values={}){
 return {id,name,zone:null,capabilities:fields.map(key=>({id:key,type:'string',getable:true,setable:false,value:values[key]??''}))};
}

/** Reuse the same local calendar formatter while looking up the next midnight. */
function localDayFormatter(timeZone){
 return formatter('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format;
}

/** Advances a calendar date, independently of local clock changes. */
function offsetDay(day,offset){
 return new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
}

/** Reads absolute and relative collection dates against the controller's local calendar day. */
function dateValue(value,today){
 if(typeof value!=='string')return null;
 const trimmed=value.trim();
 const iso=/^\d{4}-\d{2}-\d{2}(?=$|T| )/.exec(trimmed)?.[0];
 if(iso)return Number.isFinite(Date.parse(iso))&&offsetDay(iso,0)===iso?iso:null;
 const lower=trimmed.toLowerCase();
 const relativeDay=relativeDays.get(lower);
 if(relativeDay!==undefined)return offsetDay(today,relativeDay);
 const clean=lower.replace(/\b(\p{L}+)\./gu,'$1');
 let day,month,year;
 if(/^\d{1,2}[-/]\d{1,2}([- /]\d{4})?$/.test(clean)){
  [day,month,year]=clean.split(/[- /]/).map(Number);
 }else{
  const match=/^(?:(\d{1,2}) +(\p{L}+)|(\p{L}+) +(\d{1,2}))(?: +(\d{4}))?$/u.exec(clean);
  if(!match)return null;
  day=Number(match[1]||match[4]);month=monthNumber(match[2]||match[3]);
  year=Number(match[5]);
 }
 if(!month||month>12||!day||day>31)return null;
 const currentYear=Number(today.slice(0,4));
 const format=n=>`${n}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
 const date=format(year||currentYear);
 const result=!year&&today.slice(5,7)==='12'&&month===1?format(currentYear+1):date;
 return Number.isFinite(Date.parse(result))&&offsetDay(result,0)===result?result:null;
}

/** Classifies known labels without interpreting an unknown fraction as household waste. */
function category(label){
 const key=label.toLowerCase();
 if(/\bgft\b|green bin|groene kliko|groenafval|organic waste/.test(key))return 'gft';
 if(/\bpmd\b|\bpbd\b|plastic|drinkpakken/.test(key))return 'pmd';
 if(/papier|paper|karton/.test(key))return 'paper';
 if(/glas|glass/.test(key))return 'glass';
 if(/textiel|textile|kleding/.test(key))return 'textile';
 if(/restafval|huisvuil|residual|zwarte kliko/.test(key))return 'rest';
 return 'other';
}

/** Projects the selected Homey device into dated collection rows and a coverage date. */
function plan(device,today){
 const id=provider(device);
 if(!id||device.available===false)return null;
 const value=key=>device.capabilitiesObj?.[key]?.value;
 const entries=[];
 const add=(date,label)=>{if(date&&typeof label==='string'&&label.trim())entries.push({date,label:label.trim()});};
 if(id==='be.recycle'){
  const json=value('upcoming_json');
  if(typeof json!=='string'||json.length>64000)return null;
  try {
   const rows=JSON.parse(json);
   if(!Array.isArray(rows))return null;
   for(const row of rows.slice(0,128)){
    for(const fraction of Array.isArray(row?.fractions)?row.fractions.slice(0,20):[])
     add(dateValue(row.date,today),fraction?.name);
   }
  } catch {return null;}
  return {entries,coverage:entries.at(-1)?.date||null};
 }
 if(id==='nl.klikokalender'){
  const tomorrow=offsetDay(today,1);
  if(typeof value('collection_tomorrow')!=='boolean')return null;
  const types=value('collection_types_tomorrow');
  if(value('collection_tomorrow')&&typeof types==='string')
   for(const type of types.split(/[,;|\n]+/))add(tomorrow,type);
  return {entries,coverage:tomorrow};
 }
 const dateFields=Object.entries(labels).map(([key,label])=>[`trash_collection_${key}`,label]);
 if(device.capabilitiesObj?.trash_collection_next_on){
  const label=device.name?.split(' - ')[0]||'Afval';
  dateFields.push(['trash_collection_next_on',label],['trash_collection_following_on',label]);
 }
 if(!dateFields.some(([key])=>device.capabilitiesObj?.[key]))return null;
 for(const [key,label] of dateFields)add(dateValue(value(key),today),label);
 return {entries,coverage:null};
}

/** Produces the same bounded rows used by the page and the next-day reminder. */
function projection(schedule,today,locale,remembered=[]){
 const t=(nl,en,fr)=>({nl,en,fr}[locale]||en);
 const tomorrow=offsetDay(today,1), end=offsetDay(today,7);
 const unique=new Map();
 for(const entry of [...(schedule?.entries||[]),...remembered]){
  // Strip control characters before sending the provider's label to the panel.
  // eslint-disable-next-line no-control-regex
  const label=entry.label.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,42);
  if(entry.date>=today&&entry.date<=end&&label.trim())
   unique.set(entry.date+'|'+label.toLocaleLowerCase(),{date:entry.date,label});
 }
 const dated=[...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.label.localeCompare(b.label));
 const rows=dated.filter(row=>row.date>=tomorrow);
 const dateFormat=rows.length&&formatter(locale||'en',{weekday:'long',timeZone:'UTC'});
 const values={
  'waste-status': schedule===null?t('Bron niet beschikbaar','Source unavailable','Source indisponible'):
   rows.length>Waste.rowCount?`+${rows.length-Waste.rowCount} `+t('ophalingen','collections','collectes'):
   schedule.coverage===tomorrow?t('Planning t/m morgen','Schedule through tomorrow','Calendrier jusqu’à demain'):
   !rows.length?t('Geen bekende ophalingen','No known collections','Aucune collecte connue'):'',
 };
 rows.slice(0,Waste.rowCount).forEach(({date,label},i)=>{
  values[`waste-day-${i}`]=dateFormat.format(new Date(date+'T00:00:00Z'));
  values[`waste-label-${i}`]=label;
  values[`waste-icon-${i}`]=category(label);
 });
 // Keep provider labels separate even when two fractions use the same colour.
 const reminders=[];
 for(const {date,label} of dated){
  if(date>tomorrow||/recyclagepark|recycleplein|milieustraat/i.test(label))continue;
  const day=date===today?'today':'tomorrow';
  const title=day==='today'?t('Vandaag ophaling','Collection today','Collecte aujourd’hui'):
   t('Morgen ophaling','Collection tomorrow','Collecte demain');
  reminders.push({day,label,text:shortenMessage(title+' · '+label,88)});
 }
 return {values,reminders};
}

/** Notification-only categories leave the seven existing artwork keys unchanged. */
function notificationType(label){
 if(/\b(?:kca|kga)\b|chemisch|chemical waste|déchets chimiques|klein gevaarlijk/i.test(label))return 'chemical';
 if(/\bpmc\b|p\+md|plastique/i.test(label))return 'pmd';
 if(/\brest\b|rest afval|grijze (?:kliko|container)|déchets résiduels/i.test(label))return 'rest';
 if(/kerstbo(?:om|men)|christmas trees?|sapins? de noël/i.test(label))return 'trees';
 return category(label);
}

/** Keeps notification text within the firmware byte limit without breaking UTF-8. */
function shortenMessage(message,limit){
 let bytes=0, text='';
 for(const char of message){
  bytes+=Buffer.byteLength(char);
  if(bytes>limit)break;
  text+=char;
 }
 return text;
}

/** Resolves reminder modes from the confirmed panel pages, including shared sources. */
function reminderModes(state,panelId){
 const pages=state?.panels?.find(panel=>panel.id===panelId)?.pages||[];
 const active=new Set(pages.filter(page=>page.enabled).map(page=>page.templateId));
 const modes=new Map();
 for(const template of state?.pageTemplates||[]){
  if(template.kind!=='waste'||!active.has(template.id))continue;
  const mode=template.notificationDays??'tomorrow';
  const settings=modes.get(template.device)||{};
  for(const day of ['today','tomorrow']){
   if(mode===day||mode==='both')settings[day]??=template.notificationColors||{};
  }
  modes.set(template.device,settings);
 }
 return modes;
}

/** Deduplicate shared calendars by day and fraction, never by colour. */
function reminderMessages(keys,results,modes){
 const messages=new Map();
 for(const day of ['today','tomorrow'])for(const [index,key] of keys.entries()){
  const colors=(modes.get(key)??{tomorrow:{}})[day];
  if(!colors)continue;
  for(const row of results[index].reminders){
   const id=day+'|'+row.label.trim().toLowerCase();
   if(row.day!==day||messages.has(id))continue;
   const type=notificationType(row.label);
   messages.set(id,{text:row.text,color:colors[type]||Waste.notificationDefaults[type]});
   if(messages.size===maxNotifications)return [...messages.values()];
  }
 }
 return [...messages.values()];
}

/** Remembers only current and next-day pickups confirmed by the limited Kliko source. */
function rememberKliko(settings,id,today,schedule){
 const cache=settings.get(klikoCacheKey)||{};
 const tomorrow=offsetDay(today,1);
 const current=cache[id]?.[today]||[];
 if(schedule){
  const next=schedule.entries.slice(0,12).map(entry=>entry.label.slice(0,42));
  const days=[today,tomorrow];
  const recent=Object.entries(cache).filter(([key,dates])=>key!==id&&days.some(day=>dates[day]?.length))
   .slice(-63).map(([key,dates])=>[key,Object.fromEntries(days.filter(day=>dates[day]?.length).map(day=>[day,dates[day]]))]);
  if(current.length||next.length)recent.push([id,{...(current.length?{[today]:current}:{}),...(next.length?{[tomorrow]:next}:{})}]);
  const updated=Object.fromEntries(recent);
  if(!isDeepStrictEqual(cache,updated))settings.set(klikoCacheKey,updated);
 }
 return current.map(label=>({date:today,label}));
}

/** Finds the next local midnight, including changes in the UTC offset. */
function nextMidnight(now,formatDay,today){
 let left=Math.floor(now.getTime()/1000),right=left+27*3600;
 while(left+1<right){
  const mid=Math.floor((left+right)/2);
  if(formatDay(mid*1000)===today)left=mid;
  else right=mid;
 }
 return right;
}

/** Reads the designated Homey waste device through the existing authorized device API. */
async function read(api,id,clock,settings){
 const now=new Date(),timeZone=clock.timeZone||'Europe/Amsterdam';
 const formatDay=localDayFormatter(timeZone),today=formatDay(now);
 const device=await api.devices.getDevice({id:id.slice(prefix.length),$cache:false,$updateCache:false}).catch(()=>null);
 const schedule=plan(device,today);
 const remembered=settings&&(!device||provider(device)==='nl.klikokalender')
  ?rememberKliko(settings,id,today,schedule):[];
 const result=projection(schedule,today,clock.langCode,remembered);
 return {...result,available:schedule!==null,expires:result.reminders.length?nextMidnight(now,formatDay,today):null};
}

/** Checks if a native binding belongs to the local Homey adapter. */
const isSource=source=>typeof source==='string'&&source.startsWith(prefix)&&Waste.validId(source.split('|')[0]);

module.exports={catalogue,category,dateValue,descriptor,isSource,maxNotifications,plan,projection,read,reminderMessages,reminderModes};
