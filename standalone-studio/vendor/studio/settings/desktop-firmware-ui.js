'use strict';
let desktopUsbMode='install',desktopUsbSession=null,desktopUsbTarget='desktop';
let desktopBundledVersion='';
const manualUsbUpdateTitle="Manually update Button+ Studio firmware";
function desktopFirmwareFile(id){
 return `<label class="field"><span>${studioT("Signed firmware file (.bpf)")}</span><input type="file" id="${id}" accept=".bpf"></label>`;
}
function desktopFirmwareSource(id) {
 const version=desktopBundledVersion;
 return `<label class="field"><span>${studioT("Firmware source")}</span><select id="${id}-source" data-firmware-file="${id}">
 <option value="bundled" ${version?'selected':'disabled'}>${version?studioT("Bundled firmware · ⟦0⟧", {0:esc(version)}):studioT("Bundled firmware unavailable")}</option>
 <option value="file" ${version?'':'selected'}>${studioT("Choose my own signed firmware…")}</option></select></label>
 <div id="${id}-file" ${version?'hidden':''}>${desktopFirmwareFile(id)}</div>`;
}
document.addEventListener('change',event=>{
 const id=event.target.dataset.firmwareFile;
 if(id) document.getElementById(id+'-file').hidden=event.target.value!=='file';

});
// Show the Desktop bundle and indicate when Homey supplies the network update.
firmwareConfigurationView=function(){
 const physical=state.panels.filter(panel=>!panel.demo);
 if(!physical.some(p=>p.id===panelId)&&physical.length)panelId=physical[0].id;
 const live=physical.length?panelPresence(panelId):null;
 if(!sharedPanelIndex&&!sharedPanelLoad)void refreshSharedPanelIndex();
 const assistant=homeAssistantStatus;
 const shared=sharedPanelIndex?.some(panel=>panel.controller==='home-assistant')
  ?`<p>${studioT("To update panels managed by Home Assistant, open Button+ Studio in Home Assistant and choose Settings → Firmware.")}</p>`+
   (assistant?.url?controllerConnectionButton('controller-ha-open','Open in Home Assistant'):'')
  :'';
 const homeyBundle=configuration?.homeyConnection
  ?`<p>${studioT("For bundled network updates, Desktop uses the firmware supplied by the connected Homey.")}</p>`
  :'';
 const networkCard=physical.length||!shared
  ?firmwareNetworkUpdateCard(physical,homeyBundle+shared)
  :configurationCard('↥',studioT("Bijwerken via netwerk"),'',shared);
 const update=`<button type="button" data-desktop-usb-mode="update">${studioT(manualUsbUpdateTitle)}</button>`;
 return `<div class="configuration-section-heading"><h2>${studioT("Firmware")}</h2><p id="bundled-firmware-version">${studioT("Bundled Studio firmware · ⟦0⟧", {0: esc(desktopBundledVersion||studioT("unavailable"))})}</p></div>
 ${networkCard}
 ${configurationCard('⇄',studioT("Update via USB"),'',
  (live?.usbBootWarning?`<p role="alert">${esc(studioError(live.usbBootWarning))}</p>`:'')+update)}
 ${configurationCard('↥',studioT("Firmware herstellen"),'',
  `<div class="backup-actions">
   <button type="button" class="primary" data-desktop-usb-mode="vendor">${studioT("Terug naar de leveranciersversie")}</button>
   <button type="button" class="primary" data-desktop-usb-mode="restore">${studioT("Oorspronkelijke leveranciersback-up terugzetten")}</button>
   <button type="button" class="primary" data-desktop-usb-mode="install">${studioT("Button+ Studio installeren via USB")}</button>
   <button type="button" class="primary" data-desktop-usb-mode="snapshot">${studioT("USB-paneelback-up terugzetten")}</button>
  </div>`)}`;
};
let desktopUsbLinkedHomeAssistant=false;

