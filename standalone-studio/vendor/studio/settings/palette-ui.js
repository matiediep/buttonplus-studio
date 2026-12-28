const defaultPaletteNames = new Map(ColorPalette.defaults().map(color => [color.id,color.name]));
function paletteColorName(color) {
 return defaultPaletteNames.get(color.id) === color.name ? studioT(color.name) : color.name;
}
let paletteDraft=null;
function hasPaletteEdits(){
 return paletteDraft!==null&&JSON.stringify(paletteDraft)!==JSON.stringify(ColorPalette.colors(state));
}
function palettePickerField(label,attributes,value,options,color,hideLabel=false){
 const selected=options.find(option=>option.value===String(value??''))||options[0];
 return `<div class="field">${hideLabel?'':`<span>${label}</span>`}<div class="palette-select">
  <button type="button" class="palette-trigger" data-palette-open aria-haspopup="dialog" aria-label="${esc(label)}">
   <span class="palette-chip" style="background:${color||'#ffffff'}" aria-hidden="true"></span><span class="palette-current-name">${esc(selected?.name||'')}</span><span class="palette-chevron" aria-hidden="true">▾</span>
  </button><select hidden tabindex="-1" aria-hidden="true" ${attributes}>${options.map(option=>`<option value="${esc(option.value)}" ${option.value===String(value??'')?'selected':''}>${esc(option.name)}</option>`).join('')}</select>
 </div></div>`;
}
function paletteSelect(label,attrs,id){
 return palettePickerField(label,attrs+' data-palette-fallback="#000000"',id,[{value:'',name:studioT('Geen licht · uit')},...ColorPalette.colors(state).map(c=>({value:c.id,name:paletteColorName(c)}))],ColorPalette.resolve(state,id)||'#000000');
}
function paletteColorField(label,attributes,id,fallback=studioT('Standaard'),oldColor){
 const color=id&&id!=='@legacy'?ColorPalette.resolve(state,id):oldColor;
 return palettePickerField(label,attributes+` data-palette-fallback="${esc(oldColor||'#ffffff')}"`,id,[{value:'',name:fallback},...(id==='@legacy'?[{value:'@legacy',name:studioT('Bestaande kleur')}]:[]),...ColorPalette.colors(state).map(c=>({value:c.id,name:paletteColorName(c)}))],color);
}
function designColorField(label, attributes, object, key='color', fallback='#FFFFFF', hideLabel=false) {
 const id=object?.[key+'Id'];
 const color=ColorPalette.fieldColor(state,object,key,fallback);
 const named=ColorPalette.colors(state).filter(entry=>entry.color.toLowerCase()===color.toLowerCase());
 const selected=id ?? (named.length===1 ? named[0].id : '');
 const options=ColorPalette.colors(state).map(entry=>({value:entry.id,name:paletteColorName(entry)}));
 if (!selected) options.unshift({value:'',name:studioT('Bestaande kleur')});
 return palettePickerField(studioT(label),attributes,selected,options,color,hideLabel);
}
/** Keep unfinished sheet rules out of the automatically saved panel design. */
const sheetLightDrafts=new WeakMap();

/** Return the active rule owner without creating settings during rendering. */
function statusOwner(target){
 if(target==='status-sheet')return DevicePages.buttonSheets(panel(),page())[0];
 const buttons=buttonActionDraft(true),side=buttonActionSide();
 if(target==='status-main'){
  buttons.lights??=[{},{}];
  return buttons.lights[side];
 }
 buttons.ledColors??=[null,null];
 return buttons.ledColors[side]??=ColorPalette.button(buttons,side);
}

/** Work on the local editor draft or the parent sheet's pending copy. */
function statusDraft(target){
 const owner=statusOwner(target);
 if(target!=='status-sheet')return owner.status??={};
 if(!sheetLightDrafts.has(owner))sheetLightDrafts.set(owner,structuredClone(owner.buttonSheetAppearance?.status||{}));
 return sheetLightDrafts.get(owner);
}

