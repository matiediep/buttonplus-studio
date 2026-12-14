'use strict';
// English developer example for Studio firmware 0.3.115. Importing this file has no
// network side effects. CLI defaults to read-only diagnostics; deployment is explicit.
const {randomBytes}=require('node:crypto');
const assert=require('node:assert/strict');
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const token=()=>randomBytes(4).readUInt32LE()||1;
function text(value,max=48){
 const b=Buffer.from(value.normalize('NFC'),'utf8');
 if(!b.length||b.length>max||/[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF\u{10000}-\u{10ffff}]/u.test(value))throw Error('Unsupported text or UTF-8 byte length');
 return b;
}
function sharedValue(id,value){assert(Number.isInteger(id)&&id>=1&&id<=255);const b=text(value);return Buffer.concat([Buffer.of(id,b.length),b]);}
function record(kind,page,id,bytes){return Buffer.concat([Buffer.of(kind,page,id),u32(bytes.length),bytes]);}
function buildDemoDesign(){
 const core=Buffer.alloc(65);core.set([1,1,255,255,255,35,35,70,70]);
 const message=text('Hello from your app',96),object=Buffer.alloc(15);
 object[0]=1;object[1]=3; // Object 1: shared-value text (valueId 1).
 object.writeUInt16LE(0,2);object.writeUInt16LE(0,4);
 object.writeUInt16LE(320,6);object.writeUInt16LE(240,8);object.writeUInt16LE(32,10);
 object.set([255,255,255],12);
 const main=Buffer.concat([Buffer.of(1,1,0,0,0,1),object,Buffer.of(1,message.length),message]);
 const label=text('Press');
 const buttons=Buffer.concat([Buffer.of(1,1,1,24,255,255,255,label.length),label,Buffer.alloc(5)]);
 return Buffer.concat([Buffer.of(1),record(1,0,0,core),record(2,1,0,main),record(3,1,0,buttons)]);
}
function decodeInput(bytes){
 assert.equal(bytes.length,11);
 return {page:bytes[0],button:bytes[1],kind:bytes[2],session:bytes.readUInt32LE(3),sequence:bytes.readUInt32LE(7)};
}
class FirmwareClient{
 constructor(mqtt,panelId){
  assert(/^[a-f0-9]{6}$/.test(panelId),'Use the six lowercase MAC suffix digits, without btn_');
  this.mqtt=mqtt;this.base=`buttonplus/${panelId}/`;this.panelId=panelId;this.tail=Promise.resolve();this.pending=null;
  this.onMessage=(topic,bytes,packet)=>{const p=this.pending;if(p&&!packet.retain&&topic===this.base+p.reply&&p.accept(bytes))p.finish(null,bytes);};
  mqtt.on('message',this.onMessage);
  this.onClose=()=>this.pending?.finish(Error('MQTT connection closed'));
  mqtt.on('close',this.onClose);
 }
 async subscribe(){await new Promise((resolve,reject)=>this.mqtt.subscribe(this.base+'#',{qos:1},(e,grants)=>e?reject(e):grants.some(g=>g.qos===128)?reject(Error('Subscription denied')):resolve()));}
 request(send,payload,reply,accept=()=>true,timeout=6000){
  const run=()=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>finish(Error(`Timeout waiting for ${reply}`)),timeout);
   const finish=(error,bytes)=>{clearTimeout(timer);this.pending=null;error?reject(error):resolve(bytes);};
   this.pending={reply,accept,finish};
   this.mqtt.publish(this.base+send,payload,{qos:1,retain:false},e=>{if(e&&this.pending?.finish===finish)finish(e);});
  });
  const job=this.tail.then(run,run);this.tail=job.catch(()=>{});return job;
 }
 async info(){const requestId=randomBytes(8).toString('hex');const b=await this.request('probe/info/get',Buffer.from(JSON.stringify({requestId})),'probe/info/result',b=>{try{return JSON.parse(b).requestId===requestId;}catch{return false;}});return JSON.parse(b);}
 async page(page){assert(Number.isInteger(page)&&page>=1&&page<=16);return this.request('core/page/set',Buffer.of(page),'core/page/state',b=>b.length===2&&b[0]===page);}
 async value(id,value){const bytes=sharedValue(id,value);const b=await this.request('core/values/set',bytes,'core/values/ack',b=>b.length===2&&b[0]===id);if(b[1])throw Error(`Value status ${b[1]}`);}
 async button(page,button,on){assert(Number.isInteger(page)&&page>=1&&page<=16);assert(Number.isInteger(button)&&button>=3&&button<=8);assert.equal(typeof on,'boolean');const b=await this.request('core/button/set',Buffer.of(page,button,+on),'core/button/ack',b=>b.length===3&&b[0]===page&&b[1]===button);if(b[2])throw Error(`Button status ${b[2]}`);}
 async brightness(which,percent){assert(['main','mini','led'].includes(which));assert(Number.isInteger(percent)&&percent>=0&&percent<=100);const b=await this.request(`core/brightness/${which}/set`,Buffer.from(String(percent)),`core/brightness/${which}/ack`,b=>b.length===1);if(b[0])throw Error(`Brightness status ${b[0]}`);}
 async openHttp(){
  const lease=token();
  const call=async op=>{const command=Buffer.concat([Buffer.of(op),u32(lease)]);const b=await this.request('firmware/request',command,'firmware/reply',b=>b.length===6&&b.subarray(0,5).equals(command));if(b[5])throw Error(`HTTP lease status ${b[5]}`);};
  try{await call(5);}catch(error){await call(6).catch(()=>{});throw error;}
  return ()=>call(6);
 }
 async deploy(address,design){
  assert(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address),'Use the known panel IPv4 address');
  assert(Buffer.isBuffer(design)&&design.length>1&&design.length<=1536*1024);
  const release=await this.openHttp();const revision=token();
  const http=async(route,body)=>{
   const response=await fetch(`http://${address}:8082/design/${route}`,{method:body?'POST':'GET',headers:{'X-ButtonPlus-ID':this.panelId,...(body?{'Content-Type':'application/octet-stream'}:{})},body,signal:AbortSignal.timeout(90000)});
   if(!response.ok)throw Error(`HTTP ${response.status}: ${await response.text()}`);
   const b=Buffer.from(await response.arrayBuffer());if(b.length!==8)throw Error('Invalid design status');return b;
  };
  try{
   const active=await http('status');if(active.readUInt32LE(0)===revision)throw Error('Revision collision; retry with a new token');
   await http('stage',Buffer.concat([u32(revision),design])); // A stage response still describes the OLD active design.
   let status;
   try{status=await http('commit',u32(revision));}
   catch(error){status=await http('status');if(status.readUInt32LE(0)!==revision)throw error;}
   if(status.readUInt32LE(0)!==revision||status.readUInt32LE(4)!==design.length)throw Error('Design verification failed');
   return {token:revision,bytes:status.readUInt32LE(4)};
  }finally{await release().catch(()=>{});}
 }
 dispose(){this.mqtt.off('message',this.onMessage);this.mqtt.off('close',this.onClose);this.pending?.finish(Error('Client disposed'));}
}
module.exports={FirmwareClient,sharedValue,buildDemoDesign,decodeInput,u32};
async function main(){
 if(process.argv.includes('--self-test')){
  assert.deepEqual([...sharedValue(1,'21.5 C')],[1,6,50,49,46,53,32,67]);
  assert.throws(()=>sharedValue(0,'x'));assert.throws(()=>sharedValue(1,'x'.repeat(49)));
  assert.throws(()=>sharedValue(1,'line\nbreak'));assert.throws(()=>sharedValue(1,'😀'));
  const design=buildDemoDesign();let offset=1,records=0;
  while(offset<design.length){const n=design.readUInt32LE(offset+3);assert(n>0);offset+=7+n;records++;}
  assert.equal(offset,design.length);assert.equal(records,3);
  const input=Buffer.concat([Buffer.of(1,3,2),u32(123),u32(456)]);
  assert.deepEqual(decodeInput(input),{page:1,button:3,kind:2,session:123,sequence:456});
  console.log('Offline self-test passed. Demo design: '+design.length+' bytes. No network connection made.');return;
 }
 const mqtt=require('mqtt'); // Install using npm install mqtt in your own project.
 const panelId=process.env.PANEL_ID,uri=process.env.MQTT_URL;
 if(!uri||!/^[a-f0-9]{6}$/.test(panelId||''))throw Error('Set MQTT_URL and PANEL_ID (six lowercase hex digits). Optional MQTT_USER and MQTT_PASSWORD.');
 const connection=mqtt.connect(uri,{username:process.env.MQTT_USER,password:process.env.MQTT_PASSWORD,reconnectPeriod:0,connectTimeout:5000});
 const client=new FirmwareClient(connection,panelId);
 try{
  await new Promise((resolve,reject)=>{connection.once('connect',resolve);connection.once('error',reject);});
  await client.subscribe();console.log(await client.info());
  if(process.argv.includes('--deploy-demo')){
   if(!process.env.PANEL_IP)throw Error('Set PANEL_IP for the explicit --deploy-demo action');
   console.log(await client.deploy(process.env.PANEL_IP,buildDemoDesign()));
   await client.value(1,'Connected');
  }
 }finally{client.dispose();await new Promise(resolve=>connection.end(false,{},resolve));}
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