/** Show every installation path even when a service is missing or offline. */
function chooseDesktopUsbController(candidate,focus){
 desktopClearPlatformOrigin();
 desktopUsbSession=null;
 const choices=[
  ['homey','Homey','Use your Homey devices and Flows.',controllerConnectionIcon(controllerConnections.homey)],
  ['home-assistant','Home Assistant','Use your Home Assistant devices and automations.',controllerConnectionIcon(controllerConnections['home-assistant'])],
  ['hue','Philips Hue','Control lights and rooms directly via your Hue Bridge.','<img src="philips-hue.svg" alt="">'],
  ['desktop',studioT('Standalone'),'Design on this computer without a hub. Use weather, MQTT or HTTP.',controllerConnectionIcon({icon:'<path d="M3 4h18v13H3zM12 17v4m-5 0h10" stroke="currentColor" fill="none" stroke-width="2"/>'})],
 ];
 modal(studioT("How do you want to use your Button+?"),studioT("Choose an option. We’ll help you connect it before installing the panel."),
  `<div class="usb-choices">${choices.map(([id,title,description,icon])=>
   `<button type="button" data-usb-choice="${id}">${icon}<strong>${esc(title)}</strong>
    <span aria-hidden="true">›</span><small>${esc(studioT(description))}</small></button>`).join('')}</div>`,
  `<button type="button" id="usb-add-installation">${studioT("Add installation")}</button><button type="button" data-action="controller-usb-import">${studioT("Paste USB installation link…")}</button><button type="button" data-action="close">${studioT("Close")}</button>`);
 const grid=$('.usb-choices');
 if(typeof DesktopHomesUI!=='undefined')$('#usb-add-installation').onclick=()=>DesktopHomesUI.addUsb(candidate);
 grid.onclick=async event=>{
  const button=event.target.closest('[data-usb-choice]');
  if(!button||button.disabled)return;
  const target=button.dataset.usbChoice;
  button.disabled=true;
  try{
   if(typeof DesktopHomesUI!=='undefined')return await DesktopHomesUI.usb(target,candidate,grid);
   return await startDesktopUsbChoice(target,candidate,grid);
  }finally{button.disabled=false;}
 };
 if(focus)grid.querySelector('[data-usb-choice="'+focus+'"]')?.focus();
}

/** Continue in the installation selected for this USB panel. */
async function startDesktopUsbChoice(target,candidate,grid,address){
  if(target==='desktop'||target==='homey'&&configuration?.homeyConnection?.connected)
   return desktopUsbDialog(candidate,'install',target);
  let assistant;
  if(target==='home-assistant'){
   try{assistant=await api('GET','/desktop/ha/link');}
   catch(error){toast(studioError(error.message));return;}
   if(!grid.isConnected||!$('#modal').open)return;
   if(assistant.url&&assistant.connected)return desktopUsbDialog(candidate,'install',target,true);
  }
  const dialog=$('#modal');
  desktopPlatformOrigin={dialog,candidate,usbTarget:target};
  dialog.addEventListener('close',desktopClearPlatformOrigin);
  if(target==='homey')showDesktopHomeyConnection();
  else if(target==='hue')await desktopHueDialog('desktop-hue',address);
  else{
   showHomeAssistantConnection(assistant);
   if(address)$('#controller-ha-url').value=address;
  }
}

/** Resume only the USB path that opened this connection dialog. */
function resumeDesktopUsb(target){
 const origin=desktopPlatformOrigin;
 if(origin?.usbTarget!==target||!origin.dialog.open)return false;
 desktopClearPlatformOrigin();
 desktopUsbDialog(origin.candidate,'install',target,target==='home-assistant');
 return true;
}

