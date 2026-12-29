'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { parse } = require('acorn');

const root = path.resolve(__dirname, '../..');
const assistant = path.join(root, 'home-assistant-studio');
const languages = ['en', 'fr', 'de', 'es'];
const editions = [
  ['Homey', path.join(root, 'homey-app/settings')],
  ['Desktop + Home Assistant', path.join(root, 'standalone-studio/vendor/studio/settings')],
];

// Valid shared phrases and names in these specific catalogues.
const identical = new Set([
  'Via Home Assistant', 'Homey Flow', 'Home Assistant URL', 'Panel offline',
  'Homey Flow starten', 'Live testen', 'Button+ Studio Desktop verbinden', 'Update starten…',
]);

/** Flag multiword Dutch and English fallback text in German and Spanish. */
function checkFallback(source, translation, language) {
  if (/\p{L}{2,} .*\p{L}{2,}/u.test(source) && !identical.has(source)) {
    assert.notEqual(translation, source, language + ' · ' + source);
  }
}

/** Translated text must preserve every value supplied by the editor. */
function checkText(source, translation, language) {
  const tokens = text => [...new Set(text.match(/⟦\d+⟧/gu))].sort();
  const context = language + ' · ' + source;
  assert.ok(typeof translation === 'string' && translation.trim(), context);
  assert.deepEqual(tokens(translation), tokens(source), context);
}

// Product names, credits, data formats and examples shown verbatim across languages.
const fixedLabels = new Set([
  'Big-endian', 'Little-endian', 'PNG / JPG', 'Firmware', 'MQTT', 'WIZnet W5500', 'Sonos',
  'Button+', 'Studio', 'Philips Hue', 'Claude Desktop', 'DWD Open Data', 'Homey App Store', 'Open-Meteo · Buienradar GPS',
  'home/weather/image', 'studio/demo/lamp/set', 'studio/demo/lamp/state', 'studio/demo/temperature',
  'time.cloudflare.com', 'buttonplus-studio://…', 'info@tielemanbeheer.nl',
  'Alex', 'Arnoud Ringoir', 'Jasper', 'Mathijs Tieleman', 'Raimond Kollman', 'Remy', 'Timo',
]);

/** Catch untranslated inline HTML, including placeholders and accessible names. */
function checkMarkup(markup, location) {
  const pattern = />([^<>\n]+)<|(?:title|placeholder|aria-label)="([^"]+)"/gu;
  for (const match of markup.matchAll(pattern)) {
    const label = (match[1] || match[2]).trim();
    if (/\p{L}{3}/u.test(label) && !/[{}]/u.test(label)) {
      assert.ok(fixedLabels.has(label), location + ' · ' + label);
    }
  }
}

/** Check the literal branches of text calls, including errors and translated form fields. */
function checkSource(filename, source, known) {
  const inspectMarkup = !/^(?:quick-start|.*locales|.*documentation)\.js$/u.test(path.basename(filename));
  const tree = parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const first = new Set(['studioT', 'studioError', 'pageTemplateField', 'showError', 'Error']);
  const second = new Set(['panelFormError', 'controllerConnectionButton', 'homeAssistantAddressField']);
  if (filename.endsWith('panel-hardware-ui.js')) first.add('pair');
  const technical = new Set(['PowerWizard', 'CPU 0 / CPU 1']);
  // weatherPlaceFailure replaces these internal signals with localized feedback.
  if (filename.endsWith('weather-templates-ui.js')) {
    technical.add('Weather request cancelled.');
    technical.add('Open-Meteo request timed out.');
  }
  /** Follow conditional choices without treating user-supplied values as UI text. */
  function check(node) {
    if (!node) return;
    if (node.type === 'ConditionalExpression') {
      check(node.consequent);
      check(node.alternate);
      return;
    }
    const value = node.type === 'TemplateLiteral' && !node.expressions.length
      ? node.quasis[0].value.cooked : node.value;
    if (typeof value === 'string' && value.trim() && !technical.has(value)) {
      assert.ok(known.has(value), filename + ':' + node.loc.start.line + ' · ' + value);
    }
  }
  /** Inspect syntax only, without executing any editor startup code. */
  function visit(node) {
    if (!node || !node.type) return;
    const markup = node.type === 'TemplateElement' ? node.value.raw : node.value;
    if (typeof markup === 'string' && inspectMarkup) {
      checkMarkup(markup, filename + ':' + node.loc.start.line);
    }
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const { name, object, property } = node.callee;
      if (first.has(name) || (object?.name === 'StudioLanguage' && ['text', 'message'].includes(property.name))) {
        check(node.arguments[0]);
      }
      if (second.has(name)) check(node.arguments[1]);
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child?.type) visit(child);
    }
  }
  visit(tree);
}

