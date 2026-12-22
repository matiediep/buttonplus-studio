'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process'),{createInterface}=require('node:readline'),{once}=require('node:events');
const {entry,decodeIcons}=require('../../homey-app/lib/StudioIcons'),Icons=require('../../homey-app/settings/icon-library'),{compileDesign}=require('../../homey-app/lib/native/CompileDesign');
const root=path.resolve(__dirname,'..');
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-colour-design-'));let firmware;
 try{
  const stubs=path.join(temp,'stubs.o'),binary=path.join(temp,'firmware');
  for(const args of [['-Dmain=toggle_test','-c','tests/button-toggle.c','-o',stubs],['tests/design-firmware.c','main/panel_design.c','main/panel_design_format.c','main/panel_http_design.c','main/main_views.c','main/main_view_format.c','main/panel_clock.c','main/button_views.c','main/button_view_format.c','main/panel_core.c','main/panel_navigation.c','main/panel_buttons.c','main/panel_pin.c','main/panel_lighting.c','main/panel_device_page.c','main/panel_media_overview.c','main/panel_incidents.c','main/panel_notifications.c','main/panel_incidents_render.c','main/panel_http_incidents.c','main/startup_lights.c','main/panel_sleep.c','main/panel_model.c','main/shared_values.c','main/font_fit.c','tests/host/design-store-stub.c',stubs,'-lm',...(process.platform==='darwin'?[]:['-lcrypto']),'-o',binary]]){
   const c=spawnSync('cc',['-std=c11','-Itests/host','-Imain',...args],{cwd:root,encoding:'utf8'});assert.equal(c.status,0,c.stderr);
  }
  firmware=spawn(binary,{cwd:root,stdio:['pipe','pipe','inherit']});const lines=createInterface({input:firmware.stdout});
  async function call(op,data=Buffer.alloc(0)){const response=once(lines,'line');firmware.stdin.write(op+' '+data.toString('hex')+'\n');return Buffer.from((await response)[0],'hex');}
  const svg=body=>`<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" viewBox="0 0 96 96">${body}</svg>`;
  const icons=[entry('Colour',svg('<rect width="48" height="96" fill="red"/><rect x="48" width="48" height="96" fill="blue"/>')),entry('Gradient',svg('<defs><linearGradient id="g"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/>')),entry('Text',svg('<text x="5" y="40" fill="green">Hi</text>'))];
  Icons.setCustom(icons);
  const state={version:1,screens:[{id:'s',name:'Screen',elements:icons.map((icon,i)=>({type:'icon',icon:icon.id,x:i*30,y:0,width:25}))}],modules:[],panels:[{id:'p',name:'Panel',count:0,pages:[{id:'page',name:'Page',screen:'s',modules:[],enabled:true}]}]};
  const compiled=await compileDesign(state,'p',{info:{firmware:'0.3.125',connectors:[{id:0,type:2}]}}),token=Buffer.from('12345678','hex');
  assert.equal((await call('S',Buffer.concat([token,compiled.wire])))[0],0);assert.equal((await call('C',token))[4],0);assert.deepEqual(decodeIcons(await call('K')),icons);
  const bad=Buffer.from(compiled.wire),url=bad.indexOf('url(#g)');assert(url>0);bad[url+4]='x'.charCodeAt(0);
  const badToken=Buffer.from('87654321','hex');assert.equal((await call('S',Buffer.concat([badToken,bad])))[0],0);assert.equal((await call('C',badToken))[4],1);assert.deepEqual(decodeIcons(await call('K')),icons);
  const interrupted=Buffer.from('01020304','hex');
  assert.equal((await call('S',Buffer.concat([interrupted,compiled.wire])))[0],0);
  await call('X');
  assert.equal((await call('C',interrupted))[4],1);
  assert.deepEqual((await call('G')).subarray(0,4),token);
  assert.deepEqual(decodeIcons(await call('K')),icons);
  // Stage a custom icon referenced only by record 23, without any screen icon objects.
  const alerts={version:1,screens:[],modules:[],pageTemplates:[{id:'alerts',name:'Storingen',kind:'incidents',
   appearance:{batteryIcon:icons[0].id,deviceIcon:'sun'}}],panels:[{id:'p',name:'Panel',count:1,barSlots:[1],
   pages:[{id:'home',name:'Thuis',screen:null,modules:[],enabled:true,navigation:{3:{page:'page',gesture:'click',templateButton:true}}},
    {id:'page',name:'Storingen',enabled:true,templateId:'alerts',incidentCategories:['homey:battery'],screen:null,modules:[]}]}]};
  const hardware=firmware=>({info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
  await assert.rejects(compileDesign(alerts,'p',hardware('0.3.371')),/0\.3\.372/);
  const updated=await compileDesign(alerts,'p',hardware('0.3.372'));
  const next=Buffer.from('12345679','hex');
  assert.equal((await call('S',Buffer.concat([next,updated.wire])))[0],0);
  assert.equal((await call('C',next))[4],0);
  assert.deepEqual(decodeIcons(await call('K')),[icons[0]]);
  console.log('Native chunked design staging, commit, icon readback, invalid design and disconnect preservation passed.');
 }finally{Icons.setCustom([]);firmware?.kill();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
