'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');

const capability=(id,values,setable=false)=>({id,type:'enum',getable:true,setable,values:values.map(id=>({id}))});
const device={
 id:'charger-device',name:'PowerWizard',driverId:'homey:app:nl.sem.homey:sem',
 capabilities:[{id:'sem_charging_plan',type:'string',getable:true},capability('sem_profile',['2','3','7'],true),
  capability('sem_charge_for',['2','6','24'],true),
  {id:'sem_resume',type:'boolean',setable:true},{id:'sem_forced',type:'boolean',getable:true,value:false}],
};
const clock={langCode:'nl',timeZone:'Europe/Amsterdam'};
const empty={version:1,screens:[],modules:[],panels:[]};

function designRecord(wire,type,page){
 for(let offset=1;offset<wire.length;){
  const size=wire.readUInt32LE(offset+3);
  if(wire[offset]===type&&wire[offset+1]===page)return wire.subarray(offset+7,offset+7+size);
  offset+=7+size;
 }
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages');
 const Starter=require(root+'/settings/starter-design');
 const {validateState}=require(root+'/lib/StudioCompiler');
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const create=(catalog,slots=[1,2,3])=>validateState(Starter.create(empty,{
  id:'panel',name:'Panel',slots,firmware:'0.3.206',catalog,weather:[],clock,t:key=>key,
 }));
 const catalog={homey:true,automaticBattery:true,gridPower:{gridSource:Pages.gridPowerSource},devices:[
  device,{id:'solar',name:'Roof',class:'solarpanel',capabilities:[{id:'measure_power',type:'number',units:'W',getable:true}]},
 ]};
 test(root+' offers a charger template only with a compatible installed Homey device',()=>{
  const old={...device,capabilities:device.capabilities.map(cap=>cap.id==='sem_charge_for'?
   capability(cap.id,['2','24'],true):cap)};
  for(const alternative of [{homey:false},{homey:undefined},{devices:[]},
   {devices:[old]},{devices:[{...device,driverId:'homey:app:another.charger:ev'}]}]){
   assert(!create({...catalog,...alternative}).pageTemplates.some(template=>template.kind==='charger'));
  }
  const state=create({...catalog,gridPower:null});
  const home=state.panels[0].pages[0];
  assert(Object.values(home.navigation).some(link=>link.page==='charger-panel'));
 });
 test(root+' keeps all charger icon choices independent through storage, preview and compilation',async()=>{
  const Archive=require(root+'/lib/native/ConfigurationArchive');
  const appearance={titleIcon:'snow',gridIcon:'sun',solarIcon:'play',forcedIcon:'back',peakIcon:'next',
   blockedIcon:'bolt',twoHoursIcon:'pause',sixHoursIcon:'battery',dayIcon:'charging',solarOnlyIcon:'speaker',
   continuousIcon:'temperature',cancelIcon:'warning',backIcon:'bulb'};
  assert.deepEqual(Pages.appearanceIconFields('charger'),Object.keys(appearance));
  for(const slots of [[],[1,2,3]]){
   const state=create(catalog,slots),panel=state.panels[0];
   const page=panel.pages.find(page=>page.id==='charger-panel');
   const template=Pages.resolve(state,page.templateId);
   const defaults=Pages.chargerKeys(panel,template);
   const device={info:{firmware:'0.3.207',connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]}};
   const compile=()=>compileDesign(state,panel.id,device,[],undefined,clock);
   const before=await compile();
   template.appearance={gridIcon:'unknown-icon-id'};
   assert.throws(()=>validateState(state),/iconen/);
   template.appearance=appearance;
   const archive=Archive.create(validateState(state),panel.id,{controller:{kind:'homey'}});
   const restored=Archive.decode(Archive.encode(archive,1,'1234abcd')).state;
   assert.deepEqual(Pages.resolve(restored,page.templateId).appearance,appearance);
   const keys=Pages.chargerKeys(panel,template);
   assert.deepEqual(keys.map(key=>key.icon),Object.values(appearance).slice(6));
   assert.deepEqual(keys.map(({icon,...key})=>key),defaults.map(({icon,...key})=>key));
   const elements=Pages.chargerElements(template,key=>key,keys);
   assert.equal(elements[0].icon,appearance.titleIcon);
   const rows=elements.filter(element=>element.chargerPlanIcon);
   assert.equal(rows.length,5);
   for(const row of rows)assert.deepEqual(row.options.map(option=>option.icon),Object.values(appearance).slice(1,6));
   assert(elements.some(element=>element.options?.[0].icon===appearance.cancelIcon));
   const after=await compile();
   const number=panel.pages.indexOf(page)+1;
   assert.notDeepEqual(designRecord(after.wire,2,number),designRecord(before.wire,2,number));
   assert.deepEqual(designRecord(after.wire,13,number),designRecord(before.wire,13,number));
   delete template.appearance;
   assert.deepEqual(Pages.chargerKeys(panel,template),defaults);
  }
 });
 test(root+' links Energy to the charger and compiles the live readings and Back for each layout',async()=>{
  for(const slots of [[1,2,3],[1,3],[2],[]]){
   const state=create(catalog,slots);
   const panel=state.panels[0];
   const [energy,charger]=[panel.pages.find(page=>page.id==='energy-panel'),panel.pages.find(page=>page.id==='charger-panel')];
   const link=Pages.energyChargerLink(state,panel,energy);
   const template=Pages.resolve(state,charger.templateId);
   assert.equal(template.device,device.id);
   if(slots.length===3)template.appearance={background:'#112233',card:'#214365',text:'#EDCB98'};
   assert.equal(link.page,charger.id);
   if(slots.length===3)assert.equal(link.button,6);
   const keys=Pages.chargerKeys(panel,template);
   assert.equal(new Set(keys.map(key=>key.button+'|'+key.gesture)).size,7);
   assert.deepEqual(keys.filter(key=>key.action).map(key=>Pages.parseChargerAction(key.action).value),['2','6','24','2','3',true]);
   const stop=keys.find(key=>key.cancel);
   assert.deepEqual([stop.button,stop.gesture],slots.length?[2,'click']:[1,'triple']);
   const connectors=[{id:0,type:2},...slots.map(id=>({id,type:1}))];
   const {wire,values}=await compileDesign(state,panel.id,{info:{firmware:'0.3.206',connectors}},[],undefined,clock);
   const reads=values.filter(value=>value.source===device.id+'|sem_charging_plan');
   assert(values.some(value=>value.source===device.id+'|sem_forced'&&value.raw));
   assert.equal(reads.length,21);
   assert(reads.every(read=>read.source===device.id+'|sem_charging_plan'));
   assert.deepEqual(reads.map(read=>read.item.valueFormat),[
    ...Array.from({length:5},(_,row)=>['day','time','icon','mode'].map(field=>'charger-plan-'+field+'-'+row)).flat(),
    'charger-plan-more',
   ]);
   assert.equal(Pages.fitChargerLabel('Continu vandaag'),'Continu');
   const elements=Pages.chargerElements(template,key=>key,keys);
   assert.equal(elements.filter(element=>element.type==='rectangle').length,5);
   if(template.appearance){
    assert(elements.filter(element=>element.type==='rectangle').every(row=>row.color==='#214365'));
    assert.equal(elements.find(element=>element.text==='Laadplanning').color,'#EDCB98');
   }
   const stopHints=elements.filter(element=>element.source===device.id+'|sem_forced');
   assert.equal(stopHints.length,2);
   assert(stopHints.every(element=>element.options[0].value==='true'&&element.fallback.hidden));
   const modeIcon=elements.find(element=>element.valueFormat==='charger-plan-icon-0');
   assert(modeIcon.options.find(option=>option.value==='net').svg);
   assert.equal(modeIcon.options.find(option=>option.value==='solar').icon,'sun');
   assert.equal(modeIcon.options.find(option=>option.value==='forced').icon,'charging');
   const chargerNumber=panel.pages.indexOf(charger)+1;
   if(template.appearance){
    const schedule=designRecord(wire,2,chargerNumber);
    assert.deepEqual(schedule.subarray(2,5),Buffer.from([0x11,0x22,0x33]));
    assert(schedule.includes(Buffer.from([0xed,0xcb,0x98])));
   }
   const core=designRecord(wire,1,0);
   const chargerKeysOffset=5+60*(chargerNumber-1)+4;
   for(let button=0;button<8;button++){
    const offset=chargerKeysOffset+7*button;
    assert.deepEqual(core.subarray(offset,offset+6),Buffer.alloc(6));
   }
   const routeOffset=(link.button-1)*4+Pages.navigationGestures.indexOf(link.gesture);
   const energyNumber=panel.pages.indexOf(energy)+1;
   const energyRoutes=designRecord(wire,13,energyNumber);
   assert.equal(energyRoutes[routeOffset],0x80|chargerNumber);
   const energyTemplate=Pages.resolve(state,energy.templateId);
   if(slots.length===3){
    energyTemplate.appearance={...energyTemplate.appearance,chargerIcon:'sun'};
    const updated=await compileDesign(state,panel.id,{info:{firmware:'0.3.206',connectors}},[],undefined,clock);
    assert(!designRecord(updated.wire,3,energyNumber).equals(designRecord(wire,3,energyNumber)));
    assert.deepEqual(designRecord(updated.wire,3,chargerNumber),designRecord(wire,3,chargerNumber));
    assert.deepEqual(designRecord(updated.wire,13,energyNumber),energyRoutes);
   }
   const energyKeys=Pages.energyKeys(panel,energy,undefined,Pages.energyDetailViews(energyTemplate,206),true,true,link);
   const expectedLEDs=new Set(energyKeys.filter(key=>key.view&&
    !(key.button===link.button&&key.gesture===link.gesture)).map(key=>key.button));
   assert(expectedLEDs.size);
   assert.equal(energyRoutes.length,33);
   const energyKeysOffset=5+60*(energyNumber-1)+4;
   const energyColor=Pages.templateStyle(energyTemplate,state).energyFaces.titleIcon.color;
   for(let button=1;button<=8;button++){
    const offset=energyKeysOffset+7*(button-1);
    assert.equal(Boolean(energyRoutes[32]&(1<<(button-1))),expectedLEDs.has(button));
    assert.equal(core.subarray(offset,offset+3).toString('hex'),expectedLEDs.has(button)?energyColor.slice(1).toLowerCase():'000000');
   }
   const back=keys.find(key=>key.back);
   assert.equal(back.button,slots.length?slots.at(-1)*2+2:2);
   const backOffset=(back.button-1)*4;
   const routes=designRecord(wire,13,chargerNumber);
   assert.equal(routes[backOffset],0x80);
   assert.equal(routes[backOffset+1],0xfe);
   if(slots.length)assert.equal(routes[4],0);
   assert.equal(routes.length,32);
   const newer=await compileDesign(state,panel.id,{info:{firmware:'0.3.207',connectors}},[],undefined,clock);
   const ledRoutes=designRecord(newer.wire,13,chargerNumber);
   const forcedID=newer.values.find(value=>value.source===device.id+'|sem_forced'&&value.raw).id;
   assert.equal(ledRoutes.length,73);
   assert.deepEqual(ledRoutes.subarray(0,32),routes);
   const led=33+(stop.button-1)*5;
   assert.equal(ledRoutes.readUInt16LE(led),forcedID);
   assert.equal(ledRoutes.subarray(led+2,led+5).toString('hex'),'ff0000');
   assert.equal(designRecord(newer.wire,2,chargerNumber).subarray(2,5).toString('hex'),template.appearance?.background.slice(1)||'000000');

  }
 });
}

