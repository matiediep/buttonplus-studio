/* Shared weather adapters and editable screen templates. No external image requests. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.WeatherTemplates=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const homeyDefaultId='studio-homey-weather';
 const providers=[
  {id:'nl.bochove.knmi',name:'KNMI (Nederland)'},
  {id:'nl.lrvdlinden.knmi-weerwaarschuwing',name:'KNMI — PixelForges'},
  {id:'com.cyclone-software.buienalarm',name:'Buienalarm',radar:true,homey:true,sourceId:'studio-homey-buienalarm'},
  {id:'open-meteo',name:'Open-Meteo',online:true},
  {id:'buienradar-gps',name:'Buienradar GPS',online:true,radar:true},
  {id:'knmi-wms',name:'KNMI WMS',online:true,radar:true},
  {id:'dwd-bright-sky',name:'DWD / Bright Sky',online:true,radar:true},
  {id:'met-norway',name:'MET Norway Nowcast',online:true,radar:true},
  {id:'homey-weather',name:'Standaardweer van Homey',sourceId:homeyDefaultId},
 ];
 const days=['today','tomorrow','day_after_tomorrow','day4','day5'];
 const dayparts=['09','15','21'];
 const rangeBounds=['range_low','range_middle','range_high'];
 const rangeKey=i=>'range_chart_'+i;
 const partKey=(hour,metric)=>`daypart_${hour}_${metric}`;
 function rangeReadings(forecast){
  const valid=forecast.filter(({min,max})=>Number.isFinite(min)&&Number.isFinite(max)&&min<=max);
  if(!valid.length)return {};
  const low=Math.floor(Math.min(...valid.map(day=>day.min))/5)*5;
  const high=Math.max(low+10,Math.ceil(Math.max(...valid.map(day=>day.max))/5)*5);
  const norm=n=>String(Math.round((n-low)*1000/(high-low))).padStart(4,'0');
  return {...Object.fromEntries(rangeBounds.map((key,i)=>[key,[low,(low+high)/2,high][i]])),
   ...Object.fromEntries(forecast.map(({min,max},i)=>[rangeKey(i),Number.isFinite(min)&&Number.isFinite(max)&&min<=max?'r'+norm(min)+norm(max):null]))};
 }
 const icons={zonnig:'clear-day',bliksem:'thunderstorm',regen:'rain',buien:'showers',hagel:'hail',mist:'fog',sneeuw:'snow',bewolkt:'mostly-cloudy',lichtbewolkt:'mostly-sunny',halfbewolkt:'partly-cloudy',halfbewolkt_regen:'showers',zwaarbewolkt:'overcast',nachtmist:'fog',helderenacht:'clear-night',nachtbewolkt:'partly-cloudy-night',motregen:'drizzle'};
 function condition(value){
  const text=String(value??'').trim().toLocaleLowerCase('nl').replace(/[\s-]+/g,'');
  if(Object.hasOwn(icons,text))return text;
  if(!text||text.startsWith('droogna'))return 'unknown';
  const translated={sunny:'zonnig',clearnight:'helderenacht',partlycloudy:'halfbewolkt',cloudy:'bewolkt',fog:'mist',rainy:'regen',pouring:'buien',snowy:'sneeuw',snowyrainy:'sneeuw',lightning:'bliksem',lightningrainy:'onweer'}[text];
  if(translated)return translated;
  if(text==='onbewolkt')return 'zonnig';
  if(text==='geheelbewolkt')return 'zwaarbewolkt';
  if(text.includes('onweer')||text.includes('bliksem'))return 'bliksem';
  if(text.includes('hagel'))return 'hagel';
  if(text.includes('sneeuw'))return 'sneeuw';
  if(text.includes('mist'))return 'mist';
  if(text.includes('motregen')&&!text.includes('enregen'))return 'motregen';
  if(text.includes('regen'))return 'regen';
  if(text.includes('buien'))return 'buien';
  return 'unknown';
 }
 const formatters=new Map();
 function formatter(locale,options){
  const key=JSON.stringify([locale,options]);
  const cached=formatters.get(key);
  if(cached)return cached;
  const created=new Intl.DateTimeFormat(locale,options);
  if(formatters.size>=32)formatters.delete(formatters.keys().next().value);
  formatters.set(key,created);
  return created;
 }
 function dayLabel(date,offset,style,settings={}){
  const lang=settings.langCode||'en',timeZone=settings.timeZone||'UTC';
  const language=lang.split('-')[0];
  if(style==='relative'&&offset<2)return ({nl:['Vandaag','Morgen'],fr:["Aujourd’hui","Demain"],en:['Today','Tomorrow']}[language]||['Today','Tomorrow'])[offset];
  const parts=Object.fromEntries(formatter('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
  const day=new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)+offset,12));
  const label=formatter(lang,{timeZone:'UTC',weekday:style==='short'?'short':'long'}).format(day);
  return style==='short'?label.replace(/\.$/,'').toLocaleUpperCase(lang):label;
 }
 const readable=c=>c?.getable!==false&&['string','enum','number'].includes(c?.type);
 function isHomeyAppSource(source){return typeof source==='string'&&providers.some(p=>p.sourceId&&source.startsWith(p.sourceId+'|'));}
 function sources(catalog){
  return (catalog?.devices||[]).flatMap(device=>{
   const provider=providers.find(p=>device.driverId?.startsWith('homey:app:'+p.id+':')||device.driverId?.startsWith(p.id+':'));
   if(provider?.radar)return [{id:device.id,name:device.name,provider:provider.name,device,radar:true}];
   const caps=new Map((device.capabilities||[]).filter(readable).map(c=>[c.id,c]));
   const pick=(...ids)=>ids.find(id=>caps.has(id));
   const measure=(...ids)=>pick(...ids)||[...caps.keys()].find(cap=>ids.some(id=>
    cap.startsWith(id+'.sensor.')||cap.startsWith(id+'.weather.')||cap===id+'.outdoor'||cap===id+'.outside'));
   const air=measure('measure_pressure'),humidity=measure('measure_humidity');
   const temperature=measure('measure_temperature');
   const windSpeed=measure('measure_wind_strength'),windAngle=measure('measure_wind_angle');
   const rain=measure('measure_rain');
   const rainRate=measure('measure_rain_rate','measure_rain_intensity');
   const station=[device.class,device.virtualClass].some(kind=>['weather','weatherstation','weather_station'].includes(kind))||
    Boolean(windSpeed||windAngle||rain||rainRate||measure('weather_condition')||temperature&&humidity&&air);
   const forecastDevice=Boolean(pick('expected_today_max_temp','expected_tomorrow_max_temp')&&pick('recap','image','expected_today_recap','expected_today_image'));
   if(!provider&&!station&&!forecastDevice)return [];
   const providerName=provider?.name||(station?'Weerstation':'Weerapp');
   const forecast=days.map(day=>({condition:pick('expected_'+day+'_image','expected_'+day+'_recap'),max:pick('expected_'+day+'_max_temp'),min:pick('expected_'+day+'_min_temp'),rain:pick('expected_'+day+'_precipitation')}));
   const current={condition:pick('image','recap')||measure('weather_condition'),temp:pick('current_temp')||temperature};
   const timestamp=caps.get('timestamp')?.type==='number'||['open-meteo','homey-weather'].includes(provider?.id)&&caps.get('timestamp')?.type==='string'?'timestamp':null;
   const details=[];
   const metric=(cap,label,unit,icon,rounding=0)=>{if(cap&&caps.get(cap).type==='number')details.push({cap,label,unit,icon,rounding});};
   metric(pick('expected_today_precipitation'),'rain_chance','%','weather-rain-chance');
   const wind=pick('expected_today_wind_force','wind_force');
   metric(wind,wind==='wind_force'?'wind_now':provider?.id==='open-meteo'?'wind_max':'wind_today','Bft','weather-wind-speed');
   metric(pick('humidity'),'humidity_now','%','weather-humidity');
   metric(pick('expected_today_uv_index'),'uv_max','','weather-uv-index',1);
   const solar=pick('gr_sun','expected_today_sunshine');
   metric(solar,solar==='gr_sun'?'solar_now':'sun_chance',solar==='gr_sun'?'W/m²':'%','weather-clear-day');
   const rainAmount=pick('expected_today_precipitation_amount');
   if(rainAmount)metric(rainAmount,'rain_total','mm','weather-rainfall',1);
   else metric(pick('air_pressure'),'pressure_now','hPa','weather-pressure');
   const range=forecast.map((_,i)=>pick(rangeKey(i)));
   const rangeScale=rangeBounds.map(key=>pick(key));
   const periods=dayparts.map(hour=>({condition:pick(partKey(hour,'image')),temp:pick(partKey(hour,'temp')),rain:pick(partKey(hour,'rain'))}));
   const stationMetric=(cap,label,icon,rounding=0)=>{
    const unit=caps.get(cap)?.units||'';
    if(cap&&!details.some(item=>item.cap===cap))metric(cap,label,unit,icon,rounding);
   };
   if(windSpeed&&!wind)stationMetric(windSpeed,'wind_now','weather-wind-speed',1);
   stationMetric(measure('measure_gust_strength','measure_wind_gust','measure_wind_gust_strength'),'gust_now','weather-wind-gusts',1);
   stationMetric(windAngle,'wind_angle','weather-wind-direction');
   stationMetric(humidity,'humidity_now','weather-humidity');
   stationMetric(air,'pressure_now','weather-pressure',1);
   const rainIsRate=/\/(?:h|u|hour|min|s|d)/i.test(caps.get(rain)?.units||'');
   stationMetric(rainRate||(rainIsRate?rain:null),'rain_rate','weather-rainfall',1);
   stationMetric(pick('measure_rain.total')||(!rainIsRate?rain:null),'rain_total','weather-rainfall',1);
   stationMetric(measure('measure_radiation','measure_solar_radiation','measure_irradiance'),'solar_now','weather-clear-day');
   stationMetric(measure('measure_ultraviolet','measure_uv'),'uv_now','weather-uv-index',1);
   return [{id:device.id,name:device.name,provider:providerName,device,current,forecast,timestamp,details,range,rangeScale,periods,station}];
  });
 }
 const adaptive={id:'weather-adaptive',name:'Weer — automatisch',adaptive:true};
 const daily={id:'weather-daily',name:'Weer — dagverwachting',daily:true};
 const hasToday=source=>source?.current?.temp||source?.current?.condition||source?.details?.length||source?.forecast?.[0]?.max||source?.forecast?.[0]?.min;
 const forecastDays=source=>source?.forecast?.flatMap((day,index)=>day.max||day.min||day.rain?[{...day,index}]:[])||[];
 const layouts=[
  adaptive,daily,
  {id:'now',name:'Weer nu — compact',count:0},
  {id:'today',name:'Vandaag — uitgebreid',count:1},
  {id:'today-full',name:'Vandaag — volledig weerstation',count:1,details:true},
  {id:'today-horizon',name:'Vandaag aan de horizon',count:1,current:true},
  {id:'five-temperature-ranges',name:'Vijf dagen in bereik',count:5,range:true},
  {id:'today-dayparts',name:'Vandaag per dagdeel',periods:true},
  {id:'three-columns',name:'Drie dagen — naast elkaar',count:3,columns:true},
  {id:'three-rows',name:'Drie dagen — onder elkaar',count:3},
  {id:'four-columns',name:'Vier dagen — naast elkaar',count:4,columns:true},
  {id:'four-columns-no-temperature-unit',name:'Vier dagen — naast elkaar, zonder °C',count:4,columns:true,hideTemperatureUnit:true},
  {id:'five-columns',name:'Vijf dagen — compact',count:5,columns:true},
  {id:'five-columns-no-temperature-unit',name:'Vijf dagen — compact, zonder °C',count:5,columns:true,hideTemperatureUnit:true},
  {id:'five-footer',name:'Vijf dagen — strook onderaan',count:5,minimum:false},
  {id:'today-plus-four',name:'Vandaag groot + vier dagen',count:5},
  {id:'three-rain-columns',name:'Drie dagen — icoon, temperatuur en regenkans',count:3,minimum:false,rain:true},
  {id:'four-rain-columns',name:'Vier dagen — icoon, temperatuur en regenkans',count:4,minimum:false,rain:true},
  {id:'four-rain-columns-no-temperature-unit',name:'Vier dagen — regenkans, zonder °C',count:4,minimum:false,rain:true,hideTemperatureUnit:true},
  {id:'five-rain-columns',name:'Vijf dagen — icoon, temperatuur en regenkans',count:5,minimum:false,rain:true},
  {id:'five-rain-columns-no-temperature-unit',name:'Vijf dagen — regenkans, zonder °C',count:5,minimum:false,rain:true,hideTemperatureUnit:true},
  {id:'three-rain-rows',name:'Drie dagen — temperatuur en regenkans in regels',count:3,minimum:false,rain:true},
  {id:'five-rain-footer',name:'Vijf dagen — onderste strook met regenkans',count:5,minimum:false,rain:true},
  {id:'three-rain-range',name:'Drie dagen — minimum, maximum en regenkans',count:3,rain:true},
  {id:'today-quarter-metrics-auto-top-left',name:'Vandaag — kwart regen + UV of wind linksboven',count:1,minimum:false,quarterMetrics:{x:1,y:1,mode:'auto'}},
  {id:'today-quarter-metrics-auto-top-right',name:'Vandaag — kwart regen + UV of wind rechtsboven',count:1,minimum:false,quarterMetrics:{x:51,y:1,mode:'auto'}},
  {id:'today-quarter-metrics-auto-bottom-left',name:'Vandaag — kwart regen + UV of wind linksonder',count:1,minimum:false,quarterMetrics:{x:1,y:51,mode:'auto'}},
  {id:'today-quarter-metrics-auto-bottom-right',name:'Vandaag — kwart regen + UV of wind rechtsonder',count:1,minimum:false,quarterMetrics:{x:51,y:51,mode:'auto'}},
  {id:'today-quarter-metrics-wind-top-left',name:'Vandaag — kwart regen + wind linksboven',count:1,minimum:false,quarterMetrics:{x:1,y:1,mode:'wind'}},
  {id:'today-quarter-metrics-wind-top-right',name:'Vandaag — kwart regen + wind rechtsboven',count:1,minimum:false,quarterMetrics:{x:51,y:1,mode:'wind'}},
  {id:'today-quarter-metrics-wind-bottom-left',name:'Vandaag — kwart regen + wind linksonder',count:1,minimum:false,quarterMetrics:{x:1,y:51,mode:'wind'}},
  {id:'today-quarter-metrics-wind-bottom-right',name:'Vandaag — kwart regen + wind rechtsonder',count:1,minimum:false,quarterMetrics:{x:51,y:51,mode:'wind'}},
  {id:'today-quarter-top-left',name:'Vandaag — kwart linksboven',count:1,minimum:false,quarter:{x:1,y:1}},
  {id:'today-quarter-top-right',name:'Vandaag — kwart rechtsboven',count:1,minimum:false,quarter:{x:51,y:1}},
  {id:'today-quarter-bottom-left',name:'Vandaag — kwart linksonder',count:1,minimum:false,quarter:{x:1,y:51}},
  {id:'today-quarter-bottom-right',name:'Vandaag — kwart rechtsonder',count:1,minimum:false,quarter:{x:51,y:51}},
  {id:'today-quarter-stack-left',name:'Vandaag — icoon boven temperatuur links',count:1,minimum:false,quarter:{x:1,y:1,stack:true}},
  {id:'today-quarter-stack-right',name:'Vandaag — icoon boven temperatuur rechts',count:1,minimum:false,quarter:{x:51,y:1,stack:true}},
 ];
 function quarterMetric(source,mode){const details=source?.details||[];const wind=details.find(d=>['wind_max','wind_today','wind_now'].includes(d.label));if(mode==='wind')return wind;const uv=details.find(d=>d.label==='uv_max'),reading=source?.device?.capabilities?.find(c=>c.id===uv?.cap)?.value;return uv&&typeof reading==='number'&&Number.isFinite(reading)?uv:wind||uv;}
 function available(source){
  if(!source)return [];
  if(source.radar)return radarLayouts;
  const current=source.current.condition&&source.current.temp;
  return layouts.filter(layout=>{
   if(layout.adaptive)return Boolean(hasToday(source));
   if(layout.daily)return forecastDays(source).some(day=>day.index>0);
   if(layout.range&&(source.range?.filter(Boolean).length!==5||source.rangeScale?.filter(Boolean).length!==3))return false;
   if(layout.periods)return source.periods?.length===3&&source.periods.every(({condition,temp,rain})=>condition&&temp&&rain);
   if(layout.current&&!current||layout.details&&!source.details?.length)return false;
   if(layout.quarterMetrics&&(!source.forecast[0]?.rain||!quarterMetric(source,layout.quarterMetrics.mode)))return false;
   return layout.count?source.forecast.length>=layout.count&&source.forecast.slice(0,layout.count).every(d=>d.condition&&d.max&&(layout.minimum===false||d.min)&&(!layout.rain||d.rain)):current;
  });
 }
 const pageTabs=[
  {id:'today',name:'Vandaag',icon:'weather-clear-day'},
  {id:'forecast',name:'Voorspelling',icon:'weather-partly-cloudy'},
  {id:'radar',name:'Buienradar',icon:'weather-showers'},
 ];
 const localTab={id:'local',name:'Nu',icon:'weather-wind-speed'};
 const historyTab={id:'history',name:'Historie',icon:'clock'};
 const historyPrefix='studio-weather-history:';
 const isHistorySource=source=>typeof source==='string'&&source.startsWith(historyPrefix)&&source.includes('|');
 const pageLedColor='#91BAFF';
 const pageControls=[...pageTabs,{id:'back',name:'Terug',icon:'back'},historyTab,localTab];
 // Only full-screen presets belong on a module page. Keep small overlays in the screen editor.
 const pageToday=layouts.filter(layout=>layout.adaptive||layout.periods||
  layout.count===1&&!layout.quarter&&!layout.quarterMetrics);
 for(const layout of layouts){
  if(layout.daily||layout.count>=3&&!layout.id.endsWith('-footer'))layout.forecastPage=true;
 }
 function pageTabText(id,settings={}){
  const labels={
   nl:['Vandaag','Voorspelling','Buienradar','Terug','Historie','Nu'],
   en:['Today','Forecast','Rain radar','Back','History','Now'],
   fr:['Aujourd’hui','Prévisions','Radar pluie','Retour','Historique','Maintenant'],
  };
  return (labels[settings?.langCode?.split('-')[0]]||labels.en)[['today','forecast','radar','back','history','local'].indexOf(id)];
 }
 const pageSources=(catalog,radar)=>sources(catalog).filter(source=>supportsPageSource(source,radar));
 function supportsPageSource(source,radar){
  return radar ? source?.radar===true : Boolean(source&&!source.radar&&available(source).some(layout=>layout.id===adaptive.id||layout.id===daily.id));
 }
 function pageSource(source){
  const {id,name,driverId='',class:deviceClass,virtualClass,capabilities}=source.device;
  return {id,name,driverId,...(deviceClass?{class:deviceClass}:{}),...(virtualClass?{virtualClass}:{}),
   capabilities:source.radar?[]:capabilities.filter(readable).map(({id,type,units})=>({id,type,...(units?{units}:{})}))};
 }
 function storedPageSource(device,radar){
  if(!device||typeof device.id!=='string'||!/^[^|\s]{1,200}$/.test(device.id)||
     typeof device.name!=='string'||!device.name.trim()||device.name.length>120||
     typeof device.driverId!=='string'||!Array.isArray(device.capabilities)||device.capabilities.length>200||
     device.capabilities.some(cap=>!cap||typeof cap.id!=='string'||!/^[^|\s]{1,100}$/.test(cap.id)||!readable(cap)))return null;
  const source=sources({devices:[device]})[0];
  return supportsPageSource(source,radar)?source:null;
 }
 function stylePageElements(items,look){
  if(!look)return items;
  return items.map(item=>(item.type==='text'||item.type==='value')&&!item.nativeMedia&&!item.rainChart&&
   (look.customText||item.color==='#FFFFFF')?{...item,color:look.text}:item);
 }
 function historyMetrics(source){
  if(!source?.station||(!source.device.driverId?.startsWith('homey:app:')&&!/^ha-(entity|device):/.test(source.id)))return [];
  const caps=source.device.capabilities;
  return [
   {key:'temperature',cap:source.current.temp,color:'#FBCC89',unit:'°C'},
   {key:'wind',cap:source.details.find(metric=>metric.label==='wind_now')?.cap,color:'#86CBFA',unit:''},
  ].flatMap(metric=>{
   const cap=caps.find(item=>item.id===metric.cap&&item.type==='number');
   return cap&&/^[^|~\s]{1,100}$/.test(cap.id)?[{...metric,unit:cap.units||metric.unit}]:[];
  });
 }
 function historyElements(source,settings){
  const language=(settings.langCode||'en').split('-')[0];
  const words={nl:['Afgelopen 24 uur','Temperatuur','Windsnelheid','Nu'],en:['Past 24 hours','Temperature','Wind speed','Now'],
   fr:['Dernières 24 h','Température','Vitesse du vent','Maintenant']}[language]||['Past 24 hours','Temperature','Wind speed','Now'];
  const metrics=historyMetrics(source);
  const result=[caption(words[0],4,3,44,16,'left','#FFFFFF'),caption(source.name,50,3,46,13,'right')];
  const dual=metrics.length===2;
  metrics.forEach((metric,index)=>{
   const y=15+index*40,height=dual?56:120;
   const value=(field,x,top,width,fontBoxHeight,extra={})=>({type:'value',source:historyPrefix+source.id+'|'+field+'~'+metric.cap,
    x,y:top,width,fontSize:1,fontFamily:'roboto-condensed',fontPixels:'auto',fontBoxHeight,align:1,textAlign:'center',color:'#FFFFFF',
    rounding:1,unit:metric.unit,showUnit:!!metric.unit,...extra});
   result.push(caption(words[metric.key==='temperature'?1:2],4,y,57,15,'left',metric.color),
    value('min',62,y,16,15),value('max',80,y,16,15),
    value('series',4,y+11,92,height,{rainChart:true,showUnit:false,color:metric.color}));
  });
  result.push(caption('−24 h',4,93,26,13),caption('−12 h',37,93,26,13,'center'),caption(words[3],70,93,26,13,'right'));
  return result;
 }
 function pageElements(template,tab,settings={},look){
  if(tab==='history'){
   const source=storedPageSource(template.localStation||template.forecast,false);
   return historyMetrics(source).length?stylePageElements(historyElements(source,settings||{}),look):[];
  }
  const radar=tab==='radar';
  const local=tab==='local'||tab==='today'&&!template.forecast&&template.localStation;
  const radarOnly=!template.forecast&&!template.localStation&&template.radar;
  const useRadar=radar||Boolean(radarOnly&&tab==='today');
  const source=storedPageSource(local?template.localStation:useRadar?template.radar:template.forecast,useRadar);
  const offered=available(source).map(layout=>layout.id);
  // Older pages omit the two layout overrides. Retain the original source-dependent defaults.
  const choices=local?[adaptive.id]:useRadar?[template.radarLayout,'rain-next-chart']:tab==='today'?[template.today,'today',adaptive.id,daily.id]:
   [template.forecastLayout,'five-temperature-ranges',daily.id];
  const layout=choices.find(id=>offered.includes(id));
  if(!layout)return [];
  // Keep the current screen independent of daily predictions from a combined source.
  const readings=local?{...source,forecast:[],details:source.details.filter(metric=>!metric.cap.startsWith('expected_'))}:source;
  const items=elements(readings,layout,tab==='forecast'?'short':'relative',settings||{});
  // Apply page overrides only to fresh elements, keeping standalone screen presets unchanged.
  const appearance=template.appearance;
  if(appearance)for(const item of items){
   if(item.valueIcon)item.valueIcon=appearance['metric-'+item.valueIcon]||item.valueIcon;
   if(item.nativeMedia?.weather)for(const option of item.nativeMedia.options){
    option.icon=appearance['condition-'+option.icon]||option.icon;
   }
  }
  return stylePageElements(items,look);
 }
 function pageViews(template){
  if(!template?.forecast&&!template?.radar&&!template?.localStation)return pageTabs;
  const source=storedPageSource(template.forecast,false);
  const forecast=hasToday(source)&&forecastDays(source).some(day=>day.index>0);
  const local=storedPageSource(template.localStation,false);
  const views=pageTabs.filter(tab=>tab.id==='today'||tab.id==='forecast'&&forecast||
   tab.id==='radar'&&(template.forecast||local)&&template.radar);
  if(local&&template.forecast)views.push(localTab);
  // Only the base screen changes. Keep gesture assignments independent of view order.
  const primary=views.findIndex(tab=>tab.id===template.weatherPrimary);
  if(primary>0)views.unshift(views.splice(primary,1)[0]);
  if(historyMetrics(local||source).length)views.push(historyTab);
  return views;
 }
 const pageTodayAvailable=(source,id)=>id!=='today-horizon'||!source||available(source).some(layout=>layout.id===id);
 function pageKeys(panel,template){
  const bars=(panel.barSlots?.length===panel.count?panel.barSlots:Array.from({length:panel.count},(_,index)=>index+1))
   .flatMap(slot=>[slot*2+1,slot*2+2]);
  const keys=bars.length>=4?[...bars.slice(0,3),bars.at(-1)]:bars.length?[...bars,2,1]:[1,2,2,1];
  const enabled=new Set(pageViews(template).map(tab=>tab.id));
  const defaults=pageControls.flatMap((tab,index)=>{
   if(tab.id!=='back'&&!enabled.has(tab.id))return [];
   if(tab.id==='local'){
    // Keep the existing forecast, radar, history and back keys in place on smaller panels.
    const spare=bars.length>4?bars[3]:!enabled.has('radar')&&bars.length?keys[2]:null;
    return [{...tab,labelId:tab.id,icon:template.appearance?.localIcon||tab.icon,
     button:spare||keys[0],gesture:spare?'click':bars.length?'longpress':'triple'}];
   }
   if(tab.id==='history'){
    const shared=enabled.has('forecast');
    const spare=bars.length>4?bars.at(-2):null;
    return [{...tab,labelId:tab.id,icon:template?.appearance?.historyIcon||tab.icon,
     button:spare||keys[1],gesture:!shared||spare?'click':bars.length?'longpress':'double'}];
   }
   const face=tab.id==='today'&&!template?.forecast?(template?.localStation?localTab:template?.radar?pageTabs[2]:tab):tab;
   return [{...tab,name:face.name,labelId:face.id,icon:template?.appearance?.[face.id+'Icon']||face.icon,
    button:keys[index],gesture:!bars.length&&index>=2?'longpress':'click'}];
  });
  if(!template?.weatherActions)return defaults;
  // Override only explicit gestures. Other slots keep adapting to sources and hardware.
  const assigned=defaults.slice();
  for(const [slot,id] of Object.entries(template.weatherActions)){
   const [number,gesture]=slot.split('-'),button=Number(number);
   if(button!==1&&button!==2&&!bars.includes(button))continue;
   const index=assigned.findIndex(key=>key.button===button&&key.gesture===gesture);
   const target=defaults.find(key=>key.id===id);
   if(!target&&id!=='none')continue;
   if(index>=0)assigned.splice(index,1);
   if(target)assigned.push({...target,button,gesture});
  }
  return assigned;
 }
 const skyBands=Array.from({length:48},(_,i)=>{
  const mix=(from,to)=>Math.round(from+(to-from)*i/47);
  return `<rect y="${5*i}" width="320" height="5" fill="rgb(${mix(40,74)},${mix(58,105)},${mix(91,139)})"/>`;
 }).join('');
 const eveningLight=Array.from({length:15},(_,i)=>`<ellipse cx="256" cy="141" rx="${154-10*i}" ry="${104-6*i}" fill="#F2AE76" opacity=".049"/>`).join('');
 const horizonSvg=`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
  ${skyBands}${eveningLight}
  <path d="M0 202 42 188 86 200 154 164 202 179 256 161 320 178V240H0Z" fill="#739CB9"/>
  <path d="M0 215 74 194 109 204 163 197 208 214 266 196 320 209V240H0Z" fill="#365975"/>
  <rect y="204" width="320" height="36" fill="#28465E"/>
 </svg>`;
 const layoutWords={
  nl:{today:'Vandaag',five:'Komende 5 dagen',lowHigh:'MIN / MAX',periods:'Vandaag per dagdeel',parts:['Ochtend','Middag','Avond'],rain:'Neerslagkans',forecast:'Volgende bui',twoHours:'Komende 2 uur',starts:'Verwacht rond',dry:'Droog verwacht',raining:'Regen valt',soon:'Over circa',unknown:'Geen gegevens'},
  en:{today:'Today',five:'Next 5 days',lowHigh:'LOW / HIGH',periods:'Today by time of day',parts:['Morning','Afternoon','Evening'],rain:'Precipitation chance',forecast:'Next shower',twoHours:'Next 2 hours',starts:'Expected around',dry:'Dry forecast',raining:'Raining',soon:'In about',unknown:'No data'},
  fr:{today:'Aujourd’hui',five:'Les 5 prochains jours',lowHigh:'MIN / MAX',periods:'Aujourd’hui par période',parts:['Matin','Après-midi','Soir'],rain:'Risque de pluie',forecast:'Prochaine averse',twoHours:'Prochaines 2 h',starts:'Vers',dry:'Temps sec prévu',raining:'Pluie en cours',soon:'Dans environ',unknown:'Pas de données'},
 };
 const wordsFor=settings=>layoutWords[(settings.langCode||'en').split('-')[0].toLowerCase()]||layoutWords.en;
 function caption(text,x,y,width,fontPixels=15,textAlign='left',color='#BBCFDF'){
  return {type:'text',text,x,y,width,fontSize:1,fontFamily:'roboto-condensed',fontPixels,align:1,textAlign,color};
 }
 function elements(source,id,style='relative',settings={}){
  const layout=available(source).find(l=>l.id===id);
  if(!layout)throw Error('Dit weersjabloon is niet beschikbaar voor deze bron.');
  if(source.radar)return radarElements(source,layout.id,settings);
  const result=[],white='#FFFFFF',mint='#9DE8C9';
  const value=(cap,x,y,width,height,extra={})=>({type:'value',source:source.id+'|'+cap,x,y,width,fontSize:1,fontFamily:'roboto-condensed',fontPixels:'auto',fontBoxHeight:Math.max(1,Math.round(height)),align:1,textAlign:'center',color:white,rounding:0,showUnit:false,...extra});
  const label=(offset,x,y,width,height,dayStyle=style)=>source.timestamp?
   value(source.timestamp,x,y,width,height,{valueFormat:`weather-day-${offset}-${dayStyle}`,color:mint}):
   {...value('',x,y,width,height,{color:mint}),source:`studio-system|weather-day-${offset}-${dayStyle}`};
  const icon=(cap,x,y,width)=>value(cap,x,y,width,32,{nativeMedia:{weather:true,options:Object.entries(icons).map(([value,icon])=>({value,icon:'weather-'+icon})),fallback:{mode:'text',text:'—'}}});
  const units=cap=>source.device?.capabilities?.find(item=>item.id===cap)?.units;
  const temp=(cap,x,y,width,height)=>value(cap,x,y,width,height,{unit:units(cap)||'°C',showUnit:!layout.hideTemperatureUnit});
  const block=(offset,x,y,width,height)=>{
   const day=source.forecast[offset],size=Math.min(width*0.68,height*0.28);
   result.push(label(offset,x,y,width,Math.min(26,height*2.4*0.2)),icon(day.condition,x+(width-size)/2,y+height*0.22,size),temp(day.max,x,y+height*0.67,width,Math.min(32,height*2.4*0.17)),temp(day.min,x,y+height*0.85,width,Math.min(23,height*2.4*0.12)));
  };
  if(layout.adaptive){
   const language=(settings.langCode||'en').split('-')[0];
   const names={
    nl:{wind_now:'Wind',wind_max:'Wind max',wind_today:'Wind vandaag',gust_now:'Windstoten',wind_angle:'Windrichting',humidity_now:'Luchtvochtigheid',pressure_now:'Luchtdruk',rain_rate:'Regenintensiteit',rain_total:'Neerslag totaal',rain_chance:'Regenkans',solar_now:'Zonnestraling',sun_chance:'Zonkans',uv_now:'UV-index',uv_max:'UV max'},
    en:{wind_now:'Wind',wind_max:'Max wind',wind_today:'Wind today',gust_now:'Wind gusts',wind_angle:'Wind direction',humidity_now:'Humidity',pressure_now:'Pressure',rain_rate:'Rain rate',rain_total:'Total rain',rain_chance:'Rain chance',solar_now:'Solar radiation',sun_chance:'Sun chance',uv_now:'UV index',uv_max:'Max UV'},
    fr:{wind_now:'Vent',wind_max:'Vent max',wind_today:'Vent du jour',gust_now:'Rafales',wind_angle:'Direction du vent',humidity_now:'Humidité',pressure_now:'Pression',rain_rate:'Intensité de pluie',rain_total:'Cumul de pluie',rain_chance:'Risque de pluie',solar_now:'Rayonnement',sun_chance:'Chance de soleil',uv_now:'Indice UV',uv_max:'UV max'},
   };
   const metricNames=names[language]||names.en;
   const day=source.forecast[0]||{},rawTemp=source.current.temp||day.max||day.min;
   const currentUnit=units(rawTemp)||'°C';
   const place=source.device?.weather?.place?.name||source.name;
   result.push(caption(place,4,3,92,16,'left',mint));
   if(rawTemp){
    const forecastOnly=!source.current.temp;
    if(forecastOnly)result.push(caption(wordsFor(settings).lowHigh.split(' / ')[rawTemp===day.max?1:0],4,13,23,11,'left',mint));
    result.push(value(rawTemp,4,forecastOnly?19:13,source.current.condition||day.condition?48:64,forecastOnly?49:58,
     {unit:currentUnit,showUnit:true,rounding:1,textAlign:'left'}));
   }
   const sky=source.current.condition||day.condition;
   if(sky)result.push(icon(sky,77,9,17));
   if(source.current.temp&&day.max&&day.min){
    result.push(caption(wordsFor(settings).lowHigh,57,29,39,9,'center',mint),temp(day.min,57,34,18,17),temp(day.max,77,34,18,17));
   }
   const metrics=source.details.slice(0,9),columns=metrics.length<=4?2:3;
   const step=96/columns,top=rawTemp||sky?44:18,rowHeight=(98-top)/Math.max(1,Math.ceil(metrics.length/columns));
   metrics.forEach((metric,i)=>{
    const x=2+i%columns*step,y=top+Math.floor(i/columns)*rowHeight,width=step-2;
    result.push(caption(metricNames[metric.label]||metric.label,x,y,width,12,'center',mint),
     value(metric.cap,x,y+7,width,Math.min(29,rowHeight*2.4-16),{unit:metric.unit,showUnit:!!metric.unit,rounding:metric.rounding,...(metric.icon?{valueIcon:metric.icon}:{})}));
   });
  }else if(layout.daily){
   const days=forecastDays(source),width=94/days.length;
   days.forEach((day,i)=>{
    const x=3+i*width,size=Math.min(width*.7,15);
    result.push(label(day.index,x,7,width-2,25));
    if(day.condition)result.push(icon(day.condition,x+(width-size)/2,23,size));
    if(day.max)result.push(temp(day.max,x,49,width-2,29));
    if(day.min)result.push(temp(day.min,x,63,width-2,25));
    if(day.rain)result.push(value(day.rain,x,79,width-2,21,{unit:'%',showUnit:true,color:'#A8CDFB'}));
   });
  }else if(id==='today-horizon'){
   const day=source.forecast[0],words=wordsFor(settings);
   const rain=source.details?.find(item=>item.label==='rain_chance'),wind=quarterMetric(source,'wind');
   const place=[...(source.device?.weather?.place?.name||source.name||'')].slice(0,40).join('');
   const frost={stops:[{value:-1,color:'#80C5FF'},{value:0,color:white}]};
   result.push({type:'image',svg:horizonSvg,x:0,y:0,width:100,height:100,align:1},
    caption(words.today,5,6,44,19,'left',white),caption(place,47,6,48,14,'right'),
    {...temp(source.current.temp,5,23,58,70),textAlign:'left'},icon(source.current.condition,69,25,23),
    caption(words.lowHigh.split(' / ')[1],5,59,12,13),temp(day.max,17,56,20,28),
    caption(words.lowHigh.split(' / ')[0],40,59,12,13),{...temp(day.min,52,56,20,28),colorScale:frost});
   for(const [metric,x] of [[rain,9],[wind,51]])if(metric)result.push(value(metric.cap,x,88,40,22,{unit:metric.unit,showUnit:true,valueIcon:metric.icon,textAlign:'left'}));
  }else if(id==='five-temperature-ranges'){
   const words=wordsFor(settings);
   result.push(caption(words.five,5,5,65,18,'left',white),caption(words.lowHigh,71,6,24,12,'right'));
   source.rangeScale.forEach((cap,i)=>result.push(value(cap,32+i*23,16,16,18,{unit:'°C',showUnit:i===0,rounding:1,color:'#BBCFDF'})));
   for(let i=0;i<5;i++){
    const day=source.forecast[i],y=25+i*14.5;
    result.push(label(i,3,y+1,13,23,'short'),icon(day.condition,17,y,8),temp(day.min,25,y,14,26),
     {...value(source.range[i],40,y+4,46,9,{color:'#F5BC78'}),rainChart:true,chartStyle:'range'},temp(day.max,87,y,13,26));
   }
  }else if(id==='today-dayparts'){
   const words=wordsFor(settings);
   result.push(caption(words.periods,5,7,90,20,'left',white),caption(words.rain,5,68,90,13,'center'));
   source.periods.forEach(({condition,temp:reading,rain},i)=>{
    const x=4+i*31;
    result.push(caption(words.parts[i],x,20,30,16,'center'),caption(dayparts[i]+':00',x,30,30,13,'center'),
     icon(condition,x+10,40,10),temp(reading,x,54,30,29),value(rain,x,77,30,28,{unit:'%',showUnit:true,color:'#A3D7FF'}));
   });
  }else if(layout.quarterMetrics){
   const {x,y,mode}=layout.quarterMetrics,day=source.forecast[0],metric=quarterMetric(source,mode);
   const names={nl:{rain:'Regenkans',uv_max:'UV max',wind_max:'Wind max',wind_today:'Wind dag',wind_now:'Wind nu'},en:{rain:'Rain (%)',uv_max:'UV max',wind_max:'Wind max',wind_today:'Wind day',wind_now:'Wind now'},fr:{rain:'Pluie (%)',uv_max:'UV max',wind_max:'Vent max',wind_today:'Vent jour',wind_now:'Vent act.'}};
   const words=names[(settings.langCode||'en').split('-')[0].toLowerCase()]||names.en;
   const caption=(text,left,top,width)=>({type:'text',text,x:left,y:top,width,fontSize:1,fontFamily:'roboto-condensed',align:1,textAlign:'center',color:mint});
   result.push(label(0,x+1,y+1,46,16),icon(day.condition,x+2,y+9,15),temp(day.max,x+21,y+10,26,34),
    caption(words.rain,x+1,y+29,22),value(day.rain,x+1,y+38,22,22,{unit:'%',showUnit:true,valueIcon:'weather-rain-chance',color:'#A8CDFB'}),
    caption(words[metric.label],x+25,y+29,22),value(metric.cap,x+25,y+38,22,22,{unit:metric.unit,showUnit:!!metric.unit,rounding:metric.rounding,valueIcon:metric.icon,color:metric.label==='uv_max'?'#FFD38B':mint}));
  }else if(layout.rain){
   const chance=(cap,x,y,width,height)=>value(cap,x,y,width,height,{unit:'%',showUnit:true,valueIcon:'weather-rain-chance',color:'#A8CDFB'});
   for(let i=0;i<layout.count;i++){
    const day=source.forecast[i];
    if(id==='three-rain-rows'){
     const y=5+i*30;
     result.push(label(i,3,y+7,26,25),icon(day.condition,31,y+1,18),temp(day.max,52,y+6,22,32),chance(day.rain,76,y+7,22,29));
    }else if(id==='five-rain-footer'){
     const x=2+i*19.4;
     result.push(label(i,x,56,18.4,18),icon(day.condition,x+4.45,65,9.5),temp(day.max,x,79,18.4,23),chance(day.rain,x,89,18.4,20));
    }else{
     const step=94/layout.count,width=step-2,x=3+i*step,size=Math.min(width*0.70,22);
     const iconTop=26;
     // A square icon's height spans more of the 320 × 240 screen than its width.
     const temperatureTop=Math.round(iconTop+size*4/3+5);
     result.push(label(i,x,9,width,26),icon(day.condition,x+(width-size)/2,iconTop,size),temp(day.max,x,temperatureTop,width,layout.count===5?28:34));
     if(id==='three-rain-range')result.push(temp(day.min,x,temperatureTop+16,width,23),chance(day.rain,x,temperatureTop+29,width,24));
     else result.push(chance(day.rain,x,temperatureTop+21,width,layout.count===5?23:29));
    }
   }
  }else if(id==='today-full'){
   const words={
    nl:{max:'MAX',min:'MIN',rain_chance:'Regenkans',wind_now:'Wind nu',wind_max:'Wind max',wind_today:'Wind vandaag',humidity_now:'Vocht nu',uv_max:'UV max',solar_now:'Straling nu',sun_chance:'Zonkans',rain_total:'Neerslag',pressure_now:'Luchtdruk nu'},
    en:{max:'HIGH',min:'LOW',rain_chance:'Rain chance',wind_now:'Wind now',wind_max:'Wind max',wind_today:'Wind today',humidity_now:'Humidity now',uv_max:'UV max',solar_now:'Solar now',sun_chance:'Sun chance',rain_total:'Rain total',pressure_now:'Pressure now'},
    fr:{max:'MAX',min:'MIN',rain_chance:'Risque pluie',wind_now:'Vent act.',wind_max:'Vent max',wind_today:'Vent du jour',humidity_now:'Humid. act.',uv_max:'UV max',solar_now:'Soleil act.',sun_chance:'Chance soleil',rain_total:'Pluie jour',pressure_now:'Pression act.'},
   };
   const wordsFor=words[(settings.langCode||'en').split('-')[0].toLowerCase()]||words.en;
   const text=(key,x,y,width)=>({type:'text',text:wordsFor[key],x,y,width,fontSize:1,fontFamily:'roboto-condensed',align:1,textAlign:'center',color:mint});
   const day=source.forecast[0];
   result.push(label(0,4,2,92,23),icon(day.condition,3,15,23),temp(day.max,33,13,47,43),temp(day.min,33,32,47,29),text('max',80,17,18),text('min',80,35,18));
   const metrics=source.details.slice(0,6),columns=metrics.length<=4?2:3,rows=Math.ceil(metrics.length/columns),step=94/columns,rowHeight=46/rows;
   metrics.forEach((metric,i)=>{
    const row=Math.floor(i/columns),lastCount=metrics.length-row*columns,shift=row===rows-1&&lastCount<columns?(columns-lastCount)*step/2:0;
    const x=3+(i%columns)*step+shift,y=49+row*rowHeight,width=step-2;
    result.push(text(metric.label,x,y,width),value(metric.cap,x,y+8,width,Math.min(28,rowHeight*2.4-20),{showUnit:!!metric.unit,unit:metric.unit,rounding:metric.rounding,valueIcon:metric.icon}));
   });
  }else if(layout.quarter){
   const {x,y,stack}=layout.quarter,day=source.forecast[0];
   if(stack)result.push(icon(day.condition,x+12,y+1,24),temp(day.max,x+2,y+32,44,34));
   else result.push(icon(day.condition,x+2,y+8,22),temp(day.max,x+26,y+12,20,44));
  }else if(id==='five-footer'){
   for(let i=0;i<5;i++){
    const x=2+i*19.4,day=source.forecast[i];
    result.push(label(i,x,64,18.4,19),icon(day.condition,x+4.45,74,9.5),temp(day.max,x,88,18.4,22));
   }
  }else if(id==='now'){
   result.push(icon(source.current.condition,4,5,16),temp(source.current.temp,23,6,25,35));
  }else if(id==='today'){
   block(0,5,5,90,83);
   const rain=source.forecast[0].rain;
   if(rain)result.push(value(rain,30,88,40,23,{unit:'%',showUnit:true,valueIcon:'weather-rain-chance'}));
  }else if(layout.columns){
   const width=94/layout.count;
   for(let i=0;i<layout.count;i++)block(i,3+i*width,12,width-2,76);
  }else if(id==='three-rows'){
   for(let i=0;i<3;i++){
    const day=source.forecast[i],y=6+i*30;
    result.push(label(i,4,y+6,27,27),icon(day.condition,34,y,18),temp(day.max,56,y+2,38,31),temp(day.min,56,y+16,38,23));
   }
  }else{
   block(0,3,5,43,88);
   for(let i=1;i<5;i++)block(i,49+((i-1)%2)*25,4+Math.floor((i-1)/2)*47,23,44);
  }
  return result;
 }
 const radarLayouts=[
  {id:'rain-chart',name:'Buien — grafiek komende twee uur'},
  {id:'rain-next',name:'Buien — wanneer begint het?'},
  {id:'rain-next-chart',name:'Volgende bui'},
  {id:'rain-quarters',name:'Buien — per kwartier'},
  {id:'rain-totals',name:'Buien — neerslagsommen'},
 ];
 function radarElements(source,id,settings){
  const phrases={
   nl:{rain:'Regen',soon:'Regen op komst',dry:'Droog verwacht',unknown:'Geen gegevens',starts:'Begint om',until:'Verwachting tot',intensity:'Buien per kwartier · mm/h',sum:'Verwachte neerslag'},
   en:{rain:'Raining',soon:'Rain expected',dry:'Dry forecast',unknown:'No data',starts:'Starts at',until:'Forecast until',intensity:'Rain per quarter hour · mm/h',sum:'Expected rainfall'},
   fr:{rain:'Pluie',soon:'Pluie attendue',dry:'Temps sec prévu',unknown:'Pas de données',starts:'Début à',until:'Prévision jusqu’à',intensity:'Pluie par quart d’heure · mm/h',sum:'Précipitations prévues'},
  };
  const words=phrases[(settings.langCode||'en').split('-')[0].toLowerCase()]||phrases.en;
  const base=(x,y,width,fontBoxHeight)=>({x,y,width,fontBoxHeight,fontFamily:'roboto-condensed',fontPixels:'auto',align:1,textAlign:'center'});
  const text=(content,x,y,width,height=22)=>({type:'text',text:content,x,y,width,fontSize:height>26?2:1,fontFamily:'roboto-condensed',align:1,textAlign:'center',color:'#9DE8C9'});
  const value=(cap,x,y,width,height,unit='')=>({type:'value',source:source.id+'|'+cap,...base(x,y,width,height),rounding:1,unit,showUnit:Boolean(unit),color:'#FFFFFF'});
  const credit=text(source.provider,3,88,94,19);
  if(id==='rain-next-chart'){
   const labels=wordsFor(settings),status={...value('wet',4,13,92,28),textAlign:'left',nativeMedia:{
    options:[['rain','raining'],['soon','soon'],['dry','dry']].map(([match,key])=>({value:match,mode:'text',text:labels[key]})),
    fallback:{mode:'text',text:labels.unknown},
   }};
   const result=[caption(labels.forecast,4,4,58,19,'left','#FFFFFF'),caption(labels.twoHours,60,5,36,13,'right'),status,
    {...value('next_shower',4,27,90,30),textAlign:'left'},
    {...value('chart_series',14,45,81,72),rainChart:true,color:'#80C8FA'},
    value('chart_max',1,43,12,17),value('chart_mid',1,57,12,17),text('0',1,71,12,17)];
   [0,30,60,90,120].forEach((minutes,i)=>result.push(value('chart_time_'+minutes,7+i*19.3,77,16,17)));
   const place=source.device?.weather?.place?.name||source.name;
   return [...result,caption('mm/h',4,89,24,13),caption([source.provider,place].filter(Boolean).join(' · '),26,89,70,12,'right')];
  }
  if(id==='rain-chart'){
   const titles={nl:'Regen · komende twee uur',en:'Rain · next two hours',fr:'Pluie · deux prochaines heures'};
   const place=source.device?.weather?.place?.name || source.name || '';
   const result=[text(source.provider+' · '+place,3,2,94,22),text(titles[(settings.langCode||'en').split('-')[0]]||titles.en,3,12,94,22),
    {...value('chart_series',12,23,85,128),rainChart:true,color:'#40A9FF'},
    value('chart_max',1,19.5,10,17),value('chart_mid',1,46.25,10,17),text('0',1,72,10,17)];
   [0,30,60,90,120].forEach((minutes,i)=>result.push(value('chart_time_'+minutes,3+i*19.3,82,17,16)));
   result.push(text('mm/h',2,90,18,18),text('120 min',24,90,25,18),value('sum_120',50,90,47,22,'mm'));
   return result;
  }
  if(id==='rain-next'){
   const status={...value('wet',3,12,94,44),nativeMedia:{
    options:['rain','soon','dry'].map(key=>({value:key,mode:'text',text:words[key]})),
    fallback:{mode:'text',text:words.unknown},
   }};
   return [status,text(words.starts,4,52,44),text(words.until,52,52,44),value('next_rain',4,63,44,40),value('until',52,63,44,40),credit];
  }
  if(id==='rain-quarters'){
   const result=[text(words.intensity,2,3,96,25)];
   for(let i=0;i<8;i++){
    const x=3+i%4*24,y=i<4?23:54;
    result.push(text('+'+i*15+' min',x,y,22,22),value('band_'+i,x,y+10,22,36));
   }
   return [...result,credit];
  }
  const result=[text(words.sum,3,11,94,30)];
  [30,60,120].forEach((minutes,index)=>{
   const x=3+index*32;
   result.push(text(minutes+' min',x,34,30,27),value('sum_'+minutes,x,49,30,49,'mm'));
  });
  return [...result,credit];
 }
 function insert(editor,source,id,style,settings){
  if(editor?.kind!=='screens')throw Error('Selecteer een hoofdscherm.');
  const added=elements(source,id,style,settings);
  const suggestedBackground=id==='today-horizon'?added.shift().svg:undefined;
  const background=editor.item.backgroundId ? null : editor.item.background || suggestedBackground;
  if(editor.item.elements.filter(e=>!e.allScreens).length+added.length+Number(!!(editor.item.backgroundId||background))>40)throw Error('Maximaal 40 onderdelen per hoofdscherm.');
  const index=editor.item.elements.length;
  if(background)editor.item.background=background;
  editor.item.elements.push(...added);
  return source.radar?editor.item.elements.length-1:index;
 }
 return {providers,homeyDefaultId,isHomeyAppSource,icons,condition,formatter,dayLabel,sources,layouts,available,elements,insert,quarterMetric,dayparts,partKey,rangeReadings,rangeKey,rangeBounds,
  historyPrefix,isHistorySource,historyMetrics,pageTabs,pageViews,pageControls,pageLedColor,pageToday,stylePageElements,pageSources,supportsPageSource,pageSource,storedPageSource,pageElements,pageKeys,pageTabText,pageTodayAvailable};
});
