function openNewModuleChoice() {
 modal(studioT('Nieuw knopscherm'), '',
  '<div class="choices"><button type="button" data-module-create-manual>' +
   studioT('Handmatig maken') + '</button><button type="button" data-device-picker="new-module-device">' +
   studioT('Vanuit een Homey-apparaat') + '</button></div>',
  '<button type="button" data-action="close">' + studioT('Annuleren') + '</button>');
}

// Present the supported functions and layouts for the chosen device.
function configureDeviceModule(deviceId, capabilityId) {
 const device = catalog.devices.find(item => item.id === deviceId);
 const capabilities = device?.capabilities.filter(item => availableModuleLayouts(item).length);
 if (!capabilities?.length) return;
 const switchCapability = capabilities.find(item => item.id === 'onoff' && supportsSwitchAction(item,'off'));
 const capability = capabilities.find(item => item.id === capabilityId) ?? switchCapability ?? capabilities[0];
 const layouts = availableModuleLayouts(capability);
 const captions = {
  left:'Wisselen met de linkerknop',
  right:'Wisselen met de rechterknop',
  'switch-pair':'Links aan, rechts uit',
  'adjust-pair':'Twee knoppen voor verlagen en verhogen',
  'cover-pair':'Links openen, rechts sluiten',
  'read-left':'Waarde links tonen',
  'read-right':'Waarde rechts tonen',
 };
 const form = '<label class="field"><span>' + studioT('Apparaatfunctie') + '</span>' +
  '<select data-module-create-capability>' +
  capabilities.map(item => actionOption(item.id,pickerFunctionTitle(device,item,false),capability.id)).join('') + '</select></label>' +
  '<label class="field"><span>' + studioT('Knopindeling') + '</span>' +
  '<select data-module-create-layout>' +
  layouts.map(layout => actionOption(layout,studioT(captions[layout]),layouts[0])).join('') + '</select></label>';
 const zone = catalog.zones?.find(item => item.id === device.zone)?.name;
 modal(studioT('Knopscherm vanuit apparaat'), [device.name,zone].filter(Boolean).join(' · '), form,
  '<button type="button" data-device-picker="new-module-device">' + studioT('Ander apparaat kiezen') + '</button>' +
  '<button type="button" class="primary" data-module-create-review="' + esc(deviceId) + '">' +
   studioT('Verder') + '</button>');
 const choice = $('[data-module-create-capability]');
 choice.addEventListener('change', () => {
  configureDeviceModule(deviceId,choice.value);
 });
 choice.focus();
}

document.addEventListener('click', event => {
 const button = event.target.closest('[data-module-create-manual],[data-module-create-review]');
 if (!button) return;
 if (button.hasAttribute('data-module-create-manual')) {
  editDesign(null,'modules',true);
  return;
 }
 const device = catalog.devices.find(item => item.id === button.dataset.moduleCreateReview);
 const capability = device?.capabilities.find(item => item.id === $('[data-module-create-capability]')?.value);
 const layout = $('[data-module-create-layout]')?.value;
 const zone = catalog.zones?.find(item => item.id === device?.zone)?.name;
 const draft = capability && ButtonFaces.deviceModuleDraft(device,capability,layout,zone,studioT);
 if (!draft) return;
 // Only an empty pair selected in the panel can receive a new device design.
 const inPanel=typeof view!=='undefined'&&view==='config';
 if(inPanel){
  const part=panelPart(panel(),page(),panelDesign.slot);
  if(part.slot<0||part.template||part.design)return;
  prepareDesignDraft(null,'modules',true,draft);
  editor.placement={panel:panel().id,page:page().id,slot:part.slot};
  editor.inlineKey=true;
  editor.moduleGroup='display';
  panelDesign.mode='edit';
  panelDesign.slot=2+part.slot*2+buttonActionSide();
  editorRender();
 }else editDesign(null,'modules',true,draft);
});

