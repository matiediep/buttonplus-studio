'use strict';
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./button-faces'),require('./icon-library'));else root.PanelAuthentication=factory(root.ButtonFaces,root.IconLibrary);})(typeof globalThis==='object'?globalThis:this,function(Faces,Icons){
 const gestures=['click','double','triple','longpress'];
 const defaults=()=>({enabled:true,scope:'panel',seconds:30,steps:[{key:'either',gesture:'double',seconds:5}],deniedIcon:'lock',deniedColor:'#FF6B6B',successIcon:'unlock',successColor:'#64D98B'});
 function check(state,panel){
  const a=panel.authentication;if(!a||a.enabled===false)return null;
  if(a.enabled!==true||!['panel','buttons'].includes(a.scope))return 'Kies het hele paneel of afzonderlijke knoppen.';
  if(!Number.isInteger(a.seconds)||a.seconds<1||a.seconds>86400)return 'Kies een ontgrendelingsduur van 1 tot 86400 seconden.';
  if(!Array.isArray(a.steps)||a.steps.length<1||a.steps.length>5)return 'Gebruik één tot vijf stappen voor de ontgrendelingsreeks.';
  for(const step of a.steps){
   if(!step||!['left','right','either'].includes(step.key)||!gestures.includes(step.gesture))return 'Kies per stap een knop en een kliktype.';
   if(step.gesture==='longpress'&&(!Number.isFinite(step.seconds)||step.seconds<1||step.seconds>60||Math.round(step.seconds*1000)!==step.seconds*1000))return 'Kies bij lang indrukken een minimale duur van 1 tot 60 seconden.';
  }
  for(const key of ['denied','success']){
   if(a[key+'Icon']&& !Icons.get(a[key+'Icon']))return 'Kies een beschikbaar icoon voor de terugmelding.';
   if(!/^#[0-9a-f]{6}$/i.test(a[key+'Color']||''))return 'Kies een geldige kleur voor de terugmelding.';
  }
  const first=a.steps[0],sides=first.key==='either'?[0,1]:[first.key==='right'?1:0];
  for(const page of panel.pages.filter(p=>p.enabled)){
   const buttons=state.screens.find(s=>s.id===page.screen)?.mainButtons;
   if(sides.some(side=>Faces.action(buttons,side,first.gesture)!=='none'||first.gesture==='longpress'&&!Faces.canAssignLongPress(buttons,side)))return 'De eerste stap is al toegewezen op een actieve pagina. Kies een vrije knop en een vrij kliktype.';
  }
  return null;
 }
 function perButtonEnabled(state){return state.panels.some(p=>p.authentication?.enabled&&p.authentication.scope==='buttons');}
 function pageMask(state,panel,page,mainSlot=0,barSlots=panel.barSlots||Array.from({length:panel.count},(_,i)=>i+1)){
  if(panel.authentication?.scope==='panel')return (1<<Math.max(8,2*(Math.max(mainSlot,...barSlots)+1)))-1;
  let mask=0;
  const main=state.screens.find(s=>s.id===page.screen)?.mainButtons;
  for(let side=0;side<2;side++)if(main?.authenticationRequired?.[side])mask|=1<<(2*mainSlot+side);
  for(const [index,id]of page.modules.entries()){
   const module=state.modules.find(m=>m.id===id),slot=barSlots[index];
   if(slot===undefined)continue;
   for(let side=0;side<2;side++)if(module?.authenticationRequired?.[side])mask|=1<<(2*slot+side);
  }
  return mask;
 }
 return {defaults,check,gestures,perButtonEnabled,pageMask};
});
