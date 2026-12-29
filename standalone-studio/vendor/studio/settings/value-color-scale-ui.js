const colorRuleDrafts = new WeakMap();

function valueIconFields(object,iconPosition,{screen=false,target='value-icon',field=key=>`data-prop="${key}"`}={}) {
 const icon=object.valueIcon;
 const color=ColorPalette.fieldColor(state,object,iconPosition?'color':'textColor');
 const picker=`<button type="button" class="${screen?'primary':'small'}" data-action="pick-icon" data-value="${target}">
  ${studioT(icon?'Icoon wijzigen':screen?'Icoon toevoegen':'Icoon bij de waarde')}</button>`;
 return `<div class="value-icon-fields">
  ${screen?picker:icon?iconTile(icon,color,target):picker}
  ${icon?`<button type="button" class="small" data-remove-value-icon="${target}">${studioT('Icoon verwijderen')}</button>`:''}
 </div>
 ${(icon||object.dynamicStyle?.rules.some(rule=>rule.icon))&&iconPosition?`<label class="field"><span>${studioT('Positie van het icoon')}</span>
  <select ${field('valueIconPosition')}>
   ${actionOption('before',studioT('Links'),object.valueIconPosition||'before')}
   ${actionOption('after',studioT('Rechts'),object.valueIconPosition||'before')}
   ${actionOption('above',studioT('Boven'),object.valueIconPosition||'before')}
   ${actionOption('below',studioT('Onder'),object.valueIconPosition||'before')}
  </select></label>`:''}`;
}

function colorScaleFields(object, capability, {hasLabel=false,includeIcon=true,selected=false,iconPosition=false,percentage=false,screen=false}={}) {
 const scale=object.colorScale;
 const numeric=capability?.type==='number' && !['local-time','grid-power'].includes(object.valueFormat);
 const exact=scale?.matches!==undefined;
 const entries=(exact?scale?.matches:scale?.stops) || [];
 const fixed=screen&&!scale?designColorField('Kleur','data-prop="colorId"',object,'color','#FFFFFF',true):'';
 const modes=screen?`<label class="field"><select aria-label="${esc(studioT('Kleur'))}" data-screen-color-mode>
  ${actionOption('fixed',studioT('Vaste kleur'),scale?(exact?'matches':'stops'):'fixed')}
  ${actionOption('stops',studioT('Numeriek bereik'),exact?'matches':scale?'stops':'fixed')}
  ${!percentage?actionOption('matches',studioT('Kleur per waarde'),exact?'matches':scale?'stops':'fixed'):''}
 </select></label>`:'';
 const rules=(screen?scale:capability||scale) ? `<fieldset class="value-color-scale" ${percentage?'data-scale-percentage':''}>
  ${screen?'':`<legend>${studioT('Kleur op basis van de waarde')}${selected ? ' ' + selectedObjectHint() : ''}</legend>
  <label class="toggleline"><input type="checkbox" data-scale-enabled data-scale-numeric="${numeric}" ${scale?'checked':''}>
   ${studioT('Kleur laten meeveranderen met de waarde')}</label>`}
  ${scale ? `
   ${!screen&&!percentage&&(numeric||!exact)? `<label class="field"><span>${studioT('Kleurregel')}</span><select data-scale-mode>
    <option value="stops" ${exact?'':'selected'}>${studioT('Numerieke schaal')}</option>
    <option value="matches" ${exact?'selected':''}>${studioT('Exacte tekstwaarde')}</option>
   </select></label>` : ''}
   <p class="muted">${studioT(exact?'Gebruik de exacte tekst zoals die op het scherm staat.':percentage?'Kies twee tot acht kleurpunten van de eerste balk (0%) tot de laatste balk (100%).':'Kies twee tot acht kleurpunten. Het paneel berekent de tussenkleuren.')}</p>
   ${exact?'':`<div class="value-color-scale-preview" data-scale-preview aria-hidden="true">${colorScalePreview(scale,percentage)}</div>`}
   <div class="value-color-points">${entries.map((stop,index)=>`
    <div class="value-color-point">
     <label class="field"><span>${studioT(exact?'Tekstwaarde':percentage?'Percentage':'Waarde')}</span>
      <input ${exact?'type="text" maxlength="48"':'type="number" step="0.001" min="'+(percentage?0:ValueColorScale.min)+'" max="'+(percentage?100:ValueColorScale.max)+'"'}
       required data-scale-value="${index}" value="${esc(stop?.value ?? '')}"></label>
     ${designColorField('Kleur',`data-scale-color="${index}"`,stop)}
     <button type="button" class="${screen?'screen-trash':'small'}" data-scale-remove="${index}" ${entries.length<=(exact?1:2)?'disabled':''}
      aria-label="${esc(studioT(screen?'Kleurregel verwijderen':'Verwijderen'))}">${screen?studioTrashIcon():studioT('Verwijderen')}</button>
     ${screen&&!exact?`<small class="screen-range-caption" data-scale-range="${index}">${esc(screenColorRange(entries,index))}</small>`:''}
    </div>`).join('')}</div>
   <button type="button" class="${screen?'primary':'small'}" data-scale-add ${entries.length>=(exact?ValueColorScale.maxMatches:ValueColorScale.maxPoints)?'disabled':''}>${studioT(screen?'Kleurregel toevoegen':exact?'Tekstwaarde toevoegen':'Kleurpunt toevoegen')}</button>
   ${hasLabel?`<label class="toggleline"><input type="checkbox" data-scale-label ${object.colorLabel?'checked':''}> ${studioT('Label mee laten kleuren')}</label>`:''}
   <p class="module-settings-error" data-scale-error role="status">${esc(colorScaleDraftMessage(scale))}</p>` : ''}
 </fieldset>` : '';
 return screen?(percentage?'<span hidden data-screen-scale-percentage></span>':'')+modes+(scale?rules:fixed):(includeIcon?valueIconFields(object,iconPosition):'')+rules;
}

