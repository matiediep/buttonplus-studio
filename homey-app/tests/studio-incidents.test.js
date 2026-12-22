'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Incidents=require('../lib/StudioIncidents');
const Store=require('../lib/StudioIncidentStore');
const StudioFlows=require('../lib/StudioFlows');

const category='homey:battery';
const page={enabled:true,templateId:'alerts',incidentCategories:[category]};
const state={pageTemplates:[{id:'alerts',kind:'incidents'}],panels:[{pages:[page]},{pages:[page]}]};
const record=(status='active',detail='18%')=>({category,subject:'sensor',name:'Sensor',status,detail});
const inventory=(observation=[],subjects=['sensor'],complete=true)=>({source:'homey:house',subjects,complete,observations:observation});

function harness(){
  let records={},now=1000,generation=0,writes=0;
  const store=()=>new Store({
    read:()=>records,write:next=>{writes++;records=structuredClone(next);},
    clock:()=>now,makeGeneration:()=>String(++generation),
  });
  return {store,setTime:value=>{now=value;},get writes(){return writes;}};
}

test('Homey Flow cards update and withdraw a custom incident without a panel target',async()=>{
  const {store}=harness();
  const studio={setCustomIncident:(id,report)=>store().setCustom(id,report,state)};
  const flows=new StudioFlows({studio});
  const customPage={incidentCategories:[Incidents.customCategory]};
  store().collect(inventory([record()]),state);
  const id={incident_id:'sensor'};
  const report=values=>flows.action('report_incident',{...id,...values});
  const icon=flows.choices('incident_icon',{}).find(choice=>choice.id==='alarm');
  assert.ok(icon.name.includes('(alarm)'));
  await report({title:'No connection',severity:'urgent',incident_icon:icon});
  const [first]=store().forPage(customPage,true);
  assert.equal(first.icon,'alarm');
  await report({title:'Connection lost',detail:'Garage'});
  const [updated]=store().forPage(customPage);
  assert.equal(updated.generation,first.generation);
  assert.equal(updated.name,'Connection lost');
  assert.equal(updated.detail,'Garage');
  assert.equal(updated.urgent,false);
  assert.equal(updated.icon,undefined);
  assert.ok(store().dismiss(first.key,first.generation));
  await report({title:'Connection lost'});
  assert.deepEqual(store().forPage(customPage),[]);
  await flows.action('withdraw_incident',id);
  await flows.action('withdraw_incident',id);
  await report({title:'New outage'});
  assert.notEqual(store().forPage(customPage)[0].generation,first.generation);
  assert.equal(store().forPage(page)[0].name,'Sensor');
  await report({title:'Urgent battery check',category:{id:'battery'},severity:{id:'urgent'}});
  assert.deepEqual(store().forPage(customPage),[]);
  const [manual]=store().forPage(page,true);
  assert.equal(manual.name,'Urgent battery check');
  assert.ok(store().dismiss(manual.key,manual.generation));
  await report({title:'Battery still low',category:'battery',severity:'urgent'});
  assert.deepEqual(store().forPage(page,true),[]);
  await flows.action('withdraw_incident',id);
  await report({title:'Battery low again',category:'battery',severity:'urgent'});
  assert.notEqual(store().forPage(page,true)[0].generation,manual.generation);
  await flows.action('withdraw_incident',id);
  assert.deepEqual(store().forPage(page).map(row=>row.name),['Sensor']);
  await assert.rejects(report({title:'Battery check',category:'mqtt:external'}),/storingscategorie/);
  await assert.rejects(report({title:' '}),/titel/);
  await assert.rejects(report({title:'New outage',incident_icon:{id:'custom-local'}}),/ingebouwd icoon/);
});

test('relay changes use the same paneel-ID for add, update and recovery',()=>{
  const {relayFrames}=require('../lib/native/IncidentPage');
  const panel={pages:[page]};
  const token='ca1e17a1';
  const initial=relayFrames(panel,state,token,{observations:[record()],replaces:[category]})[0];
  const delta=relayFrames(panel,state,token,{observations:[record('active','17%')]})[0];
  const remove=relayFrames(panel,state,token,{observations:[record('healthy')]})[0];
  assert.equal(initial[5],255);
  assert.equal(initial.readUInt32LE(12),1);
  assert.equal(delta.readUInt32LE(12),0);
  assert.equal(remove[16],1);
  const id=remove.subarray(-36).toString('ascii');
  assert.ok(initial.includes(id)&&delta.includes(id));
  const waiting=relayFrames(panel,state,token,{observations:[],syncing:true})[0];
  assert.equal(waiting.length,19);
  assert.equal(waiting[11],128);
  assert.deepEqual([...waiting.subarray(12)],Array(7).fill(0));
  const synced=relayFrames(panel,state,token,{observations:[],syncComplete:true})[0];
  assert.equal(synced[11],65);
  assert.equal(synced[6],0);
  assert.equal(relayFrames(panel,state,token,{observations:[record('unknown')]}).length,0);
});

