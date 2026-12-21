'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const OpenMeteo=require('../lib/OpenMeteo');

for(const root of ['../settings','../../standalone-studio/vendor/studio/settings']){
 test(root+' shows searchable sources and distinct functions without changing bindings',()=>{
  const language=require(root+'/studio-language');
  const weather=require(root+'/weather-templates');
  const place={name:'Amsterdam',latitude:52.37,longitude:4.9};
  const service=new OpenMeteo({defaultPlaces:[place,{...place,provider:'buienradar-gps'}]});
  const devices=service.availablePlaces().map(entry=>service.device(entry));
  const lamp={id:'studio-light-room:hue-1',name:'Fatboy',capabilities:
   ['onoff','dim','light_temperature','light_hue','light_saturation','lamp_color'].map(id=>({id}))};
  devices.push(lamp,{id:'custom',name:'Sensor',capabilities:[{id:'dim',title:'Eigen titel'},{id:'other_value',title:' '}]});
  const source=readFileSync(require.resolve(root+'/device-picker'),'utf8');
  for(const lang of ['nl','en','fr','de','es']){
   const picker=runInNewContext(source+'\n({deviceChoices,searchDeviceChoices,deviceChoiceField})',{
    $:()=>({addEventListener(){}}),document:{addEventListener(){}},studioT:key=>language.text(key,lang),
    WeatherTemplates:weather,catalog:{devices},ButtonFaces:{actionGesture:()=>false},SystemValues:{id:'panel'},esc:String,
   });
   const rows=picker.deviceChoices(devices,()=>true,true);
   const find=query=>picker.searchDeviceChoices(rows,query,'device');
   const lights=find('fatboy');
   assert.equal(new Set(lights.map(row=>row.title)).size,6);
   assert.ok(rows.every(row=>row.title && !row.title.includes('_')));
   assert.equal(find('open-meteo amsterdam').length,devices[0].capabilities.length);
   assert.equal(find('buienradar amsterdam').length,devices[1].capabilities.length);
   assert.equal(find('eigen titel').length,1);
   if(lang==='nl'){
    assert.equal(find('buienradar amsterdam volgende bui')[0].capability.id,'next_shower');
    assert.equal(find('fatboy dimniveau')[0].value,lamp.id+'|dim');
    assert.match(picker.deviceChoiceField('screen-value',lamp.id+'|dim','Bron'),/Philips Hue · Fatboy · Dimniveau/);
    assert.equal(find('amsterdam maximumtemperatuur vandaag')[0].capability.id,'expected_today_max_temp');
    assert.equal(find('amsterdam 09:00 neerslagkans').length,1);
   }
  }
 });
}

for(const root of ['../settings','../../standalone-studio/vendor/studio/settings']){
 test(root+' distinguishes switch states from momentary commands across button gestures',()=>{
  const power={id:'onoff',title:'Aangezet',type:'boolean',getable:true,setable:true};
  const command={...power,id:'button.migrate_v3',title:'Controleren op bridge-migratie',getable:false};
  const lamp={id:'lamp',name:'Hue Play 1',capabilities:[power,command,{...power,id:'dim',type:'number'}]};
  const editor={kind:'modules',item:{actions:['none','none']}};
  const ButtonFaces=require(root+'/button-faces');
  const language=require(root+'/studio-language');
  let session,lang='nl';
  const source=['button-actions-ui','button-module-ui','device-picker'].map(file=>readFileSync(require.resolve(root+'/'+file),'utf8')).join('\n');
  const ui=runInNewContext(source+'\nshowDevicePicker=capture; ({openDevicePicker,availableModuleLayouts,deviceChoiceField,supportsSwitchAction})',{
   $:()=>({addEventListener(){}}),document:{addEventListener(){}},studioT:key=>language.text(key,lang),
   catalog:{devices:[lamp]},editor,ButtonFaces,structuredClone,DevicePages:require(root+'/device-pages'),NumericActions:require(root+'/numeric-actions'),
   DisplayModel:require(root+'/display-model'),SystemValues:{id:'panel'},esc:String,
   studioSourceLocked:()=>false,studioActionLocked:()=>false,capture:value=>{session=value;},
  });
  for(lang of ['nl','en','fr','de','es'])for(const mode of ['off','on','toggle']){
   for(const gesture of ['click','double','triple','longpress']){
    const kind=gesture==='click'?'action':'action-'+gesture;
    ButtonFaces.setAction(editor.item,0,mode+'||',gesture);
    ui.openDevicePicker(kind);
    assert.equal(session.choices.length,1);
    const [choice]=session.choices;
    assert.equal(choice.title,language.text('Aan / uit',lang));
    session.applyChoice(choice);
    assert.equal(ButtonFaces.action(editor.item,0,gesture),mode+'|lamp|onoff');
    assert.ok(ui.deviceChoiceField(kind,choice.value,'').includes(choice.title));
   }
  }
  assert.equal(ui.availableModuleLayouts(command).length,0);
  assert.ok(ui.availableModuleLayouts(power).includes('switch-pair'));
  assert.equal(ui.supportsSwitchAction({...power,id:'speaker_muted'},'toggle'),true);
  assert.equal(ui.supportsSwitchAction({...power,setable:false},'off'),false);
  assert.equal(ui.supportsSwitchAction({...command,id:'speaker_next'},'on'),false);
  assert.equal(ui.supportsSwitchAction({...command,id:'onoff.channel'},'off'),true);
  assert.equal(ui.supportsSwitchAction({...command,id:'onoff.channel'},'toggle'),false);
  assert.equal(ui.supportsSwitchAction(undefined,'off','onoff'),true);
  assert.equal(ui.supportsSwitchAction(undefined,'off','button.test'),false);
  editor.item.actions[0]='on|lamp|button.migrate_v3';
  ui.openDevicePicker('action');
  assert.equal(editor.item.actions[0],'on|lamp|button.migrate_v3');
 });
}
