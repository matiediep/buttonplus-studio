'use strict';

const DAY_MS = 86400000;
const Icons = require('../settings/icon-library');
const {icons,extendedIcons} = require('./native/catalog.json');
const {incidentCategoryLabels:categoryNames,incidentDefaultDays:DEFAULT_DISMISS_DAYS,
  incidentDays:validDays} = require('../settings/device-pages');
const keyOf = (source, category, subject) => JSON.stringify([source, category, subject]);
const customCategory = 'studio:custom';
const customCategories = Object.freeze({
  custom: customCategory,
  unavailable: 'homey:unavailable',
  battery: 'homey:battery',
  alarm: 'homey:alarm',
});
const customIconIds = [...icons,...extendedIcons].filter(id=>Buffer.byteLength(id)<=32);
const dismissDays = template => template?.autoDismissDays === undefined ? DEFAULT_DISMISS_DAYS : template.autoDismissDays;

/** Validates a manual incident and builds the observation for its selected category. */
function customObservation(id, report) {
  const subject = typeof id === 'string' ? id.trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(subject))
    throw new Error('Gebruik een meldings-ID van 1–120 tekens met letters, cijfers, punten, underscores, dubbele punten of koppeltekens.');
  const selection = report?.category ?? 'custom';
  if (typeof selection!=='string' || !Object.hasOwn(customCategories,selection))
    throw new Error('Kies een ingebouwde storingscategorie.');
  const category = customCategories[selection];
  if (!report) return {category,subject,status:'healthy'};
  const name = typeof report.title === 'string' ? report.title.trim() : '';
  const detail = typeof report.detail === 'string' ? report.detail.trim() : '';
  if (!name || [...name].length > 120 || [...detail].length > 250)
    throw new Error('Geef de melding een titel van maximaal 120 tekens en een toelichting van maximaal 250 tekens.');
  const severity = report.severity ?? 'normal';
  if (!['normal','urgent'].includes(severity))
    throw new Error('Kies normaal of urgent als urgentie.');
  const icon = report.icon || undefined;
  if (icon!==undefined&&!customIconIds.includes(icon))
    throw new Error('Kies een ingebouwd icoon uit Button+ Studio.');
  return {category,subject,status:'active',name,detail,icon,urgent:severity==='urgent'};
}

/** Uses deterministic removals so any previously selected category can be cleared by ID. */
function customObservations(id, report) {
  const observation=customObservation(id,report);
  const removals=Object.values(customCategories)
    .filter(category=>category!==observation.category)
    .map(category=>({category,subject:observation.subject,status:'healthy'}));
  return [observation,...removals];
}

function applicableDays(incident, state) {
  const deadlines = new Map((state.pageTemplates || [])
    .filter(template => template.kind === 'incidents')
    .map(template => [template.id, dismissDays(template)]));
  const options = (state.panels || []).flatMap(panel => panel.pages
    .filter(page => page.enabled && deadlines.has(page.templateId) && page.incidentCategories?.includes(incident.category))
    .map(page => deadlines.get(page.templateId)));
  return !options.length || options.includes(null) ? null : Math.max(...options);
}

function active(records, categories, urgent = false) {
  const include = new Set(categories);
  return Object.values(records).filter(incident =>
    !incident.dismissedAt && include.has(incident.category) && (!urgent || incident.urgent))
    .sort((a,b) => Number(b.urgent) - Number(a.urgent) || b.startedAt - a.startedAt || a.key.localeCompare(b.key));
}

function expire(records, state, now) {
  for (const [key, incident] of Object.entries(records)) {
    if (incident.dismissedAt) continue;
    const days = applicableDays(incident,state);
    if (days !== null && now - incident.startedAt >= days * DAY_MS) {
      records[key] = {...incident, dismissedAt:now, dismissReason:'automatic'};
    }
  }
}

function dismiss(records, key, generation, now) {
  if(typeof key!=='string'||typeof generation!=='string'||!Object.hasOwn(records,key))return false;
  const incident = records[key];
  if (!incident || incident.generation !== generation) return false;
  if (!incident.dismissedAt) records[key] = {...incident, dismissedAt:now, dismissReason:'manual'};
  return true;
}

/**
 * A complete inventory establishes confirmed deletion. Only an explicit
 * healthy reading establishes recovery for a subject that still exists.
 */
function reconcile(records, {source, observations, subjects, removed = [], complete = false}, state, now, newGeneration) {
  const existing = new Set(subjects);
  if (complete || removed.length) {
    const deleted = new Set(removed);
    for (const [key, record] of Object.entries(records)) {
      if (record.source === source && (deleted.has(record.subject) || complete && !existing.has(record.subject))) delete records[key];
    }
  }
  for (const observation of observations) {
    const {category,subject,status,name,area,detail,icon,urgent,startedAt,lastSeen} = observation;
    const key = keyOf(source,category,subject);
    if (status === 'healthy') {
      delete records[key];
    } else if (status === 'active') {
      const current = records[key];
      const firstSeen = Number.isFinite(startedAt) && startedAt > 0 && startedAt <= now ? startedAt : now;
      records[key] = {
        ...(current || {key,source,category,subject,generation:newGeneration(),startedAt:firstSeen}),
        name, area, detail, icon, lastSeen, urgent: urgent === true,
      };
    }
  }
  expire(records,state,now);
}

