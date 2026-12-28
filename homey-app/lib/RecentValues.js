'use strict';
const {sourceKey}=require('../settings/value-color-scale');
const pending=new WeakMap();

/** Keep a bounded, installation-local list outside designs and exported rules. */
function recentValues(owner){
 const settings=owner.settings?.get?owner.settings:null;
 const read=()=>settings?settings.get('studioRecentValues'):owner.data.recentValues;
 const save=rows=>{
  if(settings)settings.set('studioRecentValues',rows);
  else{owner.data.recentValues=rows;owner.persist();}
 };
 const rows=pending.get(owner)?.rows||read()||[];
 /** Read or clear only the requested source in the authenticated editor. */
 function request({source,clear}={}){
  if(typeof source!=='string'||!source.includes('|')||source.length>2048)throw new Error('Ongeldige gegevensbron.');
  const index=rows.findIndex(row=>row.source===source);
  if(clear===true&&index>=0){rows.splice(index,1);save(rows);}
  return {values:clear===true?[]:rows[index]?.values||[]};
 }
 /** Debounce durable writes and avoid saving a repeated current reading. */
 function remember(source,raw){
  if(typeof source!=='string'||!source.includes('|'))return;
  const value=sourceKey(raw);
  if(!value||source.length>2048||Buffer.byteLength(value)>48||Array.from(value).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127))return;
  const index=rows.findIndex(row=>row.source===source);
  if(rows[index]?.values[0]===value)return;
  const values=index<0?[]:rows.splice(index,1)[0].values;
  rows.unshift({source,values:[value,...values.filter(v=>v!==value)].slice(0,16)});
  rows.splice(64);
  if(pending.has(owner))return;
  pending.set(owner,{rows});
  setTimeout(()=>{
   pending.delete(owner);
   try{save(rows);}catch{owner.error?.('Recent values could not be saved');}
  },5000).unref?.();
 }
 return {request,remember};
}
module.exports=recentValues;
