'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Sonos=require('../lib/StudioSonos');
const local=require('../lib/SonosFavorites');

const device={id:'speaker',driverId:'homey:app:com.sonos:cloud'};
const card='homey:device:speaker:cloud_play_sonos_favorite';

test('Homey favorite options carry artwork and remain compatible with placed Sonos IDs',async t=>{
 const given=[
  {id:'7',name:'Radio',image:'http://o.scdn.co/image/logo',description:'Original option'},
  {id:'34',name:'Album',image:'/getaa?u=album'},
  {id:'28',name:'Another album'},
 ];
 const calls=[];
 const api={flow:{
  getFlowCardAutocomplete:async request=>{assert.deepEqual(request,{id:card,name:'favorite'});return given;},
  runFlowCardAction:async request=>{calls.push(request);},
 }};
 const address=t.mock.method(local,'findPlayer',async()=>({host:'192.168.1.20'}));
 const images=t.mock.method(local,'readFavorites',async host=>{
  assert.equal(host,'192.168.1.20');
  return [{id:'FV:2/28',name:'Another album',image:'https://example.com/art.png'}];
 });
 assert.deepEqual((await Sonos.favorites(api,device)).map(row=>row.image),['https://o.scdn.co/image/logo',undefined,undefined]);
 assert.equal(address.mock.callCount(),0);
 assert.deepEqual((await Sonos.favorites(api,device,{includeArtwork:true})).map(row=>row.image),
  ['https://o.scdn.co/image/logo','http://192.168.1.20:1400/getaa?u=album','https://example.com/art.png']);
 assert.equal(images.mock.callCount(),1);
 await Sonos.play(api,undefined,device,'FV:2/7');
 assert.deepEqual(calls,[{id:card,args:{favorite:given[0]}}]);
 assert.equal(address.mock.callCount(),1);
});

test('Sonos playback keeps the permission error without a paired local address',async()=>{
 const api={devices:{getDevices:async()=>({})},flow:{
  getFlowCardAutocomplete:async()=>[{id:'7',name:'Radio'}],
  runFlowCardAction:async()=>{throw new Error('Missing Scopes');},
 }};
 await assert.rejects(Sonos.play(api,undefined,device,'7'),/Sonos-speaker niet lokaal bereiken/);
});

test('Sonos uses a verified LocalAPI pairing when Homey refuses the favorite card',async t=>{
 const option={id:'7',name:'Radio'};
 const companion={driverId:'homey:app:nl.xiut.sonoslocal:sonos_speaker',settings:{ip:'192.168.11.20'}};
 const topology=new Map();
 const verify=t.mock.method(local,'pairedTopology',async()=>topology);
 const play=t.mock.method(local,'playPaired',async()=>{});
 const api={devices:{getDevices:async()=>({companion})},flow:{
  getFlowCardAutocomplete:async()=>[option],
  runFlowCardAction:async()=>{throw new Error('Missing Scopes');},
 }};
 await Sonos.play(api,undefined,device,option.id);
 assert.deepEqual(verify.mock.calls[0].arguments,[device,[companion],undefined]);
 assert.deepEqual(play.mock.calls[0].arguments,[device,'FV:2/7',topology]);
 api.flow.runFlowCardAction=async()=>{throw new Error('Homey timed out');};
 await assert.rejects(Sonos.play(api,undefined,device,option.id),/timed out/);
 assert.equal(play.mock.callCount(),1);
});

test('Sonos finds the official player through the saved address of a different room in its group',async()=>{
 const seed='192.168.11.20',other='192.168.11.21';
 const seedId='RINCON_00000000100001400',otherId='RINCON_00000000110001400';
 const target={data:{playerId:otherId}};
 const devices=[
  {driverId:'homey:app:nl.xiut.sonoslocal:sonos_speaker',settings:{ip:seed}},
  {driverId:'homey:app:nl.xiut.sonoslocal:sonos_speaker',settings:{ip:'8.8.8.8'}},
  {driverId:'homey:app:unrelated:speaker',settings:{ip:'192.168.11.23'}},
 ];
 const member=(id,ip)=>`<ZoneGroupMember UUID="${id}" Location="http://${ip}:1400/xml/device_description.xml"/>`;
 const xml=`<ZoneGroups><ZoneGroup Coordinator="${seedId}">${member(seedId,seed)}${member(otherId,other)}</ZoneGroup></ZoneGroups>`;
 const options={find:()=>assert.fail('SSDP should not run'),request:async input=>{
  const url=new URL(input);
  assert.equal(url.hostname,seed);
  const body=url.pathname.endsWith('.xml')?`<root><device><UDN>uuid:${seedId}</UDN></device></root>`:
   `<root><ZoneGroupState>${xml.replaceAll('<','&lt;').replaceAll('>','&gt;')}</ZoneGroupState></root>`;
  return {ok:true,text:async()=>body};
 }};
 assert.deepEqual(await local.findPlayer(target,{...options,devices}),{id:otherId,host:other});
 assert.deepEqual(await local.findPlayer(target,{...options,address:seed}),{id:otherId,host:other});
});