/** Persist complete sheet rules only. Library changes use the ordinary Save button. */
function refreshStatus(target,redraw=true){
 const status=statusDraft(target);
 const valid=ColorPalette.validStatus(state,status);
 const hint=document.querySelector('[data-status-target="'+target+'"] [data-front-light-error]');
 if(hint)hint.hidden=valid;
 if(target==='status-sheet'){
  panelDesign.sheetSection='lighting';
  panelDesign.sheetStyleOpen=true;
  const owner=statusOwner(target);
  if(valid){
   owner.buttonSheetAppearance??={};
   owner.buttonSheetAppearance.status=structuredClone(status);
   mark();
  }
  if(redraw)render();
  else if(valid){
   const canvas=$('[data-compose-canvas]');
   if(canvas)canvas.innerHTML=panelCanvas(panel(),page());
  }
 }else if(!redraw&&valid&&target==='status-main'){
  if(editor.inlineKey)refreshPanelKeyPreview();
  else{
   const side=buttonActionSide(),light=editor.item.mainButtons.lights[side];
   const button=$('#modal .screen-editor-preview .display-key[data-value="'+side+'"]');
   button?.style.setProperty('--button-led-color',statusPreview(light,ColorPalette.resolve(state,light.frontColorId)));
  }
 }else if(!redraw&&valid&&target==='status-module'){
  if(editor.defaultButton)refreshPanelKeyPreview();
  else refreshButtonLayoutPreview();
 }else if(redraw)redrawEditorAt('[data-status-target="'+target+'"] [data-front-light-mode]');
}

/** Offer numeric comparisons for measurements and untyped sources. */
function comparisonSupportsNumbers(cap,source){
 return !cap?.type||cap.type==='number'||source?.startsWith('mqtt|');
}

/** Compare typed measurements numerically and keep untyped states textual until a numeric operator is used. */
function numericComparison(rules,cap){
 return cap?.type==='number'||rules.some(r=>r.op&&r.op!=='ne'&&r.op!=='eq');
}

/** Keep source IDs intact while showing the same translated choices in both editors. */
function comparisonRows(model,cap,appearance,active=-1){
 const status=!!model.matches,rules=model.matches||model.rules;
 const attr=name=>status?'data-status-'+name:'data-dyn="'+name+'"';
 const choices=cap?.type==='boolean'?[{id:status?'true':'on',title:studioT('Aan')},{id:status?'false':'off',title:studioT('Uit')}]:
  cap?.type==='enum'&&Array.isArray(cap.values)?cap.values.map(v=>({id:String(v?.id??v),title:v?.title||v?.id||v})):null;
 const numeric=model.numeric||comparisonSupportsNumbers(cap,model.source);
 const valueField=value=>choices?.length&&(!value||choices.some(choice=>choice.id===value))?
  `<select ${attr('value')} required>${actionOption('',studioT('Kies een waarde'),value)}${choices.map(choice=>actionOption(choice.id,choice.title,value)).join('')}</select>`:
  `<input ${attr('value')} required maxlength="48" value="${esc(value)}">`;
 const ops=ValueColorScale.comparisons.slice(0,numeric?7:2);
 return rules.map((rule,i)=>`<fieldset class="value-color-scale comparison-row${i===active?' is-current':''}" ${status?'data-status-index':'data-dyn-row'}="${i}">
    <legend>${studioT('Waarde')} ${i+1}</legend>
    <label class="field"><span>${studioT('Vergelijking')}</span><select ${attr('op')}>
     ${ops.map((op,j)=>actionOption(op,studioT(ValueColorScale.comparisonLabels[j]),rule.op||'eq')).join('')}</select></label>
    <div class="${rule.op==='between'?'module-field-pair':''}">
     <label class="field"><span>${studioT('Waarde')}</span>${valueField(rule.value)}</label>
     ${rule.op==='between'?`<label class="field"><span>${studioT('Tot (exclusief)')}</span><input ${attr('to')} required maxlength="48" value="${esc(rule.to??'')}"></label>`:''}
    </div>
    ${appearance(rule,i)}
    <button type="button" class="small" ${attr('up')} aria-label="${studioT('Omhoog')}" ${i?'':'disabled'}>↑</button>
    <button type="button" class="small" ${attr('down')} aria-label="${studioT('Omlaag')}" ${i+1<rules.length?'':'disabled'}>↓</button>
    <button type="button" class="small" ${attr('remove')} ${status&&rules.length===1?'disabled':''}>${studioT('Verwijderen')}</button>
   </fieldset>`).join('')+
   `<button type="button" class="small" ${attr(status?'add':'blank')} ${rules.length>=ValueColorScale.maxMatches?'disabled':''}>+ ${studioT('Waarde toevoegen')}</button>`;
}

