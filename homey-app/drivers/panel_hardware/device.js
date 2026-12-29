'use strict';

const DevicePages=require('../../settings/device-pages');
const {isMainDisplay}=require('../../settings/display-model');
const AppliedDesigns=require('../../lib/StudioAppliedDesigns');
const {hasPanelClock}=require('../../lib/native/panel-clock');

const {Device} = require('homey');
const {translate,localized}=require('../../lib/StudioLanguage');
const SystemValues = require('../../settings/system-values');
const {formatter}=require('../../settings/weather-templates');
const StudioBindings = require('../../lib/StudioBindings');
const PanelClient=require('../../lib/native/PanelClient');
const Controls=require('../../lib/features/panel-control/StudioPanelControls');
const {decodeInput}=require('../../lib/native/PanelActions');
const Configuration = require('../../lib/StudioConfiguration');

const SWITCH_SYNC_POLLING_SETTING = 'switchSyncPollingEnabled';

class StudioPanel extends Device {
  async onInit() {
    this.deleted=false;this.stopped=false;
    this.buttonId=this.getData().id;
    this.nativeId=this.getData().nativeId || this.getStoreValue?.('nativeId') ||
      String(this.getSetting('mac')||'').replace(/[^a-f0-9]/gi,'').slice(-6).toLowerCase();
    this.page=2; // The Studio controller represents the panel page as page + 1.
    this.buttonValues=new Map();this.stateOverrides=new Map();this.connectors=[];
    this.bindings=new StudioBindings(this);
    await this.homey.app.ready;
    if(this.hasCapability('configuration_group'))await this.removeCapability('configuration_group');
    for(const capability of ['panel_sleeping','panel_sleep_automatic'])if(!this.hasCapability(capability))await this.addCapability(capability);
    this.ip=this.getSetting('address');
    this.disabled=this.getSetting('disabled')===true;
    this.startupSyncPending=this.supportsSwitchSync();
    for(const field of Configuration.schema)this[field.id]=this.getSetting(field.id)??field.value;
    const listen=(id,run)=>this.registerCapabilityListener(id,(...args)=>localized(this.homey,()=>run(...args)));
    listen('dim',value=>this.setBrightness(value));
    listen('previous_page_button',()=>this.setPage('previous'));
    listen('next_page_button',()=>this.setPage('next'));
    listen('info',value=>this.safeSetCapabilityValue('info',value));
    for(let connector=0;connector<8;connector++)for(const side of ['left','right']) {
      const capability=`${side}_button.connector${connector}`;
      if(this.hasCapability(capability))listen(capability,value=>this.turnButtonOnOff(side,connector,-1,value));
    }
    if (this.hasCapability('button.update_firmware')) await this.removeCapability('button.update_firmware');
    await this.homey.app.runtime.attach(this);
    this.homey.app.studio.renamePanel?.(this.buttonId,this.getName?.());
    this.switchSyncPollingListener=key=>{
      if(key===SWITCH_SYNC_POLLING_SETTING)this.#updateSwitchSyncPolling();
    };
    this.homey.settings.on('set',this.switchSyncPollingListener);
    this.homey.settings.on('unset',this.switchSyncPollingListener);
    this.#updateSwitchSyncPolling();
    await this.refreshAvailability();
    this.poll=this.homey.setInterval(()=>{
      // Keep a slower HTTP watchdog for LAN devices known to Homey Discovery.
      const interval=this.homey.app.runtime.discovery?.knows(this) && this.getAvailable?.()!==false?120000:30000;
      if(Date.now()-(this.lastAvailabilityCheck||0)>=interval)
        this.homey.app.runtime.diagnostics.trace('panel-availability-poll',()=>this.refreshAvailability())
          .catch(error=>this.error(error));
    },30000);
  }
  #updateSwitchSyncPolling() {
    if(this.homey.settings.get(SWITCH_SYNC_POLLING_SETTING)===true && !this.stopped) {
      this.switchSyncPoll??=this.homey.setInterval(()=>{
        this.syncVisibleSwitches().catch(error=>this.error(error));
      },5000);
    }else if(this.switchSyncPoll!=null){
      this.homey.clearInterval(this.switchSyncPoll);
      this.switchSyncPoll=undefined;
    }
  }
  async updateDiscoveryAddress(address) {
    if(this.stopped||this.ip===address)return;
    await this.homey.app.runtime.httpPanels?.updateAddress(this.nativeId,address);
    this.ip=address;
    await this.setSettings({address});
    if(!this.stopped&&this.ip===address)await this.refreshAvailability();
  }
  async refreshAvailability() {
    if(this.repairing)return;
    this.lastAvailabilityCheck=Date.now();
    try {
      if(this.configuration&&this.getAvailable?.()!==false&&!this.startupSyncPending){
        const {native}=this.homey.app.runtime;
        const boot=this.switchSyncState?.readUInt32LE(0);
        const oldBoot=this.configurationBoot;
        const design=await native.serial(this.nativeId,()=>native.readDesign(this.nativeId));
        const token=design.subarray(0,4).toString('hex');
        if(!this.stopped&&!this.disabled&&(!boot||!oldBoot||boot===oldBoot)&&
           token===this.configuration.designToken&&design.readUInt32LE(4)===this.configuration.designSize){
          this.configurationBoot=boot;
          await this.upgradeAudioLayout();
          return;
        }
      }
      await this.refresh();
    }
    catch(error) {
      if(this.stopped || this.disabled || this.repairing)return;
      this.homey.app.runtime.diagnostics?.error('panel-refresh',error);
      await this.setUnavailable(translate(this.homey,error.message));
      this.bindings?.syncEnergySubscriptions?.();
      this.bindings?.syncArtwork?.();
    }
  }
  async refresh(paired) {
    if(this.refreshing) {
      if(!paired)return;
      await this.refreshing.catch(()=>{});
    }
    if(this.stopped || this.disabled)return false;
    const job=this.refreshPanel(paired);
    this.refreshing=job;
    try {
      return await job;
    } finally {
      if(this.refreshing===job)this.refreshing=null;
    }
  }
  /** Refreshes hardware and observes a design only while that read is still current. */
  async refreshPanel(paired) {
    const confirmedBeforeRead=this.confirmedDesignToken;
    const config=paired || await this.readPanelConfiguration();
    if(this.stopped || this.disabled)return false;
    if(config.info.id!==this.buttonId)throw new Error('Op dit IP-adres staat een ander Button+-paneel.');
    this.configuration=config;this.connectors=config.info.connectors;
    this.configurationBoot=this.switchSyncState?.readUInt32LE(0);
    this.diagnosticSample=config.info.diagnostics;
    this.homey.app.studio.rememberPanel?.(this,config);
    this.firmwareVersion=config.info.firmware;
    await this.refreshRearLighting(this.firmwareVersion);
    if(this.supportsSleepControl())await this.readSleepState().catch(error=>{this.sleepState=undefined;this.error(error);});
    if (!this.supportsSwitchSync()) {
      this.switchSyncState=undefined;
      this.startupSyncPending=false;
    } else if (!this.switchSyncState) {
      this.startupSyncPending=true;
      this.syncVisibleSwitches().catch(error=>this.error(error));
    }
    if (config.page) {this.page=config.page+1;this.pageConfirmed=true;}
    const wasReady = this.nativeDesignReady;
    if(this.confirmedDesignToken===confirmedBeforeRead||config.designToken===this.confirmedDesignToken)
      this.nativeDesignReady = this.homey.app.studio.observePanelDesign(this,config.designToken,config.designSize);
    if (this.nativeDesignReady) {
      if (!wasReady && this.bindings.compiled) await this.bindings.replay();
      else if(wasReady&&this.bindings.compiled)await this.bindings.refreshSystemValues();
    }
    await this.setSettings({firmware:this.firmwareVersion,mac:config.info.mac||this.getSetting('mac')||'',
      ...Object.fromEntries(Array.from({length:8},(_,i)=>[`connect${i}Type`,this.connectors.find(c=>c.id===i)?.type||0]))});
    await this.syncModeCapabilities();
    if (config.page) {
      await this.safeSetCapabilityValue('page',String(config.page));
    }
    if (!this.hasCapability('measure_luminance')) await this.addCapability('measure_luminance');
    if (Object.hasOwn(this.diagnosticSample||{},'temperatureC')) {
      if (!this.hasCapability('measure_temperature')) await this.addCapability('measure_temperature');
      await this.refreshTemperatureCapability();
    } else {
      this.panelTemperature=undefined;
    }
    await this.safeSetCapabilityValue('dim',Math.max(0,Math.min(1,config.core.brightness/100)));
    await this.updateDateAndTime(new Date());
    if(this.nativeDesignReady && !this.bindings.compiled && !this.nativeBindingJob && this.homey.app.studio.canUpload(this.buttonId)) {
      await this.bindings.start(true);
      await this.safeSetCapabilityValue('page.max',String(this.bindings.compiled.pageCount));
    }
    if(this.stopped || this.disabled)return false;
    await this.setAvailable();
    this.bindings?.syncEnergySubscriptions?.();
    this.bindings?.syncArtwork?.();
    this.lastAvailabilityCheck=Date.now();
    this.homey.app.studio.queueStarter?.(this);
    await this.homey.app.studio.retireDiagnosticsOnPanel?.(this).catch(error=>this.error(error));
    await this.upgradeAudioLayout();
    return true;
  }
  /** Resumes an eligible audio layout upgrade on the verified panel connection. */
  async upgradeAudioLayout() {
    await this.homey.app.studio.placement?.upgradeAudioDesign?.(this,this.firmwareVersion,{verifyBoot:true})
      .catch(error=>this.error(error));
  }
  async readPanelConfiguration({reuseInventory=false} = {}) {
    if (!/^[a-f0-9]{6}$/.test(this.nativeId)) throw new Error('Koppel het paneel via de beveiligde koppelmodus.');
    const known = reuseInventory && this.configuration?.info?.firmware ? this.configuration.info : undefined;
    const config = await this.homey.app.runtime.native.read(this.nativeId, known, known ? this.page - 1 : undefined);

    return {...config,info:{...config.info,id:this.buttonId,mac:config.info.diagnostics?.mac||this.getSetting('mac')},sensors:[]};
  }
  async readPanelInventory() {
    if (!/^[a-f0-9]{6}$/.test(this.nativeId)) throw new Error('Koppel het paneel via de beveiligde koppelmodus.');
    const info = await this.homey.app.runtime.native.readInventory(this.nativeId);
    return {info:{...info,id:this.buttonId,mac:this.getSetting('mac')}};
  }
  /** Checks whether this panel supports Homey sleep commands. */
  supportsSleepControl() {return Controls.supportsSleepControl(this);}
  async applySleepState(state) {
    if(!state)return;
    const previous=this.sleepState;
    this.sleepState=state;
    this.bindings?.syncEnergySubscriptions?.();
    this.bindings?.syncArtwork?.();
    await this.safeSetCapabilityValue('panel_sleeping',state.asleep);
    await this.safeSetCapabilityValue('panel_sleep_automatic',state.automatic);
    if(previous&&(previous.asleep!==state.asleep||previous.automatic!==state.automatic))
      await this.homey.app.runtime.flows.fire('sleep_state_changed',this,{asleep:state.asleep,automatic:state.automatic},{device:this.buttonId});
    return state;
  }
  /** Reads the current sleep state via the panel controls. */
  async readSleepState() {return Controls.readSleepState(this);}
  /** Applies a sleep mode through the same controls used by other Homey inputs. */
  async controlSleep(mode) {return Controls.controlSleep(this,mode);}
  async refreshRearLighting(firmware) {
    if (!(Number(/^0\.3\.(\d+)$/.exec(firmware)?.[1])>=89)) {
      this.rearLighting=undefined;
      return;
    }
    if (this.rearLighting) return this.rearLighting;
    if (!this.rearLightingRead) {
      this.rearLightingRead=Controls.readRearLighting(this)
        .then(lighting=>this.applyRearLightingState(lighting))
        .catch(error=>{this.error(error);})
        .finally(()=>{this.rearLightingRead=undefined;});
    }
    return this.rearLightingRead;
  }
  async uploadConfigurations() {
    try { await this.homey.app.studio.deploy(this.buttonId); return null; }
    catch (error) { return error.message; }
  }
  async syncModeCapabilities() {
    const slots=this.homey.settings.get('studioSlots')?.[this.buttonId];
    if(slots) {
      await this.safeSetCapabilityValue('configuration_display',String(slots.display));
      const bars=this.connectors.filter(c=>c.type===1);
      for(const [i,c]of bars.entries())await this.safeSetCapabilityValue(`configuration_button.connector${c.id}`,String(slots.buttons[i]));
    }
  }
  async receive(message) {
    if (this.stopped || this.disabled || message.id !== this.buttonId) return;
    if(message.path==='core/pin/result')
      return message.retained?undefined:this.homey.app.runtime.flows.pinResult(this,message.data);
    if(message.path==='core/incidents/state'&&!message.retained)return this.homey.app.studio.confirmIncidentPage(this,message.data);
    if(message.path==='core/sleep/state'){if(!message.retained&&message.data.length===4)await this.applySleepState(PanelClient.decodeSleepState(message.data));return;}
    if (message.path==='core/rear-light/state') {
      await this.applyRearLightingState(PanelClient.decodeRearLighting(message.data));
      return;
    }
    return this.receiveNative(message);
  }
  async restoreClockOnReconnect() {
    const {native} = this.homey.app.runtime;
    const current = await native.serial(this.nativeId, () => native.readDesign(this.nativeId));
    if (this.stopped) return;
    this.nativeDesignReady = this.homey.app.studio.observePanelDesign(this,current.subarray(0,4).toString('hex'),current.readUInt32LE(4));
    if (this.nativeDesignReady) {
      await this.homey.app.studio.sendIncidentPages(this,{reconnected:true}).catch(error=>this.error(error));
      if (this.bindings.compiled) await this.bindings.replay(false);
      else await this.bindings.refreshSystemValues();
    }
  }
  supportsSwitchSync() {
    return Number(/^0\.3\.(\d+)$/.exec(this.firmwareVersion||this.getSetting('firmware')||'')?.[1])>=84;
  }
  /** Cancels retries belonging to a previous connection or design. */
  #cancelSwitchRetry() {
    if(this.switchRetry!=null)this.homey.clearTimeout(this.switchRetry);
    this.switchRetry=null;
  }
  /** Checks the connection and placed design again after asynchronous reads. */
  #currentSwitchSession(state) {
    return !this.stopped && !this.disabled &&
      this.switchSyncState?.subarray(0,8).equals(state.subarray(0,8)) &&
      AppliedDesigns.runtime(this.homey.settings)[this.buttonId]?.native?.token===state.subarray(4,8).toString('hex');
  }
  /** Reads only unresolved sources and sends recovered values through the normal live queue. */
  async #recoverSwitches(state) {
    const missing=this.missingSwitches, bindings=this.bindings;
    if(!missing?.size)return;
    const generation=bindings.generation;
    const current=()=>this.missingSwitches===missing && generation===bindings.generation &&
      this.#currentSwitchSession(state) && !this.homey.app.studio.uploading?.has(this.buttonId) &&
      this.nativeDesignReady && bindings.compiled;
    try {
      if(!current())return;
      const before=new Map([...missing].map(source=>[source,bindings.values.get(source)]));
      const actual=await this.homey.app.studio.readNativeSwitchStates([...missing].map(source=>({source})));
      if(!current())return;
      const sources=new Set();
      for(const [source,value] of actual){
        const cap=bindings.values.get(source);
        if(cap!==before.get(source))continue;
        bindings.setValue(source,{...cap,value});
        missing.delete(source);
        sources.add(source);
      }
      if(sources.size){
        // Keep failures eligible until the panel acknowledges the recovered value.
        this.recoveringSwitches=sources;
        try { await bindings.enqueue(generation,false,false,undefined,{sources,ordered:true}); }
        finally { if(this.recoveringSwitches===sources)this.recoveringSwitches=null; }
      }
    } finally {
      if(this.missingSwitches===missing && this.#currentSwitchSession(state)){
        if(missing.size)this.#scheduleSwitchRetry();
        else this.missingSwitches=null;
      }
    }
  }
  /** Retries an incomplete handshake or its missing sources without permanent polling. */
  #scheduleSwitchRetry() {
    if(this.switchRetry!=null || this.stopped || this.disabled)return;
    this.switchRetry=this.homey.setTimeout(async()=>{
      this.switchRetry=null;
      try {
        const state=this.switchSyncState;
        if(state && !state[10])await this.#recoverSwitches(state);
        else await this.syncVisibleSwitches();
      }
      catch(error){ this.error(error); }
    },5000);
  }
  /** Accepts a fresh panel session, page or confirmation. */
  async receiveSwitchSync(data) {
    if ((data.length!==11 && data.length!==12) || !data.readUInt32LE(0) || data[10]>1) return;
    const prior=this.switchSyncState;
    if (prior?.equals(data)) return;
    const newSession=!prior || !prior.subarray(0,8).equals(data.subarray(0,8));
    if(newSession || data[10]){
      this.#cancelSwitchRetry();
      this.missingSwitches=null;
    }
    this.switchSyncState=Buffer.from(data);
    if (newSession) {
      this.initialDisplayReplay=this.bindings.refreshStartupValues(this.switchSyncState).catch(error=>this.error(error));
    }
    if (data[10]) {
      this.startupSyncPending=true;
      const syncing = this.syncVisibleSwitches();
      await syncing;
    } else if (!this.switchSyncRunning &&
        (this.startupSyncPending || newSession)) {
      this.finishSwitchSync(data);
    }
  }
  finishSwitchSync(state) {
    const studio=this.homey.app.studio;
    if (studio.uploading?.has(this.buttonId)) return;
    this.nativeDesignReady=studio.observePanelDesign(this,state.subarray(4,8).toString('hex'));
    this.#cancelSwitchRetry();
    this.switchSyncState=Buffer.from(state);
    this.switchSyncState[10]=0;
    if(this.nativeDesignReady)
      void studio.sendIncidentPages?.(this).catch(error=>this.error(error));
    this.startupSyncPending=false;
    if(this.missingSwitches?.size)this.#scheduleSwitchRetry();
    if(this.nativeDesignReady)void this.bindings.refreshMediaGroups?.();
    const boot=this.switchSyncState;
    const current=()=>this.switchSyncState===boot&&!this.stopped;
    this.initialRecovery=Promise.resolve(this.initialDisplayReplay).then(()=>{
      if(current()&&this.bindings.compiled){
        this.bindings.refreshWeather?.();
        return this.bindings.replay(false);
      }
    }).then(()=>{if(current())return this.refresh();}).catch(error=>this.error(error));
  }
  /** Confirms the visible switches for the active session and design. */
  async syncVisibleSwitches() {
    const state=this.switchSyncState, studio=this.homey.app.studio;
    if (this.stopped || this.disabled || this.switchSyncRunning ||
        studio.uploading?.has(this.buttonId)) return;
    if (!state) {
      if (!this.startupSyncPending || !this.supportsSwitchSync() || this.switchSyncRead ||
          !AppliedDesigns.runtime(this.homey.settings)[this.buttonId]?.native?.token) return;
      const read=this.homey.app.runtime.native.readSwitchSync(this.nativeId);
      this.switchSyncRead=read;
      try { await read; }
      finally { this.switchSyncRead=null; }
      return;
    }
    if (!state[10]) {
      if (this.startupSyncPending) this.finishSwitchSync(state);
      return;
    }
    const applied=AppliedDesigns.runtime(this.homey.settings)[this.buttonId]?.native;
    if (applied?.token!==state.subarray(4,8).toString('hex')) return;
    const switches=applied.switches.filter(entry=>entry.page===state[8]);
    const mask=switches.reduce((bits,entry)=>bits|(1<<(entry.index-2)),0);
    if (mask!==(state[9]|(state[11]||0)<<8)) return;
    this.switchSyncRunning=true;
    const current=()=>this.switchSyncState===state && this.#currentSwitchSession(state) &&
      !studio.uploading?.has(this.buttonId);
    const before=new Map(switches.map(({source})=>[source,this.bindings.values.get(source)]));
    try {
      const actual=await studio.readNativeSwitchStates(switches);
      if(!current())return;
      const missing=new Set(switches.map(entry=>entry.source).filter(source=>!actual.has(source)));
      let retained=0;
      const client=this.homey.app.runtime.native;
      if(missing.size){
        const pages=await client.readButtonStates(this.nativeId);
        const page=pages.get(state[8]);
        if(page?.mask!==mask || !current())return;
        retained=page.on;
      }
      let on=0;
      for(const {index,source} of switches){
        const bit=1<<(index-2);
        if(actual.get(source) ?? (retained&bit))on|=bit;
      }
      const ok=await client.confirmSwitchSync(this.nativeId,state,on);
      if (ok && this.#currentSwitchSession(state)) {
        this.missingSwitches=missing.size ? missing : null;
        this.bindings.confirmSwitches(switches,actual,before);
        if (this.switchSyncState===state || !this.switchSyncState[10]) this.finishSwitchSync(this.switchSyncState);
      }
    } finally {
      this.switchSyncRunning=false;
      if(this.switchSyncState===state && state[10])this.#scheduleSwitchRetry();
      if (this.switchSyncState && !this.switchSyncState[10] && this.startupSyncPending && !this.stopped)
        this.finishSwitchSync(this.switchSyncState);
      else if (this.switchSyncState && this.switchSyncState!==state && this.switchSyncState[10])
        this.syncVisibleSwitches().catch(error=>this.error(error));
    }
  }
  observeSwitchSyncAvailability({path,retained}) {
    if (path!=='probe/availability' || retained || !this.supportsSwitchSync()) return;
    this.#cancelSwitchRetry();
    this.missingSwitches=null;
    this.switchSyncState=undefined;
    this.startupSyncPending=true;
    this.nativeDesignReady=false;
    this.pageConfirmed=false;
    this.bindings?.syncArtwork?.();
    this.bindings.invalidateNativeValues();
  }
  observeNativeInput(message) {
    const {path,data,retained} = message;
    message.holdSession = undefined;
    if (path === 'probe/availability') this.nativeHolds?.clear();
    if (path !== 'core/button/input') return true;
    if (retained || this.stopped || this.disabled) return false;
    const decoded=decodeInput(data);
    if(!decoded)return false;

    this.nativeInputs ??= new Set();
    const inputId = data.subarray(3,11).toString('hex');
    if (this.nativeInputs.has(inputId)) return false;
    this.nativeInputs.add(inputId);
    if (this.nativeInputs.size > 128) this.nativeInputs.delete(this.nativeInputs.values().next().value);

    const {page,button,code,context}=decoded;
    const key = `${page}:${button-1}:${context}`;
    this.nativeHolds ??= new Map();
    if (code === 7) this.nativeHolds.set(key,{});
    if (code === 0 || code === 1) this.nativeHolds.delete(key);
    // Release invalidates pending numeric steps as soon as Studio receives it.
    message.holdSession = this.nativeHolds.get(key);
    return true;
  }
  async receiveNative(input) {
    const {path,data,retained} = input;
    if (!Object.hasOwn(input,'holdSession') && !this.observeNativeInput(input)) return;
    const studio = this.homey.app.studio;
    const flows = this.homey.app.runtime.flows;
    if(path==='core/media/favorite'){
      if(!retained)require('../../lib/StudioFavoriteArtwork').respond(this,data);
      return;
    }
    if (path==='core/switch-sync/state') return this.receiveSwitchSync(data);
    if (path === 'probe/availability') {
      if (String(data) === 'online') {
        this.nativeRepeats?.clear();
        if (this.supportsSwitchSync() || this.switchSyncState) {
          if (!retained) {
            this.syncVisibleSwitches().catch(error=>this.error(error));
            // A refresh already in flight may have passed the invalidated
            // handshake. Queue a fresh check without blocking panel events.
            void Promise.resolve(this.refreshing).catch(()=>{})
              .then(()=>this.refreshAvailability()).catch(error=>this.error(error));
          } else if (this.getAvailable?.()===false) await this.refreshAvailability();
          return;
        }
        this.bindings.invalidateNativeValues();
        if (!studio.uploading?.has(this.buttonId)) {
          this.nativeDesignReady = false;
          await this.restoreClockOnReconnect().catch(error=>this.error(error));
          await this.refresh();
        }
        await this.setAvailable();
        this.bindings?.syncEnergySubscriptions?.();
        this.bindings?.syncArtwork?.();
        await this.bindings.enqueue();
      } else {
        if (!this.supportsSwitchSync()) this.nativeDesignReady=false;
        await this.setUnavailable('Het paneel is niet verbonden.');
        this.bindings?.syncEnergySubscriptions?.();
        this.bindings?.syncArtwork?.();
      }
      return;
    }
    if (path === 'core/page/state' && data.length === 2 && data[0] >= 1 && data[0] <= data[1]) {
      const changed = this.page !== data[0]+1;
      this.page = data[0]+1;
      this.pageConfirmed=true;
      this.bindings?.syncArtwork?.();
      if(changed){
        this.bindings?.syncEnergySubscriptions?.();
        this.bindings?.refreshOpenedPage?.();
      }
      await this.safeSetCapabilityValue('page', String(data[0]));
      if (changed) await flows.page(this,data[0]);
      return;
    }
    if (path === 'core/illuminance/state') {
      const lux = Number(String(data));
      const value=String(data) !== 'null' && Number.isFinite(lux) ? lux : null;
      if (value !== this.panelLux) {
        this.panelLux=value;
        if (value !== null) await this.safeSetCapabilityValue('measure_luminance',value);
        this.bindings.refreshSystemValues(false,SystemValues.id+'|panel_lux');
      }
      return;
    }
    if (path === 'core/temperature/state') {
      const value=SystemValues.readSensorPayload(String(data));
      if (value!==undefined && value!==this.panelTemperature) {
        this.panelTemperature=value;
        await this.refreshTemperatureCapability();
        this.bindings.refreshSystemValues(false,SystemValues.id+'|panel_temperature');
      }
      return;
    }
    if (path === 'core/auto-dim/state') {
      const {enabled,main,mini} = JSON.parse(data) || {};
      if (typeof enabled==='boolean' && Number.isInteger(main) && main>=0 && main<=100)
        await this.applyAutoBrightnessState({enabled,main,mini});
      return;
    }
    if (path === 'core/brightness/state') {
      const {main} = JSON.parse(data);
      if (Number.isFinite(main)) await this.safeSetCapabilityValue('dim',main/100);
      return;
    }
    if (path !== 'core/button/input' || !this.nativeDesignReady) return;
    const applied = AppliedDesigns.runtime(this.homey.settings)[this.buttonId];
    if (!applied?.native) return;
    const decoded=decodeInput(data);
    if (!decoded || decoded.page > applied.pageCount) return;
    const {page,button,code,context}=decoded;
    const idx=button-1, key=`${page}:${idx}:${context}`;
    const message={id:this.buttonId,page,idx,context};
    if(DevicePages.isDeviceInput(context,button,code)){
      await studio.handleButton(this,{...message,event:'click',code,sceneToken:decoded.sceneToken,sceneVersion:decoded.sceneVersion});
      return;
    }
    const switching = applied.native.switches.find(s => s.page === page && s.index === idx);
    if (switching && (code === 5 || code === 6)) {
      if (this.startupSyncPending) return;
      const [id,capability] = switching.source.split('|');
      const cancelPreview=this.bindings.previewSwitchIcons(switching.source,code===6);
      try {
        await studio.runCapabilityButtonAction(id,capability,current => {
          if (current.type !== 'boolean' || !current.setable) throw new Error('Deze apparaatfunctie kan niet worden geschakeld.');
          return code === 6;
        });
      } catch (error) {
        cancelPreview?.();
        const states=await studio.readNativeSwitchStates([switching]);
        const value=states.get(switching.source);
        if (typeof value === 'boolean') await this.homey.app.runtime.native.button(this.nativeId,page,idx,value);
        throw error;
      }
      return;
    }
    const event = {0:'pressed',1:'released',2:'clicked',3:'double',4:'triple',7:'long',8:'long'}[code];
    if (!event) return;
    this.nativeRepeats ??= new Map();
    const repeatCount = code === 8 ? (this.nativeRepeats.get(key) || 0) + 1 : 0;
    if (code === 7 || code === 8) this.nativeRepeats.set(key, repeatCount);
    if (code === 1) this.nativeRepeats.delete(key);
    const connector = this.connectors.find(c => c.id === Math.floor(idx/2));
    const mainDisplay = isMainDisplay(connector);
    if ((code === 7 || code === 8) && (connector?.type === 1 || mainDisplay)) {
      const session = input.holdSession;
      if (session) await studio.handleButton(this,{...message,event:code === 7 ? 'longpress' : 'repeat',
        stillHeld:()=>!this.stopped && this.nativeDesignReady && this.nativeHolds.get(key)===session});
    }
    if (connector?.type === 1 && (!switching && code === 2 || code === 3 || code === 4) ||
        mainDisplay && (code === 2 || code === 3 || code === 4))
      await studio.handleButton(this,{...message,event:code === 2 ? 'click' : event});
    if (connector?.type === 1 || mainDisplay)
      await flows.button(this,message,{event,repeatCount});
  }
  /** Handles Homey's dim capability via the panel controls. */
  async setBrightness(value) {return Controls.setDim(this,value);}
  /** Sets automatic dimming for the current panel. */
  async setAutoBrightness(enabled) {return Controls.setAutoBrightness(this,enabled);}
  async applyAutoBrightnessState(brightness) {
    const previous=this.autoBrightness?.enabled;
    this.autoBrightness=brightness;
    if(typeof previous==='boolean' && previous!==brightness.enabled)
      await this.fireLightingMode('screens',brightness.enabled?'auto':'fixed');
  }
  async applyRearLightingState(lighting) {
    if(!lighting)return this.rearLighting;
    const previous=this.rearLighting?.mode;
    this.rearLighting=lighting;
    if(previous && previous!==lighting.mode)await this.fireLightingMode('rear',lighting.mode);
    return lighting;
  }
  fireLightingMode(target,mode) {
    return this.homey.app.runtime.flows.fire('panel_lighting_mode_changed',this,{mode,automatic:mode==='auto'},
      {device:this.buttonId,target});
  }
  /** Routes capability, Flow and button navigation through the panel controls. */
  async setPage(value) {return Controls.setPage(this,value);}
  async turnButtonOnOff(side,connector,page,on) {
    if(!['left','right'].includes(side)||typeof on!=='boolean')throw new Error('Ongeldige knopstatus.');
    const pages=page<=0 ? Array.from({length:this.bindings.compiled?.pageCount||0},(_,i)=>i+1) : [page];
    for(const n of pages){const key=`${side}_${connector}_${n}`;this.stateOverrides.set(key,on);this.buttonValues.set(key,on);}
    await this.bindings.enqueueOrdered();
  }
  async safeSetCapabilityValue(id,value) { if(this.hasCapability(id)&&value!==undefined&&value!==null&&!(typeof value==='number'&&!Number.isFinite(value)))await this.setCapabilityValue(id,value); }
  async refreshTemperatureCapability() {
    const {temperatureC,temperatureOffset}=this.diagnostics();
    await this.safeSetCapabilityValue('measure_temperature',SystemValues.correctTemperature(temperatureC,temperatureOffset));
  }
  diagnostics() {
    const info=this.configuration?.info;
    return {...this.diagnosticSample,firmware:info?.firmware,mac:this.diagnosticSample?.mac||this.getSetting('mac'),
      lux:this.panelLux===undefined?this.diagnosticSample?.lux:this.panelLux,
      temperatureC:this.panelTemperature===undefined?this.diagnosticSample?.temperatureC:this.panelTemperature,
      temperatureOffset:SystemValues.temperatureOffset(this.getStoreValue?.('temperatureOffset'))};
  }
  async updateDateAndTime(date) {
    const settings=Configuration.dateTime(this.homey);
    const model=require('../../settings/display-model');
    await this.safeSetCapabilityValue('date',formatter(settings.langCode,model.dateTimeOptions(settings)).format(date));
    await this.safeSetCapabilityValue('time',formatter(settings.langCode,model.dateTimeOptions(settings,true)).format(date));
    const design=AppliedDesigns.runtime(this.homey.settings)[this.getData().id]?.native;
    if (!this.stopped && !this.disabled && !hasPanelClock(design,this.firmwareVersion))
      await this.homey.app.runtime.native.syncStandbyClock(this.nativeId,this.firmwareVersion,date,settings.timeZone)
        .catch(error=>this.error(error));
  }
  async onSettings({newSettings,changedKeys}) {
    return localized(this.homey,async()=>{
    Configuration.validatePanel({deviceSettings:Object.fromEntries(Configuration.schema.filter(f=>f.id in newSettings).map(f=>[f.id,newSettings[f.id]]))});
    if(changedKeys.includes('address'))await this.repair(newSettings.address);
    for(const field of Configuration.schema)this[field.id]=newSettings[field.id]??field.value;
    this.disabled=newSettings.disabled===true;
    if(this.disabled){
      this.#cancelSwitchRetry();
      this.switchSyncState=undefined;
      this.missingSwitches=null;
      await this.bindings.stop();
      await this.setUnavailable(translate(this.homey,'Het paneel is uitgeschakeld.'));
    }
    else if(changedKeys.includes('disabled'))await this.refresh();
    });
  }
  async repair(address,code, progress = () => {}) {
    if(this.repairing)throw new Error(this.homey.__('studioPair.repairBusy'));
    this.repairing=true;
    let result;
    try {
      result=await this.repairConnection(address,code,progress);
    } finally {
      this.repairing=false;
    }
    if(result.available)this.homey.app.studio?.queueStarter?.(this);
    return result;
  }
  async repairConnection(address,code,progress) {
    const savedMac = this.getSetting('mac')||
      this.homey.settings.get('studioPanelIdentities')?.[this.getData().id]?.mac;
    const normalize = value => String(value||'').replace(/[^a-f0-9]/gi,'').toLowerCase();
    const paired = await this.homey.app.runtime.pairPanel(address,code, identity => {
      if ((this.nativeId && identity.id !== this.nativeId) ||
          (savedMac && normalize(identity.mac) !== normalize(savedMac)) ||
          (!this.nativeId && !savedMac))
        throw new Error('Dit is een ander paneel.');
      progress('waiting');
    });
    progress('updating');
    await this.refreshing?.catch(()=>{});
    await this.setStoreValue('nativeId',paired.info.id);
    this.nativeId = paired.info.id;
    this.ip = address;
    await this.setSettings({address,mac:paired.info.mac});
    await this.bindings.stop();
    const config={...paired,info:{...paired.info,id:this.buttonId},sensors:[]};
    const available=await this.refresh(config);
    if(!available&&!this.disabled)throw new Error(this.homey.__('studioPair.repairInterrupted'));
    return {available};
  }
  onRenamed(name) { this.homey.app.studio.renamePanel(this.getData().id,name); }
  async onAdded() {
    try { await this.homey.app.studio.reconnectPanel(this); }
    catch(error) {
      this.homey.app.studio.log('reconnect-error',this.buttonId,error.message);
      await this.safeSetCapabilityValue('info',translate(this.homey,error.message));
      this.error(error);
    }
  }
  async onUninit() {
    if(this.stopped)return;
    this.stopped=true;this.#cancelSwitchRetry();this.homey.clearInterval(this.poll);
    if(this.switchSyncPollingListener){
      this.homey.settings.removeListener('set',this.switchSyncPollingListener);
      this.homey.settings.removeListener('unset',this.switchSyncPollingListener);
    }
    this.#updateSwitchSyncPolling();
    
    await this.bindings.stop();this.homey.app.runtime.detach(this);
  }
  /** Remove the layout only after Homey confirms device deletion, never on a disconnect. */
  async onDeleted() {
    this.deleted=true;
    const id=this.buttonId||this.getData().id;
    const {studio,runtime}=this.homey.app;
    try {
      studio.rememberDesktopHandover(id);
      studio.panelDeleted(id);
    } finally {
      try { await runtime.httpPanels?.remove(this.nativeId); }
      finally { await this.onUninit(); }
    }
  }
}
module.exports=StudioPanel;
