'use strict';
const https=require('node:https'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {inspectEspImage}=require('./firmware-package.cjs');
const ORIGIN='https://backend.button.plus',VERSION=/^(\d+)\.(\d+)\.(\d+)-V2$/;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function crc32(bytes){let c=0xffffffff;for(const byte of bytes){c^=byte;for(let n=0;n<8;n++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function latest(rows){
 if(!Array.isArray(rows))throw Error('Invalid official firmware catalogue.');
 const releases=rows.filter(r=>r?.Stable===true&&r.PSRAM===true&&r.FirmwareType===0&&Number.isSafeInteger(r.Id)&&r.Id>0&&VERSION.test(r.Version));
 releases.sort((a,b)=>b.Version.localeCompare(a.Version,'en',{numeric:true})||b.Id-a.Id);
 if(!releases.length)throw Error('No stable official Button+ V2 release is available.');
 const r=releases[0];
 return {id:r.Id,version:r.Version,url:ORIGIN+'/firmware/download/'+r.Id};
}
function request(url,limit){if(!new RegExp('^https://backend\\.button\\.plus/firmware/(list|download/[1-9][0-9]*)$').test(url))throw Error('Official firmware URL rejected.');return new Promise((resolve,reject)=>{const req=https.get(url,{headers:{Accept:'application/json, application/zip','Content-Type':'application/json'}},res=>{if(res.statusCode!==200){res.resume();reject(Error('Official firmware server returned '+res.statusCode));return;}let size=0;const chunks=[];res.on('data',b=>{size+=b.length;if(size>limit){res.destroy(Error('Official firmware response too large.'));return;}chunks.push(b);});res.on('error',reject);res.on('end',()=>resolve(Buffer.concat(chunks)));});const deadline=setTimeout(()=>req.destroy(Error('Official firmware download timed out.')),30000);req.once('close',()=>clearTimeout(deadline));req.setTimeout(20000,()=>req.destroy(Error('Official firmware download timed out.')));req.on('error',reject);});}
function unzip(zip){
 if(zip.length<22||zip.length>4*1024*1024)throw Error('Invalid official firmware archive size.');let end=-1;for(let o=zip.length-22;o>=Math.max(0,zip.length-65557);o--)if(zip.readUInt32LE(o)===0x06054b50&&o+22+zip.readUInt16LE(o+20)===zip.length){end=o;break;}
 if(end<0||zip.readUInt16LE(end+4)||zip.readUInt16LE(end+6)||zip.readUInt16LE(end+8)!==zip.readUInt16LE(end+10))throw Error('Unsupported firmware ZIP.');
 const count=zip.readUInt16LE(end+10),start=zip.readUInt32LE(end+16),centralSize=zip.readUInt32LE(end+12);if(count<4||count>16||start+centralSize!==end)throw Error('Invalid firmware ZIP directory.');let o=start,total=0;const files={};
 for(let n=0;n<count;n++){
  if(o+46>end||zip.readUInt32LE(o)!==0x02014b50)throw Error('Invalid firmware ZIP entry.');const flags=zip.readUInt16LE(o+8),method=zip.readUInt16LE(o+10),crc=zip.readUInt32LE(o+16),compressed=zip.readUInt32LE(o+20),size=zip.readUInt32LE(o+24),namesize=zip.readUInt16LE(o+28),extrasize=zip.readUInt16LE(o+30),commentsize=zip.readUInt16LE(o+32),local=zip.readUInt32LE(o+42),next=o+46+namesize+extrasize+commentsize;
  if(next>end||local+30>start||zip.readUInt32LE(local)!==0x04034b50||flags&1||![0,8].includes(method)||size>0x200000||(total+=size)>0x600000)throw Error('Unsupported firmware ZIP entry.');
  const name=zip.subarray(o+46,o+46+namesize).toString('utf8');if(!/^(bootloader\.bin|button30\.bin|ota_data_initial\.bin|partition-table\.bin|flash2?\.bat)$/.test(name)||Object.hasOwn(files,name))throw Error('Unexpected or duplicate firmware ZIP file.');
  const offset=local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28);if(offset+compressed>start||zip.readUInt16LE(local+8)!==method||zip.readUInt16LE(local+6)!==flags||!zip.subarray(local+30,local+30+zip.readUInt16LE(local+26)).equals(Buffer.from(name)))throw Error('Invalid firmware ZIP data.');const packed=zip.subarray(offset,offset+compressed),bytes=method===0?Buffer.from(packed):zlib.inflateRawSync(packed,{maxOutputLength:Math.max(1,size)});
  if(bytes.length!==size||crc32(bytes)!==crc)throw Error('Official firmware ZIP checksum mismatch.');files[name]=bytes;o=next;
 }
 if(o!==end)throw Error('Invalid firmware ZIP directory length.');return files;
}
function validate(release,zip){
 if(!VERSION.test(release.version))throw Error('Firmware is not for Button+ V2.');const files=unzip(zip),image=files['button30.bin'],boot=files['bootloader.bin'],table=files['partition-table.bin'],selector=files['ota_data_initial.bin'];
 if(!image||!boot||!table||selector?.length!==0x2000||!selector.every(b=>b===255)||image.length>0x200000||boot.length>0x8000||table.length>0x1000)throw Error('Incomplete official firmware package.');inspectEspImage(image);inspectEspImage(boot);
 if(image.readUInt32LE(32)!==0xabcd5432||image.subarray(80,112).toString().split('\0')[0]!=='button30')throw Error('Not official Button+ V2 firmware.');
 const expected=[[1,1,0x9000,0x1000,'phy_init'],[1,0,0xa000,0x2000,'otadata'],[0,16,0x10000,0x200000,'app0'],[0,17,0x210000,0x200000,'app1'],[1,2,0x410000,0x4000,'nvs'],[1,130,0x414000,0x200000,'data']];
 for(let i=0;i<expected.length;i++){const o=i*32,e=expected[i];if(table.readUInt16LE(o)!==0x50aa||table[o+2]!==e[0]||table[o+3]!==e[1]||table.readUInt32LE(o+4)!==e[2]||table.readUInt32LE(o+8)!==e[3]||table.subarray(o+12,o+28).toString().split('\0')[0]!==e[4])throw Error('Official partition layout changed; installation blocked.');}
 const tail=table.subarray(192,224);if(!tail.equals(Buffer.alloc(32,255))&&!tail.equals(Buffer.concat([Buffer.from([0xeb,0xeb]),Buffer.alloc(14,255),crypto.createHash('md5').update(table.subarray(0,192)).digest()])))throw Error('Official partition checksum mismatch.');if(!table.subarray(224).every(b=>b===255))throw Error('Additional official partitions are not supported.');
 return {...release,zipSha256:sha(zip),imageSha256:sha(image),image,bootloader:boot,partitions:table,selector};
}
class VendorFirmware{
 constructor({fetchBytes=request}={}){this.fetchBytes=fetchBytes;this.releases=new Map();}
 async download(){const release=latest(JSON.parse((await this.fetchBytes(ORIGIN+'/firmware/list',1024*1024)).toString('utf8'))),zip=await this.fetchBytes(release.url,4*1024*1024),verified=validate(release,zip),id=crypto.randomBytes(16).toString('hex');this.releases.clear();this.releases.set(id,verified);return {id,version:verified.version,url:verified.url,sha256:verified.zipSha256};}
 get(id){const release=this.releases.get(id);if(!release)throw Error('Download official firmware again.');return release;}
}
module.exports={VendorFirmware,latest,unzip,validate,crc32};
