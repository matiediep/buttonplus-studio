const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
 swapDirection:'<path stroke-linecap="round" stroke-linejoin="round" d="M20 6v5h-5m5 0A8 8 0 0 0 6 6M4 18v-5h5m-5 0a8 8 0 0 0 14 5"/>',
 trash:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v1"/>',guide:'<path stroke-linecap="round" stroke-linejoin="round" d="M12 6v15m0-15C9 4 6 4 3 5v14c3-1 6-1 9 2 3-3 6-3 9-2V5c-3-1-6-1-9 1Z"/>',settings:'<path d="M3 6h18M3 12h18M3 18h18M8 3v6M16 9v6M9 15v6"/>',panels:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M7 14h10M7 17h4m2 0h4"/>',library:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'};
const svg=id=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">${icons[id]}</svg>`;
let state={version:1,screens:[],modules:[],panels:[]}, catalog={devices:[],flows:[]}, homeyReady=false, savePromise=Promise.resolve(), saveTimer;
let homeyBridge, studioOpening, studioRequests=0;
const studioPolls=[];
function studioPoll(callback,ms){
 studioPolls.push({callback,ms,timer:null});
}
function updateStudioPolling(active){
 for(const poll of studioPolls){
  if(active&&poll.timer===null)poll.timer=setInterval(poll.callback,poll.ms);
  if(!active&&poll.timer!==null){clearInterval(poll.timer);poll.timer=null;}
 }
}
function checkStudioRelease(){if(!studioVisible()&&homeyBridge)setTimeout(syncStudioVisibility,0);}
let studioPageActive=true, studioCatalogReleased=false;
function studioVisible(){return studioPageActive&&!document.hidden;}
function syncStudioVisibility(){
 const visible=studioVisible();
 updateStudioPolling(visible);
 if(!visible){
  releaseUnusedInfoAssets();
  if(homeyReady&&!studioCatalogReleased){
   catalog={...catalog,devices:[],flows:[]};
   studioCatalogReleased=true;
  }
  // The shared editor uses the mounted design as its bootstrap response on return.
  if(!sharedPanelEditor&&!studioOpening&&!studioRequests&&!configurationSaving&&!publishingPanelId&&!customIconsBusy&&
     !editor&&designRevision===lastSavedRevision&&!configurationEdits.size&&!rearLightingDrafts.size&&
     !hasPaletteEdits()&&!$('dialog[open]')&&!$('#firmware-package')?.disabled){
   if(!homeyReady)return;
   homeyReady=false;
   state={version:1,screens:[],modules:[],panels:[]};
   configuration=null;
   savePromise=Promise.resolve();
   for(const dialog of document.querySelectorAll('dialog'))dialog.replaceChildren();
   catalog={devices:[],flows:[]};
   IconLibrary.setCustom([]);
   paletteDraft=null;
   mqttPreviewValues.clear();
   panelPreviewPages.clear();
   panelPreviewHistory.clear();
   $('#app').innerHTML='<p id="studio-loading" style="padding:30px">'+esc(studioT('Verbinden met Homey…'))+'</p>';
  }
  return;
 }
 if(!homeyBridge||studioOpening)return;
 if(!homeyReady)studioOpening=boot().finally(()=>{studioOpening=null;checkStudioRelease();});
 else if(studioCatalogReleased)studioOpening=Promise.allSettled([refreshControllerValues(),refreshPanelMetadata()]).then(([values])=>{
  if(!studioVisible())return;
  if(values.status==='fulfilled'&&values.value!==false)studioCatalogReleased=false;
  render();
 }).finally(()=>{studioOpening=null;checkStudioRelease();});
}
let designRevision=0,lastSavedRevision=0,controllerRevision;
function adoptStudioState(snapshot){
 state=snapshot.state;
 controllerRevision=snapshot.syncRevision;
}
function api(method,path,body){
 studioRequests++;
 return new Promise((resolve,reject)=>{
  let timer;
  const finish=(error,result)=>{
   clearTimeout(timer);
   if(error){const originalMessage=error.message||String(error);reject(Object.assign(new Error(studioError(originalMessage)),{originalMessage,code:error.code}));}
   else resolve(result);
  };
  // A lost host reply must not leave the opening screen waiting indefinitely.
  if(method==='GET'&&['/studio','/studio/editor','/studio/editor/catalogue'].includes(path))timer=setTimeout(()=>finish(studioT('Homey reageert niet.')),15000);
  try{homeyBridge.api(method,path,body,finish);}catch(error){finish(error);}
 })
  .finally(()=>{studioRequests--;checkStudioRelease();});
}
/** Mark the draft immediately, before the delayed save starts. */
function persist({immediate=false}={}) {
 if(!homeyReady)return;
 designRevision++;
 if(view==='config')updateDraftNotice();
 clearTimeout(saveTimer);
 if(typeof panelSession!=='undefined'&&panelSession&&view==='config')return;
 if(immediate) queueSave().catch(()=>{});
 else saveTimer=setTimeout(()=>queueSave(),350);
}
/** Saves a revision, adopting a replacement panel only after the controller accepts it. */
function queueSave({notifyError=true,replacement}={}){
 clearTimeout(saveTimer);
 const source=state,snapshot=structuredClone(source);
 let revision=designRevision;
 const replacementIndex=replacement?snapshot.panels.findIndex(panel=>panel.id===replacement.id):-1;
 if(replacementIndex!==-1)snapshot.panels[replacementIndex]=replacement;
 savePromise=savePromise.catch(()=>{}).then(async()=>{
  if(typeof designConflictChoice!=='undefined'&&designConflictChoice)throw designConflictChoice.error;
  if(source!==state||replacementIndex!==-1&&designRevision!==revision)throw new Error('De configuratie is elders gewijzigd. Bewaar je concept en laad eerst de nieuwste configuratie.');
  const result=await api('POST','/studio/state',{state:snapshot,expectedRevision:controllerRevision});
  if(source!==state)return result;
  if(result?.syncRevision!==undefined)controllerRevision=result.syncRevision;
  if(replacementIndex!==-1&&designRevision===revision){
   source.panels[replacementIndex]=replacement;
   revision=++designRevision;
  }
  lastSavedRevision=revision;
  if(typeof acceptPanelSnapshot==='function')acceptPanelSnapshot(snapshot,revision);
  mergePanelPublication(result?.publication||[],revision);
  return result;
 });
 savePromise.catch(error=>{
  if(typeof reportDesignRevisionConflict==='function'&&reportDesignRevisionConflict(error))return;
  if(notifyError)toast(studioT("Niet opgeslagen:")+' '+error.message);
 });
 return savePromise;
}
async function boot(){try{const [data]=await Promise.all([api('GET','/studio/editor'),restoreStudioTip('panel-library-intro'),typeof restoreSkippedFirmware==='function'&&restoreSkippedFirmware()]);if(!studioVisible()){homeyBridge.ready();return;}studioCatalogReleased=false;adoptStudioState(data);IconLibrary.setCustom(data.customIcons||[]);designRevision=0;lastSavedRevision=0;ColorPalette.addTemplateColors(state);catalog=data.catalog;configuration=data.configuration||{schema:ConfigSchema,brokers:[],panels:[],logEnabled:false,defaultBroker:'homey'};homeyReady=true;if(!state.panels.some(p=>p.id===panelId))panelId=state.panels[0]?.id||'';if(panelId&&!panel().pages.some(p=>p.id===pageId))pageId=DevicePages.startPage(panel(),state)?.id||panel().pages[0].id;
 if(studioInitialViewPending){
  if(view==='panels'&&showQuickStartInSidebar()&&!sharedPanelIndex){
   await refreshSharedPanelIndex();
   if(!studioVisible()){homeyBridge.ready();return;}
  }
  studioInitialViewPending=false;
  if(view==='panels'&&showQuickStartInSidebar()){
   view='info';
   infoGuide='quick-start';
   studioAutoQuickStart=true;
  }
 }
 render();homeyBridge.ready();
 if(typeof refreshFirmwareNoticeCatalogue==='function')refreshFirmwareNoticeCatalogue();
 if(catalog.selectiveLive)void refreshControllerValues().catch(()=>{});}catch(e){
 homeyReady=false;
 $('#app').innerHTML=`<div style="padding:30px" role="status"><p>${studioT('Studio kon niet laden:')} ${esc(e.message)}</p><button id="studio-retry" type="button">${studioT('Opnieuw proberen')}</button></div>`;
 $('#studio-retry').addEventListener('click',()=>{
  $('#app').innerHTML=`<p id="studio-loading" style="padding:30px">${studioT('Verbinden met Homey…')}</p>`;
  syncStudioVisibility();
 });
 homeyBridge.ready();
}}
function startStudio(homey){homey.ready();homeyBridge=homey;studioHostLocale=homey.__?.('studio.language');setStudioLanguage(StudioLanguage.resolve([studioHostLocale,...(navigator.languages||[]),navigator.language]));const loading=$('#studio-loading');if(loading)loading.textContent=studioT("Verbinden met Homey…");syncStudioVisibility()}
const studioAppTitle=document.title;
let studioInitialViewPending=true,studioAutoQuickStart=false;
let view='panels',panelId='kitchen',pageId='p1',tab='pages',editor=null,selected=0;
const panel=()=>state.panels.find(p=>p.id===panelId), page=()=>panel().pages.find(p=>p.id===pageId)||panel().pages[0];
const screen=id=>state.screens.find(s=>s.id===id), moduleBy=id=>state.modules.find(m=>m.id===id);

function toast(t){$('#toast').textContent=t;$('#toast').classList.add('visible');clearTimeout(window.tt);window.tt=setTimeout(()=>$('#toast').classList.remove('visible'),4500)}
function mark(){panel().dirty=true;updatePublicationControls();persist()}
function capabilityFor(e){if(MqttModel.isMqtt(e.source))return mqttCapability(e.source);const[id,cap]=String(e.source||'').split('|');if(id===SystemValues.id){const panel=configurationPanel();return SystemValues.capabilities(configuration?.dateTime,panel?.ip,new Date(),panel?.diagnostics,new Set([cap]))[0]}return catalog.devices.find(d=>d.id===id)?.capabilities.find(c=>c.id===cap)}
function resizeHandlesHTML() {
 const corners=[['nw','Linksboven'],['ne','Rechtsboven'],['sw','Linksonder'],['se','Rechtsonder']];
 return corners.map(([corner,label])=>
  `<button type="button" class="resize-handle" data-resize-corner="${corner}"
   aria-label="${esc(studioT('Formaat aanpassen · ⟦0⟧',{0:studioT(label)}))}">
   <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M3 3h4M3 3v4m0-4 10 10m0 0H9m4 0V9"/>
   </svg>
  </button>`).join('');
}
function editorArrowDelta(event) {
 const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
 return direction?.map(delta=>delta*(event.shiftKey?5:1));
}
const unitSymbols = new Set(DisplayModel.UNIT_GROUPS.flatMap(([, units]) => units.map(([symbol]) => symbol)));
function unitSelection(element) {
 if (element.unitMode==='clock') return '@clock';
 if (element.showUnit===false) return '@none';
 if (!element.unit) return '';
 return unitSymbols.has(element.unit) ? element.unit : '@custom';
}
function unitOptions(element,clockOnly=false,includeClock=true) {
 const selected=unitSelection(element);
 const option=(value,label)=>`<option value="${esc(value)}" ${selected===value?'selected':''}>${esc(label)}</option>`;
 const clock=includeClock?option('@clock',studioT('Tijd')):'';
 return option('@none',studioT("Geen eenheid"))+clock+(clockOnly?'':option('',studioT("Eenheid van de bron")) + option('@custom',studioT("Eigen eenheid")) +
  DisplayModel.UNIT_GROUPS.map(([name,units])=>`<optgroup label="${esc(studioT(name))}">${units.map(([symbol,label])=>option(symbol,`${symbol} · ${studioT(label)}`)).join('')}</optgroup>`).join(''));
}
function applyUnitSelection(value, element) {
 if (value==='@clock') element.unitMode='clock';
 else delete element.unitMode;
 element.showUnit=value!=='@none' && value!=='@clock';
 if (value==='@custom') {
  if (unitSymbols.has(element.unit)) element.unit='';
 } else if (element.showUnit) element.unit=value;
}

function updateUnitSelection(value, element) {
 applyUnitSelection(value,element);
 const input=$(':is(#modal[open],.compose-screen) [data-prop="unit"]');
 if (input) {
  input.disabled=!element.showUnit;
  input.value=element.unit||'';
  if (value==='@custom') input.focus();
 }
 fitAutoScreenTextBox(element);
 const node=$(`[data-element="${selected}"]`);
 if(node)node.outerHTML=elementHTML(element,selected);
}

function previewScreenValue(element, capability) {
 if(!capability?.value&&element.source?.startsWith('studio-waste-'))return '';
 const numeric = capability?.type==='number' && typeof capability.value==='number';
 const raw = !element.valueFormat || element.valueFormat==='raw';
 if (numeric && raw) capability={...capability,value:capability.value * NumericActions.scale(capability)};
 return DisplayModel.value(element,capability,configuration?.dateTime);
}

function previewMediaChoice(media, capability) {
 if(media.chargerPlanIcon)capability={value:previewScreenValue({...media.element||media,type:'value'},capability)};
 const value=media.weather?WeatherTemplates.condition(capability?.value):capability?.value;
 const key=media.ranges||media.sign||media.trend?ValueLayouts.mediaKey(media,capability):DisplayModel.iconValueKey(value)||'—';
 const options = Array.isArray(media.options) ? media.options : [];
 return options.find(option => typeof option?.value==='string' && option.value.normalize('NFC') === key) || media.fallback;
}
function previewMediaFontSize(media,capability,element) {
 const font=DisplayModel.fontPixels(element),box=DisplayModel.elementSize(element);
 if(font!=='auto')return font;
 const choice=previewMediaChoice(media,capability);
 return choice?.mode==='text' ? autoValueFontSize(choice.text || DisplayModel.iconValueKey(capability?.value),box.width,box.height,element) : box.height;
}
function previewMediaHTML(media, capability, color, fallbackText='') {
 if(media.meter?.style==='level-fill'){
  const value=capability?.value;
  if(!Number.isFinite(value)||value<0||value>100||String(capability.units||'').trim()!=='%')return '';
  const level=Math.round(value);
  const {width,height}=DisplayModel.mainBox(media.element);
  const fill=ValueColorScale.colorAt(media.element.colorScale,String(level))||color;
  return `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}"><rect width="${Math.round(width*level/100)}" height="${height}" fill="${esc(fill)}"/></svg>`;
 }
 if(media.meter){
  const {width,height}=DisplayModel.mainBox(media.element);
  const reference=media.meter.reference&&capabilityFor({source:media.meter.reference});
  const level=ValueLayouts.meterPreviewLevel(media,capability,reference);
  if(level==='—'&&ValueLayouts.meterLevels(media.meter).length!==ValueLayouts.METER_STEPS+1)return '';
  return ValueLayouts.meterSvg(level,width,height,color,media.meter,
   ColorPalette.scaleColors(state,media.element.colorScale));
 }
 const choice=previewMediaChoice(media,capability),key=DisplayModel.iconValueKey(capability?.value) || '—';
 if (choice?.hidden) return '';
 if((media.energyArrow||media.chargerPlanIcon||media.wasteArtwork)&&choice?.svg)
  return `<img alt="" src="data:image/svg+xml;charset=utf-8,${esc(encodeURIComponent(choice.svg))}">`;
 if(choice?.mode==='text'&&['center','left'].includes(media.element?.textAlign)&&!media.weather)
  return panelTextPreview(media.element,choice.text||key,DisplayModel.mainBox(media.element),color);
 if (choice?.mode === 'text') return `<span class="display-text" style="color:${esc(color)}">${esc(choice.text || key)}</span>`;
 if (choice?.icon && IconLibrary.get(choice.icon)) {
  const tint=choice.colorId ? ColorPalette.resolve(state,choice.colorId) : choice.color;
  return iconImage(choice.icon,tint || color);
 }
 // An image referenced only by its panel asset ID has no browser image source.
 return `<span class="display-text">${esc(fallbackText)}</span>`;
}

function readingAlignmentField(value, attributes) {
 return `<label class="field"><span>${studioT('Tekstuitlijning')}</span><select ${attributes}>
  ${DisplayModel.TEXT_ALIGNMENTS.map(([id,label])=>actionOption(id,studioT(label),value)).join('')}
 </select></label>`;
}

function screenElementPosition(element, editing) {
 if(usesPanelTextPreview(element)){
  const {x,y,width,height}=DisplayModel.mainBox(element);
  return {left:`${x*100/DisplayModel.WIDTH}%`,top:`${y*100/DisplayModel.HEIGHT}%`,
   width:`${width*100/DisplayModel.WIDTH}%`,height:`${height*100/DisplayModel.HEIGHT}%`};
 }
 const position=DisplayModel.position(element);
 if(!editing&&element.boxHeight===undefined&&element.type!=='circle')return position;
 const {width,height}=DisplayModel.elementSize(element);
 return {...position,width:`${width*100/DisplayModel.WIDTH}%`,height:`${height*100/DisplayModel.HEIGHT}%`};
}

function textWithIcon(object,text,height) {
 if(!object.textIcon)return esc(text);
 const icon=iconImage(object.textIcon,ColorPalette.fieldColor(state,object,'iconColor'));
 const position=object.textIconPosition==='after'?'after':'before';
 return `<span class="text-with-icon" data-icon-position="${position}" style="--text-icon-size:${height}cqw">
  ${icon}<span class="text-with-icon-copy">${esc(text)}</span>
 </span>`;
}

let valueFontContext;
function autoValueFontSize(text,width,height,element) {
 text=String(text ?? '');
 valueFontContext ??= document.createElement?.('canvas')?.getContext?.('2d');
 if (valueFontContext) valueFontContext.font=`600 100px "${DisplayModel.fontFamily(element).family}", Arial`;
 const metrics=valueFontContext?.measureText(text);
 const inkWidth=metrics ? metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight : [...text].length*61;
 const inkHeight=metrics ? metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent : 75;
 // Match the panel's four-pixel inset and convert from CSS em to firmware pixel height.
 const fit=(length,ink)=>Math.max(1,length-(length>4?4:0))*100/(ink || 1)/DisplayModel.fontFamily(element).em;
 return Math.max(1,Math.floor(Math.min(fit(width,inkWidth),fit(height,inkHeight),height*3)));
}

function measurePanelText(value,font,size) {
 const context=valueFontContext ??= document.createElement?.('canvas')?.getContext?.('2d');
 const scale=size*font.em;
 if(context){
  context.font=`600 ${scale}px "${font.family}", Arial`;
  context.fontKerning='normal';
 }
 const ink=context?.measureText(value);
 const left=Math.min(0,Math.floor(-(ink?.actualBoundingBoxLeft ?? 0)));
 const right=Math.max(0,Math.ceil(ink?.actualBoundingBoxRight ?? [...value].length*scale*.61));
 const top=Math.min(0,Math.floor(-(ink?.actualBoundingBoxAscent ?? scale*.75)));
 const bottom=Math.max(0,Math.ceil(ink?.actualBoundingBoxDescent ?? 0));
 return {left,top,width:right-left,height:bottom-top,advance:Math.ceil(ink?.width ?? right-left)};
}

// Match the renderer's four-pixel inset and the space reserved for an attached icon.
function screenAutoTextSize(element) {
 if(element.textFit)return null;
 if(DisplayModel.fontPixels(element)!=='auto'||!['text','value'].includes(element.type)||
    element.rainChart||element.trendChart||element.nativeMedia)return null;
 const capability=element.type==='value'?capabilityFor(element):undefined;
 const font=DisplayModel.fontFamily(element);
 const {width,height}=DisplayModel.elementSize(element);
 const stacked=Boolean(element.valueIcon&&['above','below'].includes(element.valueIconPosition));
 const unit=element.type==='value'&&element.valueFormat!=='grid-power'&&
  (!MqttModel.isMqtt(element.source)||capability?.type==='number')?DisplayModel.unit(element,capability?.units):'';
 const text=(previewScreenValue(element,capability)+DisplayModel.unitSuffix(unit)).trim()||
  (element.type==='text'?studioT('Nieuwe tekst'):'—');
 const metrics=pixels=>{
  const ink=measurePanelText(text,font,pixels);
  const textWidth=Math.max(4,(element.textIcon||element.valueIcon?Math.max(ink.width,ink.advance):ink.width)+4);
  const textHeight=Math.max(4,ink.height+4);
  let w=textWidth,h=textHeight;
  if(element.textIcon)w+=h+2;
  if(stacked){
   while(h-DisplayModel.valueIconStackSize({width:w,height:h},element.valueIconPosition)<textHeight&&h<=height)h++;
  }else if(element.valueIcon){
   while(w-DisplayModel.valueIconWidth({width:w,height:h})<textWidth&&w<=width)w++;
  }
  return {width:w,height:h};
 };
 let low=1,high=Math.min(320,height*3),result=metrics(1);
 while(low<=high){
  const mid=Math.floor((low+high)/2),box=metrics(mid);
  if(box.width<=width&&box.height<=height){result=box;low=mid+1;}
  else high=mid-1;
 }
 return {width:Math.max(Math.ceil(DisplayModel.WIDTH/100),Math.min(width,result.width)),height:Math.min(height,result.height)};
}

function fitAutoScreenTextBox(element) {
 if(element.type==='value'&&!element.source)return;
 const size=screenAutoTextSize(element);
 if(size)Object.assign(element,DisplayModel.fitScreenBox(element,size));
}

// Size and align the glyph ink inside the same pixel rectangle as the panel.
function panelTextLayout(value, width, height, font, alignment, pixels) {
 const fitWidth=width>4?width-4:width,fitHeight=height>4?height-4:height;
 let size=pixels==='auto'?1:pixels;
 let ink=measurePanelText(value,font,size);
 if(pixels==='auto'){
  let low=2,high=fitHeight*3;
  while(low<=high){
   const candidate=Math.floor((low+high)/2),bounds=measurePanelText(value,font,candidate);
   if(bounds.width<=fitWidth&&bounds.height<=fitHeight){
    size=candidate;ink=bounds;low=candidate+1;
   }else high=candidate-1;
  }
 }
 const inset=(width-fitWidth)/2;
 const left=alignment==='center'?Math.trunc((width-ink.width)/2):
  alignment==='right'?width-inset-ink.width:inset;
 // Match the hhea ascent and descent of the bundled fonts and the firmware's row origin.
 const ascent=font.id==='inter'?1984/2478:1900/2400;
 const baseline=Math.floor((height-size)/2)+Math.round(size*ascent);
 const centered=Math.trunc((height-ink.height)/2)-ink.top;
 const y=pixels==='auto'||ink.height>height?centered:Math.max(-ink.top,Math.min(height-ink.height-ink.top,baseline));
 return {x:left-ink.left,y,size:size*font.em};
}

const previewFontLoads=new Map();
function loadPanelPreviewFont(font) {
 if(!document.fonts||previewFontLoads.has(font.id))return;
 const css=`600 16px "${font.family}"`;
 if(document.fonts.check(css))return;
 previewFontLoads.set(font.id,document.fonts.load(css).then(()=>{
  document.querySelectorAll(`.panel-text-preview[data-font-family="${font.id}"]`).forEach(updatePanelTextPreview);
 }).catch(()=>{}));
}

