/* global api, configuration, configurationSection, esc, homeyBridge, homeyReady, infoGuide,
          installBundledFirmware, modal, pageId, panelId, refreshPanelMetadata, sharedPanelIndex, studioPoll,
          render, studioT, studioVisible, tab, toast, view, waitForFirmwareUpdate */
'use strict';

const firmwareNoticeInterval = 24 * 60 * 60 * 1000;
const skippedFirmwareKey = 'buttonplus.studio.skipped-firmware';
const skippedFirmware = new Map();
let firmwareNoticeCatalogue;
let firmwareNoticeController;
let firmwareNoticeCheckedAt;
let firmwareNoticeCheck;
let firmwareNoticeScreen;
let firmwareNoticeSnapshot;

/** Compare only supported Studio firmware versions. */
function firmwareNoticeBuild(version) {
  return Number(/^0\.3\.(\d+)$/.exec(version || '')?.[1]) || 0;
}

/** Build the overview from already loaded panel and firmware metadata. */
function firmwareNoticeRows(panels, peers, bundled, github) {
  const known = new Map();
  const locals = panels.filter(panel => !panel.demo && !panel.missing);
  for (const local of locals) known.set(local.id.replace(/^btn_/, ''), {...local, managed: true});
  for (const peer of peers) {
    if (peer.demo || peer.missing) continue;
    const id = peer.id.replace(/^btn_/, '');
    if (!known.has(id)) known.set(id, peer);
  }
  return [...known.values()].map(panel => {
    const installed = firmwareNoticeBuild(panel.firmware);
    const target = panel.managed
      ? firmwareNoticeBuild(github?.version) > firmwareNoticeBuild(bundled) ? github : {version: bundled}
      : null;
    const targetBuild = firmwareNoticeBuild(target?.version);
    return {
      ...panel, target, behind: Boolean(installed && installed < targetBuild),
      current: Boolean(installed && targetBuild && installed >= targetBuild),
      canUpdate: panel.managed && panel.available === true && installed >= (panel.minimumFirmware || 138),
    };
  });
}

/** Restore the last skipped version for each panel in this Studio profile. */
async function restoreSkippedFirmware() {
  const restore = saved => {
    if (!Array.isArray(saved)) return;
    for (const [panel, version] of saved.filter(Array.isArray)) {
      if (typeof panel === 'string' && firmwareNoticeBuild(version)) skippedFirmware.set(panel, version);
    }
  };
  if (homeyBridge?.get) {
    await new Promise(resolve => {
      const timer = setTimeout(resolve,3000);
      try {
        homeyBridge.get(skippedFirmwareKey,(error,saved)=>{
          clearTimeout(timer);
          if (!error) restore(saved);
          resolve();
        });
      } catch { clearTimeout(timer); resolve(); }
    });
    return;
  }
  try { restore(JSON.parse(localStorage.getItem(skippedFirmwareKey) || '[]')); }
  catch { /* The current session still remembers skips when browser storage is unavailable. */ }
}

/** Identify the controller that owns the existing firmware route. */
function firmwareNoticeOwner() {
  return configuration?.homeyConnection?.url || location.origin;
}

/** Check the release catalogue at startup and once per day, independently of navigation. */
function refreshFirmwareNoticeCatalogue() {
  if (!homeyReady || !studioVisible() || firmwareNoticeCheck) return;
  const owner = firmwareNoticeOwner();
  if (firmwareNoticeController !== owner) {
    firmwareNoticeCatalogue = undefined;
    firmwareNoticeCheckedAt = undefined;
    firmwareNoticeSnapshot = undefined;
    firmwareNoticeController = owner;
  }
  const panel = configuration?.panels.find(candidate => !candidate.demo && !candidate.missing);
  if (Date.now() - (firmwareNoticeCheckedAt ?? -Infinity) < firmwareNoticeInterval) return;
  firmwareNoticeCheckedAt = Date.now();
  firmwareNoticeCheck = api('POST', '/studio/firmware/releases', {action: 'state', panelId: panel?.id})
    .then(result => adoptFirmwareNoticeCatalogue(result, owner))
    .catch(() => { /* Keep the last successfully checked catalogue. */ })
    .finally(() => { firmwareNoticeCheck = null; });
}

