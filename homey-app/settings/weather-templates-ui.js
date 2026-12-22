'use strict';
let weatherTemplateSource='',weatherTemplateProvider='',weatherTemplateDayStyle='relative';
let weatherPlaceQuery='',weatherPlaceResults=[],weatherPlaceError='',weatherPlaceBusy=false,weatherPlaceRequest=0;
let weatherPageSelection=null;
// A weather app and a physical sensor can both supply current readings.
function weatherCurrentSource(source){
 return Boolean(source?.current?.temp||source?.current?.condition||
  source?.details?.some(metric=>!metric.cap.startsWith('expected_')));
}

/** Apply the same reading requirements when listing and accepting a source. */
function weatherSelectionMatches(source,selection){
 return !selection||WeatherTemplates.supportsPageSource(source,selection.radar)&&
  (!selection.forecastOnly||WeatherTemplates.available(source).some(layout=>layout.daily))&&
  (!selection.currentOnly||weatherCurrentSource(source));
}

function weatherTemplateContent(){
 const dialog=$('#weather-template-picker'),allowHomey=catalog?.homey!==false&&(!configuration?.homeyConnection||configuration.homeyConnection.connected===true);
 const fromAssistant=source=>catalog?.nativeHomeAssistant||typeof studioSourceController==='function'&&studioSourceController(source.id)==='home-assistant';
 const sources=WeatherTemplates.sources(catalog).filter(source=>
  weatherSelectionMatches(source,weatherPageSelection)&&
  (allowHomey||fromAssistant(source)||WeatherTemplates.providers.some(p=>p.online&&p.name===source.provider)));
 const supported=WeatherTemplates.providers.filter(provider=>provider.online&&(!catalog?.weatherProviders||catalog.weatherProviders.includes(provider.id))&&
  (!weatherPageSelection||Boolean(provider.radar)===weatherPageSelection.radar));
 const online=supported.find(provider=>provider.id===weatherTemplateProvider);
 if(weatherTemplateProvider&&!online&&!sources.some(s=>s.id===weatherTemplateProvider))weatherTemplateProvider='';
 const places=online?sources.filter(source=>source.provider===online.name):[];
 if(online&&!places.some(source=>source.id===weatherTemplateSource))weatherTemplateSource=places[0]?.id||'';
 const source=online?places.find(s=>s.id===weatherTemplateSource):sources.find(s=>s.id===weatherTemplateProvider);
 if(source)weatherTemplateSource=source.id;
 const installed=sources.filter(source=>!supported.some(provider=>provider.name===source.provider));
 const builtin=installed.find(source=>source.id===WeatherTemplates.homeyDefaultId);
 const sourceOption=s=>`<option value="${esc(s.id)}" ${s.id===weatherTemplateProvider?'selected':''}>${esc(studioT(s.provider))} · ${esc(s.name)}</option>`;
 const sourceGroup=(label,items)=>items.length?`<optgroup label="${esc(studioT(label))}">${items.map(sourceOption).join('')}</optgroup>`:'';
 const groups=sourceGroup('Weerapps en weerstations op Homey',installed.filter(s=>s!==builtin&&!fromAssistant(s)))+
  sourceGroup('Via Home Assistant',installed.filter(s=>s!==builtin&&fromAssistant(s)));
 const defaultOption=catalog?.homey===true&&allowHomey&&!weatherPageSelection?.radar?(builtin?sourceOption(builtin):
  `<option value="" disabled>${studioT('Standaardweer van Homey — geen weerdata beschikbaar')}</option>`):'';
 const layouts=source?WeatherTemplates.available(source):[];
 const previews=weatherPageSelection?(source?`<button type="button" class="primary" data-use-weather-page-source>${studioT('Gebruik deze weerbron')}</button>`:''):
  layouts.map(layout=>`<button type="button" class="date-time-template" data-action="insert-weather-template" data-value="${layout.id}">
  <span class="display-housing" aria-hidden="true"><span class="date-time-template-lcd firmware-display">${WeatherTemplates.elements(source,layout.id,weatherTemplateDayStyle,configuration?.dateTime).map(element=>elementHTML(element)).join('')}</span>
  <span class="display-key"><span class="button-led-preview"></span></span><span class="display-key display-key-right"><span class="button-led-preview"></span></span></span>
  <span>${studioT(layout.name)}</span></button>`).join('');
 const dayStyle=!weatherPageSelection&&source&&!source.radar?`<label class="field"><span>${studioT('Dagnamen')}</span><select data-weather-days><option value="relative" ${weatherTemplateDayStyle==='relative'?'selected':''}>${studioT('Vandaag, morgen, daarna volledige dagnamen')}</option><option value="short" ${weatherTemplateDayStyle==='short'?'selected':''}>${studioT('Alle dagen afgekort')}</option><option value="long" ${weatherTemplateDayStyle==='long'?'selected':''}>${studioT('Alle dagnamen volledig')}</option></select></label>`:'';
 const sourceLinks={
  'open-meteo':['https://open-meteo.com/','Voorspelling: Open-Meteo. Automatisch vernieuwd; internet vereist.'],
  'buienradar-gps':['https://www.buienradar.nl/overbuienradar/gratis-weerdata','Buienradar vernieuwt per plaats om de vijf minuten. Gratis voor niet-commercieel gebruik met bronvermelding.'],
  'knmi-wms':['https://dataplatform.knmi.nl/dataset/radar-forecast-2-0','KNMI vernieuwt per gebruikte plaats om de tien minuten. De anonieme WMS-toegang heeft een gedeeld quotum.'],
  'dwd-bright-sky':['https://brightsky.dev/','Duitse neerslagradar van DWD via Bright Sky. Waarden voor de gekozen plaats.'],
  'met-norway':['https://api.met.no/weatherapi/nowcast/2.0/documentation','Radar van MET Norway voor Noorwegen, Zweden, Finland en Denemarken, waar dekking beschikbaar is. Waarden voor de gekozen plaats.'],
 };
 const placeSettings=online?`<section class="weather-place-search" aria-label="${esc(online.name)}">
  <strong>${esc(online.name)}</strong><p>${studioT('Weer per plaats, zonder account of API-sleutel.')}</p>
  ${places.length?`<label class="field"><span>${studioT('Plaats')}</span><select data-weather-source>${places.map(place=>`<option value="${esc(place.id)}" ${place.id===weatherTemplateSource?'selected':''}>${esc(place.name)}</option>`).join('')}</select></label>`:''}
  <form data-weather-place-form><label class="field"><span>${studioT('Plaats zoeken')}</span><input data-weather-query value="${esc(weatherPlaceQuery)}" maxlength="80" minlength="2" required autocomplete="off" placeholder="${studioT('Plaatsnaam of postcode')}"></label><button type="submit" ${weatherPlaceBusy?'disabled':''}>${studioT(weatherPlaceBusy?'Zoeken…':'Zoeken')}</button></form>
  <div class="weather-place-results" aria-live="polite">${weatherPlaceResults.map((place,index)=>`<button type="button" data-weather-place="${index}" ${weatherPlaceBusy?'disabled':''}><strong>${esc(place.name)}</strong><span>${esc([place.region,place.country].filter(Boolean).join(', '))}</span></button>`).join('')}</div>
  ${weatherPlaceError?`<p role="status">${esc(studioError(weatherPlaceError))}</p>`:''}
  <small>${studioT(sourceLinks[online.id][1])} <a href="${sourceLinks[online.id][0]}" target="_blank" rel="noopener noreferrer">${esc(online.name)}</a>${['open-meteo','knmi-wms','met-norway'].includes(online.id)?' · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>':''}${online.id==='dwd-bright-sky'?' · <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" target="_blank" rel="noopener noreferrer">DWD Open Data</a>':''}${online.id==='met-norway'?` · <a href="https://docs.api.met.no/doc/TermsOfService.html" target="_blank" rel="noopener noreferrer">${studioT('Gebruiksvoorwaarden')}</a>`:''}</small></section>`:'';
 dialog.innerHTML=`<div class="modalhead"><div><h2 id="weather-template-title">${studioT(weatherPageSelection?'Weerbron':'Weersjablonen')}</h2><p>${studioT(weatherPageSelection?'Kies de bron voor deze weerpagina.':'Kies een weerbron en een voorbeeld. De objecten worden automatisch gekoppeld.')}</p></div>
  <button type="button" data-action="close-weather-templates" aria-label="${studioT('Venster sluiten')}">✕</button></div>
  <div class="modalbody"><div class="weather-template-fields"><label class="field"><span>${studioT('Weerbron')}</span><select data-weather-provider><option value="" ${!weatherTemplateProvider?'selected':''}>${studioT('Kies een weerbron')}</option><optgroup label="${studioT('Rechtstreeks van internet')}">${supported.map(provider=>`<option value="${provider.id}" ${provider.id===weatherTemplateProvider?'selected':''}>Internet · ${esc(provider.name)}</option>`).join('')}</optgroup>${defaultOption}${groups}</select></label>${dayStyle}</div>
  ${placeSettings}
  ${source&&!online&&source.device?.weather?.updatedAt?`<p class="configuration-hint">${studioT('Bijgewerkt')} · ${esc(new Date(source.device.weather.updatedAt).toLocaleTimeString(typeof studioLanguage==='string'?studioLanguage:undefined,{hour:'2-digit',minute:'2-digit',timeZone:configuration?.dateTime?.timeZone}))}</p>`:''}
  ${source?.radar||source&&weatherPageSelection?'':source?`<p class="configuration-hint">${studioT('Alleen beschikbare voorspellingen worden getoond. Een enkele temperatuur is het maximum voor die dag; bij twee temperaturen staat het maximum boven het minimum.')}</p>${layouts.length?'':`<p role="status">${studioT('Deze bron mist nog de velden voor een weersjabloon.')}</p>`}`:`<p role="status">${studioT(online?'Zoek en kies een plaats om de sjablonen te bekijken.':'Kies een weerbron om de sjablonen te bekijken.')}</p>`}
  <p class="weather-template-error" role="alert" hidden></p><div class="date-time-template-grid">${previews}</div></div>`;
}
function openWeatherTemplates(selection=null){
 weatherPlaceRequest++;weatherPlaceBusy=false;
 if(!selection&&editor?.kind!=='screens')return;
 if(selection){
  const source=WeatherTemplates.sources(catalog).find(source=>source.id===selection.id);
  const provider=WeatherTemplates.providers.find(provider=>provider.name===source?.provider);
  weatherTemplateProvider=provider?.online?provider.id:source?.id||(selection.radar?'buienradar-gps':'open-meteo');
  weatherTemplateSource=source?.id||'';
  weatherPlaceResults=[];weatherPlaceError='';weatherPlaceQuery='';
 }else if(weatherPageSelection){weatherTemplateProvider='';weatherTemplateSource='';}
 weatherPageSelection=selection;
 let dialog=$('#weather-template-picker');
 if(!dialog){dialog=document.createElement('dialog');dialog.id='weather-template-picker';dialog.setAttribute('aria-labelledby','weather-template-title');document.body.append(dialog);}
 dialog.onclick=event=>{
  if(!event.target.closest('[data-use-weather-page-source]'))return;
  const source=WeatherTemplates.pageSources(catalog,selection.radar).find(source=>source.id===weatherTemplateSource);
  if(source&&weatherSelectionMatches(source,selection)){selection.select(source);dialog.close();}
 };
 weatherTemplateContent();dialog.showModal();
}
function insertWeatherTemplate(id){
 const source=WeatherTemplates.sources(catalog).find(s=>s.id===weatherTemplateSource);
 const previous=new Set(editor.item.elements);
 try{WeatherTemplates.insert(editor,source,id,weatherTemplateDayStyle,configuration?.dateTime);}
 catch(error){const message=$('#weather-template-picker .weather-template-error');message.textContent=studioError(error.message);message.hidden=false;message.scrollIntoView({block:'nearest'});return;}
 $('#weather-template-picker').close();
 selectInsertedScreenObjects(editor.item.elements.flatMap((element,index)=>previous.has(element)?[]:[index]));
}
document.addEventListener('change',event=>{
 if(event.target.matches('[data-weather-provider]')){
  weatherPlaceRequest++;weatherPlaceBusy=false;weatherPlaceError='';weatherTemplateProvider=event.target.value;
  weatherPlaceResults=[];
  if(!WeatherTemplates.providers.some(provider=>provider.online&&provider.id===weatherTemplateProvider))weatherTemplateSource=weatherTemplateProvider;
  weatherTemplateContent();$('#weather-template-picker [data-weather-provider]').focus();
 }
 if(event.target.matches('[data-weather-source]')){weatherTemplateSource=event.target.value;weatherTemplateContent();$('#weather-template-picker [data-weather-source]').focus();}
 if(event.target.matches('[data-weather-days]')){weatherTemplateDayStyle=event.target.value;weatherTemplateContent();$('#weather-template-picker [data-weather-days]').focus();}
});
// Retry only the read/choose weather requests, never panel or Flow operations.
async function weatherPlaceCall(route,payload,dialog,request){
 let failure;
 for(const delay of [0,1000,5000]){
  if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
  if(request!==weatherPlaceRequest||!dialog.open)throw new Error('Weather request cancelled.');
  let timer;
  try{
   const result=await Promise.race([
    Promise.resolve().then(()=>api('POST',route,payload)),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Open-Meteo request timed out.')),12000);})
   ]);
   if(request!==weatherPlaceRequest||!dialog.open)throw new Error('Weather request cancelled.');
   return result;
  }catch(error){
   if(['No radar coverage for this place.','KNMI anonymous request quota temporarily reached.'].some(message=>String(error.message||error).includes(message)))throw error;
   failure=error;
  }
  finally{clearTimeout(timer);}
 }
 throw failure;
}
function weatherPlaceFailure(error){
 if(String(error?.message||error).includes('KNMI anonymous request quota temporarily reached.'))return weatherPlaceFeedback('KNMI: gedeeld toegangsquotum bereikt. Probeer later opnieuw of kies een andere weerbron.');
 weatherPlaceFeedback(String(error?.message||error).includes('No radar coverage for this place.')
  ?'Geen radardekking voor deze plaats. Kies een andere plaats.'
  :'Weer ophalen lukt niet. Probeer opnieuw of kies een andere plaats.');
}
function weatherPlaceFeedback(message){weatherPlaceBusy=false;weatherPlaceError=message;weatherTemplateContent();}
document.addEventListener('input',event=>{if(event.target.matches('[data-weather-query]'))weatherPlaceQuery=event.target.value;});
document.addEventListener('submit',async event=>{
 if(!event.target.matches('[data-weather-place-form]'))return;event.preventDefault();
 const dialog=$('#weather-template-picker'),request=++weatherPlaceRequest;
 weatherPlaceQuery=$('[data-weather-query]').value.trim();weatherPlaceError='';weatherPlaceResults=[];weatherPlaceBusy=true;weatherTemplateContent();
 try{const results=await weatherPlaceCall('/studio/weather/search',{query:weatherPlaceQuery,provider:weatherTemplateProvider},dialog,request);if(request!==weatherPlaceRequest||!dialog.open)return;weatherPlaceResults=results;weatherPlaceFeedback(results.length?'':'Geen plaatsen gevonden. Probeer een andere naam.');}
 catch(error){if(request===weatherPlaceRequest&&dialog.open)weatherPlaceFailure(error);}
});
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-weather-place]');if(!button||weatherPlaceBusy)return;
 const place=weatherPlaceResults[Number(button.dataset.weatherPlace)];if(!place)return;
 const dialog=$('#weather-template-picker'),request=++weatherPlaceRequest;weatherPlaceBusy=true;weatherPlaceError='';weatherTemplateContent();
 try{
  const provider=weatherTemplateProvider;
  const location=provider&&provider!=='open-meteo'?{...place,provider}:place;
  const result=await weatherPlaceCall('/studio/weather/select',{location},dialog,request);
  catalog.devices=[...catalog.devices.filter(device=>device.id!==result.device.id),result.device];
  if(request!==weatherPlaceRequest||!dialog.open)return;
  weatherTemplateSource=result.sourceId;weatherPlaceResults=[];weatherPlaceFeedback('');
  $('#weather-template-picker [data-weather-source]')?.focus();
 }catch(error){if(request===weatherPlaceRequest&&dialog.open)weatherPlaceFailure(error);}
});
