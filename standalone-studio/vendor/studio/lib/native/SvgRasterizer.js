'use strict';

const path = require('node:path');

module.exports = function createSvgRasterizer() {
  const {workerData}=require('node:worker_threads');
  if(workerData?.task==='buttonplus-compile')return {
    render:require('./SvgRasterizerWorker').raster,
    async close(){},
  };
  let worker, pending, stopped;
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
    worker.on('message',({data,error})=>{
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
      if(worker)await worker.terminate();
    },
  };
};