// Position each line inside its allocated row, keeping the original live string separately.
function fittedSpans(value,width,height,font,alignment,pixels,fit) {
 const {lines,size}=DisplayModel.fitTextRows(value,width,height,pixels,fit,(line,n)=>measurePanelText(line,font,n));
 const top=Math.floor((height-lines.length*size)/2);
 return lines.map((line,i)=>{
  const pos=panelTextLayout(line,width,size,font,alignment,size);
  return `<tspan x="${pos.x}" y="${top+i*size+pos.y}" style="font-size:${pos.size}px">${esc(line)}</tspan>`;
 }).join('');
}

// Reserve icon space before fitting the same field on either display.
function fittedPreview(e,value,box,color,button=false) {
 if(!box.width||!box.height)return '';
 const font=DisplayModel.fontFamily(e),alignment=DisplayModel.validTextAlignment(e.textAlign)&&e.textAlign||(button?'center':'left');
 const pixels=button?e.size??'auto':DisplayModel.fontPixels(e);
 const position=e.textIcon?e.textIconPosition:e.valueIconPosition;
 const stack=e.valueIcon?DisplayModel.valueIconStackSize(box,position):0;
 const side=e.textIcon?Math.min(box.width,box.height):stack||(e.valueIcon?DisplayModel.valueIconWidth(box):0);
 const width=stack?box.width:Math.max(1,box.width-side-(e.textIcon?2:0)),height=box.height-stack;
 const icon=e.textIcon?iconImage(e.textIcon,ColorPalette.fieldColor(state,e,'iconColor')):previewValueIcon(e.valueIcon);
 // Legacy free objects keep their original one-line fit and horizontal alignment.
 const legacy=!e.textFit?panelTextLayout(value,width,height,font,alignment,pixels):null;
 const direction=stack?'column':'row',reverse=['after','below'].includes(position)?'-reverse':'';
 loadPanelPreviewFont(font);
 return `<span class="fitted-copy" style="color:${esc(color||'currentColor')};${DisplayModel.fontStyle(e)};flex-direction:${direction}${reverse}">
  ${icon?`<span class="fit-icon" style="width:${side*100/box.width}%;height:${side*100/box.height}%">${icon}</span>`:''}
  <svg class="panel-text-preview" viewBox="0 0 ${width} ${height}" ${legacy?'':`data-fit="${esc(JSON.stringify(e.textFit))}"`}
   data-full="${esc(value)}" data-font-family="${font.id}" data-alignment="${alignment}" data-pixels="${esc(pixels)}"
   style="width:${width*100/box.width}%;height:${height*100/box.height}%">
   <text class="display-text" fill="currentColor"${legacy?` x="${legacy.x}" y="${legacy.y}" style="font-size:${legacy.size}px"`:''}>${legacy?esc(value):fittedSpans(value,width,height,font,alignment,pixels,e.textFit)}</text>
  </svg>${e.underline?`<span style="position:absolute;inset:auto 0 0;border-bottom:1px solid ${esc(underlinePreviewColor(e)||'currentColor')}"></span>`:''}
 </span>`;
}

function updatePanelTextPreview(preview) {
 const text=preview.querySelector('.display-text');
 const {width,height}=preview.viewBox.baseVal;
 const {fontFamily,alignment,pixels}=preview.dataset;
 if(preview.dataset.fit){
  text.innerHTML=fittedSpans(preview.dataset.full,width,height,DisplayModel.fontFamily({fontFamily}),alignment,
   pixels==='auto'?pixels:Number(pixels),JSON.parse(preview.dataset.fit));
  return;
 }
 const layout=panelTextLayout(text.textContent,width,height,DisplayModel.fontFamily({fontFamily}),alignment,pixels==='auto'?pixels:Number(pixels));
 text.setAttribute('x',layout.x);
 text.setAttribute('y',layout.y);
 text.style.fontSize=`${layout.size}px`;
}

function screenTextContent(element,capability) {
 const mqtt=element.type==='value'&&MqttModel.isMqtt(element.source);
 const missingMqttValue=mqtt&&capability?.value==null&&!DevicePages.isEnergyValueFormat(element.valueFormat);
 const value=missingMqttValue?'?':previewScreenValue(element,capability);
 const unit=element.valueFormat!=='grid-power'&&element.type==='value'&&(!mqtt||capability?.type==='number')
  ? DisplayModel.unit(element,capability?.units):'';
 return {value,unit,text:value+DisplayModel.unitSuffix(unit)};
}

function screenTextFitSize(element) {
 if(element.textFit)return null;
 const pixels=DisplayModel.fontPixels(element);
 if(!Number.isInteger(pixels)||!['text','value'].includes(element.type)||
    element.rainChart||element.trendChart||element.nativeMedia)return null;
 const capability=element.type==='value'?capabilityFor(element):undefined;
 if(element.type==='value'&&capability?.value==null)return null;
 const {text}=screenTextContent(element,capability);
 const ink=measurePanelText(text,DisplayModel.fontFamily(element),pixels);
 const hasIcon=element.textIcon||element.valueIcon;
 return DisplayModel.screenTextSize(element,hasIcon?Math.max(ink.width,ink.advance):ink.width,ink.height);
}

function setPreviewText(element,value) {
 const text=element.querySelector('.display-text');
 if(!text)return null;
 const unit=element.dataset.previewTextUnit;
 const content=value+DisplayModel.unitSuffix(unit);
 if(element.dataset.element!==undefined&&editor?.kind==='screens'){
  const row=$(`.object-list [data-value="${Number(element.dataset.element)}"] small`);
  if(row){
   const reading=unit===undefined?value+DisplayModel.unitSuffix(element.querySelector('.display-unit')?.textContent.trim()):content;
   if(row.textContent!==reading)row.textContent=reading;
  }
 }
 const preview=element.querySelector('.panel-text-preview');
 if((preview?.dataset?.full??text.textContent)!==content){
  if(preview?.dataset?.full!==undefined)preview.dataset.full=content;
  if(!preview?.dataset?.fit)text.textContent=content;
  if(preview)updatePanelTextPreview(preview);
 }
 return text;
}

function panelTextPreview(e,value,box,color) {
 if(e.valueIcon||e.textIcon||(e.textFit&&e.unitMode!=='clock'))return fittedPreview(e.unitMode==='clock'?{...e,textFit:undefined}:e,value,box,'var(--screen-value-color,var(--display-base-color))');
 const font=DisplayModel.fontFamily(e),pixels=DisplayModel.fontPixels(e);
 const alignment=DisplayModel.validTextAlignment(e.textAlign)?e.textAlign||'left':'left';
 loadPanelPreviewFont(font);
 const layout=panelTextLayout(value,box.width,box.height,font,alignment,pixels);
 const underlineColor=underlinePreviewColor(e);
 return `<svg class="panel-text-preview" viewBox="0 0 ${box.width} ${box.height}"
   data-font-family="${font.id}" data-alignment="${alignment}" data-pixels="${pixels}" style="color:${esc(color)}">
  <text class="display-text" x="${layout.x}" y="${layout.y}" fill="currentColor"
   style="font-size:${layout.size}px">${esc(value)}</text>
  ${e.underline?`<rect class="panel-text-underline" y="100%" width="100%" height="1" transform="translate(0 -1)" fill="${esc(underlineColor||'currentColor')}" aria-hidden="true"/>`:''}
 </svg>`;
}

// Use panel metrics for labels and readings, excluding graphical replacements.
function usesPanelTextPreview(e) {
 return ['text','value'].includes(e.type)&&!e.nativeMedia&&!e.rainChart&&!e.trendChart;
}

// Refit only when crossing a display edge changes the visible text area.
function moveScreenElement(node,element) {
 const position=screenElementPosition(element,true);
 const preview=node.querySelector('.panel-text-preview');
 const resized=preview&&(node.style.width!==position.width||node.style.height!==position.height);
 Object.assign(node.style,position);
 if(!resized)return;
 const box=DisplayModel.mainBox(element);
 const wrapper=preview.closest('.fitted-copy');
 if(wrapper)wrapper.outerHTML=panelTextPreview(element,preview.dataset.full,box);
 else{
  preview.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);
  updatePanelTextPreview(preview);
 }
}

function elementHTML(e,index=null,handles=true,readCapability=capabilityFor){
 const position=screenElementPosition(e,index!==null);
 const style=Object.entries(position).map(([k,v])=>k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+':'+v).join(';');
 const indices=index===null?[]:screenSelection();
 const active=indices.includes(index);
 const classes=index!==null ? 'element '+(active?'selected':'') : '';
 const editorAttrs=index!==null ? `data-element="${index}" tabindex="-1"` : '';
 const resize=handles && active && indices.length===1 ? resizeHandlesHTML() : '';
 if(e.type==='artwork')return `<div class="display-element ${classes}" ${editorAttrs} style="${style}">${artworkPreview(e)}${resize}</div>`;
 if(DisplayModel.isShape(e)){
  const radius=e.type==='circle'?'50%':`${(e.radius??0)/3.2}cqw`;
  const fill=ColorPalette.fieldColor(state,e,'color','#27343C');
  return `<div class="display-element ${classes}" ${editorAttrs} style="${style}">
   <div aria-hidden="true" style="width:100%;height:100%;background:${esc(fill)};border-radius:${radius}"></div>${resize}</div>`;
 }
 if(e.rainChart||e.trendChart){
  const cap=readCapability(e),height=DisplayModel.elementSize(e).height,color=ColorPalette.fieldColor(state,e);
  const markerWidth=e.chartStyle==='day-marker'?DisplayModel.mainBox(e).width:0;
  const chart=markerWidth?RainChart.dayMarkerSvg(cap?.value,markerWidth):
   e.chartStyle==='day-bars'?RainChart.daySvg(cap?.value):e.chartStyle==='range'?RainChart.rangeSvg(cap?.value,color):e.trendChart?RainChart.svg(ValueLayouts.trendSeries(cap),true):RainChart.svg(cap?.value);
  return `<div class="display-element ${classes}" ${editorAttrs} data-preview-source="${esc(e.source)}" ${e.trendChart?'data-preview-trend-chart':'data-preview-rain-chart'} ${markerWidth?`data-preview-day-marker="${markerWidth}"`:''} ${e.chartStyle==='day-bars'?'data-preview-day-bars':''} ${e.chartStyle==='range'?`data-preview-range-color="${esc(color)}"`:''} style="${style};color:${esc(color)}"><div class="rain-chart-face" style="height:${height/3.2}cqw">${chart}</div>${resize}</div>`;
 }
 const media=e.nativeMedia || (e.type==='mediaMap' ? e : null);
 if (media) {
  const source=media.source || e.source;
  const cap=readCapability({...e,source});
  const color=ColorPalette.fieldColor(state,e,'iconColor',ColorPalette.fieldColor(state,e));
  const mediaData=esc(JSON.stringify({...media,color,element:e}));
  return `<div class="display-element display-media ${classes}" ${editorAttrs}
   data-preview-source="${esc(source)}" ${media.meter?.reference?`data-preview-reference="${esc(media.meter.reference)}" data-preview-sources="${esc(media.meter.reference)}"`:''}
   data-preview-media="${mediaData}" style="${style};${DisplayModel.fontStyle(e)};--value-size:${previewMediaFontSize(media,cap,e)/3.2}cqw">
   <div class="display-media-face" style="height:${DisplayModel.elementSize(e).height/3.2}cqw;aspect-ratio:auto">${previewMediaHTML({...media,element:e},cap,color,previewScreenValue({...e,type:'value'},cap))}</div>${resize}</div>`;
 }
 const font=DisplayModel.fontPixels(e),cap=readCapability(e);
 const {value,unit,text:formattedValue}=screenTextContent(e,cap);
 const scaleColor=e.type==='value' ? colorScalePreviewColor(e,value) : '';
 const firmwareText=usesPanelTextPreview(e);
 const underlineColor=!firmwareText&&underlinePreviewColor(e);
 const box=DisplayModel.elementSize(e);
 const stackSize=e.valueIcon && box.width>1 ? DisplayModel.valueIconStackSize(box,e.valueIconPosition) : 0;
 const iconSide=stackSize?e.valueIconPosition:e.valueIconPosition==='after'?'right':'left';
 const iconWidth=e.textIcon&&font==='auto'?Math.min(box.width,box.height)+2:
  !stackSize&&e.valueIcon&&box.width>1?DisplayModel.valueIconWidth(box):0;
 const textWidth=Math.max(1,box.width-iconWidth);
 const textHeight=box.height-stackSize;
 const pixels=font==='auto'&&!firmwareText?autoValueFontSize(formattedValue,textWidth,textHeight,e):font;
 return `<div class="display-element ${classes}" ${editorAttrs}
 ${e.type==='value'?`data-value-box ${firmwareText?`data-preview-text-unit="${esc(unit)}"`:''} data-value-icon-side="${iconSide}" ${font==='auto'&&!firmwareText?`data-preview-font-family="${DisplayModel.fontFamily(e).id}" data-preview-auto-width="${textWidth}" data-preview-auto-height="${textHeight}"`:''} data-preview-source="${esc(e.source)}" data-preview-rounding="${e.rounding===null?'none':e.rounding??1}" data-preview-value-format="${esc(e.valueFormat||'raw')}" ${e.colorScale && (e.colorScale.valueId===undefined || e.colorScale.valueId===e.valueId) ? `data-preview-color-scale="${esc(JSON.stringify(ColorPalette.scaleColors(state,e.colorScale)))}"` : ''}`:''} style="${style};${DisplayModel.fontStyle(e)};--display-base-color:${esc(ColorPalette.fieldColor(state,e))};${scaleColor?'--screen-value-color:'+esc(scaleColor)+';':''}${underlineColor?'--screen-underline-color:'+esc(underlineColor)+';':''}${firmwareText?'':`--value-size:${pixels/3.2}cqw;`}--value-box-height:${box.height/3.2}cqw;${stackSize?`--reading-icon-stack:${stackSize/3.2}cqw;`:""}">${e.type==='icon'?iconImage(e.icon,ColorPalette.fieldColor(state,e,'iconColor'),IconLibrary.displaySize(e.width)):e.type==='image'?`<img src="${esc(e.src||'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(BackgroundAssets.imageSvg(state,e)))}" alt="${studioT("Afbeelding")}" draggable="false">`:firmwareText?panelTextPreview(e,formattedValue,DisplayModel.mainBox(e),scaleColor||'var(--display-base-color)'):`<div class="display-value${e.underline?' screen-underlined':''}" style="color:var(--screen-value-color,var(--display-base-color));text-align:${DisplayModel.validTextAlignment(e.textAlign) ? e.textAlign || 'left' : 'left'}">${e.type==='value'?previewValueIcon(e.valueIcon):''}<span class="display-text">${e.type==='text' ? textWithIcon(e,value,Math.min(box.width,box.height)/3.2) : esc(value)}</span>${unit?`<span class="display-unit">${esc(DisplayModel.unitSuffix(unit,'\u00a0'))}</span>`:''}</div>`}${resize}</div>`;
}
function screenHTML(screen, mainColor = ColorPalette.fieldColor(state,panel(),'mainColor','#ffd35f'), {editing = false, navigation = false, buttons, mapPage, mapKey, previewPanel, previewRoutes, deviceNext = false, content = '', background, readCapability} = {}) {

 const keys = [-1, 1].map(direction => {
  const right = direction === 1;
  const keyClass = right?'display-key display-key-right':'display-key';
  const css = `class="${keyClass}"`;
  const ring = '<span class="button-led-preview" aria-hidden="true"></span>';
  if(mapKey)return mapKey(Number(right),ring,keyClass);
  if (right && deviceNext) return `<button type="button" ${css} data-action="device-page-preview" data-value="next" aria-label="${studioT('Volgende')}">${ring}</button>`;

  const button=right?2:1;
  const override=previewRoutes?.[button]&&previewPanel.pages.find(page=>page.id===previewRoutes[button]);
  const route=previewPanel?previewRoute(previewPanel,override||mapPage,button):DevicePages.navigationTarget(mapPage,button);
  const link=DevicePages.navigationEntry(mapPage,right?2:1);
  if(navigation&&link&&!route&&!buttons)
   return `<span ${css} aria-hidden="true">${ring}</span>`;
  const action=navigation?(route?(route.startsWith('switch|')?route:'page|'+route):buttons?ButtonFaces.action(buttons,Number(right)):DevicePages.defaultMainPageAction(mapPage,Number(right))):null;
  if (action && !['none','previous','next'].includes(action)) {
   const name = actionLabel(action);
   return `<button type="button" ${css} data-action="simulate-button" data-value="${esc(action)}" ${route?.startsWith("switch|")?'data-preview-switch-return="true"':''} aria-label="${esc(name)}" title="${esc(name)}">${ring}</button>`;
  }
  if(action==='previous'||action==='next'){
   const name=studioT(action==='next'?'Volgende pagina':'Vorige pagina');
   return `<button type="button" ${css} data-action="screen-nav" data-value="${action==='next'?1:-1}" aria-label="${name}" title="${name}">${ring}</button>`;
  }
  return `<span ${css} aria-hidden="true">${ring}</span>`;
 });
 return `<div class="display-housing">
  <div class="${editing ? 'canvas' : 'screen'} firmware-display" ${editing ? 'id="canvas" tabindex="-1"' : ''}${editing&&editor?.backgroundSelected?' data-background-selected':''} style="--panel-color:${mainColor}${background?';background:'+esc(background):''}">
   ${mainBackgroundImage(screen)}
   ${content || (editing ? screen?.elements || [] : DisplayModel.elements(state,screen))
    .map((element,index)=>({element,index})).sort((a,b)=>Number(DisplayModel.isShape(b.element))-Number(DisplayModel.isShape(a.element)))
    .map(({element,index})=>DisplayModel.visibleOn(element,screen.id)?elementHTML(element,editing?index:null,true,readCapability):'').join('')}
   ${editing ? screenDragGuidesHTML()+screenSelectionFrameHTML(screen) : ''}
  </div>${keys.join('')}
 </div>`;
}


function barHTML(module, interactive = false, pageId, routes=[], shortcuts=[]) {
 return `<div class="bar" data-preview-module="${esc(module?.id || '')}"${pageId?` data-preview-page="${esc(pageId)}"`: ''}>${[0,1].map(side => previewButtonHTML(module, side, interactive, pageId, routes[side], shortcuts[side])).join('')}</div>`;
}
function deviceHTML(p,pg,compact=false,interactive=false){
 const template=previewDeviceTemplate(p,pg,compact,interactive);
 if(template?.kind==='waste')return wastePagePreview(p,pg,template,compact,interactive);
 if(template?.kind==='charger')return chargerPagePreview(p,pg,template,compact,interactive);
 if(template?.kind==='energy')return energyPagePreview(p,pg,template,compact,interactive);
 if(template?.kind==='incidents')return incidentPagePreview(p,pg,template,compact,interactive);
 if(template?.kind==='weather')return weatherPagePreview(p,pg,template,compact,interactive);
 if(pg.devices?.length)return devicePagePreview(p,pg,compact,interactive);
 if(template?.kind==='switch'){
  pg={...pg,screen:template.screen,modules:template.modules};
  interactive=false;
 }
 const {main,bars,routes}=interactive?previewPageParts(p,pg):{main:pg,bars:Array(p.count).fill(pg)};
 const base=screen(main.screen);
 const subview=interactive&&activePreviewSubview(p,pg);
 const shown=subview&&ButtonFaces.screenTarget(subview)&&screen(ButtonFaces.screenTarget(subview));
 const alternate=ButtonFaces.usesScreenButtons(subview,shown);
 const mainMarkup=screenHTML(shown||base,ColorPalette.fieldColor(state,p,'mainColor','#ffd35f'),{
  navigation:interactive,buttons:alternate?shown.mainButtons:base?.mainButtons,mapPage:alternate?undefined:main,previewPanel:p,previewRoutes:alternate?undefined:routes,
 });
 const keys=DevicePages.navigationKeys(p);
 const barMarkup=bars.map((source,i)=>{
  const buttons=keys.slice(2+i*2,4+i*2);
  return barHTML(moduleBy(source.modules[i]),interactive,pg.id,
   interactive?buttons.map(key=>previewRoute(p,p.pages.find(candidate=>candidate.id===routes[key])||source,key)):[],
   buttons.map(key=>DevicePages.shortcutFace(state,p,source,key)));
 }).join('');
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)}>${mainMarkup}${barMarkup}</div>`;
}

// Keep the location in sync with the selected settings group.
function settingsTrail(title){
 const [group,section]=currentSetting();
 return `<strong>${esc(title)}</strong><span class="muted">/</span>${esc(studioT(group))}<span class="muted">/</span>${esc(studioT(section[1]))}`;
}

// Rebuild only at the layout breakpoint, retaining the current settings draft.
globalThis.matchMedia?.('(max-width:750px)').addEventListener?.('change',()=>{
 if(view==='configuration'){settingsOverview=false;render();}
});

function showQuickStartInSidebar(){
 const isConfigured=panel=>!panel.demo&&!panel.missing;
 return !configuration?.panels?.some(isConfigured)&&!sharedPanelIndex?.some(isConfigured);
}

function render(){
 if(typeof trackPanelSession==='function')trackPanelSession();
 // Keep the unsaved device rows intact during live controller refreshes.
 const devices=document.querySelector?.('#app [data-compose-devices]');
 if(devices&&view==='config'&&devices.sourcePage===page()&&devices.selection===panelDesign)return;
 const showQuickStart=showQuickStartInSidebar();
 if(studioAutoQuickStart&&!showQuickStart){
  studioAutoQuickStart=false;
  if(view==='info'&&infoGuide==='quick-start'){view='panels';infoGuide='';}
 }
 const openingPanel=view==='config' && $('[data-panel-send]')?.dataset.panelSend!==panelId;
 const openingInfo=view==='info' && !$('#studio-info-title');
 const quickStartActive=showQuickStart&&view==='info'&&infoGuide==='quick-start';
 const infoActive=view==='info'&&!quickStartActive;
 const guideLabel=esc(studioT('Snelstartgids'));
 const quickStartButton=showQuickStart?`<button type="button" class="nav quick-start-nav${quickStartActive?' active':''}"
  data-action="open-quick-start" aria-label="${guideLabel}" title="${guideLabel}" ${quickStartActive?'aria-current="page"':''}>
  ${svg('guide')}<span class="nav-text">${guideLabel}</span></button>`:'';

 const viewTitle=view==='config'?panel().name:studioT({panels:"Panelen",library:"Bibliotheek",configuration:"Instellingen",info:"Informatie"}[view]);
 document.title=`${studioAppTitle} · ${viewTitle}`;$('#app').innerHTML=`<div class="shell"><aside class="sidebar"><a class="brand" href="https://button.plus/" target="_blank" rel="noopener noreferrer"><img src="buttonplus-wordmark.svg" alt="Button+"><span>Studio</span></a><div class="navlabel">${studioT("Je omgeving")}</div><button class="nav ${['panels','config'].includes(view)?'active':''}" data-action="nav" data-value="panels" ${['panels','config'].includes(view)?'aria-current="page"':''} aria-label="${esc(studioT("Panelen"))}">${svg('panels')}<span class="nav-text">${studioT("Panelen")}</span></button><button class="nav ${view==='library'?'active':''}" data-action="nav" data-value="library" ${view==='library'?'aria-current="page"':''} aria-label="${esc(studioT("Bibliotheek"))}">${svg('library')}<span class="nav-text">${studioT("Bibliotheek")}</span></button><button class="nav ${view==='configuration'?'active':''}" data-action="nav" data-value="configuration" ${view==='configuration'?'aria-current="page"':''} aria-label="${esc(studioT("Instellingen"))}">${svg('settings')}<span class="nav-text">${studioT("Instellingen")}</span></button><button class="nav ${infoActive?'active':''}" data-action="nav" data-value="info" aria-label="${esc(studioT("Informatie"))}" ${infoActive?'aria-current="page"':''}>${svg('info')}<span class="nav-text">${studioT("Informatie")}</span></button>${quickStartButton}${controllerConnectionsNavigation()}</aside><div>${view==='config'?panelPublicationHeader(panel()):`<header class="topbar"><div class="crumb">${view==='configuration' &&configuration?settingsTrail(viewTitle):`<button class="home-link" data-action="nav" data-value="panels">${studioT("Mijn huis")}</button><span class="muted">/</span><strong>${esc(viewTitle)}</strong>`}</div><span class="avatar" aria-hidden="true"><img src="buttonplus-mark.svg" alt=""></span></header>`}<div id="studio-update-banner" class="studio-update-banner" role="status" hidden></div><main class="content">${view==='panels'?panelsView():view==='config'?configView():view==='configuration'?configurationView():view==='info'?infoView():libraryView()}</main></div></div>`
 if(view==='config'){
  if(typeof refreshPanelButtons==='function')refreshPanelButtons();
  mountPageMap();
  if(typeof bindDesignOptions==='function')bindDesignOptions();
  if(typeof mountDesignKeys==='function')mountDesignKeys();
  if(typeof panelDesign!=='undefined'&&panelDesign.mode==='manage')mountPanelSections($('.compose-inspector'));
  void mountPanelEthernet();
 }
 if(openingPanel||openingInfo)window.scrollTo({top:0,behavior:'instant'});
 releaseUnusedInfoAssets();
 if(view==='info'&&infoGuide&&!infoGuideReady(infoGuide))void loadInfoGuide(infoGuide);
 loadVisiblePreviewExamples();
 if(typeof refreshEnergyPreview==='function')void refreshEnergyPreview();
 if(typeof renderStudioUpdateBanner==='function')renderStudioUpdateBanner();
 if(typeof showFirmwareNotice==='function')showFirmwareNotice();
}

let infoGuide='', infoLanguage, desktopQuickStartEdition='desktop';
let studioHostLocale, quickStartHostLocales=[];
function quickStartLanguage(){
 const locales=window.desktopStudio?quickStartHostLocales:[studioHostLocale];
 return StudioQuickStart.resolveLanguage(studioLanguage,...locales,...(navigator.languages||[]),navigator.language);
}
const infoGuides=['quick-start','user','developer','examples'];
const infoGuideLoads=new Set();
let previewExamplesLoading=false;

function visualExamplesReady(){
 const examples=globalThis.StudioVisualExamples;
 return typeof examples?.templateLampOverview==='function'?examples:null;
}

function examplesInUse(keepLoadingPreview=false){
 const livePreview=(view==='panels'||view==='config')&&
  (keepLoadingPreview||devicePagePreviewState.selected);
 return studioVisible()&&(view==='info'&&infoGuide==='examples'||livePreview||view==='library'&&tab==='pages');
}

function releaseUnusedInfoAssets(keepLoadingPreview=false){
 const guide=studioVisible()&&view==='info'?infoGuide:'';
 if(guide!=='developer')delete globalThis.StudioDeveloperDocumentation;
 if(guide!=='quick-start')delete globalThis.StudioQuickStart;
 if(guide!=='user'&&guide!=='developer'&&globalThis.StudioDocumentation){
  infoLanguage=globalThis.StudioDocumentation.language;
  globalThis.StudioDocumentation.dispose();
  delete globalThis.StudioDocumentation;
 }
 if(!examplesInUse(keepLoadingPreview)&&globalThis.StudioVisualExamples){
  globalThis.StudioVisualExamples.dispose();
  delete globalThis.StudioVisualExamples;
 }
}

async function ensureVisualExamples(){
 if(visualExamplesReady())return;
 const file='visual-examples.js?v=media-volume-step-weather-tab-faces-sibling-views-heat-room-face-audio-overview-media-control-colors-heat-knopkleur-audio-overview-color-heat-back-icon-lamp-overview-face-larger-bulb-coverings-icons';
 try{
  await loadStudioAsset(file);
  if(!visualExamplesReady())throw Error(studioT('Studio kon niet laden:')+' '+file);
 }finally{releaseUnusedInfoAssets(true);}
}

function selectLibraryTab(next,focus=false){
 tab=next;
 render();
 if(focus)$(`#library-tab-${tab}`)?.focus();
}