function screenColorRange(entries,index) {
 const value=entries[index]?.value;
 if(!Number.isFinite(value))return '';
 const next=ValueColorScale.sorted(entries.filter(entry=>Number.isFinite(entry?.value))).find(entry=>entry.value>value);
 const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:3});
 return studioT(next?'Bereik: ⟦0⟧–⟦1⟧':'Bereik: ⟦0⟧ en hoger',
  {0:format.format(value),1:next?format.format(next.value):''});
}

function colorScaleDraftMessage(scale) {
 if (Array.isArray(scale?.matches)&&scale.matches.some(rule=>rule?.value==='')) return '';
 return studioError(checkStudioColorScale(scale));
}

function checkStudioColorScale(scale) {
 return ValueColorScale.check(ColorPalette.scaleColors(state,scale));
}

function roundedColorScalePoints(start,end,intervals) {
 const spacing=(end-start)/intervals;
 const interior=Array.from({length:intervals-1},(_,index)=>start+(index+1)*spacing);
 // Use whole values first, then tenths and hundredths if the marks get too close.
 for(const unit of [1000,100,10]) {
  const rounded=interior.map(point=>Math.sign(point)*Math.round(Math.abs(point)/unit)*unit||0);
  const points=[start,...rounded,end];
  if(points.every((point,index)=>index===0||point-points[index-1]>=spacing/2))return points;
 }
 return [start,...interior.map(Math.round),end];
}

