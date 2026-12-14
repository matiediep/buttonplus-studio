'use strict';

const assert = require('node:assert/strict');
const ColorScale = require('../../homey-app/settings/value-color-scale');

function encodeColorScale(object, rgb) {
    if (object.colorScale === undefined) return null;
    const {valueId = object.valueId, stops, matches} = object.colorScale;
    assert(Number.isInteger(valueId) && valueId >= 1 && valueId <= 255,
        'Een kleurenschaal verwijst naar valueId 1–255');
    if (matches !== undefined) {
        const error = ColorScale.check(object.colorScale);
        assert(!error,error);
        return Buffer.concat([Buffer.from([valueId, 0x80 | matches.length]), ...matches.map(entry => {
            const text = Buffer.from(entry.value.normalize('NFC'));
            return Buffer.concat([Buffer.from([text.length]),text,rgb(entry.color)]);
        })]);
    }
    assert(Array.isArray(stops) && stops.length >= 2 && stops.length <= 8,
        'Gebruik 2–8 kleurpunten');
    let previous = -Infinity;
    const points = stops.map(({value, color}) => {
        const milli = Math.round(value * 1000);
        assert(typeof value === 'number' && Number.isInteger(milli) &&
            Math.abs(value - milli / 1000) < 1e-9 && milli >= -2147483648 &&
            milli <= 2147483647 && milli > previous,
            'Kleurpunten moeten oplopen en mogen maximaal drie decimalen hebben');
        previous = milli;
        const point = Buffer.alloc(7);
        point.writeInt32LE(milli);
        rgb(color).copy(point, 4);
        return point;
    });
    return Buffer.concat([Buffer.from([valueId, stops.length]), ...points]);
}

module.exports = {encodeColorScale};