/** Apply comparison changes without losing the appearance attached to a moved rule. */
function changeComparison(rules,index,key,value){
 const rule=rules[index];
 if(key==='add'||key==='blank'){
  if(rules.length<ValueColorScale.maxMatches)rules.push({value:''});
 }else if(!rule)return;
 else if(key==='remove')rules.splice(index,1);
 else if(key==='up'||key==='down'){
  const next=index+(key==='up'?-1:1);
  if(rules[next])rules.splice(next,0,...rules.splice(index,1));
 }else if(key==='op'){
  if(value==='eq')delete rule.op;else rule.op=value;
  if(value==='between')rule.to??='';else delete rule.to;
 }else if(key==='value'||key==='to')rule[key]=value;
}

/** Render the same source, palette and percentage controls for every front light. */
function frontLightFields(target,light,fixed){
 const status=light.status||{},rules=status.matches;
 const level=(item,key='brightness')=>`<label class="field"><span>${studioT('Helderheid')} (%)</span>
  <input type="number" min="0" max="100" step="1" required data-status-level="${key}" value="${esc(String(item[key]??100))}"></label>`;
 const appearance=item=>`<div class="module-field-pair">${paletteSelect(studioT('Kleur'),'data-status-color',item.colorId)}${item.colorId?level(item):''}</div>`;
 const mode=rules?'values':'fixed';
 const capability=rules&&status.source&&capabilityFor(status);
 return `<div data-status-target="${target}">
  <label class="field"><span>${studioT('Statuslampje')}</span><select data-front-light-mode>
  ${actionOption('fixed',studioT('Vaste kleur'),mode)}${actionOption('values',studioT('Kleur per waarde'),mode)}</select></label>
  ${rules?valueSourceEditor(target,status.source)+
   '<p class="muted">'+studioT('De eerste passende regel geldt. Bij een ontbrekende waarde blijft het lampje uit.')+'</p>'+
   comparisonRows(status,capability,appearance)+
   `    <fieldset class="value-color-scale" data-status-index="-1"><legend>${studioT('Bij geen overeenkomst')}</legend>${appearance(status.fallback||{})}</fieldset>`
   :fixed.map(([field,key])=>`<div class="module-field-pair">${field}${level(status,key)}</div>`).join('')}
  <p data-front-light-error role="alert" ${ColorPalette.validStatus(state,status)?'hidden':''}>${studioT('Controleer de bron, waarden en helderheid van het statuslampje.')}</p>
 </div>`;
}

