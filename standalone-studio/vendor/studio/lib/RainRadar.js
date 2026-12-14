'use strict';

const https = require('node:https');
const RainChart=require('../settings/rain-chart');
const {formatter}=require('../settings/weather-templates');
const {createGunzip, createInflate} = require('node:zlib');
const {Writable} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const MINUTE = 60000;
const STEP = 5 * MINUTE;
const KNMI = 'https://anonymous.api.dataplatform.knmi.nl/wms/adaguc-server';
const BUIENRADAR = 'https://gadgets.buienradar.nl/data/raintext/';
const BRIGHT_SKY = 'https://api.brightsky.dev/radar';
const MET_NORWAY = 'https://api.met.no/weatherapi/nowcast/2.0/complete';
const providers = Object.freeze({
 'buienradar-gps': 'Buienradar GPS',
 'knmi-wms': 'KNMI WMS',
 'dwd-bright-sky': 'DWD / Bright Sky',
 'met-norway': 'MET Norway Nowcast',
});
const isProvider = provider => Object.hasOwn(providers, provider);

function requestText(url, options = {}, remainingRedirects = 2) {
 const {headers = {}, metadata = false} = options;
 const controller = new AbortController();
 let deadline;
 return new Promise((resolve, reject) => {
  const request = https.get(url, {headers:{'User-Agent':'ButtonPlus-Studio/1.0',...headers}}, response => {
   response.once('error', reject);
   response.once('aborted', () => reject(new Error('Rain forecast connection interrupted.')));
   const status=response.statusCode;
   if (metadata && remainingRedirects && [301,302,303,307,308].includes(status) && response.headers.location) {
    try {
     const target=new URL(response.headers.location,url);
     if (target.origin!==url.origin || target.username || target.password) throw new Error('Invalid rain forecast redirect.');
     clearTimeout(deadline);
     resolve(requestText(target,options,remainingRedirects-1));
    } catch (error) { reject(error); }
    response.destroy();
    return;
   }
   if (metadata && status===304) {
    response.resume();
    resolve({status,headers:response.headers});
    return;
   }
   if (status !== 200 && !(metadata && status===203)) {
    const error = new Error('Rain forecast temporarily unavailable.');
    error.status = response.statusCode;
    error.retryAfter = response.headers['retry-after'];
    // KNMI also reports an exhausted anonymous quota as 403 with a JSON body.
    // Do not classify an ordinary forbidden response as a quota error.
    if (status===403 && url.hostname==='anonymous.api.dataplatform.knmi.nl') {
     let text='';
     response.on('data',chunk=>{if(text.length<2048)text+=chunk.toString('utf8').slice(0,2048-text.length);});
     response.on('end',()=>{
      try {if(JSON.parse(text).error==='Quota exceeded')error.code='KNMI_QUOTA_EXCEEDED';} catch { /* Keep the original HTTP error. */ }
      reject(error);
     });
    } else {reject(error);response.destroy();}
    return;
   }
   const encoding=response.headers['content-encoding'];
   const decoder=encoding==='gzip'?createGunzip():encoding==='deflate'?createInflate():null;
   const chunks = [];
   let size = 0;
   const body = new Writable({
    write(chunk, _encoding, next) {
     size += chunk.length;
     if (size > 256 * 1024) return next(new Error('Rain forecast response too large.'));
     chunks.push(chunk);
     next();
    },
   });
   const streams = decoder ? [response, decoder, body] : [response, body];
   pipeline(streams, {signal:controller.signal}).then(() => {
    const text = Buffer.concat(chunks).toString('utf8');
    resolve(metadata ? {text,status,headers:response.headers} : text);
   }).catch(reject);
  });
  request.once('error', reject);
  // The HTTP request can close before the decoder finishes validating the body.
  deadline = setTimeout(() => {
   reject(new Error('Rain forecast request timed out.'));
   controller.abort();
   request.destroy();
  }, 8000);
 }).finally(() => clearTimeout(deadline));
}

