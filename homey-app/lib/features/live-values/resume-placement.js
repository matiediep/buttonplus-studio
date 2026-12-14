'use strict';

const AppliedDesigns=require('../../StudioAppliedDesigns');

module.exports=function resumePlacementBindings(studio,device,id,stopping,token,pageCount,reuse) {
  const generation = device.bindings.generation;
  const stillCurrent = () => device.bindings.generation === generation &&
    AppliedDesigns.runtime(studio.homey.settings)[id]?.native?.token === token;
  const job = Promise.resolve(stopping).then(async () => {
    if (!stillCurrent() || device.stopped) return;
    if (pageCount !== undefined) {
      await device.syncModeCapabilities();
      if (!stillCurrent() || device.stopped) return;
      await device.safeSetCapabilityValue('page.max',String(pageCount));
    }
    if (stillCurrent() && !device.stopped) await (reuse?device.bindings.replay():device.bindings.start(true));
  }).catch(error => studio.log('error',id,`Live koppelingen: ${error.message}`));
  device.nativeBindingJob = job;
  job.finally(() => { if (device.nativeBindingJob === job) device.nativeBindingJob = null; });
};
