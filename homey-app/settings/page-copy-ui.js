/* Copy one page into the current panel draft without editing its source. */
'use strict';
const pageCopyFields=['screens','modules','pageTemplates','palette','backgroundAssets'];

/** Match only unambiguous active destinations on the receiving panel. */
function copyPageRoutes(source,original,target,next,design){
 const missing=new Set();
 const destinations=new Map();
 for(const page of source.pages){
  if(source===target){destinations.set(page.id,page);continue;}
  const choices=target.pages.filter(item=>item.enabled&&DevicePages.templateNameKey(item.name)===DevicePages.templateNameKey(page.name)&&
   DevicePages.pageKind(state,item)===DevicePages.pageKind(design,page));
  if(choices.length===1)destinations.set(page.id,choices[0]);
 }
 const lost=id=>missing.add(source.pages.find(page=>page.id===id)?.name||studioT('Pagina'));
 const destination=id=>{
  const match=destinations.get(id);
  if(!match)lost(id);
  return match?.id;
 };
 if(source!==target){
  if(original.returnPage)next.returnPage=destination(original.returnPage)||DevicePages.startPage(target,state)?.id;
  for(const [key,link] of Object.entries(original.navigation||{})){
   const id=typeof link==='string'?link:link.page;
   const page=destination(id);
   if(!page||link.templateButton&&!destinations.get(id).templateId){
    lost(id);
    delete next.navigation[key];
   }else if(typeof link==='string')next.navigation[key]=page;
   else next.navigation[key].page=page;
  }
  if(next.deviceLinks)next.deviceLinks=next.deviceLinks.map(link=>{
   if(!link)return null;
   const page=destinations.get(link.page);
   if(page?.devices?.some(item=>item.id===link.device))return {...link,page:page.id};
   lost(link.page);
   return null;
  });
 }
 return {missing,destination};
}

/** Remap palette references without importing unrelated colors or changing existing definitions. */
function copyPageColors(design,library,parts){
 const palette=[...ColorPalette.colors(library)];
 const names=new Set(palette.map(item=>item.name.trim().toLocaleLowerCase('nl')));
 const mapped=new Map();
 const color=id=>{
  if(!id)return id;
  if(mapped.has(id))return mapped.get(id);
  const original=ColorPalette.colors(design).find(item=>item.id===id);
  if(!original)return id;
  const same=palette.find(item=>item.id===id&&item.color.toUpperCase()===original.color.toUpperCase())||
   palette.find(item=>item.color.toUpperCase()===original.color.toUpperCase());
  if(same){mapped.set(id,same.id);return same.id;}
  const item={...original,id:palette.some(entry=>entry.id===id)?newStudioUuid():id};
  for(let n=2;names.has(item.name.trim().toLocaleLowerCase('nl'));n++){
   const suffix=' '+n;
   item.name=original.name.slice(0,40-suffix.length).trimEnd()+suffix;
  }
  names.add(item.name.trim().toLocaleLowerCase('nl'));
  palette.push(item);
  mapped.set(id,item.id);
  return item.id;
 };
 for(const [object,key] of ColorPalette.designFields(parts)){
  if(object[key+'Id'])object[key+'Id']=color(object[key+'Id']);
 }
 for(const module of parts.modules){
  for(const field of ['faceColors','faceColorsOn'])if(module[field])module[field]=module[field].map(color);
  for(const led of module.ledColors||[])for(const field of ['on','off','pulseColor'])if(led?.[field])led[field]=color(led[field]);
 }
 for(const template of parts.pageTemplates){
  for(const [key,value] of Object.entries(template.appearance||{}))if(key.endsWith('Id'))template.appearance[key]=color(value);
  for(const [key,id] of Object.entries(ColorPalette.templateColors[template.kind]||{})){
   if(template.appearance?.[key]||template.appearance?.[key+'Id'])continue;
   const source=ColorPalette.templateColor(design,id);
   if(source!==ColorPalette.templateColor(library,id))(template.appearance??={})[key]=source;
  }
 }
 if(palette.length!==ColorPalette.colors(library).length)library.palette=palette;
}

