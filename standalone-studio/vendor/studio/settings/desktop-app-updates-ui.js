'use strict';

let studioControllerUpdates = [];
let controllerUpdateRequest;

/** Expose controller updates to the shared header without putting actions in Desktop. */
function controllerUpdateRows() {
  return studioControllerUpdates.map(({platform,installed,available})=>{
    const homey = platform === 'homey';
    return {
      text:studioT(homey ? 'Button+ Studio op Homey kan worden bijgewerkt van ⟦0⟧ naar ⟦1⟧.' :
        'Button+ Studio in Home Assistant kan worden bijgewerkt van ⟦0⟧ naar ⟦1⟧.',{0:installed,1:available}),
      instruction:studioT(homey ? 'Werk bij in Homey.' : 'Werk bij via Instellingen → Updates in Home Assistant.'),
    };
  });
}

/** Read the Desktop controller cache after startup and independently of navigation. */
function refreshControllerUpdates() {
  if (!window.desktopStudio?.appUpdate || controllerUpdateRequest) return;
  controllerUpdateRequest = window.desktopStudio.appUpdate('controller-status')
    .then(status=>{
      studioControllerUpdates=Array.isArray(status) ? status : [];
      if(typeof renderStudioUpdateBanner==='function')renderStudioUpdateBanner();
    }).catch(()=>{}).finally(()=>{controllerUpdateRequest=null;});
}

