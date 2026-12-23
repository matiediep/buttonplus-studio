'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');

function source(id, units, value, bounds={}){
 const type=typeof value==='number'?'number':typeof value==='boolean'?'boolean':'string';
 return {name:'Testapparaat',title:id,value:`test|${id}`,capability:{id,units,value,type,getable:true,...bounds}};
}
const room=source('measure_temperature.inside','°C',21.5);
const target=source('target_temperature','°C',22);
const battery=source('measure_battery','%',64);
const humidity=source('measure_humidity','%',53);
const power=source('measure_power','W',850);
const pressure=source('measure_pressure','hPa',1013);
const level=source('reservoir','%',0.64,{min:0,max:1});
const lock=source('locked','',true);
const air=source('measure_co2','ppm',1050);
const time=source('remaining','min',38,{min:0,max:90});
const dim=source('dim','',0.64,{min:0,max:1});
const volume=source('volume_set.zone1','',0.45,{min:0,max:1});
const volumeLayouts=['volume-waves','volume-dial','volume-ruler'];
const meters=['level-segments','level-arc','level-bars'];
const providers=[room,battery,humidity,power,pressure,level,dim,dim,dim,volume,volume,volume,lock,air,lock,time,room];
const hardware={info:{firmware:'0.3.152',connectors:[{id:0,type:2}]}};

function design(screens){
 return {version:1,screens,modules:[],panels:[{id:'p',name:'Paneel',count:0,
  pages:screens.map(screen=>({id:'page-'+screen.id,name:screen.name,screen:screen.id,enabled:true,modules:[]}))}]};
}
function records(wire){
 const entries=[];
 for(let offset=1;offset<wire.length;){
  const length=wire.readUInt32LE(offset+3);
  entries.push({kind:wire[offset],page:wire[offset+1],length});
  offset+=length+7;
 }
 return entries;
}

