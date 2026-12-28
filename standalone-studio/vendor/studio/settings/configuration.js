// Show a retry next to the original action, leaving fresh pairing available.
function showPairingIssue(error,status,button,field){
 const issue=StudioLanguage.pairingIssue(error.message,studioLanguage);
 if(!issue)return false;
 status.style.whiteSpace='pre-line';
 status.textContent=issue.message;
 if(field)field.value='';
 const retry=document.createElement('button');
 retry.type='button';
 retry.textContent=issue.retry;
 retry.onclick=()=>{
  if(button.disabled)return;
  retry.remove();
  button.dataset.resumeLink='1';
  button.click();
  delete button.dataset.resumeLink;
 };
 status.append(document.createElement('br'),retry);
 return true;
}
// Refresh identity fields without replacing open designs or unsaved app settings.
async function refreshPanelMetadata(){
 try {
  const revision=typeof designRevision==='number'?designRevision:null;
  const latest=await api('GET','/studio/configuration');
  if(!configuration)return;
  configuration.panels=latest.panels;
  if(typeof renderStudioUpdateBanner==='function')renderStudioUpdateBanner();
  if(latest.panelBroker)configuration.panelBroker=latest.panelBroker;
  let hardwareChanged=false;
  for (const current of state.panels) {
   const live=latest.panels.find(p=>p.id===current.id);
   if (live?.name) current.name=live.name;
   if (publicationCanMerge(revision)) {
    if (typeof live?.needsDeploy==='boolean') current.dirty=live.needsDeploy;
    if (live?.deviceSettings) current.deviceSettings={...live.deviceSettings};
   }
   if (!live?.available || !Array.isArray(live.barSlots)) continue;
   const before=JSON.stringify([current.count,current.pages.map(p=>p.modules)]);
   if (DisplayModel.syncPanelBars(current,live.barSlots,live.previousBarSlots)) {
    hardwareChanged=true;
    const changed=before!==JSON.stringify([current.count,current.pages.map(p=>p.modules)]);
    if (changed) {current.dirty=true;live.needsDeploy=true;}
   }
  }
  if (hardwareChanged) persist();
 }catch(error){toast(error.message);}
}
/* General configuration UI, using the settings supported by the original driver. */
let configuration=null,configurationSection='colors',configurationSaving=false;
const configurationEdits=new Set();
function panelPresence(id){return configuration?.panels.find(p=>p.id===id)||{missing:true,available:false};}
function panelMainDisplayRgb(panel){
 return DisplayModel.hasMainDisplayRgb(panelPresence(panel?.id).connectors);
}
function displayPreviewRgbAttribute(panel){
 return panelMainDisplayRgb(panel) ? '' : ' data-main-display-rgb="false"';
}
function panelReconnectButton(id) {
 return `<button type="button" data-action="reconnect-panel" data-value="${esc(id)}">${studioT('Opnieuw verbinden')}</button>`;
}
function showPanelReconnectDialog(id) {
 const p=state.panels.find(p=>p.id===id),live=panelPresence(id);
 if(!p||p.demo||live.missing)return;
 modal(studioT('Paneel opnieuw verbinden'),p.name,`
  <p>${studioT('Druk twee keer kort op CONFIG op het paneel.')}</p>
  <label class="field"><span>${studioT('IP-adres')}</span><input id="reconnect-panel-ip" value="${esc(live.ip||'')}" inputmode="decimal" maxlength="15" autocomplete="off"></label>
  <label class="field"><span>${studioT('Installatiecode op het paneel')}</span><input id="reconnect-panel-code" maxlength="5" autocomplete="off" spellcheck="false" autocapitalize="characters"></label>
  <p id="reconnect-panel-status" role="status">${studioT('Je opgeslagen ontwerp blijft beschikbaar om opnieuw te plaatsen.')}</p>`,
  `<button data-action="close">${studioT('Annuleren')}</button><button type="button" class="primary" data-action="confirm-reconnect-panel" data-value="${esc(id)}">${studioT('Verbinden')}</button>`);
}
async function reconnectSavedPanel(id) {
 const dialog=$('#modal'),button=dialog.querySelector('[data-action="confirm-reconnect-panel"]');
 if(!button||button.disabled)return;
 const cancelButtons=dialog.querySelectorAll('[data-action="close"]');
 const address=$('#reconnect-panel-ip'),code=$('#reconnect-panel-code'),status=$('#reconnect-panel-status');
 const details={id,action:'pair',address:address.value.trim(),code:code.value.trim()};
 if(button.dataset.resumeLink)details.code='@retry';
 if(!details.address||(details.code!=='@retry'&&details.code.length!==5)){
  status.textContent=studioT('Controleer het IP-adres en vul de installatiecode van vijf tekens in.');
  (details.address?code:address).focus();
  return;
 }
 const keepOpen=event=>event.preventDefault();
 dialog.addEventListener('cancel',keepOpen);
 for(const cancel of cancelButtons)cancel.disabled=true;
 address.readOnly=code.readOnly=button.disabled=true;
 try {
  status.textContent=studioT('Paneel opnieuw verbinden…');
  await queueSave();
  const result=await api('POST','/studio/panel-transport',details);
  code.value='';
  dialog.close();
  await refreshPanelMetadata();
  render();
  toast(studioT(result.available?'Paneel opnieuw verbonden.':'De koppeling is ingesteld. Het paneel staat nog op pauze.'));
 }catch(error){
  if(!showPairingIssue(error,status,button,code))status.textContent=studioError(error.message);
 }finally{
  dialog.removeEventListener('cancel',keepOpen);
  for(const cancel of cancelButtons)cancel.disabled=false;
  address.readOnly=code.readOnly=button.disabled=false;
 }
}
function panelAvailabilityView(){
 if(!configuration)return '';
 const absent=state.panels.filter(p=>{const live=panelPresence(p.id);return live.missing||live.available===false;});
 if(!absent.length)return '';
 return `<div class="panel-availability">${absent.map(p=>{
  const live=panelPresence(p.id);
  return `<section class="panel-not-found" role="alert"><div><strong>${esc(p.name)} · ${studioT(live.missing?'Paneel niet gevonden':'Paneel niet bereikbaar')}</strong><p>${studioT(live.missing?'Dit paneel is niet meer gekoppeld aan Homey. Je kunt de opgeslagen paneelconfiguratie verwijderen.':'Het paneel is nog gekoppeld aan Homey. Controleer de stroomvoorziening en netwerkverbinding.')}</p></div>${live.missing?`<button class="danger" data-action="remove-missing-panel" data-value="${esc(p.id)}">${studioT("Paneel verwijderen")}</button>`:panelReconnectButton(p.id)}</section>`;
 }).join('')}<button class="small" data-action="check-panels">${studioT("Opnieuw controleren")}</button></div>`;
}
let publishingPanelId=null,preparingPanelId=null,savingPanelDraft=false,publicationPollBusy=false,publicationEpoch=0;
function publicationCanMerge(revision){return typeof designRevision==='undefined'||revision===designRevision&&lastSavedRevision===designRevision;}
function placementProgressLabel(progress) {
 if(progress?.stage==='sending' && progress.total>0)
  return studioT("Ontwerp versturen · ⟦0⟧%",{0:Math.floor(100*progress.sent/progress.total)});
 if(progress?.stage==='confirming')return studioT("Wachten op paneelbevestiging…");
 if(progress?.stage==='preparing')return studioT("Ontwerp voorbereiden…");
 return studioT("Wordt geplaatst…");
}
/** Use the same delivery state on cards and in the editor. */
function panelPublicationControl(p){
 const {sending,pending,label,unavailable}=panelDelivery(p);
 return `<div class="panel-publication" data-panel-publication="${esc(p.id)}"><span class="publication-status ${sending?'sending':pending?'pending':'current'}" role="status">${label}</span>${pending||sending?`<button class="small ${sending?'':'publish-needed'}" data-action="send-panel" data-value="${esc(p.id)}" ${sending||unavailable?'disabled':''}>${studioT(sending?'Plaatsen…':'Op paneel plaatsen')}</button>`:''}</div>`;
}
/** Derive delivery from confirmed controller data and any outstanding local edit. */
function panelDelivery(p){
 const live=panelPresence(p.id);
 const sending=publishingPanelId===p.id||live.publishing===true;
 const unavailable=!!live.missing||!p.demo&&(live.available!==true||live.transport?.connected===false);
 const pending=unavailable||p.dirty===true||live.needsDeploy!==false||!!live.designConflict;
 const label=sending?placementProgressLabel(live.progress):studioT(unavailable?'Paneel niet bereikbaar':
  live.designConflict?'Ander ontwerp op paneel':pending?'Nog niet op paneel geplaatst':'Paneel is bijgewerkt');
 return {sending,pending,label,unavailable};
}
/** Derive button availability and keep the preview separate from live panels. */
function panelSendStatus(p) {
 const {sending,pending,label,unavailable}=panelDelivery(p);
 return {
  disabled:!!publishingPanelId||!!preparingPanelId||sending||unavailable,
  progress:sending?label:'',
  pending,
  changes:sending?'':!p.demo?label:pending?studioT('Wijzigingen sinds het laden van het voorbeeld'):'',
 };
}
/** Describe the active Studio revision independently of panel delivery. */
function draftNotice(){
 return studioT(typeof designRevision==='number'&&designRevision!==lastSavedRevision?'Nog niet opgeslagen':'Opgeslagen in Studio');
}
/** Update only the visible draft label during edits. */
function updateDraftNotice(){
 const label=document.querySelector('[data-studio-draft]');
 if(label)label.textContent=draftNotice();
 if(typeof refreshPanelButtons==='function')refreshPanelButtons();
}
/** Keep saving and delivery separate even when a panel is unreachable. */
function panelSendControl(p) {
 const status=panelSendStatus(p);
 return `<div class="panel-send" data-panel-send="${esc(p.id)}">
  <button type="button" data-action="save-panel-draft" ${savingPanelDraft?'disabled':''}>${studioT('Opslaan')}</button>
  <button type="button" class="primary" data-action="prepare-panel-deploy" ${status.disabled?'disabled':''}>${studioT('Op paneel plaatsen')}</button>
  <span data-panel-difference class="publication-status ${status.pending?'pending':'current'}" role="status">${esc(status.changes)}</span>
  <span class="publication-status sending" role="status">${esc(status.progress)}</span>
 </div>`;
}
/** Disables layout replacement while the target cannot accept a placement. */
function panelReplacementDisabled(panel){
 return panel.demo||panelSendStatus(panel).disabled;
}
/** Returns the other editable designs in this controller's workspace. */
function panelLayoutSources(targetId){
 return state.panels.filter(panel=>panel.id!==targetId&&!panel.demo&&!panelPresence(panel.id).missing&&
  panel.pages.some(page=>page.enabled));
}
/** Confirm a blank or factory reset for the selected panel. */
function showPanelResetDialog(id){
 const target=state.panels.find(panel=>panel.id===id);
 if(!target||panelReplacementDisabled(target))return;
 modal(studioT('Configuratie resetten'),studioT('Bestemming: ⟦0⟧',{0:target.name}),
  `<p class="placement-error" data-placement-error role="alert" hidden></p>
   <label class="field"><span>${studioT('Nieuwe indeling')}</span>
    <select id="panel-layout-source">
     <option value="empty">${studioT('Lege configuratie (één lege pagina)')}</option>
     <option value="default">${studioT('Fabrieksconfiguratie (startontwerp van Studio)')}</option>
    </select>
   </label>
   <p>${studioT('Studio overschrijft de pagina’s, paginakoppelingen en ontwerpinstellingen op dit paneel.')}</p>
   <p>${studioT('Ook je huidige concept en de pincodes van dit paneel vervallen.')} ${studioT('De koppeling en het netwerk blijven behouden.')}</p>
    <p><strong>${studioT('Weet je zeker dat je de huidige configuratie wilt vervangen?')}</strong></p>`,
  `<button type="button" data-action="close">${studioT('Annuleren')}</button>
   <button type="button" class="primary" data-action="confirm-panel-reset" data-value="${esc(id)}">${studioT('Vervangen en plaatsen')}</button>`);
}
/** Copies the design and rewrites page links for the target without changing the source or library. */
function copyPanelLayout(source,target,slots,operationId){
 const copied=structuredClone(source);
 const pageIds=new Map(copied.pages.map((page,index)=>[page.id,`copy-${operationId}-${index+1}`]));
 const remapLink=link=>typeof link==='string'?pageIds.get(link):{...link,page:pageIds.get(link.page)};
 for(const page of copied.pages){
  page.id=pageIds.get(page.id);
  if(page.buttonSheetOf)page.buttonSheetOf=pageIds.get(page.buttonSheetOf);
  if(page.returnPage!==undefined)page.returnPage=pageIds.get(page.returnPage);
  if(page.navigation)page.navigation=Object.fromEntries(Object.entries(page.navigation)
   .map(([button,link])=>[button,remapLink(link)]));
  if(page.deviceLinks)page.deviceLinks=page.deviceLinks.map(link=>link&&remapLink(link));
 }
 if(copied.startPageId!==undefined)copied.startPageId=pageIds.get(copied.startPageId);
 for(const field of ['id','name','room','demo','controller','lastSave','dirty','starterBase',
  'starterVersion','initialDeployPending','initialDesignSignature','backupFirmware']){
  delete copied[field];
  if(Object.hasOwn(target,field))copied[field]=target[field];
 }
 DisplayModel.syncPanelBars(copied,slots);
 return copied;
}
function mergePanelPublication(items,revision){
 for(const info of items){const live=configuration?.panels.find(p=>p.id===info.id);if(live)Object.assign(live,info);const p=state.panels.find(p=>p.id===info.id);if(p&&publicationCanMerge(revision))p.dirty=info.needsDeploy;}
 updatePublicationControls();
}
function updatePublicationControls(){
 const reset=document.querySelector('[data-action="reset-panel"]');
 if(reset){
  const target=state.panels.find(p=>p.id===reset.dataset.value);
  reset.disabled=!target||panelReplacementDisabled(target);
 }
 const sendControl=document.querySelector('[data-panel-send]');
 const selectedPanel=sendControl&&state.panels.find(p=>p.id===sendControl.dataset.panelSend);
 if(selectedPanel){
  const status=panelSendStatus(selectedPanel);
  sendControl.querySelector('[data-action="save-panel-draft"]').disabled=savingPanelDraft;
  sendControl.querySelector('[data-action="prepare-panel-deploy"]').disabled=status.disabled;
  const difference=sendControl.querySelector('[data-panel-difference]');
  difference.className='publication-status '+(status.pending?'pending':'current');
  for(const [selector,message] of [['[data-panel-difference]',status.changes],['.sending',status.progress]]){
   const notice=sendControl.querySelector(selector);
   if(notice.textContent!==message)notice.textContent=message;
  }
 }
 if(typeof refreshPanelButtons==='function')refreshPanelButtons();
 for(const element of document.querySelectorAll('[data-panel-publication]')){const p=state.panels.find(p=>p.id===element.dataset.panelPublication);if(p)element.outerHTML=panelPublicationControl(p);}
}
async function savePanelDraft(){
 if(savingPanelDraft)return;
 savingPanelDraft=true;
 updatePublicationControls();
 try{
  if(!publishingPanelId||designRevision!==lastSavedRevision)await queueSave();
  toast(studioT('Ontwerp opgeslagen.'));
  return true;
 }catch{/* queueSave reports the save error. */}
 finally{savingPanelDraft=false;updatePublicationControls();}
}

