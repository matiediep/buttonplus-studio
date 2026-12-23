'use strict';

const path=require('node:path');
const Pages=require('../settings/device-pages');

const formats={jpg:'jpeg',png:'png',gif:'gif',webp:'webp'};
const maxBytes=512*1024;

function imageUrl(value) {
  if(typeof value!=='string'||value.length>4096)return;
  try {
    const url=new URL(value);
    if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;
  } catch { /* Invalid artwork URLs are optional. */ }
}

/** Track the shortest validity across redirects without storing remote addresses. */
async function download(url,request,signal,policy) {
  const {imageSize}=require('image-size');
  try {
    for(let redirects=0;redirects<=2;++redirects){
      const response=await request(url,{timeout:4000,size:maxBytes,redirect:'manual',signal});
      policy.ttl=Math.min(policy.ttl,require('./FavoriteArtworkIndex').lifetime(response.headers));
      if([301,302,303,307,308].includes(response.status)){
        const location=response.headers.get('location');
        response.body?.destroy();
        if(!location||redirects===2)return;
        const next=imageUrl(new URL(location,url).href);
        if(!next||new URL(next).origin!==new URL(url).origin&&!next.startsWith('https:'))return;
        url=next;
        continue;
      }
      if(!response.ok){response.body?.destroy();return;}
      const bytes=await response.buffer();
      const {width,height,type}=imageSize(bytes);
      if(!Object.hasOwn(formats,type)||!width||!height||width>2048||height>2048)return;
      return `data:image/${formats[type]};base64,${bytes.toString('base64')}`;
    }
  } catch { /* The preset can be used without artwork. */ }
}

/** Resolve an optional thumbnail, skipping both HTTP and rendering on a hit. */
async function thumbnail(url,edge,rasterizer,request,signal){
  const {index}=rasterizer;
  const id=index?.identify(url,edge);
  const cached=await index?.lookup(id,edge);
  if(cached!==undefined)return cached;
  const policy={ttl:Infinity};
  const data=await download(url,request,signal,policy);
  if(!data){
    if(!signal.aborted)index?.remember(id,Math.min(120000,policy.ttl));
    return;
  }
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${edge}" height="${edge}"><image width="${edge}" height="${edge}" xlink:href="${data}"/></svg>`;
  const args=[svg,edge,edge,'#000000',true];
  try{
    const image=policy.ttl<0&&rasterizer.transient?await rasterizer.transient(...args):await rasterizer.render(...args);
    if(image.length!==4+edge*edge*2)return;
    index?.remember(id,policy.ttl,args);
    return image;
  }catch{ /* Skip artwork that cannot be rasterized. */ }
}

/** Reuse the same source index when running without the placement worker. */
function createRasterizer({cacheDirectory}){
  return require('./FavoriteArtworkIndex').wrap(cacheDirectory,require('./native/SvgRasterizer')());
}

/** Resolve at most six images concurrently and assign slots in source order. */
async function prepare(favorites,{edge=Pages.FAVORITE_ART_SIZE,request=require('./StudioFetch'),create=createRasterizer}={}) {
  const sources=new Map();
  for(const [device,items] of Object.entries(favorites))for(const item of Pages.mediaFavoriteItems(items)){
    const url=imageUrl(item.image);
    if(!url)continue;
    if(!sources.has(url)){
      if(sources.size>=128)continue;
      sources.set(url,[]);
    }
    sources.get(url).push([device,item.id]);
  }
  const result={edge,images:[],devices:Object.create(null)};
  if(!sources.size)return result;
  const rasterizer=await create({cacheDirectory:'/userdata/studio-raster-cache'});
  const covers=[...sources.entries()];
  const signal=AbortSignal.timeout(30000);
  const pixels=[];
  let next=0,remaining=Pages.MAX_FAVORITE_ART;
  // Reserve a slot before fetching. A failed request frees it for the next URL.
  async function consume(){
    while(next<covers.length&&remaining&&!signal.aborted){
      const position=next++;
      remaining--;
      const image=await thumbnail(covers[position][0],edge,rasterizer,request,signal);
      if(image)pixels[position]=image.subarray(4).toString('base64');
      else remaining++;
    }
  }
  try{
    await Promise.all(Array.from({length:Math.min(6,covers.length)},consume));
    pixels.forEach((value,position)=>{
      const slot=result.images.push(value)-1;
      for(const [device,id] of covers[position][1])(result.devices[device]??=Object.create(null))[id]=slot;
    });
  }finally{await rasterizer.close();}
  return result;
}