function loadVisiblePreviewExamples(){
 if(!studioVisible()||previewExamplesLoading||visualExamplesReady())return;
 const libraryPages=view==='library'&&tab==='pages'&&
  state.pageTemplates?.some(template=>['lamp','media','weather'].includes(template.kind));
 const deviceDetail=(view==='panels'||view==='config')&&
  document.querySelector('[data-device-page-preview]')&&devicePagePreviewState.selected;
 if(!libraryPages&&!deviceDetail)return;
 previewExamplesLoading=true;
 ensureVisualExamples().then(()=>{
  if(!studioVisible()||!visualExamplesReady())return;
  if(libraryPages&&view==='library'&&tab==='pages'){
   for(const card of document.querySelectorAll('[data-lamp-template-preview]')){
    const template=DevicePages.resolve(state,card.dataset.lampTemplatePreview);
    if(template)card.innerHTML=pageTemplatePreview(template);
   }
  }else if(deviceDetail&&(view==='panels'||view==='config'))render();
 }).catch(()=>{}).finally(()=>{previewExamplesLoading=false;});
}

function openInfoGuide(guide){
 studioAutoQuickStart=false;
 if(view!=='info'||(guide&&!infoGuides.includes(guide)))return;
 if(guide==='quick-start'&&infoGuide!==guide)desktopQuickStartEdition='desktop';
 infoGuide=guide;
 render();
 focusInfoGuide(guide);
}

function focusInfoGuide(guide,restoreFocus=true){
 const title=guide==='quick-start'&&$('#quick-start-title');
 if(title){
  if(restoreFocus)title.focus({preventScroll:true});
  title.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
  return;
 }
 if(restoreFocus)($('[data-action="info-guide"][data-value="'+guide+'"]')||$('[data-action="info-guide"][data-value="quick-start"]'))?.focus({preventScroll:true});
}

async function loadInfoGuide(guide){
 if(!studioVisible()||infoGuideLoads.has(guide))return;
 infoGuideLoads.add(guide);
 const active=()=>studioVisible()&&view==='info'&&infoGuide===guide;
 try {
  if(guide==='examples')await ensureVisualExamples();
  else if(guide==='quick-start'){
   const locales=await window.desktopStudio?.request('GET','/desktop/quick-start-languages').catch(()=>[]);
   quickStartHostLocales=Array.isArray(locales)?locales:[];
   await loadStudioAsset('quick-start.js?v=desktop-download');
  }
  else {
   const files=[];
   if(!globalThis.StudioDocumentation)files.push(loadStudioAsset('documentation.js?v=page-modules').then(()=>{
    if(globalThis.StudioDocumentation&&infoLanguage)globalThis.StudioDocumentation.language=infoLanguage;
   }));
   if(guide==='developer')files.push(loadStudioAsset('developer-documentation.js?v=wifi-hourly'));
   await Promise.all(files);
  }
  if(active()&&infoGuideReady(guide)){
   const restoreFocus=document.activeElement?.matches('[data-action="info-guide"]');
   render();
   if(restoreFocus||guide==='quick-start')focusInfoGuide(guide,restoreFocus);
  }
 }catch(error){
  if(!active())return;
  infoGuide='';
  render();
  focusInfoGuide('');
  toast(error.message);
 }finally{
  infoGuideLoads.delete(guide);
  releaseUnusedInfoAssets();
 }
}

function infoGuideReady(guide){
 if(guide==='examples')return visualExamplesReady();
 if(guide==='quick-start')return globalThis.StudioQuickStart;
 return globalThis.StudioDocumentation&&(guide!=='developer'||globalThis.StudioDeveloperDocumentation);
}

// Renders the About page and its documentation switcher.
function infoView(){
 const heading=`<div class="heading"><h1 id="studio-info-title">${studioT("Over Button+ Studio")}</h1></div>
 <nav class="documentation-switcher" aria-label="${esc(studioT('Documentatie'))}">
  <button type="button" data-action="info-guide" data-value="quick-start" aria-pressed="${infoGuide==='quick-start'}">${studioT('Snelstartgids')}</button>
  <button type="button" data-action="info-guide" data-value="user" aria-pressed="${infoGuide==='user'}">${studioT('Gebruikershandleiding')}</button>
  <button type="button" data-action="info-guide" data-value="developer" aria-pressed="${infoGuide==='developer'}">${studioT('Ontwikkelaarsreferentie (Engels)')}</button>
  <button type="button" data-action="info-guide" data-value="examples" aria-pressed="${infoGuide==='examples'}">${studioT('Visuele voorbeelden')}</button>
  ${infoGuide?`<button type="button" data-action="info-guide" data-value="">${studioT('Terug naar Info')}</button>`:''}
 </nav>`;
 if(infoGuide){
  if(!infoGuideReady(infoGuide))return heading+`<p role="status">${studioT('Documentatie wordt geladen…')}</p>`;
  if(infoGuide==='quick-start'){
   const edition=catalog.nativeHomeAssistant?'ha':window.desktopStudio?'desktop':'homey';
   return heading+StudioQuickStart.view(edition,quickStartLanguage(),desktopQuickStartEdition);
  }
  return heading+(infoGuide==='examples'?StudioVisualExamples.view():StudioDocumentation.view(infoGuide));
 }
 return heading+`
 <div class="studio-info">
  <section class="box"><div class="editbody">
   <h2>Button+</h2>
   <p>${studioT("Ronald Wijnsema ontwikkelde Button+ en zette de officiële website op. Button+ Studio is een onafhankelijk project dat voortbouwt op het Button+-platform.")}</p>
   <p>${studioT("Mathijs Tieleman en Raimond Kollman hebben Button+ Studio geschreven en beiden de software getest.")}</p>
   <a href="https://button.plus/" target="_blank" rel="noopener noreferrer">${studioT("Officiële Button+-website")}</a>
  </div></section>
  <section class="box"><div class="editbody">
   <h2>${studioT("Testers")}</h2>
   <p>${studioT("Bedankt dat jullie Button+ Studio hebben getest.")}</p>
   <ul>
    <li>Alex</li>
    <li>Arnoud Ringoir</li>
    <li>Jasper</li>
    <li>Mathijs Tieleman</li>
    <li>Raimond Kollman</li>
    <li>Remy</li>
    <li>Timo</li>
   </ul>
  </div></section>
  <section class="box"><div class="editbody">
   <h2>${studioT("Compatibiliteit")}</h2>
   <p>${studioT("De Button+ Studio-firmware is uitsluitend geschikt voor Button+ V2 en voor Button+ V1 met de V1 to V2 Base PCB Upgrade.")}</p>
  </div></section>
  <section class="box"><div class="editbody">
   <h2>${studioT("Contact en ondersteuning")}</h2>
   <p>${studioT("Vragen over Button+ Studio? Mail het Studio-team. Voor hulp met Homey kun je terecht op de supportpagina van Homey.")}</p>
   <ul><li><a href="mailto:info@tielemanbeheer.nl" target="_blank" rel="noopener noreferrer">info@tielemanbeheer.nl</a></li>
   <li><a href="https://support.homey.app/hc/en-us/articles/360015784034-Submit-a-support-request" target="_blank" rel="noopener noreferrer">${studioT("Homey-support")}</a></li></ul>
  </div></section>
  <section class="box"><div class="editbody">
   <h2>${studioT("Homey-integratie")}</h2>
   <p>${studioT("Homey is een product van Athom B.V. Bij koppeling met Homey gebruikt Studio de Homey Apps SDK en Homey Web API om gekozen apparaten en variabelen uit te lezen en ingestelde acties en Flows uit te voeren.")}</p>
   <p>${studioT("De Homey-app kan Buienalarm als optionele weerbron gebruiken wanneer die app op Homey is geïnstalleerd.")}</p>
  </div></section>
  <section class="box"><div class="editbody">
   <h2>${studioT("Bibliotheken en licenties")}</h2>
   <p>${studioT("Open een onderdeel om de bijbehorende licentieteksten en copyrightvermeldingen te lezen.")}</p>
   <iframe class="studio-license-list" src="third-party-licenses.html" title="${esc(studioT("Bibliotheken en licenties"))}"></iframe>
  </div></section>
 </div>`;
}
const dismissedStudioTips=new Set();
const studioTipStorageKey=id=>`buttonplus.studio.dismissed-tip.${id}`;
function studioTipDismissed(id){
 if(dismissedStudioTips.has(id))return true;
 try{return localStorage.getItem(studioTipStorageKey(id))==='1';}
 catch{return false;}
}
function restoreStudioTip(id){
 // The Homey settings iframe can be denied access to browser storage.
 if(!homeyBridge?.get||studioTipDismissed(id))return;
 return new Promise(resolve=>{
  const timer=setTimeout(resolve,3000);
  try{
   homeyBridge.get(studioTipStorageKey(id),(error,dismissed)=>{
    clearTimeout(timer);
    if(!error&&dismissed===true){
     dismissedStudioTips.add(id);
     document.querySelector(`[data-studio-tip="${id}"]`)?.remove();
    }
    resolve();
   });
  }catch{clearTimeout(timer);resolve();}
 });
}
function dismissStudioTip(id){
 dismissedStudioTips.add(id);
 const key=studioTipStorageKey(id);
 const reportError=error=>{if(error)toast(studioT('Niet opgeslagen:')+' '+studioError(error.message||String(error)));};
 try{
  if(homeyBridge?.set)homeyBridge.set(key,true,reportError);
  else localStorage.setItem(key,'1');
 }catch(error){reportError(error);}
}
/** Only reusable layouts and PIN screens are authored in the library. */
function libraryRoutes(t=studioT,interactive=false){
 const route=(title,example,kind)=>interactive?
  `<button type="button" data-action="new-page-template" data-value="${kind}">${example}<strong>${t(title)}</strong></button>`:
  `<div>${example}<strong>${t(title)}</strong></div>`;
 return `<div class="library-routes">
  ${route('Zelf samenstellen','<span class="library-art" aria-hidden="true"><i></i> + <i class="pair"></i></span>','custom')}
  ${route('PIN-scherm','<span class="library-art" aria-hidden="true"><i class="complete"></i></span>','pin')}
 </div>`;
}
/** Keep the original dismissal preference when moving the tip to the library. */
function panelLibraryIntro(force=false){
 const tipId='panel-library-intro';
 if(!force&&studioTipDismissed(tipId))return '';
 return `<section class="library-help" data-studio-tip="${tipId}">
  <strong>${studioT('Ontwerp één keer en gebruik je pagina op meerdere panelen.')}</strong>
  ${libraryRoutes(studioT,true)}
  <button type="button" class="small" data-action="dismiss-studio-tip">${studioT('Begrepen')}</button>
 </section>`;
}
/** Renders every Desktop panel with the same status, preview, details and action order. */
function panelCard(p,workspace){
 const count=DevicePages.navigable(state,p).length;
 const live=panelPresence(p.id);
 const shared=!!workspace;
 const removable=!shared||workspace.target.controller==='desktop'||desktopAssistantWorkspace(workspace);
 return `<article class="panelcard"${shared?` data-workspace-card="${workspace.index}"`: ''}>
  <div class="panelcardhead"><div><h2>${esc(p.name)}${typeof desktopPanelLogos==='function'?desktopPanelLogos(p,workspace?.target.controller):''}</h2><div class="panel-firmware-summary" data-panel-firmware="${esc(p.id)}" role="status">${panelFirmwareLabel(p.id)}</div>${panelPublicationControl(p)}</div><span class="tag ${live.missing||live.available===false?'panel-status-error':''}">${studioT(live.missing?"Paneel niet gevonden":live.available===false?"Paneel niet bereikbaar":"Gekoppeld")}</span></div>
  <div class="panelhero" ${shared?'':`data-overview-panel="${esc(p.id)}"`}>${deviceHTML(p,overviewPreviewPage(p),true,!shared)}</div>
  <div class="panelcardfoot"><p>${studioT("⟦5⟧ · Hoofdscherm⟦6⟧", {5: esc(!p.room||['My home','Mijn huis'].includes(p.room)?studioT('Mijn huis'):p.room), 6: p.count?` ${studioT("+ ⟦0⟧ knopmodules", {0: p.count})}`:''})}</p>
  <div class="row spread"><span class="muted" style="font-size:13px">${count===1?studioT("1 actieve pagina"):studioT("⟦7⟧ actieve pagina’s", {7: count})}</span>
  <div class="panel-card-actions">${removable?`<details class="panel-more"><summary>${studioT('Meer opties')}</summary><button type="button" class="danger panel-card-remove" ${shared?'data-remove-workspace':'data-action="remove-panel"'} data-value="${esc(p.id)}" aria-label="${esc(studioT('Paneel ⟦0⟧ verwijderen',{0:p.name}))}" title="${esc(studioT('Paneel verwijderen'))}">${studioTrashIcon()}${studioT('Paneel verwijderen')}</button></details>`:''}
  <button type="button" class="primary open-panel" ${shared?`data-open-shared-panel="${workspace.index}"`:'data-action="open-panel"'} data-value="${esc(p.id)}">${studioT("Paneel bewerken")}</button></div></div></div></article>`;
}

/** Show editable panels before any optional guidance. */
function panelsView(){
 return `<div class="heading panels-heading"><div><h1>${studioT("Je panelen")}</h1></div><button class="primary" data-action="new-panel">${studioT("+ Paneel toevoegen")}</button></div>${panelAvailabilityView()}${state.panels.length&&(!state.pageTemplates?.length||state.panels.some(p=>p.initialDeployPending))?`<button class="small first-page-help" data-action="library-help">${studioT('Hoe maak ik mijn eerste pagina?')}</button>`:''}<div class="panelgrid">${state.panels.map(p=>panelCard(p)).join('')}${typeof sharedPanelCards==='function'?sharedPanelCards():''}</div>`}

// Open a local panel from its card or from either design selector.
async function openLocalDesignPanel(v){
  panelDesign={mode:'edit',slot:-1};
  panelId=v;
  resetPreviewHistory(panel(),false);
  pageId=(DevicePages.startPage(panel(),state)||panel().pages[0]).id;
  view='config';
  render();
  await refreshPanelMetadata();
  if(view==='config' && panelId===v)render();
}

