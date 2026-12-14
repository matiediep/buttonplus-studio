'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const hook=require('../scripts/mac-network-identity.cjs');
function fixture(){const b=Buffer.alloc(128,0x2a);b.writeUInt32LE(0xfeedfacf,0);b.writeUInt32LE(2,16);b.writeUInt32LE(40,20);b.writeUInt32LE(0x1b,32);b.writeUInt32LE(24,36);b.writeUInt32LE(0x1d,56);b.writeUInt32LE(16,60);b.writeUInt32LE(112,64);b.writeUInt32LE(16,68);return b;}
test('Mac build replaces only the stock executable UUID with a stable app-specific UUID',()=>{
 const original=fixture(),result=hook.identifyExecutable(original,'nl.tielemanbeheer.buttonplus.desktop');
 assert.notEqual(result.uuid,original.subarray(40,56).toString('hex'));
 assert(result.data.subarray(0,40).equals(original.subarray(0,40)));
 assert(result.data.subarray(56).equals(original.subarray(56)));
 assert.equal(hook.identifyExecutable(result.data,'nl.tielemanbeheer.buttonplus.desktop').uuid,result.uuid);
 assert.notEqual(hook.identifyExecutable(original,'another.app').uuid,result.uuid);
 const changed=Buffer.from(original);changed[80]^=1;assert.notEqual(hook.identifyExecutable(changed,'nl.tielemanbeheer.buttonplus.desktop').uuid,result.uuid);
});
test('Malformed executable metadata fails before any file write',()=>{
 assert.throws(()=>hook.identifyExecutable(Buffer.alloc(32),'app'),/Mach-O/);
 const b=fixture();b.writeUInt32LE(0,36);assert.throws(()=>hook.identifyExecutable(b,'app'),/size/);
});
test('Windows packaging does not modify executable identity',async()=>{await hook({electronPlatformName:'win32'});});
