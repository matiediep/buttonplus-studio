'use strict';

const localStudioRequest=api;
let sharedPanelEditor, sharedPanelIndex, sharedPanelLoad, sharedPanelSwitching=false;
const sharedPanelPreviews=new WeakMap();
const sharedPanelReads=new WeakMap();
let sharedPanelPreviewQueue=Promise.resolve();

let sharedPanelPeerConnected=false,sharedPanelPeerConfigured=false;
let designConflictChoice;

function isDesignRevisionConflict(error){
 return error?.code==='CONFIGURATION_CONFLICT'||
  /^(?:Dit paneelontwerp|De configuratie) is elders gewijzigd\./.test(error?.originalMessage||error?.message||'');
}

function reportDesignRevisionConflict(error){
 if(!isDesignRevisionConflict(error))return false;
 if(!designConflictChoice){
  designConflictChoice={context:sharedPanelEditor,error};
  clearTimeout(saveTimer);
  if(editor)$('#modal').addEventListener('close',()=>void showDesignConflict(),{once:true});
  else void showDesignConflict();
 }
 return true;
}

async function latestConflictDesign(context){
 if(!context){
  const desktopHomey=typeof desktopStudio!=='undefined'&&Boolean(configuration?.homeyConnection);
  const latest=await localStudioRequest('GET',desktopHomey?'/desktop/homey/reload':'/studio/editor');
  if(latest?.syncRevision===undefined)throw new Error(studioT('Open eerst de nieuwste versie van het ontwerp.'));
  return {revision:latest.syncRevision,desktopHomey};
 }
 const value=await workspaceRequest(context.environment,'GET',context.target);
 if(value.offline)throw new Error(studioT('De opslagcontroller is niet bereikbaar.'));
 sharedPanelDesign(value.snapshot,context.target);
 return value.snapshot;
}

async function showDesignConflict(){
 const conflict=designConflictChoice;
 if(!conflict||editor)return;
 let dialog=$('#design-conflict');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='design-conflict';
  dialog.setAttribute('aria-labelledby','design-conflict-title');
  dialog.addEventListener('cancel',event=>event.preventDefault());
  document.body.append(dialog);
 }
 dialog.innerHTML=`<div class="modalhead"><h2 id="design-conflict-title">${studioT('Welke versie wil je behouden?')}</h2></div>
  <div class="modalbody">
   <p>${studioT(conflict.context?'Dit paneelontwerp is intussen elders opgeslagen.':'Deze Studio-configuratie is intussen elders opgeslagen.')}</p>
   <p>${studioT('De wijzigingen in de andere versie gaan verloren.')}</p>
   <p data-conflict-message role="status"></p>
  </div>
  <div class="modalfoot">
   <button type="button" class="primary" data-conflict-keep="saved" disabled>${studioT('Opgeslagen versie behouden')}</button>
   <button type="button" class="danger" data-conflict-keep="mine" disabled>${studioT('Overschrijven met mijn wijzigingen')}</button>
  </div>`;
 if(!dialog.open)dialog.showModal();
 const message=dialog.querySelector('[data-conflict-message]');
 const buttons=[...dialog.querySelectorAll('[data-conflict-keep]')];
 const enable=()=>buttons.forEach(button=>button.disabled=false);
 const load=async()=>{
  try{
   conflict.latest=await latestConflictDesign(conflict.context);
   message.textContent='';
  }catch(error){message.textContent=error.message;}
  finally{enable();}
 };
 for(const button of buttons)button.onclick=async()=>{
  buttons.forEach(item=>item.disabled=true);
  if(!conflict.latest){await load();return;}
  try{
   await savePromise.catch(()=>{});
   const latest=await latestConflictDesign(conflict.context);
   if(latest.revision!==conflict.latest.revision){
    conflict.latest=latest;
    message.textContent=studioT('Er is opnieuw een versie opgeslagen. Kies nogmaals welke versie je wilt behouden.');
    return;
   }
   await finishDesignConflict(conflict,button.dataset.conflictKeep==='mine',latest);
   designConflictChoice=null;
   dialog.close();
  }catch(error){
   message.textContent=error.message;
   if(isDesignRevisionConflict(error)){
    conflict.latest=null;
    await load();
    if(conflict.latest)message.textContent=studioT('Er is opnieuw een versie opgeslagen. Kies nogmaals welke versie je wilt behouden.');
   }
  }finally{enable();}
 };
 await load();
}

