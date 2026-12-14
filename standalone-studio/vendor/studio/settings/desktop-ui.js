'use strict';
// Desktop adaptation lives outside the copied editor to keep the source snapshot reviewable.
const desktopTranslation=studioT;
studioT=function(message,values){
 const replacements={
  'Verbinden met Homey…':"Starting Studio…",
  'De opgeslagen indeling van dit paneel wordt verwijderd. Hoofdschermen en knopmodules blijven in de bibliotheek.':"Remove this panel from this computer. Library designs and the physical panel stay unchanged. This does not restore a previous Homey connection.",
  'Test directe apparaatbediening en paginanavigatie met de voorbeeldknoppen. Koppel fysieke knoppen aan Flows in Homey.':"Test MQTT actions and page navigation in the preview.",
  'Configuratie geplaatst':"Design compiled",
  'Waarschuwing':"Preview mode",
  'Ontwerpen worden als concept op Homey bewaard.':"Designs save automatically on this computer.",
  'Op paneel plaatsen':"Load preview",
  'Actief op paneel':"Preview active",
  'Nog niet geïnstalleerd op paneel':"Preview not loaded",
  'Gekoppeld':"Demo panel",
  'Opslaan en versturen naar ⟦24⟧':"Save and load ⟦24⟧",
  'Configuratie op ⟦0⟧ geplaatst en gecontroleerd.':"Preview loaded for ⟦0⟧.",
  'Versturen past alleen dit fysieke paneel aan.':"Preview only. Your physical panel stays unchanged.",
  'Homey Flow of geen directe actie':"No action",
  'Selecteer een echte Homey-gegevensbron bij iedere waarde.':"Choose an MQTT or system value."
 };
 return desktopTranslation(replacements[message]||message,values);
};
const desktopRender=render;
render=function(){
 desktopRender();
 const sidebar=document.querySelector('.sidebar');if(sidebar)sidebar.querySelector('.controller-shortcuts')?.insertAdjacentHTML('beforebegin',`<div class="desktop-sidebar-note"><span class="desktop-status-dot"></span> ${studioT("Standalone mode")}<br><small>${studioT("Local storage · built-in MQTT")}</small></div>`);
 // Disallow operations which have no physical destination in this prototype.
 document.querySelectorAll('[data-action="restore-panel"]').forEach(button=>button.disabled=true);
};
const desktopActionModes=buttonActionModes
 .filter(([mode])=>['none','mqtt','screen','page','switch','back','other'].includes(mode))
 .map(([mode,label])=>[mode,mode==='mqtt'?'Send MQTT message':label]);
buttonActionModes.splice(0,buttonActionModes.length,...desktopActionModes);
valueSourceEditor=function(kind,source){
 const locked=studioLockedSourceField(source);
 if(locked)return locked;
 const target=kind==='screen-value'?'screen':kind==='module-value'?'module':kind;
 const mqtt=MqttModel.isMqtt(source);
 const select=`<label class="field"><span>${studioT("Source")}</span><select data-mqtt-source-kind="${target}">${actionOption('homey',studioT("System value"),mqtt?'mqtt':'homey')}${actionOption('mqtt','MQTT',mqtt?'mqtt':'homey')}</select></label>`;
 return studioSourceBadges(source)+select+(mqtt?mqttFields(target,source):deviceChoiceField(kind,source,studioT("System value")));
};
panelSettingsView=function(){return `<div class="desktop-example-note">${studioT("Demo panel · edit designs and pages locally.")}</div>`;};
showPanelPublishDialog=function(id,saveError){
 const p=state.panels.find(p=>p.id===id);if(!p)return;panelId=id;
 panelPublishModal(studioT("Load preview"),p.name,`<p>${studioT("Compile and save this preview locally.")}</p><p>${studioT("No changes are sent to a physical panel.")}</p>`,studioT("Load preview"),saveError);
};
panelFirmwareLabel=function(){return studioT("Local preview");};
mqttConfigurationView=function(){
 const local=configuration.brokers.find(b=>b.brokerid==='desktop');
 return `<div class="configuration-section-heading"><h2>${studioT("MQTT connections")}</h2><p>${studioT("Use the built-in broker or add your own.")}</p></div>${configurationCard('⌂',studioT("Built-in MQTT server"),studioT("Starts with Studio."),`<span class="tag">${studioT(local?.connected?"Connected":"Connecting…")}</span><dl class="connection-details"><div><dt>${studioT("Server address")}</dt><dd>127.0.0.1</dd></div><div><dt>${studioT("MQTT port")}</dt><dd>${local?.port||'—'}</dd></div><div><dt>${studioT("Sign-in")}</dt><dd>${studioT("Managed by Studio")}</dd></div></dl><p>${studioT("The demo server is local to this computer.")}</p><p class="configuration-hint">${studioT("Try ⟦0⟧ for temperature or ⟦1⟧ for lamp status. Demo buttons send ON and OFF to ⟦2⟧.", {0:"<code>studio/demo/temperature</code>",1:"<code>studio/demo/lamp/state</code>",2:"<code>studio/demo/lamp/set</code>"})}</p>`)}<div class="row spread configuration-section-heading"><h2>${studioT("Other MQTT servers")}</h2><button data-action="add-broker">${studioT("+ Add server")}</button></div>${configuration.brokers.map((b,i)=>b.brokerid==='desktop'?'':brokerEditor(b,i)).join('')}${mqttIncidentGroupsView()}<div class="savebar"><span>${studioT("Test messages can control real devices.")}</span><button class="primary" data-action="save-configuration" data-value="mqtt">${studioT("Save MQTT settings")}</button></div>`;
};
const desktopConfigurationView=configurationView;
configurationView=function(){
 const html=desktopConfigurationView();
 return html.replace(/<button role="tab" id="configuration-tab-icons"[\s\S]*?<\/button>/,'');
};
firmwareConfigurationView=function(){return `<div class="configuration-section-heading"><h2>${studioT("Firmware")}</h2><p>${studioT("Demo panels need no firmware.")}</p></div><div class="box" style="padding:24px"><strong>${studioT("Physical panels")}</strong><p>${studioT("Design locally and test MQTT.")}</p></div>`;};
managementConfigurationView=function(){
 return studioManagementView({
  importHint:"Import a Studio Desktop backup.",
  after:`<p class="configuration-hint">${studioT("Keep Studio open for the built-in MQTT server.")}</p>`
 });
};
const desktopBackupAction=backupAction;
backupAction=async function(action,value){
 if(action==='export-designs'||action==='export-before-import'){
  try{await queueSave();const result=await window.desktopStudio.saveBackup(action==='export-before-import');if(result.saved)toast(studioT("Backup saved."));}catch(error){toast(studioError(error.message));}return true;
 }
 return desktopBackupAction(action,value);
};
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-action]');if(!button)return;
 if(button.dataset.action==='unused-old-demo-panel-dialog'){
  event.stopImmediatePropagation();event.preventDefault();
  modal(studioT("Try a demo panel"),studioT("Add a local preview."),`<label class="field"><span>${studioT("Panel name")}</span><input id="desktop-panel-name" maxlength="40" value="${esc(studioT("My Button+"))}"></label><label class="field"><span>${studioT("Button modules")}</span><select id="desktop-panel-count"><option>1</option><option selected>2</option><option>3</option></select></label><p>${studioT("Use Add panel to connect hardware.")}</p>`,`<button data-action="close">${studioT("Back")}</button><button class="primary" data-action="desktop-add-panel">${studioT("Add demo")}</button>`);
 }else if(button.dataset.action==='desktop-add-panel'){
  event.stopImmediatePropagation();
  try{await queueSave();const result=await api('POST','/desktop/panels',{name:$('#desktop-panel-name').value,count:Number($('#desktop-panel-count').value)});adoptStudioState(result);configuration=result.configuration;$('#modal').close();render();}catch(error){toast(studioError(error.message));}
 }else if(button.dataset.action==='unused-old-desktop-help'){
  event.stopImmediatePropagation();modal(studioT("Welcome to Studio"),studioT("Design locally."),`<ol><li>${studioT("Open a demo panel and add pages.")}</li><li>${studioT("Edit screens and buttons in the library.")}</li><li>${studioT("Demo buttons control the local MQTT lamp.")}</li><li>${studioT("Find sample topics in Settings → MQTT.")}</li><li>${studioT("Load your design in the preview.")}</li></ol><p>${studioT("Designs stay saved when Studio closes.")}</p>`,`<button class="primary" data-action="close">${studioT("Get started")}</button>`);
 }
},true);
let desktopPollBusy=false;
studioPoll(async()=>{
 if(!homeyReady||!studioVisible()||studioOpening||desktopPollBusy)return;desktopPollBusy=true;
 try{
  const sources=new Set();
  for(const node of document.querySelectorAll('[data-preview-source]'))if(MqttModel.isMqtt(node.dataset.previewSource))sources.add(node.dataset.previewSource);
  await Promise.all([...sources].map(async source=>{
   const value=await api('POST','/studio/mqtt/preview',{source});
   if(!studioVisible())return;
   mqttPreviewValues.set(source,value);
   for(const node of document.querySelectorAll('[data-preview-source]'))if(node.dataset.previewSource===source){
    const object=state.screens.flatMap(s=>DisplayModel.elements(state,s,true)).find(e=>e.source===source)||{type:'value',rounding:1};
    setPreviewText(node,previewScreenValue(object,mqttCapability(source)));
   }
  }));
 }catch{/* Connection errors remain visible in MQTT connection tests. */}finally{desktopPollBusy=false;}
},2500);