async function preparePanelDeployment(id){
 if(!id||preparingPanelId||publishingPanelId)return;
 const activeView=view;
 const selectedPanel=panelId;
 preparingPanelId=id;
 updatePublicationControls();
 try{
  await queueSave({notifyError:false});
  if(view===activeView&&panelId===selectedPanel)showPanelPublishDialog(id);
 }catch(error){
  if(typeof reportDesignRevisionConflict==='function'&&reportDesignRevisionConflict(error))return;
  const message=studioT('Niet opgeslagen:')+' '+error.message;
  if(view===activeView&&panelId===selectedPanel)showPanelPublishDialog(id,message);
  else toast(message);
 }
 finally{preparingPanelId=null;updatePublicationControls();}
}
function showPanelPublishDialog(id,saveError=''){
 const p=state.panels.find(p=>p.id===id);if(!p)return;
 const presence=panelPresence(id);
 const blocker=presence.missing?studioT("Paneel niet gevonden"):
  !p.pages.some(pg=>pg.enabled)?studioT("Schakel minimaal één pagina in."):'';
 panelId=id;if(!p.pages.some(pg=>pg.id===pageId))pageId=p.pages[0]?.id||'';
 panelPublishModal(studioT("Plaatsen op")+' '+p.name,studioT(presence.designConflict?"Studio kan het actieve ontwerp niet koppelen. Plaats een ontwerp om de koppeling te herstellen.":"De configuratie wordt naar dit fysieke paneel verstuurd."),
  `<div class="sim-banner"><strong>${studioT("Bestemming: ⟦0⟧", {0:esc(p.name)})}</strong><br>${studioT("⟦1⟧ knopmodules · ⟦2⟧ actieve pagina’s",{1:p.count,2:p.pages.filter(pg=>pg.enabled).length})}</div><p>${studioT("Studio maakt eerst een back-up en leest de configuratie na versturen terug. Je ontwerpen en paneelinstellingen worden samen toegepast.")}</p>`,
  studioT("Nu plaatsen op ⟦0⟧",{0:esc(p.name)}),saveError,blocker);
}
function panelPublishModal(title,subtitle,body,confirmLabel,saveError='',blocker=''){
 const message=saveError||blocker;
 const action=saveError?'prepare-panel-deploy':'confirm-save';
 const label=saveError?studioT("Opnieuw proberen"):confirmLabel;
 const confirm=blocker&&!saveError?'':`<button class="primary" data-action="${action}">${label}</button>`;
 modal(title,subtitle,
  `<p class="placement-error" data-placement-error role="alert" ${message?'':'hidden'}>${esc(message)}</p>${body}`,
  `<button data-action="close">${studioT("Terug")}</button>${confirm}`);
}
function placementPause(){return new Promise(resolve=>setTimeout(resolve,1000));}
async function waitForPlacement(operationId,onProgress){
 let deadline=Date.now()+150000,previousProgress;
 let failedChecks=0;
 while(Date.now()<deadline){
  let job;
  try {
   job=await api('GET','/studio/deploy/status/'+encodeURIComponent(operationId));
   if(!['running','succeeded','failed'].includes(job?.status))throw new Error(studioT("De plaatsingsstatus ontbreekt."));
   failedChecks=0;
  }catch(error){
   if(++failedChecks>=3)throw error;
   await placementPause();
   continue;
  }
  if(job.status==='succeeded'){
   if(!job.result?.state)throw new Error(studioT("De plaatsing is afgerond, maar de bevestiging ontbreekt. Open de configuratie opnieuw."));
   return job.result;
  }
  if(job.status==='failed')throw new Error(studioError(job.error||studioT("De configuratie kon niet op het paneel worden geplaatst.")));
  const progress=JSON.stringify(job.progress);
  if(progress!==previousProgress) {
   previousProgress=progress;
   deadline=Date.now()+150000;
   onProgress?.(job.progress);
  }
  await placementPause();
 }
 throw new Error(studioT("Het plaatsen duurt langer dan verwacht. Open de configuratie opnieuw om de status te controleren."));
}
/** Saves a blank or copied layout, or lets the controller build the starter, then verifies placement. */
async function publishSelectedPanel(button,{resetMode='',resetDefault=resetMode==='default',copyFrom='',id=panelId}={}){
 if(publishingPanelId)return;
 const saveReplacement=resetMode==='empty'||Boolean(copyFrom);
 const replacing=resetDefault||saveReplacement;
 const targetPanel=replacing&&state.panels.find(item=>item.id===id);
 if(replacing&&(!targetPanel||panelReplacementDisabled(targetPanel)))return;
 if(resetDefault&&!resetMode){
  if(typeof chooseDesktopStarterHome==='function'&&location.protocol==='file:'&&!catalog.nativeHomeAssistant&&
     (sharedPanelEditor?sharedPanelEditor.target.controller==='desktop':!configuration?.homeyConnection&&!catalog.homey)){
   button.disabled=true;
   try{await chooseDesktopStarterHome('desktop');}
   catch(error){toast(studioError(error.message));return;}
   finally{button.disabled=false;}
   if(!button.isConnected||publishingPanelId)return;
  }
 }
 const operationId=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 button.disabled=true;button.textContent=studioT("Plaatsen en controleren…");publishingPanelId=id;publicationEpoch++;updatePublicationControls();
 const dialog=$('#modal');
 const errorBox=dialog.querySelector?.('[data-placement-error]');
 const chooser=copyFrom||resetMode?dialog.querySelector?.('#panel-layout-source'):null;
 const closeButtons=chooser?dialog.querySelectorAll('[data-action="close"]'):[];
 const preventClosing=event=>event.preventDefault();
 if(chooser){
  chooser.disabled=true;
  dialog.addEventListener('cancel',preventClosing);
  for(const close of closeButtons)close.disabled=true;
 }
 if(errorBox){errorBox.hidden=true;errorBox.textContent='';}
 let draftSaved=false;
 try {
  if(saveReplacement&&!button.dataset.copySaved){
   const source=copyFrom?panelLayoutSources(id).find(item=>item.id===copyFrom):{
    count:0,pages:[{name:studioT('Thuis'),enabled:true,screen:null,modules:[]}]
   };
   if(!source)throw new Error(studioT('Het bronpaneel is niet meer beschikbaar.'));
   const slots=panelPresence(id).barSlots||targetPanel.barSlots||
    Array.from({length:targetPanel.count},(_,i)=>i+1);
   const replacement=copyPanelLayout(source,targetPanel,slots,operationId);
   await queueSave({notifyError:false,replacement});
   button.dataset.copySaved='true';
  }else if(lastSavedRevision!==designRevision)await queueSave({notifyError:false});
  const revision=designRevision;
  draftSaved=true;
  if(!resetDefault&&typeof DesignAdvice!=='undefined')DesignAdvice.placement(id);
  let acknowledgement;
  try{acknowledgement=await api('POST','/studio/deploy/start',{panelId:id,operationId,
   ...(resetDefault?{resetDefault:true}:{}),...(replacing?{expectedRevision:controllerRevision}:{})});}
  catch(error){try{await api('GET','/studio/deploy/status/'+operationId);}catch{throw error;}}
  const result=await waitForPlacement(acknowledgement?.operationId||operationId,progress=>{
   const live=configuration?.panels.find(p=>p.id===id);
   if(live) live.progress=progress;
   button.textContent=placementProgressLabel(progress);
   updatePublicationControls();
  });
  if(publicationCanMerge(revision)){
   adoptStudioState(result);
   if(replacing&&panelId===id){
    const target=state.panels.find(item=>item.id===id);
    pageId=DevicePages.startPage(target,state)?.id||target.pages[0]?.id||'';
    panelPreviewPages.delete(id);
    resetPreviewHistory(target,false);
    resetPreviewHistory(target,true);
   }
  }
   const publication=result.status?.publication?.find(p=>p.id===id);
  if(publication)mergePanelPublication([{...publication,publishing:false,progress:null}],revision);
  else {
   const live=configuration?.panels.find(p=>p.id===id);
   if(live)Object.assign(live,{needsDeploy:state.panels.some(p=>p.id===id&&p.dirty),hasApplied:true,designConflict:false,publishing:false,progress:null});
  }
  if(button.isConnected&&dialog.open)dialog.close();
  const target=state.panels.find(p=>p.id===id);
  const pending=target?.dirty===true||publication?.needsDeploy===true;
  render();
  toast(studioT(pending?'Configuratie op ⟦0⟧ geplaatst en gecontroleerd. Het concept bevat nog wijzigingen.':
   'Configuratie op ⟦0⟧ geplaatst en gecontroleerd.',{0:target?.name||id}));
  if(result.warnings?.length&&!dialog.open)modal(studioT("Configuratie geplaatst"),studioT("Waarschuwing"),result.warnings.map(warning=>`<p>${esc(studioError(warning))}</p>`).join(''),`<button data-action="close">${studioT("Sluiten")}</button>`);
 }catch(error){
  if(!resetDefault&&typeof reportDesignRevisionConflict==='function'&&reportDesignRevisionConflict(error))return;
  button.textContent=studioT("Opnieuw proberen");
  if(draftSaved&&typeof DesignAdvice!=='undefined')DesignAdvice.placementFailure(id,error);
  const message=resetDefault?studioT('Standaardconfiguratie herstellen mislukt')+' · '+studioError(error.message):
   draftSaved?studioT('Ontwerp opgeslagen. Plaatsen mislukt: ⟦0⟧',{0:error.message}):
   studioT('Niet opgeslagen:')+' '+error.message;
  if(errorBox?.isConnected&&button.isConnected&&dialog.open){
   errorBox.hidden=false;
   errorBox.textContent=message;
   errorBox.scrollIntoView({block:'nearest'});
  }else toast(message);
  try{const status=await api('GET','/studio/status');mergePanelPublication(status?.publication||[],designRevision);}catch{/* The next refresh checks the confirmed state again. */}
  button.disabled=false;
 }
 finally{
  if(chooser){
   chooser.disabled=Boolean(button.dataset.copySaved);
   dialog.removeEventListener('cancel',preventClosing);
   for(const close of closeButtons)close.disabled=false;
  }
  publishingPanelId=null;publicationEpoch++;updatePublicationControls();
 }
}
async function pollPanelPublication(){
 if(publishingPanelId||publicationPollBusy||typeof homeyReady==='undefined'||!homeyReady||!studioVisible()||!configuration?.panels.some(p=>p.publishing))return;
 publicationPollBusy=true;const revision=designRevision,epoch=publicationEpoch;
 try {
  const result=await api('GET','/studio/status');
  if(!publishingPanelId&&epoch===publicationEpoch)mergePanelPublication(result.publication||[],revision);
 }catch{/* Opening the configuration checks the status again. */}
 finally{publicationPollBusy=false;}
}
function configurationPanel(){return configuration?.panels.find(p=>p.id===panelId)}