async function finishDesignConflict(conflict,keepMine,latest){
 const context=conflict.context;
 if(!context){
  const resolution={expectedRevision:latest.revision,...(keepMine?{state:structuredClone(state)}:{})};
  if(latest.desktopHomey)await localStudioRequest('POST','/desktop/homey/resolve-conflict',resolution);
  else if(keepMine)await localStudioRequest('POST','/studio/state',resolution);
  editor=null;
  $('#modal').close();
  await boot();
 }else{
  let chosen=latest;
  if(keepMine){
   const result=await workspaceRequest(context.environment,'POST',context.target,{
    expectedOwner:latest.owner,expectedRevision:latest.revision,state:sharedDesignBody(context.snapshot,state),
   });
   chosen=result.snapshot;
   sharedPanelDesign(chosen,context.target);
  }else if(context.environment==='desktop'){
   await localStudioRequest('POST','/desktop/panel-workspace/discard',{
    ...context.target,controller:context.target.controller,panelId:context.target.id,
    expectedOwner:latest.owner,expectedRevision:latest.revision,
   });
  }
  localWorkspaceValue(context.key,null);
  updateSharedPanelMetadata(context,chosen);
  controllerRevision=chosen.revision;
  state=structuredClone(chosen.state);
  lastSavedRevision=designRevision;
  if(!panel()?.pages.some(page=>page.id===pageId))pageId=DevicePages.startPage(panel(),state)?.id||panel().pages[0].id;
  IconLibrary.setCustom(chosen.customIcons||[]);
  editor=null;
  $('#modal').close();
  render();
 }
 toast(studioT(keepMine?'Jouw versie is opgeslagen.':'De opgeslagen versie is geladen.'));
}

function sharedPanelSaveControl(){
 if(!sharedPanelEditor)return '';
 const place=typeof sharedPanelPlacementControl==='function'?sharedPanelPlacementControl(sharedPanelEditor):'';
 return `<div class="panel-send"><button type="button" class="primary" data-action="save-panel-draft" ${savingPanelDraft?'disabled':''}>${studioT('Opslaan')}</button>${place}${panelHardwareButton(panel())}</div>`;
}

function workspaceEnvironment(){
 if(location.protocol==='file:')return 'desktop';
 return catalog.nativeHomeAssistant?'home-assistant':'homey';
}

function localWorkspaceValue(key,value){
 try{
  if(value===undefined)return JSON.parse(localStorage.getItem(key));
  if(value===null)localStorage.removeItem(key);
  else localStorage.setItem(key,JSON.stringify(value));
 }catch{return undefined;}
}

function workspaceIndexRequest(environment){
 if(environment==='desktop')return localStudioRequest('GET','/desktop/panel-workspaces');
 if(environment==='home-assistant')return localStudioRequest('GET','/studio/controller/peer-workspaces');
 return localStudioRequest('POST','/studio/controller/peer-workspaces',{method:'GET',payload:{}});
}