/** Apply one change to the selected light without re-rendering during text entry. */
function editStatusField(input){
 const target=input.closest('[data-status-target]')?.dataset.statusTarget;
 if(!target)return;
 const status=statusDraft(target);
 const index=Number(input.closest('[data-status-index]')?.dataset.statusIndex);
 const rule=index===-1?(status.fallback??={}):status.matches?.[index];
 let redraw=false;
 if(target==='status-module')editor.ledPreview='auto';
 if(input.hasAttribute('data-front-light-mode')){
  if(input.value==='values'){
   const measure=target==='status-module'&&ButtonFaces.measurement(editor.item,buttonActionSide());
   status.source=measure?.source||'';
   status.matches=[{value:''}];
  }else{delete status.source;delete status.matches;delete status.numeric;delete status.fallback;}
  redraw=true;
 }else if(input.hasAttribute('data-status-color')){
  if(input.value)rule.colorId=input.value;
  else if(index===-1)delete status.fallback;
  else delete rule.colorId;
  redraw=true;
 }else if(input.dataset.statusLevel){
  (rule||status)[input.dataset.statusLevel]=input.value===''?null:input.valueAsNumber;
 }else{
  const key=['add','remove','up','down','op','value','to'].find(name=>input.hasAttribute('data-status-'+name));
  if(!key||!status.matches||(key==='remove'&&status.matches.length===1))return;
  changeComparison(status.matches,index,key,input.value);
  redraw=key!=='value'&&key!=='to';
 }
 if(status.matches){
  if(numericComparison(status.matches,capabilityFor(status)))status.numeric=true;
  else delete status.numeric;
 }
 refreshStatus(target,redraw);
 if(input.hasAttribute('data-status-add'))document.querySelector('[data-status-target="'+target+'"] [data-status-index="'+(status.matches.length-1)+'"] [data-status-value]')?.focus();
}

document.addEventListener('change',event=>{
 if(event.target.matches?.('[data-front-light-mode],[data-status-color],[data-status-op]'))editStatusField(event.target);
});
document.addEventListener('input',event=>{
 if(event.target.matches?.('[data-status-value],[data-status-level],[data-status-to]'))editStatusField(event.target);
});
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-status-add],[data-status-remove],[data-status-up],[data-status-down]');
 if(button)editStatusField(button);
});

/** Preview the raw value with the same fallback and brightness as the panel. */
function statusPreview(light,fixed,on=false){
 const status=light?.status;
 if(!status?.matches)return ColorPalette.dim(fixed,on?status?.onBrightness:status?.brightness);
 const key=DisplayModel.iconValueKey(capabilityFor(status)?.value);
 const index=ValueColorScale.firstMatch(status.matches,key,status.numeric);
 const rule=index===-1?status.fallback:status.matches[index];
 return ColorPalette.dim(ColorPalette.resolve(state,rule?.colorId),rule?.brightness);
}

