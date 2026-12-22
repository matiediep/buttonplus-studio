'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const climate = {langCode:'en', timeZone:'Europe/Amsterdam'};
const capability = (id,type,value,attributes={})=>({id,type,value,getable:true,setable:true,...attributes});
const motion = capability('windowcoverings_state','enum','up',{values:['up','down','idle'].map(id=>({id}))});
const position = (value,id='windowcoverings_set')=>capability(id,'number',value,{min:0,max:1});
function hassState(entity,coverClass,coverCommands){
 return capability('state.cover.'+entity,'string','open',{title:entity,coverClass,coverCommands,setable:false});
}

const homey = [
 {id:'blinds',name:'Blinds',class:'blinds',capabilities:[motion,position(1),position(.35,'windowcoverings_tilt_set')]},
 {id:'curtain',name:'Curtain',class:'curtains',capabilities:[position(.47)]},
 {id:'awning',name:'Awning',class:'sunshade',capabilities:[motion]},
 {id:'binary',name:'Binary',class:'window_coverings',capabilities:[capability('windowcoverings_closed','boolean',true)]},
 {id:'tilt-only',name:'Tilt',class:'blinds',capabilities:[motion,capability('windowcoverings_tilt_down','boolean',false)]},
 {id:'inverted',name:'Awning, inverted',class:'sunshade',coverClosedAtZero:false,
  capabilities:[motion,position(.25)]},
 {id:'inverted-position-only',name:'Shade, inverted',class:'shade',coverClosedAtZero:false,capabilities:[position(.25)]},
 {id:'roller-shutter',name:'Roller shutter',class:'blinds',coverClass:'shutter',capabilities:[motion,position(.8),position(.2,'windowcoverings_tilt_set')]},
 {id:'lamp',name:'Lamp',class:'light',capabilities:[capability('onoff','boolean',true)]},
];
const hass = [
 {id:'ha-device:living',name:'Living',capabilities:[
  hassState('curtain','curtain',['open','close','stop']),
  capability('windowcoverings_set.cover.curtain','number',65,{min:0,max:100}),
  hassState('slats','blind',['close_tilt']),
  hassState('garage','garage',['open','close']),
  hassState('roller','shade',['open','close']),
  hassState('unclassified',null,['open','close']),
 ]},
];
const root = path.resolve(__dirname,'..');
const roots = [root,path.resolve(root,'../standalone-studio/vendor/studio')];
const base = {version:1,screens:[],modules:[],panels:[],pageTemplates:[]};

