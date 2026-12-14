'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {hueRecord}=require('../src/hue-panel.cjs');

// Synthetic Bridge with a separate plug, one room and one scene.
function fixture(){
 const id='1234567890abcdef',prefix='studio-light-room:hue-';
 const lamp={id:crypto.randomUUID()},room={id:crypto.randomUUID(),lights:[lamp]},plug={id:crypto.randomUUID()};
 const devices=[lamp,room,plug].map((t,i)=>({id:prefix+(i===1?'room-':'')+id+'-'+t.id,class:['light','hue-room','socket'][i]}));
 const snapshot={devices,targets:new Map(devices.map((d,i)=>[d.id,[lamp,room,plug][i]]))};
 const values=devices.map((d,i)=>({id:256+i,source:d.id+'|onoff',devicePage:true}));
 const panel={id:'123abc',pages:[{enabled:false},{enabled:true,devices:values.map((v,i)=>({status:v.source,scenes:i===1?[{name:'Film',id:crypto.randomUUID()}]:[]}))}]};
 const registration={id,address:'192.168.10.2',key:crypto.randomBytes(20).toString('hex')};
 const link=crypto.randomBytes(32).toString('hex');
 return {panel,values,snapshot,registration,link,encode:()=>hueRecord(panel,values,snapshot,registration,link)};
}

// Verify the firmware's key separation and exact record offsets.
function open(record,id,link){
 const key=crypto.createHmac('sha256',Buffer.from(link,'hex')).update('BP-HUE/1 '+id).digest();
 const cipher=crypto.createDecipheriv('aes-256-gcm',key,record.subarray(7,19));
 cipher.setAuthTag(record.subarray(-16));
 return Buffer.concat([cipher.update(record.subarray(19,-16)),cipher.final()]);
}

test('direct Hue placement authenticates the panel, room members, scene and wide bindings',()=>{
 const f=fixture(),wire=f.encode();
 assert.equal(wire[0],26);assert.equal(wire.readUInt32LE(3),wire.length-7);
 assert(!wire.includes(f.registration.key));assert(!JSON.stringify(f.panel).includes(f.registration.key));
 assert.notDeepEqual(wire,f.encode());
 assert.throws(()=>open(wire,'654abc',f.link));
 const data=open(wire,f.panel.id,f.link);
 assert.deepEqual([194,196,198,200].map(i=>data.readUInt16LE(i)),[3,3,3,1]);
 assert.equal(data.length,202+3*40+3*8+3*5+37);
 assert.equal(data.readUInt16LE(202+38),1);
 assert.equal(data[202+80+37],2);
 assert.equal(data.readUInt16LE(202+80+38),65535);
 assert.equal(data[322+6],1);assert.equal(data[322+8+7],1);
 assert.equal(data.readUInt16LE(346+2),256);
 assert(f.values.every(v=>v.panelLocal==='hue'));
 wire[30]^=1;assert.throws(()=>open(wire,f.panel.id,f.link));
});

test('missing targets or an unexpected plug in a room reject the whole placement',()=>{
 const f=fixture();
 f.snapshot.devices[0].class='socket';
 assert.throws(f.encode,/room/);
 f.snapshot.targets.clear();assert.throws(f.encode,/Refresh/);
 assert(f.values.every(v=>!v.panelLocal));
});