const rearLightingDrafts=new Map();
function rearLightingView(){
 const connected=configurationPanel();
 if(!DisplayModel.hasPanelRgb(connected?.connectors))return '';
 if(!connected?.rearLighting) {
  const build=Number(/^0\.3\.(\d+)$/.exec(connected?.firmware)?.[1]);
  const needsUpdate=connected?.available===true && build<89;
  const message=needsUpdate ? 'Beschikbaar vanaf firmware 0.3.89.' : connected?.available===false ?
   'Maak verbinding met het paneel om de achterverlichting uit te lezen.' :
   'De instellingen voor de achterverlichting zijn nog niet opgehaald.';
  return `<section class="rear-lighting"><h3>${studioT('Achterverlichting')}</h3><p class="muted">${studioT(message)}</p>
   ${needsUpdate?'':`<button type="button" class="small" data-action="check-panels">${studioT('Opnieuw proberen')}</button>`}</section>`;
 }
 const current=connected.rearLighting;
 const draft=rearLightingDrafts.get(connected.id)||current;
 const fixed=draft.mode!=='button';
 const automatic=draft.mode==='auto';
 const brightness=automatic?current.actual??null:draft.percent;
 const colors=ColorPalette.colors(state);
 const selected=colors.find(color=>color.color.toLowerCase()===draft.color.toLowerCase());
 const options=[...(!selected?[{value:'',name:draft.color.toUpperCase()}]:[]),
  ...colors.map(color=>({value:color.id,name:paletteColorName(color)}))];
 return `<section class="rear-lighting"><h3>${studioT('Achterverlichting')}</h3>
  <label class="field"><span>${studioT('Achterleds op alle pagina’s')}</span>
   <select data-rear-lighting="mode">
    <option value="button" ${fixed?'':'selected'}>${studioT('Per knop')}</option>
    <option value="fixed" ${fixed?'selected':''}>${studioT('Vaste kleur')}</option>
   </select></label>
  ${fixed?`${palettePickerField(studioT('Wandverlichting'),'data-rear-lighting="color" data-palette-fallback="'+draft.color+'"',selected?.id,options,draft.color)}
   <label class="field rear-light-level"><span>${studioT('Helderheid')} <output>${brightnessLabel(brightness)}</output></span>
    <input data-rear-lighting="percent" type="range" min="0" max="100" value="${brightness??0}"
      aria-valuetext="${brightnessLabel(brightness)}"></label>
   <label class="configuration-switch"><span><strong>${studioT('Automatisch dimmen')}</strong></span>
    <input data-rear-lighting="auto" type="checkbox" ${automatic?'checked':''}></label>`:''}
  <button type="button" class="small" data-action="save-rear-lighting" ${!rearLightingDrafts.has(connected.id)||connected.available===false?'disabled':''}>${studioT('Achterverlichting opslaan')}</button></section>`;
}

function updateRearBrightness(value){
 const slider=$('[data-rear-lighting="percent"]');
 showBrightness(slider,slider.closest('label').querySelector('output'),value);
}
function applyRearLighting(input){
 const key=input.dataset.rearLighting;
 const connected=configurationPanel();
 if(!connected?.rearLighting)return;
 const draft={...connected.rearLighting,...rearLightingDrafts.get(connected.id)};
 if(key==='mode') draft.mode=input.value;
 if(key==='color') draft.color=ColorPalette.resolve(state,input.value)||draft.color;
 if(key==='auto') draft.mode=input.checked?'auto':'fixed';
 if(key==='percent'){
  draft.mode='fixed';
  draft.percent=Number(input.value);
  $('[data-rear-lighting="auto"]').checked=false;
 }
 rearLightingDrafts.set(connected.id,draft);
 if(key==='mode'){
  render();
  $('[data-rear-lighting="mode"]')?.focus({preventScroll:true});
  return;
 }
 $('[data-action="save-rear-lighting"]').disabled=connected.available===false;
 if(key==='auto'||key==='percent')
  updateRearBrightness(draft.mode==='auto'?connected.rearLighting.actual??null:draft.percent);
 if(key==='auto'&&input.checked)refreshAutomaticBrightness();
}
document.addEventListener('input',event=>{
 if(event.target.dataset.rearLighting==='percent')applyRearLighting(event.target);
});
document.addEventListener('change',event=>{
 const key=event.target.dataset.rearLighting;
 if(key&&key!=='percent')applyRearLighting(event.target);
});
function panelSetting(id){
 const live=configurationPanel();
 return panel()?.deviceSettings?.[id]??
  (id==='autoBrightnessEnabled'?live?.autoBrightness?.enabled:undefined)??
  live?.settings?.[id]??ConfigSchema.find(f=>f.id===id)?.value;
}
function panelBrightnessValue(p){
 const live=configurationPanel();
 return panelSetting('autoBrightnessEnabled') ? live?.autoBrightness?.main??null :
  p.brightness??live?.brightness??100;
}
function brightnessLabel(value){return value===null?studioT('onbekend'):value+'%';}
function showBrightness(slider,output,value){
 const label=brightnessLabel(value);
 slider.value=value??0;
 slider.setAttribute('aria-valuetext',label);
 output.textContent=label;
}
function updatePanelBrightness(value){
 showBrightness($('#configuration-brightness'),$('#brightness-output'),value);
}
let brightnessReadPending=false;
async function refreshAutomaticBrightness(){
 if(!homeyReady||!studioVisible()||brightnessReadPending||
     !($('[data-panel-setting="autoBrightnessEnabled"]')?.checked||$('[data-rear-lighting="auto"]')?.checked))return;
 const live=configurationPanel();
 if(!live||live.available===false)return;
 const id=live.id;
 brightnessReadPending=true;
 try{
  const {autoBrightness,rearBrightness}=await api('GET','/studio/panel/'+encodeURIComponent(id)+'/brightness');
  const current=configurationPanel();
  if(current?.id!==id)return;
  current.autoBrightness=autoBrightness;
  if(current.rearLighting)current.rearLighting.actual=rearBrightness??null;
  if($('[data-panel-setting="autoBrightnessEnabled"]')?.checked)
   updatePanelBrightness(autoBrightness?.main??null);
  if($('[data-rear-lighting="auto"]')?.checked)updateRearBrightness(rearBrightness??null);
 }catch{/* The next refresh can recover a missed reading. */}
 finally{brightnessReadPending=false;}
}
// Allow firmware-specific help for existing design fields.
function settingsField(id,general=false,hint){const f=ConfigSchema.find(f=>f.id===id),value=general?configuration.dateTime[id]:panelSetting(id);if(!f)return '';const attrs=`data-${general?'app':'panel'}-setting="${id}"`;return f.type==='checkbox'?`<label class="configuration-switch"><span><strong>${esc(studioT(f.label))}</strong>${f.hint?`<small>${esc(studioT(hint||f.hint))}</small>`:''}</span><input type="checkbox" ${attrs} ${value?'checked':''}></label>`:`<label class="field"><span>${esc(studioT(f.label))}${id.includes('Luminance')?' (lux)':id.includes('Percent')?' (%)':id==='temperatureCalibration'?' (°C)':''}</span>${f.values?`<select ${attrs}>${f.values.map(v=>`<option value="${esc(v.id)}" ${value===v.id?'selected':''}>${esc(studioT(v.label))}</option>`).join('')}</select>`:`<input ${attrs} type="${f.type==='number'?'number':'text'}" ${f.min!==undefined?`min="${f.min}"`:''} ${f.max!==undefined?`max="${f.max}"`:''} ${f.type==='number'?'step="any"':'maxlength="2"'} value="${esc(value)}">`}</label>`}
function configurationCard(icon,title,note,body){return `<section class="box configuration-card"><div class="boxtitle"><div class="row"><span class="configuration-card-icon" aria-hidden="true">${icon}</span><div><h3>${title}</h3><p>${note}</p></div></div></div><div class="configuration-card-body">${body}</div></section>`}
const studioAssetLoads=new Map();
function loadStudioAsset(file){
 if(!studioAssetLoads.has(file)){
  studioAssetLoads.set(file,new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   const hostVersion=new URLSearchParams(location.search).get('ha');
   const asset=new URL(file,document.baseURI);
   if(hostVersion)asset.searchParams.set('ha',hostVersion);
   script.src=asset.href;
   script.onload=()=>{script.remove();resolve();};
   script.onerror=()=>{script.remove();reject(new Error(studioT('Studio kon niet laden:')+' '+file));};
   document.head.append(script);
  }).finally(()=>studioAssetLoads.delete(file)));
 }
 return studioAssetLoads.get(file);
}
// The overview is a separate step on small screens. Desktop keeps the menu beside the form.
let settingsOverview=false;
const compactSettings=()=>globalThis.matchMedia?.('(max-width:750px)').matches===true;

// Use the same order for rendering, keyboard movement and the current location.
function settingsGroups(){
 return [
  ['Vormgeving',[
   ['colors','Kleurenpalet','Benoemde kleuren voor je knoppen'],
   ['icons','Eigen iconen','SVG toevoegen en terughalen'],
   ['backgrounds','Achtergronden','Voor hoofdschermen en knopschermen'],
  ]],
  ['Verbindingen',[
   ['connections','Koppelingen','Homey en Home Assistant'],
   ['mqtt','MQTT','Servers en berichten'],
  ]],
  ['Systeem',[
   ...(!configuration.homeyConnection?[['dateTime','Datum en tijd']]:[]),
   ...(globalThis.window?.desktopStudio?.appUpdate?[['appUpdates','App updates']]:[]),
   ['firmware','Firmware','Paneelupdates'],
   ['manage','Beheer','Diagnostiek en reservekopie'],
  ]],
 ];
}

// Resolve a section again after the host controller changes.
function currentSetting(groups=settingsGroups()){
 const group=groups.find(([,items])=>items.some(([id])=>id===configurationSection))||groups[0];
 const section=group[1].find(([id])=>id===configurationSection)||group[1][0];
 return [group[0],section];
}

// Distinguish connections, message brokers and updates with the Studio line style.
const settingPaths={
  colors:'M12 3a9 9 0 1 0 0 18c4 0 1-4 3-5s6 1 6-4a9 9 0 0 0-9-9ZM7 11h.5M10 7h.5M15 7h.5M17 11h.5',
  icons:'M12 2l5 8H7ZM3 14h7v7H3Zm18 3.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  backgrounds:'M3 3h18v18H3ZM3 17l5-5 4 4 4-5 5 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  connections:'M9 7H7a5 5 0 0 0 0 10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8',
  mqtt:'M9 3h6v5H9ZM3 16h6v5H3Zm12 0h6v5h-6ZM12 8v4M6 16v-4h12v4',
  firmware:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  manage:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  back:'M20 12H4m7-7-7 7 7 7',
  next:'M9 6l6 6-6 6',
  check:'M5 12l5 5L20 6',
  dateTime:'M3 5h18v15H3ZM7 3v4m10-4v4M3 10h18m-9 2v3l3 2',
  appUpdates:'M3 11a9 9 0 0 1 15-6l3 3m0-5v5h-5m5 5a9 9 0 0 1-15 6l-3-3m0 5v-5h5',
};

// Render a decorative icon next to a text label.
function settingIcon(id){
 return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${settingPaths[id]}"/></svg>`;
}

// Reuse the status targets that already receive connection updates in the sidebar.
function settingsConnectionStatus(){
 const host=studioHostController();
 return Object.entries(controllerConnections).filter(([id])=>id!==host).map(([id,controller])=>
  `<small>${esc(controller.title)} · <span data-connection-status="${esc(id)}">${esc(controllerConnectionStatus(controller.details()))}</span></small>`).join('');
}

// Mobile list entries open a detail page. Wide screens use a vertical tab list.
function settingsMenu(compact,groups){
 const role=compact?'':'role="tablist" aria-orientation="vertical"';
 return `<nav class="configuration-tabs" ${role} aria-label="${studioT('Configuratieonderdelen')}">
  ${groups.map(([group,items],column)=>`<div class="settings-group">${studioT(group)}</div>
   ${items.map(([id,label,note],row)=>{
    const active=id===configurationSection;
    const tab=compact?'':`role="tab" aria-controls="configuration-tab-panel" aria-selected="${active}" tabindex="${active?0:-1}"`;
    const detail=compact&&id==='connections'?settingsConnectionStatus():note?`<small>${studioT(note)}</small>`:'';
    return `<button id="configuration-tab-${id}" ${tab} style="--group-column:${column+1};--entry-row:${row+2}" data-action="configuration-section" data-value="${id}" class="${active&&!compact?'active':''}">
     ${settingIcon(id)}<span><strong>${studioT(label)}</strong>${detail}</span>${compact?settingIcon('next'):active?settingIcon('check'):''}</button>`;
   }).join('')}`).join('')}
 </nav>`;
}

