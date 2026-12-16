'use strict';

const {isIP} = require('net');
const fetch = require('./StudioFetch');

const DRIVER_ID = 'homey:app:com.bluesound:bluesound';
const supports = (device, capabilityId) => device.driverId === DRIVER_ID && capabilityId === 'volume_set';

async function readVolume(device, request = fetch) {
  const {address, port = 11000} = device.settings || {};
  const ipVersion = typeof address === 'string' ? isIP(address) : 0;
  const portNumber = Number(port);
  if (!ipVersion || !Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    throw new Error('De Bluesound-speler heeft geen geldig IP-adres of poortnummer in Homey.');
  }
  const host = ipVersion === 6 ? `[${address}]` : address;
  try {
    // BluOS returns the current 0–100 level in the body. The db attribute is a different scale.
    const response = await request(`http://${host}:${portNumber}/Volume`, {timeout:3000, size:4096, redirect:'error'});
    if (!response.ok) throw new Error('Volume ophalen mislukt.');
    const match = (await response.text()).match(/^\s*(?:<\?xml[^?]*\?>\s*)?<volume(?:\s[^>]*)?>\s*(\d{1,3})\s*<\/volume>\s*$/i);
    if (!match || Number(match[1]) > 100) throw new Error('Ongeldige volumewaarde.');
    return Number(match[1]) / 100;
  } catch {
    throw new Error('Het actuele volume is niet beschikbaar. Controleer of de Bluesound-speler bereikbaar is.');
  }
}

module.exports = {DRIVER_ID, readVolume, supports};
