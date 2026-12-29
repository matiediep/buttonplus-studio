'use strict';

let valueLayoutSession;

// Offer all readable sources before choosing the presentation.
function pickLayoutSource(opener, applyChoice, {accepts=capability=>capability.getable,addMqtt=addScreenMqttValue,target='screen'}={}) {
 const choices=deviceChoices(pickerDevices(),accepts,true);
 if(target==='screen')for(const choice of choices){
  const templates=DeviceTemplates.available(choice.capability);
  if(templates.length)choice.search+=' '+deviceSearchText(templates.map(({name})=>name+' '+studioT(name)).join(' '));
 }
 const panelValues=panelValueChoices(accepts);
 for(const entry of panelValues){
  if(['date','time'].includes(entry.capability.id))entry.local=entry.capability.id;
 }
 showDevicePicker({opener,editor,choices,reading:true,kind:'screen-value',variables:variableChoices(),panelValues,
  sourceKind:choices.length?'devices':'panel',title:studioT('Kies een waarde'),
  addMqtt:mqttValueBroker(target)?addMqtt:null,applyChoice,redrawOnChoose:false});
}

/** Choose the presentation before creating anything in the current design. */
function chooseIconPresentation(opener){
 const owner=editor,button=opener.dataset.addIcon==='button';
 const dialog=document.createElement('dialog');
 dialog.className='panel-exit';
 dialog.setAttribute('aria-labelledby','icon-presentation-title');
 dialog.innerHTML=`<form method="dialog">
  <div class="modalhead"><h2 id="icon-presentation-title">${studioT('Icoon toevoegen')}</h2>
   <button value="cancel" aria-label="${studioT('Annuleren')}">✕</button></div>
  <div class="modalbody dynamic-fields">
   <button value="fixed">${studioT('Vast icoon')}</button>
   <button value="icon">${studioT('Icoon op basis van een waarde')}</button>
   <button value="both">${studioT('Icoon met label op basis van een waarde')}</button>
  </div></form>`;
 dialog.addEventListener('close',()=>{
  const show=dialog.returnValue;
  dialog.remove();
  if(!owner||owner!==editor||!opener.isConnected)return;
  if(show==='fixed')return openIconPicker(button?'layout-add-icon':'new');
  if(show!=='icon'&&show!=='both')return;
  const target=button?'free-value-new':'screen-icon';
  const insert=choice=>insertDynamicIcon(button,show,choice);
  const addMqtt=()=>{
   const choice=mqttLayoutSource(target);
   if(choice)insert(choice);
  };
  openWithEditorCatalogue(opener,()=>pickLayoutSource(opener,insert,{accepts:DisplayModel.isReadableValue,target,addMqtt}));
 },{once:true});
 document.body.append(dialog);
 dialog.showModal();
}

/** Use the regular value object and expose its rule editor immediately. */
function insertDynamicIcon(button,show,{value,capability,mqtt}){
 if(!button){
  const screen=editor.item;
  if(screen.elements.filter(e=>!e.allScreens).length+(screen.backgroundId||screen.background?1:0)>=40){
   toast(studioT('Maximaal 40 onderdelen per hoofdscherm.'));
   return;
  }
 }
 const props={source:value,textFit:DisplayModel.defaultTextFit(capability?.type),
  dynamicStyle:newDynamicStyle(capability,show),...(mqtt?{valueFormat:'raw'}:{})};
 if(button)addFreeField('value',props);
 else addScreenElement({...plainScreenValue(value),...props});
 const field=mqtt?'[data-mqtt-field="topic"]':'[data-dyn="show"]';
 const control=$(`:is(#modal[open],.compose-screen,#module-settings) ${field}`);
 revealEditorSection(control);
 control?.focus();
}

// A bare reading uses the same dimensions for every source.
function plainScreenValue(source){
 return {type:'value',source,text:'',x:10,y:45,width:45,boxHeight:52,fontFamily:'inter',fontPixels:'auto',align:1,showUnit:true};
}

// MQTT topics are configured in the object editor before a reading is available.
function mqttLayoutSource(target){
 const broker=mqttValueBroker(target);
 if(!broker)return;
 const config={...mqttDefault(),broker:broker.brokerid};
 return {value:MqttModel.encode(config),capability:config,mqtt:true};
}

