'use strict';
const DevicePages=require('../../../settings/device-pages');
const LightRooms=require('../../StudioLightRooms');
const NumericActions = require('../../../settings/numeric-actions');
const BluOSVolume = require('../../BluOSVolume');
const MqttModel = require('../../../settings/mqtt-model');

/** Executes configured panel actions and owns the Homey capability write queues. */
class StudioButtonActions {
  /** Connects the executor to the Homey integrations exposed by Studio. */
  constructor(studio) {
    this.studio=studio;
    this.numericWrites=new Map();
    this.relativeFlowDenied=false;
  }

  /** Reports whether an earlier write for this capability is pending. */
  hasPendingWrite(deviceId,capabilityId) {
    return this.numericWrites.has(DevicePages.isLightRoom(deviceId) ? deviceId : `${deviceId}|${capabilityId}`);
  }
  /** Applies a numeric action in the queue for its Homey capability. */
  async runNumericButtonAction(action, stillHeld=()=>true, media=false) {
    const {deviceId, capabilityId, type} = action;
    return this.queueCapabilityAction(deviceId, capabilityId, async (device, capability) => {
      if (!stillHeld()) return;
      if (/^windowcoverings_(?:set|tilt_set)$/.test(capabilityId)) {
        this.coverTargets??=new Map();
        const key=deviceId+'|'+capabilityId;
        const pending=this.coverTargets.get(key);
        const reported=capability.value;
        const value=NumericActions.nextValue(action,{...capability,id:capabilityId,
          value:pending?.expires>Date.now()?pending.value:reported});
        if(value!==reported||pending?.value!==value)await device.setCapabilityValue({capabilityId,value});
        this.coverTargets.set(key,{value,expires:Date.now()+10000});
        return {deviceId,capabilityId};
      }
      if (type === 'adjust' && capability.type === 'number' && capability.setable === true) {
        if (BluOSVolume.supports(device, capabilityId)) {
          // Homey's relative card uses its reported value, which may lag behind the player.
          capability = {...capability,value:await BluOSVolume.readVolume(device)};
          if(media){
            const value=NumericActions.nextValue(action,{...capability,id:capabilityId});
            return {deviceId,capabilityId,value:await BluOSVolume.setVolume(device,value)};
          }
        } else {
          const result = await this.tryRelativeButtonAction(action, capability, stillHeld);
          if (result) return result;
        }
      }
      if (!stillHeld()) return;
      const id=capabilityId.split('.')[0];
      const light=['dim','light_hue','light_saturation','light_temperature'].includes(id);
      const key=deviceId+'|'+capabilityId;
      this.lightTargets??=new Map();
      const pending=light?this.lightTargets.get(key):undefined;
      const base=pending?.expires>Date.now()?pending.value:capability.value;
      const value=NumericActions.nextValue(action,{...capability,id:capabilityId,value:base});
      try{
        const result=await this.writeCapability(device,{...capability,value:base},deviceId,capabilityId,value);
        if(light)this.lightTargets.set(key,{value,expires:Date.now()+10000});
        return type==='adjust'&&this.relativeFlowDenied?{...result,relativeFlowDenied:true}:result;
      }catch(error){
        if(light)this.lightTargets.delete(key);
        throw error;
      }
    });
  }

  /** Uses the Homey relative Flow action when the capability supports it. */
  async tryRelativeButtonAction({deviceId,capabilityId,value}, capability, stillHeld) {
    const id = NumericActions.relativeCardId(deviceId, capabilityId);
    const relative = await this.relativeActionRange(id, capabilityId);
    if (!relative || !stillHeld()) return null;
    const scale = NumericActions.scale({...capability,id:capabilityId});
    const delta = Math.max(relative.min, Math.min(relative.max, value / scale));
    if (!await this.runRelativeFlow(id, capabilityId, delta)) return null;
    const refreshed = await this.studio.app.api.devices.getDevice({id:deviceId,$cache:false,$updateCache:false})
      .then(latest => latest.capabilitiesObj?.[capabilityId]?.value).catch(() => undefined);
    return {deviceId,capabilityId,value:Number.isFinite(refreshed) && refreshed !== capability.value ? refreshed : undefined};
  }

  /** Reads the limits of an available relative Flow action. */
  async relativeActionRange(id, capabilityId) {
    if (this.relativeFlowDenied) return null;
    try {
      return NumericActions.relativeRange(await this.studio.app.api.flow.getFlowCardAction({id}), capabilityId);
    } catch (error) {
      if (!this.markRelativeFlowDenied(error) && error.statusCode !== 404) throw error;
      return null;
    }
  }

  /** Remembers a missing permission for the relative Flow action. */
  markRelativeFlowDenied(error) {
    if (!/^missing scopes(?:$|[:.])/i.test(String(error?.message || '').trim())) return false;
    this.relativeFlowDenied = true;
    return true;
  }

