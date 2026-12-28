/* Reusable pages use the same library designs, catalogue and panel placement flow as ordinary pages. */
function pageTemplateOptions(items,current,empty='Geen'){
 return `<option value="">${esc(studioT(empty))}</option>`+items.map(item=>
  `<option value="${esc(item.id)}" ${item.id===current?'selected':''}>${esc(item.name)}</option>`).join('');
}
function templateSourceOptions(items,current,empty){
 const names=new Map();
 for(const item of items)names.set(item.name,(names.get(item.name)||0)+1);
 const showOrigin=showStudioSourceIcons();
 return pageTemplateOptions(items.map(item=>{
  const controller=controllerConnections[studioSourceController(item.id)];
  const capability=item.id.split('|')[1];
  const entity=names.get(item.name)>1&&capability?.split('.').slice(1).join('.');
  return {...item,name:[item.name,showOrigin&&controller?.title,entity].filter(Boolean).join(' · ')};
 }),current,empty);
}

function pageTemplateField(name,control){
 return `<label class="field"><span>${esc(studioT(name))}</span>${control}</label>`;
}
// Only human-readable captions offer emoji, never identifiers or source values.
function panelCaptionField(name,control){
 return `<div class="emoji-field">${pageTemplateField(name,control)}${emojiFieldButton()}</div>`;
}

/** Split creation choices without filtering existing designs or changing their stored kind. */
function belongsToPageRoute(kind,readyMade){
 const custom=kind==='fixed'||kind==='switch';
 return readyMade?kind==='pin':custom;
}
// Only independent, configurable pages can be added directly to a panel.
const moduleSourceKinds=['weather','energy','car','waste','charger'];
const modulePageKinds=['lamp','cover','media','heat',...moduleSourceKinds,'incidents'];
// Simulated targets stay in the editor and never issue a vehicle command.
const carPreviewTargets=new WeakMap();
const pageTemplateTitles={fixed:'Zelf samengestelde pagina',switch:'Zelf samengestelde pagina · Onderdelen wisselen',detail:'Apparaatpagina',list:'Apparaatoverzicht',lamp:'Verlichting',cover:'Raambekleding',media:'Media',heat:'Verwarming/airco',energy:'Energie',weather:'Weer',car:'Auto',charger:'Laadpaal',waste:'Afvalbeheer',incidents:'Storingsmeldingen',pin:'PIN-scherm'};

/** Keep automatic designs separate from manually created PIN templates. */
const panelPinPrefix='panel-pin-';
const panelPinId=p=>panelPinPrefix+p.id;

/** Reuse the panel's own PIN design without changing shared library templates. */
function panelPinTemplate(p){
 const id=panelPinId(p);
 const saved=DevicePages.resolve(state,id);
 if(saved?.kind==='pin')return saved;
 const names=new Set((state.pageTemplates||[]).map(t=>DevicePages.templateNameKey(t.name)));
 const base=[studioT('PIN-scherm'),p.name].filter(Boolean).join(' · ').slice(0,DevicePages.templateNameMax);
 return {kind:'pin',id,name:DevicePages.uniqueTemplateName(base,names)};
}

/** Keep the existing template limits and reject ID conflicts before modifying the draft. */
function panelPinTemplateFits(template){
 const existing=DevicePages.resolve(state,template.id);
 return template.id.length<=99&&(existing?existing.kind==='pin':(state.pageTemplates?.length||0)<100);
}

/** Renders the shared visual style of the PIN prompt with an example of masked entry. */
function pinTemplatePreview(template,destination=template.name,instruction,length=4){
 const style=DevicePages.templateStyle(template,state);
 const slots=Array.from({length},(_,i)=>`<span data-pin-slot="${i===0?'filled':i===1?'next':'empty'}"></span>`).join('');
 return `<div class="pin-screen-preview" style="background:${esc(style.background)};color:${esc(style.text)}">
  <div class="pin-screen-destination">${iconImage(template.buttonIcon||'lock','#FFD28B',16)} ${esc(destination)}</div>
  <div class="pin-screen-instruction">${esc(instruction||template.pinInstruction||studioT('Voer je pincode in'))}</div>
  <div class="pin-screen-slots" aria-hidden="true">${slots}</div>
  <div class="pin-screen-actions">${studioT('Annuleren')}</div>
 </div>`;
}

// Use the same physical module positions in the library and in both editor previews.
/** Reuse the template overview for the optional hardware pagination exercise. */
function lampOverviewPreview(template,previewPanel,style,sample){
 const layout=DevicePages.layout(previewPanel);
 const options={};
 const total=previewPanel.exampleLights||layout.select.length;
 const slots=layout.select.length;
 const sheets=Math.ceil(total/slots),sheet=previewPanel.exampleLights?previewPanel.previewSheet:0;
 const start=slots*sheet;
 const devices=Array.from({length:total},(_,index)=>{
  const label=template.deviceType==='socket'?'Stekker ⟦0⟧':template.deviceType==='room'?'Kamer ⟦0⟧':'Lamp ⟦0⟧';
  const on=index%2===0;
  const room=index===0&&sample?lampOverviewRoom(sample,template.overview):{
   name:studioT(label,{0:index+1}),icon:'room-living',on,
   reading:template.overview==='status'?studioT(on?'Aan':'Uit'):lampOverviewField(null,template.overview),
  };
  return room;
 });
 const rooms=devices.slice(start,start+slots);
 rooms.forEach((room,index)=>{
  const face=DevicePages.lampOverviewIcon(room.on,style);
  options[layout.select[index]]=['',room.name,face.icon,face.color,'lamp-overview'];
 });
 setLampNavigation(options,layout,sheets,sheet,style);
 const content=lampOverviewMarkup(template.name,`${sheet+1} / ${sheets}`,rooms,layout.next===2&&sheets>1,'tiles',style,slots);
 return `<div class="device compact">${screenHTML({id:template.id,elements:[]},undefined,{content})}${devicePagePreviewBars(previewPanel,options,false,true,style,devices)}</div>`;
}

function pageTemplatePreview(template){
 if(template.kind==='pin')return pinTemplatePreview(template);
 if(!Object.hasOwn(pageTemplateTitles,template.kind))return '';
 if(DevicePages.designTemplate(template.kind)){
  const count=template.kind==='switch'?template.modules.length:template.modules.reduce((last,module,index)=>module?index+1:last,0);
  return pageTemplateLayoutPreview(template.screen,template.modules.slice(0,count),template.kind==='switch',true);
 }
 const previewPanel=panel()?.count?panel():{count:3};
 if(template.kind==='incidents')return incidentPagePreview(previewPanel,null,template,true,false);
 if(template.kind==='waste')return wastePagePreview(previewPanel,{id:template.id},template,true,false);
 if(template.kind==='car')return carPagePreview(panel()||previewPanel,{id:template.id},template,true,false);
 if(template.kind==='charger')return chargerPagePreview(previewPanel,{id:template.id},template,true,false);
 if(template.kind==='energy')return energyPagePreview(previewPanel,{id:template.id},template,true,false);
 if(template.kind==='weather'){
  return weatherPagePreview(previewPanel,{id:template.id},template,true,false);
 }
 const layout=DevicePages.layout(previewPanel);
 if(Object.hasOwn(deviceCardTypes,template.kind)){
  const {overview,detail}=deviceTemplateScreens(template,previewPanel);
  return `<div class="page-template-preview-screens">${overview}${detail}</div>`;
 }
 const samplePanel=(screen,options,lamp=false,style)=>`<div class="device compact">${screen}${devicePagePreviewBars(previewPanel,options,false,lamp,style)}</div>`;
 if(template.kind==='lamp'){
  const style=DevicePages.templateStyle(template,state);
  const overview=lampOverviewPreview(template,previewPanel,style);
  if(!DevicePages.lampGestures(template).includes('detail'))return overview;
  const example=visualExamplesReady();
  if(!example){
   const detail=screenHTML({id:template.id,elements:lampDetailElements(template.fields||DevicePages.defaultLampFields)});
   return `<div class="page-template-preview-screens">${overview}${detail}</div>`;
  }
  const count=previewPanel.count;
  const lamp=example.colorLamp({name:studioT('Voorbeeldlamp'),icon:'room-living'},{on:true});
  const model=DevicePages.lampLayoutPreview(null,previewPanel,template.lampLayout);
  lamp.roles=model.roles;
  if(model.openScenes)lamp.choice={name:studioT('Ontspannen'),position:'1/2'};
  const detail=`<div class="device visual-device lamp-template-device-preview" inert>${example.lampDetail(lamp,template.lampLayout?model.mode:model.modes.includes('dim')?'dim':'on',count,model.modes,undefined,style)}</div>`;
  return `<div class="page-template-preview-screens">${overview}${detail}</div>`;
 }
 for(const panel of state.panels){
  const page=panel.pages.find(page=>page.templateId===template.id&&page.devices?.length);
  if(page)return deviceHTML(panel,page,true);
 }
 const sample={name:studioT('Voorbeeldapparaat')};
 const detail=template.kind==='detail';
 const look=DevicePages.templateStyle(template,state);
 const elements=detail?
  [devicePageText(sample.name,4,8,92,24,look.accent),devicePageText(studioT('Aan'),4,35,92,30,look.text)]:
  lampOverviewElements(template.name,0,1,[sample],()=>studioT('Aan'),look);
 const options={[layout.back]:['back',studioT('Terug'),'back']};
 if(detail){
  options[layout.actions[0]]=['',studioT('Aan / uit'),'power'];
  if(template.level!==false&&layout.actions.length>=3){
   options[layout.actions[1]]=['',studioT('Minder'),'minus'];
   options[layout.actions[2]]=['',studioT('Meer'),'plus'];
  }
 }else options[layout.select[0]]=['',sample.name,'power'];
 return samplePanel(screenHTML({id:template.id,elements},undefined,{background:look.background}),options);
}

function pageTemplateUsage(id){
 const {panels}=DevicePages.references(state,id,configuration?.panels);
 const label=panels.length?`${studioT('Gebruikt op')} ${panels.map(panel=>panel.name).join(', ')}`:
  studioT('Nog niet aan een paneel gekoppeld');
 const pending=panels.some(panel=>!panel.demo&&(panel.dirty===true||panelPresence(panel.id).needsDeploy===true));
 return pending?label+' · '+studioT('Paneelontwerp wacht op plaatsing'):label;
}

function fixedSlotSummary(kind,value){
 const design=state[kind].find(item=>item.id===value);
 const replaceLabel=kind==='screens'?'Hoofdscherm vervangen':'Knopscherm vervangen';
 const choose=`<span class="fixed-slot-choose">${studioT(design?replaceLabel:'Kiezen')}</span>`;
 if(kind==='screens')return `<div class="slot-preview" aria-hidden="true">${screenHTML(design)}</div>
  <div class="slotbottom"><div><strong>${design?esc(design.name):studioT('Geen hoofdscherm')}</strong>
   <small>${studioT(design?'Hoofdscherm':'Het hoofdscherm blijft leeg op deze pagina.')}</small></div>${choose}</div>`;
 return `<div class="slot-preview module-slot-preview" aria-hidden="true">${barHTML(design)}</div>
  <div class="module-slot"><div class="details"><strong>${design?esc(design.name):studioT('Lege module')}</strong>
   ${design?'':`<small>${studioT('Knopscherm')}</small>`}</div>${choose}</div>`;
}

function pageTemplateChoices(kind,value){
 const cards=state[kind].map(design=>`<button type="button" class="choice" data-page-template-choice="${esc(design.id)}"
  aria-pressed="${design.id===value}"><span class="libpreview" aria-hidden="true">${designPickerPreview(kind,design)}</span>
  <strong>${esc(design.name)}</strong></button>`).join('');
 const empty=kind==='screens'?`<button type="button" data-page-template-choice="" aria-pressed="${!value}">${studioT('Geen')}</button>`:'';
 return empty+`<div class="choices">${cards}</div>`;
}

function pageTemplateDesignPicker(kind,name,value,slot=0){
 const label=studioT(kind==='screens'?'Hoofdscherm':'Knopscherm');
 const picker=`<details class="slot page-template-picker ${slot?'module-design-slot':''}" data-page-template-picker="${kind}">
  <summary aria-label="${esc(label+(slot?' '+slot:''))}">${fixedSlotSummary(kind,value)}</summary>
  <input type="hidden" name="${name}" value="${esc(value||'')}">
  <div class="page-template-picker-choices"></div></details>`;
 if(!slot)return picker;
 const clear=esc(studioT('Module leegmaken')+' '+slot);
 return `<div class="fixed-module-picker">${picker}
  <button type="button" class="danger fixed-slot-clear" data-template-clear title="${clear}" aria-label="${clear}" ${value?'':'hidden'}>${studioTrashIcon()}</button>
 </div>`;
}

function pageTemplateLayoutPreview(screenId,modules,replacement,compact=false){
 if(!replacement)return deviceHTML({count:modules.length},{screen:screenId,modules},compact);
 const retained=`<span class="page-template-retained">${esc(studioT('Blijft staan'))}</span>`;
 const main=screenHTML(screen(screenId),undefined,{content:screenId?'':retained});
 const bars=modules.map(id=>id?barHTML(moduleBy(id)):`<div class="bar">${retained}</div>`).join('');
 return `<div class="device ${compact?'compact':''}">${main}${bars}</div>`;
}

function fixedPageBuilder(template,count=3,replacement=false){
 const screenName=replacement?'switch-screen':'screen';
 const moduleName=replacement?'switch-module':'module';
 return `<div class="fixed-page-builder">
  <section class="box fixed-page-preview"><div class="boxtitle"><h3>${studioT('Paginavoorbeeld')}</h3></div><div class="previewwrap" data-fixed-page-preview="${screenName}" data-preview-module-field="${moduleName}" ${replacement?'data-swap-preview':''}></div></section>
  <section class="box"><div class="boxtitle"><h3>${studioT('Stel je pagina samen')}</h3>
   <p>${studioT(replacement?DevicePages.SWITCH_HINT:'Kies een hoofdscherm en de modules eronder.')}</p></div>
   <div class="editbody"><div class="sectionlabel">${studioT('Hoofdscherm')}</div>
    ${pageTemplateDesignPicker('screens',screenName,template.screen)}
    <div class="row spread"><div class="sectionlabel" style="margin:0">${studioT('Knopschermen')}</div>
     <span class="muted" style="font-size:12px">${studioT('Van boven naar beneden')}</span></div>
    ${Array.from({length:count},(_,i)=>pageTemplateDesignPicker('modules',moduleName,template.modules?.[i],i+1)).join('')}
   </div></section>
 </div>`;
}

function bindPageTemplateDesignPickers(form){
 const pickers=[...form.querySelectorAll('[data-page-template-picker]')];
 const previews=form.querySelectorAll('[data-fixed-page-preview]');
 const refresh=()=>{
  const fields=new FormData(form);
  for(const preview of previews){
   const modules=fields.getAll(preview.dataset.previewModuleField);
   preview.innerHTML=pageTemplateLayoutPreview(fields.get(preview.dataset.fixedPagePreview),modules,preview.hasAttribute('data-swap-preview'));
  }
 };
 refresh();
 for(const picker of pickers){
  const choices=picker.querySelector('.page-template-picker-choices');
  const input=picker.querySelector('input');
  const kind=picker.dataset.pageTemplatePicker;
  picker.addEventListener('toggle',()=>{
   if(picker.open){
    for(const other of pickers)if(other!==picker)other.open=false;
    choices.innerHTML=pageTemplateChoices(kind,input.value);
    choices.scrollTop=0;
   }else choices.replaceChildren();
  });
  const clear=picker.closest('.fixed-module-picker')?.querySelector('[data-template-clear]');
  const select=value=>{
   input.value=value;
   const summary=picker.querySelector('summary');
   summary.innerHTML=fixedSlotSummary(kind,value);
   if(clear)clear.hidden=!value;
   picker.open=false;
   summary.focus();
   refresh();
  };
  picker.addEventListener('click',event=>{
   const choice=event.target.closest('button[data-page-template-choice]');
   if(choice)select(choice.dataset.pageTemplateChoice);
  });
  clear?.addEventListener('click',()=>select(''));
  picker.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||!picker.open)return;
   event.preventDefault();
   event.stopPropagation();
   picker.open=false;
   picker.querySelector('summary').focus();
  });
 }
}

/** Reuse the same lamp controls on the panel and in the full template form. */
/** Shared detail-button assignments, including drag, reset and start function. */
function lampLayoutControls(){
 return `     <div class="lamp-layout-choice">
      <button type="button" data-layout-choice="auto">${studioT('Automatisch')}</button>
      <button type="button" data-layout-choice="custom">${studioT('Zelf samenstellen')}</button>
     </div>
     <div class="row"><h3>${studioT('Knopindeling')}</h3>
      <button type="button" class="small quiet" data-layout-reset>${studioT('Standaard herstellen')}</button></div>
     <p class="configuration-hint" data-layout-help>${studioT('Kies een functie of sleep deze naar een andere knop.')}</p>
     <div data-layout-slots></div>
     ${pageTemplateField('Actieve functie bij pagina openen','<select name="lamp-start"></select>')}
     <p class="configuration-hint" data-layout-start-hint>${studioT('Is de gekozen functie niet beschikbaar, dan opent de eerste beschikbare functie.')}</p>`;
}

/** Keep the same field values in the library and in panel design. */
function lampOverviewFields(item){
 return lampReadingField(item)+lampPressFields(item);
}

/** Resolve one set of gestures for every covering, including grouped devices. */
function coverPageControls(devices,previous,deviceGroups=previous.deviceGroups){
 const saved=DevicePages.overviewDevices(previous).find(tile=>tile.coverPress);
 return {groupMembers:devices,tiles:DevicePages.overviewDevices({devices,deviceGroups}),coverPress:saved?.coverPress};
}

/** Keep the existing per-entry firmware contract while sharing one choice across the page. */
function applyCoverActions(devices,groups,actions){
 let changed=false;
 const tiles=groups?.length?new Map(DevicePages.overviewDevices({devices,deviceGroups:groups}).map(tile=>[tile.id,tile])):null;
 for(const owner of [...devices,...(groups||[])]){
  const before=owner.coverPress;
  DevicePages.setCoverGestures(owner,owner.actions?owner:tiles.get(owner.id),actions);
  if(before?.join()!==owner.coverPress?.join())changed=true;
 }
 return changed;
}

/** Carry the page choices over to new devices and groups, dropping unsupported actions everywhere. */
function retainCoverActions(devices,groups,previous){
 if(!devices.length)return false;
 const controls=coverPageControls(devices,previous,groups||[]);
 return applyCoverActions(devices,groups,DevicePages.coverGestures(controls));
}

/** Select the position display for both tiles and details. */
function coverReadingField(item){
 const current=item.overview??'percentage';
 return pageTemplateField('Tegeltekst',`<select name="cover-overview">
  ${actionOption('percentage',studioT('Percentage'),current)}
  ${actionOption('status',studioT('Stand'),current)}</select>`);
}

/** Reading displayed on each lamp tile. */
function lampReadingField(item,label='Verlichtingswaarde op de tegel'){
 return pageTemplateField(label,`<select name="lamp-overview">
    ${Object.entries(DevicePages.lampOverviewReadings).map(([id,reading])=>actionOption(id,studioT(reading.label),item.overview||'status')).join('')}</select>`);
}

const panelGestureLabels={click:'1× indrukken',double:'2× indrukken',triple:'3× indrukken',longpress:'Lang indrukken'};

/** Use the same four page-wide gesture selectors for lighting and coverings. */
function pageGestureFields(values,choices,names,attribute,disabled=false){
 return DevicePages.navigationGestures.map((gesture,i)=>
  pageTemplateField(panelGestureLabels[gesture],`<select ${attribute}="${gesture}"${disabled?' disabled':''}>
   ${choices(gesture).map(key=>actionOption(key,studioT(names[key]),values[i])).join('')}
  </select>`)).join('');
}

/** Keep all lighting choices available even on a mixed page. */
function lampPressFields(item){
 return pageGestureFields(DevicePages.lampGestures(item),DevicePages.lampPressOptions,DevicePages.lampPressNames,'data-lamp-press');
}

/** Keep the compact legacy representation when the original gesture set is restored. */
function readLampPressFields(form,values){
 const choices=DevicePages.navigationGestures.map(gesture=>form.querySelector(`[data-lamp-press="${gesture}"]`).value);
 const matches=lampPress=>DevicePages.lampGestures({lampPress}).every((choice,i)=>choice===choices[i]);
 values.lampPress=matches('toggle')&&!values.lampLayout?'toggle':'detail';
 if(matches(values.lampPress))delete values.lampGestures;
 else values.lampGestures=choices;
 return choices.includes('detail');
}

// The overview and detail remain visible together. Direct switches only need an overview.
function lampTemplateEditor(item){
 const socket=item.deviceType==='socket';
 const intro=socket?'Direct aan/uit schakelen':'Kies wat je op de tegels ziet en wat er gebeurt als je op een lampknop drukt.';
 const controls=socket?`<p>${studioT('Slimme stekkers')}</p>`:`
   ${pageTemplateField('Apparaattype',`<select name="device-type"><option value="lamp">${studioT(item.deviceType==='room'?'Ruimte':'Lamp')}</option></select>`)}
   ${lampOverviewFields(item)}`;
 const overview=configurationCard(IconLibrary.svg('menu','#126c58',24),studioT('Overzichtspagina'),studioT(intro),`
  <div class="lamp-layout-editor" id="lamp-overview" tabindex="-1">
   <div>${controls}${!socket&&item.deviceType!=='room'?`<p class="configuration-hint">${studioT('Je kiest de lampen wanneer je dit sjabloon op een paneelpagina gebruikt.')}</p>`:''}</div>
   <div class="lamp-layout-example"><div data-lamp-panel-options></div><div data-lamp-overview-preview></div></div>
  </div>`);
 if(socket)return overview;
 const detail=configurationCard(IconLibrary.svg('bulb','#126c58',24),studioT('Detailpagina'),
  studioT('Stel in hoe je een geselecteerde lamp bedient en welke functies op de knoppen beschikbaar zijn.'),`
   <div class="lamp-layout-editor" id="lamp-detail">
    <div>
     ${lampLayoutControls()}
    </div>
    <div class="lamp-layout-example"><div data-lamp-preview-options></div>
     <div class="device visual-device lamp-template-device-preview" data-lamp-preview></div>
     <p class="configuration-hint">${studioT('Niet-ondersteunde functies blijven leeg. De andere knoppen houden hun plek.')}</p>
    </div>
   </div>
  `);
 return overview+`<div data-lamp-detail-page>${detail}</div>`;
}

function lampFieldText(device,kind){
 if(!device)return ({name:studioT('Voorbeeldlamp'),status:studioT('Aan'),level:'70%',color:'#FFB84D',temperature:'3500 K'})[kind]||'—';
 if(kind==='name')return device.name;
 const source=device[kind];
 if(!source)return null;
 const value=capabilityFor({source})?.value;
 if(kind==='status')return DevicePages.lampIsOn(value)?studioT('Aan'):
  value===false||value==='off'||value==='false'?studioT('Uit'):'—';
 if(kind==='color'){
  if(source.includes('|onoff')){
   const capabilities=ButtonFaces.lampSources(source);
   return ButtonFaces.lampColor(value,Object.fromEntries(Object.entries(capabilities).map(([key,binding])=>[key,capabilityFor({source:binding})?.value])));
  }
  return value||'—';
 }
 if(!Number.isFinite(value))return '—';
 return source.includes('|light_temperature.light.')?Math.round(value)+' K':Math.round(value*100)+'%';
}

const devicePageText=(text,x,y,width,fontPixels,color='#F3F7F8')=>({type:'text',text,x,y,width,fontPixels,fontFamily:'inter',color});

/** Builds the compact overview using the selected template's colors. */
function lampOverviewElements(name,sheet,sheets,devices,status,look){
 const elements=[devicePageText(name,4,5,69,19,look.accent),devicePageText((sheet+1)+'/'+sheets,76,5,20,15,look.muted)];
 devices.forEach((device,index)=>{
  const y=23+index*18;
  elements.push(devicePageText(device.name,4,y,68,17,look.text),devicePageText(status(device)||'—',74,y,22,17,look.accent));
 });
 return elements;
}

// Renders the overview for panels with more than four selection keys.
function extendedOverviewMarkup(name,sheet,rooms,slots,style,media,lighting=false){
 return `<div class="visual-light-display visual-light-overview" style="background:${style.background};color:${style.text}">
  <div class="visual-light-title">${esc(name)}<span class="visual-light-page">${esc(sheet)}</span></div>
  ${rooms.map((room,index)=>{
   const {x,y,width,height}=DevicePages.extendedOverviewCard(index,slots);
   const color=room.coverState?DevicePages.coverStateColor(room.coverState,style):media&&mediaGroupColor(room.group);
   const ink=room.coverState&&DevicePages.coverStateInk(room.coverState,style);
   const face=lighting&&DevicePages.lampOverviewIcon(room.on,style);
   return `<div class="visual-extended-overview-card${room.coverState?' visual-overview-covers':media?' visual-player-card':''}" style="${face?`color:${face.color};`:''}left:${x/3.2}%;top:${y/2.4}%;width:${width/3.2}%;height:${height/2.4}%;background:${color||(room.on?style.cardOn:style.card)}">
    <span title="${esc(room.name)}">${esc(room.name)}</span><span>${iconImage(face?face.icon:media?DevicePages.mediaPlayerIcon(room.icon,style):style.icon||room.icon,ink||face.color||style.accent)}<span style="color:${room.statusColor||ink||face.color||style.text}">${esc(room.reading||'—')}</span></span></div>`;
  }).join('')}</div>`;
}

// Renders the compact overview and delegates expanded layouts to the extended renderer.
function lampOverviewMarkup(name,sheet,rooms,nextHint=false,layout='tiles',style=DevicePages.templateStyle({kind:'lamp'},state),slots=4){
 const media=layout==='media',lighting=layout==='tiles';
 if(slots>4)return extendedOverviewMarkup(name,sheet,rooms,slots,style,media,lighting);
 const {background,on,off,card,cardOn,text}=style;
 return `<div class="visual-light-display visual-light-overview${media?' visual-overview-media':lighting?' visual-overview-lamps':layout==='cover'?' visual-overview-covers':''}" style="background:${background};color:${text};--lamp-tile:${card};--lamp-tile-on:${cardOn}">
  <div class="visual-light-title">${esc(name)}<span class="visual-light-page">${esc(sheet)}</span></div>
  <div class="visual-light-rooms">${rooms.map(room=>{
   const active=room.on||media&&room.status==='Aan';
   const color=active?on:off;
   const title=esc(media||lighting||layout==='cover'?room.name:DevicePages.lampOverviewName(room.name));
   const reading=esc(room.reading===null?'':room.reading||'—');
   const group=media?mediaGroupBadgeMarkup(room.group,style.accent,style.groupBadgeIcon||style.groupIcon):'';
   const groupColor=media&&mediaGroupColor(room.group);
   const deviceIcon=lighting||layout==='cover'?'':iconImage(media?DevicePages.mediaPlayerIcon(room.icon,style):style.icon||room.icon,style.muted);
   const playbackIcon=media&&DevicePages.mediaPlaybackIcon(room.status);
   const status=room.statusColor?`<span class="visual-light-room-status" style="color:${room.statusColor}">${reading}</span>`:media?`<span class="visual-media-room-status"${playbackIcon?` role="img" aria-label="${reading}"`:''}>${
    playbackIcon?iconImage(active?style.iconOn||playbackIcon:style.iconOff||playbackIcon,color):reading}</span>`:
    `<span class="visual-light-room-status${room.compactStatus?' is-compact':''}">${iconImage(room.statusIcon||DevicePages.lampOverviewIcon(room.on,style).icon,color)}<span>${reading}</span></span>`;
   const label=`<span title="${title}">${title}</span>`;
   const mediaName=media?mediaOverviewCardName(room.name,style.nameSize):'';
   return `<div class="visual-light-room${room.on?' is-on':''}" style="--lamp-status:${color}${groupColor?`;background:${groupColor}`:''}">
    <span class="visual-light-room-title">${deviceIcon}${group}${media?status:label}</span>
    ${media?mediaName:status}</div>`;
  }).join('')}</div>
  ${nextHint?`<span class="visual-light-next" aria-hidden="true">${iconImage('next',style.next)}</span>`:''}</div>`;
}

const overviewNameFont=()=>DisplayModel.fontFamily({fontFamily:'inter'}).em;

function mediaOverviewCardName(name,size){
 const {label,lines}=DevicePages.mediaOverviewCardLabel(name,size);
 const top=label.y/DevicePages.lampCard(0).height*100;
 return `<span class="visual-media-room-name" title="${esc(name)}"
  style="top:${top}%;font-size:${label.size*overviewNameFont()/3.2}cqw;line-height:${label.height/3.2}cqw">${lines.map(line=>`<span>${esc(line)}</span>`).join('')}</span>`;
}

function lampOverviewField(device,kind){
 const reading=DevicePages.lampOverviewReadings[kind];
 if(!reading?.mode)return lampFieldText(device,'status');
 if(!device)return {dim:'70%',hue:'35°',tint:'3500 K',saturation:'60%'}[reading.mode];
 const source=device[reading.source];
 return source?DevicePages.lampReadingText(reading.mode,capabilityFor({source})?.value,source):'—';
}

function lampOverviewRoom(device,kind){
 return {name:device.name,icon:'room-living',on:DevicePages.lampIsOn(capabilityFor({source:device.status})?.value),
  reading:lampOverviewField(device,kind)};
}

function lampDetailElements(fields,device){
 return fields.flatMap(field=>{
  const label=field.kind==='text'?field.text:lampFieldText(device,field.kind);
  return label===null?[]:[{type:'text',text:String(label||'—'),x:field.x,y:field.y,width:field.width,
   height:Math.min(100-field.y,field.size*1.3/2.4),fontPixels:field.size,fontFamily:'inter',color:field.color}];
 });
}

/** Accept only positions dragged within the same editor. */
function bindPositionDrag(grid,enabled,swap){
 let drag=null;
 grid.addEventListener('dragstart',event=>{
  const slot=event.target.closest('[data-position]');
  if(!slot||!enabled()){event.preventDefault();return;}
  drag=Number(slot.dataset.position);
  event.dataTransfer.setData('text/plain',String(drag));
 });
 grid.addEventListener('dragover',event=>{if(drag!==null)event.preventDefault();});
 grid.addEventListener('dragend',()=>{drag=null;});
 grid.addEventListener('drop',event=>{
  const slot=event.target.closest('[data-position]');
  if(!slot||drag===null)return;
  event.preventDefault();
  swap(drag,Number(slot.dataset.position));
  drag=null;
 });
}

// Edit physical positions without losing assignments outside the current panel.
function bindLampLayout(editor,initial,changed,media=false,room,cover){
 const modeIds=room?.modes.map((_,i)=>String(i));
 const standard=cover?cover.standard:room?modeIds.slice(0,5):media?[...DevicePages.mediaSlots]:DevicePages.lampDetailButtonOrder(DevicePages.lampModeIds);
 const primary=media?'toggle':'on';
 const starts=list=>media?['toggle',...list.filter(id=>id==='groups'||id==='favorites')]:list.filter(Boolean);
 const symbols={toggle:'play',favorites:'heart',previous:'skip-back',next:'skip-next',groups:DevicePages.MEDIA_GROUP_ICON};
 let manual=!!initial,slots=[...(initial?.slots||standard)],start=initial?.start||primary;
 const grid=editor.querySelector('[data-layout-slots]');
 const startField=editor.querySelector('[name="lamp-start"]');
 const choices=editor.querySelectorAll('[data-layout-choice]');
 const reset=editor.querySelector('[data-layout-reset]');
 const label=(id,opening)=>{
  if(!id)return studioT('Geen functie');
  if(id==='last')return studioT('Laatst gebruikte functie');
  if(cover)return (DevicePages.coverLabels[studioLanguage]||DevicePages.coverLabels.en)[id];
  if(room)return studioT(room.modes[id].label);
  if(media)return studioT(id==='toggle'&&opening?'Mediabediening':DevicePages.mediaPressNames[id]);
  return studioT(id==='scenes'?'Scènes':DevicePages.lampModes[id].name);
 };
 const options=(ids,current,opening=false)=>ids.map(id=>actionOption(id||'',label(id,opening),current||'')).join('');
 // Preserve keyboard focus while redrawing changed choices.
 function draw(count){
  const capacity=Math.min(cover?7:5,count*2-1);
  const allowed=cover?DevicePages.coverSlotIds:modeIds||(media?DevicePages.mediaSlots.filter(id=>count>1||!['previous','next'].includes(id)):DevicePages.lampSlotIds);
  if(media&&count<3&&standard.length===5){
   standard.splice(0,5,...(count===1?['toggle']:['toggle','previous','next']));
   if(!initial)slots=[...standard];
  }
  const visible=manual?slots:standard;
  const focus=grid.querySelector('select:focus')?.dataset.lampSlot;
  for(const button of choices)button.setAttribute('aria-pressed',String((button.dataset.layoutChoice==='custom')===manual));
  reset.hidden=editor.querySelector('[data-layout-help]').hidden=editor.querySelector('[data-layout-start-hint]').hidden=!manual;
  grid.innerHTML=Array.from({length:count*2-1},(_,i)=>{
   const id=visible[i];
   if(i>=capacity)return '<span></span>';
   const icon=id?iconImage(cover?DevicePages.coverControlIcon(id,cover.style,cover.device):room?DevicePages.heatModeIcon(room.modes[id].value):media?symbols[id]:id==='scenes'?'heart':DevicePages.lampModeIcon(id),'#34585a',24):'—';
   return `<div data-position="${i}" draggable="${manual}">
    <span aria-hidden="true">${manual?'⠿ ':''}</span>${icon}
    <select aria-label="${esc(studioT('Knop'))} ${i+1}" data-lamp-slot="${i}" ${manual?'':'disabled'}>
     ${options([...allowed,null],id)}</select></div>`;
  }).join('')+`<div class="lamp-back">${iconImage('back','#526670',24)} ${studioT('Terug')}</div>`;
  if(focus)grid.querySelector(`[data-lamp-slot="${focus}"]`)?.focus({preventScroll:true});
  if(cover||room){startField.closest('label').hidden=editor.querySelector('[data-layout-start-hint]').hidden=true;return;}
  startField.disabled=!manual;
  startField.innerHTML=options([...starts(visible),'last'],manual?start:primary,true);
 }
 // Swap duplicates instead of silently removing the original assignment.
 function move(to,id,from=id?slots.indexOf(id):-1){
  if(!manual)return;
  if(from>=0)slots[from]=slots[to]??null;
  slots[to]=id;
  if(room)slots=slots.filter(value=>value!=null).slice(0,5);
  if(start!=='last'&&!starts(slots).includes(start))start=starts(slots)[0]||'last';
  changed();
 }
 grid.addEventListener('change',event=>{
  if(event.target.matches('select'))move(Number(event.target.dataset.lampSlot),event.target.value||null);
 });
 bindPositionDrag(grid,()=>manual,(from,to)=>move(to,slots[from],from));
 startField.addEventListener('change',()=>{start=startField.value;changed();});
 for(const button of choices)button.addEventListener('click',()=>{manual=button.dataset.layoutChoice==='custom';changed();});
 reset.addEventListener('click',()=>{slots=[...standard];start=primary;changed();});
 return {draw,read:()=>manual?{slots:Array.from(slots,id=>id??null),...(cover?{}:{start})}:undefined};
}

