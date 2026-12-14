'use strict';
const crypto=require('node:crypto');
const Pages=require('../vendor/studio/settings/device-pages');
const {isHueSource}=require('./hue-lights.cjs');
const fields=['onoff','dim','lamp_color','light_temperature','light_hue','light_saturation'];

// Writes one bounded NUL-terminated UTF-8 field for the firmware.
function field(text,size){
 if(!text||text.includes('\0')||Buffer.byteLength(text)>=size)throw Error('Invalid Hue field');
 const out=Buffer.alloc(size);out.write(text);return out;
}

// Encodes little-endian table indices without wrapping large designs.
function words(...numbers){
 const out=Buffer.alloc(2*numbers.length);
 numbers.forEach((value,i)=>out.writeUInt16LE(value,2*i));return out;
}

// Compile the selected devices and their trusted room members into a panel-bound record.
function hueRecord(panel,values,snapshot,registration,link){
 const {id,address,key}=registration;
 if(!/^[a-f0-9]{64}$/i.test(link)||!/^[a-zA-Z0-9_-]+$/.test(key))throw Error('Invalid Hue pairing');
 const members=new Map(),routes=[],bindings=[],scenes=[];
 const devices=new Map(snapshot.devices.map(d=>[d.id,d]));
 // A room may reference a light without an individual overview page.
 function add(source){
  const name=source.split('|')[0],target=snapshot.targets.get(name);
  if(!target||!name.endsWith(id+'-'+target.id))throw Error('Refresh the Hue devices before placement');
  if(!members.has(name)){
   const index=members.size;
   members.set(name,{index,id:target.id,kind:target.lights?1:devices.get(name)?.class==='socket'?2:0,room:65535});
   for(const lamp of target.lights||[]){
    const child=add(Pages.lightRoomId('hue-'+id+'-'+lamp.id)+'|onoff');
    if(child.kind!==0)throw Error('Invalid Hue room');
    child.room=index;
   }
  }
  return members.get(name);
 }
 const rows=values.filter(v=>isHueSource(v.source)&&v.devicePage);
 for(const row of rows)bindings.push(Buffer.concat([words(add(row.source).index,row.id),Buffer.of(fields.indexOf(row.source.split('|')[1]))]));
 panel.pages.filter(p=>p.enabled).forEach((page,p)=>Pages.overviewDevices(page).forEach((device,i)=>{
  for(const entry of device.groupMembers||[device]){
   if(!isHueSource(entry.status))continue;
   const list=Pages.lampScenes(entry);
   routes.push(Buffer.concat([words(i,add(entry.status).index,scenes.length),Buffer.of(p+1,list.length)]));
   for(const scene of list)scenes.push(field(scene.id,37));
  }
 }));
 const choices=rows.find(v=>v.source.endsWith('|onoff'))?.valueMedia?.text?.choices||[];
 const label=key=>choices.find(c=>c[0]===key)?.[1];
 const header=Buffer.concat([field(address,16),field(id,17),field(key,129),field(label('true')||'On',16),field(label('false')||'Off',16),
  words(members.size,routes.length,bindings.length,scenes.length)]);
 const targets=Array.from(members.values(),m=>Buffer.concat([field(m.id,37),Buffer.of(m.kind),words(m.room)]));
 const plain=Buffer.concat([header,...targets,...routes,...bindings,...scenes]);
 const derived=crypto.createHmac('sha256',Buffer.from(link,'hex')).update('BP-HUE/1 '+panel.id).digest();
 try{
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',derived,iv);
  const bytes=Buffer.concat([iv,cipher.update(plain),cipher.final(),cipher.getAuthTag()]);
  const record=Buffer.alloc(7);record[0]=26;record.writeUInt32LE(bytes.length,3);
  for(const row of rows)row.panelLocal='hue';
  return Buffer.concat([record,bytes]);
 }finally{derived.fill(0);plain.fill(0);header.fill(0);}
}
module.exports={hueRecord};
