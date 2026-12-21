'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const {setImmediate:nextTurn}=require('node:timers/promises');

for(const edition of ['../settings','../../standalone-studio/vendor/studio/settings']){
 const source=readFileSync(resolve(__dirname,edition,'page-map-ui.js'),'utf8');
 const configurationSource=readFileSync(resolve(__dirname,edition,'configuration.js'),'utf8');
 const DevicePages=require(resolve(__dirname,edition,'device-pages.js'));

 test(edition+' includes every solar and battery control in the integrated source FormData',()=>{
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  const controls=editor.match(/<(?:input|select) [^>]*data-(?:solar-|battery-field)[^>]*>/g);
  assert.equal(controls.length,8);
  const names=controls.map(control=>control.match(/\bname="([^"]+)"/)?.[1]);
  assert.ok(names.every(Boolean),'Unnamed controls are skipped when saving or switching sections');
  assert.equal(new Set(names).size,controls.length);
 });

 test(edition+' offers one edit action on each waste page in the page map',()=>{
  const waste={id:'waste-template',kind:'waste'};
  const pages=[
   {id:'start',name:'Thuis',enabled:true,modules:[]},
   {id:'waste-1',name:'AFVALBEHEER',enabled:true,templateId:waste.id},
   {id:'waste-2',name:'Afvalbeheer vakantiewoning',enabled:true,templateId:waste.id},
   {id:'lamps',name:'Verlichting',enabled:true,devices:[{}]},
  ];
  const p={id:'test-panel',pages,count:0};
  let click, edited;
  const board={querySelectorAll:()=>[],querySelector:()=>null};
  const context=vm.createContext({
   DevicePages:{...DevicePages,removePage:()=>true},
   modulePageKinds:['waste'],state:{panels:[p],pageTemplates:[waste]},panel:()=>p,page:()=>pages[0],
   location:{protocol:'file:'},catalog:{homey:true},studioT:String,esc:String,
   IconLibrary:{get:()=>({path:''})},studioTrashIcon:()=>'',svg:()=>{},
   document:{addEventListener(type,listener,capture){if(type==='click'&&!capture)click=listener;}},
   openWithEditorCatalogue:(_button,open)=>open(),
   editPageTemplate:(id,{wastePage})=>{edited={id,wastePage};},
  });
  vm.runInContext(source,context);
  context.pageMapPreview=()=>'<div>Voorvertoning</div>';
  const html=context.pageMapView(p);
  assert.doesNotMatch(html,/<button[^>]*>Afvalbeheer<\/button>/);
  assert.doesNotMatch(html,/data-action="place-page-template"/);
  const editable=Array.from(html.matchAll(/<article[^>]+data-map-page="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g))
   .filter(([, ,card])=>card.includes('data-map-devices')).map(([,id])=>id);
  assert.deepEqual(editable,['waste-1','waste-2','lamps']);
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  vm.runInContext(editor.slice(editor.indexOf('function openPlacePageTemplate('),editor.indexOf('function askRemovePanelPage(')),context);
  context.clearPageMapWire=()=>{};
  const editButton={};
  click({target:{closest:selector=>({
   '.page-map':{querySelector:()=>board},
   '[data-map-page]':{dataset:{mapPage:pages[2].id}},
   '[data-map-devices]':editButton,
  })[selector]}});
  assert.deepEqual(edited,{id:waste.id,wastePage:pages[2]});
 });

 test(edition+' does not offer a configured waste page as a shared library template',()=>{
  const waste={id:'waste-template',kind:'waste',device:'studio-waste-ha:calendar',name:'Afvalbeheer'};
  const start={id:'start',name:'Thuis',enabled:true};
  const p={name:'Test Panel',pages:[start]};
  const messages=[];
  const context=vm.createContext({
   DevicePages:{...DevicePages,shortcutSlot:()=>true,canConnect:()=>true},modulePageKinds:['waste'],
   state:{pageTemplates:[waste]},panel:()=>p,catalog:{devices:[]},studioT:String,esc:String,
   $:()=>({}),modal:assert.fail,toast:text=>messages.push(text),document:{addEventListener(){}},
  });
  vm.runInContext(source,context);
  context.openPageMapTemplatePicker();
  context.openPageMapTemplatePicker({page:start.id,button:1});
  assert.deepEqual(messages,['Geen passende sjablonen','Geen passende sjablonen']);
 });

 test(edition+' requires one panel PIN length and removes incompatible PINs only on confirmation',()=>{
  const configured={name:'Matching',length:4,salt:'a'.repeat(32),hash:'b'.repeat(64)};
  const outdated={...configured,name:'Old',length:5};
  const link={pin:{templateId:'pin',codes:['0'.repeat(5)]}};
  const p={name:'Test Panel',pages:[{navigation:{1:link}}]};
  let confirm, saves=0;
  const context=vm.createContext({
   DevicePages,panel:()=>p,studioT:String,esc:String,iconImage:()=>'',configurationCard:(_icon,_title,_hint,body)=>body,
   pageTemplateField:(_label,control)=>control,document:{addEventListener(){}},
   modal:()=>{},closeModal:()=>{},$:()=>({addEventListener:(_event,handler)=>{confirm=handler;}}),
   mark:()=>{saves++;},render:()=>{},
  });
  vm.runInContext(configurationSource,context);
  const html=context.panelPinSettings(p);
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
   isConnected:true,elements:{namedItem:name=>name==='pin-length'?length:{value:''}},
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
   esc:String,studioT:String,IconLibrary:{get:()=>null},iconImage:()=>'',overviewNameFont:()=>1,previewFirmwareSupports:()=>true,
   screenHTML:(_screen,_style,{content})=>content,devicePagePreviewBars:(_panel,keys)=>JSON.stringify(keys),render:()=>{},
   api:async(method,route,body)=>{calls.push([method,route,body.key,body.generation]);return {dismissed:true};},
  });
  vm.runInContext(feature,context);
  const preview=()=>vm.runInContext('incidentPagePreview(panel,pg,template,false,true)',context);
  assert.match(preview(),/data-value="incident:category:recent"[\s\S]*data-value="incident:category:homey:battery"/);
  await vm.runInContext("navigateIncidentPagePreview('incident:category:recent',panel,pg)",context);
  assert.match(preview(),/data-value="incident:item:0"/);
  assert.match(preview(),/visual-incident-tile-status[^>]*>Batterij laag/);
  assert.match(preview(),/visual-incident-tile hy-nostyle/);
  assert.match(preview(),/…<\/span>/);
  await vm.runInContext("navigateIncidentPagePreview('incident:item:0',panel,pg)",context);
  assert.match(preview(),/visual-incident-detail-name/);
  assert.match(preview(),/…<\/span>/);
  assert.match(preview(),/incident-dismiss/);
  const action=DevicePages.deviceOverviewButtonLayout('Afmelden','incident-dismiss');
  assert.deepEqual([action.icon.x+action.icon.size/2,action.icon.size,action.label.size],[80,38,29]);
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
  let markup,submit,settings;
  const form={addEventListener:(_event,handler)=>{submit=handler;}};
  const context=vm.createContext({
   DevicePages,template,target,esc:String,studioT:String,state:{},catalog:{homey:true},
   pageTemplateField:(_label,input)=>input,previewFirmwareSupports:()=>true,modal:(_title,_name,body)=>{markup=body;},$:()=>form,
   FormData:class{getAll(){return ['homey:battery'];}get(key){return {'recent-hours':'72','banner-hours':'',incidentBannerMode:'urgent'}[key];}},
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

 test(edition+' opens the library when the controller has a newer template type',()=>{
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  const context=vm.createContext({DevicePages,configuration:null,esc:text=>text,studioT:text=>{
   assert.equal(typeof text,'string');
   return text;
  },state:{panels:[],pageTemplates:[{id:'newer',name:'New template',kind:'unknown'}]},studioTrashIcon:()=>''});
  vm.runInContext(editor.slice(0,editor.indexOf('function showPageTemplateDeletion')),context);
  const markup=vm.runInContext('pageTemplatesLibrary()',context);
  assert.match(markup,/New template/);
  assert.match(markup,/<p>Paginasjabloon<\/p>/);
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

 test(edition+' exposes all controls on a swap card even with retained parts',()=>{
  const state={pageTemplates:[{id:'swap',kind:'switch',screen:null,modules:[null,'bar',null]}]};
  const panel={id:'panel',count:3};
  const page={templateId:'swap',modules:[]};
  const context=vm.createContext({state,panel,page,DevicePages,DisplayModel:require(resolve(__dirname,edition,'display-model')),document:{addEventListener(){}},
   esc:text=>text,studioT:text=>text,screen:id=>id,moduleBy:id=>id,miniScreenHTML:id=>id,
   ColorPalette:{fieldColor:()=>''},
   screenHTML:(_id,_color,{mapKey})=>mapKey(0,'','')+mapKey(1,'',''),
  });
  vm.runInContext(configurationSource,context);
  vm.runInContext("configuration={panels:[{id:'panel',connectors:[{id:0,type:3}]}]}",context);
  vm.runInContext(source+';pageMapPort=(_page,button)=>`<button data-port="${button}"></button>`',context);
  const html=vm.runInContext('pageMapPreview(panel,page)',context);
  assert.match(html,/data-main-display-rgb="false"/);
  assert.deepEqual([...html.matchAll(/data-port="(\d+)"/g)].map(match=>Number(match[1])),[1,2,3,4,5,6,7,8]);
 });

 test(edition+' keeps retained links through a swap and removes them when the part is replaced',()=>{
  const preview=readFileSync(resolve(__dirname,edition,'preview-actions.js'),'utf8');
  const context=vm.createContext({DevicePages,panel:{count:3},destination:{id:'swap',navigation:{2:'home',7:'next'}}});
  vm.runInContext(preview.slice(preview.indexOf('function updatedPreviewPartRoutes'),preview.indexOf('function resetPreviewHistory')),context);
  const result=vm.runInContext("updatedPreviewPartRoutes(panel,destination,{screen:null,modules:['new-top',null,null]},{3:'old',5:'old'})",context);
  assert.deepEqual({...result},{2:'swap',5:'old',7:'swap'});
 });

 test(edition+' gives starter-template links a physical port on the page map',()=>{
  const template={id:'energy-template',kind:'energy'};
  const energy={id:'energy',templateId:template.id,navigation:{6:'charger'}};
  const p={count:2,barSlots:[1,2],pages:[energy,{id:'charger',name:'Laadpaal',enabled:true}]};
  const editor=readFileSync(resolve(__dirname,edition,'device-pages-ui.js'),'utf8');
  const state={pageTemplates:[template]};
  const context=vm.createContext({DevicePages,p,energy,panel:()=>p,state,
   document:{addEventListener(){}},esc:text=>text,studioT:text=>text,
   screenHTML:(_id,_color,{mapKey})=>mapKey(0,'','')+mapKey(1,'',''),
   energyPagePreview:(panel,_page,_template,_compact,_interactive,_view,mapPort)=>
    vm.runInContext('devicePagePreviewBars(p,{},false,false,{mapPort})',Object.assign(context,{mapPort})),
  });
  vm.runInContext(editor.slice(editor.indexOf('function devicePagePreviewBars('),
   editor.indexOf('\n}',editor.indexOf('function devicePagePreviewBars('))+2),context);
  vm.runInContext(source,context);
  const output=vm.runInContext('pageMapPreview(p,energy)',context);
  assert.match(output,/data-map-port="6"[^>]*title="Knop 6 → Laadpaal"/);
  const free=DevicePages.navigationKeys(p).filter(button=>DevicePages.shortcutSlot(state,p,energy,button));
  assert.deepEqual([...output.matchAll(/data-map-port="(\d+)"/g)].map(match=>Number(match[1])),[...new Set([...free,6])].sort());
  assert.doesNotMatch(output,/page-map-device" inert/);
 });

 test(edition+' attaches arrows to the nearest of eight points on the card',()=>{
  const context=vm.createContext({document:{addEventListener(){}},surface:{left:20,top:30},
   node:{getBoundingClientRect:()=>({left:120,top:130,width:200,height:100})}});
  vm.runInContext(source,context);
  const cases=[
   [[200,30],[200,100]],[[400,150],[300,150]],[[200,270],[200,200]],[[30,150],[100,150]],
   [[30,30],[100,100]],[[400,30],[300,100]],[[400,270],[300,200]],[[30,270],[100,200]],
  ];
  for(const [[x,y],expected] of cases){
   const anchor=vm.runInContext(`pageMapAnchor(surface,node,{x:${x},y:${y}})`,context);
   assert.deepEqual([anchor.x,anchor.y],expected);
  }
 });

 test(edition+' places a new template near the visible centre in a free spot',()=>{
  const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
  const cards=[];
  const board={getBoundingClientRect:()=>rect(30,-80,890,1000),
   parentElement:{getBoundingClientRect:()=>rect(30,-80,890,1000)},querySelectorAll:()=>cards};
  const context=vm.createContext({document:{addEventListener(){}},window:{innerWidth:1000,innerHeight:600},board});
  vm.runInContext(source,context);
  const position=()=>vm.runInContext('pageMapTemplatePosition(board)',context);
  const empty=position();
  assert.deepEqual([empty.x,empty.y],[330,345]);
  cards.push({getBoundingClientRect:()=>rect(360,250,230,190)});
  const occupied=position();
  assert.deepEqual([occupied.x,occupied.y],[330,124]);
 });

 test(edition+' draws around an intervening card and reroutes after either endpoint moves',()=>{
  const wire={innerHTML:'',querySelectorAll:()=>[]};
  const rect=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
  const port={dataset:{mapPort:'2'},getBoundingClientRect:()=>rect(sourceLeft+95,195,10,10)};
  const node=(id,bounds,ports=[])=>({dataset:{mapPage:id},getBoundingClientRect:bounds,
   querySelectorAll:()=>ports,querySelector:()=>({textContent:id})});
  const sourceNode=node('source',()=>rect(sourceLeft,140,120,120),[port]);
  const obstacle=node('obstacle',()=>rect(obstacleLeft,130,165,170));
  const destination=node('target',()=>rect(targetLeft,140,120,120));
  const board={dataset:{pageMap:'p'},getBoundingClientRect:()=>rect(0,0,800,550),
   querySelectorAll:()=>[sourceNode,obstacle,destination],querySelector:()=>wire};
  const navigation={2:{page:'target',gesture:'click',pin:{templateId:'pin',codes:['9876']}}};
  const state={panels:[{id:'p',pages:[{id:'source',name:'Source',enabled:true,navigation},
   {id:'obstacle',enabled:true},{id:'target',enabled:true}]}]};
  let sourceLeft=30,targetLeft=490,obstacleLeft=225;
  const context=vm.createContext({document:{addEventListener(){}},board,state,esc:String,studioT:String,icons:{settings:'<path/>'},
   DevicePages:require(edition+'/device-pages')});
  vm.runInContext(source,context);
  const redraw=()=>{
   vm.runInContext('pageMapWires(board)',context);
   const visible=wire.innerHTML.match(/class="page-map-wire-line page-map-wire-pin" d="([^"]+)"/)[1];
   assert.equal(visible,wire.innerHTML.match(/class="page-map-wire-hit" d="([^"]+)"/)[1]);
   return visible;
  };
  const detour=redraw();
  assert.match(detour,/^M 150 200/);
  assert.match(detour,/Q /);
  assert.match(wire.innerHTML,/aria-label="Source · Knop 2 → target · 1× indrukken · PIN-scherm"/);
  assert.match(wire.innerHTML,/<use href="#page-map-lock" x="-21" y="-21" width="42" height="42"/);
  assert.doesNotMatch(wire.innerHTML,/9876/);
  const points=vm.runInContext(`pageMapRoute({x:130,y:200},{left:30,right:150,top:140,bottom:260},
   {left:490,right:610,top:140,bottom:260}, [{left:225,right:390,top:130,bottom:300}],
   {x:[213,402],y:[118,312]})`,context);
  for(let index=1;index<points.length;index++){
   const a=points[index-1],b=points[index];
   assert.ok(a.x===b.x||a.y===b.y);
   const crosses=Math.min(a.x,b.x)<390&&Math.max(a.x,b.x)>225&&
    Math.min(a.y,b.y)<300&&Math.max(a.y,b.y)>130;
   assert.equal(crosses,false);
  }
  sourceLeft=40;
  assert.notEqual(redraw(),detour);
  targetLeft=185;
  obstacleLeft=360;
  assert.doesNotMatch(redraw(),/Q /);
  assert.equal(navigation[2].page,'target');
 });
 test(edition+' separates parallel, reversed and converging runs while allowing crossings',()=>{
  const context=vm.createContext({document:{addEventListener(){}}});
  vm.runInContext(source,context);
  assert.equal(vm.runInContext(`
   const used={x:new Map(),y:new Map()};
   pageMapReserve([{x:15,y:60},{x:155,y:60}],used);
   !pageMapSegmentFree({x:20,y:60},{x:130,y:60},[],used)&&
    !pageMapSegmentFree({x:130,y:67},{x:20,y:67},[],used)&&
    pageMapSegmentFree({x:130,y:68},{x:20,y:68},[],used)&&
    pageMapSegmentFree({x:40,y:20},{x:40,y:90},[],used)
  `,context),true);
  assert.equal(vm.runInContext(`
   const left={left:28,right:170,top:40,bottom:260};
   const right={left:420,right:562,top:40,bottom:260};
   const track={x:new Map(),y:new Map()};
   const lanes={x:[16,182,408,574],y:[20,55,120,180,285]};
   for(let index=0;index<7;index++){
    const from={x:125,y:82+index*8};
    const route=pageMapRoute(from,left,right,[left,right],lanes,track);
    if(!route||route.some((point,i)=>i&&!pageMapSegmentFree(route[i-1],point,[],track)))
     throw Error('A route has no clear lane');
    pageMapReserve([from,...route],track);
   }
   true
  `,context),true);
 });

 test(edition+' makes room around nearby cards in the canvas',()=>{
  const context=vm.createContext({document:{addEventListener(){}}});
  vm.runInContext(source,context);
  const position=vm.runInContext(`
   const board={style:{}},first={style:{}},second={style:{}};
   const nodes=new Map([
    ['a',{node:first,box:{left:72,right:302,top:70,bottom:420}}],
    ['b',{node:second,box:{left:330,right:560,top:70,bottom:420}}]
   ]);
   pageMapOpenGaps(board,{width:800},nodes,48);
   second.style.marginLeft
  `,context);
  assert.equal(position,'350px');
 });
 test(edition+' arranges around the start page and saves only card positions',()=>{
  let saves=0,renders=0;
  const pages=[
   {id:'a',enabled:true,navigation:{2:{page:'c',gesture:'longpress',pin:{templateId:'pin'}}}},
   {id:'b',enabled:true,canvasPosition:{x:1500,y:500}},
   {id:'c',enabled:true},{id:'start',enabled:true,navigation:{2:'a',3:'b'}},
  ];
  const p={id:'p',startPageId:'start',pages};
  const cards=pages.map(pg=>({dataset:{mapPage:pg.id},offsetWidth:230,offsetHeight:320,
   querySelectorAll:()=>[2,3].map(button=>({dataset:{mapPort:String(button)},
    getBoundingClientRect:()=>({left:80,top:button*30,width:20,height:20})})),
   getBoundingClientRect:()=>({left:0,top:0})}));
  const wires=[['start','2','a'],['start','3','b'],['a','2','c']].map(([from,button,to])=>
   ({dataset:{mapWire:from,mapWireButton:button,mapWireTarget:to}}));
  const board={querySelectorAll:selector=>selector==='[data-map-page]'?cards:wires};
  const context=vm.createContext({document:{addEventListener(){}},DevicePages,panel:()=>p,state:{panels:[p]},board,
   persist:()=>saves++,render:()=>renders++,$:()=>null});
  vm.runInContext(source+';paintPageMapSource=()=>{};',context);
  const design=structuredClone(p);
  assert.equal(vm.runInContext('arrangePageMap(board)',context),undefined);
  assert.equal(saves,1);
  assert.equal(renders,1);
  const positions=pages.map(pg=>({...pg.canvasPosition}));
  assert.deepEqual(positions[3],{x:28,y:26});
  assert.equal(new Set(positions.map(({x,y})=>x+','+y)).size,4);
  assert.deepEqual(pages.map(pg=>pg.navigation),design.pages.map(pg=>pg.navigation));
  assert.deepEqual(pages.map(pg=>pg.id),design.pages.map(pg=>pg.id));
  assert.equal(p.startPageId,design.startPageId);
  vm.runInContext('arrangePageMap(board)',context);
  assert.equal(saves,1);
  assert.deepEqual(pages.map(pg=>({...pg.canvasPosition})),positions);
 });
 test(edition+' labels each type and keeps a configured gesture distinct from a direct route',()=>{
  const context=vm.createContext({document:{addEventListener(){}},studioT:String});
  vm.runInContext(source,context);
  const title=details=>vm.runInContext(`pageMapWireType(${JSON.stringify(details)}).title`,context);
  assert.equal(title({link:{}}),'Paginaverbinding');
  assert.equal(title({returnsToStart:true,link:{pin:{}}}),'Naar startpagina · PIN-scherm');
  assert.equal(title({replacement:true,link:{configured:true}}),'Onderdelen wisselen · Knopactie');
  assert.equal(title({inactive:true,link:{}}),'Paginaverbinding · Knoppositie bezet');
  assert.equal(vm.runInContext(`
   selectedPageMapWire={panel:'p',page:'a',button:'4',gesture:'double'};
   const board={dataset:{pageMap:'p'}};
   !pageMapWireSelected(board,'a','4')&&!pageMapWireSelected(board,'a','4','click')&&
    pageMapWireSelected(board,'a','4','double')
  `,context),true);
 });
 test(edition+' opens a configured connection at the gesture on the owning design',()=>{
  const selectedPanel={count:1,pages:[{id:'p',screen:'home',modules:['controls']}]};
  const calls=[];
  const context=vm.createContext({
   document:{addEventListener(){}},DevicePages,state:{},panel:()=>selectedPanel,editor:{},
   editDesign:(id,kind)=>calls.push([id,kind]),redrawEditorAt:selector=>calls.push(selector),
  });
  vm.runInContext(source,context);
  vm.runInContext('openConfiguredPageMapWire({dataset:{mapConfiguredWire:"p",mapWireButton:"4",mapWireGesture:"double"}})',context);
  assert.deepEqual(calls,[['controls','modules'],'[data-button-action-mode="1-double"]']);
  assert.equal(context.editor.moduleSide,1);
 });

}
