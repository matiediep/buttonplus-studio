'use strict';

const Pages=require('../vendor/studio/settings/device-pages');
const Faces=require('../vendor/studio/settings/button-faces');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const prefix=Pages.lightRoomId('hue-');
const clamp=(number,min,max)=>Math.min(max,Math.max(min,number));

/** Identifies only light sources owned by the local Hue adapter. */
function isHueSource(source){
 return typeof source==='string'&&source.startsWith(prefix)&&
  /^(?:room-)?[0-9a-f]{16}-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\|(onoff|dim|lamp_color|light_temperature|light_hue|light_saturation)$/.test(source.slice(prefix.length));
}

/** Identifies Hue device pages, optionally restricted to the registered Bridge. */
function usesHue(panel,bridgeId){
 return panel?.pages?.some(page=>page.devices?.some(({id})=>isHueSource(id)&&
  (!bridgeId||id.startsWith(prefix+bridgeId+'-')||id.startsWith(prefix+'room-'+bridgeId+'-'))))===true;
}

/** Applies the last verified Bridge time zone only to panels using that Bridge. */
function hueClock(data,panel){
 const clock=data.hueConnection?.clock;
 return clock&&usesHue(panel,clock.bridgeId)?{...data.dateTime,timeZone:clock.timeZone}:data.dateTime;
}

// Room bindings have a separate namespace and remain tied to the paired Bridge.
function isHueRoom(source){
 return isHueSource(source)&&source.startsWith(prefix+'room-');
}

/** Converts Hue wide RGB D65 chromaticity to Studio's normalized hue and saturation. */
function chroma(xy){
 if(!xy||!Number.isFinite(xy.x)||!(xy.y>0)||!Number.isFinite(xy.y))return {};
 const x=xy.x/xy.y,z=(1-xy.x-xy.y)/xy.y;
 const rgb=[1.656492*x-0.354851-0.255038*z,-0.707196*x+1.655397+0.036152*z,0.051713*x-0.121364+1.01153*z];
 const maximum=Math.max(...rgb);
 if(!(maximum>0))return {};
 const [r,g,b]=rgb.map(channel=>{
  const c=Math.max(0,channel/maximum);
  return c<=0.0031308?12.92*c:1.055*c**(1/2.4)-0.055;
 });
 const top=Math.max(r,g,b),delta=top-Math.min(r,g,b);
 const sector=!delta?0:top===r?(g-b)/delta:top===g?2+(b-r)/delta:4+(r-g)/delta;
 return {hue:(sector+6)%6/6,saturation:delta/top};
}

/** Uses Studio's lamp palette, then converts its RGB swatch back to Bridge xy. */
function colorPoint(hue,saturation){
 const hex=Faces.lampColor(true,{hue,saturation});
 const [r,g,b]=hex.slice(1).match(/../g).map(pair=>{
  const c=parseInt(pair,16)/255;
  return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
 });
 const x=0.664511*r+0.154324*g+0.162028*b;
 const y=0.283881*r+0.668433*g+0.047685*b;
 const z=0.000088*r+0.07231*g+0.986039*b;
 return {x:x/(x+y+z),y:y/(x+y+z)};
}

/** Represents each individual lamp as one addressable lighting target for the shared starter. */
function lightCatalogue(bridge,lights){
 const devices=[],values=new Map(),targets=new Map();
 for(const lamp of lights){
  if(lamp?.type!=='light'||!uuid.test(lamp.id)||typeof lamp.on?.on!=='boolean')continue;
  const id=prefix+bridge+'-'+lamp.id;
  if(targets.has(id))continue;
  const name=String(lamp.metadata?.name||'').trim().slice(0,40)||'Hue '+lamp.id.slice(-6);
  const capabilities=[];
  const add=(key,type,value,setable=true)=>{
   const cap={id:key,type,value,getable:true,setable};
   capabilities.push(cap);
   values.set(id+'|'+key,cap);
  };
  add('onoff','boolean',lamp.on.on);
  const brightness=lamp.dimming?.brightness;
  if(Number.isFinite(brightness))add('dim','number',clamp(brightness/100,0,1));
  const white=lamp.color_temperature;
  const mirek=white?.mirek;
  const temperature=Number.isFinite(mirek)&&mirek>0?clamp((1000000/mirek-2200)/4300,0,1):undefined;
  if(white?.mirek_schema)add('light_temperature','number',temperature??0.5);
  const {hue,saturation}=chroma(lamp.color?.xy);
  if(Number.isFinite(hue)){
   add('light_hue','number',hue);
   add('light_saturation','number',saturation);
  }
  add('lamp_color','string',Faces.lampColor(lamp.on.on,{temperature,hue,saturation,mode:white?.mirek_valid?'temperature':'color'}),false);
  devices.push({id,name,capabilities});
  targets.set(id,lamp);
 }
 return {bridge,devices,values,targets};
}

