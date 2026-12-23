'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');

for(const root of ['..','../../standalone-studio/vendor/studio']){
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const {validateState}=require(root+'/lib/StudioCompiler');
 const Pages=require(root+'/settings/device-pages');
 const Archive=require(root+'/lib/native/ConfigurationArchive');
 const hardware={info:{firmware:'0.3.164',connectors:[{id:0,type:2},...Array.from({length:3},(_,i)=>({id:i+1,type:1}))]}};
 const fixture=()=>{
  const devices=Array.from({length:10},(_,i)=>({id:'d'+i,name:'Lamp '+(i+1),status:`d${i}|onoff`,
   ...(i?{level:`d${i}|dim`}:{}),actions:[`toggle|d${i}|onoff`,i?`adjust|d${i}|dim|-5`:null,i?`adjust|d${i}|dim|5`:null]}));
  return {version:1,screens:[],modules:[],pageTemplates:[
   {id:'detail',name:'Lampdetail',kind:'detail',level:true},
   {id:'list',name:'Lampen',kind:'list',detail:'detail'}],
   panels:[{id:'p',name:'Panel',count:3,pages:[
    {id:'home',name:'Home',enabled:true,screen:null,modules:[],deviceLinks:[{page:'lights',device:'d6'},null,null,null,null,null,null,null]},
    {id:'lights',name:'Lampen',enabled:true,screen:null,modules:[],templateId:'list',returnPage:'home',devices},
   ]}]};
 };
 const records=bytes=>{
  const value=[];
  for(let i=1;i<bytes.length;){
   const length=bytes.readUInt32LE(i+3);
   value.push({kind:bytes[i],page:bytes[i+1],data:bytes.subarray(i+7,i+7+length)});
   i+=7+length;
  }
  return value;
 };

 test(root+' validates and dispatches media gestures for each player and layout',async()=>{
  const player={id:'a',name:'Audio',status:'a|speaker_playing',playingStatus:true,playback:true,icon:'speaker',
   level:'a|volume_set',actions:['toggle|a|speaker_playing',null,'on|a|speaker_prev','on|a|speaker_next',null,
   'adjust|a|volume_set|-3','adjust|a|volume_set|3']};
  const template={kind:'media',id:'list',name:'Media',mediaGestures:['detail','play','pause','volume'],
   mediaLayout:{slots:['next','toggle',null,'favorites','groups'],start:'last'}};
  const state=fixture(),panel=state.panels[0];
  delete panel.pages[0].deviceLinks;
  state.pageTemplates=[template];
  panel.pages[1].devices=[player];
  assert.equal(Pages.check(state),'');
  assert.equal(Pages.mediaStart(template.mediaLayout,'groups',true,false),'toggle');
  assert.equal(Pages.mediaStart(template.mediaLayout,'favorites',true,false),'favorites');
  assert.deepEqual(Pages.mediaDetailKeys(panel,template.mediaLayout),[4,6,null,3,7,1,2]);
  assert.equal(Pages.action(panel,128,3,2,242),'on|a|speaker_playing');
  assert.equal(Pages.action(panel,128,3,2,243),'off|a|speaker_playing');
  assert.equal(Pages.action(panel,128,3,2,245),'on|a|speaker_next');
  assert.equal(Pages.action(panel,128,1,2,242),null);
  assert.equal(Pages.action(panel,101,3,2,242),null);
  assert.equal(Pages.mediaGroupDeviceAction({...player,groups:[{}]},panel,3,243),'media-group-control|a|speaker_playing|pause|');
  const ha={...player,actions:['media-toggle|ha|media_playing.media_player.test',...player.actions.slice(1)]};
  assert.equal(Pages.overviewShortcutAction(ha,242),'media-play|ha|media_playing.media_player.test');
  for(const slots of [[],[null],['toggle','toggle'],['bad']])
   assert.equal(Pages.validMediaSettings({...template,mediaLayout:{slots,start:'last'}}),false);
  assert.equal(Pages.validMediaSettings({...template,mediaGestures:['volume','play','pause','volume']}),false);
  const compile=firmware=>compileDesign(state,'p',{info:{...hardware.info,firmware}});
  await assert.rejects(compile('0.3.369'),/0.3.370/);
  template.appearance=Object.fromEntries(Pages.appearanceIconFields('media').map(key=>[key,'snow']));
  const result=await compile('0.3.370');
  const wire=records(result.wire).find(entry=>entry.kind===15).data;
  assert.ok(wire[3]&1);
  assert.deepEqual([...wire.subarray(14,24)],[1,3,4,11,3,0,255,1,4,5]);
 });

 test(root+' compiles independent media button text and icon colours without adding status bindings',async()=>{
  const state=fixture(),panel=state.panels[0];
  const template={kind:'media',id:'list',name:'Media'};
  state.pageTemplates=[template];
  delete panel.pages[0].deviceLinks;
  panel.pages[1].devices=[{id:'a',name:'Woonkamer linkerzijde',status:'a|speaker_playing',playingStatus:true,playback:true,
   icon:'speaker',actions:['toggle|a|speaker_playing',null,null,null,null,null,null]}];
  const compile=()=>compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.374'}});
  const original=await compile();
  template.appearance={keyTextId:'bright-green',keyIcon:'#654321',keyTextOn:'#ABCDEF',keyIconOn:'#123456',keyIconOff:'#239876'};
  assert.equal(Pages.check(state),'');
  const colored=await compile();
  assert.deepEqual(colored.values,original.values);
  const bytes=records(colored.wire).find(entry=>entry.kind===15).data;
  for(const hex of ['00ff00','654321','abcdef','123456','239876'])assert.ok(bytes.includes(Buffer.from(hex,'hex')),hex);
  delete template.appearance.keyIconOn;
  delete template.appearance.keyIconOff;
  const textOnly=await compile();
  assert.ok(textOnly.wire.includes(Buffer.from('abcdef','hex')));
  template.appearance.keyIconOnId='missing';
  assert.match(Pages.check(state),/kleuren/);
  delete template.appearance;
  assert.deepEqual((await compile()).wire,original.wire);
 });

 test(root+' keeps each saved media step and validates the template default',()=>{
  const [player]=Pages.mediaDevices([{id:'ha',name:'Media',capabilities:[
   {id:'state.media_player.sonos',title:'Sonos',getable:true},
   {id:'volume_set.media_player.sonos',type:'number',getable:true,setable:true},
  ]}],true);
  const old=Pages.withMediaVolumeStep(player,5);
  const state=fixture();
  const template={id:'list',name:'Multimedia',kind:'media',volumeStep:4};
  state.pageTemplates=[template];
  const [panel]=state.panels;
  delete panel.pages[0].deviceLinks;
  const page=panel.pages[1];
  page.devices=[old];
  assert.equal(Pages.check(state),'');
  const reopened=JSON.parse(JSON.stringify(page)).devices[0];
  assert.equal(Pages.mediaVolumeStep(reopened),5);
  const updated=Pages.withMediaVolumeStep(reopened,2);
  assert.deepEqual(updated.actions.slice(5),[
   'adjust|ha|volume_set.media_player.sonos|-2',
   'adjust|ha|volume_set.media_player.sonos|2',
  ]);
  assert.deepEqual(updated.actions.slice(0,5),reopened.actions.slice(0,5));
  assert.equal(Pages.mediaVolumeStep(old),5);
  assert.equal(Pages.mediaVolumeStep(player),3);
  assert.equal(Pages.mediaVolumeStep({...player,actions:[...player.actions.slice(0,5),null,null]}),undefined);
  for(const invalid of [0,101,2.5,'3',null]){
   template.volumeStep=invalid;
   assert.equal(Pages.check(state),Pages.mediaVolumeStepError);
   assert.throws(()=>Pages.withMediaVolumeStep(player,invalid),{message:Pages.mediaVolumeStepError});
  }
 });
 test(root+' validates existing private incident categories only on their shared page',()=>{
  const state=fixture();
  const panel=state.panels[0];
  state.pageTemplates.push({id:'alerts',name:'Storingen',kind:'incidents'});
  const alerts={id:'incidents',name:'Storingen',enabled:true,screen:null,modules:[],
   templateId:'alerts',incidentCategories:['mqtt:pomp']};
  panel.pages.push(alerts);
  assert.match(Pages.check(state),/meldingscategorieën/);
  const sharedIncidentCategories=new Map([[alerts.id,['mqtt:pomp']]]);
  assert.equal(Pages.check(state,{sharedIncidentCategories}),'');
  alerts.incidentCategories=['mqtt:nieuwe-bron'];
  assert.match(Pages.check(state,{sharedIncidentCategories}),/meldingscategorieën/);
 });

 test(root+' compiles one slot for a mixed lighting group and dispatches explicit on/off per member',async()=>{
  const state=fixture();
  const [panel]=state.panels;
  const [home,lights]=panel.pages;
  const mqtt=require(root+'/settings/mqtt-model');
  const foreign={id:'ha-device:room|onoff.light.desk',status:'ha-device:room|onoff.light.desk',
   name:'Bureaulamp',actions:[mqtt.encode({broker:'ha-api',topic:'light.desk',payload:'toggle',event:'click'}),null,null]};
  const template={id:'list',kind:'lamp',name:'Lampen',overview:'status',controls:Pages.defaultLampControls,
   fields:Pages.defaultLampFields};
  state.pageTemplates=[template];
  lights.devices=Pages.lampDevices(template,[lights.devices[0],foreign,lights.devices[6]]);
  lights.deviceGroups=[{id:'garden',name:'Tuin',members:['d0',foreign.id]}];
  home.deviceLinks[0]={page:lights.id,device:foreign.id};
  assert.equal(Pages.check(state),'');
  assert.deepEqual(Pages.overviewDevices(lights).map(item=>item.name),['Tuin','Lamp 7']);
  const context=Pages.WIDE_DEVICE_CONTEXT;
  const tile=Pages.deviceEntry(panel,context,2);
  assert.equal(tile.id,'garden');
  assert.equal(Pages.deviceEntry(panel,context+1,2).id,'d6');
  assert.equal(Pages.deviceEntry(panel,101,2).id,'garden');
  assert.equal(Pages.overviewDeviceIndex(lights,foreign.id),0);
  assert.throws(()=>Pages.deviceCommands(tile,panel,3,19),/schakelstand/);
  for(const [code,button,expected] of [[9,1,'off'],[10,2,'on'],[19,3,'off']]){
   const commands=Pages.deviceCommands(tile,panel,button,code,true);
   assert.equal(commands[0].action,expected+'|d0|onoff');
   assert.equal(mqtt.decode(commands[1].action).payload,'turn_'+expected);
  }
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.304'}});
  const wire=records(compiled.wire);
  const bytes=wire.find(row=>row.kind===15).data;
  assert(bytes.includes(Buffer.from('Tuin')));
  assert(!bytes.includes(Buffer.from('TUIN')));
  assert.equal(bytes.readUInt16LE(10),2);
  assert.deepEqual([...wire.find(row=>row.kind===16).data.subarray(0,3)],[2,1,0]);
  assert(compiled.values.some(row=>row.source===foreign.status));
  lights.deviceGroups[0].members.push('d0');
  assert.match(Pages.check(state),/geldige groepen/);
 });

 test(root+' validates and compiles page-wide lamp actions independently of the group leader',async()=>{
  const state=fixture(),[panel]=state.panels,[home,page]=panel.pages;
  const template={id:'list',kind:'lamp',name:'Lights',overview:'status',controls:Pages.defaultLampControls,
   fields:[],lampGestures:['detail','on','hueUp','dim']};
  state.pageTemplates=[template];
  home.deviceLinks[0]=null;
  page.devices=Pages.lampDevices(template,page.devices.slice(0,2));
  page.devices[1].hue='d1|light_hue';
  page.deviceGroups=[{id:'g',name:'Pair',members:['d0','d1']}];
  const [tile]=Pages.overviewDevices(page);
  assert.equal(Pages.check(state),'');
  assert.deepEqual(Pages.lampGestures({}),['detail','toggle','none','dim']);
  assert.deepEqual(Pages.lampGestures({lampPress:'toggle'}),['toggle','toggle','none','none']);
  assert.equal(Pages.lampPressAllowed(template,panel,3,235),true);
  assert.equal(Pages.lampPressAllowed(template,panel,3,234),false);
  assert.equal(Pages.lampPressAllowed(template,panel,2,235),false);
  for(const [choice,code] of [['off',230],['on',231],['dim',232],['hue',234],['tint',236],['saturation',238],['toggle',240]]){
   assert.equal(Pages.lampPressCode(choice),code);
   if(code>=232&&code<240)assert.equal(Pages.lampPressCode(choice,true),code+1);
  }
  assert.deepEqual(Pages.lampPressCommands(tile,235).map(c=>c.action),['adjust|d1|light_hue|'+15/360]);
  assert.deepEqual(Pages.lampPressCommands(tile,233).map(c=>c.action),['adjust|d1|dim|5']);
  assert.deepEqual(Pages.lampPressCommands(tile,231).map(c=>c.action),['on|d0|onoff','on|d1|onoff']);
  assert.equal(Pages.lampPressCommands(tile,236).length,0);
  assert.equal(Pages.lampPressCommands(tile,240,true)[1].action,'off|d1|onoff');
  const {decodeInput}=require(root+'/lib/native/PanelActions');
  const event=Buffer.alloc(13);event.set([2,3,235]);
  assert.equal(decodeInput(event).code,235);
  assert.equal(decodeInput(event.subarray(0,11)),null);
  event[1]=1;assert.equal(decodeInput(event),null);
  const compile=firmware=>compileDesign(state,'p',{info:{...hardware.info,firmware}});
  await assert.rejects(compile('0.3.368'),/0.3.369/);
  const bytes=records((await compile('0.3.369')).wire).find(r=>r.kind===15).data;
  assert.equal(bytes[3]&2,2);
  assert.deepEqual([...bytes.subarray(14,18)],[1,5,9,14]);
  assert.equal(bytes[18+14],15);
  for(const bad of [[],['detail','on','dim','dim'],['off','none','none','junk'],Array(4),null]){
   template.lampGestures=bad;
   assert.match(Pages.check(state),/knopacties/);
  }
 });

 test(root+' translates a group control by media slot, covering intent and heating mode',()=>{
  const member=(id,fields)=>({id,name:id,...fields});
  const mediaA=member('a',{actions:['toggle|a|speaker_playing',null,null,'on|a|speaker_next',null,'adjust|a|volume_set|-5','adjust|a|volume_set|5']});
  const mediaB=member('b',{actions:['toggle|b|speaker_playing',null,null,null,null,'adjust|b|volume_set|-5','adjust|b|volume_set|5']});
  const coverA=member('a',{coverType:'shutter',actions:['cover|a|state|open','cover|a|state|close',null,null]});
  const coverB=member('b',{coverType:'shutter',actions:['cover|b|state|close','cover|b|state|open',null,null]});
  const heatA=member('a',{target:'a|target_temperature',measured:'a|measure_temperature',step:.5,
   modes:[{source:'a|thermostat_mode',value:'heat'},{source:'a|onoff',value:'off',power:true}]});
  const heatB=member('b',{target:'b|target_temperature',measured:'b|measure_temperature',step:1,
   modes:[{source:'b|climate_mode',value:'heat'},{source:'b|onoff',value:'off',power:true}]});
  const commands=(a,b,action)=>Pages.groupCommands({...a,groupMembers:[a,b]},action).map(item=>item.action);
  assert.deepEqual(commands(mediaA,mediaB,mediaA.actions[3]),[mediaA.actions[3]]);
  assert.deepEqual(commands(mediaA,mediaB,mediaA.actions[5]),[mediaA.actions[5],mediaB.actions[5]]);
  assert.deepEqual(commands(coverA,coverB,coverA.actions[0]),[coverA.actions[0],coverB.actions[0]]);
  assert.deepEqual(commands(heatA,heatB,'adjust|a|target_temperature|-0.5'),['adjust|a|target_temperature|-0.5','adjust|b|target_temperature|-1']);
  assert.deepEqual(commands(heatA,heatB,'heat-mode|a|thermostat_mode|heat'),['heat-mode|a|thermostat_mode|heat','heat-mode|b|climate_mode|heat']);
  assert.deepEqual(commands(heatA,heatB,'off|a|onoff'),['off|a|onoff','off|b|onoff']);
 });

 test(root+' binds multimedia by device, with separate side-volume events',async()=>{
  const caps=(...ids)=>ids.map(id=>({id,getable:true,setable:true,type:id==='volume_set'?'number':'boolean'}));
  const longName='Televisie in de woonkamer beneden';
  const devices=Pages.mediaDevices([
   {id:'node',name:'NODE',class:'speaker',capabilities:caps('speaker_playing','speaker_next','speaker_prev','volume_set','speaker_track')},
   {id:'tv',name:longName,class:'socket',virtualClass:'tv',capabilities:caps('onoff','volume_set')},
   {id:'lamp',name:'Lamp',class:'light',capabilities:caps('onoff')},
  ],false);
  assert.equal(devices.length,2);
  assert.equal(devices[1].actions[2],null);
  assert.deepEqual(devices.map(Pages.mediaVolumeStep),[3,3]);
  const state=fixture();
  state.pageTemplates=[{id:'list',name:'Multimedia',kind:'media'}];
  const [panel]=state.panels;
  delete panel.pages[0].deviceLinks;
  panel.pages[1].devices=[Pages.withMediaVolumeStep(devices[0],2),devices[1]];
  panel.pages[1].name='Multimedia';
  assert.equal(Pages.check(state),'');
  assert.equal(Pages.action(panel,101,3,2),'toggle|node|speaker_playing');
  assert.equal(Pages.action(panel,101,5,2),'on|node|speaker_prev');
  assert.equal(Pages.action(panel,101,2,2,28),'adjust|node|volume_set|2');
  assert.equal(Pages.action(panel,102,1,2,28),'adjust|tv|volume_set|-3');
  const repeat=Pages.MEDIA_VOLUME_REPEAT;
  assert.equal(Pages.action(panel,101,2,2,repeat),'adjust|node|volume_set|2');
  assert.equal(Pages.action(panel,102,1,2,repeat),'adjust|tv|volume_set|-3');
  assert.equal(Pages.action(panel,101,3,2,repeat),null);
  const {decodeInput}=require(root+'/lib/native/PanelActions');
  assert.equal(decodeInput(Buffer.from([2,2,repeat,1,0,0,0,1,0,0,0])),null);
  assert.deepEqual(decodeInput(Buffer.from([2,2,repeat,1,0,0,0,1,0,0,0,0,0])),
   {page:2,button:2,code:repeat,context:Pages.WIDE_DEVICE_CONTEXT});
  assert.equal(Pages.action(panel,102,5,2),null);
  await assert.rejects(compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.175'}}),/0\.3\.176/);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.176'}});
  const data=records(compiled.wire).find(entry=>entry.kind===15).data;
  assert.deepEqual([...data.subarray(0,10)],[6,1,2,1,3,4,5,6,7,8]);
  assert.equal(data[13],109);
  const cardNames=(slot,value)=>{
   const card=Pages.lampCard(slot);
   const {label,lines}=Pages.mediaOverviewCardLabel(value);
   return lines.map((_,line)=>{
    const geometry=Buffer.alloc(9);
    geometry[0]=1;
    [card.x+label.x,card.y+label.y+line*label.height,label.width,label.height]
     .forEach((item,index)=>geometry.writeUInt16LE(item,1+2*index));
    const index=data.indexOf(geometry);
    assert(index>=0,'overview name object is encoded');
    assert.equal(data.readUInt16LE(index+9)&0x3fff,label.size);
    const length=data[index+14];
    return data.toString('utf8',index+15,index+15+length);
   });
  };
  assert.deepEqual(cardNames(0,'NODE'),['NODE']);
  assert.deepEqual(cardNames(1,longName),['Televisie in de','woonkamer beneden']);
  assert(Pages.mediaOverviewCardLabel(longName).label.size<20);
  assert(compiled.values.some(value=>value.source==='node|speaker_track'));
 });

 test(root+' encodes the larger player tile and two left-aligned lines with playback and power colours',async()=>{
  const state=fixture(),[home,page]=state.panels[0].pages;
  delete home.deviceLinks;
  state.pageTemplates=[{id:'list',name:'Audio',kind:'media',appearance:{on:'#123456',off:'#789ABC'}}];
  page.devices=Pages.mediaDevices([{id:'speaker',name:'Woonkamer links',class:'speaker',
   capabilities:[{id:'speaker_playing',type:'boolean',getable:true,setable:true}]}],false);
  assert.equal(page.devices.length,1);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.376'}});
  const data=records(compiled.wire).find(entry=>entry.kind===15).data;
  const tile=Pages.lampCard(0);
  assert(data.includes(Buffer.of(2,tile.x+8,0,tile.y+9,0,28,0,28,0,28,0)));
  const off=Buffer.from('789abc','hex'),on=Buffer.from('123456','hex');
  const icon=data.indexOf(Buffer.concat([Buffer.of(5,7,24,32,32,32),off]));
  assert(icon>=0);
  const id=data.subarray(icon+9,icon+(data[icon+9]?10:12));
  const scale=Buffer.concat([id,Buffer.of(0x82,7),Buffer.from('Playing'),on,Buffer.of(2),Buffer.from('On'),on]);
  for(const [name,y] of [['Woonkamer',16],['links',40]]){
   const start=data.indexOf(Buffer.concat([Buffer.from(name),scale]));
   assert(start>0,name);
   assert.deepEqual(data.subarray(start-13,start-4),Buffer.concat([Buffer.of(0xb1,45,y,110,24,23),off]));
   assert.equal(data[start-4],3);
  }
 });

 test(root+' balances slash-separated names before measuring all overview sheets',()=>{
  const name='STK1 - Audio/TV Keuken';
  const names=['Hal','TV','Audio','Eetkamer','Gezinskamer-TV','Radio','Versterker',
   'Slaapkamer','Slaapkamer','Woonkamer',name,'TV Keuken'];
  for(const kind of ['media','lamp','cover','heat']){
   const single=Pages.deviceOverviewButtonLayout(name,kind);
   assert.deepEqual(single.lines,['STK1 - Audio/','TV Keuken']);
   assert.equal(single.label.size,20);
   const faces=Pages.overviewButtonLayouts(names,kind);
   assert.deepEqual(faces.get(name).lines,single.lines);
   for(const face of faces.values())assert.equal(face.label.size,19);
   assert.deepEqual(Pages.deviceOverviewButtonLayout('TV/AV',kind).lines,['TV/AV']);
  }
 });

 test(root+' measures all sheets once and mirrors only the physical right side',async()=>{
  const names=['Hal','Keuken','Badkamer','Berging','Woonkamer links'];
  for(const kind of ['lamp','heat','media','cover']){
   for(const position of [undefined,'top','bottom']){
    const layouts=Pages.overviewButtonLayouts(names,kind,position);
    const smallest=Math.min(...names.map(name=>Pages.deviceOverviewButtonLayout(name,kind,position).label.size));
    const captions=[{size:18},{size:32}];
    const mixed=Pages.overviewButtonLayouts(names,kind,position,captions);
    for(const face of mixed.values())assert.equal(face.label.size,Math.min(smallest,18));
    assert.deepEqual(captions.map(label=>label.size),[Math.min(smallest,18),Math.min(smallest,18)]);
    assert.equal(layouts.size,names.length);
    for(const [name,left] of layouts){
     const right=Pages.buttonSide(left,true);
     assert.equal(left.label.size,smallest);
     assert.equal(right.label.size,smallest);
     assert.equal(left.lines.join(' '),name);
     assert.deepEqual(right.lines,left.lines);
     assert.equal(left.icon.x+right.icon.x+right.icon.width,160);
     assert.equal(left.label.x+right.label.x+right.label.width,160);
     if(!position){
      assert(right.label.x+right.label.width<right.icon.x);
      assert.equal(right.label.y*2+right.label.height*right.lines.length,80);
     }
    }
   }
  }
  const state=fixture(),[home,page]=state.panels[0].pages;
  home.deviceLinks[0]=null;
  const template={id:'list',kind:'lamp',name:'Lights',overview:'status',controls:Pages.defaultLampControls,fields:[]};
  state.pageTemplates=[template];
  page.devices=Pages.lampDevices(template,names.map((name,i)=>({...page.devices[i],name})));
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.379'}});
  const data=records(compiled.wire).find(entry=>entry.kind===15).data;
  for(const [i,name] of names.entries()){
   const right=i%2===1;
   const face=Pages.deviceOverviewButtonLayout(name,'lamp',undefined,right,23);
   for(const [row,line] of face.lines.entries()){
    const start=data.lastIndexOf(Buffer.from(line));
    assert(start>=13,line);
    assert.deepEqual(data.subarray(start-13,start-7),Buffer.of(right?0xf1:0xb1,right?5:45,face.label.y+row*24,110,24,23));
   }
  }
  assert(data.includes(Buffer.of(5,121,24,32,32,32)));
 });
 test(root+' grows short template labels and preserves available icon space on both sides',()=>{
  for(const position of ['top','bottom']){
   const short=Pages.templateButtonLayout('Aan',position);
   const long=Pages.templateButtonLayout('Raambekleding',position);
   assert.equal(short.label.size,32);
   assert(short.label.size>long.label.size&&long.label.size>20);
   for(const {icon,label} of [short,long,Pages.templateButtonLayout('W'.repeat(24),position)]){
    assert(icon.y>=0&&icon.y+icon.height<=80&&label.y>=0&&label.y+label.height<=80);
    assert(position==='top'?label.y+label.height<=icon.y:icon.y+icon.height<=label.y);
    assert(icon.size>=44&&icon.size<=48);
   }
  }
  for(const kind of ['lamp','heat','media','cover']){
   assert.equal(Pages.deviceOverviewButtonLayout('Berging',kind).label.size,36);
   const two=Pages.deviceOverviewButtonLayout('Buiten Bar',kind);
   assert.deepEqual(two.lines,['Buiten','Bar']);
   assert.equal(two.label.size,33);
   assert.equal(two.label.y*2+two.label.height*2,80);
  }
 });
 test(root+' fits overview device names below the corner icon',()=>{
  const short=Pages.deviceOverviewButtonLayout('Zolder');
  assert.deepEqual(short.lines,['Zolder']);
  assert.equal(short.label.size,38);
  assert(short.icon.x<short.label.width/2);
  const medium=Pages.deviceOverviewButtonLayout('Slaapkamer voorzijde');
  assert.deepEqual(medium.lines,['Slaapkamer','voorzijde']);
  assert.equal(medium.label.size,28);
  for(const [name,expected] of [
   ['Bluesound NODE',['Bluesound','NODE']],
   ['Gezinskamer-tv',['Gezinskamer-','tv']],
   ['Master Bedroom',['Master','Bedroom']],
  ])assert.deepEqual(Pages.deviceOverviewButtonLayout(name).lines,expected);
  const reduced=Pages.deviceOverviewButtonLayout('Televisie in de woonkamer beneden');
  assert.equal(reduced.lines.join(' '),'Televisie in de woonkamer beneden');
  assert(reduced.label.size<25);
  const long=Pages.deviceOverviewButtonLayout('É'.repeat(140));
  assert.equal(long.lines.length,2);
  assert(long.lines.at(-1).endsWith('…'));
  assert(long.lines.every(line=>Buffer.byteLength(line)<=48));
  const lamp=Pages.deviceOverviewButtonLayout('Buitenverlichting voorzijde','lamp');
  assert.deepEqual(lamp.lines,['Buitenverlichting','voorzijde']);
  assert.equal(lamp.icon.size,32);
  for(const name of ['Buiten Jasper','Carport midden','Spotjes']){
   const {icon,label,lines}=Pages.deviceOverviewButtonLayout(name,'lamp');
   assert.deepEqual(lines,name.split(' '));
   assert.equal(label.size,lines.length===1?36:33);
   assert(icon.x+icon.width<label.x);
   assert.equal(label.y*2+label.height*lines.length,80);
   assert.equal(icon.y*2+icon.height,80);
  }
  assert.equal(short.icon.size,21);
  for(const {icon,label,lines} of [short,medium,long]){
   assert(icon.y+icon.height<=label.y);
   assert(label.y+label.height*lines.length<=80);
  }
 });
 test(root+' fits lamp button names above the icon without changing short names',()=>{
  const short=Pages.lampButtonLabel('Barlampen');
  assert.deepEqual(short.lines,['Barlampen']);
  assert.equal(short.size,32);
  assert.equal(short.iconSize,44);
  const label=Pages.lampButtonLabel('Buiten spotjes woonkamer');
  assert.deepEqual(label.lines,['Buiten spotjes','woonkamer']);
  assert.equal(label.size,18);
  assert(label.iconY>=1+label.lines.length*label.lineHeight);
  assert(label.iconY+label.iconSize<=75);
  const long=Pages.lampButtonLabel('M'.repeat(140));
  assert.equal(long.lines.length,3);
  assert.equal(long.size,16);
  assert(long.lines.at(-1).endsWith('…'));
  assert(long.lines.every(line=>Buffer.byteLength(line)<=48));

  const shortLamp=Pages.lampButtonLabel('Barlampen',true);
  const longLamp=Pages.lampButtonLabel('Buiten spotjes woonkamer',true);
  const clippedLamp=Pages.lampButtonLabel('É'.repeat(96),true);
  assert.deepEqual(shortLamp.lines,['BARLAMPEN']);
  assert.equal(shortLamp.size,30);
  assert.deepEqual(longLamp.lines,['BUITEN SPOTJES','WOONKAMER']);
  assert(longLamp.size>label.size);
  assert(clippedLamp.lines.at(-1).endsWith('…'));
  for(const lamp of [shortLamp,longLamp,clippedLamp]){
   assert(lamp.iconSize>=32&&lamp.iconY+lamp.iconHeight<=80);
   assert(lamp.iconY>=1+lamp.lines.length*lamp.lineHeight);
   assert(lamp.lines.every(line=>Buffer.byteLength(line)<=48));
  }
 });

 test(root+' compiles ten devices as one physical page and one shared detail layout',async()=>{
  const state=fixture();
  assert.equal(Pages.check(state),'');
  const compiled=await compileDesign(state,'p',hardware);
  assert.equal(compiled.pageCount,2);
  const data=records(compiled.wire);
  const list=data.find(entry=>entry.kind===15);
  assert.equal(list.page,2);
  assert.deepEqual([...list.data.subarray(0,10)],[1,1,10,3,3,4,5,6,7,8]);
  assert.equal(compiled.values.length,19);
  assert.deepEqual([...data.find(entry=>entry.kind===16).data.subarray(0,2)],[2,7]);
  assert.equal(Pages.action(state.panels[0],107,5,2),'adjust|d6|dim|5');
  assert.equal(Pages.action(state.panels[0],107,5,1),null);
  assert.equal(Pages.action(state.panels[0],101,5,2),null);
  await assert.rejects(compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.163'}}),/0\.3\.164/);
 });
 for(const [slots,perSheet] of [[[3],1],[[1,3],2],[[1,2,3],4]]) {
  test(root+' supports legacy and extended device lists on '+slots.length+' button bars',async()=>{
   const state=fixture();
   const [panel]=state.panels;
   panel.count=slots.length;
   panel.barSlots=slots;
   const [,page]=panel.pages;
   const copy=(index)=>({id:'n'+index,name:'Lamp '+(index+1),status:'n'+index+'|onoff',
    level:'n'+index+'|dim',actions:['toggle|n'+index+'|onoff','adjust|n'+index+'|dim|-5','adjust|n'+index+'|dim|5']});
   page.devices=Array.from({length:30},(_,i)=>copy(i));
   panel.pages[0].deviceLinks[0].device='n29';
   const info={...hardware.info,firmware:'0.3.165',connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]};
   const compiled=await compileDesign(state,'p',{info});
   const list=records(compiled.wire).find(entry=>entry.kind===15);
   const actions=Pages.layout(panel).actions;
   assert.equal(list.data[3],Math.ceil(30/perSheet));
   assert.equal(Pages.action(panel,100,actions[0],2),'toggle|n29|onoff');
   assert.equal(Pages.action(panel,98,actions[0],2),'toggle|n27|onoff');
   assert.equal(Pages.action(panel,98,2,2),null);
   if(slots.length>1)assert.equal(Pages.action(panel,100,actions[2],2),'adjust|n29|dim|5');
   await assert.rejects(compileDesign(state,'p',{info:{...info,firmware:'0.3.164'}}),/0\.3\.165/);
   page.devices.push(copy(30));
   assert.doesNotThrow(()=>validateState(state));
   await assert.rejects(compileDesign(state,'p',{info}),/0\.3\.196/);
   const expanded=await compileDesign(state,'p',{info:{...info,firmware:'0.3.196'}});
   const {data}=records(expanded.wire).find(entry=>entry.kind===15);
   assert.deepEqual([...data.subarray(2,4)],[0,0]);
   assert.equal(data.readUInt16LE(10),31);
   assert.equal(data.readUInt16LE(12),Math.ceil(31/perSheet));
   assert.equal(Pages.action(panel,Pages.WIDE_DEVICE_CONTEXT+30,actions[0],2),'toggle|n30|onoff');
  });
 }
 test(root+' compiles both lines and the lighting tile with the icon status colours',async()=>{
  const state=fixture(),[home,page]=state.panels[0].pages;
  home.deviceLinks[0]=null;
  const template={id:'list',kind:'lamp',name:'Lights',overview:'status',controls:Pages.defaultLampControls,
   fields:[],appearance:{on:'#123456',off:'#789ABC'}};
  state.pageTemplates=[template];
  page.devices=Pages.lampDevices(template,[{...page.devices[0],name:'Buiten Jasper'}]);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.376'}});
  const data=records(compiled.wire).find(entry=>entry.kind===15).data;
  const off=Buffer.from('789abc','hex'),on=Buffer.from('123456','hex');
  // The wide overview status reference is shared by the tile, icon and both text lines.
  const scale=Buffer.concat([Buffer.of(0,0,1,0x81,2),Buffer.from('On'),on]);
  for(const name of ['Buiten Jasper','Buiten','Jasper']){
   const label=Buffer.concat([Buffer.from(name),scale]);
   const start=data.lastIndexOf(label);
   assert(start>0,name);
   if(name!=='Buiten Jasper'){
    assert.deepEqual(data.subarray(start-7,start-4),off);
    assert.equal(data[start-13],0xb1);
   }else assert.deepEqual(data.subarray(start-6,start-3),off);
  }
  assert(data.includes(Buffer.concat([Buffer.of(5,7,24,32,32,32),off,Buffer.of(0,0,1)])));
 });
 test(root+' compiles interactive light modes and masks unsupported functions',async()=>{
  const state=fixture();
  const [panel]=state.panels;
  const [,page]=panel.pages;
  page.devices[6].hue='d6|light_hue';
  page.devices[6].color='d6|onoff';
  page.devices[6].temperature='d6|light_temperature';
  const template={id:'list',kind:'lamp',name:'Lampen',overview:'status',devices:page.devices,
   controls:Pages.defaultLampControls,fields:[...Pages.defaultLampFields,{kind:'text',text:'Ruimte',x:2,y:85,width:40,size:16,color:'#FFFFFF'}]};
  state.pageTemplates=[template];
  page.devices=Pages.lampDevices(template);
  assert.doesNotThrow(()=>validateState(state));
  assert.equal(Pages.action(panel,101,4,2),null);
  assert.equal(Pages.action(panel,107,6,2),'adjust|d6|light_hue|0.08333333');
  assert.equal(Pages.action(panel,107,7,2),'adjust|d6|light_temperature|-0.05');
  assert.equal(Pages.action(panel,107,8,2),null);
  await assert.rejects(compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.166'}}),/0\.3\.167/);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.167'}});
  const list=records(compiled.wire).find(entry=>entry.kind===15).data;
  assert.deepEqual([...list.subarray(0,10)],[4,1,10,3,3,4,5,6,7,8]);
  assert.equal(list[13],1);
  assert.equal(list[16],0);
  assert(list.includes(Buffer.from('Dim')));
  assert(list.includes(Buffer.from('Lamp 1')));
  assert(!list.includes(Buffer.from('Back')));
  const {icons}=require(root+'/lib/native/catalog.json');
  const navigationFace=(icon,color)=>{
   const {iconY,iconHeight,iconSize}=Pages.sheetArrowLayout(icon);
   return Buffer.concat([
    Buffer.of(5,1,2,4,iconY,152,iconHeight,iconSize),Buffer.from(color.slice(1),'hex'),Buffer.of(icons.indexOf(icon)),
   ]);
  };
  assert(Pages.sheetArrowLayout('back').iconSize>Pages.sheetArrowLayout('next').iconSize);
  const style=Pages.templateStyle(template,state);
  assert(list.includes(navigationFace('next',style.next)));
  const backFace=navigationFace('back',style.back);
  assert(list.includes(backFace));
  assert(list.indexOf(backFace)!==list.lastIndexOf(backFace));
  const {decodeInput}=require(root+'/lib/native/PanelActions');
  const packet=(button,code)=>Buffer.of(194,button+112,code,1,2,3,4,1,0,0,0);
  assert.deepEqual(decodeInput(packet(2,12)),{page:2,button:2,code:12,context:103});
  assert.equal(decodeInput(packet(1,12)),null);
  assert.equal(Pages.action(panel,101,3,2,19),'toggle|d0|onoff');
  assert.equal(Pages.action(panel,101,2,2,12),null);
  assert.equal(Pages.action(panel,107,2,2,12),'adjust|d6|dim|5');
  assert.equal(Pages.action(panel,107,1,2,13),'adjust|d6|light_hue|'+(-15/360));
  assert.deepEqual(decodeInput(packet(2,21)),{page:2,button:2,code:21,context:103});
  assert.equal(decodeInput(packet(1,21)),null);
  assert.equal(Pages.action(panel,101,2,2,21),null);
  assert.equal(Pages.action(panel,107,2,2,21),'adjust|d6|dim|1');
  assert.equal(Pages.action(panel,107,1,2,22),'adjust|d6|light_hue|'+(-3/360));
  assert.equal(Pages.action(panel,107,2,2,25),'adjust|d6|light_temperature|'+(20/4300));
  assert.equal(Pages.action(panel,107,2,2,27),null);
  for (const build of [173,174]) {
   const {wire}=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.'+build}});
   const marker=records(wire).find(entry=>entry.kind===18);
   assert.deepEqual(marker,build===174?{kind:18,page:0,data:Buffer.of(1)}:undefined);
  }
  assert.equal(Pages.action(panel,107,1,1,13),null);
  assert.equal(Pages.action(panel,107,4,2,19),null);
  assert(compiled.values.some(value=>value.source==='d6|onoff'&&value.lampColor?.hue==='d6|light_hue'));
  assert(compiled.values.some(value=>value.source==='d6|light_temperature'&&value.devicePage));
  const archive=Archive.create(state,'p',{controller:{kind:'homey'}});
  const exported=Archive.decode(Archive.encode(archive,1,'1234abcd'));
  assert.equal(exported.state.pageTemplates.length,1);
  assert.deepEqual(exported.state.pageTemplates[0].fields,template.fields);
 });
 test(root+' compiles the imported shortcut and lamp status icons by SVG ID',async()=>{
  const {copyLibrary}=require('../../scripts/copy-studio-library.cjs');
  const {entry}=require('../lib/StudioIcons');
  const {FIRST_SLOT}=require('../settings/custom-icons');
  const Icons=require(root+'/settings/icon-library');
  const svg=path=>'<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" viewBox="0 0 24 24"><path fill="#ffffff" d="'+path+'"/></svg>';
  const [shortcut,on,off,decoy]=['M1 1L4 9L5 2Z','M2 2L8 4L6 12Z','M3 3L12 7L4 16Z','M4 4L16 11L7 20Z']
   .map(path=>entry('Licht',svg(path)));
  const state=fixture();
  const [home,lights]=state.panels[0].pages;
  delete home.deviceLinks;
  delete lights.templateId;
  delete lights.devices;
  delete lights.returnPage;
  delete state.pageTemplates;
  const source={format:'buttonplus-studio-backup',formatVersion:1,data:{
   state:{version:1,panels:[],pageTemplates:[{
    id:'imported-light',kind:'lamp',name:'Verlichting',overview:'status',buttonName:'Licht',
    buttonIcon:shortcut.id,appearance:{iconOn:on.id,iconOff:off.id},
    controls:Pages.defaultLampControls,fields:Pages.defaultLampFields,
   }]},customIcons:[shortcut,on,off],
  }};
  const target={format:'buttonplus-native-ha',version:1,state,customIcons:[decoy]};
  assert.throws(()=>copyLibrary(source,{...target,customIcons:[{...decoy,id:shortcut.id}]},['imported-light']),
   /afwijkende SVG/);
  const {backup,templates:[template]}=copyLibrary(source,target,['imported-light']);
  const [panel]=backup.state.panels;
  const [importedHome,importedLights]=panel.pages;
  const {encode}=require(root+'/settings/mqtt-model');
  const lamp={id:'ha-entity:light.room|onoff.light.room',name:'Kamer',status:'ha-entity:light.room|onoff.light.room',
   actions:[encode({broker:'ha-api',topic:'light.room',payload:'toggle',event:'click'}),null,null]};
  importedHome.navigation={3:{page:importedLights.id,gesture:'click',templateButton:true}};
  Object.assign(importedLights,{templateId:template.id,devices:Pages.lampDevices(template,[lamp]),returnPage:importedHome.id});

  Icons.setCustom(backup.customIcons);
  try{
   assert.equal(Pages.shortcutFace(backup.state,panel,importedHome,3).icon,shortcut.id);
   const compiled=await compileDesign(backup.state,panel.id,{info:{...hardware.info,firmware:'0.3.219'}});
   assert.deepEqual(compiled.customIconIds,[shortcut.id,on.id,off.id]);
   const payloads=records(compiled.wire);
   const assets=payloads.filter(record=>record.kind===6);
   for(const [index,icon] of [shortcut,on,off].entries()){
    assert.equal(assets[index].data.subarray(0,32).toString('hex'),icon.id.slice(7));
    assert(assets[index].data.includes(Buffer.from(icon.svg)));
   }
   const shortcutView=payloads.find(record=>record.kind===3&&record.page===1).data;
   const shortcutIconObject=Buffer.from([2,0,0,160,57,0,255,255,255,FIRST_SLOT]);
   assert(shortcutView.includes(shortcutIconObject),'the shortcut shows the imported SVG');

   const overview=payloads.find(record=>record.kind===15).data;
   assert(overview.includes(Buffer.from([2,...Buffer.from('On'),4,FIRST_SLOT+1])),'On uses the imported on icon slot');
   assert(overview.includes(Buffer.from([3,...Buffer.from('Off'),4,FIRST_SLOT+2])),'Off uses the imported off icon slot');
   assert(compiled.values.some(value=>value.source===lamp.status));
  }finally{Icons.setCustom([]);}
 });
 test(root+' keeps manual lamp positions, mode events and start preferences on shared templates',async()=>{
  const state=fixture(),[panel]=state.panels,[home,page]=panel.pages;
  delete home.deviceLinks;
  const layout={slots:['tint',null,'on','dim','saturation'],start:'dim'};
  const template={id:'list',kind:'lamp',name:'Lights',overview:'status',lampLayout:layout,
   controls:Pages.defaultLampControls,fields:Pages.defaultLampFields};
  state.pageTemplates=[template];
  page.devices=Pages.lampDevices(template,[page.devices[0],{...page.devices[1],temperature:'d1|light_temperature'}]);
  const [basic,lamp]=page.devices;
  assert.doesNotThrow(()=>validateState(state));
  const compact={count:2,barSlots:[1,3]};
  assert.deepEqual(Pages.lampModeKeys(compact,layout),[7,0,0,3,0]);
  assert.deepEqual(Pages.lampLayoutPreview(lamp,compact,layout).roles,['tint',null,'on']);
  assert.equal(Pages.lampLayoutPreview(lamp,compact,layout).mode,'tint');
  assert.equal(Pages.lampLayoutPreview(basic,compact,layout).mode,'on');
  assert.equal(Pages.lampLayoutPreview(lamp,panel,layout).mode,'dim');
  assert.equal(Pages.lampLayoutPreview(lamp,panel,{...layout,start:'last'},'on').mode,'on');
  assert.equal(Pages.deviceAction(lamp,compact,7,19,layout),lamp.power);
  assert.equal(Pages.deviceAction(lamp,compact,3,19,layout),null);
  assert.equal(Pages.deviceAction(lamp,compact,2,12,layout),null);
  assert.equal(Pages.deviceAction(lamp,compact,2,16,layout),Pages.lampModeAction(lamp,'tint',1));
  assert.deepEqual(Pages.lampLayoutPreview(basic,{count:1},layout).roles,[null]);
  assert.deepEqual(Pages.lampLayoutPreview(lamp,{count:1},layout).roles,['tint']);
  assert.equal(Pages.deviceCommands(lamp,compact,7,19,undefined,layout)[0].action,lamp.power);
  for(const invalid of [null,{...layout,start:'hue'},{...layout,slots:['dim']},
   {...layout,slots:['dim','dim',null,null,null]},{...layout,slots:[null,null,null,null,null]},
   {...layout,slots:['dim','scenes','scenes',null,null]}]){
   template.lampLayout=invalid;
   assert.throws(()=>validateState(state),/knopindeling/);
  }
  template.lampLayout=layout;
  panel.pages.push({...page,id:'other',name:'Also lights',devices:[basic]});
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.353'}});
  const lists=records(compiled.wire).filter(entry=>entry.kind===15);
  assert.equal(lists.length,2);
  for(const {data} of lists){
   assert.equal(data[0],16);
   assert.deepEqual([...data.subarray(14,20)],[5,6,0,3,7,1]);
  }
 });
 test(root+' saves an unbound lamp template and preserves each page’s selected devices',async()=>{
  const state=fixture();
  const [panel]=state.panels;
  const [home,page]=panel.pages;
  const template={id:'list',kind:'lamp',name:'Reusable lighting',overview:'status',
   controls:['dimDown','power','dimUp','color','warmer'],fields:Pages.defaultLampFields};
  state.pageTemplates=[template];
  const [basic,dim]=page.devices;
  panel.pages=[home];
  delete home.deviceLinks;
  assert.doesNotThrow(()=>validateState(state));
  const readOnly={...dim,readOnlyLevel:true};
  page.devices=Pages.lampDevices(template,[basic]);
  const second={...page,id:'second',devices:Pages.lampDevices(template,[readOnly])};
  panel.pages.push(page,second);
  assert.doesNotThrow(()=>validateState(state));
  const updated={...template,controls:['power','dimDown','dimUp','color','warmer']};
  state.pageTemplates=[updated];
  const applied=Pages.applyFixed(state,panel);
  assert.deepEqual(applied.pages[1].devices.map(device=>device.id),[basic.id]);
  assert.deepEqual(applied.pages[2].devices.map(device=>device.id),[dim.id]);
  assert.deepEqual(applied.pages[1].devices[0].actions,[basic.actions[0],null,null,null,null]);
  assert.deepEqual(applied.pages[2].devices[0].actions,[dim.actions[0],null,null,null,null]);
  const compiled=await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.167'}});
  const lists=records(compiled.wire).filter(entry=>entry.kind===15);
  assert.equal(lists.length,2);
  assert.equal(lists[0].data[12],0);
  assert.notEqual(lists[1].data[12],0);
  assert.equal(lists[0].data[13],1);
  assert.equal(lists[1].data[13],1);
 });
 test(root+' compiles button links as native single-click navigation and preserves legacy coordinates',async()=>{
  const state=fixture();
  const panel=state.panels[0],home=panel.pages[0];
  home.navigation={1:'lights',2:'lights'};
  home.canvasPosition={x:123,y:251};
  assert.equal(Pages.check(state),'');
  const data=records((await compileDesign(state,'p',hardware)).wire);
  assert.deepEqual([...data.find(entry=>entry.kind===13).data.subarray(0,8)],[0x82,0,0,0,0x82,0,0,0]);
  const core=data.find(entry=>entry.kind===1).data;
  assert.equal(core[5+4+6]&3,0);
  assert.equal(core[5+4+7+6]&3,0);
  assert(!data.some(entry=>entry.kind===16));
  const restored=Archive.decode(Archive.encode(Archive.create(state,'p',{controller:{kind:'homey'}}),1,'1234abcd'));
  assert.deepEqual(restored.state.panels[0].pages[0].navigation,home.navigation);
  assert.deepEqual(restored.state.panels[0].pages[0].canvasPosition,home.canvasPosition);
  await assert.rejects(compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.159'}}),/0\.3\.160/);
  home.navigation[2]='missing';
  assert.match(Pages.check(state),/bestemmingspagina/);
 });
 test(root+' stores all four arrow gestures in their native slots without navigating on contact',async()=>{
  const state=fixture();
  const [panel]=state.panels;
  const [home]=panel.pages;
  delete home.deviceLinks;
  panel.pages[1]={id:'lights',name:'Lights',enabled:true,screen:null,modules:[]};
  panel.pages.push({id:'third',name:'Third',enabled:true,screen:null,modules:[]});
  home.navigation={1:'lights',2:{page:'lights',gesture:'double'},3:{page:'lights',gesture:'triple'},4:{page:'lights',gesture:'longpress'}};
  home.modules=['m'];
  state.modules=[{id:'m',name:'Navigation',left:'Previous',right:'Next',actions:['previous','next']}];
  assert.equal(Pages.check(state),'');
  assert.equal(Pages.navigationTarget(home,2),undefined);
  assert.equal(Pages.navigationTarget(home,2,'double'),'lights');
  const data=records((await compileDesign(state,'p',{info:{...hardware.info,firmware:'0.3.160'}})).wire);
  assert.deepEqual([...data.find(entry=>entry.kind===13).data.subarray(0,16)],[
   0x82,0,0,0, 0,0x82,0,0, 0x83,0,0x82,0, 0x82,0,0,0x82
  ]);
  for(let button=0;button<4;button++)assert.equal(data.find(entry=>entry.kind===1).data[5+4+button*7+6]&3,0);
  const restored=Archive.decode(Archive.encode(Archive.create(state,'p',{controller:{kind:'homey'}}),1,'1234abcd'));
  assert.deepEqual(restored.state.panels[0].pages[0].navigation,home.navigation);
  home.navigation[2].gesture='unknown';
  assert.match(Pages.check(state),/bestemmingspagina/);
 });
 test(root+' makes legacy names unique without changing any template or page references',()=>{
  const state=fixture();
  state.pageTemplates.unshift({id:'older-list',name:'LA\u0301MP  EN KEUKEN',kind:'list',detail:'detail'});
  Pages.resolve(state,'list').name='Lámp en Keuken';
  state.pageTemplates.push({id:'named-copy',name:'Lámp en Keuken (2)',kind:'list',detail:'detail'});
  assert.throws(()=>Pages.assertUniqueTemplateNames(state),/deze naam/);
  const before=structuredClone(state);
  assert.equal(Pages.normalizeTemplateNames(state),true);
  assert.equal(Pages.resolve(state,'list').name,'Lámp en Keuken');
  assert.equal(Pages.resolve(state,'older-list').name,'LA\u0301MP  EN KEUKEN (3)');
  assert.equal(Pages.resolve(state,'named-copy').name,'Lámp en Keuken (2)');
  assert.deepEqual(state.panels,before.panels);
  const references=({name,...template})=>template;
  assert.deepEqual(state.pageTemplates.map(references),before.pageTemplates.map(references));
  assert.equal(Pages.normalizeTemplateNames(state),false);
  assert.equal(Pages.templateNameConflict(state.pageTemplates,' láMP\tEN  KEUKEN '),true);
  assert.equal(Pages.templateNameConflict(state.pageTemplates,' láMP\tEN  KEUKEN ','list'),false);
  Pages.assertUniqueTemplateNames(state);
 });
 test(root+' restores the selected templates and their device links together',()=>{
  const state=fixture();
  state.pageTemplates.push({id:'unused',name:'Unused',kind:'detail'});
  const archive=Archive.create(state,'p',{controller:{kind:'homey'}});
  const restored=Archive.decode(Archive.encode(archive,1,'1234abcd'));
  assert.deepEqual(restored.state.pageTemplates.map(template=>template.id),['detail','list']);
  const merged=Archive.mergeState(state,restored.state);
  const [home,list]=merged.panels[0].pages;
  assert.equal(list.templateId,'list');
  assert.equal(Pages.resolve(merged,list.templateId).detail,'detail');
  assert.equal(merged.pageTemplates.length,state.pageTemplates.length);
  assert.deepEqual(home.deviceLinks[0],{page:'lights',device:'d6'});
  assert.equal(Pages.action(merged.panels[0],107,5,2),'adjust|d6|dim|5');

  const incoming=structuredClone(restored.state);
  incoming.panels[0].id='second-panel';
  Pages.resolve(incoming,'detail').level=false;
  const conflict=Archive.mergeState(state,incoming);
  const added=conflict.panels[1].pages[1];
  assert.notEqual(added.templateId,'list');
  assert.notEqual(Pages.resolve(conflict,added.templateId).detail,'detail');
  assert.equal(Pages.resolve(conflict,Pages.resolve(conflict,added.templateId).detail).level,false);
  assert.equal(conflict.panels[0].pages[1].templateId,'list');
  assert.equal(Pages.resolve(conflict,'list').detail,'detail');
  Pages.assertUniqueTemplateNames(conflict);
 });
 test(root+' removes a placed page and its links, preserving the library and a valid Back destination',()=>{
  const state=fixture();
  const [panel]=state.panels;
  const [home,lights]=panel.pages;
  const backup={id:'backup',name:'Backup',enabled:true,screen:null,modules:[],
   navigation:{1:'home',2:{page:'home',gesture:'double'},3:'lights'}};
  panel.pages.push(backup);
  assert.equal(Pages.removePage({...panel,pages:[home,lights]},'home'),null);
  assert.equal(Pages.removePage({...panel,pages:[home,{...backup,enabled:false}]},'home'),null);
  const pages=Pages.removePage(panel,'home');
  assert.equal(lights.returnPage,'home');
  assert.equal(pages[0].returnPage,'backup');
  assert.deepEqual(pages[1].navigation,{3:'lights'});
  assert.equal(Pages.check({...state,panels:[{...panel,pages}]}),'');
  const removeLights=Pages.removePage(panel,'lights');
  assert.equal(removeLights[0].deviceLinks,undefined);
  assert.equal(state.pageTemplates.length,2);
  assert.equal(Pages.check({...state,panels:[{...panel,pages:removeLights}]}),'');
 });
 test(root+' validates routes and individual detail layouts',()=>{
  const state=fixture();
  const [home,list]=state.panels[0].pages;
  list.templateId='detail';
  assert.throws(()=>validateState(state),/verschillende apparaten/);
  list.devices=list.devices.slice(0,1);
  home.deviceLinks[0].device=list.devices[0].id;
  assert.doesNotThrow(()=>validateState(state));
  home.deviceLinks[0].device='missing';
  assert.throws(()=>validateState(state),/geldig apparaat/);
 });
}