// Bind the template preview and keep all draft changes local until Save.
function bindLampTemplateEditor(form,item,readAppearance){
 const editor=form.querySelector('[data-page-template-kind="lamp"]');
 if(item.deviceType==='socket'){
  const refresh=()=>{editor.querySelector('[data-lamp-overview-preview]').innerHTML=pageTemplatePreview({
   ...item,name:form.elements.namedItem('name').value.trim()||item.name,appearance:readAppearance('lamp')});};
  form.elements.namedItem('name').addEventListener('change',refresh);
  form.addEventListener('template-look-change',refresh);
  refresh();
  return ()=>({deviceType:item.deviceType,overview:item.overview,lampPress:item.lampPress,fields:item.fields,controls:item.controls});
 }
 const roomTemplate=item.deviceType==='room';
 const exampleLabel=roomTemplate?'Voorbeeldkamer':'Voorbeeldlamp';
 const lamps=(roomTemplate?DevicePages.availablePageDevices({devices:catalog.devices.filter(device=>
  DevicePages.isLightRoom(device.id))},true,true):[...availablePageDevices(true),...availablePageDevices(true,true)]).sort((a,b)=>a.name.localeCompare(b.name));
 const value=(row,name)=>row.querySelector(`[name="${name}"]`).value;
 const example=visualExamplesReady();
 const preview=editor.querySelector('[data-lamp-preview]');
 const panelOptions=state.panels.filter(p=>p.count>0);
 const selectedPanel=panel()?.count?panel():panelOptions[0];
 const previewOptions=editor.querySelector('[data-lamp-preview-options]');
 const samplePicker=lamps.length?pageTemplateField(exampleLabel,
  `<select name="lamp-sample">${pageTemplateOptions(lamps,'','Voorbeeld met alle functies')}</select>`):'';
 const panelPicker=panelOptions.length>1?pageTemplateField('Voorbeeldpaneel',
  `<select name="lamp-panel">${panelOptions.map(p=>
   `<option value="${esc(p.id)}" ${p===selectedPanel?'selected':''}>${esc(p.name)}</option>`).join('')}</select>`):'';
 previewOptions.innerHTML=samplePicker;
 editor.querySelector('[data-lamp-panel-options]').innerHTML=panelPicker+pageTemplateField('Knopmodules',
  `<select name="lamp-count">${Array.from({length:DevicePages.MAX_BARS},(_,i)=>actionOption(String(i+1),String(i+1),String(selectedPanel?.count||3))).join('')}</select>`);
 let samplePanel=selectedPanel;
 let count=samplePanel?.count||3;
 let last;
 const sampleField=editor.querySelector('[name="lamp-sample"]');
 const selectedLamp=()=>lamps.find(lamp=>lamp.id===sampleField?.value);
 const layoutEditor=bindLampLayout(editor,item.lampLayout,()=>{
  selectLamp(selectedLamp());
  renderDetail();
 });
 let lamp,modes,mode,scenes=[],choice=null,sheets=[],sheet=0;
 const appearance=()=>DevicePages.templateStyle({kind:'lamp',appearance:readAppearance('lamp')},state);
 const renderDetail=(style=appearance())=>{
  if(example){
   lamp.choice=choice==null?undefined:{name:scenes[choice].name,position:(choice+1)+'/'+scenes.length};
   if(sheets.length)lamp.roles=sheets[sheet];
  }
  preview.innerHTML=example?example.lampDetail(lamp,mode,count,modes,undefined,style):
   screenHTML({id:'lamp-detail-preview',elements:lampDetailElements(item.fields||DevicePages.defaultLampFields,selectedLamp())});
 };
 const selectLamp=sample=>{
  layoutEditor.draw(count);
  if(!example)return;
  const room={name:sample?.name||studioT(exampleLabel),icon:'room-living'};
  lamp=example.colorLamp(room,{on:true});
  if(sample)lamp=liveLamp(example,sample);
  const model=DevicePages.lampLayoutPreview(sample,{count},layoutEditor.read(),last);
  const custom=layoutEditor.read();
  scenes=sample?DevicePages.lampScenes(sample):['Ontspannen','Gedimd'].map(name=>({name:studioT(name)}));
  sheets=!custom?DevicePages.lampSceneSheets(sample,{count},scenes):[];
  sheet=0;
  choice=model.openScenes?0:null;
  if(!custom&&count===1&&scenes.length)lamp.sceneHint=DevicePages.lampSceneHint(studioLanguage);
  modes=model.modes;
  lamp.roles=model.roles;
  mode=model.mode;
 };
 selectLamp();
 preview.addEventListener('click',event=>{
  const key=event.target.closest('button[data-visual-action]');
  if(!key||!example)return;
  const action=key.dataset.visualAction;
  if(choice!=null){
   if(action==='lamps-back'||action==='lamp-scene-apply')choice=null;
   else if(action==='lamp-scene-left'||action==='lamp-scene-right')
    choice=(choice+scenes.length+(action==='lamp-scene-left'?-1:1))%scenes.length;
   renderDetail();
   preview.querySelector(choice==null?'[data-visual-action="lamp-scene-scenes"]':`[data-visual-action="${action}"]`)?.focus({preventScroll:true});
   return;
  }
  if(action==='lamps-back'){
   mode=DevicePages.lampLayoutPreview(selectedLamp(),{count},layoutEditor.read(),last).mode;
   renderDetail();
   const overview=editor.querySelector('#lamp-overview');
   overview.focus({preventScroll:true});
   overview.closest('section').scrollIntoView({block:'start'});
   return;
  }
  if((action==='lamp-scene-scenes'||action==='lamp-setting-on'&&event.sceneHold)&&scenes.length){choice=0;last='scenes';}
  else if(action==='lamp-scene-more'||action==='lamp-scene-previous')sheet=action==='lamp-scene-more'?1:0;
  else if(action.startsWith('lamp-setting-')){
   last=mode=action.slice('lamp-setting-'.length);
   if(mode==='on')lamp.on=!lamp.on;
  }else example.changeLamp(lamp,mode,action==='lamp-down'?-1:1);
  renderDetail();
  preview.querySelector(`[data-visual-action="${action}"]`)?.focus({preventScroll:true});
 });
 const refresh=()=>{
  if(form.elements.namedItem('kind').value!=='lamp')return;
  const direct=!readLampPressFields(editor,{});
  editor.querySelector('[data-lamp-detail-page]').hidden=direct;
  const style=appearance();
  if(!direct)renderDetail(style);
  const name=form.elements.namedItem('name').value.trim()||studioT('Lampen');
  const template={id:'lamp-overview-preview',name,deviceType:item.deviceType,overview:value(editor,'lamp-overview')};
  const device=samplePanel?.count===count?samplePanel:{count};
  editor.querySelector('[data-lamp-overview-preview]').innerHTML=lampOverviewPreview(template,device,style,direct?null:selectedLamp());
 };
 form.elements.namedItem('name').addEventListener('change',refresh);
 form.addEventListener('template-look-change',refresh);
 editor.addEventListener('change',event=>{
  const control=event.target;
  if(!control.dataset.lampPress&&!['lamp-panel','lamp-count','lamp-sample','lamp-overview'].includes(control.name))return;
  if(control.name==='lamp-panel'){ samplePanel=panelOptions.find(p=>p.id===control.value); count=samplePanel.count; editor.querySelector('[name="lamp-count"]').value=String(count); }
  if(control.name==='lamp-count')count=Number(control.value);
  if(['lamp-count','lamp-panel','lamp-sample'].includes(control.name))selectLamp(selectedLamp());
  refresh();
 });
 refresh();
 // Only manual detail pages carry the new optional template property.
 return ()=>{
  const settings={lampLayout:layoutEditor.read()};
  readLampPressFields(editor,settings);
  if(!settings.lampLayout)delete settings.lampLayout;
  return {...(item.deviceType==='room'?{deviceType:'room'}:{}),fields:item.fields||DevicePages.defaultLampFields,
   overview:value(editor,'lamp-overview'),...settings,controls:item.controls||DevicePages.defaultLampControls};
 };

}

/** Renders a sheet of sample players with the real panel buttons. */
function mediaTemplateOverview(name,p,template,rooms){
 const style=DevicePages.templateStyle(template,state);
 const layout=DevicePages.layout(p);
 const options=Object.fromEntries(rooms.map((room,index)=>{
  const {icon,color}=DevicePages.mediaOverviewButtonFace(room.icon,room.on,style);
  return [layout.select[index],['',room.name,icon,color,'media-overview',undefined,room.on?style.keyTextOn:style.keyTextOff]];
 }));
 setLampNavigation(options,layout,1,0,style,'icon-only');
 const content=lampOverviewMarkup(name,'1 / 1',rooms,false,'media',style);
 return `<div class="device compact">${screenHTML({id:'media-template-preview',elements:[]},undefined,{content})}${devicePagePreviewBars(p,options,false,true,style)}</div>`;
}
/** Renders playback for the player chosen in the overview. */
function mediaTemplateDetail(p,template,player){
 const demo={...player,caption:'Ochtendlicht',meta:'Studio Sessions',volume:35};
 const actions=[true,false,true,true,false,true,true];
 const example=visualExamplesReady();
 return example?`<div class="device compact visual-device" inert>${renderMediaDetail(example,demo,p,actions,true,()=> '',DevicePages.templateStyle(template,state))}</div>`:'';
}
/** Shows a percentage input for both volume directions. */
function mediaVolumeStepField(label,name,step){
 return pageTemplateField(label,`<input type="number" name="${name}" min="1" max="100" step="1" value="${esc(step)}">`);
}

/** Describes the two preview cards without adding settings to the saved template. */
const deviceCardTypes={
 heat:{icon:'radiator',list:'Kamers in het voorbeeld',overview:'Bekijk per kamer de huidige en gewenste temperatuur.',
  hint:'Kies bij het plaatsen een thermostaat per kamer.',detail:'Stel de gewenste temperatuur in en kies een verwarmingsstand.',
  help:'De zijknoppen regelen de temperatuur. De knoppen onder het scherm tonen de beschikbare standen.'},
 media:{icon:'speaker',list:'Spelers in het voorbeeld',overview:'Bekijk welke spelers muziek afspelen en welke op pauze staan.',
  hint:'Kies spelers en tv’s wanneer je dit sjabloon op een paneelpagina gebruikt.',detail:'Bekijk de bediening van de speler en stel de volumestap in.',
  help:'De volumestap geldt voor nieuwe spelers. Je kunt de stap per speler aanpassen.'},
 cover:{icon:'shutter-open',list:'Raambekleding in het voorbeeld',overview:'Bekijk per ruimte de stand van de raambekleding.',
  hint:'Kies bij het plaatsen welke raambekleding je wilt bedienen.',detail:'Bedien de raambekleding in de geselecteerde ruimte.',
  help:'De knoppen passen bij de raambekleding. Bij jaloezieën kun je bijvoorbeeld ook de lamellen kantelen.'}
};

/** Uses the same panel renderers in the library and in both editor cards. */
function deviceTemplateScreens(template,p,index=0){
 const {kind,id,name}=template;
 const slots=DevicePages.layout(p).select.length;
 if(kind==='media'){
  const devices=['Bluesound NODE','Sonos woonkamer','Bluesound PULSE','Sonos keuken'].slice(0,slots).map((label,i)=>{
   const status=i%2?'Gepauzeerd':'Speelt';
   return {name:studioT(label),icon:'speaker',on:status==='Speelt',status,reading:studioT(status)};
  });
  const selected=devices[index]||devices[0];
  return {devices,selected,overview:mediaTemplateOverview(name,p,template,devices),detail:mediaTemplateDetail(p,template,selected)};
 }
 const heat=kind==='heat';
 const demo=heat?heatPreviewExample(id,name):coverPreviewExample(id,name);
 if(heat)demo.devices=demo.devices.slice(0,slots);
 const devices=demo.devices;
 const selected=devices[index]||devices[0];
 const sheet=Math.floor(devices.indexOf(selected)/slots);
 const preview=heat?heatPagePreview:coverPagePreview;
 return {devices,selected,overview:preview(p,demo,{sheet},true,false,template),
  detail:preview(p,demo,{sheet,selected:selected?.id},true,false,template)};
}

/** Builds the controls once so changing a preview never resets the volume field. */
function deviceTemplateCards(kind,item){
 const info=deviceCardTypes[kind];
 const count=panel()?.count||3;
 const example=pageTemplateField('Knopmodules',`<select data-example-count>${Array.from({length:DevicePages.MAX_BARS},(_,i)=>
  actionOption(String(i+1),String(i+1),String(count))).join('')}</select>`);
 const volume=kind==='media'?mediaVolumeStepField('Standaard volumestap (%)','media-default-volume-step',item.volumeStep??DevicePages.defaultMediaVolumeStep):'';
 return configurationCard(IconLibrary.svg('menu','#126c58',24),studioT('Overzichtspagina'),studioT(info.overview),`
  <div class="lamp-layout-editor"><div>${example}${kind==='cover'?coverReadingField(item):''}
   <h3>${esc(studioT(info.list))}</h3><div class="template-samples"></div>
   <p class="configuration-hint">${esc(studioT(info.hint))}</p></div>
   <div class="lamp-layout-example" data-example-overview></div></div>`)+
  configurationCard(IconLibrary.svg(info.icon,'#126c58',24),studioT('Detailpagina'),studioT(info.detail),`
  <div class="lamp-layout-editor"><div><div class="template-selected" aria-live="polite"></div>${volume}
   <p class="configuration-hint">${esc(studioT(info.help))}</p></div>
   <div class="lamp-layout-example" data-example-detail></div></div>`);
}

/** Returns a localised summary of one example and its matching device icon. */
function templateSampleFace(kind,device,style){
 if(kind==='media')return device;
 if(kind==='heat'){
  const format=new Intl.NumberFormat(studioLanguage,{minimumFractionDigits:1});
  return {icon:style?.icon||'radiator',reading:device.example.map(value=>format.format(value)).join(' → ')+' °C'};
 }
 const group=DevicePages.coverIconGroups.find(entry=>entry.type===device.coverType);
 const status=DevicePages.coverState(device.example,device.level,device.coverClosedAtZero);
 return {icon:DevicePages.coverStateIcon(device,status,style),reading:studioT(group.name)};
}

/** Refreshes only the active type and keeps focus on the selected example. */
function drawDeviceTemplateCards(editor,template){
 const count=Number(editor.querySelector('[data-example-count]').value);
 const current=panel();
 const p=current?.count===count?current:{count};
 const list=editor.querySelector('.template-samples');
 const focused=list.contains(document.activeElement);
 const {devices,selected,overview,detail}=deviceTemplateScreens(template,p,Number(editor.dataset.sampleIndex));
 const faces=devices.map(device=>templateSampleFace(template.kind,device,template.appearance));
 editor.dataset.sampleIndex=String(devices.indexOf(selected));
 list.innerHTML=devices.map((device,i)=>{
  const {icon,reading}=faces[i];
  return `<button type="button" data-sample="${i}" aria-pressed="${selected===device}">${IconLibrary.svg(icon,'#126c58',19)}
   <b>${esc(device.name)}</b><span>${esc(reading)}</span></button>`;
 }).join('');
 if(focused)list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 editor.querySelector('.template-selected').innerHTML=`${IconLibrary.svg(faces[editor.dataset.sampleIndex].icon,'#126c58',23)}
  <div><small>${esc(studioT('Voorbeeld'))}</small><b>${esc(selected.name)}</b></div>`;
 editor.querySelector('[data-example-overview]').innerHTML=overview;
 editor.querySelector('[data-example-detail]').innerHTML=detail;
}

function bindTemplateSourceSelect(select,currentSource=select.value) {
 const label=select.closest('label');
 const note=document.createElement('span');
 const clear=document.createElement('button');
 clear.type='button';
 clear.className='small';
 clear.textContent=studioT('Bron wissen');
 const update=()=>{
  select.disabled=studioSourceLocked(currentSource);
  note.innerHTML=studioSourceBadges(currentSource);
  note.hidden=!note.innerHTML;
  clear.hidden=!select.disabled;
 };
 select.addEventListener('change',()=>{currentSource=select.value;update();});
 clear.addEventListener('click',()=>{
  select.value='';
  select.dispatchEvent(new Event('change',{bubbles:true}));
  select.focus();
 });
 label.append(note);
 label.after(clear);
 update();
}

/** Map the actual key assignment to its settings, including remapped and station-only keys. */
function weatherSourceSection(item,selection){
 if(!(selection?.slot>=0))return 'forecast';
 const p=panel(),button=DevicePages.navigationKeys(p)[selection.slot];
 const key=WeatherTemplates.pageKeys(p,item).find(entry=>entry.button===button&&entry.gesture==='click');
 if(key?.labelId==='local'||key?.id==='history'&&item.localStation)return 'current';
 return key?.labelId==='radar'?'radar':'forecast';
}

/** Render the same visual picker for source and appearance layouts. */
function weatherLayoutField(key,title,choices,automatic=false){
 return `<div class="weather-layout-field">
  <span id="weather-label-${key}">${esc(studioT(title))}</span>
  <select name="weather-${key}" hidden>${automatic?actionOption('',studioT('Automatisch'),''):''}${choices.map(choice=>actionOption(choice.id,studioT(choice.name),'')).join('')}</select>
  <button type="button" aria-haspopup="dialog" aria-labelledby="weather-label-${key} weather-choice-${key}" id="weather-choice-${key}" data-weather-layout="${key}"></button></div>`;
}

/** Offer opening screens independently from the layout of Today and Forecast. */
function weatherMainFields(item){
 const screens=[['today','Weersvoorspelling',item.forecast],['local','Actuele weersgegevens',item.localStation],
  ['radar','Buienradar',item.radar]];
 const first=item.weatherPrimary||screens.find(([,,source])=>source)?.[0];
 return `<div class="weather-source-fields" data-weather-main>
  <label>${esc(studioT('Primair scherm'))}<select name="weather-primary">
   ${screens.map(([id,label,source])=>`<option value="${id}" ${first===id?'selected':''} ${source?'':'disabled'}>${esc(studioT(label))}</option>`).join('')}</select></label>
  ${weatherLayoutField('today','Indeling hoofdscherm',WeatherTemplates.pageToday)}
  ${weatherLayoutField('forecast','Indeling voorspellingsscherm',WeatherTemplates.layouts.filter(choice=>choice.forecastPage),true)}
  <p data-weather-horizon-note hidden>${studioT('Voor de horizonindeling heeft de weerbron de actuele temperatuur en weersituatie nodig.')}</p></div>`;
}

/** Keep picker captions in sync and build samples only on demand. */
function bindWeatherLayout(field,container,readAppearance){
 const button=container.querySelector(`[data-weather-layout="${field.name.slice(8)}"]`);
 const refresh=()=>{
  button.textContent=field.selectedOptions[0]?.textContent||'';
  button.disabled=field.disabled;
 };
 field.addEventListener('change',refresh);
 button.addEventListener('click',()=>{
  const automatic=field.querySelector('[value="five-temperature-ranges"]:enabled')?'five-temperature-ranges':'weather-daily';
  void chooseWeatherLayout(field,button,DevicePages.templateStyle({kind:'weather',appearance:readAppearance('weather')},state),automatic);
 });
 refresh();
 return refresh;
}

/** Derive supported layouts from stored capabilities without loading the device catalogue. */
function bindWeatherMain(form,item,readAppearance){
 const container=form.querySelector('[data-weather-main]');
 if(!container)return null;
 const source=WeatherTemplates.storedPageSource(item.forecast,false);
 const offered=new Set(WeatherTemplates.available(source).map(layout=>layout.id));
 const today=form.elements.namedItem('weather-today'),forecast=form.elements.namedItem('weather-forecast');
 today.value=item.today||'weather-adaptive';
 forecast.value=item.forecastLayout||'';
 today.disabled=!offered.has('weather-adaptive');
 forecast.disabled=!offered.has('weather-daily');
 for(const field of [today,forecast]){
  for(const option of field.options)option.disabled=!!option.value&&!offered.has(option.value);
  bindWeatherLayout(field,container,readAppearance);
 }
 container.querySelector('[data-weather-horizon-note]').hidden=!source||offered.has('today-horizon');
 return values=>{
  const primary=form.elements.namedItem('weather-primary').value;
  if(primary==='local'&&item.localStation||primary==='radar'&&item.radar)values.weatherPrimary=primary;
  else delete values.weatherPrimary;
  values.today=today.value;
  if(forecast.value)values.forecastLayout=forecast.value;
  else delete values.forecastLayout;
 };
}

/** Keep the forecast, station and radar choices independent in the source inspector. */
function weatherTemplateEditor(initialSection='forecast'){
 const source=key=>`<div class="weather-location">
  <button type="button" data-weather-page-source="${key}">${esc(studioT(key==='forecast'?'Kies weerbron voor voorspellingen':'Kies een weerbron'))}</button>
  <span data-weather-page-source-name="${key}"></span><span data-weather-page-source-origin="${key}"></span></div>`;
 const current=`<div class="weather-source-fields">${source('current')}
  <div><button type="button" data-weather-disable-current>${esc(studioT('Scherm Nu uitschakelen'))}</button></div></div>`;
 const forecast=`<div class="weather-source-fields">${source('forecast')}</div>`;
 const radar=`<div class="weather-source-fields">${source('radar')}${weatherLayoutField('radar','Indeling regenradar',WeatherTemplates.available({radar:true}))}</div>`;
 return screenEditorSections('weather-source',[['forecast','Weersvoorspelling',forecast],['current','Actuele weersgegevens',current],['radar','Regenradar',radar]],{initialSection})+`
 <div class="page-template-preview" data-weather-template-preview aria-hidden="true"></div>`;
}

