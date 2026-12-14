'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const document=fs.readFileSync(path.join(root,'Docs/Firmware-Developer-Reference.html'),'utf8');
const article=document.match(/<body>([\s\S]*)<\/body>/)?.[1]?.trim();
if(!article)throw new Error('Developer reference must contain a body.');
fs.writeFileSync(path.join(root,'homey-app/settings/developer-documentation.js'),
 '/* Generated from Docs/Firmware-Developer-Reference.html by scripts/sync-documentation.cjs. */\n'+
 'globalThis.StudioDeveloperDocumentation='+JSON.stringify({html:article})+';\n');
for(const name of ['quick-start.js','documentation.js','documentation.css','developer-documentation.js','visual-examples.js']){
 fs.copyFileSync(path.join(root,'homey-app/settings',name),path.join(root,'standalone-studio/vendor/studio/settings',name));
}
require('./sync-studio-server-locales.cjs')(root);
console.log('Shared Quick Start, user and developer guides copied to Studio Desktop.');
