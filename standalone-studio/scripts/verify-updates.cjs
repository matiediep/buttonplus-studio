'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {load, dump} = require('js-yaml');
const {extractFile} = require('@electron/asar');
const {canInstallDesktopUpdates} = require('../src/features/app-updates/DesktopAppUpdates.cjs');
const {build, version, name} = require('../package.json');

/** Supply the normal generic feed before signing a Mac directory build, which has no installer target. */
function prepareMacUpdates(resources, packager) {
  const file = path.join(resources, 'app-update.yml');
  if (fs.existsSync(file)) return;
  const {provider, url} = packager.config.publish;
  fs.writeFileSync(file, dump({provider, url, updaterCacheDirName: packager.appInfo.updaterCacheDirName}), {flag: 'wx'});
}

/** Check the packaged metadata and the same installation decision used by Electron main. Never repair a release. */
async function verifyUpdates(resourcesPath, platform, localBuild = false) {
  if (!['darwin', 'win32'].includes(platform)) throw new Error('Expected darwin or win32');
  const file = path.join(resourcesPath, 'app-update.yml');
  if (!fs.lstatSync(file).isFile()) throw new Error('Expected a regular app-update.yml');
  const config = load(fs.readFileSync(file, 'utf8'));
  if (config?.provider !== 'generic' || config.url !== build.publish.url ||
      config.updaterCacheDirName !== name + '-updater') throw new Error('Invalid Desktop app-update.yml');
  const pkg = JSON.parse(extractFile(path.join(resourcesPath, 'app.asar'), 'package.json'));
  if (pkg.name !== name || pkg.version !== version) throw new Error('Unexpected packaged Desktop name or version');
  const withoutDistributionCertificate = pkg.manualDesktopUpdates === true;
  if (platform === 'darwin' && localBuild !== withoutDistributionCertificate) {
    throw new Error('Mac signing mode does not match the packaged update policy');
  }
  const installable = await canInstallDesktopUpdates({platform, resourcesPath, withoutDistributionCertificate, portable: false});
  if (platform === 'win32' && withoutDistributionCertificate) {
    if (installable) throw new Error('Unsigned Windows package must use manual downloads');
    console.log('Verified manual Windows downloads', version);
    return;
  }
  if (!installable && !localBuild) {
    throw new Error('Desktop package cannot install updates');
  }
  console.log('Verified Desktop update metadata', platform, version, installable ? 'installer' : 'local check only');
}

if (require.main === module) {
  const [, , platform, resources] = process.argv;
  verifyUpdates(resources, platform).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = {prepareMacUpdates, verifyUpdates};