function url(base, params) {
 const target = new URL(base);
 target.search = new URLSearchParams(params);
 return target;
}
function clockFormatter(timeZone) {
 return formatter('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
}
function gpsPoints(text, now) {
 const lines = text.trim().split(/\r?\n/).filter(Boolean);
 if (!lines.length || lines.length > 26) throw new Error('Invalid Buienradar forecast.');
 const current = Math.floor(now / MINUTE) * MINUTE;
 const clock = clockFormatter('Europe/Amsterdam');
 const firstTime = lines[0].split('|')[1];
 const anchor = Array.from({length: 16}, (_, index) => current + (index - 5) * MINUTE)
  .find(at => clock.format(at) === firstTime);
 if (anchor === undefined) throw new Error('Buienradar forecast is out of date.');
 return lines.map((line, index) => {
  const match = /^(\d{3})\|([0-2]\d:[0-5]\d)$/.exec(line);
  const at = anchor + index * STEP;
  if (!match || Number(match[1]) > 255 || match[2] !== clock.format(at))
   throw new Error('Invalid Buienradar forecast row.');
  const code = Number(match[1]);
  return [at, code === 0 ? 0 : 10 ** ((code - 109) / 32)];
 });
}
function knmiReference(xml) {
 const reference = /<Dimension\b(?=[^>]*\bname="reference_time")(?=[^>]*\bdefault="([^"]+)")[^>]*>/.exec(xml)?.[1];
 const date = Date.parse(reference);
 if (!Number.isFinite(date)) throw new Error('KNMI forecast time unavailable.');
 return date;
}
function knmiPoints(text, reference) {
 const data = JSON.parse(text)?.[0];
 const iso = new Date(reference).toISOString().replace('.000Z','Z');
 const series = data?.data?.[iso] ?? data?.data?.[''];
 if (data?.units !== 'mm/hr' || !series) throw new Error('KNMI forecast unavailable at this location.');
 const rows = Object.entries(series).flatMap(([time, reading]) => {
  const at = Date.parse(time);
  const rain = typeof reading === 'string' && /^\d+(?:\.\d+)?$/.test(reading) ? Number(reading) : reading;
  return Number.isFinite(at) && at >= reference && at <= reference + 24 * STEP &&
    Number.isFinite(rain) && rain >= 0 ? [[at,rain]] : [];
 }).sort((a,b) => a[0]-b[0]);
 if (!rows.length) throw new Error('KNMI returned no precipitation values.');
 return rows;
}

function brightSkyPoints(text) {
 const rows=JSON.parse(text)?.radar;
 if (!Array.isArray(rows)) throw new Error('Invalid Bright Sky forecast.');
 return rows.flatMap(row=>{
  const at=Date.parse(row?.timestamp);
  const hundredths=row?.precipitation_5?.[0]?.[0];
  return Number.isFinite(at) && Number.isInteger(hundredths) && hundredths>=0 ? [[at,hundredths*0.12]] : [];
 }).sort((a,b)=>a[0]-b[0]);
}

function metNorwayPoints(text) {
 const data=JSON.parse(text)?.properties;
 const coverage=data?.meta?.radar_coverage;
 if (coverage==='no coverage') throw new Error('No radar coverage for this place.');
 if (coverage!=='ok') throw new Error('Radar temporarily unavailable for this place.');
 if (!Array.isArray(data.timeseries)) throw new Error('Invalid MET Norway forecast.');
 return data.timeseries.flatMap(row=>{
  const at=Date.parse(row?.time);
  const rate=row?.data?.instant?.details?.precipitation_rate;
  return Number.isFinite(at) && Number.isFinite(rate) && rate>=0 ? [[at,rate]] : [];
 }).sort((a,b)=>a[0]-b[0]);
}

function retryTime(header, now, minimum) {
 const until=/^\d+$/.test(header||'')?now+Number(header)*1000:Date.parse(header);
 return Math.max(now+minimum,until||0);
}

