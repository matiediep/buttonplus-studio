'use strict';
const {createHash}=require('node:crypto');

function separate(state) {
  const panelMetadata=[];
  const panels=state.panels.map(({dirty,lastSave,...panel})=>{
    if(dirty!==undefined||lastSave!==undefined)
      panelMetadata.push({id:panel.id,...(dirty!==undefined?{dirty}:{}),...(lastSave!==undefined?{lastSave}:{})});
    return panel;
  });
  const design={...state,panels};
  const designVersion=createHash('sha256').update(JSON.stringify(design)).digest('hex');
  return {design,reference:{designVersion,...(panelMetadata.length?{panelMetadata}:{})}};
}

function restore(design,reference) {
  if(!reference.panelMetadata?.length)return design;
  const metadata=new Map(reference.panelMetadata.map(({id,...fields})=>[id,fields]));
  return {...design,panels:design.panels.map(panel=>({...panel,...metadata.get(panel.id)}))};
}

function isReference(value) {
  return typeof value?.designVersion==='string'&&/^[a-f0-9]{64}$/.test(value.designVersion);
}

module.exports={separate,restore,isReference};