test('a dismissal is shared across panels and survives restart until confirmed recovery',()=>{
  const {store}=harness();
  store().collect(inventory([record()]),state);
  const [incident]=store().forPage(page);
  assert.ok(store().dismiss(incident.key,incident.generation));
  store().collect(inventory([record('unknown')]),state);
  store().collect(inventory([record('active','17%')]),state);
  assert.deepEqual(store().forPage(state.panels[1].pages[0]),[]);
  store().collect(inventory([record('healthy')]),state);
  store().collect(inventory([record()]),state);
  const [recurrence]=store().forPage(page);
  assert.notEqual(recurrence.generation,incident.generation);
  assert.equal(store().dismiss(incident.key,incident.generation),false);
  assert.deepEqual(store().forPage(page),[recurrence]);
});

test('confirmed deletion clears a dismissal, incomplete inventories do not',()=>{
  const {store}=harness();
  store().collect(inventory([record()]),state);
  const [incident]=store().forPage(page);
  store().dismiss(incident.key,incident.generation);
  store().collect(inventory([],[],false),state);
  store().collect(inventory([record()]),state);
  assert.deepEqual(store().forPage(page),[]);
  store().collect(inventory([],[]),state);
  store().collect(inventory([record()]),state);
  assert.notEqual(store().forPage(page)[0].generation,incident.generation);
});

test('automatic dismissal uses the longest applicable deadline and honors an opt-out',()=>{
  const {store,setTime}=harness();
  const configuration={
    pageTemplates:[...state.pageTemplates,{id:'second',kind:'incidents',autoDismissDays:7}],
    panels:[...state.panels,{pages:[{...page,templateId:'second'}]}],
  };
  store().collect(inventory([record()]),configuration);
  setTime(1000+28*Incidents.DAY_MS-1);
  store().collect(inventory([record()]),configuration);
  assert.equal(store().forPage(page).length,1);
  setTime(1000+28*Incidents.DAY_MS);
  configuration.pageTemplates[1].autoDismissDays=null;
  store().collect(inventory([record()]),configuration);
  assert.equal(store().forPage(page).length,1);
  configuration.pageTemplates[1].autoDismissDays=7;
  store().collect(inventory([record()]),configuration);
  assert.deepEqual(store().forPage(page),[]);
});

test('an unchanged snapshot does not write storage',()=>{
  const h=harness();
  h.store().collect(inventory([record()]),state);
  h.store().collect(inventory([record()]),state);
  assert.equal(h.writes,1);
});

test('incident store exposes a new revision for each actual record change',()=>{
 const Store=require('../lib/StudioIncidentStore');
 let state={};
 const store=new Store({read:()=>state,write:value=>{state=value;}});
 const update=detail=>store.collect({source:'test',subjects:['a'],complete:true,
  observations:[{category:'homey:battery',subject:'a',status:'active',detail}]},{});
 assert.equal(store.revision,0);
 update('10%');
 assert.equal(store.revision,1);
 update('10%');
 assert.equal(store.revision,1);
 update('9%');
 assert.equal(store.revision,2);
});

test('offline or invalid battery readings cannot report recovery',()=>{
  assert.equal(Incidents.batteryStatus({available:false,percentage:100}),'unknown');
  assert.equal(Incidents.batteryStatus({percentage:-1}),'unknown');
  assert.equal(Incidents.batteryStatus({percentage:20}),'active');
  assert.equal(Incidents.batteryStatus({percentage:21}),'healthy');
});

test('three modules provide four incident entry buttons and the page stores categories separately',()=>{
  const Pages=require('../settings/device-pages');
  const template={id:'alerts',kind:'incidents',name:'Storingsmeldingen',autoDismissDays:28};
  const page={id:'alerts',name:'Storingen',enabled:true,templateId:template.id,screen:null,modules:[],
    incidentCategories:['homey:unavailable','homey:battery']};
  const design={screens:[],modules:[],pageTemplates:[template],panels:[{count:3,pages:[page]}]};
  assert.equal(Pages.check(design),'');
  assert.deepEqual(Pages.layout(design.panels[0]).select,[3,4,5,6]);
  assert.deepEqual(Pages.layout({count:2}).select,[3,4]);
  assert.equal(Pages.listFor(design,page),null);
  assert.ok(Pages.check({...design,pageTemplates:[{...template,autoDismissDays:0}]}));
});

test('incident design colors use the extended record only on supporting firmware',()=>{
  const {design}=require('../lib/native/IncidentPage');
  const template={kind:'incidents',appearance:{card:'#252A32',back:'#19232D',on:'#37414B',off:'#555F69'}};
  const page={};
  const panel={count:3};
  const previous=design(panel,template,{},[page],page,263);
  const extended=design(panel,template,{},[page],page,264);
  assert.equal(previous.length,31);
  assert.equal(previous[0],1);
  assert.equal(extended.length,40);
  assert.equal(extended[0],2);
  assert.deepEqual(extended.subarray(1,31),previous.subarray(1));
  assert.equal(extended.subarray(31).toString('hex'),'19232d37414b555f69');
});

