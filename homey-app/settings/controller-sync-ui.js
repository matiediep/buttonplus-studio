'use strict';
let homeyStudioConnected=true;
const controllerApi=api;
api=async function(method,path,body){
 if(method==='POST'&&['/studio/state','/studio/deploy/start','/studio/panel/remove'].includes(path))body={...body,expectedRevision:body?.expectedRevision??controllerRevision};
 const result=await controllerApi(method,path,body);
 if(method==='GET'&&path==='/studio/editor')homeyStudioConnected=true;
 return result;
};
controllerConnections.homey.details=()=>({
 connected:homeyReady&&homeyStudioConnected,
 description:'Maak een verbindingscode om deze Homey te openen in Button+ Studio Desktop. De code is vijf minuten geldig.',
 actions:controllerConnectionButton('controller-access','Verbindingscode maken',true)+
  controllerConnectionButton('controller-revoke','Desktop-toegang intrekken'),
});
controllerConnections['home-assistant'].details=()=>({
 connected:sharedPanelPeerConnected,
 configured:sharedPanelPeerConfigured,
 description:'Open in Studio Desktop Configuratie → Koppelingen → Home Assistant en gebruik het adres en een langlevend toegangstoken.',
});
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-action]');
 const action=button?.dataset.action;
 if(!['controller-access','controller-revoke','controller-usb-access'].includes(action))return;
 event.preventDefault();event.stopImmediatePropagation();
 const usbSetup=action==='controller-usb-access';
 if(usbSetup)button.disabled=true;
 try{
  const result=await api('POST','/studio/desktop/access',{revoke:action==='controller-revoke'});
  if(result.revoked)return toast(studioT('Desktop-toegang ingetrokken.'));
  if(usbSetup){
   const link=new URL(result.connection);
   if(link.protocol!=='buttonplus-studio:')throw new Error('Ongeldige Button+ Studio Desktop-link.');
   link.searchParams.set('setup','usb');
   const {title,subtitle,body,close}=StudioQuickStart.usbHandoff(quickStartLanguage(),'homey',link.href,esc);
   modal(title,subtitle,body,
    `<button type="button" data-action="close">${close}</button>`);
   return;
  }
  modal(studioT('Button+ Studio Desktop verbinden'),studioT('Plak de code in Studio Desktop via Configuratie → Koppelingen → Homey.'),`<label class="field"><span>${esc(studioT('Verbindingscode · vijf minuten geldig'))}</span><input readonly value="${esc(result.connection)}"></label>`,controllerConnectionButton('close','Sluiten'));
 }catch(error){toast(error.message);}finally{if(usbSetup)button.disabled=false;}
},true);
const versionedPanelFirmwareLabel=panelFirmwareLabel;
panelFirmwareLabel=function(id){const version=configuration?.panels?.find(p=>p.id===id)?.configurationRevision;return versionedPanelFirmwareLabel(id)+(version?' · '+esc(studioT('configuratie ⟦0⟧',{0:version})):'');};
// Preserve Homey-specific editor behavior before Desktop supplies its independent adapters.
const controllerEditor={studioT,render,valueSourceEditor,panelSettingsView,showPanelPublishDialog,panelFirmwareLabel,mqttConfigurationView,configurationView,firmwareConfigurationView,managementConfigurationView,panelPublicationControl,buttonActionModes:[...buttonActionModes]};

let catalogueLoad;
const deviceLoads=new WeakMap();

/** Share pending reads per workspace. Never promote a partial list to the full catalogue. */
function editorDeviceChoices(kind){
 // PowerWizard support can change while the editor holds a complete catalogue.
 if(kind==='charger'&&catalog.homey===true&&(!catalog.selectiveLive||!catalog.deviceChoices))
  return refreshEditorCatalogue().then(ok=>ok?catalog:null);
 if(!catalog.selectiveLive||catalog.complete&&kind!=='car'&&kind!=='charger')return Promise.resolve(catalog);
 if(!catalog.deviceChoices||!['heat','cover','lamp','list','media','artwork','camera','car','charger','waste','switch','numeric'].includes(kind))
  return ensureEditorCatalogue().then(ok=>ok?catalog:null);
 const workspace=state,devices=catalog.devices;
 let loads=deviceLoads.get(devices);
 if(!loads||loads.workspace!==workspace){
  loads={workspace,pending:new Map()};
  deviceLoads.set(devices,loads);
 }
 if(loads.pending.has(kind))return loads.pending.get(kind);
 const current=()=>studioVisible()&&state===workspace&&catalog.devices===devices;
 const result=api('POST','/studio/editor/devices',{kind}).then(next=>{
  if(!current())return studioVisible()&&state===workspace&&catalog.complete?catalog:null;
  if(!Array.isArray(next?.devices))throw Error(studioT('Apparaten laden mislukt.'));
  return {homey:catalog.homey,nativeHomeAssistant:catalog.nativeHomeAssistant,devices:next.devices,zones:next.zones||[]};
 }).catch(error=>{
  if(current())toast(error.message);
  return null;
 }).finally(()=>{
  loads.pending.delete(kind);
  if(!loads.pending.size&&deviceLoads.get(devices)===loads)deviceLoads.delete(devices);
 });
 loads.pending.set(kind,result);
 return result;
}

