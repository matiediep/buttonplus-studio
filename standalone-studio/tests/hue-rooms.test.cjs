'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const Hue=require('../src/hue-connection.cjs');
const Preview=require('../src/local-preview.cjs');
const {isHueRoom}=require('../src/hue-lights.cjs');

/** Model a real Bridge with an independently movable plug and two different light types. */
function fixture(){
 const id='1234567890abcdef',address='192.168.1.3',writes=[];
 const lamp=(on,brightness)=>({id:randomUUID(),type:'light',owner:{rtype:'device',rid:randomUUID()},on:{on},
  ...(brightness?{dimming:{brightness}}:{}),metadata:{name:'Spot'}});
 const a=lamp(false,23),b=lamp(true,61),plug=lamp(true);
 a.color={xy:{x:0.35,y:0.45}};
 b.color_temperature={mirek:250,mirek_valid:true,mirek_schema:{mirek_minimum:153,mirek_maximum:500}};
 const group=randomUUID(),room={type:'room',id:randomUUID(),metadata:{name:'Hal'},children:[a.owner,b.owner],
  services:[{rtype:'grouped_light',rid:group}]};
 const data={hueConnection:{address}},runtime={data,weather:{readSources:async()=>new Map()}};
 const inventory={room:[room],device:[{type:'device',id:plug.owner.rid,product_data:{product_archetype:'plug'}}],true:[a,b,plug]};
 const hue=runtime.hue=new Hue(runtime,{decrypt:()=>JSON.stringify({id,address})},async(ip,reg,inspect,resource,update)=>{
  if(update){writes.push(update);return {id,result:{data:[{rid:update.id}]}};}
  return {id,result:{data:inventory[resource]}};
 });
 return {hue,room,a,b,plug,writes,group,runtime,inventory};
}

test('Room reads and controls share the existing lighting template and reflect active members',async()=>{
 const {hue,room,a,b,writes,group,runtime}=fixture();
 const device=(await hue.editorCatalogue()).devices.find(d=>d.class==='hue-room');
 const source=device.id+'|onoff';
 assert.ok(isHueRoom(source));
 assert.equal(device.name,'Hal');
 const caps=Object.fromEntries(device.capabilities.map(c=>[c.id,c.value]));
 assert.equal(caps.onoff,true);
 assert.equal(caps.dim,0.61);
 assert.ok(Number.isFinite(caps.light_hue)&&Number.isFinite(caps.light_temperature));
 const preview=await Preview.values(runtime,[source]);
 assert.equal(preview.devices[0].capabilities[0].value,true);
 let published;
 const sub=hue.subscribe(values=>{published=values.get(source)?.value;},true);
 try{
  await hue.control('toggle|'+source);
  assert.deepEqual(writes.pop(),{id:group,grouped:true,body:{on:{on:false}}});
  b.on.on=false;
  await hue.control('toggle|'+source);
  assert.equal(published,false);
  assert.equal(writes.pop().body.on.on,true);
  b.on.on=true;
  await hue.control('adjust|'+device.id+'|dim|5');
  assert.equal(writes.pop().body.dimming.brightness,66);
  for(const [key,field] of [['light_hue','color'],['light_saturation','color'],['light_temperature','color_temperature']]){
   await hue.control('adjust|'+device.id+'|'+key+'|0.04');
   const write=writes.pop();
   assert.equal(write.id,group);
   assert.ok(write.body[field]);
  }
  await hue.control('adjust|'+device.id+'|light_saturation|10');
  assert.ok(writes.pop().body.color);
  room.children=[b.owner];
  await assert.rejects(hue.control('adjust|'+device.id+'|light_hue|0.04'));
  room.children=[];
  await assert.rejects(hue.control('toggle|'+source));
  assert.equal(writes.length,0);
 }finally{sub.destroy();}
});

test('Moving a plug into a room immediately isolates writes to eligible lights, even when product reads fail',async()=>{
 const {hue,room,a,b,plug,writes,inventory}=fixture();
 const device=(await hue.editorCatalogue()).devices.find(d=>d.class==='hue-room');
 room.children.push(plug.owner);
 await hue.control('toggle|'+device.id+'|onoff');
 assert.deepEqual(new Set(writes.map(w=>w.id)),new Set([a.id,b.id]));
 assert.ok(writes.every(w=>w.body.on.on===false));
 writes.length=0;
 hue.productTypes=null;
 inventory.device=null;
 await hue.control('adjust|'+device.id+'|light_hue|0.04');
 assert.deepEqual(writes.map(w=>w.id),[a.id]);
 room.children=[plug.owner];
 assert.ok(!(await hue.editorCatalogue()).devices.some(d=>d.class==='hue-room'));
 await assert.rejects(hue.control('toggle|'+device.id+'|onoff'));
});

