'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const HomeyConnection=require('../src/homey-connection.cjs');

/** Run the Desktop poll and presence adapter with the real card delivery rule. */
function overview(){
 const source=name=>fs.readFileSync(require.resolve('../vendor/studio/settings/'+name+'.js'),'utf8');
 const config=source('configuration'),desktop=source('desktop-homey-ui');
 const context=vm.createContext({
  configuration:{homeyConnection:{connected:true},panels:[{id:'a',available:true,needsDeploy:false},{id:'b',available:true}]},
  homeyReady:true,studioVisible:()=>true,studioOpening:false,homeySetupBusy:false,
  isHomeyController:()=>!!context.configuration.homeyConnection,view:'panels',publishingPanelId:null,
  studioT:value=>value,controllerRevision:1,controllerConnections:{homey:{details:()=>({...context.configuration.homeyConnection})}},
  refreshControllerValues:async()=>{},updateControllerConnection(){},renders:0,render(){context.renders++;},
  homeySetupConflict:false,studioPoll(callback){context.poll=callback;}
 });
 vm.runInContext(config.match(/function panelPresence.*\n/)[0]+config.match(/function panelDelivery\(p\)\{[^]*?\n\}/)[0]+
  '\n'+desktop.slice(desktop.indexOf('const homeyPanelPresence=')),context);
 return context;
}

test('open cards lose stale availability, then recover only confirmed panels',async()=>{
 const ui=overview();
 ui.api=async()=>{throw Error('timeout');};
 await ui.poll();
 assert.equal(ui.panelDelivery({id:'a'}).label,'Paneel niet bereikbaar');
 assert.equal(ui.panelPresence('b').available,false);
 assert.equal(ui.renders,1);
 await ui.poll();
 assert.equal(ui.renders,1);
 ui.api=async(_,path)=>path==='/studio/status'?{syncRevision:1}:{panels:[{id:'a',available:true,needsDeploy:false},{id:'b',available:false}]};
 await ui.poll();
 assert.equal(ui.panelDelivery({id:'a'}).label,'Paneel is bijgewerkt');
 assert.equal(ui.panelPresence('b').available,false);
 assert.equal(ui.renders,2);
});

test('Homey timeouts have a readable message and keep the cached editor intact',async()=>{
 const panels=[{id:'a',available:true}];
 const homey=new HomeyConnection({data:{homeyConnection:{token:'test'},homeySnapshot:{configuration:{panels}}}});
 homey.request=async()=>{throw Object.assign(new Error('The operation was aborted.'),{name:'AbortError',type:'request-timeout'});};
 await assert.rejects(homey.dispatch('GET','/studio/configuration'),/Homey reageert niet/);
 const cached=await homey.dispatch('GET','/studio/editor');
 assert.equal(cached.configuration.homeyConnection.connected,false);
 const ui=overview();
 ui.configuration=cached.configuration;
 assert.equal(ui.panelPresence('a').available,false);
 assert.equal(panels[0].available,true);
 delete ui.configuration.homeyConnection;
 assert.equal(ui.panelPresence('a').available,true);
});

test('a late response cannot change a newly opened workspace',async()=>{
 const ui=overview();
 ui.configuration.homeyConnection.connected=false;
 const replacement={panels:[{id:'local',available:true}]};
 ui.api=async(_,path)=>{
  if(path==='/studio/status')return {syncRevision:1};
  ui.configuration=replacement;
  return {panels:[]};
 };
 await ui.poll();
 assert.equal(ui.panelPresence('local').available,true);
 assert.equal(ui.renders,0);
});

test('Desktop picks up a new Homey panel automatically after closing the USB wizard',async()=>{
 const ui=overview();
 const modal={open:true},calls=[];
 Object.assign(ui,{editor:null,designRevision:0,lastSavedRevision:0,$:()=>modal,panelId:'',IconLibrary:{setCustom(){}}});
 const script=fs.readFileSync(require.resolve('../vendor/studio/settings/desktop-homey-ui.js'),'utf8');
 vm.runInContext(script.match(/function adoptHomey\([^]*?\n\}/)[0],ui);
 ui.api=async(_,route)=>{
  calls.push(route);
  if(route==='/studio/status')return {syncRevision:2};
  return {syncRevision:2,state:{panels:[{id:'new',pages:[{id:'home'}]}]},
   configuration:{homeyConnection:{connected:true},panels:[{id:'new'}]}};
 };
 await ui.poll();
 assert.equal(ui.renders,0);
 modal.open=false;
 await ui.poll();
 assert.deepEqual(calls,['/studio/status','/studio/status','/desktop/homey/reload']);
 assert.equal(ui.renders,1);
 assert.equal(ui.panelId,'new');
 assert.equal(ui.configuration.panels[0].id,'new');
});

test('a Homey deletion syncs despite its own instructions, without losing other open edits',async()=>{
 const ui=overview(),removal={dataset:{homeyRemoval:'a'}};
 const dialog={open:true,querySelector:()=>removal,contains:element=>element===removal,close(){this.open=false;}};
 Object.assign(ui,{editor:null,designRevision:1,lastSavedRevision:0,$:()=>dialog,panelId:'a',IconLibrary:{setCustom(){}}});
 const script=fs.readFileSync(require.resolve('../vendor/studio/settings/desktop-homey-ui.js'),'utf8');
 vm.runInContext(script.match(/function adoptHomey\([^]*?\n\}/)[0],ui);
 ui.api=async(_,route)=>route==='/studio/status'?{syncRevision:2}:
  {syncRevision:2,state:{panels:[]},configuration:{homeyConnection:{connected:true},panels:[]}};
 await ui.poll();
 assert.equal(dialog.open,true);
 assert.equal(ui.renders,0);
 ui.lastSavedRevision=1;
 await ui.poll();
 assert.equal(dialog.open,false);
 assert.equal(ui.renders,1);
 assert.equal(ui.panelId,'');
 assert.equal(ui.configuration.panels.length,0);
});
