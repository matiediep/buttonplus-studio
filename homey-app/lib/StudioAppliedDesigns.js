'use strict';

const key = 'studioApplied';
const pendingKey='studioPendingPlacement';
const previousKey='studioNativePrevious';
const draftKey='studioState';
const prefix='studioDesignVersion_';
const {createHash}=require('node:crypto');
const Versions=require('./StudioDesignVersion');
const designsBySettings = new WeakMap();
const runtimeBySettings = new WeakMap();

function put(settings,state) {
  if(!state?.panels)return state;
  const {design,reference}=Versions.separate(state);
  const storageKey=prefix+reference.designVersion;
  const found=settings.getKeys?.().includes(storageKey)??!!settings.get(storageKey);
  if(!found)settings.set(storageKey,design);
  return reference;
}

function resolve(settings,reference) {
  if(!Versions.isReference(reference))return reference;
  const design=settings.get(prefix+reference.designVersion);
  if(!design)throw new Error('De opgeslagen ontwerpversie ontbreekt.');
  return Versions.restore(design,reference);
}

function snapshot(settings,entry) {
  if(!Versions.isReference(entry))return entry;
  const {designVersion,panelMetadata,...rest}=entry;
  return {...rest,state:resolve(settings,{designVersion,panelMetadata})};
}

function compact(settings,entry) {
  if(!entry?.state?.panels)return entry;
  const {state,...rest}=entry;
  return {...rest,...put(settings,state)};
}

function collect(settings) {
  if(!settings.getKeys||!settings.unset)return;
  const references=[
    settings.get(draftKey),
    ...Object.values(settings.get(key)||{}),
    ...Object.values(settings.get(previousKey)||{}),
    ...Object.values(settings.get(pendingKey)||{}).map(job=>job.snapshot),
  ];
  const retained=new Set(references.filter(Versions.isReference).map(reference=>prefix+reference.designVersion));
  for(const name of settings.getKeys())if(name.startsWith(prefix)&&!retained.has(name))settings.unset(name);
}

function get(settings) {
  return Object.fromEntries(Object.entries(settings.get(key)||{}).map(([id,entry])=>[id,snapshot(settings,entry)]));
}

function project(designs) {
  return Object.fromEntries(Object.entries(designs).map(([id,design])=>{
    if(!design?.state?.backgroundAssets)return [id,design];
    const state={...design.state};
    delete state.backgroundAssets;
    return [id,{...design,state}];
  }));
}

function live(settings) {
  let designs=designsBySettings.get(settings);
  if(!designs){
    designs=project(get(settings));
    designsBySettings.set(settings,designs);
  }
  return designs;
}

function runtime(settings) {
  const cached=runtimeBySettings.get(settings);
  return cached?.current?cached.panels:refreshRuntime(settings,settings.get(key)||{});
}

function refreshRuntime(settings,designs) {
  const previous=runtimeBySettings.get(settings);
  const panels=Object.create(null);
  const revisions=new Map();
  const project=require('./StudioRuntimeDesign');
  for(const [id,entry] of Object.entries(designs)) {
    // Include metadata changes even when the firmware token stays the same.
    const revision=createHash('sha256').update(JSON.stringify(entry)).digest('hex');
    revisions.set(id,revision);
    panels[id]=previous?.revisions.get(id)===revision
      ?previous.panels[id]:project(snapshot(settings,entry),id);
  }
  runtimeBySettings.set(settings,{current:true,panels,revisions});
  return panels;
}

function save(settings,designs) {
  const entries=Object.fromEntries(Object.entries(designs).map(([id,entry])=>[id,compact(settings,entry)]));
  storeApplied(settings,entries);
  collect(settings);
}

function storeApplied(settings,entries) {
  settings.set(key,entries);
  invalidate(settings);
  if(runtimeBySettings.has(settings))refreshRuntime(settings,entries);
}

function draft(settings) {return resolve(settings,settings?.get(draftKey));}
function saveDraft(settings,state) {
  settings.set(draftKey,put(settings,state));
  collect(settings);
}

function pending(settings,id) {
  const job=settings.get(pendingKey)?.[id];
  return job&&{...job,snapshot:snapshot(settings,job.snapshot)};
}

function pendingTemplateIds(settings,id) {
  const job=settings.get(pendingKey)?.[id];
  if(!job)return [];
  return job.templateIds??[...require('../settings/device-pages').templateIdsForPanel(snapshot(settings,job.snapshot)?.state,id)];
}

function savePending(settings,id,job) {
  const templateIds=[...require('../settings/device-pages').templateIdsForPanel(job.snapshot.state,id)];
  settings.set(pendingKey,{...settings.get(pendingKey),[id]:{...job,templateIds,snapshot:compact(settings,job.snapshot)}});
  collect(settings);
}

function activatePending(settings,id) {
  const job=settings.get(pendingKey)?.[id];
  const active=settings.get(key)||{};
  const entry=active[id];
  const next=Versions.isReference(job.snapshot)?job.snapshot:compact(settings,job.snapshot);
  if(entry?.native&&entry.native.token!==next.native.token&&(entry.state||Versions.isReference(entry))){
    const previous=Versions.isReference(entry)?
      {designVersion:entry.designVersion,...(entry.panelMetadata?{panelMetadata:entry.panelMetadata}:{})}:put(settings,entry.state);
    settings.set(previousKey,{...settings.get(previousKey),[id]:previous});
  }
  storeApplied(settings,{...active,[id]:next});
}

function clearPending(settings,id) {
  const jobs={...settings.get(pendingKey)};
  delete jobs[id];
  settings.set(pendingKey,jobs);
  collect(settings);
}

function previous(settings,id) {return resolve(settings,settings.get(previousKey)?.[id]);}

function invalidate(settings) {
  designsBySettings.delete(settings);
  const cached=runtimeBySettings.get(settings);
  if(cached)cached.current=false;
}

module.exports = {
  key,get,live,runtime,save,invalidate,draft,saveDraft,pending,pendingTemplateIds,savePending,activatePending,clearPending,previous,collect,
};