async function workspaceRequest(environment,method,target,body={}){
 const payload={...body,panelId:target.id,peerId:target.peerId};
 if(environment==='desktop'){
  return localStudioRequest(method,'/desktop/panel-workspace',{...payload,controller:target.controller});
 }
 const cache='buttonplus-studio/panel/'+encodeURIComponent(target.peerId)+'/'+target.id;
 const cached=method==='GET'?localWorkspaceValue(cache):null;
 if(cached?.revision)payload.knownRevision=cached.revision;
 try{
  const snapshot=environment==='home-assistant'
   ?await localStudioRequest(method,'/studio/controller/peer-workspace',payload)
   :await localStudioRequest('POST','/studio/controller/peer-workspaces',{method,payload});
  if(snapshot?.owner?.id!==target.peerId||snapshot.panelId!==target.id)
   throw new Error(studioT('Het ontwerp van dit paneel kon niet worden geopend.'));
  if(snapshot.unchanged){
   if(snapshot.revision!==cached?.revision||!cached?.state)
    throw new Error(studioT('Het ontwerp van dit paneel kon niet worden geopend.'));
   return {snapshot:cached};
  }
  localWorkspaceValue(cache,snapshot);
  return {snapshot};
 }catch(error){
  if(cached?.state)return {snapshot:cached,offline:true};
  throw error;
 }
}

function readSharedPanel(environment,target){
 if(!sharedPanelReads.has(target)){
  const pending=workspaceRequest(environment,'GET',target).finally(()=>sharedPanelReads.delete(target));
  sharedPanelReads.set(target,pending);
 }
 return sharedPanelReads.get(target);
}

function sharedPanelDesign(snapshot,target){
 const panel=snapshot?.state?.panels?.find(item=>item.id===snapshot.panelId&&item.pages?.length);
 if(snapshot?.owner?.kind!==target.controller||!panel)
  throw new Error(studioT('Het ontwerp van dit paneel kon niet worden geopend.'));
 return panel;
}

function sharedPanelPreviewHTML(snapshot,target){
 const panel=sharedPanelDesign(snapshot,target);
 const local={state,panelId,configuration,catalog};
 state=snapshot.state;
 panelId=panel.id;
 configuration={...configuration,brokers:[],panels:[{...snapshot.panelStatus,id:panel.id}]};
 catalog={devices:[],flows:[],zones:[],homey:false,complete:true};
 try{
  return IconLibrary.withCustom(snapshot.customIcons||[],()=>{
   const page=DevicePages.startPage(panel,state)||panel.pages[0];
   return deviceHTML(panel,page,true);
  });
 }finally{({state,panelId,configuration,catalog}=local);}
}

function sharedPanelPreview(panel,index,environment){
 if(!sharedPanelPreviews.has(panel)){
  const preview={html:''};
  sharedPanelPreviews.set(panel,preview);
  sharedPanelPreviewQueue=sharedPanelPreviewQueue.then(async()=>{
   if(view!=='panels'||sharedPanelIndex?.[index]!==panel)return;
   const {snapshot}=await readSharedPanel(environment,panel);
   if(view!=='panels'||sharedPanelIndex?.[index]!==panel)return;
   preview.html=sharedPanelPreviewHTML(snapshot,panel);
   const hero=$(`[data-shared-panel-preview="${index}"]`);
   if(hero){
    hero.innerHTML=preview.html;
    hero.hidden=false;
   }
  }).catch(()=>{});
 }
 const {html}=sharedPanelPreviews.get(panel);
 return `<div class="panelhero" data-shared-panel-preview="${index}"${html?'':' hidden'}>${html}</div>`;
}

function refreshSharedPanelIndex(environment=workspaceEnvironment(),afterPending=false){
 if(sharedPanelEditor)return Promise.resolve();
 if(sharedPanelLoad)return afterPending?sharedPanelLoad.then(()=>refreshSharedPanelIndex(environment)):sharedPanelLoad;
 sharedPanelLoad=workspaceIndexRequest(environment).then(result=>{
  const previous=controllerConnections['home-assistant'].details();
  sharedPanelPeerConnected=result?.connected===true;
  sharedPanelPeerConfigured=result?.configured===true;
  if(environment==='homey')updateControllerConnection('home-assistant',previous);
  const list=Array.isArray(result)?result:result?.panels||[];
  const panels=list.filter(item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&
   ['homey','home-assistant'].includes(item.controller));
  if(JSON.stringify(sharedPanelIndex)===JSON.stringify(panels))return;
  sharedPanelIndex=panels;
  if((view==='panels'||view==='info')&&!sharedPanelEditor)render();
 }).catch(()=>{
  const previous=controllerConnections['home-assistant'].details();
  sharedPanelPeerConnected=false;
  if(environment==='homey')updateControllerConnection('home-assistant',previous);
  sharedPanelIndex??=[];
 }).finally(()=>{sharedPanelLoad=null;});
 return sharedPanelLoad;
}

