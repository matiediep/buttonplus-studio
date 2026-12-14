'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const StudioInsights=require('../lib/StudioInsights');
const StudioPanelDiscovery=require('../lib/StudioPanelDiscovery');
const StudioDiagnostics=require('../lib/StudioDiagnostics');

test('Homey discovery uses the complete paired MAC and follows address changes',async()=>{
  const strategy=new EventEmitter(),addresses=[];
  const target=Object.assign(new EventEmitter(),{id:'b8:1f:3f:11:22:33',address:'192.0.2.20'});
  const other=Object.assign(new EventEmitter(),{id:'b8:1f:3f:99:22:33',address:'192.0.2.30'});
  strategy.getDiscoveryResults=()=>({target,other});
  const panel={getSetting:()=>target.id,updateDiscoveryAddress:async address=>addresses.push(address)};
  const discovery=new StudioPanelDiscovery(strategy,new Map([['p',panel]]),assert.fail);
  discovery.attach(panel);
  other.emit('addressChanged');
  target.address='192.0.2.21';
  target.emit('addressChanged');
  assert.deepEqual(addresses,['192.0.2.20','192.0.2.21']);
  assert.equal(discovery.knows(panel),true);
  discovery.close();
  assert.equal(target.listenerCount('addressChanged'),0);
  assert.equal(strategy.listenerCount('result'),0);
});

test('Homey Insights owns the historical samples and Studio keeps recent context',async t=>{
  let now=0;
  const entries=[],logs=new Map(),events=[];
  const insights=new StudioInsights({
    getLog:async id=>logs.get(id),
    createLog:async(id,options)=>{
      assert.equal(options.units,'MiB');
      const log={createEntry:async value=>entries.push({id,value})};
      logs.set(id,log);return log;
    },
  },assert.fail,()=>now);
  const diagnostics=new StudioDiagnostics({app:{controller:'homey'},
    log:{last:()=>null,append:event=>events.push(event),read:()=>events.slice(),summary:()=>({count:events.length})},
    sampleHistory:sample=>insights.sample(sample)});
  diagnostics.enable();
  t.after(()=>diagnostics.stop());
  await insights.pending;
  assert(entries.some(entry=>entry.id==='studio-heap-used'&&entry.value>0));
  const first=entries.length;
  diagnostics.sample();
  assert.equal(entries.length,first);
  now=60000;
  diagnostics.sample();
  await insights.pending;
  assert.equal(entries.length,2*first);
  assert.equal(events.some(event=>event.event==='process-sample'),false);
  assert.equal(diagnostics.summary().sample.event,'process-sample');
  assert.equal(diagnostics.request({action:'report'}).events.filter(event=>event.event==='process-sample').length,1);
});
