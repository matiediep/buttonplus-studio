'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {addressOf}=require('./lan.cjs');

test('Only the current private IPv4 address of the selected interface is eligible',()=>{
 const rows=address=>[{family:'IPv4',internal:false,address}];
 for(const ip of ['192.168.1.166','10.1.1.10','172.31.0.5'])assert.equal(addressOf(rows(ip)),ip);
 for(const ip of ['127.0.0.1','169.254.0.9','8.8.8.8','172.32.0.1','::1'])assert.equal(addressOf(rows(ip)),undefined);
 assert.equal(addressOf(),undefined);
 assert.equal(addressOf([{family:'IPv4',internal:true,address:'192.168.1.166'}]),undefined);
});
