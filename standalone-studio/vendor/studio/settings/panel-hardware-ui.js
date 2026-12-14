'use strict';

function panelHardwareButton(p) {
 if(!p||p.demo)return '';
 const label=esc(studioT('Paneelhardware uitlezen'));
 return `<button type="button" class="panel-hardware-button" data-panel-hardware="${esc(p.id)}"
  title="${label}" aria-label="${label}" aria-haspopup="dialog">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
   <rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".7"/>
   <path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>
  </svg></button>`;
}

async function requestPanelHardware(p) {
 const context=sharedPanelEditor;
 if(!context)return localStudioRequest('POST','/studio/diagnostics',{action:'panel-hardware',panelId:p.id});
 const {target,environment,snapshot}=context;
 const payload={panelId:snapshot.panelId,peerId:target.peerId,hardwareOnly:true};
 const reply=environment==='desktop'
  ?await localStudioRequest('GET','/desktop/panel-workspace',{...payload,controller:target.controller})
  :environment==='home-assistant'
   ?await localStudioRequest('GET','/studio/controller/peer-workspace',payload)
   :await localStudioRequest('POST','/studio/controller/peer-workspaces',{method:'GET',payload});
 if(reply?.panelId!==snapshot.panelId||reply.owner?.kind!==snapshot.owner.kind||
    reply.owner.id!==snapshot.owner.id||!reply.hardware)
  throw new Error(studioT('De controller kon de hardware van dit paneel niet uitlezen.'));
 return reply.hardware;
}

// Formats the physical link independently of the selected network interface.
function ethernetLinkText(ethernet){
 if(!ethernet.link)return studioT('Geen Ethernet-link');
 return `${ethernet.speed===100?'100':'10'} Mbit/s · ${ethernet.fullDuplex?'full duplex':'half duplex'}`;
}

// Appends the Ethernet module after the other hardware rows.
function panelHardwareEthernet(d, canEdit){
 const ethernet=d.ethernet;
 const detected=ethernet?.present===true;
 const status=detected?ethernetLinkText(ethernet):studioT(ethernet?.present===false
  ?'Geen module gedetecteerd':'Detectie niet beschikbaar');
 const action=canEdit&&detected&&ethernet.link&&d.network==='ethernet'&&!ethernet.testing;
 return `<tr data-hardware-ethernet-row>
  <td colspan="5"><div class="panel-hardware-row-action">
   <div class="panel-hardware-row-description">
    <strong>${studioT('Ethernet-/PoE-module')}${detected?' <small class="panel-hardware-generation">WIZnet W5500</small>':''}</strong>
    <span>${esc(status)}</span>
   </div>
   ${action?`<button type="button" class="primary" data-hardware-ethernet-speed aria-haspopup="dialog">${studioT('Snelheid wijzigen')}</button>`:''}
  </div></td>
 </tr>`;
}

// Opens the existing Ethernet trial controls in the standard Studio dialog.
function showHardwareEthernetSettings(p, report, onClose){
 const diagnostics=report.diagnostics;
 modal(studioT('Ethernet-snelheid wijzigen'),p.name,panelEthernetFields(diagnostics),
  `<button type="button" data-action="close">${studioT('Sluiten')}</button>${panelEthernetApplyButton(diagnostics)}`);
 const settings=$('#modal');
 bindPanelEthernetSettings(settings,p.id,diagnostics);
 settings.addEventListener('close',onClose,{once:true});
 return settings;
}

