/** Both library editors share the same source choices and property controls. */
function artworkMenu(){
 return screenAddButton('image','MQTT-afbeelding','data-action="add-artwork" data-value="mqtt"')+
  screenAddButton('image','Media-afbeelding','data-action="add-artwork" data-value="auto"');
}

/** Include only explicit external brokers, or the native HA integration. */
function artworkBrokers(){
 return catalog.nativeHomeAssistant?[{brokerid:'home-assistant-mqtt',name:'Home Assistant'}]:
  (configuration?.brokers||[]).filter(b=>b.enabled&&!b.protected&&b.brokerid!=='homey');
}

/** Offer the players known to the active controller. */
function artworkPlayers(){
 return [...DevicePages.mediaDevices(catalog.devices,catalog.nativeHomeAssistant),...(catalog.localMedia||[])];
}

/** Local Desktop discovery is independent of the controller catalogue. */
function localArtworkPlayers(){
 return Boolean(globalThis.window?.desktopStudio&&!catalog.nativeHomeAssistant&&catalog.homey===false);
}

let artworkDiscovery;
/** Share local discovery across property redraws without retaining results across editors. */
async function loadArtworkPlayers(owner){
 if(!localArtworkPlayers())return ensureEditorCatalogue();
 if(catalog.localMedia)return true;
 if(artworkDiscovery?.owner!==owner||artworkDiscovery.state!==state){
  const request=window.desktopStudio.request('GET','/desktop/media-players');
  artworkDiscovery={owner,state,request};
 }
 const pending=artworkDiscovery;
 try{
  const players=await pending.request;
  if(editor!==owner||state!==pending.state||!Array.isArray(players))return false;
  catalog.localMedia=players;
  return true;
 }finally{
  if(artworkDiscovery===pending)artworkDiscovery=null;
 }
}

/** Populate the mounted field only, preserving its binding through loading and retries. */
async function fillArtworkPlayer(picker){
 const owner=editor,workspace=state,retry=picker.closest('label').nextElementSibling;
 retry.hidden=true;
 picker.setAttribute('aria-busy','true');
 picker.options[0].text=studioT('Mediaspelers laden…');
 let loaded=false;
 try{loaded=await loadArtworkPlayers(owner);}catch{/* Local discovery can fail independently of Homey. */}
 if(!picker.isConnected||editor!==owner||state!==workspace)return;
 picker.removeAttribute('aria-busy');
 if(!loaded){
  picker.options[0].text=studioT('Mediaspelers laden mislukt');
  retry.hidden=false;
  retry.onclick=()=>fillArtworkPlayer(picker);
  return;
 }
 const source=picker.value,players=artworkPlayers();
 const options=players.map(p=>new Option(p.name,p.status,false,p.status===source));
 if(!players.some(p=>p.status===source))options.unshift(new Option(studioT('Niet beschikbaar'),source,false,true));
 picker.replaceChildren(...options);
 picker.disabled=false;
 retry.remove();
}

/** Request players when properties open, even if the image preview is hidden or paused. */
function artworkPlayerField(source,select,field){
 const ready=localArtworkPlayers()?catalog.localMedia:!catalog.selectiveLive||catalog.complete;
 if(ready)return select('Mediaspeler','source',source,artworkPlayers().map(p=>[p.status,p.name]));
 queueMicrotask(()=>{
  for(const picker of document.querySelectorAll('select[data-art-loading]')){
   picker.removeAttribute('data-art-loading');
   void fillArtworkPlayer(picker);
  }
 });
 return field('Mediaspeler',`<select data-art="source" disabled data-art-loading><option selected value="${esc(source)}">${esc(studioT('Mediaspelers laden…'))}</option></select>`)+
  `<button type="button" hidden>${esc(studioT('Opnieuw proberen'))}</button>`;
}

/** Persist the binding only. No live payload enters the editor. */
function artworkSource(broker,topic){
 return MqttModel.encode({broker,topic,type:'text',format:'plain',path:''});
}

/** Insert into the current design, without selecting a panel or physical slot. */
function addArtwork(preference){
 const mqtt=preference==='mqtt';
 const source=mqtt?artworkSource(artworkBrokers()[0]?.brokerid||'',''):artworkPlayers()[0]?.status;
 if(!source||mqtt&&!artworkBrokers().length)return toast(studioT(mqtt?'Kies een MQTT-server.':'Geen mediaspeler beschikbaar.'));
 const object={type:'artwork',source,preference,fit:'fit',radius:0,pause:!mqtt,fallback:'hide'};
 if(editor.kind==='modules')return addFreeField('artwork',{...object,x:60,y:20,width:40,height:40});
 addScreenElement({...object,x:37.5,y:100/3,width:25,boxHeight:80,align:1});
}

/** Offset duplicates within the button so both copies can be selected. */
function duplicateButtonArtwork(index){
 const copy=structuredClone(freeMeasurement(index));
 if(copy?.type!=='artwork')return;
 copy.x=Math.min(160-copy.width,copy.x+8);
 copy.y=Math.min(80-copy.height,copy.y+8);
 addFreeField('artwork',copy);
}

/** Preview a binding with a placeholder even when the publisher is offline. */
function artworkPreview(object){
 const mqtt=object.preference==='mqtt';
 const label=studioT(mqtt?'MQTT-afbeelding':'Media-afbeelding');
 return `<svg role="img" aria-label="${esc(label)}" viewBox="0 0 64 64" style="display:block;width:100%;height:100%;background:#163749;border-radius:${Number(object.radius)||0}px;pointer-events:none">
  <g stroke="#86ded9" stroke-width="2.5" stroke-linecap="round" fill="none">
  ${mqtt?'<rect x="13" y="10" width="38" height="29" rx="4"/><circle cx="23" cy="19" r="3"/><path d="M14 34l9-8 7 6 9-12 11 13"/>':'<path d="M25 35V15l20-5v20M25 21l20-5"/><ellipse cx="20" cy="35" rx="5" ry="4"/><ellipse cx="40" cy="30" rx="5" ry="4"/>'}
  </g><text x="32" y="54" text-anchor="middle" fill="white" font-size="10">${mqtt?'MQTT':'♫'}</text></svg>`;
}

