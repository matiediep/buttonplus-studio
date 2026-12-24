'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const repo = path.resolve(__dirname, '..');
const homey = path.join(repo, 'homey-app');
const desktop = path.join(repo, 'standalone-studio');
const upstream = path.join(repo, 'Docs/third-party-licenses');
const read = file => fs.readFileSync(file, 'utf8');
const readJson = file => JSON.parse(read(file));
const escape = text => String(text).replace(/[&<>"]/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
})[char]);
const isNotice = name => /^(licen[sc]e|copying|notice|copyright)([._-]|$)/i.test(name);
const heading = (title, terms, body) => `<details><summary>${escape(title)} · ${escape(terms)}</summary>${body}</details>`;
const textBlock = file => `<pre>${escape(read(file))}</pre>`;

const npmNoticeSources = {
  '@resvg/resvg-wasm@2.6.2': path.join(upstream, 'Resvg-MPL-2.0.txt'),
  'backo2@1.0.2': path.join(upstream, 'backo2-MIT.txt'),
  'component-bind@1.0.0': path.join(upstream, 'component-bind-MIT.txt'),
  'component-inherit@0.0.3': path.join(upstream, 'component-inherit-MIT.txt'),
  'has-cors@1.1.0': path.join(upstream, 'has-cors-MIT.txt'),
  'indexof@0.0.1': path.join(upstream, 'indexof-MIT.txt'),
  'isarray@2.0.1': path.join(upstream, 'isarray-MIT.txt'),
  'lazy-val@1.0.5': path.join(upstream, 'lazy-val-MIT.txt'),
  'tr46@0.0.3': path.join(upstream, 'tr46-MIT.txt'),
  'data-uri-to-buffer@4.0.1': path.join(upstream, 'data-uri-to-buffer-MIT.txt'),
};

function npmNotices(root) {
  const packages = readJson(path.join(root, 'package-lock.json')).packages;
  // The architecture packages contain the native binaries from the same resvg-js release.
  const resvgBinaries = packages['node_modules/@resvg/resvg-js']?.optionalDependencies ?? {};
  const seen = new Set();
  const notices = [];

  for (const [location, locked] of Object.entries(packages)) {
    if (!location.startsWith('node_modules/') || locked.dev) continue;
    if (Object.hasOwn(resvgBinaries, location.slice('node_modules/'.length))) continue;
    // Local links store their dependency scope on the target in npm lockfiles.
    const expected = locked.link ? packages[locked.resolved] : locked;
    if (expected.dev) continue;
    const directory = path.join(root, location);
    const pkg = readJson(path.join(directory, 'package.json'));
    if (pkg.version !== expected.version) {
      throw new Error(`${location}: expected ${expected.version}, found ${pkg.version}; run npm ci`);
    }
    const label = `${pkg.name}@${pkg.version}`;
    if (seen.has(label)) continue;
    seen.add(label);

    const files = fs.readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && isNotice(entry.name))
      .map(entry => path.join(directory, entry.name)).sort();
    if (['vendor/parseuri-compat', 'file:vendor/parseuri-compat'].includes(locked.resolved)) {
      files.push(path.join(homey, 'LICENSE'));
    }
    if (npmNoticeSources[label]) files.push(npmNoticeSources[label]);
    if (!files.length) throw new Error(`Find the upstream license notice for ${label}`);

    const source = ['@resvg/resvg-wasm@2.6.2', '@resvg/resvg-js@2.6.2'].includes(label)
      ? '<p>Corresponding source: <a href="https://github.com/yisibl/resvg-js/tree/v2.6.2" target="_blank" rel="noopener noreferrer">resvg-js v2.6.2</a></p>'
      : '';
    notices.push({ label, html: heading(label, pkg.license ?? locked.license ?? 'See notice', source + files.map(textBlock).join('')) });
  }
  return notices.sort((a, b) => a.label.localeCompare(b.label, 'en')).map(notice => notice.html).join('\n');
}

