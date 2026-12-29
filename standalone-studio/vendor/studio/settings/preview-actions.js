const panelPreviewPages = new Map();
const panelPreviewHistory = new Map();

function previewHistoryKey(panel, overview) {
 return (overview ? 'overview:' : 'config:') + panel.id;
}

const panelPreviewLocations = new Map();
const panelPreviewParts = new Map();

function previewPageParts(panel,base,overview=view==='panels'){
 const entry=panelPreviewParts.get(previewHistoryKey(panel,overview));
 const sources=entry?.page===base.id?entry.sources.map(id=>panel.pages.find(page=>page.id===id&&page.enabled)):[];
 const chosen=sources.map(page=>{
  if(page?.buttonSheetOf===base.id)return page;
  const template=DevicePages.resolve(state,page?.templateId);
  return template?.kind==='switch'&&DevicePages.switchFits(template,panel)?{...page,screen:template.screen,modules:template.modules}:undefined;
 });
 const routes=entry?.page===base.id?entry.routes:{};
 return {main:chosen[0]?.screen?chosen[0]:base,bars:Array.from({length:panel.count},(_,i)=>chosen[i+1]?.buttonSheetOf||chosen[i+1]?.modules[i]?chosen[i+1]:base),routes};
}

function previewRoute(panel,source,button){
 if(panel.count&&button===DevicePages.navigationKeys(panel).at(-2)&&DevicePages.buttonSheets(panel,source).length>1)
  return 'switch|'+DevicePages.shortcutFace(state,panel,source,button).page;
 const entry=DevicePages.activeNavigationEntry(state,panel,source,button);
 const link=entry?.gesture==='click'?entry.page:undefined;
 return link&&DevicePages.switchConnection(state,source,panel.pages.find(page=>page.id===link))?'switch|'+link:link;
}

function updatedPreviewPartRoutes(panel,destination,replacement,previous){
 const routes={...previous};
 const keys=DevicePages.navigationKeys(panel);
 const replaced=[replacement.screen,...replacement.modules];
 for(const [index,button] of keys.entries()){
  if(replaced[Math.floor(index/2)])delete routes[button];
  else if(DevicePages.navigationTarget(destination,button))routes[button]=destination.id;
 }
 return routes;
}

function resetPreviewHistory(panel,overview) {
 const key=previewHistoryKey(panel,overview);
 panelPreviewHistory.delete(key);
 panelPreviewLocations.delete(key);
 panelPreviewParts.delete(key);
}

function previewFirmwareSupports(panel,minimum) {
 const build=Number(/^0\.3\.(\d+)$/.exec(panelPresence(panel.id)?.firmware||'')?.[1]);
 return Number.isNaN(build)||build>=minimum;
}

const previewHasViewHistory=panel=>previewFirmwareSupports(panel,DevicePages.VIEW_HISTORY_BUILD);
const previewHasSiblingViews=panel=>previewFirmwareSupports(panel,DevicePages.SIBLING_VIEW_BUILD);
const previewHasTemplateHome=panel=>previewFirmwareSupports(panel,DevicePages.TEMPLATE_HOME_BUILD);
let pendingTemplateBack;

function handleTemplateBackClick(event,button) {
 if(!event.detail||button.closest('dialog')||!button.closest('.device'))return false;
 const panelCard=button.closest('[data-overview-panel]');
 const overview=Boolean(panelCard);
 if(!overview&&view!=='config')return false;
 const target=overview?state.panels.find(item=>item.id===panelCard.dataset.overviewPanel):panel();
 const current=target&&(overview?overviewPreviewPage(target):page());
 const template=DevicePages.resolve(state,current?.templateId);
 if(!template||!previewHasTemplateHome(target))return false;
 const {action,value}=button.dataset;
 const regularBack=value==='back'&&['device-page-preview','simulate-button'].includes(action);
 const weatherBack=template.kind==='weather'&&action==='device-page-preview'&&
  (value==='weather:back'||value==='weather:today'&&!target.count&&button.classList.contains('display-key'));
 if(!regularBack&&!weatherBack)return false;
 const key=previewHistoryKey(target,overview)+':'+current.id+':'+value;
 if(pendingTemplateBack?.key===key){
  clearTimeout(pendingTemplateBack.timer);
  pendingTemplateBack=null;
  devicePagePreviewState={id:null,sheet:0,selected:null,mode:null};
  resetPreviewHistory(target,overview);
  showPreviewLocation(target,{page:DevicePages.startPage(target,state).id},overview);
 }else{
  const timer=setTimeout(()=>{
   if(pendingTemplateBack?.timer===timer)pendingTemplateBack=null;
   if(button.isConnected||(view===(overview?'panels':'config')&&
     (overview?overviewPreviewPage(target):panel()?.id===target.id&&page())?.id===current.id)){
    if(action==='simulate-button')void testPreviewButton(button);
    else void navigateDevicePagePreview(value,button);
   }
  },350);
  pendingTemplateBack={key,timer};
 }
 return true;
}

