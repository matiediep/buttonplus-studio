'use strict';
const connect=require('./StudioMqttClient');
const {randomBytes}=require('node:crypto');
const {parentPort,workerData}=require('node:worker_threads');

function connectionError(error) {
  if([4,5,134,135].includes(error?.code)||/not authorized|bad user|authentication/i.test(error?.message||''))return new Error('Inloggen op de MQTT-server is geweigerd. Controleer gebruikersnaam en wachtwoord.');
  if(error?.code==='ENOTFOUND')return new Error('De MQTT-servernaam is niet gevonden. Controleer het serveradres.');
  if(error?.code==='ECONNREFUSED')return new Error('De MQTT-server weigert de verbinding. Controleer het adres, de poort en of de server draait.');
  if(/CERT|TLS|SSL/.test(error?.code||''))return new Error('De beveiligde MQTT-verbinding kon niet worden gecontroleerd. Controleer het servercertificaat.');
  return new Error('De MQTT-server is niet bereikbaar. Controleer het adres, de poort en het netwerk.');
}

// A separate, short-lived connection tests the draft without changing the saved
// runtime connection. The panel broker test also validates the panel subscription.
async function testConnection(broker,timeout=5000,subscribe) {
  let client,timer;
  try{
    await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(new Error('Geen antwoord van de MQTT-server. Controleer het adres, de poort en het netwerk.')),timeout);
      try{
        client=connect(broker.url,{port:broker.port,username:broker.username||undefined,password:broker.password||undefined,
          clientId:'studio-test-'+randomBytes(8).toString('hex'),clean:true,reconnectPeriod:0,connectTimeout:timeout,queueQoSZero:false});
        client.once('connect',()=>{
          if(!subscribe)return resolve();
          client.subscribe(subscribe,{qos:1},(error,grants)=>{
            if(error||!grants?.some(grant=>grant.qos===0||grant.qos===1))
              return reject(new Error('Het paneelabonnement op de MQTT-server is geweigerd.'));
            resolve();
          });
        });
        client.on('error',error=>reject(connectionError(error)));
      }catch(error){reject(connectionError(error));}
    });
    return {connected:true};
  }finally{clearTimeout(timer);client?.end(true);}
};

async function run({broker,timeout,subscribe}) {
  try {return await testConnection(broker,timeout,subscribe);}
  catch(error) {return {error:error.message};}
}

if(parentPort){
  void run(workerData).then(reply=>parentPort.postMessage(reply));
}else{
  process.once('message',async request=>{
    const reply=await run(request);
    process.send(reply,()=>process.disconnect());
  });
}
