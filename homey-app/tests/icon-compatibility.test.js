'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const Icons=require('../settings/icon-library');
const CustomIcons=require('../settings/custom-icons');
const {compile}=require('../lib/StudioCompiler');

test('expanded library has distinct automation states and matched dimmer symbols',()=>{
  const down=Icons.get('dimmer-down'),up=Icons.get('brightness-up');
  assert(down.solid && up.solid);
  assert.equal(down.path.slice(0,down.path.lastIndexOf('M ')),up.path.slice(0,up.path.lastIndexOf('M ')));
  assert.notEqual(down.path,up.path);
  assert.equal(new Set(Icons.items.map(i=>i.id)).size,Icons.items.length);
  for(const [off,on] of [['bulb','bulb-on'],['music','music-off'],['radio','radio-off'],['speaker','speaker-off'],['alarm','alarm-active'],['window-open','window-closed'],['airco','airco-off'],['string-lights','string-lights-off'],['robot-vacuum','robot-vacuum-off'],['robot-mower','robot-mower-off'],['faucet','faucet-off'],['sprinkler','sprinkler-off'],['internet','internet-off'],['wifi','wifi-off']]){
    assert(Icons.get(off)&&Icons.get(on),off);
    assert.notEqual(Icons.get(off).path,Icons.get(on).path,off);
  }
  // The bulb body never jumps in size or position between on and off.
  assert(Icons.get('bulb-on').path.startsWith(Icons.get('bulb').path+' '));
  assert.notEqual(Icons.get('brightness-down').path,Icons.get('sun').path);
  assert.equal(new Set(['blinds','awning-half','awning-retracted'].map(id=>Icons.get(id).path)).size,3);
  for(const id of ['thunderstorm','cloud-snow','sleet','hail','fog','partly-cloudy','rain-heavy','christmas-tree','plant'])assert(Icons.get(id),id);
});

test('Homey starts without the icon catalogue and loads it on the first SVG request',()=>{
  const {execFileSync}=require('node:child_process');
  execFileSync(process.execPath,['-e',`
    const assert=require('node:assert/strict');
    const {EventEmitter}=require('node:events');
    const StudioRuntime=require('./lib/StudioRuntime');
    require('./api');
    const settings=Object.assign(new EventEmitter(),{
      get:()=>undefined,set:()=>{},getKeys:()=>[],
    });
    const card=()=>({registerRunListener(){},registerArgumentAutocompleteListener(){}});
    const homey=Object.assign(new EventEmitter(),{
      settings,
      cloud:{getHomeyId:async()=> 'a'.repeat(24),getLocalAddress:async()=> '192.0.2.1:80'},
      flow:{getActionCard:card,getConditionCard:card,getTriggerCard:card,getDeviceTriggerCard:card},
    });
    const app={homey,error:assert.fail};
    const runtime=app.runtime=new StudioRuntime(app);
    async function run(){
      try{
        await runtime.start();
        assert.equal(runtime.homeyId,'a'.repeat(24));
        const icons=require('./settings/icon-library');
        assert.equal(icons.buttonIcon({icons:['bulb']},0,false),'bulb');
        const assets=['icon-catalogue','bundled-icons','weather-icons']
          .map(name=>require.resolve('./settings/'+name));
        for(const file of assets)assert.equal(require.cache[file],undefined,file);
        assert.match(icons.svg('bulb'),/^<svg /);
        for(const file of assets)assert.ok(require.cache[file],file);
        assert.equal(icons.get('bulb'),icons.get('bulb'));
      }finally{
        await runtime.close();
      }
    }
    run().catch(error=>{console.error(error);process.exitCode=1;});
  `],{cwd:require('node:path').resolve(__dirname,'..'),timeout:10_000});
});

