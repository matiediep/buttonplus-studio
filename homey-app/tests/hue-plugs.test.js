'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {randomUUID}=require('node:crypto');

/** Create one switchable device without inventing a dimmer capability. */
function device(id,name,kind){
 return {id,name,class:kind,capabilities:[{id:'onoff',getable:true,setable:true,type:'boolean',value:false}]};
}
for(const root of ['..','../../standalone-studio/vendor/studio']){
 const Pages=require(root+'/settings/device-pages');
 const Starter=require(root+'/settings/starter-design');
 const Palette=require(root+'/settings/color-palette');
 const {validateState}=require(root+'/lib/StudioCompiler');
 const {compileDesign}=require(root+'/lib/native/CompileDesign');
 const initial={version:1,screens:[],modules:[],panels:[],palette:Palette.defaults()};
 const hue=()=>Pages.lightRoomId('hue-1122334455667788-'+randomUUID());
 const plugs=Array.from({length:7},(_,i)=>device(hue(),'Stekker '+i,'socket'));
 const lamp=device(hue(),'Lamp','light');
 const options={id:'abcdef',name:'Panel',slots:[1,3],firmware:'0.3.235',weather:[],
  clock:{langCode:'nl',timeZone:'Europe/Amsterdam'},t:key=>key};
 test(root+' only direct Desktop Hue generates a smart plug overview',()=>{
  const sockets=[device(randomUUID(),'Homey','socket'),device('ha-entity:switch.kitchen','HA','switch')];
  for(const catalog of [{homey:true,devices:sockets},{homey:false,nativeHomeAssistant:true,devices:sockets},
   {homey:true,devices:plugs},{homey:false,nativeHomeAssistant:true,devices:plugs},{homey:false,devices:[lamp,...sockets]}]){
   const state=Starter.create(initial,{...options,catalog});
   assert.ok(!state.pageTemplates.some(t=>t.deviceType==='socket'));
   assert.ok(!state.panels[0].pages.some(page=>page.id.startsWith('plugs-')));
  }
 });
 test(root+' Hue smart plugs reuse the direct lamp overview with no detail controls',async()=>{
  for(const slots of [[1],[1,3],[1,2,3],[1,2,3,4,5]]){
   const catalog={homey:false,devices:plugs};
   const state=validateState(Starter.create(initial,{...options,catalog,slots}));
   const panel=state.panels[0],page=panel.pages.find(p=>p.id==='plugs-abcdef');
   const template=Pages.resolve(state,page.templateId);
   assert.equal(template.kind,'lamp');
   assert.equal(template.deviceType,'socket');
   assert.equal(template.lampPress,'toggle');
   assert.equal(template.overview,'status');
   assert.equal(template.appearance.iconOn,'plug');
   assert.deepEqual(template.fields,[]);
   assert.equal(panel.pages.length,2);
   assert.equal(page.devices.length,7);
   for(const entry of page.devices){
    assert.deepEqual(entry.actions,['toggle|'+entry.status,null,null,null,null]);
    assert.equal(Pages.overviewShortcutAction(entry,Pages.overviewShortcuts.primary),'toggle|'+entry.status);
    assert.equal(Pages.overviewShortcutAction(entry,Pages.overviewShortcuts.lower),null);
    assert.equal(entry.color,undefined);
   }
   const hardware={info:{firmware:options.firmware,connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]}};
   const {wire,values}=await compileDesign(state,panel.id,hardware);
   assert.equal(new Set(values.filter(v=>v.source.startsWith('studio-light-room:hue-')).map(v=>v.source)).size,7);
   let direct=false;
   for(let i=1;i<wire.length;i+=7+wire.readUInt32LE(i+3)){
    if(wire[i]===15&&wire[i+1]===2)direct=(wire[i+10]&0x60)===0x60;
   }
   assert.ok(direct);
   const rebuilt=Starter.create(state,{...options,catalog,slots,rebuild:true});
   assert.equal(rebuilt.pageTemplates.filter(t=>t.deviceType==='socket').length,1);
  }
 });
}
