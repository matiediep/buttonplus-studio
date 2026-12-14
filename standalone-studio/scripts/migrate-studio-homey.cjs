#!/usr/bin/env node
'use strict';

const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {readMigrationSources,verifySupplierSnapshot}=require('../src/usb-layout-migration.cjs');
const {UsbInstaller}=require('../src/usb.cjs');

async function main(){
 const [homeyCli,originalPath,snapshotPath]=process.argv.slice(2);
 if(![4,5].includes(process.argv.length))
  throw new Error('Gebruik: node migrate-studio-homey.cjs HOMEY_CLI_MAP LEVERANCIERSBACKUP [STUDIO_USB_BACKUP]');
 const original=new UsbInstaller(process.cwd()).readOriginal(originalPath);
 if(snapshotPath)verifySupplierSnapshot(readMigrationSources(process.cwd(),snapshotPath,originalPath).snapshot,original);
 const id=original.mac.replace(/:/g,'').slice(-6);
 const AthomApi=require(path.join(path.resolve(homeyCli),'lib/AthomApi'));
 const homey=await new AthomApi().getActiveHomey();
 const call=(method,route,body)=>homey.call({method,path:'/api/app/nl.tielemanbeheer.buttonplus.studio/studio/'+route,body});
 const hardware=()=>call('POST','diagnostics',{action:'panel-hardware',panelId:id});
 const before=await hardware(), status=await call('GET','status');
 const publication=status.publication.find(item=>item.id===id);
 if(before.diagnostics.mac?.toLowerCase()!==original.mac||before.firmware!=='0.3.237'||
    before.diagnostics.appBytes!==0x200000||status.busy||!publication?.hasApplied||publication.publishing)
  throw new Error('De koppeling, overgangsversie of actieve ontwerpstatus klopt niet.');
 console.log('Start wifi-migratie op '+homey.name+' · '+id);
 try{
  await call('POST','diagnostics',{action:'migrate-layout',panelId:id,backupSha256:original.backupSha256});
 }catch(error){console.log('Geen definitieve bevestiging van de opdracht; controle via de actieve firmware: '+error.message);}
 const deadline=Date.now()+240000;
 while(Date.now()<deadline){
  await delay(3500);
  const current=await hardware().catch(()=>null);
  if(current?.diagnostics.appBytes!==0x300000)continue;
  const after=await call('GET','status').catch(()=>null);
  const target=after?.publication.find(item=>item.id===id);
  if(!target?.hasApplied)continue;
  if(current.diagnostics.designBytes!==before.diagnostics.designBytes||target.activeRevision!==publication.activeRevision||
    target.savedRevision!==publication.savedRevision)throw new Error('De flash is gemigreerd, maar het opgeslagen of actieve ontwerp wijkt af.');
  console.log(JSON.stringify({version:current.firmware,slot:current.diagnostics.slot,slotBytes:current.diagnostics.appBytes,
   designBytes:current.diagnostics.designBytes,designPreserved:true},null,2));
  return;
 }
 throw new Error('Geen verificatie van de nieuwe flashindeling. Controleer het paneel en gebruik zo nodig het USB-installatiebeeld.');
}

main().then(()=>process.exit(0),error=>{console.error(error.message);process.exit(1);});
