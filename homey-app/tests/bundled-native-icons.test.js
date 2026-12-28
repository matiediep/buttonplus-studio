'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const {test} = require('node:test');

for (const edition of ['homey-app', 'standalone-studio/vendor/studio']) {
  test(`${edition} compiles saved icon references without imported artwork`, async () => {
    const base = path.resolve(__dirname, '../..', edition);
    const bundled = require(path.join(base, 'settings/bundled-icons'));
    const library = require(path.join(base, 'settings/icon-library'));
    const {icons: catalog} = require(path.join(base, 'lib/native/catalog.json'));
    const {compileDesign} = require(path.join(base, 'lib/native/CompileDesign'));
    const {encodeIcon, entry, StudioIcons} = require(path.join(base, 'lib/StudioIcons'));

    assert(bundled.some(icon => icon.id === 'duotone-energy'));
    const originalIcons = bundled.map(icon => entry(icon.name, icon.svg));
    library.setCustom(originalIcons);
    assert(!library.all().some(icon => originalIcons.some(original => original.id === icon.id)));
    library.setCustom([]);

    for (const [index, icon] of bundled.entries()) {
      assert.equal(originalIcons[index].id, icon.legacyId);
      assert.equal(library.get(icon.legacyId), library.get(icon.id));
      assert.equal(catalog.includes(icon.id), !icon.svgOnly);
    }

    const icon = library.get('duotone-energy');
    function design(...icons) {
      return {
        version: 1,
        screens: [{id: 'screen', name: 'Screen', elements: icons.map((icon, index) =>
          ({type: 'icon', icon, x: index * 10 + 1, y: 1, width: index ? 28 : 7}))}],
        modules: [],
        panels: [{id: 'panel', name: 'Panel', count: 0, pages: [
          {id: 'page', name: 'Page', screen: 'screen', modules: [], enabled: true},
        ]}],
      };
    }
    const compile = (id, build) => compileDesign(design(id), 'panel', {
      info: {firmware: '0.3.' + build, connectors: [{id: 0, type: 2}]},
    });
    const modern = await compile(icon.legacyId, icon.minFirmware);
    assert.deepEqual(modern.wire, (await compile(icon.id, icon.minFirmware)).wire);
    assert.deepEqual(modern.customIconIds, []);

    const older = await compile(icon.id, icon.minFirmware - 1);
    assert.deepEqual(older.customIconIds, [icon.legacyId]);
    assert(older.wire.includes(encodeIcon({id: icon.legacyId, name: icon.name, svg: icon.svg})));

    const vectorIcons = bundled.filter(icon => icon.svgOnly);
    assert.deepEqual([...new Set(vectorIcons.map(icon => icon.category))], ['Volle kleur', 'Afvalbeheer', 'Wit met accent', 'Media', 'Auto’s', 'Scènes en routines', 'Klimaat', 'Stroom', 'Navigatie', 'Deuren en ramen']);
    assert.equal(vectorIcons.length, 60);
    const gates = vectorIcons.filter(icon => icon.id.startsWith('driveway-gate-'));
    assert.equal(new Set(gates.map(icon => icon.legacyId)).size, 4);
    for (const state of ['open', 'closed']) {
      const id = 'driveway-gate-' + state;
      assert.equal(library.get(id).category, 'Deuren en ramen');
      assert.equal(library.svg(id, '#abcdef'), library.svg(id));
      assert(library.svg(id + '-white').includes('#ffffff'));
      assert(library.svg(id + '-white', '#abcdef').includes('#abcdef'));
    }
    const audio = vectorIcons.filter(icon => icon.category === 'Media');
    assert.deepEqual(audio.map(icon => icon.id), ['audio-mute', 'audio-unmute', 'audio-shuffle-on', 'audio-shuffle-off']);
    assert.equal(new Set(audio.map(icon => icon.svg)).size, 4);
    assert.equal(library.get('mute').name, 'Geluid uit');
    const cars = vectorIcons.filter(icon => icon.category === 'Auto’s');
    assert.equal(cars.length, 12);
    assert.equal(new Set(cars.map(icon => icon.legacyId)).size, cars.length);
    assert(cars.every(icon => library.get(icon.id).svg === icon.svg));
    assert(vectorIcons.every(icon => library.categories.includes(icon.category)));
    assert.equal(vectorIcons.filter(icon => library.isMulticolor(icon.id)).length, 45);
    assert(vectorIcons.every(icon => library.svg(icon.id, '#000000', 22).includes('width="22" height="22"')));

    const manager = Object.create(StudioIcons.prototype);
    manager.list = () => [];
    assert.equal(manager.combined(vectorIcons.map(icon => ({name: icon.name, svg: icon.svg}))).added, 0);
    for (const vector of vectorIcons) {
      const current = await compileDesign(design(vector.id, vector.legacyId), 'panel', {
        info: {firmware: '0.3.213', connectors: [{id: 0, type: 2}]},
      });
      const asset = encodeIcon({id: vector.legacyId, name: vector.name, svg: vector.svg});
      assert.deepEqual(current.customIconIds, [vector.legacyId]);
      const firstAsset = current.wire.indexOf(asset);
      assert(firstAsset >= 0);
      assert.equal(current.wire.indexOf(asset, firstAsset + asset.length), -1);
    }
    await assert.rejects(compile(vectorIcons[0].id, 124), /0\.3\.125/);
  });
}
