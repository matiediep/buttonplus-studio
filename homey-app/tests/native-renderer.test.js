'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {check}=require('../scripts/native-renderer.cjs');

test('Homey packaging rejects a missing, damaged or misdirected Linux renderer',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-package-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const prefix='node_modules/@resvg/resvg-js-linux-';
  for(const arch of ['arm-gnueabihf','arm64-gnu','arm64-musl']){
    const rel=prefix+arch;
    const dest=path.join(dir,rel);
    assert.throws(()=>check(dir),/ENOENT/);
    fs.cpSync(path.join(__dirname,'..',rel),dest,{recursive:true});
  }
  check(dir);
  const target=path.join(dir,prefix+'arm64-gnu');
  const file=path.join(target,'package.json');
  const metadata=JSON.parse(fs.readFileSync(file));
  fs.writeFileSync(file,JSON.stringify({...metadata,main:'index.js'}));
  assert.throws(()=>check(dir),/Invalid Homey renderer/);
  fs.writeFileSync(file,JSON.stringify(metadata));
  fs.truncateSync(path.join(target,metadata.main),100);
  assert.throws(()=>check(dir),/Invalid Homey renderer/);
});

test('one cleanup signal per used rasterizer, without image data',async t=>{
  const channel=require('node:diagnostics_channel').channel('buttonplus.homey.rasterizer.closed');
  const signals=[];
  const onClose=value=>signals.push(value);
  channel.subscribe(onClose);
  t.after(()=>channel.unsubscribe(onClose));
  const create=require('../lib/native/SvgRasterizer');
  await create().close();
  assert.deepEqual(signals,[]);
  for(const xml of ['<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>','invalid']){
    const worker=create();
    try{
      const result=worker.render(xml,8,8,'#000000',true);
      if(xml==='invalid')await assert.rejects(result);
      else assert.equal((await result).length,132);
    }finally{await worker.close();await worker.close();}
  }
  assert.equal(signals.length,2);
  assert.ok(signals.every(value=>['native','wasm'].includes(value)));
});
