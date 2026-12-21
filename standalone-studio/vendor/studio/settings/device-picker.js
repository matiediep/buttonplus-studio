const deviceChoiceCollator = new Intl.Collator('nl', {sensitivity:'base', numeric:true});
const deviceChoicePageSize = 60;
let devicePickerSession = null;
let devicePickerSort = 'device';

function deviceSearchText(value) {
 return value.toLocaleLowerCase('nl').normalize('NFD').replace(/\p{M}/gu, '');
}

// Keep source names in the picker only, leaving the device and its bindings intact.
function pickerDeviceName(device) {
 const driver = device.driverId?.replace(/^homey:app:/,'').split(':')[0];
 const weather = device.weather?.provider || (driver && WeatherTemplates.providers.find(entry=>entry.id===driver)?.name);
 const provider = weather ? studioT(weather) : device.class==='hue-room' ? 'Philips Hue · '+studioT('Kamers') :
  device.id.startsWith('studio-light-room:hue-') ? 'Philips Hue' : '';
 return provider ? provider + ' · ' + device.name : device.name;
}

const pickerLightLabels = new Map(Object.entries({
 onoff:'Aan / uit',dim:'Dimniveau',light_temperature:'Kleurtemperatuur',light_hue:'Kleurtoon',
 light_saturation:'Verzadiging',lamp_color:'Actuele lampkleur',
}));
const pickerWeatherLabels = new Map(Object.entries({
 humidity:'Luchtvochtigheid',gr_sun:'Zonnestraling',timestamp:'Weerdatum',current_temp:'Temperatuur',
 image:'Weerbeeld',max_temp:'Maximumtemperatuur',min_temp:'Minimumtemperatuur',precipitation:'Neerslagkans',
 precipitation_amount:'Neerslaghoeveelheid',uv_index:'UV-index',wind_force:'Windkracht',temp:'Temperatuur',rain:'Neerslagkans',
}));
const pickerRadarLabels = new Map(Object.entries({
 chart_series:'Regengrafiek',
 chart_max:'Regengrafiek · maximum',
 chart_mid:'Regengrafiek · midden',
 wet:'Regenstatus',
 next_rain:'Begin van de bui',
 next_shower:'Volgende bui',
 minutes:'Minuten tot de bui',
 until:'Verwachting tot',
 sum_30:'Neerslag komende 30 minuten',
 sum_60:'Neerslag komend uur',
 sum_120:'Neerslag komende twee uur',
 chart_time:'Tijdstip regengrafiek',
 band:'Regenintensiteit',
}));
const pickerForecastDays = new Map(Object.entries({
 today:'Vandaag',tomorrow:'Morgen',day_after_tomorrow:'Overmorgen',day4:'Dag 4',day5:'Dag 5',
}));

// Distinguish forecast days, hourly readings and chart values from the same place.
function pickerWeatherTitle(id) {
 const radar = /^(band|chart_time)_(\d+)$/.exec(id);
 if (radar) {
  const minutes = Number(radar[2]) * (radar[1]==='band' ? 15 : 1);
  return studioT(pickerRadarLabels.get(radar[1]))+' · +'+minutes+' min';
 }
 if (pickerRadarLabels.has(id)) return studioT(pickerRadarLabels.get(id));
 const forecast = /^expected_(day_after_tomorrow|today|tomorrow|day4|day5)_(.+)$/.exec(id);
 const part = /^daypart_(\d{2})_(.+)$/.exec(id);
 const metric = pickerWeatherLabels.get(forecast?.[2] || part?.[2] || id);
 if (metric) {
  const period = forecast ? studioT(pickerForecastDays.get(forecast[1])) : part ? part[1]+':00' : '';
  return period ? studioT(metric)+' · '+period : studioT(metric);
 }
 const chart = /^range_chart_([0-4])$/.exec(id);
 if (chart) return studioT('Temperatuurgrafiek')+' · '+studioT([...pickerForecastDays.values()][chart[1]]);
 const scale = {range_high:'↑',range_middle:'↔',range_low:'↓'};
 if (Object.hasOwn(scale,id)) return studioT('Temperatuurschaal')+' '+scale[id];
}