/** Include the two sidebar extensions and the native browser adapter from stage.cjs. */
function editorFiles(directory, desktop) {
  const files = fs.readdirSync(directory).filter(name => name.endsWith('.js') && name !== 'firmware-backup-integrity.js').map(name => path.join(directory, name));
  if (desktop) {
    files.push(path.join(assistant, 'buttonplus_studio/ha-editor.js'));
    for (const name of fs.readdirSync(path.join(assistant, 'native/frontend'))) {
      if (name.endsWith('.js')) files.push(path.join(assistant, 'native/frontend', name));
    }
  }
  return files;
}

for (const [edition, directory] of editions) {
  const desktop = fs.existsSync(path.join(directory, 'desktop-locales.js'));
  const messages = require(path.join(directory, 'studio-locales.js'));
  const extra = desktop ? require(path.join(directory, 'desktop-locales.js')).DesktopMessages : {};
  const known = new Set([...Object.keys(messages), ...Object.keys(extra)]);

  test(edition + ' has complete editor and server translations', () => {
    for (const [key, row] of Object.entries(messages)) {
      languages.forEach((lang, index) => {
        checkText(key, row[index], lang);
        if (lang === 'de' || lang === 'es') {
          checkFallback(key, row[index], lang);
          checkFallback(row[0], row[index], lang);
        }
      });
    }
    for (const [key, row] of Object.entries(extra)) {
      for (const lang of ['nl', 'de', 'es']) checkText(key, row[lang], lang);
      for (const lang of ['de', 'es']) checkFallback(key, row[lang], lang);
      for (const lang of ['en', 'fr']) if (Object.hasOwn(row, lang)) checkText(key, row[lang], lang);
    }
    for (const lang of ['nl', ...languages]) {
      const server = require(path.join(directory, 'studio-server-locales', lang + '.json'));
      assert.equal(Object.keys(server).length, Object.keys(messages).length, lang);
      for (const [key, row] of Object.entries(messages)) {
        assert.equal(server[key], lang === 'nl' ? true : row[languages.indexOf(lang)], lang + ' · ' + key);
      }
    }
  });

  test(edition + ' directs blocked firmware actions to the installation holding the design', async () => {
    const context = vm.createContext({document: {documentElement: {}, addEventListener() {}}, api: assert.fail});
    for (const name of ['studio-locales', 'studio-language', ...(desktop ? ['desktop-locales'] : []), 'studio-i18n', 'panel-workspace-ui']) {
      vm.runInContext(fs.readFileSync(path.join(directory, name + '.js'), 'utf8'), context);
    }
    const hosts = [['homey', 'Homey'], ['home-assistant', 'Home Assistant']];
    if (desktop) hosts.push(['desktop', null]);
    for (const [controller, label] of hosts) {
      context.target = {controller};
      vm.runInContext('sharedPanelEditor={target,snapshot:{owner:{kind:target.controller}}}', context);
      const results = new Set();
      for (const language of ['nl', ...languages]) {
        context.setStudioLanguage(language);
        await assert.rejects(context.api('POST', '/studio/firmware/releases', {}), error => {
          assert.doesNotMatch(error.message, /⟦|undefined/u);
          if (label) assert.ok(error.message.includes('Button+ Studio') && error.message.includes(label));
          else assert.doesNotMatch(error.message, /Homey|Home Assistant/u);
          results.add(error.message);
          return true;
        });
      }
      assert.equal(results.size, 5);
    }
  });

  test(edition + ' registers editor strings before language fallback', () => {
    const download = fs.readFileSync(path.join(directory, 'backup-download.html'), 'utf8');
    for (const [, key] of download.matchAll(/data-studio-text="([^"]+)"/gu)) assert.ok(known.has(key), key);
    for (const file of editorFiles(directory, desktop)) {
      checkSource(path.relative(root, file), fs.readFileSync(file, 'utf8'), known);
    }
  });

  test(edition + ' quick start renders each supported guide without missing text', () => {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(directory, 'quick-start.js'), 'utf8'), context);
    for (const lang of ['nl', 'en', 'de', 'es']) {
      for (const host of desktop ? ['desktop', 'ha'] : ['homey']) {
        const html = context.StudioQuickStart.view(host, lang);
        assert.ok(html.includes('lang="' + lang + '"'));
        assert.doesNotMatch(html, /undefined|⟦/u);
      }
    }
  });

  test(edition + ' renders translated background forms and action labels', () => {
    const context = vm.createContext({
      state: {}, document: { documentElement: {}, addEventListener() {} }, window: {},
      esc: String,
    });
    const files = ['studio-locales', 'studio-language', ...(desktop ? ['desktop-locales'] : []),
      'studio-i18n', 'background-assets', 'button-actions-ui', 'background-library-ui'];
    if (desktop) files.push('date-time-language', 'configuration');
    for (const name of files) {
      vm.runInContext(fs.readFileSync(path.join(directory, name + '.js'), 'utf8'), context, { filename: name });
    }
    const labels = vm.runInContext('[...buttonActionModes,...mainClickTypes].map(row=>row[1]).concat(Object.values(backgroundFormats).map(item=>item.upload))', context);
    for (const label of labels) assert.ok(known.has(label), label);
    if (desktop) {
      Object.assign(context, {
        mqttFields() {}, render() {}, studioPoll() {}, openDesktopPairing() {}, firmwareConfigurationView() {},
        controllerConnections: { homey: {}, 'home-assistant': {} }, desktopUsbDialog() {}, valueSourceEditor() {},
        MqttModel: { decode: () => ({ broker: 'ha-api', topic: 'light.keuken' }) },
        ButtonFaces: { actionGesture: () => true }, mqttPreviewValues: new Map(),
      });
      vm.runInContext(fs.readFileSync(path.join(assistant, 'buttonplus_studio/ha-editor.js'), 'utf8'), context);
    }
    for (const [lang, heading, action, incident] of [
      ['nl', 'Achtergronden', 'Actie verwijderen', 'Geen open meldingen'],
      ['en', 'Backgrounds', 'Remove action', 'No open incidents'],
      ['fr', 'Arrière-plans', 'Supprimer l’action', 'Aucun incident ouvert'],
      ['de', 'Hintergründe', 'Aktion entfernen', 'Keine offenen Meldungen'],
      ['es', 'Fondos', 'Eliminar acción', 'No hay incidencias abiertas'],
    ]) {
      context.setStudioLanguage(lang);
      const html = context.backgroundConfigurationView();
      assert.ok(html.includes('<h2>' + heading + '</h2>'), lang);
      assert.match(html, /128/u);
      if (lang !== 'nl') assert.doesNotMatch(html, /Zelfstandige|Upload een|Ruw RGB565|⟦/u);
      if (desktop) {
        vm.runInContext("configuration={dateTime:{langCode:'nl',timeZone:'Europe/Amsterdam'}}", context);
        const dateTime = context.dateTimeConfigurationView();
        assert.ok(dateTime.includes('Europe/Amsterdam'));
        if (lang !== 'en') assert.doesNotMatch(dateTime, /Date and time language|Save language|Applies to all panels/u);
        const fields = context.mqttFields('button', '');
        assert.ok(fields.includes('light.keuken'));
        if (lang !== 'en') assert.doesNotMatch(fields, /Choose an entity|Test action|Connect or refresh/u);
        if (lang === 'de') assert.match(fields, /Entität auswählen/u);
        if (lang === 'de') assert.equal(context.studioT('Paneel overdragen naar Home Assistant'), 'Panel an Home Assistant übertragen');
      }
      assert.equal(context.studioT('Actie verwijderen'), action);
      assert.equal(context.studioError('Geen open meldingen'), incident);
    }
  });
}

