'use strict';

const assert = require('node:assert/strict');
const {createCipheriv, createHmac, randomBytes} = require('node:crypto');
const {once} = require('node:events');
const {setTimeout: delay} = require('node:timers/promises');
const test = require('node:test');
const WebSocket = require('ws');

const id = 'abcdef';
const secret = 'ab'.repeat(32);
const address = '127.0.0.1';

function proof(key, type, frame = Buffer.alloc(0)) {
  return Buffer.concat([Buffer.of(type), createHmac('sha256', key).update(Buffer.of(type)).update(frame).digest()]);
}

function frame(key, input) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', proof(key, 4).subarray(1), iv);
  const header = Buffer.of(4);
  cipher.setAAD(header);
  return Buffer.concat([header, iv, cipher.update(input), cipher.final(), cipher.getAuthTag()]);
}

async function connect(port, key = secret) {
  const peer = new WebSocket(`ws://${address}:${port}/buttonplus/actions/v1/${id}`);
  const [challenge] = await once(peer, 'message');
  assert.equal(challenge.length, 17);
  assert.equal(challenge[0], 1);
  const session = createHmac('sha256', Buffer.from(key, 'hex'))
    .update('BP-ACTIONS/1 ' + id).update(challenge.subarray(1)).digest();
  return {peer, session};
}

async function authenticate(peer, session) {
  const ready = once(peer, 'message');
  peer.send(proof(session, 2));
  assert.deepEqual((await ready)[0], proof(session, 3));
}

async function send(peer, packet, session) {
  const acknowledgement = once(peer, 'message');
  peer.send(packet);
  assert.deepEqual((await acknowledgement)[0], proof(session, 5, packet));
}

for (const [environment, prefix] of [
  ['Homey', '../lib/native/'],
  ['Desktop', '../../standalone-studio/vendor/studio/lib/native/'],
]) {
  test(`${environment} re-acknowledges authenticated retries and reconnects without dispatching twice`,
    {timeout: 5000}, async t => {
      const {PanelActions, decodeInput} = require(prefix + 'PanelActions');
      const {PanelHttp, encode} = require(prefix + 'PanelHttp');
      const requireSourceAddress = environment === 'Homey';
      const received = [];
      const record = {address: '127.0.0.2', key: secret, actionPort: 49881};
      const transport = new PanelHttp({address, load: () => ({[id]: record}), receive: (...args) => received.push(args)});
      const server = new PanelActions({
        address, port: 0, requireSourceAddress, pairing: panel => transport.pairing(panel),
        receive: (...args) => transport.acceptAction(...args),
        observe: error => assert.fail(error),
      });
      let acknowledgementsDropped = 0;
      const accept = server.accept.bind(server);
      server.accept = (panel, key, peer, remoteAddress) => {
        const send = peer.send.bind(peer);
        peer.send = (message, ...args) => {
          if (message[0] === 5 && !acknowledgementsDropped) {
            acknowledgementsDropped++;
            return;
          }
          return send(message, ...args);
        };
        return accept(panel, key, peer, remoteAddress);
      };
      await server.start();
      t.after(() => server.close());
      const port = server.server.address().port;

      if (requireSourceAddress) {
        const unexpectedIp = new WebSocket(`ws://${address}:${port}/buttonplus/actions/v1/${id}`,
          {headers: {'X-Forwarded-For': record.address}});
        unexpectedIp.on('open', () => assert.fail('Unexpected TCP source received an upgrade'));
        await assert.rejects(once(unexpectedIp, 'close'), /socket hang up/);
        record.address = address;
      }

      const wrong = await connect(port, 'ff'.repeat(32));
      const rejected = once(wrong.peer, 'close');
      wrong.peer.send(proof(wrong.session, 2));
      await rejected;
      assert.equal(server.connected(id, secret), false);

      let {peer, session} = await connect(port);
      await authenticate(peer, session);
      assert.equal(server.connected(id, secret), true);
      const input = Buffer.of(1, 1, 2, 11, 0, 0, 0, 1, 0, 0, 0);
      const first = frame(session, input);
      peer.send(first);
      await delay(350);
      assert.equal(acknowledgementsDropped, 1);
      assert.equal(transport.status(id).buttonClicks, 1);
      await send(peer, first, session);

      const closed = once(peer, 'close');
      peer.close();
      await closed;
      ({peer, session} = await connect(port));
      await authenticate(peer, session);
      await send(peer, frame(session, input), session);
      assert.equal(transport.status(id).buttonClicks, 1);
      assert.deepEqual(received, [[`buttonplus/${id}/core/button/input`, input, false]]);

      const challenge = transport.getChallenge(id).challenge;
      assert.throws(() => transport.event(id, encode(secret, 'event', id, challenge, 'core/button/input', input)),
        /Invalid Button\+ HTTP event/);
      transport.event(id, encode(secret, 'event', id, challenge, 'core/values/ack', Buffer.of(1, 0)));
      assert.equal(transport.status(id).valueAcknowledgements, 1);

      const wide = Buffer.of(2, 3, 19, 11, 0, 0, 0, 2, 0, 0, 0, 3, 1);
      assert.deepEqual(decodeInput(wide), {page:2,button:3,code:19,context:387});
      const invalid = Buffer.from(wide);
      invalid[1] |= 0x10;
      assert.equal(decodeInput(invalid), null);
      await send(peer, frame(session, wide), session);
      await send(peer, frame(session, wide), session);
      assert.deepEqual(received.at(-1), [`buttonplus/${id}/core/button/input`, wide, false]);
      assert.equal(received.filter(([topic])=>topic.endsWith("/core/button/input")).length, 2);

      // A retry preserves the sequence and the origin even when page and context use high bits.
      const last=Buffer.concat([wide,Buffer.of(0)]);
      last[0]=64;
      last[7]=3;
      assert.deepEqual(decodeInput(last),{page:64,button:3,code:19,context:387});
      await send(peer,frame(session,last),session);
      assert.deepEqual(received.at(-1),[`buttonplus/${id}/core/button/input`,last,false]);
      const alternate=Buffer.concat([input,Buffer.of(99)]);
      alternate[0]=33;
      assert.equal(decodeInput(alternate).context,99);
      alternate[0]=65;
      assert.equal(decodeInput(alternate),null);
      const next = Buffer.from(input);
      next[7]=4;
      const modified = frame(session, next);
      modified[13] ^= 1;
      const tampered = once(peer, 'close');
      peer.send(modified);
      await tampered;
      assert.equal(transport.status(id).buttonClicks, 1);

      ({peer, session} = await connect(port));
      await authenticate(peer, session);
      await send(peer, frame(session, next), session);
      assert.equal(transport.status(id).buttonClicks, 2);

      if (requireSourceAddress) {
        record.address = '127.0.0.2';
        assert.equal(server.connected(id, secret), false);
        const stale = once(peer, 'close');
        const afterAddressChange = Buffer.from(next);
        afterAddressChange[7]++;
        peer.send(frame(session, afterAddressChange));
        await stale;
        assert.equal(transport.status(id).buttonClicks, 2);
      }
    });
}
