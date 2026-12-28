/** Shows selectable groups and source health below the MQTT connection settings. */
function mqttIncidentGroupsView(){
 const groups=state.incidentSources||[];
 const statuses=new Map((catalog.incidentCategories||[]).map(group=>[group.id,group]));
 return `<section class="box configuration-card" aria-labelledby="mqtt-incident-groups">
  <div class="boxtitle"><div class="row spread"><h3 id="mqtt-incident-groups">${studioT('Storingsmeldingen')}</h3>
   <div class="row">${groups.length?`<button type="button" data-action="incident-status-refresh">${studioT('Bronstatus vernieuwen')}</button>`:''}
    <button type="button" data-action="incident-sources">${studioT('Groep toevoegen')}</button></div></div></div>
  <div class="configuration-card-body">
   <p>${studioT('Voeg MQTT-topics toe aan een groep en kies die groep op een storingspagina.')}</p>
   ${groups.map(group=>{
    const topics=group.topics||[{...group,id:'legacy'}];
    const health=statuses.get('mqtt:'+group.id)?.topics||[];
    return `<div class="box"><div class="row spread"><strong>${esc(group.name)}</strong>
     <button type="button" data-action="incident-sources" data-value="${esc(group.id)}">${studioT('Bewerken')}</button></div>
     <ul>${topics.map(topic=>{
      const id=topic.id==='legacy'?group.id:group.id+'/'+topic.id;
      const reading=health.find(item=>item.id===id);
      return `<li>${topic.mode==='value'?`${esc(topic.name)} · `:''}<code>${esc(topic.topic)}</code>
       · ${studioT(reading?.stale===false?'Actuele bron':'Bronstatus onbekend')}</li>`;
     }).join('')}</ul></div>`;
   }).join('')}</div>
 </section>`;
}

/** Refreshes the visible source statuses without disturbing unsaved broker fields. */
async function refreshIncidentGroupStatus(){
 const section=$('#mqtt-incident-groups')?.closest('section');
 if(!section)return;
 const button=section.querySelector('[data-action="incident-status-refresh"]');
 if(!button||button.disabled)return;
 button.disabled=true;
 try{
  const result=await api('GET','/studio/live');
  if(!section.isConnected)return;
  catalog={...catalog,incidentCategories:result.incidentCategories,incidents:result.incidents};
  section.outerHTML=mqttIncidentGroupsView();
  $('[data-action="incident-status-refresh"]')?.focus();
 }catch(error){toast(studioError(error.message));}
 finally{button.disabled=false;}
}

/** Renders the settings for one exact MQTT topic. */
function incidentTopicFields(topic,brokers){
 const valueMode=topic.mode==='value';
 const select=(name,choices,selected)=>`<select name="${name}">${choices.map(([id,label])=>
  `<option value="${id}" ${id===selected?'selected':''}>${studioT(label)}</option>`).join('')}</select>`;
 const input=(key,label,max,required=false)=>
  (['name','detail'].includes(key)?panelCaptionField:pageTemplateField)(label,
  `<input name="${key}" value="${esc(topic[key]||'')}" maxlength="${max}" ${required?'required':''}>`);
 const offer=brokers.some(broker=>broker.id===topic.broker)||!topic.broker?brokers:
  [...brokers,{id:topic.broker,name:topic.broker}];
 return `<fieldset class="box" data-incident-topic="${esc(topic.id)}">
  <legend>${studioT('MQTT-topic')}</legend>
  <div class="page-device-settings">
   ${pageTemplateField('MQTT-server',`<select name="broker" required>${pageTemplateOptions(offer,topic.broker,'Kies een MQTT-server.')}</select>`)}
   ${input('topic','Exact MQTT-topic',500,true)}
   ${pageTemplateField('Berichtformaat',select('mode',topic.id==='legacy'?
    [['snapshot','Volledige JSON-lijst']]:[['plain','Losse waarde'],['json','JSON-veld'],['snapshot','Volledige JSON-lijst']],
    valueMode?(topic.path?'json':'plain'):'snapshot'))}
  </div>
  <fieldset class="page-device-settings" data-incident-values ${valueMode?'':'hidden disabled'}>
   ${input('name','Meldingstitel',120,true)}
   ${input('detail','Toelichting',250)}
   ${input('activeValue','Storingswaarde',200,true)}
   ${input('healthyValue','Herstelwaarde',200,true)}
   ${input('icon','Ingebouwd icoon (ID)',32)}
   ${pageTemplateField('Geldig voor (seconden)',`<input type="number" min="1" max="86400" name="expiry" value="${esc(topic.expireSeconds||'')}">`)}
   <fieldset class="page-device-settings" data-incident-json ${valueMode&&topic.path?'':'hidden disabled'}>
    ${input('path','JSON-veld',200,true)}
    ${input('startedAtPath','JSON-veld begintijd (optioneel)',200)}
   </fieldset>
  </fieldset>
  <label class="toggleline"><input type="checkbox" name="urgent" ${topic.allowUrgent?'checked':''}>
   ${studioT('Urgente meldingen toestaan')}</label>
  <div class="row">
   <button type="button" class="small" data-incident-topic-preview>${studioT('Waarde controleren')}</button>
   <button type="button" class="small danger" data-incident-topic-remove>${studioT('Topic verwijderen')}</button>
  </div>
  <p role="status" data-incident-topic-result></p>
 </fieldset>`;
}

/** Reads one topic row without hidden fields from the other message formats. */
function incidentTopicFromForm(row){
 const field=name=>row.querySelector(`[name="${name}"]`).value.trim();
 const format=field('mode');
 const topic={id:row.dataset.incidentTopic,broker:field('broker'),topic:field('topic'),
  mode:format==='snapshot'?'snapshot':'value',allowUrgent:row.querySelector('[name="urgent"]').checked};
 if(topic.mode==='snapshot')return topic;
 return {...topic,name:field('name'),detail:field('detail'),activeValue:field('activeValue'),healthyValue:field('healthyValue'),
  ...(field('icon')?{icon:field('icon')}:{}),...(field('expiry')?{expireSeconds:Number(field('expiry'))}:{}),
  ...(format==='json'?{path:field('path'),...(field('startedAtPath')?{startedAtPath:field('startedAtPath')}:{})}:{})};
}