  /** Triggers a Homey relative Flow action for a numeric change. */
  async runRelativeFlow(id, capabilityId, delta) {
    if (this.relativeFlowDenied) return false;
    try {
      const result = await this.studio.app.api.flow.runFlowCardAction({id,args:{[capabilityId]:delta}});
      if (result === false) throw new Error('Homey heeft de relatieve actie niet uitgevoerd.');
      return true;
    } catch (error) {
      // The missing-scope response is returned before Homey runs the action.
      // Other failures may follow a successful write, so do not send a second one.
      if (!this.markRelativeFlowDenied(error)) throw error;
      return false;
    }
  }

  /** Writes the selected Homey capability and reports its resulting value. */
  async writeCapability(device, capability, deviceId, capabilityId, value) {
    // A vehicle's remote command can still hold the previous request after it has stopped.
    const remote=capabilityId.startsWith('remote_')&&DevicePages.car.describe({
      id:deviceId,class:device.class,driverId:device.driverId,capabilities:Object.values(device.capabilitiesObj||{}),
    })?.controls;
    if (value !== capability.value || remote&&Object.values(remote).includes(capabilityId))
      await device.setCapabilityValue({capabilityId,value});
    return {deviceId,capabilityId,value};
  }

  /** Calculates and sends a write for a Homey capability. */
  async runCapabilityButtonAction(deviceId, capabilityId, nextValue, allowed) {
    if(capabilityId==='sonos_group_mute'){
      const player=await this.studio.app.api.devices.getDevice({id:deviceId,$cache:false,$updateCache:false});
      const {value}=await this.studio.mediaGroups.mute(player,nextValue,allowed);
      return {deviceId,capabilityId,value};
    }
    return this.queueCapabilityAction(deviceId, capabilityId,
      (device, capability) => this.writeCapability(device, capability, deviceId, capabilityId, nextValue(capability)));
  }

  /** Reads the current capability before executing its queued operation. */
  async queueCapabilityAction(deviceId, capabilityId, perform) {
    return this.queueAction(`${deviceId}|${capabilityId}`, async () => {
      const device = await this.studio.app.api.devices.getDevice({id:deviceId, $cache:false, $updateCache:false});
      const capability = device.capabilitiesObj?.[capabilityId];
      if (!capability) throw new Error('De apparaatfunctie is niet beschikbaar.');
      return perform(device, capability);
    });
  }

  /** Serializes actions for the same target and releases finished queue entries. */
  async queueAction(key, perform) {
    const previous = this.numericWrites.get(key) || Promise.resolve();
    const write = previous.catch(() => {}).then(perform);
    this.numericWrites.set(key, write);
    try {
      return await write;
    } finally {
      if (this.numericWrites.get(key) === write) this.numericWrites.delete(key);
    }
  }
  /** Triggers the configured Homey Flow. */
  async runButtonFlow(type, id) {
    try {
      if (type === 'flow') await this.studio.app.api.flow.triggerFlow({id});
      else await this.studio.app.api.flow.triggerAdvancedFlow({id});
    } catch(error) {
      if(/^missing scopes(?:$|[:.])/i.test(String(error.message).trim()))throw new Error('Deze directe Flow-start is niet beschikbaar met de apprechten. Koppel de knop via een Homey Flow-triggerkaart.');
      throw error;
    }
  }
  /** Validates and executes a Studio preview action. */
  async testButtonAction(action) {
    if (this.studio.busy) throw new Error('Wacht tot de paneelbewerking klaar is.');
    if (typeof action !== 'string' || action.length > (MqttModel.isMqtt(action)?30000:/^media-(favorite\||group-)/.test(action)?5000:500)) throw new Error('Ongeldige testactie.');
    return this.executeButtonAction(action);
  }
  /** Executes compatible light actions for the selected room. */
  runRoomButtonAction(deviceId, capabilityId, type, numeric) {
    if (numeric ? !LightRooms.numericKeys.includes(capabilityId) :
      capabilityId!=='onoff'||!['toggle','on','off'].includes(type)) throw Error('Kies een geldige knopactie.');
    return this.queueAction(deviceId, async()=>{
      const api=this.studio.app.api;
      const members=await LightRooms.readRoom(api,deviceId);
      const targets=LightRooms.compatible(members,capabilityId);
      if (!targets.length) throw Error('Deze ruimte heeft geen lampen met deze functie.');
      const caps=LightRooms.capabilities(members);
      const current=caps.find(cap=>cap.id===capabilityId);
      let value;
      if (!numeric) {
        if (type==='toggle'&&current.value===null) throw Error('De actuele schakelstand is niet beschikbaar.');
        value=type==='toggle'?!current.value:type==='on';
      } else if (capabilityId==='light_hue') {
        if (type==='adjust'&&current.value===null) throw Error('De actuele lampwaarde is niet beschikbaar.');
        const target=numeric.value+(type==='adjust'?current.value:0);
        value=(target%1+1)%1;
      } else {
        const fromOff=capabilityId==='dim'&&caps[0].value===false;
        value=NumericActions.nextValue(numeric,fromOff?{...current,value:0}:current);
      }
      const results=await Promise.allSettled(targets.map(({device,id})=>
        this.runCapabilityButtonAction(device.id,id,()=>value)));
      LightRooms.notify(api,new Set(targets.map(({device})=>device.id)));
      if(results.some(result=>result.status==='rejected'))throw Error('Een of meer lampen hebben de kameractie niet bevestigd.');
      return {deviceId,capabilityId,value};
    });
  }

