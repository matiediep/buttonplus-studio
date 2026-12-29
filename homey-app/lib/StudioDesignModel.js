'use strict';
const DevicePages = require('../settings/device-pages');
const DisplayModel = require('../settings/display-model');
const IconLibrary = require('../settings/icon-library');
const ButtonFaces = require('../settings/button-faces');
const NumericActions = require('../settings/numeric-actions');
const ColorPalette = require('../settings/color-palette');
const MqttModel = require('../settings/mqtt-model');
const ColorScale = require('../settings/value-color-scale');
const {validatePanel} = require('./StudioConfiguration');
const clone = value => JSON.parse(JSON.stringify(value));
const required = (condition, message) => { if (!condition) throw new Error(message); };

/** Checks the actions and gesture settings for a button pair. */
function validateButtonActions(state,buttons) {
  if (buttons.longpressActions !== undefined) {
    required(Array.isArray(buttons.longpressActions) && buttons.longpressActions.length===2 &&
      buttons.longpressActions.every((action,side)=>action==='none' ||
        typeof action==='string' && !action.startsWith('adjust|') && ButtonFaces.canAssignLongPress(buttons,side)),
      'Kies een losse langdrukactie bij een knop zonder herhaalstap.');
  }
  if (buttons.holdSteps !== undefined) {
    required(Array.isArray(buttons.holdSteps) && buttons.holdSteps.length===2 &&
      buttons.holdSteps.every((step,side)=>step===null || Number.isFinite(step) && step>0 &&
        ButtonFaces.action(buttons,side).startsWith('adjust|')),
      'Vul een positieve stap bij vasthouden in voor een knop die verhoogt of verlaagt.');
  }
  for (const a of [...buttons.actions,...(buttons.doubleActions||[]),...(buttons.tripleActions||[]),...(buttons.longpressActions||[])]) {
    if(MqttModel.isMqtt(a)){const error=MqttModel.check(MqttModel.decode(a),true);required(!error,error);}
    else if (typeof a==='string' && a.startsWith('switch|')) {
      required(/^[^|\s]{1,99}$/.test(a.slice(7)), 'Kies een wisselpagina.');
    } else if (ButtonFaces.pageTarget(a)!==null) {
      required(/^[^|\s]{1,99}$/.test(ButtonFaces.pageTarget(a)), 'Kies een paneelpagina.');
    } else if (ButtonFaces.screenTarget(a)!==null) {
      const screen = state.screens.find(screen=>screen.id===ButtonFaces.screenTarget(a));
      required(screen, 'Kies een bestaand hoofdscherm.');
      if (ButtonFaces.usesScreenButtons(a,screen)) {
        const error=ButtonFaces.checkAlternateActions(screen.mainButtons);
        required(!error,error);
      }
    } else required(typeof a === 'string' && (a === 'none' || a === 'next' || a === 'previous' || a === 'back' || NumericActions.parse(a) || /^(on|off)\|[^|]+\|[^|]+$/.test(a) || /^(toggle|flow|advancedflow)\|[^|]+(?:\|[^|]+)?$/.test(a)), 'Ongeldige knopactie.');
  }
}

/** Checks the main screen button definitions and their actions. */
function validateMainButtons(state,buttons) {
  if (buttons === undefined) return;
  required(buttons && typeof buttons === 'object' && !Array.isArray(buttons),'Ongeldige hoofdschermknoppen.');
  for (const key of ['actions','doubleActions','tripleActions']) {
    if (key === 'actions' || buttons[key] !== undefined)
      required(Array.isArray(buttons[key]) && buttons[key].length === 2,'Gebruik links en rechts één actie per kliktype.');
  }
  required(buttons.useOnAlternate===undefined || typeof buttons.useOnAlternate==='boolean','Ongeldige alternatieve knopacties.');
  required(buttons.actionTemplates === undefined,'Kies een apparaatfunctie voor de hoofdschermknop.');
  if (buttons.lights !== undefined) {
    required(Array.isArray(buttons.lights) && buttons.lights.length === 2 &&
      buttons.lights.every(light=>light && typeof light === 'object' && !Array.isArray(light) &&
        (light.glow === undefined || typeof light.glow === 'boolean')),'Ongeldige verlichting van de hoofdschermknoppen.');
  }
  validateButtonActions(state,buttons);
}

