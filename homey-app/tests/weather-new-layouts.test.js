'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');

for(const base of ['..','../../standalone-studio/vendor/studio']){
 const from=file=>require(path.join(__dirname,base,file));
 const W=from('settings/weather-templates'),OpenMeteo=from('lib/OpenMeteo');
 const Chart=from('settings/rain-chart'),Display=from('settings/display-model');
 const {compileDesign}=from('lib/native/CompileDesign');
 const {validateState}=from('lib/StudioCompiler');
 const archive=from('lib/native/ConfigurationArchive');
 const day='2026-11-28',now=Date.parse(day+'T10:00Z');
 const place=OpenMeteo.location({name:'Diepenveen',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'});
 const fixture={daily:{time:[day,'2026-11-29','2026-11-30','2026-12-01','2026-12-02'],
  weather_code:[1,2,3,61,0],temperature_2m_min:[-3,4,null,6,10],temperature_2m_max:[18,12,14,16,19]},
 current:{time:day+'T11:00',temperature_2m:12,weather_code:1},
 hourly:{time:W.dayparts.map(hour=>day+'T'+hour+':00'),temperature_2m:[8,18,11],weather_code:[1,0,81],precipitation_probability:[0,15,75]}};
 const firmware=version=>({info:{firmware:version,connectors:[{id:0,type:2},{id:1,type:1}]}});
 const state=elements=>({version:1,screens:[{id:'s',name:'Weather',elements}],modules:[],panels:[{
  id:'p',name:'Panel',count:1,pages:[{id:'page',name:'Weather',screen:'s',modules:[],enabled:true}],
 }]});

 test(base+' renders and compiles every full-page layout with independent view choices',async()=>{
  const data=structuredClone(fixture);
  data.daily.temperature_2m_min[2]=6;
  data.daily.precipitation_probability_max=[10,20,30,40,50];
  const forecast=W.pageSource(W.sources({devices:[{id:place.id,name:place.name,driverId:'open-meteo:forecast',
   capabilities:OpenMeteo.capabilities(data,place,now)}]})[0]);
  const radar={id:'studio-buienradar-gps:test',name:'Diepenveen',driverId:'buienradar-gps:forecast',capabilities:[]};
  const design=state([]);
  const template={id:'weather',name:'Weather',kind:'weather',today:'today-dayparts',forecast,radar,
   forecastLayout:'three-rain-rows',radarLayout:'rain-totals'};
  design.pageTemplates=[template];
  Object.assign(design.panels[0].pages[0],{screen:null,templateId:template.id});
  const source=W.storedPageSource(forecast,false),rain=W.storedPageSource(radar,true);
  const views=[['today','today',W.pageToday],['forecast','forecastLayout',W.layouts.filter(l=>l.forecastPage)],
   ['radar','radarLayout',W.available(rain)]];
  assert.deepEqual(views.map(([, ,layouts])=>layouts.length),[5,16,5]);
  for(const [view,field,layouts] of views){
   const initial=template[field];
   for(const {id} of layouts){
    assert(!/quarter-|footer|^now$/.test(id),id);
    template[field]=id;
    const elements=W.pageElements(template,view);
    assert.deepEqual(elements,W.elements(view==='radar'?rain:source,id,view==='forecast'?'short':'relative',{}),id);
    const compiled=await compileDesign(validateState(design),'p',firmware('0.3.213'));
    assert(compiled.values.length>0,id);
    assert.deepEqual(archive.create(design,'p',{controller:{kind:'homey'}}).state.pageTemplates,[template]);
   }
   template[field]=initial;
  }
  const onlyRadar={...template,forecast:null};
  assert.deepEqual(W.pageElements(onlyRadar,'today'),W.pageElements(template,'radar'));
  for(const [field,id] of [['today','now'],['forecastLayout','five-footer'],['radarLayout','three-rows']]){
   const invalid=structuredClone(design);
   invalid.pageTemplates[0][field]=id;
   assert.throws(()=>validateState(invalid));
  }
 });

 test(base+' places a weather template on one panel page with reusable sources and three local views',async()=>{
  const forecast=W.pageSource(W.sources({devices:[{id:place.id,name:place.name,driverId:'open-meteo:forecast',
   capabilities:OpenMeteo.capabilities(fixture,place,now)}]})[0]);
  const radar={id:'studio-buienradar-gps:test',name:'Diepenveen',driverId:'buienradar-gps:forecast',capabilities:[]};
  const design=state([]);
  const page=design.panels[0].pages[0];
  design.pageTemplates=[{id:'weather',name:'Weather',kind:'weather',today:'today-full',forecast,radar}];
  Object.assign(page,{screen:null,templateId:'weather'});
  const readRecords=wire=>{
   const records=new Map();
   for(let i=1;i<wire.length;){
    const length=wire.readUInt32LE(i+3);
    records.set(wire.subarray(i,i+3).toString('hex'),wire.subarray(i+7,i+7+length));
    i+=7+length;
   }
   return records;
  };
  const compiled=await compileDesign(design,'p',firmware('0.3.190'));
  const records=readRecords(compiled.wire);
  assert.equal(compiled.pageCount,1);
  assert.equal([...records.keys()].filter(key=>key.startsWith('0c')).length,3);
  assert.equal(records.has('0f0100'),false);
  assert.equal(records.get('0d0100')[0],0x80); // Back uses the panel's history.
  assert.equal(records.get('030100')[2],3); // Icon with a label above it.
  assert(records.get('030100').includes(Buffer.from('Today')));
  assert(records.get('0d0100')[4]); // Radar on the main screen’s right key.
  assert(records.get('0d0100')[8]); // Today.
  assert(records.get('0d0100')[12]); // Forecast.
  assert(compiled.values.some(entry=>entry.source.startsWith(radar.id+'|')));
  assert(compiled.values.some(entry=>entry.source.startsWith(forecast.id+'|range_chart_')));
  const archived=archive.create(design,'p',{controller:{kind:'homey'}});
  assert.deepEqual(archived.state.pageTemplates,design.pageTemplates);
  const template=design.pageTemplates[0];
  template.appearance={backgroundId:'slate',textId:'bright-yellow',buttonTextId:'bright-green',
   buttonIconId:'medium-purple',todayIcon:'moon',forecastIcon:'sun',radarIcon:'cloud',backIcon:'back'};
  const styled=readRecords((await compileDesign(design,'p',firmware('0.3.190'))).wire);
  const bg=Buffer.from('81909E','hex');
  assert.deepEqual(styled.get('020100').subarray(2,5),bg);
  for(const [id,view] of styled)if(id.startsWith('0c'))assert.deepEqual(view.subarray(2,5),bg);
  const moon=from('lib/native/catalog.json').icons.indexOf('moon');
  assert.deepEqual(styled.get('030100').subarray(4,11),Buffer.from([0x9b,0x60,0xd8,moon,0,255,0]));
  assert.deepEqual(styled.get('0d0100'),records.get('0d0100'));
  const look=from('settings/device-pages').templateStyle(template,design);
  assert(W.pageElements(template,'today',{},look).some(element=>element.type==='text'&&element.color==='#FFFF00'));
  template.weatherActions={'1-double':'radar','3-triple':'forecast','4-longpress':'back'};
  const custom=readRecords((await compileDesign(validateState(design),'p',firmware('0.3.213'))).wire);
  const routes=custom.get('0d0100');
  assert.equal(routes[1],routes[4]); // Explicit double press on Back wins over Home.
  assert.equal(routes[10],routes[12]);
  assert.equal(routes[15],0x80);
  assert.equal(routes[13],0xfe);
  assert(custom.get('030100').includes(Buffer.from('Forecast')));
  delete template.weatherActions;
  delete template.appearance;
  design.pageTemplates[0].today='today-horizon';
  const horizon=readRecords((await compileDesign(design,'p',firmware('0.3.190'))).wire);
  assert.notDeepEqual(horizon.get('020100'),records.get('020100'));
  assert([...horizon.keys()].some(key=>key.startsWith('0400')));
  await assert.rejects(compileDesign(design,'p',firmware('0.3.189')),/0\.3\.190/);
  design.pageTemplates[0].radar=null;
  const withoutRadar=await compileDesign(validateState(design),'p',firmware('0.3.190'));
  assert(!withoutRadar.values.some(entry=>entry.source.startsWith(radar.id+'|')));
  assert(withoutRadar.values.some(entry=>entry.source.startsWith(forecast.id+'|')));
 });

 test(base+' uses a common range scale and keeps missing data separate from zero',()=>{
  const capabilities=OpenMeteo.capabilities(fixture,place,now);
  const values=Object.fromEntries(capabilities.map(cap=>[cap.id,cap.value]));
  assert.deepEqual([values.range_low,values.range_middle,values.range_high],[-5,7.5,20]);
  assert.equal(values.range_chart_0,'r00800920');
  assert.equal(values.range_chart_2,null);
  assert.equal(values.daypart_09_rain,0);
  assert.equal(values.daypart_21_image,'buien');
  assert.match(Chart.rangeSvg(values.range_chart_0),/x="80".*width="840"/);
  assert.doesNotMatch(Chart.rangeSvg('r10000010'),/fill="url/);
 });

 test(base+' compiles the four layouts with editable objects and the required chart version',async()=>{
  const source=W.sources({devices:[{id:place.id,name:place.name,driverId:'open-meteo:forecast',
   capabilities:OpenMeteo.capabilities(fixture,place,now)}]})[0];
  const radar={id:'radar',name:'Radar',provider:'Buienradar GPS',radar:true};
  for(const [id,selected] of [['today-horizon',source],['five-temperature-ranges',source],['today-dayparts',source],['rain-next-chart',radar]]){
   const elements=W.elements(selected,id,'relative',{langCode:'nl'});
   for(const element of elements){
    const box=Display.mainBox(element),size=Display.elementSize(element);
    assert.equal(box.width,size.width,`${id} width clips`);
    assert.equal(box.height,size.height,`${id} height clips`);
   }
   const design=state(elements);
   const compiled=await compileDesign(design,'p',firmware('0.3.159'));
   if(id==='today-horizon'){
    assert.equal(elements[0].type,'image');
    const existing={type:'text',text:'Keep'};
    const editor={kind:'screens',item:{elements:[existing]}};
    assert.equal(W.insert(editor,source,id,'short'),1);
    assert.equal(editor.item.background,elements[0].svg);
    assert.equal(editor.item.elements[0],existing);
    assert(!editor.item.elements.some(element=>element.type==='image'));
    const metrics=elements.filter(element=>element.y===88);
    assert(metrics.length>=1);
    for(const metric of metrics) assert(Display.mainBox(metric).y>204);
    assert.match(editor.item.background,/<rect y="204" width="320" height="36"/);
    const layerDesign=state(elements.slice(1));
    layerDesign.screens[0].background=editor.item.background;
    assert.deepEqual((await compileDesign(layerDesign,'p',firmware('0.3.159'))).wire,compiled.wire);

    assert(compiled.values.some(value=>value.source.endsWith('|current_temp')));
    await compileDesign(design,'p',firmware('0.3.129'));
   }
   if(id==='five-temperature-ranges'){
    assert.equal(compiled.values.filter(value=>value.raw&&value.source.includes('|range_chart_')).length,5);
    await assert.rejects(compileDesign(design,'p',firmware('0.3.158')),/0\.3\.159/);
   }
   if(id==='rain-next-chart') assert(compiled.values.some(value=>value.raw&&value.source==='radar|chart_series'));
  }
 });

 test(base+' stores a screen background on the design and compiles it below readings',async()=>{
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 150 240" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="shade"><stop stop-color="#E01810"/><stop offset="1" stop-color="#F06000"/></linearGradient></defs><rect width="150" height="240" fill="url(#shade)"/></svg>';
  const local={type:'text',text:'Local',x:5,y:6};
  const shared={type:'text',text:'Shared',x:5,y:30,allScreens:true};
  const design=state([local]);
  const screen=design.screens[0];
  screen.background=svg;
  design.globalElements=[shared];
  assert.deepEqual(Display.elements(design,screen),[local,shared]);
  assert.deepEqual(Display.mainBox(Display.screenBackground(screen)),{x:0,y:0,width:320,height:240});
  const entries=Display.displayEntries(design,design.panels[0],[{...screen,id:'alternate'}]);
  assert.deepEqual(entries.filter(entry=>entry.page===1).map(({element})=>element.type),['image','text']);
  assert.deepEqual(entries.filter(entry=>entry.screenId==='alternate').map(({element})=>element.type),['image','text']);
  assert.equal(entries[0].page,0);
  assert.equal(validateState(design).screens[0].background,svg);
  const saved=archive.create(design,'p',{controller:{kind:'homey'}});
  assert.equal(archive.decode(archive.encode(saved,1,'00000000')).state.screens[0].background,svg);
  const {wire}=await compileDesign(design,'p',firmware('0.3.159'));
  const imageHeader=Buffer.from([4,0,128,4,88,2,0,64,1,240,0]);
  assert(wire.includes(imageHeader),'Full-screen RGB565 image record');
  assert.equal(Display.validScreenSvg(svg.replace('url(#shade)','url(https://example.com/shade)')),false);
  assert.equal(Display.validScreenSvg(svg.replace('</defs>','<use hrEf="https://example.com/shade"/></defs>')),false);
  assert.equal(Display.validScreenSvg(svg.replace('</defs>','<script/></defs>')),false);
  screen.background=svg.replace('url(#shade)','url(https://example.com/shade)');
  assert.throws(()=>validateState(design),/zelfstandige SVG/);
 });

}
