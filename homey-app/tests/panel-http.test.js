'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {PanelHttp, encode, decode} = require('../lib/native/PanelHttp');
const desktop = require('../../standalone-studio/vendor/studio/lib/native/PanelHttp');

test('HTTP commands use the same direction-bound authentication in both Studio environments', () => {
  const key = '12'.repeat(32);
  const nonce = 'ef'.repeat(16);
  const bytes = Buffer.from([11, 2, 52, 50]);
  const message = encode(key, 'command', 'abcdef', nonce, 'core/values/set', bytes);
  assert.deepEqual(desktop.decode(key, 'command', 'abcdef', nonce, message), {route: 'core/values/set', bytes});
  assert.equal(decode(key, 'event', 'abcdef', nonce, message), null);
  assert.equal(decode(key, 'command', 'fedcba', nonce, message), null);
  assert.equal(decode(key, 'command', 'abcdef', nonce, message.slice(0, -1) + (message.endsWith('0') ? '1' : '0')), null);
  const json = JSON.stringify({requestId: '12345'});
  const probe = encode(key, 'command', 'abcdef', nonce, 'probe/info/get', json);
  assert.equal(desktop.decode(key, 'command', 'abcdef', nonce, probe).bytes.toString('utf8'), json);
});

test('wifi changes confirm the new address before saving and retain the pairing key', async () => {
  for (const Transport of [PanelHttp, desktop.PanelHttp]) {
    const id = 'abcdef', key = '12'.repeat(32), oldAddress = '192.168.1.30', newAddress = '192.168.8.30';
    const saved = [], confirmed = [];
    const link = new Transport({load: () => ({[id]: {address: oldAddress, key}}), save: value => saved.push(value), receive() {}});
    link.state(id).lastSeen = Date.now();
    const report = (route, bytes) => link.event(id, encode(key, 'event', id, link.getChallenge(id).challenge, route, bytes));
    const status = (token, phase, address) => {
      const bytes = Buffer.alloc(21);
      token.copy(bytes);
      bytes[4] = phase;
      bytes.write(address, 5);
      report('core/wifi/status', bytes);
    };
    let succeeds = true;
    link.request = async (_id, record, _state, route, bytes) => {
      if (route === 'core/wifi/scan') {
        if (bytes.length===5) {
          assert.equal(bytes[4],1);
          return report('core/wifi/networks',Buffer.concat([bytes.subarray(0,4),Buffer.from('{"losses":2,"alternatives":[]}')]));
        }
        report('core/wifi/networks', Buffer.concat([bytes, Buffer.from(JSON.stringify({current:'Old',networks:['Old','Test 🌱']}))]));
      } else if (route === 'core/wifi/set') {
        assert.equal(record.address, succeeds ? oldAddress : newAddress);
        assert.equal(bytes.subarray(5, 5 + bytes[4]).toString(), 'Test 🌱');
        assert.equal(bytes.subarray(5 + bytes[4]).toString(), 'secret123');
        status(bytes.subarray(0, 4), succeeds ? 1 : 3, newAddress);
      } else {
        assert.equal(route, 'core/wifi/confirm');
        assert.equal(record.address, newAddress);
        assert.equal(link.pairing(id).address, oldAddress);
        status(bytes, 2, newAddress);
      }
    };
    const wait = async () => {
      for (let i=0; i<10; i++) {
        const job = link.wifiStatus(id);
        if (job.status !== 'pending') return job;
        await new Promise(resolve => setImmediate(resolve));
      }
      throw new Error('Pending wifi job did not finish.');
    };
    link.startWifi(id,{scan:true,diagnostics:true});
    assert.deepEqual((await wait()).diagnostics,{losses:2,alternatives:[]});
    assert.equal(saved.length,0);
    link.startWifi(id, {scan:true});
    const scan = await wait();
    assert.equal(scan.current, 'Old');
    assert.deepEqual(scan.networks, ['Old','Test 🌱']);
    link.startWifi(id, {ssid:'Test 🌱',password:'secret123'}, address => confirmed.push(address));
    assert.equal((await wait()).status, 'succeeded');
    assert.deepEqual(saved, [{[id]:{address:newAddress,key}}]);
    assert.deepEqual(confirmed, [newAddress]);
    succeeds = false;
    link.startWifi(id, {ssid:'Test 🌱',password:'secret123'}, address => confirmed.push(address));
    assert.equal((await wait()).status, 'failed');
    assert.equal(saved.length, 1);
    assert.equal(confirmed.length, 1);
  }
});

