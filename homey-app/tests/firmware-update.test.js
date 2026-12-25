'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash, createSign, generateKeyPairSync} = require('node:crypto');
const {FirmwareUpdates,readPackage,sendFirmware,inspectFirmware} = require('../lib/native/FirmwareUpdate');

function packageFile(version=70, imageBytes=5100) {
  const {privateKey} = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const image = Buffer.alloc(imageBytes,0x5a);
  const manifest = Buffer.alloc(44);
  manifest.write('BPF1');
  manifest.writeUInt32LE(image.length,4);
  manifest.writeUInt32LE(version,8);
  createHash('sha256').update(image).digest().copy(manifest,12);
  const signature = createSign('sha256').update(manifest).sign(privateKey);
  return Buffer.concat([manifest,Buffer.from([signature.length]),signature,image]);
}

function mockPanel({rollback = false, loseCommit = false, wrongTrial = false, rejectUpload = false, lateCommit = false} = {}) {
  const events = [];
  let reboot = false, confirmed = false;
  const timeout = () => Object.assign(new Error('No reply'),{code:'PANEL_REPLY_TIMEOUT'});
  return {events,serial:(_id,work)=>work(),
    transport:{async uploadBulk(id,kind,[header,manifest,image],progress){
      assert.equal(id,'123abc');
      assert.equal(kind,'firmware');
      assert.equal(header[4],manifest.length);
      assert.equal(image.length,manifest.readUInt32LE(4));
      events.push('upload');
      if (rejectUpload) throw timeout();
      progress(image.length,image.length);
      return {receiveMs:23};
    }},
    async retryRequest(id,send,wire,receive,match) {
      assert.equal(id,'123abc');
      assert.equal(send,'firmware/request');
      assert.equal(receive,'firmware/reply');
      const op = wire[0], reply = Buffer.alloc(24);
      events.push(op);
      wire.copy(reply,0,0,5);
      if (op === 3 && lateCommit) {
        reboot = true;
        reply[5] = 2;
      }
      reply[6] = reboot && !rollback && !confirmed ? 3 : 1;
      reply[7] = reboot && !rollback ? 2 : 1;
      reply.writeUInt32LE(reboot && !rollback ? (wrongTrial ? 71 : 70) : 69,8);
      reply.writeUInt32LE(807,12);
      if (op === 3) {
        reboot = true;
        if (loseCommit) throw timeout();
        reply.writeUInt32LE(250,20);
      }
      if (op === 4) {
        assert.equal(wire.readUInt32LE(5),807);
        assert.equal(reply[6],3);
        confirmed = true;
      }
      assert.ok(match(reply));
      return reply;
    },
  };
}

const quick = {interval:1,grace:0,deadline:40};
test('firmware update checks the matching trial boot and reads back definitive confirmation',async () => {
  const client = mockPanel({loseCommit:true});
  const phases = [], timings = {};
  const timing = {...quick,record:(phase,ms)=>{timings[phase]=ms;}};
  assert.deepEqual(await sendFirmware(client,'123abc',readPackage(packageFile()),(...args)=>phases.push(args),timing),
    {firmware:'0.3.70',slot:'app2'});
  assert.deepEqual(client.events,[0,'upload',3,0,4,0]);
  assert.deepEqual(phases.slice(-2),[['flashing',100],['verifying',100]]);
  assert.equal(timings.commitMs,null);
  for (const phase of ['prepareMs','transferMs','trialMs']) assert(Number.isInteger(timings[phase]));
});

for (const [edition,update] of [
  ['Homey',sendFirmware],
  ['Desktop',require('../../standalone-studio/vendor/studio/lib/native/FirmwareUpdate').sendFirmware],
]) {
  test(edition+' checks a matching new slot when a late COMMIT reports not ready',async () => {
    const client = mockPanel({lateCommit:true});
    assert.deepEqual(await update(client,'123abc',readPackage(packageFile()),()=>{},quick),
      {firmware:'0.3.70',slot:'app2'});
    assert.deepEqual(client.events,[0,'upload',3,0,4,0]);
  });
  test(edition+' keeps the COMMIT error if the reply reports the old slot or a different version',async () => {
    for (const options of [{rollback:true},{wrongTrial:true}]) {
      const client = mockPanel({lateCommit:true,...options});
      await assert.rejects(update(client,'123abc',readPackage(packageFile()),()=>{},quick),/paneel is niet klaar/);
      assert.deepEqual(client.events,[0,'upload',3]);
    }
  });
}

test('a failed binary upload never commits',async () => {
  const client = mockPanel({rejectUpload:true});
  await assert.rejects(sendFirmware(client,'123abc',readPackage(packageFile()),()=>{},quick), {code:'PANEL_REPLY_TIMEOUT'});
  assert.deepEqual(client.events,[0,'upload']);
});

