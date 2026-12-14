'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {test} = require('node:test');

const editions = {
  Homey:require('../lib/native/FirmwareReleases').FirmwareReleases,
  Desktop:require('../../standalone-studio/vendor/studio/lib/native/FirmwareReleases').FirmwareReleases,
};

function fixture(FirmwareReleases, stored) {
  const file = Buffer.alloc(334);
  file.write('BPF1');
  file.writeUInt32LE(288, 4);
  file.writeUInt32LE(155, 8);
  createHash('sha256').update(file.subarray(46)).digest().copy(file, 12);
  file[44] = 1;
  const digest = 'sha256:' + createHash('sha256').update(file).digest('hex');
  const token = 'github_pat_example_123456789';
  let config = stored;
  let assetId = 7;
  let busy = false;
  let assetBody = file;
  let redirectHost = 'release-assets.githubusercontent.com';
  const panels = [
    {id:'one', available:true, firmware:'0.3.152'},
    {id:'two', available:true, firmware:'0.3.153'},
  ];
  const calls = [], applied = [];
  const create = version => new FirmwareReleases({
    version, minimum:138, bundled:()=>'0.3.150', load:()=>config, save:next=>{config=next;},
    panels:()=>panels, busy:()=>busy, active:()=>true, panelsReady:()=>true,
    apply:(id, operation, bytes)=>applied.push({id, operation, bytes}),
    status:()=>({status:'running'}),
    fetch:async (url, options) => {
      const location = new URL(url);
      calls.push(location.pathname);
      assert.equal(options.headers?.Authorization, location.hostname==='api.github.com' ? 'Bearer ' + token : undefined);
      if (location.hostname !== 'api.github.com') return new Response(assetBody);
      if (location.pathname.endsWith('/releases/latest')) {
        return Response.json({assets:[{id:assetId, name:'Studio-0.3.155.bpf', size:file.length, digest, state:'uploaded'}]});
      }
      if (location.pathname.includes('/releases/assets/')) return Response.redirect('https://' + redirectHost + '/firmware', 302);
      return Response.json({private:true});
    },
  });
  return {create, token, file, calls, applied, panels, getConfig:()=>config,
    changeAsset:()=>assetId++, setBusy:value=>{busy=value;},
    changeHost:value=>{redirectHost=value;}, corrupt:()=>{assetBody=Buffer.alloc(file.length);}};
}

for (const [edition, FirmwareReleases] of Object.entries(editions)) {
  test(edition+' only schedules release checks while a source is configured',async t=>{
    const f=fixture(FirmwareReleases);
    const studio=f.create('0.1.12');
    t.after(()=>studio.close());
    studio.start();
    assert.equal(studio.timer,undefined);
    assert.deepEqual(f.calls,[]);
    const bundledOnly = await studio.request({action:'state'});
    assert.equal(bundledOnly.bundled,'0.3.150');
    assert.equal(bundledOnly.latest,null);
    assert.deepEqual(f.calls,[]);
    await studio.request({action:'configure',token:f.token});
    assert.ok(studio.timer);
    await studio.request({action:'disconnect'});
    assert.equal(studio.timer,undefined);
  });

  test(edition+' discovers without installing and installs only the selected release manually', async () => {
    const f = fixture(FirmwareReleases);
    const studio = f.create('0.1.12');
    studio.start();
    try {
      const config = await studio.request({action:'configure', repository:'another/firmware', token:f.token, panelId:'one'});
      assert.equal(config.token, undefined);
      assert.equal(config.repository, undefined);
      assert.ok(f.calls.every(path=>path==='/firmware'||path.startsWith('/repos/matiediep/buttonplus-firmware-test')));
      assert.equal(config.bundled, '0.3.150');
      assert.equal(config.latest, '0.3.155');
      assert.equal(config.automatic, false);
      assert.equal(config.installable, true);
      assert.equal(f.applied.length,0);
      await assert.rejects(studio.request({action:'install', panelId:'one', version:'0.3.154',assetId:config.assetId}), /gewijzigd/);
      await studio.request({action:'install', panelId:'one', version:config.latest,assetId:config.assetId});
      assert.deepEqual(f.applied.map(item=>item.id), ['one']);
      assert.deepEqual(f.applied[0].bytes, f.file);
      assert.ok(f.calls.includes('/repos/matiediep/buttonplus-firmware-test/releases/assets/7'));
    } finally { studio.close(); }
  });

  test(edition+' queues only opted-in panels on an app upgrade, and waits for a safe opportunity', async () => {
    const f = fixture(FirmwareReleases);
    const old = f.create('0.1.12');
    old.start();
    await old.request({action:'configure', repository:'another/firmware', token:f.token});
    await old.request({action:'automatic', panelId:'one', automatic:true});
    await old.tick();
    assert.deepEqual(f.getConfig().pending, []);
    assert.equal(f.applied.length,0);
    old.close();

    const updated = f.create('0.1.13');
    f.panels[0].available = false;
    updated.start();
    try {
      await updated.backgroundWork;
      assert.deepEqual(f.getConfig().pending, ['one']);
      assert.equal(f.getConfig().target.id, 7);
      f.changeAsset();
      await updated.request({action:'check',panelId:'one'});
      f.panels[0].available = true;
      f.setBusy(true);
      await updated.tick();
      assert.equal(f.applied.length,0);
      f.setBusy(false);
      await updated.tick();
      assert.deepEqual(f.applied.map(item=>item.id), ['one']);
      assert.deepEqual(f.getConfig().pending, []);
      assert.ok(f.calls.includes('/repos/matiediep/buttonplus-firmware-test/releases/assets/7'));
      assert.ok(!f.calls.includes('/repos/matiediep/buttonplus-firmware-test/releases/assets/8'));
    } finally { updated.close(); }

    for (const version of ['0.1.13','0.1.12']) {
      const restarted = f.create(version);
      restarted.start();
      await restarted.backgroundWork;
      restarted.close();
    }
    assert.equal(f.applied.length,1);
  });

  test(edition+' keeps credentials for the fixed repository and clears tokens for other sources', async () => {
    for (const [repository, configured] of [['MATIEDIEP/buttonplus-firmware-test',true], ['another/firmware',false]]) {
      const f = fixture(FirmwareReleases, {
        repository, token:'github_pat_example_123456789', automatic:['one'], appVersion:'0.1.12',
      });
      const studio = f.create('0.1.12');
      studio.start();
      try {
        const state = await studio.request({action:'state', panelId:'one'});
        assert.equal(state.configured, configured);
        assert.equal(state.automatic, configured);
        assert.equal(f.getConfig().repository, undefined);
        if (!configured) assert.equal(f.calls.length, 0);
        const disconnected = await studio.request({action:'disconnect', panelId:'one'});
        assert.equal(disconnected.configured, false);
        assert.equal(disconnected.automatic, false);
        assert.equal(f.getConfig().token, undefined);
      } finally { studio.close(); }
    }
  });

  test(edition+' rejects redirects outside GitHub and corrupted releases before applying', async () => {
    const f = fixture(FirmwareReleases);
    const studio = f.create('0.1.12');
    const install = {action:'install',panelId:'one',version:'0.3.155',assetId:7};
    await studio.request({action:'configure',repository:'another/firmware',token:f.token});
    f.changeHost('example.org');
    await assert.rejects(studio.request(install), /onverwachte downloadlink/);
    f.changeHost('release-assets.githubusercontent.com');
    f.corrupt();
    await assert.rejects(studio.request(install), /wijkt af/);
    assert.equal(f.applied.length,0);
  });
}
