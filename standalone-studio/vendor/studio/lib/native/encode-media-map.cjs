'use strict';

const assert = require('node:assert/strict');
const {encodeValueId} = require('./value-id.cjs');

function extendedMediaChoice(choice) {
    return choice?.hidden === true || choice?.mode === 'text' || choice?.color !== undefined;
}

const firstWideImage = 256;
function encodeImageReference(id, wide = false) {
    const legacy = Number.isInteger(id) && id >= 128 && id <= 159;
    const extended = wide && Number.isInteger(id) && id >= firstWideImage && id <= 0xffff;
    assert(legacy || extended, 'Ongeldig beeld-ID');
    return extended ? Buffer.of(255, id & 255, id >>> 8) : Buffer.of(id);
}

function encodeMediaMap(object, iconCode, images, allowUploaded = false, wideImages = false) {
    const {valueId, fallback, options} = object;
    assert(Array.isArray(options) && options.length <= 16,
        'Gebruik maximaal 16 weergaveregels');
    const extended = !options.length || [fallback, ...options].some(extendedMediaChoice);
    function media(choice) {
        if (choice?.hidden === true) return Buffer.of(0);
        if (choice?.mode === 'text') {
            const text = choice.text ?? '';
            assert(typeof text === 'string' && !/[\u0000-\u001f\u007f\uD800-\uDFFF\u{10000}-\u{10ffff}]/u.test(text),
                'Gebruik gewone Europese tekst voor een weergaveregel');
            const bytes = Buffer.from(text.normalize('NFC'));
            assert(bytes.length <= 48, 'Gebruik maximaal 48 UTF-8-bytes per weergaveregel');
            return Buffer.concat([Buffer.of(1, bytes.length), bytes]);
        }
        assert(choice && ['icon', 'image', 'imageId'].filter(key => choice[key] !== undefined).length === 1,
            'Geef per keuze precies één icon, image of imageId op');
        if (choice.imageId !== undefined) {
            assert(allowUploaded, 'Deze weergave ondersteunt geen geüploade beelden.');
            return Buffer.concat([Buffer.of(3),encodeImageReference(choice.imageId,wideImages)]);
        }
        const icon = choice.icon !== undefined;
        const name = icon ? choice.icon : choice.image;
        const index = icon ? iconCode(name) : images.indexOf(name);
        assert(index >= 0 && index <= 255, `Onbekend beeld: ${name}`);
        if (icon && choice.color !== undefined) {
            assert(/^#[0-9a-f]{6}$/i.test(choice.color), 'Ongeldige icoonkleur');
            return Buffer.concat([Buffer.of(choice.liveColor ? 5 : 4, index), Buffer.from(choice.color.slice(1), 'hex')]);
        }
        return Buffer.from([icon ? 2 : 3, index]);
    }
    const keys = new Set();
    const entries = options.map(choice => {
        assert(typeof choice.value === 'string' &&
            !/[\u0000-\u001f\u007f\uD800-\uDFFF\u{10000}-\u{10ffff}]/u.test(choice.value),
            'Gebruik gewone Europese tekst voor een keuzewaarde');
        const key = choice.value.normalize('NFC');
        const text = Buffer.from(key, 'utf8');
        assert(text.length >= 1 && text.length <= 48 && !keys.has(key),
            'Elke keuzewaarde moet uniek zijn en 1–48 UTF-8-bytes bevatten');
        keys.add(key);
        return Buffer.concat([Buffer.from([text.length]), text, media(choice)]);
    });
    return Buffer.concat([encodeValueId(valueId), Buffer.of(options.length | (extended ? 0x80 : 0)), media(fallback), ...entries]);
}

module.exports = {encodeMediaMap, extendedMediaChoice, encodeImageReference, firstWideImage};
