'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mqtt = require('../../homey-app/node_modules/mqtt');

const [mode, outputDir] = process.argv.slice(2);
assert(['roundtrip', 'after-restart'].includes(mode) && outputDir,
    'Gebruik check-panel-mqtt.cjs roundtrip|after-restart UITVOERMAP');
const password = fs.readFileSync(path.join(__dirname, '../../mqtt-demo/.env'), 'utf8')
    .split(/\r?\n/).find(line => line.startsWith('MQTT_PASSWORD='))
    ?.slice('MQTT_PASSWORD='.length);
const base = 'buttonplus/a63fe4';
const core = `${base}/core`;
const client = mqtt.connect('mqtt://127.0.0.1:18884', {
    username: 'studio', password, reconnectPeriod: 0, connectTimeout: 5000,
});

function expect(topic, action, matches = () => true) {
    return new Promise((resolve, reject) => {
        function done(error, data) {
            clearTimeout(timer);
            client.off('message', onMessage);
            if (error) reject(error);
            else resolve(data);
        }
        function onMessage(name, data, packet) {
            if (name === topic && !packet.retain && matches(data)) done(null, data);
        }
        const timer = setTimeout(() => done(new Error(`Geen antwoord op ${topic}`)), 7000);
        client.on('message', onMessage);
        action().catch(done);
    });
}

function command(topic, payload, result, matches) {
    return expect(`${core}/${result}`,
        () => client.publishAsync(`${core}/${topic}`, payload, { qos: 1 }), matches);
}

function getConfig() {
    return command('config/get', Buffer.from([0]), 'config/state');
}

async function setConfig(data, ack = 0) {
    const response = await command('config/set', data, 'config/ack');
    assert.deepEqual(response, Buffer.from([ack]));
}

async function setPage(page, active, count) {
    const expected = Buffer.from([active, count]);
    const response = await command('page/set', Buffer.from([page]), 'page/state',
        data => data.equals(expected));
    assert.deepEqual(response, expected);
}

async function info() {
    const requestId = randomBytes(8).toString('hex');
    const response = await expect(`${base}/probe/info/result`, () => client.publishAsync(
        `${base}/probe/info/get`, JSON.stringify({ requestId }), { qos: 1 }),
    data => JSON.parse(data).requestId === requestId);
    const decoded = JSON.parse(response);
    assert.equal(decoded.firmware, '0.3.21');
    assert.equal(decoded.slot, 'app1');
    return decoded;
}

function exampleConfig(count, frontPercent) {
    const pages = Array.from({ length: count }, (_, index) => {
        const first = index === 0;
        const brightness = first ? [frontPercent, 25, 90, 50] : [20, 45, 65, 30];
        const buttons = Array.from({ length: 8 }, (_, button) => {
            const front = first ? [0, 180, 255] : [255, 56, 0];
            const rear = first ? [0, 0, 150] : [140, 0, 255];
            const navigation = button === 6 ? 1 : button === 7 ? 2 : 0;
            return [...front, ...rear, navigation | 4 | 8];
        });
        return [...brightness, ...buttons.flat()];
    });
    return Buffer.from([1, count, 255, 255, 255, ...pages.flat()]);
}

function save(name, data) {
    fs.writeFileSync(path.join(outputDir, name), data, { mode: 0o600 });
}

async function run() {
    await new Promise((resolve, reject) => {
        client.once('connect', resolve);
        client.once('error', reject);
    });
    await client.subscribeAsync([`${core}/+/state`, `${core}/config/ack`,
        `${base}/probe/info/result`], { qos: 1 });
    const stats = await info();
    const hardware = await command('hardware/get', Buffer.from([0]), 'hardware/state');
    assert.deepEqual(Array.from(hardware), [1, 15, 2, 1, 1, 1]);

    if (mode === 'roundtrip') {
        const original = await getConfig();
        save('panel-config-before.bin', original);

        const max = exampleConfig(16, original[5]);
        assert.equal(max.length, 965);
        await setConfig(max);
        assert.deepEqual(await getConfig(), max);
        await setPage(16, 16, 16);
        await setConfig(max); // QoS 1 redelivery must not reset the current page.
        const invalid = Buffer.from(max);
        invalid[5] = 101;
        await setConfig(invalid, 1);
        assert.deepEqual(await getConfig(), max);
        await setPage(255, 1, 16);

        const demo = exampleConfig(2, original[5]);
        await setConfig(demo);
        assert.deepEqual(await getConfig(), demo);
        await setPage(2, 2, 2);
        await client.publishAsync(`${core}/led/rear/set`, Buffer.from([0, 100, 255]), { qos: 1 });
        await setPage(10, 1, 2);
        await setPage(2, 2, 2);
        save('panel-demo.bin', demo);
    } else {
        const demo = fs.readFileSync(path.join(outputDir, 'panel-demo.bin'));
        assert.deepEqual(await getConfig(), demo);
        const bootPage = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Geen opgeslagen paginastatus')), 4000);
            client.on('message', function onPage(topic, data, packet) {
                if (topic !== `${core}/page/state` || !packet.retain) return;
                clearTimeout(timer);
                client.off('message', onPage);
                resolve(data);
            });
            client.subscribeAsync(`${core}/page/state`, { qos: 1 }).catch(reject);
        });
        assert.deepEqual(Array.from(bootPage), [1, 2]);
    }

    const result = { mode, hardware: Array.from(hardware), stats };
    save(`mqtt-${mode}.json`, JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ mode, hardware: result.hardware, firmware: stats.firmware,
        freeInternalBytes: stats.freeInternalBytes, totalInternalBytes: stats.totalInternalBytes,
        freePsramBytes: stats.freePsramBytes, totalPsramBytes: stats.totalPsramBytes }));
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
}).finally(() => client.endAsync(true));
