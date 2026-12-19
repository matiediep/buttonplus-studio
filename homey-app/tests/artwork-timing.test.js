'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const timing=require('../lib/ArtworkTiming');
test('measurement keeps only the last 360 samples in memory',()=>{
 for(let i=0;i<500;i++)timing.mark('queue',i);
 assert.equal(timing.events.length,360);
 assert.deepEqual(timing.events[0].numbers,[140]);
 assert.deepEqual(timing.events.at(-1).numbers,[499]);
});