const actionCatalogueAgeMs=60000;
const catalogueReads=new WeakMap();
const actionReads=new WeakMap();

/** Refresh a writable target list independently of the read-only value catalogue. */
async function refreshActionCatalogue(kind){
 if(!catalog.deviceChoices||catalog.complete)return await refreshEditorCatalogue()?catalog:null;
 const devices=catalog.devices,workspace=state;
 actionReads.delete(devices);
 const data=await editorDeviceChoices(kind);
 if(!data||state!==workspace)return null;
 if(devices===catalog.devices)actionReads.set(devices,{data,kind,workspace,at:Date.now()});
 return data;
}

/** Reuse the current workspace's complete list briefly, without retaining released devices. */
function recentActionCatalogue(kind){
 const partial=actionReads.get(catalog.devices);
 if(kind&&partial?.kind===kind&&partial.workspace===state&&Date.now()-partial.at<actionCatalogueAgeMs)return partial.data;
 const read=catalogueReads.get(catalog.devices);
 return catalog.complete&&read?.workspace.deref()===state&&Date.now()-read.at<actionCatalogueAgeMs?catalog:null;
}

// Shares a fresh catalogue request among choices in the same workspace.
function refreshEditorCatalogue(){
 const currentState=state;
 if(catalogueLoad?.state===currentState)return catalogueLoad.result;
 catalogueReads.delete(catalog.devices);
 const result=api('GET','/studio/editor/catalogue').then(next=>{
  if(!studioVisible()||state!==currentState)return false;
  catalog={...catalog,...next,complete:true};
  catalogueReads.set(catalog.devices,{workspace:new WeakRef(currentState),at:Date.now()});
  return true;
 }).catch(error=>{
  if(studioVisible()&&state===currentState)toast(error.message);
  return false;
 }).finally(()=>{
  if(catalogueLoad?.result===result)catalogueLoad=null;
 });
 catalogueLoad={state:currentState,result};
 return result;
}

// Loads the full catalogue for editor views that only need an initial snapshot.
async function ensureEditorCatalogue(){
 if(!catalog.selectiveLive||catalog.complete)return true;
 return refreshEditorCatalogue();
}

// Opens a new choice with current sources from the active controller.
async function openWithEditorCatalogue(button, open, load=refreshEditorCatalogue) {
 if (button.dataset.catalogueLoading!==undefined) return;
 const currentEditor=editor;
 const currentState=state;
 if (catalog.selectiveLive) {
  button.dataset.catalogueLoading='';
  button.setAttribute('aria-busy','true');
  button.setAttribute('aria-disabled','true');
  try {
   if (!await load()) return;
  } finally {
   delete button.dataset.catalogueLoading;
   button.removeAttribute('aria-busy');
   button.removeAttribute('aria-disabled');
  }
 }
 if (button.isConnected && editor===currentEditor && state===currentState) open();
}

function previewSources(){
 const attributes=[...document.querySelectorAll('[data-preview-source],[data-preview-sources]')]
  .filter(element=>!element.closest('dialog:not([open]),[hidden]'));
 return [...new Set(attributes.flatMap(element=>[
  element.dataset.previewSource,...(element.dataset.previewSources||'').split(' '),
 ]).filter(source=>source?.includes('|')&&!MqttModel.isMqtt(source)&&!source.startsWith(SystemValues.id+'|')))];
}

function energyPreviewSources(){
 return [...new Set([...document.querySelectorAll('[data-energy-live-preview]')]
  .filter(element=>!element.closest('dialog:not([open]),[hidden]'))
  .flatMap(element=>element.dataset.previewSources.split(' '))
  .filter(source=>source.includes('|')&&!MqttModel.isMqtt(source)))];
}

