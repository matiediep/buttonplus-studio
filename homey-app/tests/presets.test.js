'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Studio=require('../lib/Studio'),Faces=require('../settings/button-faces'),Numeric=require('../settings/numeric-actions'),Presets=require('../lib/StudioPresets'),{validateState,compile}=require('../lib/StudioCompiler');
const homey={i18n:{getLanguage:()=> 'nl'}};
test('five reusable presets save and compile without any bound device or action',()=>{
 const state=new Studio({homey}).seed(),presets=state.modules.filter(m=>m.id.startsWith('example-'));
 assert.deepEqual(presets.map(m=>m.name),['Lamp','Volume','Poort','Shutter','Dimmer']);
 assert(presets.every(m=>m.actions.every(a=>a==='none')));
 for(const module of presets){
  state.panels=[{id:'test',name:'Test',count:1,pages:[{id:'one',name:'One',enabled:true,screen:'home',modules:[module.id]}]}];
  assert.doesNotThrow(()=>validateState(state));
  const row=compile(state,'test',{}).buttons[0][1];
  assert.equal(row.leftDevice,'none');assert.equal(row.rightDevice,'none');
 }
 const customPalette=[{id:'custom',name:'Custom',color:'#123456'}];
 const custom=new Studio({homey}).seed(customPalette);
 custom.panels=state.panels;
 assert.doesNotThrow(()=>validateState(custom));
 assert.equal(custom.screens[0].elements[0].iconColorId,'custom');
});
test('binding a preset activates exactly the selected side and retains its prepared step or position',()=>{
 const modules=Presets.modules(homey),volume=modules[1],shutter=modules[3];
 assert.equal(Faces.action(volume,0),'adjust||volume_set|-5');
 Faces.setAction(volume,0,'adjust|speaker|volume_set|-5');
 assert.equal(volume.actions[0],'adjust|speaker|volume_set|-5');assert.equal(volume.actionTemplates[0],null);
 assert.equal(volume.actions[1],'none');assert.equal(Faces.action(volume,1),'adjust||volume_set|5');
 assert.equal(Faces.action(shutter,0),'set||windowcoverings_set|100');assert.equal(Faces.action(shutter,1),'set||windowcoverings_set|0');
 assert.equal(Faces.hasStates(modules[0],0),true);assert.equal(Faces.supportsPulse(volume,1),true);
});
test('the preset editor shows the pending action and step and binds through the normal device picker',()=>{
 const module=Presets.modules(homey)[1],context={MqttModel:require('../settings/mqtt-model'),ButtonFaces:Faces,NumericActions:Numeric,studioT:s=>s,studioError:s=>s,esc:s=>String(s),catalog:{devices:[]},document:{addEventListener(){}},deviceChoiceField:()=>'<button>Choose device</button>',editor:{item:module},DevicePages:require('../settings/device-pages'),DisplayModel:require('../settings/display-model'),sharedPanelEditor:null,location:{protocol:'http:'}};
 vm.createContext(context);
 for(const name of ['connections-ui.js','button-actions-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings',name),'utf8'),context);
 const html=vm.runInContext('buttonActionEditor(editor.item,0)',context);
 assert.match(html,/Voorbeeldactie/);assert.match(html,/data-button-action-amount="0" value="5"/);assert.match(html,/procentpunt/);
 assert.equal(vm.runInContext('checkButtonActionInputs(editor.item)',context),'');
 vm.runInContext("setButtonDeviceTarget(0,'speaker|volume_set',{id:'volume_set',type:'number'})",context);
 assert.equal(module.actions[0],'adjust|speaker|volume_set|-5');assert.equal(module.actions[1],'none');
 context.editor.item=Presets.modules(homey)[3];
 vm.runInContext("setButtonDeviceTarget(0,'shutter|windowcoverings_set',{id:'windowcoverings_set',type:'number',value:0.4})",context);
 vm.runInContext("setButtonDeviceTarget(1,'shutter|windowcoverings_set',{id:'windowcoverings_set',type:'number',value:0.4})",context);
 assert.equal(context.editor.item.actions[0],'set|shutter|windowcoverings_set|100');
 assert.equal(context.editor.item.actions[1],'set|shutter|windowcoverings_set|0');
});
test('malformed templates and simultaneous bound actions are rejected',()=>{
 const state=new Studio({homey}).seed(),lamp=state.modules.find(m=>m.id==='example-lamp');
 lamp.actionTemplates[0].type='execute';assert.throws(()=>validateState(state),/voorbeeldactie/);
 lamp.actionTemplates[0]={type:'toggle',capability:'onoff'};lamp.actions[0]='toggle|lamp|onoff';assert.throws(()=>validateState(state),/gekoppeld apparaat/);
 lamp.actions[0]='none';lamp.actionTemplates[0]={type:'adjust',capability:'dim',value:0};assert.throws(()=>validateState(state),/geldige stap/);
});
test('existing libraries receive the examples once without changing existing modules or assigning them to pages',async()=>{
 const store={},writes=[],app={homey:{settings:{get:key=>structuredClone(store[key]),set:(key,val)=>{writes.push(key);store[key]=structuredClone(val);}},drivers:{getDriver:()=>({getDevices:()=>[]})}}};
 const studio=new Studio(app);studio.catalogue=async()=>({});studio.configuration=()=>({});
 store.studioState=studio.seed();store.studioState.modules=store.studioState.modules.filter(m=>!m.id.startsWith('example-'));
 const original=JSON.stringify(store.studioState.modules);
 await studio.bootstrap(false);
 assert.deepEqual(writes,[]);
 assert.equal(storedDraft(store).modules.length,3);
 studio.designs.migrateDraft();
 assert.equal(JSON.stringify(storedDraft(store).modules.slice(0,3)),original);
 assert.equal(storedDraft(store).modules.length,8);assert.deepEqual(storedDraft(store).panels,[]);
 const withoutExample=storedDraft(store);withoutExample.modules=withoutExample.modules.filter(m=>m.id!=='example-lamp');studio.sync.writeDraft(withoutExample);
 studio.designs.migrateDraft();assert.equal(storedDraft(store).modules.length,7);
 writes.length=0;
 const loaded=await studio.bootstrap(false);
 assert.equal(loaded.syncRevision,studio.sync.revision());
 assert.equal(loaded.catalog.revisionOnly,true);
 assert.deepEqual(writes,[]);
});