test('only a signed physical input from the paired panel reaches Studio once', async () => {
  const received = [];
  const key = 'ab'.repeat(32);
  const id = 'abcdef';
  const link = new PanelHttp({load: () => ({[id]: {address: '127.0.0.1', key}}), receive: (...args) => received.push(args)});
  const next = link.getChallenge(id).challenge;
  const bytes = Buffer.of(1, 1, 2, 1, 0, 0, 0, 1, 0, 0, 0);
  const event = desktop.encode(key, 'event', id, next, 'core/button/input', bytes);
  const invalid = encode('ef'.repeat(32), 'event', id, next, 'core/button/input', bytes);
  assert.throws(() => link.event(id, invalid), /Invalid/);
  assert.throws(() => link.getChallenge('fedcba'), /Unknown/);
  assert.notEqual(link.event(id, event).challenge, next);
  assert.equal(link.event(id, event).retry, true);
  await Promise.resolve();
  assert.equal(link.status(id).buttonClicks, 1);
  assert.deepEqual(received.at(-1), ['buttonplus/' + id + '/core/button/input', bytes, false]);
  assert.equal(received.length, 2);
});

test('only firmware blocks are resent after an HTTP timeout', async () => {
  const link = new PanelHttp({load: () => ({}), receive: () => {}});
  const attempts = [];
  link.send = async (_id, route, payload) => {
    attempts.push({route, payload});
    if (attempts.length === 1) throw Object.assign(new Error('timeout'), {code: 'PANEL_REPLY_TIMEOUT'});
  };
  const block = Buffer.of(2, 0, 0, 0, 1);
  await link.sendFrames('abcdef', 'firmware/request', [block]);
  assert.deepEqual(attempts.map(({payload}) => payload), [block, block]);
  attempts.length = 0;
  await assert.rejects(link.sendFrames('abcdef', 'core/design/chunk', [block]), {code: 'PANEL_REPLY_TIMEOUT'});
  assert.equal(attempts.length, 1);
});

test('binary upload streams an authenticated image with a fixed length and one GCM tag', async () => {
  const {createHmac, createDecipheriv} = require('node:crypto');
  const {bulkRequest} = require('../lib/native/PanelHttp');
  const secret = 'ab'.repeat(32), id = 'abcdef', next = '34'.repeat(16);
  const payload = [Buffer.of(42), Buffer.alloc(65539, 9)];
  const upload = bulkRequest(secret,id,next,'design',payload);
  const received = [];
  for await (const part of upload.body) received.push(part);
  const sealed = Buffer.concat(received);
  assert.equal(sealed.length, Number(upload.headers['Content-Length']));
  const iv = upload.headers['X-BP-IV'];
  const key = Buffer.from(secret,'hex');
  const expected = createHmac('sha256',key).update('BP-BULK/1 '+id+[next,'design',iv,upload.size].join('.')).digest('hex');
  assert.equal(upload.headers['X-BP-Authorization'],expected);
  const derived = createHmac('sha256',key).update('BP-HTTP/2 encryption').digest();
  const decipher = createDecipheriv('aes-256-gcm',derived,Buffer.from(iv,'hex'));
  decipher.setAuthTag(sealed.subarray(-16));
  assert.deepEqual(Buffer.concat([decipher.update(sealed.subarray(0,-16)),decipher.final()]),Buffer.concat(payload));
});

test('closing a rejected bulk upload releases its streams and advances the panel queue', async () => {
  const id = 'abcdef';
  const key = 'ab'.repeat(32);
  const transport = new PanelHttp({load: () => ({[id]: {address:'127.0.0.1',key}})});
  let uploadBody, receiptClosed = false;
  transport.fetch = async (_url, options) => {
    if (!options.body) return {ok:true,text:async () => 'a'.repeat(32)};
    uploadBody = options.body;
    return {status:409,body:{destroy:() => { receiptClosed = true; }}};
  };
  transport.request = async () => {
    assert(uploadBody.destroyed);
    assert(receiptClosed);
  };
  const upload = transport.uploadBulk(id, 'design', [Buffer.of(1)]);
  const next = transport.send(id, 'core/values/set', Buffer.of(1));
  await assert.rejects(upload, /HTTP 409/);
  await next;
  assert.equal(transport.state(id).queue, undefined);
});

