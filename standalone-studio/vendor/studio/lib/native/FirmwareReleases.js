'use strict';

const {createHash, randomUUID} = require('node:crypto');

const API = 'https://api.github.com';
const ASSET = /^Studio-(0\.3\.[1-9]\d{0,5})\.bpf$/;
const REPOSITORY = 'matiediep/buttonplus-firmware-test';
const REPOSITORY_PATH = '/repos/' + REPOSITORY;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const LIMIT = 0x300000 + 117;
const CHECK_INTERVAL = 24 * 60 * 60 * 1000;
const RETRY_INTERVAL = 60 * 1000;
const DOWNLOAD_HOSTS = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com']);

function build(version) {
  return Number(/^0\.3\.(\d+)$/.exec(version || '')?.[1] || 0);
}

function newerApp(current, previous) {
  if (!/^\d+\.\d+\.\d+$/.test(previous || '')) return false;
  const old = previous.split('.').map(Number);
  for (const [i, part] of current.split('.').map(Number).entries()) {
    if (part !== old[i]) return part > old[i];
  }
  return false;
}

async function bytes(response, limit) {
  if (!response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('GitHub gaf een bestand met een ongeldige grootte.');
  }
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return Buffer.concat(parts, size);
      size += value.length;
      if (size > limit) throw new Error('Het GitHub-bestand is te groot.');
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

class FirmwareReleases {
  constructor(options) {
    Object.assign(this, options);
    this.fetch ||= globalThis.fetch;
  }

  async github(path, token, accept = 'application/vnd.github+json') {
    try {
      return await this.fetch(API + path, {
        headers:{Authorization:'Bearer ' + token, Accept:accept, 'User-Agent':'ButtonPlus-Studio',
          'X-GitHub-Api-Version':'2022-11-28'},
        redirect:'manual', signal:AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error('GitHub is momenteel niet bereikbaar.');
    }
  }

  async json(path, token, missingAllowed = false) {
    const response = await this.github(path, token);
    if (!response.ok) {
      await response.body?.cancel();
      if (missingAllowed && response.status === 404) return null;
      throw new Error(`GitHub gaf HTTP ${response.status}. Controleer het leestoken.`);
    }
    return JSON.parse(await bytes(response, 512 * 1024));
  }

  async check(config, force = false) {
    if (!config.token) return null;
    if (this.cache?.token === config.token &&
        !force && Date.now() < this.cache.until) return this.cache.promise;
    const cache = {token:config.token, until:Date.now() + CHECK_INTERVAL};
    cache.promise = (async () => {
      const repository = await this.json(REPOSITORY_PATH, config.token);
      if (repository.private !== true) throw new Error('De firmware-repository moet besloten zijn.');
      const release = await this.json(REPOSITORY_PATH + '/releases/latest', config.token, true);
      if (!release || release.draft || release.prerelease) return null;
      const assets = (release.assets || []).filter(asset => ASSET.test(asset.name));
      if (assets.length !== 1) throw new Error('De nieuwste release moet precies één Studio-firmwarepakket bevatten.');
      const {id, name, size, digest, state} = assets[0];
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(size) || size < 333 || size > LIMIT ||
          !DIGEST.test(digest) || state !== 'uploaded') throw new Error('Het firmwarebestand op GitHub is onvolledig.');
      return {id, version:ASSET.exec(name)[1], size, digest};
    })().catch(error => {
      cache.until = Date.now() + RETRY_INTERVAL;
      throw error;
    });
    this.cache = cache;
    return cache.promise;
  }

  async download(config, asset) {
    let response = await this.github(REPOSITORY_PATH + '/releases/assets/' + asset.id,
      config.token, 'application/octet-stream');
    if (response.status === 302) {
      const location = new URL(response.headers.get('location'), API);
      await response.body?.cancel();
      if (location.protocol !== 'https:' || location.port || location.username || location.password ||
          !DOWNLOAD_HOSTS.has(location.hostname)) throw new Error('GitHub gaf een onverwachte downloadlink.');
      try {
        response = await this.fetch(location, {redirect:'error', signal:AbortSignal.timeout(30000)});
      } catch {
        throw new Error('Het firmwarepakket kon niet worden gedownload.');
      }
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Firmware downloaden is mislukt (HTTP ${response.status}).`);
    }
    const file = await bytes(response, LIMIT);
    if (file.length !== asset.size || 'sha256:' + createHash('sha256').update(file).digest('hex') !== asset.digest ||
        require('./FirmwareUpdate').readPackage(file).version !== build(asset.version)) throw new Error('Het firmwarepakket wijkt af van de GitHub-release.');
    return file;
  }

  config(stored = this.load() || {}) {
    const {repository, ...config} = stored;
    if (repository !== undefined && String(repository).toLowerCase() !== REPOSITORY)
      return {appVersion:config.appVersion};
    return config;
  }

  start() {
    if(this.timer)return;
    this.closed = false;
    const stored = this.load() || {};
    const config = this.config(stored);
    if (config.appVersion !== this.version) {
      const pending = newerApp(this.version, config.appVersion) ? config.automatic || [] : [];
      this.save({...config, appVersion:this.version, pending, target:null});
    } else if (Object.hasOwn(stored, 'repository')) {
      this.save(config);
    }
    if (!config.token) return;
    this.timer = setInterval(() => this.background(), RETRY_INTERVAL);
    this.timer.unref?.();
    this.background();
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  background() {
    if (this.closed || this.backgroundWork || !this.config().token) return;
    this.backgroundWork = this.tick().catch(error => { this.backgroundError = error.message; })
      .finally(() => { this.backgroundWork = null; });
  }

  async tick() {
    const config = this.config();
    if (this.active() === false) return;
    const latest = await this.check(config);
    if (this.closed) return;
    this.backgroundError = '';
    let current = this.config();
    if (current.token !== config.token || !current.pending?.length) return;
    const target = current.target || latest;
    if (!target) {
      this.save({...current, pending:[]});
      return;
    }
    if (!current.target) {
      current = {...current, target};
      this.save(current);
    }
    if (this.busy() || this.installWork) return;
    const panels = this.panels();
    for (const id of current.pending) {
      if (this.closed || this.busy() || this.installWork) return;
      const panel = panels.find(item => item.id === id);
      if (!panel || build(panel.firmware) >= build(target.version)) {
        if (panel || this.panelsReady()) this.removePending(id);
        continue;
      }
      if (!this.eligible(panel, target)) continue;
      await this.install(panel.id, current, target, true);
      return;
    }
  }

  removePending(id) {
    const config = this.config();
    const pending = (config.pending || []).filter(panel => panel !== id);
    this.save({...config, pending, target:pending.length ? config.target : null});
  }

  eligible(panel, asset) {
    const installed = build(panel?.firmware);
    return panel?.available === true && installed >= this.minimum && installed < build(asset.version);
  }

  async install(id, config, asset, automatic = false) {
    if (!this.eligible(this.panels().find(panel => panel.id === id), asset))
      throw new Error('Het paneel moet bereikbaar zijn en oudere Studio-firmware gebruiken.');
    if (this.installWork || this.busy() || this.active() === false) throw new Error('Er loopt al een paneelbewerking.');
    const operationId = randomUUID();
    this.installWork = operationId;
    try {
      const file = await this.download(config, asset);
      const current = this.config();
      if (this.closed || this.active() === false ||
          current.token !== config.token || automatic && !current.pending?.includes(id)) {
        throw new Error('De firmware-instellingen zijn gewijzigd. Controleer opnieuw op updates.');
      }
      if (this.busy()) throw new Error('Er loopt al een paneelbewerking.');
      const panel = this.panels().find(item => item.id === id);
      if (!this.eligible(panel, asset)) throw new Error('Het paneel moet bereikbaar zijn en oudere Studio-firmware gebruiken.');
      if (automatic) this.removePending(id);
      this.last = {operationId, panelId:id, version:asset.version, automatic};
      await this.apply(id, operationId, file);
      return {operationId};
    } catch (error) {
      if (this.last?.operationId === operationId) this.last.error = error.message;
      throw error;
    } finally {
      this.installWork = null;
    }
  }

  async request({action, panelId, token, automatic, version, assetId} = {}) {
    let config = this.config();
    if (action === 'configure') {
      if (typeof token !== 'string' || !/^[A-Za-z0-9_]{20,255}$/.test(token))
        throw new Error('Ongeldig GitHub-toegangstoken.');
      if (token !== config.token) {
        await this.check({token}, true);
        const latest = this.config();
        if (latest.token !== config.token)
          throw new Error('De firmware-instellingen zijn gewijzigd. Controleer opnieuw op updates.');
        config = {...latest, token};
        this.save(config);
      }
      this.start();
      config = this.config();
    } else if (action === 'disconnect') {
      config = {appVersion:config.appVersion, automatic:[], pending:[], target:null};
      this.cache = null;
      this.save(config);
      this.close();
    } else if (action === 'automatic') {
      if (!config.token || typeof automatic !== 'boolean' || !this.panels().some(panel => panel.id === panelId)) {
        throw new Error('Kies een fysiek paneel en configureer eerst GitHub-toegang.');
      }
      const enabled = new Set(config.automatic || []);
      if (automatic) enabled.add(panelId);
      else enabled.delete(panelId);
      this.save({...config, automatic:[...enabled]});
      if (!automatic) this.removePending(panelId);
      config = this.config();
    } else if (action === 'install') {
      const asset = await this.check(config);
      if (!asset || version !== asset.version || assetId !== asset.id) throw new Error('De aangeboden versie is gewijzigd. Controleer opnieuw.');
      return this.install(panelId, config, asset);
    } else if (!['state', 'check'].includes(action)) {
      throw new Error('Onbekende firmwarebewerking.');
    }
    const panel = this.panels().find(item => item.id === panelId);
    const result = {configured:!!config.token, bundled:this.bundled?.() || null, installed:panel?.firmware || null,
      paired:!!panel, automatic:(config.automatic || []).includes(panelId), pending:(config.pending || []).includes(panelId)};
    try {
      if (this.last?.panelId === panelId) {
        result.last = {...this.last, ...(this.last.error ? {status:'failed'} : this.status(this.last.operationId))};
      }
    } catch { /* A firmware operation from another source replaced the finished job. */ }
    try {
      const asset = await this.check(config, action === 'check');
      result.latest = asset?.version || null;
      result.assetId = asset?.id || null;
      result.installable = Boolean(asset && this.eligible(panel, asset) && !this.busy() && !this.installWork);
      if (result.pending && this.backgroundError) result.error = this.backgroundError;
    } catch (error) { result.error = error.message; }
    return result;
  }
}
module.exports = {FirmwareReleases};
