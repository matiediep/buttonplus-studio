'use strict';

const {HomeyAPI} = require('homey-api');
const StudioMqtt = require('./StudioMqtt');
const Studio = require('./Studio');
const StudioFlows = require('./StudioFlows');
const PanelClient = require('./native/PanelClient');

class StudioRuntime {
  constructor(app) { this.app=app;this.homey=app.homey;this.panels=new Map();this.queues=new Map(); }
  async start() {
    const {app,homey}=this;
    app.studio=new Studio(app);
    app.api=await HomeyAPI.createAppAPI({homey});
    app.buttonConfigurations=homey.settings.get('buttonConfigurations')||[];
    app.displayConfigurations=homey.settings.get('displayConfigurations')||[];
    this.mqtt=new StudioMqtt((...args)=>this.receive(...args),error=>app.error(error));
    this.native = new PanelClient(this.mqtt, () => app.brokerItems.find(b => b.brokerid === 'homey'));
    await this.mqtt.start();
    app.MQTTClients=this.mqtt.clients;
    const address=String(await homey.cloud.getLocalAddress()).split(':')[0];
    if(!require('node:net').isIP(address))throw new Error('Homey heeft geen lokaal IP-adres.');
    const stored=homey.settings.get('brokerConfigurationItems')||[];
    app.brokerItems=[{brokerid:'homey',url:`mqtt://${address}`,port:49877,wsport:9002,username:'',password:'',enabled:true,protected:true},
      ...stored.filter(b=>b.brokerid!=='homey'&&!b.protected)];
    homey.settings.set('brokerConfigurationItems',app.brokerItems);
    this.mqtt.configure(app.brokerItems);
    this.settingsListener=key=>{
      if(key==='brokerConfigurationItems') {
        app.brokerItems=homey.settings.get(key)||[];
        this.mqtt.configure(app.brokerItems);
      }
    };
    homey.settings.on('set',this.settingsListener);
    this.flows=new StudioFlows(app);this.flows.register();
    this.clock=homey.setInterval(()=>{
      for (const panel of this.panels.values()) {
        const refresh = panel.bindings.compiled ? panel.bindings.enqueue() : panel.bindings.refreshSystemValues();
        refresh.catch(error=>app.error(error));
        panel.updateDateAndTime(new Date()).catch(error=>app.error(error));
      }
    },30000);
  }
  async attach(panel) { this.panels.set(panel.getData().id,panel); }
  detach(panel) { if(this.panels.get(panel.getData().id)===panel)this.panels.delete(panel.getData().id); }
  receive(name,data,retained) {
    this.native?.receive(name,data,retained);
    const native = /^buttonplus\/([a-f0-9]{6})\/(core\/.+|probe\/availability)$/.exec(name);
    if (!native) return;
    const panel = [...this.panels.values()].find(device => device.nativeId === native[1]);
    if (!panel) return;
    const message = {id:panel.getData().id,path:native[2],data,retained};
    panel.observeSwitchSyncAvailability?.(message);
    if (message.path==='core/switch-sync/state') return panel.receive(message);
    if (panel.observeNativeInput?.(message) === false) return;
    const previous=this.queues.get(message.id)||Promise.resolve();
    const next=previous.catch(()=>{}).then(()=>{
      if (this.panels.get(message.id) === panel) return panel.receive(message);
    });
    this.queues.set(message.id,next);
    return next.finally(()=>{if(this.queues.get(message.id)===next)this.queues.delete(message.id);});
  }
  async close() {
    if(this.closed)return;this.closed=true;
    this.homey.clearInterval(this.clock);
    if(this.settingsListener)this.homey.settings.removeListener('set',this.settingsListener);
    await Promise.allSettled([...this.panels.values()].map(panel=>panel.onUninit()));
    await this.mqtt?.close();
    await this.app.api?.destroy?.();
  }
}
module.exports=StudioRuntime;
