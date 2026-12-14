(function(root,factory){
 if(typeof module==='object'&&module.exports){
  const catalogues=Object.create(null);
  module.exports=factory(language=>catalogues[language]??=require('./studio-server-locales/'+language+'.json'));
 }else root.StudioLanguage=factory(()=>StudioMessages);
})(typeof globalThis==='object'?globalThis:this,function(loadMessages){
 'use strict';
 const languages=['en','nl','fr','de','es'];
 const base=language=>String(language||'').trim().toLowerCase().split(/[-_]/)[0];
 const resolve=(preferences,supported=languages)=>preferences.map(base).find(language=>supported.includes(language))||'en';
 const normalize=language=>resolve([language]);
 const additions=Object.create(null);
 const lookup=(source,messages)=>Object.hasOwn(additions,source)?additions[source]:
  Object.hasOwn(messages,source)?messages[source]:null;
 const columns={en:0,fr:1,de:2,es:3};
 const interpolate=(text,tokens)=>text.replace(/⟦(\d+)⟧/g,(match,key)=>Object.hasOwn(tokens,key)?String(tokens[key]??''):match);
 // Brand application copy before inserting names and other user-provided values.
 const productName=copy=>copy
  .replace(/Button\+-Studio\b/g,'Button+ Studio')
  .replace(/(?<!Button\+ )(?<![\p{L}\p{N}_@./+-])Studio(?![\p{L}\p{N}_@+]|-\d|\.[\p{L}\p{N}])/gu,'Button+ Studio');
 const text=(source,language,tokens={})=>{
  const lang=normalize(language),entry=lookup(source,loadMessages(lang));
  const translated=typeof entry==='string'?entry:Array.isArray(entry)?(lang==='nl'?source:entry[columns[lang]]??entry[0]):entry?.[lang];
  return interpolate(entry?productName(translated||source):source,tokens);
 };
 let patterns;
 function addPatterns(sources){
  for(const source of sources){
   const offset=source.indexOf('⟦');
   if(offset!==-1&&!patterns.has(source))patterns.set(source,{prefix:source.slice(0,offset)});
  }
 }
 function compilePattern(source){
   const seen=new Set();
   const pattern=source.split(/(⟦\d+⟧)/).map((part,index)=>{
    if(index%2===0)return part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const key=part.slice(1,-1);
    if(seen.has(key))return '\\k<part'+key+'>';
    seen.add(key);
    return '(?<part'+key+'>.+?)';
   }).join('');
   return new RegExp('^'+pattern+'$','s');
 }
 function addMessages(entries){
  for(const [source,entry]of Object.entries(entries)){
   const previous=lookup(source,loadMessages('fr'));
   additions[source]={en:source,fr:typeof previous==='string'?previous:Array.isArray(previous)?previous[1]:previous?.fr,...entry};
  }
  if(patterns)addPatterns(Object.keys(entries));
 }
 function message(source,language){
  if(typeof source!=='string')return source;
  const messages=loadMessages(normalize(language));
  if(lookup(source,messages))return text(source,language);
  if(!patterns){
   patterns=new Map();
   addPatterns(Object.keys(messages));
   addPatterns(Object.keys(additions));
  }
  for(const [template,entry]of patterns){
   if(!source.startsWith(entry.prefix))continue;
   entry.pattern??=compilePattern(template);
   const match=source.match(entry.pattern);if(!match)continue;
   const fieldLabel=template.startsWith('Ongeldige waarde voor')||template.startsWith('Ongeldige keuze voor');
   const tokens=Object.fromEntries(Object.entries(match.groups||{}).map(([key,value])=>[key.slice(4),fieldLabel?text(value,language):value]));
   return text(template,language,tokens);
  }
  return source;
 }
 return {languages,normalize,resolve,addMessages,text,message};
});
