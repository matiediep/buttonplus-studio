'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const maxWidth = 160;
const maxHeight = 80;
let svgReady;

function dimensions(width, height) {
    assert(Number.isInteger(width) && width >= 1 && width <= maxWidth &&
        Number.isInteger(height) && height >= 1 && height <= maxHeight,
        'RGB565 vereist imageWidth en imageHeight binnen 160 × 80 pixels');
    return Buffer.from([width, height]);
}

function nativePixels(width, height, readPixel) {
    const pixels = Buffer.alloc(width * height * 2);
    let target = 0;
    for (let x = 0; x < width; x++) {
        for (let y = height - 1; y >= 0; y--) {
            pixels.writeUInt16BE(readPixel(y * width + x), target);
            target += 2;
        }
    }
    return pixels;
}

function prepareRgb565(source, { imageWidth: width, imageHeight: height,
    imageOrder = 'rows', imageByteOrder = 'big' }) {
    const header = dimensions(width, height);
    assert(['rows', 'native'].includes(imageOrder), 'imageOrder moet rows of native zijn');
    assert(['big', 'little'].includes(imageByteOrder), 'imageByteOrder moet big of little zijn');
    const pixels = fs.readFileSync(source);
    assert.equal(pixels.length, width * height * 2, 'RGB565-bestandsgrootte wijkt af van breedte × hoogte × 2');
    if (imageByteOrder === 'little') pixels.swap16();
    const native = imageOrder === 'native'
        ? pixels
        : nativePixels(width, height, index => pixels.readUInt16BE(index * 2));
    return Buffer.concat([header, native]);
}

async function prepareSvg(source) {
    const { Resvg, initWasm } = require('@resvg/resvg-wasm');
    svgReady ??= initWasm(fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
    await svgReady;
    const svg = fs.readFileSync(source);
    const options = {
        background: '#080c10',
        font: {
            fontBuffers: [fs.readFileSync(path.join(__dirname, '../assets/inter_text_semibold.ttf'))],
            defaultFontFamily: 'Inter',
            sansSerifFamily: 'Inter',
        },
    };
    const original = new Resvg(svg, options);
    let fitTo;
    try {
        assert.equal(original.imagesToResolve().length, 0, 'Gebruik een SVG met ingesloten afbeeldingen');
        fitTo = original.width * maxHeight >= original.height * maxWidth
            ? { mode: 'width', value: maxWidth }
            : { mode: 'height', value: maxHeight };
    } finally {
        original.free();
    }
    const renderer = new Resvg(svg, { ...options, fitTo });
    let rendered;
    try {
        rendered = renderer.render();
        const { width, height, pixels } = rendered;
        const header = dimensions(width, height);
        const native = nativePixels(width, height, index => {
            const start = index * 4;
            return ((pixels[start] >> 3) << 11) | ((pixels[start + 1] >> 2) << 5) | (pixels[start + 2] >> 3);
        });
        return Buffer.concat([header, native]);
    } finally {
        rendered?.free();
        renderer.free();
    }
}

function prepareUploadImage(source, settings) {
    switch (path.extname(source).toLowerCase()) {
        case '.rgb565':
            return prepareRgb565(source, settings);
        case '.svg':
            return prepareSvg(source);
        default: {
            const python = process.env.BUTTONPLUS_PYTHON || path.join(__dirname, '../../esphome-v2/.venv/bin/python');
            return execFileSync(python, [path.join(__dirname, '../assets/prepare-button-image.py'), '--mqtt', source]);
        }
    }
}

module.exports = { prepareUploadImage };
