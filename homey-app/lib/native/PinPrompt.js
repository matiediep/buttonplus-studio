'use strict';

const Pages = require('../../settings/device-pages');
const {iconCode} = require('./encode-views');

const MIN_BUILD = 299, LOCKOUT_BUILD = 305, ATTENTION_BUILD = require('../../settings/design-support').features.pinAttention.firmware;
const lockoutFirmwareError='Voor een instelbare PIN-blokkade is paneelfirmware 0.3.305 of nieuwer nodig.';
const OPEN = 'core/pin/open', ACK = 'core/pin/ack', RESULT = 'core/pin/result';
const outcomes = ['', 'cancelled', 'test_passed', 'expired', 'accepted'];
const idPattern = /^[a-zA-Z0-9._-]{1,48}$/;
const iconPattern = /^[a-z0-9-]{1,32}$/;
const languages = {nl:0, en:1, fr:2};
const messages = {nl:'Voer je pincode in', en:'Enter your PIN', fr:'Saisissez votre code PIN'};

/** Encodes bounded UTF-8 for panel display or audit fields. */
function field(value, max) {
  if (typeof value !== 'string' || /[\p{Cc}]/u.test(value) || Buffer.byteLength(value) > max)
    throw new Error('Controleer de lengte van de PIN-schermtekst en namen.');
  return Buffer.from(value);
}

/** Builds the shared prompt for placed credentials or transient automation PINs. */
function prompt({title, instruction, icon='', seconds=30, codes, credentials, background='#131313',
  text='#F3F1EC', language='nl', allowCancel=true, firmwareBuild=LOCKOUT_BUILD,
  attempts, lockoutMinutes, attention=false}) {
  if(typeof attention!=='boolean')throw new Error('Controleer de aandachtsmelding.');
  if(attention&&!(firmwareBuild>=ATTENTION_BUILD))
    throw new Error('Voor een aandachtsmelding is paneelfirmware 0.3.386 of nieuwer nodig.');
  const configurable=firmwareBuild>=LOCKOUT_BUILD;
  if(!configurable&&(attempts!==undefined||lockoutMinutes!==undefined))
    throw new Error(lockoutFirmwareError);
  const limit=attempts===undefined?Pages.pinLockoutDefaults.attempts:attempts;
  const minutes=lockoutMinutes===undefined?Pages.pinLockoutDefaults.minutes:lockoutMinutes;
  if(![limit,minutes].every(Pages.pinLockoutValueValid))
    throw new Error('Vul voor de PIN-blokkade een geheel getal van 1 tot 255 in.');
  const titleBytes = field(instruction || messages[language] || messages.en, 80);
  const labelBytes = field(title, 80);
  if (!titleBytes.length || typeof icon !== 'string' || icon && (!iconPattern.test(icon) || iconCode(icon)<0) ||
      !Number.isInteger(seconds) || seconds<1 || seconds>180 || typeof allowCancel !== 'boolean')
    throw new Error('Controleer het PIN-scherm, het icoon en de duur van 1–180 seconden.');
  let entries;
  if (credentials) {
    if (!Pages.pinCredentialsValid(credentials) || !credentials.length)
      throw new Error('Stel eerst ten minste één pincode in bij het paneel.');
    entries = credentials.map(({length,salt,hash,name}) =>
      [Buffer.of(length), Buffer.from(salt+hash,'hex'), Buffer.of(Buffer.byteLength(name)), field(name,48)]);
  } else {
    const rows = Array.isArray(codes) ? codes.map(code => typeof code === 'string' ? {code,name:''} : code) : null;
    if (!Pages.pinCodesValid(rows?.map(row=>row?.code))) throw new Error('Gebruik één tot acht unieke pincodes van 3 tot 6 cijfers.');
    entries = rows.map(({code,name=''}) => {
      const label = field(name,48);
      return [Buffer.of(code.length), Buffer.from(code), Buffer.of(label.length), label];
    });
  }
  const iconBytes = Buffer.from(icon);
  return Buffer.concat([Buffer.of(configurable?3:2,seconds,entries.length,titleBytes.length,iconBytes.length,languages[language]??1),
    Buffer.from(background.slice(1),'hex'),Buffer.from(text.slice(1),'hex'),
    Buffer.of(labelBytes.length,(attention?4:Number(allowCancel))|(credentials?2:0)),
    ...(configurable?[Buffer.of(limit,minutes)]:[]),titleBytes,iconBytes,labelBytes,...entries.flat()]);
}

