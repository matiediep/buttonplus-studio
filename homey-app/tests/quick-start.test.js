'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../settings/quick-start.js'),'utf8');
const context={};
vm.runInNewContext(source,context);
const guide=context.StudioQuickStart;

test('Quick Start takes the first supported host or browser preference and otherwise uses English',()=>{
 assert.equal(guide.resolveLanguage('de-AT','en-GB'),'de');
 assert.equal(guide.resolveLanguage('nl_NL','es-MX'),'nl');
 assert.equal(guide.resolveLanguage('fr-FR','es-419','en'),'es');
 assert.equal(guide.resolveLanguage('studio.language',undefined,'fr-CA'),'en');
 assert.equal(guide.resolveLanguage(),'en');
});

test('the first visible startup opens Quick Start only when its sidebar shortcut is needed',async()=>{
 const editor=fs.readFileSync(path.join(__dirname,'../settings/studio.js'),'utf8');
 const adopt=editor.slice(editor.indexOf('function adoptStudioState('),editor.indexOf('function api('));
 const startup=editor.slice(editor.indexOf('async function boot()'),editor.indexOf('function startStudio('));
 const sidebar=editor.slice(editor.indexOf('function showQuickStartInSidebar()'),editor.indexOf('function render(){'));
 for(const [panels,sharedPanels,initialView,expectedView] of [
  [[], [], 'panels', 'info'],
  [[{demo:true},{missing:true}], [], 'panels', 'info'],
  [[{id:'connected-panel',available:false}], [], 'panels', 'panels'],
  [[], [{id:'shared-panel',controller:'homey'}], 'panels', 'panels'],
  [[], [{id:'shared-offline-panel',controller:'home-assistant',available:false}], 'panels', 'panels'],
  [[], [{demo:true},{missing:true}], 'panels', 'info'],
  [[], [], 'configuration', 'configuration'],
 ]){
  let visible=false;
  let indexRequests=0;
  const rendered=[];
  const ctx=vm.createContext({
   studioInitialViewPending:true,studioAutoQuickStart:false,view:initialView,infoGuide:'',panelId:'',
   sharedPanelIndex:undefined,
   refreshSharedPanelIndex:async()=>{indexRequests++;ctx.sharedPanelIndex=sharedPanels;},
   studioVisible:()=>visible,
   api:async()=>({state:{panels:[]},catalog:{},configuration:{panels}}),
   IconLibrary:{setCustom(){}},ColorPalette:{addTemplateColors(){}},
   homeyBridge:{ready(){}},render:()=>rendered.push(ctx.view),
  });
  vm.runInContext(adopt+sidebar+startup,ctx);
  await ctx.boot();
  assert.deepEqual(rendered,[]);
  assert.equal(indexRequests,0);
  visible=true;
  await ctx.boot();
  assert.deepEqual(rendered,[expectedView]);
  assert.equal(ctx.infoGuide,expectedView==='info'?'quick-start':'');
  assert.equal(ctx.studioAutoQuickStart,expectedView==='info');
  assert.equal(indexRequests,Number(initialView==='panels'&&!panels.some(panel=>!panel.demo&&!panel.missing)));
  ctx.view='panels';
  ctx.infoGuide='';
  await ctx.boot();
  assert.deepEqual(rendered,[expectedView,'panels']);
 }
});

test('all editions render the detected language and keep the Desktop guide edition choice',()=>{
 const titres={nl:'Snelstartgids',en:'Quick Start',de:'Schnellstart',es:'Inicio rápido'};
 const usbTitles={nl:'Open Button+ Studio Desktop',en:'Open Button+ Studio Desktop',de:'Button+ Studio Desktop öffnen',es:'Abrir Button+ Studio Desktop'};

 for(const [language,title] of Object.entries(titres)){
  for(const edition of ['homey','desktop','ha']){
   const html=guide.view(edition,language);
   assert.match(html,new RegExp(`lang="${language}"`));
   assert(html.includes(title));
   assert.doesNotMatch(html,/data-quick-start-language/);
   assert.equal(html.includes('data-quick-start-edition'),edition==='desktop');
  }
  for(const controller of ['homey','ha']){
   assert.equal(guide.usbDialog(language,controller).title,usbTitles[language]);
   assert(guide.usbDialog(language,controller).hint);
  }
  const standalone=guide.view('desktop',language);
  assert(standalone.includes(title+' · Standalone (MQTT)</h2>'));
  assert(standalone.includes('<select data-quick-start-edition><option value="desktop" selected>Standalone (MQTT)</option>'));
  assert.match(guide.view('desktop',language,'ha'),/Home Assistant<\/h2>/);
  assert.match(guide.view('desktop',language,'hue'),/Philips Hue<\/h2>/);
 }
 assert.match(guide.view('ha','fr-CA'),/lang="en"/);
});