test('panel flash time is recorded separately from upload time',async () => {
  const client=mockPanel();
  const timings={};
  await sendFirmware(client,'123abc',readPackage(packageFile()),()=>{}, {...quick,
    record:(phase,milliseconds)=>{timings[phase]=milliseconds;}});
  assert.equal(timings.panelReceiveMs,23);
  assert.equal(timings.flashMs,250);
});

test('the transfer window opens immediately on a partial cumulative acknowledgement',async () => {
  const PanelClient=require('../lib/native/PanelClient');
  const sent=[];
  const reply='buttonplus/123abc/firmware/reply';
  const client=new PanelClient({publishFrames:async (_topic,frames)=>{sent.push(...frames.map(data=>data[0]));}});
  const transfer=client.stream('123abc','firmware/request','firmware/reply',{
    size:6,chunkSize:1,windowBytes:4,timeout:500,recoveryTimeout:500,
    frame:start=>Buffer.of(start),acknowledge:bytes=>bytes[0],
    progress:()=>{},retry:()=>assert.fail('unexpected retry'),
  });
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick();
  assert.deepEqual(sent,[0,1,2,3]);
  client.receive(reply,Buffer.of(1),false);
  await tick();
  assert.deepEqual(sent,[0,1,2,3,4]);
  client.receive(reply,Buffer.of(1),false);
  await tick();
  assert.equal(sent.length,5);
  client.receive(reply,Buffer.of(2),false);
  await tick();
  assert.deepEqual(sent,[0,1,2,3,4,5]);
  client.receive(reply,Buffer.of(6),false);
  await transfer;
  assert.equal(client.pending.size,0);
});

test('a stalled WSS window replays only from the confirmed prefix',async () => {
  const PanelClient=require('../lib/native/PanelClient');
  const reply='buttonplus/123abc/firmware/reply';
  const sent=[], retries=[];
  const client=new PanelClient({publishFrames:async (_topic,frames)=>{
    for (const data of frames) {
      sent.push(data[0]);
      if(sent.length===1) client.receive(reply,Buffer.of(1),false);
      if(sent.length===5) client.receive(reply,Buffer.of(3),false);
    }
  }});
  await client.stream('123abc','firmware/request','firmware/reply',{
    size:3,chunkSize:1,windowBytes:2,timeout:15,recoveryTimeout:50,
    frame:start=>Buffer.of(start),acknowledge:bytes=>bytes[0],progress:()=>{},retry:offset=>retries.push(offset),
  });
  assert.deepEqual(sent,[0,1,2,1,2]);
  assert.deepEqual(retries,[1]);
  assert.equal(client.pending.size,0);
});

test('firmware update reports the previous active version after rollback',async () => {
  const client = mockPanel({rollback:true});
  await assert.rejects(sendFirmware(client,'123abc',readPackage(packageFile()),()=>{},quick),
    /0\.3\.69 is actief in app1/);
  assert.equal(client.events.includes(4),false);
});

test('an unexpected trial is never confirmed',async () => {
  const client = mockPanel({wrongTrial:true});
  await assert.rejects(sendFirmware(client,'123abc',readPackage(packageFile()),()=>{},quick),
    /kon niet worden gecontroleerd/);
  assert.equal(client.events.includes(4),false);
});

test('Homey rejects corrupted packages and accepts an exact upload retry',() => {
  const file = packageFile();
  const job = new FirmwareUpdates({device:()=>({nativeId:'123abc'})});
  const request = {panelId:'panel',operationId:'full-operation-id',size:file.length,offset:0,chunk:file.toString('base64')};
  assert.equal(job.upload(request).offset,file.length);
  assert.equal(job.upload(request).offset,file.length);
  file[file.length-1] ^= 1;
  assert.throws(()=>readPackage(file),/beschadigd/);
  assert.throws(()=>job.upload({...request,chunk:file.toString('base64')}),/positie/);
});

test('staged firmware is released after inactivity without breaking exact upload retries',t => {
  t.mock.timers.enable({apis:['Date','setTimeout']});
  const updater = new FirmwareUpdates({device:()=>({nativeId:'123abc'})});
  const file = packageFile();
  const request = {panelId:'panel',operationId:'idle-operation-id',size:file.length,offset:0,chunk:file.toString('base64')};
  updater.upload(request);
  t.mock.timers.tick(45000);
  assert.equal(updater.upload(request).offset,file.length);
  t.mock.timers.tick(59000);
  assert.equal(updater.status(request.operationId).status,'uploading');
  t.mock.timers.tick(1000);
  assert.equal(updater.get(request.operationId).file,null);
  assert.equal(updater.start(request.operationId).status,'failed');
  assert.throws(()=>updater.upload(request),/onderbroken/);
  assert.equal(updater.upload({...request,operationId:'new-operation-id'}).offset,file.length);
});