/** Render rest and press colours for both ordinary and generated buttons. */
function statusLightFields(c,hasStates,attr,target='status-module'){
 const toggle=(key,label)=>`<label class="toggleline"><input type="checkbox" ${attr(key)} ${c[key]?'checked':''}>${studioT(label)}</label>`;
 const fixed=[[paletteSelect(hasStates?studioT("Kleur bij uit"):studioT("Kleur in rust"),attr('off'),c.off),'brightness']];
 if(hasStates)fixed.unshift([paletteSelect(studioT("Kleur bij aan"),attr('on'),c.on),'onBrightness']);
 return frontLightFields(target,c,fixed)+
  toggle('pulse','Kort oplichten bij indrukken')+
  (c.pulse?paletteSelect(studioT("Kleur van de highlight"),attr('pulseColor'),c.pulseColor)+
   toggle('pulseScreen','Tekst en iconen op het knopscherm laten mee oplichten'):'');
}
let palettePickerTarget=null,palettePickerOpener=null;
/** Show named colours and the shortcut to the palette configuration. */
// Fixed notification colours are independent of the editable design palette.
function pickerColor(target,value){
 if(!value)return target.dataset.paletteFallback||'#000000';
 if(target.dataset?.wasteColor)return WasteTemplates.notificationPalette[value][1];
 return ColorPalette.resolve(state,value);
}
function openPalettePicker(button){
 const target=button.closest('.palette-select').querySelector('select');
 if(!target)return;
 palettePickerTarget=target;palettePickerOpener=button;
 let dialog=document.querySelector('#palette-picker');
 if(!dialog){dialog=document.createElement('dialog');dialog.id='palette-picker';dialog.setAttribute('aria-labelledby','palette-picker-title');document.body.append(dialog);}
 const options=[...target.options].filter(option=>option.value!=='@legacy'&&(option.value||target.hasAttribute('data-palette-fallback')))
  .map(option=>({value:option.value,name:option.textContent,color:pickerColor(target,option.value)}));
 const tile=option=>`<button type="button" class="palette-choice" data-palette-value="${esc(option.value)}" aria-pressed="${option.value===target.value}"><span class="palette-choice-swatch" style="background:${option.color}" aria-hidden="true"></span><span class="palette-choice-name">${esc(option.name)}</span></button>`;
 const defaults=options.filter(option=>!option.value).map(tile).join('');
 const named=new Map(options.filter(option=>option.value).map(option=>[option.value,option]));
 const fixed=target.dataset?.wasteColor;
 const families=fixed?[{name:'Notificaties',colors:[...named.keys()].map(id=>({id}))}]:ColorPalette.groups(ColorPalette.colors(state).filter(color=>named.has(color.id)));
 const swatches=families.map(({name,colors})=>`<section class="palette-family"><h3>${studioT(name)}</h3><div class="palette-choice-grid">${colors.map(color=>tile(named.get(color.id))).join('')}</div></section>`).join('');
 dialog.innerHTML=`<div class="modalhead"><div><h2 id="palette-picker-title">${studioT('Kies een kleur')}</h2><p>${esc(button.getAttribute('aria-label'))}</p></div><button type="button" data-palette-close aria-label="${studioT('Venster sluiten')}">✕</button></div><div class="modalbody">${defaults?`<div class="palette-choice-grid palette-default-option">${defaults}</div>`:''}<div class="palette-families">${swatches}</div></div>
  <div class="modalfoot" ${fixed?'hidden':''}>${fixed?'':ColorPalette.colors(state).length>=100?
   `<small>${studioT('Je kunt maximaal honderd kleuren bewaren.')}</small>`:
   `<button type="button" class="primary" data-palette-add>${studioT('+ Kleur toevoegen')}</button>`}</div>`;
 dialog.showModal();
 (dialog.querySelector('[aria-pressed="true"]')||dialog.querySelector('.palette-choice'))?.focus({preventScroll:true});
}
function choosePaletteColor(value){
 const target=palettePickerTarget,opener=palettePickerOpener;
 if(!target?.isConnected)return;
 const dialog=document.querySelector('#palette-picker');
 target.value=value;
 const color=pickerColor(target,value);
 opener.querySelector('.palette-chip').style.background=color;
 opener.querySelector('.palette-current-name').textContent=target.selectedOptions[0].textContent;
 dialog.close();
 target.dispatchEvent(new Event('input',{bubbles:true}));
 target.dispatchEvent(new Event('change',{bubbles:true}));
 if(opener.isConnected)opener.focus();
 palettePickerTarget=null;palettePickerOpener=null;
}
document.addEventListener('click',event=>{
 const open=event.target.closest('[data-palette-open]');
 if(open){openPalettePicker(open);return;}
 if(event.target.closest('[data-palette-add]')){openPickerColorSettings();return;}
 const choice=event.target.closest('[data-palette-value]');
 if(choice){choosePaletteColor(choice.dataset.paletteValue);return;}
 if(event.target.closest('[data-palette-close]')||event.target.id==='palette-picker')document.querySelector('#palette-picker')?.close();
});

