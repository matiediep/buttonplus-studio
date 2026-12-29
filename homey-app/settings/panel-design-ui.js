/* Panel designer and navigation between pages. */

/** Assign an optional PIN template to the selected button's destination. */
function applyLinkPin(pg,button,templateId){
 const link=DevicePages.navigationEntry(pg,button);
 if(!link)return false;
 const existing=templateId&&DevicePages.resolve(state,templateId);
 const create=templateId&&!existing&&templateId===panelPinId(panel());
 if(templateId&&!create&&existing?.kind!=='pin')return false;
 const template=create&&panelPinTemplate(panel());
 if(create&&!panelPinTemplateFits(template)){
  toast(studioT('Geen ruimte voor een nieuw PIN-scherm. Verwijder eerst een ongebruikt sjabloon.'));
  return false;
 }
 const {pin,...route}=link;
 if(create)(state.pageTemplates??=[]).push(template);
 pg.navigation[button]=templateId?{...route,pin:{...pin,templateId}}:route;
 return true;
}

/** Edits or removes a direct navigation link through the existing save route. */
function updatePanelLink(page,button,gesture){
 if(gesture&&!DevicePages.navigationGestures.includes(gesture))return;
 const link=DevicePages.navigationEntry(page,button);
 if(!link||gesture&&link.templateButton)return;
 const reset=gesture?undefined:prepareShortcutReset(panel(),page,button,link);
 if(reset===false)return;
 if(gesture){
  page.navigation[button]={...link,gesture};
 }else{
  const local=link.localButton;
  if(reset)reset();
  delete page.navigation[button];
  if(local&&page.templateId)page.modules=DevicePages.applyFixed(state,panel()).pages.find(q=>q.id===page.id).modules;
  if(!Object.keys(page.navigation).length)delete page.navigation;
 }
 mark();
 render();
}

/** Release a local button. Fixed menus return to their base bar after the last local link. */
function prepareShortcutReset(p,from,button,link){
 if(!link.localButton&&(link.templateButton||link.gesture!=='click'))return;
 if(from.templateId)return prepareFixedButtonReset(p,from,button);
 return prepareShortcutCopy(p,from,button);
}

/**
 * Clear the inherited face as well as a visible local copy. Otherwise applying
 * the fixed template after the last local link restores the original icon.
 */
function prepareFixedButtonReset(p,pg,button){
 const template=DevicePages.resolve(state,pg.templateId);
 const keys=DevicePages.navigationKeys(p),index=keys.indexOf(Number(button));
 if(template?.kind!=='fixed'||index<2||pg.deviceLinks?.[button-1])return;
 const slot=(index-2)>>1,side=index%2;
 const base={...pg,modules:[...template.modules],navigation:undefined};
 const modules=[...state.modules];
 let change;
 const original=moduleBy(template.modules[slot]);
 if(original&&(!DevicePages.shortcutSlot(state,p,base,button)||original.backgroundIds?.[side]||
    Object.values(original.ledColors?.[side]||{}).some(Boolean))&&!original.nativeViews?.[side]&&
    !ButtonFaces.measurement(original,side)&&DevicePages.navigationGestures.every(g=>ButtonFaces.action(original,side,g)==='none')){
  const bar=writablePageBar(p,base,slot,modules);
  if(!original.buttonLayouts?.some(Boolean))bar.topLabels=DisplayModel.topLabels(original);
  resetModuleSide(bar,side);
  if(bar.id!==original.id)change=pageTemplateDraft(pg,template,withPanelPart(template,slot,bar.id));
 }
 // A local neighbour keeps its entire bar mounted even after this link disappears.
 const local={...pg,modules:[...pg.modules]};
 if(pg.navigation?.[keys[index^1]]?.localButton&&local.modules[slot]!==template.modules[slot]){
  resetModuleSide(writablePageBar(p,local,slot,modules),side);
 }else local.modules[slot]=base.modules[slot];
 if(change?.pageTemplates.length>100){toast(studioT('Ongeldige paginasjablonen.'));return false;}
 if(modules.length>100){toast(studioT('Ongeldige ontwerpbibliotheek.'));return false;}
 return ()=>{
  state.modules=modules;
  if(change){
   state.pageTemplates=change.pageTemplates;
   pg.templateId=change.item.id;
  }
  pg.modules=local.modules;
 };
}

/** Stage a one-sided change, isolating bars reused by another page or template. */
function prepareShortcutCopy(p,from,button,to,template){
 const keys=DevicePages.navigationKeys(p);
 const index=keys.indexOf(Number(button));
 if(index<2||DevicePages.pageKind(state,from)!=='fixed'||from.deviceLinks?.[button-1])return;
 const slot=(index-2)>>1,side=index%2,original=moduleBy(from.modules[slot]??DevicePages.resolve(state,from.templateId)?.modules?.[slot]);
 if(!to&&!original)return;
 const copied=DevicePages.navigationEntry(from,button)?.localButton;
 if(original&&(to||!copied)&&(original.nativeViews?.[side]||ButtonFaces.measurement(original,side)||
    ButtonFaces.action(original,side)!=='none'))return;
 return stagePanelButton(p,from,slot,side,original,to,template);
}

/** Prepare a local bar for a one-sided change without mutating any shared design. */
function stagePanelButton(p,from,slot,side,original,to,template){
 const shared=original&&(state.panels.some(panel=>panel.pages.some(pg=>
  pg.modules.some((id,i)=>id===original.id&&(panel!==p||pg.id!==from.id||slot!==i))||Object.values(pg.parkedModules||{}).includes(original.id)))||
  state.pageTemplates?.some(t=>t.modules?.includes(original.id)));
 const append=!original||shared;
 if(append&&state.modules.length>=100){toast(studioT('Ongeldige ontwerpbibliotheek.'));return false;}
 const item=original?structuredClone(original):{name:from.name.slice(0,50),left:'',right:'',actions:['none','none'],topLabels:['','']};
 if(append)item.id=newStudioUuid();
 // A legacy bar can display a single label on both keys until the first individual layout.
 if(original&&!original.buttonLayouts?.some(Boolean))item.topLabels=DisplayModel.topLabels(original);
 if(to){
  const draft=defaultButtonDraft(to,template);
  // A replacement without a light must not keep the previous destination's rules.
  if(!draft.ledColors&&original?.ledColors?.[side]&&DevicePages.navigationEntry(from,DevicePages.navigationKeys(p)[2+slot*2+side])?.localButton)
   draft.ledColors=[null,null];
  copyButtonFields(draft,0,item,side,true);
 }else resetModuleSide(item,side);
 return ()=>{
  if(append)state.modules=[...state.modules,item];
  else state.modules=state.modules.map(module=>module===original?item:module);
  from.modules[slot]=item.id;
 };
}

/** Connect a key and apply its initial appearance in the same step. */
function linkPanelButton(source,destination){
 const p=panel();
 const from=p.pages.find(item=>item.id===source?.page);
 const to=p.pages.find(item=>item.id===destination&&item.enabled);
 if(!DevicePages.canConnect(state,from,to))return false;
 const targetTemplate=DevicePages.resolve(state,to.templateId);
 const shortcut=targetTemplate&&DevicePages.shortcutSlot(state,p,from,source.button);
 const previous=DevicePages.navigationEntry(from,source.button);
 if(!shortcut&&!DevicePages.designTemplate(DevicePages.pageKind(state,from))&&(!previous||previous.templateButton))return false;
 const gesture=previous?.templateButton||shortcut&&from.templateId?'click':previous?.gesture??source.gesture??'click';
 // Refresh a legacy link without a local face, but keep a previously edited local copy.
 const refresh=previous?.page!==to.id||!previous.localButton&&!previous.templateButton;
 const appearance=(gesture==='click'||shortcut)&&refresh?prepareShortcutCopy(p,from,source.button,to,targetTemplate):undefined;
 if(appearance===false)return false;
 if(appearance)appearance();
 (from.navigation??={})[source.button]={page:to.id,gesture,...(previous?.pin&&!DevicePages.isSwitch(state,to)?{pin:previous.pin}:{}),...(appearance||previous?.page===to.id&&previous.localButton?{localButton:true}:shortcut&&gesture==='click'?{templateButton:true}:{})};
 mark();
 render();
 return true;
}

/** Show the effective start page, including the first eligible page on a new panel. */
function panelStartPageField(p){
 const current=DevicePages.startPage(p,state)?.id;
 const choices=DevicePages.navigable(state,p).map(pg=>actionOption(pg.id,pg.name,current));
 return `<label class="field"><span>${studioT('Startpagina')}</span>
  <select data-compose-start-page>${choices.join('')}</select></label>`;
}

/** Keep the current editor open and reset only the panel overview's preview history. */
function choosePanelStartPage(p,id){
 if(!p||DevicePages.startPage(p,state)?.id===id||!DevicePages.navigable(state,p).some(pg=>pg.id===id))return;
 p.startPageId=id;
 const picker=$('[data-compose-page]');
 if(picker){
  const reached=reachableDesignPages(p);
  for(const option of picker.options){
   const pg=p.pages.find(item=>item.id===option.value);
   if(pg)option.textContent=designPageLabel(pg,reached);
  }
 }
 panelPreviewPages.delete(p.id);
 resetPreviewHistory(p,true);
 mark();
}

document.addEventListener('click',event=>{
 // The editable screen handles its own clicks. Only the housing returns to Actions.
 if(event.target.closest('.compose-free-key')&&!event.target.closest('.mini-screen')){
  return leavePanelEditor(()=>inspectDesignKey(panelDesign.slot));
 }
});

// The workspace keeps presentation state only. The selected panel and page remain Studio's.
let panelDesign={mode:'edit',slot:-1};

/** Keep a rollback point for this panel and shared designs until Studio accepts a save. */
let panelSession=null;
function trackPanelSession(){
 if(view!=='config'){panelSession=null;return;}
 if(panelSession?.id===panelId)return;
 panelSession={id:panelId,baseline:structuredClone(state),revision:lastSavedRevision};
 // Stage older per-button differences after the discard point, never in the applied design.
 let updated=panel()&&DevicePages.syncCarNames(state,panel());
 for(const pg of panel()?.pages||[]){
  if(pg.devices?.length&&DevicePages.pageKind(state,pg)==='cover'&&retainCoverActions(pg.devices,pg.deviceGroups,pg))updated=true;
 }
 if(updated)mark();
}

/** Count staged changes and the open editor once, independently of placement status. */
function panelChangeCount(){
 if(!panelSession||view!=='config')return 0;
 const source=$('#app [data-compose-devices]');
 const name=$('#app [data-compose-title]');
 const label=(panelDesign.mode==='page-settings'||panelDesign.sheetKeyPage)&&$('#app [data-sheet-label]');
 const renaming=name&&name.value.trim()!==name.defaultValue||label&&label.value.trim()!==label.defaultValue;
 return Math.max(0,designRevision-lastSavedRevision)+Number(Boolean(
  renaming||inlineDesignChanged()||panelDesign.draft||panelDesign.pending||source?.sourceChanged?.()));
}

/** Only a successfully written snapshot becomes the new discard point. */
function acceptPanelSnapshot(snapshot,revision){
 if(!panelSession||!snapshot.panels.some(p=>p.id===panelSession.id)||revision<panelSession.revision)return;
 panelSession.baseline=snapshot;
 panelSession.revision=revision;
}

/** Drop all edits to layouts and shared parts, leaving live controller metadata alone. */
function discardPanelSession(){
 state=panelSession.baseline;
 designRevision=lastSavedRevision;
 editor=null;
 panelDesign={mode:'edit',slot:-1};
 resetPreviewHistory(panel(),false);
 panelPreviewPages.delete(panelId);
 panelSession=null;
}

/** Transfer a valid inline draft to the in-memory design before switching context. */
async function stagePanelFields(keepEditor=false){
 const host=$('#app [data-compose-devices]');
 const form=(panelDesign.draft||host?.sourceChanged?.())?host?.querySelector('form'):
  panelDesign.pending?$('#app [data-compose-options]'):null;
 if(panelDesign.draft&&!form?.stagePanel)return false;
 if(form){
  if(!form.reportValidity())return false;
  if(host)host.staging=true;
  try{if(!await form.stagePanel())return false;}
  finally{if(host)host.staging=false;}
  delete panelDesign.pending;
  panelDesign={...panelDesign};
  render();
 }
 if(editor?.inlineKey){
  if(inlineDesignChanged()){
   if(!applyDesignEditor())return false;
   persist();
   if(keepEditor){
    editor.item=structuredClone(editor.item);
    editor.original=JSON.stringify(editor.item);
    editor.objectCopies=[];
    editor.isNew=false;
    editor.placement.previous=editor.item.id;
   }
  }
  if(!keepEditor)editor=null;
 }
 return true;
}

/** Ask once at the panel boundary. Cancel and Escape preserve even incomplete fields. */
function confirmPanelExit(button){
 const dialog=document.createElement('dialog');
 dialog.className='panel-exit';
 dialog.setAttribute('aria-labelledby','panel-exit-title');
 dialog.innerHTML=`<div class="modalhead"><h2 id="panel-exit-title">${studioT('Paneelontwerp verlaten?')}</h2></div>
  <div class="modalbody">${esc(studioT('Wil je de wijzigingen aan ⟦0⟧ opslaan?',{0:panel().name}))}</div>
  <form method="dialog" class="modalfoot">
   <button value="cancel" autofocus>${studioT('Verder bewerken')}</button>
   <button value="discard" class="danger">${studioT('Verwerpen')}</button>
   <button value="save" class="primary">${studioT('Opslaan')}</button>
  </form>`;
 const session=panelSession;
 dialog.onclose=async()=>{
  dialog.remove();
  if(session!==panelSession)return;
  if(dialog.returnValue==='discard')discardPanelSession();
  else if(dialog.returnValue==='save'){
   if(!await stagePanelFields(true)||!await savePanelDraft()||panelChangeCount())return;
  }else return;
  editor=null;
  resumePanelCommand(button);
 };
 document.body.append(dialog);
 dialog.showModal();
}

/** Resume a user gesture after validation, including a toolbar rebuilt while awaiting a save. */
function resumePanelCommand(button){
 const target=button.isConnected?button:[...document.querySelectorAll('#app button,#app [role="button"]')].find(item=>
  button.dataset.action?item.dataset.action===button.dataset.action&&item.dataset.value===button.dataset.value:
  button.hasAttribute('data-studio-update-firmware')?item.hasAttribute('data-studio-update-firmware'):
  button.hasAttribute('aria-label')&&item.getAttribute('aria-label')===button.getAttribute('aria-label'));
 target?.click();
}

/** Intercept navigation before controller-specific handlers or the preview consume it. */
async function guardPanelCommand(event){
 if(!panelSession||view!=='config')return;
 const button=event.target.closest?.('button,[role="button"]');
 if(!button||button.disabled||!button.closest('#app'))return;
 const action=button.dataset.action;
 const exit=['nav','controller-connection','open-quick-start','info-guide','open-panel','panel-firmware-open'].includes(action)||
  button.hasAttribute('data-studio-update-firmware');
 const sharedPlacement=button.matches('[data-place-desktop-assistant-design],[data-place-peer-workspace]');
 if(sharedPlacement&&!panelChangeCount())return;
 const save=action==='save-panel-draft'||action==='prepare-panel-deploy'||sharedPlacement;
 const change=button.closest('[data-compose-canvas],.compose-top,.compose-picker')||action?.startsWith('compose-');
 if(panelDesign.draft&&action==='compose-back'&&!$('#app [data-compose-devices]')?.sourceChanged?.())return;
 if(!exit&&!save&&(!change||!panelDesign.draft&&!panelDesign.pending&&!$('#app [data-compose-devices]')?.sourceChanged?.()))return;
 if(!exit&&!save&&button.closest('[data-compose-devices],[data-compose-options]'))return;
 if(!exit&&!save&&action==='compose-module-tab'&&button.getAttribute('aria-pressed')==='true')return;
 event.preventDefault();
 event.stopImmediatePropagation();
 if(panelSession.busy||savingPanelDraft||preparingPanelId)return;
 if(exit){
  if(panelChangeCount())return confirmPanelExit(button);
  editor=null;
  panelSession=null;
  return button.click();
 }
 const session=panelSession;
 session.busy=true;
 try{
  if(!await stagePanelFields(save)||session!==panelSession)return;
  if(save){
   if(action==='save-panel-draft')return await savePanelDraft();
   if(action==='prepare-panel-deploy')return await preparePanelDeployment(panelId);
   if(await savePanelDraft()&&!panelChangeCount())$('.compose-top [data-place-desktop-assistant-design],.compose-top [data-place-peer-workspace]')?.click();
   return;
  }
  resumePanelCommand(button);
 }finally{session.busy=false;refreshPanelButtons();}
}
document.addEventListener('click',guardPanelCommand,true);

/** Combine inline validation and form errors without repeating messages or moving focus. */
function refreshPanelErrors(reveal=false,validatedMessage){
 const bar=$('#app .compose-errors');
 if(!bar)return;
 const messages=new Set();
 let validatedText;
 if(editor?.inlineKey&&editor.validateSettings){
  validatedText=validatedMessage??designSettingsError(editor).message;
  if(validatedText)messages.add(validatedText);
  else delete editor.validateSettings;
 }
 for(const field of document.querySelectorAll('#app .compose-inspector :is([data-scale-error],[data-panel-error])')){
  const message=field.dataset.panelError??field.textContent.trim();
  if(message&&!validatedText?.endsWith(' · '+message))messages.add(message);
 }
 const content=bar.firstElementChild;
 const text=[...messages].join('\n');
 if(content.textContent!==text)content.textContent=text;
 bar.classList.toggle('open',!!text);
 if(reveal&&text)bar.parentElement.scrollIntoView({block:'nearest'});
}

/** Keep submit feedback with its form until the next edit or context change. */
function panelFormError(form,message){
 if(!form?.isConnected)return;
 form.dataset.panelError=studioError(message);
 refreshPanelErrors(true);
}

/** Refresh the two actions after the editor has applied an input or finished a drag. */
function refreshPanelButtons(){
 if(!panelSession||view!=='config')return;
 refreshPanelErrors();
 const bar=$('#app .compose-top .panel-send');
 if(!bar)return;
 const count=panelChangeCount();
 const save=bar.querySelector('[data-action="save-panel-draft"]');
 const place=bar.querySelector('[data-action="prepare-panel-deploy"],[data-place-desktop-assistant-design],[data-place-peer-workspace]');
 save.disabled=!count||savingPanelDraft||!!preparingPanelId;
 save.classList.toggle('primary',!!count);
 const label=studioT('Opslaan')+(count?' ('+count+')':'');
 if(save.textContent!==label)save.textContent=label;
 if(place){
  const title=count?studioT('Opslaan + plaatsen op ⟦0⟧',{0:panel().name}):studioT('Op paneel plaatsen');
  if(place.textContent!==title)place.textContent=title;
  place.disabled=savingPanelDraft||!!preparingPanelId||!!publishingPanelId||
   (place.dataset.action==='prepare-panel-deploy'&&panelSendStatus(panel()).disabled);
 }
 const notice=bar.querySelector('[data-studio-draft]');
 if(notice)notice.textContent=studioT(count?'Nog niet opgeslagen':'Opgeslagen in Studio');
}
let panelRefreshQueued=false;
for(const type of ['input','change','click','pointerup','keyup','drop','source-update','template-look-change']){
 document.addEventListener(type,event=>{
  if(!panelSession||view!=='config')return;
  if(['input','change','drop','source-update','template-look-change'].includes(type)){
   const form=event.target.closest?.('form[data-panel-error]');
   if(form)delete form.dataset.panelError;
  }
  if(panelRefreshQueued)return;
  panelRefreshQueued=true;
  setTimeout(()=>{panelRefreshQueued=false;refreshPanelButtons();},0);
 },true);
}
globalThis.addEventListener?.('beforeunload',event=>{
 if(panelChangeCount()){event.preventDefault();event.returnValue=true;}
});


/** Select a workspace view without changing navigation or the saved panel. */
function showPanelDesign(mode,slot=-1){
 panelDesign={mode,slot};
 render();
}

/** Number the mounted bars in the same order as the preview, including gaps in connectors. */
function panelPartTitle(index){
 return index<2?studioT('Hoofdscherm'):studioT('Knoppenbalk')+' '+Math.floor(index/2);
}

