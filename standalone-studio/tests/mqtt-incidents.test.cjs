'use strict';

const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {mkdtemp,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const test=require('node:test');
const {setTimeout:wait}=require('node:timers/promises');
const vm=require('node:vm');
const {connectAsync}=require('mqtt');
const {Runtime}=require('../src/runtime.cjs');
const IncidentPage=require('../vendor/studio/lib/native/IncidentPage');
const MqttModel=require('../vendor/studio/settings/mqtt-model');

const brokerUrl=process.env.BUTTONPLUS_TEST_MQTT_URL;

/** Waits for the normal asynchronous subscription or expiry to update Studio. */
async function until(description,predicate){
 for(let attempt=0;attempt<80;attempt++){
  const result=await predicate();
  if(result)return result;
  await wait(50);
 }
 throw new Error(description);
}

test('a Homey-connected Desktop renders the MQTT incident section once',()=>{
 const script=readFileSync(join(__dirname,'../vendor/studio/settings/configuration.js'),'utf8');
 const context=vm.createContext({
  document:{addEventListener(){}},studioT:label=>label,mqttIncidentGroupsView:()=>'<section id="test-groups"></section>',
 });
 vm.runInContext(script,context);
 vm.runInContext('configuration={brokers:[],homeyConnection:{connected:true}}',context);
 assert.equal(context.mqttConfigurationView().match(/id="test-groups"/g).length,1);
});

test('the Desktop incident page follows multiple topics on a real MQTT broker',
 {skip:!brokerUrl,timeout:30000},async t=>{
  const directory=await mkdtemp(join(tmpdir(),'buttonplus-mqtt-incidents-'));
  const password=process.env.BUTTONPLUS_TEST_MQTT_PASSWORD;
  const username=process.env.BUTTONPLUS_TEST_MQTT_USER;
  const publisher=await connectAsync(brokerUrl,{username,password,connectTimeout:4000,reconnectPeriod:0});
  const base='studio/test/incident-groups/'+randomUUID();
  const topics=['pump','freezer','ventilation','legacy'].map(topic=>base+'/'+topic);
  const [pump,freezer,ventilation,legacy]=topics;
  let runtime;
  t.after(async()=>{
   await runtime?.close();
   for(const topic of topics)await publisher.publishAsync(topic,'',{qos:1,retain:true});
   await publisher.endAsync();
   await rm(directory,{force:true,recursive:true});
  });
  const publish=(topic,payload)=>publisher.publishAsync(topic,payload,{qos:1,retain:true});
  const bootstrap=()=>runtime.dispatch('GET','/studio/editor');
  const catalogue=()=>runtime.incidents.catalogue();
  const incidents=()=>catalogue().incidents;
  const row=name=>incidents().find(item=>item.name===name);
  const group=id=>catalogue().incidentCategories.find(item=>item.id==='mqtt:'+id);

  runtime=new Runtime(directory);
  await runtime.start();
  const broker=new URL(brokerUrl);
  const configure=enabled=>runtime.dispatch('POST','/studio/configuration',{section:'mqtt',brokers:[{
   brokerid:'docker-test',url:broker.protocol+'//'+broker.hostname,port:Number(broker.port)||1883,enabled,username,password,
  }]});
  await configure(true);
  await runtime.dispatch('POST','/desktop/panels',{name:'MQTT Testpaneel',count:3});
  const {state,syncRevision}=await bootstrap();
  const baseEntry={mode:'value',broker:'docker-test',activeValue:'fault',healthyValue:'ok'};
  state.incidentSources=[
   {id:'downstairs',name:'Storingsmeldingen beneden',topics:[
    {...baseEntry,id:'pump',topic:pump,name:'Kelderpomp in storing'},
    {...baseEntry,id:'freezer',topic:freezer,name:'Vriezer te warm',path:'status',startedAtPath:'start',expireSeconds:4},
   ]},
   {id:'upstairs',name:'Storingsmeldingen boven',topics:[
    {...baseEntry,id:'fan',topic:ventilation,name:'Ventilatie zolder in storing'},
   ]},
   {id:'legacy',name:'Bestaande meldingsbron',topic:legacy,broker:'docker-test'},
  ];
  state.pageTemplates=[{id:'incident-template',kind:'incidents',name:'MQTT-storingen',autoDismissDays:null}];
  const panel=state.panels[0];
  panel.pages.push({id:'alerts',enabled:true,name:'Storingen',screen:null,modules:[null,null,null],
   templateId:'incident-template',incidentCategories:['mqtt:downstairs','mqtt:legacy']});
  await runtime.dispatch('POST','/studio/state',{state,expectedRevision:syncRevision});
  await runtime.deploy(panel.id,'mqtt-incident-group-test');
  assert.equal((await runtime.dispatch('GET','/studio/deploy/status/mqtt-incident-group-test')).status,'succeeded');
  assert.equal(group('downstairs').stale,true);

  const statedStart=new Date(Date.now()-120000).toISOString();
  await publish(pump,'fault');
  await publish(freezer,JSON.stringify({status:'fault',start:statedStart}));
  await publish(ventilation,'fault');
  await publish(legacy,JSON.stringify({timestamp:new Date().toISOString(),validUntil:new Date(Date.now()+60000).toISOString(),
   incidents:[{id:'one',name:'Bestaande storing'}]}));
  await until('All four reports should arrive from the Docker broker',()=>incidents().length===4);
  const initial=row('Kelderpomp in storing');
  assert.equal(row('Vriezer te warm').startedAt,Date.parse(statedStart));
  const frame=IncidentPage.frames(panel,state,'12345678',runtime.data.incidents,catalogue().incidentCategories,'nl','0.3.281')[0];
  assert.ok(frame.includes('Storingsmeldingen beneden'));
  assert.ok(frame.includes('Kelderpomp in storing'));
  assert.ok(frame.includes('Vriezer te warm'));
  assert.ok(frame.includes('Bestaande storing'));
  assert.ok(!frame.includes('Ventilatie zolder in storing'));
  const check=await runtime.dispatch('POST','/studio/mqtt/preview',{source:MqttModel.encode({
   broker:'docker-test',topic:freezer,type:'text',format:'json',path:'status',
  })});
  assert.equal(check.value,'fault');

  await publish(pump,'fault');
  await publish(freezer,'{"status":"onbekend"}');
  await until('Only the freezer goes unknown',()=>group('downstairs').topics[1].stale);
  assert.equal(row('Kelderpomp in storing').startedAt,initial.startedAt);
  assert.equal(row('Kelderpomp in storing').generation,initial.generation);
  assert.equal(group('downstairs').stale,false);
  await publish(freezer,JSON.stringify({status:'fault',start:statedStart}));
  await until('The freezer becomes live again',()=>row('Vriezer te warm'));
  await until('The freezer sample expires independently',()=>group('downstairs').topics[1].stale);
  assert.ok(row('Kelderpomp in storing'));
  assert.ok(row('Ventilatie zolder in storing'));

  await configure(false);
  await until('A disabled broker marks its sources unknown',()=>group('downstairs').stale&&group('upstairs').stale);
  assert.equal(incidents().length,0);
  await configure(true);
  await until('The retained state reappears after subscribing again',()=>row('Kelderpomp in storing'));
  assert.equal(row('Kelderpomp in storing').startedAt,initial.startedAt);
  await runtime.close();
  runtime=new Runtime(directory);
  await runtime.start();
  await until('A retained fault is available after restart',()=>row('Kelderpomp in storing'));
  assert.equal(row('Kelderpomp in storing').startedAt,initial.startedAt);
  assert.equal(row('Kelderpomp in storing').generation,initial.generation);
  await publish(pump,'ok');
  await until('Explicit recovery closes the pump report',()=>!row('Kelderpomp in storing'));
  await publish(pump,'fault');
  const recurring=await until('A new pump report is created after recovery',()=>row('Kelderpomp in storing'));
  assert.notEqual(recurring.generation,initial.generation);
  assert.ok(recurring.startedAt>initial.startedAt);
  const dismiss=({key,generation})=>runtime.dispatch('POST','/studio/incidents/dismiss',{key,generation});
  assert.deepEqual(await dismiss(initial),{dismissed:false});
  assert.deepEqual(await dismiss(recurring),{dismissed:true});
  assert.equal(row('Kelderpomp in storing'),undefined);
});

test('editor dismissals persist once per occurrence and share the physical panel refresh',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'bp-dismiss-'));
 const runtime=new Runtime(directory);
 t.after(async()=>{await runtime.close();await rm(directory,{force:true,recursive:true});});
 runtime.data.incidents={a:{key:'a',generation:'new'},b:{key:'b',generation:'new'}};
 runtime.data.nativeApplied={p:{}};
 const sent=[];
 runtime.incidents.sendPanel=async id=>{sent.push(id);};
 const dismiss=(key,generation='new')=>runtime.dispatch('POST','/studio/incidents/dismiss',{key,generation});
 assert.deepEqual(await dismiss('a','old'),{dismissed:false});
 assert.deepEqual(await dismiss('__proto__'),{dismissed:false});
 assert.deepEqual(await dismiss('a'),{dismissed:true});
 const saved=runtime.data.incidents.a;
 assert.equal(saved.dismissReason,'manual');
 assert.deepEqual(await dismiss('a'),{dismissed:true});
 assert.equal(runtime.data.incidents.a,saved);
 assert.deepEqual(await dismiss('b'),{dismissed:true});
 assert.deepEqual(sent,[]);
 await until('One refresh for both removals',()=>sent.length);
 assert.deepEqual(sent,['p']);
});
