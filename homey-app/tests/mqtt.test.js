'use strict';
const startMqttServer=require('./helpers/mqtt-server');
const test=require('node:test'),assert=require('node:assert/strict');
const mqtt=require('mqtt');
const {once}=require('node:events');
const Mqtt=require('../lib/StudioMqtt'),Model=require('../settings/mqtt-model'),Studio=require('../lib/Studio');
const Bindings=require('../lib/StudioBindings'),Faces=require('../settings/button-faces');
const {compileDesign}=require('../lib/native/CompileDesign');
const {compile,validateState}=require('../lib/StudioCompiler');
const until=async predicate=>{const end=Date.now()+4000;while(!predicate()){if(Date.now()>end)throw new Error('MQTT timeout');await new Promise(r=>setTimeout(r,10));}};
const source=(patch={})=>Model.encode({broker:'demo',topic:'test/value',type:'number',path:'',...patch});
const action=(patch={})=>Model.encode({broker:'demo',topic:'test/set',payload:'ON',event:'click',...patch});
const design=()=>({version:1,screens:[{id:'s',name:'Screen',elements:[{type:'value',source:source(),x:0,y:0}]}],modules:[{id:'m',name:'Module',left:'Test',right:'',actions:[action(),'none'],measurements:[null,{source:source({type:'text'}),unit:'',decimals:1}]}],panels:[{id:'panel',name:'Panel',count:1,pages:[{id:'p',name:'Home',enabled:true,screen:'s',modules:['m']}]}]});

test('MQTT sources validate exact topics and safely extract numbers, text and nested JSON',()=>{
 for(const topic of ['', 'test/+', 'test/#', 'test\0'])assert(Model.check(Model.decode(source({topic}))));
 assert(Model.check(Model.decode(source({path:'constructor.name'}))));
 assert(Model.check(Model.decode(source({format:'json',path:''}))));
 assert.equal(Model.decode('mqtt|bad'),null);
 const config=Model.decode(source({path:'sensor.temperature'}));
 assert.deepEqual(Model.extract(config,'{"sensor":{"temperature":21.5}}'),{value:21.5});
 for(const data of ['bad','{}','{"sensor":{"temperature":null}}','{"sensor":{"temperature":true}}'])assert.equal(Model.extract(config,data).value,null);
 assert.equal(Model.extract(Model.decode(source()),'').value,null);
 assert.equal(Model.extract(Model.decode(source({type:'text'})),'OFF').value,'OFF');
 assert.equal(Model.decode(action({payload:'{"name":"é | lamp"}'})).payload,'{"name":"é | lamp"}');
 const s=design();assert.doesNotThrow(()=>validateState(s));
 s.screens[0].elements[0].source=source({type:'text'});s.screens[0].elements[0].unit='°C';
 assert.equal(compile(s,'panel',{}).display.items[0].unit,'');
 s.screens[0].elements[0].fontSize=5;assert.equal(compile(s,'panel',{}).display.items[0].fontSize,'5');
 assert.equal(Faces.measureValue({source:source({type:'text'}),unit:'',decimals:1},{type:'text'},'OFF').text,'OFF');
});