test('path icons stay below the recommended 2 kB and bundled SVGs pass Tiny validation',()=>{
  const browser={};
  const html=fs.readFileSync(require.resolve('../settings/index.html'),'utf8');
  const scripts=[...html.matchAll(/<script src="(weather-icons|custom-icons|bundled-icons|icon-catalogue|icon-library)\.js[?"]/g)];
  for(const [,script] of scripts)
    vm.runInNewContext(fs.readFileSync(require.resolve('../settings/'+script),'utf8'),browser);
  for(const icon of Icons.items){
    if(icon.svg){
      assert.equal(CustomIcons.validate(icon.svg),icon.svg,icon.id);
      for(const size of [48,96,320]){
        const svg=Icons.svg(icon.id,'#ffd35f',size);
        assert(svg.includes(`width="${size}" height="${size}"`),icon.id);
        assert.equal(svg,browser.IconLibrary.svg(icon.id,'#ffd35f',size),icon.id);
      }
      continue;
    }
    const paths=icon.artwork ? [...icon.artwork.matchAll(/<path d="([^"]+)"/g)].map(match=>match[1]) : [icon.path];
    assert(paths.length>0,icon.id);
    for(const path of paths){
      assert.match(path,/^M /,icon.id);
      const commands=path.match(/[a-z]/ig)||[];
      assert(commands.every(c=>['M','L','C','Z'].includes(c) || (c==='A' && ['audio-link','audio-unlink'].includes(icon.id))),icon.id);
      const segments=[...path.matchAll(/([MLCZA])([^MLCZA]*)/g)];
      for(const [,command,args] of segments){
        const numbers=args.trim()?args.trim().split(/\s+/).map(Number):[];
        assert.equal(numbers.length,{M:2,L:2,C:6,Z:0,A:7}[command],icon.id);
        assert(numbers.every(Number.isFinite),icon.id);
      }
    }
    for(const size of [48,96,320]){
      const svg=Icons.svg(icon.id,'#ffd35f',size);
      assert(Buffer.byteLength(svg)<2048,icon.id);
      assert(!svg.includes('height='),icon.id);
      assert.equal(svg,browser.IconLibrary.svg(icon.id,'#ffd35f',size),icon.id);
    }
  }
});

test('firmware bundles all current Studio vectors in stable wire-ID order',()=>{
  const {icons,extendedIcons}=require('../lib/native/catalog.json');
  const interior=Icons.items.filter(icon=>icon.minFirmware===97);
  assert.deepEqual([20,16,8],['Verlichting','Meubels','Kamers'].map(category=>
    interior.filter(icon=>icon.category===category).length));
  assert(Icons.items.every(icon=>Icons.categories.includes(icon.category)));
  assert.deepEqual(icons.slice(139,183),interior.map(icon=>icon.id));
  assert.deepEqual(icons.slice(183,194),Icons.items.filter(icon=>icon.minFirmware===129).map(icon=>icon.id));
  assert.deepEqual(icons.slice(194,197),Icons.items.filter(icon=>icon.minFirmware===155).map(icon=>icon.id));
  assert.equal(icons[197],'color-hue');
  const vectors=fs.readFileSync(require.resolve('../../native-v2/main/studio_icon_vectors.inc'),'utf8');
  const rows=vectors.trimEnd().split('\n').slice(1);
  assert.deepEqual(rows,[...icons,...extendedIcons].map((id,index)=>{
    const vector=Icons.svg(id,'#FFFFFF',24);
    const svg=Icons.get(id).svg ? vector : vector.replace(' viewBox=',' height="24" viewBox=');
    assert.equal((svg.slice(0,svg.indexOf('>')).match(/ height=/g)||[]).length,1,id);
    return `    ${index<icons.length?'':'['+(CustomIcons.FIRST_SLOT+CustomIcons.MAX_PANEL+index-icons.length)+'] = '}{${JSON.stringify(id)}, ${Icons.isMulticolor(id)}, ${JSON.stringify(svg)}},`;
  }));
});

