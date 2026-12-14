'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {bundledFirmware, legacyUsbFirmware} = require('../src/bundled-firmware.cjs');

module.exports = async function bundleFirmware(context) {
  if (context?.electronPlatformName === 'win32') {
    const engine = path.join(__dirname, '../vendor/esptool-native/win32-x64');
    const manifest = JSON.parse(fs.readFileSync(path.join(engine, 'bundle-manifest.json'), 'utf8'));
    const pythonVersion = /^(\d+)\.(\d+)\.\d+$/.exec(manifest.python);
    if (!pythonVersion || manifest.platform !== 'win32-x64') throw new Error('Invalid Windows USB engine manifest');
    const python = 'python' + pythonVersion[1] + pythonVersion[2];
    for (const name of ['python.exe', python+'.dll', python+'.zip', python+'._pth', 'esptool-worker.py', 'esptool/__init__.py', 'serial/serialwin32.py']) {
      if (!fs.existsSync(path.join(engine, name))) throw new Error(`Incomplete Windows USB engine: ${name}`);
    }
    const hash = require('node:crypto').createHash('sha256');
    hash.update(fs.readFileSync(path.join(engine, 'esptool-worker.py')));
    if (hash.digest('hex') !== manifest.workerSha256 || !fs.readFileSync(path.join(engine, 'esptool-worker.py')).equals(fs.readFileSync(path.join(__dirname, '../native-tools/esptool-worker.py')))) throw new Error('Windows USB worker differs from the shared source');
  }
  const release = bundledFirmware();
  const starter = legacyUsbFirmware();
  console.log(`Bundled signed Studio network firmware ${release.version}, USB starter ${starter.version}`);
};
