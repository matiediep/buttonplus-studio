/* Reusable backgrounds, independent of the screen or button editor draft. */
function backgroundImage(asset,css='display-background') {
 return asset?'<img class="'+css+'" src="'+esc(BackgroundAssets.preview(asset))+'" alt="" draggable="false">':'';
}

/** Reuse the same image reference as the background row. */
function mainBackgroundImage(screen) {
 return screen?backgroundImage(mainBackgroundAsset(screen)):'';
}

function backgroundDimensions(target){
 return BackgroundAssets.sizes[target].join(' × ')+' px';
}

const backgroundFormats={
 svg:{label:'SVG',accept:'.svg,image/svg+xml',extension:/\.svg$/i,upload:'SVG uploaden'},
 rgb565:{label:'RGB565',accept:'.rgb565,.raw,.bin',extension:/\.(?:rgb565|raw|bin)$/i,upload:'RGB565 uploaden'},
};

function backgroundTargetLabel(target){
 return studioT(target==='main'?'Hoofdscherm':'Knopscherm')+' · '+backgroundDimensions(target);
}

function backgroundRequirements(format){
 if(format==='svg')return `<p class="configuration-hint">${studioT('Zelfstandige .svg van maximaal ⟦1⟧ KiB. Studio schaalt de afbeelding naar het scherm en snijdt zo nodig bij.',{1:BackgroundAssets.maxSvg/1024})}</p>`;
 const numbers=new Intl.NumberFormat(document.documentElement.lang||'en');
 return `<p class="configuration-hint">${studioT('Ruw RGB565-bestand (.rgb565, .raw of .bin), zonder header. Pixels staan per rij vanaf linksboven.')}</p>
  <ul class="background-requirements">${Object.keys(BackgroundAssets.sizes).map(kind=>{
   const [width,height]=BackgroundAssets.sizes[kind];
   return `<li>${esc(backgroundTargetLabel(kind))} <strong>${studioT('Exact ⟦1⟧ bytes',{1:numbers.format(width*height*2)})}</strong></li>`;
  }).join('')}</ul>`;
}

function backgroundUploadForm(format,target,{fixed=false}={}) {
 const {accept,upload}=backgroundFormats[format];
 const options=Object.keys(BackgroundAssets.sizes).map(kind=>actionOption(kind,backgroundTargetLabel(kind),target)).join('');
 return `<form data-background-upload="${format}" class="background-upload">
  ${fixed||target==='image'?`<input type="hidden" name="target" value="${target}">`:
   `<label class="field"><span>${studioT('Schermformaat')}</span><select name="target">${options}</select></label>`}
  <label class="field"><span>${studioT(target==='image'?'SVG-bestand':'Achtergrondbestand')}</span><input type="file" name="file" accept="${accept}" required></label>
  ${format==='rgb565'?`<label class="field"><span>${studioT('Bytevolgorde voor RGB565')}</span><select name="endian">
   <option value="big">Big-endian</option><option value="little">Little-endian</option></select></label>`:''}
  <button class="primary" type="submit">${studioT(upload)}</button>
  <p role="alert" data-background-error></p>
 </form>`;
}

function backgroundCards(assets,{choose=false}={}) {
 const used=choose?null:editorBackgroundReferences();
 return `<div class="background-grid">${assets.map(asset=>{
  const content=backgroundImage(asset,'background-thumbnail')+
   `<span>${esc(asset.name)}</span><small>${asset.target==='image'?'SVG':backgroundDimensions(asset.target)}</small>`;
  return choose?`<button type="button" class="background-card" data-choose-background="${esc(asset.id)}">${content}</button>`:
   `<article class="background-card">${content}${used.has(asset.id)?`<small>${studioT('In gebruik')}</small>`:
    `<button type="button" data-remove-background-asset="${esc(asset.id)}">${studioT('Verwijderen')}</button>`}</article>`;
 }).join('')}</div>`;
}

let backgroundPickerContext;

const backgroundImageImports=new WeakMap();
const backgroundPhotoAccept='.png,.jpg,.jpeg,image/png,image/jpeg';
const canImportBackgroundPhoto=()=>window.desktopStudio?.supportsBackgroundImageImport===true;

