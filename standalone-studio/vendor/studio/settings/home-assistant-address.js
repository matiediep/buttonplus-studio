'use strict';

function normalizeHomeAssistantAddress(input) {
 const address=typeof input==='string'?input.trim():'';
 return address&&!address.includes('://')?'http://'+address:address;
}

function homeAssistantAddressField(id,label,value,placeholder) {
 return `<div class="field ha-address-field">
  <label for="${id}">${esc(studioT(label))}</label>
  <div class="ha-address-actions">
   <input id="${id}" type="text" inputmode="url" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(value)}">
   <button type="button" data-ha-search aria-describedby="${id}-search-status">${esc(studioT('Find Home Assistant'))}</button>
  </div>
  <p id="${id}-search-status" class="configuration-hint" role="status"></p>
  <select data-ha-results aria-label="${esc(studioT('Found Home Assistant installations'))}" aria-describedby="${id}-search-status" hidden></select>
 </div>`;
}

/** Highlight the profile action only for a discovery result applied to this dialog. */
function markHomeAssistantFound(input,url){
 const status=document.getElementById(input.id+'-search-status');
 if(url)input.value=url;
 status.textContent=url?studioT('Home Assistant found.'):'';
 input.closest('dialog').querySelector('[data-action="controller-ha-token-page"]').classList.toggle('primary',Boolean(url));
}

/** Search for Home Assistant and verify a suggested HTTPS URL when the user selects it. */
function bindHomeAssistantSearch(id) {
 const input=document.getElementById(id);
 const field=input.closest('.ha-address-field');
 const button=field.querySelector('[data-ha-search]');
 const options=field.querySelector('[data-ha-results]');
 const status=document.getElementById(id+'-search-status');
 let results=[];
 input.addEventListener('input',()=>{
  options.value='';
  markHomeAssistantFound(input);
 });
 const visible=()=>field.isConnected&&field.closest('dialog').open;
 options.addEventListener('change',async()=>{
  markHomeAssistantFound(input);
  const result=results.find(item=>item.url===options.value);
  if(!result)return;
  const startingAddress=input.value;
  if(result.requiresConfirmation){
   options.disabled=button.disabled=true;
   status.textContent=studioT('Checking Home Assistant…');
   let verified;
   try{verified=await api('POST','/ha/discover/verify',{url:result.url});}
   catch{verified=false;}
   finally{options.disabled=button.disabled=false;}
   if(!visible())return;
   if(!verified){
    options.value='';
    status.textContent=studioT('Could not verify this HTTPS address. Choose another or enter it manually.');
    return;
   }
   result.requiresConfirmation=false;
  }
  if(input.value===startingAddress&&options.value===result.url)markHomeAssistantFound(input,result.url);
  else status.textContent='';
 });
 button.addEventListener('click',async()=>{
  const startingAddress=input.value;
  markHomeAssistantFound(input);
  button.disabled=true;
  options.hidden=true;
  status.textContent=studioT('Searching for Home Assistant…');
  try{
   results=await api('POST','/ha/discover');
   if(!visible())return;
   if(!results.length){
    status.textContent=studioT('No Home Assistant found. Enter the address manually.');
   }else if(results.length===1&&!results[0].requiresConfirmation&&input.value===startingAddress){
    markHomeAssistantFound(input,results[0].url);
   }else{
    options.replaceChildren(new Option(studioT('Choose an installation…'),''),...results.map(({url,name})=>
     new Option(`${name} · ${url}`,url)));
    options.hidden=false;
    status.textContent=studioT('Choose a Home Assistant installation or enter an address.');
   }
  }catch{
   status.textContent=studioT('Search failed. Enter the address manually.');
  }finally{
   button.disabled=false;
  }
 });
}

if(typeof module==='object'&&module.exports)module.exports=normalizeHomeAssistantAddress;
