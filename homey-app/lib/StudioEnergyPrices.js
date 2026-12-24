'use strict';
const {formatter}=require('../settings/weather-templates');

const {barAlphabet}=require('../settings/rain-chart');
const {priceId,isPriceSource,priceTemplateId,validEnergyPriceAmount,energyPriceTariff,energyPriceTitle}=require('../settings/device-pages');
const StudioLanguage=require('../settings/studio-language');
const quarter=900000;
const refresh=5*60*1000;

function localDate(now,timeZone) {
  return formatter('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}

function slots(report) {
  const start=Date.parse(report?.periodStart), end=Date.parse(report?.periodEnd);
  const count=(end-start)/quarter;
  if(report?.interval!==15||report.priceUnit!=='EUR'||report.measureUnit!=='kWh'||
      ![92,96,100].includes(count)||!Array.isArray(report.pricesPerInterval))return null;
  const prices=Array(count).fill(null);
  for(const row of report.pricesPerInterval) {
    const index=(Date.parse(row?.periodStart)-start)/quarter;
    if(Number.isInteger(index)&&index>=0&&index<count&&Number.isFinite(row.value))
      prices[index]=row.value*100;
  }
  return prices.some(Number.isFinite)?{start,prices}:null;
}

function readings(dates,reports,{timeZone,langCode},now,{offset=0,factor=1,consumer=false}={}) {
  const days=reports.map(slots);
  const axisLabel=value=>String(Math.round(value*10)/10);
  const date=formatter(langCode,{timeZone:'UTC',day:'numeric',month:'long'});
  const clock=formatter('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const priceFormat=new Intl.NumberFormat(langCode,{maximumFractionDigits:1,useGrouping:false});
  const caps=[];
  const add=(day,key,value)=>caps.push({id:day+'_'+key,value,type:'string',getable:true,units:''});
  days.forEach((day,index)=>{
    const prices=day?.prices.map(price=>price===null?null:price*factor+offset)??[];
    const available=day?prices.filter(Number.isFinite):[0];
    const minimum=Math.min(...available);
    const maximum=Math.max(...available);
    const low=minimum-5;
    const high=maximum+5;
    const range=high-low;
    const midpoint=minimum+(maximum-minimum)/2;
    const step=range/3;
    const level=price=>barAlphabet[Math.max(0,Math.min(63,Math.round(((price-midpoint)/range+.5)*63)))];
    const id=index?'tomorrow':'today';
    add(id,'title',StudioLanguage.text(energyPriceTitle(consumer),langCode)+' · ct/kWh');
    add(id,'date',date.format(Date.parse(dates[index])));
    add(id,'bars',day?level(0)+prices.map(price=>price===null?'.':level(price)).join(''):null);
    add(id,'high',day?axisLabel(high):null);
    add(id,'tick2',day?axisLabel(low+2*step):null);
    add(id,'tick1',day?axisLabel(low+step):null);
    add(id,'low',day?axisLabel(low):null);
    add(id,'status',day?' ':({nl:'Prijzen nog niet beschikbaar',fr:'Prix encore indisponibles'}[langCode]||'Prices not yet available'));
    if(index===0){
      const minute=day?Math.floor((now-day.start)/60000):-1;
      const duration=day?day.prices.length*15:0;
      const current=minute>=0&&minute<duration;
      const price=current?prices[Math.floor(minute/15)]:null;
      add(id,'position',current?String(Math.round(minute*1000/duration)):null);
      add(id,'current',current?`${clock.format(now)} · ${price===null?'—':priceFormat.format(Number(axisLabel(price)))+' ct/kWh'}`:' ');
    }
    for(let tick=0;tick<5;tick++)
      add(id,'time'+tick,tick===4?'24:00':day?clock.format(day.start+Math.floor(day.prices.length*tick/4)*quarter):null);
  });
  return caps;
}

class StudioEnergyPrices {
  constructor(read) {
    this.read=read;
    this.cache=new Map();
  }
  async dailyReports(settings,now=Date.now()) {
    const today=localDate(now,settings.timeZone);
    const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
    const dates=[today,tomorrow];
    for(const date of this.cache.keys())if(!dates.includes(date))this.cache.delete(date);
    const reports=await Promise.all(dates.map(date=>{
      let item=this.cache.get(date);
      if(!item||!item.pending&&now-item.at>=refresh) {
        const previous=item?.data;
        item={at:now,pending:true,data:previous};
        const entry=item;
        entry.result=Promise.resolve().then(()=>this.read(date)).then(data=>{
          if(slots(data))entry.data=data;
          return entry.data;
        }).catch(()=>entry.data).finally(()=>{entry.pending=false;});
        this.cache.set(date,entry);
      }
      return item.result;
    }));
    return {dates,reports};
  }
  async capabilities(settings,now=Date.now()) {
    const {dates,reports}=await this.dailyReports(settings,now);
    return readings(dates,reports,settings,now);
  }
  async readSources(sources,settings,now=Date.now(),getTemplate=()=>undefined) {
    const {dates,reports}=await this.dailyReports(settings,now);
    const byTariff=new Map();
    const output=new Map();
    for(const source of sources) {
      if(!isPriceSource(source))continue;
      const identifier=source.slice(priceId.length+1);
      const [field,suffix,...extra]=identifier.split('@');
      if(extra.length)continue;
      const templateId=priceTemplateId(source);
      const template=templateId&&getTemplate(templateId);
      if(templateId&&!template)continue;
      const [rawOffset,rawFactor]=suffix?.split('~')??[];
      const offset=rawOffset===undefined?0:Number(rawOffset);
      const factor=rawFactor===undefined?1:Number(rawFactor);
      if(!template&&suffix!==undefined&&suffix!==(rawFactor===undefined?String(offset):offset+'~'+factor))continue;
      const tariff=template?energyPriceTariff(template):{offset,factor,consumer:offset!==0||rawFactor!==undefined};
      if(!validEnergyPriceAmount(tariff.offset)||!Number.isFinite(tariff.factor)||tariff.factor<1||tariff.factor>2)continue;
      const key=JSON.stringify(tariff);
      if(!byTariff.has(key))byTariff.set(key,
        new Map(readings(dates,reports,settings,now,tariff).map(cap=>[cap.id,cap])));
      const cap=byTariff.get(key).get(field);
      if(cap)output.set(source,{...cap,id:identifier});
    }
    return output;
  }
}

module.exports=StudioEnergyPrices;
