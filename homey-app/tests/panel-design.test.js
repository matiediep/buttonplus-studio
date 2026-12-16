'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');
for(const edition of editions){
 const file=name=>resolve(__dirname,edition,name+'.js');
 const DevicePages=require(file('device-pages'));
 const DisplayModel=require(file('display-model'));
 const source=readFileSync(file('page-map-ui'),'utf8');
 /** Load the editor with a real panel model and no connected hardware. */
 function fixture(){
  const pg={id:'a',name:'Thuis',enabled:true,modules:['m',null]};
  const p={id:'p',count:2,barSlots:[1,3],pages:[pg,{...pg,id:'b',name:'Zolder',modules:[]}]};
  const state={panels:[p],screens:[],modules:[{id:'m',name:'Keuken'}],pageTemplates:[]};
  const sample={};
  const ui=vm.createContext({DevicePages,DisplayModel,structuredClone,state,studioT:key=>key,view:'config',editor:null,api(){},
   screen:()=>null,moduleBy:id=>state.modules.find(x=>x.id===id),panel:()=>p,page:()=>pg,
   document:{addEventListener(){}},render(){},mark(){},selectPage(){},$:s=>s==='[data-compose-sample]'?sample:null,
   deviceHTML:panel=>String(panel.count),esc:String,actionOption:id=>id,studioError:String,toast:assert.fail});
  vm.runInContext(readFileSync(file('device-pages-ui'),'utf8'),ui);
  vm.runInContext(readFileSync(file('panel-workspace-ui'),'utf8'),ui);
  vm.runInContext(source,ui);
  return {ui,p,pg,sample};
 }
 test(edition+' provides the same navigation on the panel and inside its editors',()=>{
  const {ui,p,pg}=fixture();
  vm.runInContext("sharedPanelIndex=[{id:'btn_p',name:'Duplicate'},{id:'r',name:'Remote'}]",ui);
  assert.deepEqual(Array.from(ui.designPanelChoices(),item=>item.id),['p','r']);
  for(const inside of [false,true]){
   const html=ui.panelDesignToolbar(p,pg,inside);
   for(const text of ['Paneel ontwerpen','Bewerken','Live testen','data-compose-panel','data-compose-page','Pagina beheren'])
    assert.ok(html.includes(text),text);
   if(inside)assert.match(html,/← Terug/);
  }
 });
 test(edition+' returns to the same page or follows the explicit editor destination',async()=>{
  const {ui,pg}=fixture();
  ui.closeModal=()=>{ui.editor=null;};
  ui.editor={placement:{}};
  await ui.panelDesignAction({},'back');
  assert.equal(ui.editor,null);
  assert.equal(ui.page(),pg);
  ui.editor={placement:{}};
  let selected;
  ui.selectPage=id=>{selected=id;};
  ui.panelDesignChange({value:'b',hasAttribute:k=>k==='data-compose-page'});
  assert.equal(selected,'b');
  ui.editor={placement:{}};
  await ui.panelDesignAction({},'live');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'live');
 });
 test(edition+' keeps an unsaved draft pending and rejects unknown panels',async()=>{
  const {ui}=fixture();
  ui.editor={placement:{}};
  ui.closeModal=()=>{};
  await ui.panelDesignAction({},'live');
  assert.equal(vm.runInContext('panelDesign.mode',ui),'edit');
  assert.ok(ui.editor);
  ui.openLocalDesignPanel=assert.fail;
  await ui.switchDesignPanel('unknown');
 });
 test(edition+' switches between allowed local panels using the card route',async()=>{
  const {ui}=fixture();
  ui.state.panels.push({id:'second'});
  let selected;
  ui.openLocalDesignPanel=id=>{selected=id;};
  await ui.switchDesignPanel('second');
  assert.equal(selected,'second');
 });
 test(edition+' keeps left and right physical key numbers with one to five bars and gaps',()=>{
  const {ui,p,pg}=fixture();
  assert.equal(ui.panelPart(p,pg,5).button,8);
  for(let n=1;n<=5;n++){
   DisplayModel.syncPanelBars(p,Array.from({length:n},(_,i)=>i+1));
   for(let i=0;i<2*n+2;i++){
    const part=ui.panelPart(p,pg,i);
    assert.equal(part.button,i+1);
    assert.equal(part.slot,Math.floor(i/2)-1);
    assert.equal(part.side,i%2);
   }
  }
 });
 test(edition+' switching modes preserves the draft and changing the physical preview does not edit the panel',()=>{
  const {ui,p,sample}=fixture();
  const original=structuredClone(p);
  for(const mode of ['edit','live','add','settings'])ui.showPanelDesign(mode);
  ui.panelDesignChange({value:'5',hasAttribute:name=>name==='data-compose-bars'});
  assert.equal(sample.innerHTML,'5');
  assert.deepEqual(p,original);
 });
 test(edition+' parks and restores hidden bar designs on a demo panel',()=>{
  const {ui,p}=fixture();
  p.demo=true;
  const bars=value=>ui.panelDesignChange({value,hasAttribute:name=>name==='data-compose-bars'});
  bars('3');
  p.pages[0].modules[2]='m';
  bars('1');
  assert.equal(p.count,1);
  assert.equal(p.pages[0].parkedModules[3],'m');
  bars('3');
  assert.equal(p.pages[0].modules[2],'m');
 });
 test(edition+' checks the selected page and component before attaching a draft',()=>{
  const {ui,p,pg}=fixture();
  const placement={panel:p.id,page:pg.id,slot:0,previous:'m'};
  const newPage=ui.withPanelPart(pg,0,'copy');
  assert.equal(pg.modules[0],'m');
  assert.equal(newPage.modules[0],'copy');
  assert.equal(ui.placementCurrent(placement),true);
  assert.equal(ui.placementCurrent({...placement,page:'b'}),false);
  assert.equal(ui.placementCurrent({...placement,slot:2}),false);
  ui.attachPanelPart(placement,'copy');
  assert.equal(ui.placementCurrent(placement),false);
  assert.equal(p.dirty,true);
 });
 test(edition+' edits a single link with the existing map gestures and leaves the other side alone',()=>{
  const {ui,pg}=fixture();
  ui.showPanelDesign('edit',5);
  const input=(key,value)=>ui.panelDesignChange({value,hasAttribute:name=>name==='data-compose-'+key});
  input('link','b');
  assert.equal(pg.navigation[8].page,'b');
  assert.equal(pg.navigation[7],undefined);
  input('gesture','double');
  assert.equal(pg.navigation[8].gesture,'double');
  ui.updatePageMapWire(null);
  assert.equal(pg.navigation,undefined);
 });
}