/** Uses the existing read-only MQTT preview to verify the configured value. */
async function previewIncidentTopic(row,button){
 const topic=incidentTopicFromForm(row);
 const sources={broker:topic.broker,topic:topic.topic,type:'text',format:topic.path?'json':'plain',path:topic.path||''};
 const status=row.querySelector('[data-incident-topic-result]');
 const error=MqttModel.check(sources);
 if(error){status.textContent=studioError(error);return;}
 button.disabled=true;
 try{
  const result=await api('POST','/studio/mqtt/preview',{source:MqttModel.encode(sources)});
  if(result.error){status.textContent=studioError(result.error);return;}
  if(!result.at||result.value===null){status.textContent=studioT('Geen actuele MQTT-waarde ontvangen.');return;}
  const value=String(result.value);
  const label=topic.mode==='snapshot'?'Laatst ontvangen':value===topic.activeValue?'Storing':
   value===topic.healthyValue?'Herstel':'Bronstatus onbekend';
  status.textContent=`${studioT(label)} · ${value.slice(0,250)}`;
 }catch(error){status.textContent=studioError(error.message);}
 finally{button.disabled=false;}
}

/** Opens or creates a group from the MQTT configuration page. */
function openIncidentSources(id){
 const sources=state.incidentSources||[];
 const existing=sources.find(item=>item.id===id);
 const configured=catalog.nativeHomeAssistant?[{brokerid:'home-assistant-mqtt',name:'Home Assistant'}]:
  (configuration.brokers||[]).filter(item=>item.enabled&&!item.protected);
 const brokers=configured.map(item=>({id:item.brokerid,name:item.name||item.brokerid}));
 const newTopic=()=>({id:newStudioUuid(),mode:'value',broker:brokers[0]?.id});
 const topics=existing?.topics||(existing?[{...existing,id:'legacy',mode:'snapshot'}]:[newTopic()]);
 modal(studioT('MQTT-storingsgroep'),studioT('Storingsmeldingen'),`
  <form id="incident-source-form">
   ${panelCaptionField('Groepsnaam',`<input name="group-name" required maxlength="80" value="${esc(existing?.name||'')}">`)}
   <div data-incident-topics>${topics.map(topic=>incidentTopicFields(topic,brokers)).join('')}</div>
   <button type="button" data-incident-topic-add>${studioT('Topic toevoegen')}</button>
   <p role="alert"></p>
  </form>`,`<button data-action="close">${studioT('Annuleren')}</button>
   <button type="submit" class="primary" form="incident-source-form">${studioT('Opslaan')}</button>`);
 const form=$('#incident-source-form'),rows=form.querySelector('[data-incident-topics]');
 const alert=form.querySelector('[role=alert]');
 form.addEventListener('change',event=>{
  if(event.target.name!=='mode')return;
  const row=event.target.closest('[data-incident-topic]');
  const fields=row.querySelector('[data-incident-values]');
  const json=row.querySelector('[data-incident-json]');
  fields.hidden=fields.disabled=event.target.value==='snapshot';
  json.hidden=json.disabled=event.target.value!=='json';
 });
 form.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const row=button.closest('[data-incident-topic]');
  if(button.hasAttribute('data-incident-topic-add')){
   if(rows.children.length>=16){alert.textContent=studioT('Een groep kan maximaal zestien topics bevatten.');return;}
   rows.insertAdjacentHTML('beforeend',incidentTopicFields(newTopic(),brokers));
   rows.lastElementChild.querySelector('[name="topic"]').focus();
  }else if(button.hasAttribute('data-incident-topic-remove')){
   if(rows.children.length===1){alert.textContent=studioT('Voeg minstens één MQTT-topic toe.');return;}
   row.remove();
  }else if(button.hasAttribute('data-incident-topic-preview'))void previewIncidentTopic(row,button);
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const updated={id:existing?.id||newStudioUuid(),name:form.elements['group-name'].value.trim(),
   topics:[...rows.children].map(incidentTopicFromForm)};
  const previous=state;
  const candidate={...state,incidentSources:existing?sources.map(item=>item===existing?updated:item):[...sources,updated]};
  const error=DevicePages.check(candidate);
  if(error){alert.textContent=studioError(error);return;}
  const saveButton=event.submitter;
  if(saveButton)saveButton.disabled=true;
  state=candidate;
  try { persist();if(typeof panelSession==='undefined'||!panelSession)await queueSave(); }
  catch(failure){
   if(state===candidate)state=previous;
   alert.textContent=studioError(failure.message);
   if(saveButton)saveButton.disabled=false;
   return;
  }
  closeModal();
  render();
 });
}

/** Returns the available incident categories for this Studio edition. */
function incidentCategoryChoices(){
 const platform=catalog.nativeHomeAssistant?'ha:':catalog.homey?'homey:':'';
 const categories=Object.entries(DevicePages.incidentCategoryLabels)
  .filter(([id])=>platform&&(id.startsWith(platform)||id==='studio:custom')).map(([id,name])=>({id,name}));
 const mqtt=(state.incidentSources||[]).map(entry=>({id:'mqtt:'+entry.id,name:entry.name}));
 return [...categories,...mqtt];
}

const incidentPreviewCursors=new WeakMap();
const recentIncidentCategory='recent';
const allIncidentCategory='all';
const incidentRowsPerSheet=7;
const incidentBulkDismissBuild=295;
const incidentBulkButtonBuild=296;
const incidentCompactRecentBuild=297;
const incidentPermanentDismissBuild=299;
const incidentDismissLabelsBuild=332;
const incidentAllListBuild=333;
const incidentShortDismissLabelBuild=335;
const incidentHourMilliseconds=60*60*1000;

/** Projects the existing catalogue into a regular category or the mixed Recent list. */
function incidentPreviewEntries(ids,category,incidents,recentHours=DevicePages.incidentDefaultRecentHours){
 const now=Date.now();
 if(category!==recentIncidentCategory)return incidents.filter(item=>item.category===category&&!item.dismissedAt);
 const enabled=new Set(ids);
 return incidents.filter(item=>enabled.has(item.category)&&!item.dismissedAt&&
  Number.isFinite(item.startedAt)&&item.startedAt<=now&&now-item.startedAt<recentHours*incidentHourMilliseconds)
  .sort((a,b)=>b.startedAt-a.startedAt);
}

