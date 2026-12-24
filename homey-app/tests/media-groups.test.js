'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {StudioMediaGroups}=require('../lib/StudioMediaGroups');
const BluOS=require('../lib/BluOSVolume');

const api=players=>({devices:{getDevices:async()=>Object.fromEntries(players.map(player=>[player.id,player]))}});
const reply=body=>({ok:true,text:async()=>body});
const blu=(id,address)=>({id,name:id,driverId:BluOS.DRIVER_ID,settings:{address,port:11000}});

test('BluOS changes membership through the current coordinator without sending addresses to the editor',async()=>{
 const lead=blu('Living','192.168.1.10'),member=blu('Kitchen','192.168.1.11'),separate=blu('Study','192.168.1.12');
 const writes=[];
 const service=new StudioMediaGroups(api([lead,member,separate]),{request:async input=>{
  const url=new URL(input);
  if(url.pathname!=='/SyncStatus'){writes.push([url.hostname,url.pathname,url.searchParams.get('slave')]);return reply('<ok/>');}
  if(url.hostname===member.settings.address)return reply('<SyncStatus><master port="11000">192.168.1.10</master></SyncStatus>');
  return reply(url.hostname===lead.settings.address?'<SyncStatus><slave id="192.168.1.11" port="11000"/></SyncStatus>':'<SyncStatus/>');
 }});
 assert.deepEqual(await service.snapshot(member.id),[{id:lead.id,name:lead.name,linked:true},{id:separate.id,name:separate.name,linked:false}]);
 await service.change(member.id,lead.id,false);
 await service.change(member.id,separate.id,true);
 await service.change(lead.id,member.id,true);
 assert.deepEqual(writes,[['192.168.1.10','/RemoveSlave','192.168.1.11'],['192.168.1.10','/AddSlave','192.168.1.12']]);
});

test('Sonos uses local topology only to choose the official group action and the room that leaves',async()=>{
 const sonos=(id,playerId)=>({id,name:id,driverId:'homey:app:com.sonos:cloud',data:{playerId,householdId:'test'}});
 const root=sonos('Living','RINCON_00000000100001400'),secondary=sonos('Kitchen','RINCON_00000000110001400');
 const other=sonos('Study','RINCON_00000000120001400');
 const member=(id,n)=>`<ZoneGroupMember UUID="${id.data.playerId}" SWGen="2" Location="http://192.168.1.${n}:1400/xml/device_description.xml"/>`;
 const xml=`<ZoneGroups><ZoneGroup Coordinator="${root.data.playerId}">${member(root,10)}${member(secondary,11)}</ZoneGroup><ZoneGroup Coordinator="${other.data.playerId}">${member(other,12)}</ZoneGroup></ZoneGroups>`;
 const escaped=xml.replaceAll('<','&lt;').replaceAll('>','&gt;');
 const writes=[];
 const homey=api([root,secondary,other]);
 homey.flow={
  getFlowCardAutocomplete:async({id,name})=>{
   assert.equal(id,'homey:device:Study:cloud_join_household_player');
   assert.equal(name,'player');
   return [{id:secondary.id,name:'Sonos kitchen'}];
  },
  runFlowCardAction:async action=>{writes.push(action);},
 };
 const service=new StudioMediaGroups(homey,{discover:async()=>['192.168.1.10'],request:async url=>{
  assert.match(url,/ZoneGroupTopology\/Control$/);
  return reply(`<root><ZoneGroupState>${escaped}</ZoneGroupState></root>`);
 }});
 assert.equal((await service.snapshot(secondary.id))[0].linked,true);
 await service.change(secondary.id,root.id,false);
 await service.change(secondary.id,other.id,true);
 assert.deepEqual(writes,[
  {id:'homey:device:Kitchen:cloud_leave_current_group',args:{}},
  {id:'homey:device:Study:cloud_join_household_player',args:{player:{id:secondary.id,name:'Sonos kitchen'}}},
 ]);
});