function colorScalePreview(scale,percentage) {
 scale=ColorPalette.scaleColors(state,scale);
 if(!scale?.stops || ValueColorScale.check(scale))return '';
 const stops=ValueColorScale.sorted(scale.stops);
 const start=Math.round(stops[0].value*1000), end=Math.round(stops.at(-1).value*1000);
 const span=end-start;
 const intervals=Math.min(8,span);
 const format=new Intl.NumberFormat(studioLanguage,{style:percentage?'percent':'decimal',maximumFractionDigits:3});
 const sample=(point,visibility)=>{
  const value=point/1000;
  const color=ValueColorScale.colorAt(scale,value);
  const position=100*(point-start)/span;
  const label=format.format(percentage?value/100:value);
  return `<span class="value-color-sample" data-scale-sample="${value}" ${visibility}
   style="--scale-position:${position}%;color:${color}">${esc(label)}</span>`;
 };
 const ticks=roundedColorScalePoints(start,end,intervals).map((point,index)=>{
  const visibility=index===0?'data-scale-edge="start"':index===intervals?'data-scale-edge="end"':'data-scale-wide';
  return sample(point,visibility);
 }).join('');
 const middle=intervals>1?sample(roundedColorScalePoints(start,end,2)[1],'data-scale-narrow'):'';
 const gradient=stops.map(stop=>`${stop.color} ${100*(Math.round(stop.value*1000)-start)/span}%`).join(', ');
 return `<div class="value-color-scale-ticks">${ticks}${middle}</div>
  <div class="value-color-ramp" style="background:linear-gradient(to right,${gradient})"></div>`;
}

function colorScaleTarget(control) {
 if (control?.closest('#value-layout-picker')) return valueLayoutSession?.barAppearance;
 const field=control?.closest('[data-free-object]');
 if (field) return freeMeasurement(Number(field.dataset.freeObject));
 if (editor?.kind==='screens') return editor.item.elements[selected];
 if (editor?.kind==='modules') return ButtonFaces.measurement(editor.item,editor.moduleSide ?? 0);
 return null;
}

function colorScalePreviewColor(object, displayed) {
 const scale=object.colorScale;
 if (scale?.valueId!==undefined && scale.valueId!==object.valueId) return '';
 return ValueColorScale.colorAt(ColorPalette.scaleColors(state,scale),displayed);
}

function previewValueIcon(icon) {
 if (!icon) return '';
 if(IconLibrary.isMulticolor(icon)){const image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(IconLibrary.svg(icon));return `<span class="preview-value-icon preview-value-icon-color" aria-hidden="true" style="background:transparent url('${esc(image)}') center/contain no-repeat;mask-image:none"></span>`;}
 const mask='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(IconLibrary.svg(icon,'#FFFFFF'));
 return `<span class="preview-value-icon" aria-hidden="true" style="mask-image:url('${esc(mask)}')"></span>`;
}

function refreshColorScalePreview(control) {
 if (control.closest('#value-layout-picker')) renderValueLayoutPreview();
 else if (editor.kind==='modules') refreshButtonLayoutPreview();
 else {
  const preview=$(`[data-element="${selected}"]`);
  if (preview) preview.outerHTML=elementHTML(editor.item.elements[selected],selected);
 }
}

function redrawColorScaleEditor(control,selector) {
 const picker=control.closest('#value-layout-picker');
 if (picker) {
  const top=picker.querySelector('.modalbody').scrollTop;
  renderValueLayouts();
  picker.querySelector('.modalbody').scrollTop=top;
  picker.querySelector(selector)?.focus();
  return;
 }
 const field=control.closest('[data-free-object]');
 redrawEditorAt(field ? `[data-free-object="${field.dataset.freeObject}"] ${selector}` : selector);
}

function colorRuleDraft(object, mode) {
 const current=object.colorScale;
 if (!colorRuleDrafts.has(object)) colorRuleDrafts.set(object,{});
 const drafts=colorRuleDrafts.get(object);
 if (current) drafts[current.matches?'matches':'stops']=current;
 return drafts[mode] || (mode==='matches' ? {matches:[{value:'',colorId:ColorPalette.defaultId(state,'bright-blue')}]} :
  {stops:[{value:0,colorId:ColorPalette.defaultId(state,'bright-blue')},{value:100,colorId:ColorPalette.defaultId(state,'bright-orange')}]});
}

