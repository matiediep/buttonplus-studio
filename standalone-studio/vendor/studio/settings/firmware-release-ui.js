/* global api, configurationCard, esc, panelId, refreshPanelMetadata, studioPoll, studioT */
'use strict';

function firmwareReleaseView() {
  setTimeout(refreshFirmwareRelease, 0);
  return configurationCard('↓', 'GitHub',
    studioT('Controleer op ondertekende firmware voor de besloten testgroep.'),
    `<div id="firmware-release" data-panel="${esc(panelId)}">
      <div class="backup-actions">
        <button type="button" data-release-action="check">${studioT('Zoek naar nieuwe firmware')}</button>
        <button type="button" class="primary" data-release-action="install" hidden></button>
      </div>
      <p data-release-message role="status" aria-live="polite"></p>
      <label class="toggleline"><input type="checkbox" data-release-automatic disabled>
        <span>${studioT('Installeer nieuwe firmware op dit paneel na een Studio-update')}</span>
      </label>
      <details>
        <summary>${studioT('GitHub-toegang instellen')}</summary>
        <form data-release-settings>
          <label class="field"><span>${studioT('GitHub-token met leestoegang')}</span>
            <input name="token" type="password" required maxlength="255" autocomplete="new-password">
          </label>
          <div class="backup-actions">
            <button type="submit">${studioT('GitHub-toegang opslaan')}</button>
            <button type="button" data-release-action="disconnect" hidden>${studioT('GitHub-toegang verwijderen')}</button>
          </div>
        </form>
      </details>
    </div>`);
}

function showFirmwareRelease(card, release) {
  if (!card.isConnected) return;
  card.dataset.loaded = 'true';
  card.querySelector('[data-release-action="disconnect"]').hidden = !release.configured;
  const automatic = card.querySelector('[data-release-automatic]');
  automatic.disabled = !release.configured || !release.paired;
  automatic.checked = release.automatic === true;

  const button = card.querySelector('[data-release-action="install"]');
  const last = release.last;
  button.hidden = !release.installable || last?.status === 'running';
  button.dataset.version = release.latest || '';
  button.dataset.assetId = release.assetId || '';
  button.textContent = studioT('Installeer firmware ⟦0⟧',{0:release.latest});

  let message = !release.configured ? studioT('Stel GitHub-toegang in om naar firmware te zoeken.') :
    !release.latest ? studioT('Er is nog geen firmware uitgebracht op GitHub.') :
      studioT('Op het paneel ⟦0⟧ · Op GitHub ⟦1⟧',{0:release.installed||'—',1:release.latest});
  if (release.pending) message += ' · ' + studioT('Automatische update staat klaar');
  if (last?.status === 'running') message = studioT('Firmware ⟦0⟧ wordt geïnstalleerd · ⟦1⟧%',{0:last.version,1:last.percent||0});
  if (last?.status === 'succeeded') {
    message = studioT('Firmware ⟦0⟧ is actief en bevestigd.',{0:last.result.firmware});
    if (card.dataset.finished !== last.operationId) {
      card.dataset.finished = last.operationId;
      void refreshPanelMetadata().catch(()=>{});
    }
  }
  if (last?.status === 'failed') message = studioT(last.error || 'De firmware-update is mislukt.');
  if (release.error) message = studioT(release.error);
  card.querySelector('[data-release-message]').textContent = message;
}

async function refreshFirmwareRelease(action = 'state', extra = {}) {
  const card = document.getElementById('firmware-release');
  if (!card || card.dataset.writing === 'true' || action === 'state' && card.dataset.loading === 'true') return;
  if (action === 'state') card.dataset.loading = 'true';
  const check = card.querySelector('[data-release-action="check"]');
  const install = card.querySelector('[data-release-action="install"]');
  const form = card.querySelector('form');
  const disconnect = form.querySelector('[data-release-action="disconnect"]');
  const save = form.querySelector('[type="submit"]');
  const message = card.querySelector('[data-release-message]');
  if (action !== 'state') {
    card.dataset.writing = 'true';
    check.disabled = install.disabled = disconnect.disabled = form.elements.token.disabled =
      save.disabled = card.querySelector('[data-release-automatic]').disabled = true;
    message.textContent = studioT(action === 'install' ? 'Firmware downloaden…' : 'GitHub controleren…');
  }
  try {
    const request = (operation, body) => api('POST','/studio/firmware/releases',{
      action:operation, panelId:card.dataset.panel, ...body,
    });
    let result = await request(action, extra);
    if (action === 'install') result = await request('state');
    if (action === 'configure' || action === 'disconnect') form.elements.token.value = '';
    if (action === 'check' && !result.configured) form.closest('details').open = true;
    if (action !== 'state' || card.dataset.writing !== 'true') showFirmwareRelease(card, result);
    if (['check','configure','disconnect'].includes(action) && typeof adoptFirmwareNoticeCatalogue==='function')
      adoptFirmwareNoticeCatalogue(result);
    return true;
  } catch (error) {
    if (card.isConnected && (action !== 'state' || card.dataset.writing !== 'true')) message.textContent = studioT(error.message);
  } finally {
    if (action === 'state') delete card.dataset.loading;
    else {
      delete card.dataset.writing;
      check.disabled = install.disabled = disconnect.disabled = form.elements.token.disabled =
        save.disabled = false;
      if (!card.dataset.loaded) void refreshFirmwareRelease();
      else if (card.querySelector('[data-release-automatic]').disabled && action==='automatic') void refreshFirmwareRelease();
    }
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('#firmware-release button[data-release-action]');
  if (button && !button.disabled) void refreshFirmwareRelease(button.dataset.releaseAction,{version:button.dataset.version,assetId:Number(button.dataset.assetId)||undefined});
});

document.addEventListener('submit', event => {
  const form = event.target.closest('[data-release-settings]');
  if (!form) return;
  event.preventDefault();
  void refreshFirmwareRelease('configure',{token:form.elements.token.value.trim()});
});

document.addEventListener('change', event => {
  if (event.target.matches('[data-release-automatic]')) {
    void refreshFirmwareRelease('automatic',{automatic:event.target.checked}).then(saved => {
      if (!saved) void refreshFirmwareRelease();
    });
  }
});

studioPoll(refreshFirmwareRelease, 3000);
