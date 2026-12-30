'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {createPackage} = require('@electron/asar');
const {dump} = require('js-yaml');
const {prepareMacUpdates, verifyUpdates} = require('../scripts/verify-updates.cjs');
const {name, version, build} = require('../package.json');

/** Package a real manifest with the flags seen by Electron main. */
async function fixture(t, manualDesktopUpdates = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-update-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const src = path.join(root, 'src');
  fs.mkdirSync(src);
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({name, version, manualDesktopUpdates}));
  await createPackage(src, path.join(root, 'app.asar'));
  return root;
}

const appInfo = {updaterCacheDirName: name + '-updater'};
test('Mac directory build supplies the missing feed before signing, final inspection cannot repair it', async t => {
  const root = await fixture(t);
  const file = path.join(root, 'app-update.yml');
  await assert.rejects(verifyUpdates(root, 'darwin'), /app-update.yml/);
  prepareMacUpdates(root, {config: build, appInfo});
  await verifyUpdates(root, 'darwin');
  await assert.rejects(verifyUpdates(root, 'darwin', true), /signing mode/);
  fs.writeFileSync(file, 'provider: generic\nurl: https://example.invalid\n');
  prepareMacUpdates(root, {config: build, appInfo});
  await assert.rejects(verifyUpdates(root, 'darwin'), /Invalid Desktop/);
});

test('local Mac is check-only and fails the final Mac release check', async t => {
  const root = await fixture(t, true);
  prepareMacUpdates(root, {config: build, appInfo});
  await verifyUpdates(root, 'darwin', true);
  await assert.rejects(verifyUpdates(root, 'darwin'), /signing mode/);
});

test('unsigned Windows Setup supports manual downloads with a valid feed', async t => {
  const root = await fixture(t, true);
  prepareMacUpdates(root, {config: build, appInfo});
  await verifyUpdates(root, 'win32');
});

test('Windows Setup needs the embedded feed and a publisher for certificate builds', async t => {
  const root = await fixture(t);
  const file = path.join(root, 'app-update.yml');
  await assert.rejects(verifyUpdates(root, 'win32'), /app-update.yml/);
  fs.writeFileSync(file, dump({...build.publish, ...appInfo}));
  await assert.rejects(verifyUpdates(root, 'win32'), /cannot install/);
  fs.writeFileSync(file, dump({...build.publish, ...appInfo, publisherName: ['Test publisher']}));
  await verifyUpdates(root, 'win32');
});

test('Desktop offers manual downloads only for a newer version in a check-only installation', () => {
  let onStatus;
  const context = {
    window: {desktopStudio: {onAppUpdateStatus: fn => { onStatus = fn; }, appUpdate: async () => null}},
    document: {querySelector: () => null, getElementById: () => null, addEventListener() {}},
    configurationSection: 'appUpdates', studioPoll() {}, render() {}, managementConfigurationView() {},
    configurationCard: (icon, title, description, body) => body, studioT: s => s, esc: s => s,
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../vendor/studio/settings/desktop-app-updates-ui.js'), 'utf8'), context);
  const offer = {version: '0.3.506', available: '0.3.511', phase: 'available', channel: 'beta'};
  onStatus({...offer, downloadOnly: true});
  const html = context.managementConfigurationView();
  assert.match(html, /Download update/);
  assert.match(html, /https:\/\/github\.com\/matiediep\/buttonplus-studio\/releases"/);
  assert.doesNotMatch(html, /data-desktop-update-action="install"/);
  onStatus({...offer, downloadOnly: false});
  assert.match(context.managementConfigurationView(), /data-desktop-update-action="install"/);
  assert.doesNotMatch(context.managementConfigurationView(), /Download update/);
  onStatus({phase: 'current', downloadOnly: true});
  assert.doesNotMatch(context.managementConfigurationView(), /Download update/);
});

test('Desktop stays silent after an upgrade and still offers the next available version', () => {
  let onStatus, shortcut;
  const messages = [];
  const footer = {querySelector: () => shortcut, append: button => { shortcut = button; }};
  const context = {
    window: {desktopStudio: {onAppUpdateStatus: fn => { onStatus = fn; }, appUpdate: async () => null}},
    document: {querySelector: () => footer, getElementById: () => null, addEventListener() {},
      createElement: () => ({dataset: {}, remove() { shortcut = undefined; }})},
    studioPoll() {}, render() {}, managementConfigurationView() {}, studioT: key => key,
    toast: message => messages.push(message),
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../vendor/studio/settings/desktop-app-updates-ui.js'), 'utf8'), context);
  onStatus({updated: true, phase: 'current'});
  context.render();
  assert.equal(shortcut, undefined);
  onStatus({updated: true, available: '0.3.532'});
  assert.equal(shortcut.textContent, 'New version');
  assert.deepEqual(messages, []);
});
