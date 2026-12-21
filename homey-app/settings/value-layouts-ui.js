'use strict';

let valueLayoutSession;

// Offer all readable sources before choosing the presentation.
function pickLayoutSource(opener, applyChoice) {
 const choices=deviceChoices(pickerDevices(),capability=>capability.getable,true);
 for(const choice of choices){
  const templates=DeviceTemplates.available(choice.capability);
  if(templates.length)choice.search+=' '+deviceSearchText(templates.map(({name})=>name+' '+studioT(name)).join(' '));
 }
 const panelValues=panelValueChoices(capability=>capability.getable);
 for(const entry of panelValues){
  if(['date','time'].includes(entry.capability.id))entry.local=entry.capability.id;
 }
 showDevicePicker({opener,editor,choices,reading:true,kind:'screen-value',variables:variableChoices(),panelValues,
  sourceKind:choices.length?'devices':'panel',title:studioT('Kies een waarde'),
  addMqtt:mqttValueBroker('screen')?addScreenMqttValue:null,applyChoice,redrawOnChoose:false});
}

// A bare reading uses the same dimensions for every source.
function plainScreenValue(source){
 return {type:'value',source,text:'',x:10,y:45,width:45,boxHeight:52,fontFamily:'roboto',fontPixels:'auto',align:1,showUnit:true};
}

// MQTT topics are configured in the object editor before a reading is available.
function addScreenMqttValue(){
 const broker=mqttValueBroker('screen');
 if(!broker)return;
 const config={...mqttDefault(),broker:broker.brokerid};
 addScreenElement({...plainScreenValue(MqttModel.encode(config)),valueFormat:'raw',textFit:DisplayModel.defaultTextFit(config.type)});
}

// Keep the initial suggestion marked when the user changes the layout.
function openValueLayouts(choice) {
 const device=catalog.devices.find(entry=>choice.value.startsWith(entry.id+'|'));
 const template=DeviceTemplates.available(choice.capability).find(layout=>['shade-position','now-playing'].includes(layout.id));
 const layout=ValueLayouts.recommend(choice.capability);
 const recommended=choice.local||template?.id||(layout==='generic'?'plain':layout);
 valueLayoutSession={choice,battery:ValueLayouts.batterySource(device,choice),recommended,id:recommended,editor};
 let dialog=$('#value-layout-picker');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='value-layout-picker';
  dialog.setAttribute('aria-labelledby','value-layout-title');
  document.body.append(dialog);
  dialog.addEventListener('close',()=>{if(!dialog.open)valueLayoutSession=null;});
 }
 renderValueLayouts();
 dialog.showModal();
}

// Apply field defaults to newly inserted layouts and their preview only.
function valueLayoutObjects() {
 const objects=draftValueLayout();
 if(!valueLayoutSession.choice.local)for(const object of objects){
  if(object.type==='text')object.textFit??=DisplayModel.defaultTextFit('fixed');
  if(object.type==='value'&&!object.nativeMedia&&!object.rainChart&&!object.trendChart&&object.unitMode!=='clock')
   object.textFit??=DisplayModel.defaultTextFit(capabilityFor(object)?.type);
 }
 return objects;
}

// Build a template without changing the saved design.
function draftValueLayout() {
 const {id,choice,settings,icon,battery,showBattery,batteryBands,barAppearance}=valueLayoutSession;
 if(id==='plain')return [plainScreenValue(choice.value)];
 if(choice.local){
  const source=settings?.clockFormat||SystemValues.clockLineFormats[choice.local][0][0];
  return ScreenObjects.dateTimeLine(choice.local,source,icon);
 }
 if(Object.hasOwn(DeviceTemplates.titles,id)){
  const [primary,...fields]=deviceTemplateFields();
  if(!primary.value)return [];
  const sources=Object.fromEntries(fields.map(field=>[field.key,field.value]));
  return ValueLayouts.elements(id,primary.value,{...settings,icon,sources},studioT);
 }
 return ValueLayouts.elements(id,choice,{...settings,icon,batteryBands,barAppearance,
  battery:showBattery&&id!=='battery'?battery:null},studioT);
}

