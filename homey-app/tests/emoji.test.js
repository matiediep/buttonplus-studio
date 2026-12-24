'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {setTimeout: wait} = require('node:timers/promises');

for (const base of ['../lib/native', '../../standalone-studio/vendor/studio/lib/native']) {
  test(base + ' serves one offline tile per authenticated request', async () => {
    const {PanelHttp, encode} = require(base + '/PanelHttp');
    const {emojiReply} = require(base + '/EmojiTile');
    const atlas = readFileSync(join(__dirname, base, 'emoji-v1.bin'));
    const id = 'abcdef', key = '12'.repeat(32);
    const link = new PanelHttp({load: () => ({[id]: {address:'192.168.1.30', key}}), receive() {}});
    link.state(id).lastSeen = Date.now();
    const sent = [];
    link.request = async (target, record, state, route, bytes) => sent.push({target, route, bytes});
    const header = Buffer.alloc(15);
    header.writeUInt32LE(99);
    header[4] = header[12] = 1;
    const event = () => link.event(id, encode(key,'event',id,link.getChallenge(id).challenge,'core/emoji/get',header));
    for (const tile of [1, 3963]) {
      header.writeUInt16LE(tile,13);
      event();
      event();
      for (let i=0; i<100 && link.emojiPending.size; i++) await wait(5);
      assert.deepEqual(sent.splice(0), [{target:id,route:'core/emoji/set',
        bytes:Buffer.concat([header,atlas.subarray(64745+(tile-1)*560,64745+tile*560)])}]);
    }
    assert.equal(await emojiReply(header.subarray(1)),null);
    for (const tile of [0,3964]) {
      header.writeUInt16LE(tile,13);
      assert.equal(await emojiReply(header),null);
    }
    header.writeUInt16LE(1,13);
    header[12] = 2;
    assert.equal(await emojiReply(header),null);
    header[12] = 1;
    event();
    delete link.records[id];
    await wait(20);
    assert.deepEqual(sent,[]);
  });
}
