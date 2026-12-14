/* Read-only Homey clock and panel identity sources, shared with the editor. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./display-model'),require('./weather-templates'));
 else root.SystemValues=factory(root.DisplayModel,root.WeatherTemplates);
})(typeof globalThis!=='undefined'?globalThis:this,function(DisplayModel,WeatherTemplates){
 'use strict';
 const id='studio-system';
 const temperatureOffsetLimits={min:-30,max:30,step:0.1};
 const newPanelTemperatureOffset=-1;
 const validTemperatureOffset=value=>Number.isFinite(value)&&value>=temperatureOffsetLimits.min&&
  value<=temperatureOffsetLimits.max&&Math.abs(value*10-Math.round(value*10))<1e-9;
 const temperatureOffset=value=>validTemperatureOffset(value)?value:0;
 const correctTemperature=(value,offset)=>Number.isFinite(value)
  ?(Math.round(value*100)+Math.round(temperatureOffset(offset)*10)*10)/100:value;
 const kib=n=>Math.round(n/1024);
 const mib=n=>(n/1048576).toFixed(2);
 const valid=(...values)=>values.every(n=>Number.isFinite(n)&&n>=0);
 const pair=(free,total,convert,unit)=>valid(free,total)&&total>0
  ? `${convert(free)} / ${convert(total)} ${unit}` : '—';
 const diagnostics = [
  ['panel_cpu0','CPU 0',d=>valid(d.cpu0Percent)?`${d.cpu0Percent}%`:'—'],
  ['panel_cpu1','CPU 1',d=>valid(d.cpu1Percent)?`${d.cpu1Percent}%`:'—'],
  ['panel_ram','Intern RAM vrij',(d)=>pair(d.freeInternalBytes,d.totalInternalBytes,kib,'KiB')],
  ['panel_psram','PSRAM vrij',(d)=>pair(d.freePsramBytes,d.totalPsramBytes,mib,'MiB')],
  ['panel_flash','Flash oningedeeld',d=>pair(d.unassignedFlashBytes,d.flashBytes,mib,'MiB')],
  ['panel_slot_free','Firmware-slot vrij',d=>pair(d.freeAppBytes??d.freeApp1Bytes,d.appBytes??d.app1Bytes,kib,'KiB')],
  ['panel_icache','Instructiecache',d=>valid(d.instructionCacheBytes)?`${kib(d.instructionCacheBytes)} KiB`:'—'],
  ['panel_dcache','Datacache',d=>valid(d.dataCacheBytes)?`${kib(d.dataCacheBytes)} KiB`:'—'],
  ['panel_lux','Omgevingslicht',d=>valid(d.lux)?`${d.lux} lx`:'—'],
  ['panel_temperature','Paneeltemperatuur',(d,format)=>panelTemperatureText(correctTemperature(d.temperatureC,d.temperatureOffset),format.langCode)],
  ['panel_firmware','Firmware',d=>d.firmware?(d.slot?`${d.firmware} · ${d.slot}`:d.firmware):'—'],
  ['panel_mac','MAC-adres',d=>d.mac||'—'],
 ];
 const dateParts = [
  ['date-short','Datum met cijfers',{day:'2-digit',month:'2-digit',year:'2-digit'}],
  ['date-named','Datum met maandnaam',{day:'numeric',month:'long'}],
  ['date-weekday','Weekdag',{weekday:'long'}],
  ['date-day','Dag van de maand',{day:'numeric'}],
  ['date-month','Maandnaam',{month:'long'}],
  ['date-year','Jaartal',{year:'numeric'}],
 ];
 const clockLineFormats={
  date:[['date-line-compact','26-11'],['date-line-full','26-11-2026'],['date-line-short-month','26-NOV'],['date-line-long-month','26 November']],
  time:[['time-line-24','08:05'],['time-line-compact','8:05']],
 };
 const clockLineIds=Object.values(clockLineFormats).flatMap(formats=>formats.map(([id])=>id));
 const weatherDays=Array.from({length:5},(_,offset)=>['short','long','relative'].map(style=>({id:`weather-day-${offset}-${style}`,offset,style}))).flat();
 const clockSources = new Set(['time','date',...clockLineIds,...dateParts.map(([part])=>part),...weatherDays.map(day=>day.id)].map(part=>id+'|'+part));
 const isClockSource = source => clockSources.has(source);
 const isPanelTimeSource = source => isClockSource(source)&&!source.startsWith(id+'|weather-day-');
 const prefix=id+'|';
 function selectedIds(bindings,sources){
  const ids=new Set();
  for(const {source} of bindings)if(typeof source==='string'&&source.startsWith(prefix)&&(!sources||sources.has(source)))ids.add(source.slice(prefix.length));
  return ids;
 }
 function panelTemperatureText(value,language){
  if(!Number.isFinite(value))return '—';
  const text=value.toLocaleString(['nl','fr'].includes(language)?language:'en',{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:false});
  return text+' °C';
 }
 function capabilities(settings,ip,now=new Date(),panel={},selected){
  const format=settings||{langCode:'en',timeZone:'UTC',dateFormat:'2-digit',monthFormat:'short',yearFormat:'numeric',weekdayFormat:'long',timeFormat:'T24'};
  const values=[];
  const add=(id,title,value)=>values.push({id,title,value,type:'string',getable:true,setable:false,units:''});
  const wants=id=>!selected||selected.has(id);
  const date=options=>WeatherTemplates.formatter(format.langCode,{...options,timeZone:format.timeZone}).format(now);
  if(wants('date'))add('date','Datum',date(DisplayModel.dateTimeOptions(format)));
  if(wants('time'))add('time','Tijd',date(DisplayModel.dateTimeOptions(format,true)));
  for(const [id,title,options] of dateParts)if(wants(id))add(id,title,date(options));
  const parts=(locale,options)=>Object.fromEntries(WeatherTemplates.formatter(locale,{...options,timeZone:format.timeZone})
   .formatToParts(now).map(({type,value})=>[type,value]));
  if(clockLineFormats.date.some(([id])=>wants(id))){
   const {day,month,year}=parts('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'});
   if(wants('date-line-compact'))add('date-line-compact','26-11',`${day}-${month}`);
   if(wants('date-line-full'))add('date-line-full','26-11-2026',`${day}-${month}-${year}`);
   if(wants('date-line-short-month')){
    const name=parts(format.langCode,{month:'short'}).month.replace(/\.$/,'');
    add('date-line-short-month','26-NOV',`${day}-${name.toLocaleUpperCase(format.langCode)}`);
   }
   if(wants('date-line-long-month')){
    const name=parts(format.langCode,{month:'long'}).month;
    add('date-line-long-month','26 November',`${Number(day)} ${name[0].toLocaleUpperCase(format.langCode)}${name.slice(1)}`);
   }
  }
  if(clockLineFormats.time.some(([id])=>wants(id))){
   const {hour,minute}=parts('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
   if(wants('time-line-24'))add('time-line-24','08:05',`${hour}:${minute}`);
   if(wants('time-line-compact'))add('time-line-compact','8:05',`${Number(hour)}:${minute}`);
  }
  for(const day of weatherDays)if(wants(day.id))
   add(day.id,day.style==='short'?'Weekdag +'+day.offset:'Dag +'+day.offset,WeatherTemplates.dayLabel(now,day.offset,day.style,format));
  if(wants('time_zone'))add('time_zone','Tijdzone',format.timeZone);
  if(wants('panel_ip'))add('panel_ip','IP-adres van dit paneel',ip||'—');
  for(const [id,title,read] of diagnostics)if(wants(id))add(id,title,read(panel,format));
  return values;
 }
 function readSensorPayload(payload) {
  if (!/^(?:null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?)$/.test(payload)) return undefined;
  if (payload==='null') return null;
  const value=Number(payload);
  return Number.isFinite(value)?value:undefined;
 }
 return {id,capabilities,selectedIds,isClockSource,isPanelTimeSource,readSensorPayload,clockLineFormats,
  temperatureOffsetLimits,newPanelTemperatureOffset,validTemperatureOffset,temperatureOffset,panelTemperatureText,correctTemperature};
});