function valueLayoutBands(kind) {
 const {choice,settings,batteryBands}=valueLayoutSession;
 return kind==='battery'?ValueLayouts.batteryBands(batteryBands):ValueLayouts.powerBands(choice.capability,settings?.powerBands);
}

function deviceTemplateFields(){
 const {id,choice,settings}=valueLayoutSession;
 const devices=pickerDevices();
 const primary=DeviceTemplates.primaryField(id,choice,devices,settings?.templateSources?.primary);
 return [primary,...(primary.value?DeviceTemplates.fields(id,primary.value,devices,settings?.templateSources):[])];
}

function deviceTemplateError(){
 const {id,settings}=valueLayoutSession;
 if(!Object.hasOwn(DeviceTemplates.titles,id))return '';
 const [primary,...fields]=deviceTemplateFields();
 const required=[primary,...fields].filter(field=>field.required);
 if(required.some(field=>!field.options.length))return 'Er is geen geschikte bronwaarde beschikbaar voor dit sjabloon.';
 if(required.some(field=>!field.value))return 'Kies een bron voor elk verplicht veld.';
 if(id==='energy-flow'&&fields[0].value?.value===fields[1].value?.value)
  return 'Kies verschillende bronwaarden voor de verplichte velden.';
 return id==='air-quality'&&!DeviceTemplates.validThresholds(settings?.thresholds||[800,1000,1400])
  ?'Gebruik oplopende ondergrenzen voor de waarderegels.':'';
}

function deviceTemplateValid(){
 return !deviceTemplateError();
}

function renderValueLayoutOptions(capability,recommended,id){
 const available=[{id:'plain',name:'Alleen waarde'},...ValueLayouts.available(capability),...DeviceTemplates.layouts];
 const layouts=available.filter(layout=>layout.id!==recommended);
 const groups=[
  ['Voorgesteld',available.filter(layout=>layout.id===recommended)],
  ['Meetwaarden',layouts.filter(layout=>['plain','temperature','battery','humidity','power','generic'].includes(layout.id))],
  ['Niveaus',layouts.filter(layout=>ValueLayouts.isMeterLayout(layout.id))],
  ['Status en signalen',layouts.filter(layout=>['status','traffic','traffic-exact','countdown','trend'].includes(layout.id))],
  ['Apparaatsjablonen',layouts.filter(layout=>Object.hasOwn(DeviceTemplates.titles,layout.id))],
 ];
 return groups.filter(([,entries])=>entries.length).map(([title,entries])=>
  `<optgroup label="${esc(studioT(title))}">${entries.map(layout=>actionOption(layout.id,studioT(layout.name),id)).join('')}</optgroup>`).join('');
}

