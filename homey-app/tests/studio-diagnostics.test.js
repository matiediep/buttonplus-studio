'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { appendFileSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname } = require('node:path');

const shared = ['../lib/StudioDiagnostics', '../../standalone-studio/vendor/studio/lib/StudioDiagnostics'];
for (const implementation of shared) {
  const resolved = require.resolve(implementation);
  const Diagnostics = require(resolved);
  const Log = require(join(dirname(resolved),'StudioDiagnosticLog'));

  test(implementation+' keeps a bounded log and excludes request data and error messages', async t => {
    const dir=mkdtempSync(join(tmpdir(),'buttonplus-diagnostics-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const log=new Log({file:join(dir,'log.ndjson')});
    const diagnostics = new Diagnostics({app:{controller:'test'},log});
    t.after(()=>{if(diagnostics.enabled)diagnostics.stop();});
    diagnostics.request({action:'menu',group:'nav',choice:'library'});
    assert.equal(diagnostics.summary().count,0);
    diagnostics.enable({startup:true});
    diagnostics.request({action:'menu',group:'configuration-section',choice:'mqtt'});
    diagnostics.request({action:'menu',group:'configuration-section',choice:'password=secret'});
    await assert.rejects(diagnostics.api('studioBackupImport',()=>Promise.reject(
      Object.assign(new Error('mqtt://user:secret@private-address'),{code:'ECONNREFUSED'}))),/secret/);
    diagnostics.mqtt('received',12);
    diagnostics.sample();
    let report=diagnostics.request({action:'report'});
    assert(report.events.some(row=>row.operation==='configuration-section:mqtt'));
    assert(report.events.some(row=>row.operation==='studioBackupImport'&&row.code==='ECONNREFUSED'));
    assert(report.events.some(row=>row.mqttTraffic?.receivedBytes===12&&row.peakRss>0));
    assert.doesNotMatch(JSON.stringify(report),/secret|private-address/);
    for(let i=0;i<700;i++)diagnostics.record('test-event',{index:i});
    report=diagnostics.request({action:'report'});
    assert.equal(report.events.length,600);
    assert.equal(report.events.at(-2).index,699);
    assert.equal(diagnostics.request({action:'reset'}).count,1);
    assert.equal(log.read()[0].event,'diagnostics-reset');
    diagnostics.stop();
    assert.equal(log.read().at(-1).runActive,false);
  });

  test(implementation+' preserves a fatal JavaScript error and flags a previous unclean exit', t => {
    const dir=mkdtempSync(join(tmpdir(),'buttonplus-diagnostics-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const file=join(dir,'log.json');
    const script=`
      const Diagnostics=require(process.argv[1]);
      const Log=require(require('node:path').join(require('node:path').dirname(process.argv[1]),'StudioDiagnosticLog'));
      const file=process.argv[2];
      const d=new Diagnostics({app:{controller:'test'},log:new Log({file})});
      d.enable({startup:true});
      d.record('download-start');
      setImmediate(()=>{throw new Error('private payload');});
    `;
    const child=spawnSync(process.execPath,['-e',script,resolved,file],{encoding:'utf8',timeout:4000});
    assert.equal(child.status,1);
    const log=new Log({file});
    const stored=log.read();
    assert(stored.some(event=>event.event==='download-start'));
    assert(stored.some(event=>event.event==='process-fatal'));
    assert.doesNotMatch(readFileSync(file,'utf8'),/private payload/);
    const diagnostics=new Diagnostics({app:{controller:'test'},log});
    t.after(()=>diagnostics.stop());
    diagnostics.enable({startup:true});
    assert(diagnostics.summary().latest.some(row=>row.event==='previous-run-ended-unexpectedly'));
  });

  test(implementation+' keeps the overview current without rereading the log', t=>{
    const dir=mkdtempSync(join(tmpdir(),'buttonplus-diagnostics-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const file=join(dir,'log.ndjson');
    const options=implementation.includes('standalone')?{file}:{file,key:()=>Buffer.alloc(32,7)};
    const initial=new Log(options);
    initial.append({event:'process-sample',heapUsed:10});
    for(let i=0;i<30;i++)initial.append({event:'message',i,text:'Regen ☔'});
    appendFileSync(file,'incomplete record');
    const log=new Log(options);
    const initialOverview=log.summary();
    assert.equal(initialOverview.count,31);
    assert.equal(initialOverview.sample.heapUsed,10);
    assert.equal(initialOverview.latest.length,25);
    assert.equal(initialOverview.latest[0].text,'Regen ☔');
    initialOverview.latest[0].text='Changed by caller';
    assert.equal(log.summary().latest[0].text,'Regen ☔');

    const noRead=t.mock.method(log,'readEvents',()=>assert.fail('Overview reread the log.'));
    log.append({event:'process-sample',heapUsed:20});
    assert.equal(log.summary().sample.heapUsed,20);
    for(let i=0;i<2000;i++)log.append({event:'message',i,text:'x'.repeat(580)});
    log.append({event:'large',text:'x'.repeat(8000)});
    const overview=log.summary();
    assert.equal(overview.count,600);
    assert.equal(overview.sample,undefined);
    assert.equal(overview.latest[0].truncated,true);
    assert.equal(overview.latest[1].i,1999);
    noRead.mock.restore();

    const events=log.read();
    assert.deepEqual(overview.latest,events.slice(-25).reverse());
    log.clear();
    assert.deepEqual(log.summary(),{count:0,sample:undefined,latest:[]});
  });
}

for (const implementation of shared) {
  test(implementation+' keeps diagnostics running when Homey denies current RSS',t=>{
    const Diagnostics=require(implementation);
    const Log=require(join(dirname(require.resolve(implementation)),'StudioDiagnosticLog'));
    t.mock.method(process,'memoryUsage',()=>{
      throw Object.assign(new Error('uv_resident_set_memory'),{code:'ENOENT'});
    });
    const dir=mkdtempSync(join(tmpdir(),'buttonplus-diagnostics-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const log=new Log({file:join(dir,'log.ndjson')});
    const diagnostics=new Diagnostics({app:{controller:'homey'},log});
    try {
      diagnostics.enable({startup:true});
      const {sample}=diagnostics.summary();
      assert.equal(sample.rss,null);
      assert(sample.heapUsed>0);
      assert(sample.peakRss>0);
      assert(log.read().some(row=>row.event==='process-start'));
    } finally { diagnostics.stop(); }
  });
}

test('an encrypted Homey log migrates once, appends in place and rotates at its size limit',t=>{
  const Log=require('../lib/StudioDiagnosticLog');
  const dir=mkdtempSync(join(tmpdir(),'buttonplus-diagnostics-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'log');
  let legacy={run:{id:'old',active:false},events:[{run:'old',event:'migrated'}]};
  const log=new Log({file,key:()=>Buffer.alloc(32,7),loadLegacy:()=>legacy,clearLegacy:()=>{legacy=null;}});
  assert.deepEqual(log.read(),[{run:'old',event:'migrated',runActive:false}]);
  assert.equal(legacy,null);
  const initial=readFileSync(file,'utf8');
  log.append({event:'appended'});
  assert(readFileSync(file,'utf8').startsWith(initial));
  assert.doesNotMatch(readFileSync(file,'utf8'),/appended|migrated/);
  const fs=require('node:fs');
  const noWholeRead=t.mock.method(fs,'readFileSync',()=>assert.fail('The writer must not read the log.'));
  const noTailRead=t.mock.method(fs,'readSync',()=>assert.fail('Rotation must not read log bytes.'));
  let writer=log;
  for(let n=0;n<2000;n++){
    if(n % 75===0)writer=new Log({file,key:()=>Buffer.alloc(32,7)});
    writer.append({event:'sample',n,text:'x'.repeat(570)});
  }
  noWholeRead.mock.restore();
  noTailRead.mock.restore();
  assert.deepEqual(writer.read().map(event=>event.n),Array.from({length:600},(_,i)=>i+1400));
  assert(readFileSync(file+'.1').length<=512*1024);
  assert(readFileSync(file).length<=512*1024);
  assert.equal(writer.last().n,1999);
  fs.appendFileSync(file,'incomplete encrypted line');
  const restarted=new Log({file,key:()=>Buffer.alloc(32,7)});
  assert.equal(restarted.last().n,1999);
  restarted.append({event:'large',text:'x'.repeat(8000)});
  assert.equal(restarted.last().event,'large');
  assert.equal(restarted.last().truncated,true);
  assert.equal(restarted.read().length,600);
  restarted.clear();
  assert.deepEqual(restarted.read(),[]);
});
