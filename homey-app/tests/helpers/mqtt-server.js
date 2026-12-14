'use strict';

const {createServer}=require('node:net');
const {once}=require('node:events');
const {pathToFileURL}=require('node:url');

// Use Desktop's broker as an independent MQTT peer in Homey client tests.
module.exports=async function startMqttServer(t) {
  const entry=require.resolve('aedes',{paths:[require.resolve('../../../standalone-studio/package.json')]});
  const {Aedes}=await import(pathToFileURL(entry));
  const broker=await Aedes.createBroker();
  const server=createServer(broker.handle);
  t.after(async()=>{
    await new Promise(resolve=>broker.close(resolve));
    if(server.listening)await new Promise(resolve=>server.close(resolve));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {broker,port:server.address().port};
};