/** Render the panel preview and keep replacement controls in the options menu. */
/** Use the existing panel breadcrumb as the return path and keep publishing outside the design frame. */
function panelPublicationHeader(p){
 return `<header class="topbar compose-publication"><div class="crumb"><button class="home-link" data-action="nav" data-value="panels">${studioT("Panelen")}</button><span class="muted">/</span><h1>${esc(p.name)}</h1>${panelHardwareButton(p)}</div></header>`;
}
function configView(){
 const p=panel(),pg=page();
 prepareDefaultPanelScreen(p,pg);
 const remote=typeof sharedPanelEditor!=='undefined'&&!!sharedPanelEditor;
 return `${panelAvailabilityView()}
  ${panelDesignView(p,pg,remote)}`;
}
function pageUsesDesign(page,kind,id) {
 return kind==='screens' ? page.screen===id :
  page.modules.includes(id) || Object.values(page.parkedModules||{}).includes(id);
}
function panelUsesDesign(page,kind,id) {
 return kind==='screens' ? ButtonFaces.pageScreenIds(state,page,true).includes(id) : pageUsesDesign(page,kind,id);
}
function useCount(id,kind){return state.panels.filter(p=>p.pages.some(pg=>panelUsesDesign(pg,kind,id))).map(p=>p.name)}
function showDesignDeletion(kind,id) {
 if (kind==='pageTemplates') return showPageTemplateDeletion(id);
 if (!['screens','modules'].includes(kind)) return;
 const design=state[kind].find(item=>item.id===id);
 if (!design) return;
 const isScreen=kind==='screens';
 if((state.pageTemplates||[]).some(template=>template.kind==='switch'&&
   !DevicePages.switchError(template)&&DevicePages.switchError({
    screen:isScreen&&template.screen===id?null:template.screen,
    modules:isScreen?template.modules:template.modules.map(module=>module===id?null:module),
   }))){
  toast(studioT('Vervang eerst dit onderdeel in elk wisselsjabloon dat alleen dit onderdeel gebruikt.'));
  return;
 }
 const used=useCount(id,kind);
 const title=isScreen ? studioT("Hoofdscherm verwijderen?") : studioT("Knopscherm verwijderen?");
 let body='';
 const linked = isScreen && [...state.screens.map(screen=>screen.mainButtons),...state.modules]
  .some(buttons=>ButtonFaces.screenActions(buttons).some(action=>action.target===id));
 if (used.length) {
  body=`<p>${studioT("Gebruikt op")} ${used.map(esc).join(', ')}</p>`;
  if (isScreen && state.panels.some(panel=>panel.pages.some(page=>page.screen===id))) body+=`<p>${studioT("Dit hoofdscherm wordt ook van de gekoppelde paneelpagina’s verwijderd. De knoppenbalken blijven op die pagina’s staan.")}</p>`;
  if (!isScreen) body+=`<p>${studioT("De plekken voor dit knopscherm worden leeggemaakt.")}</p>`;
  body+=`<p>${studioT("De wijziging wordt actief op het paneel zodra je het ontwerp verstuurt.")}</p>`;
 } else {
  body=`<p>${studioT("Dit ontwerp wordt uit de ontwerpbibliotheek verwijderd.")}</p>`;
 }
 if (linked) body+=`<p>${studioT("Knopacties die dit scherm tonen worden gewist.")}</p>`;
 const confirm=`<button type="button" class="danger" data-action="confirm-delete-design" data-kind="${kind}" data-value="${esc(id)}">${studioT("Verwijderen")}</button>`;
 modal(title,design.name,body,`<button type="button" data-action="close">${studioT("Annuleren")}</button>${confirm}`);
}
function deleteLibraryDesign(kind,id) {
 if (kind==='pageTemplates') return deletePageTemplate(id);
 if (!['screens','modules'].includes(kind) || !state[kind].some(item=>item.id===id)) return;
 for (const p of state.panels) {
  if (p.pages.some(pg=>panelUsesDesign(pg,kind,id))) p.dirty=true;
  for (const pg of p.pages.filter(pg=>pageUsesDesign(pg,kind,id))) {
   if (kind==='screens') pg.screen=null;
   else {
    pg.modules=pg.modules.map(moduleId=>moduleId===id ? null : moduleId);
    for (const [slot,moduleId] of Object.entries(pg.parkedModules||{})) {
     if (moduleId===id) delete pg.parkedModules[slot];
    }
   }
  }
 }
 removeLibraryGroupMember(kind,id);
 if (kind==='screens') {
  const removed = new Map([[id,null]]);
  for (const buttons of [...state.screens.map(screen=>screen.mainButtons),...state.modules])
   ButtonFaces.remapScreenActions(buttons,removed);
 }
 for(const template of state.pageTemplates||[]){
  if(!DevicePages.designTemplate(template.kind))continue;
  if(kind==='screens'&&template.screen===id)template.screen=null;
  if(kind==='modules')template.modules=template.modules.map(module=>module===id?null:module);
 }
 state[kind]=state[kind].filter(item=>item.id!==id);
 persist();
 $('#modal').close();
 render();
}
/** Indexes which panels use each main screen, including button targets and parked modules. */
function libraryScreenUsage() {
 const usage=new Map();
 for(const panel of state.panels){
  const screenIds=new Set(panel.pages.flatMap(page=>ButtonFaces.pageScreenIds(state,page,true)));
  for(const id of screenIds){
   if(!usage.has(id))usage.set(id,[]);
   usage.get(id).push(panel.name);
  }
 }
 return usage;
}
/** Renders a library card using its panel usage from the current library render when available. */
function libraryDesignCard(x,groupId,used=useCount(x.id,tab)) {
 return `<article class="libcard"><div class="libpreview">${groupId!==undefined?`<span class="library-group-grip" draggable="true" data-library-group-drag="${esc(x.id)}" aria-hidden="true" title="${studioT("Versleep naar een groep")}">⠿</span>`:''}${tab==='screens'?screenHTML(x):modulePreview(x)}</div><div class="libbody"><h3>${esc(x.name)}</h3><p>${used.length?(studioT("Gebruikt op") + " ")+used.map(esc).join(', '):studioT("Nog niet aan een paneel gekoppeld")}</p>${libraryGroupControl(tab,x,groupId)}<div class="libactions"><button data-action="edit-design" data-value="${esc(x.id)}">${studioT("Bewerken")}</button><button data-action="duplicate-design" data-value="${esc(x.id)}">${studioT("Dupliceren")}</button><button type="button" class="danger" data-action="delete-design" data-kind="${tab}" data-value="${esc(x.id)}">${studioT("Verwijderen")}</button></div></div></article>`;
}
/** Group complete pages and reusable parts in one keyboard-accessible tab list. */
function libraryView(){
 const templates=tab==='pages';
 const tools=templates?'<button type="button" data-action="library-help">'+svg('info')+studioT('Hoe werkt het?')+'</button>':
  '<button type="button" data-action="tab" data-value="pages">'+studioT('Terug')+'</button>';
 const heading=`<div class="heading"><h1>${studioT(templates?'Bibliotheek':'Losse onderdelen')}</h1>${tools}</div>`;
 if(templates)return heading+panelLibraryIntro()+pageTemplatesLibrary()+
  `<button type="button" class="quiet" data-action="tab" data-value="screens">${studioT('Onderdelen beheren')}</button>`;
 return heading+`<div class="row">${['screens','modules'].map(id=>
  `<button id="library-tab-${id}" data-action="tab" data-value="${id}" aria-pressed="${tab===id}" class="${tab===id?'primary':''}">${studioT(id==='screens'?'Hoofdschermen':'Knopschermen')}</button>`).join('')}</div>
  <section class="library-panel" id="library-panel">${libraryDesigns()}</section>`;
}
/** Renders the active design tab and shares the same screen usage across its cards. */
function libraryDesigns(){
 const isScreen=tab==='screens';
 const screenUsage=isScreen&&state.screens.length?libraryScreenUsage():null;
 const title=studioT(isScreen?"Hoofdschermen":"Knopschermen");
 const description=isScreen?studioT("Stel de inhoud van het hoofdscherm samen."):livePreviewHint();
 const addDesign=studioT("+ ⟦4⟧ toevoegen",{4:studioT(isScreen?"Hoofdscherm":"Knopscherm")});
 return `<div class="library-section-heading"><div><h2>${title}</h2><p>${description}</p></div>
  <div class="library-section-actions">
   <button type="button" data-library-group-action="add" ${libraryGroups(tab).length>=100?'disabled':''}>${studioT("Groep toevoegen")}</button>
   <button class="primary" data-action="new-design">${addDesign}</button>
  </div></div>${libraryGroupGrid(tab,(design,groupId)=>
   libraryDesignCard(design,groupId,screenUsage?(screenUsage.get(design.id)??[]):undefined))}`;
}
function modulePreview(module, interactive = true) {
 const editing = editor?.kind === 'modules' && editor.item === module;
 const sides = [0,1].map(side => editing ?
  `<div data-preview-side="${side}">${miniScreenHTML(module,side,true)}</div>` :
  previewButtonHTML(module,side,interactive));
 return `<div class="module-preview" data-preview-module="${esc(module.id)}">${sides.join('')}</div>`;
}
/** Keep the current panel beside native placement and template controls. */
function modal(title,subtitle,body,foot='',{fullScreen=false,nameField='',headerActions=''}={}){
 const d=$('#modal');
 const workspace=Boolean(nameField);
 const scrollTop=workspace && d.open ? $('#modal .modalbody')?.scrollTop : undefined;
 const configuring=view==='config'&&/id="(place-page-template|place-incident-template|page-template-form)"/.test(body);
 d.classList.toggle('compose-module',configuring);
 if(configuring){
  const current=panel(),selected=page();
  body=`<div class="compose-module-grid">
   <aside class="compose-module-preview"><strong>${esc(current.name)}</strong>
   <div class="previewwrap" inert>${deviceHTML(current,selected,false,false)}</div></aside>
   <div class="compose-module-fields">${body}</div></div>`;
 }
 d.classList.toggle('design-editor',fullScreen||workspace||configuring);
 d.classList.toggle('design-workspace',workspace);
 const heading=`<h2 id="studio-modal-title">${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}`;
 const close=configuring?`<button data-action="close">← ${studioT('Terug')}</button>`:`<button class="quiet" data-action="close" aria-label="${studioT("Venster sluiten")}">✕</button>`;
 const header=workspace
  ? `<div class="modalhead screen-workspace-header"><div>${heading}${nameField}</div><div class="design-editor-actions">${foot}</div></div>`
  : `<div class="modalhead"><div>${heading}</div>${headerActions?`<div class="modalhead-actions">${headerActions}</div>`:''}${close}</div>`;
 const footer=foot && !workspace ? `<div class="modalfoot">${foot}</div>` : '';
 const toolbar=workspace&&editor?.placement?panelDesignToolbar(panel(),page(),true):'';
 d.innerHTML=`${toolbar}${header}<div class="modalbody">${body}</div>${footer}`;
 if(!d.open)d.showModal();
 if(scrollTop!==undefined)$('#modal .modalbody').scrollTop=scrollTop;
}
/** Ignore pure selection and presentation changes in the inspector. */
function inlineDesignChanged(){
 return editor?.inlineKey&&(editor.objectCopies?.length||JSON.stringify(editor.item)!==editor.original);
}

/** Use the same validation on save and while correcting an inline draft. */
function designSettingsError({item,kind}){
 const imageError=artworkError(item,kind);
 if(imageError)return {message:studioError(imageError)};
 if(!item.name.trim())return {message:studioT('Geef je ontwerp een naam.')};
 if(kind==='modules')return {message:checkButtonActionInputs(item),module:true};
 const buttonError=item.mainButtons&&checkMainButtonInputs(item.mainButtons);
 if(buttonError)return {message:studioError(buttonError),mainButtons:true};
 for(const e of item.elements){
  if(e.type!=='value')continue;
  const error=checkScreenIconValues(e)||checkStudioColorScale(e.colorScale)||
   (MqttModel.isMqtt(e.source)?MqttModel.check(MqttModel.decode(e.source)):e.source?'':'Selecteer een echte Homey-gegevensbron bij iedere waarde.');
  if(error)return {message:studioError(error)};
 }
 return {};
}

/** Apply one validated editor to the working design, independently of controller persistence. */
function applyDesignEditor(){
 const {kind,item,isNew,placement}=editor;
 if(placement&&!placementCurrent(placement)){
  toast(studioT('De pagina is gewijzigd. Open de pagina opnieuw.'));
  return false;
 }
 const invalid=$(editor.inlineKey?'.compose-inline :is(input,textarea):invalid':'#modal :is(input,textarea):invalid');
 if(invalid?.validity?.valid===false){
  const field=invalid.closest('[data-free-object]');
  if(field)selectFreeField(Number(field.dataset.freeObject));
  invalid.closest('.button-gesture')?.setAttribute('open','');
  revealEditorSection(invalid);
  invalid.reportValidity();
  return false;
 }
 const error=designSettingsError(editor);
 if(error.message){
  if(editor.inlineKey){
   editor.validateSettings=true;
   refreshPanelErrors(true,error.message);
  }else if(error.module){
   const message=$('#module-settings-error');
   message.textContent=error.message;
   message.hidden=false;
   message.scrollIntoView({block:'nearest'});
  }else{
   if(error.mainButtons){editor.editMainButtons=true;editorRender();}
   toast(error.message);
  }
  return false;
 }
 if(kind==='screens'&&item.mainButtons)delete item.mainButtons.actionTemplates;
 if(kind==='modules')item.topLabels??=DisplayModel.topLabels(item);
 if(placement?.defaultButton)return saveDefaultButton(item);
 if(placement)rememberPanelChange(kind==='screens'?'screen':'button');
 if(kind==='screens'&&editor.objectCopies?.length){
  try{ScreenObjects.commit(state,editor);}
  catch(error){toast(studioError(error.message));return false;}
 }
 const globalsChanged=kind==='screens'&&DisplayModel.saveScreen(state,item);
 if(kind!=='screens'){
  if(isNew)state[kind].push(item);
  else state[kind][state[kind].findIndex(x=>x.id===item.id)]=item;
 }
 if(isNew&&placement)attachPanelPart(placement,item.id);
 for(const p of state.panels){
  if(globalsChanged||p.pages.some(pg=>panelUsesDesign(pg,kind,item.id)))p.dirty=true;
 }
 return true;
}

function closeModal(){
 if(editor?.cancelTemplateButton)return editor.cancelTemplateButton();
 if(editor?.inlineKey){$('#modal').close();return;}
 if(editor && (editor.objectCopies?.length || JSON.stringify(editor.item)!==editor.original)){if(!$('#discard-confirm'))$('#modal .modalbody').insertAdjacentHTML('afterbegin',("<div class=\"sim-banner discard-confirm\" id=\"discard-confirm\" role=\"alert\"><strong>" + studioT("Wijzigingen nog niet bewaard") + "</strong><p>" + studioT("Wil je ze verwerpen en dit venster sluiten?") + "</p><div class=\"row\"><button data-action=\"keep-editing\">" + studioT("Verder bewerken") + "</button><button class=\"danger\" data-action=\"discard-editor\">" + studioT("Verwerpen en sluiten") + "</button></div></div>"));$('#discard-confirm').scrollIntoView({block:'nearest'});return}editor=null;$('#modal').close()}
function designPickerPreview(kind, design, interactive = false) {
 return kind==='screens'?screenHTML(design):modulePreview(design,interactive);
}
function defaultElements(x){return [{type:'text',text:x.title,x:6,y:8,size:18,color:'#adc5c5'},{type:'value',text:x.value+' '+x.unit,x:6,y:32,size:38,color:'#ffffff',source:x.type==='weather'?studioT("Weerstation · Buitentemperatuur"):studioT("Voorbeeldwaarde")},{type:'text',text:x.note,x:6,y:70,size:14,color:'#7be1b2'}]}
/** Open the selected main or button display in the library. */
function editDesign(id,kind,isNew=false,preset=null){
 prepareDesignDraft(id,kind,isNew,preset);
 editorRender();
}
/** Build the same draft for the library and panel before rendering the selected side. */
function prepareDesignDraft(id,kind,isNew=false,preset=null){const x=isNew?(kind==='screens'?{id:'s'+Date.now(),name:studioT("Nieuw hoofdscherm"),elements:[]}:{id:'m'+Date.now(),name:studioT("Nieuw knopscherm"),left:studioT("Linker knop"),right:studioT("Rechter knop"),topLabels:['',''],actions:['none','none'],buttonLayouts:[0,1].map(()=>({...ButtonFaces.newLayout(),textFit:DisplayModel.defaultTextFit('fixed')})),...preset}):structuredClone(state[kind].find(x=>x.id===id));if(kind==='screens'){x.elements=DisplayModel.editScreen(state,{...x,elements:x.elements||defaultElements(x)}).elements;}else {x.topLabels=DisplayModel.topLabels(x);delete x.top;}editor={kind,item:x,isNew,original:JSON.stringify(x),ledPreview:'auto'};if(preset&&x.actions[0]==='none'&&!ButtonFaces.isMeasurement(x,0))editor.moduleSide=1;selected=kind==='screens'?-1:0;}
function redrawEditorAt(focus) {
 const positions = ['#modal', '#modal .modalbody'].map(selector => ({
  selector, top: $(selector)?.scrollTop || 0, left: $(selector)?.scrollLeft || 0,
 }));
 editorRender();
 if (focus) {
  const target=$(focus);
  revealEditorSection(target?.matches('[data-free-field]')?
   $(`[data-free-object="${target.dataset.freeField}"]`):target);
  target?.focus({preventScroll:true});
 }
 for (const {selector, top, left} of positions) {
  const node = $(selector);
  if (node) { node.scrollTop = top; node.scrollLeft = left; }
 }
}

/** Render the current design in its panel or the library workspace. */
function editorRender() {
 if(editor.drawTemplateButton)return editor.drawTemplateButton();
 if(editor.inlineKey){render();return;}
 const {kind,item:x}=editor;
 if(kind==='screens'&&!x.elements)x.elements=defaultElements(x);
 const save=`<button class="primary" data-action="save-design">${studioT("Opslaan")}</button>`;
 const cancel=`<button data-action="close">${studioT("Annuleren")}</button>`;
 const name = `<label class="field"><span>${studioT("Naam in de bibliotheek")}</span><input id="design-name" value="${esc(x.name)}" maxlength="50"></label>`;
 const screen = kind==='screens';
 const workspace=screen ? screenEditorWorkspace(x) : designEditorWorkspace(moduleEditorPreview(x),moduleEditor(x));
 modal(screen?studioT("Hoofdscherm ontwerpen"):studioT("Knopscherm ontwerpen"),'',workspace,save+cancel,{nameField:name});
}
function screenSelection() {
 return editor?.screenSelection ?? (selected<0 ? [] : [selected]);
}
/** A movable object selection always replaces the fixed background selection. */
function setScreenSelection(indices) {
 editor.backgroundSelected=false;
 if(selected!==indices.at(-1)){
  editor.objectGroup=null;
  for(const key of ['content','style','position'])if(editor.screenSections)delete editor.screenSections['object-'+key];
 }
 editor.screenSelection=indices;
 selected=indices.at(-1)??-1;
}
function screenSelectionFrameHTML(screen) {
 const indices=screenSelection();
 if(indices.length<2)return '';
 const bounds=DisplayModel.screenSelectionBounds(indices.map(index=>screen.elements[index]));
 const style=Object.entries(bounds).map(([name,value])=>`${name}:${value}`).join(';');
 const label=esc(studioT('⟦0⟧ onderdelen geselecteerd',{0:indices.length}));
 return `<div class="screen-selection-frame selected" data-screen-selection-frame role="group" aria-label="${label}" tabindex="-1" style="${style}">
  ${resizeHandlesHTML()}
 </div>`;
}
// Offer commands only for meaningful selections.
function alignmentTools(elements){
 const actions=[['left','Links'],['center','Horizontaal centreren'],['right','Rechts'],['top','Boven'],['middle','Verticaal centreren'],['bottom','Onder']];
 if(elements.every(e=>['text','value'].includes(e.type)&&!e.nativeMedia&&!e.rainChart&&!e.trendChart))actions.push(['baseline','Tekstbasislijn']);
 if(elements.length>=3)actions.push(['spaceX','Horizontaal verdelen'],['spaceY','Verticaal verdelen']);
 return `<fieldset class="alignment-tools"><legend>${studioT('Uitlijnen')}</legend>${actions.map(([key,label])=>
  `<button type="button" data-align-objects="${key}">${studioT(label)}</button>`).join('')}</fieldset>`;
}

// Name each object from its existing source or content without fetching device data.
function screenObjectInfo(element) {
 const type=element.type;
 if(type==='artwork')return {name:studioT(element.preference==='mqtt'?'MQTT-afbeelding':'Streammedia-afbeelding'),detail:studioT('Afbeelding')};
 const label=studioT(({text:'Tekst',value:'Waarde',icon:'Icoon',rectangle:'Rechthoek',circle:'Cirkel',image:'Afbeelding'})[type]||'Afbeelding');
 if(type==='value'){
  const capability=capabilityFor(element);
  const id=element.source?.split('|')[0];
  const device=catalog.devices.find(item=>item.id===id);
  const name=[device?.name,id===SystemValues.id&&capability?.title?studioT(capability.title):capability?.title].filter(Boolean).join(' · ');
  const value=capability&&!element.nativeMedia&&!element.trendChart&&!element.rainChart?screenTextContent(element,capability).text:'';
  return {name:name||label,detail:value||label};
 }
 const icon=type==='icon'&&IconLibrary.get(element.icon);
 const name=icon?iconDisplayName(icon):element.text;
 return {name:name||label,detail:name?label:''};
}

