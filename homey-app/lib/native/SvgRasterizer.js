'use strict';

const path = require('node:path');
const workerClosed=require('node:diagnostics_channel').channel('buttonplus.homey.rasterizer.closed');

function createWorker() {
  let worker, pending, stopped, usedBackend;
  function fail(error) {
    stopped=error;
    pending?.reject(error);
    pending=undefined;
  }
  function start() {
    const {Worker}=require('node:worker_threads');
    worker=new Worker(path.join(__dirname,'SvgRasterizerWorker.js'),{execArgv:[]});
    worker.on('error',fail);
    worker.on('exit',code=>{
      if(!stopped)fail(new Error('SVG-rasterisatie is gestopt (worker '+code+').'));
    });
    worker.on('message',({data,error,backend})=>{
      usedBackend=module.exports.lastBackend=backend;
      const request=pending;
      pending=undefined;
      if(!request)return;
      if(error!==undefined)request.reject(new Error(error));
      else request.resolve(Buffer.from(data.buffer,data.byteOffset,data.byteLength));
    });
  }
  return {
    async render(...args) {
      if(stopped)throw stopped;
      if(!worker)start();
      return new Promise((resolve,reject)=>{
        pending={resolve,reject};
        try { worker.postMessage(args); }
        catch(error) { fail(error); }
      });
    },
    async close() {
      if(!worker)return;
      const active=worker;
      worker=undefined;
      await active.terminate();
      // Notify the Homey runtime after native memory is safe to reclaim. Never publish pixels.
      workerClosed.publish(usedBackend);
    },
  };
}


module.exports = function createSvgRasterizer({cacheDirectory}={}) {
  const {workerData}=require('node:worker_threads');
  const worker=workerData?.task==='buttonplus-compile'?{
    async render(...args){
      const renderer=require('./SvgRasterizerWorker');
      try{return await renderer.raster(...args);}
      finally{module.exports.lastBackend=renderer.backend;}
    },
    async close(){},
  }:createWorker();
  if(!cacheDirectory)return worker;
  const cache=require('./SvgRasterCache')(cacheDirectory);
  return {
    render:(...args)=>cache.render(worker.render,args),
    async close() {
      await worker.close();
      await cache.close();
    },
  };
};