test('Room failures are retried and cannot silently place a design missing the room page',async()=>{
 const {hue,inventory}=fixture();
 const rooms=inventory.room;
 inventory.room=null;
 assert.equal((await hue.editorCatalogue()).devices.length,3);
 await assert.rejects(hue.editorCatalogue(true),/rooms unavailable/);
 inventory.room=rooms;
 const device=(await hue.editorCatalogue(true)).devices.find(d=>d.class==='hue-room');
 assert.ok(device);
 await assert.rejects(hue.control('toggle|'+device.id.replace('1234567890abcdef','0000000000000000')+'|onoff'));
});

for(const root of ['../vendor/studio','../../homey-app']){
 test(root+' only the direct Hue starter separates lamps, rooms and plugs and keeps all three accessible',async()=>{
  const {hue,inventory,room,a}=fixture();
  inventory.scene=[{id:randomUUID(),type:'scene',metadata:{name:'Bright room'},group:{rtype:'room',rid:room.id},
   actions:[{target:{rtype:'light',rid:a.id}}]}];
  const {devices}=await hue.editorCatalogue(true);
  const starter=require(root+'/settings/starter-design');
  const pages=require(root+'/settings/device-pages');
  const {validateState}=require(root+'/lib/StudioCompiler');
  const {compileDesign}=require(root+'/lib/native/CompileDesign');
  const state={version:1,screens:[],modules:[],panels:[],palette:require(root+'/settings/color-palette').defaults()};
  const base={id:'abcdef',name:'Test',slots:[1],firmware:'0.3.345',weather:[],clock:{langCode:'nl'},t:key=>key};
  for(const catalog of [{homey:true,devices},{homey:false,nativeHomeAssistant:true,devices}]){
   assert.ok(!starter.create(state,{...base,catalog}).pageTemplates.some(t=>t.deviceType==='room'));
  }
  for(const slots of [[1],[1,3],[1,2,3],[1,2,3,4,5]]){
   const options={...base,slots,catalog:{homey:false,devices}};
   const model=validateState(starter.create(state,options));
   const [panel]=model.panels;
   const [home,lighting,rooms,plugs]=panel.pages;
   assert.deepEqual([lighting,rooms,plugs].map(p=>p.devices.length),[2,1,1]);
   assert.equal(rooms.name,'Kamers');
   assert.ok(Object.values(home.navigation).some(item=>item.page===rooms.id));
   assert.equal(pages.resolve(model,rooms.templateId).deviceType,'room');
   assert.ok(isHueRoom(rooms.devices[0].status));
   assert.equal(rooms.returnPage,home.id);
   const compiled=await compileDesign(model,panel.id,{info:{firmware:base.firmware,connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]}});
   assert.ok(compiled.values.some(value=>isHueRoom(value.source)));
   assert.ok(compiled.wire.includes(Buffer.from('Bright room')));
   const rebuilt=starter.create(model,{...options,rebuild:true});
   assert.equal(rebuilt.pageTemplates.filter(t=>t.deviceType==='room').length,1);
  }
 });
}

