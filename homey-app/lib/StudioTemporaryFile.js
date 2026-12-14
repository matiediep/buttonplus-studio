'use strict';
const {closeSync,mkdtempSync,openSync,readFileSync,readSync,rmSync,rmdirSync,unlinkSync,writeFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
function temporaryFile(bytes,{directory:parent=tmpdir(),prefix='buttonplus-placement-'}={}) {
  const directory=mkdtempSync(join(parent,prefix));
  const file=join(directory,'payload');
  let descriptor;
  try {
    writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    if(process.platform==='win32'){
      return {
        read:()=>readFileSync(file),
        close(){
          rmSync(file,{force:true});
          rmdirSync(directory);
        },
      };
    }
    descriptor=openSync(file,'r');
    // Keep an anonymous file. The OS releases it even if Studio stops unexpectedly.
    unlinkSync(file);
    rmdirSync(directory);
  } catch(error) {
    if(descriptor!==undefined)closeSync(descriptor);
    rmSync(file,{force:true});
    rmdirSync(directory);
    throw error;
  }
  const length=bytes.length;
  return {
    read(){
      const packed=Buffer.allocUnsafe(length);
      let offset=0;
      while(offset<length){
        const read=readSync(descriptor,packed,offset,length-offset,offset);
        if(!read)throw new Error('Tijdelijk Studio-bestand is onvolledig.');
        offset+=read;
      }
      return packed;
    },
    close:()=>closeSync(descriptor),
  };
}

module.exports=temporaryFile;