/** Render supported presets with sample readings only when the picker is opened. */
async function chooseWeatherLayout(field,button,look,automatic){
 try{await ensureVisualExamples();}catch(error){toast(error.message);return;}
 if(!button.isConnected||button.disabled)return;
 const example=visualExamplesReady();
 const dialog=document.createElement('dialog');
 dialog.className='weather-layout-picker';
 dialog.setAttribute('aria-labelledby','weather-layout-title');
 const choices=Array.from(field.options).filter(option=>!option.disabled);
 dialog.innerHTML=`<div class="modalhead"><h2 id="weather-layout-title">${esc(button.parentElement.firstElementChild.textContent)}</h2>
  <button type="button" data-close-layout>${esc(studioT('Sluiten'))}</button></div>
  <div class="date-time-template-grid">${choices.map(option=>`<button type="button" class="date-time-template" aria-pressed="${field.value===option.value}" data-layout-value="${esc(option.value)}">
  <span aria-hidden="true">${example.templateWeather(option.value||automatic,look)}</span>${esc(option.textContent)}</button>`).join('')}</div>`;
 dialog.addEventListener('click',event=>{
  const choice=event.target.closest('[data-layout-value]');
  if(choice){
   field.value=choice.dataset.layoutValue;
   field.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(choice||event.target.closest('[data-close-layout]'))dialog.close();
 });
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 dialog.showModal();
}

/** Keep layout choices local to their source and preview the last edited view. */
function bindWeatherTemplateEditor(form,item,readAppearance){
 const container=form.querySelector('[data-page-template-kind="weather"]');
 const radarLayout=form.elements.namedItem('weather-radar');
 const sectionViews={radar:'radar',current:'local',forecast:'today'};
 let preview=sectionViews[container.querySelector('details[open]')?.dataset?.screenSection];
 radarLayout.value=item.radarLayout||'rain-next-chart';
 const kind=form.elements.namedItem('kind');
 let today=item.today||'weather-adaptive',forecastLayout=item.forecastLayout;
 const predicts=source=>WeatherTemplates.available(source).some(layout=>layout.daily);
 const original=WeatherTemplates.storedPageSource(item.forecast,false);
 const legacy=original&&!item.localStation&&!predicts(original)&&weatherCurrentSource(original);
 const refreshRadar=bindWeatherLayout(radarLayout,container,readAppearance);
 const taggedSource=source=>{
  const saved=WeatherTemplates.pageSource(source);
  const controller=studioSourceController(saved.id)||studioEditingController();
  return controller==='desktop'?saved:{...saved,studioController:controller};
 };
 const weatherOrigin=source=>controllerConnections[source?.studioController]?source.studioController:studioSourceController(source?.id);
 const weatherLocked=source=>Boolean(weatherOrigin(source)&&weatherOrigin(source)!==studioEditingController());
 const disableCurrent=container.querySelector('[data-weather-disable-current]');
 let primary=item.weatherPrimary||(legacy?'local':undefined);
 // A saved station-only page and a copied template already own their source choices.
 const sources={current:item.localStation||(legacy?item.forecast:null),forecast:legacy?null:item.forecast||null,radar:item.radar||null};
 if(!item.id&&!sources.current&&!sources.forecast&&!sources.radar){
  const homey=catalog.homey!==false&&(!configuration?.homeyConnection||configuration.homeyConnection.connected===true);
  const available=WeatherTemplates.sources(catalog);
  const forecasts=available.filter(source=>weatherSelectionMatches(source,{radar:false,forecastOnly:true}));
  const homeyDefault=homey&&forecasts.find(source=>source.id===WeatherTemplates.homeyDefaultId);
  const forecast=homeyDefault||forecasts.find(source=>source.provider==='Open-Meteo')||
   forecasts.find(source=>homey||catalog.nativeHomeAssistant||studioSourceController(source.id)==='home-assistant');
  if(forecast)sources.forecast=taggedSource(forecast);
  const radar=!homeyDefault&&forecast&&available.find(source=>source.provider==='Buienradar GPS'&&source.name===forecast.name);
  if(radar)sources.radar=taggedSource(radar);
 }
 const read=()=>({today,forecast:sources.forecast,radar:sources.radar,
  ...(sources.current?{localStation:sources.current}:{}),
  ...(primary?{weatherPrimary:primary}:{}),
  ...(forecastLayout?{forecastLayout}:{}),
  ...(radarLayout.value!=='rain-next-chart'?{radarLayout:radarLayout.value}:{})});
 const nameIfBlank=()=>{
  const field=form.elements.namedItem('name');
  if(!field.value.trim())field.value=studioT('Weer');
 };
 const draw=()=>{
  const template={id:'weather-preview',kind:'weather',weatherActions:item.weatherActions,appearance:readAppearance('weather'),...read()};
  const active=WeatherTemplates.pageViews(template).some(tab=>tab.id===preview)?preview:undefined;
  const target=container.querySelector('[data-weather-template-preview]');
  target.innerHTML=weatherPagePreview(panel()||{count:3},{id:template.id},template,true,false,active);
  // Paint from the saved fields first. Only the displayed measurements need live values.
  if(catalog.selectiveLive&&!catalog.complete){
   const readings=new Set([...target.querySelectorAll('[data-preview-source]')].map(node=>node.dataset.previewSource));
   const missing=[...readings].filter(source=>source&&capabilityFor({source})?.value===undefined);
   if(missing.length)void refreshControllerValues(missing).catch(()=>{});
  }
 };
 const update=()=>{
  if(form.id==='compose-source-form')form.dispatchEvent(new Event('source-update'));
  const forecastSource=WeatherTemplates.storedPageSource(sources.forecast,false);
  radarLayout.disabled=!sources.radar;
  refreshRadar();
  if(forecastSource&&sources.forecast!==item.forecast){
   const offered=new Set(WeatherTemplates.available(forecastSource).map(layout=>layout.id));
   if(!offered.has(forecastLayout))forecastLayout=undefined;
   if(!offered.has(today))today='weather-adaptive';
  }
  for(const [key,source] of Object.entries(sources)){
   const saved=key==='forecast'?forecastSource:WeatherTemplates.storedPageSource(source,key==='radar');
   container.querySelector(`[data-weather-page-source-name="${key}"]`).textContent=
    source?`${studioT(saved?.provider||'')} · ${source.name}`:studioT(key==='current'?'Geen apart scherm':'Kies een weerbron');

   const locked=weatherLocked(source);
   container.querySelector(`[data-weather-page-source="${key}"]`).disabled=locked;
   container.querySelector(`[data-weather-page-source-origin="${key}"]`).innerHTML=studioSourceBadge(weatherOrigin(source),locked);
  }
  disableCurrent.parentElement.hidden=!sources.current||weatherLocked(sources.current);
  draw();
 };
 const nameWeatherPage=()=>{if(kind.value==='weather')nameIfBlank();};
 kind.addEventListener('change',nameWeatherPage);
 nameWeatherPage();
 container.addEventListener('click',event=>{
  const button=event.target.closest('[data-weather-page-source]');
  if(!button)return;
  const key=button.dataset.weatherPageSource;
  if(weatherLocked(sources[key]))return;
  // Closing a modal or hiding Studio may have released the device catalogue since this form opened.
  void openWithEditorCatalogue(button,()=>openWeatherTemplates({
   radar:key==='radar',forecastOnly:key==='forecast',currentOnly:key==='current',id:sources[key]?.id,
   select:source=>{
    if(!form.isConnected)return;
    sources[key]=taggedSource(source);
    preview=key==='current'?'local':key==='radar'?'radar':'today';
    nameIfBlank();
    update();
   }
  }),ensureEditorCatalogue);
 });
 for(const section of container.querySelectorAll('details[data-screen-section]')){
  section.addEventListener('toggle',()=>{
   if(!section.open)return;
   const view=sectionViews[section.dataset.screenSection];
   if(preview!==view){preview=view;draw();}
  });
 }
 disableCurrent.addEventListener('click',()=>{
  sources.current=null;
  if(primary==='local')primary=undefined;
  preview=primary||'today';
  update();
 });
 radarLayout.addEventListener('change',()=>{preview='radar';update();});
 form.addEventListener('template-look-change',()=>{if(kind.value==='weather')draw();});
 update();
 return {read,problem:()=>!sources.forecast&&!(item.id&&(sources.current||sources.radar))?'Kies een weerbron.':null};
}

/** Show each weather icon once, keeping measurement, button and condition overrides independent. */
function weatherAppearanceControls(){
 const keys=DevicePages.appearanceIconFields('weather');
 const fields=prefix=>keys.filter(key=>key.startsWith(prefix)).map(key=>{
  const icon=key.slice(prefix.length);
  const name=key==='metric-weather-clear-day'?'Zonnestraling':IconLibrary.get(icon).name;
  return {key,icon,name};
 });
 const groups=[['Meetwaarden',fields('metric-')],['Knoppen',WeatherTemplates.pageControls],['Weerbeeld',fields('condition-')]];
 return groups.flatMap(([heading,controls])=>controls.map((control,index)=>index?control:{...control,heading}));
}

/** Edits and previews the icons and named palette colors supported by each template. */
function bindPageTemplateAppearance(form,item){
 const group=form.querySelector('[data-template-appearance]');
 const kind=form.elements.namedItem('kind');
 const stored=new Map([[item.kind,{...item.appearance}]]);
 let coverGroup;
 const labels={
  background:'Schermachtergrond',text:'Tekstkleur',card:'Kaartachtergrond',cardOn:'Kaartachtergrond actief',
  banner:'Urgente meldingsbalk',buttonBackground:'Knopachtergrond',
  buttonText:'Tekstkleur knoplabels',buttonIcon:'Kleur knopiconen',
  keyText:'Tekstkleur knoplabels',keyIcon:'Kleur knopiconen',
  keyTextOn:'Knoptekst actief',keyIconOn:'Knopicoon actief',
  keyTextOff:'Knoptekst inactief',keyIconOff:'Knopicoon inactief',
  on:'Kleur actief',off:'Kleur inactief',icon:'Apparaaticoontje',iconOn:'Icoon actief',iconOff:'Icoon inactief',
  batteryLow:'Accukleur laag',batteryMiddle:'Accukleur midden',batteryHigh:'Accukleur hoog',
  title:'Energie',gridImport:'Netafname',gridExport:'Teruglevering',solar:'Zonnepanelen',prices:'Kleur stroomprijzenknop',battery:'Accu laden',batteryDischarge:'Accu ontladen',back:'Terug',
 };
 const defaultIcons={
  lamp:['room-living','bulb-on','bulb'],media:['speaker','play','pause'],
 };
 const change=()=>form.dispatchEvent(new Event('template-look-change'));
 const read=type=>stored.get(type)||{};
 const draw=()=>{
  const type=kind.value;
  group.hidden=!DevicePages.templateAppearance(type);
  if(group.hidden){group.innerHTML='';return;}
  const current=read(type);
  const defaults=ColorPalette.templateColors[type];
  const named=ColorPalette.colors(state);
  const options=named.map(color=>({value:color.id,name:paletteColorName(color)}));
  const style=DevicePages.templateStyle({kind:type,appearance:current},state);
  // The default swatch follows the inherited colour, including existing player overrides.
  const inherited={};
  if(type==='media'){
   const base={...style,keyIconOn:null,keyIconOff:null};
   inherited.keyIcon=DevicePages.mediaOverviewButtonFace('speaker',false,base).color;
   const active=DevicePages.mediaOverviewButtonFace('speaker',true,base).color;
   inherited.keyText=inherited.keyIcon;
   inherited.keyTextOn=style.keyText||active;
   inherited.keyTextOff=style.keyText||inherited.keyIcon;
   inherited.keyIconOn=style.keyIcon||active;
   inherited.keyIconOff=style.keyIcon||inherited.keyIcon;
  }
  const colorField=key=>{
   const fallback=inherited[key]||ColorPalette.templateColor(state,defaults[key]);
   const defaultEntry=!inherited[key]&&named.find(color=>color.id===ColorPalette.templateColorId(state,defaults[key]));
   const legacy=current[key]&&named.find(color=>color.color.toUpperCase()===current[key].toUpperCase());
   const selected=current[key+'Id']||legacy?.id||(current[key]?'@legacy':'');
   const choices=[{value:'',name:defaultEntry?`${studioT('Standaard')} · ${paletteColorName(defaultEntry)}`:studioT('Standaard')}];
   if(selected==='@legacy')choices.push({value:'@legacy',name:studioT('Bestaande kleur')});
   const label=key==='off'&&['waste','charger','list','detail'].includes(type)?'Secundaire tekstkleur':
    key==='on'&&['list','detail'].includes(type)?'Accentkleur':labels[key];
   return palettePickerField(studioT(label),
    `data-appearance-color="${key}" data-palette-fallback="${esc(fallback)}"`,selected,[...choices,...options],
    ColorPalette.fieldColor(state,current,key,fallback));
  };
  const batteryColors=new Set(type==='energy'?DevicePages.batteryLevelStops.map(([key])=>key):[]);
  const fields=DevicePages.appearanceColors[type].filter(key=>!batteryColors.has(key)).map(colorField);
  const swatches=form.querySelector('[data-lamp-colors]');
  if(swatches&&(type==='lamp'||Object.hasOwn(deviceCardTypes,type))){
   swatches.innerHTML=['background','cardOn','on','next','back']
    .map(key=>`<i style="background:${esc(style[key])}"></i>`).join('');
  }
  // Device-specific variants share a selector. Weather settings apply across all views.
  let selector='',iconFields,weatherControls;
  if(type==='incidents')iconFields=DevicePages.incidentIconFields;
  if(type==='waste'){
   const names={titleIcon:'Paginatitel',gftIcon:'GFT',pmdIcon:'PMD',paperIcon:'Papier',glassIcon:'Glas',
    textileIcon:'Textiel',restIcon:'Restafval',otherIcon:'Overig',moreIcon:'Meer…',backIcon:'Terug'};
   const defaults={titleIcon:WasteTemplates.icon,moreIcon:'next',backIcon:'back'};
   iconFields=DevicePages.appearanceIconFields(type).map(key=>({key,name:names[key],icon:defaults[key]||'waste-'+key.slice(0,-4)}));
  }
  if(type==='weather')weatherControls=weatherAppearanceControls();
  if(['cover','media','heat'].includes(type)){
   const groups=DevicePages[type+'IconGroups'];
   const selected=coverGroup||(form.hasAttribute('data-compose-options')&&typeof page==='function'&&page()?.devices?.[0]?.coverType);
   const active=groups.find(entry=>entry.type===selected)||groups[0];
   iconFields=active.fields;
   selector=`<label class="field" style="grid-column:1/-1"><span>${studioT('Iconen voor')}</span><select data-cover-icon-group>${
    groups.map(entry=>`<option value="${entry.type}"${active===entry?' selected':''}>${studioT(entry.name)}</option>`).join('')
   }</select></label>`;
  }
  const keys=weatherControls?.map(control=>control.key||control.id+'Icon')||iconFields?.map(field=>field.key)||DevicePages.appearanceIconFields(type);
  // Preview thermostat activity and modes with the same colours as their panel icons.
  const activityColors=type==='heat'?Object.fromEntries(DevicePages.heatActivityChoices({},style)
   .map(face=>[face.value+'Icon',face.color])):null;
  const choices=keys.map((key,index)=>{
   const cover=type==='car'?DevicePages.car.icons[key]:iconFields?.[index];
   const control=weatherControls?.[index];
   const face=style.energyFaces?.[key]||style.chargerFaces?.[key];
   const inherited=type==='media'&&(['tvIcon','speakerIcon'].includes(key)?current.icon:
    ['groupButtonIcon','groupBadgeIcon','groupTitleIcon','linkIcon'].includes(key)?current.groupIcon:null);
   const icon=type==='charger'&&key==='cancelIcon'&&!face.icon&&typeof panel==='function'&&panel()?
    DevicePages.chargerKeys(panel(),{...item,appearance:current}).find(entry=>entry.cancel).icon:
    cover&&type!=='cover'?current[key]||inherited||cover.icon:cover?(cover.device?DevicePages.coverStateIcon(cover.device,cover.id,style):DevicePages.coverControlIcon(cover.id,style)):
    face?face.icon:current[key]||(control?control.icon:defaultIcons[type][index]);
   const heatColor=type==='heat'&&key.endsWith('ModeIcon')?
    DevicePages.heatModeFace(key.slice(0,-'ModeIcon'.length),true,style).color:activityColors?.[key];
   const color=cover?heatColor||(type==='car'?cover.color:style.accent):face?.color||(control?(control.id==='back'?style.back:style.buttonIcon):[style.off,style.on,style.off][index]);
   const name=cover?(cover.name.endsWith('%')?cover.name:studioT(cover.name)):control||face?studioT('Icoon voor ⟦0⟧',{0:studioT((control||face).name)}):studioT(labels[key]);
   const symbol=face?.svg?`<img class="builtin-icon" alt="" src="data:image/svg+xml;charset=utf-8,${esc(encodeURIComponent(face.svg))}">`:
    face?.glyph?`<span class="builtin-icon" style="color:${esc(color)}">${esc(face.glyph)}</span>`:
    icon?iconImage(icon,color):studioT('Automatisch');
   const section=control?.heading||cover?.heading;
   const heading=section?`<h4 class="weather-icon-heading">${esc(studioT(section))}</h4>`:'';
   return `${heading}<div class="field"><span>${name}</span><div class="row">
    <button type="button" class="icon-value-picker" data-appearance-icon="${key}" aria-label="${esc(name)}" aria-haspopup="dialog">
    ${symbol} ${studioT('Icoon wijzigen')}</button>
    ${current[key]?`<button type="button" data-reset-appearance-icon="${key}">${studioT('Standaardicoon herstellen')}</button>`:''}</div></div>`;
  });
  const sections=[['colors','Kleuren',fields.join('')]];
  if(type==='energy'){
   const levels=DevicePages.batteryThresholds(current);
   const names=['Laag accupeil (%)','Midden accupeil (%)','Hoog accupeil (%)'];
   const rows=DevicePages.batteryLevelStops.map(([key],index)=>{
    const input=`<input type="number" min="0" max="100" step="1" data-battery-threshold="${key}At" value="${levels[index]}">`;
    return `<div class="battery-level-row">${pageTemplateField(names[index],input)}${colorField(key)}</div>`;
   });
   sections.push(['battery','Accuniveau',rows.join('')]);
  }
  if(choices.length)sections.push(['icons','Iconen',selector+choices.join('')]);
  const grids=sections.map(([key,label,html])=>[key,label,`<div class="page-appearance-grid">${html}</div>`]);
  const prefix=form.hasAttribute('data-compose-options')?'compose-':'';
  const reset=prefix?'':`<button type="button" data-reset-appearance>${studioT('Standaardvormgeving herstellen')}</button>`;
  if(group.hasAttribute?.('data-module-sections')){
   const currentSection=group.querySelector('details[open]')?.dataset.screenSection;
   const firstDraw=!group.firstElementChild&&!form.querySelector('details');
   group.innerHTML=screenEditorSections('template',grids,{openFirst:firstDraw,initialSection:currentSection});
  }else{
   group.innerHTML=`<legend>${studioT('Vormgeving')}</legend>`+grids.map(([key,label,html])=>
    `<section class="page-appearance-section" aria-labelledby="${prefix}appearance-${key}">
     <h3 id="${prefix}appearance-${key}">${studioT(label)}</h3>${html}</section>`).join('')+reset;
  }
 };
 group.addEventListener('change',event=>{
  const field=event.target,key=field.dataset.appearanceColor,threshold=field.dataset.batteryThreshold;
  if(field.dataset.coverIconGroup!==undefined){
   coverGroup=field.value;
   draw();
   group.querySelector('[data-cover-icon-group]')?.focus();
   return;
  }
  if(threshold){
   const current={...read(kind.value)};
   if(field.value==='')delete current[threshold];
   else current[threshold]=field.valueAsNumber;
   stored.set(kind.value,current);
   change();
   return;
  }
  if(!key)return;
  const current={...read(kind.value)};
  delete current[key];
  delete current[key+'Id'];
  if(field.value&&field.value!=='@legacy')current[key+'Id']=field.value;
  stored.set(kind.value,current);
  draw();
  change();
  group.querySelector(`[data-appearance-color="${key}"]`)?.closest('.palette-select').querySelector('[data-palette-open]')?.focus();
 });
 group.addEventListener('click',event=>{
  const pick=event.target.closest('[data-appearance-icon]');
  const reset=event.target.closest('[data-reset-appearance-icon]');
  const type=kind.value;
  if(pick){
   const key=pick.dataset.appearanceIcon;
   openIconPicker('template-appearance',icon=>{
    if(!group.isConnected||kind.value!==type)return;
    stored.set(type,{...read(type),[key]:icon});
    draw();
    change();
    group.querySelector(`[data-appearance-icon="${key}"]`)?.focus();
   });
  }else if(reset){
   const key=reset.dataset.resetAppearanceIcon;
   const current={...read(type)};
   delete current[key];
   stored.set(type,current);
   draw();
   change();
   group.querySelector(`[data-appearance-icon="${key}"]`)?.focus();
  }else if(event.target.closest('[data-reset-appearance]')){
   stored.set(type,{});
   draw();
   change();
   group.querySelector('[data-reset-appearance]')?.focus();
  }
 });
 kind.addEventListener('change',()=>{draw();change();});
 draw();
 return read;
}

/** Prefer the controller’s grid suggestion for new energy pages while preserving saved sources. */
function energyTemplateEditor(item){
 const manual=(catalog.devices||[]).filter(device=>device.id!==DevicePages.solarId).flatMap(device=>device.capabilities.filter(cap=>
  cap.getable&&cap.type==='number'&&/^(w|kw|mw)$/i.test(cap.units||'')&&device.id+'|'+cap.id!==DevicePages.gridPowerSource)
  .map(cap=>({id:device.id+'|'+cap.id,name:device.name+' · '+cap.title})));
 const savedManual=!item.automaticGrid&&item.gridSource;
 if(savedManual&&!manual.some(source=>source.id===savedManual))
  manual.push({id:savedManual,name:savedManual});
 const automatic=item.automaticGrid||catalog.gridPower?.gridSource;
 const current=savedManual||(automatic?'automatic':'');
 const choices=automatic?[{id:'automatic',name:studioT('Automatisch via Energie')},...manual]:manual;
 const options=templateSourceOptions(choices,current,'Kies je actuele stroomafname en teruglevering');
 const sections=screenEditorSections('energy-source',[
  ['grid','Netvermogensbron',`<label class="field"><span class="sr-only">${studioT('Netvermogensbron')}</span>
   <select name="grid-source">${options}</select></label>
  <div data-grid-reverse-control hidden>
   <label class="toggleline"><input type="checkbox" name="grid-reverse" disabled ${item.reverseGrid&&!item.automaticGrid?'checked':''}>
    ${studioT('Negatief vermogen is netafname')}</label>
  </div>`],
  ['solar','Zonnepanelen',`<div data-energy-solar-rows></div>
   <button type="button" data-energy-solar-add>${studioT('Zonne-installatie toevoegen')}</button>`],
  ['battery','Accu’s',batteryTemplateFields(item)],
  ['charger','Laadpaalvermogen',`<label class="field"><span class="sr-only">${studioT('Laadpaalvermogen')}</span>
   <select name="energy-charger-power">${templateSourceOptions(
   energySourceChoices(energySourceOptions(cap=>DevicePages.solarUnit('power',cap.units)),item.chargerPower),
   item.chargerPower,catalog.homey===true?'Automatisch via Energie':'Geen')}</select></label>`],
  ['prices','Stroomprijzen',`${DevicePages.energyPriceFields.map(([name,label])=>{
    const amount=String(item[name]??'');
    const value=studioLanguage==='en'?amount:amount.replace('.',',');
    const placeholder=name==='energyVatPercent'?` placeholder="${DevicePages.defaultEnergyVatPercent}"`:'';
    const input=pageTemplateField(label,`<input type="text" inputmode="decimal" name="${name}" value="${esc(value)}"${placeholder}>`);
    if(name!=='energyTaxCtPerKwh')return input;
    const excludesVat=item[DevicePages.energyTaxBasis]??(item.energyTaxCtPerKwh===undefined);
    return input+pageTemplateField('Btw op energiebelasting',`<select name="${DevicePages.energyTaxBasis}">
     <option value="yes" ${excludesVat?'selected':''}>${studioT('Bedrag exclusief btw')}</option>
     <option value="no" ${excludesVat?'':'selected'}>${studioT('Bedrag inclusief btw')}</option>
    </select>`);
   }).join('')}
   <p>${studioT('Laat alle bedragen en het btw-percentage leeg voor de kale marktprijs. Bij ingevulde kosten gebruikt Studio standaard 21% btw. De btw geldt voor de marktprijs en voor energiebelasting die je exclusief btw invoert.')}</p>
   <button type="submit" class="primary" data-template-price-save>${studioT('Sjabloon bewaren')}</button>
   <div data-template-price-preview></div>`]
 ]);
 return `${sections}
  <div data-template-energy-preview></div>
  <div data-template-battery-preview></div>`;
}

function energySourceOptions(accept){
 return (catalog.devices||[]).flatMap(device=>device.capabilities.filter(cap=>
  cap.getable&&cap.type==='number'&&DevicePages.energySensor(device.id+'|'+cap.id)&&accept(cap))
  .map(cap=>({id:device.id+'|'+cap.id,name:device.name+' · '+cap.title,device:device.name,daily:cap.id==='meter_power.daily'})));
}
function energySourceChoices(choices,current){
 return current&&!choices.some(option=>option.id===current)?[...choices,{id:current,name:current}]:choices;
}
/** Name each repeated solar control so FormData tracks row edits, additions and removals. */
function bindSolarTemplate(form,item,refresh){
 const rows=form.querySelector('[data-energy-solar-rows]');
 const add=form.querySelector('[data-energy-solar-add]');
 const options=kind=>energySourceOptions(cap=>DevicePages.solarUnit(kind,cap.units));
 const power=options('power'),today=options('today');
 const updateAdd=()=>{add.disabled=rows.children.length>=DevicePages.MAX_SOLAR;};
 const row=(installation={})=>{
  const node=document.createElement('div');
  node.className='row energy-solar-source';
  node.dataset.solarPower=installation.power||'';
  node.innerHTML=`
   ${panelCaptionField('Naam',`<input name="solar-name" data-solar-name maxlength="60" value="${esc(installation.name||'')}">`)}
   ${pageTemplateField('Opwek nu',`<select name="solar-power" data-solar-power>${templateSourceOptions(energySourceChoices(power,installation.power),installation.power,'Kies het actuele vermogen van je zonnepanelen')}</select>`)}
   ${pageTemplateField('Opwek vandaag',`<select name="solar-today" data-solar-today>${templateSourceOptions(energySourceChoices(today,installation.today),installation.today)}</select>`)}
   <button type="button" class="danger" data-solar-remove aria-label="${esc(studioT('Verwijderen'))}">${studioTrashIcon()}</button>`;
  rows.append(node);
  for(const select of node.querySelectorAll('select'))bindTemplateSourceSelect(select);
  updateAdd();
 };
 for(const installation of item.solar||[])row(installation);
 add.addEventListener('click',()=>{
  row();
  rows.lastElementChild.querySelector('[data-solar-power]').focus();
 });
 rows.addEventListener('click',event=>{
  const button=event.target.closest('[data-solar-remove]');
  if(!button)return;
  button.closest('.energy-solar-source').remove();
  updateAdd();
  add.focus();
  refresh();
 });
 rows.addEventListener('change',event=>{
  if(event.target.matches('[data-solar-power]')){
   const source=power.find(option=>option.id===event.target.value);
   const current=event.target.closest('.energy-solar-source');
   const name=current.querySelector('[data-solar-name]');
   if(!name.value.trim())name.value=source?.device?.slice(0,60)||'';
   const energy=current.querySelector('[data-solar-today]');
   const previousDevice=current.dataset.solarPower.split('|')[0];
   const previouslySuggested=today.find(option=>option.daily&&option.id.startsWith(previousDevice+'|'))?.id;
   if(!energy.disabled&&(!energy.value||energy.value===previouslySuggested)){
    const nextDevice=source?.id.split('|')[0];
    energy.value=today.find(option=>option.daily&&option.id.startsWith(nextDevice+'|'))?.id||'';
   }
   current.dataset.solarPower=event.target.value;
  }
  refresh();
 });
 return ()=>Array.from(rows.children,node=>({
  name:node.querySelector('[data-solar-name]').value.trim(),
  power:node.querySelector('[data-solar-power]').value,
  today:node.querySelector('[data-solar-today]').value||null,
 })).filter(item=>item.power);
}

/** Include battery settings in the same form comparison as the grid source. */
function batteryTemplateFields(item){
 const current=item.battery||{};
 const supportsEnergy=catalog.homey!==false||catalog.nativeHomeAssistant===true||current.mode==='auto';
 const modes=[{id:'',name:studioT('Geen')},
  ...(supportsEnergy?[{id:'auto',name:studioT('Automatisch via Energie')}]:[]),
  {id:'manual',name:studioT('Kies een totaalsensor')}];
 const power=energySourceOptions(cap=>DevicePages.solarUnit('power',cap.units));
 const level=energySourceOptions(cap=>String(cap.units||'').trim()==='%');
 const choices=(options,value,placeholder)=>templateSourceOptions(energySourceChoices(options,value),value,placeholder);
 return `<div data-energy-battery>
  ${pageTemplateField('Accubron',`<select name="battery-mode" data-battery-field="mode">${modes.map(mode=>
   `<option value="${mode.id}" ${mode.id===(current.mode||'')?'selected':''}>${esc(mode.name)}</option>`).join('')}</select>`)}
  <div class="energy-battery-fields" data-battery-manual hidden>
   ${pageTemplateField('Totaal accuvermogen',`<select name="battery-power" data-battery-field="power">${choices(power,current.power,'Kies een vermogenssensor')}</select>`)}
   ${pageTemplateField('Aparte bron voor ontladen',`<select name="battery-discharge-power" data-battery-field="dischargePower">${choices(power,current.dischargePower)}</select>`)}
   <label class="toggleline"><input type="checkbox" name="battery-reverse" data-battery-field="reverse" ${current.reverse?'checked':''}>
    ${studioT('Negatief vermogen is laden')}</label>
  </div>
  <div data-battery-level hidden>
   ${pageTemplateField('Totaal laadpercentage',`<select name="battery-level" data-battery-field="level">${choices(level,current.level)}</select>`)}
  </div>
 </div>`;
}

function bindBatteryTemplate(form,refresh){
 const fields=form.querySelector('[data-energy-battery]');
 const control=key=>fields.querySelector(`[data-battery-field="${key}"]`);
 const value=key=>control(key).value;
 for(const key of ['power','dischargePower','level'])bindTemplateSourceSelect(control(key));
 const update=()=>{
  const mode=value('mode'),separate=Boolean(value('dischargePower'));
  control('mode').disabled=['power','dischargePower','level'].some(key=>control(key).disabled);
  fields.querySelector('[data-battery-manual]').hidden=mode!=='manual';
  fields.querySelector('[data-battery-level]').hidden=!mode;
  control('level').options[0].textContent=studioT(mode==='auto'?'Automatisch via Energie':'Geen');
  control('reverse').disabled=separate;
  control('reverse').closest('label').hidden=separate;
  control('power').closest('label').firstElementChild.textContent=studioT(separate?'Totaal laadvermogen':'Totaal accuvermogen');
 };
 fields.addEventListener('change',()=>{update();refresh();});
 update();
 return ()=>{
  const mode=value('mode'),level=value('level')||null;
  if(mode==='auto')return {mode,level};
  if(mode!=='manual')return null;
  const dischargePower=value('dischargePower')||null;
  return {mode,level,power:value('power'),dischargePower,reverse:!dischargePower&&control('reverse').checked};
 };
}

/** Renders the waste page using the same elements the panel compiler receives. */
function wastePagePreview(p,pg,template,compact,interactive){
 const look=DevicePages.templateStyle(template,state);
 const moreSource=WasteTemplates.overflowSource(template);
 const hasMore=Boolean(capabilityFor({source:moreSource})?.value);
 const showingMore=hasMore&&interactive&&activePreviewSubview(p,pg)==='waste:more';
 const elements=WasteTemplates.elements(template,studioT,showingMore?1:0,look);
 const sources=new Set([moreSource,...elements.map(element=>element.source).filter(Boolean)]);
 const back=DevicePages.layout(p).back||2;
 const entries={[back]:[showingMore?'waste:overview':'back',studioT('Terug'),look.backIcon||'back','#FFC38D','icon-only']};
 if(hasMore&&!showingMore)entries[back-1]=[interactive?'waste:more':'',studioT('Meer…'),look.moreIcon||'next',look.off];
 return `<div class="device ${compact?'compact':''}" data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview
   data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id)}"
   data-device-preview-interactive="${interactive?'true':'false'}" data-waste-more-source="${esc(moreSource)}" data-waste-more="${hasMore}" data-preview-sources="${esc([...sources].join(' '))}">
  ${screenHTML({id:pg.id,elements},undefined,{navigation:interactive,background:look.background})}
  ${templateShortcutBars(p,pg,entries,interactive,false,{historyBack:true,leds:false})}
 </div>`;
}

/** Only expose vehicle switch commands owned by the active controller. */
function carPreviewAction(key){
 if(!key.action||!(catalog.homey||catalog.nativeHomeAssistant)||studioActionLocked(key.action))return '';
 return key.action;
}

/** Draw a vehicle and its optional charge view from the compiled page model. */
function carPagePreview(p,pg,template,compact,interactive){
 const look=DevicePages.templateStyle(template,state);
 const detail=interactive&&DevicePages.car.detail(template)&&activePreviewSubview(p,pg)==='car:charge';
 const elements=DevicePages.car.elements({...template,name:pg.name||template.name},studioT,detail,look,p);
 const keys=DevicePages.car.keys(p,template);
 const goal=keys.find(k=>k.role==='target')?.carGoal;
 const entries={};
 for(const key of keys)if(key.button>2&&key.gesture==='click'){
  const action=key.back?'back':key.view?'car:charge':key.role==='target'?'car:target':carPreviewAction(key);
  const pending=key.role==='target'&&carPreviewTargets.get(template);
  const label=pending?pending.level+'%':key.carGoal?DevicePages.car.targetCaption({...key,carLabel:studioT(key.name)},
   capabilityFor({source:key.carGoal})?.value):studioT(key.name);
  entries[key.button]=[action,label,key.icon,key.color,key.back?'icon-only':undefined,undefined,look.text];
 }
 const sources=[...new Set([...elements.map(e=>e.source),goal].filter(Boolean))];
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)} data-device-page-preview
  data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id||'')}" data-label-position="${esc(pg.buttonLabelPosition||'')}"
  data-device-preview-interactive="${interactive?'true':'false'}" data-preview-sources="${esc(sources.join(' '))}">
  ${screenHTML({id:pg.id,elements},undefined,{navigation:interactive,mapPage:pg,background:look.background})}
  ${templateShortcutBars(p,pg,entries,interactive,false,{historyBack:true,leds:false})}
 </div>`;
}

/** Previews the charging schedule with the same palette as the panel. */
function chargerPagePreview(p,pg,template,compact,interactive){
 const look=DevicePages.templateStyle(template,state);
 const active=interactive&&catalog.homey===true;
 const keys=DevicePages.chargerKeys(p,template);
 const clicks=keys.filter(key=>key.gesture==='click');
 const entries=Object.fromEntries(clicks.map(key=>[key.button,
  [active?key.action||'back':'',DevicePages.fitChargerLabel(studioT(key.name)),key.icon,key.color,key.back?'icon-only':undefined]]));
 const elements=DevicePages.chargerElements(template,studioT,keys,look);
 const forcedSource=template.device+'|'+DevicePages.chargerForcedCapability;
 const forced=capabilityFor({source:forcedSource})?.value===true;
 const buttonHTML=(key,body,cls)=>active&&key?
  `<button class="${cls}" type="button" data-action="simulate-button" data-value="${esc(key.action||'back')}"
    ${key.cancel?`data-charger-cancel="${esc(forcedSource)}"${forced?'':' hidden'}`:''}
    aria-label="${esc(studioT(key.name))}">${body}</button>`:
  `<span class="${cls}" aria-hidden="true">${body}</span>`;
 const mapKey=(side,ring,cls)=>{
  const key=clicks.find(key=>key.button===side+1);
  const liveLED=key?.cancel&&panelMainDisplayRgb(p)&&previewFirmwareSupports(p,DevicePages.LIVE_SCREEN_LED_BUILD);
  const face=liveLED?`<span class="button-led-preview${forced?' is-lit':''}" data-charger-cancel-led
   style="--button-led-color:${key.ledColor}" aria-hidden="true"></span>`:ring;
  return buttonHTML(key,face,cls);
 };
 const sources=elements.map(element=>element.source).filter(Boolean);
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview
   data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id)}"
   data-preview-sources="${esc(sources.join(' '))}">
  ${screenHTML({id:pg.id,elements},undefined,{navigation:active,mapKey,background:look.background})}
  ${templateShortcutBars(p,pg,entries,interactive,false,{historyBack:true,simulate:true,customText:'#F3F7F8',leds:false})}
  ${active?keys.filter(key=>key.gesture!=='click').map(key=>buttonHTML(key,
   `${iconImage(key.icon,key.color)} ${esc(studioT(key.name))}`,'')).join(''):''}</div>`;
}

/** Resolve the same firmware-dependent energy controls for editing and simulation. */
function energyPreviewControls(p,pg,template){
 const details=DevicePages.energyDetailViews(template,(catalog.homey!==false||catalog.nativeHomeAssistant)&&previewFirmwareSupports(p,DevicePages.PRICE_CHART_BUILD)?Infinity:0);
 const look=DevicePages.templateStyle(template,state);
 const chargerLink=DevicePages.energyChargerLink(state,p,pg);
 const keys=DevicePages.energyKeys(p,pg,look,details,previewHasViewHistory(p),previewHasTemplateHome(p),chargerLink,state);
 if(chargerLink)keys.push(DevicePages.energyChargerKey(chargerLink,look));
 return {details,keys,look};
}

