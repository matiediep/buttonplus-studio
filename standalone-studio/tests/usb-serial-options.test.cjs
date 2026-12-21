'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('Windows USB uses its bundled isolated runtime outside asar, including paths with spaces',async()=>{
 const {bundledUsbCommand}=await import('../src/usb-native.mjs');
 const {pathToFileURL}=require('node:url');
 const base=path.join(require('node:os').tmpdir(),'Program Files','ButtonPlus','resources','app.asar','vendor','esptool-native')+path.sep;
 const command=bundledUsbCommand('win32','x64',pathToFileURL(base));
 const expected=path.join(base.replace('app.asar','app.asar.unpacked'),'win32-x64');
 assert.equal(command.executable,path.join(expected,'python.exe'));
 assert.deepEqual(command.args,['-I','-u',path.join(expected,'esptool-worker.py')]);
 const mac=bundledUsbCommand('darwin','arm64');assert(mac.executable.endsWith(path.join('darwin-arm64','esptool-worker')));assert.deepEqual(mac.args,[]);
});
test('official engine adapter stages reads and delegates full flash to one verified command',async()=>{
 const {EspToolLoader}=await import('../src/usb-native.mjs');const calls=[];
 const worker={request:async(op,payload)=>{calls.push({op,...payload});if(op==='read'){fs.writeFileSync(payload.file,Buffer.alloc(payload.size,7));return {size:payload.size};}return {};},close:async()=>calls.push({op:'close'})};
 const loader=new EspToolLoader({path:'/dev/test'},{worker});
 assert.deepEqual([...await loader.readFullFlash(4)],[7,7,7,7]);assert.equal(calls[0].address,0);assert.equal(calls[0].size,4);assert(!fs.existsSync(calls[0].file));
 await assert.rejects(loader.writeFlash({eraseAll:true,fileArray:[]}),/erase/);assert.equal(calls.length,1);await loader.close();await loader.close();assert.equal(calls.filter(x=>x.op==='close').length,1);
});
test('bundled official engine responds without a separately installed Python',async()=>{
 const {EspToolWorker}=await import('../src/usb-native.mjs');const worker=new EspToolWorker();try{assert(Array.isArray(await worker.request('list')));await assert.rejects(worker.request('read',{address:0,size:4}),/not connected/);}finally{await worker.close();}
});
test('renderer only controls native USB and never requests WebSerial or panel HTTP',async()=>{
 assert.ok(!Object.hasOwn(require('../package.json').dependencies,'esptool-js'));
 const source=fs.readFileSync(path.join(__dirname,'../src/usb-renderer.js'),'utf8');assert(!source.includes('navigator.serial'));assert(!source.includes('ESPLoader'));assert(!source.includes('fetch('));
 let release;const handlers={};const context=vm.createContext({window:{desktopStudio:{onUsbProgress:fn=>handlers.progress=fn,usbStatus:async()=>({busy:false,canCancel:false}),usbConnect:()=>new Promise(r=>release=r),usbInstall:async()=>({success:true}),usbCancel:async()=>{},usbDisconnect:async()=>{}}},document:{querySelector:()=>null}});
 vm.runInContext(source,context);await Promise.resolve();const pending=context.StudioUsb.connect({mode:'restore'});assert(context.StudioUsb.isBusy());assert(context.StudioUsb.canCancel());release({id:'backup'});await pending;assert(!context.StudioUsb.isBusy());assert(!context.StudioUsb.canCancel());
});
test('worker close waits for OS process exit before allowing the USB port to be reused',async()=>{
 const {EspToolWorker}=await import('../src/usb-native.mjs');
 for(const reply of [{result:{}},{error:'USB panel did not reappear'}]){
  const worker=new EspToolWorker({executable:process.execPath,args:['-e',`const rl=require('node:readline').createInterface({input:process.stdin});rl.on('line',line=>{const q=JSON.parse(line);process.stdout.write(JSON.stringify({id:q.id,...${JSON.stringify(reply)}})+'\\n');setTimeout(()=>process.exit(0),150);});`]});
  const closing=Promise.all([worker.close(),worker.close()]);
  if(reply.error)await assert.rejects(closing,/USB panel did not reappear/);
  else await closing;
  assert.equal(worker.child.exitCode,0);
  assert.equal(worker.exited,true);
 }
});
