'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const PinPrompt=require('../lib/native/PinPrompt');
const {validateState}=require('../lib/StudioCompiler');
const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

// Simulate the PIN form without exposing the stored verifier to any input field.
function setup(root){
 const entry={name:'Test',length:4,salt:'a'.repeat(32),hash:'b'.repeat(64)};
 const panel={id:'a',name:'Panel',count:1,pages:[
  {id:'start',name:'Start',enabled:true,modules:[null],screen:null,navigation:{3:{gesture:'click',page:'end'}}},
  {id:'end',name:'Garage',enabled:true,modules:[null],screen:null}],
  pinSettings:{instruction:'',length:4,credentials:[entry]}};
 const legacy={kind:'pin',id:'legacy',name:'PIN-scherm · Panel',pinAttempts:2};
 const state={version:1,panels:[panel],screens:[],modules:[],pageTemplates:[legacy]};
 const values={'pin-icon':'door','pin-background':'soft-blue','pin-text':'',instruction:'Voer de code in','pin-length':'4'};
 const error={hidden:true,focus(){}};
 const row={dataset:{pinRow:'0'},querySelector:selector=>({value:selector==='[data-pin-name]'?'Test':''})};
 const form={elements:{namedItem:name=>({value:values[name],focus(){}})},querySelector:()=>error,
  querySelectorAll:selector=>selector==='[data-pin-row]'?[row]:[]};
 const context=vm.createContext({state,panel:()=>panel,studioT:String,esc:String,iconImage:()=>'',paletteColorField:()=>'',
  actionOption:()=>'',document:{addEventListener(){}},mark(){},render(){},
  DevicePages:require(root+'/device-pages'),IconLibrary:require(root+'/icon-library')});
 for(const name of ['device-pages-ui','configuration'])
  vm.runInContext(readFileSync(require.resolve(root+'/'+name),'utf8'),context);
 return {context,state,panel,entry,legacy,values,error,form};
}

for(const root of editions){
 test(root+' places the PIN length selector directly above the credential columns',()=>{
  const {context,panel}=setup(root);
  const html=context.panelPinSettings(panel);
  assert.equal(html.match(/name="pin-length"/g)?.length,1);
  assert.match(html,/data-panel-pin-preview[^]*<\/fieldset>\s*<label class="field"><span>Aantal cijfers per pincode<\/span><select name="pin-length" required>[^]*?<\/select><\/label>\s*<div class="panel-pin-table"><table>/);
 });
 test(root+' saves a panel PIN appearance before the first link and encodes the same preview for hardware',()=>{
  const {context,state,panel,entry,legacy,form,values}=setup(root);
  const old=structuredClone(legacy);
  const original=structuredClone(entry);
  context.savePanelPinForm(form);
  const template=context.panelPinTemplate(panel);
  assert.equal(state.pageTemplates.length,2);
  assert.notEqual(template.name,legacy.name);
  const link=panel.pages[0].navigation[3];
  link.pin={templateId:template.id};
  const html=context.panelPinSettings(panel);
  assert.ok(html.includes('Garage')&&html.includes('Voer de code in'));
  assert.ok(!html.includes(entry.hash)&&!html.includes(entry.salt));
  validateState(state);
  const encode=()=>PinPrompt.route(state,link,3,1,2,'nl',panel,305);
  const packet=encode();
  const style=context.DevicePages.templateStyle(template,state);
  assert.ok(packet.includes(Buffer.from(style.background.slice(1)+style.text.slice(1),'hex')));
  assert.ok(packet.includes(Buffer.from('Voer de code indoorGarage')));
  values['pin-icon']='home';
  context.savePanelPinForm(form);
  assert.ok(encode().includes(Buffer.from('homeGarage')));
  assert.equal(state.pageTemplates.length,2);
  assert.deepEqual(legacy,old);
  assert.deepEqual({...panel.pinSettings.credentials[0]},original);
  panel.pinSettings.credentials=[];
  assert.throws(encode,/ten minste één pincode/);
 });
 test(root+' rejects invisible instructions without changing the saved design',()=>{
  const {context,state,form,values,error}=setup(root);
  const before=structuredClone(state);
  values['pin-text']=values['pin-background'];
  context.savePanelPinForm(form);
  assert.equal(error.hidden,false);
  assert.deepEqual(state,before);
 });
}