function canSimulateModuleState(module) {
 const side = editor.moduleSide ?? 0;
 return !ButtonFaces.isMeasurement(module,side) && ButtonFaces.hasStates(module,side);
}

function moduleCopyButton() {
 const toRight = (editor.moduleSide ?? 0) === 0;
 return `<button type="button" data-copy-module-side>${studioT(toRight ? "Kopieer naar rechts" : "Kopieer naar links")}</button>`;
}

const moduleSideDefaults = {
 actions:'none',doubleActions:'none',tripleActions:'none',longpressActions:'none',
 actionTemplates:null,holdSteps:null,
 topLabels:'',textsOn:null,icons:null,iconsOn:null,iconColors:null,iconColorsOn:null,
 faceColors:null,faceColorsOn:null,facePulseColors:null,ledColors:{on:null,off:null},
 buttonLayouts:null,measurements:null,nativeViews:null,backgroundIds:null,
};

/** Copy every editable side field, including layouts, while retaining the other side. */
function copyButtonFields(from,source,to,target,appearanceOnly=false){
 const names=['left','right'];
 to[names[target]]=from[names[source]]||'';
 for(const [field,empty] of Object.entries(moduleSideDefaults)){
  if(appearanceOnly&&!['topLabels','textsOn','icons','iconsOn','iconColors','iconColorsOn','faceColors','faceColorsOn','facePulseColors','buttonLayouts','measurements','backgroundIds'].includes(field))continue;
  if(field!=='topLabels'&&!from[field]&&!to[field])continue;
  if(field==='topLabels')to.topLabels??=DisplayModel.topLabels(to);
  to[field]??=[structuredClone(empty),structuredClone(empty)];
  const value=field==='topLabels'&&!from.topLabels?DisplayModel.topLabels(from)[source]:from[field]?.[source];
  to[field][target]=structuredClone(value===undefined?empty:value);
 }
}

/** Match the selected HA entity before considering the class of its parent device. */
function deviceButtonIcon(device,capability){
 const [kind,domain,entity]=capability.id.split('.');
 const ha=entity&&/^ha-(device|entity):/.test(device.id);
 if(ha&&domain==='media_player'){
  const status=device.capabilities.find(item=>item.id==='state.media_player.'+entity);
  return status?.mediaClass==='tv'?'tv':'speaker';
 }
 const category=ha?domain:DevicePages.deviceClass(device);
 const icons={
  light:'bulb','hue-room':'bulb',socket:'plug',switch:'power',input_boolean:'power',fan:'fan',
  speaker:'speaker',receiver:'speaker',amplifier:'speaker',mediaplayer:'speaker',tv:'tv',settopbox:'tv',
  thermostat:'temperature',climate:'temperature',heater:'heat',airconditioning:'airco',
  vacuumcleaner:'robot-vacuum',cover:'blinds',window_coverings:'blinds',blinds:'blinds',
  curtains:'curtains-open',shutter:'shutter-open',shade:'roller-shade',sunshade:'awning-half',
  evcharger:'charging',camera:'camera',lock:'lock',alarm:'alarm',
 };
 if(Object.hasOwn(icons,category))return icons[category];
 if(DevicePages.isLightRoom(device.id)||device.capabilities.some(item=>/^(dim|light_hue|light_temperature)(\.|$)/.test(item.id)))return 'bulb';
 if(kind==='volume_set'||kind.startsWith('speaker_'))return 'speaker';
 if(kind.startsWith('windowcoverings_'))return 'blinds';
 return kind==='target_temperature'?'temperature':'power';
}

