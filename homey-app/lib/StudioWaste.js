'use strict';

const Waste=require('../settings/waste-templates');

const prefix='studio-waste-homey:';
const fields=Waste.capabilities();
const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(2020,i,1))).map(date=>
 ['en','nl','fr'].flatMap(locale=>['long','short'].map(month=>
  new Intl.DateTimeFormat(locale,{month,timeZone:'UTC'}).format(date).toLowerCase().replace(/\.$/,''))));
const labels={gft:'GFT',papier:'Papier',pmd:'PMD',rest:'Restafval',glas:'Glas',textiel:'Textiel'};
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

/** Formats local calendar dates without shifting them when daylight saving changes. */
function localDay(now,timeZone){
 return new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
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
  day=Number(match[1]||match[4]);month=months.findIndex(names=>names.includes(match[2]||match[3]))+1;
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
function projection(schedule,today,locale){
 const t=(nl,en,fr)=>({nl,en,fr}[locale]||en);
 const tomorrow=offsetDay(today,1), end=offsetDay(today,7);
 const unique=new Map();
 for(const entry of schedule?.entries||[]){
  // Strip control characters before sending the provider's label to the panel.
  // eslint-disable-next-line no-control-regex
  const label=entry.label.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,42);
  if(entry.date>=tomorrow&&entry.date<=end&&label)
   unique.set(entry.date+'|'+label.toLocaleLowerCase(),{date:entry.date,label});
 }
 const rows=[...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.label.localeCompare(b.label));
 const dateFormat=new Intl.DateTimeFormat(locale||'en',{weekday:'long',timeZone:'UTC'});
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
 const types=rows.filter(row=>row.date===tomorrow&&!/recyclagepark|recycleplein|milieustraat/i.test(row.label))
  .map(row=>row.label);
 const message=types.length?t('Morgen ophaling','Collection tomorrow','Collecte demain')+' · '+types.join(', '):'';
 return {values,message:[...message].reduce((text,char)=>Buffer.byteLength(text+char)<=88?text+char:text,'')};
}

/** Finds the next local midnight, including changes in the UTC offset. */
function nextMidnight(now,timeZone,today){
 let left=Math.floor(now.getTime()/1000),right=left+27*3600;
 while(left+1<right){
  const mid=Math.floor((left+right)/2);
  if(localDay(new Date(mid*1000),timeZone)===today)left=mid;
  else right=mid;
 }
 return right;
}

/** Reads the designated Homey waste device through the existing authorized device API. */
async function read(api,id,clock){
 const now=new Date(),timeZone=clock.timeZone||'Europe/Amsterdam';
 const today=localDay(now,timeZone);
 const device=await api.devices.getDevice({id:id.slice(prefix.length),$cache:false,$updateCache:false}).catch(()=>null);
 const schedule=plan(device,today);
 const result=projection(schedule,today,clock.langCode);
 return {...result,available:schedule!==null,expires:result.message?nextMidnight(now,timeZone,today):null};
}

/** Checks if a native binding belongs to the local Homey adapter. */
const isSource=source=>typeof source==='string'&&source.startsWith(prefix)&&Waste.validId(source.split('|')[0]);

module.exports={catalogue,category,dateValue,descriptor,isSource,plan,projection,read};
