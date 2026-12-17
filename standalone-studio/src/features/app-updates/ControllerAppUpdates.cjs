'use strict';

const fetch = require('../../../vendor/studio/lib/StudioFetch');
const {compareVersions} = require('./release-version.cjs');

const homeyApp = 'nl.tielemanbeheer.buttonplus.studio';
const homeyCatalogue = `https://apps-api.athom.com/api/v1/app/${homeyApp}`;
const assistantCatalogue = 'https://api.github.com/repos/matiediep/buttonplus-studio-home-assistant/releases?per_page=30';
const assistantPackage = 'ButtonPlus-Studio-Home-Assistant.zip';
const controllerInterval = 5 * 60 * 1000;
const releaseInterval = 24 * 60 * 60 * 1000;
const versionPattern = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

/** Select the highest supported app version from a platform's published catalogue. */
function availableControllerVersion(platform, payload, channel) {
  const versions = platform === 'homey'
    ? payload?.id === homeyApp ? [payload.liveVersion, ...(channel === 'beta' ? [payload.testVersion] : [])] : []
    : Array.isArray(payload) ? payload.filter(release =>
      release?.draft === false && (release.prerelease === false || channel === 'beta' && release.prerelease === true) &&
      release.assets?.some?.(asset => asset?.name === assistantPackage && asset.state === 'uploaded')
    ).map(release => release.tag_name) : [];
  return versions.filter(version => typeof version === 'string' && versionPattern.test(version))
    .sort((left,right) => compareVersions(right,left))[0];
}

/** Read update information only. Connection adapters retain ownership of credentials. */
class ControllerAppUpdates {
  constructor(platforms, options = {}) {
    this.platforms = platforms;
    this.fetch = options.fetch || fetch;
    this.now = options.now || Date.now;
    this.releases = new Map();
    this.installed = new Map();
  }

  /** Share the existing per-connection cache even when the release catalogue is offline. */
  async installedVersion(platform) {
    if (!Object.hasOwn(this.platforms,platform)) return;
    const adapter=this.platforms[platform], connection=adapter.connection();
    if (!connection) return;
    const value=await this.cached(this.installed,platform,connection,controllerInterval,adapter.version);
    if (connection===adapter.connection() && typeof value==='string' && versionPattern.test(value)) return value;
  }

  /** Return current and offered versions for linked controllers with known release information. */
  async status(channel) {
    return (await Promise.all(Object.entries(this.platforms).map(async ([platform,adapter]) => {
      const connection = adapter.connection();
      if (!connection) {
        this.installed.delete(platform);
        this.releases.delete(platform);
        return null;
      }
      const [installed, release] = await Promise.all([
        this.installedVersion(platform),
        this.cached(this.releases,platform,platform,releaseInterval,()=>this.catalogue(platform)),
      ]);
      if (connection !== adapter.connection() || typeof installed !== 'string' || !versionPattern.test(installed)) return null;
      const available = channel === 'beta' ? release?.beta : release?.regular;
      return available && compareVersions(available,installed) > 0
        ? {platform,installed,available} : null;
    }))).filter(Boolean);
  }

  /** Coalesce concurrent checks and expire values at their independent refresh intervals. */
  cached(cache, platform, scope, interval, read) {
    const cached = cache.get(platform);
    if (cached?.scope === scope && cached.until > this.now()) return cached.result;
    const entry = {scope,until:Infinity};
    entry.result = Promise.resolve().then(read).then(value => {
      entry.until = this.now() + interval;
      return value;
    }, () => {
      entry.until = this.now() + controllerInterval;
      return undefined;
    });
    cache.set(platform,entry);
    return entry.result;
  }

  /** Fetch a bounded public catalogue without sending any controller identifiers or tokens. */
  async catalogue(platform) {
    const url = platform === 'homey' ? homeyCatalogue : assistantCatalogue;
    const response = await this.fetch(url,{
      headers:{Accept:'application/json'},redirect:'error',size:1024*1024,signal:AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Controller release catalogue unavailable.');
    const payload = await response.json();
    return {regular:availableControllerVersion(platform,payload,'regular'),
      beta:availableControllerVersion(platform,payload,'beta')};
  }
}

module.exports = {ControllerAppUpdates};