/** Edit the status colours and the optional press highlight. */
/** Bind the shared light fields to the selected module side. */
function buttonStatusEditor(module,side){
 return statusLightFields(ColorPalette.button(module,side),ButtonFaces.hasStates(module,side),
  key=>`data-led-side="${side}" data-led-field="${key}"`);
}
function modulePreviewOn(m,i){if(!ButtonFaces.hasStates(m,i))return false;if(editor?.kind==='modules'&&editor.item===m&&buttonActionSide()===i&&canSimulateModuleState(m)&&editor.ledPreview!=='auto')return editor.ledPreview==='on';const [type,id,cap]=String(m?.actions[i]||'none').split('|');return type==='toggle'&&catalog.devices.find(d=>d.id===id)?.capabilities.find(c=>c.id===cap)?.value===true}
function moduleLedColor(m,i){if(!m||ButtonFaces.isMeasurement(m,i)&&!m.ledColors?.[i]?.status)return '#000000';const c=ColorPalette.button(m,i);if(editor?.item===m&&editor.ledPreview==='pulseColor'&&buttonActionSide()===i)return ColorPalette.resolve(state,c.pulseColor)||'#000000';const on=modulePreviewOn(m,i);return statusPreview(c,ColorPalette.resolve(state,on?c.on:c.off),on)||'#000000'}
/** Use the same defaults when adding in Settings or from a design. */
function newPaletteColor(count){
 return {id:'color-'+Date.now(),name:studioT("Nieuwe kleur")+' '+(count+1),color:'#8D9BA5'};
}

/** Append only the new entry. Preserve page, template and editor references across the save. */
async function appendPickerColor(entry){
 const design=state,previous=design.palette;
 const palette=[...ColorPalette.colors(design),entry];
 ColorPalette.validate({...design,palette});
 design.palette=palette;
 try{
  persist();
  if(typeof panelSession==='undefined'||!panelSession)await queueSave({notifyError:false});
 }catch(error){
  if(design.palette===palette){
   if(previous)design.palette=previous;
   else delete design.palette;
  }
  throw error;
 }
 if(state!==design||design.palette!==palette)return false;
 if(paletteDraft)paletteDraft.push({...entry});
 return true;
}

/** Open the palette configuration for one new colour without unmounting the caller. */
function openPickerColorSettings(){
 const target=palettePickerTarget,design=state;
 if(!target?.isConnected)return;
 const entry=newPaletteColor(ColorPalette.colors(state).length);
 const dialog=document.createElement('dialog');
 dialog.id='palette-add';
 dialog.setAttribute('aria-labelledby','palette-add-title');
 dialog.innerHTML=`<form>
  <div class="modalhead"><div><h2 id="palette-add-title">${studioT('Nieuwe kleur')}</h2>
   <p>${studioT('Instellingen')} → ${studioT('Kleurenpalet')}</p></div></div>
  <div class="modalbody">${paletteCard(entry)}<div role="alert"></div></div>
  <div class="modalfoot"><button type="button">${studioT('Annuleren')}</button>
   <button type="submit" class="primary">${studioT('Kleurenpalet bewaren')}</button></div>
 </form>`;
 const form=dialog.querySelector('form'),name=form.elements.namedItem('name');
 const cancel=form.querySelector('button[type=button]'),save=form.querySelector('button[type=submit]');
 cancel.onclick=()=>dialog.close();
 dialog.oncancel=event=>{if(save.disabled)event.preventDefault();};
 dialog.onclose=()=>dialog.remove();
 form.onsubmit=async event=>{
  event.preventDefault();
  if(save.disabled)return;
  if(state!==design||target!==palettePickerTarget||!target.isConnected)return dialog.close();
  entry.name=name.value.trim();
  entry.color=form.elements.namedItem('color').value;
  for(const control of form.elements)control.disabled=true;
  try{
   if(!await appendPickerColor(entry))return dialog.close();
  }catch(error){
   for(const control of form.elements)control.disabled=false;
   form.querySelector('[role=alert]').textContent=studioError(error.message);
   name.select();
   return;
  }
  dialog.close();
  for(const select of document.querySelectorAll('.palette-select select')){
   if(![...select.options].some(option=>option.value===entry.id))select.add(new Option(entry.name,entry.id));
  }
  if(target===palettePickerTarget&&target.isConnected)choosePaletteColor(entry.id);
 };
 document.body.append(dialog);
 dialog.showModal();
 name.select();
}

