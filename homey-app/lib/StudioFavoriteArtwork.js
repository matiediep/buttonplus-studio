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

async function download(url,request,signal) {
  const {imageSize}=require('image-size');
  try {
    for(let redirects=0;redirects<=2;++redirects){
      const response=await request(url,{timeout:4000,size:maxBytes,redirect:'manual',signal});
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

async function prepare(favorites,{edge=Pages.FAVORITE_ART_SIZE,request=require('./StudioFetch'),create=require('./native/SvgRasterizer')}={}) {
  const sources=new Map();
  for(const [device,items] of Object.entries(favorites))for(const item of Pages.mediaFavoriteItems(items)){
    const url=imageUrl(item.image);
    if(!url)continue;
    if(!sources.has(url))sources.set(url,[]);
    sources.get(url).push([device,item.id]);
  }
  const result={edge,images:[],devices:Object.create(null)};
  if(!sources.size)return result;
  const rasterizer=create({cacheDirectory:'/userdata/studio-raster-cache'});
  const covers=[...sources.entries()];
  const signal=AbortSignal.timeout(30000);
  try {
    for(let offset=0;offset<covers.length&&offset<128&&!signal.aborted&&result.images.length<Pages.MAX_FAVORITE_ART;offset+=6){
      const batch=covers.slice(offset,Math.min(offset+6,128));
      const sources=await Promise.all(batch.map(([url])=>download(url,request,signal)));
      for(const [index,data] of sources.entries()){
        if(!data||result.images.length===Pages.MAX_FAVORITE_ART)continue;
        const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${edge}" height="${edge}"><image width="${edge}" height="${edge}" xlink:href="${data}"/></svg>`;
        try{
          const image=await rasterizer.render(svg,edge,edge,'#000000',true);
          if(image.length!==4+edge*edge*2)continue;
          const slot=result.images.push(image.subarray(4).toString('base64'))-1;
          for(const [device,id] of batch[index][1])(result.devices[device]??=Object.create(null))[id]=slot;
        }catch { /* Skip artwork that cannot be rasterized. */ }
      }
    }
  }finally {await rasterizer.close();}
  return result;
}

async function prepareWithWorker(favorites,edge) {
  const {Worker}=require('node:worker_threads');
  const worker=new Worker(path.join(__dirname,'StudioFavoriteArtworkWorker.js'),{
    execArgv:[],workerData:{favorites,edge},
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