// Prefer supplied titles and fall back to a readable function for untitled sources.
function pickerFunctionTitle(device, capability, reading) {
 const {id,title} = capability;
 if (!reading && id==='onoff') return studioT(pickerLightLabels.get(id));
 if (reading && id==='volume_set') return studioT('Volume');
 const supplied = typeof title==='string' && title.trim() && title!==id;
 if (supplied && !device.weather?.place?.provider) return title;
 if (device.weather || /^(expected_|daypart_|range_chart_)/.test(id)) {
  const weather = pickerWeatherTitle(id);
  if (weather) return weather;
 }
 if (supplied) return title;
 return pickerLightLabels.has(id) ? studioT(pickerLightLabels.get(id)) : id.replace(/[._-]+/g,' ').trim() || id;
}

// Use the entity room when a controller groups several entities under a device.
function deviceChoices(devices, accepts, reading = false) {
 return devices.flatMap(device => {
  const name = pickerDeviceName(device);
  return device.capabilities.filter(accepts).map(capability => {
   const title = pickerFunctionTitle(device, capability, reading);
   return {
    value: `${device.id}|${capability.id}`,
    name,
    zone: Object.hasOwn(capability,'zone') ? capability.zone : device.zone ?? null,
    title,
    capability,
    search: deviceSearchText(`${name} ${title} ${capability.title || ''} ${capability.id.replace(/[._-]/g,' ')}`),
   };
  });
 });
}

function searchDeviceChoices(choices, query, sort, zone = '') {
 const words = deviceSearchText(query).trim().split(/\s+/).filter(Boolean);
 const [primary, secondary] = sort === 'function' ? ['title', 'name'] : ['name', 'title'];
 return choices.filter(choice => (!zone || choice.zone === (zone === '__unassigned' ? null : zone))
  && words.every(word => choice.search.includes(word)))
  .sort((a, b) => deviceChoiceCollator.compare(a[primary], b[primary])
    || deviceChoiceCollator.compare(a[secondary], b[secondary])
    || deviceChoiceCollator.compare(a.value, b.value));
}

function panelValueChoices(accepts) {
 const panel = configurationPanel();
 const capabilities = SystemValues.capabilities(configuration?.dateTime,panel?.ip,new Date(),panel?.diagnostics);
 const first = ['panel_temperature','panel_lux','panel_ip'];
 return capabilities.filter(accepts).sort((a,b) =>
  (first.includes(a.id) ? first.indexOf(a.id) : first.length) -
  (first.includes(b.id) ? first.indexOf(b.id) : first.length)
 ).map(capability => {
  const name = studioT(capability.id==='panel_lux'?'Omgevingslicht (lux)':capability.title);
  return {value: `${SystemValues.id}|${capability.id}`, name, title: String(capability.value ?? '—'), capability,
   search:deviceSearchText(`Button+ ${name} ${capability.id.replace(/[._-]/g,' ')}`)};
 });
}

function deviceChoiceField(kind, current, label) {
 const [deviceId, capabilityId] = String(current || '').split('|');
 const device = catalog.devices.find(entry => entry.id === deviceId);
 const capability = device?.capabilities.find(entry => entry.id === capabilityId);
 const title = capability && pickerFunctionTitle(device, capability, !ButtonFaces.actionGesture(kind));
 const panelChoice = deviceId===SystemValues.id ? panelValueChoices(()=>true).find(choice=>choice.value===current) : null;
 const caption = panelChoice ? esc(`Button+ · ${panelChoice.name}`) : device && capability ? esc(`${pickerDeviceName(device)} · ${title}`) :
  current&&editor?.loadingAction?.endsWith('|'+current) ? '…' :
  current ? studioT("Gekozen functie niet beschikbaar") : studioT("Zoek een apparaat of functie…");
 return `<div class="field device-choice-field">
  <span id="device-label-${kind}">${label}</span>
  <button type="button" data-device-picker="${kind}" aria-haspopup="dialog"
   aria-labelledby="device-label-${kind} device-current-${kind}">
   <span id="device-current-${kind}">${caption}</span><span class="device-choice-arrow" aria-hidden="true">›</span>
  </button>
 </div>`;
}

