'use strict';

const DevicePages=require('../../../settings/device-pages');
const AppliedDesigns=require('../../StudioAppliedDesigns');
const {pageNumber}=require('../../native/PanelClient');
const {supportsNotifications,notificationFirmware}=require('../../native/PanelNotifications.cjs');

/** Returns the protocol client used by this Homey panel. */
function client(panel) {
  return panel.homey.app.runtime.native;
}

/** Sends a Flow notification to the selected paired panel. */
async function updateNotification(panel, action, fields) {
  const minimumFirmware = notificationFirmware(action, fields);
  if (!supportsNotifications(panel.firmwareVersion || panel.getSetting('firmware'), minimumFirmware))
    throw new Error(`Notificaties vereisen paneelfirmware 0.3.${minimumFirmware} of nieuwer.`);
  return client(panel).updateNotification(panel.nativeId, action, fields);
}

/** Sends the requested screen or LED levels, expressed as percentages. */
async function setBrightness(panel,{main,mini,led}) {
  const level=value=>value===undefined||value===null||value===''?undefined:
    Number.isFinite(value)&&value>=0&&value<=100?Math.round(value):NaN;
  return client(panel).setBrightness(panel.nativeId,{main:level(main),mini:level(mini),led:level(led)});
}

/** Applies Homey's 0–1 dim capability to both screens. */
async function setDim(panel,value) {
  if(!Number.isFinite(value)||value<0||value>1)throw new Error('Ongeldige helderheid.');
  await setBrightness(panel,{main:value*100,mini:value*100});
  return panel.safeSetCapabilityValue('dim',value);
}

/** Sets automatic dimming and updates the Homey device with the accepted mode. */
async function setAutoBrightness(panel,enabled) {
  await client(panel).setAutoDimming(panel.nativeId,enabled);
  await panel.applyAutoBrightnessState({...panel.autoBrightness,enabled});
}

/** Converts the existing Flow choice to the automatic dimming command. */
async function setBrightnessMode(panel,mode) {
  if(!['auto','fixed'].includes(mode))throw new Error('Ongeldige helderheidsmodus.');
  return setAutoBrightness(panel,mode==='auto');
}

/** Returns the known automatic dimming state or reports that it is unavailable. */
function autoBrightnessEnabled(panel) {
  if(panel.getAvailable?.()===false||typeof panel.autoBrightness?.enabled!=='boolean')
    throw new Error('De actuele helderheidsmodus van het scherm is onbekend.');
  return panel.autoBrightness.enabled;
}

/** Reads the mode and color directly from the panel. */
function readRearLighting(panel) {
  return client(panel).readRearLighting(panel.nativeId);
}

/** Validates rear lighting and applies the panel's acknowledgement to the Homey device. */
async function setRearLighting(panel,lighting,{partial=false}={}) {
  const mode=lighting?.mode;
  const color=partial?lighting?.color||undefined:lighting?.color;
  const percent=partial?lighting?.percent??undefined:lighting?.percent;
  if(!partial&&(!panel.rearLighting||panel.getAvailable?.()===false))
    throw new Error('Het paneel met geschikte firmware moet verbonden zijn.');
  const validColor=(partial&&color===undefined)||(typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color));
  const validPercent=(partial&&percent===undefined)||(Number.isInteger(percent)&&percent>=0&&percent<=100);
  if(!['button','fixed','auto'].includes(mode)||!validColor||!validPercent)
    throw new Error(partial?'Kies een modus, eventueel een kleur en een helderheid van 0 tot 100%.':
      'Kies een kleur en een helderheid van 0 tot 100%.');
  const native=client(panel);
  const updated=partial?await native.updateRearLighting(panel.nativeId,{
    mode,...(color!==undefined?{color}:{}),...(percent!==undefined?{percent}:{}),
  }):await native.setRearLighting(panel.nativeId,lighting);
  await panel.applyRearLightingState(updated);
  return updated;
}

/** Checks the panel firmware requirement for reading or changing the sleep mode. */
function supportsSleepControl(panel) {
  return Number(/^0\.3\.(\d+)$/.exec(panel.firmwareVersion||panel.getSetting('firmware'))?.[1])>=118;
}

/** Enforces the same firmware minimum for reads and commands. */
function requireSleepControl(panel) {
  if(!supportsSleepControl(panel))throw new Error('Slaapbediening via Flow vereist paneelfirmware 0.3.118 of nieuwer.');
}

/** Reads sleep state and publishes the result through the Homey device. */
async function readSleepState(panel) {
  requireSleepControl(panel);
  try {
    const state=await client(panel).readSleepState(panel.nativeId);
    return panel.applySleepState(state);
  }catch(error){
    panel.sleepState=undefined;
    await panel.safeSetCapabilityValue('panel_sleeping',null);
    await panel.safeSetCapabilityValue('panel_sleep_automatic',null);
    throw error;
  }
}

/* Restart only the selected, active panel outside other Studio operations. */
async function restartPanel(panel) {
  if(panel.stopped||panel.disabled)throw new Error('Dit paneel is gepauzeerd of gestopt.');
  if(panel.homey.app.studio.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
  return client(panel).restartPanel(panel.nativeId,panel.firmwareVersion||panel.getSetting('firmware'));
}

/** Sends a sleep command when the panel is available for control. */
async function controlSleep(panel,mode) {
  if(panel.stopped||panel.disabled)throw new Error('Dit paneel is gepauzeerd of gestopt.');
  requireSleepControl(panel);
  if(panel.homey.app.studio.busy)throw new Error('Wacht tot de paneelbewerking klaar is.');
  const state=await client(panel).controlSleep(panel.nativeId,mode);
  return panel.applySleepState(state);
}

/** Chooses a destination in the active design and sends it to the paired panel. */
async function setPage(device,value) {
  const current=device.page-1,id=device.getData().id;
  const applied=AppliedDesigns.runtime(device.homey.settings)[id];
  const panel=applied?.state?.panels.find(item=>item.id===id);
  const pages=panel?.pages.filter(page=>page.enabled);
  let target=pageNumber(value,current,device.bindings.compiled?.pageCount||DevicePages.MAX_PAGES);
  if(pages?.some(page=>DevicePages.isSwitch(applied.state,page))){
    const selectable=DevicePages.navigable(applied.state,panel);
    if(value==='first')target=pages.indexOf(selectable[0])+1;
    else if(value==='next'||value==='previous'){
      const index=selectable.indexOf(pages[current-1]);
      const offset=value==='next'?1:-1;
      target=pages.indexOf(selectable[(index+offset+selectable.length)%selectable.length])+1;
    }else if(DevicePages.isSwitch(applied.state,pages[target-1])){
      throw new Error('Kies een actieve bestemmingspagina op hetzelfde paneel.');
    }
  }
  return client(device).command(device.nativeId,'page/set',Buffer.from([target]));
}

module.exports={updateNotification,setBrightness,setDim,setAutoBrightness,setBrightnessMode,autoBrightnessEnabled,
  readRearLighting,setRearLighting,supportsSleepControl,readSleepState,controlSleep,restartPanel,setPage};
