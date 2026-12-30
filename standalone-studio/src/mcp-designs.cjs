'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {validateState} = require('../vendor/studio/lib/StudioDesignModel');
const DisplayModel = require('../vendor/studio/settings/display-model');
const IconLibrary = require('../vendor/studio/settings/icon-library');

const {actions,readPanel,editPanel}=require('./mcp-panel.cjs');
const tools = require('./mcp-tools.cjs');
const ColorPalette = require('../vendor/studio/settings/color-palette');
const DevicePages=require('../vendor/studio/settings/device-pages');
const Numeric=require('../vendor/studio/settings/numeric-actions');
const elementFields = tools.find(tool=>tool.name==='edit_screen_draft')
  .inputSchema.properties.changes.items.oneOf[1].properties;

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const matches = (value, schema) => {
  if (schema.oneOf) return schema.oneOf.filter(item=>matches(value,item)).length===1;
  if (schema.enum) return schema.enum.includes(value);
  switch (schema.type) {
    case 'object':
      return value!==null && typeof value==='object' && !Array.isArray(value) &&
        schema.required.every(key=>Object.hasOwn(value,key)) &&
        Object.entries(value).every(([key,item])=>Object.hasOwn(schema.properties,key) && matches(item,schema.properties[key]));
    case 'array':
      return Array.isArray(value) && value.length>=schema.minItems && value.length<=schema.maxItems &&
        value.every(item=>matches(item,schema.items));
    case 'string': return typeof value==='string' && value.length>=(schema.minLength||0) && value.length<=schema.maxLength;
    case 'integer':
    case 'number':
      return Number.isFinite(value) && (schema.type==='number'||Number.isInteger(value)) &&
        value>=schema.minimum && value<=schema.maximum;
    case 'boolean': return typeof value==='boolean';
    default: return false;
  }
};
const panelFor = (state, id) => {
  const panel = state.panels.find(panel=>panel.id===id);
  if (!panel) throw new Error('Studio panel not found.');
  return panel;
};
const pageFor = (panel, id) => {
  const page = panel.pages.find(page=>page.id===id);
  if (!page) throw new Error('Studio page not found.');
  return page;
};
const screenFor = (state, page) => state.screens.find(screen=>screen.id===page.screen);
const baseRevision = (panel, page, screen) => digest(page ? [panel.id,page,screen] : [panel.id,panel.pages.map(item=>item.id)]);
const controllerId = connection => connection ? 'homey:'+connection.url : 'standalone';
const dataSources = catalog => (catalog.devices||[]).flatMap(device=>
  (device.capabilities||[]).filter(DisplayModel.isReadableValue).map(cap=>({
    id:device.id+'|'+cap.id, device:device.name, capability:cap.title||cap.id,
    zone:device.zoneName||catalog.zones?.find(zone=>zone.id===device.zone)?.name||'', unit:cap.units, type:cap.type,
    ...(['boolean','number'].includes(typeof cap.value)?{value:cap.value}:{}),
  })));
