'use strict';
let authenticationDraft=null,authenticationPanelId='';
function authenticationCard(p){
 const a=p.authentication;
 const summary=a?.enabled?`${studioT(a.scope==='panel'?'Gehele paneel':'Per knop via de bibliotheek')} · ${a.seconds} ${studioT('seconden ontgrendeld')}`:studioT('Authenticatie staat uit.');
 return configurationCard('♙',studioT('Toegangsbeveiliging'),summary,`<p>${studioT('Sta fysieke knopbediening alleen toe na een persoonlijke klikreeks op de twee hoofdschermknoppen.')}</p>${a?.enabled&&a.scope==='buttons'?`<p>${studioT('Stel de beveiligde knoppen in de bibliotheek in.')}</p><button type="button" data-action="authentication-library" data-value="${esc(p.id)}">${studioT('Ga naar de bibliotheek')}</button>`:''}<button data-action="authentication-open" data-value="${esc(p.id)}">${studioT('Authenticatie instellen')}</button><p class="configuration-hint">${studioT('Vereist paneelfirmware 0.3.121 of nieuwer. Plaats het ontwerp om wijzigingen toe te passen.')}</p>`);
}
function authenticationDialog(){
 const a=authenticationDraft,p=state.panels.find(p=>p.id===authenticationPanelId);if(!a||!p)return;
 const scrollTop=$('#modal')?.open?$('#modal .modalbody')?.scrollTop:0;
 const select=(values,value,attrs)=>`<select ${attrs}>${values.map(([id,label])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(studioT(label))}</option>`).join('')}</select>`;
 const keys=[['either','Links of rechts'],['left','Links'],['right','Rechts']],gestures=[['click','1× indrukken'],['double','2× indrukken'],['triple','3× indrukken'],['longpress','Lang indrukken']];
 const iconOptions=[['','Geen icoon'],...IconLibrary.all().map(i=>[i.id,i.name])];

 const feedbackIcon=(id,color)=>{
  if(!id)return '';
  const uri='data:image/svg+xml,'+encodeURIComponent(IconLibrary.svg(id,'#FFFFFF',48)).replace(/'/g,'%27');
  return `<span class="auth-feedback-vector" style="background:${esc(color)};mask-image:url('${esc(uri)}');-webkit-mask-image:url('${esc(uri)}')"></span>`;
 };
 const feedback=(key,label)=>`<div class="auth-feedback"><strong>${studioT(label)}</strong><label class="field"><span>${studioT('Icoon')}</span>${select(iconOptions,a[key+'Icon'],`data-auth-field="${key}Icon"`)}</label><label class="field"><span>${studioT('Kleur')}</span><input type="color" data-auth-field="${key}Color" value="${esc(a[key+'Color'])}"></label><span class="auth-icon-preview">${feedbackIcon(a[key+'Icon'],a[key+'Color'])}</span></div>`;
 const fields=(id,body)=>`<fieldset class="auth-section-fields" aria-labelledby="${id}" ${a.enabled?'':'disabled'}>${body}</fieldset>`;
 const policy=editorSettingsCard('auth-policy-title','Beveiliging en ontgrendelingsduur',`
  <label class="auth-enable"><input type="checkbox" data-auth-field="enabled" ${a.enabled?'checked':''}> ${studioT('Authenticatie inschakelen')}</label>
  ${fields('auth-policy-title',`<div class="module-field-pair">
   <label class="field"><span>${studioT('Bescherm')}</span>${select([['panel','Gehele paneel'],['buttons','Per knop via de bibliotheek']],a.scope,'data-auth-field="scope"')}</label>
   <label class="field"><span>${studioT('Ontgrendeld gedurende (seconden)')}</span><input type="number" min="1" max="86400" step="1" data-auth-field="seconds" value="${a.seconds}"></label>
  </div>${a.scope==='buttons'?`<p class="configuration-hint">${studioT('Kies in de bibliotheek per linker- en rechterknop of authenticatie vereist is. Dit kan bij hoofdschermen en knoppenbalken; de beveiliging volgt het ontwerp op iedere pagina.')}</p>`:''}`)}
 `);
 const sequence=editorSettingsCard('auth-sequence-title','Ontgrendelingsreeks',fields('auth-sequence-title',`
  <p>${studioT('De eerste stap moet vrij zijn op alle actieve pagina’s. Elke volgende stap wordt pas na de vorige ingevoerd. Laat bij opeenvolgende klikstappen minstens 350 ms tussen de stappen.')}</p>
  ${a.steps.map((step,i)=>`<div class="auth-step"><strong>${i+1}</strong><label class="field"><span>${studioT('Knop')}</span>${select(keys,step.key,`data-auth-step="${i}" data-auth-property="key"`)}</label><label class="field"><span>${studioT('Actie')}</span>${select(gestures,step.gesture,`data-auth-step="${i}" data-auth-property="gesture"`)}</label>${step.gesture==='longpress'?`<label class="field"><span>${studioT('Minimaal vasthouden (seconden)')}</span><input type="number" min="1" max="60" step="0.1" data-auth-step="${i}" data-auth-property="seconds" value="${step.seconds||5}"></label>`:''}<button type="button" data-action="authentication-remove-step" data-value="${i}" ${a.steps.length===1?'disabled':''} aria-label="${studioT('Stap verwijderen')}">×</button></div>`).join('')}
  <button type="button" data-action="authentication-add-step" ${a.steps.length>=5?'disabled':''}>+ ${studioT('Stap toevoegen')}</button>
  <p class="configuration-hint">${studioT('Lang indrukken telt pas na loslaten. Na 10 seconden tussen stappen of een verkeerde stap vervalt de invoer. Een voltooide reeks ontgrendelt; dezelfde reeks vergrendelt direct als het paneel nog ontgrendeld is.')}</p>
 `));
 const icons=editorSettingsCard('auth-icons-title','Terugmeldingsiconen',fields('auth-icons-title',`
  ${feedback('denied','Bij een geblokkeerde toetsdruk')}${feedback('success','Na succesvol ontgrendelen')}
  <p>${studioT('Een gekozen terugmeldingsicoon verschijnt 1 seconde midden op het grote scherm. De geldigheidsduur is vast en wordt niet verlengd door gewone bediening. Na herstart is het paneel vergrendeld.')}</p>
 `));
 modal(studioT('Authenticatie instellen'),p.name,`${policy}${sequence}${icons}<p id="authentication-error" role="alert" class="configuration-hint"></p>`,`<button data-action="close">${studioT('Annuleren')}</button><button class="primary" data-action="authentication-save">${studioT('Opslaan')}</button>`,{fullScreen:true});
 const body=$('#modal .modalbody');if(body)body.scrollTop=scrollTop||0;
}
document.addEventListener('change',event=>{
 const target=event.target;
 if(!authenticationDraft)return;
 if(target.dataset.authField){const key=target.dataset.authField;authenticationDraft[key]=target.type==='checkbox'?target.checked:target.type==='number'?Number(target.value):target.value;authenticationDialog();}
 if(target.dataset.authStep!==undefined){const step=authenticationDraft.steps[Number(target.dataset.authStep)],key=target.dataset.authProperty;step[key]=key==='seconds'?Number(target.value):target.value;authenticationDialog();}

});
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-action]');if(!button||!button.dataset.action.startsWith('authentication-'))return;
 event.preventDefault();event.stopImmediatePropagation();
 const action=button.dataset.action;
 if(action==='authentication-open'){authenticationPanelId=button.dataset.value;const p=state.panels.find(p=>p.id===authenticationPanelId);authenticationDraft=structuredClone(p.authentication||PanelAuthentication.defaults());delete authenticationDraft.buttons;authenticationDialog();}
 if(action==='authentication-add-step'&&authenticationDraft.steps.length<5){authenticationDraft.steps.push({key:'either',gesture:'click',seconds:5});authenticationDialog();}
 if(action==='authentication-remove-step'&&authenticationDraft.steps.length>1){authenticationDraft.steps.splice(Number(button.dataset.value),1);authenticationDialog();}
 if(action==='authentication-save'&&saveAuthenticationDraft()){$('#modal').close();render();}
 if(action==='authentication-library'){
  if(!button.dataset.value)return;
  authenticationDraft=null;editor=null;view='library';tab='screens';$('#modal').close();render();
 }

},true);

function saveAuthenticationDraft(){
 const p=state.panels.find(p=>p.id===authenticationPanelId);if(!p||!authenticationDraft)return false;
 const candidate={...p,authentication:authenticationDraft},error=PanelAuthentication.check(state,candidate);
 if(error){$('#authentication-error').textContent=studioT(error);return false;}
 p.authentication=structuredClone(authenticationDraft);delete p.authentication.buttons;p.dirty=true;authenticationDraft=null;mark();return true;
}
function libraryAuthenticationField(buttons,side){
 if(!PanelAuthentication.perButtonEnabled(state))return '';
 return `<section class="main-button-card"><label class="toggleline"><input type="checkbox" data-authentication-required="${side}" ${buttons?.authenticationRequired?.[side]?'checked':''}>${studioT('Authenticatie vereist voor deze knop')}</label><p class="configuration-hint">${studioT('Geldt op panelen met authenticatie per knop. De beveiliging volgt dit bibliotheekontwerp op iedere pagina.')}</p></section>`;
}
if(typeof buttonGestureCards==='function'){
 const beforeLibraryAuthentication=buttonGestureCards;
 buttonGestureCards=function(buttons,side,options){return libraryAuthenticationField(buttons,side)+beforeLibraryAuthentication(buttons,side,options);};
}
document.addEventListener('change',event=>{
 const input=event.target;if(input.dataset.authenticationRequired===undefined||!editor)return;
 const side=Number(input.dataset.authenticationRequired);if(side!==0&&side!==1)return;
 const buttons=buttonActionDraft(true);if(!buttons)return;
 buttons.authenticationRequired??=[false,false];buttons.authenticationRequired[side]=input.checked;
});