/** Include referenced images once, even when two installations assigned the same asset ID. */
function copyPageAssets(design,library,parts){
 const assets=[...(library.backgroundAssets||[])],ids=new Map();
 for(const id of BackgroundAssets.references(parts.screens,parts.modules)){
  const asset=design.backgroundAssets?.find(entry=>entry.id===id);
  if(!asset)throw Error('Ongeldige achtergrondbibliotheek.');
  const same=assets.find(entry=>entry.target===asset.target&&entry.format===asset.format&&entry.data===asset.data);
  if(same){ids.set(id,same.id);continue;}
  const copy={...asset,id:assets.some(entry=>entry.id===id)?newStudioUuid():id};
  assets.push(copy);
  ids.set(id,copy.id);
 }
 if(assets.length!==(library.backgroundAssets||[]).length)library.backgroundAssets=assets;
 for(const screen of parts.screens){
  if(screen.backgroundId)screen.backgroundId=ids.get(screen.backgroundId);
  for(const element of screen.elements)if(element.imageAssetId)element.imageAssetId=ids.get(element.imageAssetId);
 }
 for(const module of parts.modules)if(module.backgroundIds)module.backgroundIds=module.backgroundIds.map(id=>id?ids.get(id):id);
}

/** Clone just the selected layout and its transitively referenced screens into the target library. */
function copyPageParts(design,source,next,routes){
 const library={...state};
 const scope={...design,panels:[{...source,pages:[next]}]};
 const templateIds=DevicePages.templateIdsForPanel(scope,source.id);
 const templates=(design.pageTemplates||[]).filter(item=>templateIds.has(item.id));
 const screens=new Set(ButtonFaces.pageScreenIds(design,next,true).filter(Boolean));
 const modules=new Set([...next.modules,...Object.values(next.parkedModules||{})].filter(Boolean));
 for(const template of templates)if(DevicePages.designTemplate(template.kind)){
  if(template.screen)screens.add(template.screen);
  for(const id of template.modules)if(id)modules.add(id);
 }
 const include=buttons=>{for(const action of ButtonFaces.screenActions(buttons))screens.add(action.target);};
 for(const item of design.modules)if(modules.has(item.id))include(item);
 for(const id of screens)include(design.screens.find(item=>item.id===id)?.mainButtons);
 const parts=structuredClone({screens:design.screens.filter(item=>screens.has(item.id)),
  modules:design.modules.filter(item=>modules.has(item.id)),pageTemplates:templates});
 if(parts.screens.length!==screens.size||parts.modules.length!==modules.size||templates.length!==templateIds.size)
  throw Error('Ongeldige ontwerpbibliotheek.');
 const ids=items=>new Map(items.map(item=>[item.id,newStudioUuid()]));
 const screenIds=ids(parts.screens),moduleIds=ids(parts.modules);
 const pageIds=new Map(parts.pageTemplates.map(t=>[t.id,modulePageKinds.includes(t.kind)?newModuleSettingsId():newStudioUuid()]));
 const rewire=buttons=>{
  if(!buttons)return;
  ButtonFaces.remapScreenActions(buttons,screenIds);
  for(const side of [0,1])for(const gesture of DevicePages.navigationGestures){
   const id=ButtonFaces.pageTarget(ButtonFaces.action(buttons,side,gesture));
   if(!id)continue;
   const page=routes.destination(id);
   ButtonFaces.setAction(buttons,side,page?'page|'+page:'none',gesture);
  }
 };
 for(const item of parts.screens){
  item.id=screenIds.get(item.id);
  rewire(item.mainButtons);
 }
 for(const item of parts.modules){item.id=moduleIds.get(item.id);rewire(item);}
 const layout=item=>{
  if(item.screen)item.screen=screenIds.get(item.screen);
  item.modules=item.modules.map(id=>id?moduleIds.get(id):null);
  for(const [slot,id] of Object.entries(item.parkedModules||{}))item.parkedModules[slot]=moduleIds.get(id);
 };
 layout(next);
 for(const item of parts.pageTemplates){
  item.id=pageIds.get(item.id);
  if(DevicePages.designTemplate(item.kind))layout(item);
  if(item.kind==='list')item.detail=pageIds.get(item.detail);
 }
 if(next.templateId)next.templateId=pageIds.get(next.templateId);
 for(const link of Object.values(next.navigation||{}))if(link?.pin?.templateId)link.pin.templateId=pageIds.get(link.pin.templateId);
 DevicePages.normalizeTemplateNames({pageTemplates:parts.pageTemplates},{existing:state.pageTemplates||[]});
 if(design!==state){
  // A controller owns its custom icons. Never replace a missing one silently.
  const checkIcons=value=>{
   if(typeof value==='string'&&/^custom-[a-f0-9]{64}$/.test(value)&&!IconLibrary.get(value))throw Error('Onbekend icoon.');
   if(value&&typeof value==='object')for(const child of Object.values(value))checkIcons(child);
  };
  checkIcons(parts);
  checkIcons(next);
  // Include embedded appearances in resource remapping without adding them to the library.
  const defaults=[next,...parts.pageTemplates].map(item=>item.defaultButton).filter(Boolean);
  const resources={...parts,modules:[...parts.modules,...defaults]};
  copyPageColors(design,library,resources);
  copyPageAssets(design,library,resources);
 }
 for(const [field,items] of Object.entries(parts))if(items.length)library[field]=[...(state[field]||[]),...items];
 if(['screens','modules','pageTemplates','backgroundAssets'].some(field=>library[field]?.length>100))
  throw Error('Ongeldige ontwerpbibliotheek.');
 ColorPalette.validate(library);
 return library;
}