function readings(points, now, timeZone) {
 const fresh = (points || []).filter(([at]) => at >= now-STEP && at <= now+24*STEP);
 if (!fresh.some(([at]) => at >= now)) return {};
 const wet = fresh.find(([,rate]) => rate >= 0.1);
 const clock = clockFormatter(timeZone);
 const result = {
  wet:wet ? wet[0] <= now ? 'rain' : 'soon' : null,
  next_rain:wet ? clock.format(wet[0]) : null,
  minutes:wet ? Math.max(0, Math.ceil((wet[0]-now)/MINUTE)) : null,
  until:clock.format(fresh.at(-1)[0]),
 };
 for (const minutes of [30,60,120]) {
  const end = now + minutes * MINUTE;
  const period = fresh.filter(([at]) => at >= now && at <= end);
  const expected = Math.floor(minutes / 5);
  const complete = period.length >= expected && period.at(-1)?.[0] >= end - STEP;
  result['sum_'+minutes] = complete ? period.slice(0,expected).reduce((sum,[,rate]) => sum + rate / 12,0) : null;
 }
 if (!wet && result.sum_30 !== null) result.wet='dry';
 for (let index=0;index<8;index++) {
  const start = now + index*15*MINUTE;
  const window = fresh.filter(([at]) => at >= start && at < start+15*MINUTE);
  result['band_'+index] = window.length === 3 ? Math.max(...window.map(([,rate])=>rate)) : null;
 }
 return {...result,...RainChart.readings(fresh,now,timeZone,clock)};
}

