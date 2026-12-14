'use strict';
const {join}=require('node:path');
const {Worker}=require('node:worker_threads');
const Icons=require('../../settings/icon-library');
const {idPattern}=require('../../settings/custom-icons');

function compileDesign(...args) {return compileInWorker(false,...args);}
function compileSavedDesign(...args) {return compileInWorker(true,...args);}

async function compileInWorker(saved,state,id,hardware,previousValues,readSwitchStates,clockSettings,artwork) {
  // Worker construction already copies the selected graph. Validate unsaved workspaces in full.
  if(saved)state=require('./panel-references')(state,id);
  const worker=new Worker(join(__dirname,'CompileDesignWorker.js'),{
    execArgv:[],
    workerData:{task:'buttonplus-compile',saved,args:[state,id,hardware,previousValues,clockSettings,artwork],
      customIcons:Icons.all().filter(icon=>idPattern.test(icon.id)),readSwitches:!!readSwitchStates},
  });
  try {
    return await new Promise((resolve,reject)=>{
      worker.once('error',reject);
      worker.once('exit',code=>reject(new Error(`De ontwerpcompiler is gestopt (worker ${code}).`)));
      worker.on('message',async ({switches,result,error,backend})=>{
        if(switches){
          try {worker.postMessage({states:await readSwitchStates(switches)});}
          catch(failure){reject(failure);}
          return;
        }
        if(backend)require('./SvgRasterizer').lastBackend=backend;
        if(error){reject(Object.assign(new Error(error.message),{code:error.code}));return;}
        result.wire=Buffer.from(result.wire.buffer,result.wire.byteOffset,result.wire.byteLength);
        Object.setPrototypeOf(result.favoriteArtwork,null);
        resolve(result);
      });
    });
  } finally {await worker.terminate();}
}

module.exports={compileDesign,compileSavedDesign};
