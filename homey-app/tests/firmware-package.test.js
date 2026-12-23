'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const verifyFirmware=require('../scripts/check-firmware.cjs');

test('only the starter, transition and current firmware packages ship with Homey',t=>{
  const rules=fs.readFileSync(path.join(__dirname,'../.homeyignore'),'utf8').trim().split(/\r?\n/);
  const read=fs.readdirSync;
  t.mock.method(fs,'readdirSync',directory=>{
    const folder=path.basename(directory);
    assert.ok(rules.includes('vendor/'+folder+'/*.bpf'));
    return read(directory).filter(name=>rules.includes('!vendor/'+folder+'/'+name));
  });
  verifyFirmware(path.join(__dirname,'..'));
  assert.ok(!require('../package.json').dependencies['@peculiar/x509']);
  assert.ok(!require('../package.json').dependencies['reflect-metadata']);
});
