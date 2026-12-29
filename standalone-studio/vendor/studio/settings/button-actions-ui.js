const mainClickTypes = [['click','1× indrukken'],['double','2× indrukken'],['triple','3× indrukken'],['longpress','Lang indrukken']];

function buttonActionDraft(write=false) {
 if (editor?.kind==='modules') return editor.item;
 if (editor?.kind!=='screens' || !editor.editMainButtons) return null;
 if (editor.item.mainButtons) return editor.item.mainButtons;
 const buttons={actions:['none','none']};
 if (write) editor.item.mainButtons=buttons;
 return buttons;
}

function buttonActionSide() {
 return (editor?.kind==='screens' ? editor.mainButtonSide : editor?.moduleSide) ?? 0;
}

function buttonGestureSections(buttons, side, {testButton} = {}) {
 return mainClickTypes.map(([gesture,label])=>[gesture,label,
  gesture==='longpress'&&!ButtonFaces.canAssignLongPress(buttons,side)
   ? `<p class="configuration-hint">${studioT('Stel herhalen in bij 1× indrukken.')}</p>`
   : (gesture==='longpress'?longPressHint():'')+buttonActionEditor(buttons,side,gesture)+(testButton?.(gesture,label)??'')]);
}

// Show the current assignment without opening the action editor.
function buttonActionSummary(module,side,gesture) {
 if(gesture==='longpress'&&!ButtonFaces.canAssignLongPress(module,side))return studioT('Zie 1× indrukken');
 const action=ButtonFaces.action(module,side,gesture);
 if(action==='none')return studioT('Actie kiezen');
 const [type,id,cap,amount]=action.split('|');
 if(type==='choose-flow'||['flow','advancedflow'].includes(type)&&studioActionLocked(action))return studioT('Homey Flow starten');
 const mode=buttonActionModes.find(([key])=>key===type);
 if(mode && (!id || studioActionLocked(action)))return studioT(mode[1]);
 if(NumericActions.isType(type)){
  const device=catalog.devices.find(item=>item.id===id);
  if(!cap||!device||!NumericActions.parse(action))return studioT(mode[1]);
  return device.name+' · '+actionLabel(action)+' ('+amount+')';
 }
 return actionLabel(action);
}

// Share gesture rows between main-screen buttons and the smaller button displays.
function assignedButtonSections(module,side,options) {
 return buttonGestureSections(module,side,options).map(([id,label,body])=>{
  const available=id!=='longpress'||ButtonFaces.canAssignLongPress(module,side);
  return [id,label,body,buttonActionSummary(module,side,id),available&&ButtonFaces.action(module,side,id)==='none'];
 });
}

function mainButtonRgbAvailable() {
 const current = view === 'config' ? panel() : state.panels.find(p => p.id === sharedPanelEditor?.snapshot?.panelId);
 if (current) return panelMainDisplayRgb(current);
 const physicalPanels = state.panels.filter(p => !p.demo);
 const assigned = physicalPanels.filter(p => p.pages.some(page => page.enabled &&
  ButtonFaces.pageScreenIds(state, page, true).includes(editor.item.id)));
 const targets = assigned.length ? assigned : physicalPanels;
 return !targets.length || targets.some(panelMainDisplayRgb);
}

/** Render the same light controls in the panel and in the library. */
function mainKeyLighting(buttons,side,rgbAvailable){
 const light=rgbAvailable ? buttons.lights?.[side] || {} : {};
 const highlight=buttons.highlightColorId ?? ColorPalette.defaultId(state,'warm-white');
 const color=ColorPalette.resolve(state,highlight) || '#FFFFFF';
 return `
   ${frontLightFields('status-main',light,[[paletteSelect(studioT('Lampje vooraan'),'data-main-light="frontColorId"',light.frontColorId),'brightness']])}
   ${paletteSelect(studioT('Wandverlichting'),'data-main-light="rearColorId"',light.rearColorId)}
   <label class="toggleline"><input type="checkbox" data-main-light="glow" ${light.glow?'checked':''}>
    ${studioT('Kort oplichten bij indrukken')}</label>
   ${light.glow?palettePickerField(studioT('Highlightkleur van het paneel'),'data-main-light="highlightColorId"',highlight,
    ColorPalette.colors(state).map(c=>({value:c.id,name:paletteColorName(c)})),color):''}
 `;
}

