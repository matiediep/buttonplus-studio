'use strict';

const HOUR=3600000,WINDOW=24*HOUR,REFRESH=300000;
const alphabet='0123456789abcdefghijklmnopqrstuvwxyz';

function summarize(rows,now){
 const start=now-WINDOW;
 const hours=Array.from({length:24},()=>({sum:0,count:0}));
 for(const row of rows){
  const at=Date.parse(row?.t),value=row?.v;
  if(!Number.isFinite(at)||at<start||at>now||!Number.isFinite(value))continue;
  const hour=hours[Math.min(23,Math.floor((at-start)/HOUR))];
  hour.sum+=value;
  hour.count++;
 }
 const values=hours.map(({sum,count})=>count?sum/count:null);
 const present=values.filter(value=>value!==null);
 if(present.length===0)return {series:'-'.repeat(24),min:null,max:null};
 const min=Math.min(...present),max=Math.max(...present);
 const series=values.map(value=>value===null?'-':alphabet[max===min?18:1+Math.round((value-min)/(max-min)*34)]).join('');
 return {series,min,max};
}

class WeatherHistory {
 constructor({read,now=Date.now}){
  Object.assign(this,{read,now});
  this.cache=new Map();
 }
 series(device,capability){
  const key=device+'|'+capability;
  const at=this.now(),cached=this.cache.get(key);
  if(cached&&at<cached.expires)return cached.result;
  const result=Promise.resolve().then(()=>this.read(device,capability)).then(data=>summarize(data?.values||[],at))
   .catch(()=>summarize([],at));
  if(this.cache.size>=128)this.cache.delete(this.cache.keys().next().value);
  this.cache.set(key,{expires:at+REFRESH,result});
  return result;
 }
 async readSources(sources){
  const fields=await Promise.all(sources.map(async source=>{
   const [,device,id,field,capability]=/^studio-weather-history:([0-9a-f-]{36})\|((series|min|max)~(measure_(?:temperature|wind_strength)(?:\.[\w.-]+)?|current_temp))$/i.exec(source)||[];
   if(!device)return null;
   const result=await this.series(device,capability);
   return [source,{id,type:field==='series'?'string':'number',getable:true,setable:false,value:result[field]}];
  }));
  return new Map(fields.filter(Boolean));
 }
}

WeatherHistory.summarize=summarize;
module.exports=WeatherHistory;
