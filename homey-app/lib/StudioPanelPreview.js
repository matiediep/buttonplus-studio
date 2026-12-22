'use strict';

const AppliedDesigns=require('./StudioAppliedDesigns');
const Pages=require('../settings/device-pages');
const Faces=require('../settings/button-faces');
const Display=require('../settings/display-model');

function activeDesign(studio,panelId){
 const stored=studio.homey.settings;
 const panel=AppliedDesigns.draft(stored)?.panels.find(entry=>entry.id===panelId&&!entry.demo);
 const design=panel&&AppliedDesigns.get(stored)[panelId];
 const appliedPanel=design?.state?.panels.find(entry=>entry.id===panelId&&!entry.demo);
 if(!design?.active||!design.verified||!design.native||!appliedPanel)
  throw new Error('Open een paneel met een bevestigd actief ontwerp.');
 return {design,panel:Pages.applyFixed(design.state,appliedPanel)};
}

function configuredActions(state,panel){
 const result=new Set();
 const modules=new Map(state.modules.map(module=>[module.id,module]));
 const screens=new Map(state.screens.map(screen=>[screen.id,screen]));
 for(const page of panel.pages){
  if(!page.enabled)continue;
  const buttons=[
   ...page.modules.map(id=>modules.get(id)),
   ...Faces.pageScreenIds(state,page).map(id=>screens.get(id)?.mainButtons),
  ];
  for(const module of buttons)for(const side of [0,1])for(const gesture of Pages.navigationGestures)
   result.add(Faces.action(module,side,gesture));
  const template=Pages.resolve(state,page.templateId);
  const kind=template?.kind;
  for(const device of page.devices||[]){
   for(const action of device.actions||[])result.add(action);
   if(kind==='lamp'){
    if(template.lampGestures){
     const codes=new Set(template.lampGestures.flatMap(choice=>[Pages.lampPressCode(choice),Pages.lampPressCode(choice,true)]));
     for(const code of codes)for(const {action} of Pages.lampPressCommands(device,code))result.add(action);
     if(codes.has(240))for(const direction of [-1,1])result.add(Pages.lampModeAction(device,'on',direction));
    }
    for(const mode of Pages.lampSupportedModes(device,panel,template.lampLayout).filter(Boolean)){
     for(const direction of [-1,0,1])if(direction||mode==='on')
      result.add(Pages.lampModeAction(device,mode,direction));
    }
   }else if(kind==='cover'){
    for(const control of Pages.coverButtons(device,panel,page.coverLayout))result.add(control.command);
    for(const button of [1,2])for(const code of [8+button,10+button,16+button])
     result.add(Pages.coverAction(device,panel,button,code));
   }else if(kind==='heat'){
    for(const action of Pages.heatActions(device,panel))result.add(action);
   }
  }
 }
 result.delete(null);
 result.delete(undefined);
 result.delete('none');
 return result;
}

async function request(studio,{panelId,sources,action}){
 const {design,panel}=activeDesign(studio,panelId);
 if(action===undefined){
  if(!Array.isArray(sources)||sources.length>128||sources.some(source=>typeof source!=='string'||source.length>1024))
   throw new Error('Ongeldige lijst met previewbronnen.');
  const available=new Set(design.native.values.flatMap(binding=>[
   binding.source,...Pages.templateBindingSources(binding),
  ]));
  const selected=[...new Set(sources)].filter(source=>available.has(source)&&Display.templateSourceController(source)!=='Home Assistant');
  return selected.length?studio.previewValues(selected):{devices:[]};
 }
 if(sources!==undefined||typeof action!=='string'||!action.length||action.length>30000||
    !configuredActions(design.state,panel).has(action))
  throw new Error('Deze actie staat niet op het actieve ontwerp van dit paneel.');
 return studio.testButtonAction(action);
}

module.exports={request};
