'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BROKER = 'ha-api';
const ENTITY = /^[a-z][a-z0-9_]*\.[a-z0-9_]+$/;
const POWER_DOMAINS = new Set(['light','switch','fan','input_boolean']);
const START_DOMAINS = new Set(['scene','script','button','input_button']);

function parseConnection(url, token) {
  const address = new URL(url);
  if (!['https:', 'http:'].includes(address.protocol) || address.username || address.password ||
      address.pathname !== '/' || address.search || address.hash)
    throw new Error('Enter the base address of Home Assistant, without a path.');
  if (typeof token !== 'string' || !token.trim() || token.length > 8192 || /\s/.test(token.trim()))
    throw new Error('Enter a Home Assistant access token.');
  return {url:address.origin, token:token.trim()};
}

function service(entity, verb) {
  if (typeof entity !== 'string' || !ENTITY.test(entity)) throw new Error('Invalid Home Assistant entity.');
  const domain = entity.split('.')[0];
  if (POWER_DOMAINS.has(domain) && ['turn_on','turn_off','toggle'].includes(verb)) return [domain, verb];
  if (START_DOMAINS.has(domain) && verb === 'activate') return [domain, domain.endsWith('button')?'press':'turn_on'];
  throw new Error('This action is unavailable for the selected Home Assistant entity.');
}

function stateValue(row, config) {
  const value = row?.state;
  const at = row?.last_updated || null;
  if (value === undefined || ['unknown','unavailable'].includes(value)) return {value:null,at};
  if (config.type !== 'number') return {value:String(value).slice(0,250),at};
  return {value:String(value).trim() && Number.isFinite(Number(value)) ? Number(value) : null,at};
}

class HomeAssistant {
  constructor(directory, onError) {
    this.file = path.join(directory,'home-assistant.json');
    this.managed = Boolean(process.env.SUPERVISOR_TOKEN);
    this.settings = this.managed ? {url:'http://supervisor/core',token:process.env.SUPERVISOR_TOKEN}
      : fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file,'utf8')) : null;
    this.onError = onError;
    this.subscribers = new Map();
    this.rows = new Map();
  }

  async request(route, {settings=this.settings,body} = {}) {
    if (!settings) throw new Error('Connect Home Assistant in Button+ Studio first.');
    let response;
    try {
      response = await fetch(settings.url+'/api/'+route,{
        method:body?'POST':'GET',
        headers:{Authorization:'Bearer '+settings.token,'Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined,
        redirect:'error',
        signal:AbortSignal.timeout(6000),
      });
    } catch {
      throw new Error('Home Assistant could not be reached from Studio.');
    }
    if (!response.ok) throw new Error('Home Assistant returned HTTP '+response.status+'.');
    return response.json();
  }

  async connect(url, token) {
    if (this.managed) throw new Error('The Home Assistant app manages its own credentials.');
    const settings = parseConnection(url, token || (url===this.settings?.url ? this.settings.token : ''));
    await this.request('',{settings});
    const temporary = this.file+'.tmp';
    fs.writeFileSync(temporary,JSON.stringify(settings),{mode:0o600});
    fs.renameSync(temporary,this.file);
    this.settings = settings;
    this.rows.clear();
    return this.status();
  }

  async status() {
    const result={managed:this.managed,url:this.managed?'':this.settings?.url||'',configured:!!this.settings,connected:false};
    if (!this.settings) return result;
    try { await this.request(''); result.connected=true; }
    catch (error) { result.error=error.message; }
    return result;
  }

  async catalogue() {
    const states = await this.request('states');
    return states.filter(row=>ENTITY.test(row.entity_id)).map(row=>{
      const domain=row.entity_id.split('.')[0];
      return {id:row.entity_id,name:row.attributes?.friendly_name||row.entity_id,
        type:row.state!==''&&Number.isFinite(Number(row.state))?'number':'text',
        actions:POWER_DOMAINS.has(domain)?['toggle','turn_on','turn_off']:START_DOMAINS.has(domain)?['activate']:[]};
    }).sort((a,b)=>a.name.localeCompare(b.name));
  }

  async action(config) {
    const [domain, verb]=service(config.topic,config.payload);
    await this.request('services/'+domain+'/'+verb,{body:{entity_id:config.topic}});
  }

  async preview(config) {
    if (!ENTITY.test(config.topic)) throw new Error('Choose a Home Assistant entity.');
    return {connected:true,...stateValue(await this.request('states/'+config.topic),config)};
  }

  subscribe(config, receive) {
    const entity = config.topic;
    if (!ENTITY.test(entity)) return {destroy(){}};
    const subscription = {config,receive};
    if (!this.subscribers.has(entity)) this.subscribers.set(entity,new Set());
    this.subscribers.get(entity).add(subscription);
    if (!this.timer) {
      this.timer = setInterval(()=>this.refresh(),5000);
      this.timer.unref();
    }
    if (this.rows.has(entity)) receive(stateValue(this.rows.get(entity),config));
    this.refresh();
    return {destroy:()=>{
      const subscribers=this.subscribers.get(entity);
      subscribers?.delete(subscription);
      if (!subscribers?.size) {
        this.subscribers.delete(entity);
        this.rows.delete(entity);
      }
      if (!this.subscribers.size) this.close();
    }};
  }

  async refresh() {
    if (this.refreshing || !this.settings || !this.subscribers.size) return;
    this.refreshing=true;
    const settings=this.settings;
    try {
      const entities=[...this.subscribers.keys()];
      for (let offset=0;offset<entities.length;offset+=8) {
        await Promise.all(entities.slice(offset,offset+8).map(async entity=>{
          try {
            const row=await this.request('states/'+entity,{settings});
            if (settings!==this.settings || !this.subscribers.has(entity)) return;
            const previous=this.rows.get(entity);
            this.rows.set(entity,row);
            if (previous?.state===row.state) return;
            for (const {receive,config} of this.subscribers.get(entity)) receive(stateValue(row,config));
          } catch (error) { this.onError(error.message); }
        }));
      }
    } finally { this.refreshing=false; }
  }

  close() { clearInterval(this.timer); this.timer=null; }
}

function attach(runtime, Model) {
  const ha=new HomeAssistant(runtime.directory,message=>runtime.log(message));
  for (const [method, adapter] of Object.entries({sendAction:'action',preview:'preview',subscribeSource:'subscribe'})) {
    const original=runtime.mqtt[method].bind(runtime.mqtt);
    runtime.mqtt[method]=(encoded,...args)=>{
      const config=Model.decode(encoded);
      return config?.broker===BROKER ? ha[adapter](config,...args) : original(encoded,...args);
    };
  }
  return ha;
}

module.exports = {HomeAssistant, attach, parseConnection, service, stateValue};