// Avoid constructing a hidden settings form on the mobile overview.
function configurationView(){
 if(!configuration)return '<p>'+studioT('Configuratie wordt geladen…')+'</p>';
 const compact=compactSettings();
 const groups=settingsGroups();
 const [,section]=currentSetting(groups);
 configurationSection=section[0];
 const overview=compact&&settingsOverview;
 const heading=overview||!compact?`<div class="heading settings-heading"><h1>${studioT('Instellingen')}</h1></div>`:'';
 const back=compact&&!overview?`<button class="settings-back" data-action="settings-back">${settingIcon('back')}${studioT('Alle instellingen')}</button>`:'';
 const panel=compact?`aria-label="${esc(studioT(section[1]))}"`:`role="tabpanel" aria-labelledby="configuration-tab-${configurationSection}"`;
 return `${heading}${panelAvailabilityView()}<div class="configuration-layout">
  ${overview||!compact?settingsMenu(compact,groups):''}
  ${overview?'':`<div class="settings-detail">${back}<div class="configuration-content" id="configuration-tab-panel" ${panel}>
   ${configurationSection==='dateTime'?dateTimeConfigurationView():configurationSection==='colors'?paletteView():configurationSection==='icons'?customIconConfigurationView():configurationSection==='backgrounds'?backgroundConfigurationView():configurationSection==='mqtt'?mqttConfigurationView():configurationSection==='firmware'?firmwareConfigurationView()+firmwareReleaseView():configurationSection==='connections'?controllerConnectionsView():managementConfigurationView()}
  </div></div>`}
 </div>`;
}

// Restore focus to the selected entry when returning from a phone detail page.
function selectSettingsSection(id,back=false){
 settingsOverview=back;
 configurationSection=id;
 render();
 const compact=compactSettings();
 const target=compact&&!back?'.settings-back':'#configuration-tab-'+id;
 const button=document.querySelector?.(target);
 button?.focus({preventScroll:true});
 if(compact&&!back)globalThis.scrollTo?.({top:0,behavior:'instant'});
 else button?.scrollIntoView?.({block:'nearest'});
}
function panelStandbyView(panel){
 const sleep=panelPresence(panel.id).sleepState;
 const {scheduled=false,start='22:00',end='07:00',idle=false}=panel.standby||{};
 return `<section class="box configuration-card panel-standby" aria-labelledby="panel-standby-title">
  <div class="boxtitle"><div class="row"><span class="configuration-card-icon" aria-hidden="true">◷</span>
   <div><h3 id="panel-standby-title">${studioT("Slaapstand")}</h3>
   <p>${studioT("Alleen de klok blijft zichtbaar. Druk op een toets om de ingestelde startpagina te tonen.")}</p></div>
  </div></div>
  <div class="configuration-card-body">
   <label class="configuration-switch"><strong>${studioT("Volgens tijdschema")}</strong>
    <input type="checkbox" data-standby="scheduled" ${scheduled?'checked':''}></label>
   <div class="configuration-field-grid">
    <label class="field"><span>${studioT("Begintijd")}</span>
     <input type="time" required data-standby="start" value="${esc(start)}" ${scheduled?'':'disabled'}></label>
    <label class="field"><span>${studioT("Eindtijd")}</span>
     <input type="time" required data-standby="end" value="${esc(end)}" ${scheduled?'':'disabled'}></label>
   </div>
   ${sleep?`<p role="status">${studioT('Slaapt nu')}: <strong>${studioT(sleep.asleep?'Ja':'Nee')}</strong> · ${studioT('Automatisch slapen ingeschakeld')}: <strong>${studioT(sleep.automatic?'Ja':'Nee')}</strong></p>`:''}
   <label class="configuration-switch"><strong>${studioT("Na vijf minuten zonder toetsdruk")}</strong>
    <input type="checkbox" data-standby="idle" ${idle?'checked':''}></label>
  </div>
 </section>`;
}
function applyPanelStandby(input){
 const p=panel(),key=input.dataset.standby;
 const standby={scheduled:false,start:'22:00',end:'07:00',idle:false,...p.standby};
 const checkbox=input.type==='checkbox';
 const next={...standby,[key]:checkbox?input.checked:input.value};
 const valid=input.validity.valid;
 if (!valid || (next.scheduled && next.start===next.end)) {
  if(checkbox)input.checked=standby[key];else input.value=standby[key];
  toast(studioT(valid ? "Kies een verschillende begin- en eindtijd." : "Ongeldige slaapstandinstellingen."));
  return;
 }
 p.standby=next;
 if(key==='scheduled')for(const field of ['start','end'])
  $(`[data-standby="${field}"]`).disabled=!next.scheduled;
 mark();
}
function panelHomeReturnView(p){
 const seconds=p.homeReturnSeconds??0;
 return configurationCard('↩',studioT('Startpagina'),studioT('Terug naar de startpagina na inactiviteit.'),`
  ${panelStartPageField(p)}
  <label class="field"><span>${studioT('Terug na (seconden)')}</span>
   <input type="number" min="0" max="${DevicePages.MAX_HOME_RETURN_SECONDS}" step="1" required
    data-home-return-seconds aria-describedby="home-return-hint" value="${esc(seconds)}">
  </label>
  <p id="home-return-hint" class="configuration-hint">${studioT('Vul 0 in om automatisch teruggaan uit te schakelen.')}</p>`);
}
function applyPanelHomeReturn(input){
 const p=panel();
 const seconds=input.valueAsNumber;
 if(!DevicePages.validHomeReturnSeconds(seconds)){
  input.value=p.homeReturnSeconds??0;
  toast(studioT('Vul een heel aantal seconden tussen 0 en 86400 in.'));
  return;
 }
 if(seconds===(p.homeReturnSeconds??0))return;
 p.homeReturnSeconds=seconds;
 mark();
}
function panelTemperatureSettings(p){
 const live=panelPresence(p.id);
 if(p.demo||live.missing)return '';
 const {min,max,step}=SystemValues.temperatureOffsetLimits;
 const diagnostics=live.diagnostics;
 const offset=SystemValues.temperatureOffset(diagnostics?.temperatureOffset);
 const raw=diagnostics?.temperatureC;
 const readings=Number.isFinite(raw)?`<p>${studioT('Gemeten: ⟦0⟧ · Gecorrigeerd: ⟦1⟧',{
  0:esc(SystemValues.panelTemperatureText(raw,studioLanguage)),
  1:esc(SystemValues.panelTemperatureText(SystemValues.correctTemperature(raw,offset),studioLanguage))
 })}</p>`:'';
 return configurationCard('🌡',studioT('Temperatuurcorrectie'),studioT('Studio telt deze correctie op bij de gemeten paneeltemperatuur.'),
  `<label class="field"><span>${studioT('Correctie (°C)')}</span>
   <input type="number" min="${min}" max="${max}" step="${step}" value="${offset}" required
    data-temperature-offset="${esc(p.id)}">
  </label>${readings}`);
}
async function savePanelTemperatureOffset(input){
 const id=input.dataset.temperatureOffset;
 const live=panelPresence(id);
 const previous=SystemValues.temperatureOffset(live.diagnostics?.temperatureOffset);
 const offset=input.valueAsNumber;
 if(!SystemValues.validTemperatureOffset(offset)){
  input.value=previous;
  toast(studioT('Vul een waarde van −30,0 tot +30,0 °C in met maximaal één decimaal.'));
  return;
 }
 if(offset===previous)return;
 input.disabled=true;
 try{
  const result=await api('POST','/studio/configuration',{section:'panelTemperature',panelId:id,temperatureOffset:offset});
  const current=panelPresence(id);
  current.diagnostics={...current.diagnostics,temperatureOffset:result.temperatureOffset};
  if(typeof result.needsDeploy==='boolean')current.needsDeploy=result.needsDeploy;
  current.temperaturePlacementPending=result.temperaturePlacementPending===true;
  if(view==='config'&&panel()?.id===id)render();
  toast(studioT(result.temperaturePlacementPending?'Plaats het ontwerp opnieuw':'Temperatuurcorrectie opgeslagen.'));
 }catch(error){
  input.value=previous;
  toast(studioError(error.message));
 }finally{input.disabled=false;}
}
// Display the per-design signal check only for compatible station firmware.
function panelWifiSettings(p){
 const live=panelPresence(p.id);
 if(p.demo||live.missing)return '';
 const build=/^0\.3\.(\d+)$/.exec(live.firmware||'');
 const supported=build&&Number(build[1])>=232;
 const disabled=!supported||live.available!==true;
 return configurationCard(IconLibrary.svg('wifi','#126c58',24),studioT('Wifi van het paneel'),studioT(supported
  ?'Kies een ander 2,4 GHz-netwerk of wijzig het wifi-wachtwoord. De koppeling blijft behouden.'
  :'Wifi wijzigen vanuit Studio vereist paneelfirmware 0.3.232 of nieuwer.'),
  `${build&&Number(build[1])>=357?settingsField('wifiAutoReconnect',false,Number(build[1])>=377?'Alleen om 05.00 uur lokale paneeltijd. Bij −75 dBm of zwakker wisselt het paneel alleen als een ander toegangspunt minstens 10 dB sterker is. Plaats het ontwerp om de wijziging toe te passen.':null):
    `<p>${studioT('Automatisch opnieuw verbinden bij zwakke wifi vereist paneelfirmware 0.3.357 of nieuwer.')}</p>`}
   ${build&&Number(build[1])>=377?`<button type="button" data-action="panel-wifi-diagnostics" data-value="${esc(p.id)}" ${disabled?'disabled':''}>${studioT('Wifi-diagnose')}</button>`:''}
   <button type="button" data-action="panel-wifi-open" data-value="${esc(p.id)}" ${disabled?'disabled':''}>${studioT('Wifi wijzigen')}</button>`);
}
function showPanelWifi(id){
 const p=state.panels.find(panel=>panel.id===id);
 if(!p||panelPresence(id).available!==true)return;
 modal(studioT('Wifi wijzigen'),p.name,`
  <button type="button" data-action="panel-wifi-scan" data-value="${esc(id)}">${studioT('Zoek wifi-netwerken')}</button>
  <div id="panel-wifi-network-field" hidden><label class="field"><span>${studioT('Gevonden wifi-netwerken')}</span><select id="panel-wifi-networks"></select></label></div>
  <label class="field"><span>${studioT('Wifi-netwerknaam (SSID)')}</span><input id="panel-wifi-ssid" autocomplete="off" spellcheck="false" autocapitalize="none"></label>
  <label class="field"><span>${studioT('Wifi-wachtwoord')}</span><input type="password" id="panel-wifi-password" autocomplete="new-password"></label>
  <p id="panel-wifi-status" role="status">${studioT('Studio controleert de verbinding met het nieuwe netwerk voordat het paneel de instellingen bewaart.')}</p>`,
  `<button type="button" data-action="close">${studioT('Sluiten')}</button><button type="button" class="primary" data-action="panel-wifi-change" data-value="${esc(id)}">${studioT('Verbind met wifi')}</button>`);
 const networks=$('#panel-wifi-networks'), name=$('#panel-wifi-ssid');
 networks.addEventListener('change',()=>{if(networks.value)name.value=networks.value;});
 name.addEventListener('input',()=>{
  networks.value=[...networks.options].some(option=>option.value===name.value)?name.value:'';
 });
}
// Display live radio data separately from the last local 05:00 survey.
function wifiDiagnosticView(data){
 const point=ap=>`<p><strong>${esc(String(ap.rssi))} dBm</strong> · ${studioT('Kanaal')} ${esc(String(ap.channel))} · ${esc(String(ap.bssid))}</p>`;
 const date=String(data.date);
 const reason={200:'BEACON_TIMEOUT',201:'NO_AP_FOUND',202:'AUTH_FAIL',203:'ASSOC_FAIL',204:'HANDSHAKE_TIMEOUT',205:'CONNECTION_FAIL',8:'ASSOC_LEAVE',4:'ASSOC_EXPIRE',15:'4WAY_HANDSHAKE_TIMEOUT'}[data.reason];
 const stamp=data.when?new Date(data.when*1000).toLocaleString():'—';
 return `<h3>${studioT('Huidige verbinding')}</h3>
  ${data.station?esc(String(data.ssid))+point(data.station):'—'}
  <h3>${studioT('Alternatieven bij de nachtmeting')}</h3>
  ${data.date?`<p>${esc(date.slice(6)+'-'+date.slice(4,6)+'-'+date.slice(0,4))} · 05:00</p>${data.alternatives.slice(0,8).map(point).join('')||studioT('Geen alternatief gevonden.')}`:studioT('Nog geen nachtmeting beschikbaar.')}
  <h3>${studioT('Onderbrekingen sinds de herstart')} · ${esc(String(data.losses))}</h3>
  ${data.losses?`<p>${studioT('Laatste onderbreking')} · ${esc(stamp)} · ${studioT('Redencode')} ${esc(String(data.reason))} ${esc(reason||'')}</p>`:''}`;
}

