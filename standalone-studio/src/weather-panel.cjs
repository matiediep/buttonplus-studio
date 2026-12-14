'use strict';
const Weather=require('../vendor/studio/settings/weather-templates');
const Display=require('../vendor/studio/settings/display-model');
const {encodeClock,DEFAULT_SERVER}=require('../vendor/studio/lib/native/panel-clock');

const days=['today','tomorrow','day_after_tomorrow','day4','day5'];
const forecast=['humidity','gr_sun','current_temp','image','timestamp','range_low','range_middle','range_high',
 ...days.map((_,i)=>'range_chart_'+i),
 ...days.flatMap(day=>['image','max_temp','min_temp','precipitation','uv_index','wind_force','precipitation_amount'].map(key=>'expected_'+day+'_'+key)),
 ...Weather.dayparts.flatMap(hour=>['image','temp','rain'].map(key=>Weather.partKey(hour,key)))];
const radar=['wet','next_shower','chart_series','chart_max','chart_mid','chart_time_0','chart_time_30','chart_time_60','chart_time_90','chart_time_120',
 'next_rain','minutes','until','sum_30','sum_60','sum_120',...Array.from({length:8},(_,i)=>'band_'+i)];

// Encode localized labels once, leaving room for a trailing NUL.
function label(text,size=24){
 if(Buffer.byteLength(text)>=size||/[\x00-\x1f\x7f]/.test(text))throw Error('Invalid weather label');
 const out=Buffer.alloc(size);out.write(text);return out;
}

// Map standard scalar, icon and graph bindings to the panel format.
function binding(row,index){
 const item=row.item||{},format=item.valueFormat||'';
 const day=/^weather-day-([0-4])-(short|long|relative)$/.exec(format);
 if(row.id>255||!row.id||row.trendChart||row.measurement||row.valueMedia&&!row.source.endsWith('|wet')||
    (format&&format!=='raw'&&!day))return null;
 const suffix=item.hideUnit?'':Display.unitSuffix(Display.unit(item));
 if(Buffer.byteLength(suffix)>=12)return null;
 const style=day?1+Number(day[1])+5*['short','long','relative'].indexOf(day[2]):0;
 return Buffer.concat([Buffer.of(row.id,index,Math.min(3,Number(item.rounding??1)),style),label(suffix,12)]);
}

// Send only coordinates, validated zone names, localized strings and value routes.
// Provider hosts and paths are fixed in the firmware.
function weatherRecord(values,places,settings){
 const groups=[],local=[];
 let count=0;
 for(const place of places){
  const rain=place.provider==='buienradar-gps';
  if(place.provider&&!rain)continue;
  const rows=[],zone=place.timeZone;
  let wet;
  for(const row of values){
   const [id,field]=row.source.split('|');
   if(id!==place.id)continue;
   const index=(rain?radar:forecast).indexOf(field);
   if(index<0)continue;
   const spec=binding(row,index);if(!spec)continue;
   if(field==='wet')wet=row.valueMedia?.text;
   rows.push(spec);local.push(row);
  }
  if(!rows.length)continue;
  count++;
  if(!/^[a-zA-Z0-9_+/-]{1,63}$/.test(zone)||!Number.isFinite(place.latitude)||!Number.isFinite(place.longitude)||
    Math.abs(place.latitude)>90||Math.abs(place.longitude)>180||rows.length>255)throw Error('Invalid panel weather location');
  const head=Buffer.alloc(10);
  head[0]=Number(rain);head[1]=rows.length;
  head.writeInt32LE(Math.round(place.latitude*(rain?100:10000)),2);
  head.writeInt32LE(Math.round(place.longitude*(rain?100:10000)),6);
  groups.push(head,label(zone,64));
  if(rain){
   for(const name of ['rain','soon','dry'])groups.push(label(wet?.choices.find(([key])=>key===name)?.[1]||name,48));
   // Raintext uses Amsterdam time even when the display is in another zone.
   for(const timeZone of ['Europe/Amsterdam',zone]){
    const clock=encodeClock({timeZone,langCode:'en',ntpServer:DEFAULT_SERVER},[]);
    groups.push(Buffer.of(clock[2]),clock.subarray(6,8),clock.subarray(11+clock[1]));
   }
  }
  groups.push(...rows);
 }
 if(!local.length)return null;
 const labels=[];
 for(const style of ['short','long','relative']){
  for(let i=0;i<(style==='relative'?2:7);i++)
   labels.push(label(Weather.dayLabel(new Date(Date.UTC(2023,0,1,12)),i,style,{...settings,timeZone:'UTC'})));
 }
 if(count>8)throw Error('Too many panel weather locations');
 const data=Buffer.concat([Buffer.of(1,count),...labels,...groups]);
 const header=Buffer.alloc(7);header[0]=27;header.writeUInt32LE(data.length,3);
 for(const row of local)row.panelLocal='weather';
 return Buffer.concat([header,data]);
}
module.exports={weatherRecord};