// Physical panel onboarding: read-only discovery, explicit broker transfer, then USB migration.
let desktopNetworks=[],desktopNetwork='',desktopCandidates=[],desktopScanId='',desktopScanTimer,desktopPairBusy=false;
const desktopPairingInstruction = () => `<p class="panel-pairing-instruction"><strong>${studioT("Press CONFIG twice briefly on the panel.")}</strong><br>${esc(studioT('Het paneel toont een installatiecode van vijf tekens.'))}</p>`;
function desktopUsbTransitionSummary(){
 const note=studioT("Studio makes a full backup of the panel before installation.");
 return `<p><strong>${studioT("Install Button+ Studio firmware using a USB data cable.")}</strong><br><small>${esc(note)}</small></p>`;
}
async function openDesktopPairing(){
 clearTimeout(desktopScanTimer);desktopScanId='';desktopCandidates=[];
 const result=await api('GET','/desktop/networks');desktopNetworks=result.networks;
 if(!desktopNetworks.some(n=>n.address===desktopNetwork))desktopNetwork=desktopNetworks[0]?.address||'';
 modal(studioT("Add panel"),'',`<div class="desktop-onboarding-grid">
  <section class="box desktop-onboarding-card desktop-onboarding-card--install" aria-labelledby="desktop-install-title">
   <h3 id="desktop-install-title">${studioT("Install a new panel")}</h3>
   ${desktopUsbTransitionSummary()}
   <button type="button" class="primary" data-action="desktop-usb-open">${studioT("Install via USB…")}</button>
   <p class="configuration-hint">${studioT("For supported Button+ V2 panels.")}</p>
  </section>
  <section class="box desktop-onboarding-card desktop-onboarding-card--pair" aria-labelledby="desktop-pair-title">
   <h3 id="desktop-pair-title">${studioT("Pair an existing panel")}</h3>
   <p class="desktop-pairing-firmware"><strong>${studioT("Button+ Studio firmware required")}</strong><br>
   ${studioT("Still using the original vendor firmware? Choose ⟦0⟧ above to switch.", {0:esc(studioT("Install via USB…"))})}</p>
   ${desktopPairingInstruction()}
   ${desktopNetworks.length>1?`<label class="field"><span>${studioT("Network adapter")}</span><select id="desktop-network">
    ${desktopNetworks.map(n=>`<option value="${esc(n.address)}" ${n.address===desktopNetwork?'selected':''}>${esc(n.name)} · ${esc(n.address)}</option>`).join('')}
   </select></label>`:''}
   <button type="button" class="primary" data-action="desktop-search" ${desktopNetwork?'':'disabled'}>${studioT("Scan again")}</button>
   <p id="desktop-search-progress" role="status">${studioT("Starting scan…")}</p>
   <div id="desktop-discovery-results"></div>
   <hr>
   <label class="field"><span>${studioT("Panel IP address")}</span><input id="desktop-panel-ip" placeholder="192.168.1.50" inputmode="decimal" autocomplete="off"></label>
   <button type="button" data-action="desktop-inspect">${studioT("Check address")}</button>
   <p id="desktop-inspect-result" role="status"></p>
  </section>
 </div>`,`<button data-action="desktop-hue">${studioT("Connect to Philips Hue…")}</button><button type="button" data-action="close">${studioT("Close")}</button>`);
 if(desktopNetwork)await desktopStartSearch();else $('#desktop-search-progress').textContent=studioT("No local network found. Connect to Wi-Fi or Ethernet.");
}
/** Keeps each result button mounted while the scan appends panels or updates their details. */
function desktopDiscoveryResults(){
 const element=$('#desktop-discovery-results');if(!element)return;
 if(!desktopCandidates.length){element.replaceChildren();return;}
 for(const [index,panel] of desktopCandidates.entries()){
  let row=element.children[index];
  if(!row){
   row=document.createElement('article');row.className='desktop-found-panel';
   row.innerHTML='<div><strong></strong><p></p><small></small></div><button type="button"></button>';
   row.querySelector('button').dataset.desktopSelect=String(index);
   element.append(row);
  }
  const texts={
   strong:panel.name,
   p:panel.address+' · '+studioError(panel.description),
   small:(panel.mac||'')+(panel.firmware?' · '+panel.firmware:''),
   button:studioT(panel.kind==='vendor'?"Install Studio…":panel.pairingReady===false?"View / pair…":panel.paired?"Pair again…":"Pair…"),
  };
  for(const [selector,text] of Object.entries(texts)){
   const field=row.querySelector(selector);
   if(field.textContent!==text)field.textContent=text;
  }
 }
}
async function desktopStartSearch(){
 clearTimeout(desktopScanTimer);desktopNetwork=$('#desktop-network')?.value||desktopNetwork;
 const label=$('#desktop-search-progress');if(!label)return;
 desktopCandidates=[];desktopDiscoveryResults();
 label.textContent=studioT("Searching the network for existing panels…");
 try{const job=await api('POST','/desktop/discover',{localAddress:desktopNetwork});desktopScanId=job.id;await desktopPollDiscovery(job.id);}catch(error){label.textContent=studioError(error.message);}
}
async function desktopPollDiscovery(id){
 try{
  const job=await api('GET','/desktop/discover/'+id);if(id!==desktopScanId||!$('#desktop-search-progress'))return;
  for(const panel of job.results){const index=desktopCandidates.findIndex(p=>p.id===panel.id);if(index<0)desktopCandidates.push(panel);else desktopCandidates[index]=panel;}
  desktopDiscoveryResults();$('#desktop-search-progress').textContent=studioT("⟦0⟧ ⟦1⟧/⟦2⟧ addresses · ⟦3⟧", {0: studioError(job.message), 1: job.checked, 2: job.total, 3: job.network});
  if(job.status==='running')desktopScanTimer=setTimeout(()=>desktopPollDiscovery(id),750);
 }catch(error){const label=$('#desktop-search-progress');if(label)label.textContent=studioError(error.message);}
}
/** Reads the selected identity once more after a failed read, never repeating a pairing operation. */
async function desktopSelectCandidate(index){
 const selected=desktopCandidates[index];
 clearTimeout(desktopScanTimer);desktopScanId='';
 modal(studioT("Read panel"),studioT("The current connection stays unchanged."),`<p id="desktop-reading" role="status">${studioT("Checking panel and controller…")}</p>`,`<button data-action="close">${studioT("Close")}</button>`);
 const progress=$('#desktop-reading');
 for(let attempt=0;attempt<2;attempt++){
  let checked;
  try{
   checked=await api('POST','/desktop/inspect',{address:selected.address});
  }catch(error){
   if(!progress.isConnected||!$('#modal').open)return;
   if(!attempt){progress.textContent=studioT("Read again");continue;}
   return modal(studioT("Read panel"),studioT("The current connection stays unchanged."),
    `<p role="alert">${esc(studioError(error.message))}</p>`,
    `<button data-action="desktop-pair-back">${studioT("Back")}</button><button class="primary" data-desktop-select="${index}">${studioT("Try again")}</button>`);
  }
  if(!progress.isConnected||!$('#modal').open)return;
  if(checked.id!==selected.id||selected.mac&&checked.mac?.toLowerCase()!==selected.mac.toLowerCase())
   return modal(studioT("Read panel"),'',`<p role="alert">${esc(studioError("Panel identity changed. Scan again."))}</p>`,`<button data-action="desktop-pair-back">${studioT("Scan again")}</button>`);
  desktopCandidates[index]={...selected,...checked};
  return desktopShowCandidate(index);
 }
}
/** Lists the Desktop connection dialogs with the same logos and names as the sidebar and Hue setup. */
function desktopConnectionRows(index){
 const options=[
  ['controller-connect',controllerConnections.homey,'Connect to Homey…'],
  ['controller-ha-link',controllerConnections['home-assistant'],'Connect to Home Assistant…'],
  ['desktop-hue',{title:'Philips Hue'},'Connect to Philips Hue…'],
 ];
 return `<div class="desktop-connection-list">${options.map(([action,service,label])=>
  `<div class="desktop-connection-row">
   ${service.icon?controllerConnectionIcon(service):'<img src="philips-hue.svg" alt="">'}
   <strong>${esc(service.title)}</strong>
   <button type="button" class="primary" data-platform-index="${index}" data-action="${action}" aria-label="${esc(studioT(label))}">${esc(studioT("Connect"))}</button>
  </div>`).join('')}</div>`;
}
/** Shows the result of a completed inspection from either discovery or manual address entry. */
function desktopShowCandidate(index){
 const candidate=desktopCandidates[index];
 if(candidate.kind!=='studio')return desktopUsbDialog(candidate);
 const owner=candidate.controller||{kind:'unknown',message:"Current controller unknown."};
 const homey=owner.kind==='homey',assistant=owner.kind==='home-assistant',ready=candidate.pairingReady===true;
 const title=homey?"Homey panel":assistant?"Home Assistant panel":"Studio panel found";
 const code=ready?`<label class="field"><span>${esc(studioT('Installatiecode op het paneel'))}</span>
  <input id="desktop-panel-code" minlength="5" maxlength="5" required pattern="[a-zA-Z0-9]{5}" autocomplete="off" spellcheck="false" autocapitalize="characters"></label>`:'';
 const standalone=homey||assistant?'':`<details><summary>${studioT("Use standalone")}</summary>
  <p>${studioT("This switches the panel to this computer (⟦0⟧:49879). The previous controller will disconnect. Homey sources and actions will stop working.",{0:esc(desktopNetwork)})}</p>
  <label class="field"><span>${studioT("Panel name")}</span><input id="desktop-physical-name" maxlength="80" value="${esc(candidate.name)}"></label>
  <label><input id="desktop-takeover-consent" type="checkbox"> ${studioT("Switch to standalone and disconnect the previous controller.")}</label>
  <button class="primary" data-desktop-pair="${index}" disabled>${studioT("Use standalone")}</button></details>`;
 modal(studioT(title),candidate.name+' · '+candidate.address,
  `${code}${desktopConnectionRows(index)}${standalone}<p id="desktop-pair-result" role="status"></p>`,
  `<button data-action="desktop-pair-back">${studioT("Back")}</button>${ready?'':`<button data-desktop-check-pair="${index}">${studioT("Read again")}</button>`}`);
 if(ready)$('#desktop-panel-code')?.focus?.();
}
function desktopUsbDialog(candidate){
 clearTimeout(desktopScanTimer);desktopScanId='';
 modal(studioT("Install Button+ Studio via USB"),candidate?`${candidate.name} · ${candidate.firmware}`:studioT("For panels running vendor firmware"),`<ol><li>${studioT("Connect your Button+ panel with a USB data cable.")}</li><li>${studioT("Zet het paneel zo nodig in USB-downloadmodus volgens de instructies voor je paneel.")}</li><li>${studioT("Select a USB port. Studio checks the panel and reads a full backup.")}</li><li>${studioT("After backup verification, confirm installation separately.")}</li><li>${studioT("After installation, set up Wi-Fi, press CONFIG twice and pair over the network.")}</li></ol><div class="desktop-example-note"><strong>${studioT("What changes?")}</strong><p>${studioT("Studio 0.3.89 replaces the bootloader and partition table and boots app1. The vendor app, settings and data are preserved and verified. Backups are stored by MAC address on this computer.")}</p><p>${studioT("Requires a supported ESP32-S3 layout with 16 MiB flash and no active flash protection.")}</p></div><p id="desktop-usb-progress" role="status">${studioT("Connect USB first. Writing needs a separate confirmation.")}</p><div class="row"><button class="primary" data-action="desktop-usb-backup">${studioT("Connect and back up")}</button><button data-action="desktop-usb-install" disabled>${studioT("Install Studio…")}</button></div><p class="configuration-hint">${studioT("This USB installation route still needs hardware validation.")}</p>`,`<button data-action="desktop-pair-back">${studioT("Back to scan")}</button><button data-action="close">${studioT("Close")}</button>`);
}
const beforePhysicalTranslation=studioT;
studioT=function(message,values){
 if(['Gekoppeld','Op paneel plaatsen','Actief op paneel','Nog niet geïnstalleerd op paneel'].includes(message))
  return desktopTranslation(message,values);
 if(message==='Laatst naar paneel verstuurd:')return desktopTranslation(panel()?.demo?"Preview loaded:":"Last sent at:");
 if(message==='Versturen past alleen dit fysieke paneel aan.'&&!panel()?.demo)return desktopTranslation("This replaces the design on your physical panel.");
 if(message==='Opslaan en versturen naar ⟦24⟧'&&!panel()?.demo)return desktopTranslation(message,values);
 return beforePhysicalTranslation(message,values);
};
panelFirmwareLabel=function(id){const live=panelPresence(id);return live.demo?studioT("Local preview"):controllerEditor.panelFirmwareLabel(id);};
panelPublicationControl=function(p){
 if(!p.demo)return controllerEditor.panelPublicationControl(p);
 const live=panelPresence(p.id),pending=p.dirty||live.needsDeploy!==false;
 const label=studioT(p.demo?(pending?"Preview not loaded":"Preview active"):(pending?"Ready to deploy":"Deployed"));
 return `<div class="panel-publication" data-panel-publication="${esc(p.id)}"><span class="publication-status ${pending?'pending':'current'}" role="status">${label}</span>${pending?`<button class="small publish-needed" data-action="send-panel" data-value="${esc(p.id)}" ${!p.demo&&live.available===false?'disabled':''}>${studioT(p.demo?"Load preview":"Place on panel")}</button>`:''}</div>`;
};
const examplePublishDialog=showPanelPublishDialog;
showPanelPublishDialog=function(id,saveError){
 const p=state.panels.find(p=>p.id===id);if(!p)return;if(p.demo)return examplePublishDialog(id,saveError);panelId=id;
 panelPublishModal(studioT("Deploy design"),p.name,`<p>${studioT("Destination:")} <strong>${esc(p.name)}</strong> · ${esc(panelPresence(id).ip)}</p><p>${studioT("Replace this panel’s active design. Studio checks the hardware and verifies deployment. Keep this computer running for MQTT values and actions.")}</p><p id="desktop-deploy-warning">${studioT("Check your screens and actions. Keep the panel and computer connected.")}</p>`,studioT("Deploy"),saveError);
};
const examplePanelSettings=panelSettingsView;
panelSettingsView=function(p){
 if(p.demo)return examplePanelSettings(p);
 const live=panelPresence(p.id);
 return `<div class="desktop-example-note">${studioT("Physical panel · ⟦0⟧ · Studio ⟦1⟧", {0: esc(live.ip||''), 1: esc(live.firmware||'')})}${live.missing?'':panelReconnectButton(p.id)}</div>
  <section class="panel-settings" aria-labelledby="panel-settings-title">
   <h2 id="panel-settings-title">${studioT("Panel settings")}</h2>
   <div class="configuration-cards">${panelStandbyView(p)}${panelHomeReturnView(p)}${panelTemperatureSettings(p)}</div>
   ${panelTimeAndAccessSettings(p)}
   ${panelWifiAndFirmwareSettings(p)}
  </section>`;
};
document.addEventListener('change',event=>{
 if(event.target.id==='desktop-network'){desktopNetwork=event.target.value;desktopStartSearch();}
 if(event.target.id==='desktop-takeover-consent'){
  const button=$('[data-desktop-pair]');if(button)button.disabled=!event.target.checked||desktopCandidates[Number(button.dataset.desktopPair)]?.pairingReady!==true;
 }
});
document.addEventListener('cancel',event=>{if(event.target.id==='desktop-starter-town')return;if(globalThis.StudioUsb?.canCancel()){event.preventDefault();StudioUsb.cancel().then(()=>$('#modal').close()).catch(error=>toast(studioError(error.message)));}else if(globalThis.StudioUsb?.isBusy()||desktopPairBusy)event.preventDefault();else StudioUsb?.disconnect().catch(()=>{});},true);
let desktopPlatformOrigin;
// Local Desktop starters, including Hue, never consult another connected controller.
async function chooseDesktopStarterHome(controller){
 if(controller!=='desktop'||location.protocol!=='file:')return;
 const call=(action,body)=>api('POST','/desktop/pair',{weather:{controller,action,...body}});
 const home=await call('home');
 if(home)return home;
 const dialog=document.createElement('dialog');
 const language=typeof studioLanguage==='string'?studioLanguage:'en';
 const [title,skip,empty]=({
  nl:['Wat is je woonplaats?','Verder zonder weer','Geen plaats gevonden.'],
  fr:['Dans quelle ville habitez-vous ?','Continuer sans météo','Aucun résultat.'],
  de:['Wo wohnst du?','Ohne Wetter fortfahren','Kein Ort gefunden.'],
  es:['¿Dónde vives?','Continuar sin el tiempo','No se encontraron lugares.'],
 })[language]||['Where do you live?','Continue without weather','No places found.'];
 dialog.id='desktop-starter-town';
 dialog.setAttribute('aria-labelledby','starter-town-title');
 dialog.style.maxWidth='min(480px, 94vw)';
 dialog.innerHTML=`<div class="modalhead"><div><h2 id="starter-town-title">${title}</h2><p>Open-Meteo · Buienradar GPS</p></div></div>
  <div class="modalbody"><section class="weather-place-search">
  <form><label class="field"><span>${studioT('Plaats zoeken')}</span><input autofocus required minlength="2" maxlength="80" autocomplete="address-level2"></label>
  <button type="submit" class="primary">${studioT('Zoeken')}</button></form>
  <div class="weather-place-results" aria-live="polite"></div><p role="status"></p></section>
  <button type="button" data-skip-weather>${skip}</button></div>`;
 document.body.append(dialog);
 const form=dialog.querySelector('form'),input=form.querySelector('input');
 const results=dialog.querySelector('.weather-place-results'),status=dialog.querySelector('[role=status]');
 const skipButton=dialog.querySelector('[data-skip-weather]');
 let selected=null,saving=false;
 const closed=new Promise(resolve=>dialog.addEventListener('close',()=>{dialog.remove();resolve(selected);},{once:true}));
 dialog.oncancel=event=>event.preventDefault();
 skipButton.onclick=()=>dialog.close();
 input.oninput=()=>{results.replaceChildren();status.textContent='';};
 form.onsubmit=async event=>{
  event.preventDefault();
  if(input.disabled)return;
  input.disabled=true;
  results.replaceChildren();
  status.textContent=studioT('Zoeken…');
  try{
   const places=await call('search',{query:input.value.trim()});
   status.textContent=places.length?'':empty;
   for(const location of places){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=[location.name,location.region,location.country].filter(Boolean).join(' · ');
    button.onclick=async()=>{
     if(saving)return;
     saving=input.disabled=skipButton.disabled=true;
     try{
      selected=await call('select',{location});
      dialog.close();
     }catch(error){status.textContent=studioError(error.message);}
     finally{saving=input.disabled=skipButton.disabled=false;}
    };
    results.append(button);
   }
  }catch(error){status.textContent=studioError(error.message);}
  finally{input.disabled=false;}
 };
 dialog.showModal();
 return closed;
}