function backgroundPhotoFields({hidden=false}={}){
 return `<label class="field"${hidden?' hidden':''}><span>${studioT('Afbeelding schalen')}</span><select name="fit">
    <option value="fill">${studioT('Vullen')}</option><option value="contain">${studioT('Passend maken')}</option>
   </select></label>
   <figure data-background-image-preview hidden><img alt="${esc(studioT('RGB565-voorbeeld'))}"><figcaption></figcaption></figure>`;
}

function backgroundByteOrderField({hidden=false}={}){
 return `<label class="field"${hidden?' hidden':''}><span>${studioT('Bytevolgorde voor RGB565')}</span><select name="endian">
   <option value="big">Big-endian</option><option value="little">Little-endian</option></select></label>`;
}


function backgroundImageImportSection(target){
 const supported=canImportBackgroundPhoto();
 const fileId='background-image-'+(target||'library');
 return `<section class="box configuration-card" data-background-format="photo">
  <header class="boxtitle background-format-heading"><h3>PNG / JPG</h3></header>
  <div class="configuration-card-body">${supported?`<form data-background-upload="photo" class="background-upload">
   ${target?`<input type="hidden" name="target" value="${target}">`:`<label class="field"><span>${studioT('Schermformaat')}</span><select name="target">${Object.keys(BackgroundAssets.sizes).map(kind=>actionOption(kind,backgroundTargetLabel(kind),'main')).join('')}</select></label>`}
   <div class="field background-file">
    <label for="${fileId}" class="background-file-label">${studioT('Afbeeldingsbestand')}</label>
    <input id="${fileId}" type="file" name="file" accept="${backgroundPhotoAccept}" required>
   </div>
   ${backgroundPhotoFields()}
   <button class="primary" type="submit" disabled>${studioT('Opslaan in de achtergrondbibliotheek')}</button>
   <p role="alert" data-background-error></p>
  </form>`:`<p class="configuration-hint">${studioT('PNG en JPG importeren is beschikbaar in Studio Desktop.')}</p>`}</div>
 </section>`;
}

async function previewBackgroundImage(form){
 const file=form.elements.file.files[0];
 const preview=form.querySelector('[data-background-image-preview]');
 const button=form.querySelector('button[type=submit]');
 const error=form.querySelector('[data-background-error]');
 backgroundImageImports.delete(form);
 preview.hidden=true;
 button.disabled=true;
 error.textContent='';
 if(!file)return;

 const target=form.elements.target?.value||backgroundPickerContext?.target;
 const fit=form.elements.fit.value;
 const pending={file,target,fit};
 backgroundImageImports.set(form,pending);
 try{
  const header=new Uint8Array(await file.slice(0,8).arrayBuffer());
  const png=[137,80,78,71,13,10,26,10].every((byte,index)=>header[index]===byte);
  const jpeg=header[0]===0xff&&header[1]===0xd8&&header[2]===0xff;
  if(!png&&!jpeg)throw Error('Kies een leesbaar PNG- of JPG-bestand.');
  const bitmap=await createImageBitmap(file).catch(()=>{throw Error('Kies een leesbaar PNG- of JPG-bestand.');});
  try{
   if(!form.isConnected||backgroundImageImports.get(form)!==pending)return;
   const [width,height]=BackgroundAssets.sizes[target];
   const canvas=document.createElement('canvas');
   canvas.width=width;
   canvas.height=height;
   const ctx=canvas.getContext('2d',{alpha:false});
   ctx.fillStyle='#000';
   ctx.fillRect(0,0,width,height);
   ctx.imageSmoothingQuality='high';
   const scale=(fit==='contain'?Math.min:Math.max)(width/bitmap.width,height/bitmap.height);
   const scaledWidth=bitmap.width*scale, scaledHeight=bitmap.height*scale;
   ctx.drawImage(bitmap,(width-scaledWidth)/2,(height-scaledHeight)/2,scaledWidth,scaledHeight);
   pending.data=BackgroundAssets.fromRgba(ctx.getImageData(0,0,width,height).data,target);
   preview.querySelector('img').src=BackgroundAssets.preview({format:'rgb565',target,data:pending.data});
   preview.querySelector('figcaption').textContent=backgroundDimensions(target);
   preview.hidden=false;
   button.disabled=false;
  }finally{bitmap.close();}
 }catch(e){
  if(form.isConnected&&backgroundImageImports.get(form)===pending)error.textContent=studioError(e.message);
 }
}