/** Initialise an empty bar key once. Keep existing artwork, other gestures and the adjacent key intact. */
function applyDeviceButtonAppearance(bar,side,gesture,target,capability,type){
 const layout=bar.buttonLayouts?.[side];
 if(bar[side?'right':'left']||bar.topLabels?.[side]||ButtonFaces.topLabel(bar,side)||
    layout&&(layout.type!==1||layout.color||layout.size&&layout.size!=='auto'||
     layout.fontFamily&&layout.fontFamily!==ButtonFaces.defaultFontFamily)||
    ['textsOn','icons','iconsOn','iconColors','iconColorsOn','faceColors','faceColorsOn','facePulseColors',
     'measurements','nativeViews','backgroundIds'].some(field=>bar[field]?.[side])||
    mainClickTypes.some(([key])=>key!==gesture&&ButtonFaces.action(bar,side,key)!=='none'))return;
 const id=target.split('|')[0];
 const device=catalog.devices.find(item=>item.id===id);
 if(!device||!capability)return;
 const label=DevicePages.shortcutLabel(String(device.name||''))||DevicePages.shortcutLabel(String(capability.title||''));
 const icon=deviceButtonIcon(device,capability);
 const active=icon==='bulb'?'bulb-on':icon;
 const onColor=icon==='bulb'?'#FFDE65':'#87F1A5';
 const face={topLabels:[label],icons:[type==='on'?active:icon],
  iconColors:[type==='on'?onColor:icon==='power'?'#FF8C86':'#83D9FF'],
  buttonLayouts:[label?{...ButtonFaces.newLayout(3),labelSize:'auto'}:ButtonFaces.newLayout(2)]};
 if(type==='toggle'){
  face.iconsOn=[active];
  face.iconColorsOn=[onColor];
 }
 copyButtonFields(face,0,bar,side,true);
}

/** Use the panel return arrow without replacing the primary face for an extra gesture. */
function applyBackButtonAppearance(bar,side,gesture){
 if(gesture!=='click'&&(ButtonFaces.action(bar,side)!=='none'||bar[side?'right':'left']||
    bar.icons?.[side]||ButtonFaces.topLabel(bar,side)||bar.buttonLayouts?.[side]?.type===5||
    bar.measurements?.[side]||bar.backgroundIds?.[side]))return;
 const arrow={icons:['back'],iconColors:['#FFC38D'],topLabels:[''],buttonLayouts:[ButtonFaces.newLayout(2)]};
 copyButtonFields(arrow,0,bar,side,true);
}

function copySelectedModuleSide() {
 const source = editor.moduleSide ?? 0;
 const target = 1-source;
 const module = editor.item;
 copyButtonFields(module,source,module,target);
 if (editor.usageDrafts) editor.usageDrafts[target] = structuredClone(editor.usageDrafts[source]);
 redrawEditorAt('[data-copy-module-side]');
}

/** Restore every field of one physical button without changing the adjacent button. */
function resetModuleSide(module,side) {
 const legacyLabel = module.top ?? '';
 module.topLabels ??= [legacyLabel,legacyLabel];
 module.ledColors ??= [null,null];
 module.buttonLayouts ??= [null,null];
 module[side ? 'right' : 'left'] = '';
 for (const [field,value] of Object.entries(moduleSideDefaults)) {
  if (module[field]) module[field][side] = structuredClone(value);
 }
 module.buttonLayouts[side] = ButtonFaces.newLayout();
}

/** Reset the selected side to a new button with the layout chooser open. */
function clearSelectedModuleSide() {
 const side = editor.moduleSide ?? 0;
 const module = editor.item;
 resetModuleSide(module,side);
 if (editor.usageDrafts) editor.usageDrafts[side] = {};
 if (editor.screenSections) delete editor.screenSections[`module-${side}`];
 editor.ledPreview = 'auto';
 redrawEditorAt('[data-clear-module-side]');
}

/** Keep the optional background as the only removable layer in a fixed layout. */
function fixedButtonTrash(){
 return screenTrashButton(0,'data-fixed-trash data-remove-button-background');
}