/** Drops the temporary return target when the modal closes or the chooser is restored. */
function desktopClearPlatformOrigin(){
 desktopPlatformOrigin?.dialog.removeEventListener('close',desktopClearPlatformOrigin);
 desktopPlatformOrigin=null;
}

/** Keeps the entered panel code only for this modal and this exact selection. */
function desktopRememberPlatform(button){
 desktopClearPlatformOrigin();
 const index=Number(button.dataset.platformIndex),candidate=desktopCandidates[index],dialog=$('#modal');
 if(!candidate||!dialog.open)return;
 const code=$('#desktop-panel-code')?.value?.trim();
 desktopPlatformOrigin={dialog,index,candidate,action:button.dataset.action,code};
 dialog.addEventListener('close',desktopClearPlatformOrigin);
}

/** Restores the originating chooser, leaving direct entry points to their own Back action. */
function desktopReturnToPlatforms(){
 const origin=desktopPlatformOrigin;
 desktopClearPlatformOrigin();
 if(!origin?.dialog.open||desktopCandidates[origin.index]!==origin.candidate)return false;
 desktopStopHueWait();
 desktopShowCandidate(origin.index);
 const field=$('#desktop-panel-code');
 if(field&&origin.code)field.value=origin.code;
 const buttons=origin.dialog.querySelectorAll('.desktop-connection-list button');
 for(const button of buttons)if(button.dataset.action===origin.action)button.focus();
 return true;
}

