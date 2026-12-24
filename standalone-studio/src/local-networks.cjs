'use strict';
const os=require('node:os');

/** Converts an IPv4 address to its unsigned subnet comparison value. */
const ipNumber=ip=>ip.split('.').reduce((n,b)=>(n*256+Number(b))>>>0,0);

/** Lists local IPv4 adapters used for Desktop discovery and transport. */
function interfaces(){
 return Object.entries(os.networkInterfaces()).flatMap(([name,items])=>items
  .filter(item=>item.family==='IPv4'&&!item.internal&&item.netmask&&
   !/^(?:0|127|169\.254|22[4-9]|2[3-5]\d)\./.test(item.address)&&
   !/^(utun|tun|tailscale|docker|veth|bridge|vEthernet \((Default Switch|WSL|Docker)|virbr|vmnet|vboxnet|wg\d)/i.test(name))
  .map(item=>({name,address:item.address,netmask:item.netmask,prefix:item.address.split('.').slice(0,3).join('.')})));
}

/** Selects one adapter per subnet, preferring the bound adapter. */
function discoveryNetworks(networks,preferredAddress){
 const choices=new Map();
 for(const network of networks){
  const subnet=((ipNumber(network.address)&ipNumber(network.netmask))>>>0)+'/'+network.netmask;
  if(!choices.has(subnet)||network.address===preferredAddress)choices.set(subnet,network);
 }
 return [...choices.values()];
}

/** Lists the neighboring IPv4 hosts in the adapter's subnet, capped at its /24 block. */
function localScanHosts(network){
 const mask=ipNumber(network.netmask);
 const subnet=(ipNumber(network.address)&mask)>>>0;
 const broadcast=(subnet|~mask)>>>0;
 const pointToPoint=(~mask>>>0)<=1;
 return Array.from({length:254},(_,index)=>network.prefix+'.'+(index+1)).filter(address=>{
  const ip=ipNumber(address);
  return address!==network.address&&((ip&mask)>>>0)===subnet&&
   (pointToPoint||(ip!==subnet&&ip!==broadcast));
 });
}

module.exports={ipNumber,interfaces,discoveryNetworks,localScanHosts};
