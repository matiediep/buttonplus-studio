'use strict';

const {createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual} = require('node:crypto');
const {isIPv4} = require('node:net');
const {Agent} = require('node:http');
const {Readable} = require('node:stream');
const {setTimeout: wait} = require('node:timers/promises');

const panelId = /^[a-f0-9]{6}$/;
const nonce = /^[a-f0-9]{32}$/;
const key = /^[a-f0-9]{64}$/;
const path = /^(?:core|probe|firmware)\/[a-z0-9/-]{1,40}$/;
// Match Home Assistant's post-confirmation window for the HTTP callback and action session.
const pairingTimeoutMs = 40_000;
const maxPayload = 8192;
const envelopeBytes = 28;
const bulkErrors = {
  invalid_upload_headers: 'De uploadheaders zijn ongeldig.',
  invalid_size: 'Het uploadtype of de uploadgrootte is ongeldig.',
  stale_challenge: 'De eenmalige uploadcode is verlopen.',
  upload_unauthorized: 'Het paneel kon de upload niet authenticeren.',
  upload_memory: 'Het paneel heeft onvoldoende geheugen voor de upload.',
  upload_idle_timeout: 'Het paneel ontving 10 seconden geen uploadgegevens meer.',
  upload_deadline: 'De upload naar het paneel duurde langer dan 70 seconden.',
  upload_interrupted: 'De verbinding werd tijdens de upload onderbroken.',
  upload_crypto: 'Het paneel kon de upload niet ontsleutelen.',
  upload_integrity: 'De ontvangen upload kwam niet door de integriteitscontrole.',
  panel_offline: 'De paneelverbinding is weggevallen.',
  firmware_trial: 'Het paneel is de nieuwe firmware nog aan het bevestigen.',
  design_store_unavailable: 'De ontwerpopslag op het paneel is niet beschikbaar.',
  design_pending: 'Er staat al een ontwerp klaar om geactiveerd te worden.',
  invalid_design_token: 'De ontwerpidentificatie is ongeldig of al actief.',
  firmware_not_ready: 'Het paneel is nog niet klaar voor een firmware-update.',
  firmware_busy: 'Het paneel verwerkt al een firmware-update.',
  invalid_firmware_package: 'Het paneel accepteert dit firmwarepakket niet.',
};
const messages = new Set([
  'core/emoji/get', 'core/media/favorite', 'core/notifications/state',
  'probe/config/result', 'probe/info/result', 'probe/availability',
  'core/config/state', 'core/config/ack', 'core/page/state',
  'core/hardware/state', 'core/button/event', 'core/views/ack',
  'core/views/state', 'core/value/ack', 'core/image/ack',
  'core/image/state', 'core/button/ack', 'core/button/state',
  'core/button/action', 'core/button/states', 'core/main/ack',
  'core/main/state', 'core/main/object/ack', 'core/values/ack',
  'core/auto-dim/ack', 'core/auto-dim/state', 'core/illuminance/state',
  'core/brightness/main/ack', 'core/brightness/mini/ack', 'core/brightness/state',
  'core/sources/ack', 'core/sources/state', 'core/values/state',
  'core/design/progress', 'core/design/ack', 'core/design/state',
  'core/button/input', 'core/brightness/led/ack', 'firmware/reply',
  'core/switch-sync/state', 'core/switch-sync/ack', 'core/rear-light/state',
  'core/rear-light/ack', 'core/sleep/state', 'core/sleep/ack', 'core/restart/ack',
  'core/temperature/state', 'core/design/archive/state', 'core/pairing/code',
  'core/wifi/networks', 'core/wifi/status', 'core/network/address', 'core/incidents/dismiss', 'core/incidents/state', 'core/incidents/permanent/state', 'core/pin/ack', 'core/pin/result',
]);
const commands = new Set([
  'core/emoji/set',
  'core/notifications/set',
  'probe/config/get', 'probe/config/set', 'probe/info/get',
  'core/config/get', 'core/config/set', 'core/page/set',
  'core/hardware/get', 'core/led/rear/set', 'core/views/set',
  'core/views/get', 'core/value/set', 'core/image/set',
  'core/image/get', 'core/button/set', 'core/button/get',
  'core/button/states/get', 'core/main/set', 'core/main/get',
  'core/main/object/set', 'core/values/set', 'core/values/batch', 'core/media/frame', 'core/auto-dim/set',
  'core/brightness/main/set', 'core/brightness/mini/set', 'core/sources/set',
  'core/values/get', 'core/design/commit',
  'core/live/grant', 'core/firmware/grant', 'core/control/grant',
  'core/design/get', 'core/page/get', 'core/brightness/led/set',
  'firmware/request', 'core/switch-sync/get', 'core/switch-sync/set',
  'core/rear-light/get', 'core/rear-light/set', 'core/sleep/clock',
  'core/sleep/get', 'core/sleep/set', 'core/restart/set', 'core/design/archive/get', 'core/pairing/open',
  'core/wifi/scan', 'core/wifi/set', 'core/wifi/confirm', 'core/incidents/set', 'core/incidents/permanent', 'core/pin/open',
  'core/ethernet/set', 'core/ethernet/confirm',
]);