test('Homey dispatches one confirmed group button to its two authorized controllers',async t=>{
 const Pages=require('../settings/device-pages');
 const mqtt=require('../settings/mqtt-model');
 const peers=require('../lib/StudioPanelPeers');
 const Input=require('../lib/features/panel-control/StudioPanelInput');
 const local={id:'12345678-0000-0000-0000-000000000000|onoff'};
 const foreign={id:'ha-device:room|onoff.light.desk'};
 for(const device of [local,foreign])device.status=device.id;
 local.power='toggle|'+local.id;
 foreign.power=mqtt.encode({broker:'ha-api',topic:'light.desk',payload:'toggle',event:'click'});
 for(const device of [local,foreign])device.actions=[device.power,null,null,null,null];
 const panel={id:'panel',count:3,pages:[{id:'lamps',enabled:true,devices:[local,foreign],
  deviceGroups:[{id:'garden',name:'Tuin',members:[local.id,foreign.id]}]}]};
 const state={panels:[panel],screens:[],modules:[],pageTemplates:[]};
 panel.pages[0].templateId='lighting';
 state.pageTemplates.push({id:'lighting',kind:'lamp',controls:Pages.defaultLampControls,fields:[],lampGestures:['detail','toggle','hueUp','dim']});
 local.hue=local.id.replace('onoff','light_hue');
 const stored={panel:{state,active:true,native:{token:'deadbeef',values:[{source:foreign.status,peerId:'ha'}]}}};
 const writes=[];
 t.mock.method(peers,'readTemplatePower',async (_settings,body)=>{
  assert.deepEqual(body,{peerId:'ha',panelId:'abc123',token:'deadbeef',sources:[foreign.status]});
  return [false];
 });
 t.mock.method(peers,'templateAction',async (_settings,body)=>writes.push(mqtt.decode(body.action).payload));
 const studio={homey:{settings:{get:key=>key==='studioApplied'?stored:undefined}},log(){},
  previewValues:async ()=>({devices:[{capabilities:[{value:true}]}]})};
 const input=new Input(studio,{executeButtonAction:async action=>writes.push(action)});
 const physical={nativeId:'abc123',getData:()=>({id:'panel'}),getSettings:()=>({})};
 for(const [idx,code] of [[1,10],[2,19]])
  assert.equal(await input.handleButton(physical,{id:'panel',idx,code,page:1,context:Pages.WIDE_DEVICE_CONTEXT,event:'click'}),true);
 assert.deepEqual(writes,['on|'+local.id,'turn_on','off|'+local.id,'turn_off']);
 for(const code of [234,235])
  assert.equal(await input.handleButton(physical,{id:'panel',idx:2,code,page:1,context:Pages.WIDE_DEVICE_CONTEXT,event:'click'}),code===235);
 assert.deepEqual(writes.slice(4),['adjust|'+local.hue+'|'+15/360]);
});