function sharedPanelCards(){
 if(sharedPanelEditor)return '';
 const environment=workspaceEnvironment();
 if(!sharedPanelIndex)void refreshSharedPanelIndex(environment);
 const localIds=new Set(state.panels.map(item=>item.id.replace(/^btn_/,'')));
 return (sharedPanelIndex||[]).map((panel,index)=>localIds.has(panel.id.replace(/^btn_/,''))?'':`
  <article class="panelcard"><div class="panelcardhead"><div><h2>${esc(panel.name)}</h2>
   <div class="panel-firmware-summary">${panel.controller==='homey'?'Homey':'Home Assistant'}</div></div></div>
   ${sharedPanelPreview(panel,index,environment)}
   <div class="panelcardfoot"><button type="button" class="primary open-panel" data-open-shared-panel="${index}">${studioT('Paneel bewerken')}</button></div>
  </article>`).join('');
}

function mountedSharedPanel(id){
 return !!sharedPanelIndex?.some(panel=>panel.id.replace(/^btn_/,'')===id.replace(/^btn_/,''));
}

function sharedPanelDraftKey(target,snapshot){
 return 'buttonplus-studio/panel-draft/'+snapshot.owner.kind+'/'+encodeURIComponent(snapshot.owner.id)+'/'+target.id;
}

function authorizeTemplateDevices(devices){
 const context=sharedPanelEditor;
 const environment=context?.environment;
 const homeAssistant=environment==='home-assistant';
 const desktopHomey=environment==='desktop'&&catalog.homey===true;
 const local=homeAssistant?'home-assistant':(environment==='homey'||desktopHomey)?'homey':null;
 if(!local||context.snapshot.owner.kind===local)return;
 const title=homeAssistant?'Home Assistant':'Homey';
 const sources=[...new Set(devices.flatMap(device=>[device.id,device.measured])
  .filter(source=>DisplayModel.templateSourceController(source)===title))];
 if(!sources.length)return;
 const payload={panelId:context.snapshot.panelId.replace(/^btn_/,''),peerId:context.target.peerId,sources};
 if(homeAssistant)return localStudioRequest('POST','/studio/controller/allow-template-devices',payload);
 if(desktopHomey)return localStudioRequest('POST','/desktop/allow-template-devices',payload);
 return localStudioRequest('POST','/studio/controller/peer-workspaces',{method:'ALLOW_TEMPLATE_DEVICES',payload});
}

function allowWorkspaceValueSource(source){
 const context=sharedPanelEditor;
 if(context?.environment!=='home-assistant'||context.snapshot.owner.kind!=='homey'||
    DisplayModel.sourceController(source)!=='Home Assistant')return;
 return localStudioRequest('POST','/studio/controller/allow-live-inputs',{
  panelId:context.snapshot.panelId.replace(/^btn_/,''),sources:[source],
 });
}

function sharedDesignBody(snapshot,design){
 const panels=design.panels.filter(item=>item.id===snapshot.panelId);
 const fields=['screens','modules','pageTemplates','backgroundAssets','palette','globalElements'];
 return {version:1,panels,...Object.fromEntries(fields.map(field=>[field,design[field]||[]]))};
}

function updateSharedPanelMetadata(context,snapshot,offline=false){
 context.snapshot=snapshot;
 context.configuration.panels=[{...snapshot.panelStatus,id:snapshot.panelId,available:!offline&&snapshot.panelStatus?.available}];
}

