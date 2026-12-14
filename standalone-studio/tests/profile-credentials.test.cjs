'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {once} = require('node:events');
const {Runtime} = require('../src/runtime.cjs');
const {openDesktopProfile} = require('../src/profile-credentials.cjs');

/** Provides isolated legacy test profiles and a stand-in for the OS key store. */
function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'buttonplus-profile-test-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const keys = new Map();
  const secrets = {
    async encrypt(value) {
      const handle = randomUUID();
      keys.set(handle, value);
      return handle;
    },
    async decrypt(handle) {
      assert(keys.has(handle));
      return keys.get(handle);
    },
  };
  return {directory, secrets, legacy:new Runtime(directory)};
}

test('upgrading a legacy profile restores the Homey session and authenticates to MQTT after restart', async t => {
  const {directory, secrets, legacy} = fixture(t);
  const password = randomUUID();
  const username = randomUUID();
  const token = randomUUID();
  const {Aedes} = await import('aedes');
  const broker = await Aedes.createBroker();
  broker.authenticate = (_client, user, supplied, done) => done(null, user === username && supplied?.toString() === password);
  const server = net.createServer(broker.handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => broker.close(resolve));
    await new Promise(resolve => server.close(resolve));
  });

  const brokerSettings = {brokerid:'existing', url:'mqtt://127.0.0.1', port:server.address().port, enabled:true};
  await legacy.dispatch('POST', '/studio/configuration', {section:'mqtt', brokers:[{...brokerSettings, username, password}]});
  const original = legacy.exportBackup();
  await legacy.dispatch('POST', '/studio/backup/import', {backup:original});
  legacy.data.homeyConnection = {...legacy.homey.nativeTransport('192.0.2.1'), controllerId:'existing-homey', token};
  legacy.persist();
  const legacyCredential = legacy.data.credential;

  const upgraded = new Runtime(directory, {secrets, profile:await openDesktopProfile(directory, secrets)});
  await upgraded.start();
  await upgraded.close();
  const written = fs.readFileSync(legacy.file, 'utf8');
  for (const secret of [username, password, token, legacyCredential])
    assert(!written.includes(secret), 'Credential remained in the stored profile');
  const encoded = JSON.parse(written);
  assert.equal(encoded.homeyConnection.controllerId, 'existing-homey');
  assert.equal(encoded.brokers[0].brokerid, 'existing');
  assert.equal(encoded.previous.brokers[0].password, undefined);
  assert.equal(encoded.protectedCredentials.version, 1);

  const restarted = new Runtime(directory, {secrets, profile:await openDesktopProfile(directory, secrets)});
  t.mock.method(restarted.homey, 'request', async (route, body, supplied) => {
    assert.equal(route, '/request');
    assert.equal(body.route, '/studio/editor');
    assert.equal(supplied, token);
    return {state:original.state, configuration:{}};
  });
  const editor = await restarted.dispatch('GET', '/studio/editor');
  assert.equal(editor.homeyConnected, true);
  assert.equal(editor.offline, undefined);
  assert.deepEqual(editor.state, original.state);
  assert.equal(restarted.bootstrap(false).configuration.brokers[0].hasPassword, true);
  assert.equal(restarted.bootstrap(false).configuration.brokers[0].password, undefined);
  assert.equal(restarted.data.credential, legacyCredential);
  assert.equal(restarted.exportBackup(true).brokers[0].password, password);
  const probe = await restarted.mqtt.testConnection(restarted.data.brokers[0]);
  assert.equal(probe.connected, true);
});

test('Desktop protects replacement MQTT credentials and persists explicit password removal', async t => {
  const {directory, secrets, legacy} = fixture(t);
  const runtime = new Runtime(directory, {secrets, profile:await openDesktopProfile(directory, secrets)});
  const broker = {brokerid:'existing', url:'mqtt://localhost', port:1883, username:randomUUID()};
  const password = randomUUID();
  await runtime.dispatch('POST', '/studio/configuration', {section:'mqtt', brokers:[{...broker, password}]});
  await runtime.dispatch('POST', '/studio/configuration', {section:'mqtt', brokers:[broker]});
  const saved = fs.readFileSync(legacy.file, 'utf8');
  assert(!saved.includes(password));
  assert(!saved.includes(broker.username));
  const reopened = new Runtime(directory, {secrets, profile:await openDesktopProfile(directory, secrets)});
  assert.equal(reopened.data.brokers[0].password, password);
  const cleared = await reopened.dispatch('POST', '/studio/configuration', {
    section:'mqtt', brokers:[{...broker, clearPassword:true}],
  });
  assert.equal(cleared.brokers[0].hasPassword, false);
  const profile = await openDesktopProfile(directory, secrets);
  assert.equal(profile.data.brokers[0].password, '');
});

test('unavailable storage and an altered broker endpoint leave the profile untouched', async t => {
  const {directory, secrets, legacy} = fixture(t);
  await legacy.dispatch('POST', '/studio/configuration', {
    section:'mqtt',
    brokers:[{brokerid:'existing', url:'mqtt://localhost', port:1883, password:randomUUID()}],
  });
  const before = fs.readFileSync(legacy.file);
  await assert.rejects(openDesktopProfile(directory, {encrypt:async () => undefined}), /Secure storage/);
  assert.deepEqual(fs.readFileSync(legacy.file), before);

  const upgraded = new Runtime(directory, {secrets, profile:await openDesktopProfile(directory, secrets)});
  upgraded.persist();
  const saved = fs.readFileSync(legacy.file);
  await assert.rejects(openDesktopProfile(directory, {decrypt:async () => { throw new Error('Locked'); }}), /Secure storage/);
  assert.deepEqual(fs.readFileSync(legacy.file), saved);

  const altered = JSON.parse(saved);
  altered.brokers[0].port = 1884;
  const changed = JSON.stringify(altered);
  fs.writeFileSync(legacy.file, changed);
  await assert.rejects(openDesktopProfile(directory, secrets), /Secure storage/);
  assert.equal(fs.readFileSync(legacy.file, 'utf8'), changed);
});