function challenge() { return randomBytes(16).toString('hex'); }

function signature(secret, direction, id, message) {
  return createHmac('sha256', Buffer.from(secret, 'hex'))
    .update('BP-HTTP/2 ' + direction + ' ').update(id).update(message).digest();
}

function encryptionKey(secret) {
  return createHmac('sha256', Buffer.from(secret, 'hex')).update('BP-HTTP/2 encryption').digest();
}

function encode(secret, direction, id, next, route, payload) {
  const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  if (!key.test(secret) || !panelId.test(id) || !nonce.test(next) || !path.test(route) ||
      !bytes.length || bytes.length > maxPayload) throw new Error('Invalid Button+ HTTP message.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  const encrypted = Buffer.concat([iv, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
  const message = [next, route, encrypted.toString('hex')].join('.');
  return message + '.' + signature(secret, direction, id, message).toString('hex');
}

function decode(secret, direction, id, next, message) {
  const maxHex = 2 * (maxPayload + envelopeBytes);
  if (typeof message !== 'string' || message.length > maxHex + 150) return null;
  const parts = message.split('.');
  const [suppliedNonce, route, payload, mac] = parts;
  if (parts.length !== 4 || suppliedNonce !== next || !path.test(route) || !key.test(mac) ||
      payload.length <= 2 * envelopeBytes || payload.length % 2 || payload.length > maxHex ||
      !/^[a-f0-9]+$/.test(payload)) return null;
  const expected = signature(secret, direction, id, message.slice(0, -65));
  if (!timingSafeEqual(expected, Buffer.from(mac, 'hex'))) return null;
  try {
    const sealed = Buffer.from(payload, 'hex');
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), sealed.subarray(0, 12));
    decipher.setAuthTag(sealed.subarray(-16));
    return {route, bytes: Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()])};
  } catch {
    return null;
  }
}

function bulkRequest(secret, id, next, kind, buffers, progress) {
  const size = buffers.reduce((total, bytes) => total + bytes.length, 0);
  const iv = randomBytes(12);
  const authorization = createHmac('sha256', Buffer.from(secret, 'hex')).update('BP-BULK/1 ').update(id)
    .update([next, kind, iv.toString('hex'), size].join('.')).digest('hex');
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  const body = Readable.from((function* () {
    let sent = 0;
    for (const bytes of buffers) {
      for (let offset = 0; offset < bytes.length; offset += 32768) {
        const part = bytes.subarray(offset, offset + 32768);
        yield cipher.update(part);
        sent += part.length;
        progress?.(sent, size);
      }
    }
    yield cipher.final();
    yield cipher.getAuthTag();
  })(), {objectMode:false});
  return {size, body, headers:{
    'Content-Type':'application/octet-stream', 'Content-Length':String(size + 16),
    'X-BP-Kind':kind, 'X-BP-Challenge':next, 'X-BP-IV':iv.toString('hex'),
    'X-BP-Authorization':authorization,
  }};
}

