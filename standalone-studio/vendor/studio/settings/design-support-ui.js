/** Keep compatibility guidance outside the editable state and the save queue. */
const DesignAdvice=(()=>{
 let local,active,lastWarning;
 const names={homey:'Button+ Studio · Homey','home-assistant':'Button+ Studio · Home Assistant',desktop:'Button+ Studio Desktop'};
 const links={homey:'https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/',
  'home-assistant':'https://my.home-assistant.io/redirect/updates/'};
 /** Bind the statement to the actual connection, never to the platform claimed in a backup. */
 function adopt(snapshot){
  if(local&&!snapshot.catalog&&!snapshot.designSupport&&!snapshot.homeyConnected)return;
  const platform=snapshot.homeyConnected||snapshot.configuration?.homeyConnection?.url?'homey':
   snapshot.catalog?.nativeHomeAssistant?'home-assistant':workspaceEnvironment();
  const context={platform,support:snapshot.offline?null:DesignSupport.read(snapshot.designSupport,platform)};
  local=context;
  if(!snapshot.offline&&!snapshot.designSupport&&platform==='homey'&&window.desktopStudio?.appUpdate){
   // Older Homeys may have only the version route, or neither route. Never delay opening.
   window.desktopStudio.appUpdate('controller-version',platform).then(version=>{
    if(context===local)context.support=DesignSupport.previous(platform,version);
   }).catch(()=>{});
  }
 }
 /** Shared editing may address another controller than the one the editor runs on. */
 function current(){
  const snapshot=sharedPanelEditor?.snapshot;
  if(!snapshot)return local;
  const platform=snapshot.owner?.kind;
  return {platform,support:DesignSupport.read(snapshot.designSupport,platform)};
 }
 /** Render only fixed destinations. Object names and versions are always text. */
 function show(lines,platform,panel,title=studioT('Paneelfirmware')){
  if(active?.open)return;
  const box=document.createElement('dialog');
  active=box;
  box.className='design-advice';
  const heading=document.createElement('h2');
  heading.textContent=title;
  box.setAttribute('aria-label',heading.textContent);
  box.append(heading);
  for(const line of lines){
   const p=document.createElement('p');
   p.textContent=line;
   box.append(p);
  }
  const actions=document.createElement('div');
  actions.className='row';
  const close=document.createElement('button');
  close.textContent=studioT('Sluiten');
  close.onclick=()=>box.close();
  actions.append(close);
  if(platform&&Object.hasOwn(links,platform)){
   const link=document.createElement('a');
   link.href=links[platform];
   link.target='_blank';
   link.rel='noopener noreferrer';
   link.textContent=studioT(platform==='homey'?'Homey-app controleren':'Home Assistant-updates');
   actions.append(link);
  }
  if(platform==='desktop'||panel&&!sharedPanelEditor){
   const button=document.createElement('button');
   button.textContent=studioT(platform==='desktop'?'Desktop bijwerken':'Paneelfirmware');
   button.onclick=()=>{
    box.close();
    if(platform==='desktop'){
     view='configuration';settingsOverview=false;configurationSection='appUpdates';render();
    }else{
     $('#modal')?.close();
     configurationAction('panel-firmware-open',panel.id);
    }
   };
   actions.append(button);
  }
  box.append(actions);
  box.onclose=()=>box.remove();
  document.body.append(box);
  box.showModal();
 }
 /** Explain missing support, distinguishing an unverified legacy controller from an explicit refusal. */
 function explain(item,context,firmware,rejected=false){
  const {platform,support}=context;
  if(!Object.hasOwn(names,platform))return;
  const title=studioT(support?'Werk ⟦0⟧ bij':'Controleer de versie van ⟦0⟧',{0:names[platform]});
  const label=studioT(DesignSupport.features[item.id].label);
  const lines=[item.index?label+' · '+studioT('⟦0⟧ · object ⟦1⟧',{0:item.name||studioT('Alle schermen'),1:item.index}):label];
  // A new feature may have no verified controller release yet.
  const verified=(DesignSupport.features[item.id].verified??DesignSupport.releases)[platform];
  lines.push(support?studioT('Deze versie (⟦0⟧) ondersteunt de gekozen functie niet.',{0:support.installed}):
   verified?studioT('Deze functie werkt met versie ⟦0⟧. Studio kon je versie niet controleren. Werk een oudere versie bij en probeer het opnieuw.',{0:verified}):
   studioT('Werk ⟦0⟧ bij',{0:names[platform]}));
  if(rejected)lines.push(studioT('Je ontwerp staat nog in de editor. Probeer na de update opnieuw op te slaan.'));
  if(firmware)lines.push(firmware.message);
  show(lines,platform,firmware?.panel,title);
  return [title,...lines].join(' ');
 }
 /** Warn when adding a feature without preventing local editing. */
 function adding(id){
  const context=current();
  if(context&&!context.support?.features.includes(id))explain({id},context);
 }
 /** Find the most demanding feature on the selected panel, excluding inactive pages. */
 function firmwareFor(design,id){
  const panel=design.panels.find(p=>p.id===id);
  if(!panel||panel.demo)return;
  const installed=panelPresence(id)?.firmware;
  if(!installed)return;
  const effective=DevicePages.applyFixed(design,panel);
  const issue=DesignSupport.firmwareIssue(DesignSupport.used(design,effective,DisplayModel),installed);
  if(issue)return {panel,message:studioT('⟦0⟧ vereist paneelfirmware ⟦1⟧ of nieuwer op ⟦2⟧ (⟦3⟧).',
   {0:studioT(DesignSupport.features[issue.id].label),1:'0.3.'+issue.minimum,2:panel.name,3:installed})};
 }
 /** Save the draft first. The compiler makes the final check against live hardware. */
 function placement(id){
  const issue=firmwareFor(state,id);
  if(issue){show([issue.message],null,issue.panel);throw new Error(issue.message);}
 }
 /** Warn once per missing feature, retaining the normal local draft and server validation paths. */
 function saving(design){
  const context=current();
  if(!context?.support||DesignSupport.ids.every(id=>context.support.features.includes(id)))return;
  const item=DesignSupport.used(design).find(entry=>!context.support.features.includes(entry.id));
  if(item&&(context.support!==lastWarning?.support||item.id!==lastWarning?.id)){
   lastWarning={support:context.support,id:item.id};
   explain(item,context,publishingPanelId&&firmwareFor(design,publishingPanelId));
  }
 }
 /** Keep the compiler's precise reason for other versioned firmware requirements. */
 function placementFailure(id,error){
  const panel=state.panels.find(p=>p.id===id);
  if(!panel||panel.demo||active?.open)return;
  const detail=error.originalMessage||error.message;
  if(/firmware[^0-9]{0,40}0\.3\.\d{1,6}\b/i.test(detail))
   show([panel.name,studioError(detail)],null,panel);
 }
 /** Interpret only the specific legacy type error, preserving transport and revision failures. */
 function failure(error,design){
  const context=current();
  if(!context)return error;
  const legacy='Aanraakknoppen in het hoofdscherm worden nog niet ondersteund. Gebruik de fysieke knoppen.';
  const matches=[legacy,studioError(legacy),'Main screen touch buttons are unsupported. Use the physical buttons.'];
  const old=matches.includes(error.originalMessage)||matches.includes(error.message);
  if(!old)return error;
  const item=DesignSupport.legacyObject(design);
  if(!item)return error;
  if(!item.id){
   const message=item.name?studioT('Onbekend onderdeel in ⟦0⟧, object ⟦1⟧ (⟦2⟧).',{0:item.name,1:item.index,2:item.type}):
    studioT('Onbekend gedeeld object ⟦0⟧ (⟦1⟧).',{0:item.index,1:item.type});
   return Object.assign(error,{message});
  }
  if(context.support?.features.includes(item.id))return error;
  const message=explain(item,context,publishingPanelId&&firmwareFor(design,publishingPanelId),true);
  return message?Object.assign(error,{message}):error;
 }
 /** Check the untrusted backup before preview, leaving validation to the owning controller. */
 function preview(backup){
  const context=current();
  if(!context)return;
  if(Array.isArray(backup?.requiredFeatures)&&backup.requiredFeatures.some(id=>typeof id==='string'&&!Object.hasOwn(DesignSupport.features,id))){
   const message=studioT('Deze reservekopie vereist een nieuwere versie van ⟦0⟧.',{0:names[workspaceEnvironment()]});
   show([message],workspaceEnvironment(),null,studioT('Werk ⟦0⟧ bij',{0:names[workspaceEnvironment()]}));
   throw new Error(message);
  }
  const items=DesignSupport.used(backup?.data?.state??backup?.state??backup);
  const item=items.find(entry=>!context.support?.features.includes(entry.id));
  if(item)explain(item,context);
 }
 return {adopt,adding,placement,placementFailure,failure,preview,saving};
})();