function backgroundFileExtension(file) {
 const dot=file.name.lastIndexOf('.');
 return dot<0?'':file.name.slice(dot).toLowerCase();
}

function backgroundDialogForm() {
 const photo=canImportBackgroundPhoto();
 const accept=[...(photo?[backgroundPhotoAccept]:[]),'.svg','image/svg+xml','.rgb565','.raw','.bin'].join(',');
 return `<form class="background-upload shared-background-upload" data-background-upload="" data-shared-background-upload>
  <div class="modalbody">
   <div class="field">
    <span>${studioT('Achtergrondbestand')}</span>
    <div class="background-file-choice">
     <label class="background-file-trigger">
      <span>${studioT('Bestand kiezen…')}</span>
      <input type="file" name="file" accept="${accept}" aria-label="${esc(studioT('Achtergrondbestand'))}" aria-describedby="background-upload-formats" required>
     </label>
     <span data-background-filename aria-live="polite">${studioT('Geen bestand gekozen')}</span>
    </div>
    <small id="background-upload-formats">${photo?'PNG / JPG, ':''}SVG, RGB565 (.rgb565 / .raw / .bin)</small>
   </div>
   ${backgroundPhotoFields({hidden:true})}
   ${backgroundByteOrderField({hidden:true})}
   <p role="alert" data-background-error></p>
  </div>
  <div class="modalfoot"><button class="primary" type="submit" disabled>${studioT('Opslaan in de achtergrondbibliotheek')}</button></div>
 </form>`;
}

function updateBackgroundDialogFile(form) {
 const file=form.elements.file.files[0];
 const extension=file?backgroundFileExtension(file):'';
 const photo=canImportBackgroundPhoto()&&['.png','.jpg','.jpeg'].includes(extension);
 const format=photo?'photo':Object.keys(backgroundFormats).find(key=>backgroundFormats[key].extension.test(extension));
 form.dataset.backgroundUpload=format||'';
 form.elements.fit.closest('label').hidden=!photo;
 form.elements.endian.closest('label').hidden=format!=='rgb565';
 form.querySelector('[data-background-image-preview]').hidden=true;
 form.querySelector('[data-background-filename]').textContent=file?.name||studioT('Geen bestand gekozen');
 form.querySelector('button[type=submit]').disabled=!format;
 form.querySelector('[data-background-error]').textContent=file&&!format?studioT('Kies een ondersteund achtergrondbestand.'):'';
 backgroundImageImports.delete(form);
}

document.addEventListener('change',event=>{
 const form=event.target.closest('[data-background-upload]');
 if(!form)return;
 const shared=form.hasAttribute('data-shared-background-upload');
 if(shared&&event.target===form.elements.file)updateBackgroundDialogFile(form);
 if(form.dataset.backgroundUpload==='photo'&&(!shared||event.target===form.elements.file||event.target===form.elements.fit))
  void previewBackgroundImage(form);
});

function backgroundConfigurationView() {
 const assets=state.backgroundAssets||[];
 return `<div class="configuration-section-heading"><div><h2>${studioT('Achtergronden')}</h2>
  <p>${studioT('Upload een achtergrond en kies die later in een hoofdscherm of knopscherm.')}</p></div></div>
  ${Object.entries(backgroundFormats).map(([format,{label}])=>{
   const saved=assets.filter(asset=>asset.target!=='image'&&asset.format===format);
   return `<section class="box configuration-card" data-background-format="${format}"><div class="configuration-card-body">
    <h3>${label}</h3>
    ${backgroundRequirements(format)}
    ${backgroundUploadForm(format,'main')}
    ${saved.length?backgroundCards(saved):`<p class="configuration-hint">${studioT('Nog geen ⟦1⟧-achtergronden.',{1:label})}</p>`}
   </div></section>`;
  }).join('')}
  ${backgroundImageImportSection('')}`;
}