/** Locate a missing icon only on failure, including unplaced library items and page defaults. */
function missingIcon(state,owner,id,side) {
  const clean=value=>typeof value==='string'?value.replace(/[<>\p{Cc}\p{Cf}]/gu,'').trim().slice(0,100):'';
  const icon=clean(id)||'?';
  const matches=page=>page?.defaultButton===owner||owner.id&&(
    side===undefined?page?.screen===owner.id:
      Array.isArray(page?.modules)&&page.modules.includes(owner.id)||Object.values(page?.parkedModules||{}).includes(owner.id));
  const panel=state.panels.find(p=>Array.isArray(p.pages)&&p.pages.some(matches));
  const page=panel?.pages.find(matches);
  const template=Array.isArray(state.pageTemplates)&&state.pageTemplates.find(t=>t===owner||t?.defaultButton===owner);
  const isDefault=page?.defaultButton===owner||template;
  // The library may contain a detached copy with the same name as a linked display.
  const entries=side===undefined?state.screens:state.modules;
  const duplicate=!panel&&!isDefault&&entries.some(item=>item!==owner&&item.name===owner.name);
  const name=isDefault?'':clean(owner.name)+(duplicate?' ('+(entries.indexOf(owner)+1)+')':'');
  const location=[clean(panel?.name),clean(page?.name)||clean(template?.name),name].filter(Boolean).join(' → ');
  if(!location)throw new Error(`Onbekend icoon “${icon}” op alle schermen.`);
  if(isDefault)throw new Error(`Onbekend icoon “${icon}” op de paginaknop van “${location}”.`);
  if(!panel&&side===undefined)throw new Error(`Onbekend icoon “${icon}” op bibliotheekscherm “${location}”.`);
  if(side===undefined)throw new Error(`Onbekend icoon “${icon}” op “${location}”.`);
  if(side===0)throw new Error(`Onbekend knopicoon “${icon}” links op “${location}”.`);
  throw new Error(`Onbekend knopicoon “${icon}” rechts op “${location}”.`);
}

/** Checks the optional value colors and icon. */
function validateValueColor(state,object,owner,side) {
  if(object.dynamicStyle!==undefined){
    const issue=ColorScale.checkStyle(object.dynamicStyle);
    required(!issue,issue);
    required(object.type==='value'&&!object.nativeMedia&&!object.rainChart&&!object.trendChart,'Ongeldige weergaveregel.');
    for(const rule of object.dynamicStyle.rules){
      if(rule.icon&&!IconLibrary.get(rule.icon))missingIcon(state,owner,rule.icon,side);
      if(rule.colorId)required(ColorPalette.resolve(state,rule.colorId),'Ongeldige icoonkleur.');
    }
  }
  const error=ColorScale.check(ColorPalette.scaleColors(state,object.colorScale));
  required(!error,error);
  if (object.valueIcon !== undefined&&!IconLibrary.get(object.valueIcon))
    missingIcon(state,owner,object.valueIcon,side);
  required(object.colorLabel===undefined || typeof object.colorLabel==='boolean','Ongeldige labelkleurinstelling.');
}
/** Checks the icon and its position for a text element. */
function validateTextIcon(state,object,owner,side) {
  if (object.textIcon === undefined) return;
  if(!IconLibrary.get(object.textIcon))missingIcon(state,owner,object.textIcon,side);
  required(object.type==='text' && !IconLibrary.isMulticolor(object.textIcon),
    'Kies een eenkleurig icoon naast de tekst.');
  required(object.textIconPosition===undefined || ['before','after'].includes(object.textIconPosition),
    'Kies vóór of achter de tekst.');
}