/** Add a plain MQTT reading using the same source defaults as dynamic icons. */
function addScreenMqttValue(){
 const choice=mqttLayoutSource('screen');
 if(choice)addScreenElement({...plainScreenValue(choice.value),valueFormat:'raw',textFit:DisplayModel.defaultTextFit(choice.capability.type)});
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

// Keep presentation choices local to the picker. The design stores ordinary value rules.
function statusPresentation(){
 const session=valueLayoutSession;
 if(session.id!=='status'||session.choice.capability.type!=='boolean')return null;
 if(!session.status){
  const [,glyph,caption]=ValueLayouts.elements('status',session.choice,{},studioT);
  const rows=[true,false].map(active=>{
   const value=String(active),label=studioT(active?'Aan':'Uit');
   const face=glyph.nativeMedia.options.find(option=>option.value===value);
   const original=caption.nativeMedia.options.find(option=>option.value===value).text;
   return {value,label,original,text:original,icon:face.icon,color:face.color};
  });
  session.status={mode:'default',rows,withIcons:true};
 }
 return session.status;
}

// Translate presets without touching the actual source value or custom text.
function statusCaption(row,mode){
 if(mode==='custom')return DisplayModel.iconValueKey(row.text.trim());
 if(mode==='yes')return studioT(row.value==='true'?'Ja':'Nee');
 return mode==='switch'?row.label:row.original;
}

// Enforce the panel's text limits in both the preview and the insert action.
function validStatusText(status){
 return status?.mode!=='custom'||status.rows.every(row=>statusCaption(row,status.mode));
}

// Use the existing true/false mappings, retaining the title, unknown state and optional battery.
function applyStatusPresentation(objects,status){
 const [title,glyph,caption,...extra]=objects;
 for(const row of status.rows){
  glyph.nativeMedia.options.find(option=>option.value===row.value).icon=row.icon;
  caption.nativeMedia.options.find(option=>option.value===row.value).text=statusCaption(row,status.mode)||'—';
 }
 if(status.mode==='icons'){
  glyph.x=(100-glyph.width)/2;
  return [title,glyph,...extra];
 }
 if(!status.withIcons){
  Object.assign(caption,{x:title.x,width:title.width,textAlign:'center'});
  return [title,caption,...extra];
 }
 return objects;
}

// Present both states together, including the source-specific defaults for locks and contacts.
function statusFields(status){
 const {mode,rows,withIcons}=status;
 const modes=[['default',rows.map(row=>row.original).join(' / ')]];
 if(rows.some(row=>row.original!==row.label))modes.push(['switch',rows.map(row=>row.label).join(' / ')]);
 modes.push(['yes',studioT('Ja')+' / '+studioT('Nee')],['custom',studioT('Eigen tekst')],['icons',studioT('Alleen iconen')]);
 const icons=mode==='icons'||withIcons;
 return `<label class="field"><span>${studioT('Weergave')}</span><select data-status-mode>
  ${modes.map(([id,label])=>actionOption(id,label,mode)).join('')}</select></label>
  ${mode==='icons'?'':`<label class="toggleline"><input type="checkbox" data-status-icons ${withIcons?'checked':''}>${studioT('Icoon naast de tekst')}</label>`}
  ${icons||mode==='custom'?`<div class="status-choices">${rows.map(row=>`<fieldset class="field">
   <legend>${esc(row.label)}</legend>
   ${mode==='custom'?`<div class="emoji-field"><input type="text" maxlength="48" required data-status-text="${row.value}" aria-label="${esc(studioT('Tekst')+' · '+row.label)}" value="${esc(row.text)}">${emojiFieldButton()}</div>`:''}
   ${icons?`<button type="button" aria-haspopup="dialog" data-status-icon="${row.value}">${iconImage(row.icon,row.color)} ${studioT('Icoon wijzigen')}</button>`:''}
  </fieldset>`).join('')}</div>`:''}
  <p class="error" data-status-error role="alert" hidden>${studioT('Vul voor beide standen een geldige tekst in (maximaal 48 bytes per tekst).')}</p>`;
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
 const status=statusPresentation();
 const objects=ValueLayouts.elements(id,choice,{...settings,icon:status?undefined:icon,batteryBands,barAppearance,
  battery:showBattery&&id!=='battery'?battery:null},studioT);
 return status?applyStatusPresentation(objects,status):objects;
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
 const status=statusPresentation();
 const validStatus=validStatusText(status);
 if(status){
  $('[data-status-error]').hidden=validStatus;
  if(status.mode==='custom')for(const row of status.rows)
   $(`[data-status-text="${row.value}"]`).setAttribute('aria-invalid',String(!statusCaption(row,status.mode)));
 }
 const enabled=validStatus&&!templateMessage&&validPower&&(!batteryError||validBattery)&&validTraffic&&validBarColors&&(!hasLimits||Number.isFinite(min)&&Number.isFinite(max)&&min<max)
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
 }else if(status?.sample!==undefined){
  const sample={...choice.capability,value:status.sample};
  preview.innerHTML=valueLayoutObjects().map(element=>elementHTML(element,null,true,
   item=>item.source===choice.value?sample:capabilityFor(item))).join('');
  // A live refresh must not overwrite the simulated state.
  for(const node of preview.querySelectorAll('[data-preview-source]'))
   if(node.dataset.previewSource===choice.value)node.removeAttribute('data-preview-source');
 }else preview.innerHTML=valueLayoutObjects().map(element=>elementHTML(element)).join('');
 preview.setAttribute('aria-label',studioT(showExample?'Voorbeeld met voorbeeldwaarden':'Voorbeeld hoofdscherm'));
 const exampleLabel=$('[data-energy-flow-example]');
 if(exampleLabel)exampleLabel.hidden=!showExample;
 $('#add-value-layout').disabled=!enabled;
}

