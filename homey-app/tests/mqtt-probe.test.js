'use strict';
const startMqttServer=require('./helpers/mqtt-server');
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const Probe=require('../lib/StudioMqttProbe'),Studio=require('../lib/Studio');

test('connection probe checks authentication and closes without publishing or subscribing',{timeout:5000},async t=>{
 const {broker:server,port}=await startMqttServer(t);
 server.authenticate=(_client,user,password,done)=>done(null,user==='studio'&&password?.toString()==='probe-password');
 const publications=[],subscriptions=[];
 server.on('publish',(packet,client)=>{if(client)publications.push(packet.topic);});
 server.on('subscribe',(topics,client)=>{if(client)subscriptions.push(topics);});
 const broker={url:'mqtt://127.0.0.1',port,username:'studio',password:'probe-password'};
 assert.deepEqual(await Probe(broker),{connected:true});
 await assert.rejects(Probe({...broker,password:'wrong'}),/Inloggen.*geweigerd/);
 await assert.rejects(Probe({...broker,password:''}),/Inloggen.*geweigerd/);
 assert.deepEqual(publications,[]);assert.deepEqual(subscriptions,[]);
});

test('connection probe times out and closes a silent TCP connection',{timeout:3000},async t=>{
 const sockets=new Set(),server=net.createServer(socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
 await assert.rejects(Probe({url:'mqtt://127.0.0.1',port:server.address().port},80),/Geen antwoord/);
});

test('loading a probe does not load MQTT in the parent Node process',()=>{
 const {execFileSync}=require('node:child_process');
 const result=execFileSync(process.execPath,['-e',`
   require(${JSON.stringify(require.resolve('../lib/StudioMqttProbe'))});
   if(Object.keys(require.cache).some(path=>path.includes('/node_modules/mqtt/'))) process.exit(1);
 `]);
 assert.equal(result.length,0);
});

test('a Node worker runs the isolated probe when the host cannot spawn Node',()=>{
 const {execFileSync}=require('node:child_process');
 execFileSync(process.execPath,['-e',`
   const assert=require('node:assert/strict');
   const {EventEmitter}=require('node:events');
   require('node:child_process').fork=()=>{
     const child=new EventEmitter();
     child.kill=()=>{};
     child.send=()=>queueMicrotask(()=>child.emit('error',Object.assign(new Error('node path missing'),{code:'ENOENT'})));
     return child;
   };
   const probe=require(${JSON.stringify(require.resolve('../lib/StudioMqttProbe'))});
   (async()=>{
     await assert.rejects(probe(JSON.parse(process.argv[1])),/weigert de verbinding/);
     assert.equal(Object.keys(require.cache).some(path=>path.includes('/node_modules/mqtt/')),false);
   })().catch(error=>{console.error(error);process.exitCode=1;});
 `,JSON.stringify({url:'mqtt://127.0.0.1',port:1})],{stdio:'pipe'});
});

test('draft tests preserve saved credentials, respect replacement and clearing, and never write settings',async()=>{
 const existing={brokerid:'docker',url:'mqtt://127.0.0.1',port:18884,wsport:0,username:'studio',password:'saved-password',enabled:true};
 const current=[{brokerid:'homey',protected:true},existing],inputs=[];
 const studio=new Studio({homey:{settings:{get:()=>current,set:()=>assert.fail('connection test may not save')}},runtime:{mqtt:{testConnection:async broker=>{inputs.push(broker);return {connected:true};}}}});
 const draft={...existing,password:'',port:18885};
 assert.deepEqual(await studio.testMqttConnection({broker:draft}),{connected:true});
 assert.equal(inputs[0].password,'saved-password');assert.equal(inputs[0].port,18885);
 await studio.testMqttConnection({broker:{...draft,password:'replacement'}});assert.equal(inputs[1].password,'replacement');
 await studio.testMqttConnection({broker:{...draft,clearPassword:true}});assert.equal(inputs[2].password,'');
 assert.equal(existing.port,18884);assert.equal(existing.password,'saved-password');
 assert.throws(()=>studio.testMqttConnection({broker:{...draft,url:'http://localhost'}}),/mqtt/);
});

test('broker configuration renders a test button, explains stored passwords and keeps typed passwords after redraw',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const context={setInterval(){},document:{addEventListener(){}},studioT:(s,t={})=>s.replace('⟦0⟧',t[0]||''),esc:s=>String(s??'').replace(/"/g,'&quot;'),render(){},api:async()=>({connected:true})};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../settings/configuration.js'),'utf8'),context);
 vm.runInContext("configuration={brokers:[{brokerid:'demo',url:'mqtt://localhost',port:18884,wsport:0,username:'studio',password:'',hasPassword:true,enabled:true}]}",context);
 let html=vm.runInContext('brokerEditor(configuration.brokers[0],0)',context);
 assert.match(html,/data-action="test-broker"/);assert.match(html,/Er is een wachtwoord opgeslagen/);
 vm.runInContext("configuration.brokers[0].password='typed-password'",context);
 html=vm.runInContext('brokerEditor(configuration.brokers[0],0)',context);assert.match(html,/value="typed-password"/);
 await vm.runInContext('testBrokerConnection(0)',context);
 html=vm.runInContext('brokerEditor(configuration.brokers[0],0)',context);assert.match(html,/Test geslaagd/);
 context.api=async()=>{throw new Error('Inloggen geweigerd');};await vm.runInContext('testBrokerConnection(0)',context);
 html=vm.runInContext('brokerEditor(configuration.brokers[0],0)',context);assert.match(html,/Test mislukt: Inloggen geweigerd/);assert.match(html,/value="typed-password"/);
});