// Offer the same switch targets for new modules and individual button gestures.
function availableModuleLayouts(capability) {
 const layouts = ButtonFaces.deviceModuleLayouts(capability);
 if (capability.type!=='boolean'||supportsSwitchAction(capability,'off')) return layouts;
 return layouts.filter(layout=>layout==='read-left'||layout==='read-right');
}

// Exclude the two sources that have their own picker tabs.
function pickerDevices(){
 return catalog.devices.filter(device=>![DisplayModel.VARIABLE_SOURCE_ID,SystemValues.id].includes(device.id));
}

// Share the variable list between insertion and editing.
function variableChoices() {
 const variableId=DisplayModel.VARIABLE_SOURCE_ID;
 return (catalog.devices.find(device=>device.id===variableId)?.capabilities || []).map(capability=>({
  value:`${variableId}|${capability.id}`, name:capability.title, zone:null, capability,
  title:studioT({number:'Getal',string:'Tekst',boolean:'Ja/nee'}[capability.type]),
  search:deviceSearchText(capability.title),
 }));
}

// Choose a source for an existing field or button.
function openDevicePicker(kind, opener) {
 if (kind === 'new-module-device') {
  const zones = new Map((catalog.zones || []).map(zone => [zone.id, zone.name]));
  const choices = catalog.devices.flatMap(device => {
   if ([SystemValues.id,DisplayModel.VARIABLE_SOURCE_ID].includes(device.id)) return [];
   const functions = device.capabilities.filter(cap => availableModuleLayouts(cap).length);
   if (!functions.length) return [];
   const title = zones.get(device.zone) || '';
   const name = pickerDeviceName(device);
   const search = [name,title,...functions.flatMap(cap => [pickerFunctionTitle(device,cap,false),cap.id.replace(/[._-]/g,' ')])];
   return [{value:device.id,name,zone:device.zone ?? null,title,search:deviceSearchText(search.join(' '))}];
  });
  showDevicePicker({kind, opener, editor, choices, sourceKind:'devices', deviceOnly:true,
   title:studioT('Kies een Homey-apparaat'), applyChoice:choice=>configureDeviceModule(choice.value)});
  return;
 }
 if (!editor) return;
 const side = buttonActionSide();
 let title = studioT("Kies een waarde");
 let current, accepts, applyChoice, showAdjustmentMethod = false;
 const gesture = ButtonFaces.actionGesture(kind);
 if (gesture) {
  title = studioT("Kies een apparaatfunctie");
  const savedAction=ButtonFaces.action(buttonActionDraft(),side,gesture);
  if(studioActionLocked(savedAction))return;
  const [action, deviceId, capabilityId] = savedAction.split('|');
  showAdjustmentMethod = action === 'adjust';
  current = deviceId && capabilityId ? `${deviceId}|${capabilityId}` : '';
  accepts = capability => NumericActions.isType(action) ? NumericActions.supports(capability, action) :
   supportsSwitchAction(capability,action);
  applyChoice = choice => setButtonDeviceTarget(side, choice.value, choice.capability, gesture);
 } else if (kind === 'module-value' || kind.startsWith('free-value-')) {
  const measurement = mqttValueObject(kind === 'module-value' ? 'module' : kind);
  current = measurement.source;
  accepts = DisplayModel.isReadableValue;
  applyChoice = choice => { if(!measurement.source)measurement.textFit??=DisplayModel.defaultTextFit(choice.capability?.type);
   measurement.source = choice.value; };
 } else {
  const element = editor.item.elements[selected];
  current = element.source;
  accepts = capability => capability.getable;
  applyChoice = choice => {
   if(!element.source && !element.nativeMedia && element.unitMode!=='clock')
    element.textFit??=DisplayModel.defaultTextFit(choice.capability?.type);
   element.source = choice.value;
   fitAutoScreenTextBox(element);
  };
 }

 if(studioSourceLocked(current))return;
 const reading = !gesture;
 const variableId = DisplayModel.VARIABLE_SOURCE_ID;
 const remoteAction=gesture&&catalog.selectiveLive;
 const loading=remoteAction&&!recentActionCatalogue();
 const choices = loading?[]:deviceChoices(pickerDevices(), accepts, reading);
 const panelValues = reading ? panelValueChoices(accepts) : [];
 const variables = reading ? variableChoices() : [];
 const sourceKind = !reading ? 'devices' :
  current?.startsWith(SystemValues.id+'|') ? 'panel' :
  current?.startsWith(variableId+'|') ? 'variables' : choices.length ? 'devices' : 'panel';
 showDevicePicker({kind, current, applyChoice, opener, editor, choices, variables, panelValues, sourceKind, showAdjustmentMethod,
  title, reading, loading, actionFilter:remoteAction?accepts:null});
 if(loading)void loadActionChoices(devicePickerSession);
}