class PanelHttp {
  constructor({load, save, receive, observe, acceptsAction, requireActionSourceAddress = false, address, port = 80, actionPort, allowActionPortFallback = false}) {
    Object.assign(this, {save, receive, observe, acceptsAction, requireActionSourceAddress, address, port, actionPort, allowActionPortFallback});
    this.records = load() || {};
    this.pending = new Map();
    this.emojiPending = new Set();
    this.retries = new Map();
    this.states = new Map();
    this.liveStates = new Map();
    this.wifiJobs = new Map();
  }

  selected(id) { return Object.hasOwn(this.records, id); }

  state(id) {
    if (!this.states.has(id)) this.states.set(id, {challenge: challenge(), counts: {}});
    return this.states.get(id);
  }

  status(id) {
    const state = this.states.get(id);
    return {selected: this.selected(id), transport: 'http',
      connected: Date.now() - (state?.lastSeen || 0) < 90000,
      actionsConnected: this.actions?.connected(id, this.pairing(id)?.key) || false, ...state?.counts};
  }

  getChallenge(id) {
    if (!panelId.test(id) || !(this.selected(id) || this.pending.has(id)))
      throw new Error('Unknown Button+ HTTP pairing.');
    return {challenge: this.state(id).challenge};
  }

  event(id, message) {
    const next = this.getChallenge(id).challenge;
    const record = this.pairing(id);
    const supplied = typeof message === 'string' && message.slice(0, 32);
    const item = nonce.test(supplied) && decode(record.key, 'event', id, supplied, message);
    if (!item || !messages.has(item.route) ||
        (item.route === 'core/button/input' && (record.actionPort || !require('./PanelActions').decodeInput(item.bytes))))
      throw new Error('Invalid Button+ HTTP event.');
    if (supplied !== next) return {challenge: next, retry: true};
    const state = this.state(id);
    state.challenge = challenge();
    const online = this.status(id).connected;
    state.lastSeen = Date.now();
    if (item.route.startsWith('core/wifi/')) {
      const job = this.wifiJobs.get(id);
      if (job?.status === 'pending' && item.bytes.length > 4 && item.bytes.subarray(0, 4).equals(job.token)) {
        if (job.scan && item.route === 'core/wifi/networks') job.networks = item.bytes.subarray(4).toString();
        if (!job.scan && item.route === 'core/wifi/status' && item.bytes.length === 21) {
          const phase = item.bytes[4];
          const address = item.bytes.subarray(5).toString().split('\0', 1)[0];
          if (isIPv4(address) && (!job.phase || phase > job.phase)) Object.assign(job, {phase, address});
        }
      }
      return {challenge: state.challenge};
    }
    const boot = item.route === 'probe/availability' && /^online:([a-f0-9]{8})$/.exec(item.bytes.toString())?.[1];
    const restarted = boot && boot !== state.boot;
    if (restarted) {
      state.boot = boot;
      state.counts.bootNotifications = (state.counts.bootNotifications || 0) + 1;
    }
    if ((!online || restarted) && this.selected(id) && !this.pending.has(id)) this.announce(id);
    if (item.route === 'core/button/input') this.countInput(id, item.bytes);
    if (item.route === 'firmware/reply' && item.bytes.length === 24 && item.bytes[0] === 3 && item.bytes[5] === 0)
      state.counts.firmwareCommits = (state.counts.firmwareCommits || 0) + 1;
    if (item.route === 'core/values/ack' && [2,4].includes(item.bytes.length) && item.bytes.at(-1) === 0)
      state.counts.valueAcknowledgements = (state.counts.valueAcknowledgements || 0) + 1;
    if (this.selected(id) && !this.pending.has(id) && item.route !== 'probe/availability') this.deliver(id, item.route, item.bytes);
    return {challenge: state.challenge};
  }

