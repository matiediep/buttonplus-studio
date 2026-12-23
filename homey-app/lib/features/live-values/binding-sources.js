'use strict';

const DevicePages=require('../../../settings/device-pages');
const SystemValues=require('../../../settings/system-values');
const OpenMeteo=require('../../OpenMeteo');
const WeatherTemplates=require('../../../settings/weather-templates');

/** Classifies sources used by subscriptions and the placement replay. */
const isEnergyValue = binding => DevicePages.isEnergyValueFormat(binding.item?.valueFormat)||
  binding.source.startsWith(DevicePages.energyFlowId+'|');
const isSystemValue = binding => binding.source.startsWith('studio-car|remaining:') || binding.source.startsWith(SystemValues.id + '|') || isPolledSource(binding.source);
const bindingSources=binding=>[...DevicePages.derivedSources(binding.source),binding.carGoal,
  binding.valueMedia?.meter?.reference,...Object.values(binding.lampColor||{})].filter(Boolean);
const isClock = ({source}) => source.startsWith('studio-car|remaining:') || SystemValues.isClockSource(source);
const isBatterySource=source=>source.startsWith(DevicePages.batteryId+'|');
const isPolledSource=source=>DevicePages.isPriceSource(source)||source===DevicePages.gridPowerSource||isBatterySource(source)||OpenMeteo.isSource(source)||WeatherTemplates.isHomeyAppSource(source)||WeatherTemplates.isHistorySource(source);
const isMediaGroupSource=source=>source.startsWith('studio-media-group|');

module.exports={isEnergyValue,isSystemValue,bindingSources,isClock,isBatterySource,isPolledSource,isMediaGroupSource};