/** Populate rooms from the same catalogue as the displayed actions. */
function deviceZoneOptions(choices) {
 const zones = [...(catalog.zones || [])].sort((a, b) => deviceChoiceCollator.compare(a.name, b.name));
 return [
  actionOption('', studioT("Alle ruimtes"), ''),
  ...zones.map(zone => actionOption(zone.id, zone.name, '')),
  ...(choices.some(choice => choice.zone === null) ? [actionOption('__unassigned', studioT("Zonder ruimte"), '')] : []),
 ].join('');
}

/** Keep search, focus and sorting in place while the controller fills the action list. */
async function loadActionChoices(session){
 const workspace=state;
 const refresh=$('[data-refresh-action-choices]');
 session.loading=true;
 session.shown=[];
 refresh.disabled=true;
 $('#device-zone').disabled=true;
 $('#device-picker-list').replaceChildren();
 $('#device-picker-count').textContent=studioT('Apparaten laden…');
 const ready=await refreshEditorCatalogue();
 if(devicePickerSession!==session||!devicePicker.open)return;
 if(state!==workspace||editor!==session.editor||!session.opener.isConnected||!studioVisible()){
  devicePicker.close();
  return;
 }
 refresh.disabled=false;
 if(!ready){
  refresh.textContent=studioT('Opnieuw proberen');
  $('#device-picker-count').textContent=studioT('Apparaten laden mislukt.');
  return;
 }
 session.choices=deviceChoices(pickerDevices(),session.actionFilter);
 const zones=$('#device-zone'),previous=zones.value;
 zones.innerHTML=deviceZoneOptions(session.choices);
 if(previous&&[...zones.options].some(option=>option.value===previous))zones.value=previous;
 zones.disabled=false;
 refresh.textContent=studioT('Vernieuwen');
 session.loading=false;
 renderDeviceChoices();
}