function renderValueLayouts() {
 const {choice,id,settings,icon,battery,showBattery}=valueLayoutSession,c=choice.capability;
 const {recommended}=valueLayoutSession,status=statusPresentation();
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
    aria-label="${studioT('Voorbeeld hoofdscherm')}"></div>
   ${status?`<label class="field status-sample"><span>${studioT('Voorbeeld')}</span><select data-status-sample>
    ${actionOption('',studioT('Actuele bronwaarde'),String(status.sample??''))}
    ${status.rows.map(row=>actionOption(row.value,row.label,String(status.sample))).join('')}</select></label>`:''}${id==='energy-flow'?`<p data-energy-flow-example hidden>${studioT('Voorbeeldwaarden')}</p>`:''}</div>
  <div class="value-layout-fields">
   ${formats?`<label class="field"><span>${studioT('Indeling')}</span><select data-value-layout-kind>
    ${actionOption(choice.local,studioT(choice.local==='date'?'Datum':'Tijd'),id)}${actionOption('plain',studioT('Alleen waarde'),id)}
   </select></label>`:''}
   ${formats?id==='plain'?'':`<label class="field"><span>${studioT('Weergave')}</span><select data-value-layout-clock-format>
    ${formats.map(([source,label])=>actionOption(source,studioT(label),settings?.clockFormat||formats[0][0])).join('')}
   </select></label>`:`<label class="field"><span>${studioT('Indeling')}</span><select data-value-layout-kind>
    ${renderValueLayoutOptions(c,recommended,id)}
   </select></label>`}
   ${status?statusFields(status):template?templateFields():traffic?trafficFields():id==='power'?bandFields('power'):id==='battery'||id==='plain'?'':iconField()}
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
 if(valueLayoutSession.id==='status'&&!validStatusText(valueLayoutSession.status))return;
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
 const button=event.target.closest('[data-add-icon],[data-open-value-layouts],[data-value-layout-close],[data-status-icon],[data-value-layout-icon],[data-value-layout-reset-icon],[data-value-band-icon],#add-value-layout');
 if(!button||button.disabled)return;
 if(button.hasAttribute('data-add-icon'))return chooseIconPresentation(button);
 if(button.hasAttribute('data-open-value-layouts')){
  await openWithEditorCatalogue(button,()=>pickLayoutSource(button,openValueLayouts));
 }else if(button.hasAttribute('data-value-layout-close'))$('#value-layout-picker').close();
 else if(button.hasAttribute('data-status-icon')){
  const session=valueLayoutSession,status=statusPresentation();
  const row=status.rows.find(entry=>entry.value===button.dataset.statusIcon);
  openIconPicker('value-layout-icon',icon=>{
   if(valueLayoutSession!==session||session.editor!==editor||statusPresentation()!==status)return;
   row.icon=icon;
   renderValueLayouts();
   $(`[data-status-icon="${row.value}"]`)?.focus();
  });
 }else if(button.hasAttribute('data-value-layout-icon')){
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
 if(event.target.matches('[data-status-sample]')){
  statusPresentation().sample=event.target.value===''?undefined:event.target.value==='true';
  renderValueLayoutPreview();
  return;
 }
 if(event.target.matches('[data-status-mode],[data-status-icons]')){
  const status=statusPresentation(),mode=event.target.matches('[data-status-mode]');
  if(mode)status.mode=event.target.value;
  else status.withIcons=event.target.checked;
  renderValueLayouts();
  $(mode?'[data-status-mode]':'[data-status-icons]').focus();
  return;
 }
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
 if(event.target.matches('[data-status-text]')){
  const row=statusPresentation().rows.find(entry=>entry.value===event.target.dataset.statusText);
  row.text=event.target.value;
  renderValueLayoutPreview();
  return;
 }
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
