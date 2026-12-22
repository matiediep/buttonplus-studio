'use strict';

const controllerConnections = {
 homey: {
  title: 'Homey',
  icon: '<circle cx="12" cy="12" r="8" fill="none" stroke="#f1bc53" stroke-width="4"/><path d="M12 4a8 8 0 0 1 8 8" stroke="#f48789" stroke-width="4" fill="none"/><path d="M20 12a8 8 0 0 1-8 8" stroke="#a397ee" stroke-width="4" fill="none"/><path d="M12 20a8 8 0 0 1-8-8" stroke="#68c7bd" stroke-width="4" fill="none"/>',
  details: () => ({}),
 },
 'home-assistant': {
  title: 'Home Assistant',
  icon: '<path d="M3 11 12 3l9 8v9H3z" fill="#24a6d8"/><path d="M12 17v-6m0 4 4-2m-4 3-4-2" stroke="#fff" stroke-width="1.25" fill="none"/><circle cx="12" cy="10" r="1.3" fill="#fff"/><circle cx="16" cy="13" r="1.3" fill="#fff"/><circle cx="8" cy="14" r="1.3" fill="#fff"/>',
  details: () => ({}),
 },
};

function controllerConnectionIcon({icon}) {
 return `<svg aria-hidden="true" viewBox="0 0 24 24">${icon}</svg>`;
}

function studioSourceController(source) {
 if(typeof source!=='string'||!source)return undefined;
 // Hue lights use the room template but belong to Desktop.
 if(source.startsWith('studio-light-room:hue-'))return undefined;
 if(['ha-api','home-assistant-mqtt'].includes(MqttModel.decode(source)?.broker))return 'home-assistant';
 const controller=DisplayModel.templateSourceController(source);
 if(controller==='Homey')return 'homey';
 if(controller==='Home Assistant')return 'home-assistant';
}

function studioEditingController() {
 if(sharedPanelEditor?.environment==='home-assistant'||catalog.nativeHomeAssistant)return 'home-assistant';
 if(sharedPanelEditor?.environment==='homey'||catalog.homey===true)return 'homey';
 return location.protocol==='file:'?'desktop':'homey';
}

function showStudioSourceIcons() {
 const editing=studioEditingController();
 const owner=sharedPanelEditor?.snapshot?.owner.kind;
 return Object.entries(controllerConnections).every(([id,controller])=>{
  const details=controller.details();
  return id===editing||id===owner||details.configured===true||details.connected===true;
 });
}

function studioBindingControllers(source) {
 return [...new Set(DevicePages.derivedSources(source).map(studioSourceController).filter(Boolean))];
}

function studioSourceLocked(source) {
 const editing=studioEditingController();
 return studioBindingControllers(source).some(controller=>controller!==editing);
}

function studioActionSource(action) {
 if(MqttModel.isMqtt(action))return action;
 const [type,id,capability]=String(action||'').split('|');
 if((type==='flow'||type==='advancedflow')&&id)return DisplayModel.VARIABLE_SOURCE_ID+'|'+id;
 if(id&&capability&&(['toggle','on','off','cover','heat-mode','media-toggle','media-press','media-play','media-pause'].includes(type)||NumericActions.isType(type)))return id+'|'+capability;
}

function studioActionLocked(action) {
 return studioSourceLocked(studioActionSource(action));
}

function studioSourceBadge(id,locked=false) {
 const controller=controllerConnections[id];
 if(!controller)return '';
 const icon=showStudioSourceIcons()?controllerConnectionIcon(controller):'';
 if(!icon&&!locked)return '';
 const label=locked?studioT('Bewerken in ⟦0⟧',{0:controller.title}):controller.title;
 return `<span class="template-source-badge" title="${esc(label)}" ${locked?'tabindex="0"':''}
  aria-label="${esc(label)}">${icon}${esc(locked&&!icon?label:controller.title)}</span>`;
}

function studioSourceBadges(source) {
 return studioBindingControllers(source).map(id=>studioSourceBadge(id,id!==studioEditingController())).join(' ');
}

