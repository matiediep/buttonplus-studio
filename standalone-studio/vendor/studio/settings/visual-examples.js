/* Interactive documentation. The example runs entirely in the browser. */
globalThis.StudioVisualExamples=(()=>{
 const pages={
  media:['Multimedia','speaker',DevicePages.templateStyle({kind:'media'}).accent,'Kies een speler of TV. Blader linksonder door de apparaten.'],
  lights:['Lampen','bulb-on','#FFD17B','Kies een lamp met een knop onder het scherm. Een oplichtend lampicoon betekent dat de lamp aan staat.'],
  coverings:['Raambekleding','curtains-open','#B9CFFF','Kies raambekleding met de knoppen onder het scherm. Blader linksonder door de apparaten.'],
  heat:['Verwarming','radiator','#FFAB8A','Kies een kamer onder het scherm. Gebruik Volgende of Vorige om door de kamers te bladeren.'],
  weather:['Weer','weather-mostly-sunny','#91BAFF','Vandaag zie je de minimum- en maximumtemperatuur en zes weergegevens.']
 };
 const heatRooms={
  'heat-living':{name:'Woonkamer',icon:'room-living',measured:19.5,target:20.5},
  'heat-kitchen':{name:'Keuken',icon:'room-kitchen',measured:20,target:21},
  'heat-bedroom':{name:'Slaapkamer',icon:'bed-double',measured:17.5,target:18},
  'heat-garage':{name:'Garage',icon:'room-garage',measured:13,target:15.5,modes:['off']},
  'heat-utility':{name:'Bijkeuken',icon:'room-laundry',measured:16.5,target:17}
 };
 const heatKeys=DevicePages.heatAdjustments.map(({label,color},side)=>[side?'heat-up':'heat-down',label,color]);
 const heatModes={
  eco:['Eco','plant','#A7DCBF'],
  off:['Uit','power','#A6B7C3'],
  schedule:['Schema','clock','#91BAFF'],
  defrost:['Vorstbeveiliging']
 };
 for(const room of Object.values(heatRooms)){
  room.modes??=Object.keys(heatModes);
  room.scheduledTarget=room.target;
  room.mode=room.modes.includes('schedule')?'schedule':'manual';
 }
 let heatRoom='',heatPage=0;
 const overviewPageSize=4;
 const colorLamp=(room,settings={})=>({
  room,on:false,dim:65,hue:280,tint:3000,saturation:70,mode:'tint',...settings
 });
 const lampRooms={
  'lamp-living':colorLamp(heatRooms['heat-living'],{on:true}),
  'lamp-kitchen':colorLamp(heatRooms['heat-kitchen'],{dim:80,tint:3600}),
  'lamp-bedroom':colorLamp(heatRooms['heat-bedroom'],{on:true,dim:30}),
  'lamp-garage':colorLamp(heatRooms['heat-garage']),
  'lamp-utility':colorLamp(heatRooms['heat-utility']),
  'lamp-bathroom':colorLamp({name:'Badkamer',icon:'room-bathroom'},{on:true,dim:50}),
  'lamp-office':colorLamp({name:'Werkkamer',icon:'room-office'},{dim:75,tint:4100})
 };
 const lampControls=DevicePages.lampModes;
 const lampPageCount=Math.ceil(Object.keys(lampRooms).length/overviewPageSize);
 const heatPageCount=Math.ceil(Object.keys(heatRooms).length/overviewPageSize);
 let lampId='',lampControl='on',lampPage=0;
 const coverAccent=pages.coverings[2];
 const covers={
  'cover-living':{name:'Woonkamer',room:'room-living',type:'curtain',position:35,setPosition:true,stop:true},
  'cover-office':{name:'Werkkamer',room:'room-office',type:'blind',position:50,setPosition:true,stop:true,tilt:30},
  'cover-bedroom':{name:'Slaapkamer',room:'bed-double',type:'shutter',position:100,setPosition:true},
  'cover-terrace':{name:'Terras',room:'sun',type:'awning',state:'Helemaal open',stop:true},
  'cover-kitchen':{name:'Keuken',room:'room-kitchen',type:'shade',position:75,setPosition:true},
  'cover-loft':{name:'Zolder',room:'home',type:'generic',state:'Gesloten'}
 };
 const coverPageCount=Math.ceil(Object.keys(covers).length/overviewPageSize);
 let coverId='',coverPage=0,coverControl='position',coverMotionTimer;
 const coverAdjustments={
  'cover-less':-5,
  'cover-more':5
 };
 const weatherTabs={
  today:['today-full','relative'],
  forecast:['five-temperature-ranges','short'],
  radar:['rain-chart']
 };
 const weatherDescriptions={
  forecast:'Vergelijk vanaf vandaag vijf dagen. Elke balk loopt van de minimum- tot de maximumtemperatuur op dezelfde schaal.',
  radar:'De balkjes tonen met voorbeeldgegevens hoe hard het de komende twee uur regent.'
 };
 const exampleTime=new Date(Date.UTC(2026,4,12,8,42));
 const weatherDays=[
  ['lichtbewolkt',18,-3,15],['bewolkt',15,8,30],['regen',14,7,85],
  ['halfbewolkt',17,8,20],['zonnig',20,10,5],
 ];
 const energyDevices={
  battery:{name:'Accu',icon:'battery',color:'#8BDEC0'},
  solar:{name:'Zonnepanelen',icon:'solar-panels',color:'#FFD17B'},
  charger:{name:'Laadpaal',icon:'charging',color:'#91BAFF'}
 };
 const energy={page:'overview',solarOn:true,chargeMode:'sun',boostUntil:0,pauseCharge:false,pauseDischarge:false};
 let energyEntry='energy-open';
 const energyAccent=DevicePages.energyAccent;
 const energyModes={off:'Uit',sun:'Zonneladen',boost:'Boost 2 uur'};
 const tracks=['Ochtendlicht','Open Horizon','Blauwe Maan'];
 const radioPresets=['NPO Radio 2','Sublime','Classic FM','Jazz24','Studio Sessions'];
 const mediaPlayers={
  'media-node':{name:'Bluesound NODE',icon:'speaker',system:'BluOS',on:true,playing:true,volume:35,track:0,favorites:radioPresets,group:2},
  'media-sonos-living':{name:'Sonos woonkamer',icon:'speaker',system:'Sonos',on:true,playing:false,volume:26,track:1,favorites:radioPresets.filter(name=>name!=='Jazz24'),group:1},
  'media-pulse':{name:'Bluesound PULSE',icon:'speaker',system:'BluOS',on:true,playing:false,volume:20,track:2,favorites:radioPresets,group:2},
  'media-sonos-kitchen':{name:'Sonos keuken',icon:'speaker',system:'Sonos',on:true,playing:false,volume:21,track:2,favorites:radioPresets.filter(name=>name!=='Jazz24'),group:1},
  'media-tv':{name:'TV woonkamer',icon:'tv',power:true,on:false,volume:18,source:'HDMI 1'},
  'media-flex':{name:'Bluesound FLEX',icon:'speaker',system:'BluOS',on:true,playing:false,volume:24,track:1,favorites:radioPresets},
  'media-tv-bedroom':{name:'TV slaapkamer',icon:'tv',power:true,on:true,volume:12,source:'HDMI 2'}
 };
 const mediaGroupLeaders=new Map([[1,'media-sonos-living'],[2,'media-node']]);
 const mediaPageSize=4;
 let mediaPage=0,mediaId='',mediaView='detail',favoriteIndex=0;
 let mediaAnchor='',mediaIndividual=false,mediaMemberPage=0;
 const player=()=>mediaPlayers[mediaId];
 const mediaMemberEntries=()=>Object.entries(mediaPlayers).filter(([,member])=>member.group&&member.group===mediaPlayers[mediaAnchor]?.group);
 const mediaSheets=(members=false)=>{
  const entries=members?mediaMemberEntries():DevicePages.mediaOverviewEntries(Object.entries(mediaPlayers),
   ([,member])=>member.group).map(entry=>entry.device);
  const capacity=members?mediaPageSize-1:mediaPageSize;
  return Array.from({length:Math.ceil(entries.length/capacity)},(_,i)=>entries.slice(i*capacity,(i+1)*capacity));
 };
 const mediaGroupDetail=()=>mediaAnchor&&mediaPlayers[mediaAnchor]?.group&&!mediaIndividual;
 const mediaDetailPlayers=()=>mediaGroupDetail()?mediaMemberEntries().map(([,member])=>member):[player()];
 const mediaFavoriteChoices=()=>[...new Set(mediaDetailPlayers().flatMap(member=>member.favorites||[]))];
 const playback=member=>mediaPlayers[mediaGroupLeaders.get(member.group)]||member;
 const radio=mediaPlayers['media-node'];
 const livingTv=mediaPlayers['media-tv'];
 const scenes={
  bed:[['Naar bed','bedtime','#A8CDFB'],['Wakker','bed-stretch','#FFD17B']],
  away:[['Afwezig','leave-home','#A7DCBF'],['Aanwezig','arrive-home','#A7DCBF']]
 };
 const home=['Aanwezig','home','#A7DCBF'];
 let presenceMode='home';
 let selected='',weatherView='today',returnRoute=null;
 const livingAccent='#A7CFF5';
 const livingLinks={
  'living-heat':{page:'heat',focus:'heat-up',prepare:()=>{heatRoom='heat-living';}},
  'living-lights':{page:'lights',focus:'lamp-setting-on',prepare:()=>{lampId='lamp-living';lampControl='on';}},
  'living-radio':{page:'media',focus:'media-playback',prepare:()=>openMedia('media-node')}
 };

 const t=source=>esc(studioT(source));
 const visualAction=action=>`data-visual-action="${esc(action)}"`;
 const button=(definition,side,active,attributes=visualAction,measured)=>{
  const right=side===1?' mini-button-right':'';
  if(!definition)return `<span class="mini-button${right}" aria-hidden="true"><span class="button-led-preview"></span><span class="mini-screen"></span></span>`;
  const [action,name,symbol,color='#C4DDE6',ledOn=false,symbolColor=color,labelColor=color,accessibleLabel,faceLayout]=definition;
  const lamp=lampRooms[action];
  const label=accessibleLabel?esc(accessibleLabel):lamp?`${t(name)} · ${t(lamp.on?'Aan':'Uit')}`:t(name);
  const selectable=Object.hasOwn(weatherTabs,action)||action.startsWith('heat-mode-')||action.startsWith('lamp-setting-')||action.startsWith('energy-mode-')||action.startsWith('energy-pause-')||action==='living-tv'||action.startsWith('media-group-')||action==='cover-tilt';
  return `<button type="button" class="mini-button${right}" ${attributes(action)} aria-label="${label}"${lamp||faceLayout==='media-control'?` title="${label}"`:''}${selectable?` aria-pressed="${active}"`:''}>
   <span class="button-led-preview${active||ledOn?' is-lit':''}" style="--button-led-color:${color}" aria-hidden="true"></span>
   <span class="mini-screen" aria-hidden="true">
    ${devicePageButtonFace(studioT(name),symbol,symbolColor,labelColor,faceLayout,false,side===1,measured)}
   </span></button>`;
 };
 const active=action=>action===presenceMode||selected==='weather'&&action===weatherView||
  selected==='heat'&&heatRoom&&action===`heat-mode-${heatRooms[heatRoom].mode}`||
  selected==='lights'&&lampId&&action===`lamp-setting-${lampControl}`||
  selected==='coverings'&&coverControl==='tilt'&&action==='cover-tilt'||
  selected==='energy'&&energyControlActive(action)||selected==='living'&&action==='living-tv'&&livingTv.on;
 const bars=(buttons,count=3,isActive=active,attributes)=>{
  const entries=Array.from({length:count*2},(_,i)=>buttons[i]&&[buttons[i][0],studioT(buttons[i][1]),null,null,buttons[i][8]]);
  const faces=previewButtonLayouts(entries.filter(Boolean));
  const key=i=>button(buttons[i],i%2,isActive(buttons[i]?.[0]),attributes,faces.get(entries[i]));
  return Array.from({length:count},(_,slot)=>`<div class="bar">${key(slot*2)}${key(slot*2+1)}</div>`).join('');
 };
 const menu=()=>[
  ['media','Radio','radio',pages.media[2]],['lights',...pages.lights.slice(0,3)],
  ['heat',...pages.heat.slice(0,3)],['weather',...pages.weather.slice(0,3)],
  ...Object.entries(scenes).map(([id,[enter,exit]])=>[id,...(presenceMode===id?exit:enter)]),
  ['coverings',...pages.coverings.slice(0,3)],['energy-menu','Energie','bolt',energyAccent]
 ];
 const returnButton=action=>[action,'Terug','back','#FFC38D',true];
 const back=returnButton('back');
 const displayKey=(side,definition,attributes=visualAction)=>{
  const css='display-key'+(side?' display-key-right':'');
  if(!definition)return `<span class="${css}" aria-hidden="true"><span class="button-led-preview"></span></span>`;
  const [action,name,color]=definition;
  return `<button type="button" class="${css}" ${attributes(action)} aria-label="${t(name)}" title="${t(name)}">
   <span class="button-led-preview is-lit" style="--button-led-color:${color}" aria-hidden="true"></span></button>`;
 };
 const lcd=(elements,values,status='',keys=[],attributes,background)=>{
  const display=elements.map(element=>element.source?.startsWith(SystemValues.id+'|')
   ?{...element,source:'visual-clock|'+element.source.slice(SystemValues.id.length+1)}:element);
  const read=({source})=>values.get(source?.startsWith('visual-clock|')
   ?SystemValues.id+'|'+source.slice('visual-clock|'.length):source);
  return `<div class="display-housing">
   <div class="screen firmware-display"${background?` style="background:${esc(background)}"`: ''}>${display.map(element=>elementHTML(element,null,false,read)).join('')}
    ${status}</div>
   ${displayKey(0,keys[0],attributes)}${displayKey(1,keys[1],attributes)}</div>`;
 };
 const fixture=()=>{
  const values=new Map();
  const bind=(source,capability)=>{values.set(source,capability);return source;};
  const choice=(id,value,name,units='')=>{
   const capability={id,value,units,type:typeof value};
   return {value:bind(`visual-device|${id}`,capability),capability,name:studioT(name),title:studioT(name)};
  };
  return {values,bind,choice};
 };

 function weatherScreen(template,demo,style='relative'){
  const id='visual-weather',settings={langCode:studioLanguage,timeZone:'UTC'};
  const bind=(cap,value)=>{
   demo.bind(id+'|'+cap,{type:typeof value,value});
   return cap;
  };
  const forecast=weatherDays.map(([condition,max,min,rain],index)=>{
   const label=WeatherTemplates.dayLabel(exampleTime,index,style,settings);
   demo.bind(`studio-system|weather-day-${index}-${style}`,{type:'string',value:label});
   return {condition:bind('condition-'+index,condition),max:bind('max-'+index,max),
    min:bind('min-'+index,min),rain:bind('rain-'+index,rain)};
  });
  const metrics=[
   [weatherDays[0][3],'rain_chance','%','weather-rain-chance',0],
   [3,'wind_today','Bft','weather-wind-speed',0],
   [68,'humidity_now','%','weather-humidity',0],
   [3.4,'uv_max','','weather-uv-index',1],
   [55,'sun_chance','%','weather-clear-day',0],
   [1018,'pressure_now','hPa','weather-pressure',0],
  ];
  const details=metrics.map(([value,label,unit,icon,rounding])=>({cap:bind(label,value),label,unit,icon,rounding}));
  const readings=WeatherTemplates.rangeReadings(weatherDays.map(([,max,min])=>({min,max})));
  const range=forecast.map((_,index)=>WeatherTemplates.rangeKey(index));
  const rangeScale=WeatherTemplates.rangeBounds;
  for(const key of [...range,...rangeScale])bind(key,readings[key]);
  const current={condition:forecast[0].condition,temp:bind('current',12)};
  // A page without a configured source can still demonstrate the three periods.
  const periods=template==='today-dayparts'?WeatherTemplates.dayparts.map((hour,i)=>({
   condition:forecast[i].condition,temp:bind('temperature-'+hour,[8,14,10][i]),rain:forecast[i].rain,
  })):undefined;
  return WeatherTemplates.elements({id,name:'De Bilt',current,forecast,details,range,rangeScale,periods},template,style,settings);
 }

 function rainScreen(demo,template){
  const source={id:'visual-radar',radar:true,provider:studioT('Buienradar'),name:studioT('Voorbeeld')};
  const now=exampleTime.getTime(),minutesPerSample=5;
  const rates=[0,0,0,.2,.8,2.1,3.5,4.8,3.7,2.3,1.2,.4,0,0,0,0,.4,1.3,2.8,1.6,.5,0,0,0];
  const points=rates.map((rate,index)=>[now+index*minutesPerSample*60000,rate]);
  const readings={...RainChart.readings(points,now),sum_30:0.3,sum_60:1.9,wet:'soon',next_rain:'08:57',next_shower:'15 min · 08:57',until:'09:42',
   ...Object.fromEntries(Array.from({length:8},(_,i)=>['band_'+i,Math.max(...rates.slice(i*3,i*3+3))])),sum_120:rates.reduce((total,rate)=>total+rate,0)*minutesPerSample/60};
  for(const [capability,value] of Object.entries(readings)){
   demo.bind(source.id+'|'+capability,{type:typeof value,value});
  }
  return WeatherTemplates.elements(source,template,'relative',{langCode:studioLanguage});
 }

 function clockElements(demo){
  const clock=SystemValues.capabilities({langCode:studioLanguage,timeZone:'UTC',dateFormat:'2-digit',
   monthFormat:'short',yearFormat:'numeric',timeFormat:'T24'},'',exampleTime,{},new Set(['time','date-short']));
  for(const capability of clock)demo.bind(SystemValues.id+'|'+capability.id,capability);
  return ScreenObjects.templates.find(template=>template.id==='top-left').elements;
 }

 function homeScreen(){
  const demo=fixture();
  const clockLayout=clockElements(demo);
  const [,condition,maximum,minimum]=weatherScreen('today',demo);
  const [label,icon,iconColor]=scenes[presenceMode]?.[0]||home;
  const symbol=elementHTML({type:'icon',icon,iconColor,x:81,y:5,width:13});
  const status=`<span role="img" aria-label="${t(label)}" title="${t(label)}">${symbol}</span>`;
  const indoorTemperature=20.5;
  const indoorColor=ValueColorScale.colorAt({stops:[
   {value:16,color:'#8BC8FF'},{value:20.5,color:'#FFBA80'},{value:27,color:'#FF8C75'}
  ]},indoorTemperature);
  const indoor={type:'text',text:new Intl.NumberFormat(studioLanguage).format(indoorTemperature)+' °C',
   x:74,y:24,width:26,boxHeight:22,fontFamily:'inter',fontPixels:20,textAlign:'center',
   color:indoorColor,textIcon:'temperature',iconColor:indoorColor};
  const frost={stops:[{value:-1,color:'#70BFFF'},{value:0,color:minimum.color}]};
  return lcd([...clockLayout,
   {...condition,x:6,y:43,width:30},
   {...maximum,x:37,y:40,width:30,fontBoxHeight:56,textAlign:'left'},
   {...minimum,x:37,y:64,width:30,fontBoxHeight:34,textAlign:'left',colorScale:frost},
   indoor],demo.values,status+`
    <div class="visual-energy-cue visual-living-cue" aria-hidden="true">${iconImage('previous',livingAccent)} ${t('Woonkamer')}</div>
    <div class="visual-energy-cue" aria-hidden="true">${t('Energie')} ${iconImage('next',energyAccent)}</div>`,
   [['living-open','Woonkamer openen',livingAccent],['energy-open','Energie openen',energyAccent]]);
 }

 const mediaLook=DevicePages.templateStyle({kind:'media'});
 const mediaColor=mediaLook.accent;
 const mediaControlBars=(keys,count,isActive,attributes,style=mediaLook,active=false)=>{
  const faces=keys.map(key=>{
   if(!key)return null;
   const [action,label,icon,ink,ledOn,,,accessibleLabel]=key;
   const more=action==='media-more';
   const category=action.startsWith('media-favorite-category:');
   const playback=icon==='play'||icon==='pause'||icon==='power';
   const stateColor=category||playback?((category?ledOn:active)?style.keyIconOn:style.keyIconOff):null;
   const color=stateColor||style.keyIcon||(more?DevicePages.moreArrow.color:category?ink:DevicePages.mediaControlColor(icon,style));
   const face=more?style.moreIcon:action.startsWith('media-favorite-category:')?null:
    ({play:style.playIcon,pause:style.pauseIcon,power:style.powerIcon,heart:style.favoriteIcon,'skip-back':style.previousIcon,
     'skip-next':style.nextIcon,back:style.backIcon,[DevicePages.MEDIA_GROUP_ICON]:style.groupButtonIcon||style.groupIcon})[icon];
   return [action,label,face||icon,color,ledOn,color,undefined,accessibleLabel,more?'arrow':'media-control'];
  });
  return bars(faces,count,isActive,attributes);
 };
 const mediaStatus=member=>!member.on?'Uit':playback(member).playing?'Speelt':member.source?'Aan':'Gepauzeerd';
 const mediaCaption=member=>{
  const current=playback(member);
  return current.favorite||tracks[current.track]||current.source;
 };
 const mediaMeta=member=>{
  const current=playback(member);
  return current.favorite?'Radio':current.source?'Bron':'Studio Sessions';
 };
 const iconBackButton=(action,color=mediaLook.back)=>[action,'Terug','back',color,false,color,undefined,undefined,'icon-only'];
 const openMedia=id=>{mediaId=id;mediaView='detail';mediaAnchor=mediaPlayers[id].group?id:'';mediaIndividual=false;};
 // Shows the same grouped sheet layout used by the live audio preview.
 function mediaOverview(demo,members=false){
  const sheets=mediaSheets(members);
  const current=Math.min(members?mediaMemberPage:mediaPage,sheets.length-1);
  const entries=sheets[current]||[];
  const keys=Array(mediaPageSize).fill(null);
  const cards=entries.map(([id,member],index)=>{
   const group=members?null:member.group;
   const status=mediaStatus(member);
   const {icon,color}=DevicePages.mediaOverviewButtonFace(member.icon,status==='Speelt'||status==='Aan',mediaLook);
   keys[index]=[members?'media-member:'+id:id,member.name,icon,color,false,color,color,undefined,'media-overview'];
   return {name:t(member.name),icon:member.icon,reading:t(status),on:status==='Speelt',status,group};
  });
  if(members)keys[mediaPageSize-1]=['media-groups','Kamers koppelen',DevicePages.MEDIA_GROUP_ICON,mediaColor,false,mediaColor,mediaColor,undefined,'lamp'];
  const last=current===sheets.length-1;
  const turn=sheets.length>1?[members?'media-member-page':'media-page',last?'Vorige':'Volgende',last?'previous':'next',mediaColor]:null;
  const content=lampOverviewMarkup(t(members?mediaPlayers[mediaAnchor].name:'Multimedia'),`${current+1} / ${sheets.length}`,cards,false,'media',mediaLook);
  return lcd([],demo.values,content)+bars([...keys,turn,iconBackButton(members?'media-detail':'back')]);
 }

 function mediaDisplay(title,icon,status,body,footer,adjustmentHints=false,style,group){
  const active=status==='Speelt'||status==='Aan';
  const color=style?(active?style.on:style.off):mediaColor;
  const playbackIcon=DevicePages.mediaPlaybackIcon(status);
  const statusIcon=playbackIcon&&((active?style?.iconOn:style?.iconOff)||playbackIcon);
  return `<div class="visual-light-display visual-light-detail visual-media-detail" style="background:${style?.background||'transparent'};color:${style?.text||'#F2F6F8'};--appearance-text:${style?.customText||'#DCEFF6'};--appearance-secondary:${style?.customOff||'#B6C9D4'};--lamp-color:${style?.accent||mediaColor};--lamp-status:${color}">
   <div class="visual-light-title">${iconImage(style?.icon||icon,style?.accent||mediaColor)}${mediaGroupBadgeMarkup(group,style?.accent||mediaColor,style?.groupBadgeIcon||style?.groupIcon)}<span>${t(title)}</span>
    ${statusIcon?`<span class="visual-light-state" role="img" aria-label="${esc(studioT(status))}"><span aria-hidden="true">${iconImage(statusIcon,color)}</span></span>`:
     status?`<span class="visual-light-state">${t(status)}</span>`:''}</div>
   ${body}<div class="visual-light-hints${adjustmentHints?' visual-light-adjustment-hints':''}">${footer}</div></div>`;
 }
 function mediaDetail(demo){
  const member=player(),current=playback(member);
  const playingNow=member.on&&current.playing;
  const canPlay=member.on&&typeof current.track==='number';
  const canSkip=canPlay&&!current.favorite;
  const playbackKey=canPlay?['media-playback',playingNow?'Pauze':'Afspelen',playingNow?'pause':'play']:null;
  const powerKey=member.power?['media-power',member.on?'Uitzetten':'Aanzetten','power']:null;
  const keys=[
   playbackKey||powerKey,
   member.on&&mediaFavoriteChoices().length?['media-favorites','Favorieten','heart',mediaColor]:null,
   canSkip?['media-previous','Vorig nummer','skip-back']:null,
   canSkip?['media-next','Volgend nummer','skip-next']:null,
   mediaGroupDetail()?['media-more','Meer',DevicePages.moreArrow.icon]:
    member.on&&member.system?['media-groups','Kamers koppelen',DevicePages.MEDIA_GROUP_ICON,mediaColor]:null,
   iconBackButton(mediaIndividual?'media-more':'media-overview')
  ];
  return mediaDeviceView({
   name:member.name,icon:member.icon,status:mediaStatus(member),meta:member.on?mediaMeta(member):'Uit',
   caption:member.on?mediaCaption(member):'—',group:member.group,grouped:mediaGroupDetail(),
   volume:Math.round(mediaDetailPlayers().reduce((sum,item)=>sum+item.volume,0)/mediaDetailPlayers().length)
  },keys,3,true);
 }
 function mediaDeviceView(member,keys,count,adjustable,attributes,style){
  const reading=`<div class="visual-media-reading">
   <span>${t(member.meta||'')}</span><strong>${t(member.caption||'—')}</strong></div>`;
  const waves=style?.volumeIcon?iconImage(style.volumeIcon,style.accent,40):ValueLayouts.meterSvg(ValueLayouts.volumeWaveLevel(member.volume),60,42,style?.accent||mediaColor,{style:'waves'});
  const volume=member.volume==null?'':`<span class="visual-media-volume"${member.grouped?` aria-label="${t('Groepsvolume')} ${member.volume}%"`:''}><span aria-hidden="true">${waves}</span>${member.volume}%</span>`;
  const hints=`<span>${adjustable?style?.lowerIcon?iconImage(style.lowerIcon,DevicePages.mediaVolumeDownColor):'−':''}</span>${volume}<span>${adjustable?style?.raiseIcon?iconImage(style.raiseIcon,'#FFB979'): '+':''}</span>`;
  const sideKeys=adjustable?[['media-volume-down','Volume −',DevicePages.mediaVolumeDownColor],['media-volume-up','Volume +','#FF9B51']]:[];
  return lcd([],new Map(),mediaDisplay(member.name,member.icon,member.status,reading,hints,adjustable,
   style&&{...style,icon:DevicePages.mediaPlayerIcon(member.icon,style)},member.group),sideKeys,attributes)+
   mediaControlBars(keys,count,()=>false,attributes,style,member.status==='Speelt'||member.status==='Aan');
 }
 function mediaFavoritesView(name,choice,position,keys,count,attributes,playing=false,style,
  {heading='Favorieten',icon='heart',browsable=true}={}){
  const reading=`<div class="visual-media-reading"><span>${esc(name)}</span>
   <strong>${esc(choice)}</strong>${playing?`<small>${t('Speelt')}</small>`:''}</div>`;
  const hints=browsable?`<span>${style?.favoritePreviousIcon?iconImage(style.favoritePreviousIcon,DevicePages.mediaVolumeDownColor,18):'‹'} ${t('Vorige')}</span>
   <span>${t('Volgende')} ${style?.favoriteNextIcon?iconImage(style.favoriteNextIcon,'#FFB979',18):'›'}</span>`:'';
  const sideKeys=browsable?[
   ['media-favorite-prev','Vorig favoriet',DevicePages.mediaVolumeDownColor],
   ['media-favorite-next','Volgende favoriet','#FF9B51'],
  ]:[];
  return lcd([],new Map(),mediaDisplay(heading,icon,position,reading,hints,false,{...style,icon}),sideKeys,attributes)+
   mediaControlBars(keys,count,()=>false,attributes,style,playing);
 }
 function mediaFavorites(){
  const member=player(),favorites=mediaFavoriteChoices();
  const choice=favorites[favoriteIndex];
  const current=playback(member);
  const playing=current.playing&&(current.favorite||'Studio Sessions')===choice;
  return mediaFavoritesView(studioT(member.name),studioT(choice),`${favoriteIndex+1}/${favorites.length}`,
   [['media-favorite-play',playing?'Pauze':'Afspelen',playing?'pause':'play',mediaColor],null,null,null,null,
    iconBackButton('media-detail')],3,undefined,playing);
 }
 function mediaGroupPeers(){
  const member=player();
  return Object.entries(mediaPlayers).filter(([id,other])=>id!==mediaId&&other.on&&other.system===member.system);
 }
 function leaveMediaGroup(member){
  const group=member.group;
  const leader=playback(member);
  const {playing,track,favorite}=leader;
  Object.assign(member,{playing,track,favorite});
  delete member.group;
  const peers=Object.entries(mediaPlayers).filter(([,other])=>other.group===group);
  const [id,next]=peers[0]||[];
  if(leader===member&&next)Object.assign(next,{playing,track,favorite});
  if(peers.length<2){
   if(next)delete next.group;
   mediaGroupLeaders.delete(group);
  }else if(leader===member){
   mediaGroupLeaders.set(group,id);
  }
 }
 function toggleMediaGroup(other){
  const member=player();
  if(other.group){
   const alreadyLinked=other.group===member.group;
   leaveMediaGroup(other);
   if(alreadyLinked)return;
  }
  if(!member.group){
   let group=1;
   while(mediaGroupLeaders.has(group))group++;
   member.group=group;
   mediaGroupLeaders.set(group,mediaId);
  }
  other.group=member.group;
 }
 function mediaGroups(demo){
  const member=player(),peers=mediaGroupPeers(),keys=Array(5).fill(null);
  const rows=peers.map(([id,other],index)=>{
   const linked=Boolean(member.group&&other.group===member.group);
   const action=linked?'Ontkoppelen':'Koppelen';
   const icon=DevicePages.mediaGroupActionIcon(linked);
   keys[index]=[`media-group-${id}`,other.name,icon,mediaColor,false,mediaColor,DevicePages.lampOverviewStyle.text,
    `${studioT(action)} · ${studioT(other.name)}`];
   return {name:t(other.name),icon:'speaker',reading:t(action),on:linked,statusIcon:icon,compactStatus:true};
  });
  const content=lampOverviewMarkup(t('Kamers koppelen'),t(member.system),rows,false,'group',mediaLook);
  return lcd([],demo.values,content)+mediaControlBars([...keys,iconBackButton(mediaGroupDetail()?'media-members-back':'media-detail')],3,action=>rows.some((row,index)=>row.on&&action===keys[index]?.[0]));
 }
 function mediaScreen(demo){
  if(!mediaId)return mediaOverview(demo);
  if(mediaView==='favorites')return mediaFavorites(demo);
  if(mediaView==='groups')return mediaGroups(demo);
  if(mediaView==='members'&&mediaMemberEntries().length)return mediaOverview(demo,true);
  return mediaDetail(demo);
 }

 const lampIcon=lamp=>lamp.on?'bulb-on':'bulb';
 const lampState=lamp=>lamp.on==null?'—':lamp.on?'Aan':'Uit';
 const lampAccent='#FFD17B';
 const lampStatusColor=lamp=>lamp.on?lampAccent:'#A6B7C3';
 const lampValue=(lamp,mode)=>mode==='on'?studioT(lampState(lamp)):
  lamp[mode]==null?'—':String(lamp.on===false&&mode==='dim'?0:lamp[mode])+lampControls[mode].unit;
 const rgbHex=channels=>'#'+channels.map(channel=>Math.round(channel).toString(16).padStart(2,'0')).join('');
 const lampTemperatureColor=value=>{
  const warm=[255,179,105],cool=[170,213,255];
  const fraction=((value??lampControls.tint.min)-lampControls.tint.min)/(lampControls.tint.max-lampControls.tint.min);
  return rgbHex(warm.map((channel,index)=>channel+(cool[index]-channel)*fraction));
 };
 const lampHueColor=(lamp,saturation=lamp.saturation)=>{
  const lightness=.72;
  const chroma=((saturation??100)/100)*Math.min(lightness,1-lightness);
  // Evaluate the HSL colour wave at the red, green and blue channel offsets.
  return rgbHex([0,8,4].map(offset=>{
   const phase=(offset+(lamp.hue??0)/30)%12;
   return 255*(lightness-chroma*clamp(Math.min(phase-3,9-phase),-1,1));
  }));
 };
 const lampColor=lamp=>lamp.mode==='hue'?lampHueColor(lamp):lampTemperatureColor(lamp.tint);
 const lampPagePosition=()=>`${lampPage+1} / ${lampPageCount}`;
 const overviewEntries=(items,page)=>Object.entries(items).slice(page*overviewPageSize,(page+1)*overviewPageSize);
 function overviewKeys(keys,page,pageCount,action,arrowLayout,backLayout=arrowLayout){
  const style=DevicePages.lampOverviewStyle;
  const goesBack=page===pageCount-1;
  const turn=pageCount>1?[action,goesBack?'Vorige':'Volgende',goesBack?'previous':'next',style.next,false,style.next,style.text,undefined,arrowLayout]:null;
  const slots=Array.from({length:overviewPageSize},(_,index)=>keys[index]||null);
  return [...slots,turn,['back','Terug','back',style.back,false,style.back,style.text,undefined,backLayout]];
 }

 function lampOverview(demo){
  const style=DevicePages.lampOverviewStyle;
  const entries=overviewEntries(lampRooms,lampPage);
  const keys=entries.map(([id,lamp])=>{
   const face=DevicePages.lampOverviewIcon(lamp.on);
   return [id,lamp.room.name,face.icon,face.color,false,face.color,style.text,undefined,'lamp-overview'];
  });
  const rooms=entries.map(([,lamp])=>{
   const {name,icon}=lamp.room;
   return {name:t(name),icon,reading:t(lampState(lamp)),on:lamp.on};
  });
  const display=lampOverviewMarkup(t('Lampen'),lampPagePosition(),rooms);
  return lcd([],demo.values,display)+bars(overviewKeys(keys,lampPage,lampPageCount,'lamps-page','arrow'));
 }

 const coverPagePosition=()=>`${coverPage+1} / ${coverPageCount}`;
 const coverIcons=cover=>DevicePages.coverArtwork({coverType:cover.type});
 const coverHalfIcon=cover=>DevicePages.coverHalfArtwork({coverType:cover.type});
 const coverIcon=cover=>{
  const [open,closed]=coverIcons(cover);
  if(cover.type==='shutter'&&cover.position>0&&cover.position<100)return coverHalfIcon(cover);
  return (cover.position!=null?cover.position===100:cover.state==='Gesloten')?closed:open;
 };
 function coverState(cover){
  if(cover.motion)return cover.motion.opening?'Gaat open':'Gaat dicht';
  if(cover.position===0)return 'Helemaal open';
  if(cover.position===100)return 'Gesloten';
  return cover.position!=null?'Gedeeltelijk open':cover.state;
 }
 const coverReading=cover=>cover.position!=null?`${cover.position}%`:studioT(coverState(cover));
 const coverPositionStyle={...DevicePages.lampOverviewStyle,card:'#1D2B39',cardOn:'#2A3552',on:coverAccent};
 function coverOverviewMarkup(){
  const rooms=overviewEntries(covers,coverPage).map(([,cover])=>({
   name:studioT(cover.name),icon:cover.room,statusIcon:coverIcon(cover),
   reading:coverReading(cover),on:coverState(cover)!=='Gesloten',compactStatus:true
  }));
  return lampOverviewMarkup(studioT(pages.coverings[0]),coverPagePosition(),rooms,false,'cover',coverPositionStyle);
 }
 function coverOverview(demo){
  const keys=overviewEntries(covers,coverPage).map(([id,cover])=>[
   id,cover.name,coverIcon(cover),coverState(cover)==='Gesloten'?coverPositionStyle.off:coverAccent,false,coverAccent,coverPositionStyle.text,undefined,'lamp-overview'
  ]);
  return lcd([],demo.values,coverOverviewMarkup())+
   bars(overviewKeys(keys,coverPage,coverPageCount,'covers-page','arrow'));
 }
 function coverDetailMarkup(cover){
  const tilt=coverControl==='tilt';
  const value=cover[coverControl];
  const state=coverState(cover);
  const reading=value==null?t(state):`${value}%`;
  const [open,closed]=coverIcons(cover);
  const scale=value==null?'':`<div aria-hidden="true" class="visual-light-scale" data-lamp-scale="dim" style="--position:${value}%"><span></span></div>`;
  return `<div class="visual-light-display visual-light-detail visual-cover-detail" style="--lamp-color:${coverAccent};--lamp-status:${coverAccent}">
   <div class="visual-light-title">${iconImage(coverIcon(cover),coverAccent)}<span>${t(cover.name)}</span>
    ${value==null?'':`<span class="visual-light-state">${t(state)}</span>`}</div>
   <div class="visual-light-reading">
    <span>${t(tilt?'Lamellenhoek':value==null?'Bewegingsstatus':'Positie')}</span>
    <div><strong>${reading}</strong></div>
    ${tilt||value==null?scale:`<div class="visual-cover-scale">${iconImage(open,coverAccent)}
     <span>0%</span>${scale}<span>100%</span>${iconImage(closed,coverAccent)}</div>`}
   </div>
   <div class="visual-light-hints visual-cover-hints" aria-hidden="true">${tilt||cover.setPosition&&cover.type!=='shutter'?'<span>−</span><span>+</span>':''}</div>
  </div>`;
 }
 function coverDetail(cover,demo){
  const position=coverControl==='position';
  const keys=Array(6).fill(null);
  const model={coverType:cover.type,adjustTilt:cover.tilt!=null,
   actions:['open','close',cover.setPosition?'set|demo|position|50':null,cover.stop?'stop':null]};
  const labels=DevicePages.coverLabels[studioLanguage]||DevicePages.coverLabels.en;
  for(const {id,slot} of DevicePages.coverButtons(model,{count:3})){
   const color=id==='stop'?'#FFC38D':id==='tilt'&&!position?'#FFB979':coverAccent;
   keys[slot]=['cover-'+id,labels[id],DevicePages.coverControlIcon(id,{},model),color,false];
  }
  keys[5]=['covers-back','Terug','back',coverPositionStyle.back,false,undefined,undefined,undefined,'arrow'];
  const adjustments=position&&(!cover.setPosition||cover.type==='shutter')?[]:[
   ['cover-less',position?'Open':'Minder kantelen','#79B9FF'],
   ['cover-more',position?'Dicht':'Meer kantelen','#FF9B51']
  ];
  return lcd([],demo.values,coverDetailMarkup(cover),adjustments)+bars(keys);
 }

 const heatPagePosition=()=>`${heatPage+1} / ${heatPageCount}`;
 const temperature=value=>new Intl.NumberFormat(studioLanguage,{minimumFractionDigits:1,maximumFractionDigits:1}).format(value)+' °C';
 const heatModeLabel=room=>heatModes[room.mode]?.[0]||'Handmatig';

 function heatOverview(demo){
  const style=DevicePages.templateStyle({kind:'heat'});
  const {background,card,off,text,accent}=style;
  const {icon,color}=DevicePages.heatOverviewButtonFace(style);
  const entries=overviewEntries(heatRooms,heatPage);
  const keys=entries.map(([id,room])=>[id,room.name,icon,color,false,color,text,
   `${studioT(room.name)} · ${studioT('Gemeten')} ${temperature(room.measured)} · ${studioT('Doel')} ${temperature(room.target)}`,'lamp-overview']);
  const cards=entries.map(([,room])=>`<div class="visual-light-room">
   <span class="visual-light-room-title">${iconImage(room.icon,off)}<span>${t(room.name)}</span></span>
   ${heatCardReadingsMarkup([temperature(room.measured),temperature(room.target)],{text,accent})}</div>`);
  const display=`<div class="visual-light-display visual-light-overview visual-heat-overview"
   style="background:${background};--lamp-tile:${card};--heat-accent:${accent}">
   <div class="visual-light-title">${t('Verwarming')}<span class="visual-light-page">${heatPagePosition()}</span></div>
   <div class="visual-light-rooms">${cards.join('')}</div></div>`;
  return lcd([],demo.values,display)+bars(overviewKeys(keys,heatPage,heatPageCount,'heat-page',undefined,'icon-only'));
 }

 function heatDetail(demo){
  const room=heatRooms[heatRoom],accent=pages.heat[2];
  const style=DevicePages.templateStyle({kind:'heat'});
  const frost=room.mode==='defrost'?DevicePages.heatModeFace(room.mode,true,style):null;
  const mode={label:studioT(heatModeLabel(room)),color:frost?.color||heatModes[room.mode]?.[2]||accent};
  const screen=heatDetailElements({...room,name:studioT(room.name),unit:'°C'},room.measured,room.target,style,mode);
  const keys=room.modes.map(id=>{
   if(id!=='defrost')return [`heat-mode-${id}`,...heatModes[id]];
   const {icon,color}=DevicePages.heatModeFace(id,room.mode===id,style);
   return [`heat-mode-${id}`,heatModes[id][0],icon,color];
  });
  keys[5]=iconBackButton('heat-back',style.back);
  return lcd(screen,demo.values,'',heatKeys)+bars(keys);
 }

 function lampDetail(lamp,mode,count,modes,attributes,style){
  const {name,icon}=lamp.room;
  const navigation=DevicePages.lampSceneKeys(studioLanguage);
  const backKey=['lamps-back','Terug','back',style?.back||DevicePages.lampOverviewStyle.back,false,undefined,undefined,undefined,'arrow'];
  if(lamp.choice){
   const reading=`<div class="visual-media-reading"><strong>${esc(lamp.choice.name)}</strong></div>`;
   const hints=`<span>‹ ${t('Vorige')}</span><span>${t('Volgende')} ›</span>`;
   const view=mediaDisplay(navigation.scenes[0],'room-living',lamp.choice.position,reading,hints,false,style);
   const actions=[['lamp-scene-left','Vorige','#79B9FF'],['lamp-scene-right','Volgende','#FF9B51']];
   const keys=Array(count*2).fill(null);
   keys[0]=['lamp-scene-apply',...navigation.apply,style?.on,false,undefined,style?.text];
   keys[keys.length-1]=backKey;
   return lcd([],new Map(),view,actions,attributes)+bars(keys,count,()=>false,attributes);
  }
  const control=lampControls[mode];
  const face=DevicePages.lampOverviewIcon(lamp.on,style);
  const statusColor=face.color;
  const accent=style?.on||lampAccent;
  const color=mode==='hue'?lampHueColor(lamp,100):
   mode==='saturation'?lampHueColor(lamp):
   mode==='tint'?lampTemperatureColor(lamp.tint):
   lampColor(lamp);
  const value=mode==='dim'&&lamp.on===false?0:lamp[mode];
  const position=mode==='on'?0:100*(value-control.min)/(control.max-control.min);
  const scale=mode==='on'?'':`<div aria-hidden="true" class="visual-light-scale" data-lamp-scale="${mode}" style="--position:${value==null?0:position}%;--lamp-hue:${lamp.hue||0}">
   ${value==null?'':'<span></span>'}</div>`;
  const readingIcon=mode==='on'?iconImage(face.icon,statusColor):
   mode==='dim'?iconImage(control.icon,accent):'<span class="visual-light-swatch" aria-hidden="true"></span>';
  const display=`<div class="visual-light-display visual-light-detail" style="background:${style?.background||'transparent'};color:${style?.text||'#F2F6F8'};--appearance-secondary:${style?.customOff||'#B6C9D4'};--lamp-color:${color};--lamp-status:${statusColor}">
   <div class="visual-light-title">${iconImage(style?.icon||icon,style?.off||'#A6B7C3')}<span>${t(name)}</span>
    <span class="visual-light-state">${iconImage(face.icon,statusColor)}${t(lampState(lamp))}</span></div>
   <div class="visual-light-reading"><span>${t(control.name)}</span>
    <div>${readingIcon}<strong>${esc(lampValue(lamp,mode))}</strong></div>
    ${scale}${lamp.sceneHint?`<small>${esc(lamp.sceneHint)}</small>`:''}</div>
   <div class="visual-light-hints visual-light-adjustment-hints" ${modes.includes(mode)?'':'hidden'} aria-hidden="true"><span>${mode==='on'?t('Uit'):'−'}</span><span>${mode==='on'?t('Aan'):'+'}</span></div>
  </div>`;
  const keys=Array.from({length:Math.max(0,count*2-1)},(_,index)=>{
   const id=lamp.roles?lamp.roles[index]:modes[index],item=lampControls[id];
   if(navigation[id])return ['lamp-scene-'+id,...navigation[id],style?.next,false,undefined,style?.text];
   return item?[`lamp-setting-${id}`,item.name,item.icon,id===mode?accent:style?.customOff,false,undefined,style?.customText]:null;
  });
  const adjustments=[['lamp-down',control.off||'Verlagen','#79B9FF'],['lamp-up',control.up||'Verhogen','#FF9B51']];
  return lcd([],new Map(),display,modes.includes(mode)?adjustments:[],attributes)+
   bars([...(lamp.roles?keys:DevicePages.lampDetailButtonOrder(keys)),backKey],
   count,action=>action===`lamp-setting-${mode}`,attributes);
 }

 function energyMode(){
  return energy.chargeMode==='boost'&&Date.now()>=energy.boostUntil?'sun':energy.chargeMode;
 }
 function energyControlActive(action){
  return action===`energy-mode-${energyMode()}`||action==='energy-pause-charge'&&energy.pauseCharge||
   action==='energy-pause-discharge'&&energy.pauseDischarge;
 }
 function energySnapshot(){
  const solar=energy.solarOn?4800:0,house=1200;
  const battery=solar>house?(energy.pauseCharge?0:600):(energy.pauseDischarge?0:-800);
  const surplus=solar-house-battery,mode=energyMode();
  const charger=mode==='boost'?7400:mode==='sun'&&surplus>=1400?Math.min(surplus,1800):0;
  return {solar,house,battery,charger,grid:charger-surplus,mode};
 }
 function energyValue(value,unit){
  const digits=unit==='€/kWh'?2:1;
  return new Intl.NumberFormat(studioLanguage,{maximumFractionDigits:digits,minimumFractionDigits:unit==='€/kWh'?2:unit==='kW'?1:0}).format(value)
   +DisplayModel.unitSuffix(unit,' ');
 }
 const kilowatts=watts=>energyValue(Math.abs(watts)/1000,'kW');
 const energyRow=(name,value,{icon,color,detail}={})=>`<div class="visual-energy-row">
  ${icon?iconImage(icon,color):''}<span>${t(name)}${detail?` <small>${t(detail)}</small>`:''}</span>
  <strong style="color:${color||'#F3F7F9'}">${esc(value)}</strong></div>`;
 const energyBack=returnButton('energy-overview');
 function energyScreen(demo){
  const {solar,house,battery,charger,grid,mode}=energySnapshot();
  const {page}=energy,device=energyDevices[page];
  const batteryStatus=battery>0?'Laden':battery<0?'Ontladen':'In rust';
  const chargerStatus=charger>0?'Laden':mode==='off'?'Uit':'Wacht op zon';
  const gridRow=index=>{
   const row=DevicePages.gridRows[index];
   const value=DisplayModel.value({type:'value',valueFormat:index?'grid-negative':'grid-positive'},
    {type:'number',value:grid,units:'W'},{langCode:studioLanguage});
   return energyRow(row.name,value,row);
  };
  const price=energyRow('Prijs nu',energyValue(.24,'€/kWh'));
  let rows,keys,status;
  switch(page){
   case 'battery':
    status=batteryStatus;
    rows=[energyRow('Accuniveau',energyValue(68,'%')),energyRow('Actueel vermogen',kilowatts(battery)),
     energyRow('Vandaag geladen',energyValue(5.4,'kWh')),energyRow('Vandaag ontladen',energyValue(2.1,'kWh'))];
    keys=[['energy-pause-charge','Laden pauzeren','battery-charging',device.color],
     ['energy-pause-discharge','Ontladen pauzeren','battery-discharging',device.color],null,null,null,energyBack];
    break;
   case 'solar':
    status=energy.solarOn?'Aan':'Uit';
    rows=[energyRow('Opwek nu',kilowatts(solar)),energyRow('Opwek vandaag',energyValue(18.6,'kWh')),
     gridRow(grid<0?1:0),price];
    keys=[['energy-solar-toggle',energy.solarOn?'Uitschakelen':'Inschakelen','power',device.color,energy.solarOn],null,null,null,null,energyBack];
    break;
   case 'charger':
    status=chargerStatus;
    rows=[energyRow('Laadmodus',studioT(energyModes[mode])),energyRow('Laadvermogen',kilowatts(charger)),
     energyRow('Deze sessie',energyValue(4.2,'kWh')),price];
    keys=[['energy-mode-off','Uit','stop',device.color],['energy-mode-sun','Zonneladen','sun',device.color],
     ['energy-mode-boost','Boost 2 uur','bolt',device.color],null,null,energyBack];
    break;
   default:
    rows=[
     gridRow(0),gridRow(1),
     energyRow('Zonnepanelen',kilowatts(solar),{...energyDevices.solar,icon:energy.solarOn?'solar-panels':'solar-panels-off'}),
     energyRow('Huisverbruik',kilowatts(house),{icon:'home',color:'#C4DDE6'}),
     energyRow('Accu',kilowatts(battery),{...energyDevices.battery,detail:batteryStatus}),
     energyRow('Laadpaal',kilowatts(charger),{...energyDevices.charger,detail:chargerStatus})
    ];
    keys=[...Object.entries(energyDevices).map(([id,{name,icon,color}])=>[`energy-${id}`,name,icon,color]),null,null,back];
  }
  const title=device?.name||'Energie';
  const left=[page==='overview'?'back':'energy-overview','Terug',energyAccent];
  const display=`<div class="visual-energy-display" data-energy-page="${page}" style="--energy-row-background:${DevicePages.gridColor}">
   <div class="visual-energy-title">${iconImage(device?.icon||'bolt',device?.color||energyAccent)}
    <span>${t(title)}</span>${status?`<small>${t(status)}</small>`:''}</div>
   <div class="visual-energy-rows">${rows.join('')}</div></div>`;
  const iconKeys=keys.map(key=>{
   if(!key)return null;
   const [action,name,icon,color,ledOn]=key;
   return [action,name,icon,color,ledOn,color,color,undefined,'icon-only'];
  });
  return lcd([],demo.values,display,[left])+bars(iconKeys);
 }

 function livingScreen(demo){
  const room=heatRooms['heat-living'],lamp=lampRooms['lamp-living'];
  const clock=clockElements(demo);
  const reading=(label,value)=>`<div><span>${t(label)}</span><strong>${esc(temperature(value))}</strong></div>`;
  const device=(name,icon,on,color)=>`<div><span>${iconImage(icon,on?color:'#A6B7C3')}${t(name)}</span>
   <strong style="color:${on?color:'#A6B7C3'}">${t(on?'Aan':'Uit')}</strong></div>`;
  const content=`<div data-visual-living>
   <div class="visual-living-title">${iconImage(room.icon,livingAccent)}${t(room.name)}</div>
   <div class="visual-living-readings">
    <div class="visual-living-temperature">${reading('Gemeten',room.measured)}${reading('Doeltemperatuur',room.target)}</div>
    <div class="visual-living-devices">
     ${device('Radio',playback(radio).playing?'speaker':'speaker-off',playback(radio).playing,mediaColor)}
     ${device('TV','tv',livingTv.on,livingAccent)}
     ${device('Lampen',lampIcon(lamp),lamp.on,lampColor(lamp))}
    </div>
   </div></div>`;
  const keys=[['living-heat','Verwarming','radiator',pages.heat[2]],['living-tv','TV','tv',livingAccent],
   ['living-lights','Lampen',lampIcon(lamp),lampStatusColor(lamp),lamp.on,lamp.on?lampColor(lamp):undefined],
   ['living-radio','Radio',playback(radio).playing?'speaker':'speaker-off',mediaColor,playback(radio).playing],null,back];
  return lcd(clock,demo.values,content,[null,['back','Terug',livingAccent]])+bars(keys);
 }

 function panelContents(){
  if(!selected){
   const keys=menu();
   return homeScreen()+bars(keys,keys.length/2);
  }
  const demo=fixture();
  switch(selected){
   case 'living':
    return livingScreen(demo);
   case 'energy':
    return energyScreen(demo);
   case 'media':
    return mediaScreen(demo);
   case 'lights':
    return lampId?lampDetail(lampRooms[lampId],lampControl,3,Object.keys(lampControls)):lampOverview(demo);
   case 'coverings':
    return coverId?coverDetail(covers[coverId],demo):coverOverview(demo);
   case 'heat':
    return heatRoom?heatDetail(demo):heatOverview(demo);
   case 'weather': {
    const [template,style]=weatherTabs[weatherView];
    const screen=weatherView==='radar'?rainScreen(demo,template):weatherScreen(template,demo,style);
    const tabs=WeatherTemplates.pageTabs.map(({id,name,icon})=>[id,name,icon,WeatherTemplates.pageLedColor]);
    const backColor=DevicePages.lampOverviewStyle.back;
    const keys=[...tabs,null,null,['back','Terug','back',backColor,false,backColor,backColor,undefined,'media-control']];
    return lcd(screen,demo.values)+bars(keys);
   }
  }
 }

 const description=()=>{
  if(selected==='living')return 'Bedien de TV direct of open de verwarming, lampen of radio van de woonkamer.';
  if(selected==='energy')return energy.page==='overview'
   ?'Kies Accu, Zonnepanelen of Laadpaal voor details. De cijfers en instellingen zijn voorbeelden.'
   :'Probeer de knoppen onder het scherm. Kies Terug om terug te gaan.';
  if(selected==='media'&&mediaId){
   if(mediaView==='favorites')return 'Blader met de knoppen naast het scherm. Druk op Afspelen om de gekozen favoriet te starten.';
   if(mediaView==='groups')return 'Druk op een compatibele speler om die te koppelen of los te maken.';
   return 'Het grote scherm toont wat er speelt. Regel het volume met de knoppen naast het scherm.';
  }
  if(selected==='lights'&&lampId)return 'Druk op Aan / uit om de lamp om te schakelen. Met de blauwe en oranje knop naast het scherm bedien je de gekozen instelling.';
  if(selected==='coverings'&&coverId)return covers[coverId].type==='shutter'?'':covers[coverId].setPosition||covers[coverId].tilt!=null
   ?'Tik op − of + om 5 procentpunt te verstellen. Houd de knop ingedrukt om verder te verstellen.'
   :covers[coverId].stop?'Kies Open of Dicht. Druk tijdens de beweging op Stop.':'Kies Open of Dicht.';
  if(selected==='heat'&&heatRoom)return 'Stel de doeltemperatuur in met de blauwe en oranje zijknoppen. Onder het scherm staan de beschikbare standen voor deze kamer.';
  if(selected==='weather'&&Object.hasOwn(weatherDescriptions,weatherView))return weatherDescriptions[weatherView];
  return pages[selected]?.[3]||'Je bent terug in het hoofdmenu.';
 };
 function view(){
  return `<section class="studio-visual-examples" aria-labelledby="visual-example-title">
   <h2 id="visual-example-title">${t('Probeer de knoppen zelf!')}</h2>
   <p>${t('Dit interactieve voorbeeld laat zien hoe je Button+ kunt gebruiken. Je kunt het ontwerp volledig zelf nabouwen met de schermen, knoppen en acties van Button+ Studio.')}</p>
   <div class="device visual-device" data-visual-panel>${panelContents()}</div>
   <p class="visual-example-description" data-visual-description role="status">${selected?t(description()):''}</p>
  </section>`;
 }

 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
 const changeTarget=step=>{
  const room=heatRooms[heatRoom];
  room.target=clamp(room.target+step,...DeviceTemplates.temperatureRange('°C'));
  room.mode='manual';
 };
 const selectHeatMode=mode=>{
  const room=heatRooms[heatRoom];
  if(!room.modes.includes(mode))return;
  room.mode=mode;
  if(mode==='schedule')room.target=room.scheduledTarget;
  if(mode==='eco')room.target=clamp(room.scheduledTarget-2,...DeviceTemplates.temperatureRange('°C'));
 };
 const changeLamp=(lamp,mode,direction)=>{
  const control=lampControls[mode];
  if(mode==='on'){
   lamp.on=direction>0;
   return;
  }
  const current=mode==='dim'&&!lamp.on&&direction>0?0:lamp[mode];
  if(mode==='dim'&&!lamp.on&&direction<0)return;
  const next=current+direction*control.step;
  if(mode==='dim'){
   lamp.on=next>0;
   if(!lamp.on)return;
  }
  lamp[mode]=control.wrap?(next+control.max+1)%(control.max+1):clamp(next,control.min,control.max);
  if(mode==='hue'||mode==='saturation')lamp.mode='hue';
  if(mode==='tint')lamp.mode='tint';
 };
 function refreshCoverScreen(panel=document.querySelector('[data-visual-panel]')){
  if(selected!=='coverings')return;
  const screen=panel?.querySelector('.firmware-display');
  if(screen)screen.innerHTML=coverId?coverDetailMarkup(covers[coverId]):coverOverviewMarkup();
 }
 function moveCover(target){
  const cover=covers[coverId];
  const start=cover.position;
  const state=target===0?'Helemaal open':'Gesloten';
  if(target===start||start==null&&cover.state===state){
   cover.motion=null;
   return;
  }
  cover.motion={start,target,opening:target<(start??50),startedAt:Date.now(),
   duration:start==null?2400:Math.max(600,Math.abs(target-start)*24)};
  coverMotionTimer??=setInterval(updateCoverMotion,100);
 }
 function updateCoverMotion(){
  const moving=Object.values(covers).filter(cover=>cover.motion);
  const current=selected==='coverings'?covers[coverId]:undefined;
  const announce=current?.motion;
  for(const cover of moving){
   const {start,target,startedAt,duration}=cover.motion;
   const progress=Math.min(1,(Date.now()-startedAt)/duration);
   if(start!=null)cover.position=Math.round(start+(target-start)*progress);
   if(progress===1){
    if(start==null)cover.state=target===0?'Helemaal open':'Gesloten';
    cover.motion=null;
   }
  }
  refreshCoverScreen();
  if(announce&&!current.motion){
   const status=document.querySelector('[data-visual-description]');
   if(status)status.textContent=summary();
  }
  if(moving.some(cover=>cover.motion))return;
  clearInterval(coverMotionTimer);
  coverMotionTimer=undefined;
 }
 function stopCover(){
  const cover=covers[coverId];
  if(!cover.motion)return;
  cover.motion=null;
  if(cover.position==null)cover.state='Staat stil';
 }
 function adjustCover(step,field=coverControl){
  const cover=covers[coverId];
  if(field==='position')cover.motion=null;
  cover[field]=clamp(cover[field]+step,0,100);
 }
 const openEnergy=entry=>{
  energyEntry=entry;
  energy.page='overview';
  selected='energy';
 };
 const changeTrack=direction=>{
  const current=playback(player());
  current.track=(current.track+tracks.length+direction)%tracks.length;
 };
 const actions={
  back:()=>{selected='';},
  'living-open':()=>{selected='living';},
  'living-tv':()=>{livingTv.on=!livingTv.on;},
  'energy-open':()=>openEnergy('energy-open'),
  'energy-menu':()=>openEnergy('energy-menu'),
  'energy-overview':()=>{energy.page='overview';},
  'energy-solar-toggle':()=>{energy.solarOn=!energy.solarOn;},
  'energy-pause-charge':()=>{energy.pauseCharge=!energy.pauseCharge;},
  'energy-pause-discharge':()=>{energy.pauseDischarge=!energy.pauseDischarge;},
  'media-page':()=>{mediaPage=(mediaPage+1)%mediaSheets().length;},
  'media-overview':()=>{mediaId='';mediaAnchor='';mediaIndividual=false;},
  'media-members-back':()=>{mediaView='members';},
  'media-member-page':()=>{mediaMemberPage=(mediaMemberPage+1)%mediaSheets(true).length;},
  'media-more':()=>{mediaId=mediaAnchor;mediaIndividual=false;mediaView='members';mediaMemberPage=0;},
  'media-detail':()=>{mediaView='detail';},
  'media-power':()=>{const member=player();member.on=!member.on;},
  'media-playback':()=>{const current=playback(player());current.playing=!current.playing;},
  'media-previous':()=>changeTrack(-1),
  'media-next':()=>changeTrack(1),
  'media-volume-down':()=>{for(const member of mediaDetailPlayers())member.volume=clamp(member.volume-DevicePages.defaultMediaVolumeStep,0,100);},
  'media-volume-up':()=>{for(const member of mediaDetailPlayers())member.volume=clamp(member.volume+DevicePages.defaultMediaVolumeStep,0,100);},
  'media-favorites':()=>{
   const member=player();
   favoriteIndex=Math.max(0,mediaFavoriteChoices().indexOf(playback(member).favorite));
   mediaView='favorites';
  },
  'media-favorite-prev':()=>{const count=mediaFavoriteChoices().length;favoriteIndex=(favoriteIndex+count-1)%count;},
  'media-favorite-next':()=>{favoriteIndex=(favoriteIndex+1)%mediaFavoriteChoices().length;},
  'media-favorite-play':()=>{
   const member=player(),current=playback(member);
   const choice=mediaFavoriteChoices()[favoriteIndex];
   const favorite=choice==='Studio Sessions'?undefined:choice;
   current.playing=!(current.playing&&current.favorite===favorite);
   current.favorite=favorite;
  },
  'media-groups':()=>{mediaView='groups';},
  'lamps-back':()=>{lampId='';},
  'lamps-page':()=>{lampPage=(lampPage+1)%lampPageCount;},
  'lamp-down':()=>changeLamp(lampRooms[lampId],lampControl,-1),
  'lamp-up':()=>changeLamp(lampRooms[lampId],lampControl,1),
  'covers-back':()=>{coverId='';},
  'covers-page':()=>{coverPage=(coverPage+1)%coverPageCount;},
  'cover-open':()=>moveCover(0),
  'cover-close':()=>moveCover(100),
  'cover-half':()=>moveCover(50),
  'cover-quarter':()=>moveCover(75),
  'cover-threeQuarter':()=>moveCover(25),
  'cover-stop':stopCover,
  'cover-tilt':()=>{coverControl=coverControl==='tilt'?'position':'tilt';},
  'cover-less':()=>adjustCover(coverAdjustments['cover-less']),
  'cover-more':()=>adjustCover(coverAdjustments['cover-more']),
  'heat-back':()=>{heatRoom='';},
  'heat-page':()=>{heatPage=(heatPage+1)%heatPageCount;},
  'heat-down':()=>changeTarget(-0.5),
  'heat-up':()=>changeTarget(0.5)
 };
 const summary=()=>{
  if(selected==='media'){
   if(!mediaId)return `${studioT('Multimedia')} · ${mediaPage+1} / ${mediaSheets().length}`;
   if(mediaView==='groups')return studioT(description());
   const member=player();
   if(mediaView==='favorites')return `${mediaFavoriteChoices()[favoriteIndex]} · ${favoriteIndex+1} / ${mediaFavoriteChoices().length}`;
   return `${studioT(member.name)} · ${member.on?(mediaCaption(member)||studioT(mediaStatus(member))):studioT('Uit')} · ${studioT('Volume')} ${member.volume}%`;
  }
  if(selected==='lights'){
   if(!lampId)return `${studioT('Lampen')} · ${lampPagePosition()}`;
   const lamp=lampRooms[lampId];
   return `${studioT(lamp.room.name)} · ${studioT(lampControls[lampControl].name)} · ${lampValue(lamp,lampControl)}`;
  }
  if(selected==='coverings'){
   if(!coverId)return `${studioT(pages.coverings[0])} · ${coverPagePosition()}`;
   const cover=covers[coverId];
   const reading=coverControl==='tilt'?`${studioT('Lamellenhoek')} ${cover.tilt}%`:
    cover.motion?studioT(coverState(cover)):coverReading(cover);
   return `${studioT(cover.name)} · ${reading}`;
  }
  if(selected==='heat'){
   if(!heatRoom)return `${studioT('Verwarming')} · ${heatPagePosition()}`;
   const room=heatRooms[heatRoom];
   return `${studioT(room.name)} · ${studioT('Doeltemperatuur')} ${temperature(room.target)} · ${studioT(heatModeLabel(room))}`;
  }
  return studioT(description());
 };
 const listeners=new AbortController();
 const listen={signal:listeners.signal};
 const holdKey=event=>event.target.closest?.('button:is([data-visual-action="cover-less"],[data-visual-action="cover-more"],[data-visual-action="cover-open"],[data-visual-action="cover-close"])');
 let hold,heldKey;
 function releaseHold(event){
  if(!hold||event&&event.pointerId!==hold.pointerId)return;
  clearTimeout(hold.timer);
  hold=undefined;
 }
 document.addEventListener('pointerdown',event=>{
  const key=holdKey(event);
  if(!key||event.button!==0||!event.isPrimary)return;
  const endpoint=['cover-open','cover-close'].includes(key.dataset.visualAction);
  if(endpoint&&!covers[coverId]?.setPosition)return;
  releaseHold();
  heldKey=null;
  key.setPointerCapture(event.pointerId);
  hold={pointerId:event.pointerId};
  const repeat=()=>{
   if(!key.isConnected||selected!=='coverings'||!coverId){
    releaseHold();
    return;
   }
   heldKey=key;
   if(endpoint)adjustCover(key.dataset.visualAction==='cover-open'?-5:5,'position');
   else adjustCover(coverAdjustments[key.dataset.visualAction]);
   refreshCoverScreen(key.closest('[data-visual-panel]'));
   hold.timer=setTimeout(repeat,500);
  };
  hold.timer=setTimeout(repeat,1000);
 },listen);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,releaseHold,listen);
 globalThis.addEventListener('blur',()=>releaseHold(),listen);
 document.addEventListener('contextmenu',event=>{if(holdKey(event))event.preventDefault();},listen);
 document.addEventListener('click',event=>{
  const key=event.target.closest('[data-visual-action]');
  const example=key?.closest('.studio-visual-examples');
  if(!example)return;
  if(heldKey===key&&event.detail>0){
   heldKey=null;
   example.querySelector('[data-visual-description]').textContent=summary();
   return;
  }
  const action=key.dataset.visualAction;
  const status=example.querySelector('[data-visual-description]');
  const panel=key.closest('[data-visual-panel]');
  if(!panel)return;
  const opensPage=Object.hasOwn(pages,action);
  const scene=scenes[action];
  const linkedPage=selected==='living'&&livingLinks[action];
  const returning=returnRoute&&(action==='back'||action==='lamps-back'||action==='media-overview'||action==='heat-back');
  let focusAction=action==='back'?(selected==='energy'?energyEntry:selected==='living'?'living-open':selected):action==='lamps-back'?lampId:action==='media-overview'?mediaId:action;
  if(returning){
   ({page:selected,action:focusAction}=returnRoute);
   returnRoute=null;
   lampId='';
   mediaId='';
   heatRoom='';
  }else if(linkedPage){
   returnRoute={page:selected,action};
   selected=linkedPage.page;
   linkedPage.prepare?.();
   focusAction=linkedPage.focus;
  }else if(opensPage){
   selected=action;
   if(action==='weather')weatherView='today';
   if(action==='media'){mediaId='';mediaPage=0;}
   if(action==='heat'){heatRoom='';heatPage=0;}
   if(action==='coverings'){coverId='';coverPage=0;}
   if(action==='lights'){
    lampId='';
    lampPage=0;
   }
  }
  else if(Object.hasOwn(scenes,action)){
   presenceMode=presenceMode===action?'home':action;
   for(const lamp of Object.values(lampRooms))lamp.on=presenceMode==='home';
  }else if(Object.hasOwn(weatherTabs,action))weatherView=action;
  else if(selected==='weather'&&action==='back'&&weatherView!=='today'){
   weatherView='today';
   focusAction='today';
  }else if(selected==='heat'&&Object.hasOwn(heatRooms,action)){
   heatRoom=action;
   focusAction='heat-up';
  }else if(selected==='heat'&&heatRoom&&action.startsWith('heat-mode-')){
   selectHeatMode(action.slice('heat-mode-'.length));
  }
  else if(Object.hasOwn(lampRooms,action)){
   lampId=action;
   lampControl='on';
   focusAction='lamp-setting-on';
  }else if(selected==='coverings'&&Object.hasOwn(covers,action)){
   coverId=action;
   coverControl='position';
   focusAction='cover-open';
  }else if(selected==='media'&&Object.hasOwn(mediaPlayers,action)){
   openMedia(action);
   focusAction=player().power?'media-power':'media-playback';
  }else if(selected==='media'&&action.startsWith('media-member:')){
   const id=action.slice('media-member:'.length);
   if(!mediaMemberEntries().some(([member])=>member===id))return;
   mediaId=id;
   mediaIndividual=true;
   mediaView='detail';
   focusAction='media-volume-down';
  }else if(selected==='media'&&action.startsWith('media-group-')){
   const id=action.slice('media-group-'.length);
   const other=mediaGroupPeers().find(([key])=>key===id)?.[1];
   if(!other)return;
   toggleMediaGroup(other);
  }else if(action.startsWith('lamp-setting-')){
   lampControl=action.slice('lamp-setting-'.length);
   if(lampControl==='on'){
    const lamp=lampRooms[lampId];
    lamp.on=!lamp.on;
   }
  }
  else if(selected==='energy'&&Object.hasOwn(energyDevices,action.slice('energy-'.length))&&action.startsWith('energy-')){
   energy.page=action.slice('energy-'.length);
   focusAction='energy-overview';
  }else if(selected==='energy'&&action.startsWith('energy-mode-')&&Object.hasOwn(energyModes,action.slice('energy-mode-'.length))){
   energy.chargeMode=action.slice('energy-mode-'.length);
   if(energy.chargeMode==='boost')energy.boostUntil=Date.now()+2*60*60*1000;
  }else if(Object.hasOwn(actions,action)){
   if(action==='energy-overview')focusAction=`energy-${energy.page}`;
   if(action==='energy-open'||action==='energy-menu')focusAction='energy-battery';
   if(action==='covers-back')focusAction=coverId;
   if(action==='heat-back')focusAction=heatRoom;
   if(action==='living-open')focusAction='living-heat';
   if(action==='media-favorites')focusAction='media-favorite-next';
   if(action==='media-groups'){
    const firstPeer=mediaGroupPeers()[0]?.[0];
    focusAction=firstPeer?`media-group-${firstPeer}`:'media-detail';
   }
   if(action==='media-detail')focusAction=`media-${mediaView}`;
   actions[action]();
  }
  else return;

  panel.innerHTML=panelContents();
  const atHome=presenceMode==='home';
  status.textContent=scene?studioT(atHome?'⟦0⟧ schakelt de voorbeeldlampen aan.':'⟦0⟧ schakelt de voorbeeldlampen uit.',
   {0:studioT(scene[atHome?1:0][0])}):
   opensPage||linkedPage||Object.hasOwn(lampRooms,action)||Object.hasOwn(heatRooms,action)||Object.hasOwn(covers,action)?studioT(description()):summary();
  const next=opensPage?panel.querySelector('button'):
   panel.querySelector(`[data-visual-action="${focusAction}"]`);
  next?.focus({preventScroll:true});

 },listen);
 function templateLampOverview(lamp,count,style){
  const {name,icon}=lamp.room;
  const room={name,icon,on:lamp.on,reading:studioT(lampState(lamp))};
  const keys=Array(Math.max(0,count*2-1)).fill(null);
  if(count){
   const face=DevicePages.lampOverviewIcon(lamp.on,style);
   keys[0]=['lamp-open',name,face.icon,face.color,lamp.on,undefined,style?.customText,undefined,'lamp-overview'];
   keys[keys.length-1]=['back','Terug','back',style?.back||DevicePages.lampOverviewStyle.back,false,undefined,undefined,undefined,'arrow'];
  }
  return lcd([],new Map(),lampOverviewMarkup(studioT('Lampen'),'1 / 1',[room],false,'tiles',style))+bars(keys,count,()=>false);
 }
 const templateWeather=(layout,look)=>{
  const demo=fixture();
  const screen=layout.startsWith('rain-')?rainScreen(demo,layout):
   weatherScreen(layout,demo,WeatherTemplates.layouts.find(choice=>choice.id===layout)?.forecastPage?'short':'relative');
  return lcd(WeatherTemplates.stylePageElements(screen,look),demo.values,'',[],undefined,look?.background);
 };
 function dispose(){
  releaseHold();
  clearInterval(coverMotionTimer);
  listeners.abort();
 }
 return {view,dispose,mediaDeviceView,mediaFavoritesView,lampDetail,templateLampOverview,templateWeather,colorLamp,changeLamp,lampModes:Object.keys(lampControls)};
})();
