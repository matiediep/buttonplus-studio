'use strict';
const DesignStorage=require('../lib/StudioAppliedDesigns');
const storedDraft=store=>DesignStorage.draft({get:key=>store[key]});
const storedApplied=(store,id)=>DesignStorage.get({get:key=>store[key]})[id];
const test=require('node:test');const assert=require('node:assert/strict');
test('sun uses Tiny-compatible filled outlines with a centred hollow ring and eight equal rays',()=>{
  const I=require('../settings/icon-library'),icon=I.get('sun');
  assert.equal(icon.solid,true);
  assert(!/[^MLZ\d.\s-]/.test(icon.path));
  const shapes=icon.path.split(' Z').filter(s=>s.trim()).map(s=>
    [...s.matchAll(/[ML] ([-\d.]+) ([-\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]));
  assert.equal(shapes.length,10);
  const area=points=>points.reduce((sum,[x,y],i)=>{
    const [nextX,nextY]=points[(i+1)%points.length];return sum+x*nextY-nextX*y;
  },0)/2;
  assert(area(shapes[0])>0);assert(area(shapes[1])<0);
  for(const points of shapes.slice(0,2)){
    const mean=points.reduce(([x,y],[px,py])=>[x+px/points.length,y+py/points.length],[0,0]);
    assert(Math.abs(mean[0]-12)<1e-10&&Math.abs(mean[1]-12)<1e-10);
  }
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4,cos=Math.cos(angle),sin=Math.sin(angle);
    const local=shapes[i+2].map(([x,y])=>[(x-12)*cos+(y-12)*sin,-(x-12)*sin+(y-12)*cos]);
    local.forEach(([x,y],j)=>{
      assert(Math.abs(x-(shapes[2][j][0]-12))<0.08);
      assert(Math.abs(y-(shapes[2][j][1]-12))<0.08);
    });
    assert(Math.min(...local.map(([x])=>x))>7.9);
  }
  assert.notEqual(I.get('brightness-up').path,icon.path);
  for(const size of [48,96,320]){
    const svg=I.svg('sun','#ffd35f',size);
    assert(svg.includes('fill="#ffd35f" stroke="none"'));
    assert(Buffer.byteLength(svg)<2048);
  }
});
const {compile,validateState}=require('../lib/StudioCompiler');
const Studio=require('../lib/Studio');
const fixture=()=>({version:1,screens:[{id:'weather',name:'Weer',elements:[{type:'text',text:'Buiten',x:4,y:5,size:22},{type:'value',source:'station|measure_temperature',unit:'°C',x:4,y:25,size:35}]}],modules:[{id:'lights',name:'Licht',top:'KEUKEN',left:'Spotjes',right:'Volgende',actions:['toggle|lights|onoff','next']}],panels:[{id:'a',name:'Keuken',count:1,pages:[{id:'a1',name:'Weer',screen:'weather',modules:['lights'],enabled:true},{id:'a2',name:'Verborgen',screen:'weather',modules:[],enabled:false},{id:'a3',name:'Tweede',screen:'weather',modules:[],enabled:true}]},{id:'b',name:'Kantoor',count:0,pages:[{id:'b1',name:'Kantoor',screen:'weather',modules:[],enabled:true}]}]});
test('Studio accepts a background library above the old limit and rejects workspaces above 4 MiB',()=>{
  const state=fixture();
  const data=Buffer.alloc(320*240*2).toString('base64');
  const assets=Array.from({length:21},(_,i)=>({id:`bg-${i}`,name:`Achtergrond ${i+1}`,target:'main',format:'rgb565',data}));
  state.backgroundAssets=assets.slice(0,3);
  assert(JSON.stringify(state).length>600000);
  const desktop=require('../../standalone-studio/vendor/studio/lib/StudioCompiler');
  for(const validate of [validateState,desktop.validateState]){
    assert.equal(validate(state).backgroundAssets.length,3);
    assert.throws(()=>validate({...state,backgroundAssets:assets}),/De configuratie is te groot/);
  }
});
test('native publication preserves the largest presets for static and live text',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const state=fixture();
  const [text,value]=state.screens[0].elements;
  text.fontSize=4;
  value.fontSize=5;
  value.source='station|status';
  const {wire}=await compileDesign(state,'b',{info:{connectors:[{id:0,type:2}]}});
  let main;
  for(let offset=1;offset<wire.length;){
    const length=wire.readUInt32LE(offset+3);
    if(wire[offset]===2 && wire[offset+1]===1) main=wire.subarray(offset+7,offset+7+length);
    offset+=7+length;
  }
  assert.ok(main);
  const firstObject=6;
  const secondObject=firstObject+16+Buffer.byteLength(text.text);
  assert.equal(main.readUInt16LE(firstObject+10),66);
  assert.equal(main.readUInt16LE(secondObject+10),100);
});
test('incident banner defaults to all on compatible panels and honors the saved urgent-only choice',async()=>{
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const {validateState}=require(root+'/lib/StudioDesignModel');
    const state=fixture();
    state.pageTemplates=[{id:'incident-list',name:'Storingen',kind:'incidents'}];
    const panel=state.panels[0];
    for(const category of ['homey:battery','homey:unavailable']){
      panel.pages.push({id:category,name:category,enabled:true,screen:null,modules:[],
        templateId:'incident-list',incidentCategories:[category]});
    }
    const compile=async firmware=>{
      const {wire}=await compileDesign(validateState(state),panel.id,
        {info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
      const formats=[];
      for(let offset=1;offset<wire.length;offset+=7+wire.readUInt32LE(offset+3)){
        if(wire[offset]===23)formats.push(wire[offset+7]);
      }
      return formats;
    };
    assert.deepEqual(await compile('0.3.294'),[0x83,0x83]);
    assert.deepEqual(await compile('0.3.293'),[3,3]);
    panel.incidentBannerMode='urgent';
    assert.deepEqual(await compile('0.3.294'),[3,3]);
    panel.incidentBannerMode='all';
    assert.deepEqual(await compile('0.3.294'),[0x83,0x83]);
    await assert.rejects(compile('0.3.293'),/rode balk.*0\.3\.294/);
    panel.incidentBannerMode='unsupported';
    await assert.rejects(compile('0.3.294'),/Kies welke meldingen/);
  }
});

test('color scales for displayed values use the same live binding on both screens',async()=>{
  const scaleModel=require('../settings/value-color-scale');
  const {compileDesign}=require('../lib/native/CompileDesign');
  const {encodeColorScale}=require('../lib/native/encode-color-scale.cjs');
  const stops=[
    {value:23,color:'#C2410C'},{value:5,color:'#0000FF'},
    {value:21,color:'#FDAA60'},{value:18,color:'#FFFF00'},
  ];
  const scale={stops};
  assert.equal(scaleModel.colorAt(scale,'21,0 °C'),'#fdaa60');
  assert.equal(scaleModel.colorAt(scale,'22 °C'),'#e07636');
  assert.equal(scaleModel.colorAt(scale,'−'),'');
  assert.equal(scaleModel.colorAt(scale,'-10 °C'),'#0000FF');
  assert.equal(scaleModel.colorAt(scale,'30 °C'),'#C2410C');
  const state=fixture();
  const source='station|measure_temperature';
  state.screens[0].elements[1].colorScale=scale;
  state.modules[0].actions[0]='none';
  state.modules[0].measurements=[{source,unit:'°C',decimals:1,colorScale:scale},null];
  const {wire,values}=await compileDesign(state,'a',{info:{connectors:[{id:0,type:2},{id:1,type:1}]}});
  const main=values.find(entry=>entry.item);
  const button=values.find(entry=>entry.measurement);
  for(const value of [main,button])assert.equal(value.source,source);
  const sections=new Map();
  for(let offset=1;offset<wire.length;){
    const length=wire.readUInt32LE(offset+3);
    if(wire[offset+1]===1)sections.set(wire[offset],wire.subarray(offset+7,offset+7+length));
    offset+=7+length;
  }
  const rgb=color=>Buffer.from(color.slice(1),'hex');
  assert(sections.get(2).includes(encodeColorScale({valueId:main.id,colorScale:scale},rgb)));
  assert(sections.get(3).includes(encodeColorScale({valueId:button.id,colorScale:scale},rgb)));
  assert.deepEqual(scaleModel.sorted(stops).map(stop=>stop.value),[5,18,21,23]);
  state.modules[0].measurements[0].colorScale={stops:[stops[0],stops[0]]};
  assert.throws(()=>validateState(state),/verschillende waarde/);
});

test('live color rules cover value and icon on the main screen and also the configured BAR label',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const {encodeColorScale}=require('../lib/native/encode-color-scale.cjs');
  const model=require('../settings/value-color-scale');
  const faces=require('../settings/button-faces');
  const colorScale={matches:[{value:'Laden',color:'#00A060'},{value:'Storing',color:'#FF0000'}]};
  assert.equal(model.colorAt(colorScale,'Laden'),'#00A060');
  assert.equal(model.colorAt(colorScale,'laden'),'');
  const state=fixture();
  const source='station|status';
  const decoration={source,colorScale,colorLabel:true,valueIcon:'bolt'};
  Object.assign(state.screens[0].elements[1],decoration,{label:'Laadpaal',unit:''});
  state.modules[0].actions[0]='none';
  state.modules[0].measurements=[{...decoration,topLabel:'Laadpaal',unit:'',decimals:1},null];
  assert.equal(faces.measureValue(state.modules[0].measurements[0],
    {type:'enum',values:[{id:'charging',title:'Laden'}]},'charging').text,'Laden');
  const {wire,values}=await compileDesign(state,'a',{info:{connectors:[{id:0,type:2},{id:1,type:1}]}});
  for(let offset=1;offset<wire.length;){
    const kind=wire[offset], length=wire.readUInt32LE(offset+3);
    if(wire[offset+1]===1 && (kind===2 || kind===3)) {
      const valueId=values.find(entry=>kind===2 ? entry.item : entry.measurement).id;
      const rule=encodeColorScale({valueId,colorScale},color=>Buffer.from(color.slice(1),'hex'));
      const section=wire.subarray(offset+7,offset+7+length);
      let count=0;
      for(let match=section.indexOf(rule);match!==-1;match=section.indexOf(rule,match+rule.length)) ++count;
      assert.equal(count,kind===2 ? 2 : 3);
      assert.equal(section.includes(Buffer.from('Laadpaal')),kind===3);
      assert.equal(rule[1],0x82);
    }
    offset+=7+length;
  }
});

