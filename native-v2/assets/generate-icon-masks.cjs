// Regenerate the embedded inputs with Node.js and ImageMagick 7.
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const icons = require('../../homey-app/settings/icon-library');

function makeMask(icon, size) {
  // Render the same 24-unit path, fill and stroke as Studio's SVG generator.
  if (!/^[MLCZ0-9., +\s-]+$/.test(icon.path)) throw new Error(`Unexpected path: ${icon.id}`);
  const scale = size * 4 / 24;
  const alpha = execFileSync('magick', [
    '-size', `${size * 4}x${size * 4}`, 'xc:none',
    '-fill', icon.solid ? 'white' : 'none', '-stroke', icon.solid ? 'none' : 'white',
    '-strokewidth', '1.8', '-draw',
    `stroke-linecap round stroke-linejoin round scale ${scale},${scale} path '${icon.path}'`,
    '-alpha', 'extract', '-filter', 'box', '-resize', `${size}x${size}!`, '-depth', '8', 'gray:-',
  ]);
  if (alpha.length !== size * size || !alpha.includes(0) || !alpha.some(value => value >= 128)) {
    throw new Error(`Invalid alpha mask: ${icon.id} at ${size}px`);
  }
  return alpha;
}

const monochrome = icons.items.filter(icon => !icon.artwork && !['sync','brightness-up','dimmer-down'].includes(icon.id));
const ids = monochrome.map(icon => icon.id);
if (new Set(ids).size !== ids.length) throw new Error('Duplicate Studio icon ID');
const masks = monochrome.flatMap(icon => [makeMask(icon, 24), makeMask(icon, 40)]);
writeFileSync(join(__dirname, 'studio_icons.a8'), Buffer.concat(masks));
writeFileSync(join(__dirname, '../main/studio_icon_ids.inc'),
  '/* Generated from Studio by assets/generate-icon-masks.cjs. */\n' +
  ids.map(id => `    ${JSON.stringify(id)},\n`).join(''));

writeFileSync(join(__dirname, 'studio_sync.a8'), Buffer.concat([24, 40].map(size => makeMask(icons.get('sync'), size))));

writeFileSync(join(__dirname, 'studio_dimmer.a8'), Buffer.concat(
  ['brightness-up', 'dimmer-down'].flatMap(id => [24, 40].map(size => makeMask(icons.get(id), size)))));