test('a retry after an idle timeout starts a fresh upload and accepts the second receipt', async () => {
  const id = 'abcdef';
  const transport = new PanelHttp({load: () => ({[id]: {address:'127.0.0.1',key:'ab'.repeat(32)}})});
  const bodies = [], requests = [];
  let challenge = 0;
  transport.fetch = async (_url, options) => {
    if (!options.body) return {ok:true,text:async () => String(++challenge).repeat(32)};
    bodies.push(options.body);
    requests.push(options.headers);
    if (bodies.length === 1) return {status:408,text:async () => 'upload_idle_timeout'};
    assert(bodies[0].destroyed);
    return {status:202,json:async () => ({bytes:1,receiveMs:50,challenge:'3'.repeat(32)})};
  };
  assert.equal((await transport.uploadBulk(id, 'design', [Buffer.of(1)])).bytes,1);
  assert.equal(bodies.length,2);
  assert.notEqual(requests[0]['X-BP-Challenge'],requests[1]['X-BP-Challenge']);
  assert.notEqual(requests[0]['X-BP-IV'],requests[1]['X-BP-IV']);
  assert(bodies[1].destroyed);
});

test('an idle timeout is only retried once and the final panel reason is preserved', async () => {
  const id = 'abcdef';
  const transport = new PanelHttp({load: () => ({[id]: {address:'127.0.0.1',key:'ab'.repeat(32)}})});
  let uploads = 0;
  transport.fetch = async (_url, options) => {
    if (!options.body) return {ok:true,text:async () => 'a'.repeat(32)};
    if (++uploads === 1) return {status:408,text:async () => 'upload_idle_timeout'};
    return {status:422,text:async () => 'invalid_design_token'};
  };
  await assert.rejects(transport.uploadBulk(id, 'design', [Buffer.of(1)]), {
    code:'PANEL_INVALID_DESIGN_TOKEN',
    message:/HTTP 422.*ontwerpidentificatie/,
  });
  assert.equal(uploads,2);
});

test('a new authenticated boot identifier announces a quick restart even while the panel is online', async () => {
  const {PanelHttp,encode}=require('../lib/native/PanelHttp');
  const id='abcdef', key='ab'.repeat(32), received=[];
  const panel=new PanelHttp({load:()=>({[id]:{address:'127.0.0.1',key}}),receive:(...args)=>received.push(args)});
  function heartbeat(boot) {
    const challenge=panel.getChallenge(id).challenge;
    panel.event(id,encode(key,'event',id,challenge,'probe/availability',Buffer.from('online:'+boot)));
  }
  heartbeat('12345678');
  heartbeat('12345678');
  heartbeat('87654321');
  await Promise.resolve();
  assert.deepEqual(received.map(([,payload])=>payload.toString()),['online','online']);
  assert.equal(panel.status(id).bootNotifications,2);
});

test('Desktop display cache survives a controller restart and is scoped to the applied design', () => {
  const LiveValueCache=require('../../standalone-studio/vendor/studio/lib/native/LiveValueCache');
  let stored;
  const storage={load:()=>stored,save:value=>{stored=structuredClone(value);}};
  const cache=new LiveValueCache(storage);
  cache.remember('panel','12345678',11,'89 %');
  cache.flush();
  const restarted=new LiveValueCache(storage);
  assert.equal(restarted.get('panel','12345678',11),'89 %');
  assert.equal(restarted.get('panel','87654321',11),undefined);
  restarted.remember('panel','87654321',12,'70 %');
  restarted.flush();
  assert.equal(restarted.get('panel','12345678',11),undefined);
  assert.equal(restarted.get('panel','87654321',12),'70 %');
});

test('live hardware inventory retains the display readiness mask, slot count and firmware diagnostics',async()=>{
 const clients=[require('../lib/native/PanelClient'),require('../../standalone-studio/vendor/studio/lib/native/PanelClient')];
 for(const Client of clients){
  const client=new Client({});
  client.requestDiagnostics=async()=>({firmware:'0.3.236',cpu0Percent:8,hardware:{displaySpiKHz:10000,v1BarMask:2}});
  client.retryRequest=async(id,route,payload,reply,accept)=>{
   assert.equal(id,'abcdef');
   assert.equal(route,'core/hardware/get');
   assert.deepEqual(payload,Buffer.of(0));
   assert.equal(reply,'core/hardware/state');
   assert.equal(accept(Buffer.of(0,0,3,1,0,0)),false);
   const report=Buffer.of(1,3,3,1,0,0,0,4);
   assert.equal(accept(report),true);
   return report;
  };
  const report=await client.readInventory('abcdef');
  assert.equal(report.slotCount,6);
  assert.equal(report.initializedDisplays,3);
  assert.deepEqual(report.connectors,[{id:0,type:3},{id:1,type:1},{id:5,type:4}]);
  assert.equal(report.diagnostics.hardware.v1BarMask,2);
  assert.equal(report.diagnostics.cpu0Percent,8);
 }
});

