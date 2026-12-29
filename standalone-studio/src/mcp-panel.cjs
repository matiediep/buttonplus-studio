'use strict';
const {randomUUID}=require('node:crypto');
const Pages=require('../vendor/studio/settings/device-pages');
const Faces=require('../vendor/studio/settings/button-faces');
const Numeric=require('../vendor/studio/settings/numeric-actions');
const Palette=require('../vendor/studio/settings/color-palette');
const {schema:settings,validateBrightness}=require('../vendor/studio/lib/StudioConfiguration');
const Display=require('../vendor/studio/settings/display-model');
const gestures=['click','double','triple','longpress'];
const pairs={topLabel:'topLabels',textOn:'textsOn',icon:'icons',iconOn:'iconsOn',iconColor:'iconColors',
  iconColorOn:'iconColorsOn',faceColor:'faceColors',faceColorOn:'faceColorsOn',holdStep:'holdSteps'};
const lights={ledOn:'on',ledOff:'off',pulse:'pulse',pulseColor:'pulseColor'};
const mainLights={frontColorId:'frontColorId',rearColorId:'rearColorId',glow:'glow'};
/** Project known fields only. Never return credentials, PINs, MQTT payloads or controller records. */
const pick=(item,fields)=>Object.fromEntries(fields.filter(key=>item?.[key]!==undefined).map(key=>[key,item[key]]));
/** Read each gesture through the same model as the editor. */
function buttons(item,main,formatElement){
  if(!item)return null;
  return ['left','right'].map((side,i)=>{
    const result={side};
    for(const gesture of gestures){
      const action=Faces.action(item,i,gesture);
      result[gesture]=action.startsWith('mqtt|')?'MQTT (existing binding)':action;
    }
    if(main)return {...result,...pick(item.lights?.[i],Object.keys(mainLights))};
    result.label=item[side];
    for(const [key,field] of Object.entries(pairs))result[key]=item[field]?.[i];
    result.topLabel=Faces.topLabel(item,i);
    const light=Palette.button(item,i);
    for(const [key,field] of Object.entries(lights))result[key]=light[field];
    result.layout=Faces.layout(item,i).type;
    if(result.layout===5)result.objects=Faces.layout(item,i).objects.map(formatElement);
    result.backgroundId=item.backgroundIds?.[i];
    const measure=Faces.measurement(item,i);
    if(measure)Object.assign(result,pick(measure,['unit','decimals']),{source:measure.source?.startsWith('mqtt|')?'MQTT (existing binding)':measure.source});
    return result;
  });
}
/** Return the library index once per panel request, expanding just one page at a time. */
function readPanel(state,panel,page,revision,formatElement){
  const summary=item=>pick(item,['id','name']);
  const screen=page&&state.screens.find(s=>s.id===page.screen);
  return {...pick(panel,['id','name','room','startPageId','demo','count','brightness','mainColorId','homeReturnSeconds','standby','dirty']),
    assets:(state.backgroundAssets||[]).map(asset=>pick(asset,['id','name','target'])),
    shared:(state.globalElements||[]).map(formatElement),
    revision,deviceSettings:pick(panel.deviceSettings,settings.map(s=>s.id)),settings,
    templates:(state.pageTemplates||[]).map(t=>pick(t,['id','name','kind'])),
    pages:panel.pages.map(p=>({...pick(p,['id','name','enabled','brightness','buttonLabelPosition','screen','modules','templateId','buttonSheetOf','returnPage']),
      links:Object.keys(p.navigation||{}).map(button=>{
        const link=Pages.navigationEntry(p,button);
        return {button,...pick(link,['gesture','page']),protected:!!link?.pin};
      })})),
    screens:state.screens.map(summary),modules:state.modules.map(summary),
    palette:Palette.colors(state).map(c=>pick(c,['id','name','color'])),
    ...(page&&{pageId:page.id,backgroundId:screen?.backgroundId,elements:screen?.elements?.map(formatElement),mainButtons:buttons(screen?.mainButtons,true),
      bars:page.modules.map((id,i)=>({bar:i+1,id,buttons:buttons(state.modules.find(m=>m.id===id),false,formatElement)}))})};
}
/** Offer only device operations supported by the selected controller. */
function actions(catalog){
  const rows=[];
  for(const device of catalog.devices||[])for(const cap of device.capabilities||[]){
    const key=device.id+'|'+cap.id;
    const types=['set','adjust'].filter(type=>Numeric.supports(cap,type));
    if(cap.type==='boolean'&&cap.setable===true){
      if(cap.getable===true)types.push('toggle','on','off');
      else if(/^onoff(?:\.|$)/.test(cap.id))types.push('on','off');
    }
    if(types.length)rows.push({device:device.name,zone:device.zoneName,capability:cap.title||cap.id,unit:cap.units,
      actions:types.map(type=>type+'|'+key+(Numeric.isType(type)?'|<number>':''))});
  }
  for(const flow of catalog.flows||[])if(['flow','advancedflow'].includes(flow.type))
    rows.push({flow:flow.name,actions:[flow.type+'|'+flow.id]});
  return rows;
}
/** Give the edited slot a private copy if another slot uses the same design. */
function editable(state,page,bar){
  const library=bar?state.modules:state.screens;
  const id=bar?page.modules[bar-1]:page.screen;
  let item=library.find(m=>m.id===id);
  if(!item&&id)throw Error('Missing design.');
  const used=state.panels.flatMap(p=>p.pages).flatMap(p=>bar?p.modules:p.screen).filter(key=>key===id).length;
  if(!item||used>1){
    const fresh=randomUUID();
    item=item?{...structuredClone(item),id:fresh}:bar?{id:fresh,name:page.name,actions:['none','none'],left:'',right:''}
      :{id:fresh,name:page.name,elements:[]};
    library.push(item);
    if(bar)page.modules[bar-1]=fresh;
    else {
      page.screen=fresh;
      for(const e of state.globalElements||[])if(e.hiddenOnScreens?.includes(id))e.hiddenOnScreens.push(fresh);
    }
  }
  return item;
}
/** Preserve the opposite side and clear incompatible hold actions via ButtonFaces. */
function editButton(item,bar,side,fields,allowed,catalog){
  const i=side==='left'?0:1;
  for(const gesture of gestures)if(Object.hasOwn(fields,gesture)){
    const value=fields[gesture],numeric=Numeric.parse(value);
    if(!allowed.has(numeric?value.slice(0,value.lastIndexOf('|'))+'|<number>':value)||value.endsWith('|<number>'))
      throw Error('Choose a supported action from find_actions or a page on this panel.');
    Faces.setAction(item,i,value,gesture);
    if(!bar)delete item.actionTemplates;
    delete fields[gesture];
  }
  if(bar&&fields.backgroundId){
    (item.backgroundIds??=[null,null])[i]=fields.backgroundId==='none'?null:fields.backgroundId;
    delete fields.backgroundId;
  }
  if(bar&&fields.layout){
    (item.buttonLayouts??=[null,null])[i]=Faces.newLayout(fields.layout);
    if(fields.layout===5){
      if(!fields.objects)throw Error('Provide objects for a free button layout.');
      item.buttonLayouts[i].objects=fields.objects;
      delete fields.objects;
    }
    delete fields.layout;
  }
  if(bar&&fields.source){
    const source=fields.source;
    if(source!=='none'&&!catalog.devices?.some(d=>d.capabilities?.some(c=>Display.isReadableValue(c)&&d.id+'|'+c.id===source)))
      throw Error('Choose a readable source from find_sources.');
    (item.measurements??=[null,null])[i]=source==='none'?null:Faces.measurementDraft(source,fields.topLabel);
    delete fields.source;
  }
  const measurement=bar&&Faces.measurement(item,i);
  if(measurement)for(const key of ['topLabel','unit','decimals'])if(Object.hasOwn(fields,key)){
    measurement[key]=fields[key];
    delete fields[key];
  }
  if('unit' in fields||'decimals' in fields)throw Error('Select a measurement first.');
  for(const [key,value] of Object.entries(fields)){
    const color=value==='none'?null:value;
    if(!bar&&Object.hasOwn(mainLights,key)){
      (item.lights??=[{},{}])[i][key]=color;
    }else if(!bar)throw Error('Use a module for button labels, icons and status LEDs.');
    else if(key==='label')item[side]=value;
    else if(Object.hasOwn(lights,key)){
      item.ledColors??=[null,null];
      (item.ledColors[i]??=Palette.button(item,i))[lights[key]]=color;
    }else if(Object.hasOwn(pairs,key)){
      const initial=key==='topLabel'?[Faces.topLabel(item,0),Faces.topLabel(item,1)]:[null,null];
      (item[pairs[key]]??=initial)[i]=['textOn','topLabel'].includes(key)?value:color||null;
    }else throw Error('Choose the main screen for front or rear lighting.');
  }
}
/** Apply a bounded command list to a private candidate before Studio validates the whole design. */
function editPanel(state,panel,changes,catalog,updateObjects){
  const allowed=new Set(['none','next','previous','back',...panel.pages.map(p=>'page|'+p.id),...actions(catalog).flatMap(row=>row.actions)]);
  for(const {op,pageId,bar,side,...fields} of changes){
    if(!Object.keys(fields).length)throw Error('Specify a change.');
    if(op==='panel'){Object.assign(panel,fields);continue;}
    if(op==='setting'){
      if(!settings.some(s=>s.id===fields.key))throw Error('Unknown panel setting.');
      (panel.deviceSettings??={})[fields.key]=fields.value;
      continue;
    }
    if(op==='palette'){
      state.palette??=structuredClone(Palette.colors(state));
      const color=state.palette.find(c=>c.id===fields.id);
      if(color)Object.assign(color,fields);
      else state.palette.push(fields);
      for(const affected of state.panels)affected.dirty=true;
      continue;
    }
    if(op==='shared'){
      if(fields.changes.some(c=>c.op==='navigation'))throw Error('Navigation belongs to a page.');
      updateObjects({elements:state.globalElements??=[]},fields.changes);
      for(const element of state.globalElements)element.allScreens=true;
      for(const affected of state.panels)affected.dirty=true;
      continue;
    }
    const page=panel.pages.find(p=>p.id===pageId);
    if(!page&&op!=='addPage')throw Error('Unknown panel page.');
    if(op==='duplicatePage'||op==='addPage'){
      if(panel.pages.some(p=>p.id===fields.newPageId)||!/^[a-zA-Z0-9_-]+$/.test(fields.newPageId))throw Error('Choose a unique page ID.');
      const base=page?structuredClone(page):{enabled:true,screen:null,modules:Array(panel.count).fill('')};
      panel.pages.push({...base,id:fields.newPageId,name:fields.name});
      allowed.add('page|'+fields.newPageId);
      continue;
    }
    if(op==='screen'){
      const screen=editable(state,page,0);
      if(fields.backgroundId){
        delete screen.background;
        if(fields.backgroundId==='none')delete screen.backgroundId;
        else screen.backgroundId=fields.backgroundId;
      }
      if(fields.changes)updateObjects(screen,fields.changes);
      continue;
    }
    if(op==='link'){
      const button=Pages.navigationKeys(panel)[bar*2+(side==='right'?1:0)];
      if(!button||Pages.navigationEntry(page,button)?.pin)throw Error('Choose an unprotected button.');
      if(fields.to==='none'){
        if(page.navigation)delete page.navigation[button];
      }else{
        if(!panel.pages.some(p=>p.id===fields.to))throw Error('Unknown destination page.');
        (page.navigation??={})[button]={page:fields.to,gesture:fields.gesture||'click'};
      }
      continue;
    }
    if(op==='page'){
      const {position,screenId,...values}=fields;
      Object.assign(page,values);
      if(screenId)page.screen=screenId;
      if(position){
        if(position>panel.pages.length)throw Error('Invalid page position.');
        panel.pages.splice(panel.pages.indexOf(page),1);
        panel.pages.splice(position-1,0,page);
      }
      continue;
    }
    if(bar>panel.count)throw Error('Unknown physical module.');
    while(page.modules.length<bar)page.modules.push('');
    if(op==='module')page.modules[bar-1]=fields.moduleId;
    else {
      const item=editable(state,page,bar);
      if(fields.objects){
        const face={elements:[]};
        updateObjects(face,fields.objects.map(o=>({...o,op:'add'})),true);
        fields.objects=face.elements;
      }
      editButton(bar?item:(item.mainButtons??={actions:['none','none']}),bar,side,fields,allowed,catalog);
    }
  }
  if(changes.some(c=>c.op==='setting'))validateBrightness({...Object.fromEntries(settings.map(s=>[s.id,s.value])),...panel.deviceSettings});
  if(!panel.pages.some(page=>page.enabled))throw Error('Enable at least one page.');
  if(changes.length)panel.dirty=true;
}
module.exports={actions,readPanel,editPanel};
