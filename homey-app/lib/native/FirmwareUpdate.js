'use strict';

const {createHash, randomBytes} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {performance} = require('node:perf_hooks');

const SLOT_BYTES = 0x300000;
const PACKAGE_LIMIT = SLOT_BYTES + 117;
const FILE_CHUNK = 24 * 1024;
const UPLOAD_IDLE_MS = 60000;
const UPLOAD_EXPIRED = 'De firmware-upload is onderbroken.';
const STATUS = 0, COMMIT = 3, CONFIRM = 4, MIGRATE_LAYOUT = 5;
const STABLE = 1, READY = 3;
const BAD_STATE = 2;
const COMMIT_TIMEOUT = 30000;

function readPackage(file) {
  if (file.length < 45 || file.subarray(0, 4).toString() !== 'BPF1') throw new Error('Ongeldig Studio-firmwarepakket.');
  const signatureSize = file[44];
  const image = file.subarray(45 + signatureSize);
  const version = file.readUInt32LE(8);
  if (!signatureSize || signatureSize > 72 || image.length < 288 || image.length > SLOT_BYTES ||
      image.length !== file.readUInt32LE(4) || !version || version > 999999 ||
      !createHash('sha256').update(image).digest().equals(file.subarray(12,44))) {
    throw new Error('Het Studio-firmwarepakket is beschadigd.');
  }
  return {manifest:Buffer.concat([file.subarray(0,44),file.subarray(45,45+signatureSize)]),image,version};
}

function firmwareCall(client, id) {
  const token = randomBytes(4);
  if (!token.readUInt32LE()) token[0] = 1;
  const header = op => Buffer.concat([Buffer.of(op), token]);
  const matches = (bytes, key) => bytes.length === 24 && bytes.subarray(0,5).equals(key);
  return {
    async command(op, data = Buffer.alloc(0)) {
      const key = header(op);
      const reply = await client.retryRequest(id, 'firmware/request', Buffer.concat([key, data]), 'firmware/reply',
        bytes => matches(bytes, key), op === MIGRATE_LAYOUT ? 120000 : op === COMMIT ? COMMIT_TIMEOUT : 1800);
      return firmwareReply(reply);
    },
    async transfer(firmware, progress) {
      const header=Buffer.concat([token,Buffer.of(firmware.manifest.length)]);
      return client.transport.uploadBulk(id,'firmware',[header,firmware.manifest,firmware.image],
        (sent,total)=>progress('sending',Math.min(100,Math.floor(sent/total*100))));
    },
  };
}

async function sendFirmware(client, id, firmware, progress, timing={}) {
  return client.serial(id, async () => {
    const {command:call, transfer} = firmwareCall(client, id);
    const phaseStart = performance.now();
    const measure = (phase, start) => timing.record?.(phase, Math.round(performance.now() - start));
    let old;
    try { old = await call(STATUS); }
    catch (error) {
      if (error.code !== 'PANEL_REPLY_TIMEOUT') throw error;
      throw new Error('Geen firmware-updatefunctie bereikbaar. Controleer de verbinding en of de USB-migratie is uitgevoerd.');
    }
    checkActiveVersion(old,firmware);
    measure('prepareMs', phaseStart);
    const transferStart = performance.now();
    const receipt = await transfer(firmware, progress);
    measure('transferMs', transferStart);
    timing.record?.('panelReceiveMs', receipt.receiveMs);
    progress('flashing',100);
    const flashStart = performance.now();
    try {
      const receipt = await call(COMMIT);
      measure('commitMs', flashStart);
      timing.record?.('flashMs', receipt.flashMs);
    } catch (error) {
      // A retry can reach the new slot after the original COMMIT rebooted
      // the panel. That slot no longer has a staged update to commit.
      if (error.code !== 'PANEL_REPLY_TIMEOUT' &&
          !(error.firmwareStatus === BAD_STATE && isUpdatedSlot(error.panel, old, firmware))) throw error;
      timing.record?.('commitMs', null);
    }
    progress('verifying',100);
    const trialStart = performance.now();
    const result = await verifyTrial(old, firmware, call, timing);
    measure('trialMs', trialStart);
    return result;
  });
}

function isUpdatedSlot(current, old, firmware) {
  return [1,2].includes(current.slot) && current.slot !== old.slot && current.version === firmware.version;
}

