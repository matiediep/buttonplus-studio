'use strict';

function build(version) {
 const match=typeof version==='string'&&/^0\.3\.([1-9][0-9]{0,5})$/.exec(version);
 return match?Number(match[1]):0;
}

function stamp(state, firmwareFor) {
 for(const panel of state.panels){
  if(panel.demo)continue;
  const firmware=firmwareFor(panel.id);
  if(build(firmware)>build(panel.backupFirmware))panel.backupFirmware=firmware;
 }
 return state;
}

function check(panel, firmware) {
 const required=panel?.backupFirmware;
 if(required===undefined)return;
 if(!build(required))throw new Error('De firmwareversie in de configuratieback-up wordt niet ondersteund.');
 if(!build(firmware))throw new Error(`De firmwareversie van “${panel.name}” kon niet worden gecontroleerd. Maak het paneel bereikbaar en probeer opnieuw.`);
 if(build(firmware)<build(required))
  throw new Error(`“${panel.name}” draait ${firmware}. Deze configuratieback-up vereist firmware ${required} of nieuwer.`);
}

async function verify(panels, readFirmware) {
 const checks=[];
 let unrecorded=false;
 for(const panel of panels){
  if(panel.demo)continue;
  if(panel.backupFirmware===undefined){unrecorded=true;continue;}
  let current;
  try{current=await readFirmware(panel.id);}catch{/* An unreachable panel cannot pass the check. */}
  check(panel,current);
  checks.push({name:panel.name,required:panel.backupFirmware,current});
 }
 return {firmwareChecks:checks,firmwareUnrecorded:unrecorded};
}

module.exports={build,stamp,check,verify};
