'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');

const project = path.resolve(__dirname, '../..');
const homey = createRequire(path.join(project, 'homey-app/package.json'));
const library = homey('./settings/icon-library');
const {Resvg, initWasm} = homey('@resvg/resvg-wasm');
const sizes = [24, 50]; // BUTTON_ICON_SIZE and VIEW_LABELED_HEIGHT in firmware.
const icons = library.items.filter(icon => icon.minFirmware === 97);

async function generate() {
  const catalogPath = path.join(project, 'homey-app/lib/native/catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const previousCount = catalog.icons.indexOf('dimmer-down') + 1;
  const ids = icons.map(icon => icon.id);
  assert(previousCount > 0);
  assert(catalog.icons.slice(previousCount).every(id => ids.includes(id)),
    'Unexpected icon IDs after the dimmer catalogue.');
  assert(previousCount + ids.length <= 256, 'Panel icon IDs occupy one byte.');
  await initWasm(fs.readFileSync(homey.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  const masks = [];
  for (const icon of icons) {
    for (const size of sizes) {
      const svg = library.svg(icon.id, '#FFFFFF', size).replace(' viewBox=', ` height="${size}" viewBox=`);
      const renderer = new Resvg(svg, {});
      const image = renderer.render();
      try {
        assert.equal(image.width, size);
        assert.equal(image.height, size);
        const pixels = image.pixels;
        const alpha = Buffer.alloc(size * size);
        for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
        assert(alpha.some(value => value > 128), `Empty icon: ${icon.id}`);
        masks.push(alpha);
      } finally {
        image.free();
        renderer.free();
      }
    }
  }
  catalog.icons = [...catalog.icons.slice(0, previousCount), ...ids];
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
  fs.writeFileSync(path.join(project, 'native-v2/main/studio_interior_icon_ids.inc'),
    ids.map(id => `    "${id}",\n`).join(''));
  fs.writeFileSync(path.join(project, 'native-v2/assets/studio_interior_icons.a8'), Buffer.concat(masks));
}

generate().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
