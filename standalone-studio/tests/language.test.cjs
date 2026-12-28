'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('Desktop translates the editor, setup messages and errors without translating saved design names',()=>{
 const root=path.join(__dirname,'../vendor/studio/settings');
 const StudioLanguage=require(path.join(root,'studio-language.js'));
 const {DesktopMessages,desktopInterfaceLanguages}=require(path.join(root,'desktop-locales.js'));
 const context={StudioLanguage,DesktopMessages,document:{documentElement:{lang:'nl'}}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'studio-i18n.js'),'utf8'),context);
 const examples=[
  ['nl_NL','nl','Configuratie','Opslaan','Button+ Studio installeren via USB','Paneel niet gevonden.'],
  ['en-GB','en','Settings','Save','Install Button+ Studio via USB','Panel not found.'],
  ['de-AT','de','Einstellungen','Speichern','Button+ Studio über USB installieren','Panel nicht gefunden.'],
  ['es-MX','es','Configuración','Guardar','Instalar Button+ Studio por USB','No se encuentra el panel.'],
 ];
 for(const [preference,language,settings,save,usb,error]of examples){
  context.setStudioLanguage(StudioLanguage.resolve(['pt',preference,'en'],desktopInterfaceLanguages));
  assert.equal(context.document.documentElement.lang,language);
  assert.equal(context.studioT('Configuratie'),settings);
  assert.equal(context.studioT('Opslaan'),save);
  assert.equal(context.studioT('Install Button+ Studio via USB'),usb);
  assert.match(context.studioT('Opslaan en versturen naar ⟦24⟧',{24:'Mijn keuken'}),/Mijn keuken/u);
  assert.match(context.studioT('Studio searches local backups automatically.'),/Button\+ Studio/u);
  assert.match(context.studioT('Button+ Studio firmware required'),/Button\+ Studio/u);
  assert.doesNotMatch(context.studioT('Button+ Studio firmware required'),/Button\+ Button\+/u);
  assert.equal(StudioLanguage.text('Keuken Studio',language),'Keuken Studio');
  assert.match(context.studioT('Opslaan en versturen naar ⟦24⟧',{24:'Keuken Studio'}),/Keuken Studio/u);
  assert.equal(context.studioError("Error invoking remote method 'studio:request': Error: Paneel niet gevonden."),error);
 }
 assert.equal(StudioLanguage.resolve(['fr','de'],desktopInterfaceLanguages),'de');
 assert.equal(StudioLanguage.resolve(['fr','it'],desktopInterfaceLanguages),'en');
 assert.equal(StudioLanguage.resolve(['fr','de']),'fr');
});

test('the offline user guide is available in all Desktop languages and retains French',()=>{
 const filename=path.join(__dirname,'../vendor/studio/settings/documentation.js');
 const context={window:{desktopStudio:{}},StudioDeveloperDocumentation:{html:'Reference'}};
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),context);
 const guide=context.StudioDocumentation;
 for(const language of ['nl','en','de','es','fr']){
  guide.language=language;
  const html=guide.view();
  assert.match(html,new RegExp('class="studio-guide" lang="'+language+'"'));
  assert.doesNotMatch(html,/undefined/);
  assert.deepEqual(Object.keys(guide.content[language]),Object.keys(guide.content.en));
  assert.equal(guide.content[language].headings.length,guide.content.en.headings.length);
 }
 assert.match(guide.view('developer'),/Reference/);
});

