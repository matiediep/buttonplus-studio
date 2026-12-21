let pendingBackup=null,backupDownloadUrl=null;
function backupControls({designOnly=false,settingsDescription,importHint}={}){return configurationCard('⇄',studioT("Reservekopie en herstellen"),studioT("Bewaar je volledige Studio-inrichting en zet die later terug."),`<p>${studioT(settingsDescription??(designOnly?"Bevat paneelontwerpen, kleuren en eigen iconen.":"Bevat schermen, knopmodules, kleurenpalet, paneelinstellingen en app-instellingen, inclusief eventuele MQTT-wachtwoorden."))}</p><div class="backup-actions"><button class="primary" data-action="export-designs">${studioT("Reservekopie downloaden")}</button><button data-action="choose-backup">${studioT("Reservekopie importeren")}</button><button data-action="export-before-import">${studioT("Vorige reservekopie downloaden")}</button></div><p class="configuration-hint">${studioT("De vorige reservekopie is van vóór de laatste import of de overgang naar zelfstandige pagina’s.")}</p><input id="backup-file" type="file" accept="application/json,.json" hidden><p class="configuration-hint">${studioT(importHint??"Bestandsformaat 1. Ook oudere ontwerpenexports kunnen worden ingelezen. Importeren zet ontwerpen klaar als concept; versturen naar een paneel doe je daarna zelf.")}</p>`)}
function studioManagementView({before='',after='',settingsDescription,importHint}={}){
 return `<div class="configuration-section-heading"><h2>${studioT("Beheer")}</h2><p>${studioT("Diagnostiek en een reservekopie van je ontwerpen.")}</p></div>`+
  before+diagnosticsCards()+backupControls({settingsDescription,importHint})+after;
}
function backupFirmwareSummary(summary){
 const checks=summary.firmwareChecks||[];
 return (checks.length?`<p><strong>${studioT("Paneelfirmware gecontroleerd")}</strong></p><ul>${checks.map(({name,current,required})=>
  `<li>${esc(name)} · ${studioT("Geïnstalleerd ⟦0⟧ · vereist ⟦1⟧ of nieuwer",{0:esc(current),1:esc(required)})}</li>`).join('')}</ul>`:'')+
  (summary.firmwareUnrecorded?`<p class="configuration-hint">${studioT("Voor sommige panelen staat geen firmwareversie in deze back-up. Studio controleert de ondersteuning bij het plaatsen.")}</p>`:'');
}
async function backupAction(action,value){
 switch(action){
 case'export-designs':case'export-before-import':{
  try{if(action==='export-designs')await queueSave();const download=await api('POST','/studio/backup/export',{previous:action==='export-before-import'});backupDownloadUrl=new URL('backup-download.html',location.href);backupDownloadUrl.searchParams.set('lang',studioLanguage);backupDownloadUrl.hash=download.token;modal(studioT("Reservekopie gereed"),studioT("De download opent buiten het configuratievenster van Homey."),`<p><strong>${esc(download.filename)}</strong></p><p>${studioT("Bevat ook eventuele MQTT-wachtwoorden. Bewaar dit bestand op een eigen plek.")}</p>`,`<button data-action="close">${studioT("Sluiten")}</button><button class="primary" data-action="open-backup-download">${studioT("Open downloadvenster")}</button>`);}catch(e){toast(e.message)}return true;
 }
 case'open-backup-download':if(backupDownloadUrl){if(typeof homeyBridge.openURL==='function')homeyBridge.openURL(backupDownloadUrl.href);else window.open(backupDownloadUrl.href,'_blank','noopener');}return true;
 case'choose-backup':$('#backup-file').click();return true;
 case'import-backup':{
  const button=$('[data-action="import-backup"]');button.disabled=true;button.textContent=studioT("Importeren…");
  try{clearTimeout(saveTimer);await savePromise;const result=await api('POST','/studio/backup/import',{backup:pendingBackup});adoptStudioState(result);if(result.customIcons)IconLibrary.setCustom(result.customIcons);configuration=result.configuration;paletteDraft=null;pendingBackup=null;if(!state.panels.some(p=>p.id===panelId))panelId=state.panels[0]?.id||'';pageId=panel()?.pages[0]?.id;editor=null;$('#modal').close();settingsOverview=false;configurationSection='manage';view='configuration';render();modal(studioT("Reservekopie geïmporteerd"),studioT("Je inrichting staat klaar als concept."),`<p>${studioT("Controleer je ontwerpen en verstuur daarna de gewenste panelen. De vorige Studio-inrichting is automatisch bewaard.")}</p>`,`<button data-action="export-before-import">${studioT("Reservekopie van vóór import downloaden")}</button><button class="primary" data-action="close">${studioT("Gereed")}</button>`);}catch(e){button.disabled=false;button.textContent=studioT("Reservekopie importeren");toast(e.message)}return true;
 }
 default:return false;
 }
}
document.addEventListener('change',async e=>{
 if(e.target.id!=='backup-file'||!e.target.files[0])return;const file=e.target.files[0];e.target.value='';
 if(file.size>1000000){toast(studioT("Gebruik een reservekopie van maximaal 1 MB."));return}
 try{let parsed;try{parsed=JSON.parse(await file.text())}catch(error){throw new Error(studioT("Het bestand bevat geen geldige JSON. Kies een Studio-reservekopie."))}
  if(typeof DesignAdvice!=='undefined')DesignAdvice.preview(parsed);
  await queueSave();const summary=await api('POST','/studio/backup/preview',{backup:parsed});pendingBackup=parsed;
  modal(studioT("Reservekopie controleren"),file.name,`<div class="sim-banner"><strong>${summary.legacy?studioT("Oude ontwerpenexport"):(studioT("Bestandsformaat") + " ")+summary.formatVersion}</strong> · ${studioT("Appversie ⟦1⟧⟦2⟧", {1: esc(summary.appVersion), 2: summary.exportedAt?`<br>${studioT("Gemaakt op ⟦0⟧", {0: esc(new Date(summary.exportedAt).toLocaleString(studioLanguage))})}`:''})}</div><dl class="connection-details"><div><dt>${studioT("Hoofdschermen")}</dt><dd>${summary.screens}</dd></div><div><dt>${studioT("Knopschermen")}</dt><dd>${summary.modules}</dd></div><div><dt>${studioT("Kleuren")}</dt><dd>${summary.colors}</dd></div><div><dt>${studioT("Panelen")}</dt><dd>${summary.panels.map(esc).join(', ')||studioT("Geen")}</dd></div><div><dt>${studioT("App-instellingen")}</dt><dd>${summary.includesAppSettings?studioT("Worden teruggezet"):studioT("Huidige instellingen blijven behouden")}</dd></div></dl>${backupFirmwareSummary(summary)}<p>${studioT("De ontwerpen en instellingen uit dit bestand vervangen je huidige inrichting. De vorige inrichting wordt eerst als reservekopie bewaard.")}</p><p class="configuration-hint">${studioT(catalog.nativeHomeAssistant?"Paneelkoppelingen blijven actief. Panelen ontvangen wijzigingen zodra je het ontwerp plaatst.⟦8⟧":"De beheerde Homey-verbinding blijft actueel. Panelen ontvangen pas wijzigingen wanneer je ze zelf verstuurt.⟦8⟧", {8: summary.preservedPanels.length?(" " + studioT("Later toegevoegde panelen blijven behouden.")):''})}</p>`,`<button data-action="close">${studioT("Annuleren")}</button><button class="primary" data-action="import-backup">${studioT("Reservekopie importeren")}</button>`);
 }catch(error){pendingBackup=null;toast(error.message)}
});