// Use the existing owner job without requesting an active radio scan.
async function showWifiDiagnostics(id){
 const panel=state.panels.find(item=>item.id===id);
 if(!panel||panelPresence(id).available!==true)return;
 modal(studioT('Wifi-diagnose'),panel.name,'<div id="wifi-diagnostics" role="status">…</div>',
  `<button type="button" data-action="close">${studioT('Sluiten')}</button>`);
 const target=$('#wifi-diagnostics');
 try{
  const result=await panelWifiJob(id,{action:'wifi-diagnostics'},target);
  if(target.isConnected)target.innerHTML=wifiDiagnosticView(result.diagnostics);
 }catch(error){if(target.isConnected)target.textContent=studioError(error.message);}
}

// Poll only while the originating dialog remains open.
async function panelWifiJob(id,data,status){
 const request=body=>api('POST','/studio/panel-transport',{id,...body});
 let job=await request(data);
 const deadline=Date.now()+115000;
 while(job.status==='pending'&&status.isConnected&&Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,1000));
  if(!status.isConnected)return;
  job=await request({action:'wifi-status'});
 }
 if(job.status!=='succeeded')throw new Error(job.error||'Geen bevestiging van het paneel. Controleer het netwerk.');
 return job;
}

// Scan manually or change credentials from the Wi-Fi dialog.
async function runPanelWifi(id,action){
 const input=$('#panel-wifi-ssid'), password=$('#panel-wifi-password'), status=$('#panel-wifi-status');
 const controls=[...$('#modal').querySelectorAll('[data-action^="panel-wifi-"],#panel-wifi-networks,#panel-wifi-ssid,#panel-wifi-password')];
 if(!input||controls.some(control=>control.disabled))return;
 const scan=action==='wifi-scan';
 controls.forEach(control=>{control.disabled=true;});
 try {
  status.textContent=studioT(scan?'Zoekt wifi-netwerken…':'Het paneel probeert het nieuwe wifi-netwerk…');
  const pending=panelWifiJob(id,scan?{action}:{action,ssid:input.value,password:password.value},status);
  if(!scan)password.value='';
  const job=await pending;
  if(!status.isConnected)return;
  if(scan){
   const networks=$('#panel-wifi-networks');
   networks.replaceChildren(new Option(studioT('Kies een gevonden netwerk'),''),...job.networks.map(name=>new Option(name,name)));
   $('#panel-wifi-network-field').hidden=!job.networks.length;
   if(!input.value&&typeof job.current==='string')input.value=job.current;
   networks.value=job.networks.includes(input.value)?input.value:'';
   status.textContent=studioT(job.networks.length?'Kies een gevonden netwerk of vul zelf de naam in.':'Geen wifi-netwerken gevonden. Vul de naam handmatig in.');
   return;
  }
  status.textContent=studioT('Wifi gewijzigd. Het paneel is bereikbaar op ⟦0⟧.',{0:job.address});
  await refreshPanelMetadata();
 }catch(error){if(status.isConnected)status.textContent=studioError(error.message);}
 finally{controls.forEach(control=>{control.disabled=false;});}
}

// Shows Ethernet settings only after an authenticated report confirms the module.
function panelEthernetSettings(p){
 const live=panelPresence(p.id);
 if(p.demo||live.available!==true)return '';
 return `<div data-ethernet-panel="${esc(p.id)}"></div>`;
}
const ethernetModes=['Automatisch','100 Mbit/s · full duplex','100 Mbit/s · half duplex',
 '10 Mbit/s · full duplex','10 Mbit/s · half duplex'];
let ethernetRead;

// Reads only the selected panel, with one in-flight request across editor renders.
async function mountPanelEthernet(){
 const host=$('[data-ethernet-panel]');
 if(!host)return;
 const id=host.dataset.ethernetPanel;
 const request=(action,data={})=>api('POST','/studio/panel-transport',{id,action,...data});
 if(ethernetRead?.id!==id||Date.now()-ethernetRead.time>15000){
  ethernetRead={id,time:Date.now(),report:request('ethernet-status').catch(()=>null)};
 }
 const report=await ethernetRead.report;
 if(!host.isConnected||report?.ethernet?.present!==true)return;
 host.innerHTML=configurationCard('⇄','Ethernet',`<span data-ethernet-link>${esc(ethernetLinkText(report.ethernet))}</span>`,
  panelEthernetFields(report)+panelEthernetApplyButton(report));
 if(host.closest('.compose-panel-options'))mountPanelSections(host);
 bindPanelEthernetSettings(host,id,report);
}

// Uses the same mode selector and recovery text in both panel screens.
function panelEthernetFields(report){
 const ethernet=report.ethernet;
 const canSave=report.network==='ethernet'&&!ethernet.testing;
 const disabled=canSave?'':' disabled';
 return `<label class="field"><span>${studioT('Snelheid en duplex')}</span><select data-ethernet-mode${disabled}>
   ${ethernetModes.map((label,mode)=>`<option value="${mode}" ${ethernet.mode===mode?'selected':''}>${esc(studioT(label))}</option>`).join('')}
  </select></label>
  <p role="status" data-ethernet-status>${studioT(canSave
   ?'Bij verbindingsverlies herstelt het paneel de vorige Ethernet-instelling.'
   :'Instellen kan zodra het paneel via Ethernet bereikbaar is.')}</p>`;
}

// Places the shared apply action in either a settings card or a dialog footer.
function panelEthernetApplyButton(report){
 const disabled=report.network!=='ethernet'||report.ethernet.testing;
 return `<button type="button" class="primary" data-ethernet-save${disabled?' disabled':''}>${studioT('Toepassen')}</button>`;
}

// Runs the existing trial and updates the link and selected mode after confirmation.
function bindPanelEthernetSettings(host,id,report){
 const request=(action,data={})=>api('POST','/studio/panel-transport',{id,action,...data});
 let savedMode=report.ethernet.mode;
 const select=host.querySelector('[data-ethernet-mode]'), save=host.querySelector('[data-ethernet-save]');
 const status=host.querySelector('[data-ethernet-status]');
 const link=host.querySelector('[data-ethernet-link]');
 save.addEventListener('click',async()=>{
  select.disabled=save.disabled=true;
  const mode=Number(select.value);
  const token=crypto.getRandomValues(new Uint32Array(1))[0]||1;
  status.textContent=studioT('Het paneel test de Ethernet-instelling…');
  try {
   const started=Date.now();
   await request('ethernet-set',{mode,token});
   const deadline=Date.now()+45000;
   let confirmed=false;
   while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,900));
    const diagnostics=await request('ethernet-status').catch(()=>null);
    if(!diagnostics)continue;
    const current=diagnostics.ethernet;
    if(current?.testing&&current.trialToken===token&&diagnostics.network==='ethernet'){
     await request('ethernet-confirm',{token}).catch(()=>null);
     confirmed=true;
    }else if(!current?.testing&&Date.now()-started>2000){
     if(!confirmed||current?.mode!==mode)throw new Error(studioT('Het paneel heeft de vorige Ethernet-instelling hersteld.'));
     savedMode=mode;
     if(link)link.textContent=ethernetLinkText(current);
     status.textContent=studioT('Ethernet-instelling opgeslagen.');
     return;
    }
   }
   status.textContent=studioT('Controleer de Ethernet-instelling zodra het paneel weer bereikbaar is.');
  }catch(error){
   status.textContent=studioError(error.message);
  }finally{
   ethernetRead=null;
   select.value=String(savedMode);
   select.disabled=save.disabled=false;
  }
 });
}

function panelWifiAndFirmwareSettings(p){
 if(p.demo)return '';
 const firmware=configurationCard('↥',studioT('Firmware'),studioT('Updates voor het paneel'),
  `<button type="button" data-action="panel-firmware-open" data-value="${esc(p.id)}">${studioT('Firmware updaten')}</button>`);
 return `<div class="configuration-cards">${panelWifiSettings(p)}${firmware}</div>`;
}

/** Renders a PIN settings row without returning the stored PIN to the form. */
function panelPinRow(row,index,length){
 const name=esc(studioT('Naam')),code=esc(studioT('Pincode'));
 return `<tr data-pin-row="${index}">
  <td><input data-pin-name aria-label="${name}" maxlength="48" value="${esc(row?.name||'')}"></td>
  <td><input data-pin-code aria-label="${code}" type="password" maxlength="${length}" inputmode="numeric"
    autocomplete="new-password" placeholder="${row?.length===length?esc(studioT('Ingesteld')):''}"></td>
  <td><output>${row?.length??'–'}</output></td>
  <td><button type="button" class="small" data-pin-remove>${studioT('Verwijderen')}</button></td>
 </tr>`;
}

/** Offer built-in icons supported by the same PIN renderer on the panel. */
const panelPinIcons=['lock','home','door','alarm','settings','check','info','warning','bulb','camera'];

/** Show the default appearance separately from the panel's credentials. */
function panelPinAppearance(p,length){
 const template=panelPinTemplate(p);
 const first=p.pages.flatMap(page=>Object.values(page.navigation||{})).find(link=>link?.pin?.templateId===template.id);
 const destination=p.pages.find(page=>page.id===first?.page)?.name||studioT('Pagina');
 const defaults=DevicePages.templateStyle({kind:'pin'},state);
 const color=(key,title)=>paletteColorField(studioT(title),'name="pin-'+key+'"',
  template.appearance?.[key+'Id']||'',studioT('Standaard'),defaults[key]);
 const icons=panelPinIcons.map(id=>actionOption(id,studioT(IconLibrary.get(id).name),template.buttonIcon||'lock')).join('');
 return `<fieldset class="panel-pin-appearance"><legend>${studioT('Vormgeving')}</legend>
  <div class="panel-pin-controls">
   ${pageTemplateField('Icoon',`<select name="pin-icon">${icons}</select>`)}
   ${color('background','Achtergrond')}${color('text','Tekstkleur')}
  </div>
  <div data-panel-pin-preview="${esc(destination)}">${pinTemplatePreview(template,destination,p.pinSettings?.instruction,length)}</div>
 </fieldset>`;
}

/** Read only appearance controls. No PIN or verifier enters the preview. */
function readPanelPinAppearance(form){
 const appearance={};
 for(const key of ['background','text']){
  const id=form.elements.namedItem('pin-'+key).value;
  if(id)appearance[key+'Id']=id;
 }
 return {kind:'pin',buttonIcon:form.elements.namedItem('pin-icon').value,appearance};
}

/** Refresh the masked example without re-rendering the editable credential rows. */
document.addEventListener('input',event=>{
 const field=event.target;
 if(!['instruction','pin-icon','pin-background','pin-text','pin-length'].includes(field.name))return;
 const form=field.closest('[data-panel-pin-form]');
 if(!form)return;
 const length=Number(form.elements.namedItem('pin-length').value);
 const preview=form.querySelector('[data-panel-pin-preview]');
 preview.innerHTML=pinTemplatePreview(readPanelPinAppearance(form),preview.dataset.panelPinPreview,
  form.elements.namedItem('instruction').value.trim(),length);
});

/** Shows the per-panel PIN table and the optional prompt text override. */
function panelPinSettings(p){
 const config=p.pinSettings;
 const length=DevicePages.panelPinLength(config)??4;
 const lengths=DevicePages.pinLengths.map(value=>`<option value="${value}" ${value===length?'selected':''}>${value}</option>`).join('');
 return configurationCard(iconImage('lock'),studioT('Pincodes beheren'),studioT('Gebruik dezelfde pincodes voor de beveiligde verbindingen van dit paneel.'),`
  <form data-panel-pin-form>
   ${pageTemplateField('Aantal cijfers per pincode',`<select name="pin-length" required>${lengths}</select>`)}
   ${pageTemplateField('Schermtekst',`<input name="instruction" maxlength="80"
    value="${esc(config?.instruction||'')}" placeholder="${esc(studioT('Voer je pincode in'))}">`)}
   ${panelPinAppearance(p,length)}
   <div class="panel-pin-table"><table>
    <thead><tr><th scope="col">${studioT('Naam')}</th><th scope="col">${studioT('Pincode')}</th>
      <th scope="col">${studioT('Lengte')}</th><th scope="col"><span class="sr-only">${studioT('Acties')}</span></th></tr></thead>
    <tbody>${(config?.credentials||[]).map((row,index)=>panelPinRow(row,index,length)).join('')}</tbody>
   </table></div>
   <p class="configuration-hint">${studioT('Bij bewaren vervallen pincodes met een andere lengte. Laat een ingestelde pincode leeg om die bij gelijke lengte te behouden. Plaats het ontwerp opnieuw na een wijziging.')}</p>
   <p role="alert" class="field-error" hidden></p>
   <div class="row"><button type="button" data-pin-add ${config?.credentials.length===8?'disabled':''}>${studioT('Pincode toevoegen')}</button>
    <button class="primary" type="submit">${studioT('Opslaan')}</button></div>
  </form>`);
}