// Use the original element index even when layers overlap or some objects are hidden.
function screenObjectList(screen,free=false) {
 const active=new Set(free?[]:screenSelection());
 const rows=screen.elements.map((element,index)=>{
  if(!DisplayModel.visibleOn(element,screen.id))return '';
  const {name,detail}=screenObjectInfo(element);
  const glyph=screenAddGlyphs[element.type==='rectangle'?'shape':element.type]||screenAddGlyphs.image;
  const image=element.type==='icon'?iconImage(element.icon,'#12654e',20):'';
  const multiple=!free&&(editor.selectByTap||active.size>1);
  const action=free?'data-free-list-object':'data-action="screen-object"';
  return `<button type="button" ${action} data-value="${index}" ${multiple?'aria-pressed="'+active.has(index)+'"':''}>
   ${image?`<span aria-hidden="true">${image}</span>`:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph}</svg>`}
   <span>${esc(name)}</span><small>${esc(detail)}</small><span aria-hidden="true">${multiple?(active.has(index)?'☑':'☐'):'›'}</span>
  </button>`;
 }).filter(Boolean);
 if(screen.backgroundId||screen.background){
  const asset=free?BackgroundAssets.get(state,screen.backgroundId,'button'):mainBackgroundAsset(screen);
  if(asset)rows.push(backgroundObjectRow(asset,free?'data-free-background':'data-action="screen-background"',!free&&(editor.selectByTap||active.size>1)));
 }
 return `<div class="object-heading"><h3>${studioT('Objecten op dit scherm')}</h3><small>${rows.length}</small></div>
  ${rows.length?`<div class="object-list">${rows.join('')}</div>`:''}
  ${free?'':hiddenScreenElementsHTML(screen)}`;
}

// Return from either a selected object or the physical button settings.
function screenObjectsBack(){
 return `<button type="button" class="objects-back" data-action="screen-overview">← ${studioT('Alle objecten')}</button>`;
}

// Keep the list available while adding to a selection.
function screenSelectionProps(screen) {
 if(editor.backgroundSelected)return screenBackgroundProperties(screen);
 const count=screenSelection().length;
 if(count!==1||editor.selectByTap){
  const tools=count>1?alignmentTools(screenSelection().map(index=>screen.elements[index])):'';
  const status=count||editor.selectByTap?`<div class="object-selection"><span role="status">${studioT('⟦0⟧ onderdelen geselecteerd',{0:count})}</span>${screenObjectsBack()}</div>`:'';
  return (editor.inlineScreen&&!count&&!editor.selectByTap?screenOverviewTabs(false):'')+status+tools+screenObjectList(screen);
 }
 const element=screen.elements[selected];
 if(editor.inlineScreen)return elementProps(element);
 return screenObjectsBack()+`<h3 class="object-title">${esc(screenObjectInfo(element).name)}</h3>`+elementProps(element);
}
function selectInsertedScreenObjects(first) {
 const indices=Array.isArray(first)?first:editor.item.elements.slice(first).map((_,index)=>first+index);
 setScreenSelection(indices);
 editor.selectByTap=false;
 editor.editMainButtons=false;
 redrawEditorAt(indices.length>1?'[data-screen-selection-frame]':`[data-element="${selected}"]`);
}
function hasSelectedScreenObject(){
 return editor?.kind==='screens'&&!editor.editMainButtons&&screenSelection().length===1&&Boolean(editor.item.elements[selected]);
}
/** Open the active canvas list with the existing object overview command. */
function panelObjectListButton(command){
 const label=esc(studioT('Alle objecten'));
 return `<button type="button" class="object-overview" ${command} title="${label}" aria-label="${label}">
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" aria-hidden="true">
   <path d="M9 5h12M9 12h12M9 19h12"/><path stroke-width="3.5" d="M3.5 5h.01M3.5 12h.01M3.5 19h.01"/>
  </svg></button>`;
}
// Keep the accessible name and the picker title in sync.
function objectCopyLabel(count){
 return count>1?studioT('Dupliceren')+' ('+count+')':studioT('Object dupliceren');
}
// Both canvases use the same icon and native disabled state.
function objectCopyButton(count,command){
 const label=esc(objectCopyLabel(count));
 return `<button type="button" class="duplicate-screen-object" ${command} title="${label}" aria-label="${label}"${count?'':' disabled'}>
  <svg viewBox="0 0 28 28" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
   <path d="M13 8V2H2v15h6l2-2M5 6h5M5 10h1M15 13v-2h11v11l-4 4h-7v-5M22 26v-4h4"/>
   <path d="M9 10q4 8 12 8m-3-3 3 3-3 3" stroke-width="2.2"/>
  </svg></button>`;
}
// Count only editable objects, excluding the fixed background.
function screenObjectDuplicateButton(){
 return objectCopyButton(removableScreenSelection().length,'data-action="duplicate-screen-object"');
}
// A selection can only pass an unselected object in the same rendering layer.
function canMoveSelectionBack(screen,indices){
 const selectedIndices=new Set(indices);
 return indices.some(index=>{
  const previous=ScreenObjects.previousLayerIndex(screen,index);
  return previous>=0&&!selectedIndices.has(previous);
 });
}
// Move from back to front so adjacent objects follow each other without swapping places.
function moveSelectionBack(screen,indices){
 const occupied=new Set();
 const moved=new Map();
 for(const index of [...indices].sort((a,b)=>a-b)){
  const previous=ScreenObjects.previousLayerIndex(screen,index);
  const target=previous<0||occupied.has(previous)?index:ScreenObjects.moveBack(screen,index);
  occupied.add(target);
  moved.set(index,target);
 }
 return indices.map(index=>moved.get(index));
}
// Use the same accessible layer control for both canvases.
function layerBackButton(screen,indices,command){
 const label=esc(studioT('Object naar achteren')+(indices.length>1?' ('+indices.length+')':''));
 return `<button type="button" class="back-screen-object" ${command} title="${label}" aria-label="${label}"${canMoveSelectionBack(screen,indices)?'':' disabled'}>
  <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
   <path d="m3 8 9-6 9 6m-14 3-4 3 4 2.5m10-5.5 4 3-4 2.5M12 7v15m-4-3 4 3 4-3"/>
  </svg></button>`;
}
// Disable the command when no movable screen objects are selected.
function screenObjectBackButton(){
 return layerBackButton(editor.item,removableScreenSelection(),'data-action="back-screen-object"');
}
// Keep the selection and focus on the moved objects when no further step is possible.
function moveScreenObjectBack(){
 const indices=removableScreenSelection();
 if(!indices.length||!canMoveSelectionBack(editor.item,indices))return;
 const moved=moveSelectionBack(editor.item,indices);
 setScreenSelection(moved);
 const focus=moved.length>1?'[data-screen-selection-frame]':`[data-element="${selected}"]`;
 redrawEditorAt(canMoveSelectionBack(editor.item,moved)?'[data-action="back-screen-object"]':focus);
}
function removableScreenSelection(){
 if(editor?.kind!=='screens'||editor.editMainButtons)return [];
 return [...new Set(screenSelection().filter(index=>Number.isInteger(index)&&editor.item.elements[index]))];
}
function studioTrashIcon(){
 return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/></svg>';
}
/** Keep the library control contextual and use the panel footer for inline editing. */
function screenObjectRemoveButton(){
 if(editor?.inlineScreen)return '';
 if(editor?.backgroundSelected&&!editor.editMainButtons)return backgroundRemoveButton('data-action="remove-background"');
 const count=removableScreenSelection().length;
 return count?screenTrashButton(count):'';
}

/** Target the fixed background separately so its removal never changes the object array. */
function mainScreenTrashButton(){
 return editor.backgroundSelected?backgroundRemoveButton('data-action="remove-background"'):
  screenTrashButton(removableScreenSelection().length);
}

/** Use the same icon and accessible selection label in both editors. */
function screenTrashButton(count,command='data-action="remove-element"'){
 return studioTrashButton(count,command,studioT(count<=1?'Onderdeel verwijderen':'Geselecteerde onderdelen verwijderen'));
}

/** Render the shared trash control with a label that names the actual deletion target. */
function studioTrashButton(count,command,title){
 const label=esc(title);
 return `<button type="button" class="remove-screen-object screen-trash" ${command} ${count?'':'disabled'} title="${label}" aria-label="${label}">${studioTrashIcon()}</button>`;
}
/** Keep the same single-object commands mounted below either preview during selection changes. */
function screenLayerControls(){
 return `<span id="screen-object-duplicate-control">${screenObjectDuplicateButton()}${screenObjectBackButton()}</span>`;
}
/** Update commands that depend on the selection without replacing the canvas during a drag. */
function syncScreenObjectTools(){
 if(editor.inlineScreen){
  const trash=$('.compose-foot .screen-trash');
  if(trash)trash.outerHTML=mainScreenTrashButton();
  const toggle=$('.compose-foot .screen-multiselect-toggle');
  if(toggle){
   toggle.hidden=!screenSelection().length;
   if(toggle.hidden)editor.selectByTap=false;
   toggle.setAttribute('aria-pressed',String(!!editor.selectByTap));
  }
 }
 const duplicate=$('#screen-object-duplicate-control');
 const remove=$('#screen-object-remove-control');
 if(duplicate)duplicate.innerHTML=screenObjectDuplicateButton()+screenObjectBackButton();
 if(remove)remove.innerHTML=screenObjectRemoveButton();
}
function screenObjectError(e){return e?.type==='artwork'?artworkError({elements:[e]},'screens'):e?.type==='value'?(checkScreenIconValues(e)||checkStudioColorScale(e.colorScale)||(MqttModel.isMqtt(e.source)?MqttModel.check(MqttModel.decode(e.source)):e.source?'':'Selecteer een echte Homey-gegevensbron bij iedere waarde.')):'';}
function openScreenObjectDuplicate(){
 const count=removableScreenSelection().length;
 if(!count)return;
 let dialog=$('#object-duplicate-picker');
 if(!dialog){dialog=document.createElement('dialog');dialog.id='object-duplicate-picker';dialog.setAttribute('aria-labelledby','object-duplicate-title');document.body.append(dialog);}
 const screens=state.screens.filter(s=>s.id!==editor.item.id);
 dialog.innerHTML=`<div class="modalhead"><h2 id="object-duplicate-title">${esc(objectCopyLabel(count))}</h2><button type="button" class="quiet" data-action="cancel-duplicate-screen-object" aria-label="${studioT('Venster sluiten')}">✕</button></div><div class="modalbody"><label class="field"><span>${studioT('Dupliceren naar')}</span><select id="object-duplicate-target"><option value="${esc(editor.item.id)}">${studioT('Dit scherm')} · ${esc(editor.item.name)}</option>${screens.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><p${count>1?' hidden':''}>${studioT('De kopie is een zelfstandig object op het gekozen scherm. Kopieën worden bewaard met Opslaan.')}</p><p id="object-duplicate-error" role="alert" hidden></p></div><div class="modalfoot"><button type="button" data-action="cancel-duplicate-screen-object">${studioT('Annuleren')}</button><button type="button" class="primary" data-action="confirm-duplicate-screen-object">${studioT('Dupliceren')}</button></div>`;
 dialog.showModal();$('#object-duplicate-target').focus();
}
function screenObjectDuplicateError(error){const node=$('#object-duplicate-error');node.textContent=studioError(error);node.hidden=false;}
// Apply one offset to the group, reversing direction near the canvas edge.
function copyOffset(boxes,width,height,step){
 const shift=(start,room)=>room>=step||room>start?Math.max(0,Math.min(step,room)):-Math.max(0,Math.min(step,start));
 return {
  dx:shift(Math.min(...boxes.map(b=>b.x)),width-Math.max(...boxes.map(b=>b.x+b.width))),
  dy:shift(Math.min(...boxes.map(b=>b.y)),height-Math.max(...boxes.map(b=>b.y+b.height)))
 };
}
// Stage the entire selection so a capacity error never leaves a partial copy.
function confirmScreenObjectDuplicate(){
 const indices=removableScreenSelection().sort((a,b)=>a-b);
 if(!indices.length)return;
 const elements=editor.item.elements;
 for(const index of indices){
  const error=screenObjectError(elements[index]);
  if(error){screenObjectDuplicateError(error);return;}
 }
 const target=$('#object-duplicate-target').value;
 const draft={...editor,item:{...editor.item,elements:elements.slice()},objectCopies:[...(editor.objectCopies||[])]};
 let copies;
 try{copies=indices.map(index=>ScreenObjects.duplicate(state,draft,index,target));}
 catch(error){screenObjectDuplicateError(error.message);return;}
 if(target===editor.item.id){
  const added=draft.item.elements.slice(elements.length);
  if(added.length>1){
   const boxes=indices.map(i=>DisplayModel.screenRectangle(elements[i]));
   const {WIDTH,HEIGHT}=DisplayModel;
   const {dx,dy}=copyOffset(boxes,WIDTH,HEIGHT,12);
   added.forEach((copy,i)=>{
    copy.x=Number(((boxes[i].x+dx)*100/WIDTH).toFixed(4));
    copy.y=Number(((boxes[i].y+dy)*100/HEIGHT).toFixed(4));
   });
  }
  elements.push(...added);
  setScreenSelection(copies);
 }else editor.objectCopies=draft.objectCopies;
 $('#object-duplicate-picker').close();editor.editMainButtons=false;
 redrawEditorAt(copies.length>1?'[data-screen-selection-frame]':`[data-element="${selected}"]`);
}

function openDateTimeTemplates(){
 if(editor?.kind!=='screens')return;
 let dialog=$('#date-time-template-picker');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='date-time-template-picker';
  dialog.setAttribute('aria-labelledby','date-time-template-title');
  document.body.append(dialog);
 }
 const options=ScreenObjects.templates.map(template=>`
  <button type="button" class="date-time-template" data-action="insert-date-time-template" data-value="${template.id}">
   <span class="display-housing" aria-hidden="true">
    <span class="date-time-template-lcd firmware-display">${template.elements.map(element=>elementHTML(element)).join('')}</span>
    <span class="display-key"><span class="button-led-preview"></span></span>
    <span class="display-key display-key-right"><span class="button-led-preview"></span></span>
   </span>
   <span>${studioT(template.name)}</span>
  </button>`).join('');
 dialog.innerHTML=`<div class="modalhead"><div><h2 id="date-time-template-title">${studioT('Datum- en tijdsjablonen')}</h2>
  <p>${studioT('Kies een sjabloon om de losse objecten aan je hoofdscherm toe te voegen.')}</p></div>
  <button type="button" data-action="close-date-time-templates" aria-label="${studioT('Venster sluiten')}">✕</button></div>
  <div class="modalbody"><p class="date-time-template-error" role="alert" hidden></p><div class="date-time-template-grid">${options}</div></div>`;
 dialog.showModal();
}
function insertDateTimeTemplate(id){
 const first=editor.item.elements.length;
 let next;
 try {next=ScreenObjects.insertTemplate(editor,id);}
 catch(error){
  const message=$('#date-time-template-picker .date-time-template-error');
  message.textContent=studioError(error.message);
  message.hidden=false;
  message.scrollIntoView({block:'nearest'});
  return;
 }
 if(next===undefined)return;
 $('#date-time-template-picker').close();
 selectInsertedScreenObjects(first);
}

function addScreenElement(element){
 const first=editor.item.elements.length;
 if ((editor.item.backgroundId||editor.item.background) && editor.item.elements.filter(e=>!e.allScreens).length>=39) {
  toast(studioT('Maximaal 40 onderdelen per hoofdscherm.'));
  return;
 }
 fitAutoScreenTextBox(element);
 editor.item.elements.push(element);
 selectInsertedScreenObjects(first);
}

/** Delete the active background or the selected movable objects. */
function removeScreenElement(){
 if(editor.backgroundSelected)return removeScreenBackground();
 const indices=removableScreenSelection();
 if(!indices.length)return false;
 const screen=editor.item;
 for(const index of indices.sort((a,b)=>b-a))screen.elements.splice(index,1);
 if(editor.inlineScreen)editor.selectByTap=false;
 const previous=!editor.inlineScreen&&indices.length===1
  ? screen.elements.findLastIndex((element,index)=>index<indices[0]&&DisplayModel.visibleOn(element,screen.id))
  : -1;
 setScreenSelection(previous<0?[]:[previous]);
 redrawEditorAt(selected<0?':is(#modal[open],.compose-foot) .screen-add-menu > summary':`[data-element="${selected}"]`);
 return true;
}

function screenEditorButton(side, ring, keyClass) {
 const label=studioT(side?'Rechterknop':'Linkerknop');
 const pressed=editor.editMainButtons&&buttonActionSide()===side;
 const color=editor.editMainButtons
  ? ColorPalette.resolve(state,editor.item.mainButtons?.lights?.[side]?.frontColorId) : '';
 return `<button type="button" class="${keyClass}" data-action="screen-button-actions" data-value="${side}"
  aria-label="${esc(label)}" aria-pressed="${!!pressed}"${color?` style="--button-led-color:${esc(color)}"`:''}>${ring}</button>`;
}

function screenEditorPreview(screen) {
 const actions=editor.editMainButtons;
 if(actions)delete editor.mainButtonPreviewIndex;
 return `<div class="screen-editor-preview${actions?' is-editing-button-actions':''}">${screenHTML(screen,undefined,{editing:true,mapKey:screenEditorButton})}</div>`;
}

const screenAddGlyphs = {
 text:'<path d="M4 5h16M12 5v14m-4 0h8"/>',
 value:'<path d="M9 4 6 20M18 4l-3 16M4 9h17M3 15h17"/>',
 icon:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/>',
 shape:'<rect x="4" y="6" width="16" height="12" rx="2"/>',
 circle:'<circle cx="12" cy="12" r="8"/>',
 devices:'<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M10 6h4m-3 12h2M4 8v8m16-8v8"/>',
 date:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h3m4 0h3"/>',
 weather:'<path d="M5 10a5 5 0 0 1 9-4m-4-4v2M3 5l2 2M2 11h2m4 8a3.5 3.5 0 0 1 0-7 5 5 0 0 1 9 0 3.5 3.5 0 0 1 1 7z"/>',
 image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-5 4 5"/>',
 background:'<rect x="3" y="3" width="15" height="15" rx="2"/><path d="M21 7v12a2 2 0 0 1-2 2H7M3 14l5-4 4 4 3-3 3 3"/>',
 };
function screenAddButton(icon,label,attributes) {
 const glyph=screenAddGlyphs[icon]||icons[icon];
 return `<button type="button" ${attributes}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph}</svg><span>${studioT(label)}</span></button>`;
}

/** Show a plain plus in the panel footer and the existing text menu in the library. */
function screenAddMenu(items) {
 return studioAddMenu(items,studioT('Object toevoegen'),editor?.inlineKey);
}

/** Share the footer menu between object editing and empty panel keys. */
function studioAddMenu(items,title,compact){
 const label=esc(title);
 const icon='<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true"><path d="M12 4v16M4 12h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
 if(!items)return `<button type="button" class="object-plus" aria-label="${label}" title="${label}" disabled>${icon}</button>`;
 const trigger=compact?`<summary class="object-plus" aria-label="${label}" title="${label}">${icon}</summary>`:
  `<summary class="primary">${studioT('Toevoegen')}</summary>`;
 return `<details class="screen-add-menu">
  ${trigger}
  <div class="screen-add-options">${items}</div>
 </details>`;
}

/** Share the compact selection switch across both panel canvases. */
function panelSelectionToggle(action,pressed,hidden=false){
 const label=esc(studioT('Meerdere selecteren'));
 return `<button type="button" class="screen-multiselect-toggle" ${action} ${hidden?'hidden ':''}aria-pressed="${!!pressed}" aria-label="${label}" title="${label}">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
   <path d="M9 2h13v13M5.5 5.5h13v13"/>
   <rect x="2" y="9" width="13" height="13" rx="1.4"/>
   <path class="selection-check" d="m5.4 15.4 2.2 2.2 4.1-4.3"/>
  </svg></button>`;
}

function designEditorWorkspace(preview, properties) {
 return `<div class="screen-workspace">
  <div class="screen-workspace-canvas">${preview}</div>
  <div class="screen-workspace-properties">${properties}</div>
 </div>`;
}

/** Keep the same multi-selection mode in the panel footer and the library toolbar. */
function screenMultiSelectButton(){
 if(editor.inlineScreen)return panelSelectionToggle('data-action="screen-multiselect"',editor.selectByTap,!screenSelection().length);
 return `<button type="button" class="screen-multiselect-toggle" data-action="screen-multiselect"
     aria-pressed="${!!editor.selectByTap}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
     <path d="M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3M8 12l3 3 5-6"/>
    </svg><span>${studioT('Meerdere selecteren')}</span></button>`;
}

/** Shared object tools for panel and library editing. */
function screenObjectToolbar(screen) {
 const background=screen.backgroundId||screen.background;
 const menu=screenAddMenu(`
     ${screenAddButton('date','Datum- en tijdsjablonen','data-action="open-date-time-templates" aria-haspopup="dialog"')}
     ${screenAddButton('weather','Weersjablonen','data-action="open-weather-templates" aria-haspopup="dialog"')}
     ${screenAddButton('text','Tekst','data-action="add-element" data-value="text"')}
     ${screenAddButton('value','Waarde','data-open-value-layouts aria-haspopup="dialog"')}
     ${screenAddButton('icon','Icoon','data-action="pick-icon" data-value="new"')}
     ${screenAddButton('shape','Rechthoek','data-action="add-rectangle"')}
     ${screenAddButton('circle','Cirkel','data-action="add-circle"')}
     ${artworkMenu()}
     ${screenAddButton('image','SVG-afbeelding','data-action="upload-image"')}
     ${background?'':screenAddButton('background','Achtergrondafbeelding','data-action="upload-background"')}
   `);
 return editor.inlineScreen?menu:`<div class="object-toolbar">${menu}
   <div class="screen-editor-controls">${screenMultiSelectButton()}</div></div>`;
}

/** Keep all object controls beside the mounted display and reuse the normal draft. */
function inlineScreenFields(screen){
 return `<div class="compose-inline compose-screen">
  ${screenEditorFields(screen)}

 </div>`;
}

/** Arrange the same controls around the standalone library preview. */
function screenEditorWorkspace(screen) {
 const editingSide=editor.editMainButtons ? buttonActionSide() : -1;
 return designEditorWorkspace(`${screenObjectToolbar(screen)}
   ${editor.placement?panelEditorContext(screenEditorPreview(screen)):screenEditorPreview(screen)}
   <div class="screen-object-tools">
    ${screenLayerControls()}
    <span id="screen-object-remove-control">${screenObjectRemoveButton()}</span>
   </div>
   <div class="screen-side-links" role="group" aria-label="${studioT('Knop kiezen')}">
    ${[0,1].map(side=>`<button type="button" data-action="screen-button-actions" data-value="${side}" aria-pressed="${side===editingSide}">${studioT(side?'Rechterknop':'Linkerknop')}</button>`).join('')}
   </div>
  `,screenEditorFields(screen));
}

function screenEditorFields(screen) {
 if (editor.editMainButtons) return mainButtonFields();
 return `<div class="screen-editor-fields">
  <div class="editorprops">${screenSelectionProps(screen)}</div>
 </div>`;
}

/** Render named accordions for both object editors and standalone module settings. */
function screenEditorSections(group, fields, {openFirst=true,initialSection}={}) {
 const saved=editor?.screenSections?.[group];
 const preferred=saved===undefined?initialSection:saved;
 const active=preferred===null?undefined:fields.find(([id])=>id===preferred)?.[0]??(openFirst?fields[0]?.[0]:undefined);
 return `<div class="screen-editor-sections">${fields.map(([id,label,body,assignment,empty])=>
  `<details name="screen-editor-${group}" data-screen-section="${id}" ${active===id?'open':''}>
   <summary>${studioT(label)}${assignment===undefined?'':`<span class="module-assignment"${empty?' data-empty':''}>${esc(assignment)}</span>`}</summary><div class="screen-section-fields">${body}</div>
  </details>`).join('')}</div>`;
}

function revealEditorSection(target) {
 if(!target?.closest?.('#modal,.compose-inline'))return;
 const tab=target.closest('[data-default-section]');
 if(tab?.hidden)showDefaultButtonTab(tab.dataset.defaultSection);
 const objectPanel=target.closest('[data-object-group]');
 if(objectPanel?.hidden)showObjectGroup(objectPanel.dataset.objectGroup);
 const modulePanel=target.closest('[data-module-panel]');
 if(modulePanel?.hidden)selectModuleGroup(modulePanel.dataset.modulePanel);
 for(let section=target.closest('details:not(.screen-add-menu)');section;section=section.parentElement.closest('details:not(.screen-add-menu)')){
  section.open=true;
 }
}

document.addEventListener('toggle',event=>{
 const section=event.target;
 if(!editor||!section.matches?.('[data-screen-section]')||!section.isConnected)return;
 const group=section.name.slice('screen-editor-'.length);
 const sections=editor.screenSections??={};
 if(section.open)sections[group]=section.dataset.screenSection;
 else if(sections[group]===section.dataset.screenSection)sections[group]=null;
},true);

function hiddenScreenElementsHTML(screen) {
 const hidden=screen.elements.map((element,index)=>({element,index})).filter(({element})=>!DisplayModel.visibleOn(element,screen.id));
 if(!hidden.length)return '';
 return `<div class="hidden-screen-elements"><strong>${studioT("Verborgen op dit scherm")}</strong>${hidden.map(({element:e,index})=>`<button type="button" class="small" data-action="select-hidden-element" data-value="${index}" ${selected===index?'aria-pressed="true"':'aria-pressed="false"'}>${esc(e.text||capabilityFor(e)?.title||studioT(e.type==='icon'?'Icoon':e.type==='image'?'Afbeelding':'Waarde'))}</button>`).join('')}</div>`;
}
function selectedObjectHint() {
 return `<small class="selected-object-hint">(${studioT("geselecteerd object")})</small>`;
}

function editorSettingsCard(id, title, fields, {object=false}={}) {
 return `<section class="box editor-settings-card" aria-labelledby="${id}">
  <header class="boxtitle"><h3 id="${id}">${studioT(title)}${object ? " " + selectedObjectHint() : ""}</h3></header>
  <div class="editor-settings-body">${fields}</div>
 </section>`;
}

function objectSettingsCard(id, title, fields) {
 return editorSettingsCard(id,title,fields,{object:true});
}

function elementPageFields(e) {
 return `<div class="screen-visibility-row">
  <label class="toggleline"><input type="checkbox" data-prop="allScreens" ${e.allScreens?'checked':''}><span>${studioT("Op alle pagina’s zichtbaar")}</span></label>
  ${e.allScreens?`<label class="toggleline"><input type="checkbox" data-prop="hiddenOnScreen" ${!DisplayModel.visibleOn(e,editor.item.id)?'checked':''}><span>${studioT("Verbergen op de huidige pagina")}</span></label>`:''}
 </div>`;
}

function fontFamilyField(value, attributes) {
 return `<label class="field"><span>${studioT('Lettertype')}</span><select ${attributes}>${DisplayModel.FONT_FAMILIES.map(f=>`<option value="${f.id}" ${DisplayModel.fontFamily(value).id===f.id?'selected':''}>${esc(studioT(f.name))}</option>`).join('')}</select></label>`;
}
function elementFontField(e) {
 const exact=Number.isInteger(e.fontPixels);
 const automatic=e.fontPixels==='auto';
 const choice=automatic?'auto':exact?'pixels':DisplayModel.fontId(e);
 const presets=DisplayModel.FONTS.map(option=>
  `<option value="${option.id}" ${choice===option.id?'selected':''}>${esc(studioT(option.name))}</option>`).join('');
 return `<div class="text-font-row"><label class="field"><span>${studioT("Lettergrootte")}</span><div class="font-size-controls${exact?' exact':''}">${exact?`<input type="number" min="1" max="320" data-prop="fontPixels" required value="${e.fontPixels}">`:''}<select data-prop="fontSize">${presets}
   <option value="auto" ${automatic?'selected':''}>${studioT("Automatisch")}</option>
   <option value="pixels" ${exact?'selected':''}>px</option>
 </select></div></label>${fontFamilyField(e,'data-prop="fontFamily"')}</div>`;
}

function elementUnderlineColorField(e) {
 if(!e.underline)return '';
 return paletteColorField(studioT('Onderlijnkleur'),'data-prop="underlineColorId"',e.underlineColorId,
  studioT('Zelfde als de tekst'),ColorPalette.fieldColor(state,e));
}
function underlinePreviewColor(e) {
 return e.underline&&e.underlineColorId ? ColorPalette.resolve(state,e.underlineColorId) : '';
}
function elementUnderlineField(e) {
 return `<label class="toggleline"><input type="checkbox" data-prop="underline" ${e.underline?'checked':''}>${studioT("Onderlijn tonen")}</label>`;
}

const iconValueDrafts = new WeakMap();

function iconValueChoice(media, key) {
 return key === 'fallback' ? (media.fallback ??= {}) : media.options[Number(key)];
}

function iconValueDisplay(choice, key, fallbackColor) {
 const text = choice.mode === 'text';
 const hidden = choice.hidden === true;
 const icon = IconLibrary.get(choice.icon);
 const iconName = studioT(icon?.name || (choice.image || choice.imageId ? 'Bestaande afbeelding' : 'Icoon kiezen'));
 const tint = choice.colorId ? ColorPalette.resolve(state,choice.colorId) : choice.color;
 return `<label class="toggleline icon-value-hidden"><input type="checkbox" data-icon-value-hidden="${key}" ${hidden?'checked':''}>
  <span>${studioT("Niets tonen")}</span></label>
 ${hidden ? '' : `<label class="field"><span>${studioT("Weergave")}</span><select data-icon-value-mode="${key}">
  <option value="icon" ${text?'':'selected'}>${studioT('Icoon')}</option>
  <option value="text" ${text?'selected':''}>${studioT('Tekst')}</option>
 </select></label>
 ${text ? `<label class="field"><span>${studioT("Eigen tekst")}</span><input data-icon-value-text="${key}" maxlength="48"
  placeholder="${studioT("Leeg laat de bronwaarde zien")}" value="${esc(choice.text||'')}"></label>` :
  `<button type="button" class="icon-value-picker" data-action="pick-icon" data-value="value-media-${key}">
    ${icon ? iconImage(icon.id,tint || fallbackColor) : ''}<span>${esc(iconName)}</span>
  </button>
  ${icon && !IconLibrary.isMulticolor(icon.id) ? paletteColorField(studioT('Icoonkleur'),`data-icon-value-color="${key}"`,choice.colorId,
    studioT('Standaard'),fallbackColor) : ''}`}`}`;
}

function iconValueFields(element, capability) {
 const media=element.nativeMedia;
 const toggle=`<label class="toggleline"><input type="checkbox" data-icon-values ${media?'checked':''}>
  <span>${studioT("Speciale indeling gebruiken")}</span></label>`;
 if(!media)return toggle;
 if(media.meter)return `${toggle}<div class="icon-value-settings">
  ${[['min','Ondergrens'],['max','Bovengrens'],...(media.meter.style==='ruler'?[['marker','Volumemarkering']]:[])].map(([key,label])=>`<label class="field"><span>${studioT(label)}</span>
   <input type="number" step="any" required data-meter-limit="${key}" value="${media.meter[key]}"></label>`).join('')}
 </div>`;
 const current=DisplayModel.iconValueKey(media.weather?WeatherTemplates.condition(capability?.value):capability?.value);
 const color=ColorPalette.fieldColor(state,element,'iconColor',ColorPalette.fieldColor(state,element));
 const fixed=media.trend||media.sign;
 const keyField=(row,index)=>media.ranges
  ? index===0?`<span>${studioT('Laagste bereik')}</span>`:`<label class="field"><span>${studioT('Vanaf')}</span>
   <input type="number" step="any" required data-icon-range="${index}" value="${esc(row.min)}"></label>`
  : fixed?`<span>${studioT(({up:'Stijgend',down:'Dalend',flat:'Gelijk',negative:'Negatief',zero:'In balans',positive:'Positief'})[row.value])}</span>`
  : `<label class="field"><span>${studioT("Waarde")}</span><input required data-icon-value-row="${index}" maxlength="48" value="${esc(row.value)}"></label>`;
 return `${toggle}<div class="icon-value-settings">
  <p class="muted">${studioT(media.ranges?'Kies per waardebereik de weergave.':fixed?'Kies de weergave per toestand.':'Vul per regel de exacte tekst of code van de bron in en kies de weergave.')}</p>
  ${current ? `<p class="icon-value-current">${studioT("Actuele bronwaarde")} <strong>${esc(current)}</strong></p>` : ''}
  <div class="icon-value-rules">${media.options.map((row,index)=>`
   <div class="icon-value-rule">
    ${keyField(row,index)}
    ${!fixed&&(!media.ranges||index>0)?`<button type="button" class="small danger" data-action="remove-icon-value" data-value="${index}">${studioT("Verwijderen")}</button>`:''}
    ${iconValueDisplay(row,index,color)}
   </div>`).join('')}</div>
  ${fixed?'':`<button type="button" class="small" data-action="add-icon-value" ${media.options.length>=DisplayModel.MAX_ICON_VALUES?'disabled':''}>${studioT("Regel toevoegen")}</button>`}
  <div class="icon-value-rule icon-value-fallback"><strong>${studioT("Overige waarden")}</strong>${iconValueDisplay(media.fallback || {},'fallback',color)}</div>
 </div>`;
}

function addIconValue(media, capability) {
 if(media.ranges){
  const keys=new Set(media.options.map(row=>row.value));
  let key=1;
  while(keys.has(String(key)))key++;
  media.options.push({value:String(key),min:(media.options.at(-1)?.min??0)+1,icon:'info'});
  return;
 }
 const current=DisplayModel.iconValueKey(media.weather?WeatherTemplates.condition(capability?.value):capability?.value);
 media.options.push({value:media.options.some(row=>DisplayModel.iconValueKey(row.value)===current)?'':current});
}

function changeIconValueMode(input, element) {
 if(input.checked) {
  const saved=iconValueDrafts.get(element);
  if(!saved)return;
  element.nativeMedia=saved;
 }else{
  iconValueDrafts.set(element,element.nativeMedia);
  delete element.nativeMedia;
 }
 redrawEditorAt('[data-icon-values]');
}

function checkScreenIconValues(element) {
 return DisplayModel.checkIconValues(element.nativeMedia,choice=>choice &&
  (IconLibrary.get(choice.icon) || choice.image || choice.imageId));
}

const readingValueFormats = [['raw','Standaard'],['local-time','Datum en tijd (appinstellingen)'],['grid-power','Netafname / teruglevering (kW)']];

function readingValueFormatField(element, attributes) {
 return `<label class="field"><span>${studioT("Waardeweergave")}</span><select ${attributes}>
  ${/^weather-day-[0-4]-(short|long|relative)$/.test(element.valueFormat||'')?`<option value="${element.valueFormat}" selected>${studioT('Voorspellingsdag')}</option>`:''}
  ${readingValueFormats.map(([id,title])=>actionOption(id,studioT(title),element.valueFormat||'raw')).join('')}
 </select></label>`;
}

function readingRoundingField(rounding, attributes) {
 return `<label class="field"><span>${studioT("Afronding")}</span><select ${attributes}>
  ${actionOption('none',studioT("Niet afronden"),rounding===null?'none':'')}
  ${[0,1,2,3,4,5,6].map(n=>actionOption(String(n),studioT("⟦2⟧ decimalen",{2:n}),rounding===null?'':String(rounding??1))).join('')}
 </select></label>`;
}

function readingUnitFields(element, presetAttributes, inputAttributes, includeClock=true) {
 return `<label class="field"><span>${studioT("Eenheid kiezen of zelf invullen")}</span>
  <select ${presetAttributes} aria-label="${studioT("Eenheid kiezen")}">${unitOptions(element,false,includeClock)}</select>
  <input aria-label="${studioT("Eigen eenheid")}" placeholder="${studioT("Of typ een eigen eenheid")}" ${inputAttributes} value="${esc(element.unit||'')}" ${element.showUnit===false?'disabled':''}>
 </label>`;
}

// Keep source and unit in Content and omit Formatting when neither control applies.
function measurementSections(content,rounding,format){
 const sections=[['settings','Waarde-instellingen',content]];
 if(rounding||format)sections.push(['value-format','Waardeopmaak',rounding+format]);
 return sections;
}

/** Assemble the available fields for a display value or chart. */
function screenMeasurementFields(e) {
 const secondary=[...new Set([e.nativeMedia?.source,e.nativeMedia?.meter?.reference])]
  .filter(source=>source&&source!==e.source);
 const sources=valueSourceEditor('screen-value',e.source)+secondary.map(source=>{
  const badge=studioSourceBadges(source);
  return badge?`<div class="field">${badge}<small>${esc(studioSourceDescription(source))}</small></div>`:'';
 }).join('');
 if(e.rainChart||e.trendChart)return [
  ['settings','Waarde-instellingen',sources+`<p>${studioT(e.trendChart?'Toont maximaal 24 recente metingen. Vereist paneelfirmware 0.3.130 of nieuwer.':'De grafiek ververst automatisch via de gekozen buienbron. Vereist paneelfirmware 0.3.130 of nieuwer.')}</p>`],
  ['color','Kleur',designColorField('Kleur','data-prop="colorId"',e)]
 ];
 const capability = capabilityFor(e);
 if(!e.nativeMedia){
  const mqtt=MqttModel.isMqtt(e.source);
  const numeric=!mqtt||capability?.type==='number';
  const unit=numeric?readingUnitFields(e,'data-unit-preset','data-prop="unit"'):
   `<label class="field"><span>${studioT("Eenheid kiezen")}</span>
    <select data-unit-preset>${unitOptions(e,true)}</select></label>
    <p class="muted">${studioT("Eigen eenheden en afronding zijn beschikbaar voor numerieke MQTT-waarden.")}</p>`;
  const sections=measurementSections(sources+unit,
   numeric?readingRoundingField(e.rounding,'data-prop="rounding"'):'',
   mqtt?'':readingValueFormatField(e,'data-prop="valueFormat"'));
  sections.push(
   ['text','Tekstopmaak',elementFontField(e)+readingAlignmentField(e.textAlign||'left','data-prop="textAlign"')+elementUnderlineField(e)+(e.unitMode==='clock'?'':textFitFields(e,'screen'))],
   ['icon','Icoon',valueIconFields(e,true,{screen:true})],
   ['color','Kleur',colorScaleFields(e,capability,{includeIcon:false,screen:true})+elementUnderlineColorField(e)]
  );
  if(iconValueDrafts.has(e))sections.push(['value-media','Indeling',iconValueFields(e,capability)]);
  return sections;
 }
 const sections=[['settings','Waarde-instellingen',sources]];
 sections.push(['value-media','Indeling',iconValueFields(e,e.nativeMedia.source ? capabilityFor({source:e.nativeMedia.source}) : capability)]);
 if(!e.nativeMedia.meter)sections.push(['text','Tekstopmaak',elementFontField(e)]);
 const color=e.nativeMedia.meter ?
  (e.nativeMedia.meter.style==='bars'?colorScaleFields(e,capability,{includeIcon:false,percentage:true,screen:true}):designColorField('Kleur','data-prop="colorId"',e)) :
  designColorField('Icoonkleur','data-prop="iconColorId"',e,'iconColor');
 sections.push(['color','Kleur',color]);
 return sections;
}

function objectTextIconFields(object,target,field,{screen=false}={}) {
 const picker=`<button type="button" class="${screen?'primary':'small'}" data-action="pick-icon" data-value="${target}">
  ${studioT(object.textIcon?'Icoon wijzigen':'Icoon toevoegen')}
 </button>`;
 const active=object.textIcon ? `<div class="object-text-icon-choice">
  ${screen?picker:iconTile(object.textIcon,ColorPalette.fieldColor(state,object,'iconColor'),target)}
  <button type="button" class="${screen?'screen-trash':'small'}" data-action="remove-text-icon" data-value="${target}" aria-label="${esc(studioT("Icoon verwijderen"))}">${screen?studioTrashIcon():studioT("Icoon verwijderen")}</button>
 </div>
 ${designColorField('Icoonkleur',field('iconColorId'),object,'iconColor')}
 <label class="field"><span>${studioT("Positie van het icoon")}</span><select ${field('textIconPosition')}>
  ${actionOption('before',studioT('Vóór de tekst'),object.textIconPosition||'before')}
  ${actionOption('after',studioT('Achter de tekst'),object.textIconPosition||'before')}
 </select></label>` : picker;
 return screen?active:objectSettingsCard(`${target}-heading`,'Icoon',active);
}

function textIconTarget(target) {
 if(target==='text-icon'&&editor?.kind==='screens')return editor.item.elements[selected];
 if(target.startsWith('free-text-icon-')&&editor?.kind==='modules')
  return freeMeasurement(Number(target.slice('free-text-icon-'.length)));
}

function screenTextFields(e) {
 return textObjectSections(e,key=>`data-prop="${key}"`,{
  target:'text-icon',typography:elementFontField(e)+readingAlignmentField(e.textAlign||'left','data-prop="textAlign"')+elementUnderlineField(e)+textFitFields(e,'screen'),
  color:designColorField('Tekstkleur','data-prop="colorId"',e)
 });
}

function screenIconFields(e) {
 return iconObjectSections(e,key=>`data-prop="${key}"`,{target:'replace'});
}

function elementProps(e) {
 if(!e)return `<p>${studioT("Selecteer een onderdeel.")}</p>`;
 const type=e.type;
 if(type==='artwork')return artworkFields(e,false);
 const fields=type==='value'?screenMeasurementFields(e):type==='text'?screenTextFields(e):type==='icon'?screenIconFields(e):[];
 if(DisplayModel.isShape(e)){
  const cornerRadius=type==='rectangle'
   ? `<label class="field"><span>${studioT('Hoekradius (px)')}</span><input data-prop="radius" type="number" min="0" max="120" required value="${e.radius??0}"></label>` : '';
  fields.push(['shape',type==='circle'?'Cirkel':'Rechthoek',designColorField('Vulkleur','data-prop="colorId"',e,'color','#27343C')+cornerRadius]);
 }
 return objectPropertyTabs(e,fields);
}

/** Group the same property sections on the display and free button layouts. */
function objectPropertyTabs(e,fields,button=false){
 const content=fields.filter(([id])=>id==='settings'||id==='shape'||id==='image'||id==='icon'&&e.type==='icon');
 const style=fields.filter(field=>!content.includes(field));
 const position=[['position','Positie',screenPositionFields(e,button)]];
 if(!button)position.push(['visibility','Zichtbaarheid',elementPageFields(e)]);
 const groups=[['content','Eigenschappen',content],['style','Opmaak',style],['position','Positie',position]]
  .filter(([, ,items])=>items.length);
 return screenPropertyTabs(e,groups);
}

/** Render the available groups directly under the main display heading. */
function screenPropertyTabs(e,groups){
 const active=groups.some(([id])=>id===editor.objectGroup)?editor.objectGroup:groups[0][0];
 const heading=editor.inlineScreen?`<div class="object-heading"><h3 class="object-title">${esc(screenObjectInfo(e).name)}</h3>${screenObjectsBack()}</div>`:'';
 return `<div class="${editor.inlineScreen||editor.inlineKey&&!editor.drawTemplateButton?'compose-tabs':'module-groups'}" role="group" aria-label="${studioT('Eigenschappen')}">${groups.map(([id,label])=>
  `<button type="button" data-action="object-group" data-value="${id}" aria-pressed="${id===active}" aria-controls="object-${id}">${studioT(label)}</button>`).join('')}</div>
  ${heading}
  ${groups.map(([id,,items])=>`<div id="object-${id}" data-object-group="${id}" ${active===id?'':'hidden'}>${screenEditorSections('object-'+id,items)}</div>`).join('')}`;
}

// Keep coordinates current after dragging without rebuilding the other controls.
function syncPositionFields(element,button=false){
 for(const input of document.querySelectorAll(':is(#modal[open],.compose-screen,#module-settings) [data-position-axis]')){
  const {max,value}=objectAxis(element,input.dataset.positionAxis,button);
  input.max=max;
  input.value=value;
  input.closest('label').querySelector('output').textContent=input.value+' px';
 }
}

// Buttons store pixel positions while main displays store percentages.
function objectAxis(element,key,button){
 const x=key==='x';
 const limit=button?(x?160:80):(x?DisplayModel.WIDTH:DisplayModel.HEIGHT);
 const size=button?element:DisplayModel.elementSize(element);
 return {max:Math.max(0,limit-(x?size.width:size.height)),value:Math.round(button?element[key]:element[key]*limit/100)};
}

// Use the same pixel controls in both editors.
function screenPositionFields(element,button=false){
 const position=button?element:DisplayModel.normalize(element);
 return ['x','y'].map(key=>{
  const {value,max}=objectAxis(position,key,button);
  return `<label class="field"><span>${studioT(key==='x'?'Horizontaal':'Verticaal')} · <output>${value} px</output></span>
   <input type="range" min="0" max="${max}" value="${value}" data-position-axis="${key}"></label>`;
 }).join('');
}

// Switch groups in place so pending inputs, focus and layout selections survive.
function showObjectGroup(group){
 editor.objectGroup=group;
 for(const button of document.querySelectorAll(':is(#modal[open],.compose-screen,#module-settings) [data-action="object-group"]'))button.setAttribute('aria-pressed',String(button.dataset.value===group));
 for(const section of document.querySelectorAll(':is(#modal[open],.compose-screen,#module-settings) [data-object-group]'))section.hidden=section.dataset.objectGroup!==group;

}

async function selectScreenButton(button) {
 if(editor?.kind!=='screens'||!button.closest('#modal[open]'))return;
 const draft=editor,side=Number(button.dataset.value);
 draft.editMainButtons=!draft.editMainButtons||buttonActionSide()!==side;
 draft.mainButtonSide=side;
 const focus=button.matches('.display-key')?'.screen-editor-preview':'.screen-side-links';
 redrawEditorAt(`${focus} [data-action="screen-button-actions"][data-value="${side}"]`);
 if(!draft.editMainButtons||!catalog.selectiveLive||catalog.complete)return;

 // Open the side immediately. Loading devices and Flows must not queue clicks.
 const properties=$('#modal .screen-workspace-properties');
 const fields=properties.firstElementChild;
 if(await ensureEditorCatalogue()&&editor===draft&&draft.editMainButtons&&draft.mainButtonSide===side&&
    properties.isConnected&&properties.firstElementChild===fields&&!properties.contains(document.activeElement))
  properties.innerHTML=screenEditorFields(draft.item);
}

function options(arr,current){return arr.map(v=>`<option ${v===current?'selected':''}>${esc(v)}</option>`).join('')}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled||handleTemplateBackClick(e,b))return;const a=b.dataset.action,v=b.dataset.value;
 if(editor?.inlineKey&&b.closest('#app')&&(!b.closest('.compose-inspector')||b.closest('.compose-panel-options'))&&
    !a.startsWith('compose-')&&!b.closest('.compose-foot,.default-button-preview')){
  return leavePanelEditor(()=>{if(b.isConnected)b.click();else render();});
 }
 if(a==='library-help'){
  const current=document.querySelector('[data-studio-tip="panel-library-intro"]');
  if(current&&view==='library'){current.querySelector('button').focus();return;}
  if(view!=='library'||tab!=='pages'){infoGuide='';view='library';tab='pages';render();}
  const trigger=$('[data-action="library-help"]');
  if(!trigger)return;
  if(!document.querySelector('[data-studio-tip="panel-library-intro"]'))trigger.closest('.heading').insertAdjacentHTML('afterend',panelLibraryIntro(true));
  $('[data-action="dismiss-studio-tip"]')?.focus();
  return;
 }
 if(a==='dismiss-studio-tip'){
  const tip=b.closest('[data-studio-tip]');
  if(!tip)return;
  dismissStudioTip(tip.dataset.studioTip);
  const nextButton=$('[data-action="library-help"]');
  tip.remove();
  nextButton?.focus({preventScroll:true});
  return;
 }
 if(a==='open-quick-start'){
  view='info';
  openInfoGuide('quick-start');
  return;
 }
 if(a==='compose-select'&&panelDesign.mode==='edit'){
  const field=panelButtonField(Number(v),e);
  if(field!=null)return openPanelButtonObject(Number(v),field);
 }
 if(a.startsWith('compose-'))return panelDesignAction(b,a.slice(8),v);
 if(a==='open-panel')return openLocalDesignPanel(v);
 if(a==='incident-status-refresh'){void refreshIncidentGroupStatus();return;}
 if(a==='incident-sources'){openIncidentSources(v);return;}
 if(a==='add-artwork'){
  if(v==='mqtt')return addArtwork(v);
  if(window.desktopStudio&&!catalog.nativeHomeAssistant&&catalog.homey===false){
   const current=editor;
   b.disabled=true;
   try{catalog.localMedia=await window.desktopStudio.request('GET','/desktop/media-players');}
   finally{b.disabled=false;}
   if(current!==editor||!b.isConnected)return;
  }
  return openWithEditorCatalogue(b,()=>addArtwork(v));
 }
 if(a==='duplicate-artwork')return duplicateButtonArtwork(Number(v));
 if(a==='new-page-template'||a==='edit-page-template'){
  await ensureVisualExamples().catch(()=>{});
  if(b.isConnected)await openWithEditorCatalogue(b,()=>openPageTemplate(a==='edit-page-template'?v:undefined,{focusPrices:b.hasAttribute('data-focus-prices'),readyMade:a==='new-page-template'&&v==='pin'}));
  return;
 }
 if(a==='place-page-template'){
  if(state.pageTemplates?.some(template=>template.kind==='charger'))await openWithEditorCatalogue(b,openPageMapTemplatePicker);
  else openPageMapTemplatePicker();
  return;
 }
 if(a==='device-page-preview'){await navigateDevicePagePreview(v,b);return;}
 if(a==='delete-design'){showDesignDeletion(b.dataset.kind,v);return;}
 if(a==='confirm-delete-design'){deleteLibraryDesign(b.dataset.kind,v);return;}
 if(a==='screen-button-actions'&&editor?.placement)return leavePanelEditor(()=>inspectDesignKey(Number(v)));
 if(a==='screen-button-actions')return selectScreenButton(b);
 if(a==='object-group'){showObjectGroup(v);return;}
 if(a==='screen-background'){
  if(editor?.kind!=='screens'||!mainBackgroundAsset(editor.item))return;
  selectScreenBackground($('#canvas'));
  return;
 }
 if(a==='screen-overview'){
  const background=editor.backgroundSelected;
  editor.editMainButtons=false;
  editor.selectByTap=false;
  const index=selected;
  setScreenSelection([]);
  const hidden=index>=0&&!DisplayModel.visibleOn(editor.item.elements[index],editor.item.id);
  const overview=editor.inlineScreen?'.compose-screen .object-list button':'.object-toolbar summary';
  redrawEditorAt(background?'[data-action="screen-background"]':index<0?overview:`[data-action="${hidden?'select-hidden-element':'screen-object'}"][data-value="${index}"]`);
  return;
 }
 if(a==='screen-object'){
  const index=Number(v);
  if(editor.selectByTap||screenSelection().length>1||e.ctrlKey||e.metaKey){
   editor.selectByTap=true;
   $('.screen-multiselect-toggle').setAttribute('aria-pressed','true');
   toggleScreenSelection($('#canvas'),index);
   $(`[data-action="screen-object"][data-value="${index}"]`)?.focus({preventScroll:true});
  }else{
   setScreenSelection([index]);
   syncScreenCanvasSelection($('#canvas'));
   $('.objects-back')?.focus({preventScroll:!!editor.placement});
  }
  return;
 }
 if(a==='open-weather-templates'||(['edit-design','new-design'].includes(a)&&tab==='modules'))await ensureEditorCatalogue();
 if(await backupAction(a,v))return;if(await paletteAction(a,v))return;if(await configurationAction(a,v))return;switch(a){case'pick-icon':openIconPicker(v);break;case'close-icons':$('#icon-picker').close();break;case'choose-icon':chooseIcon(v);break;case'info-guide':await openInfoGuide(v);break;case'nav':infoGuide='';if(v==='library')tab='pages';if(v==='configuration')settingsOverview=compactSettings();view=v;render();if(['panels','configuration'].includes(v)){await refreshPanelMetadata();if(view===v)render();}break;case'close':closeModal();break;case'keep-editing':$('#discard-confirm')?.remove();break;case'discard-editor':{const inline=editor?.inlineKey;editor=null;$('#modal').close();if(inline&&!b.afterClose)render();await b.afterClose?.();}break;case'remove-page':askRemovePanelPage(v);break;case'confirm-remove':confirmRemovePanelPage(v);break;case'preview-nav':case'screen-nav':{
 navigateBrowserPreview(b,+v);
 break;
}case'simulate-button':await testPreviewButton(b);break;case'save-panel-draft':await savePanelDraft();break;case'prepare-panel-deploy':await preparePanelDeployment(panelId);break;
case'confirm-save':await publishSelectedPanel(b);break;
case'reset-panel':showPanelReplacementDialog(v,true);break;
case'confirm-panel-reset':{
 const mode=$('#panel-layout-source').value;
 if(mode==='empty'||mode==='default')await publishSelectedPanel(b,{id:v,resetMode:mode});
 break;
}
case'replace-panel-layout':showPanelReplacementDialog(v);break;
case'confirm-replace-panel-layout':{
 const copyFrom=$('#panel-layout-source').value;
 await publishSelectedPanel(b,{resetDefault:!copyFrom,copyFrom,id:v});
 break;
}
case'restore':modal(studioT('Restore previous design'),panel().name,`<p>${studioT('Restore the last replaced design on this panel.')}</p>`,
  `<button data-action="close">${studioT('Cancel')}</button><button class="primary" data-action="confirm-restore">${studioT('Restore')}</button>`);break;
case'confirm-restore':b.disabled=true;try{await api('POST','/studio/restore',{panelId});$('#modal').close();toast(studioT("Previous design restored."))}catch(e){b.disabled=false;toast(e.message)}break;
case'remove-text-icon':{
 const object=textIconTarget(v);
 if(object?.type==='text'){
  delete object.textIcon;
  if(editor.kind==='screens')fitAutoScreenTextBox(object);
  redrawEditorAt(`[data-value="${v}"]`);
 }
 break;
}case'add-icon-value':{
 const el=editor.item.elements[selected],media=el.nativeMedia;
 if(media.options.length<DisplayModel.MAX_ICON_VALUES)addIconValue(media,capabilityFor({source:media.source||el.source}));
 redrawEditorAt(`[data-icon-value-row="${media.options.length-1}"]`);
 break;
}case'remove-icon-value':{
 editor.item.elements[selected].nativeMedia.options.splice(Number(v),1);
 redrawEditorAt('[data-action="add-icon-value"]');
 break;
}case'open-weather-templates':openWeatherTemplates();break;case'close-weather-templates':$('#weather-template-picker').close();break;case'insert-weather-template':insertWeatherTemplate(v);break;case'open-date-time-templates':openDateTimeTemplates();break;case'close-date-time-templates':$('#date-time-template-picker').close();break;case'insert-date-time-template':insertDateTimeTemplate(v);break;case'duplicate-screen-object':openScreenObjectDuplicate();break;case'back-screen-object':moveScreenObjectBack();break;case'cancel-duplicate-screen-object':$('#object-duplicate-picker').close();break;case'confirm-duplicate-screen-object':confirmScreenObjectDuplicate();break;case'select-hidden-element':editor.selectByTap=false;setScreenSelection([Number(v)]);editor.objectGroup='position';(editor.screenSections??={})['object-position']='visibility';redrawEditorAt('.objects-back');break;case'tab':selectLibraryTab(v);break;case'new-design':if(tab==='modules'&&catalog.homey)openNewModuleChoice();else editDesign(null,tab,true);break;case'edit-design':editDesign(v,tab);break;case'duplicate-design':{let x=structuredClone(state[tab].find(x=>x.id===v));x.id='d'+Date.now();x.name+=' '+studioT('(kopie)');state[tab].push(x);duplicateLibraryGroupMember(tab,v,x.id);persist();render();toast(studioT("Kopie toegevoegd aan de bibliotheek."));break}case'screen-multiselect':if(!editor)return;editor.selectByTap=!editor.selectByTap;editor.editMainButtons=false;if(!editor.selectByTap&&screenSelection().length>1)setScreenSelection(editor.inlineScreen?[screenSelection().at(-1)]:[]);redrawEditorAt('.screen-multiselect-toggle');break;case'add-rectangle':addScreenElement({type:'rectangle',x:10,y:30,width:38,boxHeight:46,radius:6,color:'#27343C'});break;case'add-circle':addScreenElement({type:'circle',x:10,y:30,width:20,color:'#27343C'});break;case'add-element':{
 const draft=editor;
 const fontFamily='roboto';
 if(document.fonts){
  const font=DisplayModel.fontFamily({fontFamily});
  try{await document.fonts.load(`600 16px "${font.family}"`);}catch{}
 }
 if(editor===draft)addScreenElement({type:v,textFit:DisplayModel.defaultTextFit('fixed'),boxHeight:52,text:studioT("Nieuwe tekst"),
  x:10,y:45,fontSize:1,fontPixels:'auto',fontFamily,width:45,align:1,showUnit:true,source:'',action:studioT("Geen actie")});
 break;
}case'remove-element':removeScreenElement();break;case'upload-image':openBackgroundPicker('image');break;
case'upload-background':openBackgroundPicker('main');break;
case'remove-background':removeScreenBackground();break;case'save-design':{const savedPanel=panelId,savedPage=pageId;
if(!applyDesignEditor())break;
editor=null;persist();$('#modal').close();render();
if(view==='config')break;
try{
 await queueSave();
 toast(studioT("Ontwerp bewaard in de gedeelde bibliotheek."));
 if(b.afterClose&&view==='config'&&!editor&&panelId===savedPanel&&pageId===savedPage)await b.afterClose();
}catch{break; /* The save reports the error. */}break}case'new-panel':modal(studioT("Een fysiek paneel koppelen"),studioT("Koppel elk paneel één keer aan Button+ Studio."),("<p>" + studioT("Open in Homey") + " <strong>" + studioT("Apparaten → Toevoegen → Button+ Studio → Button+ panel") + "</strong>. Open de MQTT-koppelmodus op het paneel en voer het lokale IP-adres in.</p>"),("<button data-action=\"close\">" + studioT("Sluiten") + "</button><button class=\"primary\" data-action=\"refresh\">" + studioT("Panelen vernieuwen") + "</button>"));break;
case'refresh':$('#modal').close();await boot();break;}});
function navigatePanelPage(direction) {
 const pages = panel().pages;
 const current = pages.indexOf(page());
 for (let offset = 1; offset <= pages.length; offset++) {
  const target = pages[(current + direction * offset + pages.length) % pages.length];
  if (target.enabled&&!DevicePages.isSwitch(state,target)) {
   navigatePreviewTo(panel(), target.id, false);
   return;
  }
 }
}
function selectPage(id, fromPreview = false) {
 if(!fromPreview&&typeof panelDesign!=='undefined'&&panelDesign.mode==='add')panelDesign={mode:'edit',slot:-1};
 if (!fromPreview && pageId!==id) {
  resetPreviewHistory(panel(),false);
 }
 if(fromPreview&&pageId!==id&&typeof panelDesign!=='undefined'&&panelDesign.mode==='edit')panelDesign={mode:'edit',slot:-1};
 pageId=id;
 render();
}
// Apply the same coordinates to the draft and the canvas without rebuilding the active slider.
function updateObjectPosition(input){
 const axis=input.dataset?.positionAxis;
 if(!['x','y'].includes(axis))return;
 const free=input.closest?.('[data-free-object]');
 if(free?.dataset?.freeObject!==undefined){
  const index=Number(free.dataset.freeObject);
  const object=freeMeasurement(index);
  if(!object)return;
  object[axis]=input.valueAsNumber;
  input.closest('label').querySelector('output').textContent=input.value+' px';
  const node=$(`[data-free-field="${index}"]`);
  if(node)node.setAttribute('style',freeFieldStyle(object));
  return;
 }
 if(!hasSelectedScreenObject())return;
 const element=editor.item.elements[selected];
 const limit=axis==='x'?DisplayModel.WIDTH:DisplayModel.HEIGHT;
 if(element.align&&element.align!==1)Object.assign(element,DisplayModel.normalize(element));
 element[axis]=Number((input.valueAsNumber*100/limit).toFixed(4));
 input.closest('label').querySelector('output').textContent=input.value+' px';
 const node=$(`#canvas [data-element="${selected}"]`);
 if(node)moveScreenElement(node,element);
}

document.addEventListener('input',e=>{let t=e.target;
 if(t.dataset?.positionAxis)return updateObjectPosition(t);
 if(editor?.kind==='screens'&&t.matches('[data-icon-range],[data-meter-limit]')){
  const element=editor.item.elements[selected],media=element.nativeMedia;
  if(t.matches('[data-icon-range]'))media.options[Number(t.dataset.iconRange)].min=t.valueAsNumber;
  else media.meter[t.dataset.meterLimit]=t.valueAsNumber;
  const node=$(`[data-element="${selected}"]`);
  if(node)node.outerHTML=elementHTML(element,selected);
  return;
 }
 if(t.id==='icon-search'||t.id==='icon-category'){renderIconGrid();return}if(editor?.kind==='screens'&&t.matches('[data-icon-values],[data-icon-value-row],[data-icon-value-mode],[data-icon-value-hidden],[data-icon-value-color],[data-icon-value-text]')){
 const element=editor.item.elements[selected];
 if(t.matches('[data-icon-values]')) changeIconValueMode(t,element);
 else {
  const media=element.nativeMedia;
  const fields={iconValueRow:'value',iconValueMode:'mode',iconValueHidden:'hidden',iconValueColor:'colorId',iconValueText:'text'};
  const [dataset, field]=Object.entries(fields).find(([key])=>t.dataset[key]!==undefined);
  const key=t.dataset[dataset];
  const choice=iconValueChoice(media,key);
  if (field==='colorId' && !t.value) {delete choice.colorId;delete choice.color;}
  else choice[field]=field==='hidden' ? t.checked : t.value;
  if (field==='hidden' || field==='mode') {redrawEditorAt(`[data-icon-value-${field}="${key}"]`);return;}
  if (field==='colorId') {
   redrawEditorAt(`.palette-select:has([data-icon-value-color="${key}"]) [data-palette-open]`);
   return;
  }
  const node=$(`[data-element="${selected}"]`);
  if(node)node.outerHTML=elementHTML(element,selected);
 }
 return;
}if(t.matches('[data-unit-preset]')&&editor){updateUnitSelection(t.value,editor.item.elements[selected]);return}if(t.id==='design-name'&&editor)editor.item.name=t.value;if(t.dataset.prop&&editor){const el=editor.item.elements[selected],key=t.dataset.prop;
 if(key==='text'){
  applyTextBreak(t,el,'screen');
  const title=$('.object-title');
  if(title)title.textContent=t.value||studioT('Tekst');
 }
 if(key==='hiddenOnScreen')DisplayModel.setHiddenOn(el,editor.item.id,t.checked);
 else if(key==='underline'){
  el.underline=t.checked;
  redrawEditorAt('[data-prop="underline"]');return;
 }
 else if(key==='underlineColorId'&&!t.value)delete el.underlineColorId;
 else if(key==='allScreens')el[key]=t.checked;
 else if(key==='fontFamily'){el.fontFamily=t.value;fitAutoScreenTextBox(el);redrawEditorAt('[data-prop="fontFamily"]');return;}
 else if(key==='fontSize'){
  if(t.value==='auto'){el.fontPixels='auto';el.fontFamily??='roboto';}
  else if (t.value==='pixels') el.fontPixels=DisplayModel.font(el).value;
  else {el.fontSize=Number(t.value);delete el.fontPixels;}
  if(el.fontPixels==='auto')fitAutoScreenTextBox(el);
  else fitScreenTextBox(el);
  redrawEditorAt('[data-prop="fontSize"]');return;
 }
 else if(['fontPixels','fontBoxHeight','boxHeight','radius'].includes(key)){
  const number=t.valueAsNumber;
  if(!Number.isInteger(number)||number<Number(t.min)||number>Number(t.max))return;
  el[key]=number;
  if(key==='fontPixels'&&fitScreenTextBox(el))syncScreenResizeInputs(el);
 }
 else if(['width','x','y'].includes(key))el[key]=Number(t.value);
 else if(key==='rounding')el[key]=t.value==='none'?null:Number(t.value);
 else el[key]=t.value;
 if(key==='allScreens'&&!el.allScreens)delete el.hiddenOnScreens;
 if(['allScreens','hiddenOnScreen'].includes(key)){
  redrawEditorAt(`[data-prop="${key}"]`);return
 }
 if(['text','unit','rounding','valueFormat','valueIconPosition','textIconPosition'].includes(key)&&fitAutoScreenTextBox(el))syncPositionFields(el);
 if(key==='unit'){const choices=$('[data-unit-preset]');if(choices)choices.value=unitSelection(el)}
 const node=$(`[data-element="${selected}"]`);if(node)node.outerHTML=elementHTML(el,selected);
 }});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.matches?.('[data-compose-title],[data-compose-start-page],[data-compose-pin],[data-compose-pin-template],[data-compose-filter],[data-compose-module],[data-compose-page],[data-compose-link],[data-compose-design],[data-compose-gesture],[data-compose-bars]'))return panelDesignChange(t);
 if(t.hasAttribute('data-quick-start-edition')){
  desktopQuickStartEdition=t.value;
  render();
  $('[data-quick-start-edition]')?.focus({preventScroll:true});
 }
 if(t.id==='panel-color'){panel().mainColorId=t.value;mark();render()}});
