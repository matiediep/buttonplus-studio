'use strict';
const {features:designFeatures}=require('../../settings/design-support');
const Conditions=require('../../settings/value-color-scale');
const ColorPalette = require('../../settings/color-palette');

const createSvgRasterizer = require('./SvgRasterizer');
const {viewEncoders} = require('./display-text.cjs');
const {extendedMediaChoice, firstWideImage} = require('./encode-media-map.cjs');
const {compile,compileValidated,displayItem} = require('../StudioCompiler');
const Faces = require('../../settings/button-faces');
const Display = require('../../settings/display-model');
const BackgroundAssets = require('../../settings/background-assets');
const ValueLayouts = require('../../settings/value-layouts');
const Icons = require('../../settings/icon-library');
const Custom = require('../../settings/custom-icons');
const {encodeIcon} = require('../StudioIcons');
const clock = require('./panel-clock');
const SystemValues = require('../../settings/system-values');
const DevicePages = require('../../settings/device-pages');
const StudioLanguage = require('../../settings/studio-language');
const PinPrompt=require('./PinPrompt');
const IncidentPage=require('./IncidentPage');
const {wireForList,lampCardImage} = require('./DeviceList');

function box(element) {
  const layout = Display.mainBox(element);
  if (!layout.width || !layout.height) throw new Error('Een hoofdschermobject staat volledig buiten het scherm.');
  return layout;
}

function rgb(value) { return Buffer.from((value || '#000000').slice(1), 'hex'); }
function record(kind, page, id, bytes) {
  const header = Buffer.from([kind,page,id,0,0,0,0]);
  header.writeUInt32LE(bytes.length, 3);
  return Buffer.concat([header, bytes]);
}

function valueIconBox(box, icon, color, colorScale, valueId, multicolor=false) {
  const width = Display.valueIconWidth(box);
  return {type:'icon',icon,x:box.x,y:box.y,width,height:box.height,size:'auto',color:multicolor?'#FFFFFF':color,
    colorScale:!multicolor && colorScale ? {...colorScale,valueId:colorScale.valueId ?? valueId}:undefined};
}

function labelScale(object, valueId) {
  return object.colorLabel && object.colorScale ?
    {...object.colorScale,valueId:object.colorScale.valueId ?? valueId} : undefined;
}

function smallerFavoriteArtwork(artwork) {
  const edge=DevicePages.FAVORITE_ART_SIZE, source=artwork.edge;
  // RGB565 pixels follow the panel's column order. Scale both axes the same way.
  const images=artwork.images.map(encoded=>{
    const input=Buffer.from(encoded,'base64');
    if(input.length!==source*source*2)return '';
    const output=Buffer.alloc(edge*edge*2);
    for(let x=0;x<edge;x++)for(let y=0;y<edge;y++){
      const from=(Math.floor((x+.5)*source/edge)*source+Math.floor((y+.5)*source/edge))*2;
      output.writeUInt16BE(input.readUInt16BE(from),(x*edge+y)*2);
    }
    return output.toString('base64');
  });
  return {...artwork,edge,images};
}

function compileDesign(...args) {return compileWith(compile,...args);}
function compileSavedDesign(...args) {return compileWith(compileValidated,...args);}

async function compileWith(compileState,state,id,hardware,previousValues=[],readSwitchStates,clockSettings,artwork) {
  const rasterizer=createSvgRasterizer({cacheDirectory:'/userdata/studio-raster-cache'});
  try {
    return await compileWithRasterizer(compileState,state,id,hardware,previousValues,readSwitchStates,clockSettings,rasterizer.render,artwork);
  } catch(error) {
    if(error.code!=='FAVORITE_ART_BUDGET')throw error;
    if(artwork?.edge===DevicePages.FAVORITE_LARGE_ART_SIZE){
      try{
        const result=await compileWithRasterizer(compileState,state,id,hardware,previousValues,readSwitchStates,clockSettings,rasterizer.render,smallerFavoriteArtwork(artwork));
        result.warnings.push('De afbeeldingen bij favorieten zijn verkleind om in het paneelontwerp te passen.');
        return result;
      }catch(error){if(error.code!=='FAVORITE_ART_BUDGET')throw error;}
    }
    const result=await compileWithRasterizer(compileState,state,id,hardware,previousValues,readSwitchStates,clockSettings,rasterizer.render);
    result.warnings.push('Er was onvoldoende ruimte voor de afbeeldingen bij favorieten.');
    return result;
  } finally {
    await rasterizer.close();
  }
}