test('external subscriptions isolate brokers, survive reconnect and release shared topics only after last consumer',{timeout:12000},async t=>{
 const errors=[],service=new Mqtt(()=>{},e=>errors.push(e));
 const {broker,port:externalPort}=await startMqttServer(t);
 const {port:internalPort}=await startMqttServer(t);
 const subscribedTopics=[];
 broker.on('subscribe',(topics,client)=>{
  if(client?.id.startsWith('studio-demo-'))subscribedTopics.push(...topics.map(({topic})=>topic));
 });
 const peer=mqtt.connect(`mqtt://127.0.0.1:${externalPort}`,{reconnectPeriod:0});
 t.after(async()=>{peer.end(true);await service.close();});
 const brokers=[{brokerid:'homey',url:'mqtt://127.0.0.1',port:internalPort,enabled:true},{brokerid:'demo',url:'mqtt://127.0.0.1',port:externalPort,enabled:true}];
 service.configure(brokers);
 assert.equal(service.clients.size,0);
 await once(peer,'connect');
 await peer.publishAsync('test/value','21.5',{retain:true});
 const numbers=[],text=[],internal=[];
 const a=service.subscribeSource(source(),v=>numbers.push(v));
 const b=service.subscribeSource(source({type:'text'}),v=>text.push(v));
 const c=service.subscribeSource(source({broker:'homey'}),v=>internal.push(v));
 await until(()=>numbers.at(-1)?.value===21.5&&text.at(-1)?.value==='21.5');
 assert.equal(internal.at(-1).value,null);
 a.destroy();await peer.publishAsync('test/value','22.5',{retain:true});await until(()=>text.at(-1)?.value==='22.5');
 assert.notEqual(numbers.at(-1).value,22.5);
 const preview=await service.preview(source());assert.equal(preview.value,22.5);
 // Replacing credentials/settings creates a fresh client and restores source subscriptions.
 service.configure(brokers.map(broker=>({...broker,wsport:0})));
 await until(()=>text.at(-1)?.value==='22.5'&&service.clients.get('demo')?.connected);
 await peer.publishAsync('test/value','23.5',{retain:true});await until(()=>text.at(-1)?.value==='23.5');
 const json=[];const j=service.subscribeSource(source({path:'sensor.temperature'}),v=>json.push(v));
 await until(()=>json.at(-1)?.error);
 await peer.publishAsync('test/value','{"sensor":{"temperature":24}}',{retain:true});await until(()=>json.at(-1)?.value===24);
 const commands=[];peer.on('message',(topic,data,packet)=>commands.push({topic,value:String(data),retained:packet.retain}));await peer.subscribeAsync('test/set');
 await service.sendAction(action());await until(()=>commands.length===1);assert.equal(commands[0].value,'ON');assert.equal(commands[0].retained,false);
 const replay=await service.preview(source({topic:'test/set',type:'text'}),100);assert.equal(replay.value,null,'commands must not be retained');
 b.destroy();c.destroy();j.destroy();assert.equal(service.subscriptions.size,0);
 service.configure([brokers[0]]);assert.throws(()=>service.subscribeSource(source(),()=>{}),/uitgeschakeld/);
 await assert.rejects(service.sendAction(action()),/niet verbonden/);
 assert.deepEqual(errors,[]);
 assert.deepEqual([...new Set(subscribedTopics)].sort(),['test/set','test/value']);
});

test('real MQTT value updates render on main and free button screens and are detached on stop',{timeout:8000},async t=>{
 const service=new Mqtt(()=>{},error=>{throw error;});const {port}=await startMqttServer(t);
 service.configure([{brokerid:'demo',url:'mqtt://127.0.0.1',port,enabled:true}]);
 assert.equal(service.clients.size,0);
 const publications=[],settings={};
 const panel={nativeId:'a63fe4',nativeDesignReady:true,getData:()=>({id:'panel'}),connectors:[{id:1,type:1}],page:2,buttonValues:new Map(),safeSetCapabilityValue:async()=>{},error:error=>{throw error;},homey:{settings:{get:key=>settings[key],set:(key,value)=>{settings[key]=value;}},app:{runtime:{mqtt:service,native:{value:async(_panel,id,value)=>publications.push({id,value})}},studio:{canUpload:()=>true}}}};
 const bindings=new Bindings(panel);t.after(async()=>{await bindings.stop();await service.close();});
 const state=design();state.screens[0].elements[0].unit='°C';
 state.modules[0].measurements[1]=null;
 state.modules[0].buttonLayouts=[null,{type:5,size:'auto',objects:[
  {type:'value',source:source(),unit:'°C',decimals:1,x:3,y:4,width:120,height:40,size:'auto',color:'#ffffff'},
 ]}];
 const native=await compileDesign(state,'panel',{info:{connectors:[{id:1,type:1}]}});
 settings.studioApplied={panel:{native}};
 const screenId=native.values.find(entry=>entry.item).id;
 const buttonId=native.values.find(entry=>entry.measurement).id;
 await bindings.start();
 const screenValues=()=>publications.filter(p=>p.id===screenId).map(p=>p.value);
 assert.equal(screenValues().at(-1),'? °C');
 await service.publish('demo','test/value','21.5');
 await until(()=>screenValues().at(-1)==='21.5 °C'&&publications.some(p=>p.id===buttonId&&p.value==='21,5 °C'));
 await service.publish('demo','test/value','invalid');
 await until(()=>screenValues().at(-1)==='? °C');
 await service.publish('demo','test/value','0');
 await until(()=>screenValues().at(-1)==='0.0 °C');
 await bindings.stop();assert.equal(service.subscriptions.size,0);
 const before=publications.length;await service.publish('demo','test/value','22');await new Promise(r=>setTimeout(r,40));assert.equal(publications.length,before);
});

