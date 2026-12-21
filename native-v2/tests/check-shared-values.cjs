'use strict';

const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const mqtt = require('../../homey-app/node_modules/mqtt');
const {encode: buttons} = require('../tools/apply-button-views.cjs');
const {encode: main} = require('../tools/apply-main-view.cjs');

async function test() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-values-'));
    let publisher, subscriber;
    try {
        const text = {type: 'text', x: 0, y: 0, width: 120, height: 40, size: 'auto', color: '#FFFFFF'};
        const bound = {...text, valueId: 42, text: '—'};
        const stops = [ {value: 5, color: '#0000FF'}, {value: 16, color: '#00FF00'},
            {value: 21, color: '#FFA000'}, {value: 23, color: '#FF0000'} ];
        const colorScale = {valueId: 42, stops};
        const icon = {...text, type: 'icon', icon: 'sun', x: 120, width: 40, colorScale};
        const weather = require('../examples/button-views-weather.json').pages[1]['03'].objects[0];
        const options = weather.options.map(choice => ({...choice,
            icon: {zonnig:'weather-clear-day',zware_regen:'weather-heavy-rain'}[choice.value] ?? choice.icon}));
        const media = {...weather, options: [...options, {value: 'voorbeeld_afbeelding', image: 'landscape'}]};
        assert.throws(() => buttons(1, {3: {type: 5, objects: [
            {...media, options: [media.options[0], media.options[0]]},
        ]}}));
        const displayRule = {...weather,valueId:51,fallback:{mode:'text'},options:[
            {value:'ok',icon:'sun',color:'#00FF00'},
            {value:'alarm',icon:'sun',color:'#FF0000'},
            {value:'uit',hidden:true},
            {value:'stop',mode:'text',text:'Storing'},
        ]};
        const button = {type: 5, objects: [bound, icon, {...bound, y: 40, colorScale}, media]};
        assert.throws(() => buttons(1, {3: {type: 5, objects: [
            {...icon, colorScale: {valueId: 42, stops: [...stops].reverse()}},
        ]}}));
        for (const page of [1, 2]) {
            fs.writeFileSync(path.join(dir, `buttons${page}.bin`), buttons(page, {3: button, 4: {...button,objects:[...button.objects.slice(0,3),displayRule]}}));
            const dashboard = require('../examples/main-view-color-scales.json').pages[1];
            fs.writeFileSync(path.join(dir, `main${page}.bin`), main(page, {
                ...dashboard, objects: [...dashboard.objects, {...media, id: 10}, {...displayRule, id:11}],
            }));
        }
        const base = ['-std=c11', '-Itests/host', '-Imain'];
        function cc(args) {
            const result = spawnSync('cc', [...base, ...args], {cwd: path.join(__dirname, '..'), stdio: 'inherit'});
            assert.equal(result.status, 0);
        }
        const stubs = path.join(dir, 'stubs.o'), binary = path.join(dir, 'test');
        cc(['-Dmain=button_toggle_test', '-c', 'tests/button-toggle.c', '-o', stubs]);
        cc(['tests/shared-values.c', 'main/shared_values.c', 'main/button_views.c','main/button_view_format.c', 'main/main_views.c','main/main_view_format.c','main/panel_clock.c',
            'main/panel_core.c','main/panel_navigation.c','main/panel_buttons.c','main/panel_pin.c','main/panel_lighting.c','main/panel_device_page.c','main/panel_media_overview.c','main/panel_incidents.c','main/panel_notifications.c','main/panel_incidents_render.c','main/panel_http_incidents.c','main/startup_lights.c', 'main/panel_model.c', 'tests/host/design-stub.c', stubs, ...(process.platform==='darwin'?[]:['-lcrypto']), '-o', binary]);

        const password = fs.readFileSync(path.join(__dirname, '../../mqtt-demo/.env'), 'utf8')
            .match(/^MQTT_PASSWORD=(.*)$/m)?.[1];
        assert(password, 'Configureer de Docker MQTT-broker');
        const connection = {username: 'studio', password, reconnectPeriod: 0, connectTimeout: 5000};
        subscriber = await mqtt.connectAsync('mqtt://127.0.0.1:18884', connection);
        publisher = await mqtt.connectAsync('mqtt://127.0.0.1:18884', connection);
        const topic = `buttonplus/test-${randomBytes(5).toString('hex')}/core/values/set`;
        await subscriber.subscribeAsync(topic, {qos: 1});
        function encodeValue(text, id = 42) {
            const value = Buffer.from(text);
            return Buffer.concat([Buffer.from([id, value.length]), value]);
        }
        const packet = encodeValue('21,6 °C');
        const received = [];
        for (const message of [packet, packet, Buffer.from([42, 1, 0xff]),
            encodeValue("23,7 °C"), encodeValue("-5 °C"), encodeValue("16 °C"), encodeValue("Onbekend"),
            encodeValue("60 %", 43), encodeValue("1500 W", 44),
            ...['zonnig', 'bewolkt', 'zwaar_bewolkt', 'regen', 'zware_regen', 'voorbeeld_afbeelding', 'onbekend']
                .map(value => encodeValue(value, 50)),
            ...['ok','alarm','uit','stop','anders'].map(value=>encodeValue(value,51))]) {
            const next = new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('Geen update via Docker-broker ontvangen')), 5000);
                subscriber.once('message', (name, payload) => {
                    clearTimeout(timer);
                    if (name !== topic) return reject(new Error('Onverwacht topic'));
                    resolve(payload);
                });
            });
            await publisher.publishAsync(topic, message, {qos: 1});
            const bytes = await next;
            assert.deepEqual(bytes, message);
            received.push(Buffer.from([bytes.length]), bytes);
        }
        const result = spawnSync(binary, [dir], {input: Buffer.concat(received), encoding: 'utf8'});
        assert.equal(result.status, 0, result.stderr);
        console.log(result.stdout.trim());
    } finally {
        await Promise.all([subscriber?.endAsync(true), publisher?.endAsync(true)]);
        fs.rmSync(dir, {recursive: true, force: true});
    }
}

test().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
