'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../settings/display-model');
const Configuration=require('../lib/StudioConfiguration');
test('Homey date and time uses the controller locale, date-first strings and a 24-hour clock',()=>{
 const settings={timeFormat:'T12',monthFormat:'long',ntpServer:'lan.example'};
 const timeZone='Europe/Amsterdam';
 const homey={settings:{get:()=>settings},clock:{getTimezone:()=>timeZone},i18n:{}};
 const value={type:'value',valueFormat:'local-time'};
 const date='2026-03-06T23:05:00Z';
 const system=require('../settings/system-values');
 for(const [langCode,expected] of [['nl','07-03-2026'],['en','03/07/2026'],['fr','07/03/2026']]){
  homey.i18n.getLanguage=()=>langCode;
  const format=Configuration.dateTime(homey);
  assert.equal(format.langCode,langCode);
  assert.equal(format.timeZone,timeZone);
  assert.equal(format.ntpServer,'lan.example');
  assert.equal(D.value(value,{value:date},format),expected+' 00:05');
  assert.equal(D.value(value,{value:'2026-03-07T13:05:00Z'},format),expected+' 14:05');
  const values=Object.fromEntries(system.capabilities(format,undefined,new Date(date),{},new Set(['date','time'])).map(({id,value})=>[id,value]));
  assert.deepEqual(values,{date:expected,time:'00:05'});
 }
 assert.equal(Configuration.dateTime({settings:{get:()=>undefined}}).ntpServer,'time.cloudflare.com');
});

test('Homey shows NTP in panel settings and omits the general date and time tab',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const context={ConfigSchema:Configuration.schema,studioT:value=>value,esc:value=>String(value),
  state:{panels:[]},paletteView:()=>'',document:{addEventListener:()=>{}}};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 vm.runInContext("configuration={dateTime:{ntpServer:'time.cloudflare.com'}}",context);
 assert.doesNotMatch(vm.runInContext('configurationView()',context),/configuration-tab-dateTime/);
 assert.match(vm.runInContext('panelNtpSettingsCard({})',context),/data-panel-ntp[^>]+value="time.cloudflare.com"/);
 assert.match(vm.runInContext("panelNtpSettingsCard({ntpServer:''})",context),/data-panel-ntp[^>]+value=""/);
 assert.match(vm.runInContext('panelNtpSettingsCard({})',context),/Laat het veld leeg als Homey de tijd moet leveren/);
 assert.throws(()=>Configuration.validatePanel({ntpServer:'https://wrong.example'}),/NTP/);
});
test('opening a panel refreshes its name and IP without overwriting unsaved settings or screen edits',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const context={document:{addEventListener(){}},api:async()=>({panels:[{id:'panel',name:'Nieuwe naam',ip:'192.0.2.33'}]}),toast:message=>assert.fail(message)};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 vm.runInContext(`configuration={logEnabled:true,dateTime:{langCode:'fr'},panels:[]};state={panels:[{id:'panel',name:'Oud',deviceSettings:{statusbar:'1'},dirty:true}],screens:[{name:'Unsaved edit'}]}`,context);
 await vm.runInContext('refreshPanelMetadata()',context);
 assert.equal(vm.runInContext('state.panels[0].name',context),'Nieuwe naam');
 assert.equal(vm.runInContext('configuration.panels[0].ip',context),'192.0.2.33');
 assert.equal(vm.runInContext('configuration.dateTime.langCode',context),'fr');
 assert.equal(vm.runInContext('state.screens[0].name',context),'Unsaved edit');
 assert.equal(vm.runInContext('state.panels[0].deviceSettings.statusbar',context),'1');
 assert.equal(vm.runInContext('state.panels[0].dirty',context),true);
});
test('date values use the configured general display format',()=>{
 assert.match(D.value({type:'value',valueFormat:'local-time'},{value:'2026-11-19T22:00:00Z'},{langCode:'nl',timeZone:'Europe/Amsterdam',dateFormat:'2-digit',monthFormat:'short',yearFormat:'numeric',weekdayFormat:'long',timeFormat:'T24'}),/23:00/);
});
test('a statusbar select change updates the saved draft even without an input event',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),handlers={};let marked=0;
 const selected={deviceSettings:{statusbar:'2'}};
 const context={document:{addEventListener:(event,handler)=>{handlers[event]=handler;}},panel:()=>selected,mark:()=>{marked++;}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 const target={dataset:{panelSetting:'statusbar'},type:'select-one',value:'0'};
 await handlers.change({target});assert.equal(selected.deviceSettings.statusbar,'0');assert.equal(marked,1);
 handlers.input({target});assert.equal(marked,1);
});
test('net power formatting distinguishes import, export and zero',()=>{
 assert.equal(D.value({type:'value',valueFormat:'grid-power'},{value:-1850}),'Teruglevering 1,85 kW');
 assert.equal(D.value({type:'value',valueFormat:'grid-power'},{value:1850}),'Netafname 1,85 kW');
 assert.equal(D.value({type:'value',valueFormat:'grid-power'},{value:0}),'Netafname 0,00 kW');
});

