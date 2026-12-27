'use strict';
const net=require('node:net');
const dns=require('node:dns');
const {setTimeout:delay}=require('node:timers/promises');
const {Bonjour}=require('bonjour-service');
const WebSocket=require('ws');
const {localScanHosts}=require('./local-networks.cjs');
const scanLimit={subnets:4,parallel:48,timeoutMs:400};
const localAddresses=new net.BlockList();
for(const [address,prefix] of [['10.0.0.0',8],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16]])
 localAddresses.addSubnet(address,prefix);
localAddresses.addSubnet('fc00::',7,'ipv6');
localAddresses.addAddress('::1','ipv6');
function vendorFromMdns(service,address){
 const txt=service.txt||{},id=String(txt.id||'');if(!/^btn_[a-z0-9]+$/i.test(id)||net.isIP(address)!==4)return null;
 return {id,address,kind:'vendor',name:service.name||`Button+ ${id}`,firmware:String(txt.fw||txt.firmware||txt.version||''),model:String(txt.md||txt.model||''),description:'Leverancierspaneel · gevonden via mDNS'+(txt.fw||txt.firmware||txt.version?'':" · firmware not yet read"),discovery:'mdns',pairingReady:false,verified:false};
}

/** Check the Home Assistant WebSocket greeting without sending credentials. */
function isHomeAssistant(url,lookup,timeoutMs=1500){
 const address=new URL('/api/websocket',url);
 address.protocol=address.protocol==='https:'?'wss:':'ws:';
 return new Promise(resolve=>{
  const socket=new WebSocket(address,{handshakeTimeout:timeoutMs,maxPayload:4096,lookup});
  const timeout=setTimeout(()=>finish(false),timeoutMs);
  function finish(found){
   clearTimeout(timeout);
   resolve(found);
   socket.terminate();
  }
  socket.once('error',()=>finish(false));
  socket.once('close',()=>finish(false));
  socket.once('message',bytes=>{
   try{
    const message=JSON.parse(bytes);
    finish(message?.type==='auth_required'&&typeof message.ha_version==='string');
   }catch{finish(false);}
  });
 });
}

async function browseHomeAssistant(){
 const services=new Map();
 let bonjour,browser;
 try{
  bonjour=new Bonjour({},()=>{});
  browser=bonjour.find({type:'home-assistant'});
  await delay(1800);
  for(const service of browser.services.slice(0,24))
   services.set(service.txt?.uuid||service.fqdn,service);
 }catch{/* Known local addresses can still be checked without multicast. */}
 finally{
  browser?.stop();
  bonjour?.destroy();
 }
 return [...services.values()];
}

/** Accept only HTTPS origins with no credentials or other URL components. */
function httpsOrigin(value){
 if(typeof value!=='string'||value.length>2048)return null;
 const url=URL.parse(value);
 return url?.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/'&&url.href===url.origin+'/'
  ?url:null;
}

/** Check an explicitly selected HTTPS address using normal DNS and TLS. */
function verifyHomeAssistantHttps(value){
 const url=httpsOrigin(value);
 return url?isHomeAssistant(url.origin):false;
}

/** Normalize IPv6 addresses for comparison with DNS and HTTPS hostnames. */
function canonicalIp(address){
 return net.isIPv6(address)&&!address.includes('%')
  ?new URL(`https://[${address}]`).hostname.slice(1,-1):address;
}

/** Use only addresses shared by DNS and the advertisement for the TLS connection. */
function advertisedAddressLookup(addresses){
 return (hostname,options,callback)=>{
  dns.lookup(hostname,{all:true},(error,records)=>{
   if(error)return callback(error);
   const matching=records.filter(record=>addresses.has(canonicalIp(record.address)));
   if(!matching.length)return callback(new Error('Home Assistant DNS address was not advertised.'));
   if(options.all)return callback(null,matching);
   callback(null,matching[0].address,matching[0].family);
  });
 };
}

