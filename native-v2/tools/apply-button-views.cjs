'use strict';

const assert = require('node:assert/strict');
const {encodeMediaMap} = require('./encode-media-map.cjs');
const {encodeColorScale} = require('./encode-color-scale.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const mqtt = require('../../homey-app/node_modules/mqtt');
const { prepareUploadImage } = require('./prepare-upload-image.cjs');

const {icons} = require('../../homey-app/lib/native/catalog.json');
const images = [...fs.readFileSync(path.join(__dirname, '../main/button_images.inc'), 'utf8')
    .matchAll(/^BUTTON_IMAGE\(([a-z0-9_]+),/gm)].map(match => match[1]);

function fontCode(object) {
    const code = {inter:0,'inter-tight':3,roboto:1,'roboto-condensed':2}[object.fontFamily ?? 'inter'];
    assert(code !== undefined && (!code || ['text','mediaMap'].includes(object.type)), 'Kies een beschikbaar tekstlettertype');
    return code;
}
function rgb(value) {
    assert(typeof value === 'string' && /^#[\da-f]{6}$/i.test(value), `Ongeldige kleur ${value}`);
    return Buffer.from(value.slice(1), 'hex');
}

function characters(value, limit) {
    assert(typeof value === 'string' && !/[\u0000-\u001f\u007f\uD800-\uDFFF\u{10000}-\u{10ffff}]/u.test(value),
        'Gebruik gewone Europese tekst zonder regeleinden');
    const bytes = Buffer.from(value.normalize('NFC'), 'utf8');
    assert(bytes.length > 0 && bytes.length <= limit, `Tekst moet 1–${limit} UTF-8-bytes lang zijn`);
    return Buffer.concat([Buffer.from([bytes.length]), bytes]);
}

function assetId(catalog, name) {
    const id = catalog.indexOf(name);
    assert(id >= 0 && id <= 255, `Onbekend beeldbestand of icoon ${name}`);
    return Buffer.from([id]);
}

function encodeObject(object) {
    const { type, x, y, width, height } = object;
    const kind = {text: 1, icon: 2, image: 3, mediaMap: 5}[type];
    const size = object.size === 'auto' ? 0 : object.size;
    assert(kind > 0, `Onbekend objecttype ${type}`);
    assert([x, y, width, height].every(Number.isInteger) && x >= 0 && y >= 0 &&
        width >= 1 && height >= 1 && x + width <= 160 && y + height <= 80,
        'Het objectvak moet binnen het knopscherm van 160 × 80 px vallen');
    assert(Number.isInteger(size) && size >= 0 && size <= 160, 'Ongeldige objectgrootte');
    let content;
    if (kind === 5) content = encodeMediaMap(object, icons, images, true);
    else if (kind === 1) content = characters(object.text, 48);
    else if (kind === 2) content = assetId(icons, object.icon);
    else if (object.imageId === undefined) content = assetId(images, object.image);
    else {
        assert(!object.image && Number.isInteger(object.imageId) && object.imageId >= 128 && object.imageId <= 159,
            'Een geüploade afbeelding gebruikt imageId 128–159');
        content = Buffer.from([object.imageId]);
    }
    let wireKind = kind;
    if (object.valueId !== undefined && kind !== 5) {
        assert(kind === 1 && Number.isInteger(object.valueId) && object.valueId >= 1 && object.valueId <= 255,
            'Gebruik valueId 1–255 op een tekstobject');
        wireKind = 4;
        content = Buffer.concat([Buffer.from([object.valueId]), content]);
    }
    const font = fontCode(object);
    if (font) { wireKind |= 0x10; content = Buffer.concat([Buffer.of(font),content]); }
    const scale = encodeColorScale(object, rgb);
    if (scale) {
        wireKind |= 0x80;
        content = Buffer.concat([content, scale]);
    }
    return Buffer.concat([Buffer.from([wireKind, x, y, width, height, size]), rgb(object.color), content]);
}

function encodeLegacy(page, views) {
    assert(Number.isInteger(page) && page >= 1 && page <= 16, 'Ongeldig paginanummer');
    assert(views && Object.keys(views).every(key => /^0?[3-8]$/.test(key)),
        'Configureer knopscherm 03–08');
    const fields = [Buffer.from([1, page])];
    for (let button = 3; button <= 8; ++button) {
        const view = views[String(button).padStart(2, '0')] ?? views[button];
        if (!view) {
            fields.push(Buffer.from([0]));
            continue;
        }
        const { type } = view;
        assert([1, 2, 3, 4, 5].includes(type), 'Ongeldig weergavetype');
        if (type === 5) {
            assert(Array.isArray(view.objects) && view.objects.length >= 1 && view.objects.length <= 255,
                'De knopconfiguratie kan 1 tot 255 objecten per weergave coderen');
            fields.push(Buffer.from([type, view.objects.length]), ...view.objects.map(encodeObject));
            continue;
        }
        const labeled = type >= 3;
        const size = view.size === 'auto' ? 0 : view.size;
        assert(Number.isInteger(size) && size >= 0 && size <= (labeled ? 50 : 72), 'Ongeldige grootte');
        fields.push(Buffer.from([type, size]), rgb(view.color));
        if (type === 2 || type === 3) {
            const id = icons.indexOf(view.icon);
            assert(id >= 0, `Onbekend Studio-icoon ${view.icon}`);
            fields.push(Buffer.from([id]));
        } else {
            fields.push(characters(view.text, 48));
        }
        if (labeled) fields.push(rgb(view.labelColor), characters(view.label, 24));
    }
    const wire = Buffer.concat(fields);
    assert(wire.length <= 4096, 'De knopconfiguratie mag maximaal 4096 bytes per pagina gebruiken');
    return wire;
}

function encode(page, views) {
    assert(views && typeof views === 'object', 'Geef knopconfiguraties op');
    const dual = Object.values(views).some(view => view?.off || view?.on);
    if (!dual) return encodeLegacy(page, views);
    // Validate page and button keys with the same rules as schema 1.
    encodeLegacy(page, Object.fromEntries(Object.keys(views).map(key => [key, null])));
    const fields = [Buffer.from([2, page])];
    const record = view => encodeLegacy(page, {3: view}).subarray(2, -5);
    for (let button = 3; button <= 8; ++button) {
        const view = views[String(button).padStart(2, '0')] ?? views[button];
        if (view?.off || view?.on) {
            assert(view.off && view.on && !view.type, 'Een schakelknop heeft off en on');
            assert(view.initial === undefined || typeof view.initial === 'boolean', 'initial is true of false');
            fields.push(Buffer.from([1, view.initial ? 1 : 0]));
            for (const state of [view.off, view.on]) {
                assert(state.type >= 1 && state.type <= 5 && !state.off && !state.on,
                    'Elke stand heeft één weergave van type 1 tot en met 5');
                assert(state.leds && state.leds.front !== undefined, 'Geef leds.front op, ook voor uit (#000000)');
                fields.push(rgb(state.leds.front), rgb(state.leds.rear ?? '#000000'), record(state));
            }
        } else fields.push(Buffer.from([0]), record(view));
    }
    const wire = Buffer.concat(fields);
    assert(wire.length <= 4096, 'De knopconfiguratie mag maximaal 4096 bytes per pagina gebruiken');
    return wire;
}

async function main() {
    const [filename, mode = 'apply'] = process.argv.slice(2);
    assert(filename && ['apply', 'verify', 'exercise'].includes(mode),
        'Gebruik apply-button-views.cjs BESTAND.json [apply|verify|exercise]');
    const config = JSON.parse(fs.readFileSync(filename, 'utf8'));
    const pages = Object.entries(config.pages).map(([page, views]) => {
        const uploads = Object.values(views).flatMap(view => view?.off || view?.on ? [view.off, view.on] : [view])
            .flatMap(view => view?.type === 5 ? view.objects : [])
            .flatMap(object => object.type === 'mediaMap' ? [object.fallback, ...object.options] : [object])
            .filter(object => object.imageFile !== undefined);
        assert(uploads.length <= 1, 'Upload maximaal één nieuwe afbeelding per pagina per opdracht');
        const upload = uploads[0];
        if (upload) assert(Number.isInteger(upload.imageId) &&
            typeof upload.imageFile === 'string' && upload.imageFile.length > 0,
            'Gebruik imageFile samen met imageId voor een afbeelding');
        return [Number(page), encode(Number(page), views), upload];
    });
    assert(pages.length, 'Het bestand bevat geen pagina’s');
    const panel = process.env.BUTTONPLUS_MQTT_PANEL_ID || 'a63fe4';
    const root = `buttonplus/${panel}`;
    const password = process.env.MQTT_PASSWORD ?? fs.readFileSync(path.join(__dirname, '../../mqtt-demo/.env'), 'utf8')
        .split(/\r?\n/).find(line => line.startsWith('MQTT_PASSWORD='))?.slice('MQTT_PASSWORD='.length);
    const client = mqtt.connect(process.env.MQTT_URL || 'mqtt://127.0.0.1:18884', {
        username: process.env.MQTT_USERNAME || 'studio', password, reconnectPeriod: 0, connectTimeout: 5000,
    });

    function request(send, body, reply, accepts = () => true) {
        return new Promise((resolve, reject) => {
            function done(error, result) {
                clearTimeout(timer);
                client.off('message', onMessage);
                if (error) reject(error);
                else resolve(result);
            }
            function onMessage(topic, bytes, packet) {
                if (topic === `${root}/${reply}` && !packet.retain && accepts(bytes)) done(null, bytes);
            }
            const timer = setTimeout(() => done(new Error(`Geen antwoord op ${reply}`)), 6000);
            client.on('message', onMessage);
            client.publishAsync(`${root}/${send}`, body, { qos: 1 }).catch(done);
        });
    }

    async function uploadImage(page, upload) {
        const { imageId, imageFile } = upload;
        const image = await prepareUploadImage(path.resolve(path.dirname(filename), imageFile), upload);
        const [width, height] = image;
        const state = await request('core/image/get', Buffer.from([page, imageId]), 'core/image/state',
            bytes => bytes[0] === page && bytes[1] === imageId);
        assert.equal(state[2], 1, `Afbeelding ${imageId} is niet vrij op pagina ${page}`);
        const pixels = image.subarray(2);
        const token = randomBytes(4);
        for (let offset = 0; offset < pixels.length; offset += 768) {
            const slice = pixels.subarray(offset, offset + 768);
            const received = offset + slice.length;
            const header = Buffer.from([page, imageId, width, height, ...token, offset & 255, offset >> 8]);
            const ack = await request('core/image/set', Buffer.concat([header, slice]), 'core/image/ack',
                data => data.length === 9 && data[0] === page && data[1] === imageId &&
                    data.subarray(3, 7).equals(token) && (data[2] || data.readUInt16LE(7) >= received));
            assert.equal(ack[2], 0, `Upload geweigerd bij byte ${offset}`);
            assert.equal(ack.readUInt16LE(7), received);
        }
        return pixels.length;
    }

    try {
        await new Promise((resolve, reject) => { client.once('connect', resolve); client.once('error', reject); });
        await client.subscribeAsync(['core/views/ack', 'core/views/state', 'core/page/state',
            'core/hardware/state', 'probe/info/result', 'core/image/ack', 'core/image/state']
            .map(topic => `${root}/${topic}`), { qos: 1 });
        const requestId = randomBytes(8).toString('hex');
        const info = JSON.parse(await request('probe/info/get', JSON.stringify({requestId}), 'probe/info/result',
            bytes => JSON.parse(bytes).requestId === requestId));
        const inventory = await request('core/hardware/get', Buffer.from([0]), 'core/hardware/state');
        const report = { firmware: info.firmware, slot: info.slot, inventory: [...inventory], pages: [] };
        for (const [page, wire, upload] of pages) {
            let uploadedBytes;
            if (mode !== 'verify') {
                if (upload) uploadedBytes = await uploadImage(page, upload);
                const ack = await request('core/views/set', wire, 'core/views/ack', bytes => bytes[0] === page);
                assert.deepEqual([...ack], [page, 0]);
            }
            if (mode === 'exercise') {
                const invalid = Buffer.from(wire);
                invalid[2] = 99;
                assert.deepEqual([...(await request('core/views/set', invalid, 'core/views/ack',
                    bytes => bytes[0] === page))], [page, 1]);
            }
            const state = await request('core/views/get', Buffer.from([page]), 'core/views/state',
                bytes => bytes[1] === page);
            assert.deepEqual(state, wire);
            report.pages.push({page, wireBytes: state.length, uploadedBytes});
        }
        if (mode === 'exercise') {
            for (const page of [2, 1]) {
                const state = await request('core/page/set', Buffer.from([page]), 'core/page/state',
                    bytes => bytes[0] === page);
                assert.deepEqual([...state], [page, 2]);
                await new Promise(resolve => setTimeout(resolve, 650));
            }
        }
        console.log(JSON.stringify(report, null, 2));
    } finally {
        await client.endAsync(true);
    }
}

module.exports = { encode };

if (require.main === module) {
    main().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
