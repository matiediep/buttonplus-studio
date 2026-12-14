'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const Custom=require('../settings/custom-icons');
const Icons=require('../settings/icon-library');
const {StudioIcons,encodeIcon,decodeIcons,entry}=require('../lib/StudioIcons');
const {compileDesign}=require('../lib/native/CompileDesign');
const {prepareDesign}=require('../lib/native/DesignDelta');

const svg=body=>`<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" viewBox="0 0 24 16" fill="#ffffff">${body}</svg>`;
const sample=svg('<g stroke="white" fill="none" transform="translate(1,2)"><path d="M1 0L12 12z"></path></g>');
const icon=entry('Mijn icoon',sample);

test('Tiny upload validation canonicalizes a scalable, tintable vector and rejects non-icon SVG content',()=>{
  const clean=Custom.validate(sample);
  assert.equal(Custom.validate(clean),clean);
  assert.match(clean,/width="96" height="96" viewBox="0 0 24 16"/);
  assert.match(clean,/<path d="M 1 0 L 12 12 z"\/>/);
  assert.match(clean,/stroke="#ffffff"/);
  for(const invalid of [
    sample.replace('version="1.2"','version="1.1"'),sample.replace('baseProfile="tiny"',''),
    svg('<image href="resource.png"/>'),svg('<script/>'),svg('<path d="M 1"/>'),
    svg('<path d="M 2 3 A 4 4 0 0 1 8 9"/>'),svg('<path d="M 2,,3 L 4 5"/>'),
svg('<path d="M 1 2" onload="alert(1)"/>'),
    svg('<g><circle r="3"/></g></g>'),svg('<path d="M 1 2" fill="url(#x)"/>'),
    svg('<path d="M 1 2">'.padEnd(4500,' ')),
  ])assert.throws(()=>Custom.validate(invalid));
});

test('recovering an icon uses WSS readback and clears busy after failure',async()=>{
  const calls=[], settings=new Map();
  let readFailure=false;
  const record=encodeIcon(icon);
  const length=Buffer.alloc(4);
  length.writeUInt32LE(record.length);
  const packet=Buffer.concat([length,record]);
  const device={nativeId:'aabbcc',ip:'192.168.0.1',firmwareVersion:'0.3.111',getData:()=>({id:'p'})};
  const studio={homey:{settings},device:()=>device,devices:()=>[device],app:{runtime:{native:{
    readIcons:async id=>{
      calls.push('read');
      assert.equal(id,device.nativeId);
      if(readFailure)throw new Error('WSS weg');
      return packet;
    },
  }}}};
  const manager=new StudioIcons(studio);
  try {
    assert.deepEqual(await manager.sync('p',{readOnly:true}),{icons:[icon]});
    assert.deepEqual(manager.list(),[]);
    assert.equal((await manager.sync('p')).added,1);
    assert.equal((await manager.sync('p')).added,0);
    assert.deepEqual(manager.list(),[icon]);
    assert.deepEqual(decodeIcons(packet),[icon]);
    const damaged=Buffer.from(packet);damaged[4]^=1;
    assert.throws(()=>decodeIcons(damaged),/ID/);
    readFailure=true;
    await assert.rejects(manager.sync('p'),/WSS weg/);
    assert.deepEqual(calls,['read','read','read','read']);
    assert.equal(studio.busy,false);
    settings.set('studioApplied',{p:{native:{customIconIds:[icon.id]}}});
    assert.throws(()=>manager.remove(icon.id),/nog in een opmaak/);
    settings.delete('studioApplied');
    assert.deepEqual(manager.remove(icon.id),{icons:[]});
    readFailure=false;
    await manager.recoverMissing({screens:[{elements:[{icon:icon.id}]}]});
    assert.deepEqual(manager.list(),[icon]);
  } finally {Icons.setCustom([]);}
});

