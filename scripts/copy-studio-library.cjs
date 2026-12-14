'use strict';

const {readFileSync,writeFileSync}=require('node:fs');
const {isDeepStrictEqual}=require('node:util');
const Palette=require('../homey-app/settings/color-palette');
const Pages=require('../homey-app/settings/device-pages');
const Icons=require('../homey-app/settings/icon-library');
const CustomIcons=require('../homey-app/settings/custom-icons');
const {validateState}=require('../homey-app/lib/StudioDesignModel');
const {entry:customIcon}=require('../homey-app/lib/StudioIcons');

// These templates receive their devices when they are added to a panel page.
const portableKinds=new Set(['lamp','media','heat','cover','detail','list']);

function library(backup) {
 const data=backup?.format==='buttonplus-studio-backup'&&backup.formatVersion===1?backup.data:
  ['buttonplus-desktop','buttonplus-native-ha'].includes(backup?.format)&&backup.version===1?backup:null;
 if(data?.state?.version!==1||!Array.isArray(data.state.panels)||
    !Array.isArray(data.state.pageTemplates??[])||!Array.isArray(data.customIcons??[]))
  throw new Error('Gebruik een Studio-reservekopie van Homey, Desktop of Home Assistant.');
 return data;
}

function copyIcons(source,target) {
 const icons=new Map((target.customIcons||[]).map(icon=>[icon.id,icon]));
 for(const {id,name,svg} of source.customIcons||[]){
  const icon=customIcon(name,svg);
  if(icon.id!==id)throw new Error('De inhoud van het icoon komt niet overeen met het ID.');
  const existing=icons.get(id);
  if(existing&&existing.svg!==icon.svg)
   throw new Error('Een eigen icoon in de doelbibliotheek heeft een afwijkende SVG voor hetzelfde ID.');
  if(!existing)icons.set(id,icon);
 }
 const result=[...icons.values()];
 if(result.length>CustomIcons.MAX_LIBRARY||
    result.reduce((size,icon)=>size+Buffer.byteLength(icon.svg),0)>CustomIcons.MAX_LIBRARY_BYTES)
  throw new Error('De eigen iconen passen samen niet in de Studio-bibliotheek.');
 return result;
}

function copyLibrary(sourceBackup,targetBackup,templateIds) {
 const source=library(sourceBackup);
 const backup=structuredClone(targetBackup);
 const target=library(backup);
 const state=target.state;
 Pages.normalizeTemplateNames(state);
 const templates=state.pageTemplates??=[];
 const names=new Set(templates.map(template=>Pages.templateNameKey(template.name)));
 const byId=new Map((source.state.pageTemplates||[]).map(template=>[template.id,template]));
 const transferred=new Map();
 target.customIcons=copyIcons(source,target);

 function copyTemplate(id) {
  if(transferred.has(id))return transferred.get(id);
  const original=byId.get(id);
  if(!portableKinds.has(original?.kind))
   throw new Error('Kies een overdraagbaar paginasjabloon: '+id);
  const candidate=structuredClone(original);
  delete candidate.devices;
  if(candidate.kind==='list'){
   if(byId.get(candidate.detail)?.kind!=='detail')throw new Error('Het detailsjabloon ontbreekt.');
   candidate.detail=copyTemplate(candidate.detail).id;
  }
  for(const [key,preset] of Object.entries(Palette.templateColors[candidate.kind]||{})){
   const reference=candidate.appearance?.[key+'Id'];
   if(reference!==undefined){
    const color=Palette.resolve(source.state,reference);
    if(!color)throw new Error('Een paletkleur van het sjabloon ontbreekt.');
    if(color!==Palette.resolve(state,reference)){
     delete candidate.appearance[key+'Id'];
     candidate.appearance[key]=color;
    }
   }else if(candidate.appearance?.[key]===undefined){
    const color=Palette.templateColor(source.state,preset);
    if(color!==Palette.templateColor(state,preset))(candidate.appearance??={})[key]=color;
   }
  }
  // An unrelated design can have the same ID. Reuse an identical earlier copy.
  let number=1;
  for(;;){
   const existing=templates.find(template=>template.id===candidate.id);
   if(!existing){
    candidate.name=Pages.uniqueTemplateName(candidate.name,names);
    names.add(Pages.templateNameKey(candidate.name));
    templates.push(candidate);
    break;
   }
   if(isDeepStrictEqual({...existing,name:candidate.name},candidate)){
    candidate.name=existing.name;
    break;
   }
   candidate.id=original.id.slice(0,68)+'-import-'+number++;
  }
  transferred.set(id,candidate);
  return candidate;
 }

 for(const id of templateIds)copyTemplate(id);
 Icons.withCustom(target.customIcons,()=>validateState(state));
 return {backup,templates:[...transferred.values()],addedIcons:target.customIcons.length-(library(targetBackup).customIcons||[]).length};
}

if(require.main===module){
 try{
  const [source,target,output,...selection]=process.argv.slice(2);
  if(!output||!selection.length||selection.includes('--icons-only')&&selection.length!==1)
   throw new Error('Gebruik: node scripts/copy-studio-library.cjs bron.json doel.json resultaat.json <sjabloon-ID … | --icons-only>');
  const read=file=>JSON.parse(readFileSync(file,'utf8'));
  const {backup,templates,addedIcons}=copyLibrary(read(source),read(target),selection[0]==='--icons-only'?[]:selection);
  writeFileSync(output,JSON.stringify(backup,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({templates:templates.map(({id,name})=>({id,name})),addedIcons}));
 }catch(error){
  console.error(error.message);
  process.exitCode=1;
 }
}

module.exports={copyLibrary};