  pairing(id) { return this.pending.get(id) || this.records[id]; }

  countInput(id, bytes) {
    const {counts} = this.state(id);
    counts.buttonInputs = (counts.buttonInputs || 0) + 1;
    if (bytes[2] === 2) counts.buttonClicks = (counts.buttonClicks || 0) + 1;
    if (bytes[2] === 5 || bytes[2] === 6) {
      counts.buttonSwitches = (counts.buttonSwitches || 0) + 1;
      counts.lastSwitch = {page:bytes[0], button:bytes[1], on:bytes[2] === 6};
    }
  }

  acceptAction(id, secret, bytes) {
    if (this.pending.has(id) || this.records[id]?.key !== secret || this.acceptsAction?.(id) === false)
      return false;
    this.countInput(id, bytes);
    this.deliver(id, 'core/button/input', bytes);
    return true;
  }

  async startActions() {
    if (!this.startingActions) {
      const {PanelActions} = require('./PanelActions');
      const actions = new PanelActions({
        address: this.address, port: this.actionPort, allowPortFallback: this.allowActionPortFallback, pairing: id => this.pairing(id),
        requireSourceAddress: this.requireActionSourceAddress,
        receive: (...args) => this.acceptAction(...args), observe: error => this.observe?.(error),
      });
      this.startingActions = actions.start().then(() => { this.actions = actions; }).catch(error => {
        this.startingActions = null;
        throw error;
      });
    }
    await this.startingActions;
  }

  announce(id) {
    this.deliver(id, 'probe/availability', Buffer.from('online'));
  }

  // Acknowledge the event immediately and queue at most one reply per paired panel.
  async replyEmoji(id, bytes) {
    const record = this.records[id];
    if (!record || this.emojiPending.has(id)) return;
    this.emojiPending.add(id);
    try {
      const payload = await require('./EmojiTile').emojiReply(bytes);
      if (payload && this.records[id] === record && !this.pending.has(id))
        await this.send(id, 'core/emoji/set', payload);
    } finally {
      this.emojiPending.delete(id);
    }
  }

  deliver(id, route, bytes) {
    if (route === 'core/emoji/get') {
      this.replyEmoji(id, bytes).catch(error => this.observe?.(error));
      return;
    }
    Promise.resolve().then(() => this.receive('buttonplus/' + id + '/' + route, bytes, false))
      .catch(error => this.observe?.(error));
  }

  /** Release the temporary credential when the window closes. */
  discardRetry(address) {
    clearTimeout(this.retries.get(address)?.timer);
    this.retries.delete(address);
  }

  /** Keep only identity and confirmed transport credentials, never the setup code. */
  rememberRetry({id, mac, firmware}, record) {
    for (const [address, entry] of this.retries)
      if (address === record.address || entry.info.id === id) this.discardRetry(address);
    if (this.retries.size >= 8) this.discardRetry(this.retries.keys().next().value);
    const timer = setTimeout(() => this.discardRetry(record.address), 600000);
    timer.unref?.();
    this.retries.set(record.address, {info:{id, mac, firmware, state:'ready'}, record, timer});
  }

  /** Return public identity only for the existing ownership check. */
  retryIdentity(address) {
    const saved = this.retries.get(address);
    if (!saved) throw new Error('Open CONFIG opnieuw en gebruik een nieuwe installatiecode.');
    return {...saved.info};
  }