test('MQTT accepts a complete live snapshot and rejects stale or ambiguous data',()=>{
  const {snapshot}=require('../lib/StudioIncidentMqtt');
  const entry={id:'pomp',allowUrgent:false};
  const now=Date.parse('2026-12-06T09:00:00Z');
  const input={timestamp:'2026-12-06T08:59:00Z',validUntil:'2026-12-06T09:10:00Z',
    incidents:[{id:'p1',name:'Pomp',severity:'urgent'}]};
  const parsed=snapshot(entry,JSON.stringify(input),now);
  assert.deepEqual(parsed.subjects,['p1']);
  assert.equal(parsed.observations[0].urgent,false);
  assert.equal(snapshot({...entry,allowUrgent:true},JSON.stringify(input),now).observations[0].urgent,true);
  assert.equal(snapshot(entry,JSON.stringify(input),Date.parse(input.validUntil)),null);
  assert.equal(snapshot(entry,JSON.stringify({...input,incidents:[...input.incidents,...input.incidents]}),now),null);
  assert.deepEqual(snapshot(entry,JSON.stringify({...input,incidents:[]}),now).subjects,[]);
});

test('Homey and Desktop MQTT relays expire at the supplied deadline',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout']});
  const modules=['../lib/StudioIncidentMqtt','../../standalone-studio/vendor/studio/lib/StudioIncidentMqtt'];
  for(const path of modules){
    const {StudioIncidentMqtt}=require(path);
    const changes=[];
    let times={};
    const relay=new StudioIncidentMqtt({
      readTimes:()=>times,writeTimes:current=>{times=current;},
      deliver:async change=>changes.push(change),
    });
    try {
      const now=Date.now();
      relay.receive({id:'pomp'},JSON.stringify({timestamp:new Date(now).toISOString(),
        validUntil:new Date(now+2500).toISOString(),incidents:[{id:'one',name:'Pomp'}]}));
      assert.equal(changes.length,1);
      t.mock.timers.tick(2499);
      assert.equal(changes.length,1);
      t.mock.timers.tick(1);
      assert.deepEqual(changes[1],{observations:[],replaces:['mqtt:pomp']});
      assert.equal(times.pomp.timestamp,now);
    } finally { relay.close(); }
  }
});

test('a group isolates topics, retains the start on repeats and reports each topic separately',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.parse('2026-12-09T08:00:00Z')});
  const StudioIncidentStore=require('../lib/StudioIncidentStore');
  const pages=require('../settings/device-pages');
  const broker='laptop',base={broker,mode:'value',activeValue:'fault',healthyValue:'ok'};
  const one={...base,id:'pump',topic:'test/pump',name:'Pomp',expireSeconds:5};
  const two={...base,id:'freezer',topic:'test/freezer',name:'Vriezer',path:'status',startedAtPath:'start'};
  const group={id:'downstairs',name:'Beneden',topics:[one,two]};
  assert.equal(pages.incidentSourceValid(group),true);
  assert.equal(pages.incidentSourceValid({...group,topics:[one,{...two,topic:'invalid/#'}]}),false);
  assert.equal(pages.incidentSourceValid({...group,topics:[one,{...two,path:'__proto__'}]}),false);
  assert.equal(pages.incidentSourceValid({...group,topics:[one,{...two,healthyValue:'fault'}]}),false);
  assert.equal(pages.incidentSourceValid({id:'old',name:'Oud',broker,topic:'test/old'}),true);
  const design={incidentSources:[group]};
  let records={},times={};
  const callbacks=new Map(),updates=[];
  const mqtt={subscribePayload:({topic},cb)=>{
    callbacks.set(topic,cb);
    return {destroy:()=>callbacks.delete(topic)};
  }};
  const receive=(topic,payload)=>callbacks.get(topic)(payload);
  const store=new StudioIncidentStore({read:()=>records,write:value=>records=value});
  const {StudioIncidentMqtt}=require('../lib/StudioIncidentMqtt');
  const controller=new StudioIncidentMqtt({store,mqtt,deliver:async update=>updates.push(update),
    getState:()=>design,readTimes:()=>times,writeTimes:value=>times=value});
  t.after(()=>controller.close());
  controller.sync();
  const status=()=>controller.catalogue()[0].topics.map(row=>row.stale);
  assert.deepEqual(status(),[true,true]);
  const start=Date.now();
  receive(one.topic,'fault');
  receive(two.topic,'{"status":"fault","start":"2026-12-09T07:55:00Z"}');
  const storedPump=Object.values(records).find(row=>row.name==='Pomp');
  const storedFreezer=Object.values(records).find(row=>row.name==='Vriezer');
  assert.equal(storedPump.startedAt,start);
  assert.equal(storedFreezer.startedAt,start-5*60*1000);
  assert.equal(updates.at(-1).observations.length,2);
  assert.equal(new Set(updates.at(-1).observations.map(row=>row.subject)).size,2);
  t.mock.timers.tick(1000);
  receive(one.topic,'fault');
  assert.deepEqual(Object.values(records).find(row=>row.name==='Pomp'),storedPump);
  assert.deepEqual(status(),[false,false]);
  receive(two.topic,'{"status":"bad"}');
  assert.deepEqual(status(),[false,true]);
  assert.equal(updates.at(-1).observations[0].name,'Pomp');
  receive(two.topic,'{"status":"ok"}');
  assert.equal(Object.keys(records).length,1);
  t.mock.timers.tick(5000);
  assert.deepEqual(status(),[true,false]);
  assert.equal(controller.catalogue()[0].stale,false);
  assert.equal(updates.at(-1).observations.length,0);
  assert.deepEqual(Object.values(records)[0],storedPump);
  receive(one.topic,'ok');
  assert.deepEqual(records,{});
  receive(one.topic,'fault');
  assert.notEqual(Object.values(records)[0].generation,storedPump.generation);
  assert.equal(Object.values(records)[0].startedAt,Date.now());
});