/** Render a settings card for an existing palette entry or a single new colour. */
function paletteCard(c,i){
  const adding=i===undefined;
  const field=key=>adding?`name="${key}" required`:`data-palette-index="${i}" data-palette-field="${key}"`;
  const removeLabel=esc(studioT("Kleur ⟦1⟧ verwijderen",{1:paletteColorName(c)}));
  const removeButton=adding?'':`<button type="button" class="palette-delete" data-action="delete-palette-color" data-value="${esc(c.id)}" aria-label="${removeLabel}" title="${studioT("Kleur verwijderen")}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg></button>`;
  return `<article class="palette-card"><div class="palette-color-preview" style="background:${c.color}"><input type="color" ${field("color")} value="${c.color}" aria-label="${studioT("Kleurwaarde van ⟦3⟧", {3: esc(paletteColorName(c))})}"><span aria-hidden="true">✎</span>${removeButton}</div><div class="palette-card-body"><label class="field"><span>${studioT("Kleurnaam")}</span><input ${field("name")} value="${esc(paletteColorName(c))}" maxlength="40"></label><div class="row spread"><code class="palette-hex">${c.color.toUpperCase()}</code>${adding?'':`<small>${studioT("⟦7⟧ onderdelen", {7: paletteUseCount(c.id)})}</small>`}</div></div></article>`;
 }

/** Manage all named colours in Settings. */
function paletteView(){paletteDraft??=ColorPalette.colors(state).map(c=>({...c}));
 const indices=new Map(paletteDraft.map((color,index)=>[color.id,index]));
 const groups=ColorPalette.groups(paletteDraft).map(({name,colors})=>`<section class="palette-family"><h3>${studioT(name)}</h3><div class="palette-grid">${colors.map(color=>paletteCard(color,indices.get(color.id))).join('')}</div></section>`).join('');
 return `<div class="configuration-section-heading"><h2>${studioT("Kleurenpalet")}</h2><p>${studioT("Geef kleuren een herkenbare naam en gebruik ze voor tekst en knoppen op je panelen.")}</p></div><div class="palette-intro"><div><strong>${studioT("Zachte, heldere en felle kleuren per kleurfamilie")}</strong><p>${studioT("Rustig blauw is standaard de kleur bij aan. Bij uit blijft het lampje standaard donker.")}</p></div><button data-action="add-palette-color">${studioT("+ Kleur toevoegen")}</button></div><div class="palette-manage-families">${groups}</div><div class="savebar"><div><strong>${studioT("Eén kleurenpalet voor je hele huis")}</strong><small>${studioT("Kleuren van gekoppelde sjablonen worden na bewaren op bereikbare panelen bijgewerkt als het ontwerp al up-to-date was.")}</small></div><button class="primary" data-action="save-palette">${studioT("Kleurenpalet bewaren")}</button></div>`}
