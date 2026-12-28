/* Shared rules for the Studio editor and the native encoder. */
(function(root,factory) {
 if (typeof module === 'object' && module.exports) module.exports=factory();
 else root.ValueColorScale=factory();
})(globalThis,function() {
 'use strict';

 const min=-2147483.648, max=2147483.647, maxPoints=8, maxMatches=16;
 const isColor=color=>typeof color==='string' && /^#[0-9a-f]{6}$/i.test(color);
 const sorted=stops=>[...stops].sort((a,b)=>a.value-b.value);

 function check(scale) {
  if (scale===undefined) return '';
  if (!scale || typeof scale!=='object') return 'Ongeldige kleurinstelling.';
  if (scale.valueId!==undefined && (!Number.isInteger(scale.valueId) || scale.valueId<1 || scale.valueId>255))
   return 'Een kleurenschaal verwijst naar valueId 1–255.';
  const used=new Set();
  if (scale.matches!==undefined) {
   if (scale.stops!==undefined || !Array.isArray(scale.matches) || !scale.matches.length || scale.matches.length>maxMatches)
    return 'Gebruik één tot zestien tekstwaarden met een kleur.';
   for (const entry of scale.matches) {
    const text=typeof entry?.value==='string' ? entry.value.normalize('NFC') : '';
    if (!text.trim() || new TextEncoder().encode(text).length>48 || Array.from(text).some(char=>{
     const cp=char.codePointAt(0);
     return cp<32 || cp===127 || (cp>=0xd800 && cp<=0xdfff);
    })) return 'Ongeldige kleurinstelling.';
    if (used.has(text)) return 'Gebruik elke tekstwaarde maar één keer.';
    if (!isColor(entry.color)) return 'Kies een geldige kleur voor elk kleurpunt.';
    used.add(text);
   }
   return '';
  }
  if (!Array.isArray(scale.stops) || scale.stops.length<2 || scale.stops.length>maxPoints)
   return 'Gebruik twee tot acht kleurpunten.';
  for (const stop of scale.stops) {
   const value=stop?.value;
   const milli=Math.round(value*1000);
   if (!Number.isFinite(value) || value<min || value>max || Math.abs(value-milli/1000)>1e-9)
    return 'Vul per kleurpunt een getal met maximaal drie decimalen in.';
   if (used.has(milli)) return 'Gebruik een verschillende waarde voor elk kleurpunt.';
   if (!isColor(stop.color)) return 'Kies een geldige kleur voor elk kleurpunt.';
   used.add(milli);
  }
  return '';
 }

 function colorAt(scale, displayed) {
  if (!scale || check(scale)) return '';
  if (scale.matches)
   return scale.matches.find(entry=>entry.value.normalize('NFC')===String(displayed).normalize('NFC'))?.color || '';
  const match=String(displayed).match(/^\s*([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)(?= |$)/i);
  const value=match ? Number(match[1].replace(',','.')) : NaN;
  if (!Number.isFinite(value)) return '';
  const stops=sorted(scale.stops);
  const right=stops.findIndex(stop=>value<=stop.value);
  if (right<0) return stops.at(-1).color;
  if (right===0) return stops[0].color;
  const a=stops[right-1], b=stops[right], t=(value-a.value)/(b.value-a.value);
  const rgb=[1,3,5].map(i=>{
   const left=parseInt(a.color.slice(i,i+2),16), next=parseInt(b.color.slice(i,i+2),16);
   return Math.round(left+(next-left)*t).toString(16).padStart(2,'0');
  });
  return '#'+rgb.join('');
 }


 /** Normalize real readings and exact keys before rounding or localization. */
 function sourceKey(value){
  if(typeof value==='boolean')return value?'on':'off';
  if(typeof value!=='string'&&!Number.isFinite(value))return '';
  return String(value).normalize('NFC').trim();
 }

 // Stable wire order for ordered rules. Legacy "ranges" uses sorted lower bounds.
 const comparisons=['eq','ne','lt','le','gt','ge','between'];
 const comparisonLabels=['Gelijk aan','Niet gelijk aan','Kleiner dan','Kleiner dan of gelijk aan','Groter dan','Groter dan of gelijk aan','Vanaf … tot'];
 /** Parse a complete decimal, including a comma separator or scientific notation. */
 function decimal(value){
  const key=String(value??'');
  if(!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(key))return NaN;
  const n=Number(key.replace(',','.'));
  return Number.isFinite(n)?n:NaN;
 }
 /** Validate endpoints and identify equivalent conditions before saving. */
 function conditionKey(rule,numeric){
  const op=rule.op??'eq',v=numeric?decimal(rule.value):rule.value.normalize('NFC');
  if(!comparisons.includes(op)||(!numeric&&!['eq','ne'].includes(op))||
     (numeric&&!Number.isFinite(v))||(op==='between'?!(decimal(rule.to)>v):rule.to!==undefined))return '';
  return JSON.stringify([op,v,op==='between'?decimal(rule.to):null]);
 }
 /** First matching row wins. A missing or malformed reading never selects the fallback. */
 function firstMatch(rules,value,numeric){
  if(value==null||value===''||value==='—')return -2;
  const x=numeric?decimal(value):String(value).normalize('NFC');
  if(numeric&&!Number.isFinite(x))return -2;
  return rules.findIndex(rule=>{
   const a=numeric?decimal(rule.value):rule.value.normalize('NFC');
   switch(rule.op){
    case 'ne':return x!==a;
    case 'lt':return x<a;
    case 'le':return x<=a;
    case 'gt':return x>a;
    case 'ge':return x>=a;
    case 'between':return x>=a&&x<decimal(rule.to);
    default:return x===a;
   }
  });
 }
 /** Match the greatest inclusive lower bound or one exact raw source value. */
 function matchRule(style,value){
  const key=sourceKey(value);
  if(!key)return -1;
  if(style.mode==='comparisons')return Math.max(-1,firstMatch(style.rules,key,style.numeric));
  if(style.mode==='exact')return style.rules.findIndex(rule=>rule.value===key);
  const number=Number(key.replace(',','.'));
  if(!Number.isFinite(number))return -1;
  let index=-1;
  style.rules.forEach((rule,i)=>{
   if(number>=rule.value&&(index<0||rule.value>style.rules[index].value))index=i;
  });
  return index;
 }

 /** Keep panel selectors independent of user labels, including identical labels. */
 function dynamicValue(spec,value){
  const index=matchRule(spec,value);
  return spec.selector?String(index):spec.rules[index]?.text||null;
 }

 /** Limit stored rules to the panel's media, color and UTF-8 budgets. */
 function checkStyle(style){
  if(!style||!['exact','ranges','comparisons'].includes(style.mode)||(style.mode==='comparisons'&&typeof style.numeric!=='boolean')||!['both','icon','text'].includes(style.show)||
    !Array.isArray(style.rules)||style.rules.length>maxMatches)return 'Gebruik maximaal zestien weergaveregels.';
  const used=new Set();
  const valid=text=>typeof text==='string'&&!/[\x00-\x1f\x7f\uD800-\uDFFF]/u.test(text)&&new TextEncoder().encode(text).length<=48;
  for(const rule of style.rules){
   const key=style.mode==='comparisons'?(typeof rule?.value==='string'&&(rule.op!=='between'||typeof rule.to==='string'&&valid(rule.to))&&conditionKey(rule,style.numeric)):rule?.value;
   if(!rule||(style.mode!=='ranges'?(!valid(rule.value)||!rule.value||rule.value!==sourceKey(rule.value)):!Number.isFinite(rule.value))||
    (style.mode==='comparisons'&&!key)||used.has(key)||!valid(rule.text??'')||(rule.icon!==undefined&&typeof rule.icon!=='string')||
    (rule.colorId!==undefined&&typeof rule.colorId!=='string')||(rule.color!==undefined&&!isColor(rule.color)))return 'Ongeldige weergaveregel.';
   used.add(key);
  }
  return '';
 }

 return {comparisonLabels,comparisons,decimal,conditionKey,firstMatch,min,max,maxPoints,maxMatches,check,sorted,colorAt,isColor,sourceKey,matchRule,dynamicValue,checkStyle};
});