/** Derives the versioned panel verifier from a numeric PIN and a hexadecimal salt. */
function panelPinHash(code,salt){
 const bytes=Uint8Array.from(salt.match(/../g),byte=>Number.parseInt(byte,16));
 const input=new Uint8Array(bytes.length+code.length);
 input.set(bytes);
 input.set(new TextEncoder().encode(code),bytes.length);
 return globalThis.firmwareBackupHash(input);
}

/** Applies PIN table edits to the normal panel draft and clears secret inputs. */
function savePanelPinForm(form){
 const p=panel(),credentials=[],pending=[];
 const lengthInput=form.elements.namedItem('pin-length'),length=Number(lengthInput.value);
 const instruction=form.elements.namedItem('instruction').value.trim(),error=form.querySelector('[role="alert"]');
 const fail=(message,control)=>{
  error.textContent=studioT(message);
  error.hidden=false;
  control.focus();
 };
 if(!DevicePages.pinLengths.includes(length))return fail('Kies het aantal cijfers',lengthInput);
 if(!DevicePages.pinFieldValid(instruction,80))return fail('Gebruik maximaal 80 UTF-8-bytes voor de schermtekst.',form.elements.namedItem('instruction'));
 const template={...panelPinTemplate(p),...readPanelPinAppearance(form)};
 const look=DevicePages.templateStyle(template,state);
 const saveLook=!!DevicePages.resolve(state,template.id)||template.buttonIcon!=='lock'||Object.keys(template.appearance).length>0;
 if(saveLook&&!panelPinTemplateFits(template))return fail('Geen ruimte voor een nieuw PIN-scherm. Verwijder eerst een ongebruikt sjabloon.',lengthInput);
 if(look.text.toLowerCase()===look.background.toLowerCase())
  return fail('Kies verschillende kleuren voor tekst en achtergrond.',form.querySelector('[data-palette-open]'));
 for(const tr of form.querySelectorAll('[data-pin-row]')){
  const nameInput=tr.querySelector('[data-pin-name]'),input=tr.querySelector('[data-pin-code]');
  const name=nameInput.value.trim(),code=input.value;
  const previous=p.pinSettings?.credentials[Number(tr.dataset.pinRow)];
  if(!code&&previous&&previous.length!==length)continue;
  if(!name||!DevicePages.pinFieldValid(name,48))return fail('Vul een naam van maximaal 48 UTF-8-bytes in.',nameInput);
  if(!code&&previous?.length===length){credentials.push({...previous,name});continue;}
  if(code.length!==length||!/^[0-9]+$/.test(code))return fail('Gebruik precies het gekozen aantal cijfers.',input);
  const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const row={name,length:code.length,salt,hash:panelPinHash(code,salt)};
  pending.push({code,input,row});
  credentials.push(row);
 }
 for(const {code,input,row} of pending)
  if(credentials.some(other=>other!==row&&other.length===code.length&&panelPinHash(code,other.salt)===other.hash))
   return fail('Elke pincode moet uniek zijn op dit paneel.',input);
 if(!DevicePages.pinCredentialsValid(credentials,length))return fail('Gebruik maximaal acht pincodes per paneel.',form.querySelector('[data-pin-add]'));
 const hadPanelCredentials=!!p.pinSettings?.credentials.length;
 const legacyChanges=[];
 let invalidates=p.pinSettings?.credentials.some(row=>row.length!==length);
 for(const page of p.pages)
  for(const link of Object.values(page.navigation||{})){
   if(!link?.pin?.codes)continue;
   const codes=credentials.length||hadPanelCredentials?[]:link.pin.codes.filter(code=>code.length===length);
   invalidates||=!hadPanelCredentials&&link.pin.codes.some(code=>code.length!==length);
   if(codes.length!==link.pin.codes.length)legacyChanges.push({pin:link.pin,codes});
  }
 const save=()=>{
  form.querySelectorAll('[data-pin-code]').forEach(input=>{input.value='';});
  if(saveLook){
   const existing=DevicePages.resolve(state,template.id);
   if(existing)Object.assign(existing,template);
   else (state.pageTemplates??=[]).push(template);
  }
  p.pinSettings={instruction,length,credentials};
  for(const {pin,codes} of legacyChanges){
   if(codes.length)pin.codes=codes;
   else delete pin.codes;
  }
  mark();
  render();
 };
 if(!invalidates)return save();
 modal(studioT('PIN-lengte wijzigen?'),p.name,
  '<p>'+studioT('Pincodes met een andere lengte vervallen. Plaats het ontwerp opnieuw om de wijziging op het paneel toe te passen.')+'</p>',
  `<button type="button" data-action="close" autofocus>${studioT('Annuleren')}</button>
   <button type="button" class="danger" data-pin-confirm>${studioT('Lengte wijzigen en bewaren')}</button>`);
 $('#modal [data-pin-confirm]').addEventListener('click',()=>{
  closeModal();
  if(form.isConnected&&panel()===p)save();
 },{once:true});
}

document.addEventListener('click',event=>{
 const action=event.target.closest?.('[data-pin-add],[data-pin-remove]'),form=action?.closest('[data-panel-pin-form]');
 if(!form)return;
 const add=form.querySelector('[data-pin-add]');
 const length=Number(form.elements.namedItem('pin-length').value);
 if(action===add){
  const body=form.querySelector('tbody');
  if(!DevicePages.pinLengths.includes(length)||body.rows.length>=8)return;
  body.insertAdjacentHTML('beforeend',panelPinRow(null,-1,length));
  body.lastElementChild.querySelector('[data-pin-name]').focus();
 }else{
  action.closest('tr').remove();
  add.focus();
 }
 add.disabled=!DevicePages.pinLengths.includes(length)||form.querySelector('tbody').rows.length>=8;
});
// Updates enabled PIN fields and their input limit when the panel length changes.
document.addEventListener('change',event=>{
 const form=event.target.closest?.('[data-panel-pin-form]');
 if(!form||event.target.name!=='pin-length')return;
 const length=Number(event.target.value);
 for(const input of form.querySelectorAll('[data-pin-code]')){
  const row=input.closest('tr'),previous=panel()?.pinSettings?.credentials[Number(row.dataset.pinRow)];
  const retained=previous?.length===length;
  input.maxLength=length;
  if(input.value.length!==length)input.value='';
  input.placeholder=retained?studioT('Ingesteld'):'';
  row.querySelector('output').value=input.value.length||previous?.length||'–';
 }
 form.querySelector('[role="alert"]').hidden=true;
});
document.addEventListener('input',event=>{
 if(event.target.matches?.('[data-pin-code]')){
  const input=event.target,tr=input.closest('tr'),previous=panel()?.pinSettings?.credentials[Number(tr.dataset.pinRow)];
  const digits=input.value.replace(/[^0-9]/g,'').slice(0,input.maxLength);
  if(digits!==input.value)input.value=digits;
  tr.querySelector('output').value=digits.length||previous?.length||'–';
 }
});
document.addEventListener('submit',event=>{
 if(!event.target.matches?.('[data-panel-pin-form]'))return;
 event.preventDefault();
 savePanelPinForm(event.target);
});

/** Keep existing panel controls and their status messages inside the shared accordion style. */
function mountPanelSections(root){
 if(!root)return;
 for(const card of root.querySelectorAll('.configuration-card,.rear-lighting')){
  const heading=card.querySelector('h3');
  if(!heading)continue;
  const wrapper=document.createElement('div');
  wrapper.className='screen-editor-sections';
  const section=document.createElement('details');
  section.name='panel-settings';
  section.dataset.panelSection=heading.textContent;
  const summary=document.createElement('summary');
  summary.textContent=heading.textContent;
  if(heading.id)summary.id=heading.id;
  const header=heading.closest('.boxtitle');
  const note=header?.querySelector('p');
  if(note)card.querySelector('.configuration-card-body').prepend(note);
  (header||heading).remove();
  card.before(wrapper);
  wrapper.append(section);
  section.append(summary,card);
 }
 for(const section of root.querySelectorAll('[data-panel-section]')){
  const key=section.dataset.panelSection;
  section.open=panelDesign.openSetting===key;
  section.addEventListener('toggle',()=>{
   if(!section.isConnected)return;
   if(section.open)panelDesign.openSetting=key;
   else if(panelDesign.openSetting===key)delete panelDesign.openSetting;
  });
 }
}

/** Reveal the PIN form when following the shortcut from a button action. */
function revealPanelPinSettings(){
 const form=document.querySelector('[data-panel-pin-form]');
 const section=form?.closest('details');
 if(section)section.open=true;
 form?.scrollIntoView({block:'center'});
}