if (window.desktopStudio?.appUpdate) {
  let appUpdateStatus;
  let appUpdateActionPending = false;
  let announcedUpdate = false;
  const renderStudio = render;
  const renderConfiguration = configurationView;
  const renderManagement = managementConfigurationView;

  /** Reattaches the update shortcut whenever Studio redraws its version footer. */
  render = function () {
    renderStudio();
    renderUpdateShortcut();
  };

  /** Shows the available update next to the version and announces a confirmed upgrade once. */
  function renderUpdateShortcut() {
    const footer = document.querySelector('.desktop-sidebar-version');
    if (!footer) return;
    let shortcut = footer.querySelector('[data-desktop-update-action="open"]');
    if (appUpdateStatus?.available && !shortcut) {
      shortcut = document.createElement('button');
      shortcut.type = 'button';
      shortcut.className = 'desktop-update-shortcut';
      shortcut.dataset.desktopUpdateAction = 'open';
      footer.append(shortcut);
    }
    if (!appUpdateStatus?.available) shortcut?.remove();
    else shortcut.textContent = studioT('New version');
    if (appUpdateStatus?.updated && !announcedUpdate) {
      announcedUpdate = true;
      toast(studioT('Your version updated.'));
    }
  }

  /** Opens the Desktop app update tab from the current workspace. */
  function openAppUpdates() {
    view = 'configuration';
    infoGuide = '';
    configurationSection = 'appUpdates';
    render();
    window.scrollTo({top: 0, behavior: 'instant'});
    document.getElementById('configuration-tab-appUpdates')?.focus({preventScroll: true});
  }

  /** Adds a Desktop-specific configuration tab using the existing keyboard navigation. */
  configurationView = function () {
    const title = esc(studioT('App updates'));
    const selected = configurationSection === 'appUpdates';
    const tab = `<button role="tab" id="configuration-tab-appUpdates" aria-controls="configuration-tab-panel"
       aria-selected="${selected}" tabindex="${selected ? 0 : -1}" data-action="configuration-section"
       data-value="appUpdates" class="${selected ? 'active' : ''}"><span aria-hidden="true">↥</span>
       <span><strong>${title}</strong></span></button>`;
    return renderConfiguration().replace('<button role="tab" id="configuration-tab-firmware"', tab + '$&');
  };

  /** Renders the app update panel independently of the selected panel controller. */
  managementConfigurationView = function () {
    if (configurationSection !== 'appUpdates') return renderManagement();
    const update = appUpdateStatus;
    const label = {
      idle: 'Checking for app updates…', checking: 'Checking for app updates…',
      current: 'Button+ Studio Desktop is up to date.',
      available: 'Version ⟦0⟧ is available.', error: 'The app update could not be completed. Try checking again.',
      downloading: 'Downloading version ⟦0⟧… ⟦1⟧%', installing: 'Preparing to install the app update…',
      ready: 'Version ⟦0⟧ is ready to install.',
      unsupported: 'App updates are available in installed macOS and Windows builds.'
    }[update?.phase || 'idle'];
    const pending = appUpdateActionPending || ['checking', 'downloading', 'installing'].includes(update?.phase);
    const version = update?.version || '—';
    const date = update?.checkedAt ? new Date(update.checkedAt).toLocaleString(document.documentElement.lang) : '—';
    const text = value => esc(studioT(value));
    const status = esc(studioT(label, {0: update?.available || '', 1: update?.progress ?? 0}));
    const settings = update?.downloadOnly || update?.phase === 'unsupported' ? '' : `
      <label class="configuration-switch"><span><strong>${text('Install updates automatically when Studio closes')}</strong></span>
        <input type="checkbox" id="desktop-app-update-startup" ${update?.automaticAtStartup ? 'checked' : ''}
          ${!update || appUpdateActionPending || update.phase === 'installing' ? 'disabled' : ''}>
      </label>`;
    const channel = update?.channel || 'regular';
    const channelControl = update?.phase === 'unsupported' ? '' : `
      <label class="field"><span>${text('Update channel')}</span>
        <select id="desktop-app-update-channel" ${!update || pending ? 'disabled' : ''}>
          <option value="regular" ${channel === 'regular' ? 'selected' : ''}>${text('Regular')}</option>
          <option value="beta" ${channel === 'beta' ? 'selected' : ''}>${text('Beta')}</option>
        </select>
      </label>`;
    const betaControllers = channel !== 'beta' ? '' : configurationCard('↥', text('Controller beta updates'), '', `
      <p>${text('Join Homey Test or enable Pre-release for Button+ Studio in the Home Assistant Marketplace.')}</p>
      <div class="row desktop-controller-update-links">
        <button data-desktop-update-action="open-homey-beta">${text('Open Homey Test')}</button>
        <a href="https://homey.app/apps/" target="_blank" rel="noopener noreferrer">${text('Open Homey App Store')}</a>
        <button data-desktop-update-action="open-ha-beta">${text('Open Home Assistant updates')}</button>
      </div>`);
    const canInstall = !update?.downloadOnly && ['available', 'ready'].includes(update?.phase);
    return `<div class="configuration-section-heading"><h2>${text('App updates')}</h2></div>
      ${configurationCard('↥', text('Button+ Studio Desktop'), '', `
        <dl class="connection-details">
          <div><dt>${text('Installed version')}</dt><dd>${esc(version)}</dd></div>
          <div><dt>${text('Available version')}</dt><dd>${esc(update?.available || '—')}</dd></div>
          <div><dt>${text('Last update check')}</dt><dd>${esc(date)}</dd></div>
        </dl>
        ${channelControl}
        ${settings}
        <p role="status">${status}</p>
        ${update?.downloadOnly && update.phase === 'available'
          ? `<p>${text('Automatic app updates require a compatible installation.')}</p>` : ''}
        <div class="row">
          <button data-desktop-update-action="check" ${!update || pending || update.phase === 'unsupported' ? 'disabled' : ''}>${text('Check now')}</button>
          ${canInstall ? `<button class="primary" data-desktop-update-action="install" ${pending ? 'disabled' : ''}>${text('Update now')}</button>` : ''}
        </div>`)}${betaControllers}`;
  };

  /** Refreshes only the visible app update controls and restores their keyboard focus. */
  function renderAppUpdateStatus(status) {
    const channelChanged=status?.channel && status.channel!==appUpdateStatus?.channel;
    if (status) appUpdateStatus = status;
    if(channelChanged)refreshControllerUpdates();
    renderUpdateShortcut();
    const panel = document.getElementById('configuration-tab-panel');
    if (panel?.getAttribute('aria-labelledby') !== 'configuration-tab-appUpdates') return;
    const focused = document.activeElement;
    const selector = ['desktop-app-update-startup', 'desktop-app-update-channel'].includes(focused?.id) ? '#' + focused.id :
      focused?.dataset.desktopUpdateAction ? `[data-desktop-update-action="${focused.dataset.desktopUpdateAction}"]` : null;
    panel.innerHTML = managementConfigurationView();
    if (selector) (panel.querySelector(selector)?.matches(':enabled') ? panel.querySelector(selector) :
      panel.querySelector('button:not(:disabled), input:not(:disabled), select:not(:disabled)'))?.focus();
  }

  /** Sends one update action to Electron and reflects its result in the current panel. */
  async function runAppUpdateAction(action, value) {
    if (appUpdateActionPending) return;
    appUpdateActionPending = true;
    renderAppUpdateStatus();
    try {
      await window.desktopStudio.appUpdate(action, value);
    } catch {
      toast(studioT('The app update could not be completed. Try checking again.'));
    } finally {
      appUpdateActionPending = false;
      renderAppUpdateStatus();
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-desktop-update-action]');
    if (!button) return;
    if (button.dataset.desktopUpdateAction === 'open') openAppUpdates();
    else void runAppUpdateAction(button.dataset.desktopUpdateAction);
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'desktop-app-update-channel') void runAppUpdateAction('channel', event.target.value);
    if (event.target.id === 'desktop-app-update-startup') void runAppUpdateAction('startup', event.target.checked);
  });
  studioPoll(refreshControllerUpdates,60*1000);
  window.desktopStudio.onAppUpdateStatus(renderAppUpdateStatus);
  void window.desktopStudio.appUpdate('status').then(status => {
    if (!appUpdateStatus) renderAppUpdateStatus(status);
  }).catch(() => renderAppUpdateStatus({phase: 'unsupported'}));
}
