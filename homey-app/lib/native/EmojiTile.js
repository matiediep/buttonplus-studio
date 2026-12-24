'use strict';

const {open} = require('node:fs/promises');
const {join} = require('node:path');

// Read one immutable tile. Never resolve a path or allocate a size supplied by a panel.
async function emojiReply(header) {
  if (header.length !== 15 || !header.readUInt32LE(0) || header[12] !== 1) return null;
  const id = header.readUInt16LE(13);
  if (!id || id > 3963) return null;
  const file = await open(join(__dirname, 'emoji-v1.bin'), 'r');
  try {
    const bytes = Buffer.alloc(575);
    header.copy(bytes);
    const {bytesRead} = await file.read(bytes, 15, 560, 64745 + (id - 1) * 560);
    return bytesRead === 560 ? bytes : null;
  } finally {
    await file.close();
  }
}

module.exports = {emojiReply};
