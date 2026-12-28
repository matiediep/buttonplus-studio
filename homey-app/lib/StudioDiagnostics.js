'use strict';

const { randomUUID } = require('node:crypto');
const { getHeapStatistics } = require('node:v8');

const INTERVAL_MS = 5000;
const MENU = {
  nav: new Set(['panels', 'library', 'configuration']),
  'configuration-section': new Set(['dateTime', 'colors', 'icons', 'mqtt', 'firmware', 'manage', 'documentation']),
  action: new Set(['open-panel', 'new-panel', 'edit-current', 'edit-design', 'open-weather-templates',
    'open-date-time-templates', 'choose-backup', 'open-backup-download', 'open-firmware', 'check-panels',
    'test-broker', 'controller-access', 'export-designs', 'export-before-import', 'import-backup',
    'diagnostics-view', 'diagnostics-download', 'diagnostics-share', 'renderer-error', 'renderer-rejection']),
};
const OPERATIONS = new Set([
  'studioBootstrap', 'studioLive', 'studioEditor', 'studioEditorCatalogue', 'studioEditorDevices', 'studioConfiguration', 'studioPreviewValues', 'studioRecentValues',
  'studioWeatherSearch', 'studioWeatherSelect', 'studioTestMqttConnection', 'studioPreviewMqtt',
  'studioBackupExport', 'studioBackupDownload', 'studioBackupPreview', 'studioBackupImport',
  'studioIconUpload', 'studioIconSync', 'studioRemovePanel', 'studioSaveConfiguration',
  'studioDeploy', 'studioStartDeployment', 'studioRestore', 'studioFirmwareUpload', 'studioFirmwareStart',
]);
const READ_ROUTES = new Set([
  '/studio', '/studio/editor', '/studio/editor/catalogue', '/studio/live',
  '/studio/configuration', '/studio/controller/panels', '/studio/controller/peer-workspaces',
]);
const ROUTES = new Set([
  '/studio/editor/devices', '/studio/live/artwork', '/studio/live/values', '/studio/live/recent', '/studio/weather/search', '/studio/weather/select', '/studio/mqtt/test', '/studio/mqtt/preview',
  '/studio/backup/export', '/studio/backup/preview', '/studio/backup/import',
  '/studio/icons/upload', '/studio/icons/sync', '/studio/panel/remove', '/studio/configuration',
  '/studio/deploy/start', '/studio/firmware/upload', '/studio/firmware/start',
  '/desktop/discover', '/desktop/inspect', '/desktop/pair', '/desktop/configuration/read',
]);

function processCpuMicros() {
  try {
    const {user, system} = process.cpuUsage();
    return user + system;
  } catch { return null; }
}

function errorDetails(error) {
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,47}$/.test(error.code)
    ? error.code : 'ERROR';
  const frames = typeof error?.stack === 'string' ? error.stack.split('\n').slice(1, 12)
    .filter(line => /^\s+at\s/.test(line))
    .map(line => line.match(/(?:^|[\\/])((?:lib|drivers|src)[\\/][\w./\\-]+\.[cm]?js:\d+:\d+)\)?$/)?.[1])
    .filter(Boolean).slice(0, 4).map(frame => frame.slice(0, 100)) : [];
  return frames.length ? {code, frames} : {code};
}

class StudioDiagnostics {
  constructor({log, app, metrics = () => ({}), onStorageError = () => {}, sampleHistory}) {
    Object.assign(this, {log, app, metrics, onStorageError, sampleHistory});
    this.id = randomUUID();
    this.enabled = false;
    this.storageFailed = false;
    this.repeats = new Map();
    this.traffic = {received:0, receivedBytes:0, sent:0, sentBytes:0};
    this.fatal = (error, origin) => {
      this.record('process-fatal', {...errorDetails(error), origin});
      this.sample();
    };
  }

  accessLog(work, fallback) {
    try {
      const result=work();
      this.storageFailed=false;
      return result;
    } catch(error) {
      if(!this.storageFailed)this.onStorageError(error);
      this.storageFailed=true;
      return fallback;
    }
  }

  read() { return this.accessLog(()=>this.log.read(),[]); }

  enable({startup = false} = {}) {
    if (this.enabled) return;
    const previous=this.accessLog(()=>this.log.last());
    this.enabled = true;
    if(previous?.run && previous.run!==this.id && previous.runActive!==false){
      this.record('previous-run-ended-unexpectedly',{lastSeen:previous.at,previousRun:previous.run});
    }
    this.record(startup ? 'process-start' : 'diagnostics-enabled', {...this.app, uptimeSeconds: Math.floor(process.uptime())});
    this.lastSample = Date.now();
    this.cpu = processCpuMicros();
    this.sample();
    this.timer = setInterval(() => this.sample(), INTERVAL_MS);
    this.timer.unref();
    process.on('uncaughtExceptionMonitor', this.fatal);
  }

