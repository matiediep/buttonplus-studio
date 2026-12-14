'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const BluOSFavorites=require('../lib/BluOSFavorites');

test('TuneIn reads saved stations and their artwork through the selected BluOS player',async()=>{
  const origin='http://192.0.2.42:11000';
  const folder='TuneIn:BrowseMenu/sample&url=presets';
  const requests=[];
  const request=async input=>{
    const url=new URL(input);
    assert.equal(url.origin,origin);
    requests.push(url);
    const key=url.searchParams.get('key');
    const body=key==='TuneIn:'?'<browse><item text="Favorites" browseKey="TuneIn:BrowseMenu/sample&amp;url=presets"/></browse>':
      key===folder?'<browse><category text="Program"><item text="Program" browseKey="TuneIn:p1"/></category>'+
        '<category text="Station"><item text="Radio &amp; News" playURL="/Play?url=tunein%3As1&amp;title=Radio" image="/art.png"/>'+
        '<item text="External URL" playURL="https://example.com/Play?url=test"/></category></browse>':
      url.pathname==='/Play'?'<status/>':'<error/>';
    return {ok:true,text:async()=>body};
  };
  const [item]=await BluOSFavorites.read(origin,request);
  assert.equal(item.name,'Radio & News');
  assert.equal(item.category,'stations');
  assert.equal(item.image,origin+'/art.png');
  assert.match(item.id,/^tunein:[a-f0-9]{64}$/);
  assert.equal(requests.length,2);
  await BluOSFavorites.play(origin,item.id,request);
  assert.equal(requests.at(-1).pathname,'/Play');
  assert.equal(requests.at(-1).searchParams.get('url'),'tunein:s1');
  await assert.rejects(BluOSFavorites.play(origin,'tunein:unknown',request),/niet meer beschikbaar/);
  assert.equal(requests.filter(url=>url.pathname==='/Play').length,1);
});

test('adding controller-provided media data keeps a placed design clean',()=>{
  const Studio=require('../lib/Studio');
  const state={screens:[],modules:[],pageTemplates:[{id:'audio',kind:'media',name:'Audio'}],panels:[{
    id:'a',count:1,pages:[{id:'p',modules:[],templateId:'audio',devices:[{name:'Radio',status:'device|speaker_playing'}]}],
  }]};
  const placed=structuredClone(state);
  const player=placed.panels[0].pages[0].devices[0];
  player.favorites=[{id:'tunein:station',name:'NPO Radio 2'}];
  player.groups=[{id:'other',name:'Kitchen'}];
  const signature=value=>Studio.prototype.designSignature(value,'a');
  assert.equal(signature(placed),signature(state));
  player.name='TV';
  assert.notEqual(signature(placed),signature(state));
});

test('BluOS reads saved playlists and typed albums, and keeps opaque preset types unknown',async()=>{
  const origin='http://192.0.2.42:11000';
  const albums='/Albums?service=Deezer&category=favorites';
  const documents=new Map([
    [null,'<browse><item browseKey="BluOS:"/><item browseKey="Deezer:"/></browse>'],
    ['BluOS:','<browse><item text="Saved Playlist" type="playlist" playURL="/Load?service=BluOS&amp;name=Saved"/></browse>'],
    ['Deezer:','<browse><item browseKey="/Albums?service=Deezer&amp;category=favorites"/><item text="Charts" browseKey="Deezer:charts"/></browse>'],
    [albums,'<browse><item text="Saved Album" type="album" playURL="/Add?service=Deezer&amp;albumid=42&amp;playnow=1"/><item text="Queue Only" type="album" playURL="/Add?albumid=43"/></browse>'],
  ]);
  const requests=[];
  const request=async input=>{
    const url=new URL(input);
    assert.equal(url.origin,origin);
    requests.push(url);
    const text=url.pathname==='/Browse'?documents.get(url.searchParams.get('key')):'<status/>';
    assert(text,'unexpected read or playback target '+url);
    return {ok:true,text:async()=>text};
  };
  const rows=await BluOSFavorites.readLibrary(origin,request);
  assert.deepEqual(rows.map(({name,category})=>[name,category]),[['Saved Playlist','playlists'],['Saved Album','albums']]);
  assert.equal(BluOSFavorites.categoryFor(null,'Spotify:preset:opaque/0'),undefined);
  assert.equal(BluOSFavorites.categoryFor(null,'/Load?albumid=42'),'albums');
  assert.equal(BluOSFavorites.categoryFor(null,'RadioParadise:/42:4/Serenity'),'stations');
  await BluOSFavorites.play(origin,rows[1].id,request);
  assert.equal(requests.at(-1).pathname,'/Add');
  assert.equal(requests.at(-1).searchParams.get('albumid'),'42');
});