test('complete Sonos groups from Homey work without reaching the local speakers',async()=>{
 const sonos=(id,name,label)=>({id,name,driverId:'homey:app:com.sonos:cloud',data:{householdId:'test'},
  capabilitiesObj:{sonos_group:{value:label}}});
 const root=sonos('living','Living','Living + 1');
 const member=sonos('kitchen','Kitchen','Living + 1');
 const other=sonos('study','Study','Study');
 const homey=api([root,member,other]);
 const writes=[];
 homey.flow={
  getFlowCardAutocomplete:async()=>[{id:root.id,name:root.name}],
  runFlowCardAction:async action=>{writes.push(action);},
 };
 const service=new StudioMediaGroups(homey,{discover:async()=>assert.fail('complete Homey groups require no discovery')});
 assert.deepEqual((await service.snapshot(root.id)).map(row=>row.linked),[true,false]);
 await service.change(root.id,other.id,true);
 assert.deepEqual(writes,[{id:'homey:device:study:cloud_join_household_player',
  args:{player:{id:root.id,name:root.name}}}]);
});

test('placed group bindings follow external grouping and prioritize live readings during replay',{timeout:5000},async()=>{
 const Bindings=require('../lib/StudioBindings');
 const {mediaGroupSource}=require('../settings/device-pages');
 const living=blu('Living','192.168.1.10'),kitchen=blu('Kitchen','192.168.1.11');
 let grouped=false,groupReadGate;
 const lookedUp=[],feeds=new Map(),delivered=[],prioritized=[];
 const {promise:firstWrite,resolve:started}=Promise.withResolvers();
 const {promise:paused,resolve:resume}=Promise.withResolvers();
 let pauseNext=false;
 const homey={
  devices:{getDevice:async({id})=>{lookedUp.push(id);return id===living.id?living:kitchen;}},
  async subscribeDeviceEvents(uri,events){
   feeds.set(uri,events);
   return {unsubscribe(){feeds.delete(uri);}};
  },
 };
 const groups=new StudioMediaGroups(homey,{request:async input=>{
  const url=new URL(input);
  assert.equal(url.pathname,'/SyncStatus');
  if(groupReadGate)await groupReadGate.promise;
  return reply(grouped?'<SyncStatus><slave id="192.168.1.11" port="11000"/></SyncStatus>':'<SyncStatus/>');
 }});
 const item={status:'Living|speaker_playing',actions:Array(7).fill(null),groups:[{id:kitchen.id,name:kitchen.name}]};
 const source=mediaGroupSource(item.status);
 const snapshot={pageCount:1,active:true,verified:true,
  state:{panels:[{id:'panel',pages:[{enabled:true,devices:[item]}]}],screens:[]},
  native:{token:'1234abcd',switches:[],values:[{id:7,source,raw:true},{id:8,source,raw:true}]}};
 const panel={nativeDesignReady:true,firmwareVersion:'0.3.194',page:2,nativeId:'a63fe4',
  getData:()=>({id:'panel'}),error:assert.fail,homey:{
   settings:{get:name=>name==='studioApplied'?{panel:snapshot}:undefined},
   app:{api:homey,studio:{mediaGroups:groups,canUpload:()=>true},
    runtime:{native:{valueQueue:{prioritize:id=>prioritized.push(id)},async value(_panel,id,value){
     delivered.push([id,value]);
     if(!pauseNext)return;
     pauseNext=false;
     started();
     await paused;
    }}}},
  }};
 const bindings=new Bindings(panel);
 const enteredWasteRead=Promise.withResolvers(), releaseWasteRead=Promise.withResolvers();
 bindings.refreshWaste=async()=>{
  enteredWasteRead.resolve();
  await releaseWasteRead.promise;
 };
 const starting=bindings.start(true);
 await enteredWasteRead.promise;
 await bindings.media.groupRefresh;
 assert.deepEqual(lookedUp,['Living','Kitchen']);
 releaseWasteRead.resolve();
 await starting;
 await new Promise(resolve=>setImmediate(resolve));
 await bindings.queue;
 delivered.length=0;
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 feeds.get('homey:device:Kitchen').onEvent('capability',{capabilityId:'speaker_volume'});
 await flush();
 assert.equal(lookedUp.length,2);
 pauseNext=true;
 const replay=bindings.replay();
 await firstWrite;
 grouped=true;
 feeds.get('homey:device:Kitchen').onEvent('capability',{capabilityId:'sonos_group'});
 feeds.get('homey:device:Living').onEvent('capability',{capabilityId:'sonos_group'});
 await flush();
 assert.deepEqual(prioritized,[panel.nativeId]);
 resume();
 await replay;
 await bindings.queue;
 await bindings.refreshMediaGroups();
 await bindings.queue;
 assert.deepEqual(delivered,[[7,'0'],[8,'1:1'],[7,'1:1']]);
 assert.deepEqual(lookedUp,['Living','Kitchen','Living','Kitchen','Living','Kitchen']);
 panel.nativeDesignReady=false;
 await bindings.refreshMediaGroups();
 assert.equal(lookedUp.length,6);
 panel.nativeDesignReady=true;
 grouped=false;
 groupReadGate=Promise.withResolvers();
 feeds.get('homey:device:Kitchen').onReconnect();
 await flush();
 assert.equal(lookedUp.length,8);
 await bindings.stop();
 groupReadGate.resolve();
 await flush();
 assert.deepEqual(delivered,[[7,'0'],[8,'1:1'],[7,'1:1']]);
 assert.equal(feeds.size,0);
});

