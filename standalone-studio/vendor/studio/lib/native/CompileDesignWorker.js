'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const {compileDesign,compileSavedDesign}=require('./CompileDesign');
const Icons=require('../../settings/icon-library');

function readSwitchStates(switches) {
  return new Promise(resolve=>{
    parentPort.once('message',({states})=>resolve(states));
    parentPort.postMessage({switches});
  });
}

async function run() {
  const [state,id,hardware,previousValues,clockSettings,artwork]=workerData.args;
  Icons.setCustom(workerData.customIcons);
  try {
    const compile=workerData.saved?compileSavedDesign:compileDesign;
    const result=await compile(state,id,hardware,previousValues,
      workerData.readSwitches?readSwitchStates:undefined,clockSettings,artwork);
    // Transfer only a dedicated backing store, never a shared Buffer pool.
    if(result.wire.byteOffset||result.wire.buffer.byteLength!==result.wire.byteLength)
      result.wire=Uint8Array.from(result.wire);
    parentPort.postMessage({result,backend:require('./SvgRasterizer').lastBackend},[result.wire.buffer]);
  } catch(error) {
    parentPort.postMessage({error:{message:error.message,code:error.code}});
  }
}

void run();