/** Translates one authenticated template command to a bounded write to a known light. */
function lightUpdate(snapshot,action){
 const [verb,id,key,amount,...extra]=action.split('|');
 const lamp=snapshot.targets.get(id),cap=snapshot.values.get(id+'|'+key);
 if(!lamp||!cap?.setable||extra.length)throw new Error('Hue Bridge unavailable');
 let body;
 if(key==='onoff'&&['toggle','on','off'].includes(verb)&&amount===undefined){
  body={on:{on:verb==='toggle'?!cap.value:verb==='on'}};
 }else if(verb==='adjust'&&Number.isFinite(Number(amount))&&Number(amount)!==0){
  // Studio lamp commands express saturation in percentage points.
  const step=Number(amount)/(key==='light_saturation'&&Math.abs(Number(amount))>1?100:1);
  if(key==='dim'&&Math.abs(step)<=5){
   const brightness=clamp(cap.value*100+step,0,100);
   body=brightness?{on:{on:true},dimming:{brightness}}:{on:{on:false}};
  }
  if((key==='light_hue'||key==='light_saturation')&&Math.abs(step)<=0.1){
   const {hue,saturation}=chroma(lamp.color.xy);
   const xy=key==='light_hue'?colorPoint((hue+step+1)%1,saturation||1):colorPoint(hue,clamp(saturation+step,0,1));
   body={color:{xy}};
  }
  if(key==='light_temperature'&&Math.abs(step)<=0.05){
   const {mirek_minimum:min,mirek_maximum:max}=lamp.color_temperature.mirek_schema;
   if(Number.isInteger(min)&&Number.isInteger(max)&&min>0&&min<=max)
    body={color_temperature:{mirek:clamp(Math.round(1000000/(2200+4300*clamp(cap.value+step,0,1))),min,max)}};
  }
 }
 if(!body)throw new Error('Hue Bridge unavailable');
 return {id:lamp.id,body};
}

/**
 * Project rooms onto the normal lamp contract. Use an active member for each
 * reading and keep physical targets private to the Desktop process.
 */
function withRooms(snapshot,devices,rooms){
 const values=new Map(snapshot.values),targets=new Map(snapshot.targets);
 const byZone=new Map();
 for(const device of devices){
  if(!device.zone)continue;
  if(!byZone.has(device.zone))byZone.set(device.zone,[]);
  byZone.get(device.zone).push(snapshot.targets.get(device.id));
 }
 const result=[...devices];
 for(const [zone,{name,group,owners,excluded}] of rooms){
  const lights=(byZone.get(zone)||[]).filter(light=>!excluded.has(light.owner.rid));
  if(!lights.length)continue;
  lights.sort((a,b)=>Number(b.on.on)-Number(a.on.on)||a.id.localeCompare(b.id));
  const color=lights.find(light=>light.color?.xy);
  const white=lights.find(light=>light.color_temperature?.mirek_schema);
  const dimmer=lights.find(light=>Number.isFinite(light.dimming?.brightness));
  const target={type:'light',id:zone.slice('hue-room:'.length),metadata:{name},on:lights[0].on,
   dimming:dimmer?.dimming,color:color?.color,color_temperature:white?.color_temperature};
  const room=lightCatalogue(snapshot.bridge,[target]).devices[0];
  const id=prefix+'room-'+snapshot.bridge+'-'+target.id;
  for(const cap of room.capabilities)values.set(id+'|'+cap.id,cap);
  const safeGroup=!excluded.size&&new Set(lights.map(light=>light.owner.rid)).size===owners.size;
  targets.set(id,{...target,lights,group:safeGroup?group:null});
  result.push({...room,id,class:'hue-room',zone});
 }
 return {devices:result,values,targets};
}

/** Resolve one absolute setting per press, including when member states differ. */
function lightingWrites(snapshot,action){
 const update=lightUpdate(snapshot,action);
 const [,id,key]=action.split('|'),target=snapshot.targets.get(id);
 if(!target.lights)return [update];
 const members=target.lights.filter(light=>key==='onoff'||key==='dim'&&light.dimming||
  key==='light_temperature'&&light.color_temperature?.mirek_schema||
  ['light_hue','light_saturation'].includes(key)&&light.color?.xy);
 if(!members.length)throw new Error('Hue Bridge unavailable');
 // A grouped brightness write also powers up the group. Never power an
 // incompatible member or send any group command to a room containing plugs.
 if(target.group&&(key!=='dim'||members.length===target.lights.length))
  return [{...update,id:target.group,grouped:true}];
 return members.map(light=>({...update,id:light.id}));
}

module.exports={isHueSource,isHueRoom,usesHue,hueClock,lightCatalogue,lightUpdate,withRooms,lightingWrites};