test('standalone date settings use the three panel languages and normalize regional variants',()=>{
 const {Runtime}=require('../src/runtime.cjs');
 const language=require('../vendor/studio/settings/date-time-language');
 assert.deepEqual(language.choices.map(choice=>choice.code),['en','nl','fr']);
 const runtime={data:{dateTime:{timeZone:'UTC',timeFormat:'T12',monthFormat:'long',langCode:'en'}}};
 for(const [input,expected] of [['nl-BE','nl'],['en-US','en'],['FR','fr'],['de','en'],['nonsense','en']]){
  const format=Runtime.prototype.dateTime.call(runtime,{langCode:input,timeFormat:'T12',timeZone:'UTC'});
  assert.equal(format.langCode,expected);
  assert.equal(format.timeZone,Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(format.timeFormat,'T24');
  assert.equal(format.monthFormat,'2-digit');
  assert.equal(format.automatic,true);
 }
});

test('Desktop shows the Homey Sonos menu path in the active language only when connected',()=>{
 const root=path.join(__dirname,'../vendor/studio/settings');
 const source=fs.readFileSync(path.join(root,'configuration.js'),'utf8');
 const context={...require(path.join(root,'desktop-locales.js')),StudioLanguage:require(path.join(root,'studio-language.js')),configuration:{},document:{documentElement:{}}};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(root,'studio-i18n.js'),'utf8'),context);
 vm.runInContext(source.slice(source.indexOf('function sonosConnectionNotice('),source.indexOf('function managementConfigurationView(')),context);
 assert.equal(context.sonosConnectionNotice(),'');
 context.configuration.homeyConnection={connected:true};
 for(const language of ['nl','en','fr','de','es']){
  context.setStudioLanguage(language);
  const html=context.sonosConnectionNotice();
  if(language==='nl')assert.ok(html.includes('Ga in Button+ Studio op Homey naar Instellingen → Beheer → Sonos.'));
  const labels=require(path.join(__dirname,'../../homey-app/settings/studio-server-locales',language+'.json'));
  const route=['Instellingen','Beheer'].map(key=>language==='nl'?key:labels[key]).join(' → ');
  assert.ok(html.includes(route+' → Sonos.'),language);
 }
});

test('native pairing translates address errors and keeps a failed attempt editable',async()=>{
 const root=path.join(__dirname,'../vendor/studio/settings');
 const editor=fs.readFileSync(path.join(__dirname,'../../home-assistant-studio/native/frontend/native-editor.js'),'utf8');
 const start=editor.lastIndexOf("document.addEventListener('click',async event=>{");
 const label={},button={dataset:{}};
 const dialog={querySelector:()=>({}),querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}};
 const fields={'#modal':dialog,'#native-panel-status':label,'#native-panel-takeover':{checked:true},
  '#native-panel-ip':{value:'192.168.1.69'},'#native-discovered-panels':{selectedOptions:[]},
  '#native-panel-name':{value:''},'#native-panel-code':{value:'ABCDE'}};
 const message='Ingesteld adres van Home Assistant: 192.168.1.68. Bronadres naar het paneel: 192.168.2.105. Controleer via Button+ Studio → ⋮ → Herconfigureer welk adres het paneel kan bereiken.';
 let pair;
 const context=vm.createContext({document:{documentElement:{},addEventListener:(_,handler)=>{pair=handler;}},
  $:selector=>fields[selector],queueSave:async()=>{},api:async()=>{throw new Error(message);}});
 for(const file of ['studio-locales','studio-language','desktop-locales','studio-i18n','configuration']){
  vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),context);
 }
 vm.runInContext(editor.slice(start,editor.lastIndexOf('}')),context);
 for(const [language,action] of Object.entries({nl:'Herconfigureer',en:'Reconfigure',fr:'Reconfigurer',de:'Neu konfigurieren',es:'Reconfigurar'})){
  context.setStudioLanguage(language);
  await pair({target:{closest:()=>button}});
  assert.ok(label.textContent.includes(action),label.textContent);
  assert.match(label.textContent,/192\.168\.1\.68.*192\.168\.2\.105/);
  assert.equal(button.disabled,false);
 }
 context.setStudioLanguage('de');
 assert.equal(context.studioT('Read panel'),'Panel auslesen');
 assert.equal(context.studioT('The current connection stays unchanged.'),'Die bestehende Verbindung bleibt unverändert.');
 assert.match(context.studioError('Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde controllers bereikbaar en probeer opnieuw.'),/Verbindungen zu Homey und Home Assistant/);
});
