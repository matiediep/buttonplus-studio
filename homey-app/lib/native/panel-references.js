'use strict';
const Faces=require('../../settings/button-faces');
const Pages=require('../../settings/device-pages');
const BackgroundAssets=require('../../settings/background-assets');
/** Selects the panel and every referenced library entry for compilation and recovery. */
function panelReferences(state,id){
 const panel=state.panels.find(p=>p.id===id);if(!panel)throw new Error('Paneel ontbreekt in de configuratie.');
 const screens=new Set(panel.pages.flatMap(page=>Faces.pageScreenIds(state,page,true)));
 const modules=new Set(panel.pages.flatMap(p=>[...p.modules,...Object.values(p.parkedModules||{})]));
 const {screenGroups,moduleGroups,pageTemplates,...panelState}=state;
 if(pageTemplates){
  const usedIds=Pages.templateIdsForPanel(state,id);
  panelState.pageTemplates=pageTemplates.filter(template=>usedIds.has(template.id));
  for(const template of panelState.pageTemplates){
   if(!['fixed','switch'].includes(template.kind))continue;
   if(template.screen)screens.add(template.screen);
   for(const id of template.modules)modules.add(id);
  }
 }
 for(const module of state.modules){
  if(modules.has(module.id))for(const action of Faces.screenActions(module))screens.add(action.target);
 }
 for(const id of screens){
  const buttons=state.screens.find(screen=>screen.id===id)?.mainButtons;
  for(const action of Faces.screenActions(buttons))screens.add(action.target);
 }
 const selectedScreens=state.screens.filter(s=>screens.has(s.id));
 const selectedModules=state.modules.filter(m=>modules.has(m.id));
 if(state.backgroundAssets){
  const defaults=[...panel.pages,...(panelState.pageTemplates||[])].map(item=>item.defaultButton).filter(Boolean);
  const ids=BackgroundAssets.references(selectedScreens,[...selectedModules,...defaults],state.globalElements);
  panelState.backgroundAssets=state.backgroundAssets.filter(asset=>ids.has(asset.id));
 }
 return {...panelState,panels:[panel],screens:selectedScreens,modules:selectedModules};
}
module.exports=panelReferences;