function renderValueLayoutPreview() {
 const {id,choice,settings}=valueLayoutSession;
 const {min,max,marker}={...ValueLayouts.defaults(id,choice.capability),...settings};
 const hasLimits=id==='traffic'||ValueLayouts.isMeterLayout(id);
 const validPower=id!=='power'||ValueLayouts.validPowerBands(valueLayoutBands('power'));
 const validBattery=ValueLayouts.validBatteryBands(valueLayoutBands('battery'));
 const rows=id==='traffic-exact'?ValueLayouts.trafficRows(choice.capability,settings,true):[];
 const exactValues=rows.map(row=>DisplayModel.iconValueKey(row.value));
 const validTraffic=exactValues.every(Boolean)&&new Set(exactValues).size===exactValues.length;
 const trafficError=$('[data-traffic-value-error]');
 if(trafficError)trafficError.hidden=validTraffic;
 const powerError=$('[data-value-layout-power-error]');
 if(powerError)powerError.hidden=validPower;
 const batteryError=$('[data-value-layout-battery-error]');
 if(batteryError)batteryError.hidden=validBattery;
 const templateMessage=deviceTemplateError();
 const templateError=$('[data-device-template-error]');
 if(templateError){
  templateError.hidden=!templateMessage;
  templateError.textContent=templateMessage?studioT(templateMessage):'';
 }
 const validBarColors=id!=='level-bars'||(!checkStudioColorScale(valueLayoutSession.barAppearance?.colorScale)&&
  !$('#value-layout-picker .value-color-scale :invalid'));
 const enabled=!templateMessage&&validPower&&(!batteryError||validBattery)&&validTraffic&&validBarColors&&(!hasLimits||Number.isFinite(min)&&Number.isFinite(max)&&min<max)
  && (id!=='countdown'||max===null||Number.isFinite(max)&&max>0)
  && (id!=='volume-ruler'||Number.isFinite(marker)&&marker>=min&&marker<=max);
 const preview=$('#value-layout-preview');
 const showExample=id==='energy-flow'&&Boolean(templateMessage);
 if(showExample){
  const {choice:example,sources}=DeviceTemplates.energyFlowExample();
  const inputs=new Map([example,...Object.values(sources)].map(source=>[source.value,source.capability]));
  const readExample=({source})=>inputs.get(source);
  preview.innerHTML=ValueLayouts.elements(id,example,{icon:valueLayoutSession.icon,sources},studioT)
   .map(element=>elementHTML(element,null,true,readExample)).join('');
 }else preview.innerHTML=valueLayoutObjects().map(element=>elementHTML(element)).join('');
 preview.setAttribute('aria-label',studioT(showExample?'Voorbeeld met voorbeeldwaarden':'Voorbeeld hoofdscherm'));
 const exampleLabel=$('[data-energy-flow-example]');
 if(exampleLabel)exampleLabel.hidden=!showExample;
 $('#add-value-layout').disabled=!enabled;
}

