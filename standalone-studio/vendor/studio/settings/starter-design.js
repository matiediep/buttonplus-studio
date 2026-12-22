/* Shared initial panel design for Studio. */
((root,factory)=>{
 const node=typeof module==='object'&&module.exports;
 const model=factory(node?require('./device-pages'):root.DevicePages,
  node?require('./weather-templates'):root.WeatherTemplates,
  node?require('./color-palette'):root.ColorPalette,
  node?require('./screen-objects'):root.ScreenObjects,
  node?require('./button-faces'):root.ButtonFaces,
  node?require('./icon-library'):root.IconLibrary);
 if(node)module.exports=model;else root.StarterDesign=model;
})(globalThis,(Pages,Weather,Palette,ScreenObjects,Faces,Icons)=>{
 'use strict';
 const version=1;
 const minimumFirmware=195;
 const bundledFirmware=235;
 const firmwareBuild=firmware=>Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1]);
 const needsMigration=firmware=>firmwareBuild(firmware)<minimumFirmware;
 const defaultHomeReturnSeconds=firmware=>firmwareBuild(firmware)>=Pages.HOME_RETURN_BUILD?30:undefined;

 function starterLights(catalog){
  const rooms=Pages.availablePageDevices(catalog,true,true).filter(room=>room.actions[0]);
  if(!catalog.nativeHomeAssistant)return rooms;
  const roomIds=new Set(rooms.map(room=>room.status.split('|')[0]));
  const lights=(catalog.devices||[]).map(device=>({...device,capabilities:(device.capabilities||[])
   .filter(capability=>!roomIds.has(Pages.lightRoomId(capability.zone)))}));
  return [...rooms,...Pages.availablePageDevices({...catalog,devices:lights},true)];
 }

 function homeySolar(devices){
  return devices.filter(device=>device.class==='solarpanel').flatMap(device=>{
   const caps=device.capabilities||[];
   const sensor=(kind,id)=>caps.find(cap=>cap.id===id&&cap.getable&&cap.type==='number'&&
    Pages.solarUnit(kind,cap.units));
   const power=sensor('power','measure_power');
   const name=[...String(device.name||'').trim()].slice(0,60).join('');
   if(!power||!name)return [];
   const today=sensor('today','meter_power.daily');
   const source=cap=>device.id+'|'+cap.id;
   return [{name,power:source(power),...(today?{today:source(today)}:{})}];
  }).sort((a,b)=>a.name.localeCompare(b.name));
 }

 function solarInstallations(catalog){
  const candidates=catalog.nativeHomeAssistant?catalog.solar||[]:homeySolar(catalog.devices||[]);
  const unique=new Map();
  for(const item of candidates){
   if(Pages.energySensor(item.power)&&!unique.has(item.power))
    unique.set(item.power,item);
  }
  return [...unique.values()].slice(0,Pages.MAX_SOLAR);
 }

 async function weatherSources(readHome,select,translate,onError=()=>{}){
  const place=await readHome();
  if(!place)return [];
  const name=typeof place.name==='string'?place.name.trim():'';
  const location={...place,name:name&&name.length<=100&&!/[\x00-\x1f|]/.test(name)?name:translate('Thuis')};
  const providers=['open-meteo',...(place.radar?['buienradar-gps']:[])];
  // Store the selections sequentially so both providers are retained in the location list.
  const devices=[];
  for(const provider of providers){
   try{
    const result=await select({...location,provider});
    if(result?.device)devices.push(result.device);
   }catch(error){onError(error);}
  }
  return devices;
 }

 function withoutUnused(state,panelId){
  const prefix='starter-'+panelId+'-';
  const generated=id=>id.startsWith(prefix)&&
   /^(?:x-)*(?:(?:fixed-)?(?:home|media|lamp|rooms|plugs|cover|heat|weather|energy|charger|incidents|menu-[0-9]+)|bar-[1-5]|menu-[0-9]+-bar-[1-5]|energy-back)$/.test(id.slice(prefix.length));
  const pages=state.panels.filter(panel=>panel.id!==panelId).flatMap(panel=>panel.pages);
  const templates=(state.pageTemplates||[]).filter(template=>!generated(template.id)||
   pages.some(page=>page.templateId===template.id)||
   (state.pageTemplates||[]).some(item=>item.kind==='list'&&item.detail===template.id));
  const layouts=[...pages,...templates.filter(template=>Pages.designTemplate(template.kind))];
  const moduleIds=new Set(layouts.flatMap(layout=>[...layout.modules,...Object.values(layout.parkedModules||{})]));
  for(const group of state.moduleGroups||[])for(const id of group.moduleIds)moduleIds.add(id);
  const modules=state.modules.filter(module=>!generated(module.id)||moduleIds.has(module.id));

  const screensById=new Map(state.screens.map(screen=>[screen.id,screen]));
  const screenIds=new Set([
   ...state.screens.filter(screen=>!generated(screen.id)).map(screen=>screen.id),
   ...layouts.map(layout=>layout.screen),
   ...(state.screenGroups||[]).flatMap(group=>group.screenIds),
   ...(state.globalElements||[]).flatMap(element=>element.hiddenOnScreens||[]),
   ...modules.flatMap(module=>Faces.screenActions(module).map(action=>action.target)),
  ]);
  for(const id of screenIds){
   for(const action of Faces.screenActions(screensById.get(id)?.mainButtons))screenIds.add(action.target);
  }
  const screens=state.screens.filter(screen=>screenIds.has(screen.id));
  return {...state,screens,modules,pageTemplates:templates};
 }

 // Selects only categories that the paired controller can report on this firmware.
 function starterIncidentCategories(state,catalog,build){
  if(!(build>=(catalog.homey?263:247)))return [];
  const platform=catalog.nativeHomeAssistant?'ha:':catalog.homey?'homey:':null;
  const builtIn=platform?Object.keys(Pages.incidentCategoryLabels).filter(id=>id.startsWith(platform)):[];
  return [...builtIn,...(state.incidentSources||[]).map(source=>'mqtt:'+source.id)].slice(0,32);
 }

 /** Creates and connects the hardware-specific pages for a new or rebuilt starter. */
 function create(state,{id,name,slots,firmware,catalog,weather,clock,t,newPanel,rebuild=false}){
  const previous=state.panels.find(panel=>panel.id===id);
  const physicalId=id.replace(/^btn_/,'');
  const pricingPanel=previous||(/^[a-f0-9]{6}$/.test(physicalId)&&state.panels.find(
   panel=>panel.id.replace(/^btn_/,'')===physicalId));
  const priceTemplates=(pricingPanel?.pages||[]).filter(page=>page.enabled)
   .map(page=>({page,template:Pages.resolve(state,page.templateId)}))
   .filter(({template})=>template?.kind==='energy');
  const priceTemplate=(priceTemplates.find(({page})=>page.id==='energy-'+pricingPanel.id)||
   (new Set(priceTemplates.map(({template})=>template.id)).size===1?priceTemplates[0]:undefined))?.template;
  const priceCharges=Object.fromEntries(Pages.energyPriceSettings
   .filter(field=>Pages.validEnergyPriceField(field,priceTemplate?.[field]))
   .map(field=>[field,priceTemplate[field]]));
  if(rebuild)state=withoutUnused(state,id);
  const initialHomeReturn=(newPanel??!previous)?defaultHomeReturnSeconds(firmware):undefined;
  const homeReturnSeconds=previous?.homeReturnSeconds??initialHomeReturn;
  const build=firmwareBuild(firmware);
  const fontFamily=build>=123?'roboto-condensed':'inter';
  const colors=key=>Palette.defaultId(state,key);
  const home='home-'+id;
  let prefix='starter-'+id+'-';
  const existingIds=[...state.screens,...state.modules,...(state.pageTemplates||[])].map(item=>item.id);
  while(existingIds.some(key=>key.startsWith(prefix)))prefix+='x-';
  const screens=[],modules=[],templates=[];
  const fixedPages=new Map();
  const devices=catalog.devices||[];
  const charger=build>=Pages.CHARGER_BUILD?Pages.chargerDevices(catalog)[0]:null;
  const lamp={overview:'status',controls:Pages.defaultLampControls,fields:Pages.defaultLampFields};
  // Local Hue sockets share the lighting grid and its existing one-press firmware action.
  const local=catalog.homey===false&&!catalog.nativeHomeAssistant;
  const rooms=local?devices.filter(device=>device.class==='hue-room'&&device.id.startsWith('studio-light-room:hue-room-')):[];
  const plugs=local?devices.filter(device=>
   device.class==='socket'&&device.id.startsWith('studio-light-room:hue-')):[];
  const plugTemplate={deviceType:'socket',overview:'status',lampPress:'toggle',fields:[],
   controls:['power','none','none','none','none'],buttonIcon:'plug',appearance:{icon:'plug',iconOn:'plug',iconOff:'plug'}};
  const forecast=Weather.pageSources({devices:weather},false)[0];
  const radar=Weather.pageSources({devices:weather},true)[0];
  const today=forecast?Weather.elements(forecast,'today','relative',clock):[];
  const shortcutIcon=(kind, fallback)=>{
   const icon=Icons.get('home-color-'+kind);
   return build>=icon.minFirmware?icon.id:fallback;
  };
  const sections=[
   {kind:'media',name:t('Multimedia'),label:'Audio',icon:shortcutIcon('audio','speaker'),color:'#00FFFF',
    devices:build>=Pages.MEDIA_BUILD?Pages.mediaDevices(devices,catalog.nativeHomeAssistant):[]},
   {kind:'lamp',name:t('Verlichting'),label:'Light',icon:shortcutIcon('light','bulb-on'),color:'#FFFF00',
    devices:build>=167?Pages.lampDevices(lamp,starterLights(rooms.length?{...catalog,devices:devices.filter(device=>device.class!=='hue-room')}:catalog)):[],settings:lamp},
   {kind:'lamp',key:'rooms',name:t('Kamers'),label:t('Kamers'),icon:'room-living',color:'#FFFF00',
    devices:rooms.length?Pages.lampDevices(lamp,Pages.availablePageDevices({devices:rooms},true,true)):[],
    settings:{...lamp,deviceType:'room',buttonIcon:'room-living'}},
   {kind:'lamp',key:'plugs',name:t('Slimme stekkers'),label:t('Stekkers'),icon:'plug',color:'#FFFF00',
    devices:plugs.length&&build>=Pages.OVERVIEW_SHORTCUTS_BUILD?
     Pages.lampDevices(plugTemplate,Pages.availablePageDevices({devices:plugs},false,true)):[],settings:plugTemplate},
   {kind:'heat',name:t('Verwarming/airco'),label:'Heating',icon:shortcutIcon('heating','heat'),color:'#FF8000',
    devices:build>=Pages.HEAT_BUILD?Pages.heatDevices(devices):[]},
   {kind:'weather',name:t('Weer'),label:'Weather',icon:shortcutIcon('weather','weather-clear-day'),color:'#FFCA24',
    available:forecast&&build>=190||today.length&&build>=128},
   {kind:'cover',name:t('Raambekleding'),label:t('Raambekleding'),icon:shortcutIcon('cover','curtains-open'),color:'#B9CFFF',
    devices:build>=Pages.COVER_BUILD?Pages.coverDevices(devices):[]},
   {kind:'energy',name:t('Energie'),label:'Energy',icon:shortcutIcon('energy','bolt'),color:'#4A86E8',
    available:catalog.gridPower?.gridSource},
   {kind:'charger',name:t('Laadpaal'),label:t('Laadpaal'),icon:shortcutIcon('charger','charging'),color:'#91BAFF',
    available:charger&&!catalog.gridPower?.gridSource},
  ].filter(section=>section.devices?slots.length&&section.devices.length:section.available);
  const incidentCategories=slots.length?starterIncidentCategories(state,catalog,build):[];
  if(incidentCategories.length)sections.push({
   kind:'incidents',name:t('Storingen'),label:t('Storingen'),icon:'warning',color:Pages.incidentColors[1],incidentCategories,
  });
  for(const section of sections){
   section.page=(section.key||section.kind)+'-'+id;
   if(!section.devices)continue;
   section.selected=section.devices
    .map(device=>({...device,name:[...String(device.name||'').trim()].slice(0,40).join('')||section.name}))
    .sort((a,b)=>a.name.localeCompare(b.name,clock.langCode));
  }

  const panelLayout={count:slots.length,barSlots:slots};
  const keys=Pages.navigationKeys(panelLayout);
  const page=(pageId,label)=>({id:pageId,name:label,enabled:true,screen:null,modules:[]});
  const connect=(source,button,destination)=>{
   (source.navigation??={})[button]={page:destination,gesture:'click'};
  };
  const text=(label,x,y,width)=>({type:'text',text:label,x,y,width,fontPixels:19,
   fontFamily,align:1,color:'#F3F7F8'});
  const icon=(symbol,x,y,width,color)=>({type:'icon',icon:symbol,x,y,width,iconColor:color,align:1});
  const fixed=(target,key,elements,destinations=[null,home],actions=['none','none'])=>{
   target.screen=prefix+key;
   fixedPages.set(target,key);
   screens.push({id:target.screen,name:target.name,elements,mainButtons:{actions}});
   destinations.forEach((destination,side)=>{
    if(destination)connect(target,keys[side],destination);
   });
  };
  const template=(target,kind,settings,key=kind)=>{
   target.templateId=prefix+key;
   templates.push({id:target.templateId,name:target.name,kind,...settings});
  };

  // Shares the same shortcut layout between the home page and the additional menu pages.
  const shortcuts=(target,entries,namespace='')=>{
   for(const [index,slot]of slots.entries()){
    const buttons=entries.slice(index*2,index*2+2);
    if(!buttons.some(Boolean))continue;
    const moduleId=prefix+namespace+'bar-'+slot;
    while(target.modules.length<index)target.modules.push(null);
    target.modules[index]=moduleId;
    modules.push({id:moduleId,name:buttons.map(section=>section?.arrow?t('Meer'):section?.label).filter(Boolean).join(' / '),
     left:'',right:'',topLabels:[0,1].map(side=>buttons[side]?.label.toUpperCase()||''),
     icons:[0,1].map(side=>buttons[side]?.icon||null),iconColors:[0,1].map(side=>buttons[side]?.color||null),
     buttonLayouts:[0,1].map(side=>buttons[side]?.arrow?{type:2,size:Pages.moreArrow.size}:
      buttons[side]?{type:3,size:'auto',labelSize:20}:{type:1,size:'auto'}),
     actions:['none','none']});
    buttons.forEach((section,side)=>{
     if(section)connect(target,keys[2+index*2+side],section.page);
    });
   }
  };
  // Puts navigation labels and icons next to the corresponding main-display buttons.
  const screenShortcuts=(elements,items)=>{
   for(const [side,section]of items.entries()){
    if(!section)continue;
    const x=side?72:3;
    if(section.label)elements.push({...text(section.label,x,80,25),fontPixels:14,textAlign:'center'});
    elements.push(icon(section.icon,x+9,section.label?88:83,7,section.color));
   }
  };
  // Makes room for a shortcut below the date and temperature.
  const homeElements=shift=>{
   const elements=structuredClone(ScreenObjects.templates.find(item=>item.id==='calendar-clock-columns').elements);
   const temperature=elements.find(element=>element.source==='studio-system|panel_temperature');
   temperature.fontFamily=fontFamily;
   if(shift){
    const day=elements.find(element=>element.source==='studio-system|date-day');
    day.y=8;
    day.fontBoxHeight=94;
    elements.find(element=>element.source==='studio-system|date-month').y=49;
    temperature.y=63;
   }
   return elements;
  };

  const homePage=page(home,t('Thuis'));
  const secondary=incidentCategories.length?sections.filter(section=>['cover','incidents'].includes(section.kind)):[];
  const menu=sections.filter(section=>!secondary.includes(section));
  const main=[null,null];
  const moduleKeys=slots.length*2;
  if(!secondary.length){
   if(menu.length>moduleKeys)main[1]=menu.pop();
   if(menu.length>moduleKeys)main[0]=menu.pop();
  }
  const overflow=[...menu.splice(moduleKeys-(secondary.length?1:0)),...secondary];
  const menuPage=overflow.length?page('menu-'+id,t('Menu')):null;
  const more=destination=>({label:'',icon:Pages.moreArrow.icon,color:Pages.moreArrow.color,arrow:true,page:destination});
  // Reserve the bottom-left module button for More and bottom-right for Back.
  const navigationButtons=(entries,left,right)=>{
   let entry=0;
   return Array.from({length:moduleKeys},(_,index)=>{
    if(left&&index===moduleKeys-2)return left;
    if(right&&index===moduleKeys-1)return right;
    return entries[entry++];
   });
  };
  if(!secondary.length&&menuPage){
   if(slots.length)overflow.unshift(menu.pop());
   else overflow.unshift(main[0]);
   const onward=more(menuPage.id);
   if(slots.length)menu.push(onward);else main[0]=onward;
  }
  const elements=homeElements(Boolean(main[0]));
  fixed(homePage,'home',elements,main.map(section=>section?.page));
  screenShortcuts(elements,main);
  shortcuts(homePage,secondary.length?navigationButtons(menu,more(menuPage.id)):menu);
  const pages=[homePage,...sections.map(section=>{
   const target=page(section.page,section.name);
   if(section.selected){
    template(target,section.kind,section.settings,section.key);
    target.devices=section.selected;
    target.returnPage=home;
   }else if(section.kind==='incidents'){
    template(target,'incidents',{});
    target.incidentCategories=section.incidentCategories;
   }else if(section.kind==='weather'&&forecast&&build>=190){
    template(target,'weather',{today:'today-full',forecast:Weather.pageSource(forecast),
     radar:radar?Weather.pageSource(radar):null});
   }else if(section.kind==='weather'&&today.length&&build>=128){
    fixed(target,section.kind,today);
   }else if(section.kind==='charger'){
    template(target,'charger',{device:charger.id});
   }else if(section.kind==='energy'&&catalog.gridPower?.gridSource){
    const solar=solarInstallations(catalog);
    template(target,'energy',{...catalog.gridPower,automaticGrid:true,...priceCharges,
     ...(build>=160&&solar.length?{solar}:{}),
     ...(catalog.automaticBattery?{battery:{mode:'auto'}}:{})});
    if(build<Pages.VIEW_HISTORY_BUILD)
     connect(target,Pages.layout(panelLayout).back||2,home);
   }
   return target;
  })];
  const energy=pages.find(item=>item.id==='energy-'+id);
  if(charger&&energy){
   const target=page('charger-'+id,t('Laadpaal'));
   template(target,'charger',{device:charger.id});
   const design=templates.find(item=>item.id===energy.templateId);
   const key=Pages.energyChargerPosition({...panelLayout,pages},energy,design,build);
   if(key)(energy.navigation??={})[key.button]={page:target.id,gesture:key.gesture};
   pages.push(target);
  }
  if(secondary.length){
   const menuId=index=>index?menuPage.id+'-'+index:menuPage.id;
   for(let offset=0,index=0;offset<overflow.length;index++){
    const target=index?page(menuId(index),menuPage.name):menuPage;
    const back={label:t('Terug'),icon:'back',color:'#FFC38D',page:index?menuId(index-1):home};
    const next=overflow.length-offset>=moduleKeys?more(menuId(index+1)):null;
    // One module has only two buttons: use the screen's right key for onward paging.
    const nextOnBar=moduleKeys>2?next:null;
    const nextOnScreen=nextOnBar?null:next;
    const end=offset+moduleKeys-1-Number(Boolean(nextOnBar));
    const elements=homeElements(false);
    fixed(target,'menu-'+index,elements,[null,nextOnScreen?.page]);
    screenShortcuts(elements,[null,nextOnScreen]);
    shortcuts(target,navigationButtons(overflow.slice(offset,end),nextOnBar,back),'menu-'+index+'-');
    pages.push(target);
    offset=end;
   }
  }else if(menuPage){
   const menuPages=overflow.map((section,index)=>{
    const target=index?page(menuPage.id+'-'+index,menuPage.name):menuPage;
    target.name=t('Menu')+' · '+section.name;
    fixed(target,'menu-'+index,[text(section.label,4,14,92),icon(section.icon,37,31,26,section.color),
     text(index<overflow.length-1?t('Volgende'):t('Terug'),4,88,44),text(section.label,52,88,44)],
    [index<overflow.length-1?menuPage.id+'-'+(index+1):home,section.page],
     [index===overflow.length-1&&build>=Pages.TEMPLATE_HOME_BUILD?'back':'none','none']);
    return target;
   });
   pages.push(...menuPages);
  }
  for(const [target,key] of fixedPages){
   template(target,'fixed',{screen:target.screen,modules:[...target.modules]},'fixed-'+key);
  }
  const panel={id,name,room:t('Mijn huis'),...panelLayout,mainColorId:colors('bright-white'),
   deviceSettings:{autoBrightnessEnabled:false},pages,dirty:true,starterVersion:version,initialDeployPending:true,
   ...(homeReturnSeconds!==undefined?{homeReturnSeconds}:{})};
  const panels=previous?
   state.panels.map(item=>item.id===id?panel:item):[...state.panels,panel];
  Pages.normalizeTemplateNames({pageTemplates:templates},{existing:state.pageTemplates||[]});
  return {...state,panels,screens:[...state.screens,...screens],modules:[...state.modules,...modules],
   pageTemplates:[...(state.pageTemplates||[]),...templates]};
 }

 return {create,defaultHomeReturnSeconds,withoutUnused,solarInstallations,weatherSources,needsMigration,firmwareBuild,minimumFirmware,bundledFirmware,version};
});
