'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {verifyPackage} = require('./firmware-package.cjs');

const bundleDirectory = path.join(__dirname, '../vendor/firmware');
// The initial USB installer can still write the vendor-compatible table.
const USB_STARTER_BUILD = 239;

function latestFirmware(directory, selectedBuild) {
  const releases = fs.readdirSync(directory).flatMap(name => {
    const match = /^Studio-0\.3\.([1-9]\d*)(?:-[\w-]+)?\.bpf$/.exec(name);
    const build = Number(match?.[1]);
    return match && (selectedBuild === undefined || build === selectedBuild) ? [{name, build}] : [];
  });
  const build = Math.max(...releases.map(release => release.build));
  if (!Number.isFinite(build)) throw new Error('No signed Studio firmware release found.');
  const latest = releases.filter(release => release.build === build).map(({name}) => {
    const release = verifyPackage(fs.readFileSync(path.join(directory, name)));
    if (release.build !== build) throw new Error(`Firmware version does not match ${name}.`);
    return release;
  });
  if (latest.some(release => !release.image.equals(latest[0].image))) {
    throw new Error(`Different firmware images use version ${latest[0].version}.`);
  }
  return latest[0];
}

let bundled;
function bundledFirmware() {
  return bundled ??= latestFirmware(path.join(__dirname, '../vendor/upgrade-firmware'), 369);
}

function legacyUsbFirmware() {
  return latestFirmware(bundleDirectory, USB_STARTER_BUILD);
}

module.exports = {bundleDirectory, bundledFirmware, legacyUsbFirmware, latestFirmware};