document.addEventListener('change',event=>{
 const input=event.target;
 const object=colorScaleTarget(input);
 if (!object) return;
 if(input.hasAttribute('data-screen-color-mode')){
  const scope=input.closest('[data-screen-section]');
  if(input.value==='fixed'){
   if(object.colorScale)colorRuleDraft(object,object.colorScale.matches?'matches':'stops');
   delete object.colorScale;
  }else if(!object.colorScale&&input.value==='stops'&&scope?.querySelector('[data-screen-scale-percentage]')&&!colorRuleDrafts.get(object)?.stops){
   object.colorScale=ValueLayouts.barColorScale();
  }else object.colorScale=colorRuleDraft(object,input.value);
  redrawColorScaleEditor(input,'[data-screen-color-mode]');
 } else if (input.hasAttribute('data-scale-enabled')) {
  const mode=input.dataset.scaleNumeric==='true'?'stops':'matches';
  if (input.checked) {
   const drafts=colorRuleDrafts.get(object);
   object.colorScale=drafts?.last || (input.closest('[data-scale-percentage]')
    ?ValueLayouts.barColorScale():colorRuleDraft(object,mode));
  } else {
   colorRuleDraft(object,mode);
   colorRuleDrafts.get(object).last=object.colorScale;
   delete object.colorScale;
  }
  redrawColorScaleEditor(input,'[data-scale-enabled]');
 } else if (input.hasAttribute('data-scale-mode')) {
  object.colorScale=colorRuleDraft(object,input.value);
  redrawColorScaleEditor(input,'[data-scale-mode]');
 } else if (input.hasAttribute('data-scale-label')) {
  object.colorLabel=input.checked;
  refreshColorScalePreview(input);
 }
});

document.addEventListener('input',event=>{
 const input=event.target;
 const {scaleValue,scaleColor}=input.dataset;
 if (scaleValue===undefined && scaleColor===undefined) return;
 const scale=colorScaleTarget(input)?.colorScale;
 if (!scale) return;
 const entries=scale.matches || scale.stops;
 const index=Number(scaleValue ?? scaleColor);
 const stop=entries[index];
 const value=scale.matches ? input.value : input.value==='' ? null : input.valueAsNumber;
 entries[index]=scaleValue!==undefined ? {...stop,value} : {...stop,colorId:input.value};
 const fieldset=input.closest('.value-color-scale');
 const preview=fieldset?.querySelector('[data-scale-preview]');
 if(preview)preview.innerHTML=colorScalePreview(scale,fieldset.hasAttribute('data-scale-percentage'));
 input.closest('.value-color-scale')?.querySelectorAll('[data-scale-range]').forEach(label=>{
  label.textContent=screenColorRange(entries,Number(label.dataset.scaleRange));
 });
 const error=input.closest('.value-color-scale')?.querySelector('[data-scale-error]');
 if (error) error.textContent=colorScaleDraftMessage(scale);
 refreshColorScalePreview(input);
});

function nextColorPoint(entries,max=ValueColorScale.max) {
 const used=new Set(entries.map(stop=>stop?.value));
 let next=Math.floor(Math.max(0,...[...used].filter(Number.isFinite)))+1;
 if (next>max) {
  next=0;
  while (used.has(next)) ++next;
 }
 return next;
}

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-scale-add], [data-scale-remove], [data-remove-value-icon]');
 if (!button || button.disabled) return;
 const object=colorScaleTarget(button);
 if (!object) return;
 if (button.hasAttribute('data-remove-value-icon')) {
  delete object.valueIcon;
  if(editor.kind==='screens')fitAutoScreenTextBox(object);
  redrawEditorAt(`[data-value="${button.dataset.removeValueIcon||'value-icon'}"]`);
  return;
 }
 const scale=object.colorScale;
 if (!scale) return;
 const entries=scale.matches || scale.stops;
 if (button.hasAttribute('data-scale-add')) {
  entries.push({value:scale.matches?'':nextColorPoint(entries,button.closest('[data-scale-percentage]')?100:ValueColorScale.max),colorId:ColorPalette.defaultId(state,'bright-yellow')});
  redrawColorScaleEditor(button,`[data-scale-value="${entries.length-1}"]`);
 } else {
  const index=Number(button.dataset.scaleRemove);
  entries.splice(index,1);
  redrawColorScaleEditor(button,`[data-scale-value="${Math.min(index,entries.length-1)}"]`);
 }
});

// Only the editor holds test input and inactive mode drafts.
const dynamicDrafts=new WeakMap();
/** Reset a simulation when switching sources without storing input in the design. */
function dynamicDraft(object){
 let draft=dynamicDrafts.get(object);
 if(!draft||draft.source!==object.source){
  draft={source:object.source,recent:[],modes:{}};
  dynamicDrafts.set(object,draft);
 }
 return draft;
}

