'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PanelClient = require('../lib/native/PanelClient');
const StudioFlows = require('../lib/StudioFlows');
const {encodeNotification, operations} = require('../lib/native/PanelNotifications.cjs');

const colors = require('../lib/native/notification-colors.json');
const root = path.resolve(__dirname, '../..');

test('Firmware, Studio editions and automation selectors use the same palette IDs and indexes', () => {
  const definition = fs.readFileSync(path.join(root, 'native-v2/main/notification_palette.def'), 'utf8');
  assert.deepEqual([...definition.matchAll(/^NOTIFICATION_COLOR\((\w+),/gm)].map(match => match[1]), colors);
  assert.equal(colors.length, 20);
  const rgb=Object.fromEntries([...definition.matchAll(/COLOR\((\w+),\s*0x(\w+)\)/g)].map(([,id,hex])=>[id,'#'+hex.toUpperCase()]));
  for(const root of ['../settings','../../standalone-studio/vendor/studio/settings']){
    const {notificationPalette,notificationDefaults}=require(root+'/waste-templates');
    assert.deepEqual(Object.keys(notificationPalette),colors);
    for(const id of colors)assert.equal(notificationPalette[id][1],rgb[id]);
    for(const id of Object.values(notificationDefaults))assert.ok(colors.includes(id));
  }
  assert.deepEqual(require('../../home-assistant-studio/native/custom_components/buttonplus_studio/notification-colors.json'), colors);
  assert.deepEqual(require('../../standalone-studio/vendor/studio/lib/native/notification-colors.json'), colors);
  for (const card of require('../app.json').flow.actions.filter(card => Object.hasOwn(operations, card.id))) {
    assert.equal(card.args[0].name, 'device');
    const choices = card.args.find(argument => argument.name === 'color')?.values;
    if (choices) assert.deepEqual(choices.map(choice => choice.id),
      card.id === 'upsert_notification' ? colors : colors.slice(1));
  }
  assert.equal(require('../app.json').flow.actions.filter(card => Object.hasOwn(operations, card.id)).length, 4);
});

test('Notification commands validate IDs, UTF-8 bytes, color and duration', () => {
  const fields = {notification_id: ' af-1 ', text: 'Restafval: é', color: 'green'};
  assert.deepEqual(encodeNotification('upsert_notification', fields),
    Buffer.concat([Buffer.of(1, 4), Buffer.from('af-1'), Buffer.of(6), Buffer.from(fields.text)]));
  assert.deepEqual(encodeNotification('remove_notification', fields), Buffer.of(2, 4, 97, 102, 45, 49));
  assert.deepEqual(encodeNotification('unblock_notification_color', fields), Buffer.of(4, 6));
  const deadline = encodeNotification('block_notification_color', {...fields, duration_minutes: 1}, 10000);
  assert.equal(deadline.readUInt32LE(2), 70);
  assert.equal(encodeNotification('block_notification_color', fields).readUInt32LE(2), 0xffffffff);
  assert.throws(() => encodeNotification('block_notification_color', {...fields, color: 'red'}));
  assert.throws(() => encodeNotification('block_notification_color', {...fields, duration_minutes: 1.5}));
  assert.throws(() => encodeNotification('upsert_notification', {...fields, text: 'é'.repeat(45)}));
  assert.throws(() => encodeNotification('upsert_notification', {...fields, notification_id: '-bad'}));
});

test('A Homey Flow runs the selected panel command and requires its matching reply', async () => {
  const panel = {nativeId: 'aa0011', firmwareVersion: '0.3.328', getData: () => ({})};
  const client = new PanelClient({});
  let status = 0;
  client.request = async (id, command, payload, response, matches) => {
    assert.equal(id, panel.nativeId);
    assert.equal(command, 'core/notifications/set');
    assert.equal(response, 'core/notifications/state');
    assert.deepEqual(payload.subarray(4), Buffer.of(2, 1, 97));
    const reply = Buffer.concat([payload.subarray(0, 4), Buffer.of(status)]);
    assert(matches(reply));
    reply[0] ^= 1;
    assert(!matches(reply));
    reply[0] ^= 1;
    return reply;
  };
  panel.homey = {app: {runtime: {native: client}}};
  const flow = new StudioFlows({});
  const args = {device: panel, notification_id: 'a'};
  assert(await flow.action('remove_notification', args));
  status = 3;
  await assert.rejects(() => flow.action('remove_notification', args), /bewaren/);
  panel.firmwareVersion = '0.3.326';
  await assert.rejects(() => flow.action('remove_notification', args), /0\.3\.328/);
});

test('Homey and Desktop encode timed banners and full-screen notifications identically', () => {
  const desktop = require('../../standalone-studio/vendor/studio/lib/native/PanelNotifications.cjs');
  const fields = {notification_id:'x', text:'Hoi', color:'green'};
  for (const encode of [encodeNotification, desktop.encodeNotification]) {
    const send = options => encode('upsert_notification', {...fields, ...options}, 1000000);
    assert.deepEqual(send({display_mode:'banner', duration_seconds:0}), send({}));
    assert.deepEqual(send({duration_seconds:15}), send({expires_at:1015}));
    assert.deepEqual(send({display_mode:'popup'}), Buffer.of(6,1,120,6,0,0,0,0,72,111,105));
    assert.deepEqual(send({display_mode:'popup',duration_seconds:15}), Buffer.of(6,1,120,6,247,3,0,0,72,111,105));
    assert.equal(send({duration_seconds:172800}).readUInt32LE(4), 173800);
    assert.equal(send({display_mode:'popup',notification_id:'x'.repeat(40),text:'é'.repeat(44)}).length+4,139);
    for (const duration_seconds of [-1, 0.1, 172801, '15', true, NaN]) assert.throws(()=>send({duration_seconds}));
    assert.throws(()=>send({display_mode:'unsupported'}));
    assert.throws(()=>send({duration_seconds:1,expires_at:1015}));
  }
});

test('Panel Flow accepts old arguments and gates only the new options on supported firmware', async () => {
  const card = require('../app.json').flow.actions.find(c=>c.id==='upsert_notification');
  assert.deepEqual(card.args.slice(-2).map(arg=>[arg.name,arg.required]),[['display_mode',false],['duration_seconds',false]]);
  const sent=[];
  const native={updateNotification:(id,action,fields)=>sent.push(encodeNotification(action,fields,1000000))};
  const device={nativeId:'aa0011',getData:()=>({}),firmwareVersion:'0.3.328',homey:{app:{runtime:{native}}}};
  const flow = new StudioFlows({});
  const send = extra=>flow.action(card.id,{device,notification_id:'x',text:'Hoi',color:{id:'green'},...extra});
  await send({});
  await assert.rejects(send({duration_seconds:5}),/0\.3\.329/);
  device.firmwareVersion='0.3.329';
  await send({duration_seconds:15});
  await assert.rejects(send({display_mode:{id:'popup'}}),/0\.3\.388/);
  device.firmwareVersion='0.3.388';
  await send({display_mode:{id:'popup'},duration_seconds:15});
  assert.deepEqual(sent.map(row=>row[0]),[1,5,6]);
  assert.equal(sent[2].readUInt32LE(4),1015);
});