// Renders the selected panel's fresh hardware and diagnostic readings.
function panelHardwareReport(report, canEdit=false) {
 const {connectors,slotCount,initializedDisplays,firmware,diagnostics:d={}}=report;
 if(!Array.isArray(connectors)||![4,6].includes(slotCount)||!Number.isInteger(initializedDisplays))
  throw new Error(studioT('Het paneel gaf geen geldige hardware-inventaris terug.'));
 const hw=d.hardware||{};
 const barMask=Number.isInteger(hw.v1BarMask) ? hw.v1BarMask : null;
 const generation=({id,type})=>type===3?1:type===2?2:type===1&&barMask!==null?(barMask&(1<<id)?1:2):null;
 const generations=connectors.map(generation);
 const v1=generations.includes(1), v2=generations.includes(2);
 const board=v1&&v2?'V2-basis met V1- en V2-modules':v1?'V2-basis met V1-modules':
  v2&&!generations.includes(null)?'V2-configuratie':'V2-basisprofiel';
 const number=(value,maximumFractionDigits=0)=>new Intl.NumberFormat(studioLanguage,{maximumFractionDigits}).format(value);
 const reading=(value,unit='',digits=0)=>Number.isFinite(value)&&value>=0?`${number(value,digits)}${unit}`:'—';
 const clock=(value,unit,divisor=1)=>Number.isFinite(value)&&value>0?reading(value/divisor,unit,3):'—';
 const kib=value=>reading(Number.isFinite(value)?value/1024:null,' KiB');
 const pool=(free,total,largest)=>Number.isFinite(total)&&total>0&&Number.isFinite(free)
  ?`${kib(free)} / ${kib(total)}${Number.isFinite(largest)?` · ${studioT('grootste vrije blok')} ${kib(largest)}`:''}`:'—';
 const pair=(label,value)=>`<div><dt>${esc(studioT(label))}</dt><dd>${esc(value||'—')}</dd></div>`;
 const rows=Array.from({length:slotCount},(_,id)=>{
  const connector=connectors.find(item=>item.id===id);
  const type=connector?.type, v=connector&&generation(connector);
  const isMain=type===2||type===3;
  const name=!type?'Leeg':isMain?'Hoofdscherm':type===1?'Knoppenbalk':'Onbekende module';
  const initialized=(initializedDisplays&(1<<id))!==0;
  const status=!type?'—':type===4?'Onbekend':initialized?'Geïnitialiseerd':'Niet geïnitialiseerd';
  const driver=isMain?hw.mainDriver||'ST7789':type===1?`2 × ${hw.barDriver||'ST7735'}`:'—';
  const leds=type===2?'8':type===3?'0':type===1?v===null?'4':v===1?'4 · RGB':'4 · GRB':'—';
  return `<tr><th scope="row">J${id}</th><td>${esc(studioT(name))}${v?` <span class="panel-hardware-generation">V${v}</span>`:''}</td>
   <td>${esc(driver)}</td><td>${esc(leds)}</td><td>${status==='—'?status:esc(studioT(status))}</td></tr>`;
 }).join('');
 const temperature=Number.isFinite(d.temperatureC)?`${number(d.temperatureC,1)} °C`:'—';
 const network={ethernet:'Ethernet',wifi:'Wifi',offline:'Geen verbinding'}[d.network];
 return `<div class="panel-hardware-summary">
   <div><h3>${esc(studioT(board))}</h3>
    <p>${studioT('Herkenning op basis van de aangesloten modules.')}</p></div>
   <dl>${pair('Processor',hw.chip)}${pair('Firmware',firmware)}${pair('Actief firmwareslot',d.slot)}
    ${pair('CPU-klok',clock(hw.cpuMHz,' MHz'))}${pair('PSRAM-klok',clock(hw.psramMHz,' MHz'))}
    ${pair('Schermbus (SPI)',clock(hw.displaySpiKHz,' MHz',1000))}${pair('Modulebus (I²C)',clock(hw.moduleI2cKHz,' kHz'))}</dl>
  </div>
  <section class="panel-hardware-section" aria-labelledby="panel-hardware-modules">
   <h3 id="panel-hardware-modules">${studioT('Moduleposities')}</h3>
   <div class="panel-hardware-table"><table><thead><tr>
    ${['Positie','Module','LCD-driverprofiel','RGB-leds','Status'].map(label=>`<th scope="col">${studioT(label)}</th>`).join('')}
   </tr></thead><tbody>${rows}${panelHardwareEthernet(d,canEdit)}</tbody></table></div>
   <p class="muted">${studioT('Het driverprofiel komt uit de moduleherkenning. De behuizing en de LCD-chip-ID zijn niet uitleesbaar.')}</p>
  </section>
  <section class="panel-hardware-section" aria-labelledby="panel-hardware-diagnose">
   <h3 id="panel-hardware-diagnose">${studioT('Diagnose op het paneel')}</h3>
   <dl class="panel-hardware-metrics">
    ${pair('IP-adres',d.ip)}${pair('MAC-adres',d.mac)}
    ${network?pair('Actieve netwerkverbinding',studioT(network)):''}
    ${pair('CPU 0 / CPU 1',`${reading(d.cpu0Percent,'%')} / ${reading(d.cpu1Percent,'%')}`)}
    ${pair('Lichtsterkte',reading(d.lux,' lx'))}${pair('Temperatuur',temperature)}
    ${pair('RAM vrij / totaal',pool(d.freeInternalBytes,d.totalInternalBytes,d.largestInternalBlockBytes))}
    ${pair('PSRAM vrij / totaal',pool(d.freePsramBytes,d.totalPsramBytes,d.largestPsramBlockBytes))}
    ${pair('Flash oningedeeld / totaal',pool(d.unassignedFlashBytes,d.flashBytes))}
    ${pair('Firmwareslot vrij / totaal',pool(d.freeAppBytes??d.freeApp1Bytes,d.appBytes??d.app1Bytes))}
    ${pair('Actief sinds opstarten',reading(d.uptimeSeconds,' s'))}
   </dl>
  </section>`;
}