/** List raw enum IDs and Boolean keys without mistaking labels for IDs. */
function dynamicChoices(cap){
 return cap?.type==='boolean'?['off','on']:(Array.isArray(cap?.values)?cap.values:[])
  .map(entry=>ValueColorScale.sourceKey(entry?.id??entry)).filter(Boolean);
}

/** Use the same rule for test values, the canvas and refreshed device readings. */
function dynamicFace(object,cap,button){
 const style=object.dynamicStyle;
 const index=ValueColorScale.matchRule(style,cap?.value);
 const rule=style.rules[index]||{};
 const color=ColorPalette.fieldColor(state,rule,'color',ColorPalette.fieldColor(state,object));
 const icon=style.show==='text'?'':rule.icon||object.valueIcon;
 const text=style.show==='icon'?'':rule.text||(button?
  ButtonFaces.measureValue(object,cap,cap?.value,configuration?.dateTime).text:screenTextContent(object,cap).text);
 return {text,icon,color,index};
}

/** Fit the selected reading or center a single icon in the entire field. */
function dynamicPreview(object,cap,button){
 const {text,icon,color}=dynamicFace(object,cap,button);
 if(object.dynamicStyle.show==='icon')return icon?iconImage(icon,color):'';
 return fittedPreview({...object,valueIcon:icon},text,button?object:DisplayModel.mainBox(object),color,button);
}

/** Seed both entry points with the same boolean or enumeration values. */
function initialDynamicRules(cap){
 const known=[...new Set(dynamicChoices(cap))].filter(key=>new TextEncoder().encode(key).length<=48).slice(0,ValueColorScale.maxMatches);
 return {numeric:numericComparison([],cap),rules:known.map(value=>({value}))};
}

/** Advertise the feature once when the user enables it. */
function newDynamicStyle(cap,show){
 if(typeof DesignAdvice!=='undefined')DesignAdvice.adding('dynamicStyle');
 return {mode:'comparisons',show,...initialDynamicRules(cap)};
}

/** An icon has one symbol and an optional tint per exact source key. */
function newIconStyle(){
 if(typeof DesignAdvice!=='undefined')DesignAdvice.adding('dynamicStyle');
 return {mode:'exact',show:'icon',rules:[]};
}

/** Show known states directly, or provide an editable key for arbitrary numbers and text. */
function iconRuleFields(object,cap){
 const rules=object.dynamicStyle.rules;
 const known=dynamicChoices(cap);
 const fixed=known.length>0&&known.length<=ValueColorScale.maxMatches&&rules.length===known.length&&rules.every(r=>known.includes(r.value));
 const rows=(rules.length?rules:[{value:''}]).map((rule,index)=>{
  const title=cap?.type==='boolean'?studioT(rule.value==='on'?'Aan':'Uit'):
   cap?.values?.find?.(entry=>entry?.id===rule.value)?.title||rule.value;
  const key=fixed?`<strong>${esc(title)}</strong>`:`<label class="field"><span>${studioT('Waarde')}</span>
   <input data-dyn="exact-key" maxlength="48" required value="${esc(rule.value)}"></label>`;
  const tint=ColorPalette.fieldColor(state,rule,'color',ColorPalette.fieldColor(state,object));
  const symbol=rule.icon?iconImage(rule.icon,tint):'';
  const color=rule.icon&&!IconLibrary.isMulticolor(rule.icon)?
   paletteColorField(studioT('Icoonkleur'),'data-dyn="color"',rule.colorId,studioT('Standaard'),ColorPalette.fieldColor(state,object)):'';
  return `<div class="icon-rule" data-dyn-row="${index}">
   ${key}
   <button type="button" class="icon-rule-pick" data-dyn="icon" aria-haspopup="dialog">${symbol}${studioT(rule.icon?'Icoon wijzigen':'Kies een icoon')}</button>
   ${rule.icon||!fixed&&rules.length?`<button type="button" class="small" data-dyn="${fixed?'unpick':'remove'}" aria-label="${studioT(fixed?'Icoon verwijderen':'Verwijderen')}">${studioTrashIcon()}</button>`:''}
   ${color}
  </div>`;
 }).join('');
 const add=!fixed&&rules.length<ValueColorScale.maxMatches?`<button type="button" data-dyn="exact-add">${studioT('Waarde toevoegen')}</button>`:'';
 return `<div data-dynamic class="icon-rules">${rows}<small data-dyn-error role="status">${ValueColorScale.checkStyle(object.dynamicStyle)?studioT('Ongeldige weergaveregel.'):''}</small>${add}</div>`;
}