test('Ethernet trial and confirmation use bounded owner payloads in both editions', async () => {
  const panel = 'abcdef', token = 0xffeeddcc;
  for (const Client of [require('../lib/native/PanelClient'),
    require('../../standalone-studio/vendor/studio/lib/native/PanelClient')]) {
    const commands = [];
    const client = new Client({publishBinary: async (route, payload) => commands.push([route, payload.toString('hex')])});
    for (const mode of [0, 1, 2, 3, 4]) await client.ethernetCommand(panel, 'ethernet-set', mode, token);
    await client.ethernetCommand(panel, 'ethernet-confirm', undefined, token);
    for (const mode of [-1, 5, '2', 2.5])
      assert.throws(() => client.ethernetCommand(panel, 'ethernet-set', mode, token));
    for (const invalid of [0, 0x100000000, '1'])
      assert.throws(() => client.ethernetCommand(panel, 'ethernet-confirm', undefined, invalid));
    assert.deepEqual(commands, [
      ...[0, 1, 2, 3, 4].map(mode => [`buttonplus/${panel}/core/ethernet/set`, 'ccddee' + 'ff0' + mode]),
      [`buttonplus/${panel}/core/ethernet/confirm`, 'ccddeeff'],
    ]);
  }
});

test('both transports deliver the new address only once and only from the paired panel', async () => {
  for (const Transport of [PanelHttp, desktop.PanelHttp]) {
    const id = 'abcdef', key = 'ab'.repeat(32), received = [];
    const transport = new Transport({load: () => ({[id]: {address: '192.168.1.12', key}}),
      receive: (topic, bytes) => received.push([topic, bytes.toString()])});
    transport.state(id).lastSeen = Date.now();
    const next = transport.getChallenge(id).challenge;
    const route = 'core/network/address', address = '192.168.1.13';
    const signed = encode(key, 'event', id, next, route, address);
    const wrongKey = encode('cd'.repeat(32), 'event', id, next, route, address);
    assert.throws(() => transport.event(id, wrongKey), /Invalid/);
    assert.notEqual(transport.event(id, signed).challenge, next);
    assert.equal(transport.event(id, signed).retry, true);
    await Promise.resolve();
    assert.deepEqual(received, [[`buttonplus/${id}/${route}`, address]]);
  }
});

test('both controllers count only acknowledged image bytes and exclude renewals',async()=>{
  for(const Client of [PanelHttp,desktop.PanelHttp]){
    const link=new Client({load:()=>({})}),id='abcdef',record={key:'12'.repeat(32),address:'127.0.0.1'};
    const state=link.state(id),nonce='ef'.repeat(16);
    state.remoteChallenge=nonce;
    const frame=Buffer.alloc(24,7);
    let receipt='00'.repeat(8);
    link.fetch=async()=>({ok:true,status:200,text:async()=>nonce+'.'+receipt});
    const send=bytes=>link.request(id,record,state,'core/media/frame',bytes);
    await assert.rejects(send(frame),/bevestiging/);
    assert.equal(link.status(id).imageBytes,undefined);
    state.remoteChallenge=nonce;
    receipt=frame.subarray(4,12).toString('hex');
    await send(frame);
    await send(frame.subarray(0,21));
    assert.equal(link.status(id).imageBytes,3);
    assert.equal(link.status(id).imageChunks,1);
  }
});

