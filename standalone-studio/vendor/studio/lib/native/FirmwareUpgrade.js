'use strict';

const {readFile}=require('node:fs/promises');
const {join}=require('node:path');
const {randomUUID,verify}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {readPackage,sendFirmware,migrateFirmwareLayout}=require('./FirmwareUpdate');
const {bundledFirmware}=require('../../../../src/bundled-firmware.cjs');

const ORIGINAL_TRANSITION=240;
const CURRENT_TRANSITION=280;
const SLOT_OLD=0x200000;
const SLOT_NEW=0x300000;
const MAC=/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/;
// Same firmware signing key as the panel and Desktop USB verifier.
const SIGNING_KEY = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYoWyr8myYr6HEXwp6Fmreziigq/a
r1aZVAW3VC2OK8ueivqJwvX3xXLBst4wNGxJRHug5dwr3OhNUOl6hO95IA==
-----END PUBLIC KEY-----`;
const SHA256=/^[a-f0-9]{64}$/;
const build=firmware=>Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1]||0);

async function readBundled(directory,version){
  const file=await readFile(join(directory,`Studio-0.3.${version}.bpf`));
  if(readPackage(file).version!==version)throw new Error('Het meegeleverde firmwarepakket heeft een onjuiste versie.');
  return file;
}

// Select the earliest compatible transition, preserving support for older target packages.
function transitionBuild(installed){
  return installed<=ORIGINAL_TRANSITION?ORIGINAL_TRANSITION:CURRENT_TRANSITION;
}

// Validate the installed version, physical layout and panel identity.
function statusFor(info){
  const mac=info.mac?.toLowerCase(),installed=build(info.firmware);
  if(!MAC.test(mac)||!installed||![SLOT_OLD,SLOT_NEW].includes(info.appBytes))
    throw new Error('Studio kan de huidige flashindeling van dit paneel niet verifiëren.');
  const migration=info.appBytes===SLOT_OLD;
  if(migration&&installed>CURRENT_TRANSITION)
    throw new Error('Deze firmware is nieuwer dan de overgangsversie. Gebruik een nieuwere overgangsversie of herstel via USB.');
  return {mac,installed,migration};
}

class FirmwareUpgrade{
  constructor(options){this.options=options;}

  async plan(panelId){
    const {options}=this;
    const device=options.device(panelId);
    const info=await options.diagnostics(device);
    return this.planFromDiagnostics(info);
  }

  // Compare the reported slot and version with the same signed bundle Desktop displays.
  async planFromDiagnostics(info){
    const current=statusFor(info);
    const {version,build:target}=bundledFirmware();
    return {...current,version,available:current.installed<target,
      requiresBackup:false};
  }

  // Load a transition only when the old layout still needs a compatible build.
  async transition(plan){
    const required=transitionBuild(plan.installed);
    if(plan.migration&&plan.installed<required)
      return readPackage(await readBundled(this.options.directory,required));
    return null;
  }

  // Prepare a selected signed file for migration independently of the Desktop bundle.
  async sendSelected(client,id,firmware,progress,timing,panelId){
    if(firmware.version<=ORIGINAL_TRANSITION) return sendFirmware(client,id,firmware,progress,timing);
    const info=await this.options.diagnostics(this.options.device(panelId));
    if(info.appBytes!==SLOT_OLD) return sendFirmware(client,id,firmware,progress,timing);
    const plan=statusFor(info);
    if(firmware.version<=plan.installed)
      throw new Error('Kies een firmwareversie die nieuwer is dan de actieve versie.');
    const required=transitionBuild(plan.installed);
    if(firmware.version<=required)
      throw new Error('Kies voor deze flashindeling firmware 0.3.'+(required+1)+' of nieuwer.');
    if(!verify('sha256',firmware.manifest.subarray(0,44),SIGNING_KEY,firmware.manifest.subarray(44)))
      throw new Error('De handtekening van het firmwarepakket is ongeldig.');
    const transition=await this.transition(plan);
    return runFirmwareUpgrade(client,id,firmware,progress,timing,{plan,transition});
  }

  // Dispatch upgrade operations using the verified Desktop bundle and acknowledge older backup receipts.
  async request(body){
    if(body.action==='upgrade-status')return this.options.updates.status(body.operationId);
    if(!['upgrade-plan','upgrade-backup','upgrade-start'].includes(body.action))
      throw new Error('Onbekende firmwarebewerking.');
    const {options}=this;
    if(options.updates.studio.busy||['uploading','running'].includes(options.updates.job?.status))
      throw new Error('Er loopt al een paneelbewerking.');
    const plan=await this.plan(body.panelId);
    if(body.action==='upgrade-plan')return plan;
    if(body.action==='upgrade-backup'){
      if(plan.mac!==body.mac||typeof body.sha256!=='string'||!SHA256.test(body.sha256))
        throw new Error('De leveranciersback-up hoort niet bij het gekoppelde paneel.');
      return plan;
    }
    if(!plan.available)throw new Error('De meegeleverde firmware is al geïnstalleerd.');
    const {file}=bundledFirmware();
    const transition=await this.transition(plan);
    const operationId=randomUUID();
    options.updates.stage(body.panelId,operationId,file);
    options.updates.get(operationId).runUpgrade=(client,id,firmware,progress,timing)=>
      runFirmwareUpgrade(client,id,firmware,progress,timing,{plan,transition});
    try{
      options.updates.start(operationId);
    }catch(error){
      const job=options.updates.get(operationId);
      options.updates.clearUpload(job);
      Object.assign(job,{status:'failed',error:error.message});
      throw error;
    }
    return {started:true,operationId,...options.updates.status(operationId)};
  }
}

/** Migrate old flash, verify the existing design and confirm the final firmware. */
async function runFirmwareUpgrade(client,id,firmware,progress,timing,{plan,transition,wait=delay}){
  const read=()=>client.readDiagnostics(id);
  const design=()=>client.serial(id,()=>client.readDesign(id));
  const before=await read();
  const actual=statusFor(before);
  if(actual.mac!==plan.mac||actual.installed!==plan.installed||actual.migration!==plan.migration)
    throw new Error('De firmware of flashindeling is gewijzigd. Open de update opnieuw.');
  if(plan.migration){
    let originalDesign=await design();
    if(transition){
      await sendFirmware(client,id,transition,progress);
      const transitionDesign=await design();
      if(originalDesign.readUInt32LE(4)!==0&&!originalDesign.equals(transitionDesign))
        throw new Error('De overgangsfirmware kon het actieve ontwerp niet bevestigen.');
      // The bridge may be able to load an existing design the older firmware could not read.
      originalDesign=transitionDesign;
    }
    progress('migrating',0);
    try{await migrateFirmwareLayout(client,id);}
    catch(error){if(error.code!=='PANEL_REPLY_TIMEOUT')throw error;}
    const deadline=Date.now()+240000;
    let migrated=false;
    while(Date.now()<deadline){
      await wait(2500);
      const current=await read().catch(()=>null);
      if(!current)continue;
      if(current.mac?.toLowerCase()!==plan.mac)throw new Error('Het paneel gaf een andere MAC-identiteit terug.');
      if(current.appBytes!==SLOT_NEW)continue;
      if(build(current.firmware)!==(transition?.version??plan.installed)||!originalDesign.equals(await design()))
        throw new Error('De flashmigratie kon het actieve ontwerp niet bevestigen.');
      migrated=true;
      break;
    }
    if(!migrated)throw new Error('De flashmigratie kon niet worden bevestigd. Controleer het paneel en gebruik zo nodig USB-herstel.');
    const result=await sendFirmware(client,id,firmware,progress,timing);
    if(!originalDesign.equals(await design()))throw new Error('Het actieve ontwerp wijkt na de firmware-update af.');
    return result;
  }
  return sendFirmware(client,id,firmware,progress,timing);
}

module.exports={FirmwareUpgrade,runFirmwareUpgrade};