test('media badges are shared across three players and separate groups',()=>{
 const {mediaGroupNumbers}=require('../settings/device-pages');
 const players=new Map([
  ['living',['coordinator']],['office',['kitchen']],['solo',[]],
  ['garden',['coordinator']],['kitchen',['office']],['bedroom',['garden']],
 ]);
 assert.deepEqual([...mediaGroupNumbers(players)],
  [['living',1],['office',2],['garden',1],['kitchen',2],['bedroom',1]]);
});

test('preview reuses only the player index and reads current group state for the requested system',async()=>{
 const make=(id,name,householdId,group)=>({id,name,driverId:'homey:app:com.sonos:cloud',data:{householdId},
  capabilitiesObj:{sonos_group:{value:group}}});
 const player=make('a','Living','first','Living + 1');
 const peer=make('b','Kitchen','first','Living + 1');
 const other=make('c','Study','second','Study');
 const list=[player,peer,other,{id:'light',driverId:'homey:app:some:light'}];
 const seen=[];
 let scans=0;
 const api={devices:{
  projectDevices:async project=>{
   scans++;
   await new Promise(resolve=>setImmediate(resolve));
   return Object.fromEntries(list.flatMap(item=>{
    const projected=project(item,item.id);
    return projected?[[item.id,projected]]:[];
   }));
  },
  getDevice:async({id})=>{seen.push(id);return list.find(item=>item.id===id);},
 }};
 const groups=new StudioMediaGroups(api,{discover:async()=>assert.fail('complete Sonos groups require no discovery')});
 const requests=await Promise.all([groups.previewDevices(['a']),groups.previewDevices(['a','b'])]);
 assert.equal(scans,1);
 assert.deepEqual(requests.map(devices=>devices.map(device=>device.id)),[['a','b'],['a','b']]);
 assert.deepEqual(groups.previewIndex.players,[{id:'a',provider:'sonos:first'},{id:'b',provider:'sonos:first'},{id:'c',provider:'sonos:second'}]);
 assert.deepEqual(await groups.snapshot('a',undefined,requests[0]),[{id:'b',name:'Kitchen',linked:true}]);
 player.capabilitiesObj.sonos_group.value='Living';
 peer.capabilitiesObj.sonos_group.value='Kitchen';
 assert.deepEqual(await groups.snapshot('a',undefined,groups.previewDevices(['a'])),[{id:'b',name:'Kitchen',linked:false}]);
 assert.deepEqual(seen,['a','b','a','b','a','b']);
 assert.equal(scans,1);
 groups.previewIndex.expires=0;
 await groups.previewDevices(['c']);
 assert.equal(scans,2);
 assert.equal(seen.at(-1),'c');
});

