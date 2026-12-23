'use strict';

const {parentPort,workerData}=require('node:worker_threads');
const {prepare}=require('./StudioFavoriteArtwork');
const renderer=require('./native/SvgRasterizerWorker');
const Index=require('./FavoriteArtworkIndex');

const {favorites,edge,transient}=workerData;
/** Live favourites bypass the persistent placement raster cache. */
const create=({cacheDirectory})=>{
  const rasterizer={render:renderer.raster,close:async()=>{}};
  return transient?rasterizer:Index.wrap(cacheDirectory,rasterizer);
};

prepare(favorites,{edge,create}).then(
  result=>parentPort.postMessage({result,backend:renderer.backend}),
  error=>parentPort.postMessage({error:error.message,backend:renderer.backend})
);