// Use registered references only. No stream URL or frame is needed for design work.
function artworkSources(catalog){
  const cameras=(catalog.devices||[]).flatMap(device=>(device.cameras||[]).map(camera=>({
    kind:'camera',id:camera.source,device:device.name,name:camera.name,zone:device.zoneName,
  })));
  const players=DevicePages.mediaDevices(catalog.devices,catalog.nativeHomeAssistant)
    .concat(catalog.localMedia||[]).map(player=>({kind:'player',id:player.status,name:player.name}));
  return new Map([...cameras,...players].map(row=>[row.id,row]));
}
/** Project known object properties without binary assets or MQTT payloads. */
const formatter = media => (element, index) => ({
  ...Object.fromEntries(['height','size','decimals','hiddenOnScreens'].filter(key=>Object.hasOwn(element,key)).map(key=>[key,element[key]])),
  index, type:element.type, ...Object.fromEntries(Object.keys(elementFields)
    .filter(key=>!['op','index','source'].includes(key) && Object.hasOwn(element,key)).map(key=>[key,element[key]])),
  ...(element.type==='artwork'&&{sourceName:media.get(element.source)?.name}),
  ...(['value','artwork'].includes(element.type) && {source:element.source?.startsWith('mqtt|') ? 'MQTT (existing binding)' : element.source}),
});
// The same catalogue and validation apply to drafts, saved screens and button faces.
function updateObjects(screen, changes, data, button=false) {
  let knownSources,media;
  for (const {op, index, side, action, type, ...fields} of changes) {
    if (op==='navigation') {
      screen.mainButtons ??= {actions:['none','none']};
      const button = side==='left' ? 0 : 1;
      screen.mainButtons.actions[button] = action;
      if (screen.mainButtons.holdSteps) screen.mainButtons.holdSteps[button] = null;
      continue;
    }
    const current = op==='add'?undefined:screen.elements[index];
    if (op!=='add' && !current) throw new Error('Screen object index not found. Read the current draft first.');
    if (op==='remove') {
      screen.elements.splice(index,1);
      continue;
    }
    const kind = type || current.type;
    if(kind==='artwork'){
      const source=fields.source??current?.source;
      const item=(media??=artworkSources(data.catalog)).get(source);
      if(!item&&(fields.source!==undefined||fields.preference!==undefined||!current))
        throw Error('Choose a camera or player returned by find_sources.');
      if(item){
        const camera=item.kind==='camera';
        fields.preference??=current?.source===source?current.preference:camera?'camera':'auto';
        if(camera!==(fields.preference==='camera'))throw Error('Artwork preference does not match the source.');
        if(camera)Object.assign(fields,{pause:false,fallback:'hide'});
      }
    }else if (fields.source!==undefined && (kind!=='value'||!(knownSources??=new Set(dataSources(data.catalog).map(source=>source.id))).has(fields.source)))
      throw new Error('Choose a readable source returned by find_sources.');
    if (op==='add' && kind==='value' && !fields.source) throw new Error('A value object needs a source.');
    if (op==='add' && kind==='icon' && !fields.icon) throw new Error('An icon object needs an icon ID.');
    if (op==='add' && kind==='text' && !fields.text?.trim()) throw new Error('A text object needs text.');
    const defaults=button?{size:'auto',color:'#ffffff'}:{width:80,align:1};
    if(kind==='artwork'){
      Object.assign(defaults,{fit:'fit',radius:0,pause:false,fallback:'hide'});
      if(!button)Object.assign(defaults,{width:100,boxHeight:240});
    }
    const next = {...(current||{type:kind,...defaults}), ...fields};
    if (fields.fontSize!==undefined) delete next.fontPixels;
    if (fields.source!==undefined && fields.source!==current?.source) delete next.valueFormat;
    if (op==='add') screen.elements.splice(index??screen.elements.length,0,next);
    else screen.elements[index]=next;
  }
  if(!button)screen.elements=screen.elements.map(element=>element.align!==undefined&&element.align!==1 ? DisplayModel.normalize(element) : element);
}

// Translate the camera shortcut into ordinary screen edits without fetching a frame.
function cameraChanges(args,catalog){
  const cameras=[...artworkSources(catalog).values()].filter(row=>row.kind==='camera');
  const matches=cameras.filter(row=>row.name?.trim().toLowerCase()===args.camera.trim().toLowerCase());
  const camera=cameras.find(row=>row.id===args.camera)||(matches.length===1&&matches[0]);
  if(!camera)throw Error('Choose a unique camera ID from find_sources with kind camera.');
  const {replaceIndex,x=0,y=0,width=100,boxHeight=240,fit='fit'}=args;
  const fields={source:camera.id,preference:'camera',fit,x,y,width,boxHeight,align:1};
  return {camera,edits:[...(replaceIndex===undefined?[]:[{op:'remove',index:replaceIndex}]),
    {op:'add',index:replaceIndex,type:'artwork',...fields}]};
}