const fields = [
 ['chart_series','Rain chart','string'], ['chart_max','Rain chart maximum','number','mm/h'], ['chart_mid','Rain chart midpoint','number','mm/h'],
 ...[0,30,60,90,120].map(minutes=>['chart_time_'+minutes,'Rain time +'+minutes+' min','string']),
 ['wet','Rain status','string'], ['next_rain','Starts at','string'], ['next_shower','Next shower','string'], ['minutes','Minutes until rain','number','min'],
 ['until','Forecast until','string'], ['sum_30','Next 30 minutes','number','mm'],
 ['sum_60','Next hour','number','mm'], ['sum_120','Next two hours','number','mm'],
 ...Array.from({length:8},(_,index)=>['band_'+index,'+'+(index*15)+' min','number','mm/h']),
];
class RainRadar {
 constructor({request=requestText,now=Date.now,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}) {
  Object.assign(this,{request,now,pause});
  this.cache = new Map();
  this.pending = new Map();
  this.queue = Promise.resolve();
  this.lastWms = -Infinity;
  this.cooldown = 0;
  this.metCooldown = 0;
 }
 wms(params) {
  const next = this.queue.then(async () => {
   if (this.now()<this.cooldown) throw new Error('KNMI anonymous request quota temporarily reached.');
   const gap = this.lastWms + 1250 - this.now();
   if (gap>0) await this.pause(gap);
   this.lastWms=this.now();
   try {
    return await this.request(url(KNMI,{DATASET:'radar_forecast_2.0a',SERVICE:'WMS',VERSION:'1.3.0',...params}));
   } catch (error) {
    if (error.status===429 || error.code==='KNMI_QUOTA_EXCEEDED') {
     this.cooldown=retryTime(error.retryAfter,this.now(),15*MINUTE);
     throw Object.assign(new Error('KNMI anonymous request quota temporarily reached.'),{code:'KNMI_QUOTA_EXCEEDED',retryAt:this.cooldown});
    }
    throw error;
   }
  });
  this.queue=next.catch(()=>{});
  return next;
 }
 async referenceTime() {
  if (this.reference && this.now()-this.reference.checked<STEP) return this.reference.at;
  this.referenceJob ??= this.wms({REQUEST:'GetCapabilities'}).then(xml => {
   const at=knmiReference(xml);
   this.reference={at,checked:this.now()};
   return at;
  }).finally(()=>{this.referenceJob=null;});
  return this.referenceJob;
 }
 async fetch(place, cached) {
  if (place.provider==='buienradar-gps') {
   // Buienradar redirects coordinates with more precision to its two-decimal grid.
   const lat=Math.round(place.latitude*100)/100;
   const lon=Math.round(place.longitude*100)/100;
   const text=await this.request(url(BUIENRADAR,{lat,lon}));
   return {points:gpsPoints(text,this.now())};
  }
  const {latitude,longitude}=place;
  if (place.provider==='dwd-bright-sky') {
   if (place.countryCode ? place.countryCode!=='DE' : place.country!=='Germany') throw new Error('Choose a place in Germany for DWD radar.');
   const now=this.now();
   const start=Math.floor(now/STEP)*STEP;
   const text=await this.request(url(BRIGHT_SKY,{lat:latitude,lon:longitude,distance:1,format:'plain',
    date:new Date(start).toISOString(),last_date:new Date(start+24*STEP).toISOString()}),
   {headers:{'Accept-Encoding':'gzip'}});
   return {points:brightSkyPoints(text)};
  }
  if (place.provider==='met-norway') {
   if (this.now()<this.metCooldown) throw new Error('MET Norway request limit temporarily reached.');
   const headers={'User-Agent':'ButtonPlus-Studio info@tielemanbeheer.nl','Accept-Encoding':'gzip, deflate'};
   if (cached?.lastModified) headers['If-Modified-Since']=cached.lastModified;
   let response;
   try {
    response=await this.request(url(MET_NORWAY,{lat:latitude,lon:longitude}),{headers,metadata:true});
   } catch (error) {
    if (error.status===429) this.metCooldown=retryTime(error.retryAfter,this.now(),15*MINUTE);
    throw error;
   }
   const expires=Date.parse(response.headers.expires);
   const lastModified=response.headers['last-modified'] || cached?.lastModified;
   if (response.status===203) console.warn('MET Norway Nowcast API returned a deprecation notice.');
   try {
    const points=response.status===304?cached?.points:metNorwayPoints(response.text);
    return {points,expires,lastModified};
   } catch (error) {
    error.expires=expires;
    throw error;
   }
  }
  const reference=await this.referenceTime();
  const iso=at=>new Date(at).toISOString().replace('.000Z','Z');
  const text=await this.wms({
   REQUEST:'GetFeatureInfo',LAYERS:'precipitation_nowcast',QUERY_LAYERS:'precipitation_nowcast',
   CRS:'CRS:84',BBOX:[longitude-.05,latitude-.03,longitude+.05,latitude+.03].join(','),
   WIDTH:'64',HEIGHT:'64',I:'32',J:'32',FORMAT:'image/png',INFO_FORMAT:'application/json',
   DIM_REFERENCE_TIME:iso(reference),TIME:iso(reference)+'/'+iso(reference+24*STEP),
  });
  return {points:knmiPoints(text,reference)};
 }
 async refresh(place, strict=false) {
  const cached=this.cache.get(place.id);
  if (cached && this.now()<cached.retryAt) {
   if (strict&&cached.error) throw cached.error;
   return;
  }
  if (!this.pending.has(place.id)) {
   const started=this.now();
   this.observe?.('radar-start',place.provider);
   const job=this.fetch(place,cached).then(({points,expires,lastModified})=>{
    if (!readings(points,this.now(),place.timeZone).until) throw Object.assign(new Error('No current rain forecast for this location.'),{expires});
    const at=this.now(), interval=place.provider==='knmi-wms'?2*STEP:STEP;
    this.cache.set(place.id,{points,at,lastModified,retryAt:Math.max(at+interval,expires||0)});
    this.observe?.('radar-finish',place.provider,{elapsedMs:at-started});
   }).catch(error=>{
    this.observe?.('radar-error',place.provider,{elapsedMs:this.now()-started,httpStatus:error.status,
     code:['Z_BUF_ERROR','Z_DATA_ERROR','KNMI_QUOTA_EXCEEDED'].includes(error.code)?error.code:undefined});
    const cooldown=place.provider==='knmi-wms'?this.cooldown:place.provider==='met-norway'?this.metCooldown:0;
    this.cache.set(place.id,{...cached,error,retryAt:Math.max(this.now()+STEP,cooldown,error.expires||0)});
   }).finally(()=>this.pending.delete(place.id));
   this.pending.set(place.id,job);
  }
  await this.pending.get(place.id);
  if (strict&&this.cache.get(place.id)?.error) throw this.cache.get(place.id).error;
 }
 device(place) {
  const cached=this.cache.get(place.id);
  const data=cached&&this.now()-cached.at<30*MINUTE?readings(cached.points,this.now(),place.timeZone):{};
  return {
   id:place.id,name:place.name,driverId:place.provider+':forecast',zone:null,
   weather:{provider:providers[place.provider],place,updatedAt:cached?.at??null,error:cached?.error?.message??null},
   capabilities:RainRadar.capabilities(data),
  };
 }
}
Object.assign(RainRadar,{capabilities:(data={})=>fields.map(([id,title,type,units=''])=>({id,title,type,value:id==='next_shower'?(data.wet==='soon'?`${data.minutes} min · ${data.next_rain}`:'\u00a0'):data[id]??null,getable:true,setable:false,units})),isProvider,providers,gpsPoints,knmiReference,knmiPoints,brightSkyPoints,metNorwayPoints,readings});
module.exports = RainRadar;
