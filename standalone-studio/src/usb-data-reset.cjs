'use strict';

const {createHash}=require('node:crypto');

// The known Button+ V2 vendor partitions and Studio's registered flash stores.
const regions=Object.freeze([
 ['Vendor settings and data',0x410000,0x204000],
 ['Studio Wi-Fi and controller settings',0x614000,0x00a000],
 ['Studio images, main screen and legacy design',0x620000,0x1f0000],
 ['Studio LittleFS design store',0xa10000,0x400000]
].map(([name,address,size])=>Object.freeze({name,address,size})));

function resetPlan(){
 return regions.map(region=>({...region,
  md5:createHash('md5').update(Buffer.alloc(region.size,0xff)).digest('hex')}));
}

module.exports={regions,resetPlan};
