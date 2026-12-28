'use strict';
const {confirmUnpaired}=require('../vendor/studio/lib/native/PanelPairing');
const normalize=id=>String(id||'').replace(/^btn_/,'').toLowerCase();

function isHomeAssistantPanel(runtime,id){
 const wanted=normalize(id);
 return runtime.data.linkedHaPanelIds?.some(id=>normalize(id)===wanted)||
  runtime.data.linkedHaPanels?.some(panel=>normalize(panel.id)===wanted)||
  runtime.homeAssistant?.status()?.panels?.some(panel=>normalize(panel.id)===wanted);
}

const homeAssistantOwner={kind:'home-assistant',message:'This panel belongs to Home Assistant. Keep its current connection.'};
const homeyOwner={kind:'homey',source:'homey',message:'This panel belongs to Homey. Connect through Homey to keep its values and actions.'};
const registeredIds=result=>Array.isArray(result?.ownedPanelIds)&&
 result.ownedPanelIds.every(id=>typeof id==='string'&&/^[a-f0-9]{6}$/.test(id)) ? result.ownedPanelIds : null;

/** Check all linked inventories before pairing and identify any incomplete checks. */
async function verifyRemoteOwner(runtime,id){
 const {homeyConnection,homeAssistantConnection}=runtime.data;
 const route='/studio/controller/workspaces';
 const checks=[];
 if(homeyConnection){
  checks.push(['homey',()=>runtime.homey.call('GET',route,{},AbortSignal.timeout(12000))]);
  checks.push(['peer',()=>runtime.homey.peerWorkspace('GET')]);
 }
 if(homeAssistantConnection)checks.push(['assistant',()=>runtime.homeAssistant.request('GET',route,{})]);
 const results=await Promise.allSettled(checks.map(async ([kind,request])=>{
  const result=await request();
  return {kind,ids:registeredIds(result),complete:kind!=='peer'||result.complete===true};
 }));
 if(homeyConnection!==runtime.data.homeyConnection||homeAssistantConnection!==runtime.data.homeAssistantConnection)
  throw new Error('De Studio-koppeling is gewijzigd. Open de paneelkoppeling opnieuw.');
 let failed;
 for(const [index,result] of results.entries()){
  if(result.status==='fulfilled'&&result.value.ids?.includes(id))
   return result.value.kind==='homey'?homeyOwner:homeAssistantOwner;
  if(result.status==='rejected'||!result.value.ids||!result.value.complete)
   failed=failed?'multiple':checks[index][0];
 }
 if(failed==='assistant')
  throw new Error('Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde Home Assistant bereikbaar en probeer opnieuw.');
 if(failed==='homey')
  throw new Error('Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde Homey bereikbaar en probeer opnieuw.');
 if(failed)
  throw new Error('Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde controllers bereikbaar en probeer opnieuw.');
}

// Return ownership from the connected Homey or the local pairing registry.
async function inspectController(runtime,candidate,{verifyOwnership=false,newPanel=false,verifyUnpaired=confirmUnpaired}={}){
 const id=normalize(candidate.id);
 if(newPanel&&verifyOwnership&&!runtime.panels?.httpPanels?.selected(id)){
  if(isHomeAssistantPanel(runtime,id))return homeAssistantOwner;
  const {homeyConnection,homeAssistantConnection,homeySnapshot}=runtime.data;
  if(homeyConnection&&homeySnapshot?.paired?.some(panel=>normalize(panel.id)===id))return homeyOwner;
  if((homeyConnection||homeAssistantConnection)&&await verifyUnpaired(candidate.address)){
   if(homeyConnection!==runtime.data.homeyConnection||homeAssistantConnection!==runtime.data.homeAssistantConnection)
    throw new Error('De Studio-koppeling is gewijzigd. Open de paneelkoppeling opnieuw.');
   return {kind:'unknown',message:'Use the installation code shown on the panel.'};
  }
 }
 if(verifyOwnership){
  const owner=await verifyRemoteOwner(runtime,id);
  if(owner)return owner;
 }else if(isHomeAssistantPanel(runtime,id)){
  return homeAssistantOwner;
 }else if(runtime.data.homeyConnection){
  let data,fresh=false;
  try{data=await runtime.homey.call('GET','/studio');fresh=true;}catch{data=runtime.data.homeySnapshot;}
  if(data?.state?.panels?.some(panel=>normalize(panel.id)===id))
   return fresh?homeyOwner:{kind:'homey',source:'homey-cache',message:'This panel belongs to Homey, which is offline. Keep its current connection.'};
 }
 if (runtime.panels?.httpPanels?.selected(id))
  return {kind:'desktop',message:'Paired with this Studio installation.'};
 return {kind:'unknown',message:'Use the installation code shown on the panel. If it works with Homey, choose Connect to Homey.'};
}
module.exports={inspectController,isHomeAssistantPanel};