// Match the overview's local and shared panels, including the list behind a shared draft.
function designPanelChoices(){
 const local=sharedPanelEditor?.local.state.panels||state.panels;
 const byId=new Map();
 for(const target of [...local,...(sharedPanelIndex||[])]){
  const key=target.id.replace(/^btn_/,'');
  if(!byId.has(key))byId.set(key,target);
 }
 const current=panel();
 byId.set(current.id.replace(/^btn_/,''),current);
 return [...byId.values()];
}

/** Use the same controller, save and conflict handling as opening a panel card. */
async function switchDesignPanel(id){
 if(sharedPanelSwitching||panel().id===id||!designPanelChoices().some(p=>p.id===id))return;
 sharedPanelSwitching=true;
 try{
  if(sharedPanelEditor){
   await closeSharedPanel('panels');
   if(view!=='panels')return;
   if(!state.panels.some(p=>p.id===id))await refreshSharedPanelIndex();
   if(view!=='panels')return;
  }
  if(state.panels.some(p=>p.id===id))await openLocalDesignPanel(id);
  else{
   const target=sharedPanelIndex?.find(item=>item.id===id);
   if(target)await openSharedPanel(target,workspaceEnvironment());
   else toast(studioT('Het ontwerp van dit paneel kon niet worden geopend.'));
  }
 }catch(error){toast(studioError(error.message));}
 finally{sharedPanelSwitching=false;}
}

async function openSharedPanel(target,environment){
 if(designRevision!==lastSavedRevision)await queueSave();
 const {snapshot,offline,draft}=await readSharedPanel(environment,target);
 sharedPanelDesign(snapshot,target);
 const key=sharedPanelDraftKey(target,snapshot);
 let localDraft=draft;
 localDraft??=localWorkspaceValue(key);
 const draftMatches=localDraft?.expectedRevision===snapshot.revision;
 const context={environment,target,key,snapshot,configuration:{...configuration,brokers:[],panels:[]},local:{
  state,catalog,configuration,panelId,pageId,designRevision,lastSavedRevision,controllerRevision,
 }};
 sharedPanelEditor=context;
 updateSharedPanelMetadata(context,snapshot,offline);
 state=structuredClone(localDraft?.state||snapshot.state);
 configuration=context.configuration;
 catalog={...context.local.catalog,flows:[]};
 controllerRevision=snapshot.revision;
 IconLibrary.setCustom(snapshot.customIcons||[]);
 designRevision=localDraft?.state?1:0;
 lastSavedRevision=0;
 if(typeof panelDesign!=='undefined')panelDesign={mode:'edit',slot:-1};
 view='config';
 panelId=snapshot.panelId;
 pageId=DevicePages.startPage(panel(),state)?.id||panel().pages[0].id;
 editor=null;
 render();
 if(localDraft&&!draftMatches){
  reportDesignRevisionConflict(new Error('Dit paneelontwerp is elders gewijzigd.'));
 }else if(offline)toast(studioT('De opslagcontroller is niet bereikbaar. Je werkt met de lokale kopie.'));
}

async function closeSharedPanel(destination){
 if(!sharedPanelEditor)return;
 const {local}=sharedPanelEditor;
 try{if(designRevision!==lastSavedRevision)await queueSave();}
 catch(error){
  if(designConflictChoice)throw error;
  if(sharedPanelEditor.environment!=='desktop'&&!localWorkspaceValue(sharedPanelEditor.key))
   throw error;
 }
 sharedPanelEditor=null;
 sharedPanelIndex=null;
 ({state,catalog,configuration,panelId,pageId,designRevision,lastSavedRevision,controllerRevision}=local);
 editor=null;
 view=destination;
 await boot();
}

function sharedHomeyPreview(context,body){
 const route=context.environment==='desktop'?'/desktop/panel-preview':'/studio/controller/peer-preview';
 return localStudioRequest('POST',route,{...body,panelId:context.snapshot.panelId,peerId:context.target.peerId});
}

