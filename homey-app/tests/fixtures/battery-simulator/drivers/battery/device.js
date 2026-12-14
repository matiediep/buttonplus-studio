'use strict';

const Homey = require('homey');
const defaults = require('./defaults');
const capacityKey = 'measure_battery_capacity';

module.exports = class BatteryDevice extends Homey.Device {
    async onInit() {
        if (!this.hasCapability(capacityKey)) {
            const capacity = this.getSetting(capacityKey) || defaults[this.getData().id]?.[capacityKey];
            if (capacity) await this.setSettings({ [capacityKey]: capacity });
            await this.addCapability(capacityKey);
        }
        await this.applyReadings(this.getSettings());
    }

    async onSettings({newSettings}) {
        await this.applyReadings(newSettings);
    }

    async applyReadings(settings) {
        await Promise.all(this.getCapabilities().map(capability =>
            this.setCapabilityValue(capability, settings[capability] ?? null)));
    }
};
