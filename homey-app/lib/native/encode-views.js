'use strict';
/* eslint-disable no-control-regex -- Firmware text rejects ASCII controls. */
const assert = require('node:assert/strict');
const {MAX_PAGES} = require('../../settings/device-pages');
const IconLibrary = require('../../settings/icon-library');
const {FIRST_SLOT,MAX_PANEL}=require('../../settings/custom-icons');
const {icons, extendedIcons, images} = require('./catalog.json');
const {encodeColorScale} = require('./encode-color-scale.cjs');
const {encodeMediaMap, encodeImageReference} = require('./encode-media-map.cjs');
const {encodeValueId} = require('./value-id.cjs');
function fontCode(object, defaultFont='inter') {
    const code = {inter:0,'inter-tight':3,roboto:1,'roboto-condensed':2}[object.fontFamily ?? defaultFont];
    assert(Number.isInteger(code), 'Kies een beschikbaar lettertype');
    assert(!code || ['text','mediaMap'].includes(object.type), 'Een lettertype hoort bij tekst');
    return code;
}
function rgb(value) {
    assert(typeof value === 'string' && /^#[\da-f]{6}$/i.test(value), `Ongeldige kleur ${value}`);
    return Buffer.from(value.slice(1), 'hex');
}

const Display = require('../../settings/display-model');
// Bit 7 announces a little-endian layout word before the UTF-8 bytes.
function characters(value, limit, fit) {
    assert(Display.validFit(fit), 'Ongeldige tekstopmaak.');
    const checked=fit && typeof value==='string' ? value.replaceAll('\n',' ') : value;
    assert(typeof value === 'string' && !/[\u0000-\u001f\u007f\uD800-\uDFFF\u{10000}-\u{10ffff}]/u.test(checked),
        'Gebruik gewone Europese tekst zonder regeleinden');
    const bytes = Buffer.from(value.normalize('NFC'), 'utf8');
    assert(bytes.length > 0 && bytes.length <= limit, `Tekst moet 1–${limit} UTF-8-bytes lang zijn`);
    if (!fit) return Buffer.concat([Buffer.of(bytes.length),bytes]);
    const word=Display.fitModes.indexOf(fit.mode) | ((fit.lines??0)<<2) | ((fit.min??12)<<5);
    return Buffer.concat([Buffer.of(bytes.length|128,word&255,word>>8),bytes]);
}

function iconCode(name) {
    if (Number.isInteger(name) && name >= FIRST_SLOT && name < FIRST_SLOT+MAX_PANEL)
        return name;
    const id = IconLibrary.get(name)?.id ?? name;
    const extended = extendedIcons.indexOf(id);
    return extended < 0 ? icons.indexOf(id) : FIRST_SLOT+MAX_PANEL+extended;
}

function assetId(catalog, name) {
    const id = catalog === icons ? iconCode(name) : catalog.indexOf(name);
    assert(id >= 0 && id < 255, `Onbekend beeldbestand of icoon ${name}`);
    return Buffer.of(id);
}

// Zero keeps old layouts byte-identical. Code 3 is reserved.
function verticalCode(object, text) {
    const value = object.verticalAlign;
    if (value === undefined) return 0;
    assert(text && ['middle','top','bottom'].includes(value), 'Ongeldige tekstuitlijning.');
    return value === 'top' ? 1 : value === 'bottom' ? 2 : 0;
}

const textAlignmentCodes = new Map([['left',1],['center',2],['right',3]]);

function textAlignmentBits(object, allowsAlignment, defaultAlign) {
    if (object.textAlign === undefined) return 0;
    const code = textAlignmentCodes.get(object.textAlign);
    assert(allowsAlignment && code, 'Kies links, midden of rechts voor een tekstobject');
    return object.textAlign === defaultAlign ? 0 : code << 5;
}
function encodeTextIcon(object) {
    const {textIcon}=object;
    assert(object.type==='mediaGroupBadge'||(object.type==='text'&&object.valueId===undefined), 'Een teksticoon hoort bij vaste tekst of een groepsnummer');
    assert(['before','after'].includes(textIcon.position), 'Kies vóór of achter de tekst');
    return Buffer.concat([Buffer.of(textIcon.position==='before'?1:2),assetId(icons,textIcon.icon),rgb(textIcon.color)]);
}

function encodeObject(object, defaultFont) {
    const { type, x, y, width, height } = object;
    const kind = {text: 1, icon: 2, image: 3, mediaMap: 5}[type];
    const size = object.size === 'auto' ? 0 : object.size;
    assert(kind > 0, `Onbekend objecttype ${type}`);
    assert([x, y, width, height].every(Number.isInteger) && x >= 0 && y >= 0 &&
        width >= 1 && height >= 1 && x + width <= 160 && y + height <= 80,
        'Het objectvak moet binnen het knopscherm van 160 × 80 px vallen');
    assert(Number.isInteger(size) && size >= 0 && size <= 160, 'Ongeldige objectgrootte');
    let content;
    if (kind === 5) content = encodeMediaMap(object, iconCode, images, true);
    else if (kind === 1) content = characters(object.text, 48, object.textFit);
    else if (kind === 2) content = assetId(icons, object.icon);
    else if (object.imageId === undefined) content = assetId(images, object.image);
    else {
        assert(!object.image && Number.isInteger(object.imageId) && object.imageId >= 128 && object.imageId <= 159,
            'Een geüploade afbeelding gebruikt imageId 128–159');
        content = Buffer.from([object.imageId]);
    }
    let wireKind = kind;
    if (object.valueId !== undefined && kind !== 5) {
        assert(kind === 1,'Een livewaarde vereist een tekstobject.');
        wireKind = 4;
        content = Buffer.concat([encodeValueId(object.valueId), content]);
    }
    wireKind |= textAlignmentBits(object, wireKind === 4 || !!object.textIcon || !!object.textFit, 'center');
    if (object.textIcon) {
        wireKind |= 0x08;
        content = Buffer.concat([content,encodeTextIcon(object)]);
    }
    const text = kind===1 || (kind===5 && (object.fallback?.mode==='text' || object.options.some(choice=>choice.mode==='text')));
    const font = fontCode(object, text ? defaultFont : 'inter') | (verticalCode(object, kind===1) << 2);
    if (font) { wireKind |= 0x10; content = Buffer.concat([Buffer.of(font),content]); }
    const scale = encodeColorScale(object, rgb);
    if (scale) {
        wireKind |= 0x80;
        content = Buffer.concat([content, scale]);
    }
    return Buffer.concat([Buffer.from([wireKind, x, y, width, height, size]), rgb(object.color), content]);
}

function encodeButtonView(view, defaultFont) {
    if (!view) return Buffer.of(0);
    const { type } = view;
    assert([1, 2, 3, 4, 5].includes(type), 'Ongeldig weergavetype');
    if (type === 5) {
        assert(Array.isArray(view.objects) && view.objects.length >= 1 && view.objects.length <= 255,
            'De knopconfiguratie kan 1 tot 255 objecten per weergave coderen');
        return Buffer.concat([Buffer.of(type, view.objects.length), ...view.objects.map(object=>encodeObject(object, defaultFont))]);
    }
    const fields = [];
    const labeled = type >= 3;
    const size = view.size === 'auto' ? 0 : view.size;
    assert(Number.isInteger(size) && size >= 0 && size <= (labeled ? 50 : 72), 'Ongeldige grootte');
    fields.push(Buffer.from([type, size | (labeled && view.labelBottom ? 0x80 : 0)]), rgb(view.color));
    if (type === 2 || type === 3) {
        fields.push(assetId(icons, view.icon));
    } else {
        fields.push(characters(view.text, 48));
    }
    if (labeled) fields.push(rgb(view.labelColor), characters(view.label, 24));
    return Buffer.concat(fields);
}

function encodeLegacy(page, views, buttonCount=8, defaultFont='inter') {
    assert(Number.isInteger(page) && page >= 1 && page <= MAX_PAGES, 'Ongeldig paginanummer');
    assert(views && Object.keys(views).every(key => /^\d{1,2}$/.test(key) && Number(key)>=3 && Number(key)<=buttonCount),
        'Ongeldig knopschermnummer');
    const fields = [Buffer.from([buttonCount>8?0x81:1, page])];
    for (let button = 3; button <= buttonCount; ++button) {
        const view = views[String(button).padStart(2, '0')] ?? views[button];
        fields.push(encodeButtonView(view, defaultFont));
    }
    const wire = Buffer.concat(fields);
    const limit=buttonCount>8?8192:4096;
    assert(wire.length <= limit, `De knopconfiguratie mag maximaal ${limit} bytes per pagina gebruiken`);
    return wire;
}

function encodeButtons(page, views, buttonCount=8, defaultFont='inter') {
    assert(views && typeof views === 'object', 'Geef knopconfiguraties op');
    const dual = Object.values(views).some(view => view?.off || view?.on);
    const liveFront = Object.values(views).some(view => view?.liveFront);
    if (!dual && !liveFront) return encodeLegacy(page, views, buttonCount, defaultFont);
    assert(!dual || !liveFront, 'Gebruik één soort LED-aansturing per pagina');
    // Validate page and button keys with the same rules as schema 1.
    encodeLegacy(page, Object.fromEntries(Object.keys(views).map(key => [key, null])), buttonCount);
    const fields = [Buffer.from([(liveFront ? 3 : 2) | (buttonCount>8?0x80:0), page])];
    for (let button = 3; button <= buttonCount; ++button) {
        const view = views[String(button).padStart(2, '0')] ?? views[button];
        if (liveFront) {
            const rule = view?.liveFront;
            fields.push(Buffer.of(rule ? 1 : 0));
            if (rule) fields.push(encodeValueId(rule.valueId), characters(rule.value, 48), rgb(rule.color));
            fields.push(encodeButtonView(view, defaultFont));
        } else if (view?.off || view?.on) {
            assert(view.off && view.on && !view.type, 'Een schakelknop heeft off en on');
            assert(view.initial === undefined || typeof view.initial === 'boolean', 'initial is true of false');
            fields.push(Buffer.from([1, view.initial ? 1 : 0]));
            for (const state of [view.off, view.on]) {
                assert(state.type >= 1 && state.type <= 5 && !state.off && !state.on,
                    'Elke stand heeft één weergave van type 1 tot en met 5');
                assert(state.leds && state.leds.front !== undefined, 'Geef leds.front op, ook voor uit (#000000)');
                fields.push(rgb(state.leds.front), rgb(state.leds.rear ?? '#000000'), encodeButtonView(state, defaultFont));
            }
        } else fields.push(Buffer.from([0]), encodeButtonView(view, defaultFont));
    }
    const wire = Buffer.concat(fields);
    const limit=buttonCount>8?8192:4096;
    assert(wire.length <= limit, `De knopconfiguratie mag maximaal ${limit} bytes per pagina gebruiken`);
    return wire;
}

/** Encode the bounded clockwise arc, its track colour and optional animation time. */
function encodeRing({start,sweep,thickness,track,duration},width,height){
    assert([start,sweep,thickness,duration].every(Number.isInteger)&&start>=0&&start<360&&
        sweep>=1&&sweep<=360&&thickness>0&&2*thickness+6<=Math.min(width,height)&&
        duration>=0&&duration<=2000,'Ongeldige ringmeter');
    const data=Buffer.alloc(10);
    data.writeUInt16LE(start);
    data.writeUInt16LE(sweep,2);
    data.writeUInt16LE(duration,4);
    data[6]=thickness;
    rgb(track).copy(data,7);
    return data;
}

/** Serialise one validated main display object and its live binding. */
function encodeMainObject(o) {
    assert(o && Number.isInteger(o.id) && o.id >= 1 && o.id <= 255, 'Geef elk object een uniek id van 1–255');
    const type = {mediaGroupBadge:0,text:1,icon:2,mediaMap:4,image:5,rainChart:7}[o.type];
    assert(type!==undefined, 'Kies text, icon, image of mediaMap');
    const {x, y, width, height} = o;
    assert([x,y,width,height].every(Number.isInteger) && x >= 0 && y >= 0 && width > 0 && height > 0 &&
        x + width <= 320 && y + height <= 240, 'Het objectvak moet binnen 320 × 240 px vallen');
    const size = o.size === 'auto' ? 0 : o.size;
    assert(Number.isInteger(size) && size >= 0 && size <= 320, 'size is auto of 1–320 pixels');
    const header = Buffer.alloc(15);
    header[0] = o.id; header[1] = type;
    [x,y,width,height,size].forEach((n,i) => header.writeUInt16LE(n, 2+2*i));
    header.writeUInt16LE(size | (verticalCode(o, type===1) << 10) | (fontCode(o) << 14),10);
    rgb(o.color).copy(header,12);
    let content;
    if(type===0){
        assert(o.textIcon&&!o.colorScale,
            'Een groepsicoon vereist een gekoppelde groepsstatus');
        content=encodeValueId(o.valueId);
    } else if(type===7){
        const style = o.chartStyle ?? 'bars';
        const chartStyles=['bars','range','position','lamp-dim','lamp-hue','lamp-tint','lamp-saturation','lamp-swatch','lamp-background','volume-waves','level-fill','day-bars','day-marker','ring','goal-ring'];
        const chartCode=chartStyles.indexOf(style);
        assert(chartCode>=0, 'Onbekende grafiekstijl');
        assert((!o.colorScale||style==='level-fill')&&size===0&&
            (style==='position'||width>=24&&height>=8),'Een grafiek vereist een livewaarde en geldige afmetingen');
        header.writeUInt16LE(chartCode,10);
        content=encodeValueId(o.valueId);
        if(style==='ring'||style==='goal-ring')content=Buffer.concat([content,encodeRing(o.ring,width,height)]);
        if(style==='goal-ring'){
            const id=o.goalId??0;
            assert(Number.isInteger(id)&&id>=0&&id<=65535,'Ongeldig doel voor ringmeter');
            content=Buffer.concat([content,Buffer.of(id&255,id>>>8)]);
        }
    } else if (type === 4) {
        content = encodeMediaMap(o, iconCode, images, true, true);
    } else if (type === 5) {
        content = encodeImageReference(o.imageId,true);
    } else if (type === 1) {
        content = characters(o.text, 96, o.textFit);
    } else {
        content = assetId(icons, o.icon);
    }
    if (o.valueId !== undefined && type !== 4 && type !== 7 && type !== 0) {
        assert(type === 1,'Een livewaarde vereist een tekstobject.');
        header[1] = o.clockBlink ? 6 : 3;
        content = Buffer.concat([encodeValueId(o.valueId), content]);
    }
    if (o.clockBlink) assert(type === 1 && o.valueId !== undefined && !o.textIcon, 'Tijdweergave vereist een gekoppelde tekstwaarde');
    header[1] |= textAlignmentBits(o, type === 1, 'left');
    if (o.underline) {
        assert(type === 1, 'Onderlijning is alleen beschikbaar voor tekst');
        header[1] |= 0x10;
    }
    if (o.textIcon) {
        header[1] |= 0x08;
        content = Buffer.concat([content,encodeTextIcon(o)]);
    }
    if (o.underlineColor !== undefined) {
        assert(type === 1 && o.underline, 'Een onderlijnkleur vereist onderlijnde tekst');
        header.writeUInt16LE(header.readUInt16LE(10) | 0x2000,10);
        content = Buffer.concat([content,rgb(o.underlineColor)]);
    }
    if (o.underlineSpan !== undefined) {
        assert(type === 1 && o.underline, 'Een onderlijnbreedte vereist onderlijnde tekst');
        const {x,y,width} = o.underlineSpan;
        assert([x,y,width].every(Number.isInteger) && x >= 0 && x <= o.x &&
            x+width >= o.x+o.width && x+width <= 320 && y >= o.y+o.height-1 && y < 240,
            'Onderlijn valt buiten het hoofdscherm of bedekt de tekstbreedte niet');
        const span=Buffer.alloc(6);
        span.writeUInt16LE(x,0);
        span.writeUInt16LE(y,2);
        span.writeUInt16LE(width,4);
        header.writeUInt16LE(header.readUInt16LE(10) | 0x1000,10);
        content=Buffer.concat([content,span]);
    }
    const scale = encodeColorScale(o, rgb);
    if (scale) header[1] |= 0x80;
    return Buffer.concat(scale ? [header, content, scale] : [header, content]);
}
function pageNumber(page) { assert(Number.isInteger(page) && page >= 1 && page <= MAX_PAGES, 'Gebruik pagina 1–64'); }
function encodeMain(page, view, pageCount = 16) {
    if (page !== 0) pageNumber(page);
    else {
        pageNumber(pageCount);
        assert(view.background === undefined && view.buttons === undefined,
            'Pagina 0 bevat alleen gedeelde hoofdschermobjecten');
    }
    assert(Array.isArray(view.objects) && view.objects.length <= 64, 'Gebruik maximaal 64 objecten');
    assert(new Set(view.objects.map(o=>o.id)).size === view.objects.length, 'Object-id’s moeten uniek zijn');
    const wideMask = page === 0 && pageCount > 16;
    const records = view.objects.map(object => {
        const record = encodeMainObject(object);
        if (page !== 0) {
            assert(object.showOnPages === undefined, 'Gebruik showOnPages alleen op pagina 0');
            return record;
        }
        const pages = object.showOnPages;
        assert(Array.isArray(pages) && pages.every(p => Number.isInteger(p) && p >= 1 && p <= pageCount)
            && new Set(pages).size === pages.length, `Gebruik unieke paginanummers 1–${pageCount} in showOnPages`);
        const mask = Buffer.alloc(wideMask ? 8 : 2);
        for (const p of pages) mask[(p-1) >> 3] |= 1 << ((p-1) & 7);
        return Buffer.concat([mask, record]);
    });
    const wire = Buffer.concat([Buffer.from([wideMask ? 2 : 1,page]),rgb(view.background ?? '#000000'),
        Buffer.from([records.length]),...records]);
    assert(wire.length <= 8192, 'De hoofdschermindeling is te groot');
    return wire;
}

module.exports = {encodeButtons, encodeMain, iconCode};
