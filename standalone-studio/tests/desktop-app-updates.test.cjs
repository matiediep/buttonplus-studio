'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {DesktopAppUpdates, hasWindowsUpdatePublisher, canInstallDesktopUpdates} = require('../src/features/app-updates/DesktopAppUpdates.cjs');

/** Provides a temporary local preference and records calls to the native updater boundary. */
async function fixture(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'buttonplus-app-updates-'));
  t.after(() => fs.rm(directory, {recursive: true, force: true}));
  const calls = [];
  const notifications = [];
  const updater = Object.assign(new EventEmitter(), {
    setFeedURL(feed) { this.feed = feed; },
    async checkForUpdates() {
      calls.push('check');
      return {isUpdateAvailable: true, updateInfo: {
        version: '0.3.400',
        files: [{url: 'ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe', sha512: Buffer.alloc(64).toString('base64')}]
      }};
    },
    async downloadUpdate() {
      calls.push('download');
      this.emit('download-progress', {percent: 55.8});
    },
    quitAndInstall(silent, relaunch) { calls.push(['install', silent, relaunch]); }
  });
  const create = () => new DesktopAppUpdates({
    updater, directory, version: '0.3.399', platform: 'win32', now: () => 123,
    notify: state => notifications.push(state), log: message => calls.push(message),
    fetchRelease: async () => ({ok: true, json: async () => [
      windowsRelease('desktop-v0.3.400', {prerelease: false})
    ]}),
    ...options
  });
  const updates = create();
  t.after(() => updates.stop());
  await updates.loadPreference();
  return {directory, calls, notifications, updater, updates, create};
}

test('launch and daily checks share one request, and the default never downloads silently', async t => {
  t.mock.timers.enable({apis: ['setInterval']});
  const {updates, updater, calls} = await fixture(t);
  updates.start();
  await Promise.all([updates.check(), updates.check()]);
  assert.deepEqual(calls, ['check']);
  assert.equal(updates.status().checkedAt, 123);
  assert.equal(updates.status().automaticAtStartup, false);
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.logger, null);
  assert.equal(updater.allowDowngrade, false);
  t.mock.timers.tick(86_400_000);
  await updates.check();
  assert.deepEqual(calls, ['check', 'check']);
});

test('manual download displays progress and installs only on explicit request', async t => {
  const {updates, calls, notifications} = await fixture(t);
  await updates.check();
  await Promise.all([updates.download(), updates.download()]);
  assert.deepEqual(calls, ['check', 'download']);
  assert.ok(notifications.some(state => state.progress === 55));
  assert.equal(updates.status().phase, 'ready');
  await updates.check();
  assert.equal(updates.status().phase, 'ready');
  updates.install();
  updates.install();
  assert.deepEqual(calls, ['check', 'download', ['install', true, false]]);
});

test('automatic preference stages an update and installs only on a safe quit', async t => {
  const {updates, calls, create, directory, updater} = await fixture(t);
  await updates.setAutomaticAtStartup(true);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(directory, 'app-updates.json'))),
    {channel: 'regular', automaticAtStartup: true, lastVersion: '0.3.399'});
  assert.equal(updater.autoInstallOnAppQuit, false);

  const restarted = create();
  await restarted.loadPreference();
  assert.equal(restarted.status().automaticAtStartup, true);
  assert.equal(restarted.shouldInstallOnQuit(), false);
  await restarted.checkAndStage();
  assert.equal(restarted.shouldInstallOnQuit(), true);
  assert.deepEqual(calls, ['check', 'download']);
  await restarted.setAutomaticAtStartup(false);
  assert.equal(restarted.shouldInstallOnQuit(), false);
  await restarted.setAutomaticAtStartup(true);
  restarted.install();
  assert.deepEqual(calls, ['check', 'download', ['install', true, false]]);
});

test('the first launch of a newer installed version records the upgrade once', async t => {
  const {directory, create, updates} = await fixture(t);
  assert.equal(updates.status().updated, false);
  await fs.writeFile(path.join(directory, 'app-updates.json'), JSON.stringify({
    lastVersion: '0.3.398', automaticAtStartup: true, channel: 'beta'
  }));
  const upgraded = create();
  await upgraded.loadPreference();
  assert.equal(upgraded.status().updated, true);
  assert.equal(upgraded.status().automaticAtStartup, true);
  assert.equal(upgraded.status().channel, 'beta');
  const subsequentLaunch = create();
  await subsequentLaunch.loadPreference();
  assert.equal(subsequentLaunch.status().updated, false);
});

test('a failed download can be retried after a fresh check', async t => {
  const {updates, updater, calls} = await fixture(t);
  const successfulDownload = updater.downloadUpdate;
  updater.downloadUpdate = async () => { throw Object.assign(new Error('redacted'), {code: 'ERR_CHECKSUM_MISMATCH'}); };
  await updates.check();
  await updates.download();
  assert.equal(updates.status().phase, 'error');
  assert.ok(calls.includes('Desktop update: ERR_CHECKSUM_MISMATCH'));
  updater.downloadUpdate = successfulDownload;
  await updates.check();
  await updates.download();
  assert.equal(updates.status().phase, 'ready');
});