/** Edit main display keys in the library. */
function mainButtonFields() {
 const buttons=buttonActionDraft(),side=buttonActionSide();
 const rgbAvailable=mainButtonRgbAvailable();
 const lighting=mainKeyLighting(buttons,side,rgbAvailable);
 const sideName=studioT(side?'Rechterknop':'Linkerknop');
 const testButton=(gesture,label)=>{
  const action=ButtonFaces.action(buttons,side,gesture);
  return `<button type="button" class="small" data-main-button-test data-value="${esc(action)}"
   aria-label="${esc(sideName+' · '+studioT(label)+' · '+studioT('testen'))}"
    ${studioActionLocked(action)||checkActionInput(action)||action==='none'&&!light.glow? 'disabled':''}>${studioT('Actie testen')}</button>`;
 };
 const sections=assignedButtonSections(buttons,side,editor.placement?{}:{testButton});
 return `<section class="main-button-editor screen-side-properties" aria-labelledby="main-button-title">
  ${screenObjectsBack()}<h3 id="main-button-title">${sideName}</h3>
  ${screenEditorSections('keys',[...sections,...(rgbAvailable?[['lighting','Knopverlichting',lighting]]:[])],{openFirst:false})}
 </section>`;
}

function checkMainButtonInputs(buttons) {
 if (!buttons) return '';
 for (const side of [0,1]) for (const [gesture] of mainClickTypes) {
  const problem=checkActionInput(ButtonFaces.action(buttons,side,gesture)) || (gesture==='click' && checkHoldStep(buttons,side));
  if (problem) return problem;
 }
 return '';
}

const buttonActionModes = [
 ['none',"Geen actie"],
 ['toggle',"Apparaat aan/uit"],
 ['on',"Apparaat inschakelen"],
 ['off',"Apparaat uitschakelen"],
 ['adjust',"Waarde verhogen of verlagen"],
 ['set',"Vaste waarde instellen"],
 ['mqtt',"MQTT-bericht versturen"],
 ['screen',"Ander hoofdscherm tonen"],
 ['page',"Naar gekozen paneelpagina"],
 ['switch',"Scherm of knopbalken vervangen"],
 ['back',"Terug naar herkomstpagina"],
 ['other',"Vorige of volgende paneelpagina"],
];

function buttonActionMode(action) {
 const [type] = action.split('|');
 return buttonActionModes.some(([mode])=>mode===type) ? type : 'other';
}

