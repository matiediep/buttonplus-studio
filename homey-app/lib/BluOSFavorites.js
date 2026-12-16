'use strict';

const {createHash}=require('node:crypto');
const {parseXml}=require('@rgrove/parse-xml');
const fetch=require('./StudioFetch');

const elements=node=>node.children.filter(child=>child.type==='element');
const content=node=>elements(node).flatMap(child=>child.name==='category'?content(child):[child]);

async function browse(origin,key,request,timeout=3000) {
  const response=await request(origin+'/Browse?'+new URLSearchParams(key?{key}:{}),{
    timeout,size:262144,redirect:'error',
  });
  if(!response.ok)throw new Error('BluOS kon de muzieklijst niet openen.');
  const root=elements(parseXml(await response.text()))[0];
  if(root?.name!=='browse')throw new Error('BluOS gaf geen muzieklijst terug.');
  return root;
}

function artwork(origin,image) {
  try{
    const url=new URL(image,origin);
    if(image&&['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;
  }catch{ /* The favorite can be used without artwork. */ }
}

async function read(origin,request=fetch) {
  const menu=await browse(origin,'TuneIn:',request);
  const folder=content(menu).find(({attributes:a})=>a.browseKey?.startsWith('TuneIn:') &&
    (/(?:^|&)url=presets(?:&|$)/i.test(a.browseKey)||/^(?:favorites|favourites)$/i.test(a.text)));
  if(!folder)return [];
  const favorites=await browse(origin,folder.attributes.browseKey,request);
  return content(favorites).flatMap(({attributes:a})=>{
    const path=a.playURL;
    if(!a.text?.trim()||!path?.startsWith('/Play?')||/[\r\n#]/.test(path))return [];
    const stream=new URL(path,origin).searchParams.get('url');
    if(!stream)return [];
    const id='tunein:'+createHash('sha256').update(stream).digest('hex');
    const image=artwork(origin,a.image);
    return [{id,name:a.text,playPath:path,category:'stations',...(image?{image}:{})}];
  });
}

const categories={station:'stations',radio:'stations',playlist:'playlists',album:'albums'};

function categoryFor(type,source) {
  if(Object.hasOwn(categories,type))return categories[type];
  if(!source)return;
  const query=source.startsWith('/')?new URLSearchParams(source.split('?').slice(1).join('?')):new URLSearchParams();
  if(query.has('playlistid')||source.startsWith('/Load?')&&query.get('service')==='BluOS'&&query.has('name'))return 'playlists';
  if(query.has('albumid'))return 'albums';
  const context=source.startsWith('/Play?')?query.get('url')||'':source;
  if(/^(?:tunein|airable|radioparadise):/i.test(context))return 'stations';
  const spotify=context.match(/^spotify:(playlist|album):/i)?.[1];
  if(spotify)return categories[spotify.toLowerCase()];
}

function playablePath(path) {
  if(!/^\/(?:Play|Load|Add)\?[^\r\n#]+$/.test(path||''))return false;
  return !path.startsWith('/Add?')||new URLSearchParams(path.slice(5)).get('playnow')==='1';
}

// Only read saved collections. Ordinary browse menus also contain recommendations and charts.
const favoriteFolder=({text,browseKey})=>browseKey&&(
  /^(?:my )?favou?rites?(?:\s|$)/i.test(text||'')||
  /[?&](?:category|mode)=favou?rites?(?:&|$)/i.test(browseKey)
);

async function readLibrary(origin,request=fetch) {
  const browseSaved=key=>browse(origin,key,request,1200);
  const root=await browseSaved('');
  const sources=content(root).map(item=>item.attributes.browseKey)
    .filter(key=>key&&(/^[a-z][a-z0-9_-]*:$/i.test(key)||key==='playlists')&&key!=='TuneIn:');
  const readSource=async key=>{
    const menu=await browseSaved(key);
    if(key==='BluOS:'||key==='playlists')return content(menu);
    const folders=content(menu).filter(item=>favoriteFolder(item.attributes)).slice(0,8);
    const lists=await Promise.allSettled(folders.map(item=>browseSaved(item.attributes.browseKey)));
    return lists.flatMap(result=>result.status==='fulfilled'?content(result.value):[]);
  };
  const lists=await Promise.allSettled([...new Set(sources)].slice(0,16).map(readSource));
  return lists.flatMap(result=>result.status==='fulfilled'?result.value:[]).flatMap(({attributes:a})=>{
    const playPath=a.playURL;
    const category=categoryFor(a.type,playPath);
    if(!category||!a.text?.trim()||!playablePath(playPath))return [];
    const key=a.browseKey||playPath;
    return [{id:'bluos:'+createHash('sha256').update(key).digest('hex'),
      name:a.text,image:artwork(origin,a.image),playPath,category}];
  });
}

/** Sends an existing playable BluOS path to the group's selected master. */
async function playPath(origin,path,request=fetch) {
  // eslint-disable-next-line no-control-regex -- Never send control characters to a player.
  if(typeof path==='string'&& !/[\u0000-\u001f\u007f]/u.test(path)&&
    /^(?:tunein|airable|radioparadise|spotify:(?:playlist|album)|https?):/i.test(path)){
    path='/Play?'+new URLSearchParams({url:path});
  }
  if(!playablePath(path))throw new Error('Deze favoriet is niet beschikbaar op de hoofdspeler.');
  const response=await request(origin+path,{timeout:3000,size:16384,redirect:'error'});
  if(!response.ok||/<error(?:\s|[/>])/i.test(await response.text()))
    throw new Error('BluOS kon de favoriet niet afspelen.');
}

async function play(origin,id,request=fetch) {
  const rows=await (id.startsWith('bluos:')?readLibrary(origin,request):read(origin,request));
  const favorite=rows.find(item=>item.id===id);
  if(!favorite)throw new Error('Deze BluOS-favoriet is niet meer beschikbaar.');
  return playPath(origin,favorite.playPath,request);
}

module.exports={read,readLibrary,categoryFor,play,playPath};