test('Homey keeps other categories when a grouped MQTT source becomes unknown',()=>{
  const Wire=require('../lib/native/IncidentPage');
  const template={id:'incidents',kind:'incidents',name:'Storingen'};
  const page={id:'alerts',enabled:true,templateId:template.id,incidentCategories:['mqtt:down','homey:unavailable']};
  const panel={id:'panel',count:3,pages:[page]};
  const design={pageTemplates:[template]};
  const source={id:'mqtt:down',name:'Beneden'};
  const update={observations:[],replaces:[source.id]};
  const frame=(categories,group)=>Wire.relayFrames({...panel,pages:[{...page,incidentCategories:categories}]},
    design,'12345678',update,[group],'nl')[0];
  const initial=frame(page.incidentCategories,source);
  const stale=frame(page.incidentCategories,{...source,stale:true});
  assert.deepEqual(stale.subarray(19),initial.subarray(19));
  const single=frame(['mqtt:down'],{...source,stale:true});
  assert.ok(single.includes('Bronstatus onbekend'));
});

test('native frames carry the design token, selected categories and a generation-bound dismissal',()=>{
  const Wire=require('../lib/native/IncidentPage');
  const template={id:'incidents',kind:'incidents',name:'Storingen'};
  const page={id:'alerts',enabled:true,templateId:template.id,incidentCategories:[category,'homey:unavailable']};
  const panel={id:'panel',count:3,pages:[{id:'home',enabled:true},page]};
  const design={pageTemplates:[template],panels:[panel]};
  const old='d71fbf2c-0829-4576-bfcb-89d65e0e9419';
  const record={key:'battery',category,generation:old,name:'Slaapkamer',detail:'9%',startedAt:1700000000000};
  const records={battery:record};
  const token='ca1e17a1';
  const [frame]=Wire.frames(panel,design,token,records);
  assert.equal(frame.subarray(0,4).toString('hex'),token);
  assert.deepEqual([...frame.subarray(4,7)],[2,2,1]);
  assert.match(frame.toString(),/Slaapkamer/);
  const bytes=Buffer.concat([frame.subarray(0,5),Buffer.from(old)]);
  assert.equal(Wire.dismissal(bytes,panel,design,token,records),record);
  assert.equal(Wire.dismissal(bytes,panel,design,'ca1e17a2',records),null);
  const changed={battery:{...record,generation:'d71fbf2c-0829-4576-bfcb-89d65e0e9420'}};
  assert.equal(Wire.dismissal(bytes,panel,design,token,changed),null);
  assert.deepEqual([...Wire.design(panel,template,design,panel.pages,page).subarray(0,9)],[1,8,7,1,4,3,4,5,6]);
});

test('styled snapshots preserve the device icon and distinguish battery status from its title',()=>{
  const Wire=require('../lib/native/IncidentPage');
  const devices=[
    {id:'camera',name:'G6 PTZ',available:false,class:'socket',driverId:'app:unifi_camera'},
    {id:'tv',name:'Gezinskamer-TV',available:false,class:'speaker',driverId:'app:cast'},
    {id:'switch',name:'Schakelaar',available:false,class:'sensor',capabilities:['dim.group_1']},
  ];
  const rows=Incidents.homeySnapshot('homey:local',devices,{}).observations;
  assert.deepEqual(rows.filter(row=>row.status==='active').map(row=>row.icon),['camera','tv','power']);
  const categories=[{id:'homey:battery',name:'Batterij laag'}];
  const battery={category:'homey:battery',name:'Deursensor',detail:'1%',area:'Hal',icon:'door',generation:'008f469f-6a1e-4e8d-a5a2-fd14508fc205'};
  const frame=Wire.snapshot('ca1e17a1',9,categories,[battery],'nl',true);
  assert.equal(frame[5],129);
  assert.equal(frame[8+frame[7]],2);
  assert.match(frame.toString(),/Deursensor.*Batterijniveau 1%.*Hal.*door/s);
  assert.equal(Wire.snapshot('ca1e17a1',9,categories,[battery])[5],1);
});