/** Copy module settings even on the same panel. Keep ordinary same-panel design links intact. */
function preparePageCopy(design,source,original,target){
 if(!source.pages.includes(original)||target.pages.length>=15)throw Error('Gebruik één tot vijftien pagina’s per paneel.');
 const next=structuredClone(original);
 next.id=newStudioUuid();
 delete next.canvasPosition;
 if(DevicePages.pageKind(design,original)==='fixed'){
  const template=DevicePages.resolve(design,original.templateId);
  if(template?.defaultButton)next.defaultButton=structuredClone(template.defaultButton);
  delete next.templateId;
 }
 const routes=copyPageRoutes(source,original,target,next,design);
 let library=state;
 if(source!==target){
  const template=DevicePages.resolve(design,next.templateId);
  if(template?.kind==='switch'&&!DevicePages.switchFits(template,target))throw Error(DevicePages.SWITCH_COUNT);
  if(!template){
   const slots=target.barSlots||Array.from({length:target.count},(_,i)=>i+1);
   DisplayModel.syncPanelBars({count:source.count,barSlots:source.barSlots,pages:[next]},slots);
  }
  library=copyPageParts(design,source,next,routes);
 }else{
  const module=DevicePages.resolve(design,next.templateId);
  if(module&&modulePageKinds.includes(module.kind)){
   const copy=copyModuleSettings(module,state.pageTemplates);
   next.templateId=copy.id;
   library={...state,pageTemplates:[...state.pageTemplates,copy]};
  }
 }
 const pages=[...target.pages,next];
 const error=panelPagesError(target,{...target,pages},library);
 if(error)throw Error(error);
 return {library,next,pages,missing:[...routes.missing]};
}

/** Render with the source panel's library without switching the active editor. */
function copyPagePreview(entry,pg){
 if(entry.remote)return withWorkspaceDesign(entry.remote,entry.target,p=>deviceHTML(p,pg,true,false));
 const previous={state,panelId,configuration,catalog};
 try{
  state=entry.design;
  panelId=entry.panel.id;
  if(entry.local)({configuration,catalog}=entry.local);
  return deviceHTML(entry.panel,pg,true,false);
 }finally{({state,panelId,configuration,catalog}=previous);}
}

