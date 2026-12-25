'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const verifyFirmware=require('../scripts/check-firmware.cjs');

test('only the starter, transition and current firmware packages ship with Homey',t=>{
  const rules=fs.readFileSync(path.join(__dirname,'../.homeyignore'),'utf8').trim().split(/\r?\n/);
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'studio-homey-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const rule of rules.filter(line=>line.startsWith('!')&&line.endsWith('.bpf'))){
    const file=rule.slice(1);
    assert.ok(rules.includes(path.dirname(file)+'/*.bpf'));
    fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
    fs.copyFileSync(path.join(__dirname,'..',file),path.join(root,file));
  }
  verifyFirmware(root);
  fs.writeFileSync(path.join(root,'vendor','extra.bpf'),'unexpected');
  assert.throws(()=>verifyFirmware(root),/Maximum of four/);
  assert.ok(!require('../package.json').dependencies['@peculiar/x509']);
  assert.ok(!require('../package.json').dependencies['reflect-metadata']);
});
