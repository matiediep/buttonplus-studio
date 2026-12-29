// Native knob screen layout controls and previews.
function iconTile(id,color,target,label='Icoon wijzigen',mark=false) {
 return `<button type="button" class="button-icon-tile" data-action="pick-icon" data-value="${target}"
  aria-label="${esc(studioT(label))}" title="${esc(studioT(label))}">${iconImage(id,color)}
  ${mark?'<span class="button-icon-edit-mark" aria-hidden="true">✎</span>':''}</button>`;
}

function buttonFontFamilyField(value, attributes) {
 return `<label class="field"><span>${studioT('Lettertype')}</span><select ${attributes}>${DisplayModel.FONT_FAMILIES.map(f=>`<option value="${f.id}" ${DisplayModel.fontFamily(value,true).id===f.id?'selected':''}>${esc(studioT(f.name))}</option>`).join('')}</select></label>`;
}
// Shared controls for screen objects, module faces, readings and top labels.
function textFitFields(object,target,key='textFit') {
 const fit=object[key];
 const attr=part=>`data-fit-part="${part}" data-fit-target="${target}" data-fit-key="${key}"`;
 const labels=[studioT('Automatisch verkleinen'),studioT('Meerdere regels'),studioT('Meerdere regels en verkleinen'),studioT('Afkorten met …')];
 const modes=DisplayModel.fitModes.map((mode,i)=>actionOption(mode,labels[i],fit?.mode)).join('');
 let html=`<label class="field"><span>${studioT('Tekst passend maken')}</span><select ${attr('mode')}>
  ${fit?'':actionOption('',studioT('Bestaande weergave'),'')}${modes}</select></label>`;
 if(['wrap','wrapShrink'].includes(fit?.mode))html+=`<label class="field"><span>${studioT('Maximaal aantal regels')}</span>
  <select ${attr('lines')}>${[0,2,3,4].map(n=>actionOption(String(n),n||studioT('Automatisch'),String(fit.lines??0))).join('')}</select></label>`;
 if(['shrink','wrapShrink'].includes(fit?.mode))html+=`<label class="field"><span>${studioT('Minimale lettergrootte (px)')}</span>
  <input type="number" required min="1" max="320" ${attr('min')} value="${esc(fit.min??12)}"></label>`;
 return `<div class="text-fit-fields">${html}</div>`;
}

// Enter in a fixed field selects wrapping without replacing the active textarea.
function applyTextBreak(input,object,target,key='textFit') {
 if(!input.value.includes('\n')||['wrap','wrapShrink'].includes(object[key]?.mode))return;
 if(!object[key]&&typeof DesignAdvice!=='undefined')DesignAdvice.adding('textFit');
 object[key]={...object[key],mode:object[key]?.mode==='shrink'?'wrapShrink':'wrap'};
 const control=$(`[data-fit-target="${target}"][data-fit-key="${key}"][data-fit-part="mode"]`);
 if(control)control.closest('.text-fit-fields').outerHTML=textFitFields(object,target,key);
}

// Resolve the active draft at input time so duplicated objects stay independent.
document.addEventListener('input',event=>{
 const input=event.target;
 const {fitPart:part,fitTarget:target,fitKey:key}=input.dataset;
 if(!part || !editor || !input.checkValidity())return;
 const side=editor.moduleSide??0;
 const object=target==='screen'?editor.item.elements[selected]:target==='measure'?ButtonFaces.measurement(editor.item,side):
  target==='layout'?editableLayout(editor.item,side):freeMeasurement(Number(target));
 if(!object)return;
 if(!object[key]&&typeof DesignAdvice!=='undefined')DesignAdvice.adding('textFit');
 const fit=object[key]??={};
 fit[part]=part==='mode'?input.value:Number(input.value);
 if(part==='mode')redrawEditorAt(`[data-fit-target="${target}"][data-fit-key="${key}"][data-fit-part="mode"]`);
 else if(target==='screen'){
  const node=$(`[data-element="${selected}"]`);
  if(node)node.outerHTML=elementHTML(object,selected);
 }else{
  if(object.type==='text'){
   const node=$(`[data-free-field="${target}"]`);
   if(node)refreshFreeField(node,object);
  }
  refreshButtonLayoutPreview();
 }
});

function textFontFields(value,max,sizeAttributes,fontAttributes) {
 return `<div class="text-font-row">${layoutSizeField(value.size,max,sizeAttributes)}${buttonFontFamilyField(value,fontAttributes)}</div>`;
}
function layoutSizeField(value, max, attributes) {
 return `<label class="field"><span>${studioT('Grootte (px)')}</span>
  <input type="number" min="1" max="${max}" placeholder="${studioT('Automatisch')}" ${attributes}
   value="${value === 'auto' || value === undefined ? '' : value}"></label>`;
}

/** Order the label and content like the active page, preserving free layouts. */
function layoutSample(type,below) {
 const icon = iconImage('sun','#FFD24A');
 const label = `<small>${studioT('Label')}</small>`;
 const value = '<span>21,5</span>';
 const labelled=content=>below?content+label:label+content;
 if(type==='icon-value-label')return labelled(icon);
 if(type==='icon-value')return icon;
 if(type==='value-with-label')return labelled(value);
 if(type==='value')return value;
 if (type === 1) return '<span>Aa</span>';
 if (type === 2) return icon;
 if (type === 3) return labelled(icon);
 if (type === 4) return labelled('<span>Aa</span>');
 return `<span class="layout-sample-free">${icon}<span>Aa</span><small>21,5</small></span>`;
}

/** Recognise the icon and optional fixed text, leaving older value labels and ranges editable as free fields. */
function buttonIconPreset(layout){
 if(layout?.type!==5||!layout.objects?.length||layout.objects.length>2)return null;
 const [field,label]=layout.objects;
 if(field.type!=='value'||field.textAlign!=='center'||field.textFit?.mode!=='ellipsis'||field.x!==0||field.width!==160||
    field.dynamicStyle?.show!=='icon'||field.dynamicStyle.mode!=='exact'||!['above','below'].includes(field.valueIconPosition))return null;
 if(!label)return field.y===0&&field.height===80?'icon-value':null;
 const below=field.valueIconPosition==='above';
 return field.height===57&&field.y===(below?0:23)&&label.type==='text'&&label.x===0&&label.width===160&&
  label.y===(below?57:0)&&label.height===23?'icon-value-label':null;
}

/** Reuse an unambiguous reading when the user explicitly changes the layout. */
function newButtonIconField(objects){
 const readings=objects?.filter(obj=>obj.type==='value')||[];
 const reading=readings.length===1?readings[0]:null;
 const field={...defaultFreeObject('value',0),x:0,width:160,textAlign:'center',textFit:DisplayModel.defaultTextFit('label'),
  valueIconPosition:buttonLabelBelow()?'above':'below',dynamicStyle:newIconStyle()};
 if(reading?.source){
  field.source=reading.source;
  const style=reading.dynamicStyle;
  if(style?.mode==='exact'||(style?.mode==='comparisons'&&style.rules.every(row=>!row.op||row.op==='eq'))){
   field.dynamicStyle.rules=style.rules.map(({value,icon,colorId,color})=>({value,icon,colorId,color}));
  }else field.dynamicStyle.rules=initialDynamicRules(capabilityFor(field)).rules;
 }
 return field;
}

