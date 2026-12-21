'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Api=require('../api');
const Studio=require('../lib/Studio');
const Designs=require('../lib/StudioAppliedDesigns');

/** Provides a legacy workspace and records physical Homey Settings writes. */
function legacyWorkspace() {
  const values=new Map();
  const writes=[];
  const settings={
    get:key=>structuredClone(values.get(key)),
    set:(key,value)=>{writes.push(key);values.set(key,structuredClone(value));},
    getKeys:()=>[...values.keys()],
    unset:key=>{writes.push(key);values.delete(key);},
  };
  const panel={getData:()=>({id:'panel'}),getName:()=> 'Paired panel',getSettings:()=>({}),
    getSetting:()=>undefined,getCapabilityValue:()=>1};
  const homey={settings,drivers:{getDriver:()=>({getDevices:()=>[panel]})}};
  const app={homey,log(){},getMqttClient(){}};
  homey.app=app;
  const studio=app.studio=new Studio(app);
  const old=studio.seed();
  old.screens[0].elements[0].align=5;
  old.globalElements=[{type:'text',x:10,y:15,text:'Legacy label',allScreens:true}];
  old.modules[0].actions[0]='group|old';
  old.panels=[{id:'panel',name:'Old panel label',count:0,
    pages:[{id:'home',name:'Home',enabled:true,screen:'home',modules:[]}]}];
  values.set('studioState',structuredClone(old));
  return {homey,studio,old,panel,values,writes};
}

test('editor reads a legacy workspace without saving; migration commits it once and invalidates a stale save',async()=>{
  const {homey,studio,old,writes}=legacyWorkspace();
  const first=await Api.studioEditor({homey});
  assert.equal(first.state.panels[0].name,'Paired panel');
  assert.equal(first.state.screens[0].elements[0].align,5);
  assert.deepEqual(Designs.draft(homey.settings),old);
  assert.deepEqual(writes,[]);

  studio.designs.migrateDraft();
  const migrated=Designs.draft(homey.settings);
  assert.equal(migrated.screens[0].elements[0].align,1);
  assert.equal(migrated.globalElements[0].align,1);
  assert.equal(migrated.modules[0].actions[0],'none');
  assert.deepEqual(migrated.panels[0].pages,old.panels[0].pages);
  assert.notEqual(studio.sync.revision(),first.syncRevision);

  writes.length=0;
  studio.designs.migrateDraft();
  const opened=await Api.studioEditor({homey});
  assert.deepEqual(writes,[]);
  await assert.rejects(Api.studioSave({homey,body:{state:first.state,expectedRevision:first.syncRevision}}),{code:'CONFIGURATION_CONFLICT'});
  assert.deepEqual(writes,[]);

  opened.state.screens[0].name='Edited legacy overview';
  const saved=await Api.studioSave({homey,body:{state:opened.state,expectedRevision:opened.syncRevision}});
  writes.length=0;
  const reopened=await Api.studioEditor({homey});
  assert.equal(reopened.syncRevision,saved.syncRevision);
  assert.equal(reopened.state.screens[0].name,'Edited legacy overview');
  assert.deepEqual(writes,[]);
});

test('legacy import normalizes the draft and refuses to replace an edit saved during the firmware check',async()=>{
  const {homey,studio,old,panel,writes}=legacyWorkspace();
  studio.designs.migrateDraft();
  const first=await Api.studioEditor({homey});
  const incoming=structuredClone(old);
  incoming.panels[0].backupFirmware='0.3.263';
  incoming.screens[0].elements[0].src='https://invalid.example/obsolete';
  const backupBefore=structuredClone(incoming);
  let firmwareRead;
  panel.readPanelConfiguration=()=>new Promise(resolve=>{firmwareRead=resolve;});
  const before=Api.studioBackupImport({homey,body:{backup:incoming}});
  first.state.screens[0].name='Saved during import';
  await Api.studioSave({homey,body:{state:first.state,expectedRevision:first.syncRevision}});
  writes.length=0;
  firmwareRead({info:{firmware:'0.3.266'}});
  await assert.rejects(before,{code:'CONFIGURATION_CONFLICT'});
  assert.deepEqual(writes,[]);

  panel.readPanelConfiguration=async()=>({info:{firmware:'0.3.266'}});
  const imported=await Api.studioBackupImport({homey,body:{backup:incoming}});
  const reopened=await Api.studioEditor({homey});
  assert.equal(reopened.syncRevision,studio.sync.revision());
  assert.equal(reopened.syncRevision,imported.syncRevision);
  assert.equal(reopened.state.screens[0].elements[0].align,1);
  assert.equal(reopened.state.screens[0].elements[0].src,undefined);
  assert.equal(reopened.state.modules[0].actions[0],'none');
  assert.equal(homey.settings.get('studioBeforeImport').data.state.screens[0].name,'Saved during import');
  assert.deepEqual(incoming,backupBefore);
});

test('upgrade checkpoints the old draft, retries a failed write and leaves deployed pages unchanged',()=>{
  const {homey,studio,values,writes}=legacyWorkspace();
  const original=studio.seed();
  original.panels=[{id:'panel',name:'Panel',count:1,pages:['one','two'].map(id=>({
    id,name:id,enabled:true,modules:[original.modules[0].id],screen:original.screens[0].id,
  }))}];
  values.set('studioState',structuredClone(original));
  values.set('studioApplied',{panel:{state:structuredClone(original),active:true}});
  const save=studio.sync.writeDraft.bind(studio.sync);
  studio.sync.writeDraft=()=>{throw Error('Storage unavailable');};
  studio.designs.migrateDraft();
  assert.deepEqual(Designs.draft(homey.settings),original);
  assert.notEqual(values.get('studioIndependentPagesV1'),1);
  assert.deepEqual(studio.backup.export(true).data.state.panels[0].pages,original.panels[0].pages);
  studio.sync.writeDraft=save;
  studio.designs.migrateDraft();
  const migrated=Designs.draft(homey.settings);
  const [a,b]=migrated.panels[0].pages;
  assert.notEqual(a.screen,b.screen);
  assert.notEqual(a.modules[0],b.modules[0]);
  assert.deepEqual(Designs.get(homey.settings).panel.state,original);
  assert.equal(values.get('studioIndependentPagesV1'),1);
  const backup=studio.backup.export(true);
  assert.deepEqual(studio.backup.prepare(backup).state.panels[0].pages,original.panels[0].pages);
  writes.length=0;
  studio.designs.migrateDraft();
  assert.deepEqual(writes,[]);
  assert.deepEqual(studio.backup.export(true),backup);
});