/** Reuse the background catalogue and any explicit checks from the Firmware screen. */
function adoptFirmwareNoticeCatalogue(result, owner = firmwareNoticeOwner()) {
  if (!result || owner !== firmwareNoticeOwner() || owner !== firmwareNoticeController) return;
  firmwareNoticeCatalogue = {
    ...firmwareNoticeCatalogue, ...result,
    ...(result.error && result.configured && !result.latest ? {
      latest: firmwareNoticeCatalogue?.latest, assetId: firmwareNoticeCatalogue?.assetId,
    } : {}),
  };
  renderStudioUpdateBanner();
  showFirmwareNotice(true);
}

/** Install the offered package through its existing controller route. */
async function installFirmwareNoticeTarget(row, report) {
  if (!row.target.assetId) {
    const result = await installBundledFirmware(row.id,report,undefined,row.target.version);
    return result.requiresBackup
      ? {message:studioT('Open Instellingen → Firmware om dit paneel met een back-up bij te werken.')}
      : result;
  }
  report(studioT('Firmware downloaden…'));
  const {operationId} = await api('POST','/studio/firmware/releases',{
    action:'install',panelId:row.id,version:row.target.version,assetId:row.target.assetId,
  });
  const read = id => api('GET','/studio/firmware/status/'+encodeURIComponent(id));
  const message = await waitForFirmwareUpdate({...await read(operationId),operationId},read,report);
  return {installed:true,message};
}

/** Describe outstanding updates under the global header on every editor screen. */
function renderStudioUpdateBanner() {
  const banner = document.getElementById('studio-update-banner');
  if (!banner) return;
  const rows = typeof controllerUpdateRows === 'function' ? controllerUpdateRows() : [];
  const ownerMatches = firmwareNoticeController === firmwareNoticeOwner();
  const firmware = ownerMatches && configuration && firmwareNoticeRows(configuration.panels,[],
    firmwareNoticeCatalogue?.bundled,firmwareNoticeCatalogue?.assetId ? {version:firmwareNoticeCatalogue.latest} : null);
  const behind = firmware ? firmware.filter(row=>row.behind).length : 0;
  if (behind) rows.unshift({
    text:studioT(behind === 1 ? 'Nieuwe firmware beschikbaar voor één paneel.' : 'Nieuwe firmware beschikbaar voor ⟦0⟧ panelen.',{0:behind}),
    firmware:true,
  });
  banner.hidden = rows.length === 0;
  const markup = rows.map(row=>`<div class="studio-update-row">
    <span>${esc(row.text)}${row.instruction ? ` <span class="studio-update-instruction">${esc(row.instruction)}</span>` : ''}</span>
    ${row.firmware ? `<button type="button" class="quiet" data-studio-update-firmware>${esc(studioT('Bekijk firmware'))}</button>` : ''}
  </div>`).join('');
  if (banner.dataset.content !== markup) {
    banner.dataset.content = markup;
    banner.innerHTML = markup;
  }
}

