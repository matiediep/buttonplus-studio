'use strict';

const {MAX_PAGES}=require('../../settings/device-pages');
const {displayText}=require('./display-text.cjs');
const {encodeValueId}=require('./value-id.cjs');
const {PanelValueQueue,supportsValueBatches}=require('./PanelValueQueue');
/* eslint-disable no-control-regex -- Firmware text rejects ASCII controls. */

const {randomBytes} = require('node:crypto');
const {performance} = require('node:perf_hooks');
const {setTimeout: delay} = require('node:timers/promises');
const {MAX_READBACK_BYTES}=require('../StudioIcons');
const {formatter}=require('../../settings/weather-templates');
const {detectedRgbConnectors}=require('../../settings/display-model');


class PanelClient {
  constructor(transport) {
    this.transport = transport;
    this.pending = new Map();
    this.queues = new Map();
    this.reads = new Map();
    this.designRevisions = new Map();
    if(transport.publishValueBatch) this.valueQueue=new PanelValueQueue((id,revision,bytes)=>this.serial(id,async()=>{
      if(revision!==this.designRevisions.get(id))return false;
      await transport.publishValueBatch(id,bytes);
      return true;
    }));
  }

  receive(topic, bytes, retained) {
    const entry = this.pending.get(topic);
    if (!retained && entry && entry.accept(bytes)) entry.resolve(bytes);
  }

  async serial(id, work) {
    const previous = this.queues.get(id) || Promise.resolve();
    const job = previous.catch(() => {}).then(work);
    this.queues.set(id, job);
    try { return await job; }
    finally { if (this.queues.get(id) === job) this.queues.delete(id); }
  }

  /** Applies a notification command and verifies the panel's matching acknowledgement. */
  updateNotification(id, action, fields) {
    const {encodeNotification, errors} = require('./PanelNotifications.cjs');
    const operation = encodeNotification(action, fields);
    const nonce = randomBytes(4);
    return this.serial(id, async () => {
      const reply = await this.request(id, 'core/notifications/set', Buffer.concat([nonce, operation]),
        'core/notifications/state', bytes => bytes.length === 5 && bytes.subarray(0, 4).equals(nonce));
      if (reply[4]) throw new Error(errors[reply[4]] || 'Ongeldige notificatiebevestiging van het paneel.');
    });
  }

  /** Reads or updates the paired panel's durable incident suppressions. */
  permanentIncidents(id, key, selection) {
    if(key!==undefined&&(typeof key!=='string'||!/^[a-f0-9]{32}$/.test(key)))
      throw new Error('Ongeldige permanente afmelding.');
    const nonce=randomBytes(4);
    let payload=key===undefined?nonce:Buffer.concat([nonce,Buffer.from(key,'hex')]);
    if(selection!==undefined){
      const {operation,page,scope,ids}=selection||{};
      const commit=operation==='confirm';
      const pattern=commit?/^[a-f0-9]{32}$/:/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
      if(key!==undefined||(!commit&&operation!=='preview')||!Number.isInteger(page)||page<1||page>MAX_PAGES||
        !['recent','all'].includes(scope)||!Array.isArray(ids)||ids.length>(commit?32:64)||(commit&&!ids.length)||
        new Set(ids).size!==ids.length||Array.from(ids).some(value=>typeof value!=='string'||!pattern.test(value)))
        throw new Error('Ongeldige permanente afmelding.');
      payload=Buffer.concat([nonce,Buffer.of(commit?0xa2:0xa1,page,Number(scope==='recent')),
        ...ids.map(value=>Buffer.from(value,commit?'hex':'ascii'))]);
    }
    return this.serial(id,async()=>{
      const reply=await this.request(id,'core/incidents/permanent',payload,'core/incidents/permanent/state',
        bytes=>bytes.length>=5&&bytes.subarray(0,4).equals(nonce));
      if(reply[4]===2)throw new Error('Maximaal 32 permanente afmeldingen per paneel.');
      if(reply[4]===3)throw new Error('Deze melding is inmiddels gewijzigd.');
      if(reply[4]!==0)throw new Error('Permanente afmeldingen konden niet worden bijgewerkt.');
      const rows=[];
      let offset=5;
      const field=limit=>{
        const length=reply[offset++];
        if(length===undefined||length>limit||offset+length>reply.length)
          throw new Error('Het paneel gaf een ongeldige lijst met afmeldingen terug.');
        const value=reply.toString('utf8',offset,offset+length);
        offset+=length;
        return value;
      };
      while(offset<reply.length){
        if(rows.length===32||reply.length-offset<19)
          throw new Error('Het paneel gaf een ongeldige lijst met afmeldingen terug.');
        const id=reply.toString('hex',offset,offset+16);
        offset+=16;
        rows.push({id,name:field(56),room:field(65),category:field(56)});
      }
      return rows;
    });
  }