/** Isolate rasterisation and bypass persistent storage for on-demand images. */
async function prepareWithWorker(favorites,edge,transient=false) {
  const {Worker}=require('node:worker_threads');
  const worker=new Worker(path.join(__dirname,'StudioFavoriteArtworkWorker.js'),{
    execArgv:[],workerData:{favorites,edge,transient},
  });
  try {
    return await new Promise((resolve,reject)=>{
      worker.once('error',reject);
      worker.once('exit',code=>reject(new Error(`Beeldverwerking van favorieten is gestopt (worker ${code}).`)));
      worker.once('message',({result,error,backend})=>{
        if(backend)require('./native/SvgRasterizer').lastBackend=backend;
        if(error)reject(new Error(error));
        else resolve(result);
      });
    });
  } finally {
    await worker.terminate();
  }
}

async function prepareInWorker(favorites,edge) {
  const images=Object.fromEntries(Object.entries(favorites).map(([device,items])=>[
    device,(Pages.mediaFavoriteItems(items)).filter(item=>imageUrl(item.image)).map(({id,image})=>({id,image})),
  ]));
  if(!Object.values(images).some(items=>items.length))
    return {edge,images:[],devices:Object.create(null)};
  try { return await prepareWithWorker(images,edge); }
  catch { return {edge,images:[],devices:Object.create(null)}; }
}

module.exports={prepare,prepareInWorker};

// Keep one active fetch and only the latest pending selection per panel.
const jobs=new WeakMap();

/** Resolve the placed identity against the player's current catalogue, never a panel-supplied URL. */
async function sendCover(panel,request,job){
  const {app,settings}=panel.homey;
  const applied=()=>require('./StudioAppliedDesigns').runtime(settings)[panel.buttonId];
  const design=applied();
  const valid=()=>!panel.stopped&&!panel.disabled&&!panel.deleted&&!app.runtime.closed&&
    !app.studio.uploading?.has(panel.buttonId)&&design?.active&&design===applied()&&
    design.native?.token===request.subarray(0,4).toString('hex')&&!job.next;
  if(!valid())return;
  for(const [device,refs] of Object.entries(design.native.favoriteArtwork||{})){
    if(!Object.values(refs).includes(request[12]))continue;
    const favorites=await app.studio.mediaFavorites(new Set([device]),{includeArtwork:true});
    if(!valid())return;
    // A shared station can still be available through a different placed player.
    const item=Pages.mediaFavoriteItems(favorites[device]).find(row=>
      Object.hasOwn(refs,row.id)&&refs[row.id]===request[12]&&imageUrl(row.image));
    if(!item)continue;
    const edge=Pages.FAVORITE_LARGE_ART_SIZE;
    const result=await prepareWithWorker({[device]:[{id:item.id,image:item.image}]},edge,true);
    if(!result.images[0]||!valid())return;
    const pixels=Buffer.from(result.images[0],'base64');
    if(pixels.length!==edge*edge*2)return;
    const header=Buffer.alloc(21);
    request.copy(header,0,0,12);
    header[13]=request[12];
    header.writeUInt16LE(edge,14);
    header.writeUInt16LE(edge,16);
    return app.runtime.panelHttp().uploadBulk(panel.nativeId,'artwork',[header,pixels]);
  }
}

/** Coalesce retries without blocking button events or keeping pixel buffers between requests. */
module.exports.respond=async function respond(panel,request){
  if(request.length!==13||!request[12])return;
  const pending=jobs.get(panel);
  if(pending){
    if(!pending.active.equals(request))pending.next=request;
    return;
  }
  const job={active:request};
  jobs.set(panel,job);
  try{
    while(job.active){
      try{await sendCover(panel,job.active,job);}
      catch{/* Optional image. The visible panel retries with backoff. */}
      job.active=job.next;
      job.next=null;
    }
  }finally{jobs.delete(panel);}
};