/** Render optional overrides beside a test input that never writes to the source. */
function dynamicFields(object,cap,preset=false){
 if(preset&&object.dynamicStyle?.mode==='exact')return iconRuleFields(object,cap);
 const style=object.dynamicStyle;
 const mode='<label class="field"><span>'+studioT('Opmaak')+'</span><select data-dyn="style">'+
  actionOption('fixed',studioT('Vaste opmaak'),style?'':'fixed')+actionOption('dynamic',studioT('Dynamische opmaak'),style?'dynamic':'')+'</select></label>';
 if(!style)return '<div data-dynamic>'+mode+'</div>';
 const draft=dynamicDraft(object);
 const range=style.mode==='ranges',ordered=style.mode==='comparisons';
 const known=dynamicChoices(cap);
 const value=draft.test??ValueColorScale.sourceKey(cap?.value);
 const options=list=>[...new Set(list)].map(v=>actionOption(v,v,'')).join('');
 const active=ValueColorScale.matchRule(style,value);
 const appearance=r=>{
  const color=ColorPalette.fieldColor(state,r,'color',ColorPalette.fieldColor(state,object));
  const icon=r.icon||object.valueIcon;
  return `${style.show==='text'?'':`<button type="button" class="small dynamic-icon" data-dyn="icon" aria-label="${studioT('Kies een icoon')}">${icon?iconImage(icon,color):'＋'}</button>
   ${r.icon?`<button type="button" class="small" data-dyn="unpick" aria-label="${studioT('Icoon verwijderen')}">×</button>`:''}`}
   ${paletteColorField(studioT('Kleur'),'data-dyn="color"',r.colorId,studioT('Standaard'),color)}
   ${style.show==='icon'?'':`<label class="field"><span>${studioT(preset?'Label':'Tekst')}</span><input data-dyn="text" maxlength="48" value="${esc(r.text||'')}" placeholder="${studioT('Bronwaarde')}"></label>`}
`;
 };
 const rows=ordered?comparisonRows({...style,source:object.source},cap,r=>`<div class="dynamic-row">${appearance(r)}</div>`,active):style.rules.map((r,i)=>{
  const next=style.rules[i+1];
  const name=!range?r.value:studioT(next?'⟦0⟧ tot ⟦1⟧':'Vanaf ⟦0⟧',{0:r.value,1:next?.value});
  return `<div class="dynamic-row${active===i?' is-current':''}" data-dyn-row="${i}">
   <button type="button" class="small" data-dyn="use">${esc(name)}</button>
   ${appearance(r)}
   <button type="button" class="screen-trash" data-dyn="remove" aria-label="${studioT('Verwijderen')}">${studioTrashIcon()}</button>
  </div>`;
 }).join('');
 const current=ValueColorScale.sourceKey(cap?.value);
 return `<div data-dynamic class="dynamic-fields">${preset?'':mode+`
  <label class="field"><span>${studioT('Toon op paneel')}</span><select data-dyn="show">${[['both','Icoon en tekst'],['icon','Alleen icoon'],['text','Alleen tekst']].map(([key,title])=>actionOption(key,studioT(title),style.show)).join('')}</select></label>`}
  <label class="field"><span>${studioT('Regels voor')}</span><select data-dyn="mode">${actionOption('exact',studioT('Exacte waarden'),style.mode)}${actionOption('ranges',studioT('Bereiken'),style.mode)}${actionOption('comparisons',studioT('Vergelijkingen'),style.mode)}</select></label>
  <div class="dynamic-sample" data-dyn-preview aria-live="polite">${dynamicSample(object,cap,value)}</div>
  ${ordered?`<small>${studioT('Eerste passende regel')}</small>`:''}
  <label class="field"><span>${studioT('Testwaarde')}</span><input data-dyn="test" maxlength="48" value="${esc(value)}"></label>
  <div class="dynamic-actions"><button type="button" class="small" data-dyn="current">${studioT('Huidige waarde')} · ${esc(current||'—')}</button>
  <button type="button" class="small" data-dyn="history">${studioT('Eerder ontvangen')}</button></div>
  ${known.length||draft.loaded?`<select aria-label="${studioT('Testwaarde')}" data-dyn="choose"><option value="">${studioT('Kies een waarde')}</option>
   ${known.length?`<optgroup label="${studioT('Bekende waarden')}">${options(known)}</optgroup>`:''}
   ${draft.loaded?`<optgroup label="${studioT('Eerder ontvangen')}">${options(draft.recent)}</optgroup>`:''}</select>`:''}
  ${draft.loaded?draft.recent.length?`<button type="button" class="small" data-dyn="clear">${studioT('Geschiedenis wissen')}</button>`:`<small>${studioT('Nog geen waarden ontvangen.')}</small>`:''}
  <button type="button" class="primary" data-dyn="add">${studioT(range?'Bereik toevoegen vanaf testwaarde':'Testwaarde toevoegen')}</button>
  <small role="status" data-dyn-error>${ValueColorScale.checkStyle(style)?studioT('Ongeldige weergaveregel.'):''}</small>${rows}
  </div>`;
}