  /** Read an authenticated TCP snapshot directly, even with both callbacks blocked. */
  async linkReport(info, record) {
    const base = 'http://' + record.address + ':8082/buttonplus/v1/';
    const options = {timeout:3000, size:128, redirect:'error'};
    try {
      const first = await this.fetch(base + 'challenge', options);
      const next = await first.text();
      if (!first.ok || !nonce.test(next)) return 'unknown';
      if (Number(info.firmware.split('.').at(-1)) < 390) return 'old';
      const body = encode(record.key, 'command', info.id, next, 'core/link/check', Buffer.from([1]));
      const response = await this.fetch(base + 'command', {...options, method:'POST', body});
      if (!response.ok) return 'rejected';
      const result = await response.text();
      if (!/^[a-f0-9]{32}\.[0-4]{3}\.[a-f0-9]{64}$/.test(result) || !result.startsWith(next) ||
          !timingSafeEqual(signature(record.key, 'link', info.id, result.slice(0,36)), Buffer.from(result.slice(37),'hex')))
        return 'invalid';
      return result.slice(33,36);
    } catch { return 'unknown'; }
  }

  /** Resume only the confirmed session after repeating the caller's ownership checks. */
  async pair({panelAddress, code, verify = () => {}}) {
    const {pairingIdentity, provisionPairing} = require('./PanelPairing');
    const retry = code === '@retry';
    const info = retry ? this.retryIdentity(panelAddress) : await pairingIdentity(panelAddress);
    const saved = retry && this.retries.get(panelAddress);
    if (info.state !== 'ready' || !/^0\.3\.(\d+)$/.test(info.firmware) ||
        Number(info.firmware.split('.').at(-1)) < 147)
      throw new Error('Open de koppelmodus op een paneel met firmware 0.3.147 of nieuwer.');
    if (this.pending.has(info.id)) throw new Error('Paneel wordt al gekoppeld via HTTP.');
    await verify(info);
    const {ACTION_BUILD} = require('./PanelActions');
    const record = retry ? saved.record : {address: panelAddress, key: randomBytes(32).toString('hex')};
    if (Number(info.firmware.split('.').at(-1)) >= ACTION_BUILD) {
      await this.startActions();
      record.actionPort = this.actions.port;
    }
    if (this.pending.has(info.id)) throw new Error('Paneel wordt al gekoppeld via HTTP.');
    if (retry && this.retries.get(panelAddress) !== saved)
      throw new Error('Open CONFIG opnieuw en gebruik een nieuwe installatiecode.');
    const prior = this.states.get(info.id);
    this.states.delete(info.id);
    this.pending.set(info.id, record);
    try {
      if (!retry) await provisionPairing(panelAddress, info, code, {
        http: true, host: this.address, port: this.port, token: record.key, actionPort: record.actionPort,
      });
      if (!retry) this.rememberRetry(info, record);
      const deadline = Date.now() + pairingTimeoutMs;
      const sleep = require('node:timers/promises').setTimeout;
      const ready = () => {
        const status = this.status(info.id);
        return status.connected && (!record.actionPort || status.actionsConnected);
      };
      while (!ready() && Date.now() < deadline) await sleep(250);
      if (!ready()) {
        const report = await this.linkReport(info, record);
        const status = this.status(info.id);
        const flags = Number(status.connected).toString() + Number(status.actionsConnected);
        if (!ready()) throw new Error(`[BP-LINK ${this.address} 0 ${this.port} ${record.actionPort || 0} ${report} ${flags}]`);
      }
      const records = {...this.records, [info.id]: record};
      await this.save(records);
      this.records = records;
      this.discardRetry(panelAddress);
      this.announce(info.id);
      return info;
    } catch (error) {
      if (prior) this.states.set(info.id, prior);
      else this.states.delete(info.id);
      throw error;
    } finally {
      this.pending.delete(info.id);
    }
  }

  async updateAddress(id, address) {
    const record = this.records[id];
    if (!record || !isIPv4(address) || record.address === address) return;
    const records = {...this.records, [id]: {...record, address}};
    await this.save(records);
    this.records = records;
    this.state(id).remoteChallenge = null;
  }

  async remove(id) {
    for (const [address, saved] of this.retries)
      if (saved.info.id === id) this.discardRetry(address);
    if (!this.selected(id)) return;
    const records = {...this.records};
    delete records[id];
    await this.save(records);
    this.records = records;
    this.states.delete(id);
    this.actions?.forget(id);
  }

