'use strict';

const Homey = require('homey');
const defaults = require('./defaults');

module.exports = class BatteryDriver extends Homey.Driver {
    onPairListDevices() {
        return Object.entries(defaults).map(([id, settings]) => ({
            name: `Studio Testaccu ${id}`,
            data: { id },
            settings,
        }));
    }
};