/** Handles panel discovery and routes platform Back separately from closing the modal. */
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-action],[data-desktop-select],[data-desktop-pair],[data-desktop-check-pair]');if(!button)return;
 const action=button.dataset.action;
 if(desktopPairBusy&&button.closest('#modal')){event.preventDefault();event.stopImmediatePropagation();return;}
 if(button.dataset.platformIndex!==undefined){
  if(action==='desktop-hue'){
   const candidate=desktopCandidates[Number(button.dataset.platformIndex)];
   const field=$('#desktop-panel-code');
   if(candidate?.controller?.kind!=='desktop'){
    if(candidate?.pairingReady===false){
     event.stopImmediatePropagation();
     $('#desktop-pair-result').textContent=studioT("Pairing is closed. The current connection stays unchanged.");
     return;
    }
    if(field?.reportValidity&&!field.reportValidity()){event.stopImmediatePropagation();return;}
   }
  }
  desktopRememberPlatform(button);
 }
 if(button.hasAttribute('data-platform-back')&&desktopReturnToPlatforms()){
  event.preventDefault();event.stopImmediatePropagation();return;
 }
 if(action?.startsWith('desktop-hue')){
  event.stopImmediatePropagation();clearTimeout(desktopScanTimer);desktopScanId='';
  if(action==='desktop-hue-continue'){
   await openDesktopPairing().catch(error=>toast(studioError(error.message)));
   return;
  }
  if(action==='desktop-hue-search')return desktopSearchHue();
  if(action==='desktop-hue-retry')return desktopWaitForHue($('#hue-address'));
  return desktopHueDialog(action);
 }
 if(action==='close'||action==='desktop-pair-back')desktopStopHueWait();
 if(action==='close'&&StudioUsb?.canCancel()){event.stopImmediatePropagation();event.preventDefault();await StudioUsb.cancel();$('#modal').close();return;}
 if(action==='close'&&!StudioUsb?.isBusy()&&!desktopPairBusy){clearTimeout(desktopScanTimer);desktopScanId='';StudioUsb?.disconnect().catch(()=>{});}
 if(action==='close'&&(StudioUsb?.isBusy()||desktopPairBusy)){event.stopImmediatePropagation();event.preventDefault();return;}
 if(action==='new-panel'){event.stopImmediatePropagation();await openDesktopPairing().catch(error=>toast(studioError(error.message)));return;}
 if(button.dataset.desktopSelect!==undefined){event.stopImmediatePropagation();await desktopSelectCandidate(Number(button.dataset.desktopSelect));return;}
 if(button.dataset.desktopCheckPair!==undefined){
  event.stopImmediatePropagation();button.disabled=true;const index=Number(button.dataset.desktopCheckPair),candidate=desktopCandidates[index],label=$('#desktop-pair-result');
  try{await desktopSelectCandidate(index);}catch(error){label.textContent=studioError(error.message);}finally{button.disabled=false;}return;
 }
 if(button.dataset.desktopPair!==undefined){
  event.stopImmediatePropagation();const candidate=desktopCandidates[Number(button.dataset.desktopPair)];if(!candidate||desktopPairBusy||button.disabled)return;
  const hue=button.hasAttribute('data-hue-starter');
  if(hue?candidate!==desktopPlatformOrigin?.candidate:!$('#desktop-takeover-consent')?.checked)return;
  const code=hue?desktopPlatformOrigin.code:$('#desktop-panel-code')?.value.trim();
  desktopPairBusy=true;button.disabled=true;const label=$('#desktop-pair-result');
  label.textContent=studioT("Pairing and checking panel…");
  try{
   if(hue||!candidate.designSize){
    await chooseDesktopStarterHome('desktop');
    if(!button.isConnected)return;
   }
   if(!hue||designRevision!==lastSavedRevision)await queueSave();
   const result=await api('POST','/desktop/pair',{address:candidate.address,name:hue?candidate.name:$('#desktop-physical-name').value,localAddress:desktopNetwork,expectedId:candidate.id,code,
    ...(hue?{starter:'hue',expectedMac:candidate.mac,expectedController:candidate.controller.kind}:{confirmStandalone:true})});
   if(hue){
    desktopClearPlatformOrigin();
    if(!configuration?.homeyConnection&&!sharedPanelEditor){
     adoptStudioState(result);configuration=result.configuration;view='panels';render();
    }
    if(typeof refreshSharedPanelIndex==='function')void refreshSharedPanelIndex('desktop',true);
    const panel=result.state.panels.find(item=>item.id===candidate.id);
    modal(panel.name,'Philips Hue · '+candidate.address,
     `<p role="status">${studioT("Paneel gekoppeld.")}</p>`,
     `<button class="primary" data-action="close">${studioT("Close")}</button>`);
    return;
   }
   adoptStudioState(result);configuration=result.configuration;$('#modal').close();view='panels';render();
   const applied=configuration.panels.find(panel=>panel.id===candidate.id)?.hasApplied;
   toast(result.starterError?studioT('Ontwerp opgeslagen. Plaatsen mislukt: ⟦0⟧',{0:studioError(result.starterError)}):
    studioT(applied?'Paneel gekoppeld.':'Panel paired. You can now deploy a design.'));
  }catch(error){
   if(hue&&desktopReturnToPlatforms()){
    $('#desktop-pair-result').textContent=studioError(error.message);
   }else{
    label.textContent=studioError(error.message);
    button.disabled=!hue&&!$('#desktop-takeover-consent')?.checked;
   }
  }finally{desktopPairBusy=false;}return;
 }
 if(!['desktop-search','desktop-inspect','desktop-pair-back','desktop-usb-open','desktop-usb-backup','desktop-usb-install'].includes(action))return;
 event.stopImmediatePropagation();
 try{
  if(action==='desktop-search')await desktopStartSearch();
  if(action==='desktop-inspect'){
   const label=$('#desktop-inspect-result');button.disabled=true;label.textContent=studioT("Checking panel…");
   try{const candidate=await api('POST','/desktop/inspect',{address:$('#desktop-panel-ip').value.trim()});if(!label.isConnected||!$('#modal').open)return;clearTimeout(desktopScanTimer);desktopScanId='';let index=desktopCandidates.findIndex(p=>p.id===candidate.id);if(index<0){index=desktopCandidates.length;desktopCandidates.push(candidate);}else desktopCandidates[index]=candidate;desktopShowCandidate(index);}finally{button.disabled=false;}
  }
  if(action==='desktop-pair-back'){await StudioUsb.disconnect();await openDesktopPairing();}
  if(action==='desktop-usb-open')desktopUsbDialog();
  if(action==='desktop-usb-backup'){button.disabled=true;try{await StudioUsb.connect();$('[data-action="desktop-usb-install"]').disabled=false;}finally{button.disabled=false;}}
  if(action==='desktop-usb-install'){button.disabled=true;const result=await StudioUsb.install();if(!result?.success)button.disabled=false;}
 }catch(error){const label=$('#desktop-usb-progress')||$('#desktop-inspect-result');if(label)label.textContent=studioError(error.message);else toast(studioError(error.message));if(action!=='desktop-usb-install')button.disabled=false;}
},true);

