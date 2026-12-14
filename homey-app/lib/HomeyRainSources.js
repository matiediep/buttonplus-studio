'use strict';
const Radar=require('./RainRadar');
const ID='studio-homey-buienalarm',APP='com.cyclone-software.buienalarm',MINUTE=60000;

function points(data,now){
 if(!data||!Number.isFinite(data.unix_timestamp)||!Array.isArray(data.rainData)||!data.rainData.length||data.rainData.length>25)
  throw Error('Buienalarm levert nog geen bruikbare regenreeks.');
 const start=data.unix_timestamp*1000;
 if(start>now+5*MINUTE||now-start>30*MINUTE)throw Error('De Buienalarm-gegevens zijn verouderd.');
 return data.rainData.map((rate,index)=>{
  if(rate!==null&&(typeof rate!=='number'||!Number.isFinite(rate)||rate<0||rate>100000))throw Error('De Buienalarm-regenreeks is ongeldig.');
  return [start+index*5*MINUTE,rate];
 }).filter(([,rate])=>rate!==null);
}

class HomeyRainSources {
 constructor({getApp,now=Date.now,timeZone=()=> 'Europe/Amsterdam',placeName=()=> 'Homey location',timeoutMs=5000}){
  Object.assign(this,{getApp,now,timeZone,placeName,timeoutMs});this.nextRead=0;this.present=false;
 }
 async refresh(){
  if(this.pending)return this.pending;
  if(this.now()<this.nextRead)return;
  this.nextRead=this.now()+MINUTE;
  this.pending=(async()=>{
   let timer,active=true;
   try{
    await Promise.race([(async()=>{
     const app=await this.getApp(APP);
     if(!active)return;
     if(!app){this.present=false;this.data=null;return;}
     this.present=true;
     if(app.enabled===false||app.crashed)throw Error('Buienalarm is niet beschikbaar op Homey.');
     // This is the same read-only endpoint used by the installed app's settings UI.
     const raw=await app.get({path:'/getRainData'});
     if(!active)return;
     const series=points(raw,this.now());
     this.data={points:series,start:raw.unix_timestamp*1000,at:this.now()};this.error=null;
    })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Buienalarm op Homey reageert niet.')),this.timeoutMs);})]);
   }catch(error){
    if(error.statusCode===404||error.status===404){this.present=false;this.data=null;}
    this.error='Buienalarm-gegevens zijn tijdelijk niet beschikbaar.';
   }finally{active=false;clearTimeout(timer);}
  })().finally(()=>{this.pending=null;});
  return this.pending;
 }
 device(){
  const fresh=this.present&&this.data&&this.now()-this.data.start<=30*MINUTE&&this.now()-this.data.at<=30*MINUTE;
  const data=fresh?Radar.readings(this.data.points,this.now(),this.timeZone()):{};
  return {id:ID,name:this.placeName(),driverId:'homey:app:'+APP+':forecast',zone:null,
   weather:{provider:'Buienalarm',origin:'homey',updatedAt:fresh?this.data.at:null,error:this.error||null,place:{name:this.placeName(),timeZone:this.timeZone()}},
   capabilities:Radar.capabilities(data)};
 }
 async catalogue(){await this.refresh();return this.present&&this.data&&this.now()-this.data.start<=30*MINUTE?[this.device()]:[];}
 async readSources(sources){
  if(!sources.some(source=>source.startsWith(ID+'|')))return new Map();
  await this.refresh();return new Map(this.device().capabilities.map(cap=>[ID+'|'+cap.id,cap]));
 }
}
Object.assign(HomeyRainSources,{APP,ID,points});
module.exports=HomeyRainSources;
