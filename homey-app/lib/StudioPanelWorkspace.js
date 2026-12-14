'use strict';

const {createHash}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const Archive=require('./native/ConfigurationArchive');

// Installation-wide assets remain visible in the editor and can be reused by the panel.
const library=['screens','modules','pageTemplates','backgroundAssets','palette'];
const versionOf=state=>createHash('sha256').update(JSON.stringify(state,(_key,value)=>
 value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value)).digest('hex');

/** Projects the panel design and PIN templates available for a new connection. */
function project(source,panelId){
 const panel=source?.panels.find(entry=>entry.id===panelId&&!entry.demo);
 if(!panel)throw Object.assign(new Error('Paneel niet gevonden.'),{statusCode:404});
 const reachable=Archive.selectState(source,panelId);
 const state={version:1,panels:reachable.panels};
 for(const field of library)state[field]=reachable[field]||[];
 const usedTemplates=new Set(state.pageTemplates.map(template=>template.id));
 state.pageTemplates.push(...(source.pageTemplates||[]).filter(template=>template.kind==='pin'&&!usedTemplates.has(template.id)));
 state.globalElements=reachable.globalElements||[];
 // These attributes describe the owner workflow and can change without a design edit.
 for(const field of ['dirty','lastSave','initialDeployPending','initialDesignSignature','starterBase','controller'])delete state.panels[0][field];
 return state;
}

function read(source,panelId,owner,knownRevision){
 const state=project(source,panelId);
 const revision=versionOf(state);
 const identity={panelId,owner,revision};
 return knownRevision===revision?{...identity,unchanged:true}:{...identity,state};
}

function merge(source,panelId,incoming,expectedRevision){
 const previous=project(source,panelId);
 if(expectedRevision!==versionOf(previous))
  throw Object.assign(new Error('Dit paneelontwerp is elders gewijzigd. Open de nieuwste versie.'),{statusCode:409,code:'CONFIGURATION_CONFLICT'});
 if(incoming?.version!==1||incoming.panels?.length!==1||incoming.panels[0]?.id!==panelId||
    Object.keys(incoming).some(key=>!['version','panels','globalElements',...library].includes(key))||
    !same(incoming.globalElements||[],previous.globalElements)||
    Buffer.byteLength(JSON.stringify(incoming))>4*1024*1024)
  throw new Error('Ongeldig ontwerp voor dit paneel.');

 const next=structuredClone(source);
 const otherPanels=source.panels.filter(panel=>panel.id!==panelId&&!panel.demo).map(panel=>Archive.selectState(source,panel.id));
 const editing=structuredClone(incoming.panels[0]);
 const index=next.panels.findIndex(panel=>panel.id===panelId);
 const original=next.panels[index];
 for(const key of ['id','name','demo','dirty','lastSave','initialDeployPending','initialDesignSignature','starterBase','controller']){
  delete editing[key];
  if(Object.hasOwn(original,key))editing[key]=original[key];
 }
 next.panels[index]=editing;

 for(const field of library){
  if(!Array.isArray(incoming[field])||incoming[field].length>100)throw new Error('Ongeldige ontwerpbibliotheek.');
  const editable=new Set(previous[field].map(item=>item.id));
  const shared=new Set(otherPanels.flatMap(state=>(state[field]||[]).map(item=>item.id)));
  const entries=new Map((next[field]||[]).map(item=>[item.id,item]));
  const seen=new Set();
  for(const item of incoming[field]){
   if(typeof item?.id!=='string'||seen.has(item.id))throw new Error('Ongeldig of dubbel ontwerp-ID.');
   seen.add(item.id);
   const existing=entries.get(item.id);
   if(existing&&same(existing,item))continue;
   if(existing&&(!editable.has(item.id)||shared.has(item.id)))
    throw new Error('Dit onderdeel wordt gedeeld. Maak eerst een kopie voor dit paneel.');
   entries.set(item.id,structuredClone(item));
  }
  if(entries.size||Array.isArray(source[field]))next[field]=[...entries.values()];
 }
 return next;
}

module.exports={read,merge,project};