function energyPagePreview(p,pg,template,compact,interactive,exampleView){
 const {details,keys,look}=energyPreviewControls(p,pg,template);
 const subview=activePreviewSubview(p,pg)?.split(':')[1];
 const active=exampleView||(interactive&&details.includes(subview)?subview:'overview');
 const charger=catalog.homey===true?
  (catalog.complete||!catalog.selectiveLive?DevicePages.overviewCharger(catalog.devices):catalog.energyCharger):undefined;
 const firmwareBuild=DevicePages.isPriceView(active)&&!previewFirmwareSupports(p,DevicePages.PRICE_MARKER_BUILD)?
  DevicePages.PRICE_CHART_BUILD:Infinity;
 const elements=DevicePages.energyElements(template,studioT,active,look,p,pg,keys,firmwareBuild,charger);
 const sources=[...new Set(elements.map(element=>element.source).filter(Boolean))];
 const readCapability=exampleView==='battery'?element=>{
  if(element.meter?.style==='level-fill'||element.valueFormat==='battery-percent')return {type:'number',value:32,units:'%'};
  if(element.energyArrow)return {type:'string',value:element.batteryFlowRole==='charge'?'in':'idle'};
  if(element.batteryFlowRole)return {type:'number',units:'W',value:element.batteryFlowRole==='charge'?
   (element.valueFormat==='battery-negative'?-1240:1240):0};
  return {type:'string',value:'in'};
 }:undefined;
 const actions=Object.fromEntries(keys.filter(key=>key.button>2&&key.gesture==='click')
  .map(key=>[key.button,[key.back?'back':key.target?'page|'+key.target:'energy:'+key.view,studioT(key.name),key.icon,key.color,key.glyph?'price-glyph':'icon-only']]));
 const screenLeds=previewFirmwareSupports(p,DevicePages.SCREEN_LED_BUILD);
 const selected=button=>{
  const views=keys.filter(key=>key.button===button&&key.view&&!DevicePages.navigationTarget(pg,button,key.gesture));
  return views.length?views.some(key=>key.view===active):undefined;
 };
 const ledColor=look.energyFaces.titleIcon.color;
 const mapKey=keys.some(key=>key.button<=2)?(side,ring,cls)=>{
  const button=side+1, lit=screenLeds?selected(button):undefined;
  if(lit!==undefined)ring=`<span class="button-led-preview${lit?' is-lit':''}" style="--button-led-color:${ledColor}" aria-hidden="true"></span>`;
  const entry=keys.find(key=>key.button===button&&key.gesture==='click'&&(!key.chartTab||DevicePages.isPriceView(active)));
  const route=DevicePages.navigationTarget(pg,button);
  if(!interactive||!entry&&!route)return `<span class="${cls}" aria-hidden="true">${ring}</span>`;
  const action=entry?.view?'device-page-preview':'simulate-button';
  const value=entry?.back?'back':entry?.view?'energy:'+entry.view:'page|'+(entry?.target||route);
  const name=entry?studioT(entry.name):actionLabel(value);
  return `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(value)}" aria-label="${esc(name)}"${lit!==undefined&&entry?.view?` aria-pressed="${lit}"`:''}>${ring}</button>`;
 }:undefined;
 const bars=keys.length||Object.values(pg.navigation||{}).some(link=>link.templateButton)?templateShortcutBars(p,pg,actions,interactive,false,{
  historyBack:true,leds:!screenLeds,selectedLed:screenLeds?selected:undefined,selectedLedColor:ledColor,
 }):
  interactive?Array.from({length:p.count},(_,i)=>barHTML(null,true,pg.id,
   DevicePages.navigationKeys(p).slice(2+i*2,4+i*2).map(key=>DevicePages.navigationTarget(pg,key)))).join(''):devicePagePreviewBars(p,{});
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview
  data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id||'')}"
  data-preview-sources="${esc(sources.join(' '))}"${interactive||DevicePages.isPriceView(active)?' data-energy-live-preview':''}>
  ${screenHTML({id:pg.id,elements},undefined,{navigation:interactive,mapPage:pg,mapKey,background:look.background,readCapability})}
  ${bars}
  ${interactive?keys.filter(key=>key.gesture!=='click'&&key.view!==active&&
   (key.view!=='overview'||active!=='overview')).map(key=>
    `<button type="button" data-action="${key.target?'simulate-button':'device-page-preview'}" data-value="${esc(key.target?'page|'+key.target:'energy:'+key.view)}">${studioT(key.name)}</button>`).join(''):''}</div>`;
}

/** Opens a template from the library for editing. */
function openPageTemplate(id,{focusPrices=false,readyMade=false}={}){
 editPageTemplate(id,{focusPrices,readyMade});
}

// Move the existing shortcut and appearance fields as a unit, preserving unsaved choices across type changes.
function bindDeviceTemplateCards(form){
 const shortcut=form.querySelector('[data-template-shortcut]');
 const appearance=form.querySelector('[data-template-appearance]');

 const original=document.createComment('shortcut position');
 shortcut.before(original);
 const card=document.createElement('div');
 card.innerHTML=configurationCard(IconLibrary.svg('audio-link','#126c58',24),studioT('Knop naar deze pagina'),
  '','');
 const details=document.createElement('details');
 details.className='box configuration-card lamp-appearance';
 details.innerHTML=`<summary class="boxtitle"><span class="configuration-card-icon" aria-hidden="true">${IconLibrary.svg('color-hue','#126c58',24)}</span>
  <span><strong>${studioT('Vormgeving')}</strong><small>${studioT('Kies de kleuren en iconen voor dit sjabloon.')}</small></span>
  <span data-lamp-colors aria-hidden="true"></span></summary>`;

 const update=()=>{
  const type=form.elements.namedItem('kind').value;
  const active=type==='lamp'||Object.hasOwn(deviceCardTypes,type);
  if(!active&&!form.classList.contains('lamp-template-form'))return;
  form.classList.toggle('lamp-template-form',active);
  if(active){
   form.querySelector(`[data-page-template-kind="${type}"]`).append(card,details);
   card.querySelector('.configuration-card-body').append(shortcut);
   details.append(appearance);
  }else{
   original.after(shortcut);
   form.append(appearance);
   card.remove();details.remove();
  }
 };
 form.elements.namedItem('kind').addEventListener('change',update);
 update();
}

/** Configure the automatic dismissal interval for an incident page. */
function incidentDismissField(item){
 return pageTemplateField('Automatisch afmelden na (dagen)',`<input type="number" min="1" max="3650" step="1"
    name="incident-dismiss-days" value="${item.autoDismissDays===null?'':item.autoDismissDays??DevicePages.incidentDefaultDays}">`)+
   `<p class="configuration-hint">${studioT('Laat het veld leeg om automatisch afmelden uit te schakelen.')}</p>`;
}

/** An empty interval disables automatic dismissal. */
function incidentDismissDays(form){
 const input=form.elements.namedItem('incident-dismiss-days');
 return input.value===''?null:input.valueAsNumber;
}

/** Dimmer support for legacy detail pages. */
function detailLevelField(item){
 return `<label class="toggleline"><input name="level" type="checkbox" ${item.level!==false?'checked':''}>${studioT('Dimmen als het apparaat dit ondersteunt')}</label>`;
}

/** Choose the detail template for a device list. */
function detailTemplateField(item){
 const details=(state.pageTemplates||[]).filter(template=>template.kind==='detail');
 return pageTemplateField('Detailsjabloon',`<select name="detail">${pageTemplateOptions(details,item.detail,'Kies een apparaatsjabloon')}</select>`);
}

/** Launch the same one-button editor from the template library. */
function templateShortcutFields(){
 return `<div data-template-shortcut><button type="button" data-edit-default>${studioT('Paginaknop')}</button></div>`;
}

/** Keep the original form and its listeners alive while the button is edited. */
function bindTemplateShortcut(form,item,name){
 const trigger=form.querySelector('[data-edit-default]');
 const kind=form.elements.namedItem('kind');
 let saved=item.defaultButton;
 trigger.onclick=()=>{
  const dialog=$('#modal'),children=[...dialog.childNodes],classes=dialog.className;
  const previous=editor,scroll=$('#modal .modalbody').scrollTop;
  const template={...item,name:name().trim()||studioT(pageTemplateTitles[kind.value]),kind:kind.value,defaultButton:saved};
  const restore=apply=>{
   if(apply){
    const error=artworkError(editor.item,'modules')||checkButtonActionInputs(editor.item);
    if(error){toast(studioError(error));return;}
    if(inlineDesignChanged())saved=structuredClone(editor.item);
   }
   editor=previous;
   dialog.className=classes;
   dialog.replaceChildren(...children);
   $('#modal .modalbody').scrollTop=scroll;
   trigger.focus({preventScroll:true});
  };
  const draw=()=>{
   modal(studioT('Paginaknop'),template.name,
    `<div class="compose-work"><section class="box previewbox">
     <div data-compose-canvas>${defaultButtonPreview()}</div>
     <div class="compose-foot">${freeButtonAddMenu(editor.item,0)||fixedButtonTrash()}</div></section>
     <section class="box compose-inspector"><div class="compose-inline" id="module-settings">
      <p id="module-settings-error" role="alert" hidden></p>${moduleEditor(editor.item)}
     </div></section></div>`,
    `<button data-cancel-default>${studioT('Annuleren')}</button><button class="primary" data-apply-default>${studioT('Toepassen')}</button>`,{fullScreen:true});
   dialog.querySelector('[data-cancel-default]').onclick=()=>restore(false);
   dialog.querySelector('[data-apply-default]').onclick=()=>restore(true);
  };
  editor={...defaultButtonEditor(template,template),drawTemplateButton:draw,cancelTemplateButton:()=>restore(false)};
  draw();
 };
 return {apply(template){
  if(saved)template.defaultButton=saved;
  if(item.buttonName)template.buttonName=item.buttonName;
  if(item.buttonIcon)template.buttonIcon=item.buttonIcon;
 }};
}

/** Edits a library template or the waste source for one placed page. */
function editPageTemplate(id,options={}){
 mountTemplateForm(id,options,null);
}

/** Offer only the panel notification palette, with a reset to each category default. */
function wasteColorFields(item){
 const names={gft:'GFT',pmd:'PMD / plastic',paper:'Papier',glass:'Glas',textile:'Textiel',
  rest:'Restafval',chemical:'Chemisch afval',trees:'Kerstbomen',other:'Overig'};
 const palette=WasteTemplates.notificationPalette;
 const options=Object.entries(palette).map(([value,[name]])=>({value,name:studioT(name)}));
 const fields=Object.entries(WasteTemplates.notificationDefaults).map(([type,fallback])=>{
  const selected=item.notificationColors?.[type]||'';
  return palettePickerField(studioT(names[type]),`data-waste-color="${type}" data-palette-fallback="${palette[fallback][1]}"`,
   selected,[{value:'',name:studioT('Standaard')+' · '+studioT(palette[fallback][0])},...options],palette[selected||fallback][1]);
 });
 return '<div class="page-appearance-grid">'+fields.join('')+'</div>';
}

/** Share the size toggle between Display and the standalone page dialog. */
function wasteSizeField(item){
 return `<label class="toggleline"><input type="checkbox" name="waste-large-text" ${item.largeText===true?'checked':''}>
  ${studioT('Dubbele tekstgrootte en grotere iconen')}</label>`;
}

/** Show only available local calendars and the existing installation help. */
function wasteAppField(item,choices){
 return pageTemplateField('Afvalapp',`<select name="waste-device" ${choices.length?'':'disabled'}>
  ${pageTemplateOptions(choices,item.device,'Kies een beschikbare afvalapp.')}</select>`)+
  (choices.length?'':`<p>${esc(studioT('Installeer en configureer eerst een afvalapp.'))}</p><ul>
   ${WasteTemplates.installationLinks(catalog.homey===true).map(([name,url])=>
    `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a></li>`).join('')}</ul>`);
}

/** Use the same notification choices for new and existing waste pages. */
function wasteNotificationField(item){
 return pageTemplateField('Toon notificatie',`<select name="waste-notification-days">
  ${Object.entries(WasteTemplates.notificationChoices).map(([value,label])=>
   `<option value="${value}" ${(item.notificationDays??'tomorrow')===value?'selected':''}>${esc(studioT(label))}</option>`).join('')}</select>`);
}

/** Fetch calendars only when the user expands the app section. */
function bindWasteApp(slot,item){
 const section=slot.closest('details');
 const load=async()=>{
  if(!section.open||slot.firstElementChild||slot.hasAttribute('aria-busy'))return;
  slot.setAttribute('aria-busy','true');
  try{
   const choices=await editorDeviceChoices('waste');
   if(!slot.isConnected||!choices)return;
   slot.innerHTML=wasteAppField(item,WasteTemplates.choices(choices));
   // An unavailable saved app stays selected until a replacement is chosen.
   const select=slot.querySelector('select');
   select.options[0].disabled=true;
  }catch(error){
   if(slot.isConnected)toast(studioError(error.message));
  }finally{slot.removeAttribute('aria-busy');}
 };
 section.addEventListener('toggle',load);
 void load();
}

/** Keep the preview outside the collapsible source and notification controls. */
function wasteSourceFields(item,choices,host,placed){
 const app=wasteAppField(item,choices);
 const notifications=placed&&!host?'':wasteNotificationField(item);
 const controls=host?screenEditorSections('waste-source',[
  ['app','Afvalapp',app],['notifications','Notificaties',notifications],
 ]):app+notifications+wasteSizeField(item);
 return controls+'<div data-template-waste-preview></div>';
}

/** Keep the draft cancellable when the current installation has no compatible source. */
function showMissingPowerWizard(host,homey){
 const message=homey
  ?studioT('Geen geschikte PowerWizard gevonden. Controleer op Homey of PowerWizard een laadplanning en laadbediening biedt.')
  :studioT('Voor deze pagina heb je PowerWizard op Homey nodig. Open het ontwerp via Homey.');
 host.innerHTML=`<p role="status">${esc(message)}</p><div class="row">
  ${homey?`<button type="button" class="primary" data-retry-source>${studioT('Opnieuw proberen')}</button>`:''}
  <button type="button" data-cancel-source>${studioT('Annuleren')}</button></div>`;
 const retry=host.querySelector('[data-retry-source]');
 if(retry)retry.onclick=()=>{
  retry.disabled=true;
  host.setAttribute('aria-busy','true');
  return mountModuleSource(host);
 };
}

/** Mount only the selected source fields inline, keeping the library validators and copy-on-edit rule. */
function mountTemplateForm(id,{focusPrices=false,readyMade=false,wastePage,choiceCatalog=catalog},host){
 const draft=host?.selection?.draft;
 const previous=draft?.template||DevicePages.resolve(state,id);
 if(!host&&!wastePage&&modulePageKinds.includes(previous?.kind))return;
 const wastePanel=wastePage?panel():null;
 const existing=previous;
 const item=existing||{name:'',kind:readyMade?'pin':'fixed',screen:null,modules:[]};
 const usage=existing&&!host?pageTemplateUsage(existing.id):null;

 const cars=item.kind==='car'?(choiceCatalog.devices||[]).map(d=>({id:d.id,name:d.name,selection:DevicePages.car.describe(d)})).filter(d=>d.selection):[];
 const chargers=!host||item.kind==='charger'?DevicePages.chargerDevices(choiceCatalog):[];
 if(draft&&item.kind==='charger'&&!chargers.length)return showMissingPowerWizard(host,choiceCatalog.homey===true);
 const wasteChoices=!host||item.kind==='waste'?WasteTemplates.choices(choiceCatalog):[];
 const kinds=Object.entries(pageTemplateTitles)
  .filter(([key])=>existing||wastePage||belongsToPageRoute(key,readyMade))
  .filter(([key])=>!wastePage||key==='waste').filter(([key])=>['fixed','switch','pin',item.kind].includes(key)||modulePageKinds.includes(key)&&key!=='charger'||
  key==='charger'&&(chargers.length||existing?.kind==='charger')).map(([key,name])=>`<option value="${key}" ${item.kind===key?'selected':''}>${studioT(key==='lamp'&&item.deviceType==='socket'?'Slimme stekkers':key==='lamp'&&item.deviceType==='room'?'Kamers':name)}</option>`).join('');
 const sources={
  weather:()=>weatherTemplateEditor(weatherSourceSection(item,host?.selection)),
  energy:()=>energyTemplateEditor(item),
  waste:()=>wasteSourceFields(item,wasteChoices,host,!!wastePage),
  car:()=>pageTemplateField('Auto',`<select name="car-device">${templateSourceOptions(cars,item.device,'Kies een beschikbare auto.')}</select>`)+
   '<div data-template-car-preview></div>',
  charger:()=>pageTemplateField('PowerWizard',`<select name="charger-device">
   ${templateSourceOptions(energySourceChoices(chargers,item.device),item.device||chargers[0]?.id,'Kies een beschikbare PowerWizard.')}</select>`)+
   '<div data-template-charger-preview></div>',
 };
 const fields=host?{[item.kind]:sources[item.kind]()}:{
  fixed:fixedPageBuilder(item),
  switch:fixedPageBuilder(existing?.kind==='switch'?existing:{},existing?.kind==='switch'?existing.modules.length:panel()?.count??3,true),
  pin:panelCaptionField('Schermtekst',`<input name="pin-instruction" maxlength="80"
   value="${esc(item.pinInstruction||'')}" placeholder="${esc(studioT('Voer je pincode in'))}">`)+
   pageTemplateField('Foute pogingen vóór blokkade',`<input type="number" min="1" max="255" step="1" name="pin-attempts"
    value="${esc(item.pinAttempts??DevicePages.pinLockoutDefaults.attempts)}">`)+
   pageTemplateField('Blokkadetijd (minuten)',`<input type="number" min="1" max="255" step="1" name="pin-lockout-minutes"
    value="${esc(item.pinLockoutMinutes??DevicePages.pinLockoutDefaults.minutes)}">`)+
   '<div data-pin-template-preview></div>',
  incidents:'<div data-incident-template-preview></div>'+incidentDismissField(item),
  lamp:lampTemplateEditor(item),
  ...Object.fromEntries(Object.keys(deviceCardTypes).map(type=>[type,deviceTemplateCards(type,item)])),
  ...Object.fromEntries(Object.entries(sources).map(([key,build])=>[key,build()])),
  detail:`<div data-template-device-preview></div>${detailLevelField(item)}`,
  list:detailTemplateField(item)+'<div data-template-device-preview></div>'
 };
 const body=`<form id="${host?'compose-source-form':'page-template-form'}" novalidate>
  ${usage?`<p>${esc(usage)}</p>`:''}
  <div class="template-identity" ${host?'hidden':''}><div>
   ${panelCaptionField('Naam',`<input name="name" maxlength="${DevicePages.templateNameMax}" required value="${esc(item.name)}">`)}
   <p class="field-error" id="page-template-name-error" hidden>${esc(studioT('Geef je ontwerp een naam.'))}</p>
  </div>
  ${pageTemplateField('Paginatype',`<select name="kind" ${existing||readyMade?'disabled':''}>${kinds}</select>`)}
  </div>
  ${host?'':templateShortcutFields(item)}

  <p role="alert" data-page-template-error tabindex="-1" hidden></p>
  ${Object.entries(fields).map(([key,html])=>`<div data-page-template-kind="${key}" ${key===item.kind?'':'hidden'}>${html}</div>`).join('')}<fieldset class="page-appearance" data-template-appearance="" hidden></fieldset></form>`;
 if(host){
  host.innerHTML=body+moduleSourceFooter('compose-source-form');
 }else modal(studioT(existing||wastePage?'Pagina bewerken':readyMade?'PIN-scherm':'Pagina samenstellen'),wastePage?.name||studioT('Ontwerpbibliotheek'),body,
  `<button data-action="close">${studioT('Annuleren')}</button><button type="submit" class="primary" form="page-template-form">${studioT('Opslaan')}</button>`);
 const form=host?host.querySelector('form'):$('#page-template-form');
 watchPlacementPreview(form,()=>{
  const active=form.querySelector('[data-page-template-kind]:not([hidden])');
  const device=(host&&active?.querySelector('[data-template-energy-preview] .device'))||active?.querySelector('[data-fixed-page-preview] .device,[data-lamp-overview-preview] .device')||active?.querySelector('.device,.pin-screen-preview');
  if(!device)return '';
  const copy=device.cloneNode(true);
  active.querySelectorAll('[data-mirrored]').forEach(node=>node.removeAttribute('data-mirrored'));
  if(!device.querySelector('button,input,select,[data-action]'))device.dataset.mirrored='';
  copy.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  return copy.outerHTML;
 });
 if(!host)bindPageTemplateDesignPickers(form);
 const kind=form.elements.namedItem('kind');
 const nameInput=form.elements.namedItem('name');
 const shortcut=host?null:bindTemplateShortcut(form,item,()=>nameInput.value);
 const nameError=form.querySelector('#page-template-name-error');
 nameInput.addEventListener('input',()=>{
  if(nameInput.value.trim()&&!DevicePages.templateNameConflict(state.pageTemplates||[],nameInput.value,existing?.id)){
   nameInput.removeAttribute('aria-invalid');
   nameInput.removeAttribute('aria-describedby');
   nameError.hidden=true;
  }

 });

 if(!host)bindDeviceTemplateCards(form);
 const readAppearance=host?()=>item.appearance||{}:bindPageTemplateAppearance(form,item);
 const readLamp=host?null:bindLampTemplateEditor(form,item.kind==='lamp'?item:{},readAppearance);
 const currentGrid=item.automaticGrid?{gridSource:item.gridSource,
  ...(item.exportSource?{exportSource:item.exportSource}:{}),reverseGrid:Boolean(item.reverseGrid)}:null;
 const gridSelect=form.elements.namedItem('grid-source');
 const gridReverse=form.elements.namedItem('grid-reverse');
 const chargerPower=form.elements.namedItem('energy-charger-power');
 if(gridSelect)bindTemplateSourceSelect(gridSelect,gridSelect.value==='automatic'?item.gridSource:gridSelect.value);
 if(gridSelect)bindTemplateSourceSelect(chargerPower);
 const manualGrid=()=>({gridSource:gridSelect.value,reverseGrid:gridReverse.checked});
 const readSolar=gridSelect&&bindSolarTemplate(form,item,()=>previewLook());
 const readBattery=gridSelect&&bindBatteryTemplate(form,()=>previewLook());
 const wasteSelect=form.elements.namedItem('waste-device');
 const wasteLargeText=form.elements.namedItem('waste-large-text');
 // The source tab keeps the size chosen on Display.
 const largeWasteRows=()=>wasteLargeText?.checked??item.largeText===true;
 const carSelect=form.elements.namedItem('car-device');
 const selectedCar=()=>cars.find(c=>c.id===carSelect?.value)?.selection;
 const chargerSelect=form.elements.namedItem('charger-device');
 if(chargerSelect)bindTemplateSourceSelect(chargerSelect);
 const priceInputs=gridSelect?DevicePages.energyPriceFields.map(([name])=>form.elements.namedItem(name)):[];
 const taxBasis=form.elements.namedItem(DevicePages.energyTaxBasis);
 const readPrices=()=>{
  const prices=Object.fromEntries(priceInputs.map(input=>[input.name,DevicePages.parseEnergyPriceAmount(input.value)])
   .filter(([,amount])=>amount!==undefined));
  if(prices.energyTaxCtPerKwh!==undefined)prices[DevicePages.energyTaxBasis]=taxBasis.value==='yes';
  return prices;
 };
 const previewPrices=()=>{
  if(host||kind.value!=='energy'||!(catalog.homey||catalog.nativeHomeAssistant))return;
  const prices=readPrices();
  const design={...item,kind:'energy',appearance:readAppearance('energy')};
  for(const name of DevicePages.energyPriceSettings){
   if(DevicePages.validEnergyPriceField(name,prices[name]))design[name]=prices[name];
   else delete design[name];
  }
  const target=form.querySelector('[data-template-price-preview]');
  target.innerHTML=energyPagePreview(panel()||{count:3},{id:'price-template-preview'},design,true,false,'today');
  void refreshEnergyPreview();
 };
 priceInputs.forEach(input=>input.addEventListener('input',previewPrices));
 taxBasis?.addEventListener('change',previewPrices);
 const previewLook=()=>{
  const type=kind.value;
  const template={kind:type,appearance:readAppearance(type),name:form.elements.namedItem('name').value.trim()||studioT(pageTemplateTitles[type])};
  const p=panel()?.count?panel():{count:3};
  if(type==='pin'){
   template.pinInstruction=form.elements.namedItem('pin-instruction').value.trim();
   form.querySelector('[data-pin-template-preview]').innerHTML=pageTemplatePreview(template);
  }
  if(type==='incidents')form.querySelector('[data-incident-template-preview]').innerHTML=pageTemplatePreview(template);
  if(type==='cover')template.overview=form.elements.namedItem('cover-overview').value;
  if(Object.hasOwn(deviceCardTypes,type))drawDeviceTemplateCards(form.querySelector(`[data-page-template-kind="${type}"]`),template);
  if(type==='energy'){
   const selected=gridSelect.value;
   const automatic=selected==='automatic';
   const grid=automatic?(gridSelect.disabled?currentGrid:catalog.gridPower||currentGrid):manualGrid();
   gridReverse.disabled=!selected||automatic;
   form.querySelector('[data-grid-reverse-control]').hidden=gridReverse.disabled;
   const design={...template,...grid,solar:readSolar(),battery:readBattery(),chargerPower:chargerPower.value};
   form.querySelector('[data-template-energy-preview]').innerHTML=pageTemplatePreview(design);
   previewPrices();
   form.querySelector('[data-template-battery-preview]').innerHTML=design.battery?
    energyPagePreview(p,{id:'battery-template-preview'},design,true,false,'battery'):'';
  }
  if(type==='waste')form.querySelector('[data-template-waste-preview]').innerHTML=wasteSelect.value?
   pageTemplatePreview({...template,id:item.id||'waste-preview',device:wasteSelect.value,largeText:largeWasteRows()}):'';
  if(type==='car'){
   const selection=selectedCar();
   const target=form.querySelector('[data-template-car-preview]');
   target.innerHTML=selection?pageTemplatePreview({...template,...selection,id:item.id||'car-preview'}):esc(studioT('Kies een beschikbare auto.'));
  }
  if(type==='charger'){
   const target=form.querySelector('[data-template-charger-preview]');
   target.innerHTML=chargerSelect.value?pageTemplatePreview({...template,id:item.id||'charger-preview',device:chargerSelect.value}):'';
  }
  if(type==='detail'||type==='list')form.querySelector(`[data-page-template-kind="${type}"] [data-template-device-preview]`).innerHTML=
   pageTemplatePreview({...template,level:form.elements.namedItem('level').checked});
 };
 form.querySelectorAll('[data-example-count]').forEach(select=>select.addEventListener('change',previewLook));
 form.addEventListener('click',event=>{
  const sample=event.target.closest('[data-sample]');
  if(!sample)return;
  sample.closest('[data-page-template-kind]').dataset.sampleIndex=sample.dataset.sample;
  previewLook();
 });
 form.addEventListener('template-look-change',previewLook);
 form.elements.namedItem('name').addEventListener('change',previewLook);
 form.elements.namedItem('pin-instruction')?.addEventListener('input',previewLook);
 form.elements.namedItem('level')?.addEventListener('change',previewLook);
 form.elements.namedItem('cover-overview')?.addEventListener('change',previewLook);
 wasteSelect?.addEventListener('change',previewLook);
 wasteLargeText?.addEventListener('change',previewLook);
 carSelect?.addEventListener('change',previewLook);
 chargerSelect?.addEventListener('change',previewLook);
 gridSelect?.addEventListener('change',previewLook);
 gridReverse?.addEventListener('change',previewLook);
 chargerPower?.addEventListener('change',previewLook);
 previewLook();
 const newWeather=draft&&!item.forecast&&!item.localStation&&!item.radar;
 const readWeather=(!host||item.kind==='weather')&&bindWeatherTemplateEditor(form,item.kind==='weather'&&!newWeather?item:{},readAppearance);
 const mediaDefaultVolume=form.elements.namedItem('media-default-volume-step');
 const showKindFields=()=>{
  form.querySelectorAll('[data-page-template-kind]').forEach(node=>{node.hidden=node.dataset.pageTemplateKind!==kind.value;});
  mediaDefaultVolume.disabled=kind.value!=='media';

 };
 kind.addEventListener('change',showKindFields);
 if(!host)showKindFields();
 const errorBox=form.querySelector('[data-page-template-error]');
 const showError=(message,section)=>{
  if(section)form.querySelector(`details[name="screen-editor-energy-source"][data-screen-section="${section}"]`).open=true;
  if(host)return panelFormError(form,message);
  errorBox.hidden=false;
  errorBox.textContent=studioError(message);
  errorBox.focus();
 };
 const saveButton=host?host.querySelector('[type=submit][form]'):$('[form="page-template-form"]');
 const saveButtons=[saveButton,form.querySelector('[data-template-price-save]')].filter(Boolean);
 /** Validate the same fields for an explicit submit and an in-panel transition. */
 const applyFields=async event=>{
  if(saveButton.disabled||host&&(!form.isConnected||host.sourcePage!==page()||(draft?panelDesign.draft!==draft:DevicePages.resolve(state,page().templateId)!==previous)))return;
  errorBox.hidden=true;
  const name=nameInput.value.trim();
  const duplicate=DevicePages.templateNameConflict(state.pageTemplates||[],name,existing?.id);
  if(!name||duplicate){
   nameError.textContent=studioT(duplicate?DevicePages.templateNameConflictMessage:'Geef je ontwerp een naam.');
   if(host)return panelFormError(form,nameError.textContent);
   nameError.hidden=false;
   nameInput.setAttribute('aria-invalid','true');
   nameInput.setAttribute('aria-describedby',nameError.id);
   nameInput.focus({preventScroll:true});
   nameError.parentElement.scrollIntoView({block:'nearest'});
   return;
  }
  const fields=new FormData(form);
  const template={id:existing?.id||newStudioUuid(),name,kind:kind.value};
  if(item.defaultButton)template.defaultButton=item.defaultButton;
  if(host&&item.buttonName)template.buttonName=item.buttonName;
  if(host&&item.buttonIcon)template.buttonIcon=item.buttonIcon;
  shortcut?.apply(template);
  if(template.kind==='pin'){
   const instruction=fields.get('pin-instruction').trim();
   if(!DevicePages.pinFieldValid(instruction,80)){showError('Gebruik maximaal 80 UTF-8-bytes voor de schermtekst.');return;}
   if(instruction)template.pinInstruction=instruction;
   template.pinAttempts=Number(fields.get('pin-attempts'));
   template.pinLockoutMinutes=Number(fields.get('pin-lockout-minutes'));
   if(![template.pinAttempts,template.pinLockoutMinutes].every(DevicePages.pinLockoutValueValid)){
    showError('Vul voor de PIN-blokkade een geheel getal van 1 tot 255 in.');return;
   }
  }
  if(template.kind==='fixed')Object.assign(template,{screen:fields.get('screen')||null,modules:fields.getAll('module').map(value=>value||null)});
  if(template.kind==='switch'){
   template.screen=fields.get('switch-screen')||null;
   template.modules=fields.getAll('switch-module').map(value=>value||null);
   const error=DevicePages.switchError(template);
   if(error){showError(error);return;}
  }
  if(template.kind==='waste'){
   if(!wasteChoices.some(source=>source.id===wasteSelect.value)){showError('Kies een beschikbare afvalapp.');return;}
   template.device=wasteSelect.value;
   const notificationDays=wastePage&&!host?item.notificationDays:fields.get('waste-notification-days');
   if(notificationDays!==undefined&&notificationDays!=='tomorrow')template.notificationDays=notificationDays;
   if(largeWasteRows())template.largeText=true;
   if(item.notificationColors)template.notificationColors=item.notificationColors;
  }
  if(template.kind==='car'){
   const selection=selectedCar();
   if(!selection){showError('Kies een beschikbare auto.');return;}
   Object.assign(template,selection);
  }
  if(template.kind==='charger'){
   const device=chargerSelect.value;
   if(!(chargerSelect.disabled&&device===item.device)&&!chargers.some(item=>item.id===device)){showError('Kies een beschikbare PowerWizard.');return;}
   template.device=device;
  }
  if(template.kind==='incidents'){
   template.autoDismissDays=incidentDismissDays(form);
   if(!DevicePages.incidentDays(template.autoDismissDays)){
    showError('Kies een afmeldtermijn tussen 1 en 3650 dagen, of schakel automatisch afmelden uit.');
    return;
   }
  }
  if(template.kind==='media'){
   template.volumeStep=mediaDefaultVolume.valueAsNumber;
   if(!DevicePages.validMediaVolumeStep(template.volumeStep)){showError(DevicePages.mediaVolumeStepError);return;}
  }
  if(template.kind==='cover')template.overview=fields.get('cover-overview');
  if(template.kind==='detail')template.level=fields.get('level')==='on';
  if(template.kind==='list')template.detail=fields.get('detail');
  if(template.kind==='energy'){
   const selection=gridSelect.value;
   const grid=selection==='automatic'?(gridSelect.disabled?currentGrid:catalog.gridPower||currentGrid):manualGrid();
   if(!grid?.gridSource){showError('Kies een geldige netvermogensbron.','grid');return;}
   const solar=readSolar();
   if(solar.some(item=>!item.name)){showError('Geef iedere zonne-installatie een naam.','solar');return;}
   const battery=readBattery();
   if(battery?.mode==='manual'&&!battery.power){showError('Kies geldige bronnen voor het accutotaal.','battery');return;}
   const prices=readPrices();
   if(Object.entries(prices).some(([name,value])=>!DevicePages.validEnergyPriceField(name,value))||
     !DevicePages.validEnergyPriceAmount(DevicePages.energyPriceTariff(prices).offset)){
    showError('Vul geldige bedragen en een btw-percentage van 0 tot 100 in.','prices');return;
   }
   Object.assign(template,prices);
   Object.assign(template,grid,{automaticGrid:selection==='automatic',...(solar.length?{solar}:{}),
    ...(battery?{battery}:{}),...(chargerPower.value?{chargerPower:chargerPower.value}:{})});
  }
  if(template.kind==='weather'){
   const problem=readWeather.problem();
   if(problem){showError(problem);return;}
   Object.assign(template,readWeather.read());
   if(item.weatherActions)template.weatherActions=item.weatherActions;
  }
  if(template.kind==='lamp'){
   Object.assign(template,readLamp());
   if(template.lampLayout&&!template.lampLayout.slots.some(Boolean)){
    showError('Kies ten minste één functie.');return;
   }
   if(existing?.devices)template.devices=existing.devices;
  }
  const appearance=readAppearance(template.kind);
  if(Object.keys(appearance).length)template.appearance=appearance;
  if(wastePage&&(panel()!==wastePanel||!wastePanel.pages.includes(wastePage))){
   showError('Ongeldige afvalbeheerpagina.');return;
  }
  if(draft){
   try{return placeTemplatePage(panel(),template,{existing:draft.page,choiceCatalog})!==false;}
   catch(error){showError(error.message);return;}
  }
  if(!await saveTemplateForm(template,existing,form,saveButtons,showError,host?host.sourcePage:wastePage))return;
  if(host){if(event)finishModuleSource(host);return true;}
  if(form.isConnected)closeModal();
  render();
  if(form.isConnected)form.afterPinSave?.(template);
 };
 if(host)form.stagePanel=()=>applyFields(null);
 form.addEventListener('submit',event=>{
  event.preventDefault();
  return applyFields(event);
 });
 if(host)return;
 if(!existing)nameInput.focus();
 else if(focusPrices&&existing.kind==='energy'){
  revealEditorSection(priceInputs[0]);
  priceInputs[0].focus();
 }
}

function availablePageDevices(lampsOnly=false, rooms=false){
 return DevicePages.availablePageDevices(catalog,lampsOnly,rooms);
}

function mqttPageDevice(row){
 const read=name=>row.querySelector(`[name="${name}"]`).value.trim();
 const broker=read('broker'),name=read('device-name');
 const input=(topic,type)=>({broker,topic,type,format:'plain',path:''});
 const message=(topic,payload)=>({broker,topic,payload,event:'click'});
 const status=input(read('status'),'text'),toggle=message(read('command'),read('toggle'));
 const level=read('level')?input(read('level'),'number'):null;
 const adjust=read('adjust')?[message(read('adjust'),read('down')),message(read('adjust'),read('up'))]:[];
 for(const [config,isAction] of [[status,false],[toggle,true],...(level?[[level,false]]:[]),...adjust.map(config=>[config,true])]){
  const error=MqttModel.check(config,isAction);
  if(error)throw Error(error);
 }
 return {id:row.dataset.entry||newStudioUuid(),name,status:MqttModel.encode(status),
  ...(level?{level:MqttModel.encode(level)}:{}),actions:[MqttModel.encode(toggle),...([0,1].map(i=>adjust[i]?MqttModel.encode(adjust[i]):null))]};
}

/** Creates the common empty page that receives a template’s generated layout. */
function newTemplatePage(template,existing,name){
 return {...existing,id:existing?.id||newStudioUuid(),name:name||template.name,
  enabled:existing?.enabled??true,screen:null,modules:[],templateId:template.id};
}

/** Validate the page and its optional new template together before changing the panel draft. */
function placeTemplatePage(target,template,{choiceCatalog=catalog,existing,name,devices,deviceGroups,returnPage,shortcutSource,incidentCategories,incidentRecentHours,incidentBannerHours,incidentBannerMode,autoDismissDays}={}){
 const draft=typeof panelDesign!=='undefined'&&panelDesign.draft;
 const creating=draft&&existing===draft.page;
 if(creating&&(draft.template.id!==template.id||target!==panel()))
  throw Error('Kies een bruikbaar paginasjabloon.');
 if(creating)shortcutSource=draft.shortcutSource;
 // Validate the dismissal interval and page settings together before committing either.
 let change;
 if(template.kind==='incidents'&&autoDismissDays!==undefined){
  const updated={...template,autoDismissDays};
  if(!creating)change=pageModuleChange(existing,template,updated,message=>{throw Error(message);});
  template=change?.item||updated;
 }
 const design=change?{...state,pageTemplates:change.pageTemplates}:creating?{...state,pageTemplates:[...(state.pageTemplates||[]),...(draft.extra||[]),template]}:state;
 const next=newTemplatePage(template,existing,name||(creating?existing.name:undefined));
 if(creating)existing=undefined;
 if(DevicePages.designTemplate(template.kind)){
  if(template.kind==='switch'&&!DevicePages.switchFits(template,target))throw Error(DevicePages.SWITCH_COUNT);
  next.screen=template.screen;
  next.modules=template.modules.slice(0,target.count);
 }else if(template.kind==='incidents'){
  next.incidentCategories=incidentCategories;
  next.incidentRecentHours=incidentRecentHours;
  next.incidentBannerHours=incidentBannerHours;
 }else if(template.kind==='waste'){
  if(!WasteTemplates.choices(choiceCatalog).some(source=>source.id===template.device))
   throw Error('Kies een beschikbare afvalapp.');
 }else if(template.kind==='car'){
  if(!DevicePages.car.valid(template))throw Error('Kies een beschikbare auto.');
  if(!previewFirmwareSupports(target,DevicePages.VIEW_HISTORY_BUILD))
   throw Error('Auto vereist een hoofdscherm en paneelfirmware 0.3.197 of nieuwer.');
 }else if(template.kind==='charger'){
  if(!DevicePages.chargerDevices(choiceCatalog).some(device=>device.id===template.device))
   throw Error('Kies een beschikbare PowerWizard.');
  if(!previewFirmwareSupports(target,DevicePages.CHARGER_BUILD))
   throw Error('Voor de laadpaalpagina is paneelfirmware 0.3.197 of nieuwer nodig.');
 }else if(!['weather','energy'].includes(template.kind)){
  if(template.kind==='cover'&&!previewFirmwareSupports(target,DevicePages.COVER_BUILD))
   throw Error('Voor raambekleding is nieuwere paneelfirmware nodig.');
  next.returnPage=returnPage;
  next.devices=template.kind==='lamp'?DevicePages.lampDevices(template,devices):devices;
  if(template.kind==='cover')retainCoverActions(next.devices,deviceGroups,existing||{});
  if(deviceGroups?.length)next.deviceGroups=deviceGroups;
  else delete next.deviceGroups;
 }
 let pages=existing?target.pages.map(pg=>pg===existing?next:pg):[...target.pages,next];
 const sourcePage=shortcutSource&&target.pages.find(pg=>pg.id===shortcutSource.page);
 const directChargerLink=sourcePage&&template.kind==='charger'&&DevicePages.pageKind(state,sourcePage)==='energy';
 if(next.enabled&&!directChargerLink&&catalog.homey===true&&['charger','energy'].includes(template.kind)){
  const byKind=kind=>pages.filter(pg=>pg.enabled&&DevicePages.resolve(design,pg.templateId)?.kind===kind);
  const energies=byKind('energy');
  const energy=template.kind==='energy'?next:energies.find(pg=>pg.id===page()?.id)||energies[0];
  const charger=template.kind==='charger'?next:byKind('charger')[0];
  const layout={...target,pages};
  if(energy&&charger&&DevicePages.chargerDevices(choiceCatalog).some(device=>device.id===DevicePages.resolve(design,charger.templateId)?.device)&&
     !DevicePages.energyChargerLink(design,layout,energy)){
   const build=Number(/^0\.3\.(\d+)$/.exec(panelPresence(target.id).firmware||'')?.[1])||Infinity;
   const energyTemplate=DevicePages.resolve(design,energy.templateId);
   const key=DevicePages.energyChargerPosition(layout,energy,energyTemplate,build);
   if(key)pages=pages.map(pg=>pg===energy?{...pg,navigation:{...pg.navigation,
    [key.button]:{page:charger.id,gesture:key.gesture}}}:pg);
  }
 }
 let copyShortcut;
 if(shortcutSource){
  const from=pages.find(pg=>pg.id===shortcutSource.page);
  const {button}=shortcutSource;
  const free=from?.enabled&&(creating?vacantPanelKey(target,from,DevicePages.navigationKeys(target).indexOf(button)):
   DevicePages.shortcutSlot(design,target,from,button));
  if(!free||!DevicePages.canConnect(design,from,next))
   throw Error('Kies een vrije knop voor de sjabloonkoppeling.');
  const linked={...from,modules:[...from.modules],navigation:{...from.navigation}};
  if(typeof prepareShortcutCopy==='function')copyShortcut=prepareShortcutCopy(target,linked,shortcutSource.button,next,template);
  if(copyShortcut===false)return false;
  linked.navigation[shortcutSource.button]={page:next.id,gesture:shortcutSource.gesture||'click',...(copyShortcut?{localButton:true}:creating?{}:{templateButton:true})};
  pages=pages.map(pg=>pg===from?linked:pg);
 }
 const updatedPanel={...target,pages};
 if(incidentBannerMode!==undefined)updatedPanel.incidentBannerMode=incidentBannerMode;
 const error=panelPagesError(target,updatedPanel,design);
 if(error)throw Error(error);
 if(copyShortcut)copyShortcut();
 if(creating||change)state.pageTemplates=design.pageTemplates;
 Object.assign(target,updatedPanel);
 if(template.kind==='car')DevicePages.syncCarNames(state,target,{page:next,name:next.name});
 if(creating){
  panelDesign={mode:'edit',slot:-1};
  mark();
  selectPage(next.id);
  return;
 }
 if(existing&&typeof panelDesign!=='undefined'&&(template.kind==='incidents'||panelDesign.moduleTab==='source')){
  const host=document.querySelector?.('[data-compose-devices]');
  if(host?.staging||panelDesign.pending?.incident){mark();return;}
  panelDesign={mode:'edit',slot:-1};
 }
 mark();
 closeModal();
 selectPage(next.id);
}

/** Validate either a template or a free layout against the same panel and controller scope. */
/** Validate the active panel against the design being applied or restored. */
function panelPagesError(target,updatedPanel,design=state){
 // Shared snapshots contain the selected categories but keep private MQTT sources on the owner.
 const sharedIncidentCategories=new Map((typeof sharedPanelEditor!=='undefined'?
  sharedPanelEditor?.snapshot.state.panels.find(panel=>panel.id===target.id)?.pages||[]:[])
  .filter(page=>page.incidentCategories).map(page=>[page.id,page.incidentCategories]));
 return updatedPanel.pages.length>DevicePages.MAX_PAGES?'Gebruik 1 tot 64 pagina’s per paneel.':
  DevicePages.check({...design,panels:design.panels.map(item=>item.id===target.id?updatedPanel:item)},{sharedIncidentCategories});
}

/** Finds the insertion edge or group under the pointer without changing the layout. */
function templateDeviceDropTarget(rows,row,hit,y,grouping){
 if(!hit||!rows.contains(hit))return null;
 const card=hit.closest('.page-device-card');
 const group=hit.closest('.page-device-group');
 const ownGroup=row.closest('.page-device-group');
 const sameGroup=group&&group===ownGroup;
 const canGroup=grouping&&row.matches('.page-device-card');
 let target=sameGroup&&canGroup&&card?card:group||card;
 if(!target){
  target=Array.from(rows.children).find(item=>y<item.getBoundingClientRect().top);
  return target?(target===row?null:{target,edge:'before'}):
   (rows.lastElementChild===row?null:{target:rows.lastElementChild,edge:'after'});
 }
 if(target===row)return null;
 const bounds=target.getBoundingClientRect();
 const edgeSize=canGroup&&(!sameGroup||target===group)?Math.min(24,bounds.height/4):bounds.height/2;
 const edge=y<bounds.top+edgeSize?'before':y>=bounds.bottom-edgeSize?'after':'inside';
 if(sameGroup&&edge==='inside'){
  const members=hit.closest('.page-device-group-members');
  const next=members&&Array.from(members.children).find(item=>y<item.getBoundingClientRect().top);
  return next&&next!==row?{target:next,edge:'before'}:null;
 }
 return {target,edge};
}

/** Lets non-interactive card space lift a device or group using the primary pointer. */
function bindTemplateDeviceDrag(rows,dropRow,grouping,canMove){
 const dialog=rows.closest('dialog');
 const scrollBody=rows.closest('.modalbody')||rows;
 const ignored='button,input,select,textarea,label,a,[role=button],[tabindex],[contenteditable]';
 let active=false;
 rows.addEventListener('pointerdown',event=>{
  const target=event.target;
  const row=target.closest('.page-device-card,.page-device-group');
  if(active||!row||event.button!==0||!event.isPrimary||row.contains(target.closest(ignored))||!canMove(row))return;
  active=true;
  const pointer=event.pointerId;
  let x=event.clientX,y=event.clientY,frame=0,destination=null,preview,width,height;
  const listeners=new AbortController(),options={signal:listeners.signal};

  /** Moves the lifted label and marks the prospective destination. */
  function showDestination(){
   const left=x+14+width>innerWidth?Math.max(0,x-width-14):x+14;
   preview.style.transform=`translate(${left}px,${Math.min(y+14,innerHeight-height)}px)`;
   const next=templateDeviceDropTarget(rows,row,document.elementFromPoint(x,y),y,grouping);
   if(destination?.target===next?.target&&destination?.edge===next?.edge)return;
   if(destination)delete destination.target.dataset.dropEdge;
   destination=next;
   if(destination)destination.target.dataset.dropEdge=destination.edge;
   preview.toggleAttribute('data-grouping',destination?.edge==='inside');
  }

  /** Scrolls the list or modal while the pointer is held near the visible list edge. */
  function scrollAtEdge(){
   if(!rows.isConnected||(dialog&&!dialog.open)){finish();return;}
   const {top,bottom}=scrollBody.getBoundingClientRect();
   const edge=36;
   const distance=y<top+edge ? y-top-edge : Math.max(0,y-bottom+edge);
   if(distance){
    const previous=scrollBody.scrollTop;
    scrollBody.scrollTop+=Math.max(-14,Math.min(14,distance/3));
    if(previous!==scrollBody.scrollTop)showDestination();
   }
   frame=requestAnimationFrame(scrollAtEdge);
  }

  /** Clears the drag affordances and applies only a completed pointer drop. */
  function finish(next){
   if(next?.pointerId!==undefined&&next.pointerId!==pointer)return;
   const drop=next?.type==='pointerup'&&preview&&rows.isConnected&&(!dialog||dialog.open)&&rows.contains(row);
   if(drop){x=next.clientX;y=next.clientY;showDestination();}
   active=false;
   cancelAnimationFrame(frame);
   listeners.abort();
   if(row.hasPointerCapture(pointer))row.releasePointerCapture(pointer);
   delete row.dataset.dragging;
   preview?.remove();
   if(destination)delete destination.target.dataset.dropEdge;
   if(drop&&destination)dropRow(row,destination.target,destination.edge);
  }

  document.addEventListener('pointermove',next=>{
   if(next.pointerId!==pointer)return;
   x=next.clientX;y=next.clientY;
   if(!preview&&Math.hypot(x-event.clientX,y-event.clientY)<5)return;
   if(!preview){
    preview=document.createElement('div');
    preview.className='page-device-drag-preview';
    preview.setAttribute('aria-hidden','true');
    const name=row.querySelector(row.matches('.page-device-group')?'[name="group-name"]':'[name="device-name"]');
    const source=row.querySelector('select[name="device"]');
    preview.textContent=name?.value.trim()||source?.selectedOptions[0]?.textContent||studioT('Apparaat');
    (dialog||document.body).append(preview);
    width=preview.offsetWidth;
    height=preview.offsetHeight;
    row.dataset.dragging='true';
    frame=requestAnimationFrame(scrollAtEdge);
   }
   showDestination();
  },options);
  row.setPointerCapture(pointer);
  for(const name of ['pointerup','pointercancel'])document.addEventListener(name,finish,options);
  row.addEventListener('lostpointercapture',finish,options);
  window.addEventListener('blur',finish,options);
  dialog?.addEventListener('close',finish,options);
  document.addEventListener('keydown',next=>{
   if(next.key!=='Escape'||!preview)return;
   next.preventDefault();
   next.stopPropagation();
   finish();
  },{...options,capture:true});
 });
}

/** Adds a reversible Open and Close control to the selected covering's device row. */
function bindCoverDirection(fields,select,choices,saved){
 const controls=document.createElement('div');
 controls.className='page-device-cover-direction';
 const tooltipId='cover-direction-'+newStudioUuid();
 controls.innerHTML=`<span class="page-device-cover-direction-trigger">
  <button type="button" aria-pressed="false" aria-describedby="${tooltipId}">
   <span aria-hidden="true">${svg('swapDirection')}</span>${esc(studioT('Open en Dicht omwisselen'))}</button>
  <span class="page-device-cover-direction-tooltip" id="${tooltipId}" role="tooltip">${esc(studioT('Keert de richting van deze zonwering op het paneel om.'))}</span>
 </span>
  <input type="checkbox" name="cover-direction" hidden>
  <span class="page-device-cover-direction-status" aria-hidden="true">${esc(studioT('Omgewisseld'))}</span>`;
 fields.append(controls);
 const trigger=controls.querySelector('.page-device-cover-direction-trigger');
 const button=trigger.querySelector('button');
 const setting=controls.querySelector('input');
 /** Allows the tooltip to reappear after leaving its trigger. */
 const resetTooltip=()=>{delete trigger.dataset.tooltipDismissed;};
 trigger.addEventListener('pointerleave',resetTooltip);
 trigger.addEventListener('focusout',resetTooltip);
 button.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||trigger.dataset.tooltipDismissed||!trigger.matches(':hover,:has(button:focus-visible)'))return;
  event.preventDefault();
  event.stopPropagation();
  trigger.dataset.tooltipDismissed='true';
 });
 const status=controls.querySelector('.page-device-cover-direction-status');
 const showDirection=()=>{
  button.setAttribute('aria-pressed',String(setting.checked));
  status.hidden=!setting.checked;
 };
 const selectCover=()=>{
  const device=choices.find(device=>device.id===select.value);
  const [open,close]=device?.actions||[];
  controls.hidden=!open||!close||open===close;
  setting.checked=!controls.hidden&&saved?.id===device.id&&saved.actions[0]===close;
  showDirection();
 };
 select.addEventListener('change',selectCover);
 button.addEventListener('click',()=>{
  setting.checked=!setting.checked;
  showDirection();
 });
 selectCover();
 setting.defaultChecked=setting.checked;
}

/** Only enabled destinations other than this page can receive a fallback navigation. */
function returnPageField(destinations,existing,current){
 const choices=destinations.filter(pg=>pg!==existing);
 return pageTemplateField('Terugkeerpagina zonder herkomst',`<select name="return-page">${choices.map(pg=>actionOption(pg.id,pg.name,current)).join('')}</select>`);
}

/** Keep the fallback local to this placement, independently of shared template edits. */
function bindReturnPage(select,target,pg){
 select.onchange=()=>{
  if(!select.isConnected||panel()!==target||page()!==pg||select.value===pg.returnPage)return;
  const next={...pg,returnPage:select.value};
  const pages=target.pages.map(item=>item===pg?next:item);
  const error=panelPagesError(target,{...target,pages});
  if(error){
   select.value=pg.returnPage;
   return toast(studioError(error));
  }
  pg.returnPage=next.returnPage;
  mark();
 };
}

/** Opens device and instance settings for a panel page template. */
function openPlacePageTemplate({templateId,existing,shortcutSource,choiceCatalog}){
 const target=panel(),origin=page();
 const draft=typeof panelDesign!=='undefined'&&panelDesign.draft;
 const adding=draft&&draft.page===existing;
 const model=adding?draft.template:DevicePages.resolve(state,templateId);
 if(!model||model.kind==='fixed')return;
 if(model.kind==='waste'&&existing)return editPageTemplate(templateId,{wastePage:existing});
 if(model.kind==='incidents')return openIncidentPlacement(model,existing,target,incidentSettings=>
  placeTemplatePage(target,model,{existing,shortcutSource,name:existing?.name,...incidentSettings}));
 choiceCatalog??=catalog;
 const destinations=DevicePages.navigable(state,target);
 const defaultReturnId=existing?.returnPage||destinations.find(pg=>pg.id===shortcutSource?.page)?.id||
  (destinations.includes(origin)?origin.id:destinations[0]?.id);
 const lamp=model.kind==='lamp',media=model.kind==='media',heat=model.kind==='heat',cover=model.kind==='cover';
 const defaultVolumeStep=model.volumeStep??DevicePages.defaultMediaVolumeStep;
 const grouping=DevicePages.groupKinds.includes(model.kind);
 const manual=!catalog.homey&&!catalog.nativeHomeAssistant;
 const usesCatalogue=!manual||lamp||media||heat||cover;
 const byName=(a,b)=>a.name.localeCompare(b.name);
 const plugs=lamp&&model.deviceType==='socket';
 const hueRooms=lamp&&model.deviceType==='room';
 const localHue=(plugs||hueRooms)&&manual&&catalog.homey===false&&studioEditingController()==='desktop';
 const host=existing&&document.querySelector?.('#app [data-compose-devices]');
 let selectable=[],rooms=[],savedCoverById=new Map();
 let awaitingChoices=host&&existing.devices?.length&&choiceCatalog.selectiveLive&&!choiceCatalog.complete&&!adding;
 /** Derive the mounted form’s choices from its own snapshot, separate from preview readings. */
 function loadChoices(){
  const hueChoices=localHue?DevicePages.availablePageDevices({devices:choiceCatalog.devices.filter(device=>
   device.class===(plugs?'socket':'hue-room')&&device.id.startsWith('studio-light-room:hue-'))},hueRooms,true):[];
  selectable=(plugs||hueRooms?hueChoices:cover?DevicePages.coverDevices(choiceCatalog.devices):heat?DevicePages.heatDevices(choiceCatalog.devices):media?DevicePages.mediaDevices(choiceCatalog.devices,catalog.nativeHomeAssistant):manual?[]:DevicePages.availablePageDevices(choiceCatalog,lamp)).sort(byName);
  const savedCovers={devices:cover?existing?.devices||model.devices||[]:[]};
  if(cover)DevicePages.refreshCoverDevices(savedCovers,selectable);
  savedCoverById=new Map(savedCovers.devices.map(device=>[device.id,device]));
  rooms=lamp&&!plugs&&!hueRooms&&!manual?DevicePages.availablePageDevices(choiceCatalog,true,true).sort(byName):[];
 }
 if(!awaitingChoices)loadChoices();
 const brokerOptions=(configuration.brokers||[]).filter(item=>item.enabled&&!item.protected).map(item=>({id:item.brokerid,name:item.name||item.brokerid}));
 const field=(title,name,value,required=false)=>
  (['device-name','group-name'].includes(name)?panelCaptionField:pageTemplateField)(title,`<input name="${name}" value="${esc(value||'')}" ${required?'required':''}>`);
 const headerActions=existing&&!modulePageKinds.includes(model.kind)?`<button type="button" class="small primary" data-device-page-template>${studioT('Sjablooninstellingen bewerken')}</button>`:'';
 const stale=()=>panel()!==target||host&&(adding?panelDesign.draft!==draft:page()!==existing);
 const formId=host?'compose-device-form':'place-page-template';
 const body=`<form id="${formId}">
  ${host?'':`<p class="page-device-intro">${studioT('Voeg hier jouw apparaten toe aan het sjabloon.')}</p>`}
  <div class="page-device-settings" ${host&&(cover||lamp||media||heat)&&!adding?'hidden':''}>
   ${panelCaptionField('Paginanaam',`<input name="name" maxlength="80" value="${esc(existing?.name||'')}">`)}
   ${host?'':returnPageField(destinations,existing,defaultReturnId)}
  </div>
  ${host?'':`<p class="page-device-intro">${studioT(grouping?'Sleep tussen de blokken om te ordenen. Sleep op een blok om te groeperen.':'Sleep om de volgorde te wijzigen')}</p>`}
  <div class="page-device-rows" data-device-page-rows></div>
  <div class="page-device-group-status" role="status"></div>
  <div class="page-device-add-actions">
   <button type="button" class="page-device-add" data-device-page-add ${['list','lamp','cover','media','heat'].includes(model.kind)?'':'hidden'}>
    <span aria-hidden="true">+</span> ${studioT(plugs?'Stekker toevoegen':hueRooms?'Ruimte toevoegen':heat?'Kamer toevoegen':lamp?'Lamp toevoegen':cover?'Raambekleding toevoegen':'Apparaat toevoegen')}
   </button>
   ${lamp&&!plugs&&!hueRooms&&!manual?`<button type="button" class="page-device-add" data-device-page-add-room ${rooms.length?'':'disabled'}>
    <span aria-hidden="true">+</span> ${studioT('Ruimte toevoegen')}
   </button>`:''}
  </div>
  <p class="page-device-error" role="alert" data-page-template-error></p></form>`;
 const footer=`<button type="button" ${host?'data-cancel-devices':'data-action="close"'}>${studioT('Annuleren')}</button>
  <button class="primary" type="submit" form="${formId}">${studioT('Opslaan')}</button>`;
 if(host){
  host.innerHTML=`<div class="compose-device-head"><h3>${esc(host.dataset.composeDevices)}</h3><div class="row">${footer}</div></div>${body}`;
  host.querySelector('[data-cancel-devices]').onclick=()=>finishModuleSource(host);
 }else modal(studioT('Apparaten kiezen'),model.name,body,footer,{headerActions});
 const form=host?host.querySelector('form'):$('#place-page-template');
 const rows=form.querySelector('[data-device-page-rows]');
 const add=form.querySelector('[data-device-page-add]');
 const addRoom=form.querySelector('[data-device-page-add-room]');
 const deviceChoices=new WeakMap();
 const retainedDevices=new WeakMap();
 const editingController=studioEditingController();
 const groupStatus=form.querySelector('.page-device-group-status');
 const deviceRows=()=>Array.from(rows.querySelectorAll('.page-device-card'));
 const groupRows=()=>Array.from(rows.children).filter(row=>row.matches('.page-device-group'));

 /** Updates source availability and the actions available in the current arrangement. */
 const refreshRows=()=>{
  const selections=Array.from(rows.querySelectorAll('select[name="device"]'),select=>[select,select.value]);
  const used=new Set(selections.map(([,id])=>id));
  for(const [select,id] of selections){
   const {choices,placeholder}=deviceChoices.get(select);
   select.innerHTML=templateSourceOptions(choices.filter(device=>device.id===id||!used.has(device.id)),id,placeholder);
  }
  add.disabled=usesCatalogue&&!selectable.some(device=>!used.has(device.id));
  if(addRoom)addRoom.disabled=!rooms.some(room=>!used.has(room.id));
  refreshArrangement();
 };

 /** Updates controls according to the current block arrangement. */
 function refreshArrangement(){
  const allRows=deviceRows();
  for(const row of allRows){
   const locked=!grouping&&retainedDevices.has(row);
   row.querySelector('[data-device-page-up]').disabled=locked||!row.previousElementSibling;
   row.querySelector('[data-device-page-down]').disabled=locked||!row.nextElementSibling;
   row.toggleAttribute('data-movable',!locked&&allRows.length>1);
   const extract=row.querySelector('[data-group-extract]');
   if(extract)extract.hidden=row.parentElement===rows;
  }
  for(const group of groupRows()){
   group.querySelector('[data-group-up]').disabled=!group.previousElementSibling;
   group.querySelector('[data-group-down]').disabled=!group.nextElementSibling;
  }
 }

 /** Finds the first editable field or focusable source on a device card. */
 const firstField=card=>card.querySelector('select:not(:disabled),input:not(:disabled),.template-source-badge[tabindex]');

 /** Removes group containers whose last two members have been separated. */
 function flattenSmallGroups(){
  for(const group of groupRows()){
   const members=group.querySelector('.page-device-group-members');
   if(members.childElementCount<2)group.replaceWith(...members.children);
  }
 }

 /** Creates the group controls and keeps all member inputs in the existing form. */
 function addGroup(id,name,firstRow){
  const group=document.createElement('section');
  group.className='page-device-group';
  group.dataset.deviceGroup=id;
  group.innerHTML=`<div class="page-device-group-title">
   ${field('Groepsnaam','group-name',name)}
   <div class="page-device-actions">
    <button type="button" data-group-up aria-label="${esc(studioT('Omhoog verplaatsen'))}">↑</button>
    <button type="button" data-group-down aria-label="${esc(studioT('Omlaag verplaatsen'))}">↓</button>
    <button type="button" data-group-dissolve>${esc(studioT('Ontbinden'))}</button>
   </div></div><div class="page-device-group-members"></div>`;
  const input=group.querySelector('input');
  input.placeholder=studioT('Groep');
  input.maxLength=80;
  const members=group.lastElementChild;
  rows.insertBefore(group,firstRow);
  group.querySelector('[data-group-dissolve]').addEventListener('click',()=>{
   const first=members.firstElementChild;
   group.replaceWith(...members.children);
   refreshRows();
   if(first)firstField(first)?.focus();
  });
  group.querySelector('[data-group-up]').addEventListener('click',()=>moveRow(group,group.previousElementSibling));
  group.querySelector('[data-group-down]').addEventListener('click',()=>moveRow(group,group.nextElementSibling?.nextElementSibling||null));
  return group;
 }

 /** Moves a device or group within its current list using the existing arrows. */
 function moveRow(row,before){
  if(!grouping&&retainedDevices.has(row)||before===row||before===row.nextElementSibling)return false;
  row.parentElement.insertBefore(row,before);
  refreshArrangement();
  return true;
 }

 /** Applies a drop or extracts a device from its group. */
 function dropRow(row,destination,edge){
  if(edge==='inside'){
   let group=destination.closest('.page-device-group');
   if(group?.contains(row))return;
   if(group?.lastElementChild.childElementCount>=DevicePages.maxDeviceGroupMembers){
    groupStatus.textContent=studioT('Deze groep heeft het maximale aantal apparaten.');
    return;
   }
   if(!group){
    const select=destination.querySelector('select[name="device"]');
    const name=destination.querySelector('[name="device-name"]')?.value.trim()||
     deviceChoices.get(select)?.choices.find(device=>device.id===select.value)?.name||
     retainedDevices.get(destination)?.name||studioT('Groep');
    group=addGroup(newStudioUuid(),name.slice(0,80),destination);
    group.lastElementChild.append(destination);
   }
   group.lastElementChild.append(row);
  }else{
   const container=destination.parentElement;
   container.insertBefore(row,edge==='before'?destination:destination.nextElementSibling);
  }
  groupStatus.textContent='';
  flattenSmallGroups();
  refreshArrangement();
 }
 bindTemplateDeviceDrag(rows,dropRow,grouping,row=>row.matches('[data-movable],.page-device-group'));
 function addDevice(initial,room=!plugs&&!hueRooms&&DevicePages.isLightRoom(initial?.id)){
  const row=document.createElement('fieldset');
  row.className='page-device-card';
  row.dataset.entry=initial?.id||'';
  const savedController=studioSourceController(initial?.status)||studioSourceController(initial?.id);
  const locked=Boolean(savedController&&editingController&&savedController!==editingController);
  if(locked){
   retainedDevices.set(row,initial);
   row.dataset.foreignSource='true';
   row.title=studioT('Bewerken in ⟦0⟧',{0:controllerConnections[savedController].title});
  }
  const fields=document.createElement('div');
  fields.className='page-device-fields';
  if(usesCatalogue){
   const sources={};
   /** Keep a missing source selectable and bind direction only when the real endpoints are known. */
   function populateChoices(){
    const options=room?rooms:selectable;
    sources.choices=initial&&!options.some(device=>device.id===initial.id)?[...options,initial]:options;
    if(cover&&!locked&&!awaitingChoices)bindCoverDirection(fields,select,options,savedCoverById.get(initial?.id));
   }
   const label=plugs?'Stekker':hueRooms||room?'Ruimte':lamp?'Lamp':heat?'Thermostaat':cover?'Raambekleding':'Apparaat';
   const placeholder=plugs?'Kies een stekker':hueRooms||room?'Kies een ruimte':lamp?'Kies een lamp':heat?'Kies een thermostaat':cover?'Kies een raambekleding':'Kies een apparaat';
   fields.innerHTML=`<div class="page-device-source" data-template-source></div>`+
    pageTemplateField(label,`<select name="device" required>${initial?actionOption(initial.id,initial.name,initial.id):''}</select>`)+
    field('Weergavenaam','device-name',initial?.name);
   const select=fields.querySelector('select[name="device"]');
   const displayName=fields.querySelector('[name="device-name"]');
   sources.placeholder=placeholder;
   deviceChoices.set(select,sources);
   populateChoices();
   const badge=fields.querySelector('[data-template-source]');
   const updateBadge=()=>{badge.innerHTML=studioSourceBadge(studioSourceController(select.value),locked);};
   updateBadge();
   const heatFields=document.createElement('div');
   if(heat)fields.append(heatFields);
   const updateHeatFields=(device,refresh=false)=>{
    if(!heat)return;
    if(!device){heatFields.replaceChildren();return;}
    const measured=refresh?heatFields.querySelector('[name=heat-measured]')?.value:device.measured;
    const measuredOptions=awaitingChoices?[]:choiceCatalog.devices.flatMap(item=>(item.capabilities||[])
     .filter(cap=>cap.id.split('.')[0]==='measure_temperature'&&cap.type==='number'&&cap.getable&&(!cap.units||cap.units===device.unit))
     .map(cap=>({id:item.id+'|'+cap.id,name:item.name+' · '+(cap.title||studioT('Gemeten temperatuur'))})));
    if(!measuredOptions.some(choice=>choice.id===measured))
     measuredOptions.unshift({id:measured,name:studioT('Gemeten temperatuur')});
    if(refresh){
     const choice=heatFields.querySelector('[name=heat-measured]');
     if(choice)choice.innerHTML=pageTemplateOptions(measuredOptions,measured,'Kies een temperatuurbron');
     return;
    }
    heatFields.innerHTML=pageTemplateField('Gemeten temperatuur',`<select name="heat-measured">${pageTemplateOptions(measuredOptions,device.measured,'Kies een temperatuurbron')}</select>`);
   };
   const volumeFields=media?document.createElement('div'):null;
   if(volumeFields)fields.append(volumeFields);
   /** Shows the saved step or copies the current template default for a new selection. */
   const updateVolumeFields=device=>{
    const adjustable=DevicePages.mediaVolumeStep(device)!==undefined;
    const savedStep=device?.id===initial?.id?DevicePages.mediaVolumeStep(initial):undefined;
    const step=savedStep??defaultVolumeStep;
    volumeFields.innerHTML=adjustable?mediaVolumeStepField('Volumestap (%)','media-volume-step',step):'';
    volumeFields.hidden=!adjustable;
   };
   if(awaitingChoices)sources.refresh=()=>{
    populateChoices();
    if(select.value===initial?.id)updateHeatFields(initial,true);
   };
   if(media)updateVolumeFields(sources.choices.find(device=>device.id===initial?.id));
   updateHeatFields(initial);
   if(locked)for(const control of fields.querySelectorAll('input,select'))control.disabled=true;
   select.addEventListener('change',()=>{
    const device=sources.choices.find(device=>device.id===select.value);
    displayName.value=device?.name||'';
    updateHeatFields(device);
    if(media)updateVolumeFields(device);
    updateBadge();
    refreshRows();
   });
  }else{
   const status=MqttModel.decode(initial?.status),toggle=MqttModel.decode(initial?.actions?.[0]);
   const down=MqttModel.decode(initial?.actions?.[1]),up=MqttModel.decode(initial?.actions?.[2]);
   fields.innerHTML=field('Weergavenaam','device-name',initial?.name,true)+
    pageTemplateField('MQTT-server',`<select name="broker" required>${pageTemplateOptions(brokerOptions,status?.broker)}</select>`)+
    field('Status-topic','status',status?.topic,true)+field('Knopactie-topic','command',toggle?.topic,true)+
    field('Bericht voor aan / uit','toggle',toggle?.payload??'TOGGLE')+
    field('Niveau-topic (optioneel)','level',MqttModel.decode(initial?.level)?.topic)+
    field('Aanpassen-topic (optioneel)','adjust',down?.topic)+field('Bericht voor minder','down',down?.payload??'-5')+
    field('Bericht voor meer','up',up?.payload??'5');
  }
  const actions=document.createElement('div');
  actions.className='page-device-actions';
  const upName=esc(studioT('Omhoog verplaatsen')), downName=esc(studioT('Omlaag verplaatsen'));
  const removeName=esc(studioT('Verwijderen'));
  actions.innerHTML=`${grouping?`<button type="button" data-group-extract hidden>${esc(studioT('Uit groep halen'))}</button>`:''}
   <button type="button" data-device-page-up aria-label="${upName}" title="${upName}">
    <span aria-hidden="true">↑</span></button>
   <button type="button" data-device-page-down aria-label="${downName}" title="${downName}">
    <span aria-hidden="true">↓</span></button>
   <button type="button" class="danger" data-device-page-remove aria-label="${removeName}" title="${removeName}">
    <span aria-hidden="true">${svg('trash')}</span></button>`;
  actions.querySelector('[data-group-extract]')?.addEventListener('click',()=>{
   const group=row.closest('.page-device-group');
   if(group)dropRow(row,group,'after');
  });
  const up=actions.querySelector('[data-device-page-up]'),down=actions.querySelector('[data-device-page-down]');
  up.addEventListener('click',()=>{
   if(!up.disabled&&moveRow(row,row.previousElementSibling))(up.disabled?down:up).focus();
  });
  down.addEventListener('click',()=>{
   if(!down.disabled&&moveRow(row,row.nextElementSibling.nextElementSibling))(down.disabled?up:down).focus();
  });
  actions.querySelector('[data-device-page-remove]').addEventListener('click',()=>{
   const next=row.nextElementSibling||row.previousElementSibling;
   row.remove();
   flattenSmallGroups();
   const focusRow=next?.matches('.page-device-card')?next:deviceRows()[0]||addDevice(undefined,room);
   refreshRows();
   firstField(focusRow)?.focus();
  });
  row.append(fields,actions);
  rows.append(row);
  return row;
 }
 const initialRows=new Map((existing?.devices||model.devices||[]).map(item=>[item.id,addDevice(item)]));
 for(const saved of existing?.deviceGroups||[]){
  const members=saved.members.map(id=>initialRows.get(id));
  const first=[...rows.children].find(row=>members.includes(row));
  addGroup(saved.id,saved.name,first).lastElementChild.append(...members);
 }
 if(!rows.childElementCount)addDevice();
 refreshRows();
 function addAndFocus(room){
  const row=addDevice(undefined,room);
  refreshRows();
  row.querySelector('select,input').focus();
 }
 add.addEventListener('click',()=>addAndFocus(false));
 addRoom?.addEventListener('click',()=>addAndFocus(true));
 const templateButton=form.closest('dialog')?.querySelector('[data-device-page-template]');
 if(templateButton||host){
  /** Compare direction edits relative to the saved endpoints, even when they arrive later. */
  const deviceDraft=()=>{
   const data=new FormData(form);
   if(cover)data.delete('cover-direction');
   const arrangement=deviceRows().map(row=>{
    const direction=cover&&row.querySelector('[name=cover-direction]');
    return [row.closest('.page-device-group')?.dataset.deviceGroup||'',
     Boolean(direction&&direction.checked!==direction.defaultChecked)];
   });
   return JSON.stringify([arrangement,...data]);
  };
  const originalDraft=deviceDraft();
  // Enrich the mounted rows without replacing edits, group order, focus or scroll position.
  if(host&&awaitingChoices)host.refreshChoices=next=>{
   choiceCatalog=next;
   awaitingChoices=false;
   loadChoices();
   for(const select of rows.querySelectorAll('select[name="device"]'))deviceChoices.get(select).refresh();
   refreshRows();
  };
  const changed=()=>{
   if(deviceDraft()!==originalDraft){
    const error=form.querySelector('[data-page-template-error]');
    error.textContent=studioT('Bewaar eerst je wijzigingen aan deze pagina.');
    error.scrollIntoView({block:'nearest'});
    return true;
   }
   return false;
  };
  if(host)host.sourceChanged=()=>deviceDraft()!==originalDraft;
  const openSettings=()=>{
   if(!form.closest('dialog')?.open||!DevicePages.resolve(state,templateId)||changed())return;
   openPageTemplate(templateId);
  };
  templateButton?.addEventListener('click',async ()=>{
   templateButton.disabled=true;
   try{
    await ensureVisualExamples().catch(()=>{});
    if(form.isConnected)await openWithEditorCatalogue(templateButton,openSettings);
   }finally{templateButton.disabled=false;}
  });
 }
 /** Ignore empty selectors only in the preview. Saving and navigation require every row. */
 const readPlacement=({preview=false}={})=>{
   const orderedRows=deviceRows();
   const devices=orderedRows.map(row=>{
    if(retainedDevices.has(row))return retainedDevices.get(row);
    if(!usesCatalogue)return mqttPageDevice(row);
    const id=row.querySelector('[name=device]').value;
    if(preview&&!id)return null;
    const source=(!plugs&&!hueRooms&&DevicePages.isLightRoom(id)?rooms:selectable).find(device=>device.id===id)||existing?.devices?.find(device=>device.id===id)||model.devices?.find(device=>device.id===id);
    if(!source)throw Error(model.kind==='lamp'?'Kies een lamp.':'Kies een apparaat.');
    const name=row.querySelector('[name=device-name]').value.trim();
    if(heat){
     const measured=row.querySelector('[name=heat-measured]').value;
     const previous=existing?.devices?.find(device=>device.id===id);
     const controls=previous?.controls?.map(old=>source.modes.find(mode=>mode.source===old.source&&mode.value===old.value)).filter(Boolean);
     return {...source,name:name||source.name,measured,...(controls?{controls}:{})};
    }
    const volumeStep=row.querySelector('[name=media-volume-step]');
    if(volumeStep)return DevicePages.withMediaVolumeStep({...source,name:name||source.name},volumeStep.valueAsNumber);
    if(cover&&row.querySelector('[name=cover-direction]')?.checked){
     const [open,close,...rest]=source.actions;
     return {...source,name:name||source.name,actions:[close,open,...rest]};
    }
    return {...source,name:name||source.name};
   });
   const groups=groupRows();
   const deviceGroups=[];
   if(groups.length){
    const ids=new Map(orderedRows.map((row,index)=>[row,devices[index]?.id]));
    for(const group of groups){
     const members=Array.from(group.lastElementChild.children,row=>ids.get(row));
     const selected=preview?members.filter(Boolean):members;
     if(preview&&selected.length<2)continue;
     deviceGroups.push({id:group.dataset.deviceGroup,
      name:group.querySelector('[name=group-name]').value.trim()||studioT('Groep'),members:selected});
    }
   }
   return {devices:preview?devices.filter(Boolean):devices,deviceGroups};
 };
 watchPlacementPreview(form,()=>{
  const {devices,deviceGroups}=readPlacement({preview:true});
  if(!devices.length)return adding?'':pageTemplatePreview(model);
  return deviceHTML({...target,id:'draft:'+target.id},{...existing,devices,deviceGroups,
   id:existing?.id||'draft',templateId:model.id,name:form.elements.namedItem('name').value.trim()||model.name},false,false);
 });
 /** Validate the same fields for an explicit submit and an in-panel transition. */
 const applyFields=async event=>{
  const fields=new FormData(form);
  const submit=event?.submitter;
  if(stale()||submit?.disabled)return;
  if(submit)submit.disabled=true;
  try{
   const {devices,deviceGroups}=readPlacement();
   if(typeof authorizeTemplateDevices==='function'){
    await authorizeTemplateDevices(devices);
    if(!form.isConnected||stale())return;
   }
   return placeTemplatePage(target,model,{existing,name:fields.get('name').trim(),
    returnPage:host?existing.returnPage:fields.get('return-page'),devices,deviceGroups,shortcutSource})!==false;
  }catch(error){
   if(host)panelFormError(form,error.message);
   else form.querySelector('[data-page-template-error]').textContent=studioError(error.message);
  }finally{if(submit)submit.disabled=false;}
 };
 if(host)form.stagePanel=()=>applyFields(null);
 form.addEventListener('submit',event=>{
  event.preventDefault();
  return applyFields(event);
 });
}

/** Confirm removal of the selected page or its current extra sheet, with the exact scope. */
function askRemovePanelPage(id){
 const p=panel(),pg=p.pages.find(item=>item.id===id);
 const pages=DevicePages.removePage(p,id,state);
 if(!pg||!pages)return;
 const connected=!pg.buttonSheetOf&&(Object.keys(pg.navigation||{}).length||pg.deviceLinks?.some(Boolean)||
  p.pages.some(item=>item.id!==id&&(Object.keys(item.navigation||{}).some(key=>DevicePages.navigationEntry(item,key)?.page===id)||
   item.deviceLinks?.some(link=>link?.page===id))));
 const body=connected?[studioT('De geplaatste pagina ‘⟦0⟧’ en de verbindingen van en naar die pagina worden verwijderd.',{0:pg.name})]:[];
 if(p.pages.some(sheet=>sheet.buttonSheetOf===id))body.push(studioT('Alle knopbladen van deze pagina worden ook verwijderd.'));
 for(const next of pages){
  const previous=p.pages.find(item=>item.id===next.id);
  if(previous.returnPage!==next.returnPage)
   body.push(studioT('Zonder herkomst gaat Terug op ⟦0⟧ voortaan naar ⟦1⟧.',{0:next.name,1:pages.find(item=>item.id===next.returnPage).name}));
 }
 const sheets=pg.buttonSheetOf&&DevicePages.buttonSheets(p,pg);
 if(sheets?.length===2)body.push(studioT('Alleen het eerste knopblad blijft over. De bladerknop linksonder verdwijnt.'));
 modal(sheets?studioT('Knopblad verwijderen?'):studioT('Pagina verwijderen?'),
  sheets?studioT('Weet je zeker dat je knopblad ⟦0⟧ van ‘⟦1⟧’ met alle knoppen wilt verwijderen?',{0:sheets.indexOf(pg)+1,1:sheets[0].name}):
  connected?p.name:studioT('⟦0⟧ wordt uit ⟦1⟧ verwijderd.',{0:pg.name,1:p.name}),
  body.map(line=>`<p>${esc(line)}</p>`).join(''),
  `<button type="button" data-action="close" autofocus>${studioT('Annuleren')}</button>
   <button type="button" class="danger" data-action="confirm-remove" data-value="${esc(id)}">${studioT('Verwijderen')}</button>`);
}

/** Remove only the confirmed page or sheet, retaining designs still used by a deployed panel. */
function confirmRemovePanelPage(id){
 const p=panel(),pages=DevicePages.removePage(p,id,state);
 if(!pages||page().id!==id)return;
 let previousSheet;
 if(page().buttonSheetOf){
  // Keep the main screen and all other sheets, selecting the previous sheet even on a non-start page.
  const sheets=DevicePages.buttonSheets(p,page());
  previousSheet=sheets[sheets.findIndex(item=>item.id===id)-1];
  if(!previousSheet)return;
  const error=panelPagesError(p,{...p,pages});
  if(error)return toast(studioError(error));
  editor=null;
  panelDesign={mode:'edit',slot:-1,buttonList:true};
 }
 const module=DevicePages.resolve(state,page().templateId);
 const removeModule=module&&modulePageKinds.includes(module.kind)&&
  !state.panels.some(other=>(other===p?pages:other.pages).some(pg=>pg.templateId===module.id))&&
  !(typeof configuration!=='undefined'&&configuration?.panels?.some(other=>other.appliedTemplateIds?.includes(module.id)));
 if(removeModule)state.pageTemplates=state.pageTemplates.filter(t=>t!==module);
 if(DevicePages.isSwitch(state,page())){
  const removed='switch|'+id;
  const clear=(face,main=false)=>{
   if(!face)return;
   for(const gesture of DevicePages.navigationGestures)for(const side of [0,1]){
    if(ButtonFaces.action(face,side,gesture)!==removed)continue;
    ButtonFaces.setAction(face,side,'none',gesture);
    if(main)delete face.actionTemplates;
   }
  };
  for(const module of state.modules)clear(module);
  for(const screen of state.screens)clear(screen.mainButtons,true);
 }
 p.pages=pages;
 if(p.startPageId===id)delete p.startPageId;
 if(typeof editor!=='undefined'&&editor?.defaultButton&&editor.placement.page===id)editor=null;
 mark();
 closeModal();
 selectPage(previousSheet?.id||DevicePages.startPage(p,state).id);
}

// Read optional metadata from the current preview without replacing live capability values.
function previewPlayerMetadata(id){
 return (!catalog.complete&&devicePagePreviewState.mediaMetadata?.get(id))||catalog.devices.find(device=>device.id===id);
}

// Fetch only media choices after rendering. Ignore replies for a closed or replaced detail.
async function loadPreviewPlayers(cursor,selection){
 const workspace=state,request=cursor.mediaRequest=Symbol();
 const result=await editorDeviceChoices('media');
 if(!result||state!==workspace||cursor!==devicePagePreviewState||cursor.mediaRequest!==request||cursor.selected!==selection)return;
 if(result!==catalog)cursor.mediaMetadata=new Map(result.devices.map(({id,mediaFavorites,mediaGroups})=>[id,{mediaFavorites,mediaGroups}]));
 render();
}

// Prefer live favourites over the saved selection.
function previewMediaFavorites(item,panel){
 const [id,status]=item.status.split('|');
 const source=previewPlayerMetadata(id)?.mediaFavorites;
 const live=status.startsWith('state.media_player.')?source?.[status.slice('state.'.length)]:source;
 const items=live==null?item.favorites||[]:DevicePages.mediaFavorites(live);
 const all=previewFirmwareSupports(panel,DevicePages.MEDIA_FAVORITES_ALL_BUILD);
 const categorized=DevicePages.showMediaFavoriteCategories(items,
  previewFirmwareSupports(panel,DevicePages.MEDIA_FAVORITE_CATEGORIES_BUILD)&&
  (live==null?item.favoriteCategories===true:DevicePages.categorizedMediaFavorites(live)),all);
 return {items,categorized,all:categorized&&all&&items.some(item=>!item.category)};
}
const mediaGroupColors=['#A6422F','#287045','#794078','#8B6419','#97345C'];

// Returns the group color for the supported palette.
const mediaGroupColor=number=>mediaGroupColors[number-1];

// Labels grouped players with the existing link icon and group number.
function mediaGroupBadgeMarkup(number,color,symbol=DevicePages.MEDIA_GROUP_ICON){
 return number?`<small class="visual-room-group" style="color:${color}" role="img" aria-label="${esc(studioT('Groep ⟦0⟧',{0:number}))}"><span aria-hidden="true">${iconImage(symbol,color)}</span>${esc(number)}</small>`:'';
}
function previewMediaGroups(item){
 if(!catalog.homey&&!catalog.nativeHomeAssistant)return [];
 const [id,status]=item.status.split('|');
 const source=previewPlayerMetadata(id)?.mediaGroups;
 const peers=status.startsWith('state.media_player.')?source?.[status.slice('state.'.length)]:source;
 return peers??item.groups??[];
}

let devicePagePreviewState={id:null,sheet:0,selected:null,mode:null};
function previewMediaPlaying(cursor,item,reported){
 const pending=cursor.playbackPending;
 if(pending?.source!==item.status)return reported==='Speelt';
 if(pending.playing===(reported==='Speelt')){
  cursor.playbackPending=null;
  return pending.playing;
 }
 return pending.playing;
}
async function previewMediaPlayback(cursor,item,favorite,button){
 if(cursor.playbackBusy)return;
 const reported=DevicePages.mediaStatus(capabilityFor({source:item.status})?.value,item.playingStatus);
 const current=cursor.playingFavorite;
 const known=favorite&&current?.source===item.status&&current.id===favorite.id;
 const action=favorite&&!known?DevicePages.favoriteAction(item.status,favorite.id):item.actions[0];
 if(!action)return;
 const playing=favorite&&!known||!previewMediaPlaying(cursor,item,reported);
 const pending={source:item.status,playing};
 cursor.playbackBusy=true;
 cursor.playbackPending=pending;
 if(favorite&&!known)cursor.playingFavorite={source:item.status,id:favorite.id};
 const key=button.dataset.value;
 render();
 const control=[...document.querySelectorAll('[data-device-page-preview] [data-value]')].find(item=>item.dataset.value===key)||button;
 const applied=await testPreviewButton(control,action);
 cursor.playbackBusy=false;
 if(!applied){
  cursor.playbackPending=null;
  cursor.playingFavorite=current;
 }else{
  setTimeout(()=>{
   if(cursor.playbackPending!==pending)return;
   cursor.playbackPending=null;
   if(cursor===devicePagePreviewState)render();
  },15000);
  await refreshControllerValues([item.status]).catch(()=>{});
 }
 if(cursor===devicePagePreviewState)render();
}
/** Sends the preview command for each group member through its existing controller route. */
async function testTemplateDeviceCommand(button,device,command){
 const directed=DevicePages.lampPressEvent(command);
 if(!device?.groupMembers){
  const action=directed?DevicePages.lampPressCommands(device,command)[0]?.action:command;
  if(action)return testPreviewButton(button,action);
  return;
 }
 if(button.getAttribute('aria-busy')==='true')return;
 button.setAttribute('aria-busy','true');
 try{
  let on;
  if(command===240||DevicePages.groupLampToggle(device,command)){
   const sources=device.groupMembers.map(member=>member.status);
   await refreshControllerValues(sources);
   const readings=sources.map(source=>capabilityFor({source})?.value);
   if(readings.every(value=>[true,false,'true','false','on','off'].includes(value)))on=readings.some(DevicePages.lampIsOn);
  }
  if(command===240&&on===undefined)throw Error('De actuele schakelstand van de groep is niet beschikbaar.');
  const commands=directed?DevicePages.lampPressCommands(device,command,on):DevicePages.groupCommands(device,command,on);
  if(!commands.length)return;
  const result=await Promise.allSettled(commands.map(({device,action})=>{
   const locallyManaged=catalog.nativeHomeAssistant&&DisplayModel.templateSourceController(device.id)==='Home Assistant';
   return locallyManaged&&typeof localStudioRequest==='function'?
    localStudioRequest('POST','/studio/preview/action',{action}):api('POST','/studio/preview/action',{action});
  }));
  const failed=result.filter(item=>item.status==='rejected').length;
  showPreviewFeedback(button,failed?studioT('Een of meer apparaten hebben de groepsactie niet bevestigd.'):
   studioT('Groepsactie uitgevoerd.'));
 }catch(error){showPreviewFeedback(button,studioT('Actie mislukt. ⟦0⟧',{0:error.message}));}
 finally{button.removeAttribute('aria-busy');}
}

// Projects the live audio membership from the same fulfilled values used in the editor.
function liveAudioOverview(panel,page){
 const sources=[],players=new Map();
 if(catalog.homey||catalog.nativeHomeAssistant){
  for(const device of DevicePages.entries(panel).filter(device=>device.actions?.length===7)){
   const source=DevicePages.mediaGroupSource(device.status);
   const peers=capabilityFor({source})?.value;
   sources.push(source);
   players.set(DevicePages.mediaPlayerId(device.status),Array.isArray(peers)?peers:[]);
  }
 }
 const numbers=DevicePages.mediaGroupNumbers(players);
 const entries=DevicePages.mediaOverviewEntries(page.devices,device=>numbers.get(DevicePages.mediaPlayerId(device.status)));
 return {entries,sources};
}

// Selects the current group whose overview tile opened the detail, even after its representative changes.
function audioPreviewGroup(overview,cursor){
 return cursor.mediaAnchor?overview.entries.find(entry=>entry.members.some(device=>device.id===cursor.mediaAnchor)):null;
}

// Reserves a button for room linking beside the members, with its own sheet on one bar.
function mediaMemberLayout(count,slots){
 const capacity=Math.max(1,slots-1);
 return {capacity,sheets:slots===1?count+1:Math.ceil(count/capacity)};
}
// Merges the placed members' favorites at browse time and remembers each original player.
function audioPreviewFavorites(item,group,panel){
 if(!group)return previewMediaFavorites(item,panel);
 const items=new Map();
 for(const device of group.members)for(const favorite of previewMediaFavorites(device,panel).items){
  const key=DevicePages.mediaFavoriteName(favorite.name);
  if(!items.has(key))items.set(key,{...favorite,device});
 }
 return {items:[...items.values()].slice(0,128)};
}

/** Routes an editor preview action to the active page type. */
async function navigateDevicePagePreview(action,button,shortcut){
 const preview=button?.closest('[data-device-page-preview]');
 const p=state.panels.find(item=>item.id===preview?.dataset.devicePreviewPanel)||panel();
 const savedPage=p?.pages.find(item=>item.id===preview?.dataset.devicePreviewPage)||page();
 const pg=DevicePages.overviewPage(DevicePages.resolve(state,savedPage?.templateId)?.kind==='cover'?
  coverPreviewPage(savedPage):savedPage);
 if(action.startsWith('incident:'))return navigateIncidentPagePreview(action,p,pg,button);
 if(/^(on|off|toggle)\|/.test(action)&&DevicePages.resolve(state,pg?.templateId)?.kind==='car')
  return testPreviewButton(button,action);
 if(action==='car:target'){
  const t=DevicePages.resolve(state,pg?.templateId);
  if(t?.kind!=='car'||!t.target)return;
  const car=DevicePages.car,key=car.keys(p,t).find(k=>k.role==='target');
  if(!key)return;
  const previous=carPreviewTargets.get(t);
  const current=previous?.level??car.currentTarget(t,id=>capabilityFor({source:t.device+'|'+id})?.value);
  const level=car.nextTarget(key.levels,current);
  clearTimeout(previous?.timer);
  const caption=button?.querySelector('.template-caption');
  if(caption)caption.textContent=level+'%';
  const timer=setTimeout(()=>{
   carPreviewTargets.delete(t);
   const label=car.targetCaption({...key,carLabel:studioT(key.name)},key.carGoal&&capabilityFor({source:key.carGoal})?.value);
   if(caption)caption.textContent=label;
   if(caption&&!caption.isConnected)render();
  },5000);
  carPreviewTargets.set(t,{level,timer});
  return toast(studioT('Laaddoel')+' '+level+'% · '+studioT('Voorbeeld'));
 }
 if(action.startsWith('car:')||action.startsWith('waste:')){
  if(!p||!pg)return;
  navigatePreviewSubview(p,pg,action==='waste:more'||action==='car:charge'?action:undefined,Boolean(button?.closest('[data-overview-panel]')));
  if(catalog.selectiveLive)await refreshControllerValues().catch(()=>{});
  return;
 }
 if(action.startsWith('energy:')){
  if(!p||!pg)return;
  navigatePreviewSubview(p,pg,action==='energy:overview'?undefined:action,Boolean(button?.closest('[data-overview-panel]')));
  return;
 }
 if(action.startsWith('weather:')){
  if(!p||!pg)return;
  const overview=Boolean(button?.closest('[data-overview-panel]'));
  if(action==='weather:back'&&returnFromPreviewPage(p,overview))return;
  const template=DevicePages.resolve(state,pg.templateId);
  const primary=WeatherTemplates.pageViews(template)[0].id;
  navigatePreviewSubview(p,pg,action==='weather:back'||action==='weather:'+primary?undefined:action,overview);
  if(catalog.selectiveLive&&action!=='weather:back'){
   const readings=WeatherTemplates.pageElements(template,action.split(':')[1]).flatMap(element=>element.source?[element.source]:[]);
   if(readings.length)void refreshControllerValues(readings).catch(()=>{});
  }
  return;
 }
 if(!pg?.devices?.length)return;
 const cursor=devicePagePreviewState;
 const template=previewDeviceTemplate(p,pg,false,false);
 const openScenes=shortcut==='scenes';
 if(shortcut!==undefined&&!openScenes&&!['detail','favorites','groups'].includes(shortcut)){
  const device=pg.devices.find(item=>item.id===action);
  if(!button?.isConnected||!device||cursor.selected)return;
  if(template?.kind==='lamp'&&DevicePages.lampPressEvent(shortcut)){
   await testTemplateDeviceCommand(button,device,shortcut);
  }else if(template?.kind==='media'&&liveAudioOverview(p,pg).entries.some(entry=>entry.device===device&&entry.number)){
   const grouped=DevicePages.mediaGroupDeviceAction(device,p,DevicePages.layout(p).select[0],shortcut);
   if(grouped)await testPreviewButton(button,grouped);
  }else{
   const command=DevicePages.overviewShortcutAction(device,shortcut);
   if(command)await testTemplateDeviceCommand(button,device,command);
  }
  return;
 }
 const audio=template?.kind==='media'?liveAudioOverview(p,pg):null;
 const group=audio&&audioPreviewGroup(audio,cursor);
 const selectedAudio=audio&&pg.devices.find(device=>device.id===cursor.selected);
 const groupedDetail=Boolean(group&&!cursor.mediaIndividual);
 const favoriteDevice=groupedDetail?group.device:selectedAudio;
 const favorites=favoriteDevice?audioPreviewFavorites(favoriteDevice,groupedDetail&&group,p):{items:[]};
 const categories=favorites.all?[...DevicePages.mediaFavoriteCategories,DevicePages.allMediaFavorites]:
  DevicePages.mediaFavoriteCategories;
 let focusAction=action,command;
 if(groupedDetail&&action.startsWith('media-live-control:')){
  cursor.lastMedia='toggle';
  const index=Number(action.slice('media-live-control:'.length));
  const command=favoriteDevice.actions[index];
  if(!command)return;
  const operation=({0:'playback',2:'previous',3:'next',5:'volume',6:'volume'})[index];
  if(operation)await testPreviewButton(button,DevicePages.mediaGroupControl(favoriteDevice.status,operation,
   index>=5?Number(command.split('|').at(-1)):''));
  return;
 }
 if(favoriteDevice){
  if(action==='media-playback'||action.startsWith('media-control:'))cursor.lastMedia='toggle';
  if(action==='media-favorites')cursor.lastMedia='favorites';
  if(action==='media-groups'||action==='media-more')cursor.lastMedia='groups';
 }
 if(favoriteDevice&&(action==='media-playback'||action==='media-favorite-play')){
  if(favoriteDevice.groupMembers){
   await testTemplateDeviceCommand(button,favoriteDevice,favoriteDevice.actions[0]);
   return;
  }
  const items=DevicePages.favoritesInCategory(favorites.items,cursor.favoriteCategory);
  const favorite=action==='media-favorite-play'&&items.length?items[cursor.favorite%items.length]:null;
  if(groupedDetail){
   if(favorite)await testPreviewButton(button,DevicePages.mediaGroupControl(favorite.device.status,'favorite',favorite.id));
   else if(action==='media-playback')await testPreviewButton(button,DevicePages.mediaGroupControl(favoriteDevice.status,'playback'));
  }else if(favorite&&!favoriteDevice.playback)await testPreviewButton(button,DevicePages.favoriteAction(favoriteDevice.status,favorite.id));
  else if(action==='media-playback'||favorite)await previewMediaPlayback(cursor,favoriteDevice,favorite,button);
  return;
 }
 if(favoriteDevice&&(action==='media-groups'||action.startsWith('media-group-row:'))){
  if(cursor.groupBusy)return;
  const peer=action==='media-groups'?null:cursor.groups?.find(row=>row.id===action.slice('media-group-row:'.length));
  if(action!=='media-groups'&&(!peer||peer.linked==null))return;
  cursor.groupBusy=true;
  cursor.groupError='';
  cursor.groups??=previewMediaGroups(favoriteDevice);
  render();
  try{
   const groupAction=peer?DevicePages.mediaGroupAction(favoriteDevice.status,peer.id,!peer.linked):
    'media-group-read|'+encodeURIComponent(favoriteDevice.status);
   cursor.groups=await api('POST','/studio/preview/action',{action:groupAction});
  }catch(error){cursor.groupError=error.message;}
  finally{
   cursor.groupBusy=false;
   if(cursor===devicePagePreviewState){render();if(peer)[...document.querySelectorAll('[data-value]')].find(key=>key.dataset.value===action)?.focus({preventScroll:true});}
  }
  return;
 }
 // Scene selection in Studio is always local and never recalls a scene.
 if(template?.kind==='lamp'&&action.startsWith('lamp-scene-')){
  const room=pg.devices.find(device=>device.id===cursor.selected);
  if(!room)return;
  const scenes=DevicePages.lampScenes(room);
  const sheets=DevicePages.lampSceneSheets(room,p,scenes);
  if(!scenes.length||cursor.scene==null&&template.lampLayout&&!DevicePages.lampSceneKey(p,template.lampLayout))return;
  const role=action.slice('lamp-scene-'.length);
  if(cursor.scene!=null){
   const count=scenes.length;
   if(role==='apply'){
    if(cursor.sceneStart){focusAction=cursor.selected;cursor.selected=cursor.mode=null;cursor.sceneStart=false;}
    else focusAction='lamp-scene-scenes';
    cursor.scene=null;
   }
   else if(role==='left'||role==='right')cursor.scene=(cursor.scene+count+(role==='left'?-1:1))%count;
   else return;
  }else if(role==='scenes'){
   cursor.scene=0;
   cursor.sceneStart=false;
   cursor.lastLampMode='scenes';
   focusAction='lamp-scene-apply';
  }else if(sheets.length===2&&(role==='more'||role==='previous')){
   cursor.roomSheet=role==='more'?1:0;
   focusAction=cursor.roomSheet?'lamp-scene-previous':'lamp-scene-more';
  }else return;
 }else if(group&&action==='media-more'){
  cursor.mediaMemberSheet=0;
  cursor.mediaMembersOpen=true;
 }else if(group&&action==='media-member-next'){
  const {sheets}=mediaMemberLayout(group.members.length,DevicePages.layout(p).select.length);
  cursor.mediaMemberSheet=(cursor.mediaMemberSheet+1)%sheets;
 }else if(group&&action.startsWith('media-member:')){
  const id=action.slice('media-member:'.length);
  if(!group.members.some(device=>device.id===id))return;
  cursor.mediaIndividual=true;
  cursor.selected=id;
  cursor.favorite=null;
 }else if(action==='next'&&group&&cursor.mediaMembersOpen&&!cursor.mediaIndividual){
  const sheets=Number(preview?.dataset.mediaSheets);
  if(sheets)cursor.mediaMemberSheet=(Number(preview.dataset.mediaSheet)+1)%sheets;
 }else if(action==='next'){
  const sheets=Number(preview?.dataset.mediaSheets);
  cursor.sheet=sheets?(Number(preview.dataset.mediaSheet)+1)%sheets:
   (cursor.sheet+1)%Math.ceil(pg.devices.length/DevicePages.layout(p).select.length);
 }
 else if(action==='media-favorites'&&(favorites.categorized||favorites.items.length)){
  cursor.favorite=0;
  cursor.favoriteCategory=favorites.categorized?categories[0].id:null;
  focusAction=favorites.categorized?'media-favorite-category:'+cursor.favoriteCategory:'media-favorite-next';
 }else if(action.startsWith('media-favorite-category:')){
  const category=action.split(':')[1];
  if(cursor.favorite==null||!favorites.categorized||!categories.some(item=>item.id===category))return;
  if(cursor.favoriteCategory!==category)cursor.favorite=0;
  cursor.favoriteCategory=category;
 }else if(action==='media-favorite-next'||action==='media-favorite-prev'){
  const items=DevicePages.favoritesInCategory(favorites.items,cursor.favoriteCategory);
  if(cursor.favorite==null||items.length<2)return;
  cursor.favorite=(cursor.favorite+items.length+(action==='media-favorite-prev'?-1:1))%items.length;
 }else if(action==='back'){
  if(cursor.scene!=null&&cursor.sceneStart){
   focusAction=cursor.selected;
   cursor.selected=cursor.scene=cursor.mode=null;
   cursor.sceneStart=false;
  }else if(cursor.scene!=null){
   cursor.scene=null;
   focusAction='lamp-scene-scenes';
  }else if(cursor.groups){
   cursor.groups=null;
   cursor.groupError='';
   focusAction='media-groups';
  }else if(cursor.favorite!=null){
   cursor.favorite=null;
   focusAction='media-favorites';
  }else if(cursor.mediaIndividual&&group){
   focusAction='media-member:'+cursor.selected;
   cursor.selected=group.device.id;
   cursor.mediaIndividual=false;
  }else if(cursor.mediaMembersOpen&&group){
   cursor.mediaMembersOpen=false;
   focusAction='media-more';
  }else if(cursor.selected&&template?.kind!=='detail'){
   focusAction=cursor.selected;
   delete cursor.testKey;
   cursor.selected=cursor.mode=cursor.mediaAnchor=null;
   cursor.mediaMembersOpen=cursor.mediaIndividual=false;
  }else{
   cursor.id=null;
   const overview=Boolean(button?.closest('[data-overview-panel]'));
   if(!returnFromPreviewPage(p,overview))navigatePreviewTo(p,pg.returnPage,overview,true);
   return;
  }
 }else if(template?.kind==='cover'&&action.startsWith('cover-')){
  const item=pg.devices.find(device=>device.id===cursor.selected);
  if(!item)return;
  if(action.startsWith('cover-side:')){
   const button=Number(action.slice('cover-side:'.length))+1;
   const tilt=cursor.mode==='tilt';
   const code=(tilt?10:DevicePages.coverKeys(p).length===1?16:8)+button;
   command=DevicePages.coverAction(item,p,button,code);
  }else{
   const button=Number(action.slice('cover-control:'.length));
   const control=DevicePages.coverButtons(item,p,pg.coverLayout).find(control=>control.key===button);
   if(control?.id==='tilt')cursor.mode=cursor.mode==='tilt'?null:'tilt';
   else command=control?.command;
  }
 }else if(template?.kind==='heat'&&action.startsWith('heat-control:')){
  const item=pg.devices.find(device=>device.id===cursor.selected);
  command=item&&DevicePages.heatActions(item,p)[Number(action.slice('heat-control:'.length))];
  if(!command)return;
 }else if(action==='lamp-down'||action==='lamp-up'){
  const item=pg.devices.find(device=>device.id===cursor.selected);
  const model=item&&DevicePages.lampLayoutPreview(item,p,template.lampLayout,cursor.lastLampMode);
  const mode=model&&(cursor.mode||model.mode);
  if(!model?.modes.includes(mode))return;
  if(mode)await testTemplateDeviceCommand(button,item,DevicePages.lampModeAction(item,mode,action==='lamp-down'?-1:1));
  return;
 }else if(favoriteDevice&&action.startsWith('media-control:')){
  const index=Number(action.slice('media-control:'.length));
  if(Number.isInteger(index)&&favoriteDevice.actions[index])
   await testTemplateDeviceCommand(button,favoriteDevice,favoriteDevice.actions[index]);
  return;
 }else if(action.startsWith('lamp-setting-')){
  const item=pg.devices.find(device=>device.id===cursor.selected);
  const mode=action.slice('lamp-setting-'.length);
  if(!item||!DevicePages.lampSupportedModes(item,p,template.lampLayout).includes(mode))return;
  cursor.lastLampMode=cursor.mode=mode;
  if(mode==='on')command=DevicePages.lampModeAction(item,mode,0);
 }else if(pg.devices.some(device=>device.id===action)){
  if(template?.kind==='media'&&template.mediaGestures&&shortcut===undefined)
   return previewMediaAction({device:pg.devices.find(item=>item.id===action),button},template.mediaGestures[0]);
  if(template?.kind==='lamp'&&template.lampGestures&&shortcut===undefined){
   const device=pg.devices.find(item=>item.id===action);
   return previewLampAction({device,button},template.lampGestures[0]);
  }
  if(template?.kind==='lamp'&&template.lampPress==='toggle'&&!template.lampGestures){
   const device=pg.devices.find(device=>device.id===action);
   const command=DevicePages.overviewShortcutAction(device,DevicePages.overviewShortcuts.primary);
   if(command&&button)await testTemplateDeviceCommand(button,device,command);
   return;
  }
  if(['lamp','media'].includes(template?.kind)&&!visualExamplesReady()){
   try{await ensureVisualExamples();}catch(error){toast(error.message);return;}
   if(cursor!==devicePagePreviewState||cursor.id!==p.id+':'+pg.id)return;
  }
  cursor.selected=action;
  cursor.mediaAnchor=audio?.entries.find(entry=>entry.device.id===action&&entry.number)?.device.id;
  cursor.mediaMembersOpen=cursor.mediaIndividual=false;
  cursor.roomSheet=0;
  const target=template?.kind==='lamp'&&pg.devices.find(device=>device.id===action);
  cursor.scene=target&&(openScenes||DevicePages.lampLayoutPreview(target,p,template.lampLayout,cursor.lastLampMode).openScenes)?0:null;
  cursor.sceneStart=cursor.scene!=null;
  cursor.mode=cursor.favorite=null;
  cursor.groups=null;
  if(template?.kind==='media'&&(template.mediaLayout||shortcut==='favorites'||shortcut==='groups')){
   const player=pg.devices.find(entry=>entry.id===action);
   const start=shortcut==='favorites'||shortcut==='groups'?shortcut:DevicePages.mediaStart(template.mediaLayout,cursor.lastMedia,
    previewMediaFavorites(player,p).items.length,previewMediaGroups(player).length);
   if(start==='favorites')cursor.favorite=0;
   if(start==='groups')void navigateDevicePagePreview(cursor.mediaAnchor?'media-more':'media-groups',button);
  }
 }else return;
 render();
 if(template?.kind==='media'&&cursor.selected===action&&!catalog.complete&&(catalog.homey||catalog.nativeHomeAssistant))
  void loadPreviewPlayers(cursor,action);
 const candidates=document.querySelectorAll('[data-device-page-preview] [data-action="device-page-preview"]');
 const focus=[...candidates].find(key=>key.dataset.value===focusAction)||candidates[0];
 focus?.focus({preventScroll:true});
 if(focus&&command)await testTemplateDeviceCommand(focus,pg.devices.find(device=>device.id===cursor.selected),command);
 if(['lamp','cover','media','heat'].includes(template?.kind))void refreshControllerValues().catch(()=>{});
}

// The browser preview uses the same timing and commands as the panel overview.
const overviewPreviewSelector='[data-overview-shortcut] button[data-action="device-page-preview"]';
let overviewPreviewTap,overviewPreviewHold,overviewPreviewRelease;
// Keep release paired with the original device even if a live update replaces the DOM.
const coverPreviewWrites=new WeakMap();
/** Resolve a direction without guessing when the position is unknown. */
function coverPreviewDirection(device,held=false){
 const values=[device.status,device.level,device.closed].map(source=>source?capabilityFor({source})?.value:undefined);
 if(held){
  const closed=DevicePages.coverPercent(values[1],device.level,device.coverClosedAtZero);
  if(closed!==null)return closed>50?'open':'close';
 }
 const reading=DevicePages.coverState(values,device.level,device.coverClosedAtZero);
 if(['open','opening','partial'].includes(reading))return 'close';
 if(['closed','closing'].includes(reading))return 'open';
}

/** Dispatch a single choice. Never discard Stop when the start request is still in flight. */
function previewCoverAction(target,action){
 const {device,button}=target;
 if(action==='detail')return navigateDevicePagePreview(device.id,button);
 if(action==='toggle')action=coverPreviewDirection(device);
 const code=action==='stop'?DevicePages.COVER_STOP:action==='open'?DevicePages.overviewShortcuts.primary:
  action==='close'?DevicePages.overviewShortcuts.close:null;
 const command=code&&DevicePages.overviewShortcutAction(device,code);
 if(!command)return;
 const owner=device.groupMembers?.[0]||device;
 const previous=coverPreviewWrites.get(owner);
 const send=()=>testTemplateDeviceCommand(button,device,command);
 const pending=previous?previous.then(send,send):send();
 coverPreviewWrites.set(owner,pending);
 return pending.finally(()=>{if(coverPreviewWrites.get(owner)===pending)coverPreviewWrites.delete(owner);});
}

/** Start once per hold. The reversal window starts at release and ends at the next down edge. */
function beginCoverPreviewHold(target,pointer,explicit){
 const action=DevicePages.coverGestures(target.device)[3];
 const previous=overviewPreviewRelease;
 const reverse=previous?.key===target.key&&previous.direction&&performance.now()-previous.time<=1000;
 const hold={...target,pointer,active:false};
 overviewPreviewHold=hold;
 const start=()=>{
  if(overviewPreviewHold!==hold||!hold.button.isConnected)return;
  hold.active=true;
  cancelOverviewPreviewTap();
  let direction=action;
  if(action==='move'){
   direction=reverse?(previous.direction==='open'?'close':'open'):coverPreviewDirection(hold.device,true);
  }
  if(direction&&direction!=='none'){
   hold.direction=direction;
   if(DevicePages.coverSteps(hold.device)){
    const side=direction==='open'?1:2;
    const command=DevicePages.coverAction(hold.device,panel(),side,19+side);
    // Keep at most one step in flight. Never queue another after release.
    const step=async()=>{
     if(overviewPreviewHold!==hold||hold.pending||document.hidden)return;
     hold.pending=true;
     try{await testTemplateDeviceCommand(hold.button,hold.device,command);}
     finally{hold.pending=false;}
    };
    hold.repeat=setInterval(step,500);
    void step();
    return;
   }
   void previewCoverAction(hold,direction);
  }
 };
 if(explicit)start();
 else hold.timer=setTimeout(start,1000);
}

/** Keep the explicit long-press test paired with pointer or keyboard release. */
function coverTestTarget(button){
 if(!button||button.disabled||typeof panelDesign==='undefined'||panelDesign.mode!=='edit')return;
 const device=selectedCover(page());
 if(device&&DevicePages.coverGestures(device)[3]!=='none')
  return {button,device,key:JSON.stringify([panel().id,page().id,device.id,false])};
}

// Open local subviews directly, and send only player commands to the controller.
function previewMediaAction(target,choice,reverse=false){
 if(!DevicePages.mediaSupported(target.device,choice))return;
 if(['detail','favorites','groups'].includes(choice))return navigateDevicePagePreview(target.device.id,target.button,choice);
 const code=DevicePages.mediaPressCode(choice,reverse);
 if(code)return previewOverviewCommand(target,code);
}

/** Route one explicit lamp action without interpreting it as another tap. */
function previewLampAction(target,choice,reverse=false){
 if(!DevicePages.lampPressSupported(target.device,choice))return;
 if(choice==='detail'||choice==='scenes')return navigateDevicePagePreview(target.device.id,target.button,choice);
 return previewOverviewCommand(target,DevicePages.lampPressCode(choice,reverse));
}

/** Repeat only adjustments, alternating reversible holds on the same lamp. */
function beginLampPreviewHold(target,pointer,explicit){
 const media=target.mediaGestures;
 const choice=(media||target.lampGestures)[3];
 if(!(media?DevicePages.mediaSupported:DevicePages.lampPressSupported)(target.device,choice))return;
 const previous=overviewPreviewRelease;
 const reverse=previous?.key===target.key&&performance.now()-previous.time<=1000&&!previous.reverse;
 const hold={...target,pointer,reverse,active:false};
 overviewPreviewHold=hold;
 const start=()=>{
  if(overviewPreviewHold!==hold||!hold.button.isConnected)return;
  hold.active=true;
  cancelOverviewPreviewTap();
  const code=(media?DevicePages.mediaPressCode:DevicePages.lampPressCode)(choice,reverse);
  if(DevicePages.overviewAdjustment(code))hold.repeat=setInterval(()=>previewOverviewCommand(hold,code),500);
  void (media?previewMediaAction:previewLampAction)(hold,choice,reverse);
 };
 if(explicit)start();
 else hold.timer=setTimeout(start,1000);
}

/** Resolve an explicit hold test against the currently selected tile. */
function lampTestTarget(button){
 if(!button||button.disabled||typeof panelDesign==='undefined'||panelDesign.mode!=='edit')return;
 const pg=page(),original=DevicePages.resolve(state,pg.templateId);
 const template=original&&panelDesign.pending?.original===original?panelDesign.pending.values:original;
 const device=DevicePages.overviewDevices(pg).find(item=>item.id===panelDesign.deviceId);
 if(device&&template?.kind==='media')return {button,device,mediaGestures:DevicePages.mediaGestures(template),
  key:JSON.stringify([panel().id,pg.id,device.id,false])};
 if(device&&template?.kind==='lamp')return {button,device,lampGestures:DevicePages.lampGestures(template),
  key:JSON.stringify([panel().id,pg.id,device.id,false])};
}

/** Ordinary double clicks on lamps and media retain their existing primary command. */
function previewOverviewPrimary(target){
 return previewOverviewCommand(target,DevicePages.overviewShortcuts.primary);
}

/** Leave explicit gesture simulation to the panel editor. */
function overviewPreviewTarget(event){
 const button=event.target.closest(overviewPreviewSelector);
 if(!button)return;
 if(typeof panelDesign!=='undefined'&&panelDesign.testGesture&&panelDesign.testGesture!=='click'&&button.closest('[data-compose-canvas]'))return;
 const preview=button.closest('[data-device-page-preview]');
 const p=state.panels.find(panel=>panel.id===preview?.dataset.devicePreviewPanel)||panel();
 const pg=p?.pages.find(page=>page.id===preview?.dataset.devicePreviewPage)||page();
 const template=DevicePages.resolve(state,pg?.templateId);
 const device=pg&&DevicePages.overviewDevices(pg).find(item=>item.id===button.dataset.value);
 if(!device||!['lamp','media','cover'].includes(template?.kind)||template.lampPress==='toggle')return;
 const overview=Boolean(button.closest('[data-overview-panel]'));
 return {button,device,mediaGestures:template.mediaGestures,lampGestures:template.lampGestures,key:JSON.stringify([p.id,pg.id,device.id,overview])};
}
async function previewOverviewCommand(target,code){
 if(target.pending)return;
 // Value refreshes replace the preview while a hold is still active.
 const button=target.button.isConnected?target.button:[...document.querySelectorAll(overviewPreviewSelector)].find(
  candidate=>overviewPreviewTarget({target:candidate})?.key===target.key);
 if(!button)return;
 target.pending=true;
 try{await navigateDevicePagePreview(target.device.id,button,code);}
 finally{target.pending=false;}
}
function cancelOverviewPreviewTap(){
 if(overviewPreviewTap)clearTimeout(overviewPreviewTap.timer);
 overviewPreviewTap=null;
}
// Holding power on a compact preview browses locally and consumes the release click.
let sceneHold;
document.addEventListener('pointerdown',event=>{
 const button=event.target.closest('button[data-scene-hold],button[data-visual-action="lamp-setting-on"]');
 if(!button||event.button!==0)return;
 const preview=button.closest('[data-lamp-preview]');
 if(!button.hasAttribute('data-scene-hold')&&(!preview||!preview.querySelector('.visual-light-reading small')))return;
 sceneHold={button,pointer:event.pointerId,start:performance.now()};
},true);
document.addEventListener('pointercancel',()=>{sceneHold=null;},true);
document.addEventListener('click',event=>{
 const hold=sceneHold;
 sceneHold=null;
 if(!hold||!hold.button.contains(event.target)||performance.now()-hold.start<1000||!event.detail)return;
 if(hold.button.hasAttribute('data-scene-hold')){
  event.stopImmediatePropagation();
  void navigateDevicePagePreview('lamp-scene-scenes',hold.button);
 }else event.sceneHold=true;
},true);
// A tap on Lang tests one step. Holding it repeats without an extra step on release.
let repeatedCoverTest;
function beginCoverStepTest(button,pointer){
 const test=selectedKeyTest(panel(),page(),'longpress',[]);
 if(!test?.step||button.disabled)return;
 const hold={button,pointer,device:test.device,active:false};
 overviewPreviewHold=hold;
 repeatedCoverTest=null;
 hold.repeat=setInterval(()=>{
  if(!button.isConnected||document.hidden||!button.matches(':enabled')||!coverDetailCursor(panel(),page())){
   endOverviewPreviewHold({pointerId:pointer});
   return;
  }
  hold.active=true;
  repeatedCoverTest=button;
  void testSelectedKey(panel(),page(),'longpress',button);
 },500);
}
document.addEventListener('click',event=>{
 if(repeatedCoverTest?.contains(event.target)){
  event.stopImmediatePropagation();
  repeatedCoverTest=null;
 }
},true);
let skipOverviewPreviewClick;
document.addEventListener('pointerdown',event=>{
 if(event.button!==0||overviewPreviewHold)return;
 const step=event.target.closest('[data-cover-step-test]');
 if(step){
  step.setPointerCapture?.(event.pointerId);
  return beginCoverStepTest(step,event.pointerId);
 }
 const test=coverTestTarget(event.target.closest('[data-cover-hold-test]'))||lampTestTarget(event.target.closest('[data-lamp-hold-test]'));
 const target=test||overviewPreviewTarget(event);
 skipOverviewPreviewClick=null;
 if(target?.lampGestures||target?.mediaGestures){
  if(overviewPreviewTap?.key===target.key)clearTimeout(overviewPreviewTap.timer);
  target.button.setPointerCapture?.(event.pointerId);
  return beginLampPreviewHold(target,event.pointerId,Boolean(test));
 }
 if(target?.device.coverType){
  if(overviewPreviewTap?.key===target.key)clearTimeout(overviewPreviewTap.timer);
  target.button.setPointerCapture?.(event.pointerId);
  return beginCoverPreviewHold(target,event.pointerId,Boolean(test));
 }
 const codes=DevicePages.overviewShortcuts;
 if(!target||!DevicePages.overviewShortcutAction(target.device,codes.lower)||
    !DevicePages.overviewShortcutAction(target.device,codes.raise))return;
 const reverse=overviewPreviewRelease?.key===target.key&&performance.now()-overviewPreviewRelease.time<=1000?
  !overviewPreviewRelease.reverse:false;
 const hold={...target,reverse,pointer:event.pointerId,active:false};
 overviewPreviewHold=hold;
 hold.timer=setTimeout(()=>{
  if(!hold.button.isConnected)return;
  hold.active=true;
  cancelOverviewPreviewTap();
  const code=reverse?codes.raise:codes.lower;
  previewOverviewCommand(hold,code);
  hold.repeat=setInterval(()=>previewOverviewCommand(hold,code),500);
 },1000);
},true);
function endOverviewPreviewHold(event){
 const hold=overviewPreviewHold;
 if(!hold||hold.pointer!==event.pointerId)return;
 clearTimeout(hold.timer);
 clearInterval(hold.repeat);
 overviewPreviewHold=null;
 if(event.type==='pointercancel'&&overviewPreviewTap?.key===hold.key)cancelOverviewPreviewTap();
 if(hold.active&&hold.key){
  skipOverviewPreviewClick=hold.key;
  overviewPreviewRelease={key:hold.key,time:performance.now(),reverse:hold.reverse,direction:hold.direction};
  if(hold.direction&&!hold.repeat)void previewCoverAction(hold,'stop');
 }
}
document.addEventListener('pointerup',endOverviewPreviewHold,true);
document.addEventListener('pointercancel',endOverviewPreviewHold,true);
document.addEventListener('keydown',event=>{
 if(!['Enter',' '].includes(event.key)||event.repeat||overviewPreviewHold)return;
 const step=event.target.closest?.('[data-cover-step-test]');
 if(step){event.preventDefault();return beginCoverStepTest(step,event.key);}
 const lamp=lampTestTarget(event.target.closest?.('[data-lamp-hold-test]'));
 if(lamp){event.preventDefault();return beginLampPreviewHold(lamp,event.key,true);}
 const target=coverTestTarget(event.target.closest?.('[data-cover-hold-test]'));
 if(target){event.preventDefault();beginCoverPreviewHold(target,event.key,true);}
},true);
document.addEventListener('keyup',event=>{
 const hold=overviewPreviewHold;
 endOverviewPreviewHold({pointerId:event.key});
 if(hold?.pointer===event.key&&!hold.active&&hold.button===event.target&&event.target.matches?.('[data-cover-step-test]'))hold.button.click();
},true);
/** Cancel pending taps and stop a moving cover when the preview loses its input context. */
function cancelCoverPreview(){
 if(overviewPreviewTap?.device.coverType||overviewPreviewTap?.lampGestures||overviewPreviewTap?.mediaGestures)cancelOverviewPreviewTap();
 if(overviewPreviewHold?.device.coverType||overviewPreviewHold?.lampGestures||overviewPreviewHold?.mediaGestures)endOverviewPreviewHold({pointerId:overviewPreviewHold.pointer});
}
if(typeof window!=='undefined'){
 window.addEventListener?.('blur',cancelCoverPreview);
 window.addEventListener?.('pagehide',cancelCoverPreview);
}
document.addEventListener('click',event=>{
 const target=overviewPreviewTarget(event);
 if(!target||event.detail===0&&!target.device.coverType)return;
 event.stopImmediatePropagation();
 if(skipOverviewPreviewClick===target.key){skipOverviewPreviewClick=null;return;}
 if(target.device.coverType||target.lampGestures||target.mediaGestures){
  // Explicit detail tests and keyboard activation have no physical tap sequence.
  if(event.detail===0){
   cancelOverviewPreviewTap();
   const detailTest=typeof panelDesign!=='undefined'&&panelDesign.testGesture==='click';
   return void previewCoverAction(target,detailTest?'detail':DevicePages.coverGestures(target.device)[0]);
  }
  const count=overviewPreviewTap?.key===target.key?overviewPreviewTap.count+1:1;
  cancelOverviewPreviewTap();
  const choices=target.mediaGestures||target.lampGestures||DevicePages.coverGestures(target.device);
  const run=()=>{
   overviewPreviewTap=null;
   if(!target.button.isConnected)return;
   if(target.mediaGestures)void previewMediaAction(target,choices[count-1]);
   else if(target.lampGestures)void previewLampAction(target,choices[count-1]);
   else void previewCoverAction(target,choices[count-1]);
  };
  if(count===3)run();
  else overviewPreviewTap={...target,count,timer:setTimeout(run,350)};
  return;
 }
 const second=overviewPreviewTap?.key===target.key;
 cancelOverviewPreviewTap();
 if(second){
  previewOverviewPrimary(target);
 }else{
  overviewPreviewTap={...target,timer:setTimeout(()=>{
   overviewPreviewTap=null;
   if(target.button.isConnected)void navigateDevicePagePreview(target.device.id,target.button);
  },350)};
 }
},true);

function liveLamp(example,item){
 const read=source=>source?capabilityFor({source})?.value:null;
 const status=read(item.status);
 return example.colorLamp({name:item.name,icon:'room-living'},{
  on:status==null?null:DevicePages.lampIsOn(status),
  dim:DevicePages.lampReading('dim',read(item.level),item.level),
  hue:DevicePages.lampReading('hue',read(item.hue),item.hue),
  tint:DevicePages.lampReading('tint',read(item.temperature),item.temperature),
  saturation:DevicePages.lampReading('saturation',read(item.saturation),item.saturation),
 });
}
function liveLampPreview(item,panel,cursor,interactive,style,layout){
 const example=visualExamplesReady();
 if(!example)return '';
 const model=DevicePages.lampLayoutPreview(item,panel,layout,cursor.lastLampMode);
 const modes=model.modes;
 const mode=cursor.mode&&modes.includes(cursor.mode)?cursor.mode:model.mode;
 const lamp=liveLamp(example,item);
 lamp.roles=model.roles;
 const scenes=cursor.scene==null&&layout&&!DevicePages.lampSceneKey(panel,layout)?[]:DevicePages.lampScenes(item);
 const sheets=DevicePages.lampSceneSheets(item,panel,scenes);
 if(layout||cursor.scene!=null||sheets.length&&previewFirmwareSupports(panel,DevicePages.LAMP_SCENE_KEYS_BUILD)){
  if(!layout)lamp.roles=sheets[cursor.roomSheet]||sheets[0];
  if(cursor.scene!=null&&scenes[cursor.scene])
   lamp.choice={name:scenes[cursor.scene].name,position:(cursor.scene+1)+'/'+scenes.length};
 }else if(mode==='on'&&scenes.length&&previewFirmwareSupports(panel,DevicePages.LAMP_SCENES_BUILD))
  lamp.sceneHint=DevicePages.lampSceneHint(studioLanguage);
 const attributes=action=>{
  if(!interactive)return '';
  if(action==='lamp-down'||action==='lamp-up'){
   const command=DevicePages.lampModeAction(item,mode,action==='lamp-down'?-1:1);
   if(!command)return 'disabled';
   return item.groupMembers?`data-action="device-page-preview" data-value="${action}"`:
    `data-action="simulate-button" data-value="${esc(command)}"`;
  }
  const hold=lamp.sceneHint&&action==='lamp-setting-on'?' data-scene-hold':'';
  return `data-action="device-page-preview" data-value="${action==='lamps-back'?'back':esc(action)}"${hold}`;
 };
 return example.lampDetail(lamp,mode,panel.count,modes,attributes,style);
}

// Uses the standard audio detail and adds the room chooser to a live group.
function renderMediaDetail(example,member,p,actions,playback,attributes,style,grouped){
 const barKeys=DevicePages.navigationKeys(p).slice(2);
 const mediaKeys=DevicePages.mediaDetailKeys(p,style.mediaLayout);
 const definitions=[
  ['media-action-0',playback?member.status==='Speelt'?'Pauze':'Afspelen':member.status==='Uit'?'Aanzetten':'Uitzetten',
   playback?member.status==='Speelt'?'pause':'play':'power'],
  ['media-action-1','Favorieten','heart'],['media-action-2','Vorig nummer','skip-back'],
  ['media-action-3','Volgend nummer','skip-next'],['media-action-4','Kamers koppelen',DevicePages.MEDIA_GROUP_ICON],
 ];
 const buttons=barKeys.map(key=>key===barKeys.at(-1)?['back','Terug','back']:null);
 definitions.forEach((definition,index)=>{
  const button=barKeys.indexOf(mediaKeys[index]);
  if(button>=0&&actions[index])buttons[button]=definition;
 });
 const originalMore=barKeys.indexOf(mediaKeys[3]||mediaKeys[2]);
 const link=barKeys.indexOf(mediaKeys[4]);
 if(grouped&&(style.mediaControls?link>=0:originalMore>=0)){
  const more=link>=0?link:originalMore;
  buttons[more]=['media-more','Meer',style.moreIcon||DevicePages.moreArrow.icon];
 }
 return example.mediaDeviceView({...member,grouped},buttons,p.count,Boolean(actions[5]||actions[6]),attributes,style);
}
// Renders the current audio overview sheet or selected player's controls and live values.
function mediaPagePreview(p,pg,cursor,compact,interactive,template){
 const style=DevicePages.templateStyle(template,state);
 const layout=DevicePages.layout(p),slots=layout.select.length;
 if(!slots)return '';
 const overview=liveAudioOverview(p,pg);
 const group=audioPreviewGroup(overview,cursor);
 const groupedDetail=Boolean(group&&!cursor.mediaIndividual);
 const membersOpen=groupedDetail&&cursor.mediaMembersOpen;
 const item=groupedDetail?group.device:cursor.mediaAnchor&&!cursor.mediaIndividual&&!cursor.groups?null:
  pg.devices.find(device=>device.id===cursor.selected);
 const read=source=>source?capabilityFor({source})?.value:null;
 const status=device=>DevicePages.mediaStatus(read(device.status),device.playingStatus);
 const sources=[...overview.sources,...(item?[item.status,item.level,item.title,item.artist,item.input]:[])].filter(Boolean);
 if(groupedDetail)sources.push(...group.members.flatMap(device=>device.level?[device.level]:[]));
 const example=visualExamplesReady();
 let content,paging='';
 if(item&&example&&(!membersOpen||cursor.groups)){
  const levels=groupedDetail?group.members.map(device=>read(device.level)).filter(Number.isFinite):[];
  const rawVolume=groupedDetail?(levels.length?levels.reduce((sum,value)=>sum+value,0)/levels.length:null):read(item.level);
  const track=read(item.title),input=read(item.input);
  const reported=status(item);
  const playing=previewMediaPlaying(cursor,item,reported);
  const member={name:item.name,icon:item.icon,status:cursor.playbackPending?.source===item.status?
   (playing?'Speelt':'Gepauzeerd'):reported,caption:track||input,meta:read(item.artist),
   volume:Number.isFinite(rawVolume)?Math.round(rawVolume*100):null,group:groupedDetail?group.number:overview.entries.find(entry=>entry.members.includes(item))?.number};
  const favoriteCatalogue=groupedDetail||style.mediaControls||DevicePages.mediaKeys(p)[1]?audioPreviewFavorites(item,groupedDetail&&group,p):{items:[]};
  const categories=favoriteCatalogue.all?[...DevicePages.mediaFavoriteCategories,DevicePages.allMediaFavorites]:
   DevicePages.mediaFavoriteCategories;
  const category=favoriteCatalogue.categorized?(categories.find(item=>item.id===cursor.favoriteCategory)||categories[0]):null;
  const favorites=DevicePages.favoritesInCategory(favoriteCatalogue.items,category?.id);
  const favoriteLabels=entry=>entry.labels[document.documentElement.lang?.split('-')[0]]||entry.labels.en;
  const groups=previewMediaGroups(item);
  const attributes=action=>{
   if(!interactive)return '';
   if(action==='media-more')return 'data-action="device-page-preview" data-value="media-more"';
   if(action==='media-action-0'&&item.playback)return 'data-action="device-page-preview" data-value="media-playback"';
   if(action==='media-action-1')return 'data-action="device-page-preview" data-value="media-favorites"';
   if(action==='media-action-4')return 'data-action="device-page-preview" data-value="media-groups"';
   if(action==='back')return 'data-action="device-page-preview" data-value="back"';
   const index=action==='media-volume-down'?5:action==='media-volume-up'?6:Number(action.slice('media-action-'.length));
   if(!item.actions[index])return 'disabled';
   if(groupedDetail)return `data-action="device-page-preview" data-value="media-live-control:${index}"`;
   return item.groupMembers||template.mediaLayout?`data-action="device-page-preview" data-value="media-control:${index}"`:
    `data-action="simulate-button" data-value="${esc(item.actions[index])}"`;
  };
  if(cursor.groups){
   content=`<section class="media-group-list" style="--media-card:${style.card};--media-card-on:${style.cardOn};--media-accent:${style.accent}" aria-label="${esc(studioT('Kamers koppelen'))}">
    <h3>${iconImage(style.groupTitleIcon||style.groupIcon||DevicePages.MEDIA_GROUP_ICON,style.accent)} ${esc(studioT('Kamers koppelen'))} · ${esc(item.name)}</h3>
    ${cursor.groupError?`<p role="alert">${esc(studioError(cursor.groupError))}</p>`:''}
    <div class="media-group-rooms">${cursor.groups.map(peer=>{
     const state=peer.linked==null?'Status onbekend':peer.linked?'Gekoppeld':'Los';
     const control=peer.linked?'Ontkoppelen':'Koppelen';
     return `<button type="button" class="media-group-room" data-linked="${peer.linked===true}" data-action="device-page-preview" data-value="media-group-row:${esc(peer.id)}"
      ${cursor.groupBusy||peer.linked==null?'disabled':''} aria-label="${esc(peer.name+' · '+studioT(state)+' · '+studioT(control))}">
      <strong>${esc(peer.name)}</strong><span>${esc(studioT(state))}</span><span>${peer.linked==null?'':`<span aria-hidden="true">${iconImage((peer.linked?style.unlinkIcon:style.linkIcon||style.groupIcon)||DevicePages.mediaGroupActionIcon(peer.linked),style.accent)}</span>`} ${esc(studioT(control))}</span></button>`;
    }).join('')}</div>
    ${cursor.groupBusy?`<p role="status">${esc(studioT('Status ophalen…'))}</p>`:''}
    <div class="row"><button type="button" data-action="device-page-preview" data-value="back" ${cursor.groupBusy?'disabled':''}>${esc(studioT('Terug'))}</button>
    <button type="button" data-action="device-page-preview" data-value="media-groups" ${cursor.groupBusy?'disabled':''}>${esc(studioT('Vernieuwen'))}</button></div></section>`;
  }else if(cursor.favorite!=null&&(category||favorites.length)){
   const index=favorites.length?cursor.favorite%favorites.length:0;
   const favorite=favorites[index];
   const keys=Array(p.count*2).fill(null);
   const favoritePlaying=item.playback&&favorite&&cursor.playingFavorite?.source===item.status&&
    cursor.playingFavorite.id===favorite.id&&playing;
   if(favorite)keys[0]=['media-favorite-play',favoritePlaying?'Pauze':'Afspelen',favoritePlaying?'pause':'play',style.accent];
   keys[keys.length-1]=['back','Terug','back','#FFC38D'];
   if(category)categories.forEach((entry,index)=>{
    const label=favoriteLabels(entry)[0];
    keys[index+1]=['media-favorite-category:'+entry.id,label,style[entry.id+'CategoryIcon']||entry===DevicePages.allMediaFavorites&&style.favoriteIcon||entry.icon,
     entry===category?style.accent:style.muted,entry===category];
   });
   const favoriteAttributes=action=>`data-action="device-page-preview" data-value="${esc(action)}"${action.startsWith('media-favorite-category:')?
     ` aria-pressed="${action==='media-favorite-category:'+category?.id}"`:''}`;
   const [heading,empty]=category?favoriteLabels(category):[];
   content=example.mediaFavoritesView(item.name,favorite?.name||empty,favorite?`${index+1}/${favorites.length}`:'',
    keys,p.count,favoriteAttributes,favoritePlaying,style,{heading,icon:style[category?.id+'CategoryIcon']||category?.icon&&category!==DevicePages.allMediaFavorites&&category.icon||style.favoriteIcon||'heart',browsable:Boolean(favorite)});
  }else{
   const actions=[...item.actions];
   actions[1]=favoriteCatalogue.categorized||favoriteCatalogue.items.length>0;
   actions[4]=groups.length>0;
   content=renderMediaDetail(example,member,p,actions,item.playback,attributes,style,groupedDetail);
   if(interactive&&!style.mediaControls&&groupedDetail&&!DevicePages.mediaKeys(p)[3]&&!DevicePages.mediaKeys(p)[2])
    content+=`<button type="button" class="media-group-open" data-action="device-page-preview" data-value="media-more">${studioT('Meer audio-opties')}</button>`;
   if(interactive&&!style.mediaControls&&groupedDetail&&!DevicePages.mediaKeys(p)[1]&&favoriteCatalogue.items.length)
    content+=`<button type="button" class="media-group-open" data-action="device-page-preview" data-value="media-favorites">${studioT('Favorieten')}</button>`;
   if(interactive&&!style.mediaControls&&!groupedDetail&&groups.length&&!DevicePages.mediaKeys(p)[4])
    content+=`<button type="button" class="media-group-open" data-action="device-page-preview" data-value="media-groups" aria-label="${esc(studioT('Kamers koppelen'))}" title="${esc(studioT('Kamers koppelen'))}"><span aria-hidden="true">${iconImage(style.groupButtonIcon||style.groupIcon||DevicePages.MEDIA_GROUP_ICON,style.accent)}</span></button>`;
  }
 }else{
  const entries=membersOpen?group.members.map(device=>({device})):overview.entries;
  const {capacity,sheets}=membersOpen?mediaMemberLayout(entries.length,slots):
   {capacity:slots,sheets:Math.max(1,Math.ceil(entries.length/slots))};
  const sheet=Math.min(membersOpen?cursor.mediaMemberSheet:cursor.sheet,sheets-1);
  const current=entries.slice(sheet*capacity,(sheet+1)*capacity);
  sources.push(...current.map(({device})=>device.status).filter(Boolean));
  paging=` data-media-sheets="${sheets}" data-media-sheet="${sheet}"`;
  const rooms=current.map(({device,number})=>{
   const state=status(device);
   return {name:device.name,icon:device.icon,on:state==='Speelt'||(style.customCardOn&&state==='Aan'),
    status:state,reading:studioT(state),group:number};
  });
  const options=Object.fromEntries(current.map(({device},index)=>{
   const active=rooms[index].on||rooms[index].status==='Aan';
   const {icon,color}=DevicePages.mediaOverviewButtonFace(device.icon,active,style);
   return [layout.select[index],[membersOpen?'media-member:'+device.id:device.id,device.name,icon,color,pg.buttonLabelPosition?'media-stacked':'media-overview',undefined,active?style.keyTextOn:style.keyTextOff]];
  }));
  setLampNavigation(options,layout,sheets,sheet,style,'icon-only');
  if(membersOpen){
   if(options[layout.next])options[layout.next][0]='media-member-next';
   if(slots>1||sheet===sheets-1)options[layout.select.at(-1)]=
    ['media-groups','Kamers koppelen',style.groupButtonIcon||style.groupIcon||DevicePages.MEDIA_GROUP_ICON,style.keyIcon||style.accent,'lamp',undefined,style.keyText];
  }
  const markup=lampOverviewMarkup(membersOpen?group.device.name:pg.name,`${sheet+1} / ${sheets}`,rooms,layout.next===2&&sheets>1,'media',style,slots);
  content=screenHTML({id:'media-preview',elements:[]},undefined,{content:markup,...overviewPaging(sheets>1&&layout.next===2,interactive)})+
   templateShortcutBars(p,membersOpen?null:pg,options,interactive,true,style,pg.devices);
 }
 return `<div class="device ${compact?'compact':''}${item?' visual-device device-lamp-detail':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview ${interactive&&!item?'data-overview-shortcut':''}${paging}
  data-preview-sources="${esc(sources.join(' '))}" data-device-preview-panel="${esc(p.id)}"
  data-device-preview-page="${esc(pg.id)}" data-device-preview-interactive="${interactive}">${content}</div>`;
}

/** Preview pending module settings only on the current page in the active editor. */
function previewDeviceTemplate(p,pg,compact,interactive){
 const draft=typeof panelDesign!=='undefined'&&panelDesign.draft;
 if(draft&&draft.template.id===pg.templateId&&p.id.startsWith('draft:'))return draft.template;
 const saved=DevicePages.resolve(state,pg.templateId);
 if(!saved||compact||interactive&&saved.kind!=='media'||typeof panelDesign==='undefined'||
    panelDesign.mode!=='edit'||panelDesign.pending?.original!==saved||p!==panel()||pg!==page())return saved;
 return panelDesign.pending.values;
}

/** Expose the display-side paging key for selection on single-bar designs. */
function overviewPaging(enabled,interactive){
 if(!enabled)return {};
 if(interactive)return {deviceNext:true};
 return {mapKey:(side,ring,cls)=>`<span class="${cls}" aria-hidden="true"${side?' data-face-id="next" data-face-label="'+esc(studioT('Volgende'))+'"':''}>${ring}</span>`};
}

/** Renders live overview and detail views with their respective template colors. */
function devicePagePreview(p,pg,compact,interactive){
 const template=previewDeviceTemplate(p,pg,compact,interactive);
 pg=DevicePages.overviewPage(template?.kind==='cover'?coverPreviewPage(pg):pg);
 const id=p.id+':'+pg.id;
 if(interactive&&devicePagePreviewState.id!==id)devicePagePreviewState={id,sheet:0,selected:null,mode:null};
 // A completed test returns to key selection. Retain only its sheet, never its active controls.
 // The source form redraws this same page under a draft ID to isolate unsaved values.
 const tested=devicePagePreviewState.id;
 const testedSheet=!interactive&&!compact&&tested&&(id===tested||id==='draft:'+tested)&&view==='config'?
  devicePagePreviewState.sheet:0;
 const cursor=interactive?devicePagePreviewState:{sheet:p.previewSheet??testedSheet,selected:null};
 if(template?.kind==='media')return mediaPagePreview(p,pg,cursor,compact,interactive,template);
 if(template?.kind==='cover')return coverPagePreview(p,pg,cursor,compact,interactive,template);
 if(template?.kind==='heat')return heatPagePreview(p,pg,cursor,compact,interactive,template);
 const layout=DevicePages.layout(p),slots=layout.select.length;
 if(!slots)return '';
 const sheets=Math.ceil(pg.devices.length/slots),sheet=Math.min(cursor.sheet,sheets-1);
 const options={};
 const isLamp=template?.kind==='lamp';
 const style=DevicePages.templateStyle(template,state);
 const item=template?.kind==='detail'?pg.devices[0]:pg.devices.find(device=>device.id===cursor.selected);
 const detail=template?.kind==='detail'?template:DevicePages.resolve(state,template?.detail);
 const draw=devicePageText;
 const status=device=>{
  const current=capabilityFor({source:device.status})?.value;
  if(current===true||String(current).toLowerCase()==='on'||current==='true')return studioT('Aan');
  if(current===false||String(current).toLowerCase()==='off'||current==='false')return studioT('Uit');
  return '—';
 };
 const currentDevices=pg.devices.slice(sheet*slots,(sheet+1)*slots);
 const look=item&&!isLamp?DevicePages.templateStyle(detail||{kind:'detail'},state):style;
 const elements=item?[draw(item.name,4,8,92,24,look.accent),draw(status(item),4,35,92,30,look.text)]:
  slots>4?[]:lampOverviewElements(pg.name,sheet,sheets,currentDevices,status,look);
 const dim=layout.actions.length>=3&&detail?.level!==false;
 if(item&&!isLamp){
  const controls=[['',studioT('Aan / uit'),'power'],['',studioT('Minder'),'minus'],['',studioT('Meer'),'plus']];
  layout.actions.forEach((key,index)=>{if(item.actions[index]&&(index===0||dim))options[key]=controls[index];});
  if(item.level&&dim)elements.push({type:'value',source:item.level,x:4,y:63,width:90,
   fontPixels:25,fontFamily:'inter',unit:'%',rounding:0,color:look.text});
 }else if(!item){
  currentDevices.forEach((device,index)=>{
   const on=isLamp&&lampOverviewRoom(device,'status').on;
   const face=DevicePages.lampOverviewIcon(on,style);
   const entry=[device.id,device.name,face.icon,isLamp?face.color:undefined,isLamp?(pg.buttonLabelPosition?'lamp-stacked':'lamp-overview'):undefined];
   if(isLamp)entry.appearanceIcon=on?'iconOn':'iconOff';
   options[layout.select[index]]=entry;
  });
  if(!isLamp&&sheets>1&&layout.next!==2)options[layout.next]=['next',studioT('Volgende'),'next',slots>4?style.next:undefined];
  if(sheets>1&&layout.next===2&&!isLamp)elements.push({type:'icon',icon:'next',x:6,y:82,width:7,iconColor:look.accent});
 }
 if(isLamp)setLampNavigation(options,layout,item?1:sheets,sheet,style);
 else options[layout.back]=['back',studioT('Terug'),'back'];
 const paging=overviewPaging(!item&&sheets>1&&layout.next===2,interactive);
 const content=isLamp&&!item?
  lampOverviewMarkup(pg.name,`${sheet+1} / ${sheets}`,currentDevices.map(device=>lampOverviewRoom(device,template.overview)),layout.next===2&&sheets>1,'tiles',style,slots):!item&&slots>4?
  extendedOverviewMarkup(pg.name,`${sheet+1} / ${sheets}`,currentDevices.map(device=>({name:device.name,icon:'bulb',reading:status(device)})),slots,style):'';
 const sources=isLamp?(item?[item.status,item.level,item.temperature,item.color,item.hue,item.saturation,
  ...(item.color?.includes('|onoff')?Object.values(ButtonFaces.lampSources(item.color)):[])]:
  currentDevices.flatMap(device=>[device.status,device[DevicePages.lampOverviewReadings[template.overview]?.source]])):[];
 const lampDetail=item&&isLamp&&liveLampPreview(item,p,cursor,interactive,style,template.lampLayout);
 const bindings=isLamp?` data-preview-sources="${esc(sources.filter(Boolean).join(' '))}"
  data-device-preview-panel="${esc(p.id)}" data-device-preview-page="${esc(pg.id)}" data-device-preview-interactive="${interactive}"`:'';
 return `<div class="device ${compact?'compact':''}${lampDetail?' visual-device device-lamp-detail':''}${isLamp?' device-panel-typography':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview${bindings} ${interactive&&isLamp&&!item?'data-overview-shortcut':''}>${
  lampDetail||screenHTML({id:'device-page-preview',elements},undefined,{...paging,content,background:look.background})+templateShortcutBars(p,item?null:pg,options,interactive,isLamp,style)}</div>`;
}

function coverPreviewExample(id,name){
 const types=['curtain','blind','shutter','awning'];
 const names=['Woonkamer','Werkkamer','Slaapkamer','Terras'];
 return {id,name,devices:types.map((coverType,index)=>({
  id:'cover-demo-'+index,name:studioT(names[index]),coverType,status:'demo|state',level:index===3?undefined:'demo|position',
  adjustPosition:index!==2&&index!==3,tilt:index===1?'demo|windowcoverings_tilt_set':undefined,adjustTilt:index===1,tiltSet:index===1,tiltDirections:[null,null],
  actions:['demo-open','demo-close',index!==3?'set|demo|position|50':null,index===2?null:'demo-stop'],example:[index===3?'open':'idle',[.65,.5,0][index],undefined,.3],
 }))};
}
function coverPreviewPage(page){
 const preview={...page};
 DevicePages.refreshCoverDevices(preview,DevicePages.coverDevices(catalog.devices));
 return preview;
}
function coverPagePreview(p,pg,cursor,compact,interactive,template){
 const layout=DevicePages.layout(p),slots=layout.select.length;
 if(!slots||!pg.devices.length)return '';
 const total=Math.ceil(pg.devices.length/slots),sheet=Math.min(cursor.sheet,total-1);
 const item=pg.devices.find(device=>device.id===cursor.selected);
 const current=pg.devices.slice(sheet*slots,(sheet+1)*slots);
 const style=DevicePages.templateStyle(template,state),options={};
 const lang=DevicePages.coverLabels[studioLanguage]||DevicePages.coverLabels.en;
 const refs=device=>[device.status,device.level,device.closed,device.tilt];
 const readings=device=>device.example||refs(device).map(source=>source?capabilityFor({source})?.value:undefined);
 const status=device=>DevicePages.coverState(readings(device),device.level,device.coverClosedAtZero);
 const face=device=>DevicePages.coverStateIcon(device,status(device),style);
 const percent=(device,tilt=false)=>DevicePages.coverPercent(readings(device)[tilt?3:1],tilt?device.tilt:device.level,device.coverClosedAtZero);
 const showState=template.overview==='status';
 const label=(device,tilt=false)=>{
  if(!tilt&&showState)return lang.tile[status(device)]||'—';
  const value=percent(device,tilt);
  return value==null?lang[status(device)]||'—':value+'%';
 };
 let content,mapKey;
 if(item){
  const tilt=cursor.mode==='tilt';
  const isCompact=slots===1;
  const [open,closed]=DevicePages.coverArtwork(item,style);
  for(const {key,id} of DevicePages.coverButtons(item,p,pg.coverLayout)){
   const icon=DevicePages.coverControlIcon(id,style,item);
   options[key]=['cover-control:'+key,lang[id],icon,id==='stop'||id==='tilt'&&tilt?style.back:style.accent,true,id==='tilt'?tilt:undefined];
  }
  const value=percent(item,tilt),hasPosition=Boolean(tilt?item.tilt:item.level);
  const sideActive=side=>tilt?item.tiltSet||Boolean(item.tiltDirections[side]):isCompact?Boolean(item.actions[side]):item.adjustPosition;
  const sideLabel=side=>tilt?studioT(side?'Meer kantelen':'Minder kantelen'):isCompact?lang[side?'close':'open']:
   (side?lang.close:lang.open);
  mapKey=(side,ring,cls)=>{
   if(!sideActive(side))return `<span class="${cls}">${ring}</span>`;
   const color=side?'#FF9B51':'#79B9FF';
   return interactive?`<button type="button" class="${cls}" aria-label="${esc(sideLabel(side))}" data-action="device-page-preview"
    data-value="cover-side:${side}"><span class="button-led-preview is-lit" style="--button-led-color:${color}"></span></button>`:
    `<span class="${cls}"><span class="button-led-preview is-lit" style="--button-led-color:${color}"></span></span>`;
  };
  const sideHints=[0,1].map(side=>{
   if(!sideActive(side))return '';
   const endpoint=isCompact&&!tilt;
   const id=endpoint?(side?'close':'open'):(side?'plus':'minus');
   const icon=DevicePages.coverControlIcon(id,style);
   if(endpoint&&!icon)return esc(lang[id]);
   return iconImage(icon,side?'#FF9B51':'#79B9FF');
  });
  const scale=value==null?'':`<div class="visual-light-scale" data-lamp-scale="dim" style="--position:${value}%"><span></span></div>`;
  content=`<div class="visual-light-display visual-light-detail visual-cover-detail" style="background:${style.background};color:${style.text};--appearance-secondary:${style.muted};--lamp-color:${style.accent};--lamp-status:${DevicePages.coverStateInk(status(item),style)}">
   <div class="visual-light-title">${iconImage(face(item),style.accent)}<span>${esc(item.name)}</span>
    ${hasPosition&&(tilt||!showState)?`<span class="visual-light-state">${esc((showState?lang.tile:lang)[status(item)]||'—')}</span>`:''}</div>
   <div class="visual-light-reading"><span>${esc(tilt?lang.tilt:hasPosition?lang.position:lang.status)}</span>
    <div><strong>${esc(tilt&&value==null?'—':label(item,tilt))}</strong></div>
    ${tilt||!hasPosition?scale:`<div class="visual-cover-scale">${iconImage(open,style.accent)}
     <span>${showState?esc(lang.tile.open):'0%'}</span>${scale||'<div></div>'}<span>${showState?esc(lang.tile.closed):'100%'}</span>${iconImage(closed,style.accent)}</div>`}
   </div><div class="visual-light-hints visual-cover-hints${isCompact&&!tilt?' visual-cover-endpoints':''}" aria-hidden="true">
    ${sideHints.map(hint=>`<span>${hint}</span>`).join('')}</div></div>`;
 }else{
  current.forEach((device,index)=>{options[layout.select[index]]=[device.id,device.name,face(device),DevicePages.coverStateInk(status(device),style),pg.buttonLabelPosition?'lamp-stacked':'lamp-overview'];});
  content=slots>4?extendedOverviewMarkup(pg.name,`${sheet+1} / ${total}`,current.map(device=>({
   name:device.name,icon:face(device),reading:label(device),coverState:status(device)})),slots,style):
   `<div class="visual-light-display visual-light-overview visual-overview-covers" style="background:${style.background};color:${style.text}">
   <div class="visual-light-title">${esc(pg.name)}<span class="visual-light-page">${sheet+1} / ${total}</span></div>
   <div class="visual-light-rooms">${current.map(device=>{
    const stand=status(device),ink=DevicePages.coverStateInk(stand,style);
    return `<div class="visual-light-room" style="--lamp-tile:${DevicePages.coverStateColor(stand,style)};--lamp-status:${ink}">
     <span class="visual-light-room-title"><span title="${esc(device.name)}">${esc(device.name)}</span></span>
     <span class="visual-light-room-status is-compact">${iconImage(face(device),ink)}<span>${esc(label(device))}</span></span></div>`;
   }).join('')}</div>${total>1&&layout.next===2?`<span class="visual-light-next" aria-hidden="true">${iconImage(style.coverNextIcon||'next',style.next)}</span>`:''}</div>`;
 }
 setLampNavigation(options,layout,item?1:total,sheet,style);
 const bindings=(item?[item]:current).flatMap(refs).filter(Boolean);
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview ${interactive&&!item?'data-overview-shortcut':''} data-preview-sources="${esc(bindings.join(' '))}"
  data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id)}" data-device-preview-interactive="${interactive}">
  ${screenHTML({id:pg.id,elements:[]},undefined,{content,mapKey,...overviewPaging(!item&&total>1&&layout.next===2,interactive)})}
  ${templateShortcutBars(p,item?null:pg,options,interactive,false,style)}</div>`;
}