/** Use the same accessible name for the key and its section. */
function panelKeyLabel(index){
 return panelPartTitle(index)+' · '+studioT(index%2?'Rechterknop':'Linkerknop');
}

/** Use the hardware key order, including panels with gaps between mounted bars. */
function panelPart(p,pg,index){
 const keys=DevicePages.navigationKeys(p);
 const slot=index<2?-1:Math.floor(index/2)-1;
 const button=keys[index];
 const kind=slot<0?'screens':'modules';
 const template=DevicePages.resolve(state,pg.templateId);
 const layout=template?.kind==='switch'?template:slot<0&&pg.buttonSheetOf?DevicePages.buttonSheets(p,pg)[0]:pg;
 const id=slot<0?(index<0?selectedMainSheet(layout):layout.screen):layout.modules?.[slot];
 const design=kind==='screens'?screen(id):moduleBy(id);
 const title=panelPartTitle(index);
 return {kind,slot,button,id,design,title,template,side:index%2,index};
}

/** Render a button that cannot accidentally trigger the hardware in edit mode. */
function panelCommand(action,title,value='',css='',attrs=''){
 return `<button type="button" class="${css}" data-action="compose-${action}" data-value="${esc(value)}" ${attrs}>${esc(title)}</button>`;
}

/** Use the same settings symbol in both toolbars. */
function pageGear(){
 return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
    <path d="M10 1h4l.5 2.5 1.6.7 2.2-1.4 2.9 2.9-1.4 2.2.7 1.6L23 10v4l-2.5.5-.7 1.6 1.4 2.2-2.9 2.9-2.2-1.4-1.6.7L14 23h-4l-.5-2.5-1.6-.7-2.2 1.4-2.9-2.9 1.4-2.2-.7-1.6L1 14v-4l2.5-.5.7-1.6-1.4-2.2 2.9-2.9 2.2 1.4 1.6-.7Z"/>
    <circle cx="12" cy="12" r="3.5"/>
   </svg>`;
}

/** Only panel-wide settings need a separate control. */
function designSettingsButton(){
 const label=esc(studioT('Paneelinstellingen'));
 return `<button type="button" class="compose-settings" data-action="compose-manage" aria-expanded="${panelDesign.mode==='manage'}" title="${label}" aria-label="${label}">${pageGear()}</button>`;
}

/** Keep the three entry points mounted above the editable page. */
function pageEditorTabs(active){
 const tabs=[['screen-settings','Instellingen'],['object-list','Hoofdscherm'],['buttons','Knoppen']];
 return `<div class="compose-tabs" data-page-tabs>${tabs.map(([id,label])=>
  panelCommand(id,studioT(label),'','',`aria-pressed="${id===active}"`)).join('')}</div>`;
}

/** Keep the full page name when the 48-byte main line allows it, including accented characters. */
function defaultFaceText(name){
 const text=name.normalize('NFC').replace(/[^\u0020-\uD7FF\uE000-\uFFFD]/gu,'').trim();
 const bytes=new TextEncoder().encode(text);
 if(bytes.length<=48)return text||'→';
 return new TextDecoder().decode(bytes.subarray(0,45),{stream:true}).trimEnd()+'…';
}

/** Prefer a readable second row over tiny type. Keep a single word intact a little longer. */
function defaultFaceFit(text,layout){
 const single=autoValueFontSize(text,160,ButtonFaces.hasLabel(layout.type)?57:80,layout);
 const readable=/\s/u.test(text)?22:16;
 return single>=readable?{mode:'shrink',min:6}:{mode:'wrapShrink',lines:2,min:6};
}

/** Give generated labels the same single-line sizing for icons, text and values. */
function fitDefaultButtonLabel(layout){
 layout.labelSize??='auto';
 if(layout.labelSize==='auto')layout.labelFit??={mode:'shrink',min:6};
}

/** Populate the visible slots of a default key without replacing a user's text or typography. */
function prepareDefaultButtonLayout(layout,type){
 const {item,defaultName}=editor;
 const name=defaultFaceText(defaultName);
 if(type===1||type===4){
  if(!item.left?.trim())item.left=name;
  if(layout.size==='auto')layout.textFit??=defaultFaceFit(item.left,layout);
 }
 if(!ButtonFaces.hasLabel(type))return;
 const label=DevicePages.shortcutLabel(name)||'→';
 const existing=item.topLabels[0];
 if(!existing?.trim()||existing===editor.generatedTop){
  editor.generatedTop=type===4&&item.left===name?studioT('Label'):label;
  item.topLabels[0]=editor.generatedTop;
 }
 if(!existing?.trim()&&layout.labelFit?.mode==='ellipsis'&&layout.labelSize===undefined)delete layout.labelFit;
 fitDefaultButtonLabel(layout);
}

/** Start with the existing template shortcut, or the page title on an ordinary screen. */
function defaultButtonDraft(pg,template){
 const name=template?.buttonName||pg.name||template?.name;
 const saved=template?.defaultButton||pg.defaultButton;
 if(saved){
  const copy=structuredClone(saved);
  const layout=copy.buttonLayouts?.[0];
  // Older drafts kept the default wrap setting even when the page name was hidden.
  if(layout?.size==='auto'&&copy.left===defaultFaceText(name)){
   const hidden=![1,4].includes(layout.type);
   if(!layout.textFit||hidden&&layout.textFit.mode==='wrap'&&Object.keys(layout.textFit).length===1)
    layout.textFit=defaultFaceFit(copy.left,layout);
  }
  return copy;
 }
 const label=template?DevicePages.shortcutLabel(name)||'→':defaultFaceText(name);
 const layout=ButtonFaces.newLayout(template?3:1);
 if(template)fitDefaultButtonLabel(layout);
 else layout.textFit=defaultFaceFit(label,layout);
 const item={id:'default',name:studioT('Paginaknop'),left:template?'':label,right:'',topLabels:[template?label:'',''],
  actions:['none','none'],buttonLayouts:[layout,null]};
 if(template)item.icons=[template.buttonIcon||DevicePages.shortcutIcons[template.kind]||'next',null];
 return item;
}

/** Share one presentation-only draft across template and panel settings. */
function buttonAppearanceEditor(item){
 return {inlineKey:true,defaultButton:true,kind:'modules',moduleSide:0,moduleGroup:'display',item,
  original:JSON.stringify(item),ledPreview:'auto'};
}

/** Track generated labels only during editing, outside the stored button. */
function defaultButtonEditor(pg,template){
 const item=defaultButtonDraft(pg,template);
 return {...buttonAppearanceEditor(item),defaultName:template?.buttonName||pg.name||template?.name,
  generatedTop:template&&!template.defaultButton&&!pg.defaultButton?item.topLabels[0]:undefined};
}

// A placed page button always lives in its own collapsible section.
function placedButtonEditor(p,pg,template){
 return {...defaultButtonEditor(pg,template),defaultTab:'style',inlinePageButton:true,
  placement:{panel:p.id,page:pg.id,template:pg.templateId,slot:-1,defaultButton:true}};
}

/** Show the left hardware key beside either the editable canvas or the fixed display. */
function defaultButtonPreview(){
 const item=editor.item;
 const canvas=freeButtonEditorCanvas(item,0);
 const color=canvas&&item.ledColors?.[0]?moduleLedColor(item,0):'#000000';
 const preview=canvas?`<div class="mini-button"><span class="button-led-preview${color==='#000000'?'':' is-lit'}" style="--button-led-color:${esc(color)}" aria-hidden="true"></span>${canvas}</div>`:miniScreenHTML(item,0);
 return `<div class="default-button-preview">${preview}</div>`;
}

/** Keep the button's object list separate from the page's main display. */
function defaultButtonList(layout){
 return screenObjectList({elements:layout.objects,backgroundId:editor.item.backgroundIds?.[0]},true);
}

/** Switch panels without losing unsaved input or moving the preview during a pointer gesture. */
function showDefaultButtonTab(tab){
 if(!editor?.placement?.defaultButton||editor.defaultTab===tab)return;
 const root=$('#module-settings');
 if(!root)return;
 if(tab==='objects'&&!activeFreeButtonLayout(editor.item,0))return;
 editor.defaultTab=tab;
 for(const button of root.querySelectorAll('[data-default-tab]'))
  button.setAttribute('aria-pressed',String(button.dataset.defaultTab===tab));
 for(const section of root.querySelectorAll('[data-default-section]')){
  section.hidden=section.dataset.defaultSection!==tab;
  if(section.dataset.defaultSection==='objects')
   section.innerHTML=section.hidden?'':defaultButtonList(editor.item.buttonLayouts[0]);
 }
 syncFixedButtonSelection();
}

/** Use the same validated page title in both settings views. */
function panelPageNameField(pg){
 return panelCaptionField('Paginanaam',`<input data-compose-title maxlength="80" required value="${esc(pg.name)}">`);
}

// Keep the existing confirmation and removal rules in both locations.
function pageDeleteControl(pg){
 return `<div class="compose-page-delete">
     <button type="button" data-action="remove-page" class="danger" data-value="${esc(pg.id)}" ${DevicePages.removePage(panel(),pg.id,state)?'':'disabled'}>${studioT('Pagina verwijderen')}</button>
    </div>`;
}

/** Render the fixed layout or free object properties inside the page button section. */
function defaultButtonFields(free,active){
 const group=id=>`data-default-section="${id}" ${active===id?'':'hidden'}`;
 return `<div ${group('style')}>${moduleEditor(editor.item)}</div>
   ${free?`<div ${group('objects')}>${active==='objects'?defaultButtonList(free):''}</div>`:''}`;
}

/** Keep preview, controls and free object list together inside the page button section. */
function inlinePageButtonFields(){
 if(!editor?.inlinePageButton)return '';
 const free=activeFreeButtonLayout(editor.item,0);
 const active=free&&editor.defaultTab==='objects'?'objects':'style';
 const tabs=free?['style','objects'].map(id=>panelCommand('settings-tab',studioT(id==='style'?'Weergave':'Objectenlijst'),id,'',
  `data-default-tab="${id}" aria-pressed="${active===id}"`)).join(''):'';
 return `<div class="compose-inline" id="module-settings">
  <div class="box previewbox"><div data-page-button-preview>${defaultButtonPreview()}</div>
   <div class="compose-foot">${panelObjectControls()}</div></div>
  ${tabs?`<div class="compose-tabs">${tabs}</div>`:''}
  ${defaultButtonFields(free,active)}
 </div>`;
}

/** Create the button draft only on expansion, and validate before leaving it. */
function bindInlinePageButton(holder){
 const section=holder.closest('details');
 section.addEventListener('toggle',()=>{
  if(!holder.isConnected)return;
  if(section.open){
   if(editor)return;
   const pg=page(),template=DevicePages.resolve(state,pg.templateId);
   if(panelDesign.mode!=='page-settings'&&(panelDesign.mode!=='edit'||!template||panelDesign.draft))return;
   editor=placedButtonEditor(panel(),pg,template);
   holder.innerHTML=inlinePageButtonFields();
   syncFixedButtonSelection();
  }else if(editor?.inlinePageButton){
   leavePanelEditor(()=>holder.replaceChildren());
   if(editor?.inlinePageButton)section.open=true;
  }
 });
}

/** Share the collapsible page button and its preview with module pages. */
function pageButtonSection(){
 return ['shortcut','Paginaknop',`<div data-inline-page-button>${inlinePageButtonFields()}</div>`];
}

/** Use the generated face so the picker shows the same icon and colours as the panel. */
function sheetAppearanceFields(p,pg){
 const sheets=DevicePages.buttonSheets(p,pg);
 const style=sheets[0].buttonSheetAppearance;
 const face=DevicePages.shortcutFace(state,p,pg,DevicePages.navigationKeys(p).at(-2));
 const icon=`<div class="field"><span>${studioT('Icoon')}</span><div class="row">
  <button type="button" class="icon-value-picker" data-action="compose-sheet-icon" aria-haspopup="dialog">
  ${iconImage(face.icon,face.color)} ${studioT('Icoon wijzigen')}</button>
  ${style?.icon?panelCommand('sheet-reset',studioT('Standaardicoon herstellen')):''}</div></div>`;
 const label=`<div class="emoji-field"><label class="field"><span>${studioT('Label')}</span>
  <input data-sheet-label value="${esc(style?.label||'')}" placeholder="${sheetPosition(sheets,pg)}">
  <small>${studioT('Laat leeg om het paginanummer te tonen.')}</small></label>${emojiFieldButton()}</div>`;
 const fields=label+icon+
  paletteColorField(studioT('Icoonkleur'),'data-sheet-color="colorId"',style?.colorId,studioT('Standaard'),'#91BAFF')+
  paletteColorField(studioT('Tekstkleur'),'data-sheet-color="labelColorId"',style?.labelColorId,studioT('Standaard'),
   ColorPalette.fieldColor(state,p,'mainColor','#FFD35F'));
 const lightKeys={off:'offColorId',pulse:'pulse',pulseColor:'pulseColorId',pulseScreen:'pulseScreen'};
 const light=face.lighting||{};
 const lights=statusLightFields({...light,status:sheetLightDrafts.get(sheets[0])||light.status},false,key=>`data-sheet-light="${lightKeys[key]}"`,'status-sheet');
 return screenEditorSections('sheet-style',[['appearance','Weergave',fields],['lighting','Statuslampje',lights]],
  {openFirst:!!panelDesign.sheetStyleOpen,initialSection:panelDesign.sheetSection});
}

/** Preview the caption as plain text without redrawing the field or losing keyboard focus. */
function previewSheetLabel(input){
 let text=input.value.normalize('NFC').trim();
 if(DevicePages.shortcutLabel(text)!==text){
  input.value=input.dataset.lastValid??input.defaultValue;
  text=input.value.normalize('NFC').trim();
  toast(studioT('Gebruik voor de knopnaam maximaal 24 UTF-8-bytes zonder regeleinden.'));
 }else input.dataset.lastValid=input.value;
 const preview=$('[data-compose-canvas] [data-sheet-key] .mini-top');
 if(preview)preview.textContent=text||input.placeholder;
 return text;
}

/** Save appearance and light settings on the parent and reopen the edited section. */
function setSheetAppearance(pg,key,value){
 if(page()!==pg||DevicePages.pageKind(state,pg)!=='fixed'||panelDesign.mode!=='page-settings'&&!sheetKeySelected(pg))return;
 const [owner,extra]=DevicePages.buttonSheets(panel(),pg);
 const toggle=key==='pulse'||key==='pulseScreen';
 const light=toggle||key==='offColorId'||key==='pulseColorId';
 if(!extra||!light&&!['label','icon','colorId','labelColorId'].includes(key))return;
 if(toggle?typeof value!=='boolean':value&&key!=='label'&&(key==='icon'?!IconLibrary.get(value)||IconLibrary.isMulticolor(value):!ColorPalette.resolve(state,value)))return;
 if((owner.buttonSheetAppearance?.[key]||'')===value)return;
 const style={...owner.buttonSheetAppearance};
 if(key==='pulse'&&value&&style.pulse===undefined&&!style.pulseColorId)
  style.pulseColorId=ColorPalette.defaultId(state,'warm-white');
 if(value||key==='pulse')style[key]=value;
 else delete style[key];
 if(Object.keys(style).length)owner.buttonSheetAppearance=style;
 else delete owner.buttonSheetAppearance;
 panelDesign.navigationOpen=panelDesign.sheetStyleOpen=true;
 panelDesign.sheetSection=light?'lighting':'appearance';
 mark();
 if(key==='label')return;
 render();
 const selector=light?'[data-sheet-light="'+key+'"]':key==='icon'?'[data-action="compose-sheet-icon"]':'[data-sheet-color="'+key+'"]';
 const field=$(selector);
 (field?.closest('.palette-select')?.querySelector('[data-palette-open]')||field)?.focus();
}

// Editing a sheet changes neither the start screen nor the stored navigation history.
const mainSheetSelection=new WeakMap();

/** Resolve the active canvas, falling back to the base after removal or deactivation. */
function selectedMainSheet(root){
 const selected=mainSheetSelection.get(root);
 return !root.mainSheetsPaused&&root.mainSheets?.includes(selected)?selected:root.screen;
}

/** Present the same list in settings and above the editable canvas. */
function mainSheetControls(root,settings=false){
 if(!root.mainSheets?.length||root.mainSheetsPaused)return '';
 const ids=[root.screen,...root.mainSheets],index=ids.indexOf(selectedMainSheet(root));
 const options=ids.map((id,i)=>actionOption(id,studioT('Hoofdscherm')+' '+(i+1)+' / '+ids.length,ids[index])).join('');
 const remove=index>0?studioTrashButton(1,'data-action="compose-remove-main-sheet"',studioT('Hoofdscherm verwijderen')):'';
 const order=settings&&index>0&&ids.length>2?panelCommand('main-earlier',studioT('Eerder'),'','small',index===1?'disabled':'')+
  panelCommand('main-later',studioT('Later'),'','small',index===ids.length-1?'disabled':''):'';
 return `<div class="sheet-controls main-sheet-controls"><span class="sheet-number">
  <select data-main-sheet aria-label="${studioT('Hoofdscherm')}">${options}</select>${remove}</span>${order}
  ${panelCommand('add-main-sheet','＋ '+studioT('Hoofdscherm toevoegen'),'','small')}</div>`;
}

/** Keep all inactive screens available when single presses are restored. */
function changeMainSheets(p,root,command,id){
 if(!p.pages.includes(root)||root.buttonSheetOf||DevicePages.pageKind(state,root)!=='fixed')return;
 const ids=root.mainSheets||[],current=selectedMainSheet(root);
 const index=ids.indexOf(current);
 let next=current;
 if(command==='enable'||command==='add-main-sheet'){
  if(command==='enable'&&typeof DesignAdvice!=='undefined')DesignAdvice.adding('mainSheets');
  if(!ids.length||command==='add-main-sheet'){
   if(state.screens.length+(root.screen?1:2)>100)return toast(studioT('De ontwerpbibliotheek is vol.'));
   const add=number=>{
    const item={id:newStudioUuid(),name:root.name.slice(0,40)+' · '+number,elements:[]};
    state.screens.push(item);
    return item.id;
   };
   if(!root.screen)attachPanelPart({slot:-1},add(1));
   next=add(ids.length+2);
   root.mainSheets=[...ids,next];
  }
  delete root.mainSheetsPaused;
 }else if(command==='disable'){
  if(!ids.length)return;
  root.mainSheetsPaused=true;
  next=root.screen;
 }else if(command==='select-main-sheet'){
  if(![root.screen,...ids].includes(id))return;
  next=id;
 }else if(command==='remove-main-sheet'){
  if(index<0)return;
  return modal(studioT('Hoofdscherm verwijderen'),root.name,
   '<p>'+esc(studioT('Hoofdscherm ⟦0⟧ van deze pagina verwijderen?',{0:index+2}))+'</p>',
   `<button data-action="close" autofocus>${studioT('Annuleren')}</button>
    <button class="danger" data-action="compose-confirm-main-sheet" data-value="${esc(current)}">${studioT('Verwijderen')}</button>`);
 }else if(command==='confirm-main-sheet'){
  if(index<0||id!==current)return;
  closeModal();
  root.mainSheets=ids.filter(key=>key!==id);
  if(!root.mainSheets.length)delete root.mainSheets;
  next=ids[index-1]||root.screen;
  // Retain a screen still used by a saved action, another page or an earlier template.
  if(!state.screenGroups?.some(group=>group.screenIds?.includes(id))&&
     !state.panels.some(panel=>panel.pages.some(page=>page.screen===id||page.mainSheets?.includes(id)))&&
     !state.pageTemplates?.some(item=>item.screen===id)&&
     ![...state.modules,...state.screens.map(s=>s.mainButtons)].some(b=>ButtonFaces.screenActions(b).some(a=>a.target===id))){
   state.screens=state.screens.filter(s=>s.id!==id);
   for(const obj of state.globalElements||[])if(obj.hiddenOnScreens)DisplayModel.setHiddenOn(obj,id,false);
  }
 }else{
  const target=index+(command==='main-earlier'?-1:1);
  if(index<0||!ids[target])return;
  [ids[index],ids[target]]=[ids[target],ids[index]];
 }
 mainSheetSelection.set(root,next);
 if(command!=='select-main-sheet')mark();
 panelDesign=command==='enable'||command==='disable'||command==='main-earlier'||command==='main-later'?
  {mode:'page-settings',slot:-1,navigationOpen:true}:{mode:'edit',slot:-1};
 render();
}

/** Keep only the parent in ordinary page navigation. Extra sheets consume one firmware page each. */
function sheetSettings(p,pg){
 const enabled=DevicePages.buttonSheets(p,pg).length>1;
 const unavailable=!p.count||!enabled&&p.pages.length>=DevicePages.MAX_PAGES;
 const hint=!p.count?'Sluit minstens één knoppenbalk aan om te bladeren.':
  unavailable?'Gebruik 1 tot 64 pagina’s per paneel.':'Klik op Meer om de knop in te stellen. Blader met 1× bij Knoptesten.';
 return ['navigation','Meerdere subschermen',`<label class="sheet-choice"><input type="checkbox" data-compose-sheets ${enabled?'checked':''} ${unavailable?'disabled':''}>
  ${studioT("Meer knoppen op deze pagina")}</label>${enabled||unavailable?`<p class="configuration-hint">${studioT(hint)}</p>`:''}
  ${enabled&&p.count?sheetAppearanceFields(p,pg):''}
  <label class="sheet-choice"><input type="checkbox" data-main-sheets ${pg.mainSheets?.length&&!pg.mainSheetsPaused?'checked':''}>
   ${studioT('Meerdere hoofdschermen op deze pagina')}</label>
  <p class="configuration-hint">${studioT('Blader met de linker- en rechterknop naast het hoofdscherm. Dit vervangt 1× indrukken zolang deze optie aanstaat.')}</p>
  ${mainSheetControls(pg,true)}`];
}

/** Allocate one empty bar set without duplicating the main screen or consuming library slots. */
function newButtonSheet(p,root,number){
 const suffix=' · '+number;
 return {id:newStudioUuid(),name:root.name.slice(0,80-suffix.length)+suffix,enabled:root.enabled,
  buttonSheetOf:root.id,screen:null,modules:Array(p.count).fill(null)};
}

/** Copy a shared bar once before changing either side in the staged design. */
function writablePageBar(p,pg,slot,modules){
 const bar=moduleBy(pg.modules[slot]);
 const owner=p.pages.find(page=>page.id===pg.id);
 const shared=bar&&(state.panels.some(panel=>panel.pages.some(page=>
  page.modules.some((id,i)=>id===bar.id&&(page!==owner||i!==slot))||
  Object.values(page.parkedModules||{}).includes(bar.id)))||state.pageTemplates?.some(t=>
   t.modules?.some((id,i)=>id===bar.id&&(i!==slot||t.id!==owner?.templateId||sharedPageTemplate(owner,t)))));
 const item=bar?structuredClone(bar):{name:pg.name.slice(0,50),left:'',right:'',actions:['none','none'],topLabels:['','']};
 if(!bar||shared){
  item.id=newStudioUuid();
  pg.modules[slot]=item.id;
  modules.push(item);
 }else modules[modules.indexOf(bar)]=item;
 return item;
}

/** Validate the edited bars and their fixed page settings together before changing the design. */
function commitPageBars(p,root,pages,modules,slots){
 if(modules.length>100)return toast(studioT('Ongeldige ontwerpbibliotheek.'));
 const first=pages.find(page=>page.id===root.id);
 const template=DevicePages.resolve(state,root.templateId);
 let pageTemplates=state.pageTemplates;
 if(template){
  let draft=template;
  for(const slot of slots){
   const id=first.modules[slot];
   if(id!==draft.modules[slot])draft=withPanelPart(draft,slot,id);
  }
  if(draft!==template){
   const change=pageTemplateDraft(root,template,draft);
   pageTemplates=change.pageTemplates;
   first.templateId=change.item.id;
  }
 }
 const error=panelPagesError(p,{...p,pages},{...state,modules,pageTemplates});
 if(error)return toast(studioError(error));
 state.pageTemplates=pageTemplates;
 state.modules=modules;
 p.pages=pages;
 mark();
 return true;
}

/** Exchange complete mounted keys, including sparse hardware links, in one validated edit. */
function swapPageButtons(p,root,first,second){
 if(!p.pages.includes(root)||DevicePages.pageKind(state,root)!=='fixed'||root.buttonSheetOf||first===second)return;
 const sheets=DevicePages.buttonSheets(p,root),keys=DevicePages.navigationKeys(p);
 const staged=new Map(),modules=state.modules.slice(),bars=new Map();
 // Resolve both positions against the unmodified page, even when they share a bar.
 function position(number){
  if(!Number.isInteger(number)||number<0||!p.count)return;
  const sheet=sheets[Math.floor(number/(2*p.count))],index=2+number%(2*p.count);
  if(!sheet||sheets.length>1&&index===2*p.count)return;
  if(!staged.has(sheet))staged.set(sheet,structuredClone(sheet));
  const slot=(index-2)>>1,key=keys[index];
  return {sheet,page:staged.get(sheet),slot,key,side:index%2,item:moduleBy(sheet.modules[slot])};
 }
 const a=position(first),b=position(second);
 if(!a||!b)return;
 if(!a.item&&!b.item&&!a.sheet.navigation?.[a.key]&&!b.sheet.navigation?.[b.key]&&!a.sheet.deviceLinks?.[a.key-1]&&!b.sheet.deviceLinks?.[b.key-1])return;
 // Read only from originals so the second write can never copy the first one back.
 function place(to,from){
  if(to.item||from.item){
   const id=to.page.id+':'+to.slot;
   if(!bars.has(id))bars.set(id,writablePageBar(p,to.page,to.slot,modules));
   const bar=bars.get(id);
   if(from.item)copyButtonFields(from.item,from.side,bar,to.side);
   else resetModuleSide(bar,to.side);
  }
  const link=from.sheet.navigation?.[from.key];
  if(link)(to.page.navigation??={})[to.key]=link;
  else if(to.page.navigation){
   delete to.page.navigation[to.key];
   if(!Object.keys(to.page.navigation).length)delete to.page.navigation;
  }
  const device=from.sheet.deviceLinks?.[from.key-1];
  if(device||to.page.deviceLinks?.[to.key-1]){
   const links=to.page.deviceLinks??=Array(from.sheet.deviceLinks.length).fill(null);
   if(links.length<to.key)links.push(...Array(DevicePages.MAX_BUTTONS-links.length).fill(null));
   links[to.key-1]=device||null;
   if(!links.some(Boolean))delete to.page.deviceLinks;
  }
 }
 place(a,b);
 place(b,a);
 const pages=p.pages.map(pg=>staged.get(pg)||pg);
 const slots=[a,b].filter(key=>key.sheet===root).map(key=>key.slot);
 if(!commitPageBars(p,root,pages,modules,slots))return;
 panelDesign.orderOpen=true;
 render();
}

/** Build the button previews only when the order section opens. */
function bindButtonOrder(grid,p,root){
 const sheets=DevicePages.buttonSheets(p,root);
 grid.innerHTML=sheets.map((sheet,n)=>{
  const shortcuts=DevicePages.shortcutFaces(state,p,sheet);
  const title=sheets.length>1?'<strong>'+studioT('Knopblad')+' '+(n+1)+'</strong>':'';
  return title+DevicePages.navigationKeys(p).slice(2).map((key,i)=>{
   const locked=sheets.length>1&&i===2*p.count-2;
   const item=moduleBy(sheet.modules[i>>1]);
   const body=miniScreenHTML(item,i%2,false,undefined,shortcuts[key]);
   const label=shortcuts[key]?.label||ButtonFaces.topLabel(item,i%2)||item?.[i%2?'right':'left'];
   return `<button type="button" aria-label="${esc([panelKeyLabel(i+2),label].filter(Boolean).join(' · '))}" aria-pressed="false"
    ${locked?'disabled':`data-position="${n*2*p.count+i}" draggable="true"`}>${body}</button>`;
  }).join('');
 }).join('');
 let selected;
 // A second click or keyboard activation swaps positions without requiring a mouse.
 grid.onclick=event=>{
  const button=event.target.closest('[data-position]');
  if(!button)return;
  if(selected)selected.setAttribute('aria-pressed','false');
  if(selected&&selected!==button){
   const from=Number(selected.dataset.position);
   selected=null;
   return swapPageButtons(p,root,from,Number(button.dataset.position));
  }
  selected=selected===button?null:button;
  if(selected)selected.setAttribute('aria-pressed','true');
 };
 bindPositionDrag(grid,()=>true,(from,to)=>swapPageButtons(p,root,from,to));
}

document.addEventListener('toggle',event=>{
 const section=event.target;
 if(!section.isConnected||section.name!=='screen-editor-page-settings'||section.dataset.screenSection!=='order')return;
 panelDesign.orderOpen=section.open;
 const grid=section.querySelector('.button-order');
 if(section.open&&grid&&!grid.children.length)bindButtonOrder(grid,panel(),page());
},true);

/** Move a whole key, including every gesture and its local page link, before reserving the lower left key. */
function moveSheetKey(p,from,index,to,target,modules){
 const keys=DevicePages.navigationKeys(p);
 const sourceKey=keys[index],targetKey=keys[target];
 const sourceSlot=(index-2)>>1,targetSlot=(target-2)>>1;
 const original=moduleBy(from.modules[sourceSlot]);
 const link=from.navigation?.[sourceKey];
 if(from.deviceLinks?.[sourceKey-1]||original?.nativeViews?.[index%2])return false;
 if(original){
  const newBar=!to.modules[targetSlot];
  const destination=writablePageBar(p,to,targetSlot,modules);
  copyButtonFields(original,index%2,destination,target%2);
  // A legacy shared title must not fill the empty neighbouring key.
  if(newBar)resetModuleSide(destination,1-target%2);
  if(!from.buttonSheetOf)resetModuleSide(writablePageBar(p,from,sourceSlot,modules),index%2);
 }
 if(link){
  (to.navigation??={})[targetKey]=link;
  delete from.navigation[sourceKey];
  if(!Object.keys(from.navigation).length)delete from.navigation;
 }
 return true;
}

/** Stage sheet changes atomically. Never discard actions that no longer fit on the first sheet. */
function changeButtonSheets(p,pg,operation){
 const sheets=DevicePages.buttonSheets(p,pg),root=sheets[0];
 if(DevicePages.pageKind(state,root)!=='fixed'||!p.count)return;
 const more=p.count*2;
 const extra=sheets.slice(1);
 const modules=state.modules.slice();
 const first={...root,modules:root.modules.slice(),...(root.navigation?{navigation:{...root.navigation}}:{})};
 let pages=p.pages.map(item=>item===root?first:item);
 let target=first;
 if(operation==='disable'){
  const occupied=[];
  for(const sheet of extra){
   if(Object.keys(sheet.parkedModules||{}).length)return toast(studioT('Sluit de ontbrekende knoppenbalken weer aan.'));
   for(let i=2;i<more+2;i++)if(!vacantPanelKey(p,sheet,i))occupied.push([sheet,i]);
  }
  if(occupied.length>1)return toast(studioT('Maak de extra knopbladen leeg op één knop na.'));
  if(occupied.length){
   const [sheet,index]=occupied[0];
   if(!vacantPanelKey(p,root,more)||!moveSheetKey(p,structuredClone(sheet),index,first,more,modules))
    return toast(studioT('Maak de knop linksonder vrij om te bladeren.'));
  }
  pages=pages.filter(item=>item.buttonSheetOf!==root.id);
 }else{
  if(pages.length>=DevicePages.MAX_PAGES)return toast(studioT('Gebruik 1 tot 64 pagina’s per paneel.'));
  const sheet=newButtonSheet(p,first,sheets.length+1);
  if(!extra.length&&!vacantPanelKey(p,root,more)&&!moveSheetKey(p,first,more,sheet,p.count===1?3:2,modules))
   return toast(studioT('Maak de knop linksonder vrij om te bladeren.'));
  pages.push(sheet);
  if(operation==='add')target=sheet;
 }
 const slot=p.count-1;
 if(!commitPageBars(p,root,pages,modules,first.modules[slot]===root.modules[slot]?[]:[slot]))return;
 panelDesign=operation==='add'?{mode:'edit',slot:-1,buttonList:true}:{mode:'page-settings',slot:-1,navigationOpen:true};
 selectPage(target.id);
}

/** Keep the header and the empty caption hint in sync on every sheet. */
function sheetPosition(sheets,pg){
 return (sheets.indexOf(pg)+1)+' / '+sheets.length;
}

/** Show deletion beside the active extra sheet, independently of the selected button. */
function buttonSheetControls(p,pg){
 const sheets=DevicePages.buttonSheets(p,pg);
 if(sheets.length<2||!p.count)return '';
 const last=sheets.at(-1);
 const used=DevicePages.navigationKeys(p).some((_,i)=>i>=2&&i!==2*p.count&&!vacantPanelKey(p,last,i));
 const add=used&&p.pages.length<DevicePages.MAX_PAGES?panelCommand('add-sheet','＋ '+studioT('Knopblad toevoegen'),'','small'):'';
 const remove=pg.buttonSheetOf?studioTrashButton(1,'data-action="compose-remove-sheet"',studioT('Knopblad verwijderen')):'';
 return `<div class="sheet-controls"><span class="sheet-number"><strong>${studioT('Knopblad')} ${sheetPosition(sheets,pg)}</strong>${remove}</span>${add}</div>`;
}

/** Position all labelled keys on the page without editing shared modules. */
function buttonLabelField(pg){
 const choices=[['bottom','Label onder'],['top','Label boven']];
 return `<label class="field"><span>${studioT('Labelpositie')}</span>
  <select data-button-label-position>${choices.map(([id,text])=>actionOption(id,studioT(text),pg.buttonLabelPosition||'bottom')).join('')}</select></label>`;
}

/** Use the same screen setting for ordinary pages and placed modules. */
function pageBrightnessSection(pg){
 const fixed=pg.brightness!==undefined;
 const level=Number.isInteger(pg.brightness)?pg.brightness:Number.isInteger(panel().brightness)?panel().brightness:90;
 return ['brightness','Helderheid',`<div data-page-brightness>
  <label class="field"><span>${studioT('Helderheid per pagina')}</span><select data-page-level-mode>
   <option value="default"${fixed?'':' selected'}>${studioT('Standaard')}</option>
   <option value="fixed"${fixed?' selected':''}>${studioT('Vast')}</option></select></label>
  <div${fixed?'':' hidden'}><label class="field"><span>${studioT('Helderheid')} <output>${level}%</output></span>
   <input type="range" min="0" max="100" step="1" value="${level}" data-page-level aria-valuetext="${level}%"></label></div>
  <p class="configuration-hint">${studioT('Een vaste waarde geldt voor het hoofdscherm en de knopschermen, ook bij automatisch dimmen.')}</p>
 </div>`];
}

/** Store only explicit overrides, without changing panel settings or the active hardware. */
function changePageBrightness(input){
 const box=input.closest('[data-page-brightness]');
 const pg=page();
 if(!box||!pg||panelDesign.draft)return;
 const fixed=box.querySelector('select').value==='fixed';
 const slider=box.querySelector('input');
 const level=Number(slider.value);
 if(!Number.isInteger(level)||level<0||level>100)return;
 slider.closest('div').hidden=!fixed;
 slider.setAttribute('aria-valuetext',level+'%');
 box.querySelector('output').textContent=level+'%';
 if(pg.brightness===(fixed?level:undefined))return;
 if(fixed)pg.brightness=level;
 else delete pg.brightness;
 mark();
}

// Share the inline button with all page types and keep the panel interactive.
function pageSettingsInspector(pg){
 const sections=screenEditorSections('page-settings',[
  ['name','Paginanaam',panelPageNameField(pg)+pageDeleteControl(pg)],pageBrightnessSection(pg),pageButtonSection(),
   ...(DevicePages.pageKind(state,pg)==='fixed'&&panel().count?[['order','Button volgorde',`<p class="configuration-hint">${studioT('Sleep een knop naar een andere plek of klik op twee knoppen om ze te wisselen.')}</p>
    <div class="button-order" data-label-position="${esc(pg.buttonLabelPosition||'')}"></div>`]]:[]),
  ['appearance','Weergave','<h4>'+studioT('Knopschermen')+'</h4>'+buttonLabelField(pg)],...(DevicePages.isSwitch(state,pg)?[]:[sheetSettings(panel(),pg)])
 ],{initialSection:editor?.inlinePageButton?'shortcut':panelDesign.orderOpen?'order':panelDesign.navigationOpen?'navigation':'name'});
 return pageEditorTabs('screen-settings')+`<div class="compose-inline" data-page-options>${sections}</div>`;
}

/** Keep the page button with this page's module when editing an older shared design. */
function saveDefaultButton(item){
 const pg=page(),template=DevicePages.resolve(state,pg.templateId);
 const defaultButton=structuredClone(item);
 if(template){
  const change=pageModuleChange(pg,template,{...template,defaultButton},message=>toast(studioError(message)));
  if(!change)return false;
  state.pageTemplates=change.pageTemplates;
  pg.templateId=change.item.id;
  if(template.kind==='car'){
   const label=DevicePages.carButtonTitle(defaultButton);
   DevicePages.syncCarNames(state,panel(),{page:pg,name:label&&label!==DevicePages.shortcutLabel(pg.name)?label:pg.name});
  }
  editor.placement.template=pg.templateId;
  // A page button can be edited between two changes to the same module's controls.
  const pending=panelDesign.pending;
  if(pending?.original===template){
   pending.original=change.item;
   Object.assign(pending.values,{id:change.item.id,name:change.item.name,defaultButton});
  }
  panel().dirty=true;
  return true;
 }
 pg.defaultButton=defaultButton;
 panel().dirty=true;
 return true;
}

/** Keep the generated key testable without opening an editable module underneath it. */
function sheetKeySelected(pg){
 return panelDesign.mode==='edit'&&panelDesign.slot===-1&&panelDesign.sheetKeyPage===pg.id;
}

/** Keep all display content and switch faces in their physical location. */
function panelCanvas(p,pg){
 const main=panelPart(p,pg,-1);
 const index=panelDesign.slot;
 const key=(i,body,css)=>`<button type="button" class="${css}" data-action="compose-select" data-value="${i}"
  aria-pressed="${index===i}" aria-label="${esc(panelKeyLabel(i))}">${body}</button>`;
 const inline=editor?.inlineKey&&!editor.defaultButton?editor:null;
 const displayDesign=inline?.inlineScreen?inline.item:main.design;
 const sideDesign=inline?.kind==='screens'&&!inline.inlineScreen?inline.item:panelPart(p,pg,0).design;
 const mainKey=(i,body,css)=>{
  const light=sideDesign?.mainButtons?.lights?.[i];
  const color=light&&statusPreview(light,light.frontColorId&&ColorPalette.resolve(state,light.frontColorId));
  return key(i,color?`<span class="button-led-preview is-lit" style="--button-led-color:${esc(color)}" aria-hidden="true"></span>`:body,css);
 };
 const display=screenHTML(displayDesign,undefined,inline?.inlineScreen&&panelDesign.mode==='edit'?{editing:true,mapKey:mainKey}:{mapKey:(i,body,css)=>mainKey(i,body,css)+(i?'':panelCommand('select',studioT('Hoofdscherm'),-1,'compose-display-hit')),content:displayDesign?'':`<span class="compose-empty">＋ ${studioT('Hoofdscherm')}</span>`});
 const shortcuts=DevicePages.shortcutFaces(state,p,pg);
 const bars=Array.from({length:p.count},(_,slot)=>`<div class="bar">${[0,1].map(side=>{
  const i=2+slot*2+side,part=panelPart(p,pg,i);
  const shortcut=shortcuts[part.button];
  const item=inline?.placement.slot===slot?inline.item:part.design;
  const editing=inline?.kind==='modules'&&inline.placement.slot===slot&&inline.moduleSide===side;
  if(editing&&inline.moduleGroup==='display'&&index===i){
   const canvas=freeButtonEditorCanvas(item,side);
   if(canvas){
    // Interactive fields and resize handles must not sit inside a key that reopens Actions.
    const color=pageKeyColor(item,side,pg.id)||moduleLedColor(item,side);
    return `<div class="preview-key compose-free-key" role="group" aria-label="${esc(panelKeyLabel(i))}">
     <div class="mini-button${side?' mini-button-right':''}">
      <span class="button-led-preview${color.toLowerCase()!=='#000000'?' is-lit':''}" style="--button-led-color:${esc(color)}" aria-hidden="true"></span>
      <div class="mini-screen">${canvas}</div>
     </div></div>`;
   }
  }
  const inspecting=editing&&inline.moduleGroup==='lighting';
  const body=miniScreenHTML(item,side,false,inspecting?undefined:pageKeyColor(item,side,pg.id),shortcut);
  if(i===2*p.count&&shortcut&&DevicePages.buttonSheets(p,pg).length>1)
   return `<button type="button" class="preview-key" data-action="compose-select" data-value="${i}" data-sheet-key aria-pressed="${sheetKeySelected(pg)}" aria-label="${esc(studioT('Volgend knopblad'))}">${body}</button>`;
  return key(i,body,!item&&!shortcut?'preview-key compose-vacant':'preview-key');
 }).join('')}</div>`).join('');
 return `<div data-label-position="${esc(DevicePages.buttonSheets(p,pg)[0].buttonLabelPosition||'')}" class="device compose-device${inline?.inlineScreen?' compose-screen':''}"${displayPreviewRgbAttribute(p)}>${display}${bars}</div>`;
}

/** Keep shortcuts and ordinary navigation subject to the existing eligibility rules. */
function panelLinkControls(p,pg,part){
 const link=DevicePages.navigationEntry(pg,part.button);
 const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
 const targets=p.pages.filter(q=>(q.id===link?.page||!DevicePages.isSwitch(state,q))&&DevicePages.canConnect(state,pg,q)&&(fixed||
  (DevicePages.resolve(state,q.templateId)&&DevicePages.shortcutSlot(state,p,pg,part.button))));
 const create=fixed&&!DevicePages.isSwitch(state,pg)&&p.pages.length<DevicePages.MAX_PAGES;
 if(!targets.length&&!link&&!create)return panelDesign.destination?panelCommand('cancel-link',studioT('Terug')):'';
 const pin=link&&!DevicePages.listFor(state,pg)&&!['switch','incidents'].includes(DevicePages.pageKind(state,pg))&&
  !DevicePages.isSwitch(state,p.pages.find(q=>q.id===link.page));
 const current=link?.pin&&DevicePages.resolve(state,link.pin.templateId);
 const standardId=current&&panelPinId(p);
 const custom=current?(state.pageTemplates||[]).filter(t=>t.kind==='pin'&&
  (!t.id.startsWith(panelPinPrefix)||t===current&&t.id!==standardId)):[];
 const destination=p.pages.find(q=>q.id===link?.page);
 const choose=panelDesign.destination||!link;
 const cmd=panelCommand;
 return `<div class="compose-links">
  ${choose?`${targets.length?`<label class="field"><span>${studioT('Naar pagina')}</span>
   <select data-compose-link><option value="" disabled ${link?'':'selected'}>${studioT('Pagina kiezen')}</option>
   ${targets.map(q=>actionOption(q.id,q.name,link?.page)).join('')}</select></label>`:''}
   ${create?cmd('link-new',studioT('Nieuwe pagina koppelen')):''}
   ${link&&!link.templateButton?`<label class="field"><span>${studioT('Kliktype')}</span><select data-compose-gesture>
   ${DevicePages.navigationGestures.map(g=>actionOption(g,studioT(panelGestureLabels[g]),link.gesture)).join('')}</select></label>`:''}
   ${!link&&fixed&&part.design?cmd('choose-action',studioT('Bestemming voor alle exemplaren van deze knop'),'page','quiet'):''}
   ${link?cmd('cancel-link',studioT('Annuleren')):''}`:
   `${routeCard(p,link)}
   ${cmd('destination',studioT('Bestemming wijzigen'))}
   ${pin?`<label class="toggleline compose-pin-toggle"><input type="checkbox" data-compose-pin ${current?'checked':''}>
   ${studioT('Pincode vragen')}</label>
   ${current?`${custom.length?`<details><summary>${esc(current.name)}</summary>
    <label class="field"><span>${studioT('PIN-scherm')}</span><select data-compose-pin-template>
    ${actionOption(standardId,studioT('Standaard'),current.id)}
    ${custom.map(t=>actionOption(t.id,t.name,current.id)).join('')}</select></label></details>`:''}
    <label class="toggleline compose-pin-toggle"><input type="checkbox" data-compose-pin-attention ${link.pin.attention?'checked':''}>
    ${studioT('Aandachtsmelding')}</label>
    <small>${studioT('Rood looplicht tot de juiste pincode, zonder tijdslimiet of annuleren.')}</small>
    ${pinTemplatePreview(current,destination?.name,p.pinSettings?.instruction,DevicePages.panelPinLength(p.pinSettings))}
    ${!p.pinSettings?.credentials?.length&&!link.pin.codes?.length?`<small>${studioT('Stel eerst ten minste één pincode in bij het paneel.')}</small>`:''}
    ${cmd('codes',studioT('PIN-scherm instellen'),'','quiet')}`:''}`:''}`}</div>`;
}

/** Show each built-in module with the same icon as its default page button. */
function panelPageChoices(p){
 const disabled=p.pages.length>=DevicePages.MAX_PAGES?'disabled':'';
 const modules=modulePageKinds.map(kind=>{
  const icon=iconImage(DevicePages.shortcutIcons[kind],'#126c58');
  const label=esc(studioT(pageTemplateTitles[kind]));
  return `<button type="button" class="compose-module-option" data-action="compose-module" data-value="${esc(kind)}" ${disabled}>
   <span aria-hidden="true">${icon}</span>${label}</button>`;
 });
 const title=esc(studioT('Kant-en-klare module toevoegen'));
 const actions=panelDesign.shortcutSource?'':`<h2>${studioT('Pagina toevoegen')}</h2>
  ${panelCommand('blank',studioT('Lege pagina'),'','',disabled)}
  ${panelCommand('copy',studioT('Bestaande pagina kopiëren'),'','',disabled)}`;
 return `${actions}<section class="compose-module-list" aria-labelledby="compose-module-title">
   ${panelDesign.shortcutSource?`<h2 id="compose-module-title">${title}</h2>`:`<h3 id="compose-module-title">${title}</h3>`}
   ${modules.join('')}
  </section>`;
}

/** Keep a fresh module in the inspector until the source form validates it. */
function startModulePage(button,p,pg){
 const kind=button.dataset.value;
 if(!button.isConnected||panel()!==p||page()!==pg||panelDesign.mode!=='add'||p.pages.length>=DevicePages.MAX_PAGES||!modulePageKinds.includes(kind))return;
 try{
  const used=new Set(p.pages.map(item=>DevicePages.templateNameKey(item.name)));
  const title=studioT(pageTemplateTitles[kind]);
  const name=DevicePages.uniqueTemplateName(title,used);
  for(const template of state.pageTemplates||[])used.add(DevicePages.templateNameKey(template.name));
  if(!p.count&&!moduleSourceKinds.includes(kind))throw Error('Kies verschillende apparaten en een paneel met minstens één knopmodule.');
  const template={id:newModuleSettingsId(),kind,name:DevicePages.uniqueTemplateName(title,used)};
  if(kind==='lamp')Object.assign(template,{overview:'status',controls:DevicePages.defaultLampControls,fields:DevicePages.defaultLampFields});
  if(kind==='media')template.volumeStep=DevicePages.defaultMediaVolumeStep;
  const next=newTemplatePage(template,null,name);
  if(!moduleSourceKinds.includes(kind)&&kind!=='incidents'){
   const destinations=DevicePages.navigable(state,p);
   next.returnPage=(destinations.includes(pg)?pg:destinations[0])?.id;
  }
  panelDesign={mode:'module',slot:-1,moduleTab:'source',draft:{page:next,template,shortcutSource:panelDesign.shortcutSource}};
  render();
  focusDesignSettings();
 }catch(error){toast(studioError(error.message));}
}

/** PIN prompts and the start page belong to the shared design. Hardware stays with the owner. */
function panelOptions(p,remote){
 const options=remote?screenEditorSections('shared-panel',[['start','Startpagina',panelStartPageField(p)]],{openFirst:false})+panelPinSettings(p):panelSettingsView(p);
 return `<div class="compose-panel-options${remote?' compose-inline':''}">${options}</div>`;
}

/** List only mounted keys in preview order and build just the active key's controls. */
function pageKeySections(p,pg){
 const more=p.count&&DevicePages.buttonSheets(p,pg).length>1?2*p.count:-1;
 const selected=sheetKeySelected(pg)?more:panelDesign.slot;
 const fields=DevicePages.navigationKeys(p).map((_,index)=>{
  const label=panelKeyLabel(index);
  if(index===more)return [String(index),label,index===selected?sheetAppearanceFields(p,pg):''];
  return [String(index),label,index===selected?inspectButton(p,pg,panelPart(p,pg,index)):''];
 });
 return screenEditorSections('page-keys',fields,{initialSection:selected<0?null:String(selected)});
}

/** Validate the current draft before expanding or closing a key, including keyboard activation. */
document.addEventListener('click',event=>{
 const summary=event.target.closest?.('details[name="screen-editor-page-keys"] > summary');
 if(!summary)return;
 event.preventDefault();
 const section=summary.parentElement;
 void panelDesignAction(summary,section.open?'collapse-key':'select',section.dataset.screenSection);
});

/** Keep template settings separate from choices for one installed page. */
function panelInspector(p,pg,editable){
 const index=panelDesign.slot,part=panelPart(p,pg,Math.max(0,index));
 if(panelDesign.mode==='page-settings')return pageSettingsInspector(pg);
 if(panelDesign.mode==='sides')return copySideChoices(p,pg,part);
 if(panelDesign.mode==='add')return panelPageChoices(p);
 if(panelDesign.draft)return moduleInspector(p,panelDesign.draft.page,{template:panelDesign.draft.template});
 if(!editable)return moduleInspector(p,pg,part);
 if(index>=0||panelDesign.buttonList||pg.buttonSheetOf)return pageEditorTabs('buttons')+pageKeySections(p,pg);
 return pageEditorTabs('object-list')+(editor?.inlineScreen?inlineScreenFields(editor.item):'');
}

/** Walk mounted controls from Home once per page, including indirect routes and extra button sheets. */
function reachableDesignPages(p){
 const home=DevicePages.startPage(p,state);
 const reached=new Set();
 if(!home)return reached;
 const pages=new Map(p.pages.filter(pg=>pg.enabled).map(pg=>[pg.id,pg]));
 const order=DevicePages.navigable(state,p);
 const keys=DevicePages.navigationKeys(p);
 reached.add(home.id);
 for(const id of reached){
  const pg=pages.get(id);
  const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
  const layout=fixed&&pg.templateId?DevicePages.applyFixed(state,{...p,pages:[pg]}).pages[0]:pg;
  const controls=fixed?[layout.screen&&state.screens.find(item=>item.id===layout.screen)?.mainButtons,
   ...(layout.modules||[]).map(id=>id&&state.modules.find(item=>item.id===id))]:[];
  const position=pg.buttonSheetOf?order.findIndex(page=>page.id===pg.buttonSheetOf):order.indexOf(pg);
  const follow=target=>{
   if(DevicePages.canConnect(state,pg,pages.get(target)))reached.add(target);
  };
  if(p.count&&!pg.buttonSheetOf)for(const sheet of DevicePages.buttonSheets(p,pg)){
   if(sheet.buttonSheetOf&&sheet.enabled)reached.add(sheet.id);
  }
  for(const [index,key] of keys.entries()){
   const browse=index<2&&pg.mainSheets?.length&&!pg.mainSheetsPaused;
   const link=DevicePages.activeNavigationEntry(state,p,pg,key);
   if(link)follow(link.page);
   else if(!browse&&pg.deviceLinks?.[key-1])follow(pg.deviceLinks[key-1].page);
   if(!fixed||index<2&&pg.buttonSheetOf)continue;
   const buttons=controls[index>>1],side=index%2;
   if(index>=2&&!buttons)continue;
   for(const gesture of DevicePages.navigationGestures){
    if(gesture===link?.gesture||browse&&gesture==='click')continue;
    const action=!buttons&&gesture==='click'&&!link?DevicePages.defaultMainPageAction(pg,side):
     ButtonFaces.action(buttons,side,gesture);
    if(action==='next'||action==='previous'){
     if(position>=0)follow(order[(position+(action==='next'?1:-1)+order.length)%order.length].id);
    }else if(action.startsWith('switch|'))follow(DevicePages.switchTarget(state,p,pg,key,gesture,action)?.id);
    else if(action.startsWith('page|'))follow(ButtonFaces.pageTarget(action));
   }
  }
 }
 return reached;
}

/** Limit the usage hint to the page picker, including inline title edits. */
function designPageLabel(pg,reached){
 return reached.has(pg.id)||panelDesign.draft?.page===pg?pg.name:pg.name+' ('+studioT('ongebruikt')+')';
}

/** Page navigation belongs to the preview, including inside the two detailed editors. */
function designPagePicker(p,pg){
 const reached=reachableDesignPages(p);
 const choices=p.pages.filter(q=>!q.buttonSheetOf);
 if(panelDesign.draft?.page===pg)choices.push(pg);
 const options=choices.map(q=>actionOption(q.id,designPageLabel(q,reached),pg.buttonSheetOf||pg.id)).join('');
 return `<div class="compose-picker">
  <label>${studioT('Pagina')}<select data-compose-page>${options}</select></label>
  ${panelDesign.mode==='sample'?'':`<button type="button" class="compose-add" data-action="compose-add"
   aria-label="${studioT('Pagina toevoegen')}" title="${studioT('Pagina toevoegen')}" ${p.pages.length>=DevicePages.MAX_PAGES?'disabled':''}>
   <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9L13 2Zm0 0v7h7"/>
    <path d="M8.5 15h7M12 11.5v7" stroke-width="2.2"/>
   </svg></button>`}
 </div>${panelDesign.mode==='edit'&&!panelDesign.draft&&!panelDesign.testPage?mainSheetControls(DevicePages.buttonSheets(p,pg)[0]):''}${buttonSheetControls(p,pg)}`;
}

/** Keep the title and save controls together. Preview actions belong below the panel. */
function panelDesignToolbar(p,pg,inside=false){
 const back=inside||!['edit','page-settings'].includes(panelDesign.mode)?panelCommand('back','← '+studioT('Terug')):'';
 return `<div class="compose-toolbar">
  <div class="compose-top"><div class="row">${back}<h2>${studioT('Paneel ontwerpen')}</h2>${designSettingsButton()}</div>
  ${!inside&&typeof panelSendControl==='function'?((typeof sharedPanelSaveControl==='function'&&sharedPanelSaveControl())||panelSendControl(p)):''}
 </div>
  ${inside?designPagePicker(p,pg):'<div class="compose-errors" role="alert" aria-atomic="true"><div></div></div>'}</div>`;
}

/** Render only the selected press type's fields so each control belongs to one draft. */
function designGestures(fields){
 const active=panelDesign.gesture||'click';
 return screenEditorSections('panel-gesture',mainClickTypes.map(([id,label])=>
  [id,label,id===active?fields:'']),{initialSection:active});
}

/** Native details handles closing and keyboard input. Keep the same draft when selecting another gesture. */
document.addEventListener('toggle',event=>{
 const section=event.target;
 if(!section.isConnected||!section.open||section.name!=='screen-editor-panel-gesture')return;
 const gesture=section.dataset.screenSection;
 if(gesture!==(panelDesign.gesture||'click'))void panelDesignAction(section,'gesture',gesture);
},true);

/** A tested covering detail has its own controls, independent of the selected overview tile. */
function coverDetailCursor(p,pg){
 if(panelDesign.mode!=='edit'||panelDesign.testPage!==pg.id||panelDesign.testGesture||
    DevicePages.pageKind(state,pg)!=='cover'||devicePagePreviewState.id!==p.id+':'+pg.id)return;
 if(devicePagePreviewState.selected)return devicePagePreviewState;
}

/** Resolve the selected detail key against the same refreshed group as the preview. */
function coverDetailTests(p,pg,cursor){
 const key=cursor.testKey;
 if(!key||key.device!==cursor.selected)return;
 const device=DevicePages.overviewDevices(coverPreviewPage(pg)).find(item=>item.id===cursor.selected);
 if(!device)return;
 const lang=DevicePages.coverLabels[studioLanguage]||DevicePages.coverLabels.en;
 const side=key.action.startsWith('cover-side:');
 const number=Number(key.action.split(':')[1]);
 const control=side?null:DevicePages.coverButtons(device,p,pg.coverLayout).find(item=>item.key===number);
 if(!side&&!control)return;
 const compact=DevicePages.coverKeys(p).length===1;
 const tilt=cursor.mode==='tilt';
 const id=side?(!tilt&&compact?(number?'close':'open'):null):control.id;
 const label=id?lang[id]:key.label;
 const tests={click:{detail:key.action,label:control?.percent?label+' ('+control.percent+'%)':label}};
 if(['open','close'].includes(id)){
  const direction=id==='open'?1:2;
  const step=DevicePages.coverAction(device,p,direction,19+direction);
  if(step)tests.longpress={step,device,label:lang[id]+' · 5%'};
 }
 return tests;
}

/** Selecting a simulated key in the editor never sends an appliance command. */
function selectCoverTestKey(root,p,pg,node,cursor){
 if(cursor!==coverDetailCursor(p,pg))return;
 cursor.testKey={device:cursor.selected,action:node.dataset.value,label:node.getAttribute('aria-label')};
 for(const key of panelKeyNodes(root))if(key?.dataset.value?.startsWith('cover-'))
  key.classList.toggle('compose-inspected',key===node);
 const bar=$('.compose-tests');
 if(bar)bar.outerHTML=panelTestBar(p,pg);
}

/** Resolve one press from the selected physical key, including unsaved edits and page links. */
function selectedKeyTest(p,pg,gesture,extra){
 const cursor=coverDetailCursor(p,pg);
 if(cursor)return coverDetailTests(p,pg,cursor)?.[gesture];
 if(sheetKeySelected(pg)){
  if(gesture==='click'&&p.count&&DevicePages.buttonSheets(p,pg).length>1)
   return {nextSheet:true,label:studioT('Volgend knopblad')};
  return;
 }
 const index=panelDesign.slot;
 if(panelDesign.mode!=='edit'||!Number.isInteger(index)||index<0||!DevicePages.navigationGestures.includes(gesture))return;
 const part=panelPart(p,pg,index);
 if(!part.button)return;
 if(index<2&&gesture==='click'&&pg.mainSheets?.length&&!pg.mainSheetsPaused)
  return {mainStep:index?1:-1,label:studioT(index?'Volgend hoofdscherm':'Vorig hoofdscherm')};
 const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
 if(link?.gesture===gesture){
  const destination=p.pages.find(q=>q.id===link.page&&q.enabled);
  if(!destination)return;
  const prefix=DevicePages.switchConnection(state,pg,destination)?'switch|':'page|';
  return {action:prefix+destination.id,label:destination.name,link};
 }
 if(part.template&&!DevicePages.designTemplate(part.template.kind)){
  const key=extra.find(item=>item.button===part.button&&item.gesture===gesture);
  // Weather views are peers. Dispatch only the tested gesture and keep the other keys selectable.
  if(part.template.kind==='weather')return key?{detail:'weather:'+key.id,label:studioT(key.name)}:undefined;
  const device=pg.devices?.length&&DevicePages.overviewDevices(pg).find(item=>item.id===panelDesign.deviceId);
  if(!key&&!device&&(gesture!=='click'||!panelDesign.deviceId))return;
  const label=key?studioT(key.name):moduleKeySummary(p,pg,part.template,part,device,gesture);
  if(!label||label===studioT('Geen actie'))return;
  if(device&&part.template.kind==='media'){
   const model=panelDesign.pending?.original===part.template?panelDesign.pending.values:part.template;
   const media=DevicePages.mediaGestures(model)[DevicePages.navigationGestures.indexOf(gesture)];
   return {native:true,label,media,device};
  }
  if(device&&part.template.kind==='lamp'&&part.template.deviceType!=='socket'){
   const model=panelDesign.pending?.original===part.template?panelDesign.pending.values:part.template;
   const lamp=DevicePages.lampGestures(model)[DevicePages.navigationGestures.indexOf(gesture)];
   return {native:true,label,lamp,device};
  }
  if(device&&part.template.kind==='cover'){
   const cover=DevicePages.coverGestures(device)[DevicePages.navigationGestures.indexOf(gesture)];
   return {native:true,label,cover,device};
  }
  return {native:true,label};
 }
 const face=editor?.inlineKey?buttonActionDraft():part.slot<0?part.design?.mainButtons:part.design;
 const action=ButtonFaces.action(face,part.side,gesture);
 if(!action||action==='none'||studioActionLocked(action)||checkActionInput(action))return;
 return {action,label:actionLabel(action)};
}

/** Show executable gestures independently of the gesture being edited in the inspector. */
function panelTestBar(p,pg){
 const extra=panelDesign.slot>=0?fixedGestureKeys(p,pg):[];
 const cursor=coverDetailCursor(p,pg);
 const detailTests=cursor&&coverDetailTests(p,pg,cursor);
 const buttons=DevicePages.navigationGestures.map((gesture,i)=>{
  const test=cursor?detailTests?.[gesture]:selectedKeyTest(p,pg,gesture,extra);
  const action=test?.label||studioT('Geen actie');
  const hint=[studioT('Knoptesten'),studioT(panelGestureLabels[gesture]),action].join(' · ');
  const hold=test?.step?'data-cover-step-test ':gesture==='longpress'&&test?.cover?'data-cover-hold-test ':
   gesture==='longpress'&&test?.media&&DevicePages.overviewAdjustment(DevicePages.mediaPressCode(test.media))?'data-lamp-hold-test ':
   gesture==='longpress'&&test?.lamp&&DevicePages.overviewAdjustment(DevicePages.lampPressCode(test.lamp))?'data-lamp-hold-test ':'';
  const button=panelCommand('test-key',i===3?studioT('Lang'):(i+1)+'×',gesture,'',
   `${hold}aria-label="${esc(hint)}" ${test?'':'disabled'}`);
  return `<span class="compose-test-trigger">${button}<span class="compose-test-tip" aria-hidden="true">${esc(action)}</span></span>`;
 });
 return `<div class="compose-tests" role="group" aria-label="${studioT('Knoptesten')}">
  <span class="compose-tests-label">${studioT('Knoptesten')}${cursor?' · '+esc(detailTests?.click.label||studioT('Kies een knop')):''}</span>
  ${buttons.join('')}</div>`;
}

/** Dismiss the visible action until the pointer or keyboard returns to its key. */
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 const trigger=document.querySelector('.compose-test-trigger:hover')||
  document.querySelector('.compose-test-trigger:has(button:focus-visible)');
 if(!trigger||trigger.dataset.tooltipDismissed)return;
 event.preventDefault();
 event.stopPropagation();
 trigger.dataset.tooltipDismissed='true';
},true);

/** Restore a dismissed hint on the next visit, including on disabled keys. */
for(const type of ['pointerenter','focusin'])document.addEventListener(type,event=>{
 const trigger=type==='focusin'?event.target.parentElement:event.target;
 if(trigger?.dataset?.tooltipDismissed&&trigger.classList.contains('compose-test-trigger'))delete trigger.dataset.tooltipDismissed;
},true);

/** Keep the test controls current for fields that edit an action without a full render. */
document.addEventListener('change',event=>{
 if(event.target.matches?.('[data-page-level-mode]'))changePageBrightness(event.target);
});
document.addEventListener('input',event=>{
 if(event.target.matches?.('[data-page-level]'))return changePageBrightness(event.target);
 if(!editor?.inlineKey||!event.target.closest?.('.compose-inline')||!event.target.matches('[data-button-action-amount],[data-mqtt-target^="action"]'))return;
 const bar=$('.compose-tests');
 if(bar)bar.outerHTML=panelTestBar(panel(),page());
});

/** Run a single explicit test through the same preview handlers as the live panel. */
function testSelectedKey(p,pg,gesture,button){
 if(button.disabled||!button.isConnected||panelDesign.mode!=='edit')return;
 const test=selectedKeyTest(p,pg,gesture,fixedGestureKeys(p,pg));
 if(!test)return;
 if(test.mainStep){
  const ids=[pg.screen,...pg.mainSheets];
  mainSheetSelection.set(pg,ids[(ids.indexOf(selectedMainSheet(pg))+test.mainStep+ids.length)%ids.length]);
  render();
  return;
 }
 if(test.nextSheet){
  // Only an explicit test advances the design preview. Keep the same inspector selected.
  const key=DevicePages.navigationKeys(p).at(-2);
  const next=DevicePages.shortcutFace(state,p,pg,key).page;
  panelDesign.sheetKeyPage=next;
  selectPage(next);
  $('.compose-tests [data-value="click"]')?.focus?.({preventScroll:true});
  return;
 }
 if(test.detail)return navigateDevicePagePreview(test.detail,button);
 if(test.step)return testTemplateDeviceCommand(button,test.device,test.step);
 const index=panelDesign.slot;
 const key=()=>panelKeyNodes($('[data-compose-canvas]'))[index];
 if(test.media&&test.media!=='detail'){
  if(!button.hasAttribute?.('data-lamp-hold-test'))return previewMediaAction({device:test.device,button},test.media);
  return;
 }
 if(test.lamp&&test.lamp!=='detail'&&test.lamp!=='scenes'){
  if(!button.hasAttribute?.('data-lamp-hold-test'))return previewLampAction({device:test.device,button},test.lamp);
  return;
 }
 if(test.cover&&test.cover!=='detail'){
  if(gesture!=='longpress')return previewCoverAction({device:test.device,button},test.cover);
  return;
 }
 const {action,native}=test;
 const alternate=action&&(action.startsWith('switch|')||ButtonFaces.screenTarget(action));
 const navigating=native||alternate||ButtonFaces.pageTarget(action)||['back','next','previous'].includes(action);
 if(!navigating)return testPreviewButton(button,action);

 const follow=()=>{
  if(p!==panel()||pg!==page()||panelDesign.slot!==index)return;
  const current=selectedKeyTest(p,pg,gesture,fixedGestureKeys(p,pg));
  if(!current||current.action!==action||current.native!==native)return render();
  // Expose the simulated key only for this dispatch. Subsequent clicks edit the design again.
  if(native){
   const selection=panelDesign;
   selection.testPage=pg.id;
   selection.testGesture=current.cover==='detail'?'click':gesture;
   try{
    render();
    const node=key();
    return node?.click();
   }finally{
    delete selection.testGesture;
    if(panelDesign===selection&&pg===page())render();
   }
  }
  const node=key();
  if(!node)return;
  if(alternate)panelDesign={mode:'edit',slot:-1,testPage:pg.id};
  if(current.link?.pin)return testPanelPin(node,p,pg,current.link,action);
  return testPreviewButton(node,action);
 };
 // Rendering the source again would reopen its assigned action over the destination.
 if(editor?.inlineKey)return leavePanelEditor(follow);
 return follow();
}

/** Focus the first setup section of a new incident page or the selected key, even on stacked screens. */
function focusDesignSettings(){
 const box=document.querySelector?.('.compose-inspector');
 if(!box)return;
 const addingIncidents=panelDesign.draft?.template.kind==='incidents';
 const heading=box.querySelector?.(addingIncidents?
  '#place-incident-template details[data-screen-section="incident-categories"][open] > summary':
  'details[name="screen-editor-page-keys"][open] > summary');
 if(heading){
  heading.focus({preventScroll:true});
  heading.scrollIntoView({block:addingIncidents?'center':'nearest'});
  return;
 }
 box.focus({preventScroll:true});
 const bounds=box.getBoundingClientRect();
 if(bounds.top<0||bounds.top+Math.min(260,bounds.height)>window.innerHeight)box.scrollIntoView({block:'start'});
}

/** Resolve the clicked content before leaving the current editor replaces the preview. */
function panelButtonField(index,event){
 if(index<2||panelDesign.slot!==index)return null;
 const screen=event.target.closest('.mini-screen');
 if(!screen)return null;
 const layer=event.target.closest('[data-preview-object]');
 if(layer)return Number(layer.dataset.previewObject);
 const part=panelPart(panel(),page(),index);
 const {side,slot}=part;
 const item=editor?.inlineKey&&editor.kind==='modules'&&editor.placement.slot===slot?editor.item:part.design;
 if(!item)return null;
 const background=item.backgroundIds?.[side];
 if(activeFreeButtonLayout(item,side))return background?-1:null;
 const measurement=ButtonFaces.measurement(item,side);
 if(!background&&!measurement&&!screen.textContent.trim()&&!screen.querySelector('img'))return null;
 return fixedButtonHit(screen,event.clientX,event.clientY,background,measurement);
}

/** Open the clicked layer directly, keeping the key edge available for Actions. */
function openPanelButtonObject(index,field){
 if(view!=='config'||panelDesign.mode!=='edit'||index<2||panelDesign.slot!==index)return;
 const p=panel(),pg=page();
 const open=()=>{
  const part=panelPart(p,pg,index);
  const same=editor?.inlineKey&&editor.kind==='modules'&&editor.placement.slot===part.slot&&editor.moduleSide===part.side;
  const item=same?editor.item:part.design;
  const free=Number.isInteger(field);
  if(!item)return;
  if(free&&field>=0&&!activeFreeButtonLayout(item,part.side)?.objects[field])return;
  if(!same){
   const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
   panelDesign={mode:'edit',slot:index,pending:panelDesign.pending,gesture:link?.gesture||'click'};
   if(!preparePanelPart(p,pg,{...part,group:'display'},false))return;
  }
  editor.moduleGroup='display';
  if(!free){
   render();
   focusFixedButtonPart($('#app'),part.side,field);
   return;
  }
  editor.objectGroup=null;
  editor.freeSelectByTap=false;
  if(editor.freeMulti)editor.freeMulti[part.side]=null;
  (editor.buttonBackgroundOpen??=[false,false])[part.side]=field===-1;
  (editor.freeFields??=[-1,-1])[part.side]=field;
  // Focusing the field uses the same selection handler as keyboard navigation.
  render();
  const focus=field===-1?'[data-free-background-back]':`[data-compose-canvas] [data-free-field="${field}"]`;
  $(focus)?.focus({preventScroll:true});
 };
 if(editor?.inlineKey&&panelDesign.slot===index)return open();
 return leavePanelEditor(open);
}

/** Select a key from its face, physical edge or corresponding overview tile. */
function inspectDesignKey(index,face='',deviceId=''){

 const part=panelPart(panel(),page(),index);
 const link=DevicePages.activeNavigationEntry(state,panel(),page(),part.button);
 panelDesign={mode:'edit',slot:index,face,deviceId,pending:panelDesign.pending,gesture:link?.gesture||'click'};
 if(index>=0&&!['waste','weather'].includes(part.template?.kind)&&modulePageKinds.includes(part.template?.kind))panelDesign.moduleTab='source';
 render();
 focusDesignSettings();
}


/** Open an assigned gesture in the regular draft without touching navigation, templates or empty keys. */
function prepareAssignedPanelAction(p,pg){
 if(editor||panelDesign.mode!=='edit'||panelDesign.slot<0||panelDesign.destination||panelDesign.draft)return;
 const part=panelPart(p,pg,panelDesign.slot);
 const {design,slot,side,button}=part;
 const gesture=panelDesign.gesture||'click';
 const face=slot<0?design?.mainButtons:design;
 if(slot<0&&gesture==='click'&&pg.mainSheets?.length&&!pg.mainSheetsPaused)return;
 if(!face||DevicePages.navigationEntry(pg,button)?.gesture===gesture||
    gesture==='longpress'&&!ButtonFaces.canAssignLongPress(face,side))return;
 const action=ButtonFaces.action(face,side,gesture);
 if(!action||action==='none'||!preparePanelPart(p,pg,part,false))return;
 void completePanelActionFields(editor,action,side,gesture);
}

/** Resolve one switch from live data. Numeric limits and Flow choices need the editor catalogue. */
async function completePanelActionFields(draft,action,side,gesture){
 if(!catalog.selectiveLive||catalog.complete||studioActionLocked(action))return;
 const [type,id,capability]=action.split('|');
 const toggle=['toggle','on','off'].includes(type);
 const flow=type==='flow'||type==='advancedflow';
 if(!flow&&!toggle&&!NumericActions.isType(type))return;
 if(toggle&&(!id||!capability||numericTarget(id,capability)))return;
 draft.loadingAction=action;
 try{
  if(toggle)await refreshControllerValues([id+'|'+capability]);
  else await ensureEditorCatalogue();
 }catch(error){
  if(editor===draft)toast(studioError(error.message));
 }finally{
  delete draft.loadingAction;
 }
 if(editor!==draft||draft.moduleGroup!=='actions'||(panelDesign.gesture||'click')!==gesture||
    ButtonFaces.action(buttonActionDraft(),side,gesture)!==action)return;
 const root=$('#app .compose-inline');
 const mode=root?.querySelector('[data-button-action-mode]');
 if(!mode)return;
 const fields=document.createElement('div');
 fields.innerHTML=buttonActionEditor(buttonActionDraft(),side,gesture);
 // Keep the active controls mounted, including a picker already opening on this button.
 const caption=root.querySelector('[data-device-picker] span');
 const nextCaption=fields.querySelector('[data-device-picker] span');
 if(caption&&nextCaption)caption.textContent=nextCaption.textContent;
 if(toggle)return;
 if(flow){
  const target=root.querySelector('[data-button-action-target]');
  const choices=fields.querySelector('[data-button-action-target]');
  if(target&&choices)target.replaceChildren(...choices.childNodes);
  return;
 }
 const current=root.querySelector('.device-choice-field');
 const next=fields.querySelector('.device-choice-field');
 if(!current||!next||root.querySelector('[data-button-action-amount]'))return;
 while(current.nextSibling)current.nextSibling.remove();
 while(next.nextSibling)root.append(next.nextSibling);
}

const coverActionNames={none:'Geen actie',detail:'Detailpagina',open:'Openen',close:'Sluiten',
 toggle:'Openen / sluiten',move:'Openen / sluiten (tot loslaten)'};

// Describe release only for holds. Taps still run to the endpoint.
function coverActionLabel(action,gesture){
 if(gesture==='longpress'&&action==='open')return studioT('Openen (tot loslaten)');
 if(gesture==='longpress'&&action==='close')return studioT('Sluiten (tot loslaten)');
 return studioT(coverActionNames[action]||'Geen actie');
}

/** Target only the selected tile when testing an actual button. */
function selectedCover(pg){
 if(!panelDesign.deviceId||panelDesign.slot<2||DevicePages.pageKind(state,pg)!=='cover')return;
 return DevicePages.overviewDevices(pg).find(device=>device.id===panelDesign.deviceId);
}

/** Recover missing Stop bindings from the local catalogue without editing the saved page. */
function coverActionControls(pg){
 const devices=pg.devices||[];
 let stops;
 const members=devices.map(item=>{
  if(item.coverType!=='shutter'||item.actions[3])return item;
  stops??=new Map(DevicePages.coverDevices(catalog.devices).map(device=>[device.id,device.actions[3]]));
  const stop=stops.get(item.id);
  return stop?{...item,actions:[...item.actions.slice(0,3),stop]}:item;
 });
 return coverPageControls(members,pg);
}

/** Offer the intersection of supported actions, independently of the selected button. */
function coverActionFields(pg){
 const controls=coverActionControls(pg);
 const values=DevicePages.coverGestures(controls);
 return pageGestureFields(values,gesture=>DevicePages.coverOptions(controls,gesture),coverActionNames,
  'data-cover-press',!controls.groupMembers.length);
}

/** Apply one gesture to the page draft and refresh the selected button test. */
function changeCoverAction(input){
 const pg=page(),gesture=input.dataset.coverPress;
 if(panelDesign.draft||DevicePages.pageKind(state,pg)!=='cover'||!pg.devices?.length)return;
 const index=DevicePages.navigationGestures.indexOf(gesture);
 const controls=coverActionControls(pg);
 if(index<0||!DevicePages.coverOptions(controls,gesture).includes(input.value))return;
 const actions=DevicePages.coverGestures(controls);
 if(actions[index]===input.value)return;
 actions[index]=input.value;
 if(actions[3]!=='none')controls.groupMembers.forEach((member,i)=>{pg.devices[i].actions=member.actions;});
 applyCoverActions(pg.devices,pg.deviceGroups,actions);
 mark();
 const bar=$('.compose-tests');
 if(bar)bar.outerHTML=panelTestBar(panel(),pg);
}

/** Use the hardware gesture order in the inspector and in button tests. */
function moduleKeySummary(p,pg,template,part,device,gesture){
 const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
 if(link?.gesture===gesture)return studioT('Naar pagina')+' · '+(p.pages.find(q=>q.id===link.page)?.name||'');
 const key=fixedGestureKeys(p,pg).find(item=>item.button===part.button&&item.gesture===gesture);
 if(key?.name)return studioT(key.name);
 const none=studioT('Geen actie');
 if(device&&template.kind==='cover'){
  const action=DevicePages.coverGestures(device)[DevicePages.navigationGestures.indexOf(gesture)];
  return coverActionLabel(action,gesture);
 }
 if(device&&template.kind==='media'){
  const model=panelDesign.pending?.original===template?panelDesign.pending.values:template;
  const choice=DevicePages.mediaGestures(model)[DevicePages.navigationGestures.indexOf(gesture)];
  return DevicePages.mediaSupported(device,choice)?studioT(DevicePages.mediaPressNames[choice]):none;
 }
 if(device&&template.kind==='lamp'&&template.deviceType!=='socket'){
  const model=panelDesign.pending?.original===template?panelDesign.pending.values:template;
  const choice=DevicePages.lampGestures(model)[DevicePages.navigationGestures.indexOf(gesture)];
  return DevicePages.lampPressSupported(device,choice)?studioT(DevicePages.lampPressNames[choice]):none;
 }
 const direct=template.lampPress==='toggle'||template.deviceType==='socket';
 if(device&&template.kind==='lamp'){
  if(gesture==='click')return direct?studioT('Direct aan/uit schakelen'):studioT('Detailpagina');
  if(direct)return none;
  const codes=DevicePages.overviewShortcuts;
  if(gesture==='double'&&DevicePages.overviewShortcutAction(device,codes.primary))
   return studioT('Aan / uit');
  if(gesture==='longpress'&&DevicePages.overviewShortcutAction(device,codes.lower)&&DevicePages.overviewShortcutAction(device,codes.raise))
   return studioT('Dimmen');
 }
 return gesture==='click'?panelDesign.face||none:none;
}

/** Give the source tab the name of the actual choice for this module. */
function moduleSourceTitle(template){
 if(template.kind==='lamp')return ({room:'Ruimtes',socket:'Stekkers'})[template.deviceType]||'Lampen';
 return ({media:'Spelers',heat:'Kamers',cover:'Raambekleding',waste:'Afvalapp',energy:'Bronnen',
  weather:'Weerbron',car:'Auto',charger:'Laadpaal',incidents:'Storingen'})[template.kind]||'Apparaten';
}

/** Show the page or key name alongside the template badge. */
function panelCaption(title,subtitle,template){
 const badge=template?`<span class="module-badge"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4">
   <rect x="1.5" y="2" width="13" height="12" rx="2"/><path d="M2 6h12M7 6v8"/></svg>${studioT('Sjabloon')}</span>`:'';
 return `<div class="compose-caption module-caption"><div><small>${esc(subtitle)}</small><h2>${esc(title)}</h2></div>
  ${badge}</div>`;
}

/** Keep assigned keys inspectable without exposing editable press selectors on built-in modules. */
function moduleInspector(p,pg,part){
 const template=part.template,kind=template.kind,cmd=panelCommand;
 const values=panelDesign.pending?.original===template?panelDesign.pending.values:template;
 const selected=panelDesign.slot>=0;
 const sourceSection=kind==='charger'||kind==='car';
 const embedded=kind==='incidents';
 const settingsSource=sourceSection||embedded||kind==='waste';
 const openSource=sourceSection&&panelDesign.moduleTab==='source';
 const tab=settingsSource&&panelDesign.moduleTab==='source'?'actions':panelDesign.moduleTab||'actions';
 const readyMade=modulePageKinds.includes(kind);
 const showKey=selected&&!(readyMade&&tab==='actions');
 const heading=showKey?part.title+' · '+studioT(part.side?'Rechterknop':'Linkerknop'):pg.name;
 const source=moduleSourceTitle(template);
 const subtitle=showKey?pg.name:readyMade||template.name?.toLowerCase()===pg.name.toLowerCase()?studioT(pageTemplateTitles[kind]):template.name;
 const tabs=[['actions','Instellingen'],...(settingsSource?[]:[['source',source]]),['look','Weergave']];
 const header=panelCaption(heading,readyMade&&heading===subtitle?'':subtitle,template)+
  `<div class="compose-tabs" data-module-tabs>${tabs.map(([id,label])=>cmd('module-tab',studioT(label),id,'',`aria-pressed="${id===tab}"`)).join('')}</div>`;
 const sourceHost=`<div data-compose-devices="${esc(studioT(source))}" aria-busy="true"></div>`;
 if(tab==='source'||kind==='waste'&&panelDesign.draft&&tab==='actions')return header+sourceHost;
 if(tab==='look'){
  const displays=['buttons','Knopschermen',buttonLabelField(pg)];
  return header+moduleOptionsForm(template,values,moduleOptionSections(values,[displays],false));
 }
 const linkable=selected&&(DevicePages.shortcutSlot(state,p,pg,part.button)||DevicePages.navigationEntry(pg,part.button));
 const controls=linkable?panelLinkControls(p,pg,part):'';
 const fallback=pg.returnPage?returnPageField(DevicePages.navigable(state,p),pg,pg.returnPage):'';
 const inline=!panelDesign.draft;
 const sections=[];
 if(inline)sections.push(['general','Algemeen',panelPageNameField(pg)+pageDeleteControl(pg)],pageBrightnessSection(pg),pageButtonSection());
 if(readyMade){
  if(fallback)sections.push(['return','Terugkeerpagina',`<div data-compose-return>${fallback}</div>`]);
  sections.push(...moduleBehaviorSections(values));
  if(kind==='heat'){
   const rooms=DevicePages.overviewDevices(pg);
   const detail=rooms.length?pageTemplateField('Kamer','<select>'+rooms.map(room=>actionOption(room.id,room.name,rooms[0].id)).join('')+'</select>')+
    '<div data-lamp-layout></div>':studioT('Kamer toevoegen');
   sections.push(['detail','Detailpagina','<div data-heat-detail>'+detail+'</div>']);
  }
  if(kind==='cover')sections.push(['cover-actions','Knopacties',coverActionFields(pg)],
   ['detail','Detailpagina',`<div data-cover-layout data-lamp-layout>${lampLayoutControls()}</div>`]);
  if(embedded&&!inline||!sections.length&&!(sourceSection&&panelDesign.draft))sections.unshift(['general','Algemeen',panelPageNameField(pg)]);
  if(sourceSection){
   // A new page needs its source form even when collapsed, until placement succeeds.
   sections.push(['source',source,panelDesign.draft?sourceHost:
    `<div data-module-source>${openSource?sourceHost:''}</div>`]);
  }
  if(controls)sections.push(['link','Naar pagina',controls]);
  const initialSection=editor?.inlinePageButton?'shortcut':panelDesign.destination?'link':openSource?'source':
   embedded&&panelDesign.draft&&panelDesign.moduleTab==='source'?'incident-categories':
   kind==='weather'&&selected?'weather-actions':undefined;
  if(embedded)sections.push(...incidentPlacementFields(panelDesign.draft?.page||pg,p,true));
  const fields=screenEditorSections('module-settings',sections,{openFirst:false,initialSection});
  if(embedded&&!inline)return header+`<div class="compose-inline" data-compose-devices="${esc(studioT(source))}">
   <form id="place-incident-template">${fields}</form></div>`;
  // The source owns its form and must remain outside the appearance form.
  const content=inline||sourceSection?`<div class="compose-inline" ${inline?'data-page-options':''}>${fields}</div>`:fields;
  return header+(sourceSection||inline&&['cover','heat'].includes(kind)?content:moduleOptionsForm(template,values,content));
 }
 const device=selected&&pg.devices?.length&&DevicePages.overviewDevices(pg).find(item=>item.id===panelDesign.deviceId);
 const summary=selected?moduleKeySummary(p,pg,values,part,device,'click'):'';
 const result=selected?`<div class="compose-result"><strong>${esc(device?.name||panelDesign.face||pg.name)}</strong>
  ${summary!==panelDesign.face&&!controls?`<span>${esc(summary)}</span>`:''}
  ${!controls||kind==='incidents'||device?`<small>${studioT('Vast in sjabloon')}</small>`:''}</div>${controls}`:
  '<div class="module-assignments" data-module-assignments></div>';
 const navigation=fallback?`<div class="page-appearance" data-compose-return>${fallback}</div>`:'';
 const settings=inline?`<div class="compose-inline" data-page-options>${screenEditorSections('module-settings',sections,
  {openFirst:false,initialSection:editor?.inlinePageButton?'shortcut':undefined})}</div>`:'';
 return header+settings+result+navigation+moduleOptionsForm(template,values,moduleActionFields(values));
}

/** Render the same controls for module shortcuts and page settings. */
function moduleOptionsForm(template,values,fields){
 return fields||panelDesign.pending?`<form data-compose-options>
 <input type="hidden" name="kind" value="${esc(template.kind)}">${fields}
 <div class="compose-apply" hidden>
 <button type="submit" hidden>${studioT('Opslaan')}</button></div></form>`:'';
}

/** Read the real rendered button assignments, including custom labels and hardware gaps. */
function showModuleAssignments(p,pg,nodes,keys,extra){
 const list=document.querySelector('[data-module-assignments]');
 if(!list)return;
 const rows=[];
 nodes.forEach((node,i)=>{
  if(!node)return;
  const entry=DevicePages.activeNavigationEntry(state,p,pg,keys[i]);
  const destination=entry&&p.pages.find(q=>q.id===entry.page);
  const names=extra.filter(key=>key.button===keys[i]&&key.name).map(key=>studioT(key.name));
  const label=destination?.name||node.dataset.faceLabel||names.join(' · ')||node.textContent?.trim();
  if(!label||label===studioT('Geen actie'))return;
  const position=panelKeyLabel(i);
  rows.push(`<div><span>${esc(position)}</span><strong>${esc(label)}</strong></div>`);
 });
 list.innerHTML=rows.length?`<small>${studioT('Vast in sjabloon')}</small>${rows.join('')}`:'';
 list.hidden=!rows.length;
}

/** Keep assigned actions editable and offer one add menu for an empty gesture. */
function panelKeyActions(p,pg,part,gesture,face,link){
 const main=part.slot<0,side=part.side;
 if(main&&gesture==='click'&&pg.mainSheets?.length&&!pg.mainSheetsPaused)
  return '<p>'+studioT(side?'Volgend hoofdscherm':'Vorig hoofdscherm')+'</p>';
 if(link?.gesture===gesture||panelDesign.destination)return panelLinkControls(p,pg,part);
 if(gesture==='longpress'&&face&&!ButtonFaces.canAssignLongPress(face,side))
  return `<p>${studioT('Stel herhalen in bij 1× indrukken.')}</p>`;
 if(editor?.inlineKey&&ButtonFaces.action(face,side,gesture)!=='none')return buttonActionEditor(face,side,gesture);
 return panelActionMenu(main,gesture,face,side,link,!editor&&!!vacantPanelKey(p,pg,panelDesign.slot));
}

/** Share the choices and module eligibility between the inspector and footer. */
function panelActionMenu(main,gesture,face,side,link,vacant){
 const modes=availableButtonModes(main,gesture).filter(([id])=>id!=='none'&&(link||id!=='page')&&
  !(id==='adjust'&&gesture==='click'&&face&&studioActionLocked(ButtonFaces.action(face,side,'longpress'))));
 const items=(vacant?panelCommand('link-module',studioT('Kant-en-klare module toevoegen'),'','',panel().pages.length>=DevicePages.MAX_PAGES?'disabled':''):'')+
  (!link?panelCommand('destination',studioT('Naar pagina')):'')+
  modes.map(([id,label])=>panelCommand('choose-action',studioT(label),id)).join('');
 return studioAddMenu(items,studioT('Actie kiezen'));
}

/** Show only the settings for the selected key, tab and press type. */
function inspectButton(p,pg,part){
 if(!part.design&&part.template?.kind==='switch')return designGestures(panelLinkControls(p,pg,part));
 const gesture=panelDesign.gesture||'click';
 const link=DevicePages.navigationEntry(pg,part.button);
 const draft=editor?.inlineKey?editor:null;
 const face=draft?buttonActionDraft():part.slot<0?part.design?.mainButtons:part.design;
 const group=draft?.moduleGroup||'actions';
 const tabs=[['actions','Acties']];
 if(part.slot>=0)tabs.push(['display','Weergave'],['lighting','Statuslampje']);
 else if(mainButtonRgbAvailable())tabs.push(['lighting','Knopverlichting']);
 const fields=group==='actions'?designGestures(panelKeyActions(p,pg,part,gesture,face,link)):
  part.slot<0?mainKeyLighting(buttonActionDraft(),part.side,true):moduleEditor(draft.item);
 return `<div class="compose-tabs">${tabs.map(([id,label])=>panelCommand('properties',studioT(label),id,'',`aria-pressed="${id===group}"`)).join('')}</div>
  ${draft?`<div class="compose-inline" id="module-settings">${fields}
   </div>`:fields}`;
}

/** Refresh the panel illustration without replacing the input being edited. */
function refreshPanelKeyPreview(){
 if(editor?.inlinePageButton||editor?.drawTemplateButton){
  const preview=$(editor.drawTemplateButton?'#modal [data-compose-canvas]':'[data-page-button-preview]');
  if(preview)preview.innerHTML=defaultButtonPreview();
  return;
 }
 const box=$('[data-compose-canvas]');
 if(box&&editor?.inlineKey)box.innerHTML=panelCanvas(panel(),page());
}

/** Retain edits across keys, pages and live preview without committing to the controller. */
function leavePanelEditor(next){
 if(!editor?.placement)return next();
 if(inlineDesignChanged()){
  if(!applyDesignEditor())return;
  editor=null;
  persist();
 }else editor=null;
 return next();
}

/** Only a populated, editable bar key can be cleared as a whole. */
function selectedPanelButton(p,pg){
 if(panelDesign.mode!=='edit'||panelDesign.slot<2||DevicePages.pageKind(state,pg)!=='fixed'||editor?.defaultButton||
    editor?.inlineScreen||editor?.moduleGroup==='display')return;
 const part=panelPart(p,pg,panelDesign.slot);
 const {button,side,design}=part;
 if(!button||pg.deviceLinks?.[button-1]||design?.nativeViews?.[side])return;
 const link=DevicePages.navigationEntry(pg,button);
 if(link?.templateButton)return;
 const draft=editor?.inlineKey&&editor.placement?.slot===part.slot&&editor.moduleSide===side?editor.item:null;
 const actions=DevicePages.navigationGestures.map(gesture=>ButtonFaces.action(draft||design,side,gesture)).filter(action=>action!=='none');
 if(pg.templateId&&(link||actions.length||ButtonFaces.measurement(design,side)))return;
 if(actions.some(action=>studioActionLocked(action)))return;
 if(link||actions.length||design&&(!DevicePages.shortcutSlot(state,p,pg,button)||design.backgroundIds?.[side]||
    Object.values(design.ledColors?.[side]||{}).some(Boolean)))return part;
}

/** Restore the originating key when leaving a module wizard without creating the page. */
function restoreModuleKey(){
 const source=panelDesign.draft?.shortcutSource||panelDesign.shortcutSource;
 if(!source||source.page!==page().id)return false;
 inspectDesignKey(DevicePages.navigationKeys(panel()).indexOf(source.button));
 return true;
}

/** Reject occupied keys both when opening the menu and when committing the module. */
function vacantPanelKey(p,pg,index){
 if(index<0||DevicePages.pageKind(state,pg)!=='fixed'||!pg.enabled)return;
 const part=panelPart(p,pg,index);
 const {button,side,design}=part;
 if(!button||pg.deviceLinks?.[button-1]||DevicePages.navigationEntry(pg,button))return;
 if(index<2){
  if(pg.mainSheets?.length&&!pg.mainSheetsPaused)return;
  if(design?.mainButtons&&DevicePages.navigationGestures.some(g=>ButtonFaces.action(design.mainButtons,side,g)!=='none'))return;
 }else if(design?.nativeViews?.[side]||design?.backgroundIds?.[side]||Object.values(design?.ledColors?.[side]||{}).some(Boolean)||
    !DevicePages.shortcutSlot(state,p,pg,button))return;
 return part;
}

/** Clear one key and its route together, preserving the adjacent key. */
function clearPanelButton(p,pg){
 const part=selectedPanelButton(p,pg);
 if(!part)return;
 const {slot,side,design,button,index}=part;
 const reset=pg.templateId?prepareFixedButtonReset(p,pg,button):design&&stagePanelButton(p,pg,slot,side,design);
 if(reset===false)return;
 if(reset)reset();
 if(pg.navigation){
  delete pg.navigation[button];
  if(!Object.keys(pg.navigation).length)delete pg.navigation;
 }
 panelDesign={mode:'edit',slot:index,gesture:'click'};
 mark();
 render();
}

/** Use the link shown under Actions, including local shortcuts on a fixed module. */
function selectedPanelLink(p,pg){
 if(panelDesign.mode!=='edit'||panelDesign.slot<0||editor?.defaultButton||editor?.inlineScreen||
    (editor?.moduleGroup||'actions')!=='actions'||(panelDesign.moduleTab||'actions')!=='actions')return;
 if(panelDesign.slot<2&&pg.mainSheets?.length&&!pg.mainSheetsPaused&&(panelDesign.gesture||'click')==='click')return;
 const {button}=panelPart(p,pg,panelDesign.slot);
 const link=DevicePages.navigationEntry(pg,button);
 if(link&&(!DevicePages.designTemplate(DevicePages.pageKind(state,pg))||link.gesture===(panelDesign.gesture||'click')))return link;
}

/** Keep both the trash and the confirmation next to the panel, outside the inspector. */
function panelLinkTools(){
 if(panelDesign.removing)return panelCommand('unlink',studioT('Koppeling verwijderen'),'','danger')+
  panelCommand('cancel-link',studioT('Annuleren'));
 return studioTrashButton(1,'data-action="compose-remove-link"',studioT('Koppeling verwijderen'))+screenAddMenu('');
}

/** Enable insertion for the editable surface, independently of the object selection. */
function panelObjectControls(){
 if(editor?.defaultButton)return freeButtonAddMenu(editor.item,0)||fixedButtonTrash();
 if(editor?.inlineScreen)return mainScreenTrashButton()+screenObjectToolbar(editor.item)+
  panelObjectListButton('data-action="screen-overview"')+screenMultiSelectButton()+screenLayerControls();
 if(editor?.inlineKey&&editor.kind==='modules'&&editor.moduleGroup==='display'){
  const tools=freeButtonAddMenu(editor.item,editor.moduleSide??0);
  return tools||fixedButtonTrash()+screenAddMenu('');
 }
 if(selectedPanelLink(panel(),page()))return panelLinkTools();
 const empty=!editor&&panelDesign.mode==='edit'&&vacantPanelKey(panel(),page(),panelDesign.slot);
 if(empty){
  const main=empty.slot<0;
  return screenTrashButton(0)+panelActionMenu(main,panelDesign.gesture||'click',main?empty.design?.mainButtons:empty.design,empty.side,null,true);
 }
 const selected=selectedPanelButton(panel(),page());
 return (selected?studioTrashButton(1,'data-action="compose-clear-button"',studioT('Knop leegmaken')):screenTrashButton(0))+screenAddMenu('');
}

/** Keep only the tested detail interactive. Returning to the overview restores key selection. */
function panelTestDetail(p,pg){
 if(panelDesign.mode!=='edit'||panelDesign.testPage!==pg.id)return false;
 if(panelDesign.testGesture||activePreviewSubview(p,pg,false)||panelPreviewParts.has(previewHistoryKey(p,false)))return true;
 if(DevicePages.pageKind(state,pg)==='incidents')return Boolean(incidentPreviewCursors.get(pg)?.category);
 return Boolean(pg.devices?.length&&devicePagePreviewState.id===p.id+':'+pg.id&&devicePagePreviewState.selected);
}

/** Show only controls relevant to the selection below the shared toolbar. */
function panelDesignView(p,pg,remote){
 const mode=panelDesign.mode;
 const toolbar=panelDesignToolbar(p,pg);
 if(mode==='sample')return toolbar+panelSample(p,pg);
 const editable=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
 if(editable)prepareAssignedPanelAction(p,pg);
 return `${toolbar}
  <div class="compose-work"><section class="box previewbox panel-page-preview">${panelDesignPreview(p,pg,editable)}
  </section><section class="box compose-inspector" tabindex="-1">
   ${mode==='manage'?panelOptions(p,remote):panelInspector(p,pg,editable)}
   </section></div>`;
}

/** Redraw just the test surface when the active device form must keep its rows and focus. */
function refreshPanelTestPreview(p,pg){
 const preview=document.querySelector('#app .panel-page-preview');
 if(!preview||!panelTestDetail(p,pg)&&!preview.querySelector('[data-action="compose-end-test"]'))return;
 preview.innerHTML=panelDesignPreview(p,pg,DevicePages.designTemplate(DevicePages.pageKind(state,pg)));
 mountDesignKeys();
}

/** Render the same page picker, simulated keys and test controls with or without an open device form. */
function panelDesignPreview(p,pg,editable){
 const mode=panelDesign.mode,cmd=panelCommand,detail=panelTestDetail(p,pg);
 const draft=panelDesign.draft;
 const tools=!draft&&mode==='edit'?(editable?panelObjectControls():selectedPanelLink(p,pg)?panelLinkTools():''):'';
 const preview=draft?deviceHTML(p,draft.page):detail||!editable?deviceHTML(p,pg,false,detail):panelCanvas(p,pg);
 return `${designPagePicker(p,draft?.page||pg)}
   <div class="previewwrap" data-compose-canvas ${draft?'inert':''}>${preview}</div>
   ${(mode==='edit'||mode==='page-settings')&&(!detail||coverDetailCursor(p,pg))?panelTestBar(p,pg):''}
   ${draft?'':detail?`<div class="compose-foot">${cmd('end-test','← '+studioT('Terug'))}</div>`:tools?`<div class="compose-foot">${tools}</div>`:''}`;
}

/** Validate changes with the same model used for placing a template, including shared incident pages. */
function commitPanelPages(p,pages,selected,layout={},applyAppearance){
 const candidate={...p,...layout,pages};
 const error=panelPagesError(p,candidate);
 if(error){toast(studioError(error));return false;}
 const renamed=pages.find(pg=>pg.id===selected&&p.pages.some(old=>old.id===pg.id&&old.name!==pg.name));
 if(applyAppearance)applyAppearance();
 Object.assign(p,candidate);
 if(renamed&&DevicePages.resolve(state,renamed.templateId)?.kind==='car')
  DevicePages.syncCarNames(state,p,{page:renamed,name:renamed.name});
 panelDesign={mode:panelDesign.mode==='manage'&&layout.count!==undefined?'manage':'edit',slot:-1};
 mark();
 selectPage(selected);
 return true;
}

/** Name an empty or linked page, or rename the current page. */
function namePanelPage(p,pg,operation){
 const rename=operation==='rename',link=operation==='link-new';
 const origin=page(),button=DevicePages.navigationKeys(p)[panelDesign.slot];
 const title=studioT(rename?'Naam wijzigen':link?'Nieuwe pagina koppelen':'Lege pagina');
 const name=rename?pg.name:'';
 modal(title,p.name,`<form id="compose-name">
  ${panelCaptionField('Paginanaam',`<input name="name" maxlength="80" required value="${esc(name)}">`)}
  </form>`,
  `<button data-action="close">${studioT('Annuleren')}</button><button type="submit" form="compose-name" class="primary">${studioT('Opslaan')}</button>`);
 const form=$('#compose-name');
 form.elements.namedItem('name').select();
 form.onsubmit=event=>{
  event.preventDefault();
  const nextName=form.elements.namedItem('name').value.trim();
  if(!nextName||panel()!==p||page()!==origin||!p.pages.includes(pg))return;
  const next=rename?{...pg}:{enabled:true,screen:null,modules:Array(p.count).fill(null)};
  if(!rename){next.id=newStudioUuid();delete next.canvasPosition;}
  next.name=nextName;
  const pages=link?linkedPageDraft(p,pg,next,button):rename?p.pages.map(q=>q===pg?next:q):[...p.pages,next];
  const from=link&&pages.find(q=>q.id===pg.id);
  const appearance=from&&from.navigation[button].gesture==='click'?prepareShortcutCopy(p,from,button,next):undefined;
  if(appearance===false)return;
  if(appearance)from.navigation[button].localButton=true;
  if(commitPanelPages(p,pages,next.id,{},appearance))closeModal();
 };
}

/** Return a new placement without mutating the previous page or any templates. */
function withPanelPart(pg,slot,id){
 if(slot<0)return {...pg,screen:id};
 const modules=pg.modules.slice();
 while(modules.length<=slot)modules.push(null);
 modules[slot]=id;
 return {...pg,modules};
}

/** Open the main display on the first render, without resetting a selection or an existing draft. */
function prepareDefaultPanelScreen(p,pg){
 if(editor||pg.buttonSheetOf||panelDesign.buttonList||panelDesign.mode!=='edit'||panelDesign.slot!==-1||!DevicePages.designTemplate(DevicePages.pageKind(state,pg)))return;
 preparePanelPart(p,pg,panelPart(p,pg,-1),false);
}

/** Refresh source names without replacing the user's selected object or stealing focus. */
async function refreshPanelObjectNames(draft){
 if(!catalog.selectiveLive||catalog.complete||!draft.item.elements.some(element=>element.source))return;
 if(!await ensureEditorCatalogue()||editor!==draft||draft.screenSelection||draft.selectByTap)return;
 const props=$('.compose-screen .editorprops');
 if(props&&!props.contains(document.activeElement))props.innerHTML=screenSelectionProps(draft.item);
}

/** Attach the validated editor to the current panel without triggering another render. */
function preparePanelPart(p,pg,part,copy){
 const {design,slot,kind,side,index,template}=part;
 if(panel()!==p||page()!==pg||template&&(copy||!design&&template.kind!=='fixed'))return;
 const fresh=copy||!design;
 // A new panel bar has no sample text on either physical key.
 const blank=kind==='modules'&&!design?{left:'',right:''}:null;
 prepareDesignDraft(design?.id,kind,fresh,blank);
 if(fresh){
  const id=editor.item.id;
  if(copy)editor.item=structuredClone({...design,id});
  if(copy&&kind==='modules'){editor.item.topLabels=DisplayModel.topLabels(design);delete editor.item.top;}
  editor.item.name=(pg.name+' · '+part.title).slice(0,50);
  editor.original=JSON.stringify(editor.item);
 }
 editor.placement={panel:p.id,page:pg.id,slot,mainCanvas:index<0,previous:design?.id,template:pg.templateId};
 if(kind==='modules')editor.moduleSide=side;
 if(kind==='screens'&&index<0){
  editor.inlineKey=true;
  editor.inlineScreen=true;
  panelDesign={mode:'edit',slot:-1};
  void refreshPanelObjectNames(editor);
 }
 if(index>=0){
  editor.inlineKey=true;
  panelDesign.mode='edit';
  panelDesign.slot=index;
  const gesture=panelDesign.gesture||'click';
  editor.moduleGroup=part.group||'actions';
  editor.screenSections={...editor.screenSections,['module-actions-'+side]:gesture,keys:part.group==='lighting'?'lighting':gesture};
 }
 if(kind==='screens'&&index>=0){editor.editMainButtons=true;editor.mainButtonSide=side;}
 return true;
}

/** Render a part selected explicitly in the panel preview. */
function editPanelPart(p,pg,part,copy){
 if(preparePanelPart(p,pg,part,copy))editorRender();
}

/** Check the target again before committing a pending editor to a panel. */
function placementCurrent(placement){
 const p=panel(),pg=page();
 if(!p||p.id!==placement.panel||pg?.id!==placement.page||pg.templateId!==placement.template||placement.slot>=p.count)return false;
 if(placement.defaultButton)return true;
 return panelPart(p,pg,placement.slot<0?(placement.mainCanvas?-1:0):placement.slot*2+2).design?.id===placement.previous;
}

/** Bind only newly created designs, after the existing editor has validated the full draft. */
function attachPanelPart(placement,id){
 const p=panel(),pg=page();
 const template=DevicePages.resolve(state,pg.templateId);
 if(template?.kind==='fixed'){
  const change=pageTemplateDraft(pg,template,withPanelPart(template,placement.slot,id));
  state.pageTemplates=change.pageTemplates;
  pg.templateId=placement.template=change.item.id;
 }
 Object.assign(pg,withPanelPart(pg,placement.slot,id));
 p.dirty=true;
}

/** Handle only panel workspace commands. Direct device commands stay in the live preview. */
async function panelDesignAction(b,command,value){
 if(view!=='config'||!panel())return;
 const p=panel(),pg=page();
 if(panelDesign.removing&&command!=='unlink')panelDesign.removing=false;
 if(['add-main-sheet','remove-main-sheet','confirm-main-sheet','main-earlier','main-later','select-main-sheet'].includes(command)){
  return leavePanelEditor(()=>{
   const root=DevicePages.buttonSheets(p,pg)[0];
   if(pg!==root)pageId=root.id;
   return changeMainSheets(p,root,command,value);
  });
 }
 if(command==='remove-sheet'){
  if(pg.buttonSheetOf&&panelDesign.mode==='edit')askRemovePanelPage(pg.id);
  return;
 }
 if(command==='sheet-icon')return openIconPicker('sheet-icon',icon=>setSheetAppearance(pg,'icon',icon));
 if(command==='sheet-reset')return setSheetAppearance(pg,'icon','');
 if(p.count&&(command==='add-sheet'||command==='select'&&Number(value)===2*p.count)&&
    DevicePages.buttonSheets(p,pg).length>1){
  return leavePanelEditor(()=>{
   if(command==='add-sheet')return changeButtonSheets(p,pg,'add');
   // The generated key shares the parent appearance and never edits the underlying module.
   panelDesign={mode:'edit',slot:-1,buttonList:true,sheetKeyPage:pg.id,sheetStyleOpen:true};
   render();
   focusDesignSettings();
  });
 }
 // Page settings and main keys always belong to the parent, including from the last sheet.
 if(pg.buttonSheetOf&&(command==='screen-settings'||command==='object-list'||command==='select'&&Number(value)<2)){
  return leavePanelEditor(()=>{
   pageId=pg.buttonSheetOf;
   panelDesign={mode:'edit',slot:-1};
   return panelDesignAction(b,command,value);
  });
 }
 if(command==='settings-tab'){
  if(!editor?.inlinePageButton||!['style','objects'].includes(value))return;
  if(value==='objects')return openFreeObjectList();
  const free=value==='style'&&activeFreeButtonLayout(editor.item,0);
  if(free?.objects?.length&&!editor.buttonBackgroundOpen?.[0]&&!freeIndices(0,free.objects.length).length)
   selectFreeField(0);
  return showDefaultButtonTab(value);
 }
 if(command==='screen-settings'){
  if(!DevicePages.designTemplate(DevicePages.pageKind(state,pg))||panelDesign.mode==='page-settings')return;
  if(panelDesign.pending||$('#app [data-compose-devices]')?.sourceChanged?.()){
   if(!await stagePanelFields()||panel()?.id!==p.id||page()?.id!==pg.id)return;
  }
  return leavePanelEditor(()=>{
   panelDesign={mode:'page-settings',slot:-1};
   render();
   focusDesignSettings();
  });
 }
 if(command==='buttons'||command==='collapse-key'){
  if(!DevicePages.designTemplate(DevicePages.pageKind(state,pg))||panelDesign.buttonList&&!(command==='collapse-key'&&sheetKeySelected(pg)))return;
  if(command==='buttons'&&panelDesign.slot>=0)return;
  return leavePanelEditor(()=>{
   panelDesign={mode:'edit',slot:-1,buttonList:true};
   render();
   focusDesignSettings();
  });
 }
 if(command==='object-list'){
  if(editor?.inlineScreen){
   if(DevicePages.designTemplate(DevicePages.pageKind(state,pg))){
    editor.selectByTap=false;
    setScreenSelection([]);
    render();
   }
   return;
  }
  return leavePanelEditor(()=>{
   const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
   panelDesign={mode:'edit',slot:-1,moduleTab:panelDesign.moduleTab||'actions'};
   if(fixed)prepareDefaultPanelScreen(p,pg);
   render();
   focusDesignSettings();
  });
 }
 if(editor?.inlinePageButton&&command==='module-tab'&&value==='actions')return;
 if(command==='test-key')return testSelectedKey(p,pg,value,b);
 // Tabs and press types share one draft. Only validate when leaving the key or saving.
 if(command==='gesture'){
  if(DevicePages.navigationGestures.includes(value)){
   panelDesign.gesture=value;
   panelDesign.destination=panelDesign.removing=false;
   render();
   document.querySelector?.('details[name="screen-editor-panel-gesture"][open] > summary')?.focus({preventScroll:true});
  }
  return;
 }
 // A different press can already have an unfinished action in this same draft.
 if(command==='choose-action'){
  const draft=editor,gesture=panelDesign.gesture||'click',slot=panelDesign.slot;
  const part=panelPart(p,pg,slot);
  if(!availableButtonModes(part.slot<0,gesture).some(([id])=>id===value))return;
  const choose=()=>{
   if(editor!==draft||panelDesign.slot!==slot||(panelDesign.gesture||'click')!==gesture||page()!==pg)return;
   panelDesign.destination=false;
   if(!editor)editPanelPart(p,pg,{...part,group:'actions'},false);
   if(editor?.inlineKey)changeButtonAction(b,gesture==='click'?String(part.side):part.side+'-'+gesture,value);
  };
  if(value==='choose-flow')await openWithEditorCatalogue(b,choose);
  else choose();
  return;
 }
 if(editor?.inlineKey){
  // Let the user inspect settings and return to the same selection without closing the draft.
  if(editor.inlineScreen&&(command==='manage'||panelDesign.mode==='manage'&&
     (command==='back'||command==='edit'||command==='select'&&Number(value)<0))){
   showPanelDesign(panelDesign.mode==='manage'?'edit':'manage');
   focusDesignSettings();
   return;
  }
  if(command==='properties'){
   if(value===editor.moduleGroup)return;
   editor.moduleGroup=value;
   render();
   return;
  }
  if(command==='cancel-key'){
   editor=null;
   render();
   return;
  }
  return leavePanelEditor(()=>panelDesignAction(b,command,value));
 }
 if(editor?.placement){
  return leavePanelEditor(()=>{
   if(command!=='back'&&command!=='edit')showPanelDesign(command);
  });
 }
 const part=panelPart(p,pg,Math.max(0,panelDesign.slot));
 switch(command){
  case 'link-module':
   if(p.pages.length>=DevicePages.MAX_PAGES||!vacantPanelKey(p,pg,panelDesign.slot))return;
   panelDesign={mode:'add',slot:-1,shortcutSource:{page:pg.id,button:part.button,gesture:panelDesign.gesture||'click'}};
   render();
   focusDesignSettings();
   break;
  case 'back':
   if(restoreModuleKey())break;
   showPanelDesign(panelDesign.mode==='sample'?'manage':panelDesign.draft?'add':'edit');break;
  case 'sample':panelDesign={mode:'sample',slot:-1,bars:panelDesign.bars??p.count};render();break;
  case 'exercise':panelDesign.exercise=!panelDesign.exercise;panelDesign.sheet=0;render();break;
  case 'previous-sheet':case 'more':stepPanelSheet(command==='more'?1:-1);break;
  case 'earlier':case 'later':moveDesignPage(p,pg,command==='earlier'?-1:1);break;
  case 'open':
   if(p.pages.some(q=>q.id===value)){
    panelDesign={mode:'edit',slot:-1};
    navigatePreviewTo(p,value,false);
   }
   break;
  case 'sides':showPanelDesign(command,panelDesign.slot);break;
  case 'take-side':
   takeDesignSide(p,pg,part,b.dataset.sourcePage,Number(value));break;
  case 'link-new':namePanelPage(p,pg,command);break;
  case 'manage':
   showPanelDesign(panelDesign.mode==='manage'?'edit':'manage',panelDesign.slot);
   focusDesignSettings();
   break;
  case 'destination':case 'cancel-link':case 'remove-link':
   panelDesign.destination=command==='destination';
   panelDesign.removing=command==='remove-link';
   render();break;
  case 'codes':
   showPanelDesign('manage');
   revealPanelPinSettings();break;
  case 'add':showPanelDesign(command);focusDesignSettings();break;
  case 'end-test':{
   if(!panelTestDetail(p,pg))return;
   if(devicePagePreviewState.id===p.id+':'+pg.id)devicePagePreviewState={id:null,sheet:0,selected:null,mode:null};
   if(DevicePages.pageKind(state,pg)==='incidents')incidentPreviewCursors.delete(pg);
   const key=previewHistoryKey(p,false);
   panelPreviewParts.delete(key);
   panelPreviewLocations.delete(key);
   const history=panelPreviewHistory.get(key);
   while(history?.length&&history.at(-1).page===pg.id)history.pop();
   delete panelDesign.testPage;
   render();
   break;
  }
  case 'edit':showPanelDesign(command);break;
  case 'select':
   if(Number(value)<0){
    if(!DevicePages.designTemplate(DevicePages.pageKind(state,pg)))return;
    editPanelPart(p,pg,panelPart(p,pg,-1),false);
    focusDesignSettings();
   }
   else inspectDesignKey(Number(value));
   break;
  case 'module-tab':{
   if(!part.template||!['actions','source','look'].includes(value)||value===(panelDesign.moduleTab||'actions'))return;
   if(panelDesign.pending?.error)return panelFormError($('#app [data-compose-options]'),panelDesign.pending.error);
   panelDesign={...panelDesign,moduleTab:value};
   render();
   break;
  }
  case 'properties':
   if(value==='actions'&&panelDesign.destination){
    panelDesign.destination=false;
    render();
    break;
   }
   panelDesign.destination=false;
   if(value==='actions'){
    const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
    if(link?.gesture===(panelDesign.gesture||'click')||b.getAttribute('aria-pressed')==='true')break;
   }
   editPanelPart(p,pg,{...part,group:value},false);
   break;
  case 'module':return startModulePage(b,p,pg);
  case 'copy':return openPageCopy(p);
  case 'blank':case 'rename':namePanelPage(p,pg,command);break;
  case 'clear-button':clearPanelButton(p,pg);break;
  case 'clear':
   if(!part.template)commitPanelPages(p,p.pages.map(q=>q===pg?withPanelPart(pg,part.slot,null):q),pg.id);
   break;
  case 'unlink':
   if(!selectedPanelLink(p,pg))return;
   panelDesign.destination=panelDesign.removing=false;
   updatePanelLink(pg,part.button);
   break;
 }
}

/** Route selection changes through the existing page and wire handlers. */
function panelDesignChange(input){
 if(input.hasAttribute('data-compose-page')&&(panelDesign.draft||panelDesign.pending||$('#app [data-compose-devices]')?.sourceChanged?.())){
  const value=input.value;
  input.value=panelDesign.draft?.page.id||page().id;
  return stagePanelFields().then(ok=>{
   const picker=$('#app [data-compose-page]');
   if(ok&&picker){picker.value=value;panelDesignChange(picker);}
  });
 }
 const p=panel(),pg=page(),value=input.value;
 if(input.hasAttribute('data-main-sheet'))return panelDesignAction(input,'select-main-sheet',value);
 if(input.hasAttribute('data-main-sheets')){
  const enabled=input.checked;
  input.checked=!enabled;
  if(panelDesign.mode==='page-settings')return leavePanelEditor(()=>changeMainSheets(p,pg,enabled?'enable':'disable'));
  return;
 }
 if(input.hasAttribute('data-button-label-position')){
  const target=panelDesign.draft?.page||pg;
  if(!['top','bottom'].includes(value))return;
  target.buttonLabelPosition=value;
  const preview=$('[data-compose-canvas] .device');
  if(preview)preview.dataset.labelPosition=value;
  if(!panelDesign.draft)mark();
  return;
 }
 if(input.hasAttribute('data-sheet-label')){
  const text=previewSheetLabel(input);
  input.defaultValue=input.value=text;
  return setSheetAppearance(pg,'label',text);
 }
 if(input.hasAttribute('data-sheet-light')){
  const key=input.dataset.sheetLight;
  if(key==='pulse'||key==='pulseScreen')return setSheetAppearance(pg,key,input.checked);
  if(key==='offColorId'||key==='pulseColorId')return setSheetAppearance(pg,key,value);
  return;
 }
 if(input.hasAttribute('data-sheet-color'))return setSheetAppearance(pg,input.dataset.sheetColor,value);
 if(input.hasAttribute('data-compose-sheets')){
  const enable=input.checked;
  input.checked=!enable;
  if(panelDesign.mode!=='page-settings'||DevicePages.pageKind(state,pg)!=='fixed'||pg.buttonSheetOf||enable===(DevicePages.buttonSheets(p,pg).length>1))return;
  return leavePanelEditor(()=>changeButtonSheets(p,pg,enable?'enable':'disable'));
 }
 if(input.hasAttribute('data-compose-title')){
  // A new module owns a temporary page until placement validates all required settings.
  const draft=panelDesign.draft?.page;
  const target=draft||pg;
  if(!draft&&panelDesign.mode!=='page-settings'&&!editor?.defaultButton&&(panelDesign.mode!=='edit'||DevicePages.designTemplate(DevicePages.pageKind(state,pg))))return;
  const name=value.trim();
  input.value=target.name;
  if(!name||name===target.name||name.length>80)return;
  const error=!draft&&panelPagesError(p,{...p,pages:p.pages.map(q=>q===pg?{...q,name}:q)});
  if(error)return toast(studioError(error));
  if(!draft&&!pg.templateId&&editor)editor.defaultName=name;
  if(!draft&&editor&&!pg.templateId&&!pg.defaultButton&&!inlineDesignChanged()){
   editor.item.left=defaultFaceText(name);
   const layout=editor.item.buttonLayouts[0];
   layout.textFit=defaultFaceFit(editor.item.left,layout);
   editor.original=JSON.stringify(editor.item);
   const label=$('[data-face-text]');
   if(label)label.value=editor.item.left;
   refreshPanelKeyPreview();
  }
  input.defaultValue=input.value=target.name=name;
  if(!draft&&DevicePages.resolve(state,pg.templateId)?.kind==='car'){
   DevicePages.syncCarNames(state,p,{page:pg,name});
   if(editor?.defaultButton){
    editor.defaultName=name;
    const label=DevicePages.shortcutLabel(name);
    if(editor.item.buttonLayouts?.[0]?.type===1)editor.item.left=label;
    else if(DevicePages.carButtonTitle(editor.item))editor.item.topLabels[0]=label;
   }
  }
  const caption=$('#app .compose-inspector > .compose-caption h2');
  if(caption)caption.textContent=name;
  const option=$('[data-compose-page]')?.selectedOptions?.[0];
  if(option)option.textContent=draft?name:designPageLabel(target,reachableDesignPages(p));
  const preview=$('[data-compose-canvas] [data-compose-preview-title]');
  if(preview)preview.textContent=name;
  if(!draft)mark();
  return;
 }
 if(input.hasAttribute('data-compose-start-page')){
  if(panelDesign.mode==='manage')choosePanelStartPage(p,value);
  input.value=DevicePages.startPage(p,state)?.id||'';
  return;
 }
 if(input.hasAttribute('data-compose-page')){
  input.value=pg.id;

  if(!p.pages.some(q=>q.id===value))return;
  return leavePanelEditor(()=>{
   panelDesign.slot=-1;
   if(panelDesign.mode==='sample'){panelDesign.sheet=0;panelDesign.exercise=false;}
   else panelDesign={mode:'edit',slot:-1};
   if(panelDesign.mode==='sample'||value===pg.id)selectPage(value);
   else navigatePreviewTo(p,value,false);
  });
 }
 if(input.hasAttribute('data-compose-bars')){
  const count=Number(value);
  if(!Number.isInteger(count)||count<(p.count?1:0)||count>DevicePages.MAX_BARS)return;
  if(panelDesign.mode==='sample'){
   panelDesign.bars=count;panelDesign.sheet=0;render();return;
  }
  if(!p.demo)return;
  const sample={...p,pages:p.pages.map(item=>({...item}))};
  DisplayModel.syncPanelBars(sample,Array.from({length:count},(_,i)=>i+1));
  if(!commitPanelPages(p,sample.pages,pg.id,{count:sample.count,barSlots:sample.barSlots}))input.value=String(p.count);
  return;
 }
 const part=panelPart(p,pg,Math.max(0,panelDesign.slot));
 if(input.hasAttribute('data-compose-link')){
  panelDesign.destination=false;
  linkPanelButton({page:pg.id,button:part.button,gesture:panelDesign.gesture},value);
 }else if(input.hasAttribute('data-compose-pin-attention')){
  const pin=DevicePages.navigationEntry(pg,part.button)?.pin;
  if(!pin)return;
  if(input.checked)pin.attention=true;
  else delete pin.attention;
  mark();
  render();
 }else if(input.hasAttribute('data-compose-pin')||input.hasAttribute('data-compose-pin-template')){
  const id=input.hasAttribute('data-compose-pin')?(input.checked?panelPinId(p):''):value;
  if(applyLinkPin(pg,part.button,id))mark();
  render();
 }else if(input.hasAttribute('data-compose-gesture')){
  panelDesign.destination=false;
  panelDesign.gesture=value;
  updatePanelLink(pg,part.button,value);
 }
}

/** Change the order used by navigation, preserving IDs and links. */
function moveDesignPage(p,pg,step){
 const pages=p.pages.slice(),i=pages.indexOf(pg);
 if(i<0||!pages[i+step])return;
 pages.splice(i,1);
 pages.splice(i+step,0,pg);
 const startPageId=DevicePages.startPage(p,state).id;
 if(commitPanelPages(p,pages,pg.id,{startPageId}))showPanelDesign('manage');
}

/** Offer one side of another button pair, without copying unrelated routes or PIN settings. */
function copySideChoices(p,pg,part){
 const items=[];
 for(const from of p.pages){
  if(!DevicePages.designTemplate(DevicePages.pageKind(state,from)))continue;
  for(let i=2;i<(p.count+1)*2;i++){
   const source=panelPart(p,from,i);
   if(!source.design||from===pg&&i===part.index)continue;
   const title=from.name+' · '+source.title+' · '+studioT(source.side?'Rechterknop':'Linkerknop');
   items.push(panelCommand('take-side',title,i,'',`data-source-page="${esc(from.id)}"`));
  }
 }
 return `<h2>${studioT('Knop kopiëren')}</h2><p>${studioT('Paginakoppelingen blijven op hun plaats.')}</p>
 <div class="compose-list">${items.join('')||studioT('Geen resultaten')}</div>${panelCommand('edit',studioT('Annuleren'))}`;
}

/** Reuse the native button editor and save the copy as its own pair. */
function takeDesignSide(p,pg,part,fromId,index){
 const from=p.pages.find(q=>q.id===fromId);
 if(!from||part.template&&!part.design||part.slot<0||index<2||index>2*p.count+1||!Number.isInteger(index))return;
 const source=panelPart(p,from,index);
 if(!source.design||panel()!==p||page()!==pg)return;
 editPanelPart(p,pg,{...part,group:'display'},!!part.design&&!part.template);
 copyButtonFields(source.design,source.side,editor.item,part.side);
 editorRender();
}

/** Identify template destinations without repeating the page name. */
function routeCard(p,link){
 const target=p.pages.find(q=>q.id===link?.page);
 if(!target)return '';
 const template=DevicePages.resolve(state,target.templateId);
 const badge=template?` <small>${studioT('Sjabloon')}${template.name&&template.name!==target.name?' · '+esc(template.name):''}</small>`:'';
 return `<button class="compose-target" type="button" data-action="compose-open" data-value="${esc(target.id)}">
 <span inert aria-hidden="true">${deviceHTML(p,target,true,false)}</span><strong>${studioT('Open pagina')} · ${esc(target.name)}${badge}</strong><b aria-hidden="true">›</b></button>`;
}

/** Keep creating and connecting a new blank page atomic. */
function linkedPageDraft(p,pg,next,button){
 const previous=DevicePages.navigationEntry(pg,button);
 const navigation={...pg.navigation,[button]:{page:next.id,gesture:previous?.gesture||panelDesign.gesture||'click',...(previous?.pin?{pin:previous.pin}:{})}};
 return [...p.pages.map(item=>item===pg?{...item,modules:[...item.modules],navigation}:item),next];
}

/** Render the real number of slots in an isolated, non-commanding preview. */
function panelSample(p,pg){
 const count=panelDesign.bars??p.count;
 const sample={...p,id:'sample:'+p.id,pages:p.pages.map(item=>({...item}))};
 DisplayModel.syncPanelBars(sample,Array.from({length:count},(_,i)=>i+1));
 const selected=sample.pages.find(q=>q.id===pg.id);
 const layout=DevicePages.layout(sample);
 const slots=Math.max(1,layout.select.length);
 const exercise=count>0&&panelDesign.exercise;
 if(exercise)sample.exampleLights=9;
 const size=exercise?sample.exampleLights:selected.devices?.length?DevicePages.overviewPage(selected).devices.length:
  selected.incidentCategories?.length?selected.incidentCategories.length+1+Number(previewFirmwareSupports(p,incidentAllListBuild)):0;
 const sheets=Math.max(1,Math.ceil(size/slots));
 const sheet=Math.min(panelDesign.sheet||0,sheets-1);
 sample.previewSheet=sheet;
 const lights={id:'sample-lights',kind:'lamp',overview:'status',name:studioT('Verlichting')};
 const html=exercise?lampOverviewPreview(lights,sample,DevicePages.templateStyle(lights,state)):deviceHTML(sample,selected,false,false);
 const step=panelCommand;
 return `<div class="compose-work"><section class="box previewbox">
  ${designPagePicker(p,pg)}<div class="previewwrap compose-sample" data-sheets="${sheets}" data-next="${layout.next}" data-back="${layout.back}">${html}</div>
  <div class="compose-foot">
   ${step('previous-sheet',studioT('Vorige'),'','',sheet?'':'disabled')}
   <strong>${sheet+1} / ${sheets}</strong>
   ${step('more',studioT('Meer'),'','',sheets>1?'':'disabled')}</div></section>
  <section class="box compose-inspector" tabindex="-1"><h2>${studioT('Alleen voorbeeld')}</h2>
  ${barCountField(sample)}
  ${count?step('exercise',exercise?studioT('Huidige pagina'):studioT('Probeer Meer met 9 lampen'),'','',`aria-pressed="${!!exercise}"`):''}
  <p>${studioT('Paneelhardware')} · ${p.count}</p>
  ${step('manage',studioT('Gereed'),'','primary')}</section></div>`;
}

/** One selector for the hardware summary and the full-size simulator. */
function barCountField(p){
 const slots=Array.from({length:DevicePages.MAX_BARS},(_,i)=>i+1);
 if(!p.count)slots.unshift(0);
 return `<label class="field"><span>${studioT('Aantal knoppenbalken')}</span><select data-compose-bars>
 ${slots.map(n=>actionOption(String(n),String(n),String(p.count))).join('')}</select></label>`;
}

/** Inspect module keys using their existing rendered labels and the controller's layout. */
function panelKeyNodes(root){
 const keys=[...root.querySelectorAll('.display-housing > .display-key')];
 return [keys[0],keys[1],...root.querySelectorAll('.bar > :is(.mini-button,.preview-key,.barhalf)')];
}

/** Obtain extra gesture assignments from the native module model. */
function fixedGestureKeys(p,pg){
 const template=DevicePages.resolve(state,pg.templateId);
 if(template?.kind==='energy')return energyPreviewControls(p,pg,template).keys;
 if(template?.kind==='weather')return WeatherTemplates.pageKeys(p,previewDeviceTemplate(p,pg,false,false));
 if(template?.kind==='car')return DevicePages.car.keys(p,template);
 if(template?.kind==='charger')return DevicePages.chargerKeys(p,template);
 return [];
}

/** Make a passive physical key keyboard accessible without turning its label into an action. */
function bindPanelKey(node,handler){
 if(node.tagName!=='BUTTON'){
  node.removeAttribute('aria-hidden');
  node.tabIndex=0;
  node.setAttribute('role','button');
  node.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();node.click();}
  };
 }
 node.style.cursor='pointer';
 node.addEventListener('click',event=>{
  event.preventDefault();
  event.stopPropagation();
  if(editor?.inlinePageButton)return leavePanelEditor(()=>handler(event));
  handler(event);
 },true);
}

/** Use the module's existing appearance fields without making built-in actions editable. */
function inspectTemplateButton(index,label,id,event){
 const target=event.target;
 if(index<2||panelDesign.slot!==index||modulePageKinds.includes(DevicePages.pageKind(state,page()))||!target?.closest('.mini-screen')){
  return inspectDesignKey(index,label,id);
 }
 const text=target.closest('.mini-top,.mini-device-overview-label');
 const icon=target.closest('img,.mini-bottom,.mini-device-overview-icon');
 const glyph=target.closest('.energy-price-glyph');
 const control=id?.split(':')[1];
 const iconKey=target.closest('[data-face-icon]')?.dataset.faceIcon||
  (id?.startsWith('weather:')||id?.startsWith('energy:')?(control==='overview'?'title':control)+'Icon':'');
 const tab=$('[data-module-tabs] [data-value="look"]');
 if(!tab)return;
 if(panelDesign.moduleTab!=='look')tab.click();
 const form=$('[data-compose-options] [data-template-appearance]');
 if(!form||panelDesign.moduleTab!=='look')return;
 const iconButton=icon&&iconKey&&Array.from(form.querySelectorAll('[data-appearance-icon]'))
  .find(button=>button.dataset.appearanceIcon===iconKey);
 const keys=text?['buttonText','text']:glyph?['prices']:icon?['buttonIcon']:['buttonBackground'];
 let field=iconButton;
 for(const key of keys){
  if(field)break;
  const color=form.querySelector(`[data-appearance-color="${key}"]`);
  field=color?.closest('.palette-select')?.querySelector('[data-palette-open]');
 }
 if(field){
  revealEditorSection(field);
  field.focus({preventScroll:true});
  field.scrollIntoView({block:'nearest',container:'nearest'});
 }
}

/** Bind only the central panel, never library thumbnails or the normal overview. */
function mountDesignKeys(){
 const root=document.querySelector?.('#app [data-compose-canvas],#app .compose-sample');
 if(!root)return;
 const p=panel(),pg=page(),sample=root.classList.contains('compose-sample');
 // Incident keys already dispatch their current list, detail or confirmation action.
 const detail=!sample&&panelTestDetail(p,pg);
 if(detail&&DevicePages.pageKind(state,pg)==='incidents')return;
 const keys=DevicePages.navigationKeys(p);
 const extra=fixedGestureKeys(p,pg);
 const gesture=panelDesign.testGesture||'click';
 const nodes=panelKeyNodes(root);
 if(!sample&&!detail&&panelDesign.mode==='edit')showModuleAssignments(p,pg,nodes,keys,extra);
 const passiveLamps=!sample&&!detail&&DevicePages.pageKind(state,pg)==='lamp';
 if(!sample&&!detail&&!passiveLamps){
  const layout=DevicePages.layout(p);
  const display=root.querySelector?.('.display-housing > .screen');
  if(display&&!DevicePages.designTemplate(DevicePages.pageKind(state,pg))){
   const showModule=()=>inspectDesignKey(-1);
   if(display.querySelector('.visual-light-room')){
    display.addEventListener('click',showModule);
   }else{
    display.setAttribute('aria-label',studioT('Hoofdscherm'));
    bindPanelKey(display,showModule);
   }
  }
  root.querySelectorAll('.visual-light-room').forEach((tile,index)=>{
   const key=nodes[keys.indexOf(layout.select[index])];
   if(!key)return;
   tile.style.pointerEvents='auto';
   tile.setAttribute('aria-label',key.dataset.faceLabel||tile.textContent.trim());
   bindPanelKey(tile,()=>key.click());
  });
 }
 nodes.forEach((node,i)=>{
  if(!node)return;
  if(sample){
   const next=Number(root.dataset.next),back=Number(root.dataset.back);
   if(Number(root.dataset.sheets)>1&&(i+1===next||i+1===back)){
    node.setAttribute('aria-label',studioT(i+1===next?'Meer':'Terug'));
    bindPanelKey(node,()=>stepPanelSheet(i+1===next?1:-1));
   }
   return;
  }
  if(detail){
   const cursor=coverDetailCursor(p,pg);
   if(cursor&&node.dataset.value?.startsWith('cover-')){
    node.classList.toggle('compose-inspected',cursor.testKey?.device===cursor.selected&&cursor.testKey.action===node.dataset.value);
    bindPanelKey(node,()=>selectCoverTestKey(root,p,pg,node,cursor));
    return;
   }
   bindTestDesignKey(node,p,pg,i,gesture,extra);
   return;
  }
  if(node.dataset.action==='compose-select'||node.classList?.contains('compose-free-key'))return;
  const key=keys[i],part=panelPart(p,pg,i);
  // A configurable weather return gesture is tested from the bar like any other weather key.
  const back=['back','incident:back'].includes(node.dataset.faceId)||
   extra.some(item=>item.button===key&&item.gesture==='click'&&(item.back||item.id==='back'));
  if(back&&part.template&&part.template.kind!=='weather'&&!DevicePages.designTemplate(part.template.kind)){
   node.setAttribute('aria-label',studioT('Terug'));
   bindPanelKey(node,()=>{
    if(p!==panel()||pg!==page())return;
    panelDesign={mode:'edit',slot:-1};
    if(!returnFromPreviewPage(p,false))render();
   });
   return;
  }
  const title=part.title+' · '+studioT(i%2?'Rechterknop':'Linkerknop');
  const label=node.dataset.faceLabel||node.getAttribute('aria-label')||node.textContent.trim()||
   extra.filter(item=>item.button===key).map(item=>studioT(item.name)).join(' · ')||studioT('Geen actie');
  node.setAttribute('aria-label',title+' · '+label);
  node.setAttribute('aria-pressed',String(panelDesign.slot===i));
  bindPanelKey(node,event=>inspectTemplateButton(i,label,node.dataset.faceId,event));
 });
}

/** Change only the mock sheet, never send a command from a hardware sample. */
function stepPanelSheet(delta){
 const field=document.querySelector('.compose-sample');
 if(!field)return;
 const total=Number(field.dataset.sheets)||1;
 panelDesign.sheet=((panelDesign.sheet||0)+delta+total)%total;
 render();
}

/** Follow the effective gesture for the part actually shown, including temporary replacements. */
function bindTestDesignKey(node,p,pg,i,gesture,extra){
 const button=DevicePages.navigationKeys(p)[i];
 if(i<2&&gesture==='click'&&pg.mainSheets?.length&&!pg.mainSheetsPaused)return;
 const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
 const parts=fixed?previewPageParts(p,pg):null;
 const source=parts?(i<2?parts.main:parts.bars[Math.floor(i/2)-1]):pg;
 const origin=p.pages.find(q=>q.id===parts?.routes[button])||source;
 const route=DevicePages.activeNavigationEntry(state,p,origin,button);
 const link=route?.gesture===gesture?route:null;
 const target=link&&p.pages.find(q=>q.id===link.page&&q.enabled);
 const alternate=activePreviewSubview(p,pg);
 const screenOverride=i<2&&ButtonFaces.screenTarget(alternate)&&screen(ButtonFaces.screenTarget(alternate));
 const replaced=screenOverride&&ButtonFaces.usesScreenButtons(alternate,screenOverride);
 // Template keys may have their own click handler even when the page routes the same gesture.
 if(gesture==='click'&&(!target||replaced||!link.pin&&(fixed||node.dataset.action==='simulate-button')))return;
 const moduleKey=!target&&extra.find(item=>item.button===button&&item.gesture===gesture);
 if(node.tagName==='BUTTON'&&target)node.disabled=false;
 const face=fixed?(i<2?(replaced?screenOverride:screen(source.screen))?.mainButtons:moduleBy(source.modules[Math.floor(i/2)-1])):null;
 const action=target&&!replaced?(DevicePages.switchConnection(state,origin,target)?'switch|':'page|')+target.id:
  fixed?ButtonFaces.action(face,i%2,gesture):moduleKey?.action;
 const device=!fixed&&pg.devices?.length&&DevicePages.overviewDevices(pg).find(item=>item.id===node.dataset.value);
 const shortcut=device&&!target&&moduleKeySummary(p,pg,DevicePages.resolve(state,pg.templateId),panelPart(p,pg,i),device,gesture);
 const label=target?.name||(shortcut?device.name+' · '+shortcut:moduleKey?studioT(moduleKey.name):action&&action!=='none'?actionLabel(action):studioT('Geen actie'));
 node.setAttribute('aria-label',studioT(panelGestureLabels[gesture])+' · '+label);
 node.title=label;
 bindPanelKey(node,()=>{
  if(p!==panel()||pg!==page())return;
  if(target&&link.pin&&!replaced)return testPanelPin(node,p,pg,link,action);
  if(!target&&!fixed&&node.matches(overviewPreviewSelector)){
   const model=DevicePages.resolve(state,pg.templateId);
   if(device?.coverType){
    if(gesture==='longpress')return; // The paired down/up handlers own held actions.
    const choice=DevicePages.coverGestures(device)[DevicePages.navigationGestures.indexOf(gesture)];
    return previewCoverAction({device,button:node},choice);
   }
   if(device&&model?.kind==='media'){
    const choice=DevicePages.mediaGestures(model)[DevicePages.navigationGestures.indexOf(gesture)];
    return previewMediaAction({device,button:node},choice);
   }
   if(device&&model?.kind==='lamp'&&model.deviceType!=='socket'){
    const choice=DevicePages.lampGestures(model)[DevicePages.navigationGestures.indexOf(gesture)];
    return previewLampAction({device,button:node},choice);
   }
   if(device&&model?.lampPress!=='toggle'){
    const shortcut={device,button:node};
    if(gesture==='double')return previewOverviewPrimary(shortcut);
    const codes=DevicePages.overviewShortcuts;
    if(gesture==='longpress'&&DevicePages.overviewShortcutAction(device,codes.lower)&&DevicePages.overviewShortcutAction(device,codes.raise))
     return previewOverviewCommand(shortcut,codes.lower);
   }
  }
  if(moduleKey?.role==='target')return navigateDevicePagePreview('car:target',node);
  if(moduleKey?.view)return navigateDevicePagePreview(moduleKey.view==='charge'?'car:charge':'energy:'+moduleKey.view,node);
  if(moduleKey?.target)return testPreviewButton(node,'page|'+moduleKey.target);
  if(moduleKey?.back||moduleKey?.id==='back')return testPreviewButton(node,'back');
  if(moduleKey?.cancel&&!node.closest('.device')?.querySelector('[data-charger-cancel]:not([hidden])'))return toast(studioT('Actie niet beschikbaar'));
  if(moduleKey&&catalog.homey!==true&&
     !(DevicePages.pageKind(state,pg)==='car'&&carPreviewAction(moduleKey)))return toast(studioT('Geen actie'));
  if(!action||action==='none')return toast(studioT('Geen actie'));
  if(!target&&(studioActionLocked(action)||checkActionInput(action)))return toast(studioT('Actie niet beschikbaar'));
  return testPreviewButton(node,action);
 });
}

/** Demonstrate the PIN interstitial with a public test sequence, never a user's credential. */
function testPanelPin(node,p,pg,link,action){
 const template=DevicePages.resolve(state,link.pin.templateId);
 const target=p.pages.find(q=>q.id===link.page);
 if(!target||template?.kind!=='pin')return toast(studioT('PIN-scherm'));
 const length=DevicePages.panelPinLength(p.pinSettings)||4;
 const test='123456'.slice(0,length);
 modal(studioT('PIN-scherm'),target.name,`<div class="compose-pin">${pinTemplatePreview(template,target.name,p.pinSettings?.instruction,length)}
 <strong>${studioT('Testcode')} · ${test}</strong>
 <div class="compose-digits">${[1,2,3,4,5,6,7,8,9,0].map(n=>`<button type="button" data-test-digit="${n}">${n}</button>`).join('')}</div>
 <output aria-live="polite"></output></div>`,`<button data-action="close">${studioT('Annuleren')}</button>`);
 const box=$('.compose-pin'),digits=box.querySelectorAll('[data-pin-slot]');
 let entry='';
 const draw=()=>digits.forEach((slot,i)=>slot.dataset.pinSlot=i<entry.length?'filled':i===entry.length?'next':'empty');
 draw();
 box.onclick=event=>{
  const key=event.target.closest('[data-test-digit]');
  if(!key)return;
  entry+=key.dataset.testDigit;
  if(entry===test){
   closeModal();
   if(node.isConnected&&p===panel()&&pg===page())void testPreviewButton(node,action);
   return;
  }
  if(entry.length===1)box.querySelector('output').textContent='';
  if(entry.length===length){entry='';box.querySelector('output').textContent=studioT('Probeer opnieuw');}
  draw();
 };
}