firmwareConfigurationView=function(){return `<div class="configuration-section-heading"><h2>${studioT("Firmware")}</h2><p>${studioT("Een nieuw Button+-paneel met leveranciersfirmware kun je via USB voorbereiden.")}</p></div>`+configurationCard('↥',studioT("USB installation"),studioT("For supported Button+ V2 panels."),`<p>${studioT("Studio verifies a full backup before asking to install.")}</p><button data-action="desktop-usb-open">${studioT("Open USB setup…")}</button><p class="configuration-hint">${studioT("Use Firmware settings to update connected panels.")}</p>`);};

const desktopAvailabilityView=panelAvailabilityView;
panelAvailabilityView=function(){
 if(configuration?.homeyConnection)return desktopAvailabilityView();
 const absent=state.panels.filter(p=>!p.demo&&(panelPresence(p.id).missing||panelPresence(p.id).available===false));
 return absent.length?`<div class="panel-availability">${absent.map(p=>`<section class="panel-not-found"><strong>${esc(p.name)} · ${studioT(panelPresence(p.id).missing?"Not paired locally":"Panel offline")}</strong><p>${studioT("Check the network. For a Homey panel, choose Connect to Homey.")}</p>${panelPresence(p.id).missing?`<button class="danger" data-action="remove-missing-panel" data-value="${esc(p.id)}">${studioT("Remove locally")}</button>`:panelReconnectButton(p.id)}</section>`).join('')}</div>`:'';
};

