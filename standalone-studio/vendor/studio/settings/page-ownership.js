/* Private page ownership for stored drafts and the earlier designs picker. */
'use strict';
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./button-faces'),require('./device-pages'));
 else root.PageOwnership=factory(root.ButtonFaces,root.DevicePages);
})(globalThis,function(faces,pages){
 const fields=['screens','modules','pageTemplates'];
 /** Index references once, including dormant slots and the closure of alternate displays. */
 function index(state){
  const lookup=Object.fromEntries(fields.map(key=>[key,new Map((state[key]||[]).map(item=>[item.id,item]))]));
  const used=Object.fromEntries(fields.map(key=>[key,new Set()]));
  let shared=false;
  const entries=[];
  for(const panel of state.panels)for(const page of panel.pages){
   const refs={screens:new Set(),modules:new Set(),pageTemplates:new Set()};
   const layout=item=>{
    if(item.screen)refs.screens.add(item.screen);
    for(const id of item.mainSheets||[])refs.screens.add(id);
    for(const id of [...(item.modules||[]),...Object.values(item.parkedModules||{})])if(id)refs.modules.add(id);
   };
   layout(page);
   if(page.templateId)refs.pageTemplates.add(page.templateId);
   for(const id of refs.pageTemplates){
    const t=lookup.pageTemplates.get(id);
    if(t?.kind==='list'&&t.detail)refs.pageTemplates.add(t.detail);
    if(pages.designTemplate(t?.kind))layout(t);
   }
   for(const link of Object.values(page.navigation||{})){
    // PIN styles and credentials remain panel settings.
    if(link?.pin?.templateId)used.pageTemplates.add(link.pin.templateId);
   }
   const include=buttons=>{for(const action of faces.screenActions(buttons))refs.screens.add(action.target);};
   for(const id of refs.modules)include(lookup.modules.get(id));
   for(const id of refs.screens)include(lookup.screens.get(id)?.mainButtons);
   for(const key of fields)for(const id of refs[key]){
    if(used[key].has(id))shared=true;
    used[key].add(id);
   }
   entries.push(refs);
  }
  // Unplaced layouts keep their original dependencies when the first active page is edited.
  const reserved=Object.fromEntries(fields.map(key=>[key,new Set()]));
  for(const key of fields)for(const id of lookup[key].keys())if(!used[key].has(id))reserved[key].add(id);
  for(const id of reserved.pageTemplates){
   const item=lookup.pageTemplates.get(id);
   if(item?.kind==='list')reserved.pageTemplates.add(item.detail);
   if(pages.designTemplate(item?.kind)){
    if(item.screen)reserved.screens.add(item.screen);
    for(const bar of item.modules||[])if(bar)reserved.modules.add(bar);
   }
  }
  const includeDisplays=buttons=>{for(const action of faces.screenActions(buttons))reserved.screens.add(action.target);};
  for(const id of reserved.modules)includeDisplays(lookup.modules.get(id));
  for(const id of reserved.screens)includeDisplays(lookup.screens.get(id)?.mainButtons);
  for(const key of fields)for(const id of reserved[key])if(used[key].has(id))shared=true;
  return {lookup,used,entries,shared,reserved};
 }

 /** Return only saved designs absent from the current panel layouts. */
 function earlier(state){
  const {used}=index(state);
  return fields.flatMap(key=>(state[key]||[]).filter(item=>!used[key].has(item.id)&&
   !(key==='pageTemplates'&&item.kind==='pin'&&item.id.startsWith('panel-pin-')))
   .map(item=>({key,item})));
 }

 /** Plan the entire conversion on a detached snapshot. Never edit a deployed design or page ID. */
 function separate(source){
  const {lookup:originals,entries,shared,reserved:taken}=index(source);
  if(!shared)return source;
  // Always clone the pristine source, even if an earlier page already rewired this object.
  const state=structuredClone(source);
  const lookup=Object.fromEntries(fields.map(key=>[key,new Map((state[key]||[]).map(item=>[item.id,item]))]));
  const names=new Set((state.pageTemplates||[]).map(t=>pages.templateNameKey(t.name)));
  let position=0;
  for(const panel of state.panels)for(const page of panel.pages){
   const refs=entries[position++];
   const maps={screens:new Map(),modules:new Map(),pageTemplates:new Map()};
   for(const key of fields)for(const id of refs[key]){
    const original=originals[key].get(id);
    if(!original)throw Error('Ongeldige ontwerpbibliotheek.');
    if(!taken[key].has(id)){taken[key].add(id);continue;}
    if(state[key].length>=100)throw Error('De ontwerpbibliotheek is vol.');
    const item=structuredClone(original);
    item.id=(id.startsWith('page-module-')?'page-module-':'')+require('node:crypto').randomUUID();
    if(key==='pageTemplates'){
     // A legacy template button uses the template name when no explicit label was stored.
     if(id===page.templateId&&!item.buttonName&&panel.pages.some(other=>
      Object.values(other.navigation||{}).some(link=>link?.templateButton&&link.page===page.id)))
      item.buttonName=pages.shortcutLabel(item.name)||pages.shortcutLabel(page.name)||'→';
     item.name=pages.uniqueTemplateName(item.name,names);
     names.add(pages.templateNameKey(item.name));
    }
    state[key].push(item);
    maps[key].set(id,item.id);
    lookup[key].set(item.id,item);
   }
   const mapped=(key,id)=>maps[key].get(id)??id;
   const layout=item=>{
    if(item.screen)item.screen=mapped('screens',item.screen);
    if(item.mainSheets)item.mainSheets=item.mainSheets.map(id=>mapped('screens',id));
    if(item.modules)item.modules=item.modules.map(id=>mapped('modules',id));
    for(const [slot,id] of Object.entries(item.parkedModules||{}))item.parkedModules[slot]=mapped('modules',id);
   };
   layout(page);
   if(page.templateId)page.templateId=mapped('pageTemplates',page.templateId);
   for(const id of refs.pageTemplates){
    const template=lookup.pageTemplates.get(mapped('pageTemplates',id));
    if(pages.designTemplate(template.kind))layout(template);
    if(template.kind==='list')template.detail=mapped('pageTemplates',template.detail);
   }
   for(const id of refs.modules)faces.remapScreenActions(lookup.modules.get(mapped('modules',id)),maps.screens);
   for(const id of refs.screens){
    const buttons=lookup.screens.get(mapped('screens',id)).mainButtons;
    if(buttons)faces.remapScreenActions(buttons,maps.screens);
   }
   for(const element of state.globalElements||[]){
    if(!element.hiddenOnScreens)continue;
    for(const [from,to] of maps.screens)if(element.hiddenOnScreens.includes(from))element.hiddenOnScreens.push(to);
   }
  }
  return state;
 }
 // Check the initial snapshot once. Editing and rendering must not rescan all pages.
 const checked=new WeakMap();
 /** Warn when a legacy snapshot could not be separated, for example at the storage limit. */
 function stillShared(state){
  if(!checked.has(state))checked.set(state,index(state).shared);
  return checked.get(state);
 }
 return {earlier,separate,stillShared};
});