/** Removes retired page groups from older designs while preserving the original object. */
function normalizeRetiredGroups(state) {
  const actionFields=['actions','doubleActions','tripleActions','longpressActions'];
  const buttonDesigns=draft=>[...draft.modules,...draft.screens.map(screen=>screen.mainButtons)].filter(Boolean);
  const retiredAction=action=>typeof action==='string'&&action.startsWith('group|');
  // Drop retired authoring data from development drafts without touching ordinary designs.
  if (state.panels.some(panel=>Object.hasOwn(panel,'pageGroups')) ||
      buttonDesigns(state).some(buttons=>actionFields.some(field=>Array.isArray(buttons[field])&&buttons[field].some(retiredAction)))) {
    state=structuredClone(state);
    for (const panel of state.panels) delete panel.pageGroups;
    for (const buttons of buttonDesigns(state)) for (const field of actionFields) {
      if (Array.isArray(buttons[field])) buttons[field]=buttons[field].map(action=>retiredAction(action)?'none':action);
    }
  }
  return state;
}

/** Validates the existing design format and returns a canonical copy. */
function validateState(state) {
  const BackupFirmware = require('./BackupFirmware');
  const nativeMedia = require('./native/catalog.json');
  const BackgroundAssets = require('../settings/background-assets');
  required(state && state.version === 1, 'Onbekende configuratieversie.');
  if(state.backgroundAssets!==undefined){
    const assets=state.backgroundAssets;
    required(Array.isArray(assets)&&assets.length<=100&&assets.every(BackgroundAssets.valid)&&
      new Set(assets.map(asset=>asset.id)).size===assets.length,'Ongeldige achtergrondbibliotheek.');
  }
  for (const key of ['panels', 'screens', 'modules']) {
    required(Array.isArray(state[key]) && state[key].length <= 100, `Ongeldige ${key}.`);
    const ids = new Set();
    for (const item of state[key]) {
      required(item && typeof item.id === 'string' && item.id.length < 100 && !ids.has(item.id), `Ongeldig of dubbel ID in ${key}.`);
      required(typeof item.name === 'string' && item.name.trim().length > 0 && item.name.length <= 80, 'Elk ontwerp en paneel moet een naam hebben.');
      ids.add(item.id);
    }
  }
  const groupTypes = [
    ['screenGroups', 'screens', 'screenIds', {
      list: 'Ongeldige hoofdschermgroepen.',
      group: 'Ongeldige hoofdschermgroep.',
      membership: 'Een hoofdscherm kan in één bestaande groep staan.',
    }],
    ['moduleGroups', 'modules', 'moduleIds', {
      list: 'Ongeldige knopmodulegroepen.',
      group: 'Ongeldige knopmodulegroep.',
      membership: 'Een knopmodule kan in één bestaande groep staan.',
    }],
  ];
  for (const [key, items, ids, errors] of groupTypes) {
    const groups = state[key];
    if (groups === undefined) continue;
    const groupIds = new Set();
    const grouped = new Set();
    const itemIds = new Set(state[items].map(item => item.id));
    required(Array.isArray(groups) && groups.length <= 100, errors.list);
    for (const group of groups) {
      required(group && typeof group.id === 'string' && group.id.length > 0 && group.id.length < 100 && !groupIds.has(group.id) &&
        typeof group.name === 'string' && group.name.trim().length > 0 && group.name.length <= 80 && Array.isArray(group[ids]),
        errors.group);
      groupIds.add(group.id);
      for (const id of group[ids]) {
        required(itemIds.has(id) && !grouped.has(id), errors.membership);
        grouped.add(id);
      }
    }
  }
  ColorPalette.validate(state);
  state=normalizeRetiredGroups(state);
  const paletteIds = new Set(ColorPalette.colors(state).map(color => color.id));
  required(state.globalElements === undefined || Array.isArray(state.globalElements), 'Ongeldige gedeelde schermonderdelen.');
  for (const e of state.globalElements || []) required(e.allScreens === true, 'Een gedeeld onderdeel moet op alle schermen staan.');
  for (const s of [...state.screens, {elements: state.globalElements || []}]) {
    validateMainButtons(state,s.mainButtons);
    required(s.backgroundId===undefined || BackgroundAssets.get(state,s.backgroundId,'main'), 'Kies een achtergrond voor het hoofdscherm.');
    required(s.background === undefined || DisplayModel.validScreenSvg(s.background), 'Gebruik een zelfstandige SVG zonder scripts of externe inhoud.');
    required(Array.isArray(s.elements) && s.elements.length + Number(!!(s.backgroundId||s.background)) <= 40, 'Maximaal 40 onderdelen per hoofdscherm.');
    for (const [index,e] of s.elements.entries()) {
      if(e?.type==='artwork')required(DevicePages.validMediaImage(DevicePages.artworkTarget(e,0,DisplayModel),0),'Controleer de bron, positie en afmetingen.');
      if(!e||!DisplayModel.isShape(e)&&!['artwork','text','value','image','icon'].includes(e.type)){
        const type=require('../settings/design-support').objectType(e);
        throw new Error(s.name?`Onbekend onderdeel in ${s.name}, object ${index+1} (${type}).`:
          `Onbekend gedeeld object ${index+1} (${type}).`);
      }
      required(Number.isFinite(e.x) && e.x >= -100 && e.x <= 100 && Number.isFinite(e.y) && e.y >= -100 && e.y <= 100, 'Onderdeel valt buiten het scherm.');
      required(DisplayModel.validFit(e.textFit),'Ongeldige tekstopmaak.');
      required(!e.text || (typeof e.text === 'string' && e.text.length <= 250), 'Tekst is te lang.');
      required(DisplayModel.validFontFamily(e.fontFamily), 'Kies een beschikbaar lettertype.');
      required(e.fontSize === undefined || Number.isInteger(e.fontSize) && e.fontSize >= 1 && e.fontSize <= 5, 'Kies een beschikbare firmware-lettergrootte (1 tot 5).');
      required(e.fontPixels === undefined || ['text','value'].includes(e.type) &&
        (e.fontPixels === 'auto' || Number.isInteger(e.fontPixels) && e.fontPixels >= 1 && e.fontPixels <= 320),
        'Gebruik automatisch of 1–320 pixels als lettergrootte.');
      required(e.fontBoxHeight === undefined || e.type === 'value' && Number.isInteger(e.fontBoxHeight) &&
        e.fontBoxHeight >= 1 && e.fontBoxHeight <= 240, 'Gebruik 1–240 pixels voor de hoogte van het waardevak.');
      required(e.boxHeight === undefined || !e.rainChart && !e.trendChart && Number.isInteger(e.boxHeight) &&
        e.boxHeight >= 1 && e.boxHeight <= 240, 'Gebruik 1–240 pixels voor de hoogte van het onderdeel.');
      required(e.valueIconPosition === undefined || ['before','after','above','below'].includes(e.valueIconPosition),
        'Kies een positie voor het icoon bij de waarde.');
      required(e.align === undefined || (Number.isInteger(e.align) && e.align>=1 && e.align<=9), 'Ongeldig ankerpunt.');
      required(e.width === undefined || Number.isFinite(e.width) && e.width >= 1 && e.width <= 100, 'Breedte moet tussen 1 en 100 procent liggen.');
      required(e.rounding === undefined || e.rounding === null || Number.isInteger(e.rounding) && e.rounding >= 0 && e.rounding <= 6, 'Kies nul tot zes decimalen, of geen afronding.');
      required((e.showLabel === undefined || typeof e.showLabel === 'boolean') && (e.showUnit === undefined || typeof e.showUnit === 'boolean'), 'Ongeldige zichtbaarheid van label of eenheid.');
      required(e.hiddenOnScreens === undefined || e.allScreens === true && Array.isArray(e.hiddenOnScreens) && e.hiddenOnScreens.length <= 100 && new Set(e.hiddenOnScreens).size === e.hiddenOnScreens.length && e.hiddenOnScreens.every(id => typeof id === 'string' && id.length > 0 && id.length < 100), 'Ongeldige schermuitzonderingen.');
      required(e.allScreens === undefined || typeof e.allScreens === 'boolean', 'Ongeldige instelling voor alle schermen.');
      required(!state.screens.includes(s) || e.allScreens !== true, 'Bewaar gedeelde onderdelen op pagina 0.');
      required(e.underline === undefined || typeof e.underline === 'boolean', 'Ongeldige onderlijninstelling.');
      required(e.underlineColorId===undefined || ['text','value'].includes(e.type) && typeof e.underlineColorId==='string',
        'Ongeldige onderlijninstelling.');
      required(e.valueFormat===undefined || (['raw','local-time','grid-power','grid-positive','grid-negative','solar-today','media-time'].includes(e.valueFormat)||DisplayModel.isChargingPlanFormat(e.valueFormat)||/^weather-day-[0-4]-(short|long|relative)$/.test(e.valueFormat)),'Onbekende waardeweergave.');
      required(e.unitMode===undefined || e.type==='value' && e.unitMode==='clock','Onbekende eenheidsmodus.');
      if (e.type === 'icon') { if(!IconLibrary.get(e.icon))missingIcon(state,s,e.icon); required(e.iconColor === undefined || /^#[0-9a-f]{6}$/i.test(e.iconColor), 'Ongeldige icoonkleur.'); }
      if (e.type === 'rectangle') {
        required(Number.isInteger(e.radius ?? 0) && (e.radius ?? 0) >= 0 && (e.radius ?? 0) <= 120,
          'Gebruik 0–120 pixels voor de hoekradius.');
      }
      if (DisplayModel.isShape(e)) required(e.color === undefined || /^#[0-9a-f]{6}$/i.test(e.color), 'Ongeldige vulkleur.');
      required(e.imageAssetId===undefined || e.type==='image' && typeof e.imageAssetId==='string',
        'Kies een SVG-afbeelding uit de bibliotheek.');
      if (e.type === 'image') required(DisplayModel.validScreenSvg(BackgroundAssets.imageSvg(state,e)),
        'Gebruik een zelfstandige SVG zonder scripts of externe inhoud.');
      required(e.chartStyle===undefined || e.rainChart===true && e.chartStyle==='range', 'Onbekende grafiekstijl.');
      required(e.rainChart===undefined || e.rainChart===true && e.type==='value' && !e.nativeMedia && !e.valueIcon && !e.colorScale &&
        (e.chartStyle==='range' ? typeof e.source==='string'&&e.source.includes('|') : e.source?.endsWith('|chart_series')) && e.width>=8 && e.fontBoxHeight>=8,
        'Koppel de grafiek aan een geldige gegevensbron.');
      required(e.trendChart===undefined || e.trendChart===true && e.type==='value' &&
        !e.rainChart && !e.nativeMedia && !e.valueIcon && !e.colorScale && e.width>=8 && e.fontBoxHeight>=8,
        'Ongeldig trendgrafiekvak.');
      validateValueColor(state,e,s);
      validateTextIcon(state,e,s);
      if(e.type==='value'&&e.nativeMedia) {
        const error=DisplayModel.checkIconValues(e.nativeMedia,choice=>choice &&
          ['icon','image','imageId'].filter(key=>choice[key]!==undefined).length===1 &&
          ((choice.icon!==undefined&&(IconLibrary.get(choice.icon)||missingIcon(state,s,choice.icon)))||nativeMedia.images.includes(choice.image)||
           Number.isInteger(choice.imageId)&&choice.imageId>=128&&choice.imageId<=159));
        required(!error,error);
      }
      if (e.type === 'value' || e.type === 'text') required(DisplayModel.validTextAlignment(e.textAlign)&&DisplayModel.validVerticalAlignment(e.verticalAlign),'Ongeldige tekstuitlijning.');
      if (e.type === 'value') required(typeof e.source === 'string' && e.source.includes('|'), 'Selecteer een echte Homey-gegevensbron bij iedere waarde.');
      if(e.type==='value'&&MqttModel.isMqtt(e.source)){
        const config=MqttModel.decode(e.source),error=MqttModel.check(config);required(!error,error);
        required(!e.valueFormat||e.valueFormat==='raw','Kies de standaardweergave voor een MQTT-waarde.');
      }
    }
  }
  // The unplaced default is appearance only. Validate it through the normal layout rules.
  const owners=[...(state.pageTemplates||[]),...state.panels.flatMap(p=>Array.isArray(p.pages)?p.pages:[])];
  const defaults=owners.filter(owner=>owner?.defaultButton!==undefined).map(owner=>owner.defaultButton);
  for(const item of defaults){
    required(item&&typeof item.left==='string'&&Array.isArray(item.actions)&&item.actions.length===2&&
      item.actions.every(action=>action==='none')&&Array.isArray(item.buttonLayouts)&&item.buttonLayouts[0]&&
      !item.actionTemplates&&!item.doubleActions&&!item.tripleActions&&!item.longpressActions&&!item.nativeViews,
      'Ongeldige knopindeling.');
  }
  for (const m of [...state.modules,...defaults]) {
    required(m.top === undefined || typeof m.top === 'string', 'Ongeldig label.');
    if (m.topLabels !== undefined) {
      required(Array.isArray(m.topLabels) && m.topLabels.length === 2 && m.topLabels.every(label => typeof label === 'string'), 'Gebruik twee tekstvelden voor de labels.');
    }
    for (const field of ['icons','iconsOn','iconColors','iconColorsOn']) if (m[field] !== undefined) required(Array.isArray(m[field]) && m[field].length === 2, 'Een knopmodule heeft twee icoonvelden.');
    for (const side of [0,1]) {
      const off=m.icons?.[side],on=m.iconsOn?.[side];
      if(off!=null&&!IconLibrary.get(off))missingIcon(state,m,off,side);
      if(on!=null&&on!==''&&!IconLibrary.get(on))missingIcon(state,m,on,side);
    }
    for (const color of [...(m.iconColors || []), ...(m.iconColorsOn || [])]) required(color == null || /^#[0-9a-f]{6}$/i.test(color), 'Ongeldige icoonkleur.');
    required(Array.isArray(m.actions) && m.actions.length === 2, 'Een knopmodule heeft twee acties.');
    if(m.actionTemplates!==undefined) {
      required(Array.isArray(m.actionTemplates)&&m.actionTemplates.length===2,'Gebruik twee voorbeeldacties per knopmodule.');
      for(const [side,template]of m.actionTemplates.entries())if(template!==null) {
        const error=ButtonFaces.checkActionTemplate(template);required(!error,error);
        required(m.actions[side]==='none','Een voorbeeldactie mag geen gekoppeld apparaat hebben.');
      }
    }
    for (const field of ['doubleActions','tripleActions']) {
      if (m[field]!==undefined)
        required(Array.isArray(m[field]) && m[field].length===2, 'Gebruik twee acties per kliktype.');
    }
    validateButtonActions(state,m);
    if(m.backgroundIds!==undefined){
      required(Array.isArray(m.backgroundIds)&&m.backgroundIds.length===2&&
        m.backgroundIds.every(id=>id===null||BackgroundAssets.get(state,id,'button')),
        'Kies een achtergrond voor het knopscherm.');
    }
    for (const field of ['measurements','faceColors','faceColorsOn','facePulseColors','textsOn','buttonLayouts']) {
      if (m[field] !== undefined) required(Array.isArray(m[field]) && m[field].length === 2, 'Gebruik twee weergavevelden per knopmodule.');
    }
    required((m.textsOn || []).every(text => text == null || typeof text === 'string' && text.length <= 80), 'Knoptekst mag maximaal 80 tekens bevatten.');
    for (const side of m.actions.keys()) {
      const measure = ButtonFaces.measurement(m, side);
      if (measure !== null) {
        const error = ButtonFaces.checkMeasurement(measure);
        required(!error, error);
        validateValueColor(state,measure,m,side);
      }
      const layout = m.buttonLayouts?.[side];
      if (layout != null && !measure) {
        const off = String(m[side ? 'right' : 'left'] ?? '');
        const texts = [off,m.textsOn?.[side] ?? off];
        const error = ButtonFaces.checkLayout(layout, ButtonFaces.topLabel(m,side), texts);
        // Preserve the layout validator's other errors and avoid rescanning valid layouts.
        if(error&&layout.type===5&&Array.isArray(layout.objects)){
          for(const object of layout.objects){
            const id=object?.type==='icon'?object.icon:object?.type==='value'?object.valueIcon:undefined;
            if(id&&!IconLibrary.get(id))missingIcon(state,m,id,side);
          }
        }
        required(!error,error);
        if (layout.type===5) for (const object of layout.objects) {
          if(object.type==='artwork')required(DevicePages.validMediaImage(DevicePages.artworkTarget(object,1,DisplayModel),1),'Controleer de bron, positie en afmetingen.');
          validateTextIcon(state,object,m,side);
          if (object.type==='value') validateValueColor(state,object,m,side);
        }
      }
      for (const id of ButtonFaces.colorRefs(m, side)) {
        required(id == null || id === '' || paletteIds.has(id), 'Kies een bestaande paletkleur voor het knopscherm.');
      }
    }
  }
  for (const p of state.panels) {
    validatePanel(p);
    if(p.pinSettings!==undefined){
      const settings=p.pinSettings;
      const hasLength=Object.hasOwn(settings||{},'length');
      required(settings&&DevicePages.pinFieldValid(settings.instruction,80)&&
        (!hasLength||DevicePages.pinLengths.includes(settings.length))&&
        DevicePages.pinCredentialsValid(settings.credentials,settings.length)&&
        Object.keys(settings).length===(hasLength?3:2),'Ongeldige paneelpincodes.');
    }
    required(p.backupFirmware===undefined||BackupFirmware.build(p.backupFirmware)>0,'De firmwareversie in de configuratieback-up wordt niet ondersteund.');
    required(p.mainColor === undefined || /^#[0-9a-fA-F]{6}$/.test(p.mainColor), 'Ongeldige paneelkleur.');
    required(Number.isInteger(p.count) && p.count >= 0 && p.count <= DevicePages.MAX_BARS, 'Kies nul tot vijf knopmodules.');
    required(Array.isArray(p.pages) && p.pages.length >= 1 && p.pages.length <= DevicePages.MAX_PAGES, 'Gebruik 1 tot 64 pagina’s per paneel.');
    if (p.barSlots !== undefined)
      required(Array.isArray(p.barSlots) && p.barSlots.length===p.count &&
        p.barSlots.every((slot,i)=>Number.isInteger(slot) && slot>=1 && slot<=DevicePages.MAX_BARS && (i===0 || p.barSlots[i-1]<slot)),
        'Ongeldige aansluitingen voor de knopmodules.');
    required(p.startPageId === undefined || p.pages.some(page=>page.enabled && page.id===p.startPageId),
      'Kies een actieve startpagina op dit paneel.');
    const ids = new Set();
    for (const pg of p.pages) {
      required(pg.brightness===undefined||Number.isInteger(pg.brightness)&&pg.brightness>=0&&pg.brightness<=100,
        'Helderheid moet tussen 0 en 100 procent liggen.');
      required(pg.buttonLabelPosition===undefined||['top','bottom'].includes(pg.buttonLabelPosition),'Ongeldige labelpositie.');
      if(pg.mediaImages!==undefined)required(Array.isArray(pg.mediaImages)&&pg.mediaImages.length<=32&&pg.mediaImages.every(item=>DevicePages.validMediaImage(item,p.count)),'Ongeldige media-afbeelding.');
      required(typeof pg.id === 'string' && !ids.has(pg.id), 'Dubbele pagina-ID.'); ids.add(pg.id);
      required(typeof pg.name === 'string' && pg.name.trim().length > 0 && pg.name.length <= 80, 'Geef elke pagina een naam.');
      required(typeof pg.enabled === 'boolean' && Array.isArray(pg.modules) && pg.modules.length <= DevicePages.MAX_BARS, 'Ongeldige pagina.');
      required(pg.screen === null || state.screens.some(s => s.id === pg.screen),
        'Een pagina verwijst naar een ontbrekend scherm.');
      if (pg.parkedModules !== undefined)
        required(pg.parkedModules && typeof pg.parkedModules==='object' && !Array.isArray(pg.parkedModules) &&
          Object.entries(pg.parkedModules).every(([slot,id])=>/^[1-5]$/.test(slot) && state.modules.some(m=>m.id===id)),
          'Ongeldige bewaarde knopmodules.');
      for (const id of pg.modules) required(!id || state.modules.some(m => m.id === id), 'Een knopmodule ontbreekt.');
    }
  }
  const pageError=DevicePages.check(state);
  if(pageError&&Array.isArray(state.pageTemplates)){
    for(const template of state.pageTemplates){
      if(template?.buttonIcon&&!IconLibrary.get(template.buttonIcon))missingIcon(state,template,template.buttonIcon,0);
    }
  }
  required(!pageError,pageError);
  // This is the Studio workspace limit. The compiled design has its own panel limit.
  required(new TextEncoder().encode(JSON.stringify(state)).length <= 4 * 1024 * 1024, 'De configuratie is te groot.');
  const validated=clone(state);
  stripRetiredAccess(validated);
  for (const panel of validated.panels) {
    if (panel.deviceSettings) delete panel.deviceSettings.displayButtonEvents;
  }
  for (const screen of [...validated.screens,{elements:validated.globalElements||[]}]) {
    screen.elements.forEach((element,index)=>{
      if (element.align!==undefined && element.align!==1) screen.elements[index]=DisplayModel.normalize(element);
    });
  }
  return validated;
}

/** Normalizes stored screen elements and optionally drops the obsolete backup source field. */
function normalizeEditorElements(state,{stripSource=false}={}) {
  stripRetiredAccess(state);
  const normalize=element=>{
    const normalized=DisplayModel.normalize(element);
    if(stripSource)delete normalized.src;
    return normalized;
  };
  for (const screen of state.screens||[]) {
    if (Array.isArray(screen.elements)) screen.elements=screen.elements.map(normalize);
  }
  if(Array.isArray(state.globalElements))state.globalElements=state.globalElements.map(normalize);
}

/** Removes obsolete physical lock settings from an owned design or archive copy. */
function stripRetiredAccess(state) {
  for (const panel of state.panels||[]) {
    delete panel.authentication;
    for (const page of panel.pages||[]) if (page.defaultButton) delete page.defaultButton.authenticationRequired;
  }
  for (const template of state.pageTemplates||[]) if (template.defaultButton) delete template.defaultButton.authenticationRequired;
  for (const item of state.modules||[]) delete item.authenticationRequired;
  for (const screen of state.screens||[]) if (screen.mainButtons) delete screen.mainButtons.authenticationRequired;
  return state;
}

module.exports={stripRetiredAccess,validateState,normalizeRetiredGroups,normalizeEditorElements};
