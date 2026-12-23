'use strict';

const {createDecipheriv, createHmac, randomBytes, timingSafeEqual} = require('node:crypto');
const {once} = require('node:events');
const {createServer} = require('node:http');

const DevicePages = require('../../settings/device-pages');

const ACTION_PORT = 49881;
const ACTION_BUILD = 149;
const types = {challenge: 1, hello: 2, ready: 3, input: 4, ack: 5};
const inputSize = 11, wideInputSize = 13, sceneInputSize = 25;
const frameSize = length=>1+12+length+16;

function sign(key, type, data = Buffer.alloc(0)) {
  return createHmac('sha256', key).update(Buffer.from([type])).update(data).digest();
}

function signedFrame(key, type, data) {
  return Buffer.concat([Buffer.from([type]), sign(key, type, data)]);
}

function openInput(key, frame) {
  const decipher = createDecipheriv('aes-256-gcm', key, frame.subarray(1, 13));
  decipher.setAAD(frame.subarray(0, 1));
  const tag=frame.length-16;
  decipher.setAuthTag(frame.subarray(tag));
  try {
    return Buffer.concat([decipher.update(frame.subarray(13,tag)), decipher.final()]);
  } catch {
    return null;
  }
}

/** Extended frames carry a separate context byte after the unchanged action data. */
function decodeInput(input) {
  if (!input) return null;
  const extended=input.length%2===0;
  const length=input.length-Number(extended);
  if (![inputSize,wideInputSize,sceneInputSize].includes(length)) return null;
  const [pageByte, buttonByte, code] = input;
  const page = extended ? pageByte : pageByte & 31, button = extended ? buttonByte : buttonByte & 15;
  if (page < (extended?17:1) || page > (extended?DevicePages.MAX_PAGES:16) || button < 1 || button > 12) return null;
  const packedContext = extended ? input[length] : (pageByte >> 5) * 16 + (buttonByte >> 4);
  if(packedContext>=128)return null;
  const wide=length>=wideInputSize;
  if(code===228&&length!==sceneInputSize)return null;
  if(length===sceneInputSize&&code!==228&&(code<64||code>=192))return null;
  if(wide&&packedContext)return null;
  const context=wide?DevicePages.WIDE_DEVICE_CONTEXT+input.readUInt16LE(inputSize):packedContext;
  if((wide||code>8)&&!DevicePages.isDeviceInput(context,button,code))return null;
  return {page,button,code,context,...(length===sceneInputSize?
    {sceneToken:input.subarray(13,17).toString('hex'),sceneVersion:input.subarray(17,sceneInputSize).toString('hex')}:{})};
}

class PanelActions {
  constructor({address, pairing, receive, observe, requireSourceAddress = false, port = ACTION_PORT, allowPortFallback = false}) {
    Object.assign(this, {address, pairing, receive, observe, requireSourceAddress, port, allowPortFallback});
    this.sessions = new Map();
    this.receipts = new Map();
  }

  matchesAddress(record, remoteAddress) {
    return !this.requireSourceAddress || (!!remoteAddress && record.address === remoteAddress);
  }

  async start() {
    const {WebSocketServer} = require('ws');
    const server = createServer({headersTimeout: 3000, requestTimeout: 3000},
      (_request, response) => response.writeHead(404).end());
    const ws = new WebSocketServer({noServer: true, maxPayload: frameSize(sceneInputSize+1), perMessageDeflate: false});
    this.server = server;
    this.ws = ws;
    server.maxConnections = 32;
    server.on('upgrade', (request, socket, head) => {
      const id = /^\/buttonplus\/actions\/v1\/([a-f0-9]{6})$/.exec(request.url)?.[1];
      const record = id && this.pairing(id);
      const remoteAddress = socket.remoteAddress?.replace(/^::ffff:/, '');
      if (!record?.actionPort || !this.matchesAddress(record, remoteAddress)) return socket.destroy();
      socket.setNoDelay(true);
      ws.handleUpgrade(request, socket, head, peer => this.accept(id, record.key, peer, remoteAddress));
    });
    const listen = async port => {
      server.listen(port, this.address);
      await once(server, 'listening');
    };
    try {
      try { await listen(this.port); }
      catch (error) {
        if (!this.allowPortFallback || !this.port || error.code !== 'EADDRINUSE') throw error;
        await listen(0);
      }
    } catch (error) {
      ws.close();
      throw error;
    }
    this.port = server.address().port;
    server.on('error', error => this.observe?.(error));
    this.heartbeat = setInterval(() => {
      for (const peer of ws.clients) {
        if (!peer.alive) peer.terminate();
        else {
          peer.alive = false;
          peer.ping();
        }
      }
    }, 15000);
    this.heartbeat.unref();
  }

  accept(id, secret, peer, remoteAddress) {
    const challenge = randomBytes(16);
    const key = createHmac('sha256', Buffer.from(secret, 'hex'))
      .update('BP-ACTIONS/1 ').update(id).update(challenge).digest();
    const encryptionKey = sign(key, types.input);
    const deadline = setTimeout(() => peer.terminate(), 2500);
    peer.alive = true;
    peer.on('error', () => peer.terminate());
    peer.on('pong', () => { peer.alive = true; });
    peer.on('close', () => {
      clearTimeout(deadline);
      if (this.sessions.get(id)?.peer === peer) this.sessions.delete(id);
    });
    peer.on('message', (frame, binary) => {
      const record = this.pairing(id);
      if (!record?.actionPort || !this.matchesAddress(record, remoteAddress) || record.key !== secret || !binary)
        return peer.terminate();
      if (this.sessions.get(id)?.peer !== peer) {
        const proof = signedFrame(key, types.hello);
        if (frame.length !== proof.length || !timingSafeEqual(frame, proof)) return peer.terminate();
        this.sessions.get(id)?.peer.terminate();
        this.sessions.set(id, {peer, secret, remoteAddress});
        clearTimeout(deadline);
        peer.send(signedFrame(key, types.ready));
        return;
      }
      if (![inputSize,wideInputSize,sceneInputSize].some(n=>frame.length===frameSize(n)||frame.length===frameSize(n+1)) || frame[0] !== types.input) return peer.terminate();
      const input = openInput(encryptionKey, frame);
      if (!decodeInput(input))
        return peer.terminate();
      const boot = input.readUInt32LE(3);
      const sequence = input.readUInt32LE(7);
      if (!boot) return peer.terminate();
      const last = this.receipts.get(id);
      if (last?.secret !== secret || last.boot !== boot || sequence > last.sequence) {
        if (this.receive(id, secret, input) === false) return;
        this.receipts.set(id, {secret, boot, sequence});
      }
      peer.send(signedFrame(key, types.ack, frame));
    });
    peer.send(Buffer.concat([Buffer.from([types.challenge]), challenge]));
  }

  connected(id, secret) {
    const record = this.pairing(id);
    const session = this.sessions.get(id);
    return !!record?.actionPort && !!secret && session?.secret === secret &&
      this.matchesAddress(record, session.remoteAddress);
  }

  forget(id) {
    this.sessions.get(id)?.peer.terminate();
    this.sessions.delete(id);
    this.receipts.delete(id);
  }

  async close() {
    clearInterval(this.heartbeat);
    for (const peer of this.ws.clients) peer.terminate();
    this.ws.close();
    if (this.server.listening) await new Promise(resolve => this.server.close(resolve));
    this.sessions.clear();
    this.receipts.clear();
  }
}

module.exports = {PanelActions, ACTION_BUILD, ACTION_PORT, decodeInput};
