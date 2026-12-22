'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

for (const root of ['..', '../../standalone-studio/vendor/studio']) {
  test(`Energy symbols share the selected icons with the panel and keep the original defaults in ${root}`, async () => {
    const Pages=require(root+'/settings/device-pages');
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const template={id:'energy',kind:'energy',name:'Energie',gridSource:Pages.gridPowerSource,chargerPower:'car|power'};
    const page={id:'energy',name:'Energie',enabled:true,screen:null,modules:[],templateId:template.id};
    const panel={id:'panel',name:'Test',count:1,pages:[page]};
    const state={version:1,screens:[],modules:[],pageTemplates:[template],panels:[panel]};
    const keys=()=>Pages.energyKeys(panel,page,Pages.templateStyle(template),['today','tomorrow'],true,true);
    const price=()=>keys().find(key=>key.view==='today'&&!key.chartTab);
    const overview=()=>Pages.energyElements(template,key=>key);
    const chart=()=>Pages.energyElements(template,key=>key,'today',Pages.templateStyle(template),panel,page,keys().filter(key=>!key.chartTab));
    const hardware={info:{firmware:'0.3.230',connectors:[{id:0,type:2},{id:1,type:1}]},energyPrices:true};
    const original=await compileDesign(state,panel.id,hardware);
    assert.equal(price().glyph,'€');
    assert(chart().some(el=>el.text==='Dubbeldruk € voor morgen'));
    assert(overview().some(el=>el.svg?.includes('viewBox="0 0 28 28"')));
    assert.deepEqual(overview().filter(el=>el.icon).map(el=>el.icon),['home','charging']);
    template.appearance={pricesIcon:'sun',homeIcon:'bolt',gridIcon:'up',chargerIcon:'down',prices:'#123456'};
    assert.equal(Pages.check(state),'');
    assert.deepEqual(overview().filter(el=>el.icon).map(el=>el.icon),['up','bolt','down']);
    assert.equal(price().icon,'sun');
    assert.equal(price().glyph,undefined);
    assert.equal(price().color,'#123456');
    assert(chart().some(el=>el.text==='Dubbeldruk voor morgen'));
    assert.equal(Pages.energyChargerKey({page:'car',button:3,gesture:'click'},Pages.templateStyle(template)).icon,'down');
    const custom=await compileDesign(state,panel.id,hardware);
    const {iconY,iconHeight,iconSize}=Pages.mediaControlLayout;
    assert(custom.wire.includes(Buffer.from([5,1,2,4,iconY,152,iconHeight,iconSize,0x12,0x34,0x56])));
    template.appearance.pricesIcon='bolt';
    const changedPrice=await compileDesign(state,panel.id,hardware);
    assert(!changedPrice.wire.equals(custom.wire));
    assert.deepEqual(custom.values,original.values);
    template.appearance.gridIcon='missing-energy-icon';
    assert(Pages.check(state));
    delete template.appearance;
    assert.deepEqual((await compileDesign(state,panel.id,hardware)).wire,original.wire);
  });
  test(`Energy Management keeps the house and net when optional sources are absent in ${root}`, async () => {
    const DevicePages = require(root + '/settings/device-pages');
    const Display = require(root + '/settings/display-model');
    const {validateState} = require(root + '/lib/StudioCompiler');
    const {compileDesign} = require(root + '/lib/native/CompileDesign');
    const template = {id:'grid',name:'Energiebeheer',kind:'energy',gridSource:DevicePages.gridPowerSource};
    const state = validateState({
      version:1,screens:[],modules:[],pageTemplates:[template],
      panels:[{id:'panel',name:'Meterkast',count:0,pages:[
        {id:'energy',name:'Energie',enabled:true,screen:null,modules:[],templateId:template.id},
      ]}],
    });
    const {values} = await compileDesign(state,'panel',{
      info:{firmware:'0.3.190',connectors:[{id:0,type:2}]},
    });
    assert.equal(values.length,3);
    assert.equal(new Set(values.map(binding=>binding.id)).size,3);
    assert(values.every(binding=>DevicePages.derivedSources(binding.source).join()===template.gridSource));
    const elements=DevicePages.energyElements(template,key=>key);
    assert.deepEqual(elements.filter(e=>e.type==='text').map(e=>e.text),['Energie']);
    assert.deepEqual(elements.filter(e=>e.type==='icon').map(e=>e.icon),['home']);
    assert.equal(elements.filter(e=>e.energyArrow).length,1);
    assert.equal(DevicePages.energyDetailViews(template).length,0);
    const capability=(value)=>({value,units:'kW'});
    const balance=value=>Object.fromEntries(values.map(binding=>{
      const spec=DevicePages.energyFlowSpec(binding.source);
      return [spec.kind,DevicePages.derivedReading(binding.source,()=>capability(value)).value];
    }));
    assert.deepEqual(balance(2.594),{power:2594,direction:'in',house:2594});
    assert.deepEqual(balance(-1.324),{power:1324,direction:'out',house:null});
    assert.deepEqual(balance(0),{power:0,direction:'idle',house:0});
    assert.deepEqual(balance(null),{power:null,direction:null,house:null});

    const solar=[{name:'Dak',power:'roof|power'}],battery={mode:'manual',power:'storage|power'};
    for(const [configuredSolar,configuredBattery] of [[solar,undefined],[[],battery],[solar,battery]]){
      const model={...template,solar:configuredSolar,battery:configuredBattery};
      const overlay=DevicePages.energyElements(model,key=>key);
      const labels=overlay.filter(e=>e.type==='text').map(e=>e.text);
      assert.deepEqual(labels,['Energie']);
      assert.equal(overlay.filter(e=>e.energyArrow).length,1+Number(Boolean(configuredSolar.length))+Number(Boolean(configuredBattery)));
      assert.equal(overlay.filter(e=>e.type==='value').length,2+Number(Boolean(configuredSolar.length))+Number(Boolean(configuredBattery)));
      const dependencies=overlay.flatMap(e=>e.source?DevicePages.derivedSources(e.source):[]);
      assert.equal(dependencies.includes('roof|power'),Boolean(configuredSolar.length));
      assert.equal(dependencies.includes('storage|power'),Boolean(configuredBattery));
    }
    const readings=(value,langCode='en')=>['grid-positive','grid-negative'].map(valueFormat=>
      Display.value({type:'value',valueFormat},capability(value),{langCode}));
    assert.deepEqual(readings(2.594),['2,594 W','0 W']);
    assert.deepEqual(readings(-1.324),['0 W','1,324 W']);
    assert.deepEqual(readings(9.999),['9,999 W','0 W']);
    assert.deepEqual(readings(10),['10.0 kW','0 W']);
    assert.deepEqual(readings(-9.999),['0 W','9,999 W']);
    assert.deepEqual(readings(-10),['0 W','10.0 kW']);
    assert.deepEqual(readings(2,'nl'),['2.000 W','0 W']);
    assert.deepEqual(readings(-2,'nl'),['0 W','2.000 W']);
    assert.deepEqual(readings(2,'fr'),['2 000 W','0 W']);
    assert.deepEqual(readings(9.999,'nl'),['9.999 W','0 W']);
    assert.deepEqual(readings(10,'nl'),['10,0 kW','0 W']);
    assert.deepEqual(readings(-10.1,'nl'),['0 W','10,1 kW']);
    assert.deepEqual(readings(10.2,'nl'),['10,2 kW','0 W']);
    assert.deepEqual(readings(-12.34,'nl'),['0 W','12,3 kW']);
    assert.deepEqual(readings(12.34,'en'),['12.3 kW','0 W']);
    assert.deepEqual(readings(0),['0 W','0 W']);
    assert.deepEqual(readings(null),['—','—']);
    const gridFormat={type:'value',valueFormat:'grid-positive'};
    for(const capability of [undefined,{type:'number',value:0,units:'°C'},{type:'string',value:'0,0 °C'},
      {type:'number',value:NaN,units:'W'}])
      assert.equal(Display.value(gridFormat,capability),'—');
    const withoutMeter=DevicePages.energyElements({...template,gridSource:null},key=>key);
    assert.equal(withoutMeter.filter(e=>e.text==='—').length,2);
    assert(!withoutMeter.some(e=>e.text==='850 W'||e.text==='0 W'));
    assert.equal(Display.value({type:'value',valueFormat:'solar-today'},{value:'unavailable',units:'kWh'}),'—');
  });
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
  test(`The optional EV charger adds a red flow without shrinking the energy icons in ${root}`,async()=>{
    const Model=require(root+'/settings/device-pages');
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const charger=Model.overviewCharger([{id:'ev',virtualClass:'evcharger',capabilities:[
      {id:'measure_power',type:'number',units:'W',getable:true},
      {id:'evcharger_charging_state',type:'enum',getable:true},
    ]}]);
    assert.equal(charger.power,'ev|measure_power');
    assert.equal(charger.status,'ev|evcharger_charging_state');
    const powerWizard=Model.overviewCharger([{id:'sem',class:'evcharger',driverId:Model.chargerDriver,capabilitiesObj:{
      sem_charger_power:{type:'number',units:'W',getable:true},
      evcharger_charging:{type:'boolean',getable:true},
    }}]);
    assert.equal(powerWizard.feedback,'sem|evcharger_charging');
    assert.equal(Model.overviewCharger([{id:'ev',class:'evcharger'}]).id,'ev');
    const template={id:'energy',name:'Energiebeheer',kind:'energy',gridSource:Model.gridPowerSource,
      solar:[{name:'Dak',power:'roof|power'}],battery:{mode:'auto'}};
    const page={id:'energy',name:'Energie',enabled:true,screen:null,modules:[],templateId:template.id};
    const panel={id:'panel',name:'Meterkast',count:3,pages:[page]};
    const elements=(charger,keys)=>Model.energyElements(template,key=>key,'overview',undefined,panel,page,keys,Infinity,charger);
    const active=elements(charger),original=elements();
    const icons=rows=>rows.filter(row=>row.type==='icon').map(row=>[row.icon,row.boxHeight]);
    assert.deepEqual(icons(active).slice(0,-1),icons(original));
    assert.deepEqual(icons(active).at(-1),['charging',28]);
    const card=rows=>rows.find(row=>row.type==='image'&&row.svg.includes('rx="9"'));
    const rect=rows=>card(rows).svg.match(/<rect x="118" y="(\d+)" width="84" height="(\d+)"/).slice(1).map(Number);
    assert(rect(active)[0]<rect(original)[0]);
    assert(rect(active)[1]<rect(original)[1]);
    for(const keys of [undefined,[{back:true,button:2}]]){
      const rows=elements(charger,keys);
      const icon=id=>rows.find(row=>row.icon===id);
      const lowerY=icon('charging').y;
      assert.equal(icon('battery').y,lowerY);
      assert.equal(rows.findLast(row=>row.type==='image').y,lowerY);
      const arrow=rows.find(row=>Model.energyFlowSpec(row.source)?.kind==='charger-direction');
      const [cardTop,cardHeight]=rect(rows);
      assert(cardTop+cardHeight<=arrow.y*2.4);
      assert(arrow.y*2.4+arrow.boxHeight<=lowerY*2.4+0.001);
      const tip=arrow.boxHeight-3;
      const path=`M9 2 V${tip} M4 ${tip-5} L9 ${tip} 14 ${tip-5}`;
      assert.deepEqual(arrow.options.map(choice=>choice.value),['in']);
      assert.match(arrow.options[0].svg,/#FF626A/);
      assert(arrow.options[0].svg.includes(`d="${path}"`));
      assert.deepEqual(arrow.fallback,{hidden:true});
      const chargerRail=card(rows).svg.match(/translate\(151 138\)"><path d="([^"]+)"[^>]*stroke="#7D8C93"/);
      assert.equal(chargerRail?.[1],path);
    }
    function binding(kind,rows=active){
      return rows.find(row=>Model.energyFlowSpec(row.source)?.kind===kind).source;
    }
    const data={
      [charger.power]:{value:7400,units:'W'},
      [charger.status]:{value:'plugged_in_charging'},
      [template.gridSource]:{value:8000,units:'W'},
      'roof|power':{value:400,units:'W'},
      [Model.batterySources.charge]:{value:0,units:'W'},
      [Model.batterySources.discharge]:{value:0,units:'W'},
    };
    const read=source=>Model.derivedReading(source,key=>data[key]).value;
    const direction=binding('charger-direction');
    assert.equal(read(direction),'in');
    assert.equal(read(binding('house')),1000);
    data[charger.status].value='plugged_in_paused';
    assert.equal(read(direction),'idle');
    delete data[charger.status];
    assert.equal(read(direction),'in');
    data[charger.power].value=-3000;
    assert.equal(read(direction),'idle');
    delete data[charger.power];
    assert.equal(read(direction),'idle');
    assert.equal(read(binding('house')),8400);
    data[powerWizard.feedback]={value:true};
    assert.equal(read(binding('charger-direction',elements(powerWizard))),'in');
    data[powerWizard.feedback].value=false;
    assert.equal(read(binding('charger-direction',elements(powerWizard))),'idle');

    const state={version:1,screens:[],modules:[],pageTemplates:[template],panels:[panel]};
    const hardware={info:{firmware:'0.3.206',connectors:[{id:0,type:2},{id:1,type:1},{id:2,type:1},{id:3,type:1}]},
      energyPrices:false,energyCharger:charger};
    const compiled=await compileDesign(state,panel.id,hardware);
    assert(compiled.values.some(row=>row.source===direction&&row.raw));
    const manual={...template,chargerPower:'ha-entity:ev|power.sensor.ev'};
    const manualPlacement=await compileDesign({...state,pageTemplates:[manual]},panel.id,{...hardware,energyCharger:undefined});
    const manualArrow=manualPlacement.values.find(row=>Model.energyFlowSpec(row.source)?.kind==='charger-direction');
    assert.deepEqual(Model.derivedSources(manualArrow.source),[manual.chargerPower]);
  });
}

test('Homey overwrites reused grid fields before their first visible-page refresh', async () => {
  const StudioBindings=require('../lib/StudioBindings');
  const {gridPowerSource:source}=require('../settings/device-pages');
  const sent=[];
  const panel={page:2,nativeId:'abcdef',getData:()=>({id:'panel'}),
    homey:{settings:{get:()=>null},app:{runtime:{
      native:{value:async (_panel,id,text)=>sent.push({id,text})},
    }}}};
  const bindings=new StudioBindings(panel);
  const snapshot={native:{token:'new-design',switches:[],values:['grid-positive','grid-negative'].map((valueFormat,index)=>({
    id:index+1,source,item:{device:'studio-energy',capability:'net_power',valueFormat,hideUnit:true},
  }))}};
  await bindings.renderNative(snapshot,false,()=>true,false);
  assert.deepEqual(sent,[{id:1,text:'—'},{id:2,text:'—'}]);
  sent.length=0;
  await bindings.renderNative(snapshot,true,()=>true,false,Buffer.alloc(9));
  assert.deepEqual(sent,[{id:1,text:'—'},{id:2,text:'—'}]);
});

test('Homey energy renders changed values from one subscription without polling', async()=>{
  const StudioBindings=require('../lib/StudioBindings');
  const DevicePages=require('../settings/device-pages');
  const snapshot={
    active:true,native:{token:'energy-test'},
    state:{
      pageTemplates:[{id:'energy',kind:'energy',gridSource:DevicePages.gridPowerSource,battery:{mode:'auto'}}],
      panels:[{id:'panel',pages:[{enabled:true,templateId:'energy'}]}],
    },
  };
  const published=[];
  let onReading,subscribes=0,stops=0;
  const panel={page:2,getData:()=>({id:'panel'}),homey:{
    settings:{get:()=>({panel:snapshot})},
    app:{runtime:{},studio:{homeyEnergy:()=>({subscribe(listener){
      subscribes++;
      onReading=listener;
      return {destroy(){stops++;}};
    }})}},
  }};
  const bindings=new StudioBindings(panel);
  bindings.compiled={};
  bindings.queueEnergyValues=async (_generation,sources)=>{
    for(const source of sources)published.push([source,bindings.values.get(source).value]);
  };
  bindings.syncEnergySubscriptions();
  onReading({value:800},[{id:'charge',value:100}]);
  onReading({value:800},[{id:'charge',value:130}]);
  panel.page=3;
  bindings.syncEnergySubscriptions();
  assert.equal(subscribes,1);
  assert.deepEqual(published,[[DevicePages.gridPowerSource,800],[DevicePages.batterySources.charge,100],
    [DevicePages.batterySources.charge,130]]);
  panel.sleepState={asleep:true};
  bindings.syncEnergySubscriptions();
  onReading({value:400},[]);
  assert.equal(stops,1);
  assert.equal(published.length,3);
});

for (const root of ['..', '../../standalone-studio/vendor/studio']) {
  test(`Solar overview and detail share live totals and local routes in ${root}`, async () => {
    const Model=require(root+'/settings/device-pages');
    const Display=require(root+'/settings/display-model');
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const template={id:'energy',name:'Energiebeheer',kind:'energy',gridSource:Model.gridPowerSource,solar:[
      {name:'Huis',power:'home|power',today:'home|day'},
      {name:'Schuur',power:'shed|power',today:'shed|day'},
    ]};
    const panel={id:'panel',name:'Meterkast',count:1,pages:[
      {id:'energy',name:'Energie',enabled:true,screen:null,modules:[],templateId:template.id},
    ]};
    const state={version:1,screens:[],modules:[],pageTemplates:[template],panels:[panel]};
    assert.equal(Model.check(state),'');
    const {wire,values}=await compileDesign(state,panel.id,{
      info:{firmware:'0.3.193',connectors:[{id:0,type:2},{id:1,type:1}]},
    });
    const overview=Model.energyElements(template,key=>key);
    assert.deepEqual(overview.filter(element=>element.type==='text').map(element=>element.text),
      ['Energie']);
    const power=values.filter(row=>Model.solarSpec(row.source)?.kind==='power');
    assert.equal(power.length,1);
    const today=values.filter(row=>Model.solarSpec(row.source)?.kind==='today');
    assert.equal(today.length,3);
    const data={'home|power':{value:1.25,units:'kW'},'shed|power':{value:330,units:'W'},
      'home|day':{value:2500,units:'Wh'},'shed|day':{value:1.2,units:'kWh'}};
    const format=binding=>Display.value({type:'value',valueFormat:binding.item.valueFormat},
      Model.solarReading(binding.source,id=>data[id]),{langCode:'nl'});
    assert.equal(format(power[0]),'1.580 W');
    assert.deepEqual(today.map(format),['3,70 kWh','2,50 kWh','1,20 kWh']);
    delete data['shed|power'];
    assert.equal(format(power[0]),'—');
    const alternate=new Set();
    let routes;
    for(let at=1;at+7<wire.length;at+=7+wire.readUInt32LE(at+3)){
      const length=wire.readUInt32LE(at+3);
      if(wire[at]===12)alternate.add(wire[at+2]);
      if(wire[at]===13)routes=wire.subarray(at+7,at+7+length);
    }
    assert.equal(routes.length,32);
    const open=routes[8],back=routes[12];
    assert(open!==back&&alternate.has(open)&&alternate.has(back));
    state.palette=[{id:'energy-bg',name:'Custom background',color:'#123456'}];
    template.appearance={
      backgroundId:'energy-bg',text:'#234567',card:'#345678',gridImport:'#456789',solar:'#56789A',
      gridImportIcon:'bolt',solarIcon:'sun',todayIcon:'up',backIcon:'down',
    };
    assert.equal(Model.check(state),'');
    const look=Model.templateStyle(template,state);
    const styledOverview=Model.energyElements(template,key=>key,'overview',look);
    const styledDetail=Model.energyElements(template,key=>key,'solar',look);
    assert.deepEqual(styledOverview.filter(e=>e.type==='icon').map(e=>e.icon),['sun','home']);
    assert(styledOverview.filter(e=>e.type==='rectangle').every(e=>e.color==='#345678'));
    assert(styledOverview.filter(e=>e.type==='text').every(e=>e.color==='#234567'));
    assert.equal(styledOverview.find(e=>e.type==='value').color,'#234567');
    assert.deepEqual(styledDetail.filter(e=>e.type==='icon').map(e=>e.icon),['sun','sun','up','sun','sun']);
    const buttons=Model.energyKeys(panel,panel.pages[0],look);
    assert.deepEqual(buttons.map(button=>[button.icon,button.color]),[['sun','#56789A'],['down','#FFC38D']]);
    const styled=await compileDesign(state,panel.id,{
      info:{firmware:'0.3.193',connectors:[{id:0,type:2},{id:1,type:1}]},
    });
    const backgrounds=[];
    let buttonColors;
    for(let at=1;at+7<styled.wire.length;at+=7+styled.wire.readUInt32LE(at+3)){
      const type=styled.wire[at],length=styled.wire.readUInt32LE(at+3),start=at+7;
      if(type===2||type===12)backgrounds.push(styled.wire.subarray(start+2,start+5).toString('hex'));
      if(type===3)buttonColors=styled.wire.subarray(start,start+length);
    }
    assert.deepEqual(backgrounds,['123456','123456','123456']);
    const {iconY,iconHeight,iconSize}=Model.mediaControlLayout;
    const face=icon=>Buffer.from([5,1,2,4,iconY,152,iconHeight,iconSize,...Buffer.from(icon,'hex')]);
    assert.equal(buttonColors[2],5); // Icon-only free view on the first button.
    assert(buttonColors.includes(face('56789a')));
    assert(buttonColors.includes(face('ffc38d')));
  });
}

for (const root of ['..', '../../standalone-studio/vendor/studio']) {
  test(`Energy Management shows only combined battery totals in ${root}`, async () => {
    const Model=require(root+'/settings/device-pages');
    const Display=require(root+'/settings/display-model');
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const template={id:'energy',name:'Energiebeheer',kind:'energy',gridSource:Model.gridPowerSource,
      solar:[{name:'Huis',power:'solar|w'}],battery:{mode:'auto'}};
    const page={id:'energy',name:'Energie',enabled:true,screen:null,modules:[],templateId:template.id};
    const panel={id:'panel',name:'Meterkast',count:0,pages:[page]};
    const state={version:1,screens:[],modules:[],pageTemplates:[template],panels:[panel]};
    assert.equal(Model.check(state),'');
    const overview=Model.energyElements(template,key=>key);
    const detail=Model.energyElements(template,key=>key,'battery');
    assert.deepEqual(overview.filter(e=>e.type==='text').map(e=>e.text),
      ['Energie']);
    assert.deepEqual(detail.filter(e=>e.type==='text').map(e=>e.text),['Accu','Laden','Ontladen']);
    assert.deepEqual(detail.filter(e=>e.type==='value').map(e=>e.source),Object.values(Model.batterySources));
    const data={
      'solar|w':{value:4.2,units:'kW'},
      [Model.gridPowerSource]:{value:-1000,units:'W'},
      [Model.batterySources.charge]:{value:1400,units:'W'},
      [Model.batterySources.discharge]:{value:0,units:'W'},
    };
    const flows=overview.filter(e=>e.energyArrow);
    const directions=()=>flows.map(({source})=>Model.derivedReading(source,key=>data[key]).value);
    const flowValues=()=>overview.filter(e=>e.type==='value').map(e=>
      Display.value(e,Model.derivedReading(e.source,key=>data[key]),{langCode:'nl'}));
    assert.deepEqual(directions(),['in','out','out']);
    assert.deepEqual(flowValues(),['4,2 kW','1,4 kW','1,0 kW','1,8 kW']);
    const [solarArrow]=flows;
    const solarArrowChoice=()=>solarArrow.options.find(choice=>choice.value===directions()[0])??solarArrow.fallback;
    assert.match(solarArrowChoice().svg,/#8EE9BB/);
    const solarPower=overview.find(e=>e.type==='value');
    const backdrop=overview.find(e=>e.type==='image'&&e.svg.includes('rx="9"'));
    const houseTop=Number(backdrop.svg.match(/<rect x="118" y="(\d+)"/)[1]);
    assert(solarPower.y*2.4+solarPower.boxHeight<=Math.round(solarArrow.y*2.4));
    assert(Math.round(solarArrow.y*2.4)+solarArrow.boxHeight<=houseTop);
    for(const edge of flows.slice(1)){
      assert.match(edge.options.find(choice=>choice.value==='in').svg,/#FFB389/);
      assert.match(edge.options.find(choice=>choice.value==='out').svg,/#8EE9BB/);
    }
    data['solar|w'].value=0;
    data[Model.gridPowerSource].value=500;
    data[Model.batterySources.charge].value=0;
    data[Model.batterySources.discharge].value=1000;
    assert.deepEqual(directions(),['idle','in','in']);
    assert.equal(solarArrowChoice().hidden,true);
    const rails=[...backdrop.svg.matchAll(/<path d="([^"]+)"[^>]*stroke="#7D8C93"/g)];
    assert.equal(rails.length,3);
    assert.deepEqual(rails.map(([,path])=>(path.match(/ L/g)||[]).length),[2,2,0]);
    assert.deepEqual(flows.map(arrow=>arrow.options.length),[1,2,2]);
    assert.deepEqual(flowValues(),['0 W','1,0 kW','500 W','1,5 kW']);
    delete data[Model.batterySources.discharge];
    assert.deepEqual(flowValues(),['0 W','—','500 W','—']);
    assert.deepEqual(directions(),['idle',null,'in']);
    const level=detail.find(e=>e.valueFormat==='battery-percent');
    const fill=detail.find(e=>e.meter?.style==='level-fill');
    assert.equal(fill.source,level.source);
    assert.deepEqual(fill.colorScale.stops.map(({value})=>value),[10,25,40]);
    assert.equal(Model.templateStyle(template).batteryHigh,'#8EE9BB');
    assert.equal(Display.value(detail.find(e=>e.batteryFlowRole==='charge'),{value:1240,units:'W'},{langCode:'nl'}),'1,24 kW');
    const batteryArrows=detail.filter(e=>e.energyArrow);
    assert.equal(batteryArrows.length,2);
    assert.match(batteryArrows[0].options[0].svg,/#8EE9BB/);
    assert.match(batteryArrows[1].options[0].svg,/#FFB389/);
    assert(batteryArrows.every(arrow=>/#536873/.test(arrow.fallback.svg)));
    assert.equal(detail.filter(e=>e.type==='mediaMap'&&e.options?.some(choice=>choice.mode==='text')).length,0);
    const arrowStates=()=>batteryArrows.map(arrow=>Model.derivedReading(arrow.source,key=>data[key]).value);
    assert.deepEqual(arrowStates(),['idle',null]);
    data[Model.batterySources.discharge]={value:2000,units:'W'};
    assert.deepEqual(arrowStates(),['idle','in']);
    data[Model.batterySources.charge].value=2500;
    assert.deepEqual(arrowStates(),['in','in']);
    data[Model.batterySources.discharge].value=0;
    assert.deepEqual(arrowStates(),['in','idle']);
    template.appearance={batteryLowAt:5,batteryMiddleAt:30,batteryHigh:'#9AE675'};
    assert.equal(Model.check(state),'');
    assert.deepEqual(Model.energyElements(template,key=>key,'battery').find(e=>e.meter).colorScale.stops[2],{value:40,color:'#9AE675'});
    template.appearance.batteryHighAt=25;
    assert.match(Model.check(state),/oplopende accupercentages/);
    delete template.appearance.batteryHighAt;
    assert.equal(Display.value(level,{value:68.6,units:'%'},{langCode:'nl'}),'69%');
    assert.equal(Display.value(level,{value:101,units:'%'},{langCode:'nl'}),'—');

    panel.pages.push({id:'other',name:'Other',enabled:true,screen:null,modules:[]});
    page.navigation={'1':{page:'other',gesture:'click'}};
    const detailViews=Model.energyDetailViews(template);
    assert.deepEqual(Model.energyKeys(panel,page,Model.templateStyle(template),detailViews).map(({button,gesture,view})=>
      [button,gesture,view]),[[2,'click','solar'],[2,'double','battery'],[2,'longpress','overview']]);
    const {wire,values}=await compileDesign(state,panel.id,{info:{firmware:'0.3.193',connectors:[{id:0,type:2}]}});
    assert(values.some(binding=>binding.source===level.source&&binding.item.valueFormat==='battery-percent'));
    const alternates=new Set();
    let routes;
    for(let at=1;at+7<wire.length;at+=7+wire.readUInt32LE(at+3)){
      const type=wire[at],length=wire.readUInt32LE(at+3);
      if(type===12)alternates.add(wire[at+2]);
      if(type===13&&wire[at+1]===1)routes=wire.subarray(at+7,at+7+length);
    }
    assert.deepEqual(new Set([routes[4],routes[5],routes[7]]),alternates);
    assert.equal(alternates.size,3);
    const modern=await compileDesign(state,panel.id,{info:{firmware:'0.3.'+Model.BATTERY_FLOW_BUILD,connectors:[{id:0,type:2}]}});
    const fillBinding=modern.values.filter(binding=>binding.source===level.source&&binding.item?.valueFormat==='battery-percent');
    assert.equal(fillBinding.length,1);
    assert(modern.wire.includes(Buffer.of(0x87,111,0,131,0,98,0,36,0,10,0)));
    assert(!wire.includes(Buffer.of(0x87,111,0,131,0,98,0,36,0,10,0)));

    template.battery={mode:'manual',power:'inverter|power',reverse:true};
    assert.equal(Model.check(state),'');
    const manual=()=>Model.energyElements(template,key=>key,'battery').filter(e=>e.type==='value');
    assert.deepEqual(manual().map(e=>[e.source,e.valueFormat]),[
      ['inverter|power','battery-negative'],['inverter|power','battery-positive'],
    ]);
    template.battery.dischargePower='inverter|out';
    assert.deepEqual(manual().map(e=>[e.source,e.valueFormat]),[
      ['inverter|power','battery-positive'],['inverter|out','battery-positive'],
    ]);
    delete template.battery;
    assert.deepEqual(Model.energyDetailViews(template),['solar']);
    assert.equal(Model.energyElements(template,key=>key).some(e=>e.text==='Accu laden'),false);
  });
}

test('Homey Energy selects only reported batteries and meters and updates from events', async()=>{
  const Energy=require('../lib/StudioHomeyEnergy');
  const cap=(value,units)=>({value,units});
  const registered=(power,level,capacity)=>({energyObj:{homeBattery:true},
    capabilitiesObj:{measure_power:cap(power),measure_battery:cap(level),measure_battery_capacity:cap(capacity,'kWh')}});
  const devices={a:registered(1200,68,5),b:registered(-800,42,10),
    meter:{energyObj:{W:880},capabilitiesObj:{measure_power:cap(880)}},ordinary:{capabilitiesObj:{measure_power:cap(2600)}}};
  const items=[{id:'a',isHomeBattery:true},{id:'b',isHomeBattery:true},{id:'meter',type:'cumulative',values:{W:845}}];
  let reports=0,events;
  const direct=[],capabilities=new Map();
  const api={
    energy:{async getLiveReport(){reports++;return {items,totalCumulative:{W:845}};}},
    async subscribeDeviceEvents(_uri,handlers){events=handlers;return {unsubscribe(){}};},
    devices:{
      async getDevice({id}){direct.push(id);return devices[id];},
      observeLiveCapability(id,key,_value,listener){
        const name=id+'|'+key;
        capabilities.set(name,listener);
        return {destroy(){capabilities.delete(name);}};
      },
    },
  };
  const energy=new Energy(api,error=>{throw error;});
  let grid,reading;
  energy.subscribe((g,b)=>{grid=g.value;reading=b.map(value=>value.value);});
  await energy.selection.start();
  assert.equal(reports,1);
  assert.deepEqual(direct,['meter','a','b']);
  assert.deepEqual(reading,[1200,800,(68*5+42*10)/15]);
  capabilities.get('meter|measure_power')(1030);
  capabilities.get('b|measure_power')(-500);
  assert.equal(grid,1030);
  assert.deepEqual(reading.slice(0,2),[1200,500]);
  events.onEvent('device.delete','b');
  await energy.selection.work;
  assert.deepEqual(reading,[1200,0,68]);
  assert.equal(capabilities.has('b|measure_power'),false);
  assert.equal(reports,1);
  assert.deepEqual(direct,['meter','a','b']);
  energy.close();
  assert.equal(capabilities.size,0);
});

test('Energy price charts scale each day independently with two labelled gridlines', async () => {
  const EnergyPrices = require('../lib/StudioEnergyPrices');
  const Chart = require('../settings/rain-chart');
  const report = (day, maximum, minimum) => ({
    interval:15,priceUnit:'EUR',measureUnit:'kWh',
    periodStart:`2026-11-${day}T00:00:00Z`,periodEnd:day===29?'2026-11-30T00:00:00Z':'2026-12-01T00:00:00Z',
    pricesPerInterval:[
      {periodStart:`2026-11-${day}T00:00:00Z`,value:maximum},
      {periodStart:`2026-11-${day}T00:15:00Z`,value:minimum},
    ],
  });
  const read = async (today, tomorrow) => {
    const priceSource = new EnergyPrices(date => date.endsWith('29') ? report(29,...today) :
      tomorrow ? report(30,...tomorrow) : null);
    const result = await priceSource.capabilities({timeZone:'UTC',langCode:'nl'}, Date.parse('2026-11-29T12:00:00Z'));
    const data = Object.fromEntries(result.map(({id,value}) => [id,value]));
    return ['today','tomorrow'].map(day=>({
      axis:['low','tick1','tick2','high'].map(field=>data[day+'_'+field]),
      bars:data[day+'_bars'],
    }));
  };
  const [unpublishedToday,unpublishedTomorrow]=await read([.21,.04],null);
  const [today,tomorrow]=await read([.21,.04],[8,4]);
  assert.deepEqual(unpublishedTomorrow,{axis:[null,null,null,null],bars:null});
  assert.deepEqual(today,unpublishedToday);
  assert.deepEqual(today.axis,['-1','8','17','26']);
  assert.deepEqual(tomorrow.axis,['395','531.7','668.3','805']);
  const todayChart=Chart.dayBars(today.bars);
  const tomorrowChart=Chart.dayBars(tomorrow.bars);
  assert.equal(todayChart.zero,2);
  assert.equal(tomorrowChart.zero,0);
  assert.deepEqual(todayChart.bars.slice(0,3),[51,12,-1]);
  assert.deepEqual(tomorrowChart.bars.slice(0,3),[62,1,-1]);

  const [negative]=await read([-.09,-.2],[8,4]);
  assert.deepEqual(negative.axis,['-25','-18','-11','-4']);
  assert.equal(Chart.dayBars(negative.bars).zero,63);

  for (const root of ['..','../../standalone-studio/vendor/studio']) {
    const DevicePages = require(root+'/settings/device-pages');
    const Display = require(root+'/settings/display-model');
    const objects = DevicePages.energyElements({kind:'energy'}, key=>key, 'today',undefined,undefined,undefined,undefined,229);
    const chart = objects.findIndex(item=>item.chartStyle==='day-bars');
    const lines = objects.slice(chart+1).filter(item=>item.type==='image').map(Display.mainBox);
    assert.deepEqual(lines.map(({x,y,width,height})=>[x,y,width,height]),[[46,107,260,2],[46,140,260,2]]);
    assert(objects.some(item=>item.source==='studio-energy-prices|today_tick1'));
    assert(objects.some(item=>item.source==='studio-energy-prices|today_tick2'));
  }
});

test('Energy chart keeps the current quarter price until the next quarter and moves the marker each minute', async () => {
  const EnergyPrices=require('../lib/StudioEnergyPrices');
  const start=Date.parse('2026-10-25T00:00:00+02:00');
  const service=new EnergyPrices(date=>date!=='2026-10-25'?null:{
    interval:15,priceUnit:'EUR',measureUnit:'kWh',
    periodStart:new Date(start).toISOString(),
    periodEnd:new Date(start+25*3600000).toISOString(),
    pricesPerInterval:[12,13,16].map((slot,index)=>({
      periodStart:new Date(start+slot*900000).toISOString(),value:[.124,.35,-.21][index],
    })),
  });
  const fields=['today_position','today_current','tomorrow_position','tomorrow_current'];
  const sources=fields.map(field=>'studio-energy-prices|'+field+'@1.2');
  const values=async minute=>{
    const data=await service.readSources(sources,{timeZone:'Europe/Amsterdam',langCode:'nl'},start+minute*60000);
    return sources.map(source=>data.get(source)?.value);
  };
  assert.deepEqual(await values(192),['128','02:12 · 13,6 ct/kWh',undefined,undefined]);
  assert.deepEqual(await values(194),['129','02:14 · 13,6 ct/kWh',undefined,undefined]);
  assert.deepEqual(await values(195),['130','02:15 · 36,2 ct/kWh',undefined,undefined]);
  assert.deepEqual(await values(210),['140','02:30 · —',undefined,undefined]);
  assert.deepEqual(await values(240),['160','03:00 · -19,8 ct/kWh',undefined,undefined]);
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const pages=require(root+'/settings/device-pages');
    const chart=require(root+'/settings/rain-chart');
    const elements=(view,firmware)=>pages.energyElements({id:'energy',kind:'energy'},key=>key,view,
      undefined,undefined,undefined,undefined,firmware,undefined,true);
    const marker=entry=>entry.chartStyle==='day-marker';
    const today=elements('today',230);
    assert.equal(today.filter(marker).length,1);
    assert.equal(today.find(marker).source,'studio-energy-prices|today_position@template:energy');
    assert(today.some(entry=>entry.source==='studio-energy-prices|today_current@template:energy'));
    assert(today.findIndex(marker)>today.findLastIndex(entry=>entry.type==='image'));
    assert(!elements('tomorrow',230).some(marker));
    assert(!elements('today',229).some(marker));
    assert.match(chart.dayMarkerSvg('500',260),/x="130"/);
    assert.equal(chart.dayMarkerSvg('—',260),'');
  }
});

test('Energy template accepts fractional cents and updates the graph title and scale when charges change', async () => {
  for (const root of ['..','../../standalone-studio/vendor/studio']) {
    const DevicePages = require(root+'/settings/device-pages');
    const {validateState} = require(root+'/lib/StudioCompiler');
    const supplier = DevicePages.parseEnergyPriceAmount('0');
    const tax = DevicePages.parseEnergyPriceAmount(' 13,426 ');
    assert.equal(tax,13.426);
    assert.equal(DevicePages.parseEnergyPriceAmount('13.426'),tax);
    assert.equal(DevicePages.parseEnergyPriceAmount(' '),undefined);
    assert(Number.isNaN(DevicePages.parseEnergyPriceAmount('13,42.6')));
    const getGraph = charges => DevicePages.energyElements({kind:'energy', ...charges}, key=>key, 'today');
    assert.equal(getGraph({})[0].text,'Marktprijs excl. btw · ct/kWh');
    for (const charges of [{energyTaxCtPerKwh:tax},{supplierSurchargeCtPerKwh:supplier}])
      assert.equal(getGraph(charges)[0].text,'Consumentenprijs incl. btw · ct/kWh');
    const template={id:'energy',name:'Energie',kind:'energy',gridSource:DevicePages.gridPowerSource,
      supplierSurchargeCtPerKwh:supplier,energyTaxCtPerKwh:tax};
    const stored=validateState({version:1,screens:[],modules:[],pageTemplates:[template],panels:[]}).pageTemplates[0];
    const graph=getGraph(stored);
    assert.equal(graph[0].text,'Consumentenprijs incl. btw · ct/kWh');
    assert.equal(graph.find(item=>item.chartStyle==='day-bars').source,'studio-energy-prices|today_bars@13.426~1.21');
    const live=DevicePages.energyElements(stored,key=>key,'today',undefined,undefined,undefined,undefined,Infinity,undefined,true);
    assert.equal(live[0].source,'studio-energy-prices|today_title@template:energy');
    assert.equal(live.find(item=>item.chartStyle==='day-bars').source,'studio-energy-prices|today_bars@template:energy');
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const panel={id:'panel',name:'Panel',count:0,pages:[
      {id:'energy',name:'Energie',enabled:true,screen:null,modules:[],templateId:stored.id},
    ]};
    const hardware={info:{firmware:'0.3.206',connectors:[{id:0,type:2}]}};
    const compile=(charges,target=hardware)=>compileDesign({version:1,screens:[],modules:[],pageTemplates:[{...stored,...charges}],
      panels:[panel]},panel.id,target,[],undefined,{langCode:'nl'});
    const before=await compile({energyTaxCtPerKwh:undefined,supplierSurchargeCtPerKwh:undefined});
    const after=await compile({energyTaxCtPerKwh:11.08,supplierSurchargeCtPerKwh:2});
    assert.deepEqual(before.wire,after.wire);
    assert(after.values.some(binding=>binding.source==='studio-energy-prices|today_title@template:energy'));
    const position='studio-energy-prices|today_position@template:energy';
    assert(!after.values.some(binding=>binding.source===position));
    const withMarker=await compile({}, {info:{...hardware.info,firmware:'0.3.230'}});
    assert(withMarker.values.some(binding=>binding.source===position&&binding.raw));
    assert(withMarker.values.some(binding=>binding.source==='studio-energy-prices|today_current@template:energy'));
  }

  const EnergyPrices = require('../lib/StudioEnergyPrices');
  let requests=0;
  const service=new EnergyPrices(date=>{
    requests++;
    if(date!=='2026-11-29')return null;
    return {interval:15,priceUnit:'EUR',measureUnit:'kWh',periodStart:'2026-11-29T00:00:00Z',
      periodEnd:'2026-11-30T00:00:00Z',pricesPerInterval:[{periodStart:'2026-11-29T00:00:00Z',value:.145}]};
  });
  const base='studio-energy-prices|';
  const sources=['today_high','today_high@13.426','today_bars','today_bars@13.426','tomorrow_bars@13.426']
   .map(identifier=>base+identifier);
  const data=await service.readSources(sources,{timeZone:'UTC',langCode:'nl'},Date.parse('2026-11-29T12:00:00Z'));
  assert.equal(data.get(base+'today_high').value,'19.5');
  assert.equal(data.get(base+'today_high@13.426').value,'32.9');
  assert.equal(data.get(base+'today_bars').value,data.get(base+'today_bars@13.426').value);
  assert.equal(data.get(base+'tomorrow_bars@13.426').value,null);
  const liveSources=['today_title','today_high','today_bars','today_current'].map(key=>base+key+'@template:energy');
  const now=Date.parse('2026-11-29T00:00:00Z'),settings={timeZone:'UTC',langCode:'nl'};
  let template={};
  const live=()=>service.readSources(liveSources,settings,now,()=>template);
  const market=await live();
  template={energyTaxCtPerKwh:11.08,supplierSurchargeCtPerKwh:2};
  const consumer=await live();
  assert.equal(market.get(liveSources[0]).value,'Marktprijs excl. btw · ct/kWh');
  assert.equal(consumer.get(liveSources[0]).value,'Consumentenprijs incl. btw · ct/kWh');
  assert.equal(consumer.get(liveSources[1]).value,'35.6');
  assert.equal(consumer.get(liveSources[3]).value,'00:00 · 30,6 ct/kWh');
  template={energyTaxCtPerKwh:9.161,energyTaxExcludesVat:true,supplierSurchargeCtPerKwh:2,energyVatPercent:21};
  const netTax=await live();
  assert.equal(netTax.get(liveSources[3]).value,consumer.get(liveSources[3]).value);
  const offset=2+9.161*1.21;
  const previewSource=base+'today_current@'+offset+'~1.21';
  const preview=await service.readSources([previewSource],settings,now);
  assert.equal(preview.get(previewSource).value,netTax.get(liveSources[3]).value);
  template={energyTaxCtPerKwh:9.161,energyTaxExcludesVat:true,supplierSurchargeCtPerKwh:2,energyVatPercent:20};
  assert.equal((await live()).get(liveSources[3]).value,'00:00 · 30,4 ct/kWh');
  template={energyVatPercent:0};
  assert.equal((await live()).get(liveSources[0]).value,consumer.get(liveSources[0]).value);
  assert.equal(market.get(liveSources[2]).value,consumer.get(liveSources[2]).value);
  assert.equal(requests,2);
});
