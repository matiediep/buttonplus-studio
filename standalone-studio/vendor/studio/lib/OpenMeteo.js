'use strict';
const https=require('node:https');
const {formatter,dayparts,partKey,rangeReadings,rangeBounds,rangeKey}=require('../settings/weather-templates');
const RainRadar=require('./RainRadar');
const PREFIX='studio-open-meteo:';
const radarPrefixes=Object.keys(RainRadar.providers).map(provider=>'studio-'+provider+':');
const DAYS=['today','tomorrow','day_after_tomorrow','day4','day5'];
const TTL=15*60*1000,MAX_STALE=2*60*60*1000;
function requestJson(url){
 return new Promise((resolve,reject)=>{
  const req=https.get(url,{headers:{'User-Agent':'ButtonPlus-Studio/1.0','Accept':'application/json'}},res=>{
   if(res.statusCode!==200){res.resume();reject(new Error('Open-Meteo is temporarily unavailable.'));return;}
   let size=0;const chunks=[];
   res.on('data',chunk=>{size+=chunk.length;if(size>512*1024){req.destroy(new Error('Open-Meteo response is too large.'));return;}chunks.push(chunk);});
   res.on('error',reject);res.on('aborted',()=>reject(new Error('Open-Meteo connection interrupted.')));
   res.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(new Error('Invalid Open-Meteo response.'));}});
  });
  const deadline=setTimeout(()=>req.destroy(new Error('Open-Meteo request timed out.')),8000);
  req.once('close',()=>clearTimeout(deadline));
  req.on('error',reject);
 });
}
const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
// KNMI Beaufort boundaries in m/s; input is explicitly requested in km/h.
function beaufort(kmh){const speed=number(kmh);if(speed===null||speed<0)return null;return [0.3,1.6,3.4,5.5,8,10.8,13.9,17.2,20.8,24.5,28.5,32.7].filter(boundary=>speed/3.6>=boundary).length;}
function condition(code){
 if(code===0)return 'zonnig';if(code===1)return 'lichtbewolkt';if(code===2)return 'halfbewolkt';if(code===3)return 'zwaarbewolkt';
 if([45,48].includes(code))return 'mist';if([51,53,55,56,57].includes(code))return 'motregen';
 if([61,63,65,66,67].includes(code))return 'regen';if([71,73,75,77,85,86].includes(code))return 'sneeuw';
 if([80,81,82].includes(code))return 'buien';if([95,96,99].includes(code))return 'bliksem';return 'unknown';
}
function location(input){
 const lat=number(input?.latitude),lon=number(input?.longitude),name=String(input?.name||'').trim();
 // eslint-disable-next-line no-control-regex -- Control characters are invalid in a saved place name.
 if(lat===null||lon===null||Math.abs(lat)>90||Math.abs(lon)>180||!name||name.length>100||/[\x00-\x1f|]/.test(name))throw new Error('Choose a valid place.');
 const timeZone=String(input.timeZone||input.timezone||'UTC');try{formatter('en',{timeZone});}catch{throw new Error('Invalid weather time zone.');}
 const latitude=Math.round(lat*10000)/10000,longitude=Math.round(lon*10000)/10000;
 const provider=RainRadar.isProvider(input.provider)?input.provider:null;
 const countryCode=input.countryCode??input.country_code;
 return {id:(provider?'studio-'+provider+':':PREFIX)+latitude+','+longitude,...(provider?{provider}:{}),name,latitude,longitude,timeZone,country:String(input.country||'').slice(0,80),region:String(input.region||input.admin1||'').slice(0,100),...(/^[A-Z]{2}$/.test(countryCode)?{countryCode}:{})};
}
function locations(items){if(!Array.isArray(items)||items.length>8)throw new Error('Maximum eight saved weather places.');const result=items.map(location);if(new Set(result.map(p=>p.id)).size!==result.length)throw new Error('Duplicate weather place.');return result;}
function localDate(now,timeZone){const p=Object.fromEntries(formatter('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)).map(p=>[p.type,p.value]));return p.year+'-'+p.month+'-'+p.day;}
function capabilities(data,place,now){
 const daily=data?.daily,current=data?.current,dates=daily?.time||[];
 const today=localDate(now,place.timeZone),index=dates.indexOf(today);
 const cap=(id,type,value,units='')=>({id,title:id,type,value,getable:true,setable:false,units});
 const freshCurrent=current&&typeof current.time==='string'&&current.time.startsWith(today);
 const values=[cap('humidity','number',freshCurrent?number(current.relative_humidity_2m):null,'%'),cap('gr_sun','number',freshCurrent?number(current.shortwave_radiation):null,'W/m²'),cap('timestamp','string',index>=0?today:null),cap('current_temp','number',freshCurrent?number(current.temperature_2m):null,'°C'),cap('image','string',freshCurrent?condition(current.weather_code):'unknown')];
 for(let i=0;i<5;i++){
  const offset=index+i,exists=index>=0&&typeof dates[offset]==='string';
  values.push(cap('expected_'+DAYS[i]+'_image','string',exists?condition(daily.weather_code?.[offset]):'unknown'),
   cap('expected_'+DAYS[i]+'_max_temp','number',exists?number(daily.temperature_2m_max?.[offset]):null,'°C'),
   cap('expected_'+DAYS[i]+'_min_temp','number',exists?number(daily.temperature_2m_min?.[offset]):null,'°C'),
   cap('expected_'+DAYS[i]+'_precipitation','number',exists?number(daily.precipitation_probability_max?.[offset]):null,'%'),
   cap('expected_'+DAYS[i]+'_uv_index','number',exists?number(daily.uv_index_max?.[offset]):null),
   cap('expected_'+DAYS[i]+'_wind_force','number',exists?beaufort(daily.wind_speed_10m_max?.[offset]):null,'Bft'),
   cap('expected_'+DAYS[i]+'_precipitation_amount','number',exists?number(daily.precipitation_sum?.[offset]):null,'mm'));
 }
 const byId=new Map(values.map(entry=>[entry.id,entry.value]));
 const ranges=rangeReadings(DAYS.map(day=>({min:byId.get('expected_'+day+'_min_temp'),max:byId.get('expected_'+day+'_max_temp')})));
 for(const key of rangeBounds)values.push(cap(key,'number',ranges[key]??null,'°C'));
 for(let i=0;i<DAYS.length;i++)values.push(cap(rangeKey(i),'string',ranges[rangeKey(i)]??null));
 const hourly=data?.hourly;
 for(const hour of dayparts){
  const offset=Array.isArray(hourly?.time)?hourly.time.indexOf(`${today}T${hour}:00`):-1;
  values.push(cap(partKey(hour,'image'),'string',condition(hourly?.weather_code?.[offset])),
   cap(partKey(hour,'temp'),'number',number(hourly?.temperature_2m?.[offset]),'°C'),
   cap(partKey(hour,'rain'),'number',number(hourly?.precipitation_probability?.[offset]),'%'));
 }
 return values;
}
class OpenMeteo {
 constructor({load=()=>[],save=()=>{},request=requestJson,now=Date.now,radar=new RainRadar({now}),defaultPlaces=[]}={}){Object.assign(this,{load,save,request,now,radar});this.defaultPlaces=locations(defaultPlaces);this.cache=new Map();this.pending=new Map();this.searches=new Map();}
 list(){return locations(this.load()||[]);}
 availablePlaces(){
  const places=new Map(this.defaultPlaces.map(place=>[place.id,place]));
  for(const place of this.list())places.set(place.id,place);
  return [...places.values()];
 }
 async homeLocation({latitude,longitude,timeZone}){
  if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||
   (latitude===0&&longitude===0))return null;
  const radar=timeZone==='Europe/Amsterdam'&&latitude>=50.7&&latitude<=53.6&&longitude>=3.2&&longitude<=7.3;
  let name;
  if(radar){
   try{
    const url=new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/reverse');
    url.search=new URLSearchParams({lat:latitude.toFixed(3),lon:longitude.toFixed(3),
     type:'woonplaats',fl:'woonplaatsnaam',rows:'1'}).toString();
    name=(await this.request(url)).response?.docs?.[0]?.woonplaatsnaam;
   }catch{ /* The default location can be used without a place name. */ }
  }
  return {latitude,longitude,timeZone,name:typeof name==='string'?name:undefined,radar};
 }
 async search(query,provider){
  const name=String(query||'').trim();if(name.length<2||name.length>80)throw new Error('Enter at least two letters of a place name.');
  const countries=provider==='dwd-bright-sky'?['DE']:provider==='met-norway'?['NO','SE','FI','DK']:[];
  const key=countries.join(',')+':'+name.toLocaleLowerCase(),cached=this.searches.get(key);if(cached&&this.now()-cached.at<86400000)return cached.results;
  const params=new URLSearchParams({name,count:countries.length>1?'30':'10',language:'en',format:'json'});
  if(countries.length===1)params.set('countryCode',countries[0]);
  const url=new URL('https://geocoding-api.open-meteo.com/v1/search');url.search=params.toString();
  const data=await this.request(url),results=(data.results||[]).filter(raw=>!countries.length||countries.includes(raw.country_code)).slice(0,10).flatMap(raw=>{try{return [location(raw)];}catch{return [];}});
  while(this.searches.size>=50)this.searches.delete(this.searches.keys().next().value);
  this.searches.set(key,{at:this.now(),results});return results;
 }
 async select(input,{validate=true}={}){
  const place=location(input);
  const before=this.list();
  if(!before.some(p=>p.id===place.id)&&before.length>=8)throw new Error('Maximum eight saved weather places.');
  if(validate){
   if(place.provider)await this.radar.refresh(place,true);
   else {
    await this.refresh(place,true);
    if(!this.cache.get(place.id)?.data)throw new Error('No forecast available for this place.');
   }
  }
  const saved=this.list(),index=saved.findIndex(p=>p.id===place.id);
  if(index<0&&saved.length>=8)throw new Error('Maximum eight saved weather places.');
  if(index<0)saved.push(place);else saved[index]=place;
  this.save(saved);
  return {sourceId:place.id,device:this.device(place)};
 }
 async refresh(place,strict=false){
  const cached=this.cache.get(place.id),now=this.now();
  if(cached&&now<cached.retryAt&&(!strict||!cached.error))return;
  if(this.pending.has(place.id))return this.pending.get(place.id);
  const job=(async()=>{
   try{
    const url=new URL('https://api.open-meteo.com/v1/forecast');url.search=new URLSearchParams({latitude:String(place.latitude),longitude:String(place.longitude),timezone:place.timeZone,forecast_days:'7',wind_speed_unit:'kmh',current:'temperature_2m,weather_code,relative_humidity_2m,shortwave_radiation',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max,precipitation_sum',hourly:'temperature_2m,weather_code,precipitation_probability'}).toString();
    const data=await this.request(url);
    if(!Array.isArray(data?.daily?.time)||!data.daily.time.includes(localDate(now,place.timeZone)))throw new Error('No forecast available for this place.');
    this.cache.set(place.id,{data,at:now,retryAt:now+TTL,error:null});
   }catch(error){this.cache.set(place.id,{data:cached?.data,at:cached?.at??0,retryAt:now+60000,error:error.message});if(strict)throw error;}
  })();this.pending.set(place.id,job);try{await job;}finally{this.pending.delete(place.id);}
 }
 device(place){if(place.provider)return this.radar.device(place);const cached=this.cache.get(place.id),data=cached&&this.now()-cached.at<MAX_STALE?cached.data:null;return {id:place.id,name:[place.name,[place.region,place.country].filter(Boolean).join(', ')].filter(Boolean).join(' · '),driverId:'open-meteo:forecast',zone:null,weather:{provider:'Open-Meteo',place,updatedAt:cached?.at||null,error:cached?.error||null},capabilities:capabilities(data,place,this.now())};}
 async catalogue(){await Promise.all(this.list().filter(p=>!p.provider).map(p=>this.refresh(p)));return this.availablePlaces().map(p=>this.device(p));}
 async readSources(sources){const ids=new Set(sources.map(s=>s.split('|')[0])),places=this.availablePlaces().filter(p=>ids.has(p.id));await Promise.all(places.map(p=>p.provider?this.radar.refresh(p):this.refresh(p)));return new Map(places.flatMap(p=>this.device(p).capabilities.map(c=>[p.id+'|'+c.id,c])));}
}
OpenMeteo.isSource=source=>typeof source==='string'&&(source.startsWith(PREFIX)||radarPrefixes.some(prefix=>source.startsWith(prefix)));
Object.assign(OpenMeteo,{location,locations,condition,capabilities,requestJson,beaufort});
module.exports=OpenMeteo;