let desktopHueState,desktopHueCheck;

/** Adds a Desktop-only service without registering Hue as a panel owner. */
function desktopHueShortcut(sidebar){
 const nav=sidebar.querySelector('.controller-shortcuts');
 if(!nav||nav.querySelector('#hue-status'))return;
 nav.insertAdjacentHTML('beforeend',`<button type="button" class="nav controller-shortcut" data-action="desktop-hue-manage">
  <span class="controller-shortcut-name">Philips Hue</span>
  <img src="philips-hue.svg" alt="" width="20" height="20">
  <strong aria-hidden="true">Philips Hue</strong>
  <small id="hue-status">${esc(controllerConnectionStatus(desktopHueState||{}))}</small>
 </button>`);
 if(!desktopHueState)void desktopCheckHue().catch(()=>{});
}

/** Updates the current sidebar even if the initiating dialog has already closed. */
function desktopSetHueState(status){
 desktopHueState={linked:status.linked,connected:status.connected===true};
 const label=$('#hue-status');
 if(label)label.textContent=controllerConnectionStatus(desktopHueState);
 return status;
}

/** Shares a live check between startup, the sidebar and the connection dialog. */
function desktopCheckHue(){
 desktopHueCheck??=api('GET','/desktop/hue').then(desktopSetHueState,error=>{
  desktopSetHueState({linked:desktopHueState?.linked});
  throw error;
 }).finally(()=>{desktopHueCheck=null;});
 return desktopHueCheck;
}