test('BluOS volume is sent to the live group coordinator',async()=>{
 const leader=blu('living','192.168.1.10'),member=blu('kitchen','192.168.1.11');
 const commands=[];
 let masterVolume=' volume="31"';
 const groups=new StudioMediaGroups(api([leader,member]),{request:async input=>{
  const url=new URL(input);
  if(url.pathname==='/SyncStatus')return reply(url.hostname===leader.settings.address?
   '<SyncStatus'+masterVolume+'><slave id="192.168.1.11" port="11000"/></SyncStatus>':
   '<SyncStatus volume="70"><master port="11000">192.168.1.10</master></SyncStatus>');
  if(url.pathname==='/Volume'){
   commands.push([url.hostname,url.searchParams.get('level'),url.searchParams.get('tell_slaves')]);
   return reply('<volume>31</volume>');
  }
  throw new Error('Unexpected request');
 }});
 const execute=()=>assert.fail('provider group command replaces separate player commands');
 await assert.rejects(groups.control(member.id,'volume',5,execute,[member.id]),/niet gedeeld/);
 const confirmed=await groups.control(member.id,'volume',5,execute);
 assert.deepEqual(confirmed.members,['living','kitchen']);
 assert.deepEqual(commands,[['192.168.1.10','36','1']]);

 masterVolume='';
 commands.length=0;
 await groups.control(member.id,'volume',-5,execute);
 assert.deepEqual(commands,[['192.168.1.10',null,null],['192.168.1.10','26','1']]);
});

test('Sonos group volume uses the current coordinator rather than each player',async()=>{
 const sonos=(id,playerId)=>({id,name:id,driverId:'homey:app:com.sonos:cloud',data:{playerId,householdId:'test'}});
 const root=sonos('Living','RINCON_00000000100001400'),secondary=sonos('Kitchen','RINCON_00000000110001400');
 const node=(item,n)=>`<ZoneGroupMember UUID="${item.data.playerId}" SWGen="2" Location="http://192.168.1.${n}:1400/xml/device_description.xml"/>`;
 const xml=`<ZoneGroups><ZoneGroup Coordinator="${root.data.playerId}">${node(root,10)}${node(secondary,11)}</ZoneGroup></ZoneGroups>`;
 const escaped=xml.replaceAll('<','&lt;').replaceAll('>','&gt;');
 const commands=[];
 const groups=new StudioMediaGroups(api([root,secondary]),{discover:async()=>['192.168.1.10'],request:async(input,options)=>{
  const url=new URL(input);
  if(url.pathname.endsWith('ZoneGroupTopology/Control'))return reply(`<root><ZoneGroupState>${escaped}</ZoneGroupState></root>`);
  if(url.pathname.endsWith('device_description.xml'))return reply(`<root><device><UDN>uuid:${root.data.playerId}</UDN></device></root>`);
  commands.push([url.hostname,url.pathname,options.body]);
  return reply('<Envelope><Body><SetRelativeGroupVolumeResponse/></Body></Envelope>');
 }});
 const confirmed=await groups.control(secondary.id,'volume',-5,()=>assert.fail('provider group command'));
 assert.deepEqual(confirmed.members,['Living','Kitchen']);
 assert.equal(commands.length,1);
 assert.deepEqual(commands[0].slice(0,2),['192.168.1.10','/MediaRenderer/GroupRenderingControl/Control']);
 assert.match(commands[0][2],/<Adjustment>-5<\/Adjustment>/);
});

test('a BluOS favorite from a member uses the matching preset ID on the coordinator',async t=>{
 const member=blu('kitchen','192.168.1.11'),leader=blu('living','192.168.1.10');
 const source='TuneIn:station/2';
 t.mock.method(BluOS,'listPresets',async player=>player===member?
  [{id:'7',name:'Radio Twee',source}]:[{id:'12',name:'Radio Twee',source}]);
 const writes=[];
 t.mock.method(BluOS,'playPreset',async (player,id)=>writes.push([player.id,id]));
 await require('../lib/StudioMediaFavorites').playGroup({},null,member,leader,'7');
 assert.deepEqual(writes,[['living','12']]);
});