async function compileWithRasterizer(compileState,state, id, hardware, previousValues, readSwitchStates, clockSettings, raster, artwork) {
  const originalPanel = state.panels.find(p => p.id === id);
  require('../BackupFirmware').check(originalPanel,hardware.info.firmware);
  const panel = originalPanel && DevicePages.applyFixed(state,originalPanel);
  if(panel)state={...state,panels:state.panels.map(item=>item===originalPanel?panel:item)};
  const compiled = compileState(state,id,{});
  const pages = panel.pages.filter(p => p.enabled).map(DevicePages.overviewPage);
  const bars = hardware.info.connectors.filter(c => c.type === 1).sort((a,b)=>a.id-b.id);
  if (bars.length !== panel.count || bars.some((c,i) => c.id < 1 || c.id > DevicePages.MAX_BARS ||
      (panel.barSlots && panel.barSlots[i] !== c.id)))
    throw new Error('De aangesloten knopmodules komen niet overeen met de Studio-indeling.');
  const warnings = new Set();
  const firmwareBuild = Number(/^0\.3\.(\d+)$/.exec(hardware.info.firmware)?.[1]);
  const {encodeButtons,encodeMain}=viewEncoders(firmwareBuild);
  if(panel.pages.length>DevicePages.MAX_PAGES)throw new Error('Gebruik 1 tot 64 pagina’s per paneel.');
  if(panel.pages.length>15 && !(firmwareBuild>=designFeatures.pages64.firmware))
    throw new Error('Voor meer dan 15 pagina’s is paneelfirmware 0.3.384 of nieuwer nodig.');
  /** Preserve compact keys on older panels unless the user specifically requires a bottom label. */
  function compactLabelBelow(position){
    if(position==='top')return false;
    if(firmwareBuild>=designFeatures.buttonLabelPosition.firmware)return true;
    if(position==='bottom')throw new Error('Deze labelpositie vereist paneelfirmware 0.3.372 of nieuwer.');
    warnings.add('Op dit paneel blijven sommige labels boven staan tot je de firmware bijwerkt naar 0.3.372 of nieuwer.');
    return false;
  }
  const extended = hardware.info.connectors.some(connector=>connector.id>3);
  if(extended && !(firmwareBuild>=DevicePages.EXTENDED_BARS_BUILD))
    throw new Error('Voor extra knopmodules is paneelfirmware 0.3.'+DevicePages.EXTENDED_BARS_BUILD+' of nieuwer nodig.');
  const buttonCount = extended ? DevicePages.MAX_BUTTONS : 8;
  const corePageSize = 4 + buttonCount * 7;
  const maskBytes = extended ? 2 : 1;
  const maskWire = mask=>extended ? Buffer.of(mask,mask>>>8) : Buffer.of(mask);
  const shortcutPanel={...panel,barSlots:bars.map(bar=>bar.id)};
  const activeNavigation=(page,button)=>DevicePages.activeNavigationEntry(state,shortcutPanel,page,button);
  const shortcut=(page,button)=>DevicePages.shortcutOptions(state,shortcutPanel,page,button);
  const switchesByPage=pages.map(page=>DevicePages.isSwitch(state,page)?DevicePages.resolve(state,page.templateId):null);
  // The existing parts record swaps all mounted bars, including blank slots, without changing the main display.
  const hasSheets=pages.some(page=>page.buttonSheetOf);
  const hasSwitchPages=hasSheets||switchesByPage.some(Boolean);
  if(hasSheets&&!bars.length)throw new Error('Sluit minstens één knoppenbalk aan om te bladeren.');
  if(hasSwitchPages){
    if(!(firmwareBuild>=DevicePages.SWITCH_BUILD))throw new Error(DevicePages.switchFirmwareError);
    if(switchesByPage.some(template=>template&&!DevicePages.switchFits(template,panel)))throw new Error(DevicePages.SWITCH_COUNT);
  }
  const selectable=DevicePages.navigable(state,panel);
  const pageNumber=page=>pages.indexOf(page)+1;
  const ordinaryRoute=target=>pageNumber(selectable.find(page=>page.id===target));
  function nextPage(page,step){
    const index=selectable.indexOf(page);
    return index<0?0:pageNumber(selectable[(index+step+selectable.length)%selectable.length]);
  }
  function fontFor(object, key='fontFamily', button=false) {
    const fontFamily = object?.[key];
    if (!Display.validFontFamily(fontFamily)) throw new Error('Kies een beschikbaar lettertype.');
    const family=Display.fontFamily({fontFamily},button).id;
    if (family==='inter-tight' && !(firmwareBuild>=Display.INTER_TIGHT_BUILD)) {
      warnings.add(`Voor Inter Tight is paneelfirmware 0.3.${Display.INTER_TIGHT_BUILD} of nieuwer nodig. Dit paneel gebruikt Inter.`);
      return 'inter';
    }
    return family;
  }
  // Resolve both label and content fonts against the small display defaults.
  function buttonFont(object,key) {
    return fontFor(object,key,true);
  }
  const hasDimmerIcons = firmwareBuild >= 88;
  const legacyDimmerIcons = {'brightness-up':'sun','dimmer-down':'brightness-down'};
  const customSlots = new Map();
  function wireIcon(icon) {
    const bundled = Icons.get(icon);
    if (bundled?.legacyId) {
      if (!bundled.svgOnly && firmwareBuild >= bundled.minFirmware) return bundled.id;
      icon = bundled.legacyId;
    }
    if (Custom.idPattern.test(icon)) {
      if (Custom.isColored(Icons.get(icon)?.svg) && !(firmwareBuild >= Custom.COLOR_BUILD))
        throw new Error('Voor gekleurde SVG-iconen, verlopen en SVG-tekst is paneelfirmware 0.3.125 of nieuwer nodig.');
      if (hardware.customIconsAvailable===false) throw new Error('Deze paneelfirmware ondersteunt nog geen eigen iconen.');
      if (!(firmwareBuild >= Custom.MIN_BUILD)) throw new Error('Voor eigen iconen is paneelfirmware 0.3.111 of nieuwer nodig.');
      if (!customSlots.has(icon)) {
        if (customSlots.size >= Custom.MAX_PANEL) throw new Error('Gebruik maximaal 16 eigen iconen per paneelontwerp.');
        const item = Icons.get(icon);
        if (!item) throw new Error('Een eigen icoon ontbreekt. Synchroniseer de iconen vanaf het paneel.');
        if (firmwareBuild < Custom.LARGE_ICON_BUILD && Buffer.byteLength(item.svg) > Custom.LEGACY_MAX_BYTES)
          throw new Error('Voor eigen iconen groter dan 4 KiB is paneelfirmware 0.3.112 of nieuwer nodig.');
        customSlots.set(icon,Custom.FIRST_SLOT+customSlots.size);
      }
      return customSlots.get(icon);
    }
    const minimum = Icons.get(icon)?.minFirmware;
    if (minimum && icon.startsWith('weather-') && !(firmwareBuild >= minimum))
      throw new Error(`Voor dit gekleurde weericoon is paneelfirmware 0.3.${minimum} of nieuwer nodig.`);
    // The separately released Wi-Fi build 0.3.98 predates the interior icon catalogue.
    if (minimum === 97 && (!(firmwareBuild >= minimum) || firmwareBuild === 98))
      throw new Error('Voor de nieuwe lamp-, meubel- en kamericonen is paneelfirmware 0.3.99 of nieuwer nodig.');
    if (minimum && !(firmwareBuild >= minimum))
      throw new Error(`Voor dit icoon is paneelfirmware 0.3.${minimum} of nieuwer nodig.`);
    if (isMulticolor(icon) && !(firmwareBuild >= 73))
      throw new Error('Voor meerkleurige iconen is paneelfirmware 0.3.73 of nieuwer nodig.');
    return hasDimmerIcons ? icon : legacyDimmerIcons[icon] ?? icon;
  }
  function isMulticolor(icon) {
    if (typeof icon === 'number') return [...customSlots].some(([id,slot]) => slot === icon && Icons.isMulticolor(id));
    return Icons.isMulticolor(icon);
  }
  function requireHoldFirmware(buttons) {
    if (buttons?.longpressActions?.some(action=>action!=='none') && !(firmwareBuild >= 80))
      throw new Error('Voor lang indrukken is paneelfirmware 0.3.80 of nieuwer nodig.');
    if (buttons?.holdSteps?.some(step=>step!==null) && !(firmwareBuild >= 80))
      throw new Error('Voor herhaalde stappen bij vasthouden is paneelfirmware 0.3.80 of nieuwer nodig.');
  }
  // Old decoders must never receive the extended text length.
  function fitFor(element,key='textFit') {
    const fit=element?.[key];
    if(fit && !(firmwareBuild>=designFeatures.textFit.firmware))throw new Error('Voor tekst passend maken is paneelfirmware 0.3.350 of nieuwer nodig.');
    return fit;
  }
  function textIconFor(element) {
    if (element.type!=='text' || !element.textIcon) return undefined;
    if (firmwareBuild<71) throw new Error('Voor een icoon naast tekst is paneelfirmware 0.3.71 of nieuwer nodig.');
    return {icon:wireIcon(element.textIcon),position:element.textIconPosition||'before',color:ColorPalette.fieldColor(state,element,'iconColor')};
  }
  // Non-centred text requires the extended size or font field.
  function verticalAlignment(object) {
    if (!object.verticalAlign || object.verticalAlign==='middle') return undefined;
    if (!(firmwareBuild>=designFeatures.verticalAlign.firmware))
      throw new Error('Voor verticale tekstuitlijning is paneelfirmware 0.3.387 of nieuwer nodig.');
    return object.verticalAlign;
  }
  function textAlignment(object, defaultAlign, minimumBuild=67) {
    const value = object.textAlign;
    if (value && value !== defaultAlign && firmwareBuild < minimumBuild) {
      throw new Error(`Voor deze tekstuitlijning is paneelfirmware 0.3.${minimumBuild} of nieuwer nodig.`);
    }
    return value;
  }
  const values = [];
  const byBinding = new Map(), used = new Set();
  const wideDeviceLists=firmwareBuild>=DevicePages.WIDE_DEVICE_LIST_BUILD;
  let nextFixedValue=1, nextDeviceValue=256;
  const reserved = new Set(previousValues.map(value => value.id));
  const previousIds = new Map(previousValues.map(({id:valueId,source,panelLocal,panelTemperatureOffset,...format}) =>
    [JSON.stringify([source,format]), valueId]));
  function binding(source, format, explicitId) {
    const key = JSON.stringify([source, format]);
    if (byBinding.has(key) && !explicitId) return byBinding.get(key);
    if (typeof source !== 'string' || !source.includes('|')) throw new Error('Selecteer een gegevensbron voor het object.');
    const wide = wideDeviceLists && format.devicePage;
    const previousId = previousIds.get(key);
    const reuse = previousId && (wide ? previousId>=256 : previousId<=255);
    if (explicitId !== undefined && (!Number.isInteger(explicitId) || explicitId < 1 || explicitId > 255))
      throw new Error('Gebruik een waarde-ID van 1–255.');
    let valueId = explicitId || (reuse ? previousId : undefined);
    if(!valueId){
      valueId = wide ? nextDeviceValue : nextFixedValue;
      while(used.has(valueId)||reserved.has(valueId))++valueId;
      if(wide)nextDeviceValue=valueId+1;else nextFixedValue=valueId+1;
    }
    if (valueId > (wide ? 0xffff : 255) || (used.has(valueId) && byBinding.get(key) !== valueId))
      throw new Error('Te veel of dubbele native waarde-ID’s.');
    if (!used.has(valueId)){
      used.add(valueId);
      values.push({id:valueId,source,...format});
    }
    byBinding.set(key,valueId);
    return valueId;
  }
  const core = Buffer.alloc(5 + corePageSize * pages.length);
  core.set([extended?2:1,pages.length,255,255,255]);
  const mainConnectors = hardware.info.connectors.filter(Display.isMainDisplay);
  const rgbMainConnectors = mainConnectors.filter(connector=>connector.type===2);
  const rgbButtonMask = [...bars,...rgbMainConnectors]
    .reduce((mask,connector)=>mask|(3 << (2*connector.id)),0);
  if (mainConnectors.some(connector=>connector.type===3) && !(firmwareBuild>=236))
    throw new Error('Het V1-hoofdscherm vereist paneelfirmware 0.3.236 of nieuwer.');
  const partMasks=hasSwitchPages&&switchesByPage.map((template,index)=>{
    if(pages[index].buttonSheetOf)return bars.reduce((mask,bar)=>mask|(1<<bar.id),0);
    if(!template)return DevicePages.pageKind(state,pages[index])==='fixed'?0:0x80;
    const screenMask=template.screen?mainConnectors.reduce((mask,connector)=>mask|(1<<connector.id),0):0;
    const mask=bars.reduce((mask,connector,slot)=>template.modules[slot]?mask|(1<<connector.id):mask,screenMask);
    if(!mask)throw new Error('Kies een onderdeel dat fysiek op dit paneel is aangesloten.');
    return mask;
  });
  const alternateViews = new Map();
  const contextButtons = {};
  const gestures = DevicePages.navigationGestures;
  const screenRouteCount = buttonCount * gestures.length;
  const Weather = require('../../settings/weather-templates');
  const Waste = require('../../settings/waste-templates');
  /** Routes 250 and above are reserved. Parts 58..64 use the gap after alternate 100. */
  function partsRoute(number) { return number>57 ? number+43 : 0xc0+number; }
  const backRoute = 0x80, homeRoute = 0xfe, baseRoute = 0xff;
  const homeShortcut = firmwareBuild >= DevicePages.TEMPLATE_HOME_BUILD;
  const viewHistory = firmwareBuild >= DevicePages.VIEW_HISTORY_BUILD;
  const weatherViews = new Map();
  const detailViews = new Map();
  const scheduleViews = new Map();
  const wasteOverflows = new Map();
  const templateScreenBackgrounds = new Map();
  const weatherPanel = {...panel,barSlots:bars.map(connector=>connector.id)};
  const displayScreens = [...state.screens];
  const displayPages = pages.map(page=>{
    const template = DevicePages.resolve(state,page.templateId);
    if(template?.kind==='waste'){
      if(!(firmwareBuild>=Waste.minimumFirmware))
        throw new Error('Afvalbeheer vereist paneelfirmware 0.3.329 of nieuwer.');
      const translate=key=>StudioLanguage.text(key,clockSettings?.langCode);
      let id='@waste-'+displayScreens.length;
      while(displayScreens.some(screen=>screen.id===id))id+='-';
      let overflow=id+'-more';
      while(displayScreens.some(screen=>screen.id===overflow))overflow+='-';
      const look=DevicePages.templateStyle(template,state);
      displayScreens.push({id,name:template.name,elements:Waste.elements(template,translate,0,look)},
        {id:overflow,name:template.name,elements:Waste.elements(template,translate,1,look)});
      templateScreenBackgrounds.set(id,look.background);
      templateScreenBackgrounds.set(overflow,look.background);
      const back=DevicePages.layout(weatherPanel).back||2;
      const next=back-1;
      wasteOverflows.set(page.id,{id:overflow,button:next});

      scheduleViews.set(page.id,[{button:back,gesture:'click',
        icon:look.backIcon||'back',color:'#FFC38D',back:true},
        {button:next,gesture:'click',icon:look.moreIcon||'next',color:look.off,label:translate('Meer…'),overflowSource:Waste.overflowSource(template)}]);
      return {...page,screen:id};
    }
    if(template?.kind==='car'){
      if(!viewHistory||!mainConnectors.some(connector=>connector.id===0))
        throw Error('Auto vereist een hoofdscherm en paneelfirmware 0.3.197 of nieuwer.');
      const look=DevicePages.templateStyle(template,state);
      const keys=DevicePages.car.keys(weatherPanel,template);
      const translate=key=>StudioLanguage.text(key,clockSettings?.langCode);
      // Reuse the local view stack so Back first returns to the vehicle.
      const screen=detail=>{
        let id='@car-'+displayScreens.length;
        while(displayScreens.some(s=>s.id===id))id+='-';
        displayScreens.push({id,name:page.name,elements:DevicePages.car.elements({...template,name:page.name},translate,detail,look,weatherPanel)});
        templateScreenBackgrounds.set(id,look.background);
        return id;
      };
      const overview=screen(false);
      for(const key of keys)if(!key.back)key.buttonCaption=translate(key.name);
      detailViews.set(page.id,{overview,charge:DevicePages.car.detail(template)?screen(true):undefined,keys,ledColor:look.on});
      return {...page,screen:overview};
    }
    if(template?.kind==='charger'){
      if(!(firmwareBuild>=DevicePages.CHARGER_BUILD))
        throw new Error('Voor de laadpaalpagina is paneelfirmware 0.3.197 of nieuwer nodig.');
      const translate=key=>StudioLanguage.text(key,clockSettings?.langCode);
      const keys=DevicePages.chargerKeys(weatherPanel,template).map(key=>({...key,label:DevicePages.fitChargerLabel(translate(key.name))}));
      let id='@charger-'+displayScreens.length;
      while(displayScreens.some(screen=>screen.id===id))id+='-';
      const look=DevicePages.templateStyle(template,state);
      displayScreens.push({id,name:template.name,elements:DevicePages.chargerElements(template,translate,keys,look)});
      templateScreenBackgrounds.set(id,look.background);
      scheduleViews.set(page.id,keys);
      return {...page,screen:id};
    }
    if(template?.kind==='energy'){
      const labels={
        en:{Energie:'Energy',Netafname:'Grid import',Teruglevering:'Grid export',Zonnepanelen:'Solar panels',
          'Opwek nu':'Current output','Opwek vandaag':'Generated today',Terug:'Back',Overzicht:'Overview',
          'Accu’s':'Batteries','Accu laden':'Battery charging','Accu ontladen':'Battery discharging',
          Marktprijs:'Market price',Consumentenprijs:'Consumer price',Vandaag:'Today',Morgen:'Tomorrow','Dubbeldruk € voor morgen':'Double-press € for tomorrow','Druk € voor vandaag':'Press € for today',Accuniveau:'Battery level',Accu:'Battery',Net:'Grid',Huis:'Home',Laden:'Charging',Ontladen:'Discharging','Stand-by':'Standby'},
        fr:{Energie:'Énergie',Netafname:'Prélèvement réseau',Teruglevering:'Injection réseau',Zonnepanelen:'Panneaux solaires',
          'Opwek nu':'Production actuelle','Opwek vandaag':'Production du jour',Terug:'Retour',Overzicht:'Vue d’ensemble',
          'Accu’s':'Batteries','Accu laden':'Charge batteries','Accu ontladen':'Décharge batteries',
          Marktprijs:'Prix du marché',Consumentenprijs:'Prix consommateur',Vandaag:'Aujourd’hui',Morgen:'Demain','Dubbeldruk € voor morgen':'Double-appui € pour demain','Druk € voor vandaag':'Appuyer sur € pour aujourd’hui',Accuniveau:'Niveau de batterie',Accu:'Batterie',Net:'Réseau',Huis:'Maison',Laden:'En charge',Ontladen:'En décharge','Stand-by':'En veille'},
      }[clockSettings?.langCode];
      const translate=key=>labels?.[key]||StudioLanguage.text(key,clockSettings?.langCode);
      const look=DevicePages.templateStyle(template,state);
      const details=DevicePages.energyDetailViews(template,hardware.energyPrices===false?0:firmwareBuild);
      const chargerLink=DevicePages.energyChargerLink(state,weatherPanel,page);
      const energyKeys=DevicePages.energyKeys(weatherPanel,page,look,details,viewHistory,homeShortcut,chargerLink,state);
      if(chargerLink)energyKeys.push(DevicePages.energyChargerKey(chargerLink,look));
      const keys=energyKeys.map(key=>({...key,label:translate(key.name)}));
      const createScreen=view=>{
        let id='@energy-'+displayScreens.length;
        while(displayScreens.some(screen=>screen.id===id))id+='-';
        displayScreens.push({id,name:template.name,elements:DevicePages.energyElements(template,translate,view,look,weatherPanel,page,keys,firmwareBuild,hardware.energyCharger,true)});
        templateScreenBackgrounds.set(id,look.background);
        return id;
      };
      const overview=createScreen('overview');
      if(details.some(view=>!DevicePages.isPriceView(view)||keys.some(key=>key.view===view))){
        if(!(firmwareBuild>=156))throw new Error('Voor energiedetails is paneelfirmware 0.3.156 of nieuwer nodig.');
        if(!keys.some(key=>key.view))throw new Error('Maak een paneelknop vrij voor de energiedetails.');
      }
      const screens=Object.fromEntries(details.filter(view=>keys.some(key=>key.view===view)).map(view=>[view,createScreen(view)]));
      detailViews.set(page.id,{overview,...screens,keys,ledColor:look.energyFaces.titleIcon.color});
      return {...page,screen:overview};
    }
    if(template?.kind!=='weather')return page;
    if(firmwareBuild<190)throw new Error('Voor een weerpagina is paneelfirmware 0.3.190 of nieuwer nodig.');
    let view = weatherViews.get(template.id);
    if(!view){
      const look = DevicePages.templateStyle(template,state);
      const tabs = Object.fromEntries(Weather.pageViews(template).map(tab=>{
        let id = '@weather-'+displayScreens.length;
        while(displayScreens.some(screen=>screen.id===id))id+='-';
        displayScreens.push({id,name:template.name,elements:Weather.pageElements(template,tab.id,clockSettings,look)});
        templateScreenBackgrounds.set(id,look.background);
        return [tab.id,id];
      }));
      view = {tabs,look,primary:Object.keys(tabs)[0],keys:Weather.pageKeys(weatherPanel,template)};
      weatherViews.set(template.id,view);
    }
    return {...page,screen:view.tabs[view.primary]};
  });
  function alternate(target, buttons) {
    const key=Faces.screenAction(target,buttons?'screen':'current');
    if (!alternateViews.has(key)) {
      if(alternateViews.size===100)throw new Error('Gebruik maximaal 100 alternatieve hoofdschermweergaven per paneel.');
      const slot=alternateViews.size+1;
      alternateViews.set(key,{target,slot});
      if(buttons)contextButtons[slot]=buttons;
    }
    return alternateViews.get(key).slot;
  }
  function screenActions(page) {
    const routes = Buffer.alloc(screenRouteCount);
    const sourceMask=page.buttonSheetOf||DevicePages.isSwitch(state,page)?partMasks[pageNumber(page)-1]:0;
    const hasPart=connector=>!sourceMask||Boolean(sourceMask&(1<<connector));
    const linkedBackButtons = [];
    const fixedPage = homeShortcut&&DevicePages.pageKind(state,page)==='fixed';
    const add = (buttons, connector) => {
      for (const {side,gesture,target,value} of Faces.screenActions(buttons)) {
        if (!(firmwareBuild >= 156))
          throw new Error('Voor Hoofdscherm tijdelijk tonen is paneelfirmware 0.3.156 of nieuwer nodig.');
        const button = connector.id * 2 + side;
        if(button<2&&gesture==='click'&&page.mainSheets?.length&&!page.mainSheetsPaused)continue;
        const screen=displayScreens.find(screen=>screen.id===target);
        const useScreenButtons=Faces.usesScreenButtons(value,screen);
        if(useScreenButtons && firmwareBuild<163)
          throw new Error('Voor wisselende zijknopacties is paneelfirmware 0.3.163 of nieuwer nodig.');
        const baseView=!useScreenButtons && firmwareBuild>=DevicePages.SIBLING_VIEW_BUILD && target===page.screen;
        const contextual=useScreenButtons ? screen.mainButtons ?? {actions:['none','none']} : undefined;
        routes[button * 4 + gestures.indexOf(gesture)] = baseView ? baseRoute : alternate(target,contextual);
      }
      for (const side of [0,1]) for (const [index,gesture] of gestures.entries()) {
        const button=connector.id*2+side;
        if(button<2&&gesture==='click'&&page.mainSheets?.length&&!page.mainSheetsPaused)continue;
        const action=Faces.action(buttons,side,gesture);
        // Existing starter menus identify Back by its icon and a single-click page link.
        if(fixedPage&&gesture==='click'&&Faces.action(buttons,side,'double')==='none'&&
           activeNavigation(page,button+1)?.gesture==='click'&&(action==='back'||Icons.buttonIcon(buttons,side,false)==='back'))
          linkedBackButtons.push(button+1);
        const replacement=DevicePages.switchTarget(state,shortcutPanel,page,button+1,gesture,action);
        if(replacement){
          routes[button*4+index]=partsRoute(pageNumber(replacement));
          continue;
        }
        if(action==='back'){
          if(firmwareBuild<190)throw new Error('Voor Terug naar herkomstpagina is paneelfirmware 0.3.190 of nieuwer nodig.');
          routes[button*4+index]=backRoute;
          continue;
        }
        if(firmwareBuild<160)continue;
        const deferredByMap=gesture==='click'&&activeNavigation(page,button+1);
        const step=action==='next'?1:action==='previous'?-1:0;
        if(hasSwitchPages&&step&&(deferredByMap||gesture!=='click'||Faces.defersNavigation(buttons,side))){
          routes[button*4+index]=step===1?0xfb:0xfa;
          continue;
        }
        const destination=deferredByMap&&step?nextPage(page,step):ordinaryRoute(Faces.pageTarget(action));
        if(destination&&(!DevicePages.isSwitch(state,page)||DevicePages.switchConnection(state,page,pages[destination-1])))
          routes[button*4+index]=DevicePages.isSwitch(state,page)?partsRoute(destination):0x80|destination;
      }
    };
    const main = state.screens.find(screen=>screen.id===page.screen);
    for (const connector of mainConnectors) if(hasPart(connector.id))add(main?.mainButtons,connector);
    for (const [slot,connector] of bars.entries())
      if(hasPart(connector.id))add(state.modules.find(module=>module.id===page.modules[slot]),connector);
    const weather = weatherViews.get(page.templateId);
    if(weather)for(const {id,button,gesture} of weather.keys){
      if(button<=2&&!mainConnectors.some(connector=>connector.id===0))continue;
      const index=(button-1)*4+gestures.indexOf(gesture);
      routes[index]=id==='back'?backRoute:id===weather.primary&&viewHistory?baseRoute:alternate(weather.tabs[id]);
    }
    const energy=detailViews.get(page.id);
    if(energy)for(const key of energy.keys.filter(key=>key.view))
      routes[(key.button-1)*4+gestures.indexOf(key.gesture)]=
        key.view==='overview'&&firmwareBuild>=DevicePages.SCREEN_LED_BUILD?baseRoute:alternate(energy[key.view]);
    const connections=Object.keys(page.navigation||{}).filter(button=>activeNavigation(page,button));
    if(connections.length&&!(firmwareBuild>=160))
      throw new Error('Voor paginakoppelingen is paneelfirmware 0.3.160 of nieuwer nodig.');
    for(const button of connections) {
      const connector=(Number(button)-1)>>1;
      if(!mainConnectors.some(item=>item.id===connector)&&!bars.some(item=>item.id===connector))continue;
      if(!hasPart(connector)&&!(firmwareBuild>=DevicePages.SWITCH_LINKS_BUILD))
        throw new Error('Voor koppelingen op behouden onderdelen is paneelfirmware 0.3.213 of nieuwer nodig.');
      const link=activeNavigation(page,button);
      if(link.templateButton&&DevicePages.listFor(state,page)&&!(firmwareBuild>=DevicePages.LIST_SHORTCUT_BUILD))
        throw new Error('Voor sjabloonknoppen op apparaatoverzichten is paneelfirmware 0.3.219 of nieuwer nodig.');
      const target=pages.find(candidate=>candidate.id===link.page);
      const destination=pageNumber(target);
      if(destination){
        routes[(Number(button)-1)*4+gestures.indexOf(link.gesture)]=
          DevicePages.switchConnection(state,page,target)?partsRoute(destination):0x80|destination;
      }
    }
    const overflow=wasteOverflows.get(page.id);
    if(overflow)routes[(overflow.button-1)*gestures.length]=alternate(overflow.id);
    const charger=scheduleViews.has(page.id);
    const historyBack=(energy?.keys||scheduleViews.get(page.id))?.find(key=>key.back);
    const backLink=historyBack&&activeNavigation(page,historyBack.button);
    if(historyBack&&(!charger||backLink?.gesture!=='click'))routes[(historyBack.button-1)*4+(historyBack.gesture==='double'?1:0)]=backRoute;
    if(homeShortcut){
      const backButtons=[];
      if(DevicePages.listFor(state,page))backButtons.push(DevicePages.layout(weatherPanel).back);
      if(historyBack&&historyBack.gesture!=='double'&&backLink?.gesture!=='double')
        backButtons.push(historyBack.button);
      // Explicit weather gestures take precedence over the implicit shortcut home.
      for(const key of weather?.keys||[]){
        if(key.id!=='back'||key.button<=2&&!mainConnectors.some(connector=>connector.id===0))continue;
        const index=(key.button-1)*gestures.length+gestures.indexOf('double');
        if(!routes[index]&&!DevicePages.resolve(state,page.templateId)?.weatherActions?.[key.button+'-double'])routes[index]=homeRoute;
      }
      if(fixedPage)for(let offset=0;offset<screenRouteCount;offset+=gestures.length){
        if(routes.subarray(offset,offset+gestures.length).includes(backRoute))
          backButtons.push(offset/gestures.length+1);
      }
      for(const button of backButtons)
        if(button)routes[(button-1)*gestures.length+gestures.indexOf('double')]=homeRoute;
      for(const button of linkedBackButtons){
        const index=(button-1)*gestures.length+gestures.indexOf('double');
        if(!routes[index])routes[index]=homeRoute;
      }
    }
    if(hasSheets&&DevicePages.pageKind(state,page)==='fixed'){
      const button=bars.at(-1).id*2+1;
      const sheets=DevicePages.buttonSheets(shortcutPanel,page);
      if(sheets.length>1){
        const face=shortcut(page,button);
        if(!DevicePages.shortcutSlot(state,shortcutPanel,page,button)||page.navigation?.[button])
          throw new Error('Maak de knop linksonder vrij om te bladeren.');
        const destination=pageNumber(pages.find(item=>item.id===face.page));
        if(!destination)throw new Error('Ongeldig knopblad.');
        routes[(button-1)*gestures.length]=partsRoute(destination);
      }
    }
    let selectedScreenLeds = 0;
    const viewKeys = weather?.keys.filter(key=>key.id!=='back') ?? energy?.keys.filter(key=>key.view) ?? [];
    if (firmwareBuild >= DevicePages.SCREEN_LED_BUILD) for (const {button,gesture} of viewKeys) {
      const target = routes[(button-1)*gestures.length+gestures.indexOf(gesture)];
      const bit = 1 << (button-1);
      if ((rgbButtonMask & bit) && (target === baseRoute || (target > 0 && target <= 100)))
        selectedScreenLeds |= bit;
    }
    const cancelLED=scheduleViews.get(page.id)?.find(key=>key.cancel);
    if(cancelLED&&firmwareBuild>=DevicePages.LIVE_SCREEN_LED_BUILD&&rgbMainConnectors.some(connector=>connector.id===0)){
      const leds=Buffer.alloc(buttonCount*5);
      const template=DevicePages.resolve(state,page.templateId);
      const source=template.device+'|'+DevicePages.chargerForcedCapability;
      const offset=(cancelLED.button-1)*5;
      leds.writeUInt16LE(binding(source,{raw:true}),offset);
      rgb(cancelLED.ledColor).copy(leds,offset+2);
      return Buffer.concat([routes,maskWire(selectedScreenLeds),leds]);
    }
    return selectedScreenLeds ? Buffer.concat([routes,maskWire(selectedScreenLeds)]) : routes;
  }
  // Share the existing alternate encoder, without duplicating bars or creating navigable pages.
  const sheetSlots=[],sheetEnds=[];
  for(const page of pages){
    if(page.mainSheets?.length&&!page.mainSheetsPaused){
      if(!(firmwareBuild>=designFeatures.mainSheets.firmware))
        throw new Error('Meerdere hoofdschermen vereisen paneelfirmware 0.3.404 of nieuwer.');
      if(!mainConnectors.some(c=>c.id===0))throw new Error('Sluit een hoofdscherm aan.');
      for(const id of page.mainSheets)sheetSlots.push(alternate(id));
      if(sheetSlots.length>100)throw new Error('Gebruik maximaal 100 alternatieve hoofdschermweergaven per paneel.');
    }
    sheetEnds.push(sheetSlots.length);
  }
  const routes = pages.map(screenActions);
  const localPageRoutes = routes.some(route=>route.subarray(0,screenRouteCount).some(target=>target>100));
  const alternateTargets=new Set([...alternateViews.values()].map(view=>view.target));
  const alternates=[...alternateTargets].map(id=>displayScreens.find(screen=>screen.id===id));
  const displayState={...state,screens:displayScreens};
  const entries = Display.displayEntries(displayState,{...panel,pages:displayPages},alternates,e=>ColorPalette.fieldColor(state,e,'color','#27343C'));
  const alternateObjects = new Map(alternates.map(screen=>[screen.id,[]]));
  const shared = [];
  const locals = pages.map(() => []);
  const assets = [];
  const background = '#000000';
  const buttonBackground = firmwareBuild >= 184 ? background : '#080C10';
  const imagesByPage = Array.from({length: pages.length + 1}, () => new Map());
  const mainImages = [];
  const wideMainImages = firmwareBuild >= 210;
  async function image(page, svg, width, height, matte = background, raw) {
    const images = imagesByPage[page];
    const key = JSON.stringify([raw?.id??svg,width,height,matte,!!raw]);
    if (!images.has(key)) {
      const extended = !page && wideMainImages && images.size >= 32;
      if (images.size >= 32 && !extended) throw new Error(page ?
        'Gebruik maximaal 32 verschillende knopschermbeelden per pagina.' :
        'Gebruik paneelfirmware 0.3.210 of nieuwer voor meer dan 32 hoofdschermbeelden.');
      const bitmap = raw?Buffer.from(BackgroundAssets.wire(raw)):await raster(svg,width,height,matte);
      const id = extended ? firstWideImage + mainImages.length : 128 + images.size;
      if (extended) mainImages.push(bitmap);
      else assets.push(record(4,page,id,bitmap));
      images.set(key,id);
    }
    return images.get(key);
  }
  async function mediaChoices(media,layout,page=0) {
    if (!Array.isArray(media.options)) return {options:media.options, fallback:media.fallback};
    async function choice(entry) {
      if (!entry || entry.hidden || entry.mode === 'text') return entry;
      const {colorId,color,...fields} = entry;
      if((media.energyArrow||media.chargerPlanIcon||media.wasteArtwork)&&fields.svg){
        const {svg,...choice}=fields;
        return {...choice,imageId:await image(page,svg,layout.width,layout.height,media.matte)};
      }
      const tint=colorId ? ColorPalette.resolve(state,colorId) : color;
      if (Icons.get(fields.icon)?.raster) {
        if (!(firmwareBuild >= 72)) throw new Error('Voor gekleurde icoonregels is paneelfirmware 0.3.72 of nieuwer nodig.');
        const {icon,...rule}=fields;
        const size=Math.min(48,layout.width,layout.height);
        return {...rule,imageId:await image(page,Icons.svg(icon,tint||'#FFFFFF',size),size,size)};
      }
      if (fields.icon) fields.icon = wireIcon(fields.icon);
      if (isMulticolor(fields.icon)) return fields;
      return {...fields,color:tint};
    }
    const options=[];
    for(const entry of media.options)options.push(await choice(entry));
    const fallback=await choice(media.fallback);
    if ((!options.length || [fallback,...options].some(extendedMediaChoice)) && !(firmwareBuild >= 72))
      throw new Error('Voor tekst, verborgen regels of eigen kleuren per waarde is paneelfirmware 0.3.72 of nieuwer nodig.');
    return {options,fallback};
  }
  /** Compile a free reading to a selector for color/icon and an optional text binding. */
  async function dynamicReading(element,reading,format,page){
    const {source,dynamicStyle:style}=element;
    const {mode,show,rules}=style;
    const comparison=mode==='comparisons'?{numeric:style.numeric}:{};
    const condition=({value,op,to})=>mode==='comparisons'?{value,op,to}:{value};
    const withIcon=show!=='text'&&(show==='icon'||element.valueIcon||rules.some(r=>r.icon));
    const withColor=show!=='icon'&&rules.some(r=>r.colorId||r.color);
    const selectorId=withIcon||withColor?binding(source,{item:{hideUnit:true},
      dynamic:{mode,...comparison,selector:true,rules:rules.map(condition)}},show==='icon'?element.valueId:undefined):undefined;
    const {x,y,width,height,color}=reading;
    const objects=[];
    const tint=rule=>ColorPalette.fieldColor(state,rule,'color',color);
    if(withIcon){
      const position=element.valueIconPosition||'before';
      const box={x,y,width,height};
      if(show==='both'){
        const vertical=['above','below'].includes(position);
        const extent=vertical?Display.valueIconStackSize(box,position):Math.min(width-1,Display.valueIconWidth(box));
        if(!extent)throw new Error('Ongeldige weergaveregel.');
        if(vertical){
          box.height=extent;reading.height-=extent;
          if(position==='above')reading.y+=extent;else box.y+=reading.height;
        }else{
          box.width=extent;reading.width-=extent;
          if(position==='before')reading.x+=extent;else box.x+=reading.width;
        }
      }
      const choice=rule=>{
        const icon=rule.icon||element.valueIcon;
        return icon?{icon,color:tint(rule)}:{hidden:true};
      };
      const media={options:rules.map((r,i)=>({...choice(r),value:String(i)})),fallback:choice({})};
      objects.push({...box,type:'mediaMap',valueId:selectorId,size:'auto',color,...await mediaChoices(media,box,page)});
    }
    if(show!=='icon'){
      const dynamic={mode,...comparison,...(!selectorId?{remember:true}:{}),rules:rules.map(r=>({...condition(r),text:r.text}))};
      reading.valueId=binding(source,{...format,dynamic},element.valueId);
      reading.colorScale=withColor?{valueId:selectorId,matches:rules.map((r,i)=>({value:String(i),color:tint(r)}))}:undefined;
      objects.push(reading);
    }
    return objects;
  }
  const labelColor = ColorPalette.fieldColor(state,panel,'mainColor','#FFD35F');
  const valueFormat = item => Object.fromEntries(['device','capability','valueFormat','unit','hideUnit','rounding'].map(key=>[key,item[key]]));
  for (const {element:e, page, screenId} of entries) {
    const font = Display.fontPixels(e);
    const selected = e.nativeMedia;
    const layout = box(e);
    const output = screenId !== undefined ? alternateObjects.get(screenId) : page ? locals[page-1] : shared;
    const insert = obj => output.push({...obj, id:output.length+1,
      ...(page || screenId !== undefined ? {} : {showOnPages:pages.map((_entry,i)=>i+1)})});
    const textColor = ColorPalette.fieldColor(state,e);
    const color = e.type === 'text' ? textColor : ColorPalette.fieldColor(state,e,'iconColor',textColor);
    const colorScale = ColorPalette.scaleColors(state,e.colorScale);
    if(e.meter?.style==='level-fill'){
      const item=displayItem(state,{...e,type:'value',valueFormat:'battery-percent',showUnit:false},page);
      const valueId=binding(e.source,{item:valueFormat(item)});
      insert({...layout,type:'rainChart',chartStyle:'level-fill',valueId,size:'auto',color:textColor,colorScale});
      continue;
    }
    if(e.trendChart){
      if(!(firmwareBuild>=130))throw new Error('Voor een trendgrafiek is paneelfirmware 0.3.130 of nieuwer nodig.');
      insert({...layout,type:'rainChart',valueId:binding(e.source,{trendChart:true}),size:'auto',color:textColor});
      continue;
    }
    if(e.rainChart){
      const range=e.chartStyle==='range';
      if(!(firmwareBuild>=(range?159:130)))throw new Error(range?'Voor temperatuurbereiken is paneelfirmware 0.3.159 of nieuwer nodig.':'Voor de regengrafiek is paneelfirmware 0.3.130 of nieuwer nodig.');
      insert({...layout,type:'rainChart',chartStyle:e.chartStyle,valueId:binding(e.source,e.chartStyle==='day-bars'?{dayBars:true}:{raw:true}),size:'auto',color:textColor});
      continue;
    }
    if (e.type === 'image') {
      const imageId = await image(0,BackgroundAssets.imageSvg(state,e),layout.width,layout.height,e.matte??background,e.raster);
      insert({...layout,type:'image',imageId,size:'auto',color:'#FFFFFF'});
      continue;
    }
    if (selected || e.type === 'mediaMap') {
      const media = selected || e;
      const alignedText=(['center','left','right'].includes(e.textAlign)||['top','bottom'].includes(e.verticalAlign))&&!media.weather&&!media.meter&&
        [...media.options,media.fallback].every(choice=>choice.hidden||choice.mode==='text');
      const ring=firmwareBuild>=380 && media.meter?.style==='ring';
      const position=firmwareBuild>=162 && media.meter?.style==='target-marker';
      const valueMedia=ValueLayouts.bindingMedia(media,alignedText);
      if(position||ring)valueMedia.position=true;
      const valueId = binding(media.source || e.source, {
        ...(media.chargerPlanIcon?{item:{valueFormat:e.valueFormat,hideUnit:true}}:{raw:true}),
        ...(media.weather?{weather:true}:{}),...(valueMedia?{valueMedia}:{})
      }, media.valueId ?? e.valueId);
      if(alignedText){
        insert({...layout,type:'text',text:'—',valueId,size:font,color,fontFamily:fontFor(e),textAlign:e.textAlign||'center',verticalAlign:verticalAlignment(e)});
        continue;
      }
      if(media.meter){
        if(!(firmwareBuild>=72))throw new Error('Voor een vulbalk is paneelfirmware 0.3.72 of nieuwer nodig.');
        // Small source images are scaled by the panel. They share assets across identical bars.
        if(ring){
          const style=media.meter.ring;
          const gradient=firmwareBuild>=381&&style.gradient;
          const goalId=gradient&&style.goal?binding(style.goal,{raw:true,valueMedia}):0;
          insert({...layout,type:'rainChart',chartStyle:gradient?'goal-ring':'ring',ring:style,goalId,valueId,size:'auto',color:textColor});
          continue;
        }
        if(position){
          insert({...layout,type:'rainChart',chartStyle:'position',valueId,size:'auto',color:textColor});
          continue;
        }
        const levels=ValueLayouts.meterLevels(media.meter);
        const compact=levels.length!==ValueLayouts.METER_STEPS+1;
        const scale=media.meter.style==='ruler'||compact?2:4;
        const width=Math.max(1,Math.round(layout.width/scale)),height=Math.max(1,Math.round(layout.height/scale));
        const fullGeometry=media.meter.style==='ring';
        const legacyMeter=fullGeometry?{...media.meter,ring:{...media.meter.ring,gradient:false}}:media.meter;
        const frame=level=>image(0,ValueLayouts.meterSvg(level,fullGeometry?layout.width:width,
          fullGeometry?layout.height:height,textColor,legacyMeter,colorScale),width,height);
        const options=[];
        for(const level of levels) options.push({value:String(level),imageId:await frame(level)});
        insert({...layout,type:'mediaMap',valueId,options,fallback:compact?{hidden:true}:options[0],size:'auto',color:textColor});
        continue;
      }
      const choices = await mediaChoices(media,layout);
      const entries=[...choices.options,choices.fallback];
      const hasText=entries.some(choice=>!choice.hidden && choice.mode==='text');
      const hasMedia=entries.some(choice=>!choice.hidden && choice.mode!=='text');
      const layer=text=>{
        const select=choice=>choice.hidden || (choice.mode==='text')===text ? choice :
          {...(choice.value===undefined?{}:{value:choice.value}),hidden:true};
        return {options:choices.options.map(select),fallback:select(choices.fallback)};
      };
      // Font size only sizes text. Icons/images fill the same box as the preview.
      // Mixed rules share a value binding but use separate, mutually exclusive layers.
      if (hasMedia || !hasText)
        insert({...layout,type:'mediaMap',valueId,...(hasText?layer(false):choices),size:'auto',color});
      if (hasText)
        insert({...layout,type:'mediaMap',valueId,...(hasMedia?layer(true):choices),size:font,color,fontFamily:fontFor(e)});
      continue;
    }
    if (e.type === 'icon') {
      const appearance = isMulticolor(e.icon) ? {color:'#FFFFFF'} : {color,colorScale};
      insert({...layout,...appearance,type:'icon',icon:wireIcon(e.icon),size:'auto'});
      continue;
    }
    const item = displayItem(state,e,page);
    const format = valueFormat(item);
    if(e.dynamicStyle&&layout.height){
      const reading={...layout,type:'text',text:'—',size:font,color,textFit:fitFor(e),fontFamily:fontFor(e),
        verticalAlign:verticalAlignment(e),textAlign:textAlignment(e,'left',67),underline:e.underline===true,
        underlineColor:e.underlineColorId?ColorPalette.resolve(state,e.underlineColorId):undefined};
      for(const object of await dynamicReading(e,reading,{item:format},page))insert(object);
      continue;
    }
    const valueId = e.type === 'value' ? binding(e.source, {item:format}, e.valueId) : undefined;
    if (!layout.height || (e.type === 'text' && !item.text)) continue;
    const underline = e.underline === true && !(firmwareBuild < 68);
    let underlineSpan;
    if (e.type === 'value' && e.valueIcon && layout.width > 1) {
      if(underline && firmwareBuild>=234)
        underlineSpan={x:layout.x,y:layout.y+layout.height-1,width:layout.width};
      const icon = valueIconBox(layout,wireIcon(e.valueIcon),color,colorScale,valueId,isMulticolor(e.valueIcon));
      const stackSize = Display.valueIconStackSize(layout,e.valueIconPosition);
      if (stackSize) {
        icon.x += Math.floor((layout.width - stackSize) / 2);
        icon.width = icon.height = stackSize;
        layout.height -= stackSize;
        if (e.valueIconPosition === 'above') layout.y += stackSize;
        else icon.y += layout.height;
      } else {
        if (e.valueIconPosition === 'after') icon.x += layout.width - icon.width;
        else layout.x += icon.width;
        layout.width -= icon.width;
      }
      insert(icon);
    }
    const clock = e.type === 'value' && e.unitMode === 'clock';
    const clockBlink = clock && firmwareBuild >= 128;
    if (clock && !clockBlink) warnings.add('Voor het knipperende tijdscheidingsteken is paneelfirmware 0.3.128 of nieuwer nodig.');
    if (e.underline && !underline) warnings.add('Voor onderlijning is paneelfirmware 0.3.68 of nieuwer nodig.');
    const underlineColor=underline && e.underlineColorId && firmwareBuild>=234
      ? ColorPalette.resolve(state,e.underlineColorId) : undefined;
    if(underline && e.underlineColorId && !underlineColor)
      warnings.add('Voor een aparte onderlijnkleur is paneelfirmware 0.3.234 of nieuwer nodig.');
    insert({...layout,type:'text',text:e.type==='value'?(Display.isChargingPlanFormat(e.valueFormat)?Display.value(e,null,clockSettings):e.source?.includes('|waste-')?' ':'—'):item.text,size:font,color,valueId,
      clockBlink,textFit:clock?undefined:fitFor(e),fontFamily:fontFor(e),verticalAlign:verticalAlignment(e),textAlign:textAlignment(e,'left',e.type === 'text' ? 68 : 67),underline,underlineColor,underlineSpan,textIcon:textIconFor(e),colorScale});
  }
  const records = [];
  for(const [index,page] of pages.entries()){
    if(DevicePages.pageKind(state,page)!=='incidents')continue;
    if(!(firmwareBuild>=IncidentPage.MIN_BUILD))
      throw new Error('Voor Storingsmeldingen is paneelfirmware 0.3.'+IncidentPage.MIN_BUILD+' of nieuwer nodig.');
    if(!mainConnectors.length)throw new Error('Storingsmeldingen vereisen een hoofdscherm.');
    records.push(record(23,index+1,0,IncidentPage.design(weatherPanel,DevicePages.resolve(state,page.templateId),state,pages,page,firmwareBuild,wireIcon)));
  }

  const start = pages.indexOf(DevicePages.startPage(panel,state));
  if(sheetSlots.length)records.push(record(32,0,0,Buffer.from([...sheetEnds,...sheetSlots])));
  if(hasSwitchPages)records.push(record(22,0,0,Buffer.from(partMasks)));
  if (start > 0) {
    if (!(firmwareBuild >= 170)) throw new Error('Voor een andere startpagina is paneelfirmware 0.3.170 of nieuwer nodig.');
    records.push(record(17,0,0,Buffer.of(start+1)));
  }
  if (panel.homeReturnSeconds) {
    if (!(firmwareBuild >= DevicePages.HOME_RETURN_BUILD))
      throw new Error('Voor automatisch teruggaan naar de startpagina is paneelfirmware 0.3.175 of nieuwer nodig.');
    const wire = Buffer.alloc(4);
    wire.writeUInt32LE(panel.homeReturnSeconds);
    records.push(record(19,0,0,wire));
  }
  // The missing record keeps existing designs enabled without changing their wire format.
  if (panel.deviceSettings?.wifiAutoReconnect === false && firmwareBuild >= 357)
    records.push(record(29,0,0,Buffer.of(0)));
  // The optional table follows the same enabled page order as CORE. Never overwrite defaults.
  if(pages.some(page=>page.brightness!==undefined)){
    if(!(firmwareBuild>=designFeatures.pageBrightness.firmware))
      throw new Error('Helderheid per pagina vereist paneelfirmware 0.3.403 of nieuwer.');
    const levels=pages.map(({brightness})=>{
      if(brightness===undefined)return 0;
      if(!Number.isInteger(brightness)||brightness<0||brightness>100)
        throw new Error('Helderheid moet tussen 0 en 100 procent liggen.');
      return brightness+1;
    });
    records.push(record(31,0,0,Buffer.from(levels)));
  }
  if (panel.deviceSettings?.autoBrightnessEnabled !== undefined)
    records.push(record(5,0,0,Buffer.from([Number(panel.deviceSettings.autoBrightnessEnabled)])));
  const standby = panel.standby;
  if (standby?.scheduled || standby?.idle) {
    if (!(firmwareBuild >= 116)) throw new Error('Voor slaapstand is paneelfirmware 0.3.116 of nieuwer nodig.');
    const minutes = time => Number(time.slice(0,2)) * 60 + Number(time.slice(3));
    const wire = Buffer.alloc(5);
    wire[0] = Number(standby.scheduled) | (Number(standby.idle) << 1);
    wire.writeUInt16LE(minutes(standby.start), 1);
    wire.writeUInt16LE(minutes(standby.end), 3);
    records.push(record(7,0,0,wire));
  }
  if (shared.length) records.push(record(2,0,0,encodeMain(0,{objects:shared},pages.length)));
  const alternatePayloads=new Map(alternates.map(({id})=>[id,
    encodeMain(1,{background:templateScreenBackgrounds.get(id)||background,objects:alternateObjects.get(id)})]));
  for (const {target,slot} of alternateViews.values())
    records.push(record(12,0,slot,alternatePayloads.get(target)));
  const mainButtonMask = mainConnectors.reduce((mask, connector)=>mask | (3 << (connector.id*2)),0);
  if (mainButtonMask) for (const id of Object.keys(contextButtons))
    records.push(record(14,0,Number(id),maskWire(mainButtonMask)));
  const switches = [];
  const buttonPages = [];
  let highlight;
  for (const [index, page] of pages.entries()) {
    const number = index+1, offset = 5+corePageSize*index;
    const position=DevicePages.buttonSheets(panel,page)[0].buttonLabelPosition;
    const labelBottom=position!=='top';
    const captions=[];
    // Older panels retain compact navigation and its original placement rules.
    const templateKey=(label,icon,color,ink,legacySize,valueId)=>{
      if(!valueId&&!(firmwareBuild>=372))return {type:3,size:legacySize,icon,label,labelColor:ink,color};
      const boxes=DevicePages.templateButtonLayout(label,position);
      const caption={type:'text',text:label,color:ink,...boxes.label,valueId};
      captions.push(caption);
      return {type:5,objects:[caption,{type:'icon',icon,color,...boxes.icon}]};
    };
    const highlights=Buffer.alloc((buttonCount-2)*4);
    const statusRules=new Map();
    // Keep source bindings independent of the action and the displayed measurement.
    function frontColor(button,light,color,on=false){
      const status=light?.status;
      if(!status)return color;
      if(!ColorPalette.validStatus(state,status))throw new Error('Controleer de bron, waarden en helderheid van het statuslampje.');
      if(!status.matches)return ColorPalette.dim(color,on?status.onBrightness:status.brightness);
      if(!(firmwareBuild>=designFeatures.statusValues.firmware))throw new Error('Kleur per waarde voor het statuslampje vereist paneelfirmware 0.3.396 of nieuwer.');
      statusRules.set(button,status);
      return '#000000';
    }
    const oldPageSize = hardware.nativeCore?.[0]===2 ? 88 : 60;
    const previous = hardware.nativeCore?.subarray(5+oldPageSize*index,5+oldPageSize*(index+1));
    const brightness = panel.brightness ?? previous?.[2] ?? 90;
    core.set([previous?.[0] ?? 35,previous?.[1] ?? 25,brightness,previous?.[3] ?? 50],offset);
    const screen = state.screens.find(screen => screen.id === page.screen);
    const mainButtons = screen?.mainButtons;
    requireHoldFirmware(mainButtons);
    for (const connector of mainConnectors) {
      for (const side of [0,1]) {
        const key = offset + 4 + (connector.id*2+side)*7;
        const action = mainButtons ? Faces.action(mainButtons,side) : DevicePages.defaultMainPageAction(page,side);
        if (!(connector.id===0&&page.mainSheets?.length&&!page.mainSheetsPaused) && !weatherViews.has(page.templateId) && !activeNavigation(page,connector.id*2+side+1) && !Faces.defersNavigation(mainButtons,side))
          core[key+6] = action === 'previous' ? 1 : action === 'next' ? 2 : 0;
        const light = mainButtons?.lights?.[side];
        if (connector.type !== 2 || !light) continue;
        rgb(frontColor(connector.id*2+side+1,light,ColorPalette.resolve(state,light.frontColorId))).copy(core,key);
        rgb(ColorPalette.resolve(state,light.rearColorId)||'#000000').copy(core,key+3);
        if (light.glow) {
          const id = mainButtons.highlightColorId ?? ColorPalette.defaultId(state,'warm-white');
          const color = ColorPalette.resolve(state,id) || '#FFFFFF';
          if (highlight && highlight.toLowerCase()!==color.toLowerCase())
            throw new Error('Kies dezelfde highlightkleur voor alle hoofdschermen op dit paneel.');
          highlight = color;
          core[key+6] |= 12;
        }
      }
    }
    const views = {};
    for (const [slot, connector] of bars.entries()) for (const [side, name] of ['left','right'].entries()) {
      const module = state.modules.find(m => m.id === page.modules[slot]);
      requireHoldFirmware(module);
      const row = compiled.buttons[slot][number];
      const button = connector.id*2+side+1;
      const measurement = Faces.measurement(module,side);
      const layout = module?.buttonLayouts?.[side];
      // A device list owns its display, but its free shortcut still uses the page's front light.
      const shortcutFace=shortcut(page,button);
      const templateShortcut=!DevicePages.listFor(state,page)&&shortcutFace;
      const light=shortcutFace?.lighting;
      const lighting=light||ColorPalette.button(module,side);
      // A measurement only opts into fixed lighting when edited in the new editor.
      const colorFor = (location,on) => {
        const color=light&&(location==='Front'||!page.navigation?.[button]?.templateButton) ? ColorPalette.resolve(state,light.off) :
          row[name+location+'LED'+(on?'On':'Off')+'Color'] || '#000000';
        if(location!=='Front')return color;
        const fixed=lighting.status&&!light&&!on?ColorPalette.resolve(state,lighting.off):color;
        return frontColor(button,lighting,fixed,on);
      };
      const label = templateShortcut?.label ?? row[name+'TopText'];
      const keepLayout = !templateShortcut || templateShortcut.keepLayout;
      const renderObject = async object => {
        const {svg, ...fields} = object;
        fields.color=ColorPalette.fieldColor(state,object);
        fields.colorScale=ColorPalette.scaleColors(state,object.colorScale);
        if (fields.type === 'text') return {...fields,verticalAlign:verticalAlignment(object),textFit:fitFor(object),fontFamily:buttonFont(object),textIcon:textIconFor(object)};
        if (fields.type === 'value') {
          const {x,y,width,height,size,color,colorScale,source,unit,decimals,showUnit,valueFormat}=fields;
          const format={measurement:{source,unit,decimals,showUnit,valueFormat}};
          const valueId=object.dynamicStyle?undefined:binding(source,format);
          const reading={type:'text',text:'—',x,y,width,height,size,color,colorScale,valueId,fontFamily:buttonFont(object),
            textFit:fitFor(object),verticalAlign:verticalAlignment(object),textAlign:textAlignment(fields,'center')};
          if(object.dynamicStyle)return dynamicReading(object,reading,format,number);
          if(!object.valueIcon||width<2||height<2)return reading;
          const position=object.valueIconPosition||'before';
          const vertical=position==='above'||position==='below';
          const extent=vertical?Display.valueIconStackSize({width,height},position):Math.min(width-1,Display.valueIconWidth({width,height}));
          if(!extent)return reading;
          const box=vertical?{x,y:position==='below'?y+height-extent:y,width,height:extent}:
            {x:position==='after'?x+width-extent:x,y,width:extent,height};
          const icon={...valueIconBox(box,wireIcon(object.valueIcon),color,colorScale,valueId,isMulticolor(object.valueIcon)),...box};
          if(vertical){reading.height-=extent;if(position==='above')reading.y+=extent;}
          else{reading.width-=extent;if(position==='before')reading.x+=extent;}
          return [icon,reading];
        }
        if (fields.type === 'image')
          return {...fields,imageId:await image(number,svg,fields.width,fields.height)};
        if (fields.type === 'icon') {
          fields.icon = wireIcon(fields.icon);
          if (isMulticolor(fields.icon)) {
            fields.color = '#FFFFFF';
            delete fields.colorScale;
          }
        }
        return fields;
      };
      const foreground = async on => {
        const box = {x:0,y:label&&!labelBottom?23:0,width:160,height:label?57:80,size:'auto'};
        const freeView = (content, topColor = labelColor) => ({type:5,objects:[
          ...(label ? [{type:'text',x:0,y:labelBottom?57:0,width:160,height:23,size:measurement?.labelSize ?? layout?.labelSize ?? (measurement ? 18 : 20),color:topColor,text:label,textFit:fitFor(measurement||layout,'labelFit'),fontFamily:buttonFont(measurement || layout,'labelFontFamily')}] : []),
          {...box,color:'#FFFFFF',...content},
        ]});
        if (measurement) {
          const valueId = binding(measurement.source, measurement.media ? {raw:true} : {measurement}, measurement.valueId);
          const content = measurement.media ? {type:'mediaMap',...await mediaChoices(measurement.media,box,number)} :
            {type:'text',text:'—'};
          const color = ColorPalette.fieldColor(state,measurement,'textColor');
          const colorScale = ColorPalette.scaleColors(state,measurement.colorScale);
          const view = freeView({...content,valueId,colorScale,
            textFit:measurement.media?undefined:fitFor(measurement),size:measurement.size ?? 'auto',fontFamily:buttonFont(measurement), color});
          if (label) view.objects[0].colorScale = labelScale({...measurement,colorScale},valueId);
          if (!measurement.media && measurement.valueIcon) {
            const icon = valueIconBox(box,wireIcon(measurement.valueIcon),color,colorScale,valueId,isMulticolor(measurement.valueIcon));
            const text = view.objects.at(-1);
            text.x += icon.width;
            text.width -= icon.width;
            view.objects.splice(-1,0,icon);
          }
          return view;
        }
        if (layout?.type === 5 && !templateShortcut) {
          if (!layout.objects.some(object=>object.type!=='artwork')) return {type:1,text:' ',size:'auto',color:'#FFFFFF'};
          const objects = [];
          for (const object of layout.objects)
            if(object.type!=='artwork'&&object.type!=='rectangle'&&object.type!=='circle')objects.push(...[].concat(await renderObject(object)));
          return {type:5,objects};
        }
        const moduleFace=Faces.layoutFace(state,module,side,on);
        const f=templateShortcut?{...moduleFace,icon:templateShortcut.icon,color:templateShortcut.color||moduleFace.color}:moduleFace;
        const topColor=templateShortcut?.labelColor||ColorPalette.fieldColor(state,layout,'labelColor',labelColor);
        const icon = wireIcon(f.icon);
        if(templateShortcut&&!keepLayout&&label&&firmwareBuild>=372)
          return templateKey(label,icon,isMulticolor(icon)?'#FFFFFF':f.color||'#FFFFFF',topColor,'auto');
        const dimmerSize = Icons.dimmerButtonSize(f.icon, Boolean(label));
        if (dimmerSize) {
          const size = Number.isInteger(layout?.size) && layout.size > 0 ? layout.size : dimmerSize;
          const color = f.color || '#FFFFFF';
          if (hasDimmerIcons) return freeView({type:'icon',icon:f.icon,size,color},topColor);
          // Older firmware only accepts opaque RGB565 images. Match its mini TFT background (0x0862).
          // Keep resvg from using the 24-unit viewBox height as the image height.
          const svg = Icons.svg(f.icon,color,size).replace(' viewBox=',` height="${size}" viewBox=`);
          return freeView({type:'image',size,imageId:await image(number,svg,size,size,'#080C10')},topColor);
        }
        if (isMulticolor(icon)) return freeView({type:'icon',icon,size:keepLayout?layout?.size ?? 'auto':'auto'},templateShortcut?topColor:undefined);
        if (keepLayout && (layout?.textFit || layout?.labelFit || layout?.fontFamily || layout?.labelFontFamily || layout?.labelSize)) {
          const result = freeView(icon ? {type:'icon',icon,size:layout.size ?? 'auto',color:f.color || '#FFFFFF'} :
            {type:'text',text:f.text || ' ',textFit:fitFor(layout),size:layout.size ?? 'auto',color:f.color || '#FFFFFF',fontFamily:buttonFont(layout)},
            ColorPalette.fieldColor(state,layout,'labelColor',labelColor));
          return result;
        }
        const display = icon ? {type:label?3:2,icon} : {type:label?4:1,text:f.text || ' '};
        return {...display,size:keepLayout?layout?.size ?? 'auto':'auto',color:f.color || '#FFFFFF',
          ...(label ? {label,labelColor:topColor} : {})};
      };
      const asset = BackgroundAssets.get(state,module?.backgroundIds?.[side],'button');
      const face = async on => {
        const existing=!templateShortcut&&!on&&!layout&&!measurement&&module?.nativeViews?.[side];
        const view=existing?{...existing,labelBottom:false}:await foreground(on);
        const shapes=!templateShortcut&&!measurement&&layout?.type===5?
          layout.objects.filter(object=>object.type==='rectangle'||object.type==='circle'):[];
        if(!asset&&!shapes.length)return view;
        const imageId=shapes.length ?
          await image(number,BackgroundAssets.buttonShapeBackdrop(shapes,asset,shape=>ColorPalette.fieldColor(state,shape,'color','#27343C')),160,80,buttonBackground) :
          await image(number,asset.data,160,80,buttonBackground,asset.format==='rgb565'?asset:null);
        const layers=[{type:'image',imageId,x:0,y:0,width:160,height:80,size:'auto',color:'#FFFFFF'}];
        if(view.type===5)layers.push(...view.objects);
        else{
          const labeled=view.type===3||view.type===4,icon=view.type===2||view.type===3;
          if(labeled)layers.push({type:'text',text:view.label,color:view.labelColor||labelColor,
            x:4,y:labelBottom?57:1,width:152,height:22,size:20});
          layers.push({type:icon?'icon':'text',...(icon?{icon:view.icon}:{text:view.text}),
            color:view.color||'#FFFFFF',x:4,y:labeled?(labelBottom?5:25):4,width:152,height:labeled?50:72,size:view.size??'auto'});
        }
        return {type:5,objects:layers};
      };
      const pulse=lighting;
      if(pulse.pulse&&pulse.pulseScreen&&firmwareBuild<119)
        throw new Error('Voor tekst en iconen laten mee oplichten is paneelfirmware 0.3.119 of nieuwer nodig.');
      if(pulse.pulse&&firmwareBuild>=119){
        const h=(button-3)*4;highlights[h]=1|(pulse.pulseScreen?2:0);
        rgb(ColorPalette.resolve(state,pulse.pulseColor)||'#000000').copy(highlights,h+1);
        core[offset+4+(button-1)*7+6]|=12;
      }
      const key = 4 + (button-1)*7;
      const action = module?.actions?.[side];
      if ((action === 'previous' || action === 'next') && !activeNavigation(page,button) && !Faces.defersNavigation(module,side))
        core[offset+key+6] |= action === 'previous' ? 1 : 2;
      const swap = Faces.hasStates(module,side) && !measurement && row[name+'Device'] !== 'none';
      if (swap) {
        const variant = async on => ({...(await face(on)),leds:{front:colorFor('Front',on),rear:colorFor('Wall',on)}});
        views[button] = {off:await variant(false),on:await variant(true)};
        switches.push({page:number,index:button-1,source:`${row[name+'Device']}|${row[name+'Capability']}`});
      } else {
        views[button] = await face(false);
        rgb(colorFor('Front',false)).copy(core,offset+key);
        rgb(colorFor('Wall',false)).copy(core,offset+key+3);
      }
    }
    const weather = weatherViews.get(page.templateId);
    const energy=detailViews.get(page.id);
    const selectedScreenLeds=routes[index].length>screenRouteCount ?
      routes[index].readUIntLE(screenRouteCount,maskBytes) : 0;
    if (selectedScreenLeds) {
      const ledColor=weather?Weather.pageLedColor:energy.ledColor;
      for (let button=1;button<=buttonCount;button++)
        if (selectedScreenLeds & (1 << (button-1))) rgb(ledColor).copy(core,offset+4+(button-1)*7);
    }
    if(weather){
      for (const {button,icon,id,labelId,gesture} of weather.keys) {
        const key = offset+4+(button-1)*7;
        core[key+6] &= ~3;
        if (button<=2||gesture!=='click') continue;
        if (id==='back') {
          const {iconY,iconHeight,iconSize}=DevicePages.mediaControlLayout;
          views[button]={type:5,objects:[{type:'icon',icon:wireIcon(icon),color:weather.look.back,
            x:4,y:iconY,width:152,height:iconHeight,size:iconSize}]};
        } else {
          views[button]=templateKey(Weather.pageTabText(labelId,clockSettings),wireIcon(icon),
            isMulticolor(icon)?'#FFFFFF':weather.look.buttonIcon,weather.look.buttonText,50);
        }
      }
    }
    if(energy)for(const {button,gesture,icon,color,glyph,buttonCaption,role,source,carGoal,carFraction} of energy.keys){
      if(button<=2||gesture!=='click')continue;
      const {iconY,iconHeight,iconSize}=DevicePages.mediaControlLayout;
      if(buttonCaption){
        const valueId=role==='target'?binding(source,{raw:true,carLabel:buttonCaption,...(carGoal?{carGoal}:{}),...(carFraction?{carFraction}:{})}):undefined;
        views[button]=templateKey(buttonCaption,wireIcon(icon),color,'#F3F7F8',48,valueId);
        continue;
      }
      views[button]={type:5,objects:[glyph?
        {type:'text',text:glyph,color,x:4,y:iconY,width:152,height:iconHeight,size:70}:
        {type:'icon',icon:wireIcon(icon),color,x:4,y:iconY,width:152,height:iconHeight,size:iconSize}]};
    }
    for(const {button,gesture,icon,color,label,back,cancel,overflowSource} of scheduleViews.get(page.id)||[]){
      if(cancel||button<=2||gesture!=='click')continue;
      const {iconY,iconHeight,iconSize}=DevicePages.mediaControlLayout;
      if(overflowSource){
        const valueId=binding(overflowSource,{raw:true});
        const face={type:'mediaMap',valueId,fallback:{hidden:true},x:4,width:152,color};
        const boxes=DevicePages.templateButtonLayout(label,position);
        views[button]={type:5,objects:[
          {...face,...boxes.label,options:Waste.overflowChoices({mode:'text',text:label})},
          {...face,...boxes.icon,options:Waste.overflowChoices({icon:wireIcon(icon)})},
        ]};
        captions.push(views[button].objects[0]);
        continue;
      }
      views[button]=back?{type:5,objects:[{type:'icon',icon:wireIcon(icon),color,
        x:4,y:iconY,width:152,height:iconHeight,size:iconSize}]}:
        templateKey(label,wireIcon(icon),color,'#F3F7F8',48);
    }
    records.push(record(2,number,0,encodeMain(number,{background:templateScreenBackgrounds.get(displayPages[index].screen)||background,objects:locals[index]})));
    const pinRoutes=[];
    for(const button of Object.keys(page.navigation||{})){
      const link=activeNavigation(page,button);
      if(!link?.pin)continue;
      if(!(firmwareBuild>=PinPrompt.MIN_BUILD)||!mainConnectors.length||!panel.count)
        throw new Error('Een PIN-scherm vereist een hoofdscherm, een knopmodule en paneelfirmware 0.3.'+PinPrompt.MIN_BUILD+' of nieuwer.');
      const gesture=gestures.indexOf(link.gesture);
      const destination=ordinaryRoute(link.page);
      const offset=(Number(button)-1)*gestures.length+gesture;
      if(!destination||routes[index][offset]!== (0x80|destination))
        throw new Error('De PIN-verbinding overlapt met een andere fysieke knopactie.');
      pinRoutes.push(PinPrompt.route(state,link,Number(button),gesture,destination,clockSettings?.langCode,panel,firmwareBuild));
      routes[index][offset]=0;
      if(selectable.length>1)warnings.add('Controleer Volgende, Vorige en andere routes naar de bestemming van de PIN-proefverbinding.');
    }
    if(pinRoutes.length)records.push(record(25,number,0,Buffer.concat(pinRoutes)));
    if (routes[index].some(Boolean)) records.push(record(13,number,0,routes[index]));
    // Mark only compact labelled faces, including both states and generated navigation.
    if(labelBottom)for(const view of Object.values(views)){
      for(const face of view?.off?[view.off,view.on]:[view]){
        if(face?.type!==3&&face?.type!==4)continue;
        face.labelBottom=compactLabelBelow(position);
      }
    }
    DevicePages.matchButtonLabels(captions);
    buttonPages.push(views);
    if(statusRules.size){
      const offsets=Buffer.alloc(DevicePages.MAX_BUTTONS*2),fields=[offsets];
      let position=offsets.length;
      for(const [button,status] of [...statusRules].sort(([a],[b])=>a-b)){
        offsets.writeUInt16LE(position,2*(button-1));
        const ordered=status.numeric||status.fallback||status.matches.some(r=>r.op&&r.op!=='eq');
        if(ordered&&firmwareBuild<designFeatures.statusComparisons.firmware)
          throw new Error('Vergelijkingen vereisen paneelfirmware 0.3.397 of nieuwer.');
        const color=r=>rgb(ColorPalette.dim(ColorPalette.resolve(state,r?.colorId),r?.brightness));
        const append=bytes=>{fields.push(bytes);position+=bytes.length;};
        append(Buffer.of(binding(status.source,{raw:true}),status.matches.length|(ordered?128:0)|(status.numeric?64:0)));
        if(ordered)append(color(status.fallback));
        for(const entry of status.matches){
          if(ordered)append(Buffer.of(Conditions.comparisons.indexOf(entry.op??'eq')));
          if(status.numeric){
            const numbers=Buffer.alloc(entry.op==='between'?16:8);
            numbers.writeDoubleLE(Conditions.decimal(entry.value));
            if(numbers.length===16)numbers.writeDoubleLE(Conditions.decimal(entry.to),8);
            append(numbers);
          }else{
            const key=Buffer.from(entry.value.normalize('NFC'));
            append(Buffer.of(key.length));
            append(key);
          }
          append(color(entry));
        }
      }
      records.push(record(30,number,0,Buffer.concat(fields)));
    }
    if(highlights.some(value=>value))records.push(record(9,number,0,highlights));
  }
  const initialStates = switches.length && readSwitchStates ? await readSwitchStates(switches) : new Map();
  for (const {page,index,source} of switches) {
    buttonPages[page-1][index+1].initial = initialStates.get(source) === true;
  }
  for (const [index,views] of buttonPages.entries()) {
    const page = index+1;
    if (!(firmwareBuild >= 234) && Object.values(views).some(view=>
      [view,view?.off,view?.on].some(face=>face?.type===5&&face.objects.length>4))) {
      throw new Error('Voor meer dan vier objecten op één knopscherm, inclusief de achtergrond, is paneelfirmware 0.3.234 of nieuwer nodig.');
    }
    records.push(record(3,page,0,encodeButtons(page,views,buttonCount,Display.buttonFontForBuild(firmwareBuild))));
  }
  if (highlight) rgb(highlight).copy(core,2);
  records.unshift(record(1,0,0,core));
  const ntpServer=panel.ntpServer??clockSettings?.ntpServer;
  if (clockSettings && clock.validateServer(ntpServer)) {
    if (firmwareBuild >= clock.MIN_BUILD) {
      const clockRecord=clock.encodeClock({...clockSettings,ntpServer},values.filter(row=>!row.dynamic));
      records.push(record(11,0,0,clockRecord));
      const first=clockRecord.length-clockRecord[3]*2;
      for(let offset=first;firmwareBuild>=266&&offset<clockRecord.length;offset+=2){
        const binding=values.find(binding=>binding.id===clockRecord[offset]);
        if(binding)binding.panelLocal='clock';
      }
    } else warnings.add('Voor de NTP-paneelklok is paneelfirmware 0.3.129 of nieuwer nodig.');
  }
  if(!panel.barSlots && bars.some((bar,index)=>bar.id!==index+1) && pages.some(page=>page.devices?.length))
    throw new Error('De aangesloten knopmodules komen niet overeen met de Studio-indeling.');
  const highResolution=firmwareBuild>=DevicePages.FAVORITE_LARGE_ART_BUILD&&artwork?.edge===DevicePages.FAVORITE_LARGE_ART_SIZE;
  const favoriteEdge=highResolution?DevicePages.FAVORITE_LARGE_ART_SIZE:DevicePages.FAVORITE_ART_SIZE;
  const dynamicFavorites=hardware.info.diagnostics?.favoriteCache===1;
  const favoriteImages=[];
  const imageRefs=new Map(), favoriteArtwork=Object.create(null);
  const favoriteArt=(device,favorite)=>{
    const key=DevicePages.favoriteSource(device.status);
    const index=artwork?.devices?.[key]?.[favorite.id];
    if(!Number.isInteger(index)||index<0||index>=(dynamicFavorites?255:DevicePages.MAX_FAVORITE_ART))return 0;
    if(dynamicFavorites){
      if(!imageRefs.has(index))imageRefs.set(index,imageRefs.size+1);
    }else if(!imageRefs.has(index)){
      const encoded=artwork?.images?.[index];
      const bytes=favoriteEdge**2*2;
      if(typeof encoded!=='string'||encoded.length!==Math.ceil(bytes/3)*4)return 0;
      const pixels=Buffer.from(encoded,'base64');
      if(pixels.length!==bytes)return 0;
      favoriteImages.push(pixels);
      imageRefs.set(index,favoriteImages.length);
    }
    const slot=imageRefs.get(index);
    (favoriteArtwork[key]??=Object.create(null))[favorite.id]=slot;
    return slot;
  };
  if(!wideDeviceLists&&DevicePages.entries(panel).length>DevicePages.LEGACY_DEVICE_LIMIT)
    throw new Error('Voor grotere apparaatoverzichten is paneelfirmware 0.3.196 of nieuwer nodig.');
  let priorCount=0, lampHold=false;
  for(const [index,page] of pages.entries()){
    const template=DevicePages.listFor(state,page);
    if(!template)continue;
    if(template.kind==='heat'&&!(firmwareBuild>=DevicePages.HEAT_BUILD))
      throw new Error('Voor verwarmingsbeheer is paneelfirmware 0.3.'+DevicePages.HEAT_BUILD+' of nieuwer nodig.');
    if(template.kind==='media'&&!(firmwareBuild>=DevicePages.MEDIA_BUILD))
      throw new Error('Voor multimediabeheer is paneelfirmware 0.3.176 of nieuwer nodig.');
    if(template.kind==='cover'&&!(firmwareBuild>=DevicePages.COVER_BUILD))
      throw new Error('Voor raambekleding is paneelfirmware 0.3.'+DevicePages.COVER_BUILD+' of nieuwer nodig.');
    if(template.kind==='lamp'&&template.lampGestures&&!(firmwareBuild>=DevicePages.LAMP_GESTURE_BUILD))
      throw new Error('Aangepaste knopacties voor verlichting vereisen paneelfirmware 0.3.369 of nieuwer.');
    if(template.kind==='lamp'&&template.lampLayout?.slots.includes('scenes')&&!(firmwareBuild>=DevicePages.LAMP_SCENE_LAYOUT_BUILD))
      throw new Error('Scènes in de knopindeling vereisen paneelfirmware 0.3.354 of nieuwer.');
    if(template.kind==='lamp'&&template.lampLayout&&!(firmwareBuild>=DevicePages.LAMP_LAYOUT_BUILD))
      throw new Error('Zelf samengestelde lampbediening vereist paneelfirmware 0.3.'+DevicePages.LAMP_LAYOUT_BUILD+' of nieuwer.');
    if(template.kind==='lamp'&&template.lampPress==='toggle'&&!(firmwareBuild>=DevicePages.OVERVIEW_SHORTCUTS_BUILD))
      throw new Error('Direct schakelen vanuit het lampoverzicht vereist paneelfirmware 0.3.'+DevicePages.OVERVIEW_SHORTCUTS_BUILD+' of nieuwer.');
    if(template.kind==='lamp'&&!(firmwareBuild>=167))
      throw new Error('Voor lampbediening is paneelfirmware 0.3.167 of nieuwer nodig.');
    if(!(firmwareBuild>=164))throw new Error('Voor een apparaatoverzicht is paneelfirmware 0.3.164 of nieuwer nodig.');
    if(firmwareBuild<165&&(bars.length!==3||priorCount+page.devices.length>27))
      throw new Error('Voor meer dan 27 apparaten of minder dan drie knopmodules is paneelfirmware 0.3.165 of nieuwer nodig.');
    const cardImages=[];
    if(['lamp','media','heat'].includes(template.kind)){
      if(template.kind==='lamp')lampHold=firmwareBuild>=DevicePages.LAMP_HOLD_BUILD;
      for(const on of template.kind==='heat'&&!DevicePages.templateStyle(template,state).customCardOn?[false]:[false,true]){
        const {svg,width,height}=lampCardImage(on,template,state);
        cardImages.push(await image(0,svg,width,height));
      }
    }
    let heatArc;
    if(template.kind==='heat'){
      const {width,height}=DevicePages.heatDetailLayout.arc;
      const {background:matte}=DevicePages.templateStyle(template,state);
      const frameWidth=Math.round(width/2),frameHeight=Math.round(height/2);
      const meter={style:'arc'};
      const frame=level=>image(0,ValueLayouts.meterSvg(level,frameWidth,frameHeight,
        DevicePages.heatAccent,meter,DevicePages.heatMeterColors),frameWidth,frameHeight,matte);
      const options=[];
      for(const level of ValueLayouts.meterLevels(meter))options.push({value:String(level),imageId:await frame(level)});
      heatArc={options,fallback:{imageId:await frame('—')}};
    }
    const overviewShortcut=shortcut(page,DevicePages.layout(shortcutPanel).next);
    if(overviewShortcut)compactLabelBelow(page.buttonLabelPosition);
    records.push(record(15,index+1,0,wireForList({sceneController:hardware.sceneController,page,pages,number:index+1,bars,priorCount,wide:wideDeviceLists,binding,cardImages,heatArc,heatActivities:hardware.heatActivities,firmwareBuild,favoriteArt,language:clockSettings?.langCode,
      template,state,wireIcon,overviewShortcut,detailTemplate:template.kind==='detail'?template:DevicePages.resolve(state,template.detail)})));
    priorCount+=page.devices.length;
  }
  // Bind one transient source per player and preference across both kinds of screen.
  const mediaTargets=[],mediaSources=new Map();
  // Each additional canvas uses its own artwork destination, never the parent's bars.
  function* mediaViews(){
    for(const [index,page] of pages.entries()){
      yield {index,page};
      if(!page.mainSheetsPaused)for(const screen of page.mainSheets||[])
        yield {index,page:{screen},sheet:alternate(screen)};
    }
  }
  for(const {index,page,sheet} of mediaViews())for(const item of DevicePages.artworkTargets(state,page,Display)){
    if(item.preference==='camera'&&!(firmwareBuild>=designFeatures.camera.firmware))throw new Error('Camera’s vereisen paneelfirmware 0.3.398 of nieuwer.');
    if(item.preference==='mqtt'&&!(firmwareBuild>=designFeatures.mqttArtwork.firmware))throw new Error('Dynamische afbeeldingen vereisen paneelfirmware 0.3.355.');
    if(!(firmwareBuild>=designFeatures.artwork.firmware))throw new Error('Media-afbeeldingen vereisen paneelfirmware 0.3.351.');
    if(!DevicePages.validMediaImage(item,bars.length))throw new Error('Ongeldige media-afbeelding.');
    const {source,button,x,y,width,height,radius,fit,preference,pause,fallback}=item;
    const key=JSON.stringify([source,preference,pause]);
    let art=mediaSources.get(key);
    if(!art){
      art={slot:mediaSources.size+1,preference,pause,boxes:[]};
      mediaSources.set(key,art);
    }
    art.boxes.push([width,height,fit]);
    const physical=button?2*bars[Math.floor((button-1)/2)].id+1+(button-1)%2:0;
    mediaTargets.push({index,sheet,physical,art,source,x,y,width,height,radius,fit,fallback});
  }
  if(firmwareBuild<402&&(mediaSources.size>4||mediaTargets.length>32))
    throw new Error('Voor meer dan vier mediabronnen of 32 plaatsingen is paneelfirmware 0.3.402 of nieuwer nodig.');
  // Resolve each complete binding once. Slot IDs fit because each source already needs a byte-sized field.
  const mediaFields=new Map();
  if(mediaTargets.length)records.push(record(28,0,0,Buffer.concat(mediaTargets.map(t=>{
    if(!mediaFields.has(t.art))mediaFields.set(t.art,binding(t.source,{mediaArt:t.art}));
    const field=mediaFields.get(t.art);
    const page=pages[t.index];
    const contextual=page.devices?.some(player=>player.status===t.source&&player.actions?.length===7);
    const status=contextual?values.find(row=>row.devicePage&&row.source===t.source&&row.valueMedia?.text)?.id:0;
    return Buffer.of(t.sheet?128+t.sheet:t.index+1,t.physical,t.art.slot,field,t.x,t.x>>8,t.width,t.width>>8,t.height,t.y,
      (t.fit==='fill'?1:0)|(t.fallback==='music'?2:0)|(t.art.preference==='mqtt'?4:t.art.preference==='camera'?8:0),t.radius,status,status>>8);
  }))));
  if(lampHold)records.push(record(18,0,0,Buffer.of(1)));
  for(const [index,page] of pages.entries()){
    if(!page.deviceLinks?.some(Boolean))continue;
    const stride=wideDeviceLists?3:2;
    const route=Buffer.alloc(buttonCount*stride);
    for(const [button,link] of page.deviceLinks.entries()){
      if(button>=buttonCount||!link||activeNavigation(page,button+1)||
         button<2&&page.mainSheets?.length&&!page.mainSheetsPaused)continue;
      const target=pages.findIndex(item=>item.id===link.page);
      const deviceIndex=DevicePages.overviewDeviceIndex(pages[target],link.device)+1;
      route[button*stride]=target+1;
      if(wideDeviceLists)route.writeUInt16LE(deviceIndex,button*stride+1);
      else route[button*stride+1]=deviceIndex;
    }
    if(route.some(Boolean))records.push(record(16,index+1,0,route));
  }
  if (mainImages.length) {
    const index = Buffer.alloc(2 + mainImages.length * 4);
    index.writeUInt16LE(mainImages.length);
    let offset = index.length;
    mainImages.forEach((bitmap, slot) => {
      index.writeUInt32LE(offset, 2 + slot * 4);
      offset += bitmap.length;
    });
    assets.push(record(21,0,0,Buffer.concat([index,...mainImages])));
  }
  for (const [id,slot] of customSlots) assets.push(record(6,0,slot,encodeIcon({...Icons.get(id),id})));
  if(dynamicFavorites&&imageRefs.size)assets.push(record(20,0,0,Buffer.of(DevicePages.FAVORITE_LARGE_ART_SIZE,imageRefs.size)));
  else if(favoriteImages.length)assets.push(record(20,0,0,Buffer.concat(highResolution?[Buffer.of(favoriteEdge),...favoriteImages]:favoriteImages)));
  if(firmwareBuild>=266){
    const sensors=values.filter(binding=>
      ['studio-system|panel_temperature','studio-system|panel_lux'].includes(binding.source)&&
      !binding.dynamic&&!binding.trendChart&&!binding.valueMedia&&
      (!binding.item?.valueFormat||binding.item.valueFormat==='raw')&&
      (!binding.measurement?.valueFormat||binding.measurement.valueFormat==='raw')).sort((a,b)=>a.id-b.id);
    if(sensors.length){
      const wire=Buffer.alloc(4+sensors.length*3);
      wire[0]=1;
      wire[1]=['nl','fr'].includes(clockSettings?.langCode)?1:0;
      const temperatureOffset=SystemValues.temperatureOffset(hardware.temperatureOffset);
      wire.writeInt16LE(Math.round(temperatureOffset*10),2);
      for(const [index,binding] of sensors.entries()){
        const offset=4+index*3;
        wire.writeUInt16LE(binding.id,offset);
        wire[offset+2]=binding.source.endsWith('|panel_temperature')?1:2;
        binding.panelLocal='sensor';
        if(wire[offset+2]===1)binding.panelTemperatureOffset=temperatureOffset;
      }
      records.push(record(24,0,0,wire));
    }
  }
  const wire = Buffer.concat([Buffer.from([1]),...records,...assets]);
  const maxDesignBytes = firmwareBuild >= 115 ? 1536 * 1024 : 508000 - 4;
  if(wire.length>maxDesignBytes&&favoriteImages.length)throw Object.assign(new Error('Paneelontwerp te groot.'),{code:'FAVORITE_ART_BUDGET'});
  if (wire.length > maxDesignBytes)
    throw new Error(firmwareBuild >= 115 ? 'Het paneelontwerp overschrijdt 1,5 MiB.' :
      'Het paneelontwerp overschrijdt de opslaggrens van deze firmware. Werk het paneel bij naar 0.3.115 of nieuwer.');
  return {wire, favoriteArtwork, customIconIds:[...customSlots.keys()], values, switches, warnings:[...warnings], pageCount:pages.length, sortedCoverPresets:firmwareBuild>=366, localPageRoutes, contextButtons};
}

module.exports = {compileDesign,compileSavedDesign};