test('a pending toggle shows its selected on icon before and after a device is linked',()=>{
 const state=new Studio({homey}).seed();
 const lamp=state.modules.find(module=>module.id==='example-lamp');
 lamp.iconsOn[0]='bulb-on';
 lamp.faceColorsOn[0]=null;
 lamp.iconColorsOn[0]='#ffdf45';
 assert.equal(Faces.layoutFace(state,lamp,0,false).icon,'bulb');
 assert.equal(Faces.layoutFace(state,lamp,0,true).icon,'bulb-on');
 assert.equal(Faces.layoutFace(state,lamp,0,true).color,'#ffdf45');

 Faces.setAction(lamp,0,'toggle|lamp|onoff');
 assert.equal(Faces.layoutFace(state,lamp,0,true).icon,'bulb-on');
 Faces.setAction(lamp,0,'flow|example');
 assert.equal(Faces.layoutFace(state,lamp,0,true).icon,'bulb');
});

test('device module drafts produce existing compiler actions and preserve the chosen sides', () => {
 const desktop = require('../../standalone-studio/vendor/studio/settings/button-faces');
 const onoff = {id:'onoff', title:'Aan/uit', type:'boolean', getable:true, setable:true};
 const volume = {id:'volume_set', title:'Volume', type:'number', getable:true, setable:true, min:0, max:1};
 const shutter = {id:'windowcoverings_set', title:'Positie', type:'number', getable:true, setable:true, min:0, max:1};
 const temperature = {id:'measure_temperature', title:'Temperatuur', type:'number', getable:true, setable:false};
 const device = {id:'device', name:'Voorbeeldapparaat', class:'light', capabilities:[onoff,volume,shutter,temperature]};
 const zone = 'Één kamer met een lange naam';
 const intended = [
  [onoff,'left',['toggle|device|onoff','none']],
  [onoff,'right',['none','toggle|device|onoff']],
  [onoff,'switch-pair',['on|device|onoff','off|device|onoff']],
  [volume,'adjust-pair',['adjust|device|volume_set|-5','adjust|device|volume_set|5']],
  [shutter,'cover-pair',['set|device|windowcoverings_set|100','set|device|windowcoverings_set|0']],
 ];
 for (const [capability, layout, actions] of intended) {
  const draft = Faces.deviceModuleDraft(device, capability, layout, zone, text => text);
  assert.deepEqual(draft, desktop.deviceModuleDraft(device, capability, layout, zone, text => text));
  assert.deepEqual(draft.actions, actions);
  assert(draft.buttonLayouts.every(layout => layout.fontFamily==='inter-tight' && layout.labelFontFamily==='inter-tight'));
  assert(draft.topLabels.every(label => Buffer.byteLength(label) <= 24));
  assert(draft.topLabels.some(label => label.startsWith('Één kamer')));
  assert.doesNotThrow(() => validateState({version:1,screens:[],panels:[],modules:[{...draft,id:'test'}]}));
 }
 assert.deepEqual(Faces.deviceModuleLayouts(temperature), ['read-left','read-right']);
 assert.deepEqual(Faces.deviceModuleLayouts(onoff), ['left','right','switch-pair','read-left','read-right']);
 for (const [layout,side] of [['read-left',0],['read-right',1]]) {
  const draft = Faces.deviceModuleDraft(device,temperature,layout,zone,text => text);
  assert.deepEqual(draft,desktop.deviceModuleDraft(device,temperature,layout,zone,text => text));
  assert.equal(draft.measurements[side].source,'device|measure_temperature');
  assert.equal(draft.measurements[1-side],null);
  assert.equal(draft.measurements[side].unit,'');
  assert.equal(draft.measurements[side].fontFamily,'inter-tight');
  assert.equal(draft.measurements[side].labelFontFamily,'inter-tight');
  assert.doesNotThrow(() => validateState({version:1,screens:[],panels:[],modules:[{...draft,id:'test'}]}));
 }
 assert.deepEqual(Faces.deviceModuleLayouts({...onoff,getable:false}), ['switch-pair']);
 assert.deepEqual(Faces.deviceModuleLayouts(volume), ['adjust-pair','read-left','read-right']);
 assert.equal(Faces.deviceModuleDraft(device, volume, 'left', zone, text => text), null);
});

