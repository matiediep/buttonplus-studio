'use strict';
const DisplayModel = require('../settings/display-model');
const IconLibrary = require('../settings/icon-library');
const ButtonFaces = require('../settings/button-faces');
const {renderFace} = require('./StudioButtonText');
const {validateState,normalizeRetiredGroups} = require('./StudioDesignModel');
const ColorPalette = require('../settings/color-palette');
const MqttModel = require('../settings/mqtt-model');
const SystemValues = require('../settings/system-values');
const BackgroundAssets = require('../settings/background-assets');
const clone = value => JSON.parse(JSON.stringify(value));
const required = (condition, message) => { if (!condition) throw new Error(message); };

function displayItem(state,e,page) {
  const [device, capability] = e.type === 'value' ? e.source.split('|') : ['none', ''];
  const mqttText=MqttModel.isMqtt(e.source)&&MqttModel.decode(e.source)?.type==='text';
  // System sources are strings: firmware rounding would parse an IP as a decimal.
  const textValue=mqttText || device===SystemValues.id;
  return {
    device, capability,
    isSvg: e.type === 'image' || e.type === 'icon',
    valueFormat: e.valueFormat,
    label: '',
    text: e.type === 'icon' ? IconLibrary.svg(e.icon,ColorPalette.fieldColor(state,e,'iconColor','#ffffff'),IconLibrary.displaySize(e.width)) :
      e.type === 'image' ? BackgroundAssets.imageSvg(state,e) : e.text || '',
    unit: mqttText ? '' : DisplayModel.unit(e),
    hideUnit: mqttText || e.showUnit === false || e.unitMode === 'clock',
    align: 1,
    xPos: String(e.x),
    yPos: String(e.y),
    width: String(e.width ?? (e.type === 'icon' ? 20 : e.type === 'image' ? 45 : 90)),
    fontSize: String(DisplayModel.fontId(e)),
    rounding: textValue || e.rounding === null ? null : String(e.rounding ?? 1),
    page: String(page),
    boxType: e.underline === true ? '0' : '1',
    brokerId: 'Default',
    customMQTTTopics: [],
  };
}

/** Validates the input with the design model before compiling the panel. */
function compile(state, panelId, baseButton) {
  return compilePrepared(validateState(state),panelId,baseButton);
}

/** Compiles a saved design that has already passed workspace validation. */
function compileValidated(state,panelId,baseButton) {
  return compilePrepared(normalizeRetiredGroups(state),panelId,baseButton);
}

function compilePrepared(state, panelId, baseButton) {
  const panel = state.panels.find(p => p.id === panelId);
  required(panel, 'Paneel bestaat niet.');
  const pages = panel.pages.filter(p => p.enabled);
  required(pages.length > 0, 'Schakel minimaal één pagina in.');
  const items = [];
  const buttons = Array.from({ length: panel.count }, () => [clone(baseButton)]);
  for (const {element, page} of DisplayModel.displayEntries(state, panel, [], e => ColorPalette.fieldColor(state,e,'color','#27343C'))) items.push(displayItem(state,element,page));
  pages.forEach((pg, index) => {
    const page = index + 1;
    buttons.forEach((configs, slot) => {
      const m = state.modules.find(m => m.id === pg.modules[slot]);
      const config = clone(baseButton);
      config.leftBlankPageFallback = 'none'; config.rightBlankPageFallback = 'none';
      config.name = pg.name;
      config.PageNum = page;
      for (const [i, side] of ['left','right'].entries()) {
        config[side + 'Device'] = 'none'; config[side + 'Capability'] = '';
        config[side + 'TopText'] = ButtonFaces.topLabel(m,i);
        const measure = ButtonFaces.measurement(m, i);
        const statusColors = m && !measure ? ColorPalette.button(m,i) : {on:null,off:null};
        if (ButtonFaces.pageTarget(ButtonFaces.action(m,i))===pg.id)
          statusColors.off=ColorPalette.defaultId(state,'warm-white');
        for (const location of ['Front','Wall']) {
          config[side+location+'LEDOnColor'] = ColorPalette.resolve(state,statusColors.on);
          config[side+location+'LEDOffColor'] = ColorPalette.resolve(state,statusColors.off);
        }
        // A live value owns the button face. Do not leave the previous static
        // label or icon in the firmware configuration underneath its updates.
        const on = measure ? {textValue:'',svgValue:''} : renderFace(ButtonFaces.layoutFace(state, m, i, true));
        const off = measure ? {textValue:'',svgValue:''} : renderFace(ButtonFaces.layoutFace(state, m, i, false));
        config[side + 'Mode'] = 'basic';
        config[side + 'BasicBooleanRender'] = on.svgValue || off.svgValue ? 'svg' : 'text';
        config[side + 'OnText'] = on.textValue;
        config[side + 'OffText'] = off.textValue;
        config[side + 'OnSVG'] = on.svgValue;
        config[side + 'OffSVG'] = off.svgValue;

        if (measure) {
          const [device, capability] = measure.source.split('|');
          config[side + 'Mode'] = 'advanced';
          config[side + 'LedDevice'] = 'none';
          config[side + 'LedCapability'] = '';
          config[side + 'DisplayDevice'] = device;
          config[side + 'DisplayCapability'] = capability;
          config[side + 'StudioMeasurement'] = {
            source: measure.source, unit: measure.unit, decimals: measure.decimals,
            ...(measure.showUnit === false ? {showUnit:false} : {}),
            ...(measure.valueFormat ? {valueFormat:measure.valueFormat} : {}),
          };
        }
        const action = m?.actions[i] || 'none';
        if (action.startsWith('toggle|')) {
          const [,device,capability] = action.split('|');
          config[side + 'Device'] = device; config[side + 'Capability'] = capability;
        }

      }
      configs.push(config);
    });
  });
  return { display: { name: panel.name, version: 2, pageCount: pages.length + 1, items }, buttons, pageCount: pages.length };
}
module.exports = { validateState, compile, compileValidated, displayItem };
