/** Shared feature identifiers for controller snapshots, editor checks and compilation. */
const DesignSupport=(()=>{
 const lightFields=['offColorId','pulse','pulseColorId','pulseScreen'];
 const features={
  mainSheets:{label:'Meerdere hoofdschermen',firmware:404,verified:{}},
  pageBrightness:{label:'Helderheid per pagina',firmware:403,verified:{}},
  dynamicStyle:{label:'Dynamische opmaak',firmware:72,verified:{}},
  statusLight:{label:'Statuslampje',verified:{}},
  statusComparisons:{label:'Vergelijkingen',firmware:397,verified:{}},
  statusValues:{label:'Kleur per waarde',firmware:396,verified:{}},
  pages64:{label:'16–64 pagina’s',firmware:384},
  artwork:{label:'Media-afbeelding',firmware:351},
  camera:{label:'Camera',firmware:398,verified:{}},
  mqttArtwork:{label:'MQTT-afbeelding',firmware:355},
  buttonLabelPosition:{label:'Labelpositie',firmware:372},
  verticalAlign:{label:'Verticale tekstuitlijning',firmware:387,verified:{}},
  textFit:{label:'Tekst passend maken',firmware:350},
  sheetLight:{label:'Statuslampje',verified:{homey:'0.1.780',desktop:'0.3.503','home-assistant':'0.1.295'}},
  incidentBannerOff:{label:'Rode balk op dit paneel – geen storingsmeldingen',firmware:387,verified:{homey:'0.1.785',desktop:'0.3.507','home-assistant':'0.1.297'}},
  pinAttention:{label:'Aandachtsmelding',firmware:386,verified:{homey:'0.1.781',desktop:'0.3.504','home-assistant':'0.1.295'}},
 };
 // Published releases verified with all three features. Older builds may support a subset.
 const releases={homey:'0.1.740','home-assistant':'0.1.280',desktop:'0.3.432'};
 const ids=Object.keys(features);
 const fiveFeatures=['pages64','artwork','mqttArtwork','buttonLabelPosition','textFit'];
 const unlisted={
  homey:{'0.1.780':['sheetLight'],'0.1.781':['sheetLight','pinAttention'],'0.1.782':['sheetLight','pinAttention']},
  desktop:{'0.3.503':['sheetLight'],'0.3.504':['sheetLight','pinAttention'],'0.3.505':['sheetLight','pinAttention']},
  'home-assistant':{'0.1.295':['sheetLight','pinAttention']},
 };
 const previousFeatures=['artwork','mqttArtwork','textFit'];
 /** A published pre-contract release only guarantees its original feature set. */
 function previous(platform,installed){
  if(installed===releases[platform])return {platform,installed,features:previousFeatures};
  return null;
 }
 const version=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
 /** Advertise capabilities without changing the saved design or its revision. */
 function describe(platform,installed){
  return {schema:1,platform,installed,features:[...ids]};
 }
 /** Only trust a bounded declaration belonging to the installation that stores the design. */
 function read(value,platform){
  if(value?.schema!==1||value.platform!==platform||!Object.hasOwn(releases,platform)||
   typeof value.installed!=='string'||!version.test(value.installed)||
   !Array.isArray(value.features)||value.features.length>128||
   !value.features.every(id=>typeof id==='string'&&/^[a-zA-Z][a-zA-Z0-9._-]{0,63}$/.test(id)))return null;
  // These releases already compiled the options but advertised only the original five IDs.
  const extra=unlisted[platform][value.installed];
  if(extra&&value.features.length===fiveFeatures.length&&fiveFeatures.every(id=>value.features.includes(id)))
   return {...value,features:[...value.features,...extra]};
  return value;
 }
 /** Do not reflect arbitrary input as a type name in diagnostics. */
 function objectType(object){
  return typeof object?.type==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(object.type)?object.type:'?';
 }
 /** Match the first object rejected by the old main-screen validator, never a button or unrelated screen. */
 function legacyObject(state){
  for(const screen of [...state.screens,{elements:state.globalElements||[]}]){
   if(!Array.isArray(screen?.elements))return;
   for(const [i,object] of screen.elements.entries()){
    if(object?.type==='artwork')return {id:object.preference==='camera'?'camera':object.preference==='mqtt'?'mqttArtwork':'artwork',name:screen.name,index:i+1};
    if(!['circle','rectangle','text','value','image','icon'].includes(object?.type))
     return {name:screen.name,index:i+1,type:objectType(object)};
   }
  }
 }
 /** Scan the complete library for saving, or visible objects of enabled pages for placement. */
 function used(state,panel,display){
  const found=new Map();
  const list=value=>Array.isArray(value)?value:[];
  const add=(id,name,index)=>{if(!found.has(id))found.set(id,{id,name,index});};
  const inspect=(item,name,index)=>{
   if(item?.dynamicStyle)add('dynamicStyle',name,index);
   if(item?.type==='artwork')add(item.preference==='camera'?'camera':item.preference==='mqtt'?'mqttArtwork':'artwork',name,index);
   if(item?.verticalAlign && item.verticalAlign!=='middle')add('verticalAlign',name,index);
   if(item?.textFit||item?.labelFit)add('textFit',name,index);
  };
  const light=(item,name)=>{
   if(item?.status){
    const {matches,numeric,fallback}=item.status;
    add(!matches?'statusLight':numeric||fallback||matches.some(r=>r.op&&r.op!=='eq')?'statusComparisons':'statusValues',name);
   }
  };
  const screen=s=>{
   list(s?.mainButtons?.lights).forEach(item=>light(item,s?.name));
   list(panel?display.elements(state,s):s?.elements).forEach((item,i)=>inspect(item,s?.name,i+1));
  };
  const buttons=(m,side)=>{
   light(m?.ledColors?.[side],m?.name);
   const layout=m?.buttonLayouts?.[side],measure=m?.measurements?.[side];
   if(!panel||!measure){
    inspect(layout,m?.name,side+1);
    list(layout?.objects).forEach((item,i)=>inspect(item,m?.name,i+1));
   }
   inspect(measure,m?.name,side+1);
  };
  if(!panel){
   list(state?.screens).forEach(screen);
   for(const template of list(state?.pageTemplates))list(template?.defaultButton?.ledColors).forEach(item=>light(item,template.name));
   screen({elements:state?.globalElements});
   for(const m of list(state?.modules)){buttons(m,0);buttons(m,1);}
  }
  const panels=panel?[panel]:list(state?.panels);
  for(const p of panels){
   if(list(p?.pages).length>15)add('pages64',p.name);
   if(p?.incidentBannerMode==='none'&&(!panel||list(p.pages).some(page=>page?.enabled&&page.incidentCategories)))
    add('incidentBannerOff',p.name);
  }
  for(const p of panels)for(const page of list(p?.pages)){
   if(panel&&!page?.enabled)continue;
   if(page?.mainSheets?.length&&(!panel||!page.mainSheetsPaused)){
    add('mainSheets',page.name);
    if(panel)for(const id of page.mainSheets)screen(state.screens.find(s=>s.id===id));
   }
   if(page?.brightness!==undefined)add('pageBrightness',page.name);
   const sheet=page?.buttonSheetAppearance;
   if(!panel||list(p.pages).some(child=>child.buttonSheetOf===page.id&&child.enabled))light(sheet,page.name);
   if(!panel)list(page?.defaultButton?.ledColors).forEach(item=>light(item,page.name));
   // Even false is a field an older controller must validate. No new wire format is needed.
   if(!panel&&sheet&&lightFields.some(key=>Object.hasOwn(sheet,key)))add('sheetLight',page.name);
   if(page?.navigation)for(const button of Object.keys(page.navigation)){
    const link=page.navigation[button];
    if(!link?.pin||!Object.hasOwn(link.pin,'attention'))continue;
    if(panel){
     if(!link.pin.attention)continue;
     const pages=typeof module==='object'&&module.exports?require('./device-pages'):DevicePages;
     if(!pages.activeNavigationEntry(state,panel,page,button))continue;
    }
    add('pinAttention',page.name);
    break;
   }
   // The compiler checks firmware only when a compact or incident face needs a new bit.
   if(!panel&&page?.buttonLabelPosition)add('buttonLabelPosition',page.name);
   if(panel){
    screen(state.screens.find(s=>s.id===page.screen));
    for(const id of page.modules||[]){
     const m=state.modules.find(m=>m.id===id);
     if(m){buttons(m,0);buttons(m,1);}
    }
   }
   list(page?.mediaImages).forEach((item,i)=>add(item?.preference==='camera'?'camera':item?.preference==='mqtt'?'mqttArtwork':'artwork',page?.name,i+1));
  }
  return [...found.values()];
 }
 /** Return the highest applicable requirement, without guessing an unknown firmware version. */
 function firmwareIssue(items,installed){
  const match=/^0\.3\.(\d{1,6})$/.exec(installed);
  if(!match)return;
  return items.reduce((issue,item)=>features[item.id].firmware>(issue?.minimum??Number(match[1]))?
   {...item,minimum:features[item.id].firmware}:issue,undefined);
 }
 return {features,ids,releases,previous,describe,read,used,firmwareIssue,legacyObject,objectType};
})();
if(typeof module==='object'&&module.exports)module.exports=DesignSupport;
