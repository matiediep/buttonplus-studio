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
 /** Look up recovery messages in the current Studio language. */
 function linkLabels(language){
  return {
 "nl": [
  "Opnieuw verbinden",
  "niet getest",
  "open",
  "geweigerd",
  "time-out",
  "onbekend",
  "beveiligd verbonden",
  "geen bevestiging",
  "Knoppen",
  "Controleer de Studio-integratie, firewall en bij Docker de poortkoppelingen.",
  "Controleer de netwerkverbinding en het adres van de controller.",
  "De poorten antwoorden. Controleer de authenticatie en Studio-logboeken.",
  "Voor een poorttest is firmware 0.3.390 of nieuwer nodig.",
  "Geen geldig rapport via TCP 8082. Bekijk Diagnose op het paneel.",
  "Probeer het binnen tien minuten opnieuw zonder CONFIG."
 ],
 "en": [
  "Reconnect",
  "not tested",
  "open",
  "refused",
  "timed out",
  "unknown",
  "authenticated",
  "unconfirmed",
  "Buttons",
  "Check the Studio integration, firewall and Docker port mappings.",
  "Check the network and controller address.",
  "Ports respond. Check authentication and Studio logs.",
  "Port checks require firmware 0.3.390 or later.",
  "No valid report over TCP 8082. Check panel diagnostics.",
  "Retry within ten minutes without CONFIG."
 ],
 "fr": [
  "Se reconnecter",
  "non testé",
  "ouvert",
  "refusé",
  "délai dépassé",
  "inconnu",
  "authentifié",
  "non confirmé",
  "Boutons",
  "Vérifiez Studio, le pare-feu et les ports Docker.",
  "Vérifiez le réseau et l’adresse du contrôleur.",
  "Ports ouverts. Vérifiez l’authentification et les journaux Studio.",
  "Le test exige le firmware 0.3.390 ou supérieur.",
  "Aucun rapport valide sur TCP 8082. Consultez le diagnostic du panneau.",
  "Réessayez dans les dix minutes sans CONFIG."
 ],
 "de": [
  "Erneut verbinden",
  "nicht geprüft",
  "offen",
  "abgelehnt",
  "Zeitüberschreitung",
  "unbekannt",
  "authentifiziert",
  "unbestätigt",
  "Tasten",
  "Studio-Integration, Firewall und Docker-Portfreigaben prüfen.",
  "Netzwerk und Controller-Adresse prüfen.",
  "Ports erreichbar. Authentifizierung und Studio-Protokolle prüfen.",
  "Porttest ab Firmware 0.3.390 verfügbar.",
  "Kein gültiger Bericht über TCP 8082. Diagnose am Panel prüfen.",
  "Innerhalb von zehn Minuten ohne CONFIG erneut versuchen."
 ],
 "es": [
  "Volver a conectar",
  "sin probar",
  "abierto",
  "rechazado",
  "tiempo agotado",
  "desconocido",
  "autenticado",
  "sin confirmar",
  "Botones",
  "Comprueba Studio, el cortafuegos y los puertos de Docker.",
  "Comprueba la red y la dirección del controlador.",
  "Puertos abiertos. Comprueba la autenticación y los registros de Studio.",
  "La prueba requiere firmware 0.3.390 o posterior.",
  "Sin informe válido por TCP 8082. Consulta el diagnóstico del panel.",
  "Vuelve a intentarlo en diez minutos sin CONFIG."
 ]
}[normalize(language)];
 }
 /** Identify confirmed sessions in discovery without exposing credentials. */
 function retryLabel(language){return linkLabels(language)[0];}
 /** Format only validated observations. A TCP handshake does not authenticate Studio. */
 function pairingIssue(message,language){
  const match=/\[BP-LINK ([\d.]{7,15}) (\d{1,5}) (\d{1,5}) (\d{1,5}) ([0-4]{3}|old|unknown|invalid|rejected) ([01]{2})\]/.exec(message);
  if(!match)return null;
  const [,host,web,http,actions,report,flags]=match;
  const labels=linkLabels(language);
  const measured=/^[0-4]{3}$/.test(report);
  const lines=[host];
  for(const [index,port] of [web,http,actions].entries()){
   if(port==='0')continue;
   const state=measured?labels[1+Number(report[index])]:labels[1];
   const auth=index?' · '+labels[flags[index-1]==='1'?6:7]:'';
   lines.push([ 'Web','HTTP',labels[8] ][index]+' TCP '+port+' — '+state+auth);
  }
  const both=report[1]==='1'&&(actions==='0'||report[2]==='1');
  const partial=report.includes('1')||flags.includes('1');
  lines.push(labels[report==='old'?12:!measured?13:both?11:partial?9:10],labels[14]);
  return {message:lines.join('\n'),retry:labels[0]};
 }
 return {languages,normalize,resolve,addMessages,text,message,pairingIssue,retryLabel};
});