test('Desktop shows the USB wizard after connecting the panel with the labels used in the app',()=>{
 const labels={
  nl:['Panelen → Paneel toevoegen','Installeren via USB…','Button+ Studio installeren via USB'],
  en:['Panels → Add panel','Install via USB…','Install Button+ Studio via USB'],
  de:['Panels → Panel hinzufügen','Über USB installieren…','Button+ Studio über USB installieren'],
  es:['Paneles → Añadir panel','Instalar por USB…','Instalar Button+ Studio por USB'],
 };
 for(const [language,path] of Object.entries(labels)){
  for(const edition of ['desktop','homey','ha','hue']){
   const html=guide.view('desktop',language,edition);
   const wizardStep=html.split('<li>')[edition==='desktop'?2:3];
   assert.match(wizardStep,/<h3>[^<]*Button\+ Studio Desktop[^<]*<\/h3>/);
   assert(wizardStep.includes('<strong>'+path.slice(0,2).join(' → ')+'</strong>'));
   assert(wizardStep.includes('<strong>'+path[2]+'</strong>'));
   assert.doesNotMatch(html,/class="quick-start-download"/);
  }
  for(const [edition,action] of [['homey','controller-usb-access'],['ha','ha-usb-access']]){
   const html=guide.view(edition,language);
   const steps=html.split('<li>').slice(1);
   assert.equal(steps.length,5);
   assert.match(steps[0],/USB-C/);
   assert.match(steps[1],/<h3>[^<]*Button\+ Studio Desktop[^<]*<\/h3>/);
   assert.match(steps[1],/class="quick-start-download"/);
   assert(!steps[1].includes(action));
   assert(steps[2].includes(action));
   assert(steps[2].includes(guide.usbDialog(language,edition).title));
   assert(!steps[2].includes('class="quick-start-download"'));
   if(edition==='homey')assert(steps[2].includes(path.slice(0,2).join(' → ')));
   assert(html.includes('data-action="'+action+'"'));
  }
 }
});