/** Selects active occurrences on the page or limits the selection to Recent. */
function incidentPreviewBulkEntries(ids,category,incidents,recentHours){
 if(category===recentIncidentCategory)return incidentPreviewEntries(ids,category,incidents,recentHours);
 const enabled=new Set(ids);
 return incidents.filter(item=>enabled.has(item.category)&&!item.dismissedAt);
}

const incidentPermanentSelectionBuild=364;
const incidentHiddenSources=new Map();

/** Keep the global catalogue available to other panels and ordinary dismissals. */
function incidentPanelEntries(panel){
 const hidden=incidentHiddenSources.get(panel.id);
 const rows=catalog.incidents||[];
 return hidden?rows.filter(row=>!hidden.has(row.key)):rows;
}

/** Mirror the panel's selector allocation without sacrificing its last detail button. */
function incidentPreviewSelectOffset(panel,slots,category,count){
 if(category!==recentIncidentCategory||slots<2||!count||!previewFirmwareSupports(panel,incidentBulkButtonBuild))return 0;
 return slots>2&&previewFirmwareSupports(panel,incidentPermanentSelectionBuild)?2:1;
}

/** Resolve selected occurrences on the paired panel, then confirm only the displayed sources. */
async function confirmIncidentSources(p,pg,cursor,recentHours){
 const page=p.pages?.filter(row=>row.enabled).findIndex(row=>row.id===pg.id)+1;
 if(!page||p.demo||typeof sharedPanelEditor!=='undefined'&&sharedPanelEditor||!previewFirmwareSupports(p,incidentPermanentSelectionBuild)){
  toast(studioT('Plaats de storingspagina op een paneel met firmware 0.3.364 of nieuwer.'));
  return;
 }
 const scope=cursor.category===recentIncidentCategory?'recent':'all';
 const entries=incidentPreviewBulkEntries(pg.incidentCategories,scope,incidentPanelEntries(p),recentHours)
  .filter(row=>!cursor.key||row.key===cursor.key);
 if(!entries.length&&(cursor.key||!catalog.incidentsOnPanel))return;
 const request=(operation,ids)=>localStudioRequest('POST','/studio/diagnostics',{
  action:'panel-permanent-selection',panelId:p.id,page,scope,operation,ids,
 });
 const failed=studioT('Permanente afmeldingen konden niet worden bijgewerkt.');
 const {category,key}=cursor;
 cursor.bulkSending=true;
 try{
  const rows=await request('preview',entries.map(row=>row.generation));
  if(incidentPreviewCursors.get(pg)!==cursor||cursor.category!==category||cursor.key!==key)return;
  if(!Array.isArray(rows)||rows.length>32||rows.some(row=>!/^[a-f0-9]{32}$/.test(row?.id)))throw new Error(failed);
  if(!rows.length){toast(studioT('Geen open meldingen'));return;}
  const ids=rows.map(row=>row.id);
  if(new Set(ids).size!==ids.length)throw new Error(failed);
  modal(studioT('Nooit meer'),p.name,
   '<p>'+esc(studioT('Deze bronnen blijvend verbergen op dit paneel? (⟦0⟧)',{0:rows.length}))+'</p><ul>'+
   rows.map(row=>'<li>'+esc([row.name,row.room,row.category].filter(Boolean).join(' · '))+'</li>').join('')+'</ul>',
   '<button type="button" data-action="close">'+studioT('Annuleren')+'</button>'+
   '<button type="button" id="confirm-incident-sources" class="primary">'+studioT('Bevestigen')+'</button>');
  const confirm=$('#confirm-incident-sources');
  confirm.onclick=async()=>{
   if(confirm.disabled||!confirm.isConnected)return;
   confirm.disabled=true;
   try{
    const saved=await request('confirm',ids);
    if(!Array.isArray(saved)||saved.length!==ids.length||!ids.every(id=>saved.some(row=>row.id===id)))throw new Error(failed);
    const hidden=incidentHiddenSources.get(p.id)||new Map();
    entries.forEach((entry,index)=>hidden.set(entry.key,ids.length===entries.length?[ids[index]]:ids));
    if(hidden.size)incidentHiddenSources.set(p.id,hidden);
    if(confirm.isConnected)closeModal();
    delete cursor.key;
    cursor.sheet=0;
    render();
   }catch(error){toast(studioError(error.message));confirm.disabled=false;}
  };
 }catch(error){toast(studioError(error.message));}
 finally{delete cursor.bulkSending;}
}

