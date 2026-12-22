'use strict';
// Publish only Studio's two authenticated device ports on a private Mac interface.
const net=require('node:net');
const os=require('node:os');
const fs=require('node:fs/promises');
const path=require('node:path');
const ports=[49880,49881];

/** Select the private IPv4 address of the configured interface, excluding VPNs and loopback. */
function addressOf(rows=[]){
 return rows.find(row=>!row.internal&&row.family==='IPv4'&&net.isIPv4(row.address)&&
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(row.address))?.address;
}

/** Pass bytes through unchanged to the matching loopback port and close both ends on failure. */
function forward(client,port){
 const upstream=net.connect({host:'127.0.0.1',port});
 const close=()=>{client.destroy();upstream.destroy();};
 for(const socket of [client,upstream]){
  socket.on('error',close).on('close',close);
  socket.setTimeout(120000,close);
 }
 client.pipe(upstream).pipe(client);
}

/** Wait for the listener before publishing an address to the controller. */
function listen(address,port){
 return new Promise((resolve,reject)=>{
  const server=net.createServer(client=>forward(client,port));
  server.maxConnections=64;
  server.once('error',reject);
  server.listen(port,address,()=>resolve(server));
 });
}

/** Replace the complete listener pair on an address change; retry transient failures on the next tick. */
async function monitor(device,folder){
 const file=path.join(folder,'address');
 let active,servers=[];
 for(;;){
  const next=addressOf(os.networkInterfaces()[device]);
  if(!active||active!==next||servers.some(server=>!server.listening)){
   for(const server of servers)server.close();
   servers=[];
   active=undefined;
   await fs.rm(file,{force:true});
   if(next){
    try{
     for(const port of ports)servers.push(await listen(next,port));
     await fs.writeFile(file+'.tmp',next+'\n',{mode:0o600});
     await fs.rename(file+'.tmp',file);
     active=next;
    }catch(error){console.error('Studio listener:',error.code);}
   }
  }
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
}
if(require.main===module)monitor(process.argv[2],process.argv[3]).catch(error=>{console.error(error.code);process.exit(1);});
module.exports={addressOf};
