#!/usr/bin/env node
'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {prepareStudioImage,readMigrationSources}=require('../src/usb-layout-migration.cjs');

try{
 const [snapshotPath,originalPath,tablePath,packagePath,outputPath]=process.argv.slice(2);
 if(process.argv.length!==7)throw new Error('Gebruik: node prepare-studio-usb.cjs STUDIO_BACKUP LEVERANCIERSBACKUP TABEL.BIN STUDIO.BPF NIEUWE_MAP');
 const {snapshot,original}=readMigrationSources(process.cwd(),snapshotPath,originalPath);
 const {flash,mac,version}=prepareStudioImage(snapshot,original,fs.readFileSync(tablePath),fs.readFileSync(packagePath));
 fs.mkdirSync(outputPath,{mode:0o700});
 fs.writeFileSync(path.join(outputPath,'flash-full.bin'),flash,{mode:0o600,flag:'wx'});
 fs.writeFileSync(path.join(outputPath,'manifest.json'),JSON.stringify({
  mac,version,backupSha256:createHash('sha256').update(flash).digest('hex'),
  readMd5:createHash('md5').update(flash).digest('hex'),
  sourceStudioSha256:snapshot.backupSha256,sourceVendorSha256:original.backupSha256,
  status:'backup-saved',
 },null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log('USB-installatiebeeld voor Studio '+version+' aangemaakt. Kies deze map bij Volledige paneelback-up terugzetten.');
}catch(error){console.error(error.message);process.exitCode=1;}