function paletteUseCount(id){
 const designUses=[...ColorPalette.designFields(state)].filter(([object,key])=>object[key+'Id']===id).length;
 const buttonUses=state.modules.reduce((count,module)=>count+[0,1].filter(side=>{
  const {on,off,pulseColor}=ColorPalette.button(module,side);
  return [on,off,pulseColor,module.faceColors?.[side],module.faceColorsOn?.[side],module.facePulseColors?.[side]].includes(id);
 }).length,0);
 const defaults=(state.pageTemplates||[]).reduce((total,template)=>total+Object.entries(
  ColorPalette.templateColors[template.kind]||{}).filter(([key,color])=>!template.appearance?.[key]&&
  !template.appearance?.[key+'Id']&&ColorPalette.templateColorId(state,color)===id).length,0);
 return designUses+buttonUses+defaults;
}
async function paletteAction(action,value){
 if(action==='add-palette-color'){
  if(paletteDraft.length>=100){toast(studioT("Je kunt maximaal honderd kleuren bewaren."));return true;}
  paletteDraft.push(newPaletteColor(paletteDraft.length));
  render();
  document.querySelector(`[data-palette-index="${paletteDraft.length-1}"][data-palette-field="name"]`)?.focus();
  return true;
 }
 if(action==='delete-palette-color'){
  const index=paletteDraft?.findIndex(color=>color.id===value)??-1;
  if(index<0)return true;
  if(value==='soft-blue'||value==='warm-white'){
   toast(studioT("Deze kleur is een standaardkleur voor knoppen en blijft in het palet."));
   return true;
  }
  if(Object.values(ColorPalette.templateColors).some(fields=>Object.values(fields).some(
   id=>ColorPalette.templateColorId(state,id)===value))){
   toast(studioT('Deze standaardkleur hoort bij de paginasjablonen.'));
   return true;
  }
  if(paletteUseCount(value)){
   toast(studioT("Deze kleur is nog in gebruik. Kies eerst een andere kleur bij de onderdelen die haar gebruiken."));
   return true;
  }
  if(paletteDraft.length===1){
   toast(studioT("Het kleurenpalet moet minstens één kleur bevatten."));
   return true;
  }
  const next=paletteDraft[index+1]??paletteDraft[index-1];
  paletteDraft.splice(index,1);
  render();
  document.querySelector(`[data-action="delete-palette-color"][data-value="${CSS.escape(next.id)}"]`)?.focus({preventScroll:true});
  return true;
 }
 if(action==='save-palette'){
  try{
   const next=structuredClone(paletteDraft);
   next.forEach(color=>color.name=color.name.trim());
   const linked=structuredClone(state);
   const retainedIds=new Set(next.map(color=>color.id));
   ColorPalette.linkMatchingColors(linked,ColorPalette.colors(state).filter(color=>retainedIds.has(color.id)));
   const candidate={...linked,palette:next};
   ColorPalette.validate(candidate);
   const previous=state;
   state=candidate;
   state.panels.forEach(panel=>panel.dirty=true);
   persist();
   try{await queueSave({notifyError:false});}
   catch(error){if(state===candidate)state=previous;throw error;}
   paletteDraft=structuredClone(next);
   render();
   toast(studioT("Kleurenpalet bewaard."));
  }catch(e){toast(e.message);}
  return true;
 }
 return false;
}
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.dataset.paletteField)paletteDraft[+t.dataset.paletteIndex][t.dataset.paletteField]=t.value;
 if(t.type==='color'&&t.closest('.palette-card')){
  const card=t.closest('.palette-card');
  card.querySelector('.palette-color-preview').style.background=t.value;
  card.querySelector('.palette-hex').textContent=t.value.toUpperCase();
 }
 if(t.dataset.ledField&&editor)updateStatusLight(t);
});

/** Preview only the edited side, even if the device currently reports the opposite state. */
function updateStatusLight(input){
 const module=editor.item,side=Number(input.dataset.ledSide),key=input.dataset.ledField;
 module.ledColors??=[ColorPalette.button(module,0),ColorPalette.button(module,1)];
 module.ledColors[side]??=ColorPalette.button(module,side);
 if(key==='off'&&ButtonFaces.isMeasurement(module,side))module.ledColors[side].status??={};
 module.ledColors[side][key]=input.type==='checkbox'?input.checked:input.value||null;
 if(key==='pulse'||key==='pulseScreen'){
  editor.ledPreview='auto';
  editorRender();
  return;
 }
 editor.ledPreview=key;
 if(editor.defaultButton)return refreshPanelKeyPreview();
 if(editor.inlineKey){
  const led=document.querySelector('[data-compose-canvas] [data-action="compose-select"][aria-pressed="true"] .button-led-preview');
  if(!led)return;
  const color=moduleLedColor(module,side);
  led.style.setProperty('--button-led-color',color);
  led.classList.toggle('is-lit',color.toLowerCase()!=='#000000');
 }
 else $('#modal .libpreview').innerHTML=modulePreview(module);
}
