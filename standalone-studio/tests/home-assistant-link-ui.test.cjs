'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const renderer = fs.readFileSync(path.join(__dirname, '../vendor/studio/settings/desktop-connection-feedback.js'), 'utf8') +
 fs.readFileSync(path.join(__dirname, '../vendor/studio/settings/desktop-homey-ui.js'), 'utf8');

/** Mounts the Desktop click handler with a design revision and observable save and link actions. */
function connectionDialog({pendingEdits = false, save, linkError, homeyLink, notify} = {}) {
 const form = {};
 const output = {textContent: '', isConnected: true};
 const button = {dataset: {action: 'controller-ha-connect'}};
 const elements = {
  '#modal': {open: true, querySelectorAll: () => [button], querySelector: selector => selector === '[data-connection-secret]' ? elements[form.body.includes('id="controller-code"') ? '#controller-code' : '#controller-ha-token'] : elements[selector],
   addEventListener(event, handler) { if(event === 'close') form.onClose = handler; }},
  '#homey-result': output,
  '#controller-code': {value: 'fixture', isConnected: true, focus() {}},
  '#controller-ha-result': output,
  '#controller-ha-url': {value: 'https://localhost:8443'},
  '#controller-ha-token': {value: 'fixture'},
 };
 const handlers = [];
 const actions = [];
 const context = vm.createContext({
  controllerConnections: {homey: {}, 'home-assistant': {}},
  controllerEditor: {studioT: message => message}, panelPresence() {}, configuration: {}, buttonActionModes: [], editor: {},
  document: {addEventListener: (event, handler) => handlers.push(handler)},
  $: selector => elements[selector],
  designRevision: pendingEdits ? 1 : 0, lastSavedRevision: 0,
  studioPoll() {}, render() {}, modal(title, status, body, foot) {Object.assign(form, {body, foot});}, updateControllerConnection() {},
  controllerConnectionButton: action => action,
  homeAssistantAddressField: () => '', bindHomeAssistantSearch() {},
  controllerConnectionStatus: () => '', esc: value => value,
  studioT: message => message, studioError: message => message,
  normalizeHomeAssistantAddress: value => value,
  toast: notify || (message => assert.fail(message)),
  async queueSave() {
   actions.push('save');
   await save?.();
  },
  async api(method, route) {
   actions.push(`${method} ${route}`);
   if(route === '/desktop/homey/connect' && homeyLink) return homeyLink();
   if(method === 'POST' && linkError) throw linkError;
   return {connected: true, url: 'https://localhost:8443'};
  },
 });
 vm.runInContext(renderer, context);
 const click = action => {
  button.dataset.action = action;
  return handlers[action.startsWith('controller-ha-') ? 0 : 1]({target: {closest: () => button}, preventDefault() {}, stopImmediatePropagation() {}});
 };
 return {context, actions, output, button, click, form, elements,
  close() {
   const target = elements['#modal'];
   target.open = false;
   form.onClose({target});
  },
  open: () => context.showHomeAssistantConnection({})};
}

test('a clean design can link and refresh Home Assistant without saving', async () => {
 const dialog = connectionDialog();
 await dialog.click('controller-ha-connect');
 await dialog.click('controller-ha-refresh');
 assert.deepEqual(dialog.actions, [
  'POST /desktop/ha/link', 'GET /desktop/ha/link',
  'POST /desktop/ha/refresh', 'GET /desktop/ha/link',
 ]);
 assert.equal(dialog.output.textContent, 'Connected to Home Assistant');
 assert.match(dialog.output.className, /success/);
 assert.doesNotMatch(dialog.form.body, /First install/);
});

test('Home Assistant links only after a pending design save completes', async () => {
 const pending = Promise.withResolvers();
 const dialog = connectionDialog({pendingEdits: true, save: () => pending.promise});
 const linking = dialog.click('controller-ha-connect');
 assert.deepEqual(dialog.actions, ['save']);
 pending.resolve();
 await linking;
 assert.deepEqual(dialog.actions, ['save', 'POST /desktop/ha/link', 'GET /desktop/ha/link']);
});

