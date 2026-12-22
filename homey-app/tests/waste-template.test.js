'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Waste=require('../lib/StudioWaste');
const today='2026-12-11';
const source=(app,values,name='Testadres')=>({driverId:'homey:app:'+app+':address',name,available:true,
 capabilitiesObj:Object.fromEntries(Object.entries(values).map(([id,value])=>[id,{value}]))});

test('formats Homey schedules only for the next seven dates and only reminds for confirmed pickups',()=>{
 const rows=JSON.stringify([
  {date:'2026-12-12',fractions:[{name:'Mini Recyclagepark'},{name:'PMD'},{name:'PMD'}]},
  {date:'2026-12-15',fractions:[{name:'Huisvuil'}]},
  {date:'2026-12-19',fractions:[{name:'GFT'}]},
 ]);
 const projected=Waste.projection(Waste.plan(source('be.recycle',{upcoming_json:rows}),today),today,'nl');
 assert.equal(projected.values['waste-label-0'],'Mini Recyclagepark');
 assert.equal(projected.values['waste-day-0'],'zaterdag');
 assert.equal(projected.values['waste-day-1'],'zaterdag');
 assert.equal(projected.values['waste-day-2'],'dinsdag');
 assert.equal(projected.values['waste-icon-2'],'rest');
 assert.equal(projected.values['waste-label-3'],undefined);
 assert.equal(projected.reminders[0].text,'Morgen ophaling · PMD');
});

test('interprets the limited Kliko source and the dated Trash Checker address or fraction',()=>{
 const kliko=Waste.plan(source('nl.klikokalender',{collection_tomorrow:true,collection_types_tomorrow:'GFT, Papier'}),today);
 assert.deepEqual(kliko.entries,[{date:'2026-12-12',label:'GFT'},{date:'2026-12-12',label:'Papier'}]);
 assert.equal(Waste.projection(kliko,today,'nl').values['waste-status'],'Planning t/m morgen');
 const dates=Waste.plan(source('com.trashchecker',{trash_collection_gft:'December 23',trash_collection_pmd:'16 december'}),today);
 assert.deepEqual(dates.entries,[{date:'2026-12-23',label:'GFT'},{date:'2026-12-16',label:'PMD'}]);
 assert.equal(Waste.dateValue('January 2','2026-12-31'),'2027-01-02');
 assert.equal(Waste.dateValue('2026-02-31',today),null);
 assert.equal(Waste.projection(Waste.plan(source('be.recycle',{upcoming_json:'{}'}),today),today,'nl').reminders.length,0);
});

test('shows tomorrow’s paper pickup and reminder when Trash Checker sends Morgen',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-12T23:30:00Z')});
 const device=source('com.trashchecker',{
  trash_collection_papier:'Morgen',
  trash_collection_pmd:'December 16',
  trash_collection_glas:'Vandaag',
 });
 const api={devices:{getDevice:async()=>device}};
 const result=await Waste.read(api,'studio-waste-homey:device-id',{timeZone:'Europe/Amsterdam',langCode:'nl'});
 assert.equal(result.values['waste-label-0'],'Papier');
 assert.equal(result.values['waste-day-0'],'maandag');
 assert.equal(result.values['waste-label-1'],'PMD');
 assert.equal(result.values['waste-day-1'],'woensdag');
 assert.equal(result.values['waste-label-2'],undefined);
 assert.equal(result.reminders.find(row=>row.day==='tomorrow').text,'Morgen ophaling · Papier');
 assert.equal(result.expires,Date.parse('2026-12-14T00:00:00+01:00')/1000);
});

test('resolves localized relative dates across the year boundary for individual bins',()=>{
 const calendarDay='2026-12-31';
 const expectations=[
  ['Gisteren','  MORGEN  ','2027-01-01'],
  ['Today','The day after tomorrow','2027-01-02'],
  ["Aujourd'hui",'Après-demain','2027-01-02'],
  ['I dag','Dagen etter i morgen','2027-01-02'],
  ['idag','i övermorgon','2027-01-02'],
 ];
 for(const [next,following,date] of expectations){
  const bin=source('com.trashchecker',{
   trash_collection_next_on:next,
   trash_collection_following_on:following,
  },'Papier - Testadres');
  const schedule=Waste.plan(bin,calendarDay);
  assert.deepEqual(schedule.entries,[
   {date:next==='Gisteren'?'2026-12-30':calendarDay,label:'Papier'},
   {date,label:'Papier'},
  ]);
  const result=Waste.projection(schedule,calendarDay,'nl');
  assert.equal(result.values['waste-label-0'],'Papier');
  assert.equal(result.values['waste-label-1'],undefined);
 }
 assert.equal(Waste.dateValue('Morgen misschien',calendarDay),null);
});

