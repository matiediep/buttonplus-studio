'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const OpenMeteo=require('../lib/OpenMeteo');
const clock={langCode:'nl',timeZone:'Europe/Amsterdam'};
const location={name:'Diepenveen',latitude:52.29,longitude:6.15,timeZone:clock.timeZone,radar:true};
const cap=(id,type='number',options={})=>({id,type,getable:true,setable:true,min:0,max:100,...options});

if(process.env.TEST_STAGED_HA)test('Native Home Assistant starter cycles the bar on Home and keeps the main display',()=>{
 const web=path.resolve(__dirname,'../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
 const Starter=require(web+'/starter-design'),Pages=require(web+'/device-pages');
 const {starterDesign}=require(web+'/home-assistant-starter');
 const state=starterDesign(Starter,{version:1,screens:[],panels:[],modules:[],palette:require(web+'/color-palette').defaults()},
  {id:'abcdef',name:'Panel'},{firmware:'0.3.379',connectors:[{id:0,type:2},{id:3,type:1}]},
  {catalog:{nativeHomeAssistant:true,gridPower:{gridSource:'ha-entity:grid|measure_power'}},weather:[],clock,t:key=>key});
 const panel=state.panels[0],home=panel.pages[0];
 const sheets=Pages.buttonSheets(panel,home);
 assert.equal(sheets.length,2);
 assert.equal(Pages.check(state),'');
 assert.equal(Pages.shortcutFace(state,panel,home,7).page,sheets[1].id);
 assert.equal(Pages.shortcutFace(state,panel,sheets[1],7).page,home.id);
 assert.equal(sheets[1].navigation[8].page,'incidents-abcdef');
});

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const load=module=>require(path.join(__dirname,root,module));
 const Starter=load('settings/starter-design');
 const Palette=load('settings/color-palette');
 const Pages=load('settings/device-pages');
 const Faces=load('settings/button-faces');
 const Display=load('settings/display-model');
 const ColorScale=load('settings/value-color-scale');
 const {validateState}=load('lib/StudioCompiler');
 const {compileDesign}=load('lib/native/CompileDesign');
 const ha=root!=='..';
 test(root+' puts coverings and incidents on the next button sheet with no separate menu',async()=>{
  const platform=ha?'ha':'homey';
  const firmware='0.3.290';
  const devices=[{id:'shade',name:'Raam',class:'blinds',capabilities:[
   cap('windowcoverings_set','number',{min:0,max:1}),
  ]}];
  const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  const language=load('settings/studio-language');
  const provider=new OpenMeteo({load:()=>[],save:()=>{}});
  const weather=await Starter.weatherSources(async()=>location,input=>provider.select(input,{validate:false}),key=>key);
  const catalog={homey:!ha,nativeHomeAssistant:ha,devices};
  const options={id:'abcdef',name:'Panel',slots:[1,2,3],firmware,catalog,weather,clock,
   t:key=>language.text(key,'nl')};
  const state=validateState(Starter.create(initial,options));
  const {panels:[panel]}=state;
  const [home]=panel.pages;
  const [,sheet]=Pages.buttonSheets(panel,home);
  assert(!panel.pages.some(page=>page.id.startsWith('menu-')));
  assert.equal(sheet.screen,null);
  assert.equal(sheet.templateId,undefined);
  const incident=panel.pages.find(page=>page.id==='incidents-abcdef');
  assert.equal(incident.name,'Storingen');
  assert.deepEqual(incident.incidentCategories,['unavailable','battery','alarm'].map(category=>platform+':'+category));
  assert.equal(home.navigation[7],undefined);
  assert.equal(Pages.shortcutFace(state,panel,home,7).page,sheet.id);
  assert.equal(Pages.shortcutFace(state,panel,sheet,7).page,home.id);
  assert.equal(home.navigation[1],undefined);
  assert(!Object.values(home.navigation).some(({page})=>page===incident.id||page==='cover-abcdef'));
  assert.deepEqual(sheet.navigation,{3:{page:'cover-abcdef',gesture:'click'},4:{page:incident.id,gesture:'click'}});
  const homeScreen=state.screens.find(screen=>screen.id===home.screen);
  assert(!homeScreen.elements.some(element=>element.text==='Meer…'));
  assert(!home.modules[2]&&!sheet.modules[2]);
  const sheetModule=state.modules.find(module=>module.id===sheet.modules[0]);
  assert.deepEqual(sheetModule.topLabels,['RAAMBEKLEDING','STORINGEN']);
  assert.deepEqual(sheetModule.icons,['home-color-cover','warning']);
  const coverings=panel.pages.find(page=>page.id==='cover-abcdef');
  const coverTemplate=Pages.resolve(state,coverings.templateId);
  coverTemplate.appearance={background:'#121314',text:'#DBDEDF',card:'#232425',on:'#96ADFE'};
  const compiled=await compileDesign(state,panel.id,{info:{firmware,connectors:[
   {id:0,type:2},...panel.barSlots.map(id=>({id,type:1})),
  ]}},undefined,undefined,clock);
  const records=new Map();
  for(let offset=1;offset<compiled.wire.length;offset+=7+compiled.wire.readUInt32LE(offset+3)){
   const size=compiled.wire.readUInt32LE(offset+3);
   records.set(compiled.wire[offset]+':'+compiled.wire[offset+1],compiled.wire.subarray(offset+7,offset+7+size));
  }
  assert.equal(records.get('13:1')[24],0xc0|(panel.pages.indexOf(sheet)+1));
  assert.equal(records.get('13:'+(panel.pages.indexOf(sheet)+1))[24],0xc1);
  const coverNumber=panel.pages.indexOf(coverings)+1;
  assert.equal(records.get('13:'+coverNumber)[29],0xfe);
  for(const color of [[0x12,0x13,0x14],[0xdb,0xde,0xdf],[0x23,0x24,0x25],[0x96,0xad,0xfe]])
   assert(records.get('15:'+coverNumber).includes(Buffer.from(color)));
  const weatherPage=panel.pages.find(page=>page.id==='weather-abcdef');
  assert.equal(records.get('13:'+(panel.pages.indexOf(weatherPage)+1))[29],0xfe);
  assert.equal(records.get('13:'+(panel.pages.indexOf(sheet)+1))[12],128|(panel.pages.indexOf(incident)+1));
  assert.equal(records.get('23:'+(panel.pages.indexOf(incident)+1)).readUInt16LE(40),72);
  const again=validateState(Starter.create(state,{...options,rebuild:true}));
  assert.deepEqual(again.modules.map(module=>module.id),state.modules.map(module=>module.id));
  assert.deepEqual(again.pageTemplates.map(template=>template.id),state.pageTemplates.map(template=>template.id));

  const legacy=validateState(Starter.create(initial,{...options,firmware:'0.3.246'}));
  assert(!legacy.panels[0].pages.some(page=>page.incidentCategories));
  const noBars=validateState(Starter.create(initial,{...options,slots:[]}));
  assert(!noBars.panels[0].pages.some(page=>page.incidentCategories));
 });

 test(root+' keeps each overflow section reachable with one button module',async()=>{
  const devices=[
   {id:'shade',name:'Raam',class:'blinds',capabilities:[cap('windowcoverings_set','number',{min:0,max:1})]},
   {id:'light',name:'Licht',class:'light',capabilities:[cap('onoff','boolean')]},
   {id:'heat',name:'Warmte',capabilities:[cap('target_temperature','number',{step:.5,units:'°C'}),cap('measure_temperature')]},
   {id:'speaker',name:'Speler',class:'speaker',capabilities:[cap('speaker_playing','boolean')]},
  ];
  const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  const state=validateState(Starter.create(initial,{
   id:'abcdef',name:'Panel',slots:[2],firmware:'0.3.290',catalog:{homey:true,devices,gridPower:{gridSource:Pages.gridPowerSource}},
   weather:[],clock,t:key=>key,
  }));
  const {panels:[panel]}=state;
  const first=panel.pages[0];
  const sheets=Pages.buttonSheets(panel,first);
  assert(sheets.length>2);
  assert(!panel.pages.some(page=>page.id.startsWith('menu-')));
  const seen=new Set();
  for(const [index,sheet] of sheets.entries()){
   assert.equal(sheet.navigation[5],undefined);
   assert.equal(Pages.shortcutFace(state,panel,sheet,5).page,sheets[(index+1)%sheets.length].id);
   seen.add(sheet.navigation[6].page);
  }
  assert.deepEqual(seen,new Set(panel.pages.filter(page=>!sheets.includes(page)).map(page=>page.id)));
  const compiled=await compileDesign(state,panel.id,{info:{firmware:'0.3.297',connectors:[
   {id:0,type:2},{id:2,type:1},
  ]}},undefined,undefined,clock);
  const routes=new Map();
  for(let offset=1;offset<compiled.wire.length;offset+=7+compiled.wire.readUInt32LE(offset+3)){
   if(compiled.wire[offset]===13)routes.set(compiled.wire[offset+1],compiled.wire.subarray(offset+7,offset+39));
  }
  for(const [index,page] of panel.pages.entries()){
   if(sheets.includes(page))assert.equal(routes.get(index+1)[16],0xc0|(panel.pages.indexOf(sheets[(sheets.indexOf(page)+1)%sheets.length])+1));
   else if(['media','lamp','heat','cover','energy'].some(kind=>page.id===kind+'-abcdef'))
    assert.equal(routes.get(index+1)[21],0xfe,page.id);
  }
 });

 test(root+' includes configured Desktop MQTT incident sources in the starter',()=>{
  const empty={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  const options={id:'abcdef',name:'Panel',slots:[1],firmware:'0.3.290',catalog:{},weather:[],clock,t:key=>key};
  assert(!Starter.create(empty,options).panels[0].pages.some(page=>page.incidentCategories));
  const state=validateState(Starter.create({...empty,incidentSources:[
   {id:'watch',name:'MQTT',broker:'broker-1',topic:'studio/reports'},
  ]},options));
  assert.deepEqual(state.panels[0].pages.find(page=>page.id==='incidents-abcdef').incidentCategories,['mqtt:watch']);
 });

 test(root+' places weather, all eligible devices and five home shortcuts',async()=>{
  const saved=[];
  const provider=new OpenMeteo({load:()=>saved,save:value=>saved.splice(0,saved.length,...value)});
  const weather=await Starter.weatherSources(async()=>location,input=>provider.select(input,{validate:false}),key=>key);
  assert.equal(weather.length,2);
  const caps=ha?[
   cap('state.media_player.living','string',{title:'Living player'}),
   cap('media_playing.media_player.living','boolean'),
   cap('target_temperature.climate.living','number',{units:'°C',step:0.5}),
   cap('measure_temperature.climate.living','number',{units:'°C'}),
  ]:[cap('speaker_playing','boolean'),cap('target_temperature','number',{units:'°C',step:0.5}),cap('measure_temperature','number',{units:'°C'})];
  const devices=[
   {id:ha?'ha-device:living':'living',name:'Living',class:'speaker',capabilities:caps},
   {id:'studio-light-room:kitchen',name:'Kitchen',capabilities:[cap('onoff','boolean'),cap('dim'),cap('lamp_color','string',{setable:false})]},
   {id:'no-lights',name:'Empty room',capabilities:[]},
   {id:'roof',name:'Roof',class:'solarpanel',capabilities:[cap('measure_power','number',{units:'W'}),
    cap('meter_power','number',{units:'kWh'}),cap('meter_power.daily','number',{units:'kWh'})]},
  ];
  const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  for(const slots of [[1,2,3],[1,3],[2],[]]){
   const connectors=[{id:0,type:2},...slots.map(id=>({id,type:1}))];
   const state=validateState(Starter.create(initial,{
    id:'abcdef',name:'Panel',slots,firmware:'0.3.194',catalog:{devices,
     nativeHomeAssistant:ha,automaticBattery:slots.length!==2,solar:[{name:'Roof',power:'ha-entity:roof|measure_power.sensor.roof'}],gridPower:{gridSource:ha?'ha-entity:grid|measure_power':'studio-energy|net_power'}},
    weather:slots.length===3?weather:weather.slice(0,1),clock,t:key=>key,
   }));
   const {panels:[panel]}=state;
   const kinds=slots.length?['media','lamp','heat','weather','energy']:['weather','energy'];
   assert.deepEqual(panel.pages.slice(1,1+kinds.length).map(page=>page.id),kinds.map(kind=>kind+'-abcdef'));
   assert.deepEqual(panel.pages.flatMap(page=>page.devices||[]).map(device=>device.name),
    slots.length?(ha?['Living player','Kitchen','Living']:['Living','Kitchen','Living']):[]);
   const compiled=await compileDesign(state,panel.id,{info:{firmware:'0.3.194',connectors}},undefined,undefined,clock);
   assert(compiled.values.some(binding=>binding.source.startsWith('studio-open-meteo:')));
   assert.equal(compiled.values.some(binding=>binding.source.startsWith('studio-buienradar-gps:')),slots.length===3);
   assert(compiled.localPageRoutes);
   const home=panel.pages.find(page=>page.id==='home-abcdef');
   const homeElements=state.screens.find(screen=>screen.id===home.screen).elements;
   const temperature=homeElements.find(element=>element.source==='studio-system|panel_temperature');
   const day=Display.mainBox(homeElements.find(element=>element.source==='studio-system|date-day'));
   const month=Display.mainBox(homeElements.find(element=>element.source==='studio-system|date-month'));
   const reading=Display.mainBox(temperature);
   assert.equal(temperature.fontFamily,'inter');
   assert.equal(temperature.textAlign,'center');
   const readingCenter=reading.x+(reading.width+Display.valueIconWidth(reading))/2;
   const dayCenter=day.x+day.width/2;
   assert(Math.abs(readingCenter-dayCenter)<=2);
   assert.equal(reading.height,40);
   assert(reading.y>=month.y+month.height);
   if(home.navigation?.[1])assert(reading.y+reading.height<=Display.HEIGHT*.8);
   else assert.equal(reading.y+reading.height/2,Math.round((month.y+month.height+Display.HEIGHT)/2));
   assert.equal(temperature.valueIcon,'temperature');
   assert.deepEqual(['19,0','20,0','21,0','22,0','22,5','23,0'].map(
    value=>ColorScale.colorAt(temperature.colorScale,`${value} °C`)),
   ['#f9e65c','#ffcb50','#ffa447','#f64a31','#e64132','#d53833']);
   assert(compiled.values.some(binding=>binding.source===temperature.source));
   const shortcuts={
    0:{1:'weather',2:'energy'},
    1:{2:'energy',1:'weather',[slots[0]*2+1]:'media'},
    2:{2:'energy',[slots[0]*2+1]:'media',[slots[0]*2+2]:'lamp',[slots[1]*2+1]:'heat',[slots[1]*2+2]:'weather'},
    3:{3:'media',4:'lamp',5:'heat',6:'weather',7:'energy'},
   }[slots.length];
   const expectedHomeLinks=Object.entries(shortcuts).map(([button,section])=>[button,section+'-abcdef']);
   if(slots.length===1)expectedHomeLinks.push([slots[0]*2+2,'menu-abcdef']);
   assert.deepEqual(home.navigation,Object.fromEntries(expectedHomeLinks.map(([button,page])=>[button,{page,gesture:'click'}])));
   const homeIcons=homeElements.filter(element=>element.type==='icon').map(element=>element.icon);
   const buttonIcons=home.modules.flatMap(id=>state.modules.find(module=>module.id===id).icons);
   const expectedIcons={
    0:['weather','energy'],
    1:['audio','weather','energy'],
    2:['audio','light','heating','weather','energy'],
    3:['audio','light','heating','weather','energy'],
   }[slots.length].map(key=>'home-color-'+key);
   assert.deepEqual([...buttonIcons,...homeIcons].filter(id=>id?.startsWith('home-color-')).sort(),expectedIcons.sort());
   const menuSections=slots.length===1?['lamp','heat']:[];
   const menuId=index=>'menu-abcdef'+(index?'-'+index:'');
   menuSections.forEach((section,index)=>{
    assert.deepEqual(panel.pages.find(page=>page.id===menuId(index)).navigation,{
     1:{page:index+1<menuSections.length?menuId(index+1):home.id,gesture:'click'},
     2:{page:section+'-abcdef',gesture:'click'},
    });
   });
   assert(state.screens.every(screen=>screen.mainButtons.actions.every(action=>!action.startsWith('page|'))));
   assert.equal(panel.homeReturnSeconds,30);
   let encodedHomeReturn;
   const routes=new Map();
   for(let at=1;at<compiled.wire.length;at+=7+compiled.wire.readUInt32LE(at+3)){
    if(compiled.wire[at]===13)routes.set(compiled.wire[at+1],compiled.wire.subarray(at+7,at+39));
    if(compiled.wire[at]===19)encodedHomeReturn=compiled.wire.readUInt32LE(at+7);
   }
   assert.equal(encodedHomeReturn,30);
   for(const [index,page] of panel.pages.entries()){
    for(const [button,{page:destination}] of Object.entries(page.navigation||{}))
     assert.equal(routes.get(index+1)[(button-1)*4],0x80|(panel.pages.findIndex(page=>page.id===destination)+1));
   }
   for(const [index,moduleId] of home.modules.entries()){
    const module=state.modules.find(item=>item.id===moduleId);
    assert.deepEqual(module.actions,['none','none']);
    for(const side of [0,1]){
     const active=!!Pages.navigationEntry(home,slots[index]*2+side+1);
     assert.equal(Faces.topLabel(module,side),active?module.topLabels[side]:'');
     if(active){
      if(module.icons[side]===Pages.moreArrow.icon){
       assert.equal(Faces.topLabel(module,side),'');
       assert.deepEqual(module.buttonLayouts[side],{type:2,size:Pages.moreArrow.size});
      }else{
       assert.match(Faces.topLabel(module,side),/^[A-Z]+$/);
       assert.equal(module.buttonLayouts[side].labelSize,20);
      }
     }
     else assert.deepEqual(Faces.layoutFace(state,module,side,false).text,'');
    }
   }
   if(slots.length===3){
    const labels=['AUDIO','LIGHT','HEATING','WEATHER','ENERGY'];
    assert.deepEqual(home.modules.flatMap(id=>{
     const module=state.modules.find(item=>item.id===id);
     return [0,1].map(side=>Faces.topLabel(module,side));
    }),[...labels,'']);
    for(let at=1;at<compiled.wire.length;at+=7+compiled.wire.readUInt32LE(at+3)){
     if(compiled.wire[at]!==3||compiled.wire[at+1]!==1)continue;
     const views=compiled.wire.subarray(at+7,at+7+compiled.wire.readUInt32LE(at+3)).toString('utf8');
     for(const label of labels)assert.equal(views.split(label).length-1,1);
    }
   }

   const weatherIndex=panel.pages.findIndex(page=>page.id==='weather-abcdef')+1;
   assert.equal(routes.get(weatherIndex).length,32);
   const revised=await compileDesign(state,panel.id,{info:{firmware:'0.3.200',connectors}},undefined,undefined,clock);
   const weatherRoutes=[];
   for(let at=1;at<revised.wire.length;at+=7+revised.wire.readUInt32LE(at+3)){
    if(revised.wire[at]===13&&revised.wire[at+1]===weatherIndex)
     weatherRoutes.push(...revised.wire.subarray(at+7,at+7+revised.wire.readUInt32LE(at+3)));
   }
   const weatherKeys=load('settings/weather-templates').pageKeys(panel,Pages.resolve(state,panel.pages[weatherIndex-1].templateId));
   assert.equal(weatherRoutes.length,33);
   assert.equal(weatherRoutes[32],weatherKeys.filter(tab=>tab.id!=='back').reduce((mask,tab)=>mask|(1<<(tab.button-1)),0));
   assert.equal(weatherRoutes[(weatherKeys[0].button-1)*4],0xff);

   const energy=panel.pages.find(page=>page.id==='energy-abcdef');
   const template=Pages.resolve(state,energy.templateId);
   assert.deepEqual(template.solar,[ha?{name:'Roof',power:'ha-entity:roof|measure_power.sensor.roof'}:
    {name:'Roof',power:'roof|measure_power',today:'roof|meter_power.daily'}]);
   assert(compiled.values.some(binding=>Pages.solarSpec(binding.source)?.kind==='power'));
   assert.deepEqual(template.battery,slots.length===2?undefined:{mode:'auto'});
   for(const source of Object.values(Pages.batterySources))
    assert.equal(compiled.values.some(binding=>binding.source===source),slots.length!==2);
   const back=slots.length?slots.at(-1)*2+2:2;
   assert.equal(Pages.navigationTarget(energy,back),'home-abcdef');
   assert.equal(Pages.energyElements(template,key=>key,'overview',undefined,panel,energy)
    .some(element=>element.text==='Terug'),!slots.length);
   const keys=Pages.energyKeys(panel,energy);
   assert(keys.some(key=>key.view==='solar'));
   if(slots.length)assert(keys.some(key=>key.button===back&&key.target==='home-abcdef'&&key.name==='Terug'));
   const energyNumber=panel.pages.indexOf(energy)+1;
   for(let at=1;at<compiled.wire.length;at+=7+compiled.wire.readUInt32LE(at+3)){
    if(compiled.wire[at]===13&&compiled.wire[at+1]===energyNumber)
     assert.equal(compiled.wire[at+7+(back-1)*4],0x81);
   }
  }
 });

 test(root+' omits unavailable sections, modules and links before assigning shortcuts',()=>{
  const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  const options={id:'abcdef',name:'Panel',slots:[2],firmware:'0.3.197',weather:[],clock,t:key=>key};
  const create=devices=>validateState(Starter.create(initial,{...options,catalog:{devices}}));
  const empty=create([{id:'sensor',name:'Temperature only',capabilities:[cap('measure_temperature')]}]);
  assert.deepEqual(empty.panels[0].pages.map(page=>page.id),['home-abcdef']);
  assert.equal(empty.panels[0].pages[0].navigation,undefined);
  assert.deepEqual(empty.modules,[]);
  assert.deepEqual(empty.pageTemplates.map(template=>template.kind),['fixed']);
  const light=create([{id:'studio-light-room:kitchen',name:'Kitchen',capabilities:[cap('onoff','boolean')]}]);
  const [home,lamps]=light.panels[0].pages;
  assert.equal(light.panels[0].pages.length,2);
  assert.equal(lamps.id,'lamp-abcdef');
  assert.deepEqual(home.navigation,{5:{page:lamps.id,gesture:'click'}});
  assert.deepEqual(light.modules[0].topLabels,['LIGHT','']);
  assert.deepEqual(light.modules[0].icons,['home-color-light',null]);
 });

 test(root+' defaults only new panels to 30 seconds on supported firmware',()=>{
  const options={id:'abcdef',name:'Panel',slots:[],firmware:'0.3.197',catalog:{},weather:[],clock,t:key=>key};
  const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  const seconds=(state,overrides)=>Starter.create(state,{...options,...overrides}).panels[0].homeReturnSeconds;
  assert.equal(seconds(initial),30);
  assert.equal(seconds(initial,{firmware:'0.3.174'}),undefined);
  const existing={...initial,panels:[{id:options.id}]};
  assert.equal(seconds(existing,{newPanel:true}),30);
  assert.equal(seconds(existing),undefined);
  assert.equal(seconds(initial,{newPanel:false}),undefined);
  for(const value of [0,45]){
   existing.panels[0].homeReturnSeconds=value;
   assert.equal(seconds(existing),value);
  }
 });

 test(root+' recreates a single library set while keeping reused designs',()=>{
  const initial={version:1,screens:[{id:'personal',name:'Personal',elements:[]}],modules:[],
   panels:[],palette:Palette.defaults()};
  const options={id:'abcdef',name:'Panel',slots:[2],firmware:'0.3.197',weather:[],clock,t:key=>key,
   catalog:{gridPower:{gridSource:'studio-energy|net_power'}}};
  const old=Starter.create(Starter.create(initial,options),options);
  const oldEnergyPage=old.panels[0].pages.find(page=>page.id==='energy-'+options.id);
  const oldEnergy=Pages.resolve(old,oldEnergyPage.templateId);
  Object.assign(oldEnergy,{supplierSurchargeCtPerKwh:2,energyTaxCtPerKwh:9.161,energyTaxExcludesVat:true,energyVatPercent:21});
  const reused=old.pageTemplates.find(template=>template.id==='starter-abcdef-fixed-home');
  const outside={...old.panels[0],id:'112233',count:1,pages:[{
   id:'other-home',name:'Shared',enabled:true,templateId:reused.id,screen:null,modules:[],
  }]};
  old.panels.push(outside);
  const original=structuredClone(old);
  const reset=state=>validateState(Starter.create(state,{...options,rebuild:true}));
  const first=reset(old);
  const second=reset(first);
  for(const key of ['screens','modules','pageTemplates'])assert.deepEqual(second[key],first[key]);
  assert.deepEqual(old,original);
  assert.deepEqual(second.panels[1],outside);
  assert.deepEqual(second.pageTemplates.find(t=>t.id===reused.id),reused);
  const primary=second.panels[0];
  const energy=Pages.resolve(second,primary.pages.find(page=>page.id===oldEnergyPage.id).templateId);
  assert.deepEqual(Pages.energyPriceTariff(energy),Pages.energyPriceTariff(oldEnergy));
  assert.equal(energy.energyTaxExcludesVat,true);
  assert.equal(energy.energyVatPercent,21);
  assert.equal(second.pageTemplates.filter(template=>template.kind==='energy').length,1);
  const home=primary.pages[0];
  const template=Pages.resolve(second,home.templateId);
  assert.notEqual(template.id,reused.id);
  assert.equal(template.name,reused.name+' (2)');
  Pages.assertUniqueTemplateNames(second);
  assert.equal(template.kind,'fixed');
  assert.equal(template.screen,home.screen);
  assert.deepEqual(template.modules,home.modules);
  assert(second.screens.some(screen=>screen.id===reused.screen));
  assert(second.modules.some(module=>module.id===reused.modules[0]));
  assert(!second.screens.some(screen=>screen.id==='starter-abcdef-heat'));
  assert(second.screens.some(screen=>screen.id==='personal'));
  const edited={...second,pageTemplates:second.pageTemplates.map(item=>item.id===template.id?
   {...item,screen:'personal'}:item)};
  assert.equal(Pages.applyFixed(edited,primary).pages[0].screen,'personal');
  assert.deepEqual(Pages.applyFixed(edited,primary).pages[0].navigation,home.navigation);
 });

 test(root+' preserves grouped button modules on a starter rebuild and keeps groups out of the panel archive',()=>{
  const ready={version:1,screens:[],panels:[],modules:[
   {id:'starter-abcdef-bar-1',name:'Grouped',left:'A',right:'B',actions:['none','none']},
   {id:'starter-abcdef-bar-2',name:'Unused',left:'A',right:'B',actions:['none','none']},
  ],moduleGroups:[{id:'group',name:'Lighting',moduleIds:['starter-abcdef-bar-1']}]};
  const bad=structuredClone(ready);
  bad.moduleGroups.push({id:'other',name:'Other',moduleIds:['starter-abcdef-bar-1']});
  assert.throws(()=>validateState(bad),/Een knopmodule kan in één bestaande groep staan/);
  bad.moduleGroups[1].moduleIds=['missing'];
  assert.throws(()=>validateState(bad),/Een knopmodule kan in één bestaande groep staan/);
  const draft=validateState(Starter.create(ready,{
   id:'abcdef',name:'Panel',slots:[],firmware:'0.3.197',catalog:{},clock,t:key=>key,rebuild:true,
  }));
  assert.deepEqual(draft.modules.map(module=>module.id),['starter-abcdef-bar-1']);
  assert.deepEqual(draft.moduleGroups,ready.moduleGroups);
  const Archive=load('lib/native/ConfigurationArchive');
  const ungrouped=structuredClone(draft);
  delete ungrouped.moduleGroups;
  assert.equal(Archive.selectState(draft,'abcdef').moduleGroups,undefined);
  assert.equal(Archive.designFingerprint(draft,'abcdef'),Archive.designFingerprint(ungrouped,'abcdef'));
 });

 test(root+' keeps every room and device when the starter exceeds the legacy device count',async()=>{
  const make=(count,build)=>Array.from({length:count},(_,index)=>build(String(index+1).padStart(2,'0')));
  const rooms=make(15,n=>({id:'studio-light-room:room-'+n,name:'Kamer '+n,
   capabilities:[cap('onoff','boolean'),cap('lamp_color','string',{setable:false})]}));
  const media=make(11,n=>({id:'media-'+n,name:'Speler '+n,class:'speaker',capabilities:ha?
   [cap('state.media_player.player_'+n,'string',{title:'Speler '+n}),cap('media_playing.media_player.player_'+n,'boolean')]:
   [cap('speaker_playing','boolean')]}));
  const heat=make(11,n=>({id:'heat-'+n,name:'Verwarming '+n,capabilities:ha?
   [cap('target_temperature.climate.room_'+n),cap('measure_temperature.climate.room_'+n)]:
   [cap('target_temperature'),cap('measure_temperature')]}));
  const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
  const state=validateState(Starter.create(initial,{
   id:'abcdef',name:'Panel',slots:[1,2,3],firmware:'0.3.195',
   catalog:{devices:[...heat,...rooms.slice().reverse(),...media],nativeHomeAssistant:ha},
   weather:[],clock,t:key=>key,
  }));
  const pages=state.panels[0].pages;
  const entries=kind=>pages.find(page=>page.id===kind+'-abcdef').devices;
  assert.deepEqual(entries('lamp').map(room=>room.name),rooms.map(room=>room.name));
  assert.equal(entries('media').length,media.length);
  assert.equal(entries('heat').length,heat.length);
  const info={firmware:'0.3.195',connectors:[{id:0,type:2},...[1,2,3].map(id=>({id,type:1}))]};
  await assert.rejects(compileDesign(state,'abcdef',{info},undefined,undefined,clock),/0\.3\.196/);
  const compiled=await compileDesign(state,'abcdef',{info:{...info,firmware:'0.3.196'}},undefined,undefined,clock);
  assert(compiled.values.filter(binding=>binding.devicePage).every(binding=>binding.id>255));
  assert(rooms.every(room=>compiled.values.some(binding=>binding.source===room.id+'|onoff')));
 });
}
