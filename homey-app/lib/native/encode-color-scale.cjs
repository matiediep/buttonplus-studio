'use strict';

const assert = require('node:assert/strict');
const {encodeValueId} = require('./value-id.cjs');
const ColorScale = require('../../settings/value-color-scale');

function encodeColorScale(object, rgb) {
    if (object.colorScale === undefined) return null;
    // The editor keeps manual IDs within one byte. Compiled device pages also use wide IDs.
    const {valueId = object.valueId, ...scale} = object.colorScale;
    const error = ColorScale.check(scale);
    assert(!error,error);
    const {stops, matches} = scale;
    if (matches !== undefined) {
        return Buffer.concat([encodeValueId(valueId), Buffer.of(0x80 | matches.length), ...matches.map(entry => {
            const text = Buffer.from(entry.value.normalize('NFC'));
            return Buffer.concat([Buffer.from([text.length]),text,rgb(entry.color)]);
        })]);
    }
    const points = ColorScale.sorted(stops).map(({value, color}) => {
        const milli = Math.round(value * 1000);
        const point = Buffer.alloc(7);
        point.writeInt32LE(milli);
        rgb(color).copy(point, 4);
        return point;
    });
    return Buffer.concat([encodeValueId(valueId), Buffer.of(stops.length), ...points]);
}

module.exports = {encodeColorScale};
