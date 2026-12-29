/** Both library editors share the same source choices and property controls. */
function artworkMenu(){
 return (catalog.homey===true||catalog.nativeHomeAssistant?screenAddButton('camera','Camera','data-action="add-artwork" data-value="camera"'):'')+
  screenAddButton('image','MQTT-afbeelding','data-action="add-artwork" data-value="mqtt"')+
  screenAddButton('image','Streammedia-afbeelding','data-action="add-artwork" data-value="auto"');
}

/** Include only explicit external brokers, or the native HA integration. */
function artworkBrokers(){
 return catalog.nativeHomeAssistant?[{brokerid:'home-assistant-mqtt',name:'Home Assistant'}]:
  (configuration?.brokers||[]).filter(b=>b.enabled&&!b.protected&&b.brokerid!=='homey');
}

const cameraChoices=new WeakMap();
/** Fetch only the controller's camera names and references for this workspace. */
async function loadCameras(){
 const owner=editor,workspace=state;
 const result=await editorDeviceChoices('camera');
 if(!result||editor!==owner||workspace!==state)return;
 const options=result.devices.flatMap(d=>d.cameras||[]).map(c=>[c.source,c.name]);
 cameraChoices.set(catalog.devices,options);
 return options;
}

/** Start with a visible, editable frame on the selected screen. */
async function addCamera(){
 const options=await loadCameras();
 if(!options)return;
 if(!options.length)return toast(studioT('Geen camera beschikbaar.'));
 if(typeof DesignAdvice!=='undefined')DesignAdvice.adding('camera');
 const object={type:'artwork',source:options[0][0],preference:'camera',fit:'fit',radius:0,pause:false,fallback:'hide'};
 if(editor.kind==='modules')return addFreeField('artwork',{...object,x:0,y:0,width:160,height:80});
 addScreenElement({...object,x:0,y:0,width:100,boxHeight:240,align:1});
}

/** Keep an unavailable selection intact when reopening the editor. */
function cameraField(source,select){
 const options=cameraChoices.get(catalog.devices);
 if(!options)queueMicrotask(async()=>{
  const picker=document.querySelector('select[data-art="source"]');
  if(!picker||picker.value!==source)return;
  const items=await loadCameras();
  if(!items||!picker.isConnected||picker.value!==source)return;
  const choices=items.map(([id,name])=>new Option(name,id,false,id===source));
  if(!items.some(([id])=>id===source))choices.unshift(new Option(studioT('Niet beschikbaar'),source,false,true));
  picker.replaceChildren(...choices);
 });
 return select('Camera','source',source,[...(options||[])]);
}

const artworkChoices=new WeakMap();
/** Offer the players known to the active controller. */
function artworkPlayers(){
 const devices=catalog.complete?catalog.devices:artworkChoices.get(catalog.devices)||catalog.devices;
 return [...DevicePages.mediaDevices(devices,catalog.nativeHomeAssistant),...(catalog.localMedia||[])];
}

/** Local Desktop discovery is independent of the controller catalogue. */
function localArtworkPlayers(){
 return Boolean(globalThis.window?.desktopStudio&&!catalog.nativeHomeAssistant&&catalog.homey===false);
}

