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
    device,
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
 const matches=choices.filter(choice => (!zone || choice.zone === (zone === '__unassigned' ? null : zone))
  && words.every(word => choice.search.includes(word)));
 return sortDeviceChoices(matches,sort);
}

/** Order only eligible rows, leaving the full catalogue intact. */
function sortDeviceChoices(matches,sort) {
 const [primary, secondary] = sort === 'function' ? ['title', 'name'] : ['name', 'title'];
 return matches.sort((a, b) => deviceChoiceCollator.compare(a[primary], b[primary])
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

// Exclude the two sources that have their own picker tabs.
function pickerDevices(source=catalog){
 return source.devices.filter(device=>![DisplayModel.VARIABLE_SOURCE_ID,SystemValues.id].includes(device.id));
}

// Initialise an empty icon mapping only after its first source becomes known.
function assignReadingSource(object,choice){
 const style=object.dynamicStyle;
 if(style?.mode==='exact'&&style.show==='icon'&&!style.rules.length){
  const known=initialDynamicRules(choice.capability).rules;
  style.rules=known;
 }else if(style?.mode==='comparisons'&&(!object.source||style.show==='icon')&&!style.rules.length){
  Object.assign(style,initialDynamicRules(choice.capability));
 }
 object.source=choice.value;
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
 if (!editor&&kind!=='status-sheet') return;
 const side = buttonActionSide();
 let title = studioT("Kies een waarde");
 let current, accepts, applyChoice, actionKind, showAdjustmentMethod = false;
 const gesture = ButtonFaces.actionGesture(kind);
 if (gesture) {
  title = studioT("Kies een apparaatfunctie");
  const savedAction=ButtonFaces.action(buttonActionDraft(),side,gesture);
  if(studioActionLocked(savedAction))return;
  const [action, deviceId, capabilityId] = savedAction.split('|');
  actionKind=NumericActions.isType(action)?'numeric':'switch';
  showAdjustmentMethod = action === 'adjust';
  current = deviceId && capabilityId ? `${deviceId}|${capabilityId}` : '';
  accepts = capability => NumericActions.isType(action) ? NumericActions.supports(capability, action) :
   supportsSwitchAction(capability,action);
  applyChoice = choice => setButtonDeviceTarget(side, choice.value, choice.capability, gesture);
 } else if (kind.startsWith('status-')) {
  const draft=statusDraft(kind);
  current=draft.source;
  accepts=DisplayModel.isReadableValue;
  applyChoice=choice=>{if(statusDraft(kind)===draft){draft.source=choice.value;refreshStatus(kind);}};
 } else if (kind === 'module-value' || kind.startsWith('free-value-')) {
  const measurement = mqttValueObject(kind === 'module-value' ? 'module' : kind);
  current = measurement.source;
  accepts = DisplayModel.isReadableValue;
  applyChoice = choice => { if(!measurement.source)measurement.textFit??=DisplayModel.defaultTextFit(choice.capability?.type);
   assignReadingSource(measurement,choice); };
 } else {
  const element = editor.item.elements[selected];
  current = element.source;
  accepts = capability => capability.getable;
  applyChoice = choice => {
   if(!element.source && !element.nativeMedia && element.unitMode!=='clock')
    element.textFit??=DisplayModel.defaultTextFit(choice.capability?.type);
   assignReadingSource(element,choice);
   fitAutoScreenTextBox(element);
  };
 }

 if(studioSourceLocked(current))return;
 const reading = !gesture;
 const variableId = DisplayModel.VARIABLE_SOURCE_ID;
 const remoteAction=gesture&&catalog.selectiveLive;
 const ready=remoteAction?recentActionCatalogue(actionKind):catalog;
 const loading=remoteAction&&!ready;
 const choices = loading?[]:deviceChoices(pickerDevices(ready), accepts, reading);
 const panelValues = reading ? panelValueChoices(accepts) : [];
 const variables = reading ? variableChoices() : [];
 const sourceKind = !reading ? 'devices' :
  current?.startsWith(SystemValues.id+'|') ? 'panel' :
  current?.startsWith(variableId+'|') ? 'variables' : choices.length ? 'devices' : 'panel';
 showDevicePicker({kind, redrawOnChoose:!kind.startsWith('status-'), current, applyChoice, opener, editor, choices, variables, panelValues, sourceKind, showAdjustmentMethod,
  title, reading, loading, actionKind, actionData:ready, actionFilter:remoteAction?accepts:null});
 if(loading)void loadActionChoices(devicePickerSession);
}

const pickerCategories = new Map(Object.entries({
 automation:'Automatiseringen',calendar:'Agenda’s',conversation:'Gesprekken',event:'Gebeurtenissen',
 number:'Getalwaarden',select:'Keuzelijsten',sun:'Zon',todo:'Takenlijsten',tts:'Spraak',update:'Updates',
 zone:'Zones',car:'Voertuigen',evcharger:'Voertuigen',windowcoverings_state:'Zonwering',
 light:'Verlichting','hue-room':'Verlichting',socket:'Schakelaars',switch:'Schakelaars',sensor:'Sensoren',
 binary_sensor:'Binaire sensoren',climate:'Klimaat',thermostat:'Klimaat',heater:'Klimaat',
 cover:'Zonwering',windowcoverings:'Zonwering',curtain:'Zonwering',blinds:'Zonwering',
 media_player:'Multimedia',speaker:'Multimedia',tv:'Multimedia',amplifier:'Multimedia',
 camera:"Camera’s",lock:'Sloten',person:'Aanwezigheid',device_tracker:'Aanwezigheid',
 scene:'Scènes',script:'Scripts',weather:'Weer',button:'Knoppen',fan:'Ventilatoren',
}));
const pickerFunctions = new Map([...pickerLightLabels,...Object.entries({
 measure_temperature:'Temperatuur',target_temperature:'Doeltemperatuur',measure_humidity:'Luchtvochtigheid',
 measure_luminance:'Verlichtingssterkte',measure_power:'Vermogen',meter_power:'Energieverbruik',
 measure_battery:'Batterijniveau',measure_co2:'CO₂',alarm_motion:'Beweging',alarm_contact:'Contact',
 volume_set:'Volume',volume_mute:'Dempen',measure_current:'Stroomsterkte',measure_voltage:'Spanning',
 measure_pressure:'Luchtdruk',state:'Status',windowcoverings_set:'Positie',
})]);
const pickerFields = {zone:'Ruimte',category:'Categorie',feature:'Functie',device:'Apparaat',
 floor:'Verdieping',integration:'Integratie',label:'Label'};
const pickerFlags = {unavailable:'Alleen beschikbare entiteiten',diagnostic:'Diagnostiek verbergen',
 config:'Configuratie verbergen',attribute:'Extra attributen verbergen'};
const pickerMemory = new WeakMap();

/** Classify individual functions even when one device contains several HA domains. */
function pickerMetadata(device,capability,title) {
 const [key,domain] = capability.id.split('.');
 const entity = capability.id.slice(key.length+1);
 const ha = /^ha-(device|entity):/.test(device.id);
 const info = ha ? device.entityFilters?.[entity] : null;
 const type = ha ? domain : device.id.startsWith('studio-light-room:') ? 'light' :
  device.virtualClass || device.class || (device.weather && 'weather');
 const helper = ha && (/^input_/.test(type)||['group','template','utility_meter','counter','timer','derivative','integration','threshold','min_max','statistics'].includes(info?.integration));
 const category = helper ? 'Helpers' : pickerCategories.get(type) || (typeof type==='string' && type ? type.replaceAll('_',' ') : 'Overige');
 const attribute = ha && key.startsWith('attribute_');
 const binary = key==='onoff' && typeof info?.binaryClass==='string' && info.binaryClass;
 const feature = binary ? (['door','window','opening','garage_door'].includes(binary) ? 'Contact' :
  binary==='motion' ? 'Beweging' : binary==='occupancy' ? 'Aanwezigheid' : binary.replaceAll('_',' ')) :
  attribute ? 'Extra attributen' : pickerFunctions.get(key);
 return {device:device.id,category:studioT(category),feature:feature?studioT(feature):title,
  integration:info?.integration,label:info?.labels,attribute,unavailable:info?.unavailable,
  diagnostic:info?.category==='diagnostic',config:info?.category==='config'};
}

/** Index only the current picker's eligible rows and retain selections per editor and action type. */
function preparePickerFilters(session) {
 const zones = new Map(((session.actionData || catalog).zones || []).map(zone=>[zone.id,zone]));
 const names = new Map(), flags = new Set(), fields = new Set();
 const flagKeys=Object.keys(pickerFlags),fieldKeys=Object.keys(pickerFields);
 const memory = pickerMemory.get(session.editor) || new Map();
 pickerMemory.set(session.editor,memory);
 const key = session.actionKind || 'reading';
 const filters = memory.get(key) || {};
 memory.set(key,filters);
 for (const choice of session.choices) {
  const values = choice.filters = pickerMetadata(choice.device,choice.capability,choice.title);
  if (choice.device.entityFilters) flags.add('unavailable');
  const room = zones.get(choice.zone);
  values.zone = choice.zone ?? '__unassigned';
  values.floor = zones.get(room?.parent)?.id;
  names.set(values.device,choice.name);
  for (const flag of flagKeys) if(values[flag]) flags.add(flag);
  for (const field of fieldKeys) if(values[field]?.length) fields.add(field);
 }
 for (const field of Object.keys(filters)) {
  if (flags.has(field)) continue;
  if (!session.choices.some(({filters:row})=>Array.isArray(row[field]) ? row[field].includes(filters[field]) : row[field]===filters[field])) delete filters[field];
 }
 session.facets = {zones,names,flags,fields,filters};
}

/** Combine all constraints. Count each dropdown against the other filters only. */
function narrowPickerChoices(session,query) {
 const {fields,filters} = session.facets;
 const counts = new Map([...fields].map(field=>[field,new Map()]));
 const active = Object.entries(filters);
 const matches = [];
 const words = deviceSearchText(query).trim().split(/\s+/).filter(Boolean);
 rows: for (const choice of session.choices) {
  if (!words.every(word=>choice.search.includes(word))) continue;
  const row = choice.filters;
  let missed;
  for (const [field,value] of active) {
   if (Object.hasOwn(pickerFlags,field)) {
    if (row[field]) continue rows;
   } else if (Array.isArray(row[field]) ? !row[field].includes(value) : row[field]!==value) {
    if (missed) continue rows;
    missed=field;
   }
  }
  if (!missed) matches.push(choice);
  for (const [field,options] of counts) {
   if (missed && missed!==field) continue;
   const value = row[field];
   if (!value) continue;
   if (Array.isArray(value)) {
    for (const item of value) options.set(item,(options.get(item)||0)+1);
   } else options.set(value,(options.get(value)||0)+1);
  }
 }
 return {matches,counts};
}

/** Resolve display names without using translated names as device or room identifiers. */
function pickerOptionName(facets,field,id) {
 if (field==='device') return facets.names.get(id);
 if (field==='floor'||field==='zone') return id==='__unassigned'?studioT('Zonder ruimte'):facets.zones.get(id)?.name||id;
 return id;
}

/** Keep selected zero-count options visible so every filter can be undone. */
function renderPickerFilters(session,query) {
 const {matches,counts}=narrowPickerChoices(session,query);
 const {filters,flags,fields}=session.facets;
 for (const select of devicePicker.querySelectorAll('select[data-facet]')) {
  const field=select.dataset.facet, options=counts.get(field);
  select.parentElement.hidden=!options;
  if (!options) continue;
  const current=filters[field]||'';
  if(current&&!options.has(current))options.set(current,0);
  const items=Array.from(options,([id,count])=>({id,count,name:pickerOptionName(session.facets,field,id)}));
  items.sort((a,b)=>deviceChoiceCollator.compare(a.name,b.name));
  select.innerHTML=actionOption('',studioT(field==='zone'?'Alle ruimtes':'Alle'),current)+
   items.map(({id,name,count})=>actionOption(id,name+' ('+count+')',current)).join('');
 }
 for (const input of devicePicker.querySelectorAll('input[data-facet]')) {
  input.parentElement.hidden=!flags.has(input.dataset.facet);
  input.checked=Boolean(filters[input.dataset.facet]);
 }
 for (const more of devicePicker.querySelectorAll('.picker-extra')) {
  more.hidden=!flags.size&&!['floor','integration','label'].some(field=>fields.has(field));
  const n=Object.keys(filters).filter(field=>!['zone','category','feature','device'].includes(field)).length;
  more.querySelector('summary').textContent=studioT('Meer filters')+(n?' ('+n+')':'');
 }
 return matches;
}

/** Use native controls for keyboard, touch and screen reader access. */
function pickerFilterMarkup() {
 const selects=Object.entries(pickerFields).map(([field,label])=>
  `<label class="field"><span>${studioT(label)}</span><select id="device-${field}" data-facet="${field}"></select></label>`);
 return `<div class="picker-facets" data-device-filter>${selects.slice(0,4).join('')}
  <details class="picker-extra"><summary>${studioT('Meer filters')}</summary><div class="picker-facets">
   ${selects.slice(4).join('')}
   ${Object.entries(pickerFlags).map(([key,label])=>`<label class="picker-check"><input type="checkbox" data-facet="${key}">${studioT(label)}</label>`).join('')}
  </div></details>
  <button type="button" class="small" data-clear-filters>${studioT('Alle filters wissen')}</button></div>`;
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
 const ready=await refreshActionCatalogue(session.actionKind);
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
 session.actionData=ready;
 session.choices=deviceChoices(pickerDevices(ready),session.actionFilter);
 preparePickerFilters(session);
 $('#device-zone').disabled=false;
 refresh.textContent=studioT('Vernieuwen');
 session.loading=false;
 renderDeviceChoices();
}

/** Open the search field immediately, even when the action list is still loading. */
function showDevicePicker(session) {
 const {choices, title, reading} = session;
 const variableId = DisplayModel.VARIABLE_SOURCE_ID;
 if(!session.loading)preparePickerFilters(session);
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
  <label class="field" data-device-filter><span>${studioT("Sorteren op")}</span><select id="device-sort">${actionOption('device',studioT("Apparaat A–Z"),devicePickerSort)}${actionOption('function',studioT("Functie A–Z"),devicePickerSort)}</select></label>
  ${pickerFilterMarkup()}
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
 const zone = devicePickerSession.facets.filters.zone;
 const query = $('#device-search').value;
 for (const button of devicePicker.querySelectorAll('[data-picker-source-kind]'))
  button.setAttribute('aria-pressed',button.dataset.pickerSourceKind===devicePickerSession.sourceKind);
 for (const field of devicePicker.querySelectorAll('[data-device-filter]')) field.hidden=isVariables||isPanel;
 const columns=devicePicker.querySelectorAll('.device-picker-columns span');
 columns[0].textContent=studioT(isPanel?'Waarde':isVariables?'Variabele':'Apparaat');
 columns[1].textContent=studioT(isPanel?'Actueel':isVariables?'Type':'Functie');
 $('#device-search').placeholder=studioT(isPanel?'Zoek een paneelwaarde…':isVariables?'Zoek een Homey-variabele…':'Bijv. Keuken, temperatuur of volume');
 const words=isPanel?deviceSearchText(query).trim().split(/\s+/).filter(Boolean):[];
 const filtered = !isPanel && !isVariables;
 if (filtered && !increment) devicePickerSession.results=sortDeviceChoices(renderPickerFilters(devicePickerSession,query),devicePickerSort);
 const results = isPanel ? devicePickerSession.panelValues.filter(choice=>words.every(word=>choice.search.includes(word))) :
  isVariables ? searchDeviceChoices(devicePickerSession.variables,query,'device') : devicePickerSession.results;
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
 $('#device-picker-count').textContent = filtered && results.length<devicePickerSession.choices.length ?
  studioT("⟦0⟧ van ⟦1⟧ resultaten", {0:results.length,1:devicePickerSession.choices.length}) : shown.length < results.length ? studioT("⟦0⟧ van ⟦1⟧ resultaten", {0: shown.length, 1: results.length}) :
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
 // Retain just the selected metadata for the action label and adjustment editor.
 if(session.actionFilter&&session.actionData!==catalog&&!catalog.complete){
  const [id]=choice.value.split('|');
  const device=session.actionData.devices.find(item=>item.id===id);
  if(!device)return;
  const previous=catalog.devices.find(item=>item.id===id);
  if(previous){
   previous.name=device.name;
   previous.capabilities=previous.capabilities.filter(cap=>cap.id!==choice.capability.id);
   previous.capabilities.push(choice.capability);
  }else {
   const {entityFilters,...selectedDevice}=device;
   catalog.devices.push({...selectedDevice,capabilities:[choice.capability]});
  }
 }
 session.applyChoice(choice);
 if (session.redrawOnChoose!==false) redrawEditorAt(`[data-device-picker="${session.kind}"]`);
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
 else if (button.hasAttribute('data-clear-filters') && !devicePickerSession.loading) {
  const {filters}=devicePickerSession.facets;
  for (const field of Object.keys(filters)) delete filters[field];
  $('#device-search').value='';
  renderDeviceChoices();
 } else if (button.hasAttribute('data-more-devices')) renderDeviceChoices(true);
 else if (button.dataset.deviceChoice !== undefined) chooseDeviceSource(Number(button.dataset.deviceChoice));
});
devicePicker.addEventListener('input', event => {
 if (event.target.id === 'device-search') renderDeviceChoices();
});
devicePicker.addEventListener('change', event => {
 const {id, value} = event.target;
 if (id === 'device-sort') devicePickerSort = value;
 const field=event.target.dataset.facet;
 if (field && (Object.hasOwn(pickerFields,field)||Object.hasOwn(pickerFlags,field)) && !devicePickerSession.loading) {
  const {filters}=devicePickerSession.facets;
  const selected=event.target.type==='checkbox'?event.target.checked:value;
  if(selected) filters[field]=selected;
  else delete filters[field];
 }
 if (id==='device-sort'||field) renderDeviceChoices();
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
