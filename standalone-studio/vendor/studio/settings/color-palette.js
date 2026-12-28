/* Shared named colors for Studio designs and native button LEDs. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ColorPalette=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const cardBlue='#163B62';
const DEFAULTS=[
 {id:'soft-blue',name:'Rustig blauw',color:'#6F91AD'},
 {id:'soft-green',name:'Zachtgroen',color:'#7F9E87'},
 {id:'soft-red',name:'Gedempt rood',color:'#B87570'},
 {id:'soft-yellow',name:'Zandgeel',color:'#B59A62'},
 {id:'lavender',name:'Lavendel',color:'#9585AD'},
 {id:'teal',name:'Zeegroen',color:'#6F9E9C'},
 {id:'peach',name:'Perzik',color:'#BF9679'},
 {id:'dusty-rose',name:'Oudroze',color:'#B58D9E'},
 {id:'slate',name:'Leigrijs',color:'#81909E'},
 {id:'warm-white',name:'Warmwit',color:'#B8B2A1'},
 {id:'bright-blue',name:'Hardblauw',color:'#0000FF'},
 {id:'bright-green',name:'Hardgroen',color:'#00FF00'},
 {id:'bright-red',name:'Hardrood',color:'#FF0000'},
 {id:'bright-yellow',name:'Hardgeel',color:'#FFFF00'},
 {id:'bright-purple',name:'Hardpaars',color:'#8000FF'},
 {id:'bright-cyan',name:'Hardcyaan',color:'#00FFFF'},
 {id:'bright-orange',name:'Hardoranje',color:'#FF8000'},
 {id:'bright-pink',name:'Hardroze',color:'#FF00FF'},
 {id:'bright-gray',name:'Heldergrijs',color:'#C0C0C0'},
 {id:'bright-white',name:'Helderwit',color:'#FFFFFF'},
 {id:'medium-blue',name:'Helderblauw',color:'#4A86E8'},
 {id:'medium-green',name:'Bladgroen',color:'#43B65E'},
 {id:'medium-red',name:'Tomaatrood',color:'#E6534A'},
 {id:'medium-yellow',name:'Goudgeel',color:'#E9C342'},
 {id:'medium-purple',name:'Amethist',color:'#9B60D8'},
 {id:'medium-cyan',name:'Heldercyaan',color:'#3FBFBF'},
 {id:'medium-orange',name:'Abrikoos',color:'#EA9956'},
 {id:'medium-pink',name:'Framboos',color:'#DE559D'},
 {id:'medium-gray',name:'Zilvergrijs',color:'#A1ABBA'},
 {id:'medium-white',name:'Ivoorwit',color:'#E4DDCD'},
 {id:'template-black',name:'Zwart',color:'#000000'},
 {id:'template-white',name:'Schermwit',color:'#F2F6F8'},
 {id:'template-light-card',name:'Donker blauwgrijs',color:cardBlue},
 {id:'template-lit-card',name:'Warmbruin',color:'#4F4129'},
 {id:'template-incident-card',name:'Donkergrijs',color:'#252A32'},
 {id:'template-muted',name:'Licht blauwgrijs',color:'#A6B7C3'},
 {id:'template-light',name:'Lampgoud',color:'#FFD17B'},
 {id:'template-audio-card',name:'Donker petrol',color:cardBlue},
 {id:'template-playing-card',name:'Diepblauw',color:'#245A91'},
 {id:'template-audio',name:'Lichtcyaan',color:'#9BCDFF'},
 {id:'template-heat',name:'Warm perzik',color:'#FFAB8A'},
 {id:'template-weather-label',name:'IJsgrijs',color:'#E2ECF2'},
 {id:'template-weather-icon',name:'Hemelsblauw',color:'#91C4ED'},
 {id:'template-energy-card',name:'Donker leigrijs',color:cardBlue},
 {id:'template-energy-text',name:'Koelwit',color:'#EDF6FA'},
 {id:'template-energy-import',name:'Licht perzik',color:'#FFBA8B'},
 {id:'template-energy-export',name:'Mintgroen',color:'#9DE8C9'},
 {id:'template-battery-low',name:'Accurood',color:'#EF636B'},
 {id:'template-battery-middle',name:'Accuoranje',color:'#FFB389'},
 {id:'template-battery-high',name:'Accugroen',color:'#8EE9BB'},
 {id:'template-energy-solar',name:'Zonnegoud',color:'#FFD284'},
 {id:'template-energy-prices',name:'Warm goud',color:'#FFC64A'},
 {id:'template-waste-background',name:'Afvalachtergrond',color:'#10191E'},
 {id:'template-schedule-card',name:'Planningsrij',color:'#203640'},
 {id:'template-schedule-text',name:'Planningswit',color:'#F3F7F8'},
 {id:'template-schedule-muted',name:'Planningsgrijs',color:'#B7C8D0'},
 {id:'template-cover-card',name:'Raambekleding gesloten',color:'#1D2B39'},
 {id:'template-cover-open',name:'Raambekleding open',color:'#31456A'},
 {id:'template-cover-accent',name:'Raambekleding actief',color:'#B9CFFF'},
 {id:'template-device-muted',name:'Apparaatgrijs',color:'#BFD3DB'},
 {id:'template-back',name:'Zachtoranje',color:'#FFC38D'}
];
const defaults=()=>DEFAULTS.map(c=>({...c}));
function addPresetColors(state, prefix, presets=DEFAULTS){
 state.palette??=defaults();
 const ids=new Set(state.palette.map(c=>c.id));
 const names=new Set(state.palette.map(c=>c.name.trim().toLocaleLowerCase('nl')));
 for(const color of presets.filter(c=>c.id.startsWith(prefix))){
  if(ids.has(color.id)||state.palette.length>=100)continue;
  let name=color.name,index=2;
  while(names.has(name.toLocaleLowerCase('nl')))name=color.name+' '+index++;
  state.palette.push({...color,name});ids.add(color.id);names.add(name.toLocaleLowerCase('nl'));
 }
 return state.palette;
}
const addBrightColors=state=>addPresetColors(state,'bright-');
const addMediumColors=state=>addPresetColors(state,'medium-');
const deviceColors={background:'template-black',text:'bright-white',on:'template-energy-export',off:'template-device-muted'};
const scheduleColors={text:'template-schedule-text',card:'template-schedule-card',off:'template-schedule-muted'};
const templateColors = {
 detail:deviceColors,
 list:deviceColors,
 car:deviceColors,
 waste:{background:'template-waste-background',...scheduleColors},
 charger:{background:'template-black',...scheduleColors},
 cover:{background:'template-black',text:'template-white',card:'template-cover-card',
  cardOn:'template-cover-open',on:'template-cover-accent',off:'template-muted'},
 pin:{background:'template-black',text:'template-white'},
 incidents:{background:'template-black',text:'template-white',card:'template-light-card',
  buttonText:'template-white',buttonBackground:'template-black',back:'template-back',
  on:'template-light',off:'template-muted',banner:'template-battery-low'},
 lamp:{background:'template-black',text:'template-white',card:'template-light-card',
  cardOn:'template-lit-card',on:'template-light',off:'template-muted'},
 media:{background:'template-black',text:'template-white',card:'template-audio-card',
  cardOn:'template-playing-card',on:'template-audio',off:'template-audio',
  keyText:'template-white',keyIcon:'template-audio',keyTextOn:'template-white',keyIconOn:'template-audio',
  keyTextOff:'template-white',keyIconOff:'template-audio'},
 heat:{background:'template-black',text:'template-white',card:'template-light-card',
  cardOn:'template-light-card',on:'template-heat',off:'template-muted'},
 weather:{background:'template-black',text:'bright-white',buttonText:'template-weather-label',buttonIcon:'template-weather-icon'},
 energy:{background:'template-black',text:'template-energy-text',card:'template-energy-card',
  batteryLow:'template-battery-low',batteryMiddle:'template-battery-middle',batteryHigh:'template-battery-high',
  title:'template-energy-export',gridImport:'template-energy-import',gridExport:'template-energy-export',
  solar:'template-energy-solar',prices:'template-energy-prices',battery:'template-energy-export',batteryDischarge:'template-energy-import',back:'template-back'},
};
const previousTemplateColors={
 'template-light-card':'#16242C',
 'template-audio-card':'#142A35',
 'template-playing-card':'#204F73',
 'template-audio':'#7DD9EF',
 'template-energy-card':'#15232B',
};
const usesPreviousTemplateColor=(id,hex)=>typeof hex==='string'&&hex.toUpperCase()===previousTemplateColors[id];
function addTemplateColors(state){
 state.palette??=defaults();
 for(const color of state.palette){
  if(usesPreviousTemplateColor(color.id,color.color))color.color=DEFAULT_BY_ID.get(color.id);
 }
 const presets=DEFAULTS.filter(color=>color.id.startsWith('template-')&&!templateColorId(state,color.id));
 addPresetColors(state,'template-',presets);
 for(const preset of DEFAULTS.filter(color=>color.id.startsWith('template-'))){
  const id=templateColorId(state,preset.id);
  if(id&&id!==preset.id)(state.templateColorIds??={})[preset.id]=id;
 }
 for(const template of state.pageTemplates||[]){
  const appearance=template?.appearance;
  if(!appearance||!Object.hasOwn(templateColors,template.kind))continue;
  for(const [key,builtin] of Object.entries(templateColors[template.kind])){
   if(typeof appearance[key]!=='string'||appearance[key+'Id']!==undefined)continue;
   const hex=appearance[key].toUpperCase();
   const matched=state.palette.find(color=>color.id===builtin&&color.color.toUpperCase()===hex)||
    state.palette.find(color=>color.color.toUpperCase()===hex);
   if(!matched)continue;
   appearance[key+'Id']=matched.id;
   delete appearance[key];
  }
 }
}
function templateColorId(state,id) {
 const palette=colors(state);
 const alias=state.templateColorIds?.[id];
 return palette.find(color=>color.id===id)?.id ?? palette.find(color=>color.id===alias)?.id ??
  palette.find(color=>color.color.toUpperCase()===DEFAULT_BY_ID.get(id))?.id;
}
function templateColor(state,id){
 const colorId=templateColorId(state,id)??id;
 const color=resolve(state,colorId);
 return colorId===id&&usesPreviousTemplateColor(id,color)?DEFAULT_BY_ID.get(id):color||DEFAULT_BY_ID.get(id);
}
const FAMILIES = [
 ['Blauw','soft-blue','medium-blue','bright-blue'],
 ['Turkoois','teal','medium-cyan','bright-cyan'],
 ['Groen','soft-green','medium-green','bright-green'],
 ['Geel','soft-yellow','medium-yellow','bright-yellow'],
 ['Oranje','peach','medium-orange','bright-orange'],
 ['Rood','soft-red','medium-red','bright-red'],
 ['Roze','dusty-rose','medium-pink','bright-pink'],
 ['Paars','lavender','medium-purple','bright-purple'],
 ['Grijs','slate','medium-gray','bright-gray'],
 ['Wit','warm-white','medium-white','bright-white'],
];
const DEFAULT_BY_ID = new Map(DEFAULTS.map(color=>[color.id,color.color]));
const BUILTIN_FAMILY = new Map(FAMILIES.flatMap(([name,...ids])=>ids.map(id=>[id,name])));
function family(color) {
 const {id,color:hex}=color;
 if (BUILTIN_FAMILY.has(id) && hex.toUpperCase()===DEFAULT_BY_ID.get(id)) return BUILTIN_FAMILY.get(id);
 const [r,g,b]=hex.slice(1).match(/../g).map(channel=>parseInt(channel,16));
 const max=Math.max(r,g,b), min=Math.min(r,g,b), chroma=max-min;
 if (chroma<28) return min>=198 ? 'Wit' : 'Grijs';
 const sector=max===r ? (g-b)/chroma : max===g ? 2+(b-r)/chroma : 4+(r-g)/chroma;
 const hue=(sector*60+360)%360;
 if (hue<16 || hue>=347) return 'Rood';
 if (hue<44) return 'Oranje';
 if (hue<77) return 'Geel';
 if (hue<154) return 'Groen';
 if (hue<196) return 'Turkoois';
 if (hue<254) return 'Blauw';
 return hue<296 ? 'Paars' : 'Roze';
}
function groups(palette) {
 const grouped=new Map(FAMILIES.map(([name])=>[name,[]]));
 for (const color of palette) grouped.get(family(color)).push(color);
 return FAMILIES.map(([name,...ids])=>{
  const entries=grouped.get(name);
  const rank=color=>ids.includes(color.id) ? ids.indexOf(color.id) : ids.length;
  return {name,colors:entries.sort((a,b)=>rank(a)-rank(b))};
 }).filter(group=>group.colors.length);
}
const colors=state=>state.palette||DEFAULTS;
const resolve=(state,id)=>id==null?'#000000':colors(state).find(c=>c.id===id)?.color;
function fieldColor(state, object, key='color', fallback='#FFFFFF') {
 return (object?.[key+'Id'] ? resolve(state,object[key+'Id']) : object?.[key]) || fallback;
}
function scaleColors(state, scale) {
 if (!scale || typeof scale!=='object') return scale;
 const key=scale.matches!==undefined?'matches':'stops';
 if (!Array.isArray(scale[key])) return scale;
 return {...scale,[key]:scale[key].map(entry=>entry?.colorId ?
  {...entry,color:resolve(state,entry.colorId)} : entry)};
}
function defaultId(state, preferred) {
 return colors(state).find(color=>color.id===preferred)?.id ?? colors(state)[0]?.id;
}
function* designFields(state) {
 function* objectFields(object, keys) {
  if (!object || typeof object!=='object') return;
  for (const key of keys) yield [object,key];
  if (Array.isArray(object.status?.matches)) for (const rule of [...object.status.matches,object.status.fallback])
   if (rule && typeof rule==='object') yield [rule,'color'];
  const media=object.nativeMedia ?? object.media;
  if (Array.isArray(media?.options)) {
   for (const choice of [...media.options,media.fallback])
    if (choice && typeof choice==='object') yield [choice,'color'];
  }
  if(Array.isArray(object.dynamicStyle?.rules))for(const rule of object.dynamicStyle.rules)
   if(rule&&typeof rule==='object')yield [rule,'color'];
  const entries=object.colorScale?.matches ?? object.colorScale?.stops;
  if (Array.isArray(entries)) for (const entry of entries) if (entry && typeof entry==='object') yield [entry,'color'];
 }
 for (const template of state.pageTemplates||[]) {
  const keys=Object.keys(templateColors[template?.kind]||{});
  yield* objectFields(template?.appearance,keys);
 }
 // Include page-owned navigation colours in validation, usage counts and palette remapping.
 for (const panel of state.panels || []) {
  yield* objectFields(panel,['mainColor']);
  for (const page of Array.isArray(panel?.pages)?panel.pages:[])
   yield* objectFields(page?.buttonSheetAppearance,['color','labelColor','offColor','pulseColor']);
 }
 for (const screen of [...(state.screens || []),{elements:state.globalElements}]) {
  for (const element of Array.isArray(screen.elements)?screen.elements:[]) yield* objectFields(element,['color','iconColor','underlineColor']);
  yield* objectFields(screen.mainButtons,['highlightColor']);
  if (Array.isArray(screen.mainButtons?.lights)) for (const light of screen.mainButtons.lights)
   yield* objectFields(light,['frontColor','rearColor']);
 }
 for (const module of paletteModules(state)) {
  if (Array.isArray(module.ledColors)) for(const light of module.ledColors) yield* objectFields(light,[]);
  if (Array.isArray(module.measurements)) for (const object of module.measurements)
   yield* objectFields(object,['textColor']);
  if (Array.isArray(module.buttonLayouts)) for (const layout of module.buttonLayouts) {
   yield* objectFields(layout,['color','labelColor']);
   if (Array.isArray(layout?.objects)) for (const object of layout.objects) yield* objectFields(object,['color','iconColor']);
  }
 }
}
function linkMatchingColors(state, palette=colors(state)) {
 const matches=new Map();
 for (const {id,color} of palette) {
  const hex=color.toLowerCase();
  matches.set(hex,matches.has(hex)?null:id);
 }
 const bind=(object,key)=>{
  if (object[key+'Id']!==undefined || typeof object[key]!=='string') return;
  const id=matches.get(object[key].toLowerCase());
  if (id) object[key+'Id']=id;
 };
 for (const [object,key] of designFields(state)) bind(object,key);
 for (const module of state.modules || []) for (const [raw,ref] of [['iconColors','faceColors'],['iconColorsOn','faceColorsOn']]) {
  for (const [side,color] of (module[raw] || []).entries()) {
   if (module[ref]?.[side]!=null || !color) continue;
   const id=matches.get(color.toLowerCase());
   if (id) (module[ref]??=[null,null])[side]=id;
  }
 }
}
function button(module,side){const value=module?.ledColors?.[side]||{};return {...(value.status?{status:value.status}:{}),on:value.on===undefined?'soft-blue':value.on,off:value.off??null,pulse:value.pulse===true,pulseScreen:value.pulseScreen===true,pulseColor:value.pulseColor===undefined?'warm-white':value.pulseColor}}
// Include unplaced buttons when checking whether a palette entry is in use.
function paletteModules(state){
 const owners=[...(state.pageTemplates||[]),...(state.panels||[]).flatMap(panel=>Array.isArray(panel.pages)?panel.pages:[])];
 return [...(state.modules||[]),...owners.map(owner=>owner?.defaultButton).filter(Boolean)];
}
// Apply the per-colour percentage before the panel applies its page brightness.
function dim(color,percent=100){
 if(!color || percent===100)return color;
 return '#'+color.slice(1).match(/../g).map(hex=>Math.round(parseInt(hex,16)*percent/100).toString(16).padStart(2,'0')).join('');
}
// Validate imported and edited front lights with the same limits as raw panel values.
function validStatus(state,status){
 if(status===undefined)return true;
 const percent=n=>n===undefined||Number.isInteger(n)&&n>=0&&n<=100;
 if(!status||typeof status!=='object'||Array.isArray(status)||!percent(status.brightness)||!percent(status.onBrightness))return false;
 if(status.matches===undefined)return status.source===undefined&&status.numeric===undefined&&status.fallback===undefined;
 if(status.numeric!==undefined&&typeof status.numeric!=='boolean')return false;
 const scale=typeof module==='object'&&module.exports?require('./value-color-scale'):ValueColorScale;
 const fb=status.fallback;
 if(fb!==undefined&&(!fb||typeof fb!=='object'||Array.isArray(fb)||!percent(fb.brightness)||
    (fb.colorId!==undefined&&!resolve(state,fb.colorId))))return false;
 if(typeof status.source!=='string'||!/^[^|]+\|[^|]+$/.test(status.source)||!Array.isArray(status.matches)||
    !status.matches.length||status.matches.length>16)return false;
 if(status.source.startsWith('mqtt|')){
  const mqtt=typeof module==='object'&&module.exports?require('./mqtt-model'):MqttModel;
  if(mqtt.check(mqtt.decode(status.source)))return false;
 }
 const seen=new Set();
 for(const rule of status.matches){
  if(typeof rule?.value!=='string'||!percent(rule.brightness)||rule.colorId!==undefined&&!resolve(state,rule.colorId))return false;
  const key=rule.value.normalize('NFC');
  if(!key.trim()||key==='—'||/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(key)||
     encodeURIComponent(key).replace(/%[0-9A-F]{2}/g,'x').length>48)return false;
  if(rule.op==='between'&&(typeof rule.to!=='string'||rule.to.length>48))return false;
  const condition=scale.conditionKey(rule,status.numeric);
  if(!condition||seen.has(condition))return false;
  seen.add(condition);
 }
 return true;
}
function validate(state){
 const palette=colors(state),ids=new Set(),names=new Set();
 if(!Array.isArray(palette)||palette.length<1||palette.length>100)throw new Error('Gebruik één tot honderd kleuren in het palet.');
 for(const c of palette){
  if(!c||typeof c.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(c.id)||ids.has(c.id))throw new Error('Ongeldig of dubbel kleur-ID.');
  if(typeof c.name!=='string'||!c.name.trim()||c.name.length>40||names.has(c.name.trim().toLocaleLowerCase('nl')))throw new Error('Geef elke kleur een unieke naam van maximaal 40 tekens.');
  if(typeof c.color!=='string'||!/^#[0-9a-f]{6}$/i.test(c.color))throw new Error('Ongeldige paletkleur.');
  ids.add(c.id);names.add(c.name.trim().toLocaleLowerCase('nl'));
 }
 for (const [object,key] of designFields(state)) {
  const id=object[key+'Id'];
  if (id!==undefined && !ids.has(id)) throw new Error('Een ontwerp verwijst naar een ontbrekende paletkleur.');
 }
 for(const screen of state.screens||[])if(Array.isArray(screen.mainButtons?.lights))
  for(const light of screen.mainButtons.lights)if(!validStatus(state,light?.status))throw new Error('Controleer de bron, waarden en helderheid van het statuslampje.');
 for(const m of paletteModules(state)){
  if(m.ledColors!==undefined&&(!Array.isArray(m.ledColors)||m.ledColors.length!==2))throw new Error('Kies statuskleuren voor twee knoppen.');
  for(let side=0;side<2;side++){
   const raw=m.ledColors?.[side];
   if(raw!=null&&(typeof raw!=='object'||Array.isArray(raw)))throw new Error('Ongeldige statuskleuren.');
   if(!validStatus(state,raw?.status))throw new Error('Controleer de bron, waarden en helderheid van het statuslampje.');
   const values=button(m,side);
   for(const id of [values.on,values.off,values.pulseColor])if(id!==null&&!ids.has(id))throw new Error('Een knop verwijst naar een ontbrekende paletkleur.');
   if(raw?.pulseScreen!==undefined&&typeof raw.pulseScreen!=='boolean')throw new Error('Ongeldige knopscherm-highlight-instelling.');
   if(raw?.pulse!==undefined&&typeof raw.pulse!=='boolean')throw new Error('Ongeldige highlight-instelling.');
  }
 }
}
return {defaults,addBrightColors,addMediumColors,addTemplateColors,templateColors,templateColorId,templateColor,groups,colors,resolve,fieldColor,scaleColors,defaultId,designFields,linkMatchingColors,button,dim,validStatus,validate};
});
