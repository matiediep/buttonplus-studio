const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function checkAbort(signal){if(signal?.aborted)throw signal.reason||new Error("USB read cancelled.");}
// Linear SLIP parsing instead of copying the growing packet once per byte.
export async function readSlipFrame(transport,timeout=5000){
 const deadline=Date.now()+timeout,frame=new Uint8Array(65536);let length=0,started=false,escaped=false;
 while(Date.now()<deadline){
  checkAbort(transport.signal);
  if(transport.readError)throw transport.readError;
  const bytes=transport.buffer;transport.buffer=new Uint8Array(0);
  for(let i=0;i<bytes.length;i++){
   let byte=bytes[i];
   if(!started){if(byte!==0xc0)throw new Error("Invalid USB packet. Reconnect the panel.");started=true;continue;}
   if(escaped){if(byte===0xdc)byte=0xc0;else if(byte===0xdd)byte=0xdb;else throw new Error("Corrupt USB packet.");escaped=false;}
   else if(byte===0xdb){escaped=true;continue;}
   else if(byte===0xc0){if(!length)continue;transport.buffer=bytes.subarray(i+1);return frame.slice(0,length);}
   if(length===frame.length)throw new Error("USB packet too large.");frame[length++]=byte;
  }
  if(transport.waitForData)await transport.waitForData(Math.max(1,deadline-Date.now()));else await pause(2);
 }
 throw new Error("Panel stopped responding. Check USB and try again.");
}
// Espressif's READ_FLASH terminates each request with a separate 16-byte MD5 frame.
export async function readFlashVerified(loader,address,size,onPacket=null,md5){
 if(!loader.IS_STUB)throw new Error("USB read stub is not running.");
 const result=new Uint8Array(size),block=0x40000;
 for(let offset=0;offset<size;offset+=block){
  checkAbort(loader.transport.signal);
  const count=Math.min(block,size-offset),header=new Uint8Array(16),view=new DataView(header.buffer);
  // Match Espressif esptool: 4096-byte data packets, window 64.
  // The native receiver drains the OS port independently of renderer activity.
  [address+offset,count,4096,64].forEach((n,i)=>view.setUint32(i*4,n,true));
  if(await loader.checkCommand('read flash',loader.ESP_READ_FLASH,header)!==0)throw new Error("Panel refused USB read.");
  let received=0;
  while(received<count){
   const packet=await loader.transport.read(5000);
   if(!packet.length||packet.length>Math.min(4096,count-received))throw new Error("Invalid USB packet length.");
   if(packet.length<4096&&received+packet.length!==count)throw new Error(`Incomplete USB packet at 0x${(address+offset+received).toString(16)} (${packet.length} instead of 4096 bytes).`);
   result.set(packet,offset+received);received+=packet.length;
   const ack=new Uint8Array(4);new DataView(ack.buffer).setUint32(0,received,true);await loader.transport.write(ack);
   onPacket?.(packet,offset+received,size);if(received%65536===0)await pause(0);checkAbort(loader.transport.signal);
  }
  const digest=await loader.transport.read(5000);
  if(digest.length!==16)throw new Error("Final USB checksum packet missing.");
  const expected=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  if(await md5(result.subarray(offset,offset+count))!==expected)throw new Error("USB read is corrupt. Create a new backup.");
 }
 return result;
}