test('Quick Start keeps the USB prerequisites and placement steps specific to each controller',()=>{
 const releaseUrl='https://github.com/matiediep/buttonplus-studio/releases';
 const repositoryUrl='https://github.com/matiediep/buttonplus-studio-home-assistant';
 const marketplaceUrl='https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&amp;repository=buttonplus-studio-home-assistant&amp;category=integration';
 const labels={
  nl:['Verbinden en paneel controleren','gebundelde firmware','Firmware uploaden naar Button+-paneel','Nieuw apparaat','Bridge-knop','Toevoegen via link'],
  en:['Connect and check panel','bundled firmware','Upload firmware to Button+ panel','New device','press its button','Add from link'],
  de:['Verbinden und Panel prüfen','mitgelieferte Firmware','Firmware auf das Button+-Panel laden','Neues Gerät','ihre Taste','Über Link hinzufügen'],
  es:['Conectar y comprobar el panel','firmware incluido','Cargar firmware en el panel Button+','Nuevo dispositivo','pulsa su botón','Añadir mediante enlace'],
 };
 for(const [language,[backup,bundled,upload,device,bridgeButton,addFromLink]] of Object.entries(labels)){
  const desktop=guide.view('desktop',language);
  const homey=guide.view('homey',language);
  const assistant=guide.view('ha',language);
  const assistantFromDesktop=guide.view('desktop',language,'ha');
  const hue=guide.view('desktop',language,'hue');
  for(const html of [desktop,homey,assistant,assistantFromDesktop,hue]){
   const steps=html.split('<li>').slice(1);
   assert.equal(steps.length,html===desktop?4:5);
   const order=[backup,bundled,upload].map(label=>steps.at(-2).indexOf(label));
   assert(order[0]>=0&&order[0]<order[1]&&order[1]<order[2]);
  }
  const fromDesktop=guide.view('desktop',language,'homey');
  for(const html of [desktop,homey,fromDesktop,assistant,assistantFromDesktop,hue]){
   const heading=html.split('<li>').at(-2).match(/<h3>([^<]+)<\/h3>/)[1];
   assert(heading.includes('Button+ Studio'));
   assert.match(heading,/firmware/i);
   if(language==='nl')assert.equal(heading,'Installeer de Button+ Studio-firmware op het paneel');
  }
  const steps=fromDesktop.split('<li>').slice(1);
  assert.equal(steps.length,5);
  assert(steps[0].includes('https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/'));
  assert(steps[1].includes('USB-C'));
  assert(steps[2].includes('Homey'));
  assert(steps[3].includes(upload));
  for(const html of [desktop,homey,assistant,assistantFromDesktop,hue])assert(!html.includes('Homey App Store'));
  for(const html of [homey,fromDesktop]){
   const step=html.split('<li>').at(-1);
   if(language==='nl'){
    assert(step.includes('Sluit de USB-wizard.'));
    assert(step.includes('automatisch onder <strong>Panelen</strong>'));
   }
   assert(step.includes(device));
   assert.match(step,/<h3>[^<]*Homey[^<]*<\/h3>/);
   assert.match(step,/110.*Button\+ Studio Desktop|Button\+ Studio Desktop.*110/);
  }
  for(const html of [desktop,assistant,assistantFromDesktop,hue])assert(!html.includes(device));
  const hueSteps=hue.split('<li>').slice(1),haSteps=assistantFromDesktop.split('<li>').slice(1);
  assert(hueSteps[0].includes('Hue Bridge'));
  assert(hueSteps[2].includes(bridgeButton));
  assert(haSteps[0].includes(marketplaceUrl));
  assert.match(haSteps[2],/token/i);
  assert.doesNotMatch(assistant,/token/i);
  assert(assistant.split('<li>')[2].includes('Home Assistant'));
  if(language==='nl'){
   assert.match(hueSteps[4],/plaatst het automatisch/);
   assert.doesNotMatch(hue,/Hue-startontwerp plaatsen/);
   assert.match(haSteps[2],/Profiel → Beveiliging/);
   assert.match(haSteps[4],/Home Assistant openen/);
   assert.match(assistant,/zijbalk open/);
  }
  for(const native of [homey,assistant]){
   assert(native.includes(`href="${releaseUrl}"`));
   assert(!native.includes(repositoryUrl));
   assert(!native.includes(marketplaceUrl));
  }
  assert(!desktop.includes(releaseUrl));
  assert(!hue.includes(releaseUrl));
  assert(assistantFromDesktop.includes(`href="${marketplaceUrl}"`));
  assert(assistantFromDesktop.includes('2026.11'));
  assert(assistantFromDesktop.includes(`<summary>${addFromLink}</summary>`));
  assert(assistantFromDesktop.includes(`href="${repositoryUrl}"`));
 }
});

test('controller USB handoff offers the same installation link to open and to copy',()=>{
 const escape=value=>value.replaceAll('&','&amp;').replaceAll('"','&quot;');
 const links={
  ha:'buttonplus-studio://home-assistant/setup#example',
  homey:'buttonplus-studio://192.168.1.50:443/example?api=2&setup=usb',
 };
 for(const [controller,link] of Object.entries(links)){
  for(const language of ['nl','en','de','es']){
   const copy=guide.usbDialog(language,controller);
   const {body}=guide.usbHandoff(language,controller,link,escape);
   assert(body.includes(`href="${escape(link)}"`));
   assert(body.includes(`readonly value="${escape(link)}"`));
   assert(body.includes(copy.paste));
   assert.doesNotMatch(body,/target="_blank"/);
  }
 }
});

test('Desktop USB recovery preserves the linked controller when forwarding an installation',()=>{
 const filename=path.join(__dirname,'../../standalone-studio/vendor/studio/settings/desktop-usb-recovery-ui.js');
 const forwarded=[];
 const runtime={
  desktopUsbDialog:(...args)=>forwarded.push(args),
  document:{addEventListener(){}},
 };
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),runtime);
 runtime.desktopUsbDialog();
 runtime.desktopUsbDialog(null,'install','home-assistant',true);
 assert.deepEqual(forwarded,[[undefined,'install'],[null,'install','home-assistant',true]]);
});

