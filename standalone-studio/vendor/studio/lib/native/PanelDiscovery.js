'use strict';

const {isIPv4}=require('node:net');
const {randomBytes}=require('node:crypto');

/** Convert a system IPv4 address to an unsigned number for subnet arithmetic. */
const number=ip=>ip.split('.').reduce((value,part)=>value*256+Number(part),0);
/** Format a subnet boundary without allocating a list of hosts. */
const dotted=value=>[24,16,8,0].map(shift=>(value>>>shift)&255).join('.');

/** Select only usable peers on the chosen adapter, including interior .0 and .255 addresses. */
function panelSubnet({address,netmask}){
 if(!isIPv4(address)||!isIPv4(netmask))return null;
 const mask=number(netmask),wildcard=(~mask)>>>0;
 if(!mask||(wildcard&(wildcard+1)))return null;
 const start=(number(address)&mask)>>>0,end=start+wildcard;
 return {
  label:dotted(start)+'/'+Math.clz32(wildcard),
  broadcast:wildcard>1?dotted(end):null,
  contains(ip){
   if(!isIPv4(ip)||ip===address)return false;
   const value=number(ip);
   return value>=0x01000000&&value<0xe0000000&&(value>>>24)!==127&&
    (wildcard>1?value>start&&value<end:value>=start&&value<=end);
  },
 };
}

/** Collect untrusted source addresses for the normal HTTP identity check, even on large LANs. */
function discoverPanelAddresses(address,subnet){
 if(!subnet?.broadcast)return Promise.resolve([]);
 return new Promise(resolve=>{
  const found=new Set();
  const query=Buffer.concat([Buffer.from('BP+FIND1'),randomBytes(8)]);
  const reply=Buffer.from(query);
  reply.write('BP+HERE1');
  let socket,retry,done=false;
  const timer=setTimeout(finish,1100);
  /** Keep HTTP discovery usable when broadcasts are blocked or the adapter disappears. */
  function finish(){
   if(done)return;
   done=true;
   clearTimeout(timer);
   clearTimeout(retry);
   try{socket?.close();}catch{/* Bind failed before the socket opened. */}
   resolve([...found]);
  }
  /** Repeat once to tolerate loss during Wi-Fi startup. */
  function send(){
   if(done)return;
   try{socket.send(query,8081,subnet.broadcast);}catch{finish();}
  }
  try{
   socket=require('node:dgram').createSocket('udp4');
   socket.on('error',finish);
   socket.on('message',(data,peer)=>{
    if(!done&&peer.port===8081&&data.equals(reply)&&subnet.contains(peer.address))found.add(peer.address);
   });
   socket.bind(0,address,()=>{
    if(done)return;
    try{socket.setBroadcast(true);}catch{return finish();}
    retry=setTimeout(send,450);
    send();
   });
  }catch{finish();}
 });
}

module.exports={panelSubnet,discoverPanelAddresses};
