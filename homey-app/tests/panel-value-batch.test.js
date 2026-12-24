'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {setTimeout:wait}=require('node:timers/promises');
const {PanelValueQueue}=require('../lib/native/PanelValueQueue');
const {PanelHttp,decode}=require('../lib/native/PanelHttp');

test('only the first startup batch waits for staggered fields, and live status can release it early',async()=>{
  const writes=[];
  const queue=new PanelValueQueue(async(panel,revision,payload)=>writes.push({panel,count:payload[12]}));
  const add=(panel,id,initial)=>queue.add(panel,'01234567',1,id,Buffer.of(id,1,65),initial);
  const first=add('012345',3,true);
  await wait(125);
  assert.deepEqual(writes,[]);
  const second=add('012345',4);
  await add('678901',3);
  assert.deepEqual(writes,[{panel:'678901',count:1}]);
  await Promise.all([first,second]);
  assert.deepEqual(writes[1],{panel:'012345',count:2});
  await add('012345',5);
  assert.deepEqual(writes[2],{panel:'012345',count:1});

  const pending=add('012345',3,true);
  queue.prioritize('012345');
  await pending;
  assert.deepEqual(writes[3],{panel:'012345',count:1});
});

test('a panel batches the latest field values and keeps one request in flight',async()=>{
  const writes=[];
  let release;
  const sent=new Promise(resolve=>{release=resolve;});
  const queue=new PanelValueQueue(async(panel,revision,payload)=>{
    writes.push({panel,revision,payload});
    if(writes.length===1)await sent;
  });
  const first=queue.add('012345','01234567',1,3,Buffer.of(3,1,65));
  const replacement=queue.add('012345','01234567',1,3,Buffer.of(3,1,66));
  const other=queue.add('012345','01234567',1,4,Buffer.of(4,1,67));
  assert.equal(await first,false);
  while(!writes.length)await wait(5);
  const later=queue.add('012345','01234567',1,3,Buffer.of(3,1,68));
  await wait(15);
  assert.equal(writes.length,1);
  assert.deepEqual([...writes[0].payload.subarray(12)],[2,3,1,66,4,1,67]);
  release();
  assert.deepEqual(await Promise.all([replacement,other,later]),[true,true,true]);
  assert.deepEqual([...writes[1].payload.subarray(12)],[1,3,1,68]);
});

test('a timed-out value POST retries the same package and requires a matching 200 receipt',async()=>{
  const id='012345',key='11'.repeat(32),challenge='22'.repeat(16);
  const requestId='44'.repeat(8),next='33'.repeat(16);
  const bytes=Buffer.concat([Buffer.from('01234567'+requestId,'hex'),Buffer.of(1,3,1,65)]);
  const calls=[];
  const http=new PanelHttp({load:()=>({[id]:{address:'192.0.2.1',key}})});
  http.fetch=async(url,options)=>{
    if(!options.method)return {ok:true,text:async()=>challenge};
    calls.push(decode(key,'command',id,challenge,options.body));
    if(calls.length===1)throw new Error('test timeout');
    return {ok:true,status:200,text:async()=>next+'.'+requestId};
  };
  try{
    await http.send(id,'core/values/batch',bytes);
    assert.equal(calls.length,2);
    assert.deepEqual(calls.map(call=>call.bytes),[bytes,bytes]);
    assert.equal(http.status(id).valueBatches,1);
    assert.equal(http.status(id).batchedValues,1);
    http.fetch=async()=>({ok:true,status:200,text:async()=>next+'.'+'55'.repeat(8)});
    await assert.rejects(http.send(id,'core/values/batch',bytes),/bevestiging/);
  }finally{await http.close();}
});

test('HTTP 422 splits an authenticated value batch and verifies each new receipt',async()=>{
  const id='012345',key='11'.repeat(32),challenge='22'.repeat(16);
  const http=new PanelHttp({load:()=>({[id]:{address:'192.0.2.1',key}})});
  const Client=require('../lib/native/PanelClient');
  const client=new Client({publishValueBatch:(panel,bytes)=>http.send(panel,'core/values/batch',bytes)});
  const ids=new Set();
  http.fetch=async(url,options)=>{
    if(!options.method)return {ok:true,text:async()=>challenge};
    const {bytes}=decode(key,'command',id,challenge,options.body);
    const receipt=bytes.subarray(4,12).toString('hex');
    ids.add(receipt);
    if(bytes.subarray(13).includes('bad'))return {ok:false,status:422};
    return {ok:true,status:200,text:async()=>challenge+'.'+receipt};
  };
  try{
    const design={firmware:'0.3.389',token:'01020304'};
    const send=(field,text)=>client.value(id,field,text,48,design);
    const results=await Promise.allSettled([send(6,'12:34'),send(7,'bad'),send(8,'20°C')]);
    assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','fulfilled']);
    assert.equal(ids.size,5);
    assert.equal(http.status(id).batchedValues,2);
    assert.equal(await send(7,'Demo: 🎅🏻 testdata'),true);
    assert.equal(http.status(id).batchedValues,3);
  }finally{await http.close();}
});