function renderValueLayouts() {
 const {choice,id,settings,icon,battery,showBattery}=valueLayoutSession,c=choice.capability;
 const {recommended}=valueLayoutSession;
 const limits={...ValueLayouts.defaults(id,c),...settings};
 const bounded=id==='countdown'||ValueLayouts.isMeterLayout(id);
 const barAppearance=id==='level-bars'?(valueLayoutSession.barAppearance??={colorScale:ValueLayouts.barColorScale(),color:'#65D9D1'}):null;
 const traffic=id==='traffic'||id==='traffic-exact';
 const template=Object.hasOwn(DeviceTemplates.titles,id);
 const subtitle=template?studioT(DeviceTemplates.titles[id]):choice.name+' · '+choice.title+(c.units?' · '+c.units:'');
 const templateFields=()=>deviceTemplateFields().filter(field=>field.required||field.options.length).map(field=>{
  const options=[...field.options].sort((a,b)=>deviceChoiceCollator.compare(a.name,b.name)||deviceChoiceCollator.compare(a.title,b.title));
  const empty=studioT(field.required?'Kies een waarde':'Geen');
  return `<label class="field"><span>${studioT(field.label)}</span>
   <select data-device-template-source="${field.key}">
    ${actionOption('',empty,field.value?.value||'')}
    ${options.map(source=>actionOption(source.value,[source.name,source.title,showStudioSourceIcons()&&controllerConnections[studioSourceController(source.value)]?.title].filter(Boolean).join(' · '),field.value?.value)).join('')}
   </select></label>
   ${id==='energy-flow'&&field.key!=='primary'&&field.value?`<label class="toggleline"><input type="checkbox" data-device-template-reverse="${field.key}"
    ${settings?.reverse?.[field.key]?'checked':''}> ${studioT('Stroomrichting omkeren')}</label>`:''}`;
 }).join('');
 const formats=SystemValues.clockLineFormats[choice.local];
 const field=(key,label)=>`<label class="field"><span>${studioT(label)}</span>
  <input type="number" step="any" data-value-layout-setting="${key}" value="${limits[key]??''}"></label>`;
 const bandFields=kind=>{
  const percent=kind==='battery';
  return `<div class="value-layout-power-steps">
   ${valueLayoutBands(kind).map((band,i)=>`<fieldset data-value-band="${kind}">
    <legend>${studioT('Stap ⟦0⟧',{0:i+1})}</legend>
    ${i===0?'':`<label class="field"><span>${studioT(percent?'Vanaf (%)':'Vanaf')}</span>
     <input type="number" step="any" ${percent?'min="0" max="100"':''} data-value-band-min="${i}"
      value="${Number.isFinite(band.min)?band.min:''}"></label>`}
    <button type="button" data-value-band-icon="${i}" aria-haspopup="dialog">${iconImage(band.icon)} ${studioT('Icoon wijzigen')}</button>
    ${IconLibrary.isMulticolor(band.icon)?'':paletteColorField(studioT('Icoonkleur'),`data-value-band-color="${i}"`,band.colorId,studioT('Standaard'),band.color)}
   </fieldset>`).join('')}
   <p class="error" data-value-layout-${kind}-error role="alert" hidden>${studioT(percent
    ?'Gebruik oplopende accugrenzen boven 0% en tot en met 100%.':'Gebruik oplopende ondergrenzen voor de waarderegels.')}</p>
  </div>`;
 };
 const trafficFields=()=>{
  const exact=id==='traffic-exact';
  const rows=ValueLayouts.trafficRows(c,settings,exact);
  const choices=ValueLayouts.trafficValues(c);
  return `${exact&&c.type!=='boolean'&&(!choices.length||choices.length>=3)?`<label class="field">
   <span>${studioT('Aantal kleuren')}</span><select data-traffic-count>
    ${[2,3].map(count=>actionOption(String(count),String(count),String(rows.length))).join('')}
   </select></label>`:''}
   <div class="value-layout-power-steps">${rows.map((row,index)=>`<fieldset>
    <legend>${studioT('Kleur ⟦0⟧',{0:index+1})}</legend>
    ${exact?`<label class="field"><span>${studioT('Bronwaarde')}</span>
     ${choices.length?`<select data-traffic-value="${index}">
      ${choices.map(value=>actionOption(value,c.type==='boolean'?studioT(value==='true'?'Aan':'Uit'):value,row.value)).join('')}
     </select>`:`<input type="text" maxlength="48" value="${esc(row.value)}" data-traffic-value="${index}">`}</label>`:
     index?field(index===1?'min':'max',index===1?'Grens gemiddeld':'Grens hoog'):''}
    ${paletteColorField(studioT('Icoonkleur'),`data-traffic-color="${index}"`,row.colorId,studioT('Standaard'),row.color)}
   </fieldset>`).join('')}</div>
   ${exact?`<p class="error" data-traffic-value-error role="alert" hidden>${studioT('Vul per kleur een unieke bronwaarde in.')}</p>`:''}`;
 };
 const iconField=()=>`<div class="value-layout-icon-actions">
  <button type="button" data-value-layout-icon aria-haspopup="dialog">${studioT('Icoon wijzigen')}</button>
  ${icon?`<button type="button" data-value-layout-reset-icon>${studioT('Standaardicoon herstellen')}</button>`:''}
 </div>`;
 $('#value-layout-picker').innerHTML=`<div class="modalhead"><div><h2 id="value-layout-title">${studioT('Waarde')}</h2>
  <p>${esc(subtitle)}</p></div>
  <button type="button" data-value-layout-close aria-label="${studioT('Venster sluiten')}">✕</button></div>
 <div class="modalbody value-layout-body">
  <div class="date-time-template value-layout-preview-wrapper"><div id="value-layout-preview" class="date-time-template-lcd firmware-display" role="img"
    aria-label="${studioT('Voorbeeld hoofdscherm')}"></div>${id==='energy-flow'?`<p data-energy-flow-example hidden>${studioT('Voorbeeldwaarden')}</p>`:''}</div>
  <div class="value-layout-fields">
   ${formats?`<label class="field"><span>${studioT('Indeling')}</span><select data-value-layout-kind>
    ${actionOption(choice.local,studioT(choice.local==='date'?'Datum':'Tijd'),id)}${actionOption('plain',studioT('Alleen waarde'),id)}
   </select></label>`:''}
   ${formats?id==='plain'?'':`<label class="field"><span>${studioT('Weergave')}</span><select data-value-layout-clock-format>
    ${formats.map(([source,label])=>actionOption(source,studioT(label),settings?.clockFormat||formats[0][0])).join('')}
   </select></label>`:`<label class="field"><span>${studioT('Indeling')}</span><select data-value-layout-kind>
    ${renderValueLayoutOptions(c,recommended,id)}
   </select></label>`}
   ${template?templateFields():traffic?trafficFields():id==='power'?bandFields('power'):id==='battery'||id==='plain'?'':iconField()}
   ${['energy-flow','now-playing'].includes(id)?iconField():''}
   ${id==='air-quality'?`<div class="value-layout-limits">
    ${(settings?.thresholds||[800,1000,1400]).map((threshold,i)=>`<label class="field"><span>${studioT('Grens ⟦0⟧ (ppm)',{0:i+1})}</span>
     <input type="number" min="1" step="any" value="${Number.isFinite(threshold)?threshold:''}" data-device-template-threshold="${i}"></label>`).join('')}
    </div>`:''}
   ${template?`<p class="error" role="alert" hidden data-device-template-error></p>`:''}
   ${id!=='plain'&&!template&&id!=='battery'&&battery?`<label class="toggleline"><input type="checkbox" data-value-layout-battery ${showBattery?'checked':''}>
    ${studioT('Accuniveau toevoegen')}</label>`:''}
   ${id!=='plain'&&!template&&(id==='battery'||showBattery&&battery)?bandFields('battery'):''}
   ${bounded?`<div class="value-layout-limits">${id==='countdown'?'':field('min','Ondergrens')}${field('max',
    id==='countdown'?'Totale duur (optioneel)':'Bovengrens')}</div>`:''}
   ${barAppearance?colorScaleFields(barAppearance,c,{includeIcon:false,percentage:true})+
    (!barAppearance.colorScale?designColorField('Kleur','data-value-layout-bar-color',barAppearance):''):''}
   ${id==='volume-ruler'?field('marker','Volumemarkering'):''}
  </div>
  <p class="value-layout-message" role="alert" hidden></p>
 </div>
 <div class="modalfoot"><button type="button" data-value-layout-close>${studioT('Annuleren')}</button>
  <button type="button" id="add-value-layout" class="primary">${studioT('Indeling toevoegen')}</button></div>`;
 renderValueLayoutPreview();
}