test('PowerWizard commands use the exact enum choices and repeat intentional requests',async()=>{
 const Studio=require('../lib/Studio');
 const studio=Object.create(Studio.prototype);
 const Pages=require('../settings/device-pages');
 const template={id:'charger',kind:'charger',device:device.id};
 const panel={id:'panel',count:0,pages:[{id:'charger',enabled:true,templateId:'charger'}]};
 const applied={active:true,state:{panels:[panel],pageTemplates:[template]}};
 studio.homey={settings:{get:()=>({panel:applied})}};
 studio.log=()=>{};
 const panelDevice={getData:()=>({id:'panel'}),getSettings:()=>({})};
 const writes=[];
 const live={driverId:device.driverId,capabilitiesObj:Object.fromEntries(device.capabilities.map(cap=>[cap.id,{...cap,value:cap.value??'2'}])),
  setCapabilityValue:async request=>writes.push(request)};
 studio.buttonActions=new (require('../lib/features/panel-control/StudioButtonActions'))(studio);
 studio.panelInput=new (require('../lib/features/panel-control/StudioPanelInput'))(studio,studio.buttonActions);
 studio.app={api:{devices:{getDevice:async()=>live}}};
 for(const key of Pages.chargerKeys(panel,template)){
  assert(await studio.handleButton(panelDevice,{id:'panel',page:1,idx:key.button-1,event:key.gesture}));
 }
 assert.equal(await studio.handleButton(panelDevice,{id:'panel',page:1,idx:0,event:'repeat'}),false);
 assert.deepEqual(writes.map(write=>[write.capabilityId,write.value]),
  [['sem_charge_for','2'],['sem_charge_for','6'],['sem_charge_for','24'],['sem_profile','2'],['sem_profile','3']]);
 assert.equal(writes.length,5);
 const stop=Pages.chargerKeys(panel,template).find(key=>key.cancel);
 assert.equal(Pages.parseChargerAction(stop.action.replace(/true$/,'false')),null);
 live.capabilitiesObj.sem_forced.value=true;
 assert(await studio.handleButton(panelDevice,{id:'panel',page:1,idx:stop.button-1,event:stop.gesture}));
 assert.deepEqual(writes.at(-1),{capabilityId:'sem_resume',value:true});
 live.capabilitiesObj.sem_forced.value=false;
 assert(await studio.handleButton(panelDevice,{id:'panel',page:1,idx:stop.button-1,event:stop.gesture}));
 assert.equal(writes.length,6);
 live.driverId='other';
 await assert.rejects(studio.executeButtonAction(`charger|${device.id}|sem_profile|3`),/beschikbare laadactie/);
 assert.equal(writes.length,6);
});

