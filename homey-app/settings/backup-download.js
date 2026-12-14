'use strict';

setStudioLanguage(new URLSearchParams(location.search).get('lang') || navigator.language);
for (const item of document.querySelectorAll('[data-studio-text]')) item.textContent = studioT(item.dataset.studioText);
const isDiagnostics = new URLSearchParams(location.search).get('kind') === 'diagnostics';
if (isDiagnostics) {
 for (const item of document.querySelectorAll('[data-studio-text]')) {
  const label = item.dataset.studioText;
  const labels = {
   'Studio-reservekopie downloaden':'Diagnostiek downloaden',
   'Je reservekopie':'Diagnostiekrapport',
   'Reservekopie ophalen…':'Diagnostiek ophalen…',
   'Download reservekopie':'Diagnostiek downloaden',
   'Reservekopie als tekst bekijken':'Diagnostiek als tekst bekijken',
  };
  if (Object.hasOwn(labels,label)) item.textContent = studioT(labels[label]);
  if (item.classList.contains('configuration-hint')) item.textContent = studioT('Het rapport bevat technische gebeurtenissen en metingen.');
 }
}
document.querySelector('#download-json').setAttribute('aria-label',
 studioT(isDiagnostics ? 'Diagnostiekrapport' : 'Reservekopie als JSON'));

(async()=>{
 let url;
 try{
  const token=location.hash.slice(1);if(!/^[a-f0-9]{64}$/.test(token))throw new Error(studioT("Open de download vanuit Configuratie → Beheer in Studio."));
  const response=await fetch('/api/app/nl.tielemanbeheer.buttonplus.studio/studio/backup/download/'+token,{cache:'no-store',referrerPolicy:'no-referrer'});
  const data=await response.json();if(!response.ok||typeof data.content!=='string')throw new Error(data.message||studioT(isDiagnostics?'Het diagnostiekrapport kon niet worden opgehaald. Maak een nieuwe export in Studio.':'De reservekopie kon niet worden opgehaald. Maak een nieuwe export in Studio.'));
  url=URL.createObjectURL(new Blob([data.content],{type:'application/json'}));
  const a=document.querySelector('#download-file');a.href=url;a.download=data.filename;a.hidden=false;
  document.querySelector('#download-json').value=data.content;document.querySelector('#download-text').hidden=false;
  document.querySelector('#download-status').textContent=data.filename+(" " + studioT("is gereed. De download start automatisch. Gebruik de knop als je browser nog op een klik wacht."));
  a.click();
 }catch(e){document.querySelector('#download-status').textContent=studioError(e.message);}
 window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url)});
})();