function setValueLayoutIcon(icon) {
 valueLayoutSession.icon=icon;
 renderValueLayouts();
 $('[data-value-layout-icon]')?.focus();
}

function setValueBand(kind,index,fields) {
 const settings=valueLayoutSession.settings??={};
 const bands=kind==='battery'?(valueLayoutSession.batteryBands??=[]):(settings.powerBands??=[]);
 bands[index]={...bands[index],...fields};
}

function setTrafficRow(index,fields) {
 const settings=valueLayoutSession.settings??={};
 const rows=settings.trafficRows??=[];
 rows[index]={...rows[index],...fields};
 renderValueLayoutPreview();
}

function insertValueLayout() {
 if(valueLayoutSession?.editor!==editor||!deviceTemplateValid())return;
 const objects=valueLayoutObjects(),items=editor.item.elements;
 const total=items.filter(entry=>!entry.allScreens).length+objects.length+(editor.item.backgroundId||editor.item.background?1:0);
 if(total>40){
  const message=$('#value-layout-picker .value-layout-message');
  message.textContent=studioT('Maximaal 40 onderdelen per hoofdscherm.');
  message.hidden=false;
  return;
 }
 const first=items.length;
 items.push(...objects);
 $('#value-layout-picker').close();
 selectInsertedScreenObjects(first);
}