function heatPreviewExample(id,name){
 return {id,name,devices:['Woonkamer','Keuken','Slaapkamer','Garage','Bijkeuken'].map((label,index)=>({
  id:index?'heat-demo-'+index:'heat-demo-living',name:studioT(label),unit:'°C',step:.5,
  example:[19.5-index*.5,20.5-index*.5], activityExample:['heating','cooling','idle'][index%3], measured:'demo|measured',target:'demo|target',
  modes:[['eco','Eco'],['off','Uit'],['schedule','Schema'],['defrost','Vorstbeveiliging']].map(([value,label])=>({value,label,source:'demo|mode'})),
 }))};
}

function heatDetailElements(device,measured,target,style,mode){
 const layout=DevicePages.heatDetailLayout;
 const position=({x,y,width,height})=>({x:x*100/320,y:y*100/240,width:width*100/320,boxHeight:height});
 const label=(box,text,color)=>({...position(box),type:'text',text,color,fontFamily:'inter',fontPixels:box.size,textAlign:box.textAlign});
 const reading=value=>Number.isFinite(value)?new Intl.NumberFormat(studioLanguage,{
  minimumFractionDigits:1,maximumFractionDigits:1,
 }).format(value)+' '+device.unit:'—';
 const meter=DevicePages.heatMeter(device.unit);
 const level=ValueLayouts.meterPreviewLevel({meter},{value:target});
 const {width,height}=layout.arc;
 const svg=ValueLayouts.meterSvg(level,width,height,style.accent,meter,DevicePages.heatMeterColors);
 return [
  {type:'rectangle',...position({x:0,y:0,width:320,height:240}),color:style.background},
  {type:'icon',...position({x:19,y:19,width:18,height:18}),icon:style.detailIcon||style.icon||device.icon||'temperature',iconColor:style.accent},
  label({x:44,y:13,width:mode?170:254,height:31,size:22},device.name,style.text),
  ...(mode?[label({x:216,y:13,width:85,height:31,size:14,textAlign:'right'},mode.label,mode.color)]:[]),
  {type:'image',...position(layout.arc),svg},
  label(layout.targetLabel,studioT('Doel'),style.off),
  label(layout.target,reading(target),style.text),
  label(layout.measuredLabel,studioT('Gemeten'),style.off),
  label(layout.measured,reading(measured),style.text),
  ...DevicePages.heatAdjustments.map(({icon,color,...box})=>({type:'icon',...position(box),icon:style[icon+'Icon']||icon,iconColor:color})),
 ];
}