test('check-only builds cannot start a download or install', async t => {
  const {updates, calls, directory} = await fixture(t, {downloadOnly: true});
  await updates.check();
  assert.equal(updates.status().phase, 'available');
  await assert.rejects(updates.setAutomaticAtStartup(true), /Invalid Desktop startup update preference/);
  await updates.download();
  updates.install();
  assert.deepEqual(calls, ['check']);

  assert.equal(await hasWindowsUpdatePublisher(directory), false);
  const config = path.join(directory, 'app-update.yml');
  await fs.writeFile(config, 'publisherName: []\n');
  assert.equal(await hasWindowsUpdatePublisher(directory), false);
  await fs.writeFile(config, 'publisherName: [Example Publisher]\n');
  assert.equal(await hasWindowsUpdatePublisher(directory), true);
});

test('a check-only build preserves the saved installation preference', async t => {
  const {create, directory} = await fixture(t, {downloadOnly: true});
  const preference = path.join(directory, 'app-updates.json');
  await fs.writeFile(preference, JSON.stringify({
    lastVersion: '0.3.398', automaticAtStartup: true, channel: 'beta'
  }));
  const portable = create();
  await portable.loadPreference();
  assert.equal(JSON.parse(await fs.readFile(preference, 'utf8')).automaticAtStartup, true);
  assert.equal(portable.shouldInstallOnQuit(), false);
});

test('only Windows Setup with a publisher can hand off an update with restart', async t => {
  const {updates, calls, directory} = await fixture(t);
  const build = {platform: 'win32', withoutDistributionCertificate: true, portable: false, resourcesPath: directory};
  assert.equal(await canInstallDesktopUpdates(build), false);
  assert.equal(await canInstallDesktopUpdates({...build, portable: true}), false);
  assert.equal(await canInstallDesktopUpdates({...build, withoutDistributionCertificate: false}), false);
  assert.equal(await canInstallDesktopUpdates({...build, platform: 'darwin'}), false);
  const macBuild = {...build, platform: 'darwin', withoutDistributionCertificate: false};
  assert.equal(await canInstallDesktopUpdates(macBuild), false);
  await fs.writeFile(path.join(directory, 'app-update.yml'), 'provider: generic\n');
  assert.equal(await canInstallDesktopUpdates(macBuild), true);
  await fs.writeFile(path.join(directory, 'app-update.yml'), 'publisherName: [Example]\n');
  assert.equal(await canInstallDesktopUpdates(build), false);
  assert.equal(await canInstallDesktopUpdates({...build, withoutDistributionCertificate: false}), true);
  await updates.check();
  const offer = await updates.download();
  assert.equal(offer.phase, 'ready');
  updates.install(true);
  assert.deepEqual(calls, ['check', 'download', ['install', true, true]]);
});

test('an absolute URL or other package does not become an installable offer', async t => {
  const {updates, updater, calls} = await fixture(t);
  await updates.setAutomaticAtStartup(true);
  updater.checkForUpdates = async () => ({isUpdateAvailable: true, updateInfo: {
    version: '0.3.401',
    files: [{url: 'https://example.test/ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe', sha512: Buffer.alloc(64).toString('base64')}]
  }});
  await updates.check();
  assert.equal(updates.status().phase, 'error');
  assert.deepEqual(calls, ['Desktop update: INVALID_DESKTOP_UPDATE_MANIFEST']);
});


/** Models the public GitHub release flags and the files required by the Windows updater. */
function windowsRelease(tag_name, options) {
  return {tag_name, draft: false, prerelease: true, assets: [
    {name: 'latest.yml', state: 'uploaded'},
    {name: 'ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe', state: 'uploaded'}
  ], ...options};
}

test('beta selects a published version with Windows metadata and persists the opt-in', async t => {
  const request = t.mock.fn(async () => ({ok: true, json: async () => [
    windowsRelease('desktop-v0.3.499', {draft: true}),
    windowsRelease('desktop-v0.3.450', {assets: []}),
    windowsRelease('desktop-v0.3.400', {}),
    windowsRelease('desktop-v0.3.399', {prerelease: false}),
  ]}));
  const {updates, updater, directory, create} = await fixture(t, {fetchRelease: request});
  await updates.check();
  assert.equal(request.mock.callCount(), 1);
  assert.equal(updates.status().phase, 'current');
  await updates.setChannel('beta');
  assert.equal(updates.status().phase, 'available');
  assert.match(updater.feed.url, /\/download\/desktop-v0\.3\.400$/);
  assert.equal(JSON.parse(await fs.readFile(path.join(directory, 'app-updates.json'))).channel, 'beta');
  const restarted = create();
  await restarted.loadPreference();
  assert.equal(restarted.status().channel, 'beta');
  await updates.setChannel('regular');
  assert.equal(updates.status().phase, 'current');
});

test('older beta and mismatched metadata never reach download or install', async t => {
  const {updates, calls} = await fixture(t, {fetchRelease: async () => ({ok: true, json: async () => [
    windowsRelease('desktop-v0.3.398', {}),
  ]})});
  await updates.setChannel('beta');
  assert.equal(updates.status().phase, 'current');
  assert.deepEqual(calls, []);

  const broken = await fixture(t, {fetchRelease: async () => ({ok: true, json: async () => [
    windowsRelease('desktop-v0.3.401', {}),
  ]})});
  await broken.updates.setChannel('beta');
  assert.equal(broken.updates.status().phase, 'error');
  await broken.updates.download();
  assert.deepEqual(broken.calls, ['check', 'Desktop update: UPDATE_FAILED']);
});
