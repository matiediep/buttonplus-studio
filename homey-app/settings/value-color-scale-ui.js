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
 ${icon&&iconPosition?`<label class="field"><span>${studioT('Positie van het icoon')}</span>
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
   ${hasLabel?`<label class="toggleline"><input type="checkbox" data-scale-label ${object.colorLabel?'checked':''}> ${studioT('Bovenlabel mee laten kleuren')}</label>`:''}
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