function heatCardReadingsMarkup(values,style){
 return `<div class="visual-heat-readings">${DevicePages.heatCardReadings.map((reading,index)=>{
  const label=esc(studioT(reading.label));
  const svg=DevicePages.heatCardIcon(reading,style[reading.color],style);
  return `<span><img class="builtin-icon" alt="${label}" title="${label}"
   src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}"><strong>${esc(values[index])}</strong></span>`;
 }).join('')}</div>`;
}
function heatPagePreview(p,pg,cursor,compact,interactive,template){
 const layout=DevicePages.layout(p),slots=layout.select.length;
 if(!slots)return '';
 const total=Math.ceil(pg.devices.length/slots),sheet=Math.min(cursor.sheet,total-1);
 const item=pg.devices.find(device=>device.id===cursor.selected);
 const current=pg.devices.slice(sheet*slots,(sheet+1)*slots);
 const style=DevicePages.templateStyle(template||{kind:'heat'},state),accent=style.accent,options={};
 const values=device=>[device.measured,device.target].map((source,index)=>device.example?.[index]??capabilityFor({source})?.value);
 const captions=device=>values(device).map(value=>Number.isFinite(value)?new Intl.NumberFormat(studioLanguage,{
  minimumFractionDigits:1,maximumFractionDigits:1,
 }).format(value)+' '+device.unit:'—');
 const activities=new Map(current.map(device=>{
  const [id]=device.target.split('|');
  const caps=catalog.devices.find(item=>item.id===id)?.capabilities||[];
  const activity=DevicePages.heatActivity(device.target,caps)||panelPresence(p.id).heatActivities?.[device.target]||
   DevicePages.homeAssistantHeatActivity(device.target);
  return [device.id,activity];
 }));
 const card=device=>{
  const activity=activities.get(device.id);
  const value=device.example?device.activityExample:activity&&capabilityFor({source:activity.source})?.value;
  const face=DevicePages.heatActivityChoices(activity||{},style).find(choice=>choice.value===String(value));
  return `<span class="visual-light-room-title">${iconImage(style.roomIcon||style.icon||'room-living',style.off)}<span>${esc(device.name)}</span>
   ${activity||device.example?`<i class="visual-heat-activity"${face?` role="img" aria-label="${esc(studioT(face.label))}"`:' aria-hidden="true"'}>${face?iconImage(face.icon,face.color):''}</i>`:''}</span>`;
 };
 const activeCard=device=>{
  const reading=style.customCardOn&&DevicePages.heatAppearanceState(device);
  return reading&&reading.active.includes(String(device.example?'schedule':capabilityFor({source:reading.source})?.value));
 };
 let content,mapKey,elements=[];
 if(item){
  const modes=(item.controls||item.modes).slice(0,DevicePages.heatKeys(p).length);
  modes.forEach((mode,index)=>{
   const current=item.example?'schedule':capabilityFor({source:mode.source})?.value;
   const active=mode.power?current===false:current===mode.value;
   const {icon,color}=DevicePages.heatModeFace(mode.value,active,style);
   options[DevicePages.heatKeys(p)[index]]=['heat-control:'+index,studioT(mode.label),icon,color,true];
  });
  const [measured,target]=values(item);
  elements=heatDetailElements(item,measured,target,style);
  mapKey=(side,ring,cls)=>{
   const {label,color}=DevicePages.heatAdjustments[side];
   const name=esc(studioT(label));
   return interactive?`<button type="button" class="${cls}" aria-label="${name}" data-action="device-page-preview"
    data-value="heat-control:${5+side}"><span class="button-led-preview is-lit" style="--button-led-color:${color}"></span></button>`:
    `<span class="${cls}">${ring}</span>`;
  };
 }else{
  const {icon,color}=DevicePages.heatOverviewButtonFace(style);
  current.forEach((device,index)=>{
   const entry=[device.id,device.name,icon,color,pg.buttonLabelPosition?'lamp-stacked':'lamp-overview'];
   entry.appearanceIcon='icon';
   options[layout.select[index]]=entry;
  });
  content=slots>4?extendedOverviewMarkup(pg.name,`${sheet+1} / ${total}`,current.map(device=>({
   name:device.name,icon:style.icon||'temperature',reading:captions(device)[0]})),slots,style):
   `<div class="visual-light-display visual-light-overview visual-heat-overview" style="background:${style.background};color:${style.text};--lamp-tile:${style.card};--lamp-tile-on:${style.cardOn};--heat-accent:${accent};--heat-muted:${style.customOff||'#B6C9D4'};--heat-text:${style.text}">
   <div class="visual-light-title">${esc(pg.name)}<span class="visual-light-page">${sheet+1} / ${total}</span></div>
   <div class="visual-light-rooms">${current.map(device=>`<div class="visual-light-room${activeCard(device)?' is-on':''}">${card(device)}${heatCardReadingsMarkup(captions(device),style)}</div>`).join('')}</div>
   ${total>1&&layout.next===2?`<span class="visual-light-next" aria-hidden="true">${iconImage(style.pageNextIcon||'next',style.next)}</span>`:''}</div>`;
 }
 setLampNavigation(options,layout,item?1:total,sheet,style,'icon-only');
 const bindings=(item?[item]:current).flatMap(device=>[device.measured,device.target,...(item?(device.controls||device.modes).map(mode=>mode.source):[DevicePages.heatAppearanceState(device)?.source,activities.get(device.id)?.source].filter(Boolean))]);
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview data-preview-sources="${esc(bindings.join(' '))}"
  data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id)}" data-device-preview-interactive="${interactive}">
  ${screenHTML({id:pg.id,elements},undefined,{content,mapKey,...overviewPaging(!item&&total>1&&layout.next===2,interactive)})}
  ${templateShortcutBars(p,item?null:pg,options,interactive,true,style)}</div>`;
}

