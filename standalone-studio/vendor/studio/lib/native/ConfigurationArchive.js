'use strict';
const {createHash,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {deflateSync,inflateSync}=require('node:zlib');
const {validateState,stripRetiredAccess}=require('../StudioDesignModel');
const Display=require('../../settings/display-model');
const Faces=require('../../settings/button-faces');
const Pages=require('../../settings/device-pages');
const Palette=require('../../settings/color-palette');
const BackgroundAssets=require('../../settings/background-assets');
const MIN_BUILD=117, KIND=8, HEADER=45, MAX_BYTES=512*1024, MAX_JSON=4*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest();
function supported(firmware){return Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1])>=MIN_BUILD;}
/** Selects the panel and every referenced library entry for the recovery archive. */
function selectState(state,id){
 const panel=state.panels.find(p=>p.id===id);if(!panel)throw new Error('Paneel ontbreekt in de configuratie.');
 const screens=new Set(panel.pages.flatMap(page=>Faces.pageScreenIds(state,page,true)));
 const modules=new Set(panel.pages.flatMap(p=>[...p.modules,...Object.values(p.parkedModules||{})]));
 const {screenGroups,moduleGroups,pageTemplates,...panelState}=state;
 if(pageTemplates){
  const usedIds=Pages.templateIdsForPanel(state,id);
  panelState.pageTemplates=pageTemplates.filter(template=>usedIds.has(template.id));
  for(const template of panelState.pageTemplates){
   if(!['fixed','switch'].includes(template.kind))continue;
   if(template.screen)screens.add(template.screen);
   for(const id of template.modules)modules.add(id);
  }
 }
 for(const module of state.modules){
  if(modules.has(module.id))for(const action of Faces.screenActions(module))screens.add(action.target);
 }
 for(const id of screens){
  const buttons=state.screens.find(screen=>screen.id===id)?.mainButtons;
  for(const action of Faces.screenActions(buttons))screens.add(action.target);
 }
 const selectedScreens=state.screens.filter(s=>screens.has(s.id));
 const selectedModules=state.modules.filter(m=>modules.has(m.id));
 if(state.backgroundAssets){
  const defaults=[...panel.pages,...(panelState.pageTemplates||[])].map(item=>item.defaultButton).filter(Boolean);
  const ids=BackgroundAssets.references(selectedScreens,[...selectedModules,...defaults],state.globalElements);
  panelState.backgroundAssets=state.backgroundAssets.filter(asset=>ids.has(asset.id));
 }
 return stripRetiredAccess(structuredClone({...panelState,panels:[panel],screens:selectedScreens,modules:selectedModules}));
}
// Compare panel content, including referenced library entries, independently of save metadata.
function designFingerprint(state,id){
 const selected=selectState(state,id),panel=selected.panels[0];
 for(const key of ['dirty','lastSave','initialDeployPending','initialDesignSignature','starterBase'])delete panel[key];
 return hash(JSON.stringify(selected,(key,value)=>{
  if(key==='canvasPosition')return undefined;
  if(!value||typeof value!=='object'||Array.isArray(value))return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]));
 })).toString('hex');
}
function encode(value,revision,baseToken){
 if(!Number.isInteger(revision)||revision<1||revision>0xffffffff||!/^[a-f0-9]{8}$/.test(baseToken))throw new Error('Ongeldige configuratieversie.');
 const json=Buffer.from(JSON.stringify(value));if(json.length>MAX_JSON)throw new Error('De herstelconfiguratie is te groot.');
 const zipped=deflateSync(json);if(zipped.length+HEADER>MAX_BYTES)throw new Error('De herstelconfiguratie past niet op het paneel.');
 const header=Buffer.alloc(HEADER);header[0]=1;header.writeUInt32LE(revision,1);Buffer.from(baseToken,'hex').copy(header,5);header.writeUInt32LE(json.length,9);hash(json).copy(header,13);
 return Buffer.concat([header,zipped]);
}
function decode(bytes){
 if(bytes.length<HEADER+1||bytes.length>MAX_BYTES||bytes[0]!==1||!bytes.readUInt32LE(1)||bytes.readUInt32LE(9)>MAX_JSON)throw new Error('Ongeldige herstelconfiguratie.');
 const json=inflateSync(bytes.subarray(HEADER),{maxOutputLength:MAX_JSON});
 if(json.length!==bytes.readUInt32LE(9)||!hash(json).equals(bytes.subarray(13,45)))throw new Error('De herstelconfiguratie is beschadigd.');
 const value=JSON.parse(json);if(value.format!=='buttonplus-panel-config'||value.version!==1||!value.panelId||!['homey','desktop'].includes(value.controller?.kind))throw new Error('Onbekend configuratieformaat.');
 value.state=validateState(value.state);if(value.state.panels.length!==1||String(value.state.panels[0].id).replace(/^btn_/,'')!==String(value.panelId).replace(/^btn_/,''))throw new Error('De configuratie hoort bij een ander paneel.');
 return {...value,revision:bytes.readUInt32LE(1),baseToken:bytes.subarray(5,9).toString('hex')};
}
function append(wire,archive){const h=Buffer.alloc(7);h[0]=KIND;h.writeUInt32LE(archive.length,3);const result=Buffer.concat([wire,h,archive]);if(result.length>1536*1024)throw new Error('Ontwerp en herstelconfiguratie passen samen niet op het paneel.');return result;}
function create(state,id,options){return {format:'buttonplus-panel-config',version:1,panelId:id,state:selectState(state,id),...options};}
// Preserve an existing ID when the imported definition is equivalent. If a
// distinct definition owns the same ID, remap only the incoming references.
function mergePageTemplates(target,source){
 Pages.normalizeTemplateNames(target);
 if(!source.pageTemplates?.length)return;
 const existing=target.pageTemplates??=[];
 const byId=new Map(existing.map(template=>[template.id,template]));
 const ids=new Map(source.pageTemplates.map(template=>[template.id,template.id]));
 const used=new Set([...byId.keys(),...ids.keys()]);
 let remapped;
 do{
  remapped=false;
  for(const template of source.pageTemplates){
   const current=byId.get(ids.get(template.id));
   if(!current)continue;
   const candidate={...template,name:current.name};
   if(candidate.kind==='list')candidate.detail=ids.get(candidate.detail)??candidate.detail;
   if(same(current,candidate))continue;
   let id;
   do{id=randomUUID();}while(used.has(id));
   used.add(id);
   ids.set(template.id,id);
   remapped=true;
  }
 }while(remapped);
 const additions=source.pageTemplates.filter(template=>!byId.has(ids.get(template.id))).map(template=>({
  ...template,id:ids.get(template.id),
  ...(template.kind==='list'?{detail:ids.get(template.detail)??template.detail}:{}),
 }));
 for(const panel of source.panels)for(const page of panel.pages){
  if(ids.has(page.templateId))page.templateId=ids.get(page.templateId);
  for(const link of Object.values(page.navigation||{}))
   if(ids.has(link?.pin?.templateId))link.pin.templateId=ids.get(link.pin.templateId);
 }
 Pages.normalizeTemplateNames({panels:source.panels,pageTemplates:additions},{existing});
 existing.push(...additions);
}
// Import one panel without changing designs shared by other panels. Shared IDs are remapped on collision.
function mergeState(current,incoming){
 const next=structuredClone(current),source=structuredClone(incoming),panel=source.panels[0],suffix='-'+panel.id;
 const remap=field=>{
  const map=new Map();
  const entries=next[field];
  const same=(left,right)=>field==='palette'?left.color.toUpperCase()===right.color.toUpperCase():
   JSON.stringify(left)===JSON.stringify(right);
  for(const item of source[field]){
   let id=item.id;
   const old=entries.find(entry=>entry.id===id);
   if(old&&!same(old,item)){
    id+=suffix;
    let n=2;
    while(entries.some(entry=>entry.id===id&&!same(entry,{...item,id})))id=item.id+suffix+'-'+n++;
   }
   map.set(item.id,id);
   item.id=id;
   if(entries.some(entry=>entry.id===id))continue;
   if(field==='palette'){
    const name=item.name;
    const names=new Set(entries.map(entry=>entry.name.trim().toLocaleLowerCase('nl')));
    for(let number=2;names.has(item.name.trim().toLocaleLowerCase('nl'));number++){
     const ending=' '+number;
     item.name=name.slice(0,40-ending.length).trimEnd()+ending;
    }
   }
   entries.push(item);
  }
  return map;
 };
 for(const screen of source.screens)screen.elements=Display.elements(source,screen).map(e=>{const item=structuredClone(e);delete item.allScreens;delete item.hiddenOnScreens;return item;});
 delete source.globalElements;
 if(source.backgroundAssets?.length){
  next.backgroundAssets??=[];
  const assets=remap('backgroundAssets');
  for(const screen of source.screens){
   if(screen.backgroundId)screen.backgroundId=assets.get(screen.backgroundId)||screen.backgroundId;
   for(const element of screen.elements)
    if(element.imageAssetId)element.imageAssetId=assets.get(element.imageAssetId)||element.imageAssetId;
  }
  const defaults=[...source.panels.flatMap(p=>p.pages),...(source.pageTemplates||[])].map(item=>item.defaultButton).filter(Boolean);
  for(const module of [...source.modules,...defaults])if(module.backgroundIds)module.backgroundIds=module.backgroundIds.map(id=>assets.get(id)||id);
 }
 if(source.palette?.length)next.palette??=[];
 const templateDefaults=(source.pageTemplates||[]).flatMap(template=>Object.entries(Palette.templateColors[template.kind]||{})
  .filter(([key])=>!template.appearance?.[key]&&!template.appearance?.[key+'Id'])
  .map(([key,id])=>({template,key,id,color:Palette.templateColor(source,id),sourceId:Palette.templateColorId(source,id)})));
 const colors=source.palette?.length?remap('palette'):new Map();
 for(const {template,key,id,color,sourceId} of templateDefaults){
  if(Palette.templateColor(next,id)===color)continue;
  const appearance=template.appearance??={};
  if(colors.has(sourceId))appearance[key+'Id']=sourceId;
  else appearance[key]=color;
 }
 const fix=(value,parent='')=>{if(!value||typeof value!=='object')return;for(const [key,v]of Object.entries(value)){if(typeof v==='string'&&(key.endsWith('ColorId')||parent==='appearance'&&key.endsWith('Id')||['colorId','on','off','pulseColor'].includes(key)||/color/i.test(parent))&&colors.has(v))value[key]=colors.get(v);else fix(v,key);}};
 fix(source);
 const screens=new Map(source.screens.map(screen=>[screen.id,screen.id]));
 const originalIds=new Set(screens.keys());
 const attempts=new Map();
 // Advance colliding IDs together, so existing references are compared with the same mapping.
 let conflicts;
 do{
  conflicts=source.screens.filter(screen=>{
   const id=screens.get(screen.id);
   const existing=next.screens.find(item=>item.id===id);
   if(!existing)return false;
   const candidate=structuredClone({...screen,id});
   Faces.remapScreenActions(candidate.mainButtons,screens);
   return JSON.stringify(existing)!==JSON.stringify(candidate);
  });
  for(const screen of conflicts){
   let n=attempts.get(screen.id)||1,id;
   do{
    id=screen.id+suffix+(n===1?'':'-'+n);
    n++;
   }while(originalIds.has(id) || [...screens.values()].includes(id));
   attempts.set(screen.id,n);
   screens.set(screen.id,id);
  }
 }while(conflicts.length);
 for(const screen of source.screens){
  screen.id=screens.get(screen.id);
  Faces.remapScreenActions(screen.mainButtons,screens);
  if(!next.screens.some(item=>item.id===screen.id))next.screens.push(screen);
 }
 for(const module of source.modules)Faces.remapScreenActions(module,screens);
 const modules=remap('modules');for(const page of panel.pages){if(page.mainSheets)page.mainSheets=page.mainSheets.map(id=>screens.get(id)||id);page.screen=screens.get(page.screen)||page.screen;page.modules=page.modules.map(id=>modules.get(id)||id);if(page.parkedModules)for(const key of Object.keys(page.parkedModules))page.parkedModules[key]=modules.get(page.parkedModules[key])||page.parkedModules[key];}
 for(const template of source.pageTemplates||[]){
  if(Pages.designTemplate(template.kind)){
   template.screen=screens.get(template.screen)||template.screen;
   template.modules=template.modules.map(id=>modules.get(id)||id);
  }
 }
 mergePageTemplates(next,source);
 const index=next.panels.findIndex(p=>p.id===panel.id);if(index<0)next.panels.push(panel);else next.panels[index]=panel;
 const importedScreens=new Set(screens.values());
 for(const e of next.globalElements||[])e.hiddenOnScreens=[...new Set([...(e.hiddenOnScreens||[]),...importedScreens])];
 return validateState(next);
}
module.exports={MIN_BUILD,KIND,MAX_BYTES,supported,encode,decode,append,create,selectState,mergeState,mergePageTemplates,designFingerprint};
