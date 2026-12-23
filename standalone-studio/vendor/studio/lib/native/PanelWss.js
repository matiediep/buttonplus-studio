'use strict';

const {randomBytes, timingSafeEqual} = require('node:crypto');
const {once} = require('node:events');
const {isIPv4} = require('node:net');

const PORT = 49879;
const PATH = '/buttonplus/v1/';
const NAME = 'buttonplus-studio.local';
const MAX_FRAME = 8192 + 49;
const ROUTE = /^(?:core|probe|firmware)\/[a-z0-9/-]{1,40}$/;
const PANEL = /^[a-f0-9]{6}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const {pairingIdentity, provisionPairing, pairCode} = require('./PanelPairing');

function tokenMatches(left,right) {
  return TOKEN.test(left || '') && TOKEN.test(right || '') &&
    timingSafeEqual(Buffer.from(left,'hex'),Buffer.from(right,'hex'));
}


function frame(path, payload) {
  const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  if (!ROUTE.test(path) || !bytes.length || bytes.length > 8192)
    throw new Error('Invalid Button+ message.');
  return Buffer.concat([Buffer.from([path.length]), Buffer.from(path), bytes]);
}

function parse(data) {
  if (data.length > MAX_FRAME || !data[0] || data[0] + 1 >= data.length) return null;
  const path = data.toString('latin1', 1, data[0] + 1);
  const payload=data.subarray(data[0] + 1);
  return ROUTE.test(path) && payload.length <= 8192 ? {path, payload} : null;
}

async function identity() {
  require('reflect-metadata');
  const {webcrypto} = require('node:crypto');
  const {BasicConstraintsExtension, SubjectAlternativeNameExtension, X509CertificateGenerator} = require('@peculiar/x509');
  const algorithm = {name:'ECDSA', namedCurve:'P-256', hash:'SHA-256'};
  const keys = await webcrypto.subtle.generateKey(algorithm, true, ['sign','verify']);
  const cert = await X509CertificateGenerator.createSelfSigned({
    serialNumber:'01'+randomBytes(15).toString('hex'), name:'CN='+NAME, keys,
    notBefore:new Date('1970-01-01T00:00:00Z'), notAfter:new Date('2049-12-31T23:59:59Z'),
    signingAlgorithm:algorithm,
    extensions:[new BasicConstraintsExtension(true), new SubjectAlternativeNameExtension([{type:'dns',value:NAME}])],
  }, webcrypto);
  const raw = await webcrypto.subtle.exportKey('pkcs8',keys.privateKey);
  return {cert:cert.toString('pem'), key:require('node:crypto').createPrivateKey({key:Buffer.from(raw),format:'der',type:'pkcs8'}).export({format:'pem',type:'pkcs8'})};
}

class PanelWss {
  constructor({load, save, receive, observe, port = PORT, host = '0.0.0.0'}) {
    Object.assign(this, {save, receive, observe, port, host});
    this.data = load() || {panels:{}};
    this.sockets = new Map();
    this.pending = new Map();
    this.counts = new Map();
  }

  selected(id) { return Object.hasOwn(this.data.panels,id); }

  status(id) {
    return {selected:this.selected(id), connected:this.sockets.has(id), ...this.counts.get(id)};
  }

  count(id, key) {
    const stats = this.counts.get(id) || {};
    stats[key] = (stats[key] || 0) + 1;
    this.counts.set(id,stats);
  }

  async start() {
    if (this.closed) throw new Error('Panel service is closed.');
    this.starting ??= this.listen().catch(error=>{this.starting=null;throw error;});
    await this.starting;
  }

