'use strict';
const isHomeyController=()=>!!configuration?.homeyConnection;
const hasDesktopConnections=()=>globalThis.window?.location?.protocol==='file:';
let homeySetupBusy=false;
let homeySetupFailed=false;
let homeySetupConflict=false;

controllerConnections.homey.details=()=>{
 const link=configuration?.homeyConnection;
 if(!link)return {
  connected:false,
  description:"Connect to Homey to sync and place its configuration on your panel.",
  actions:controllerConnectionButton('controller-connect','Connect to Homey…',true),
 };
 const connected=link.connected===true;
 const hasPanel=configuration.panels?.some(panel=>!panel.missing);
 const description=homeySetupBusy?"Synchronizing Homey and placing its configuration…":
  !connected?"Homey is offline. Drafts save locally; control and deployment need a connection.":
  homeySetupConflict?"Setup changed elsewhere. Your draft is saved locally.":
  homeySetupFailed?"Panel setup could not finish.":
  hasPanel?"Edit the configuration in Homey or Studio Desktop. Changes sync automatically.":"Add your Button+ panel to Homey to place its first configuration.";
 return {
  configured:true,
  connected,
  description,
  actions:controllerConnectionButton('controller-connect',connected?'Verbindingscode invoeren':'Opnieuw verbinden',!connected)+
   (connected&&(!hasPanel||homeySetupFailed)&&!homeySetupBusy?
    controllerConnectionButton('controller-sync',homeySetupFailed?"Resume panel setup":"Set up a panel in Homey",true):''),
 };
};
const standaloneModes=[...buttonActionModes];
for(const name of ['studioT','valueSourceEditor','panelSettingsView','showPanelPublishDialog','panelFirmwareLabel','mqttConfigurationView','configurationView','managementConfigurationView','panelPublicationControl']){
 const desktop=globalThis[name];const homey=controllerEditor[name];
 globalThis[name]=function(...args){return (isHomeyController()?homey:desktop)(...args);};
}
/** Offer both local AI installers alongside the other connections in both sidebar layouts. */
function desktopChatShortcuts(sidebar){
 const nav=(compactSettings()&&document.querySelector('.controller-connection-cards'))||sidebar.querySelector('.controller-shortcuts');
 if(!nav||nav.querySelector('[data-desktop-install]'))return;
 for(const [client,label,route] of [
  ['Claude Desktop','Connect Claude Desktop…','/desktop/claude/install'],
  ['ChatGPT','Connect ChatGPT…','/desktop/chatgpt/install'],
 ]){
  const button=document.createElement('button');
  button.type='button';
  button.className='nav controller-shortcut';
  button.setAttribute('data-desktop-install',client);
  button.setAttribute('aria-label',studioT(label));
  button.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
   <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z M7 9h10 M7 13h6"/></svg>
   <strong>${esc(client)}</strong><small>${esc(studioT('Connect'))}</small>`;
  button.onclick=async()=>{
   button.disabled=true;
   try{await window.desktopStudio.request('POST',route);}
   catch(error){toast(studioError(error.message));}
   finally{button.disabled=false;}
  };
  nav.append(button);
 }
}
const independentRender=render;
/** Keep the existing version and update shortcut when only the preview refreshes. */
render=function(){
 buttonActionModes.splice(0,buttonActionModes.length,...(isHomeyController()?controllerEditor.buttonActionModes:standaloneModes));
 if(isHomeyController())controllerEditor.render();else independentRender();
 const sidebar=document.querySelector('.sidebar');
 if(sidebar&&hasDesktopConnections()){
  desktopHueShortcut(sidebar);
  desktopChatShortcuts(sidebar);
 }
 if(typeof DesktopHomesUI!=='undefined')DesktopHomesUI.decorate();

 if(sidebar&&desktopAppVersion&&!sidebar.querySelector('.desktop-sidebar-version')){
  const version=document.createElement('div');
  version.className='desktop-sidebar-version';
  const label=document.createElement('span');
  label.textContent='V'+desktopAppVersion;
  label.setAttribute('aria-label',studioT("Studio Desktop version ⟦0⟧", {0: desktopAppVersion}));
  version.append(label);
  sidebar.append(version);
 }
 if(hasDesktopConnections()&&!homeAssistantStatus)void refreshHomeAssistant();
};
let homeAssistantStatus,homeAssistantBusy=false;
controllerConnections['home-assistant'].details=()=>{
 const {url,connected,viaHomey}=homeAssistantStatus||{};
 if(viaHomey)return {
  configured:true,
  connected,
  description:'Studio gebruikt de bestaande Home Assistant-koppeling van Homey.',
  actions:controllerConnectionButton('controller-ha-link','Home Assistant via Homey'),
 };
 return {
  configured:Boolean(url),
  connected:homeAssistantStatus?connected===true:undefined,
  address:url,
  description:url?{
   connecting:'Studio koppelt Homey en Home Assistant…',
   connected:'Homey en Home Assistant kunnen elkaars Studio-panelen openen.',
   unavailable:'Studio kon Homey en Home Assistant nog niet rechtstreeks koppelen.',
   disconnecting:'Disconnecting…',
  }[homeAssistantStatus?.peerLink]:"Start here or return after installing the Button+ Studio integration. Have your Home Assistant address and access token ready.",
  actions:controllerConnectionButton('controller-ha-link',url?"Home Assistant connection…":"Connect to Home Assistant…",!url)+
   (url?controllerConnectionButton('controller-ha-open','Open in Home Assistant'):''),
 };
};
async function refreshHomeAssistant(){
 if(!hasDesktopConnections()||homeAssistantBusy)return;
 homeAssistantBusy=true;
 const previous=controllerConnections['home-assistant'].details();
 try{await api('POST','/desktop/ha/refresh');}
 catch{/* Show saved status when Home Assistant is temporarily unavailable. */}
 try{homeAssistantStatus=await api('GET','/desktop/ha/link');}
 catch{homeAssistantStatus??={};}
 finally{
  homeAssistantBusy=false;
  updateControllerConnection('home-assistant',previous);
  if(view==='panels'&&typeof refreshSharedPanelIndex==='function')void refreshSharedPanelIndex();
 }
}
studioPoll(()=>void refreshHomeAssistant(),60000);
/** Offers the platform chooser when this inherited connection was opened from a panel. */
function showInheritedHomeAssistant({connected}){
 modal(studioT('Home Assistant via Homey'),controllerConnectionStatus({connected}),
  `<p>${esc(studioT('Open je Home Assistant-panelen onder Panelen in Studio Desktop.'))}</p>`,
  (desktopPlatformOrigin?`<button type="button" data-action="close" data-platform-back>${studioT("Back")}</button>`:controllerConnectionButton('close','Sluiten'))+controllerConnectionButton('controller-ha-inherited-refresh','Status controleren')+
   controllerConnectionButton('controller-ha-reconnect','Connect to Home Assistant…',true));
}
/** Keeps the return route on the connection form, including after a refresh. */
function showHomeAssistantConnection({url='',connected}){
 modal(studioT("Link Home Assistant"),url?controllerConnectionStatus({connected}):'',
  `<div class="connection-setup">
    ${desktopConnectionGuide(connected?'':"In Home Assistant Marketplace, choose Add → Install → Set up for Button+ Studio.",
     "Return to this window after using your browser. If you close it, select Home Assistant in the Studio sidebar and enter your details again.",
     `<a href="https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&amp;repository=buttonplus-studio-home-assistant&amp;category=integration" target="_blank" rel="noopener noreferrer">${esc(studioT("Open Marketplace"))}</a> ·
      <a href="https://github.com/matiediep/buttonplus-studio-home-assistant#install-and-update" target="_blank" rel="noopener noreferrer">${esc(studioT("Installation instructions"))}</a>`)}
    ${homeAssistantAddressField('controller-ha-url','Home Assistant URL',url,'http://127.0.0.1:8123')}
    <div class="ha-token-help">
     ${controllerConnectionButton('controller-ha-token-page','Open Profile → Security in Home Assistant')}
     <p>${esc(studioT("In an administrator profile, choose Long-lived access tokens → Create token. Copy the token and paste it below."))}</p>
    </div>
    <label class="field"><span>${studioT("Access token")}</span><input id="controller-ha-token" data-connection-secret type="password" autocomplete="off"></label>
    <small>${esc(studioT("Studio saves the token securely on this computer only after a successful link."))}</small>
   </div>`,
  `${desktopConnectionNotice('controller-ha-result')}
   ${url?`<div class="ha-management">
    ${controllerConnectionButton('controller-ha-disconnect','Disconnect Home Assistant')}
    ${controllerConnectionButton('controller-ha-refresh','Refresh panels')}
    ${connected?controllerConnectionButton('controller-ha-transfers','Paneel overdragen naar Home Assistant'):''}</div>`:''}
   <button type="button" data-action="close" data-platform-back>${studioT("Back")}</button>
   ${controllerConnectionButton('controller-ha-connect',url?"Update connection":"Connect",true)}`);
 bindHomeAssistantSearch('controller-ha-url');
 $('#modal').addEventListener('close',clearDesktopConnectionSecret,{once:true});
}
async function showHomeAssistantTransfers() {
 const panels=await api('GET','/desktop/ha/transfer-panels');
 modal(studioT('Paneel overdragen naar Home Assistant'),'',
  panels.length?`<p>${studioT('Kies een paneel dat nu door Desktop wordt beheerd.')}</p>
   <div class="backup-actions">${panels.map(panel=>`<button type="button" data-action="controller-ha-confirm-transfer"
    data-panel="${esc(panel.id)}" data-mode="${esc(panel.mode)}">${esc(panel.name)}</button>`).join('')}</div>`:
   `<p>${studioT('Er zijn geen Desktop-panelen beschikbaar om over te dragen.')}</p>`,
  controllerConnectionButton('controller-ha-link','Terug'));
}

// Handles Home Assistant connection actions and reports design-save errors in the dialog.
document.addEventListener('click',async event=>{
 const button=event.target.closest('button[data-action^="controller-ha-"]');
 if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 const action=button.dataset.action;
 try{
  if(action==='controller-ha-open')return await api('POST','/desktop/ha/open');
  if(action==='controller-ha-transfers')return await showHomeAssistantTransfers();
  if(action==='controller-ha-confirm-transfer'){
   modal(studioT('Paneel overdragen naar Home Assistant'),button.textContent.trim(),
    `<p>${studioT('Home Assistant wordt de eigenaar van dit paneel en bewaart het ontwerp.')}</p><p id="controller-ha-transfer-status" role="status"></p>`,
    controllerConnectionButton('controller-ha-transfers','Terug')+
    `<button type="button" class="primary" data-action="controller-ha-apply-transfer" data-panel="${esc(button.dataset.panel)}"
      data-mode="${esc(button.dataset.mode)}">${studioT('Overdragen')}</button>`);
   return;
  }
  if(action==='controller-ha-apply-transfer'){
   const status=$('#controller-ha-transfer-status');
   const controls=[...$('#modal').querySelectorAll('button')];
   controls.forEach(control=>{control.disabled=true;});
   status.textContent=studioT('Paneel overdragen…');
   try{
    await queueSave();
    await api('POST','/desktop/ha/transfer-panel',{panelId:button.dataset.panel,mode:button.dataset.mode});
    if($('#modal').open)$('#modal').close();
    await boot();
    toast(studioT('Home Assistant beheert dit paneel nu.'));
   }catch(error){if(status.isConnected)status.textContent=studioError(error.message);}
   finally{controls.forEach(control=>{control.disabled=false;});}
   return;
  }
  if(action==='controller-ha-link'||action==='controller-ha-inherited-refresh'){
   if(action==='controller-ha-inherited-refresh')await refreshHomeAssistant();
   const status=await api('GET','/desktop/ha/link');
   if(!button.isConnected||button.closest('dialog')?.open===false)return;
   return status.viaHomey?showInheritedHomeAssistant(status):showHomeAssistantConnection(status);
  }
  if(action==='controller-ha-reconnect')return showHomeAssistantConnection({});
  const previous=controllerConnections['home-assistant'].details();
  const output=$('#controller-ha-result'),token=$('#controller-ha-token'),address=$('#controller-ha-url');
  const visible=()=>output.isConnected&&$('#modal').open;
  if(action==='controller-ha-token-page'){
   address.value=normalizeHomeAssistantAddress(address.value);
   try{await api('POST','/desktop/ha/open-token-page',{url:address.value});}
   catch(error){if(visible())desktopConnectionFeedback(output,studioError(error.message),'error');}
   return;
  }
  const connecting=action==='controller-ha-connect';
  const controls=[...$('#modal').querySelectorAll('button[data-action^="controller-ha-"]')];
  for(const control of controls)control.disabled=true;
  desktopConnectionFeedback(output,studioT("Checking Home Assistant…"));
  try{
   if(action==='controller-ha-disconnect'){
    await api('POST','/desktop/ha/disconnect');
    if(typeof DesktopHomesUI!=='undefined')void DesktopHomesUI.refresh();
    if(output.isConnected)$('#modal').close();
   }else{
    const credentials=connecting?{url:normalizeHomeAssistantAddress(address.value),token:token.value.trim()}:null;
    if(credentials)address.value=credentials.url;
    if(designRevision!==lastSavedRevision){
     try{await queueSave({notifyError:false});}
     catch(error){
      const message=studioT('Niet opgeslagen:')+' '+studioError(error.message);
      if(visible())desktopConnectionFeedback(output,message,'error');
      else toast(message);
      return;
     }
    }
    // A user who left during the design save has not sent any credentials yet.
    if(!visible())return;
    if(credentials){
     const result=await api('POST','/desktop/ha/link',credentials);
     if(result?.savedInstallation){
      if(visible())DesktopHomesUI.offerSaved(result.savedInstallation);
      return;
     }
    }
    else await api('POST','/desktop/ha/refresh');
   }
   homeAssistantStatus=await api('GET','/desktop/ha/link');
   if(typeof refreshSharedPanelIndex==='function')void refreshSharedPanelIndex('desktop',true);
   const message=studioT(homeAssistantStatus.connected?"Connected to Home Assistant":"Home Assistant connection failed.");
   if(visible()&&action!=='controller-ha-disconnect'){
    if(homeAssistantStatus.connected&&homeAssistantStatus.url&&typeof resumeDesktopUsb==='function'&&resumeDesktopUsb('home-assistant'))return;
    if(homeAssistantStatus.connected&&homeAssistantStatus.url&&typeof DesktopHomesUI!=='undefined'&&DesktopHomesUI.confirmPanel('home-assistant'))return;
    if(connecting&&homeAssistantStatus.connected){
     showHomeAssistantConnection(homeAssistantStatus);
     desktopConnectionFeedback($('#controller-ha-result'),message,'success');
    }else desktopConnectionFeedback(output,message,homeAssistantStatus.connected?'success':'error');
   }else if(connecting){
    toast(message);
   }
  }catch(error){
   const detail=error.originalMessage||error.message;
   const message=connecting&&detail==='Home Assistant refused the access token.'
    ?studioT("Home Assistant rejected this token. Open Profile → Security, create a new long-lived access token and paste it here.")
    :error.message;
   if(visible())desktopConnectionFeedback(output,message,'error');
   else toast(message);
   if(!connecting){
    try{homeAssistantStatus=await api('GET','/desktop/ha/link');}
    catch{/* Keep the last known status. */}
   }
  }finally{
   for(const control of controls)control.disabled=false;
   updateControllerConnection('home-assistant',previous);
  }
 }catch(error){toast(studioError(error.message));}
},true);
async function showPendingUsbSetup(){
 if(StudioUsb.isBusy())return;
 const target=await window.desktopStudio.usbSetupTarget();
 if(!target)return;
 const controller=target.controller==='home-assistant'?'Home Assistant':'Homey';
 modal(studioT("Install a new panel for ⟦0⟧", {0: controller}),studioT("⟦0⟧ at ⟦1⟧", {0: controller, 1: target.origin}),
  `<p>${studioT("Start USB installation and add the panel to this ⟦0⟧.", {0: controller})}</p>`,
  `<button type="button" data-action="close">${studioT("Cancel")}</button><button type="button" class="primary" data-action="controller-usb-confirm">${studioT("Continue")}</button>`);
}
if(globalThis.window?.desktopStudio?.onUsbSetup){
 const open=()=>void showPendingUsbSetup().catch(error=>toast(studioError(error.message)));
 window.desktopStudio.onUsbSetup(open);
 window.addEventListener('load',open,{once:true});
}
function adoptHomey(data,selectedId){
 homeySetupConflict=false;
 controllerRevision=data.syncRevision;state=data.state;catalog=data.catalog;configuration=data.configuration;
 IconLibrary.setCustom(data.customIcons||[]);designRevision=0;lastSavedRevision=0;
 const panel=state.panels.find(panel=>panel.id===(selectedId||panelId))||state.panels[0];
 panelId=panel?.id||'';pageId=panel?.pages[0]?.id||'';render();
}
/** Keeps Homey setup and the route back to the selected panel in one dialog. */
function showDesktopHomeyConnection(){
 modal(studioT("Connect to Homey"),'',
  `<div class="connection-setup">
   <div class="connection-guide">
    <strong>${esc(studioT("Stap ⟦0⟧",{0:1}))}</strong>
    <p>${esc(studioT("Install Button+ Studio on Homey first."))}
     <a href="https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/" target="_blank" rel="noopener noreferrer">Homey App Store</a> ·
     <a href="https://github.com/matiediep/buttonplus-studio/blob/main/Docs/INSTALLATIE.md#install-on-homey" target="_blank" rel="noopener noreferrer">${esc(studioT("Installation instructions"))}</a></p>
   </div>
   <div class="connection-guide">
    <strong>${esc(studioT("Stap ⟦0⟧",{0:2}))}</strong>
    <p>${studioT("Ga in Homey naar Instellingen en open de app Button+ Studio. Kies vervolgens Configuratie → Koppelingen → Homey → ⟦0⟧.", {0:"<strong>"+esc(studioT("Verbindingscode maken"))+"</strong>"})}
     <a href="https://my.homey.app/" target="_blank" rel="noopener noreferrer">${esc(studioT("Open Homey"))}</a></p>
    <p>${esc(studioT("Return here with your code. If you close this window, choose Homey in the Studio sidebar."))}</p>
   </div>
   <label class="field"><span>${studioT("Connection code")}</span><input id="controller-code" data-connection-secret type="password" autocomplete="off" placeholder="buttonplus-studio://…"></label>
   <small>${esc(studioT("The code is valid for five minutes and can only be used once."))}</small>
  </div>`,
  `${desktopConnectionNotice('homey-result')}
   ${isHomeyController()?controllerConnectionButton('controller-homey-disconnect','Disconnect Homey'):''}
   <button data-action="close" data-platform-back>${studioT("Back")}</button>
   ${controllerConnectionButton('controller-connect-confirm','Connect',true)}`);
 $('#modal').addEventListener('close',clearDesktopConnectionSecret,{once:true});
}

/** Saves pending edits before switching the editor to the newly linked Homey. */
async function connectDesktopHomey(button){
 const dialog=$('#modal'),input=$('#controller-code'),output=$('#homey-result');
 const active=()=>dialog.open&&input.isConnected;
 const connection=input.value.trim();
 if(!connection){
  desktopConnectionFeedback(output,studioT('Enter the connection code from Button+ Studio on Homey.'),'error');
  input.focus();
  return;
 }
 button.disabled=input.disabled=true;
 desktopConnectionFeedback(output,studioT('Connecting to Homey…'));
 let result;
 try{
  if(designRevision!==lastSavedRevision){
   try{await queueSave({notifyError:false});}
   catch(error){if(configuration?.homeyConnection?.connected!==false)throw error;}
  }
  if(!active())return;
  result=await api('POST','/desktop/homey/connect',{connection});
 }catch(error){
  if(active())desktopConnectionFeedback(output,studioError(error.message),'error');
  else toast(studioError(error.message));
  return;
 }finally{button.disabled=input.disabled=false;}
 if(result?.savedInstallation){
  if(active())DesktopHomesUI.offerSaved(result.savedInstallation);
  return;
 }
 if(typeof sharedPanelIndex!=='undefined')sharedPanelIndex=null;
 const message=studioT('Connected to Homey');
 if(!active()){
  // Do not replace another dialog or start panel setup after the user has left.
  if(!editor&&designRevision===lastSavedRevision)adoptHomey(result.editor);
  return toast(message);
 }
 input.value='';
 adoptHomey(result.editor);
 void refreshHomeAssistant();
 if(typeof resumeDesktopUsb==='function'&&resumeDesktopUsb('homey'))return;
 if(typeof DesktopHomesUI!=='undefined'&&DesktopHomesUI.confirmPanel('homey'))return;
 if(result.downloadOnly)return modal('Homey','',desktopConnectionNotice('homey-result',message,'success'),controllerConnectionButton('close','Sluiten',true));
 return selectHomeySetupPanel(result.panels);
}
async function syncHomeyPanel(id){
 homeySetupBusy=true;homeySetupFailed=false;render();
 const progressDialog=$('#modal');
 const keepOpen=event=>{event.preventDefault();event.stopImmediatePropagation();};
 modal(studioT("Homey panel setup"),'',
  desktopConnectionNotice('homey-result',studioT('Connected to Homey'),'success')+
  desktopConnectionNotice('homey-sync',studioT("Synchronizing Homey and placing its configuration…")),'');
 progressDialog.querySelector('[data-action="close"]').remove();
 progressDialog.addEventListener('cancel',keepOpen,true);
 try{
  const result=await api('POST','/desktop/homey/sync-panel',{panelId:id});
  if(result.addInHomey){
   homeySetupBusy=false;homeySetupFailed=true;render();
   return modal(studioT("Add a panel to Homey"),'',
    `<p>${studioT("Open Devices in Homey, choose Add device and select Button+ Studio.")}</p>
    <p>${studioT("Choose ⟦0⟧ in Homey. Then return here to continue.", {0:`<strong>${esc(`Button+ ${id} · Button+ Studio Desktop`)}</strong>`})}</p>
    <p><a href="https://my.homey.app/" target="_blank" rel="noopener">${studioT("Open Homey")}</a></p>`,
    `<button data-action="close">${studioT("Back")}</button>
    <button class="primary" data-action="controller-sync-confirm" data-panel="${esc(id)}">${studioT("Panel added, continue")}</button>`);
  }
  const {editor,id:panel}=result;
  homeySetupBusy=false;
  progressDialog.close();
  adoptHomey(editor,panel);
  toast(studioT("Homey configuration synchronized and active on the panel."));
 }catch(error){
  homeySetupBusy=false;homeySetupFailed=true;render();
  modal(studioT("Homey panel setup"),studioT("Resume when the panel is ready."),
   desktopConnectionNotice('homey-sync',studioError(error.message),'error'),
   `<button data-action="close">${studioT("Close")}</button><button class="primary" data-action="controller-sync">${studioT("Try again")}</button>`);
 }finally{progressDialog.removeEventListener('cancel',keepOpen,true);}
}
async function selectHomeySetupPanel(panels){
 const connected=desktopConnectionNotice('homey-result',studioT('Connected to Homey'),'success');
 if(panels.length===1)return syncHomeyPanel(panels[0].id);
 if(!panels.length){
  modal('Homey','',connected+desktopConnectionNotice('homey-progress',studioT('Checking for panels…')));
  const progress=$('#homey-progress');
  let pairing;
  try{pairing=await api('GET','/desktop/homey/prepare-pairing');}
  catch(error){
   if(progress.isConnected&&$('#modal').open)desktopConnectionFeedback(progress,studioError(error.message),'error');
   return;
  }
  if(!progress.isConnected||!$('#modal').open)return;
  return modal(studioT("Add a panel to Homey"),'',
   connected+(pairing.studioPanelReachable?`<p>${studioT("Open Devices in Homey, choose Add device and select Button+ Studio.")}</p>`:
   `<p>${studioT("If Studio firmware is already on the panel, add Button+ Studio in Homey Devices. Press CONFIG twice and use the code shown on the panel.")}</p>
    <p>${studioT("Start de USB-installatie voor Homey via de Snelstartgids in Button+ Studio voor Homey.")}</p>`),
   `<button data-action="close">${studioT("Close")}</button>`);
 }
 modal(studioT("Choose a panel for Homey"),studioT("Homey will place its configuration on the selected panel."),connected+`<div>${panels.map(panel=>
  `<p><button class="primary" data-action="controller-sync-confirm" data-panel="${esc(panel.id)}">${esc(panel.name)} · ${esc(panel.id)}</button>
   <span>${studioT(panel.target==='desktop'?"Add to Homey":panel.target==='repair'?"Repair Homey connection":"Already in Homey")}</span></p>`).join('')}</div>`,
  `<button data-action="close">${studioT("Back")}</button>`);
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-action]');
 const action=button?.dataset.action;
 if(!['controller-connect','controller-homey-disconnect','controller-connect-confirm','controller-usb-confirm','controller-usb-import','controller-usb-import-confirm','controller-sync','controller-sync-confirm'].includes(action))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(homeySetupBusy)return;
 try{
  if(action==='controller-usb-import'){
   if(StudioUsb.isBusy()||desktopUsbSession)return;
   return modal(studioT("Paste USB installation link…"),'',
    `<label class="field"><span>${studioT("USB installation link")}</span><input id="controller-usb-link" type="password" maxlength="650" autocomplete="off" spellcheck="false"></label>`,
    `<button data-action="close">${studioT("Cancel")}</button><button class="primary" data-action="controller-usb-import-confirm">${studioT("Continue")}</button>`);
  }
  if(action==='controller-usb-import-confirm'){
   const link=$('#controller-usb-link');
   button.disabled=true;
   try{
    await window.desktopStudio.usbSetupImport(link.value);
    link.value='';
    await showPendingUsbSetup();
   }finally{button.disabled=false;}
   return;
  }
  if(action==='controller-usb-confirm'){
   button.disabled=true;
   try{
    if(designRevision!==lastSavedRevision)await queueSave({notifyError:false});
    const result=await window.desktopStudio.usbSetupConnect();
    if(result.editor)adoptHomey(result.editor);
    desktopUsbDialog(null,'install',result.controller);
   }finally{button.disabled=false;}
   return;
  }
  if(action==='controller-connect')return showDesktopHomeyConnection();
  if(action==='controller-connect-confirm')return await connectDesktopHomey(button);
  if(action==='controller-homey-disconnect'){
   if(editor||StudioUsb.isBusy()||configurationSaving||publishingPanelId||configurationEdits.size||
      rearLightingDrafts.size||hasPaletteEdits()||designConflictChoice)throw new Error('Finish your changes before switching.');
   homeySetupBusy=true;
   button.disabled=true;
   try{
    if(designRevision!==lastSavedRevision)await queueSave({notifyError:false});
    else await savePromise;
    if(!button.isConnected||!$('#modal').open)return;
    const local=await api('POST','/desktop/homey/disconnect');
    $('#modal').close();
    sharedPanelIndex=null;
    homeAssistantStatus=null;
    view='panels';
    adoptHomey(local);
    void DesktopHomesUI.refresh();
   }finally{button.disabled=false;homeySetupBusy=false;}
   return;
  }
  if(action==='controller-sync'){
   button.disabled=true;
   try{const panels=await api('GET','/desktop/homey/sync-panels');$('#modal').close();await selectHomeySetupPanel(panels);}
   finally{button.disabled=false;}
   return;
  }
  if(action==='controller-sync-confirm'){$('#modal').close();return syncHomeyPanel(button.dataset.panel);}

 }catch(error){toast(studioError(error.message));}
},true);
const homeyPanelPresence=panelPresence;
/** A cached Homey design remains editable, but cannot confirm a live panel. */
panelPresence=function(id){
 const panel=homeyPanelPresence(id);
 return configuration?.homeyConnection?.connected===false
  ?{...panel,missing:false,available:false,publishing:false}:panel;
};

let controllerPolling=false;
studioPoll(async()=>{
 if(!homeyReady||!isHomeyController()||!studioVisible()||studioOpening||controllerPolling||homeySetupBusy)return;controllerPolling=true;
 const current=configuration.homeyConnection;
 const previous=controllerConnections.homey.details();
 try{
  if(await refreshControllerValues()===false)return;
  const remote=await api('GET','/studio/status');
  if(!studioVisible()||configuration?.homeyConnection!==current||homeySetupBusy)return;
  // The design revision need not change while Homey is out of reach.
  if(!previous.connected){
   const latest=await api('GET','/studio/configuration');
   if(!studioVisible()||configuration?.homeyConnection!==current||homeySetupBusy)return;
   configuration.panels=latest.panels;
  }
  current.connected=true;
  homeySetupConflict=remote.syncRevision!==controllerRevision;
  if(homeySetupConflict&&!editor&&designRevision===lastSavedRevision){
   const dialog=$('#modal');
   const removal=dialog.open&&dialog.querySelector?.('[data-homey-removal]');
   if(dialog.open&&!removal)return;
   const data=await api('GET','/desktop/homey/reload');
   if(!studioVisible()||configuration?.homeyConnection!==current||editor||homeySetupBusy||
     designRevision!==lastSavedRevision||dialog.open&&(!removal||!dialog.contains(removal)))return;
   if(removal&&!data.state.panels.some(panel=>panel.id===removal.dataset.homeyRemoval))dialog.close();
   adoptHomey(data);
  }
 }catch{
  if(configuration?.homeyConnection===current)current.connected=false;
 }finally{
  controllerPolling=false;
  if(configuration?.homeyConnection===current){
   updateControllerConnection('homey',previous);
   if(previous.connected!==current.connected){
    if(view==='panels'||view==='configuration'&&configurationSection==='manage')render();
    else if(view==='config')updatePublicationControls();
   }
  }
 }
},5000);
