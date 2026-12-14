'use strict';

const net = require('node:net');
const http = require('node:http');
const {WebSocketServer,createWebSocketStream} = require('ws');
const MqttModel = require('../settings/mqtt-model');

class StudioMqtt {
  constructor(onMessage, onError) {
    this.onMessage = onMessage;
    this.onError = onError;
    this.brokers = new Map();
    this.clients = new Map();
    this.sent = new Map();
    this.pending = new Map();
    this.subscriptions = new Map();
    this.received = new Map();
    this.eager = new Set();
    this.brokerWork = new Map();
    this.idleTimers = new Map();
  }
  async start(port = 49877, wsport = 9002) {
    require('mqtt-packet').writeToStream.cacheNumbers = false;
    const {Aedes}=await import('aedes');
    this.broker = await Aedes.createBroker();
    this.broker.on('clientError', (_client,error) => this.onError(error));
    this.tcp = net.createServer(this.broker.handle);
    this.web = http.createServer();
    this.ws = new WebSocketServer({server:this.web,maxPayload:2*1024*1024,allowSynchronousEvents:false});
    this.ws.on('connection',socket=>{
      const stream=createWebSocketStream(socket);stream.on('error',this.onError);this.broker.handle(stream);
    });
    this.ws.on('error',this.onError);
    const listen = (server,p) => new Promise((resolve,reject) => {
      server.once('error',reject);
      server.listen(p, () => { server.removeListener('error',reject); server.on('error',this.onError); resolve(); });
    });
    try { await listen(this.tcp,port); await listen(this.web,wsport); }
    catch (error) { await this.close(); throw error; }
  }
  configure(brokers, {eager = []} = {}) {
    const desired = new Map(brokers.filter(b=>b.enabled).map(b=>[b.brokerid,b]));
    this.brokers = desired;
    this.eager = new Set(eager);
    for (const [id,client] of this.clients) {
      if (!desired.has(id) || client.studioSignature !== JSON.stringify(desired.get(id))) {
        this.closeClient(id);
        this.invalidateSources(id);
      }
    }
    for (const id of eager) this.connect(id);
    for (const {config} of this.subscriptions.values()) this.connect(config.broker);
    for (const id of this.clients.keys()) this.closeWhenUnused(id);
  }
  closeClient(id) {
    clearTimeout(this.idleTimers.get(id));
    this.idleTimers.delete(id);
    const client=this.clients.get(id);
    this.clients.delete(id);
    this.sent.delete(id);
    this.pending.delete(id);
    this.received.delete(id);
    client?.end(true);
  }
  closeWhenUnused(id) {
    const client=this.clients.get(id);
    const inUse=()=>this.eager.has(id)||this.brokerWork.has(id)||this.pending.get(id)?.size||
      [...this.subscriptions.values()].some(({config})=>config.broker===id);
    if(!client||this.idleTimers.has(id)||inUse())return;
    const timer=setTimeout(()=>{
      this.idleTimers.delete(id);
      if(this.clients.get(id)===client&&!inUse())this.closeClient(id);
    },250);
    timer.unref();
    this.idleTimers.set(id,timer);
  }
  async useBroker(id,work) {
    this.brokerWork.set(id,(this.brokerWork.get(id)||0)+1);
    try {return await work();}
    finally {
      const remaining=this.brokerWork.get(id)-1;
      if(remaining)this.brokerWork.set(id,remaining);
      else this.brokerWork.delete(id);
      this.closeWhenUnused(id);
    }
  }
  connect(id) {
    if (this.clients.has(id)) return this.clients.get(id);
    const b = this.brokers.get(id);
    if (!b) return;
    const client = require('./StudioMqttClient')(b.url,{port:Number(b.port),username:b.username||undefined,password:b.password||undefined,
      reconnectPeriod:2000,connectTimeout:8000,queueQoSZero:false,clientId:`studio-${id}-${require('node:crypto').randomBytes(6).toString('hex')}`});
    client.studioSignature = JSON.stringify(b);
    this.clients.set(id,client);
    client.on('error',this.onError);
    client.on('connect', async () => {
      if(this.clients.get(id)!==client)return;
      this.observe?.('mqtt-connected');
      this.sent.delete(id);
      if (id === 'homey') client.subscribe('buttonplus/#',{qos:1}, error => { if(error)this.onError(error); });
      for(const topic of new Set([...this.subscriptions.values()].filter(s=>s.config.broker===id).map(s=>s.config.topic)))this.subscribeTopic(id,topic);
      const waiting = this.pending.get(id);
      this.pending.delete(id);
      if(waiting)await this.useBroker(id,async()=>{
        for (const [name,data] of waiting){
          if(this.clients.get(id)!==client)return;
          await this.publish(id,name,data,false,true).catch(this.onError);
        }
      });
    });
    client.on('message',(name,data,packet) => {
      if(this.clients.get(id)!==client)return;
      this.observeTraffic?.('received',data.length);
      for(const subscription of this.subscriptions.values()){
        if(subscription.config.broker!==id||subscription.config.topic!==name)continue;
        // Deliver image bytes before text decoding, without storing them in the scalar cache.
        if(subscription.binary){
          if(data.length && data.length<=699100)for(const listener of subscription.listeners)listener(data);
          continue;
        }
        if(data.length>65536)continue;
        if(!this.received.has(id))this.received.set(id,new Map());
        const received={payload:String(data),at:new Date().toISOString()};
        this.received.get(id).set(name,received);
        subscription.latest={...MqttModel.extract(subscription.config,data),at:received.at};
        this.notifySource(subscription);
      }
      if (id === 'homey') Promise.resolve(this.onMessage(name,data,packet.retain)).catch(this.onError);
    });
    client.on('offline',()=>{
      if(this.clients.get(id)!==client)return;
      this.observe?.('mqtt-offline');
      this.invalidateSources(id);
    });
    return client;
  }
  notifySource(subscription) {
    if(subscription.binary)return;
    for(const callback of subscription.listeners)try{callback(subscription.latest);}catch(error){this.onError(error);}
  }
  invalidateSources(id) {
    this.received.delete(id);
    for(const source of this.subscriptions.values())if(source.config.broker===id){source.latest={value:null,error:'MQTT is niet verbonden.'};this.notifySource(source);}
  }
  subscribeTopic(id,topic) {
    this.clients.get(id)?.subscribe(topic,{qos:0},(error,grants)=>{
      const denied=error||grants?.some(grant=>grant.qos===128);
      if(denied)for(const source of this.subscriptions.values())if(source.config.broker===id&&source.config.topic===topic){source.latest={value:null,error:'Het MQTT-topic kon niet worden gelezen.'};this.notifySource(source);}
    });
  }
  subscribeSource(encoded,callback,{allowInactive=false,binary=false}={}) {
    const config=MqttModel.decode(encoded),error=MqttModel.check(config);
    if(error)throw new Error(error);
    if(!allowInactive&&!this.brokers.has(config.broker)&&!this.clients.has(config.broker))throw new Error('De gekozen MQTT-server bestaat niet of is uitgeschakeld.');
    this.connect(config.broker);
    const key=binary?'image:'+encoded:encoded;
    let source=this.subscriptions.get(key);
    if(!source){
      const received=this.received.get(config.broker)?.get(config.topic);
      source={config,binary,listeners:new Set(),latest:!binary&&received?{...MqttModel.extract(config,received.payload),at:received.at}:{value:null}};
      this.subscriptions.set(key,source);
    }
    source.listeners.add(callback);
    if(!binary)callback(source.latest);
    if(this.clients.get(config.broker)?.connected)this.subscribeTopic(config.broker,config.topic);
    return {destroy:()=>{
      if(!source.listeners.delete(callback))return;
      if(source.listeners.size)return;
      this.subscriptions.delete(key);
      if(![...this.subscriptions.values()].some(s=>s.config.broker===config.broker&&s.config.topic===config.topic)){
        this.received.get(config.broker)?.delete(config.topic);
        if(this.clients.get(config.broker)?.connected)this.clients.get(config.broker).unsubscribe(config.topic);
      }
      this.closeWhenUnused(config.broker);
    }};
  }
  subscribePayload({broker,topic},callback) {
    const source=MqttModel.encode({broker,topic,type:'text',format:'plain',path:''});
    return this.subscribeSource(source,reading=>{
      callback(reading.at ? this.received.get(broker)?.get(topic)?.payload : undefined);
    },{allowInactive:true});
  }
  async preview(encoded,timeout=2000) {
    let subscription,timer,latest={value:null};
    try{
      await new Promise((resolve,reject)=>{
        timer=setTimeout(resolve,timeout);
        try{subscription=this.subscribeSource(encoded,result=>{latest=result;if(result.at||result.error)resolve();});}catch(error){reject(error);}
      });
      const config=MqttModel.decode(encoded);
      return {...latest,connected:this.clients.get(config.broker)?.connected===true};
    }finally{clearTimeout(timer);subscription?.destroy();}
  }
  async sendAction(encoded) {
    const config=MqttModel.decode(encoded),error=MqttModel.check(config,true);
    if(error)throw new Error(error);
    return this.useBroker(config.broker,async()=>{
      const client = this.connect(config.broker);
      if (client && !client.connected && !client.reconnecting) {
        await new Promise((resolve, reject) => {
          const finish = (error) => {
            clearTimeout(timer);
            client.removeListener('connect', connected);
            client.removeListener('error', failed);
            client.removeListener('close', failed);
            client.removeListener('end', failed);
            if (error) reject(error);
            else resolve();
          };
          const connected = () => finish();
          const failed = () => finish(new Error('MQTT is niet verbonden. De opdracht is niet verstuurd.'));
          const timer = setTimeout(failed, 8000);
          client.once('connect', connected);
          client.once('error', failed);
          client.once('close', failed);
          client.once('end', failed);
        });
      }
      // The broker can be changed or disabled during the first connection attempt.
      if (this.clients.get(config.broker) !== client)
        throw new Error('MQTT is niet verbonden. De opdracht is niet verstuurd.');
      await this.publish(config.broker,config.topic,config.payload,false,false);
      return {mqttSent:true};
    });
  }
  testConnection(broker) { return require('./StudioMqttProbe')(broker); }
  async publishBinary(topic, bytes) {
    const client = this.clients.get('homey');
    if (!client?.connected) throw new Error('De Homey MQTT-broker is niet verbonden.');
    await client.publishAsync(topic, bytes, {retain:false, qos:1});
    if(this.observeTraffic)this.observeTraffic('sent',Buffer.byteLength(bytes));
  }
  async publish(id,name,value,ignoreSame=true,retain=true) {
    id = !id || id === 'Default' ? 'homey' : id;
    return this.useBroker(id,async()=>{
      const client = this.clients.get(id);
      const data = typeof value === 'string' ? value : String(value ?? '');
      if (!client?.connected) {
        if (!retain) throw new Error('MQTT is niet verbonden. De opdracht is niet verstuurd.');
        if (client) { if (!this.pending.has(id)) this.pending.set(id,new Map()); this.pending.get(id).set(name,data); }
        return false;
      }
      const cache = this.sent.get(id) || new Map();
      this.sent.set(id,cache);
      if (ignoreSame && retain && cache.get(name) === data) return true;
      await new Promise((resolve,reject) => client.publish(name,data,{retain,qos:0}, error => error ? reject(error) : resolve()));
      if(this.observeTraffic)this.observeTraffic('sent',Buffer.byteLength(data));
      if(retain)cache.set(name,data);
      return true;
    });
  }
  async close() {
    this.brokers.clear();
    this.subscriptions.clear();
    this.received.clear();
    this.eager.clear();
    for (const id of this.clients.keys()) this.closeClient(id);
    this.clients.clear(); this.sent.clear(); this.pending.clear();
    if (this.ws)for(const socket of this.ws.clients)socket.terminate();
    if (this.broker) await new Promise(resolve=>this.broker.close(resolve));
    this.ws?.close();
    for (const server of [this.tcp,this.web]) if(server?.listening)await new Promise(resolve=>server.close(resolve));
  }
}
module.exports = StudioMqtt;