/** Match the visible content, leaving the space around text and icons for the background. */
function fixedButtonHit(screen,x,y,hasBackground,measurement){
 const contains=box=>{
  return x>=box.left&&x<box.right&&y>=box.top&&y<box.bottom;
 };
 const top=screen.querySelector('.mini-top');
 const label=top&&contains(top.getBoundingClientRect());
 const row=label?top:screen.querySelector('.mini-bottom');
 if(!row)return null;
 if(!label&&Array.from(row.querySelectorAll('img')).some(img=>contains(img.getBoundingClientRect())))return 'icon';
 if(hasBackground){
  const fitted=row.querySelector('.display-text');
  if(fitted){
   if(!contains(fitted.getBoundingClientRect()))return 'background';
  }else{
   const range=document.createRange();
   const content=row.querySelector('span')||row;
   const hit=Array.from(content.childNodes).some(node=>{
    if(node.nodeType!==3||!node.textContent.trim())return false;
    range.selectNodeContents(node);
    return Array.from(range.getClientRects()).some(contains);
   });
   if(!hit)return 'background';
  }
 }
 if(label)return 'label';
 if(measurement)return 'value';
 return row.querySelector('img')?'icon':'text';
}

/** Reflect the open inspector in the preview and toolbar, including after a redraw. */
function syncFixedButtonSelection(){
 if(editor?.kind!=='modules')return;
 const side=buttonActionSide();
 const root=document.querySelector(editor.inlineKey&&!editor.drawTemplateButton?'#app':'#modal');
 const trash=root?.querySelector('[data-fixed-trash]');
 if(!trash)return;
 const active=editor.moduleGroup==='display'&&(!editor.placement?.defaultButton||editor.defaultTab==='style');
 const section=active&&root.querySelector('details[name="screen-editor-module-'+side+'"][open]');
 const part=section?.dataset?.screenSection;
 const background=part==='background'&&!!editor.item.backgroundIds?.[side];
 trash.disabled=!background;
 trash.title=studioT(background?'Achtergrond verwijderen':'Onderdeel verwijderen');
 trash.setAttribute('aria-label',trash.title);
 const screen=root.querySelector(fixedButtonScreen);
 if(!screen)return;
 const label=part==='text'&&screen.querySelector('.mini-top')&&
  (editor.fixedLabel||!section.querySelector('[data-face-text]'));
 screen.dataset.fixedPart=label?'label':part==='background'&&!background?'':part||'';
}

const fixedButtonScreen='.default-button-preview .mini-screen, .module-editor-preview [data-module-preview-select][aria-pressed="true"], [data-compose-canvas] .preview-key[data-action="compose-select"][aria-pressed="true"] .mini-screen';

/** Focus the same section for a direct panel click and an already open layout. */
function focusFixedButtonPart(root,side,part){
 const section=root?.querySelector('details[name="screen-editor-module-'+side+'"][data-screen-section="'+(part==='label'?'text':part)+'"]');
 if(!section)return false;
 if(editor.placement?.defaultButton)showDefaultButtonTab('style');
 editor.fixedLabel=part==='label';
 section.open=true;
 const mode=modulePreviewOn(editor.item,side)?'on':'off';
 const field=part==='label'?'[data-top-label],[data-measure-style="topLabel"]':
  part==='text'?'[data-face-text="'+mode+'"]':part==='icon'?'[data-value="module-'+side+'-'+mode+'"]':'summary';
 const target=section.querySelector(field)||section.querySelector('summary');
 target.focus({preventScroll:true});
 if(!editor.placement){
  section.querySelector('summary').scrollIntoView({block:'nearest'});
  target.scrollIntoView({block:'nearest'});
 }
 syncFixedButtonSelection();
 return true;
}

/** Handle fixed fields in an open editor before the surrounding button can change the selection. */
document.addEventListener('click',event=>{
 if(editor?.kind!=='modules'||editor.moduleGroup!=='display')return;
 const screen=event.target.closest(fixedButtonScreen);
 const side=buttonActionSide();
 if(!screen||activeFreeButtonLayout(editor.item,side))return;
 const part=fixedButtonHit(screen,event.clientX,event.clientY,editor.item.backgroundIds?.[side],ButtonFaces.measurement(editor.item,side));
 if(!part||!focusFixedButtonPart(screen.closest('#app,#modal'),side,part))return;
 event.preventDefault();
 event.stopPropagation();
},true);