function actionOption(value,label,current) {
 return `<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
}

// Only a known power switch supports explicit on/off without state feedback.
function supportsSwitchAction(capability, mode, assignedId) {
 if (/^button(?:\.|$)/.test(capability?.id ?? assignedId)) return false;
 // Live previews omit write metadata. Keep a saved switch unless feedback rules out toggling.
 if (assignedId && capability?.setable===undefined) return mode!=='toggle'||capability?.getable!==false;
 if (capability?.type!=='boolean'||capability.setable!==true) return false;
 return capability.getable===true || (mode==='on'||mode==='off') && /^onoff(?:\.|$)/.test(capability.id);
}

function numericTarget(deviceId,capabilityId) {
 return catalog.devices.find(device=>device.id===deviceId)?.capabilities.find(capability=>capability.id===capabilityId);
}

function calculatedAdjustmentHint() {
 return `<strong>${studioT("Stap berekenen")}</strong> · ${studioT("Studio telt de stap op bij de laatst beschikbare waarde.")}`;
}

function buttonHoldField(buttons,side,unit='') {
 return `<label class="field"><span>${studioT("Stap per herhaling bij vasthouden")}${unit?' ('+esc(unit)+')':''}</span>
  <input type="number" min="0" step="any" inputmode="decimal" data-button-hold-step="${side}" value="${esc(buttons.holdSteps?.[side]??'')}"></label>
  <p class="configuration-hint">${studioT("Begint na 1 seconde en herhaalt elke 0,5 seconde. Laat leeg om herhalen uit te zetten.")}</p>`;
}

function longPressHint() {
 return `<p class="configuration-hint">${studioT("Voert de actie één keer uit na 1 seconde vasthouden.")}</p>`;
}

/** Offer only actions supported by the selected physical key and gesture. */
function availableButtonModes(main,gesture,current){
 const supportsFlow=main||gesture==='longpress';
 // Library-only targets remain editable on the gesture that already uses them.
 const clickModes=buttonActionModes.filter(([id])=>(gesture!=='longpress'||id!=='adjust')&&
  (id===current||id!=='screen'&&id!=='switch'));
 return supportsFlow ? [...clickModes,['choose-flow','Homey Flow starten']] : clickModes;
}

/** Edit the device, value or other arguments for one gesture. */
function buttonActionEditor(module,side,gesture='click') {
 const click = gesture==='click';
 const field = click ? String(side) : `${side}-${gesture}`;
 const targetKind = click ? 'action' : 'action-'+gesture;
 const action = ButtonFaces.action(module,side,gesture);
 const binding=studioActionSource(action);
 const locked=studioLockedSourceField(binding);
 if(locked)return locked+`<button type="button" class="danger" data-clear-foreign-action="${side}-${gesture}">${studioT('Actie verwijderen')}</button>`;
 const origin=studioSourceBadges(binding);
 const main=editor?.kind==='screens';
 const [type,deviceId,capabilityId,rawAmount] = action.split('|');
 const supportsFlow=main || gesture==='longpress';
 const isFlow=supportsFlow && ['choose-flow','flow','advancedflow'].includes(type);
 const mode=isFlow ? 'choose-flow' : buttonActionMode(action);
 const modes=availableButtonModes(main,gesture,mode);
 const numeric = NumericActions.isType(mode);
 const template=click ? module.actionTemplates?.[side] : null;
 const lockedLongPress=click&&studioActionLocked(ButtonFaces.action(module,side,'longpress'));
 const capability = numericTarget(deviceId,capabilityId)||(template&&numeric?{id:template.capability,type:'number',getable:true,setable:true,units:['volume_set','dim','windowcoverings_set'].includes(template.capability)?'%':'',min:0,max:['volume_set','dim','windowcoverings_set'].includes(template.capability)?1:undefined}:null);
 const target = deviceId && capabilityId ? `${deviceId}|${capabilityId}` : '';
 const actionType=origin+`<label class="field"><span>${studioT(click?'Bij indrukken':'Actie')}</span><select data-button-action-mode="${field}">
  ${modes.filter(([id])=>id!=='adjust'||!lockedLongPress||id===mode).map(([id,name])=>actionOption(id,studioT(name),mode)).join('')}</select></label>`;
 if(mode==='page') {
  return actionType + `<label class="field"><span>${studioT('Bestemmingspagina')}</span><select data-button-action-target="${field}">
   ${actionOption('page',studioT('Kies een pagina…'),action)}
   ${state.panels.flatMap(panel=>DevicePages.navigable(state,panel)
    .map(page=>actionOption('page|'+page.id,panel.name+' · '+page.name,action))).join('')}
   </select></label>`;
 }
 if(mode==='switch'){
  const choices=state.panels.flatMap(target=>target.pages.filter(page=>page.enabled&&
   DevicePages.isSwitch(state,page)&&DevicePages.switchFits(DevicePages.resolve(state,page.templateId),target))
   .map(page=>actionOption('switch|'+page.id,target.name+' · '+page.name,action)));
  return actionType + `<label class="field"><span>${studioT('Wisselpagina')}</span><select data-button-action-target="${field}">
   ${actionOption('switch',studioT('Kies een wisselpagina.'),action)}
   ${action.startsWith('switch|')&&!availableSwitchTarget(action.slice(7))?actionOption(action,studioT('Wisselpagina niet beschikbaar'),action):''}
   ${choices.join('')}</select></label>`;
 }
 if(mode==='screen') {
  const screens=main ? [...state.screens.filter(screen=>screen.id!==editor.item.id),editor.item] : state.screens;
  const route=ButtonFaces.parseScreenAction(action);
  const target=screens.find(screen=>screen.id===route?.target);
  const sideButtons=ButtonFaces.usesScreenButtons(action,target)?'screen':'current';
  return actionType + `<label class="field"><span>${studioT("Hoofdscherm")}</span><select data-button-action-target="${field}">
   ${actionOption('screen',studioT("Kies een hoofdscherm…"),target?'':'screen')}
   ${screens.map(screen=>actionOption(ButtonFaces.screenAction(screen.id,'current'),screen.name,
    target?ButtonFaces.screenAction(target.id,'current'):'')).join('')}</select></label>
   ${target?`<label class="field"><span>${studioT('Zijknoppen tijdens het tonen')}</span>
    <select data-button-screen-side-buttons="${field}">
     ${actionOption('current',studioT('Acties van de huidige pagina behouden'),sideButtons)}
     ${actionOption('screen',studioT('Acties van het gekozen hoofdscherm gebruiken'),sideButtons)}
    </select></label>`:''}`;
 }
 if(mode==='mqtt')return actionType+mqttFields(targetKind,action);
 if(mode==='back')return actionType;
 if(isFlow) return actionType + `<label class="field"><span>${studioT('Homey Flow')}</span><select data-button-action-target="${field}">
  ${actionOption('choose-flow',studioT('Kies een Flow…'),action)}
  ${deviceId&&!catalog.flows.some(flow=>flow.type+'|'+flow.id===action)?
   actionOption(action,editor?.loadingAction===action?'…':studioT('Niet beschikbaar'),action):''}
  ${catalog.flows.map(flow=>actionOption(flow.type+'|'+flow.id,flow.name,action)).join('')}</select></label>`;
 if (mode==='none') return actionType + (click && editor?.kind!=='screens' ? `<p class="configuration-hint">${studioT("Koppel deze knop in Homey met een Flow-triggerkaart. Kies daarbij dit paneel, de knopmodule, de pagina en links of rechts. Hiervoor is geen extra aanmelding nodig.")}</p>` : '');
 if (mode==='other') {
  const options = [['other',studioT("Kies een richting…")],['previous',studioT("Vorige pagina")],['next',studioT("Volgende pagina")]];
  if(action.startsWith('flow|')||action.startsWith('advancedflow|'))options.push([action,studioT("Oude directe Flow-koppeling: gebruik een Homey Flow-triggerkaart")]);
  return actionType + `<label class="field"><span>${studioT("Richting")}</span><select data-button-action-target="${field}">
   ${options.map(([id,name])=>actionOption(id,name,action)).join('')}</select></label>`;
 }
 const targetField = deviceChoiceField(targetKind, target, studioT("Apparaat en functie"));
 const pending=template?`<p class="configuration-hint">${studioT("Voorbeeldactie: kies een apparaat om deze knop te activeren.")}</p>`:'';
 const hold = click && mode==='adjust';
 if (!numeric || !capability) return actionType + targetField + pending + (hold ? buttonHoldField(module,side) : '');

 const scale = NumericActions.scale(capability);
 const isRelative = mode==='adjust';
 const unit = scale===100 || capability.units==='%' ? (isRelative?studioT("procentpunt"):'%') : (capability.units||'');
 const amount = isRelative && rawAmount?.startsWith('-') ? rawAmount.slice(1) : rawAmount;
 const direction = isRelative ? `<label class="field"><span>${studioT("Richting")}</span><select data-button-action-direction="${field}">
   ${actionOption('+',studioT("Verhogen"),rawAmount?.startsWith('-')?'-':'+')}
   ${actionOption('-',studioT("Verlagen"),rawAmount?.startsWith('-')?'-':'+')}</select></label>` : '';
 const method = isRelative ? `<p class="configuration-hint adjustment-method" ${capability.readsPlayerVolume ? 'data-player-volume' : ''}>${capability.readsPlayerVolume
  ? `<strong>${studioT("Actueel spelersvolume")}</strong> · ${studioT("Studio leest de speler voor elke volumestap uit.")}`
  : capability.relative
   ? ("<strong>" + studioT("Relatieve Homey-actie") + "</strong> · " + studioT("Studio geeft de stap door aan Homey."))
   : calculatedAdjustmentHint()}</p>` : '';
 return actionType + targetField + pending + method + direction + `<label class="field"><span>${isRelative?studioT("Stap per druk"):studioT("Doelwaarde")}${unit?' ('+esc(unit)+')':''}</span>
  <input type="number" step="any" inputmode="decimal" data-button-action-amount="${field}" value="${esc(amount||'')}"></label>
  ${hold ? buttonHoldField(module,side,unit) : ''}`;
}

document.addEventListener('change',event=>changeButtonAction(event.target));

/** Update the selected press from either the add menu or an existing action field. */
function changeButtonAction(input,modeSide=input.dataset.buttonActionMode,mode=input.value){
 const {buttonActionTarget:targetSide,buttonActionDirection:directionSide,buttonScreenSideButtons:screenSide} = input.dataset;
 const field = modeSide ?? targetSide ?? directionSide ?? screenSide;
 if (field===undefined || !buttonActionDraft()) return;
 const buttons=buttonActionDraft(true);
 const [side,gesture='click'] = field.split('-');
 const savedAction=ButtonFaces.action(buttons,side,gesture);
 if(studioActionLocked(savedAction))return;
 const [type,id,cap,amount] = savedAction.split('|');
 if (modeSide!==undefined) {
  if(mode==='choose-flow'&&editor.inlineKey&&catalog.selectiveLive&&!catalog.complete){
   input.value=buttonActionMode(savedAction);
   void openWithEditorCatalogue(input,()=>{
    input.value=mode;
    input.dispatchEvent(new Event('change',{bubbles:true}));
   });
   return;
  }
  if(mode==='adjust'&&gesture==='click'&&studioActionLocked(ButtonFaces.action(buttons,side,'longpress')))return;
  if (NumericActions.isType(mode)) {
   const capability = numericTarget(id,cap);
   const keepTarget = NumericActions.supports(capability,mode);
   const target = keepTarget ? `${id}|${cap}` : '|';
   const defaultValue = mode==='adjust' ? '1' : numericDefault(capability);
   ButtonFaces.setAction(buttons,side,`${mode}|${target}|${defaultValue}`,gesture);
  } else {
   const capability = numericTarget(id,cap);
   const assignedId=['toggle','on','off'].includes(type)&&id&&cap;
   const switchTarget = supportsSwitchAction(capability,mode,assignedId) ? `${id}|${cap}` : '|';
   const next=mode==='mqtt' ? MqttModel.encode(mqttDefault(true)) :
    ['toggle','on','off'].includes(mode) ? `${mode}|${switchTarget}` : mode;
   ButtonFaces.setAction(buttons,side,next,gesture);
   if(next==='back'&&savedAction!=='back'&&editor.kind==='modules')
    applyBackButtonAppearance(buttons,Number(side),gesture);
  }
 } else if (screenSide!==undefined) {
  const target=ButtonFaces.screenTarget(savedAction);
  if(!target)return;
  ButtonFaces.setAction(buttons,side,ButtonFaces.screenAction(target,input.value),gesture);
  redrawEditorAt(`[data-button-screen-side-buttons="${field}"]`);
  return;
 } else if (targetSide!==undefined) {
  ButtonFaces.setAction(buttons,side,input.value,gesture);
 } else {
  ButtonFaces.setAction(buttons,side,`${type}|${id}|${cap}|${input.value==='-'?'-':''}${amount?.replace(/^-/,'')||''}`,gesture);
 }
 // Start the shared read only when a newly selected action needs a device.
 if(modeSide!==undefined&&(['toggle','on','off'].includes(mode)||NumericActions.isType(mode))&&
    catalog.selectiveLive){
  const kind=NumericActions.isType(mode)?'numeric':'switch';
  if(!recentActionCatalogue(kind))void refreshActionCatalogue(kind);
 }
 const attribute = modeSide!==undefined?'mode':targetSide!==undefined?'target':'direction';
 redrawEditorAt(`[data-button-action-${attribute}="${field}"]`);
}

/** Bind a selected device and initialise only a new button's appearance. */
function setButtonDeviceTarget(side, target, capability, gesture='click') {
 const buttons=editor.kind==='screens' ? buttonActionDraft(true) : editor.item;
 const template=gesture==='click' && buttons.actionTemplates?.[side];
 const savedAction=ButtonFaces.action(buttons,side,gesture);
 if(studioActionLocked(savedAction))return;
 const [type,previousId,,amount] = savedAction.split('|');
 if(editor.kind==='modules'&&!previousId&&!editor.defaultButton)
  applyDeviceButtonAppearance(buttons,side,gesture,target,capability,type);
 const suffix = NumericActions.isType(type) ? `|${type === 'adjust' ? amount || '1' : template ? amount : numericDefault(capability)}` : '';
 ButtonFaces.setAction(buttons,side,`${type}|${target}${suffix}`,gesture);
}

function numericDefault(capability) {
 if (!capability) return '';
 const value = capability.value ?? capability.min ?? 0;
 return Number((value * NumericActions.scale(capability)).toPrecision(12));
}

document.addEventListener('input',event=>{
 const input = event.target;
 const holdSide = input.dataset.buttonHoldStep;
 if (holdSide!==undefined && buttonActionDraft()) {
  const buttons=buttonActionDraft(true);
  buttons.holdSteps??=[null,null];
  buttons.holdSteps[holdSide]=input.validity.badInput?-1:input.value===''?null:Number(input.value);
  return;
 }
 const field = input.dataset.buttonActionAmount;
 if (field===undefined || !buttonActionDraft()) return;
 const buttons=buttonActionDraft(true);
 const [side,gesture='click'] = field.split('-');
 const savedAction=ButtonFaces.action(buttons,side,gesture);
 if(studioActionLocked(savedAction))return;
 const [type,id,cap] = savedAction.split('|');
 const direction = type==='adjust' ? $(`[data-button-action-direction="${field}"]`).value : '';
 const value = type==='adjust' && Number(input.value)<=0 ? '' : input.value;
 ButtonFaces.setAction(buttons,side,`${type}|${id}|${cap}|${direction==='-'?'-':''}${value}`,gesture);
 const summary=input.closest?.('[data-screen-section]')?.querySelector('.module-assignment');
 if(summary)summary.textContent=buttonActionSummary(buttons,side,gesture);
});

function checkButtonActionInputs(module) {
 for (const [side, action] of module.actions.entries()) {
  const status=module.ledColors?.[side]?.status;
  if(status&&!ColorPalette.validStatus(state,status))return studioT('Controleer de bron, waarden en helderheid van het statuslampje.');
  const measure = ButtonFaces.measurement(module, side);
  if (measure) {
   const error = ButtonFaces.checkMeasurement(measure) || checkStudioColorScale(measure.colorScale);
   if (error) return (side ? (studioT("Rechterknop") + " · ") : (studioT("Linkerknop") + " · ")) + studioError(error);
  }
  const layout=module.buttonLayouts?.[side];
  if (layout && !measure) {
   const off=String(module[side ? 'right' : 'left'] ?? '');
   const error=ButtonFaces.checkLayout(layout,module.topLabels[side],[off,module.textsOn?.[side] ?? off]);
   if (error) return studioError(error);
   if (layout.type===5) {
    for (const object of layout.objects) {
     if (object.type!=='value') continue;
     const colorError=checkStudioColorScale(object.colorScale);
     if (colorError) return studioError(colorError);
    }
   }
  }
  const template=module.actionTemplates?.[side];
  const singleError=template ? ButtonFaces.checkActionTemplate(template) : checkActionInput(action);
  if(singleError)return studioError(singleError);
  const holdError=checkHoldStep(module,side);
  if(holdError)return studioError(holdError);
  for (const [gesture,label] of mainClickTypes.slice(1)) {
   const error=checkActionInput(ButtonFaces.action(module,side,gesture));
   if(error)return `${studioT(side?'Rechterknop':'Linkerknop')} · ${studioT(label)} · ${studioError(error)}`;
  }
 }
 return '';
}

document.addEventListener('click',event=>{
 const button=event.target.closest('button[data-clear-foreign-action]');
 if(!button||!buttonActionDraft())return;
 const [side,gesture]=button.dataset.clearForeignAction.split('-');
 const buttons=buttonActionDraft(true);
 if(!studioActionLocked(ButtonFaces.action(buttons,side,gesture)))return;
 ButtonFaces.setAction(buttons,side,'none',gesture);
 redrawEditorAt(`[data-button-action-mode="${side}-${gesture}"]`);
});

function checkHoldStep(buttons,side) {
 const step=buttons.holdSteps?.[side];
 return step==null || Number.isFinite(step) && step>0 ? '' : 'Vul een positieve stap bij vasthouden in of laat het veld leeg.';
}

function availableSwitchTarget(id){
 return state.panels.some(panel=>panel.pages.some(page=>page.id===id&&page.enabled&&
  DevicePages.isSwitch(state,page)&&DevicePages.switchFits(DevicePages.resolve(state,page.templateId),panel)));
}

function checkActionInput(action) {
 if(MqttModel.isMqtt(action))return MqttModel.check(MqttModel.decode(action),true);
 const [type,id,cap] = action.split('|');
 if (type==='screen') {
  const target=ButtonFaces.screenTarget(action);
  const screen=editor?.kind==='screens' && editor.item.id===target
   ? editor.item : state.screens.find(screen=>screen.id===target);
  if (!screen) return 'Kies een hoofdscherm…';
  if (ButtonFaces.usesScreenButtons(action,screen)) return ButtonFaces.checkAlternateActions(screen.mainButtons);
 }
 if (type==='switch' && !availableSwitchTarget(id))
  return 'Kies een wisselpagina.';
 if (type==='page' && !state.panels.some(panel=>DevicePages.navigable(state,panel).some(page=>page.id===id))) return 'Kies een paneelpagina.';
 if (type==='choose-flow') return 'Kies een Flow…';
 if (type==='other' || (['toggle','on','off'].includes(type) && (!id || !cap))) return "Kies een functie bij elke knopactie.";
 if (NumericActions.isType(type) && !NumericActions.parse(action))
  return "Kies een apparaatfunctie en vul een geldige stap of doelwaarde in.";
 return '';
}

document.addEventListener('click',async event=>{
 if (!editor?.editMainButtons || editor.kind!=='screens') return;
 const button=event.target.closest('[data-main-button-test]');
 if (!button || button.disabled || button.getAttribute('aria-busy')==='true') return;
 const buttons=buttonActionDraft(),light=buttons.lights?.[buttonActionSide()];
 if (mainButtonRgbAvailable() && light?.glow) {
  const led=$(`#modal .screen-editor-preview .display-key[data-value="${buttonActionSide()}"] .button-led-preview`);
  led?.getAnimations().forEach(animation=>animation.cancel());
  const color=ColorPalette.resolve(state,buttons.highlightColorId ?? ColorPalette.defaultId(state,'warm-white')) || '#FFFFFF';
  led?.animate([{borderColor:color,boxShadow:`0 0 16px ${color}`},{borderColor:color,offset:.6},{}],{duration:600});
 }
 const action=button.dataset.value;
 if (action==='none') return;
 if (action==='next' || action==='previous') {
  const target=state.panels.find(panel=>panel.id===editor.mainButtonPreviewPanel) ||
   state.panels.find(panel=>panel.pages.some(page=>page.enabled && page.screen===editor.item.id));
  const pages=target&&DevicePages.navigable(state,target);
  if (!pages?.length) {
   showPreviewFeedback(button,studioT('Voeg dit hoofdscherm toe aan een paneel om paginawissels te testen.'));
   return;
  }
  const current=editor.mainButtonPreviewIndex ?? pages.findIndex(page=>page.screen===editor.item.id);
  const next=(current+(action==='next'?1:-1)+pages.length)%pages.length;
  editor.mainButtonPreviewPanel=target.id;
  editor.mainButtonPreviewIndex=next;
  const screen=pages[next].screen===editor.item.id ? editor.item : state.screens.find(item=>item.id===pages[next].screen);
  $('#modal .screen-editor-preview').innerHTML=screenHTML(screen,undefined,{editing:screen===editor.item,mapKey:screenEditorButton});
  showPreviewFeedback(button,pages[next].name);
  return;
 }
 await testPreviewButton(button);
});

document.addEventListener('change',event=>{
 const input=event.target,key=input.dataset.mainLight;
 if (!key || !editor?.editMainButtons || editor.kind!=='screens') return;
 const buttons=buttonActionDraft(true);
 if (key==='highlightColorId') buttons.highlightColorId=input.value;
 else {
  buttons.lights ??= [{},{}];
  const light=buttons.lights[buttonActionSide()];
  if (key==='glow') light.glow=input.checked;
  else if (input.value) light[key]=input.value;
  else delete light[key];
 }
 redrawEditorAt(key==='glow'?'[data-main-light="glow"]':
  `.palette-select:has([data-main-light="${key}"]) [data-palette-open]`);
});