function batteryStatus({low, percentage, available}, threshold = 20) {
  if (available === false) return 'unknown';
  if (low === true) return 'active';
  if (typeof percentage === 'number' && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100) {
    return percentage <= threshold ? 'active' : 'healthy';
  }
  return low === false ? 'healthy' : 'unknown';
}

// Uses the device's icon when available in the panel library, then looks at its hardware traits.
function homeyIncidentIcon(device) {
  for(const supplied of [device.iconObj?.id,device.icon]){
    const icon=typeof supplied==='string'&&!supplied.startsWith('custom-')&&Icons.get(supplied);
    if(icon)return icon.id;
  }
  const kind=device.virtualClass||device.class;
  const driver=String(device.driverId||'').split(':').at(-1);
  const capabilities=device.capabilities||Object.keys(device.capabilitiesObj||{});
  const has=capability=>capabilities.some(id=>id===capability||id.startsWith(capability+'.'));
  if(kind==='camera'||/(?:^|[_-])camera(?:$|[_-])/i.test(driver))return 'camera';
  if(['tv','television','mediaplayer'].includes(kind)||driver==='cast'&&/\btv\b/i.test(device.name||''))return 'tv';
  if(kind==='button'||capabilities.some(id=>id.startsWith('dim.group_')))return 'power';
  if(has('alarm_contact'))return 'door';
  if(has('alarm_motion')||has('alarm_tamper'))return 'alarm';
  return ({speaker:'speaker',light:'bulb',socket:'power',switch:'power',lock:'lock',
    thermostat:'temperature',fan:'fan',windowcoverings:'curtains-open'})[kind];
}

const homeyAlarm = capability => /^alarm_(smoke|water|co|co2|tamper|heat)(?:\.|$)/.test(capability);
const homeyIncidentCapability = capability => capability === 'measure_battery' || capability === 'alarm_battery' || homeyAlarm(capability);

function projectHomeyDevice(device,id=device.id) {
  const {name,available,unavailableMessage,lastSeenAt}=device;
  const zone=typeof device.zone==='string'?device.zone:device.zone?.id;
  const capabilitiesObj=Object.fromEntries(Object.entries(device.capabilitiesObj||{})
    .filter(([id])=>homeyIncidentCapability(id))
    .map(([id,{value,title}])=>[id,{value,title}]));
  return {id,name,available,unavailableMessage,lastSeenAt,zone,capabilitiesObj,incidentIcon:homeyIncidentIcon(device)};
}

function homeySnapshot(source, devices, zones, {urgentDevices = [], batteryThreshold = 20} = {}) {
  const urgent = new Set(urgentDevices);
  const items = Object.values(devices);
  const observations = items.flatMap(device => {
    const read = capability => device.capabilitiesObj?.[capability]?.value;
    const zone = typeof device.zone === 'string' ? device.zone : device.zone?.id;
    const common = {subject:device.id,name:device.name,area:zones[zone]?.name,lastSeen:device.lastSeenAt,icon:Object.hasOwn(device,'incidentIcon')?device.incidentIcon:homeyIncidentIcon(device)};
    const battery = read('measure_battery');
    const alarms = Object.entries(device.capabilitiesObj || {}).filter(([capability]) =>
      homeyAlarm(capability));
    return [
      {...common, category:'homey:unavailable',
        status:device.available === false ? 'active' : device.available === true ? 'healthy' : 'unknown',
        detail:device.unavailableMessage, urgent:urgent.has(device.id)},
      {...common, category:'homey:battery',
        status:batteryStatus({low:read('alarm_battery'),percentage:battery,available:device.available},batteryThreshold),
        detail:typeof battery === 'number' ? `${battery}%` : undefined},
      {...common, category:'homey:alarm',
        status:device.available === false || !alarms.length ? 'unknown' :
          alarms.some(([,capability]) => capability.value === true) ? 'active' :
            alarms.every(([,capability]) => capability.value === false) ? 'healthy' : 'unknown',
        detail:alarms.filter(([,capability]) => capability.value === true)
          .map(([id,capability]) => capability.title || id).join(', ')},
    ];
  });
  return {source,observations,subjects:items.map(device => device.id),complete:true};
}

module.exports = {categoryNames,customCategory,customIconIds,customObservation,customObservations,DEFAULT_DISMISS_DAYS,DAY_MS,validDays,dismissDays,applicableDays,active,expire,dismiss,reconcile,batteryStatus,homeySnapshot,projectHomeyDevice,homeyIncidentCapability};
