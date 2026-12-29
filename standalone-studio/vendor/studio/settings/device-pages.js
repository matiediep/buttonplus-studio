/* Page templates and device bindings shared by the editor and the panel compiler. */
(function(root,factory){
 const model=factory(()=>typeof module==='object'&&module.exports?require('./weather-templates'):root.WeatherTemplates,
  typeof module==='object'&&module.exports?require('./icon-library'):root.IconLibrary,
  typeof module==='object'&&module.exports?require('./color-palette'):root.ColorPalette,
  // Only layout work needs the two glyph tables. CommonJS caches the first read.
  ()=>typeof module==='object'&&module.exports?require('./panel-font-metrics'):root.PanelFontMetrics,
  ()=>typeof module==='object'&&module.exports?require('./button-faces'):root.ButtonFaces,
  ()=>typeof module==='object'&&module.exports?require('./numeric-actions'):root.NumericActions,
  ()=>typeof module==='object'&&module.exports?require('./mqtt-model'):root.MqttModel,
  typeof module==='object'&&module.exports?require('./waste-templates'):root.WasteTemplates,
  typeof module==='object'&&module.exports?require('./car-template'):root.CarTemplate);
 if(typeof module==='object'&&module.exports)module.exports=model;
 else root.DevicePages=model;
})(globalThis,function(weather,icons,palette,fontMetrics,buttonFaces,numericActions,mqttModel,waste,car){
 'use strict';
 const EVENT_BASE=101;
 const LEGACY_DEVICE_LIMIT=30;
 const WIDE_DEVICE_LIST_BUILD=196;
 const WIDE_DEVICE_CONTEXT=128;
 const HOME_RETURN_BUILD=175;
 const MEDIA_VOLUME_HOLD_BUILD=205, MEDIA_VOLUME_REPEAT=31;
 const OVERVIEW_SHORTCUTS_BUILD=235;
 const overviewShortcuts={primary:224,close:225,lower:226,raise:227};
 const overviewShortcutCode=code=>mediaEvent(code)||code===COVER_STOP||code>=overviewShortcuts.primary&&code<=overviewShortcuts.raise;
 const lampPressEvent=code=>Number.isInteger(code)&&code>=230&&code<=240;
 const overviewAdjustment=code=>code>=232&&code<=239||code===overviewShortcuts.lower||code===overviewShortcuts.raise;
 const lampOverviewReadings={
  status:{label:'Verlichtingsstatus'},
  level:{label:'Dimniveau (%)',mode:'dim',source:'level'},
  hue:{label:'Kleurtoon (°)',mode:'hue',source:'hue'},
  temperature:{label:'Wittint (K)',mode:'tint',source:'temperature'},
  saturation:{label:'Verzadiging (%)',mode:'saturation',source:'saturation'},
 };
 const MAX_HOME_RETURN_SECONDS=86400;
 const validHomeReturnSeconds=seconds=>Number.isInteger(seconds)&&seconds>=0&&seconds<=MAX_HOME_RETURN_SECONDS;
 const deviceClass=device=>device.virtualClass||device.class;
 const lightRoomPrefix='studio-light-room:';
 const lightRoomId=zone=>lightRoomPrefix+zone;
 const isLightRoom=id=>typeof id==='string'&&id.startsWith(lightRoomPrefix)&&id.length>lightRoomPrefix.length;
 const isOverviewStatusBinding=binding=>binding.devicePage===true&&!!binding.valueMedia?.text;
 const CONTEXT_MIN=98;
 const contextFor=offset=>offset<27?EVENT_BASE+offset:CONTEXT_MIN+offset-27;
 const lampRepeat=code=>code>=20&&code<=27;
 const lampEvent=(code,button)=>code===19?button>=3:
  lampRepeat(code)?button===1+(code-20)%2:code>=9&&code<=18&&button===1+(code-9)%2;
 const isDeviceInput=(context,button,code=2)=>Number.isInteger(context)&&context>=(mediaEvent(code)||code===COVER_STOP||lampPressEvent(code)?WIDE_DEVICE_CONTEXT:CONTEXT_MIN)&&((code===2||code===29||code===30||code===228||lampPressEvent(code)||overviewShortcutCode(code)||mediaFavoriteCode(code)||mediaGroupCode(code))?button>=3:(code===28||code===MEDIA_VOLUME_REPEAT)?button===1||button===2:lampEvent(code,button));
 function layout(panel){
  const slots=panel.barSlots?.length===panel.count?panel.barSlots:Array.from({length:panel.count},(_,i)=>i+1);
  const keys=slots.flatMap(slot=>[slot*2+1,slot*2+2]);
  return {select:keys.slice(0,keys.length===2?1:-2),actions:keys.slice(0,keys.length===2?1:3),
   next:keys.length===2?2:keys.at(-2),back:keys.at(-1)};
 }
 const MAX_PAGES=64, MAX_BARS=5, MAX_BUTTONS=2*(MAX_BARS+1), EXTENDED_BARS_BUILD=214;
 const SWITCH_BUILD=212, SWITCH_LINKS_BUILD=213, LIST_SHORTCUT_BUILD=219;
 const SWITCH_TITLE='Vaste pagina · Onderdelen wisselen';
 const SWITCH_HINT='Voeg alleen onderdelen toe die je wilt vervangen. Lege velden behouden wat er op dat moment op het paneel staat.';
 const SWITCH_REQUIRED='Kies minstens één onderdeel om te vervangen.';
 const SWITCH_COUNT='Dit wisselsjabloon moet hetzelfde aantal knopmodules hebben als het paneel.';
 const kinds=['fixed','switch','detail','list','lamp','cover','media','heat','weather','energy','charger','waste','incidents','pin','car'];
 const pinLengths=Object.freeze([3,4,5,6]);
 /** Returns the chosen length or infers it from a uniform older credential table. */
 function panelPinLength(settings){
  if(pinLengths.includes(settings?.length))return settings.length;
  const rows=settings?.credentials;
  const length=rows?.[0]?.length;
  return Array.isArray(rows)&&pinLengths.includes(length)&&rows.every(row=>row?.length===length)?length:undefined;
 }
 // Keeps leading zeroes and bounds the list used by the panel.
 const pinCodesValid=codes=>Array.isArray(codes)&&codes.length>=1&&codes.length<=8&&
  codes.every(code=>typeof code==='string'&&/^[0-9]{3,6}$/.test(code))&&new Set(codes).size===codes.length;
 // Validates a stored secret verifier and the human-readable name used by audit events.
 const pinLockoutDefaults=Object.freeze({attempts:5,minutes:1});
 /** Checks the positive byte used for a PIN attempt limit or lockout duration. */
 const pinLockoutValueValid=value=>Number.isInteger(value)&&value>=1&&value<=255;
 const pinFieldValid=(value,max)=>typeof value==='string'&&!/[\p{Cc}]/u.test(value)&&new TextEncoder().encode(value).length<=max;
 const pinCredentialsValid=(rows,length)=>Array.isArray(rows)&&rows.length<=8&&rows.every(row=>row&&
  pinFieldValid(row.name,48)&&!!row.name.trim()&&pinLengths.includes(row.length)&&
  (length===undefined||row.length===length)&&
  /^[0-9a-f]{32}$/.test(row.salt)&&/^[0-9a-f]{64}$/.test(row.hash)&&Object.keys(row).length===4);
 const legacyPinCodesValid=codes=>Array.isArray(codes)&&codes.length>=1&&codes.length<=8&&
  codes.every(code=>typeof code==='string'&&/^[0-9]{4,8}$/.test(code))&&new Set(codes).size===codes.length;
 const incidentDefaultDays=28;
 const incidentDefaultRecentHours=72;
 const incidentHoursMax=0xffff;
 const INCIDENT_HOURS_BUILD=290;
 const incidentHoursError='Vul een geheel aantal uren in tussen 1 en 65535.';
 const incidentHoursFirmwareError='Voor aangepaste storingsduur is paneelfirmware 0.3.290 of nieuwer nodig.';
 const incidentHoursValid=value=>Number.isSafeInteger(value)&&value>=1&&value<=incidentHoursMax;
 /** Resolves and validates the display windows on a placed incident page. */
 function incidentDisplayHours(page){
  const recent=page?.incidentRecentHours??incidentDefaultRecentHours;
  const banner=page?.incidentBannerHours??null;
  if(!incidentHoursValid(recent)||(banner!==null&&!incidentHoursValid(banner)))throw Error(incidentHoursError);
  return {recent,banner};
 }
 const incidentCategoryLabels=Object.freeze({
  'homey:unavailable':'Onbeschikbaar','homey:battery':'Batterij laag','homey:alarm':'Apparaatalarm',
  'ha:unavailable':'Onbeschikbaar','ha:battery':'Batterij laag','ha:alarm':'Apparaatalarm',
  'studio:custom':'Eigen meldingen',
 });
 const incidentTone=id=>id?.endsWith(':unavailable')?1:id?.endsWith(':battery')?2:id?.endsWith(':alarm')?3:4;
 const incidentColors=['#A6B7C3','#FF8484','#FFD17B','#FF8484','#9FC9FF'];
 const incidentIcons=['warning','warning','battery-25','alarm','info'];
 // Record 23 v4 uses this fixed order. The first four roles match category tones 1–4.
 const incidentIconFields=[
  {key:'unavailableIcon',name:'Onbeschikbaar',icon:incidentIcons[1]},
  {key:'batteryIcon',name:'Batterij laag',icon:incidentIcons[2]},
  {key:'alarmIcon',name:'Apparaatalarm',icon:incidentIcons[3]},
  {key:'externalIcon',name:'Eigen meldingen en MQTT',icon:incidentIcons[4]},
  {key:'recentIcon',name:'Recent',icon:'clock'},{key:'allIcon',name:'Alles',icon:'menu'},
  {key:'deviceIcon',name:'Icoon bij meldingen'},
  {key:'backIcon',name:'Terug',icon:'back'},{key:'moreIcon',name:'Meer…',icon:'next'},
  {key:'nextIcon',name:'Volgende',icon:'next'},{key:'previousIcon',name:'Vorige',icon:'previous'},
  {key:'dismissIcon',name:'Afmelden',icon:'check'},{key:'confirmIcon',name:'Bevestigen',icon:'check'},
  {key:'permanentIcon',name:'Nooit meer',icon:'alarm'},
 ];
 const incidentDays=value=>value===undefined||value===null||Number.isSafeInteger(value)&&value>=1&&value<=3650;
 const incidentCategory=value=>Object.hasOwn(incidentCategoryLabels,value)||
  typeof value==='string'&&/^mqtt:[A-Za-z0-9._-]{1,80}$/.test(value);
 const incidentSourceId=value=>typeof value==='string'&&/^[A-Za-z0-9._-]{1,80}$/.test(value);
 const incidentText=(value,max)=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=max;
 /** Validates one exact broker topic and its incident interpretation. */
 function incidentTopicValid(entry){
  if(!entry||entry.allowUrgent!==undefined&&typeof entry.allowUrgent!=='boolean')return false;
  const path=entry.path??'';
  if(mqttModel().check({broker:entry.broker,topic:entry.topic,type:'text',format:path?'json':'plain',path}))return false;
  if(entry.mode===undefined||entry.mode==='snapshot')return !path;
  return entry.mode==='value'&&incidentText(entry.name,120)&&
   (entry.detail===undefined||typeof entry.detail==='string'&&entry.detail.length<=250)&&
   (entry.icon===undefined||typeof entry.icon==='string'&&/^[a-zA-Z0-9._-]{1,32}$/.test(entry.icon))&&
   incidentText(entry.activeValue,200)&&incidentText(entry.healthyValue,200)&&entry.activeValue!==entry.healthyValue&&
   (entry.expireSeconds===undefined||Number.isSafeInteger(entry.expireSeconds)&&entry.expireSeconds>=1&&entry.expireSeconds<=86400)&&
   (entry.startedAtPath===undefined||Boolean(path)&&!mqttModel().check({broker:entry.broker,topic:entry.topic,
    type:'text',format:'json',path:entry.startedAtPath}));
 }
 /** Accepts a named group or a legacy single JSON topic with the same category ID. */
 function incidentSourceValid(entry){
  if(!entry||!incidentSourceId(entry.id)||!incidentText(entry.name,80))return false;
  if(entry.topics===undefined)return incidentTopicValid(entry);
  return Array.isArray(entry.topics)&&entry.topics.length>=1&&entry.topics.length<=16&&
   entry.topics.every(topic=>topic&&incidentSourceId(topic.id)&&incidentTopicValid(topic)&&
    (topic.id!=='legacy'||topic.mode!=='value'))&&new Set(entry.topics.map(topic=>topic.id)).size===entry.topics.length;
 }
 const CHARGER_BUILD=197;
 const chargerDriver='homey:app:nl.sem.homey:sem';
 const chargerFace={name:'Laadpaal',icon:'charging',color:'#91BAFF'};
 const chargerControls=[
  {key:'twoHoursIcon',capability:'sem_charge_for',value:'2',name:'2 uur',icon:'bolt',color:'#FFCF73'},
  {key:'sixHoursIcon',capability:'sem_charge_for',value:'6',name:'6 uur',icon:'bolt',color:'#FFCF73'},
  {key:'dayIcon',capability:'sem_charge_for',value:'24',name:'24 uur',icon:'bolt',color:'#FFCF73'},
  {key:'solarOnlyIcon',capability:'sem_profile',value:'2',name:'Alleen zon',icon:'sun',color:'#FFE29A'},
  {key:'continuousIcon',capability:'sem_profile',value:'3',name:'Continu vandaag',icon:'charging',color:'#91BAFF'},
 ];
 const SCREEN_LED_BUILD=200, LIVE_SCREEN_LED_BUILD=207;
 const chargerPageBackground='#000000';
 const chargerPlanCapability='sem_charging_plan';
 const chargerForcedCapability='sem_forced';
 const chargerCancel={capability:'sem_resume',name:'Stop tijdelijk laden',icon:'next',color:'#FF9A9F',ledColor:'#FF0000'};
 // Resolve artwork on demand so controller startup keeps the catalogue unloaded.
 const gridIcon=()=>icons.svg('power-grid','#FFB389',28);
 // Each planning state has its own override even when two defaults share a glyph.
 const chargerModes=[
  {key:'gridIcon',value:'net',name:'Netladen',color:'#FFB389'},
  {key:'solarIcon',value:'solar',name:'Zonladen',icon:'sun',color:'#FFE29A'},
  {key:'forcedIcon',value:'forced',name:'Tijdelijk laden',icon:'charging',color:chargerFace.color},
  {key:'peakIcon',value:'peak_blocked',name:'Piekpauze',icon:'pause',color:'#FFB389'},
  {key:'blockedIcon',value:'blocked',name:'Geen laden',icon:'pause',color:'#B7C8D0'},
 ];
 const chargerPlanRows=5;
 const chargerDeviceId=id=>typeof id==='string'&&/^[^|\s]{1,128}$/.test(id);
 const compatibleChargerChoice=(capability,value)=>capability?.setable===true&&
  (value===true?capability.type==='boolean':capability.type==='enum'&&capability.values?.some(choice=>choice.id===value));
 function chargerDevices(catalog){
  if(catalog.homey!==true)return [];
  return (catalog.devices||[]).filter(device=>device.driverId===chargerDriver&&chargerDeviceId(device.id)&&
   device.capabilities?.some(cap=>cap.id===chargerPlanCapability&&cap.type==='string'&&cap.getable)&&
   chargerControls.every(({capability,value})=>compatibleChargerChoice(device.capabilities.find(cap=>cap.id===capability),value)))
   .sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 }
 function parseChargerAction(action){
  const [kind,deviceId,capability,value,...extra]=action.split('|');
  if(kind!=='charger'||extra.length||!chargerDeviceId(deviceId))return null;
  if(capability===chargerCancel.capability&&value==='true')return {deviceId,capability,value:true};
  return chargerControls.some(control=>control.capability===capability&&control.value===value)?
   {deviceId,capability,value}:null;
 }
 /** Resolve each action icon independently of its position on the connected panel. */
 function chargerKeys(panel,template){
  const appearance=template?.appearance||{};
  const available=navigationKeys(panel);
  const back=layout(panel).back||2;
  const bars=available.slice(2).filter(button=>button!==back);
  const click=[...bars,1].map(button=>[button,'click']);
  const extra=[[1,'double'],[1,'longpress'],[2,'longpress'],[2,'triple']];
  const positions=[...click,...extra];
  const cancel=back===2?{button:1,gesture:'triple'}:{button:2,gesture:'click'};
  return [...chargerControls.map(({key,...control},index)=>{
   const [button,gesture]=positions[index];
   return {...control,icon:appearance[key]||control.icon,button,gesture,action:'charger|'+template.device+'|'+control.capability+'|'+control.value};
  }),{...chargerCancel,...cancel,icon:appearance.cancelIcon||(cancel.button===1?'back':chargerCancel.icon),cancel:true,action:'charger|'+template.device+'|'+chargerCancel.capability+'|true'},
   {button:back,gesture:'click',back:true,...chargerIcons.backIcon,icon:appearance.backIcon||chargerIcons.backIcon.icon}];
 }
 /** Builds the charging schedule with the template's resolved display colors. */
 function chargerElements(template,translate,keys,look=templateStyle(template)){
  const bounds=(x,y,width,boxHeight)=>({x:x/3.2,y:y/2.4,width:width/3.2,boxHeight});
  const text=(name,x,y,width,height,size,color=look.text,textAlign='left')=>({type:'text',
   text:translate(name),fontFamily:'inter',fontPixels:size,color,textAlign,...bounds(x,y,width,height)});
  const icon=(name,color,x,y,size)=>({type:'icon',icon:name,iconColor:color,...bounds(x,y,size,size)});
  const sideKeys=keys.filter(key=>key.button<=2&&!key.cancel);
  const cancel=keys.find(key=>key.cancel);
  const grouped=sideKeys.length>2;
  const planSource=template.device+'|'+chargerPlanCapability;
  const planValue=(format,x,y,width,height,size,color,align)=>({...text('',x,y,width,height,size,color,align),type:'value',
   source:planSource,valueFormat:'charger-plan-'+format,showLabel:false,showUnit:false});
  const rowColor=look.card;
  const faces=look.chargerFaces||templateStyle({...template,kind:'charger'}).chargerFaces;
  const modes=chargerModes.map(({key,value,color})=>{
   const {icon,svg}=faces[key];
   return svg?{value,svg}:{value,icon,color};
  });
  const row=(index)=>{
   const height=grouped?19:24;
   const y=(grouped?40:43)+index*(height+3);
   return [
    {type:'rectangle',color:rowColor,radius:5,...bounds(12,y,296,height)},
    planValue('day-'+index,18,y,64,height,13,look.off),
    planValue('time-'+index,83,y,101,height,15),
    {type:'mediaMap',source:planSource,valueFormat:'charger-plan-icon-'+index,chargerPlanIcon:true,
     options:modes,fallback:{hidden:true},matte:rowColor,...bounds(185,y+(height-18)/2,18,18)},
    planValue('mode-'+index,208,y,93,height,13,look.text,'right'),
   ];
  };
  return [
   icon(faces.titleIcon.icon,chargerFace.color,13,11,25),text('Laadplanning',46,8,260,30,24),
   ...Array.from({length:chargerPlanRows},(_,index)=>row(index)).flat(),
   planValue('more',17,grouped?148:178,286,18,13,look.off),
   ...(cancel?[
    {type:'mediaMap',source:template.device+'|'+chargerForcedCapability,
     color:cancel.color,fontFamily:'inter',fontPixels:20,...bounds(cancel.button===1?36:72,217,218,23),
     textAlign:cancel.button===1?'left':'right',
     options:[{value:'true',mode:'text',text:(cancel.gesture==='triple'?'3× ':'')+translate(cancel.name)}],
     fallback:{hidden:true}},
    {type:'mediaMap',source:template.device+'|'+chargerForcedCapability,
     ...bounds(cancel.button===1?12:294,216,24,24),
     options:[{value:'true',icon:cancel.icon,color:cancel.color}],fallback:{hidden:true}},
   ]:[]),
   ...[1,2].flatMap(button=>sideKeys.filter(key=>key.button===button).flatMap((key,index)=>{
    const x=button===1?14:164,width=142;
    const y=grouped?166+16*index:201;
    const prefix={double:'2× ',triple:'3× ',longpress:translate('Vasthouden')+' '}[key.gesture]||'';
    const left=button===1;
    if(key.back)return [icon(key.icon,key.color,x+width-20,y-1,20)];
    const size=grouped?13:16;
    const label=text('',left?x+17:x,y,width-17,19,size,key.color,left?'left':'right');
    return [icon(key.icon,key.color,left?x:x+width-13,y+3,13),
     {...label,text:fitChargerLabel(prefix+translate(key.name),width-17,size)}];
   })),
  ];
 }
 function fitChargerLabel(label,width=126,size=22){
  const words=label.trim().split(/\s+/);
  while(words.length>1&&panelLabelWidth(words.join(' '),size,fontMetrics().inter)>width)words.pop();
  return words.join(' ');
 }
 function energyChargerLink(state,panel,page){
  return navigationKeys(panel).map(button=>({button,...navigationEntry(page,button)})).find(link=>{
   const destination=panel.pages?.find(candidate=>candidate.enabled&&candidate.id===link.page);
   return !link.templateButton&&resolve(state,destination?.templateId)?.kind==='charger';
  });
 }
 function energyChargerPosition(panel,page,template,firmwareBuild){
  const details=energyDetailViews(template,firmwareBuild);
  const keys=energyKeys(panel,page,templateStyle(template),details,true,firmwareBuild>=TEMPLATE_HOME_BUILD);
  const available=navigationKeys(panel);
  const battery=keys.find(key=>key.view==='battery')?.button;
  const ordered=battery?[battery+2,...available.filter(button=>button>battery&&button!==battery+2),...available.filter(button=>button<=battery)].filter(button=>available.includes(button)):
   [...available.slice(2),...available.slice(0,2)];
  const unused=(button,gesture)=>!navigationEntry(page,button)&&!page.deviceLinks?.[button-1]&&
   !keys.some(key=>key.button===button&&(key.gesture===gesture||key.back&&gesture==='double'));
  const dedicated=ordered.find(button=>unused(button,'click'));
  if(dedicated)return {button:dedicated,gesture:'click'};
  for(const gesture of ['longpress','triple','double']){
   const button=ordered.find(button=>unused(button,gesture));
   if(button)return {button,gesture};
  }
 }
 /** Use the energy page's charger symbol for its link without changing the charger page itself. */
 const energyChargerKey=(link,look)=>link&&{...(look?.energyFaces.chargerIcon||chargerFace),button:link.button,gesture:link.gesture,target:link.page,charger:true};
 const gridPowerSource='studio-energy|net_power';
 const isEnergyValueFormat=format=>['grid-positive','grid-negative','solar-today','battery-percent','battery-positive','battery-negative','car-charge-power','energy-flow-power'].includes(format);
 const gridColor=palette.templateColor({},palette.templateColors.energy.card);
 const energyAccent=palette.templateColor({},palette.templateColors.energy.gridExport);
 const energyIcons={
  homeIcon:{name:'Huis',icon:'home',color:'#84D9FF'},
  gridIcon:{name:'Elektriciteitsnet',get svg(){return gridIcon();},color:'#FFB389'},
  chargerIcon:chargerFace,
  pricesIcon:{name:'Stroomprijzen',glyph:'€',color:'prices'},
  titleIcon:{name:'Energie',icon:'bolt',color:'title'},
  gridImportIcon:{name:'Netafname',icon:'down',color:'gridImport'},
  gridExportIcon:{name:'Teruglevering',icon:'up',color:'gridExport'},
  solarIcon:{name:'Zonnepanelen',icon:'solar-panels',color:'solar'},
  todayIcon:{name:'Opwek vandaag',icon:'sun',color:'solar'},
  batteryIcon:{name:'Accu’s',icon:'battery',color:'battery'},
  chargeIcon:{name:'Accu laden',icon:'battery-charging',color:'battery'},
  dischargeIcon:{name:'Accu ontladen',icon:'battery-discharging',color:'batteryDischarge'},
  backIcon:{name:'Terug',icon:'back',color:'back'},
 };
 // Share the editor defaults with the rendering definitions, leaving the grid drawing automatic.
 const chargerIcons={
  titleIcon:{...chargerFace,name:'Laadplanning'},
  ...Object.fromEntries([...chargerModes,...chargerControls].map(({key,name,icon,svg,color})=>[key,{name,icon,svg,color}])),
  cancelIcon:{name:chargerCancel.name,color:chargerCancel.color},
  backIcon:{...energyIcons.backIcon,color:'#FFC38D'},
 };
 const MAX_SOLAR=4;
 const batteryId='studio-battery';
 const batterySources={charge:batteryId+'|charge',discharge:batteryId+'|discharge',level:batteryId+'|level'};
 const BATTERY_FLOW_BUILD=204;
 const batteryLevelStops=[['batteryLow',10],['batteryMiddle',25],['batteryHigh',40]];
 const batteryThresholds=appearance=>batteryLevelStops.map(([key,value])=>appearance?.[key+'At']??value);
 const validBatteryThresholds=points=>points.every((value,i)=>Number.isInteger(value)&&value>=0&&value<=100&&(!i||value>points[i-1]));
 const solarId='studio-solar';
 const solarUnits={power:{w:1,kw:1000,mw:1000000},today:{wh:.001,kwh:1,mwh:1000}};
 const solarSource=(kind,sources)=>solarId+'|'+kind+':'+encodeURIComponent(JSON.stringify(sources));
 function solarSpec(source){
  if(typeof source!=='string'||source.length>4000||!source.startsWith(solarId+'|'))return null;
  const [kind,encoded]=source.slice(solarId.length+1).split(':');
  if(!Object.hasOwn(solarUnits,kind)||!encoded)return null;
  try{
   const sources=JSON.parse(decodeURIComponent(encoded));
   return Array.isArray(sources)&&sources.length>0&&sources.length<=MAX_SOLAR&&
    sources.every(value=>typeof value==='string'&&/^[^|]{1,128}\|[^|]{1,128}$/.test(value)&&!value.startsWith(solarId+'|'))&&
    new Set(sources).size===sources.length?{kind,sources}:null;
  }catch{return null;}
 }
 function solarUnit(kind,units){
  return solarUnits[kind]?.[String(units||'').toLowerCase()];
 }
 function solarReading(source,read){
  const spec=solarSpec(source);
  return spec?aggregateEnergy(spec.kind,spec.sources.map(key=>[key,1]),source,read):null;
 }
 const energySensor=source=>typeof source==='string'&&/^[^|]{1,128}\|[^|]{1,128}$/.test(source)&&
  ![solarId,batteryId,'studio-energy'].includes(source.split('|')[0]);
 function aggregateEnergy(unit,inputs,source,read){
  const total=inputs.reduce((sum,[key,sign])=>{
   const reading=read(key),factor=solarUnit(unit,reading?.units);
   return factor&&Number.isFinite(reading?.value)?sum+Math.max(0,sign*reading.value*factor):NaN;
  },0);
  return {id:source.split('|')[1],type:'number',value:Number.isFinite(total)?total:null,
   units:unit==='power'?'W':'kWh',getable:true};
 }
 const energyFlowId='studio-energy-flow';
 const energyFlowColors={green:'#8EE9BB',orange:'#FFB389',red:'#FF626A',idle:'#7D8C93'};
 const optionalPositivePower=2, chargerState=3, chargerFeedback=4;
 function overviewCharger(devices){
  const choices=[];
  for(const device of devices||[]){
   if(!chargerDeviceId(device.id)||![device.class,device.virtualClass].includes('evcharger'))continue;
   const caps=device.capabilitiesObj||Object.fromEntries((device.capabilities||[]).map(cap=>[cap.id,cap]));
   const source=id=>caps[id]?.getable?device.id+'|'+id:undefined;
   const sem=device.driverId===chargerDriver;
   const power=[sem?'sem_charger_power':'measure_power','measure_power'].find(id=>
    source(id)&&caps[id].type==='number'&&solarUnit('power',caps[id].units));
   const status=caps.evcharger_charging_state?.type==='enum'?source('evcharger_charging_state'):undefined;
   // PowerWizard publishes measured charging on this capability. Other drivers may expose a control switch.
   const feedback=sem&&caps.evcharger_charging?.type==='boolean'?source('evcharger_charging'):undefined;
   choices.push({id:device.id,power:power&&source(power),status,feedback});
  }
  const score=charger=>Number(Boolean(charger.power))+Number(Boolean(charger.status||charger.feedback));
  return choices.sort((a,b)=>score(b)-score(a)||Number(Boolean(b.status))-Number(Boolean(a.status))||
   a.id.localeCompare(b.id))[0];
 }
 const energyFlowSource=(kind,terms)=>energyFlowId+'|'+kind+':'+encodeURIComponent(JSON.stringify(terms));
 function energyFlowSpec(source){
  if(typeof source!=='string'||source.length>4000||!source.startsWith(energyFlowId+'|'))return null;
  const [kind,encoded]=source.slice(energyFlowId.length+1).split(':');
  if(!['power','direction','house','charger-direction'].includes(kind)||!encoded)return null;
  try{
   const terms=JSON.parse(decodeURIComponent(encoded));
   if(terms!==null&&(!Array.isArray(terms)||!terms.length||terms.length>(kind==='house'?9:8)||
     !terms.every(term=>Array.isArray(term)&&term.length===3&&energySensorSource(term[0])&&
       (term[1]===1||term[1]===-1)&&
       (term[2]===0||term[2]===1||kind==='house'&&term[2]===optionalPositivePower||
        kind==='charger-direction'&&[chargerState,chargerFeedback].includes(term[2])))))return null;
   return {kind,terms,sources:[...new Set(terms?.map(([source])=>source))]};
  }catch{return null;}
 }
 const energySensorSource=source=>typeof source==='string'&&/^[^|]{1,128}\|[^|]{1,128}$/.test(source)&&
  ![solarId,energyFlowId].includes(source.split('|')[0]);
 const derivedSources=source=>car?.dependencies(source)||energyFlowSpec(source)?.sources||solarSpec(source)?.sources||coverStateSpec(source)?.slice(0,3).filter(Boolean)||[source];
 function templateBindingSources(binding){
  return [binding.source,binding.valueMedia?.meter?.reference].filter(Boolean).flatMap(derivedSources);
 }

 function energyFlowReading(source,read){
  const spec=energyFlowSpec(source);
  if(!spec)return null;
  const {kind,terms}=spec;
  let watts=terms===null?NaN:0;
  let charging;
  for(const [key,sign,mode] of terms||[]){
   const reading=read(key);
   if(mode===chargerState||mode===chargerFeedback){
    const status=reading?.value;
    if(mode===chargerState&&typeof status==='string'&&status.startsWith('plugged_'))charging=status==='plugged_in_charging';
    if(mode===chargerFeedback&&typeof status==='boolean')charging=status;
    continue;
   }
   const factor=solarUnit('power',reading?.units);
   const power=factor&&Number.isFinite(reading?.value)?reading.value*factor:NaN;
   if(mode===optionalPositivePower&&!Number.isFinite(power))continue;
   watts+=sign*(mode?Math.max(0,power):power);
  }
  const valid=Number.isFinite(watts);
  const direction=kind==='direction'||kind==='charger-direction';
  return {id:source.split('|')[1],type:direction?'string':'number',getable:true,units:direction?'':'W',
   value:kind==='charger-direction'?(charging??(valid&&watts>=1)?'in':'idle'):
    !valid?null:direction?(watts>=1?'in':watts<=-1?'out':'idle'):
    kind==='house'?(watts>=-1?Math.max(0,watts):null):Math.abs(watts)};
 }
 const derivedReading=(source,read)=>coverStateSpec(source)?coverStateReading(coverStateSpec(source),read):energyFlowReading(source,read)||solarReading(source,read);
 function energyFlowElements(template,translate,look,back,charger,compact){
  const solar=template.solar?.length?template.solar.map(installation=>[installation.power,1,1]):[];
  const net=template.exportSource?[[template.gridSource,1,1],[template.exportSource,-1,1]]:
   [[template.gridSource,template.reverseGrid?-1:1,0]];
  const battery=template.battery;
  const storage=battery?batteryFlowTerms(battery,-1):[];
  const source=(kind,terms)=>energyFlowSource(kind,terms.every(([key])=>energySensorSource(key))?terms:null);
  const bounds=(x,y,w,h)=>({x:x/3.2,y:y/2.4,width:w/3.2,boxHeight:h});
  const label=(name,x,y,w,h=18,fontPixels=15,textAlign='center')=>({type:'text',text:translate(name),fontPixels,
   fontFamily:'inter',color:look.text,textAlign,...bounds(x,y,w,h)});
  const icon=(face,x,y,size)=>({type:'icon',icon:face.icon,iconColor:face.color,...bounds(x,y,size,size)});
  const power=(kind,terms,x,y,w)=>({...label('—',x,y,w,22,19),type:'value',showUnit:false,
   valueFormat:'energy-flow-power',source:source(kind,terms)});
  const arrowPath=(line,head,color)=>`<path d="${line} ${head}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  const rails=[];
  const arrow=(terms,x,y,w,h,line,ends,colors,kind='direction',idleHeads=Object.values(ends).join(' '))=>{
   rails.push({x,y,w,h,svg:arrowPath(line,idleHeads,energyFlowColors.idle)});
   const options=Object.entries(ends).map(([value,head])=>({value,
    svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${look.background}"/>${arrowPath(line,head,colors[value])}</svg>`}));
   return {type:'mediaMap',source:source(kind,terms),energyArrow:true,matte:look.background,
    color:look.text,...bounds(x,y,w,h),options,fallback:{hidden:true}};
  };
  const {green,orange,red}=energyFlowColors;
  const faces=look.energyFaces;
  const houseTerms=[...solar,...net,...storage];
  const chargerPower=charger?.power;
  if(chargerPower&&!houseTerms.some(([key])=>key===chargerPower))houseTerms.push([chargerPower,-1,optionalPositivePower]);
  const chargingTerms=[
   ...(chargerPower?[[chargerPower,1,0]]:[]),
   ...(charger?.status?[[charger.status,1,chargerState]]:charger?.feedback?[[charger.feedback,1,chargerFeedback]]:[]),
  ];
  const bottom=compact?152:charger?160:167;
  const houseTop=charger?77:92;
  const houseIconTop=charger?78:98;
  const houseValueTop=charger?114:136;
  const solarArrowHeight=houseTop-60;
  const chargerArrowTop=138;
  const chargerArrowHeight=bottom-chargerArrowTop;
  const chargerArrowTip=chargerArrowHeight-3;
  const chargerArrowHead=`M4 ${chargerArrowTip-5} L9 ${chargerArrowTip} 14 ${chargerArrowTip-5}`;
  const bend=bottom-119;
  const batteryArrow=battery&&arrow(storage,55,111,64,bend+5,
   `M62 7 H30 Q7 7 7 29 V${bend}`,{in:'M57 2 L62 7 57 12',out:`M2 ${bend-5} L7 ${bend} 12 ${bend-5}`},{in:orange,out:green});
  const gridArrow=arrow(net,201,111,64,bend+5,
   `M2 7 H34 Q57 7 57 29 V${bend}`,{in:'M7 2 L2 7 7 12',out:`M52 ${bend-5} L57 ${bend} 62 ${bend-5}`},{in:orange,out:green});
  const solarArrow=solar.length&&arrow(solar,151,60,18,solarArrowHeight,`M9 2 V${solarArrowHeight-3}`,
   {in:`M4 ${solarArrowHeight-8} L9 ${solarArrowHeight-3} 14 ${solarArrowHeight-8}`},{in:green},'direction','');
  const chargerArrow=chargingTerms.length&&arrow(chargingTerms,151,chargerArrowTop,18,chargerArrowHeight,
   `M9 2 V${chargerArrowTip}`,{in:chargerArrowHead},{in:red},'charger-direction');
  // Reuse the house card's image slot for the inactive connections.
  const cardHeight=charger?60:79;
  const x=Math.min(118,...rails.map(rail=>rail.x));
  const y=Math.min(houseTop,...rails.map(rail=>rail.y));
  const w=Math.max(202,...rails.map(rail=>rail.x+rail.w))-x;
  const h=Math.max(houseTop+cardHeight,...rails.map(rail=>rail.y+rail.h))-y;
  const backdrop=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">
   <rect x="118" y="${houseTop}" width="84" height="${cardHeight}" rx="9" fill="${look.card}"/>
   ${rails.map(rail=>`<g transform="translate(${rail.x} ${rail.y})">${rail.svg}</g>`).join('')}
  </svg>`;
  return [
   label('Energie',16,12,105,22,19,'left'),
   {type:'image',svg:backdrop,matte:look.background,...bounds(x,y,w,h)},
   ...(solarArrow?[icon(faces.solarIcon,147,11,26),power('power',solar,110,37,100),solarArrow]:[]),
   ...(battery?[batteryArrow,icon(faces.batteryIcon,49,bottom,26),
    power('power',storage,14,bottom+28,96)]:[]),
   gridArrow,faces.gridIcon.icon?icon(faces.gridIcon,244,bottom,28):
    {type:'image',svg:faces.gridIcon.svg,matte:look.background,...bounds(244,bottom,28,28)},
   power('power',net,210,bottom+28,96),
   icon(faces.homeIcon,142,houseIconTop,36),power('house',houseTerms,119,houseValueTop,82),
   ...(charger?[
    ...(chargerArrow?[chargerArrow]:[]),
    icon(faces.chargerIcon,146,bottom,28),
    ...(chargerPower?[power('power',[[chargerPower,1,1]],112,bottom+28,96)]:[]),
   ]:[]),
   ...back.map(button=>label('Terug',button===1?15:231,220,73,18,15,button===1?'left':'right')),
  ];
 }
 const VIEW_HISTORY_BUILD=197;
 const TEMPLATE_HOME_BUILD=201;
 const SIBLING_VIEW_BUILD=201;
 const PRICE_CHART_BUILD=206;
 const PRICE_MARKER_BUILD=230;
 const priceId='studio-energy-prices';
 const isPriceSource=source=>typeof source==='string'&&source.startsWith(priceId+'|');
 const isPriceClockSource=source=>isPriceSource(source)&&/^today_(?:position|current)(?:@|$)/.test(source.slice(priceId.length+1));
 const energyPriceFields=[
  ['supplierSurchargeCtPerKwh','Leveranciersopslag incl. btw (ct/kWh)'],
  ['energyTaxCtPerKwh','Energiebelasting (ct/kWh)'],
  ['energyVatPercent','Btw (%)'],
 ];
 const energyTaxBasis='energyTaxExcludesVat';
 const defaultEnergyVatPercent=21;
 const energyPriceSettings=[...energyPriceFields.map(([name])=>name),energyTaxBasis];
 const validEnergyPriceAmount=value=>typeof value==='number'&&Number.isSafeInteger(Math.trunc(value));
 function parseEnergyPriceAmount(input){
  const text=String(input??'').trim();
  if(!text)return undefined;
  if(!/^[+-]?(?:[0-9]+(?:[.,][0-9]+)?|[.,][0-9]+)$/.test(text))return NaN;
  const amount=Number(text.replace(',','.'));
  return validEnergyPriceAmount(amount)?amount:NaN;
 }
 const validEnergyPriceField=(name,value)=>name===energyTaxBasis?typeof value==='boolean':
  validEnergyPriceAmount(value)&&(name!=='energyVatPercent'||value>=0&&value<=100);
 function energyPriceTariff(template){
  const consumer=energyPriceFields.some(([name])=>validEnergyPriceField(name,template[name]));
  const factor=consumer?1+(template.energyVatPercent??defaultEnergyVatPercent)/100:1;
  const tax=template.energyTaxCtPerKwh??0;
  const offset=(template.supplierSurchargeCtPerKwh??0)+tax*(template[energyTaxBasis]?factor:1);
  return {consumer,factor,offset};
 }
 const energyPriceTitle=consumer=>consumer?'Consumentenprijs incl. btw':'Marktprijs excl. btw';
 const priceTemplateMarker='@template:';
 function priceTemplateId(source){
  if(!isPriceSource(source))return undefined;
  const index=source.indexOf(priceTemplateMarker);
  if(index<0)return undefined;
  try{return decodeURIComponent(source.slice(index+priceTemplateMarker.length))||undefined;}catch{return undefined;}
 }
 const pricesChanged=(before,after)=>energyPriceSettings.some(name=>before?.[name]!==after?.[name]);
 const isPriceView=view=>view==='today'||view==='tomorrow';
 const energyDetailViews=(template,firmwareBuild=0)=>[
  ...(template.solar?.length?['solar']:[]),...(template.battery?['battery']:[]),
  ...(firmwareBuild>=PRICE_CHART_BUILD?['today','tomorrow']:[]),
 ];
 function energyKeys(panel,page,look=templateStyle({kind:'energy'}),details=['solar'],viewHistory=false,homeShortcut=false,chargerLink,state){
  const home=panel.pages&&startPage(panel)?.id;
  const backButton=layout(panel).back;
  const configuredHome=home&&navigationTarget(page,backButton||2)===home;
  const free=navigationKeys(panel).filter(key=>(!(state?activeNavigationEntry(state,panel,page,key):navigationEntry(page,key))||chargerLink?.button===key&&chargerLink.gesture!=='click')&&!page.deviceLinks?.[key-1]);
  const prices=details.includes('today');
  if(prices)details=details.filter(view=>!isPriceView(view));
  const detailFace=view=>view==='solar'?look.energyFaces.solarIcon:view==='battery'?look.energyFaces.batteryIcon:
   look.energyFaces.pricesIcon;
  const preferred=[...free.filter(key=>key>2),...free.filter(key=>key<=2).reverse()];
  // Convert the home link from already generated starter designs to a Back action.
  const starterHome=viewHistory&&configuredHome&&page.templateId?.startsWith('starter-');
  const historyButton=viewHistory&&(starterHome||free.includes(backButton||2)?backButton||2:preferred.at(-1));
  const homeKey=historyButton?{button:historyButton,gesture:'click',back:true,...look.energyFaces.backIcon}:
   !viewHistory&&backButton&&configuredHome?{button:backButton,gesture:'click',target:home,...look.energyFaces.backIcon}:null;
  if(historyButton){
   const detailButtons=preferred.filter(key=>key!==historyButton);
   if(prices&&detailButtons.length>details.length){
    const bars=detailButtons.filter(button=>button>2);
    const side=detailButtons.filter(button=>button<=2).sort((a,b)=>a-b);
    const primary=[...bars,...side];
    const energy=details.map((view,index)=>({button:primary[index]||historyButton,
     gesture:primary[index]?'click':index?'triple':'longpress',view,...detailFace(view)}));
    const priceButton=primary[details.length];
    const sides=side.filter(button=>!energy.some(key=>key.button===button)&&button!==priceButton);
    const tabKeys=sides.length===2?sides.map((button,index)=>({button,gesture:'click',view:index?'tomorrow':'today',
     chartTab:true,name:index?'Morgen':'Vandaag',color:look.text})):
     [{button:priceButton,gesture:'double',view:'tomorrow',
       name:'Morgen',color:look.text}];
    return [...energy,{button:priceButton,gesture:'click',view:'today',...detailFace('today')},...tabKeys,homeKey];
   }
   if(!detailButtons.length&&details.length){
    return [...details.map((view,index)=>({button:historyButton,gesture:homeShortcut?(index?'longpress':'triple'):(index?'triple':'double'),view,
     ...(view==='solar'?look.energyFaces.solarIcon:look.energyFaces.batteryIcon)})),homeKey];
   }
   return [...details.map((view,index)=>({button:detailButtons[index]||detailButtons[0],
    gesture:detailButtons[index]?'click':'double',view,
    ...(view==='solar'?look.energyFaces.solarIcon:look.energyFaces.batteryIcon)})),homeKey];
  }
  if(!preferred.length||!details.length)return homeKey?[homeKey]:[];
  const keys=details.map((view,index)=>({button:preferred[index]||preferred[0],
   gesture:preferred[index]?'click':'double',view,
   ...(view==='solar'?look.energyFaces.solarIcon:look.energyFaces.batteryIcon)}));
  const unused=free.filter(key=>!keys.some(entry=>entry.button===key));
  const back=unused.findLast(key=>key>2)||unused[0];
  const overview=homeKey?{...look.energyFaces.titleIcon,name:'Overzicht'}:look.energyFaces.backIcon;
  keys.push({button:back||preferred[0],gesture:back?'click':'longpress',view:'overview',...overview});
  if(homeKey)keys.push(homeKey);
  return keys;
 }
 function batteryFlowTerms(battery,sign=1){
  if(battery.mode==='auto')return [[batterySources.charge,sign,1],[batterySources.discharge,-sign,1]];
  if(battery.dischargePower)return [[battery.power,sign,1],[battery.dischargePower,-sign,1]];
  return [[battery.power,battery.reverse?-sign:sign,0]];
 }
 function batteryFlowElements(template,translate,look,back){
  const {power,level}=batteryRows(template.battery,look);
  const bounds=(x,y,width,height)=>({x:x/3.2,y:y/2.4,width:width/3.2,boxHeight:height});
  const label=(name,x,y,w,h,fontPixels,textAlign='center',color=look.text)=>({type:'text',text:translate(name),
   fontFamily:'inter',textAlign,fontPixels,color,...bounds(x,y,w,h)});
  const neutral='#536873';
  const {green,orange}=energyFlowColors;
  const arrows=[
   {x:46,width:58,id:'flow-charge',color:green},
   {x:222,width:55,id:'flow-discharge',color:orange},
  ];
  const arrow=({source,format},index)=>{
   const {x,width,id,color}=arrows[index];
   // Restore the rectangular canvas of the arrow beside the battery.
   const svg=stroke=>icons.svg(id,stroke,62).replace('width="62"',`width="${width}"`);
   const terms=energySensorSource(source)?[[source,format==='grid-positive'?1:-1,0]]:null;
   return {type:'mediaMap',energyArrow:true,batteryFlowRole:index?'discharge':'charge',
    source:energyFlowSource('direction',terms),...bounds(x,99,width,62),matte:look.background,
    options:[{value:'in',svg:svg(color)}],fallback:{svg:svg(neutral)}};
  };
  const frame=`<svg xmlns="http://www.w3.org/2000/svg" width="118" height="53">
   <rect x="110" y="18" width="8" height="16" rx="2" fill="#455C69"/>
   <rect x="1" y="2" width="110" height="48" rx="7" fill="${look.card}" stroke="#455C69" stroke-width="2"/>
  </svg>`;
  const thresholds=batteryThresholds(template.appearance);
  const stops=validBatteryThresholds(thresholds)?thresholds:batteryThresholds();
  const colorScale={stops:batteryLevelStops.map(([key],i)=>({value:stops[i],color:look[key]}))};
  const reading=(source,valueFormat,geometry)=>{
   return source?{...geometry,type:'value',source,valueFormat,showUnit:false}:geometry;
  };
  const levelText=label('—',99,179,122,38,31);
  return [
   label('Accu',16,12,108,24,19,'left'),
   label('Laden',8,48,90,20,16),
   label('Ontladen',222,48,90,20,16),
   ...power.map(({source,format},index)=>({...reading(source,format==='grid-positive'?'battery-positive':'battery-negative',
    label('—',index?216:2,69,102,25,19)),batteryFlowRole:index?'discharge':'charge'})),
   {type:'image',svg:frame,matte:look.background,...bounds(104,123,118,53)},
   ...power.map(arrow),
   ...(level?[{...bounds(111,131,98,36),type:'mediaMap',source:level,meter:{style:'level-fill'},
    color:look.batteryHigh,colorScale}]:[]),
   reading(level,'battery-percent',levelText),
   ...back.map(button=>label('Terug',button===1?16:231,220,73,18,15,button===1?'left':'right',look.energyFaces.backIcon.color)),
  ];
 }
 function batteryRows(battery,look){
  if(!battery)return {power:[],detail:[]};
  const {chargeIcon,dischargeIcon,batteryIcon}=look.energyFaces;
  const automatic=battery.mode==='auto';
  const reverse=!battery.dischargePower&&battery.reverse;
  const power=[
   {...chargeIcon,source:automatic?batterySources.charge:battery.power,format:reverse?'grid-negative':'grid-positive'},
   {...dischargeIcon,source:automatic?batterySources.discharge:battery.dischargePower||battery.power,
    format:automatic||battery.dischargePower||reverse?'grid-positive':'grid-negative'},
  ];
  const level=battery.level||(automatic?batterySources.level:null);
  const detail=level?[...power,{...batteryIcon,name:'Accuniveau',source:level,format:'battery-percent'}]:power;
  return {power,detail,level};
 }
 function priceElements(template,view,translate,look,keys,livePrices,firmwareBuild){
  const {consumer,factor,offset}=energyPriceTariff(template);
  const suffix=livePrices?priceTemplateMarker+encodeURIComponent(template.id):
   consumer?'@'+offset+'~'+factor:'';
  const source=key=>priceId+'|'+view+'_'+key+suffix;
  const bounds=(x,y,width,height)=>({x:x/3.2,y:y/2.4,width:width/3.2,boxHeight:height});
  const label=(text,x,y,width,height=20,fontPixels=15,textAlign='left',color=look.text)=>
   ({type:'text',text,fontPixels,textAlign,color,fontFamily:'inter',...bounds(x,y,width,height)});
  const value=(field,element)=>({...element,type:'value',valueFormat:'raw',source:source(field),showUnit:false});
  const tabs=(keys||[]).filter(key=>key.chartTab);
  const hint=look.energyFaces.pricesIcon.glyph?
   (view==='today'?'Dubbeldruk € voor morgen':'Druk € voor vandaag'):
   (view==='today'?'Dubbeldruk voor morgen':'Druk voor vandaag');
  const action=(tab)=>label(translate(tab.name),tab.button===1?14:158,209,148,24,16,
   tab.button===1?'left':'right',tab.view===view?'#9DE8C9':look.text);
  const selected=view==='today'?'Vandaag':'Morgen';
  const marker=view==='today'&&firmwareBuild>=PRICE_MARKER_BUILD;
  const markerColor='#FFE0A6';
  const plot={x:46,y:marker?78:75,width:260,height:marker?97:100};
  const tickY=index=>plot.y+Math.floor((plot.height-2)*index/3);
  const gridline='<svg xmlns="http://www.w3.org/2000/svg" width="260" height="2"><rect width="260" height="2" fill="#496473"/></svg>';
  const title=label(translate(energyPriceTitle(consumer))+' · ct/kWh',14,10,292,23,17);
  return [
   livePrices?value('title',title):title,
   label(translate(selected),14,37,90,22,17),
   value('date',label('—',110,37,196,22,17,'right')),
   ...(marker?[value('current',label(' ',14,56,292,20,16,'left',markerColor))]:[]),
   {type:'value',rainChart:true,chartStyle:'day-bars',source:source('bars'),
    color:'#9DE8C9',...bounds(plot.x,plot.y,plot.width,plot.height)},
   ...[1,2].map(tick=>({type:'image',svg:gridline,...bounds(plot.x,tickY(tick),plot.width,2)})),
   ...(marker?[{type:'value',rainChart:true,chartStyle:'day-marker',source:source('position'),
    color:markerColor,...bounds(plot.x,plot.y,plot.width,plot.height)}]:[]),
   ...['high','tick2','tick1','low'].map((field,index)=>
    value(field,label('—',8,tickY(index)-7,32,18,14,'right'))),
   value('status',label(' ',52,112,250,26,17,'center')),
   ...Array.from({length:5},(_,index)=>value('time'+index,label('—',
    [46,91,156,221,256][index],179,[46,40,40,40,50][index],18,13,
    index===0?'left':index===4?'right':'center'))),
   ...tabs.map(action),
   ...(!tabs.length?[label(translate(hint),14,210,292,20,14)]:[]),
  ];
 }
 function energyElements(template,translate,view='overview',look=templateStyle(template),panel,page,keys,firmwareBuild=Infinity,automaticCharger,livePrices=false){
  if(isPriceView(view))return priceElements(template,view,translate,look,keys,livePrices,firmwareBuild);
  const {titleIcon,gridImportIcon,gridExportIcon,solarIcon,todayIcon}=look.energyFaces;
  const heading=view==='solar'?solarIcon:view==='battery'?look.energyFaces.batteryIcon:titleIcon;
  const label=(text,x,y,width,extra={})=>({type:'text',text,x,y,width,boxHeight:27,
   fontPixels:16,fontFamily:'inter',color:look.text,...extra});
  const installations=template.solar||[];
  const solar=installations.length>0;
  const total=(kind,field)=>solar&&installations.every(item=>item[field])?solarSource(kind,installations.map(item=>item[field])):null;
  const powerRow={...solarIcon,name:view==='solar'?'Opwek nu':solarIcon.name,source:total('power','power'),format:'grid-positive'};
  const sources=[template.gridSource,template.exportSource||template.gridSource];
  const signs=template.exportSource?[1,1]:template.reverseGrid?[-1,1]:[1,-1];
  const battery=batteryRows(template.battery,look);
  const rows=view==='battery'?battery.detail:view==='solar'?[powerRow,
   {...todayIcon,source:total('today','today'),format:'solar-today'},
   ...installations.map(item=>({...solarIcon,name:item.name,
    source:item.today?solarSource('today',[item.today]):null,format:'solar-today',customName:true})),
  ]:[...[gridImportIcon,gridExportIcon].map((row,i)=>({...row,source:sources[i],
   format:signs[i]===1?'grid-positive':'grid-negative'})),
   ...(solar?[powerRow]:[]),...battery.power];
  const home=panel?.pages&&startPage(panel)?.id;
  const historyBack=keys?.find(key=>key.back);
  const back=historyBack?(historyBack.button<=2?[historyBack.button]:[]):
   home?[1,2].filter(button=>navigationTarget(page,button)===home):[];
  if(view==='overview'&&template.gridSource){
   const charger=template.chargerPower&&template.chargerPower!==automaticCharger?.power?
    {power:template.chargerPower}:automaticCharger;
   const chargerKey=keys?.find(key=>key.charger);
   const chargerHint=chargerKey&&(chargerKey.button<=2||chargerKey.gesture!=='click');
   const elements=energyFlowElements(template,translate,look,back,charger,Boolean(back.length||charger&&chargerHint));
   if(chargerHint){
    const prefix={longpress:translate('Vasthouden')+' ',triple:'3× ',double:'2× '}[chargerKey.gesture]||'';
    const side=chargerKey.button===2?'right':'left';
    const y=back.includes(chargerKey.button)?(charger?202/2.4:83):91.5;
    elements.push(label(prefix+translate(chargerKey.name),side==='right'?51:5,y,44,
     {boxHeight:18,fontPixels:13,textAlign:side,color:chargerKey.color}));
   }
   return elements;
  }
  if(view==='battery'&&template.battery&&firmwareBuild>=BATTERY_FLOW_BUILD)
   return batteryFlowElements(template,translate,look,back);
  return [
   {type:'icon',icon:heading.icon,iconColor:heading.color,x:5,y:5,width:6.5,boxHeight:21},
   label(translate(heading.name),14,4,80,{fontPixels:22}),
   ...rows.flatMap(({name,icon,color,source,format,customName},index)=>{
    const y=(42+index*(back.length&&rows.length>5?28:32))*100/240;
    const value=label('—',62,y,31,{textAlign:'right',color,fontPixels:17});
    return [
     {type:'rectangle',x:5,y,width:90,boxHeight:28,radius:4,color:look.card},
     {type:'icon',icon,iconColor:color,x:7.5,y:y+2,width:5.6,boxHeight:18},
     label(customName?name:translate(name),15,y,47),
     source?{...value,type:'value',source,valueFormat:format,showUnit:false}:value,
    ];
   }),
   ...back.map(button=>label(translate('Terug'),button===1?5:51,89,44,
    {textAlign:button===1?'left':'right',color:look.energyFaces.backIcon.color})),
  ];
 }
 const AUDIO_SCROLL_BUILD=186, AUDIO_SCROLL_BYTES=192;
 const MEDIA_BUILD=176, MEDIA_FAVORITES_BUILD=178, MEDIA_FAVORITE_EVENT=64, MAX_MEDIA_FAVORITES=128;
 const MEDIA_GROUP_BADGE_BUILD=194, MEDIA_GROUP_ICON='audio-link';
 // Selects the inverse action icon from the confirmed room membership.
 const mediaGroupActionIcon=linked=>linked===true?'audio-unlink':MEDIA_GROUP_ICON;
 const MEDIA_GROUP_BUILD=179, MEDIA_GROUP_JOIN=32, MEDIA_GROUP_LEAVE=192, MAX_MEDIA_GROUPS=30;
 const mediaGroupCode=code=>Number.isInteger(code)&&
  (code>=MEDIA_GROUP_JOIN&&code<MEDIA_GROUP_JOIN+MAX_MEDIA_GROUPS||code>=MEDIA_GROUP_LEAVE&&code<MEDIA_GROUP_LEAVE+MAX_MEDIA_GROUPS);
 const mediaGroupSource=status=>'studio-media-group|'+encodeURIComponent(status);
 // Build connected groups by player identity, including peers on another sheet.
 function mediaGroupNumbers(players){
  const members=new Map();
  for(const [id,peers] of players){
   for(const peer of peers){
    if(peer===id)continue;
    const group=members.get(id)||new Set([id]);
    for(const player of members.get(peer)||[peer]){
     group.add(player);
     members.set(player,group);
    }
    members.set(id,group);
   }
  }
  const numbers=new Map(),groups=new Map();
  for(const id of players.keys()){
   const group=members.get(id);
   if(!group)continue;
   if(!groups.has(group))groups.set(group,groups.size+1);
   numbers.set(id,groups.get(group));
  }
  return numbers;
 }
 // Reserves the high bit of the wide index for actions issued from a group detail.
 const MEDIA_GROUP_DETAIL_BUILD=330, MEDIA_GROUP_CONTEXT=0x8000;
 const isMediaGroupContext=context=>context>=WIDE_DEVICE_CONTEXT+MEDIA_GROUP_CONTEXT;
 const mediaGroupDeviceContext=context=>context-MEDIA_GROUP_CONTEXT;
 // Returns group representatives in design order, followed by ungrouped players.
 function mediaOverviewEntries(devices,groupNumber){
  const groups=new Map(),solo=[];
  for(const device of devices){
   const number=groupNumber(device);
   if(!number){solo.push({device,members:[]});continue;}
   if(!groups.has(number))groups.set(number,{device,members:[],number});
   groups.get(number).members.push(device);
  }
  return [...groups.values(),...solo];
 }
 // Identifies duplicate labels consistently across provider and player catalogues.
 const mediaFavoriteName=name=>name.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
 // Encodes a group-scoped control using the placed source identity as its anchor.
 const mediaGroupControl=(status,operation,value='')=>'media-group-control|'+status+'|'+operation+'|'+encodeURIComponent(value);
 const mediaGroupAction=(status,peer,join)=>'media-group-'+(join?'join':'leave')+'|'+encodeURIComponent(status)+'|'+encodeURIComponent(peer);
 function mediaPlayerId(status){
  const [id,capability]=status.split('|');
  return capability?.startsWith('state.media_player.')?capability.slice('state.'.length):id;
 }
 function applyMediaGroups(state,panelId,groups){
  const panel=state.panels.find(item=>item.id===panelId);
  for(const page of panel?.pages||[]){
   if(resolve(state,page.templateId)?.kind!=='media')continue;
   for(const device of page.devices||[]){
    const id=mediaPlayerId(device.status),peers=groups[id]||[];
    device.groups=peers.filter(peer=>peer.id!==id).slice(0,MAX_MEDIA_GROUPS);
   }
  }
 }
 function mediaGroupPress(panel,device,button,code){
  if(button!==mediaKeys(panel)[0]||!mediaGroupCode(code))return null;
  const join=code<MEDIA_GROUP_LEAVE;
  const peer=device.groups?.[code-(join?MEDIA_GROUP_JOIN:MEDIA_GROUP_LEAVE)];
  return peer?mediaGroupAction(device.status,peer.id,join):null;
 }
 const FAVORITE_ART_BUILD=180, FAVORITE_ART_SIZE=56, FAVORITE_LARGE_ART_BUILD=185, FAVORITE_LARGE_ART_SIZE=80, MAX_FAVORITE_ART=64;
 // Assign references without downloading pictures or passing their URLs to the compiler.
 function favoriteReferences(favorites){
  const sources=new Map(),devices=Object.create(null);
  for(const [key,items] of Object.entries(favorites))for(const {id,image} of mediaFavoriteItems(items)){
   if(typeof image!=='string'||image.length>4096||!/^https?:\/\//i.test(image))continue;
   if(!sources.has(image)){
    if(sources.size>=255)continue;
    sources.set(image,sources.size);
   }
   (devices[key]??=Object.create(null))[id]=sources.get(image);
  }
  return {devices};
 }
 const favoriteSource=status=>{
  const [id,capability]=status.split('|');
  return capability.startsWith('state.media_player.')?capability.slice('state.'.length):id;
 };
 const mediaFavoriteCode=code=>Number.isInteger(code)&&code>=MEDIA_FAVORITE_EVENT&&code<MEDIA_FAVORITE_EVENT+MAX_MEDIA_FAVORITES;
 const favoriteAction=(device,id)=>'media-favorite|'+device+'|'+encodeURIComponent(id);
 const MEDIA_FAVORITE_CATEGORIES_BUILD=225;
 const MEDIA_FAVORITES_ALL_BUILD=246;
 const allMediaFavorites={id:'all',icon:'heart',labels:{
  nl:['Alle favorieten','Geen favorieten'],en:['All favorites','No favorites'],fr:['Tous les favoris','Aucun favori'],
 }};
 const mediaFavoriteCategories=[
  {id:'stations',icon:'radio',labels:{nl:['Radiostations','Geen favoriete radiostations'],en:['Radio stations','No favorite radio stations'],fr:['Radios','Aucune radio favorite']}},
  {id:'playlists',icon:'menu',labels:{nl:['Afspeellijsten','Geen favoriete afspeellijsten'],en:['Playlists','No favorite playlists'],fr:['Listes de lecture','Aucune liste de lecture favorite']}},
  {id:'albums',icon:'music',labels:{nl:['Albums','Geen favoriete albums'],en:['Albums','No favorite albums'],fr:['Albums','Aucun album favori']}},
 ];
 const mediaFavoriteItems=catalogue=>Array.isArray(catalogue)?catalogue:Array.isArray(catalogue?.items)?catalogue.items:[];
 const categorizedMediaFavorites=catalogue=>Array.isArray(catalogue?.items);
 function showMediaFavoriteCategories(items,supported,allSupported){
  // BluOS presets have numeric IDs. Keep opaque presets reachable on older panels.
  return supported&&(allSupported||!items?.some(item=>!item.category&&/^\d+$/.test(item.id)));
 }
 const favoritesInCategory=(items,category)=>items.filter(item=>!category||category===allMediaFavorites.id||item.category===category);
 function mediaFavorites(items){
  const seen=new Set();
  return mediaFavoriteItems(items).filter(item=>{
   if(typeof item?.id!=='string'||!item.id||item.id.length>400||typeof item.name!=='string'||!item.name.trim()||seen.has(item.id))return false;
   seen.add(item.id);
   return true;
  }).slice(0,MAX_MEDIA_FAVORITES).map(({id,name,category})=>({id,name:name.trim().slice(0,120),
   ...(mediaFavoriteCategories.some(item=>item.id===category)?{category}:{})}));
 }
 function applyMediaFavorites(state,panelId,favorites){
  const panel=state.panels.find(item=>item.id===panelId);
  for(const page of panel?.pages||[]){
   if(resolve(state,page.templateId)?.kind!=='media')continue;
   for(const device of page.devices||[]){
    const key=favoriteSource(device.status);
    if(favorites[key]===null)continue;
    device.favorites=mediaFavorites(favorites[key]);
    if(categorizedMediaFavorites(favorites[key]))device.favoriteCategories=true;
    else delete device.favoriteCategories;
   }
  }
 }
 function mediaFavoriteAction(panel,device,button,code){
  if(button!==mediaKeys(panel)[0]||!mediaFavoriteCode(code))return null;
  const item=device.favorites?.[code-MEDIA_FAVORITE_EVENT];
  return item?favoriteAction(device.status,item.id):null;
 }
 const mediaStyle={nameSize:20};
 const mediaControlLayout={iconY:0,iconHeight:80,iconSize:60};
 const mediaVolumeDownColor=palette.templateColor({},'template-audio');
 /** Resolve device-specific overrides while retaining the shared icon of older designs. */
 function mediaPlayerIcon(icon,style){
  return (icon==='tv'?style.tvIcon:style.speakerIcon)||style.icon||icon;
 }
 function mediaOverviewButtonFace(icon,active,style){
  const keyColor=active?style.keyIconOn:style.keyIconOff;
  if(keyColor)return {icon:mediaPlayerIcon(icon,style),color:keyColor};
  const override=active?style.customOn:style.customOff;
  const color=(style.customOn||style.customOff)?(active?style.on:style.off):style.accent;
  return {icon:mediaPlayerIcon(icon,style),color:!override&&color===mediaVolumeDownColor?'#70FAFF':color};
 }
 const mediaFavoriteColor=palette.templateColor({},'bright-red');
 const mediaTrackColor=palette.templateColor({},'bright-green');
 function mediaControlColor(icon,style){
  if(style.keyIcon)return style.keyIcon;
  if(icon==='heart')return mediaFavoriteColor;
  if(icon==='skip-back'||icon==='skip-next')return mediaTrackColor;
  return icon==='back'?style.back:style.accent;
 }
 // Logical slots match the example. On two bars the track keys fill the remaining two positions.
 function mediaKeys(panel){
  const [a,b,c,d,e]=navigationKeys(panel).slice(2,-1);
  return [a,b&&d?b:null,d?c:b,d||c,d?e:null,1,2];
 }
 function mediaStatus(value,playingSource){
  if(value===null||value===undefined||['unavailable','unknown'].includes(value))return '—';
  if(value==='playing'||playingSource&&lampIsOn(value))return 'Speelt';
  if(['paused','idle'].includes(value)||playingSource&&[false,'false'].includes(value))return 'Gepauzeerd';
  return lampIsOn(value)?'Aan':value===false||['off','false','standby'].includes(value)?'Uit':'Aan';
 }
 const mediaPlaybackIcon=status=>({Speelt:'play',Gepauzeerd:'pause'})[status];
 const defaultMediaVolumeStep=3;
 const validMediaVolumeStep=step=>Number.isInteger(step)&&step>=1&&step<=100;
 const mediaVolumeStepError='Kies een volumestap van 1 tot 100%.';

 /** Builds both relative volume actions in the existing media button order. */
 function mediaVolumeActions(level,step){
  return [`adjust|${level}|-${step}`,`adjust|${level}|${step}`];
 }

 /** Reads the volume step saved in a media device's panel actions. */
 function mediaVolumeStep(device){
  if(!device?.level)return undefined;
  const up=numericActions().parse(device.actions?.[6]);
  if(up?.type!=='adjust'||!validMediaVolumeStep(up.value))return undefined;
  const [expectedDown,expectedUp]=mediaVolumeActions(device.level,up.value);
  if(device.actions[5]===expectedDown&&device.actions[6]===expectedUp)return up.value;
  return undefined;
 }

 /** Copies a media device with a new volume step, preserving its other actions. */
 function withMediaVolumeStep(device,step){
  if(!validMediaVolumeStep(step)||mediaVolumeStep(device)===undefined)throw new Error(mediaVolumeStepError);
  return {...device,actions:[...device.actions.slice(0,5),...mediaVolumeActions(device.level,step)]};
 }

 /** Maps catalogue players and TVs to media page devices with default actions. */
 // Only configuration may enter a saved layout, never URLs, thumbnails or live state.
 /** Convert the editor's percentage geometry or button pixels to a panel destination. */
 function artworkTarget(object,button,display){
  const {source,radius,fit,preference,pause,fallback}=object;
  const {x,y,width,height}=button?object:display.screenRectangle(object);
  return {source,button,x,y,width,height,radius,fit,preference,pause,fallback};
 }
 /** Resolve only visible objects on the effective page. Older placements remain readable. */
 function artworkTargets(state,page,display){
  const result=[...(page.mediaImages||[])];
  const screen=state.screens?.find(s=>s.id===page.screen);
  for(const object of display.elements(state,screen))
   if(object.type==='artwork')result.push(artworkTarget(object,0,display));
  for(const [index,id] of (page.modules||[]).entries()){
   const module=id&&state.modules?.find(m=>m.id===id);
   if(!module)continue;
   for(const side of [0,1]){
    const layout=module.buttonLayouts?.[side];
    if(layout?.type!==5||buttonFaces().measurement(module,side))continue;
    for(const object of layout.objects||[])if(object.type==='artwork')
     result.push(artworkTarget(object,2*index+side+1,display));
   }
  }
  return result;
 }
 function validMediaImage(item,bars){
  if(!item||typeof item!=='object'||Object.keys(item).some(k=>!['source','button','x','y','width','height','radius','fit','preference','pause','fallback'].includes(k)))return false;
  const {source,button,x,y,width,height,radius,fit,preference,pause,fallback}=item;
  const config=mqttModel().decode(source);
  const dynamic=preference==='mqtt',camera=preference==='camera';
  if(camera&&(pause!==false||fallback!=='hide'||typeof source!=='string'||
   !/^[\w.:-]{1,128}\|camera\.[\w.!~*'()%-]{1,384}$/.test(source)))return false;
  if(dynamic&&(!config||mqttModel().check(config)||config.type!=='text'||config.format!=='plain'||config.path!==''||
    source!==mqttModel().encode({broker:config.broker,topic:config.topic,type:'text',format:'plain',path:''})||
    pause!==false||fallback!=='hide'))return false;
  return typeof source==='string'&&(dynamic||camera||/^[\w.:-]{1,128}\|(speaker_playing|onoff|state\.media_player\.[a-z0-9_]+)$/.test(source))&&
   [button,x,y,width,height,radius].every(Number.isInteger)&&button>=0&&button<=bars*2&&
   x>=0&&y>=0&&width>=8&&height>=8&&x+width<=(button?160:320)&&y+height<=(button?80:240)&&
   radius>=0&&radius*2<=Math.min(width,height)&&['fit','fill'].includes(fit)&&
   ['auto','cover','station','mqtt','camera'].includes(preference)&&typeof pause==='boolean'&&['hide','music'].includes(fallback);
 }
 function mediaDevices(devices,homeAssistant){
  const result=[];
  for(const device of devices||[]){
   const caps=device.capabilities||[];
   const candidates=homeAssistant?caps.filter(cap=>cap.id.startsWith('state.media_player.')):
    [caps.find(cap=>cap.id==='speaker_playing')||caps.find(cap=>cap.id==='onoff')];
   for(const status of candidates){
    if(!status?.getable)continue;
    const suffix=homeAssistant?status.id.slice('state'.length):'';
    if(!homeAssistant&&!['speaker','tv','receiver','amplifier','mediaplayer','settopbox'].includes(deviceClass(device))&&
       !caps.some(cap=>['speaker_playing','speaker_track'].includes(cap.id)))continue;
    const find=(...ids)=>ids.map(id=>caps.find(cap=>cap.id===id+suffix)).find(Boolean);
    const source=cap=>cap?.getable?device.id+'|'+cap.id:undefined;
    const command=(operation,cap)=>cap?.setable?operation+'|'+device.id+'|'+cap.id:null;
    const volume=find('volume_set');
    const playback=find('speaker_playing','media_playing');
    const power=find('onoff','media_power');
    const play=command(homeAssistant?'media-toggle':'toggle',playback);
    const powerAction=command(homeAssistant?'media-toggle':'toggle',power);
    const volumeActions=volume?.getable&&volume.setable?
     mediaVolumeActions(source(volume),defaultMediaVolumeStep):[null,null];
    const favorites=device.mediaFavorites?.[suffix.slice(1)]??device.mediaFavorites;
    result.push({id:source(status),name:homeAssistant?status.title:device.name,status:source(status),
     playingStatus:!homeAssistant&&status.id==='speaker_playing',icon:deviceClass(device)==='tv'||status.mediaClass==='tv'?'tv':'speaker',
     level:source(volume),title:source(find('speaker_track','media_title')),artist:source(find('speaker_artist','media_artist')),
     input:source(find('media_source')),playback:Boolean(play),
     favorites:mediaFavorites(favorites),
     ...(categorizedMediaFavorites(favorites)?{favoriteCategories:true}:{}),
     actions:[play||powerAction,null,command(homeAssistant?'media-press':'on',find('speaker_prev','media_previous')),
      command(homeAssistant?'media-press':'on',find('speaker_next','media_next')),null,...volumeActions]});
   }
  }
  return result;
 }
 // Wire IDs are append-only. A missing configuration retains the original panel layout.
 const mediaPressNames={none:'Geen actie',detail:'Detailpagina',toggle:'Afspelen / pauzeren',play:'Afspelen',
  pause:'Pauze',previous:'Vorig nummer',next:'Volgend nummer',favorites:'Favorieten',groups:'Kamers koppelen',
  lower:'Volume −',raise:'Volume +',volume:'Volume afwisselend zachter en harder',power:'Aan / uit'};
 const mediaPressIds=Object.keys(mediaPressNames);
 const mediaSlots=['toggle','favorites','previous','next','groups'];
 const mediaGestures=item=>item.mediaGestures||['detail','toggle','none','volume'];
 const mediaPressOptions=gesture=>mediaPressIds.filter(key=>key!=='volume'||gesture==='longpress');
 const mediaEvent=code=>Number.isInteger(code)&&code>=241&&code<=246;
 const mediaPressCode=(id,reverse=false)=>({toggle:241,play:242,pause:243,previous:244,next:245,power:246,
  lower:226,raise:227,volume:reverse?227:226})[id];
 /** Derive directed playback from the player's confirmed writable toggle only. */
 function mediaCommand(device,code){
  const actions=device.actions;
  if(actions?.length!==7)return null;
  if(code===244||code===245)return actions[code-242];
  if(code===246)return !device.playback?actions[0]:null;
  if(!device.playback||!actions[0])return null;
  if(code===241)return actions[0];
  const [verb,...target]=actions[0].split('|');
  if(!['toggle','media-toggle'].includes(verb)||![242,243].includes(code))return null;
  return (verb==='toggle'?(code===242?'on':'off'):(code===242?'media-play':'media-pause'))+'|'+target.join('|');
 }
 /** Check a tile against the same commands used by the preview and the controller. */
 function mediaSupported(device,id){
  if(id==='detail')return true;
  if(id==='favorites')return !!device.favorites?.length;
  if(id==='groups')return !!device.groups?.length;
  if(id==='volume')return !!(device.actions?.[5]&&device.actions?.[6]);
  const code=mediaPressCode(id);
  return !!code&&!!overviewShortcutAction(device,code);
 }
 /** Preserve physical gaps and the fixed volume and back keys. */
 function mediaDetailKeys(panel,layout){
  const keys=mediaKeys(panel);
  if(!layout)return keys;
  const available=keys.slice(0,5).filter(Boolean);
  return [...mediaSlots.map((name,i)=>(keys[i]||i===1||i===4)&&available[layout.slots.indexOf(name)]||null),1,2];
 }
 /** Choose an available view in the configured order. */
 function mediaStart(layout,last,favorites,groups){
  if(!layout)return 'toggle';
  const start=layout.start==='last'?last:layout.start;
  const available=layout.slots.filter(id=>id==='toggle'||id==='favorites'&&favorites||id==='groups'&&groups);
  return available.includes(start)?start:available[0]||'toggle';
 }
 /** Reject unknown, duplicate or unselectable media options at import and save. */
 function validMediaSettings(item){
  const {mediaGestures:press,mediaLayout:layout}=item;
  if(press===undefined&&layout===undefined)return true;
  if(item.kind!=='media')return false;
  if(press!==undefined&&(!Array.isArray(press)||press.length!==4||
   !navigationGestures.every((gesture,i)=>mediaPressOptions(gesture).includes(press[i]))))return false;
  if(layout===undefined)return true;
  const slots=layout?.slots;
  return Array.isArray(slots)&&slots.length>0&&slots.length<=5&&new Set(slots.filter(Boolean)).size===slots.filter(Boolean).length&&slots.some(Boolean)&&
   slots.every(key=>key===null||mediaSlots.includes(key))&&(layout.start==='last'||layout.start==='toggle'||
   ['favorites','groups'].includes(layout.start)&&slots.includes(layout.start));
 }
 const mediaIconGroups=[
  ['Spelers',[['icon','Standaard voor alle spelers','speaker'],['speakerIcon','Luidspreker (audio)','speaker'],['tvIcon','Televisie (video)','tv'],['iconOn','Speelt','play'],['iconOff','Gepauzeerd','pause']]],
  ['Knopacties',[['playIcon','Afspelen','play'],['pauseIcon','Pauze','pause'],['powerIcon','Aan / uit','power'],
   ['previousIcon','Vorig nummer','skip-back'],['nextIcon','Volgend nummer','skip-next'],['volumeIcon','Volumegolven','volume-up'],['lowerIcon','Volume −','minus'],['raiseIcon','Volume +','plus']]],
  ['Favorieten',[['favoriteIcon','Favorieten','heart'],['favoritePreviousIcon','Vorige favoriet','previous'],
   ['favoriteNextIcon','Volgende favoriet','next'],...mediaFavoriteCategories.map(entry=>[entry.id+'CategoryIcon',entry.labels.nl[0],entry.icon])]],
  ['Kamers koppelen',[['groupIcon','Standaard voor kamergroepen',MEDIA_GROUP_ICON],['groupButtonIcon','Kamers koppelen',MEDIA_GROUP_ICON],['groupBadgeIcon','Groepsaanduiding',MEDIA_GROUP_ICON],
   ['groupTitleIcon','Kop van de kamerlijst',MEDIA_GROUP_ICON],['linkIcon','Kamer koppelen',MEDIA_GROUP_ICON],
   ['roomPreviousIcon','Vorige kamer','previous'],['roomNextIcon','Volgende kamer','next'],['unlinkIcon','Ontkoppelen','audio-unlink'],['moreIcon','Meer','next']]],
  ['Navigatie',[['backIcon','Terug','back'],['pageNextIcon','Volgende','next'],['pagePreviousIcon','Vorige','previous']]]
 ].map(([name,items],index)=>({name,type:String(index),fields:items.map(([key,name,icon])=>({key,name,icon}))}));
 const mediaIconFields=mediaIconGroups.flatMap(group=>group.fields.map(field=>field.key));
 const mediaControlLabels={nl:['Afspelen','Favorieten','Vorig nummer','Volgend nummer','Kamers koppelen','Aan / uit'],
  en:['Play','Favorites','Previous track','Next track','Group rooms','On / off'],
  fr:['Lecture','Favoris','Piste précédente','Piste suivante','Grouper les pièces','Marche / arrêt']};
 const lampFields={name:'Lampnaam',status:'Status',level:'Helderheid',color:'Actuele lampkleur',temperature:'Wittint',text:'Tekst'};
 const lampActions={
  none:['Geen',''],power:['Aan / uit','power'],dimDown:['Dimmen','dimmer-down'],dimUp:['Feller','brightness-up'],
  color:['Volgende kleur','bulb-on'],warmer:['Warmer wit','sun'],cooler:['Koeler wit','temperature'],
 };
 const lampModes={
  on:{name:'Aan / uit',icon:'power',off:'Uit',up:'Aan'},
  dim:{name:'Dimmen',icon:'sun',min:0,max:100,step:5,unit:'%',off:'Minder licht',up:'Meer licht'},
  hue:{name:'Kleur',icon:'color-hue',previousIcon:'color-saturation',min:0,max:359,step:15,unit:'°',wrap:true},
  tint:{name:'Wittint',icon:'temperature',min:2200,max:6500,step:100,unit:' K',off:'Warmer',up:'Koeler'},
  saturation:{name:'Verzadiging',icon:'color-saturation',previousIcon:'humidity',min:0,max:100,step:10,unit:'%'},
 };
 // The mode indices are used on the wire and in panel events.
 const lampModeIds=Object.keys(lampModes);
 const LAMP_PAIRED_COLOURS_BUILD=169;
 const LAMP_COLOUR_ICONS_BUILD=172;
 const LAMP_HOLD_BUILD=174;
 function lampModeIcon(mode,firmwareBuild=LAMP_COLOUR_ICONS_BUILD){
  const {icon,previousIcon}=lampModes[mode];
  return firmwareBuild<LAMP_COLOUR_ICONS_BUILD&&previousIcon || icon;
 }
 function lampDetailButtonOrder(slots){
  if(slots.length!==5)return slots;
  const [power,dim,hue,tint,saturation]=slots;
  return [power,dim,hue,saturation,tint];
 }
 const lampKelvin=source=>source?.includes('|light_temperature.light.');
 function lampReading(mode,value,source){
  if(!Number.isFinite(value))return null;
  const units=lampModes[mode];
  const n=mode==='hue'?((value%1+1)%1)*360:mode==='tint'?(lampKelvin(source)?value:2200+value*4300):value*100;
  return Math.min(units.max,Math.max(units.min,Math.round(n)));
 }
 function lampReadingText(mode,value,source){
  if(mode==='cover'||mode==='cover-direct'){
   const percent=coverPercent(value,source,mode!=='cover-direct');
   return percent==null?'—':percent+'%';
  }
  const number=lampReading(mode,value,source);
  return number==null?'—':number+lampModes[mode].unit;
 }
 const lampModeLabels={
  nl:lampModeIds.map(mode=>lampModes[mode].name),
  en:['Power','Dim','Color','White tone','Saturation'],
  fr:['Marche/arrêt','Atténuer','Couleur','Teinte du blanc','Saturation'],
 };
 function lampModeAction(device,mode,direction,fine=false){
  function homeAssistantPower(action){
   if(!action?.startsWith('mqtt|'))return null;
   try{
    const config=JSON.parse(decodeURIComponent(action.slice(5)));
    return config.broker==='ha-api'&&config.topic?.startsWith('light.')&&config.payload==='toggle'?config:null;
   }catch{return null;}
  }
  const power=device.power||device.actions?.find(action=>action?.startsWith('toggle|')||homeAssistantPower(action));
  if(mode==='on'){
   if(!power)return null;
   if(!direction)return power;
   if(power.startsWith('toggle|'))return (direction>0?'on|':'off|')+power.slice(7);
   const config=homeAssistantPower(power);
   return config?'mqtt|'+encodeURIComponent(JSON.stringify({...config,payload:direction>0?'turn_on':'turn_off'})):null;
  }
  const source=({dim:!device.readOnlyLevel&&device.level,hue:device.hue,
   tint:!device.readOnlyTemperature&&device.temperature,saturation:device.saturation})[mode];
  if(!source)return null;
  const step=lampModes[mode].step/(fine?5:1)/(mode==='hue'?360:mode==='tint'&&!lampKelvin(source)?4300:1);
  return 'adjust|'+source+'|'+direction*step;
 }
 // Wire order is fixed. Directed operations follow the existing lamp mode pairs.
 const LAMP_GESTURE_BUILD=369;
 const lampPressIds=['none','detail','scenes','toggle','off','on','dimDown','dimUp','hueDown','hueUp',
  'tintDown','tintUp','saturationDown','saturationUp','dim','hue','tint','saturation'];
 const lampPressNames={none:'Geen actie',detail:'Detailpagina',scenes:'Scènes openen',toggle:'Aan / uit',on:'Aan',off:'Uit',
  dim:'Dimmen',dimDown:'Donkerder',dimUp:'Helderder',hue:'Kleur wijzigen',hueDown:'Vorige kleur',hueUp:'Volgende kleur',
  tint:'Wittint wijzigen',tintDown:'Warmer wit',tintUp:'Koeler wit',saturation:'Verzadiging wijzigen',
  saturationDown:'Verzadiging verlagen',saturationUp:'Verzadiging verhogen'};
 /** Existing direct pages switch on both single and double clicks. */
 function lampGestures(template){
  return template.lampGestures??(template.lampPress==='toggle'||template.deviceType==='socket'?
   ['toggle','toggle','none','none']:['detail','toggle','none','dim']);
 }
 /** Offer every supported operation independently of the currently chosen devices. */
 function lampPressOptions(gesture){
  return Object.keys(lampPressNames).filter(id=>gesture==='longpress'||lampPressIds.indexOf(id)<14);
 }
 /** Validate all four positions, including sparse imported arrays. */
 function validLampGestures(values){
  return Array.isArray(values)&&values.length===4&&navigationGestures.every((gesture,i)=>lampPressOptions(gesture).includes(values[i]));
 }
 /** Map a directed step or a reversible hold to a wide overview input. */
 function lampPressCode(choice,reverse=false){
  const id=lampPressIds.indexOf(choice);
  if(id===3)return 240;
  if(id<4)return null;
  if(id<14)return 230+id-4;
  return 232+2*(id-14)+Number(reverse);
 }
 /** Produce one operation per compatible member without relying on the first lamp. */
 function lampPressCommands(device,code,groupOn){
  if(!lampPressEvent(code))return [];
  const mode=code===240?'on':lampModeIds[Math.floor((code-230)/2)];
  const direction=code===240?(typeof groupOn==='boolean'?(groupOn?-1:1):0):code%2?1:-1;
  return (device.groupMembers||[device]).flatMap(member=>{
   const action=lampModeAction(member,mode,direction);
   return action?[{device:member,action}]:[];
  });
 }
 /** Accept only events enabled by the applied page on an overview selector. */
 function lampPressAllowed(template,panel,button,code){
  return template?.kind==='lamp'&&lampPressEvent(code)&&layout(panel).select.includes(button)&&
   template.lampGestures?.some(id=>lampPressCode(id)===code||lampPressCode(id,true)===code);
 }
 /** Keep an unavailable assignment on the page but omit its event for this tile. */
 function lampPressSupported(device,choice,liveScenes=false){
  if(choice==='detail')return true;
  if(choice==='scenes')return !device.groupMembers&&(liveScenes||lampScenes(device).length>0);
  return lampPressCommands(device,lampPressCode(choice)).length>0;
 }
 const LAMP_LAYOUT_BUILD=353,LAMP_SCENE_LAYOUT_BUILD=354;
 // Navigation is not a sixth adjustable lamp mode.
 const lampSlotIds=[...lampModeIds,'scenes'];
 const lampSceneKey=(panel,layout)=>lampKeys(panel)[layout?.slots.indexOf('scenes')]||0;
 // A shared physical order, independent of the number of connected modules.
 function validLampLayout(layout){
  if(!layout||!Array.isArray(layout.slots)||layout.slots.length!==5)return false;
  const ids=layout.slots.filter(id=>id!==null);
  return ids.length>0&&ids.every(id=>lampSlotIds.includes(id))&&new Set(ids).size===ids.length&&
   (layout.start==='last'||ids.includes(layout.start));
 }
 // Bind stable wire mode IDs to actual connector keys, never compressing gaps.
 function lampModeKeys(panel,layout){
  const keys=lampKeys(panel);
  return layout?lampModeIds.map(id=>keys[layout.slots.indexOf(id)]||0):keys;
 }
 // Build physical preview roles and choose the first usable position when necessary.
 function lampLayoutPreview(device,panel,layout,last){
  const modes=lampSupportedModes(device,panel,layout);
  const hasScenes=lampSceneKey(panel,layout)&&(!device||lampScenes(device).length);
  const roles=layout?.slots.slice(0,lampKeys(panel).length).map(id=>modes.includes(id)||id==='scenes'&&hasScenes?id:null);
  const preferred=layout?.start==='last'?last:layout?.start;
  const first=(roles||modes).find(Boolean);
  return {modes,roles,openScenes:hasScenes&&(preferred==='scenes'||!modes.includes(preferred)&&first==='scenes'),
   mode:preferred&&modes.includes(preferred)?preferred:(roles||modes).find(id=>id&&id!=='scenes')||'on'};
 }
 // Keep the capability mask indexed by mode, including on small custom panels.
 function lampSupportedModes(device,panel,layout,keys=lampModeKeys(panel,layout)){
  return keys.map((key,i)=>key&&(!device||lampModeAction(device,lampModeIds[i],1))?lampModeIds[i]:null);
 }
 const lampOverviewStyle={
  background:'#000000',card:palette.templateColor({},'template-light-card'),cardOn:'#4F4129',text:'#F2F6F8',off:'#A6B7C3',on:'#FFD17B',next:'#91BAFF',back:'#FFC38D',
  nameSize:17,
 };
 const lampOverviewName=name=>name.normalize('NFC').toUpperCase();
 const COVER_BUILD=209;
 const COVER_GESTURE_BUILD=365,COVER_STOP=229;
 // Wire indices are stable. Store names in the design, never executable commands.
 const coverChoices=['none','detail','open','close','toggle','move'];
 /** A grouped step must be executable by every member, including position-only shutters. */
 function coverSteps(device){
  return (device.groupMembers||[device]).every(item=>item.level&&item.actions[2]==='set|'+item.level+'|50');
 }
 /** Only accept explicit motor stop commands, including for previously placed designs. */
 function coverCanStop(device){
  return (device.groupMembers||[device]).every(item=>/^cover\|[^|]+\|[^|]+\|(stop|idle)$/.test(item.actions[3]));
 }
 /** Group members must share one safe way to finish a hold. */
 const coverCanMove=device=>coverSteps(device)||coverCanStop(device);
 /** Limit each selector to operations supported by every member of this tile. */
 function coverOptions(device,gesture){
  const members=device.groupMembers||[device];
  const both=members.every(item=>item.actions[0]&&item.actions[1]);
  const hold=gesture==='longpress';
  const options=hold?['none']:['none','detail'];
  if(hold&&!(device.tiles?device.tiles.every(coverCanMove):coverCanMove(device)))return options;
  if(members.every(item=>item.actions[0]))options.push('open');
  if(members.every(item=>item.actions[1]))options.push('close');
  if(both&&!hold)options.push('toggle');
  if(both&&hold)options.push('move');
  return options;
 }
 /** Keep legacy behaviour without persisting defaults or inventing a missing direction. */
 function coverGestures(device,stored=device.coverPress){
  return navigationGestures.map((gesture,i)=>{
   const choices=coverOptions(device,gesture);
   const fallback=i===0?'detail':i===1&&choices.includes('toggle')?'toggle':'none';
   return stored===undefined?fallback:choices.includes(stored?.[i])?stored[i]:'none';
  });
 }
 /** Preserve assignments across catalogue refreshes, omitting defaults. */
 function setCoverGestures(owner,device,choices){
  const defaults=coverGestures({...device,coverPress:undefined});
  const values=coverGestures(device,choices);
  if(values.every((value,i)=>value===defaults[i]))delete owner.coverPress;
  else owner.coverPress=values;
 }
 /** Validate all four slots independently, including group capability changes. */
 function validCoverGestures(device){
  const keys=device.coverPress;
  return keys===undefined||Array.isArray(keys)&&keys.length===4&&
   coverGestures(device).every((choice,index)=>choice===keys[index]||
    // Keep old designs readable when an endpoint has no safe release command.
    index===3&&['open','close'].includes(keys[index])&&coverOptions(device,'click').includes(keys[index]));
 }
 /** Pack four three-bit selectors into a marked pair for firmware 365 and newer. */
 function coverGestureBytes(device){
  if(!validCoverGestures(device))throw Error('Ongeldige knopacties voor raambekleding.');
  const [one,two,three,hold]=coverGestures(device).map(key=>coverChoices.indexOf(key));
  // The saved move choice uses selector 6 only for tiles supporting repeated steps.
  const selector=hold===coverChoices.indexOf('move')&&coverSteps(device)?6:hold;
  // Firmware 368 reserves the high bits of byte two for fixed holds only.
  const mode=hold===coverChoices.indexOf('open')||hold===coverChoices.indexOf('close')?
   (coverSteps(device)?128:64):0;
  return [128|one|(two<<3),three|(selector<<3)|mode];
 }
 const coverIcons={
  curtain:['curtains-open','curtains-closed'],blind:['venetian-blind','venetian-blind-closed'],
  shutter:['shutter-fully-open','shutter-closed'],awning:['blinds','awning-retracted'],
  shade:['roller-shade','roller-shade-closed'],generic:['window-covering','window-covering-closed'],
 };
 const coverCategories={curtains:'curtain',curtain:'curtain',blinds:'blind',blind:'blind',
  sunshade:'awning',awning:'awning',shade:'shade',shutter:'shutter'};
 const coverStyle={on:'#B9CFFF',accent:'#B9CFFF',card:'#1D2B39',cardOn:'#31456A',partial:'#2A3552',moving:'#493B30'};
 const coverLabels={
  nl:{open:'Open',close:'Dicht',quarter:'Kwart open',threeQuarter:'Driekwart open',half:'Half open',stop:'Stop',tilt:'Lamellenhoek',position:'Positie',
   opening:'Gaat open',closing:'Gaat dicht',closed:'Gesloten',partial:'Gedeeltelijk open',idle:'Staat stil',status:'Bewegingsstatus'},
  en:{open:'Open',close:'Close',quarter:'Quarter open',threeQuarter:'Three quarters',half:'Half Open',stop:'Stop',tilt:'Tilt',position:'Position',
   opening:'Opening',closing:'Closing',closed:'Closed',partial:'Part open',idle:'Stopped',status:'Movement status'},
  fr:{open:'Ouvrir',close:'Fermer',quarter:'Un quart',threeQuarter:'Trois quarts',half:'Mi-ouvert',stop:'Stop',tilt:'Inclinaison',position:'Position',
   opening:'Ouverture',closing:'Fermeture',closed:'Fermé',partial:'Entrouvert',idle:'À l’arrêt',status:'État du mouvement'},
 };
 // Short state labels fit both the overview and the position scale.
 for(const [language,labels] of Object.entries(coverLabels)){
  labels.tile={open:language==='fr'?'Ouvert':labels.open,partial:labels.half,closed:language==='nl'?'Dicht':labels.closed,
   opening:labels.opening,closing:labels.closing,idle:labels.idle};
 }
 const coverStates=['open','partial','closed','opening','closing','idle'];
 // Each state belongs to a covering type. Detail controls and navigation are shared across types.
 const coverTypes={curtain:'Gordijnen',blind:'Jaloezieën',shutter:'Rolluik',awning:'Zonnescherm',shade:'Rolgordijn',generic:'Algemeen'};
 const coverKey=(type,id)=>type+id[0].toUpperCase()+id.slice(1)+'Icon';
 const coverControls={
  open:['Openen'],close:['Sluiten'],stop:['Stop','stop'],tilt:['Lamellenhoek','venetian-blind'],
  quarter:['25%'],half:['50%'],threeQuarter:['75%'],minus:['Min','minus'],plus:['Plus','plus'],
  previous:['Vorige','previous'],next:['Volgende','next'],back:['Terug','back'],
 };
 /** Resolve the picture for a live state, keeping the separate half-open shutter artwork. */
 function coverStateIcon(device,value,style={}){
  const type=Object.hasOwn(coverIcons,device.coverType)?device.coverType:'generic';
  const [open,closed]=coverIcons[type];
  return style[coverKey(type,value)]||(value==='closed'?closed:value==='partial'&&type==='shutter'?'shutter-open':open);
 }
 const coverArtwork=(device,style)=>['open','closed'].map(value=>coverStateIcon(device,value,style));
 // Blinds, shutters and generic covers share the framed slat scale.
 const presetIds=['quarter','half','threeQuarter'];
 const presetArt={
  curtain:['curtains-quarter','curtains-half','curtains-three-quarter'],
  shade:['roller-shade-quarter','roller-shade','roller-shade-three-quarter'],
  awning:['awning-quarter','awning-half','awning-three-quarter'],
  shutter:['shutter-quarter','shutter-open','shutter-three-quarter'],
 };
 /** Use the preset's physical opening unless the template overrides its icon. */
 function coverControlIcon(id,style={},device,showPresets=true){
  const preset=presetIds.indexOf(id);
  if(preset>=0)return style[coverKey('cover',id)]||(showPresets?
   (presetArt[device?.coverType]||presetArt.shutter)[preset]:undefined);
  return style[coverKey('cover',id)]||coverControls[id][1]||
   (device&&(id==='open'||id==='close')?coverStateIcon(device,id==='close'?'closed':'open',style):undefined);
 }
 // The picker and the template validator share a fixed list of allowed keys.
 const coverIconGroups=Object.entries(coverTypes).map(([type,name])=>({type,name,fields:coverStates.map(id=>({
  key:coverKey(type,id),id,name:coverLabels.nl[id],device:{coverType:type},
 }))}));
 const navigation=['previous','next','back'];
 for(const [type,name] of [['controls','Bedieningsknoppen'],['navigation','Navigatie']]){
  const fields=Object.keys(coverControls).filter(id=>navigation.includes(id)===(type==='navigation'))
   .map(id=>({key:coverKey('cover',id),id,name:coverControls[id][0]}));
  coverIconGroups.push({type,name,fields});
 }
 const coverIconFields=coverIconGroups.flatMap(group=>group.fields.map(field=>field.key));
 const coverStateColor=(state,style=coverStyle)=>state==='open'?style.cardOn:state==='partial'?style.partial:
  state==='opening'||state==='closing'?style.moving:style.card;
 const coverStateInk=(state,style)=>state==='opening'||state==='closing'?'#FFC38D':
  ['open','partial'].includes(state)?style.on:style.off;
 function coverPercent(value,source,closedAtZero=true){
  if(!Number.isFinite(value))return null;
  const raw=value*(source?.includes('.cover.')?1:100);
  const isTilt=source?.split('|')[1]?.startsWith('windowcoverings_tilt_set');
  return Math.max(0,Math.min(100,Math.round(closedAtZero&&!isTilt?100-raw:raw)));
 }
 const coverPositionReading=device=>device.coverClosedAtZero===false?'cover-direct':'cover';
 const coverHalfArtwork=device=>device.coverType==='shutter'?'shutter-open':'cover-half';
 /** Treat a small residual opening offset as open without rounding the position scale. */
 function coverState(values,position,closedAtZero=true){
  const [motion,level,closed]=values;
  if(motion==='opening'||motion==='closing')return motion;
  const percent=coverPercent(level,position,closedAtZero);
  if(percent!==null)return percent<=2?'open':percent===100?'closed':'partial';
  if(closed===true||motion==='closed')return 'closed';
  if(closed===false||motion==='open')return 'open';
  return ({up:'opening',down:'closing',idle:'idle'})[motion]||'unknown';
 }
 const coverSourceId='studio-cover';
 const coverStateSource=device=>{
  const refs=[device.status,device.level||null,device.closed||null];
  if(device.coverClosedAtZero===false)refs.push(false);
  return coverSourceId+'|'+encodeURIComponent(JSON.stringify(refs));
 };
 function coverStateSpec(source){
  if(!source?.startsWith(coverSourceId+'|'))return null;
  try{
   const refs=JSON.parse(decodeURIComponent(source.slice(coverSourceId.length+1)));
   if(!Array.isArray(refs)||!(refs.length===3||refs.length===4&&refs[3]===false))return null;
   const sources=refs.slice(0,3);
   return heatSource(sources[0])&&sources.slice(1).every(ref=>ref===null||heatSource(ref))&&
    !sources.some(ref=>ref?.startsWith(coverSourceId+'|'))?refs:null;
  }catch{return null;}
 }
 function coverStateReading(refs,read){
  return {type:'string',value:coverState(refs.slice(0,3).map(ref=>ref?read(ref)?.value:undefined),refs[1],refs[3])};
 }
 function simpleShutter(device){
  if(device.coverType!=='shutter')return device;
  const {tilt,...position}=device;
  return {...position,adjustPosition:false,adjustTilt:false,tiltSet:false,
   tiltDirections:[null,null]};
 }
 /** Refresh available controls while preserving a saved order of the same Open and Close commands. */
 function refreshCoverDevices(page,devices){
  const available=new Map(devices.map(device=>[device.id,device]));
  page.devices=page.devices.map(saved=>{
   const current=available.get(saved.id);
   if(!current)return simpleShutter(saved);
   const [open,close,...rest]=current.actions;
   const reversed=open&&close&&saved.actions[0]===close&&saved.actions[1]===open;
   const refreshed={...current,name:saved.name,actions:reversed?[close,open,...rest]:current.actions};
   if(saved.coverPress)setCoverGestures(refreshed,refreshed,saved.coverPress);
   return refreshed;
  });
 }
 function coverDevices(devices){
  const result=[];
  for(const device of devices||[]){
   const caps=device.capabilities||[];
   const states=caps.filter(cap=>cap.id.startsWith('state.cover.'));
   const candidateClasses=['window_coverings','curtains','blinds','sunshade','shutter','shade'];
   if(!states.length&&!candidateClasses.includes(deviceClass(device))&&
      !caps.some(cap=>/^windowcoverings_(?:state|set|closed|tilt_set)(?:\.|$)/.test(cap.id)))continue;
   for(const state of states.length?states:[null]){
    // Keep door, gate, garage, window and damper entities out of the starter design.
    if(state?.coverClass&&!Object.hasOwn(coverCategories,state.coverClass))continue;
    const suffix=state?state.id.slice('state'.length):'';
    const find=id=>caps.find(cap=>cap.id===id+suffix);
    const motion=find('windowcoverings_state'),closed=find('windowcoverings_closed');
    const position=find('windowcoverings_set'),tilt=find('windowcoverings_tilt_set');
    const coverClosedAtZero=device.coverClosedAtZero!==false;
    const coverType=coverCategories[state?.coverClass||device.coverClass||deviceClass(device)]||'generic';
    const source=cap=>device.id+'|'+cap.id;
    const readable=cap=>cap?.getable?source(cap):undefined;
    const percent=(cap,amount)=>cap?.type==='number'&&cap.setable?'set|'+source(cap)+'|'+amount:null;
    const direction=(verb,value)=>{
     if(state)return state.coverCommands?.includes(verb)?'cover|'+source(state)+'|'+verb:null;
     return motion?.setable&&motion.values?.some(choice=>choice.id===value)?'cover|'+source(motion)+'|'+value:null;
    };
    const endpoint=(verb,value)=>direction(verb,value)||percent(position,(verb==='open')===coverClosedAtZero?100:0)||
     (closed?.type==='boolean'&&closed.setable?(verb==='open'?'off|':'on|')+source(closed):null);
    const status=readable(state)||readable(motion)||readable(closed)||readable(position)||readable(tilt);
    if(!status)continue;
    const level=readable(position),slats=readable(tilt);
    const tiltDirection=(verb,cap)=>state?direction(verb):cap?.type==='boolean'&&cap.setable?'cover|'+source(cap)+'|true':null;
    const tiltDirections=[tiltDirection('close_tilt',find('windowcoverings_tilt_down')),tiltDirection('open_tilt',find('windowcoverings_tilt_up'))];
    const tiltSet=Boolean(slats&&tilt.setable);
    const adjustTilt=tiltSet||tiltDirections.some(Boolean);
    const actions=[endpoint('open','up'),endpoint('close','down'),percent(position,50),direction('stop','idle')];
    if(!actions.some(Boolean)&&!adjustTilt)continue;
    const name=(state?.title||device.name||'').trim();
    result.push(simpleShutter({id:status,name,coverType,coverClosedAtZero,
     status,...(level?{level}:{}),...(readable(closed)?{closed:source(closed)}:{}),
     ...(slats?{tilt:slats}:{}),adjustPosition:Boolean(level&&position.setable),adjustTilt,tiltSet,tiltDirections,actions}));
   }
  }
  return result;
 }
 const coverKeys=panel=>navigationKeys(panel).slice(2,-1).slice(0,7);
 /** A manually swapped endpoint reverses presets and holds as well as taps. */
 function coverIncreasesToOpen(device){
  const opening=device.actions[0]?.split('|').at(-1);
  if(opening==='0'||opening==='100')return opening==='100';
  return (device.coverClosedAtZero!==false)!==['down','close','on'].includes(opening);
 }
 /** Derive presets only from an existing writable half-position command. */
 function coverPreset(device,amount){
  const half=device.actions[2];
  if(!half?.startsWith('set|')||!half.endsWith('|50'))return null;
  return half.slice(0,-2)+(coverIncreasesToOpen(device)?amount:100-amount);
 }
 const coverSlotIds=['open','close',...presetIds,'stop','tilt'];
 /** A page may leave gaps or retain assignments beyond a smaller panel's capacity. */
 function validCoverLayout(layout){
  const slots=layout?.slots;
  if(!Array.isArray(slots)||!slots.length||slots.length>7||!slots.every(id=>id===null||coverSlotIds.includes(id)))return false;
  const assigned=slots.filter(Boolean);
  return assigned.length===new Set(assigned).size;
 }
 /** Preserve physical positions for manual assignments, even when a device lacks a function. */
 function coverButtons(device,panel,layout){
  const keys=coverKeys(panel);
  const [open,close,half,stopAction]=device.actions;
  const stop=!layout&&device.coverType==='shutter'?null:stopAction;
  const commands={open,close,half,stop,tilt:device.adjustTilt?'tilt':null};
  const arrangement=layout?.slots||automaticCoverSlots(keys,panel,commands);
  const percentages={quarter:25,half:50,threeQuarter:75};
  return keys.flatMap((key,slot)=>{
   const id=arrangement[slot];
   const command=id==='quarter'||id==='threeQuarter'?coverPreset(device,percentages[id]):commands[id];
   return command?[{id,key,slot,command,percent:percentages[id]}]:[];
  });
 }
 /** Fill free controls in opening order. Previously placed layouts keep half first. */
 function automaticCoverSlots(keys,panel,commands){
  const {half,stop,tilt}=commands;
  const arrangement=keys.length>=5?['open','close','half','stop','tilt']:keys.length===3?
   ['open','close',tilt?'tilt':half?'half':'stop']:[tilt?'tilt':stop?'stop':'half'];
  if(keys.length<5||!half?.startsWith('set|')||!half.endsWith('|50'))return arrangement;
  const free=keys.length===7&&(stop||tilt)?[5,6]:[3,4].filter(i=>!commands[arrangement[i]]);
  if(free.length){
   const sorted=panel.sortedCoverPresets!==false;
   arrangement[2]=sorted?'quarter':'half';
   arrangement[free[0]]=sorted?'half':'quarter';
   if(free.length>1)arrangement[free[1]]='threeQuarter';
  }
  return arrangement;
 }
 /** Resolve taps and repeated position steps without turning a hold into an endpoint tap. */
 function coverAction(device,panel,button,code,tilt,layout){
  if(code===2)return coverButtons(device,panel,layout).find(key=>key.key===button&&key.id!=='tilt')?.command||null;
  if(code===17||code===18)return coverKeys(panel).length===1?device.actions[button-1]:null;
  const slats=tilt??(code===11||code===12||code===22||code===23);
  if(![9,10,11,12,20,21,22,23].includes(code)||button!==1&&button!==2)return null;
  if(slats&&!device.tiltSet)return code<20?device.tiltDirections?.[button-1]||null:null;
  if((code===20||code===21)&&device.level&&device.actions[2]){
   const increases=coverIncreasesToOpen(device);
   return 'adjust|'+device.level+'|'+((button===1)===increases?5:-5);
  }
  const source=slats?device.tilt:device.adjustPosition&&device.level;
  const step=button===1?-5:5;
  return source?'adjust|'+source+'|'+(slats||device.coverClosedAtZero===false?step:-step):null;
 }
 const lampIsOn=value=>value===true||value==='on'||value==='true';
 const appearanceColors=Object.fromEntries(Object.entries(palette.templateColors).map(([kind,colors])=>[kind,Object.keys(colors)]));
 const appearanceIcons=['icon','iconOn','iconOff'];
 // Keep navigation and individual thermostat faces independent of legacy state overrides.
 const heatIcons={
  icon:['Apparaaticoontje','temperature'],iconOn:['Icoon actief',null],iconOff:['Icoon inactief',null],
  ecoModeIcon:['Eco','plant'],scheduleModeIcon:['Schema','clock'],comfortModeIcon:['Comfort','sun'],
  offModeIcon:['Uit','power'],heatModeIcon:['Verwarming','temperature'],coolModeIcon:['Koelen','temperature'],
  defrostModeIcon:['Vorstbeveiliging','snow'],autoModeIcon:['Automatisch','sync'],boostModeIcon:['Boost','bolt'],
  otherModeIcon:['Overig','temperature'],detailIcon:['Detailpagina','temperature'],
  roomIcon:['Kamer','room-living'],measuredIcon:['Gemeten','temperature'],targetIcon:['Doel','target-temperature'],
  heatingIcon:['Verwarmt','heat-waves'],coolingIcon:['Koelt','snow'],
  minusIcon:['Koeler','minus'],plusIcon:['Warmer','plus'],
  pagePreviousIcon:['Vorige','previous'],pageNextIcon:['Volgende','next'],backIcon:['Terug','back'],
 };
 const heatIconGroups=[
  ['Kamers',['icon','roomIcon','measuredIcon','targetIcon','heatingIcon','coolingIcon']],
  ['Detailpagina',['detailIcon','minusIcon','plusIcon','iconOn','iconOff']],
  ['Knopacties',Object.keys(heatIcons).filter(key=>key.endsWith('ModeIcon'))],
  ['Navigatie',['backIcon','pageNextIcon','pagePreviousIcon']],
 ].map(([name,keys],index)=>({name,type:String(index),fields:keys.map(key=>({key,name:heatIcons[key][0],icon:heatIcons[key][1]}))}));
 // Keep the sun used for sunshine readings independent of the clear-sky symbol.
 // The same category keys drive the collection rows and the conditional More button.
 const wasteIconFields=['titleIcon',...waste.overflowChoices({}).map(({value})=>value+'Icon'),'moreIcon','backIcon'];
 const appearanceIconFields=kind=>kind==='heat'?Object.keys(heatIcons):
  kind==='weather'?[...weather().pageControls.map(tab=>tab.id+'Icon'),
  ...Array.from(new Set(Object.values(weather().icons)),id=>'condition-weather-'+id),
  ...['rain-chance','wind-speed','humidity','uv-index','clear-day','rainfall','pressure','wind-direction','wind-gusts'].map(id=>'metric-weather-'+id)]:
  kind==='energy'?Object.keys(energyIcons):kind==='media'?mediaIconFields:kind==='cover'?coverIconFields:
  kind==='charger'?Object.keys(chargerIcons):kind==='waste'?wasteIconFields:kind==='incidents'?incidentIconFields.map(field=>field.key):kind==='car'?Object.keys(car.icons):['detail','list','pin'].includes(kind)?[]:appearanceIcons;
 const appearanceHex=value=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
 const templateAppearance=kind=>Object.hasOwn(appearanceColors,kind);
 /** Resolves template palette references and defaults for the preview and panel. */
 function templateStyle(template,state={}){
  const kind=template?.kind,appearance=template?.appearance||{};
  const defaults=kind==='media'?mediaStyle:kind==='heat'?{accent:heatAccent}:kind==='cover'?coverStyle:{accent:lampOverviewStyle.on};
  const fields=palette.templateColors[kind]||{};
  const custom=Object.fromEntries(Object.keys(fields).map(key=>[key,palette.fieldColor(state,appearance,key,null)]));
  const colors=Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,custom[key]||palette.templateColor(state,id)]));
  if(kind==='charger')colors.chargerFaces=Object.fromEntries(Object.entries(chargerIcons).map(([key,face])=>
   [key,appearance[key]?{name:face.name,color:face.color,icon:appearance[key]}:key==='gridIcon'?{...face,svg:gridIcon()}:face]));
  if(kind==='energy')return {...colors,energyFaces:Object.fromEntries(Object.entries(energyIcons).map(([key,{name,color,...symbol}])=>
   [key,{name,color:colors[color]||color,...(appearance[key]?{icon:appearance[key]}:symbol)}]))};
  if(kind==='incidents')for(const {key,icon} of incidentIconFields)colors[key]=appearance[key]||icon;
  if(kind==='media'){
   colors.mediaLayout=template.mediaLayout;
   colors.mediaControls=!!(template.mediaGestures||template.mediaLayout);
   // State colours inherit the button choice first, then the original per-control defaults.
   const playerDefaults={...colors,accent:colors.on,customOn:custom.on,customOff:custom.off,keyIconOn:null,keyIconOff:null};
   colors.keyText=custom.keyText;
   colors.keyIcon=custom.keyIcon;
   for(const suffix of ['On','Off']){
    colors['keyText'+suffix]=custom['keyText'+suffix]||colors.keyText||mediaOverviewButtonFace('speaker',suffix==='On',playerDefaults).color;
    colors['keyIcon'+suffix]=custom['keyIcon'+suffix]||colors.keyIcon;
   }
   if(colors.keyIcon)colors.next=colors.back=colors.keyIcon;
  }
  if(kind==='media')for(const key of mediaIconFields)if(appearance[key])colors[key]=appearance[key];
  if(kind==='cover'||kind==='heat'||kind==='waste')for(const key of appearanceIconFields(kind))if(appearance[key])colors[key]=appearance[key];
  return {...lampOverviewStyle,...defaults,...colors,icon:appearance.icon,iconOn:appearance.iconOn,iconOff:appearance.iconOff,
   muted:custom.off||(['list','detail'].includes(kind)?colors.off:palette.templateColor(state,'template-muted')),
   accent:colors.on||defaults.accent,customOff:custom.off,customOn:custom.on,customCardOn:custom.cardOn,customText:custom.text};
 }
 // Only the two grid labels are needed at startup. Keep SVG artwork lazy.
 const gridRows=[energyIcons.gridImportIcon,energyIcons.gridExportIcon].map(face=>
  ({...face,color:palette.templateColor({},palette.templateColors.energy[face.color])}));
 const lampOverviewIcon=(on,style=lampOverviewStyle)=>({
  icon:on?style.iconOn||'bulb-on':style.iconOff||'bulb',color:on?style.on:style.off,
 });
 // Shared word breaks and geometry for the 160 × 80 button screen.
 const sheetArrowLayout=icon=>({iconY:5,iconHeight:70,iconSize:icon==='back'?54:48});
 // Uses the same icon-only More face on home, menu and audio detail buttons.
 const moreArrow=Object.freeze({type:2,icon:'next',color:'#4A86E8',size:48});
 const cleanPanelLabel=value=>value.normalize('NFC').replace(/[^\u0020-\uD7FF\uE000-\uFFFF]/gu,' ').trim().replace(/\s+/gu,' ')||'—';
 const labelBytes=text=>[...text].reduce((total,char)=>{
  const code=char.charCodeAt(0);
  return total+(code<128?1:code<2048?2:3);
 },0);
 function buttonLabelText(value){
  const name=cleanPanelLabel(value);
  const width=text=>[...text].reduce((total,char)=>total+(/[MWmw@%]/.test(char)?1.5:
   /[ilIjt .,:!|]/.test(char)?0.6:/[\u2E80-\u9FFF]/u.test(char)?1.7:1),0);
  const fits=(line,limit)=>width(line)<=limit&&labelBytes(line)<=48;
  function wrap(limit){
   const lines=[];
   let line='';
   for(const word of name.split(' ')){
    const joined=line?line+' '+word:word;
    if(fits(joined,limit)){line=joined;continue;}
    if(line)lines.push(line);
    line='';
    for(const char of word){
     if(!fits(line+char,limit)){lines.push(line);line='';}
     line+=char;
    }
   }
   if(line)lines.push(line);
   return lines;
  }
  function ellipsize(lines,maxLines,limit){
   if(lines.length<=maxLines)return lines;
   const shortened=lines.slice(0,maxLines);
   const last=Array.from(shortened.at(-1));
   while(!fits(last.join('')+'…',limit))last.pop();
   shortened[maxLines-1]=last.join('').trimEnd()+'…';
   return shortened;
  }
  return {name,fits,wrap,ellipsize};
 }
 /** Measure single controls and retain the established wrapping of long heating labels. */
 function lampButtonLabel(value,lighting=false){
  const {name,fits,wrap,ellipsize}=buttonLabelText(lighting?lampOverviewName(value):value);
  const singleLineLimit=lighting?19:22;
  const twoLineLimit=lighting?20:22;
  let lines=[name],size=lighting?20:18,lineHeight=lighting?22:18;
  if(!fits(name,singleLineLimit)){
   lines=wrap(twoLineLimit);
   if(lines.length>2){
    size=16;
    lineHeight=15;
    lines=ellipsize(wrap(26),3,26);
   }
  }
  if(lines.length===1){
   const face=templateButtonLayout(name,'top');
   return {lines,size:face.label.size,lineHeight:face.label.height,iconY:face.icon.y,
    iconHeight:face.icon.height,iconSize:face.icon.size};
  }
  const iconY=lighting?46:lines.length*lineHeight+3;
  const iconHeight=(lighting?78:75)-iconY;
  return {lines,size,lineHeight,iconY,iconHeight,iconSize:Math.min(48,iconHeight)};
 }
 function panelLabelWidth(value,size,metrics=fontMetrics()){
  const {span,glyphs,positiveKern}=metrics;
  const scale=size/span;
  let pen=0,previous=0,left=0,right=0;
  for(const char of value){
   let code=char.charCodeAt(0);
   if(!glyphs[code])code=63;
   const [advance,start,end]=glyphs[code];
   // Positive kerning may widen the ink. Omitting negative kerning is conservative.
   pen+=positiveKern[previous*65536+code]||0;
   const x=Math.round(pen*scale);
   if(start!==end){
    left=Math.min(left,x+Math.floor(start*scale));
    right=Math.max(right,x+Math.ceil(end*scale));
   }
   pen+=advance;
   previous=code;
  }
  return right-left+(size<=22?3:0); // Reserve room for rounded bearings in the small hint atlas.
 }
 /** Balance two lines at the largest fitting size, retaining separators on the first line. */
 function fitOverviewName(value,width,singleSize,twoLineSize,minSize,truncate=false,metrics=fontMetrics()){
  const name=cleanPanelLabel(value);
  const fits=(line,size)=>Boolean(line)&&labelBytes(line)<=48&&panelLabelWidth(line,size,metrics)<=width-4;
  if(fits(name,singleSize))return {lines:[name],size:singleSize};
  const split=index=>[name.slice(0,index).trimEnd(),name.slice(index).trimStart()];
  const wordBreaks=[...name.matchAll(/[ /\u002D\u2010\u2011\u2012\u2013\u2014]/gu)]
   .map(mark=>split(mark.index+1)).filter(lines=>lines.every(Boolean));
  function fitPair(candidates){
   for(let size=twoLineSize;size>=minSize;size--){
    const fitting=candidates.filter(lines=>lines.every(line=>fits(line,size)));
    if(fitting.length){
     const longest=lines=>Math.max(...lines.map(line=>panelLabelWidth(line,size,metrics)));
     const lines=fitting.reduce((best,pair)=>longest(pair)<longest(best)?pair:best);
     return {lines,size};
    }
   }
   return null;
  }
  if(wordBreaks.length){
   const wrapped=fitPair(wordBreaks);
   if(wrapped)return wrapped;
  }
  for(let size=singleSize-1;size>=minSize;size--)
   if(fits(name,size))return {lines:[name],size};
  if(truncate){
   for(const [prefix] of wordBreaks.toReversed()){
    const shortened=prefix+'…';
    if(fits(shortened,minSize))return {lines:[shortened],size:minSize};
    const candidates=[...shortened.matchAll(/ /g)].map(({index})=>[shortened.slice(0,index),shortened.slice(index+1)]);
    const wrapped=fitPair(candidates);
    if(wrapped)return wrapped;
   }
  }
  const characterBreaks=Array.from({length:name.length-1},(_,index)=>split(index+1));
  const wrapped=fitPair(characterBreaks);
  if(wrapped)return wrapped;
  const first=characterBreaks.findLast(([line])=>fits(line,minSize));
  let rest=first[1];
  while(!fits(rest+'…',minSize))rest=rest.slice(0,-1).trimEnd();
  return {lines:[first[0],rest+'…'],size:minSize};
 }
 /** Fits a label on two fixed rows, preferring word boundaries and retaining its font size. */
 function fitIncidentLabel(value,width,size,metrics=fontMetrics()){
  const name=cleanPanelLabel(value);
  const fits=line=>labelBytes(line)<=48&&panelLabelWidth(line,size,metrics)<=width-5;
  if(fits(name))return {lines:[name],size};
  function fittingPrefix(text,suffix=''){
   let end=text.length;
   while(end&&!fits(text.slice(0,end).trimEnd()+suffix))end--;
   const prefix=text.slice(0,end).trimEnd();
   if(end===text.length||text[end]===' '||prefix.endsWith('-'))return prefix;
   const boundary=[...prefix.matchAll(/ |-/g)].at(-1);
   return boundary?prefix.slice(0,boundary.index+(boundary[0]==='-'?1:0)):prefix;
  }
  const first=fittingPrefix(name);
  const rest=name.slice(first.length).trimStart();
  return {lines:[first,fits(rest)?rest:fittingPrefix(rest,'…')+'…'],size};
 }
 // Category and device labels share the same type scale for each tile density.
 const incidentDeviceTileLabel=(value,compact)=>fitIncidentLabel(value,122,
  compact?12:lampOverviewStyle.nameSize,fontMetrics().inter);
 const incidentCategoryLabel=incidentDeviceTileLabel;
 // Fits the device name beside its icon on the detail page.
 function incidentDetailLabel(value){
  let name=cleanPanelLabel(value);
  if(labelBytes(name)>56){
   while(labelBytes(name)>53)name=name.slice(0,-1);
   name=name.trimEnd()+'…';
  }
  return fitIncidentLabel(name,230,23,fontMetrics().inter);
 }
 /** Share the measured label and icon boxes of generated keys across previews and panel layouts. */
 function templateButtonLayout(value,position){
  const width=152;
  let size=32;
  while(size>6&&panelLabelWidth(value,size)>width-4)size--;
  const height=Math.max(22,size);
  const iconSize=Math.min(48,76-height);
  const above=position==='top';
  const y=Math.floor((80-height-iconSize)/2);
  return {label:{x:4,y:above?1:79-height,width,height,size},
   icon:{x:4,y:above?height+y:y,width,height:iconSize,size:iconSize}};
 }
 /** Reflect the two blocks as units to retain reading order within multi-line names. */
 function deviceOverviewButtonLayout(value,kind,position,right=false,limit=Infinity){
  const face=buttonSide(defaultOverviewButtonLayout(value,kind,position,limit),right);
  if(position==='top'){
   face.icon.y=80-face.icon.y-face.icon.height;
   face.label.y=80-face.label.y-face.label.height*(kind==='incident'?2:face.lines.length);
  }
  return face;
 }
 /** Share the horizontal lighting, heating, covering and media layout unless the page explicitly stacks the label. */
 function defaultOverviewButtonLayout(value,kind,position,limit){
  const sideBySide=kind==='lamp'||kind==='cover'||kind==='media'||kind==='heat';
  if(sideBySide&&!position){
   const width=110;
   const {lines,size}=fitOverviewName(value,width,Math.min(limit,36),Math.min(limit,33),Math.min(limit,16));
   const height=Math.max(24,2*Math.ceil(size/2));
   return {icon:{x:7,y:24,width:32,height:32,size:32},
    label:{x:45,y:40-lines.length*height/2,width,height,size},lines};
  }
  if(kind==='incident-dismiss'){
   const {lines,size}=fitIncidentLabel(value,152,35);
   const height=38/lines.length;
   return {icon:{x:61,y:2,width:38,height:38,size:38},label:{x:4,y:42,width:152,height,size:Math.min(size,height)},lines};
  }
  if(kind==='incident'){
   const {lines,size}=fitIncidentLabel(value,152,28);
   return {icon:{x:65,y:2,width:30,height:30,size:30},label:{x:4,y:34,width:152,height:23,size},lines};
  }
  const icon=sideBySide?{x:5,y:2,width:34,height:34,size:34}:{x:7,y:5,width:21,height:21,size:21};
  const width=152;
  const {lines,size}=fitOverviewName(value,width,Math.min(limit,38),Math.min(limit,sideBySide?24:28),Math.min(limit,16));
  const single=lines.length===1;
  const label=sideBySide?{x:4,y:36,width,height:single?40:22,size}:
   {x:4,y:single?35:28,width,height:single?41:24,size};
  return {icon,label,lines};
 }
 /** Measure the whole list before pagination. Reflow only names that can use fewer lines at the shared size. */
 function overviewButtonLayouts(names,kind,position,captions=[]){
  const layouts=new Map();
  let size=Math.min(...captions.map(label=>label.size));
  for(const name of names){
   if(layouts.has(name))continue;
   const face=deviceOverviewButtonLayout(name,kind,position);
   layouts.set(name,face);
   size=Math.min(size,face.label.size);
  }
  for(const caption of captions)caption.size=size;
  for(const [name,face] of layouts){
   if(face.label.size!==size)layouts.set(name,deviceOverviewButtonLayout(name,kind,position,false,size));
  }
  return layouts;
 }
 /** Reflect geometry only. Keep the text, line order and icon artwork unchanged. */
 function buttonSide(face,right){
  if(!right)return face;
  const reflect=box=>({...box,x:160-box.x-box.width});
  return {...face,icon:reflect(face.icon),label:reflect(face.label)};
 }
 /** Only generated captions participate, leaving custom layout and reading sizes intact. */
 function matchButtonLabels(labels){
  if(!labels.length)return;
  const size=Math.min(...labels.map(label=>label.size));
  for(const label of labels)label.size=size;
 }
 function mediaOverviewCardLabel(value,nameSize=mediaStyle.nameSize){
  const width=lampCard(0).width-16;
  const {lines,size}=fitOverviewName(value,width,nameSize,nameSize,13,false,fontMetrics().inter);
  const single=lines.length===1;
  return {label:{x:8,y:single?44:40,width,height:single?24:20,size},lines};
 }
 const HEAT_BUILD=187;
 const HEAT_LOCAL_BUILD=192;
 const heatAccent='#FFAB8A';
 function heatOverviewButtonFace(style=templateStyle({kind:'heat'})){
  const color=style.customOn||(style.accent===heatAccent?'#FFD84D':style.accent);
  return {icon:style.icon||'temperature',color};
 }
 const adjustmentHints=[
  {x:19,y:194,width:97,height:44,size:42,text:'−',color:'#9BCDFF',textAlign:'left'},
  {x:204,y:194,width:97,height:44,size:42,text:'+',color:'#FFB979',textAlign:'right'},
 ];
 const heatAdjustments=[
  {icon:'minus',label:'Koeler',x:19,y:202,width:34,height:34,color:'#378FFF'},
  {icon:'plus',label:'Warmer',x:267,y:202,width:34,height:34,color:'#FF861F'},
 ];
 const heatDetailLayout={
  arc:{x:65,y:47,width:190,height:113},
  targetLabel:{x:94,y:82,width:132,height:24,size:17,textAlign:'center'},
  target:{x:85,y:103,width:150,height:53,size:44,textAlign:'center'},
  measuredLabel:{x:53,y:163,width:106,height:31,size:17,textAlign:'right'},
  measured:{x:164,y:163,width:101,height:31,size:22,textAlign:'left'},
 };
 const heatMeter=unit=>{
  const [min,max]=unit==='°F'?[59,77]:unit==='K'?[288.15,298.15]:[15,25];
  return {style:'arc',min,max};
 };
 const heatMeterColors={stops:[
  {value:0,color:'#539CFF'},{value:35,color:'#75C6FF'},
  {value:65,color:'#FFBA72'},{value:100,color:'#FF514F'},
 ]};
 const heatKeys=panel=>lampKeys(panel);
 function heatAppearanceState(device){
  const modes=device.modes||[];
  const off=modes.find(mode=>mode.power)||modes.find(mode=>mode.value==='off');
  if(!off)return null;
  const encoder=new TextEncoder();
  const active=off.power?['true']:[...new Set(modes.filter(mode=>mode.source===off.source&&mode.value!=='off')
   .map(mode=>mode.value))].filter(value=>encoder.encode(value).length<=48).slice(0,16);
  return active.length?{source:off.source,active}:null;
 }

 // Map aliases and device-specific modes to the same defaults in the selector and on the panel.
 function heatModeField(value){
  const key=(value==='heating'?'heat':value==='cooling'?'cool':value)+'ModeIcon';
  return Object.hasOwn(heatIcons,key)?key:'otherModeIcon';
 }
 const heatModeIcon=id=>heatIcons[heatModeField(id)][1];
 const coolingColor='#FFFFFF';
 /** Active cooling matches the room indicator unless the user chose an active colour. */
 function heatModeFace(value,active,style=templateStyle({kind:'heat'})){
  const override=active?style.customOn:style.customOff;
  const field=heatModeField(value);
  const color=field==='coolModeIcon'&&active?coolingColor:
   value==='defrost'?(active?'#9BCDFF':'#78ADDA'):(active?style.on:style.off);
  const custom=style[field];
  return {icon:custom||(active?style.iconOn:style.iconOff)||heatModeIcon(value),color:override||color};
 }
 const heatModeAction=(source,value)=>'heat-mode|'+source+'|'+encodeURIComponent(value);
 function parseHeatMode(action){
  const [verb,deviceId,capabilityId,encoded,...rest]=action.split('|');
  if(verb!=='heat-mode'||!deviceId||!capabilityId||!encoded||rest.length)return null;
  try{return {deviceId,capabilityId,value:decodeURIComponent(encoded)};}catch{return null;}
 }
 const HEAT_ACTIVITY_WAVES_BUILD=203;
 const heatActivityFaces={
  heating:{icon:'heat-waves',color:'#FF654F',label:'Verwarmt'},
  cooling:{icon:'snow',color:coolingColor,label:'Koelt'},
 };
 function heatActivity(target,caps){
  const [deviceId,id]=String(target||'').split('|');
  if(!deviceId||!id)return null;
  const suffix=id.slice('target_temperature'.length);
  const local=(cap,kind)=>cap.type===kind&&cap.getable&&!cap.setable&&
   cap.id.slice(cap.id.split('.')[0].length)===suffix;
  const selector=caps.find(cap=>['enum','string'].includes(cap.type)&&local(cap,cap.type)&&
   /(?:^|_)(?:activity|action|operating_state|operation_state|running_state|thermostat_state|hvac_state)$/.test(cap.id.split('.')[0])&&
   (cap.type==='enum'?cap.values?.some(choice=>Object.hasOwn(heatActivityFaces,choice.id)):
    /^(?:hvac_action|thermostat_activity)(?:\.|$)/.test(cap.id)));
  if(selector)return {source:deviceId+'|'+selector.id};
  const flags=['heating','cooling'].flatMap(kind=>{
   const cap=caps.find(cap=>local(cap,'boolean')&&cap.id.split('.')[0]===kind+'_active');
   return cap?[{source:deviceId+'|'+cap.id,kind}]:[];
  });
  return flags.length===1?flags[0]:null;
 }
 function homeAssistantHeatActivity(target){
  const match=/^(ha-(?:device|entity):[^|]+)\|target_temperature(\.climate\.[^|]+)$/.exec(target);
  return match?{source:match[1]+'|thermostat_activity'+match[2]}:null;
 }
 function heatActivityChoices(activity,style={}){
  return (activity.kind?[activity.kind]:Object.keys(heatActivityFaces)).map(kind=>
   ({value:activity.kind?'true':kind,...heatActivityFaces[kind],icon:style[kind+'Icon']||heatActivityFaces[kind].icon}));
 }
 function heatDevices(devices){
  return devices.flatMap(device=>{
   const caps=device.capabilities||[];
   const base=cap=>cap.id.split('.')[0];
   const options=cap=>cap?.type==='enum'&&cap.getable&&cap.setable&&Array.isArray(cap.values)?cap.values:[];
   return caps.filter(cap=>base(cap)==='target_temperature'&&cap.type==='number'&&cap.getable&&cap.setable)
    .flatMap(target=>{
     const suffix=target.id.slice(base(target).length);
     const measured=caps.find(cap=>cap.id==='measure_temperature'+suffix&&cap.getable)||
      caps.find(cap=>cap.id==='measure_temperature'&&cap.getable);
     if(measured?.type!=='number')return [];
     const targetSource=device.id+'|'+target.id;
     const unit=target.units||measured.units||'°C';
     if(!['°C','°F','K'].includes(unit)||measured.units&&measured.units!==unit)return [];
     const modes=caps.filter(cap=>{
      if(!options(cap).length)return false;
      if(['thermostat_mode','climate_preset'].includes(base(cap)))
       return !cap.id.includes('.')||cap.id.slice(base(cap).length)===suffix;
      return (!cap.id.includes('.')||cap.id.slice(base(cap).length)===suffix)&&
       /(?:^|_)(?:program|thermostat|heating|hvac|preset)(?:_|$)/i.test(base(cap))&&
       options(cap).some(choice=>['schedule','eco','comfort','heat','off','defrost'].includes(choice.id));
     }).flatMap(cap=>options(cap).filter(choice=>typeof choice.id==='string'&&choice.id.length>0&&choice.id.length<=100)
      .map(choice=>({source:device.id+'|'+cap.id,value:choice.id,label:(typeof choice.title==='string'?choice.title:choice.id).slice(0,80)})));
     const power=caps.find(cap=>cap.id==='onoff'&&cap.type==='boolean'&&cap.setable);
     if(power&&!modes.some(mode=>mode.value==='off'))
      modes.push({source:device.id+'|'+power.id,value:'off',label:'Uit',power:true});
     const step=Number.isFinite(target.step)&&target.step>0?target.step:unit==='°F'?1:.5;
     const name=caps.filter(cap=>base(cap)==='target_temperature').length>1?device.name+' · '+(target.title||suffix):device.name;
     return [{id:targetSource,name:name.slice(0,80),measured:device.id+'|'+measured.id,target:targetSource,unit,step,
      ...(Number.isFinite(target.min)?{min:target.min}:{}),...(Number.isFinite(target.max)?{max:target.max}:{}),modes:modes.slice(0,24)}];
    });
  });
 }
 function heatActions(device,panel){
  const slots=heatKeys(panel).length;
  const selected=(device.controls||device.modes.slice(0,slots)).slice(0,slots);
  const modes=selected.map(mode=>mode.power?'off|'+mode.source:heatModeAction(mode.source,mode.value));
  return [...Array.from({length:5},(_,index)=>modes[index]||null),
   'adjust|'+device.target+'|'+(-device.step),'adjust|'+device.target+'|'+device.step];
 }
 const heatCardReadings=[
  {id:'measured',label:'Gemeten',x:8,y:32,color:'text'},
  {id:'target',label:'Doel',x:8,y:56,color:'accent'},
 ];
 const heatCardIconSize=18;
 /** Share the measured and target symbols with the icon picker. */
 function heatCardIcon(reading,color,style={}){
  const key=reading.id+'Icon';
  return icons.svg(style[key]||heatIcons[key][1],color,heatCardIconSize);
 }
 const extendedOverviewCard=(index,slots)=>{
  const rows=Math.ceil(slots/2),height=Math.floor((192-4*(rows-1))/rows);
  return {x:19+(index%2)*144,y:43+Math.floor(index/2)*(height+4),width:138,height};
 };
 const lampCard=index=>({x:19+(index%2)*144,y:48+Math.floor(index/2)*90,width:138,height:84});
 const defaultLampControls=['power','dimDown','dimUp','color','warmer'];
 const defaultLampFields=[
  {kind:'name',x:4,y:6,width:92,size:27,color:'#9DE8C9'},
  {kind:'status',x:4,y:30,width:45,size:26,color:'#FFFFFF'},
  {kind:'level',x:53,y:30,width:43,size:26,color:'#FFFFFF'},
  {kind:'color',x:4,y:56,width:45,size:22,color:'#9DE8C9'},
  {kind:'temperature',x:53,y:56,width:43,size:22,color:'#FFFFFF'},
 ];
 const lampKeys=panel=>{
  const model=layout(panel);
  return [...model.actions,...model.select.slice(3,5),...(model.select.length===4?[model.next]:[])];
 };
 function lampCommand(device,control){
  switch(control){
   case 'power':return device.power||null;
   case 'dimDown':return device.level&&!device.readOnlyLevel?'adjust|'+device.level+'|-5':null;
   case 'dimUp':return device.level&&!device.readOnlyLevel?'adjust|'+device.level+'|5':null;
   case 'color':return device.hue?'adjust|'+device.hue+'|0.08333333':null;
   case 'warmer':case 'cooler':{
    if(!device.temperature||device.readOnlyTemperature)return null;
    const kelvin=device.temperature.includes('|light_temperature.light.');
    const step=kelvin?250:0.05;
    return 'adjust|'+device.temperature+'|'+(control==='warmer'?-step:step);
   }
   default:return null;
  }
 }

 // The applied order is authoritative. Each controller must revalidate the target before recall.
 function lampScenes(device){
  if(device.groupMembers||!device.status||!Array.isArray(device.scenes))return [];
  if(!device.status.startsWith('studio-light-room:hue-room-')){
   return device.scenes.filter(s=>typeof s?.name==='string'&&s.name.trim()&&typeof s.id==='string'&&
    /^(?:(?:mood|homey-hue):[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|ha:[a-f0-9]{32})$/.test(s.id)).slice(0,MAX_MEDIA_FAVORITES);
  }
  return device.scenes.filter(item=>typeof item?.name==='string'&&item.name.trim()&&
   typeof item.id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.id)).slice(0,MAX_MEDIA_FAVORITES);
 }
 const LAMP_SCENES_BUILD=345,LAMP_SCENE_KEYS_BUILD=346;
 // Reserve Back on every sheet and the bottom left key only when paging is needed.
 function lampSceneSheets(device,panel,scenes=lampScenes(device)){
  const slots=panel.count*2-1;
  if(slots<3||!scenes.length)return [];
  const modes=lampSupportedModes(device,panel).filter(Boolean);
  if(modes[0]!=='on')return [];
  modes.splice(1,0,'scenes');
  if(modes.length<=slots)return [modes];
  const second=modes.splice(slots-1);
  while(second.length<slots-1)second.push(null);
  return [[...modes,'more'],[...second,'previous']];
 }
 // Shared labels and symbols for scene navigation on the panel and in Studio.
 function lampSceneKeys(lang){
  const [scenes,more,previous,apply]=({nl:['Scènes','Meer','Vorige','Activeren'],
   de:['Szenen','Mehr','Zurück','Aktivieren'],es:['Escenas','Más','Anterior','Activar'],fr:['Scènes','Plus','Précédent','Activer']})[lang]||['Scenes','More','Previous','Activate'];
  return {scenes:[scenes,'heart'],more:[more,'next'],previous:[previous,'previous'],apply:[apply,'play']};
 }
 // Shared hint for the power view and the interactive preview.
 const lampSceneHint=lang=>({nl:'Houd Aan/uit vast voor scènes',fr:'Maintenir Marche/Arrêt pour les scènes'})[lang]||'Hold On/off for scenes';
 function availablePageDevices(catalog,lampsOnly=false,rooms=false){
  const NumericActions=numericActions(),MqttModel=mqttModel();
  const result=[];
  const integrated=catalog.nativeHomeAssistant;
  for(const device of catalog.devices||[]){
   const room=isLightRoom(device.id);
   if(room!==rooms)continue;
   const huePlug=room&&device.class==='socket'&&device.id.startsWith('studio-light-room:hue-');
   if(lampsOnly&&huePlug)continue;
   for(const power of device.capabilities||[]){
    const kind=power.id.split('.')[0], suffix=power.id.slice(kind.length);
    const actionSupported=room?power.setable:integrated?/^\.(light|switch|fan|input_boolean)\./.test(suffix):power.setable;
    if(lampsOnly&&!room&&!(integrated?suffix.startsWith('.light.'):deviceClass(device)==='light'))continue;
    if(kind!=='onoff'||!power.getable||(!lampsOnly&&!actionSupported)||power.type!=='boolean')continue;
    const identity=device.id+'|'+power.id;
    const numeric=key=>device.capabilities.find(cap=>cap.id===key+suffix&&cap.type==='number');
    const source=cap=>cap&&device.id+'|'+cap.id;
    const dim=numeric('dim');
    const canDim=NumericActions.supports(dim,'adjust');
    const level=(canDim||(lampsOnly&&dim?.getable))?source(dim):undefined;
    const toggle=actionSupported?(integrated&&!room?MqttModel.encode({broker:'ha-api',topic:suffix.slice(1),payload:'toggle',event:'click'}):'toggle|'+identity):null;
    const hue=lampsOnly?numeric('light_hue'):undefined;
    const adjustableHue=NumericActions.supports(hue,'adjust')?source(hue):undefined;
    const saturation=lampsOnly?numeric('light_saturation'):undefined;
    const adjustableSaturation=NumericActions.supports(saturation,'adjust')?source(saturation):undefined;
    const tint=lampsOnly?numeric('light_temperature'):undefined;
    const canAdjustTint=NumericActions.supports(tint,'adjust');
    const temperature=(canAdjustTint||tint?.getable)?source(tint):undefined;
    const color=huePlug?undefined:room?device.id+'|lamp_color':(hue?.getable||adjustableHue)?(integrated?device.id+'|lamp_color'+suffix:identity):undefined;
    // Long display labels can be edited in the device list. IDs survive renames.
    result.push({id:identity,name:power.zone&&power.title?power.title:device.name,status:identity,
     ...(lampsOnly&&(power.scenes||device.scenes)?.length?{scenes:power.scenes||device.scenes}:{}),
     ...(level?{level}:{}),...(level&&!canDim?{readOnlyLevel:true}:{}),
     ...(adjustableHue?{hue:adjustableHue}:{}),...(adjustableSaturation?{saturation:adjustableSaturation}:{}),...(color?{color}:{}),
     ...(temperature?{temperature}:{}),...(temperature&&!canAdjustTint?{readOnlyTemperature:true}:{}),
     actions:[toggle,canDim?'adjust|'+level+'|-5':null,canDim?'adjust|'+level+'|5':null]});
   }
  }
  return result;
 }
 function lampDevices(template, devices=template.devices||[]){
  return devices.map(device=>{
   // Old templates held the original toggle. Placed pages held the five configured actions.
   const legacy=template.devices?.find(item=>item.id===device.id);
   const power=device.power??(device.actions.length===3?device.actions[0]:legacy?.actions[0])??null;
   const bound={...device,power};
   return {...bound,actions:template.controls.map(control=>lampCommand(bound,control))};
  });
 }
 const enabled=panel=>panel.pages.filter(page=>page.enabled);
 const resolve=(state,id)=>state.pageTemplates?.find(template=>template.id===id);
 const templateNameMax=80;
 const templateNameConflictMessage='Er bestaat al een paginasjabloon met deze naam.';
 const templateNameKey=name=>name.normalize('NFC').replace(/\s+/gu,' ').trim().toLowerCase().normalize('NFC');
 function templateNameConflict(templates,name,excludedId){
  const key=templateNameKey(name);
  return templates.some(template=>template.id!==excludedId&&templateNameKey(template.name)===key);
 }
 function assertUniqueTemplateNames(state){
  const names=new Set();
  for(const template of state.pageTemplates||[]){
   const key=templateNameKey(template.name);
   if(names.has(key))throw new Error(templateNameConflictMessage);
   names.add(key);
  }
 }
 function uniqueTemplateName(name,used){
  if(!used.has(templateNameKey(name)))return name;
  for(let number=2;;number++){
   const suffix=' ('+number+')';
   const base=name.slice(0,templateNameMax-suffix.length).replace(/[\uD800-\uDBFF]$/u,'').trimEnd();
   const candidate=base+suffix;
   if(!used.has(templateNameKey(candidate)))return candidate;
  }
 }
 // Reserve existing names first, including deliberate names with numeric suffixes.
 // Only the display names change. Both pages and list/detail links retain their IDs.
 function normalizeTemplateNames(state,{preferredIds=[],existing=[]}={}){
  const templates=state.pageTemplates||[];
  const linked=new Set((state.panels||[]).flatMap(panel=>[...templateIdsForPanel(state,panel.id)]));
  const preferred=new Set(preferredIds);
  const rank=template=>preferred.has(template.id)?0:linked.has(template.id)?1:2;
  const taken=new Set(existing.map(template=>templateNameKey(template.name)));
  const reserved=new Set([...taken,...templates.map(template=>templateNameKey(template.name))]);
  let changed=false;
  for(const template of [...templates].sort((a,b)=>rank(a)-rank(b))){
   const key=templateNameKey(template.name);
   if(!taken.has(key)){taken.add(key);continue;}
   template.name=uniqueTemplateName(template.name,reserved);
   const name=templateNameKey(template.name);
   reserved.add(name);
   taken.add(name);
   changed=true;
  }
  return changed;
 }
 function templateIdsForPanel(state,id){
  const panel=state?.panels?.find(entry=>entry.id===id);
  const ids=new Set((panel?.pages||[]).map(page=>page.templateId).filter(Boolean));
  for(const page of panel?.pages||[])for(const link of Object.values(page.navigation||{}))
   if(link?.pin?.templateId)ids.add(link.pin.templateId);
  for(const template of state?.pageTemplates||[])
   if(ids.has(template.id)&&template.kind==='list'&&template.detail)ids.add(template.detail);
  return ids;
 }
 function references(state,id,placements=[]){
  const placed=new Map(placements.filter(panel=>panel.appliedTemplateIds?.includes(id)).map(panel=>[panel.id,panel]));
  for(const panel of state.panels)
   if(templateIdsForPanel(state,panel.id).has(id))placed.set(panel.id,panel);
  return {
   panels:[...placed.values()],
   templates:(state.pageTemplates||[]).filter(template=>template.kind==='list'&&template.detail===id),
  };
 }
 // A placed fixed page keeps its local bar while a copied navigation face is attached.
 function placedModules(panel,page,template){
  const modules=template.modules.slice(0,panel.count);
  if(template.kind!=='fixed'||!page.navigation)return modules;
  const keys=navigationKeys(panel);
  for(let slot=0;slot<panel.count;slot++){
   if(!page.modules?.[slot])continue;
   if(page.navigation[keys[slot*2+2]]?.localButton||page.navigation[keys[slot*2+3]]?.localButton)
    modules[slot]=page.modules[slot];
  }
  return modules;
 }
 function templateDesignIds(state,panel){
  const screens=new Set(),modules=new Set();
  for(const page of enabled(panel)){
   const template=resolve(state,page.templateId);
   if(!designTemplate(template?.kind))continue;
   const layout={screen:template.screen,modules:placedModules(panel,page,template)};
   for(const id of layout.modules)if(id)modules.add(id);
   for(const id of buttonFaces().pageScreenIds(state,layout))if(id)screens.add(id);
  }
  return {screens,modules};
 }
 function templateAppearanceSignature(state,panel){
  const templates=new Set(enabled(panel).flatMap(page=>[page.templateId,
   ...Object.values(page.navigation||{}).map(link=>link?.pin?.templateId)]).filter(Boolean));
  const generated=(state.pageTemplates||[]).filter(template=>templates.has(template.id)&&!designTemplate(template.kind));
  const ids=templateDesignIds(state,panel);
  const screens=state.screens.filter(screen=>ids.screens.has(screen.id));
  const modules=state.modules.filter(module=>ids.modules.has(module.id));
  const colors=[...palette.designFields({screens,modules})].map(([object,key])=>palette.fieldColor(state,object,key));
  for(const module of modules)for(const side of [0,1]){
   const {on,off,pulseColor}=palette.button(module,side);
   colors.push(...[on,off,pulseColor].map(id=>palette.resolve(state,id)));
   colors.push(...[false,true].map(active=>buttonFaces().layoutFace(state,module,side,active).color));
  }
  return JSON.stringify([generated.map(template=>templateStyle(template,state)),colors]);
 }
 function checkTemplateRemoval(previous,state,placedIds){
  const retained=new Set((state.pageTemplates||[]).map(template=>template.id));
  if((previous?.pageTemplates||[]).some(template=>placedIds.has(template.id)&&!retained.has(template.id)))
   throw new Error('Dit paginasjabloon staat nog op een paneel. Plaats eerst een ontwerp zonder dit sjabloon.');
 }

 const string=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
 const source=value=>string(value,30000)&&value.includes('|');
 const usableId=id=>string(id,99);
 const validDevice=(device,actionCount=3)=>device&&string(device.id,250)&&string(device.name,80)&&source(device.status)&&
  (device.level===undefined||source(device.level))&&(device.power==null||source(device.power))&&Array.isArray(device.actions)&&device.actions.length===actionCount&&
  device.actions.every(action=>action===null||source(action));
 const validLampDevices=(devices,actions,required=true)=>Array.isArray(devices)&&
  (!required||devices.length>0)&&
  devices.every(device=>validDevice(device,actions)&&
   ['hue','temperature','color','saturation'].every(key=>device[key]===undefined||source(device[key]))&&
   ['readOnlyLevel','readOnlyTemperature'].every(key=>device[key]===undefined||typeof device[key]==='boolean'))&&
  new Set(devices.map(device=>device.id)).size===devices.length;
 const validCoverDevice=device=>validDevice(device,4)&&Object.hasOwn(coverIcons,device.coverType)&&
  ['tilt','closed'].every(key=>device[key]===undefined||heatSource(device[key]))&&
  (device.coverClosedAtZero===undefined||typeof device.coverClosedAtZero==='boolean')&&
  typeof device.adjustPosition==='boolean'&&(!device.adjustPosition||!!device.level)&&
  typeof device.adjustTilt==='boolean'&&typeof device.tiltSet==='boolean'&&(!device.tiltSet||!!device.tilt)&&
  Array.isArray(device.tiltDirections)&&device.tiltDirections.length===2&&device.tiltDirections.every(action=>action===null||source(action))&&
  device.adjustTilt===(device.tiltSet||device.tiltDirections.some(Boolean));
 const validHeatMode=mode=>mode&&source(mode.source)&&string(mode.value,100)&&string(mode.label,80)&&
  (mode.power===undefined||mode.power===true&&mode.value==='off');
 const heatSource=value=>source(value)&&/^[^|]+\|[^|]+$/.test(value);
 const validHeatDevice=device=>device&&device.id===device.target&&string(device.id,350)&&string(device.name,80)&&heatSource(device.measured)&&
  heatSource(device.target)&&/^target_temperature(?:\.|$)/.test(device.target.split('|')[1])&&['°C','°F','K'].includes(device.unit)&&Number.isFinite(device.step)&&device.step>0&&device.step<=10&&
  ['min','max'].every(key=>device[key]===undefined||Number.isFinite(device[key]))&&
  (device.min===undefined||device.max===undefined||device.min<=device.max)&&
  Array.isArray(device.modes)&&device.modes.length<=24&&device.modes.every(mode=>validHeatMode(mode)&&heatSource(mode.source)&&mode.source.split('|')[0]===device.target.split('|')[0])&&
  (device.controls===undefined||Array.isArray(device.controls)&&device.controls.length<=5&&device.controls.every(mode=>
   validHeatMode(mode)&&device.modes.some(choice=>choice.source===mode.source&&choice.value===mode.value&&choice.power===mode.power)));
 const designTemplate=kind=>kind==='fixed'||kind==='switch';
 const pageKind=(state,page)=>resolve(state,page?.templateId)?.kind||'fixed';
 const isSwitch=(state,page)=>pageKind(state,page)==='switch';
 /** A sheet stores only its bars. The parent stays first regardless of the panel page order. */
 function buttonSheets(panel,page){
  const root=page.buttonSheetOf?panel.pages.find(item=>item.id===page.buttonSheetOf):page;
  if(!root?.id)return [page];
  return [root,...(panel.pages||[]).filter(item=>item.buttonSheetOf===root.id)];
 }
 const navigable=(state,panel)=>enabled(panel).filter(page=>!page.buttonSheetOf&&!isSwitch(state,page));
 const switchFits=(template,panel)=>template.modules.length===panel.count;
 const switchError=template=>template.screen||template.modules.some(Boolean)?'':SWITCH_REQUIRED;
 const switchFirmwareError='Voor Onderdelen wisselen is paneelfirmware 0.3.212 of nieuwer nodig.';
 function switchConnection(state,from,to){
  return isSwitch(state,to)&&['fixed','switch'].includes(pageKind(state,from))||
   isSwitch(state,from)&&pageKind(state,to)==='fixed';
 }
 function canConnect(state,from,to){
  return !!(from&&to?.enabled&&!to.buttonSheetOf&&from!==to&&
   (!isSwitch(state,from)&&!isSwitch(state,to)||switchConnection(state,from,to)));
 }
 function switchTarget(state,panel,from,button,gesture,action){
  const link=activeNavigationEntry(state,panel,from,button);
  if(link?.gesture===gesture){
   const target=panel.pages.find(page=>page.id===link.page);
   return canConnect(state,from,target)&&switchConnection(state,from,target)?target:undefined;
  }
  if(!action?.startsWith('switch|'))return;
  const target=panel.pages.find(page=>page.id===action.slice(7));
  return canConnect(state,from,target)&&isSwitch(state,target)?target:undefined;
 }
 const listFor=(state,page)=>{
  const template=resolve(state,page.templateId);
  return template&&!['car','fixed','switch','weather','energy','charger','waste','incidents','pin'].includes(template.kind)?template:null;
 };
 const defaultMainPageAction=(page,side)=>page?.templateId?'none':side?'next':'previous';
 const navigationKeys=panel=>[1,2,...(panel.barSlots?.length===panel.count?panel.barSlots:
  Array.from({length:panel.count},(_,index)=>index+1)).flatMap(slot=>[slot*2+1,slot*2+2])];
 const navigationGestures=['click','double','triple','longpress'];
 /** Validate sparse physical button assignments, including currently disconnected bars. */
 function validWeatherActions(actions){
  return actions&&typeof actions==='object'&&!Array.isArray(actions)&&Object.entries(actions).every(([slot,id])=>{
   const [number,gesture,...extra]=slot.split('-');
   return !extra.length&&String(Number(number))===number&&Number.isInteger(Number(number))&&Number(number)>0&&
    Number(number)<=MAX_BUTTONS&&navigationGestures.includes(gesture)&&(id==='none'||weather().pageControls.some(tab=>tab.id===id));
  });
 }
 function navigationEntry(page,button){
  const link=page?.navigation?.[button];
  return typeof link==='string'?{page:link,gesture:'click'}:link;
 }
 const shortcutIcons={fixed:'next',switch:'next',detail:'power',list:'power',lamp:'bulb',
  cover:'curtains-open',media:'speaker',heat:'temperature',weather:'sun',energy:'bolt',car:'car-color',charger:'charging',waste:waste.icon,incidents:'warning',pin:'lock'};
 const shortcutTextLimit=24;
 const shortcutLabel=value=>{
  const normalized=value.normalize('NFC').replace(/[\u0000-\u001f\u007f\uD800-\uDFFF]/gu,'').trim();
  const encoder=new TextEncoder();
  let label='';
  for(const char of normalized){
   if(encoder.encode(label+char).length>shortcutTextLimit)break;
   label+=char;
  }
  return label.trimEnd();
 };
 /** Find ordinary editable captions, leaving graphics and live measurements alone. */
 function carButtonTitle(item,side=0){
  if(!item||item.measurements?.[side]||item.nativeViews?.[side])return '';
  const type=item.buttonLayouts?.[side]?.type;
  if(type===1)return (side?item.right:item.left)?.trim()||'';
  if(type===3||type===4||!type)return item.topLabels?.[side]?.trim()||'';
  return '';
 }
 /** Update only a car shortcut's caption, preserving its appearance and opposite side. */
 function setCarButtonTitle(item,side,name){
  if(!carButtonTitle(item,side))return;
  if(item.buttonLayouts?.[side]?.type===1)item[side?'right':'left']=shortcutLabel(name);
  else item.topLabels[side]=shortcutLabel(name);
 }
 /** A placed car owns its name. Reconcile old copies or apply an explicit rename on this panel. */
 function syncCarNames(state,panel,change={}){
  const cars=panel.pages.filter(pg=>resolve(state,pg.templateId)?.kind==='car');
  if(!cars.length)return false;
  let changed=false;
  const keys=navigationKeys(panel),links=new Map();
  for(const from of panel.pages)for(const [button,link] of Object.entries(from.navigation||{})){
   if(!link.localButton||link.gesture!=='click')continue;
   const index=keys.indexOf(Number(button))-2;
   if(index<0)continue;
   const item=state.modules.find(m=>m.id===from.modules?.[index>>1]);
   if(!item)continue;
   if(!links.has(link.page))links.set(link.page,[]);
   links.get(link.page).push({item,side:index%2});
  }
  for(const pg of cars){
   if(change.page&&change.page!==pg)continue;
   const t=resolve(state,pg.templateId),buttons=links.get(pg.id)||[];
   const edited=buttons.find(b=>b.item===change.module&&b.side===change.side);
   if(change.module&&!edited)continue;
   const custom=buttons.map(b=>carButtonTitle(b.item,b.side)).find(s=>s&&!/^Auto(?: \(\d+\))?$/i.test(s));
   const legacy=/^Auto(?: \(\d+\))?$/i.test(pg.name);
   if(!change.page&&!change.module&&!legacy)continue;
   const name=change.name||(edited?carButtonTitle(edited.item,edited.side):'')||
    (legacy&&(custom||carButtonTitle(t.defaultButton)||t.buttonName))||pg.name;
   if(!name||name.length>templateNameMax||(!change.page&&!edited&&name===pg.name))continue;
   changed=true;
   pg.name=name;
   const shared=state.panels.some(p=>p.pages.some(q=>q!==pg&&q.templateId===t.id));
   if(!shared){
    if(!templateNameConflict(state.pageTemplates,name,t.id))t.name=name;
    if(t.buttonName)t.buttonName=shortcutLabel(name);
    setCarButtonTitle(t.defaultButton,0,name);
   }
   for(const {item,side} of buttons){
    // A reused physical bar must never rename an unrelated page or panel.
    if(state.pageTemplates.some(other=>other.modules?.includes(item.id))||
       state.panels.reduce((n,p)=>n+p.pages.filter(q=>q.modules?.includes(item.id)).length,0)>1)continue;
    setCarButtonTitle(item,side,name);
   }
  }
  return changed;
 }
 function shortcutSlot(state,panel,page,button){
  const index=navigationKeys(panel).indexOf(Number(button));
  if(index<2||!page||page.deviceLinks?.[button-1])return false;
  const template=resolve(state,page.templateId);
  if(listFor(state,page)){
   const keys=layout(panel);
   return template.kind!=='detail'&&Number(button)===keys.next&&
    page.devices?.length>0&&page.devices.length<=keys.select.length;
  }
  if(template?.kind==='weather')return !weather().pageKeys(panel,template).some(key=>key.button===Number(button));
  if(template?.kind==='car')return !car.keys(panel,template).some(key=>key.button===Number(button));
  if(template?.kind==='charger')return !chargerKeys(panel,template).some(key=>key.button===Number(button));
  if(template?.kind==='waste'){
   const back=layout(panel).back||2;
   return ![back,back-1].includes(Number(button));
  }
  if(template?.kind==='energy'){
   const base={...page,navigation:Object.fromEntries(Object.entries(page.navigation||{}).filter(([,link])=>!link.templateButton))};
   const charger=energyChargerLink(state,panel,base);
   return charger?.button!==Number(button)&&
    !energyKeys(panel,base,templateStyle(template,state),energyDetailViews(template,Infinity),true,true,charger)
     .some(key=>key.button===Number(button));
  }
  const modules=designTemplate(template?.kind)?placedModules(panel,page,template):page.modules;
  const id=modules?.[(index-2)>>1];
  if(template?.kind==='switch'&&!id)return false;
  const module=state.modules?.find(module=>module.id===id);
  if(!module)return true;
  const faces=buttonFaces(),side=(index-2)%2,face=faces.layoutFace(state,module,side,false);
  const native=module.nativeViews?.[side];
  return !face.icon&&!face.text.trim()&&!faces.topLabel(module,side)&&!faces.measurement(module,side)&&
   !module.buttonLayouts?.[side]?.objects?.length&&(!native||native.type===1&&!native.text?.trim())&&
   navigationGestures.every(gesture=>faces.action(module,side,gesture)==='none');
 }
 /** The lower left key is generated, never stored as an editable action. */
 function shortcutFace(state,panel,page,button){
  if(panel.count&&pageKind(state,page)==='fixed'&&Number(button)===navigationKeys(panel).at(-2)){
   const sheets=buttonSheets(panel,page);
   if(sheets.length>1){
    const index=sheets.findIndex(item=>item.id===page.id);
    // Resolve the shared appearance once per face for both Studio and the native compiler.
    const style=sheets[0].buttonSheetAppearance;
    const lighting=style&&(style.status||style.offColorId||style.pulse)?{
     ...(style.status?{status:style.status}:{}),off:style.offColorId,pulse:style.pulse,pulseColor:style.pulseColorId,pulseScreen:style.pulseScreen
    }:undefined;
    return {...(lighting?{lighting}:{}),page:sheets[(index+1)%sheets.length].id,label:style?.label||((index+1)+' / '+sheets.length),icon:style?.icon||'next',
     color:palette.fieldColor(state,style,'color','#91BAFF'),
     labelColor:palette.fieldColor(state,style,'labelColor',palette.fieldColor(state,panel,'mainColor','#FFD35F'))};
   }
  }
  const link=navigationEntry(page,button);
  if(link?.gesture!=='click'||link.localButton)return;
  const target=panel.pages?.find(candidate=>candidate.id===link.page&&candidate.enabled);
  const template=resolve(state,target?.templateId);
  if(!template)return;
  const wasteFace=template.kind==='waste'?{label:waste.panelTitle(),icon:waste.icon}:null;
  if(link.templateButton){
   if(!shortcutSlot(state,panel,page,button))return;
   // Generated shortcuts have no local bar and follow the destination template.
   const buttonDesign=template.defaultButton||target.defaultButton;
   const face={page:target.id};
   if(buttonDesign?.ledColors?.[0])face.lighting=palette.button(buttonDesign,0);
   if(wasteFace)return {...face,...wasteFace};
   return {...face,label:template.kind==='car'?shortcutLabel(target.name):template.buttonName||shortcutLabel(template.name)||shortcutLabel(target.name)||'→',
    icon:template.buttonIcon||shortcutIcons[template.kind]||'next'};
  }
  // Existing static navigation buttons keep their layout and inherit only explicitly set defaults.
  if((!wasteFace&&!template.buttonName&&!template.buttonIcon)||!designTemplate(pageKind(state,page)))return;
  const index=navigationKeys(panel).indexOf(Number(button));
  if(index<2)return;
  const source=resolve(state,page.templateId);
  const moduleId=(designTemplate(source?.kind)?placedModules(panel,page,source):page.modules)?.[(index-2)>>1];
  const module=state.modules?.find(item=>item.id===moduleId),side=(index-2)%2,faces=buttonFaces();
  if(!module||faces.measurement(module,side)||module.nativeViews?.[side]||module.buttonLayouts?.[side]?.type===5)return;
  const action=faces.action(module,side);
  if(action!=='none'&&faces.pageTarget(action)!==target.id&&action!=='switch|'+target.id)return;
  const face=faces.layoutFace(state,module,side,false);
  if(!face.icon)return;
  if(wasteFace)return {page:target.id,...wasteFace,keepLayout:true};
  return {page:target.id,icon:template.buttonIcon||face.icon,label:template.buttonName||faces.topLabel(module,side),keepLayout:true};
 }
 /** Prepare only automatically generated navigation captions. User-designed keys keep their own type sizes. */
 function shortcutFaces(state,panel,page){
  const faces={},captions=[];
  for(const key of navigationKeys(panel).slice(2)){
   const face=shortcutFace(state,panel,page,key);
   if(!face)continue;
   if(!face.keepLayout&&face.label){
    face.caption=templateButtonLayout(face.label);
    captions.push(face.caption.label);
   }
   faces[key]=face;
  }
  matchButtonLabels(captions);
  return faces;
 }
 function shortcutOptions(state,panel,page,button){
  const shortcut=shortcutFace(state,panel,page,button);
  if(!shortcut)return;
  const kind=pageKind(state,page);
  if(designTemplate(kind))return shortcut;
  const style=templateStyle(resolve(state,page.templateId),state);
  const color=style.buttonIcon||style.accent||style.text||'#FFFFFF';
  return {...shortcut,color,labelColor:style.buttonText||style.text||'#FFFFFF'};
 }

 function activeNavigationEntry(state,panel,page,button){
  const link=navigationEntry(page,button);
  if(button<=2&&link?.gesture==='click'&&page.mainSheets?.length&&!page.mainSheetsPaused)return;
  return link?.templateButton&&!shortcutSlot(state,panel,page,button)?undefined:link;
 }
 function navigationTarget(page,button,gesture='click'){
  const link=navigationEntry(page,button);
  return link?.gesture===gesture?link.page:undefined;
 }

 function startPage(panel,state){
  const pages=state?navigable(state,panel):enabled(panel);
  return pages.find(page=>page.id===panel.startPageId)||pages[0];
 }

 function removePage(panel,id,state){
  const remaining=panel.pages.filter(page=>page.id!==id&&page.buttonSheetOf!==id);
  const active=remaining.filter(page=>page.enabled&&!page.buttonSheetOf&&(!state||!isSwitch(state,page)));
  if(remaining.length===panel.pages.length||!active.length)return null;
  const pages=remaining.map(page=>{
   const next={...page};
   if(page.returnPage===id){
    const fallback=active.find(target=>target.id!==page.id&&!target.devices?.length)||
     active.find(target=>target.id!==page.id);
    if(!fallback)return null;
    next.returnPage=fallback.id;
   }
   if(page.navigation){
    const links=Object.entries(page.navigation).filter(([key])=>navigationEntry(page,key)?.page!==id);
    if(links.length)next.navigation=Object.fromEntries(links);
    else delete next.navigation;
   }
   if(page.deviceLinks?.some(link=>link?.page===id)){
    next.deviceLinks=page.deviceLinks.map(link=>link?.page===id?null:link);
    if(!next.deviceLinks.some(Boolean))delete next.deviceLinks;
   }
   return next;
  });
  return pages.includes(null)?null:pages;
 }

 const groupKinds=['lamp','media','cover','heat'];
 const maxDeviceGroupMembers=30;

 /** Validates page-local membership before saving, importing or compiling. */
 function validDeviceGroups(page,kind){
  const groups=page.deviceGroups;
  if(groups===undefined)return true;
  if(!groupKinds.includes(kind)||!Array.isArray(groups)||!groups.length||!Array.isArray(page.devices)||
     groups.length>Math.floor(page.devices.length/2))return false;
  const devices=new Set(page.devices.map(device=>device?.id)),ids=new Set(devices),members=new Set();
  for(const group of groups){
   if(!group||!usableId(group.id)||ids.has(group.id)||!string(group.name,80)||!group.name.trim()||
      !Array.isArray(group.members)||group.members.length<2||group.members.length>maxDeviceGroupMembers)return false;
   ids.add(group.id);
   for(const id of group.members){
    if(!devices.has(id)||members.has(id))return false;
    members.add(id);
   }
  }
  return true;
 }

 /** Projects each group as one tile at its earliest member's position. */
 function overviewDevices(page){
  const devices=page.devices||[];
  if(!page.deviceGroups?.length)return devices;
  const byId=new Map(devices.map(device=>[device.id,device]));
  const byMember=new Map();
  for(const group of page.deviceGroups){
   const members=group.members.map(id=>byId.get(id));
   const device=members[0];
   const entry={...device,id:group.id,name:group.name,groupMembers:members};
   if(device.coverType){
    delete entry.coverPress;
    if(group.coverPress!==undefined)entry.coverPress=group.coverPress;
   }
   if(device.actions?.length===7){
    delete entry.groups;
    delete entry.favorites;
    delete entry.favoriteCategories;
   }
   for(const member of members)byMember.set(member.id,entry);
  }
  const seen=new Set();
  return devices.flatMap(device=>{
   const entry=byMember.get(device.id);
   if(!entry)return [device];
   if(seen.has(entry))return [];
   seen.add(entry);
   return [entry];
  });
 }

 /** Returns a page projection for rendering without altering saved device references. */
 function overviewPage(page){
  return page?.deviceGroups?.length?{...page,devices:overviewDevices(page),deviceGroups:undefined}:page;
 }

 /** Locates an existing shortcut's device, including a member of an overview group. */
 function overviewDeviceIndex(page,id){
  return overviewDevices(page).findIndex(device=>device.id===id||device.groupMembers?.some(member=>member.id===id));
 }

 const entries=panel=>enabled(panel).flatMap(overviewDevices);

 /** Resolves the wire index against the same ordered tiles as the compiler. */
 function deviceEntry(panel,eventPage,pageNumber){
  if(!Number.isInteger(eventPage))return null;
  const pages=enabled(panel);
  if(eventPage>=WIDE_DEVICE_CONTEXT)
   return pages[pageNumber-1]?overviewDevices(pages[pageNumber-1])[eventPage-WIDE_DEVICE_CONTEXT]??null:null;
  let offset=eventPage>=EVENT_BASE?eventPage-EVENT_BASE:27+eventPage-CONTEXT_MIN;
  if(offset<0||offset>=LEGACY_DEVICE_LIMIT)return null;
  for(const [index,page] of pages.entries()){
   const devices=overviewDevices(page);
   if(offset<devices.length)return index+1===pageNumber?devices[offset]:null;
   offset-=devices.length;
  }
  return null;
 }
 /** Resolve legacy overview inputs only. */
 function overviewShortcutAction(device,code){
  if(mediaEvent(code))return mediaCommand(device,code);
  if(lampPressEvent(code))return null;
  if(code===COVER_STOP)return device.coverType&&['move','open','close'].includes(device.coverPress?.[3])&&
   coverCanStop(device)?device.actions[3]:null;
  if(device.coverType)return code===overviewShortcuts.primary?device.actions[0]:
   code===overviewShortcuts.close?device.actions[1]:null;
  if(device.actions?.length===7)return code===overviewShortcuts.primary?(device.playback?device.actions[0]:null):
   overviewAdjustment(code)?device.actions[code===overviewShortcuts.lower?5:6]:null;
  if(device.actions?.length!==5)return null;
  if(code===overviewShortcuts.primary)return lampModeAction(device,'on',0);
  return overviewAdjustment(code)?lampModeAction(device,'dim',code===overviewShortcuts.lower?-1:1):null;
 }
 /** Resolves the existing input semantics for one device. */
 function deviceAction(device,panel,button,code,detailLayout){
  if(overviewShortcutCode(code)){
   // The overview only emits shortcuts from device selectors, including keys on wide panels.
   return layout(panel).select.includes(button)?overviewShortcutAction(device,code):null;
  }
  if(device.coverType) return coverAction(device,panel,button,code,undefined,detailLayout);
  if(device.target&&device.measured){
   const actions=heatActions(device,panel);
   if(code===28)return actions[button+4]||null;
   return code===2?actions[heatKeys(panel).indexOf(button)]||null:null;
  }
  if(device.actions.length===7){
   if(code===28||code===MEDIA_VOLUME_REPEAT)return device.actions[button+4]||null;
   return code===2?device.actions[mediaKeys(panel).indexOf(button)]||null:mediaFavoriteAction(panel,device,button,code);
  }
  if(code!==2){
   if(device.actions.length!==5)return null;
   const keys=lampModeKeys(panel,detailLayout);
   const modes=lampSupportedModes(device,panel,detailLayout,keys);
   if(mediaFavoriteCode(code)){
    if(detailLayout&&!lampSceneKey(panel,detailLayout))return null;
    const scene=lampScenes(device)[code-MEDIA_FAVORITE_EVENT];
    return scene&&button===lampKeys(panel)[0]?'scene|'+device.status+'|'+scene.id:null;
   }
   if(code===19)return modes[0]==='on'&&button===keys[0]?lampModeAction(device,'on',0):null;
   const fine=lampRepeat(code);
   const mode=modes[fine?1+Math.floor((code-20)/2):Math.floor((code-9)/2)];
   return mode?lampModeAction(device,mode,button===2?1:-1,fine):null;
  }
  if(detailLayout)return null;
  const keys=device.actions.length===5?lampKeys(panel):layout(panel).actions;
  return device.actions[keys.indexOf(button)]||null;
 }
 /** Resolves authenticated group input from the same placed device layout. */
 function mediaGroupDeviceAction(device,panel,button,code){
  if(device.actions?.length!==7||!device.groups?.length)return null;
  const action=deviceAction(device,panel,button,code);
  if(!action)return null;
  if(mediaFavoriteCode(code))return mediaGroupControl(device.status,'favorite',decodeURIComponent(action.split('|').at(-1)));
  const slot=device.actions.indexOf(action);
  if(slot===5||slot===6){
   const operation=code===MEDIA_VOLUME_REPEAT||overviewAdjustment(code)?'volume-repeat':'volume';
   return mediaGroupControl(device.status,operation,Number(action.split('|').at(-1)));
  }
  const operation=code===242?'play':code===243?'pause':({0:'playback',2:'previous',3:'next'})[slot];
  return operation?mediaGroupControl(device.status,operation):null;
 }
 /** Resolves an ordinary single-device action. Groups use deviceCommands instead. */
 function action(panel,eventPage,button,pageNumber,code=2,lampLayout){
  if(!isDeviceInput(eventPage,button,code))return null;
  const device=deviceEntry(panel,eventPage,pageNumber);
  if(!device||device.groupMembers)return null;
  const detailLayout=device.coverType?enabled(panel)[pageNumber-1]?.coverLayout:lampLayout;
  return deviceAction(device,panel,button,code,detailLayout);
 }

 /** Recognizes a lamp toggle for which the group needs one shared direction. */
 function groupLampToggle(device,command){
  return Boolean(device.groupMembers&&device.actions?.length===5&&command&&command===lampModeAction(device,'on',0));
 }

 const groupLampModes=lampModeIds.flatMap(mode=>[-1,0,1].flatMap(direction=>[false,true].map(fine=>[mode,direction,fine])));

 /** Maps a visible group control onto compatible actions for its individual members. */
 function groupCommands(device,command,readLampPower){
  if(!command)return [];
  if(!device.groupMembers)return [{device,action:command}];
  const leader=device.groupMembers[0];
  const heat=leader.target&&leader.measured;
  const cover=Boolean(leader.coverType);
  const media=leader.actions?.length===7;
  const slot=leader.actions?.indexOf(command);
  const heatControl=(leader.controls||leader.modes||[]).find(mode=>(mode.power?'off|'+mode.source:heatModeAction(mode.source,mode.value))===command);
  const lampControl=!cover&&!media&&!heat&&groupLampModes.find(args=>lampModeAction(leader,...args)===command);
  const toggle=groupLampToggle(device,command);
  if(toggle&&typeof readLampPower!=='boolean')throw Error('De actuele schakelstand van de groep is niet beschikbaar.');
  return device.groupMembers.flatMap(member=>{
   let action;
   if(cover||media){
    if(slot>=0)action=member.actions[slot];
    else if(media&&command===mediaCommand(leader,242))action=mediaCommand(member,242);
    else if(media&&command===mediaCommand(leader,243))action=mediaCommand(member,243);
    else if(cover)action=coverGroupAdjustment(leader,member,command);
   }else if(heat){
    if(heatControl){
     const mode=member.modes.find(mode=>mode.value===heatControl.value&&Boolean(mode.power)===Boolean(heatControl.power));
     if(mode)action=mode.power?'off|'+mode.source:heatModeAction(mode.source,mode.value);
    }else if(command.startsWith('adjust|'+leader.target+'|')){
     const signedStep=Number(command.split('|').at(-1));
     if(signedStep)action='adjust|'+member.target+'|'+Math.sign(signedStep)*member.step;
    }
   }else if(lampControl){
    const [mode,direction,fine]=lampControl;
    action=lampModeAction(member,mode,toggle?(readLampPower?-1:1):direction,fine);
   }
   return action?[{device:member,action}]:[];
  });
 }

 /** Uses the leader's displayed control and the members' own device actions. */
 function deviceCommands(device,panel,button,code,readLampPower,lampLayout){
  return groupCommands(device,deviceAction(device,panel,button,code,lampLayout),readLampPower);
 }

 /** Maps a covering position or tilt adjustment onto a compatible member. */
 function coverGroupAdjustment(leader,member,command){
  for(const amount of [25,75])if(command===coverPreset(leader,amount))return coverPreset(member,amount);
  for(const [field,allowed] of [['level','adjustPosition'],['tilt','adjustTilt']]){
   const source=leader[field];
   if(!source||!member[field]||!(member[allowed]||field==='level'&&member.actions[2]))continue;
   const prefix='adjust|'+source+'|';
   if(!command.startsWith(prefix))continue;
   let amount=Number(command.slice(prefix.length));
   if(!Number.isFinite(amount))return null;
   if(field==='level'&&leader.actions[2]&&member.actions[2]){
    if(coverIncreasesToOpen(leader)!==coverIncreasesToOpen(member))amount=-amount;
   }else if(field==='level'&&(leader.coverClosedAtZero!==false)!==(member.coverClosedAtZero!==false))amount=-amount;
   if(field==='tilt'&&!member.tiltSet)return member.tiltDirections[amount<0?0:1];
   return 'adjust|'+member[field]+'|'+amount;
  }
  const tilt=leader.tiltDirections?.indexOf(command);
  if(tilt>=0&&member.adjustTilt)return member.tiltSet?
   'adjust|'+member.tilt+'|'+(tilt?5:-5):member.tiltDirections[tilt];
  return null;
 }
 const INCIDENT_BANNER_BUILD=294;
 const incidentBannerFirmwareError='Voor alle actieve meldingen in de rode balk is paneelfirmware 0.3.294 of nieuwer nodig.';

 /** Validates a design. A shared editor may accept existing owner-managed incident references. */
 function check(state,{sharedIncidentCategories=new Map()}={}){
  const templates=state.pageTemplates??[];
  const incidentSources=state.incidentSources??[];
  if(!Array.isArray(incidentSources)||incidentSources.length>32||!incidentSources.every(incidentSourceValid)||
    incidentSources.reduce((count,entry)=>count+(entry.topics?.length??1),0)>32||
    new Set(incidentSources.map(entry=>entry.id)).size!==incidentSources.length)
   return 'Controleer de geregistreerde MQTT-meldingsbronnen.';
  if(!Array.isArray(templates)||templates.length>100)return 'Ongeldige paginasjablonen.';
  const ids=new Set();
  for(const template of templates){
   if(!template||!usableId(template.id)||ids.has(template.id)||!string(template.name,templateNameMax)||!kinds.includes(template.kind))
    return 'Ongeldig of dubbel paginasjabloon.';
   ids.add(template.id);
   if(template.buttonName!==undefined&&(!string(template.buttonName,shortcutTextLimit)||
     shortcutLabel(template.buttonName)!==template.buttonName)||
    template.buttonIcon!==undefined&&(typeof template.buttonIcon!=='string'||!icons.get(template.buttonIcon)))
    return 'Controleer de knopnaam en het knopicoon van het paginasjabloon.';
   if(template.appearance!==undefined&&(!templateAppearance(template.kind)||!template.appearance||
    typeof template.appearance!=='object'||Array.isArray(template.appearance)||
    Object.entries(template.appearance).some(([key,value])=>
     template.kind==='energy'&&batteryLevelStops.some(([name])=>key===name+'At')?
      !Number.isInteger(value):appearanceColors[template.kind].includes(key)?!appearanceHex(value):
      key.endsWith('Id')&&appearanceColors[template.kind].includes(key.slice(0,-2))?!palette.resolve(state,value)||typeof value!=='string':
      !appearanceIconFields(template.kind).includes(key)||typeof value!=='string'||!icons.get(value))))
    return 'Controleer de kleuren en iconen van het paginasjabloon.';
   if(template.kind==='incidents'&&!incidentDays(template.autoDismissDays))
    return 'Kies een afmeldtermijn tussen 1 en 3650 dagen, of schakel automatisch afmelden uit.';
   if(template.kind==='media'&&template.volumeStep!==undefined&&!validMediaVolumeStep(template.volumeStep))
    return mediaVolumeStepError;
   if(template.kind==='waste'){
    if(!waste.validId(template.device))return 'Kies een beschikbare afvalapp.';
    if(template.largeText!==undefined&&typeof template.largeText!=='boolean')return 'Ongeldige tekstgrootte.';
    const colors=template.notificationColors;
    if(colors!==undefined&&(!colors||typeof colors!=='object'||Array.isArray(colors)||
     Object.entries(colors).some(([type,id])=>!Object.hasOwn(waste.notificationDefaults,type)||
      typeof id!=='string'||!Object.hasOwn(waste.notificationPalette,id))))return 'Ongeldige afvalnotificatie.';
    if(template.notificationDays!==undefined&&(typeof template.notificationDays!=='string'||
      !Object.hasOwn(waste.notificationChoices,template.notificationDays)))return 'Ongeldige afvalnotificatie.';
   }
   if(template.kind==='car'&&!car.valid(template))return 'Kies een beschikbare auto.';
   if(template.kind==='charger'&&!chargerDeviceId(template.device))
    return 'Kies een beschikbare PowerWizard.';
   if(template.kind==='energy'&&(energyPriceSettings.some(name=>
    template[name]!==undefined&&!validEnergyPriceField(name,template[name]))||
    !validEnergyPriceAmount(energyPriceTariff(template).offset)))
    return 'Vul geldige bedragen en een btw-percentage van 0 tot 100 in.';
   if(template.kind==='energy'&&!validBatteryThresholds(batteryThresholds(template.appearance)))
    return 'Kies drie oplopende accupercentages tussen 0 en 100.';
   if(template.kind==='energy'&&(!source(template.gridSource)||
    template.exportSource!==undefined&&(!source(template.exportSource)||template.exportSource===template.gridSource)||
    template.reverseGrid!==undefined&&typeof template.reverseGrid!=='boolean'))
    return 'Kies een geldige netvermogensbron.';
   if(template.kind==='energy'&&template.solar!==undefined&&(!Array.isArray(template.solar)||
    template.solar.length>MAX_SOLAR||template.solar.some(item=>!item||!string(item.name,60)||
     !source(item.power)||item.today!=null&&!source(item.today))||
    new Set(template.solar.map(item=>item.power)).size!==template.solar.length||
    new Set(template.solar.map(item=>item.today).filter(Boolean)).size!==template.solar.filter(item=>item.today).length))
    return 'Kies unieke bronnen voor de zonnepanelen.';
   if(template.kind==='energy'&&template.battery!==undefined){
    const battery=template.battery;
    if(!battery||!['auto','manual'].includes(battery.mode)||
     battery.level!=null&&!energySensor(battery.level)||
     battery.mode==='manual'&&(!energySensor(battery.power)||battery.reverse!==undefined&&typeof battery.reverse!=='boolean'||
      battery.dischargePower!=null&&(!energySensor(battery.dischargePower)||battery.power===battery.dischargePower)))
     return 'Kies geldige bronnen voor het accutotaal.';
   }
   if(template.kind==='energy'&&template.chargerPower!==undefined&&(!energySensor(template.chargerPower)||
    [template.gridSource,template.exportSource,...(template.solar||[]).map(item=>item.power),
     template.battery?.power,template.battery?.dischargePower].includes(template.chargerPower)))
    return 'Kies een aparte vermogenssensor voor de laadpaal.';
   if(template.kind==='weather'&&(template.weatherActions!==undefined&&!validWeatherActions(template.weatherActions)||
    template.weatherPrimary!==undefined&&!(template.weatherPrimary==='local'&&template.localStation||
     template.weatherPrimary==='radar'&&template.radar)||
    template.localStation!=null&&!weather().available(weather().storedPageSource(template.localStation,false)).some(layout=>layout.adaptive)||
    !weather().pageToday.some(layout=>layout.id===template.today)||
    template.forecastLayout!==undefined&&!weather().layouts.some(layout=>layout.forecastPage&&layout.id===template.forecastLayout)||
    template.radarLayout!==undefined&&!weather().available({radar:true}).some(layout=>layout.id===template.radarLayout)||
    template.forecast!=null&&!weather().storedPageSource(template.forecast,false)||
    template.radar!=null&&!weather().storedPageSource(template.radar,true)))
    return 'Kies geldige weerbronnen en een indeling voor Vandaag.';
   if(template.kind==='weather'&&!weather().pageTodayAvailable(weather().storedPageSource(template.forecast,false),template.today))
    return 'Voor de horizonindeling heeft de weerbron de actuele temperatuur en weersituatie nodig.';
   if(template.kind==='pin'&&[template.pinAttempts,template.pinLockoutMinutes]
    .some(value=>value!==undefined&&!pinLockoutValueValid(value)))return 'Vul voor de PIN-blokkade een geheel getal van 1 tot 255 in.';
   if(template.kind==='pin'&&template.pinInstruction!==undefined&&!pinFieldValid(template.pinInstruction,80))return 'Ongeldige PIN-schermtekst.';
   if(template.kind==='cover'&&template.overview!==undefined&&!['percentage','status'].includes(template.overview))
    return 'Kies een geldige weergave op tegels.';
   if(template.kind==='detail'&&template.level!==undefined&&typeof template.level!=='boolean')return 'Ongeldige apparaatpagina.';
   if(!validMediaSettings(template))return 'Kies geldige media-instellingen.';
   if(template.lampGestures!==undefined&&(template.kind!=='lamp'||template.deviceType==='socket'||template.lampPress==='toggle'||!validLampGestures(template.lampGestures)))
    return 'Ongeldige knopacties voor verlichting.';
   if(template.lampLayout!==undefined&&(template.kind!=='lamp'||template.deviceType==='socket'||
      template.lampPress==='toggle'||!validLampLayout(template.lampLayout)))return 'Ongeldige knopindeling voor lampbediening.';
   if(template.kind==='lamp'&&(
    (template.deviceType!==undefined&&template.deviceType!=='room'&&(template.deviceType!=='socket'||template.lampPress!=='toggle'||template.overview!=='status'||
     !Array.isArray(template.fields)||template.fields.length||!Array.isArray(template.controls)||
     template.controls.some((control,index)=>control!==(index?'none':'power'))))||
    !Object.hasOwn(lampOverviewReadings,template.overview)||
    (template.lampPress!==undefined&&!['detail','toggle'].includes(template.lampPress))||!Array.isArray(template.controls)||template.controls.length!==5||
    template.controls.some(control=>!Object.hasOwn(lampActions,control))||!Array.isArray(template.fields)||template.fields.length>12||
    template.fields.some(field=>!field||!Object.hasOwn(lampFields,field.kind)||
     !Number.isFinite(field.x)||field.x<0||field.x>95||!Number.isFinite(field.y)||field.y<0||field.y>95||
     !Number.isFinite(field.width)||field.width<5||field.width>100||field.x+field.width>100||
     !Number.isInteger(field.size)||field.size<10||field.size>50||!/^#[a-f0-9]{6}$/i.test(field.color)||
     (field.kind==='text'&&!string(field.text,40)))||
    (template.devices!==undefined&&!validLampDevices(template.devices,3,false))))
    return 'Controleer de lampen, hoofdschermvelden en knopfuncties.';
   if(designTemplate(template.kind)&&(!Array.isArray(template.modules)||template.modules.length>MAX_BARS||
     !template.modules.every(id=>id===null||state.modules.some(module=>module.id===id))||
     !(template.screen===null||state.screens.some(screen=>screen.id===template.screen))))
    return 'Een paginasjabloon verwijst naar een ontbrekend scherm of knopmodule.';
   if(template.kind==='switch'&&switchError(template))return SWITCH_REQUIRED;
  }
  for(const template of templates)
   if(template.kind==='list'&&resolve(state,template.detail)?.kind!=='detail')return 'Kies een detailsjabloon voor het apparaatoverzicht.';
  for(const panel of state.panels){
   if(panel.incidentBannerMode!==undefined&&!['all','urgent','none'].includes(panel.incidentBannerMode))
    return 'Kies welke meldingen de rode balk toont.';
   if(panel.pages.some(page=>isSwitch(state,page))&&
      (!navigable(state,panel).length||panel.pages.some(page=>page.id===panel.startPageId&&isSwitch(state,page))))
    return 'Kies een actieve startpagina op dit paneel.';
   for(const page of panel.pages){
    const template=resolve(state,page.templateId);
    if(page.mainSheets!==undefined||page.mainSheetsPaused!==undefined){
     const ids=page.mainSheets;
     if(!Array.isArray(ids)||!ids.length||ids.length>=100||!page.screen||page.buttonSheetOf||
        pageKind(state,page)!=='fixed'||(page.mainSheetsPaused!==undefined&&page.mainSheetsPaused!==true)||
        new Set([page.screen,...ids]).size!==ids.length+1||
        !ids.every(id=>typeof id==='string'&&state.screens.some(s=>s.id===id)))
      return 'Controleer de hoofdschermen van deze pagina.';
    }
    // Only the parent owns the style, including while its sheets are switched off.
    const style=page.buttonSheetAppearance;
    if(style!==undefined&&(pageKind(state,page)!=='fixed'||page.buttonSheetOf!==undefined||!style||typeof style!=='object'||
       Array.isArray(style)||Object.entries(style).some(([key,value])=>
        key==='status'?!palette.validStatus(state,value):key==='pulse'||key==='pulseScreen'?typeof value!=='boolean':typeof value!=='string'||
        (key==='label'?!string(value,shortcutTextLimit)||shortcutLabel(value)!==value:
         key==='icon'?!icons.get(value)||icons.isMulticolor(value):
         !['colorId','labelColorId','offColorId','pulseColorId'].includes(key)||!palette.resolve(state,value)))))
     return 'Ongeldig knopblad.';
    if(page.buttonSheetOf!==undefined){
     const root=panel.pages.find(item=>item.id===page.buttonSheetOf);
     if(!root?.id||typeof page.buttonSheetOf!=='string'||root.buttonSheetOf!==undefined||pageKind(state,root)!=='fixed'||
        page.templateId||page.screen!==null||page.enabled!==root.enabled||page.id===panel.startPageId||
        page.deviceLinks||page.returnPage||page.devices||page.defaultButton||
        Object.keys(page.navigation||{}).some(key=>Number(key)<3))
      return 'Ongeldig knopblad.';
    }
    if(!validDeviceGroups(page,template?.kind))return 'Kies geldige groepen met verschillende apparaten op deze pagina.';
    if(page.templateId!==undefined&&(!template||template.kind==='pin'))return 'Kies een bruikbaar paginasjabloon.';
    if(template?.kind==='switch'){
     if(page.devices!==undefined||page.returnPage!==undefined||page.deviceLinks!==undefined)
      return 'Ongeldige pagina voor Onderdelen wisselen.';
    }else if(template?.kind==='incidents'){
     const categories=page.incidentCategories;
     try {incidentDisplayHours(page);} catch(error){return error.message;}
     if(panel.count<1||page.screen!==null||page.modules.some(Boolean)||page.devices!==undefined||
        page.returnPage!==undefined||page.deviceLinks!==undefined||!Array.isArray(categories)||
        !categories.length||categories.length>32||!categories.every(id=>incidentCategory(id)&&
          (!id.startsWith('mqtt:')||incidentSources.some(entry=>'mqtt:'+entry.id===id)||
           sharedIncidentCategories.get(page.id)?.includes(id)))||new Set(categories).size!==categories.length)
      return 'Kies verschillende meldingscategorieën en een paneel met minstens één knopmodule.';
    }else if(template?.kind==='waste'){
     if(page.screen!==null||page.modules.some(Boolean)||page.devices!==undefined||page.returnPage!==undefined)
      return 'Ongeldige afvalbeheerpagina.';
    }else if(template?.kind==='car'||template?.kind==='charger'){
     if(page.screen!==null||page.modules.some(Boolean)||page.devices!==undefined||page.returnPage!==undefined)
      return template.kind==='car'?'Ongeldige autopagina.':'Ongeldige laadpaalpagina.';
    }else if(template?.kind==='energy'){
     if(page.screen!==null||page.modules.some(Boolean)||page.devices!==undefined||page.returnPage!==undefined)
      return 'Ongeldige Energiebeheer-pagina.';
    }else if(template?.kind==='weather'){
     if((!template.forecast&&!template.localStation&&!template.radar)||page.screen!==null||page.modules.some(Boolean)||
        page.devices!==undefined||page.returnPage!==undefined)
      return 'Kies een weerbron.';
    }else if(template&&template.kind!=='fixed'){
     if(panel.count<1||page.modules.some(Boolean)||page.screen!==null||!Array.isArray(page.devices)||!page.devices.length||
        (template.kind==='detail'&&page.devices.length!==1)||!(template.kind==='lamp'?validLampDevices(page.devices,5):template.kind==='heat'?page.devices.every(validHeatDevice):template.kind==='cover'?page.devices.every(validCoverDevice):template.kind==='media'?page.devices.every(device=>validDevice(device,7)&&
          ['title','artist','input'].every(field=>device[field]===undefined||source(device[field]))&&['speaker','tv'].includes(device.icon)&&
          (device.groups===undefined||Array.isArray(device.groups)&&device.groups.length<=MAX_MEDIA_GROUPS&&
           device.groups.every(peer=>peer&&string(peer.id,250)&&!peer.id.includes('|')&&string(peer.name,120))&&
           new Set(device.groups.map(peer=>peer.id)).size===device.groups.length)&&
          (device.favoriteCategories===undefined||device.favoriteCategories===true)&&
          (device.favorites===undefined||Array.isArray(device.favorites)&&
            mediaFavorites(device.favorites).length===device.favorites.length)&&
          typeof device.playback==='boolean'&&typeof device.playingStatus==='boolean'):page.devices.every(device=>validDevice(device)))||new Set(page.devices.map(device=>device.id)).size!==page.devices.length)
      return 'Kies verschillende apparaten en een paneel met minstens één knopmodule.';
     if(template.kind==='cover'&&(!page.devices.every(validCoverGestures)||
        page.deviceGroups?.length&&!overviewDevices(page).every(validCoverGestures)))
      return 'Ongeldige knopacties voor raambekleding.';
     if(!panel.pages.some(item=>item.enabled&&item.id===page.returnPage&&item.id!==page.id&&!item.buttonSheetOf&&!isSwitch(state,item)))
      return 'Kies een actieve terugkeerpagina.';
    }else if(page.devices!==undefined||page.returnPage!==undefined)return 'Apparaten horen bij een apparaatoverzicht.';
    if(page.coverLayout!==undefined&&(template?.kind!=='cover'||!validCoverLayout(page.coverLayout)))
     return 'Ongeldige knopindeling voor raambekleding.';
    if(template?.kind!=='incidents'&&[page.incidentCategories,page.incidentRecentHours,page.incidentBannerHours].some(value=>value!==undefined))
     return 'Meldingscategorieën horen bij Storingsmeldingen.';
    if(page.canvasPosition!==undefined&&(!page.canvasPosition||
     !['x','y'].every(axis=>Number.isInteger(page.canvasPosition[axis])&&page.canvasPosition[axis]>=0&&page.canvasPosition[axis]<=4000)))
     return 'De opgeslagen paginapositie is ongeldig.';
    if(page.navigation!==undefined&&(!page.navigation||typeof page.navigation!=='object'||Array.isArray(page.navigation)||
     Object.keys(page.navigation).some(key=>{
      const link=navigationEntry(page,key);
      const target=panel.pages.find(target=>target.id===link?.page);
      return (link?.pin!==undefined&&(!link.pin||resolve(state,link.pin.templateId)?.kind!=='pin'||
       (link.pin.attention!==undefined&&typeof link.pin.attention!=='boolean')||
       (link.pin.codes!==undefined&&!legacyPinCodesValid(link.pin.codes))||listFor(state,page)||['switch','incidents'].includes(pageKind(state,page))||isSwitch(state,target)))||
       !/^(?:[1-9]|1[0-2])$/.test(key)||!navigationGestures.includes(link?.gesture)||!canConnect(state,page,target)||
       (link.localButton!==undefined&&(link.localButton!==true||link.templateButton!==undefined))||
       (link.templateButton!==undefined?(link.templateButton!==true||link.gesture!=='click'||!resolve(state,target.templateId)):
        !!listFor(state,page));
     })))
     return 'Kies een actieve bestemmingspagina op hetzelfde paneel.';
    if(page.deviceLinks!==undefined){
     if(listFor(state,page)||!Array.isArray(page.deviceLinks)||![8,MAX_BUTTONS].includes(page.deviceLinks.length)||
        !page.deviceLinks.every(link=>{
         if(link===null)return true;
         const target=panel.pages.find(item=>item.enabled&&item.id!==page.id&&item.id===link?.page);
         return target&&listFor(state,target)&&Array.isArray(target.devices)&&target.devices.some(device=>device.id===link.device);
        }))return 'Kies een geldig apparaat op een ander apparaatoverzicht.';
    }
   }
  }
  return '';
 }
 function applyFixed(state,panel){
  return {...panel,pages:panel.pages.map(page=>{
   const template=resolve(state,page.templateId);
   if(template?.kind==='lamp')return {...page,devices:lampDevices(template,page.devices)};
   return designTemplate(template?.kind)?{...page,screen:template.screen,modules:placedModules(panel,page,template)}:page;
  })};
 }
 return {car,syncCarNames,carButtonTitle,heatIconGroups,mediaIconGroups,mediaPressIds,mediaPressNames,mediaPressOptions,mediaGestures,mediaPressCode,mediaEvent,mediaSlots,mediaDetailKeys,mediaStart,mediaSupported,validMediaSettings,LAMP_GESTURE_BUILD,lampPressIds,lampPressNames,lampGestures,lampPressOptions,lampPressCode,lampPressEvent,lampPressCommands,lampPressAllowed,lampPressSupported,COVER_GESTURE_BUILD,COVER_STOP,coverSteps,coverOptions,coverGestures,setCoverGestures,coverGestureBytes,artworkTarget,artworkTargets,validMediaImage,groupKinds,maxDeviceGroupMembers,overviewDevices,overviewPage,overviewDeviceIndex,deviceAction,deviceCommands,groupCommands,groupLampToggle,pinLengths,panelPinLength,pinCodesValid,pinCredentialsValid,pinFieldValid,pinLockoutDefaults,pinLockoutValueValid,INCIDENT_BANNER_BUILD,incidentBannerFirmwareError,incidentDetailLabel,incidentCategoryLabel,incidentDeviceTileLabel,incidentTone,incidentColors,incidentIcons,incidentIconFields,incidentDefaultDays,incidentDefaultRecentHours,incidentHoursMax,incidentHoursFirmwareError,INCIDENT_HOURS_BUILD,incidentDisplayHours,incidentDays,incidentCategory,incidentCategoryLabels,incidentSourceValid,templateNameMax,templateNameKey,templateNameConflict,templateNameConflictMessage,assertUniqueTemplateNames,uniqueTemplateName,normalizeTemplateNames,OVERVIEW_SHORTCUTS_BUILD,overviewShortcuts,overviewAdjustment,overviewShortcutAction,lampOverviewReadings,templateIdsForPanel,templateDesignIds,templateAppearanceSignature,checkTemplateRemoval,LIST_SHORTCUT_BUILD,activeNavigationEntry,shortcutIcons,shortcutTextLimit,shortcutLabel,shortcutSlot,shortcutFace,shortcutFaces,shortcutOptions,MAX_PAGES,MAX_BARS,MAX_BUTTONS,EXTENDED_BARS_BUILD,extendedOverviewCard,SWITCH_BUILD,SWITCH_LINKS_BUILD,SWITCH_TITLE,SWITCH_HINT,SWITCH_REQUIRED,SWITCH_COUNT,switchFirmwareError,designTemplate,isSwitch,buttonSheets,navigable,switchFits,switchError,switchConnection,canConnect,switchTarget,pageKind,COVER_BUILD,simpleShutter,refreshCoverDevices,coverPositionReading,coverHalfArtwork,coverArtwork,coverStateIcon,coverControlIcon,coverIconGroups,coverLabels,coverStates,coverState,coverStateColor,coverStateInk,coverPercent,coverStateSource,coverDevices,coverKeys,coverSlotIds,coverButtons,coverAction,CHARGER_BUILD,SCREEN_LED_BUILD,LIVE_SCREEN_LED_BUILD,chargerPageBackground,chargerDriver,compatibleChargerChoice,chargerPlanCapability,chargerForcedCapability,chargerDevices,parseChargerAction,chargerKeys,chargerElements,fitChargerLabel,energyChargerLink,energyChargerPosition,energyChargerKey,overviewCharger,gridPowerSource,isEnergyValueFormat,gridColor,energyAccent,gridRows,energyElements,energyKeys,energyDetailViews,PRICE_CHART_BUILD,PRICE_MARKER_BUILD,priceId,isPriceSource,isPriceClockSource,priceTemplateId,pricesChanged,isPriceView,energyPriceFields,energyPriceSettings,energyTaxBasis,defaultEnergyVatPercent,parseEnergyPriceAmount,validEnergyPriceAmount,validEnergyPriceField,energyPriceTariff,energyPriceTitle,VIEW_HISTORY_BUILD,TEMPLATE_HOME_BUILD,SIBLING_VIEW_BUILD,BATTERY_FLOW_BUILD,batteryLevelStops,batteryThresholds,batteryId,batterySources,energySensor,MAX_SOLAR,solarId,solarSpec,solarUnit,solarReading,energyFlowId,energyFlowSpec,derivedSources,templateBindingSources,derivedReading,templateAppearance,templateStyle,heatAppearanceState,heatCardReadings,heatCardIconSize,heatCardIcon,adjustmentHints,heatAdjustments,heatDetailLayout,heatMeter,heatMeterColors,appearanceColors,appearanceIcons,appearanceIconFields,HEAT_BUILD,HEAT_LOCAL_BUILD,heatAccent,heatOverviewButtonFace,heatKeys,heatModeIcon,heatModeFace,heatActivity,homeAssistantHeatActivity,heatActivityChoices,HEAT_ACTIVITY_WAVES_BUILD,heatDevices,heatActions,parseHeatMode,EVENT_BASE,LEGACY_DEVICE_LIMIT,WIDE_DEVICE_LIST_BUILD,WIDE_DEVICE_CONTEXT,AUDIO_SCROLL_BUILD,AUDIO_SCROLL_BYTES,MEDIA_BUILD,MEDIA_VOLUME_HOLD_BUILD,MEDIA_VOLUME_REPEAT,MEDIA_FAVORITES_BUILD,MEDIA_FAVORITE_EVENT,favoriteReferences,FAVORITE_ART_BUILD,FAVORITE_ART_SIZE,FAVORITE_LARGE_ART_BUILD,FAVORITE_LARGE_ART_SIZE,MAX_FAVORITE_ART,MEDIA_FAVORITE_CATEGORIES_BUILD,MEDIA_FAVORITES_ALL_BUILD,allMediaFavorites,mediaFavoriteCategories,showMediaFavoriteCategories,favoritesInCategory,mediaFavoriteItems,categorizedMediaFavorites,favoriteSource,mediaFavoriteCode,mediaFavoriteAction,favoriteAction,mediaFavorites,applyMediaFavorites,
  MEDIA_GROUP_DETAIL_BUILD,MEDIA_GROUP_CONTEXT,isMediaGroupContext,mediaGroupDeviceContext,mediaOverviewEntries,mediaFavoriteName,mediaGroupControl,mediaGroupDeviceAction,
  MEDIA_GROUP_BADGE_BUILD,MEDIA_GROUP_ICON,mediaGroupActionIcon,MEDIA_GROUP_BUILD,MEDIA_GROUP_JOIN,MEDIA_GROUP_LEAVE,MAX_MEDIA_GROUPS,mediaGroupCode,mediaGroupSource,mediaGroupNumbers,mediaGroupAction,mediaPlayerId,applyMediaGroups,mediaGroupPress,
  mediaStyle,mediaControlLayout,mediaControlColor,mediaPlayerIcon,mediaOverviewButtonFace,mediaVolumeDownColor,mediaKeys,deviceEntry,mediaStatus,mediaPlaybackIcon,mediaDevices,defaultMediaVolumeStep,validMediaVolumeStep,mediaVolumeStepError,mediaVolumeStep,withMediaVolumeStep,mediaControlLabels,HOME_RETURN_BUILD,MAX_HOME_RETURN_SECONDS,validHomeReturnSeconds,deviceClass,lightRoomId,isLightRoom,isOverviewStatusBinding,contextFor,isDeviceInput,layout,resolve,references,listFor,entries,action,check,applyFixed,removePage,startPage,defaultMainPageAction,navigationKeys,navigationGestures,navigationEntry,navigationTarget,lampOverviewStyle,lampOverviewName,lampIsOn,lampOverviewIcon,lampButtonLabel,templateButtonLayout,deviceOverviewButtonLayout,overviewButtonLayouts,buttonSide,matchButtonLabels,mediaOverviewCardLabel,sheetArrowLayout,moreArrow,lampCard,lampFields,lampActions,defaultLampControls,defaultLampFields,lampKeys,lampSceneSheets,lampSceneKeys,LAMP_SCENE_KEYS_BUILD,lampSceneHint,lampScenes,LAMP_SCENES_BUILD,availablePageDevices,lampDevices,lampModes,lampModeIds,lampSlotIds,lampSceneKey,LAMP_SCENE_LAYOUT_BUILD,lampModeLabels,lampModeIcon,LAMP_PAIRED_COLOURS_BUILD,lampDetailButtonOrder,lampReading,lampReadingText,lampModeAction,LAMP_LAYOUT_BUILD,lampModeKeys,lampLayoutPreview,lampSupportedModes,lampEvent,lampRepeat,LAMP_HOLD_BUILD};
});