test('a controller restart during a calendar outage leaves the stored reminder alone',async t=>{
 const StudioBindings=require('../lib/StudioBindings');
 t.mock.timers.enable({apis:['Date'],now:new Date(today+'T12:00:00Z')});
 const commands=[];
 let readings;
 const panel={nativeId:'test-panel',firmwareVersion:'0.3.329',error:error=>assert.fail(error),
  homey:{settings:{get:()=>undefined},clock:{getTimezone:()=> 'Europe/Amsterdam'},app:{
   api:{devices:{getDevice:async()=>readings}},
   runtime:{native:{updateNotification:async(_panel,action,fields)=>commands.push({action,fields})}},
  }}};
 const sources=['studio-waste-homey:device-id|waste-label-0'];
 const refresh=async bindings=>{
  await bindings.refreshWaste(bindings.generation,sources,false);
  clearTimeout(bindings.wasteTimer);
 };
 readings=source('be.recycle',{upcoming_json:JSON.stringify([{date:'2026-12-12',fractions:[{name:'GFT'}]}])});
 await refresh(new StudioBindings(panel));
 assert.equal(commands[0]?.action,'upsert_notification');
 assert.equal(commands[0]?.fields.expires_at,Date.parse('2026-12-12T00:00:00+01:00')/1000);
 const restarted=new StudioBindings(panel);
 readings={...readings,available:false};
 await refresh(restarted);
 assert.equal(commands.length,12);
 readings=source('be.recycle',{upcoming_json:'[]'});
 await refresh(restarted);
 assert.equal(commands.length,24);
 assert.ok(commands.slice(12).every(row=>row.action==='remove_notification'));
 await refresh(restarted);
 assert.equal(commands.length,24);
});

test('reconciles multiple pickups, then only colour changes and obsolete slots',async t=>{
 const StudioBindings=require('../lib/StudioBindings');
 t.mock.timers.enable({apis:['Date'],now:new Date(today+'T12:00:00Z')});
 const commands=[],id='studio-waste-homey:test';
 let labels=['GFT','Kerstbomen','Plastic'];
 const bindings=new StudioBindings({nativeId:'test-panel',firmwareVersion:'0.3.335',error:assert.fail,
  homey:{settings:{get:()=>undefined},clock:{getTimezone:()=> 'Europe/Amsterdam'},app:{
   api:{devices:{getDevice:async()=>source('be.recycle',{upcoming_json:JSON.stringify([
    {date:'2026-12-12',fractions:labels.map(name=>({name}))}])})}},
   runtime:{native:{updateNotification:async(_panel,action,fields)=>commands.push({action,...fields})}},
  }}});
 const refresh=async colors=>{
  commands.length=0;
  await bindings.refreshWaste(bindings.generation,[id+'|waste-label-0'],false,new Map([[id,{tomorrow:colors}]]));
  clearTimeout(bindings.wasteTimer);
 };
 await refresh({});
 const active=commands.filter(entry=>entry.action==='upsert_notification');
 assert.equal(new Set(active.map(entry=>entry.notification_id)).size,3);
 assert.deepEqual(active.map(entry=>entry.color),['green','green','orange']);
 await refresh({});
 assert.equal(commands.length,0);
 await refresh({pmd:'blue'});
 assert.deepEqual(commands,[{...active[2],color:'blue'}]);
 labels.pop();
 await refresh({pmd:'blue'});
 assert.deepEqual(commands,[{action:'remove_notification',notification_id:active[2].notification_id}]);
 labels=Array.from({length:14},(_,i)=>'Afval '+i);
 await refresh({});
 assert.equal(commands.length,12);
 assert.ok(commands.every(row=>row.color==='green'));
});

test('Homey clears an expired waste label without replacing it with a dash',async()=>{
 const StudioBindings=require('../lib/StudioBindings');
 const sent=[];
 const panel={page:2,nativeId:'abcdef',getData:()=>({id:'panel'}),homey:{settings:{get:()=>null},app:{runtime:{
  native:{value:async (_panel,id,text)=>sent.push({id,text})},
 }}}};
 const bindings=new StudioBindings(panel);
 const source='studio-waste-homey:device-id|waste-label-4';
 const snapshot={native:{token:'waste',switches:[],values:[{id:1,source,item:{hideUnit:true}}]}};
 for(const value of ['Papier','']){
  bindings.setValue(source,{type:'string',value});
  await bindings.renderNative(snapshot,false,()=>true,false);
 }
 assert.deepEqual(sent,[{id:1,text:'Papier'},{id:1,text:'\u00a0'}]);
});