/** Probe only the standard Home Assistant port on a bounded set of local IPv4 hosts. */
async function scanHomeAssistantLan(networks,accepts,probe){
 const subnets=networks.filter(network=>localAddresses.check(network.address)).slice(0,scanLimit.subnets);
 const urls=[...new Set(subnets.flatMap(localScanHosts))]
  .filter(ip=>localAddresses.check(ip))
  .map(ip=>`http://${ip}:8123`).filter(accepts);
 const results=[];
 let next=0;
 await Promise.all(Array.from({length:Math.min(scanLimit.parallel,urls.length)},async()=>{
  while(next<urls.length){
   const index=next++;
   const url=urls[index];
   if(await probe(url,undefined,scanLimit.timeoutMs))results[index]={name:'Home Assistant',url};
  }
 }));
 return results.filter(Boolean);
}

/** Find confirmed installations and optionally expose HTTPS addresses for explicit verification. */
async function discoverHomeAssistant(knownUrls,{
 accepts=()=>true,browse=browseHomeAssistant,includeUnverified=false,getScanNetworks,checkAddress=isHomeAssistant,
}={}){
 const probes=new Map(),verifiedHosts=new Set();
 /** Share a probe for the same URL and address restrictions within this search. */
 function probe(url,addresses,timeoutMs){
  const key=addresses?JSON.stringify([url,...addresses]):url;
  if(!probes.has(key))probes.set(key,checkAddress(url,addresses&&advertisedAddressLookup(addresses),timeoutMs));
  return probes.get(key);
 }
 /** Prefer a verified HTTPS origin, then try the advertised local HTTP addresses. */
 async function findService(service){
  const name=service.txt?.location_name||service.name;
  const ips=(service.addresses||[]).filter(ip=>net.isIP(ip)).slice(0,8);
  const addresses=new Set(ips.filter(ip=>localAddresses.check(ip,net.isIPv4(ip)?'ipv4':'ipv6')).map(canonicalIp).sort());
  const {internal_url,external_url,base_url}=service.txt||{};
  const announced=[...new Set([internal_url,external_url,base_url].map(value=>httpsOrigin(value)?.origin))]
   .filter(url=>url&&accepts(url));
  const results=[];
  for(const url of announced){
   const hostname=new URL(url).hostname.replace(/^\[|\]$/g,'');
   const direct=net.isIP(hostname);
   if(addresses.size&&(!direct||addresses.has(hostname))&&await probe(url,direct?undefined:addresses)){
    // Do not suggest a plaintext alternative for an installation already verified over TLS.
    if(service.port===8123)for(const ip of addresses)verifiedHosts.add('http://'+ip+':8123');
    return [{name,url}];
   }
   if(includeUnverified)results.push({name,url,requiresConfirmation:true});
  }
  if(Number.isInteger(service.port)&&service.port>=1&&service.port<=65535){
   for(const address of ips.filter(net.isIPv4).slice(0,4)){
    const url=`http://${address}:${service.port}`;
    if(accepts(url)&&await probe(url)){
     results.unshift({name,url});
     break;
    }
   }
  }
  return results;
 }
 const known=knownUrls.map(async input=>{
  const url=new URL(input).origin;
  return accepts(url)&&await probe(url)?[{name:'Home Assistant',url}]:[];
 });
 const services=await browse();
 const advertised=services.map(findService);
 const results=new Map();
 for(const result of (await Promise.all([...advertised,...known])).flat()){
  const previous=results.get(result.url);
  if(!previous||previous.requiresConfirmation&&!result.requiresConfirmation)results.set(result.url,result);
 }
 // An explicit search also covers installations without mDNS, even when localhost answered.
 if(getScanNetworks){
  const missing=url=>!results.has(url)&&!verifiedHosts.has(url)&&accepts(url);
  for(const result of await scanHomeAssistantLan(getScanNetworks(),missing,probe))results.set(result.url,result);
 }
 return [...results.values()];
}

module.exports={vendorFromMdns,discoverHomeAssistant,verifyHomeAssistantHttps};
