'use strict';
const {formatter}=require('../settings/weather-templates');
const Car=require('../settings/car-template');

/** Resolve fractional charge limits, proximity and the next local charging deadline without polling the vehicle. */
module.exports=function carReading(source,read,homey,now=new Date()){
  const dependencies=Car.dependencies(source);
  if(!dependencies)return null;
  const [a,b,c]=dependencies.map(key=>read(key)?.value);
  const id=source.split('|')[1];
  if(id.startsWith('goal:')){
    const value=Number.isFinite(a)&&a>=0&&a<=1?Math.round(a*100):null;
    return {id,type:'number',units:'%',getable:true,value};
  }
  if(id.startsWith('home:')){
    let value=null;
    try{
      const lat=homey.geolocation.getLatitude(),lon=homey.geolocation.getLongitude();
      if([lat,lon,a,b].every(Number.isFinite)&&Math.abs(a)<=90&&Math.abs(b)<=180&&(a||b)){
        const dx=(b-lon)*Math.cos(lat*Math.PI/180);
        value=Math.hypot(a-lat,dx)*111195<=150;
      }
    }catch{ /* Missing location permission leaves this status unknown. */ }
    return {id,type:'boolean',getable:true,value};
  }
  const time=typeof a==='string'&&/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(a);
  let value=null;
  if(time&&b===true&&c===true){
    const timeZone=homey.clock?.getTimezone?.();
    if(timeZone){
      const local=formatter('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
      const [h,m]=local.split(':').map(Number);
      value=(Number(time[1])*60+Number(time[2])-h*60-m+1440)%1440;
    }
  }
  return {id,type:'number',units:'min',getable:true,value};
};
