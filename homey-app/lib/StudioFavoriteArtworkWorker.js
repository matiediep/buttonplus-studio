'use strict';

const {parentPort,workerData}=require('node:worker_threads');
const {prepare}=require('./StudioFavoriteArtwork');
const renderer=require('./native/SvgRasterizerWorker');
const createCache=require('./native/SvgRasterCache');

const {favorites,edge}=workerData;
const create=({cacheDirectory})=>{
  const cache=createCache(cacheDirectory);
  return {
    render:(...args)=>cache.render(renderer.raster,args),
    close:()=>cache.close(),
  };
};

prepare(favorites,{edge,create}).then(
  result=>parentPort.postMessage({result,backend:renderer.backend}),
  error=>parentPort.postMessage({error:error.message,backend:renderer.backend})
);