async function verifyTrial(old, firmware, call, timing) {
  const started = Date.now();
  const deadline = started + (timing.deadline ?? 115000);
  const grace = timing.grace ?? 8000;
  while (Date.now() < deadline) {
    await delay(timing.interval ?? 900);
    let current;
    try { current = await call(STATUS); }
    catch (error) { if (error.code === 'PANEL_REPLY_TIMEOUT') continue; throw error; }
    if (isUpdatedSlot(current, old, firmware)) {
      if (current.state === READY) {
        try { await call(CONFIRM,current.trial); }
        catch (error) { if (error.code !== 'PANEL_REPLY_TIMEOUT') throw error; }
      }
      if (current.state === STABLE) return {firmware:`0.3.${current.version}`,slot:`app${current.slot}`};
    }
    if (Date.now() - started >= grace && current.state === STABLE && current.slot === old.slot && current.version === old.version)
      throw new Error(`Update niet toegepast. Firmware 0.3.${old.version} is actief in app${old.slot}.`);
  }
  throw new Error('De definitieve firmwareversie kon niet worden gecontroleerd. Controleer de verbinding met het paneel.');
}

function firmwareReply(reply) {
  if (reply.length !== 24) throw new Error('Het paneel gaf een ongeldige firmwarestatus terug.');
  const panel={state:reply[6],slot:reply[7],version:reply.readUInt32LE(8),trial:reply.subarray(12,16),
    offset:reply.readUInt32LE(16),flashMs:reply[0] === COMMIT ? reply.readUInt32LE(20) : undefined};
  if (reply[5]) {
    const reasons = ['','ongeldige opdracht','paneel is niet klaar','bestand of handtekening afgekeurd','schrijffout','onvoldoende vrij geheugen op het paneel'];
    const error = new Error(`Paneel weigerde de firmware-update: ${reasons[reply[5]] || 'onbekende fout'}.`);
    throw Object.assign(error,{firmwareStatus:reply[5],panel});
  }
  return panel;
}

function checkActiveVersion(old, firmware) {
  if (old.state !== STABLE || ![1,2].includes(old.slot)) throw new Error('Het paneel is nog niet klaar voor firmware-updates.');
  if (firmware.version <= old.version) throw new Error('Kies een firmwareversie die nieuwer is dan de actieve versie.');
}

// A controller can verify a signed trial after the package was sent by
// another trusted LAN client. Confirmation still uses the panel's trial token.
async function inspectFirmware(client, id, expected) {
  return client.serial(id, async () => {
    const {command:call} = firmwareCall(client, id);
    let current = await call(STATUS);
    if (expected && current.state === READY && current.version === expected.version &&
        current.slot === expected.slot) {
      await call(CONFIRM, current.trial);
      current = await call(STATUS);
    }
    return {firmware:`0.3.${current.version}`, slot:`app${current.slot}`,
      state:current.state, offset:current.offset};
  });
}

async function migrateFirmwareLayout(client, id) {
  return client.serial(id, async () => {
    const {command} = firmwareCall(client, id);
    const current = await command(STATUS);
    if (current.state !== STABLE) throw new Error('Bevestig de proefstart vóór de flashmigratie.');
    await command(MIGRATE_LAYOUT, Buffer.from('BPM1'));
    return {accepted:true};
  });
}

class FirmwareUpdates {
  /** Tracks the update through confirmation and the owning controller’s follow-up work. */
  constructor(studio, sendSelected = sendFirmware, complete) {
    this.studio = studio;
    this.sendSelected = sendSelected;
    this.complete = complete;
  }

  clearUpload(job) {
    clearTimeout(job.uploadTimer);
    job.uploadTimer = undefined;
    job.file = null;
  }

  touchUpload(job) {
    job.updated = Date.now();
    clearTimeout(job.uploadTimer);
    job.uploadTimer = setTimeout(() => {
      this.clearUpload(job);
      job.status = 'failed';
      job.error = UPLOAD_EXPIRED;
    },UPLOAD_IDLE_MS);
    job.uploadTimer.unref();
  }