  async openPairing(id) {
    const nonce = randomBytes(16);
    const response = await this.request(id, 'core/pairing/open', nonce, 'core/pairing/code',
      bytes => [16, 21].includes(bytes.length) && bytes.subarray(0, 16).equals(nonce));
    const code = response.subarray(16).toString('ascii');
    if (!/^[0-9A-HJKMNP-TV-Z]{5}$/.test(code))
      throw new Error('The panel cannot open secure pairing right now.');
    return code;
  }

  request(id, send, payload, reply, accept = () => true, timeout = 6000) {
    const prefix = `buttonplus/${id}/`;
    const topic = prefix + reply;
    if (this.pending.has(topic)) throw new Error(`Paneelverzoek loopt al: ${reply}`);
    return new Promise((resolve, reject) => {
      const finish = (error, bytes) => {
        if (this.pending.get(topic) !== entry) return;
        this.pending.delete(topic);
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(bytes);
      };
      const entry = {accept, resolve: bytes => finish(null, bytes)};
      const timer = setTimeout(() => finish(Object.assign(
        new Error(`Geen antwoord op ${reply} van paneel ${id}`), {code:'PANEL_REPLY_TIMEOUT'})), this.transport.replyTimeout?.(timeout) ?? timeout);
      this.pending.set(topic, entry);
      Promise.resolve().then(() => this.transport.publishBinary(prefix + send, payload)).catch(finish);
    });
  }