test('Sonos group mute follows the coordinator, works solo and requires all delegated rooms',async t=>{
 const player=(id,uid)=>({id,driverId:'homey:app:com.sonos:cloud',data:{householdId:'test',playerId:uid}});
 const anchor=player('a','RINCON_111111111111'),peer=player('b','RINCON_222222222222');
 const players={a:anchor,b:peer},states={a:false,b:false},writes=[],updates=[];
 const homey={devices:{getDevice:async({id})=>players[id]}};
 let grouped=true,bad=false;
 const service=new StudioMediaGroups(homey,{request:async(url,{body}={})=>{
   const id=url.includes('192.168.1.11:')?'b':'a';
   if(!body)return reply('<root><UDN>uuid:'+players[id].data.playerId+'</UDN></root>');
   const write=body.includes('SetGroupMute');
   if(write){
     assert.match(body,/<DesiredMute>[01]<\/DesiredMute>/);
     states[id]=body.includes('<DesiredMute>1');
     writes.push([id,states[id]]);
   }
   const verb=write?'SetGroupMute':'GetGroupMute';
   return reply('<Envelope><Body><'+verb+'Response><CurrentMute>'+
     (bad?'unknown':Number(states[id]))+'</CurrentMute></'+verb+'Response></Body></Envelope>');
 }});
 service.readSonos=async()=>new Map(Object.values(players).map(({id,data})=>[data.playerId,{
   coordinator:grouped?peer.data.playerId:data.playerId,host:'192.168.1.'+(id==='a'?10:11)}]));
 const Actions=require('../lib/features/panel-control/StudioButtonActions');
 const actions=new Actions({app:{api:homey},mediaGroups:service});
 const action='toggle|a|sonos_group_mute';
 const observer=service.observeMute(anchor,reading=>updates.push(reading.value));
 t.after(()=>observer.destroy());
 await assert.rejects(actions.executeButtonAction(action,['a']),/gedeeld/);
 assert.equal((await actions.executeButtonAction(action,['a','b'])).value,true);
 grouped=false;
 await Promise.all([actions.executeButtonAction(action),actions.executeButtonAction(action)]);
 assert.deepEqual(writes,[['b',true],['a',true],['a',false]]);
 assert.deepEqual(updates,[false,true,false]);
 bad=true;
 await assert.rejects(actions.executeButtonAction(action),/dempstatus/);
 assert.equal(writes.length,3);
});

test('a confirmed peer remains selectable during a failed read and recovers without repeating a command',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {StudioMediaValues}=require('../lib/StudioMediaValues');
 const pages=require('../settings/device-pages');
 const ids=['a','b','c'];
 const entries=ids.map(id=>({status:id+'|speaker_playing',groups:ids.filter(peer=>peer!==id).map(id=>({id}))}));
 const sources=entries.map(item=>pages.mediaGroupSource(item.status));
 const values=new Map();
 let failed=true,joined=true,reads=0,commands=0;
 const groups={
  readPlayers:()=>{reads++;return Promise.resolve([]);},
  snapshot:async(id,peers)=>{
   if(failed&&id==='b')throw new Error('unavailable');
   return peers.map(peer=>({id:peer,linked:joined||id!=='b'&&peer!=='b'}));
  },
 };
 const media=new StudioMediaValues({studio:{mediaGroups:groups,log:()=>{},
  mediaGroupCommand:async()=>{commands++;throw new Error('unconfirmed');}}},
 'panel',entries,new Set(sources),{canRefreshGroups:()=>true,firmwareVersion:()=>'0.3.363',
  readValue:key=>values.get(key),publishValues:rows=>rows.forEach(([key,value])=>values.set(key,value))});
 const readings=()=>sources.map(key=>values.get(key).value);
 await media.refreshGroups();
 assert.deepEqual(readings(),['11:1','--:1','11:1']);
 failed=false;
 t.mock.timers.tick(2000);
 await media.groupRefresh;
 assert.deepEqual(readings(),['11:1','11:1','11:1']);
 assert.equal(reads,2);
 failed=true;
 joined=false;
 await media.refreshGroups();
 assert.deepEqual(readings(),['01:1','--','10:1']);
 t.mock.timers.tick(2000);
 await media.groupRefresh;
 t.mock.timers.tick(10000);
 assert.equal(reads,4);
 await media.refreshGrouping(entries[1],{command:'media-group-leave'});
 await media.groupRefresh;
 await media.stop();
 t.mock.timers.tick(10000);
 assert.equal(commands,1);
 assert.equal(reads,5);
});

