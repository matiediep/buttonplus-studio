'use strict';
const {fork}=require('node:child_process');
const {existsSync}=require('node:fs');
const {join}=require('node:path');
const {Worker}=require('node:worker_threads');
const probeFile=join(__dirname,'StudioMqttProbeProcess.js');
const unavailable=new Set(['ENOENT','EACCES','EPERM']);

function processProbe(broker,timeout,subscribe) {
  return new Promise((resolve,reject)=>{
    const child=fork(probeFile,{
      stdio:['ignore','ignore','ignore','ipc'],
      execArgv:[],
      // Some Linux launchers remove the original Node path after startup.
      execPath:process.platform==='linux'&&!existsSync(process.execPath)?'/proc/self/exe':process.execPath,
      env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},
    });
    let reply;
    const timeoutError=()=>new Error('Geen antwoord van de MQTT-server. Controleer het adres, de poort en het netwerk.');
    const deadline=setTimeout(()=>{child.kill();reject(timeoutError());},timeout+2000);
    child.once('message',result=>{reply=result;});
    child.once('error',error=>{
      clearTimeout(deadline);
      child.kill();
      reject(error);
    });
    child.once('exit',()=>{
      clearTimeout(deadline);
      if(reply?.connected===true)resolve(reply);
      else reject(reply?.error?new Error(reply.error):timeoutError());
    });
    child.send({broker,timeout,subscribe},error=>{
      if(!error)return;
      clearTimeout(deadline);
      child.kill();
      reject(error);
    });
  });
}

async function workerProbe(broker,timeout,subscribe) {
  const worker=new Worker(probeFile,{execArgv:[],workerData:{broker,timeout,subscribe}});
  let deadline;
  try {
    return await new Promise((resolve,reject)=>{
      deadline=setTimeout(()=>reject(new Error('Geen antwoord van de MQTT-server. Controleer het adres, de poort en het netwerk.')),timeout+2000);
      worker.once('message',reply=>reply?.connected?resolve(reply):reject(new Error(reply?.error)));
      worker.once('error',reject);
      worker.once('exit',()=>reject(new Error('De MQTT-verbindingstest is gestopt.')));
    });
  } finally {
    clearTimeout(deadline);
    await worker.terminate();
  }
}

module.exports=async function testConnection(broker,timeout=5000,subscribe) {
  try {return await processProbe(broker,timeout,subscribe);}
  catch(error) {
    if(!unavailable.has(error.code))throw error;
    return workerProbe(broker,timeout,subscribe);
  }
};
