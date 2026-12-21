'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const ownership=require(edition+'/page-ownership');

 /** Two panels share an indirect display, with a different route to it on the first page. */
 function legacy(){
  const pages=['a','b','c'].map(id=>({id,name:id,enabled:true,screen:'main',modules:['shared'],templateId:'fixed'}));
  pages[0]={id:'a',name:'a',enabled:true,screen:'alt',modules:[null],navigation:{3:{gesture:'click',page:'b',pin:{templateId:'pin'}}}};
  pages[1].parkedModules={2:'parked'};
  pages[2].parkedModules={2:'parked'};
  return {panels:[{id:'one',pages:pages.slice(0,2)},{id:'two',pages:pages.slice(2)}],
   pageTemplates:[{id:'fixed',kind:'fixed',name:'Kitchen',modules:['shared'],screen:'main',defaultButton:{left:'Go'}},
    {id:'pin',kind:'pin',name:'PIN'},{id:'free',kind:'fixed',name:'My layout',screen:'unused',modules:[]}],
   screens:[{id:'alt',elements:[]},{id:'main',elements:[],mainButtons:{actions:['screen|alt|current','none']}},{id:'unused',elements:[]}],
   modules:[{id:'shared',longpressActions:['screen|alt|screen','none']},{id:'parked'},{id:'spare'}],
   globalElements:[{hiddenOnScreens:['alt']}]};
 }
 test(edition+' isolates all page owners and keeps nested screens, hidden objects, parked bars and unused designs',()=>{
  const old=legacy(),before=structuredClone(old);
  const state=ownership.separate(old);
  assert.deepEqual(old,before);
  assert.deepEqual(state.panels[0].pages[0].navigation,before.panels[0].pages[0].navigation);
  const displays=new Set(['alt']);
  for(const pg of [state.panels[0].pages[1],state.panels[1].pages[0]]){
   const t=state.pageTemplates.find(item=>item.id===pg.templateId);
   assert.equal(t.screen,pg.screen);
   assert.deepEqual(t.modules,pg.modules);
   const screen=state.screens.find(item=>item.id===pg.screen);
   const alternate=screen.mainButtons.actions[0].split('|')[1];
   displays.add(alternate);
   assert.equal(state.modules.find(item=>item.id===pg.modules[0]).longpressActions[0],'screen|'+alternate+'|screen');
   assert.ok(state.globalElements[0].hiddenOnScreens.includes(alternate));
  }
  assert.equal(displays.size,3);
  assert.notEqual(state.panels[0].pages[1].parkedModules[2],state.panels[1].pages[0].parkedModules[2]);
  assert.deepEqual(ownership.earlier(state).map(x=>x.item.id),['unused','spare','free']);
  assert.ok(!ownership.stillShared(state));
  assert.equal(ownership.separate(state),state);
 });
 test(edition+' keeps unplaced layouts independent and preserves implicit button labels',()=>{
  const old=legacy();
  old.pageTemplates[2].screen='main';
  old.panels[0].pages[0].navigation[3].templateButton=true;
  old.panels[0].pages[0].templateId='fixed';
  const after=ownership.separate(old);
  const target=after.panels[0].pages[1];
  assert.equal(after.pageTemplates.find(t=>t.id===target.templateId).buttonName,'Kitchen');
  assert.equal(after.pageTemplates.find(t=>t.id==='free').screen,'main');
  assert.notEqual(target.screen,'main');
  assert.equal(ownership.separate(after),after);
 });
 test(edition+' refuses partial conversion when a collection reaches its limit',()=>{
  const old=legacy();
  while(old.modules.length<100)old.modules.push({id:'m'+old.modules.length});
  const before=structuredClone(old);
  assert.throws(()=>ownership.separate(old),/vol/);
  assert.deepEqual(old,before);
  assert.ok(ownership.stillShared(old));
 });
}
