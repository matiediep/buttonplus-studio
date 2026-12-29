/* Copy a page and its descendants into the current panel draft without editing its source. */
'use strict';
const pageCopyFields=['screens','modules','pageTemplates','palette','backgroundAssets'];

// A switch target and an ordinary page target use the same panel-local IDs.
function copyActionPage(action){
 return action?.startsWith('switch|')?action.slice(7):ButtonFaces.pageTarget(action);
}

/** Collect all outgoing links, including gestures on alternate screens and parked bars. */
function copyPageLinks(design,pg){
 const links=new Set();
 for(const key of Object.keys(pg.navigation||{}))links.add(DevicePages.navigationEntry(pg,key).page);
 for(const link of pg.deviceLinks||[])if(link)links.add(link.page);
 const screens=new Set();
 const read=buttons=>{
  if(!buttons)return;
  for(const action of ButtonFaces.screenActions(buttons))screens.add(action.target);
  for(const side of [0,1])for(const gesture of DevicePages.navigationGestures){
   const id=copyActionPage(ButtonFaces.action(buttons,side,gesture));
   if(id)links.add(id);
  }
 };
 const template=DevicePages.resolve(design,pg.templateId);
 for(const layout of [pg,template]){
  if(!layout)continue;
  if(layout.screen)screens.add(layout.screen);
  for(const id of layout.mainSheets||[])screens.add(id);
  for(const id of [...(layout.modules||[]),...Object.values(layout.parkedModules||{})]){
   if(id)read(design.modules.find(item=>item.id===id));
  }
 }
 for(const id of screens)read(design.screens.find(item=>item.id===id)?.mainButtons);
 return links;
}

/** Find the path from Home before descending, so a link back cannot import siblings. */
function copyPageRoutes(design,source,original,target){
 const home=DevicePages.startPage(source,design);
 const byId=new Map(source.pages.map(pg=>[pg.id,pg]));
 const links=new Map();
 const outgoing=pg=>{
  if(!links.has(pg)){
   const children=copyPageLinks(design,pg);
   for(const sheet of source.pages)if(sheet.buttonSheetOf===pg.id)children.add(sheet.id);
   links.set(pg,children);
  }
  return links.get(pg);
 };
 const parents=new Map();
 if(home)parents.set(home,null);
 for(const pg of parents.keys()){
  if(parents.has(original))break;
  for(const id of outgoing(pg)){
   const child=byId.get(id);
   if(child&&!parents.has(child))parents.set(child,pg);
  }
 }
 const ancestors=new Set();
 for(let pg=parents.get(original)||home;pg&&pg!==original;pg=parents.get(pg))ancestors.add(pg.id);
 const origin=DevicePages.navigable(state,target).find(pg=>typeof pageId!=='undefined'&&pg.id===pageId&&pg!==original)
  ||DevicePages.startPage(target,state);
 const copies=new Map([[original.id,structuredClone(original)]]);
 const incoming=new Map();
 for(const [id,copy] of copies){
  if(target.pages.length+copies.size>DevicePages.MAX_PAGES)throw Error('Gebruik 1 tot 64 pagina’s per paneel.');
  copy.id=newStudioUuid();
  delete copy.canvasPosition;
  for(const child of outgoing(byId.get(id))){
   if(copies.has(child)||ancestors.has(child))continue;
   if(!byId.has(child))throw Error('Kies een actieve bestemmingspagina op hetzelfde paneel.');
   incoming.set(child,copy.id);
   copies.set(child,structuredClone(byId.get(child)));
  }
 }
 const destination=id=>copies.get(id)?.id||origin?.id;
 for(const [id,copy] of copies){
  if(copy.buttonSheetOf)copy.buttonSheetOf=destination(copy.buttonSheetOf);
  if(copy.returnPage)copy.returnPage=copies.get(copy.returnPage)?.id||incoming.get(id)||origin?.id;
  for(const [key,link] of Object.entries(copy.navigation||{})){
   if(typeof link==='string')copy.navigation[key]=destination(link);
   else{
    if(!copies.has(link.page)&&!origin?.templateId)delete link.templateButton;
    link.page=destination(link.page);
   }
  }
  for(const link of copy.deviceLinks||[])if(link)link.page=destination(link.page);
 }
 return {copies:[...copies.values()],destination};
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
  for(const field of ['faceColors','faceColorsOn','facePulseColors'])if(module[field])module[field]=module[field].map(color);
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

/** Clone each referenced design once per copy, preserving sharing inside the new pages. */
function copyPageParts(design,source,routes){
 const {copies}=routes;
 const library={...state};
 const scope={...design,panels:[{...source,pages:copies}]};
 const templateIds=DevicePages.templateIdsForPanel(scope,source.id);
 const templates=(design.pageTemplates||[]).filter(item=>templateIds.has(item.id));
 const screens=new Set(copies.flatMap(pg=>[pg.screen,...(pg.mainSheets||[])]).filter(Boolean));
 const modules=new Set(copies.flatMap(pg=>[...pg.modules,...Object.values(pg.parkedModules||{})]).filter(Boolean));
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
   const action=ButtonFaces.action(buttons,side,gesture);
   const id=copyActionPage(action);
   if(!id)continue;
   const page=routes.destination(id);
   ButtonFaces.setAction(buttons,side,action.slice(0,action.indexOf('|')+1)+page,gesture);
  }
 };
 for(const item of parts.screens){
  item.id=screenIds.get(item.id);
  rewire(item.mainButtons);
 }
 for(const item of parts.modules){item.id=moduleIds.get(item.id);rewire(item);}
 const layout=item=>{
  if(item.screen)item.screen=screenIds.get(item.screen);
  if(item.mainSheets)item.mainSheets=item.mainSheets.map(id=>screenIds.get(id));
  item.modules=item.modules.map(id=>id?moduleIds.get(id):null);
  for(const [slot,id] of Object.entries(item.parkedModules||{}))item.parkedModules[slot]=moduleIds.get(id);
 };

 for(const item of parts.pageTemplates){
  item.id=pageIds.get(item.id);
  if(DevicePages.designTemplate(item.kind))layout(item);
  if(item.kind==='list')item.detail=pageIds.get(item.detail);
 }
 for(const next of copies){
  layout(next);
  if(next.templateId)next.templateId=pageIds.get(next.templateId);
  for(const link of Object.values(next.navigation||{}))if(link?.pin?.templateId)link.pin.templateId=pageIds.get(link.pin.templateId);
 }
 DevicePages.normalizeTemplateNames({pageTemplates:parts.pageTemplates},{existing:state.pageTemplates||[]});
 if(design!==state){
  // A controller owns its custom icons. Never replace a missing one silently.
  const checkIcons=value=>{
   if(typeof value==='string'&&/^custom-[a-f0-9]{64}$/.test(value)&&!IconLibrary.get(value))throw Error('Onbekend icoon.');
   if(value&&typeof value==='object')for(const child of Object.values(value))checkIcons(child);
  };
  checkIcons(parts);
  checkIcons(copies);
  // Include embedded appearances in resource remapping without adding them to the library.
  const defaults=[...copies,...parts.pageTemplates].map(item=>item.defaultButton).filter(Boolean);
  const resources={...parts,panels:[{pages:copies}],modules:[...parts.modules,...defaults]};
  copyPageColors(design,library,resources);
  copyPageAssets(design,library,resources);
 }
 for(const [field,items] of Object.entries(parts))if(items.length)library[field]=[...(state[field]||[]),...items];
 if(['screens','modules','pageTemplates','backgroundAssets'].some(field=>library[field]?.length>100))
  throw Error('Ongeldige ontwerpbibliotheek.');
 ColorPalette.validate(library);
 return library;
}