/** Open the search field immediately, even when the action list is still loading. */
function showDevicePicker(session) {
 const {choices, title, reading, deviceOnly} = session;
 const variableId = DisplayModel.VARIABLE_SOURCE_ID;
 const zoneOptions=session.loading?'':deviceZoneOptions(choices);
 devicePickerSession = {...session, shown:[], limit:deviceChoicePageSize};
 const dialog = $('#device-picker');
 dialog.innerHTML = `<div class="modalhead device-picker-head">
  <h2 id="device-picker-title">${title}</h2>
  <button type="button" data-close-device-picker aria-label="${studioT("Zoekvenster sluiten")}">✕</button>
 </div>
 <div class="device-picker-filters">
  ${reading ? `<div class="device-picker-source-kinds" role="group" aria-label="${studioT("Gegevensbron")}">
   <button type="button" data-picker-source-kind="panel">Button+</button>
   ${choices.length ? `<button type="button" data-picker-source-kind="devices">${studioT("Apparaatwaarden")}</button>` : ''}
   ${catalog.devices.some(device=>device.id===variableId) ? `<button type="button" data-picker-source-kind="variables">${studioT("Homey-variabelen")}</button>` : ''}
   ${session.addMqtt ? '<button type="button" data-new-mqtt-value>MQTT</button>' : ''}
  </div>` : ''}
  <label class="field device-picker-search"><span>${studioT("Zoeken")}</span><input type="search" id="device-search" placeholder="${studioT("Bijv. Keuken, temperatuur of volume")}" autocomplete="off"></label>
  <label class="field" data-device-filter><span>${studioT("Ruimte")}</span><select id="device-zone">${zoneOptions}</select></label>
  <label class="field" data-device-filter><span>${studioT("Sorteren op")}</span><select id="device-sort">${actionOption('device',studioT("Apparaat A–Z"),devicePickerSort)}${actionOption('function',studioT(deviceOnly ? "Ruimte A–Z" : "Functie A–Z"),devicePickerSort)}</select></label>
 </div>
 <div class="device-picker-columns" aria-hidden="true"><span>${studioT("Apparaat")}</span><span>${studioT("Functie")}</span></div>
 <div class="device-picker-list" id="device-picker-list"></div>
 <div class="device-picker-footer"><span id="device-picker-count" role="status"></span>
  ${session.actionFilter?`<button type="button" class="small" data-refresh-action-choices>${studioT('Vernieuwen')}</button>`:''}</div>`;
 renderDeviceChoices();
 dialog.showModal();
 $('#device-search').focus();
}

// Filter locally once the list is ready, including text entered during loading.
function renderDeviceChoices(increment = false) {
 if(devicePickerSession.loading)return;
 const list = $('#device-picker-list');
 const previousLimit = devicePickerSession.limit;
 if (increment) devicePickerSession.limit += deviceChoicePageSize;
 else devicePickerSession.limit = deviceChoicePageSize;
 const isVariables = devicePickerSession.sourceKind==='variables';
 const isPanel = devicePickerSession.sourceKind==='panel';
 const zone = isVariables || isPanel ? '' : $('#device-zone').value;
 const query = $('#device-search').value;
 for (const button of devicePicker.querySelectorAll('[data-picker-source-kind]'))
  button.setAttribute('aria-pressed',button.dataset.pickerSourceKind===devicePickerSession.sourceKind);
 for (const field of devicePicker.querySelectorAll('[data-device-filter]')) field.hidden=isVariables||isPanel;
 const columns=devicePicker.querySelectorAll('.device-picker-columns span');
 columns[0].textContent=studioT(isPanel?'Waarde':isVariables?'Variabele':'Apparaat');
 columns[1].textContent=studioT(isPanel?'Actueel':isVariables?'Type':devicePickerSession.deviceOnly?'Ruimte':'Functie');
 $('#device-search').placeholder=studioT(isPanel?'Zoek een paneelwaarde…':isVariables?'Zoek een Homey-variabele…':'Bijv. Keuken, temperatuur of volume');
 const words=deviceSearchText(query).trim().split(/\s+/).filter(Boolean);
 const results = isPanel ? devicePickerSession.panelValues.filter(choice=>words.every(word=>choice.search.includes(word))) :
  searchDeviceChoices(isVariables ? devicePickerSession.variables : devicePickerSession.choices,
   query, isVariables ? 'device' : devicePickerSort, zone);
 const shown = results.slice(0, devicePickerSession.limit);
 devicePickerSession.shown = shown;
 list.innerHTML = shown.map((choice, index) => {
  const current = choice.value === devicePickerSession.current;
  const method = devicePickerSession.showAdjustmentMethod ?
   `<small class="device-adjustment-method" data-relative="${Boolean(choice.capability.relative)}">${choice.capability.readsPlayerVolume
     ? studioT("Actueel spelersvolume") : choice.capability.relative ? studioT("Relatieve Homey-actie") : studioT("Stap berekenen")}</small>` : '';
  return `<button type="button" class="device-picker-result" data-device-choice="${index}" ${current ? 'aria-current="true"' : ''}>
   <strong>${esc(choice.name)} ${studioSourceBadge(studioSourceController(choice.value))}</strong><span>${esc(choice.title)}${method}</span><span class="device-picker-mark" aria-hidden="true">${current ? '✓' : '›'}</span>
  </button>`;
 }).join('') + (shown.length < results.length ? ("<button type=\"button\" class=\"device-picker-more\" data-more-devices>" + studioT("Meer resultaten tonen") + "</button>") : '');
 if (!shown.length) list.innerHTML = `<p class="device-picker-empty">${isPanel ? studioT("Geen paneelwaarden gevonden.") : isVariables ? studioT("Geen Homey-variabelen gevonden.") : zone
  ? studioT("Geen passende functies in deze ruimte. Probeer een andere ruimte of zoekterm.")
  : studioT("Geen resultaten. Zoek op een andere apparaatnaam of functie.")}</p>`;
 $('#device-picker-count').textContent = shown.length < results.length ? studioT("⟦0⟧ van ⟦1⟧ resultaten", {0: shown.length, 1: results.length}) :
  results.length === 1 ? studioT("1 resultaat") : studioT("⟦0⟧ resultaten", {0: results.length});
 if (increment) list.querySelector(`[data-device-choice="${previousLimit}"]`)?.focus();
 else list.scrollTop = 0;
}