  send(id, route, bytes) {
    const record = this.records[id];
    if (!record || !isIPv4(record.address) || !commands.has(route))
      return Promise.reject(new Error('Deze opdracht is ongeldig voor het gekoppelde HTTP-paneel.'));
    const state = this.state(id);
    return this.enqueue(state, () => this.request(id, record, state, route, bytes));
  }

  wifiStatus(id) {
    const job = this.wifiJobs.get(id);
    if (!job) return {status:'idle'};
    const {status, result, error} = job;
    return {status, ...result, error};
  }

  // Diagnostics append a selector to the scan token and never carry credentials.
  startWifi(id, {scan, diagnostics=false, ssid, password}, saveAddress) {
    const record = this.records[id];
    if (!record || !this.status(id).connected) throw new Error('Het paneel moet bereikbaar zijn.');
    if (this.wifiJobs.get(id)?.status === 'pending') throw new Error('De vorige wifi-opdracht is nog bezig.');
    const token = randomBytes(4);
    if (!token.readUInt32LE()) token[0] = 1;
    const job = {status:'pending', token, scan, diagnostics};
    let payload = diagnostics ? Buffer.concat([token,Buffer.of(1)]) : token;
    if (!scan) {
      if (typeof ssid !== 'string' || typeof password !== 'string') throw new Error('Vul de wifi-netwerknaam en het wachtwoord in.');
      const name = Buffer.from(ssid), secret = Buffer.from(password);
      try {
        if (!name.length || name.length > 32 || name.includes(0) || secret.includes(0) || secret.length > 64 ||
            (secret.length && secret.length < 8) || (secret.length === 64 && !/^[0-9a-f]{64}$/i.test(password)))
          throw new Error('Controleer de wifi-netwerknaam (maximaal 32 bytes) en het wachtwoord.');
        payload = Buffer.concat([token, Buffer.of(name.length), name, secret]);
      } finally { secret.fill(0); }
    }
    this.wifiJobs.set(id, job);
    this.runWifi(id, record, job, payload, saveAddress).then(result => {
      Object.assign(job, {status:'succeeded', result});
    }, error => {
      Object.assign(job, {status:'failed', error:error.message});
    });
    return this.wifiStatus(id);
  }

  async runWifi(id, record, job, payload, saveAddress) {
    const wait = require('node:timers/promises').setTimeout;
    const until = async (test, timeout) => {
      const deadline = Date.now() + timeout;
      while (!test()) {
        if (Date.now() >= deadline) throw new Error('Geen bevestiging van het paneel. Controleer het netwerk.');
        await wait(200);
      }
    };
    try { await this.send(id, job.scan ? 'core/wifi/scan' : 'core/wifi/set', payload); }
    finally { if (!job.scan) payload.fill(0); }
    if (job.scan) {
      await until(() => job.networks !== undefined, 8000);
      if (job.diagnostics) return {diagnostics:JSON.parse(job.networks)};
      const {networks, current} = JSON.parse(job.networks);
      return {networks, current};
    }
    await until(() => job.phase, 52000);
    if (job.phase === 1) {
      if (this.records[id]?.key !== record.key) throw new Error('De paneelkoppeling is intussen gewijzigd.');
      const address = job.address, state = this.state(id);
      await this.enqueue(state, () => this.request(id, {...record, address}, {}, 'core/wifi/confirm', job.token))
        .catch(() => {}); // The panel may have applied the confirmation before the response reached us.
      await until(() => job.phase > 1, 52000);
    }
    if (job.phase !== 2) throw new Error('Wifi kon niet worden gewijzigd. Het paneel probeert het vorige netwerk opnieuw.');
    if (this.records[id]?.key !== record.key) throw new Error('De paneelkoppeling is intussen gewijzigd.');
    await this.updateAddress(id, job.address);
    await saveAddress(job.address);
    this.announce(id);
    return {address:job.address};
  }