for(const [name,root] of [['Homey','..'],['Desktop','../../standalone-studio/vendor/studio']]){
 const L=require(root+'/settings/value-layouts');
 const Display=require(root+'/settings/display-model');
 test(name+' suggests a layout and always allows a single unadorned reading',()=>{
  const script=require('node:fs').readFileSync(require.resolve(root+'/settings/value-layouts-ui.js'),'utf8');
  const dialog={showModal(){}};
  const context=require('node:vm').createContext({ValueLayouts:L,DeviceTemplates:require(root+'/settings/device-templates'),
   catalog:{devices:[]},editor:{},$:()=>dialog,renderValueLayouts(){},studioT:key=>key,esc:key=>key,
   actionOption:(id,label)=>`<option value="${id}">${label}</option>`});
  require('node:vm').runInContext(script.slice(0,script.indexOf('function renderValueLayoutPreview'))+
   '\nthis.session=()=>valueLayoutSession;',context);
  for(const [choice,id] of [[room,'temperature'],[battery,'battery'],[humidity,'humidity'],[power,'power'],
   [dim,'level-segments'],[volume,'volume-waves'],[lock,'status'],[pressure,'plain'],[source('description','','Text'),'plain']]){
   context.openValueLayouts(choice);
   const session=context.session();
   assert.equal(session.id,id);
   const html=context.renderValueLayoutOptions(choice.capability,session.recommended,id);
   assert.equal(html.match(/value="plain"/g).length,1);
   assert.ok(html.includes('<optgroup label="Voorgesteld"><option value="'+id+'">'));
   Object.assign(session,{id:'plain',showBattery:true,battery,icon:'sun'});
   const objects=context.draftValueLayout();
   assert.equal(objects.length,1);
   assert.equal(objects[0].source,choice.value);
   assert.equal(objects[0].valueIcon,undefined);
   assert.equal(objects[0].nativeMedia,undefined);
  }
 });
 const {validateState}=require(root+'/lib/StudioCompiler');
 const {compileDesign}=require(root+'/lib/native/CompileDesign');

 test(name+' gates vertical placement for static text and live values without changing centred designs',async()=>{
  for(const field of [{type:'text',text:'Keuken'},{type:'value',source:room.value}]){
   const item={...field,x:1,y:1,width:70,boxHeight:80,fontPixels:20,color:'#FFFFFF'};
   const state=design([{id:'s',name:'Test',elements:[item]}]);
   const compile=firmware=>compileDesign(state,'p',{info:{...hardware.info,firmware}});
   const old=await compile('0.3.386');
   item.verticalAlign='middle';
   assert.deepEqual((await compile('0.3.386')).wire,old.wire);
   item.verticalAlign='bottom';
   validateState(state);
   await assert.rejects(compile('0.3.386'),/0\.3\.387/);
   assert.notDeepEqual((await compile('0.3.387')).wire,old.wire);
   item.verticalAlign='invalid';
   assert.throws(()=>validateState(state),/tekstuitlijning/);
  }
 });

 test(name+' proposes layouts by capability and suggests a neutral layout for ambiguous percentages',()=>{
  assert.equal(L.recommend(room.capability),'temperature');
  assert.equal(L.recommend(source('custom','°F',68).capability),'temperature');
  assert.equal(L.recommend(battery.capability),'battery');
  assert.equal(L.recommend(level.capability),'generic');
  assert.equal(L.recommend(dim.capability),'level-segments');
  assert.equal(L.recommend(humidity.capability),'humidity');
  assert.equal(L.recommend(lock.capability),'status');
  assert.equal(L.recommend(air.capability),'traffic');
  const available=L.available(room.capability).map(layout=>layout.id);
  assert(!available.includes('target'));
  assert(!available.includes('pair'));
  const signedPower=source('net_usage','kW',-1,{min:-10,max:10}).capability;
  assert.equal(L.recommend(signedPower),'power');
  assert(!L.available(signedPower).some(layout=>layout.id==='direction'));
 });

 test(name+' adds an optional battery reading with a custom icon and colour',async()=>{
  const empty={...battery.capability,value:0};
  const device={id:'test',capabilities:[room.capability,empty]};
  const charge=L.batterySource(device,room);
  assert.equal(charge.value,battery.value);
  assert.equal(charge.capability.value,0);
  assert.equal(L.batterySource({id:'test',capabilities:[room.capability]},room),null);
  assert.equal(L.batterySource(device,battery),null);
  const settings={battery:charge,batteryIcon:'battery-charging',batteryColorId:'bright-green'};
  for(const {id} of L.available(room.capability).filter(layout=>layout.id!=='battery')){
   const elements=L.elements(id,room,settings);
   const icon=elements.at(-2),reading=elements.at(-1);
   assert.equal(icon.icon,'battery-charging');
   assert.equal(icon.iconColorId,'bright-green');
   assert.equal(reading.source,battery.value);
   assert.equal(reading.unit,'%');
   const batteryTop=Display.mainBox(reading).y;
   assert(elements.slice(0,-2).every(element=>{
    const box=Display.mainBox(element);
    return box.y+box.height <= batteryTop;
   }));
   const compiled=await compileDesign(design([{id,name:id,elements}]),'p',hardware);
   assert(compiled.values.some(binding=>binding.source===battery.value));
  }
  const standalone=L.elements('battery',battery,{batteryIcon:settings.batteryIcon,batteryColorId:settings.batteryColorId});
  assert(standalone[1].nativeMedia.options.every(row=>row.icon===settings.batteryIcon&&row.colorId===settings.batteryColorId));
  const artwork={...settings,batteryIcon:'weather-clear-day'};
  const companion=L.elements('temperature',room,artwork);
  assert.equal(companion.at(-2).icon,artwork.batteryIcon);
  assert.equal(companion.at(-2).iconColorId,undefined);
  const dedicated=L.elements('battery',battery,{...artwork,battery:null});
  assert(dedicated[1].nativeMedia.options.every(row=>
   row.icon===artwork.batteryIcon && row.colorId===undefined && row.color===undefined));
  await compileDesign(design([
   {id:'companion',name:'Companion',elements:companion},
   {id:'battery',name:'Battery',elements:dedicated},
  ]),'p',hardware);
  const batteryBands=[{icon:'battery-charging',colorId:'bright-green'},
   {min:15.5,icon:'battery-50'},{min:40,colorId:'bright-orange'},{min:95,icon:artwork.batteryIcon}];
  const bands=L.batteryBands(batteryBands);
  assert(L.validBatteryBands(bands));
  for(const min of [NaN,0,-1,40,101]){
   assert.equal(L.validBatteryBands(L.batteryBands([{}, {min}, {min:40}])),false);
  }
  const configured=L.elements('battery',battery,{batteryBands});
  const withBattery=L.elements('temperature',room,{battery:charge,batteryBands});
  const rules=configured[1].nativeMedia;
  assert.deepEqual(withBattery.at(-2).nativeMedia,rules);
  assert.deepEqual(rules.options.map(({min,icon,colorId})=>[min,icon,colorId]),[
   [null,'battery-charging','bright-green'],[15.5,'battery-50',undefined],
   [40,'battery-75','bright-orange'],[95,artwork.batteryIcon,undefined],
  ]);
  assert.equal(rules.options[3].color,undefined);
  assert.deepEqual([0,15.49,15.5,40,95,100].map(value=>L.mediaKey(rules,{...battery.capability,value})),
   ['1','1','2','3','4','4']);
  assert.equal(L.mediaKey(rules,{...battery.capability,value:.4,min:0,max:1}),'3');
  for(const elements of [withBattery,configured]){
   const compiled=await compileDesign(design([{id:'charge',name:'Charge',elements}]),'p',hardware);
   const binding=compiled.values.find(binding=>binding.source===battery.value&&binding.valueMedia?.ranges);
   assert.deepEqual(binding?.valueMedia.options,L.bindingMedia(rules).options);
  }
  assert.equal(L.elements('temperature',room).length,2);
 });

 test(name+' selects the lightning bolt for electrical units without changing an explicit icon',()=>{
  for(const units of ['kWh','KWH',' Wh ','MWh','kJ','KW']){
   const reading=source('custom_consumption',units,123.4);
   assert.equal(L.elements('generic',reading)[1].valueIcon,'bolt');
   assert.equal(L.elements('generic',reading,{icon:'clock'})[1].valueIcon,'clock');
  }
  assert.equal(L.elements('generic',pressure)[1].valueIcon,'info');
 });

 test(name+' lists all five templates in their own group even for an unrelated reading',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const Templates=require(root+'/settings/device-templates');
  const script=fs.readFileSync(path.resolve(__dirname,root,'settings/value-layouts-ui.js'),'utf8');
  const devices=[{id:'test',name:'Test',capabilities:[pressure.capability,room.capability,power.capability]}];
  const session={choice:pressure,id:'air-quality'};
  const context=vm.createContext({
   ValueLayouts:L,DeviceTemplates:Templates,DisplayModel:Display,SystemValues:{id:'studio-system'},
   valueLayoutSession:session,pickerDevices:()=>devices,catalog:{devices},studioT:value=>value,esc:value=>value,
   actionOption:(id,label)=>`<option value="${id}">${label}</option>`
  });
  vm.runInContext(script.slice(script.indexOf('function deviceTemplateFields'),script.indexOf('function renderValueLayoutPreview')),context);
  const html=vm.runInContext('renderValueLayoutOptions(valueLayoutSession.choice.capability,"generic","air-quality")',context);
  const entries=html.match(/<optgroup label="Apparaatsjablonen">([\s\S]*?)<\/optgroup>/)[1];
  assert.deepEqual([...entries.matchAll(/value="([^"]+)"/g)].map(match=>match[1]),Object.keys(Templates.titles));
  assert.match(html,/<optgroup label="Voorgesteld">/);
  assert.match(html,/<optgroup label="Status en signalen">/);
  assert.equal(vm.runInContext('deviceTemplateError()',context),'Er is geen geschikte bronwaarde beschikbaar voor dit sjabloon.');
  session.id='thermostat';
  assert.equal(Templates.primaryField('thermostat',pressure,devices).value.value,room.value);
  assert.equal(Templates.primaryField('thermostat',pressure,devices,'').value,null);
 });

 test(name+' inserts and compiles the five device templates together using live sources',async()=>{
  const Templates=require(root+'/settings/device-templates');
  const position=source('windowcoverings_set','%',.65);
  const movement=source('windowcoverings_state','','up',{type:'enum',values:[{id:'up'},{id:'idle'},{id:'down'}]});
  const track=source('speaker_track','','Track');
  const artist=source('speaker_artist','','Artist');
  const elapsed=source('speaker_track_position','ms',65000);
  const duration=source('speaker_track_duration','s',130);
  const heating=source('heating_active','',true);
  const returned=source('grid_power','kW',-1.7);
  const circuit=source('measure_power.second','W',270);
  const fixture=[
   ['thermostat',room,{target,heating}],
   ['energy-flow',power,{first:returned,second:circuit}],
   ['shade-position',position,{motion:movement}],
   ['air-quality',air,{humidity}],
   ['now-playing',track,{artist,elapsed,duration}],
  ];
  const screens=fixture.map(([id,choice,sources])=>{
   assert(Templates.available(choice.capability).some(layout=>layout.id===id));
   return {id,name:id,elements:L.elements(id,choice,{sources})};
  });
  assert(!Templates.available(source('voc','ppm',1100).capability).some(layout=>layout.id==='air-quality'));
  const thermostat=Templates.fields('thermostat',room,[{id:'test',name:'Test',capabilities:[target.capability,heating.capability]}]);
  assert.equal(thermostat[0].value.value,target.value);
  assert.equal(Templates.fields('energy-flow',power,[{id:'test',capabilities:[returned.capability]}])[0].value,null);
  assert(Templates.validThresholds([800,1000,1400]));
  assert(!Templates.validThresholds([800,800,1200]));
  const state=design(screens);
  validateState(state);
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.350/);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.350'}});
  for(const choice of [room,target,heating,power,returned,circuit,position,movement,air,humidity,track,artist,elapsed,duration])
   assert(compiled.values.some(binding=>binding.source===choice.value),choice.value);
  const meter=style=>compiled.values.find(binding=>binding.valueMedia?.meter?.style===style).valueMedia;
  assert.equal(L.bindingValue(meter('shade-position'),position.capability),'6');
  assert.equal(L.bindingValue(meter('shade-position'),{...position.capability,value:null}),'—');
  assert.equal(L.bindingValue(meter('air-quality'),air.capability),'2');
  const ratio=meter('track-progress');
  assert.equal(ratio.meter.reference,duration.value);
  assert.equal(L.bindingValue(ratio,elapsed.capability,duration.capability),'6');
  assert.equal(L.bindingValue(ratio,elapsed.capability,{...duration.capability,value:325}),'2');
  assert.equal(L.bindingValue(ratio,elapsed.capability,{...duration.capability,value:0}),'—');
  assert.equal(Display.value({type:'value',valueFormat:'media-time'},elapsed.capability),'1:05');
  assert(!L.elements('now-playing',track,{sources:{artist}}).some(object=>object.nativeMedia?.meter));
  const energy=screens[1].elements;
  assert.deepEqual(energy.filter(object=>object.type==='text').map(object=>object.text),['Stroom nu']);
  assert.deepEqual(energy.filter(object=>object.type==='icon').map(object=>object.icon),['bolt','sun','home','plug']);
  const [left,right]=energy.filter(object=>object.nativeMedia).map(object=>object.nativeMedia);
  assert.equal(left.options.find(option=>option.value===L.mediaKey(left,returned.capability)).icon,'flow-up-right');
  assert.equal(right.options.find(option=>option.value===L.mediaKey(right,circuit.capability)).icon,'flow-down-right');
  assert.equal(left.fallback.hidden,true);
  const reversed=L.elements('energy-flow',power,{sources:{first:returned,second:circuit},reverse:{first:true}});
  assert.equal(reversed.find(object=>object.nativeMedia).nativeMedia.options[0].icon,'flow-up-right');
  const single=L.elements('energy-flow',power,{sources:{first:returned}});
  assert.equal(single.find(object=>object.nativeMedia).nativeMedia.options[0].icon,'flow-down');
 });

 test(name+' moves target arrows for half-degree changes across the configured range',async()=>{
  const elements=L.elements('thermostat',room,{sources:{target}});
  const arrow=elements.find(element=>element.nativeMedia?.meter?.style==='target-marker');
  const media=arrow.nativeMedia;
  const {width,height}=Display.mainBox(arrow);
  const at=value=>({...target.capability,value});
  const x=value=>Number(L.meterSvg(L.meterPreviewLevel(media,at(value)),width,height,'#FFFFFF',media.meter).match(/d="M ([\d.]+)/)[1]);
  const locations=[10,20,20.5,21.5,35].map(x);
  assert.deepEqual(locations,[6.5,98.5,103.5,112.5,236.5]);
  assert.equal(x(-5),x(10));
  assert.equal(x(40),x(35));
  assert.doesNotMatch(L.meterSvg(L.meterPreviewLevel(media,at(null)),width,height,'#FFFFFF',media.meter),/<path/);
  const state=design([{id:'heat',name:'Heating',elements}]);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.162'}});
  const arrowBinding=compiled.values.find(binding=>binding.valueMedia?.position);
  assert.equal(arrowBinding.source,target.value);
  assert.deepEqual([10,20,20.5,21.5,35,null].map(value=>L.bindingValue(arrowBinding.valueMedia,at(value))),
   ['0','400','420','460','1000','—']);
  const legacy=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.161'}});
  assert(!legacy.values.some(binding=>binding.valueMedia?.position));
  assert.equal(L.bindingValue(legacy.values.find(binding=>binding.valueMedia?.meter?.style==='target-marker').valueMedia,at(20.5)),'4');
  assert.equal(records(legacy.wire).filter(entry=>entry.kind===4).length-records(compiled.wire).filter(entry=>entry.kind===4).length,6);
 });

 test(name+' compiles four power bands with independent icons and colors',async()=>{
  const Icons=require(root+'/settings/icon-library');
  const multicolor=Icons.all().find(icon=>Icons.isMulticolor(icon.id)).id;
  const powerBands=[{icon:'info'}, {min:100,icon:'bolt',colorId:'bright-blue'},
   {min:500,icon:multicolor,colorId:'bright-red'}, {min:1500,icon:'warning'}];
  const [,glyph,reading]=L.elements('power',power,{powerBands});
  const media=glyph.nativeMedia;
  assert.equal(reading.textAlign,'left');
  assert.deepEqual(media.options.map(step=>step.min),[null,100,500,1500]);
  assert.deepEqual(media.options.map(step=>step.icon),['info','bolt',multicolor,'warning']);
  assert.equal(media.options[1].colorId,'bright-blue');
  assert.equal(media.options[2].colorId,undefined);
  const binding=L.bindingMedia(media);
  assert.deepEqual([99,100,499,500,1499,1500].map(value=>L.bindingValue(binding,{...power.capability,value})),
   ['1','2','2','3','3','4']);
  assert(L.validPowerBands(L.powerBands(power.capability,powerBands)));
  assert(!L.validPowerBands(L.powerBands(power.capability,[{}, {min:500}, {min:100}])));
  const energy=source('power_consumption','kWh',5);
  assert.equal(L.recommend(energy.capability),'power');
  assert.deepEqual(L.powerBands(energy.capability).map(step=>step.min),[null,1,5,15]);
  const state=design([{id:'power',name:'Power',elements:L.elements('power',power,{powerBands})}]);
  validateState(state);
  const previewHardware={info:{...hardware.info,firmware:'0.3.156'}};
  assert((await compileDesign(state,'p',previewHardware)).values.some(entry=>entry.valueMedia?.ranges));
 });

 test(name+' compiles all layouts and reuses compact bar frames across pages',async()=>{
  assert.equal(L.layouts.length,providers.length);
  const screens=L.layouts.map(({id},index)=>({id,name:id,elements:L.elements(id,providers[index])}));
  for(const screen of screens){
   const state=design([screen]);
   validateState(state);
   const compiled=await compileDesign(state,'p',hardware);
   assert(records(compiled.wire).some(record=>record.kind===2));
   assert(compiled.values.some(binding=>binding.source===providers[L.layouts.findIndex(l=>l.id===screen.id)].value));
  }
  const state=design(screens.filter(screen=>screen.id==='level'||screen.id==='countdown'));
  const compiled=await compileDesign(state,'p',hardware);
  const frames=records(compiled.wire).filter(record=>record.kind===4);
  assert.equal(frames.length,11);
  assert(frames.every(frame=>frame.page===0&&frame.length<1_000));
 });

 test(name+' renders the three dim meters within the existing main-screen image limit',async()=>{
  const elements=meters.flatMap(id=>{
   const [title,meter,reading]=L.elements(id,dim);
   const {nativeMedia:media}=meter;
   assert.equal(reading.unit,'%');
   assert.equal(reading.rounding,0);
   assert.equal(L.mediaKey(media,dim.capability),'6');
   assert.equal(L.mediaKey(media,{...dim.capability,value:null}),'—');
   const svg=level=>L.meterSvg(level,160,72,'#65D9D1',media.meter,meter.colorScale);
   assert.equal(svg('—'),svg('0'));
   assert.notEqual(svg('0'),svg('6'));
   assert.notEqual(svg('6'),svg('10'));
   if(id==='level-bars'){
    assert.deepEqual(meter.colorScale.stops.map(stop=>stop.value),[0,25,50,75,100]);
    const fills=level=>[...svg(level).matchAll(/fill="(#[0-9a-f]+)"/gi)].map(match=>match[1]);
    assert.equal(fills('10')[0],'#70BFFF');
    assert.equal(fills('10').at(-1).toUpperCase(),'#FF8177');
    assert.equal(fills('6').at(-1),'#34434D');
    assert.deepEqual(fills('6').slice(0,6),fills('10').slice(0,6));
    assert(L.meterSvg('10',160,72,'#65D9D1',media.meter).includes('fill="#65D9D1"'));
    const custom={stops:[{value:0,color:'#1800F0'},{value:100,color:'#FA00C8'}]};
    const [,customMeter]=L.elements(id,dim,{min:10,max:70,barAppearance:{colorScale:custom}});
    assert.deepEqual(customMeter.colorScale,custom);
    assert.equal(customMeter.nativeMedia.meter.min,10);
    assert.equal(customMeter.nativeMedia.meter.max,70);
    assert(L.meterSvg('10',160,72,customMeter.color,customMeter.nativeMedia.meter,customMeter.colorScale)
     .includes('fill="#1800F0"'));
    const [,solidMeter]=L.elements(id,dim,{barAppearance:{colorId:'bright-yellow'}});
    assert.equal(solidMeter.colorScale,undefined);
    assert.equal(solidMeter.colorId,'bright-yellow');
   }
   assert.equal(L.bindingMedia(media).meter.style,undefined);
   assert.equal(L.elements(id,pressure)[2].unit,undefined);
   assert(!L.available(lock.capability).some(layout=>layout.id===id));
   return [title,meter,reading];
  });
  const state=design([{id:'meters',name:'Meters',elements}]);
  validateState(state);
  const compiled=await compileDesign(state,'p',hardware);
  assert.equal(records(compiled.wire).filter(record=>record.kind===4).length,32);
  assert.equal(compiled.values.filter(binding=>binding.valueMedia?.meter).length,1);
 });

 test(name+' places the Rising bars icon above the reading and encodes both vertical positions',async()=>{
  const reading=L.elements('level-bars',dim,{icon:'bolt'})[2];
  assert.equal(reading.valueIcon,'bolt');
  assert.equal(reading.valueIconPosition,'above');
  assert.equal(reading.textAlign,'center');
  const {x,y,width,height}=Display.mainBox(reading);
  const iconSize=Display.valueIconStackSize({width,height},'above');
  for(const [position,iconTop,textTop] of [
   ['above',y,y+iconSize],
   ['below',y+height-iconSize,y],
  ]){
   const state=design([{id:'reading',name:'Reading',elements:[{...reading,valueIconPosition:position}]}]);
   validateState(state);
   const {wire}=await compileDesign(state,'p',hardware);
   let at=1;
   while(at<wire.length&&(wire[at]!==2||wire[at+1]!==1))at+=7+wire.readUInt32LE(at+3);
   assert(at<wire.length);
   const main=wire.subarray(at+7);
   const box=offset=>[2,4,6,8].map(field=>main.readUInt16LE(offset+field));
   assert.deepEqual(box(6),[x+Math.floor((width-iconSize)/2),iconTop,iconSize,iconSize]);
   assert.deepEqual(box(22),[x,textTop,width,height-iconSize]);
  }
 });

 test(name+' offers the three volume layouts for independent volume capabilities',async()=>{
  assert.equal(L.recommend(volume.capability),'volume-waves');
  for(const source of [dim,pressure,lock])assert(!L.available(source.capability).some(l=>volumeLayouts.includes(l.id)));
  assert.deepEqual(L.available(volume.capability).filter(l=>volumeLayouts.includes(l.id)).map(l=>l.id),volumeLayouts);
  const elements=volumeLayouts.flatMap(id=>{
   const items=L.elements(id,volume,{icon:'speaker'});
   const [,gauge,reading]=items;
   assert.equal(reading.valueIcon,'speaker');
   assert.equal(reading.unit,'%');
   assert.equal(L.mediaKey(gauge.nativeMedia,volume.capability),'5');
   const {meter}=gauge.nativeMedia;
   assert.notEqual(L.meterSvg('0',120,80,'#65D9D1',meter),L.meterSvg('10',120,80,'#65D9D1',meter));
   return items;
  });
  const ruler=elements[7].nativeMedia;
  assert.equal(ruler.meter.marker,75);
  assert.match(L.meterSvg('5',250,80,'#65D9D1',{...ruler.meter,marker:60}),/>60%<\/text>/);
  assert.match(Display.checkIconValues({...ruler,meter:{...ruler.meter,marker:101}},()=>true),/binnen de grenzen/);
  const state=design([{id:'volume',name:'Volume',elements}]);
  validateState(state);
  const compiled=await compileDesign(state,'p',hardware);
  assert.equal(records(compiled.wire).filter(record=>record.kind===4).length,28);
  assert.equal(compiled.values.filter(binding=>binding.valueMedia?.meter).length,1);
 });

 test(name+' maps missing, boundary, signed and scaled values without changing exact media rules',()=>{
  const rules=L.elements('battery',battery)[1].nativeMedia;
  assert.deepEqual([null,0,19.9,20,50,80,100].map(value=>L.mediaKey(rules,{...battery.capability,value})),
   ['—','1','1','2','3','4','4']);
  const meter=L.elements('level',level)[2].nativeMedia;
  assert.equal(L.mediaKey(meter,level.capability),'6');
  const countdown=L.elements('countdown',time)[2].nativeMedia;
  assert.equal(L.mediaKey(countdown,{...time.capability,value:90}),'0');
  assert.equal(L.mediaKey(countdown,{...time.capability,value:0}),'10');
  assert.equal(L.elements('countdown',source('remaining','min',10)).some(e=>e.nativeMedia),false);
  const direction={sign:true,options:[
   {value:'negative',mode:'text',text:'Uit het net'},
   {value:'zero',mode:'text',text:'Geen uitwisseling'},
   {value:'positive',mode:'text',text:'Naar het net'},
  ],fallback:{hidden:true}};
  assert.equal(L.bindingValue(L.bindingMedia(direction,true),power.capability),'Naar het net');
  assert.equal(L.bindingValue(L.bindingMedia(direction,true),{...power.capability,value:-10}),'Uit het net');
  assert.equal(L.mediaKey({options:[]},lock.capability),'true');
  assert.match(Display.checkIconValues({...rules,options:rules.options.toReversed()},()=>true),/oplopende/);
 });

 test(name+' pairs a traffic light with the current numeric or exact source value',async()=>{
  assert(L.available(lock.capability).some(layout=>layout.id==='traffic-exact'));
  assert(!L.available(lock.capability).some(layout=>layout.id==='traffic'));
  const [numeric,numericReading]=L.elements('traffic',air,{min:800,max:1200,trafficRows:[{}, {colorId:'bright-orange'}]});
  assert.equal(numeric.nativeMedia.options[1].colorId,'bright-orange');
  assert.equal(numericReading.source,air.value);
  assert.equal(Display.value(numericReading,air.capability),'1050.0');
  assert.equal(Display.unit(numericReading,air.capability.units),'ppm');
  assert.equal(numericReading.nativeMedia,undefined);
  assert(Display.mainBox(numericReading).x>Display.mainBox(numeric).x+Display.mainBox(numeric).width);
  assert.deepEqual([799,800,1200].map(value=>L.mediaKey(numeric.nativeMedia,{...air.capability,value})),['1','2','3']);
  const open=source('operating_status','','on');
  const exact=L.elements('traffic-exact',open,{trafficCount:3,trafficRows:[{value:'on'},{value:'standby'},{value:'off'}]});
  assert.equal(exact.length,2);
  assert.equal(exact[1].source,open.value);
  assert.equal(Display.value(exact[1],open.capability),'on');
  assert.equal(Display.value(exact[1],{...open.capability,value:'unknown'}),'unknown');
  assert.deepEqual(exact[0].nativeMedia.options.map(rule=>rule.value),['on','standby','off']);
  assert(exact[0].nativeMedia.options.every(rule=>rule.icon==='status-dot'&&rule.text===undefined));
  assert.equal(exact[0].nativeMedia.fallback.hidden,true);
  const [boolean]=L.elements('traffic-exact',lock);
  assert.deepEqual(boolean.nativeMedia.options.map(rule=>rule.value),['true','false']);
  const state=design([{id:'status-light',name:'Status light',elements:exact}]);
  validateState(state);
  const {wire,values}=await compileDesign(state,'p',hardware);
  assert.equal(records(wire).filter(record=>record.kind===4).length,3);
  assert.equal(values.length,2);
  assert(values.every(binding=>binding.source===open.value));
  assert.equal(values[0].raw,true);
  assert(values[1].item);
 });

 test(name+' offers one-line dates and 24-hour times as live system sources',async()=>{
  const System=require(root+'/settings/system-values');
  const ScreenObjects=require(root+'/settings/screen-objects');
  const formats=Object.values(System.clockLineFormats).flat().map(([id])=>id);
  const settings={...require(root+'/settings/date-time-language').automatic('nl','Europe/Amsterdam'),timeFormat:'T12'};
  const now=new Date('2026-11-25T23:05:00Z');
  const values=Object.fromEntries(System.capabilities(settings,null,now,{},new Set(formats)).map(cap=>[cap.id,cap.value]));
  assert.deepEqual(values,{
   'date-line-compact':'26-11','date-line-full':'26-11-2026',
   'date-line-short-month':'26-NOV','date-line-long-month':'26 November',
   'time-line-24':'00:05','time-line-compact':'0:05',
  });
  assert.equal(System.capabilities(settings,null,new Date('2026-11-26T21:05:00Z'),{},new Set(['time-line-24']))[0].value,'22:05');
  assert(formats.every(id=>System.isClockSource(System.id+'|'+id)));
  const date=ScreenObjects.dateTimeLine('date','date-line-full');
  assert.equal(date[0].type,'image');
  assert(date[0].x<date[1].x);
  const time=ScreenObjects.dateTimeLine('time','time-line-compact');
  assert.equal(time[0].valueIcon,'clock');
  const state=design([{id:'clock',name:'Clock',elements:[...date,...time]}]);
  validateState(state);
  const compiled=await compileDesign(state,'p',hardware);
  assert.deepEqual(compiled.values.map(binding=>binding.source),['studio-system|date-line-full','studio-system|time-line-compact']);
 });

 test(name+' preserves independently configured values on an existing screen',async()=>{
  const first=L.elements('generic',room,{icon:'sun'})[1];
  const second={...first,source:target.value,valueIcon:'clock',y:65};
  const state=design([{id:'readings',name:'Readings',elements:[first,second]}]);
  validateState(state);
  const {values}=await compileDesign(state,'p',hardware);
  assert.deepEqual(values.map(binding=>binding.source),[room.value,target.value]);
 });

 test(name+' compiles both status choices without storing preview overrides',async()=>{
  const vm=require('node:vm');
  const script=require('node:fs').readFileSync(require.resolve(root+'/settings/value-layouts-ui.js'),'utf8');
  const vehicle=source('is_home','',true);
  const context=vm.createContext({ValueLayouts:L,DisplayModel:Display,DeviceTemplates:require(root+'/settings/device-templates'),
   capabilityFor:()=>battery.capability,studioT:key=>key,choice:vehicle,editor:{},catalog:{devices:[]},$:()=>({showModal(){}}),renderValueLayouts(){}});
  vm.runInContext(script.slice(0,script.indexOf('function renderValueLayoutPreview'))+
   '\nopenValueLayouts(choice);this.session=valueLayoutSession;',context);
  const status=context.statusPresentation();
  const draft=()=>structuredClone(context.valueLayoutObjects());
  assert.deepEqual(structuredClone(context.draftValueLayout()),L.elements('status',vehicle));
  status.mode='yes';
  status.sample=false;
  status.rows[0].icon='check';
  status.rows[1].icon='car';
  const compile=async elements=>{
   const state=design([{id:'status',name:'Vehicle',elements}]);
   validateState(state);
   return compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.384'}});
  };
  const yes=draft();
  assert.deepEqual(yes[1].nativeMedia.options.map(row=>[row.value,row.icon]),[['false','car'],['true','check']]);
  const compiled=await compile(yes);
  const binding=compiled.values.find(item=>item.valueMedia?.text);
  assert.equal(L.bindingValue(binding.valueMedia,{value:true}),'Ja');
  assert.equal(L.bindingValue(binding.valueMedia,{value:false}),'Nee');
  assert.equal(L.bindingValue(binding.valueMedia,{value:null}),'—');
  status.sample=true;
  assert.deepEqual(draft(),yes);
  status.mode='custom';
  status.withIcons=false;
  status.rows[0].text='Thuis';
  status.rows[1].text='Onderweg';
  const custom=draft();
  assert.equal(custom.length,2);
  assert.equal(custom[1].textAlign,'center');
  const mapped=(await compile(custom)).values.find(item=>item.valueMedia?.text);
  assert.deepEqual(mapped.valueMedia.text.choices,[['false','Onderweg'],['true','Thuis']]);
  for(const text of ['  ','é'.repeat(25),'A\nB'])assert.equal(context.statusCaption({text},'custom'),'');
  status.mode='icons';
  context.session.battery=battery;
  context.session.showBattery=true;
  const icons=draft();
  assert.equal(icons.length,4);
  assert.equal(icons[1].x*2+icons[1].width,100);
  assert.deepEqual(icons[1].nativeMedia,yes[1].nativeMedia);
  assert.equal(icons[3].source,battery.value);
  await compile(icons);
  for(const choice of [lock,source('alarm_contact','',false),source('mode','','idle')]){
   context.openValueLayouts(choice);
   if(choice.capability.type==='boolean')assert.deepEqual(structuredClone(context.draftValueLayout()),L.elements('status',choice));
   else assert.equal(context.statusPresentation(),null);
  }
 });

 test(name+' places media icons beside readings and preserves custom icons',async()=>{
  const [,glyph,reading]=L.elements('battery',battery,{icon:'bolt'});
  const glyphBox=Display.mainBox(glyph),readingBox=Display.mainBox(reading);
  assert.equal(glyphBox.y,readingBox.y);
  assert.equal(glyphBox.height,readingBox.height);
  assert(glyphBox.x+glyphBox.width<readingBox.x);
  assert(glyph.nativeMedia.options.every(choice=>choice.icon==='bolt'));
  assert.deepEqual(glyph.nativeMedia.options.map(choice=>choice.color),
   L.elements('battery',battery)[1].nativeMedia.options.map(choice=>choice.color));
  const status=L.elements('status',lock,{icon:'sun'});
  const state=design([{id:'rows',name:'Rows',elements:[glyph,reading,...status]}]);
  validateState(state);
  const compiled=await compileDesign(state,'p',hardware);
  assert(compiled.values.some(binding=>binding.source===lock.value&&binding.valueMedia?.text));
 });

 test(name+' limits trend history to 24 changes and distinguishes rise and fall',()=>{
  const trend=L.elements('trend',room)[1].nativeMedia;
  let cap=L.previous(room.capability);
  assert.equal(L.mediaKey(trend,cap),'—');
  cap=L.previous({...room.capability,value:20},cap);
  assert.equal(L.mediaKey(trend,cap),'down');
  for(let value=21;value<=50;value++)cap=L.previous({...room.capability,value},cap);
  cap=L.previous({...room.capability,value:50},cap);
  assert.equal(L.mediaKey(trend,cap),'up');
  assert.equal(cap.history.length,24);
  assert.equal(cap.history[0],27);
  assert.equal(L.trendSeries(cap).length,24);
 });
}

test('live Homey and Desktop panel updates use the compiled battery bands and trend series',async()=>{
 const L=require('../settings/value-layouts');
 const Bindings=require('../lib/StudioBindings');
 const {Panels}=require('../../standalone-studio/src/panels.cjs');
 const batteryMedia=L.bindingMedia(L.elements('battery',battery)[1].nativeMedia);
 const trendMedia=L.bindingMedia(L.elements('trend',room)[1].nativeMedia);
 const batteryBinding={id:1,source:battery.value,valueMedia:batteryMedia};
 const arrowBinding={id:2,source:room.value,valueMedia:trendMedia};
 const graphBinding={id:3,source:room.value,trendChart:true};
 const sentHomey=[];
 const bindings=new Bindings({nativeId:'p',page:1,getData:()=>({id:'p'}),
  homey:{app:{runtime:{native:{value:async(_panel,id,text)=>sentHomey.push([id,text])}}}},error:assert.fail});
 const sentDesktop=[];
 const desktop=new Panels({data:{},firmware:{busy:false}});
 desktop.native={value:async(_panel,id,text)=>sentDesktop.push([id,text])};
 const snapshot={native:{values:[batteryBinding,arrowBinding,graphBinding],switches:[]}};
 bindings.trendSources.add(room.value);
 for(const [charge,temperature] of [[19,19],[80,21],[39,20]]){
  sentHomey.length=sentDesktop.length=0;
  bindings.setValue(battery.value,{...battery.capability,value:charge});
  bindings.setValue(room.value,{...room.capability,value:temperature});
  await bindings.renderNative(snapshot,false,()=>true,false);
  await desktop.sendValue('p',batteryBinding,charge,{...battery.capability,value:charge});
  for(const entry of [arrowBinding,graphBinding])await desktop.sendValue('p',entry,temperature,{...room.capability,value:temperature});
  assert.deepEqual(sentDesktop,sentHomey);
 }
 assert.deepEqual(sentHomey.slice(0,2),[[1,'2'],[2,'down']]);
 assert.match(sentHomey[2][1],/^[0-9a-z]{24}$/);
});