document.addEventListener('toggle',event=>{
 if(event.target.matches?.('details[name^="screen-editor-module-"]')&&event.target.isConnected)syncFixedButtonSelection();
},true);

function moduleEditorPreview(module) {
 const side = buttonActionSide();
 return `${freeButtonAddMenu(module,side)}
 <div class="module-editor-workspace">
  ${moduleEditorScreenPreview(module,side)}
  ${activeFreeButtonLayout(module,side)?'':fixedButtonTrash()}
  <div class="screen-side-links" role="group" aria-label="${studioT('Knop kiezen')}">
   ${[0,1].map(index=>`<button type="button" data-module-side="${index}" aria-controls="module-settings"
    aria-pressed="${index===side}">${studioT(index?'Rechterknop':'Linkerknop')}</button>`).join('')}
  </div>
  <details class="module-options"><summary>${studioT('Meer opties')}</summary>
  <div class="module-side-tools">
   ${moduleCopyButton()}<button type="button" class="danger" data-clear-module-side>${studioT("Knop leegmaken")}</button>
  </div></details>
 </div>`;
}

// Keep the selected controls visible when selecting an object or revealing an invalid field.
function selectModuleGroup(group) {
 editor.moduleGroup=group;
 const panel=document.querySelector('#module-settings');
 if(!panel)return;
 for(const button of panel.querySelectorAll('[data-module-group]'))button.setAttribute('aria-pressed',String(button.dataset.moduleGroup===group));
 for(const section of panel.querySelectorAll('[data-module-panel]'))section.hidden=section.dataset.modulePanel!==group;
 syncFixedButtonSelection();
}

/** Show the layout choice before the fields specific to that layout. */
function moduleEditor(module) {
 const side = buttonActionSide();
 const measurement = ButtonFaces.measurement(module, side);
 const group=editor.moduleGroup??'actions';
 const lighting=()=>measurement
  ? `<p class="muted">${studioT("Bij een waarde blijft het statuslampje uit.")}</p>`
  : buttonStatusEditor(module,side);
 if(editor.inlineKey&&group==='lighting')return lighting();
 const free=activeFreeButtonLayout(module,side);
 const pageDefault=editor.placement?.defaultButton;
 const layoutSettings=measurement?measurementLayoutSections(module,side,measurement):
  free?[]:fixedButtonLayoutSections(module,side);
 const valueSettings = measurement ? [['value','Waarde-instellingen',moduleValueSettings(measurement,side)]] : [];
 const sections=[...valueSettings,...layoutSettings];
 if(!pageDefault)sections.unshift(['display',editor.drawTemplateButton?'Indeling paginaknop':'Schermindeling',buttonLayoutChoice(module,side)]);
 const display=(sections.length?screenEditorSections(`module-${side}`,sections):'')+
  (free?freeButtonFields(free,side):'');
 if(editor.inlineKey)return display;
 const actions=assignedButtonSections(module,side);
 const count=actions.filter(([id])=>ButtonFaces.action(module,side,id)!=='none').length;
 const groups=[['actions','Acties'],['display','Weergave'],['lighting','Statuslampje']];
 return `<section id="module-settings" class="screen-side-properties" aria-labelledby="module-side-title">
  <div class="module-heading"><h3 id="module-side-title">${studioT(side?'Rechterknop':'Linkerknop')}</h3>
   <small>${studioT('⟦0⟧ van 4 ingesteld',{0:count})}</small></div>
  <div class="module-groups" role="group" aria-labelledby="module-side-title">
   ${groups.map(([id,label])=>`<button type="button" data-module-group="${id}" aria-pressed="${group===id}" aria-controls="module-${id}">${studioT(label)}</button>`).join('')}
  </div>
  <p id="module-settings-error" class="module-settings-error" role="alert" hidden></p>
  <div data-module-panel="actions" id="module-actions" ${group==='actions'?'':'hidden'}>
   ${screenEditorSections(`module-actions-${side}`,actions,{openFirst:false})}
  </div>
  <div data-module-panel="display" id="module-display" ${group==='display'?'':'hidden'}>
  ${display}
  </div>
  <div data-module-panel="lighting" id="module-lighting" ${group==='lighting'?'':'hidden'}>${lighting()}</div>
 </section>`;
}

