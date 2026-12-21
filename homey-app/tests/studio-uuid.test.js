'use strict';

const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {readdirSync,readFileSync}=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

for(const [edition,root] of [
 ['Homey','../settings'],
 ['Desktop and native Home Assistant','../../standalone-studio/vendor/studio/settings'],
]){
 const directory=path.resolve(__dirname,root);
 const read=file=>readFileSync(path.join(directory,file),'utf8');

 test(edition+' loads its UUID generator before all browser callers',()=>{
  const scripts=[...read('index.html').matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"/g)].map(([,file])=>file);
  const generator=scripts.indexOf('studio-uuid.js');
  assert(generator>=0);
  for(const entry of readdirSync(directory,{recursive:true}).filter(file=>file.endsWith('.js'))){
   const source=read(entry);
   assert.doesNotMatch(source,/\bcrypto\s*\.\s*randomUUID\b/,entry);
   if(entry==='studio-uuid.js'||!source.includes('newStudioUuid('))continue;
   assert(scripts.indexOf(entry)>generator,entry);
  }
 });

 test(edition+' creates distinct UUIDs with only getRandomValues',()=>{
  const browser=vm.createContext({crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)}});
  const ids=vm.runInContext(read('studio-uuid.js')+'\n[newStudioUuid(),newStudioUuid()]',browser);
  for(const id of ids)assert.match(id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.notEqual(ids[0],ids[1]);
 });
}
