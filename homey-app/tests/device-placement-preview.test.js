'use strict';

const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');

/** Exercise the form reader through the preview callback, then through its strict save path. */
for(const edition of ['homey-app','standalone-studio/vendor/studio']){
 const source=readFileSync(join(__dirname,'../..',edition,'settings/device-pages-ui.js'),'utf8');
 test(edition+' keeps the car preview on the canvas when selecting a vehicle',()=>{
  const css=readFileSync(join(__dirname,'../..',edition,'settings/studio.css'),'utf8');
  const preview=source.match(/data-template-car-preview/);
  assert(preview);
  const inline=css.match(/#compose-source-form :is\(([^)]+)\)\{display:none\}/);
  assert(inline?.[1].split(',').includes('['+preview[0]+']'));
 });
 const start=source.indexOf('const readPlacement=');
 const end=source.indexOf('const applyFields=',start);
 for(const kind of ['cover','lamp','media','heat','list']){
  test(edition+' '+kind+' keeps pending selections and groups while a new row is empty',()=>{
   const selectable=['a','b','c','d'].map(id=>({id,name:id}));
   const rows=selectable.map(({id})=>({
    device:{value:id},name:{value:''},
    querySelectorAll(){return [];},
    querySelector(key){
     if(key==='[name=heat-measured]')return {value:'temperature'};
     if(key==='[name=device]')return this.device;
     if(key==='[name=device-name]')return this.name;
     return null;
    },
   }));
   const members=[rows[0],rows[1]];
   const group={dataset:{deviceGroup:'g'},querySelector:()=>({value:'Samen'}),lastElementChild:{children:members}};
   const ui={selectable,groupRows:()=>[group],deviceRows:()=>rows,retainedDevices:new WeakMap(),
    usesCatalogue:true,plugs:false,hueRooms:false,heat:kind==='heat',cover:kind==='cover',model:{kind},
    DevicePages:{isLightRoom:()=>false},target:{},existing:{devices:[]},form:{elements:{namedItem:()=>({value:'Test'})}},
    watchPlacementPreview:(_,draw)=>{ui.draw=draw;},deviceHTML:(_,page)=>page};
   vm.runInNewContext(source.slice(start,end)+';this.save=readPlacement;',ui);
   const fourth=rows.pop();
   const before=JSON.stringify(ui.draw());
   fourth.device.value='';
   rows.push(fourth);
   assert.equal(JSON.stringify(ui.draw()),before);
   assert.throws(()=>ui.save(),/Kies een/);
   rows[2].name.value='Nieuw';
   members.unshift(fourth);
   assert.equal(ui.draw().devices[2].name,'Nieuw');
   assert.deepEqual([...ui.draw().deviceGroups[0].members],['a','b']);
   members.pop();
   assert.equal(ui.draw().deviceGroups.length,0);
   members.push(rows[1]);
   fourth.device.value='d';
   assert.equal(ui.draw().devices.length,4);
   assert.deepEqual([...ui.save().deviceGroups[0].members],['d','a','b']);
  });
 }
}