test('lazy guides use the Home Assistant editor version in their asset URLs',async()=>{
 for(const root of ['../settings','../../standalone-studio/vendor/studio/settings']){
  const source=fs.readFileSync(path.join(__dirname,root,'configuration.js'),'utf8');
  const loader=source.slice(source.indexOf('const studioAssetLoads='),source.indexOf('function configurationView('));
  let loaded;
  const context={
   URL,URLSearchParams,location:{search:'?ha=0.1.181'},
   document:{
    baseURI:'http://127.0.0.1:8123/buttonplus_studio_assets/index.html?ha=0.1.181',
    createElement:()=>({remove(){}}),
    head:{append(script){loaded=script.src;script.onload();}},
   },
  };
  vm.createContext(context);
  vm.runInContext(loader,context);
  await vm.runInContext("loadStudioAsset('quick-start.js?v=guide')",context);
  assert.equal(loaded,'http://127.0.0.1:8123/buttonplus_studio_assets/quick-start.js?v=guide&ha=0.1.181');
 }
});

const macFile='ButtonPlus-Studio-Desktop-Mac-arm64.dmg';
const winFile='ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe';

// Model published GitHub assets without relying on download URLs supplied by the feed.
function desktopRelease(version,prerelease,files=[macFile,winFile]){
 return {tag_name:'desktop-v'+version,draft:false,prerelease,
  assets:files.map(name=>({name,state:'uploaded',browser_download_url:'https://example.invalid/'}))};
}

// Render the guide twice to check that the asynchronous result survives a redraw.
async function guideDownloads(navigator,latest,recent,edition='homey'){
 const calls=[];
 const runtime={navigator,AbortSignal,document:{querySelector:()=>null},fetch:async(url,options)=>{
  calls.push(url);
  assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'no-referrer');
  const data=url.endsWith('/latest')?latest:recent;
  return {ok:!!data,json:async()=>data};
 }};
 vm.runInNewContext(source,runtime);
 runtime.StudioQuickStart.view(edition,'nl');
 await new Promise(resolve=>setImmediate(resolve));
 return {html:runtime.StudioQuickStart.view(edition,'nl'),calls};
}

test('stable installer takes priority and avoids loading the beta list',async()=>{
 const {calls,html}=await guideDownloads({platform:'MacIntel'},desktopRelease('1.0.0',false),[desktopRelease('2.0.0',true)]);
 assert.equal(calls.length,1);
 assert.match(calls[0],/releases\/latest$/);
 assert(html.includes('/download/desktop-v1.0.0/'+macFile));
 assert(!html.includes(winFile));
});

test('without stable, Home Assistant offers the newest published Windows setup beta',async()=>{
 const {html}=await guideDownloads({userAgentData:{platform:'Windows'}},null,[
  desktopRelease('0.3.9',true),desktopRelease('0.3.10',true),desktopRelease('0.3.11',true,[macFile]),
  {...desktopRelease('0.3.12',false),draft:true},desktopRelease('1.0.0" onclick="bad',false)
 ],'ha');
 assert(html.includes('/download/desktop-v0.3.10/'+winFile));
 assert(html.includes('0.3.10 beta'));
 assert(!html.includes(macFile)&&!html.includes('example.invalid')&&!html.includes('onclick'));
});

test('touch Macs and unknown platforms can choose either installer with independent stable preference',async()=>{
 for(const nav of [{platform:'MacIntel',maxTouchPoints:5},{platform:'Linux'},{userAgent:'Android'}]){
  const {html}=await guideDownloads(nav,desktopRelease('1.0.0',false,[macFile]),[desktopRelease('1.1.0',true)]);
  assert(html.includes('/download/desktop-v1.0.0/'+macFile));
  assert(html.includes('/download/desktop-v1.1.0/'+winFile));
 }
});

test('unavailable feed leaves the release list and Desktop itself makes no request',async()=>{
 const {html}=await guideDownloads({},null,null);
 assert(html.includes('Desktop-downloads op GitHub'));
 assert.equal((await guideDownloads({},null,null,'desktop')).calls.length,0);
});