/** Keep label text independent of all source values, including missing readings. */
function fixedIconLabel(side,objects){
 const texts=objects?.filter(obj=>obj.type==='text')||[];
 const text=editor.item?.topLabels?.[side]||(texts.length===1?texts[0].text:'')||editor.defaultName||'';
 return {...defaultFreeObject('text',0),text,x:0,width:160,height:23,textAlign:'center',textFit:DisplayModel.defaultTextFit('label')};
}

/** Preserve the free design, symbol mappings and label separately during layout changes. */
function switchButtonIconPreset(layout,side,id){
 const current=buttonIconPreset(layout);
 const dynamic=id==='icon-value'||id==='icon-value-label';
 if(!current&&!dynamic)return;
 const draft=(editor.usageDrafts??=[{},{}])[side];
 if(current){
  draft.iconField=layout.objects[0];
  if(layout.objects[1])draft.iconLabel=layout.objects[1];
 }else draft.freeObjects=layout.objects;
 if(!dynamic){
  if(draft.freeObjects)layout.objects=draft.freeObjects;
  else delete layout.objects;
  return;
 }
 const field=draft.iconField??newButtonIconField(draft.freeObjects);
 const labelled=id==='icon-value-label',below=field.valueIconPosition==='above';
 field.y=labelled&&!below?23:0;
 field.height=labelled?57:80;
 layout.objects=[field];
 if(labelled){
  const label=draft.iconLabel??fixedIconLabel(side,draft.freeObjects);
  label.y=below?57:0;
  layout.objects.push(label);
 }
}

/** Place the label on the same side as the fixed button layouts. */
function buttonLabelBelow(){
 return typeof editor!=='undefined'&&editor?.placement&&!editor.defaultButton&&
  DevicePages.buttonSheets(panel(),page())[0].buttonLabelPosition!=='top';
}

/** Show the current face and reuse its preview in the module and page button picker. */
function buttonLayoutChoice(module, side) {
 const layout=ButtonFaces.layout(module,side);
 const selected=buttonMeasurementLayout(module,side)??buttonIconPreset(layout)??layout.type;
 const layouts=[
  ...ButtonFaces.layouts.filter(option=>option.id!==5),
  {id:'icon-value',name:'Icoon op basis van een waarde'},
  {id:'icon-value-label',name:'Icoon op basis van een waarde met vast label'},
  {id:'value-with-label',name:'Uitgelezen waarde met vast label'},
  {id:'value',name:'Alleen uitgelezen waarde'},
  ButtonFaces.layouts.find(option=>option.id===5),
 ];
 const housing = side ? 'mini-button mini-button-right' : 'mini-button';
 const below=buttonLabelBelow();
 const choices=layouts.map(({id,name})=>
  `<label><input type="radio" name="button-layout" data-button-layout="${side}" value="${id}" ${selected===id?'checked':''}>
   <span class="${housing} layout-thumbnail" aria-hidden="true">
    <span class="button-led-preview is-lit"></span>
    <span class="mini-screen layout-sample-face">${layoutSample(id,below)}</span>
   </span>
   <span class="button-layout-name">${esc(studioT(name))}</span></label>`);
 return `<fieldset class="button-layout-choice"><legend>${studioT('Indeling knopscherm')}</legend>
  <div class="button-layout-options">${choices.join('')}</div>
 </fieldset>`;
}

/** Restore keyboard focus to the selected option after the properties change. */
function redrawButtonLayoutChoice() {
 redrawEditorAt('.button-layout-choice');
 $('[data-button-layout]:checked')?.focus({preventScroll:true});
}

/** Reveal the complete grid when opening Display or expanding its layout section. */
document.addEventListener('click',event=>{
 if(!event.target.closest('[data-action="compose-properties"][data-value="display"],[data-module-group="display"],[data-default-tab="style"],[data-screen-section="display"] > summary'))return;
 requestAnimationFrame(()=>{
  const grid=$('[data-screen-section="display"][open] .button-layout-choice');
  if(grid?.getClientRects().length)grid.scrollIntoView({block:'nearest',inline:'nearest'});
 });
},true);

/** Move through the previews without changing the design until Enter or Space. */
document.addEventListener('keydown',event=>{
 const option=event.target.closest('[data-button-layout]');
 if(!option||event.altKey||event.ctrlKey||event.metaKey)return;
 if(event.key==='Enter'){
  event.preventDefault();
  option.click();
  return;
 }
 const step={ArrowDown:3,ArrowUp:-3,ArrowLeft:-1,ArrowRight:1}[event.key];
 if(!step&&event.key!=='Home'&&event.key!=='End')return;
 event.preventDefault();
 const options=[...option.closest('.button-layout-options').querySelectorAll('[data-button-layout]')];
 const index=event.key==='Home'?0:event.key==='End'?options.length-1:
  (options.indexOf(option)+step+options.length)%options.length;
 options[index].focus();
},true);

/** Keep the picker outside the label so it cannot capture textarea focus. */
function emojiFieldButton(){
 const title=studioT('Emoji');
 return `<button type="button" data-action="open-emoji" aria-haspopup="dialog" title="${title}" aria-label="${title}">😀</button>`;
}

function fixedButtonFaceFields(faces,render) {
 if(faces.length===1)return render(faces[0]);
 const cards=faces.map(face=>{
  const fields=render(face);
  return fields?`<div class="module-face"><h4>${studioT(face.mode==='on'?'Bij aan':'Bij uit')}</h4>${fields}</div>`:'';
 });
 return cards.some(Boolean)?`<div class="module-faces">${cards.join('')}</div>`:'';
}

