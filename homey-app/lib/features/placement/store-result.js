'use strict';
const {gzipSync,gunzipSync}=require('node:zlib');
const openResult=require('../../StudioTemporaryFile');

function openPackedResult(packed) {
  try {return openResult(packed);}
  catch {return {read:()=>packed,close(){},bufferBytes:packed.length};}
}

function resultReader(storage) {
  return {
    read:()=>JSON.parse(gunzipSync(storage.read())),
    close(){
      const current=storage;
      storage=null;
      current?.close();
    },
    get bufferBytes(){return storage?.bufferBytes||0;},
  };
}

module.exports=function storeDeploymentResult(result) {
  return resultReader(openPackedResult(gzipSync(JSON.stringify(result),{level:1})));
};
