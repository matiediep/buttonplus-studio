'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {promisify}=require('node:util');

// Check all locked copies, including those installed only on another platform.
test('Desktop build dependencies exclude vulnerable glob versions',()=>{
 const packages=require('../package-lock.json').packages;
 for(const [name,pkg] of Object.entries(packages)){
  if(!name.endsWith('node_modules/glob'))continue;
  const [major,minor,patch]=pkg.version.split('.').map(Number);
  assert.ok(major>14||major===14&&(minor>0||minor===0&&patch>=6),name+' '+pkg.version);
 }
});

// Exercise the exact dependency used by electron-winstaller during cleanup.
test('temporary directories are removed literally in both cleanup modes',async t=>{
 const temp=require('temp').track();
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'studio-cleanup-'));
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 for(const sync of [false,true]){
  const dir=temp.mkdirSync({dir:parent,prefix:'job{a,b}'});
  const sibling=dir.replace('{a,b}','a');
  fs.mkdirSync(sibling);
  fs.writeFileSync(path.join(dir,'nested'),'test');
  if(sync)temp.cleanupSync();
  else await promisify(temp.cleanup)();
  assert.equal(fs.existsSync(dir),false);
  assert.ok(fs.existsSync(sibling));
 }
});

// Use real archives and a build root containing braces to test both file paths.
test('packaging rejects sensitive loose and archived files independently of glob',async t=>{
 const {createPackage}=await import('@electron/asar');
 const verify=require('../'+require('../package.json').build.afterPack);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-package-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const appOutDir=path.join(root,'out-{one,two}'),resources=path.join(appOutDir,'resources');
 const context={appOutDir,electronPlatformName:'win32',targets:[]};
 const src=path.join(root,'src'),archive=path.join(resources,'app.asar');
 fs.mkdirSync(resources,{recursive:true});
 fs.mkdirSync(src);
 await assert.rejects(verify(context),/Missing Desktop archive/);
 fs.writeFileSync(path.join(src,'package.json'),'{}');
 await createPackage(src,archive);
 await assert.rejects(verify(context),/Missing or unexpected firmware/);
 for(const name of require('../package.json').build.files.filter(file=>file.endsWith('.bpf'))){
  fs.mkdirSync(path.dirname(path.join(src,name)),{recursive:true});
  fs.writeFileSync(path.join(src,name),'fixture');
 }
 await createPackage(src,archive);
 await verify(context);
 const extra=path.join(resources,'obsolete.BPF');
 fs.writeFileSync(extra,'fixture');
 await assert.rejects(verify(context),/Maximum of four/);
 fs.unlinkSync(extra);
 for(const name of ['.env.local','test.P12','secrets.yml','private.key','.npmrc']){
  const file=path.join(resources,name);
  fs.writeFileSync(file,'placeholder');
  await assert.rejects(verify(context),/Sensitive path/);
  fs.unlinkSync(file);
 }
 fs.writeFileSync(path.join(src,'private.pfx'),'placeholder');
 await createPackage(src,archive);
 await assert.rejects(verify(context),/Sensitive path/);
});

// Keep both Windows downloads available when the targets are built together.
test('Windows Setup and Portable use separate public download names',()=>{
 const {build}=require('../package.json');
 assert.equal(build.win.artifactName,'ButtonPlus-Studio-Desktop-Setup-Windows-${arch}.${ext}');
 assert.equal(build.portable?.artifactName,'ButtonPlus-Studio-Desktop-Portable-Windows-${arch}.${ext}');
});