function fixedButtonLayoutSections(module,side) {
 const selected=ButtonFaces.layout(module,side);
 const {type}=selected;
 const icon=ButtonFaces.isIconLayout(type);
 const label=ButtonFaces.hasLabel(type);
 const modes=ButtonFaces.hasStates(module,side)?['off','on']:['off'];
 const faces=modes.map(mode=>({...ButtonFaces.layoutFace(state,module,side,mode==='on'),mode}));
 const sections=[];
 const labelText=label?`<div class="emoji-field"><label class="field"><span>${studioT('Label')}</span>
  <textarea rows="2" data-top-label="${side}" maxlength="24">${esc(module.topLabels[side])}</textarea></label>${emojiFieldButton()}</div>`:'';
 const faceText=icon?'':fixedButtonFaceFields(faces,face=>
  `<div class="emoji-field"><label class="field"><span>${studioT('Tekst')}</span>
   <textarea rows="2" data-face-text="${face.mode}" data-side="${side}" maxlength="48">${esc(face.text)}</textarea></label>${emojiFieldButton()}</div>`);
 if(labelText||faceText)sections.push(['text','Tekst',labelText+faceText]);

 const textStyle=icon?'':textFontFields(selected,ButtonFaces.maxSize(type),'data-layout-field="size"','data-layout-field="fontFamily"')+textFitFields(selected,'layout');
 const labelStyle=label?textFontFields({size:selected.labelSize ?? 20,fontFamily:selected.labelFontFamily},
  50,'data-layout-field="labelSize"','data-layout-field="labelFontFamily"')+textFitFields(selected,'layout','labelFit'):'';
 if(textStyle||labelStyle)sections.push(['text-style','Tekstopmaak',textStyle+(label&&textStyle?`<h4>${studioT('Label')}</h4>`:'')+labelStyle]);

 if(icon){
  const iconFields=fixedButtonFaceFields(faces,face=>iconTile(face.icon||'sun',face.color,
   `module-${side}-${face.mode}`,'Icoon wijzigen',true));
  sections.push(['icon','Icoon',iconFields+layoutSizeField(selected.size,ButtonFaces.maxSize(type),'data-layout-field="size" data-button-icon-size')]);
 }

 const faceColor=icon?fixedButtonFaceFields(faces,face=>IconLibrary.isMulticolor(face.icon||'sun')?'':paletteColorField(
  studioT('Icoonkleur'),`data-face-color="${face.mode}" data-side="${side}"`,
  face.id ?? (face.legacyColor && face.legacyColor.toLowerCase() !== '#ffffff' ? '@legacy' : ''),
  studioT('Schermstandaard'),face.color)):designColorField('Tekstkleur','data-layout-field="colorId"',selected);
 const pulseColor=icon&&ButtonFaces.supportsPulse(module,side)&&!IconLibrary.isMulticolor(faces[0].icon)?
  paletteColorField(studioT('Icoonkleur kort na indrukken'),`data-face-pulse data-side="${side}"`,
   module.facePulseColors?.[side],studioT('Geen schermhighlight')):'';
 const labelColor=label?designColorField('Kleur label','data-layout-field="labelColorId"',selected,'labelColor','#FFD35F'):'';
 const colors=faceColor+pulseColor+labelColor;
 if(colors)sections.push(['color','Kleur',colors]);

 sections.push(['background','Achtergrond',moduleBackgroundFields(module,side)]);
 return sections;
}

const freeFieldNames = {artwork:'Streammedia-afbeelding',text:'Tekst',value:'Waarde',icon:'Icoon',image:'SVG-afbeelding',rectangle:'Rechthoek',circle:'Cirkel'};

function activeFreeButtonLayout(module,side) {
 const layout=ButtonFaces.layout(module,side);
 return layout.type===5 && !buttonIconPreset(layout) && !ButtonFaces.measurement(module,side) ? layout : null;
}

// Share the free layout's object menu between the library and the panel footer.
function freeButtonAddMenu(module, side) {
 const layout=activeFreeButtonLayout(module,side);
 if (!layout) return '';
 const add=(icon,type)=>screenAddButton(icon,freeFieldNames[type],`data-layout-add="${type}"`);
 const background=module.backgroundIds?.[side];
 const menu=screenAddMenu(
  add('text','text')+screenAddButton('emoji','Emoji','data-action="open-emoji" data-value="button" aria-haspopup="dialog"')+add('value','value')+add('icon','icon')+add('shape','rectangle')+add('circle','circle')+add('image','image')+artworkMenu()+
  (background?'':screenAddButton('background','Achtergrondafbeelding','data-open-button-background'))
 );
 const toggle=panelSelectionToggle('data-free-multiple',editor.freeSelectByTap);
 const index=selectedFreeField(side,layout.objects.length);
 const list=panelObjectListButton('data-free-overview');
 const tools=freeTrashButton(index)+menu;
 return (editor.defaultButton?list+tools:tools+list)+toggle+`<div class="free-object-tools" data-free-object-tools="${index}">${freeObjectTools(index)}</div>`;
}

function defaultFreeObject(type, index) {
 if(type==='artwork')return {type};
 if(type==='circle'||type==='rectangle'){
  const width=type==='circle'?38:60, height=38;
  return {type,x:(12+index*12)%(161-width),y:(8+index*10)%(81-height),width,height,color:'#27343C',
   ...(type==='rectangle'?{radius:6}:{})};
 }
 const width = type === 'text' || type === 'value' ? 92 : 46;
 const height = type === 'text' || type === 'value' ? 28 : 46;
 return {type,x:(12 + index*12) % (161-width),y:(8 + index*10) % (81-height),width,height,size:'auto',...(type==='image'?{color:'#FFFFFF'}:{colorId:ColorPalette.defaultId(state,'bright-white')}),
  ...(['text','value'].includes(type)?{fontFamily:ButtonFaces.defaultFontFamily}:{}),
  ...(type === 'text' ? {text:studioT('Nieuwe tekst'),textFit:DisplayModel.defaultTextFit('fixed')} : type === 'value' ? {source:'',unit:'',decimals:1} : {})};
}

// Store multi-selection per button side in the editor only.
function freeIndices(side,count){
 const list=editor.freeMulti?.[side];
 if(list)return list.filter(index=>index<count);
 const single=selectedFreeField(side,count);
 return single<0?[]:[single];
}

// Resolve the current objects again after a redraw.
function freeAlignmentMembers(canvas){
 const side=editor.moduleSide??0;
 const objects=activeFreeButtonLayout(editor.item,side).objects;
 return freeIndices(side,objects.length).map(index=>({
  element:objects[index],node:canvas.querySelector(`[data-free-field="${index}"]`)
 })).filter(member=>member.node);
}

// Toggle with touch, keyboard or a modifier without starting a drag.
function toggleFreeObject(index){
 const side=editor.moduleSide??0;
 const objects=activeFreeButtonLayout(editor.item,side).objects;
 const indices=freeIndices(side,objects.length);
 const next=indices.includes(index)?indices.filter(i=>i!==index):[...indices,index];
 selectFreeField(next.length===1?next[0]:-1,next.length>1?next:null);
}

function selectedFreeField(side,count) {
 const selected=editor.freeFields?.[side]??-1;
 return selected>=0&&selected<count?selected:-1;
}

// Paint shapes first, retaining the original editing index and order within each layer.
function freeDrawingOrder(objects){
 return objects.map((object,index)=>({object,index})).sort((a,b)=>
  Number(DisplayModel.isShape(b.object))-Number(DisplayModel.isShape(a.object)));
}