function setLampNavigation(options,layout,sheets,sheet,lampStyle,backFace=lampStyle?'arrow':undefined){
 const {next,back}=lampStyle||DevicePages.lampOverviewStyle;
 const face=lampStyle?'arrow':undefined;
 if(sheets>1&&layout.next!==2){
  const previous=sheets===2&&sheet===1;
  options[layout.next]=['next',studioT(previous?'Vorige':'Volgende'),previous?lampStyle?.pagePreviousIcon||lampStyle?.coverPreviousIcon||'previous':lampStyle?.pageNextIcon||lampStyle?.coverNextIcon||'next',next,face];
 }
 options[layout.back]=['back',studioT('Terug'),lampStyle?.backIcon||lampStyle?.coverBackIcon||'back',back,backFace];
}

function refreshDevicePagePreviews(source){
 for(const preview of document.querySelectorAll('[data-device-preview-panel]')){
  if(preview.closest?.('.compose-target,.compose-module-preview,.compose-sample'))continue;
  if(!(preview.dataset.previewSources||'').split(' ').includes(source))continue;
  const p=state.panels.find(item=>item.id===preview.dataset.devicePreviewPanel);
  const pg=p?.pages.find(item=>item.id===preview.dataset.devicePreviewPage);
  const wasteTemplate=DevicePages.resolve(state,pg?.templateId);
  const wasteChanged=wasteTemplate?.kind==='waste'&&preview.dataset.wasteMoreSource===source&&
   preview.dataset.wasteMore!==String(Boolean(capabilityFor({source})?.value));
  if(!wasteChanged&&!pg?.devices?.length)continue;
  const focused=preview.contains(document.activeElement)?document.activeElement.dataset.value:null;
  const next=document.createElement('template');
  const compact=preview.classList.contains('compact');
  const interactive=preview.dataset.devicePreviewInteractive==='true';
  next.innerHTML=wasteChanged?wastePagePreview(p,pg,wasteTemplate,compact,interactive):
   devicePagePreview(p,pg,compact,interactive);
  const replacement=next.content.firstElementChild;
  preview.replaceWith(replacement);
  if(replacement.closest?.('[data-compose-canvas]'))mountDesignKeys();
  if(focused)[...replacement.querySelectorAll('[data-value]')].find(button=>button.dataset.value===focused)?.focus({preventScroll:true});
 }
}

