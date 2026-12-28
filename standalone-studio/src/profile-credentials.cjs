'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createCipheriv, createDecipheriv, randomBytes} = require('node:crypto');

const version = 1;
const algorithm = 'aes-256-gcm';
const nonceBytes = 12;
const tagBytes = 16;

/** Splits broker metadata from login details, keyed by the existing broker ID. */
function separateBrokers(brokers) {
  const credentials = Object.create(null);
  const metadata = brokers?.map(({brokerid, username, password, ...broker}) => {
    credentials[brokerid] = {username, password};
    return {brokerid, ...broker};
  });
  return {metadata, credentials};
}

/** Restores broker login details to the matching metadata records. */
function restoreBrokers(brokers, credentials) {
  return brokers?.map(broker => ({
    ...broker,
    ...(Object.hasOwn(credentials, broker.brokerid) ? credentials[broker.brokerid] : {}),
  }));
}

/** Binds encrypted credentials to the saved endpoints and broker identities. */
function credentialContext({homeyConnection, brokers, previous}) {
  const {transport, address, url, controllerId} = homeyConnection ?? {};
  const destinations = items => items?.map(({brokerid, url, port}) => [brokerid, url, port]);
  return Buffer.from(JSON.stringify([
    version, [transport, address, url, controllerId, ...(homeyConnection?.homeyId?[homeyConnection.homeyId]:[])], destinations(brokers), destinations(previous?.brokers),
  ]));
}

/** Protects Desktop profile credentials with a platform-wrapped key. */
class ProfileCredentials {
  #key;
  #wrappedKey;

  /** Holds the profile key in the main process for synchronous profile commits. */
  constructor(key, wrappedKey) {
    this.#key = key;
    this.#wrappedKey = wrappedKey;
  }

  /** Encodes the current and pre-import credentials without changing active data. */
  seal(profile) {
    const {credential, homeyConnection, brokers, previous, ...metadata} = profile;
    const {token, ...homeyMetadata} = homeyConnection ?? {};
    const active = separateBrokers(brokers);
    const earlier = separateBrokers(previous?.brokers);
    const credentials = {credential, homeyToken:token, brokers:active.credentials, previousBrokers:earlier.credentials};
    const stored = {
      ...metadata,
      ...(homeyConnection && {homeyConnection:homeyMetadata}),
      brokers:active.metadata,
      ...(previous && {previous:{...previous, brokers:earlier.metadata}}),
    };
    const nonce = randomBytes(nonceBytes);
    const cipher = createCipheriv(algorithm, this.#key, nonce);
    cipher.setAAD(credentialContext(stored));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final()]);
    return {
      ...stored,
      protectedCredentials:{
        version,
        key:this.#wrappedKey,
        value:Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64'),
      },
    };
  }

  /** Reads a protected profile, validating its credential envelope before use. */
  unseal(profile) {
    const {protectedCredentials, ...metadata} = profile;
    const bytes = Buffer.from(protectedCredentials.value, 'base64');
    const decipher = createDecipheriv(algorithm, this.#key, bytes.subarray(0, nonceBytes));
    decipher.setAAD(credentialContext(metadata));
    decipher.setAuthTag(bytes.subarray(nonceBytes, nonceBytes + tagBytes));
    const credentials = JSON.parse(Buffer.concat([
      decipher.update(bytes.subarray(nonceBytes + tagBytes)), decipher.final(),
    ]).toString('utf8'));
    return {
      ...metadata,
      credential:credentials.credential,
      ...(metadata.homeyConnection && {homeyConnection:{
        ...metadata.homeyConnection, ...(credentials.homeyToken !== undefined && {token:credentials.homeyToken}),
      }}),
      brokers:restoreBrokers(metadata.brokers, credentials.brokers),
      ...(metadata.previous && {previous:{
        ...metadata.previous, brokers:restoreBrokers(metadata.previous.brokers, credentials.previousBrokers),
      }}),
    };
  }
}

/** Opens the native profile with the operating-system secret provider, without changing its files. */
async function openDesktopProfile(directory, secrets) {
  const file = path.join(directory, 'studio.json');
  let encoded;
  try {
    if (fs.existsSync(file)) encoded = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('The saved Studio Desktop profile could not be read.');
  }
  try {
    if (encoded && Object.hasOwn(encoded, 'protectedCredentials')) {
      const envelope = encoded.protectedCredentials;
      if (envelope?.version !== version || typeof envelope.key !== 'string')
        throw new Error('Unsupported credential envelope.');
      const key = Buffer.from(await secrets.decrypt(envelope.key), 'base64');
      const credentials = new ProfileCredentials(key, envelope.key);
      return {data:credentials.unseal(encoded), credentials};
    }
    const key = randomBytes(32);
    const wrappedKey = await secrets.encrypt(key.toString('base64'));
    if (!wrappedKey) throw new Error('Encryption unavailable.');
    return {data:encoded, credentials:new ProfileCredentials(key, wrappedKey)};
  } catch {
    throw new Error('Secure storage for Studio Desktop credentials is unavailable. Unlock the operating system credential store and reopen Studio.');
  }
}

module.exports = {openDesktopProfile};