test('Homey matches Sonos favorite reference types to the original playback IDs',async t=>{
 const types=['object.item.audioItem.audioBroadcast','object.container.playlistContainer',
  'object.container.album.musicAlbum','object.item.audioItem.musicTrack'];
 const encode=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const didl='<DIDL-Lite>'+types.map((type,index)=>'<item id="FV:2/'+index+'"><title>Local '+index+
  '</title><resMD>'+encode('<DIDL-Lite><item><class>'+type+'</class></item></DIDL-Lite>')+'</resMD></item>').join('')+
  '</DIDL-Lite>';
 const reply='<Envelope><Body><BrowseResponse><Result>'+encode(didl)+'</Result><NumberReturned>4</NumberReturned>'+
  '<TotalMatches>4</TotalMatches></BrowseResponse></Body></Envelope>';
 const read=local.readFavorites;
 t.mock.method(local,'readFavorites',host=>read(host,async()=>({ok:true,text:async()=>reply})));
 const find=t.mock.method(local,'findPlayer',async()=>({host:'192.168.1.20'}));
 const api={flow:{getFlowCardAutocomplete:async()=>types.map((_,index)=>({id:String(index),name:'Homey '+index}))}};
 const result=await Sonos.favorites(api,device,{includeCategories:true});
 assert.deepEqual(result.items.map(({id,category})=>[id,category]),[
  ['0','stations'],['1','playlists'],['2','albums'],['3',undefined],
 ]);
 find.mock.mockImplementation(async()=>{throw new Error('Local connection unavailable');});
 assert.equal((await Sonos.favorites(api,device,{includeCategories:true})).length,4);
 api.flow.getFlowCardAutocomplete=async()=>[];
 assert.deepEqual(await Sonos.favorites(api,device,{includeCategories:true}),{items:[]});
});

test('a manual Sonos address is verified, optional and scoped to one household',async t=>{
 t.mock.method(local,'discoveredTopology',async()=>null);
 const player={...device,name:'Kitchen',data:{householdId:'first',playerId:'RINCON_00000000100001400'}};
 const other={...device,id:'other',name:'Office',data:{householdId:'second',playerId:'RINCON_00000000110001400'}};
 const seed='192.168.11.20';
 const api={devices:{getDevices:async()=>({player,other})},flow:{
  getFlowCardAutocomplete:async()=>[{id:'7',name:'Radio'}],
  runFlowCardAction:async()=>{throw new Error('Missing Scopes');},
 }};
 const values=new Map();
 const settings={get:key=>values.get(key),set:(key,value)=>values.set(key,value)};
 const topology=new Map([[local.sonosId(player),{host:seed}]]);
 const verify=t.mock.method(local,'topologyAt',async target=>(Array.isArray(target)?target.includes(player):target===player)?topology:null);
 const run=t.mock.method(local,'playPaired',async()=>{});
 const update=(operation,id,address)=>Sonos.addressSettings(api,settings,{operation,id,address});

 await assert.rejects(update('save','first','8.8.8.8'),/lokaal IPv4/);
 assert.equal(verify.mock.callCount(),0);
 await update('test','first',seed);
 assert.equal(Sonos.localAddress(settings,player),undefined);
 await assert.rejects(update('save','second',seed),/ander Sonos-systeem/);
 await update('save','first',seed);
 assert.deepEqual((await Sonos.addressSettings(api,settings)).systems,[
  {id:'first',rooms:['Kitchen'],address:seed},{id:'second',rooms:['Office'],address:''},
 ]);
 assert.equal(Sonos.localAddress(settings,other),undefined);
 const metadata=t.mock.method(local,'readFavorites',async()=>[]);
 await Sonos.favorites(api,player,{includeCategories:true,settings});
 assert.equal(metadata.mock.calls[0].arguments[0],seed);

 await Sonos.play(api,settings,player,'7');
 assert.deepEqual(run.mock.calls[0].arguments,[player,'FV:2/7',topology]);
 const verificationCount=verify.mock.callCount();
 await update('save','first','');
 assert.equal(Sonos.localAddress(settings,player),undefined);
 await assert.rejects(Sonos.play(api,settings,player,'7'),/Sonos-speaker niet lokaal bereiken/);
 assert.equal(verify.mock.callCount(),verificationCount);
});