async function chooseDeviceSource(index) {
 const session = devicePickerSession;
 const choice = session?.shown[index];
 if (!choice || session.editor !== editor) return;
 if (session.kind==='screen-value'&&typeof allowWorkspaceValueSource==='function') {
  try { await allowWorkspaceValueSource(choice.value); }
  catch(error) { toast(error.message); return; }
  if(devicePickerSession!==session||session.editor!==editor)return;
 }
 $('#device-picker').close();
 if (choice.value === session.current) return;
 session.applyChoice(choice);
 if (!session.deviceOnly && session.redrawOnChoose!==false) redrawEditorAt(`[data-device-picker="${session.kind}"]`);
}

const devicePicker = $('#device-picker');
devicePicker.addEventListener('close', () => {
 if (devicePicker.open) return;
 const opener = devicePickerSession?.opener;
 devicePickerSession = null;
 if (opener?.isConnected) opener.focus({preventScroll:true});
});
devicePicker.addEventListener('click', event => {
 const button = event.target.closest('button');
 if (!button) return;
 if (button.hasAttribute('data-close-device-picker')) devicePicker.close();
 else if(button.hasAttribute('data-refresh-action-choices'))void loadActionChoices(devicePickerSession);
 else if (button.hasAttribute('data-new-mqtt-value') && devicePickerSession?.editor===editor) {
  devicePicker.close();
  devicePickerSession.addMqtt?.();
 }
 else if (button.dataset.pickerSourceKind && button.dataset.pickerSourceKind!==devicePickerSession.sourceKind) {
  devicePickerSession.sourceKind=button.dataset.pickerSourceKind;
  $('#device-search').value='';
  renderDeviceChoices();
 }
 else if (button.hasAttribute('data-more-devices')) renderDeviceChoices(true);
 else if (button.dataset.deviceChoice !== undefined) chooseDeviceSource(Number(button.dataset.deviceChoice));
});
devicePicker.addEventListener('input', event => {
 if (event.target.id === 'device-search') renderDeviceChoices();
});
devicePicker.addEventListener('change', event => {
 const {id, value} = event.target;
 if (id === 'device-sort') devicePickerSort = value;
 if (id === 'device-sort' || id === 'device-zone') renderDeviceChoices();
});
devicePicker.addEventListener('keydown', event => {
 if (event.target.id !== 'device-search') return;
 if (event.key === 'ArrowDown') {
  event.preventDefault();
  devicePicker.querySelector('[data-device-choice]')?.focus();
 } else if (event.key === 'Enter' && devicePickerSession.shown.length === 1) {
  event.preventDefault();
  chooseDeviceSource(0);
 }
});
document.addEventListener('click', async event => {
 const button = event.target.closest('[data-device-picker]');
 if (!button) return;
 const kind=button.dataset.devicePicker;
 if(ButtonFaces.actionGesture(kind))openDevicePicker(kind,button);
 else await openWithEditorCatalogue(button,()=>openDevicePicker(kind,button));
});