test('the Firmware tab offers a local file for the selected OTA-capable panel',() => {
  const {readFileSync}=require('node:fs');
  const vm=require('node:vm');
  const configuration=readFileSync(require.resolve('../settings/configuration.js'),'utf8');
  assert.match(configuration,/configurationSection==='firmware'\?firmwareConfigurationView\(\)/);
  let panel={id:'123abc',firmware:'0.3.138',available:true};
  const context=vm.createContext({
    state:{panels:[{id:'123abc',name:'Paneel'}]},
    panelId:'123abc',
    configurationPanel:()=>panel,
    studioT:text=>text,
    esc:text=>text,
    configurationCard:(_icon,_title,_note,body)=>body,
    document:{addEventListener(){}}
  });
  vm.runInContext(readFileSync(require.resolve('../settings/firmware-update-ui.js'),'utf8'),context);
  const view=()=>vm.runInContext('firmwareConfigurationView()',context);
  assert.match(view(),/data-panel="123abc"[\s\S]*<button[^>]+data-action="firmware-update-start"[^>]*>Bijwerken<\/button>/);
  assert.match(view(),/data-firmware-upgrade-backup hidden/);
  assert.match(view(),/data-action="export-designs"[\s\S]*id="firmware-package"/);
  assert.match(view(),/volledige paneelback-up/);
  assert.match(view(),/type="file" id="firmware-package" accept="\.bpf"/);
  assert.match(view(),/id="firmware-source"[\s\S]*value="bundled"[\s\S]*value="file"/);
  assert.equal((view().match(/data-action="firmware-update-start"/g)||[]).length,1);
  panel={...panel,firmware:'0.3.68'};
  assert.match(view(),/via USB/);
  assert.doesNotMatch(view(),/type="file"/);
  assert.match(view(),/data-firmware-recovery/);
});



const {TARGET}=require('../lib/native/BundledFirmware.json');
for(const [installed,transition,target] of [[239,240,244],[253,280,TARGET],[280,280,TARGET],[330,null,TARGET]]){
  test(`firmware 0.3.${installed} on the ${transition?2:3} MiB layout updates to 0.3.${target}`, async () => {
    const {readFileSync}=require('node:fs');
    const {join}=require('node:path');
    const {FirmwareUpgrade}=require('../lib/native/FirmwareUpgrade');
    const directory=join(__dirname,'../vendor/upgrade-firmware');
    const signed=readFileSync(join(target===TARGET?directory:join(__dirname,'firmware'),`Studio-0.3.${target}.bpf`));
    const panel={nativeId:'123abc'};
    const mac='01:02:03:ab:cd:ef';
    let active=installed, slot=1, trial=false, expanded=transition===null, next;
    const events=[];
    const designStatus=Buffer.from('0123456701000000','hex');
    const diagnostics=async()=>({mac,firmware:`0.3.${active}`,appBytes:expanded?0x300000:0x200000});
    const client={
      readDiagnostics:diagnostics,
      serial:(_id,work)=>work(),
      readDesign:async()=>active===253?Buffer.alloc(8):designStatus,
      transport:{async uploadBulk(_id,_kind,[_header,manifest]){
        next=manifest.readUInt32LE(8);
        events.push(next);
        return {};
      }},
      async retryRequest(_id,_route,wire){
        if(wire[0]===3){ active=next; slot=3-slot; trial=true; }
        if(wire[0]===4)trial=false;
        if(wire[0]===5){ expanded=true; events.push('migrate'); }
        const reply=Buffer.alloc(24);
        wire.copy(reply,0,0,5);
        reply[6]=trial?3:1;
        reply[7]=slot;
        reply.writeUInt32LE(active,8);
        return reply;
      },
    };
    const studio={device:()=>panel, app:{runtime:{native:client}}};
    const updater=new FirmwareUpdates(studio,(...args)=>upgrade.sendSelected(...args));
    const upgrade=new FirmwareUpgrade({directory,device:studio.device,diagnostics,updates:updater});
    async function install(id,file){
      updater.stage('123abc',id,file);
      updater.start(id);
      await updater.get(id).finished;
      return updater.status(id);
    }

    if(transition){
      if(installed===253){
        const tooOld=readFileSync(join(__dirname,'firmware/Studio-0.3.279.bpf'));
        assert.match((await install('old-target',tooOld)).error,/0\.3\.281/);
      }
      const unsigned=await install('unsigned-test',packageFile(target));
      assert.match(unsigned.error,/handtekening/);
      assert.deepEqual(events,[]);
    }
    const plan=await upgrade.request({action:'upgrade-plan',panelId:'123abc'});
    assert.equal(plan.requiresBackup,false);
    let finished;
    if(target===TARGET){
      assert.equal(plan.version,`0.3.${target}`);
      const job=await upgrade.request({action:'upgrade-start',panelId:'123abc'});
      assert.equal(job.started,true);
      await updater.get(job.operationId).finished;
      finished=updater.status(job.operationId);
    }else{
      finished=await install('upgrade-test',signed);
    }
    assert.equal(finished.status,'succeeded',finished.error);
    assert.equal(finished.result.firmware,`0.3.${target}`);
    const bridgeUpload=transition&&installed!==transition?[transition]:[];
    const migration=transition?['migrate']:[];
    assert.deepEqual(events,[...bridgeUpload,...migration,target]);
  });
}

