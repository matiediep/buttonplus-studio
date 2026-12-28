const sheetMqttDrafts=new WeakMap();
const mqttPreviewValues = new Map();

function mqttDefault(action=false) {
 const broker=configuration.brokers.find(b=>b.enabled&&!b.protected)||configuration.brokers.find(b=>b.enabled);
 return {broker:broker?.brokerid||'',topic:'',...(action?{payload:'',event:'click'}:{type:'number',format:'plain',path:''})};
}
function mqttCapability(source) {
 const config=MqttModel.decode(source);
 return config?{id:'mqtt-value',type:config.type,value:mqttPreviewValues.get(source)?.value??null}:null;
}
function mqttEditorValue(target) {
 const gesture=ButtonFaces.actionGesture(target);
 if(gesture)return ButtonFaces.action(buttonActionDraft(),buttonActionSide(),gesture);
 return mqttValueObject(target)?.source;
}

function mqttValueObject(target) {
 if(target.startsWith('status-'))return statusDraft(target);
 if (target==='screen') return editor.item.elements[selected];
 if (target.startsWith('free-value-')) return freeMeasurement(Number(target.slice('free-value-'.length)));
 return ButtonFaces.measurement(editor.item,editor.moduleSide??0);
}
function setMqttEditorValue(target,value) {
 const gesture=ButtonFaces.actionGesture(target);
 if(gesture?studioActionLocked(mqttEditorValue(target)):studioSourceLocked(mqttEditorValue(target)))return false;
 if(gesture)ButtonFaces.setAction(buttonActionDraft(true),buttonActionSide(),value,gesture);
 else {
  const field=mqttValueObject(target);
  if(!target.startsWith('status-')&&!field.source&&value)field.textFit??=DisplayModel.defaultTextFit(MqttModel.decode(value)?.type);
  field.source=value;
 }
 return true;
}
// Use the same broker eligibility for new and existing fields.
function mqttValueBroker(target) {
 return configuration?.brokers?.find(b=>b.enabled &&
  (target.startsWith('free-value-') || !b.protected && b.brokerid!=='homey'));
}
// Render source controls for the selected value.
function studioValueSourceEditor(kind,source) {
 const locked=studioLockedSourceField(source);
 if(locked)return locked;
 const target=kind==='screen-value'?'screen':kind==='module-value'?'module':kind;
 const mqtt=MqttModel.isMqtt(source);
 const origin=studioSourceBadges(source);
 const canChooseMqtt=mqttValueBroker(target);
 const choice=canChooseMqtt?`<label class="field"><span>${studioT('Bron')}</span><select data-mqtt-source-kind="${target}">${actionOption('homey',studioT('Apparaatwaarden'),mqtt?'mqtt':'homey')}${actionOption('mqtt','MQTT',mqtt?'mqtt':'homey')}</select></label>`:'';
 // Keep an existing MQTT binding repairable if its server is removed or disabled.
 return (mqtt&&canChooseMqtt?'':origin)+choice+(mqtt?mqttFields(target,source)+(!canChooseMqtt?`<button type="button" class="small" data-mqtt-use-homey="${target}">${studioT('Apparaatwaarde kiezen')}</button>`:''):deviceChoiceField(kind,source,studioT('Gegevensbron')));
}
let valueSourceEditor=studioValueSourceEditor;
function mqttFields(target,encoded) {
 const gesture=ButtonFaces.actionGesture(target),action=Boolean(gesture),config=MqttModel.decode(encoded)||mqttDefault(action);
 const brokers=configuration.brokers.filter(b=>b.enabled);
 const textField=(key,title,placeholder='',max=500)=>`<label class="field"><span>${studioT(title)}</span><input data-mqtt-target="${target}" data-mqtt-field="${key}" value="${esc(config[key])}" placeholder="${esc(placeholder)}" maxlength="${max}" autocomplete="off" spellcheck="false"></label>`;
 const selectField=(key,title,choices)=>`<label class="field"><span>${studioT(title)}</span><select data-mqtt-target="${target}" data-mqtt-field="${key}">${choices.map(([id,title])=>actionOption(id,studioT(title),config[key])).join('')}</select></label>`;
 const missing=!brokers.some(b=>b.brokerid===config.broker);
 const format=config.format|| (config.path?'json':'plain');
 config.format=format;
 const preview=mqttPreviewValues.get(encoded);
 return `<div class="mqtt-fields">
  <label class="field"><span>${studioT('MQTT-server')}</span><select data-mqtt-target="${target}" data-mqtt-field="broker" ${brokers.length?'':'disabled'}>
   ${missing?actionOption(config.broker,config.broker?studioT('Server niet beschikbaar'):studioT('Kies een MQTT-server.'),config.broker):''}${brokers.map(b=>actionOption(b.brokerid,b.brokerid,config.broker)).join('')}
  </select></label>
  ${brokers.length?'':`<p class="configuration-hint">${studioT('Voeg eerst een ingeschakelde server toe bij Configuratie → MQTT.')}</p>`}
  ${textField('topic','Topic','studio/demo/temperature')}
  ${action?(gesture==='click'&&editor?.kind!=='screens'&&config.event==='longpress'?selectField('event','Versturen bij',[['click','Klikken'],['longpress','Lang indrukken']]):'')+textField('payload','Berichtinhoud','ON',2000)+`<p class="configuration-hint">${studioT('De knop verstuurt één bericht. Een aan/uit-status wordt niet automatisch teruggelezen.')}</p>`:
   selectField('type','Waarde ontvangen als',[['number','Getal'],['text','Tekst']])+selectField('format','Berichtformaat',[['plain','Losse waarde'],['json','JSON-bericht']]) +
   (format==='json'?textField('path','JSON-veld','sensor.temperature',200):'')}
  <button type="button" class="small" data-mqtt-check="${target}" ${missing||MqttModel.check(config,action)?'disabled':''}>${studioT(action?'Bericht testen':'Waarde controleren')}</button>
  <p class="configuration-hint mqtt-result" role="status">${preview?.error?esc(studioError(preview.error)):preview?.at?esc(studioT('Laatst ontvangen: ⟦0⟧',{0:String(preview.value)})):studioT(action?'Testen verstuurt het bericht direct.':'Controleer het topic om een ontvangen waarde in het voorbeeld te zien.')}</p>
 </div>`;
}
document.addEventListener('change',event=>{
 const input=event.target;
 const target=input.dataset.mqttSourceKind;
 if(!editor&&target!=='status-sheet'&&input.dataset.mqttTarget!=='status-sheet')return;
 if(target){
  const draftKey=mqttValueObject(target);
  const drafts=target==='status-sheet'?sheetMqttDrafts:(editor.mqttDrafts??=new WeakMap());
  if(!drafts.has(draftKey))drafts.set(draftKey,{});
  const draft=drafts.get(draftKey);
  const previous=mqttEditorValue(target);
  draft[MqttModel.isMqtt(previous)?'mqtt':'homey']=previous;
  if(!setMqttEditorValue(target,input.value==='mqtt'?draft.mqtt||MqttModel.encode(mqttDefault()):draft.homey||''))return;
  if(target.startsWith('status-'))return refreshStatus(target);
  if(target==='screen')editor.item.elements[selected].valueFormat='raw';
  redrawEditorAt(`[data-mqtt-source-kind="${target}"]`);
 }else if(input.dataset.mqttField){
  updateMqttInput(input);
  if(input.dataset.mqttTarget.startsWith('status-'))return refreshStatus(input.dataset.mqttTarget,input.tagName==='SELECT');
  if(input.tagName==='SELECT')redrawEditorAt(`[data-mqtt-target="${input.dataset.mqttTarget}"][data-mqtt-field="${input.dataset.mqttField}"]`);
 }
});
function updateMqttInput(input) {
 const target=input.dataset.mqttTarget;
 const action=Boolean(ButtonFaces.actionGesture(target));
 const config=MqttModel.decode(mqttEditorValue(target))||mqttDefault(action);
 config[input.dataset.mqttField]=input.value;
 if(input.dataset.mqttField==='format'&&input.value==='plain')config.path='';
 if(!setMqttEditorValue(target,MqttModel.encode(config)))return;
 const check=$(`[data-mqtt-check="${target}"]`);
 if(check)check.disabled=!!MqttModel.check(config,action)||!configuration.brokers.some(b=>b.enabled&&b.brokerid===config.broker);
 const status=input.closest('.mqtt-fields')?.querySelector('.mqtt-result');
 if(status)status.textContent=studioT(action?'Testen verstuurt het bericht direct.':'Controleer het topic om een ontvangen waarde in het voorbeeld te zien.');
 if(target.startsWith('status-'))return;
 if(target==='screen'){
  const preview=$(`[data-element="${selected}"]`);if(preview)preview.outerHTML=elementHTML(editor.item.elements[selected],selected);
 }else{
  refreshButtonLayoutPreview();
 }
}
document.addEventListener('input',event=>{
 if((editor||event.target.dataset.mqttTarget==='status-sheet')&&event.target.dataset.mqttField)updateMqttInput(event.target);
});
document.addEventListener('click',async event=>{
 const homeyButton=event.target.closest('[data-mqtt-use-homey]');
 if(homeyButton&&(editor||homeyButton.dataset.mqttUseHomey==='status-sheet')){
  setMqttEditorValue(homeyButton.dataset.mqttUseHomey,'');
  const target=homeyButton.dataset.mqttUseHomey;
  if(target.startsWith('status-'))return refreshStatus(target);
  redrawEditorAt(`[data-device-picker="${target==='screen'?'screen-value':target==='module'?'module-value':target}"]`);
  return;
 }
 const button=event.target.closest('[data-mqtt-check]');
 if(!button||button.disabled||!editor&&button.dataset.mqttCheck!=='status-sheet')return;
 const target=button.dataset.mqttCheck,encoded=mqttEditorValue(target),draft=editor;
 const action=Boolean(ButtonFaces.actionGesture(target));
 button.disabled=true;
 const status=button.parentElement.querySelector('.mqtt-result');
 status.textContent=studioT('Controleren…');
 try{
  const result=await api('POST',action?'/studio/preview/action':'/studio/mqtt/preview',action?{action:encoded}:{source:encoded});
  if(editor!==draft||mqttEditorValue(target)!==encoded)return;
  if(action){status.textContent=studioT('MQTT-bericht verstuurd.');return;}
  mqttPreviewValues.set(encoded,result);
  if(!result.at&&!result.error)result.error=result.connected?'Nog geen bericht ontvangen. Controleer het topic of verstuur een nieuwe waarde.':'MQTT is niet verbonden.';
  if(target.startsWith('status-'))return refreshStatus(target);
  redrawEditorAt(`[data-mqtt-check="${target}"]`);
 }catch(error){if(button.isConnected)status.textContent=error.message;}
 finally{if(button.isConnected)button.disabled=false;}
});