function activePreviewSubview(panel,pg,overview=view==='panels') {
 const location=panelPreviewLocations.get(previewHistoryKey(panel,overview));
 return location?.page===pg?.id?location?.subview:undefined;
}

function rememberPreviewLocation(panel,pg,overview) {
 if(!pg?.enabled)return;
 const key=previewHistoryKey(panel,overview);
 const history=panelPreviewHistory.get(key)||[];
 history.push({page:pg.id,subview:activePreviewSubview(panel,pg,overview)});
 if(history.length>16)history.shift();
 panelPreviewHistory.set(key,history);
}

function showPreviewLocation(panel,location,overview) {
 const key=previewHistoryKey(panel,overview);
 if((overview?overviewPreviewPage(panel):page())?.id!==location.page)panelPreviewParts.delete(key);
 panelPreviewLocations.set(key,location);
 if(overview){
  panelPreviewPages.set(panel.id,location.page);
  render();
 }else selectPage(location.page,true);
}

function navigatePreviewTo(panel,destination,overview,back=false) {
 const origin=overview?overviewPreviewPage(panel):page();
 if(origin.id===destination)return;
 if(!back){
  rememberPreviewLocation(panel,origin,overview);
  if(panelPreviewParts.has(previewHistoryKey(panel,overview)))
   delete panelPreviewHistory.get(previewHistoryKey(panel,overview))?.at(-1)?.subview;
 }
 showPreviewLocation(panel,{page:destination},overview);
}

function navigatePreviewSubview(panel,pg,subview,overview) {
 const current=activePreviewSubview(panel,pg,overview);
 if(current===subview)return;
 if(previewHasSiblingViews(panel)){
  if(!current)rememberPreviewLocation(panel,pg,overview);
  else if(!subview){
   const history=panelPreviewHistory.get(previewHistoryKey(panel,overview));
   const parent=history?.at(-1);
   if(parent?.page===pg.id&&!parent.subview)history.pop();
  }
 }else if(previewHasViewHistory(panel))rememberPreviewLocation(panel,pg,overview);
 showPreviewLocation(panel,{page:pg.id,subview},overview);
}

/** Restore the origin first, then the template's return page for direct entry in the designer. */
function returnFromPreviewPage(panel,overview) {
 const designing=!overview&&view==='config'&&typeof panelDesign!=='undefined';
 const current=designing?page():null;
 const history=panelPreviewHistory.get(previewHistoryKey(panel,overview));
 while(history?.length){
  const location=history.pop();
  if(current&&!activePreviewSubview(panel,current)&&location.page===current.id)continue;
  if(panel.pages.some(page=>page.enabled&&page.id===location.page)){
   showPreviewLocation(panel,location,overview);
   return true;
  }
 }
 if(current&&DevicePages.resolve(state,current.templateId)&&!DevicePages.designTemplate(DevicePages.pageKind(state,current))&&
    !activePreviewSubview(panel,current)){
  const target=panel.pages.find(q=>q.id===current.returnPage&&q.enabled&&q!==current&&!DevicePages.isSwitch(state,q))||
   DevicePages.startPage(panel,state);
  if(target&&target!==current){
   showPreviewLocation(panel,{page:target.id},false);
   return true;
  }
 }
 return false;
}
let previewToastTimer;

