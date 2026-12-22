/* Waste source selection and shared editor/compiler layout. */
(function(root, factory) {
 const model=factory(typeof module==='object'&&module.exports?require('./icon-library'):root.IconLibrary);
 if(typeof module==='object'&&module.exports)module.exports=model;
 else root.WasteTemplates=model;
})(typeof globalThis==='undefined'?this:globalThis,function(library){
 'use strict';
 const minimumFirmware=329;
 /** Formats the fixed label like the other panel shortcuts. */
 const panelTitle=(translate=label=>label)=>translate('Afvalbeheer').toUpperCase();
 const icon='waste-apple-core';
 const rowsPerScreen=7;
 const rowCount=2*rowsPerScreen;
 const notificationChoices=Object.freeze({
  tomorrow:'Alleen de dag ervoor', today:'Alleen op de ophaaldag', both:'De dag ervoor én op de ophaaldag',
 });
 // Panel notification IDs and RGB values, checked against notification_palette.def.
 const notificationPalette={
  red:['Rood','#B71C1C'],
  coral:['Koraal','#FF8066'],
  orange:['Oranje','#F57C00'],
  amber:['Amber','#FFB300'],
  yellow:['Geel','#FFEB3B'],
  lime:['Limoen','#A3D435'],
  green:['Groen','#207C3E'],
  emerald:['Smaragd','#009B70'],
  mint:['Mint','#8BE4C0'],
  turquoise:['Turkoois','#00B8A9'],
  cyan:['Cyaan','#29D6EC'],
  sky_blue:['Hemelsblauw','#78BDF5'],
  blue:['Blauw','#1856C4'],
  indigo:['Indigo','#39409B'],
  violet:['Violet','#8155D9'],
  purple:['Paars','#6A247C'],
  magenta:['Magenta','#C22784'],
  pink:['Roze','#F390B9'],
  silver:['Zilver','#C8D0D6'],
  charcoal:['Antraciet','#30363C'],
 };
 const notificationDefaults={
  gft:'green',pmd:'orange',paper:'blue',glass:'yellow',textile:'purple',rest:'charcoal',
  chemical:'red',trees:'green',other:'green',
 };
 const background='#10191E';
 const rowColor='#203640';
 const standardRows={count:rowsPerScreen,top:52,titleY:26,height:21,gap:3,iconX:112,iconSize:17,
  day:[20,0,86,21,14],label:[139,0,161,21,16]};
 const largeRows={count:4,top:40,titleY:12,height:43,gap:2,iconX:20,iconSize:34,
  day:[63,0,234,20,28],label:[63,20,234,23,32]};
 /** Selects the row geometry and the offset for the next screen. */
 const layout=template=>template.largeText===true?largeRows:standardRows;
 const defaultLook={background,card:rowColor,text:'#F3F7F8',off:'#B7C8D0'};
 const providers={
  'com.trashchecker':['Afval Herinnering 2.0','https://homey.app/a/com.trashchecker'],
  'nl.klikokalender':['Kliko Kalender','https://homey.app/a/nl.klikokalender'],
  'be.recycle':['Recycle België','https://homey.app/a/be.recycle'],
  waste_collection_schedule:['Waste Collection Schedule','https://github.com/mampfes/hacs_waste_collection_schedule'],
  recycle_app:['RecycleApp','https://github.com/olibos/HomeAssistant-RecycleApp'],
  afvalbeheer:['Afvalbeheer','https://github.com/pippyn/Home-Assistant-Sensor-Afvalbeheer'],
  afvalwijzer:['Afvalwijzer','https://github.com/xirixiz/homeassistant-afvalwijzer'],
  trashapi:['Afvalkalender NL','https://github.com/TheGinji/ha-afvalkalender-nl'],
  afvalhulp:['Afvalhulp','https://github.com/Joery/hass-afvalhulp'],
  rd4_afval:['RD4 Afvalkalender','https://github.com/dash82/ha-rd4-afval'],
  rwm_afval:['RWM Afvalkalender','https://github.com/anonymouse-labs/ha-rwm-afval'],
  spaarnelanden:['Spaarnelanden – Afvalwijzer','https://github.com/Nickhoog/spaarnelanden-afvalwijzer'],
  'rad-afval':['RAD Hoeksche Waard','https://github.com/Johnwulp/rad-afval'],
 };
 // Preserve the fraction tint for monochrome replacements.
 const icons={gft:'#86D696',pmd:'#FFAC68',paper:'#83B9FF',glass:'#FFD36D',
  textile:'#D9A5F1',rest:'#DFE6E9',other:'#B9C9CF'};
 /** Identifies a local, readable waste source descriptor. */
 const validId=id=>typeof id==='string'&&/^studio-waste-(?:homey|ha):[A-Za-z0-9_.:-]{1,100}$/.test(id);
 /** Lists only waste locations advertised by the selected controller. */
 const choices=catalog=>(catalog?.devices||[]).filter(device=>validId(device.id)&&
  device.capabilities?.some(cap=>cap.id==='waste-status'&&cap.getable));
 /** Lists the installation links for the selected controller. */
 const installationLinks=homey=>Object.entries(providers).filter(([id])=>id.includes('.')===Boolean(homey)).map(([,value])=>value);
 /** Reads the first occupied slot on the overflow page without adding a live binding. */
 const overflowSource=template=>template.device+`|waste-icon-${layout(template).count}`;
 /** Builds a conditional button face using the same category keys as the collection bars. */
 const overflowChoices=appearance=>Object.keys(icons).map(value=>({value,...appearance}));
 /** Tests whether a selected waste reading is absent and needs a blank display value. */
 const blankReading=(source,value)=>!value&&typeof source==='string'&&
  validId(source.split('|')[0]);
 /** Generates the value IDs used by the preview and applied design. */
 const capabilities=()=>['waste-status',...Array.from({length:rowCount},(_,i)=>
  [`waste-day-${i}`,`waste-label-${i}`,`waste-icon-${i}`]).flat()];
 /** Builds fixed, bounded display rows bound to the controller's waste projection. */
 function elements(template,translate,page=0,look=defaultLook) {
  const rows=layout(template),barWidth=296;
  const box=(x,y,w,h)=>({x:x/3.2,y:y/2.4,width:w/3.2,boxHeight:h});
  const text=(x,y,w,h,size,color)=>({type:'text',fontFamily:'roboto-condensed',fontPixels:size,color,...box(x,y,w,h)});
  const reading=(id,x,y,w,h,size,color)=>({...text(x,y,w,h,size,color),type:'value',
   source:template.device+'|'+id,showLabel:false,showUnit:false});
  const options=Object.entries(icons).map(([value,color])=>{
   const selected=template.appearance?.[value+'Icon']||'waste-'+value;
   // Re-selecting a standard fraction keeps the original bitmap path and uses no panel icon slot.
   if(selected.startsWith('waste-')&&Object.hasOwn(icons,selected.slice(6)))
    return {value,svg:library.svg(selected,color,24)};
   return {value,icon:selected,color};
  });
  const barSvg=`<svg xmlns="http://www.w3.org/2000/svg" width="${barWidth}" height="${rows.height}" viewBox="0 0 ${barWidth} ${rows.height}"><rect width="${barWidth}" height="${rows.height}" rx="5" fill="${look.card}"/></svg>`;
  const bars=options.map(({value})=>({value,svg:barSvg}));
  return [
   {type:'icon',icon:template.appearance?.titleIcon||icon,...box(12,rows.titleY,23,23)},
   {...text(41,rows.titleY,266,24,22,look.text),text:panelTitle(translate)},
   ...Array.from({length:rows.count},(_,row)=>{
    const i=page*rows.count+row;
    const y=rows.top+row*(rows.height+rows.gap);
    const [dayX,dayY,dayWidth,dayHeight,daySize]=rows.day;
    const [labelX,labelY,labelWidth,labelHeight,labelSize]=rows.label;
    const source=template.device+`|waste-icon-${i}`;
    const artwork={type:'mediaMap',source,wasteArtwork:true,fallback:{hidden:true}};
    return [
     {...artwork,options:bars,matte:look.background,...box(12,y,barWidth,rows.height)},
     reading(`waste-day-${i}`,dayX,y+dayY,dayWidth,dayHeight,daySize,look.off),
     {...artwork,options,matte:look.card,...box(rows.iconX,y+(rows.height-rows.iconSize)/2,rows.iconSize,rows.iconSize)},
     reading(`waste-label-${i}`,labelX,y+labelY,labelWidth,labelHeight,labelSize,look.text),
    ];
   }).flat(),
   reading('waste-status',15,219,290,19,14,look.off),
  ];
 }
 return {background,blankReading,capabilities,choices,elements,icon,installationLinks,minimumFirmware,notificationChoices,notificationDefaults,notificationPalette,overflowChoices,overflowSource,panelTitle,providers,rowCount,validId};
});
