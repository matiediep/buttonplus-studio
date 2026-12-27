'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const {setImmediate:nextTurn}=require('node:timers/promises');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const configurationSource=readFileSync(resolve(__dirname,edition,'configuration.js'),'utf8');
 const DevicePages=require(resolve(__dirname,edition,'device-pages.js'));

 test(edition+' mounts saved device lists before the catalogue and ignores stale or failed updates',async()=>{
  const source=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  for(const kind of ['cover','heat','lamp','media','list']){
   for(const outcome of ['ready','left','failed','saving','cached']){
    const template={kind,id:'t'},pg={templateId:'t',devices:[{id:'one'}]},panel={};
    const events=[];
    const host={isConnected:true,querySelector:key=>key==='form'?{}:null,
     removeAttribute:key=>events.push(key)};
    let finish;
    const pending=new Promise(resolve=>{finish=resolve;});
    const ui=vm.createContext({document:{addEventListener(){}},DevicePages,catalog:{},state:{pageTemplates:[template]},
     panelDesign:{},page:()=>pg,panel:()=>panel,studioError:String,toast:assert.fail,
     editorDeviceChoices(){events.push('request');return pending;},
     mockPlacement({existing}){
      assert.equal(existing,pg);
      events.push('rows');
      host.sourceChanged=()=>true;
      if(outcome!=='cached')host.refreshChoices=()=>events.push('choices');
     }});
    vm.runInContext(source,ui);
    ui.openPlacePageTemplate=ui.mockPlacement;
    const mounted=ui.mountModuleSource(host);
    const initial=outcome==='cached'?['rows']:['rows','request'];
    assert.deepEqual(events,outcome==='cached'?['rows','aria-busy']:initial);
    if(outcome==='left')ui.panelDesign={moduleTab:'actions'};
    if(outcome==='saving')host.staging=true;
    finish(outcome!=='failed');
    await mounted;
    assert.deepEqual(events,[...initial,...(outcome==='ready'?['choices']:[]),'aria-busy']);
   }
  }
 });

 test(edition+' waits for available choices when placing an empty device list',async()=>{
  const template={kind:'cover',id:'t'},pg={templateId:'t',devices:[]},panel={};
  let finish,opened=false;
  const ui=vm.createContext({document:{addEventListener(){}},DevicePages,catalog:{},state:{pageTemplates:[template]},
   panelDesign:{},page:()=>pg,panel:()=>panel,studioError:String,toast:assert.fail,
   editorDeviceChoices:()=>new Promise(resolve=>{finish=resolve;}),
   mockPlacement(){opened=true;}});
  vm.runInContext(readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8'),ui);
  ui.openPlacePageTemplate=ui.mockPlacement;
  const mounted=ui.mountModuleSource({isConnected:true,querySelector:()=>null,removeAttribute(){}});
  assert.equal(opened,false);
  finish(true);
  await mounted;
  assert.equal(opened,true);
 });

 test(edition+' includes every solar and battery control in the integrated source FormData',()=>{
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  const controls=editor.match(/<(?:input|select) [^>]*data-(?:solar-|battery-field)[^>]*>/g);
  assert.equal(controls.length,8);
  const names=controls.map(control=>control.match(/\bname="([^"]+)"/)?.[1]);
  assert.ok(names.every(Boolean),'Unnamed controls are skipped when saving or switching sections');
  assert.equal(new Set(names).size,controls.length);
 });

 test(edition+' requires one panel PIN length and removes incompatible PINs only on confirmation',()=>{
  const configured={name:'Matching',length:4,salt:'a'.repeat(32),hash:'b'.repeat(64)};
  const outdated={...configured,name:'Old',length:5};
  const link={pin:{templateId:'pin',codes:['0'.repeat(5)]}};
  const p={id:'one',name:'Test Panel',pages:[{navigation:{1:link}}]};
  let confirm, saves=0;
  const context=vm.createContext({
   DevicePages,panel:()=>p,studioT:String,esc:String,iconImage:()=>'',
   pageTemplateField:(_label,control)=>control,document:{addEventListener(){}},
   modal:()=>{},closeModal:()=>{},$:()=>({addEventListener:(_event,handler)=>{confirm=handler;}}),
   mark:()=>{saves++;},render:()=>{},
  });
  Object.assign(context,{state:{panels:[p],pageTemplates:[]},IconLibrary:require(resolve(__dirname,edition,'icon-library')),
   paletteColorField:()=>'',actionOption:()=>''});
  vm.runInContext(readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8'),context);
  vm.runInContext(configurationSource,context);
  const html=context.panelPinSettings(p);
  assert.match(html,/data-panel-pin-preview/);
  assert.match(html,/<h3>Pincodes beheren<\/h3>/);
  assert.deepEqual([...html.matchAll(/<option value="([^"]*)"\s*(selected)?/g)].map(([,value,selected])=>[value,!!selected]),
   [['3',false],['4',true],['5',false],['6',false]]);
  p.pinSettings={instruction:'',credentials:[configured,outdated]};
  const inputs=[{value:''},{value:''}];
  const rows=p.pinSettings.credentials.map(({name},index)=>({
   dataset:{pinRow:String(index)},querySelector:selector=>selector==='[data-pin-name]'?{value:name}:inputs[index],
  }));
  const length={value:'4',focus(){}};
  const error={hidden:true};
  const form={
   isConnected:true,elements:{namedItem:name=>name==='pin-length'?length:{value:name==='pin-icon'?'lock':''}},
   querySelector:()=>error,querySelectorAll:selector=>selector==='[data-pin-row]'?rows:inputs,
  };
  length.value='7';
  context.savePanelPinForm(form);
  assert.equal(error.hidden,false);
  assert.equal(saves,0);
  length.value='4';
  context.savePanelPinForm(form);
  assert.equal(saves,0);
  assert.equal(p.pinSettings.credentials.length,2);
  confirm();
  assert.equal(saves,1);
  assert.equal(p.pinSettings.length,4);
  assert.deepEqual(Array.from(p.pinSettings.credentials,row=>row.hash),[configured.hash]);
  assert.deepEqual(link.pin,{templateId:'pin'});
 });

 test(edition+' loads incident previews and keeps dismissal on the existing editor route',async()=>{
  const html=readFileSync(resolve(__dirname,edition,'index.html'),'utf8');
  assert.match(html,/<script src="device-pages-ui\.js[^"]*"><\/script><script src="incident-pages-ui\.js[^"]*"><\/script>/);
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const template={id:'alerts-template',kind:'incidents'};
  const pg={id:'alerts',templateId:template.id,incidentCategories:['homey:battery']};
  const panel={id:'test-panel',count:3,pages:[pg]};
  const calls=[];
  const context=vm.createContext({
   DevicePages,pg,panel,template,state:{pageTemplates:[template],panels:[panel]},
   catalog:{homey:true,incidents:[{key:'one',generation:'initial',category:'homey:battery',startedAt:Date.now()-1000,name:'Een buitengewoon lange naam voor een bedrade Garagesensor met batterij',detail:'9%',area:'Garage',icon:'door'}]},
   esc:String,studioT:String,IconLibrary:{get:id=>({id})},iconImage:id=>'<img data-icon="'+id+'">',overviewNameFont:()=>1,previewFirmwareSupports:()=>true,
   screenHTML:(_screen,_style,{content})=>content,devicePagePreviewBars:(_panel,keys)=>JSON.stringify(keys),render:()=>{},
   api:async(method,route,body)=>{calls.push([method,route,body.key,body.generation]);return {dismissed:true};},
  });
  vm.runInContext(feature,context);
  const preview=()=>vm.runInContext('incidentPagePreview(panel,pg,template,false,true)',context);
  assert.match(preview(),/data-value="incident:category:recent"[\s\S]*data-value="incident:category:homey:battery"/);
  template.appearance={recentIcon:'sun',batteryIcon:'camera',dismissIcon:'tv'};
  assert.match(preview(),/data-icon="sun"[^]*data-icon="camera"/);
  await vm.runInContext("navigateIncidentPagePreview('incident:category:recent',panel,pg)",context);
  assert.match(preview(),/data-value="incident:item:0"/);
  assert.match(preview(),/visual-incident-tile-status[^>]*>Batterij laag/);
  assert.match(preview(),/visual-incident-tile hy-nostyle/);
  assert.match(preview(),/…<\/span>/);
  await vm.runInContext("navigateIncidentPagePreview('incident:item:0',panel,pg)",context);
  assert.match(preview(),/data-icon="door"/);
  template.appearance.deviceIcon='info';
  assert.match(preview(),/data-icon="info"[^]*incident:dismiss[^]*"tv"/);
  assert.match(preview(),/visual-incident-detail-name/);
  assert.match(preview(),/…<\/span>/);
  assert.match(preview(),/incident-dismiss/);
  const action=DevicePages.deviceOverviewButtonLayout('Afmelden','incident-dismiss');
  assert.deepEqual([action.icon.x+action.icon.size/2,action.icon.size,action.label.size],[80,38,35]);
  assert.match(preview(),/visual-incident-detail-room[^>]*>Garage</);
  assert.match(preview(),/visual-incident-detail-since">Sinds \d{2}-\d{2}-\d{4} \d{2}:\d{2}/);
  assert.match(preview(),/Batterijniveau<\/span><strong>9%/);
  await vm.runInContext("navigateIncidentPagePreview('incident:dismiss',panel,pg)",context);
  assert.deepEqual(calls,[['POST','/studio/incidents/dismiss','one','initial']]);
  assert.match(preview(),/Geen open meldingen/);
 });

 test(edition+' confirms the Recent selection once and leaves older and newly arrived occurrences',async()=>{
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const template={id:'alerts-template',kind:'incidents'};
  const pg={id:'alerts',templateId:template.id,incidentCategories:['homey:battery'],incidentRecentHours:1};
  const panel={id:'test-panel',count:3,pages:[pg]};
  const now=Date.now();
  const report=(key,urgent,startedAt)=>({key,generation:'g-'+key,category:'homey:battery',name:key,urgent,startedAt});
  const catalog={homey:true,incidents:[report('normal',false,now-30000),report('urgent',true,now-60000),report('old',true,now-7200000)]};
  const calls=[];
  const context=vm.createContext({
   DevicePages,pg,panel,template,state:{pageTemplates:[template],panels:[panel]},catalog,
   esc:String,studioT:(key,values)=>key.replace('⟦0⟧',values?.[0]),IconLibrary:{get:()=>null},iconImage:()=>'',overviewNameFont:()=>1,
   screenHTML:(_screen,_style,{content})=>content,devicePagePreviewBars:(_panel,keys)=>JSON.stringify(keys),render:()=>{},
   previewFirmwareSupports:()=>true,
   api:async(method,route,body)=>{calls.push(body.key);return {dismissed:true};},
  });
  vm.runInContext(feature,context);
  const preview=()=>vm.runInContext('incidentPagePreview(panel,pg,template,false,true)',context);
  const action=name=>vm.runInContext("navigateIncidentPagePreview('incident:"+name+"',panel,pg)",context);
  await action('category:recent');
  context.previewFirmwareSupports=(_panel,minimum)=>minimum<=295;
  assert.match(preview(),/data-value="incident:bulk-open"/);
  context.previewFirmwareSupports=()=>true;
  panel.count=1;
  assert.match(preview(),/data-value="incident:bulk-open"[^>]*>\s+Afmelden<\/button>/);
  panel.count=3;
  const {select}=DevicePages.layout(panel);
  context.previewFirmwareSupports=(_panel,minimum)=>minimum<=296;
  assert.match(preview(),/data-value="incident:item:0"[^>]+left:50\.9375%/);
  context.previewFirmwareSupports=()=>true;
  const recent=preview();
  assert.match(recent,/data-value="incident:item:0"[^>]+left:5\.9375%/);
  assert.match(recent,new RegExp(`"${select[0]}":\\["incident:bulk-open","Afmelden","check"`));
  context.previewFirmwareSupports=(_panel,minimum)=>minimum<=334;
  assert.ok(preview().includes(`"${select[0]}":["incident:bulk-open","Recent afmelden","check"`));
  context.previewFirmwareSupports=()=>true;
  assert.ok(recent.includes(`"${select[1]}":["incident:permanent-open","Nooit meer"`));
  assert.match(recent,new RegExp(`"${select[2]}":\\["incident:item:0","normal"`));
  assert.doesNotMatch(recent,/data-value="incident:bulk-open"/);
  await action('bulk-open');
  assert.match(preview(),/2 meldingen/);
  assert.match(preview(),/incident:bulk-confirm/);
  await action('back');
  assert.equal(calls.length,0);
  await action('bulk-open');
  catalog.incidents.push(report('arrived',false,now));
  assert.match(preview(),/2 meldingen/);
  await action('bulk-confirm');
  assert.deepEqual(calls,['normal','urgent']);
  assert.deepEqual(Array.from(catalog.incidents,incident=>incident.key),['old','arrived']);
  await action('back');
  context.previewFirmwareSupports=(_panel,minimum)=>minimum<=332;
  assert.doesNotMatch(preview(),/incident:category:all|incident:bulk-open/);
  context.previewFirmwareSupports=()=>true;
  assert.match(preview(),/incident:category:all/);
  assert.doesNotMatch(preview(),/incident:bulk-open/);
  for(let i=3;i<=8;i++)catalog.incidents.push(report('old-'+i,false,now-100*3600000));
  await action('category:all');
  assert.match(preview(),/1 \/ 2/);
  assert.equal((preview().match(/class="visual-incident-line"/g)||[]).length,7);
  assert.doesNotMatch(preview(),/old-8/);
  const {next}=DevicePages.layout(panel);
  assert.ok(preview().includes(`"${next}":["incident:next","Meer","next"`));
  await action('next');
  assert.match(preview(),/2 \/ 2/);
  assert.equal((preview().match(/class="visual-incident-line"/g)||[]).length,1);
  assert.match(preview(),/old-8/);
  await action('bulk-open');
  assert.match(preview(),/8 meldingen/);
  assert.match(preview(),/Afmeldingen gelden tot herstel/);
  catalog.incidents.push(report('after-overview',false,now));
  await action('bulk-confirm');
  assert.deepEqual(calls,['normal','urgent','old','arrived','old-3','old-4','old-5','old-6','old-7','old-8']);
  assert.deepEqual(Array.from(catalog.incidents,incident=>incident.key),['after-overview']);
 });

 test(edition+' confirms only the previewed incident sources on the selected panel',async()=>{
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const template={id:'alerts-template',kind:'incidents'};
  const pg={id:'alerts',enabled:true,templateId:template.id,incidentCategories:['homey:battery']};
  const panel={id:'test-panel',count:1,pages:[{enabled:false},pg]};
  const report=key=>({key,generation:'g-'+key,category:'homey:battery',startedAt:Date.now()-1000,name:key});
  const catalog={incidents:[report('one'),report('two')]};
  const calls=[],confirm={isConnected:true};
  let body;
  const context=vm.createContext({
   DevicePages,pg,panel,template,state:{pageTemplates:[template],panels:[panel]},catalog,
   esc:String,studioT:String,IconLibrary:{get:()=>null},iconImage:()=>'',overviewNameFont:()=>1,
   screenHTML:(_screen,_style,{content})=>content,devicePagePreviewBars:(_panel,keys)=>JSON.stringify(keys),
   previewFirmwareSupports:()=>true,render:()=>{},$:()=>confirm,closeModal:()=>{},modal:(_t,_s,html)=>{body=html;},
   localStudioRequest:async(method,route,selection)=>{
    assert.equal(route,'/studio/diagnostics');
    assert.equal(selection.action,'panel-permanent-selection');
    assert.equal(selection.panelId,panel.id);
    assert.equal(selection.page,1);
    calls.push([selection.operation,selection.scope,...selection.ids]);
    return [1,2].map(n=>({id:String(n).repeat(32),name:'Source '+n}));
   },
  });
  vm.runInContext(feature,context);
  const preview=()=>vm.runInContext('incidentPagePreview(panel,pg,template,false,true)',context);
  const action=name=>vm.runInContext("navigateIncidentPagePreview('incident:"+name+"',panel,pg)",context);
  await action('category:recent');
  for(const count of [1,2,3,4,5]){
   panel.count=count;
   assert.match(preview(),/incident:permanent-open/);
   assert.match(preview(),/incident:bulk-open/);
   assert.match(preview(),/incident:item:0/);
  }
  await action('item:0');
  assert.match(preview(),/incident:permanent-open/);
  await action('back');
  await action('back');
  await action('category:all');
  await action('permanent-open');
  assert.deepEqual(calls,[['preview','all','g-one','g-two']]);
  assert.match(body,/Source 1.*Source 2/);
  catalog.incidents.push(report('later'));
  await confirm.onclick();
  assert.deepEqual(calls[1],['confirm','all','1'.repeat(32),'2'.repeat(32)]);
  assert.equal((preview().match(/visual-incident-line/g)||[]).length,1);
  assert.match(preview(),/later/);
  assert.equal(catalog.incidents.length,3);
  assert.equal(vm.runInContext("incidentPanelEntries({id:'other'}).length",context),3);
 });

 test(edition+' preserves the placed incident page title when saving its settings',()=>{
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  const template={id:'incidents',kind:'incidents',name:'Storingsmeldingen'};
  const existing={id:'outages',name:'Storingen',templateId:template.id};
  const context=vm.createContext({
   DevicePages,existing,template,state:{pageTemplates:[template]},
   panel:()=>({}),page:()=>existing,openIncidentPlacement:(_model,_existing,_target,save)=>save({incidentRecentHours:24}),
   placeTemplatePage:(_target,_template,settings)=>settings,
  });
  const openPlacement=editor.slice(editor.indexOf('function openPlacePageTemplate('),editor.indexOf('function askRemovePanelPage('));
  vm.runInContext(openPlacement,context);
  const result=vm.runInContext('openPlacePageTemplate({templateId:template.id,existing})',context);
  assert.equal(result.name,'Storingen');
  assert.equal(result.incidentRecentHours,24);
 });

 test(edition+' uses the placed Recent window while leaving older incidents in their category',()=>{
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const now=Date.now();
  const old={key:'old',category:'homey:battery',startedAt:now-50*3600000};
  const newReport={key:'new',category:'homey:unavailable',startedAt:now-22*3600000};
  const ids=['homey:battery','homey:unavailable'];
  const context=vm.createContext({DevicePages,ids,incidents:[old,newReport]});
  vm.runInContext(feature,context);
  const keys=expression=>vm.runInContext(expression+'.map(item=>item.key).join(",")',context);
  assert.equal(keys("incidentPreviewEntries(ids,'recent',incidents)"),'new,old');
  assert.equal(keys("incidentPreviewEntries(ids,'recent',incidents,24)"),'new');
  assert.equal(keys("incidentPreviewEntries(ids,'homey:battery',incidents,24)"),'old');
 });

 test(edition+' uses the unavailable accent from its category tile through its detail',async()=>{
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const template={id:'alerts-template',kind:'incidents'};
  const pg={id:'alerts',templateId:template.id,incidentCategories:['homey:unavailable','homey:battery']};
  const panel={id:'test-panel',count:3,pages:[pg]};
  const context=vm.createContext({
   previewFirmwareSupports:()=>true,
   DevicePages,pg,panel,template,state:{pageTemplates:[template],panels:[panel]},
   catalog:{homey:true,incidents:[{key:'one',category:'homey:unavailable',name:'Sensor',detail:'Onbeschikbaar',icon:'door'}]},
   esc:String,studioT:String,IconLibrary:{get:id=>({id})},iconImage:(id,color)=>`[${id}:${color}]`,
   overviewNameFont:()=>1,screenHTML:(_screen,_style,{content})=>content,
   devicePagePreviewBars:(_panel,keys)=>JSON.stringify(keys),render:()=>{},
  });
  vm.runInContext(feature,context);
  const preview=()=>vm.runInContext('incidentPagePreview(panel,pg,template,false,true)',context);
  const open=action=>vm.runInContext(`navigateIncidentPagePreview('${action}',panel,pg)`,context);
  assert.match(preview(),/\[warning:#FF8484\]/);
  assert.match(preview(),/\[battery-25:#FFD17B\]/);
  await open('incident:category:homey:unavailable');
  assert.match(preview(),/\[door:#FF8484\]/);
  assert.match(preview(),/"Sensor","door","#FF8484"/);
  await open('incident:item:0');
  assert.match(preview(),/visual-incident-detail is-unavailable/);
  assert.match(preview(),/--incident-status-color:#FF8484/);
  assert.match(preview(),/\[door:#FF8484\]/);
  assert.match(preview(),/visual-incident-detail-status">Onbeschikbaar/);
 });

 test(edition+' opens the incident banner choice and saves the selected mode',()=>{
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const template={name:'Storingen'};
  const target={};
  let markup,submit,settings,mode='urgent';
  const form={addEventListener:(_event,handler)=>{submit=handler;}};
  const context=vm.createContext({
   DevicePages,template,target,esc:String,studioT:String,state:{},catalog:{homey:true},
   pageTemplateField:(_label,input)=>input,previewFirmwareSupports:()=>true,modal:(_title,_name,body)=>{markup=body;},$:()=>form,
   FormData:class{getAll(){return ['homey:battery'];}get(key){return {'recent-hours':'72','banner-hours':'',incidentBannerMode:mode}[key];}},
   save:value=>{settings=value;},
  });
  vm.runInContext(feature,context);
  const open=()=>vm.runInContext('openIncidentPlacement(template,null,target,save)',context);
  open();
  assert.match(markup,/^<form id="place-incident-template">\s*<div class="field">\s*<select name="incidentBannerMode"/);
  assert.match(markup,/value="all" selected>Rode balk op dit paneel – alle actieve meldingen/);
  assert.doesNotMatch(markup,/paneelfirmware|incident-banner-scope/);
  submit({preventDefault(){}});
  assert.equal(settings.incidentBannerMode,'urgent');
  assert.deepEqual(settings.incidentCategories,['homey:battery']);
  mode='none';
  submit({preventDefault(){}});
  assert.equal(settings.incidentBannerMode,'none');
  assert.deepEqual(settings.incidentCategories,['homey:battery']);
  target.incidentBannerMode=settings.incidentBannerMode;
  open();
  assert.match(markup,/value="none" selected>Rode balk op dit paneel – geen storingsmeldingen/);
  target.incidentBannerMode='urgent';
  context.previewFirmwareSupports=()=>false;
  open();
  assert.match(markup,/value="urgent" selected>Rode balk op dit paneel – alleen urgente meldingen/);
  assert.doesNotMatch(markup,/paneelfirmware|incident-banner-scope/);
 });

 test(edition+' restores a dismissal from the selected panel’s incident page settings',async()=>{
  const feature=readFileSync(resolve(__dirname,edition,'incident-pages-ui.js'),'utf8');
  const template={name:'Storingen'};
  const existing={incidentCategories:['homey:battery']};
  const target={id:'keuken'};
  const versions={keuken:'0.3.299',garage:'0.3.299',older:'0.3.298'};
  const rooms={keuken:'Keuken',garage:'Garage'};
  const calls=[];
  const controls={};
  const listeners={};
  let markup,loadError;
  const retry={hidden:true,addEventListener:(event,handler)=>{listeners.retry=handler;},focus(){}};
  const list={
   isConnected:true,addEventListener:(event,handler)=>{listeners[event]=handler;},
   setAttribute(){},removeAttribute(){},querySelectorAll:()=>[],
  };
  Object.assign(controls,{
   '#place-incident-template':{addEventListener(){}},
   '[data-permanent-list]':list,'[data-permanent-status]':{},
   '[data-permanent-retry]':retry,'#incident-permanent-heading':{focus(){}},
  });
  const button={dataset:{permanentKey:'same-source'}};
  const context=vm.createContext({
   DevicePages,template,existing,target,sharedPanelEditor:null,state:{},catalog:{homey:true},
   esc:String,studioT:(key,values)=>key.replace(/⟦(\d+)⟧/g,(_,n)=>values[n]),
   pageTemplateField:(_label,input)=>input,
   panelPresence:id=>({firmware:versions[id]}),
   previewFirmwareSupports:(panel,minimum)=>Number(versions[panel.id].split('.').at(-1))>=minimum,
   modal:(_title,_name,body)=>{markup=body;},$:selector=>controls[selector],
   save:()=>assert.fail('restoring a dismissal must not save the page settings'),studioError:String,
   localStudioRequest:async(method,route,{action,panelId,key})=>{
    calls.push([method,route,action,panelId,key]);
    if(loadError)throw new Error('Paneel offline');
    if(key)delete rooms[panelId];
    return rooms[panelId]?[{id:'same-source',room:rooms[panelId],name:'Deursensor',category:'Batterij laag'}]:[];
   },
  });
  vm.runInContext(feature,context);
  const open=()=>vm.runInContext('openIncidentPlacement(template,existing,target,save)',context);
  open();
  await nextTurn();
  assert.match(markup,/<\/form><section [^>]+>\s*<h3 [^>]+>Permanente afmeldingen/);
  assert.match(list.innerHTML,/Keuken[\s\S]*Deursensor[\s\S]*Opheffen/);
  assert.match(markup,/data-permanent-retry hidden/);
  assert.doesNotMatch(markup,/Opnieuw uitlezen/);
  assert.equal(retry.hidden,true);
  listeners.click({target:{closest:()=>button}});
  await nextTurn();
  assert.match(list.innerHTML,/Geen permanente afmeldingen/);
  assert.equal(retry.hidden,true);
  target.id='garage';
  loadError=true;
  open();
  await nextTurn();
  assert.equal(retry.hidden,false);
  assert.equal(controls['[data-permanent-status]'].textContent,'Paneel offline');
  loadError=false;
  listeners.retry();
  await nextTurn();
  assert.equal(retry.hidden,true);
  assert.match(list.innerHTML,/Garage[\s\S]*Deursensor/);
  target.id='older';
  open();
  assert.match(markup,/Geïnstalleerd 0\.3\.298 · vereist 0\.3\.299 of nieuwer/);
  assert.doesNotMatch(markup,/data-permanent-list/);
  assert.deepEqual(calls,[
   ['POST','/studio/diagnostics','panel-permanent-incidents','keuken',undefined],
   ['POST','/studio/diagnostics','panel-permanent-incidents','keuken','same-source'],
   ['POST','/studio/diagnostics','panel-permanent-incidents','garage',undefined],
   ['POST','/studio/diagnostics','panel-permanent-incidents','garage',undefined],
  ]);
 });

 test(edition+' keeps unrecognised stored templates out of the page creation menu',()=>{
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  assert.doesNotMatch(editor,/function pageTemplatesLibrary|data-action="new-page-template"/);
 });

 test(edition+' labels retained screen and module positions in swap previews',()=>{
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  const context=vm.createContext({esc:text=>text,studioT:text=>text,
   screen:id=>id,moduleBy:id=>id,
   screenHTML:(id,_color,{content})=>id||content,
   barHTML:id=>`<div class="bar">${id}</div>`,
   deviceHTML:()=> 'Fixed page preview',
  });
  vm.runInContext(editor.slice(editor.indexOf('function pageTemplateLayoutPreview'),editor.indexOf('function fixedPageBuilder')),context);
  const initial=vm.runInContext("pageTemplateLayoutPreview(null,[null,null,null],true)",context);
  assert.equal(initial.match(/Blijft staan/g).length,4);
  const selected=vm.runInContext("pageTemplateLayoutPreview('screen-two',[null,'middle-bar',null],true)",context);
  assert.equal(selected.match(/Blijft staan/g).length,2);
  assert.match(selected,/screen-two/);
  assert.match(selected,/middle-bar/);
  assert.equal(vm.runInContext("pageTemplateLayoutPreview(null,[null],false)",context),'Fixed page preview');
 });

 test(edition+' keeps retained links through a swap and removes them when the part is replaced',()=>{
  const preview=readFileSync(resolve(__dirname,edition,'preview-actions.js'),'utf8');
  const context=vm.createContext({DevicePages,panel:{count:3},destination:{id:'swap',navigation:{2:'home',7:'next'}}});
  vm.runInContext(preview.slice(preview.indexOf('function updatedPreviewPartRoutes'),preview.indexOf('function resetPreviewHistory')),context);
  const result=vm.runInContext("updatedPreviewPartRoutes(panel,destination,{screen:null,modules:['new-top',null,null]},{3:'old',5:'old'})",context);
  assert.deepEqual({...result},{2:'swap',5:'old',7:'swap'});
 });
}

for(const edition of editions){
 test(edition+' refreshes PowerWizard choices after an empty catalogue without overwriting other devices',async()=>{
  const sync=readFileSync(resolve(__dirname,edition,'controller-sync-ui.js'),'utf8');
  const requests=[];
  const ui=vm.createContext({state:{},catalog:{homey:true,deviceChoices:true,selectiveLive:true,complete:true,devices:[]},
   studioVisible:()=>true,toast:assert.fail,studioT:String,
   api:async(method,path,body)=>{
    requests.push([method,path,body?.kind]);
    return {devices:requests.length===1?[]:[{id:'wizard'}]};
   }});
  vm.runInContext(sync.slice(sync.indexOf('let catalogueLoad;'),sync.indexOf('function previewSources')),ui);
  assert.equal((await ui.editorDeviceChoices('charger')).devices.length,0);
  const retry=ui.editorDeviceChoices('charger');
  assert.equal(retry,ui.editorDeviceChoices('charger'));
  assert.equal((await retry).devices[0].id,'wizard');
  assert.equal(ui.catalog.devices.length,0);
  assert.deepEqual(requests,Array(2).fill(['POST','/studio/editor/devices','charger']));
  ui.catalog.deviceChoices=false;
  assert.equal((await ui.editorDeviceChoices('charger')).devices[0].id,'wizard');
  assert.deepEqual(requests[2],['GET','/studio/editor/catalogue',undefined]);
 });
 test(edition+' isolates partial choices, shares pending reads and keeps legacy and complete catalogues working',async()=>{
  const sync=readFileSync(resolve(__dirname,edition,'controller-sync-ui.js'),'utf8');
  const pending=[],messages=[];
  const ui=vm.createContext({state:{},catalog:{homey:true,deviceChoices:true,selectiveLive:true,devices:[]},
   studioVisible:()=>true,toast:error=>messages.push(error),studioT:String,
   api:(method,path,body)=>new Promise((resolve,reject)=>pending.push({method,path,body,resolve,reject}))});
  vm.runInContext(sync.slice(sync.indexOf('let catalogueLoad;'),sync.indexOf('function previewSources')),ui);
  // A background read for main screen labels must not block the thermostat picker.
  const background=ui.ensureEditorCatalogue();
  const full=pending.shift();
  const first=ui.editorDeviceChoices('heat');
  assert.equal(first,ui.editorDeviceChoices('heat'));
  assert.equal(pending.length,1);
  assert.equal(pending[0].path,'/studio/editor/devices');
  assert.equal(pending[0].body.kind,'heat');
  pending.shift().resolve({devices:[{id:'heater'}]});
  assert.equal((await first).devices[0].id,'heater');
  assert.equal(ui.catalog.devices.length,0);
  assert.ok(!ui.catalog.complete);
  const failed=ui.editorDeviceChoices('heat');
  pending.shift().reject(new Error('offline'));
  assert.equal(await failed,null);
  assert.deepEqual(messages,['offline']);
  const retry=ui.editorDeviceChoices('heat');
  ui.state={};
  pending.shift().resolve({devices:[{id:'obsolete'}]});
  assert.equal(await retry,null);
  full.resolve({devices:[{id:'old-workspace'}]});
  assert.equal(await background,false);
  ui.catalog.deviceChoices=false;
  const legacy=ui.editorDeviceChoices('cover');
  assert.equal(pending[0].path,'/studio/editor/catalogue');
  pending.shift().resolve({devices:[{id:'blind'}]});
  assert.equal((await legacy).devices[0].id,'blind');
  assert.equal(await ui.editorDeviceChoices('lamp'),ui.catalog);
  assert.equal(pending.length,0);
 });
}