test('persistent incident delivery batches edits and promptly sends removals',async()=>{
  const {IncidentDelivery,snapshot}=require('../lib/native/IncidentPage');
  let now=0;
  let nonce=0;
  const delivery=new IncidentDelivery(()=>now,()=>Buffer.of(++nonce,0,0,0));
  const categories=[{id:'homey:battery',name:'Batterij laag'}];
  const row=(generation,name,detail)=>({generation,name,detail,category:'homey:battery'});
  const first=row('008f469f-6a1e-4e8d-a5a2-fd14508fc205','Afstandsbediening','10%');
  const next=row('37c3a45b-3ca4-46ff-9e36-c4c06bfe89ed','Deursensor','17%');
  let rows=[first,next];
  const sent=[];
  const send=()=>delivery.send('panel','10204030','0.3.262',
    ()=>[snapshot('10204030',2,categories,rows,'nl',true)],async(wire,ack)=>sent.push({wire,ack}));
  await send();
  assert.equal(sent[0].wire[5],193);
  assert.equal(sent[0].wire[6],2);
  assert.equal(sent[0].ack.length,9);
  rows=[{...first,detail:'9%'},next];
  now=59000;
  await send();
  assert.equal(sent.length,1);
  now=60000;
  await send();
  assert.equal(sent[1].wire[5],192);
  assert.equal(sent[1].wire[6],1);
  assert.equal(sent[1].wire[11],0);
  assert.ok(sent[1].wire.includes('9%'));
  assert.ok(!sent[1].wire.includes('Deursensor'));
  now=60001;
  await send();
  assert.equal(sent.length,2);
  rows=[next];
  await send();
  assert.equal(sent[2].wire[6],0);
  assert.equal(sent[2].wire[11],1);
  assert.equal(sent[2].wire.subarray(12).toString('ascii'),first.generation);
  delivery.forget('panel');
  await send();
  assert.equal(sent[3].wire[5],193);
  assert.equal(sent[3].wire[6],1);
});

test('Studio routes Flow reports and panel confirmations through the incident feature',async()=>{
  const Studio=require('../lib/Studio');
  const id='panel';
  const token='ca1e17a1';
  const panel={id,pages:[{id:'home',enabled:true},
    {...page,id:'alerts',incidentCategories:[Incidents.customCategory,category]}]};
  const design={...state,panels:[panel]};
  const settings=new Map([['studioApplied',{[id]:{state:design,native:{token},active:true,verified:true}}]]);
  const device={nativeId:id,getData:()=>({id}),nativeDesignReady:true,
    firmwareVersion:'0.3.266',switchSyncState:Buffer.of(1,0,0,0)};
  const frames=[];
  const runtime={
    httpPanels:{selected:()=>true,status:()=>({connected:true})},
    native:{serial:(id,run)=>run(),request:async(target,route,frame,reply,accept)=>{
      assert.equal(target,id);
      assert.equal(route,'core/incidents/set');
      assert.equal(reply,'core/incidents/state');
      assert(accept(Buffer.concat([frame.subarray(0,5),frame.subarray(7,11)])));
      frames.push(frame);
    }},
  };
  const studio=new Studio({homey:{settings},runtime});
  studio.devices=()=>[device];

  const flows=new StudioFlows({studio});
  const args={incident_id:'sensor',title:'Connection lost'};
  await flows.action('report_incident',args);
  assert.equal(frames.length,1);
  assert.equal(frames[0][4],2);
  studio.confirmIncidentPage(device,Buffer.from('bbbbbbbb02','hex'));
  studio.confirmIncidentPage(device,Buffer.from(token+'01','hex'));
  assert.equal(studio.status(design,[],'test').panels[0].incidentPage,undefined);
  studio.confirmIncidentPage(device,frames[0].subarray(0,5));
  const confirmation=studio.status(design,[],'test').panels[0].incidentPage;
  assert.equal(confirmation.page,2);
  assert.equal(confirmation.token,token);

  // Read the relay record after the page labels and removal IDs.
  const rowOffset=frame=>{
    let offset=19;
    for(let i=0;i<frame[11];i++)offset+=2+frame[offset];
    return offset+36*frame[16];
  };
  const idAt=(frame,offset)=>frame.toString('ascii',offset,offset+36);
  const oldId=idAt(frames[0],rowOffset(frames[0])+2);
  await flows.action('report_incident',{...args,category:'battery',severity:'urgent'});
  const report=frames[1];
  const offset=rowOffset(report);
  const manualId=idAt(report,offset+2);
  assert.equal(report[6],1);
  assert.deepEqual([...report.subarray(offset,offset+2)],[1,1]);
  assert.ok(report.subarray(19,offset).includes(oldId));
  const [automatic]=require('../lib/native/IncidentPage').relayFrames(
    panel,design,token,{observations:[record()]},
  );
  const automaticId=idAt(automatic,rowOffset(automatic)+2);
  assert.notEqual(manualId,automaticId);
  await assert.rejects(flows.action('report_incident',{...args,category:'alarm'}),/meldingscategorie/);
  assert.equal(frames.length,2);
  await flows.action('withdraw_incident',{incident_id:args.incident_id});
  const withdrawal=frames[2];
  assert.equal(withdrawal[6],0);
  assert.equal(withdrawal[16],2);
  assert.ok(withdrawal.includes(manualId));
  assert.ok(withdrawal.includes(oldId));
  assert.ok(!withdrawal.includes(automaticId));
});

