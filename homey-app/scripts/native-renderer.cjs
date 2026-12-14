'use strict';

const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const version=require('../package.json').dependencies['@resvg/resvg-js'];
const lock=require('../package-lock.json').packages;

// SHA-256 of the native modules in the locked resvg 2.6.2 tarballs.
const targets={
  'arm-gnueabihf':'bc2b3e985e5c9949b909de3ff3c61d323c05e7ce389019abafa2aaa20f4947a9',
  'arm64-gnu':'e32d9868d6d5407af3d2a5bca404bcd3b92a53816e3c6d807dcf23d93592c153',
  'arm64-musl':'b719b4ff2c782420f88891fc2685797eb6a83fbe48ddfbd4f9f6a1530f4e666c',
};

/** Check the package entry point and the exact binary that Node will load. */
function verify(directory,name,arch){
  const metadata=JSON.parse(fs.readFileSync(path.join(directory,'package.json'),'utf8'));
  const binary='resvgjs.linux-'+arch+'.node';
  if(metadata.name!==name||metadata.version!==version||metadata.main!==binary||
     createHash('sha256').update(fs.readFileSync(path.join(directory,binary))).digest('hex')!==targets[arch])
    throw new Error('Invalid Homey renderer: '+name+'@'+version);
}

/** Restore an optional cross-platform npm dependency using only a locked archive. */
function restore(directory,name,arch){
  const entry=lock['node_modules/'+name];
  if(entry?.version!==version||!entry.integrity?.startsWith('sha512-'))throw new Error('Missing lock for '+name);
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-resvg-'));
  try{
    const args=['pack','--silent','--ignore-scripts','--prefer-offline','--pack-destination',temp,name+'@'+version];
    const npm=process.env.npm_execpath;
    execFileSync(npm?process.execPath:'npm',npm?[npm,...args]:args,{cwd:root});
    const archive=path.join(temp,name.slice(1).replace('/','-')+'-'+version+'.tgz');
    const digest=createHash('sha512').update(fs.readFileSync(archive)).digest('base64');
    if('sha512-'+digest!==entry.integrity)throw new Error('Archive integrity mismatch for '+name);
    execFileSync('tar',['-xzf',archive,'-C',temp]);
    const source=path.join(temp,'package');
    verify(source,name,arch);
    fs.cpSync(source,directory,{recursive:true});
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}

/** Install only missing targets in the source tree. Never repair a built package. */
function check(base,install=false){
  for(const arch of Object.keys(targets)){
    const name='@resvg/resvg-js-linux-'+arch;
    const directory=path.join(base,'node_modules',name);
    if(install&&!fs.existsSync(directory))restore(directory,name,arch);
    verify(directory,name,arch);
  }
}
if(require.main===module){
  const build=process.argv[2]==='verify';
  check(build?path.join(root,'.homeybuild'):root,!build);
  console.log('Verified Homey resvg '+version+' for '+Object.keys(targets).join(', '));
}
module.exports={check};
