'use strict';

const {isIP} = require('net');
const fetch = require('./StudioFetch');

const DRIVER_ID = 'homey:app:com.bluesound:bluesound';
const isPlayer = device => device?.driverId === DRIVER_ID;
const supports = (device, capabilityId) => isPlayer(device) && capabilityId === 'volume_set';

function origin(address, port = 11000) {
  const ipVersion = typeof address === 'string' ? isIP(address) : 0;
  const portNumber = Number(port);
  if (!ipVersion || !Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    throw new Error('De Bluesound-speler heeft geen geldig IP-adres of poortnummer in Homey.');
  }
  const host = ipVersion === 6 ? `[${address}]` : address;
  return `http://${host}:${portNumber}`;
}

const playerOrigin = device => origin(device.settings?.address,device.settings?.port);

async function requestXml(base, path, request, size = 16384) {
  const response = await request(base+path,{timeout:3000,size,redirect:'error'});
  if (!response.ok) throw new Error('De Bluesound-speler heeft de opdracht niet bevestigd.');
  return response.text();
}

function volumeValue(xml) {
  const match = xml.match(/^\s*(?:<\?xml[^?]*\?>\s*)?<volume(?:\s[^>]*)?>\s*(\d{1,3})\s*<\/volume>\s*$/i);
  if (!match || Number(match[1]) > 100) throw new Error('Ongeldige volumewaarde.');
  return Number(match[1]) / 100;
}

async function readVolume(device, request = fetch) {
  const base=playerOrigin(device);
  try {
    return volumeValue(await requestXml(base,'/Volume',request,4096));
  } catch {
    throw new Error('Het actuele volume is niet beschikbaar. Controleer of de Bluesound-speler bereikbaar is.');
  }
}

function unescapeXml(value) {
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  return value.replace(/&(?:#(x[0-9a-f]+|[0-9]+)|([a-z]+));/gi,(all,code,name)=>{
    if(name)return Object.hasOwn(entities,name)?entities[name]:all;
    const number=code[0].toLowerCase()==='x'?parseInt(code.slice(1),16):Number(code);
    return number>0 && number<=0x10ffff && !(number>=0xd800&&number<=0xdfff) ? String.fromCodePoint(number) : all;
  });
}

function tag(xml,name) {
  const match=xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([^<]*)</${name}>`,'i'));
  return match && unescapeXml(match[1]).trim();
}

function attribute(xml,name) {
  const match=xml.match(new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`));
  return match && unescapeXml(match[1]??match[2]);
}

function playbackValues(xml) {
  const state=tag(xml,'state');
  const title=tag(xml,'twoline_title1')||tag(xml,'title1');
  const artist=tag(xml,'twoline_title2')||tag(xml,'title2');
  return {
    ...(state?{speaker_playing:state==='play'||state==='stream'}:{}),
    ...(title?{speaker_track:title}:{}),
    ...(artist?{speaker_artist:artist}:{}),
  };
}

async function readMedia(device, request=fetch) {
  const [status,volume]=await Promise.allSettled([
    requestXml(playerOrigin(device),'/Status',request),readVolume(device,request),
  ]);
  return {...(status.status==='fulfilled'?playbackValues(status.value):{}),
    ...(volume.status==='fulfilled'?{volume_set:volume.value}:{})};
}

async function setVolume(device, value, request=fetch) {
  if (!Number.isFinite(value)||value<0||value>1) throw new Error('Ongeldig volume.');
  const path=`/Volume?level=${Math.round(value*100)}&tell_slaves=0`;
  return volumeValue(await requestXml(playerOrigin(device),path,request,4096));
}

/** Changes the volume of the live BluOS group through its master player. */
async function adjustGroupVolume(group,step,request=fetch) {
  const reported=group.volume??Math.round(volumeValue(await requestXml(group.coordinator,'/Volume',request,4096))*100);
  const level=Math.min(100,Math.max(0,reported+step));
  return volumeValue(await requestXml(group.coordinator,`/Volume?level=${level}&tell_slaves=1`,request,4096));
}

