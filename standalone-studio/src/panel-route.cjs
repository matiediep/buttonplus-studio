'use strict';
const {createSocket}=require('node:dgram');
const {isIPv4}=require('node:net');

/** Ask the OS which local IPv4 it would use, without sending a datagram or resolving DNS. */
module.exports=async function panelRoute(target){
 if(!isIPv4(target))return null;
 const socket=createSocket('udp4');
 try{
  return await new Promise((resolve,reject)=>{
   socket.once('error',reject);
   socket.connect(49880,target,()=>resolve(socket.address().address));
  });
 }catch{return null;}
 finally{socket.close();}
};