test('an externally transferred trial is confirmed only for the expected version and slot', async () => {
  let stable = false;
  const client = {
    serial: (_id, work) => work(),
    retryRequest: async (_id, _route, wire, _reply, match) => {
      const answer = Buffer.alloc(24);
      wire.copy(answer, 0, 0, 5);
      if (wire[0] === 4) {
        assert.equal(wire.readUInt32LE(5), 937);
        stable = true;
      }
      answer[6] = stable ? 1 : 3;
      answer[7] = 2;
      answer.writeUInt32LE(148, 8);
      answer.writeUInt32LE(937, 12);
      assert(match(answer));
      return answer;
    },
  };
  assert.equal((await inspectFirmware(client, '123abc', {version:148,slot:1})).state, 3);
  assert.equal((await inspectFirmware(client, '123abc', {version:149,slot:2})).state, 3);
  assert.deepEqual(await inspectFirmware(client, '123abc', {version:148,slot:2}),
    {firmware:'0.3.148',slot:'app2',state:1,offset:0});
});

test('the firmware job waits for the confirmed audio design refresh',async()=>{
  const {readFileSync}=require('node:fs');
  const {join}=require('node:path');
  const panel={nativeId:'123abc'};
  const studio={device:()=>panel,app:{runtime:{}}};
  let finishPlacement;
  const placement=new Promise(resolve=>{finishPlacement=resolve;});
  let beginPlacement;
  const placed=new Promise(resolve=>{beginPlacement=resolve;});
  const update=new FirmwareUpdates(studio,async()=>({firmware:'0.3.340'}),async(device,version)=>{
    assert.equal(device,panel);
    assert.equal(version,panel.firmwareVersion);
    beginPlacement();
    await placement;
  });
  const operation='audio-placement-after-update';
  update.stage('panel',operation,readFileSync(join(__dirname,'firmware/Studio-0.3.340.bpf')));
  update.start(operation);
  await placed;
  assert.equal(update.status(operation).status,'running');
  assert.equal(studio.busy,true);
  finishPlacement();
  await update.get(operation).finished;
  assert.equal(update.status(operation).status,'succeeded');
  assert.equal(studio.busy,false);
});

test('the audio upgrade selects the applied layout and retains a separate draft',async t=>{
  const StudioPlacement=require('../lib/features/placement/StudioPlacement');
  const createState=name=>({panels:[{id:'p',name,pages:[{
    id:'audio',enabled:true,templateId:'media',modules:[],devices:[{id:'player'}],
  }]}],pageTemplates:[{id:'media',kind:'media'}],screens:[],modules:[]});
  const applied=createState('Keuken');
  const draft=createState('Nieuw concept');
  const settings=new Map([
    ['studioApplied',{p:{state:applied,active:true,verified:true,native:{token:'12345678'}}}],
    ['studioState',draft],
  ]);
  const studio={homey:{settings},app:{runtime:{}}};
  const device={getData:()=>({id:'p'})};
  const placement=new StudioPlacement(studio);
  const deploy=t.mock.method(placement,'deployNative',async()=>{});
  await placement.upgradeAudioDesign(device,'0.3.338');
  assert.equal(deploy.mock.callCount(),0);
  await placement.upgradeAudioDesign(device,'0.3.340');
  assert.deepEqual(deploy.mock.calls[0].arguments,[device,{state:applied,audioUpgradeToken:'12345678'}]);
  assert.equal(settings.get('studioState'),draft);
  deploy.mock.restore();
  studio.readConfirmed=async()=>({designToken:'87654321'});
  await placement.upgradeAudioDesign(device,'0.3.340');
  assert.equal(studio.busy,false);
  assert.equal(settings.get('studioState'),draft);
});
