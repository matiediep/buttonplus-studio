'use strict';

const {parentPort,workerData}=require('node:worker_threads');
const {prepare}=require('./StudioFavoriteArtwork');
const renderer=require('./native/SvgRasterizerWorker');
const Index=require('./FavoriteArtworkIndex');

const {favorites,edge}=workerData;
/** Keep source references and rendering local to this placement worker. */
const create=({cacheDirectory})=>Index.wrap(cacheDirectory,{render:renderer.raster,close:async()=>{}});

prepare(favorites,{edge,create}).then(
  result=>parentPort.postMessage({result,backend:renderer.backend}),
  error=>parentPort.postMessage({error:error.message,backend:renderer.backend})
);
