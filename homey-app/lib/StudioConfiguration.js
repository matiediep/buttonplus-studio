 'use strict';
const schema = require('../settings/config-schema');
const {validHomeReturnSeconds} = require('../settings/device-pages');
const {automatic,base:baseLanguage} = require('../settings/date-time-language');
const {DEFAULT_SERVER,validateServer} = require('./native/panel-clock');
const check = (ok,message) => { if (!ok) throw new Error(message); };
function dateTime(homey) {
  return {
    ...automatic(baseLanguage(homey.i18n?.getLanguage?.()),homey.clock?.getTimezone()||'UTC'),
    ntpServer:homey.settings.get('studioDateTime')?.ntpServer??DEFAULT_SERVER,
  };
}
function restoreNtpServer(panels, dateTime) {
  if (dateTime?.ntpServer===undefined) return;
  const server=validateServer(dateTime.ntpServer);
  for(const panel of panels)panel.ntpServer??=server;
}
function validatePanel(panel) {
  if (panel.ntpServer !== undefined) panel.ntpServer=validateServer(panel.ntpServer);
  if (panel.brightness !== undefined) check(Number.isInteger(panel.brightness) && panel.brightness>=0 && panel.brightness<=100, 'Helderheid moet tussen 0 en 100 procent liggen.');
  if (panel.homeReturnSeconds !== undefined)
    check(validHomeReturnSeconds(panel.homeReturnSeconds), 'Vul een heel aantal seconden tussen 0 en 86400 in.');
  if (panel.standby !== undefined) {
    const {standby} = panel;
    check(standby && typeof standby === 'object' && !Array.isArray(standby) &&
      typeof standby.scheduled === 'boolean' && typeof standby.idle === 'boolean' &&
      [standby.start, standby.end].every(time => typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)),
    'Ongeldige slaapstandinstellingen.');
    check(!standby.scheduled || standby.start !== standby.end, 'Kies een verschillende begin- en eindtijd.');
  }
  const settings=panel.deviceSettings;
  if (settings === undefined) return;
  check(settings && typeof settings==='object' && !Array.isArray(settings),'Ongeldige paneelinstellingen.');
  for (const [id,value] of Object.entries(settings)) {
    if (id==='displayButtonEvents') continue; // Old drafts and backups can still include this key.
    const field=schema.find(f=>f.id===id);check(field,'Onbekende paneelinstelling.');
    if(field.type==='checkbox')check(typeof value==='boolean','Ongeldige schakelaar.');
    if(field.type==='number')check(Number.isFinite(value) && (field.min===undefined||value>=field.min) && (field.max===undefined||value<=field.max),'Ongeldige waarde voor '+field.label+'.');
    if(field.type==='dropdown')check(field.values.some(v=>v.id===value),'Ongeldige keuze voor '+field.label+'.');
    if(id==='langCode')check(typeof value==='string' && /^[a-z]{2}$/.test(value),'Gebruik een taalcode van twee letters, bijvoorbeeld nl.');
  }
}
function validateBrightness(settings) {
  if(settings.autoBrightnessEnabled)check(settings.autoBrightnessBrightLuminance>settings.autoBrightnessDimLuminance,'De heldere lichtsterkte moet hoger zijn dan de donkere lichtsterkte.');
}
function brokersFromInput(incoming,current) {
  check(Array.isArray(incoming) && incoming.length<=10,'Maximaal tien extra MQTT-servers.');
  const protectedItems=current.filter(b=>b.protected || b.brokerid==='homey');
  const seen=new Set(['homey',...protectedItems.map(b=>b.brokerid.toLowerCase())]);
  return [...protectedItems,...incoming.map(b=>{
    check(b && typeof b.brokerid==='string' && /^[a-zA-Z0-9_-]{1,40}$/.test(b.brokerid),'Gebruik een unieke servernaam met letters, cijfers, - of _.');
    check(!seen.has(b.brokerid.toLowerCase()),'Dubbele of gereserveerde MQTT-servernaam.');seen.add(b.brokerid.toLowerCase());
    let url;try {url=new URL(b.url)}catch(e){throw new Error('Gebruik een MQTT-adres zoals mqtt://192.168.1.10.');}
    check(['mqtt:','mqtts:'].includes(url.protocol) && url.hostname && !url.port && !url.username && !url.password && !url.search && !url.hash && (!url.pathname||url.pathname==='/'),'Gebruik alleen mqtt:// of mqtts:// met een hostnaam; vul de poort apart in.');
    check(Number.isInteger(b.port)&&b.port>=1&&b.port<=65535,'Ongeldige MQTT-poort.');
    check(Number.isInteger(b.wsport)&&b.wsport>=0&&b.wsport<=65535,'Ongeldige WebSocket-poort.');
    check(typeof b.enabled==='boolean','Ongeldige MQTT-schakelaar.');
    check(typeof b.username==='string'&&b.username.length<=200 && typeof b.password==='string'&&b.password.length<=500,'Ongeldige MQTT-inloggegevens.');
    const old=current.find(x=>x.brokerid===b.brokerid);
    const password=b.clearPassword?'':b.password||old?.password||'';
    check(!password||b.username,'Vul een gebruikersnaam in bij het wachtwoord.');
    return {brokerid:b.brokerid,url:b.url.replace(/\/$/,''),port:b.port,wsport:b.wsport,enabled:b.enabled,protected:false,username:b.username,password};
  })];
}
module.exports={dateTime,restoreNtpServer,schema,validatePanel,validateBrightness,brokersFromInput};