function screenImageChoices(draft) {
 const assets=(state.backgroundAssets||[]).filter(asset=>asset.target==='image');
 const seen=new Set(assets.map(asset=>asset.data));
 const existing=[];
 const add=(name,svg)=>{
  if(seen.has(svg)||!BackgroundAssets.validSvg(svg))return;
  seen.add(svg);
  existing.push({id:'existing:'+existing.length,target:'image',format:'svg',name,data:svg});
 };
 for(const icon of IconLibrary.all())
  if(CustomIcons.idPattern.test(icon.id))add(icon.name,icon.svg);
 for(const screen of [...state.screens,draft.item,{name:studioT('Gedeelde onderdelen'),elements:state.globalElements||[]}])
  screen.elements?.forEach((element,index)=>{
   if(element.type==='image'&&!element.imageAssetId)add(screen.name+' · '+(index+1),element.svg);
  });
 for(const module of [...(state.modules||[]),...(draft.kind==='modules'?[draft.item]:[])])
  module.buttonLayouts?.forEach(layout=>layout?.objects?.forEach(element=>{
   if(element.type==='image')add(module.name,element.svg);
  }));
 return [...assets,...existing];
}

function openBackgroundPicker(target,selectImage) {
 if(!editor)return;
 const context={target,draft:editor,side:editor.moduleSide??0,selectImage};
 backgroundPickerContext=context;
 renderBackgroundPicker(context);
}

function renderBackgroundPicker(context,added) {
 const {target,draft}=context;
 const image=target==='image';
 const assets=image?screenImageChoices(draft):(state.backgroundAssets||[]).filter(asset=>asset.target===target);
 context.choices=new Map(assets.map(asset=>[asset.id,asset]));
 let dialog=$('#background-picker');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='background-picker';
  dialog.setAttribute('aria-labelledby','background-picker-title');
  document.body.append(dialog);
 }
 dialog.innerHTML=`<div class="modalhead"><div><h2 id="background-picker-title">${studioT(image?'SVG-afbeelding':'Achtergrondafbeelding')}</h2>
  ${image?'':`<p>${backgroundDimensions(target)}</p>`}</div>
  <button type="button" class="quiet" data-close-background aria-label="${esc(studioT('Venster sluiten'))}">✕</button></div>
  <div class="modalbody">
   <div data-image-library-choices>${assets.length?backgroundCards(assets,{choose:true}):
    `<p>${studioT(image?'Er staan nog geen SVG-afbeeldingen in de bibliotheek.':'Er zijn nog geen achtergronden voor dit schermformaat geüpload.')}</p>`}</div>
   ${image?`<details class="image-library-upload"><summary>${studioT('SVG-afbeelding uploaden')}</summary>
    ${backgroundUploadForm('svg',target,{fixed:true})}</details>`:''}
   <p role="status">${added?studioT('Toegevoegd aan de bibliotheek. Kies de afbeelding om die te gebruiken.'):''}</p>
   <p role="alert" data-background-choice-error></p>
  </div>
  ${image?'':`<div class="modalfoot"><button type="button" class="primary" data-open-background-upload>${studioT('Achtergrond uploaden')}</button></div>`}`;
 if(!dialog.open)dialog.showModal();
 if(added)dialog.querySelector(`[data-choose-background="${CSS.escape(added)}"]`)?.focus();
 else if(!image)dialog.querySelector('[data-open-background-upload]')?.focus();
}



function openBackgroundUpload(){
 const picker=$('#background-picker');
 const context=backgroundPickerContext;
 if(!picker?.open||!context||context.draft!==editor)return;
 let dialog=$('#background-upload-dialog');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='background-upload-dialog';
  dialog.setAttribute('aria-labelledby','background-upload-title');
  document.body.append(dialog);
 }
 dialog.innerHTML=`<div class="modalhead"><div><h2 id="background-upload-title">${studioT('Achtergrond uploaden')}</h2>
  <p>${backgroundDimensions(context.target)}</p></div>
  <button type="button" class="quiet" data-close-background-upload aria-label="${esc(studioT('Venster sluiten'))}">✕</button></div>
  ${backgroundDialogForm()}`;
 dialog.showModal();
 dialog.querySelector('input[type=file]').focus();
}

function assertBackgroundRoom(context){
 const {item}=context.draft;
 if(context.target==='main'){
  if(item.elements.filter(element=>!element.allScreens).length>=40)throw Error('Maximaal 40 onderdelen per hoofdscherm.');
 }
}

