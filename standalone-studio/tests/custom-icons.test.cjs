'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Runtime}=require('../src/runtime.cjs');
const svg='<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" viewBox="0 0 96 96"><rect width="48" height="96" fill="red"/><rect x="48" width="48" height="96" fill="blue"/></svg>';
function fixture(t){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bp-colour-desktop-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));return new Runtime(directory);}
test('standalone imports colour, prevents deletion of used/placed icons and persists the library',async t=>{
 const r=fixture(t),result=await r.dispatch('POST','/studio/icons/upload',{name:'Colours',svg});assert.equal(result.added,1);const icon=result.icons[0];assert.match(icon.svg,/#ff0000/);assert.match(icon.svg,/#0000ff/);
 assert.equal((await r.dispatch('POST','/studio/icons/upload',{name:'Same',svg})).added,0);assert.equal(new Runtime(r.directory).bootstrap().customIcons[0].id,icon.id);
 const state=r.bootstrap().state;state.screens[0].elements[0].icon=icon.id;r.save(state);
 await assert.rejects(r.dispatch('POST','/studio/icons/remove',{id:icon.id}),/nog in een opmaak/);
 r.data.nativeApplied={p:{state:structuredClone(state)}};state.screens[0].elements[0].icon='home';r.save(state);
 await assert.rejects(r.dispatch('POST','/studio/icons/remove',{id:icon.id}),/nog in een opmaak/);
 delete r.data.nativeApplied.p;assert.equal((await r.dispatch('POST','/studio/icons/remove',{id:icon.id})).icons.length,0);
});
test('colour and outlined text survive standalone backup parsing on another fresh library',async t=>{
 const r=fixture(t);const result=await r.dispatch('POST','/studio/icons/upload',{name:'Text',svg:svg.replace('<rect width="48" height="96" fill="red"/>','<text x="5" y="30" font-size="20" fill="red">Hi</text>')});
 const state=r.bootstrap().state;state.screens[0].elements[0].icon=result.icons[0].id;r.save(state);
 const backup=r.exportBackup(),other=fixture(t),parsed=other.parseBackup(backup);
 assert.equal(parsed.customIcons[0].id,result.icons[0].id);assert(!/<text/.test(parsed.customIcons[0].svg));assert.equal(parsed.state.screens[0].elements[0].icon,result.icons[0].id);
 assert.equal(other.bootstrap().customIcons.length,0); // Preview has no side effects.
 const imported=await other.dispatch('POST','/studio/backup/import',{backup});
 assert.equal(imported.customIcons[0].id,result.icons[0].id);
 assert.equal(imported.state.screens[0].elements[0].icon,result.icons[0].id);
 assert.equal(imported.state.panels.length,0);
});