test('physical MQTT actions select click or first long press; previews use the same non-retained sender',async()=>{
 const state=design(),sent=[],store={studioApplied:{panel:{active:true,state}},brokerConfigurationItems:[{brokerid:'demo',enabled:true}]};
 const app={homey:{settings:{get:key=>store[key]}},runtime:{mqtt:{sendAction:async value=>{sent.push(value);return {mqttSent:true};}}},log(){}};
 const studio=new Studio(app);
 const panel={getData:()=>({id:'panel'}),getSettings:()=>({connect1Type:1})},message={id:'panel',idx:2,page:1,event:'click'};
 await studio.handleButton(panel,message);await studio.handleButton(panel,message);assert.equal(sent.length,1);
 await studio.handleButton(panel,{...message,event:'longpress'});assert.equal(sent.length,1);
 state.modules[0].actions[0]=action({event:'longpress'});
 await studio.handleButton(panel,message);assert.equal(sent.length,1);
 await studio.handleButton(panel,{...message,event:'longpress'});assert.equal(sent.length,2);
 assert.deepEqual(await studio.testButtonAction(action()),{mqttSent:true});assert.equal(sent.length,3);
 store.brokerConfigurationItems=[];await assert.rejects(studio.testButtonAction(action()),/uitgeschakeld/);
});

