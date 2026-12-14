'use strict';

const key = 'studioApplied';
const designsBySettings = new WeakMap();

function get(settings) {
  let designs=designsBySettings.get(settings);
  if(!designs){
    designs=settings.get(key)||{};
    designsBySettings.set(settings,designs);
  }
  return designs;
}

function save(settings,designs) {
  settings.set(key,designs);
  designsBySettings.set(settings,designs);
}

function invalidate(settings) { designsBySettings.delete(settings); }

module.exports = {key,get,save,invalidate};
