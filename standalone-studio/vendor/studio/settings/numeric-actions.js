/* Numeric button actions share units and validation between Studio and Homey. */
(function(root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.NumericActions = model;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const isType = type => type === 'adjust' || type === 'set';

  function parse(action) {
    if (typeof action !== 'string') return null;
    const parts = action.split('|');
    const [type, deviceId, capabilityId, amount] = parts;
    if (parts.length !== 4 || !isType(type) || !deviceId || !capabilityId || !amount?.trim()) return null;
    const value = Number(amount);
    if (!Number.isFinite(value) || (type === 'adjust' && value === 0)) return null;
    return {type, deviceId, capabilityId, value};
  }

  function holdAdjustment(action, step) {
    const numeric = parse(action);
    if (numeric?.type !== 'adjust' || !Number.isFinite(step) || step <= 0) return null;
    return {...numeric, value:Math.sign(numeric.value) * step};
  }

  function supports(capability, type) {
    return capability?.type === 'number' && capability.setable === true
      && (type !== 'adjust' || capability.getable === true || Boolean(capability.relative));
  }

  const relativeCardId = (deviceId, capabilityId) => `homey:device:${deviceId}:${capabilityId}_relative`;

  function relativeRange(card, capabilityId) {
    const [arg] = card?.args || [];
    if (card?.deprecated || card?.args?.length !== 1 || arg?.name !== capabilityId || arg.type !== 'range'
      || !Number.isFinite(arg.min) || !Number.isFinite(arg.max) || arg.min >= 0 || arg.max <= 0) return null;
    return {min:arg.min,max:arg.max};
  }

  function scale(capability) {
    const id = capability.id?.split('.')[0];
    return ['volume_set','dim','windowcoverings_set','windowcoverings_tilt_set','light_saturation'].includes(id)
      || (capability.units === '%' && capability.min === 0 && capability.max === 1) ? 100 : 1;
  }

  function nextValue(action, capability) {
    if (!supports(capability, action.type)) throw new Error('Deze apparaatfunctie kan niet worden aangepast.');
    const factor = scale(capability);
    if (action.type === 'adjust' && !Number.isFinite(capability.value)) {
      throw new Error('De actuele waarde is niet beschikbaar.');
    }
    const value = action.value / factor + (action.type === 'adjust' ? capability.value : 0);
    if (!Number.isFinite(value)) throw new Error('Ongeldige doelwaarde.');
    if(action.type==='adjust'&&capability.id?.split('.')[0]==='light_hue')return ((value%1)+1)%1;
    const min = Number.isFinite(capability.min) ? capability.min : factor === 100 ? 0 : -Infinity;
    const max = Number.isFinite(capability.max) ? capability.max : factor === 100 ? 1 : Infinity;
    return Math.max(min, Math.min(max, Number(value.toPrecision(12))));
  }

  return {isType, parse, holdAdjustment, supports, scale, nextValue, relativeCardId, relativeRange};
});