function moduleValueSettings(measure, side) {
 const capability=capabilityFor(measure);
 const attr=key=>`data-measure-change="${key}" data-side="${side}"`;
 const source=valueSourceEditor('module-value',measure.source);
 const mqtt=MqttModel.isMqtt(measure.source);
 const numeric=!capability || capability.type==='number';
 return source + (numeric ?
  readingUnitFields(measure,attr('unit'),`data-measure-input="unit" data-side="${side}" maxlength="16"`,false) +
  readingRoundingField(measure.decimals,attr('decimals')) : '') +
  (mqtt ? '' : readingValueFormatField(measure,attr('valueFormat')));
}

function buttonMeasurementLayout(module,side) {
 const value=ButtonFaces.measurement(module,side);
 if(!value)return null;
 return value.showTopLabel || ButtonFaces.topLabel(module,side) ? 'value-with-label' : 'value';
}

function measurementLayoutSections(module,side,value) {
 const hasLabel=buttonMeasurementLayout(module,side)==='value-with-label';
 const topLabel=hasLabel?`<label class="field"><span>${studioT('Bovenlabel')}</span>
  <textarea rows="2" data-measure-style="topLabel" maxlength="24">${esc(ButtonFaces.topLabel(module,side))}</textarea></label>`:'';
 const labelStyle=hasLabel?`<h4>${studioT('Bovenlabel')}</h4>`+
  textFontFields({size:value.labelSize??18,fontFamily:value.labelFontFamily},50,
   'data-measure-style="labelSize"','data-measure-style="labelFontFamily"')+textFitFields(value,'measure','labelFit'):'';
 return [
  ...(hasLabel?[['text','Tekst',topLabel]]:[]),
  ['text-style','Tekstopmaak',textFontFields(value,160,'data-measure-style="size"','data-measure-style="fontFamily"')+textFitFields(value,'measure')+labelStyle],
  ['icon','Icoon',valueIconFields(value,false)],
  ['color','Kleur',designColorField('Tekstkleur','data-measure-style="textColorId"',value,'textColor')+
   colorScaleFields(value,capabilityFor(value),{hasLabel,includeIcon:false})],
  ['background','Achtergrond',moduleBackgroundFields(module,side)],
 ];
}

function setButtonMeasurementLayout(module,side,withLabel) {
 const current=ButtonFaces.measurement(module,side);
 const draft=(editor.usageDrafts??=[{},{}])[side];
 const value=current??draft.measurement??ButtonFaces.measurementDraft('',withLabel?ButtonFaces.topLabel(module,side):'');
 if(withLabel&&editor.defaultButton)fitDefaultButtonLabel(value);
 else if(withLabel&&!value.showTopLabel&&!value.topLabel)value.labelFit??=DisplayModel.defaultTextFit('label');
 const label=current?ButtonFaces.topLabel(module,side):value.topLabel;
 if(withLabel) {
  value.topLabel=(value.showTopLabel?label:label||draft.topLabel)||'';
  if(editor.defaultButton&&!value.topLabel)value.topLabel=DevicePages.shortcutLabel(editor.defaultName)||'→';
  value.showTopLabel=true;
 } else {
  if(label || value.showTopLabel)draft.topLabel=label;
  value.topLabel='';
  delete value.showTopLabel;
 }
 setSideField(module,'measurements',side,value);
}