// Read the first rendered line once per gesture, including stacked icons.
function textBaselineOffset(node,element,height){
 if(!['text','value'].includes(element.type)||element.nativeMedia||element.rainChart||element.trendChart)return null;
 const svg=node.querySelector('.panel-text-preview');
 const line=svg?.querySelector('tspan')||svg?.querySelector('.display-text');
 if(!line?.hasAttribute('y'))return null;
 const above=element.valueIcon&&element.valueIconPosition==='above'?height-svg.viewBox.baseVal.height:0;
 return above+Number(line.getAttribute('y'));
}

// Convert both editors to panel pixels without storing temporary selection data.
function alignmentBox(node,element,button){
 const size=button?element:DisplayModel.elementSize(element);
 const origin=button?element:DisplayModel.normalize(element);
 const x=button?origin.x:Math.round(origin.x*DisplayModel.WIDTH/100);
 const y=button?origin.y:Math.round(origin.y*DisplayModel.HEIGHT/100);
 return {x,y,width:size.width,height:size.height,baseline:textBaselineOffset(node,element,size.height)};
}

// Distribute across the full display. Other alignment actions use the selection bounds.
function alignedPositions(boxes,action,width,height){
 if(boxes.length<2)return null;
 const horizontal=['left','center','right','spaceX'].includes(action);
 const axis=horizontal?'x':'y',size=horizontal?'width':'height',limit=horizontal?width:height;
 const positions=[];
 if(action==='spaceX'||action==='spaceY'){
  if(boxes.length<3)return null;
  const occupied=boxes.reduce((sum,box)=>sum+box[size],0);
  const crowded=occupied>limit;
  // Compare crowded objects by their position within their own range of travel.
  // This keeps differently sized objects at the same rank on a second click.
  const order=boxes.map((box,index)=>({
   index,extent:box[size],offset:crowded?box[axis]/Math.max(1,limit-box[size]):box[axis],
  })).sort((a,b)=>a.offset-b.offset);
  let used=0;
  for(const [rank,{index,extent}] of order.entries()){
   const fraction=rank/(order.length-1);
   positions[index]=Math.round(crowded
    ? (limit-extent)*fraction
    : used+(limit-occupied)*fraction);
   used+=extent;
  }
 }else if(action==='baseline'){
  if(boxes.some(box=>box.baseline===null))return null;
  const low=Math.max(...boxes.map(box=>box.baseline));
  const high=Math.min(...boxes.map(box=>height-box.height+box.baseline));
  if(low>high)return null;
  const target=Math.max(low,Math.min(high,boxes[0].y+boxes[0].baseline));
  for(const box of boxes)positions.push(target-box.baseline);
 }else{
  const start=Math.min(...boxes.map(box=>box[axis]));
  const end=Math.max(...boxes.map(box=>box[axis]+box[size]));
  const factor={left:0,top:0,center:0.5,middle:0.5,right:1,bottom:1}[action];
  if(!Number.isFinite(factor))return null;
  for(const box of boxes)positions.push(Math.round(start+(end-start-box[size])*factor));
 }
 if(positions.some((value,i)=>!Number.isFinite(value)||value<0||value+boxes[i][size]>limit))return null;
 return positions.map(value=>({[axis]:value}));
}