document.addEventListener('click',event=>{
 const trigger=event.target.closest?.('[data-panel-hardware]');
 if(!trigger)return;
 const p=state.panels.find(item=>item.id===trigger.dataset.panelHardware&&!item.demo);
 if(!p)return;
 let dialog=document.getElementById('panel-hardware-dialog');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='panel-hardware-dialog';
  dialog.setAttribute('aria-labelledby','panel-hardware-title');
  document.body.append(dialog);
 }
 dialog.innerHTML=`<header class="modalhead"><div><h2 id="panel-hardware-title">${studioT('Paneelhardware')}</h2>
  <p>${esc(p.name)}</p></div></header>
  <div class="modalbody" data-panel-hardware-content aria-busy="true">
   <p role="status">${studioT('Paneelhardware uitlezen…')}</p>
  </div>
  <form method="dialog" class="modalfoot">
   <button type="button" data-refresh-hardware>${studioT('Opnieuw uitlezen')}</button>
   <button type="submit" class="primary" autofocus>${studioT('Sluiten')}</button>
  </form>`;
 const content=dialog.querySelector('[data-panel-hardware-content]');
 const refresh=dialog.querySelector('[data-refresh-hardware]');
 let timer, speedDialog;
 const visible=()=>dialog.open&&content.isConnected&&!document.hidden;
 const editing=()=>speedDialog?.open;
 const schedule=()=>{
  clearTimeout(timer);
  if(visible()&&!editing())timer=setTimeout(read,5000);
 };
 const read=async()=>{
  if(!visible()||refresh.disabled||editing())return;
  clearTimeout(timer);
  refresh.disabled=true;
  content.setAttribute('aria-busy','true');
  try {
   const report=await requestPanelHardware(p);
   if(!visible()||editing())return;
   const firmware=/^0\.3\.(\d+)$/.exec(report.firmware||'');
   const selector='[data-hardware-ethernet-speed]';
   const previousButton=content.querySelector?.(selector);
   const restoreFocus=previousButton&&document.activeElement===previousButton;
   content.innerHTML=panelHardwareReport(report,!sharedPanelEditor&&Number(firmware?.[1])>=293);
   const speedButton=content.querySelector?.(selector);
   speedButton?.addEventListener('click',()=>{
    clearTimeout(timer);
    speedDialog=showHardwareEthernetSettings(p,report,()=>{
     refresh.disabled=false;
     void read();
    });
    refresh.disabled=true;
   });
   if(restoreFocus)speedButton?.focus();
  } catch(error) {
   if(visible()&&!editing())content.innerHTML=`<p role="alert">${esc(studioError(error.message))}</p>`;
  } finally {
   refresh.disabled=Boolean(editing());
   content.removeAttribute('aria-busy');
   schedule();
  }
 };
 const visibilityChanged=()=>{
  clearTimeout(timer);
  if(visible())void read();
 };
 refresh.addEventListener('click',read);
 document.addEventListener('visibilitychange',visibilityChanged);
 dialog.addEventListener('close',()=>{
  clearTimeout(timer);
  document.removeEventListener('visibilitychange',visibilityChanged);
 },{once:true});
 if(!dialog.open)dialog.showModal();
 void read();
});