function clearButtonMeasurementLayout(module,side) {
 const value=ButtonFaces.measurement(module,side);
 if(!value)return;
 const draft=(editor.usageDrafts??=[{},{}])[side];
 draft.measurement=value.topLabel===undefined?{...value,topLabel:ButtonFaces.topLabel(module,side)}:value;
 setSideField(module,'measurements',side,null);
}

function setSideField(module, field, side, value) {
 module[field] ??= [null,null];
 module[field][side] = value;
}

function selectModuleSide(side, control) {
 const free=activeFreeButtonLayout(editor.item,side);
 if (buttonActionSide()===side && !free) return;
 editor.moduleSide=side;
 if (free) {
  (editor.freeFields??=[-1,-1])[side]=-1;
  if(editor.freeMulti)editor.freeMulti[side]=null;
 }
 const selector=control.hasAttribute('data-module-side')?'data-module-side':'data-module-preview-select';
 redrawEditorAt(`[${selector}="${side}"]`);
}

document.addEventListener('click', event => {
 if (editor?.kind !== 'modules') return;
 const group=event.target.closest('[data-module-group]');
 if(group){selectModuleGroup(group.dataset.moduleGroup);return;}
 if (event.target.closest('[data-copy-module-side]')) {
  copySelectedModuleSide();
  return;
 }
 if (event.target.closest('[data-clear-module-side]')) {
  clearSelectedModuleSide();
  return;
 }
 const button = event.target.closest('[data-module-preview-select],[data-module-side]');
 if (button) selectModuleSide(Number(button.dataset.moduleSide ?? button.dataset.modulePreviewSelect),button);
});

document.addEventListener('keydown', event => {
 const button = event.target.closest('[data-module-preview-select],[data-module-side]');
 if (!button || editor?.kind !== 'modules') return;
 const side = {ArrowLeft:0,Home:0,ArrowRight:1,End:1}[event.key];
 if (side === undefined) return;
 event.preventDefault();
 selectModuleSide(side,button);
});

document.addEventListener('change', event => {
 if (editor?.kind !== 'modules') return;
 const input = event.target;
 const {side, faceColor, facePulse, measureChange} = input.dataset;
 if (side === undefined) return;
 const index = Number(side);
 const module = editor.item;
 if (faceColor !== undefined) {
  editableLayout(module,index);
  setSideField(module, faceColor === 'on' ? 'faceColorsOn' : 'faceColors', index, input.value);
  if (ButtonFaces.hasStates(module, index)) editor.ledPreview = faceColor;
  redrawEditorAt(`[data-face-color="${faceColor}"]`);
 } else if (facePulse !== undefined) {
  setSideField(module, 'facePulseColors', index, input.value || null);
  redrawEditorAt('[data-face-pulse]');
 } else if (measureChange) {
  const measure=ButtonFaces.measurement(module,index);
  if (!measure) return;
  if (measureChange==='unit') applyUnitSelection(input.value,measure);
  else if (measureChange==='decimals') measure.decimals=input.value==='none'?null:Number(input.value);
  else if (measureChange==='valueFormat') measure.valueFormat=input.value;
  redrawEditorAt(measureChange==='unit'&&input.value==='@custom' ?
   '[data-measure-input="unit"]' : `[data-measure-change="${measureChange}"]`);
 }
});

document.addEventListener('input', event => {
 if (editor?.kind !== 'modules') return;
 const input = event.target;
 const {side, faceText, measureInput} = input.dataset;
 if (side === undefined) return;
 const module = editor.item;
 const buttonSide = Number(side);
 if (faceText !== undefined) {
  const layout=editableLayout(module,buttonSide);
  applyTextBreak(input,layout,'layout');
  if (faceText === 'on') setSideField(module, 'textsOn', buttonSide, input.value);
  else module[buttonSide ? 'right' : 'left'] = input.value;
 } else if (measureInput !== undefined) {
  ButtonFaces.measurement(module, buttonSide)[measureInput] = input.value;
 } else return;
 if(editor.inlineKey)refreshPanelKeyPreview();
 else $('#modal .module-editor-preview').innerHTML = modulePreview(module);
});
