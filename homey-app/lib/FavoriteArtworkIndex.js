'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const raster=require('./native/RasterEntry');

const maximum=900000,limit=384;

/** Limit reuse to the remaining freshness declared by the origin. */
function lifetime(headers){
  const control=headers?.get('cache-control')||'';
  if(/\bno-store\b/i.test(control))return -1;
  if(/\bno-cache\b/i.test(control)||headers?.get('vary')==='*')return 0;
  const age=Math.max(0,Number(headers?.get('age')||0)*1000);
  const max=control.match(/\bmax-age\s*=\s*"?(\d+)/i);
  const expires=headers?.get('expires');
  const duration=max?Number(max[1])*1000:expires?Date.parse(expires)-Date.now():300000;
  return Math.max(0,Math.min(maximum,duration-age))||0;
}

/** Open a disposable per-worker lookup table without retaining URLs or source bytes. */
async function open(directory){
  const file=path.join(directory,'favorites-v1.json');
  const entries=new Map();
  let dirty=false;
  try{
    if((await fs.stat(file)).size<=65536){
      const rows=JSON.parse(await fs.readFile(file,'utf8'));
      const now=Date.now();
      for(const [id,until,hash] of rows.slice(0,limit)){
        if(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)&&Number.isSafeInteger(until)&&until>now&&until<=now+maximum&&
          (hash===null||typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)))entries.set(id,{until,hash});
      }
    }
  }catch{ /* A miss needs no recovery beyond a normal fetch. */ }
  return {
    /** Use a separate lookup for every URL and output size. */
    identify(url,edge){return createHash('sha256').update(edge+'|'+url).digest('hex');},
    /** Null denotes a recent failure, undefined a miss. */
    async lookup(id,edge){
      const entry=entries.get(id);
      if(!entry||entry.until<=Date.now())return;
      if(entry.hash===null)return null;
      const bytes=await raster.read(directory,entry.hash,edge,edge,true);
      if(!bytes){entries.delete(id);dirty=true;}
      return bytes;
    },
    /** Retain only the reference or a short retry deadline. */
    remember(id,ttl,args){
      if(!(ttl>0))return;
      entries.delete(id);
      entries.set(id,{until:Date.now()+Math.min(ttl,maximum),hash:args?raster.key(args):null});
      dirty=true;
    },
    /** Publish the bounded index atomically, even after a run with only failures. */
    async close(){
      if(!dirty)return;
      const temp=file+'.'+randomUUID()+'.tmp';
      try{
        await fs.mkdir(directory,{mode:0o700,recursive:true});
        const rows=[...entries].slice(-limit).map(([id,{until,hash}])=>[id,until,hash]);
        await fs.writeFile(temp,JSON.stringify(rows),{mode:0o600,flag:'wx'});
        await fs.rename(temp,file);
      }catch{await fs.unlink(temp).catch(()=>{});}
    },
  };
}

/** Share cache policy across the in-process and worker rendering paths. */
async function wrap(directory,renderer){
  const index=await open(directory);
  const cache=require('./native/SvgRasterCache')(directory);
  return {
    index,
    transient:(...args)=>renderer.render(...args),
    render:(...args)=>cache.render((...values)=>renderer.render(...values),args),
    async close(){
      try{await renderer.close();}
      finally{await index.close();await cache.close();}
    },
  };
}

module.exports={wrap,lifetime};