function backgroundRemoveButton(attributes){
 const label=esc(studioT('Achtergrond verwijderen'));
 return `<button type="button" class="screen-trash" ${attributes} title="${label}" aria-label="${label}">${studioTrashIcon()}</button>`;
}

/** Resolve both library backgrounds and embedded SVGs without changing the saved layout. */
function mainBackgroundAsset(screen){
 return BackgroundAssets.get(state,screen.backgroundId,'main')||
  (screen.background?{format:'svg',data:screen.background,name:studioT('Achtergrond')}:null);
}

/** Use a normal object row without assigning a movable layer index to the background. */
function backgroundObjectRow(asset,attributes,disabled=false){
 const name=studioT('Achtergrond');
 return `<button type="button" ${attributes} ${disabled?'disabled':''}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${screenAddGlyphs.background}</svg>
  <span>${name}</span><small>${asset.name===name?'':esc(asset.name)}</small><span aria-hidden="true">›</span>
 </button>`;
}

/** Render the replacement controls only for the selected background. */
function backgroundPropertyControls(asset,replace,back){
 return `<div class="object-heading"><h3>${studioT('Achtergrond')}</h3>${back}</div>
  <div class="free-background-asset">${backgroundImage(asset,'background-thumbnail')}<span>${esc(asset.name)}</span></div>
  <div class="row free-background-actions"><button type="button" ${replace}>${studioT('Achtergrond vervangen')}</button></div>`;
}

/** Keep the main background at the same level as text, values and images. */
function screenBackgroundProperties(screen){
 const asset=mainBackgroundAsset(screen);
 return asset?`<div class="screen-background-fields" data-screen-background-properties>
  ${backgroundPropertyControls(asset,'data-action="upload-background"',screenObjectsBack())}</div>`:screenObjectList(screen);
}

/** Expose the background as a separate selection on a freely arranged button. */
function freeButtonBackgroundProperties(module,side){
 const asset=BackgroundAssets.get(state,module.backgroundIds?.[side],'button');
 if(!asset)return '';
 const open=editor.buttonBackgroundOpen?.[side];
 const back=`<button type="button" class="objects-back" data-free-background-back>← ${studioT('Alle objecten')}</button>`;
 return `<div id="free-button-background-panel">${open?
  `<div class="screen-background-fields" data-button-background-properties>${backgroundPropertyControls(asset,'data-open-button-background',back)}</div>`:
  `<div class="object-list">${backgroundObjectRow(asset,'data-free-background')}</div>`}</div>`;
}

/** Remove only the background reference, retaining the original library asset. */
function removeScreenBackground(){
 delete editor.item.backgroundId;
 delete editor.item.background;
 editor.backgroundSelected=false;
 redrawEditorAt('.screen-add-menu > summary');
 return true;
}

/** Return to the object overview after adding, preserving the active background on replacement. */
function setBackground(context,asset){
 assertBackgroundRoom(context);
 const {item}=context.draft;
 let focus='[data-action="upload-background"]';
 let hasFreeLayout=false;
 if(context.target==='main'){
  item.backgroundId=asset.id;
  delete item.background;
  const replacing=Boolean(context.draft.backgroundSelected);
  setScreenSelection([]);
  context.draft.selectByTap=false;
  context.draft.backgroundSelected=replacing;
  focus=replacing?'[data-screen-background-properties] button[data-action="upload-background"]':'[data-action="screen-background"]';
 }else{
  if ((editor.moduleSide??0)!==context.side) return;
  (item.backgroundIds??=[null,null])[context.side]=asset.id;
  hasFreeLayout=Boolean(activeFreeButtonLayout(item,context.side));
  if(hasFreeLayout) {
   (editor.freeFields??=[-1,-1])[context.side]=-1;
   if(editor.freeMulti)editor.freeMulti[context.side]=null;
   editor.freeSelectByTap=false;
  }
  if(hasFreeLayout&&editor.placement?.defaultButton&&!editor.buttonBackgroundOpen?.[context.side]){
   editor.defaultTab='objects';
   focus='[data-default-section="objects"] [data-free-background]';
  }else focus=hasFreeLayout&&!editor.buttonBackgroundOpen?.[context.side]?'#free-button-background-panel [data-free-background]':'[data-open-button-background]';
 }
 $('#background-picker').close();
 redrawEditorAt(focus);
}