function applyDesign(state, draft, basePanel=panelFor(state,draft.panelId)) {
  const panel = panelFor(state,draft.panelId);
  const page = draft.newPage ? null : pageFor(panel,draft.pageId);
  const original = page && screenFor(state,page);
  if (baseRevision(basePanel,page,original)!==draft.base) throw new Error('This page changed in Studio. Read it again and make a new draft.');
  const screen = structuredClone(draft.screen);
  const shared = original && state.panels.some(item=>item.pages.some(other=>
    (item.id!==panel.id || other.id!==page.id) && other.screen===original.id));
  if (shared) {
    screen.id = draft.screenId;
    screen.name = draft.pageName;
    for (const element of state.globalElements||[]) {
      const exceptions = element.hiddenOnScreens;
      if (exceptions?.includes(original.id)) exceptions.push(screen.id);
    }
  }
  const index = state.screens.findIndex(item=>item.id===screen.id);
  if (index===-1) state.screens.push(screen);
  else state.screens[index]=screen;
  if (page) Object.assign(page,{name:draft.pageName,screen:screen.id});
  else panel.pages.push({id:draft.pageId,name:draft.pageName,enabled:true,screen:screen.id,modules:Array(panel.count).fill('')});
  panel.dirty=true;
  return state;
}

class McpDesigns {
  constructor(runtime, openPreview, controls={}) {
    this.controls=controls;
    this.runtime = runtime;
    this.openPreview = openPreview;
    this.file = path.join(runtime.directory,'mcp-drafts.json');
    this.drafts = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file,'utf8')) : [];
    if (!Array.isArray(this.drafts)) throw new Error('Invalid Studio MCP draft file.');
  }

  /** Read the selected workspace from its owner without using cached offline edits for writes. */
  async snapshot({controller:kind,panelId}={}) {
    if(kind){
      if(!panelId)throw Error('Choose a workspace panel.');
      const target={controller:kind,panelId};
      const {snapshot,draft,offline}=await this.runtime.dispatch('GET','/desktop/panel-workspace',target);
      if(!snapshot||offline||draft||snapshot.owner.kind!==kind||snapshot.panelId!==panelId)
        throw Error('Open the online panel in Studio and resolve pending edits.');
      const catalog=await this.runtime.dispatch('GET',kind==='desktop'?'/studio/editor/catalogue':'/desktop/ha/panel-catalogue',{panelId});
      return {controller:kind+':'+snapshot.owner.id+':'+panelId,data:{...snapshot,target,catalog,syncRevision:snapshot.revision}};
    }
    const connection = this.runtime.data.homeyConnection;
    const controller = controllerId(connection);
    const data = connection ? await this.runtime.homey.call('GET','/studio') : this.runtime.bootstrap();
    if (connection!==this.runtime.data.homeyConnection) throw new Error('The Studio controller changed. Try again.');
    return {controller,data};
  }

  store(drafts) {
    const temp = this.file+'.tmp';
    fs.writeFileSync(temp,JSON.stringify(drafts),{mode:0o600});
    fs.renameSync(temp,this.file);
    this.drafts=drafts;
  }

  find(controller, draftId) {
    return this.drafts.find(draft=>draft.controller===controller&&draft.id===draftId);
  }

  checkedState(data, draft) {
    const next = applyDesign(structuredClone(data.state),draft);
    return this.validate(data,next);
  }

  /** Use the controller icon catalogue only during synchronous validation. */
  validate(data,next){
    IconLibrary.setCustom(data.customIcons||[]);
    try { return validateState(next); }
    finally { IconLibrary.setCustom(this.runtime.data.customIcons||[]); }
  }

  /** Bind the proposed change to the installation and controller revision read in chat. */
  panelRevision(controller,data){
    return digest([this.runtime.directory,controller,data.syncRevision??data.state]);
  }

  /** Send placement only through the controller that owns the saved design. */
  request(controller,method,route,body){
    return controller==='standalone'?this.runtime.dispatch(method,route,body):this.runtime.homey.call(method,route,body);
  }

  /** Validate each edit. Only placement needs fresh consent after pairing. */
  async configure(args,controller,data,panel){
    const {changes,draftId,draftRevision,revision,mode,panelId}=args;
    if(data.syncRevision==null)throw Error('Controller revision unavailable.');
    if(this.panelRevision(controller,data)!==revision)throw Error('Read get_panel again. The installation or design changed.');
    if(args.drafts&&(draftId||draftRevision))throw Error('Use drafts or a single draftId.');
    const drafts=(args.drafts||((draftId||draftRevision)?[{draftId,draftRevision}]:[])).map(ref=>{
      const draft=this.find(controller,ref.draftId);
      if(!draft||draft.panelId!==panelId||draft.revision!==ref.draftRevision)throw Error('Read the current screen draft first.');
      return draft;
    });
    if(new Set(drafts.map(d=>d.pageId)).size!==drafts.length)throw Error('Duplicate draft page.');
    const state=structuredClone(data.state);
    for(const draft of drafts)applyDesign(state,draft,panel);
    editPanel(state,panelFor(state,panelId),changes,data.catalog,(screen,edits,button)=>updateObjects(screen,edits,data,button));
    const checked=this.validate(data,state);
    if(mode==='check')return {valid:true,saved:false,placed:false};
    if(!drafts.length&&!changes.length&&mode==='save')throw Error('Specify a change to save.');
    if(mode==='place'){
      if(!await this.controls.confirmPlacement({panel,changes,drafts,draft:drafts[0]}))return {cancelled:true,saved:false,placed:false};
    }else await this.controls.checkEditor();
    if(drafts.some(d=>this.find(controller,d.id)?.revision!==d.revision))throw Error('The draft changed.');
    if(data.target){
      const target=data.target;
      const key=target.controller+':'+panelId;
      if(this.runtime.data.panelWorkspaces?.[key]?.draft)throw Error('Resolve the pending panel edit first.');
      const {snapshot}=await this.runtime.dispatch('POST','/desktop/panel-workspace',{
        ...target,expectedOwner:data.owner,expectedRevision:data.revision,state:checked});
      const result={saved:true,placed:false,panelId};
      if(mode==='place'){
        try{
          if(target.controller==='desktop')await this.runtime.dispatch('POST','/desktop/panel-workspace',
            {...target,action:'place',expectedOwner:snapshot.owner,expectedRevision:snapshot.revision});
          else await this.runtime.dispatch('POST','/desktop/ha/panel-place',{panelId,revision:snapshot.revision});
          return {...result,placed:true,status:'succeeded'};
        }catch{return {...result,status:'unconfirmed'};}
      }
      return result;
    }
    if(controllerId(this.runtime.data.homeyConnection)!==controller)throw Error('The controller changed.');
    const saved=await this.save(controller,data,checked,drafts);
    const result={saved:true,placed:false,panelId,demo:!!panel.demo};
    if(mode==='place'){
      result.operationId=randomUUID();
      if(saved.data.syncRevision==null)return {...result,status:'missing revision'};
      try{
        await this.request(controller,'POST','/studio/deploy/start',{panelId,operationId:result.operationId,expectedRevision:saved.data.syncRevision});
        result.status='requested';
      }catch{result.status='unconfirmed';}
    }
    return result;
  }

  /** Require foreground consent for exactly one registered source or device action. */
  async perform(name,args,controller,data){
    const {catalog,target}=data;
    const assistant=target?.controller==='home-assistant';
    const link=this.runtime.data.homeAssistantConnection;
    if(target&&!assistant)throw Error('Use an active device controller.');
    const photo=name==='camera_snapshot';
    let detail;
    if(photo){
      const camera=artworkSources(catalog).get(args.source);
      if(camera?.kind!=='camera')throw Error('Choose a registered camera from find_sources.');
      detail=[camera.name,camera.zone,camera.id];
    }else{
      const key=Numeric.parse(args.action)?args.action.slice(0,args.action.lastIndexOf('|'))+'|<number>':args.action;
      const row=actions(catalog).find(item=>item.actions.includes(key));
      if(!row||args.action.endsWith('|<number>'))throw Error('Choose a concrete action from find_actions.');
      detail=[row.device||row.flow,row.zone,row.capability,args.action,row.unit];
    }
    if(!await this.controls.confirm(name,detail.filter(Boolean).join(' · ')))return {cancelled:true};
    if(assistant?link!==this.runtime.data.homeAssistantConnection:controllerId(this.runtime.data.homeyConnection)!==controller)
      throw Error('The controller changed.');
    if(!photo){
      try{
        if(assistant)await this.runtime.homeAssistant.request('POST','/studio/preview/action',{action:args.action});
        else await this.request(controller,'POST','/studio/preview/action',{action:args.action});
      }
      catch{return {status:'unconfirmed'};}
      return {status:'requested'};
    }
    const body={source:args.source,preference:'camera'};
    const result=assistant?await this.runtime.dispatch('POST','/desktop/ha/panel-artwork',{...body,panelId:target.panelId})
      :await this.request(controller,'POST','/studio/live/artwork',body);
    const jpeg=result?.jpeg;
    const bytes=typeof jpeg==='string'&&jpeg.length<=6000000?Buffer.from(jpeg,'base64'):null;
    if(!bytes||bytes.length<5||!jpeg.startsWith('/9j/')||bytes.readUInt16BE(bytes.length-2)!==0xffd9)
      throw Error('Camera image unavailable.');
    return {jpeg:bytes.toString('base64')};
  }

  /** Resolve one saved page or an explicitly selected, current concept without touching the editor. */
  async previewPanel(args,controller,data){
    const {panelId,pageId,draftId}=args;
    const draft=draftId&&this.find(controller,draftId);
    if(draftId&&(!draft||draft.panelId!==panelId||draft.pageId!==pageId))
      throw Error('Choose a matching panel, page and draft from list_panels.');
    const state=draft?this.checkedState(data,draft):data.state;
    pageFor(panelFor(state,panelId),pageId);
    const png=await this.controls.preview({state,panelId,pageId,catalog:data.catalog,customIcons:data.customIcons||[]});
    return {png};
  }

  /** Dispatch validated, local chat tools. */
  async call(name, args) {
    const definition = tools.find(tool=>tool.name===name);
    if (!definition) throw new Error('Unknown Button+ tool.');
    if (!matches(args,definition.inputSchema)) throw new Error('Invalid arguments for '+name+'.');
    if(name==='list_homes')return this.controls.homes();
    if(name==='select_home')return this.controls.select(args);
    if(name==='placement_status'){
      if(!/^[a-f0-9-]{36}$/.test(args.operationId))throw Error('Invalid operation.');
      const job=await this.request(controllerId(this.runtime.data.homeyConnection),'GET','/studio/deploy/status/'+args.operationId);
      return {status:job.status,panelId:job.panelId,operationId:args.operationId};
    }
    const {controller,data} = await this.snapshot(args);
    const {state,catalog} = data;
    if(name==='preview_panel')return this.previewPanel(args,controller,data);
    if(name==='camera_snapshot'||name==='run_action')return this.perform(name,args,controller,data);
    if(name==='studio_task'){
      const panel=args.panelId&&panelFor(state,args.panelId);
      const needsPanel=args.task.includes('panel');
      if(needsPanel!==!!panel||panel?.demo)throw Error('Specify a physical panel only for panel tasks.');
      return this.controls.task(args);
    }
    const drafts = this.drafts.filter(draft=>draft.controller===controller);
    const mode = data.target?.controller || (controller==='standalone' ? 'standalone' : 'Homey');
    if (name==='list_panels'){
      const extra=this.runtime.data.homeAssistantConnection||this.runtime.data.homeyConnection
        ?(await this.runtime.dispatch('GET','/desktop/panel-workspaces')).panels.filter(p=>p.controller==='home-assistant'||controller!=='standalone'):[];
      return {mode, panels:[...state.panels.map(panel=>({
      id:panel.id,name:panel.name,room:panel.room,demo:panel.demo,
      pages:panel.pages.map(page=>({id:page.id,name:page.name,enabled:page.enabled})),
      drafts:drafts.filter(draft=>draft.panelId===panel.id).map(draft=>({id:draft.id,pageId:draft.pageId,name:draft.pageName})),
    })),...extra.map(({id,name,controller})=>({id,name,controller}))]};
    }
    if(name==='find_actions'){
      const offset=args.offset||0,query=(args.query||'').toLowerCase();
      const matches=actions(catalog).filter(item=>JSON.stringify(item).toLowerCase().includes(query));
      return {items:matches.slice(offset,offset+40),nextOffset:matches.length>offset+40?offset+40:null};
    }
    if (name==='find_sources') {
      const query=(args.query||'').toLowerCase(), offset=args.offset||0;
      const kind=args.kind||'value';
      const rows=['value','all'].includes(kind)?dataSources(catalog):[];
      if(kind!=='value')rows.push(...[...artworkSources(catalog).values()].filter(row=>kind==='all'||kind===row.kind));
      const sources=rows.filter(item=>[item.device,item.capability,item.zone,item.id,item.name].some(value=>String(value).toLowerCase().includes(query)));
      return {sources:sources.slice(offset,offset+40),nextOffset:sources.length>offset+40?offset+40:null};
    }
    if (name==='find_icons') {
      const query=(args.query||'').toLowerCase();
      IconLibrary.setCustom(data.customIcons||[]);
      try {
        return {icons:IconLibrary.all().filter(icon=>[icon.id,icon.name,icon.category].some(value=>value?.toLowerCase().includes(query))).slice(0,40).map(({id,name})=>({id,name}))};
      } finally { IconLibrary.setCustom(this.runtime.data.customIcons||[]); }
    }
    if (name==='show_draft_preview') {
      const draft=this.find(controller,args.draftId);
      if (!draft) throw new Error('Studio draft not found.');
      this.openPreview(draft.id);
      return {draftId:draft.id,panelId:draft.panelId,pageName:draft.pageName,preview:'requested'};
    }
    const panel = panelFor(state,args.panelId);
    if(name==='configure_panel')return this.configure(args,controller,data,panel);
    const formatElement=['get_panel','get_screen'].includes(name)&&formatter(artworkSources(catalog));
    if(name==='get_panel')return readPanel(state,panel,args.pageId&&pageFor(panel,args.pageId),this.panelRevision(controller,data),formatElement);
    const isNew = name==='create_page_draft';
    const prior = isNew ? null : drafts.find(draft=>draft.panelId===panel.id&&draft.pageId===args.pageId);
    const page = isNew||prior?.newPage ? null : pageFor(panel,args.pageId);
    const original = page && screenFor(state,page);
    const base = baseRevision(panel,page,original);
    const usable = prior?.base===base;
    const revision = usable ? prior.revision : base;
    if (name==='get_screen') {
      const screen = usable ? prior.screen : original;
      return {mode,panelId:panel.id,pageId:args.pageId,pageName:usable?prior.pageName:page?.name,
        revision,backgroundId:screen?.backgroundId,draftId:prior?.id,
        ...(!data.target&&{cameraTool:'set_page_camera',...(usable&&{draftRevision:prior.revision})}),staleDraft:Boolean(prior&&!usable),elements:(screen?.elements||[]).map(formatElement),
        sharedElements:DisplayModel.elements(state,screen).filter(element=>element.allScreens).map(formatElement),
        palette:ColorPalette.colors(state).map(({id,name,color})=>({id,name,color})),
        navigation:(screen?.mainButtons?.actions||[]).map(item=>['none','previous','next'].includes(item)?item:'Existing configured action')};
    }
    if (!isNew && args.revision!==revision) throw new Error('The page or draft changed. Read get_screen and retry using its revision.');
    const id = prior?.id || randomUUID(), screenId = prior?.screenId || 'screen-'+id;
    const pageName = (args.pageName || (usable&&prior.pageName) || page?.name || '').trim();
    if (!pageName) throw new Error('Give the page a name.');
    const screen = structuredClone((usable&&prior.screen) || original || {id:screenId,name:pageName,elements:[]});
    const shortcut=name==='set_page_camera'?cameraChanges(args,catalog):null;
    if(shortcut&&prior&&!usable)throw Error('Resolve the stale draft in Studio before replacing a camera.');
    updateObjects(screen,shortcut?.edits??args.changes,data);
    const draft = {id,controller,panelId:panel.id,pageId:page?.id||prior?.pageId||'page-'+id,
      panelName:panel.name,newPage:!page,base,revision:randomUUID(),screenId,pageName,screen};
    this.checkedState(data,draft);
    if(shortcut&&args.mode==='check')return {valid:true,camera:shortcut.camera.name,saved:false,placed:false,draftChanged:false};
    this.store([...this.drafts.filter(item=>item.id!==id),draft]);
    this.openPreview(id);
    return {draftId:id,panelId:panel.id,pageId:draft.pageId,pageName,revision:draft.revision,
      draftRevision:draft.revision,...(shortcut&&{camera:shortcut.camera.name}),preview:'requested',placed:false};
  }

  preview(draftId) {
    const controller = controllerId(this.runtime.data.homeyConnection);
    const draft = draftId ? this.find(controller,draftId) : this.drafts.findLast(item=>item.controller===controller);
    if (!draft) return null;
    const {id,revision,panelId,panelName,pageName,screen} = draft;
    return {id,revision,panelId,panelName,pageName,screen};
  }

  async adopt({id,revision}) {
    const {controller,data} = await this.snapshot();
    const draft = this.find(controller,id);
    if (!draft || draft.revision!==revision) throw new Error('Open the latest version of the Studio draft.');
    return this.save(controller,data,this.checkedState(data,draft),draft);
  }

  /** Share the existing save path and offline edit protection with manual adoption. */
  async save(controller,data,state,draft){
    const consumed=Array.isArray(draft)?draft:[draft];
    const pendingHomey = this.runtime.data.homeyDraft;
    const cachedHomey = this.runtime.data.homeySnapshot;
    const redundant = pendingHomey && cachedHomey &&
      pendingHomey.expectedRevision===cachedHomey.syncRevision &&
      digest(pendingHomey.state)===digest(cachedHomey.state);
    if (controller!=='standalone' && pendingHomey && !redundant)
      throw new Error('Resolve the locally saved Homey edit in Studio before adopting this draft.');
    if (this.runtime.operationBusy || this.runtime.usbBusy || this.runtime.firmware.busy)
      throw new Error('Wait for the panel operation to finish.');

    const result = controller==='standalone'
      ? await this.runtime.dispatch('POST','/studio/state',{state,expectedRevision:data.syncRevision})
      : await this.runtime.homey.call('POST','/studio/state',{state,expectedRevision:data.syncRevision});
    // Keep the file usable if a concurrent chat has already made a new revision.
    if (consumed.length) {
      try { this.store(this.drafts.filter(item=>!consumed.includes(item))); }
      catch (error) { this.runtime.log('MCP draft cleanup: '+error.message); }
    }
    const configuration = controller==='standalone' ? this.runtime.configuration()
      : {...data.configuration,homeyConnection:{connected:true,url:this.runtime.data.homeyConnection?.url}};
    const next = {...data,state,configuration,syncRevision:result.syncRevision};
    if (controller!=='standalone') {
      if (redundant && this.runtime.data.homeyDraft===pendingHomey) delete this.runtime.data.homeyDraft;
      this.runtime.data.homeySnapshot=structuredClone(next);
      try { this.runtime.persist(); }
      catch (error) { this.runtime.log('Homey snapshot: '+error.message); }
    }
    return {data:next,publication:result.publication,panelId:draft?.panelId,pageId:draft?.pageId};
  }
}

module.exports = {McpDesigns, tools};