  sendLive(id, record, bytes) {
    if (!panelId.test(id) || !isIPv4(record.address) || !key.test(record.key) || bytes.length > 196)
      return Promise.reject(new Error('Ongeldige rechtstreekse paneelwaarde.'));
    let state = this.liveStates.get(id);
    if (!state || state.address !== record.address || state.key !== record.key) {
      state = {address:record.address,key:record.key};
      this.liveStates.set(id,state);
    }
    return this.enqueue(state, () => this.request(id, record, state, 'core/values/set', bytes, true));
  }

  enqueue(state, work) {
    const previous = state.queue?.catch(() => {}) || Promise.resolve();
    const job = previous.then(work).finally(() => {
      if (state.queue === job) state.queue = undefined;
    });
    state.queue = job;
    return job;
  }

  /** Serialize binary transfers and retry one interrupted image with the same generation. */
  uploadBulk(id, kind, buffers, progress, signal) {
    const artwork=kind==='artwork';
    if(artwork && (buffers.length!==2 || buffers[0].length!==21 || !buffers[1].length || buffers[1].length>230400))
      return Promise.reject(new Error('Ongeldige media-afbeelding.'));
    const record = this.records[id];
    if (!record || !isIPv4(record.address) || !artwork && !['firmware','design'].includes(kind))
      return Promise.reject(new Error('Ongeldige upload naar het gekoppelde paneel.'));
    const state = this.state(id);
    return this.enqueue(state, async () => {
      signal?.throwIfAborted();
      const base = 'http://' + record.address + ':8082/buttonplus/v1/';
      let next=artwork ? state.remoteChallenge : null;
      state.remoteChallenge = null;
      const options = {agent:false,size:256,redirect:'error',signal};
      for (let attempt = 0; ; attempt++) {
        if (attempt && !artwork) await wait(1500);
        signal?.throwIfAborted();
        let body;
        try {
          if(!next || attempt){
            const seed = await this.fetch(base + 'challenge', {...options,timeout:4500});
            next = seed.ok ? await seed.text() : '';
          }
          if (!nonce.test(next)) throw new Error('Ongeldige HTTP-uitdaging van het paneel.');
          const request=bulkRequest(record.key,id,next,kind,buffers,progress);
          body=request.body;
          const {size,headers}=request;
          const response = await this.fetch(base + 'upload', {...options,timeout:artwork?12000:85000,method:'POST',body,headers});
          if (response.status !== 202) {
            const reason = await response.text?.().catch(() => '');
            response.body?.destroy();
            if (attempt === 0 && response.status === 408 && reason === 'upload_idle_timeout') continue;
            if(artwork && !attempt && [409,503].includes(response.status))continue;
            const detail = Object.hasOwn(bulkErrors, reason) ? ' ' + bulkErrors[reason] : '';
            const error = new Error(`Paneel weigerde de binaire ${artwork ? 'afbeelding' : kind === 'design' ? 'configuratie' : 'firmware'}-upload (HTTP ${response.status}).${detail}`);
            if (detail) error.code = 'PANEL_' + reason.toUpperCase();
            throw error;
          }
          const receipt = await response.json();
          if (receipt.bytes !== size || !Number.isSafeInteger(receipt.receiveMs) || !nonce.test(receipt.challenge))
            throw new Error('Ongeldige ontvangstbevestiging voor de binaire upload.');
          state.remoteChallenge = receipt.challenge;
          if(artwork){
            state.counts.imageBytes=(state.counts.imageBytes||0)+size-21;
            state.counts.imageChunks=(state.counts.imageChunks||0)+1;
          }
          return receipt;
        } catch(error) {
          if(!artwork || attempt || signal?.aborted ||
            !(error.code==='PANEL_REPLY_TIMEOUT'||error.type==='body-timeout'||error.type==='system'))throw error;
        } finally {
          body?.destroy();
        }
      }
    });
  }