function assetNotices(isDesktop) {
  const assets = [
    ['Button+ Studio', 'GPL-3.0', 'homey-app/LICENSE'],
    ['Inter', 'OFL-1.1', 'homey-app/settings/fonts/Inter-OFL.txt'],
    ['Inter Tight', 'OFL-1.1', 'homey-app/settings/fonts/Inter-Tight-OFL.txt'],
    ['Roboto', 'OFL-1.1', 'homey-app/settings/fonts/Roboto-OFL.txt'],
    ['Roboto Condensed', 'OFL-1.1', 'Docs/third-party-licenses/Roboto-Condensed-OFL.txt'],
    ['Studio Button Glyphs', 'OFL-1.1', 'homey-app/lib/StudioButtonGlyphs-OFL.txt'],
    ['Noto Color Emoji and Unicode Emoji 18.0', 'OFL-1.1 and Unicode-3.0', 'homey-app/lib/native/emoji-LICENSE.txt'],
    ['NanoSVG (panel firmware)', 'zlib', 'native-v2/main/third_party/nanosvg-LICENSE.txt'],
    ['littlefs (panel firmware)', 'BSD-3-Clause', 'native-v2/main/third_party/littlefs/LICENSE.md'],
  ];
  if (!isDesktop) {
    assets.push(
      ['DM Sans', 'OFL-1.1', 'Docs/third-party-licenses/DM-Sans-OFL.txt'],
      ['Manrope', 'OFL-1.1', 'Docs/third-party-licenses/Manrope-OFL.txt'],
    );
  }
  if (isDesktop) {
    const electron = readJson(path.join(desktop, 'node_modules/electron/package.json'));
    const declared = readJson(path.join(desktop, 'package-lock.json')).packages['node_modules/electron'];
    if (electron.version !== declared.version) throw new Error('Run npm ci in standalone-studio');
    assets.push(
      [`Electron@${electron.version}`, 'MIT', 'standalone-studio/node_modules/electron/dist/LICENSE'],
      ['Espressif esptool', 'GPL-2.0-or-later', 'standalone-studio/vendor/esptool-native/LICENSE-esptool'],
    );
  }
  return assets.map(([name, terms, file]) => heading(name, terms, textBlock(path.join(repo, file)))).join('\n');
}

function windowsUsbNotices() {
  const directory = path.join(desktop, 'vendor/esptool-native/win32-x64');
  const python = heading('Python (Windows USB worker)', 'PSF', textBlock(path.join(directory, 'LICENSE.txt')));
  const notices = fs.readdirSync(directory).filter(name => name.endsWith('.dist-info')).sort().map(name => {
    const info = path.join(directory, name);
    const files = fs.readdirSync(info, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && isNotice(entry.name))
      .map(entry => path.join(entry.parentPath, entry.name)).sort();
    if (name === 'pyserial-3.5.dist-info') files.push(path.join(upstream, 'pySerial-BSD.txt'));
    if (!files.length) throw new Error(`Find the USB dependency license notice for ${name}`);
    return heading(name.replace(/\.dist-info$/, ''), 'Windows USB worker', files.map(textBlock).join(''));
  });
  return python + notices.join('\n');
}

function componentNotices(directory, inventory) {
  return inventory.components.map(component => heading(component.name, component.license,
    component.files.map(file => textBlock(path.join(directory, file))).join(''))).join('\n');
}

function macUsbNotices() {
  const directory = path.join(upstream, 'macos-usb');
  const inventory = readJson(path.join(directory, 'inventory.json'));
  const worker = path.join(desktop, 'vendor/esptool-native/darwin-arm64/esptool-worker');
  const digest = createHash('sha256').update(fs.readFileSync(worker)).digest('hex');
  if (digest !== inventory.workerSha256) throw new Error('Review the license inventory for the new macOS USB worker');
  return componentNotices(directory, inventory);
}

function licensePage(root, isDesktop) {
  const sdk = path.join(upstream, 'esp-idf-5.5.6');
  const sdkInventory = readJson(path.join(sdk, 'inventory.json'));
  const desktopRuntime = isDesktop
    ? '<p>The Desktop distribution also includes <code>LICENSE.electron.txt</code> and <code>LICENSES.chromium.html</code> with runtime notices.</p>'
    : '';
  return `<!doctype html>
<!-- Generated by scripts/sync-studio-licenses.cjs. -->
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Button+ Studio licenses</title>
<style>
body{font:14px system-ui,sans-serif;margin:12px;color:#1b2931}
summary{padding:8px 4px;cursor:pointer;overflow-wrap:anywhere}
details+details{border-top:1px solid #e3e8eb}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6f8;padding:12px}
a{color:#126c58}
h2{font-size:16px}
</style></head><body>
<h2>Production npm packages</h2>
${npmNotices(root)}
<h2>Other bundled components and assets</h2>
${desktopRuntime}
${assetNotices(isDesktop)}
<h2>Panel firmware SDK · ${escape(sdkInventory.idfVersion)}</h2>
${componentNotices(sdk, sdkInventory)}
${isDesktop ? `<h2>macOS USB worker</h2>
${macUsbNotices()}
<h2>Windows USB worker</h2>
${windowsUsbNotices()}` : ''}
</body></html>
`;
}

const pages = [
  [path.join(homey, 'settings/third-party-licenses.html'), licensePage(homey, false)],
];
if (!process.argv.includes('--homey')) {
  pages.push([path.join(desktop, 'vendor/studio/settings/third-party-licenses.html'), licensePage(desktop, true)]);
}

for (const [file, contents] of pages) {
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(file) || read(file) !== contents) {
      console.error(`Outdated license page: ${path.relative(repo, file)}`);
      process.exitCode = 1;
    }
  } else {
    fs.writeFileSync(file, contents);
  }
}