// Render in the same order as the unselected button preview.
function freeButtonEditorCanvas(module,side) {
 const layout=activeFreeButtonLayout(module,side);
 if (!layout) return '';
 const {objects}=layout;
 const background=BackgroundAssets.get(state,module.backgroundIds?.[side],'button');
 const indices=freeIndices(side,objects.length);
 const backgroundControl=background?`<button type="button" class="free-canvas-background" data-free-background
  aria-controls="free-button-background-panel" aria-label="${studioT('Achtergrond')}" aria-expanded="${Boolean(editor.buttonBackgroundOpen?.[side])}">
  ${backgroundImage(background,'mini-screen-background')}</button>`:'';
 return `<div data-free-canvas class="free-button-preview free-button-canvas${indices.length>1?' multiple':''}">${backgroundControl}${freeDrawingOrder(objects).map(({object,index})=>
  `<div class="free-canvas-field${indices.includes(index)?' selected':''}" style="${esc(freeFieldStyle(object))}" data-free-field="${index}"
    tabindex="0" aria-label="${esc(studioT(object.type==='artwork'&&object.preference==='camera'?'Camera':object.type==='artwork'&&object.preference==='mqtt'?'MQTT-afbeelding':object.dynamicStyle?.show==='icon'?'Icoon':freeFieldNames[object.type]))} ${index+1}">
    <span class="free-field-content">${freeFieldContent(object)}</span>
    ${resizeHandlesHTML()}
   </div>`).join('')}${screenDragGuidesHTML()}</div>`;
}

/** Keep text placement separate from font and line fitting on either canvas. */
function textObjectSections(object,field,{target,typography,color}) {
 return [
  ['settings','Tekst',`<div class="emoji-field"><label class="field"><span>${studioT('Tekst')}</span><textarea rows="2" ${field('text')}>${esc(object.text)}</textarea></label>${emojiFieldButton()}</div>`],
  ['text','Tekstopmaak',typography],
  ['alignment','Tekstuitlijning',readingAlignmentField(object,target==='text-icon'?'left':'center',field)+
   (target!=='text-icon'&&!object.textFit&&!object.textIcon?`<small>${studioT('Links of rechts schakelt ook Meerdere regels in.')}</small>`:'')],
  ['icon','Icoon',objectTextIconFields(object,target,field,{screen:true})],
  ['color','Kleur',color]
 ];
}

// Keep a reversible draft in the editor without saving inactive source bindings.
const iconValueDraftsByObject=new WeakMap();

/** Configure the object itself, independently of the button layout. */
function iconModeField(dynamic){
 return `<label class="field"><span>${studioT('Icoon')}</span><select data-icon-mode>
  ${actionOption('fixed',studioT('Vast icoon'),dynamic?'':'fixed')}
  ${actionOption('dynamic',studioT('Icoon op basis van een waarde'),dynamic?'dynamic':'')}
 </select></label>`;
}

/** Keep geometry, visibility and palette references when switching the existing object. */
function switchIconMode(object,button,dynamic){
 if(object?.type!==(dynamic?'icon':'value'))return;
 if(dynamic){
  const draft=iconValueDraftsByObject.get(object);
  const props=draft||{source:'',unit:'',decimals:1,textFit:DisplayModel.defaultTextFit('fixed'),dynamicStyle:newIconStyle()};
  if(!button)object.boxHeight??=DisplayModel.elementSize(object).height;
  Object.assign(object,props,{type:'value',valueIcon:object.icon});
  delete object.icon;
 }else{
  const draft={};
  for(const key of ['source','unit','decimals','rounding','showUnit','textFit','dynamicStyle','valueFormat','valueId','valueIconPosition','colorScale']){
   if(Object.hasOwn(object,key)){draft[key]=object[key];delete object[key];}
  }
  iconValueDraftsByObject.set(object,draft);
  object.icon=object.valueIcon;
  object.type='icon';
  delete object.valueIcon;
 }
 if(!button)for(const suffix of ['','Id']){
  const from=(dynamic?'iconColor':'color')+suffix,to=(dynamic?'color':'iconColor')+suffix;
  if(Object.hasOwn(object,from)){object[to]=object[from];delete object[from];}
 }
}

/** Show the source and icon rules directly under Properties. */
function dynamicIconSections(object,kind,target){
 const source=valueSourceEditor(kind,object.source);
 const fallback=`<div class="module-face-row">${iconImage(object.valueIcon,ColorPalette.fieldColor(state,object))}
  <button type="button" data-action="pick-icon" data-value="${target}">${studioT('Standaardicoon')}</button></div>`;
 return [['settings','Icoon',iconModeField(true)+source+fallback+(object.source?dynamicFields(object,capabilityFor(object),true):"")]];
}

/** Show the fixed symbol and its colour alongside the mode switch. */
function iconObjectSections(object,field,{target,colorKey='iconColor',size=''}) {
 const color=ColorPalette.fieldColor(state,object,colorKey);
 return [['icon','Icoon',iconModeField(false)+`<div class="module-face-row">
  ${iconImage(object.icon,color)}<button type="button" class="primary" data-action="pick-icon" data-value="${target}">${studioT('Icoon wijzigen')}</button>
 </div>${size}`],...(!IconLibrary.isMulticolor(object.icon)?[
  ['color','Kleur',designColorField('Icoonkleur',field(colorKey==='iconColor'?'iconColorId':'colorId'),object,colorKey)]
 ]:[])];
}

function freeSelectedFields(object,index) {
 if(object?.type==='artwork')return `<div data-free-object="${index}">${artworkFields(object,true)}</div>`;
 if(!object)return '';
 const field=key=>`data-layout-object="${index}" data-object-field="${key}"${key==='text'?' maxlength="48"':''}`;
 const capability=object.type==='value'?capabilityFor(object):null;
 if(object.dynamicStyle?.show==='icon'&&object.valueIcon){
  const fields=dynamicIconSections(object,`free-value-${index}`,`free-value-icon-${index}`);
  return `<div data-free-object="${index}">${objectPropertyTabs(object,fields,true)}</div>`;
 }
 const hasText=object.type==='text'||object.type==='value';
 const typography=hasText&&textFontFields(object,160,field('size'),field('fontFamily'))+textFitFields(object,index);
 const color=hasText&&designColorField('Tekstkleur',field('colorId'),object);
 const shape=object.type==='rectangle'||object.type==='circle';
 const fields=object.type==='text'?textObjectSections(object,field,{
  target:`free-text-icon-${index}`,typography,color
 }):object.type==='value'?[
  ...freeMeasurementFields(object,index,field,capability),
  ['text','Tekstopmaak',typography],
  ['alignment','Tekstuitlijning',readingAlignmentField(object,'center',field)],
  ['icon','Icoon',valueIconFields(object,true,{screen:true,target:`free-value-icon-${index}`,field})],
  ['color','Kleur',color+(object.dynamicStyle?'':colorScaleFields(object,capability,{includeIcon:false,selected:true}))]
 ]:object.type==='icon'?iconObjectSections(object,field,{
  target:`layout-object-${index}`,colorKey:'color',size:layoutSizeField(object.size,160,field('size')+' data-button-icon-size')
 }):shape?[
  ['shape',freeFieldNames[object.type],designColorField('Vulkleur',field('colorId'),object)+
   (object.type==='rectangle'?`<label class="field"><span>${studioT('Hoekradius (px)')}</span><input ${field('radius')} type="number" min="0" max="40" required value="${object.radius??0}"></label>`:'')]
 ]:[
  ['image','SVG-afbeelding',`<button type="button" class="primary" data-layout-svg="${index}">${studioT('SVG-afbeelding vervangen')}</button>`]
 ];
 const properties=editor.inlineKey||object.type==='value'?objectPropertyTabs(object,fields,true):
  screenEditorSections(`free-${editor.moduleSide??0}-${object.type}`,fields);
 return `<div data-free-object="${index}">${properties}</div>`;
}