  async sendFrames(id, route, frames) {
    for (const payload of frames) {
      try {
        await this.send(id, route, payload);
      } catch (error) {
        // The firmware validates duplicates by transfer token, offset and bytes.
        if (route !== 'firmware/request' || error.code !== 'PANEL_REPLY_TIMEOUT') throw error;
        await this.send(id, route, payload);
      }
    }
  }

  async close() {
    for (const address of this.retries.keys()) this.discardRetry(address);
    this.agent?.destroy();
    await this.startingActions?.catch(() => {});
    await this.actions?.close();
  }

  async fetch(url, options) {
    try {
      return await require('../StudioFetch')(url, options);
    } catch (error) {
      if (error.type !== 'system' && error.type !== 'request-timeout') throw error;
      throw Object.assign(error, {code:'PANEL_REPLY_TIMEOUT'});
    }
  }

  // Preserve the status of atomic value rejections for the delivery queue.
  async request(id, record, state, route, bytes, live = false) {
    const batch=route==='core/values/batch'||route==='core/media/frame';
    const base = 'http://' + record.address + ':8082/buttonplus/v1/';
    this.agent ??= new Agent({keepAlive:true,maxSockets:1,maxFreeSockets:1,timeout:5000});
    const options = {timeout: route === 'core/wifi/scan' ? 8000 : route === 'firmware/request' ? 4500 : 1500,
      size:256, redirect:'error', agent:this.agent};
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!state.remoteChallenge) {
        const response = await this.fetch(base + (live ? 'live/challenge' : 'challenge'), options);
        state.remoteChallenge = response.ok ? await response.text() : '';
      }
      const body = encode(record.key, live ? 'live' : 'command', id, state.remoteChallenge, route, bytes);
      state.remoteChallenge = null;
      let response;
      try {
        response=await this.fetch(base + (live ? 'live' : 'command'), {...options, method:'POST', body});
      } catch(error) {
        if(!batch||attempt===2)throw error;
        continue;
      }
      if (response.status === 409 || response.status === 503) {
        if (response.status === 503) await require('node:timers/promises').setTimeout(50);
        continue;
      }
      if (!response.ok) {
        const error=new Error('Button+ HTTP command failed (' + response.status + ').');
        if(route==='core/values/batch')error.status=response.status;
        throw error;
      }
      let next;
      try { next=await response.text(); }
      catch(error) {
        if(!batch||attempt===2)throw error;
        continue;
      }
      if(batch) {
        const [challenge,receipt]=next.split('.');
        if(response.status!==200||!nonce.test(challenge)||receipt!==bytes.subarray(4,12).toString('hex')||next.length!==49)
          throw new Error('Het paneel gaf geen geldige bevestiging voor het waardepakket.');
        state.remoteChallenge=challenge;
        if(route==='core/media/frame'){
          // Count accepted pixel bytes only after a matching authenticated receipt.
          const size=bytes.length-21;
          if(size>0){
            state.counts.imageBytes=(state.counts.imageBytes||0)+size;
            state.counts.imageChunks=(state.counts.imageChunks||0)+1;
          }
          return;
        }
        if(bytes[12]===255)return;
        state.counts.valueWrites=(state.counts.valueWrites||0)+1;
        state.counts.valueBatches=(state.counts.valueBatches||0)+1;
        state.counts.batchedValues=(state.counts.batchedValues||0)+bytes[12];
        state.counts.valueAcknowledgements=(state.counts.valueAcknowledgements||0)+bytes[12];
        return;
      }
      if (nonce.test(next)) state.remoteChallenge = next;
      if (!live && route === 'core/values/set') state.counts.valueWrites = (state.counts.valueWrites || 0) + 1;
      return;
    }
    throw new Error('Ongeldige HTTP-uitdaging van het paneel.');
  }
}

module.exports = {PanelHttp, encode, decode, bulkRequest};
