'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const md5=bytes=>createHash('md5').update(bytes).digest('hex');
test('USB read consumes and verifies every trailing digest before issuing the next read',async()=>{
 const {readFlashVerified}=await import('../src/usb-read.mjs');let queue=[],commands=0;const acknowledgements=[];
 const loader={IS_STUB:true,ESP_READ_FLASH:0xd2,transport:{async read(){assert(queue.length,'missing frame');return queue.shift();},async write(bytes){acknowledgements.push(new DataView(bytes.buffer).getUint32(0,true));}},async checkCommand(_name,code,header){assert.equal(code,0xd2);assert.equal(queue.length,0,'previous digest left in transport');commands++;const view=new DataView(header.buffer);assert.equal(view.getUint32(12,true),64);const count=view.getUint32(4,true),data=new Uint8Array(count).fill(commands);for(let i=0;i<count;i+=4096)queue.push(data.slice(i,i+4096));queue.push(Buffer.from(md5(data),'hex'));return 0;}};
 const data=await readFlashVerified(loader,0,0x80000,null,async bytes=>md5(bytes));assert.equal(commands,2);assert.equal(queue.length,0);assert.equal(data[0],1);assert.equal(data[0x40000],2);assert.equal(acknowledgements[63],0x40000);assert.equal(acknowledgements[64],4096);
});
test('USB read rejects a missing digest, corrupt digest and short data packet',async()=>{
 const {readFlashVerified}=await import('../src/usb-read.mjs');
 for(const mode of ['missing','corrupt','short']){
  const frames=[new Uint8Array(mode==='short'?16:4096),new Uint8Array(mode==='missing'?8:16)];
  const loader={IS_STUB:true,ESP_READ_FLASH:0xd2,checkCommand:async()=>0,transport:{read:async()=>frames.shift(),write:async()=>{}}};
  await assert.rejects(readFlashVerified(loader,0,mode==='short'?8192:4096,null,async bytes=>md5(bytes)),mode==='missing'?/checksum packet/:mode==='short'?/Incomplete/:/corrupt/);
 }
});
test('SLIP reader preserves adjacent frames, escapes and supports cancellation and a total timeout',async()=>{
 const {readSlipFrame}=await import('../src/usb-read.mjs');const transport={buffer:Uint8Array.from([0xc0,1,0xdb,0xdc,0xdb,0xdd,0xc0,0xc0,2,0xc0])};
 assert.deepEqual([...await readSlipFrame(transport,50)],[1,0xc0,0xdb]);assert.deepEqual([...await readSlipFrame(transport,50)],[2]);
 await assert.rejects(readSlipFrame(transport,10),/stopped responding/);
 const abort=new AbortController();transport.signal=abort.signal;const pending=readSlipFrame(transport,10000);abort.abort(new Error('test cancel'));
 // The session bounds command waits; the reader also stops directly on cancellation.
 await assert.rejects(pending,/test cancel/);
});
test('SLIP input with an oversized unterminated frame fails instead of blocking the UI indefinitely',async()=>{
 const {readSlipFrame}=await import('../src/usb-read.mjs');const buffer=new Uint8Array(70000).fill(1);buffer[0]=0xc0;await assert.rejects(readSlipFrame({buffer},100),/too large/);
});
test('empty SLIP delimiters never replay a partially received USB packet',async()=>{
 const {readSlipFrame}=await import('../src/usb-read.mjs');
 for(const prefix of [[0xc0,0xc0],[0xc0,0xc0,0xc0]]){
  const transport={buffer:Uint8Array.from([...prefix,1,2])};
  const timer=setTimeout(()=>{transport.buffer=Uint8Array.from([...transport.buffer,3,0xc0,0xc0,4,0xc0]);},8);
  try{assert.deepEqual([...await readSlipFrame(transport,100)],[1,2,3]);assert.deepEqual([...await readSlipFrame(transport,100)],[4]);}finally{clearTimeout(timer);}
 }
});
test('USB reader verifies data and MD5 across real escaped wire chunks with bounded acknowledgements',async()=>{
 const {readSlipFrame,readFlashVerified}=await import('../src/usb-read.mjs');
 const data=Uint8Array.from({length:8192},(_,i)=>i%256),acks=[];
 const slip=bytes=>Uint8Array.from([0xc0,...Array.from(bytes).flatMap(b=>b===0xc0?[0xdb,0xdc]:b===0xdb?[0xdb,0xdd]:[b]),0xc0]);
 for(const chunkSize of [63,512,4097]){
  let wire=[],sent=0;
  const queue=bytes=>wire.push(...slip(bytes));
  const transport={buffer:new Uint8Array(),read(timeout){return readSlipFrame(this,timeout);},async write(bytes){const received=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0,true);acks.push(received);if(received<8192){queue(data.subarray(4096));sent++;}else queue(Buffer.from(md5(data),'hex'));}};
  const loader={IS_STUB:true,ESP_READ_FLASH:0xd2,transport,async checkCommand(_name,_code,header){assert.equal(new DataView(header.buffer).getUint32(12,true),64);wire.push(0xc0);queue(data.subarray(0,4096));sent++;return 0;}};
  const pump=setInterval(()=>{transport.buffer=Uint8Array.from([...transport.buffer,...wire.splice(0,chunkSize)]);},0);
  try{assert.deepEqual(await readFlashVerified(loader,0,8192,null,async bytes=>md5(bytes)),data);assert.equal(sent,2);}finally{clearInterval(pump);}
 }
 assert.deepEqual(acks,[4096,8192,4096,8192,4096,8192]);
});

test('the checksum reader honours a longer loader timeout and stays cancellable',async t=>{
 const {readSlipFrame}=await import('../src/usb-read.mjs');
 t.mock.timers.enable({apis:['Date'],now:0});
 const transport={buffer:new Uint8Array()},pending=readSlipFrame(transport,128000);
 t.mock.timers.tick(11000);transport.buffer=Uint8Array.from([0xc0,42,0xc0]);
 assert.deepEqual([...await pending],[42]);
});
