'use strict';

/** Keep the normal one-home startup free of extra choices. */
const DesktopHomesUI=(()=>{
 const plusIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>';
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
   if(result.intent){
    // Switching is navigation, even when the new home has no panels yet.
    studioInitialViewPending=false;
    intent=result.intent;
    delete result.intent;
   }
   return result;
  }).finally(()=>{loading=null;});
  return loading;
 }
 /** Save before switching and keep the current controls visible until the next editor is ready. */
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
   document.body.inert=true;
   document.body.setAttribute('aria-busy','true');
   const feedback=document.createElement('div');
   feedback.className='home-progress';
   feedback.setAttribute('role','status');
   const house=command.action==='home'||command.action==='remove-home'||command.action==='select'&&data.homes.some(h=>h.id===command.id);
   feedback.textContent=studioT(house?'Loading home…':'Loading installation…');
   (dialog.open?dialog:document.body).append(feedback);
   const result=await window.desktopStudio.request('POST','/desktop/homes',{...command,expected:data.selected});
   if(result){
    data=result;
    const current=$('#home-picker');
    if(current)current.selectedOptions[0].textContent=homeName();
    decorate();
    manage();
   }
  }catch(reason){
   const output=$('#home-feedback');
   if(output)output.textContent=studioError(reason.message);
   else error(reason);
  }finally{
   document.querySelector('.home-progress')?.remove();
   document.body.removeAttribute('aria-busy');
   document.body.inert=false;
   dialog.inert=false;
   switching=false;
   const picker=$('#home-picker');
   if(picker)picker.value=data.home;
  }
 }
 /** Execute a foreground action after the target profile's own editor has loaded. */
 async function resume(task){
  if(task.action==='overview'){
   if(studioAutoQuickStart){studioAutoQuickStart=false;view='panels';render();}
   return;
  }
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
  if(task.action==='pair'){
   const {panel}=task;
   modal(studioT('Read panel'),'',desktopConnectionNotice('desktop-reading',studioT('Checking panel…')));
   const progress=$('#desktop-reading');
   let checked;
   try{checked=await api('POST','/desktop/inspect',{address:panel.address});}
   catch(reason){if(progress.isConnected)desktopConnectionFeedback(progress,studioError(reason.message),'error');return;}
   if(!progress.isConnected||!$('#modal').open)return;
   if(checked.id!==panel.id||checked.mac?.toLowerCase()!==panel.mac.toLowerCase()||checked.kind!=='studio')
    return desktopConnectionFeedback(progress,studioT('Panel identity changed. Scan again.'),'error');
   desktopNetwork=panel.network;
   desktopCandidates=[checked];
   const dialog=$('#modal');
   desktopPlatformOrigin={dialog,index:0,candidate:checked,code:panel.code,action:actions[task.type]};
   dialog.addEventListener('close',desktopClearPlatformOrigin);
   if(task.type==='hue'&&checked.controller?.kind!=='desktop'&&(!panel.code||checked.pairingReady===false))
    return desktopReturnToPlatforms();
  }
  if(task.action==='usb'){
   chooseDesktopUsbController(null);
   if(task.choose)return usb(task.type,null,$('.usb-choices'));
   return startDesktopUsbChoice(task.type,null,$('.usb-choices'),task.address);
  }
  return connect(task);
 }
 const actions={homey:'controller-connect','home-assistant':'controller-ha-link',hue:'desktop-hue'};
 /** Confirm only the inspected network panel after selecting or authorising its controller. */
 function confirmPanel(type){
  const origin=desktopPlatformOrigin;
  if(!origin?.candidate||origin.usbTarget||!origin.dialog.open||origin.action!==actions[type])return false;
  const {candidate,code}=origin;
  if(candidate.controller?.kind!=='unknown')return false;
  const service=active().services.find(s=>s.type===type);
  const name=service?.name||platforms[type];
  modal(studioT('Add panel'),name+' · '+candidate.name+' · '+candidate.address,
   '<p>'+esc(studioT('Pairing can replace the current panel controller.'))+'</p>'+
   '<label class="field"><span>'+esc(studioT('Installatiecode op het paneel'))+'</span><input id="installation-code" required autocomplete="off" maxlength="5" pattern="[a-zA-Z0-9]{5}"></label>'+
   '<p id="home-feedback" role="status"></p>',
   '<button data-action="close" data-platform-back>'+studioT('Back')+'</button><button id="installation-confirm" class="primary">'+studioT('Connect')+'</button>');
  const field=$('#installation-code'),button=$('#installation-confirm'),output=$('#home-feedback');
  field.value=code||'';
  button.onclick=async()=>{
   if(!field.reportValidity()||desktopPairBusy)return;
   button.disabled=desktopPairBusy=true;
   output.textContent=studioT('Pairing and checking panel…');
   try{
    const {id,mac,address}=candidate;
    const result=await api('POST','/desktop/pair-controller',{type,id,address,mac:mac.toLowerCase(),code:field.value,confirm:true});
    if(!button.isConnected||!origin.dialog.open)return;
    if(result.confirmationRequired){
     modal(studioT('Add a panel to Homey'),name,
      '<p>'+esc(studioT('Open Devices in Homey, choose Add device and select Button+ Studio.'))+'</p>'+
      '<p>'+studioT('Choose ⟦0⟧ in Homey. Then return here to continue.',{0:esc('Button+ '+id+' · Button+ Studio Desktop')})+'</p>',
      '<button data-action="close">'+studioT('Close')+'</button>');
    }else{
     origin.dialog.close();
     if(type==='home-assistant')await refreshHomeAssistant();
     await boot();
    }
   }catch(reason){if(output.isConnected)output.textContent=studioError(reason.message);else error(reason);}
   finally{button.disabled=desktopPairBusy=false;}
  };
  return true;
 }
 /** Reuse the selected controller without entering a second grant or transferring unrelated panels. */
 async function connect({type,action,address}){
  const origin=desktopPlatformOrigin;
  if(type==='homey'){
   if(action!=='pair'||!configuration?.homeyConnection)return showDesktopHomeyConnection();
   if(confirmPanel(type))return;
   const panels=await api('GET','/desktop/homey/sync-panels');
   if(origin!==desktopPlatformOrigin||!origin?.dialog.open)return;
   const matching=panels.filter(p=>p.id.replace(/^btn_/,'')===origin.candidate.id);
   return selectHomeySetupPanel(matching);
  }
  if(type==='hue')return desktopHueDialog(action==='connect'?'desktop-hue-manage':'desktop-hue',address);
  const status=await api('GET','/desktop/ha/link');
  if(origin!==desktopPlatformOrigin||origin&&!origin.dialog.open)return;
  if(action==='pair'&&status.url&&confirmPanel(type))return;
  showHomeAssistantConnection(status);
  if(address)markHomeAssistantFound($('#controller-ha-url'),address);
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
  const body=sheet(studioT(action==='home'?'Add home':house?'Rename home':'Installation name'),house?'':platforms[type],back);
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
 /** Keep installation details selectable as text and put the action in a real Studio button. */
 function choice(name,detail,run){
  const label=studioT('Kiezen');
  const line=document.createElement('div'),info=document.createElement('div');
  const strong=document.createElement('strong'),small=document.createElement('small');
  line.className='installation-choice';
  strong.textContent=name;
  info.append(strong,small);
  const button=document.createElement('button');
  button.type='button';
  button.className='primary';
  button.textContent=label;
  /** Keep the accessible choice in sync after a fresh scan. */
  function describe(value){
   small.textContent=value;
   button.setAttribute('aria-label',[label,name,value].filter(Boolean).join(' · '));
  }
  describe(detail);
  button.onclick=run;
  line.append(info,button);
  return {line,button,describe,detail};
 }
 /** Align the action with the heading of the list it affects. */
 function section(body,title,label,run,add=false){
  const header=document.createElement('div'),heading=document.createElement('h3');
  header.className='installation-header';
  heading.textContent=title;
  const button=document.createElement('button');
  button.type='button';
  button.textContent=label;
  button.onclick=run;
  if(add){
   button.className='primary';
   button.title=label;
   button.setAttribute('aria-label',label);
   button.innerHTML=plusIcon;
  }
  header.append(heading,button);
  body.append(header);
  return button;
 }
 /** Show service status independently for each matching connection. */
 function serviceRow(profile,service,run){
  const detail=profile.unavailable?studioT('unavailable'):!service.saved?studioT('Set up'):controllerConnectionStatus({connected:service.online});
  return choice(title(service),[service.name?platforms[service.type]:'',detail].filter(Boolean).join(' · '),run);
 }
 /** Give icon buttons the translated accessible name and tooltip. */
 function control(label,icon,run){
  const button=document.createElement('button');
  button.type='button';
  button.title=studioT(label);
  button.setAttribute('aria-label',button.title);
  button.innerHTML=icon;
  button.onclick=run;
  return button;
 }
 /** Confirm the named home before submitting the selected profile and its owning home. */
 function confirmRemoval(){
  const id=data.home;
  modal(studioT('Remove home'),homeName(),
   `<p>${esc(studioT('This home and all its installations will disappear from Studio. You cannot undo this in Studio. Local files are kept. Panels and connected systems are unchanged.'))}</p>
    <p id="home-feedback" role="alert"></p>`,
   `<button type="button" id="home-back">${studioT('Cancel')}</button>
    <button type="button" class="danger" id="home-remove">${studioT('Remove home')}</button>`);
  const cancel=$('#home-back');
  cancel.onclick=manage;
  cancel.focus();
  $('#home-remove').onclick=()=>change({action:'remove-home',id});
 }
 /** Keep creation in the footer and actions on the selected home beside its name. */
 function manage(){
  const body=sheet(studioT('Manage home'),'',null);
  const renameHome=section(body,homeName(),studioT('Rename home'),()=>edit('rename-home',null,null,homeName()));
  const add=control('Add a new home',plusIcon,()=>edit('home'));
  add.className='primary home-create';
  add.append(add.title);
  $('#home-back').before(add);
  const remove=control('Remove home',studioTrashIcon(),confirmRemoval);
  remove.className='screen-trash';
  remove.disabled=data.homes.length<2;
  if(remove.disabled)remove.title=studioT('Keep at least one home.');
  renameHome.after(remove);
  section(body,studioT('Koppelingen'),studioT('Add installation'),()=>addPlatform('connect',manage),true);
  for(const p of data.profiles)for(const service of p.services){
   const {line}=serviceRow(p,service,()=>select(p.id,{action:'connect',type:service.type}));
   const rename=document.createElement('button');
   rename.type='button';
   rename.textContent=studioT('Rename');
   rename.onclick=()=>edit('rename',service.type,p.id,title(service));
   line.append(rename);
   body.append(line);
  }
  if(data.canCancel)section(body,display(active()),studioT('Cancel empty setup'),()=>change({action:'cancel-empty'}));
 }
 /** Choose a platform, reusing an empty first slot or creating an independent one. */
 function addPlatform(action,back){
  const body=sheet(studioT('Add installation'),homeName(),back);
  for(const [type,name] of Object.entries(platforms)){
   body.append(choice(name,'',()=>{
    const task={type,action},primary=data.profiles[0];
    if(!primary.services.some(s=>s.type===type))return select(primary.id,task);
    edit('add',type,null,'',task,()=>addPlatform(action,back));
   }).line);
  }
 }
 /** Confirm a known destination without copying an address, token or panel code across homes. */
 function offerSaved(match,back){
  const {type,id,home,choose}=match;
  const destination=data?.homes.find(item=>item.id===home);
  if(!destination||!platforms[type])return error(new Error('Open the current home again.'));
  const usb=Boolean(back)||desktopPlatformOrigin?.usbTarget===type;
  const label=data.home===home?data.profiles.find(p=>p.id===id)?.services.find(s=>s.type===type)?.name:null;
  const name=label?destination.name+' · '+label:destination.name;
  modal(studioT('⟦0⟧ is already linked',{0:platforms[type]}),'',
   '<p>'+esc(studioT('This installation belongs to “⟦0⟧”. Continue there?',{0:name}))+'</p><p id="home-feedback" role="alert"></p>',
   '<button type="button" id="saved-cancel" autofocus>'+studioT('Cancel')+'</button>'+
   '<button type="button" class="primary" id="saved-continue">'+esc(studioT('Continue in ⟦0⟧',{0:name}))+'</button>');
  $('#saved-cancel').onclick=back||(()=>{if(!desktopReturnToPlatforms())$('#modal').close();});
  $('#saved-continue').onclick=()=>select(id,usb?{type,action:'usb',...(choose?{choose:true}:{})}:undefined);
 }
 /** Show saved profiles immediately. Discovery can add results even if every saved system is offline. */
 async function route(type,action,back,continueHere,origin,panel){
  await read();
  if(origin&&(!origin.isConnected||!$('#modal').open))return;
  const matches=data.profiles.filter(p=>p.services.some(s=>s.type===type));
  const task={type,action,...(panel?{panel}:{})};
  const use=async(p,address)=>{
   try{return await (p.id===data.selected?continueHere(address):select(p.id,{...task,address}));}
   catch(reason){error(reason);}
  };
  const others=action==='usb'?data.homes.filter(h=>h.id!==data.home&&h.installations?.some(i=>i.type===type)):[];
  if(type==='desktop'||!matches.length&&!others.length)return use(data.profiles[0]);
  const body=sheet(platforms[type],homeName(),back);
  const again=()=>route(type,action,back,continueHere,null,panel).catch(error);
  const add=address=>edit('add',type,null,'',{...task,address},again);
  if(matches.length)section(body,studioT('Koppelingen'),studioT('Add installation'),()=>add(),true);
  else body.append(choice(studioT('Add installation'),homeName(),()=>use(data.profiles[0])).line);
  const saved=new Map();
  for(const p of matches){
   const service=p.services.find(s=>s.type===type);
   const {line,...entry}=serviceRow(p,service,()=>use(p));
   saved.set(p.id,{...entry,p});
   body.append(line);
  }
  if(others.length){
   const heading=document.createElement('h3');
   heading.textContent=studioT('Other homes');
   body.append(heading);
   for(const home of others){
    const options=home.installations.filter(i=>i.type===type);
    body.append(choice(home.name,platforms[type],()=>offerSaved({...options[0],home:home.id,choose:options.length>1},again)).line);
   }
  }
  if(!matches.length||type==='homey')return;
  const hue=type==='hue';
  const results=document.createElement('div'),status=document.createElement('small');
  results.className='home-list';
  status.setAttribute('role','status');
  const search=section(body,studioT('Local network'),studioT(hue?'Scan again':'Find Home Assistant'),scan);
  body.append(status,results);
  /** Never associate a saved registration by IP. Only a verified Bridge identity can select an existing profile. */
  async function scan(){
   if(search.disabled)return;
   search.disabled=true;
   results.replaceChildren();
   status.textContent=studioT(hue?'Searching for Hue Bridges…':'Searching for Home Assistant…');
   try{
    const found=await api(hue?'GET':'POST',hue?'/desktop/hue/discover':'/ha/discover');
    if(!body.isConnected||!$('#modal').open)return;
    status.textContent=found.length?'':studioT(hue?'No Hue Bridge found. Check its power and network, then scan again or enter its IP address.':'No Home Assistant found. Enter the address manually.');
    if(hue)for(const entry of saved.values()){
     const match=found.find(item=>item.profile===entry.p.id);
     const {button,p,describe,detail}=entry;
     describe(match?match.name+' · '+match.address:detail);
     button.onclick=()=>use(p,match?.address);
    }
    for(const item of found){
     if(hue&&saved.has(item.profile))continue;
     const {line,button}=choice(item.name||platforms[type],item.address||item.url,async()=>{
      button.disabled=true;
      try{
       if(item.requiresConfirmation&&!await api('POST','/ha/discover/verify',{url:item.url}))
        throw new Error('Could not verify this HTTPS address. Choose another or enter it manually.');
       if(button.isConnected&&body.isConnected&&$('#modal').open)add(hue?item.address:item.url);
      }catch(reason){if(body.isConnected)status.textContent=studioError(reason.message);}
      finally{button.disabled=false;}
     });
     results.append(line);
    }
   }catch(reason){status.textContent=studioError(reason.message);}
   finally{search.disabled=false;}
  }
  if(hue)await scan();
 }
 /** Route a network panel through the same chooser as USB, keeping its code only for this handoff. */
 function pair(button){
  const type=Object.keys(actions).find(key=>actions[key]===button.dataset.action);
  const {candidate,code}=desktopPlatformOrigin;
  const panel={id:candidate.id,mac:candidate.mac,address:candidate.address,network:desktopNetwork,code};
  return route(type,'pair',desktopReturnToPlatforms,address=>connect({type,action:'pair',address}),button,panel).catch(error);
 }
 /** Keep the existing USB selection and route only the installation choice. */
 function usb(type,candidate,grid){
  const back=()=>chooseDesktopUsbController(candidate,type);
  return route(type,'usb',back,address=>startDesktopUsbChoice(type,candidate,$('#modal .home-list')||grid,address),grid).catch(error);
 }
 /** Offer new Bridges from the sidebar and the Add panel shortcut as well. */
 function bridges(managing){
  const back=managing?manage:()=>openDesktopPairing();
  return route('hue','connect',back,address=>desktopHueDialog(managing?'desktop-hue-manage':'desktop-hue',address)).catch(error);
 }
 /** Keep the native dropdown mounted during polling with the settings button beside it. */
 function homePicker(){
  const crumb=$('.topbar .home-link[data-value="panels"]');
  if(!crumb)return;
  const group=document.createElement('div');
  group.className='home-picker';
  const selectHome=document.createElement('select');
  selectHome.id='home-picker';
  selectHome.setAttribute('aria-label',studioT('Home'));
  for(const home of data.homes)selectHome.add(new Option(home.name,home.id));
  selectHome.value=data.home;
  selectHome.onchange=()=>{
   if(!switching&&selectHome.value!==data.home)void change({action:'select',id:selectHome.value});
  };
  const settings=control('Manage home',pageGear(),()=>void read().then(manage).catch(error));
  group.append(selectHome,settings);
  crumb.replaceWith(group);
 }
 /** Keep additional panels actionable even if their controller has gone offline. */
 function decorate(){
  if(!data||!homeyReady)return;
  if(studioAutoQuickStart&&view==='info'&&data.profiles.some(p=>p.panels.length)){
   view='panels';studioAutoQuickStart=false;render();return;
  }
  if(view!=='config')homePicker();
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
    if(shortcut.hasAttribute('data-desktop-install'))continue; // Local to Desktop, independent of home or bridge.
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
    shortcut.onclick=()=>void route(type,'connect',manage,address=>resume({action:'connect',type,address})).catch(error);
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
 return {decorate,usb,pair,bridges,offerSaved,confirmPanel,refresh,addUsb:candidate=>addPlatform('usb',()=>chooseDesktopUsbController(candidate))};
})();
