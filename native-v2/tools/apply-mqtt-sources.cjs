'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mqtt = require('../../homey-app/node_modules/mqtt');

async function main() {
    const [filename] = process.argv.slice(2);
    assert(filename, 'Gebruik apply-mqtt-sources.cjs BESTAND.json');
    const config = JSON.parse(fs.readFileSync(filename, 'utf8'));
    assert(Array.isArray(config.brokers) && Array.isArray(config.bindings), 'Geef brokers en bindings op');
    const wire = JSON.stringify(config);
    assert(Buffer.byteLength(wire) <= 3072, 'Gebruik maximaal 3072 bytes voor de bronconfiguratie');
    const panel = process.env.BUTTONPLUS_MQTT_PANEL_ID;
    assert(/^[a-f0-9]{6}$/i.test(panel ?? ''), 'Stel BUTTONPLUS_MQTT_PANEL_ID in');
    assert(process.env.MQTT_URL, 'Stel MQTT_URL in op de beheerbroker');
    const topic = `buttonplus/${panel.toLowerCase()}/core/sources`;
    const client = mqtt.connect(process.env.MQTT_URL, {
        username: process.env.MQTT_USERNAME,
        password: process.env.MQTT_PASSWORD,
        reconnectPeriod: 0,
        connectTimeout: 5000,
    });
    try {
        await new Promise((resolve, reject) => { client.once('connect', resolve); client.once('error', reject); });
        await client.subscribeAsync(topic + '/ack', {qos:1});
        const status = await new Promise((resolve, reject) => {
            function finish(error, result) {
                clearTimeout(timer);
                client.off('message', receive);
                if (error) reject(error); else resolve(result);
            }
            function receive(name, data, packet) {
                if (name === topic + '/ack' && !packet.retain && data.length === 1) finish(null, data[0]);
            }
            const timer = setTimeout(() => finish(new Error('Geen bevestiging van de Button+')), 9000);
            client.on('message', receive);
            client.publishAsync(topic + '/set', wire, {qos:1}).catch(finish);
        });
        assert.equal(status, 0, status === 1 ? 'De firmware heeft de bronconfiguratie geweigerd' :
            'De firmware kon de bronconfiguratie niet opslaan of laden');
        console.log(JSON.stringify({brokers:config.brokers.length, bindings:config.bindings.length}));
    } finally {
        await client.endAsync(true);
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