test('Homey drops repeated volume steps while a write is in progress and keeps ordinary taps',async()=>{
 const {MEDIA_VOLUME_REPEAT}=require('../settings/device-pages');
 const writes=[];
 const item={status:'node|speaker_playing'};
 const studio={log(){}};
 const actions=new (require('../lib/features/panel-control/StudioButtonActions'))(studio);
 const input=new (require('../lib/features/panel-control/StudioPanelInput'))(studio,actions);
 actions.numericWrites=new Map([['node|volume_set',Promise.resolve()]]);
 actions.runNumericButtonAction=async action=>{writes.push(action.value);return {value:.45};};
 const panel={bindings:{confirmMediaVolume:(target,value)=>assert.deepEqual([target,value],[item,.45])}};
 const action='adjust|node|volume_set|5';
 assert(await input.runMediaGesture(panel,{code:MEDIA_VOLUME_REPEAT,id:'panel'},item,action));
 assert.deepEqual(writes,[]);
 assert(await input.runMediaGesture(panel,{code:28,id:'panel'},item,action));
 actions.numericWrites.clear();
 assert(await input.runMediaGesture(panel,{code:MEDIA_VOLUME_REPEAT,id:'panel'},item,action));
 assert.deepEqual(writes,[5,5]);
});

test('Homey resends the reported playback status when the play command fails',async()=>{
 const studio={log(){}};
 const actions=new (require('../lib/features/panel-control/StudioButtonActions'))(studio);
 const input=new (require('../lib/features/panel-control/StudioPanelInput'))(studio,actions);
 actions.queueCapabilityAction=async()=>{throw new Error('Rejected by player');};
 const item={status:'speaker|speaker_playing'};
 const updates=[];
 const panel={bindings:{resendMediaSource:async source=>updates.push(source)}};
 assert(await input.runMediaGesture(panel,{code:2,id:'panel'},item,'toggle|speaker|speaker_playing'));
 assert.deepEqual(updates,[item.status]);
});
