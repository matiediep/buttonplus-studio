'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buffer}=require('node:stream/consumers');
for(const root of ['..','../../standalone-studio/vendor/studio']){
 const art=require(root+'/lib/MediaArtwork');
 const {PanelHttp}=require(root+'/lib/native/PanelHttp');
 test(root+' sends one image on 359 and keeps legacy chunks and lease commands',async()=>{
  const id='abcdef',entry={id:19,mediaArt:{slot:2}},pixels=Buffer.alloc(64800,9);
  const link=new PanelHttp({load:()=>({[id]:{address:'192.168.1.15',key:'ab'.repeat(32)}})});
  const frames=[],uploads=[];
  link.send=async(panel,route,data)=>frames.push(data);
  link.fetch=async(url,options)=>{
   if(url.endsWith('/challenge'))return {ok:true,text:async()=>'1'.repeat(32)};
   assert.equal(options.headers['X-BP-Kind'],'artwork');
   uploads.push((await buffer(options.body)).length);
   if(uploads.length===1)throw Object.assign(Error('no receipt'),{code:'PANEL_REPLY_TIMEOUT'});
   return {status:202,json:async()=>({challenge:'2'.repeat(32),bytes:64821,receiveMs:44})};
  };
  let firmware='0.3.358';
  const send=art.sender(()=>link,id,()=>firmware);
  const transfer=(data,signal=new AbortController().signal)=>art.transmit('01020304',entry,send,signal,900,180,180,data);
  await transfer(pixels);
  assert.equal(frames.length,16);
  firmware='0.3.359';
  await transfer(pixels);
  assert.deepEqual(uploads,[64837,64837]);
  assert.equal(link.status(id).imageBytes,64800);
  await transfer(undefined);
  assert.equal(frames.at(-1).length,21);
  await assert.rejects(transfer(pixels,AbortSignal.abort()));
  assert.equal(uploads.length,2);
  await link.close();
 });
}