test('a conflicting design save is reported separately and preserves the connection form', async () => {
 const conflict = 'De configuratie is elders gewijzigd. Bewaar je concept en laad eerst de nieuwste configuratie.';
 const dialog = connectionDialog({pendingEdits: true, save() { throw new Error(conflict); }});
 await dialog.click('controller-ha-connect');
 assert.deepEqual(dialog.actions, ['save']);
 assert.equal(dialog.output.textContent, 'Niet opgeslagen: ' + conflict);
 assert.equal(dialog.output.isConnected, true);
 assert.equal(dialog.button.disabled, false);
});

test('a Home Assistant authentication error keeps its connection context', async () => {
 const linkError = Object.assign(new Error('Home Assistant heeft het toegangstoken geweigerd.'), {
  originalMessage: 'Home Assistant refused the access token.',
 });
 const dialog = connectionDialog({linkError});
 await dialog.click('controller-ha-connect');
 assert.deepEqual(dialog.actions, ['POST /desktop/ha/link']);
 assert.match(dialog.output.textContent, /Open Profile → Security, create a new long-lived access token/);
 assert.match(dialog.output.className, /error/);
 assert.equal(dialog.button.disabled, false);
});

test('a proxy address is applied only after selection and successful verification',async()=>{
 const url='https://ha.example.test:8123';
 const handlers={};
 const button={addEventListener:(event,handler)=>handlers.search=handler};
 const options={value:'',addEventListener:(event,handler)=>handlers.select=handler,replaceChildren(){}};
 const status={};
 const field={isConnected:true,closest:()=>({open:true}),querySelector:selector=>selector==='[data-ha-search]'?button:options};
 const profile={classList:{toggle(name,on){assert.equal(name,'primary');profile.green=on;}}};
 const dialog={querySelector:selector=>{assert.equal(selector,'[data-action="controller-ha-token-page"]');return profile;}};
 const input={id:'url',value:'',closest:selector=>selector==='dialog'?dialog:field,
  addEventListener:(event,handler)=>handlers[event]=handler};
 const calls=[];
 let reachable=false,found=[{name:'Thuis',url,requiresConfirmation:true}];
 const context=vm.createContext({
  document:{getElementById:id=>id==='url'?input:status},
  studioT:message=>message,
  Option:function(label,value){Object.assign(this,{label,value});},
  async api(method,route,body){
   calls.push({route,url:body?.url});
   return route==='/ha/discover'?found:reachable;
  },
 });
 const source=fs.readFileSync(path.join(__dirname,'../vendor/studio/settings/home-assistant-address.js'),'utf8');
 vm.runInContext(source+'\nbindHomeAssistantSearch("url")',context);
 await handlers.search();
 assert.equal(options.hidden,false);
 assert.equal(profile.green,false);
 assert.equal(input.value,'');
 assert.deepEqual(calls,[{route:'/ha/discover',url:undefined}]);
 options.value=url;
 await handlers.select();
 assert.equal(input.value,'');
 assert.equal(options.value,'');
 assert.match(status.textContent,/Could not verify/);
 assert.equal(profile.green,false);
 reachable=true;
 options.value=url;
 await handlers.select();
 assert.equal(input.value,url);
 assert.equal(profile.green,true);
 assert.deepEqual(calls.slice(1),[
  {route:'/ha/discover/verify',url},
  {route:'/ha/discover/verify',url},
 ]);
 input.value='http://elsewhere';
 handlers.input();
 assert.equal(profile.green,false);
 assert.equal(status.textContent,'');
 found=[{name:'Local',url}];
 await handlers.search();
 assert.equal(profile.green,true);
 assert.equal(input.value,url);
 found=[];
 await handlers.search();
 assert.equal(profile.green,false);
 found=[{name:'Local',url},{name:'Second',url:'http://second'}];
 await handlers.search();
 assert.equal(profile.green,false);
 options.value=url;
 await handlers.select();
 assert.equal(profile.green,true);
});

