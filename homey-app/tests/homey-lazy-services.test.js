'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

test('startup skips optional Homey services and defers translated months until needed',async t=>{
 const original=Intl.DateTimeFormat;
 let count=0;
 t.mock.method(Intl,'DateTimeFormat',function(...args){count++;return new original(...args);});
 require('../lib/StudioRuntime');
 for(const name of ['StudioEnergyPrices','StudioHomeyEnergy','HomeyDefaultWeather'])
  assert.equal(require.cache[require.resolve('../lib/'+name)],undefined);
 const waste=require('../lib/StudioWaste');
 const today='2026-12-11';
 assert.equal(waste.dateValue('Morgen',today),'2026-12-12');
 assert.equal(waste.dateValue('14/12',today),'2026-12-14');
 assert.equal(count,0);
 for(const date of ['December 16','16 déc.','16 december'])
  assert.equal(waste.dateValue(date,today),'2026-12-16');
 assert.equal(count,6);
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-03-29T00:00:00Z')});
 const device={driverId:'homey:app:com.trashchecker:address',capabilitiesObj:{trash_collection_gft:{value:'Morgen'}}};
 const read=()=>waste.read({devices:{getDevice:async()=>device}},'studio-waste-homey:device',{timeZone:'Europe/Amsterdam',langCode:'nl'});
 const first=await read();
 assert.equal(first.expires,Date.parse('2026-03-29T22:00:00Z')/1000);
 assert.equal(count,8);
 assert.deepEqual(await read(),first);
 assert.equal(count,8);
});

test('registering artwork does not load image tools or XML readers in either edition',()=>{
 for(const root of ['../lib','../../standalone-studio/vendor/studio/lib']){
  const {createRequire}=require('node:module');
  const load=createRequire(require.resolve(root+'/MediaArtwork'));
  load('./MediaArtwork');
  if(root==='../lib')load('./BluOSFavorites');
  for(const name of ['image-size','./native/SvgRasterizer','@rgrove/parse-xml'])
   assert.equal(require.cache[load.resolve(name)],undefined);
 }
});
