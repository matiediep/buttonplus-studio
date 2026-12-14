'use strict';

const fs=require('node:fs');
const path=require('node:path');

const columns={nl:null,en:0,fr:1,de:2,es:3};
/** Regenerates the localized server lookup tables from each Studio editor. */
function sync(root=path.resolve(__dirname,'..')){
 for(const directory of ['homey-app/settings','standalone-studio/vendor/studio/settings']){
  const source=path.join(root,directory);
  const messages=require(path.join(source,'studio-locales.js'));
  const target=path.join(source,'studio-server-locales');
  fs.mkdirSync(target,{recursive:true});
  for(const [language,column] of Object.entries(columns)){
   const entries=Object.fromEntries(Object.entries(messages).map(([key,message])=>[
    key,(Array.isArray(message)?(column===null?true:message[column]??message[0]):message?.[language])??true,
   ]));
   const lines=Object.entries(entries).map(([key,value])=>'  '+JSON.stringify(key)+': '+JSON.stringify(value));
   fs.writeFileSync(path.join(target,language+'.json'),'{\n'+lines.join(',\n')+'\n}\n');
  }
 }
}

if(require.main===module)sync();
module.exports=sync;