test('Desktop offers the approved integration guide before requesting a token', () => {
 const dialog = connectionDialog();
 dialog.open();
 const guide = 'https://github.com/matiediep/buttonplus-studio-home-assistant#install-and-update';
 assert.match(dialog.form.body, /Home Assistant Marketplace.*Add → Install → Set up.*marketplace_repository.*Studio sidebar.*controller-ha-token-page/s);
 assert.ok(dialog.form.body.includes(`href="${guide}" target="_blank" rel="noopener noreferrer"`));
 const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
 assert.ok(main.match(/const studioExternalLinks=new Set\(\[([\s\S]*?)\]\)/)[1].includes(`'${guide}'`));
});

test('the browser leaves the dialog intact and closing it clears the draft token', async () => {
 const dialog = connectionDialog();
 dialog.open();
 await dialog.click('controller-ha-token-page');
 assert.deepEqual(dialog.actions, ['POST /desktop/ha/open-token-page']);
 assert.equal(dialog.elements['#controller-ha-token'].value, 'fixture');
 assert.match(dialog.form.foot, /data-platform-back.*controller-ha-connect/s);
 dialog.close();
 assert.equal(dialog.elements['#controller-ha-token'].value, '');
});

test('leaving during a pending save stops the unsent link attempt', async () => {
 const pending = Promise.withResolvers();
 const dialog = connectionDialog({pendingEdits: true, save: () => pending.promise});
 dialog.open();
 const linking = dialog.click('controller-ha-connect');
 dialog.close();
 pending.resolve();
 await linking;
 assert.deepEqual(dialog.actions, ['save']);
 assert.equal(dialog.button.disabled, false);
});

test('Homey keeps code errors in the dialog and clears its field when closed', async () => {
 const dialog = connectionDialog({linkError: new Error('Rejected')});
 await dialog.click('controller-connect');
 assert.match(dialog.form.body, /five minutes.*once/);
 assert.match(dialog.form.body, /type="password"/);
 assert.match(dialog.form.foot, /data-platform-back/);
 await dialog.click('controller-connect-confirm');
 assert.equal(dialog.output.textContent, 'Rejected');
 assert.match(dialog.output.className, /error/);
 assert.equal(dialog.button.disabled, false);
 dialog.close();
 assert.equal(dialog.elements['#controller-code'].value, '');
});

test('Homey does not submit a code after leaving during a design save', async () => {
 const pending = Promise.withResolvers();
 const dialog = connectionDialog({pendingEdits: true, save: () => pending.promise});
 await dialog.click('controller-connect');
 const linking = dialog.click('controller-connect-confirm');
 dialog.close();
 pending.resolve();
 await linking;
 assert.deepEqual(dialog.actions, ['save']);
});

test('a late Homey reply leaves another dialog and its editor alone', async () => {
 const pending = Promise.withResolvers();
 const notices = [];
 const dialog = connectionDialog({homeyLink: () => pending.promise, notify: message => notices.push(message)});
 await dialog.click('controller-connect');
 const linking = dialog.click('controller-connect-confirm');
 assert.match(dialog.output.className, /progress/);
 dialog.close();
 dialog.elements['#controller-code'].isConnected = false;
 dialog.elements['#modal'].open = true;
 pending.resolve({editor: {}, panels: [{id:'abcdef'}]});
 await linking;
 assert.deepEqual(notices, ['Connected to Homey']);
 assert.deepEqual(dialog.actions, ['POST /desktop/homey/connect']);
 assert.equal(dialog.elements['#modal'].open, true);
});

test('live device refreshes keep one sidebar version and preserve its update shortcut', () => {
 const {context} = connectionDialog();
 const children = [];
 const sidebar = {
  append: node => children.push(node),
  querySelector: selector => children.find(node => '.' + node.className === selector),
 };
 Object.assign(context.document, {
  querySelector: selector => selector === '.sidebar' ? sidebar : null,
  createElement: () => ({children: [], append(node) {this.children.push(node);}, setAttribute() {}}),
 });
 // The device editor keeps the sidebar mounted while refreshing its preview.
 context.desktopAppVersion = '0.3.452';
 context.render();
 const footer = children[0];
 assert.equal(footer.children[0].textContent, 'V0.3.452');
 const shortcut = {};
 footer.append(shortcut);
 for(let i=0;i<4;i++)context.render();
 assert.equal(children.length, 1);
 assert.equal(children[0], footer);
 assert.equal(footer.children.length, 2);
 assert.equal(footer.children[1], shortcut);
 children.length = 0;
 context.render();
 assert.equal(children.length, 1);
 assert.equal(children[0].children[0].textContent, 'V0.3.452');
});