let artworkDiscovery;
/** Share local discovery across property redraws without retaining results across editors. */
async function loadArtworkPlayers(owner){
 if(!localArtworkPlayers()){
  if(!catalog.deviceChoices||catalog.complete)return ensureEditorCatalogue();
  const next=await editorDeviceChoices('artwork');
  if(!next||editor!==owner)return false;
  artworkChoices.set(catalog.devices,next.devices);
  return true;
 }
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
 const ready=localArtworkPlayers()?catalog.localMedia:!catalog.selectiveLive||catalog.complete||artworkChoices.has(catalog.devices);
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
 if(typeof DesignAdvice!=='undefined')DesignAdvice.adding(mqtt?'mqttArtwork':'artwork');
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

// Only retain decoded thumbnails for the current editor. Never store them in the draft.
const liveArtwork={owner:null,frames:new Map(),timer:null,busy:false};
/** Convert the panel's bottom-up RGB565 columns into a browser thumbnail. */
function artworkThumbnail({width,height,pixels}){
 if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=160)||typeof pixels!=='string'||pixels.length>68268)return;
 const bytes=atob(pixels);
 if(bytes.length!==width*height*2)return;
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d'),image=ctx.createImageData(width,height);
 let offset=0;
 for(let x=0;x<width;x++)for(let y=height-1;y>=0;y--){
  const rgb=bytes.charCodeAt(offset++)*256+bytes.charCodeAt(offset++);
  const i=4*(y*width+x);
  image.data[i]=(rgb>>11)*255/31;
  image.data[i+1]=((rgb>>5)&63)*255/63;
  image.data[i+2]=(rgb&31)*255/31;
  image.data[i+3]=255;
 }
 ctx.putImageData(image,0,0);
 return canvas.toDataURL();
}
/** Batch redraws and refresh only mounted design canvases. */
function scheduleArtworkPreview(delay=0){
 if(liveArtwork.busy)return;
 clearTimeout(liveArtwork.timer);
 liveArtwork.timer=setTimeout(refreshArtworkPreview,delay);
}
/** Restore the player list when an existing object opens before the catalogue. */
async function restoreArtworkPlayers(owner){
 const local=window.desktopStudio&&!catalog.nativeHomeAssistant&&catalog.homey===false;
 if(local&&!catalog.localMedia){
  const devices=await window.desktopStudio.request('GET','/desktop/media-players');
  if(editor!==owner)return;
  catalog.localMedia=devices;
 }else if(!local&&catalog.selectiveLive&&!catalog.complete){
  if(!await loadArtworkPlayers(owner)||editor!==owner)return;
 }else return;
 const picker=document.querySelector('select[data-art="source"]');
 if(!picker||picker.value.includes('|camera.'))return;
 const players=artworkPlayers(),value=picker.value;
 const options=players.map(p=>new Option(p.name,p.status,false,p.status===value));
 if(!players.some(p=>p.status===value))options.unshift(new Option(studioT('Niet beschikbaar'),value,false,true));
 picker.replaceChildren(...options);
}

/** Compare a controller label with the Bonjour service name on older Homey versions. */
function localArtworkName(name){
 return String(name||'').trim().toLowerCase().replace(/^bluesound\s+/,'');
}

/** Accept only bounded JPEG data, never a controller-supplied URL. */
function cameraThumbnail(jpeg){
 if(typeof jpeg==='string'&&jpeg.length<=307200&&jpeg.length%4===0&&/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(jpeg))
  return 'data:image/jpeg;base64,'+jpeg;
}

/** Apply transient frames only to mounted editor objects, including after a redraw. */
function showArtworkFrame(node,frame){
 const url=frame.paused&&node.dataset.pause==='false'?null:frame.url;
 node.style.backgroundImage=url?'url('+url+')':'';
 node.setAttribute('aria-label',studioT(frame.camera?'Camera':'Streammedia-afbeelding')+(url&&frame.name?' · '+frame.name:''));
 node.firstElementChild.style.display=url?'none':'block';
}

/** Keep the page preview active even when the inspector has no selected object. */
function artworkPreviewOwner(){
 return editor||(typeof view!=='undefined'&&view==='config'&&typeof panelDesign!=='undefined'?panelDesign:null);
}

