'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const path=require('node:path');
const test=require('node:test');
const createCache=require('../lib/native/SvgRasterCache');

test('Homey reuses exact RGB565 output across placements and regenerates stale or damaged files',async t=>{
  const root=await fs.mkdtemp(path.join(tmpdir(),'buttonplus-raster-'));
  t.after(()=>fs.rm(root,{force:true,recursive:true}));
  const directory=path.join(root,'cache');
  const original=Buffer.from([1,0,1,0,0xff,0x00]);
  const refreshed=Buffer.from([1,0,1,0,0x00,0xff]);
  const source=['<svg></svg>',1,1,'#000000',true];
  const neverRender=()=>assert.fail('An identical source should use the disk cache');
  let cache=createCache(directory);
  assert.deepEqual(await cache.render(()=>original,source),original);
  await cache.close();

  cache=createCache(directory);
  assert.deepEqual(await cache.render(neverRender,source),original);
  const [key]=await fs.readdir(directory);
  await fs.writeFile(path.join(directory,key),Buffer.from([1,0,1,0]));
  assert.deepEqual(await cache.render(()=>refreshed,source),refreshed);
  assert.deepEqual(await cache.render(()=>original,['<svg>changed</svg>',...source.slice(1)]),original);
  await cache.close();
  assert.equal((await fs.readdir(directory)).length,2);
});

test('Homey still renders when raster cache storage is unavailable',async()=>{
  const cache=createCache('/dev/null/studio-raster-cache');
  const bytes=Buffer.from([1,0,1,0,0xff,0xff]);
  assert.equal(await cache.render(()=>bytes,['<svg/>',1,1,'#000000',true]),bytes);
  await cache.close();
});

test('favorite artwork has the same pixels and shares image slots across players in its worker',async t=>{
  const http=require('node:http');
  const {once}=require('node:events');
  const {prepare,prepareInWorker}=require('../lib/StudioFavoriteArtwork');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4wcAAAALsAPkYiN+yAAAAAElFTkSuQmCC','base64');
  const server=http.createServer((_request,response)=>response.end(png));
  server.listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const image='http://127.0.0.1:'+server.address().port+'/station.png';
  const favorites={one:[{id:'first',image}],two:[{id:'second',image}]};
  const reference=await prepare(favorites,{edge:4});
  const actual=await prepareInWorker(favorites,4);
  assert.equal(reference.images.length,1);
  assert.deepEqual(actual.images,reference.images);
  assert.deepEqual(actual.devices,{one:{first:0},two:{second:0}});
});