test('only an authorized Studio peer can send and withdraw its incident on the selected Homey panel',async()=>{
  const Bridge=require('../lib/StudioDesktopBridge');
  const IncidentPages=require('../lib/features/incidents/StudioIncidentPages');
  const token='ca1e17a1',peerKey='a'.repeat(64),otherPeerKey='b'.repeat(64);
  const panels=['7c3184','aabbcc'].map(id=>({id,pages:[{...page,incidentCategories:[category]}]}));
  const design={...state,panels};
  const devices=panels.map(({id})=>({nativeId:id,getData:()=>({id}),nativeDesignReady:true,
    firmwareVersion:'0.3.291',switchSyncState:Buffer.of(1,0,0,0)}));
  const frames=[];
  let rejectAck=false;
  const settings=new Map([
    ['studioPanelWorkspacePeers',{first:{id:'first',inboundKey:peerKey},second:{id:'second',inboundKey:otherPeerKey}}],
    ['studioApplied',Object.fromEntries(panels.map(({id})=>[id,{state:design,native:{token},active:true,verified:true}]))],
  ]);
  const app={homey:{settings},runtime:{
    httpPanels:{selected:()=>true},
    native:{serial:(_target,run)=>run(),request:async(target,route,frame,reply,accept)=>{
      assert.equal(target,panels[0].id);
      assert.equal(route,'core/incidents/set');
      assert.equal(reply,'core/incidents/state');
      assert(accept(Buffer.concat([frame.subarray(0,5),frame.subarray(7,11)])));
      if(rejectAck)throw new Error('No panel acknowledgement');
      frames.push(frame);
    }},
  }};
  const incidents=new IncidentPages(app,()=>devices);
  const bridge=new Bridge({homey:app.homey,incidents},{address:'192.0.2.1'});
  const report={title:'Home Assistant battery test',category:'battery',icon:'battery',detail:'Test',severity:'normal'};
  const send=(key,values)=>bridge.request({method:'POST',route:'/studio/controller/panel-incident',token:key,
    payload:{panelId:panels[0].id,incidentId:'shared-test',report,...values}});
  await assert.rejects(send('f'.repeat(64)),{statusCode:401});
  await assert.rejects(send(peerKey,{panelId:'ffffff'}),/aangesloten storingspagina/);
  await assert.rejects(send(peerKey,{report:{...report,category:'alarm'}}),/meldingscategorie/);
  assert.equal(frames.length,0);
  rejectAck=true;
  await assert.rejects(send(peerKey),/No panel acknowledgement/);
  rejectAck=false;
  assert.deepEqual(await send(peerKey),{panelId:panels[0].id,acknowledgedFrames:1});
  await send(peerKey,{report:{...report,title:'Updated test'}});
  await send(otherPeerKey);
  await send(peerKey,{report:null});
  const removal=frames[3];
  assert.equal(removal[6],0);
  assert.equal(removal[16],1);
  const removedId=removal.subarray(-36).toString('ascii');
  assert.ok(frames[0].includes(removedId)&&frames[1].includes(removedId));
  assert.ok(!frames[2].includes(removedId));
});

test('built-in category labels, artwork and battery text are available in every Studio language',()=>{
  const Pages=require('../settings/device-pages');
  const Language=require('../settings/studio-language');
  const Icons=require('../settings/icon-library');
  const {frames}=require('../lib/native/IncidentPage');
  const categories=Object.keys(Pages.incidentCategoryLabels);
  const panel={pages:[{...page,incidentCategories:categories}]};
  const battery={key:'battery',category,generation:'008f469f-6a1e-4e8d-a5a2-fd14508fc205',name:'Deursensor',detail:'9%',area:'Hal'};
  for(const language of Language.languages){
    const [frame]=frames(panel,state,'ca1e17a1',{battery},[],language,'0.3.283');
    for(const id of categories){
      const label=Language.text(Pages.incidentCategoryLabels[id],language);
      assert.equal(Pages.incidentCategoryLabel(label,false).lines.length,1,label);
      assert.ok(Icons.get(Pages.incidentIcons[Pages.incidentTone(id)]));
      assert.ok(frame.includes(label));
    }
    assert.ok(frame.includes(Language.text('Batterijniveau',language)+' 9%'));
  }
});