/** Keep a free layout's background out of every other object's settings. */
function freeSelectionProperties(objects,side,indices){
 if(indices.length>1)return alignmentTools(indices.map(i=>objects[i]));
 if(indices.length)return freeSelectedFields(objects[indices[0]],indices[0]);
 if(editor.placement?.defaultButton&&!editor.buttonBackgroundOpen?.[side])
  return `<p class="muted">${studioT(objects.length?'Selecteer een onderdeel.':'Voeg een object toe met de plusknop.')}</p>`;
 if(editor.inlineKey&&!editor.buttonBackgroundOpen?.[side])
  return `<div id="free-button-background-panel">${screenObjectList({elements:objects,backgroundId:editor.item.backgroundIds?.[side]},true)}</div>`;
 return editor.item.backgroundIds?.[side]?freeButtonBackgroundProperties(editor.item,side):'';
}

function freeButtonFields(layout,side) {
 const {objects}=layout;
 const selected=selectedFreeField(side,objects.length);
 const indices=freeIndices(side,objects.length);
 if(editor.placement?.defaultButton)
  return `<div data-free-selected-object="${selected}">${freeSelectionProperties(objects,side,indices)}</div>`;
 return `<section class="free-button-properties" aria-label="${studioT('Eigenschappen')}">
  <h4>${studioT('Eigenschappen')}</h4>
  <p data-free-prompt ${!editor.inlineKey&&!indices.length&&!editor.buttonBackgroundOpen?.[side]?'':'hidden'}>${studioT('Selecteer een onderdeel.')}</p>
  <div data-free-selected-object="${selected}">${freeSelectionProperties(objects,side,indices)}</div>
  ${editor.inlineKey?'':`<div class="screen-object-tools free-object-tools" data-free-object-tools="${selected}">${freeObjectTools(selected)}</div>`}
 </section>`;
}

/** Keep the free layout's own delete action alongside its add menu in panel mode. */
// Copy selected layers on the active button without sharing object properties.
function duplicateFreeObjects(){
 const side=editor.moduleSide??0;
 if(!editor.inlineKey||!activeFreeButtonLayout(editor.item,side))return;
 const {objects}=editableLayout(editor.item,side);
 const indices=freeIndices(side,objects.length).sort((a,b)=>a-b);
 if(!indices.length)return;
 const copies=indices.map(i=>structuredClone(objects[i]));
 const {dx,dy}=copyOffset(copies,160,80,8);
 const added=copies.map((copy,i)=>{
  copy.x+=dx;copy.y+=dy;
  return objects.length+i;
 });
 objects.push(...copies);
 selectFreeField(added.length===1?added[0]:-1,added.length>1?added:null);
 redrawEditorAt(added.length>1?'[data-free-multiple]':`[data-free-field="${added[0]}"]`);
}
// Reorder only the active free layout and follow the selected objects.
function moveFreeSelectionBack(){
 const side=editor.moduleSide??0;
 if(!editor.inlineKey||!activeFreeButtonLayout(editor.item,side))return;
 const {objects}=editableLayout(editor.item,side);
 const screen={elements:objects};
 const indices=freeIndices(side,objects.length);
 if(!canMoveSelectionBack(screen,indices))return;
 const moved=moveSelectionBack(screen,indices);
 selectFreeField(moved.length===1?moved[0]:-1,moved.length>1?moved:null);
 const focus=moved.length>1?'[data-free-multiple]':`[data-free-field="${moved[0]}"]`;
 redrawEditorAt(canMoveSelectionBack(screen,moved)?'[data-back-free-objects]':focus);
}
// Keep the delete control first without rebuilding the add menu on selection changes.
function freeTrashButton(index){
 if(index<0&&editor.buttonBackgroundOpen?.[editor.moduleSide??0])return backgroundRemoveButton('data-remove-button-background');
 return screenTrashButton(index<0?0:1,`data-layout-remove="${index}"`);
}
// Render actions for the current button side.
function freeObjectTools(index) {
 if(editor.inlineKey){
  const side=editor.moduleSide??0;
  const elements=editor.item.buttonLayouts?.[side]?.objects||[];
  const background=index<0&&editor.buttonBackgroundOpen?.[side];
  const indices=background?[]:freeIndices(side,elements.length);
  return objectCopyButton(indices.length,'data-duplicate-free-objects')+layerBackButton({elements},indices,'data-back-free-objects');
 }
 if(index<0&&editor.buttonBackgroundOpen?.[editor.moduleSide??0])return backgroundRemoveButton('data-remove-button-background');
 if (index<0) return editor.freeMulti?.[editor.moduleSide??0]?.length>1?equalSizeButton():'';
 const duplicate=freeMeasurement(index)?.type==='artwork'?`<button type="button" class="small" data-action="duplicate-artwork" data-value="${index}">${studioT('Object dupliceren')}</button>`:'';
 return duplicate+`<button type="button" class="small danger" data-layout-remove="${index}">${studioT('Verwijderen')}</button>`;
}

function freeMeasurement(index) {
 return editor?.item.buttonLayouts?.[editor.moduleSide ?? 0]?.objects?.[index];
}

/** Share display value groups while retaining the free button's field bindings. */
function freeMeasurementFields(object,index,field,capability) {
 const numeric=!capability||capability.type==='number';
 const unit=numeric?readingUnitFields(object,`data-free-unit-preset="${index}"`,field('unit')+' maxlength="16"',false):'';
 return measurementSections(valueSourceEditor(`free-value-${index}`,object.source)+unit,
  numeric?readingRoundingField(object.decimals,field('decimals')):'',
  dynamicFields(object,capability));
}