test('Sonos asks a known peer for a moved address and retries a safe local operation once',async t=>{
 const playerId='RINCON_00000000100001400',peerId='RINCON_00000000110001400';
 const target={...device,data:{householdId:'house',playerId}};
 const old='192.168.11.20',updated='192.168.11.22',peer='192.168.11.21';
 const topology=address=>new Map([[playerId,{host:address}],[peerId,{host:peer}]]);
 let stored={house:{address:old,peers:{[playerId]:old,[peerId]:peer}}};
 const settings={get:()=>stored,set:(_key,value)=>{stored=value;}};
 const read=t.mock.method(local,'topologyAt',async (_target,host,_request,expected)=>{
  assert.equal(host,peer);
  assert.equal(expected,peerId);
  return topology(updated);
 });
 const tried=[];
 await Sonos.retryAtNewAddress(settings,target,[],undefined,topology(old),async members=>{
  const address=members.get(playerId).host;
  tried.push(address);
  return local.atPlayer(playerId,address,()=>{
   if(address===old)throw new Error('Unreachable');
  });
 });
 assert.deepEqual(tried,[old,updated]);
 assert.equal(stored.house.peers[playerId],updated);
 assert.equal(stored.house.address,old);
 assert.equal(read.mock.callCount(),1);
 await assert.rejects(Sonos.retryAtNewAddress(settings,target,[],undefined,topology(updated),()=>{
  throw new Error('Uncertain write result');
 }),/Uncertain write result/);
 assert.equal(read.mock.callCount(),1);
});

test('Sonos can use automatic discovery when the official Flow action lacks permission',async t=>{
 const player={...device,data:{householdId:'test',playerId:'RINCON_00000000100001400'}};
 const topology=new Map([[local.sonosId(player),{host:'192.168.11.20'}]]);
 const discovery=t.mock.method(local,'discoveredTopology',async()=>topology);
 const play=t.mock.method(local,'playPaired',async()=>{});
 const api={devices:{getDevices:async()=>({player})},flow:{
  getFlowCardAutocomplete:async()=>[{id:'7',name:'Radio'}],
  runFlowCardAction:async()=>{throw new Error('Missing Scopes');},
 }};
 const settings={get:()=>undefined};
 await Sonos.play(api,settings,player,'7');
 assert.deepEqual(discovery.mock.calls[0].arguments,[player,[player]]);
 assert.deepEqual(play.mock.calls[0].arguments,[player,'FV:2/7',topology]);
});

test('local Sonos grouping sends the mandatory AVTransport InstanceID',async()=>{
 const leadId='RINCON_00000000100001400',memberId='RINCON_00000000110001400';
 const lead={data:{playerId:leadId}},member={data:{playerId:memberId}};
 const members=new Map([[leadId,{host:'192.168.11.20',coordinator:leadId}],
  [memberId,{host:'192.168.11.21',coordinator:leadId}]]);
 const request=async(url,options)=>{
  if(url.endsWith('device_description.xml'))return {ok:true,text:async()=>'<root><UDN>uuid:'+memberId+'</UDN></root>'};
  assert.match(options.body,/<u:BecomeCoordinatorOfStandaloneGroup[^>]*><InstanceID>0<\/InstanceID>/);
  return {ok:true,text:async()=>'<Envelope><Body><BecomeCoordinatorOfStandaloneGroupResponse/></Body></Envelope>'};
 };
 await local.changePaired(lead,member,false,members,request);
});