test('device module labels keep whole words and monochrome icons get distinct editable colours', () => {
 const onoff = {id:'onoff',title:'Aan/uit',type:'boolean',getable:true,setable:true};
 const saturation = {id:'light_saturation',title:'Kleurverzadiging',type:'number',getable:true,setable:true};
 const draft = (name,zone,capability=onoff,layout='left') => Faces.deviceModuleDraft(
  {id:'lamp',name,class:'light',capabilities:[onoff,saturation]},capability,layout,zone,text=>text);
 const lamp = draft('Lamp plafond TV kamer','TV Kamer');
 assert.deepEqual(lamp.topLabels,['TV Kamer · Lamp plafond','']);
 assert.equal(Buffer.byteLength(lamp.topLabels[0]),24);
 assert.equal(lamp.buttonLayouts[0].labelSize,'auto');
 assert.equal(draft('Grote vloerlamp woonkamer','Woonkamer').topLabels[0],'Woonkamer · Grote');
 assert.equal(draft('Extra stevige buitenlamp',null).topLabels[0],'Extra stevige buitenlamp');
 assert.equal(draft('Spots','ZeerLangeAaneengeschrevenKamernaam').topLabels[0],'Spots');
 assert.equal(draft('TV Kamer plafondlamp','TV Kamer').topLabels[0],'TV Kamer · plafondlamp');
 assert.equal(draft('Keuken','Keuken').topLabels[0],'Keuken');
 const original = draft('Lamp','Keuken');
 assert.notEqual(original.iconColors[0],original.iconColorsOn[0]);
 const pair = draft('Lamp','Keuken',onoff,'switch-pair');
 assert.notEqual(pair.iconColors[0],pair.iconColors[1]);
 const colour = draft('Lamp','Keuken',saturation,'adjust-pair');
 assert.deepEqual(colour.iconColors,[null,null]);
 assert.deepEqual(colour.iconColorsOn,[null,null]);
});
