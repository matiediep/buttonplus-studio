'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Palette=require('../settings/color-palette');
test('bright palette extension preserves custom colors, names, existing IDs and the size limit',()=>{
 const original=[{id:'soft-blue',name:'Eigen blauw',color:'#123456'},{id:'bright-red',name:'Mijn rood',color:'#993333'},{id:'custom',name:'Hardgeel',color:'#ccbbaa'}];
 const state={palette:structuredClone(original),modules:[]};
 Palette.addBrightColors(state);Palette.validate(state);
 assert.deepEqual(state.palette.slice(0,3),original);
 assert.equal(state.palette.length,12);
 assert.equal(Palette.resolve(state,'bright-red'),'#993333');
 assert.equal(Palette.resolve(state,'bright-yellow'),'#FFFF00');
 assert.equal(state.palette.find(c=>c.id==='bright-yellow').name,'Hardgeel 2');
 const once=structuredClone(state);Palette.addBrightColors(state);assert.deepEqual(state,once);
 const full={palette:Array.from({length:100},(_,i)=>({id:'custom-'+i,name:'Kleur '+i,color:'#123456'}))};
 Palette.addBrightColors(full);assert.equal(full.palette.length,100);
});

test('medium colors extend an existing palette once without replacing user RGB values or IDs',()=>{
 const original=[
  {id:'soft-blue',name:'Mijn blauw',color:'#234A89'},
  {id:'medium-red',name:'Eigen rood',color:'#AA3344'},
  {id:'custom-pink',name:'Framboos',color:'#DF89B3'},
 ];
 const state={palette:structuredClone(original)};
 Palette.addMediumColors(state);
 assert.deepEqual(state.palette.slice(0,3),original);
 assert.equal(state.palette.length,12);
 assert.equal(Palette.resolve(state,'medium-red'),'#AA3344');
 assert.equal(state.palette.find(c=>c.id==='medium-pink').name,'Framboos 2');
 const once=structuredClone(state);
 Palette.addMediumColors(state);
 assert.deepEqual(state,once);
 Palette.validate(state);
});

test('the swatch families keep soft, medium and vivid shades in order and group custom hues',()=>{
 const palette=Palette.defaults().filter(color=>!color.id.startsWith('template-')).reverse();
 const first=palette[0];
 palette.push({id:'custom-blue',name:'Mijn kleur',color:'#174EAE'});
 palette.push({id:'custom-pink',name:'Ook van mij',color:'#E457AA'});
 const families=Palette.groups(palette);
 assert.equal(families.length,10);
 assert.deepEqual(families.find(group=>group.name==='Blauw').colors.map(c=>c.id),
  ['soft-blue','medium-blue','bright-blue','custom-blue']);
 assert.deepEqual(families.find(group=>group.name==='Roze').colors.map(c=>c.id),
  ['dusty-rose','medium-pink','bright-pink','custom-pink']);
 assert.equal(palette[0],first);
});

test('button screen highlight is opt-in and keeps its choice when the LED pulse is disabled',()=>{
 const state={palette:Palette.defaults(),modules:[{ledColors:[{pulse:true,pulseScreen:true},{}]}]};
 assert.equal(Palette.button(null,0).pulseScreen,false);Palette.validate(state);
 assert.equal(Palette.button(state.modules[0],0).pulseScreen,true);state.modules[0].ledColors[0].pulse=false;Palette.validate(state);assert.equal(Palette.button(state.modules[0],0).pulseScreen,true);
 state.modules[0].ledColors[0].pulseScreen='yes';assert.throws(()=>Palette.validate(state),/highlight/);
});

test('template colors extend existing palettes and legacy colors follow the matching swatch',()=>{
 const Pages=require('../settings/device-pages');
 const lamp={kind:'lamp',appearance:{on:'#FFD17B',card:'#112233'}};
 const state={palette:[
  {id:'my-gold',name:'My gold',color:'#FFD17B'},
  {id:'template-audio-card',name:'Audio cards',color:'#142A35'},
  {id:'template-audio',name:'My audio tone',color:'#AACCEE'},
 ],pageTemplates:[lamp]};
 assert.equal(Pages.templateStyle({kind:'media'},state).card,'#163B62');
 Palette.addTemplateColors(state);
 Palette.addTemplateColors(state);
 assert.equal(state.palette.filter(color=>color.color==='#FFD17B').length,1);
 assert.deepEqual(lamp.appearance,{onId:'my-gold',card:'#112233'});
 assert.equal(Pages.templateStyle(lamp,state).on,'#FFD17B');
 assert.equal(Pages.templateStyle(lamp,state).card,'#112233');
 assert.equal(Palette.resolve(state,'template-audio-card'),'#163B62');
 assert.equal(Pages.templateStyle({kind:'media'},state).cardOn,'#245A91');
 assert.equal(Pages.templateStyle({kind:'media'},state).accent,'#AACCEE');
 assert.equal(Pages.templateStyle({kind:'heat'},state).on,'#FFAB8A');
 state.palette.find(color=>color.id==='my-gold').color='#AABBCC';
 assert.equal(Pages.templateStyle(lamp,state).on,'#AABBCC');
 Palette.addTemplateColors(state);
 assert.equal(Pages.templateStyle({kind:'lamp'},state).on,'#AABBCC');
 assert.doesNotThrow(()=>Palette.groups(state.palette));
 assert.doesNotThrow(()=>Palette.validate(state));
 state.palette=state.palette.filter(color=>color.id!=='my-gold');
 assert.throws(()=>Palette.validate(state),/ontbrekende paletkleur/);
});
