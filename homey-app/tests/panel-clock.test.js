'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {encodeClock,validateServer}=require('../lib/native/panel-clock');

const timeZone='Europe/Amsterdam';
const options={ntpServer:'time.cloudflare.com',timeZone,langCode:'nl',dateFormat:'2-digit',yearFormat:'numeric',weekdayFormat:'long',monthFormat:'short',timeFormat:'T24'};

test('NTP accepts a DNS name or IPv4 address and an empty value leaves the host as time source',()=>{
 assert.equal(validateServer(' TIME.CLOUDFLARE.COM '),'time.cloudflare.com');
 assert.equal(validateServer('192.168.1.1'),'192.168.1.1');
 assert.equal(encodeClock({...options,ntpServer:''},[]),null);
 for(const server of ['https://time.cloudflare.com','server:123','256.1.0.0','bad..host','-bad.example','0.0.0.999'])
  assert.throws(()=>validateServer(server),/NTP/);
});

test('clock record uses UTC DST transitions and maps only compatible display values',()=>{
 const values=[
  {id:9,source:'studio-system|time',item:{}},
  {id:10,source:'studio-system|date',item:{}},
  {id:11,source:'studio-system|panel_temperature',item:{}},
  {id:12,source:'studio-system|date',raw:true},
 ];
 const wire=encodeClock(options,values,new Date('2026-11-24'));
 assert.equal(wire.readInt16LE(6),60);
 const first=11+wire[1];
 assert.equal(wire.readUInt32LE(first),Date.parse('2026-03-29T01:00:00Z')/1000);
 assert.equal(wire.readInt16LE(first+4),120);
 assert.deepEqual([...wire.subarray(first+wire[2]*6)],[9,1,10,2]);
});

test('the panel clock uses one record language per supported language and leaves other dates to Homey',()=>{
 const values=[{id:1,source:'studio-system|time',item:{}},{id:2,source:'studio-system|date',item:{}}];
 const now=new Date('2026-11-24');
 for(const [langCode,index,count] of [['en',0,2],['nl-BE',1,2],['fr',2,2],['de',0,1]]){
  const buffer=encodeClock({...options,langCode},values,now);
  assert.equal(buffer[4],index);
  assert.equal(buffer[3],count);
 }
});

for(const [name,dir] of [['Homey','../lib/native'],['Desktop','../../standalone-studio/vendor/studio/lib/native']]){
 const {compileDesign}=require(dir+'/CompileDesign');
 const clockRecord=wire=>{
  for(let at=1;at<wire.length;){
   const len=wire.readUInt32LE(at+3);
   if(wire[at]===11)return wire.subarray(at+7,at+7+len);
   at+=7+len;
  }
 };
 test(name+': NTP setting is deployed atomically with the panel design only on supported firmware',async()=>{
  const state={version:1,modules:[],screens:[{id:'s',name:'Clock',elements:[
   {type:'value',x:0,y:0,width:80,source:'studio-system|time',unitMode:'clock'},
  ]}],panels:[{id:'p',name:'Panel',count:0,pages:[{id:'p1',name:'Page',screen:'s',enabled:true,modules:[]}]}]};
  const hw={info:{firmware:'0.3.129',connectors:[]}};
  const result=await compileDesign(state,'p',hw,[],undefined,options);
  assert.deepEqual(result.warnings,[]);
  assert.equal(clockRecord(result.wire).subarray(11,30).toString(),options.ntpServer);
  assert.equal(clockRecord((await compileDesign(state,'p',hw)).wire),undefined);
  state.panels[0].ntpServer='clock.lan';
  const override=clockRecord((await compileDesign(state,'p',hw,[],undefined,options)).wire);
  assert.equal(override.subarray(11,11+override[1]).toString(),'clock.lan');
  state.panels[0].ntpServer='';
  assert.equal(clockRecord((await compileDesign(state,'p',hw,[],undefined,options)).wire),undefined);
  delete state.panels[0].ntpServer;
  hw.info.firmware='0.3.128';
  const old=await compileDesign(state,'p',hw,[],undefined,options);
  assert.equal(clockRecord(old.wire),undefined);
  assert.match(old.warnings.join(' '),/NTP.*0\.3\.129/);
 });
}
