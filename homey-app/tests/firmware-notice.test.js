'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const {createContext, runInContext} = require('node:vm');
const {join} = require('node:path');

const copies = ['../settings','../../standalone-studio/vendor/studio/settings'];
const panels = [
  {id:'old',name:'<Oud>',firmware:'0.3.338',available:true},
  {id:'current',name:'Actueel paneel',firmware:'0.3.345',available:true},
  {id:'offline',name:'Offline paneel',firmware:'0.3.341',available:false},
  {id:'other',name:'Tweede oud paneel',firmware:'0.3.338',available:true},
  {id:'demo',name:'Voorbeeld',firmware:'0.3.101',available:true,demo:true},
];

/** Run the shared firmware view with controlled time, storage and controller responses. */
function noticeHarness(path, storage = new Map(), services = {}) {
  const requests = [], dialogs = [], listeners = {}, installed = [];
  const skip = {checked:false,closest(){return {remove(){skip.removed=true;}};},addEventListener(event,listener){listeners[event]=listener;}};
  const install = {addEventListener(event,listener){listeners[event]=listener;}};
  const close = {}, dismissButton = {}, banner = {dataset:{}};
  let now = 0;
  const host = {open:false,results:[],
    querySelector(selector){return selector === '[data-firmware-notice-dismiss]' ? dismissButton : selector.endsWith('skip]') ? skip : install;},
    querySelectorAll(selector){return selector.includes('close') ? [close,dismissButton] : selector.includes('version') ? host.versions : host.results;},
    addEventListener(event,listener){listeners[event]=listener;},
    removeEventListener(event){delete listeners[event];},
  };
  const context = createContext({
    Date:{now:()=>now}, location:{origin:'https://studio.example'}, view:'panels', tab:'screens',
    homeyReady:true, homeyBridge:undefined, studioVisible:()=>true, studioPoll(){},
    configuration:{panels},sharedPanelIndex:[{id:'btn_current'},{id:'remote',name:'Extern paneel'}],
    studioT:(text,tokens)=>text.replace('⟦0⟧',tokens?.[0] ?? ''),
    esc:value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;'),
    document:{querySelector:()=>host.open ? host : null,getElementById:id=>id==='studio-update-banner'?banner:host,addEventListener(event,listener){listeners.documentClick=listener;}},
    modal(title,subtitle,body,footer){
      dialogs.push({title,body,footer}); host.open=true; skip.checked=false;
      host.versions=Array.from(body.matchAll(/data-firmware-notice-version>([^<]*)/g),match=>({textContent:match[1]}));
      host.results=Array.from(body.matchAll(/data-firmware-notice-result/g),()=>({}));
    },
    localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
    api:async (method,route,body)=>{
      requests.push({method,route,body});
      return services.api?.(method,route,body) ?? {bundled:'0.3.342'};
    },
    installBundledFirmware:async (id,report,files,version)=>{
      installed.push([id,version]);
      if(id==='old')throw new Error('proeffout');
      return {installed:true,message:'bevestigd'};
    }, refreshPanelMetadata:async()=>{}, ...services.globals,
  });
  const run = script => runInContext(script,context);
  run(readFileSync(join(__dirname,path,'firmware-notice-ui.js'),'utf8'));
  return {run,requests,dialogs,host,banner,dismissButton,installed,listeners,skip,advance:ms=>{now+=ms;},
    dismiss(){host.open=false;listeners.close();}};
}

