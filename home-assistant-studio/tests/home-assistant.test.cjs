'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {HomeAssistant,attach,parseConnection,service,stateValue}=require('../buttonplus_studio/home-assistant.cjs');

test('entity actions are limited to supported domains and operations',()=>{
  assert.deepEqual(service('light.tv','toggle'),['light','toggle']);
  assert.deepEqual(service('script.movie','activate'),['script','turn_on']);
  assert.deepEqual(service('input_button.scene','activate'),['input_button','press']);
  assert.throws(()=>service('lock.front_door','unlock'));
  assert.throws(()=>service('light.tv/../homeassistant','turn_on'));
  assert.deepEqual(stateValue({state:'unavailable'},{type:'text'}),{value:null,at:null});
  assert.deepEqual(stateValue({state:'21.5'},{type:'number'}),{value:21.5,at:null});
  assert.throws(()=>parseConnection('http://user:pass@local:8123','secret'));
});

test('connect, load catalogue, control and observe a local entity through the Studio adapter',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'studio-ha-test-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  let state='off';
  const entity='light.tv';
  const row=()=>({entity_id:entity,state,attributes:{friendly_name:'TV light'}});
  const server=createServer(async(req,res)=>{
    const send=value=>res.end(JSON.stringify(value));
    if(req.headers.authorization!=='Bearer fake-token'){res.writeHead(401);return send({});}
    if(req.url==='/api/')return send({message:'API running.'});
    if(req.url==='/api/states')return send([row()]);
    if(req.url==='/api/states/'+entity)return send(row());
    if(req.url==='/api/services/light/turn_on'){
      let raw='';for await (const chunk of req)raw+=chunk;
      if(JSON.parse(raw).entity_id!==entity){res.writeHead(400);return send({});}
      state='on';return send([row()]);
    }
    res.writeHead(404);send({});
  });
  t.after(()=>server.close());
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const runtime={directory,log(){},mqtt:{sendAction:()=>42,preview(){},subscribeSource(){}}};
  const ha=attach(runtime,{decode:encoded=>encoded});
  t.after(()=>ha.close());
  await assert.rejects(ha.connect(url,'incorrect'),/401/);
  assert.equal((await ha.connect(url,'fake-token')).connected,true);
  assert.equal((await new HomeAssistant(directory,()=>{}).status()).connected,true);
  assert.deepEqual((await ha.catalogue())[0].actions,['toggle','turn_on','turn_off']);
  const source={broker:'ha-api',topic:entity,type:'text'};
  assert.equal((await runtime.mqtt.preview(source)).value,'off');
  assert.equal(runtime.mqtt.sendAction({broker:'other'}),42);
  await runtime.mqtt.sendAction({...source,payload:'turn_on'});
  assert.equal((await runtime.mqtt.preview(source)).value,'on');
  let update;
  const subscription=runtime.mqtt.subscribeSource(source, result=>{update=result;});
  try {
    for(let attempt=0;!update&&attempt<30;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(update?.value,'on');
  } finally { subscription.destroy(); }
});