test('Desktop clears an expired waste label without replacing it with a dash',async()=>{
 const DesktopLiveValues=require('../../standalone-studio/src/features/live-values/DesktopLiveValues.cjs');
 const runtime={data:{dateTime:{}}};
 const values=new DesktopLiveValues(runtime,{data:{}});
 const sent=[];
 values.queueValueWrite=(_panel,_id,text)=>sent.push(text);
 const field={id:1,source:'studio-waste-ha:calendar.collections|waste-label-4',item:{hideUnit:true}};
 await values.sendValue('panel',field,'Papier',{type:'string',value:'Papier'});
 await values.sendValue('panel',field,'',{type:'string',value:''});
 assert.deepEqual(sent,['Papier','\u00a0']);
});

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const {validateState}=require(root+'/lib/StudioCompiler');
 const Templates=require(root+'/settings/waste-templates');
 const Pages=require(root+'/settings/device-pages');
 const Palette=require(root+'/settings/color-palette');
 const Archive=require(root+'/lib/native/ConfigurationArchive');
 const Icons=require(root+'/settings/icon-library');
 test(root+' shows More only when the next waste screen has a collection',()=>{
  const {readFileSync}=require('node:fs');
  const {resolve}=require('node:path');
  const vm=require('node:vm');
  const source=readFileSync(resolve(__dirname,root,'settings/device-pages-ui.js'),'utf8');
  const context=vm.createContext({
   DevicePages:Pages,WasteTemplates:Templates,studioT:String,esc:String,state:{},
   screenHTML:(screen,_highlight,options)=>JSON.stringify([screen.elements[3],options.background]),
   capabilityFor:({source})=>({value:context.readings[source]}),
   activePreviewSubview:()=>context.subview,
   templateShortcutBars:(_panel,_page,entries)=>JSON.stringify(entries),
   readings:{},
  });
  vm.runInContext(source.slice(source.indexOf('function wastePagePreview'),source.indexOf('function chargerPagePreview')),context);
  for(const [largeText,rows] of [[false,7],[true,4]]){
   const template={kind:'waste',device:'studio-waste-homey:device-id',largeText,appearance:{background:'#112233'}};
   const render=()=>context.wastePagePreview({id:'panel',count:1},{id:'page'},template,false,true);
   context.subview=undefined;
   for(const count of [0,rows,rows+1,rows]){
    context.readings=Object.fromEntries(Array.from({length:count},(_,i)=>[`${template.device}|waste-icon-${i}`,'gft']));
    assert.equal(render().includes('waste:more'),count>rows);
   }
   context.readings[Templates.overflowSource(template)]='pmd';
   Object.assign(template.appearance,{moreIcon:'snow',backIcon:'clock'});
   assert.match(render(),/waste:more","Meer…","snow"/);
   assert.match(render(),/"Terug","clock"/);
   context.subview='waste:more';
   assert.match(render(),/"Terug","clock"/);
   assert.doesNotMatch(render(),/"Meer…","snow"/);
   assert.match(render(),new RegExp(`waste-day-${rows}`));
   assert.match(render(),/waste:overview/);
   assert.match(render(),/#112233/);
  }
 });
 test(root+' compiles a waste template for both controllers and requires expiring notifications', async()=>{
  for(const id of ['studio-waste-homey:device-id','studio-waste-ha:calendar.afvalkalender_mechelen']){
   const state=validateState({version:1,screens:[],modules:[],
    pageTemplates:[{id:'waste',name:'Afvalbeheer Mechelen',kind:'waste',device:id,buttonIcon:'clock',buttonName:'Mechelen'}],
    panels:[{id:'panel',name:'Panel',count:1,barSlots:[1],startPageId:'home',
     pages:[{id:'home',name:'Thuis',enabled:true,screen:null,modules:[],
      navigation:{3:{page:'page',gesture:'click',templateButton:true}}},
      {id:'page',name:'Afvalbeheer Mechelen',enabled:true,screen:null,modules:[],templateId:'waste'}]}]});
   const hardware=firmware=>({info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
   await assert.rejects(compileDesign(state,'panel',hardware('0.3.328'),[]),/0\.3\.329/);
   const {wire,values}=await compileDesign(state,'panel',hardware('0.3.329'),[],undefined,
    {langCode:'nl',timeZone:'Europe/Amsterdam'});
   assert.ok(wire.length>0);
   const panel=state.panels[0];
   assert.deepEqual(Pages.shortcutFace(state,panel,panel.pages[0],3),
    {page:'page',label:'AFVALBEHEER',icon:'waste-apple-core'});
   assert.ok(Icons.get(Templates.icon)?.svg);
   const elements=Templates.elements({device:id},text=>text);
   assert.equal(elements.find(element=>element.type==='text').text,'AFVALBEHEER');
   const bars=elements.filter(element=>element.wasteArtwork&&element.width>90);
   assert.equal(bars.length,7);
   assert.ok(bars.every(bar=>bar.fallback.hidden&&bar.options.every(option=>option.svg===bars[0].options[0].svg)));
   assert.equal(Math.round((bars[1].y-bars[0].y)*2.4)-bars[0].boxHeight,3);
   assert.deepEqual(new Set(values.map(row=>row.source)),new Set(Templates.capabilities().map(field=>id+'|'+field)));
   assert.equal(values.filter(row=>row.raw).length,Templates.rowCount);
   assert.ok(values.some(row=>row.source===Templates.overflowSource({device:id})&&row.raw));
   assert.ok(wire.includes(Buffer.from('Meer')));
   const categories=['gft','pmd','paper','glass','textile','rest','other'];
   const fields=['titleIcon',...categories.map(name=>name+'Icon'),'moreIcon','backIcon'];
   assert.deepEqual(Pages.appearanceIconFields('waste'),fields);
   const overrides=Object.fromEntries(fields.map(key=>[key,'snow']));
   assert.throws(()=>validateState({...state,pageTemplates:[{...state.pageTemplates[0],
    appearance:{glassIcon:'unknown-icon-for-waste'}}]}),/kleuren en iconen/i);
   for(const largeText of [false,true])for(const page of [0,1]){
    const template={device:id,largeText,appearance:{titleIcon:'clock',gftIcon:'snow'}};
    const screen=Templates.elements(template,String,page);
    assert.equal(screen[0].icon,'clock');
    const choices=screen[4].options;
    assert.deepEqual(choices[0],{value:'gft',icon:'snow',color:'#86D696'});
    assert.ok(choices.slice(1).every(option=>option.svg));
   }
   const largeTemplate={...state.pageTemplates[0],largeText:true,notificationDays:'both',notificationColors:{pmd:'red',trees:'lime'},
    appearance:{...overrides,backgroundId:'waste-night',card:'#203040',text:'#FFEECC',off:'#EEDDCC'}};
   const palette=[...Palette.defaults(),{id:'waste-night',name:'Nachtdonker',color:'#104050'}];
   const largeState=validateState({...state,palette,pageTemplates:[largeTemplate]});
   const restored=validateState(JSON.parse(JSON.stringify(largeState)));
   assert.deepEqual(restored.pageTemplates[0],largeTemplate);
   const archive=Archive.create(restored,'panel',{controller:{kind:'homey'}});
   const recovered=Archive.decode(Archive.encode(archive,1,'12345678')).state;
   assert.deepEqual(recovered.pageTemplates[0],largeTemplate);
   assert.equal(Pages.templateStyle(recovered.pageTemplates[0],recovered).background,'#104050');
   assert.notEqual(Archive.designFingerprint(state,'panel'),Archive.designFingerprint(recovered,'panel'));
   assert.throws(()=>validateState({...largeState,pageTemplates:[{...largeTemplate,largeText:'true'}]}),/tekstgrootte/);
   assert.throws(()=>validateState({...largeState,pageTemplates:[{...largeTemplate,notificationDays:'never'}]}),/afvalnotificatie/);
   for(const notificationColors of [{gft:'#123456'},{missing:'red'},['green'],{rest:'constructor'}])
    assert.throws(()=>validateState({...largeState,pageTemplates:[{...largeTemplate,notificationColors}]}),/afvalnotificatie/);
   const look=Pages.templateStyle(largeTemplate,restored);
   const largeRows=Templates.elements(largeTemplate,String,0,look);
   const barsLarge=largeRows.filter(element=>element.wasteArtwork&&element.width>90);
   assert.equal(largeRows[0].icon,'snow');
   assert.ok(largeRows[4].options.every(choice=>choice.icon==='snow'));
   assert.equal(barsLarge.length,4);
   assert.ok(barsLarge[0].boxHeight>bars[0].boxHeight);
   assert.match(barsLarge[0].options[0].svg,/#203040/);
   assert.equal(largeRows[4].boxHeight,elements[4].boxHeight*2);
   assert.equal(largeRows[3].fontPixels,elements[3].fontPixels*2);
   assert.equal(largeRows[5].fontPixels,elements[5].fontPixels*2);
   assert.equal(largeRows[5].color,'#FFEECC');
   assert.equal(largeRows[3].color,'#EEDDCC');
   const compiledLarge=await compileDesign(restored,'panel',hardware('0.3.329'),[],undefined,
    {langCode:'nl',timeZone:'Europe/Amsterdam'});
   assert.ok(compiledLarge.wire.includes(Buffer.from('Meer')));
   assert.ok(compiledLarge.wire.includes(Buffer.from([0x10,0x40,0x50])));
   assert.ok(compiledLarge.wire.includes(Buffer.from([0xff,0xee,0xcc])));
   assert.deepEqual(new Set(compiledLarge.values.map(row=>row.source)),
    new Set(Templates.capabilities().filter(key=>!/-(?:[89]|1[0-3])$/.test(key)).map(field=>id+'|'+field)));
   assert.ok(compiledLarge.values.some(row=>row.source===id+'|waste-icon-4'&&row.raw));

   assert.equal(Templates.blankReading(id+'|waste-label-4',''),true);
   assert.equal(Templates.blankReading(id+'|waste-label-4','Papier'),false);
   assert.equal(Templates.blankReading('ordinary|measurement',''),false);
  }
 });
}

test('uses the confirmed template mode for each enabled waste page',()=>{
 const id='studio-waste-homey:test';
 const testPanel={id:'panel',pages:[{templateId:'waste',enabled:true},{templateId:'other',enabled:false}]};
 const waste={id:'waste',kind:'waste',device:id};
 const other={...waste,id:'other',notificationDays:'both'};
 const sourceResult=[Waste.projection({entries:[{date:today,label:'GFT'},{date:'2026-12-12',label:'PMD'}]},today,'nl')];
 for(const [mode,expected] of [[undefined,['orange']],['tomorrow',['orange']],['today',['green']],['both',['green','orange']]]){
  const state={panels:[testPanel],pageTemplates:[{...waste,notificationDays:mode},other]};
  assert.deepEqual(Waste.reminderMessages([id],sourceResult,Waste.reminderModes(state,testPanel.id)).map(row=>row.color),expected);
 }
});

test('one notification per fraction, including identical colours, custom colours and unknown labels',()=>{
 const labels=['GFT','Kerstbomen','PMD','Plastic','KCA','Chemisch afval','Papier','Glas','Textiel','Restafval','Overig','GFT'];
 const result=Waste.projection({entries:labels.map(label=>({label,date:'2026-12-12'}))},today,'nl');
 const modes=new Map([['a',{tomorrow:{paper:'indigo'}}]]);
 const messages=Waste.reminderMessages(['a','b'],[result,result],modes);
 assert.equal(messages.length,11);
 assert.deepEqual(Object.fromEntries(messages.map(({text,color})=>[text.split(' · ')[1],color])),
  {GFT:'green',Kerstbomen:'green',PMD:'orange',Plastic:'orange',KCA:'red','Chemisch afval':'red',
   Papier:'indigo',Glas:'yellow',Textiel:'purple',Restafval:'charcoal',Overig:'green'});
});

test('retains a confirmed Kliko collection across local midnight and a process restart',async t=>{
 const id='studio-waste-homey:device-id', clock={timeZone:'Europe/Amsterdam',langCode:'nl'};
 const store=new Map();
 const settings={get:key=>store.get(key),set:(key,value)=>store.set(key,JSON.parse(JSON.stringify(value)))};
 const before=source('nl.klikokalender',{collection_tomorrow:true,collection_types_tomorrow:'GFT'});
 const after=source('nl.klikokalender',{collection_tomorrow:false});
 const read=async(device,storage=settings)=>Waste.read({devices:{getDevice:async()=>device}},id,clock,storage);
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-11T22:59:00Z')});
 assert.equal((await read(before)).reminders[0].text,'Morgen ophaling · GFT');
 t.mock.timers.setTime(Date.parse('2026-12-11T23:00:00Z'));
 assert.equal((await read(after,{get:()=>null,set:()=>{}})).reminders.length,0);
 const resumed=await read(after,{...settings});
 assert.equal(resumed.reminders[0].text,'Vandaag ophaling · GFT');
 assert.equal(resumed.reminders.length,1);
 assert.equal(resumed.values['waste-label-0'],undefined);
 assert.equal(resumed.expires,Date.parse('2026-12-12T23:00:00Z')/1000);
 t.mock.timers.setTime(Date.parse('2026-12-12T23:00:00Z'));
 assert.equal((await read(after)).reminders.length,0);
});