test('native clock publishes before blocked device subscriptions and replays after a reconnect', async()=>{
 const Bindings=require('../lib/StudioBindings');
 const applied={values:[
  {id:9,source:'lamp|onoff',raw:true},
  {id:1,source:'studio-system|time',raw:true},
  {id:2,source:'studio-system|date',raw:true},
 ],switches:[]};
 const sent=[];
 let readStarted,settleRead;
 const started=new Promise(resolve=>{readStarted=resolve;});
 const lookup=new Promise(resolve=>{settleRead=resolve;});
 const panel={nativeId:'a63fe4',nativeDesignReady:false,getData:()=>({id:'panel'}),
  homey:{clock:{getTimezone:()=> 'Europe/Amsterdam'},settings:{get:key=>key==='studioApplied'?{panel:{native:applied}}:undefined,set() {}},
   app:{getHomeyDeviceById:()=>{readStarted();return lookup;},studio:{canUpload:()=>true},
    runtime:{native:{value:async(_id,key,value)=>sent.push([key,value])}}}},error:()=>{}};
 const bindings=new Bindings(panel);
 await bindings.refreshSystemValues(true);
 assert.deepEqual(sent,[],'Do not publish against an unconfirmed layout');
 panel.nativeDesignReady=true;
 const starting=bindings.start();
 await started;
 assert.deepEqual(sent.map(([id])=>id),[1,2]);
 assert.match(sent[0][1],/\d{1,2}:\d{2}/);
 assert.notEqual(sent[1][1],'—');
 settleRead({capabilitiesObj:{onoff:{value:true}},makeCapabilityInstance:()=>({value:true,destroy:async()=>{}})});
 await starting;
 assert.deepEqual(sent.map(([id])=>id),[1,2,9]);
 await bindings.refreshSystemValues(true);
 assert.deepEqual(sent.slice(-2).map(([id])=>id),[1,2]);
});

test('opening a panel uses live bar slots and restores the assignment when a bar returns',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 let live=[1,3],saves=0;
 const context={document:{addEventListener(){}},DisplayModel:D,
  api:async()=>({panels:[{id:'panel',name:'Paneel',available:live!==null,barSlots:live}]}),
  persist:()=>{++saves;},toast:message=>assert.fail(message)};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 vm.runInContext(`configuration={panels:[]};state={panels:[{id:'panel',count:3,barSlots:[1,2,3],pages:[
  {modules:['links','midden','rechts']},{modules:['a',null,'c']}
 ]}],screens:[{name:'Unsaved edit'}]}`,context);
 const snapshot=()=>JSON.parse(vm.runInContext('JSON.stringify(state.panels[0])',context));
 const refresh=()=>vm.runInContext('refreshPanelMetadata()',context);
 await refresh();
 assert.equal(snapshot().count,2);
 assert.deepEqual(snapshot().pages[0],{modules:['links','rechts'],parkedModules:{2:'midden'}});
 assert.deepEqual(snapshot().pages[1].modules,['a','c']);
 assert.equal(snapshot().dirty,true);
 live=null;
 await refresh();
 assert.equal(snapshot().count,2);
 assert.equal(saves,1);
 live=[1,2,3];
 await refresh();
 assert.deepEqual(snapshot().pages[0],{modules:['links','midden','rechts']});
 assert.equal(vm.runInContext('state.screens[0].name',context),'Unsaved edit');
 assert.equal(saves,2);
});

test('cold reconnect reads the visible temperature before normal subscriptions start', async()=>{
 const Bindings=require('../lib/StudioBindings');
 const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,1,1),sent=[],reads=[];
 const snapshot={native:{token:'78563412',values:[
  {id:1,source:'studio-system|time',raw:true},
  {id:2,source:'sensor|measure_temperature',raw:true},
  {id:3,source:'other|measure_temperature',raw:true},
  {id:4,source:'sensor|measure_humidity',raw:true},
 ],switches:[]},state:{
  panels:[{id:'panel',pages:[{enabled:true,screen:'home'}]}],
  screens:[{id:'home',elements:[{type:'value',source:'sensor|measure_temperature'},{type:'value',source:'sensor|measure_humidity'}]}],
 }};
 const panel={nativeId:'a63fe4',switchSyncState:state,startupSyncPending:true,getData:()=>({id:'panel'}),
  homey:{clock:{getTimezone:()=> 'Europe/Amsterdam'},settings:{get:key=>key==='studioApplied'?{panel:snapshot}:undefined,set() {}},
   app:{getHomeyDeviceById:async id=>{reads.push(id);return {capabilitiesObj:{measure_temperature:{value:16},measure_humidity:{value:51}}};},
    studio:{canUpload:()=>true},runtime:{native:{value:async(_id,id,text)=>sent.push([id,text])}}}},error:assert.fail};
 const bindings=new Bindings(panel);
 await bindings.refreshStartupValues(state);
 assert.deepEqual(reads,['sensor']);
 assert.deepEqual(sent.map(([id])=>id),[1,2,4]);
 assert.equal(sent[1][1],'16');
 assert.equal(sent[2][1],'51');
});

test('startup sends the current Homey value without replaying a stored screen value', async () => {
  const Bindings=require('../lib/StudioBindings');
  const state=Buffer.of(1,0,0,0,0x78,0x56,0x34,0x12,1,1,1);
  const sent=[], design={native:{token:'78563412',values:[{id:11,source:'sensor|measure_humidity',raw:true}],switches:[]},
    state:{panels:[{id:'replay-test',pages:[{enabled:true,screen:'screen'}]}],
      screens:[{id:'screen',elements:[{type:'value',source:'sensor|measure_humidity'}]}]}};
  let finish;
  const read=new Promise(resolve=>{finish=resolve;});
  const panel={nativeId:'a63fe4',switchSyncState:state,getData:()=>({id:'replay-test'}),error:assert.fail,
    homey:{settings:{get:name=>name==='studioApplied'?{'replay-test':design}:undefined},
      app:{getHomeyDeviceById:()=>read,studio:{canUpload:()=>true},runtime:{
        native:{value:async(_id,field,text)=>sent.push([field,text])},
      }}}};
  const bindings=new Bindings(panel);
  const replay=bindings.refreshStartupValues(state);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(sent,[]);
  finish({capabilitiesObj:{measure_humidity:{value:76}}});
  await replay;
  assert.deepEqual(sent,[[11,'76']]);
});
