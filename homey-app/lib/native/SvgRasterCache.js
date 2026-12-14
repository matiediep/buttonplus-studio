'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');

const cacheVersion='rgb565-resvg-2.6.2-roboto-v1';
const maxFiles=384;
const maxBytes=8*1024*1024;
const filenamePattern=/^[a-f0-9]{64}\.rgb$/;

function valid(bytes,width,height,exactSize) {
  if(bytes.length<6)return false;
  const w=bytes.readUInt16LE(0),h=bytes.readUInt16LE(2);
  return w>0&&h>0&&w<=width&&h<=height&&(!exactSize||(w===width&&h===height))&&bytes.length===4+2*w*h;
}

module.exports=function createRasterCache(directory) {
  let available,used=false;
  const open=()=>available??=fs.mkdir(directory,{mode:0o700}).then(()=>true,error=>error.code==='EEXIST');
  return {
    async render(raster,args) {
      if(!await open())return raster(...args);
      const [svg,width,height,background,exactSize=false]=args;
      used=true;
      const hash=createHash('sha256').update(JSON.stringify([cacheVersion,width,height,background,exactSize])).update(svg).digest('hex');
      const file=path.join(directory,hash+'.rgb');
      try {
        const stat=await fs.stat(file);
        if(stat.size<=4+2*width*height){
          const contents=await fs.readFile(file);
          if(valid(contents,width,height,exactSize)){
            if(Date.now()-stat.mtimeMs>3600000){
              const now=new Date();
              await fs.utimes(file,now,now).catch(()=>{});
            }
            return contents;
          }
        }
      } catch { /* Re-render when the cache entry is unreadable. */ }
      const bytes=await raster(...args);
      if(bytes.length>maxBytes||!valid(bytes,width,height,exactSize))return bytes;
      const temporary=file+'.'+randomUUID()+'.tmp';
      try {
        await fs.writeFile(temporary,bytes,{flag:'wx',mode:0o600});
        await fs.rename(temporary,file);
      } catch {
        await fs.unlink(temporary).catch(()=>{});
      }
      return bytes;
    },
    async close() {
      if(!used)return;
      try {
        const entries=[];
        const handle=await fs.opendir(directory);
        for await(const entry of handle){
          if(!entry.isFile())continue;
          const file=path.join(directory,entry.name);
          const stat=await fs.stat(file).catch(()=>null);
          if(!stat)continue;
          if(filenamePattern.test(entry.name))entries.push({file,size:stat.size,mtime:stat.mtimeMs});
          else if(Date.now()-stat.mtimeMs>86400000 && entry.name.endsWith('.tmp'))
            await fs.unlink(file).catch(()=>{});
        }
        entries.sort((a,b)=>b.mtime-a.mtime);
        let total=0;
        for(const [index,entry] of entries.entries()){
          total+=entry.size;
          if(index>=maxFiles||total>maxBytes)await fs.unlink(entry.file).catch(()=>{});
        }
      } catch { /* Cache eviction is best effort. */ }
    },
  };
};
