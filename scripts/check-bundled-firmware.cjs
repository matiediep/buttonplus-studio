'use strict';
const assert=require('node:assert/strict');
const upgrades=require('../homey-app/lib/native/BundledFirmware.json');

// Both Node editions ship the same network upgrades and one edition-specific starter.
module.exports=function checkBundledFirmware(paths,starter){
  const files=paths.filter(name=>/\.bpf$/i.test(name));
  const expected=['vendor/firmware/Studio-0.3.'+starter+'.bpf',
    ...Object.values(upgrades).map(build=>'vendor/upgrade-firmware/Studio-0.3.'+build+'.bpf')];
  assert.ok(files.length<=4,'Maximum of four firmware packages exceeded: '+files.join(', '));
  assert.deepEqual(files.sort(),expected.sort(),'Missing or unexpected firmware in release package');
};