for (const path of copies) {
  test(`${path} firmware notification reads once at launch and compares locally on navigation`,async()=>{
    const test = noticeHarness(path);
    await test.run('restoreSkippedFirmware()');
    test.run('refreshFirmwareNoticeCatalogue()');
    await test.run('firmwareNoticeCheck');
    assert.equal(test.requests.length,1);
    assert.equal(test.dialogs.length,1);
    const {body} = test.dialogs[0];
    assert.match(body,/&lt;Oud&gt;.*\s+.*0\.3\.338.*0\.3\.342/);
    assert.match(body,/Actueel paneel.*\s+.*0\.3\.345.*Paneel is bijgewerkt/);
    assert.match(body,/Paneel niet bereikbaar/);
    assert.match(body,/Extern paneel/);
    assert.doesNotMatch(body,/Voorbeeld/);
    test.dismiss();
    test.run('showFirmwareNotice()');
    assert.equal(test.dialogs.length,1);
    test.run("view='library'; showFirmwareNotice(); refreshFirmwareNoticeCatalogue()");
    assert.equal(test.dialogs.length,2);
    assert.equal(test.requests.length,1);
    test.advance(24*60*60*1000);
    test.run('refreshFirmwareNoticeCatalogue()');
    await test.run('firmwareNoticeCheck');
    assert.equal(test.requests.length,2);
  });

  test(`${path} exact skip persists and a newer version is offered`,async()=>{
    const storage = new Map();
    const first = noticeHarness(path,storage);
    first.run('refreshFirmwareNoticeCatalogue()');
    await first.run('firmwareNoticeCheck');
    first.skip.checked=true;
    first.dismiss();
    const next = noticeHarness(path,storage);
    await next.run('restoreSkippedFirmware()');
    next.run('refreshFirmwareNoticeCatalogue()');
    await next.run('firmwareNoticeCheck');
    assert.equal(next.dialogs.length,0);
    next.run('adoptFirmwareNoticeCatalogue({bundled:"0.3.342",latest:"0.3.343",assetId:37})');
    assert.equal(next.dialogs.length,1);
    assert.match(next.dialogs[0].body,/0\.3\.343/);
  });

  test(`${path} batch skips current and offline panels and continues after one failure`,async()=>{
    const storage = new Map();
    const test = noticeHarness(path,storage);
    test.run('refreshFirmwareNoticeCatalogue()');
    await test.run('firmwareNoticeCheck');
    assert.deepEqual(test.installed,[]);
    assert.match(test.dialogs[0].footer,/data-firmware-notice-dismiss>Later<\/button>/);
    const updating = test.listeners.click();
    assert.equal(test.dismissButton.disabled,true);
    await updating;
    assert.equal(test.dismissButton.disabled,false);
    assert.equal(test.dismissButton.textContent,'Sluiten');
    assert.deepEqual(test.installed,[['old','0.3.342'],['other','0.3.342']]);
    assert.equal(test.host.results[0].textContent,'proeffout');
    assert.equal(test.host.results[3].textContent,'bevestigd');
    assert.match(test.host.versions[0].textContent,/0\.3\.338 · Update naar/);
    assert.equal(test.host.versions[3].textContent,' · 0.3.342 · Paneel is bijgewerkt');
    assert.equal(test.skip.disabled,false);
    test.skip.checked=true;
    test.dismiss();
    const skipped = JSON.parse(storage.get('buttonplus.studio.skipped-firmware'));
    assert.deepEqual(skipped.map(([key])=>JSON.parse(key)[1]),['old','offline']);
  });

  test(`${path} WK shows confirmed firmware and Close before metadata returns`,async()=>{
    const test = noticeHarness(path,new Map(),{
      api:()=>({bundled:'0.3.379'}),
      globals:{
        configuration:{panels:[{id:'wk',name:'WK',available:true,firmware:'0.3.363'}]},
        refreshPanelMetadata:async()=>{
          assert.equal(test.host.versions[0].textContent,' · 0.3.379 · Paneel is bijgewerkt');
          assert.equal(test.dismissButton.textContent,'Sluiten');
          assert.equal(test.dismissButton.disabled,false);
          assert.equal(test.skip.removed,true);
        },
      },
    });
    test.run('refreshFirmwareNoticeCatalogue()');
    await test.run('firmwareNoticeCheck');
    assert.equal(test.host.versions[0].textContent,' · 0.3.363 · Update naar 0.3.379 beschikbaar');
    await test.listeners.click();
    assert.deepEqual(test.installed,[['wk','0.3.379']]);
  });

  test(`${path} backup required keeps the update pending`,async()=>{
    const test = noticeHarness(path,new Map(),{globals:{installBundledFirmware:async()=>({requiresBackup:true})}});
    test.run('refreshFirmwareNoticeCatalogue()');
    await test.run('firmwareNoticeCheck');
    await test.listeners.click();
    assert.match(test.host.results[0].textContent,/back-up/);
    assert.match(test.host.versions[0].textContent,/0\.3\.338 · Update naar/);
    assert.equal(test.skip.disabled,false);
  });

  test(`${path} firmware banner uses the shared settings navigation on phones and desktop`,()=>{
    const harness=noticeHarness(path);
    harness.run("let view='panels',infoGuide='quick-start',section; function selectSettingsSection(id){section=id;}");
    harness.listeners.documentClick({target:{closest:selector=>selector==='[data-studio-update-firmware]'}});
    assert.equal(harness.run("[view,infoGuide,section].join('/')"),'configuration//firmware');
  });

  test(`${path} update banner persists across views and after skipping, then clears when current`,async()=>{
    const harness = noticeHarness(path,new Map(),{globals:{controllerUpdateRows:()=>[{text:'Controller update'}]}});
    harness.run('refreshFirmwareNoticeCatalogue()');
    await harness.run('firmwareNoticeCheck');
    assert.match(harness.banner.innerHTML,/3 panelen/);
    assert.match(harness.banner.innerHTML,/Controller update/);
    harness.skip.checked=true;
    harness.dismiss();
    harness.run("view='library'; renderStudioUpdateBanner(); showFirmwareNotice()");
    assert.equal(harness.dialogs.length,1);
    assert.match(harness.banner.innerHTML,/3 panelen/);
    harness.run("configuration.panels=[]; renderStudioUpdateBanner()");
    assert.doesNotMatch(harness.banner.innerHTML,/Nieuwe firmware/);
    harness.run('controllerUpdateRows=()=>[]; renderStudioUpdateBanner()');
    assert.equal(harness.banner.hidden,true);
    assert.equal(harness.requests.length,1);
  });

  test(`${path} GitHub updates are sent to the existing signed package route`,async()=>{
    const status = {status:'succeeded',result:{firmware:'0.3.343'}};
    const test = noticeHarness(path,new Map(),{
      api:(method,route,body)=>method==='GET' ? status : body.action==='install'
        ? {operationId:'test-operation'} : {bundled:'0.3.342',latest:'0.3.343',assetId:37},
      globals:{waitForFirmwareUpdate:async result=>result.result.firmware},
    });
    test.run('refreshFirmwareNoticeCatalogue()');
    await test.run('firmwareNoticeCheck');
    assert.match(test.dialogs[0].footer,/data-firmware-notice-dismiss>Later<\/button>/);
    const updating = test.listeners.click();
    assert.equal(test.dismissButton.disabled,true);
    await updating;
    assert.equal(test.dismissButton.disabled,false);
    assert.equal(test.dismissButton.textContent,'Sluiten');
    assert.equal(test.host.versions[0].textContent,' · 0.3.343 · Paneel is bijgewerkt');
    assert.equal(test.requests.length,5);
    assert.equal(test.requests[1].body.assetId,37);
    assert.equal(test.requests[3].body.panelId,'other');
    assert.match(test.requests[4].route,/\/studio\/firmware\/status\/test-operation$/);
  });
}