// Resolve baseline magnets before the ordinary edge guides can hold a nearby line.
function baselineMagnet(box,others,height,button){
 if(box.baseline===null)return null;
 const targets=others.filter(other=>other.baseline!==null).map(other=>other.y+other.baseline)
  .filter(y=>y>=box.baseline&&y-box.baseline+box.height<=height);
 if(!targets.length)return null;
 let held=null;
 return (result,dy,viewport,guide)=>{
  const raw=box.y+box.baseline+dy*height/viewport.height;
  const distance=y=>Math.abs(raw-y)*viewport.height/height;
  if(held!==null&&distance(held)>10)held=null;
  if(held===null){
   for(const y of targets)if(distance(y)<(held===null?5:distance(held)))held=y;
  }
  guide.classList.toggle('text-baseline',held!==null);
  if(held===null)return;
  result.guideY=held*100/height;
  const y=held-box.baseline;
  if(button)result.geometry.y=y;
  else result.changes[0].y=Number((y*100/height).toFixed(4));
 };
}

// Collect only visible neighbours on the active canvas, outside the pointer-move loop.
function dragBaseline(canvas,node,element,button,guide){
 const height=button?80:DisplayModel.HEIGHT;
 const box=alignmentBox(node,element,button);
 if(box.baseline===null)return null;
 const items=button?activeFreeButtonLayout(editor.item,editor.moduleSide??0).objects:editor.item.elements;
 const others=Array.from(canvas.querySelectorAll(button?'[data-free-field]':'[data-element]'))
  .filter(other=>other!==node).map(other=>alignmentBox(other,items[Number(button?other.dataset.freeField:other.dataset.element)],button));
 return baselineMagnet(box,others,height,button);
}

// Reuse the normal editor updates so alignment remains a cancellable draft operation.
document.addEventListener('click',event=>{
 const command=event.target.closest('[data-align-objects]');
 if(!command||!editor)return;
 const button=editor.kind==='modules';
 const canvas=$(button?'[data-free-canvas]':'#canvas');
 if(!canvas)return;
 const members=button?freeAlignmentMembers(canvas):screenGestureMembers(canvas);
 if(members.length<2)return;
 const boxes=members.map(({node,element})=>alignmentBox(node,element,button));
 const width=button?160:DisplayModel.WIDTH,height=button?80:DisplayModel.HEIGHT;
 const changes=alignedPositions(boxes,command.dataset.alignObjects,width,height);
 if(!changes)return toast(studioT('Deze uitlijning past niet. Controleer de selectie en de beschikbare ruimte.'));
 if(button){
  members.forEach(({node,element},i)=>{
   Object.assign(element,changes[i]);
   node.setAttribute('style',freeFieldStyle(element));
  });
  refreshButtonLayoutPreview();
 }else{
  const percentages=changes.map(change=>'x' in change?{x:Number((change.x*100/width).toFixed(4))}:{y:Number((change.y*100/height).toFixed(4))});
  applyScreenGesture(canvas,members,percentages,false);
 }
});

function screenDragGuidesHTML() {
 return '<span class="screen-drag-guides" aria-hidden="true"><span data-screen-guide="x" hidden></span><span data-screen-guide="y" hidden></span></span>';
}
function showScreenGuide(guide,position) {
 guide.hidden=position===null;
 if(!guide.hidden)guide.style.setProperty('--guide-position',`${position}%`);
}
function updateScreenResizePreview(node,element,index) {
 const template=document.createElement('template');
 template.innerHTML=elementHTML(element,index,false);
 const preview=template.content.firstElementChild;
 const handle=node.querySelector('[data-resize-corner]');
 for(const child of [...node.childNodes]){
  if(child.nodeType!==1 || !child.matches('[data-resize-corner]'))child.remove();
 }
 for(const {name,value} of preview.attributes)node.setAttribute(name,value);
 if(handle)handle.before(...preview.childNodes);
 else node.append(...preview.childNodes);
}
function fitScreenTextBox(element) {
 const size=screenTextFitSize(element);
 if(!size)return false;
 Object.assign(element,DisplayModel.fitScreenBox(element,size));
 return true;
}

function syncScreenCanvasSelection(canvas) {
 canvas.toggleAttribute('data-background-selected',!!editor.backgroundSelected);
 const indices=screenSelection();
 for(const node of canvas.querySelectorAll('[data-element]')){
  const active=indices.includes(Number(node.dataset.element));
  node.classList.toggle('selected',active);
  node.querySelectorAll('[data-resize-corner]').forEach(handle=>handle.remove());
  if(active&&indices.length===1)node.insertAdjacentHTML('beforeend',resizeHandlesHTML());
 }
 canvas.querySelector('[data-screen-selection-frame]')?.remove();
 canvas.insertAdjacentHTML('beforeend',screenSelectionFrameHTML(editor.item));
 syncScreenObjectTools();
 $('.editorprops').innerHTML=screenSelectionProps(editor.item);
}
function updateScreenSelectionFrame(canvas, elements) {
 const frame=canvas.querySelector('[data-screen-selection-frame]');
 if(frame)Object.assign(frame.style,DisplayModel.screenSelectionBounds(elements));
}
function toggleScreenSelection(canvas,index) {
 const indices=screenSelection().filter(i=>DisplayModel.visibleOn(editor.item.elements[i],editor.item.id));
 setScreenSelection(indices.includes(index)?indices.filter(i=>i!==index):[...indices,index]);
 syncScreenCanvasSelection(canvas);
}
function screenGestureMembers(canvas) {
 return screenSelection().map(index=>({
  index,
  node:canvas.querySelector(`[data-element="${index}"]`),
  element:editor.item.elements[index],
 })).filter(member=>member.node);
}
function screenGestureTrack(members,corner,snap=true) {
 const indices=new Set(members.map(member=>member.index));
 const {elements,id}=editor.item;
 const neighbours=elements.filter((element,index)=>!indices.has(index)&&DisplayModel.visibleOn(element,id));
 const fitSize=corner&&snap&&members.length===1 ? screenTextFitSize(members[0].element) : null;
 return DisplayModel.screenSelectionGesture(members.map(member=>({...member.element})),neighbours,corner,snap,fitSize,screenAutoTextSize);
}
function applyScreenGesture(canvas,members,changes,resizing) {
 members.forEach(({element,node,index},i)=>{
  Object.assign(element,changes[i]);
  if(element.type==='artwork'&&members.length===1)syncArtworkGeometry(element,false);
  if(resizing)updateScreenResizePreview(node,element,index);
  else moveScreenElement(node,element);
 });
 updateScreenSelectionFrame(canvas,members.map(member=>member.element));
}
/** Resolve a drag target and the next click target before selection changes the stacking order. */
function objectPointerTarget(event,canvas,hit,selection,multiple){
 const handle=event.target.closest('[data-resize-corner]');
 if(!hit||handle||multiple||event.ctrlKey||event.metaKey||selection.length!==1)return {node:hit,handle};
 const layers=canvas.ownerDocument.elementsFromPoint(event.clientX,event.clientY);
 const hits=new Set(layers.map(target=>target.closest('[data-element],[data-free-field]')));
 // Both canvases emit objects in drawing order, independently of selection.
 const stack=Array.from(canvas.children).filter(node=>hits.has(node)).reverse();
 const depth=stack.findIndex(node=>Number(node.dataset.element??node.dataset.freeField)===selection[0]);
 if(depth<0)return {node:hit};
 const node=stack[depth];
 const corner=layers.find(target=>target.parentElement===node&&target.hasAttribute('data-resize-corner'));
 if(corner)return {node,handle:corner};
 // The fixed backdrop is always last and never gets a movable object index.
 if(depth===stack.length-1){
  const background=canvas.querySelector(':scope > .display-background, :scope > .free-canvas-background');
  if(background)return {node,background};
 }
 return {node,next:stack.length>1?stack[(depth+1)%stack.length]:null};
}

/** Open the same fixed background properties from the list or the canvas. */
function selectScreenBackground(canvas){
 setScreenSelection([]);
 editor.selectByTap=false;
 editor.backgroundSelected=true;
 syncScreenCanvasSelection(canvas);
 $('.objects-back')?.focus({preventScroll:true});
}

/** Only an uncancelled stationary release may advance a selection. */
function releasedObjectClick(down,up,moved){
 return !moved&&up.type==='pointerup'&&up.pointerId===down.pointerId&&
  Math.hypot(up.clientX-down.clientX,up.clientY-down.clientY)<4;
}
document.addEventListener('pointerdown',event=>{
 const menu=$(':is(#modal[open],.compose-foot) .screen-add-menu[open]');
 if(menu&&!menu.contains(event.target))menu.open=false;
});

document.addEventListener('click',event=>{
 const menu=$(':is(#modal[open],.compose-foot) .screen-add-menu[open]');
 if(!menu)return;
 const item=event.target.closest('.screen-add-options button');
 if(item||!menu.contains(event.target))menu.open=false;
 if(item)menu.querySelector('summary').focus({preventScroll:true});
});