for (const root of ['..', '../../standalone-studio/vendor/studio']) {
  test(root + ' waits up to 40 seconds for both connections on pairing and retry', async t => {
    const {PanelHttp: Transport} = require(root + '/lib/native/PanelHttp');
    const pairing = require(root + '/lib/native/PanelPairing');
    const id = 'abcdef', panelAddress = '192.0.2.69';
    let elapsed = 0, token, callbackAt;
    t.mock.method(Date, 'now', () => 200000 + elapsed);
    t.mock.method(pairing, 'pairingIdentity', async () => ({id, state:'ready', firmware:'0.3.391'}));
    const offer = t.mock.method(pairing, 'provisionPairing', async (address, info, code, config) => {
      token = config.token;
    });
    const tr = new Transport({load:()=>({}), save() {}, receive() {}, address:'192.0.2.68', port:51997});
    tr.startActions = async () => { tr.actions = {port:51998, connected:()=>elapsed >= 26000}; };
    tr.linkReport = t.mock.fn(async () => 'unknown');
    t.mock.method(require('node:timers/promises'), 'setTimeout', async ms => {
      elapsed += ms;
      if (elapsed === callbackAt) {
        const nonce = tr.getChallenge(id).challenge;
        tr.event(id, encode(token,'event',id,nonce,'probe/availability','online:01234567'));
      }
    });
    await assert.rejects(tr.pair({panelAddress, code:'ABCDE'}), /BP-LINK .* unknown 01/);
    assert.equal(elapsed, 40000);
    assert.equal(tr.selected(id), false);
    callbackAt = elapsed + 39750; // Last polling interval before the retry deadline.
    await tr.pair({panelAddress, code:'@retry'});
    assert.equal(elapsed, callbackAt);
    assert.equal(tr.selected(id), true);
    assert.equal(offer.mock.callCount(), 1);
    assert.equal(tr.linkReport.mock.callCount(), 1);
  });

  test(root + ' resumes only confirmed pairings and verifies the direct port report', async t => {
    const {PanelHttp: Transport} = require(root + '/lib/native/PanelHttp');
    const pairing = require(root + '/lib/native/PanelPairing');
    const language = require(root + '/settings/studio-language');
    const id = 'abcdef', panelAddress = '192.168.1.69', next = 'ab'.repeat(16);
    const info = {id, state:'ready', mac:'12:34:56:ab:cd:ef', firmware:'0.3.390'};
    const identity = t.mock.method(pairing, 'pairingIdentity', async () => info);
    const provision = t.mock.method(pairing, 'provisionPairing', async () => {});
    const save = t.mock.fn();
    const tr = new Transport({load:()=>({}), save, address:'192.168.1.68', port:51997, receive() {}});
    tr.startActions = async () => { tr.actions = {port:51998, connected:()=>false}; };
    let clock = 0;
    t.mock.method(Date, 'now', () => 100000 + (clock += 23000));
    tr.fetch = async (url, options) => {
      if (url.endsWith('challenge')) return {ok:true,text:async()=>next};
      const {key} = tr.pending.get(id);
      const command = decode(key,'command',id,next,options.body);
      assert.equal(command.route,'core/link/check');
      const payload = next + '.023';
      const mac = require('node:crypto').createHmac('sha256',Buffer.from(key,'hex'))
        .update('BP-HTTP/2 link ' + id + payload).digest('hex');
      return {ok:true,text:async()=>payload+'.'+mac};
    };
    await assert.rejects(tr.pair({panelAddress,code:'ABCDE'}), /BP-LINK 192.168.1.68 0 51997 51998 023 00/);
    const {record} = tr.retries.get(panelAddress);
    assert.equal(save.mock.callCount(),0);
    assert.equal(tr.pending.size,0);
    await assert.rejects(tr.pair({panelAddress,code:'@retry',verify:()=>{throw Error('owner');}}), /owner/);
    tr.startActions = async () => { tr.actions.connected=()=>true; };
    Date.now.mock.restore();
    const reconnect = tr.pair({panelAddress,code:'@retry'});
    await new Promise(resolve => setImmediate(resolve));
    const nonce = tr.getChallenge(id).challenge;
    tr.event(id,encode(record.key,'event',id,nonce,'core/page/state',Buffer.from([1,1])));
    await reconnect;
    assert.equal(tr.records[id].key,record.key);
    assert.equal(identity.mock.callCount(),1);
    assert.equal(provision.mock.callCount(),1);
    assert.equal(tr.retries.size,0);
    await assert.rejects(tr.pair({panelAddress,code:'@retry'}),/CONFIG/);
    const issue=language.pairingIssue('[BP-LINK 192.168.1.68 8123 49880 49881 123 00]','nl');
    assert.match(issue.message,/8123 — open.*49880 — geweigerd.*49881 — time-out.*Docker/s);
    assert.equal(issue.retry,'Opnieuw verbinden');
    assert.equal(language.pairingIssue('invalid','en'),null);
  });
}