function panelSettingsView(p){
 const brightness=panelBrightnessValue(p);
 const label=brightnessLabel(brightness);
 const appearance=`<div class="configuration-color-row">
  ${designColorField("Hoofdkleur van het paneel",'id="configuration-color"',p,'mainColor','#FFD35F')}
  <div><strong>${studioT("Hoofdkleur")}</strong><p>${studioT("Voor labels en accenten op het hele paneel. SVG-iconen gebruiken hun eigen kleur.")}</p></div>
 </div>
 <label class="field"><span>${studioT("Helderheid van het paneel")} <output id="brightness-output">${label}</output></span>
  <input type="range" min="0" max="100" step="1" id="configuration-brightness"
    aria-label="${studioT("Helderheid van het paneel")}" aria-valuetext="${label}" value="${brightness??0}">
 </label>
 ${settingsField('autoBrightnessEnabled')}`;
 return `<section class="panel-settings" aria-labelledby="panel-settings-title">
  <h2 id="panel-settings-title">${studioT("Paneelinstellingen")}</h2>
  <div class="configuration-cards">
   ${configurationCard('◐',studioT("Uiterlijk en helderheid"),studioT("De basiskleur en lichtsterkte van dit paneel."),appearance)}
   ${rearLightingView()}
   ${panelStandbyView(p)}
   ${panelHomeReturnView(p)}
   ${panelTemperatureSettings(p)}
  </div>
  ${panelTimeAndAccessSettings(p)}
  ${panelWifiAndFirmwareSettings(p)}
  ${panelEthernetSettings(p)}
  ${configurationCard('↺',studioT('Reset'),studioT('De koppeling en het netwerk blijven behouden.'),
   `<button type="button" data-action="reset-panel" data-value="${esc(p.id)}" aria-haspopup="dialog" ${panelReplacementDisabled(p)?'disabled':''}>${studioT('Configuratie resetten')}</button>`)}
 </section>`;
}
function panelTimeAndAccessSettings(p){
 return `<div class="configuration-cards panel-time-access-settings">
  ${panelNtpSettingsCard(p)}
  ${panelPinSettings(p)}
 </div>`;
}
function panelNtpSettingsCard(p){
 const server=p.ntpServer??configuration?.dateTime?.ntpServer??'';
 return configurationCard('◷',studioT('Tijdserver voor het paneel'),studioT('Synchroniseert bij een netwerkverbinding en daarna elk uur.'),`
  <label class="field"><span>${studioT('NTP-server')}</span>
   <input data-panel-ntp maxlength="253" value="${esc(server)}" placeholder="time.cloudflare.com" spellcheck="false" autocapitalize="none">
  </label><p class="configuration-hint">${(configuration?.homeyConnection?studioT('Laat het veld leeg als Homey de tijd moet leveren.'):studioT('Laat het veld leeg als Studio Desktop de tijd moet leveren.'))} ${studioT('Plaats je ontwerp opnieuw om de tijdserver toe te passen. Vereist paneelfirmware 0.3.129 of nieuwer.')}</p>`);
}
/** Show the settings in the editor language while retaining the panel language choices. */
function dateTimeConfigurationView(){
 const selected=StudioDateTimeLanguage.standalone(configuration.dateTime.langCode);
 const languages=StudioDateTimeLanguage.choices.map(({code,name})=>actionOption(code,code.toUpperCase()+' · '+name,selected)).join('');
 return `<div class="configuration-section-heading"><h2>${studioT('Datum en tijd')}</h2><p>${esc(studioT('Studio gebruikt een 24-uursklok en de tijdzone van je computer (⟦0⟧).',{0:configuration.dateTime.timeZone}))}</p></div>
  ${configurationCard('◷',studioT('Taal'),studioT('Kies de taal en datumnotatie voor je panelen.'),`<label class="field"><span>${studioT('Taal voor datum en tijd')}</span><select data-app-setting="langCode">${languages}</select></label>`)}
  <div class="savebar"><span>${studioT('Voor alle panelen')}</span><button class="primary" data-action="save-configuration" data-value="dateTime" ${configurationSaving?'disabled':''}>${studioT('Taal opslaan')}</button></div>`;
}
/** Renders external MQTT server settings when Desktop uses Homey as its controller. */
function mqttConfigurationView(){const external=configuration.brokers.filter(b=>!b.protected&&b.brokerid!=='homey');return `<div class="configuration-section-heading"><h2>${studioT("MQTT-verbindingen")}</h2><p>${studioT("Gebruik hier MQTT voor externe waarden en acties.")}</p></div><div class="row spread configuration-section-heading"><div><h2>${studioT("Extra MQTT-servers")}</h2><p>${studioT("Voor aanvullende MQTT-integraties.")}</p></div><button data-action="add-broker">${studioT("+ Server toevoegen")}</button></div>${external.length?external.map(b=>brokerEditor(b,configuration.brokers.indexOf(b))).join(''):("<div class=\"box configuration-empty\"><strong>" + studioT("Geen extra servers ingesteld") + "</strong><p>" + studioT("Je hebt geen extra servers nodig voor de verbinding met je panelen.") + "</p></div>")}${mqttIncidentGroupsView()}<div class="savebar"><div><strong>${studioT("MQTT-instellingen voor de app")}</strong><small>${studioT("Opslaan werkt de lijst met externe MQTT-servers bij.")}</small></div><button class="primary" data-action="save-configuration" data-value="mqtt" ${configurationSaving?'disabled':''}>${studioT("MQTT-instellingen opslaan")}</button></div>`}
const mqttConnectionTests=new WeakMap();
function brokerTestInput(b){return {brokerid:b.brokerid,url:b.url,port:b.port,wsport:b.wsport,username:b.username||'',password:b.password||'',clearPassword:b.clearPassword===true};}
function brokerEditor(b,index){
 const test=mqttConnectionTests.get(b);
 const input=(key,label,type='text')=>`<label class="field"><span>${label}</span><input data-broker-index="${index}" data-broker-field="${key}" type="${type}" value="${esc(key==='password'?b.password||'':b[key])}" ${test?.busy?'disabled':''} ${key==='brokerid'&&!b.isNew?'readonly':''} ${key==='password'?`autocomplete="new-password" placeholder="${b.hasPassword?studioT("Leeg laten om te behouden"):studioT("Wachtwoord van de MQTT-server")}"`:''} ${type==='number'?`min="${key==='wsport'?0:1}" max="65535" step="1"`:''}></label>`;
 return configurationCard('⇄',esc(b.brokerid||studioT("Nieuwe MQTT-server")),studioT("Vul het serveradres in zonder poortnummer."),`<label class="configuration-switch"><span><strong>${studioT("Server ingeschakeld")}</strong><small>${b.connected?studioT("Verbonden"):b.enabled&&b.active===false?studioT("Verbindt bij gebruik"):studioT("Nog niet verbonden")}</small></span><input type="checkbox" data-broker-index="${index}" data-broker-field="enabled" ${b.enabled?'checked':''} ${test?.busy?'disabled':''}></label>
  <div class="configuration-field-grid">${input('brokerid',studioT("Servernaam"))}${input('url',studioT("Serveradres (mqtt:// of mqtts://)"))}${input('port',studioT("MQTT-poort"),'number')}${input('wsport',studioT("WebSocket-poort (0 = uit)"),'number')}${input('username',studioT("Gebruikersnaam"))}${input('password',studioT("Wachtwoord"),'password')}</div>
  <p class="configuration-hint">${studioT(b.hasPassword?"Er is een wachtwoord opgeslagen. Laat het veld leeg om dit te behouden.":"Vul het wachtwoord van je MQTT-server in. Laat dit alleen leeg als de server geen wachtwoord vereist.")}</p>
  ${b.hasPassword?`<label class="toggleline"><input type="checkbox" data-broker-index="${index}" data-broker-field="clearPassword" ${b.clearPassword?'checked':''} ${test?.busy?'disabled':''}>${studioT("Opgeslagen wachtwoord wissen")}</label>`:''}
  <div class="row"><button type="button" class="small" data-action="test-broker" data-value="${index}" ${test?.busy||configurationSaving?'disabled':''}>${studioT(test?.busy?"Verbinding testen…":"Verbinding testen")}</button><button class="small danger" data-action="remove-broker" data-value="${index}" ${test?.busy?'disabled':''}>${studioT("Server verwijderen")}</button></div>
  <p class="configuration-hint" data-broker-test-result="${index}" role="status">${test?.message?esc(test.message):studioT("Test de ingevulde verbinding zonder op te slaan. De test verstuurt geen berichten.")}</p>`);
}
async function testBrokerConnection(index){
 const broker=configuration.brokers[index];if(!broker||mqttConnectionTests.get(broker)?.busy)return;
 const input=brokerTestInput(broker),test={busy:true};mqttConnectionTests.set(broker,test);render();
 try{
  const result=await api('POST','/studio/mqtt/test',{broker:input});
  if(result.connected!==true)throw new Error(studioT("De MQTT-server is niet bereikbaar. Controleer het adres, de poort en het netwerk."));
  test.message=studioT("Test geslaagd: de server is bereikbaar en de inloggegevens zijn geaccepteerd. Sla je instellingen op om deze verbinding te gebruiken.");
 }catch(error){test.message=studioT("Test mislukt: ⟦0⟧",{0:error.message});}
 finally{test.busy=false;if(configuration.brokers.includes(broker)&&mqttConnectionTests.get(broker)===test)render();}
}

/** Use the translated Homey menu labels for the Sonos setup instructions. */
function sonosConnectionNotice(){
 if(configuration?.homeyConnection?.connected!==true)return '';
 return `<section class="box configuration-card"><div class="configuration-card-body">
  <h3>Sonos</h3>
  <p>${studioT('Vul alleen een Sonos-IP-adres in als Sonos op een apart VLAN staat en Homey de speaker niet automatisch vindt.')}</p>
  <p>${studioT('Ga in Button+ Studio op Homey naar ⟦0⟧.',{0:[studioT('Instellingen'),studioT('Beheer'),'Sonos'].join(' → ')})}</p>
 </div></section>`;
}

function managementConfigurationView(){return `<div class="configuration-section-heading"><h2>${studioT("Beheer")}</h2><p>${studioT("Diagnostiek en een reservekopie van je ontwerpen.")}</p></div>${sonosConnectionNotice()}${diagnosticsCards()}${backupControls()}`}


function panelFirmwareLabel(id) {
 const version=panelPresence(id).firmware;
 return `<span>${studioT("Firmware ⟦0⟧",{0:esc(version||studioT("onbekend"))})}</span>`;
}

function applyPanelSetting(input){
 const id=input.dataset.panelSetting;if(!id)return;
 const p=panel(),value=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;
 p.deviceSettings??={};if(p.deviceSettings[id]===value)return;
 p.deviceSettings[id]=value;mark();
 if(id==='autoBrightnessEnabled'){
  updatePanelBrightness(panelBrightnessValue(p));
  if(value)refreshAutomaticBrightness();
 }
}
function applyManualBrightness(value){
 const p=panel(),automatic=$('[data-panel-setting="autoBrightnessEnabled"]');
 p.brightness=value;
 p.deviceSettings??={};
 p.deviceSettings.autoBrightnessEnabled=false;
 automatic.checked=false;
 updatePanelBrightness(value);
 mark();
}
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.appSetting){configurationEdits.add('dateTime');configuration.dateTime[t.dataset.appSetting]=t.value;}if(t.dataset.panelSetting)applyPanelSetting(t);if(t.id==='configuration-color'){panel().mainColorId=t.value;mark()}if(t.id==='configuration-brightness')applyManualBrightness(Number(t.value));if(t.dataset.brokerField){configurationEdits.add('mqtt');const key=t.dataset.brokerField,b=configuration.brokers[+t.dataset.brokerIndex];b[key]=t.type==='checkbox'?t.checked:t.type==='number'?Number(t.value):t.value;mqttConnectionTests.delete(b);const result=$(`[data-broker-test-result="${t.dataset.brokerIndex}"]`);if(result)result.textContent=studioT('Test de ingevulde verbinding zonder op te slaan. De test verstuurt geen berichten.');}if(t.id==='configuration-logging'){configurationEdits.add('manage');configuration.logEnabled=t.checked;}});
document.addEventListener('change',async e=>{
 if(e.target.hasAttribute?.('data-panel-ntp')){
  const p=panel(),value=e.target.value.trim();
  if(value!==(p.ntpServer??configuration?.dateTime?.ntpServer??'')){p.ntpServer=value;mark();}
  return;
 }
 if(e.target.id==='custom-icon-file'){await uploadCustomIcons(Array.from(e.target.files));return;}if(e.target.hasAttribute?.('data-temperature-offset')){await savePanelTemperatureOffset(e.target);return;}
 if(e.target.hasAttribute?.('data-home-return-seconds')){applyPanelHomeReturn(e.target);return;}
 if(e.target.dataset.standby){applyPanelStandby(e.target);return;}if(e.target.dataset.panelSetting){applyPanelSetting(e.target);return;}if(e.target.id==='configuration-panel'){panelId=e.target.value;pageId=panel().pages[0].id;await refreshPanelMetadata();render()}});
let customIconsBusy=false;
let customIconReport={message:'',files:[]};
const customIconTab=()=>view==='configuration'&&!settingsOverview&&configurationSection==='icons';

function customIconConfigurationView(panels=configuration.panels) {
 const custom=IconLibrary.all().filter(icon=>CustomIcons.idPattern.test(icon.id));
 const supported=panels.filter(panel=>panel.peerId?panel.iconReadback===true:panel.available!==false &&
  Number(/^0\.3\.(\d+)$/.exec(panel.firmware||'')?.[1])>=CustomIcons.MIN_BUILD);
 return `<div class="configuration-section-heading"><h2>${studioT('Eigen iconen')}</h2>
  <p>${studioT('Gebruik statische SVG Tiny 1.2-iconen tot 16 KiB. Eigen kleuren en verlopen blijven behouden. Tekst wordt Inter SemiBold-vectoren. Voor plaatsing is firmware 0.3.125 vereist.')}</p></div>
  <section class="box configuration-card custom-icons">
   <label class="field"><span>${studioT('Icoonnaam bij één bestand (optioneel)')}</span><input id="custom-icon-name" maxlength="80" ${customIconsBusy?'disabled':''}></label>
   <input id="custom-icon-file" type="file" accept=".svg,image/svg+xml" multiple hidden>
   <div class="custom-icon-dropzone" id="custom-icon-dropzone" aria-busy="${customIconsBusy}">
    <span>${studioT('Sleep één of meer SVG-bestanden hierheen')}</span>
    <button class="primary" type="button" data-action="custom-icon-choose" ${customIconsBusy?'disabled':''}>${studioT('Bestanden kiezen')}</button>
   </div>
   <p role="status" id="custom-icon-status">${esc(customIconReport.message)}</p>
   ${customIconReport.files.length?`<ul class="custom-icon-results">${customIconReport.files.map(file=>
     `<li><strong>${esc(file.name)}</strong><span>${esc(file.message)}</span></li>`).join('')}</ul>`:''}
   <ul class="custom-icon-list">${custom.map(icon=>`<li>${iconImage(icon.id)}<span>${esc(icon.name)}</span>
    <button type="button" data-action="custom-icon-remove" data-value="${esc(icon.id)}" ${customIconsBusy?'disabled':''}
     aria-label="${esc(icon.name+' – '+studioT('Verwijderen'))}">${studioT('Verwijderen')}</button></li>`).join('')}</ul>
  </section>
  <section class="box configuration-card custom-icons"><h3>${studioT('Iconen terughalen vanaf een paneel')}</h3>
   ${supported.length?`<label class="field"><span>${studioT('Paneel')}</span><select id="custom-icon-panel">
   ${supported.map(panel=>`<option value="${esc(panel.id)}"${panel.peerId?` data-peer="${esc(panel.peerId)}"`:""}>${esc(panel.peerId?panel.name+" · Homey":panel.name)}</option>`).join('')}</select></label>
   <button data-action="custom-icon-sync" ${customIconsBusy?'disabled':''}>${studioT('Iconen terughalen')}</button>`:
    `<p>${studioT('Verbind een paneel met firmware 0.3.111 of nieuwer.')}</p>`}
  </section>`;
}

