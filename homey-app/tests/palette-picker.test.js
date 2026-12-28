'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const root=resolve(__dirname,edition);
 const ColorPalette=require(resolve(root,'color-palette.js'));
 /** Exercise the palette editor without saving to a controller. */
 function fixture(){
  const state={panels:[],modules:[],screens:[],pageTemplates:[],palette:ColorPalette.defaults()};
  const dialog={showModal(){},querySelector(){return null;}};
  const ui=vm.createContext({ColorPalette,state,studioT:key=>key,esc:String,persist(){},queueSave:async()=>{},
   document:{addEventListener(){},querySelector:()=>dialog}});
  vm.runInContext(readFileSync(resolve(root,'palette-ui.js'),'utf8'),ui);
  return {state,ui,dialog};
 }
 test(edition+' keeps Off reachable after choosing a colour for every light',()=>{
  const {ui,dialog}=fixture();
  for(const field of ['data-status-color','data-sheet-light="offColorId"','data-led-field="off"','data-main-light="frontColorId"']){
   const html=ui.paletteSelect('Kleur',field,'soft-blue');
   assert.match(html,/data-palette-fallback="#000000"/);
   const target={dataset:{paletteFallback:'#000000'},hasAttribute:name=>html.includes(name),value:'soft-blue',
    options:[{value:'',textContent:'Geen licht · uit'},{value:'soft-blue',textContent:'Blauw'}]};
   ui.openPalettePicker({getAttribute:()=>'',closest:()=>({querySelector:()=>target})});
   assert.match(dialog.innerHTML,/data-palette-value=""[^]*Geen licht · uit/);
  }
 });
 test(edition+' offers a palette shortcut until the hundred-colour limit',()=>{
  const {ui,state,dialog}=fixture();
  const button={getAttribute:()=>'',closest:()=>({querySelector:()=>({options:[]})})};
  ui.openPalettePicker(button);
  assert.match(dialog.innerHTML,/data-palette-add>\+ Kleur toevoegen/);
  state.palette=Array.from({length:100},(_,i)=>({id:'c'+i,name:'Test '+i,color:'#123456'}));
  ui.openPalettePicker(button);
  assert.doesNotMatch(dialog.innerHTML,/data-palette-add/);
  assert.match(dialog.innerHTML,/maximaal honderd/);
 });
 test(edition+' adds a single colour while preserving the original editor references and settings draft',async()=>{
  const {ui,state}=fixture();
  const entry=ui.newPaletteColor(state.palette.length);
  const original=state.palette[0],pages=state.panels;
  ui.paletteView();
  vm.runInContext("paletteDraft[0].name='Unfinished edit'",ui);
  assert.equal(await ui.appendPickerColor(entry),true);
  assert.equal(state.panels,pages);
  assert.equal(state.palette[0],original);
  assert.equal(state.palette.at(-1),entry);
  assert.equal(vm.runInContext('paletteDraft[0].name',ui),'Unfinished edit');
  assert.equal(vm.runInContext('paletteDraft.at(-1).id',ui),entry.id);
 });
 test(edition+' rejects duplicate names before saving and rolls back a failed addition',async()=>{
  const {ui,state}=fixture();
  const palette=state.palette;
  let saves=0;
  ui.queueSave=async()=>{saves++;throw Error('offline');};
  const entry=ui.newPaletteColor(palette.length);
  await assert.rejects(ui.appendPickerColor({...entry,name:palette[0].name}),/unieke naam/);
  assert.equal(saves,0);
  await assert.rejects(ui.appendPickerColor(entry),/offline/);
  assert.equal(saves,1);
  assert.equal(state.palette,palette);
 });
}