function previewActionAttributes(module, side, route, label) {
 const action = route?(route.startsWith('switch|')?route:'page|'+route):ButtonFaces.action(module,side);
 if (action === 'none') return '';
 const title = studioT(side ? "Rechterknop" : "Linkerknop");
 const name = label || actionLabel(action);
 return `data-action="simulate-button" data-value="${esc(action)}" ${route?.startsWith("switch|")?'data-preview-switch-return="true"':''}
  ${MqttModel.isMqtt(action)&&MqttModel.check(MqttModel.decode(action),true)?'disabled':''}
  aria-label="${esc(title + ' ' + studioT('testen') + ' · ' + name)}" title="${esc(name)}"`;
}

function pageKeyColor(module,side,pageId) {
 if(pageId && ButtonFaces.pageTarget(ButtonFaces.action(module,side))===pageId)
  return ColorPalette.resolve(state,ColorPalette.defaultId(state,'warm-white'));
}
function previewButtonHTML(module, side, interactive, pageId, route, shortcut) {
 const face = miniScreenHTML(module, side, false, pageKeyColor(module,side,pageId), shortcut);
 const action = interactive ? previewActionAttributes(module, side, route, shortcut?.label) : '';
 const shortcutAttribute=shortcut?' data-preview-template-button':'';
 return action ? `<button type="button" class="preview-key" data-preview-side="${side}"${shortcutAttribute} ${action}>${face}</button>` :
  `<div class="barhalf" data-preview-side="${side}"${shortcutAttribute}>${face}</div>`;
}

function overviewPreviewPage(panel) {
 const enabled = DevicePages.navigable(state,panel);
 return enabled.find(page => page.id === panelPreviewPages.get(panel.id)) || DevicePages.startPage(panel,state) || panel.pages[0];
}

function navigateBrowserPreview(button, direction) {
 const overview = button.closest('[data-overview-panel]');
 if (overview) {
  const target = state.panels.find(panel => panel.id === overview.dataset.overviewPanel);
  if (!target) return;
  const pages = DevicePages.navigable(state,target);
  const current = pages.indexOf(overviewPreviewPage(target));
  if (current >= 0) navigatePreviewTo(target, pages[(current + direction + pages.length) % pages.length].id, true);
  const card = [...document.querySelectorAll('[data-overview-panel]')].find(node => node.dataset.overviewPanel === target.id);
  card?.querySelector(`[data-action="screen-nav"][data-value="${direction}"]`)?.focus({preventScroll:true});
  return;
 }
 if (!(button.closest('.device') || button.closest('.previewnav')) || button.closest('#modal')) {
  showPreviewFeedback(button, studioT("Test paginawissels in het voorbeeld van een samengesteld paneel."));
  return;
 }
 const action = button.dataset.action === 'preview-nav' ? 'preview-nav' : 'screen-nav';
 navigatePanelPage(direction);
 $('#app').querySelector(`[data-action="${action}"][data-value="${direction}"]`)?.focus({preventScroll:true});
}

function showPreviewFeedback(button, message) {
 const dialog = button.closest('dialog');
 if (!dialog || !dialog.open) {
  toast(message);
  return;
 }
 let status = dialog.querySelector('.preview-action-toast');
 if (!status) {
  status = document.createElement('div');
  status.className = 'preview-action-toast';
  status.setAttribute('role', 'status');
  dialog.append(status);
 }
 status.textContent = message;
 clearTimeout(previewToastTimer);
 previewToastTimer = setTimeout(() => status.remove(), 4500);
}

