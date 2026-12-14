/* Shared rain-series quantisation and browser rendering. Live series fit one value packet. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.RainChart=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const alphabet='0123456789abcdefghijklmnopqrstuvwxyz',count=24,step=300000;
 function levels(series){return typeof series==='string'&&/^[0-9a-z-]{24}$/.test(series)?[...series].map(c=>c==='-'?null:alphabet.indexOf(c)):Array(count).fill(null);}
 function readings(points,now,timeZone='UTC',clock){
  const start=Math.floor(now/step)*step;
  const rates=Array.from({length:count},(_,i)=>{
   const p=points.find(([at,rate])=>at>=start+i*step&&at<start+(i+1)*step&&Number.isFinite(rate)&&rate>=0);
   return p ? p[1] : null;
  });
  const highest=Math.max(0,...rates.filter(n=>n!==null));
  const max=[1,2,5,10,20,50,100,200,500,1000,10000,100000].find(n=>n>=highest)||Math.ceil(highest);
  const present=rates.some(n=>n!==null);
  const result={chart_series:rates.map(rate=>rate===null?'-':alphabet[rate===0?0:Math.max(1,Math.min(35,Math.round(rate/max*35)))]).join(''),chart_max:present?max:null,chart_mid:present?max/2:null};
  const format=clock??new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  for(const minutes of [0,30,60,90,120])result['chart_time_'+minutes]=format.format(start+minutes*60000);
  return result;
 }
 function svg(series,trend=false){
  const bars=levels(series).map((level,i)=>level===null?`<path d="M${i*12+3} 112l6 -6m-6 0l6 6" stroke="#8a9caa"/>`:level>0?`<rect x="${i*12+1}" y="${112-level*110/35}" width="10" height="${level*110/35}" fill="currentColor"/>`:'').join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 288 114" width="100%" height="100%" style="display:block" preserveAspectRatio="none" aria-label="${trend?'Trend':'Rain intensity'}"><path d="M0 2H288M0 57H288M0 112H288" stroke="#2c4252" fill="none"/>${bars}</svg>`;
 }
 function rangeSvg(series,warm){
  const match=typeof series==='string'&&/^r(\d{4})(\d{4})$/.exec(series);
  const low=Number(match?.[1]),high=Number(match?.[2]);
  const color=/^#[a-f0-9]{6}$/i.test(warm)?warm:'#F5BC78';
  const id='weather-range-'+color.slice(1);
  const fill=high>=low&&high<=1000?`<rect x="${Math.min(998,low)}" y="1" width="${Math.max(2,high-low)}" height="6" rx="5" fill="url(#${id})"/>`:'';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 8" width="100%" height="100%" style="display:block" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x2="1000"><stop stop-color="#8BBCDF"/><stop offset="1" stop-color="${color}"/></linearGradient></defs><rect y="1" width="1000" height="6" rx="5" fill="#2B3D49"/>${fill}</svg>`;
 }
 const barAlphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-';
 function dayBars(series){
  if(typeof series!=='string'||!(/^[0-9A-Za-z_-][0-9A-Za-z_.-]{92,100}$/.test(series))||
    ![93,97,101].includes(series.length))return null;
  return {zero:barAlphabet.indexOf(series[0]),bars:[...series.slice(1)].map(char=>barAlphabet.indexOf(char))};
 }
 function daySvg(series){
  const data=dayBars(series);
  if(!data)return '';
  const y=level=>1+(63-level)*2;
  const bars=data.bars.map((level,index)=>{
   const x=index*276/data.bars.length;
   const width=Math.max(1,276/data.bars.length-1);
   if(level<0)return `<rect x="${x}" y="${y(data.zero)}" width="${width}" height="1" fill="#8297a5"/>`;
   const height=Math.abs(y(level)-y(data.zero));
   return height?`<rect x="${x}" y="${Math.min(y(level),y(data.zero))}" width="${width}" height="${height}" fill="${level<data.zero?'#ffb389':'currentColor'}"/>`:'';
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 276 128" width="100%" height="100%" style="display:block" preserveAspectRatio="none" aria-hidden="true"><path d="M0 1H276M0 ${y(data.zero)}H276M0 127H276" stroke="#2c4252" fill="none"/>${bars}</svg>`;
 }
 function dayMarkerSvg(value,width){
  if(typeof value!=='string'||!/^\d{1,4}$/.test(value)||Number(value)>1000)return '';
  const x=Math.round(Number(value)*(width-1)/1000);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 1" width="100%" height="100%" style="display:block" preserveAspectRatio="none" aria-hidden="true"><rect x="${x}" width="1" height="1" fill="currentColor"/></svg>`;
 }
 return {readings,levels,svg,rangeSvg,daySvg,dayBars,dayMarkerSvg,barAlphabet};

});