test('panels share pending BluOS reads but commands, failures and completed reads stay fresh',async t=>{
 const {StudioMediaValues}=require('../lib/StudioMediaValues');
 const jobs=[],updates=[],errors=[];
 t.mock.method(BluOS,'readMedia',()=>new Promise((resolve,reject)=>jobs.push({resolve,reject})));
 const app={getHomeyDeviceById:async id=>blu(id,'192.0.2.1'),runtime:{diagnostics:{error:(_,error)=>errors.push(error)}}};
 const item={status:'d|speaker_playing',level:'d|volume_set'};
 const panel=id=>new StudioMediaValues(app,id,[item],new Set(),{
  readValue:()=>null,publishValues:rows=>updates.push([id,rows[0][1].value]),
 });
 const a=panel('a'),b=panel('b');
 const old=a.refreshPlayer(item),other=b.refreshPlayer(item);
 await Promise.resolve();
 assert.equal(jobs.length,1);
 const fresh=a.refreshPlayer(item,{afterCommand:true});
 await Promise.resolve();
 assert.equal(jobs.length,2);

 const joined=b.refreshPlayer(item);
 await Promise.resolve();
 assert.equal(jobs.length,2);
 jobs[1].resolve({volume_set:0.5});
 await fresh;
 jobs[0].resolve({volume_set:0.2});
 await Promise.all([old,other,joined]);
 assert.deepEqual(updates,[['a',0.5],['b',0.5]]);
 const failed=a.refreshPlayer(item);
 await Promise.resolve();
 jobs[2].reject(new Error('offline'));
 await failed;
 assert.equal(errors.length,1);
 const retry=b.refreshPlayer(item);
 await Promise.resolve();
 jobs[3].resolve({volume_set:0.6});
 await retry;
 assert.deepEqual(updates.at(-1),['b',0.6]);
});

test('a late BluOS change refreshes one shared snapshot for all panels and fields',async t=>{
 const {StudioMediaValues}=require('../lib/StudioMediaValues');
 const device=blu('d','192.0.2.1'),app={getHomeyDeviceById:async()=>device};
 const item={status:'d|speaker_playing',level:'d|volume_set',title:'d|speaker_track'};
 const gate=Promise.withResolvers(),started=Promise.withResolvers();
 const read=t.mock.method(BluOS,'readMedia',async()=>{
  if(read.mock.callCount()===0){started.resolve();return gate.promise;}
  return {volume_set:0.5,speaker_track:'New',speaker_playing:true};
 });
 const updates=[];
 const panel=id=>new StudioMediaValues(app,id,[item],new Set(),{
  readValue:()=>null,publishValues:rows=>updates.push([id,...rows.map(([,v])=>v.value)]),
 });
 const a=panel('a'),b=panel('b');
 const initial=a.refreshPlayer(item);
 await started.promise;
 const changes=[a,b].flatMap(p=>[item.level,item.title,item.status].map(key=>p.capabilityRefresh(key,device)()));
 gate.resolve({volume_set:0.2,speaker_track:'Old'});
 await Promise.all([initial,...changes]);
 assert.equal(read.mock.callCount(),2);
 assert.deepEqual(updates.sort(),[['a',true,0.5,'New'],['b',true,0.5,'New']]);
});

test('Sonos group snapshots share one inventory but a later mute uses the new coordinator',async t=>{
 const player=(id,uid)=>({id,driverId:'homey:app:com.sonos:cloud',data:{householdId:'test',playerId:uid}});
 const a=player('a','RINCON_111111111111'),b=player('b','RINCON_222222222222');
 const gate=Promise.withResolvers(),started=Promise.withResolvers();
 let grouped=true,reads=0,muted=false;
 const writes=[];
 t.mock.method(require('../lib/StudioSonos'),'localTopology',async()=>{
  const coordinator=grouped?b:a;
  if(++reads===1){started.resolve();await gate.promise;}
  return new Map([a,b].map(p=>[p.data.playerId,{coordinator:p===b?b.data.playerId:coordinator.data.playerId,
   host:p===a?'192.168.1.10':'192.168.1.11'}]));
 });
 const service=new StudioMediaGroups(api([a,b]),{request:async(input,{body}={})=>{
  const url=new URL(input),target=url.hostname.endsWith('.10')?a:b;
  if(url.pathname.endsWith('device_description.xml'))return reply('<root><device><UDN>uuid:'+target.data.playerId+'</UDN></device></root>');
  const write=body.includes('SetGroupMute');
  if(write){writes.push(target.id);muted=true;}
  const verb=write?'SetGroupMute':'GetGroupMute';
  return reply('<Envelope><Body><'+verb+'Response><CurrentMute>'+Number(muted)+'</CurrentMute></'+verb+'Response></Body></Envelope>');
 }});
 const inventory=Promise.resolve([a,b]);
 const first=service.snapshot('a',['b'],inventory),peer=service.snapshot('b',['a'],inventory);
 await started.promise;
 grouped=false;
 const change=service.mute(a,()=>true);
 const later=service.snapshot('a',['b'],Promise.resolve([a,b]));
 await new Promise(resolve=>setImmediate(resolve));
 gate.resolve();
 const [old,other,,current]=await Promise.all([first,peer,change,later]);
 assert.equal(old[0].linked,true);
 assert.equal(other[0].linked,true);
 assert.deepEqual(writes,['a']);
 assert.equal(current[0].linked,false);
 assert.equal(reads,3);
});