test('button layouts can place extra objects and a background on firmware 0.3.234', async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const {encodeButtons}=require('../lib/native/encode-views');
  const state=fixture();
  const module=state.modules[0];
  const object={type:'text',x:0,y:0,width:160,height:80,size:'auto',text:'Value',color:'#FFFFFF'};
  module.actions=['none','none'];
  module.buttonLayouts=[{type:5,size:'auto',objects:Array.from({length:7},()=>({...object}))},null];
  state.backgroundAssets=[{id:'sample',name:'Sample',target:'button',format:'svg',
    data:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80"/></svg>'}];
  module.backgroundIds=['sample',null];
  const info={connectors:[{id:0,type:2},{id:1,type:1}]};
  const compileOn=firmware=>compileDesign(state,'a',{info:{...info,firmware}});
  await assert.rejects(compileOn('0.3.233'),/0\.3\.234/);
  const {wire}=await compileOn('0.3.234');
  let found=false;
  for(let offset=1; offset<wire.length;){
    const length=wire.readUInt32LE(offset+3);
    if(wire[offset]===3){
      const page=wire.subarray(offset+7,offset+7+length);
      if(page[2]===5 && page[3]===8) found=true;
    }
    offset+=7+length;
  }
  assert(found,'The seven foreground objects and their background are encoded');
  assert.equal(encodeButtons(1,{3:{type:5,objects:Array.from({length:255},()=>object)}})[3],255);
  assert.throws(()=>encodeButtons(1,{3:{type:5,objects:Array.from({length:256},()=>object)}}),/255/);
});

test('both compilers emit matching local temperature and lux bindings for new firmware',async()=>{
  const state=fixture();
  const sources=['studio-system|panel_temperature','studio-system|panel_lux','studio-system|time'];
  state.screens[0].elements=sources.map((source,index)=>({
    type:'value',source,x:0,y:index*20,width:100,fontSize:2,color:'#FFFFFF',
  }));
  const time={langCode:'nl',timeZone:'Europe/Amsterdam',ntpServer:'clock.lan'};
  const hardware={temperatureOffset:-1.2,info:{firmware:'0.3.266',connectors:[{id:0,type:2},{id:1,type:1}]}};
  for(const path of ['../lib/native/CompileDesign','../../standalone-studio/vendor/studio/lib/native/CompileDesign']){
    const {compileDesign}=require(path);
    const old=await compileDesign(state,'a',{...hardware,info:{...hardware.info,firmware:'0.3.265'}},[],undefined,time);
    const placed=await compileDesign(state,'a',hardware,old.values,undefined,time);
    const rebuilt=await compileDesign(state,'a',hardware,placed.values,undefined,time);
    assert.deepEqual(rebuilt.values,placed.values);
    assert.deepEqual(old.values.map(row=>row.panelLocal),old.values.map(()=>undefined));
    const bindings=sources.map(source=>placed.values.find(row=>row.source===source));
    assert.deepEqual(bindings.map(row=>row.panelLocal),['sensor','sensor','clock']);
    assert.equal(bindings[0].panelTemperatureOffset,-1.2);
    assert.deepEqual(bindings.map(row=>row.id),sources.map(source=>old.values.find(row=>row.source===source).id));
    const payloads=new Map();
    for(let offset=1;offset<placed.wire.length;){
      const size=placed.wire.readUInt32LE(offset+3);
      payloads.set(placed.wire[offset],placed.wire.subarray(offset+7,offset+7+size));
      offset+=7+size;
    }
    const header=payloads.get(24);
    assert.equal(header.length,10);
    assert.deepEqual([...header.subarray(0,4)],[1,1,244,255]);
    assert.deepEqual([header.readUInt16LE(4),header[6],header.readUInt16LE(7),header[9]],
      [bindings[0].id,1,bindings[1].id,2]);
  }
});

test('free button shapes share one background layer and a value can have an icon', async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const state=fixture();
  const module=state.modules[0];
  const box={x:8,y:4,width:84,height:38,color:'#A0B1C2'};
  module.actions=['none','none'];
  module.buttonLayouts=[{type:5,size:'auto',objects:[
    {type:'rectangle',...box,radius:8},
    {type:'circle',...box,width:38},
    {type:'value',...box,size:'auto',source:'station|value',unit:'',showUnit:false,decimals:null,
      valueFormat:'grid-power',valueIcon:'sun',valueIconPosition:'after'},
  ]},null];
  const {wire,values}=await compileDesign(state,'a',{info:{firmware:'0.3.234',connectors:[{id:0,type:2},{id:1,type:1}]}});
  const records=[];
  for(let offset=1;offset<wire.length;){
    const length=wire.readUInt32LE(offset+3);
    records.push({kind:wire[offset],page:wire[offset+1],wire:wire.subarray(offset+7,offset+7+length)});
    offset+=7+length;
  }
  assert.equal(records.filter(record=>record.kind===4&&record.page===1).length,1);
  const views=records.find(record=>record.kind===3&&record.page===1).wire;
  assert.equal(views[2],5);
  assert.equal(views[3],3,'One background, one icon and one reading');
  assert.equal(views[4],3,'The shapes appear behind the foreground objects');
  const {measurement}=values.find(value=>value.source==='station|value');
  assert.equal(measurement.decimals,null);
  assert.equal(measurement.showUnit,false);
  assert.equal(measurement.valueFormat,'grid-power');
});

test('native placement compiles all five button layouts and a separate live value',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const design=fixture();
  const pages=design.panels[0].pages;
  const template=pages[0];
  design.modules=Array.from({length:6},(_,index)=>{
    const type=index+1;
    return {
      id:`m${type}`,name:`Knop ${type}`,left:'Licht',right:'Volgende',topLabels:['Kamer','Rechts'],
      actions:['none','next'],icons:['sun',null],
      ...(type<=5 ? {buttonLayouts:[{type,size:24,color:'#FFFFFF',labelColor:'#FFD35F',
        ...(type===5 ? {objects:[
          {type:'text',text:'A',x:0,y:0,width:80,height:80,size:28,color:'#FF0000'},
          {type:'icon',icon:'sun',x:80,y:0,width:80,height:80,size:'auto',color:'#FFFF00'},
          {type:'image',svg:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
            x:0,y:0,width:20,height:20,size:'auto',color:'#FFFFFF'},

        ]} : {})},null]} : {measurements:[{source:'station|measure_temperature',unit:'°C',decimals:1,
          size:38,textColor:'#00FF00'},null]}),
    };
  });
  design.panels[0].pages=design.modules.map((m,index)=>({...template,id:`p${index}`,modules:[m.id]}));
  const hardware={info:{connectors:[{id:0,type:2},{id:1,type:1}]}};
  const {wire,values,switches}=await compileDesign(design,'a',hardware);
  const buttonRecords=[];
  for(let offset=1;offset<wire.length;){
    const length=wire.readUInt32LE(offset+3);
    if(wire[offset]===3)buttonRecords.push(wire.subarray(offset+7,offset+7+length));
    offset+=7+length;
  }
  assert.deepEqual(buttonRecords.map(record=>record[2]),[1,2,3,4,5,5]);
  assert.ok(buttonRecords[2].includes(Buffer.from('Kamer')));
  assert.ok(!buttonRecords[0].includes(Buffer.from('Kamer')));
  assert.equal(buttonRecords[4][3],3);
  assert.equal(buttonRecords[5][3],2);
  assert.equal(buttonRecords[5][24],38);
  assert.equal(values.find(entry=>entry.measurement)?.source,'station|measure_temperature');
  assert.deepEqual(switches,[]);
  design.modules[4].buttonLayouts[0].objects[0].width=161;
  assert.throws(()=>validateState(design),/160 × 80/);
});

test('native placement uses already observed switch states without reading their devices',async()=>{
  const state=fixture();
  state.modules.push(
    {...state.modules[0],id:'off',actions:['toggle|lights|second','next']},
    {...state.modules[0],id:'unreachable',actions:['toggle|missing|onoff','next']},
  );
  const pages=state.panels[0].pages;
  pages[1]={...pages[1],enabled:true,modules:['off']};
  pages[2].modules=['lights'];
  pages.push({...pages[2],id:'a4',modules:['unreachable']});
  const settings=new Map();
  const reads=[];
  const device={
    nativeId:'a63fe4',getData:()=>({id:'a'}),bindings:{stop:async()=>{}},
    buttonValues:new Map([['left_1_1',false]]),stateOverrides:new Map([['left_1_1',false]]),
  };
  const steps=[];
  let initial,uploadToken,installedSize;
  const PanelClient=require('../lib/native/PanelClient');
  const native=new PanelClient({uploadBulk:async(_id,kind,[token,payload])=>{
    assert.equal(kind,'design');
    assert.deepEqual(reads,[]);
    steps.push('receipt');
    uploadToken=token;
    installedSize=payload.length;
    initial=[];
    for(let offset=1;offset<payload.length;){
      if(payload[offset]===3)initial.push(payload[offset+10]);
      offset+=7+payload.readUInt32LE(offset+3);
    }
    return {receiveMs:1};
  }});
  native.request=async(_id,route,token)=>{
    assert.equal(route,'core/design/commit');
    assert.deepEqual(token,uploadToken);
    assert.deepEqual(steps,['placement-before-upload','receipt','placement-after-upload']);
    assert.equal(settings.get('studioPendingPlacement').a.size,installedSize);
    steps.push('commit');
    return Buffer.concat([token,Buffer.of(0)]);
  };
  native.readDesign=async()=>{
    const result=Buffer.alloc(8);
    uploadToken.copy(result);
    result.writeUInt32LE(installedSize,4);
    return result;
  };
  const studio=new Studio({
    homey:{settings,clock:{getTimezone:()=> 'Europe/Amsterdam'}},
    api:{devices:{getObservedCapability:(id,capability)=>id==='lights'&&capability==='onoff'?{value:true}:undefined}},
    getHomeyDeviceById:async id=>{
      reads.push(id);
      if(id==='missing')throw new Error('Unavailable');
      return {capabilitiesObj:{onoff:{value:true},second:{value:false}}};
    },
    runtime:{native,placementMemoryCheckpoint:async(id,phase)=>{
      assert.equal(id,'a');
      await new Promise(resolve=>setImmediate(resolve));
      steps.push(phase);
    }},
  });
  studio.readConfirmed=async()=>({info:{connectors:[{id:0,type:2},{id:1,type:1}]}});
  studio.status=()=>({});
  studio.log=()=>{};
  studio.resumeNativeBindings=()=>{};
  await studio.deployNative(device,{state});
  assert.deepEqual(initial,[1,0,1,0]);
  assert.equal(steps.at(-1),'commit');
  assert.equal(settings.get('studioPendingPlacement').a,undefined);
  assert.equal(device.stateOverrides.has('left_1_1'),false);
  assert.equal(device.buttonValues.has('left_1_1'),false);
});
test('compiler targets selected panel, skips disabled pages, synchronizes display and buttons',()=>{let s=fixture(),c=compile(s,'a',{});assert.equal(c.pageCount,2);assert.deepEqual([...new Set(c.display.items.map(x=>x.page))],['1','2']);assert.equal(c.buttons[0].length,3);assert.equal(c.buttons[0][1].leftDevice,'lights');assert.equal(c.buttons[0][1].leftCapability,'onoff');assert.equal(c.buttons[0][2].leftDevice,'none');assert.equal(c.display.items[1].device,'station');assert.equal(c.display.items[1].capability,'measure_temperature');assert.equal(s.panels[1].pages[0].name,'Kantoor')});
test('missing screens and modules are rejected before hardware writes',()=>{let s=fixture();s.panels[0].pages[0].screen='missing';assert.throws(()=>compile(s,'a',{}),/ontbrekend/);s=fixture();s.panels[0].pages[0].modules=['missing'];assert.throws(()=>validateState(s),/ontbreekt/)});
test('no active pages and unresolved live values are rejected',()=>{let s=fixture();s.panels[0].pages.forEach(p=>p.enabled=false);assert.throws(()=>compile(s,'a',{}),/minimaal/);s=fixture();s.screens[0].elements[1].source='';assert.throws(()=>validateState(s),/gegevensbron/)});
test('SVG supports standalone vectors and rejects active or remote content',()=>{let s=fixture();s.screens[0].elements=[{type:'image',x:5,y:5,svg:'<svg viewBox="0 0 10 10"><path d="M0 0h10"/></svg>'}];assert.equal(compile(s,'a',{}).display.items[0].device,'none');for(const svg of ['<svg><script/></svg>','<svg onload="x()"/>','<svg><image href="https://example.org/x"/></svg>']){s.screens[0].elements[0].svg=svg;assert.throws(()=>validateState(s),/SVG/)}});
function controller(){let store={studioApplied:{a:{active:true,verified:true,pageCount:2,native:{token:"aa"},state:fixture()}}},sent=[];let d={getData:()=>({id:'a'}),getSettings:()=>({connect0Type:3,connect1Type:1})};let app={homey:{settings:{get:k=>store[k],set:(k,v)=>store[k]=v},drivers:{getDriver:()=>({getDevices:()=>[d]})}},publishMQTTMessage:async(...args)=>sent.push(args),log:()=>{},api:{flow:{triggerFlow:async()=>sent.push('flow'),getFlowCardAction:async()=>{throw Object.assign(new Error('Kaart ontbreekt'),{statusCode:404});}}}};return {studio:new Studio(app),sent,d,store}}
test('unapplied changes never start handling physical buttons',async()=>{let{studio,sent,d,store}=controller();store.studioApplied.a.active=false;assert.equal(await studio.handleButton(d,{id:'a',idx:1,event:'click'}),false);assert.equal(sent.length,0)});
test('navigation waits for the single click when a separate hold action is assigned',async()=>{
 const {studio,d,store}=controller();
 const state=store.studioApplied.a.state;
 const buttons={actions:['previous','next'],longpressActions:['none','flow|evening']};
 state.screens[0].mainButtons=buttons;
 d.firmwareVersion='0.3.80';
 const executed=[];
 d.setPage=async direction=>executed.push(direction);
 studio.buttonActions.executeButtonAction=async action=>executed.push(action);
 const input=event=>studio.handleButton(d,{id:'a',page:1,idx:1,event,stillHeld:()=>false});
 await input('longpress');
 await input('repeat');
 await input('repeat');
 assert.deepEqual(executed,['flow|evening']);
 await input('click');
 assert.deepEqual(executed,['flow|evening','next']);
 state.modules[0].actions[1]='next';
 state.modules[0].longpressActions=['none','flow|evening'];
 require('../lib/StudioAppliedDesigns').invalidate(studio.homey.settings);
 const barEvent=event=>studio.handleButton(d,{id:'a',page:1,idx:3,event});
 await barEvent('longpress');
 await barEvent('repeat');
 await barEvent('click');
 assert.deepEqual(executed,['flow|evening','next','flow|evening','next']);
 const {compileDesign}=require('../lib/native/CompileDesign');
 const hardware={info:{connectors:[{id:0,type:2},{id:1,type:1}],firmware:'0.3.79'}};
 await assert.rejects(compileDesign(state,'a',hardware),/Voor lang indrukken.*0\.3\.80/);
 hardware.info.firmware='0.3.80';
 const {wire}=await compileDesign(state,'a',hardware);
 const keyFlags=index=>wire[8+5+4+index*7+6]&3;
 assert.equal(keyFlags(0),1,'left navigation stays local with no extra gesture');
 assert.equal(keyFlags(1),0,'right navigation waits for the single click event');
 assert.equal(keyFlags(3),0,'bar navigation also waits for the single click event');
 buttons.actions[1]='adjust|speaker|volume_set|15';
 assert.throws(()=>validateState(state),/losse langdrukactie/);
 const Faces=require('../settings/button-faces');
 Faces.setAction(buttons,1,'adjust|speaker|volume_set|15');
 delete buttons.actionTemplates; // The main-screen editor strips template fields before saving.
 assert.equal(Faces.action(buttons,1,'longpress'),'none');
 assert.doesNotThrow(()=>validateState(state));
});
test('numeric actions use separate click and hold amounts and skip busy or released repeats',async()=>{
  const {studio,d,store}=controller();
  const applied=store.studioApplied.a.state;
  applied.modules[0].actions[0]='adjust|speaker|volume_set|-20';
  applied.modules[0].holdSteps=[10,null];
  applied.screens[0].mainButtons={actions:['adjust|light|dim|20','none'],holdSteps:[5,null]};
  const writes=[];
  let held=true,finish;
  studio.buttonActions.runNumericButtonAction=async(action,stillHeld)=>{
    writes.push([action.value,stillHeld]);
    if (stillHeld) await new Promise(resolve=>{finish=resolve;});
  };
  const input=(event,idx=2)=>studio.handleButton(d,{id:'a',page:1,idx,event,stillHeld:()=>held});
  d.firmwareVersion='0.3.79';
  await input('longpress');
  assert.equal(writes.length,0);
  d.firmwareVersion='0.3.80';
  await input('click');
  await input('longpress');
  await input('repeat');
  assert.deepEqual(writes.map(([value])=>value),[-20,-10]);
  held=false;
  assert.equal(writes.at(-1)[1](),false);
  finish();
  await new Promise(resolve=>setImmediate(resolve));
  await input('repeat');
  assert.equal(writes.length,2);
  held=true;
  await input('longpress',0);
  assert.equal(writes.at(-1)[0],5);
  finish();
});
test('placing numeric hold steps requires the firmware that publishes repeats at the configured interval',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const state=fixture();
  const info={connectors:[{id:0,type:2},{id:1,type:1}],firmware:'0.3.79'};
  const module=state.modules[0];
  module.actions[0]='adjust|speaker|volume_set|20';
  await compileDesign(state,'a',{info});
  module.holdSteps=[10,null];
  await assert.rejects(compileDesign(state,'a',{info}),/0\.3\.80/);
  info.firmware='0.3.80';
  await compileDesign(state,'a',{info});
});
test('invalid deployment target releases the deployment lock',async()=>{let{studio}=controller();await assert.rejects(studio.deploy('unknown'),/niet gekoppeld/);assert.equal(studio.busy,false)});
test('restart may republish applied configurations; fresh and restored panels cannot upload automatically',()=>{
 const {studio,store}=controller();
 assert.equal(studio.canUpload('a'),true);
 assert.equal(studio.canUpload('b'),false);
 store.studioApplied.a.active=false;
 require('../lib/StudioAppliedDesigns').invalidate(studio.homey.settings);
 assert.equal(studio.canUpload('a'),false);
});

