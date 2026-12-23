'use strict';

const colors = require('./notification-colors.json');

const operations = {
  upsert_notification: 1,
  remove_notification: 2,
  block_notification_color: 3,
  unblock_notification_color: 4,
};
const minimumFirmware = 328;
const expiryFirmware = 329;
const popupFirmware = 388;

/** Choose the oldest panel protocol that represents the requested notification. */
function notificationFirmware(action, fields) {
  if (action !== 'upsert_notification') return minimumFirmware;
  if (fields.display_mode === 'popup') return popupFirmware;
  return fields.duration_seconds || fields.expires_at !== undefined ? expiryFirmware : minimumFirmware;
}
const errors = [
  '',
  'Het paneel heeft de notificatieopdracht afgewezen.',
  'Dit paneel heeft al 12 notificaties van deze controller.',
  'Het paneel kon de notificatieopdracht niet bewaren.',
  'Het paneel bevestigt de nieuwe firmware nog.',
];

/** Encodes the notification operation shared by Homey and Studio Desktop. */
function encodeNotification(action, {notification_id, text, color, duration_minutes, expires_at, display_mode = 'banner', duration_seconds = 0}, now = Date.now()) {
  const operation = Object.hasOwn(operations, action) ? operations[action] : undefined;
  if (!operation) throw new Error('Onbekende notificatieopdracht.');
  const palette = colors.indexOf(color);
  if (operation <= 2) {
    const id = typeof notification_id === 'string' ? notification_id.trim() : '';
    if (!/^[a-z0-9][a-z0-9_.:-]{0,39}$/i.test(id)) throw new Error('Gebruik een geldig notificatie-ID van maximaal 40 tekens.');
    if (operation === 2) return Buffer.concat([Buffer.of(operation, id.length), Buffer.from(id, 'ascii')]);
    if (!['banner', 'popup'].includes(display_mode)) throw new Error('Kies een balk of een pop-up.');
    if (!Number.isInteger(duration_seconds) || duration_seconds < 0 || duration_seconds > 172800 ||
        (duration_seconds && expires_at !== undefined))
      throw new Error('Gebruik een duur van 0 tot 172800 hele seconden.');
    if (duration_seconds) expires_at = Math.floor(now / 1000) + duration_seconds;
    const popup = display_mode === 'popup';
    const header = Buffer.concat([Buffer.of(popup ? 6 : expires_at !== undefined ? 5 : operation, id.length), Buffer.from(id, 'ascii')]);
    const message = typeof text === 'string' ? text.trim() : '';
    const bytes = Buffer.from(message, 'utf8');
    if (!message || bytes.length > 88 || [...message].some(c => c.charCodeAt(0) < 32 || c === '\x7f') ||
        !message.isWellFormed()) throw new Error('Gebruik notificatietekst van 1 tot 88 UTF-8-bytes zonder stuurtekens.');
    if (palette < 0) throw new Error('Kies een kleur uit de notificatiekleuren.');
    if (expires_at === undefined)
      return Buffer.concat([header, Buffer.of(palette), ...(popup ? [Buffer.alloc(4)] : []), bytes]);
    if (!Number.isInteger(expires_at) || expires_at <= now / 1000 || expires_at > now / 1000 + 172800)
      throw new Error('Gebruik een geldige vervaltijd binnen twee dagen.');
    const deadline = Buffer.alloc(4);
    deadline.writeUInt32LE(expires_at);
    return Buffer.concat([header, Buffer.of(palette), deadline, bytes]);
  }
  if (palette <= 0) throw new Error('Kies een blokkeerbare notificatiekleur.');
  if (operation === 4) return Buffer.of(operation, palette);
  const minutes = duration_minutes ?? 0;
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 43200)
    throw new Error('Kies een duur in gehele minuten tussen 0 en 43200.');
  const payload = Buffer.alloc(6);
  payload[0] = operation;
  payload[1] = palette;
  payload.writeUInt32LE(minutes ? Math.floor(now / 1000) + minutes * 60 : 0xffffffff, 2);
  return payload;
}

/** Checks whether the paired panel recognizes notification commands. */
function supportsNotifications(version, minimum = minimumFirmware) {
  return Number(/^0\.3\.(\d+)$/.exec(version)?.[1]) >= minimum;
}

module.exports = {encodeNotification, supportsNotifications, errors, operations, minimumFirmware, expiryFirmware, notificationFirmware};