  stop(reason = 'process-stop') {
    if (!this.enabled) return;
    this.record(reason,{runActive:false});
    clearInterval(this.timer);
    process.removeListener('uncaughtExceptionMonitor', this.fatal);
    this.enabled = false;
    this.repeats.clear();
  }

  record(event, data = {}) {
    if (!this.enabled) return;
    this.accessLog(()=>this.log.append({at:new Date().toISOString(),run:this.id,event,...data}));
  }

  sample() {
    const now = Date.now(), duration = now - this.lastSample;
    let memory, peakRss;
    // Homey's sandbox can hide /proc/self/stat, which libuv uses to read RSS.
    try { memory = process.memoryUsage(); }
    catch {
      const heap = getHeapStatistics();
      memory = {rss:null, heapUsed:heap.used_heap_size, heapTotal:heap.total_heap_size, external:heap.external_memory};
    }
    try { peakRss = process.resourceUsage().maxRSS * 1024; }
    catch { peakRss = null; }
    const cpu = processCpuMicros();
    let metrics;
    try { metrics = this.metrics(); }
    catch (error) { this.error('diagnostic-sample',error); }
    const sample={
      ...metrics, mqttTraffic:{...this.traffic}, ...memory, peakRss, uptimeSeconds: Math.floor(process.uptime()),
      intervalMs: duration, cpuMicros: cpu === null || this.cpu === null ? null : cpu - this.cpu,
    };
    if(this.sampleHistory){
      this.latestSample={at:new Date(now).toISOString(),run:this.id,event:'process-sample',...sample};
      this.sampleHistory(sample);
    }else this.record('process-sample',sample);
    this.traffic.received = this.traffic.receivedBytes = this.traffic.sent = this.traffic.sentBytes = 0;
    this.cpu = cpu;
    this.lastSample = now;
    for (const [key, item] of this.repeats) {
      if (item.suppressed) this.record('repeated-event', {operation: key, count: item.suppressed});
      if (now - item.at >= INTERVAL_MS) this.repeats.delete(key);
      else item.suppressed = 0;
    }
  }

  limited(event, operation, details) {
    if (!this.enabled) return;
    const key = event + ':' + operation;
    const item = this.repeats.get(key);
    if (item) { item.suppressed++; return; }
    this.repeats.set(key, {at: Date.now(), suppressed: 0});
    this.record(event, {operation, ...details});
  }

  mqtt(direction, bytes) {
    if (!this.enabled) return;
    this.traffic[direction]++;
    this.traffic[direction+'Bytes'] += bytes;
  }

  error(operation, error) {
    if (this.enabled) this.limited('error', operation, errorDetails(error));
  }

  async trace(operation, work) {
    if (!this.enabled) return work();
    const start = Date.now();
    this.limited('operation-start', operation);
    try {
      const result = await work();
      this.limited('operation-finish', operation, {elapsedMs: Date.now() - start});
      return result;
    } catch (error) {
      this.error(operation, error);
      throw error;
    }
  }

  api(name, work) { return OPERATIONS.has(name) ? this.trace(name, work) : work(); }
  route(method, route, work) { return (method === 'GET' ? READ_ROUTES : method === 'POST' ? ROUTES : null)?.has(route)
      ? this.trace(route, work) : work(); }

  request({action, group, choice} = {}) {
    if (action === 'menu') {
      if (Object.hasOwn(MENU, group) && MENU[group].has(choice)) this.limited('menu', group + ':' + choice);
      return {enabled: this.enabled};
    }
    if (action === 'reset') {
      if(!this.accessLog(()=>{this.log.clear();return true;},false))
        throw new Error('Diagnostiek kon niet worden opgeslagen.');
      this.repeats.clear();
      this.latestSample=undefined;
      this.record('diagnostics-reset');
      return this.summary();
    }
    if (action === 'summary') return this.summary();
    if (action === 'report') {
      this.record('diagnostics-export');
      return {format: 'buttonplus-studio-diagnostics', version: 1, exportedAt: new Date().toISOString(),
        app: this.app, events: this.latestSample?[...this.read().slice(-599),this.latestSample].sort((a,b)=>String(a.at).localeCompare(String(b.at))):this.read()};
    }
    throw new Error('Onbekende diagnostiekactie.');
  }

  summary() {
    const overview=this.accessLog(()=>this.log.summary(),{count:0,sample:undefined,latest:[]});
    return {enabled:this.enabled,storageFailed:this.storageFailed,...overview,...(this.latestSample?{sample:this.latestSample}:{})};
  }
}

module.exports = StudioDiagnostics;