function removeButtonBackground(){
 const {item}=editor;
 const side=editor.moduleSide??0;
 if (!item.backgroundIds?.[side]) return false;
 const free=activeFreeButtonLayout(item,side);
 item.backgroundIds[side]=null;
 if(!item.backgroundIds.some(Boolean))delete item.backgroundIds;
 if(free) (editor.buttonBackgroundOpen??=[false,false])[side]=false;
 redrawEditorAt(free?'.screen-add-menu > summary':'[data-open-button-background]');
 return true;
}

function parsedLibrarySvg(input,max,error) {
 const svg=input.replace(/^\s*<\?xml\s[^?]*\?>\s*/i,'').trim();
 if(!BackgroundAssets.validSvg(svg,max))throw Error(error);
 const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
 const root=doc.documentElement;
 if(root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror'))throw Error(error);
 return {root,svg};
}

function normalizedBackgroundSvg(input,target){
 if(target==='image')return parsedLibrarySvg(input,BackgroundAssets.maxImageSvg,
  'Kies een zelfstandige SVG tot 40 kB, zonder scripts of externe afbeeldingen.').svg;
 const error='Kies een zelfstandige SVG tot 128 KiB, zonder scripts of externe afbeeldingen.';
 const {root}=parsedLibrarySvg(input,BackgroundAssets.maxSvg,error);
 const [width,height]=BackgroundAssets.sizes[target];
 const dimension=(key,fallback)=>{
  const value=root.getAttribute(key)?.trim();
  return /^\d*\.?\d+(?:px)?$/.test(value)?parseFloat(value):fallback;
 };
 const viewBox=root.hasAttribute('viewBox')?root.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number):
  [0,0,dimension('width',width),dimension('height',height)];
 if(viewBox.length!==4||!viewBox.every(Number.isFinite)||viewBox[2]<=0||viewBox[3]<=0)throw Error(error);
 for(const key of ['width','height','overflow'])root.style.removeProperty(key);
 for(const [key,value] of Object.entries({viewBox:viewBox.join(' '),width,height,overflow:'hidden',preserveAspectRatio:'xMidYMid slice'}))
  root.setAttribute(key,value);
 const normalized=new XMLSerializer().serializeToString(root);
 if(!BackgroundAssets.validSvg(normalized,BackgroundAssets.maxSvg))throw Error(error);
 return normalized;
}

