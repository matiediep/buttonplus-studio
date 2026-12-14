'use strict';

const {createHash} = require('node:crypto');

function prepareDesign(wire, previous, activeToken) {
  const reuse = previous?.token === activeToken && /^[a-f0-9]{8}$/.test(activeToken || '') &&
    previous.sections && activeToken !== '00000000';
  const sections = {};
  const parts = [];
  for (let offset = 1; offset < wire.length;) {
    const header = wire.subarray(offset, offset+7);
    const bytes = header.readUInt32LE(3);
    const next = offset + 7 + bytes;
    const record = wire.subarray(offset,next);
    const key = header.subarray(0,3).toString('hex');
    const hash = createHash('sha256').update(record).digest('hex');
    sections[key] = hash;
    if (reuse && previous.sections[key] === hash) {
      const reference = Buffer.alloc(7);
      header.copy(reference,0,0,3);
      parts.push(reference);
    } else parts.push(record);
    offset = next;
  }
  if (!reuse) return {sections,payload:wire};
  const delta = Buffer.concat([Buffer.from([2]),Buffer.from(activeToken,'hex'),...parts]);
  return {sections,payload:delta.length < wire.length ? delta : wire};
}

module.exports = {prepareDesign};