/** Encodes an automation request, preserving the caller's correlation ID. */
function request({id,...options}) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw new Error('Kies een geldige PIN-aanvraag-ID.');
  return Buffer.concat([Buffer.of(id.length),Buffer.from(id),prompt(options)]);
}

/** Validates and decodes terminal events without returning any PINs. */
function result(payload) {
  if (!Buffer.isBuffer(payload) || payload.length<2) return null;
  if (payload[0] !== 255) {
    const id = payload.subarray(1).toString('latin1');
    return payload[0]<4 && outcomes[payload[0]] && idPattern.test(id) ? {id,outcome:outcomes[payload[0]]} : null;
  }
  if (payload.length<5) return null;
  const [,status,idSize,nameSize,titleSize] = payload;
  if (![1,3,4].includes(status) || idSize>48 || nameSize>48 || titleSize>80 ||
      payload.length!==5+idSize+nameSize+titleSize || (!idSize || nameSize) && status!==4) return null;
  const id = payload.subarray(5,5+idSize).toString('latin1');
  if (id && !idPattern.test(id)) return null;
  return {id,outcome:outcomes[status],name:payload.subarray(5+idSize,5+idSize+nameSize).toString(),
    title:payload.subarray(5+idSize+nameSize).toString()};
}

/** Builds one protected navigation entry using the panel settings and destination name. */
function route(state,link,button,gesture,destination,language,panel,firmwareBuild) {
  const template = Pages.resolve(state,link.pin.templateId);
  const look = Pages.templateStyle(template,state);
  let title = panel.pages.find(page=>page.id===link.page)?.name || '';
  while (Buffer.byteLength(title)>80) title=Array.from(title).slice(0,-1).join('');
  const icon = template.buttonIcon || 'lock';
  const credentials = panel.pinSettings?.credentials;
  const codes = credentials?.length ? undefined : link.pin.codes;
  const length = Pages.panelPinLength(panel.pinSettings);
  if (credentials?.some(row=>row.length!==length) || (length!==undefined && codes?.some(code=>code.length!==length)))
    throw new Error('Kies in Paneelinstellingen één PIN-lengte en vervang pincodes met een andere lengte.');
  if (codes?.some(code=>code.length>6)) {
    if(link.pin.attention)throw new Error('Gebruik pincodes van 3 tot 6 cijfers voor een aandachtsmelding.');
    if(template.pinAttempts!==undefined||template.pinLockoutMinutes!==undefined)
      throw new Error('Gebruik pincodes van 3 tot 6 cijfers voor een instelbare PIN-blokkade.');
    const titleBytes=field(title,80);
    const iconBytes=Buffer.from(iconCode(icon)>=0?icon:'');
    const body=Buffer.concat([Buffer.of(1,30,codes.length,titleBytes.length,iconBytes.length,languages[language]??1),
      Buffer.from(look.background.slice(1),'hex'),Buffer.from(look.text.slice(1),'hex'),titleBytes,iconBytes,
      ...codes.map(code=>Buffer.concat([Buffer.of(code.length),Buffer.from(code)]))]);
    return Buffer.concat([Buffer.of(body.length,button,gesture,destination),body]);
  }
  const body = prompt({title,instruction:panel.pinSettings?.instruction || template.pinInstruction,
    icon:iconCode(icon)>=0?icon:'',credentials:codes?undefined:credentials,codes,
    background:look.background,text:look.text,language,firmwareBuild,
    attention:link.pin.attention,attempts:template.pinAttempts,lockoutMinutes:template.pinLockoutMinutes});
  const header = Buffer.of(0,button,gesture,destination,body.length&255,body.length>>8);
  return Buffer.concat([header,body]);
}

module.exports={MIN_BUILD,LOCKOUT_BUILD,OPEN,ACK,RESULT,request,result,route};