test('MQTT editors show only relevant fields and preserve Homey action controls',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const listeners={};
 const state=design();state.modules[0].topLabels=['',''];
 const context={MqttModel:Model,DevicePages:require('../settings/device-pages'),BackgroundAssets:require('../settings/background-assets'),
  sharedPanelEditor:null,location:{protocol:'http:'},studioLanguage:'nl',ButtonFaces:Faces,NumericActions:require('../settings/numeric-actions'),DisplayModel:require('../settings/display-model'),configuration:{brokers:[{brokerid:'demo',enabled:true}]},catalog:{devices:[]},state,editor:{kind:'modules',item:state.modules[0],moduleSide:0},studioT:s=>s,studioError:s=>s,esc:s=>String(s??'').replace(/"/g,'&quot;'),document:{addEventListener(type,listener){(listeners[type]??=[]).push(listener);}},redrawEditorAt:()=>{},deviceChoiceField:()=>'<button>Homey source</button>',modulePreview:()=>'<div>preview</div>',iconImage:()=>'<img>',IconLibrary:require('../settings/icon-library'),
  ColorPalette:require('../settings/color-palette'),designColorField:(_label,attrs)=>'<select '+attrs+'></select>',capabilityFor:object=>Model.decode(object.source),paletteColorField:()=>'<input data-palette>',buttonStatusEditor:()=>'',editorSettingsCard:(_id,_title,fields)=>fields,livePreviewHint:()=>'',unitOptions:()=>''};
 vm.createContext(context);
 for(const file of ['connections-ui.js','mqtt-ui.js','button-actions-ui.js','button-layout-ui.js','value-color-scale.js','value-color-scale-ui.js','button-module-ui.js','background-library-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings',file),'utf8'),context);
 const studioSource=fs.readFileSync(path.join(__dirname,'../settings/studio.js'),'utf8');
 for(const name of ['readingUnitFields','readingRoundingField','screenEditorSections','actionLabel']){
  const start=studioSource.indexOf(`function ${name}(`);
  const end=studioSource.indexOf('\nfunction ',start+1);
  assert.ok(start>=0&&end>start,`Missing shared editor function ${name}`);
  vm.runInContext(studioSource.slice(start,end),context);
 }
 let html=vm.runInContext('buttonActionEditor(editor.item,0)',context);
 assert.match(html,/data-mqtt-field="payload"/);assert.doesNotMatch(html,/data-mqtt-field="(?:type|format|path)"|Homey source|data-button-action-amount/);
 Faces.setAction(state.modules[0],0,action(),'double');
 Faces.setAction(state.modules[0],1,'off|speaker|onoff','triple');
 html=vm.runInContext("buttonActionEditor(editor.item,0,'double')",context);
 assert.match(html,/data-mqtt-target="action-double"/);
 assert.doesNotMatch(html,/data-mqtt-field="event"/);
 assert.equal(vm.runInContext("mqttEditorValue('action-double')",context),action());
 assert.notEqual(Faces.action(state.modules[0],1,'triple'),Faces.action(state.modules[0],0,'triple'));
 const speaker={id:'speaker',capabilities:[{id:'volume_set',type:'number',setable:true,getable:true}]};
 context.catalog.devices.push(speaker);
 Faces.setAction(state.modules[0],0,'adjust|speaker|volume_set|20','double');
 const change={target:{matches:()=>false,closest:()=>null,dataset:{buttonActionMode:'0-double'},value:'off'}};
 for(const listener of listeners.change)listener(change);
 assert.equal(Faces.action(state.modules[0],0,'double'),'off||');
 assert.equal(Faces.action(state.modules[0],1,'triple'),'off|speaker|onoff');
 context.encoded=source();html=vm.runInContext("valueSourceEditor('screen-value',encoded)",context);
 assert.match(html,/data-mqtt-field="broker"/);assert.match(html,/data-mqtt-field="topic"[^>]+value="test\/value"/);
 assert.match(html,/data-mqtt-field="type"/);assert.doesNotMatch(html,/data-mqtt-field="path"|data-mqtt-field="payload"|data-mqtt-picker/);
 context.encoded=source({format:'json',path:'sensor.temperature'});html=vm.runInContext("valueSourceEditor('screen-value',encoded)",context);assert.match(html,/data-mqtt-field="path"/);
 html=vm.runInContext("valueSourceEditor('screen-value','sensor|temperature')",context);assert.match(html,/Homey source/);assert.doesNotMatch(html,/data-mqtt-field/);

 for(const brokers of [[],[{brokerid:'homey',enabled:true,protected:true}],[{brokerid:'homey',enabled:true}],[{brokerid:'homey',enabled:true},{brokerid:'demo',enabled:false}]]){
  context.configuration.brokers=brokers;
  for(const kind of ['screen-value','module-value']){
   context.kind=kind;
   html=vm.runInContext("valueSourceEditor(kind,'sensor|temperature')",context);
   assert.match(html,/Homey source/);assert.doesNotMatch(html,/data-mqtt-source-kind|data-mqtt-field/);
  }
 }
 context.encoded=source();html=vm.runInContext("valueSourceEditor('screen-value',encoded)",context);
 assert.doesNotMatch(html,/data-mqtt-source-kind/);assert.match(html,/data-mqtt-use-homey/);
 context.configuration.brokers=[{brokerid:'homey',enabled:true},{brokerid:'demo',enabled:true}];
 html=vm.runInContext("valueSourceEditor('screen-value','sensor|temperature')",context);assert.match(html,/data-mqtt-source-kind/);
 context.editor.item.buttonLayouts=[{type:1,size:'auto'},null];
 html=vm.runInContext('moduleEditor(editor.item)',context);
 for (const gesture of ['0','0-double','0-triple','0-longpress'])
  assert.match(html,new RegExp(`data-button-action-mode="${gesture}"`));
 assert.match(html,/data-button-layout=/);
 assert.match(html,/data-face-text/);
 assert.doesNotMatch(html,/data-top-label|module-0-off|data-layout-add/);
 context.editor.item.buttonLayouts[0]={type:3,size:'auto'};
 html=vm.runInContext('moduleEditor(editor.item)',context);
 assert.match(html,/data-top-label/);
 assert.match(html,/module-0-off/);
 assert.doesNotMatch(html,/data-face-text|data-layout-add/);
 context.editor.moduleSide=1;context.editor.item.measurements[1].source=source({type:'text'});
 html=vm.runInContext('moduleEditor(editor.item)',context);
 for (const gesture of ['1','1-double','1-triple','1-longpress'])
  assert.match(html,new RegExp(`data-button-action-mode="${gesture}"`));
 assert.doesNotMatch(html,/data-measure-input="unit"|data-measure-change="decimals"/);assert.match(html,/data-mqtt-field="type"/);
 context.editor.item.measurements[1].source=source();html=vm.runInContext('moduleEditor(editor.item)',context);assert.match(html,/data-measure-change="decimals"/);
 assert.match(html,/data-scale-enabled/);
 context.editor.item.measurements[1].colorScale={stops:[{value:5,color:'#0000FF'},{value:23,color:'#FF5500'}]};
 html=vm.runInContext('moduleEditor(editor.item)',context);
 assert.equal((html.match(/data-scale-value=/g)||[]).length,2);
 assert.match(html,/data-scale-add/);
});

test('inactive MQTT dependencies keep value bindings dormant and report errors on explicit use',()=>{
 const store={brokerConfigurationItems:[{brokerid:'demo',enabled:false}]};
 const studio=new Studio({homey:{settings:{get:key=>store[key]}},log(){}});
 for(const brokers of [[{brokerid:'demo',enabled:false}],[]]) {
  store.brokerConfigurationItems=brokers;
  assert.throws(()=>studio.verifyMqtt(action(),true),/uitgeschakeld/);
 }
 const service=new Mqtt(()=>{},error=>{throw error;});
 let latest;
 const binding=service.subscribeSource(source(),result=>{latest=result;},{allowInactive:true});
 assert.equal(latest.value,null);assert.equal(service.subscriptions.size,1);
 binding.destroy();assert.equal(service.subscriptions.size,0);
 const broken=design();broken.screens[0].elements[0].source=source({topic:'test/#'});
 assert.throws(()=>require('../lib/StudioCompiler').validateState(broken));
});