test('short and long incident labels keep the same text size and button geometry',()=>{
  const Pages=require('../settings/device-pages');
  const short='Batterij laag';
  const long='Batterij laag met een veel te lange apparaatnaam over twee regels';
  const category=Pages.incidentCategoryLabel(short,false);
  const wrapped=Pages.incidentCategoryLabel(long,false);
  assert.equal(category.size,Pages.lampOverviewStyle.nameSize);
  assert.equal(category.size,wrapped.size);
  assert.equal(Pages.incidentCategoryLabel(short,true).size,12);
  assert.equal(wrapped.lines.length,2);
  assert.match(wrapped.lines[1],/…$/);
  for(const name of [short,long,'Onbeschikbaar','Afmelden']){
    const face=Pages.deviceOverviewButtonLayout(name,'incident');
    assert.deepEqual(face.icon,{x:65,y:2,width:30,height:30,size:30});
    assert.deepEqual(face.label,{x:4,y:34,width:152,height:23,size:28});
  }
});

test('incident snapshot marks a long UTF-8 sensor name at the existing byte limit',()=>{
  const Wire=require('../lib/native/IncidentPage');
  const categories=[{id:'homey:battery',name:'Batterij laag'}];
  const row={category:'homey:battery',name:'é'.repeat(40),detail:'8%',
    generation:'008f469f-6a1e-4e8d-a5a2-fd14508fc205'};
  const frame=Wire.snapshot('ca1e17a1',9,categories,[row],'nl',true);
  const nameOffset=9+frame[7]+38;
  const name=frame.subarray(nameOffset+1,nameOffset+1+frame[nameOffset]);
  assert.equal(name.length,55);
  assert.equal(name.toString(),'é'.repeat(26)+'…');
});

test('incident icon roles preserve v3 defaults and have stable v4 offsets for both compilers',()=>{
  for(const base of ['..','../../standalone-studio/vendor/studio']){
    const Pages=require(base+'/settings/device-pages');
    const {design}=require(base+'/lib/native/IncidentPage');
    const {iconCode}=require(base+'/lib/native/encode-views');
    const panel={count:3,pages:[page]};
    const layout=(appearance,build=373)=>design(panel,{kind:'incidents',appearance},state,[page],page,build,
      id=>id==='custom-test'?224:id);
    const original=layout({});
    assert.equal(original.length,44);
    assert.deepEqual(original,layout({},371));
    const keys=['unavailableIcon','batteryIcon','alarmIcon','externalIcon','recentIcon','allIcon','deviceIcon',
      'backIcon','moreIcon','nextIcon','previousIcon','dismissIcon','confirmIcon','permanentIcon'];
    assert.deepEqual(Pages.appearanceIconFields('incidents'),keys);
    for(const [index,key] of keys.entries()){
      const look={[key]:'sun'};
      assert.throws(()=>layout(look,372),/0\.3\.373/);
      const record=layout(look);
      const icons=Buffer.alloc(14,255);
      icons[index]=iconCode('sun');
      assert.deepEqual(record,Buffer.concat([Buffer.of(0x84),original.subarray(1),icons]));
    }
    const top={...page,buttonLabelPosition:'top'};
    const combined=design(panel,{kind:'incidents',appearance:{deviceIcon:'custom-test'}},state,[top],top,373,()=>224);
    assert.equal(combined[0],0xc4);
    assert.equal(combined[50],224);
    assert.equal(layout({deviceIcon:'custom-test'})[50],224);
    assert.throws(()=>layout({allIcon:'missing-test-icon'}),/kleuren en iconen/);
  }
});

test('placed incident durations have the same default and layout in both Studio compilers',()=>{
  for(const base of ['..','../../standalone-studio/vendor/studio']){
    const Pages=require(base+'/settings/device-pages');
    const IncidentPage=require(base+'/lib/native/IncidentPage');
    const template=state.pageTemplates[0];
    const panel={count:3,pages:[page]};
    const layout=(settings,build)=>IncidentPage.design(panel,template,state,panel.pages,{...page,...settings},build);
    assert.deepEqual(Pages.incidentDisplayHours(page),{recent:72,banner:null});
    assert.equal(layout({},289)[0],2);
    const defaults=layout({},290);
    assert.equal(defaults[0],3);
    assert.equal(defaults.length,44);
    assert.deepEqual([defaults.readUInt16LE(40),defaults.readUInt16LE(42)],[72,0]);
    const custom={incidentRecentHours:24,incidentBannerHours:12};
    const edited=layout(custom,290);
    assert.deepEqual([edited.readUInt16LE(40),edited.readUInt16LE(42)],[24,12]);
    assert.throws(()=>layout(custom,289),/0\.3\.290/);
    assert.throws(()=>layout({incidentRecentHours:0},290),/uren/);
    assert.throws(()=>layout({incidentBannerHours:65536},290),/uren/);
  }
});