test('text has no line by default; underline is an explicit per-element choice',()=>{let s=fixture();let c=compile(s,'a',{});assert(c.display.items.every(i=>i.boxType==='1'));s.screens[0].elements[1].underline=true;c=compile(s,'a',{});assert.equal(c.display.items[1].boxType,'0');assert.equal(c.display.items[0].boxType,'1');s.screens[0].elements[1].underline='yes';assert.throws(()=>validateState(s),/onderlijn/)});
test('page-specific content never compiles as a global page-zero display item or falls back to page zero',()=>{const c=compile(fixture(),'a',{});assert(c.display.items.every(i=>+i.page>=1));assert.equal(c.buttons[0][1].leftBlankPageFallback,'none');assert.equal(c.buttons[0][2].rightBlankPageFallback,'none')});
test('font migration preserves the firmware preset instead of treating old arbitrary sizes as pixels',()=>{const D=require('../settings/display-model');assert.equal(D.normalize({size:39}).fontSize,2);assert.equal(D.normalize({size:18}).fontSize,1);assert.equal(D.normalize({fontSize:5,size:18}).fontSize,5);let s=fixture();s.screens[0].elements[1].fontSize=5;assert.equal(compile(s,'a',{}).display.items[1].fontSize,'5');s.screens[0].elements[0].fontSize=4;assert.equal(compile(s,'a',{}).display.items[0].fontSize,'4');s.screens[0].elements[0].fontSize=39;assert.throws(()=>validateState(s),/lettergrootte/)});
test('legacy main-screen labels are ignored while unit visibility and saved values are preserved',()=>{let s=fixture();let e=s.screens[0].elements[1];e.label='Buiten';e.showLabel=true;e.showUnit=false;e.rounding=null;e.width=32;const c=compile(s,'a',{}).display.items[1];assert.equal(c.label,'');assert.equal(c.unit,'');assert.equal(c.hideUnit,true);assert.equal(c.align,1);assert.equal(c.rounding,null);assert.equal(c.width,'32');assert.equal(e.label,'Buiten');assert.equal(e.unit,'°C')});
test('the shared preview model renders only stored contents, units separately and the configured rounding',()=>{const D=require('../settings/display-model');const e={type:'value',label:'Buiten',source:'station|temp',unit:'°C',rounding:2,showLabel:true};assert.equal(D.value(e,{value:9.265,type:'number'}),'9.27');assert.equal(D.unit(e),'°C');assert.equal(D.value({...e,rounding:null},{value:9.265}),'9.265');assert.equal(D.unit({...e,showUnit:false}),'');assert.equal(D.value({type:'text',text:'Keuken'},null),'Keuken');assert.equal(D.WIDTH/D.HEIGHT,4/3)});
test('legacy anchors convert to top-left positions with unchanged native pixel rectangles',async()=>{
  const D=require('../settings/display-model');
  const {compileDesign}=require('../lib/native/CompileDesign');
  const legacy={type:'text',text:'Buiten',align:6,x:-5,y:-8,width:30};
  const normalized=D.normalize(legacy);
  assert.deepEqual(D.position(legacy),{left:'65%',top:'82.9167%',width:'30%'});
  assert.deepEqual(D.normalize(normalized),normalized);
  const state=fixture();
  state.screens[0].elements=[legacy];
  const checked=validateState(state);
  assert.equal(checked.screens[0].elements[0].align,1);
  assert.equal(state.screens[0].elements[0].align,6);
  const compiled=compile(state,'b',{}).display.items[0];
  assert.deepEqual([compiled.align,compiled.xPos,compiled.yPos],[1,'65','82.9167']);
  const hardware={info:{connectors:[{id:0,type:2}]}};
  const {wire}=await compileDesign(state,'b',hardware);
  assert.deepEqual((await compileDesign(checked,'b',hardware)).wire,wire);
  for(let offset=1;offset<wire.length;){
    const length=wire.readUInt32LE(offset+3);
    if(wire[offset]===2 && wire[offset+1]===1){
      const firstObject=offset+7+6;
      assert.deepEqual([2,4,6,8].map(at=>wire.readUInt16LE(firstObject+at)),[208,199,96,22]);
    }
    offset+=7+length;
  }
  state.screens[0].elements[0].align=99;
  assert.throws(()=>validateState(state),/ankerpunt/);
});

test('screen drag stays at the right and bottom edges even when the pointer pulls past',()=>{
  const Display=require('../settings/display-model');
  const element={type:'text',x:25,y:50,width:25,fontSize:1};
  const viewport={width:320,height:240};
  const drag=Display.screenDrag(element,[]);
  const bottomMovement=120-Display.elementSize(element).height;
  const edge=drag(158,bottomMovement-2,viewport);
  assert.deepEqual(edge,{x:75,y:Number(((120+bottomMovement)*100/240).toFixed(4)),guideX:100,guideY:100});
  assert.deepEqual(drag(168,bottomMovement+8,viewport),edge);
  assert.deepEqual(drag(173,bottomMovement+13,viewport),edge);
  assert.deepEqual(drag(-500,-500,viewport),{x:0,y:0,guideX:0,guideY:0});
});

test('free button objects snap to the canvas centre, neighbouring bounds and the edges',()=>{
  const Display=require('../settings/display-model');
  const object={x:10,y:10,width:20,height:12};
  const neighbour={x:100,y:20,width:24,height:16};
  const viewport={width:320,height:160};
  const drag=Display.buttonLayoutGesture(object,[neighbour],false);

  assert.deepEqual(drag(120,48,viewport),{geometry:{x:70,y:34},guideX:50,guideY:50});
  const aligned={geometry:{x:100,y:20},guideX:62.5,guideY:25};
  assert.deepEqual(drag(180,20,viewport),aligned);
  assert.deepEqual(drag(188,28,viewport),aligned);
  assert.deepEqual(drag(600,480,viewport),{geometry:{x:140,y:68},guideX:100,guideY:100});
  assert.deepEqual(drag(-600,-480,viewport),{geometry:{x:0,y:0},guideX:0,guideY:0});
  assert.deepEqual(object,{x:10,y:10,width:20,height:12});
});

test('free button resizing snaps both moving edges and keeps the full object inside the screen',()=>{
  const Display=require('../settings/display-model');
  const object={x:10,y:10,width:20,height:12};
  const neighbour={x:100,y:30,width:24,height:16};
  const viewport={width:320,height:160};
  const resize=Display.buttonLayoutGesture(object,[neighbour],'se');

  assert.deepEqual(resize(138,46,viewport),{geometry:{x:10,y:10,width:90,height:36},guideX:62.5,guideY:57.5});
  assert.deepEqual(resize(650,380,viewport),{geometry:{x:10,y:10,width:150,height:70},guideX:100,guideY:100});
  assert.deepEqual(resize(-650,-380,viewport),{geometry:{x:10,y:10,width:1,height:1},guideX:null,guideY:null});
});

test('main display resizing snaps both moving edges and releases guides past the threshold',()=>{
  const Display=require('../settings/display-model');
  const element={type:'text',x:10,y:20,width:30};
  const neighbour={type:'text',x:60,y:40,width:25};
  const viewport={width:320,height:240};
  const resize=Display.screenResize(element,[neighbour],'se');
  assert.deepEqual(resize(62,25,viewport),{geometry:{width:50,boxHeight:48,fontPixels:39},guideX:60,guideY:40});
  assert.deepEqual(resize(71,33,viewport),resize(62,25,viewport));
  assert.equal(resize(76,40,viewport).guideX,null);
  assert.equal(resize(188,0,viewport).geometry.width,90);
  assert.equal(resize(-250,0,viewport).geometry.width,1);
});

test('text boxes fit ink and icons within the main display',()=>{
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const display=require(root+'/settings/display-model');
    const element={type:'text',x:85,y:95,width:30,boxHeight:6};
    const size=display.screenTextSize(element,66,21);
    assert.deepEqual(size,{width:70,height:25});
    assert.deepEqual(display.mainBox({...element,...display.fitScreenBox(element,size)}),{x:250,y:215,width:70,height:25});
    assert.deepEqual(display.screenTextSize({...element,textIcon:'info'},66,21),{width:97,height:25});
    assert.deepEqual(display.screenTextSize(element,420,249),{width:320,height:240});
    const reading={type:'value',valueIcon:'info',valueIconPosition:'above'};
    const vertical=display.screenTextSize(reading,66,21);
    assert.equal(vertical.height-display.valueIconStackSize(vertical,'above'),25);
    const horizontal=display.screenTextSize({...reading,valueIconPosition:'before'},66,21);
    assert.equal(horizontal.width-display.valueIconWidth(horizontal),70);
  }
});