/** Formats the incident start in the configured time zone used by Studio. */
function incidentPreviewStart(timestamp){
 if(!Number.isFinite(timestamp)||timestamp<=0)return '';
 const zone=typeof configuration==='undefined'?undefined:configuration?.dateTime?.timezone;
 const parts=new Intl.DateTimeFormat('nl-NL',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(timestamp);
 const value=part=>parts.find(entry=>entry.type===part)?.value;
 return `${value('day')}-${value('month')}-${value('year')} ${value('hour')}:${value('minute')}`;
}
/** Renders the incident overview tiles for the current page of results. */
function incidentTilesMarkup(title,counter,items,selectors,offset,style,showCounts,interactive,message,pagingIcon,bulkAction,hint=''){
 const compact=selectors>4;
 const geometry=compact?DevicePages.extendedOverviewCard:DevicePages.lampCard;
 return `<div class="visual-light-display visual-light-overview visual-incident-list${bulkAction?bulkAction.wide?' has-incident-bulk has-incident-bulk-wide':' has-incident-bulk':''}" style="background:${style.background};color:${style.text}">
  ${hint}
  <div class="visual-light-title"><span class="visual-incident-title-text"${showCounts?' data-compose-preview-title':''}>${esc(title)}</span><span class="visual-light-page">${esc(counter)}</span></div>
  ${bulkAction?`<${interactive?'button':'span'} class="visual-incident-bulk hy-nostyle" style="color:${esc(style.on)}"
    ${interactive?'type="button" data-action="device-page-preview" data-value="incident:bulk-open"':''}>
   ${iconImage(style.dismissIcon,style.on)} ${esc(bulkAction.label)}</${interactive?'button':'span'}>`:''}
  ${message?`<span class="visual-incident-message">${esc(message)}</span>`:''}
  ${pagingIcon?`<span class="visual-incident-next" aria-hidden="true">${iconImage(pagingIcon,DevicePages.lampOverviewStyle.next)}</span>`:''}
  ${items.map((item,index)=>{
   const {x,y,width,height}=geometry(index+offset,selectors);
   const fit=showCounts?DevicePages.incidentCategoryLabel:DevicePages.incidentDeviceTileLabel;
   const {lines,size}=fit(item.name,compact);
   const labelTop=showCounts?(compact?23:48):(compact?20:38);
   const lineHeight=Math.floor((height-labelTop)/2);
   const fontSize=size/3.2;
   const action=showCounts?'incident:category:'+item.id:'incident:item:'+index;
   const count=showCounts?(item.stale?'—':item.reading):item.status?undefined:item.percentage;
   const status=!showCounts&&item.status;
   const tag=interactive?'button':'div';
   const attributes=interactive?`type="button" data-action="device-page-preview" data-value="${esc(action)}"`:'';
   return `<${tag} ${attributes} class="visual-light-room visual-incident-tile${interactive?' hy-nostyle':''}${showCounts?'':' is-device'}${compact?' is-compact':''}" style="left:${x/3.2}%;top:${y/2.4}%;width:${width/3.2}%;height:${height/2.4}%;--lamp-tile:${style.card}">
    ${iconImage(item.icon,item.iconColor)}
    ${count?`<span class="visual-incident-tile-count" title="${esc(item.reading)}">${esc(count)}</span>`:''}
    ${status?`<span class="visual-incident-tile-status"  title="${esc(status)}">${esc(status)}</span>`:''}
    <span class="visual-incident-tile-name" title="${esc(item.name)}" style="font-size:${fontSize*overviewNameFont()}cqw;line-height:${lineHeight/3.2}cqw">${lines.map(line=>`<span>${esc(line)}</span>`).join('')}</span>
   </${tag}>`;
  }).join('')}</div>`;
}

/** Renders the selected device, room and status in the panel detail layout. */
function incidentDetailMarkup(incident,style,heading,hint=''){
 const {lines,size}=DevicePages.incidentDetailLabel(incident.name);
 const start=incidentPreviewStart(incident.startedAt);
 return `<div class="visual-light-display visual-incident-detail${incident.unavailable?' is-unavailable':''}" style="background:${style.background};color:${style.text};--incident-card:${style.card};--incident-muted:${style.off};--incident-status-color:${incident.iconColor}">
  ${hint}
  <div class="visual-light-title">${esc(heading)}</div>
  <div class="visual-incident-detail-card">
   ${iconImage(incident.icon,incident.iconColor)}
   <div class="visual-incident-detail-name" title="${esc(incident.name)}" style="font-size:${size*overviewNameFont()/3.2}cqw">${lines.map(line=>`<span>${esc(line)}</span>`).join('')}</div>
   ${incident.area?`<span class="visual-incident-detail-room" title="${esc(incident.area)}">${esc(incident.area)}</span>`:''}
   ${start?`<span class="visual-incident-detail-since">${studioT('Sinds')} ${esc(start)}</span>`:''}
   ${incident.percentage||incident.detail?`<div class="visual-incident-detail-value">${incident.percentage
    ?`<span class="visual-incident-battery-label">${studioT('Batterijniveau')}</span><strong>${esc(incident.percentage)}</strong>`
    :`<span class="visual-incident-detail-status">${esc(incident.detail)}</span>`}</div>`:''}
  </div>
 </div>`;
}

/** Keep source artwork unless the page explicitly overrides the icon for all entries. */
function incidentEntryIcon(style,tone,item){
 const category=style[DevicePages.incidentIconFields[tone-1].key];
 return item?style.deviceIcon||IconLibrary.get(item.icon)?.id||category:category;
}

/** Renders the configured incident page and its available actions. */
function incidentPagePreview(p,pg,template,compact,interactive){
 const slots=DevicePages.layout(p);
 const style=DevicePages.templateStyle(template,state);
 const categories=new Map(incidentCategoryChoices().map(item=>[item.id,item.name]));
 const stale=new Set((catalog.incidentCategories||[]).filter(item=>item.stale).map(item=>item.id));
 const ids=pg?.incidentCategories||['homey:unavailable','homey:battery','homey:alarm'];
 const label=id=>id===recentIncidentCategory?studioT('Recent'):id===allIncidentCategory?studioT('Alles'):DevicePages.incidentCategoryLabels[id]?studioT(DevicePages.incidentCategoryLabels[id]):categories.get(id)||id;
 const cursor=p.previewSheet!==undefined?{sheet:p.previewSheet}:pg?incidentPreviewCursors.get(pg)||{sheet:0}: {sheet:0};
 const category=cursor.category;
 const incidents=incidentPanelEntries(p);
 const recent=category===recentIncidentCategory;
 const all=category===allIncidentCategory;
 const allList=previewFirmwareSupports(p,incidentAllListBuild);
 const {recent:recentHours}=DevicePages.incidentDisplayHours(pg);
 const entries=all?incidentPreviewBulkEntries(ids,category,incidents,recentHours):category?incidentPreviewEntries(ids,category,incidents,recentHours).map(item=>{
  const tone=DevicePages.incidentTone(item.category);
  const title=label(item.category);
  return {...item,detail:item.detail||title,unavailable:tone===1,
   iconColor:DevicePages.incidentColors[tone===1?1:0],
   reading:item.detail||title,
   status:recent?title:tone>2?item.detail||title:undefined,
   percentage:tone===2?/(?:^| )(\d+(?:[.,]\d+)?%)$/.exec(item.detail||'')?.[1]:undefined,
   icon:incidentEntryIcon(style,tone,item)};
 }):[recentIncidentCategory,...(allList?[allIncidentCategory]:[]),...ids].map(id=>{
  const tone=DevicePages.incidentTone(id);
  return {id,name:label(id),stale:stale.has(id),
   reading:catalog.incidentsOnPanel?'—':stale.has(id)?studioT('Bronstatus onbekend'):String((id===allIncidentCategory?incidentPreviewBulkEntries(ids,id,incidents,recentHours):incidentPreviewEntries(ids,id,incidents,recentHours)).length),
   icon:id===recentIncidentCategory?style.recentIcon:id===allIncidentCategory?style.allIcon:incidentEntryIcon(style,tone),iconColor:DevicePages.incidentColors[id===allIncidentCategory?4:tone]};
 });
 const selectors=slots.select.length;
 const offset=incidentPreviewSelectOffset(p,selectors,category,entries.length);
 const capacity=all?incidentRowsPerSheet:selectors-offset;
 const sheets=Math.max(1,Math.ceil(entries.length/Math.max(1,capacity)));
 const sheet=Math.min(cursor.sheet,sheets-1);
 const rooms=entries.slice(sheet*capacity,(sheet+1)*capacity);
 const incident=cursor.key?entries.find(item=>item.key===cursor.key):null;
 const renamed=previewFirmwareSupports(p,incidentDismissLabelsBuild);
 const bulkAction=entries.length>0&&(all||recent&&previewFirmwareSupports(p,incidentBulkDismissBuild))&&!incident&&!cursor.bulk;
 const recentBulkLabel=previewFirmwareSupports(p,incidentShortDismissLabelBuild)?'Afmelden':
  renamed?'Recent afmelden':'Alles afmelden';
 const bulkLabel=studioT(all?'Alles afmelden':recentBulkLabel);
 const bulkOnDisplay=bulkAction&&recent&&!offset?{label:bulkLabel,wide:renamed}:'';
 const tileOffset=offset&&!previewFirmwareSupports(p,incidentCompactRecentBuild)?offset:0;
 const permanent=previewFirmwareSupports(p,incidentPermanentSelectionBuild)&&!cursor.bulk&&
  (incident||bulkAction||catalog.incidentsOnPanel&&(recent||all));
 const permanentKey=permanent?(recent&&!incident&&selectors===2?1:slots.select[1]||slots.next):0;
 const mainKey=permanentKey<=2?permanentKey:0;
 const options={};
 if(permanentKey>2)options[permanentKey]=['incident:permanent-open',studioT('Nooit meer'),style.permanentIcon,style.on,'incident-dismiss'];
 if(bulkAction&&(offset||all))options[slots.select[0]]=['incident:bulk-open',bulkLabel,style.dismissIcon,style.on,'incident-dismiss'];
 if(incident&&slots.actions[0])options[slots.actions[0]]=['incident:dismiss',studioT('Afmelden'),style.dismissIcon,style.on,'incident-dismiss'];
 if(cursor.bulk&&!cursor.bulkSending)options[slots.actions[0]]=['incident:bulk-confirm',studioT('Bevestigen'),style.confirmIcon,style.on,'incident-dismiss'];
 if(!all&&!incident&&!cursor.bulk)rooms.forEach((item,index)=>{
  options[slots.select[index+offset]]=[item.key?'incident:item:'+index:'incident:category:'+item.id,item.name,item.icon,item.iconColor,'incident'];
 });
 const paging=!incident&&!cursor.bulk&&sheets>1;
 const previous=sheets===2&&sheet===1;
 const pagingIcon=previous?style.previousIcon:style.nextIcon;
 if(slots.back)options[slots.back]=['incident:back',studioT('Terug'),style.backIcon,style.back,'arrow'];
 if((all||mainKey===2)&&paging&&(slots.next>2||sheet+1<sheets)){
  options[slots.next>2?slots.next:slots.back]=['incident:next',studioT('Meer'),style.moreIcon,DevicePages.moreArrow.color,'arrow'];
 }else if(!all&&paging&&slots.next>2){
  options[slots.next]=['incident:next',studioT(previous?'Vorige':'Volgende'),pagingIcon,DevicePages.lampOverviewStyle.next,'arrow'];
 }
 const heading=category?label(category):pg?.name||template.name;
 const message=rooms.length?'':studioT(catalog.incidentsOnPanel?'Actuele meldingen staan op het paneel':
  stale.has(category)?'Bronstatus onbekend':'Geen open meldingen');
 const sidePaging=!all&&!mainKey&&paging&&slots.next===2;
 const mapKey=(sidePaging||bulkOnDisplay||mainKey)&&interactive?(side,ring,cls)=>{
  if(mainKey===Number(side)+1)return `<button type="button" class="${cls}" data-action="device-page-preview" data-value="incident:permanent-open" aria-label="${esc(studioT('Nooit meer'))}">${ring}</button>`;
  if(!side&&bulkOnDisplay)return `<button type="button" class="${cls}" data-action="device-page-preview" data-value="incident:bulk-open" aria-label="${esc(bulkLabel)}">${ring}</button>`;
  if(!sidePaging)return `<span class="${cls}" aria-hidden="true">${ring}</span>`;
  const label=studioT(side&&!previous?'Volgende':'Vorige');
  return `<button type="button" class="${cls}" data-action="device-page-preview" data-value="incident:${side?'next':'previous'}" aria-label="${esc(label)}">${ring}</button>`;
 }:undefined;
 const hint=mainKey?`<${interactive?'button':'span'} class="visual-incident-bulk hy-nostyle" style="color:${esc(style.on)};${mainKey===2?'left:auto;right:5.94%;':''}${incident||all?'top:91%;height:9%;':''}"
  ${interactive?'type="button" data-action="device-page-preview" data-value="incident:permanent-open"':''}>${iconImage(style.permanentIcon,style.on)} ${esc(studioT('Nooit meer'))}</${interactive?'button':'span'}>`:'';
 const content=cursor.bulk?incidentBulkMarkup(cursor,style,renamed):all?incidentAllMarkup(rooms,sheet,sheets,style,message,hint):incident?incidentDetailMarkup(incident,style,label(incident.category),hint):
  incidentTilesMarkup(mainKey?'':heading,mainKey===2?'':`${sheet+1} / ${sheets}`,rooms,selectors,tileOffset,style,!category,interactive,message,sidePaging?pagingIcon:undefined,bulkOnDisplay,hint);
 return `<div class="device device-panel-typography ${compact?'compact':''}" data-label-position="${esc(pg.buttonLabelPosition||'')}" data-device-page-preview data-device-preview-panel="${esc(p.id||'')}"
  data-device-preview-page="${esc(pg?.id||'')}">${screenHTML({id:'incident-preview',elements:[]},undefined,{content,mapKey})}${
   devicePagePreviewBars(p,options,interactive,false,{...style,leds:false})}</div>`;
}

/** Displays seven full-width incident bars, matching the waste overview geometry. */
function incidentAllMarkup(rows,sheet,sheets,style,message,hint=''){
 return `<div class="visual-light-display visual-light-overview visual-incident-list" style="background:${style.background};color:${style.text}">
  ${hint}
  <div class="visual-light-title"><span>${esc(studioT('Alles'))}</span><span class="visual-light-page">${sheet+1} / ${sheets}</span></div>
  ${rows.map((row,index)=>{
   const tone=DevicePages.incidentTone(row.category);
   const icon=incidentEntryIcon(style,tone,row);
   return `<div class="visual-incident-line" style="top:${(52+index*24)/2.4}%;background:${esc(style.card)}">
    ${iconImage(icon,DevicePages.incidentColors[tone===1?1:0])}<span>${esc(row.name)}</span></div>`;
  }).join('')}
  ${message?`<span class="visual-incident-message">${esc(message)}</span>`:''}
 </div>`;
}

/** Shows the frozen confirmation count in the panel preview. */
function incidentBulkMarkup(cursor,style,renamed){
 const count=cursor.bulk.size;
 return `<div class="visual-light-display visual-light-overview visual-incident-list" style="background:${style.background};color:${style.text}">
  <div class="visual-light-title">${esc(studioT(cursor.category===allIncidentCategory?'Alles afmelden':renamed?'Recente meldingen afmelden':'Alles afmelden'))}</div>
  <div class="visual-incident-bulk-summary">${esc(studioT(count===1?'⟦0⟧ melding':'⟦0⟧ meldingen',{0:count}))}
   <small>${esc(studioT(cursor.bulkSending?'Meldingen afmelden…':'Bevestigen om af te melden, Terug om te annuleren.'))}</small>
   ${!cursor.bulkSending&&cursor.category===allIncidentCategory?`<small>${esc(studioT('Afmeldingen gelden tot herstel. Een nieuwe storing verschijnt weer.'))}</small>`:''}
  </div>
 </div>`;
}

/** Handles navigation and dismissal inside the incident preview. */
async function navigateIncidentPagePreview(action,p,pg,button){
 if(!p||!pg)return;
 const cursor=incidentPreviewCursors.get(pg)||{sheet:0};
 const template=DevicePages.resolve(state,pg.templateId);
 if(template?.kind!=='incidents')return;
 const {recent:recentHours}=DevicePages.incidentDisplayHours(pg);
 if(cursor.bulkSending)return;
 const bulkAvailable=cursor.category===recentIncidentCategory?previewFirmwareSupports(p,incidentBulkDismissBuild):
  cursor.category===allIncidentCategory&&previewFirmwareSupports(p,incidentAllListBuild);
 if(action==='incident:permanent-open'&&!cursor.bulk&&(cursor.key||bulkAvailable)){
  await confirmIncidentSources(p,pg,cursor,recentHours);
  return;
 }
 if(action==='incident:bulk-open'&&bulkAvailable&&!cursor.key&&!cursor.bulk){
  const entries=incidentPreviewBulkEntries(pg.incidentCategories,cursor.category,incidentPanelEntries(p),recentHours);
  if(entries.length)cursor.bulk=new Map(entries.map(({key,generation})=>[key,generation]));
 }else if(action==='incident:bulk-confirm'&&cursor.bulk){
  const entries=incidentPreviewBulkEntries(pg.incidentCategories,cursor.category,incidentPanelEntries(p),recentHours);
  cursor.bulkSending=true;
  render();
  const dismissed=new Map();
  try {
   for(const {key,generation} of entries){
    if(cursor.bulk.get(key)!==generation)continue;
    const result=await api('POST','/studio/incidents/dismiss',{key,generation});
    if(result.dismissed)dismissed.set(key,generation);
   }
  }catch(error){toast(error.message);}
  catalog.incidents=(catalog.incidents||[]).filter(item=>!dismissed.has(item.key)||dismissed.get(item.key)!==item.generation);
  delete cursor.bulk;
  delete cursor.bulkSending;
  cursor.sheet=0;
 }else if(action==='incident:back'){
  if(cursor.bulk)delete cursor.bulk;
  else if(cursor.key)delete cursor.key;
  else if(cursor.category){delete cursor.category;cursor.sheet=0;}
  else if(returnFromPreviewPage(p,Boolean(button?.closest('[data-overview-panel]'))))return;
 }else if(cursor.bulk){
  return;
 }else if(action==='incident:dismiss'){
  const item=(incidentPanelEntries(p)).find(incident=>incident.key===cursor.key);
  if(!item)return;
  try {
   const result=await api('POST','/studio/incidents/dismiss',{key:item.key,generation:item.generation});
   if(!result.dismissed){toast(studioT('Deze melding is inmiddels gewijzigd.'));return;}
   catalog.incidents=catalog.incidents.filter(incident=>incident.key!==item.key||incident.generation!==item.generation);
   delete cursor.key;
  }catch(error){toast(error.message);return;}
 }else if(action==='incident:next'||action==='incident:previous'){
  const cat=cursor.category;
  const selectors=DevicePages.layout(p).select.length||1;
  const all=cat===allIncidentCategory;
  const length=all?incidentPreviewBulkEntries(pg.incidentCategories,cat,incidentPanelEntries(p),recentHours).length:
   cat?incidentPreviewEntries(pg.incidentCategories,cat,incidentPanelEntries(p),recentHours).length:
    pg.incidentCategories.length+1+Number(previewFirmwareSupports(p,incidentAllListBuild));
  const capacity=all?incidentRowsPerSheet:selectors-incidentPreviewSelectOffset(p,selectors,cat,length);
  const sheets=Math.max(1,Math.ceil(length/capacity));
  const step=action==='incident:previous'?-1:1;
  cursor.sheet=(Math.min(cursor.sheet,sheets-1)+step+sheets)%sheets;
 }else if(action.startsWith('incident:category:')){
  cursor.category=action.slice('incident:category:'.length);
  cursor.sheet=0;
 }else if(action.startsWith('incident:item:')){
  const entries=incidentPreviewEntries(pg.incidentCategories,cursor.category,incidentPanelEntries(p),recentHours);
  const selectors=DevicePages.layout(p).select.length||1;
  const capacity=selectors-incidentPreviewSelectOffset(p,selectors,cursor.category,entries.length);
  const sheet=Math.min(cursor.sheet,Math.max(0,Math.ceil(entries.length/capacity)-1));
  cursor.key=entries[capacity*sheet+Number(action.slice('incident:item:'.length))]?.key;
 }
 incidentPreviewCursors.set(pg,cursor);
 render();
}

/** Share the panel-specific fields between placement and the settings inspector. */
function incidentPlacementFields(existing,target,inline){
 const supported=previewFirmwareSupports(target,DevicePages.INCIDENT_BANNER_BUILD);
 const presence=existing&&!sharedPanelEditor&&!target.demo?panelPresence(target.id):null;
 const showDismissals=presence&&!presence.missing;
 const manageDismissals=showDismissals&&previewFirmwareSupports(target,incidentPermanentDismissBuild);
 const heading=inline?`<section id="incident-permanent-heading" tabindex="-1" aria-label="${esc(studioT('Permanente afmeldingen'))}">`:
  `<section aria-labelledby="incident-permanent-heading">
   <h3 id="incident-permanent-heading" tabindex="-1">${studioT('Permanente afmeldingen')}</h3>`;
 const dismissals=showDismissals?`${heading}
  ${manageDismissals?`<div data-permanent-list></div><p data-permanent-status role="status"></p>
   <button type="button" data-permanent-retry hidden>${studioT('Opnieuw proberen')}</button>`:
   `<p>${esc(studioT('Geïnstalleerd ⟦0⟧ · vereist ⟦1⟧ of nieuwer',{
    0:presence.firmware,1:`0.3.${incidentPermanentDismissBuild}`,
   }))}</p>`}
 </section>`:'';

 const bannerMode=target.incidentBannerMode??(supported?'all':'urgent');
 const choices=new Map(incidentCategoryChoices().map(item=>[item.id,item.name]));
 for(const id of existing?.incidentCategories||[])if(!choices.has(id))choices.set(id,DevicePages.incidentCategoryLabels[id]||id);
 const {recent,banner}=DevicePages.incidentDisplayHours(existing);
 const hoursInput=(name,value,required='')=>`<input type="number" name="${name}" min="1"
   max="${DevicePages.incidentHoursMax}" step="1" value="${value??''}" ${required}>`;
 const notifications=`  <div class="field">
   <select name="incidentBannerMode" aria-label="${esc(studioT('Rode balk op dit paneel'))}">
    <option value="all" ${bannerMode==='all'?'selected':''}>${esc(studioT('Rode balk op dit paneel – alle actieve meldingen'))}</option>
    <option value="urgent" ${bannerMode==='urgent'?'selected':''}>${esc(studioT('Rode balk op dit paneel – alleen urgente meldingen'))}</option>
    <option value="none" ${bannerMode==='none'?'selected':''}>${esc(studioT('Rode balk op dit paneel – geen storingsmeldingen'))}</option>
   </select>
  </div>
  <div class="page-device-settings">
   ${pageTemplateField('Recent tonen (uren)',hoursInput('recent-hours',recent,'required'))}
   ${pageTemplateField('Rode balk tonen (uren)',hoursInput('banner-hours',banner))}
  </div>
  <p class="configuration-hint">${studioT('Laat de duur leeg om meldingen in de rode balk te tonen tot herstel of afmelden.')}</p>`;
 const categories=`  ${Array.from(choices,([id,label])=>`<label class="toggleline"><input type="checkbox" name="category" value="${esc(id)}"
   ${existing?.incidentCategories?.includes(id)?'checked':''}>${esc(studioT(label))}</label>`).join('')}`;
 if(!inline)return {notifications,categories,dismissals,manageDismissals};
 const sections=[['incident-categories','Storingscategorieën',categories],
  ['incident-notifications','Notificatie-instellingen',notifications]];
 if(showDismissals)sections.push(['incident-permanent','Permanente afmeldingen',dismissals]);
 return sections;
}

/** Retain just the incident inputs across a redraw, including incomplete numeric values. */
function incidentFieldDraft(form){
 const values=new FormData(form);
 return {categories:values.getAll('category'),hours:values.get('recent-hours'),
  banner:values.get('banner-hours'),mode:values.get('incidentBannerMode'),days:values.get('incident-dismiss-days')};
}

/** Bind the panel-specific sections in both the creation and inline page forms. */
function bindIncidentSections(form,target,existing,model){
 const fields=typeof panelDesign!=='undefined'&&panelDesign.pending?.incident;
 if(fields){
  for(const input of form.querySelectorAll('[name="category"]'))input.checked=fields.categories.includes(input.value);
  for(const [name,value] of [['incident-dismiss-days',fields.days],['incidentBannerMode',fields.mode],
   ['recent-hours',fields.hours],['banner-hours',fields.banner]])form.elements.namedItem(name).value=value;
 }
 const section=form.querySelector('[data-permanent-list]')?.closest('details');
 // Do not request private panel data until this section is actually opened.
 if(section){
  const load=()=>{
   if(!section.open||!section.isConnected)return;
   section.removeEventListener('toggle',load);
   bindIncidentPermanentDismissals(target);
  };
  section.addEventListener('toggle',load);
  load();
 }
 // Only category edits affect this preview. Button layout redraws must leave it alone.
 form.querySelector('[data-screen-section="incident-categories"]').addEventListener('change',()=>{
  const canvas=form.closest('.compose-work')?.querySelector('[data-compose-canvas]');
  if(!canvas)return;
  canvas.innerHTML=incidentPlacementPreview(form,existing,model);
  mountDesignKeys();
 });
}

/** Preview selected categories without modifying the active page. */
function incidentPlacementPreview(form,existing,model){
 const values=new FormData(form);
 return incidentPagePreview(panel(),{...existing,id:'draft',incidentCategories:values.getAll('category'),
  name:values.get('name')||existing?.name||model.name},model,false,false);
}

/** Read the page and panel settings separately from the page button draft. */
function readIncidentSettings(form,model){
 const values=new FormData(form);
 const banner=values.get('banner-hours');
 const settings={incidentCategories:values.getAll('category'),incidentRecentHours:Number(values.get('recent-hours')),
  incidentBannerHours:banner===''?null:Number(banner),incidentBannerMode:values.get('incidentBannerMode')};
 DevicePages.incidentDisplayHours(settings);
 if(model){
  const days=incidentDismissDays(form);
  if(!DevicePages.incidentDays(days))throw Error('Kies een afmeldtermijn tussen 1 en 3650 dagen, of schakel automatisch afmelden uit.');
  if(days!==(model.autoDismissDays===undefined?DevicePages.incidentDefaultDays:model.autoDismissDays))settings.autoDismissDays=days;
 }
 return settings;
}

/** Edits a placed incident page and shows the selected panel’s permanent dismissals. */
function openIncidentPlacement(model,existing,target,place){
 const host=existing&&typeof document!=='undefined'&&document.querySelector?.('#app [data-compose-devices]');
 const inline=host&&host.querySelector('#place-incident-template');
 let manageDismissals=false;
 if(!inline){
  const fields=incidentPlacementFields(existing,target,false);
  manageDismissals=fields.manageDismissals;
  const body=`<form id="place-incident-template">
   ${fields.notifications}
   ${fields.categories}
   <p role="alert" data-incident-placement-error></p>
  </form>${fields.dismissals}`;
  if(host)host.innerHTML=body+moduleSourceFooter('place-incident-template',false);
  else modal(studioT('Storingspagina instellen'),model.name,body,`<button data-action="close">${studioT('Annuleren')}</button>
   <button class="primary" type="submit" form="place-incident-template">${studioT('Opslaan')}</button>`);
 }
 const form=inline||(host?host.querySelector('form'):$('#place-incident-template'));
 if(inline){
  form.addEventListener('invalid',event=>revealEditorSection(event.target),true);
  bindIncidentSections(form,target,existing,model);
 }else if(host||form.closest?.('.compose-module-grid'))watchPlacementPreview(form,()=>incidentPlacementPreview(form,existing,model));
 /** Validate incident settings before a transition or explicit confirmation. */
 const applyIncidentSettings=()=>{
  try {
   return place(readIncidentSettings(form,inline&&model))!==false;
  }catch(error){
   if(host)panelFormError(form,error.message);
   else form.querySelector('[data-incident-placement-error]').textContent=studioError(error.message);
  }
 };
 if(host)form.stagePanel=applyIncidentSettings;
 form.addEventListener('submit',event=>{event.preventDefault();applyIncidentSettings();});
 if(manageDismissals)bindIncidentPermanentDismissals(target);
}


/** Loads the selected panel’s dismissals and restores an individual row in place. */
function bindIncidentPermanentDismissals(p){
 const list=$('[data-permanent-list]');
 const status=$('[data-permanent-status]');
 const retry=$('[data-permanent-retry]');
 const read=async(key,focusIndex)=>{
  if(retry.disabled)return;
  retry.disabled=true;
  list.setAttribute('aria-busy','true');
  list.querySelectorAll('button').forEach(button=>button.disabled=true);
  status.textContent=studioT(key?'Afmelding opheffen…':'Permanente afmeldingen laden…');
  let focusTarget;
  try{
   const rows=await localStudioRequest('POST','/studio/diagnostics',{action:'panel-permanent-incidents',panelId:p.id,key});
   const hidden=incidentHiddenSources.get(p.id);
   if(hidden){
    const active=new Set(rows.map(row=>row.id));
    for(const [source,ids] of hidden)if(!ids.every(id=>active.has(id)))hidden.delete(source);
    if(!hidden.size)incidentHiddenSources.delete(p.id);
   }
   if(!list.isConnected)return;
   rows.sort((a,b)=>a.room.localeCompare(b.room)||a.name.localeCompare(b.name)||a.category.localeCompare(b.category));
   list.innerHTML=rows.length?`<div class="panel-hardware-table"><table>
    <thead><tr><th scope="col">${studioT('Kamer')}</th><th scope="col">${studioT('Apparaat')}</th><th scope="col">${studioT('Actie')}</th></tr></thead>
    <tbody>${rows.map(({id,name,room,category})=>`<tr><td>${esc(room||'—')}</td><th scope="row"><span class="panel-hardware-row-description">${esc(name)}<small>${esc(category)}</small></span></th>
     <td><button type="button" data-permanent-key="${esc(id)}" aria-label="${esc(studioT('Afmelding voor ⟦0⟧ opheffen',{0:name}))}">${studioT('Opheffen')}</button></td></tr>`).join('')}</tbody>
    </table></div>`:`<p>${studioT('Geen permanente afmeldingen.')}</p>`;
   status.textContent=key?studioT('Permanente afmelding opgeheven.'):'';
   retry.hidden=true;
   if(focusIndex!==undefined){
    const buttons=list.querySelectorAll('[data-permanent-key]');
    focusTarget=buttons[Math.min(focusIndex,buttons.length-1)]||$('#incident-permanent-heading');
   }
  }catch(error){
   if(list.isConnected){
    status.textContent=studioError(error.message);
    retry.hidden=false;
    if(focusIndex!==undefined)focusTarget=retry;
   }
  }finally{
   list.removeAttribute('aria-busy');
   retry.disabled=false;
   list.querySelectorAll('button').forEach(button=>button.disabled=false);
   focusTarget?.focus();
  }
 };
 list.addEventListener('click',event=>{
  const button=event.target.closest('[data-permanent-key]');
  if(button)void read(button.dataset.permanentKey,[...list.querySelectorAll('[data-permanent-key]')].indexOf(button));
 });
 retry.addEventListener('click',()=>void read(undefined,0));
 void read();
}
