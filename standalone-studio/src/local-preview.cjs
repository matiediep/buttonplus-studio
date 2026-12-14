'use strict';
const {isHueSource,isHueRoom}=require('./hue-lights.cjs');

/** Lists local sources on demand, retaining editable pages while the Bridge is unavailable. */
async function catalogue(runtime){
 const result=runtime.editorCatalogue();
 if(runtime.data.hueConnection){
  const hue=await runtime.hue.editorCatalogue().catch(()=>null);
  if(hue){
   result.devices.push(...hue.devices);
   result.zones.push(...hue.zones);
  }
 }
 return result;
}

/** Reads only requested capabilities and never forwards local bindings to another controller. */
async function values(runtime,requested){
 if(!Array.isArray(requested)||requested.length>128)throw new Error('Invalid preview source list.');
 const sources=new Set(requested.filter(source=>typeof source==='string'));
 const readings=await runtime.weather.readSources([...sources]);
 if(runtime.data.hueConnection&&[...sources].some(isHueSource)){
  const hue=await runtime.hue.lights([...sources].some(isHueRoom)).catch(()=>null);
  for(const source of sources)if(hue?.values.has(source))readings.set(source,hue.values.get(source));
 }
 const devices=new Map();
 for(const [source,capability] of readings){
  if(!sources.has(source))continue;
  const [id]=source.split('|');
  if(!devices.has(id))devices.set(id,{id,capabilities:[]});
  devices.get(id).capabilities.push(capability);
 }
 return {devices:[...devices.values()]};
}

module.exports={catalogue,values};