  async listen() {
    if (!this.data.tls) {
      const data = {...this.data, tls:await identity()};
      await this.save(data);
      this.data = data;
    }
    const {WebSocketServer} = require('ws');
    const http = require('node:https').createServer({
      ...this.data.tls, minVersion:'TLSv1.2', handshakeTimeout:5000, headersTimeout:5000,
    }, (_request,response)=>{response.writeHead(404);response.end();});
    const ws = new WebSocketServer({noServer:true,maxPayload:MAX_FRAME,perMessageDeflate:false});
    http.on('upgrade',(request,socket,head)=>{
      const id = request.url?.slice(PATH.length);
      const known = request.url?.startsWith(PATH) && PANEL.test(id);
      const supplied = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization || '')?.[1];
      const waiting = known && this.pending.get(id);
      const pairing = !!waiting && tokenMatches(waiting.token,supplied);
      if (!known || (!pairing && !tokenMatches(this.data.panels[id],supplied)) ||
        (!pairing && this.sockets.get(id)?.pairing)) {
        socket.destroy();
        return;
      }
      ws.handleUpgrade(request,socket,head,peer=>this.accept(id,peer,pairing,socket));
    });
    http.listen(this.port,this.host);
    try { await once(http,'listening'); }
    catch(error) { ws.close(); http.close(); throw error; }
    http.on('error',error=>this.observe?.('error',error));
    this.http=http;
    this.ws=ws;
    this.heartbeat=setInterval(()=>{
      for(const peer of this.sockets.values()) {
        if(!peer.alive) peer.terminate();
        else {peer.alive=false;peer.ping();}
      }
    },15000);
    this.heartbeat.unref();
  }

  accept(id, peer, pairing, socket) {
    this.sockets.get(id)?.terminate();
    this.sockets.set(id,peer);
    peer.alive=true;
    peer.pairing=pairing;
    peer.transportSocket=socket;
    peer.on('pong',()=>{peer.alive=true;});
    peer.on('error',()=>peer.terminate());
    peer.on('close',()=>{
      if(this.sockets.get(id)!==peer)return;
      this.sockets.delete(id);
      this.observe?.('disconnected',id);
      if(this.selected(id))this.deliver(id,'probe/availability',Buffer.from('offline'));
    });
    peer.on('message',(data,binary)=>{
      if(this.sockets.get(id)!==peer)return;
      const message=binary && parse(data);
      if(!message || peer.pairing || !this.selected(id))return;
      peer.alive=true;
      if(message.path==='core/button/input' && [11,12,13,14,25,26].includes(message.payload.length)){
        this.count(id,'buttonInputs');
        if(message.payload[2]===2)this.count(id,'buttonClicks');
      }
      if(message.path==='core/values/ack' && [2,4].includes(message.payload.length) && message.payload.at(-1)===0) this.count(id,'valueAcknowledgements');
      this.deliver(id,message.path,message.payload);
    });
    this.observe?.('connected',id);
    if(pairing)this.pending.get(id)?.connected(peer);
    else if(this.selected(id))this.deliver(id,'probe/availability',Buffer.from('online'));
  }

  deliver(id,path,payload) {
    Promise.resolve().then(()=>this.receive('buttonplus/'+id+'/'+path,payload,false))
      .catch(error=>this.observe?.('error',error));
  }

  async pair({panelAddress, address, code, verify = () => {}}) {
    const panel = await pairingIdentity(panelAddress);
    if(panel.state!=='ready')throw new Error('Open de beveiligde koppelmodus op het paneel opnieuw.');
    const normalized = pairCode(code);
    await verify(panel);
    const result=await this.register({
      id:panel.id,address,token:randomBytes(32).toString('hex'),
      provision:(config,token)=>provisionPairing(panelAddress,panel,normalized,{...config,token}),
    });
    return {...panel,...result};
  }

  async register({id,address,token,provision}) {
    if (!PANEL.test(id) || !isIPv4(address)) throw new Error('Use a local IPv4 address.');
    if (this.pending.size) throw new Error('A Button+ connection is already configured or being set up.');
    let connected;
    const arrival = new Promise(resolve=>{connected=resolve;});
    this.pending.set(id,{token,connected});
    let timeout;
    try {
      await this.start();
      const config = {host:address,port:this.http.address().port,cert:this.data.tls.cert};
      await provision(config, token);
      const peer = await Promise.race([arrival,new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(new Error('The Button+ did not open its secure connection.')),45000);
      })]);
      const data = {...this.data, panels:{...this.data.panels,[id]:token}};
      await this.save(data);
      this.data = data;
      peer.pairing=false;
      if(this.sockets.get(id)===peer)this.deliver(id,'probe/availability',Buffer.from('online'));
      return this.status(id);
    } finally {
      clearTimeout(timeout);
      this.pending.delete(id);
      const peer=this.sockets.get(id);
      if(peer?.pairing)peer.terminate();
    }
  }

  async remove(id) {
    if(!this.selected(id))return;
    const panels={...this.data.panels};
    delete panels[id];
    const data={...this.data,panels};
    await this.save(data);
    this.data=data;
    this.sockets.get(id)?.terminate();
    this.counts.delete(id);
  }

  async send(id,path,payload) {
    const peer=this.sockets.get(id);
    if(!peer || peer.readyState!==1 || peer.bufferedAmount > MAX_FRAME * 2)
      throw Object.assign(new Error('The secure Button+ connection is unavailable.'),{code:'PANEL_REPLY_TIMEOUT'});
    const packet=frame(path,payload);
    await new Promise((resolve,reject)=>peer.send(packet,{binary:true},error=>error?reject(error):resolve()));
    if(path==='core/values/set')this.count(id,'valueWrites');
  }

  async sendFrames(id, path, payloads) {
    const peer = this.sockets.get(id);
    const socket = peer?.transportSocket;
    if (!socket || peer.readyState !== 1 || peer.bufferedAmount > MAX_FRAME * 2)
      throw Object.assign(new Error('The secure Button+ connection is unavailable.'), {code:'PANEL_REPLY_TIMEOUT'});
    const packets = payloads.map(payload => frame(path,payload));
    // Flush neighbouring frames together while preserving the original WSS framing.
    socket.cork();
    let writes;
    try {
      writes = packets.map(packet => new Promise((resolve,reject) => {
        peer.send(packet,{binary:true},error=>error ? reject(error) : resolve());
      }));
    } finally {
      socket.uncork();
    }
    await Promise.all(writes);
  }

  async close() {
    this.closed=true;
    await this.starting?.catch(()=>{});
    clearInterval(this.heartbeat);
    for(const peer of this.sockets.values())peer.terminate();
    this.ws?.close();
    if(this.http?.listening) await new Promise(resolve=>this.http.close(resolve));
  }
}

module.exports={PanelWss, frame, parse, pairingIdentity};