let energyPreviewBusy=false, previousEnergyPreviewState, previousEnergyPreviewKey;
async function refreshEnergyPreview(force=false){
 if(!homeyReady||!studioVisible()||!catalog.selectiveLive)return;
 const sources=energyPreviewSources();
 const key=sources.join(' ');
 if(!sources.length){previousEnergyPreviewKey='';return;}
 if(energyPreviewBusy||(!force&&previousEnergyPreviewState===state&&previousEnergyPreviewKey===key))return;
 energyPreviewBusy=true;
 previousEnergyPreviewState=state;
 previousEnergyPreviewKey=key;
 try{await refreshControllerValues(sources);}
 catch{previousEnergyPreviewKey=undefined;}
 finally{
  energyPreviewBusy=false;
  if(energyPreviewSources().join(' ')!==key)void refreshEnergyPreview();
 }
}
studioPoll(()=>void refreshEnergyPreview(true),1000);

async function refreshControllerValues(onlySources){
 const currentState=state,selective=catalog.selectiveLive;
 const fast=onlySources?null:new Set(energyPreviewSources());
 const sources=selective?(onlySources||previewSources().filter(source=>!fast.has(source))):[];
 const next=selective?{devices:(await Promise.all(Array.from({length:Math.ceil(sources.length/128)},(_,index)=>
  api('POST','/studio/live/values',{sources:sources.slice(index*128,(index+1)*128)})))).flatMap(result=>result.devices)}:await api('GET','/studio/live');
 if(!studioVisible()||currentState!==state)return false;
 const changed=[];
 if(selective){
  for(const update of next.devices){
   let device=catalog.devices.find(entry=>entry.id===update.id);
   if(!device){device={id:update.id,name:update.name||update.id,capabilities:[]};catalog.devices.push(device);}
   for(const capability of update.capabilities){
    const index=device.capabilities.findIndex(entry=>entry.id===capability.id);
    const before=device.capabilities[index];
    if(index<0)device.capabilities.push(capability);
    else device.capabilities[index]={...before,...capability};
    if(!before||before.units!==capability.units||JSON.stringify(before.value)!==JSON.stringify(capability.value))
     changed.push({deviceId:device.id,capabilityId:capability.id,value:capability.value,previousCapability:before});
   }
  }
 }else{
  for(const d of next.devices)for(const c of d.capabilities){
   const old=catalog.devices.find(x=>x.id===d.id)?.capabilities.find(x=>x.id===c.id);
   if(JSON.stringify(old?.value)!==JSON.stringify(c.value))changed.push({deviceId:d.id,capabilityId:c.id,value:c.value,previousCapability:old});
  }
  catalog={...catalog,devices:next.devices,flows:next.flows};
 }
 for(const item of changed)refreshActionPreviews(item);
}
function releaseEditorCatalogue(){
 if(!catalog.selectiveLive||!catalog.complete)return;
 const visible=new Set(previewSources());
 const devices=catalog.devices.flatMap(device=>{
  const capabilities=device.capabilities.filter(cap=>visible.has(device.id+'|'+cap.id));
  return capabilities.length?[{id:device.id,name:device.name,capabilities}]:[];
 });
 const energyCharger=catalog.homey===true?DevicePages.overviewCharger(catalog.devices):undefined;
 catalog={deviceChoices:catalog.deviceChoices,homey:catalog.homey,nativeHomeAssistant:catalog.nativeHomeAssistant,selectiveLive:true,revisionOnly:catalog.revisionOnly,devices,flows:[],zones:[],energyCharger};
}
let controllerRefreshBusy=false;
$('#modal').addEventListener('close',()=>{
 if(!$('#modal').open)releaseEditorCatalogue();
});
studioPoll(async()=>{
 if(!homeyReady||(typeof desktopStudio!=='undefined'&&!!configuration?.homeyConnection)||!studioVisible()||studioOpening||controllerRefreshBusy)return;
 controllerRefreshBusy=true;
 const previous=controllerConnections.homey.details();
 try{
  if(await refreshControllerValues()===false||catalog.homey===false)return;
  const result=await api('GET',catalog.revisionOnly?'/studio/revision':'/studio/status');
  if(!studioVisible())return;
  homeyStudioConnected=true;
  if(result.syncRevision&&result.syncRevision!==controllerRevision){
   if(!editor&&!$('#modal').open&&!$('#design-conflict')?.open&&designRevision===lastSavedRevision)await boot();
   else toast(studioT('De configuratie is elders gewijzigd. Je concept blijft behouden. Open Studio opnieuw voor de nieuwste versie.'));
  }
 }catch{
  homeyStudioConnected=false;
 }finally{
  controllerRefreshBusy=false;
  updateControllerConnection('homey',previous);
 }
},5000);
