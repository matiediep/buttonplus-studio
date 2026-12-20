'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const cacheVersion='rgb565-resvg-2.6.2-roboto-v1';

/** Identify pixels by renderer version, dimensions, options and source. */
function key([svg,width,height,background,exactSize=false]){
  return createHash('sha256').update(JSON.stringify([cacheVersion,width,height,background,exactSize])).update(svg).digest('hex');
}

/** Check the RGB header and byte length before returning cached data. */
function valid(bytes,width,height,exactSize) {
  if(bytes.length<6)return false;
  const w=bytes.readUInt16LE(0),h=bytes.readUInt16LE(2);
  return w>0&&h>0&&w<=width&&h<=height&&(!exactSize||(w===width&&h===height))&&bytes.length===4+2*w*h;
}

/** Read only bounded, validated raster files from the private cache. */
async function read(directory,hash,width,height,exactSize){
  if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))return;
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
}
module.exports={key,read,valid};
