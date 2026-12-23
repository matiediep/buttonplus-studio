'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {bundledFirmware}=require('../settings/starter-design');
const upgrades=require('../lib/native/BundledFirmware.json');

/** Reject missing or obsolete firmware, including files left over from an older local build. */
function verifyFirmware(root){
  for(const [directory,versions] of [['firmware',[bundledFirmware]],['upgrade-firmware',Object.values(upgrades)]]){
    const files=fs.readdirSync(path.join(root,'vendor',directory)).filter(file=>file.endsWith('.bpf'));
    assert.deepEqual(files.sort(),versions.map(version=>'Studio-0.3.'+version+'.bpf').sort(),
      'Check .homeyignore against the firmware required in '+directory);
  }
}
if(require.main===module)verifyFirmware(path.join(__dirname,'../.homeybuild'));
module.exports=verifyFirmware;