test('moving the top and bottom edges snaps to the fitted text height and releases again',()=>{
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const display=require(root+'/settings/display-model');
    const element={type:'text',x:10,y:20,width:25,fontPixels:20,boxHeight:40};
    const viewport={width:320,height:240};
    const fit={width:48,height:18};
    const bottom=display.screenResize(element,[],'se',true,fit);
    const snapped=bottom(-30,-20,viewport);
    assert.deepEqual(snapped,{geometry:{width:15,boxHeight:18},guideX:25,guideY:27.5});
    assert.deepEqual(bottom(-27,-16,viewport),snapped);
    assert.equal(bottom(-15,-8,viewport).guideY,null);
    const top=display.screenResize(element,[],'nw',true,fit)(0,20,viewport);
    assert.deepEqual(top,{geometry:{y:29.1667,boxHeight:18},guideX:null,guideY:29.1667});
    assert.equal(display.screenResize(element,[],'nw',false,fit)(0,20,viewport).geometry.boxHeight,20);
  }
});

test('top and left corner resizing preserves the opposite edges and scales the contents',()=>{
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const Display=require(root+'/settings/display-model');
    const element={type:'text',x:10,y:20,width:25,fontPixels:20,boxHeight:40};
    const viewport={width:320,height:240};
    const resize=Display.screenResize(element,[],'nw',false);
    const {geometry}=resize(40,20,viewport);
    assert.deepEqual(Display.mainBox({...element,...geometry}),{x:72,y:68,width:40,height:20});
    assert.equal(geometry.fontPixels,10);
    const taller=resize(0,-20,viewport).geometry;
    assert.equal(taller.boxHeight,60);
    assert.equal(taller.fontPixels,30);
    assert.deepEqual(resize(0,0,viewport).geometry,{});
    const icon={type:'icon',x:10,y:20,width:25};
    const narrower=Display.screenResize(icon,[],'ne',false)(-40,0,viewport).geometry;
    assert.deepEqual(Display.elementSize({...icon,...narrower}),{width:40,height:80});

    const field={x:20,y:10,width:60,height:30,size:20};
    const buttonResize=Display.buttonLayoutGesture(field,[],'sw',false);
    assert.deepEqual(buttonResize(30,-15,{width:160,height:80}).geometry,{x:50,y:10,width:30,height:15,size:10});
    assert.equal(Display.buttonLayoutGesture({...field,size:'auto'},[],'se',false)(0,20,{width:160,height:80}).geometry.size,undefined);
  }
});

test('publication encodes resized text geometry and font size in both studios',async()=>{
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const {compileDesign}=require(root+'/lib/native/CompileDesign');
    const {encodeMain}=require(root+'/lib/native/encode-views');
    const state=fixture();
    state.screens[0].elements=[{type:'text',text:'Buiten',x:25,y:20,width:25,boxHeight:30,fontPixels:20}];
    const {wire}=await compileDesign(state,'b',{info:{connectors:[{id:0,type:2}]}});
    const expected=encodeMain(1,{background:'#000000',objects:[
      {id:1,type:'text',text:'Buiten',x:80,y:48,width:80,height:30,size:20,color:'#FFFFFF'},
    ]});
    assert.ok(wire.includes(expected));
  }
});

test('unit library includes standard symbols and custom units still compile verbatim',()=>{const D=require('../settings/display-model');const units=D.UNIT_GROUPS.flatMap(g=>g[1].map(u=>u[0]));for(const u of ['°C','°F','%','W','kW','kWh','€','€/kWh'])assert(units.includes(u));const s=fixture();s.screens[0].elements[1].unit='mijn eigen eenheid';assert.equal(compile(s,'a',{}).display.items[1].unit,'mijn eigen eenheid')});