function refreshActionPreviews(result) {
 if (result.relativeFlowDenied) {
  for (const device of catalog.devices) {
   for (const capability of device.capabilities) capability.relative = null;
  }
  const method = $('#modal .adjustment-method:not([data-player-volume])');
  if (method) method.innerHTML = calculatedAdjustmentHint();
 }
 const device = catalog.devices.find(device => device.id === result.deviceId);
 const capability = device?.capabilities.find(capability => capability.id === result.capabilityId);
 if (!capability) return studioT("Actie uitgevoerd.");
 if (result.value === undefined) return studioT("⟦0⟧ · ⟦1⟧ — stap uitgevoerd", {0: device.name, 1: capability.title});
 const source=`${result.deviceId}|${result.capabilityId}`;
 if(result.capabilityId===DevicePages.chargerForcedCapability)
  for(const button of document.querySelectorAll('[data-charger-cancel]'))
   if(button.dataset.chargerCancel===source){
    button.hidden=result.value!==true;
    button.querySelector('[data-charger-cancel-led]')?.classList.toggle('is-lit',result.value===true);
   }
 const displayed=[...document.querySelectorAll('[data-preview-source]')].filter(element=>
  element.dataset.previewSource===source||element.dataset.previewReference===source);
 if(displayed.some(element=>element.dataset.previewTrendChart!==undefined))
  Object.assign(capability,ValueLayouts.previous({...capability,value:result.value},result.previousCapability||capability));
 else capability.value=result.value;
 refreshDevicePagePreviews(source);

 document.querySelectorAll('[data-preview-module]').forEach(wrapper => {
  const isDraft = wrapper.closest('.module-editor-preview') && editor?.kind === 'modules';
  const module = isDraft ? editor.item : moduleBy(wrapper.dataset.previewModule);
  if (isDraft && module.actions.some(action => action === `toggle|${result.deviceId}|${result.capabilityId}`)) {
   editor.ledPreview = 'auto';
   const actualStatus = $('#modal input[name="module-preview-status"][value="auto"]');
   if (actualStatus) actualStatus.checked = true;
  }
  wrapper.querySelectorAll('[data-preview-side]:not([data-preview-template-button])').forEach(key => {
   const focused = isDraft && key.contains(document.activeElement) ? document.activeElement : null;
   const side=Number(key.dataset.previewSide);
   key.innerHTML = miniScreenHTML(module,side,isDraft,pageKeyColor(module,side,wrapper.dataset.previewPage));
   if (focused) key.querySelector(focused.hasAttribute('data-action') ? '[data-action]' : '[data-module-preview-select]')?.focus({preventScroll:true});
  });
 });
 for (const element of displayed) {
  if(element.dataset.dynamicField){
   element.querySelector('.dynamic-content').innerHTML=dynamicPreview(JSON.parse(element.dataset.dynamicField),capability,false);
   continue;
  }
  if(element.dataset.previewTrendChart!==undefined){
   const face=element.querySelector('.rain-chart-face');
   if(face)face.innerHTML=RainChart.svg(ValueLayouts.trendSeries(capability),true);
   continue;
  }
  if(element.dataset.previewRainChart!==undefined){
   const face=element.querySelector('.rain-chart-face'),range=element.dataset.previewRangeColor,marker=element.dataset.previewDayMarker;
   if(face)face.innerHTML=marker?RainChart.dayMarkerSvg(capability.value,Number(marker)):
    element.dataset.previewDayBars!==undefined?RainChart.daySvg(capability.value):range?RainChart.rangeSvg(capability.value,range):RainChart.svg(capability.value);
   continue;
  }
  if (element.dataset.previewMedia) {
   const media=JSON.parse(element.dataset.previewMedia);
   const face=element.querySelector('.display-media-face');
   const reading=element.dataset.previewSource===source?capability:capabilityFor({source:element.dataset.previewSource});
   if (face) face.innerHTML=previewMediaHTML(media,reading,media.color,DisplayModel.value({type:'value'},reading));
   if(media.element)element.style.setProperty('--value-size',previewMediaFontSize(media,reading,media.element)/3.2+'cqw');
   continue;
  }
  const rounding = element.dataset.previewRounding === 'none' ? null : Number(element.dataset.previewRounding);
  const displayed = previewScreenValue({type:'value',source,rounding,valueFormat:element.dataset.previewValueFormat},capability);
  const text = setPreviewText(element,displayed);
  if (!text) continue;
  if (element.dataset.previewAutoWidth) {
   const unit=element.querySelector('.display-unit')?.textContent.trim();
   const size=autoValueFontSize(displayed+DisplayModel.unitSuffix(unit),
     Number(element.dataset.previewAutoWidth),Number(element.dataset.previewAutoHeight),{fontFamily:element.dataset.previewFontFamily});
   element.style.setProperty('--value-size',`${size/3.2}cqw`);
  }
  if (element.dataset.previewColorScale) {
   const color=ValueColorScale.colorAt(JSON.parse(element.dataset.previewColorScale),displayed);
   if(text.parentElement.matches('.display-value'))
    element.style.setProperty('--screen-value-color',color);
   else text.parentElement.style.color=color || 'var(--display-base-color)';
  }
 }
 let value = capability.type==='enum'?DisplayModel.value({type:'value'},capability):result.value ? studioT("Aan") : studioT("Uit");
 if (typeof result.value === 'number') {
  const scale = NumericActions.scale(capability);
  const units = scale === 100 ? '%' : capability.units;
  value = (result.value * scale).toLocaleString(studioLanguage, {maximumFractionDigits:2}) + (units ? ' ' + units : '');
 }
 return `${device.name} · ${capability.title} — ${value}`;
}