// Only the separate library dialog should scroll to the selected object's fields.
function showFreeObjectProperties() {
 if(editor.placement)return;
 $('[data-free-selected-object] [data-free-object]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}

// Both the footer icon and the tab open the active button's list.
function openFreeObjectList(background=false){
 editor.freeSelectByTap=false;
 selectFreeField(-1);
 $('[data-free-multiple]')?.setAttribute('aria-pressed','false');
 const page=editor.placement?.defaultButton;
 if(page)showDefaultButtonTab('objects');
 const scope=page?'[data-default-section="objects"]':'[data-free-selected-object]';
 $(scope+(background?' [data-free-background]':' .object-list button'))?.focus({preventScroll:!!editor.placement});
}

// Keep focus, highlights and the properties panel in sync on each side.
function selectFreeField(index,multiple=null) {
 const side = editor.moduleSide ?? 0;
 const hadBackground=editor.buttonBackgroundOpen?.[side];
 if(hadBackground){
  editor.buttonBackgroundOpen[side]=false;
  $('.free-canvas-background')?.setAttribute('aria-expanded','false');
 }
 const previous=editor.freeMulti?.[side];
 (editor.freeMulti??=[])[side]=multiple;
 $('[data-free-canvas]')?.classList.toggle('multiple',!!multiple);
 (editor.freeFields??=[-1,-1])[side]=index;
 selectModuleGroup('display');
 const properties=$('[data-free-selected-object]');
 if(Number(properties?.dataset?.freeSelectedObject)!==index)editor.objectGroup=null;
 if(editor.placement?.defaultButton&&(index>=0||multiple))showDefaultButtonTab('style');
 const tools=$('[data-free-object-tools]');
 if(tools&&(hadBackground||previous||multiple||Number(tools.dataset.freeObjectTools)!==index)){
  tools.dataset.freeObjectTools=index;
  const trash=editor.inlineKey&&$('.compose-foot .screen-trash');
  if(trash)trash.outerHTML=freeTrashButton(index);
  tools.innerHTML=freeObjectTools(index);
 }
 const prompt=$('[data-free-prompt]');
 if(prompt)prompt.hidden=!!editor.inlineKey||!!multiple||index!==-1;
 if(properties&&(hadBackground||previous||multiple||Number(properties.dataset.freeSelectedObject)!==index)){
  properties.dataset.freeSelectedObject=index;
  const objects=editor.item.buttonLayouts[side].objects;
  properties.innerHTML=freeSelectionProperties(objects,side,freeIndices(side,objects.length));
 }
 for (const node of document.querySelectorAll('[data-free-field]')) {
  node.classList.toggle('selected',multiple?multiple.includes(Number(node.dataset.freeField)):Number(node.dataset.freeField)===index);
 }
}

function selectFreeCanvasObject(index) {
 selectFreeField(index);
 const layout=$(':is(#module-display,#module-settings) > .screen-editor-sections > [data-screen-section="display"][open]');
 if(layout)layout.open=false;
}

function removeFreeField(objects,index){
 if(!objects?.[index])return false;
 objects.splice(index,1);
 const next=objects.length?Math.max(0,index-1):-1;
 selectFreeField(next);
 redrawEditorAt(next<0?'.screen-add-menu > summary':`[data-free-field="${next}"]`);
 return true;
}

function removeSelectedFreeField(){
 const side=editor.moduleSide ?? 0;
 const layout=activeFreeButtonLayout(editor.item,side);
 if (!layout) return false;
 if (document.activeElement?.closest('[data-button-background-properties],[data-free-background]'))
  return removeButtonBackground();
 return removeFreeField(layout.objects,selectedFreeField(side,layout.objects.length));
}

function addFreeField(type, content = {}) {
 const side=editor.moduleSide??0;
 if (!activeFreeButtonLayout(editor.item,side)) return;
 const {objects}=editableLayout(editor.item,side);
 const object={...defaultFreeObject(type,objects.length),...content};
 objects.push(object);
 selectFreeField(objects.length-1);
 redrawEditorAt(`[data-free-field="${objects.length-1}"]`);
 showFreeObjectProperties();
}

function editableLayout(module, side) {
 module.buttonLayouts ??= [null,null];
 module.buttonLayouts[side] ??= {...ButtonFaces.layout(module,side)};
 return module.buttonLayouts[side];
}

function refreshButtonLayoutPreview() {
 // The active canvas already reflects the edit. Replacing it would discard keyboard focus.
 const canvas=editor.inlinePageButton?'[data-page-button-preview]':'[data-compose-canvas]';
 if(editor.inlineKey&&!$(canvas+' [data-free-canvas]'))refreshPanelKeyPreview();
 const preview = $('#modal .module-editor-preview');
 if (preview) preview.innerHTML = modulePreview(editor.item);
 for (const node of document.querySelectorAll('[data-free-field]')) {
  const object=freeMeasurement(Number(node.dataset.freeField));
  if (object?.type==='value') refreshFreeField(node,object);
 }
}

function refreshFreeField(node,object) {
 node.setAttribute('style',freeFieldStyle(object));
 node.querySelector('.free-field-content').innerHTML=freeFieldContent(object);
}

/**
 * Plain legacy labels accept alignment on the wire only with an icon or text fitting.
 * Keep implicit centering untouched and use the standard fixed-label fit on opt-in.
 */
function ensureButtonTextFit(object){
 if(object.type!=='text'||object.textFit||object.textIcon)return false;
 if(object.textAlign==='center')delete object.textAlign;
 if(!['left','right'].includes(object.textAlign))return false;
 if(typeof DesignAdvice!=='undefined')DesignAdvice.adding('textFit');
 object.textFit=DisplayModel.defaultTextFit('fixed');
 return true;
}

/** Apply free-object settings to the active draft and refresh the edited field. */
function applyButtonLayoutInput(input) {
 const side = editor.moduleSide ?? 0;
 const measure = ButtonFaces.measurement(editor.item,side);
 // Apply the same maximum for typing and pasting as for the number spinner.
 if (input.dataset.buttonIconSize!==undefined && input.validity.rangeOverflow) input.value=input.max;
 if (!input.checkValidity()) return false;
 if (input.dataset.measureStyle) {
  const key = input.dataset.measureStyle;
  if(key==='topLabel')applyTextBreak(input,measure,'measure','labelFit');
  measure[key] = ['size','labelSize'].includes(key) ? (input.value ? Number(input.value) : 'auto') : input.value;
 } else if (input.dataset.layoutField) {
  const key = input.dataset.layoutField;
  editableLayout(editor.item,side)[key] = ['size','labelSize'].includes(key) ? (input.value ? Number(input.value) : 'auto') : input.value;
 } else if (input.dataset.objectField) {
  const index = Number(input.dataset.layoutObject);
  const objects = editableLayout(editor.item,side).objects;
  const object = objects[index];
  const key = input.dataset.objectField;
  if(key==='text')applyTextBreak(input,object,index);
  object[key] = key==='size' ? (input.value ? Number(input.value) : 'auto') :
   key==='decimals' ? (input.value==='none'?null:Number(input.value)) : key==='radius' ? Number(input.value) : input.value;
  if(key==='verticalAlign'&&object[key]!=='middle')DesignAdvice.adding('verticalAlign');
  if(key==='textAlign'&&ensureButtonTextFit(object)){
   redrawEditorAt(`[data-layout-object="${index}"][data-object-field="textAlign"]`);
   return true;
  }
  const node = $(`[data-free-field="${index}"]`);
  if (node) refreshFreeField(node,object);
 } else return false;
 return true;
}

document.addEventListener('input',event=>{
 if (editor?.kind==='modules' && (event.target.dataset.objectField || event.target.dataset.layoutField || event.target.dataset.measureStyle) &&
     applyButtonLayoutInput(event.target)) refreshButtonLayoutPreview();
});

document.addEventListener('change',event=>{
 if(editor&&event.target.dataset.iconMode!==undefined){
  const object=colorScaleTarget(event.target);
  switchIconMode(object,editor.kind==='modules',event.target.value==='dynamic');
  redrawEditorAt('[data-icon-mode]');
  return;
 }
 if (editor?.kind!=='modules') return;
 const input=event.target;
 if (input.dataset.freeUnitPreset!==undefined) {
  const index=Number(input.dataset.freeUnitPreset);
  applyUnitSelection(input.value,freeMeasurement(index));
  redrawEditorAt(input.value==='@custom'?`[data-layout-object="${index}"][data-object-field="unit"]`:`[data-free-unit-preset="${index}"]`);
 } else if (input.dataset.buttonLayout!==undefined) {
  const side=Number(input.dataset.buttonLayout);
  if(input.value==='value'||input.value==='value-with-label') {
   setButtonMeasurementLayout(editor.item,side,input.value==='value-with-label');
   redrawButtonLayoutChoice();
   return;
  }
  clearButtonMeasurementLayout(editor.item,side);
  const previous=ButtonFaces.layout(editor.item,side);
  const next=editableLayout(editor.item,side);
  switchButtonIconPreset(next,side,input.value);
  const type=['icon-value','icon-value-label'].includes(input.value)?5:Number(input.value);
  if (next.type!==type && previous.size!=='auto' && previous.size>ButtonFaces.maxSize(type)) next.size='auto';
  if(editor.defaultButton&&type!==5)prepareDefaultButtonLayout(next,type);
  else if(ButtonFaces.hasLabel(type)&&!ButtonFaces.hasLabel(next.type))next.labelFit??=DisplayModel.defaultTextFit('label');
  if(!editor.defaultButton&&[1,4].includes(type)&&![1,4].includes(next.type))next.textFit??=DisplayModel.defaultTextFit('fixed');
  next.type=type;
  if (type===5) {
   if (!Array.isArray(next.objects)) next.objects=[defaultFreeObject('text',0)];
   (editor.freeFields??=[-1,-1])[side]=-1;
   if(editor.freeMulti)editor.freeMulti[side]=null;
   if(editor.buttonBackgroundOpen)editor.buttonBackgroundOpen[side]=false;
  }
  redrawButtonLayoutChoice();
 }
});

document.addEventListener('click',event=>{
 if (editor?.kind!=='modules') return;
 if(event.target.closest('[data-button-layout]'))return;
 if(event.target.closest('[data-back-free-objects]:not(:disabled)'))return moveFreeSelectionBack();
 if(event.target.closest('[data-duplicate-free-objects]:not(:disabled)'))return duplicateFreeObjects();
 const toggle=event.target.closest('[data-free-multiple]');
 if(toggle){
  editor.freeSelectByTap=!editor.freeSelectByTap;
  toggle.setAttribute('aria-pressed',editor.freeSelectByTap);
  const group=editor.freeMulti?.[editor.moduleSide??0];
  if(editor.inlineKey&&!editor.freeSelectByTap&&group?.length)selectFreeCanvasObject(group.at(-1));
  return;
 }
 if(event.target.closest('[data-free-overview]'))return openFreeObjectList();
 const row=event.target.closest('[data-free-list-object]');
 if(row){
  const index=Number(row.dataset.value);
  if(!freeMeasurement(index))return;
  if(editor.freeSelectByTap)toggleFreeObject(index);
  else selectFreeCanvasObject(index);
  showFreeObjectProperties();
  return;
 }
 if(event.target.closest('[data-free-background-back]'))return openFreeObjectList(true);
 if (event.target.closest('[data-free-background]')) {
  const side=editor.moduleSide??0;
  const layout=activeFreeButtonLayout(editor.item,side);
  if (!layout) return;
  editor.freeSelectByTap=false;
  selectFreeCanvasObject(-1);
  if(editor.placement?.defaultButton)editor.defaultTab='style';
  (editor.buttonBackgroundOpen??=[false,false])[side]=true;
  redrawEditorAt('[data-free-background-back]');
  return;
 }
 if (event.target.matches('[data-free-canvas]')) {
  selectFreeField(-1);
  return;
 }
 const button=event.target.closest('[data-layout-add],[data-layout-svg],[data-layout-remove]');
 if (!button || button.disabled) return;
 const {layoutAdd,layoutSvg,layoutRemove}=button.dataset;
 if (['text','value','rectangle','circle'].includes(layoutAdd)) return addFreeField(layoutAdd);
 if (layoutAdd==='icon')return addFreeField('icon',{icon:'sun'});
 if (layoutAdd==='image') return openBackgroundPicker('image',asset=>{
  addFreeField('image',{svg:asset.data});
 });
 const objects=editableLayout(editor.item,editor.moduleSide ?? 0).objects;
 if (layoutSvg!==undefined) {
  const index=Number(layoutSvg);
  const object=objects[index];
  return openBackgroundPicker('image',asset=>{
   object.svg=asset.data;
   redrawEditorAt(`[data-layout-svg="${index}"]`);
  });
 }
 if (layoutRemove!==undefined) removeFreeField(objects,Number(layoutRemove));
});

document.addEventListener('focusin',event=>{
 if (editor?.kind!=='modules') return;
 const field=event.target.closest('[data-free-field]');
 if (field&&!editor.freeSelectByTap&&!editor.freeMulti?.[editor.moduleSide??0]) selectFreeCanvasObject(Number(field.dataset.freeField));
});

/** Resize matching button boxes together, stopping at the first display edge. */
function equalButtonResize(group,corner){
 if(group.length<2||!group.every(({element:e})=>e.width===group[0].element.width&&e.height===group[0].element.height))return null;
 const boxes=group.map(({element:{x,y,width,height,type}})=>({x,y,width,height,type}));
 const square=boxes.some(b=>b.type==='circle');
 const tracks=boxes.map(box=>DisplayModel.buttonLayoutGesture(box,[],corner,false));
 const {width,height}=boxes[0];
 return (dx,dy,viewport)=>{
  const candidates=tracks.map(track=>track(dx,dy,viewport).geometry);
  const span=(key,start)=>candidates.reduce((a,b)=>Math.abs(a-start)<=Math.abs(b[key]-start)?a:b[key],candidates[0][key]);
  let w=span('width',width),h=span('height',height);
  if(square)w=h=Math.min(w,h);
  return {geometry:boxes.map(box=>({width:w,height:h,x:box.x+(corner.includes('w')?width-w:0),y:box.y+(corner.includes('n')?height-h:0)}))};
 };
}

document.addEventListener('pointerdown',event=>{
 const hit=event.target.closest('[data-free-field]');
 if (!hit || editor?.kind!=='modules' || event.button!==0 || !event.isPrimary) return;
 const side=editor.moduleSide??0;
 const objects=editableLayout(editor.item,side).objects;
 const canvas=hit.closest('[data-free-canvas]');
 const {node,handle,next,background}=objectPointerTarget(event,canvas,hit,freeIndices(side,objects.length),editor.freeSelectByTap);
 const index=Number(node.dataset.freeField);
 if(!handle&&(event.ctrlKey||event.metaKey||editor.freeSelectByTap)){
  event.preventDefault();
  // The new selection can reflow the footer before pointerup. Keep the click off the key housing.
  node.setPointerCapture(event.pointerId);
  toggleFreeObject(index);
  return;
 }
 const object=objects[index];
 const viewport=canvas.getBoundingClientRect();
 const group=handle&&canvas.classList.contains('multiple')?freeAlignmentMembers(canvas):[];
 const resizeGroup=group.length&&equalButtonResize(group,handle.dataset.resizeCorner);
 const track=resizeGroup||DisplayModel.buttonLayoutGesture({...object},objects.filter(other=>other!==object),handle?.dataset.resizeCorner);
 const [guideX,guideY]=canvas.querySelectorAll('[data-screen-guide]');
 guideY.classList.remove('text-baseline');
 const magnet=handle?null:dragBaseline(canvas,node,object,true);
 const {clientX,clientY,pointerId}=event;
 const selectionChanged=selectedFreeField(editor.moduleSide??0,objects.length)!==index;
 if(!resizeGroup)selectFreeCanvasObject(index);
 (handle||node).focus({preventScroll:true});
 event.preventDefault();
 node.setPointerCapture(pointerId);
 let moved=false;
 node.onpointermove=move=>{
  if (move.pointerId!==pointerId||(!moved&&move.clientX===clientX&&move.clientY===clientY)) return;
  moved=true;
  const result=track(move.clientX-clientX,move.clientY-clientY,viewport);
  magnet?.(result,guideY);
  const {geometry,guideX:x,guideY:y}=result;
  if(resizeGroup){
   group.forEach(({element,node},i)=>refreshFreeField(node,Object.assign(element,geometry[i])));
   return;
  }
  Object.assign(object,geometry);
  if(object.type==='artwork')syncArtworkGeometry(object,true);
  else if(editor.inlineKey||object.type==='value')syncPositionFields(object,true);
  if(handle)refreshFreeField(node,object);
  else node.setAttribute('style',freeFieldStyle(object));
  showScreenGuide(guideX,x);
  showScreenGuide(guideY,y);
 };
 const finish=up=>{
  if(up.pointerId!==pointerId)return;
  guideX.hidden=guideY.hidden=true;
  node.onpointermove=node.onpointerup=node.onpointercancel=node.onlostpointercapture=null;
  if((next||background)&&releasedObjectClick(event,up,moved)){
   if(background)return background.click();
   next.focus({preventScroll:true});
   showFreeObjectProperties();
   return;
  }
  refreshButtonLayoutPreview();
  if(resizeGroup)return;
  const size=$(`[data-layout-object="${index}"][data-object-field="size"]`);
  if(handle&&size)size.value=object.size==='auto'?'':object.size;
  if(selectionChanged&&up.type==='pointerup'&&Math.hypot(up.clientX-clientX,up.clientY-clientY)<5)
   showFreeObjectProperties();
 };
 node.onpointerup=node.onpointercancel=node.onlostpointercapture=finish;
});

document.addEventListener('keydown',event=>{
 const node=event.target.closest('[data-free-field]');
 if(node&&editor?.kind==='modules'&&(event.code==='Space'||event.key==='Enter')&&(event.ctrlKey||event.metaKey||editor.freeSelectByTap)){
  event.preventDefault();
  if(!event.repeat)toggleFreeObject(Number(node.dataset.freeField));
  return;
 }
 const delta=editorArrowDelta(event);
 if (!node || !delta || editor?.kind!=='modules') return;
 if(editor.freeMulti?.[editor.moduleSide??0]){
  const corner=event.target.dataset.resizeCorner;
  if(!corner||!node.classList.contains('selected'))return;
  const group=freeAlignmentMembers(node.closest('[data-free-canvas]'));
  const resize=equalButtonResize(group,corner);
  if(!resize)return;
  event.preventDefault();
  const {geometry}=resize(...delta,{width:160,height:80});
  group.forEach(({element,node},i)=>refreshFreeField(node,Object.assign(element,geometry[i])));
  return refreshButtonLayoutPreview();
 }
 event.preventDefault();
 const index=Number(node.dataset.freeField);
 const object=editableLayout(editor.item,editor.moduleSide ?? 0).objects[index];
 const corner=event.target.dataset.resizeCorner;
 if(corner){
  const track=DisplayModel.buttonLayoutGesture(object,[],corner,false);
  Object.assign(object,track(...delta,{width:160,height:80}).geometry);
  const size=$(`[data-layout-object="${index}"][data-object-field="size"]`);
  if(size)size.value=object.size==='auto'?'':object.size;
 }else{
  object.x=Math.min(160-object.width,Math.max(0,object.x+delta[0]));
  object.y=Math.min(80-object.height,Math.max(0,object.y+delta[1]));
 }
 if((editor.inlineKey||object.type==='value')&&object.type!=='artwork')syncPositionFields(object,true);
 refreshFreeField(node,object);
 refreshButtonLayoutPreview();
});

function freeFieldStyle(object) {
 const {x,y,width,height,size}=object;
 const color=ColorPalette.fieldColor(state,object);
 const px=Number.isInteger(size)?size:Math.min(height,width);
 return `left:${x/1.6}%;top:${y/0.8}%;width:${width/1.6}%;height:${height/0.8}%;--face-size:${px/1.6}cqw;${DisplayModel.fontStyle(object,true)};color:${color}`;
}

function freeFieldContent(object) {
 if(object.type==='artwork')return artworkPreview(object);
 if(DisplayModel.isShape(object)){
  const fill=ColorPalette.fieldColor(state,object,'color','#27343C');
  return `<svg class="free-shape-content" viewBox="0 0 ${object.width} ${object.height}" aria-hidden="true">${BackgroundAssets.shapeMarkup(object,{...object,x:0,y:0},fill)}</svg>`;
 }

 if (object.type==='value') {
  if(object.dynamicStyle)return dynamicPreview(object,capabilityFor(object),true);
  const {text,color}=measurementPreview(object);
  return fittedPreview(object,text,object,color||ColorPalette.fieldColor(state,object),true);
 }
 if(object.type==='text')return fittedPreview(object,object.text,object,ColorPalette.fieldColor(state,object),true);
 if (object.type==='icon') return iconImage(object.icon,ColorPalette.fieldColor(state,object));
 return /^\s*<svg[\s>]/i.test(object.svg||'')
  ? `<img draggable="false" alt="" src="${esc('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(object.svg))}">` : '';
}

// Preview the same content without the selection frame and resize handles.
function freeButtonPreview(layout) {
 return `<div class="free-button-preview">${freeDrawingOrder(layout.objects).map(({object,index}) =>
  `<div data-preview-object="${index}" style="${esc(freeFieldStyle(object))}">${freeFieldContent(object)}</div>`).join('')}</div>`;
}