test('Homey separates installation and code creation into two numbered guides before the secret field', () => {
 const {context,form}=connectionDialog();
 context.studioT=(text,values)=>values?text.replace('⟦0⟧',values[0]):text;
 context.showDesktopHomeyConnection();
 const guides=Array.from(form.body.matchAll(/<div class="connection-guide">([\s\S]*?)<\/div>/g));
 assert.equal(guides.length,2);
 assert.match(guides[0][1],/Stap 1.*Install Button\+ Studio on Homey first.*Homey App Store/s);
 assert.match(guides[1][1],/Stap 2.*Instellingen.*Button\+ Studio.*Configuratie → Koppelingen → Homey → <strong>Verbindingscode maken<\/strong>.*Open Homey.*Return here with your code/s);
 assert.ok(form.body.indexOf('id="controller-code"')>guides[1].index+guides[1][0].length);
});

test('Homey disconnect is available only in the linked Desktop dialog and switches to local panels',async()=>{
 const dialog=connectionDialog();
 const {context,elements,form,actions,button}=dialog;
 context.showDesktopHomeyConnection();
 assert.doesNotMatch(form.foot,/controller-homey-disconnect/);
 context.configuration.homeyConnection={connected:false};
 context.showDesktopHomeyConnection();
 assert.match(form.foot,/controller-homey-disconnect/);
 Object.assign(context,{editor:null,StudioUsb:{isBusy:()=>false},configurationSaving:false,publishingPanelId:null,
  configurationEdits:new Set(),rearLightingDrafts:new Set(),hasPaletteEdits:()=>false,designConflictChoice:false,
  savePromise:Promise.resolve(),DesktopHomesUI:{refresh(){}},sharedPanelIndex:[],view:'info',adoptHomey:()=>actions.push('local')});
 button.isConnected=true;
 elements['#modal'].close=()=>{elements['#modal'].open=false;};
 await dialog.click('controller-homey-disconnect');
 assert.deepEqual(actions,['POST /desktop/homey/disconnect','local']);
 assert.equal(context.view,'panels');
});

test('Each chat client opens its own installer once from the sidebar and compact settings',async()=>{
 const {context}=connectionDialog();
 const requests=[];
 context.window={desktopStudio:{request:async(...args)=>requests.push(args)}};
 for(const compact of [false,true]){
  const buttons=[];
  const nav={querySelector:selector=>selector==='[data-desktop-install]'&&buttons[0],append:button=>buttons.push(button)};
  context.compactSettings=()=>compact;
  context.document.querySelector=selector=>selector==='.controller-connection-cards'&&compact?nav:null;
  context.document.createElement=()=>({setAttribute(key,value){this[key]=value;}});
  const sidebar={querySelector:selector=>selector==='.controller-shortcuts'&&!compact?nav:null};
  context.desktopChatShortcuts(sidebar);
  context.desktopChatShortcuts(sidebar);
  assert.equal(buttons.length,2);
  assert.match(buttons[1].innerHTML,/ChatGPT/);
  assert.equal(buttons[1]['aria-label'],'Connect ChatGPT…');
  assert.match(buttons[0].innerHTML,/Claude Desktop/);
  assert.equal(buttons[0]['aria-label'],'Connect Claude Desktop…');
  for(const button of buttons){
   await button.onclick();
   assert.equal(button.disabled,false);
  }
 }
 assert.deepEqual(requests,[false,true].flatMap(()=>[['POST','/desktop/claude/install'],['POST','/desktop/chatgpt/install']]));
});
