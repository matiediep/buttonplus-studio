'use strict';

const DevicePages=require('../settings/device-pages');
const DisplayModel=require('../settings/display-model');
const {initialPage}=require('./InitialValuePage');
const {hasRetiredDiagnostics}=require('./RetiredDiagnostics');

function buttonActions(buttons) {
  if(!buttons)return buttons;
  const {actions,actionTemplates,doubleActions,tripleActions,longpressActions,holdSteps,measurements}=buttons;
  return {actions,actionTemplates,doubleActions,tripleActions,longpressActions,holdSteps,
    measurements:measurements?.map(value=>value==null?null:true)};
}

/** Keep only the compiler's player → favourite → slot map, never editor assets. */
function favoriteReferences(mapping) {
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))return;
  for(const refs of Object.values(mapping)){
    if(!refs||typeof refs!=='object'||Array.isArray(refs)||
      Object.values(refs).some(slot=>!Number.isInteger(slot)||slot<1||slot>255))return;
  }
  return mapping;
}

/** Projects the fields used for live operation and confirmed layout upgrades. */
function projectRuntimeDesign(entry,id) {
  if(!entry)return entry;
  const {state,native,active,verified,at,pageCount}=entry;
  const panel=state?.panels?.find(item=>item.id===id);
  const pages=(panel?.pages||[]).filter(page=>page.enabled);
  const templateIds=[...DevicePages.templateIdsForPanel(state,id)];
  const priceIds=(native?.values||[]).map(binding=>DevicePages.priceTemplateId(binding.source));
  const usedTemplates=new Set([...pages.map(page=>page.templateId),...priceIds]);
  const incidentCategories=new Set(pages.flatMap(page=>page.incidentCategories||[]));
  const usedScreens=new Set(pages.map(page=>page.screen));
  const usedModules=new Set(pages.flatMap(page=>page.modules||[]));
  const screens=(state?.screens||[]).filter(screen=>usedScreens.has(screen.id));
  const sourcesByScreen=new Map(screens.map(screen=>[
    screen.id,new Set(DisplayModel.elements(state,screen).map(element=>element.nativeMedia?.source||element.source)),
  ]));
  // Resolve effective fixed pages and sources before dropping graphical layout data.
  const initialPages=Array.from({length:pages.length+1},(_,number)=>{
    const {page,kind,sources}=initialPage(state,id,number);
    // Keep only the destinations needed to gate live artwork, including older placements.
    const artwork=page&&[page,...(page.mainSheetsPaused?[]:page.mainSheets||[]).map(screen=>({screen}))]
      .flatMap(view=>DevicePages.artworkTargets(state,view,DisplayModel)).map(({source,preference,pause})=>({source,preference,pause}));
    return {page:!!page,kind,sources,...(artwork?.length?{artwork}:{})};
  });
  const layout=state&&{
    panels:panel?[{
      id,name:panel.name,lastSave:panel.lastSave,count:panel.count,barSlots:panel.barSlots,startPageId:panel.startPageId,
      pages:pages.map(({id,name,enabled,screen,modules,templateId,devices,deviceGroups,coverLayout,incidentCategories,navigation})=>(
        {id,name,enabled,screen,modules,templateId,devices,deviceGroups,coverLayout,incidentCategories,navigation})),
    }]:[],
    screens:screens.map(screen=>({id:screen.id,mainButtons:buttonActions(screen.mainButtons)})),
    modules:(state.modules||[]).filter(module=>usedModules.has(module.id))
      .map(module=>({id:module.id,...buttonActions(module)})),
    pageTemplates:(state.pageTemplates||[]).filter(template=>usedTemplates.has(template.id)),
    incidentSources:(state.incidentSources||[]).filter(group=>incidentCategories.has('mqtt:'+group.id))
      .map(({id,name})=>({id,name})),
  };
  const runtimeNative=native&&{
    favoriteArtwork:favoriteReferences(native.favoriteArtwork),
    token:native.token,pageCount:native.pageCount,values:native.values,switches:native.switches,
    audioLayout:native.audioLayout,foreignController:native.foreignController,configurationRevision:native.configurationRevision,
    sortedCoverPresets:native.sortedCoverPresets,localPageRoutes:native.localPageRoutes,ntpClock:native.ntpClock,
    sections:Object.hasOwn(native.sections||{},'0b0000')?{'0b0000':true}:undefined,
    contextButtons:native.contextButtons&&Object.fromEntries(Object.entries(native.contextButtons)
      .map(([context,buttons])=>[context,buttonActions(buttons)])),
  };
  return {state:layout,native:runtimeNative,active,verified,at,pageCount,
    sourcesByScreen,initialPages,templateIds,retiredDiagnostics:hasRetiredDiagnostics(state)};
}

module.exports=projectRuntimeDesign;