document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-open-value-layouts],[data-value-layout-close],[data-value-layout-icon],[data-value-layout-reset-icon],[data-value-band-icon],#add-value-layout');
 if(!button||button.disabled)return;
 if(button.hasAttribute('data-open-value-layouts')){
  await openWithEditorCatalogue(button,()=>pickLayoutSource(button,openValueLayouts));
 }else if(button.hasAttribute('data-value-layout-close'))$('#value-layout-picker').close();
 else if(button.hasAttribute('data-value-layout-icon')){
  const session=valueLayoutSession;
  openIconPicker('value-layout-icon',icon=>{
   if(valueLayoutSession!==session||session.editor!==editor)return;
   setValueLayoutIcon(icon);
  });
 }else if(button.hasAttribute('data-value-band-icon')){
  const session=valueLayoutSession,index=Number(button.dataset.valueBandIcon);
  const kind=button.closest('[data-value-band]').dataset.valueBand;
  openIconPicker('value-layout-icon',icon=>{
   if(valueLayoutSession!==session||session.editor!==editor)return;
   setValueBand(kind,index,{icon});
   renderValueLayouts();
   $(`[data-value-band="${kind}"] [data-value-band-icon="${index}"]`)?.focus();
  });
 }else if(button.hasAttribute('data-value-layout-reset-icon')){
  setValueLayoutIcon(undefined);
 }else insertValueLayout();
});

document.addEventListener('change',event=>{
 const source=event.target.dataset.deviceTemplateSource,reverse=event.target.dataset.deviceTemplateReverse;
 if(source||reverse){
  const settings=valueLayoutSession.settings??={};
  if(source){
   if(source==='primary')settings.templateSources={};
   (settings.templateSources??={})[source]=event.target.value;
   renderValueLayouts();
   $(`[data-device-template-source="${source}"]`)?.focus();
  }else{
   (settings.reverse??={})[reverse]=event.target.checked;
   renderValueLayoutPreview();
  }
  return;
 }
 if(event.target.matches('[data-value-layout-clock-format]')){
  (valueLayoutSession.settings??={}).clockFormat=event.target.value;
  renderValueLayoutPreview();
  return;
 }
 if(event.target.matches('[data-traffic-count]')){
  (valueLayoutSession.settings??={}).trafficCount=Number(event.target.value);
  renderValueLayouts();
  $('[data-traffic-count]').focus();
  return;
 }
 if(event.target.matches('[data-traffic-color]')){
  setTrafficRow(Number(event.target.dataset.trafficColor),{colorId:event.target.value||undefined});
  return;
 }
 if(event.target.matches('select[data-traffic-value]')){
  setTrafficRow(Number(event.target.dataset.trafficValue),{value:event.target.value});
  return;
 }
 if(event.target.matches('[data-value-band-color]')){
  const kind=event.target.closest('[data-value-band]').dataset.valueBand;
  setValueBand(kind,Number(event.target.dataset.valueBandColor),{colorId:event.target.value||undefined});
  renderValueLayoutPreview();
  return;
 }
 if(event.target.matches('[data-value-layout-bar-color]')){
  valueLayoutSession.barAppearance.colorId=event.target.value||undefined;
  renderValueLayoutPreview();
  return;
 }

 if(event.target.matches('[data-value-layout-battery]')){
  valueLayoutSession.showBattery=event.target.checked;
  renderValueLayouts();
  $('[data-value-layout-battery]').focus();
  return;
 }
 if(!event.target.matches('[data-value-layout-kind]'))return;
 valueLayoutSession.id=event.target.value;
 delete valueLayoutSession.settings;
 renderValueLayouts();
 $('[data-value-layout-kind]').focus();
});

document.addEventListener('input',event=>{
 if(event.target.matches('[data-device-template-threshold]')){
  const settings=valueLayoutSession.settings??={};
  (settings.thresholds??=[800,1000,1400])[Number(event.target.dataset.deviceTemplateThreshold)]=event.target.valueAsNumber;
  renderValueLayoutPreview();
  return;
 }
 if(event.target.matches('input[data-traffic-value]')){
  setTrafficRow(Number(event.target.dataset.trafficValue),{value:event.target.value});
  return;
 }
 if(event.target.matches('[data-value-band-min]')){
  const kind=event.target.closest('[data-value-band]').dataset.valueBand;
  setValueBand(kind,Number(event.target.dataset.valueBandMin),{min:event.target.valueAsNumber});
  renderValueLayoutPreview();
  return;
 }
 const field=event.target.dataset.valueLayoutSetting;
 if(!field)return;
 (valueLayoutSession.settings??={})[field]=event.target.value===''?null:event.target.valueAsNumber;
 renderValueLayoutPreview();
});
