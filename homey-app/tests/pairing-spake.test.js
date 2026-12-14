'use strict';

const {createDecipheriv, createHash, createHmac, timingSafeEqual} = require('node:crypto');
const assert = require('node:assert/strict');
const test = require('node:test');
const {p256} = require('@noble/curves/nist.js');
const {confirmationKeys, encryptShortPairing} = require('../lib/native/PairingSpake');

test('SPAKE2 key schedule matches RFC 9382 Appendix B', () => {
  const input = [
    '04a65b367a3f613cf9f0654b1b28a1e3a8a40387956c8ba6063e8658563890f46ca1ef6a676598889fc28de2950ab8120b79a5ef1ea4c9f44bc98f585634b46d66',
    '04589f13218822710d98d8b2123a079041052d9941b9cf88c6617ddb2fcc0494662eea8ba6b64692dc318250030c6af045cb738bc81ba35b043c3dcb46adf6f58d',
    '041a3c03d51b452537ca2a1fea6110353c6d5ed483c4f0f86f4492ca3f378d40a994b4477f93c64d928edbbcd3e85a7c709b7ea73ee97986ce3d1438e135543772',
    '7bf46c454b4c1b25799527d896508afd5fc62ef4ec59db1efb49113063d70cca',
  ].map(value => Buffer.from(value, 'hex'));
  const keys = confirmationKeys(Buffer.alloc(0), Buffer.alloc(0), ...input);
  assert.equal(keys.encryption.toString('hex'), 'fc6374762ba5cf11f4b2caa08b2cd1b9');
  assert.equal(keys.confirmation.toString('hex'), '5dbd2f477166b7fb6d61febbd77a5563' + '7689b4654407a5faeffdc8f18359d8a3');
});

test('one-time code authenticates both roles and protects the pairing configuration', () => {
  const panel = {id: 'a1b2c3', challenge: '12'.repeat(16)};
  const identity = Buffer.from('buttonplus-pair/v2/' + panel.id + '/' + panel.challenge);
  const code = '7K3PX';
  const scalar = BigInt('0x' + createHash('sha256').update(identity).update('/' + code).digest('hex')) % p256.Point.CURVE().n;
  const M = p256.Point.fromHex('02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f');
  const N = p256.Point.fromHex('03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49');
  const privateScalar = 1337n;
  const publicShare = Buffer.from(p256.Point.BASE.multiply(privateScalar).add(N.multiply(scalar)).toBytes(false));
  panel.spake2 = publicShare.toString('hex');
  const configuration = {token: 'aa'.repeat(32)};
  const pairing = encryptShortPairing(panel, code, configuration);

  function replyFor(body) {
    const client = body.subarray(0, 65);
    const shared = p256.Point.fromBytes(client).subtract(M.multiply(scalar)).multiply(privateScalar).toBytes(false);
    const password = Buffer.from(scalar.toString(16).padStart(64, '0'), 'hex');
    const keys = confirmationKeys(Buffer.from('studio'), identity, client, publicShare, shared, password);
    const proof = createHmac('sha256', keys.confirmation.subarray(0, 16)).update(publicShare).digest();
    assert(timingSafeEqual(proof, body.subarray(65, 97)), 'Invalid client proof');
    const decipher = createDecipheriv('aes-128-gcm', keys.encryption, body.subarray(97, 109));
    decipher.setAAD(identity);
    decipher.setAuthTag(body.subarray(-16));
    const plain = Buffer.concat([decipher.update(body.subarray(109, -16)), decipher.final()]);
    assert.deepEqual(JSON.parse(plain), configuration);
    return createHmac('sha256', keys.confirmation.subarray(16)).update(client).digest('hex');
  }

  assert(pairing.confirm(replyFor(pairing.body)));
  assert(!pairing.confirm('00'.repeat(32)));
  assert.throws(() => replyFor(encryptShortPairing(panel, '8K3PX', configuration).body), /Invalid client proof/);
  assert.throws(() => replyFor(encryptShortPairing({...panel, challenge: '34'.repeat(16)}, code, configuration).body), /Invalid client proof/);
  assert.throws(() => encryptShortPairing({...panel, spake2: '04' + '00'.repeat(64)}, code, configuration));
});
