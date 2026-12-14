'use strict';

const assert=require('node:assert/strict');

function encodeValueId(id){
  assert(Number.isInteger(id)&&id>=1&&id<=0xffff,'Ongeldig livewaarde-ID.');
  return id<=0xff?Buffer.of(id):Buffer.of(0,id&0xff,id>>>8);
}

module.exports={encodeValueId};
