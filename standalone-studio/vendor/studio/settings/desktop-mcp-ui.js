'use strict';

let requestedMcpPreview = 0;
let mcpPreviewId = null;
let adoptingMcpDraft = false;
const mcpCopy = {
  nl:{title:'Schermconcept uit chat', apply:'Overnemen in Studio', close:'Sluiten',
    hint:'Na overnemen staat dit ontwerp klaar in Studio. Je plaatst het zelf op het paneel.',
    pending:'MCP-concept bewaard. Open de preview via het MCP-menu.',
    empty:'Er is geen schermconcept uit chat.', saved:'Schermconcept overgenomen. Klaar om te plaatsen.',
    busy:'Bewaar of sluit eerst je huidige Studio-bewerking.'},
  fr:{title:'Brouillon d’écran du chat', apply:'Reprendre dans Studio', close:'Fermer',
    hint:'Après validation, le projet est prêt dans Studio. Vous le déployez sur le panneau.',
    pending:'Brouillon MCP enregistré. Ouvrez son aperçu depuis le menu MCP.',
    empty:'Aucun brouillon d’écran du chat.', saved:'Brouillon repris. Prêt à être déployé.',
    busy:'Enregistrez ou fermez d’abord la modification en cours dans Studio.'},
  de:{title:'Bildschirmentwurf aus dem Chat', apply:'In Studio übernehmen', close:'Schließen',
    hint:'Nach der Übernahme ist der Entwurf in Studio verfügbar. Du kannst ihn auf das Panel übertragen.',
    pending:'MCP-Entwurf gespeichert. Öffne die Vorschau über das MCP-Menü.',
    empty:'Es gibt keinen Bildschirmentwurf aus dem Chat.', saved:'Entwurf übernommen. Er kann auf das Panel übertragen werden.',
    busy:'Speichere oder schließe zuerst die aktuelle Bearbeitung in Studio.'},
  es:{title:'Borrador de pantalla del chat', apply:'Incorporar a Studio', close:'Cerrar',
    hint:'El diseño quedará disponible en Studio. Puedes enviarlo al panel cuando quieras.',
    pending:'Borrador de MCP guardado. Abre la vista previa desde el menú MCP.',
    empty:'No hay ningún borrador de pantalla del chat.', saved:'Borrador incorporado. Ya puedes enviarlo al panel.',
    busy:'Guarda o cierra primero la edición actual en Studio.'},
  en:{title:'Screen draft from chat', apply:'Adopt in Studio', close:'Close',
    hint:'After adopting, the design is ready in Studio. You place it on the panel manually.',
    pending:'MCP draft saved. Open its preview from the MCP menu.',
    empty:'There is no screen draft from chat.', saved:'Screen draft adopted. Ready to place.',
    busy:'Save or close your current Studio edit first.'},
};
const mcpText = () => mcpCopy[document.documentElement.lang.split('-')[0]] || mcpCopy.en;

window.desktopStudio.onMcpPreview(async id=>{
  const request = ++requestedMcpPreview;
  const t = mcpText();
  const dialog = $('#modal');
  const available = ()=>homeyReady && !adoptingMcpDraft &&
    (!document.querySelector('dialog[open]') || (dialog.open && mcpPreviewId && document.querySelectorAll('dialog[open]').length===1));
  if (!available()) return toast(t.pending);
  try {
    const draft = await window.desktopStudio.mcpDraft(id);
    if (request!==requestedMcpPreview) return;
    if (!available()) return toast(t.pending);
    if (!draft) return toast(t.empty);
    const target = state.panels.find(item=>item.id===draft.panelId);
    const preview = screenHTML(draft.screen,ColorPalette.fieldColor(state,target,'mainColor','#ffd35f'));
    modal(t.title,`${draft.panelName} · ${draft.pageName}`,
      `<div class="device mcp-draft-preview">${preview}</div><p>${esc(t.hint)}</p>`,
      `<button data-action="close">${esc(t.close)}</button><button class="primary" id="mcp-adopt">${esc(t.apply)}</button>`);
    mcpPreviewId=draft.id;
    $('#mcp-adopt').addEventListener('click',async ()=>{
      if (adoptingMcpDraft || designRevision!==lastSavedRevision || editor) return toast(t.busy);
      const buttons=[...dialog.querySelectorAll('button')];
      buttons.forEach(button=>{button.disabled=true;});
      adoptingMcpDraft=true;
      try {
        const result=await window.desktopStudio.mcpAdopt({id:draft.id,revision:draft.revision});
        if (!result) throw new Error(t.empty);
        dialog.close();
        adoptHomey(result.data);
        panelId=result.panelId;
        pageId=result.pageId;
        view='config';
        render();
        mergePanelPublication(result.publication||[],designRevision);
        toast(t.saved);
      } catch (error) {
        toast(studioError(error.message));
      } finally {
        adoptingMcpDraft=false;
        buttons.forEach(button=>{button.disabled=false;});
      }
    });
  } catch (error) { toast(studioError(error.message)); }
});
$('#modal').addEventListener('close',()=>{if (!$('#modal').open) mcpPreviewId=null;});
$('#modal').addEventListener('cancel',event=>{
  if (!adoptingMcpDraft || event.target!==event.currentTarget) return;
  event.preventDefault();
  event.stopImmediatePropagation();
},true);

/** Start only an existing editor workflow. Keep credentials, files and destructive decisions in Studio. */
async function openMcpTask({task,panelId:target}){
  if(document.querySelector('dialog[open]'))return false;
  if(target){
    if(!state.panels.some(panel=>panel.id===target&&!panel.demo))return false;
    return configurationAction(task,target);
  }
  const section=['restore','export-designs'].includes(task)?'manage':task;
  if(!settingsGroups().some(([,entries])=>entries.some(([id])=>id===section)))return false;
  infoGuide='';
  view='configuration';
  selectSettingsSection(section);
  if(task==='restore'||task==='export-designs')return backupAction(task==='restore'?'choose-backup':task);
  return configurationSection===section;
}

/** Render the normal Studio simulator synchronously with a detached model and no live artwork owner. */
function mcpPanelMarkup(input){
  if(!homeyReady)return null;
  const previous={state,catalog,panelId,pageId,view,editor,panelDesign};
  try{
    ({state,catalog,panelId,pageId}=input);
    view='panels';
    editor=null;
    panelDesign={mode:'preview',slot:-1};
    return IconLibrary.withCustom(input.customIcons,()=>{
      const p=panel(),pg=p?.pages.find(item=>item.id===pageId);
      if(!pg)return null;
      const template=document.createElement('template');
      template.innerHTML=panelDesignPreview(p,pg,DevicePages.designTemplate(DevicePages.pageKind(state,pg)));
      const device=template.content.querySelector('[data-compose-canvas] > .device');
      if(!device||device.querySelector('[data-camera-preview],[data-stream-art],video,canvas,iframe,object,script,link,meta,form,embed,style'))
        return null;
      return device.outerHTML;
    });
  }finally{
    ({state,catalog,panelId,pageId,view,editor,panelDesign}=previous);
  }
}
