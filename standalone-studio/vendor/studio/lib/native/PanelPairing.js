'use strict';

const {isIPv4} = require('node:net');
const PANEL = /^[a-f0-9]{6}$/;
const SHORT_PAIR_CODE = /^[0-9A-HJKMNP-TV-Z]{5}$/;
const SPAKE_SHARE = /^04[a-f0-9]{128}$/;
const CHALLENGE = /^[a-f0-9]{32}$/;

function pairCode(value) {
  const code = String(value || '').toUpperCase().replace(/[\s-]/g,'');
  if(!SHORT_PAIR_CODE.test(code)) throw new Error('Voer de installatiecode in die op het paneel staat.');
  return code;
}

async function pairingRequest(address, options = {}) {
  if(!isIPv4(address)) throw new Error('Gebruik het lokale IPv4-adres op het paneel.');
  return require('../StudioFetch')('http://'+address+':8081/studio/pair',{
    timeout:3500,size:1024,redirect:'error',...options,
  });
}

async function pairingIdentity(address,options) {
  const response=await pairingRequest(address,options);
  if(!response.ok) throw new Error('Open de beveiligde koppelmodus op het paneel.');
  const panel=await response.json();
  if(!PANEL.test(panel.id) || !/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/.test(panel.mac) ||
    !panel.mac.replace(/:/g,'').endsWith(panel.id) || !CHALLENGE.test(panel.challenge) ||
    !SPAKE_SHARE.test(panel.spake2) ||
    !['ready','checking','failed','saved'].includes(panel.state))
    throw new Error('De beveiligde paneelidentiteit is ongeldig.');
  return panel;
}

async function provisionPairing(address, panel, code, configuration) {
  const pairing = require('./PairingSpake').encryptShortPairing(panel, pairCode(code), configuration);
  const response = await pairingRequest(address, {
    method: 'POST', headers: {'Content-Type':'application/octet-stream'}, body: pairing.body,
  });
  if(response.status===403)
    throw new Error('De installatiecode is onjuist of verlopen. Druk twee keer kort op CONFIG voor een nieuwe code.');
  if(response.status!==202)throw new Error('Het paneel weigert de beveiligde koppeling.');
  if (!pairing.confirm((await response.json()).confirmation))
    throw new Error('De bevestiging van de beveiligde paneelkoppeling is ongeldig.');
}
// Only the pairing service is available on an unpaired Studio panel. A timeout
// or a failed HTTP response does not establish that the command port is closed.
async function confirmUnpaired(address, fetch=require('../StudioFetch')) {
  if (!isIPv4(address)) return false;
  try {
    await fetch('http://'+address+':8082/buttonplus/v1/challenge',{
      timeout:1800,size:1024,redirect:'error',
    });
    return false;
  } catch (error) {
    return error.code==='ECONNREFUSED';
  }
}

module.exports={pairingIdentity, provisionPairing, pairCode, confirmUnpaired};