async function controlPlayback(device, capability, request=fetch, direction='toggle') {
  const local=playerOrigin(device);
  const sync=await requestXml(local,'/SyncStatus',request);
  const master=sync.match(/<master\b([^>]*)>([^<]+)<\/master>/i);
  const base=master?origin(master[2].trim(),attribute(master[1],'port')||11000):local;
  if(capability==='speaker_playing'&&['on','off'].includes(direction)){
    await requestXml(base,direction==='on'?'/Play':'/Pause',request);
    return;
  }
  const status=await requestXml(base,'/Status',request);
  let path;
  if(capability==='speaker_playing'){
    const state=tag(status,'state');
    if (!state) throw new Error('De afspeelstand van Bluesound is niet beschikbaar.');
    path=state==='play'||state==='stream'?'/Pause':'/Play';
  }else if(capability==='speaker_next'||capability==='speaker_prev'){
    const action=capability==='speaker_next'?'skip':'back';
    if(/<streamUrl\b/i.test(status)){
      const element=[...status.matchAll(/<action\s+([^>]+)>/gi)].find(match=>attribute(match[1],'name')===action);
      const url=element&&attribute(element[1],'url');
      if(!url||!url.startsWith('/Action?')||/[\r\n#]/.test(url))
        throw new Error('Deze Bluesound-bron ondersteunt deze nummerknop niet.');
      path=url;
    }else path=action==='skip'?'/Skip':'/Back';
  }else throw new Error('Onbekende Bluesound-actie.');
  await requestXml(base,path,request);
}

async function listPresets(device, request=fetch) {
  const base=playerOrigin(device);
  const xml=await requestXml(base,'/Presets',request,262144);
  if (!/<presets(?:\s|[/>])/i.test(xml)) throw new Error('Ongeldige presetlijst van Bluesound.');
  return [...xml.matchAll(/<preset\s+((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)].flatMap(([,attributes])=>{
    const id=attribute(attributes,'id');
    const name=attribute(attributes,'name')?.trim();
    const image=attribute(attributes,'image');
    if(!/^\d+$/.test(id||'')||!name)return [];
    return [{id,name,image:image?new URL(image,base).href:undefined,
      type:attribute(attributes,'type'),source:attribute(attributes,'url')}];
  });
}

async function playPreset(device,id,request=fetch) {
  if (!/^\d+$/.test(id)) throw new Error('Ongeldige Bluesound-preset.');
  const xml=await requestXml(playerOrigin(device),'/Preset?id='+id,request);
  if (/<error(?:\s|[/>])/i.test(xml)) throw new Error('BlueSound kon de preset niet afspelen.');
}

/** Reads the current coordinator, members and available volume from BluOS group status. */
async function readGroup(device,request=fetch) {
  const local=playerOrigin(device);
  const status=await requestXml(local,'/SyncStatus',request,65536);
  if(!/<SyncStatus\b/i.test(status))throw new Error('De BluOS-groep is niet beschikbaar.');
  const master=status.match(/<master\b([^>]*)>([^<]+)<\/master>/i);
  const coordinator=master?origin(master[2].trim(),attribute(master[1],'port')||11000):local;
  const xml=master?await requestXml(coordinator,'/SyncStatus',request,65536):status;
  const header=xml.match(/<SyncStatus\b([^>]*)>/i);
  if(!header)throw new Error('De BluOS-hoofdspeler is niet beschikbaar.');
  const members=new Set([coordinator]);
  for(const [,attributes] of xml.matchAll(/<slave\b([^>]*)>/gi)){
    const address=attribute(attributes,'id');
    if(isIP(address||''))members.add(origin(address,attribute(attributes,'port')||11000));
  }
  if(!members.has(local))throw new Error('De BluOS-groep is gewijzigd.');
  const volume=attribute(header[1],'volume');
  return {coordinator,members,volume:/^\d{1,3}$/.test(volume)&&Number(volume)<=100?Number(volume):undefined};
}

async function changeGroup(group,device,join,request=fetch) {
  const target=playerOrigin(device);
  if(target===group.coordinator||group.members.has(target)===join)return;
  const params=new URLSearchParams({slave:device.settings.address,port:String(device.settings.port||11000)});
  const response=await requestXml(group.coordinator,`/${join?'AddSlave':'RemoveSlave'}?${params}`,request,65536);
  if(/<error(?:\s|[/>])/i.test(response))throw new Error('BluOS heeft de groepswijziging geweigerd.');
}

module.exports = {DRIVER_ID, readVolume, supports, isPlayer, readMedia, setVolume, adjustGroupVolume, controlPlayback, listPresets, playPreset, playerOrigin, readGroup, changeGroup};