test('Sonos and other Homey players retain live values during a slower fallback read',async()=>{
 const {StudioMediaValues}=require('../lib/StudioMediaValues');
 for(const driverId of ['homey:app:com.sonos:cloud','homey:app:example:player']){
  const item={status:'d|speaker_playing',level:'d|volume_set',title:'d|speaker_track'};
  const device={id:'d',driverId,capabilitiesObj:{volume_set:{value:0.2},speaker_track:{value:'Old'}}};
  const gate=Promise.withResolvers(),values=new Map();
  const panel=new StudioMediaValues({getHomeyDeviceById:()=>gate.promise},'a',[item],new Set(),{
   readValue:key=>values.get(key),publishValues:rows=>rows.forEach(([key,value])=>values.set(key,value)),
  });
  const slow=panel.refreshPlayer(item);
  assert.equal(panel.capabilityRefresh(item.level,device),undefined);
  values.set(item.level,{value:0.5});
  values.set(item.title,{value:'New'});
  gate.resolve(device);
  await slow;
  assert.equal(values.get(item.level).value,0.5);
  assert.equal(values.get(item.title).value,'New');
 }
});

test('queued Sonos leave and playback use membership after the preceding join',async()=>{
 const room=(id,label)=>({id,name:id,driverId:'homey:app:com.sonos:cloud',data:{householdId:'test'},
  capabilitiesObj:{sonos_group:{value:label}}});
 const joined=Promise.withResolvers(),started=Promise.withResolvers();
 const calls=[];
 let linked=false;
 const homey={devices:{getDevices:async()=>({
  A:room('A',linked?'A + 1':'A'),B:room('B',linked?'A + 1':'B'),
 })},flow:{
  getFlowCardAutocomplete:async()=>[{id:'A',name:'A'}],
  runFlowCardAction:async action=>{
   calls.push(action.id);
   if(action.id.includes('join')){started.resolve();await joined.promise;linked=true;}
   else linked=false;
  },
 }};
 const service=new StudioMediaGroups(homey,{discover:async()=>assert.fail('complete group')});
 const join=service.change('A','B',true);
 await started.promise;
 const play=service.control('B','play',null,action=>calls.push(action));
 const leave=service.change('A','B',false);
 await new Promise(resolve=>setImmediate(resolve));
 joined.resolve();
 await Promise.all([join,play,leave]);
 assert.deepEqual(calls,['homey:device:B:cloud_join_household_player','on|A|speaker_playing','homey:device:B:cloud_leave_current_group']);
});

test('a change during a failed shared read recovers once and skips stopped panels',async t=>{
 const {StudioMediaValues}=require('../lib/StudioMediaValues');
 const app={getHomeyDeviceById:async id=>blu(id,'192.0.2.1')};
 const jobs=[],updates=[];
 t.mock.method(BluOS,'readMedia',()=>{
  const job=Promise.withResolvers();
  jobs.push(job);
  return job.promise;
 });
 const create=id=>{
  const item={status:id+'|speaker_playing',level:id+'|volume_set'};
  const panel=new StudioMediaValues(app,id,[item],new Set(),{
   readValue:()=>null,publishValues:rows=>updates.push([id,rows[0][1].value]),
  });
  return {panel,read:panel.refreshPlayer(item),change:panel.capabilityRefresh(item.level,blu(id,'192.0.2.1'))};
 };
 const a=create('a'),b=create('b');
 await Promise.resolve();
 assert.equal(jobs.length,1);
 await a.panel.stop();
 for(let i=0;i<20;i++)b.change();
 jobs[0].reject(new Error('timeout'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(jobs.length,2);
 jobs[1].resolve({volume_set:0.6});
 await Promise.all([a.read,b.read]);
 assert.deepEqual(updates,[['b',0.6]]);
});