const basePreviewKeys = new WeakMap();
function previewMainScreen(button, action) {
 const id=ButtonFaces.screenTarget(action);
 const draft = editor?.kind==='screens' && editor.item.id===id;
 const target = draft ? editor.item : screen(id);
 if (!target) return;
 const device = button.closest('.device');
 const preview = device?.querySelector('.firmware-display');
 if (preview) {
  const housing=preview.closest('.display-housing');
  const shown=document.createElement('template');
  shown.innerHTML=screenHTML(target,undefined,{navigation:true,buttons:target.mainButtons});
  const rendered=shown.content.firstElementChild;
  preview.replaceChildren(...rendered.querySelector('.firmware-display').childNodes);
  if(!basePreviewKeys.has(housing))
   basePreviewKeys.set(housing,[...housing.querySelectorAll('.display-key')]);
  if(ButtonFaces.usesScreenButtons(action,target)){
   for(const [index,key] of [...housing.querySelectorAll('.display-key')].entries()){
    const action=ButtonFaces.action(target.mainButtons,index);
    if(action==='none'){
     const placeholder=document.createElement('span');
     placeholder.className=key.className;
     placeholder.setAttribute('aria-hidden','true');
     placeholder.innerHTML='<span class="button-led-preview"></span>';
     key.replaceWith(placeholder);
    }else key.replaceWith(rendered.querySelectorAll('.display-key')[index]);
   }
  }else{
   const original=basePreviewKeys.get(housing);
   for(const [index,key] of [...housing.querySelectorAll('.display-key')].entries())
    if(key!==original[index])key.replaceWith(original[index]);
  }
 } else if (button.closest('.screen-editor-preview, #modal') && editor?.kind==='screens') {
  $('#modal .screen-editor-preview').innerHTML=screenHTML(target,undefined,{editing:draft,mapKey:screenEditorButton});
 }
 showPreviewFeedback(button,target.name);
}