/** Compare nested native translation keys independently of their order. */
function shape(value) {
  if (typeof value === 'string') {
    assert.ok(value.trim());
    return true;
  }
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, shape(child)]));
}

test('Homey pairing and Home Assistant native forms have the same fields in all languages', () => {
  for (const directory of [path.join(root, 'homey-app/locales'),
    path.join(assistant, 'native/custom_components/buttonplus_studio/translations')]) {
    const expected = shape(require(path.join(directory, 'en.json')));
    for (const lang of ['nl', 'fr', 'de', 'es']) {
      assert.deepEqual(shape(require(path.join(directory, lang + '.json'))), expected, directory + ' ' + lang);
    }
  }
});

test('missing choices, empty translations and lost placeholders fail the check', () => {
  assert.throws(() => checkSource('fixture.js', "studioT(active ? 'Aan' : 'Uit')", new Set(['Aan'])), /Uit/u);
  assert.throws(() => checkSource('fixture.js', "const label = '<button>Opslaan</button>'", new Set()), /Opslaan/u);
  assert.throws(() => checkFallback('Actie verwijderen', 'Actie verwijderen', 'de'), /Actie verwijderen/u);
  assert.throws(() => checkText('Aan', ' ', 'de'), /de · Aan/u);
  assert.throws(() => checkText('Paneel ⟦0⟧', 'Panel', 'es'), /es · Paneel/u);
});
