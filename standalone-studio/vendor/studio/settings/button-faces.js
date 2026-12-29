/* Shared display settings for the two screens on a Button+ BAR. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./icon-library'), require('./color-palette'), require('./numeric-actions'), require('./display-model'), require('./mqtt-model'), require('./background-assets'));
  } else {
    root.ButtonFaces = factory(root.IconLibrary, root.ColorPalette, root.NumericActions, root.DisplayModel, root.MqttModel, root.BackgroundAssets);
  }
})(globalThis, function(IconLibrary, ColorPalette, NumericActions, DisplayModel, MqttModel, BackgroundAssets) {
  'use strict';

  function actionGesture(target) { return /^action(?:-(double|triple|longpress))?$/.test(target) ? (target.split('-')[1]||'click') : null; }

  function action(module,side,gesture='click') {
    if(gesture!=='click')return module?.[gesture+'Actions']?.[side]||'none';
    const actual=module?.actions?.[side]||'none',template=module?.actionTemplates?.[side];
    if(actual!=='none'||!template)return actual;
    return template.type==='toggle'?`toggle||${template.capability}`:`${template.type}||${template.capability}|${template.value??''}`;
  }
  function setAction(module,side,value,gesture='click') {
    if(gesture!=='click') {
      const field=gesture+'Actions';
      if(value!=='none'||module[field]) {
        module[field]??=['none','none'];
        module[field][side]=value;
        if(module[field].every(action=>action==='none'))delete module[field];
      }
      return;
    }
    const [type,id,capability,amount]=value.split('|');
    if (type!=='adjust' && module.holdSteps) module.holdSteps[side]=null;
    if (type==='adjust' && module.longpressActions) setAction(module,side,'none','longpress');
    module.actionTemplates??=[null,null];
    if(['toggle','adjust','set'].includes(type)&&!id) {
      module.actions[side]='none';
      module.actionTemplates[side]={type,capability:capability||'',...(type==='toggle'?{}:{value:amount?.trim()?Number(amount):''})};
    }else {module.actions[side]=value;module.actionTemplates[side]=null;}
  }
  const gestures = ['click','double','triple','longpress'];
  const isAlternateAction = value => value === 'none' ||
    /^(?:adjust|set|mqtt|toggle|on|off|flow|advancedflow)\|/.test(value);
  const hasAlternateActions = buttons => buttons?.useOnAlternate === true;
  function checkAlternateActions(buttons) {
    return [0,1].some(side=>gestures.some(gesture=>!isAlternateAction(action(buttons,side,gesture))))
      ? 'Gebruik apparaat-, Flow- of MQTT-acties op de zijknoppen van een alternatief hoofdscherm.' : '';
  }
  function pageTarget(value) {
    return typeof value==='string' && value.startsWith('page|') ? value.slice(5) : null;
  }
  function pageNumber(panel,value) {
    const target=pageTarget(value);
    return target?(panel?.pages||[]).filter(page=>page.enabled).findIndex(page=>page.id===target)+1:0;
  }
  function parseScreenAction(value) {
    const match = typeof value === 'string' && /^screen\|([^|]+)(?:\|(current|screen))?$/.exec(value);
    return match ? {target:match[1],sideButtons:match[2]} : null;
  }
  const screenTarget = value => parseScreenAction(value)?.target ?? null;
  const screenAction = (target, sideButtons) => 'screen|'+target+(sideButtons ? '|'+sideButtons : '');
  function usesScreenButtons(value, screen) {
    const route = parseScreenAction(value);
    return route?.sideButtons === 'screen' || Boolean(route && !route.sideButtons && hasAlternateActions(screen?.mainButtons));
  }
  function screenActions(buttons) {
    return [0,1].flatMap(side => gestures.flatMap(gesture => {
      const value = action(buttons,side,gesture), target = screenTarget(value);
      return target ? [{side,gesture,target,value}] : [];
    }));
  }
  function pageScreenIds(state, page, includeParked = false) {
    const main = state.screens.find(screen=>screen.id===page.screen)?.mainButtons;
    const moduleIds = [...(page.modules || []),...(includeParked ? Object.values(page.parkedModules || {}) : [])];
    const buttons = [main,...moduleIds.map(id=>state.modules.find(module=>module.id===id))];
    return [page.screen,...(Array.isArray(page.mainSheets)?page.mainSheets:[]),...buttons.flatMap(button=>screenActions(button).map(action=>action.target))];
  }
  function remapScreenActions(buttons, remap) {
    for (const {side,gesture,target,value} of screenActions(buttons)) {
      if (!remap.has(target)) continue;
      const replacement = remap.get(target);
      buttons[gesture==='click' ? 'actions' : gesture+'Actions'][side] = replacement ? screenAction(replacement,parseScreenAction(value).sideButtons) : 'none';
    }
  }
  function checkActionTemplate(template) {
    if(!template||typeof template!=='object'||!['toggle','adjust','set'].includes(template.type)||typeof template.capability!=='string'||!/^[a-zA-Z0-9_.-]{0,80}$/.test(template.capability))return 'Ongeldige voorbeeldactie.';
    if(template.type!=='toggle'&&(!Number.isFinite(template.value)||(template.type==='adjust'&&template.value===0)))return 'Vul een geldige stap of doelwaarde in.';
    return '';
  }
  const hasStates = (module, side) => action(module,side).startsWith('toggle|');
  const hasMultiClick = (module, side) => ['double','triple'].some(gesture=>action(module,side,gesture)!=='none');
  const canAssignLongPress = (module, side) => !action(module,side).startsWith('adjust|');
  const defersNavigation = (module, side) => hasMultiClick(module,side) || action(module,side,'longpress')!=='none';
  const measurement = (module, side) => module?.measurements?.[side] ?? null;
  const isMeasurement = (module, side) => measurement(module, side) !== null;
  const supportsPulse = (module, side) => NumericActions.isType(action(module,side).split('|')[0]);
  function face(state, module, side, on) {
    const active = on && hasStates(module, side);
    const icon = IconLibrary.buttonIcon(module, side, active);
    const baseText = String(module?.[side ? 'right' : 'left'] ?? '');
    const text = active ? module.textsOn?.[side] ?? baseText : baseText;
    const field = active ? 'faceColorsOn' : 'faceColors';
    const id = icon ? module?.[field]?.[side] ?? null : null;
    const legacyColor = icon ? IconLibrary.buttonIconColor(module, side, active) : null;
    const color = id ? ColorPalette.resolve(state, id) : (id === null ? legacyColor : null);
    return {icon, text, color, id, legacyColor};
  }

  const layouts = [
    {id:1, name:'Alleen vaste tekst'},
    {id:2, name:'Alleen vast icoon'},
    {id:3, name:'Vast icoon met vast label', label:true},
    {id:4, name:'Vaste tekst met vast label', label:true},
    {id:5, name:'Vrije indeling'},
  ];
  const isIconLayout = type => type === 2 || type === 3;
  const hasLabel = type => type === 3 || type === 4;
  const maxSize = type => type === 5 ? 160 : hasLabel(type) ? 50 : 72;
  const defaultFontFamily = 'inter-tight';
  function newLayout(type = 1) {
    return {type,size:'auto',fontFamily:defaultFontFamily,labelFontFamily:defaultFontFamily};
  }
  function layout(module, side) {
    const saved = module?.buttonLayouts?.[side];
    if (saved) return saved;
    const label = DisplayModel.topLabels(module)[side];
    return {type:IconLibrary.buttonIcon(module,side,false) ? (label ? 3 : 2) : (label ? 4 : 1),size:'auto'};
  }
  function layoutFace(state, module, side, on) {
    const original = face(state,module,side,on);
    const selected = module?.buttonLayouts?.[side];
    if (!selected || isMeasurement(module,side)) return original;
    if (!isIconLayout(selected.type)) return {...original, icon:null, color:ColorPalette.fieldColor(state,selected)};
    if (original.icon) return original;
    const field = on && hasStates(module,side) ? 'faceColorsOn' : 'faceColors';
    const id = module[field]?.[side] ?? null;
    return {...original,icon:'sun',id,color:id ? ColorPalette.resolve(state,id) : '#FFFFFF'};

  }
  function topLabel(module, side) {
    const measureLabel = measurement(module,side)?.topLabel;
    if (measureLabel !== undefined) return measureLabel.trim();
    const selected = module?.buttonLayouts?.[side];
    if (!selected || isMeasurement(module,side)) return DisplayModel.topLabels(module)[side];
    return hasLabel(selected.type) ? (module.topLabels?.[side] ?? module.top ?? '').trim() : '';
  }
  function validSize(size, max) {
    return size === 'auto' || Number.isInteger(size) && size >= 1 && size <= max;
  }
  const validColor = color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
  const byteLength = value => new TextEncoder().encode(value.normalize('NFC')).length;
  function validText(value, max, fit) {
    return !Array.from(value).some(char => {
      const code = char.codePointAt(0);
      return (code < 32 && !(fit && code===10)) || code === 127 || (code >= 0xd800 && code <= 0xdfff);
    }) && byteLength(value) <= max;
  }
  function checkLayout(selected, label, texts = []) {
    if (!selected || !layouts.some(entry=>entry.id===selected.type) || !validSize(selected.size,maxSize(selected.type)) ||
        (selected.color !== undefined && !validColor(selected.color)) ||
        (selected.labelColor !== undefined && !validColor(selected.labelColor))) return 'Ongeldige knopindeling.';
    if (!DisplayModel.validFit(selected.textFit) || !DisplayModel.validFit(selected.labelFit) || !DisplayModel.validFontFamily(selected.fontFamily) || !DisplayModel.validFontFamily(selected.labelFontFamily) ||
        selected.labelSize !== undefined && !validSize(selected.labelSize,50)) return 'Ongeldig lettertype of labelgrootte.';
    if (hasLabel(selected.type) && (!label?.trim() || !validText(label,24,selected.labelFit)))
      return 'Vul een label in.';
    if ([1,4].includes(selected.type) && texts.some(text=>!validText(text,48,selected.textFit)))
      return 'Knoptekst mag maximaal 48 UTF-8-bytes bevatten.';
    if (selected.type !== 5) return '';
    if (!Array.isArray(selected.objects)) return 'Ongeldige knopindeling.';
    for (const o of selected.objects) {
      if (!o || ![o.x,o.y,o.width,o.height].every(Number.isInteger) || o.x<0 || o.y<0 ||
          o.width<1 || o.height<1 || o.x+o.width>160 || o.y+o.height>80)
        return 'Een object moet binnen het knopscherm van 160 × 80 pixels vallen.';
      if(o.type==='artwork')continue;
      if (o.type==='rectangle'||o.type==='circle') {
        if(o.colorId===undefined&&!validColor(o.color)||o.type==='rectangle'&&
           o.radius!==undefined&&(!Number.isInteger(o.radius)||o.radius<0||o.radius>40))return 'Ongeldige vulkleur of hoekradius.';
        continue;
      }
      if (!DisplayModel.validFit(o.textFit) || !DisplayModel.validFontFamily(o.fontFamily)) return 'Ongeldig lettertype.';
      if (!validSize(o.size,160) || o.colorId===undefined && !validColor(o.color)) return 'Ongeldige grootte of kleur van het knopobject.';
      if (['text','value'].includes(o.type)&&(!DisplayModel.validTextAlignment(o.textAlign)||!DisplayModel.validVerticalAlignment(o.verticalAlign))) return 'Ongeldige tekstuitlijning.';
      if (o.type==='value') {
        if (o.valueIcon&&!IconLibrary.get(o.valueIcon)||o.valueIconPosition!==undefined&&
            !['before','after','above','below'].includes(o.valueIconPosition))return 'Ongeldig icoon.';
        const error=checkMeasurement(o);
        if (error) return error;
        continue;
      }
      if (o.type==='text' && typeof o.text==='string' && o.text.trim() && validText(o.text,48,o.textFit)) continue;
      if (o.type==='icon' && IconLibrary.get(o.icon)) continue;
      if (o.type==='image' && BackgroundAssets.validSvg(o.svg)) continue;
      return 'Vul geldige tekst, een icoon of een zelfstandige SVG in.';
    }
    return '';
  }

  function unit(measure, capability) {
    if (measure.showUnit === false) return '';
    return measure.unit || (capability && NumericActions.scale(capability) === 100 ? '%' : capability?.units || '');
  }

  function measureValue(measure, capability, rawValue, dateTime) {
    if (measure.valueFormat && measure.valueFormat !== 'raw' && !MqttModel.isMqtt(measure.source))
      return {text:DisplayModel.value({type:'value',valueFormat:measure.valueFormat}, {...capability,value:rawValue},dateTime)};
    if (capability && ['string','enum','boolean','text'].includes(capability.type) ||
        MqttModel.isMqtt(measure.source) && MqttModel.decode(measure.source)?.type==='text')
      return {text:DisplayModel.value({type:'value'}, {...capability,type:capability?.type,value:rawValue})};
    const value = Number.isFinite(rawValue) ? rawValue * NumericActions.scale(capability) : null;
    const text = value === null ? '—' : [(measure.decimals === null ? String(value) : value.toFixed(measure.decimals)).replace('.', ','), unit(measure, capability)].filter(Boolean).join(' ');
    return {text};
  }

  const lampOffColor='#A6B7C3', lampOnColor='#FFD17B';
  function lampSources(source) {
    const match=/^([^|]+)\|onoff(\..+)?$/.exec(source || '');
    if(!match)return {};
    const [ ,device,suffix='']=match;
    return Object.fromEntries(['hue','saturation','temperature','mode'].map(key=>
      [key,`${device}|light_${key}${suffix}`]));
  }

  function lampColor(value, related={}) {
    if(typeof value==='string'){
      if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase();
      if (value==='on') return lampOnColor;
    }
    if(value!==true)return 'off';
    const hex=channels=>'#'+channels.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase();
    const fraction=n=>Math.max(0,Math.min(1,n));
    const {hue,saturation,temperature,mode}=related;
    if(Number.isFinite(temperature) && (mode==='temperature'||!Number.isFinite(hue))){
      const t=fraction(temperature);
      return hex([255-85*t,179+34*t,105+150*t]);
    }
    if(!Number.isFinite(hue))return lampOnColor;
    const strength=fraction(Number.isFinite(saturation)?saturation:1);
    return hex([5,3,1].map(offset=>{
      const phase=(offset+6*fraction(hue))%6;
      return 255*(1-strength*Math.max(0,Math.min(phase,4-phase,1)));
    }));
  }

  function measurementDraft(source='',topLabel='') {
    return {source,unit:'',decimals:1,topLabel,fontFamily:defaultFontFamily,labelFontFamily:defaultFontFamily};
  }

  function checkMeasurement(measure) {
    if(MqttModel.isMqtt(measure?.source)){
      const error=MqttModel.check(MqttModel.decode(measure.source));if(error)return error;
    }
    if (!measure || typeof measure !== 'object' || typeof measure.source !== 'string' || !/^[^|]+\|[^|]+$/.test(measure.source)) {
      return 'Kies een gegevensbron voor elke waarde.';
    }
    if (typeof measure.unit !== 'string' || measure.unit.length > 16 ||
        measure.decimals !== null && (!Number.isInteger(measure.decimals) || measure.decimals < 0 || measure.decimals > 6)) {
      return 'Gebruik maximaal 16 tekens voor de eenheid en nul tot zes decimalen.';
    }
    if (measure.showUnit !== undefined && typeof measure.showUnit !== 'boolean' ||
        measure.valueFormat !== undefined && !['raw','local-time','grid-power'].includes(measure.valueFormat)) {
      return 'Ongeldige waardeweergave.';
    }
    if (!DisplayModel.validFit(measure.textFit) || !DisplayModel.validFit(measure.labelFit) || !DisplayModel.validFontFamily(measure.fontFamily) || !DisplayModel.validFontFamily(measure.labelFontFamily) ||
        measure.labelSize !== undefined && !validSize(measure.labelSize,50)) return 'Ongeldig lettertype of labelgrootte.';
    if (measure.topLabel !== undefined &&
        (typeof measure.topLabel !== 'string' || !validText(measure.topLabel.trim(),24,measure.labelFit)))
      return 'Gebruik maximaal 24 UTF-8-bytes voor het label.';
    if (measure.size !== undefined && !validSize(measure.size,160) ||
        measure.textColor !== undefined && !validColor(measure.textColor)) return 'Ongeldige grootte of kleur van de waarde.';
    return '';
  }

  function colorRefs(module, side) {
    if (isMeasurement(module, side)) return [];
    const selected = module?.buttonLayouts?.[side];
    const off = selected ? isIconLayout(selected.type) : IconLibrary.buttonIcon(module, side, false);
    const on = hasStates(module, side) && (selected ? off : IconLibrary.buttonIcon(module, side, true));
    return [off && module.faceColors?.[side], on && module.faceColorsOn?.[side],
      off && supportsPulse(module, side) && module.facePulseColors?.[side]].filter(Boolean);
  }

  function deviceModuleLayouts(capability) {
    const layouts = [];
    if (capability.type === 'boolean' && capability.setable) {
      if (capability.getable) layouts.push('left','right');
      layouts.push('switch-pair');
    }
    if (NumericActions.supports(capability, 'adjust')) layouts.push('adjust-pair');
    if (capability.id.split('.')[0] === 'windowcoverings_set' && NumericActions.supports(capability, 'set'))
      layouts.unshift('cover-pair');
    if (DisplayModel.isReadableValue(capability)) layouts.push('read-left','read-right');
    return layouts;
  }

  function deviceModuleLabel(zone, deviceName) {
    const clean = text => String(text ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/[\ud800-\udfff]/gu, '').trim().replace(/\s+/g, ' ');
    const fitWords = (text, limit) => {
      const words = [];
      let length = 0;
      for (const word of text.split(' ')) {
        const next = byteLength(word) + (words.length ? 1 : 0);
        if (length + next > limit) break;
        words.push(word);
        length += next;
      }
      return words.join(' ');
    };

    const room = clean(zone);
    const device = clean(deviceName);
    const roomLabel = fitWords(room, 24);
    if (!roomLabel) return fitWords(device, 24);

    const roomKey = room.toLowerCase();
    const deviceKey = device.toLowerCase();
    let name = device;
    if (deviceKey === roomKey) return roomLabel;
    if (deviceKey.startsWith(roomKey + ' ')) name = device.slice(room.length + 1);
    else if (deviceKey.endsWith(' ' + roomKey)) name = device.slice(0, -room.length - 1);

    const separator = ' · ';
    const deviceLabel = fitWords(name, 24 - byteLength(roomLabel + separator));
    return deviceLabel ? roomLabel + separator + deviceLabel : roomLabel;
  }

  const deviceModuleIconColours = {
    bulb:'#83D9FF',
    'bulb-on':'#FFDE65',
    'volume-down':'#86BAFF',
    'volume-up':'#87F1A5',
    'dimmer-down':'#FFAC75',
    'brightness-up':'#FFE168',
    'shutter-fully-open':'#7FE9B2',
    'shutter-open':'#7FE9B2',
    'shutter-closed':'#FFD177',
    minus:'#FFAD79',
    plus:'#71E4FF',
  };

  function deviceModuleIconColour(icon, on) {
    if (IconLibrary.isMulticolor(icon)) return null;
    if (icon === 'power') return on ? '#87F1A5' : '#FF8C86';
    return deviceModuleIconColours[icon] ?? '#83D9FF';
  }

  function deviceModuleDraft(device, capability, layout, zone, translate) {
    if (!deviceModuleLayouts(capability).includes(layout)) return null;
    const kind = capability.id.split('.')[0];
    const target = device.id + '|' + capability.id;
    const safe = text => text.normalize('NFC').replace(/[\u0000-\u001f\u007f\ud800-\udfff]/gu, '').trim();
    const label = deviceModuleLabel(zone, device.name);
    const name = [...safe(device.name + ' · ' + capability.title)].slice(0, 50).join('').trim();
    if (layout === 'read-left' || layout === 'read-right') {
      const measure = {...measurementDraft(target,label),labelSize:'auto'};
      return {name,left:translate('Linker knop'),right:translate('Rechter knop'),
        topLabels:['',''],actions:['none','none'],
        measurements:layout==='read-left'?[measure,null]:[null,measure]};
    }
    const isLight = device.class === 'light' || device.capabilities.some(cap => /^(dim|light_hue|light_temperature)(\.|$)/.test(cap.id));
    const offIcon = isLight ? 'bulb' : 'power';
    const onIcon = isLight ? 'bulb-on' : 'power';
    const button = (command, text, icon, amount, activeIcon = icon) => ({
      action: command + '|' + target + (amount === undefined ? '' : '|' + amount),
      text: translate(text), icon, activeIcon,
    });
    let sides;
    if (layout === 'left' || layout === 'right') {
      const toggle = button('toggle', 'Aan/uit', offIcon, undefined, onIcon);
      sides = layout === 'left' ? [toggle, null] : [null, toggle];
    } else if (layout === 'switch-pair') {
      sides = [button('on', 'Aan', onIcon), button('off', 'Uit', offIcon)];
    } else if (layout === 'cover-pair') {
      const scale = NumericActions.scale(capability);
      sides = [
        button('set', 'Open', 'shutter-fully-open', (capability.max ?? 1) * scale),
        button('set', 'Dicht', 'shutter-closed', (capability.min ?? 0) * scale),
      ];
    } else {
      const scale = NumericActions.scale(capability);
      const range = (capability.max - capability.min) * scale;
      const defaults = {
        volume_set: [5, 'Zachter', 'Harder', 'volume-down', 'volume-up'],
        dim: [10, 'Dimmen', 'Feller', 'dimmer-down', 'brightness-up'],
        light_hue: [0.05, 'Verlagen', 'Verhogen', 'minus', 'plus'],
        light_saturation: [5, 'Minder kleurverzadiging', 'Meer kleurverzadiging', 'color-saturation-down', 'color-saturation-up'],
        light_temperature: [0.05, 'Verlagen', 'Verhogen', 'minus', 'plus'],
      };
      const fallback = Number.isFinite(range) && range > 0 && range < 10 ? range / 10 : 1;
      const [step, down, up, downIcon, upIcon] = defaults[kind] ?? [fallback, 'Verlagen', 'Verhogen', 'minus', 'plus'];
      const relative = capability.relative;
      const amount = limit => Number(Math.min(step, limit).toPrecision(12));
      sides = [
        button('adjust', down, downIcon, -amount(relative ? -relative.min * scale : Infinity)),
        button('adjust', up, upIcon, amount(relative ? relative.max * scale : Infinity)),
      ];
    }
    return {
      name,
      left: sides[0]?.text ?? translate('Linker knop'),
      right: sides[1]?.text ?? translate('Rechter knop'),
      topLabels: sides.map(side => side ? label.trim() : ''),
      actions: sides.map(side => side?.action ?? 'none'),
      icons: sides.map(side => side?.icon ?? null),
      iconsOn: sides.map(side => side?.activeIcon ?? null),
      iconColors: sides.map(side => side ? deviceModuleIconColour(side.icon, side.action.startsWith('on|')) : null),
      iconColorsOn: sides.map(side => side ? deviceModuleIconColour(side.activeIcon,
        side.action.startsWith('on|') || side.action.startsWith('toggle|')) : null),
      buttonLayouts: sides.map(side => side ? (label ? {...newLayout(3),labelSize:'auto'} : newLayout(2)) : newLayout()),
    };
  }

  return {actionGesture,action,setAction,checkAlternateActions,parseScreenAction,screenAction,screenTarget,usesScreenButtons,pageTarget,pageNumber,screenActions,pageScreenIds,remapScreenActions,checkActionTemplate,hasStates,hasMultiClick,canAssignLongPress,defersNavigation, measurement, isMeasurement, supportsPulse, face, unit, measureValue, measurementDraft, checkMeasurement, lampSources, lampColor, lampOffColor, lampOnColor, colorRefs, layouts, defaultFontFamily, newLayout, layout, layoutFace, topLabel, isIconLayout, hasLabel, maxSize, checkLayout, deviceModuleLayouts, deviceModuleDraft};
});