test('new colored weather readings compile for both Studio clients with stable native IDs',async()=>{
  const ids=['uv-index','wind-speed','wind-direction','wind-gusts','humidity','pressure','visibility',
    'rain-chance','rainfall','sunrise','sunset'].map(id=>'weather-'+id);
  const state={version:1,screens:[{id:'s',name:'Weer',elements:ids.map((icon,i)=>(
    {type:'icon',icon,width:12,x:(i%6)*16,y:Math.floor(i/6)*25}))}],
  modules:[{id:'m',name:'Weer',left:'',right:'',icons:[ids[0],ids[1]],actions:['none','none']}],
  panels:[{id:'p',name:'Paneel',count:1,pages:[{id:'page',name:'Weer',screen:'s',modules:['m'],enabled:true}]}]};
  const hardware={info:{firmware:'0.3.128',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const desktop='../../standalone-studio/vendor/studio';
  const clients=['..',desktop];
  let expected;
  for (const client of clients) {
    const {compileDesign}=require(client+'/lib/native/CompileDesign');
    const library=require(client+'/settings/icon-library');
    const {icons}=require(client+'/lib/native/catalog.json');
    for (const [index,id] of ids.entries()) {
      assert.equal(icons[183+index],id);
      assert(library.isMulticolor(id));
      assert.equal(library.svg(id,'#123456'),Icons.svg(id));
      assert(new Set(library.svg(id).match(/#[0-9a-f]{6}/ig)).size>=2,id);
    }
    hardware.info.firmware='0.3.128';
    await assert.rejects(compileDesign(state,'p',hardware),/gekleurde weericoon.*0\.3\.129/);
    hardware.info.firmware='0.3.129';
    const {wire,customIconIds}=await compileDesign(state,'p',hardware);
    assert.deepEqual(customIconIds,[]);
    for (const id of ids) assert(wire.includes(icons.indexOf(id)),id);
    if (expected) assert.deepEqual(wire,expected);
    expected=wire;
  }
});

test('interior icons compile on the main screen and on button faces with supported firmware',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const {icons}=require('../lib/native/catalog.json');
  const elements=[
    {type:'icon',icon:'room-kitchen',width:20,x:0,y:0},
    {type:'text',text:'Bank',textIcon:'sofa',width:30,x:22,y:0},
    {type:'value',source:'lamp|dim',valueIcon:'lamp-floor',width:22,x:53,y:0},
    {type:'value',source:'lamp|dim',width:22,x:77,y:0,nativeMedia:{
      fallback:{icon:'lamp-pendant'},options:[{value:'1',icon:'lamp-desk'}],
    }},
  ];
  const state={version:1,screens:[{id:'s',name:'Scherm',elements}],
    modules:[{id:'m',name:'Verlichting',left:'Aan',right:'Uit',actions:['none','none'],
      icons:['lamp-ceiling',null],buttonLayouts:[null,{type:5,size:'auto',objects:[
        {type:'icon',icon:'chair',x:0,y:0,width:40,height:40,size:'auto',color:'#FFFFFF'},
      ]}]}],
    panels:[{id:'p',name:'Paneel',count:1,pages:[{id:'page',name:'Kamer',screen:'s',modules:['m'],enabled:true}]}]};
  const hardware={info:{firmware:'0.3.96',connectors:[{id:0,type:2},{id:1,type:1}]}};
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.99/);
  hardware.info.firmware='0.3.97';
  await compileDesign(state,'p',hardware);
  hardware.info.firmware='0.3.98';
  await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.99/);
  hardware.info.firmware='0.3.99';
  const {wire}=await compileDesign(state,'p',hardware);
  for(const id of ['room-kitchen','sofa','lamp-floor','lamp-pendant','lamp-desk','lamp-ceiling','chair'])
    assert(wire.includes(icons.indexOf(id)),id);
});

test('dimmer fills compile for older firmware and use stable native icon IDs on newer firmware',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const state={version:1,
    screens:[{id:'s',name:'Scherm',elements:[
      {type:'icon',icon:'brightness-up',width:20,x:0,y:0},
      {type:'text',text:'Dimmer',textIcon:'brightness-up',width:30,x:20,y:0},
      {type:'value',source:'dimmer|dim',width:25,x:50,y:0,nativeMedia:{
        fallback:{icon:'brightness-up'},options:[{value:'1',icon:'brightness-up'}],
      }},
    ]}],
    modules:[{id:'m',name:'Dimmer',left:'Aan',right:'Uit',topLabels:['Dimmer',''],
      actions:['toggle|dimmer|onoff','none'],icons:['dimmer-down',null],iconsOn:['brightness-up',null],
      iconColorsOn:['#FF8000',null],
      buttonLayouts:[null,{type:5,size:'auto',objects:[
        {type:'icon',icon:'brightness-up',x:0,y:0,width:40,height:40,size:'auto',color:'#FFFFFF'},
      ]}],
    }],
    panels:[{id:'p',name:'Paneel',count:1,pages:[{id:'page',name:'Pagina',screen:'s',modules:['m'],enabled:true}]}]};
  const hardware={info:{firmware:'0.3.85',connectors:[{id:0,type:2},{id:1,type:1}]}};
  const records=wire=>{
    const result=[];
    for(let offset=1;offset<wire.length;){
      const length=wire.readUInt32LE(offset+3);
      result.push({kind:wire[offset],data:wire.subarray(offset+7,offset+7+length)});
      offset+=7+length;
    }
    return result;
  };
  const old=records((await compileDesign(state,'p',hardware)).wire);
  const assets=old.filter(record=>record.kind===4).map(record=>record.data);
  assert.equal(assets.length,2,'older firmware receives both dimmer variants');
  for (const [asset,tint] of assets.map((data,index)=>[data,[0xFFFF,0xFC00][index]])) {
    const width=asset.readUInt16LE(0),height=asset.readUInt16LE(2);
    assert.equal(width,57);
    assert.equal(height,57);
    const pixel=(x,y)=>asset.readUInt16BE(4+2*(x*height+height-1-y));
    assert.equal(pixel(0,0),0x0862,'image corner matches the mini display background');
    assert.equal(pixel(28,3),tint,'opaque outline keeps the chosen color');
    assert.equal(pixel(28,46),0x0862,'space inside the dial remains the display background');
  }
  const {icons}=require('../lib/native/catalog.json');
  assert.deepEqual(icons.slice(136,139),['sync','brightness-up','dimmer-down']);
  hardware.info.firmware='0.3.88';
  const current=records((await compileDesign(state,'p',hardware)).wire);
  assert(!current.some(record=>record.kind===4), 'modern firmware uses bundled artwork');
  assert.equal(current.find(record=>record.kind===2).data[21],icons.indexOf('brightness-up'));
  assert(current.find(record=>record.kind===3).data.includes(
    Buffer.from([2,0,0,160,57,57,255,128,0,icons.indexOf('brightness-up')])
  ),'native alpha icon receives the same size and palette color');
  assert.equal(state.modules[0].iconsOn[0],'brightness-up');
});

test('temperature keeps its bulb, rounded tube and mercury line on screen and both button states',()=>{
  const path=Icons.get('temperature').path;
  assert.match(path,/^M 9 14 L 9 5 C /);
  assert.match(path,/15 5 L 15 14 C /);
  assert.match(path,/12 23 C /);
  assert.match(path,/9 14 M 12 7 L 12 18$/);
  const state={version:1,
    screens:[{id:'s',name:'Screen',elements:[{type:'icon',icon:'temperature',iconColor:'#ffd35f',width:30,x:0,y:0}]}],
    modules:[{id:'m',name:'Module',left:'',right:'',icons:['temperature',null],iconColors:['#ffd35f',null],actions:['none','none']}],
    panels:[{id:'p',name:'Panel',count:1,pages:[{id:'page',name:'Page',screen:'s',modules:['m'],enabled:true}]}]};
  const compiled=compile(state,'p',{});
  assert.equal(compiled.display.items[0].text,Icons.svg('temperature','#ffd35f',96));
  assert.equal(compiled.buttons[0][1].leftOnSVG,Icons.svg('temperature','#ffd35f'));
  assert.equal(compiled.buttons[0][1].leftOffSVG,Icons.svg('temperature','#ffd35f'));
});

test('weather icons keep their own palette from Studio through both panel compilers',async()=>{
  const sunny='weather-clear-day', storm='weather-thunderstorm', rain='weather-heavy-rain';
  const weather=Icons.items.filter(icon=>icon.category==='Weer in kleur');
  assert.equal(weather.filter(icon=>!icon.minFirmware).length,20);
  for(const icon of weather){
    const svg=Icons.svg(icon.id,'#ff00ff',240);
    assert.equal(svg,Icons.svg(icon.id,'#ffffff',240),icon.id);
    assert(new Set(svg.match(/#[0-9a-f]{6}/ig)).size>=2,icon.id);
  }

  const state={version:1,
    screens:[{id:'s',name:'Weer',elements:[
      {type:'icon',icon:sunny,iconColor:'#ff00ff',width:45,x:0,y:0},
      {type:'value',source:'station|condition',width:24,x:50,y:0,nativeMedia:{
        fallback:{icon:rain},options:[{value:'thunderstorm',icon:storm},{value:'rain',icon:rain}],
      }},
    ]}],
    modules:[{id:'m',name:'Weer',left:'',right:'',icons:[storm,rain],actions:['none','none']}],
    panels:[{id:'p',name:'Panel',count:1,pages:[{id:'page',name:'Weer',screen:'s',modules:['m'],enabled:true}]}]};
  const legacy=compile(state,'p',{});
  assert.equal(legacy.display.items[0].text,Icons.svg(sunny,'#ffffff',144));
  assert.equal(legacy.buttons[0][1].leftOffSVG,Icons.svg(storm));

  const {compileDesign}=require('../lib/native/CompileDesign');
  const hardware=firmware=>({info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
  await assert.rejects(compileDesign(state,'p',hardware('0.3.72')),/0\.3\.73/);
  state.screens[0].elements[1].nativeMedia.options[0].color='#ff00ff';
  const {wire,values}=await compileDesign(state,'p',hardware('0.3.73'));
  assert.equal(values.length,1);
  assert.equal(values[0].raw,true);
  assert(wire.length < 512);
  const records=[];
  for(let i=1;i<wire.length;){
    const [kind,page]=wire.subarray(i,i+2), length=wire.readUInt32LE(i+3);
    records.push({kind,page,data:wire.subarray(i+7,i+7+length)});
    i+=7+length;
  }
  assert(!records.some(record=>record.kind===4), 'weather art adds no image records');
  const {icons}=require('../lib/native/catalog.json');
  const screen=records.find(record=>record.kind===2&&record.page===1).data;
  const buttons=records.find(record=>record.kind===3&&record.page===1).data;
  assert(screen.includes(icons.indexOf(sunny)));
  assert(screen.includes(Buffer.of(12,...Buffer.from('thunderstorm'),2,icons.indexOf(storm))));
  assert(buttons.includes(icons.indexOf(storm)));
  assert(buttons.includes(icons.indexOf(rain)));

});

test('Homey preview renders the weather icon selected by the same raw value as the panel',()=>{
  const face={innerHTML:''};
  const weather={fallback:{icon:'cloud'},options:[{value:'overcast',icon:'weather-overcast'},{value:'clear',icon:'weather-clear-day'}]};
  const element={dataset:{previewSource:'station|recap',previewMedia:JSON.stringify({...weather,color:'#FFFFFF'})},
    querySelector:selector=>selector==='.display-media-face'?face:null};
  const document={addEventListener(){},querySelector:()=>({addEventListener(){}}),
    querySelectorAll:selector=>selector==='[data-preview-source]'?[element]:[]};
  const context=vm.createContext({document,setInterval(){},studioT:s=>s,IconLibrary:Icons,weather,configuration:{},
    MqttModel:require('../settings/mqtt-model'),DisplayModel:require('../settings/display-model'),
    DevicePages:require('../settings/device-pages'),refreshDevicePagePreviews(){},
    ColorPalette:require('../settings/color-palette'),SystemValues:{id:'studio-system'}});
  for (const name of ['studio.js','preview-actions.js'])
    vm.runInContext(fs.readFileSync(require.resolve(`../settings/${name}`),'utf8'),context);
  vm.runInContext(`
    catalog.devices=[{id:'station',name:'Weer',capabilities:[{id:'recap',title:'Weer',type:'enum',
      value:'overcast',values:[{id:'overcast',title:'Zwaar bewolkt'}]}]}];
    const item={type:'value',source:'ignored|source',nativeMedia:{...weather,source:'station|recap'},width:30,x:3,y:13};
  `,context);
  assert(Icons.get('weather-overcast'));
  assert(Icons.get('weather-clear-day'));
  const html=vm.runInContext('elementHTML(item)',context);
  assert.match(html,/data-preview-source="station\|recap"/);
  assert.match(html,/data:image\/svg\+xml/);
  assert(html.includes(encodeURIComponent(Icons.svg('weather-overcast','#FFFFFF'))));
  assert.doesNotMatch(html,/Zwaar bewolkt/);
  vm.runInContext("refreshActionPreviews({deviceId:'station',capabilityId:'recap',value:'clear'})",context);
  assert(face.innerHTML.includes(encodeURIComponent(Icons.svg('weather-clear-day','#FFFFFF'))));
  vm.runInContext("refreshActionPreviews({deviceId:'station',capabilityId:'recap',value:'unknown'})",context);
  assert(face.innerHTML.includes(encodeURIComponent(Icons.svg('cloud','#FFFFFF'))));
  vm.runInContext(`
    state={palette:ColorPalette.defaults()};
    state.palette.find(color=>color.id==='warm-white').color='#123456';
    item.nativeMedia.options=[
      {value:'overcast',icon:'weather-overcast',colorId:'warm-white'},
      {value:'hidden',hidden:true},{value:'warn',mode:'text',text:'Waarschuwing'}
    ];
    item.nativeMedia.fallback={mode:'text'};
    catalog.devices[0].capabilities[0].value='overcast';
  `,context);
  const tinted=vm.runInContext('elementHTML(item)',context);
  const coloredSVG=Icons.svg('weather-overcast');
  assert(!coloredSVG.includes('#123456'));
  assert(tinted.includes(encodeURIComponent(coloredSVG)));
  for(const [value,expected] of [['hidden',''],['warn','Waarschuwing'],['unknown','unknown']]){
    const actual=vm.runInContext(`previewMediaHTML(item.nativeMedia,{value:${JSON.stringify(value)}},'#FFFFFF')`,context);
    if(!expected)assert.equal(actual,'');
    else assert(actual.includes(expected));
  }
});

test('display rules compile per-icon palette colors, custom text, and hidden values',async()=>{
  const {compileDesign}=require('../lib/native/CompileDesign');
  const ColorPalette=require('../settings/color-palette');
  const state={version:1,palette:ColorPalette.defaults(),
    screens:[{id:'s',name:'Scherm',elements:[
      {type:'value',source:'station|condition',width:24,x:50,y:0,nativeMedia:{
        fallback:{mode:'text'},
        options:[
          {value:'warning',icon:'sun',colorId:'warm-white'},
          {value:'offline',hidden:true},
          {value:'error',mode:'text',text:'Storing'},
        ],
      }},
    ]}],
    modules:[],
    panels:[{id:'p',name:'Panel',count:0,pages:[{id:'page',name:'Thuis',screen:'s',modules:[],enabled:true}]}]};
  const hardware=firmware=>({info:{connectors:[{id:0,type:2}],firmware}});
  await assert.rejects(compileDesign(state,'p',hardware('0.3.71')),/0\.3\.72/);
  const wire=async()=> (await compileDesign(state,'p',hardware('0.3.72'))).wire;
  const initial=await wire();
  const color=state.palette.find(color=>color.id==='warm-white');
  color.color='#123456';
  const changed=await wire();
  assert.notDeepEqual(initial,changed);
  assert(changed.includes(Buffer.from([4,require('../lib/native/catalog.json').icons.indexOf('sun'),0x12,0x34,0x56])));
  assert(changed.includes(Buffer.from([7,...Buffer.from('offline'),0])));
  assert(changed.includes(Buffer.from([5,...Buffer.from('error'),1,7,...Buffer.from('Storing')])));
  assert(changed.includes(Buffer.from([0x83,1,0])), 'text fallback displays the raw source value');
});

test('colour saturation keeps a fixed pink ramp and selects the directional icons on device modules', async () => {
  const ids = ['color-saturation','color-saturation-down','color-saturation-up'];
  const colours = ['#FFD0E8','#FFA6D5','#FF80C4','#FF59B2','#F6359E','#DC187D'];
  const capability = {id:'light_saturation',title:'Kleurverzadiging',type:'number',getable:true,setable:true};
  const device = {id:'lamp',name:'Lamp',capabilities:[capability]};
  let reference;
  for (const root of ['..','../../standalone-studio/vendor/studio']) {
    const library = require(root+'/settings/icon-library');
    const faces = require(root+'/settings/button-faces');
    const {compileDesign} = require(root+'/lib/native/CompileDesign');
    const pages = require(root+'/settings/device-pages');
    assert.equal(pages.lampModeIcon('saturation'),'color-saturation');
    assert.equal(pages.lampModeIcon('saturation',171),'humidity');
    assert.equal(pages.lampModeIcon('hue'),'color-hue');
    assert.equal(pages.lampModeIcon('hue',171),'color-saturation');
    assert(library.isMulticolor('color-hue'));
    for (const id of ids) {
      assert(library.isMulticolor(id));
      const svg = library.svg(id,'#123456');
      assert.equal(svg,library.svg(id,'#654321'));
      const dots = [...svg.matchAll(/<path d="([^"]+)" fill="(#[0-9A-F]+)"/g)];
      assert.deepEqual(dots.map(dot => dot[2]),colours);
      const radii = dots.map(([,path]) => {
        const [,centreX,,, , , rightX] = path.split(' ');
        return Number(rightX) - Number(centreX);
      });
      assert.deepEqual(radii.map(radius=>Math.round(radius*10)/10),[2.6,3.5,4.3,5.2,6.2,8]);
      assert(radii.every((radius,index) => index === 0 || radius > radii[index-1]));
      assert.equal(svg.includes('M 17.5 25 L 28.5 25'),id !== ids[0]);
      assert.equal(svg.includes('M 23 19.5 L 23 30.5'),id === ids[2]);
    }
    const draft = faces.deviceModuleDraft(device,capability,'adjust-pair','Keuken',text=>text);
    assert.deepEqual(draft.icons,ids.slice(1));
    assert.deepEqual(draft.actions,['adjust|lamp|light_saturation|-5','adjust|lamp|light_saturation|5']);
    const state = {version:1,screens:[{id:'s',name:'Scherm',elements:[{type:'icon',icon:ids[0],width:20,x:0,y:0}]}],
      modules:[{...draft,id:'m'}],panels:[{id:'p',name:'Paneel',count:1,pages:[{id:'page',name:'Thuis',screen:'s',modules:['m'],enabled:true}]}]};
    const hardware = {info:{firmware:'0.3.154',connectors:[{id:0,type:2},{id:1,type:1}]}};
    await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.155/);
    hardware.info.firmware = '0.3.155';
    const {wire,customIconIds} = await compileDesign(state,'p',hardware);
    assert.deepEqual(customIconIds,[]);
    if (reference) assert.deepEqual(wire,reference);
    reference = wire;
  }
});

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const dir of editions)test(dir+' exposes template defaults in visible picker categories and restores waste artwork',()=>{
  const library=require(dir+'/icon-library'),pages=require(dir+'/device-pages');
  const weather=require(dir+'/weather-templates'),waste=require(dir+'/waste-templates');
  const native=require('../lib/native/catalog.json');
  const visible=new Set(library.all().filter(item=>library.categories.includes(item.category)).map(item=>item.id));
  const defaults=[
    ...native.icons,...native.extendedIcons,...Object.values(pages.shortcutIcons),
    ...[...pages.heatIconGroups,...pages.mediaIconGroups].flatMap(group=>group.fields.map(field=>field.icon)),
    ...pages.coverIconGroups.flatMap(group=>group.fields.map(field=>field.device
      ?pages.coverStateIcon(field.device,field.id):pages.coverControlIcon(field.id))),
    ...weather.pageControls.map(field=>field.icon),
    ...pages.appearanceIconFields('weather').filter(key=>key.includes('-weather-')).map(key=>key.slice(key.indexOf('-')+1)),
    ...Object.values(pages.templateStyle({kind:'energy'}).energyFaces).map(face=>face.icon),
    'audio-link','audio-unlink','bed-stretch','radiator','status-dot','power-grid','target-temperature','energy-price',
    ...['down-left','down-right','up-left','up-right','down','up','charge','discharge'].map(direction=>'flow-'+direction),
    ...pages.incidentIconFields.map(field=>field.icon),waste.icon,
  ];
  for(const id of defaults.filter(Boolean))assert(visible.has(id),id);
  for(const largeText of [false,true]){
    const template={device:'test',largeText,appearance:{}};
    const options=()=>waste.elements(template,key=>key).filter(element=>element.wasteArtwork)[1].options;
    const original=options();
    assert.equal(original.length,7);
    for(const {value,svg} of original){
      const id='waste-'+value;
      assert(visible.has(id),id);
      assert.equal(svg,library.svg(id,'#ffffff',24));
      template.appearance[value+'Icon']='snow';
      assert.equal(options().find(item=>item.value===value).icon,'snow');
      template.appearance[value+'Icon']=id;
      assert.deepEqual(options(),original);
    }
  }
});
