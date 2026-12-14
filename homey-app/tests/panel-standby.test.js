'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const homey = require('../lib/native/CompileDesign');
const desktop = require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');

function panelRecord(wire, recordKind) {
  for (let offset = 1; offset < wire.length;) {
    const kind = wire[offset];
    const size = wire.readUInt32LE(offset + 3);
    offset += 7;
    if (kind === recordKind) return wire.subarray(offset, offset + size);
    offset += size;
  }
}

for (const [name, {compileDesign}] of Object.entries({homey,desktop})) test(
  `${name}: standby is a per-panel record and older or disabled designs use the existing wire format`, async () => {
  const panel = {id:'p',name:'Paneel',count:0,pages:[{id:'q',name:'Pagina',screen:'s',modules:[],enabled:true}]};
  const state = {version:1,screens:[{id:'s',name:'Scherm',elements:[]}],modules:[],panels:[panel]};
  const hardware = {info:{firmware:'0.3.115',connectors:[{id:0,type:2}]}};
  const legacy = await compileDesign(state,'p',hardware);
  panel.standby = {scheduled:false,idle:false,start:'22:00',end:'07:00'};
  assert.deepEqual((await compileDesign(state,'p',hardware)).wire,legacy.wire);
  panel.standby.scheduled = true;
  panel.standby.idle = true;
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.116/);
  hardware.info.firmware = '0.3.116';
  assert.deepEqual(panelRecord((await compileDesign(state,'p',hardware)).wire,7),Buffer.of(3,0x28,0x05,0xa4,0x01));
  panel.standby.end = '22:00';
  await assert.rejects(compileDesign(state,'p',hardware),/verschillende begin- en eindtijd/);
});

for (const [name, {compileDesign}] of Object.entries({homey,desktop})) test(
  `${name}: home return is optional, bounded, and gated by firmware`, async () => {
  const panel={id:'p',name:'Panel',count:0,pages:[{id:'q',name:'Home',screen:'s',modules:[],enabled:true}]};
  const state={version:1,screens:[{id:'s',name:'Screen',elements:[]}],modules:[],panels:[panel]};
  const hardware={info:{firmware:'0.3.174',connectors:[{id:0,type:2}]}};
  assert.equal(panelRecord((await compileDesign(state,'p',hardware)).wire,19),undefined);
  panel.homeReturnSeconds=0;
  assert.equal(panelRecord((await compileDesign(state,'p',hardware)).wire,19),undefined);
  panel.homeReturnSeconds=5;
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.175/);
  hardware.info.firmware='0.3.175';
  assert.deepEqual(panelRecord((await compileDesign(state,'p',hardware)).wire,19),Buffer.of(5,0,0,0));
  for(const invalid of [null,1.5,'5',-1,86401]){
    panel.homeReturnSeconds=invalid;
    await assert.rejects(compileDesign(state,'p',hardware),/tussen 0 en 86400/);
  }
});

for (const [name, Client] of Object.entries({
  homey:require('../lib/native/PanelClient'),
  desktop:require('../../standalone-studio/vendor/studio/lib/native/PanelClient'),
})) test(`${name}: standby clock sends little-endian local seconds only to supported firmware`, async () => {
  const messages = [];
  const client = new Client({publishBinary:async (...args)=>messages.push(args)});
  const date = new Date('2026-11-23T21:00:59Z');
  await client.syncStandbyClock('aabbcc','0.3.115',date,'Europe/Amsterdam');
  await client.syncStandbyClock('aabbcc','0.3.116',date,'Europe/Amsterdam');
  assert.equal(messages.length,1);
  assert.equal(messages[0][0],'buttonplus/aabbcc/core/sleep/clock');
  assert.equal(messages[0][1].readUInt32LE(),22*3600+59);
});