/** Refresh the active editor and the selected page, excluding library thumbnails. */
async function refreshArtworkPreview(){
 const owner=artworkPreviewOwner();
 const nodes=()=>[...document.querySelectorAll('#canvas [data-stream-art],[data-free-canvas] [data-stream-art],[data-compose-canvas] [data-camera-preview]')];
 const visible=owner?nodes():[];
 const frames=liveArtwork.frames;
 if(liveArtwork.owner!==owner||!visible.length)frames.clear();
 liveArtwork.owner=visible.length?owner:null;
 if(!visible.length)return;
 if(!studioVisible())return scheduleArtworkPreview(5000);
 const sources=new Set(visible.map(node=>node.dataset.streamArt));
 for(const id of frames.keys())if(!sources.has(id))frames.delete(id);
 for(const node of visible){
  const cached=frames.get(node.dataset.streamArt);
  if(cached?.camera&&cached.url&&!node.style.backgroundImage)showArtworkFrame(node,cached);
 }
 const due=id=>frames.get(id)?.next||0;
 let id;
 const now=Date.now();
 for(const candidate of sources)if(due(candidate)<=now&&(!id||due(candidate)<due(id)))id=candidate;
 if(!id)return scheduleArtworkPreview(Math.max(100,Math.min(...[...frames.values()].map(f=>f.next))-Date.now()));
 const [source,preference]=JSON.parse(id);
 const camera=preference==='camera',started=Date.now();
 const previous=frames.get(id);
 let result,thumbnail;
 liveArtwork.busy=true;
 try{
  if(!camera)await restoreArtworkPlayers(owner);
  if(owner!==artworkPreviewOwner()||!nodes().some(n=>n.dataset.streamArt===id)){
   liveArtwork.busy=false;
   return scheduleArtworkPreview();
  }
  const request={source,preference,key:previous?.key};
  if(!camera&&window.desktopStudio&&!catalog.nativeHomeAssistant){
   const device=catalog.devices?.find(d=>d.id===source.split('|')[0]);
   if(device?.driverId==='homey:app:com.bluesound:bluesound'){
    const name=localArtworkName(device.name);
    if(name&&catalog.devices.filter(d=>d.driverId===device.driverId&&localArtworkName(d.name)===name).length===1)
     request.localName=name;
   }
  }
  result=await api('POST','/studio/live/artwork',request);
  if(camera)thumbnail=cameraThumbnail(result?.jpeg);
  else if(result?.pixels)thumbnail=artworkThumbnail(result);
 }catch{result=null;}
 finally{liveArtwork.busy=false;}
 if(owner===artworkPreviewOwner()&&nodes().some(n=>n.dataset.streamArt===id)){
  const keep=result?.retry||result?.paused||previous?.key&&previous.key===result?.key;
  const next=camera&&result?.key?Math.max(started+500,Date.now()):Date.now()+(result?.retry?1000:camera?3000:8000);
  const frame={camera,next,url:keep?previous?.url:thumbnail,key:keep?previous?.key:thumbnail?result.key:null,
   paused:!!result?.paused};
  if(camera)frame.name=cameraChoices.get(catalog.devices)?.find(([ref])=>ref===source)?.[1]||catalog.devices?.find(d=>d.id===source.split('|')[0])?.name;
  else frame.name=keep?previous?.name:thumbnail&&artworkPlayers().find(p=>p.status===source)?.name;
  frames.set(id,frame);
  for(const node of nodes())if(node.dataset.streamArt===id)showArtworkFrame(node,frame);
 }
 scheduleArtworkPreview();
}

/** Keep camera bytes out of generated markup and non-editor previews. */
function artworkPreview(object){
 const camera=object.preference==='camera',mqtt=camera||object.preference==='mqtt';
 const label=studioT(camera?'Camera':mqtt?'MQTT-afbeelding':'Streammedia-afbeelding');
 const placeholder=`<svg role="img" aria-label="${esc(label)}" viewBox="0 0 64 64" style="display:block;width:100%;height:100%;background:#163749;border-radius:${Number(object.radius)||0}px;pointer-events:none">
  <g stroke="#86ded9" stroke-width="2.5" stroke-linecap="round" fill="none">
  ${mqtt?'<rect x="13" y="10" width="38" height="29" rx="4"/><circle cx="23" cy="19" r="3"/><path d="M14 34l9-8 7 6 9-12 11 13"/>':'<path d="M25 35V15l20-5v20M25 21l20-5"/><ellipse cx="20" cy="35" rx="5" ry="4"/><ellipse cx="40" cy="30" rx="5" ry="4"/>'}
  </g><text x="32" y="54" text-anchor="middle" fill="white" font-size="10">${camera?'CAM':mqtt?'MQTT':'♫'}</text></svg>`;
 if(object.preference==='mqtt'||!(camera?artworkPreviewOwner():editor)||!object.source)return placeholder;
 const id=JSON.stringify([object.source,object.preference||'auto']);
 const frame=!camera&&liveArtwork.owner===editor&&liveArtwork.frames.get(id);
 const url=frame&&(!frame.paused||object.pause!==false)&&frame.url;
 scheduleArtworkPreview();
 return `<span role="img" aria-label="${esc(label+(url&&frame.name?' · '+frame.name:''))}" data-stream-art="${esc(id)}"${camera?' data-camera-preview':''} data-pause="${object.pause!==false}" style="display:block;width:100%;height:100%;pointer-events:none;overflow:hidden;border-radius:${Number(object.radius)||0}px;background:center/${object.fit==='fill'?'cover':'contain'} no-repeat ${url?'url('+url+')':''}"><span style="display:${url?'none':'block'};width:100%;height:100%">${placeholder}</span></span>`;
}