async function testPreviewButton(button,action=button.dataset.value) {
 if (button.getAttribute('aria-busy') === 'true') return;
 if(action==='main-sheet:1'||action==='main-sheet:-1'){
  const overview=button.closest('[data-overview-panel]');
  const owner=overview?state.panels.find(p=>p.id===overview.dataset.overviewPanel):panel();
  const pg=overview?overviewPreviewPage(owner):page();
  if(!pg?.mainSheets?.length||pg.mainSheetsPaused)return;
  const ids=[pg.screen,...pg.mainSheets];
  const index=Math.max(0,ids.indexOf(ButtonFaces.screenTarget(activePreviewSubview(owner,pg))));
  const target=ids[(index+(action==='main-sheet:1'?1:-1)+ids.length)%ids.length];
  showPreviewLocation(owner,{page:pg.id,subview:target===pg.screen?undefined:ButtonFaces.screenAction(target,'current')},Boolean(overview));
  return;
 }
 if (action === 'back') {
  const overview = button.closest('[data-overview-panel]');
  const target = overview ? state.panels.find(panel => panel.id === overview.dataset.overviewPanel) : panel();
  if (target && (overview || view === 'config' && !button.closest('dialog'))) {
   if (!returnFromPreviewPage(target,Boolean(overview))) render();
  } else showPreviewFeedback(button, studioT("Test paginawissels in het voorbeeld van een samengesteld paneel."));
  return;
 }
 if (action?.startsWith('switch|')) {
  const card=button.closest('[data-overview-panel]');
  const overview=Boolean(card);
  const target=overview?state.panels.find(panel=>panel.id===card.dataset.overviewPanel):panel();
  const base=target&&(overview?overviewPreviewPage(target):page());
  const destination=target?.pages.find(page=>page.id===action.slice(7)&&page.enabled);
  if(!base||!destination||button.closest('dialog')||!overview&&view!=='config'||
     !DevicePages.switchConnection(state,base,destination)&&!button.dataset.previewSwitchReturn){
   showPreviewFeedback(button,studioT('Test paginawissels in het voorbeeld van een samengesteld paneel.'));
   return;
  }
  const key=previewHistoryKey(target,overview);
  if(destination.buttonSheetOf===base.id){
   panelPreviewParts.set(key,{page:base.id,sources:[base.id,...Array(target.count).fill(destination.id)],routes:{}});
   render();
   return;
  }
  if(!DevicePages.isSwitch(state,destination)){
   panelPreviewParts.delete(key);
   if(base.id!==destination.id)navigatePreviewTo(target,destination.id,overview);
   else showPreviewLocation(target,{page:base.id},overview);
   return;
  }
  const replacement=DevicePages.resolve(state,destination.templateId);
  if(!DevicePages.switchFits(replacement,target))return;
  const {main,bars,routes}=previewPageParts(target,base,overview);
  const sources=[replacement.screen?destination.id:main.id,...bars.map((source,i)=>replacement.modules[i]?destination.id:source.id)];
  panelPreviewParts.set(key,{page:base.id,sources,routes:updatedPreviewPartRoutes(target,destination,replacement,routes)});
  if(replacement.screen)panelPreviewLocations.set(key,{page:base.id});
  render();
  return;
 }
 if (ButtonFaces.pageTarget(action)) {
  const overview=button.closest('[data-overview-panel]');
  const current=overview?state.panels.find(panel=>panel.id===overview.dataset.overviewPanel):panel();
  const destination=current&&DevicePages.navigable(state,current).find(page=>page.id===ButtonFaces.pageTarget(action))?.id;
  if (!destination || !(overview || view==='config' && !button.closest('dialog'))) {
   showPreviewFeedback(button,studioT('Kies een paneelpagina.'));
   return;
  }
  navigatePreviewTo(current, destination, Boolean(overview));
  return;
 }
 const target = ButtonFaces.screenTarget(action);
 if (target) {
  const overview=button.closest('[data-overview-panel]');
  const current=overview?state.panels.find(item=>item.id===overview.dataset.overviewPanel):panel();
  if(current&&button.closest('.device')&&!button.closest('dialog')&&
     (overview||view==='config')&&previewHasViewHistory(current)){
   const pg=overview?overviewPreviewPage(current):page();
   const subview=previewHasSiblingViews(current)&&target===pg.screen&&
    !ButtonFaces.usesScreenButtons(action,screen(target))?undefined:action;
   navigatePreviewSubview(current,pg,subview,Boolean(overview));
  }else previewMainScreen(button,action);
  return;
 }
 if (action === 'next' || action === 'previous') {
  navigateBrowserPreview(button, action === 'next' ? 1 : -1);
  return;
 }
 const feedbackTarget = button.closest('.module-editor-preview [data-preview-side]') || button;
 button.setAttribute('aria-busy', 'true');
 try {
  const result = await api('POST', '/studio/preview/action', {action});
  const message = result.favoriteStarted ? studioT('Afspelen') : result.mqttSent ? studioT('MQTT-bericht verstuurd.') : result.flowStarted ? studioT("⟦0⟧ · gestart", {0: actionLabel(action)}) : refreshActionPreviews(result);
  const charger=DevicePages.parseChargerAction(action);
  if(charger)await refreshControllerValues([DevicePages.chargerPlanCapability,DevicePages.chargerForcedCapability]
   .map(capability=>charger.deviceId+'|'+capability)).catch(()=>{});
  showPreviewFeedback(feedbackTarget, message);
  return true;
 } catch (error) {
  showPreviewFeedback(feedbackTarget, studioT("Actie mislukt. ⟦0⟧", {0: error.message}));
  return false;
 } finally {
  button.removeAttribute('aria-busy');
 }
}