test('one placed vector supports text, standalone, button and value-driven glyphs; replacing the design removes it',async()=>{
  const notUsed=entry('Niet geplaatst',svg('<circle cx="3" cy="3" r="2"/>'));
  Icons.setCustom([icon,notUsed]);
  try{
    const state={version:1,
      screens:[{id:'s',name:'Scherm',elements:[
        {type:'icon',icon:icon.id,x:0,y:0,width:20,iconColor:'#FF8000'},
        {type:'text',text:'Tekst',textIcon:icon.id,x:0,y:25,width:30},
        {type:'value',source:'d|temperature',x:0,y:50,width:25,nativeMedia:{fallback:{icon:icon.id,color:'#0080FF'},options:[{value:'1',icon:icon.id}]}},
      ]}],
      modules:[{id:'m',name:'Knop',left:'Links',right:'Rechts',icons:[icon.id,icon.id],actions:['none','none']}],
      panels:[{id:'p',name:'Paneel',count:1,pages:[{id:'page',name:'Pagina',screen:'s',modules:['m'],enabled:true}]}]};
    const hardware={info:{firmware:'0.3.111',connectors:[{id:0,type:2},{id:1,type:1}]}};
    const stateOnPanel=await compileDesign(state,'p',hardware);
    assert.deepEqual(stateOnPanel.customIconIds,[icon.id]);
    const token='12345678', before=prepareDesign(stateOnPanel.wire).sections;
    assert(Object.hasOwn(before,'0600e0'));
    assert(!Object.hasOwn(before,'0600e1'));
    assert.match(Icons.svg(icon.id,'#FF8000',48),/stroke="#FF8000"/);
    hardware.info.firmware='0.3.110';
    await assert.rejects(compileDesign(state,'p',hardware),/0\.3\.111/);
    hardware.info.firmware='0.3.111';
    state.screens[0].elements=[];
    state.modules[0].icons=[null,null];
    const replaced=await compileDesign(state,'p',hardware);
    assert.deepEqual(replaced.customIconIds,[]);
    const delta=prepareDesign(replaced.wire,{token,sections:before},token);
    assert(!Object.hasOwn(delta.sections,'0600e0'));
  } finally {Icons.setCustom([]);}
});

test('larger SVGs fit the new file, library and firmware boundaries',async()=>{
  const geometry=Array.from({length:120},(_,i)=>
    `<rect x="${i%12}" y="${Math.floor(i/12)}" width="0.6" height="0.6" rx="0.1" ry="0.1" fill-opacity="0.75"/>`).join('');
  const large=entry('Gedetailleerd icoon',svg(geometry));
  assert(Buffer.byteLength(large.svg)>Custom.LEGACY_MAX_BYTES);
  assert(Buffer.byteLength(large.svg)<=Custom.MAX_BYTES);
  const padding=Custom.MAX_BYTES-Buffer.byteLength(sample)-7;
  assert.equal(Custom.validate(sample+'<!--'+' '.repeat(padding)+'-->'),Custom.validate(sample));
  assert.throws(()=>Custom.validate(sample+'<!--'+' '.repeat(padding+1)+'-->'),/16 KiB/);
  const record=encodeIcon(large), length=Buffer.alloc(4);
  length.writeUInt32LE(record.length);
  assert.deepEqual(decodeIcons(Buffer.concat([length,record])),[large]);

  Icons.setCustom([large]);
  try {
    const state={version:1,
      screens:[{id:'s',name:'Scherm',elements:[{type:'icon',icon:large.id,x:0,y:0,width:50}]}],
      modules:[],panels:[{id:'p',name:'Paneel',count:0,pages:[{id:'page',name:'Pagina',screen:'s',modules:[],enabled:true}]}]};
    const hardware={info:{firmware:'0.3.111',connectors:[{id:0,type:2}]}};
    await assert.rejects(compileDesign(state,'p',hardware),/groter dan 4 KiB.*0\.3\.112/);
    hardware.info.firmware='0.3.112';
    assert.deepEqual((await compileDesign(state,'p',hardware)).customIconIds,[large.id]);
  } finally {Icons.setCustom([]);}

  const settings=new Map(), manager=new StudioIcons({homey:{settings}});
  const variants=Array.from({length:64},(_,i)=>entry(`Icoon ${i}`,svg(geometry.replace('x="0"',`x="${i/64}"`))));
  assert.throws(()=>manager.merge(variants),/samen maximaal 512 KiB/);
  assert.deepEqual(manager.list(),[]);
});
