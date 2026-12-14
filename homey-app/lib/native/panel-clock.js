'use strict';

const {isIPv4} = require('node:net');
const {choices:languages,base:baseLanguage} = require('../../settings/date-time-language');

const MIN_BUILD = 129;
const DEFAULT_SERVER = 'time.cloudflare.com';
const sources = ['time','date','date-short','date-named','date-weekday','date-day','date-month','date-year'];

function validateServer(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new Error('Vul een NTP-hostnaam of IPv4-adres in.');
  const host = value.trim().toLowerCase();
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (!host) return '';
  if (host.length > 253 || (/^[0-9.]+$/.test(host) ? !isIPv4(host) :
    !host.replace(/\.$/,'').split('.').every(part=>label.test(part)))) {
    throw new Error('Vul een NTP-hostnaam of IPv4-adres in.');
  }
  return host;
}

const zoneCache = new Map();
function timezoneRules(timeZone, year) {
  const cacheKey = timeZone+'|'+year;
  if (zoneCache.has(cacheKey)) return zoneCache.get(cacheKey);
  const format = new Intl.DateTimeFormat('en',{timeZone,timeZoneName:'longOffset'});
  const offset = second => {
    const name = format.formatToParts(second*1000).find(part=>part.type==='timeZoneName').value;
    if (name==='GMT') return 0;
    const [,sign,hours,minutes] = /^GMT([+-])(\d\d):(\d\d)/.exec(name);
    return (sign==='-'?-1:1)*(Number(hours)*60+Number(minutes));
  };
  const first = Date.UTC(year,0,1)/1000;
  const last = Date.UTC(year+8,0,1)/1000;
  const initial = offset(first);
  const changes = [];
  for (let previous=first, current=initial; previous<last;) {
    const next = Math.min(previous+86400,last);
    const nextOffset = offset(next);
    if (nextOffset!==current) {
      let low=previous,high=next;
      while (high-low>1) {
        const probe=Math.floor((low+high)/2);
        if(offset(probe)===current)low=probe;else high=probe;
      }
      changes.push([high,nextOffset]);
      current=nextOffset;
    }
    previous=next;
  }
  if(zoneCache.size>=16)zoneCache.clear();
  const rules={initial,changes,last};
  zoneCache.set(cacheKey,rules);
  return rules;
}

function encodeClock(settings, values, now = new Date()) {
  const server = Buffer.from(validateServer(settings?.ntpServer));
  if(!server.length)return null;
  const {initial,changes,last}=timezoneRules(settings.timeZone,now.getUTCFullYear());
  const code = baseLanguage(settings.langCode);
  const lang = languages.findIndex(language=>language.code===code);
  const entries = values.filter(({source,item})=>item && (!item.valueFormat || item.valueFormat==='raw') &&
    source.startsWith('studio-system|')).flatMap(({id,source})=>{
      const index=sources.indexOf(source.split('|')[1]);
      return index<0 || (lang<0 && index!==0) ? [] : [[id,index+1]];
    });
  const wire=Buffer.alloc(11+server.length+6*changes.length+2*entries.length);
  wire.set([1,server.length,changes.length,entries.length,Math.max(lang,0),
    (settings.timeFormat==='T12'?1:0)|(settings.dateFormat==='2-digit'?2:0)|(settings.yearFormat==='2-digit'?4:0)|
    (Math.max(0,['short','long','2-digit','numeric'].indexOf(settings.monthFormat))<<3)|
    (Math.max(0,['none','short','long'].indexOf(settings.weekdayFormat))<<5)]);
  wire.writeInt16LE(initial,6);
  // End year is reconstructed from the same extended Unix-day horizon by the firmware.
  wire.writeUInt16LE(Math.floor(last/86400),8);
  server.copy(wire,11);
  let at=11+server.length;
  for(const [second,minutes] of changes){
    wire.writeUInt32LE(second,at);wire.writeInt16LE(minutes,at+4);at+=6;
  }
  for(const entry of entries){wire.set(entry,at);at+=2;}
  return wire;
}

function hasPanelClock(design,firmware) {
  const build=Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1]);
  if(Number.isFinite(build)&&build<MIN_BUILD)return false;
  return design?.ntpClock??(Object.hasOwn(design?.sections||{},'0b0000')||
    design?.values?.some(binding=>binding.panelLocal==='clock')===true);
}

function hasClockRecord(wire) {
  for(let offset=1;wire?.[0]===1&&offset+7<=wire.length;){
    const length=wire.readUInt32LE(offset+3);
    const end=offset+7+length;
    if(end>wire.length)return false;
    if(wire[offset]===11&&wire[offset+1]===0&&wire[offset+2]===0&&length)return true;
    offset=end;
  }
  return false;
}

module.exports={MIN_BUILD,DEFAULT_SERVER,validateServer,encodeClock,hasPanelClock,hasClockRecord};
