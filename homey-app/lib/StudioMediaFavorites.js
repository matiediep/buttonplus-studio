'use strict';

const BluOS=require('./BluOSVolume');
const Sonos=require('./StudioSonos');
const BluOSFavorites=require('./BluOSFavorites');
const {mediaFavoriteName}=require('../settings/device-pages');

const {isSonos}=Sonos;
const FavoriteLimit=128;

async function read(api,device,options) {
  if(BluOS.isPlayer(device))return readBluOS(device,BluOSFavorites.read(BluOS.playerOrigin(device)));
  return isSonos(device)?Sonos.favorites(api,device,options):[];
}

async function play(api,settings,device,id) {
  if(isSonos(device))return Sonos.play(api,settings,device,id);
  if(BluOS.isPlayer(device)){
    if(id.startsWith('tunein:')||id.startsWith('bluos:'))return BluOSFavorites.play(BluOS.playerOrigin(device),id);
    if((await BluOS.listPresets(device)).some(option=>option.id===id))return BluOS.playPreset(device,id);
  }
  throw new Error('Deze favoriet is niet meer beschikbaar.');
}

/** Plays a stored group favorite on the coordinator, retaining its original provider identity. */
async function playGroup(api,settings,device,master,id) {
  if(!BluOS.isPlayer(device)||device.id===master.id)return play(api,settings,master,id);
  const from=BluOS.playerOrigin(device),target=BluOS.playerOrigin(master);
  if(id.startsWith('tunein:')||id.startsWith('bluos:')){
    const favorites=await (id.startsWith('tunein:')?BluOSFavorites.read(from):BluOSFavorites.readLibrary(from));
    return BluOSFavorites.playPath(target,favorites.find(item=>item.id===id)?.playPath);
  }
  const presets=await BluOS.listPresets(device);
  const preset=presets.find(item=>item.id===id);
  if(!preset)throw new Error('Deze favoriet is niet meer beschikbaar.');
  const presetsOnMaster=await BluOS.listPresets(master);
  const same=presetsOnMaster.find(item=>item.source&&item.source===preset.source)||
    presetsOnMaster.find(item=>mediaFavoriteName(item.name)===mediaFavoriteName(preset.name));
  if(same)return BluOS.playPreset(master,same.id);
  return BluOSFavorites.playPath(target,preset.source);
}

async function readBluOS(device,shared) {
  const origin=BluOS.playerOrigin(device);
  const [favorites,presets,library]=await Promise.allSettled([
    shared,BluOS.listPresets(device),BluOSFavorites.readLibrary(origin),
  ]);
  if(favorites.status==='rejected'&&presets.status==='rejected'&&!library.value?.length)throw favorites.reason;
  const rows=[...(favorites.value||[]),...(library.value||[])];
  const types=new Map(rows.map(item=>[item.playPath,item.category]));
  const presetsWithTypes=(presets.value||[]).map(({id,name,image,type,source})=>({
    id,name,image,category:types.get(source)||BluOSFavorites.categoryFor(type,source),
  }));
  const items=new Map();
  for(const {id,name,image,category} of [...(favorites.value||[]),...presetsWithTypes,...(library.value||[])]){
    if(!items.has(id))items.set(id,{id,name,image,...(category?{category}:{})});
  }
  return {items:[...items.values()]};
}

async function byDevice(api,devices,options,inventory=devices) {
  const eligible=devices.filter(device=>BluOS.isPlayer(device)||isSonos(device));
  const bluos=eligible.filter(BluOS.isPlayer);
  const shared=(async()=>{
    let empty=false;
    for(const device of bluos){
      try{
        const rows=await BluOSFavorites.read(BluOS.playerOrigin(device));
        if(rows.length)return rows;
        empty=true;
      }catch{/* Another BluOS player may provide the same favorites. */}
    }
    if(empty||!bluos.length)return [];
    throw new Error('De gedeelde TuneIn-favorieten zijn niet beschikbaar.');
  })();
  const results=await Promise.allSettled(eligible.map(device=>BluOS.isPlayer(device)?readBluOS(device,shared):read(api,device,{...options,includeCategories:true,devices:inventory})));
  return Object.fromEntries(results.map((result,index)=>{
    const rows=result.status==='fulfilled'?result.value:null;
    return [eligible[index].id,rows?.items?{items:rows.items.slice(0,FavoriteLimit)}:rows?.slice(0,FavoriteLimit)??null];
  }));
}

module.exports={read,play,playGroup,byDevice};