  stream(id, send, reply, options) {
    const {size, chunkSize, windowBytes, frame, acknowledge, progress, retry, timeout, recoveryTimeout} = options;
    const prefix = `buttonplus/${id}/`;
    const topic = prefix + reply;
    if (this.pending.has(topic)) throw new Error(`Paneelverzoek loopt al: ${reply}`);

    return new Promise((resolve, reject) => {
      let cursor = 0, sent = 0, confirmed = 0;
      let pumping = false, rewind = false, recovering = false, timer;
      const active = () => this.pending.get(topic) === entry;
      const finish = error => {
        if (!active()) return;
        this.pending.delete(topic);
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      const scheduleTimeout = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (recovering) {
            finish(Object.assign(new Error(`Paneel ${id} bevestigde de firmware niet vanaf byte ${confirmed} van ${size}.`),
              {code:'PANEL_REPLY_TIMEOUT'}));
            return;
          }
          // Replay from the confirmed prefix. The receiver compares duplicate bytes.
          recovering = true;
          rewind = true;
          retry(confirmed);
          scheduleTimeout();
          void pump();
        }, recovering ? recoveryTimeout : timeout);
      };
      const pump = async () => {
        if (pumping) return;
        pumping = true;
        try {
          while (active()) {
            if (rewind) {
              cursor = confirmed;
              rewind = false;
            }
            const frames = [];
            for (;;) {
              const start = Math.max(cursor, confirmed);
              const end = Math.min(start + chunkSize, size);
              if (start === end || end - confirmed > windowBytes) break;
              cursor = end;
              sent = Math.max(sent, end);
              frames.push(frame(start, end));
            }
            if (!frames.length) break;
            await this.transport.publishFrames(prefix + send, frames);
          }
        } catch (error) {
          finish(error);
        } finally {
          pumping = false;
        }
      };
      const entry = {
        accept: () => true,
        resolve: bytes => {
          try {
            const next = acknowledge(bytes, confirmed, sent);
            if (next === null || next <= confirmed) return;
            if (next > sent || (next !== size && next % chunkSize !== 0))
              throw new Error('Het paneel bevestigde een onverwacht firmwaredeel.');
            confirmed = next;
            recovering = false;
            progress(confirmed);
            if (confirmed === size) finish();
            else {
              scheduleTimeout();
              void pump();
            }
          } catch (error) {
            finish(error);
          }
        },
      };
      this.pending.set(topic, entry);
      scheduleTimeout();
      void pump();
    });
  }

  async retryRequest(id, send, payload, reply, accept, timeout = 1700) {
    try { return await this.request(id, send, payload, reply, accept, timeout); }
    catch (error) {
      if (error.code !== 'PANEL_REPLY_TIMEOUT') throw error;
      return this.request(id, send, payload, reply, accept, timeout);
    }
  }

  async requestDiagnostics(id) {
    const requestId = randomBytes(8).toString('hex');
    const response = await this.retryRequest(id, 'probe/info/get', JSON.stringify({requestId}),
      'probe/info/result', bytes => {
        try { return JSON.parse(bytes).requestId === requestId; }
        catch { return false; }
      });
    const {requestId: replyId, ok, ...diagnostics} = JSON.parse(response);
    return diagnostics;
  }

  readDiagnostics(id) {
    return this.serial(id, () => this.requestDiagnostics(id));
  }

  /** Sends a bounded owner request for an Ethernet trial or reachability confirmation. */
  ethernetCommand(id, action, mode, token) {
    const confirm = action === 'ethernet-confirm';
    if (!Number.isInteger(token) || token < 1 || token > 0xffffffff ||
        (!confirm && (action !== 'ethernet-set' || !Number.isInteger(mode) || mode < 0 || mode > 4)))
      throw new Error('Ongeldige Ethernet-instelling.');
    const payload = Buffer.alloc(confirm ? 4 : 5);
    payload.writeUInt32LE(token);
    if (!confirm) payload[4] = mode;
    return this.transport.publishBinary(`buttonplus/${id}/core/ethernet/${confirm ? 'confirm' : 'set'}`, payload);
  }

  async readInfo(id) {
    const diagnostics = await this.requestDiagnostics(id);
    const {firmware} = diagnostics;
    const version = /^0\.3\.(\d+)$/.exec(firmware);
    if (!version || Number(version[1]) < 64)
      throw new Error('Installeer firmware 0.3.64 of nieuwer voor deze Studio-koppeling.');
    const {connectors,slotCount,initializedDisplays}=await this.requestHardware(id);
    return {id, firmware, connectors, slotCount, initializedDisplays, diagnostics};
  }

  async requestHardware(id) {
    const hardware = await this.retryRequest(id, 'core/hardware/get', Buffer.of(0),
      'core/hardware/state', bytes => (bytes.length === 6 || bytes.length === 8) && bytes[0] === 1);
    const connectors = [...hardware.subarray(2)].flatMap((type, id) => type ? [{id,type}] : []);
    return {connectors,slotCount:hardware.length-2,initializedDisplays:hardware[1]};
  }

  async requireRgb(id) {
    const {connectors}=await this.requestHardware(id);
    const rgb=detectedRgbConnectors(connectors);
    if (rgb===null) throw new Error('De RGB-modules van dit paneel konden niet worden vastgesteld.');
    if (!rgb.length) throw new Error('Het gekozen paneel heeft geen RGB-leds.');
  }

  readInventory(id) {
    return this.serial(id, () => this.readInfo(id));
  }

  async read(id, knownInfo, knownPage) {
    if (this.reads.has(id)) return this.reads.get(id);
    const job = this.serial(id, async () => {
      const info = knownInfo || await this.readInfo(id);
      const core = await this.retryRequest(id, 'core/config/get', Buffer.from([0]), 'core/config/state', b => b.length >= 65);
      const page = knownPage ?? (await this.retryRequest(id, 'core/page/get', Buffer.from([0]),
        'core/page/state', b => b.length === 2))[0];
      const design = await this.readDesign(id);
      const pageSize = core[0]===2 ? 88 : 60;
      return {info, core:{brightness:core[5+pageSize*(page-1)+2]}, page,
        designToken:design.subarray(0,4).toString('hex'), designSize:design.readUInt32LE(4), nativeCore:core};
    });
    this.reads.set(id, job);
    try { return await job; }
    finally { if (this.reads.get(id) === job) this.reads.delete(id); }
  }

  readDesign(id) {
    return this.retryRequest(id, 'core/design/get', Buffer.from([0]), 'core/design/state', b => b.length === 8);
  }

  async deploy(id, wire, installedSize = wire.length, onProgress = () => {}, placement = {}) {
    onProgress({stage:'sending',sent:0,total:wire.length});
    const token = randomBytes(4);
    if (!token.readUInt32LE()) token[0] = 1;
    const matches = bytes => bytes.length >= 5 && bytes.subarray(0, 4).equals(token);
    const receipt = await this.serial(id, () => this.transport.uploadBulk(id, 'design', [token, wire],
      (sent,total)=>onProgress({stage:'sending',sent:Math.max(0,sent-token.length),total:total-token.length})));
    const wireSize=wire.length;
    wire=undefined;
    onProgress({stage:'received',sent:wireSize,total:wireSize,panelReceiveMs:receipt.receiveMs});
    const commit = async () => {
      const ack = await this.request(id, 'core/design/commit', token, 'core/design/ack', matches,
        installedSize >= 128 * 1024 ? 6500 : 2500);
      if (ack[4] !== 0) throw new Error(ack[4] === 1 ? 'Paneel weigerde het ontwerp.' : 'Paneel kon het ontwerp niet opslaan.');
    };
    return this.commitDesign(id,token,installedSize,wireSize,onProgress,placement,commit,()=>this.readDesign(id));
  }

  /** Waits for the exact active token and size, including a slow flash activation. */
  async commitDesign(id, token, installedSize, wireSize, onProgress, placement, commit, readStatus) {
    return this.serial(id, async () => {
      const placedToken = token.toString('hex');
      placement.beforeCommit?.(placedToken);
      this.designRevisions.set(id, (this.designRevisions.get(id) || 0) + 1);
      onProgress({stage:'confirming',sent:wireSize,total:wireSize});
      const attemptCommit = async () => {
        try { await commit(); return true; }
        catch (error) {
          if (error.code !== 'PANEL_REPLY_TIMEOUT') throw error;
          return false;
        }
      };
      const slowActivation = installedSize >= 128 * 1024;
      const deadline = performance.now() + 90000;
      let commitTimedOut = !await attemptCommit();
      let mayRetryCommit = commitTimedOut;
      let readTimedOut = false;
      for (let check = 0; ; check++) {
        let state;
        try { state = await readStatus(); }
        catch (error) {
          if (error.code !== 'PANEL_REPLY_TIMEOUT') throw error;
          readTimedOut = true;
        }
        if (state?.subarray(0,4).equals(token)) {
          if (state.readUInt32LE(4) !== installedSize) throw new Error('Het ontwerp is niet actief op het paneel.');
          placement.confirmed?.(placedToken);
          return placedToken;
        }
        // Only resend after the panel reported a different active design. The token is idempotent.
        if (performance.now() >= deadline || (!slowActivation && check >= 3)) break;
        if (state && mayRetryCommit) {
          mayRetryCommit = false;
          commitTimedOut = !await attemptCommit();
        }
        await delay(slowActivation ? 1000 : 500);
      }
      throw new Error(readTimedOut || commitTimedOut
        ? 'Studio kon de plaatsing nog niet bevestigen. Controleer de actieve configuratie op het paneel.'
        : 'Het ontwerp is niet actief op het paneel.');
    });
  }

  async readArchive(id, kind, limit, report) {
    return this.serial(id, async () => {
      const request=Buffer.alloc(9);
      request[0]=kind;
      randomBytes(4).copy(request,1);
      let offset=0, result, blocks=0;
      const started=performance.now();
      do {
        request.writeUInt32LE(offset,5);
        const response = await this.retryRequest(id,'core/design/archive/get',request,'core/design/archive/state',
          bytes=>bytes.length>=13 && bytes.subarray(0,9).equals(request),3000);
        const total=response.readUInt32LE(9), length=response.length-13;
        if (total>limit || (result && total!==result.length) || offset+length>total || (!length && offset<total))
          throw new Error('Het paneel gaf een ongeldige herstelconfiguratie terug.');
        result??=Buffer.alloc(total);
        response.copy(result,offset,13);
        offset+=length;
        blocks++;
      } while(offset<result.length);
      report?.({bytes:result.length,blocks,ms:Math.round(performance.now()-started)});
      return result;
    });
  }

  async measureArchives(id) {
    const result = {};
    const archive = require('./ConfigurationArchive');
    await this.readArchive(id, 0, archive.MAX_BYTES, stats => { result.configuration = stats; });
    await this.readArchive(id, 1, MAX_READBACK_BYTES, stats => { result.icons = stats; });
    return result;
  }

  async readConfiguration(id) {
    const archive = require('./ConfigurationArchive');
    const data = await this.readArchive(id, 0, archive.MAX_BYTES);
    return data.length ? archive.decode(data) : null;
  }

  readIcons(id) {
    return this.readArchive(id, 1, MAX_READBACK_BYTES);
  }

  async readValue(id, field) {
    const key=encodeValueId(field);
    const state = await this.serial(id, () => this.retryRequest(id,'core/values/get',key,
      'core/values/state',bytes=>bytes.subarray(0,key.length).equals(key)&&bytes[key.length]===bytes.length-key.length-1));
    return {field,text:state.subarray(key.length+1).toString('utf8')};
  }

  // Encode the current value for the target panel before queueing it.
  async value(id, valueId, text, maxBytes=48, design, initial=false) {
    const build=Number(/^0\.3\.(\d+)$/.exec(design?.firmware)?.[1]);
    const bytes = Buffer.from(displayText(text.normalize('NFC'),build), 'utf8');
    if (!bytes.length || bytes.length > maxBytes || /[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(text))
      throw new Error(`Waarde ${valueId} moet 1–${maxBytes} ondersteunde UTF-8-bytes bevatten.`);
    const revision = this.designRevisions.get(id);
    const key=encodeValueId(valueId);
    const payload=Buffer.concat([key,Buffer.of(bytes.length),bytes]);
    if(this.valueQueue&&supportsValueBatches(design?.firmware)&&/^(?!00000000)[a-f0-9]{8}$/.test(design.token||''))
      return this.valueQueue.add(id,design.token,revision,valueId,payload,initial);
    return this.serial(id, async () => {
      if (revision !== this.designRevisions.get(id)) return;
      const ack = await this.retryRequest(id,'core/values/set',payload,
        'core/values/ack',b=>b.length===key.length+1&&b.subarray(0,key.length).equals(key),1700);
      if (ack[key.length]) throw new Error(`Paneel weigerde livewaarde ${valueId}.`);
    });
  }

  async button(id, page, index, on) {
    const revision = this.designRevisions.get(id);
    return this.serial(id, async () => {
      if (revision !== this.designRevisions.get(id)) return;
      const ack = await this.retryRequest(id, 'core/button/set', Buffer.from([page, index + 1, Number(on)]),
        'core/button/ack', b => b.length === 3 && b[0] === page && b[1] === index + 1, 1700);
      if (ack[2]) throw new Error('Paneel weigerde de knopstand.');
    });
  }

  static decodeRearLighting(bytes) {
    if (bytes.length !== 6 || bytes[0] > 2 || bytes[4] > 100 || bytes[5] > 100) return undefined;
    return {mode:['button','fixed','auto'][bytes[0]], color:'#'+bytes.subarray(1,4).toString('hex'),
      percent:bytes[4], actual:bytes[5]};
  }

  readRearLighting(id) {
    return this.serial(id,()=>this.requestRearLighting(id));
  }

  async requestRearLighting(id) {
    const bytes = await this.retryRequest(id,'core/rear-light/get',Buffer.of(0),
      'core/rear-light/state',data=>!!PanelClient.decodeRearLighting(data));
    return PanelClient.decodeRearLighting(bytes);
  }

  async writeRearLighting(id, lighting) {
    const data = Buffer.concat([Buffer.of(['button','fixed','auto'].indexOf(lighting.mode)),
      Buffer.from(lighting.color.slice(1),'hex'),Buffer.of(lighting.percent)]);
    const ack = await this.retryRequest(id,'core/rear-light/set',data,'core/rear-light/ack',
      bytes=>bytes.length===6&&bytes.subarray(1).equals(data));
    if (ack[0]) throw new Error('Het paneel kon de achterledinstelling niet opslaan.');
    const result = await this.requestRearLighting(id);
    if (result.mode!==lighting.mode || result.color!==lighting.color.toLowerCase() || result.percent!==lighting.percent)
      throw new Error('De instelling voor de achterleds is niet bevestigd.');
    return result;
  }

  setRearLighting(id, lighting) {
    return this.serial(id,async()=>{
      await this.requireRgb(id);
      return this.writeRearLighting(id,lighting);
    });
  }

  updateRearLighting(id, changes) {
    return this.serial(id,async()=>{
      await this.requireRgb(id);
      const current=await this.requestRearLighting(id);
      return this.writeRearLighting(id,{...current,...changes});
    });
  }

  async setBrightness(id, levels) {
    const entries=Object.entries(levels).filter(([,value])=>value!==undefined);
    if (!entries.length || entries.some(([screen,value])=>!['main','mini','led'].includes(screen) ||
        !Number.isInteger(value) || value<0 || value>100))
      throw new Error('Vul minstens één helderheid tussen 0 en 100% in.');
    await this.serial(id,async()=>{
      if(entries.some(([screen])=>screen==='led'))await this.requireRgb(id);
      for(const [screen,value] of entries) {
        const path='core/brightness/'+screen;
        const ack=await this.request(id,path+'/set',String(value),path+'/ack',bytes=>bytes.length===1);
        if(ack[0])throw new Error('Paneel weigerde '+path+'.');
      }
    });
  }

  setAutoDimming(id, enabled) {
    return this.command(id,'auto-dim/set',Buffer.of(Number(enabled)),'auto-dim/ack');
  }

  /** Reads the volatile toggle mask and active bits per page, indexed from page one. */
  readButtonStates(id) {
    return this.serial(id,async()=>{
      const data=await this.retryRequest(id,'core/button/states/get',Buffer.of(0),'core/button/states',
        bytes=>bytes.length>=2 && bytes.length<=2+MAX_PAGES*5);
      const [width,count]=data;
      const stride=1+2*width;
      if((width!==1 && width!==2) || !count || count>MAX_PAGES || data.length!==2+count*stride)
        throw new Error('Invalid panel button state snapshot.');
      const pages=new Map();
      for(let page=1,offset=2;page<=count;page++,offset+=stride){
        const mask=data.readUIntLE(offset+1,width);
        const on=data.readUIntLE(offset+1+width,width);
        if(data[offset]!==page || mask>0x3ff || (on&~mask))
          throw new Error('Invalid panel button state mask.');
        pages.set(page,{mask,on});
      }
      return pages;
    });
  }

  readSwitchSync(id) {
    return this.serial(id,()=>this.retryRequest(id,'core/switch-sync/get',Buffer.of(0),
      'core/switch-sync/state',bytes=>bytes.length===11||bytes.length===12));
  }

  confirmSwitchSync(id, state, on) {
    const request=Buffer.from(state);
    request[10]=on;
    if(request.length===12)request[11]=on>>>8;
    return this.serial(id,async()=>{
      const ack=await this.retryRequest(id,'core/switch-sync/set',request,'core/switch-sync/ack',
        bytes=>bytes.length===request.length+1&&bytes.subarray(0,request.length).equals(request));
      return ack[request.length]===0;
    });
  }

  static decodeSleepState(bytes) {
    if (!Buffer.isBuffer(bytes) || bytes.length !== 4 || bytes[0] !== 1 ||
        bytes[1] > 1 || bytes[2] > 1 || bytes[3] > 3) return null;
    return {asleep:!!bytes[1],automatic:!!bytes[2],mode:['design','once','auto','awake'][bytes[3]]};
  }

  readSleepState(id) {
    const nonce=randomBytes(4);
    return this.serial(id,async()=>{
      const reply=await this.retryRequest(id,'core/sleep/get',nonce,'core/sleep/state',
        bytes=>bytes.length===8&&bytes.subarray(0,4).equals(nonce)&&!!PanelClient.decodeSleepState(bytes.subarray(4)));
      return PanelClient.decodeSleepState(reply.subarray(4));
    });
  }

  /** Request a single reboot and verify acceptance before the panel goes offline. */
  async restartPanel(id,firmware) {
    if(!(Number(/^0\.3\.(\d+)$/.exec(firmware)?.[1])>=395))
      throw new Error('Herstarten vereist paneelfirmware 0.3.395 of nieuwer.');
    return this.serial(id,async()=>{
      const nonce=randomBytes(4);
      const ack=await this.request(id,'core/restart/set',nonce,'core/restart/ack',
        bytes=>bytes.length===5&&bytes.subarray(0,4).equals(nonce));
      if(ack[4])throw new Error('Het paneel is bezig en kan nu niet herstarten.');
      return true;
    });
  }

  async controlSleep(id,mode) {
    const command={design:0,once:1,auto:2,awake:3,wake:4}[mode];
    if (command===undefined) throw new Error('Onbekende slaapopdracht.');
    const request=Buffer.concat([randomBytes(4),Buffer.of(command)]);
    await this.serial(id,async()=>{
      const ack=await this.request(id,'core/sleep/set',request,'core/sleep/ack',
        bytes=>bytes.length===6&&bytes.subarray(0,5).equals(request));
      if(ack[5])throw new Error('Het paneel weigert de slaapopdracht.');
    });
    return this.readSleepState(id);
  }

  async syncStandbyClock(id, firmware, date, timeZone) {
    if (!(Number(/^0\.3\.(\d+)$/.exec(firmware)?.[1]) >= 116)) return;
    const parts = formatter('en-GB', {timeZone,hourCycle:'h23',
      hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(date);
    const {hour,minute,second} = Object.fromEntries(parts.map(({type,value})=>[type,Number(value)]));
    const clock = Buffer.alloc(4);
    clock.writeUInt32LE(hour * 3600 + minute * 60 + second);
    await this.command(id,'sleep/clock',clock);
  }

  /** Opens a test prompt and waits only for its acceptance. */
  async openPinPrompt(id, options) {
    const Pin=require('./PinPrompt');
    const payload=Pin.request(options);
    const correlation=payload.subarray(1,1+payload[0]);
    const ack=await this.serial(id,()=>this.request(id,Pin.OPEN,payload,Pin.ACK,bytes=>
      bytes.length===correlation.length+1&&bytes.subarray(1).equals(correlation)));
    if(ack[0]!==0)throw new Error('Het paneel kon het PIN-proefscherm niet openen.');
  }

  async command(id, path, value, reply) {
    if (!reply) return this.transport.publishBinary(`buttonplus/${id}/core/${path}`, value);
    return this.serial(id, async () => {
      const ack = await this.request(id, `core/${path}`, value, `core/${reply}`, b => b.length === 1);
      if (ack[0]) throw new Error(`Paneel weigerde ${path}.`);
    });
  }
}

function pageNumber(value,current,count) {
  const page=Math.max(1,Math.min(count,current||1));
  if(value==='first')return 1;
  if(value==='next')return page%count+1;
  if(value==='previous')return (page+count-2)%count+1;
  if(!Number.isInteger(value)||value<1||value>count)throw new Error('Ongeldige pagina.');
  return value;
}

module.exports = PanelClient;
module.exports.pageNumber = pageNumber;