async function customIconOperation(work) {
 if(customIconsBusy)return;
 customIconsBusy=true;
 customIconReport={message:'',files:[]};
 $('.custom-icon-results')?.remove();
 const fields=[...document.querySelectorAll('.custom-icons button,.custom-icons input,.custom-icons select')];
 const focusPicker=document.activeElement?.dataset.action==='custom-icon-choose';
 fields.forEach(field=>{field.disabled=true;});
 $('#custom-icon-dropzone')?.setAttribute('aria-busy','true');
 try {
  customIconReport=await work();
 } catch(error) {
  customIconReport={message:studioError(error.message),files:[]};
 } finally {
  customIconsBusy=false;
  fields.forEach(field=>{field.disabled=false;});
  if(customIconTab()) {
   render();
   if(focusPicker)$('[data-action="custom-icon-choose"]').focus({preventScroll:true});
  }
 }
}

function uploadCustomIcons(files) {
 if(!files.length||customIconsBusy)return;
 const customName=files.length===1?$('#custom-icon-name').value.trim():'';
 return customIconOperation(async()=>{
  const results=[];
  let added=0;
  for(const [index,file] of files.entries()) {
   const status=$('#custom-icon-status');
   if(status&&customIconTab())status.textContent=studioT('Bestand ⟦0⟧ van ⟦1⟧ verwerken…',{0:index+1,1:files.length});
   let message;
   try {
    if(!/\.svg$/i.test(file.name))
     throw new Error(studioT('Kies een bestand met de extensie .svg.'));
    if(file.size>CustomIcons.MAX_BYTES)
     throw new Error(studioT('Kies een SVG-bestand van maximaal 16 KiB.'));
    const details={};
    const input=await file.text();
    if(/<text(?:\s|>)/i.test(input)&&!globalThis.StudioIconFont)await loadStudioAsset('custom-icon-font.js');
    const svg=CustomIcons.validate(input,details);
    const name=customName||file.name.replace(/\.svg$/i,'');
    const result=await api('POST','/studio/icons/upload',{name,svg});
    IconLibrary.setCustom(result.icons);
    added+=result.added;
    message=result.added?studioT('Icoon toegevoegd.'):studioT('Dit icoon staat al in je bibliotheek.');
    if(details.titleRemoved)message+=' '+studioT('De SVG-titel is weggelaten. Het beeld blijft gelijk.');
   } catch(error) {
    message=studioError(error.message);
   }
   results.push({name:file.name,message});
  }
  return {message:studioT('Toegevoegd ⟦0⟧ van ⟦1⟧',{0:added,1:files.length}),files:results};
 });
}

async function customIconAction(action,id) {
 return customIconOperation(async()=>{
  if(action==='custom-icon-remove') {
   await queueSave();
   const result=await api('POST','/studio/icons/remove',{id});
   IconLibrary.setCustom(result.icons);
   return {message:studioT('Icoon verwijderd.'),files:[]};
  }
  const option=$('#custom-icon-panel').selectedOptions[0];
  const result=await api('POST','/studio/icons/sync',{panelId:option.value,...(option.dataset.peer?{peerId:option.dataset.peer}:{})});
  IconLibrary.setCustom(result.icons);
  const message=result.added?'Ontbrekende iconen teruggehaald.':result.read===0?'Dit paneel bevat geen eigen iconen.':'Alle iconen van dit paneel staan al in Studio.';
  return {message:studioT(message),files:[]};
 });
}

document.addEventListener('dragover',event=>{
 if(!customIconTab()||!event.dataTransfer?.types.includes('Files'))return;
 event.preventDefault();
 const zone=$('#custom-icon-dropzone');
 const over=zone?.contains(event.target)&&!customIconsBusy;
 zone?.classList.toggle('is-dragover',Boolean(over));
 event.dataTransfer.dropEffect=over?'copy':'none';
});
document.addEventListener('dragleave',event=>{
 const zone=$('#custom-icon-dropzone');
 if(zone?.contains(event.target)&&!zone.contains(event.relatedTarget))zone.classList.remove('is-dragover');
});
document.addEventListener('drop',event=>{
 if(!customIconTab()||!event.dataTransfer?.files.length)return;
 event.preventDefault();
 const zone=$('#custom-icon-dropzone');
 zone?.classList.remove('is-dragover');
 if(zone?.contains(event.target))void uploadCustomIcons(Array.from(event.dataTransfer.files));
});

/** Shares the confirmation layout without sharing a deletion target between controllers. */
function panelRemovalDialog(p,note,workspace=false){
 modal(studioT('Paneel verwijderen?'),p.name,
  `<p>${studioT('De opgeslagen indeling van dit paneel wordt verwijderd.')}</p>${note?`<p>${note}</p>`:''}
   <p role="alert" data-remove-panel-error></p>`,
  `<button type="button" data-action="close" autofocus>${studioT('Annuleren')}</button>
   <button type="button" class="danger" ${workspace?'data-confirm-workspace-remove':'data-action="confirm-remove-panel"'} data-value="${esc(p.id)}">${studioT('Paneel verwijderen')}</button>`);
}

async function configurationAction(action,value){switch(action){
case 'custom-icon-choose':if(!customIconsBusy)$('#custom-icon-file').click();return true;
case 'custom-icon-remove':
case 'custom-icon-sync': await customIconAction(action,value);return true;
case 'save-rear-lighting':{
 const connected=configurationPanel();
 const draft=rearLightingDrafts.get(connected?.id);
 if(!draft)return true;
 const button=$('[data-action="save-rear-lighting"]');
 button.disabled=true;
 try{
  const result=await api('POST','/studio/configuration',{section:'rearLighting',panelId:connected.id,lighting:draft});
  const panel=configuration?.panels.find(p=>p.id===connected.id);
  if(panel)panel.rearLighting=result.rearLighting;
  if(rearLightingDrafts.get(connected.id)===draft)rearLightingDrafts.delete(connected.id);
  if(view==='config'&&panelId===connected.id)render();
  toast(studioT('Achterverlichting opgeslagen.'));
 }catch(error){button.disabled=false;toast(error.message);}
 return true;
}
case 'firmware-update-start':await startFirmwareUpdate(value,document.querySelector('[data-action="firmware-update-start"]'));return true;
case'panel-firmware-open':{
 if(!state.panels.some(p=>p.id===value&&!p.demo))return true;
 panelId=value;
 infoGuide='';
 view='configuration';
 settingsOverview=false;
 configurationSection='firmware';
 render();
 window.scrollTo({top:0,behavior:'instant'});
 $(compactSettings()?'.settings-back':'#configuration-tab-firmware')?.focus({preventScroll:true});
 return true;
}
case'panel-wifi-diagnostics':await showWifiDiagnostics(value);return true;
case'panel-wifi-open':showPanelWifi(value);return true;
case'panel-wifi-scan':await runPanelWifi(value,'wifi-scan');return true;
case'panel-wifi-change':await runPanelWifi(value,'wifi-change');return true;
case'reconnect-panel':showPanelReconnectDialog(value);return true;
case'confirm-reconnect-panel':await reconnectSavedPanel(value);return true;
case'send-panel':await preparePanelDeployment(value);return true;
case'check-panels':await refreshPanelMetadata();render();return true;
case'restart-panel':{
 const local=state.panels.find(item=>item.id===value);
 const target=!local&&sharedPanelIndex?.find(item=>item.id===value);
 const p=local||target;
 if(!p||p.demo)return true;
 modal(studioT('Paneel herstarten'),p.name,
  `<p>${studioT('Het paneel is kort offline. Je instellingen en ontwerp blijven behouden.')}</p><p role="alert" data-restart-error></p>`,
  `<button type="button" data-action="close" autofocus>${studioT('Annuleren')}</button>
   <button type="button" class="primary" data-action="confirm-restart-panel" data-value="${esc(value)}">${studioT('Paneel herstarten')}</button>`);
 if(target)$('#modal').querySelector('[data-action="confirm-restart-panel"]').restartTarget=target;
 return true;
}
case'confirm-restart-panel':{
 const dialog=$('#modal'),button=dialog.querySelector('[data-action="confirm-restart-panel"]');
 if(!button||button.disabled||button.dataset.value!==value)return true;
 button.disabled=true;
 const status=dialog.querySelector('[data-restart-error]');
 status.textContent='';
 try{
  const panelId=workspaceEnvironment()==='home-assistant'?value.replace(/^btn_/,''):value;
  const target=button.restartTarget;
  if(target&&!sharedPanelIndex?.includes(target))throw new Error(studioT('Controleer het gekozen paneel.'));
  const accepted=target&&workspaceEnvironment()==='desktop'
   ?await workspaceRequest('desktop','POST',target,{action:'restart',expectedOwner:sharedPanelPreviews.get(target).snapshot.owner})
   :await localStudioRequest('POST','/studio/diagnostics',{action:'panel-restart',panelId});
  if(accepted!==true)throw new Error(studioT('Herstarten vereist paneelfirmware 0.3.395 of nieuwer.'));
  if(button.isConnected&&dialog.open)dialog.close();
  toast(studioT('Het paneel heeft de herstart bevestigd.'));
 }catch(error){status.textContent=error.message;button.disabled=false;}
 return true;
}
case'remove-panel':
case'remove-missing-panel':{
 const p=state.panels.find(p=>p.id===value);if(!p)return true;
 if(configuration?.homeyConnection&&!panelPresence(p.id).missing){
  modal(studioT('Paneel verwijderen in Homey'),p.name,
   `<p data-homey-removal="${esc(p.id)}">${studioT('Open in Homey de juiste woning en ga naar Apparaten. Open de instellingen van dit paneel en kies Apparaat verwijderen.')}</p>
    <p>${studioT('Studio verwijdert daarna automatisch het paneel en de opgeslagen indeling. Dit is definitief. Flows die het paneel gebruiken kunnen stoppen met werken.')}</p>`,
   `<button type="button" data-action="close" autofocus>${studioT('Sluiten')}</button>
    <a class="primary" href="https://my.homey.app/" target="_blank" rel="noopener noreferrer" data-action="close">${studioT('Homey openen')}</a>`);
  return true;
 }
 panelRemovalDialog(p,'');
 return true;
}
case'confirm-remove-panel':{
 const dialog=$('#modal'),button=dialog.querySelector('[data-action="confirm-remove-panel"]');
 if(!button||button.disabled||button.dataset.value!==value)return true;
 button.disabled=true;
 const status=dialog.querySelector('[data-remove-panel-error]');
 status.textContent='';
 try {
  await queueSave();
  const result=await api('POST','/studio/panel/remove',{panelId:value});
  adoptStudioState(result);configuration=result.configuration;
  panelPreviewPages.delete(value);
  if(!state.panels.some(p=>p.id===panelId)){panelId=state.panels[0]?.id||'';pageId=panel()?.pages[0]?.id||'';previewIndex=0;}
  editor=null;
  if(!panelId)view='panels';
  dialog.close();render();toast(studioT('Paneelconfiguratie verwijderd.'));
  if(view==='panels')document.querySelector('.panelgrid [data-action="open-panel"], [data-action="new-panel"]')?.focus();
 }catch(error){button.disabled=false;status.textContent=studioError(error.message);}
 return true;
}

case'test-broker':await testBrokerConnection(+value);return true;case'controller-connection':navigateControllerConnection(value);return true;case'settings-back':selectSettingsSection(configurationSection,true);return true;
case'configuration-section':selectSettingsSection(value);return true;case'add-broker':configurationEdits.add('mqtt');configuration.brokers.push({brokerid:'',url:'mqtt://',port:1883,wsport:0,username:'',password:'',enabled:true,isNew:true});render();return true;case'remove-broker':configurationEdits.add('mqtt');configuration.brokers.splice(+value,1);render();return true;case'save-configuration':{if(configurationSaving)return true;configurationSaving=true;render();try{const saved=await api('POST','/studio/configuration',value==='dateTime'?{section:'dateTime',dateTime:{langCode:configuration.dateTime.langCode}}:value==='manage'?managementSettingsPayload():{section:'mqtt',brokers:configuration.brokers.filter(b=>!b.protected&&b.brokerid!=='homey').map(b=>({...b,password:b.password||''}))});if(value==='dateTime')configuration.dateTime=saved.dateTime;else if(value==='mqtt')configuration.brokers=saved.brokers;else applySavedManagementSettings(saved);configurationEdits.delete(value);toast(studioT("App-instellingen opgeslagen."))}catch(e){toast(e.message)}finally{configurationSaving=false;render()}return true;}default:return false}}

// Follow the displayed sections, including edition-specific entries.
document.addEventListener('keydown',event=>{
 const tab=event.target.closest('[role="tab"][data-action="configuration-section"]');
 if(!tab||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 event.preventDefault();
 const ids=Array.from(tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]'),item=>item.dataset.value);
 const step=['ArrowDown','ArrowRight'].includes(event.key)?1:-1;
 const index=(ids.indexOf(tab.dataset.value)+step+ids.length)%ids.length;
 selectSettingsSection(event.key==='Home'?ids[0]:event.key==='End'?ids.at(-1):ids[index]);
});