for (const sourceRoot of roots) {
 const load = relative=>require(path.join(sourceRoot,relative));
 const Pages=load('settings/device-pages');
 const Starter=load('settings/starter-design');
 const {compileDesign}=load('lib/native/CompileDesign');
 const {validateState}=load('lib/StudioCompiler');
 const {encodeMain,iconCode}=load('lib/native/encode-views');
 const title=sourceRoot===root?'Homey':'Desktop and native Home Assistant';

 test(title+' configures only supported covering gestures and gates the extended record',async()=>{
  const slots=[1,2,3],firmware='0.3.367';
  const options={id:'covers',name:'Panel',slots,firmware,catalog:{devices:homey},weather:[],clock:climate,t:key=>key};
  const state=Starter.create(structuredClone(base),options);
  const panel=state.panels[0],pg=panel.pages.find(item=>Pages.resolve(state,item.templateId)?.kind==='cover');
  const lookup=id=>pg.devices.find(item=>item.id.startsWith(id+'|'));
  const blind=lookup('blinds'),shutter=lookup('roller-shutter'),curtain=lookup('curtain');
  const compile=version=>compileDesign(validateState(structuredClone(state)),options.id,
   {info:{firmware:version,connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]}},undefined,undefined,climate);
  const defaults=['detail','toggle','none','none'];
  assert.deepEqual(Pages.coverGestures(blind),defaults);
  assert.equal(Pages.isDeviceInput(101,3,229),false);
  assert.deepEqual(Pages.coverOptions(blind,'click'),['none','detail','open','close','toggle']);
  assert.deepEqual(Pages.coverOptions(blind,'longpress'),['none','open','close','move']);
  assert.deepEqual(Pages.coverOptions(curtain,'longpress'),['none','open','close','move']);
  assert.deepEqual(Pages.coverOptions({...blind,actions:[null,'close',null,null]},'double'),['none','detail','close']);
  assert.ok(Pages.coverOptions(shutter,'longpress').includes('move'));
  const motor=lookup('awning');
  assert.deepEqual(Pages.coverOptions(lookup('binary'),'longpress'),['none']);
  for(const [direction,selector] of [['open',2],['close',3]]){
   for(const [device,mode] of [[motor,64],[curtain,128]]){
    Pages.setCoverGestures(device,device,['open','detail','close',direction]);
    assert.deepEqual(Pages.coverGestureBytes(device),[138,mode|(selector<<3)|3]);
    assert.equal(Pages.overviewShortcutAction(device,229),device.actions[3]);
    await assert.rejects(compile('0.3.367'),/0\.3\.368/);
    await compile('0.3.368');
    Pages.setCoverGestures(device,device,defaults);
   }
  }
  const custom=['open','detail','close','move'];
  Pages.setCoverGestures(blind,blind,custom);
  assert.deepEqual(Pages.coverGestureBytes(blind),[138,51]);
  const saved=validateState(structuredClone(state));
  const savedPage=saved.panels[0].pages.find(item=>item.id===pg.id);
  Pages.refreshCoverDevices(savedPage,Pages.coverDevices(homey));
  assert.deepEqual(savedPage.devices.find(d=>d.id===blind.id).coverPress,custom);
  await assert.rejects(compile('0.3.364'),/0\.3\.365/);
  await assert.rejects(compile('0.3.366'),/0\.3\.367/);
  const compiled=await compile(firmware);
  assert.ok(compiled.wire.includes(Buffer.concat([Buffer.of(138,51,Buffer.byteLength(blind.name)),Buffer.from(blind.name)])));
  const context=128+pg.devices.indexOf(blind),pageNo=panel.pages.indexOf(pg)+1;
  assert.equal(Pages.action(panel,context,3,pageNo,229),blind.actions[3]);
  assert.equal(Pages.action(panel,context,1,pageNo,229),null);
  for(const invalid of [['move','toggle','none','none'],['open','close','none','toggle'],['none'],['none','bad','close','none']]){
   blind.coverPress=invalid;
   assert.throws(()=>validateState(structuredClone(state)),/knopacties/);
  }
  Pages.setCoverGestures(blind,blind,defaults);
  assert.equal(blind.coverPress,undefined);
  assert.equal(Pages.action(panel,context,3,pageNo,229),null);
  await compile('0.3.364');
  const group={id:'pair',name:'Pair',members:[blind.id,shutter.id]};
  pg.deviceGroups=[group];
  const grouped=()=>Pages.overviewDevices(pg).find(entry=>entry.id===group.id);
  Pages.setCoverGestures(group,grouped(),custom);
  assert.deepEqual(Pages.deviceCommands(grouped(),panel,3,229).map(row=>row.action),[blind.actions[3],shutter.actions[3]]);
  await compile(firmware);
  group.members[1]=curtain.id;
  assert.ok(Pages.coverOptions(grouped(),'longpress').includes('move'));
  await compile(firmware);
  assert.equal(Pages.overviewShortcutAction(grouped(),229),null);
  for(const side of [1,2]){
   assert.deepEqual(Pages.deviceCommands(grouped(),panel,side,19+side).map(row=>row.action),
    [blind,curtain].map(member=>'adjust|'+member.level+'|'+(side===1?5:-5)));
  }
  group.members[1]=lookup('awning').id;
  assert.equal(Pages.coverGestureBytes(grouped())[1],43);
  group.members[0]=curtain.id;
  assert.ok(!Pages.coverOptions(grouped(),'longpress').includes('move'));
  assert.throws(()=>validateState(structuredClone(state)),/knopacties/);
 });
 test(title+' selects cover capabilities per device and preserves real positions',()=>{
  const devices=Pages.coverDevices([...homey,...hass]);
  assert.equal(devices.length,12);
  const select=id=>devices.find(device=>device.id===id);
  const blinds=select('blinds|windowcoverings_state');
  assert.deepEqual(Pages.coverArtwork(blinds),['venetian-blind','venetian-blind-closed']);
  assert.equal(Pages.coverState(['idle',.98],blinds.level),'open');
  assert.equal(Pages.coverState(['idle',.02],blinds.level,false),'open');
  assert.equal(Pages.coverState(['idle',.97],blinds.level),'partial');
  assert.equal(Pages.coverState(['closing',.98],blinds.level),'closing');
  assert.equal(Pages.coverState(['up',1],blinds.level),'open');
  assert.equal(Pages.coverState(['up',0],blinds.level),'closed');
  assert.equal(Pages.coverState(['opening',0],blinds.level),'opening');
  assert.deepEqual(Pages.derivedSources(Pages.coverStateSource(blinds)),[blinds.status,blinds.level]);
  assert.equal(Pages.derivedReading(Pages.coverStateSource(blinds),
   source=>({value:source===blinds.level?0:'up'})).value,'closed');
  assert.equal(Pages.coverPercent(65,'ha-device:living|windowcoverings_set.cover.curtain'),35);
  const panel={count:3,barSlots:[1,2,3]};
  assert.deepEqual(Pages.coverButtons(blinds,panel).map(key=>key.id),['open','close','half','stop','tilt']);
  assert.equal(Pages.coverAction(blinds,panel,1,22),'adjust|blinds|windowcoverings_tilt_set|-5');
  assert.equal(Pages.coverAction(blinds,panel,2,10),'adjust|blinds|windowcoverings_set|-5');
  for(const count of [4,5]){
   assert.deepEqual(Pages.coverButtons(blinds,{count}).map(key=>key.id),['open','close','quarter','stop','tilt','half','threeQuarter']);
   assert.equal(Pages.coverAction(blinds,{count},5,2),'set|'+blinds.level+'|25');
   assert.equal(Pages.coverAction(blinds,{count},9,2),'set|'+blinds.level+'|75');
  }
  const direct=select('inverted|windowcoverings_state');
  const directSource=Pages.coverStateSource(direct);
  assert.deepEqual(Pages.derivedSources(directSource),[direct.status,direct.level]);
  assert.equal(Pages.derivedReading(directSource,ref=>({value:ref===direct.level?0:'down'})).value,'open');
  assert.equal(Pages.lampReadingText(Pages.coverPositionReading(direct),.25,direct.level),'25%');
  assert.equal(Pages.lampReadingText(Pages.coverPositionReading(blinds),.25,blinds.level),'75%');
  assert.equal(Pages.lampReadingText('cover',.25,blinds.tilt),'25%');
  assert.equal(Pages.coverAction(direct,panel,2,10),'adjust|inverted|windowcoverings_set|5');
  assert.deepEqual(direct.actions.slice(0,2),['cover|inverted|windowcoverings_state|up','cover|inverted|windowcoverings_state|down']);
  const positionOnly=select('inverted-position-only|windowcoverings_set');
  assert.deepEqual(positionOnly.actions.slice(0,3).map(action=>action.split('|').at(-1)),['0','100','50']);
  const shutter=select('roller-shutter|windowcoverings_state');
  assert.deepEqual(Pages.coverButtons(shutter,panel).map(key=>key.id),['open','close','quarter','half','threeQuarter']);
  assert.deepEqual([5,6,7].map(key=>Pages.coverAction(shutter,panel,key,2)),[25,50,75].map(n=>'set|'+shutter.level+'|'+n));
  assert.deepEqual(Pages.coverButtons(shutter,{...panel,sortedCoverPresets:false}).slice(2).map(key=>key.percent),[50,25,75]);
  assert.equal(Pages.coverAction(shutter,panel,1,20),'adjust|'+shutter.level+'|5');
  assert.equal(Pages.coverAction(shutter,panel,2,21),'adjust|'+shutter.level+'|-5');
  assert.equal(Pages.coverAction(positionOnly,panel,5,2),'set|'+positionOnly.level+'|75');
  const pair={...shutter,groupMembers:[shutter,positionOnly,blinds]};
  assert.deepEqual(Pages.deviceCommands(pair,panel,5,2).map(item=>item.action),
   [shutter,positionOnly,blinds].map((item,i)=>'set|'+item.level+'|'+[25,75,25][i]));
  assert.equal(Pages.coverAction({...blinds,adjustTilt:false},panel,7,2),'set|'+blinds.level+'|50');
  assert.equal(Pages.coverAction(blinds,panel,6,2),blinds.actions[3]);
  assert.deepEqual(Pages.coverButtons(shutter,{count:1,barSlots:[1]}).map(key=>key.id),['half']);
  assert.equal(Pages.coverAction(shutter,panel,2,10),null);
  assert.deepEqual(Pages.coverArtwork(shutter),['shutter-fully-open','shutter-closed']);
  assert.equal(Pages.coverHalfArtwork(shutter),'shutter-open');
  const existing={devices:[{...blinds,id:shutter.id,name:'Stored name'}]};
  Pages.refreshCoverDevices(existing,devices);
  assert.deepEqual(existing.devices,[{...shutter,name:'Stored name'}]);
  const binary=select('binary|windowcoverings_closed');
  assert.deepEqual(binary.actions,['off|binary|windowcoverings_closed','on|binary|windowcoverings_closed',null,null]);
  const slats=select('ha-device:living|state.cover.slats');
  assert(slats.adjustTilt);
  assert.equal(Pages.coverAction(slats,panel,1,11),'cover|ha-device:living|state.cover.slats|close_tilt');
  assert.equal(Pages.coverAction(slats,panel,1,22),null);
  assert.equal(Pages.coverAction(slats,panel,2,12),null);
 });

 test(title+' describes the direction button and allows dismissing its tooltip with Escape',()=>{
  const button=new EventTarget();
  button.setAttribute=()=>{};
  const trigger=new EventTarget();
  trigger.dataset={};
  trigger.matches=()=>true;
  trigger.querySelector=()=>button;
  const setting={}, status={};
  const controls={querySelector(selector){
   return selector==='input'?setting:selector.endsWith('-trigger')?trigger:status;
  }};
  const context=vm.createContext({
   DevicePages:Pages,crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)},studioT:label=>label,esc:label=>label,svg:()=>'<svg></svg>',
   document:{addEventListener(){},createElement:()=>controls},
  });
  const editor=fs.readFileSync(path.join(sourceRoot,'settings/device-pages-ui.js'),'utf8');
  vm.runInContext(fs.readFileSync(path.join(sourceRoot,'settings/studio-uuid.js'),'utf8'),context);
  vm.runInContext(editor,context);
  const select=new EventTarget();
  select.value='shade';
  context.bindCoverDirection({append(){}},select,[{id:'shade',actions:['open','close']}]);
  const [,tooltipId]=controls.innerHTML.match(/aria-describedby="(cover-direction-[0-9a-f-]+)"/);
  assert(controls.innerHTML.includes(`id="${tooltipId}" role="tooltip">Keert de richting van deze zonwering op het paneel om`));
  const escape=new Event('keydown',{cancelable:true});
  Object.defineProperty(escape,'key',{value:'Escape'});
  button.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented,true);
  assert.equal(trigger.dataset.tooltipDismissed,'true');
  trigger.dispatchEvent(new Event('focusout'));
  assert.equal(trigger.dataset.tooltipDismissed,undefined);
 });

 test(title+' keeps swapped commands through refresh, validation and the panel action mapping',()=>{
  const options={id:'swap-panel',name:'Panel',slots:[1],firmware:'0.3.211',catalog:{devices:homey},weather:[],clock:climate,t:key=>key};
  const state=Starter.create(structuredClone(base),options);
  const panel=state.panels[0];
  const page=panel.pages.find(item=>Pages.resolve(state,item.templateId)?.kind==='cover');
  const index=page.devices.findIndex(device=>device.id==='blinds|windowcoverings_state');
  const opening='cover|blinds|windowcoverings_state|up',closing='cover|blinds|windowcoverings_state|down';
  const pageNo=panel.pages.indexOf(page)+1;
  const [,,half,stop]=page.devices[index].actions;
  page.devices[index].actions=[closing,opening,half,stop];
  const saved=validateState(JSON.parse(JSON.stringify(state)));
  const savedPanel=saved.panels[0], savedPage=savedPanel.pages[pageNo-1];
  Pages.refreshCoverDevices(savedPage,Pages.coverDevices(homey));
  assert.deepEqual(savedPage.devices[index].actions,[closing,opening,half,stop]);
  assert.equal(Pages.action(savedPanel,128+index,1,pageNo,17),closing);
  assert.equal(Pages.action(savedPanel,128+index,2,pageNo,18),opening);
  assert.equal(Pages.overviewShortcutAction(savedPage.devices[index],Pages.overviewShortcuts.primary),closing);
 });

 test(title+' stores a manual covering order per page and keeps gaps on smaller panels',async()=>{
  const slots=[1,2,3],firmware='0.3.375';
  const options={id:'manual',name:'Panel',slots,firmware,catalog:{devices:homey},weather:[],clock:climate,t:key=>key};
  const state=Starter.create(structuredClone(base),options);
  const panel=state.panels[0],pg=panel.pages.find(item=>Pages.resolve(state,item.templateId)?.kind==='cover');
  const index=pg.devices.findIndex(item=>item.id.startsWith('roller-shutter|'));
  const device=pg.devices[index],number=panel.pages.filter(p=>p.enabled).indexOf(pg)+1;
  const layout=pg.coverLayout={slots:['threeQuarter',null,'close','quarter','open','tilt','half']};
  const stored=validateState(JSON.parse(JSON.stringify(state))).panels[0];
  const click=key=>Pages.action(stored,128+index,key,number,2);
  assert.deepEqual([3,4,5,6,7].map(click),['set|'+device.level+'|75',null,device.actions[1],'set|'+device.level+'|25',device.actions[0]]);
  assert.deepEqual(Pages.coverButtons(device,{count:2,barSlots:[2,4]},layout).map(entry=>entry.key),[5,9]);
  assert.deepEqual(Pages.coverButtons(device,{count:4},layout).map(entry=>entry.slot),[0,2,3,4,6]);
  const info={firmware,connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]};
  const compile=()=>compileDesign(validateState(structuredClone(state)),options.id,{info},undefined,undefined,climate);
  assert((await compile()).wire.length);
  info.firmware='0.3.374';
  await assert.rejects(compile(),/0\.3\.375/);
  for(const slots of [['open','open'],['bogus'],Array(8).fill(null),[]]){
   pg.coverLayout={slots};
   assert.throws(()=>validateState(structuredClone(state)),/knopindeling/);
  }
  delete pg.coverLayout;
  assert((await compile()).wire.length);
 });

 test(title+' validates covering icons and emits only the artwork used by the panel',async()=>{
  for(const coverType of ['shutter','blind','generic','curtain','shade','awning']){
   const icons=['quarter','half','threeQuarter'].map(id=>Pages.coverControlIcon(id,{},{coverType}));
   assert.equal(new Set(icons).size,3);
   for(const id of icons)assert(iconCode(id)<255);
   assert.equal(Pages.coverControlIcon('quarter',{coverQuarterIcon:'snow'},{coverType}),'snow');
  }
  const firmware='0.3.374',slots=[1,2,3,4,5];
  const options={id:'icons',name:'Panel',slots,firmware,catalog:{devices:[homey[0]]},weather:[],clock:climate,t:key=>key};
  const state=Starter.create(structuredClone(base),options);
  const template=state.pageTemplates.find(item=>item.kind==='cover');
  const info={firmware,connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]};
  const compile=()=>compileDesign(validateState(JSON.parse(JSON.stringify(state))),options.id,{info},undefined,undefined,climate);
  const original=await compile();
  assert.equal(original.sortedCoverPresets,true);
  info.firmware='0.3.373';
  const previous=await compile();
  assert(!original.wire.equals(previous.wire));
  assert.deepEqual(original.values,previous.values);
  info.firmware=firmware;
  template.appearance={curtainClosedIcon:'home-color-cover'};
  assert.ok(original.wire.equals((await compile()).wire));
  for(const field of [...Pages.appearanceIconFields('cover').filter(key=>key.startsWith('blind')),
   'coverOpenIcon','coverCloseIcon','coverStopIcon','coverTiltIcon','coverMinusIcon','coverPlusIcon',
   'coverQuarterIcon','coverHalfIcon','coverThreeQuarterIcon','coverBackIcon']){
   template.appearance={[field]:'snow'};
   const custom=await compile();
   assert.ok(!original.wire.equals(custom.wire),field);
   assert.deepEqual(custom.values,original.values);
  }
  template.appearance={blindClosedIcon:'home-color-cover'};
  assert.ok((await compile()).customIconIds.includes(load('settings/icon-library').get('home-color-cover').legacyId));
  template.appearance={blindClosedIcon:'not-an-icon'};
  assert.throws(()=>validateState(structuredClone(state)));
 });

 test(title+' uses short states on tiles and details and keeps the numeric scale binding',async()=>{
  for(const slots of [[1,2,3],[1,2,3,4,5]]){
   const firmware='0.3.363';
   const options={id:'tile-panel',name:'Panel',slots,firmware,catalog:{devices:[homey[1]]},weather:[],clock:climate,t:key=>key};
   const state=Starter.create(structuredClone(base),options);
   const template=state.pageTemplates.find(item=>item.kind==='cover');
   const info={firmware,connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]};
   const compile=()=>compileDesign(validateState(structuredClone(state)),options.id,{info},undefined,undefined,{...climate,langCode:'nl'});
   const original=await compile();
   template.overview='percentage';
   assert.ok(original.wire.equals((await compile()).wire));
   template.overview='status';
   const status=await compile();
   assert.ok(!original.wire.equals(status.wire));
   assert.ok(status.wire.includes(Buffer.from('Half open')));
   const count=Pages.layout(state.panels.find(panel=>panel.id===options.id)).select.length;
   const large=count>4,card=large?Pages.extendedOverviewCard(0,count):Pages.lampCard(0);
   const titleBytes=encodeMain(1,{objects:[{id:1,type:'text',x:card.x+(large?7:8),y:card.y+(large?3:12),
    width:large?124:122,height:large?18:23,fontFamily:'roboto-condensed',text:'Curtain',
    color:Pages.templateStyle(template,state).text,size:large?14:18,textAlign:'center'}]}).subarray(7);
   for(const design of [original,status])assert.ok(design.wire.includes(titleBytes));
   const scaleStart=encodeMain(1,{objects:[{id:1,type:'text',x:40,y:150,width:29,height:20,
    fontFamily:'roboto-condensed',text:'0%',color:Pages.templateStyle(template,state).muted,size:14,textAlign:'center'}]}).subarray(7);
   assert.ok(original.wire.includes(scaleStart));
   assert.ok(!status.wire.includes(scaleStart));
   const expected=structuredClone(original.values);
   const detail=expected.find(binding=>binding.source.startsWith('studio-cover|')&&binding.valueMedia?.text?.choices?.length);
   detail.valueMedia.text.choices=Pages.coverStates.map(value=>[value,Pages.coverLabels.nl.tile[value]]);
   assert.deepEqual(status.values,expected);
   template.overview='other';
   assert.throws(()=>validateState(state),/tegel/i);
  }
 });
 test(title+' compiles Coverings after install and reset for all available button layouts',async()=>{
  const firmware='0.3.211';
  const coverShortcut=load('settings/icon-library').get('home-color-cover');
  for (const slots of [[1],[2],[3],[2,3],[1,2,3]]) {
   const connectorLayout=[{id:0,type:2},...slots.map(id=>({id,type:1}))];
   const options={id:'test-panel',name:'Panel',slots,firmware,catalog:{devices:[...homey,...hass]},weather:[],clock:climate,t:key=>key};
   const initial=validateState(Starter.create(structuredClone(base),options));
   for (const state of [initial,validateState(Starter.create(Starter.withoutUnused(initial,options.id),options))]) {
    const panel=state.panels[0],page=panel.pages.find(item=>Pages.resolve(state,item.templateId)?.kind==='cover');
    assert.equal(page.devices.length,12);
    assert(Object.values(panel.pages[0].navigation).some(link=>link.page===page.id));
    const compiled=await compileDesign(state,panel.id,{info:{firmware,connectors:connectorLayout}},undefined,undefined,climate);
    const records=[];
    for(let offset=1;offset<compiled.wire.length;){
     const bytes=compiled.wire.readUInt32LE(offset+3);
     records.push({kind:compiled.wire[offset],data:compiled.wire.subarray(offset+7,offset+7+bytes)});
     offset+=7+bytes;
    }
    const views=records.find(record=>record.kind===15).data;
    assert.equal(views[0],12);
    const style=Pages.templateStyle(Pages.resolve(state,page.templateId),state);
    const endpoint=(icon,x)=>encodeMain(1,{objects:[
     {id:1,type:'icon',icon,x,y:148,width:24,height:24,size:24,color:style.accent},
    ]}).subarray(7);
    for(const type of ['blind','shutter','curtain']){
     const [open,closed]=Pages.coverArtwork({coverType:type});
     assert(views.includes(endpoint(open,13)),'the open icon must be on the left for '+type);
     assert(views.includes(endpoint(closed,288)),'the closed icon must be on the right for '+type);
    }
    assert(!records.some(record=>record.kind===4),'Coverings should fit panels with a full image catalogue');
    assert(compiled.values.some(binding=>binding.source.startsWith('studio-cover|')));
    assert(compiled.values.some(binding=>binding.lampReading==='cover'));
    assert(compiled.values.some(binding=>binding.lampReading==='cover-direct'));
    assert.deepEqual(compiled.customIconIds,[coverShortcut.legacyId]);
    assert(records.some(record=>record.kind===6&&record.data.includes(coverShortcut.svg)));
    assert.equal(iconCode('venetian-blind-closed'),241);
    assert.equal(iconCode(224),224);
    assert.equal(iconCode('shutter-fully-open'),247);
    if(slots.length===3&&state===initial){
     const fallback=await compileDesign(state,panel.id,{info:{firmware:'0.3.210',connectors:connectorLayout}},
      undefined,undefined,climate);
     assert(fallback.wire.includes(endpoint('window-open',13)));
     assert(!fallback.wire.includes(endpoint('shutter-fully-open',13)));
    }
    const blindsIndex=page.devices.findIndex(device=>device.coverType==='blind'&&device.id.startsWith('blinds|'));
    const pageNo=panel.pages.indexOf(page)+1;
    assert.equal(Pages.action(panel,128+blindsIndex,2,pageNo,slots.length===1?18:10),
     slots.length===1?'cover|blinds|windowcoverings_state|down':'adjust|blinds|windowcoverings_set|-5');
   }
   await assert.rejects(compileDesign(initial,options.id,{info:{firmware:'0.3.'+(Pages.COVER_BUILD-1),connectors:connectorLayout}},
    undefined,undefined,climate),/raambekleding/);
  }
 });
}

