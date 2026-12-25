'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {bundledFirmware}=require('../settings/starter-design');
const checkBundledFirmware=require('../../scripts/check-bundled-firmware.cjs');

/** Check the complete Homey build, including any nested leftovers. */
function verifyFirmware(root){
  const files=fs.readdirSync(root,{recursive:true}).map(name=>name.split(path.sep).join('/'));
  checkBundledFirmware(files,bundledFirmware);
}
if(require.main===module)verifyFirmware(path.join(__dirname,'../.homeybuild'));
module.exports=verifyFirmware;
