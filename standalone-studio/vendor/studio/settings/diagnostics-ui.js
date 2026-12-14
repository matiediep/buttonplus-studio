'use strict';

function managementSettingsPayload() {
 const payload = {section:'manage', logEnabled:configuration.logEnabled};
 if (typeof configuration.switchSyncPollingEnabled === 'boolean')
  payload.switchSyncPollingEnabled = configuration.switchSyncPollingEnabled;
 return payload;
}

function applySavedManagementSettings(saved) {
 configuration.logEnabled = saved.logEnabled;
 if (typeof saved.switchSyncPollingEnabled === 'boolean')
  configuration.switchSyncPollingEnabled = saved.switchSyncPollingEnabled;
}

document.addEventListener('input', event => {
 if (event.target.id !== 'configuration-switch-sync-polling') return;
 configurationEdits.add('manage');
 configuration.switchSyncPollingEnabled = event.target.checked;
});

function diagnosticsCards() {
 return configurationCard('⌁', studioT('Diagnostiek'),
  studioT('Extra logging bij het onderzoeken van een probleem.'), `
    <label class="configuration-switch">
      <span><strong>${studioT('Uitgebreide logging')}</strong><small>${studioT('Bewaar recente gebeurtenissen en metingen, ook na een herstart.')}</small></span>
      <input id="configuration-logging" type="checkbox" ${configuration.logEnabled?'checked':''}>
    </label>
    ${typeof configuration.switchSyncPollingEnabled === 'boolean' ? `
      <label class="configuration-switch">
        <span><strong>${studioT('Periodieke schakelaarcontrole')}</strong><small>${studioT('Controleert elke vijf seconden of een paneel nog aan/uit-standen nodig heeft. Het paneel kan daar ook zelf om vragen.')}</small></span>
        <input id="configuration-switch-sync-polling" type="checkbox" ${configuration.switchSyncPollingEnabled?'checked':''}>
      </label>` : ''}
    <button data-action="save-configuration" data-value="manage" ${configurationSaving?'disabled':''}>${studioT('Beheerinstellingen opslaan')}</button>`) +
  configurationCard('⌁', studioT('Diagnostiekrapport'),
   studioT('Bekijk of deel wat Studio zelf heeft vastgelegd.'), `
    <div class="backup-actions">
      <button data-action="diagnostics-view">${studioT('Gebeurtenissen bekijken')}</button>
      <button data-action="diagnostics-download">${studioT('Diagnostiek downloaden')}</button>
      <button data-action="diagnostics-share">${studioT('Delen met de ontwikkelaar')}</button>
      <button data-action="diagnostics-reset">${studioT('Diagnostiek wissen')}</button>
    </div>`);
}

const diagnosticsApi = (action, data = {}) => api('POST', '/studio/diagnostics', {action, ...data});
for (const [kind, choice] of [['error','renderer-error'], ['unhandledrejection','renderer-rejection']]) {
 window.addEventListener(kind, () => {
  if (homeyReady && configuration?.logEnabled) diagnosticsApi('menu',{group:'action',choice}).catch(()=>{});
 });
}

const diagnosticsEmail = 'mailto:info@tielemanbeheer.nl?subject=Button%2B%20Studio%20diagnostics';

async function downloadDiagnostics() {
 if (typeof desktopStudio !== 'undefined') return desktopStudio.saveDiagnostics();
 const {token, filename} = await diagnosticsApi('download');
 const url = new URL('backup-download.html', location.href);
 url.searchParams.set('kind', 'diagnostics');
 url.searchParams.set('lang', studioLanguage);
 url.hash = token;
 modal(studioT('Diagnostiek downloaden'), filename, '', `
   <button data-action="close">${studioT('Sluiten')}</button>
   <button class="primary" data-action="diagnostics-open-download" data-value="${esc(url.href)}">${studioT('Open downloadvenster')}</button>`);
}