/** Include the open draft first and deduplicate local and shared controller listings. */
function copyPageSources(target){
 const local=sharedPanelEditor?.local;
 const seen=new Set(),entries=[];
 const include=(id,entry)=>{
  const key=id.replace(/^btn_/,'');
  if(seen.has(key))return;
  seen.add(key);
  entries.push(entry);
 };
 include(target.id,{panel:target,design:state});
 for(const panel of state.panels)include(panel.id,{panel,design:state});
 for(const panel of local?.state.panels||[])include(panel.id,{panel,design:local.state,local});
 for(const target of sharedPanelIndex||[])include(target.id,{target});
 return entries;
}

/** Obtain the same owner-validated snapshot as the shared panel editor. */
async function loadCopyPageSource(entry,environment){
 if(entry.panel)return entry;
 const remote=await readSharedPanel(environment,entry.target);
 const panel=sharedPanelDesign(remote.snapshot,entry.target);
 return {...entry,remote,panel,design:remote.snapshot.state};
}

/** Show only visible desktop previews and release their DOM as the grid scrolls. */
function observePageCopies(list,draw){
 const observer=new IntersectionObserver(items=>{
  for(const item of items){
   const box=item.target;
   if(!item.isIntersecting){box.replaceChildren();continue;}
   if(!box.isConnected||box.childElementCount)continue;
   try{box.innerHTML=draw(box.closest('button'));}
   catch{box.textContent=studioT('Geen voorbeeld');}
  }
 },{root:list,rootMargin:'120px'});
 return observer;
}