test('Homey releases a moving cover group behind a pending start, also after a failed member',async()=>{
 const Pages=require('../settings/device-pages');
 const Input=require('../lib/features/panel-control/StudioPanelInput');
 const devices=Pages.coverDevices([homey[0],homey[2]]);
 const group={id:'row',name:'Row',members:devices.map(item=>item.id),coverPress:['detail','toggle','open','move']};
 const panel={id:'p',count:3,pages:[{enabled:true,devices,deviceGroups:[group]}]};
 const stored={p:{state:{panels:[panel]},active:true,native:{values:[]}}};
 const writes=[];
 let release;
 const first=new Promise(done=>{release=done;});
 const input=new Input({homey:{settings:{get:key=>key==='studioApplied'?stored:undefined}},log(){}},
  {executeButtonAction:async action=>{
   writes.push(action);
   if(writes.length===1){await first;throw Error('offline');}
  }});
 const physical={nativeId:'test',getData:()=>({id:'p'}),getSettings:()=>({})};
 const press=code=>input.handleButton(physical,{id:'p',page:1,idx:2,code,context:128,event:'click'});
 const start=press(225),stop=press(229);
 assert.deepEqual(writes,devices.map(item=>item.actions[1]));
 release();
 await Promise.all([start,stop]);
 assert.deepEqual(writes,devices.flatMap(item=>item.actions[1]).concat(devices.map(item=>item.actions[3])));
 assert.equal(input.coverWrites.size,0);
});
