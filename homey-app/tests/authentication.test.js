'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const roots={homey:path.resolve(__dirname,'..'),desktop:path.resolve(__dirname,'../../standalone-studio/vendor/studio')};
function state(){return {version:1,screens:[{id:'s',name:'Screen',elements:[],mainButtons:{actions:['next','none'],doubleActions:['none','none']}}],modules:[],panels:[{id:'p',name:'Panel',count:0,pages:[{id:'home',name:'Home',enabled:true,screen:'s',modules:[]}]}]};}
for(const [name,root]of Object.entries(roots)){
 const Auth=require(root+'/settings/authentication-model'),{validateState}=require(root+'/lib/StudioCompiler'),{compileDesign}=require(root+'/lib/native/CompileDesign');
 test(`${name}: authentication validation reserves the starter on all active pages`,()=>{
  const s=state(),p=s.panels[0];p.authentication=Auth.defaults();assert.equal(Auth.check(s,p),null);
  s.screens[0].mainButtons.doubleActions[1]='flow|f';assert.match(Auth.check(s,p),/eerste stap/);
  p.authentication.steps[0].key='left';assert.equal(Auth.check(s,p),null);
  s.screens.push({id:'other',name:'Other',elements:[],mainButtons:{actions:['none','none'],doubleActions:['flow|f','none']}});p.pages.push({id:'other',name:'Other',enabled:true,screen:'other',modules:[]});assert.match(Auth.check(s,p),/eerste stap/);
  p.pages[1].enabled=false;assert.equal(Auth.check(s,p),null);
  for(const steps of [[],Array(6).fill({key:'left',gesture:'double'})]){p.authentication.steps=steps;assert.match(Auth.check(s,p),/vijf stappen/);}
  p.authentication.steps=[{key:'left',gesture:'longpress',seconds:5}];assert.equal(Auth.check(s,p),null);
  s.screens[0].mainButtons.actions[0]='adjust|lamp|dim|1';assert.match(Auth.check(s,p),/eerste stap/);s.screens[0].mainButtons.actions[0]='next';
  s.screens[0].mainButtons.actions[0]='adjust|lamp|dim|0.1';assert.match(Auth.check(s,p),/eerste stap/);s.screens[0].mainButtons.actions[0]='next';
  p.authentication.steps[0].seconds=61;assert.match(Auth.check(s,p),/1 tot 60/);
  p.authentication.enabled=false;assert.equal(Auth.check(s,p),null);assert.doesNotThrow(()=>validateState(s));s.screens[0].mainButtons.authenticationRequired=[true,'false'];assert.throws(()=>validateState(s),/authenticatievinkje/);
 });
 test(`${name}: compiler encodes library flags per page and never reuses physical selections`,async()=>{
  const s=state(),p=s.panels[0];p.count=1;p.pages[0].modules=['a'];
  s.screens[0].mainButtons.authenticationRequired=[false,true];
  s.modules=[{id:'a',name:'A',actions:['none','none'],authenticationRequired:[true,false]},{id:'b',name:'B',actions:['none','none'],authenticationRequired:[false,true]}];
  s.screens.push({id:'t',name:'T',elements:[],mainButtons:{actions:['none','none']}});p.pages.push({id:'second',name:'Second',enabled:true,screen:'t',modules:['b']});
  p.authentication={...Auth.defaults(),scope:'buttons',buttons:[1],deniedIcon:'lock',successIcon:'unlock',steps:[{key:'left',gesture:'double'},{key:'right',gesture:'longpress',seconds:5}],seconds:42};
  const hardware={info:{firmware:'0.3.120',connectors:[{id:0,type:2},{id:1,type:1}]}};
  await assert.rejects(compileDesign(s,'p',hardware),/0\.3\.121/);hardware.info.firmware='0.3.121';
  const getPolicy=async()=>{const {wire}=await compileDesign(s,'p',hardware);for(let at=1;at<wire.length;){const kind=wire[at],size=wire.readUInt32LE(at+3);if(kind===10)return wire.subarray(at+7,at+7+size);at+=7+size;}};
  const policy=await getPolicy();assert.equal(policy.length,27);assert.deepEqual([...policy.subarray(0,4)],[2,14,0,2]);assert.equal(policy.readUInt32LE(4),42);assert.deepEqual([...policy.subarray(16,24)],[1,3,0,0,2,7,136,19]);assert.deepEqual([...policy.subarray(24)],[2,6,8]);
  hardware.info.connectors[1].id=2;assert.deepEqual([...(await getPolicy()).subarray(24)],[2,18,32]);hardware.info.connectors[1].id=1;
  p.authentication.scope='panel';assert.deepEqual([...(await getPolicy()).subarray(24)],[2,255,255]);
  p.authentication.scope='buttons';p.pages[1].enabled=false;assert.deepEqual([...(await getPolicy()).subarray(24)],[1,6]);
  s.screens[0].mainButtons.authenticationRequired=[false,false];s.modules[0].authenticationRequired=[false,false];assert.deepEqual([...(await getPolicy()).subarray(24)],[1,0]);
  s.modules[0].authenticationRequired=[true,'false'];assert.throws(()=>validateState(s),/authenticatievinkje/);
 });
 test(`${name}: editor exposes a single sequence, optional icons and guarded saving`,()=>{
  const s=state(),handlers={},shown={},scroll={scrollTop:0},dialog={open:false,close(){this.open=false;}};let saved=0;
  const context={state:s,PanelAuthentication:Auth,IconLibrary:require(root+'/settings/icon-library'),studioT:s=>s,structuredClone,esc:s=>String(s??''),panelSettingsView:()=>'<p>Existing settings</p>',configurationCard:(_i,t,sub,body)=>t+sub+body,iconImage:()=>'<img>',buttonGestureCards:()=>'<p>Normal gestures</p>',view:'panels',tab:'modules',editor:null,modal:(_t,_s,body,foot)=>{dialog.open=true;scroll.scrollTop=0;shown.body=body;shown.foot=foot;},document:{addEventListener:(type,fn)=>{(handlers[type]??=[]).push(fn);}},$:selector=>selector==='#modal'?dialog:selector==='#modal .modalbody'?scroll:{set textContent(value){shown.error=value;}},mark:()=>saved++,render:()=>{}};
  vm.createContext(context);const studio=fs.readFileSync(root+'/settings/studio.js','utf8');vm.runInContext(studio.slice(studio.indexOf('function editorSettingsCard('),studio.indexOf('function objectSettingsCard(')),context);vm.runInContext(fs.readFileSync(root+'/settings/authentication-ui.js','utf8'),context);
  const click=(action,value)=>handlers.click.forEach(fn=>fn({target:{closest:()=>({dataset:{action,value}})},preventDefault(){},stopImmediatePropagation(){}}));
  click('authentication-open','p');assert.match(shown.body,/data-auth-field="enabled"/);assert.equal((shown.body.match(/data-auth-field="seconds"/g)||[]).length,1);assert.equal((shown.body.match(/class="auth-step"/g)||[]).length,1);assert.match(shown.body,/value=""[^>]*>Geen icoon/);
  scroll.scrollTop=250;for(let i=0;i<6;i++)click('authentication-add-step');assert.equal(scroll.scrollTop,250);assert.equal((shown.body.match(/class="auth-step"/g)||[]).length,5);
  click('authentication-save');assert.equal(saved,1);assert.equal(s.panels[0].authentication.steps.length,5);
  s.panels[0].authentication.scope='buttons';s.panels[0].authentication.buttons=[3];click('authentication-open','p');
  assert.doesNotMatch(shown.body,/data-auth-button/);assert.doesNotMatch(shown.body,/authentication-library/);assert.equal((shown.body.match(/class="box editor-settings-card"/g)||[]).length,3);
  assert.match(context.libraryAuthenticationField({authenticationRequired:[true,false]},0),/data-authentication-required="0" checked/);
  assert.doesNotMatch(context.libraryAuthenticationField({authenticationRequired:[true,false]},1),/ checked/);
  s.panels[0].authentication.enabled=false;assert.equal(context.libraryAuthenticationField({},0),'');s.panels[0].authentication.enabled=true;
  click('authentication-save');click('authentication-library','p');assert.equal(context.view,'library');assert.equal(context.tab,'screens');assert.equal(Object.hasOwn(s.panels[0].authentication,'buttons'),false);
  context.editor={kind:'screens',item:s.screens[0],editMainButtons:true};context.buttonActionDraft=()=>context.editor.kind==='screens'?context.editor.item.mainButtons:context.editor.item;
  const toggle={dataset:{authenticationRequired:'1'},checked:true};handlers.change.forEach(fn=>fn({target:toggle}));assert.equal(s.screens[0].mainButtons.authenticationRequired[1],true);
  context.editor={kind:'modules',item:{actions:['none','none']}};toggle.dataset.authenticationRequired='0';handlers.change.forEach(fn=>fn({target:toggle}));assert.equal(context.editor.item.authenticationRequired[0],true);
  assert.match(context.buttonGestureCards(context.editor.item,0,{}),/data-authentication-required/);
  click('authentication-open','p');assert.doesNotMatch(shown.body,/data-auth-button/);assert.doesNotMatch(shown.body,/Opslaan en naar de bibliotheek/);s.screens[0].mainButtons.doubleActions[0]='flow|f';click('authentication-save');assert.equal(saved,2);assert.match(shown.error,/eerste stap/);
 });
}