document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 const menu=$(':is(#modal[open],.compose-foot) .screen-add-menu[open]');
 if(!menu)return;
 event.preventDefault();
 menu.open=false;
 menu.querySelector('summary').focus({preventScroll:true});
});

document.addEventListener('pointerdown',event=>{
 const canvas=event.target.closest('#canvas');
 if(!canvas||editor?.kind!=='screens'||event.button!==0||!event.isPrimary)return;
 const hit=event.target.closest('[data-element]');
 const {node,handle,next,background}=objectPointerTarget(event,canvas,hit,screenSelection(),editor.selectByTap||editor.editMainButtons);
 const corner=handle?.dataset.resizeCorner;
 const modifier=event.ctrlKey||event.metaKey;
 const index=node?Number(node.dataset.element):null;
 if(editor.editMainButtons){
  if(!node)return;
  editor.editMainButtons=false;
  canvas.closest('.screen-editor-preview').classList.remove('is-editing-button-actions');
  document.querySelectorAll('#modal [data-action="screen-button-actions"]').forEach(button=>button.setAttribute('aria-pressed','false'));
  $('.main-button-editor').outerHTML=screenEditorFields(editor.item);
 }
 const frame=canvas.querySelector('[data-screen-selection-frame]');
 const bounds=frame?.getBoundingClientRect();
 const insideFrame=bounds&&event.clientX>=bounds.left&&event.clientX<=bounds.right&&
  event.clientY>=bounds.top&&event.clientY<=bounds.bottom;
 const tapSelect=!handle&&!!node&&editor.selectByTap;
 if(!handle){
  if(node&&(modifier||(tapSelect&&!screenSelection().includes(index)))){
   event.preventDefault();
   toggleScreenSelection(canvas,index);
   node.focus({preventScroll:true});
   return;
  }
  if(!node&&(!insideFrame||modifier)){
   if(!modifier&&!editor.selectByTap&&canvas.querySelector(':scope > .display-background')){
    event.preventDefault();
    selectScreenBackground(canvas);
    return;
   }
   setScreenSelection([]);
   syncScreenCanvasSelection(canvas);
   return;
  }
  if(node&&!tapSelect&&!screenSelection().includes(index)){
   setScreenSelection([index]);
   syncScreenCanvasSelection(canvas);
  }
 }
 const members=screenGestureMembers(canvas);
 if(!members.length)return;
 const originals=members.map(member=>({...member.element}));
 const track=screenGestureTrack(members,corner);
 const viewport={width:canvas.clientWidth,height:canvas.clientHeight};
 const [guideX,guideY]=canvas.querySelectorAll('[data-screen-guide]');
 guideY.classList.remove('text-baseline');
 const magnet=!corner&&members.length===1?dragBaseline(canvas,members[0].node,members[0].element,false,guideY):null;
 const pointer=event.pointerId;
 event.preventDefault();
 (handle||node||frame).focus({preventScroll:true});
 canvas.setPointerCapture(pointer);
 let moved=false;
 canvas.onpointermove=move=>{
  if(move.pointerId!==pointer)return;
  const dx=move.clientX-event.clientX,dy=move.clientY-event.clientY;
  if(!moved&&(tapSelect?Math.hypot(dx,dy)<6:!dx&&!dy))return;
  moved=true;
  const result=track(dx,dy,viewport);
  magnet?.(result,dy,viewport,guideY);
  const {changes,guideX:x,guideY:y}=result;
  // Recalculate each frame from the original geometry, including when the pointer returns to it.
  if(corner){
   members.forEach(({element},i)=>{
    for(const key of ['x','y','width','boxHeight','fontBoxHeight','fontPixels']){
     if(key in originals[i])element[key]=originals[i][key];
     else delete element[key];
    }
   });
  }
  applyScreenGesture(canvas,members,changes,Boolean(corner));
  showScreenGuide(guideX,x);
  showScreenGuide(guideY,y);
 };
 const end=up=>{
  if(up.pointerId!==pointer)return;
  guideX.hidden=guideY.hidden=true;
  canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=null;
  if(moved&&members.length===1&&!editor.selectByTap){
   if(corner)$('.editorprops').innerHTML=screenSelectionProps(editor.item);
   else syncPositionFields(members[0].element);
  }
  if((next||background)&&releasedObjectClick(event,up,moved)){
   if(background)return selectScreenBackground(canvas);
   setScreenSelection([Number(next.dataset.element)]);
   syncScreenCanvasSelection(canvas);
   next.focus({preventScroll:true});
  }else if(!moved&&!corner&&node&&up.type==='pointerup'){
   if(tapSelect)toggleScreenSelection(canvas,index);
   else if(members.length>1){
    setScreenSelection([index]);
    syncScreenCanvasSelection(canvas);
   }
  }
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=end;
});
document.addEventListener('contextmenu',event=>{
 if(event.ctrlKey&&event.target.closest('#canvas [data-element]'))event.preventDefault();
});
document.addEventListener('keydown',event=>{
 const canvas=event.target.closest('#canvas');
 if(!canvas||editor?.kind!=='screens'||editor.editMainButtons)return;
 const node=event.target.closest('[data-element]');
 if((event.code==='Space'||event.key==='Enter')&&(editor.selectByTap||event.ctrlKey||event.metaKey)&&node&&!event.repeat){
  event.preventDefault();
  toggleScreenSelection(canvas,Number(node.dataset.element));
  return;
 }
 const handle=event.target.closest('[data-resize-corner]');
 const delta=editorArrowDelta(event);
 if(!handle||!delta)return;
 event.preventDefault();
 const members=screenGestureMembers(canvas);
 const track=screenGestureTrack(members,handle.dataset.resizeCorner,false);
 const {changes}=track(...delta,{width:DisplayModel.WIDTH,height:DisplayModel.HEIGHT});
 applyScreenGesture(canvas,members,changes,true);
 if(members.length===1)$('.editorprops').innerHTML=screenSelectionProps(editor.item);
});

document.addEventListener('keydown',event=>{
 if(!editor||event.defaultPrevented||event.repeat||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
   !['Delete','Backspace'].includes(event.key))return;
 const target=event.target;
 if(!target.closest||target.isContentEditable||target.closest('input, textarea, select, [role="textbox"], #discard-confirm'))return;
 const dialog=target.closest('dialog');
 if(editor.inlineScreen){
  if(!target.closest('.compose-screen')||document.querySelector('dialog[open]'))return;
 }else if(dialog?.id!=='modal'||!dialog.open||document.querySelectorAll('dialog[open]').length!==1)return;
 const removed=editor.kind==='screens' ? !editor.editMainButtons&&removeScreenElement() :
  editor.kind==='modules'&&removeSelectedFreeField();
 if(removed)event.preventDefault();
});

$('#modal').addEventListener('cancel',e=>{
 // Closing a file picker also emits a bubbling cancel event on its input.
 if(e.target!==e.currentTarget)return;
 e.preventDefault();
 closeModal();
});


function actionLabel(value){if(MqttModel.isMqtt(value))return studioT('MQTT-bericht versturen');const [type,id,cap]=value.split('|');const numeric=NumericActions.parse(value);if(numeric){const title=numericTarget(id,cap)?.title||cap;return studioT(type==='set'?'⟦0⟧ instellen':numeric.value>0?'⟦0⟧ verhogen':'⟦0⟧ verlagen',{0:title});}if(type==='none')return studioT("Geen actie");if(type==='screen')return screen(ButtonFaces.screenTarget(value))?.name || studioT("Ander hoofdscherm tonen");if(type==='switch')return state.panels.flatMap(panel=>panel.pages).find(page=>page.id===id)?.name || studioT('Scherm of knopbalken vervangen');if(type==='page')return state.panels.flatMap(panel=>panel.pages).find(page=>page.id===id)?.name || studioT('Naar gekozen paneelpagina');if(type==='next')return studioT("Volgende pagina");if(type==='previous')return studioT("Vorige pagina");if(type==='back')return studioT('Terug naar herkomstpagina');if(['toggle','on','off'].includes(type)){const device=catalog.devices.find(d=>d.id===id)?.name||id;return studioT({toggle:'⟦0⟧ aan/uit',on:'⟦0⟧ inschakelen',off:'⟦0⟧ uitschakelen'}[type],{0:device});}return (studioT("Start Flow:") + " ")+(catalog.flows.find(f=>f.id===id)?.name||id)}
function liveValue(e){const[id,cap]=String(e.source||'').split('|');const c=catalog.devices.find(d=>d.id===id)?.capabilities.find(c=>c.id===cap);return c?String(c.value??'—')+' '+(e.unit||c.units||''):studioT("Kies gegevensbron")}

// Icons use the same SVG bytes in the preview and hardware compiler.
let iconTarget=null, iconChoiceCallback=null;
const iconDisplayName=icon=>icon.svg&&!icon.svgOnly?icon.name:studioT(icon.name);
function iconImage(id,color,size=IconLibrary.BUTTON_SIZE){
 const icon=IconLibrary.get(id);
 if(!icon)return '';
 return `<img class="builtin-icon" draggable="false" alt="${esc(iconDisplayName(icon))}" src="${esc('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(IconLibrary.svg(id,color||'#ffffff',size)))}">`;
}
/** Show the saved icon size for page links that retain the source button layout. */
function shortcutIconPreview(module,side,shortcut) {
 const color=ButtonFaces.layoutFace(state,module,side,false).color||'#FFFFFF';
 return shortcut.keepLayout?fixedFacePreview(module?.buttonLayouts?.[side],{icon:shortcut.icon,color},Boolean(shortcut.label)):
  iconImage(shortcut.icon,color);
}
function miniScreenHTML(module, side, editing=false, activeColor, shortcut) {
 const top = shortcut?.label ?? ButtonFaces.topLabel(module,side);
 const color = activeColor || moduleLedColor(module, side);
 const measure=ButtonFaces.measurement(module,side);
 const labelLayout = measure || module?.buttonLayouts?.[side];
 const labelFont = {fontFamily:labelLayout?.labelFontFamily};
 const labelSize = top && !labelLayout?.labelFit && labelLayout?.labelSize === 'auto' ? autoValueFontSize(top,160,23,labelFont) :
  Number.isInteger(labelLayout?.labelSize) ? labelLayout.labelSize : 20;
 const [actionType,device,capability]=String(module?.actions?.[side]||'').split('|');
 const previewSources=[
  measure?.source,
  actionType==='toggle'&&device&&capability?`${device}|${capability}`:null,
  ...(module?.buttonLayouts?.[side]?.objects||[]).map(object=>object.source),
 ].filter(Boolean);
 const valueColor=measure?.colorLabel ? measurementPreview(measure).color : '';
 const lit = color.toLowerCase() !== '#000000';
 const action = editing && !editor?.placement ? previewActionAttributes(module,side) : '';
 const led = `<span class="button-led-preview${lit ? ' is-lit' : ''}" style="--button-led-color:${color}" aria-hidden="true"></span>`;
 const key = action ? `<button type="button" class="mini-led-key" ${action}>${led}</button>` : led;
 const background=BackgroundAssets.get(state,module?.backgroundIds?.[side],'button');
 const screen = editing ? 'button' : 'div';
 const screenAttrs = editing ? `type="button" data-module-preview-select="${side}" aria-controls="module-settings"
   aria-pressed="${side===(editor.moduleSide ?? 0)}" aria-label="${esc(studioT(side ? 'Rechterknop' : 'Linkerknop'))}"` : '';
 return `<div class="mini-button ${side ? 'mini-button-right' : ''}" data-preview-sources="${esc(previewSources.join(' '))}">
   ${key}
   <${screen} class="mini-screen${background?' has-background':''}" ${screenAttrs} style="--layout-label-color:${esc(!ButtonFaces.isMeasurement(module,side) && ColorPalette.fieldColor(state,module?.buttonLayouts?.[side],'labelColor','') || '')}">
     ${backgroundImage(background,'mini-screen-background')}
     ${top ? `<em class="mini-top" style="${DisplayModel.fontStyle(labelFont)};font-size:calc(${labelSize/1.6}cqw * var(--panel-font-em));${valueColor?`--layout-label-color:${esc(valueColor)}`:''}">${labelLayout?.labelFit?fittedPreview({...labelFont,size:labelLayout.labelSize??(measure?18:20),textFit:labelLayout.labelFit},top,{width:160,height:23},'',true):esc(top)}</em>` : ''}
     <span class="mini-bottom">${shortcut?shortcutIconPreview(module,side,shortcut):module ? moduleFace(module, side) : '—'}</span>
   </${screen}>
 </div>`;
}
function measurementPreview(measure) {
 const capability = capabilityFor(measure);
 const {text}=ButtonFaces.measureValue(measure,capability,capability?.value,configuration?.dateTime);
 return {text,color:colorScalePreviewColor(measure,text)};
}

function moduleFace(module, side) {
 const measure = ButtonFaces.measurement(module, side);
 if (measure) {
  const {text,color}=measurementPreview(measure);
  if(measure.textFit&&!measure.media)return fittedPreview(measure,text,{width:160,height:ButtonFaces.topLabel(module,side)?57:80},color||ColorPalette.fieldColor(state,measure,'textColor'),true);
  const size = Number.isInteger(measure.size) ? `font-size:calc(${measure.size/1.6}cqw * var(--panel-font-em));` : '';
  return `<span style="${DisplayModel.fontStyle(measure)};${size}color:${esc(color || ColorPalette.fieldColor(state,measure,'textColor'))}">${previewValueIcon(measure.valueIcon)}${esc(text)}</span>`;
 }
 const layout = module?.buttonLayouts?.[side];
 if (layout?.type === 5) return freeButtonPreview(layout);
 const face = ButtonFaces.layoutFace(state, module, side, modulePreviewOn(module, side));
 if(layout?.textFit&&!face.icon)return fittedPreview(layout,face.text,{width:160,height:ButtonFaces.topLabel(module,side)?57:80},face.color,true);
 return fixedFacePreview(layout,face,Boolean(ButtonFaces.topLabel(module,side)));
}

/** Apply fixed button sizing to regular buttons and page links alike. */
function fixedFacePreview(layout,face,labeled) {
 const pixels = Number.isInteger(layout?.size) ? layout.size : IconLibrary.dimmerButtonSize(face.icon,labeled);
 const size = pixels ? `--face-size:${pixels/1.6}cqw;` : '';
 return `<span class="mini-face-content" style="${DisplayModel.fontStyle(layout)};${size}color:${esc(face.color || '#FFFFFF')}">${face.icon ? iconImage(face.icon, face.color) : esc(face.text)}</span>`;
}

function refreshButtonIcons(side, mode) {
 if (ButtonFaces.hasStates(editor.item, side)) editor.ledPreview = mode;
 redrawEditorAt(`[data-value="module-${side}-${mode}"]`);
}

function openIconPicker(target,onChoose=null){
 if(!editor&&!onChoose)return;iconTarget=target;iconChoiceCallback=onChoose;
 const d=$('#icon-picker');d.innerHTML=`<div class="modalhead"><div><h2>${studioT("Kies een icoon")}</h2><p>${studioT("⟦0⟧ ingebouwde iconen · werken zonder internet", {0: IconLibrary.items.length})}</p></div><button data-action="close-icons" aria-label="${studioT("Iconenvenster sluiten")}">✕</button></div><div class="modalbody"><div class="icon-filters"><label class="field"><span>${studioT("Zoeken")}</span><input id="icon-search" placeholder="${studioT("Bijvoorbeeld volume, volgende of lamp")}"></label><label class="field"><span>${studioT("Categorie")}</span><select id="icon-category"><option value="">${studioT("Alle categorieën")}</option>${IconLibrary.categories.map(c=>`<option value="${esc(c)}">${esc(studioT(c))}</option>`).join('')}</select></label></div><div id="icon-grid" class="icon-grid"></div>${editor?.kind==='modules'?`<p class="muted">${studioT("Bij een vaste indeling is een icoon maximaal 50 px met bovenlabel en 72 px zonder bovenlabel. De knopactie blijft behouden.")}</p>`:''}</div>`;
 renderIconGrid();d.showModal();$('#icon-search').focus();
}
function renderIconGrid() {
 const searchText = value => value.toLocaleLowerCase(studioLanguage).normalize('NFD').replace(/\p{M}/gu,'');
 const query = searchText($('#icon-search').value.trim());
 const category = $('#icon-category').value;
 const collator = new Intl.Collator(studioLanguage,{sensitivity:'base',numeric:true});
 const monoOnly = iconTarget==='text-icon' || iconTarget.startsWith('free-text-icon-');
 const keywords = {Verlichting:'lampen',Meubels:'meubelen',Kamers:'ruimtes'};
 const sections = new Map(IconLibrary.categories.filter(name=>!category || name===category).map(name=>[name,[]]));
 for (const icon of IconLibrary.all()) {
  const section=sections.get(icon.category);
  if (!section || monoOnly && IconLibrary.isMulticolor(icon.id)) continue;
  const name=iconDisplayName(icon);
  if (!query || searchText([icon.name,name,icon.id,icon.category,studioT(icon.category),keywords[icon.category]].join(' ')).includes(query))
   section.push({icon,name});
 }
 $('#icon-grid').innerHTML = [...sections].filter(([,icons])=>icons.length).map(([categoryName,icons])=>{
  const title=esc(studioT(categoryName));
  icons.sort((left,right)=>collator.compare(left.name,right.name)||collator.compare(left.icon.id,right.icon.id));
  const choices=icons.map(({icon,name})=>
   `<button type="button" class="icon-choice" data-action="choose-icon" data-value="${esc(icon.id)}" aria-label="${esc(name)}">${iconImage(icon.id)}<span>${esc(name)}</span></button>`
  ).join('');
  return `<section class="icon-section" aria-label="${title}"><h3>${title}</h3><div class="icon-section-choices">${choices}</div></section>`;
 }).join('') || `<p>${studioT("Geen iconen gevonden. Probeer een andere zoekterm.")}</p>`;
}
function chooseIcon(id){
 if(!IconLibrary.get(id))return;
 if(iconChoiceCallback){
  const apply=iconChoiceCallback;
  iconChoiceCallback=null;
  $('#icon-picker').close();
  apply(id);
  return;
 }
 if(!editor)return;
 const textObject=textIconTarget(iconTarget);
 if(textObject?.type==='text'){
  if(IconLibrary.isMulticolor(id))return;
  textObject.textIcon=id;
  if(editor.kind==='screens')fitAutoScreenTextBox(textObject);
  $('#icon-picker').close();
  redrawEditorAt(`[data-value="${iconTarget}"]`);
  return;
 }
 if(iconTarget.startsWith('value-media-')){
  const key=iconTarget.slice('value-media-'.length);
  const media=editor.item.elements[selected].nativeMedia;
  const choice=iconValueChoice(media,key);
  delete choice.image;
  delete choice.imageId;
  choice.icon=id;
  $('#icon-picker').close();
  redrawEditorAt(`[data-value="${iconTarget}"]`);
  return;
 }
 if(iconTarget.startsWith('free-value-icon-')){
  const index=Number(iconTarget.slice('free-value-icon-'.length));
  freeMeasurement(index).valueIcon=id;
  $('#icon-picker').close();
  redrawEditorAt(`[data-value="${iconTarget}"]`);
  return;
 }
 if(iconTarget==='value-icon') {
  const object=colorScaleTarget();
  if (!object) return;
  object.valueIcon=id;
  if(editor.kind==='screens')fitAutoScreenTextBox(object);
  $('#icon-picker').close();
  redrawEditorAt('[data-value="value-icon"]');
  return;
 }
 if(iconTarget==='layout-add-icon'){
  $('#icon-picker').close();
  addFreeField('icon',{icon:id});
  return;
 }
 if(iconTarget.startsWith('layout-object-')){
  const index=Number(iconTarget.slice('layout-object-'.length));
  editableLayout(editor.item,editor.moduleSide ?? 0).objects[index].icon=id;
  $('#icon-picker').close();
  redrawEditorAt(`[data-value="layout-object-${index}"]`);
  return;
 }
 if(iconTarget.startsWith('module-')){
  const [,side,mode]=iconTarget.split('-');
  editableLayout(editor.item,+side);
  const field=mode==='on'?'iconsOn':'icons';
  editor.item[field]??=[null,null];
  editor.item[field][+side]=id;
  $('#icon-picker').close();
  refreshButtonIcons(+side,mode);
  return;
 }
 else if(iconTarget==='new'){
  $('#icon-picker').close();
  addScreenElement({type:'icon',icon:id,iconColorId:ColorPalette.defaultId(state,'bright-white'),x:10,y:40,width:20,align:1});
  return;
 }
 else if(iconTarget==='replace'){
  const object=editor.item.elements[selected];
  if(object?.type!=='icon')return;
  object.icon=id;
  $('#icon-picker').close();
  redrawEditorAt('[data-value="replace"]');
  return;
 }
 $('#icon-picker').close();editorRender();
}

// Standard tab keyboard navigation keeps the selected library and focus together.
document.addEventListener('keydown',e=>{const t=e.target.closest('[role="tab"][data-action="tab"]');if(!t||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...t.closest('[role=tablist]').querySelectorAll('[role=tab]')].map(item=>item.dataset.value);selectLibraryTab(e.key==='Home'?tabs[0]:e.key==='End'?tabs.at(-1):tabs[(tabs.indexOf(tab)+tabs.length+(e.key==='ArrowRight'?1:-1))%tabs.length],true)});

// Copy only into an empty opposite field once the edited label is committed.
document.addEventListener('input', event => {
 const input = event.target;
 if (editor?.kind !== 'modules' || input.dataset.topLabel === undefined) return;
 if(input.value.includes('\n'))applyTextBreak(input,editableLayout(editor.item,Number(input.dataset.topLabel)),'layout','labelFit');
 editor.item.topLabels[Number(input.dataset.topLabel)] = input.value;
 if(editor.inlineKey)refreshPanelKeyPreview();
 else $('#modal .libpreview').innerHTML = modulePreview(editor.item);
});
document.addEventListener('focusout', event => {
 const input = event.target;
 if (editor?.kind !== 'modules' || input.dataset.topLabel === undefined) return;
 const otherSide = 1 - Number(input.dataset.topLabel);
 const labels = editor.item.topLabels;
 if (!editor.item.buttonLayouts?.[Number(input.dataset.topLabel)] &&
     !editor.item.buttonLayouts?.[otherSide] && input.value.trim() && !labels[otherSide].trim()) {
  labels[otherSide] = input.value.trim();
  const otherInput = $(`[data-top-label="${otherSide}"]`);
  if (otherInput) otherInput.value = labels[otherSide];
  if(editor.inlineKey)refreshPanelKeyPreview();
 else $('#modal .module-editor-preview').innerHTML = modulePreview(editor.item);
 }
});

// Update the preview clock locally using the data already available in Studio.
studioPoll(()=>{
 if(!studioVisible()||!homeyReady)return;
 const live=document.querySelectorAll('[data-preview-source]');
 for(const element of live) {
  const source=element.dataset.previewSource;
  if(!source.startsWith(SystemValues.id+'|'))continue;
  setPreviewText(element,DisplayModel.value({type:'value'},capabilityFor({source})));
 }
},5000);

if(typeof pollPanelPublication==='function')studioPoll(pollPanelPublication,2000);
if(typeof refreshAutomaticBrightness==='function')studioPoll(refreshAutomaticBrightness,2000);
document.addEventListener('visibilitychange',syncStudioVisibility);
if(typeof window!=='undefined')window.addEventListener?.('pagehide',()=>{studioPageActive=false;syncStudioVisibility();});
if(typeof window!=='undefined')window.addEventListener?.('pageshow',()=>{studioPageActive=true;syncStudioVisibility();});
