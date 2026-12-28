'use strict';
function sharedPanelPlacementControl(context){
 if(context.environment!=='home-assistant'||context.snapshot.owner.kind!=='homey')return '';
 return `<button type="button" class="primary" data-place-peer-workspace>${studioT('Ontwerp plaatsen')}</button>`;
}
{
 const clickRender=render;
 const numericModes=controllerEditor.buttonActionModes.filter(([mode])=>NumericActions.isType(mode));
 standaloneModes.splice(1,0,...numericModes);
 const text=studioT;
 const previewHelp='Test directe apparaatbediening en paginanavigatie met de voorbeeldknoppen. Koppel fysieke knoppen aan Flows in Homey.';
 studioT=(message,values)=>{
  if(message===previewHelp)return text('Test Home Assistant-acties en paginanavigatie in het voorbeeld.');
  return text(message,values);
 };
 const sharedDeviceChoices=deviceChoices;
 deviceChoices=function(devices,accepts,reading){
  return sharedDeviceChoices(devices,accepts,reading).map(choice=>({...choice,zone:choice.capability.zone??choice.zone}));
 };
 const iconConfiguration=customIconConfigurationView;
 let loadingHomeyPanels=false;
 function loadHomeyPanels(){
  if(!sharedPanelIndex&&!loadingHomeyPanels){
   loadingHomeyPanels=true;
   void refreshSharedPanelIndex('home-assistant').finally(()=>{
    loadingHomeyPanels=false;
    if((customIconTab()&&!customIconsBusy)||(view==='configuration'&&configurationSection==='firmware'))render();
   });
  }
 }
 customIconConfigurationView=function(){
  loadHomeyPanels();
  const peers=(sharedPanelIndex||[]).filter(panel=>panel.controller==='homey'&&panel.peerId);
  return iconConfiguration([...configuration.panels,...peers]);
 };
 render=function(){
  clickRender();
  document.querySelector('.desktop-sidebar-note')?.remove();
  const version=document.querySelector('.desktop-sidebar-version');
  if(version)version.setAttribute('aria-label',studioT('Button+ Studio voor Home Assistant, versie ⟦0⟧',{0:desktopAppVersion}));

 };
 function showSharedPlacement(snapshot,request,onPlaced){
  if(!snapshot.available||snapshot.designConflict||snapshot.publishing||snapshot.savedRevision===snapshot.activeRevision)
   throw new Error(studioT('De status van het paneel is gewijzigd. Open de plaatsing opnieuw.'));
  modal(studioT('Ontwerp plaatsen'),snapshot.name+' · Homey',
   `<p>${studioT('Plaats het opgeslagen ontwerp op dit paneel.')}</p>
    <p id="ha-shared-place-status" role="status"></p>`,
   `<button type="button" data-action="close">${studioT('Sluiten')}</button>
    <button type="button" class="primary" id="ha-shared-place-confirm">${studioT('Plaatsen')}</button>`);
  const confirm=$('#ha-shared-place-confirm'),status=$('#ha-shared-place-status');
  const operationId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  confirm.onclick=async()=>{
   confirm.disabled=true;
   status.textContent=placementProgressLabel();
   try{
    let job=await request('POST',{operationId,expectedRevision:snapshot.expectedRevision});
    for(let i=0;job.status==='running'&&i<120;i++){
     if(status.isConnected)status.textContent=placementProgressLabel(job.progress);
     await new Promise(resolve=>setTimeout(resolve,1500));
     job=await request('GET',{operationId});
    }
    if(job.status==='failed')throw new Error(job.error);
    if(job.status!=='succeeded')throw new Error(studioT('Homey heeft de plaatsing nog niet bevestigd.'));
    const placed={...snapshot,activeRevision:snapshot.savedRevision,publishing:false};
    const message=StudioLanguage.text('Configuratie op ⟦0⟧ geplaatst en gecontroleerd.',studioLanguage,{0:snapshot.name});
    if(status.isConnected)status.textContent=message;
    toast(message);
    onPlaced(placed);
   }catch(error){
    if(!reportDesignRevisionConflict(error)&&status.isConnected)status.textContent=studioError(error.message);
    confirm.disabled=false;
   }
  };
 }
 document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-place-peer-workspace]');
  const context=sharedPanelEditor;
  if(!button||button.disabled||!context)return;
  button.disabled=true;
  try{
   if(designRevision!==lastSavedRevision)await queueSave({notifyError:false});
   const requestBody={panelId:context.snapshot.panelId,peerId:context.target.peerId,
    workspaceRevision:context.snapshot.revision};
   const request=(method,body={})=>localStudioRequest(method,'/studio/controller/peer-placement',{...requestBody,...body});
   const snapshot=await request('GET');
   if(sharedPanelEditor!==context||view!=='config')return;
   showSharedPlacement(snapshot,request,current=>{
    if(sharedPanelEditor!==context)return;
    context.configuration.panels=[{...current,id:context.snapshot.panelId}];
   });
  }
  catch(error){if(!reportDesignRevisionConflict(error))toast(studioError(error.message));}
  finally{button.disabled=false;}
 });
 async function scanHomeAssistantPanels(){
  const button=$('[data-native-scan-panels]');
  const choices=$('#native-discovered-panels');
  const status=$('#native-discovery-status');
  const group=$('#native-discovered-panel-field');
  if(!button||button.disabled)return;
  button.disabled=true;
  choices.disabled=true;
  status.textContent=studioT('Zoeken naar Button+-panelen…');
  try{
   const {panels}=await api('GET','/ha/discover-panels');
   if(!button.isConnected)return;
   choices.replaceChildren(new Option(studioT('Kies een gevonden paneel'),''));
   for(const panel of panels){
    const option=new Option(`Button+ ${panel.id} · ${panel.address}`,panel.address);
    option.dataset.mac=panel.mac;
    if(panel.resume){
     option.dataset.resume='1';
     option.textContent+=' · '+StudioLanguage.retryLabel(studioLanguage);
    }
    choices.add(option);
   }
   group.hidden=!panels.length;
   status.textContent=panels.length?'':studioT('Geen panelen in koppelmodus gevonden.');
  }catch(error){if(status.isConnected)status.textContent=studioError(error.message);}
  finally{button.disabled=false;choices.disabled=false;}
 }

 openDesktopPairing=async function(){
  const {networks}=await api('GET','/desktop/networks');
  const address=networks[0]?.address||'';
  modal(studioT('Button+ koppelen'),studioT('Beveiligde koppeling met Home Assistant'),
    `<p>${studioT('Druk twee keer kort op CONFIG op het paneel.')} ${studioT('Het paneel toont een installatiecode van vijf tekens.')}</p>
    <p>${studioT('Het paneel gebruikt ⟦0⟧ voor beveiligd HTTP en TCP ⟦1⟧ voor knopacties.',
     {0:`<strong>${esc(address)}:49880</strong>`,1:'<strong>49881</strong>'})}
    <a href="/config/integrations/integration/buttonplus_studio" target="_blank" rel="noopener noreferrer">${studioT('Netwerkinstellingen van Button+ Studio')}</a></p>
    <button type="button" data-native-scan-panels aria-describedby="native-discovery-status">${studioT('Zoek Button+-panelen')}</button>
    <p id="native-discovery-status" role="status"></p>
    <div id="native-discovered-panel-field" hidden><label class="field"><span>${studioT('Gevonden panelen')}</span>
      <select id="native-discovered-panels"></select></label></div>
    <label class="field"><span>${studioT('IP-adres van het paneel')}</span><input id="native-panel-ip" inputmode="decimal" autocomplete="off" placeholder="192.168.1.50"></label>
    <label class="field"><span>${studioT('Naam')}</span><input id="native-panel-name" maxlength="80" autocomplete="off"></label>
    <label class="field"><span>${studioT('Installatiecode op het paneel')}</span><input id="native-panel-code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
    <label><input id="native-panel-takeover" type="checkbox"> ${studioT('Ik bevestig dat koppelen een bestaande paneelcontroller kan vervangen.')}</label>
    <p id="native-panel-status" role="status"></p>`,
    `<button type="button" data-action="close">${studioT('Terug')}</button><button type="button" class="primary" data-native-pair>${studioT('Koppelen')}</button>`);
  void scanHomeAssistantPanels();
 };
 document.addEventListener('click',event=>{
  if(event.target.closest('[data-native-scan-panels]'))void scanHomeAssistantPanels();
 });
 document.addEventListener('change',event=>{
  if(event.target.id==='native-discovered-panels'&&event.target.value){
   $('#native-panel-ip').value=event.target.value;
   const resume=event.target.selectedOptions[0].dataset.resume;
   $('#native-panel-code').value='';
   $('[data-native-pair]').textContent=resume?StudioLanguage.retryLabel(studioLanguage):studioT('Koppelen');
   if(!resume)$('#native-panel-code').focus();
  }
 });
 const physicalPublish=showPanelPublishDialog;
 showPanelPublishDialog=function(id){
  physicalPublish(id);
  const warning=$('#desktop-deploy-warning');
  if(!warning)return;
  warning.previousElementSibling.textContent=studioT('Studio vervangt het actieve ontwerp op dit paneel en controleert de plaatsing.');
  warning.textContent=studioT('Houd het paneel en Home Assistant bereikbaar voor meetwaarden en knopacties.');
 };
 let firmwareSelection;
 function firmwareTargets(){
  const local=state.panels.filter(panel=>!panel.demo);
  const ids=new Set(local.map(panel=>panel.id.replace(/^btn_/,'')));
  const peers=(sharedPanelIndex||[]).filter(panel=>panel.controller==='homey'&&panel.peerId&&!ids.has(panel.id.replace(/^btn_/,'')));
  return [...local,...peers];
 }
 function selectedFirmwareTarget(panels=firmwareTargets()){
  return panels.find(panel=>panel.id===firmwareSelection)||panels.find(panel=>panel.id===panelId)||panels[0];
 }
 firmwareConfigurationView=function(){
  loadHomeyPanels();
  const panels=firmwareTargets();
  const target=selectedFirmwareTarget(panels);
  if(target&&!target.peerId)panelId=target.id;
  return `<div class="configuration-section-heading"><h2>${studioT('Firmware')}</h2><p>${studioT('Bundled Studio firmware · ⟦0⟧',{0:esc(desktopBundledVersion||'—')})}</p></div>`+
      firmwareNetworkUpdateCard(panels,'',{target,selector:'ha-firmware-panel'});
 };
 document.addEventListener('change',async event=>{
  if(event.target.id!=='ha-firmware-panel')return;
  firmwareSelection=event.target.value;
  const target=selectedFirmwareTarget();
  if(target&&!target.peerId){
   panelId=target.id;
   await refreshPanelMetadata();
  }
  if(view==='configuration'&&configurationSection==='firmware')render();
 });
 const localConfigurationAction=configurationAction;
 configurationAction=async function(action,value){
  if(action!=='firmware-update-start')return localConfigurationAction(action,value);
  const target=selectedFirmwareTarget();
  if(target?.id!==value)return true;
  const input=$('#firmware-package');
  await startFirmwareUpdate(value,$('[data-action="firmware-update-start"]'),{
   load:()=>input.files[0], control:$('#ha-firmware-panel'), peerId:target.peerId,
   ...(target.peerId?{onUpdated:result=>{target.firmware=result.firmware;}}:{}),
  });
  return true;
 };
 const localFirmwareReleaseView=firmwareReleaseView;
 firmwareReleaseView=function(){
  if(!selectedFirmwareTarget()?.peerId)return localFirmwareReleaseView();
  return '';
 };
 mqttConfigurationView=function(){
  return `<div class="configuration-section-heading"><h2>${studioT("MQTT-verbindingen")}</h2><p>${studioT("Gebruik hier MQTT voor externe waarden en acties.")}</p></div>`+
   configurationCard('⇄','Home Assistant MQTT',
    studioT('Gebruik de MQTT-integratie van Home Assistant voor schermwaarden en knopacties.'),
    `<div class="row spread"><span class="tag" role="status">${studioT(configuration.mqttConnected?"Verbonden":"Nog niet verbonden")}</span>
     <button type="button" class="small" data-native-mqtt-settings>${studioT('Integraties in Home Assistant')}</button></div>
     ${configuration.mqttConnected?'':`<p class="configuration-hint">${studioT('Verbind eerst de MQTT-integratie van Home Assistant met een broker.')}</p>`}`)+mqttIncidentGroupsView();
 };
 managementConfigurationView=function(){
  return studioManagementView({settingsDescription:'Bevat ontwerpen, kleuren, eigen iconen, weerlocaties en Studio-instellingen.'});
 };
 document.addEventListener('click',event=>{
  if(event.target.closest('[data-native-mqtt-settings]'))window.top.location.assign('/config/integrations');
 });
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action="ha-usb-access"]');
  if(!button)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  button.disabled=true;
  try{
   const grant=await api('POST','/ha/usb-setup',{});
   if(!/^[a-f0-9]{32}$/.test(grant.id)||!/^[a-f0-9]{64}$/.test(grant.key))throw new Error(studioT('Ongeldige USB-installatielink.'));
   const origin=btoa(location.origin).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
   const link=`buttonplus-studio://home-assistant/setup#${origin}.${grant.id}.${grant.key}`;
   const {title,subtitle,body,close}=StudioQuickStart.usbHandoff(quickStartLanguage(),'ha',link,esc);
   modal(title,subtitle,body,
    `<button type="button" data-action="close">${close}</button>`);
  }catch(error){toast(error.message);}finally{button.disabled=false;}
 },true);
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-native-pair]');
  if(!button)return;
  const retry=button.dataset.resumeLink;
  const label=$('#native-panel-status');
  if(button.disabled)return;
  if(!$('#native-panel-takeover').checked){label.textContent=studioT('Bevestig eerst de controllerwisseling.');return;}
  const dialog=$('#modal');
  const close=dialog.querySelector('[data-action="close"]');
  const controls=[close,...dialog.querySelectorAll('input, select, [data-native-scan-panels]')];
  const keepOpen=event=>event.preventDefault();
  dialog.addEventListener('cancel',keepOpen);
  for(const control of controls)control.disabled=true;
  button.disabled=true;label.textContent=studioT('Wachten op de beveiligde verbinding…');
  try{
   await queueSave();
   const address=$('#native-panel-ip').value.trim();
   const selected=$('#native-discovered-panels').selectedOptions[0];
   const expectedMac=selected?.value===address?selected.dataset.mac:undefined;
   const result=await api('POST','/desktop/pair',{
    address,expectedMac,name:$('#native-panel-name').value,
    code:retry||(expectedMac&&selected.dataset.resume&&!$('#native-panel-code').value)?'@retry':$('#native-panel-code').value,confirmStandalone:true,
   });
   state=result.state;configuration=result.configuration;
   IconLibrary.setCustom(result.customIcons||[]);
   $('#modal').close();
   render();
   toast(studioT('Paneel gekoppeld.'));
  }catch(error){if(!showPairingIssue(error,label,button,$('#native-panel-code')))label.textContent=studioError(error.message);}
  finally{
   dialog.removeEventListener('cancel',keepOpen);
   for(const control of controls)control.disabled=false;
   button.disabled=false;
  }
 });
}
