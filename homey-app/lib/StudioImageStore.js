'use strict';

const {createHash}=require('node:crypto');
const {deflateRawSync,inflateRawSync}=require('node:zlib');
const poolKey='studioImagePoolV1';
const prefix='studioDesignVersion_';
const recovery=['studioBeforePanelRemoval','studioBeforeImport','studioDesktopHandoverDrafts'];
const maxImage=1024*1024,maxRecovery=16*1024*1024;
const invalid='Een opgeslagen Studio-afbeelding ontbreekt of is beschadigd.';

/** Use the exact source text so export, order and design revisions survive a round trip. */
function digest(data){
 return createHash('sha256').update(data).digest('hex');
}

/** Keep immutable image bytes separate, preserving every name, format and asset ID. */
function mapAssets(value,transform){
 if(!value||typeof value!=='object')return value;
 let result=value;
 for(const key of Object.keys(value)){
  const item=value[key];
  if(!item||typeof item!=='object')continue;
  const next=key==='backgroundAssets'&&Array.isArray(item)
   ?item.map(asset=>asset&&Object.hasOwn(asset,'data')?{...asset,data:transform(asset.data)}:asset)
   :mapAssets(item,transform);
  if(next!==item){
   if(result===value)result=Array.isArray(value)?value.slice():{...value};
   result[key]=next;
  }
 }
 return result;
}

/** Decode only a verified local reference. Bound expansion even on corrupted storage. */
function unpackImage(pool,id){
 if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||typeof pool?.[id]!=='string')throw Error(invalid);
 const data=inflateRawSync(Buffer.from(pool[id],'base64'),{maxOutputLength:maxImage}).toString();
 if(digest(data)!==id)throw Error(invalid);
 return data;
}

/** Decode layout separately so runtime readers never inflate the image pool. */
function layoutOf(record){
 const document=record.packed
  ?JSON.parse(inflateRawSync(Buffer.from(record.packed,'base64'),{maxOutputLength:maxRecovery}).toString())
  :record.document;
 if(!document||!Array.isArray(record.images))throw Error(invalid);
 return document;
}

/** Compress the non-image fields to limit SDK traversal on every settings write. */
function pack(document,images){
 const json=JSON.stringify(document);
 const record={studioImageStorage:1,images};
 if(Buffer.byteLength(json)>maxRecovery)return {...record,document};
 record.packed=deflateRawSync(json,{level:3}).toString('base64');
 if(JSON.stringify(layoutOf(record))!==json)throw Error(invalid);
 return record;
}

/** Expand a stored record for an editor, compiler, or standalone recovery export. */
function expand(record,pool){
 const document=layoutOf(record);
 const seen=new Map();
 const result=mapAssets(document,id=>{
  if(!seen.has(id))seen.set(id,unpackImage(pool,id));
  return seen.get(id);
 });
 if(seen.size!==record.images.length||record.images.some(id=>!seen.has(id)))throw Error(invalid);
 return result;
}

/** Read legacy inline records and compact records through the same application route. */
function read(settings,key,layoutOnly=false){
 const record=settings.get(key);
 if(record?.studioImageStorage!==1)return record;
 if(layoutOnly){
  const layout={...layoutOf(record)};
  delete layout.backgroundAssets;
  return layout;
 }
 return expand(record,settings.get(poolKey));
}

/** Persist images before references. A failed write leaves the old document readable. */
function write(settings,key,value,migrating=false){
 let pool,changed=false;
 const images=new Set();
 const document=mapAssets(value,data=>{
  if(typeof data!=='string'||Buffer.byteLength(data)>maxImage)throw Error(invalid);
  const id=digest(data);
  if(images.has(id))return id;
  images.add(id);
  pool??={...settings.get(poolKey)};
  if(!Object.hasOwn(pool,id)){
   pool[id]=deflateRawSync(data,{level:3}).toString('base64');
   changed=true;
  }
  if(unpackImage(pool,id)!==data)throw Error(invalid);
  return id;
 });
 if(!images.size){
  if(!migrating)settings.set(key,value);
  if(!migrating&&recovery.includes(key))collect(settings);
  return false;
 }
 const record=pack(document,[...images]);
 if(changed){
  settings.set(poolKey,pool);
  const stored=settings.get(poolKey);
  for(const id of images)if(stored?.[id]!==pool[id])throw Error(invalid);
 }
 if(migrating&&JSON.stringify(expand(record,pool))!==JSON.stringify(value))throw Error(invalid);
 settings.set(key,record);
 if(!migrating&&recovery.includes(key))collect(settings);
 return true;
}

/** Enumerate persistent owners, including handover drafts and both recovery points. */
function owners(settings){
 return [...recovery,...settings.getKeys().filter(name=>name.startsWith(prefix))];
}

/** Reclaim only images that have lost their last durable owner. */
function collect(settings){
 if(!settings.getKeys||!settings.unset||!settings.getKeys().includes(poolKey))return;
 const pool=settings.get(poolKey);
 const live=new Set();
 for(const key of owners(settings)){
  const record=settings.get(key);
  if(record?.studioImageStorage!==1)continue;
  if(!Array.isArray(record.images))throw Error(invalid);
  for(const id of record.images)live.add(id);
 }
 const unused=Object.keys(pool).filter(id=>!live.has(id));
 if(!unused.length)return;
 if(!live.size){settings.unset(poolKey);return;}
 const next={...pool};
 for(const id of unused)delete next[id];
 settings.set(poolKey,next);
}

/** Convert one owner per turn. Reopening after an interruption resumes at the first inline record. */
async function migrate(settings,release){
 if(!settings.getKeys)return;
 for(const key of owners(settings)){
  let value=settings.get(key);
  if(!value)continue;
  if(value.studioImageStorage===1){
   if(!value.document)continue;
   const record=pack(value.document,value.images);
   if(!record.packed)continue;
   settings.set(key,record);
  }else if(!write(settings,key,value,true))continue;
  value=undefined;
  await release();
 }
 collect(settings);
}
module.exports={prefix,read,write,collect,migrate};