  upload({panelId,operationId,size,offset,chunk}) {
    if (typeof operationId !== 'string' || !/^[a-z0-9-]{12,80}$/.test(operationId) ||
        !Number.isInteger(size) || size < 333 || size > PACKAGE_LIMIT ||
        !Number.isInteger(offset) || offset < 0 ||
        typeof chunk !== 'string' || chunk.length > FILE_CHUNK * 4 / 3 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(chunk)) throw new Error('Ongeldig firmware-uploaddeel.');
    this.studio.device(panelId);
    const bytes = Buffer.from(chunk,'base64');
    if (bytes.toString('base64') !== chunk || !bytes.length || offset + bytes.length > size)
      throw new Error('Ongeldig firmware-uploaddeel.');
    const now = Date.now();
    let job = this.job;
    if (job?.id !== operationId || job?.panelId !== panelId) {
      if (offset !== 0 || job?.status === 'running' ||
          (job?.status === 'uploading' && now - job.updated < 15000))
        throw new Error('Er loopt al een firmware-update. Probeer zo nodig opnieuw.');
      if (job) this.clearUpload(job);
      this.job = job = {id:operationId,panelId,size,offset:0,status:'uploading',percent:0,file:Buffer.alloc(size)};
    }
    if (job.size !== size) throw new Error('Ongeldige pakketlengte.');
    if (job.status === 'failed' && job.error === UPLOAD_EXPIRED) throw new Error(job.error);
    if (job.status !== 'uploading') return this.status(operationId);
    if (offset < job.offset && offset + bytes.length <= job.offset &&
        bytes.equals(job.file.subarray(offset,offset+bytes.length))) {
      this.touchUpload(job);
      return this.status(operationId);
    }
    if (offset !== job.offset) throw new Error('Onverwachte positie in de firmware-upload.');
    bytes.copy(job.file,offset);
    job.offset += bytes.length;
    this.touchUpload(job);
    return this.status(operationId);
  }

  stage(panelId, operationId, file) {
    this.studio.device(panelId);
    if (['uploading','running'].includes(this.job?.status) || this.studio.busy)
      throw new Error('Er loopt al een firmware-update of paneelbewerking.');
    this.job = {id:operationId,panelId,size:file.length,offset:file.length,status:'uploading',percent:0,file};
    this.touchUpload(this.job);
  }

  /** Runs the signed update and waits for controller work after a confirmed boot. */
  start(operationId) {
    const job = this.get(operationId);
    if (job.status !== 'uploading') return this.status(operationId);
    if (job.offset !== job.size || this.studio.busy) throw new Error('De upload is onvolledig of er loopt al een paneelbewerking.');
    const device = this.studio.device(job.panelId);
    const file = job.file;
    let firmware;
    try { firmware = readPackage(file); }
    catch (error) {
      Object.assign(job,{status:'failed',error:error.message});
      throw error;
    } finally { this.clearUpload(job); }
    job.status = 'running';
    job.phase = 'sending';
    this.studio.busy = true;
    const progress=(phase,percent)=>Object.assign(job,{phase,percent});
    job.timings = {bytes:firmware.image.length};
    const update = (job.runUpgrade || this.sendSelected)(this.studio.app.runtime.native, device.nativeId, firmware, progress, {
      record:(phase, ms) => { job.timings[phase] = ms; },
    }, job.panelId);
    job.finished = update.then(async result=>{
      device.firmwareVersion = result.firmware;
      await this.complete?.(device,result.firmware);
      Object.assign(job,{status:'succeeded',result});
      this.studio.app.runtime.diagnostics?.limited('firmware-finish','panel-firmware');
    }).catch(error=>{
      this.studio.app.runtime.diagnostics?.error('panel-firmware',error);
      Object.assign(job,{status:'failed',error:error.message});
    }).finally(()=>{
      this.studio.busy = false;
      this.studio.app.runtime.scheduleEditorCleanup?.();
    });
    return this.status(operationId);
  }

  get(id) {
    if (!this.job || this.job.id !== id) throw new Error('Firmware-update niet gevonden.');
    return this.job;
  }

  status(id) {
    const {status,phase,percent,offset,error,result,timings} = this.get(id);
    return {status,phase,percent,offset,error,result,timings};
  }
}
module.exports = {FirmwareUpdates,readPackage,sendFirmware,inspectFirmware,migrateFirmwareLayout};
