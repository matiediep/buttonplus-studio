'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');

for(const root of ['../lib/native','../../standalone-studio/vendor/studio/lib/native']){
  const Client=require(root+'/PanelClient');
  const {viewEncoders}=require(root+'/display-text.cjs');
  const {PanelValueQueue}=require(root+'/PanelValueQueue');

  test(root+' preserves supplementary characters and adapts legacy designs without mutation',async()=>{
    const title='Demo: 🎅🏻 testdata';
    const view={objects:[{id:1,type:'text',x:0,y:0,width:120,height:40,size:'auto',color:'#ffffff',text:title}]};
    for(const build of [388,389]){
      const expected=build===389?title:'Demo: ?? testdata';
      const encoders=viewEncoders(build);
      assert.ok(encoders.encodeMain(1,view).includes(expected));
      assert.ok(encoders.encodeButtons(1,{3:{type:5,objects:view.objects}}).includes(expected));
      assert.equal(view.objects[0].text,title);
      const client=new Client({publishValueBatch:async(_,bytes)=>assert.equal(bytes.subarray(15).toString(),expected)});
      assert.equal(await client.value('abcdef',7,title,48,{firmware:'0.3.'+build,token:'01020304'}),true);
      await assert.rejects(client.value('abcdef',7,'\ud800',48,{firmware:'0.3.'+build}));
    }
  });

  test(root+' recovers only 422, preserves acknowledgements and retries a correction immediately',async()=>{
    const ids=new Set();
    let status=422;
    const queue=new PanelValueQueue(async(_,revision,bytes)=>{
      ids.add(bytes.subarray(4,12).toString('hex'));
      if(bytes.subarray(13).includes(88))throw Object.assign(new Error('rejected'),{status});
    });
    const add=(id,c)=>queue.add('abcdef','01020304',1,id,Buffer.of(id,1,c));
    const results=await Promise.allSettled([add(6,65),add(7,88),add(8,66)]);
    assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','fulfilled']);
    assert.equal(ids.size,5);
    assert.equal(await add(7,88),false);
    assert.equal(await add(7,67),true);
    status=403;
    const denied=await Promise.allSettled([add(7,88),add(8,66)]);
    assert.ok(denied.every(r=>r.status==='rejected'));
    assert.equal(ids.size,7);
  });
}
