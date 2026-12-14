'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const {createHash}=require('node:crypto');
const Icons=require('../settings/icon-library');
const Custom=require('../settings/custom-icons');

const MAX_NAME_BYTES=80, RECORD_HEADER=33, FRAME_HEADER=4, SVG_END=1;
const MAX_RECORD_BYTES=RECORD_HEADER+MAX_NAME_BYTES+Custom.MAX_BYTES+SVG_END;
const MAX_READBACK_BYTES=Custom.MAX_PANEL*(FRAME_HEADER+MAX_RECORD_BYTES);
const SETTING='studioCustomIcons';

function entry(name,svg) {
  name=typeof name==='string'?name.trim():'';
  if (!name || Buffer.byteLength(name)>80 || /[\p{Cc}\p{Cs}]/u.test(name))
    throw new Error('Geef het icoon een naam van maximaal 80 UTF-8-bytes.');
  svg=Custom.validate(svg);
  const id='custom-'+createHash('sha256').update(svg).digest('hex');
  return {id,name,svg};
}

function encodeIcon(icon) {
  const name=Buffer.from(icon.name);
  return Buffer.concat([Buffer.from(icon.id.slice(7),'hex'),Buffer.of(name.length),name,Buffer.from(icon.svg+'\0')]);
}

function decodeIcons(data) {
  const icons=[];
  for(let offset=0;offset<data.length;) {
    if(data.length-offset<4 || icons.length>=Custom.MAX_PANEL) throw new Error('Het paneel gaf ongeldige iconen terug.');
    const size=data.readUInt32LE(offset);
    offset+=4;
    const end=offset+size;
    if(size<36||size>MAX_RECORD_BYTES||end>data.length||data[end-1]!==0)
      throw new Error('Het paneel gaf een ongeldige icoonlengte terug.');
    const nameLength=data[offset+32];
    if(!nameLength||nameLength>80||offset+33+nameLength>=end-1) throw new Error('Het paneel gaf een ongeldige icoonnaam terug.');
    const icon=entry(data.toString('utf8',offset+33,offset+33+nameLength),data.toString('utf8',offset+33+nameLength,end-1));
    if(icon.id.slice(7)!==data.toString('hex',offset,offset+32)) throw new Error('De inhoud van het icoon komt niet overeen met het ID.');
    icons.push(icon);
    offset=end;
  }
  return icons;
}

function refersToIcon(value,id) {
  if(value===id) return true;
  if(!value||typeof value!=='object') return false;
  return Object.values(value).some(child=>refersToIcon(child,id));
}

function supportsIcons(device) {
  return Number(/^0\.3\.(\d+)$/.exec(device?.firmwareVersion||device?.getSetting?.('firmware')||'')?.[1])>=Custom.MIN_BUILD;
}

class StudioIcons {
  constructor(studio) {
    this.studio=studio;
    Icons.setCustom(this.list());
  }

  list() { return this.studio.homey?.settings?.get?.(SETTING) || []; }

  combined(incoming) {
    if(incoming.length>Custom.MAX_LIBRARY) throw new Error('De bibliotheek heeft ruimte voor maximaal 64 eigen iconen.');
    const icons=this.list();
    const known=new Set(icons.map(icon=>icon.id));
    const added=[];
    for(const raw of incoming) {
      const icon=entry(raw.name,raw.svg);
      if(raw.id!==undefined&&raw.id!==icon.id) throw new Error('De inhoud van het icoon komt niet overeen met het ID.');
      if(known.has(icon.id) || Icons.get(icon.id)?.svgOnly) continue;
      known.add(icon.id);
      added.push(icon);
    }
    if (icons.length+added.length>Custom.MAX_LIBRARY)
      throw new Error('De bibliotheek heeft ruimte voor maximaal 64 eigen iconen.');
    const combined=[...icons,...added];
    if(combined.reduce((total,icon)=>total+Buffer.byteLength(icon.svg),0)>Custom.MAX_LIBRARY_BYTES)
      throw new Error('De eigen iconen gebruiken samen maximaal 512 KiB. Verwijder eerst een ongebruikt icoon.');
    return {icons:combined,added:added.length};
  }

  merge(incoming) {
    const result=this.combined(incoming);
    if(result.added) this.write(result.icons);
    return result;
  }

  write(icons) {
    this.studio.homey.settings.set(SETTING,icons);
    Icons.setCustom(icons);
  }

  upload(body) { return this.merge([body??{}]); }

  remove(id) {
    if(this.studio.busy) throw new Error('Wacht tot de paneelbewerking klaar is.');
    if(!Custom.idPattern.test(id)) throw new Error('Onbekend eigen icoon.');
    const {settings}=this.studio.homey;
    const active=Object.values(AppliedDesigns.get(settings));
    const pending=Object.keys(settings.get('studioPendingPlacement')||{}).map(panelId=>AppliedDesigns.pending(settings,panelId).snapshot);
    if(refersToIcon(AppliedDesigns.draft(settings),id) ||
       [...active,...pending].some(design=>design?.native?.customIconIds?.includes(id)))
      throw new Error('Dit icoon staat nog in een opmaak of op een paneel. Verwijder het daar eerst en plaats de bijgewerkte opmaak.');
    const icons=this.list().filter(icon=>icon.id!==id);
    this.write(icons);
    return {icons};
  }

  async readPanel(device) {
    const native=this.studio.app.runtime.native;
    return decodeIcons(await native.readIcons(device.nativeId));
  }

  async recoverMissing(state) {
    if(this.studio.busy) return;
    const known=new Set(this.list().map(icon=>icon.id));
    const missing=new Set();
    function collect(value) {
      if(typeof value==='string'&&Custom.idPattern.test(value)&&!known.has(value)&&!Icons.get(value)?.legacyId) missing.add(value);
      else if(value&&typeof value==='object') Object.values(value).forEach(collect);
    }
    collect(state);
    if(!missing.size) return;
    for(const device of this.studio.devices()) {
      if(device.getAvailable?.()===false||!device.ip||!supportsIcons(device)) continue;
      try {
        const {icons}=await this.sync(device.getData().id);
        for(const icon of icons) missing.delete(icon.id);
        if(!missing.size) return;
      } catch(error) {
        this.studio.log('error',device.getData().id,error.message);
      }
    }
  }

  canReadFrom(device) {
    return supportsIcons(device) && device.getAvailable?.()!==false;
  }

  async sync(panelId,{readOnly=false}={}) {
    const {studio}=this;
    if(studio.busy) throw new Error('Wacht tot de paneelbewerking klaar is.');
    const device=studio.device(panelId);
    if(supportsIcons(device)) {
      studio.busy=true;
      try {
        const icons=await this.readPanel(device);
        return readOnly?{icons}:this.merge(icons);
      } finally {
        studio.busy=false;
      }
    }
    throw new Error('Voor eigen iconen is paneelfirmware 0.3.111 of nieuwer nodig.');
  }
}

module.exports={StudioIcons,encodeIcon,decodeIcons,entry,MAX_READBACK_BYTES};
