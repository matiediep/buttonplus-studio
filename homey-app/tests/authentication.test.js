'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const roots={homey:path.resolve(__dirname,'..'),desktop:path.resolve(__dirname,'../../standalone-studio/vendor/studio')};
function state(){return {version:1,screens:[{id:'s',name:'Screen',elements:[],mainButtons:{actions:['next','none'],doubleActions:['none','none']}}],modules:[],panels:[{id:'p',name:'Panel',count:0,pages:[{id:'home',name:'Home',enabled:true,screen:'s',modules:[]}]}]};}
for(const [name,root]of Object.entries(roots)){
 const {validateState}=require(root+'/lib/StudioCompiler');
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const {selectState}=require(root+'/lib/native/ConfigurationArchive');
 test(`${name}: old lock settings disappear from saved, archived and compiled designs`,async()=>{
  const s=state(),p=s.panels[0];
  p.authentication={enabled:true,scope:'buttons'};
  s.screens[0].mainButtons.authenticationRequired=[true,false];
  s.modules=[{id:'a',name:'A',actions:['none','none'],authenticationRequired:[true,false]}];
  p.count=1;p.pages[0].modules=['a'];
  for(const copy of [validateState(s),selectState(s,'p')]){
   assert.equal(copy.panels[0].authentication,undefined);
   assert.equal(copy.screens[0].mainButtons.authenticationRequired,undefined);
   assert.equal(copy.modules[0].authenticationRequired,undefined);
  }
  const hardware={info:{firmware:'0.3.121',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const {wire}=await compileDesign(s,'p',hardware);
  for(let at=1;at<wire.length;at+=7+wire.readUInt32LE(at+3))assert.notEqual(wire[at],10);
  assert.equal(p.authentication.enabled,true);
  assert.deepEqual(s.modules[0].authenticationRequired,[true,false]);
 });
}