async function sharedHomeyPreviewValues(context,sources){
 const revision=context.previewRevision;
 const local=context.environment==='home-assistant'?
  sources.filter(source=>DisplayModel.templateSourceController(source)==='Home Assistant'):[];
 const remote=sources.filter(source=>!local.includes(source));
 const [remoteValues,localValues]=await Promise.all([
  remote.length?sharedHomeyPreview(context,{sources:remote}):null,
  local.length?localStudioRequest('POST','/studio/live/values',{sources:local}):null,
 ]);
 return {devices:[...(revision===context.previewRevision?remoteValues?.devices||[]:[]),...(localValues?.devices||[])]};
}

api=async function(method,route,body){
 const context=sharedPanelEditor;
 if(!context)return localStudioRequest(method,route,body);
 const {snapshot}=context;
 if(method==='POST'&&route==='/studio/state'){
  const draft={expectedOwner:snapshot.owner,expectedRevision:snapshot.revision,state:sharedDesignBody(snapshot,body.state)};
  localWorkspaceValue(context.key,draft);
  const {snapshot:updated}=await workspaceRequest(context.environment,method,context.target,draft);
  if(updated?.owner?.kind!==snapshot.owner.kind||updated.owner.id!==snapshot.owner.id||updated.panelId!==snapshot.panelId)
   throw new Error(studioT('Het ontwerp van dit paneel kon niet worden geopend.'));
  updateSharedPanelMetadata(context,updated);
  controllerRevision=updated.revision;
  localWorkspaceValue(context.key,null);
  return {saved:true,syncRevision:updated.revision,publication:context.configuration.panels};
 }
 if(method==='GET'&&route==='/studio/editor')
  return {state,configuration,catalog,syncRevision:snapshot.revision,customIcons:snapshot.customIcons||[]};
 if(method==='GET'&&route==='/studio/configuration')return context.configuration;
 if(method==='GET'&&['/studio/status','/studio/revision'].includes(route))return {syncRevision:snapshot.revision};
 if(method==='GET'&&route==='/studio/editor/catalogue'){
  const localCatalogue=await localStudioRequest(method,route,body);
  return {...localCatalogue,flows:[]};
 }
 if(method==='GET'&&route==='/studio/live')return catalog;
 if(method==='POST'&&snapshot.owner.kind==='homey'&&['home-assistant','desktop'].includes(context.environment)){
  if(route==='/studio/live/values')return sharedHomeyPreviewValues(context,body.sources);
  if(route==='/studio/preview/action'){
   const result=await sharedHomeyPreview(context,{action:body.action});
   context.previewRevision=(context.previewRevision||0)+1;
   if(sharedPanelEditor!==context)return {};
   const source=result.deviceId&&result.capabilityId?result.deviceId+'|'+result.capabilityId:null;
   if(source&&!capabilityFor({source}))await refreshControllerValues([source]).catch(()=>{});
   return result;
  }
 }
 if(method==='POST'&&['/studio/live/values','/studio/mqtt/preview'].includes(route))return {devices:[]};
 throw new Error(studioT('Deze bewerking is alleen beschikbaar bij de opslagcontroller.'));
};

document.addEventListener('click',async event=>{
 const button=event.target.closest('button');
 if(!button)return;
 const index=button.dataset.openSharedPanel;
 const navigation=button.dataset.action==='nav'&&button.dataset.value!=='library';
 const connections=button.dataset.action==='controller-connection';
 if(navigation&&button.dataset.value==='panels'&&!sharedPanelEditor)sharedPanelIndex=null;
 if(index===undefined&&!(sharedPanelEditor&&(navigation||connections)))return;
 event.preventDefault();
 event.stopImmediatePropagation();
 if(sharedPanelSwitching)return;
 sharedPanelSwitching=true;
 button.disabled=true;
 try{
  if(index!==undefined)await openSharedPanel(sharedPanelIndex[Number(index)],workspaceEnvironment());
  else if(connections){
   await closeSharedPanel('configuration');
   navigateControllerConnection(button.dataset.value);
  }else await closeSharedPanel(button.dataset.value);
 }catch(error){toast(error.message);}
 finally{sharedPanelSwitching=false;button.disabled=false;}
},true);