test('Homey and Desktop encode permanent identity separately from an occurrence',()=>{
  const {createHash}=require('node:crypto');
  const expected=createHash('sha256').update(JSON.stringify([category,'sensor'])).digest().subarray(0,16);
  const startedAt=Date.now()-1000;
  const first={...record(),generation:'00000000-0000-0000-0000-000000000001',startedAt,area:'Berging'};
  const later={...first,generation:'00000000-0000-0000-0000-000000000002',name:'Andere naam',area:'Keuken'};
  for(const path of ['../lib/native/IncidentPage','../../standalone-studio/vendor/studio/lib/native/IncidentPage']){
    const encoder=require(path);
    const frame=(row,firmware)=>encoder.frames(state.panels[0],state,'12345678',{report:row},[],'nl',firmware)[0];
    const current=frame(first,'0.3.299');
    assert.deepEqual(current.subarray(-16),expected);
    assert.deepEqual(frame(later,'0.3.299').subarray(-16),expected);
    const previous=frame(first,'0.3.298');
    assert.equal(current.length,previous.length+16);
    assert.notDeepEqual(previous.subarray(-16),expected);
    if(encoder.relayFrames){
      const [relay]=encoder.relayFrames(state.panels[0],state,'12345678',{observations:[first]},[],'nl','0.3.299');
      assert.deepEqual(relay.subarray(-16),expected);
    }
  }
});

test('both clients encode source previews and bound confirmations separately from list and restore',async()=>{
  for(const path of ['../lib/native/PanelClient','../../standalone-studio/vendor/studio/lib/native/PanelClient']){
    const PanelClient=require(path);
    const key='ab'.repeat(16),generation='00000000-0000-0000-0000-000000000001';
    const sent=[];
    const client=new PanelClient({publishBinary:async(request,payload)=>{
      sent.push(payload.subarray(4));
      client.receive(request+'/state',Buffer.concat([payload.subarray(0,4),Buffer.of(0)]),false);
    }});
    const send=(operation,ids)=>client.permanentIncidents('panel',undefined,{page:2,scope:'recent',operation,ids});
    await send('preview',[]);
    await send('preview',[generation]);
    await send('confirm',[key]);
    assert.deepEqual(sent,[Buffer.of(161,2,1),Buffer.concat([Buffer.of(161,2,1),Buffer.from(generation)]),
      Buffer.concat([Buffer.of(162,2,1),Buffer.from(key,'hex')])]);
    for(const ids of [[],[key,key],[generation],[''],null])assert.throws(()=>send('confirm',ids),/Ongeldige/);
  }
});

test('both native clients lift one suppression and accept only its correlated panel reply',async()=>{
  for(const path of ['../lib/native/PanelClient','../../standalone-studio/vendor/studio/lib/native/PanelClient']){
    const PanelClient=require(path);
    const key='01'.repeat(16);
    const topic='buttonplus/panel/core/incidents/permanent/state';
    const field=value=>Buffer.concat([Buffer.of(Buffer.byteLength(value)),Buffer.from(value)]);
    const client=new PanelClient({publishBinary:async(request,payload)=>{
      assert.equal(request,'buttonplus/panel/core/incidents/permanent');
      const nonce=payload.subarray(0,4);
      client.receive(topic,Buffer.concat([nonce.map(byte=>byte^255),Buffer.of(1)]),false);
      if(payload.length===4){
        client.receive(topic,Buffer.concat([nonce,Buffer.of(0),Buffer.from(key,'hex'),
          field('Pomp'),field('Berging'),field('Onbeschikbaar')]),false);
      }else{
        assert.equal(payload.subarray(4).toString('hex'),key);
        client.receive(topic,Buffer.concat([nonce,Buffer.of(0)]),false);
      }
    }});
    assert.deepEqual(await client.permanentIncidents('panel'),[
      {id:key,name:'Pomp',room:'Berging',category:'Onbeschikbaar'},
    ]);
    assert.deepEqual(await client.permanentIncidents('panel',key),[]);
    assert.throws(()=>client.permanentIncidents('panel','invalid'),/Ongeldige permanente afmelding/);
  }
});

test('grouped MQTT permanent identities distinguish topics and survive relay occurrence changes',()=>{
  const group='mqtt:group';
  const page={enabled:true,templateId:'alerts',incidentCategories:[group]};
  const panel={pages:[page]};
  const design={pageTemplates:[{id:'alerts',kind:'incidents'}]};
  const external=[{id:group,name:'Machines'}];
  const row={...record(),category:group,subject:'status',source:'mqtt:pump',startedAt:Date.now(),
    generation:'00000000-0000-0000-0000-000000000001'};
  const sibling={...row,source:'mqtt:freezer',generation:'00000000-0000-0000-0000-000000000002'};
  for(const path of ['../lib/native/IncidentPage','../../standalone-studio/vendor/studio/lib/native/IncidentPage']){
    const encoder=require(path);
    const key=row=>encoder.frames(panel,design,'12345678',{report:row},external,'nl','0.3.299')[0].subarray(-16);
    assert.notDeepEqual(key(row),key(sibling));
    if(encoder.relayFrames){
      const stableSubject=JSON.stringify([row.source,row.subject]);
      const relay=occurrence=>encoder.relayFrames(panel,design,'12345678',{
        observations:[{...row,stableSubject,subject:JSON.stringify([stableSubject,occurrence])}],
      },external,'nl','0.3.299')[0];
      assert.deepEqual(relay('first').subarray(-16),key(row));
      assert.deepEqual(relay('second').subarray(-16),key(row));
      assert.notDeepEqual(relay('first').subarray(19,-16),relay('second').subarray(19,-16));
    }
  }
});