/** Use canvas handles for stream artwork and keep the MQTT position controls. */
function artworkFields(object,button){
 const item=DevicePages.artworkTarget(object,button?1:0,DisplayModel);
 const camera=item.preference==='camera',mqtt=camera||item.preference==='mqtt',config=!camera&&mqtt?MqttModel.decode(item.source):null;
 const field=(title,body)=>`<label class="field"><span>${studioT(title)}</span>${body}</label>`;
 const select=(title,key,value,choices)=>{
  if(!choices.some(([id])=>id===String(value)))choices.unshift([String(value),studioT('Niet beschikbaar')]);
  return field(title,`<select data-art="${key}">${choices.map(([id,text])=>`<option value="${esc(id)}" ${id===String(value)?'selected':''}>${esc(['broker','source'].includes(key)?text:studioT(text))}</option>`).join('')}</select>`);
 };
 const number=(title,key,max,min=0)=>field(title,`<input type="number" step="1" required min="${min}" max="${max}" data-art="${key}" value="${item[key]}">`);
 const w=button?160:320,h=button?80:240;
 const source=camera?cameraField(item.source,select):mqtt?
  select('MQTT-server','broker',config.broker,artworkBrokers().map(b=>[b.brokerid,b.name||b.brokerid]))+
  field('Exact MQTT-topic',`<input data-art="topic" required maxlength="500" pattern="[^+#]+" placeholder="home/weather/image" value="${esc(config.topic)}">`):
  artworkPlayerField(item.source,select,field)+
  select('Voorkeur','preference',item.preference,[['auto','Automatisch'],['cover','Albumhoes'],['station','Zenderlogo']])+
  select('Pauze','pause',item.pause,[['true','Behouden'],['false','Verbergen']])+
  select('Geen afbeelding','fallback',item.fallback,[['hide','Verbergen'],['music','Muziekicoon']]);
 const square=`<label><input type="checkbox" data-art-square ${item.width===item.height?'checked':''}> ${studioT('Vierkant')}</label>`;
 const position=mqtt?`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${number('X','x',w-8)+number('Y','y',h-8)+number('Breedte','width',w,8)+number('Hoogte','height',h,8)}</div>${square}`:'';
 const style=select('Weergave','fit',item.fit,[['fit','Passend'],['fill','Vullend']])+number('Hoekafronding','radius',h/2)+(mqtt?'':square);
 const title=camera?'Camera':mqtt?'MQTT-afbeelding':'Streammedia-afbeelding';
 if((!button&&editor.inlineScreen)||(button&&editor.inlineKey))return screenPropertyTabs(object,[
  ['content','Eigenschappen',[['image',title,source]]],
  ['style','Opmaak',[['appearance','Weergave',style]]],
  ...(position?[['position','Positie',[['position','Positie',position]]]]:[])
 ]);
 return screenEditorSections('artwork',[['image',title,source+position+style]]);
}

/** Synchronise pixel fields after dragging a selected image. */
function syncArtworkGeometry(object,button){
 const box=DevicePages.artworkTarget(object,button?1:0,DisplayModel);
 if(['mqtt','camera'].includes(object.preference))for(const key of ['x','y','width','height']){
  const input=$('[data-art="'+key+'"]');
  if(input&&input!==document.activeElement)input.value=box[key];
 }
 const square=$('[data-art-square]');
 if(square&&box.width!==box.height)square.checked=false;
}

/** Update only the selected object and keep keyboard focus in the property grid. */
document.addEventListener('input',event=>{
 const input=event.target;
 if(!editor||!input.matches(':is(#modal,.compose-inline) :is([data-art],[data-art-square])'))return;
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
 }else if(key==='radius'){
  if(!input.validity.valid)return;
  object.radius=Number(value);
 }else{
  if(!input.validity.valid)return;
  const box=DevicePages.artworkTarget(object,button?1:0,DisplayModel);
  if(key)box[key]=Number(value);
  if($('[data-art-square]').checked&&(!key||key==='height'||key==='width')){
   if(key==='height')box.width=box.height;
   else box.height=box.width;
  }
  const {width,height}=box;
  const x=Math.min(box.x,Math.max(0,(button?160:320)-width));
  const y=Math.min(box.y,Math.max(0,(button?80:240)-height));
  if(key==='x'&&box.x!==x||key==='y'&&box.y!==y){
   input.value=key==='x'?x:y;
  }
  Object.assign(object,button?{x,y,width,height}:{x:x/3.2,y:y/2.4,width:width/3.2,boxHeight:height});
  syncArtworkGeometry(object,button);
 }
 if(button){
  refreshFreeField($('[data-free-field="'+index+'"]'),object);
  refreshButtonLayoutPreview();
 }else{
  const node=$('#canvas [data-element="'+index+'"]');
  if(node)updateScreenResizePreview(node,object,index);
 }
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