/** Prepare the entire subtree as one validated draft change. */
function preparePageCopy(design,source,original,target){
 if(!source.pages.includes(original)||target.pages.length>=DevicePages.MAX_PAGES)throw Error('Gebruik 1 tot 64 pagina’s per paneel.');
 const routes=copyPageRoutes(design,source,original,target);
 const {copies}=routes;
 const used=new Set(target.pages.map(pg=>DevicePages.templateNameKey(pg.name)));
 // A legacy shortcut needs its destination template to render the button face.
 const shortcuts=new Set(copies.flatMap(pg=>Object.values(pg.navigation||{}).filter(link=>link?.templateButton).map(link=>link.page)));
 const suffix=' · '+studioT('Kopie');
 for(const next of copies){
  const suggested=used.has(DevicePages.templateNameKey(next.name))?
   next.name.slice(0,80-suffix.length).trimEnd()+suffix:next.name;
  next.name=DevicePages.uniqueTemplateName(suggested,used);
  used.add(DevicePages.templateNameKey(next.name));
  const template=DevicePages.resolve(design,next.templateId);
  if(template?.kind==='fixed'){
   // Resolve local button overrides before detaching an old fixed layout for inline editing.
   const [placed]=DevicePages.applyFixed(design,{...source,pages:[next]}).pages;
   next.screen=placed.screen;
   next.modules=placed.modules;
   if(!shortcuts.has(next.id)){
    if(!next.defaultButton&&template.defaultButton)next.defaultButton=structuredClone(template.defaultButton);
    delete next.templateId;
   }
  }
  if(source===target)continue;
  if(template?.kind==='switch'&&!DevicePages.switchFits(template,target))throw Error(DevicePages.SWITCH_COUNT);
  if(!template||template.kind==='fixed'){
   const slots=target.barSlots||Array.from({length:target.count},(_,i)=>i+1);
   DisplayModel.syncPanelBars({count:source.count,barSlots:source.barSlots,pages:[next]},slots);
  }
 }
 const library=copyPageParts(design,source,routes);
 const pages=[...target.pages,...copies];
 const error=panelPagesError(target,{...target,pages},library);
 if(error)throw Error(error);
 return {library,next:copies[0],pages};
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

/** Present unplaced screens and bars as ordinary layouts without storing a temporary panel. */
function earlierPageSource(target){
 const items=PageOwnership.earlier(state);
 if(!items.length)return;
 const records=new Map();
 const pages=items.map(({key,item})=>{
  const pg={id:newStudioUuid(),name:item.name,enabled:true,screen:null,modules:Array(target.count).fill(null)};
  if(key==='screens')pg.screen=item.id;
  else if(key==='modules'){
   if(target.count)pg.modules[0]=item.id;
   else pg.parkedModules={1:item.id};
  }else{
   pg.templateId=item.id;
   if(DevicePages.designTemplate(item.kind)){
    pg.screen=item.screen;
    pg.modules=item.modules.slice();
   }
  }
  records.set(pg.id,{key,item});
  return pg;
 });
 return {design:state,records,panel:{...target,name:studioT('Eerdere ontwerpen'),pages}};
}

/** Prepare an unplaced template using the same source inspector as a built-in module. */
function earlierModuleDraft(item,target){
 const template=copyModuleSettings(item,state.pageTemplates||[]);
 const used=new Set(target.pages.map(pg=>DevicePages.templateNameKey(pg.name)));
 const next=newTemplatePage(template,null,DevicePages.uniqueTemplateName(item.name,used));
 if(!moduleSourceKinds.includes(item.kind)&&item.kind!=='incidents')
  next.returnPage=DevicePages.navigable(state,target).find(pg=>pg===page())?.id||DevicePages.startPage(target,state)?.id;
 const extra=[];
 if(item.kind==='list'){
  const detail=DevicePages.resolve(state,item.detail);
  const local=copyModuleSettings(detail,[...state.pageTemplates,template]);
  template.detail=local.id;
  extra.push(local);
 }
 return {template,page:next,extra};
}

/** Present the panel groups and a single naming step. No design is written on selection. */
async function openPageCopy(target){
 if(target.pages.length>=DevicePages.MAX_PAGES)return;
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
   const record=full.records?.get(id);
   if(record?.key==='pageTemplates'&&!DevicePages.designTemplate(record.item.kind)){
    if(record.item.kind==='pin')return report(studioT('Kies dit PIN-scherm bij Pincode vragen op een paginakoppeling.'));
    const draft=earlierModuleDraft(record.item,target);
    prepared={draft,revision:designRevision};
    name.value=draft.page.name;
    name.disabled=submit.disabled=false;
    report(studioT('Stel de apparaten of bronnen van de kopie in na het toevoegen.'));
    name.focus({preventScroll:true});
    name.select();
    return;
   }
   const from=record?{...target,pages:[...target.pages,original]}:full.panel;
   const copy=preparePageCopy(full.design,from,original,target);
   prepared={...copy,revision:designRevision};
   name.value=copy.next.name;
   name.disabled=submit.disabled=false;
   const added=copy.pages.slice(target.pages.length+1);
   if(added.length)report(studioT('Inclusief onderliggende pagina’s: ⟦0⟧',{0:added.map(pg=>pg.name).join(', ')}));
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
  if(prepared.draft){
   prepared.draft.page.name=label;
   editor=null;
   panelDesign={mode:'module',slot:-1,moduleTab:'source',draft:prepared.draft};
   dialog.close();
   return;
  }
  const {next,pages,library}=prepared;
  next.name=label;
  const error=panelPagesError(target,{...target,pages},library);
  if(error)return report(studioError(error));
  submit.disabled=true;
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
 const entries=copyPageSources(target);
 const earlier=earlierPageSource(target);
 if(earlier)entries.splice(1,0,earlier);
 for(const entry of entries){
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
    if(pg.buttonSheetOf)continue;
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-pressed','false');
    const record=source.records?.get(pg.id);
    const kind=record?.key==='screens'?'Hoofdscherm':record?.key==='modules'?'Knoppenbalk':pageTemplateTitles[record?.item.kind];
    const caption=record?pg.name+' · '+studioT(kind||'Pagina'):pg.name;
    button.dataset.match=(label+' '+caption).toLocaleLowerCase();
    button.innerHTML=(visual?'<div class="copy-page-image" inert aria-hidden="true"></div>':'')+`<span>${esc(caption)}</span>`;
    choices.set(button,{source:visual?source:entry,id:pg.id,revision:source.remote?.snapshot.revision});
    grid.append(button);
    if(visual)previews.observe(button.firstElementChild);
   }
   group.lastElementChild.replaceWith(grid);
  }catch{group.lastElementChild.textContent=studioT('Het ontwerp van dit paneel kon niet worden geopend.');}
  filter();
 }
}
