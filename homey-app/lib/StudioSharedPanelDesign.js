'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');

const DevicePages=require('../settings/device-pages');
const Archive=require('./native/ConfigurationArchive');

function load(studio,panelId){
 const state=AppliedDesigns.draft(studio.homey.settings);
 const panel=state?.panels.find(entry=>entry.id===panelId&&!entry.demo);
 if(!panel)throw Object.assign(new Error('Paneel niet gevonden.'),{statusCode:404});
 return {state,panel};
}

function screenFor(state,panel,page){
 const template=DevicePages.resolve(state,page.templateId);
 if(template&&!DevicePages.designTemplate(template.kind))return null;
 return state.screens.find(screen=>screen.id===(template?template.screen:page.screen));
}

function sharedScreens(state,panelId){
 return new Set(state.panels.filter(panel=>panel.id!==panelId)
  .flatMap(panel=>Archive.create(state,panel.id).state.screens.map(screen=>screen.id)));
}

function read(studio,panelId){
 const {state,panel}=load(studio,panelId);
 const shared=sharedScreens(state,panelId);
 return {name:panel.name,revision:studio.sync.revision(state),pages:panel.pages.map(page=>{
  const screen=screenFor(state,panel,page);
  return {id:page.id,name:page.name,sharedScreen:!!screen&&shared.has(screen.id),
   elements:(screen?.elements||[]).flatMap((element,index)=>{
    if(!['text','value'].includes(element.type)||element.allScreens)return [];
    return [{index,type:element.type,text:element.type==='text'?element.text:undefined,x:element.x,y:element.y}];
   })};
 })};
}

function save(studio,panelId,{expectedRevision,pageId,name,elements}){
 if(typeof expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(expectedRevision))
  throw new Error('Open eerst de nieuwste versie van het ontwerp.');
 studio.sync.check(expectedRevision);
 const {state}=load(studio,panelId);
 const next=structuredClone(state);
 const panel=next.panels.find(entry=>entry.id===panelId);
 const page=panel.pages.find(entry=>entry.id===pageId);
 if(!page||typeof name!=='string'||!name.trim()||name.length>60||!Array.isArray(elements)||elements.length>100)
  throw new Error('Ongeldige wijziging aan de paneelpagina.');
 const screen=screenFor(next,panel,page);
 if(elements.length&&(!screen||sharedScreens(next,panelId).has(screen.id)))
  throw new Error('Dit hoofdscherm wordt door een ander paneel gebruikt.');
 const indices=new Set();
 for(const edit of elements){
  const element=Number.isInteger(edit?.index)&&screen.elements[edit.index];
  if(!element||element.allScreens||!['text','value'].includes(element.type)||indices.has(edit.index)||
     ![edit.x,edit.y].every(value=>Number.isFinite(value)&&value>=0&&value<=100)||
     (element.type==='text'&&(typeof edit.text!=='string'||edit.text.length>500)))
   throw new Error('Ongeldig schermobject.');
  indices.add(edit.index);
  element.x=edit.x;
  element.y=edit.y;
  if(element.type==='text')element.text=edit.text;
 }
 page.name=name.trim();
 studio.save(next,expectedRevision);
 return read(studio,panelId);
}

module.exports={read,save};