/** Offer outstanding firmware once per screen visit, without starting a network request. */
function showFirmwareNotice(catalogueChanged = false) {
  if (!homeyReady || !configuration || !studioVisible()) return;
  const screen = JSON.stringify([view, view === 'config' ? [panelId,pageId] : '',
    view === 'configuration' ? configurationSection : '',
    view === 'info' ? infoGuide : '']);
  if (!catalogueChanged && screen === firmwareNoticeScreen) return;
  if (document.querySelector('dialog[open]')) return;
  firmwareNoticeScreen = screen;
  if (firmwareNoticeController !== firmwareNoticeOwner()) return;
  const bundled = firmwareNoticeCatalogue?.bundled;
  const github = firmwareNoticeCatalogue?.assetId && firmwareNoticeCatalogue.latest
    ? {version: firmwareNoticeCatalogue.latest, assetId: firmwareNoticeCatalogue.assetId} : null;
  const rows = firmwareNoticeRows(configuration.panels, sharedPanelIndex || [], bundled, github);
  const owner = firmwareNoticeController;
  const skipId = row => JSON.stringify([owner,row.id]);
  const pending = rows.filter(row => row.behind && skippedFirmware.get(skipId(row)) !== row.target.version);
  if (!pending.length) return;
  const snapshot = JSON.stringify(pending.map(row => [row.id, row.target.version]));
  if (catalogueChanged && snapshot === firmwareNoticeSnapshot) return;
  firmwareNoticeSnapshot = snapshot;
  const actionable = pending.filter(row => row.canUpdate);
  const pendingRows = new Set(pending);
  const status = row => {
    if (!row.managed) return studioT('Beheer via de gekoppelde controller');
    if (row.current) return studioT('Paneel is bijgewerkt');
    if (row.behind && !pendingRows.has(row)) return studioT('Deze versie is overgeslagen');
    if (!row.behind) return studioT('Firmwarestatus onbekend');
    if (!row.canUpdate && row.available === true) return studioT('Update via USB nodig');
    return studioT('Update naar ⟦0⟧ beschikbaar',{0:row.target.version});
  };
  // Use the same version line for the initial offer and the confirmed installation.
  const versionLine = row => ` · ${row.firmware || studioT('onbekend')} · ${status(row)}`;
  modal(studioT('Paneelfirmware bijwerken'), '', `
    <ul>${rows.map(row => `<li><strong>${esc(row.name || row.id)}</strong>
      <span data-firmware-notice-version>${esc(versionLine(row))}</span>
      ${row.available === false ? `<span> · ${esc(studioT('Paneel niet bereikbaar'))}</span>` : ''}
      <div role="status" data-firmware-notice-result></div></li>`).join('')}</ul>
    <label class="toggleline"><input type="checkbox" data-firmware-notice-skip>
      <span>${esc(studioT('Sla de aangeboden firmwareversies voor deze panelen over'))}</span></label>`,
  `<button type="button" data-action="close" data-firmware-notice-dismiss>${esc(studioT('Later'))}</button>
   <button type="button" class="primary" data-firmware-notice-install${actionable.length ? '' : ' disabled'}>${esc(studioT('Panelen bijwerken'))}</button>`);
  const dialog = document.getElementById('modal');
  const versions = dialog.querySelectorAll('[data-firmware-notice-version]');
  const results = dialog.querySelectorAll('[data-firmware-notice-result]');
  const skip = dialog.querySelector('[data-firmware-notice-skip]');
  const install = dialog.querySelector('[data-firmware-notice-install]');
  const cancel = event => event.preventDefault();
  dialog.addEventListener('close', () => {
    if (!skip.checked) return;
    for (const row of pendingRows) skippedFirmware.set(skipId(row), row.target.version);
    try {
      if (homeyBridge?.set) homeyBridge.set(skippedFirmwareKey,[...skippedFirmware],error=>{
        if(error)toast(studioT('Niet opgeslagen:')+' '+error.message);
      });
      else localStorage.setItem(skippedFirmwareKey, JSON.stringify([...skippedFirmware]));
    }
    catch { /* Retain the skip for this session. */ }
  }, {once: true});
  skip.addEventListener('change', () => { install.disabled = skip.checked || !actionable.length; });
  install.addEventListener('click', async () => {
    install.disabled = skip.disabled = true;
    const close = dialog.querySelectorAll('[data-action="close"]');
    for (const button of close) button.disabled = true;
    dialog.addEventListener('cancel', cancel);
    try {
      for (const row of actionable) {
        const index = rows.indexOf(row);
        const result = results[index];
        try {
          if (firmwareNoticeOwner() !== owner) throw new Error(studioT('De aangeboden versie is gewijzigd. Controleer opnieuw.'));
          const update = await installFirmwareNoticeTarget(row, message => { result.textContent = message; });
          result.textContent = update.message;
          if (update.installed) {
            // Both installers confirm the offered version before reporting success.
            versions[index].textContent = versionLine({...row,firmware:row.target.version,current:true,behind:false});
            pendingRows.delete(row);
          }
        } catch (error) {
          result.textContent = error.message || studioT('De firmware-update is mislukt.');
        }
      }
    } finally {
      dialog.removeEventListener('cancel', cancel);
      for (const button of close) button.disabled = false;
      if (pendingRows.size) skip.disabled = false;
      else skip.closest('label').remove();
      install.hidden = true;
      dialog.querySelector('[data-firmware-notice-dismiss]').textContent = studioT('Sluiten');
    }
    await refreshPanelMetadata();
  });
}

studioPoll(refreshFirmwareNoticeCatalogue, 60 * 1000);

// Open the ordinary firmware configuration when a user follows the banner.
document.addEventListener('click',event=>{
  if (!event.target.closest('[data-studio-update-firmware]')) return;
  infoGuide='';
  view='configuration';
  selectSettingsSection('firmware');
});