test('bundled icons compile as standalone SVG on the large display and both small-button states',()=>{const I=require('../settings/icon-library');assert.equal(new Set(I.items.map(i=>i.id)).size,I.items.length);assert(I.items.length>=50);for(const icon of I.items){assert.match(I.svg(icon.id),/^<svg/);assert(!/currentColor|href|<text|<image|url\(/i.test(I.svg(icon.id)))}const s=fixture();s.screens[0].elements=[{type:'icon',icon:'previous',iconColor:'#12ab34',x:5,y:60,width:15}];s.modules[0].icons=['power','next'];const c=compile(s,'a',{leftOnSVG:'stale',rightOnSVG:'stale'});assert.equal(c.display.items[0].text,I.svg('previous','#12ab34'));assert.equal(c.display.items[0].width,'15');assert.equal(c.display.items[0].device,'none');assert.equal(c.buttons[0][1].leftOnSVG,I.svg('power'));assert.equal(c.buttons[0][1].leftOffSVG,I.svg('power'));assert.equal(c.buttons[0][1].leftOnText,'');assert.equal(c.buttons[0][1].leftBasicBooleanRender,'svg');assert.equal(c.buttons[0][1].leftDevice,'lights');assert.equal(s.modules[0].actions[1],'next');assert.equal(c.buttons[0][2].leftOnSVG,'');assert.equal(c.buttons[0][2].leftBasicBooleanRender,'text')});
test('removing button icons restores stored text and clears prior SVG; invalid icons and colors are rejected',()=>{const s=fixture();s.modules[0].icons=[null,null];const c=compile(s,'a',{leftOnSVG:'old',leftOffSVG:'old',leftBasicBooleanRender:'svg'});assert.equal(c.buttons[0][1].leftOnText,'Spotjes');assert.equal(c.buttons[0][1].leftOnSVG,'');assert.equal(c.buttons[0][1].leftOffSVG,'');assert.equal(c.buttons[0][1].leftBasicBooleanRender,'text');s.modules[0].icons=['missing',null];assert.throws(()=>validateState(s),/icoon/);s.modules[0].icons=['power',null];s.modules[0].iconColors=['red',null];assert.throws(()=>validateState(s),/kleur/);s.modules[0].iconColors=['#abcdef',null];s.screens[0].elements=[{type:'icon',icon:'missing',x:0,y:0}];assert.throws(()=>validateState(s),/icoon/)});

test('panel settings accept only original driver choices, ranges and valid language codes',()=>{const C=require('../lib/StudioConfiguration');const s=fixture();Object.assign(s.panels[0],{brightness:42,deviceSettings:{statusbar:'0',langCode:'nl',autoBrightnessEnabled:true,autoBrightnessDimLuminance:5,autoBrightnessBrightLuminance:50,temperatureCalibration:-2}});assert.doesNotThrow(()=>validateState(s));assert.doesNotThrow(()=>C.validateBrightness(s.panels[0].deviceSettings));for(const patch of [{brightness:101},{brightness:-1},{deviceSettings:{statusbar:'8'}},{deviceSettings:{langCode:'english'}},{deviceSettings:{autoBrightnessDimPercent:101}},{deviceSettings:{address:'1.2.3.4'}},{deviceSettings:{autoBrightnessEnabled:'true'}}])assert.throws(()=>validateState({...s,panels:[{...s.panels[0],...patch},s.panels[1]]}));assert.throws(()=>C.validateBrightness({autoBrightnessEnabled:true,autoBrightnessDimLuminance:50,autoBrightnessBrightLuminance:5}),/hoger/)});
test('MQTT editing preserves the managed broker and secrets without returning passwords',()=>{const C=require('../lib/StudioConfiguration');const internal={brokerid:'homey',url:'mqtt://homey',port:49877,protected:true,password:'private'};const external={brokerid:'extra',url:'mqtt://192.168.1.2',port:1883,wsport:0,enabled:true,username:'user',password:'old'};let result=C.brokersFromInput([{...external,password:''}],[internal,external]);assert.deepEqual(result[0],internal);assert.equal(result[1].password,'old');assert.equal(C.brokersFromInput([{...external,password:'',clearPassword:true}],[internal,external])[1].password,'');for(const patch of [{brokerid:'homey'},{port:0},{port:65536},{url:'http://example.org'},{url:'mqtt://user:password@host'},{url:'mqtt://host:1883'},{url:'mqtt://host/path'},{username:'',password:'secret'}])assert.throws(()=>C.brokersFromInput([{...external,...patch}],[internal,external]));const {studio}=controller();studio.homey.settings.get=k=>k==='brokerConfigurationItems'?[internal,external]:null;studio.devices=()=>[];studio.app.getMqttClient=()=>({connected:true});const config=studio.configuration();assert.equal(config.brokers[0].hasPassword,true);assert(!JSON.stringify(config).includes('private'));assert(config.brokers.every(b=>!Object.hasOwn(b,'password')))});
test('saving diagnostics cannot change or reconnect MQTT, and malformed MQTT cannot change logging',()=>{const {studio,store}=controller();studio.configuration=()=>({});studio.app.getMqttClient=()=>{throw new Error('should not reconnect')};studio.saveConfiguration({section:'manage',logEnabled:true,brokers:[]});assert.equal(store.logEnabled,true);assert.throws(()=>studio.saveConfiguration({section:'mqtt',logEnabled:false,brokers:[{brokerid:'homey'}]}));assert.equal(store.logEnabled,true);assert.throws(()=>studio.saveConfiguration({section:'unknown'}),/Onbekend/)});

test('icons fit native BAR label space and large-display SVG pixels track percentage resizing',()=>{const I=require('../settings/icon-library');assert.equal(I.BUTTON_SIZE,48);assert(I.BUTTON_SIZE<=I.BUTTON_HEIGHT-I.BUTTON_LABEL_HEIGHT);for(const icon of I.items){const svg=I.svg(icon.id);assert(svg.includes('width="48"'));if(icon.svg){assert(svg.includes('height="48"'))}else{assert(!svg.includes('height='));assert(Buffer.byteLength(svg)<2048)}}for(const width of [10,20,25,50,100]){const s=fixture();s.screens[0].elements=[{type:'icon',icon:'bulb',x:0,y:0,width}];assert.equal(compile(s,'a',{}).display.items[0].text,I.svg('bulb','#ffffff',Math.round(320*width/100)))}assert.throws(()=>I.svg('bulb','#ffffff',0),/grootte/)});
test('palette provides 61 named colors and resolves per-button on/off references for both LEDs',()=>{const P=require('../settings/color-palette');assert.equal(P.defaults().length,61);const s=fixture();let c=compile(s,'a',{leftFrontLEDOnColor:'#ff0000',leftWallLEDOnColor:'#ff0000'});assert.equal(c.buttons[0][1].leftFrontLEDOnColor,P.resolve(s,'soft-blue'));assert.equal(c.buttons[0][1].leftWallLEDOnColor,P.resolve(s,'soft-blue'));assert.equal(c.buttons[0][1].leftFrontLEDOffColor,'#000000');assert.equal(c.buttons[0][2].leftFrontLEDOnColor,'#000000');s.palette=P.defaults();s.palette.push({id:'my-red',name:'Eigen rood',color:'#aabbcc'});s.modules[0].ledColors=[{on:'my-red',off:'soft-green'}, {on:null,off:null}];c=compile(s,'a',{});assert.equal(c.buttons[0][1].leftFrontLEDOnColor,'#aabbcc');assert.equal(c.buttons[0][1].leftWallLEDOffColor,P.resolve(s,'soft-green'));assert.equal(c.buttons[0][1].rightFrontLEDOnColor,'#000000');s.palette.find(c=>c.id==='my-red').color='#998877';assert.equal(compile(s,'a',{}).buttons[0][1].leftFrontLEDOnColor,'#998877')});
test('palette rejects missing references, duplicate names/IDs, invalid colors and highlight flags',()=>{const P=require('../settings/color-palette');for(const mutate of [s=>s.palette.push({...s.palette[0]}),s=>s.palette[1].name=s.palette[0].name,s=>s.palette[1].color='red',s=>s.modules[0].ledColors=[{on:'missing'},null],s=>s.modules[0].ledColors=[{pulse:'yes'},null],s=>s.palette=[]]){const s=fixture();s.palette=P.defaults();mutate(s);assert.throws(()=>validateState(s))}});
test('palette or used-design changes mark the appropriate saved concepts dirty',()=>{const {studio,store}=controller();store.studioState=fixture();store.studioState.panels.forEach(p=>p.dirty=false);store.studioApplied.b={active:true,verified:true,native:{token:"bb"},state:fixture()};studio.devices=()=>[];studio.device=()=>({});const next=fixture();next.modules[0].left='Other label';studio.save(next);assert.equal(storedDraft(store).panels[0].dirty,true);assert.equal(storedDraft(store).panels[1].dirty,false);const before=JSON.stringify(store.studioApplied);const nextPalette=structuredClone(storedDraft(store));nextPalette.palette[0].color='#112233';studio.save(nextPalette);assert.equal(storedDraft(store).panels[0].dirty,true);assert.equal(JSON.stringify(store.studioApplied),before)});
test('bulb keeps a filled silhouette with room for the matching on-state rays',()=>{const I=require('../settings/icon-library'),bulb=I.get('bulb'),svg=I.svg('bulb','#ffea00');assert.equal(bulb.solid,true);assert(!/[AaCcQqSsTtHhVv]/.test(bulb.path));assert.match(bulb.path,/^M 12 4.5 L/);assert(svg.includes('fill="#ffea00" stroke="none"'));assert(svg.includes('width="48"'));const s=fixture();s.modules[0].icons=['bulb',null];s.modules[0].iconColors=['#ffea00','#ffffff'];const c=compile(s,'a',{});assert.equal(c.buttons[0][1].leftOnSVG,svg);assert.equal(c.buttons[0][1].leftOffSVG,svg)});
function backupController(){const c=controller();c.store.studioState=fixture();c.store.brokerConfigurationItems=[{brokerid:'homey',url:'mqtt://homey',port:49877,wsport:9002,enabled:true,protected:true,password:'managed-secret'},{brokerid:'extra',url:'mqtt://192.168.1.3',port:1883,wsport:0,enabled:true,protected:false,username:'user',password:'backup-secret'}];c.studio.devices=()=>storedDraft(c.store).panels.map(p=>({getData:()=>({id:p.id}),getSettings:()=>({statusbar:'0',temperatureCalibration:3}),getCapabilityValue:()=>0.6,ip:'192.168.1.77'}));c.studio.app.getMqttClient=()=>({connected:true,end:()=>{}});c.studio.app.MQTTClients=new Map();return c;}
test('full backup has independent format/app versions, effective panel settings and MQTT credentials',()=>{const {studio}=backupController();const b=studio.backup.export();assert.equal(b.format,'buttonplus-studio-backup');assert.equal(b.formatVersion,1);assert.equal(typeof b.appVersion,'string');assert(!Number.isNaN(Date.parse(b.exportedAt)));assert.equal(b.data.state.panels[0].deviceSettings.temperatureCalibration,3);assert.equal(b.data.state.panels[0].brightness,60);assert.equal(b.data.state.palette.length,require('../settings/color-palette').defaults().length);assert.equal(b.data.settings.brokers[1].password,'backup-secret');const parsed=studio.backup.prepare(JSON.parse(JSON.stringify(b)));assert.equal(parsed.summary.includesAppSettings,true);assert.equal(parsed.summary.externalBrokers,1)});
test('import round trip is staged, saves a pre-import backup and keeps managed MQTT current',()=>{const {studio,store,sent}=backupController();const b=studio.backup.export();b.data.state.modules[0].left='Restored';b.data.settings.logEnabled=true;b.data.settings.brokers[0].url='mqtt://different-homey';const applied=JSON.stringify(store.studioApplied);const result=studio.backup.import(b);assert.equal(result.state.modules[0].left,'Restored');assert(result.state.panels.every(p=>p.dirty));assert.equal(store.studioBeforeImport.data.state.modules[0].left,'Spotjes');assert.equal(store.brokerConfigurationItems[0].url,'mqtt://homey');assert.equal(store.brokerConfigurationItems[1].password,'backup-secret');assert.equal(store.logEnabled,true);assert.equal(JSON.stringify(store.studioApplied),applied);assert.equal(sent.length,0)});
test('configuration backup checks live firmware before import and keeps the requirement in the draft',async()=>{
 const {studio,store,sent}=backupController(),devices=studio.devices();
 let firmware='0.3.216';
 studio.devices=()=>devices.map(device=>({...device,firmwareVersion:'0.3.216',
  readPanelConfiguration:async()=>({info:{firmware}})}));
 const backup=studio.backup.export();
 backup.data.state.modules[0].left='Firmware checked';
 assert.deepEqual(backup.data.state.panels.map(panel=>panel.backupFirmware),['0.3.216','0.3.216']);
 assert.equal((await studio.backup.previewChecked(backup)).firmwareChecks.length,2);
 firmware='0.3.215';
 const before=JSON.stringify(store);
 await assert.rejects(studio.backup.importChecked(backup),/0\.3\.215.*vereist firmware 0\.3\.216/);
 assert.equal(JSON.stringify(store),before);
 firmware=undefined;
 await assert.rejects(studio.backup.previewChecked(backup),/Maak het paneel bereikbaar/);
 firmware='0.3.217';
 const imported=await studio.backup.importChecked(backup);
 assert.equal(imported.state.modules[0].left,'Firmware checked');
 assert.equal(imported.state.panels[0].backupFirmware,'0.3.216');
 assert.equal(sent.length,0);
 const {compileDesign}=require('../lib/native/CompileDesign');
 await assert.rejects(compileDesign(imported.state,'a',{info:{firmware:'0.3.215',connectors:[]}}),/vereist firmware 0\.3\.216/);
 const legacy=fixture();
 assert.equal((await studio.backup.previewChecked(legacy)).firmwareUnrecorded,true);
});
test('legacy export migrates fonts and strips imported image URLs without replacing app settings',()=>{const {studio,store}=backupController();store.logEnabled=true;const legacy=fixture();legacy.screens[0].elements=[{type:'image',x:0,y:0,width:20,src:'https://untrusted.invalid/image',svg:'<svg viewBox="0 0 24 24"><path d="M1 1L2 2"/></svg>'}];const preview=studio.backup.preview(legacy);assert.equal(preview.legacy,true);assert.equal(preview.includesAppSettings,false);studio.backup.import(legacy);assert.equal(store.logEnabled,true);assert.equal(storedDraft(store).screens[0].elements[0].src,undefined);assert.equal(storedDraft(store).palette.length,require('../settings/color-palette').defaults().length)});
test('unsupported versions, bad SVG, unknown panels and invalid brokers fail before changing state',()=>{const {studio,store}=backupController();for(const mutate of [b=>b.formatVersion=99,b=>b.data.state.panels[0].id='not-paired',b=>b.data.settings.brokers[1].url='https://untrusted.invalid',b=>b.data.state.screens[0].elements=[{type:'image',x:0,y:0,svg:'<svg onload="bad()"/>'}]]){const b=studio.backup.export();mutate(b);const before=JSON.stringify(store);assert.throws(()=>studio.backup.import(b));assert.equal(JSON.stringify(store),before)}assert.throws(()=>studio.backup.preview({}),/geen Button/)});
test('download tickets are unpredictable, expire, and expose no backup without the exact ticket',()=>{const {studio}=backupController();const d=studio.backup.createDownload();assert.match(d.token,/^[a-f0-9]{64}$/);assert.match(d.filename,/buttonplus-studio-v1-/);assert.equal(JSON.parse(studio.backup.download(d.token).content).formatVersion,1);assert.throws(()=>studio.backup.download('guess'),{code:'BACKUP_DOWNLOAD_UNAVAILABLE'});studio.backup.downloads.get(d.token).expires=0;assert.throws(()=>studio.backup.download(d.token),/verlopen/);for(let n=0;n<8;n++)studio.backup.createDownload();assert.equal(studio.backup.downloads.size,5)});
test('a playback toggle compiles pause while playing and play while stopped',()=>{
  const Icons=require('../settings/icon-library');
  const s=fixture();
  const m=s.modules[0];
  m.actions[0]='toggle|speaker|speaker_playing';
  m.icons=['play',null];
  m.iconsOn=['pause',null];
  const button=()=>compile(s,'a',{}).buttons[0][1];
  assert.equal(button().leftDevice,'speaker');
  assert.equal(button().leftOnSVG,Icons.svg('pause'));
  assert.equal(button().leftOffSVG,Icons.svg('play'));
  m.icons[0]=null;
  assert.equal(button().leftOffSVG,'');
  assert.equal(button().leftOffText,m.left);
  assert.equal(button().leftOnSVG,Icons.svg('pause'));
  m.iconsOn[0]='missing';
  assert.throws(()=>validateState(s),/Onbekend knopicoon/);
});

test('button top labels compile separately and support shared and empty labels', () => {
  const state = fixture();
  const module = state.modules[0];
  const labels = () => {
    const button = compile(state, 'a', {}).buttons[0][1];
    return [button.leftTopText, button.rightTopText];
  };
  assert.deepEqual(labels(), ['KEUKEN', 'KEUKEN']);
  module.topLabels = ['Keuken', 'Woonkamer'];
  assert.deepEqual(labels(), ['Keuken', 'Woonkamer']);
  module.topLabels = [' ', 'Woonkamer'];
  assert.deepEqual(labels(), ['Woonkamer', 'Woonkamer']);
  module.topLabels = ['', ''];
  assert.deepEqual(labels(), ['', '']);
});

test('a shared button icon can have independent colors or text in either state', () => {
  const state = fixture();
  const module = state.modules[0];
  module.icons = ['play', null];
  module.iconColors = ['#ffcc00', null];
  const button = () => compile(state, 'a', {}).buttons[0][1];
  assert.equal(button().leftOnSVG, button().leftOffSVG);
  module.iconColorsOn = ['#00aaff', null];
  assert.match(button().leftOnSVG, /#00aaff/);
  assert.match(button().leftOffSVG, /#ffcc00/);
  module.iconsOn = ['', null];
  assert.equal(button().leftOnSVG, '');
  assert.equal(button().leftOnText, module.left);
  assert.match(button().leftOffSVG, /#ffcc00/);
});

test('numeric buttons use the current device value and respect its range', async () => {
  const {studio,store,d} = controller();
  const actions = store.studioApplied.a.state.modules[0].actions;
  actions[0] = 'adjust|speaker|volume_set|10';
  actions[1] = 'set|lamp|dim|50';
  const writes = [];
  let volume = 0.5;
  studio.app.api.devices = {
    async getDevice({id,$cache}) {
      assert.equal($cache,false);
      const cap = id==='speaker' ? 'volume_set' : 'dim';
      return {
        capabilitiesObj:{[cap]:{type:'number',getable:true,setable:true,min:0,max:1,value:id==='speaker'?volume:0.7}},
        setCapabilityValue: async ({capabilityId,value})=>writes.push([id,capabilityId,value]),
      };
    }
  };
  const button = (idx,event='click') => studio.handleButton(d,{id:'a',page:1,idx,event});
  assert.equal(await button(2,'release'),true);
  assert.equal(writes.length,0);
  assert.equal(await button(2),true);
  await button(2); // Ignore a duplicate click while handling the same physical press.
  volume = 0.95;
  studio.panelInput.lastClicks.clear();
  await button(2);
  await button(3);
  assert.deepEqual(writes,[['speaker','volume_set',0.6],['speaker','volume_set',1],['lamp','dim',0.5]]);
  const state = fixture();
  state.modules[0].actions[0] = 'adjust|thermostat|target_temperature|-1';
  assert.doesNotThrow(()=>validateState(state));
  state.modules[0].actions[0] = 'adjust|thermostat|target_temperature|0';
  assert.throws(()=>validateState(state),/Ongeldige knopactie/);
});

test('Bluesound reads the player for every volume step even when Homey agrees or reports the target', async t => {
  const {studio, store, d} = controller();
  const bluOS = require('../lib/BluOSVolume');
  const actions = store.studioApplied.a.state.modules[0].actions;
  actions[0] = 'adjust|speaker|volume_set|10';
  studio.app.api.flow.getFlowCardAction = async () => assert.fail('Bluesound heeft geen Homey-volumekaart nodig.');
  studio.app.api.flow.runFlowCardAction = async () => assert.fail('Bluesound gebruikt het actuele spelersvolume.');
  const writes = [];
  let volume = 0.5;
  let readable = true;
  const device = {
    driverId:bluOS.DRIVER_ID,
    capabilitiesObj:{volume_set:{type:'number',getable:true,setable:true,min:0,max:1,value:0.6}},
    setCapabilityValue:async ({value}) => {writes.push(value);volume = value;},
  };
  studio.app.api.devices = {getDevice:async () => device};
  const read = t.mock.method(bluOS, 'readVolume', async target => {
    assert.equal(target, device);
    if (!readable) throw new Error('Speler onbereikbaar');
    return volume;
  });

  await studio.handleButton(d,{id:'a',page:1,idx:2,event:'click'});
  assert.deepEqual(writes, [0.6]);
  await studio.testButtonAction('adjust|speaker|volume_set|10');
  assert.deepEqual(writes, [0.6,0.7]);
  volume = 0.43; // Someone changed the volume on the player. Homey still reports 60%.
  const results = await Promise.all([
    studio.testButtonAction('adjust|speaker|volume_set|-10'),
    studio.testButtonAction('adjust|speaker|volume_set|-10'),
  ]);
  assert.deepEqual(results.map(result => result.value), [0.33,0.23]);
  assert.equal(read.mock.callCount(), 4);

  readable = false;
  await assert.rejects(studio.testButtonAction('adjust|speaker|volume_set|10'), /Speler onbereikbaar/);
  assert.deepEqual(writes, [0.6,0.7,0.33,0.23]);
  await studio.testButtonAction('set|speaker|volume_set|20');
  assert.equal(read.mock.callCount(), 5);
  assert.equal(writes.at(-1), 0.2);
});

test('BluOS routes playback from the follower to the primary and keeps volume local',async()=>{
  const bluOS=require('../lib/BluOSVolume');
  const follower={settings:{address:'192.0.2.2'}};
  const followerUrl='http://192.0.2.2:11000',primaryUrl='http://192.0.2.3:11001';
  const sync='<SyncStatus><master port="11001">192.0.2.3</master></SyncStatus>';
  const status='<status><state>stream</state><twoline_title1>Rock &amp; Roll</twoline_title1><twoline_title2>Band</twoline_title2>'+
    '<volume>40</volume><streamUrl>spotify</streamUrl><actions><action name="skip" url="/Action?service=Spotify&amp;skip=3"/></actions></status>';
  const replies=new Map([
    [followerUrl+'/SyncStatus',sync],[followerUrl+'/Status',status],[primaryUrl+'/Status',status],
    [primaryUrl+'/Action?service=Spotify&skip=3','<skip/>'],[primaryUrl+'/Pause','<state>pause</state>'],
    [followerUrl+'/Volume','<volume>66</volume>'],[followerUrl+'/Volume?level=71&tell_slaves=0','<volume>71</volume>'],
  ]);
  const calls=[];
  const request=async(url,options)=>{
    calls.push(url);
    assert.equal(options.redirect,'error');
    assert(replies.has(url),url);
    return {ok:true,text:async()=>replies.get(url)};
  };
  assert.deepEqual(await bluOS.readMedia(follower,request),{speaker_playing:true,speaker_track:'Rock & Roll',speaker_artist:'Band',volume_set:.66});
  assert.equal(await bluOS.setVolume(follower,.71,request),.71);
  await bluOS.controlPlayback(follower,'speaker_next',request);
  await bluOS.controlPlayback(follower,'speaker_playing',request);
  assert.deepEqual(calls.slice(-6),[followerUrl+'/SyncStatus',primaryUrl+'/Status',primaryUrl+'/Action?service=Spotify&skip=3',
    followerUrl+'/SyncStatus',primaryUrl+'/Status',primaryUrl+'/Pause']);
});

test('BluOS current volume uses the percentage returned by the read-only Volume endpoint', async () => {
  const {readVolume} = require('../lib/BluOSVolume');
  const device = {settings:{address:'192.0.2.12',port:'11000'}};
  const value = await readVolume(device, async (url, options) => {
    assert.equal(url, 'http://192.0.2.12:11000/Volume');
    assert.equal(options.redirect, 'error');
    return {ok:true,text:async () => '<?xml version="1.0"?>\n<volume db="-32" mute="0">48</volume>'};
  });
  assert.equal(value, 0.48);
  await assert.rejects(readVolume(device, async () => ({ok:true,text:async () => '<volume>101</volume>'})), /actuele volume/);
});

test('knopdisplays keep icon colors and ignore legacy text colors', () => {
  const state = fixture();
  const module = state.modules[0];
  module.icons = ['bulb', null];
  module.iconColors = ['#abcdef', null];
  module.iconsOn = ['', null];
  module.textsOn = ['Spotjes aan', null];
  module.faceColorsOn = ['soft-green', null];
  const button = compile(state, 'a', {}).buttons[0][1];
  assert.match(button.leftOffSVG, /#abcdef/);
  assert.equal(button.leftOnSVG, '');
  assert.equal(button.leftOnText, 'Spotjes aan');
  assert.equal(button.rightOffText, 'Volgende');
  module.faceColors = ['soft-yellow', null];
  assert.match(compile(state, 'a', {}).buttons[0][1].leftOffSVG, /#B59A62/);
  module.faceColors[0] = 'missing';
  assert.throws(() => validateState(state), /paletkleur/);
});

test('a live measurement keeps its display with an optional single-click action', async () => {
  const {studio, d, store, sent} = controller();
  const state = store.studioApplied.a.state;
  const module = state.modules[0];
  const measurement = {source:'speaker|volume_set',unit:'',decimals:0,color:'slate',ranges:[
    {min:0,max:50,color:'soft-green'},
    {min:50,max:100,color:'soft-red'},
  ]};
  module.actions[0] = 'none';
  module.measurements = [measurement, null];
  module.ledColors = [{on:'soft-green',off:'soft-red',pulse:true,pulseColor:'warm-white'}, null];
  studio.homey.setTimeout = () => assert.fail('A measurement button must never start a pulse');
  const button = compile(state, 'a', {}).buttons[0][1];
  assert.equal(button.leftMode, 'advanced');
  assert.equal(button.leftDisplayDevice, 'speaker');
  assert.equal(button.leftDisplayCapability, 'volume_set');
  assert.equal(button.leftDevice, 'none');
  assert.equal(button.leftLedDevice, 'none');
  for (const location of ['Front', 'Wall']) {
    for (const status of ['On', 'Off']) assert.equal(button[`left${location}LED${status}Color`], '#000000');
  }
  assert.equal(button.leftStudioMeasurement.ranges, undefined);
  const {measureValue} = require('../settings/button-faces');
  const capability = {id:'volume_set'};
  assert.deepEqual(measureValue(button.leftStudioMeasurement, capability, 0.49), {text:'49 %'});
  assert.deepEqual(measureValue(button.leftStudioMeasurement, capability, 0.5), {text:'50 %'});
  assert.deepEqual(measureValue(button.leftStudioMeasurement, capability, 1.01), {text:'101 %'});
  assert.deepEqual(measureValue(button.leftStudioMeasurement, capability), {text:'—'});
  for (const event of ['click', 'longpress', 'release']) {
    assert.equal(await studio.handleButton(d, {id:'a',idx:2,page:1,event}), true);
  }
  assert.deepEqual(sent, []);
  const executed=[];
  studio.buttonActions.executeButtonAction=async action=>executed.push(action);
  module.actions[0] = 'toggle|lights|onoff';
  measurement.lampColor = true; // Older designs can still use their source as an ordinary value.
  assert.doesNotThrow(() => validateState(state));
  const {compileDesign}=require('../lib/native/CompileDesign');
  const compiled=await compileDesign(state,'a',{info:{firmware:'0.3.233',connectors:[{id:0,type:2},{id:1,type:1}]}});
  assert(compiled.values.some(value=>value.source===measurement.source && value.measurement && value.lampColor===undefined));
  assert(!compiled.switches.some(item=>item.page===1 && item.index===2));
  await studio.handleButton(d, {id:'a',idx:2,page:1,event:'release'});
  await studio.handleButton(d, {id:'a',idx:2,page:1,event:'click'});
  assert.deepEqual(executed,['toggle|lights|onoff']);
});

test('device picker sorts and searches across both Homey names while filtering incompatible functions', () => {
  const {readFileSync} = require('node:fs');
  const {join} = require('node:path');
  const {runInNewContext} = require('node:vm');
  const source = readFileSync(join(__dirname, '../settings/device-picker.js'), 'utf8');
  const {deviceChoices,searchDeviceChoices} = runInNewContext(source + '\n({deviceChoices,searchDeviceChoices})', {
    $:() => ({addEventListener() {}}),
    document:{addEventListener() {}},
  });
  const devices = [
    {id:'radio',name:'Keuken 10',zone:'kitchen',capabilities:[{id:'volume',title:'Volume',type:'number'}]},
    {id:'sensor',name:'Kéuken 2',zone:'kitchen',capabilities:[
      {id:'temp',title:'Temperatuur',type:'number'},{id:'state',title:'Aan / uit',type:'boolean'},
    ]},
    {id:'outside',name:'Buiten',capabilities:[{id:'temp',title:'Temperatuur',type:'number'}]},
  ];
  const matches = deviceChoices(devices, capability => capability.type === 'number');
  const search = (query, order, zone) => Array.from(searchDeviceChoices(matches, query, order, zone), match => match.value);
  assert.deepEqual(search('', 'device'), ['outside|temp','sensor|temp','radio|volume']);
  assert.deepEqual(search('keuken', 'function'), ['sensor|temp','radio|volume']);
  assert.deepEqual(search('VOL keuken', 'device'), ['radio|volume']);
  assert.deepEqual(search('keuken temperatuur', 'device'), ['sensor|temp']);
  assert.deepEqual(search('aan uit', 'device'), []);
  assert.deepEqual(search('', 'device', 'kitchen'), ['sensor|temp','radio|volume']);
  assert.deepEqual(search('temperatuur', 'function', 'kitchen'), ['sensor|temp']);
  assert.deepEqual(search('buiten', 'device', 'kitchen'), []);
  assert.deepEqual(search('', 'device', '__unassigned'), ['outside|temp']);
});

test('legacy screen typography stays native while icons and uploaded artwork remain SVG', () => {
  const state = fixture();
  const artwork = '<svg viewBox="0 0 24 24"><path d="M0 0L5 5"/></svg>';
  state.screens[0].elements = [
    {type:'text', text:artwork, x:5, y:4, width:90, fontSize:2,
      customTextSize:160, textWeight:'bold', textColor:'retired-color'},
    {type:'image', svg:artwork, x:0, y:0},
    {type:'icon', icon:'bulb', iconColor:'#abcdef', x:0, y:0},
  ];
  const [text, image, icon] = compile(state, 'a', {}).display.items;
  assert.equal(text.text, artwork);
  assert.equal(text.isSvg, false);
  assert.equal(text.fontSize, '2');
  assert.equal(image.text, artwork);
  assert.equal(image.isSvg, true);
  assert.match(icon.text, /#abcdef/);
  assert.equal(icon.isSvg, true);
});

test('browser preview executes draft actions directly while leaving the panel configuration untouched', async () => {
  const {studio, store, sent} = controller();
  const stateBefore = structuredClone(store);
  const values = {onoff:false,volume_set:0.4};
  const writes = [];
  const flows = [];
  studio.app.api.devices = {
    getDevice:async ({id}) => {
      assert.equal(id,'target');
      return {
        capabilitiesObj:{
          onoff:{type:'boolean',setable:true,value:values.onoff},
          volume_set:{type:'number',setable:true,getable:true,min:0,max:1,value:values.volume_set},
          unavailable:{type:'boolean',setable:false,value:false},
        },
        setCapabilityValue:async ({capabilityId,value}) => {
          values[capabilityId] = value;
          writes.push([capabilityId,value]);
        },
      };
    },
  };
  studio.app.api.flow.triggerFlow = async ({id}) => flows.push(['flow',id]);
  studio.app.api.flow.triggerAdvancedFlow = async ({id}) => flows.push(['advancedflow',id]);

  assert.deepEqual(await studio.testButtonAction('toggle|target|onoff'), {deviceId:'target',capabilityId:'onoff',value:true});
  await studio.testButtonAction('toggle|target|onoff');
  const louder = await Promise.all([
    studio.testButtonAction('adjust|target|volume_set|10'),
    studio.testButtonAction('adjust|target|volume_set|10'),
  ]);
  assert.deepEqual(louder.map(result => result.value), [0.5,0.6]);
  await studio.testButtonAction('set|target|volume_set|20');
  await studio.testButtonAction('set|target|volume_set|20');
  assert.deepEqual(writes, [['onoff',true],['onoff',false],['volume_set',0.5],['volume_set',0.6],['volume_set',0.2]]);
  await studio.testButtonAction('flow|first');
  await studio.testButtonAction('advancedflow|second');
  assert.deepEqual(flows, [['flow','first'],['advancedflow','second']]);
  for (const action of ['next','toggle||','flow|first|unexpected','adjust|target|volume_set|NaN']) {
    await assert.rejects(studio.testButtonAction(action), /knopactie/);
  }
  await assert.rejects(studio.testButtonAction('toggle|target|unavailable'), /geschakeld/);
  assert.deepEqual(store,stateBefore);
  assert.deepEqual(sent,[]);
});

test('relative Homey cards take priority for volume and dimming, with one signed step per action', async () => {
  const {studio} = controller();
  const calls = [];
  let volume = 0.32;
  const capabilities = {dim:0.25,volume_set:volume};
  const devices = {
    speaker:{driverId:'unfamiliar-driver',capabilityId:'volume_set'},
    lamp:{driverId:'other-unfamiliar-driver',capabilityId:'dim'},
  };
  studio.app.api.devices = {
    getDevice:async ({id}) => {
      const {driverId,capabilityId} = devices[id];
      return {driverId,capabilitiesObj:{[capabilityId]:{type:'number',setable:true,getable:true,value:capabilities[capabilityId]}},
        setCapabilityValue:async () => assert.fail('A relative action should send only the delta.')};
    },
  };
  studio.app.api.flow.getFlowCardAction = async ({id}) => {
    const name = id.split(':').at(-1).replace(/_relative$/, '');
    return {id,args:[{name,type:'range',min:-1,max:1}]};
  };
  studio.app.api.flow.runFlowCardAction = async request => {
    calls.push(request);
    const [capabilityId,delta] = Object.entries(request.args)[0];
    capabilities[capabilityId] += delta;
    return true;
  };

  await studio.testButtonAction('adjust|speaker|volume_set|-10');
  await studio.testButtonAction('adjust|lamp|dim|5');
  assert.deepEqual(calls,[{id:'homey:device:speaker:volume_set_relative',args:{volume_set:-0.1}},
    {id:'homey:device:lamp:dim_relative',args:{dim:0.05}}]);

  studio.app.api.flow.runFlowCardAction = async () => {throw new Error('Actie gestrand');};
  await assert.rejects(studio.testButtonAction('adjust|lamp|dim|5'), /Actie gestrand/);
});

test('Homey direct light steps accumulate and can reverse while reports lag', async () => {
  const {studio}=controller();
  const writes=[];
  studio.app.api.devices={
    getDevice:async()=>({
      capabilitiesObj:{dim:{type:'number',setable:true,getable:true,value:0.4,min:0,max:1}},
      setCapabilityValue:async({value})=>writes.push(value),
    }),
  };
  studio.app.api.flow.getFlowCardAction=async()=>null;
  await studio.testButtonAction('adjust|lamp|dim|5');
  await studio.testButtonAction('adjust|lamp|dim|5');
  await studio.testButtonAction('adjust|lamp|dim|-10');
  assert.deepEqual(writes,[0.45,0.5,0.4]);
});

test('a missing Homey Flow scope falls back to one step from a generic device reading', async t => {
  const {studio,store,d} = controller();
  let volume = 0.68;
  const writes = [];
  const speaker = {
    driverId:'other-audio-driver',
    get capabilitiesObj() {return {volume_set:{type:'number',setable:true,getable:true,min:0,max:1,value:volume}};},
    setCapabilityValue:async ({value}) => {writes.push(value);volume=value;},
  };
  store.studioApplied.a.state.modules[0].actions[0] = 'adjust|speaker|volume_set|-10';
  studio.app.api.devices = {getDevice:async () => speaker};
  const getCard = t.mock.method(studio.app.api.flow,'getFlowCardAction',async () => ({
    args:[{name:'volume_set',type:'range',min:-1,max:1}],
  }));
  let nativeCalls = 0;
  studio.app.api.flow.runFlowCardAction = async ({args}) => {
    nativeCalls++;
    assert.equal(args.volume_set,-0.1);
    throw Object.assign(new Error('Missing Scopes'),{statusCode:403});
  };

  assert.equal(await studio.handleButton(d,{id:'a',page:1,idx:2,event:'click'}),true);
  assert.deepEqual(writes,[0.58]);
  volume = 0.72;
  const result = await studio.testButtonAction('adjust|speaker|volume_set|-10');
  assert.deepEqual(result,{deviceId:'speaker',capabilityId:'volume_set',value:0.62,relativeFlowDenied:true});
  assert.deepEqual(writes,[0.58,0.62]);
  assert.equal(nativeCalls,1);
  assert.equal(getCard.mock.callCount(),1);
});


test('existing RGB choices link to unique palette entries without changing custom colors',()=>{
  const palette=require('../settings/color-palette');
  const state=fixture();
  const screen=state.screens[0];
  screen.elements[0].color='#0000ff';
  screen.elements[1].color='#123456';
  screen.elements[1].colorScale={stops:[{value:5,color:'#0000FF'},{value:25,color:'#FF0000'}]};
  palette.linkMatchingColors(state);

  assert.equal(screen.elements[0].colorId,'bright-blue');
  assert.equal(screen.elements[1].colorId,undefined);
  assert.equal(screen.elements[1].colorScale.stops[0].colorId,'bright-blue');
  state.palette=palette.defaults();
  state.palette.find(color=>color.id==='bright-blue').color='#2468AC';
  assert.equal(palette.fieldColor(state,screen.elements[0]),'#2468AC');
  assert.equal(palette.fieldColor(state,screen.elements[1]),'#123456');
  assert.equal(palette.scaleColors(state,screen.elements[1].colorScale).stops[0].color,'#2468AC');
  assert.doesNotThrow(()=>validateState(state));
  state.palette=state.palette.filter(color=>color.id!=='bright-blue');
  assert.throws(()=>validateState(state),/ontbrekende paletkleur/);
});

test('saving before and during placement preserves the running design and keeps later edits as a draft', async () => {
  const shared=require('../../Docs/examples/studio-verification/placement.json');
  const {studio,d,store}=controller();
  store.studioState=fixture();
  const original=structuredClone(store.studioApplied.a.state);
  studio.homey.clock={getTimezone:()=> 'Europe/Amsterdam'};
  studio.readNativeSwitchStates=async()=>new Map();
  studio.status=()=>({});
  studio.resumeNativeBindings=()=>{};
  let stops=0;
  Object.assign(d,{nativeId:shared.state.panels[0].id,ip:'192.0.2.2',firmwareVersion:shared.hardware.info.firmware,nativeDesignReady:true,stateOverrides:new Map(),buttonValues:new Map(),
    bindings:{stop:async()=>{stops++;}}});
  const draft=structuredClone(shared.state);
  draft.panels[0].id='a';
  studio.save(draft);
  assert.equal(stops,0);
  assert.deepEqual(store.studioApplied.a.state,original);
  d.readPanelConfiguration=async()=>({
    info:{...shared.hardware.info,id:'a'},designToken:'000000aa',
  });
  studio.app.runtime={native:{
    readIcons:async()=>Buffer.alloc(0),
    readDesign:async()=>Buffer.from('000000aa','hex'),
    deploy:async(_id,_wire,size,_onProgress,placement)=>{
    assert.equal(d.nativeDesignReady,true);
    assert.equal(stops,0);
    const later=structuredClone(storedDraft(store));
    later.screens[0].elements[0].text=shared.laterText;
    studio.save(later);
    assert.deepEqual(store.studioApplied.a.state,original);
    placement.beforeCommit('12345678');
    assert.equal(d.nativeDesignReady,false);
    assert.deepEqual(store.studioApplied.a.state,original);
    assert.equal(store.studioPendingPlacement.a.size,size);
    placement.confirmed('12345678');
  }}};
  const result=await studio.deploy('a');
  assert.equal(stops,1);
  assert(d.nativeDesignReady);
  assert.equal(storedApplied(store,'a').state.screens[0].elements[0].text,shared.state.screens[0].elements[0].text);
  assert.equal(result.state.screens[0].elements[0].text,shared.laterText);
  assert(studio.publication(storedDraft(store),'a').needsDeploy);
});

test('readback recovers a placement whose confirmation was lost and flags only an unknown active design',()=>{
  const {studio,d,store}=controller();
  const snapshot=structuredClone(store.studioApplied.a);
  snapshot.native={token:'12345678',switches:[]};
  store.studioPendingPlacement={a:{snapshot,size:400,slot:{display:0,buttons:[0]}}};
  Object.assign(d,{bindings:{stop:async()=>{},generation:0}});
  studio.resumeNativeBindings=()=>{};
  assert(studio.observePanelDesign(d,'aa',400));
  assert.equal(store.studioApplied.a.native.token,'aa');
  assert.equal(studio.observePanelDesign(d,'12345678',401),false);
  assert(studio.publication(fixture(),'a').designConflict);
  assert(studio.observePanelDesign(d,'12345678',400));
  assert.equal(store.studioApplied.a.native.token,'12345678');
  assert.equal(studio.publication(fixture(),'a').designConflict,false);
  assert.equal(store.studioPendingPlacement.a,undefined);
});

test('headscreen values encode exact pixels, automatic fit and a right-hand icon', async()=>{
 const {compileDesign}=require('../lib/native/CompileDesign');
 const state=fixture();
 const value={...state.screens[0].elements[1],x:0,y:0,width:50,valueIcon:'sun',valueIconPosition:'after'};
 state.screens[0].elements=[value];
 const mainRecord=async(firmware='0.3.76')=>{
  const {wire}=await compileDesign(state,'b',{info:{connectors:[{id:0,type:2}],firmware}});
  for(let at=1;at<wire.length;){
   const length=wire.readUInt32LE(at+3);
   if(wire[at]===2 && wire[at+1]===1)return wire.subarray(at+7,at+7+length);
   at+=7+length;
  }
  assert.fail('Missing main-screen view');
 };
 value.fontPixels=27;
 let main=await mainRecord();
 assert.equal(main.readUInt16LE(8),129); // Right icon occupies the final 31 pixels.
 assert.equal(main.readUInt16LE(24),0);
 assert.equal(main.readUInt16LE(28),129);
 assert.equal(main.readUInt16LE(32),27);
 value.fontPixels='auto';
 value.fontBoxHeight=50;
 main=await mainRecord();
 assert.equal(main.readUInt16LE(8),120);
 assert.equal(main.readUInt16LE(30),50);
 assert.equal(main.readUInt16LE(32),0); // Firmware sizes text to the box.

 value.fontPixels=0;
 assert.throws(()=>validateState(state),/1–320 pixels/);

 state.screens[0].elements=[{type:'text',text:'Voorbeeld',x:0,y:0,width:50,boxHeight:28,fontPixels:'auto',fontFamily:'roboto'}];
 validateState(state);
 main=await mainRecord('0.3.123');
 assert.equal(main.readUInt16LE(14),28);
 assert.equal(main.readUInt16LE(16),1<<14); // Roboto SemiBold with automatic sizing.

 state.screens[0].elements[0].underline=true;
 state.screens[0].elements[0].underlineColorId='bright-blue';
 validateState(state);
 main=await mainRecord('0.3.233');
 assert.equal(main.readUInt16LE(16),0x4000);
 main=await mainRecord('0.3.234');
 assert.equal(main.readUInt16LE(16),0x6000);
 assert.deepEqual([...main.subarray(-3)],[0,0,255]);
});

test('a value underline includes the icon area at any icon position',async()=>{
 for(const root of ['..','../../standalone-studio/vendor/studio']){
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const Display=require(root+'/settings/display-model');
  const state=fixture(),screen=state.screens[0];
  const value={type:'value',source:'station|measure_temperature',x:10,y:15,width:50,boxHeight:52,
   valueIcon:'temperature',underline:true,underlineColorId:'bright-blue'};
  screen.elements=[value];
  const {x,y,width,height}=Display.mainBox(value);
  const render=async firmware=>{
   const {wire}=await compileDesign(state,'b',{info:{firmware,connectors:[{id:0,type:2}]}});
   for(let index=1;index<wire.length;){
    const bytes=wire.readUInt32LE(index+3);
    if(wire[index]===2&&wire[index+1]===1)return wire.subarray(index+7,index+7+bytes);
    index+=7+bytes;
   }
  };
  for(const position of ['before','after','above','below']){
   value.valueIconPosition=position;
   const main=await render('0.3.234');
   assert.deepEqual([...main.subarray(-6)],[x,y+height-1,width].flatMap(n=>[n&255,n>>8]));
   assert.equal(main.length,(await render('0.3.233')).length+9); // RGB and full-span geometry.
  }
 }
});

test('the selected value icon appears inside the shared picker tile and custom size fields render',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const context=vm.createContext({document:{addEventListener(){},querySelector:()=>({addEventListener(){}})},
  setInterval(){},studioT:text=>text,IconLibrary:require('../settings/icon-library'),
  ColorPalette:require('../settings/color-palette'),DisplayModel:require('../settings/display-model'),
  MqttModel:require('../settings/mqtt-model'),SystemValues:require('../settings/system-values'),valueSourceEditor:()=>''});
 for(const file of ['button-actions-ui.js','button-layout-ui.js','value-color-scale-ui.js','palette-ui.js','studio.js'])
  vm.runInContext(fs.readFileSync(require.resolve('../settings/'+file),'utf8'),context);
 const ui=vm.runInContext(`valueIconFields({valueIcon:'temperature',valueIconPosition:'after'},true)`,context);
 assert.match(ui,/<button[^>]+class="button-icon-tile"[^>]+data-value="value-icon"[^>]*>\s*<img[^>]+data:image\/svg/);
 assert.match(ui,/<option value="after" selected>Rechts/);
 assert.match(vm.runInContext("elementFontField({type:'value',fontPixels:27})",context), /data-prop="fontPixels" required\s+value="27"/);
 const properties=vm.runInContext("editor={item:{id:'screen'}}; elementProps({type:'text',text:'Voorbeeld'})",context);
 assert.doesNotMatch(properties,/data-prop="(?:x|y|width|boxHeight)"|Positie en formaat/);
 const plain=vm.runInContext(`catalog.devices=[{id:'sensor',capabilities:[{id:'temp',type:'number'}]}];
  elementProps({type:'value',source:'sensor|temp',rounding:1})`,context);
 assert.match(plain,/Numeriek bereik/);
 for(const expression of [
  "elementProps({type:'value',rounding:1})",
  "elementProps({type:'value',source:'offline|temp',rounding:1})",
  "colorScaleFields({type:'value'},{type:'string'},{screen:true,includeIcon:false})",
  "colorScaleFields({type:'value',valueFormat:'grid-power'},{type:'number'},{screen:true,includeIcon:false})",
 ]){
  const html=vm.runInContext(expression,context);
  assert.match(html,/<option value="fixed" selected>Vaste kleur/);
  assert.match(html,/<option value="stops"\s*>Numeriek bereik/);
  assert.match(html,/<option value="matches"\s*>Kleur per waarde/);
 }
 assert.doesNotMatch(plain,/data-icon-values|Weergave per waarde/);
 const meter=vm.runInContext(`elementProps({type:'value',source:'sensor|temp',
  nativeMedia:{meter:{style:'ruler',min:0,max:10,marker:6}}})`,context);
 assert.match(meter,/data-meter-limit="marker"/);
 assert.match(meter,/Speciale indeling gebruiken/);
});

test('the action dropdown uses plain options with distinct names for the two navigation modes',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 for(const directory of ['../settings','../../standalone-studio/vendor/studio/settings']){
  const load=name=>require(path.join(__dirname,directory,name));
  const context=vm.createContext({
   document:{addEventListener(){}},editor:{kind:'screens',item:{id:'screen'}},
   studioT:value=>value,esc:value=>value,studioActionSource:()=>null,
   studioSourceBadges:()=>'',studioLockedSourceField:()=>'',studioActionLocked:()=>false,
   ButtonFaces:load('button-faces'),NumericActions:load('numeric-actions'),catalog:{devices:[]},
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,directory,'button-actions-ui.js'),'utf8'),context);
  const back=vm.runInContext("buttonActionEditor({actions:['back','none']},0)",context);
  const previous=vm.runInContext("buttonActionEditor({actions:['previous','none']},0)",context);
  assert.match(back,/<option value="back" selected>Terug naar herkomstpagina/);
  assert.match(previous,/<option value="other" selected>Vorige of volgende paneelpagina/);
  assert.match(previous,/<option value="previous" selected>Vorige pagina/);
  assert.match(back,/<option value="adjust"\s*>Waarde verhogen of verlagen/);
  assert.doesNotMatch(back,/<details|action-choice-hint|selectedcontent/);
  assert.match(back,/<option value="on"\s*>Apparaat inschakelen<\/option>/);
  assert.match(back,/<option value="page"\s*>Naar gekozen paneelpagina<\/option>/);
 }
});

test('the selected button copies to the opposite side with independent settings',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const clicks=new Map(),focus=[];
 const module={
  name:'Volume',left:'Harder',right:'Zachter',
  actions:['adjust|speaker|volume_set|20','adjust|speaker|volume_set|-15'],
  doubleActions:['next','none'],tripleActions:['none','previous'],holdSteps:[5,3],authenticationRequired:[true,false],
  topLabels:['Links','Rechts'],textsOn:['Aan','Uit'],icons:['sun','moon'],iconsOn:['moon','sun'],
  ledColors:[{on:'soft-blue'},{off:'bright-white'}],
  buttonLayouts:[{type:5,objects:[{type:'text',text:'Harder'}]},null],
 };
 const editor={kind:'modules',item:module,moduleSide:0,usageDrafts:[{measurement:{unit:'%'}},{}]};
 const context=vm.createContext({editor,structuredClone,studioT:text=>text,
  redrawEditorAt:target=>focus.push(target),document:{addEventListener:(event,handler)=>clicks.set(event,handler)}});
 vm.runInContext(fs.readFileSync(require.resolve('../settings/button-module-ui.js'),'utf8'),context);
 const copy=()=>clicks.get('click')({target:{closest:s=>s==='[data-copy-module-side]'?{}:null}});
 assert.match(vm.runInContext('moduleCopyButton()',context),/Kopieer naar rechts/);
 copy();
 assert.equal(module.right,'Harder');
 assert.deepEqual(module.actions,['adjust|speaker|volume_set|20','adjust|speaker|volume_set|20']);
 assert.deepEqual(module.holdSteps,[5,5]);
 assert.deepEqual(module.authenticationRequired,[true,true]);
 assert.deepEqual(module.doubleActions,['next','next']);
 assert.deepEqual(module.tripleActions,['none','none']);
 assert.deepEqual(module.ledColors,[{on:'soft-blue'},{on:'soft-blue'}]);
 module.buttonLayouts[1].objects[0].text='Zachter';
 editor.usageDrafts[1].measurement.unit='dB';
 assert.equal(module.buttonLayouts[0].objects[0].text,'Harder');
 assert.equal(editor.usageDrafts[0].measurement.unit,'%');
 assert.equal(module.name,'Volume');
 assert.equal(editor.moduleSide,0);
 assert.equal(focus.at(-1),'[data-copy-module-side]');

 editor.moduleSide=1;
 module.right='Zachter';
 module.actions[1]='none';
 module.measurements=[null,{source:'sensor|measure_power',unit:'W'}];
 assert.match(vm.runInContext('moduleCopyButton()',context),/Kopieer naar links/);
 copy();
 assert.equal(module.left,'Zachter');
 assert.deepEqual(module.measurements[0],module.measurements[1]);
 assert.notEqual(module.measurements[0],module.measurements[1]);
});

for(const [name,root] of [['Homey','..'],['Desktop','../../standalone-studio/vendor/studio']]){
 test(name+' clears one button including its gestures, legacy rendering and LEDs',async()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const state=fixture(),module=state.modules[0];
  module.actions[1]='adjust|speaker|volume_set|5';
  module.holdSteps=[null,3];
  module.doubleActions=['none','next'];
  module.ledColors=[{on:'soft-blue',off:'soft-green'},{on:'warm-white',pulse:true}];
  module.icons=['sun','moon'];
  module.iconsOn=['sun','clock'];
  module.nativeViews=[null,{type:1,size:'auto',text:'Volgende',color:'#FFFFFF'}];
  const {compile,validateState}=require(root+'/lib/StudioCompiler');
  const oldLeft=Object.entries(compile(state,'a',{}).buttons[0][1]).filter(([key])=>key.startsWith('left'));
  const editor={kind:'modules',item:module,moduleSide:1,usageDrafts:[{}, {measurement:{source:'meter|measure_power'}}]};
  const handlers=new Map();
  const context=vm.createContext({editor,structuredClone,redrawEditorAt(){},
   ButtonFaces:require(root+'/settings/button-faces'),
   document:{addEventListener:(event,handler)=>handlers.set(event,handler)}});
  vm.runInContext(fs.readFileSync(require.resolve(root+'/settings/button-module-ui.js'),'utf8'),context);
  handlers.get('click')({target:{closest:selector=>selector==='[data-clear-module-side]'?{}:null}});
  assert.equal(module.right,'');
  assert.equal(module.buttonLayouts[1].fontFamily,'roboto');
  assert.equal(module.buttonLayouts[1].labelFontFamily,'roboto');
  assert.deepEqual([...module.topLabels],['KEUKEN','']);
  assert.deepEqual(module.actions,['toggle|lights|onoff','none']);
  assert.deepEqual(module.doubleActions,['none','none']);
  assert.equal(module.holdSteps[1],null);
  assert.equal(module.icons[1],null);
  assert.equal(module.iconsOn[1],null);
  assert.equal(module.nativeViews[1],null);
  assert.equal(Object.keys(editor.usageDrafts[1]).length,0);
  validateState(state);
  const button=compile(state,'a',{}).buttons[0][1];
  assert.deepEqual(Object.entries(button).filter(([key])=>key.startsWith('left')),oldLeft);
  assert.equal(button.rightTopText,'');
  assert.equal(button.rightOffText,'');
  assert.equal(button.rightOffSVG,'');
  assert.equal(button.rightFrontLEDOffColor,'#000000');
  assert.equal(button.rightWallLEDOnColor,'#000000');
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const compiled=await compileDesign(state,'a',{info:{firmware:'0.3.158',connectors:[{id:0,type:2},{id:1,type:1}]}});
  assert.equal(compiled.switches.length,1);
  const hardware={info:{firmware:'0.3.158',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const readSwitchStates=switches=>{
    assert.deepEqual(switches,compiled.switches);
    return new Map([[switches[0].source,true]]);
  };
  const expected=await compileDesign(state,'a',hardware,[],readSwitchStates);
  const worker=require(root+'/lib/native/CompileDesignInWorker');
  assert.deepEqual(await worker.compileDesign(state,'a',hardware,[],readSwitchStates),expected);
 });
}

test('status and revision reuse a small summary and a save immediately invalidates it',()=>{
 const {studio,store}=controller();
 studio.devices=()=>[];
 studio.device=()=>({});
 store.studioState=fixture();
 let reads=0;
 const read=studio.homey.settings.get;
 studio.homey.settings.get=key=>{if(key==='studioState')reads++;return read(key);};
 const first=studio.status();
 assert.equal(studio.sync.revision(),first.syncRevision);
 assert.equal(studio.status().syncRevision,first.syncRevision);
 assert.equal(reads,1);
 const edited=fixture();
 edited.modules[0].left='Other light';
 const saved=studio.save(edited,first.syncRevision);
 assert.notEqual(saved.syncRevision,first.syncRevision);
 assert.equal(studio.status().syncRevision,saved.syncRevision);
 assert.throws(()=>studio.save(edited,first.syncRevision),{code:'CONFIGURATION_CONFLICT'});
});
test('missing icons identify the page, library display or specific button without changing the draft',()=>{
  for(const root of ['..','../../standalone-studio/vendor/studio']){
    const {validateState}=require(root+'/lib/StudioDesignModel');
    const language=require(root+'/settings/studio-language');
    const state=fixture(),screen=state.screens[0],page=state.panels[0].pages[0];
    screen.name='Vandaag';
    const icon={type:'icon',icon:'car-battery-full',x:10,y:20,width:25};
    screen.elements.push(icon);
    validateState(state);
    icon.icon='future-car';
    const message='Onbekend icoon “future-car” op “Keuken → Weer → Vandaag”.';
    assert.throws(()=>validateState(state),{message});
    assert.equal(language.message(message,'en'),'Unknown icon “future-car” on “Keuken → Weer → Vandaag”.');
    assert.equal(icon.icon,'future-car');
    screen.elements.pop();
    state.screens.push({id:'extra',name:'Vandaag',elements:[icon]});
    assert.throws(()=>validateState(state),/future-car.*bibliotheekscherm.*Vandaag \(2\)/);
    state.screens.pop();
    state.modules[0].iconsOn=[null,'missing-on'];
    assert.throws(()=>validateState(state),/missing-on.*rechts.*Keuken → Weer → Licht/);
    delete state.modules[0].iconsOn;
    const object={...icon,x:0,y:0,width:80,height:80,size:'auto',color:'#FFFFFF'};
    page.defaultButton={left:'Test',actions:['none','none'],buttonLayouts:[{type:5,size:'auto',objects:[object]},null]};
    assert.throws(()=>validateState(state),/future-car.*standaardknop.*Keuken → Weer/);
    object.icon='audio-shuffle-on';
    validateState(state);
  }
});
