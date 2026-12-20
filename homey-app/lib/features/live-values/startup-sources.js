'use strict';

const DevicePages=require('../../../settings/device-pages');
const DisplayModel=require('../../../settings/display-model');
const MqttModel=require('../../../settings/mqtt-model');
const LightRooms=require('../../StudioLightRooms');
const Waste=require('../../StudioWaste');
const {bindingSources,isSystemValue,isMediaGroupSource}=require('./binding-sources');

/** Shares one in-flight Homey device read within the current startup. */
function readDeviceOnce(app, reads, id) {
  if (!reads.has(id)) reads.set(id, Promise.resolve().then(() => app.getHomeyDeviceById(id,{refreshObserved:true})));
  return reads.get(id);
}

/** Reads only Homey and room sources needed by the selected initial bindings. */
function readStartupSources(app,values,observed,devices=new Map()) {
    const reads=new Map();
    let rooms;
    for (const source of new Set(values.filter(binding=>!binding.peerId).flatMap(bindingSources))) {
      if (Waste.isSource(source) || isSystemValue({source}) || isMediaGroupSource(source) || MqttModel.isMqtt(source) || reads.has(source)) continue;
      const [id,capability] = source.split('|');
      const read = capability==='sonos_group_mute' ?
        readDeviceOnce(app,devices,id).then(device=>app.studio.mediaGroups.mute(device))
        : DevicePages.isLightRoom(id) ?
        (rooms??=LightRooms.read(app.api)).then(items=>LightRooms.capabilities(items.get(id)||[]).find(item=>item.id===capability))
        : id===DisplayModel.VARIABLE_SOURCE_ID
        ? Promise.resolve().then(()=>app.api.logic.getVariable({id:capability,$cache:false,$updateCache:false}))
            .then(variable=>({id:capability,type:variable.type,value:variable.value,units:''}))
        : readDeviceOnce(app,devices,id).then(device=>
            app.api?.devices?.getObservedCapability?.(id,capability)??device.capabilitiesObj?.[capability]);
      reads.set(source,{before:observed.get(source),read:read.catch(()=>undefined)});
    }
    return reads;
}

module.exports={readDeviceOnce,readStartupSources};