test('Room scenes keep only trusted light targets and recheck the selected UUID before recall',async()=>{
 const {hue,inventory,room,plug,a,b,writes,runtime}=fixture();
 const pages=require('../vendor/studio/settings/device-pages');
 room.children.push(plug.owner);
 const scene=(...lights)=>({id:randomUUID(),type:'scene',metadata:{name:'Evening'},group:{rtype:'room',rid:room.id},
  actions:lights.map(light=>({target:{rtype:'light',rid:light.id}}))});
 const valid=scene(a,b);
 inventory.scene=[scene(),scene(a,plug),scene({id:randomUUID()}),{...scene(a),group:{rtype:'zone',rid:room.id}},
  {...scene(a),group:{rtype:'room',rid:randomUUID()}},valid];
 let reads=0;
 const request=hue.request;
 hue.request=(...args)=>{
  if(args[3]==='scene'&&!args[4])reads++;
  return request(...args);
 };
 await hue.lights(true);
 assert.equal(reads,0);
 const catalog=await hue.editorCatalogue(true);
 const roomDevice=catalog.devices.find(d=>d.class==='hue-room');
 assert.deepEqual(roomDevice.scenes,[{id:valid.id,name:'Evening'}]);
 const [item]=pages.lampDevices({controls:pages.defaultLampControls},pages.availablePageDevices({devices:[roomDevice]},true,true));
 const command=pages.deviceCommands(item,{count:3},3,64)[0].action;
 assert.deepEqual(pages.deviceCommands(item,{count:3},4,64),[]);
 assert.deepEqual(pages.deviceCommands(item,{count:3},3,65),[]);
 inventory.scene.reverse();
 const Actions=require('../src/features/panel-control/DesktopButtonActions.cjs');
 const panel={id:'test',count:3,pages:[{enabled:true,devices:[item]}]};
 runtime.data.nativeApplied={test:{token:'12345678',state:{panels:[panel]}}};
 const actions=new Actions(runtime,{native:{serial:(_,read)=>read(),readDesign:()=>Buffer.from('12345678','hex')}});
 const input=Buffer.concat([Buffer.of(1,3,64),Buffer.alloc(10)]);
 await actions.handleInput('test',input);
 await actions.handleInput('test',input);
 assert.deepEqual(writes.splice(0),[{id:valid.id,body:{recall:{action:'active'}}}]);
 valid.actions.push(...scene(plug).actions);
 await assert.rejects(hue.control(command),/Invalid Hue scene/);
 inventory.scene=[];
 await assert.rejects(hue.control(command),/Invalid Hue scene/);
 assert.equal(writes.length,0);
});

for(const root of ['../vendor/studio','../../homey-app']){
 test(root+' room keys fill available positions before paging and keep Back free',()=>{
  const pages=require(root+'/settings/device-pages');
  const status='studio-light-room:hue-room-1234567890abcdef-'+randomUUID()+'|onoff';
  const room={status,power:'toggle|'+status,level:'room|dim',temperature:'room|light_temperature',
   scenes:[{id:randomUUID(),name:'Reading'}]};
  const layout=(item,count=3)=>pages.lampSceneSheets(item,{count});
  assert.deepEqual(layout(room),[['on','scenes','dim','tint']]);
  const full={...room,hue:'room|light_hue',saturation:'room|light_saturation'};
  assert.deepEqual(layout(full),[['on','scenes','dim','hue','more'],['tint','saturation',null,null,'previous']]);
  assert.deepEqual(layout(full,4),[['on','scenes','dim','hue','tint','saturation']]);
  assert.deepEqual(layout(full,2),[['on','scenes','more'],['dim','hue','previous']]);
  assert.deepEqual(layout(full,1),[]);
  assert.deepEqual(layout({...full,scenes:[]}),[]);
  assert.deepEqual(layout({...full,status:'other|onoff'}),[]);
  for(let mask=0;mask<16;mask++){
   const item={...full};
   ['level','hue','temperature','saturation'].forEach((key,i)=>{if(!(mask&(1<<i)))delete item[key];});
   const roles=layout(item).flat().filter(id=>id&&id!=='more'&&id!=='previous'&&id!=='scenes');
   assert.deepEqual(roles,pages.lampSupportedModes(item,{count:3}).filter(Boolean));
  }
 });
}

test('Desktop dispatches only the configured colour step to compatible lamps once',async()=>{
 const Actions=require('../src/features/panel-control/DesktopButtonActions.cjs');
 const devices=[1,2].map(n=>{
  const id='studio-light-room:hue-1234567890abcdef-00000000-0000-0000-0000-00000000000'+n+'|onoff';
  return {id,status:id,actions:['toggle|'+id,null,null,null,null]};
 });
 devices[1].hue=devices[1].status.replace('onoff','light_hue');
 const page={enabled:true,templateId:'lights',devices,deviceGroups:[{id:'g',name:'Pair',members:devices.map(d=>d.id)}]};
 const state={panels:[{id:'p',count:3,pages:[page]}],pageTemplates:[{id:'lights',kind:'lamp',lampGestures:['on','off','hueUp','dim']}]};
 const writes=[];
 const runtime={data:{nativeApplied:{p:{state,token:'deadbeef'}}},hue:{control:action=>writes.push(action)}};
 const actions=new Actions(runtime,{native:{serial:(_id,fn)=>fn(),readDesign:()=>Buffer.from('deadbeef','hex')}});
 for(const code of [234,235,235]){
  const frame=Buffer.alloc(13);
  frame.set([1,3,code,code]);
  await actions.handleInput('p',frame);
 }
 assert.deepEqual(writes,['adjust|'+devices[1].hue+'|'+15/360]);
});
