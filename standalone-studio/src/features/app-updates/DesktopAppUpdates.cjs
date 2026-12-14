'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {load} = require('js-yaml');

const CHECK_INTERVAL = 24 * 60 * 60 * 1000;
const RELEASES = 'https://github.com/matiediep/buttonplus-studio/releases';
const RELEASE_API = 'https://api.github.com/repos/matiediep/buttonplus-studio/releases';
const DESKTOP_TAG = /^(?:desktop-v|studio-\d{4}-\d{2}-\d{2}-desktop-)(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;

/** Orders the numeric Desktop versions used in both release channels. */
function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

/** Locates the newest eligible Desktop release using the public GitHub release flags. */
async function desktopRelease(channel, platform, fetchRelease) {
  const metadata = platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml';
  const installer = platform === 'darwin' ? MAC_ZIP : WINDOWS_INSTALLER;
  const response = await fetchRelease(RELEASE_API + '?per_page=30', {
    headers: {Accept: 'application/vnd.github+json'},
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Unable to read Button+ Studio releases.');
  const releases = await response.json();
  if (!Array.isArray(releases)) throw new Error('Invalid Button+ Studio release list.');
  let offer;
  for (const release of releases) {
    const tag = release?.tag_name;
    const match = typeof tag === 'string' && DESKTOP_TAG.exec(tag);
    if (!match || release.draft !== false || typeof release.prerelease !== 'boolean' || !Array.isArray(release.assets)) continue;
    if (channel === 'regular' && release.prerelease) continue;
    if (![metadata, installer].every(name => release.assets.some(asset => asset?.name === name && asset.state === 'uploaded'))) continue;
    const version = match.slice(1).join('.');
    if (!offer || compareVersions(version, offer.version) > 0) {
      offer = {version, feed: RELEASES + '/download/' + tag};
    }
  }
  return offer;
}
const MAC_ZIP = 'ButtonPlus-Studio-Desktop-Mac-arm64.zip';
const MAC_DMG = 'ButtonPlus-Studio-Desktop-Mac-arm64.dmg';
const WINDOWS_INSTALLER = 'ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe';

/** Restricts the update manifest to numeric versions and the release's platform asset filenames. */
function verifiedOffer(info, platform) {
  const required = platform === 'darwin' ? MAC_ZIP : WINDOWS_INSTALLER;
  const allowed = platform === 'darwin' ? [MAC_ZIP, MAC_DMG] : [WINDOWS_INSTALLER];
  const files = info?.files;
  if (!/^\d+\.\d+\.\d+$/.test(info?.version) || !Array.isArray(files) || files.length > allowed.length ||
      !files.some(file => file?.url === required) || !files.every(file =>
        allowed.includes(file?.url) && /^[A-Za-z0-9+/]{86}==$/.test(file.sha512))) {
    throw Object.assign(new Error('Invalid Desktop update manifest.'), {code: 'INVALID_DESKTOP_UPDATE_MANIFEST'});
  }
  return info.version;
}

/** Owns the local update preference and serializes checks and downloads for the Desktop lifecycle. */
class DesktopAppUpdates {
  constructor({updater, directory, version, downloadOnly = false, notify, log, platform = process.platform, now = Date.now, fetchRelease = globalThis.fetch}) {
    this.updater = updater;
    this.preference = path.join(directory, 'app-updates.json');
    this.notify = notify;
    this.log = log;
    this.now = now;
    this.platform = platform;
    this.fetchRelease = fetchRelease;
    this.state = {version, channel: 'regular', automaticAtStartup: false, phase: updater ? 'idle' : 'unsupported',
      downloadOnly, available: null, updated: false, checkedAt: null, progress: null};
    if (!updater) return;
    // The updater may log HTTP headers. Use failed() for sanitized diagnostics.
    updater.logger = null;
    updater.autoDownload = false;
    updater.requestHeaders = {'x-user-staging-id': 'buttonplus-studio-desktop'};
    updater.autoInstallOnAppQuit = false;
    updater.autoRunAppAfterInstall = false;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;
    updater.disableDifferentialDownload = true;
    updater.on('download-progress', ({percent}) => {
      const progress = Math.floor(percent);
      if (progress !== this.state.progress) this.update({progress});
    });
    updater.on('error', error => {
      if (this.state.phase === 'installing') this.failed(error);
    });
  }

  /** Loads the setting before update controls can accept input. */
  async loadPreference() {
    if (!this.updater) return;
    let saved;
    try {
      saved = JSON.parse(await fs.readFile(this.preference, 'utf8'));
      this.update({channel: saved.channel === 'beta' ? 'beta' : 'regular',
        automaticAtStartup: saved.automaticAtStartup === true});
    } catch (error) {
      if (error.code !== 'ENOENT') this.log('Unable to read Desktop update preferences.');
    }
    const lastVersion = saved?.lastVersion;
    if (lastVersion === this.state.version) return;
    try {
      await this.savePreference({updated: typeof lastVersion === 'string' &&
        /^\d+\.\d+\.\d+$/.test(lastVersion) && compareVersions(this.state.version, lastVersion) > 0});
    } catch {
      this.log('Unable to record the running Desktop version.');
    }
  }

  /** Schedules one check at launch and every 24 hours while Studio runs. */
  start() {
    if (!this.updater || this.stopped || this.timer) return;
    void this.checkAndStage();
    this.timer = setInterval(() => void this.checkAndStage(), CHECK_INTERVAL);
    this.timer.unref();
  }

  /** Prepares an opted-in update without interrupting the editor. */
  async checkAndStage() {
    await this.check();
    return this.state.automaticAtStartup ? this.download() : this.status();
  }

  /** Allows a normal quit to install only an already downloaded update. */
  shouldInstallOnQuit() {
    return this.state.automaticAtStartup && this.state.phase === 'ready';
  }

  /** Returns only the information the renderer needs to display the update status. */
  status() {
    return {...this.state};
  }

  /** Saves a Desktop-only preference atomically before making the change effective. */
  async setAutomaticAtStartup(enabled) {
    if (!this.updater || this.state.downloadOnly || typeof enabled !== 'boolean') {
      throw new Error('Invalid Desktop startup update preference.');
    }
    const status = await this.savePreference({automaticAtStartup: enabled});
    if (enabled && status.phase === 'available') void this.download();
    return status;
  }

  /** Changes the Desktop channel and discards any offer from the previous channel. */
  async setChannel(channel) {
    if (!this.updater || !['regular', 'beta'].includes(channel)) throw new Error('Invalid Desktop update channel.');
    if (channel === this.state.channel) return this.status();
    if (this.checking || this.downloading || this.state.phase === 'installing') {
      throw new Error('Wait for the current update action.');
    }
    await this.savePreference({channel, phase: 'idle', available: null, checkedAt: null, progress: null});
    return this.checkAndStage();
  }

  /** Commits the channel and startup preference together before making them effective. */
  async savePreference(fields) {
    if (this.setting) throw new Error('Desktop update preference is already being saved.');
    this.setting = true;
    const temp = this.preference + '.' + randomUUID();
    try {
      const {channel, automaticAtStartup} = {...this.state, ...fields};
      await fs.writeFile(temp, JSON.stringify({channel, automaticAtStartup, lastVersion: this.state.version}) + '\n', {mode: 0o600, flag: 'wx'});
      await fs.rename(temp, this.preference);
      this.update(fields);
    } finally {
      this.setting = false;
      await fs.rm(temp, {force: true}).catch(() => {});
    }
    return this.status();
  }

  /** Checks for a newer release in the selected channel and reuses an in-progress request. */
  async check() {
    if (!this.updater || this.stopped || ['installing', 'ready'].includes(this.state.phase)) return this.status();
    if (this.checking) return this.checking;
    if (this.downloading || this.setting) return this.status();
    this.checking = Promise.resolve().then(async () => {
      this.update({phase: 'checking', available: null});
      try {
        const offer = await desktopRelease(this.state.channel, this.platform, this.fetchRelease);
        let available = null;
        if (offer && compareVersions(offer.version, this.state.version) > 0) {
          this.updater.setFeedURL({provider: 'generic', url: offer.feed});
          this.updater.allowDowngrade = false;
          const result = await this.updater.checkForUpdates();
          if (result?.isUpdateAvailable) {
            available = verifiedOffer(result.updateInfo, this.platform);
            if (available !== offer.version) throw new Error('Desktop release version mismatch.');
          }
        }
        const phase = available ? 'available' : 'current';
        this.update({phase, available, checkedAt: this.now()});
      } catch (error) {
        this.failed(error);
      }
      return this.status();
    }).finally(() => { this.checking = null; });
    return this.checking;
  }

  /** Downloads the verified native package into the updater's local cache. */
  async download() {
    if (this.downloading) return this.downloading;
    if (this.stopped || this.setting || this.state.downloadOnly || this.state.phase !== 'available') return this.status();
    this.downloading = Promise.resolve().then(async () => {
      this.update({phase: 'downloading', progress: 0});
      try {
        await this.updater.downloadUpdate();
        this.update({phase: 'ready', progress: null});
      } catch (error) {
        this.failed(error);
      }
      return this.status();
    }).finally(() => { this.downloading = null; });
    return this.downloading;
  }

  /** Hands a verified package to the installer, reopening Studio after a manual install. */
  install(restart = false) {
    if (this.setting || this.state.phase !== 'ready') return;
    this.update({phase: 'installing'});
    // Squirrel starts its own quit asynchronously. NSIS signals its installer handoff.
    this.installTimeout = setTimeout(() => {
      this.failed({code: 'UPDATE_INSTALL_HANDOFF_TIMEOUT'});
    }, 60_000);
    this.installTimeout.unref();
    try {
      this.updater.autoRunAppAfterInstall = restart;
      this.updater.quitAndInstall(true, restart);
    } catch (error) {
      this.failed(error);
    }
  }

  /** Releases the background timer when the app shuts down. */
  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    clearTimeout(this.installTimeout);
  }

  /** Records diagnostic codes without exposing remote response text or download URLs. */
  failed(error) {
    clearTimeout(this.installTimeout);
    const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,80}$/.test(error.code) ? error.code : 'UPDATE_FAILED';
    this.log('Desktop update: ' + code);
    this.update({phase: 'error', progress: null});
  }

  /** Sends a fresh snapshot after a state transition. */
  update(fields) {
    Object.assign(this.state, fields);
    if (!this.stopped) this.notify(this.status());
  }
}

/** Reads the publisher pin that electron-builder derives from the Windows signing certificate. */
async function hasWindowsUpdatePublisher(resourcesPath) {
  try {
    const {publisherName} = load(await fs.readFile(path.join(resourcesPath, 'app-update.yml'), 'utf8'));
    const names = Array.isArray(publisherName) ? publisherName : [publisherName];
    return names.some(name => typeof name === 'string' && name.trim().length > 0);
  } catch {
    return false;
  }
}

/** Selects the installation path supported by the installed Desktop package. */
async function canInstallDesktopUpdates({platform, withoutDistributionCertificate, portable, resourcesPath}) {
  if (platform === 'darwin') {
    if (withoutDistributionCertificate) return false;
    return fs.access(path.join(resourcesPath, 'app-update.yml')).then(() => true, () => false);
  }
  if (platform !== 'win32' || portable) return false;
  return withoutDistributionCertificate || await hasWindowsUpdatePublisher(resourcesPath);
}

module.exports = {DesktopAppUpdates, hasWindowsUpdatePublisher, canInstallDesktopUpdates};
