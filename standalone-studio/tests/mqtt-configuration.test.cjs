'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('Homey-connected Desktop opens MQTT settings for external servers', async () => {
  const renderer = readFileSync(join(__dirname, '../vendor/studio/settings/configuration.js'), 'utf8');
  let visibleSettings;
  const context = vm.createContext({
    document: { addEventListener() {} },
    state: { panels: [] },
    studioT: (label) => label,
    mqttIncidentGroupsView: () => '<h3>Storingsmeldingen</h3>',
    esc: (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    render() { visibleSettings = context.configurationView(); },
  });
  vm.runInContext(renderer, context);
  vm.runInContext(`
    configuration = {
      homeyConnection: { connected: true },
      panels: [],
      brokers: [
        { brokerid: 'homey', protected: true },
        { brokerid: 'External <broker>', enabled: true },
      ],
    };
  `, context);

  assert.equal(await context.configurationAction('configuration-section', 'mqtt'), true);
  assert.match(visibleSettings, /id="configuration-tab-mqtt"[^>]+aria-selected="true"/);
  assert.match(visibleSettings, /<h2>MQTT-verbindingen<\/h2>/);
  assert.match(visibleSettings, /data-action="add-broker"/);
  assert.match(visibleSettings, /<h3>Storingsmeldingen<\/h3>/);
  assert.match(visibleSettings, /External &lt;broker>/);
  assert.doesNotMatch(visibleSettings, /data-broker-index="0"/);

  vm.runInContext('configuration.brokers.pop()', context);
  assert.equal(await context.configurationAction('configuration-section', 'mqtt'), true);
  assert.match(visibleSettings, /Geen extra servers ingesteld/);
});
