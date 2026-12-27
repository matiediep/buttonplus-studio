'use strict';

/** Keep the normal one-home startup free of extra choices. */
const DesktopHomesUI=(()=>{
 const platforms={homey:'Homey','home-assistant':'Home Assistant',hue:'Philips Hue'};
 let data,loading,switching=false,intent;
 const homeName=()=>data.homes.find(h=>h.id===data.home).name;
 const active=()=>data.profiles.find(p=>p.id===data.selected);
 const title=service=>service.name||platforms[service.type];
 const display=profile=>profile.type==='primary'?homeName():title(profile.services[0]);
 const error=reason=>toast(studioError(reason.message));
 /** Fetch only names, statuses and panel references for the chosen home. */
 async function read(){
  loading??=window.desktopStudio.request('GET','/desktop/homes').then(result=>{
   data=result;
   if(result.intent)intent=result.intent;
   return result;
  }).finally(()=>{loading=null;});
  return loading;
 }
 /** One switch command per window, after the current editor has saved. */
 async function change(command){
  if(switching)return;
  switching=true;
  const dialog=$('#modal');
  try{
   if(StudioUsb.isBusy()||configurationSaving||publishingPanelId||configurationEdits.size||
      rearLightingDrafts.size||hasPaletteEdits()||editor||designConflictChoice||desktopPairBusy)
    throw new Error('Finish your changes before switching.');
   if(designRevision!==lastSavedRevision)await queueSave({notifyError:false});
   else await savePromise;
   if(designRevision!==lastSavedRevision)throw new Error('Finish your changes before switching.');
   if(dialog.open)dialog.inert=true;
   const result=await window.desktopStudio.request('POST','/desktop/homes',{...command,expected:data.selected});
   if(result){
    data=result;
    decorate();
    manage();
   }
  }catch(reason){
   const output=$('#home-feedback');
   if(output)output.textContent=studioError(reason.message);
   else error(reason);
  }finally{dialog.inert=false;switching=false;}
 }
 /** Execute a foreground action after the target profile's own editor has loaded. */
 async function resume(task){
  if(task.action==='panel'){
   view='panels';render();
   if(state.panels.some(p=>p.id===task.id)&&
     (task.type==='homey'&&configuration?.homeyConnection||task.type==='desktop'&&!configuration?.homeyConnection))
    return openLocalDesignPanel(task.id);
   await refreshSharedPanelIndex('desktop');
   const target=sharedPanelIndex?.find(p=>p.id===task.id&&p.controller===task.type);
   if(!target)throw new Error('Paneel niet gevonden.');
   return openSharedPanel(target,'desktop');
  }
  if(task.action==='usb'){
   chooseDesktopUsbController(null);
   return startDesktopUsbChoice(task.type,null,$('.usb-choices'));
  }
  if(task.type==='homey')return showDesktopHomeyConnection();
  if(task.type==='hue')return desktopHueDialog('desktop-hue-manage');
  if(task.type==='home-assistant')return showHomeAssistantConnection(await api('GET','/desktop/ha/link'));
 }
 /** Keep an active editor when possible, otherwise let main replace the complete context. */
 function select(id,task){
  if(id!==data.selected)return change({action:'select',id,intent:task});
  if(!task)return $('#modal').close();
  return resume(task).catch(error);
 }
 /** Render plain text labels and bind actions to validated records, never to addresses. */
 function row(text,detail,run,current=false){
  const button=document.createElement('button');
  button.type='button';button.className='home-row';
  const strong=document.createElement('strong'),small=document.createElement('small');
  strong.textContent=text;small.textContent=detail;
  button.append(strong,small);
  button.onclick=run;
  if(current)button.setAttribute('aria-current','true');
  return button;
 }
 /** Provide the same back and validation behaviour for each home dialog. */
 function sheet(heading,description,back){
  modal(heading,description,'<div class="home-list"></div><p id="home-feedback" role="alert"></p>',
   `<button type="button" id="home-back">${studioT(back?'Back':'Close')}</button>`);
  $('#home-back').onclick=back||(()=>$('#modal').close());
  return $('#modal .home-list');
 }
 /** Name a home or installation without exposing the internal identifier. */
 function edit(action,type,id,value='',task,back=manage){
  const add=action==='add',house=action==='home'||action==='rename-home';
  const body=sheet(studioT(house?'Home name':'Installation name'),house?'':platforms[type],back);
  body.innerHTML=`<form><label class="field"><span>${studioT(house?'Home name':'Installation name')}</span>
    <input required maxlength="60" autocomplete="off"></label>
    <button class="primary" type="submit">${studioT(add?'Continue':'Opslaan')}</button></form>`;
  const input=body.querySelector('input');
  input.value=value;
  input.focus();input.select();
  body.querySelector('form').onsubmit=event=>{
   event.preventDefault();
   void change({action,type,id,name:input.value.trim(),intent:task});
  };
 }
 /** Show service status independently for each matching connection. */
 function serviceRow(profile,service,run){
  const detail=profile.unavailable?studioT('unavailable'):!service.saved?studioT('Set up'):controllerConnectionStatus({connected:service.online});
  return row(title(service),[service.name?platforms[service.type]:'',detail].filter(Boolean).join(' · '),run);
 }
 /** Manage extra installations without adding a setup step to ordinary homes. */
 function manage(){
  const body=sheet(studioT('Homes and connections'),'',null);
  for(const h of data.homes)body.append(row(h.name,h.id===data.home?'✓':'›',()=>select(h.id),h.id===data.home));
  body.append(row(studioT('Add home'),'+',()=>edit('home')),
   row(studioT('Rename home'),homeName(),()=>edit('rename-home',null,null,homeName())));
  const heading=document.createElement('h3');
  heading.textContent=homeName()+' · '+studioT('Koppelingen');body.append(heading);
  for(const p of data.profiles)for(const service of p.services){
   const group=document.createElement('div');group.className='home-service';
   group.append(serviceRow(p,service,()=>select(p.id,{action:'connect',type:service.type})),
    row(studioT('Rename'),'',()=>edit('rename',service.type,p.id,title(service))));
   body.append(group);
  }
  body.append(row(studioT('Add installation'),'+',()=>addPlatform('connect',manage)));
  if(data.canCancel)body.append(row(studioT('Cancel empty setup'),display(active()),()=>change({action:'cancel-empty'})));
 }
 /** Choose a platform, reusing an empty first slot or creating an independent one. */
 function addPlatform(action,back){
  const body=sheet(studioT('Add installation'),homeName(),back);
  for(const [type,name] of Object.entries(platforms)){
   body.append(row(name,'›',()=>{
    const task={type,action},primary=data.profiles[0];
    if(!primary.services.some(s=>s.type===type))return select(primary.id,task);
    edit('add',type,null,'',task,()=>addPlatform(action,back));
   }));
  }
 }
 /** Choose only when there are multiple installations of the requested type. */
 async function route(type,action,back,continueHere,origin){
  await read();
  if(origin&&(!origin.isConnected||!$('#modal').open))return;
  const matches=data.profiles.filter(p=>p.services.some(s=>s.type===type));
  const task={type,action};
  const use=p=>p.id===data.selected?continueHere():select(p.id,task);
  if(matches.length<2)return use(matches[0]||data.profiles[0]);
  const body=sheet(platforms[type],homeName(),back);
  for(const p of matches){
   const service=p.services.find(s=>s.type===type);
   body.append(serviceRow(p,service,()=>use(p)));
  }
  body.append(row(studioT('Add installation'),'+',()=>edit('add',type,null,'',task,back)));
 }
 /** Keep the existing USB selection and route only the installation choice. */
 function usb(type,candidate,grid){
  const back=()=>chooseDesktopUsbController(candidate,type);
  return route(type,'usb',back,()=>startDesktopUsbChoice(type,candidate,$('#modal .home-list')||grid),grid).catch(error);
 }
 /** Keep additional panels actionable even if their controller has gone offline. */
 function decorate(){
  if(!data||!homeyReady)return;
  if(studioAutoQuickStart&&view==='info'&&data.profiles.some(p=>p.panels.length)){
   view='panels';studioAutoQuickStart=false;render();return;
  }
  const crumb=$('.topbar .home-link[data-value="panels"]');
  if(crumb&&view!=='config'){
   crumb.textContent=homeName()+' ▾';
   crumb.onclick=event=>{event.stopPropagation();void read().then(manage).catch(error);};
   crumb.removeAttribute('data-action');
  }
  const heading=$('.panels-heading h1');
  if(heading&&data.profiles.length>1){
   heading.textContent=studioT('Je panelen')+' · '+display(active());
   let section=$('#home-panels');
   if(!section){
    section=document.createElement('section');section.id='home-panels';
    $('.panelgrid')?.after(section);
   }
   const key=JSON.stringify(data.profiles);
   if(section.dataset.index!==key){
    section.dataset.index=key;section.replaceChildren();
    for(const p of data.profiles){
     if(p.id===data.selected)continue;
     const group=document.createElement('div');group.className='home-list';
     group.append(row(display(p),studioT('Open installation')+' ›',()=>select(p.id)));
     for(const panel of p.panels){
      group.append(row(panel.name,(platforms[panel.controller]|| (p.type==='hue'?'Philips Hue':'Desktop'))+' ›',
       ()=>select(p.id,{action:'panel',type:panel.controller,id:panel.id})));
     }
     section.append(group);
    }
   }
  }
  if(data.profiles.length>1){
   if(active().type!=='primary'){
    for(const key of ['homey','home-assistant']){
     const card=$('#connection-'+key);
     if(card&&key!==active().type)card.hidden=true;
    }
   }
   for(const shortcut of document.querySelectorAll('.controller-shortcut')){
    const type=shortcut.dataset.value||'hue';
    const own=active().services.find(s=>s.type===type);
    const matches=data.profiles.filter(p=>p.services.some(s=>s.type===type));
    if(matches.length<2&&(own||active().type==='primary'&&!matches.length))continue;
    const label=shortcut.querySelector('small');
    if(label){
     label.removeAttribute('data-connection-status');
     if(label.id==='hue-status')label.removeAttribute('id');
     const other=matches[0]?.services.find(s=>s.type===type);
     label.textContent=matches.length>1?String(matches.length)+' · '+studioT('Koppelingen'):
      other?controllerConnectionStatus({connected:other.online}):studioT('Set up');
    }
    shortcut.removeAttribute('data-action');
    shortcut.onclick=()=>void route(type,'connect',manage,()=>resume({action:'connect',type})).catch(error);
   }
  }
  if(intent){
   const next=intent;intent=null;
   queueMicrotask(()=>resume(next).catch(error));
  }
 }
 /** Refresh only the visible overview. The controller sessions keep running in main. */
 function refresh(){return read().then(decorate).catch(error);}
 studioPoll(()=>{if(view==='panels'&&data?.profiles.length>1)void refresh();},15000);
 window.addEventListener('load',()=>void refresh(),{once:true});
 return {decorate,usb,refresh,addUsb:candidate=>addPlatform('usb',()=>chooseDesktopUsbController(candidate))};
})();