  /** Dispatches a configured action to its Homey, media or MQTT integration. */
  async executeButtonAction(action,allowed) {
    if(action.startsWith('media-favorite|'))return this.studio.playMediaFavorite(action);
    if(action.startsWith('media-group-control|'))return this.studio.controlMediaGroup(action);
    if(action.startsWith('media-group-'))return this.studio.mediaGroupCommand(action);
    if(MqttModel.isMqtt(action)) {this.studio.verifyMqtt(action,true);return (this.studio.app.runtime.mqtt || this.studio.app.runtime.externalMqtt()).sendAction(action);}
    const numeric = NumericActions.parse(action);
    const [type, id, capabilityId, ...rest] = action.split('|');
    if(DevicePages.isLightRoom(id)) {
      if(!numeric&&rest.length)throw Error('Kies een geldige knopactie.');
      return this.runRoomButtonAction(id,capabilityId,type,numeric);
    }
    if (numeric) return this.runNumericButtonAction(numeric);

    if(type==='cover'){
      const [value,...extra]=rest;
      const allowed=capabilityId==='windowcoverings_state'?['up','down','idle']:
        /^windowcoverings_tilt_(?:up|down)$/.test(capabilityId)?['true']:[];
      if(extra.length||!allowed.includes(value))throw new Error('Deze raambekledingsfunctie is niet beschikbaar.');
      return this.queueCapabilityAction(id,capabilityId,async(device,current)=>{
        const command=value==='true'?true:value;
        if(device.available===false||current.setable!==true||
          (command===true?current.type!=='boolean':current.type!=='enum'||!current.values?.some(choice=>choice.id===value)))
          throw new Error('Deze raambekledingsfunctie is niet beschikbaar.');
        // Homey can keep the last command as its reported state, including Stop.
        this.coverTargets?.delete(id+'|windowcoverings_set');
        await device.setCapabilityValue({capabilityId,value:command});
        return {deviceId:id,capabilityId};
      });
    }

    if(type==='charger'){
      const command=DevicePages.parseChargerAction(action);
      if(!command)throw new Error('Kies een beschikbare laadactie.');
      const {deviceId,capability,value}=command;
      return this.queueCapabilityAction(deviceId,capability,async(device,current)=>{
        if(device.driverId!==DevicePages.chargerDriver||device.available===false||
           !DevicePages.compatibleChargerChoice(current,value))
          throw new Error('Kies een beschikbare laadactie.');
        if(value===true&&device.capabilitiesObj?.[DevicePages.chargerForcedCapability]?.value!==true)
          return {deviceId,capabilityId:DevicePages.chargerForcedCapability,value:false};
        // A command can change the schedule even when its reported value is unchanged.
        await device.setCapabilityValue({capabilityId:capability,value});
        return {deviceId,capabilityId:capability,...(capability==='sem_profile'?{value}:{})};
      });
    }

    if (type==='heat-mode') {
      const mode=DevicePages.parseHeatMode(action);
      if(!mode)throw new Error('Kies een beschikbare verwarmingsstand.');
      return this.runCapabilityButtonAction(mode.deviceId,mode.capabilityId,capability=>{
        if(capability.type!=='enum'||capability.setable!==true||!capability.values?.some(choice=>choice.id===mode.value))
          throw new Error('Kies een beschikbare verwarmingsstand.');
        return mode.value;
      });
    }

    if (['toggle','on','off'].includes(type) && id && capabilityId && rest.length === 0) {
      return this.runCapabilityButtonAction(id, capabilityId, capability => {
        if (capability.type !== 'boolean' || capability.setable !== true) {
          throw new Error('Deze apparaatfunctie kan niet worden geschakeld.');
        }
        if (type!=='toggle') return type==='on';
        if (typeof capability.value !== 'boolean') throw new Error('De actuele schakelstand is niet beschikbaar.');
        return !capability.value;
      },allowed);
    }
    if ((type === 'flow' || type === 'advancedflow') && id && capabilityId === undefined) {
      await this.runButtonFlow(type, id);
      return {flowStarted:true};
    }
    throw new Error('Kies eerst een geldige knopactie.');
  }
}

module.exports=StudioButtonActions;