/** Show the selected test result without changing the live preview catalogue. */
function dynamicSample(object,cap,key){
 const number=cap?.type==='number'?ValueColorScale.decimal(key):NaN;
 const raw=Number.isFinite(number)?number:key;
 const value=cap?.type==='boolean'&&['on','off'].includes(raw)?raw==='on':raw;
 const face=dynamicFace(object,{...cap,value},editor.kind==='modules');
 return `<span style="color:${esc(face.color)}">${face.icon?iconImage(face.icon,face.color):''}${esc(face.text)}</span>`;
}

/** Keep test input and replacement labels editable without rebuilding the form. */
function refreshDynamic(root,object){
 const key=root.querySelector('[data-dyn="test"]').value;
 const index=ValueColorScale.matchRule(object.dynamicStyle,key);
 root.querySelector('[data-dyn-preview]').innerHTML=dynamicSample(object,capabilityFor(object),key);
 root.querySelectorAll('[data-dyn-row]').forEach((row,i)=>row.classList.toggle('is-current',i===index));
 root.querySelector('[data-dyn-error]').textContent=ValueColorScale.checkStyle(object.dynamicStyle)?studioT('Ongeldige weergaveregel.'):'';
}

/** Handle free display and button fields through the same editor commands. */
async function editDynamic(event){
 const control=event.target.closest?.('[data-dyn]');
 if(!control||event.type!==(control.tagName==='BUTTON'?'click':control.tagName==='SELECT'?'change':'input'))return;
 const root=control.closest('[data-dynamic]'),object=colorScaleTarget(control);
 if(!root||!object)return;
 const draft=dynamicDraft(object),cap=capabilityFor(object),style=object.dynamicStyle;
 const key=control.dataset.dyn,idx=Number(control.closest('[data-dyn-row]')?.dataset.dynRow);
 const rule=style?.rules[idx],input=root.querySelector('[data-dyn="test"]');
 const compact=root.classList?.contains('icon-rules');
 const redraw=()=>redrawEditorAt(compact?`[data-dyn-row="${Math.max(0,Math.min(idx,style.rules.length-1))}"] [data-dyn="icon"]`:
  root.querySelector('[data-dyn="style"]')?'[data-dyn="style"]':'[data-dyn="mode"]');
 const error=message=>{root.querySelector('[data-dyn-error]').textContent=message;};
 if(key==='style'){
  if(control.value==='fixed'){draft.style=style;delete object.dynamicStyle;}
  else{
   object.dynamicStyle=draft.style||newDynamicStyle(cap,'both');
   if(['grid-power','local-time'].includes(object.valueFormat))delete object.valueFormat;
  }
 }else if(!style)return;
 else if(key==='exact-key'){
  const entry=rule||(style.rules[idx]={});
  entry.value=ValueColorScale.sourceKey(control.value);
  error(ValueColorScale.checkStyle(style)?studioT('Vul een unieke waarde in. Maximaal 16 regels en 48 UTF-8-bytes per tekst.'):'');
  refreshColorScalePreview(control);
  return;
 }else if(key==='exact-add'){
  if(!style.rules.length)return root.querySelector('[data-dyn="exact-key"]').focus();
  if(style.rules.length>=ValueColorScale.maxMatches||ValueColorScale.checkStyle(style))return error(studioT('Vul een unieke waarde in. Maximaal 16 regels en 48 UTF-8-bytes per tekst.'));
  style.rules.push({value:''});
  const selector=`[data-dyn-row="${style.rules.length-1}"] [data-dyn="exact-key"]`;
  redrawEditorAt(selector);
  $(selector)?.focus();
  return;
 }else if(key==='mode'){
  draft.modes[style.mode]=style.rules;
  style.mode=control.value;style.rules=draft.modes[style.mode]||[];
  if(style.mode==='comparisons')style.numeric=numericComparison(style.rules,cap);
  else delete style.numeric;
 }else if(style.mode==='comparisons'&&['blank','op','value','to','remove','up','down'].includes(key)){
  changeComparison(style.rules,idx,key,control.value);
  style.numeric=numericComparison(style.rules,cap);
  if(key==='value'||key==='to'){
   refreshDynamic(root,object);
   return;
  }
 }else if(key==='show')style.show=control.value;
 else if(key==='icon')return openIconPicker('dynamic-icon',id=>{
  const entry=rule||(style.rules[idx]={value:''});
  entry.icon=id;
  redraw();
 });
 else if(key==='unpick')delete rule.icon;
 else if(key==='color'){if(control.value)rule.colorId=control.value;else delete rule.colorId;delete rule.color;}
 else if(key==='remove')style.rules.splice(idx,1);
 else if(key==='history'||key==='clear'){
  try{
   const result=await api('POST','/studio/live/recent',{source:object.source,clear:key==='clear'});
   if(!root.isConnected||draft.source!==object.source)return;
   draft.recent=result.values;draft.loaded=true;
  }catch{return error(studioT('Geschiedenis niet beschikbaar.'));}
 }else if(key==='add'){
  const raw=ValueColorScale.sourceKey(input.value);
  const value=style.mode==='ranges'?Number(raw.replace(',','.')):raw;
  const added={value};
  const rules=[...style.rules,added];
  const issue=ValueColorScale.checkStyle({...style,rules});
  if(!raw||issue)return error(studioT('Vul een unieke waarde in. Maximaal 16 regels en 48 UTF-8-bytes per tekst.'));
  style.rules=style.mode==='ranges'?ValueColorScale.sorted(rules):rules;
  draft.test=raw;
 }else{
  if(key==='text'){
   rule.text=control.value;
   refreshDynamic(root,object);
   return;
  }
  draft.test=input.value=key==='use'?String(rule.value):key==='current'?ValueColorScale.sourceKey(cap?.value):control.value;
  refreshDynamic(root,object);
  return;
 }
 redraw();
 if(key==='blank')document.querySelector('[data-dyn-row="'+(style.rules.length-1)+'"] [data-dyn="value"]')?.focus();
}
for(const type of ['click','change','input'])document.addEventListener(type,editDynamic);
document.addEventListener('keydown',event=>{
 if(event.key!=='Enter'||event.isComposing||!event.target.matches?.('[data-dyn="test"]'))return;
 event.preventDefault();
 event.target.closest('[data-dynamic]').querySelector('[data-dyn="add"]').click();
});
document.addEventListener('change',event=>{
 if(event.target.matches?.('[data-dyn="text"]'))refreshColorScalePreview(event.target);
});
