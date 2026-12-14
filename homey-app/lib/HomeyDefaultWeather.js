'use strict';

const {homeyDefaultId,condition,formatter}=require('../settings/weather-templates');

const refreshMs=60_000;
const staleMs=60*60_000;
const offsets=['today','tomorrow','day_after_tomorrow','day4','day5'];
const skyIcons={
 clear:'zonnig',clear_night:'helderenacht',sun:'zonnig',clouds_heavy:'zwaarbewolkt',
 clouds_medium:'halfbewolkt',clouds_light:'lichtbewolkt',clouds:'bewolkt',
 rain:'regen',rain_heavy:'buien',drizzle:'motregen',thunderstorm:'onweer',fog:'mist',snow:'sneeuw',hail:'hagel',
};

function sky(item){
 const icon=item?.iconId;
 if(icon==='clear_night')return skyIcons[icon];
 const key=typeof icon==='string'?icon.replace(/_(day|night)$/,''):'';
 return skyIcons[key]||skyIcons[key.split('_')[0]]||condition(item?.state);
}

class HomeyDefaultWeather {
 constructor({read,timeZone,now=Date.now}){
  Object.assign(this,{read,timeZone,now});
  this.updated=0;
  this.nextRead=0;
  this.device=null;
  this.capabilities=new Map();
 }
 async refresh(){
  if(this.pending)return this.pending;
  if(this.now()<this.nextRead)return;
  this.nextRead=this.now()+refreshMs;
  this.pending=Promise.resolve().then(this.read).then(data=>{
   if(!data||typeof data!=='object')return;
   const at=Date.parse(data.when);
   if(!Number.isFinite(at)||this.now()-at>staleMs||at-this.now()>refreshMs)return;
   const timeZone=this.timeZone();
   const byDay=formatter('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
   const today=byDay.format(at);
   const forecasts=new Map((Array.isArray(data.forecast)?data.forecast:[])
    .filter(day=>Number.isFinite(day?.time)&&Math.abs(day.time*1000-at)<14*86400_000)
    .map(day=>[byDay.format(day.time*1000),day]));
   const caps=[];
   const set=(id,value,units='')=>{
    const type=typeof value;
    if(type==='number'&&Number.isFinite(value)||type==='string'&&value&&value!=='unknown')
     caps.push({id,title:id,type,units,getable:true,setable:false,value});
   };
   set('timestamp',Math.floor(at/1000));
   set('current_temp',data.temperatureCelsius??(data.temperatureUnits==='°C'?data.temperature:null),'°C');
   set('image',sky(data));
   if(typeof data.humidity==='number'&&data.humidity>=0&&data.humidity<=1)set('humidity',Math.round(data.humidity*100),'%');
   const [year,month,date]=today.split('-').map(Number);
   offsets.forEach((offset,index)=>{
    const key=new Date(Date.UTC(year,month-1,date+index)).toISOString().slice(0,10);
    const day=forecasts.get(key)||(index===0?data:null);
    if(!day)return;
    set(`expected_${offset}_image`,sky(day));
    set(`expected_${offset}_max_temp`,day.temperatureMax,'°C');
    set(`expected_${offset}_min_temp`,day.temperatureMin,'°C');
   });
   if(caps.length<=1)return;
   const place=typeof data.city==='string'?data.city.trim().slice(0,120):'';
   for(const cap of caps)this.capabilities.set(cap.id,cap);
   this.updated=at;
   this.device={id:homeyDefaultId,name:place||'Homey',driverId:'homey-weather:default',zone:null,
    weather:{origin:'homey',updatedAt:at,place:{name:place,timeZone}},capabilities:caps};
  }).catch(()=>{}).finally(()=>{this.pending=null;});
  return this.pending;
 }
 async catalogue(){
  await this.refresh();
  return this.device&&this.now()-this.updated<=staleMs?[this.device]:[];
 }
 async readSources(sources){
  const [device]=await this.catalogue();
  const caps=new Map(device?.capabilities.map(cap=>[cap.id,cap]));
  return new Map(sources.flatMap(source=>{
   if(!source.startsWith(homeyDefaultId+'|'))return [];
   const id=source.slice(homeyDefaultId.length+1);
   const previous=this.capabilities.get(id);
   return previous?[[source,caps.get(id)||{...previous,value:null}]]:[];
  }));
 }
}

module.exports=HomeyDefaultWeather;