/** Present the panel groups and a single naming step. No design is written on selection. */
async function openPageCopy(target){
 if(target.pages.length>=15)return;
 const environment=workspaceEnvironment(),visual=environment==='desktop';
 const title=studioT('Bestaande pagina kopiëren');
 modal(title,target.name,`<form id="copy-page-form">
  <input type="search" aria-label="${studioT('Zoeken')}" placeholder="${studioT('Zoeken')}…" autocomplete="off">
  <div class="copy-page-list ${visual?'visual':''}"></div>
  <div data-copy-empty hidden>${studioT('Geen resultaten')}</div>
  <div class="copy-page-footer">
   <label class="field"><span>${studioT('Paginanaam')}</span><input name="name" required maxlength="80" disabled></label>
   <button type="submit" class="primary" disabled>${studioT('Pagina toevoegen')}</button>
  </div><div role="status" hidden></div></form>`);
 const form=$('#copy-page-form'),dialog=$('#modal'),list=form.querySelector('.copy-page-list');
 const search=form.querySelector('[type=search]'),name=form.elements.namedItem('name');
 const submit=form.querySelector('[type=submit]'),message=form.querySelector('[role=status]');
 const empty=form.querySelector('[data-copy-empty]');
 const current=()=>dialog.open&&form.isConnected&&panel()===target&&view==='config';
 const choices=new WeakMap();
 const previews=visual?observePageCopies(list,button=>{
  const {source,id}=choices.get(button);
  return copyPagePreview(source,source.panel.pages.find(item=>item.id===id));
 }):null;
 let active,prepared;
 const report=text=>{message.hidden=!text;message.textContent=text;};
 const filter=()=>{
  const text=search.value.trim().toLocaleLowerCase();
  for(const group of list.children){
   for(const button of group.querySelectorAll('.copy-page-grid>button'))button.hidden=!button.dataset.match.includes(text);
   group.hidden=!group.querySelector('.copy-page-grid>button:not([hidden]),[role=status]');
  }
  if(active?.hidden){
   active.setAttribute('aria-pressed','false');
   active=prepared=null;
   name.disabled=submit.disabled=true;
   name.value='';
   report('');
  }
  empty.hidden=!!list.querySelector('section:not([hidden])');
 };
 search.oninput=filter;
 search.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
 dialog.addEventListener('close',()=>{
  previews?.disconnect();
  form.remove();
  if(view==='config'&&panel()===target&&!editor)render();
 },{once:true});
 list.onclick=async event=>{
  const button=event.target.closest('button');
  if(!button||!choices.has(button))return;
  active?.setAttribute('aria-pressed','false');
  active=button;
  active.setAttribute('aria-pressed','true');
  name.disabled=submit.disabled=true;
  name.value='';
  prepared=null;
  report('');
  try{
   const {source,id,revision}=choices.get(button);
   const full=await loadCopyPageSource(source,environment);
   if(!current()||active!==button)return;
   const original=full.panel.pages.find(item=>item.id===id);
   if(!original||revision!==full.remote?.snapshot.revision)throw Error('Dit paneelontwerp is intussen elders opgeslagen.');
   const copy=preparePageCopy(full.design,full.panel,original,target);
   prepared={...copy,revision:designRevision};
   const suffix=' · '+studioT('Kopie');
   const used=new Set(target.pages.map(pg=>DevicePages.templateNameKey(pg.name)));
   const suggested=used.has(DevicePages.templateNameKey(original.name))?
    original.name.slice(0,80-suffix.length).trimEnd()+suffix:original.name;
   name.value=DevicePages.uniqueTemplateName(suggested,used);
   name.disabled=submit.disabled=false;
   if(copy.missing.length)report(studioT('Niet gekoppeld op dit paneel: ⟦0⟧',{0:copy.missing.join(', ')}));
   name.focus({preventScroll:true});
   name.select();
  }catch(error){if(current()&&active===button)report(studioError(error.message));}
 };
 form.onsubmit=event=>{
  event.preventDefault();
  if(!current()||!prepared||submit.disabled)return;
  if(designRevision!==prepared.revision)return report(studioT('Dit paneelontwerp is intussen elders opgeslagen.'));
  const label=name.value.trim();
  if(!label)return report(studioT('Geef elke pagina een naam.'));
  const {next,pages,library}=prepared;
  next.name=label;
  const error=panelPagesError(target,{...target,pages},library);
  if(error)return report(studioError(error));
  submit.disabled=true;
  rememberPanelChange(library===state?'pages':'page-copy');
  for(const field of pageCopyFields)if(library[field]!==state[field])state[field]=library[field];
  target.pages=pages;
  editor=null;
  panelDesign={mode:'edit',slot:-1};
  dialog.close();
  mark();
  selectPage(next.id);
 };
 search.focus();
 if(!sharedPanelIndex)await refreshSharedPanelIndex(environment);
 for(const entry of copyPageSources(target)){
  if(!current())return;
  const group=document.createElement('section');
  const label=entry.panel?.name||entry.target.name;
  group.innerHTML=`<h3>${esc(label)}</h3><div role="status">${studioT('Zoeken…')}</div>`;
  list.append(group);
  try{
   const source=await loadCopyPageSource(entry,environment);
   if(!current())return;
   const grid=document.createElement('div');
   grid.className='copy-page-grid';
   for(const pg of source.panel.pages){
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-pressed','false');
    button.dataset.match=(label+' '+pg.name).toLocaleLowerCase();
    button.innerHTML=(visual?'<div class="copy-page-image" inert aria-hidden="true"></div>':'')+`<span>${esc(pg.name)}</span>`;
    choices.set(button,{source:visual?source:entry,id:pg.id,revision:source.remote?.snapshot.revision});
    grid.append(button);
    if(visual)previews.observe(button.firstElementChild);
   }
   group.lastElementChild.replaceWith(grid);
  }catch{group.lastElementChild.textContent=studioT('Het ontwerp van dit paneel kon niet worden geopend.');}
  filter();
 }
}
