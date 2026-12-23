'use strict';
const assert = require('node:assert/strict');
const {encodeMediaMap} = require('./encode-media-map.cjs');
const {encodeColorScale} = require('./encode-color-scale.cjs');
const fs = require('node:fs');
const path = require('node:path');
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
function encodeObject(o) {
    assert(o && Number.isInteger(o.id) && o.id >= 1 && o.id <= 255, 'Geef elk object een uniek id van 1–255');
    const type = {text: 1, icon: 2, mediaMap: 4,rainChart:7}[o.type];
    assert(type, 'Kies text, icon of mediaMap');
    const {x, y, width, height} = o;
    assert([x,y,width,height].every(Number.isInteger) && x >= 0 && y >= 0 && width > 0 && height > 0 &&
        x + width <= 320 && y + height <= 240, 'Het objectvak moet binnen 320 × 240 px vallen');
    const size = o.size === 'auto' ? 0 : o.size;
    assert(Number.isInteger(size) && size >= 0 && size <= 320, 'size is auto of 1–320 pixels');
    const header = Buffer.alloc(15);
    header[0] = o.id; header[1] = type;
    [x,y,width,height,size].forEach((n,i) => header.writeUInt16LE(n, 2+2*i));
    header.writeUInt16LE(size | (fontCode(o) << 14),10);
    rgb(o.color).copy(header,12);
    let content;
    if(type===7){
        const style = o.chartStyle ?? 'bars';
        assert(['bars','range','position'].includes(style), 'Onbekende grafiekstijl');
        assert(Number.isInteger(o.valueId)&&o.valueId>=1&&o.valueId<=255&&!o.colorScale&&size===0&&
            (style==='position'||width>=24&&height>=8),'Een grafiek vereist valueId 1–255 en geldige afmetingen');
        header.writeUInt16LE(['bars','range','position'].indexOf(style),10);
        content=Buffer.of(o.valueId);
    } else if (type === 4) {
        content = encodeMediaMap(o, icons, images);
    } else if (type === 1) {
        assert(typeof o.text === 'string' && !/[\u0000-\u001f\u007f\uD800-\uDFFF\u{10000}-\u{10ffff}]/u.test(o.text),
            'Gebruik Europese tekst zonder regeleinden');
        const text = Buffer.from(o.text.normalize('NFC'));
        assert(text.length >= 1 && text.length <= 96, 'Gebruik 1–96 UTF-8-bytes per tekst');
        content = Buffer.concat([Buffer.from([text.length]), text]);
    } else {
        const id = icons.indexOf(o.icon);
        assert(id >= 0 && id <= 255, `Onbekend icoon ${o.icon}`);
        content = Buffer.from([id]);
    }
    if (o.valueId !== undefined && type !== 4 && type !== 7) {
        assert(type === 1 && Number.isInteger(o.valueId) && o.valueId >= 1 && o.valueId <= 255,
            'Gebruik valueId 1–255 op een tekstobject');
        header[1] = o.clockBlink ? 6 : 3;
        content = Buffer.concat([Buffer.from([o.valueId]), content]);
    }
    if (o.clockBlink) assert(type === 1 && o.valueId !== undefined, 'Tijdweergave vereist een gekoppelde tekstwaarde');
    const scale = encodeColorScale(o, rgb);
    if (scale) header[1] |= 0x80;
    return Buffer.concat(scale ? [header, content, scale] : [header, content]);
}
function pageNumber(page) { assert(Number.isInteger(page) && page >= 1 && page <= 64, 'Gebruik pagina 1–64'); }
function encode(page, view, pageCount = 16) {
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
        const record = encodeObject(object);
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
function update(page, object) { pageNumber(page); return Buffer.concat([Buffer.from([page]),encodeObject(object)]); }

// Preserve every other page, brightness and button while patching the main pair.
function patchButtons(config, page, view, inventory) {
    pageNumber(page);
    assert(config.length >= 5 && config[0] === 1 && config[1] >= page &&
        config.length === 5+config[1]*60, 'Ongeldige of ontbrekende core/config');
    const slots = [...inventory.subarray(2,6)].flatMap((type,slot)=>type === 2 ? [slot] : []);
    assert(slots.length === 1, 'Precies één V2-hoofdscherm is vereist om de knoppen te configureren');
    assert(view.buttons && Object.keys(view.buttons).every(side=>['left','right'].includes(side)), 'Gebruik buttons.left en buttons.right');
    const next = Buffer.from(config);
    for (const [side,b] of Object.entries(view.buttons)) {
        const button = slots[0]*2+(side === 'right' ? 1 : 0);
        const offset = 5+(page-1)*60+4+button*7;
        if (b.front !== undefined) rgb(b.front).copy(next,offset);
        if (b.rear !== undefined) rgb(b.rear).copy(next,offset+3);
        if (b.action !== undefined) {
            assert(['event','previous','next'].includes(b.action), 'Knopactie is event, previous of next');
            next[offset+6]=(next[offset+6]&12)+{event:0,previous:1,next:2}[b.action];
        }
        for (const [key,bit] of [['flashFront',4],['flashRear',8]]) if (b[key] !== undefined) {
            assert(typeof b[key] === 'boolean', `${key} is true of false`);
            next[offset+6]=b[key] ? next[offset+6]|bit : next[offset+6]&~bit;
        }
    }
    return next;
}
async function main() {
    const [filename,mode='apply'] = process.argv.slice(2);
    assert(filename && ['apply','verify','update','encode'].includes(mode),
        'Gebruik apply-main-view.cjs BESTAND.json [apply|verify|update|encode]');
    const config = JSON.parse(fs.readFileSync(filename,'utf8'));
    const pages = Object.entries(config.pages).map(([page,view])=>[Number(page),view,encode(Number(page),view)]);
    assert(pages.length,'Geen pagina’s opgegeven');
    if (mode === 'update') for (const [page,view] of pages)
        assert(page !== 0 && !view.buttons, 'Gebruik apply voor gedeelde objecten en knoppen');
    if (mode === 'encode') {
        console.log(JSON.stringify(pages.map(([page,view,wire])=>({page,objects:view.objects.length,bytes:wire.length,hex:wire.toString('hex')})),null,2));
        return;
    }
    const panel = process.env.BUTTONPLUS_MQTT_PANEL_ID;
    assert(/^[a-f0-9]{6}$/i.test(panel ?? ''),'Stel BUTTONPLUS_MQTT_PANEL_ID in');
    assert(process.env.MQTT_URL,'Stel MQTT_URL in');
    // Validate all button settings before publishing any layout.
    const dummyInventory = Buffer.from([1,1,2,0,0,0]);
    for (const [page,view] of pages) if (view.buttons)
        patchButtons(Buffer.from([1,64,0,0,0,...Array(64*60).fill(0)]),page,view,dummyInventory);
    const mqtt = require('../../homey-app/node_modules/mqtt');
    const client = mqtt.connect(process.env.MQTT_URL,{username:process.env.MQTT_USERNAME,
        password:process.env.MQTT_PASSWORD,reconnectPeriod:0,connectTimeout:5000});
    const root = `buttonplus/${panel.toLowerCase()}`;
    const request = (send,body,reply,accepts=()=>true) => new Promise((resolve,reject)=>{
        const done = (e,result)=>{ clearTimeout(timer);client.off('message',onMessage);e?reject(e):resolve(result); };
        const onMessage = (topic,data,packet)=>{
            if(topic===`${root}/${reply}` && !packet.retain && accepts(data)) done(null,data);
        };
        const timer=setTimeout(()=>done(new Error(`Geen antwoord op ${reply}`)),6000);
        client.on('message',onMessage);
        client.publishAsync(`${root}/${send}`,body,{qos:1,retain:false}).catch(done);
    });
    try {
        await new Promise((resolve,reject)=>{client.once('connect',resolve);client.once('error',reject);});
        await client.subscribeAsync(['core/main/ack','core/main/state','core/main/object/ack',
            'core/config/state','core/config/ack','core/hardware/state'].map(t=>`${root}/${t}`),{qos:1});
        // Preflight all pages before changing anything.
        let panelConfig = await request('core/config/get',Buffer.from([0]),'core/config/state');
        const inventory = await request('core/hardware/get',Buffer.from([0]),'core/hardware/state');
        for (const [page,view] of pages) {
            assert(page <= panelConfig[1],`Pagina ${page} bestaat nog niet in core/config`);
            if (page === 0) encode(page, view, panelConfig[1]);
            if (view.buttons) patchButtons(panelConfig,page,view,inventory);
        }
        const report=[];
        for (const [page,view,wire] of pages) {
            if(mode==='update') {
                assert(!view.buttons,'update verandert alleen losse schermobjecten; gebruik apply voor knoppen');
                for(const o of view.objects) {
                    const ack=await request('core/main/object/set',update(page,o),'core/main/object/ack',b=>b[0]===page&&b[1]===o.id);
                    assert.deepEqual([...ack],[page,o.id,0]);
                }
            } else {
                if(mode==='apply') {
                    const ack=await request('core/main/set',wire,'core/main/ack',b=>b[0]===page);
                    assert.deepEqual([...ack],[page,0]);
                }
                const state=await request('core/main/get',Buffer.from([page]),'core/main/state',b=>b[1]===page);
                assert.deepEqual(state,wire);
                if(view.buttons) {
                    const next=patchButtons(panelConfig,page,view,inventory);
                    if(mode==='apply'&&!next.equals(panelConfig)) {
                        const ack=await request('core/config/set',next,'core/config/ack');
                        assert.deepEqual([...ack],[0]);
                        panelConfig=await request('core/config/get',Buffer.from([0]),'core/config/state');
                    }
                    assert.deepEqual(panelConfig,next);
                }
            }
            report.push({page,objects:view.objects.length,bytes:wire.length,mode});
        }
        console.log(JSON.stringify(report,null,2));
    } finally { await client.endAsync(true); }
}
module.exports={encode,encodeObject,update,patchButtons};
if(require.main===module) main().catch(e=>{console.error(e.message);process.exitCode=1;});