/** Show pixel dimensions for both the percentage-based canvas and the button canvas. */
function artworkFields(object,button){
 const item=DevicePages.artworkTarget(object,button?1:0,DisplayModel);
 const mqtt=item.preference==='mqtt',config=mqtt?MqttModel.decode(item.source):null;
 const field=(title,body)=>`<label class="field"><span>${studioT(title)}</span>${body}</label>`;
 const select=(title,key,value,choices)=>{
  if(!choices.some(([id])=>id===String(value)))choices.unshift([String(value),studioT('Niet beschikbaar')]);
  return field(title,`<select data-art="${key}">${choices.map(([id,text])=>`<option value="${esc(id)}" ${id===String(value)?'selected':''}>${esc(['broker','source'].includes(key)?text:studioT(text))}</option>`).join('')}</select>`);
 };
 const number=(title,key,max,min=0)=>field(title,`<input type="number" step="1" required min="${min}" max="${max}" data-art="${key}" value="${item[key]}">`);
 const w=button?160:320,h=button?80:240;
 const source=mqtt?
  select('MQTT-server','broker',config.broker,artworkBrokers().map(b=>[b.brokerid,b.name||b.brokerid]))+
  field('Exact MQTT-topic',`<input data-art="topic" required maxlength="500" pattern="[^+#]+" placeholder="home/weather/image" value="${esc(config.topic)}">`):
  artworkPlayerField(item.source,select,field)+
  select('Voorkeur','preference',item.preference,[['auto','Automatisch'],['cover','Albumhoes'],['station','Zenderlogo']])+
  select('Pauze','pause',item.pause,[['true','Behouden'],['false','Verbergen']])+
  select('Geen afbeelding','fallback',item.fallback,[['hide','Verbergen'],['music','Muziekicoon']]);
 return screenEditorSections('artwork',[['image',mqtt?'MQTT-afbeelding':'Media-afbeelding',source+
  `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${number('X','x',w-8)+number('Y','y',h-8)+number('Breedte','width',w,8)+number('Hoogte','height',h,8)}</div>
  <label><input type="checkbox" data-art-square ${item.width===item.height?'checked':''}> ${studioT('Vierkant')}</label>`+
  select('Weergave','fit',item.fit,[['fit','Passend'],['fill','Vullend']])+number('Hoekafronding','radius',h/2)]]);
}

/** Synchronise pixel fields after dragging a selected image. */
function syncArtworkGeometry(object,button){
 const box=DevicePages.artworkTarget(object,button?1:0,DisplayModel);
 for(const key of ['x','y','width','height','radius']){
  const input=$('[data-art="'+key+'"]');
  if(input&&input!==document.activeElement)input.value=box[key];
 }
 const square=$('[data-art-square]');
 if(square&&box.width!==box.height)square.checked=false;
}

/** Update only the selected object and keep keyboard focus in the property grid. */
document.addEventListener('input',event=>{
 const input=event.target;
 if(!editor||!input.matches('#modal [data-art],#modal [data-art-square]'))return;
 const button=editor.kind==='modules',index=button?editor.freeFields[editor.moduleSide??0]:selected;
 const object=button?freeMeasurement(index):editor.item.elements[index];
 if(object?.type!=='artwork')return;
 const key=input.dataset.art,value=input.value;
 if(key==='topic'||key==='broker'){
  const config=MqttModel.decode(object.source);
  config[key]=value;
  object.source=artworkSource(config.broker,config.topic);
  return;
 }else if(['source','preference','fit','fallback','pause'].includes(key)){
  object[key]=key==='pause'?value==='true':value;
  return;
 }else{
  if(!input.validity.valid)return;
  const box=DevicePages.artworkTarget(object,button?1:0,DisplayModel);
  if(key)box[key]=Number(value);
  if($('[data-art-square]').checked&&(!key||key==='height'||key==='width')){
   if(key==='height')box.width=box.height;
   else box.height=box.width;
  }
  const {width,height,radius}=box;
  const x=Math.min(box.x,Math.max(0,(button?160:320)-width));
  const y=Math.min(box.y,Math.max(0,(button?80:240)-height));
  if(key==='x'&&box.x!==x||key==='y'&&box.y!==y){
   input.value=key==='x'?x:y;
  }
  Object.assign(object,button?{x,y,width,height}:{x:x/3.2,y:y/2.4,width:width/3.2,boxHeight:height});
  object.radius=radius;
  syncArtworkGeometry(object,button);
 }
 if(button){
  refreshFreeField($('[data-free-field="'+index+'"]'),object);
  refreshButtonLayoutPreview();
 }else updateScreenResizePreview($('#modal [data-element="'+index+'"]'),object,index);
});

/** Check all images, including those outside the current selection. */
function artworkError(item,kind){
 const button=kind==='modules';
 const objects=button?(item.buttonLayouts||[]).flatMap(layout=>layout?.type===5?layout.objects:[]):item.elements;
 for(const object of objects||[]){
  if(object.type!=='artwork')continue;
  if(object.preference==='mqtt'){
   const error=MqttModel.check(MqttModel.decode(object.source));
   if(error)return error;
  }
  if(!DevicePages.validMediaImage(DevicePages.artworkTarget(object,button?1:0,DisplayModel),1))return 'Controleer de bron, positie en afmetingen.';
 }
}
