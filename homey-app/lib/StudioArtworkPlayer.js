'use strict';
const DevicePages=require('../settings/device-pages');

// Resolve only Homey devices, following the active Sonos group coordinator.
module.exports=function artworkPlayer(app){
 return async (source,signal)=>{
  const device=await app.getHomeyDeviceById(DevicePages.mediaPlayerId(source));
  signal.throwIfAborted();
  const blu=require('./BluOSVolume');
  if(blu.isPlayer(device))return {type:'musc',host:new URL(blu.playerOrigin(device)).hostname};
  const local=require('./SonosFavorites'),id=local.sonosId(device);
  if(!id)return;
  const sonos=require('./StudioSonos'),settings=app.homey.settings;
  let members=await sonos.localTopology(settings,device,[device]);
  if(!members){
    members=await local.discoveredTopology(device,[device]);
    if(!sonos.localAddress(settings,device))sonos.rememberTopology(settings,device,members);
  }
  const host=members?.get(members.get(id)?.coordinator)?.host;
  if(host)return {type:'sonos',host};
 };
};