/** Keep direct controller handoffs and maintenance separate from new USB installs. */
desktopUsbDialog=function(candidate,mode='install',target,linkedHomeAssistant=false){
 if(StudioUsb.isBusy()){toast(studioT("Wait for USB to finish."));return;}
 if(mode==='install'&&!target){
  chooseDesktopUsbController(candidate);
  return;
 }
 target??='desktop';
 desktopUsbMode=mode;desktopUsbSession=null;desktopUsbTarget=target;
 desktopUsbLinkedHomeAssistant=linkedHomeAssistant;
 const manualUpdate=mode==='update';
 const controller=target==='hue'?'Philips Hue':target==='home-assistant'?'Home Assistant':target==='homey'?'Homey':null;
 const title=studioT(manualUpdate?manualUsbUpdateTitle:controller?"Install a new panel for ⟦0⟧":"Install Button+ Studio via USB", {0:controller});
 modal(title,candidate?`${candidate.name} · ${candidate.firmware||studioT('unknown')}`:studioT("Connect your Button+ panel with a USB data cable."),
 `${manualUpdate?desktopFirmwareFile('desktop-usb-package'):`${desktopUsbTransitionSummary()}
 ${controller?'':`<p><button type="button" class="quiet" data-action="controller-usb-import">${studioT("Paste USB installation link…")}</button></p>`}
 <div id="desktop-usb-location" class="connection-guide" hidden>
   <strong>${studioT("Location access needed to find Wi-Fi networks")}</strong>
   <p role="status">${studioT("Allow location access for Button+ Studio Desktop. Studio will search again automatically. You can also enter the network name yourself.")}</p>
   <button type="button" class="primary" id="desktop-usb-location-open">${studioT("Open location settings")}</button>
   <p role="alert" hidden></p>
 </div>
 <div class="backup-actions"><button type="button" class="primary" data-action="firmware-usb-prepare">${studioT(mode==='install'?"Connect and check panel":"Connect and back up")}</button>
 <button type="button" data-action="firmware-usb-cancel" disabled>${studioT("Cancel read")}</button></div>
 <div id="desktop-usb-firmware-step" hidden>${desktopFirmwareSource('desktop-usb-package')}</div>
   ${target==='homey'&&mode==='install'?`<div id="usb-homey-access" class="connection-guide" hidden>
    <strong>${studioT("Allow Homey to add panels")}</strong>
    <p>${studioT("In the Homey web app, choose Settings → API Keys → New API Key. Allow device management. Studio saves the key encrypted for this Homey only.")}
     <a href="https://my.homey.app/" target="_blank" rel="noopener noreferrer">${esc(studioT("Open Homey"))}</a></p>
    <label class="field"><span>${studioT("Homey API key")}</span><input id="usb-homey-key" data-connection-secret type="password" autocomplete="off" spellcheck="false"></label>
   </div>`:''}
 <fieldset id="desktop-usb-setup" hidden>
   <legend>${studioT("After the firmware starts")}</legend>
   <label class="toggleline"><input type="checkbox" id="desktop-usb-wifi"> ${studioT("Set up Wi-Fi over USB")}</label>
   <div id="desktop-usb-wifi-details" hidden>
    <div class="desktop-wifi-heading"><strong id="desktop-usb-wifi-title">${studioT("Nearby Wi-Fi networks")}</strong>
     <button type="button" class="quiet" id="desktop-usb-wifi-rescan">${studioT("Scan again for Wi-Fi networks")}</button>
    </div>
    <p id="desktop-usb-wifi-status" class="configuration-hint" role="status" hidden></p>
    <div id="desktop-usb-wifi-choice" hidden>
     <div id="desktop-usb-wifi-networks" role="group" aria-labelledby="desktop-usb-wifi-title"></div>
     <p class="configuration-hint">${studioT("Choose a network that supports 2.4 GHz. Other networks are also listed.")}</p>
    </div>
    <label class="field"><span>${studioT("2.4 GHz network name (SSID)")}</span><input id="desktop-usb-wifi-ssid" type="text" autocomplete="off" spellcheck="false"></label>
    <div class="field">
     <label for="desktop-usb-wifi-password"><span>${studioT("Wi-Fi password")}</span></label>
     <div class="desktop-password-field">
      <input id="desktop-usb-wifi-password" type="password" autocomplete="off" spellcheck="false" autocapitalize="none">
      <button type="button" data-desktop-wifi-password-toggle aria-controls="desktop-usb-wifi-password"
        aria-label="${esc(studioT("Show Wi-Fi password"))}" title="${esc(studioT("Show Wi-Fi password"))}" aria-pressed="false">
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path class="desktop-password-slash" d="m3 3 18 18"/>
       </svg>
      </button>
     </div>
    </div>
   </div>
   <label class="toggleline" id="desktop-usb-pair-option"><input type="checkbox" id="desktop-usb-pair"> ${studioT(controller?"Add this panel to ⟦0⟧":"Pair with this Studio Desktop", {0:controller})}</label>
   ${controller&&mode!=='install'?`<p class="configuration-hint">${studioT("For manual pairing or repair, press CONFIG twice and continue in ⟦0⟧.", {0:controller})}</p>`:''}
 </fieldset>`}
 <button type="button" class="primary" data-action="firmware-usb-write" ${manualUpdate?'':'hidden '}disabled>${studioT("Upload firmware to Button+ panel")}</button>`,
 `<p id="desktop-usb-progress" class="desktop-usb-footer-status" role="status">${manualUpdate?'':studioT(mode==='install'?"Connect your Button+ panel with a USB data cable.":"Ready to identify the panel and create a backup.")}</p>
 <button type="button" data-action="close">${studioT("Close")}</button>${target==='home-assistant'?`<button type="button" class="primary" data-action="firmware-usb-open-ha" hidden>${studioT("Open Home Assistant")}</button>`:''}`);
 // Show any permission problem before the user connects a panel. Reuse the startup scan.
 if(!manualUpdate){
  $('#modal').addEventListener('close',event=>{
   stopDesktopWifiRetry();
   if(target==='homey')clearDesktopConnectionSecret(event);
  },{once:true});
  void loadDesktopUsbWifiNetworks();
 }
};
function setDesktopUsbWifiPasswordVisible(visible){
 $('#desktop-usb-wifi-password').type=visible?'text':'password';
 const toggle=$('[data-desktop-wifi-password-toggle]');
 toggle.setAttribute('aria-pressed',String(visible));
 toggle.title=studioT(visible?"Hide Wi-Fi password":"Show Wi-Fi password");
}
/** Move the permission notice into the Wi-Fi step when panel identification finishes. */
function showDesktopUsbSetup(session){
 const controls=$('#desktop-usb-setup');
 if(!controls)return;
 if(!session&&$('#usb-homey-access'))$('#usb-homey-access').hidden=true;
 controls.hidden=!session||session.backupOnly===true;
 controls.disabled=false;
 const newPanel=session?.mode==='install'||session?.firstStudioInstall===true;
 const selected=newPanel||session?.setupDefault===true;
 $('#desktop-usb-wifi').disabled=newPanel;
 $('#desktop-usb-wifi').checked=selected;
 const canPair=desktopUsbTarget==='desktop'||newPanel;
 $('#desktop-usb-pair-option').hidden=!canPair;
 $('#desktop-usb-pair-option').style.display=canPair?'':'none';
 $('#desktop-usb-pair').disabled=!canPair||newPanel;
 $('#desktop-usb-pair').checked=canPair&&selected;
 $('#desktop-usb-wifi-details').hidden=!selected;
 $('#desktop-usb-wifi-password').value='';
 setDesktopUsbWifiPasswordVisible(false);
 const warning=$('#desktop-usb-location');
 if(session)$('#desktop-usb-wifi-choice').before(warning);
 if(!selected)stopDesktopWifiRetry();
 if(selected&&!controls.hidden)void loadDesktopUsbWifiNetworks();
}
let desktopWifiRetry;
/** Stop watching when this wizard is closed, replaced or no longer accepts Wi-Fi settings. */
function desktopWifiActive(warning){
 const controls=$('#desktop-usb-setup');
 return warning?.isConnected&&$('#modal').open&&controls&&!controls.disabled&&
  (!controls.contains(warning)||(!controls.hidden&&$('#desktop-usb-wifi').checked));
}
/** While denied macOS only reads Core Location status. Windows runs the WLAN helper on return to Studio. */
function retryDesktopWifiPermission(){
 const warning=$('#desktop-usb-location');
 if(desktopWifiActive(warning)&&!warning.hidden)void loadDesktopUsbWifiNetworks(true);
 else stopDesktopWifiRetry();
}
/** Release the pending permission check before another scan or when leaving the wizard. */
function stopDesktopWifiRetry(){
 clearTimeout(desktopWifiRetry);
 window.removeEventListener('focus',retryDesktopWifiPermission);
}
/** Synchronize the highlighted network with a typed or clicked SSID. */
function markDesktopWifiName(value){
 for(const button of $('#desktop-usb-wifi-networks').children)
  button.setAttribute('aria-pressed',String(button.value===value));
}
/** Append only newly seen names so focus, scroll position and earlier results survive each scan. */
function appendDesktopWifiNames(networks,connected){
 const list=$('#desktop-usb-wifi-networks'),input=$('#desktop-usb-wifi-ssid');
 const known=new Set(Array.from(list.children,button=>button.value));
 if(connected&&!input.value&&!input.dataset.edited){
  input.value=connected;
  markDesktopWifiName(connected);
 }
 for(const name of networks){
  if(known.has(name))continue;
  known.add(name);
  const button=document.createElement('button');
  button.type='button';
  button.value=button.textContent=name;
  button.dir='auto';
  button.setAttribute('aria-pressed',String(input.value===name));
  button.onclick=()=>{
   input.value=name;
   input.dataset.edited='true';
   markDesktopWifiName(name);
  };
  list.append(button);
 }
 $('#desktop-usb-wifi-choice').hidden=!known.size;
}
/** Scan sequentially for two minutes from the visible Wi-Fi step, never during the backup. */
async function loadDesktopUsbWifiNetworks(refresh=false,until=0){
 const warning=$('#desktop-usb-location'),retry=$('#desktop-usb-wifi-rescan');
 if(!desktopWifiActive(warning)||retry.disabled||!window.desktopStudio?.usbWifiNetworks)return;
 stopDesktopWifiRetry();
 const status=$('#desktop-usb-wifi-status'),choice=$('#desktop-usb-wifi-choice');
 const finish=()=>{
  status.hidden=false;
  status.textContent=studioT(choice.hidden?"No Wi-Fi names available. Enter the network name below.":"Wi-Fi search complete.");
 };
 if(until&&Date.now()>=until){finish();return;}
 retry.disabled=true;
 if(warning.hidden&&!until){
  status.hidden=false;
  status.textContent=studioT("Looking for Wi-Fi networks…");
 }
 const started=Date.now();
 let result;
 try{result=await window.desktopStudio.usbWifiNetworks(refresh);}
 catch{result={networks:[],locationRequired:!warning.hidden};}
 finally{retry.disabled=false;}
 if(!desktopWifiActive(warning))return;
 const {networks,connected,locationRequired}=result;
 warning.hidden=!locationRequired;
 retry.hidden=status.hidden=!!locationRequired;
 if(locationRequired){
  $('#desktop-usb-wifi-networks').replaceChildren();
  choice.hidden=true;
  window.addEventListener('focus',retryDesktopWifiPermission);
  if(navigator.platform.startsWith('Mac'))desktopWifiRetry=setTimeout(retryDesktopWifiPermission,2000);
  return;
 }
 if(!$('#desktop-usb-wifi').checked){finish();return;}
 const deadline=until||started+120000;
 if(until&&Date.now()>=deadline){finish();return;}
 appendDesktopWifiNames(networks,connected);
 const remaining=deadline-Date.now();
 if(remaining<=0){finish();return;}
 if(!until)status.textContent=studioT("Searching for two minutes. Select a network or enter its name below.");
 desktopWifiRetry=setTimeout(()=>loadDesktopUsbWifiNetworks(true,deadline),Math.min(8000,remaining));
}
/** Request the platform's location pane without changing any system permission. */
async function openDesktopWifiSettings(button){
 const error=button.nextElementSibling;
 error.hidden=true;
 button.disabled=true;
 try{await window.desktopStudio.request('POST','/desktop/wifi/open-location-settings');}
 catch{
  error.textContent=studioT("Could not open settings. Open Location Services in your system privacy settings.");
  error.hidden=false;
 }finally{button.disabled=false;}
}
document.addEventListener('change',event=>{
 const {target}=event;
 if(target.id==='desktop-usb-package'&&desktopUsbMode==='update'&&!StudioUsb.isBusy()){
  const write=$('[data-action="firmware-usb-write"]');
  write.disabled=!target.files.length||desktopUsbSession?.finished===true;
 }
 if(target.id==='desktop-usb-wifi'){
  $('#desktop-usb-wifi-details').hidden=!target.checked;
  if(target.checked)void loadDesktopUsbWifiNetworks();
  else{stopDesktopWifiRetry();setDesktopUsbWifiPasswordVisible(false);}
 }
});
document.addEventListener('input',event=>{
 if(event.target.id!=='desktop-usb-wifi-ssid')return;
 event.target.dataset.edited='true';
 markDesktopWifiName(event.target.value);
});
async function desktopUsbFirmwarePacket(){
 if(desktopUsbMode!=='update'&&$('#desktop-usb-package-source')?.value!=='file')return;
 const file=$('#desktop-usb-package')?.files[0];
 if(!file)throw new Error("Choose a signed .bpf package first.");
 if(file.size<333||file.size>0x300000+117)throw new Error("Choose a valid Studio firmware package.");
 return new Uint8Array(await file.arrayBuffer());
}
function setDesktopUsbFirmwareDisabled(disabled){
 const source=$('#desktop-usb-package-source');
 const file=$('#desktop-usb-package');
 if(source)source.disabled=disabled;
 if(file)file.disabled=disabled;
}
/** Check the selected installation before accepting a key or erasing an existing panel. */
async function desktopUsbHomeyAccess(session,save){
 const guide=$('#usb-homey-access'),input=$('#usb-homey-key');
 if(!guide||!input)throw new Error("Confirm the selected panel and controller again.");
 const payload={mac:session.mac};
 if(save){
  payload.key=input.value.trim();
  payload.controllerId=guide.dataset.controller;
  input.value='';
 }
 try{
  const result=await window.desktopStudio.request(save?'POST':'GET','/desktop/homey/usb-access',payload);
  if(!guide.isConnected||session!==desktopUsbSession)throw new Error("Confirm the selected panel and controller again.");
  if(!save)guide.dataset.controller=result.controllerId;
  guide.hidden=!!(result.existing||result.authorised);
  if(save&&!guide.hidden)throw new Error("Use a Homey API key with permission to manage devices.");
 }catch(error){
  if(guide.isConnected&&save)guide.hidden=false;
  throw error;
 }
}
// Run the USB wizard actions and render progress or failure in its status area.
document.addEventListener('click',async event=>{
 const settings=event.target.closest('#desktop-usb-location-open');
 if(settings)return openDesktopWifiSettings(settings);
 if(event.target.closest('#desktop-usb-wifi-rescan')){
  void loadDesktopUsbWifiNetworks(true);
  return;
 }
 const passwordToggle=event.target.closest('[data-desktop-wifi-password-toggle]');
 if(passwordToggle){
  setDesktopUsbWifiPasswordVisible(passwordToggle.getAttribute('aria-pressed')!=='true');
  return;
 }
 const button=event.target.closest('[data-desktop-usb-mode],[data-action]');if(!button)return;
 if(button.dataset.desktopUsbMode){event.stopImmediatePropagation();desktopUsbDialog(null,button.dataset.desktopUsbMode);return;}
 const action=button.dataset.action;if(!['firmware-usb-prepare','firmware-usb-write','firmware-usb-cancel','firmware-usb-open-ha'].includes(action))return;
 event.stopImmediatePropagation();if(StudioUsb.isBusy()&&action!=='firmware-usb-cancel'){toast(studioT("Wait for USB to finish."));return;}const label=$('#desktop-usb-progress');button.disabled=true;
 const manualUpdate=desktopUsbMode==='update';
 label.classList.remove('desktop-usb-error');
 try{
  if(action==='firmware-usb-open-ha'){await window.desktopStudio.usbSetupOpenHomeAssistant();return;}
  if(action==='firmware-usb-cancel'){await StudioUsb.cancel();desktopUsbSession=null;return;}
  if(action==='firmware-usb-prepare'){
   const options={mode:desktopUsbMode,deferFirmware:true};
   const importLink=$('[data-action="controller-usb-import"]');
   if(importLink)importLink.disabled=true;
   $('[data-action="firmware-usb-cancel"]').disabled=false;
   const write=$('[data-action="firmware-usb-write"]');
   write.disabled=true;
   write.hidden=true;
   setDesktopUsbFirmwareDisabled(true);
   desktopUsbSession=null;
   showDesktopUsbSetup(null);
   try{desktopUsbSession=await StudioUsb.connect(options);}
   finally{
    if(importLink){
     importLink.hidden=Boolean(desktopUsbSession);
     importLink.disabled=false;
    }
   }
   showDesktopUsbSetup(desktopUsbSession);
   if(desktopUsbTarget==='homey'&&desktopUsbMode==='install'){
    try{await desktopUsbHomeyAccess(desktopUsbSession,false);}
    catch(error){
     if(!label.isConnected||!$('#modal').open)return;
     await StudioUsb.disconnect();
     desktopUsbSession=null;
     showDesktopUsbSetup(null);
     throw error;
    }
    if(!label.isConnected||!$('#modal').open)return;
   }
   const firmwareStep=$('#desktop-usb-firmware-step');
   if(firmwareStep)firmwareStep.hidden=false;
   write.hidden=desktopUsbSession.backupOnly===true;
   write.disabled=desktopUsbSession.backupOnly===true;
   setDesktopUsbFirmwareDisabled(false);
   $('#desktop-usb-package-source')?.focus();
  }
  if(action==='firmware-usb-write'){
   setDesktopUsbFirmwareDisabled(true);
   let selection={};
   try{
    if(manualUpdate||desktopUsbSession?.awaitingFirmware){
     selection={package:await desktopUsbFirmwarePacket()};
    }
   }
   catch(error){setDesktopUsbFirmwareDisabled(false);label.textContent=studioError(error.message);return;}
   if(manualUpdate&&!desktopUsbSession){
    label.textContent=studioT("Creating a backup…");
    desktopUsbSession=await StudioUsb.connect({mode:'update',deferFirmware:true,requirePackage:true});
    if(!label.isConnected||!$('#modal').open){
     await StudioUsb.disconnect();
     desktopUsbSession=null;
     return;
    }
   }
   label.textContent=studioT("Preparing firmware upload…");
   const controls=$('#desktop-usb-setup');
   if(controls&&!controls.hidden){
    const pair=$('#desktop-usb-pair').checked;
    const wifi=$('#desktop-usb-wifi').checked?{ssid:$('#desktop-usb-wifi-ssid').value,password:$('#desktop-usb-wifi-password').value}:undefined;
    selection.setup={wifi,pair,target:desktopUsbTarget};
    if(pair&&desktopUsbTarget==='homey'&&desktopUsbMode==='install'){
     try{await desktopUsbHomeyAccess(desktopUsbSession,true);}
     catch(error){
      label.classList.add('desktop-usb-error');
      label.textContent=studioError(error.message);
      setDesktopUsbFirmwareDisabled(false);
      return;
     }
     if(!label.isConnected||!$('#modal').open)return;
    }
    if(pair&&desktopUsbLinkedHomeAssistant){
     label.textContent=studioT("Checking Home Assistant…");
     try{await window.desktopStudio.usbSetupLinkedHomeAssistant();}
     catch(error){label.textContent=studioError(error.message);setDesktopUsbFirmwareDisabled(false);return;}
     if(!label.isConnected||!$('#modal').open)return;
    }
    if(pair&&!configuration?.homeyConnection)await queueSave({notifyError:false});
    stopDesktopWifiRetry();
    controls.disabled=true;
   }
   const result=await StudioUsb.install(selection);
   if(result?.selectionError)label.textContent=studioError(result.selectionError);
   else if(result?.status)label.textContent=result.status;
   if(result?.success){
    if(selection.setup?.pair&&!result.pairing?.starterPlaced){
     label.classList.add('desktop-usb-error');
     label.textContent=studioT("Panel setup incomplete.")+' '+label.textContent;
    }
    desktopUsbSession={...desktopUsbSession,finished:true};
    button.hidden=true;
    if(controls){
     $('#desktop-usb-wifi-password').value='';
     setDesktopUsbWifiPasswordVisible(false);
    }
    if(result.pairing?.homeAssistant){
     const openHomeAssistant=$('[data-action="firmware-usb-open-ha"]');
     if(openHomeAssistant)openHomeAssistant.hidden=false;
     if(typeof refreshSharedPanelIndex==='function')void refreshSharedPanelIndex('desktop',true);
    }else if(result.pairing?.homeyConnected){
     if(result.pairing.editor){
      view='panels';
      adoptHomey(result.pairing.editor,result.pairing.id);
     }
    }else if(result.pairing&&!configuration?.homeyConnection){
     state=result.pairing.state;
     configuration=result.pairing.configuration;
     view='panels';
     render();
    }else await refreshPanelMetadata();
    if(result.pairing?.panelId&&typeof refreshSharedPanelIndex==='function')void refreshSharedPanelIndex('desktop',true);
   }else{
    if(controls)controls.disabled=false;
    if(desktopUsbSession?.awaitingFirmware)setDesktopUsbFirmwareDisabled(false);
   }
  }
 }catch(error){
  if(label.isConnected){
   label.classList.add('desktop-usb-error');
   const detail=studioError(error.message);
   if(action==='firmware-usb-write'&&desktopUsbSession?.finished)label.textContent+=' '+detail;
   else label.textContent=detail;
  }
  if(action==='firmware-usb-write'&&!desktopUsbSession?.finished){
   desktopUsbSession=null;
   showDesktopUsbSetup(null);
   setDesktopUsbFirmwareDisabled(false);
   const firmwareStep=$('#desktop-usb-firmware-step');
   if(firmwareStep)firmwareStep.hidden=true;
   button.hidden=!manualUpdate;
   const prepare=$('[data-action="firmware-usb-prepare"]');if(prepare)prepare.disabled=false;
  }
 }
 finally{
  if(action==='firmware-usb-prepare'&&!desktopUsbSession){
   setDesktopUsbFirmwareDisabled(false);
  }
  const cancel=$('[data-action="firmware-usb-cancel"]');if(cancel)cancel.disabled=!StudioUsb.canCancel();
  if(action==='firmware-usb-write')button.disabled=(manualUpdate?!$('#desktop-usb-package')?.files.length:!desktopUsbSession)||desktopUsbSession?.finished===true||desktopUsbSession?.backupOnly===true;
  else button.disabled=action==='firmware-usb-prepare'&&desktopUsbSession?.awaitingFirmware===true;
 }
},true);