studioPoll(()=>{
 if(desktopHueState?.linked&&!$('#modal').open)void desktopCheckHue().catch(()=>{});
},60000);

/** Opens Bridge settings and searches only when this computer has no saved registration. */
async function desktopHueDialog(action){
 const forget=action==='desktop-hue-forget';
 const back=action==='desktop-hue-manage'?'close':'desktop-pair-back';
 modal('Philips Hue Bridge','',desktopConnectionNotice('hue-progress',studioT("Checking Hue Bridge…")));
 const progress=$('#hue-progress');
 let status,message='';
 try{
  status=forget?desktopSetHueState(await api('POST','/desktop/hue/disconnect')):await desktopCheckHue();
 }catch(error){message=studioError(error.message);}
 if(!progress.isConnected||!$('#modal').open)return;
 if(!status||status.linked)return desktopHueStatus(status,message,action==='desktop-hue-manage');
 if(forget)return modal('Philips Hue Bridge','',`<p role="status">${studioT("Disconnected")}</p>`,
  `<button data-action="close">${studioT("Close")}</button>`);
 modal('Philips Hue Bridge',studioT("The panel connection stays unchanged."),`
  <div class="connection-setup">
  ${desktopConnectionGuide("Connect your computer and Hue Bridge to the same local network.",
   "Select your Bridge and press its button when the blue rings appear. To return later, choose Philips Hue in the Studio sidebar.")}
  <div class="hue-setup">
   <div>
    <div id="hue-found" role="status"></div>
    <label class="field"><span>${studioT("Hue Bridge IP address")}</span>
     <input id="hue-address" autocomplete="off" inputmode="decimal" placeholder="192.168.1.50"></label>
    <button data-action="desktop-hue-search">${studioT("Scan again")}</button>
   </div>
   <div class="hue-art" aria-hidden="true"><img src="philips-hue.svg" alt=""><div class="hue-device unselected"><img id="hue-model" src="hue-bridge.jpg" alt=""><span class="hue-pulse"></span></div></div>
  </div>
  </div>`,
  `${desktopConnectionNotice('hue-message')}<button data-action="${back}" data-platform-back>${studioT("Back")}</button>
   <button class="primary" data-action="desktop-hue-retry" hidden>${studioT("Try again")}</button>`);
 await desktopSearchHue();
}

/** Continues with the original panel without a second code field or inventory request. */
function desktopHuePanel(status){
 const {candidate,index}=desktopPlatformOrigin;
 if(desktopCandidates[index]!==candidate)return toast(studioError('Panel identity changed. Scan again.'));
 modal('Philips Hue','',
  desktopConnectionNotice('hue-result',studioT("Connected")+' · '+status.address,'success')+`<strong>${esc(candidate.name)}</strong> · ${esc(candidate.address)}<p id="desktop-pair-result" role="status"></p>`,
  `<button class="primary" data-hue-starter data-desktop-pair="${index}">${studioT("Verder")}</button>`);
}

/** Shows registration status or a recoverable failure without exposing the credential. */
function desktopHueStatus(status,message,manage=false){
 if(status?.connected&&!manage){
  if(desktopPlatformOrigin)return desktopHuePanel(status);
  return modal('Philips Hue Bridge','',
    desktopConnectionNotice('hue-result',studioT("Connected")+' · '+status.address,'success'),
   `<button class="primary" data-action="desktop-hue-continue">${studioT("Verder")}</button>`);
 }
 const linked=status?.linked;
 const detail=linked?status.address+' · '+studioT(status.connected?"Connected":"Check the Hue Bridge address and local network, then try again."):message;
 const body=desktopConnectionNotice('hue-result',detail,status?.connected?'success':'error')+
  (linked&&manage?`<p>${studioT("Forgetting removes the key from this computer only.")}</p>`:'');
 modal('Philips Hue Bridge',studioT("The panel connection stays unchanged."),body,
  `${manage?'':'<button data-action="desktop-pair-back" data-platform-back>'+studioT("Back")+'</button>'}
   ${linked&&manage?`<button data-action="desktop-hue-forget">${studioT("Forget Bridge")}</button>`:''}
   <button class="primary" data-action="${status?.connected?'desktop-hue-continue':manage?'desktop-hue-manage':'desktop-hue'}">${studioT(status?.connected?"Add panel":linked?"Check connection":"Try again")}</button>`);
}