test('charging schedule shows one line per interval and blank unused lines',()=>{
 const Display=require('../settings/display-model');
 const local=(day,time)=>Date.parse(`2026-11-${day}T${time}:00+01:00`);
 const intervals=[
  [local(29,'23:00'),local(30,'06:00'),'net'],
  [local(30,'06:00'),local(30,'22:00'),'solar'],
  [local(30,'22:00'),local(30,'23:00'),'net'],
  [local(30,'23:00'),local(30,'23:30'),'peak_blocked'],
  [local(30,'23:30'),local(30,'23:40'),'blocked'],
  [local(30,'23:40'),local(30,'23:50'),'solar'],
 ];
 const row=(index,plan=intervals,langCode='nl')=>Display.value({type:'value',valueFormat:'charger-plan-'+index},
  {value:JSON.stringify(plan),type:'string'},{...clock,langCode});
 assert.equal(row(0),'23:00–06:00  Netladen');
 assert.equal(row(1),'ma 06:00–22:00  Zonladen');
 assert.equal(row(0,intervals,'fr'),'23:00–06:00  Charge réseau');
 assert.equal(row(0,[]),'Geen laadplanning');
 assert.equal(row(0,null),'Laadplanning niet beschikbaar');
 assert.equal(row(2,intervals.slice(0,2)).trim(),'');
 assert.equal(row('more'),'+1 verdere tijdvakken');
 assert.equal(row('day-0'),'zondag');
 assert.equal(row('day-1'),'maandag');
 assert.equal(row('time-0'),'23:00 – 06:00');
 assert.equal(row('icon-0'),'net');
 assert.equal(row('icon-1'),'solar');
 assert.equal(row('mode-0'),'Netladen');
 assert.equal(row('mode-3',intervals,'fr'),'Pause de pointe');
 assert.equal(row('more',intervals.slice(0,5)).trim(),'');
 assert.equal(row(0,[[local(29,'22:15'),local(30,'00:15'),'forced']]),'22:15–00:15  Tijdelijk laden');
});