function studioSourceDescription(source) {
 const config=MqttModel.decode(source);
 if(config?.broker==='ha-api')return config.topic;
 const [id,capability]=String(source||'').split('|');
 const device=catalog.devices.find(item=>item.id===id);
 const field=device?.capabilities.find(item=>item.id===capability);
 return [device?.name,field?.title||capability].filter(Boolean).join(' · ');
}

function studioLockedSourceField(source) {
 if(!studioSourceLocked(source))return '';
 return `<div class="field studio-locked-source">${studioSourceBadges(source)}
  <span>${esc(studioSourceDescription(source))}</span></div>`;
}

function controllerConnectionStatus({connected}) {
 return studioT(connected===undefined?'Controleren…':connected?'Verbonden':'Niet verbonden');
}

function studioHostController() {
 if(catalog.nativeHomeAssistant)return 'home-assistant';
 return location.protocol==='file:'?null:'homey';
}

function controllerConnectionsNavigation() {
 const host=studioHostController();
 const connections=Object.entries(controllerConnections).filter(([id])=>id!==host);
 return `<nav class="controller-shortcuts" aria-label="${esc(studioT('Koppelingen'))}">${connections.map(([id,controller])=>
  `<button type="button" class="nav controller-shortcut" data-action="controller-connection" data-value="${id}">
   <span class="controller-shortcut-name">${controller.title}</span>
   ${controllerConnectionIcon(controller)}
   <strong aria-hidden="true">${controller.title}</strong>
   <small data-connection-status="${id}">${esc(controllerConnectionStatus(controller.details()))}</small>
  </button>`).join('')}</nav>`;
}

function controllerConnectionBody({description,address,actions}) {
 return `${address?`<p class="connection-address">${esc(address)}</p>`:''}${description?`<p>${esc(studioT(description))}</p>`:''}${actions?`<div class="row connection-actions">${actions}</div>`:''}`;
}

function controllerConnectionButton(action,label,primary=false) {
 return `<button type="button" ${primary?'class="primary" ':''}data-action="${action}">${esc(studioT(label))}</button>`;
}

function controllerConnectionsView() {
 return `<div class="configuration-section-heading"><h2>${esc(studioT('Koppelingen'))}</h2><p>${esc(studioT('Homey en Home Assistant'))}</p></div>
 <div class="controller-connection-cards">${Object.entries(controllerConnections).map(([id,controller])=>{
  const details=controller.details();
  return `<section class="box controller-connection-card" id="connection-${id}" aria-labelledby="connection-${id}-heading">
   <div class="controller-connection-heading">${controllerConnectionIcon(controller)}<h3 id="connection-${id}-heading" tabindex="-1">${controller.title}</h3>
    ${id===studioHostController()?'':`<span class="connection-badge" data-connection-status="${id}" data-connected="${details.connected===true}" role="status">${esc(controllerConnectionStatus(details))}</span>`}</div>
   <div data-connection-body>${controllerConnectionBody(details)}</div>
  </section>`;
 }).join('')}</div>`;
}

function updateControllerConnection(id, previous) {
 const details=controllerConnections[id].details();
 if(previous.connected!==details.connected) {
  for(const status of document.querySelectorAll(`[data-connection-status="${id}"]`)) {
   status.textContent=controllerConnectionStatus(details);
   status.dataset.connected=String(details.connected===true);
  }
 }
 if(previous.description!==details.description||previous.address!==details.address||previous.actions!==details.actions) {
  const body=$(`#connection-${id} [data-connection-body]`);
  if(!body)return;
  // Retain focus when an update changes the text or label of an existing action.
  const active=body.contains(document.activeElement)?document.activeElement.dataset.action:null;
  body.innerHTML=controllerConnectionBody(details);
  if(active)(body.querySelector(`[data-action="${active}"]`)||$(`#connection-${id}-heading`))?.focus({preventScroll:true});
 }
}

function navigateControllerConnection(id) {
 if(!Object.hasOwn(controllerConnections,id))return;
 infoGuide='';
 view='configuration';
 settingsOverview=false;
 configurationSection='connections';
 render();
 const heading=$(`#connection-${id}-heading`);
 heading?.focus({preventScroll:true});
 $(`#connection-${id}`)?.scrollIntoView({block:'nearest'});
}
