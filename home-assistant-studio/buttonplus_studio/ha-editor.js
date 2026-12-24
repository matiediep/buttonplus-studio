'use strict';
{
 const broker='ha-api';
 const regularMqttFields=mqttFields;
 const baseRender=render;
 const baseTranslate=studioT;
 studioT=(message,values)=>baseTranslate(message==='Send MQTT message'?'Home Assistant / MQTT':message,values);
 const verbNames={toggle:'Aan/uit',turn_on:'Aanzetten',turn_off:'Uitzetten',activate:'Run or press'};
 const haSource=(topic='',type='text')=>MqttModel.encode({broker,topic,type,format:'plain',path:''});
 const haAction=(topic='',payload='toggle')=>MqttModel.encode({broker,topic,payload,event:'click'});
 let entities=[];
 let connection={connected:false};
 let loaded=false;
 let loading, checking;
 controllerConnections.homey.details=()=>({
  connected:connection.homeyConnected===true,
  configured:connection.homeyConfigured===true,
  description:'Maak een code in Button+ Studio voor Homey en voer die in bij Configuratie → Koppelingen → Homey in Studio Desktop.',
 });
 controllerConnections['home-assistant'].details=()=>({
  connected:connection.connected===true,
  configured:connection.configured===true,
  description:connection.managed?'Deze Studio gebruikt de entiteiten van je Home Assistant-integratie.':
   'Gebruik het adres van Home Assistant en een langlevend toegangstoken.',
  actions:`<button type="button" class="primary" data-ha-connect>${esc(studioT(connection.managed?'Status controleren':'Verbinden met Home Assistant…'))}</button>`,
 });

 async function checkHomeAssistant() {
  if(checking)return checking;
  checking=(async()=>{
   try{
    connection=await api('GET','/ha/status');
   }catch(error){
    connection={...connection,connected:false,homeyConnected:false};
    throw error;
   }
  })().finally(()=>{checking=null;});
  return checking;
 }

 async function loadHomeAssistant() {
  if(loading)return loading;
  loading=(async()=>{
   await checkHomeAssistant();
   entities=connection.connected?await api('GET','/ha/entities'):[];
   loaded=true;
  })().finally(()=>{loading=null;});
  return loading;
 }

 async function refreshConnectionStatus(loadEntities=false) {
  const homey=controllerConnections.homey.details();
  const assistant=controllerConnections['home-assistant'].details();
  try{
   if(loadEntities)await loadHomeAssistant();
   else await checkHomeAssistant();
  }finally{
   updateControllerConnection('homey',homey);
   updateControllerConnection('home-assistant',assistant);
  }
 }

 render=function() {
  baseRender();
  for(const button of document.querySelectorAll('[data-action="desktop-usb-open"],[data-desktop-usb-mode]'))button.hidden=true;
  if(!loaded&&!loading)refreshConnectionStatus(true).catch(()=>{loaded=true;});
 };
 studioPoll(()=>{if(homeyReady&&studioVisible())void refreshConnectionStatus().catch(()=>{});},15000);

 const nativePanelOnboarding=openDesktopPairing;
 openDesktopPairing=async function() {
  await nativePanelOnboarding();
  const cards=$('#modal .desktop-onboarding-grid');
  if(cards?.children[1])cards.children[1].innerHTML=`<h3>${studioT('Try the editor')}</h3><p>${studioT('Design and compile on a demo panel first.')}</p><button type="button" data-action="desktop-demo-open">${studioT('Add demo panel')}</button><h3>${studioT('Studio firmware')}</h3><p>${studioT('Use Studio Desktop to install firmware over USB.')}</p>`;
 };
 desktopUsbDialog=function() {
  modal(studioT('Studio firmware required'),studioT('USB installation'), '<p>' + studioT('Install Studio firmware using Studio Desktop, then return here to pair over the network.') + '</p>', '<button type="button" data-action="close">' + studioT('Sluiten') + '</button>');
 };
 const nativeFirmwareView=firmwareConfigurationView;
 firmwareConfigurationView=function() {
  const template=document.createElement('template');
  template.innerHTML=nativeFirmwareView();
  for(const button of template.content.querySelectorAll('[data-desktop-usb-mode],[data-action="desktop-usb-open"]'))
   (button.closest('.configuration-card')||button).remove();
  return template.innerHTML+'<p class="configuration-hint">' + studioT('Use Studio Desktop for USB installation and recovery.') + '</p>';
 };

 function homeAssistantFields(target,encoded,action) {
  const config=MqttModel.decode(encoded);
  const listed=entities.filter(entity=>!action||entity.actions.length);
  const current=listed.find(entity=>entity.id===config.topic);
  const options=[
   actionOption('', studioT('Choose an entity…'),config.topic),
   ...(config.topic&&!current?[actionOption(config.topic,config.topic+' ('+studioT('unavailable')+')',config.topic)]:[]),
   ...listed.map(entity=>actionOption(entity.id,entity.name+' · '+entity.id,config.topic)),
  ];
  const verbs=current?.actions||[];
  const preview=mqttPreviewValues.get(encoded);
  const status=connection.connected?(studioError(preview?.error)||
    (preview?.at&&preview.value!==null?studioT('Current value: ⟦0⟧',{0:preview.value}):'')):studioT('Connect or refresh Home Assistant in Studio settings.');
  return `<label class="field"><span>${studioT('Home Assistant entity')}</span><select data-ha-entity="${esc(target)}">${options.join('')}</select></label>
   ${action&&verbs.length?`<label class="field"><span>${studioT('Actie')}</span><select data-ha-verb="${esc(target)}">${verbs.map(verb=>actionOption(verb,studioT(verbNames[verb]||verb),config.payload)).join('')}</select></label>`:''}
   <div class="mqtt-fields"><button type="button" class="small" data-mqtt-check="${esc(target)}" ${config.topic&&connection.connected?'':'disabled'}>${studioT(action?'Actie testen':'Waarde controleren')}</button>
   <p class="configuration-hint mqtt-result" role="status">${esc(status)}</p></div>`;
 }

 mqttFields=function(target,encoded) {
  const action=Boolean(ButtonFaces.actionGesture(target));
  const ha=MqttModel.decode(encoded)?.broker===broker;
  const provider=action?`<label class="field"><span>${studioT('Versturen naar')}</span><select data-ha-provider="${esc(target)}">${actionOption('mqtt','MQTT',ha?'ha':'mqtt')}${actionOption('ha','Home Assistant',ha?'ha':'mqtt')}</select></label>`:'';
  return provider+(ha?homeAssistantFields(target,encoded,action):regularMqttFields(target,encoded));
 };

 // Use the shared device picker for native readings and retain legacy entity references.
 valueSourceEditor=function(kind,source) {
  const locked=studioLockedSourceField(source);
  if(locked)return locked;
  const target=kind==='screen-value'?'screen':kind==='module-value'?'module':kind;
  if(catalog.nativeHomeAssistant) {
   const previous=MqttModel.decode(source);
   if(previous?.broker===broker) {
    const name=entities.find(entity=>entity.id===previous.topic)?.name || previous.topic;
    return deviceChoiceField(kind,'',studioT('Gegevensbron'))+
     (name?'<p class="configuration-hint">'+esc(studioT('Gegevensbron'))+' · '+esc(name)+'</p>':'');
   }
   return studioValueSourceEditor(kind,source);
  }
  const current=MqttModel.decode(source)?.broker===broker?'ha':MqttModel.isMqtt(source)?'mqtt':'system';
  const options=[['system',studioT('Panel and other Studio values')],['ha','Home Assistant'],['mqtt','MQTT']];
  return `<label class="field"><span>${studioT('Bron')}</span><select data-ha-provider="${esc(target)}">${options.map(([value,label])=>actionOption(value,label,current)).join('')}</select></label>`+
   (current==='ha'?homeAssistantFields(target,source,false):current==='mqtt'?regularMqttFields(target,source):deviceChoiceField(kind,source,studioT('Bron')));
 };

 document.addEventListener('change',event=>{
  if(!editor)return;
  const input=event.target,{haProvider,haEntity,haVerb}=input.dataset;
  const target=haProvider??haEntity??haVerb;
  if(!target)return;
  const action=Boolean(ButtonFaces.actionGesture(target));
  const previous=mqttEditorValue(target);
  if(action?studioActionLocked(previous):studioSourceLocked(previous))return;
  if(haProvider!==undefined) {
   setMqttEditorValue(target,input.value==='ha'?(action?haAction():haSource()):input.value==='mqtt'?MqttModel.encode(mqttDefault(action)):'');
  } else if(haEntity!==undefined) {
   const selected=entities.find(entity=>entity.id===input.value);
   setMqttEditorValue(target,action?haAction(input.value,selected?.actions[0]):haSource(input.value,selected?.type));
  } else {
   setMqttEditorValue(target,haAction(MqttModel.decode(mqttEditorValue(target)).topic,input.value));
  }
  if(target==='screen')editor.item.elements[selected].valueFormat='raw';
  redrawEditorAt(`[data-ha-${haProvider!==undefined?'provider':haEntity!==undefined?'entity':'verb'}="${target}"]`);
 });

 document.addEventListener('click',async event=>{
  const open=event.target.closest('[data-ha-connect]');
  const submit=event.target.closest('[data-ha-save]');
  if(!open&&!submit)return;
  const message=submit?.closest('.ha-connection-action').querySelector('[role="status"]');
  try {
   if(open) {
    await refreshConnectionStatus(true);
    const status=connection.connected?studioT('Connected · ⟦0⟧ entities',{0:entities.length}):esc(connection.error?studioError(connection.error):studioT('No connection configured'));
    const fields=connection.managed?'':`${homeAssistantAddressField('ha-url','Home Assistant URL from this container',connection.url||'','http://host.docker.internal:8123')}
    <label class="field"><span>${studioT('Long-lived access token')}</span><input id="ha-token" type="password" autocomplete="off"></label><p>${studioT('Create a token in your Home Assistant profile.')}</p>`;
    modal('Home Assistant',studioT('Connect your entities'), '<p id="ha-connection-summary">'+status+'</p>'+fields,
     '<button type="button" data-action="close">' + studioT('Sluiten') + '</button><div class="ha-connection-action"><p role="status"></p><button type="button" class="primary" data-ha-save>'+
     studioT(connection.managed?'Vernieuwen':'Verbinden')+'</button></div>');
    if(!connection.managed)bindHomeAssistantSearch('ha-url');
   } else {
    submit.disabled=true;
    message.textContent=studioT('Checking Home Assistant…');
    const address=$('#ha-url'),token=$('#ha-token');
    if(!connection.managed){
     address.value=normalizeHomeAssistantAddress(address.value);
     await api('POST','/ha/connect',{url:address.value,token:token.value});
    }
    await refreshConnectionStatus(true);
    if(!connection.connected)throw new Error(connection.error||'');
    if(token)token.value='';
    render();
    if(message.isConnected){
     $('#ha-connection-summary').textContent=studioT('Connected · ⟦0⟧ entities',{0:entities.length});
     message.textContent=studioT('Connected to Home Assistant');
    }
   }
  } catch(error) {
   const detail=studioError(error.message);
   const failure=[studioT('Home Assistant connection failed.'),detail].filter(Boolean).join(' ');
   if(message?.isConnected&&$('#modal').open)message.textContent=failure;else toast(failure);
  } finally { if(submit?.isConnected)submit.disabled=false; }
 });
}
