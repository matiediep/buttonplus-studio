'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const path=require('node:path');
const test=require('node:test');
const {prepare}=require('../lib/StudioFavoriteArtwork');
const Index=require('../lib/FavoriteArtworkIndex');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4wcAAAALsAPkYiN+yAAAAAElFTkSuQmCC','base64');
const pixels=Buffer.from([1,0,1,0,10,20]);
const ok={ok:true,status:200,buffer:async()=>png};
// Create distinct source URLs in a known order.
const favorites=n=>({a:Array.from({length:n},(_,i)=>({id:'s'+i,image:'https://test.invalid/'+i}))});

test('six concurrent slots advance independently while output stays ordered and bounded',async()=>{
  let active=0,peak=0,total=0;
  const gate=Promise.withResolvers();
  const request=async url=>{
    active++;peak=Math.max(peak,active);total++;
    await Promise.resolve();
    if(url.endsWith('/0'))await gate.promise;
    if(url.endsWith('/6'))gate.resolve();
    active--;
    return url.endsWith('/1')?{ok:false,status:404}:ok;
  };
  const create=()=>({render:async()=>pixels,close:async()=>{}});
  const result=await prepare(favorites(98),{request,create,edge:1});
  assert.equal(peak,6);
  assert.equal(total,65);
  assert.equal(result.images.length,64);
  assert.equal(result.devices.a.s0,0);
  assert.equal(result.devices.a.s2,1);
  assert.equal(result.devices.a.s64,63);
});

test('reuse a single raster, delay failed retries, and recover from corruption and expiry',async t=>{
  const dir=await fs.mkdtemp(path.join(tmpdir(),'favorite-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  let calls=0;
  const request=async url=>{calls++;return url.endsWith('/1')?{ok:false,status:404}:ok;};
  const create=()=>Index.wrap(dir,{render:()=>pixels,close:async()=>{}});
  const run=()=>prepare(favorites(3),{edge:1,request,create});
  const first=await run();
  assert.equal(first.images.length,2);
  assert.deepEqual(await run(),first);
  assert.equal(calls,3);
  const files=await fs.readdir(dir);
  assert.equal(files.length,2);
  const index=path.join(dir,files.find(f=>f.endsWith('.json')));
  const raw=await fs.readFile(index,'utf8');
  assert.ok(!raw.includes('test.invalid'));
  await fs.writeFile(path.join(dir,files.find(f=>f.endsWith('.rgb'))),'invalid');
  assert.deepEqual(await run(),first);
  assert.ok(calls>3);
  await fs.writeFile(index,JSON.stringify(JSON.parse(raw).map(([id,,hash])=>[id,1,hash])));
  const before=calls;
  assert.deepEqual(await run(),first);
  assert.equal(calls,before+3);
  await fs.writeFile(index,'{');
  assert.deepEqual(await run(),first);
  assert.equal(calls,before+6);
});

test('origin restrictions limit reuse and no-store bypasses persistent pixels',async()=>{
  const headers=value=>({get:name=>name==='cache-control'?value:null});
  assert.equal(Index.lifetime(headers('max-age=20')),20000);
  assert.equal(Index.lifetime(headers('no-cache')),0);
  assert.equal(Index.lifetime(headers('max-age=3600')),900000);
  const request=async()=>({...ok,headers:headers('no-store')});
  const create=()=>({transient:()=>pixels,close:async()=>{}});
  assert.equal((await prepare(favorites(1),{edge:1,request,create})).images.length,1);
});

test('live requests use the placed identity and preserve all 80x80 pixels without fetching neighbours',async t=>{
  const http=require('node:http');
  const hits=[];
  const server=http.createServer((req,res)=>{hits.push(req.url);res.writeHead(200,{'Content-Type':'image/png'});res.end(png);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const rows=[{id:'one',image:base+'/one'},{id:'two',image:base+'/two'}];
  const design={active:true,native:{token:'11223344',favoriteArtwork:{offline:{station:2},player:{one:1,two:2}}}};
  t.mock.method(require('../lib/StudioAppliedDesigns'),'runtime',()=>({panel:design}));
  const uploads=[];
  const panel={nativeId:'abc123',buttonId:'panel',homey:{app:{
    studio:{mediaFavorites:async ids=>{if(ids.has('offline'))return {offline:null};assert.deepEqual([...ids],['player']);return {player:{items:rows}};}},
    runtime:{panelHttp:()=>({uploadBulk:(...args)=>uploads.push(args)})}
  }}};
  const {respond}=require('../lib/StudioFavoriteArtwork');
  const request=Buffer.from('11223344010000000000000002','hex');
  await Promise.all([respond(panel,request),respond(panel,request)]);
  await respond(panel,Buffer.alloc(13,1));
  assert.deepEqual(hits,['/two']);
  assert.equal(uploads.length,1);
  const [id,kind,[header,bytes]]=uploads[0];
  assert.equal(id,'abc123');
  assert.equal(kind,'artwork');
  assert.equal(header.toString('hex'),'112233440100000000000000000250005000000000');
  const reference=await prepare({player:[rows[1]]},{edge:80,request:async()=>ok,
    create:()=>({render:require('../lib/native/SvgRasterizerWorker').raster,close:async()=>{}})});
  assert.equal(bytes.length,12800);
  assert(bytes.equals(Buffer.from(reference.images[0],'base64')));
});
