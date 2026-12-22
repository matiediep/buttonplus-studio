'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' shows compatible Wi-Fi diagnostics without requesting a manual scan',async()=>{
  const live={id:'a',available:true,firmware:'0.3.376'};
  const target={isConnected:true}, requests=[];
  const station={bssid:'00:11:22:33:44:55',channel:6,rssi:-76};
  const diagnostics={ssid:'<test>',station,losses:1,reason:200,when:1770000000,
   date:20261222,alternatives:[{...station,bssid:'AA:BB:CC:DD:EE:FF',channel:11,rssi:-53}]};
  const context=vm.createContext({
   document:{addEventListener(){}},panelId:'a',state:{panels:[live]},panel:()=>live,
   ConfigSchema:require(root+'/settings/config-schema'),IconLibrary:{svg:()=>''},
   studioT:key=>key,esc:text=>String(text).replaceAll('<','&lt;'),modal(){},$:()=>target,
   api:async(method,path,body)=>{requests.push(body.action);return {status:'succeeded',diagnostics};},
  });
  vm.runInContext(fs.readFileSync(require.resolve(root+'/settings/configuration.js'),'utf8'),context);
  vm.runInContext('configuration=state',context);
  assert.match(context.panelWifiSettings(live),/elk uur/);
  assert.doesNotMatch(context.panelWifiSettings(live),/panel-wifi-diagnostics/);
  live.firmware='0.3.377';
  assert.match(context.panelWifiSettings(live),/05.00 uur/);
  assert.match(context.panelWifiSettings(live),/panel-wifi-diagnostics/);
  await context.showWifiDiagnostics(live.id);
  assert.deepEqual(requests,['wifi-diagnostics']);
  for(const field of ['&lt;test>','-76 dBm','Kanaal 11','-53 dBm','AA:BB:CC:DD:EE:FF','22-12-2026','BEACON_TIMEOUT'])
   assert.ok(target.innerHTML.includes(field),field);
  assert.doesNotMatch(target.innerHTML,/<test>/);
  assert.match(context.wifiDiagnosticView({date:0,losses:0}),/Nog geen nachtmeting/);
 });
}