// Import and save a validated background before offering it in the editor.
document.addEventListener('submit',async event=>{
 const form=event.target;
 if(!form.matches('[data-background-upload]'))return;
 event.preventDefault();
 const uploadDialog=form.closest('#background-upload-dialog');
 const picker=uploadDialog||form.closest('#background-picker')?backgroundPickerContext:null;
 const target=picker?.target||form.elements.target.value;
 const file=form.elements.file.files[0];
 if(!file)return;
 const format=form.dataset.backgroundUpload;
 if(!format)return;
 const error=form.querySelector('[data-background-error]');
 const button=form.querySelector('button[type=submit]');
 if(button.disabled)return;
 const libraryState=state;
 const locked=uploadDialog?[form.elements.file,form.elements.fit,form.elements.endian]:[];
 button.disabled=true;
 locked.forEach(field=>{field.disabled=true;});
 try{
  const image=target==='image';
  let data;
  if(format==='photo'){
   const converted=backgroundImageImports.get(form);
   if(converted?.file!==file||converted.target!==target||converted.fit!==form.elements.fit.value||!converted.data)return;
   data=converted.data;
  }else{
   if(!backgroundFormats[format].extension.test(file.name))throw Error(format==='svg'?'Kies een .svg-bestand.':'Kies een .rgb565-, .raw- of .bin-bestand.');
   const [width,height]=BackgroundAssets.sizes[target]||[];
   if(format==='svg'&&file.size>(image?BackgroundAssets.maxImageSvg:BackgroundAssets.maxSvg))
    throw Error(image?'Kies een zelfstandige SVG tot 40 kB, zonder scripts of externe afbeeldingen.':
     'Kies een zelfstandige SVG tot 128 KiB, zonder scripts of externe afbeeldingen.');
   if(format==='rgb565'&&file.size!==width*height*2)throw Error('Het RGB565-bestand past niet exact op dit scherm.');
   data=format==='svg'?normalizedBackgroundSvg(await file.text(),target):
    BackgroundAssets.raster(new Uint8Array(await file.arrayBuffer()),target,form.elements.endian.value==='little');
  }
  if(state!==libraryState||picker&&(picker!==backgroundPickerContext||picker.draft!==editor||!form.isConnected||uploadDialog&&!uploadDialog.open||!$('#background-picker')?.open))return;
  const asset={id:newStudioUuid(),name:file.name.replace(/\.[^.]+$/,'').trim().slice(0,80)||studioT(image?'SVG-afbeelding':'Achtergrond'),target,format:format==='photo'?'rgb565':format,data};
  const previousAssets=state.backgroundAssets;
  const assets=[...(previousAssets||[]),asset];
  if(assets.length>100)throw Error('De afbeeldingenbibliotheek heeft geen opslagruimte meer.');
  state.backgroundAssets=assets;
  persist();
  try{
   if(typeof panelSession==='undefined'||!panelSession)await queueSave({notifyError:false});
  }catch(error){
   if(state===libraryState&&state.backgroundAssets===assets){
    if(previousAssets===undefined)delete state.backgroundAssets;
    else state.backgroundAssets=previousAssets;
   }
   throw error;
  }
  if(state!==libraryState)return;
  if(picker&&picker===backgroundPickerContext&&picker.draft===editor&&$('#background-picker')?.open&&(!uploadDialog||uploadDialog.open)){
   uploadDialog?.close();
   renderBackgroundPicker(picker,asset.id);
  }else if(view==='configuration'&&configurationSection==='backgrounds'){
   render();
   [...document.querySelectorAll(`[data-background-upload="${format}"]`)]
    .find(candidate=>format==='photo'||candidate.elements.target.value===target)?.elements.file.focus();
  }
 }catch(e){error.textContent=studioError(e.message);}
 finally{
  locked.forEach(field=>{field.disabled=false;});
  button.disabled=false;
 }
});

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-choose-background],[data-close-background],[data-open-background-upload],[data-close-background-upload],[data-remove-background-asset],[data-open-button-background],[data-remove-button-background]');
 if(!button)return;
 if(button.hasAttribute('data-open-background-upload'))openBackgroundUpload();
 else if(button.hasAttribute('data-close-background-upload'))$('#background-upload-dialog').close();
 else if(button.hasAttribute('data-close-background'))$('#background-picker').close();
 else if(button.hasAttribute('data-open-button-background'))openBackgroundPicker('button');
 else if(button.hasAttribute('data-remove-button-background')&&editor?.kind==='modules'){
  removeButtonBackground();
 }else if(button.dataset.chooseBackground&&backgroundPickerContext?.draft===editor){
  const context=backgroundPickerContext,asset=context.choices.get(button.dataset.chooseBackground);
  if(!asset)return;
  try{
   if(context.target==='image'){
    $('#background-picker').close();
    if(context.selectImage) {
     if ((editor.moduleSide??0)===context.side) context.selectImage(asset);
     return;
    }
    const reference=asset.id.startsWith('existing:')?{svg:asset.data}:{imageAssetId:asset.id};
    addScreenElement({type:'image',...reference,x:10,y:20,width:45});
   }else setBackground(context,asset);
  }
  catch(error){$('[data-background-choice-error]').textContent=studioError(error.message);}
 }else if(button.dataset.removeBackgroundAsset){
  const id=button.dataset.removeBackgroundAsset;
  if(editorBackgroundReferences().has(id))return;
  state.backgroundAssets=state.backgroundAssets.filter(asset=>asset.id!==id);
  persist();
  render();
 }
});

function moduleBackgroundFields(module,side){
 return `<div class="row">
  <button type="button" data-open-button-background>${studioT('Achtergrondafbeelding')}</button>
 </div>`;
}

/** Protect artwork used only by the default of a page or template. */
function editorBackgroundReferences(){
 const owners=[...(state.pageTemplates||[]),...(state.panels||[]).flatMap(panel=>panel.pages)];
 return BackgroundAssets.references(state.screens,[...state.modules,...owners.map(item=>item.defaultButton).filter(Boolean)],state.globalElements);
}
