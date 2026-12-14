'use strict';

const {createCipheriv, createECDH, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual} = require('node:crypto');
const {p256} = require('@noble/curves/nist.js');

const DOMAIN = 'buttonplus-pair/v2/';
const M = p256.Point.fromHex('02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f');
const N = p256.Point.fromHex('03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49');

function confirmationKeys(studioIdentity, panelIdentity, client, panel, shared, password) {
  const transcript = createHash('sha256');
  for (const field of [studioIdentity, panelIdentity, client, panel, shared, password]) {
    const length = Buffer.alloc(8);
    length.writeBigUInt64LE(BigInt(field.length));
    transcript.update(length).update(field);
  }
  const keys = transcript.digest();
  try {
    return {
      encryption: Buffer.from(keys.subarray(0, 16)),
      confirmation: Buffer.from(hkdfSync('sha256', keys.subarray(16), Buffer.alloc(0), 'ConfirmationKeys', 32)),
    };
  } finally { keys.fill(0); }
}

function encryptShortPairing(panel, code, configuration) {
  const identity = Buffer.from(DOMAIN + panel.id + '/' + panel.challenge);
  const order = p256.Point.CURVE().n;
  const digest = createHash('sha256').update(identity).update('/').update(code).digest();
  const scalar = BigInt('0x' + digest.toString('hex')) % order || 1n;
  digest.fill(0);

  // Generate xG in OpenSSL to avoid retaining a JavaScript precomputation table.
  const ephemeral = createECDH('prime256v1');
  const basePoint = p256.Point.fromBytes(ephemeral.generateKeys());
  const secret = ephemeral.getPrivateKey();
  const privateScalar = BigInt('0x' + secret.toString('hex'));
  secret.fill(0);
  const client = basePoint.add(M.multiply(scalar)).toBytes(false);
  const peer = Buffer.from(panel.spake2, 'hex');
  const shared = p256.Point.fromBytes(peer).subtract(N.multiply(scalar)).multiply(privateScalar).toBytes(false);
  const password = Buffer.from(scalar.toString(16).padStart(64, '0'), 'hex');
  try {
    const {encryption, confirmation} = confirmationKeys(Buffer.from('studio'), identity, client, peer, shared, password);
    try {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-128-gcm', encryption, iv);
      cipher.setAAD(identity);
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(configuration)), cipher.final()]);
      const clientMac = createHmac('sha256', confirmation.subarray(0, 16)).update(peer).digest();
      const panelMac = createHmac('sha256', confirmation.subarray(16)).update(client).digest();
      return {
        body: Buffer.concat([client, clientMac, iv, encrypted, cipher.getAuthTag()]),
        confirm(value) {
          return /^[a-f0-9]{64}$/.test(value) && timingSafeEqual(panelMac, Buffer.from(value, 'hex'));
        },
      };
    } finally {
      encryption.fill(0);
      confirmation.fill(0);
    }
  } finally {
    shared.fill(0);
    password.fill(0);
  }
}

module.exports = {encryptShortPairing, confirmationKeys};
