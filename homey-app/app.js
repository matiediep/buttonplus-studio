// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const {App,env} = require('homey');
const {createHash} = require('node:crypto');

class StudioApp extends App {
  async onInit() {
    const token=env?.STUDIO_V8_PROFILE_TOKEN;
    const profileId=token&&createHash('sha256').update(token).digest('hex');
    if(profileId&&this.homey.settings.get('studioV8ProfileUsed')!==profileId){
      try {
        this.homey.settings.set('studioV8ProfileUsed',profileId);
        this.v8Profiler=new (require('./lib/StudioV8Profiler'))(token);
        await this.v8Profiler.startHeap();
      } catch(error) {
        this.v8Profiler?.close();
        this.v8Profiler=null;
        this.error('Studio V8 profiling could not start:',error.message);
      }
    }
    const StudioRuntime = require('./lib/StudioRuntime');
    this.runtime=new StudioRuntime(this);
    this.ready=this.runtime.start();
    try { await this.ready; }
    catch(error) {
      this.runtime.diagnostics.error('startup',error);
      this.runtime.diagnostics.stop('startup-failed');
      await this.runtime.close();
      throw error;
    }
    this.runtime.diagnostics.record('process-ready');
    this.log('Button+ Studio runtime ready');
  }
  async onUninit() {
    this.v8Profiler?.close();
    try { await this.runtime?.close(); }
    finally { this.runtime?.diagnostics.stop(); }
  }
  getMqttClient(id) { return this.runtime.mqtt?.clients.get(id); }
  getHomeyDeviceById(id, {refreshObserved=false}={}) {
    return this.api.devices.getDevice({id,$cache:false,$updateCache:false,refreshObserved});
  }
  async getHomeyCapabilityByName(device,id) { return device.capabilitiesObj?.[id]; }
  updateLog(message) { this.log(message); }
}
module.exports = StudioApp;
