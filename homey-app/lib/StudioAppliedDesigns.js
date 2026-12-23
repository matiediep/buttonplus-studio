'use strict';

const key = 'studioApplied';
const pendingKey='studioPendingPlacement';
const previousKey='studioNativePrevious';
const draftKey='studioState';
const Images=require('./StudioImageStore');
const {prefix}=Images;
const {createHash}=require('node:crypto');
const Versions=require('./StudioDesignVersion');
const designsBySettings = new WeakMap();
const runtimeBySettings = new WeakMap();

/** Store new versions once and retain the original revision digest. */
function put(settings,state) {
  if(!state?.panels)return state;
  const {design,reference}=Versions.separate(state);
  const storageKey=prefix+reference.designVersion;
  const found=settings.getKeys?.().includes(storageKey)??!!settings.get(storageKey);
  if(!found)Images.write(settings,storageKey,design);
  return reference;
}

/** Resolve one version without inflating graphics for runtime projections. */
function resolve(settings,reference,layoutOnly=false) {
  if(!Versions.isReference(reference))return reference;
  const design=Images.read(settings,prefix+reference.designVersion,layoutOnly);
  if(!design)throw new Error('De opgeslagen ontwerpversie ontbreekt.');
  return Versions.restore(design,reference);
}

/** Restore panel metadata for one saved design. */
function snapshot(settings,entry,layoutOnly=false) {
  if(!Versions.isReference(entry))return entry;
  const {designVersion,panelMetadata,...rest}=entry;
  return {...rest,state:resolve(settings,{designVersion,panelMetadata},layoutOnly)};
}

function compact(settings,entry) {
  if(!entry?.state?.panels)return entry;
  const {state,...rest}=entry;
  return {...rest,...put(settings,state)};
}

/** Release orphaned versions before checking their image references. */
function collect(settings) {
  if(!settings.getKeys||!settings.unset)return;
  const references=[
    settings.get(draftKey),
    ...Object.values(settings.get(key)||{}),
    ...Object.values(settings.get(previousKey)||{}),
    ...Object.values(settings.get(pendingKey)||{}).map(job=>job.snapshot),
  ];
  const retained=new Set(references.filter(Versions.isReference).map(reference=>prefix+reference.designVersion));
  let removed=false;
  for(const name of settings.getKeys())if(name.startsWith(prefix)&&!retained.has(name)){
    settings.unset(name);
    removed=true;
  }
  if(removed)Images.collect(settings);
}

/** Reconstruct the applicable designs for the caller. */
function loadDesigns(settings,layoutOnly) {
  return Object.fromEntries(Object.entries(settings.get(key)||{}).map(([id,entry])=>[id,snapshot(settings,entry,layoutOnly)]));
}

/** Read full designs for editor and archive callers. */
function get(settings) {return loadDesigns(settings,false);}

function project(designs) {
  return Object.fromEntries(Object.entries(designs).map(([id,design])=>{
    if(!design?.state?.backgroundAssets)return [id,design];
    const state={...design.state};
    delete state.backgroundAssets;
    return [id,{...design,state}];
  }));
}

/** Skip image reads when creating the live view. */
function live(settings) {
  let designs=designsBySettings.get(settings);
  if(!designs){
    designs=project(loadDesigns(settings,true));
    designsBySettings.set(settings,designs);
  }
  return designs;
}

function runtime(settings) {
  const cached=runtimeBySettings.get(settings);
  return cached?.current?cached.panels:refreshRuntime(settings,settings.get(key)||{});
}

/** Rebuild changed runtime projections without fetching pixels. */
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
      ?previous.panels[id]:project(snapshot(settings,entry,true),id);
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

/** Read the saved draft, skipping image expansion only for layout-only consumers. */
function draft(settings,{layoutOnly=false}={}) {
  const state=resolve(settings,settings?.get(draftKey),layoutOnly);
  if(!layoutOnly||!state?.backgroundAssets)return state;
  // Inline drafts from before image storage still include their own assets.
  const layout={...state};
  delete layout.backgroundAssets;
  return layout;
}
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

/** Promote a durable placement without rewriting an identical recovery pointer. */
function activatePending(settings,id) {
  const job=settings.get(pendingKey)?.[id];
  const active=settings.get(key)||{};
  const entry=active[id];
  const next=Versions.isReference(job.snapshot)?job.snapshot:compact(settings,job.snapshot);
  if(entry?.native&&entry.native.token!==next.native.token&&(entry.state||Versions.isReference(entry))){
    const previous=Versions.isReference(entry)?
      {designVersion:entry.designVersion,...(entry.panelMetadata?{panelMetadata:entry.panelMetadata}:{})}:put(settings,entry.state);
    const previousPanels=settings.get(previousKey)||{};
    if(JSON.stringify(previousPanels[id])!==JSON.stringify(previous))
      settings.set(previousKey,{...previousPanels,[id]:previous});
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