/** The source editor previews its selected layout without navigating the actual panel. */
function weatherPagePreview(p,pg,template,compact,interactive,preview){
 // Keep the tested view on the passive design canvas without enabling direct key actions.
 const selected=interactive||!compact&&view==='config'?activePreviewSubview(p,pg):undefined;
 const pending=typeof panelDesign!=='undefined'&&panelDesign.pending;
 const edited=pending?.values===template&&pending.weatherView;
 const requested=edited||(selected?.startsWith('weather:')?selected.slice(8):preview);
 const views=WeatherTemplates.pageViews(template);
 const active=views.find(tab=>tab.id===requested)?.id||views[0].id;
 const look=DevicePages.templateStyle(template,state);
 const elements=WeatherTemplates.pageElements(template,active,{...configuration?.dateTime,langCode:studioLanguage},look);
 const keys=WeatherTemplates.pageKeys(p,template);
 const labels=tab=>studioT(tab.name);
 const keyHTML=(side,ring,cls)=>{
  const tabs=keys.filter(tab=>tab.button===side+1);
  const selected=tabs.some(tab=>tab.id===active);
  const led=`<span class="button-led-preview${selected?' is-lit':''}" style="--button-led-color:${WeatherTemplates.pageLedColor}" aria-hidden="true"></span>`;
  if(!tabs.length)return `<span class="${cls}" aria-hidden="true">${ring}</span>`;
  const tab=tabs.find(tab=>tab.gesture==='click');
  if(!interactive||!tab)return `<span class="${cls}" aria-hidden="true">${led}</span>`;
  return `<button type="button" class="${cls}" data-action="device-page-preview" data-value="weather:${tab.id}" aria-label="${esc(labels(tab))}">${led}</button>`;
 };
 const buttons=Object.fromEntries(keys.filter(tab=>tab.gesture==='click').map(tab=>[tab.button,['weather:'+tab.id,labels(tab),tab.icon,
  tab.id==='back'?look.back:look.buttonIcon,tab.id==='back'?'media-control':null,tab.id===active]]));
 const demo=!elements.length&&!interactive&&visualExamplesReady()?.templateWeather(template.today,look);
 return `<div class="device ${compact?'compact':''}"${displayPreviewRgbAttribute(p)} data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview data-device-preview-panel="${esc(p.id||'')}" data-device-preview-page="${esc(pg.id)}">${demo||
  screenHTML({id:pg.id,elements},undefined,{mapKey:keyHTML,background:look.background})}
  ${templateShortcutBars(p,pg,buttons,interactive,false,{customText:look.buttonText})}
  ${interactive&&keys.some(tab=>tab.gesture!=='click')?`<div class="weather-template-fields">${keys.filter(tab=>tab.gesture!=='click').map(tab=>
   `<button type="button" data-action="device-page-preview" data-value="weather:${tab.id}">${esc(labels(tab))}</button>`).join('')}</div>`:''}</div>`;
}

// Preview the same template label metrics as the encoded panel objects.
/** Measure a set of generated keys before rendering either side of any module. */
function previewButtonLayouts(entries,devices){
 const overview=entries.filter(entry=>['lamp-overview','media-overview','lamp-stacked','media-stacked','device-overview'].includes(entry[4]));
 const faces=new Map(),captions=[];
 for(const entry of entries){
  const [action,label,,,mode]=entry;
  if(!label||action==='next'||(mode&&mode!==true&&mode!=='lamp'))continue;
  const fit=mode?DevicePages.lampButtonLabel(label,mode==='lamp'):DevicePages.templateButtonLayout(label);
  faces.set(entry,fit);
  captions.push(fit.label||fit);
 }
 if(overview.length){
  const mode=overview[0][4];
  const names=devices?.length?devices.map(device=>device.name):overview.map(entry=>entry[1]);
  const layouts=DevicePages.overviewButtonLayouts(names,mode==='device-overview'?mode:'lamp',mode.endsWith('stacked')?'bottom':undefined,captions);
  for(const entry of overview)faces.set(entry,layouts.get(entry[1]));
 }else DevicePages.matchButtonLabels(captions);
 return faces;
}
/** Draw a premeasured key, mirroring horizontal blocks on the right. */
function devicePageButtonFace(label,icon,color,labelColor,layout,iconOnly=false,right=false,measured){
 if(!layout&&!iconOnly&&label){
  const face=measured||DevicePages.templateButtonLayout(label);
  return `<em class="mini-top template-caption" style="${labelColor?`--layout-label-color:${esc(labelColor)};`:''}--caption-height:${face.label.height/1.6}cqw;--caption-size:${face.label.size/1.6}cqw">${esc(label)}</em>
   <span class="mini-bottom template-symbol" style="--symbol-size:${face.icon.size/1.6}cqw">${iconImage(icon,color)}</span>`;
 }
 const player=layout==='media-overview'||layout==='media-stacked';
 const lighting=layout==='lamp-overview'||layout==='lamp-stacked';
 const horizontal=layout==='lamp-overview'||layout==='media-overview';
 if(layout==='device-overview'||lighting||player||layout==='incident'||layout==='incident-dismiss'){
  const kind=player?'media':lighting?'lamp':layout;
  const face=DevicePages.buttonSide(measured||DevicePages.deviceOverviewButtonLayout(label,kind,horizontal?undefined:'bottom'),right);
  const bounds=({x,y,width,height})=>`left:${x/1.6}cqw;--face-y:${y/1.6}cqw;width:${width/1.6}cqw;height:${height/1.6}cqw`;
  return `<span class="mini-device-overview">
   <span class="mini-device-overview-icon" style="${bounds(face.icon)}">${iconImage(icon,color)}</span>
   <span class="mini-device-overview-label" style="${bounds({...face.label,height:face.label.height*(layout==='incident'?2:face.lines.length)})};color:${lighting?color:labelColor};${horizontal?(right?'text-align:right;':'text-align:left;'):''}
    font-size:${face.label.size*overviewNameFont()/1.6}cqw;line-height:${face.label.height/1.6}cqw">${face.lines.map(line=>`<span>${esc(line)}</span>`).join('')}</span>
  </span>`;
 }
 const arrow=layout==='arrow';
 const fullHeight=layout==='icon-only'||layout==='media-control';
 const fit=fullHeight?DevicePages.mediaControlLayout:arrow?DevicePages.sheetArrowLayout(icon):
  layout?measured||DevicePages.lampButtonLabel(label,layout==='lamp'):null;
 const heading=arrow||fullHeight||iconOnly?'':fit?`<em class="mini-top mini-lamp-label" style="--layout-label-color:${labelColor};
  --lamp-label-height:${fit.iconY/1.6}cqw;--lamp-line-height:${fit.lineHeight/1.6}cqw;
  --lamp-label-size:${fit.size/1.6}cqw" title="${esc(label)}">${fit.lines.map(line=>`<span>${esc(line)}</span>`).join('')}</em>`:
  `<em class="mini-top" style="--layout-label-color:${labelColor}">${esc(label)}</em>`;
 const iconStyle=fit?` style="--lamp-icon-size:${fit.iconSize/1.6}cqw;--lamp-icon-height:${fit.iconHeight/1.6}cqw;
  ${arrow?`margin-top:${fit.iconY/1.6}cqw`:''}"`:'';
 return `${heading}<span class="mini-bottom${fit?' mini-lamp-icon':''}"${iconStyle}>${iconImage(icon,color)}</span>`;
}

function templateShortcutBars(p,pg,options,interactive,lamp,style,devices=pg?.devices){
 for(const button of pg?DevicePages.navigationKeys(p).slice(2):[]){
  const face=DevicePages.shortcutOptions(state,p,pg,button);
  if(!face)continue;
  const target=p.pages.find(page=>page.id===face.page);
  const action=DevicePages.switchConnection(state,pg,target)?'switch|':'page|';
  options[button]=[action+face.page,face.label,face.icon,face.color,null,undefined,face.labelColor];
  if(face.lighting)options[button].lighting=face.lighting;
 }
 return devicePagePreviewBars(p,options,interactive,lamp,style,devices);
}

function devicePagePreviewBars(p,options,interactive=false,lamp=false,style,devices){
 const entries=Object.entries(options).filter(([number,entry])=>Number(number)>2&&entry).map(([,entry])=>entry);
 const faces=previewButtonLayouts(entries,devices);
 const face=(button,side)=>{
  const cls='mini-button'+(side?' mini-button-right':'');
  const entry=options[button];
  const iconField=entry?.appearanceIcon||(['device-overview','media-overview','media-stacked'].includes(entry?.[4])?'icon':'');
  const field=iconField?` data-face-icon="${esc(iconField)}"`:'';
  const decorate=body=>`<span class="${cls}"${field} data-face-label="${esc(entry?.[1]||'')}" data-face-id="${esc(entry?.[0]||'')}">${body}</span>`;
  const background=style?.buttonBackground?` style="background:${esc(style.buttonBackground)}"`:'';
  if(!entry)return decorate(`<span class="button-led-preview"></span><span class="mini-screen"${background}></span>`);
  const [action,label,icon,tone,fitLabel,selectedTab,entryLabelColor]=entry,color=tone||(action==='back'?'#FFC38D':'#9DE8C9');
  const labelColor=entryLabelColor||style?.buttonText||style?.customText||(lamp?DevicePages.lampOverviewStyle.text:color);
  const selected=style?.selectedLed?.(button)??selectedTab;
  const ledColor=entry.lighting?statusPreview(entry.lighting,ColorPalette.resolve(state,entry.lighting.off)):
   selected===undefined?color:style?.selectedLedColor||WeatherTemplates.pageLedColor;
  const lit=entry.lighting?ledColor!=='#000000':entryLabelColor?false:selected??(style?.leds!==false&&!lamp);
  const body=`<span class="button-led-preview${lit?' is-lit':''}" style="--button-led-color:${ledColor}" aria-hidden="true"></span>
   <span class="mini-screen"${background}>${fitLabel==='price-glyph'?`<span class="energy-price-glyph" style="color:${esc(labelColor)}">€</span>`:devicePageButtonFace(label,icon,color,labelColor,fitLabel,action==='next',side===1,faces.get(entry))}</span>`;
  return interactive&&action?`<button type="button" class="${cls}${(fitLabel==='incident'||fitLabel==='incident-dismiss')?' hy-nostyle':''}" data-action="${style?.simulate||/^(?:page|switch)\|/.test(action)||action==='back'&&style?.historyBack?'simulate-button':'device-page-preview'}" data-value="${esc(action)}" ${action.startsWith('switch|')?'data-preview-switch-return="true"':''} aria-label="${esc(label)}"${selected!==undefined&&fitLabel!=='media-control'&&(!style?.selectedLed||action.startsWith('energy:'))?` aria-pressed="${selected}"`:''}>${body}</button>`:
   decorate(body);
 };
 const barSlots=p.barSlots?.length===p.count?p.barSlots:Array.from({length:p.count},(_,i)=>i+1);
 return barSlots.map(slot=>`<div class="bar">${face(slot*2+1,0)}${face(slot*2+2,1)}</div>`).join('');
}

/** Coalesce changes to selections, order and native module previews into one passive redraw. */
function watchPlacementPreview(form,draw){
 const wrap=form.closest?.('.compose-module-grid')?.querySelector('.compose-module-preview .previewwrap')||
  form.closest?.('[data-compose-devices]')?.closest('.compose-work')?.querySelector('[data-compose-canvas]');
 if(!wrap)return;
 const initial=wrap.innerHTML;
 let frame;
 const update=()=>{
  if(frame)return;
  frame=requestAnimationFrame(()=>{
   frame=null;
   if(!form.isConnected)return;
   let html;
   try{html=draw();}catch{html='';} // Incomplete rows are validated on submit.
   wrap.innerHTML=html||initial;
   if(wrap.hasAttribute('data-compose-canvas'))mountDesignKeys();
  });
 };
 form.addEventListener('input',update);
 form.addEventListener('change',update);
 new MutationObserver(update).observe(form,{childList:true,subtree:true});
 update();
}

// A remote workspace sees only one panel. Recognise IDs allocated exclusively to one module page.
const moduleSettingsPrefix='page-module-';
function newModuleSettingsId(){
 return moduleSettingsPrefix+newStudioUuid();
}

/** Give a page copy independent settings, including its button, with an unused internal name. */
function copyModuleSettings(item,templates){
 const copy=structuredClone(item);
 copy.id=newModuleSettingsId();
 DevicePages.normalizeTemplateNames({pageTemplates:[copy]},{existing:templates});
 return copy;
}

/** Determine whether changing these settings would affect another placement. */
function sharedPageTemplate(pg,existing){
 const remoteLegacy=typeof sharedPanelEditor!=='undefined'&&sharedPanelEditor&&!existing.id.startsWith(moduleSettingsPrefix);
 return remoteLegacy||state.panels.some(p=>p.pages.some(q=>q!==pg&&q.templateId===existing.id));
}

/** Prepare independent settings before validating a page and its associated designs together. */
function pageTemplateDraft(pg,existing,values){
 const shared=sharedPageTemplate(pg,existing);
 const item=shared?copyModuleSettings(values,state.pageTemplates):values;
 const pageTemplates=shared?[...state.pageTemplates,item]:state.pageTemplates.map(t=>t===existing?item:t);
 return {item,pageTemplates,shared};
}

/** Detach a previously shared module on its first edit. Validate before mutating any page. */
function pageModuleChange(pg,existing,values,showError){
 const target=panel();
 if(!existing||!target?.pages.includes(pg)||pg.templateId!==existing.id||DevicePages.resolve(state,pg.templateId)!==existing||
    existing.kind!==values.kind||values.id!==existing.id){
  showError('Kies een bruikbaar paginasjabloon.');
  return;
 }
 const {item,pageTemplates,shared}=pageTemplateDraft(pg,existing,values);
 const pages=shared?target.pages.map(q=>q===pg?{...q,templateId:item.id}:q):target.pages;
 const error=panelPagesError(target,{...target,pages},{...state,pageTemplates});
 if(error){showError(error);return;}
 return {pageTemplates,pages,item};
}

/** Validate and persist a page edit or a reusable library design, with rollback on failure. */
async function saveTemplateForm(template,existing,form,saveButtons,showError,pg=null){
  const original=state;
  let candidate;
  if(pg&&modulePageKinds.includes(template.kind)){
   const change=pageModuleChange(pg,existing,template,showError);
   if(!change)return;
   const target=panel();
   candidate={...state,pageTemplates:change.pageTemplates,panels:state.panels.map(p=>p===target?{...p,pages:change.pages,dirty:true}:p)};
  }else{
   const templates=existing?state.pageTemplates.map(value=>value.id===template.id?template:value):[...(state.pageTemplates||[]),template];
   candidate={...state,pageTemplates:templates};
   candidate.panels=state.panels.map(p=>DevicePages.templateIdsForPanel(state,p.id).has(template.id)?
    {...DevicePages.applyFixed(candidate,p),dirty:true}:p);
   if(existing&&template.kind==='car'){
    const title=DevicePages.carButtonTitle(template.defaultButton);
    const name=template.name!==existing.name?template.name:
     title!==DevicePages.carButtonTitle(existing.defaultButton)?title:undefined;
    const owners=candidate.panels.flatMap(p=>p.pages.filter(q=>q.templateId===template.id).map(q=>[p.id,q.id]));
    if(name&&owners.length===1){
     // Preserve rollback and keep library edits isolated from other placements.
     candidate=structuredClone(candidate);
     const owner=candidate.panels.find(p=>p.id===owners[0][0]);
     DevicePages.syncCarNames(candidate,owner,{page:owner.pages.find(q=>q.id===owners[0][1]),name});
    }
   }
   const error=DevicePages.check(candidate);
   if(error){showError(error);return;}
  }
  saveButtons.forEach(button=>{button.disabled=true;});
  state=candidate;
  try{
   persist();
   if(typeof panelSession==='undefined'||!panelSession)await queueSave();
  }catch(error){
   if(state===candidate)state=original;
   if(form.isConnected)showError(error.message);
   return;
  }finally{saveButtons.forEach(button=>{button.disabled=false;});}
 return true;
}

/** Use the library's behaviour fields without rendering the example devices. */
function moduleActionFields(item){
 switch(item.kind){
  case 'media':return mediaVolumeStepField('Standaard volumestap (%)','media-default-volume-step',item.volumeStep??DevicePages.defaultMediaVolumeStep);
  case 'incidents':return incidentDismissField(item);
  case 'detail':return detailLevelField(item);
  case 'list':return detailTemplateField(item);
  default:return '';
 }
}

/** Show the four gestures for one physical key, preserving automatic assignments on other keys. */
function weatherActionFields(item){
 const p=panel(),buttons=DevicePages.navigationKeys(p);
 const defaults=WeatherTemplates.pageKeys(p,{...item,weatherActions:undefined});
 const names=Object.fromEntries([...WeatherTemplates.pageControls,...defaults].map(tab=>[tab.id,tab.name]));
 const available=defaults.map(key=>key.id);
 names.none='Geen actie';
 const selected=buttons[panelDesign.slot]||buttons[2]||buttons[0];
 const label=button=>panelPart(p,page(),buttons.indexOf(button)).title+' · '+studioT(button%2?'Links':'Rechts');
 return pageTemplateField('Knop',`<select data-weather-button>${buttons.map(button=>actionOption(String(button),label(button),String(selected))).join('')}</select>`)+
  buttons.map(button=>{
   const linked=DevicePages.activeNavigationEntry(state,p,page(),button);
   const fields=DevicePages.navigationGestures.map(gesture=>{
    const slot=button+'-'+gesture,automatic=defaults.find(key=>key.button===button&&key.gesture===gesture);
    const current=item.weatherActions?.[slot]||'auto';
    const choices=['auto','none',...available];
    if(!choices.includes(current))choices.push(current);
    const standard=studioT('Automatisch')+' · '+studioT(automatic?.name||names.none);
    return pageTemplateField(panelGestureLabels[gesture],`<select data-weather-action="${slot}" ${linked?'disabled':''}>
     ${choices.map(id=>actionOption(id,id==='auto'?standard:studioT(names[id]),current)).join('')}</select>`);
   });
   return `<div data-weather-key="${button}" ${button===selected?'':'hidden'}>${linked?studioT('Naar pagina'):''}${fields.join('')}</div>`;
  }).join('');
}

/** Group page-wide controls identically in the inspector and template settings. */
function moduleBehaviorSections(item){
 if(item.kind==='waste')return [['app','Afvalapp','<div data-waste-app></div>'],
  ['notifications','Notificaties',wasteNotificationField(item)]];
 if(item.kind==='weather')return [['weather-actions','Knopacties',weatherActionFields(item)]];
 if(item.kind==='media')return [
  ['media-actions','Knopacties',pageGestureFields(DevicePages.mediaGestures(item),DevicePages.mediaPressOptions,DevicePages.mediaPressNames,'data-media-press')+
   `<p class="configuration-hint">${esc(studioT('Bij afwisselend volume gaat het geluid eerst zachter. Laat los en houd dezelfde knop binnen één seconde opnieuw ingedrukt om van richting te wisselen.'))}</p>`],
  ['detail','Detailpagina',`<div data-media-layout data-lamp-layout>${lampLayoutControls()}</div>`],
  ['actions','Volume',moduleActionFields(item)]];
 if(item.kind!=='lamp'){
  const action=moduleActionFields(item);
  const title=({media:'Volume',incidents:'Afmelden'})[item.kind]||'Acties';
  return action?[['actions',title,action]]:[];
 }
 const socket=item.deviceType==='socket';
 const press=socket?`<strong>${studioT('Direct aan/uit schakelen')}</strong>`:lampPressFields(item);
 const sections=[['actions',socket?'Lampbediening':'Knopacties',press]];
 if(!socket)sections.push(['overview','Verlichtingswaarde op de tegel',lampReadingField(item,'Waarde')],
  ['detail','Detailpagina',`<div data-lamp-layout>${lampLayoutControls()}</div>`]);
 return sections;
}

/** Share the green sections between the module appearance tab and page settings. */
function moduleOptionSections(item,sections,openFirst){
 if(item.kind==='waste')sections.push(['size','Tekst- en icoongrootte',wasteSizeField(item)],
  ['notifications','Notificaties',wasteColorFields(item)]);
 if(item.kind==='weather')sections.unshift(['weather-main','Hoofdscherm',weatherMainFields(item)]);
 if(item.kind==='cover')sections.push(['overview','Weergave op tegels',coverReadingField(item)]);
 const appearance=DevicePages.templateAppearance(item.kind)?'<div data-template-appearance data-module-sections></div>':'';
 return (sections.length?screenEditorSections('template',sections,{openFirst}):'')+appearance;
}

// A source selection belongs only to the current page.
function moduleSourceFooter(id){
 return `<div class="compose-apply">
 <button class="primary" type="submit" form="${id}">${studioT('Opslaan')}</button>
 <button type="button" data-cancel-source>${studioT('Annuleren')}</button></div>`;
}

/** Release the mounted form before refreshing the panel preview. */
function finishModuleSource(host){
 if(!host.isConnected)return;
 host.remove();
 if(panelDesign.draft?.shortcutSource&&restoreModuleKey())return;
 panelDesign=panelDesign.draft?{mode:'add',slot:-1}:{...panelDesign,moduleTab:'actions'};
 render();
}

/** Load device data when the source tab or section opens. Ignore late responses after changing page or tab. */
async function mountModuleSource(host){
 const pg=page(),target=panel(),draft=panelDesign.draft;
 const template=draft?.template||DevicePages.resolve(state,pg.templateId);
 host.sourcePage=pg;
 host.selection=panelDesign;
 const current=()=>host.isConnected&&page()===pg&&panel()===target&&host.selection===panelDesign;
 try{
  const savedList=!draft&&pg.devices?.length&&!moduleSourceKinds.includes(template.kind)&&template.kind!=='incidents';
  // Existing weather sources include their field definitions. Only the picker needs all devices.
  const savedWeather=template.kind==='weather'&&(template.forecast||template.localStation||template.radar);
  const chargerWithoutHomey=draft&&template.kind==='charger'&&catalog.homey===false;
  const choiceCatalog=savedList||savedWeather||chargerWithoutHomey||template.kind==='incidents'?catalog:await editorDeviceChoices(template.kind);
  if(!choiceCatalog){
   if(!current())return;
   const retry=host.querySelector('[data-retry-source]');
   if(retry)retry.disabled=false;
   else finishModuleSource(host);
   return;
  }
  if(!current())return;
  if(moduleSourceKinds.includes(template.kind)){
   mountTemplateForm(template.id,{choiceCatalog,wastePage:!draft&&template.kind==='waste'?pg:null},host);
  }else openPlacePageTemplate({templateId:template.id,existing:draft?.page||pg,choiceCatalog});
  const cancel=host.querySelector('[data-cancel-source]');
  if(cancel)cancel.onclick=()=>finishModuleSource(host);
  const form=host.querySelector('form');
  if(!form)return;
  if(!host.sourceChanged){
   const snapshot=()=>JSON.stringify([...new FormData(form)]);
   const original=snapshot();
   let updated=false;
   form.addEventListener('source-update',()=>{updated=true;});
   host.sourceChanged=()=>updated||snapshot()!==original;
  }
  const id=panelDesign.deviceId;
  if(id){
   const row=[...form.querySelectorAll('select[name=device]')].find(select=>select.value===id);
   row?.closest('.page-device-card')?.classList.add('compose-current');
  }
  if(host.refreshChoices){
   const refresh=host.refreshChoices;
   delete host.refreshChoices;
   const next=await editorDeviceChoices(template.kind);
   if(next&&current()&&!host.staging)refresh(next);
  }
 }catch(error){
  if(current()){
   toast(studioError(error.message));
   if(!host.sourceChanged)finishModuleSource(host);
  }
 }finally{host.removeAttribute('aria-busy');}
}

/** Load the existing source editor on demand. Stage edits before crossing the form boundary. */
function bindModuleSourceSection(slot){
 const root=slot.closest('.compose-inline');
 const source=slot.closest('details');
 let staging=false;
 root.addEventListener('click',async event=>{
  const summary=event.target.closest('summary');
  const section=summary?.parentElement;
  if(!section?.matches('details')||section.name!==source.name)return;
  if(section!==source&&!source.open)return;
  const host=slot.querySelector('[data-compose-devices]');
  const opening=section===source&&!source.open;
  if(staging||panelDesign.pending||host?.sourceChanged?.()){
   event.preventDefault();
   if(staging)return;
   staging=true;
   const owner=panel().id,id=page().id,mode=panelDesign.mode;
   try{
    if(!await stagePanelFields()||view!=='config'||panel()?.id!==owner||page()?.id!==id||panelDesign.mode!==mode)return;
    const target=[...document.querySelectorAll('.compose-inline details[data-screen-section]')]
     .find(node=>node.name===source.name&&node.dataset.screenSection===section.dataset.screenSection);
    if(!target)return;
    const shouldOpen=opening||section!==source;
    if(target.open!==shouldOpen)target.querySelector('summary').click();
    target.querySelector('summary').focus({preventScroll:true});
   }finally{staging=false;}
   return;
  }
  if(opening){
   // Resolve the source against the updated template before the browser fires the close toggle.
   if(editor?.inlinePageButton){
    leavePanelEditor(()=>root.querySelector('[data-inline-page-button]').replaceChildren());
    if(editor?.inlinePageButton)return event.preventDefault();
   }
   const container=document.createElement('div');
   container.dataset.composeDevices=summary.textContent;
   container.setAttribute('aria-busy','true');
   slot.replaceChildren(container);
   void mountModuleSource(container);
  }else host?.remove();
 },true);
}

// Edit one page-wide layout. Automatic shows the active device's real supported controls.
function bindCoverDetail(host,pg){
 const p=panel(),cursor=coverDetailCursor(p,pg);
 const devices=DevicePages.overviewDevices(coverPreviewPage(pg));
 const device=devices.find(item=>item.id===cursor?.selected)||devices[0];
 const standard=DevicePages.coverKeys(p).map(()=>null);
 if(device)for(const {slot,id} of DevicePages.coverButtons(device,p))standard[slot]=id;
 else standard.splice(0,standard.length,...DevicePages.coverSlotIds.slice(0,standard.length));
 const style=DevicePages.templateStyle(panelDesign.draft?.template||DevicePages.resolve(state,pg.templateId),state);
 const layout=bindLampLayout(host,pg.coverLayout,()=>{
  const selected=layout.read();
  if(selected)pg.coverLayout=selected;
  else delete pg.coverLayout;
  if(cursor&&device){
   delete cursor.testKey;
   if(!DevicePages.coverButtons(device,p,selected).some(key=>key.id==='tilt'))cursor.mode=null;
  }
  layout.draw(p.count);
  if(!panelDesign.draft){
   mark();
   refreshPanelTestPreview(p,pg);
  }
 },false,null,{device:device||{coverType:'generic'},style,standard});
 layout.draw(p.count);
}

// Each room exposes its own thermostat modes. Keep the existing ordered controls on its leader.
function bindHeatDetail(host,pg){
 const rooms=DevicePages.overviewDevices(pg);
 const picker=host.querySelector('select');
 const editor=host.querySelector('[data-lamp-layout]');
 const draw=()=>{
  const tile=rooms[picker.selectedIndex];
  const room=tile.groupMembers?.[0]||tile;
  editor.innerHTML=lampLayoutControls();
  const slots=room.controls?.map(mode=>String(room.modes.findIndex(m=>m.source===mode.source&&m.value===mode.value)));
  const layout=bindLampLayout(editor,slots&&{slots},()=>{
   const selection=layout.read();
   if(selection)room.controls=selection.slots.map(id=>room.modes[id]);
   else delete room.controls;
   layout.draw(panel().count);
   mark();
  },false,room);
  layout.draw(panel().count);
 };
 if(picker){picker.onchange=draw;draw();}
}

/** Stage behaviour and appearance in one draft while switching tabs. */
function bindDesignOptions(){
 const slot=document.querySelector?.('[data-module-source]');
 if(slot?.hasAttribute?.('data-module-source'))bindModuleSourceSection(slot);
 const options=document.querySelector?.('[data-page-options]');
 if(options)bindInlinePageButton(options.querySelector('[data-inline-page-button]'));
 const host=document.querySelector?.('[data-compose-devices]');
 if(host?.dataset?.composeDevices)return void mountModuleSource(host);
 const fallback=document.querySelector?.('[data-compose-return] select');
 if(fallback)bindReturnPage(fallback,panel(),page());
 const coverDetail=document.querySelector?.('[data-cover-layout]');
 if(coverDetail?.hasAttribute?.('data-cover-layout'))bindCoverDetail(coverDetail,panelDesign.draft?.page||page());
 const heatDetail=options&&DevicePages.pageKind(state,page())==='heat'&&options.querySelector('[data-heat-detail]');
 if(heatDetail)bindHeatDetail(heatDetail,page());
 const form=document.querySelector?.('[data-compose-options]');
 if(!form){
  options?.addEventListener('change',event=>{
   if(event.target.dataset.coverPress)changeCoverAction(event.target);
  });
  return;
 }
 const owner=page(),existing=DevicePages.resolve(state,owner.templateId);
 const button=form.querySelector('button[type=submit]');
 const actions=form.querySelector('.compose-apply');
 const pending=panelDesign.pending?.original===existing?panelDesign.pending.values:undefined;
 const item=pending||existing;
 const look=panelDesign.moduleTab==='look';
 const behavior=!look;
 const incident=behavior&&options&&item.kind==='incidents';
 if(incident)bindIncidentSections(form,panel(),owner,item);
 const readAppearance=look&&DevicePages.templateAppearance(item.kind)?bindPageTemplateAppearance(form,item):null;
 const readWeatherMain=look&&item.kind==='weather'?bindWeatherMain(form,item,readAppearance):null;
 const field=name=>form.elements.namedItem(name);
 if(behavior&&item.kind==='waste')bindWasteApp(form.querySelector('[data-waste-app]'),item);
 const media=behavior&&item.kind==='media'&&form.querySelector('[data-media-layout]')?.hasAttribute?.('data-media-layout');
 const detail=(media||behavior&&item.kind==='lamp'&&item.deviceType!=='socket')?form.querySelector('[data-lamp-layout]'):null;
 const detailSection=detail?.closest('[data-screen-section]')||detail;
 if(detailSection&&!media)detailSection.hidden=!DevicePages.lampGestures(item).includes('detail');
 const count=Math.max(1,panel().count);
 const layout=detail?bindLampLayout(detail,media?item.mediaLayout:item.lampLayout,()=>{layout.draw(count);changed();},!!media):null;
 layout?.draw(count);

 actions.hidden=!pending;
 // Refresh the current page from the draft when the appearance controls notify us.
 const changed=event=>{
  // Closing an inline button may have detached a previously shared module.
  const original=options?DevicePages.resolve(state,owner.templateId):existing;
  const values={...(original===existing?item:original)};
  if(behavior){
   if(item.kind==='weather'){
    const actions={...item.weatherActions};
    for(const input of form.querySelectorAll('[data-weather-action]')){
     if(input.value==='auto')delete actions[input.dataset.weatherAction];
     else actions[input.dataset.weatherAction]=input.value;
    }
    if(Object.keys(actions).length)values.weatherActions=actions;
    else delete values.weatherActions;
   }
   if(item.kind==='waste'){
    const device=field('waste-device')?.value;
    if(device)values.device=device;
    const days=field('waste-notification-days').value;
    if(days==='tomorrow')delete values.notificationDays;
    else values.notificationDays=days;
   }
   if(item.kind==='media')values.volumeStep=field('media-default-volume-step').valueAsNumber;
   if(item.kind==='incidents')values.autoDismissDays=incidentDismissDays(form);
   if(item.kind==='lamp'&&item.deviceType!=='socket')values.overview=field('lamp-overview').value;
   if(item.kind==='list')values.detail=field('detail').value;
   if(item.kind==='detail')values.level=field('level').checked;
   if(media){
    const choices=DevicePages.navigationGestures.map(id=>form.querySelector('[data-media-press="'+id+'"]').value);
    if(choices.every((key,index)=>key===DevicePages.mediaGestures({})[index]))delete values.mediaGestures;
    else values.mediaGestures=choices;
    const selected=layout.read();
    if(selected)values.mediaLayout=selected;
    else delete values.mediaLayout;
   }else if(layout){
    const selected=layout.read();
    if(selected)values.lampLayout=selected;
    else delete values.lampLayout;
    detailSection.hidden=!readLampPressFields(form,values);
   }
  }
  if(look&&item.kind==='waste'){
   if(field('waste-large-text').checked)values.largeText=true;
   else delete values.largeText;
   const colors={...item.notificationColors};
   for(const select of form.querySelectorAll('[data-waste-color]')){
    if(select.value)colors[select.dataset.wasteColor]=select.value;
    else delete colors[select.dataset.wasteColor];
   }
   if(Object.keys(colors).length)values.notificationColors=colors;
   else delete values.notificationColors;
  }
  if(readWeatherMain)readWeatherMain(values);
  if(look&&item.kind==='cover')values.overview=field('cover-overview').value;
  if(readAppearance)values.appearance=readAppearance(item.kind);
  const previous=panelDesign.pending?.values||item;
  const redraw=item.kind==='weather'||event?.type==='template-look-change'||
   values.device!==previous.device||values.overview!==previous.overview||values.largeText!==previous.largeText;
  panelDesign.pending={original,values};
  if(readWeatherMain&&event?.target?.closest?.('[data-weather-main]')){
   const name=event.target.name;
   panelDesign.pending.weatherView=name==='weather-primary'?WeatherTemplates.pageViews(values)[0].id:
    name==='weather-forecast'?'forecast':'today';
  }
  if(incident)panelDesign.pending.incident=incidentFieldDraft(form);
  actions.hidden=false;
  if(layout||item.kind==='weather'&&behavior){
   const bar=$('.compose-tests');
   if(bar)bar.outerHTML=panelTestBar(panel(),owner);
  }
  if(redraw){
   const canvas=form.closest('.compose-work')?.querySelector('[data-compose-canvas]');
   if(canvas){
    canvas.innerHTML=deviceHTML(panel(),page(),false,false);
    mountDesignKeys();
   }
  }
 };
 // Palette and layout controls already notify us after updating their internal values.
 const fieldChanged=event=>{
  const field=event?.target;
  if(field?.closest('[data-inline-page-button],[data-template-appearance],[data-lamp-layout],[data-compose-return],[data-compose-title],[data-button-label-position],.compose-links'))return;
  if(event?.type==='input'&&field?.tagName==='SELECT')return;
  if(field?.hasAttribute?.('data-weather-button')){
   for(const group of form.querySelectorAll('[data-weather-key]'))group.hidden=group.dataset.weatherKey!==field.value;
   panelDesign.slot=DevicePages.navigationKeys(panel()).indexOf(Number(field.value));
   const bar=$('.compose-tests');
   if(bar)bar.outerHTML=panelTestBar(panel(),owner);
   mountDesignKeys();
   return;
  }
  changed(event);
 };
 form.addEventListener('template-look-change',changed);
 form.addEventListener('input',fieldChanged);
 form.addEventListener('change',fieldChanged);
 form.addEventListener('invalid',event=>revealEditorSection(event.target),true);
 form.onreset=event=>{
  event.preventDefault();
  delete panelDesign.pending;
  render();
 };
 form.stagePanel=async()=>{
  // The pending draft belongs to this page even when its footer is hidden.
  if(!panelDesign.pending||button.disabled||!form.isConnected)return;
  const original=panelDesign.pending.original;
  if(owner!==page()||DevicePages.resolve(state,owner.templateId)!==original||(!options&&original!==existing))
   return toast(studioError('Kies een bruikbaar paginasjabloon.'));
  const draft={...panelDesign.pending.values};
  if(panelDesign.pending.error)return panelFormError(form,panelDesign.pending.error);
  if(draft.kind==='media'&&!DevicePages.validMediaVolumeStep(draft.volumeStep))return panelFormError(form,DevicePages.mediaVolumeStepError);
  if(draft.kind==='incidents'&&!DevicePages.incidentDays(draft.autoDismissDays))return panelFormError(form,'Kies een afmeldtermijn tussen 1 en 3650 dagen, of schakel automatisch afmelden uit.');
  if(draft.mediaLayout&&!draft.mediaLayout.slots.some(Boolean))return panelFormError(form,'Kies ten minste één functie.');
  if(draft.lampLayout&&!draft.lampLayout.slots.some(Boolean))return panelFormError(form,'Kies ten minste één functie.');
  if(draft.appearance&&!Object.keys(draft.appearance).length)delete draft.appearance;
  if(incident){
   try{
    const settings=readIncidentSettings(form,original);
    placeTemplatePage(panel(),original,{existing:owner,name:owner.name,...settings});
    if(editor?.inlinePageButton&&editor.placement.page===owner.id)editor.placement.template=page().templateId;
    delete panelDesign.pending;
    return true;
   }catch(error){return panelFormError(form,error.message);}
  }
  if(await saveTemplateForm(draft,original,form,[button],message=>panelFormError(form,message),owner)){
   // A first edit of a shared module gives this page a new template ID.
   if(editor?.inlinePageButton&&editor.placement.template===original.id&&page()?.id===owner.id)
    editor.placement.template=page().templateId;
   if(panelDesign.pending?.original===original)delete panelDesign.pending;
   return true;
  }
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(await form.stagePanel())render();
 };
}