document.addEventListener('click', async event => {
 const button = event.target.closest?.('[data-action]');
 if (!button) return;
 const {action, value} = button.dataset;
 if (homeyReady && configuration?.logEnabled) {
  if (action === 'nav' || action === 'configuration-section') {
   diagnosticsApi('menu', {group:action, choice:value}).catch(() => {});
  } else if (['open-panel','new-panel','edit-current','edit-design','open-weather-templates','open-date-time-templates',
   'choose-backup','open-backup-download','open-firmware','check-panels','test-broker','controller-access',
   'export-designs','export-before-import','import-backup','diagnostics-view','diagnostics-download','diagnostics-share'].includes(action)) {
   diagnosticsApi('menu', {group:'action', choice:action}).catch(() => {});
  }
 }
 if (!action?.startsWith('diagnostics-')) return;
 event.preventDefault();
 event.stopImmediatePropagation();
 try {
  if (action === 'diagnostics-view') {
   const report = await diagnosticsApi('summary');
   const rows = report.latest.map(({at, run, event: kind, ...details}) =>
    `<li><strong>${esc(kind)}</strong> <time datetime="${esc(at)}">${esc(new Date(at).toLocaleString(studioLanguage,{hourCycle:'h23'}))}</time>${Object.keys(details).length ? `<br><code>${esc(JSON.stringify(details))}</code>` : ''}</li>`).join('');
   const sample = report.sample;
   const formatMemory = bytes => Number.isFinite(bytes)
    ? new Intl.NumberFormat(studioLanguage, {maximumFractionDigits:1}).format(bytes / 1048576) + ' MiB' : '—';
   const memory = sample ? `<dl class="connection-details">
    <div><dt>${studioT('Werkgeheugen bij laatste meting')}</dt><dd>${formatMemory(sample.rss)}</dd></div>
    <div><dt>${studioT('Piekgeheugen sinds processtart')}</dt><dd>${formatMemory(sample.peakRss)}</dd></div>
    <div><dt>${studioT('Gebruikte JavaScript-heap')}</dt><dd>${formatMemory(sample.heapUsed)}</dd></div>
   </dl>` : '';
   modal(studioT('Diagnostiekrapport'), studioT('⟦0⟧ vastgelegde gebeurtenissen', {0:report.count}),
    memory + (report.storageFailed ? `<p role="alert">${studioT('Diagnostiek kon niet blijvend worden opgeslagen.')}</p>` : '') +
    (rows ? `<ol style="overflow-wrap:anywhere">${rows}</ol>` : `<p>${studioT('Er zijn nog geen gebeurtenissen.')}</p>`));
  } else if (action === 'diagnostics-download') {
   await downloadDiagnostics();
  } else if (action === 'diagnostics-open-download') {
   if (typeof homeyBridge.openURL === 'function') homeyBridge.openURL(value);
   else window.open(value, '_blank', 'noopener');
  } else if (action === 'diagnostics-reset') {
   modal(studioT('Diagnostiek wissen'), studioT('Dit wist het opgeslagen logboek.'),
    `<p>${studioT('Als uitgebreide logging aanstaat, begint Studio direct een nieuw logboek.')}</p>`,
    `<button data-action="close">${studioT('Annuleren')}</button><button data-action="diagnostics-confirm-reset">${studioT('Diagnostiek wissen')}</button>`);
  } else if (action === 'diagnostics-confirm-reset') {
   await diagnosticsApi('reset');
   $('#modal').close();
   toast(studioT('Diagnostiek gewist.'));
  } else if (action === 'diagnostics-share') {
   modal(studioT('Delen met de ontwikkelaar'), 'info@tielemanbeheer.nl',
    `<p>${studioT('Download het rapport, open een e-mail en voeg het JSON-bestand toe. Je verstuurt de e-mail zelf.')}</p>
     ${typeof desktopStudio==='undefined' ? `<p>${studioT('Je kunt ook via Meer → Apps → Button+ Studio → tandwiel Homey-appdiagnostiek naar de ontwikkelaar sturen.')}</p>` : ''}`,
    `<button data-action="diagnostics-download">${studioT('Diagnostiek downloaden')}</button>
     <button class="primary" data-action="diagnostics-compose">${studioT('E-mail openen')}</button>`);
  } else if (action === 'diagnostics-compose') {
   if (typeof desktopStudio !== 'undefined') await desktopStudio.shareDiagnostics();
   else if (typeof homeyBridge.openURL === 'function') homeyBridge.openURL(diagnosticsEmail);
   else window.location.href = diagnosticsEmail;
  }
 } catch (error) { toast(error.message); }
}, true);