/** Matches the manual address and the list without choosing between different Bridges. */
function desktopHueSelection(bridges,typed,previous){
 if(typed)return typed;
 if(bridges.length===1)return bridges[0].address;
 return bridges.find(bridge=>bridge.address===previous)?.address||'';
}

/** Refreshes the list without replacing the input or overwriting typing during a scan. */
async function desktopSearchHue(){
 const input=$('#hue-address'),found=$('#hue-found'),search=$('[data-action="desktop-hue-search"]');
 const model=$('#hue-model');
 if(!input||search.disabled)return;
 desktopStopHueWait();
 search.disabled=true;
 const output=$('#hue-message');
 desktopConnectionFeedback(output,studioT("Searching for Hue Bridges…"));
 found.textContent='';
 const previous=input.dataset.selected;
 if(previous===input.value)input.value='';
 delete input.dataset.selected;
 input.oninput=null;
 let bridges=[],failed=false;
 try{bridges=await api('GET','/desktop/hue/discover');}catch{failed=true;}
 if(!input.isConnected||!$('#modal').open)return;
 search.disabled=false;
 let select;
 if(bridges.length){
  select=document.createElement('select');
  select.setAttribute('aria-label',studioT("Choose a Hue Bridge…"));
  select.add(new Option(studioT("Choose a Hue Bridge…"),''));
  const labels=bridges.map(bridge=>{
   const type=bridge.pro?'Hue Bridge Pro':'Hue Bridge';
   return bridge.name===type?type:bridge.name+' · '+type;
  });
  labels.forEach((label,index)=>{
   const {address}=bridges[index];
   const duplicate=labels.indexOf(label)!==labels.lastIndexOf(label);
   select.add(new Option(duplicate?address+' · '+label:label,address));
  });
  found.replaceChildren(select);
  select.onchange=()=>{input.value=select.value;input.oninput();};
 }
 desktopConnectionFeedback(output,'');
 input.oninput=()=>{
  const address=input.value.trim(),match=bridges.find(bridge=>bridge.address===address);
  input.dataset.selected=match?.address||'';
  if(select)select.value=input.dataset.selected;
  model.parentElement.classList.toggle('unselected',!address);
  const image=match?.pro?'hue-bridge-pro.jpg':'hue-bridge.jpg';
  if(model.getAttribute('src')!==image)model.src=image;
  desktopWaitForHue(input);
 };
 const chosen=desktopHueSelection(bridges,input.value.trim(),previous);
 if(!input.value.trim())input.value=chosen;
 input.oninput();
 if(!bridges.length&&!input.value.trim())desktopConnectionFeedback(output,
  studioT(failed?"Search failed. Scan again or enter an IP address.":"No Hue Bridge found. Check its power and network, then scan again or enter its IP address."),'error');
}

let desktopHueWait,desktopHueRequest;

/** Invalidates old replies and cancels scheduled requests on navigation, rescan or a new selection. */
function desktopStopHueWait(){
 if(!desktopHueWait)return;
 clearTimeout(desktopHueWait.timer);
 desktopHueWait.dialog.removeEventListener('close',desktopStopHueWait);
 desktopHueWait=null;
 $('.hue-device')?.classList.remove('waiting');
 const retry=$('[data-action="desktop-hue-retry"]');
 if(retry)retry.hidden=true;
}

/** Polls the selected Bridge sequentially while it explicitly reports that the button is still pending. */
function desktopWaitForHue(input){
 desktopStopHueWait();
 const address=input.value.trim(),output=$('#hue-message'),dialog=$('#modal');
 output.textContent='';
 if(!address)return;
 if(!/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(address)){
  desktopConnectionFeedback(output,studioT("Enter a private IPv4 address, for example 192.168.1.50."),'error');
  return;
 }
 const current=desktopHueWait={dialog,remindAt:Date.now()+20000};
 dialog.addEventListener('close',desktopStopHueWait);
 const retry=$('[data-action="desktop-hue-retry"]');
 const device=$('.hue-device');
 /** Checks that the dialog still targets this exact selection after an asynchronous step. */
 const active=()=>desktopHueWait===current&&input.isConnected&&dialog.open&&input.value.trim()===address;
 /** Sends one attempt and reschedules only after Hue error 101, never after an ambiguous failure. */
 async function poll(){
  if(!active())return;
  try{
   if(desktopHueRequest){
    const previous=await desktopHueRequest;
    if(!active())return;
    if(previous.linked){
     desktopStopHueWait();
     return desktopHueStatus(previous);
    }
   }
   desktopHueRequest=api('POST','/desktop/hue/link',{address}).then(result=>result.linked?desktopSetHueState(result):result).finally(()=>{desktopHueRequest=null;});
   const result=await desktopHueRequest;
   if(!active())return;
   if(result.linked){
    desktopStopHueWait();
    return desktopHueStatus(result);
   }
   if(!result.pressButton)throw new Error('Hue Bridge unavailable');
   if(Date.now()>=current.remindAt){
    desktopConnectionFeedback(output,studioT("Still waiting. Check that you selected the right Bridge, then press its physical button."));
    current.remindAt=Infinity;
   }
   current.timer=setTimeout(poll,2000);
  }catch(error){
   if(!active())return;
   device.classList.remove('waiting');
   const detail=error.originalMessage||error.message;
   const hint=detail==='Hue Bridge unavailable'?"Check the Hue Bridge address and local network, then try again.":
    detail==='Enter a private IPv4 address.'?"Enter a private IPv4 address, for example 192.168.1.50.":null;
   desktopConnectionFeedback(output,hint?studioT(hint):studioError(error.message),'error');
   retry.hidden=false;
  }
 }
 device.classList.add('waiting');
 desktopConnectionFeedback(output,studioT("Press the button on the Hue Bridge. Studio will connect automatically."));
 current.timer=setTimeout(poll,input.dataset.selected===address?0:1000);
}
