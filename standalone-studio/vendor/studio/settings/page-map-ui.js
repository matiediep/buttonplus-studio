/* Per-panel page layout and button navigation. */
const pageMapLimit=4000;
const pageMapColumns=3;
const pageMapRowHeight=385;
const pageMapViewport=new Map();
let pageMapSource=null;
let selectedPageMapWire=null;
const pageMapGestureLabels={click:'Enkelklik',double:'Dubbelklik',triple:'Tripleklik',longpress:'Lang indrukken'};
const mapNumber=(value,min=0,max=pageMapLimit)=>Math.min(max,Math.max(min,Math.round(value)));

function pageMapPosition(page,index){
 return page.canvasPosition||{x:28+index%pageMapColumns*290,y:26+Math.floor(index/pageMapColumns)*pageMapRowHeight};
}

/** Matches the active route, including the gesture for configured button actions. */
function pageMapWireSelected(board,page,button,gesture){
 return selectedPageMapWire?.panel===board.dataset.pageMap&&selectedPageMapWire.page===page&&
  selectedPageMapWire.button===button&&selectedPageMapWire.gesture===gesture;
}

function pageMapPort(page,button,body,css=''){
 const label=studioT('Knop')+' '+button;
 const p=panel(),link=DevicePages.navigationEntry(page,button);
 const destination=p.pages.find(item=>item.id===link?.page);
 const inactive=link?.templateButton&&!DevicePages.shortcutSlot(state,p,page,button);
 const title=label+(destination?' → '+destination.name:'')+(inactive?' · '+studioT('Knoppositie bezet'):'');
 return `<button type="button" class="page-map-port ${css}" data-map-port="${button}"
  title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="false">${body}</button>`;
}

function pageMapPreview(p,pg){
 const template=DevicePages.resolve(state,pg.templateId);
 const mapPort=(button,body,css)=>DevicePages.navigationEntry(pg,button)||DevicePages.shortcutSlot(state,p,pg,button)?
  pageMapPort(pg,button,body,css):`<span class="${css}" aria-hidden="true">${body}</span>`;
 if(template?.kind==='waste')return `<div class="page-map-device">${wastePagePreview(p,pg,template,true,false,mapPort)}</div>`;
 if(template?.kind==='charger')return `<div class="page-map-device">${chargerPagePreview(p,pg,template,true,false,mapPort)}</div>`;
 if(template?.kind==='energy')return `<div class="page-map-device">${energyPagePreview(p,pg,template,true,false,undefined,mapPort)}</div>`;
 if(template?.kind==='weather')return `<div class="page-map-device">${weatherPagePreview(p,pg,template,true,false,mapPort)}</div>`;
 if(template?.kind==='incidents')return `<div class="page-map-device">${incidentPagePreview(p,pg,template,true,false)}</div>`;
 if(pg.devices?.length)return `<div class="page-map-device">${devicePagePreview(p,pg,true,false,mapPort)}</div>`;
 const keys=DevicePages.navigationKeys(p);
 if(DevicePages.isSwitch(state,pg))pg={...pg,screen:template.screen,modules:template.modules};
 const replacement=template?.kind==='switch';
 return `<div class="device compact page-map-device"${displayPreviewRgbAttribute(p)}>
  ${screenHTML(screen(pg.screen),ColorPalette.fieldColor(state,p,'mainColor','#ffd35f'),{
   content:replacement&&!pg.screen?`<span class="page-template-retained">${esc(studioT('Blijft staan'))}</span>`:'',
   mapKey:(side,ring,css)=>pageMapPort(pg,keys[side],ring,css)})}
  ${Array.from({length:p.count},(_,slot)=>`<div class="bar">${[0,1].map(side=>
   pageMapPort(pg,keys[2+slot*2+side],replacement&&!pg.modules[slot]?
    `<span class="page-template-retained">${esc(studioT('Blijft staan'))}</span>`:
    miniScreenHTML(moduleBy(pg.modules[slot]),side,false,undefined,DevicePages.shortcutFace(state,p,pg,keys[2+slot*2+side])),'preview-key')
  ).join('')}</div>`).join('')}
 </div>`;
}

/** Renders the page map and its controls. */
function pageMapView(p){
 const points=p.pages.map(pageMapPosition);
 const width=Math.max(890,...points.map(point=>point.x+270));
 const minHeight=40+Math.max(1,Math.ceil(points.length/pageMapColumns))*pageMapRowHeight;
 const templates=(state.pageTemplates||[]).filter(template=>template.kind!=='pin');
 const selected=page();
 const removable=DevicePages.removePage(p,selected.id,state);
 const removeLabel=studioT('Pagina verwijderen');
 const removeTitle=removable?removeLabel:studioT('Er moet een actieve pagina en een geldige terugkeerpagina overblijven.');
 return `<section class="box page-map" aria-labelledby="page-map-title">
  <div class="boxtitle"><h3 id="page-map-title">${studioT('Paginavlak')}</h3>
   <p>${studioT('Sleep de kop om een pagina te verplaatsen. Trek vanaf een knop een pijl naar een andere pagina. Je kunt ook eerst de knop en daarna de paginakop aanklikken.')} ${studioT('Selecteer een pijl om het kliktype te wijzigen of de verbinding te verwijderen.')}</p>
   <p>${studioT('Kies één startpagina per paneel. Zonder keuze opent het paneel de eerste actieve pagina.')}</p>
   <div class="page-map-toolbar">
    <button type="button" data-action="place-page-template" ${!templates.length||p.pages.length>=15?'disabled':''}>${studioT('Pagina / sjabloon toevoegen')}</button>
    <button type="button" data-map-arrange ${p.pages.length<2?'disabled':''}>${studioT('Herschikken')}</button>
    <button type="button" data-map-link-template hidden>${studioT('Sjabloon koppelen')}</button>
    <span role="status" data-map-status></span>
   </div>
  </div>
  <div class="page-map-scroll" tabindex="0" aria-label="${esc(studioT('Paginavlak'))}">
   <div class="page-map-board" data-page-map="${esc(p.id)}" style="width:${width}px;min-height:${minHeight}px">
    <svg class="page-map-wires"><defs><marker id="page-map-arrow" viewBox="0 0 10 10" refX="10" refY="5"
     markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 9 5 1 9" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></marker>
     <symbol id="page-map-lock" viewBox="0 0 24 24"><path d="${esc(IconLibrary.get('lock').path)}" fill="none"
      stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></symbol>
     </defs><g data-map-wires></g><g data-map-draft-wire></g></svg>
    <div class="page-map-wire-controls" data-map-wire-controls role="group" aria-labelledby="page-map-wire-type page-map-wire-title" hidden>
     <span id="page-map-wire-type" data-map-wire-heading></span>
     <strong id="page-map-wire-title" data-map-wire-title></strong>
     <label>${studioT('Kliktype')} <select data-map-gesture>${DevicePages.navigationGestures.map(gesture=>
      `<option value="${gesture}">${studioT(pageMapGestureLabels[gesture])}</option>`).join('')}</select></label>
     <button type="button" data-map-edit-action hidden>${studioT('Knopactie bewerken')}</button>
     <button type="button" data-map-pin aria-label="${esc(studioT('PIN-scherm op verbinding'))}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#page-map-lock"/></svg><span>${studioT('PIN-scherm')}</span>
     </button>
     <button type="button" class="danger" data-map-unlink>
      <span aria-hidden="true">${studioTrashIcon()}</span><span>${studioT('Verbinding verwijderen')}</span>
     </button>
    </div>
    ${p.pages.map((pg,index)=>`<article class="page-map-node ${pg===selected?'selected':''}"
      data-map-page="${esc(pg.id)}" data-map-enabled="${pg.enabled}" style="margin-left:${points[index].x}px;margin-top:${points[index].y}px">
      <button class="page-map-node-heading" type="button" data-map-heading aria-pressed="${pg===selected}">
       <strong>${esc(pg.name)}</strong>
       ${!pg.enabled?`<small>${studioT('Uitgeschakeld')}</small>`:''}
      </button>
      ${pg===selected?`<button type="button" class="page-map-remove quiet danger" data-action="remove-page"
       data-value="${esc(pg.id)}" aria-label="${esc(removeLabel)}" title="${esc(removeTitle)}" ${removable?'':'disabled'}>
       <span aria-hidden="true">${svg('trash')}</span></button>`:''}
      ${pageMapPreview(p,pg)}
      ${DevicePages.isSwitch(state,pg)?`<small class="page-map-switch-label">${studioT('Onderdelen wisselen')}</small>`:`<label class="page-map-start" data-map-start>
       <input type="radio" name="panel-start-page" aria-label="${esc(studioT('Startpagina')+' · '+pg.name)}"
        ${pg===DevicePages.startPage(p,state)?'checked':''} ${pg.enabled?'':'disabled'}>
       <span>${studioT('Startpagina')}</span>
      </label>`}
      ${pg.devices?.length||pg.incidentCategories?.length||DevicePages.pageKind(state,pg)==='waste'?`<button type="button" class="page-map-devices" data-map-devices>${studioT('Bewerken')}</button>`:''}
     </article>`).join('')}
   </div>
  </div>
 </section>`;
}

function pageMapPoint(surface,element){
 const box=element.getBoundingClientRect();
 return {x:box.left-surface.left+box.width/2,y:box.top-surface.top+box.height/2};
}

function pageMapAnchor(surface,destination,from){
 const box=destination.getBoundingClientRect();
 const left=box.left-surface.left,top=box.top-surface.top;
 const right=left+box.width,bottom=top+box.height;
 const middleX=(left+right)/2,middleY=(top+bottom)/2;
 const anchors=[
  {x:middleX,y:top},{x:right,y:middleY},{x:middleX,y:bottom},{x:left,y:middleY},
  {x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom},
 ];
 const distance=point=>(point.x-from.x)**2+(point.y-from.y)**2;
 return anchors.reduce((nearest,anchor)=>distance(anchor)<distance(nearest)?anchor:nearest);
}

/** Finds the library design that owns a button's configured actions. */
function pageMapButtonDesign(p,page,button){
 const template=DevicePages.resolve(state,page.templateId);
 const layout=DevicePages.designTemplate(template?.kind)?template:page;
 const index=DevicePages.navigationKeys(p).indexOf(Number(button));
 return index<2?{id:layout.screen,kind:'screens'}:{id:layout.modules[(index-2)>>1],kind:'modules'};
}

/** Resolves existing switch-card destinations set by a library button action. */
function configuredPageMapLinks(p,page,button,navigation){
 if(!page.enabled)return [];
 const design=pageMapButtonDesign(p,page,button);
 const face=design.kind==='screens'?screen(design.id)?.mainButtons:moduleBy(design.id);
 return DevicePages.navigationGestures.flatMap(gesture=>{
  if(navigation?.gesture===gesture)return [];
  const target=DevicePages.switchTarget(state,p,page,button,gesture,ButtonFaces.action(face,(Number(button)-1)%2,gesture));
  return target?[{page:target.id,gesture,configured:true}]:[];
 });
}

/** Reads a card or button rectangle in canvas coordinates. */
function pageMapBounds(surface,element){
 const box=element.getBoundingClientRect();
 return {left:box.left-surface.left,right:box.right-surface.left,
  top:box.top-surface.top,bottom:box.bottom-surface.top};
}

const pageMapLaneGap=8;
const pageMapRouteInset=12;

/** Checks the open length of an orthogonal segment against cards and parallel lanes. */
function pageMapSegmentFree(a,b,boxes,used,gap=pageMapLaneGap){
 const horizontal=a.y===b.y;
 const start=horizontal?a.x:a.y,end=horizontal?b.x:b.y;
 const low=Math.min(start,end),high=Math.max(start,end),lane=horizontal?a.y:a.x;
 if(low===high)return true;
 for(const box of boxes){
  const blocks=horizontal
   ?lane>box.top&&lane<box.bottom&&high>box.left&&low<box.right
   :lane>box.left&&lane<box.right&&high>box.top&&low<box.bottom;
  if(blocks)return false;
 }
 for(const [offset,intervals] of used[horizontal?'y':'x']){
  if(Math.abs(lane-offset)>=gap)continue;
  if(intervals.some(([near,far])=>high>near&&low<far))return false;
 }
 return true;
}

/** Reserves the straight runs of an arrow, leaving perpendicular crossings available. */
function pageMapReserve(points,used){
 for(let index=1;index<points.length;index++){
  const a=points[index-1],b=points[index];
  if(a.x===b.x&&a.y===b.y)continue;
  const horizontal=a.y===b.y;
  if(!horizontal&&a.x!==b.x)continue;
  const lanes=used[horizontal?'y':'x'],coordinate=horizontal?a.y:a.x;
  const first=horizontal?a.x:a.y,last=horizontal?b.x:b.y;
  if(!lanes.has(coordinate))lanes.set(coordinate,[]);
  lanes.get(coordinate).push([Math.min(first,last),Math.max(first,last)]);
 }
}

/** Produces spaced attachment points along one side of the destination card. */
function pageMapPorts(target,from){
 const ports=[];
 for(const side of ['left','right','top','bottom']){
  const vertical=side==='left'||side==='right';
  const low=(vertical?target.top:target.left)+pageMapRouteInset;
  const high=(vertical?target.bottom:target.right)-pageMapRouteInset;
  const preferred=Math.min(high,Math.max(low,vertical?from.y:from.x));
  const outward=(side==='left'||side==='top'?-1:1)*pageMapLaneGap;
  const positions=[preferred];
  for(let offset=pageMapLaneGap;offset<=high-low;offset+=pageMapLaneGap){
   if(preferred-offset>=low)positions.push(preferred-offset);
   if(preferred+offset<=high)positions.push(preferred+offset);
  }
  for(const [index,coordinate] of positions.entries()){
   const edge=vertical?{x:target[side],y:coordinate}:{x:coordinate,y:target[side]};
   const outer=vertical?{x:edge.x+outward,y:edge.y}:{x:edge.x,y:edge.y+outward};
   ports.push({edge,outer,index});
  }
 }
 return ports;
}

/** Finds an orthogonal path through waypoints when a short route cannot fit. */
function pageMapDetour(starts,entrances,lanes,free){
 if(!starts.length||!entrances.length)return null;
 const x=[...new Set([...lanes.x,...starts.map(port=>port.outer.x),...entrances.map(port=>port.outer.x)])].sort((a,b)=>a-b);
 const y=[...new Set([...lanes.y,...starts.map(port=>port.outer.y),...entrances.map(port=>port.outer.y)])].sort((a,b)=>a-b);
 const index=point=>y.indexOf(point.y)*x.length+x.indexOf(point.x);
 const destination=new Map(entrances.map(port=>[index(port.outer),port.edge]));
 const queue=[],visited=new Set(),previous=new Map(),origins=new Map();
 for(const start of starts){
  const key=index(start.outer);
  queue.push(key);
  visited.add(key);
  origins.set(key,start.edge);
 }
 for(let step=0;step<queue.length;step++){
  const key=queue[step],column=key%x.length,row=Math.floor(key/x.length);
  const point={x:x[column],y:y[row]};
  if(destination.has(key)){
   const path=[destination.get(key),point];
   let current=key;
   while(previous.has(current)){
    current=previous.get(current);
    path.push({x:x[current%x.length],y:y[Math.floor(current/x.length)]});
   }
   path.push(origins.get(current));
   return path.reverse();
  }
  for(const [nextColumn,nextRow] of [[column-1,row],[column+1,row],[column,row-1],[column,row+1]]){
   if(nextColumn<0||nextColumn>=x.length||nextRow<0||nextRow>=y.length)continue;
   const next=nextRow*x.length+nextColumn;
   if(visited.has(next)||!free(point,{x:x[nextColumn],y:y[nextRow]}))continue;
   visited.add(next);
   previous.set(next,key);
   queue.push(next);
  }
 }
 return null;
}

/** Separates parallel runs while picking short routes between page cards. */
function pageMapRoute(from,source,target,boxes,lanes,used={x:new Map(),y:new Map()},gap=pageMapLaneGap){
 const fits=point=>!lanes.bounds||(point.x>=3&&point.y>=3&&
  point.x<=lanes.bounds.width-3&&point.y<=lanes.bounds.height-3);
 const free=(a,b)=>fits(a)&&fits(b)&&pageMapSegmentFree(a,b,boxes,used,gap);
 const startPorts=['left','right'].map(side=>({
  edge:{x:source[side],y:from.y},outer:{x:source[side]+(side==='left'?-gap:gap),y:from.y},
 })).filter(({edge,outer})=>pageMapSegmentFree(from,edge,[],used,gap)&&free(edge,outer));
 const entrances=pageMapPorts(target,from).filter(({edge,outer})=>free(outer,edge));
 const candidates={
  x:new Set([...lanes.x,...[...used.x.keys()].flatMap(value=>[value-gap,value+gap])]),
  y:new Set([...lanes.y,...[...used.y.keys()].flatMap(value=>[value-gap,value+gap])]),
 };
 let best,bestCost=Infinity;
 for(const start of startPorts){
  for(const entrance of entrances){
   if(entrance.index>4)continue;
   const a=start.outer,b=entrance.outer;
   const lead=2*Math.abs(from.x-start.edge.x)+Math.abs(entrance.index)*2;
   if(lead+Math.abs(a.x-b.x)+Math.abs(a.y-b.y)>=bestCost)continue;
   for(const axis of ['x','y']){
    const cross=axis==='x'?'y':'x';
    for(const lane of [a[axis],b[axis],...candidates[axis]]){
     const first=axis==='x'?{x:lane,y:a.y}:{x:a.x,y:lane};
     const second=axis==='x'?{x:lane,y:b.y}:{x:b.x,y:lane};
     const cost=lead+Math.abs(a[axis]-lane)+Math.abs(b[axis]-lane)+Math.abs(a[cross]-b[cross])+
      16*(Number(a[axis]!==lane)+Number(b[axis]!==lane));
     if(cost>=bestCost||!free(a,first)||!free(first,second)||!free(second,b))continue;
     bestCost=cost;
     best=[start.edge,a,first,second,b,entrance.edge];
    }
   }
  }
 }
 const points=best??pageMapDetour(startPorts,entrances,candidates,free);
 return points?.filter((point,index)=>!index||point.x!==points[index-1].x||point.y!==points[index-1].y);
}

/** Opens space locally between crowded cards in the canvas, without changing the saved design. */
function pageMapOpenGaps(board,surface,nodes,gap){
 const placed=[];
 for(const {node,box} of [...nodes.values()].sort((a,b)=>a.box.top-b.box.top||a.box.left-b.box.left)){
  const width=box.right-box.left,height=box.bottom-box.top;
  let left=Math.max(gap,box.left),top=Math.max(gap,box.top);
  let other;
  while((other=placed.find(card=>left<card.right+gap&&left+width+gap>card.left&&
   top<card.bottom+gap&&top+height+gap>card.top))){
   const dx=other.right+gap-left,dy=other.bottom+gap-top;
   if(dx<=dy)left+=dx;
   else top+=dy;
  }
  node.style.marginLeft=left+'px';
  node.style.marginTop=top+'px';
  placed.push({left,top,right:left+width,bottom:top+height});
 }
 board.style.width=Math.max(surface.width,...placed.map(box=>box.right+gap))+'px';
}

/** Keeps an exceptional link selectable without sharing the direction of any straight run. */
function pageMapOpenCurve(from,target,curves){
 const end={x:target.left,y:Math.min(target.bottom-12,Math.max(target.top+12,from.y))};
 let bend,slopeA,slopeB;
 for(let offset=13;;offset+=7){
  bend={x:(from.x+end.x)/2+offset,y:Math.min(from.y,end.y)-offset-offset*offset/20};
  slopeA=(bend.y-from.y)/(bend.x-from.x);
  slopeB=(end.y-bend.y)/(end.x-bend.x);
  if(slopeA&&slopeB&&Number.isFinite(slopeA)&&Number.isFinite(slopeB)&&
   !curves.has(slopeA)&&!curves.has(slopeB))break;
 }
 curves.add(slopeA);
 curves.add(slopeB);
 return [from,bend,end];
}

/** Rounds right-angle turns without changing the route’s endpoints. */
function pageMapRoundedPath(points){
 let d=`M ${points[0].x} ${points[0].y}`;
 for(let index=1;index<points.length-1;index++){
  const previous=points[index-1],point=points[index],next=points[index+1];
  if(previous.x===next.x||previous.y===next.y){
   d+=` L ${point.x} ${point.y}`;
   continue;
  }
  const before=Math.hypot(previous.x-point.x,previous.y-point.y);
  const after=Math.hypot(next.x-point.x,next.y-point.y);
  const radius=Math.min(6,before/2,after/2);
  const entryX=point.x+(previous.x-point.x)*radius/before,entryY=point.y+(previous.y-point.y)*radius/before;
  const exitX=point.x+(next.x-point.x)*radius/after,exitY=point.y+(next.y-point.y)*radius/after;
  d+=` L ${entryX} ${entryY} Q ${point.x} ${point.y} ${exitX} ${exitY}`;
 }
 const end=points.at(-1);
 return `${d} L ${end.x} ${end.y}`;
}

/** Shows the settings affordance at the actual midpoint of the visible route. */
function positionPageMapWireBadges(layer){
 for(const badge of layer.querySelectorAll('.page-map-wire-badge')){
  const path=pageMapWirePath(badge.parentElement);
  const point=path.getPointAtLength(path.getTotalLength()*Number(badge.dataset.position));
  badge.setAttribute('transform',`translate(${point.x} ${point.y})`);
 }
}

/** Draws an in-progress connection without rerouting the saved connections. */
function pageMapDraftWire(board,temporary){
 const layer=board.querySelector('[data-map-draft-wire]');
 if(!temporary){layer.innerHTML='';return;}
 const surface=board.getBoundingClientRect(),from=pageMapPoint(surface,temporary.port);
 const to=temporary.target?pageMapAnchor(surface,temporary.target,from):
  {x:temporary.x-surface.left,y:temporary.y-surface.top};
 layer.innerHTML=`<path class="page-map-wire-line" d="M ${from.x} ${from.y} L ${to.x} ${to.y}" marker-end="url(#page-map-arrow)"/>`;
}

/** Names the route and any modifiers that explain its colour or line style. */
function pageMapWireType({replacement,returnsToStart,inactive,link}){
 const kind=replacement?'Onderdelen wisselen':returnsToStart?'Naar startpagina':'Paginaverbinding';
 const labels=[kind];
 if(link.configured)labels.push('Knopactie');
 if(link.pin)labels.push('PIN-scherm');
 if(inactive)labels.push('Knoppositie bezet');
 return {
  title:labels.map(label=>studioT(label)).join(' · '),
  tone:link.pin?'pin':inactive?'inactive':replacement?'switch':'page',
 };
}

/** Renders the map’s routes, using the same geometry for display and pointer interaction. */
function pageMapWires(board,room=0){
 const p=state.panels.find(item=>item.id===board.dataset.pageMap);
 const surface=board.getBoundingClientRect();
 const nodes=new Map([...board.querySelectorAll('[data-map-page]')].map(node=>
  [node.dataset.mapPage,{node,box:pageMapBounds(surface,node)}]));
 const boxes=[...nodes.values()].map(item=>item.box);
 const lanes={
  bounds:surface,
  x:new Set(boxes.flatMap(box=>[box.left-12,box.left-24,box.right+12,box.right+24]).filter(x=>x>=3&&x<=surface.width-3)),
  y:new Set(boxes.flatMap(box=>[box.top-12,box.top-24,box.bottom+12,box.bottom+24]).filter(y=>y>=3&&y<=surface.height-3)),
 };
 const startPage=DevicePages.startPage(p,state);
 const canHaveConfiguredLinks=p.pages.some(page=>DevicePages.isSwitch(state,page));
 const hasLinks=canHaveConfiguredLinks||p.pages.some(page=>Object.keys(page.navigation??{}).length);
 if(room===0&&hasLinks&&boxes.some((box,index)=>boxes.slice(0,index).some(other=>
  box.left<other.right+pageMapLaneGap&&box.right+pageMapLaneGap>other.left&&
  box.top<other.bottom+pageMapLaneGap&&box.bottom+pageMapLaneGap>other.top))){
  pageMapOpenGaps(board,surface,nodes,48);
  return pageMapWires(board,1);
 }
 const used={x:new Map(),y:new Map()},curves=new Set();
 let paths='',protectedPaths='';
 for(const pg of p.pages){
  const source=nodes.get(pg.id);
  for(const port of source.node.querySelectorAll('[data-map-port]')){
   const button=port.dataset.mapPort;
   const navigation=DevicePages.navigationEntry(pg,button);
   const links=[navigation,...(canHaveConfiguredLinks?configuredPageMapLinks(p,pg,button,navigation):[])].filter(Boolean);
   if(!links.length)continue;
   const origin=pageMapPoint(surface,port);
   for(const [index,link] of links.entries()){
    let from={x:origin.x,y:origin.y+(index-(links.length-1)/2)*pageMapLaneGap};
    const destination=nodes.get(link.page);
    if(!destination)continue;
    const target=p.pages.find(item=>item.id===link.page);
    const replacement=DevicePages.switchConnection(state,pg,target);
    let points=pageMapRoute(from,source.box,destination.box,boxes,lanes,used);
    if(!points&&room<2){
     pageMapOpenGaps(board,surface,nodes,48*(room+1));
     return pageMapWires(board,room+1);
    }
    if(!points){
     for(const offset of [0,-4,4,-8,8]){
      const alternate={x:from.x,y:from.y+offset};
      points=pageMapRoute(alternate,source.box,destination.box,boxes,lanes,used,4);
      if(points){from=alternate;break;}
     }
    }
    const overflow=!points;
    if(overflow)points=pageMapOpenCurve(from,destination.box,curves);
    pageMapReserve([from,...points],used);
    const path=pageMapRoundedPath(points);
    const lead=`M ${from.x} ${from.y} L ${points[0].x} ${points[0].y}`;
    const inactive=link.templateButton&&!DevicePages.shortcutSlot(state,p,pg,button);
    const label=(replacement?studioT('Onderdelen wisselen')+' · ':'')+`${pg.name} · ${studioT('Knop')} ${button} → ${destination.node.querySelector('strong').textContent}`+
     (inactive?' · '+studioT('Knoppositie bezet'):'');
    const accessible=esc(label+' · '+studioT(pageMapGestureLabels[link.gesture])+(link.pin?' · '+studioT('PIN-scherm'):''));
    const wireClass=inactive?' page-map-wire-inactive':replacement?' page-map-wire-switch':'';
    const returnsToStart=!replacement&&target===startPage;
    const returnClass=returnsToStart?' page-map-wire-return':'';
    const type=pageMapWireType({replacement,returnsToStart,inactive,link});
    const pinClass=link.pin?' page-map-wire-pin':'';
    const title=link.configured?esc(label+' · '+studioT('Knopactie')):esc(label);
    const attributes=link.configured
     ?`data-map-configured-wire="${esc(pg.id)}" data-map-wire-gesture="${link.gesture}" class="page-map-configured-wire"`
     :`data-map-wire="${esc(pg.id)}"`;
    const active=pageMapWireSelected(board,pg.id,button,link.configured?link.gesture:undefined);
    const markup=`<g ${attributes} ${overflow?'data-map-wire-overflow':''} data-map-wire-button="${button}" data-map-wire-target="${esc(link.page)}"
     data-map-wire-type="${esc(type.title)}" data-map-wire-tone="${type.tone}"
     role="button" tabindex="0" aria-pressed="${active}" aria-label="${accessible}">
     <title>${title}</title>
     <path class="page-map-wire-line page-map-wire-lead${wireClass}${pinClass}" d="${lead}"/>
     <path class="page-map-wire-halo" d="${path}"/>
     <path class="page-map-wire-line${wireClass}${returnClass}${pinClass}" d="${path}" marker-end="url(#page-map-arrow)"/>
     <path class="page-map-wire-hit" d="${path}"/>
     <g class="page-map-wire-badge" data-position="${(index+1)/(links.length+1)}" aria-hidden="true">
      ${link.pin?`<g class="page-map-wire-lock"><circle r="20"/>
       <use href="#page-map-lock" x="-21" y="-21" width="42" height="42"/></g>`:
       `<g class="page-map-wire-settings"><circle r="12"/>
        <g transform="translate(-7 -7) scale(.58)" fill="none" stroke="currentColor" stroke-width="2">${icons.settings}</g>
       </g>`}
     </g>
    </g>`;
    if(link.pin)protectedPaths+=markup;
    else paths+=markup;
   }
  }
 }
 const layer=board.querySelector('[data-map-wires]');
 layer.innerHTML=paths+protectedPaths;
 positionPageMapWireBadges(layer);
}

/** Draws routes and restores any selection still present in the rendered map. */
function mountPageMap(){
 const board=$('[data-page-map]');
 if(!board)return;
 const viewport=board.parentElement;
 viewport.scrollLeft=pageMapViewport.get(board.dataset.pageMap)||0;
 viewport.addEventListener('scroll',()=>pageMapViewport.set(board.dataset.pageMap,viewport.scrollLeft),{passive:true});
 const mapPages=panel().pages;
 if(pageMapSource?.panel!==board.dataset.pageMap||!mapPages.some(pg=>pg.id===pageMapSource.page))pageMapSource=null;
 if(selectedPageMapWire?.panel!==board.dataset.pageMap)selectedPageMapWire=null;
 pageMapWires(board);
 paintPageMapSource(board);
}

function pageMapWirePath(wire){
 return wire.querySelector('.page-map-wire-hit')||wire.querySelector('.page-map-wire-line');
}

function positionPageMapWireControls(board,controls,wire){
 const path=pageMapWirePath(wire);
 const point=path.getPointAtLength(path.getTotalLength()*(selectedPageMapWire.along??0.5));
 const surface=board.getBoundingClientRect(),viewport=board.parentElement.getBoundingClientRect();
 const gap=8;
 const left=Math.max(0,viewport.left-surface.left)+gap;
 const right=Math.min(surface.width,viewport.right-surface.left)-controls.offsetWidth-gap;
 const top=Math.max(0,-surface.top)+gap;
 const bottom=Math.min(surface.height,window.innerHeight-surface.top)-controls.offsetHeight-gap;
 const above=point.y-controls.offsetHeight-gap;
 controls.style.left=Math.max(left,Math.min(right,point.x-controls.offsetWidth/2))+'px';
 controls.style.top=Math.max(top,Math.min(bottom,above>=top?above:point.y+gap))+'px';
}

/** Highlights the active route and keeps the existing connection controls in sync. */
function paintPageMapSource(board){
 const p=panel(),source=pageMapSource;
 const map=board.closest('.page-map');
 const sourcePage=p.pages.find(item=>item.id===source?.page);
 const controls=board.querySelector('[data-map-wire-controls]');
 let activeWire;
 const focusedTargets=new Set();
 for(const wire of board.querySelectorAll('[data-map-wire-target]')){
  const {mapWire,mapConfiguredWire,mapWireButton,mapWireTarget,mapWireGesture}=wire.dataset;
  const from=mapWire??mapConfiguredWire;
  const active=pageMapWireSelected(board,from,mapWireButton,mapWireGesture);
  const fromPort=source?.page===from&&source?.button===mapWireButton;
  wire.setAttribute('aria-pressed',String(active));
  wire.toggleAttribute('data-map-route-active',active||fromPort);
  if(active)activeWire=wire;
  if(active||fromPort)focusedTargets.add(mapWireTarget);
 }
 if(!activeWire)selectedPageMapWire=null;
 board.toggleAttribute('data-map-route-focus',focusedTargets.size>0);
 for(const node of board.querySelectorAll('[data-map-page]')){
  const id=node.dataset.mapPage;
  node.toggleAttribute('data-map-route-destination',focusedTargets.has(id));
  for(const port of node.querySelectorAll('[data-map-port]')){
   const active=source?.page===id&&source.button===port.dataset.mapPort;
   port.setAttribute('aria-pressed',String(active));
   const route=selectedPageMapWire;
   port.toggleAttribute('data-map-route-origin',active||route?.page===id&&route.button===port.dataset.mapPort);
  }
 }
 controls.hidden=!activeWire;
 if(activeWire){
  const {mapConfiguredWire,mapWireTarget,mapWireType,mapWireTone}=activeWire.dataset;
  const configured=mapConfiguredWire!==undefined;
  const selected=p.pages.find(item=>item.id===selectedPageMapWire.page);
  const destination=p.pages.find(item=>item.id===mapWireTarget);
  const link=configured?null:DevicePages.navigationEntry(selected,selectedPageMapWire.button);
  controls.querySelector('[data-map-wire-heading]').textContent=mapWireType;
  controls.dataset.mapWireTone=mapWireTone;
  controls.querySelector('[data-map-wire-title]').textContent=`${selected.name} → ${destination.name}`;
  controls.querySelector('[data-map-edit-action]').hidden=!configured;
  controls.querySelector('[data-map-unlink]').hidden=configured;
  const select=controls.querySelector('select');
  select.value=configured?selectedPageMapWire.gesture:link.gesture;
  select.disabled=configured||link.templateButton===true;
  const pin=controls.querySelector('[data-map-pin]');
  pin.hidden=configured||DevicePages.isSwitch(state,destination)||!!DevicePages.listFor(state,selected)||
   ['switch','incidents'].includes(DevicePages.pageKind(state,selected));
  pin.setAttribute('aria-pressed',String(!!link?.pin));
  positionPageMapWireControls(board,controls,activeWire);
 }
 const linkTemplate=map.querySelector('[data-map-link-template]');
 if(linkTemplate)linkTemplate.hidden=!(sourcePage?.enabled&&p.pages.length<15&&
  DevicePages.shortcutSlot(state,p,sourcePage,source.button));
 map.querySelector('[data-map-status]').textContent=sourcePage?studioT('Kies een bestemmingspagina voor ⟦0⟧.',{0:sourcePage.name}):'';
}

/** Selects a route and opens its connection type and available actions. */
function selectPageMapWire(board,wire,event){
 pageMapSource=null;
 const path=pageMapWirePath(wire);
 const length=path.getTotalLength();
 let along=Number(wire.querySelector('.page-map-wire-badge').dataset.position);
 if(event?.detail&&length){
  const surface=board.getBoundingClientRect();
  const x=event.clientX-surface.left,y=event.clientY-surface.top;
  let best=Infinity;
  for(let step=0;step<=24;step++){
   const point=path.getPointAtLength(length*step/24);
   const distance=(x-point.x)**2+(y-point.y)**2;
   if(distance<best){best=distance;along=step/24;}
  }
 }
 const {mapWire,mapConfiguredWire,mapWireButton,mapWireGesture}=wire.dataset;
 selectedPageMapWire={panel:board.dataset.pageMap,page:mapWire??mapConfiguredWire,
  button:mapWireButton,gesture:mapWireGesture,along};
 paintPageMapSource(board);
}

/** Opens the existing library editor for an arrow created by a button action. */
function openConfiguredPageMapWire(wire){
 const p=panel(),source=p.pages.find(page=>page.id===wire.dataset.mapConfiguredWire);
 if(!source)return;
 const button=Number(wire.dataset.mapWireButton),side=(button-1)%2;
 const {id,kind}=pageMapButtonDesign(p,source,button);
 if(!id)return;
 editDesign(id,kind);
 if(kind==='screens'){
  editor.editMainButtons=true;
  editor.mainButtonSide=side;
 }else editor.moduleSide=side;
 const gesture=wire.dataset.mapWireGesture;
 redrawEditorAt(`[data-button-action-mode="${gesture==='click'?side:side+'-'+gesture}"]`);
}

function clearPageMapWire(board){
 if(!selectedPageMapWire)return;
 selectedPageMapWire=null;
 if(board)paintPageMapSource(board);
}

/** Edits the PIN instance on the currently selected connection. */
function openPageMapPin(){
 const button=selectedPageMapWire?.button;
 const page=panel().pages.find(item=>item.id===selectedPageMapWire?.page);
 const link=DevicePages.navigationEntry(page,button);
 if(!link)return;
 const destination=panel().pages.find(item=>item.id===link.page);
 const subtitle=destination?`${page.name} → ${destination.name}`:page.name;
 const templates=(state.pageTemplates||[]).filter(template=>template.kind==='pin');
 const title=studioT('PIN-scherm op verbinding');
 if(!templates.length){
  modal(title,subtitle,`<p>${studioT('Maak eerst een PIN-scherm in Bibliotheek → Pagina’s / sjablonen.')}</p>`,
   `<button data-action="close">${studioT('Sluiten')}</button>`);
  return;
 }
 modal(title,subtitle,`<form id="wire-pin-form">
  ${pageTemplateField('PIN-scherm',`<select name="template">${pageTemplateOptions(templates,link.pin?.templateId)}</select>`)}
  <div data-pin-connection-options>
   <p class="configuration-hint">${studioT('Beheer de namen en pincodes onder Paneelinstellingen. De naam van het volgende scherm verschijnt automatisch boven de invoer.')}</p>
   <div data-pin-connection-preview></div>
  </div>
  <p class="field-error" role="alert" hidden></p>
 </form>`,`<button data-action="close">${studioT('Annuleren')}</button>
 <button type="submit" class="primary" form="wire-pin-form">${studioT('Bewaren')}</button>`);
 const form=$('#wire-pin-form');
 const picker=form.elements.namedItem('template');
 const options=form.querySelector('[data-pin-connection-options]');
 const preview=form.querySelector('[data-pin-connection-preview]');
 const error=form.querySelector('[role="alert"]');
 const updateSelection=()=>{
  const template=templates.find(item=>item.id===picker.value);
  options.hidden=!template;
  const settings=panel().pinSettings;
  preview.innerHTML=template?pinTemplatePreview(template,destination?.name,settings?.instruction,DevicePages.panelPinLength(settings)):'';
  error.hidden=true;
 };
 picker.addEventListener('change',updateSelection);
 updateSelection();
 form.addEventListener('submit',event=>{
  event.preventDefault();
  const templateId=new FormData(form).get('template');
  const {pin,...route}=link;
  page.navigation[button]=templateId?{...route,pin:{...pin,templateId}}:route;
  closeModal();
  mark();
  render();
 });
}

/** Edits or removes a direct navigation link through the existing save route. */
function updatePageMapWire(gesture){
 if(selectedPageMapWire?.gesture)return;
 const button=selectedPageMapWire?.button;
 const page=panel().pages.find(item=>item.id===selectedPageMapWire?.page);
 const link=DevicePages.navigationEntry(page,button);
 if(!link)return;
 if(gesture){
  if(link.templateButton)return;
  page.navigation[button]={...link,gesture};
 }else{
  delete page.navigation[button];
  if(!Object.keys(page.navigation).length)delete page.navigation;
  selectedPageMapWire=null;
 }
 mark();
 render();
 const map=$('.page-map');
 map?.querySelector(gesture?'[data-map-gesture]':'.page-map-scroll').focus({preventScroll:true});
}

function linkPageMap(source,destination){
 const p=panel();
 const from=p.pages.find(item=>item.id===source?.page);
 const to=p.pages.find(item=>item.id===destination&&item.enabled);
 if(!DevicePages.canConnect(state,from,to))return false;
 const shortcut=DevicePages.resolve(state,to.templateId)&&DevicePages.shortcutSlot(state,p,from,source.button);
 const previous=DevicePages.navigationEntry(from,source.button);
 if(!shortcut&&!DevicePages.designTemplate(DevicePages.pageKind(state,from))&&(!previous||previous.templateButton))return false;
 const gesture=shortcut||previous?.templateButton?'click':previous?.gesture??'click';
 (from.navigation??={})[source.button]={page:to.id,gesture,...(shortcut?{templateButton:true}:{})};
 selectedPageMapWire={panel:p.id,page:from.id,button:source.button};
 pageMapSource=null;
 mark();
 render();
 return true;
}

/** Counts crossings between projected links and uses route length to break ties. */
function pageMapLayoutScore(layout,links){
 const projected=links.map(({from,to,x,y,targetX,targetY})=>{
  const source=layout.get(from),target=layout.get(to);
  return {a:{x:source.x+x,y:source.y+y},b:{x:target.x+targetX,y:target.y+targetY}};
 });
 const side=(a,b,c)=>Math.sign((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x));
 let crossings=0,length=0;
 for(const [index,{a,b}] of projected.entries()){
  length+=Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  for(let previous=0;previous<index;previous++){
   const {a:c,b:d}=projected[previous];
   if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)crossings++;
  }
 }
 return {crossings,length};
}

/** Places linked cards near the start page, then tries local swaps to reduce crossings. */
function pageMapArrangement(cards,links,start){
 const connected=new Map(cards.map(card=>[card.id,[]]));
 for(const {from,to} of links)connected.get(from).push(to);
 const order=[],seen=new Set();
 const add=id=>{if(connected.has(id)&&!seen.has(id)){seen.add(id);order.push(id);}};
 for(const id of [start,...connected.keys()]){
  const first=order.length;
  add(id);
  for(let index=first;index<order.length;index++)connected.get(order[index]).forEach(add);
 }
 const columnWidth=Math.max(...cards.map(card=>card.width))+100;
 const rowHeight=Math.max(...cards.map(card=>card.height))+108;
 const layout=ids=>new Map(ids.map((id,index)=>[id,{
  x:28+index%pageMapColumns*columnWidth,y:26+Math.floor(index/pageMapColumns)*rowHeight,
 }]));
 let positions=layout(order),score=pageMapLayoutScore(positions,links);
 for(let pass=0;pass<2;pass++){
  let improved=false;
  for(let index=1;index<order.length-1;index++){
   [order[index],order[index+1]]=[order[index+1],order[index]];
   const candidate=layout(order),next=pageMapLayoutScore(candidate,links);
   if(next.crossings<score.crossings||(next.crossings===score.crossings&&next.length<score.length)){
    positions=candidate;
    score=next;
    improved=true;
   }else [order[index],order[index+1]]=[order[index+1],order[index]];
  }
  if(!improved)break;
 }
 return positions;
}

/** Saves the new visual coordinates through the same save route as dragging a card. */
function arrangePageMap(board){
 const p=panel();
 const cards=[...board.querySelectorAll('[data-map-page]')].map(node=>({
  id:node.dataset.mapPage,width:node.offsetWidth,height:node.offsetHeight,node,
 }));
 const byId=new Map(cards.map(card=>[card.id,card]));
 const links=[...board.querySelectorAll('[data-map-wire-target]')].flatMap(wire=>{
  const {mapWire,mapConfiguredWire,mapWireButton,mapWireTarget:to}=wire.dataset;
  const from=mapWire??mapConfiguredWire,source=byId.get(from),target=byId.get(to);
  if(!source||!target||from===to)return [];
  const port=[...source.node.querySelectorAll('[data-map-port]')].find(item=>item.dataset.mapPort===mapWireButton);
  if(!port)return [];
  const point=pageMapPoint(source.node.getBoundingClientRect(),port);
  return [{from,to,x:point.x,y:point.y,targetX:target.width/2,targetY:target.height/2}];
 });
 const positions=pageMapArrangement(cards,links,DevicePages.startPage(p,state)?.id);
 let changed=false;
 for(const [index,pg] of p.pages.entries()){
  const previous=pageMapPosition(pg,index),position=positions.get(pg.id);
  if(previous.x===position.x&&previous.y===position.y)continue;
  pg.canvasPosition=position;
  changed=true;
 }
 pageMapSource=null;
 if(changed){
  pageMapViewport.set(p.id,0);
  persist();
  render();
  $('[data-map-arrange]')?.focus({preventScroll:true});
 }else paintPageMapSource(board);
}

function pageMapTemplatePosition(board){
 const surface=board.getBoundingClientRect(),viewport=board.parentElement.getBoundingClientRect();
 const cards=[...board.querySelectorAll('[data-map-page]')].map(node=>node.getBoundingClientRect());
 const width=Math.max(...cards.map(card=>card.width),230),height=Math.max(...cards.map(card=>card.height),70);
 const gap=16;
 const center={
  x:mapNumber((Math.max(0,viewport.left)+Math.min(window.innerWidth,viewport.right)-width)/2-surface.left),
  y:mapNumber((Math.max(0,viewport.top)+Math.min(window.innerHeight,viewport.bottom)-height)/2-surface.top),
 };
 const boxes=cards.map(card=>({left:card.left-surface.left,right:card.right-surface.left,
  top:card.top-surface.top,bottom:card.bottom-surface.top}));
 const xs=new Set([center.x,...boxes.flatMap(box=>[mapNumber(box.left-width-gap),mapNumber(box.right+gap)])]);
 const ys=new Set([center.y,...boxes.flatMap(box=>[mapNumber(box.top-height-gap),mapNumber(box.bottom+gap)])]);
 let position=center,distance=Infinity;
 for(const x of xs)for(const y of ys){
  const score=(x-center.x)**2+(y-center.y)**2;
  if(score>=distance||boxes.some(box=>x<box.right+gap&&x+width>box.left-gap&&
    y<box.bottom+gap&&y+height>box.top-gap))continue;
  position={x,y};
  distance=score;
 }
 return position;
}

/** Adds a library page to the design, optionally linking it to a button. */
function openPageMapTemplatePicker(shortcutSource){
 const board=$('[data-page-map]'),target=panel();
 if(!board||target.pages.length>=15)return;
 const chargers=new Set(DevicePages.chargerDevices(catalog).map(device=>device.id));
 const source=shortcutSource&&target.pages.find(pg=>pg.id===shortcutSource.page);
 if(shortcutSource&&(!source?.enabled||!DevicePages.shortcutSlot(state,target,source,shortcutSource.button)))return;
 const templates=(state.pageTemplates||[]).filter(template=>
  template.kind!=='pin'&&(!source||DevicePages.canConnect(state,source,{templateId:template.id,enabled:true}))&&
  (template.kind==='switch'?DevicePages.switchFits(template,target):
   template.kind!=='charger'||chargers.has(template.device)&&previewFirmwareSupports(target,DevicePages.CHARGER_BUILD)));
 if(!templates.length)return;
 const cards=templates.map(template=>`<div class="page-map-template-choice">
  <div class="page-map-template-preview" inert>${pageTemplatePreview(template)}</div>
  <strong aria-hidden="true">${esc(template.name)}</strong>
  <button type="button" data-map-template-choice="${esc(template.id)}" aria-label="${esc(template.name)}"></button>
 </div>`).join('');
 modal(studioT(source?'Sjabloon koppelen':'Pagina / sjabloon toevoegen'),target.name,`<div class="page-map-template-choices">${cards}</div>
  <p role="alert" data-map-template-error></p>`,
  `<button type="button" data-action="close">${studioT('Annuleren')}</button>`);
 const dialog=$('#modal');
 dialog.querySelector('.page-map-template-choices').addEventListener('click',async event=>{
  const button=event.target.closest('[data-map-template-choice]');
  if(!button||panel()!==target)return;
  const template=DevicePages.resolve(state,button.dataset.mapTemplateChoice);
  if(!template)return;
  const position=pageMapTemplatePosition($('[data-page-map]'));
  const place=()=>{
   try{placeTemplatePage(target,template,{position,shortcutSource});}
   catch(error){dialog.querySelector('[data-map-template-error]').textContent=studioError(error.message);}
  };
  if(['fixed','switch','weather','energy','charger'].includes(template.kind))place();
  else if(template.kind==='waste')await openWithEditorCatalogue(button,place);
  else await openWithEditorCatalogue(button,()=>openPlacePageTemplate({templateId:template.id,position,shortcutSource}));
 });
}

document.addEventListener('change',event=>{
 const input=event.target.closest('[data-map-start] input');
 if(!input?.checked||input.disabled)return;
 const p=panel();
 const id=input.closest('[data-map-page]').dataset.mapPage;
 if(!p||!DevicePages.navigable(state,p).some(page=>page.id===id))return;
 p.startPageId=id;
 panelPreviewPages.delete(p.id);
 resetPreviewHistory(p,true);
 mark();
});

document.addEventListener('click',event=>{
 if(event.target.closest('[data-map-start]'))return;
 const map=event.target.closest('.page-map');
 const board=map?.querySelector('[data-page-map]');
 if(event.target.closest('[data-map-wire-controls]')){
  if(event.target.closest('[data-map-pin]'))openPageMapPin();
  if(event.target.closest('[data-map-unlink]'))updatePageMapWire();
  if(event.target.closest('[data-map-edit-action]')){
   const configured=board?.querySelector('[data-map-configured-wire][aria-pressed=true]');
   if(configured)openConfiguredPageMapWire(configured);
  }
  return;
 }
 const wire=event.target.closest('[data-map-wire-target]');
 if(wire&&board){
  selectPageMapWire(board,wire,event);
  wire.focus({preventScroll:true});
  return;
 }
 clearPageMapWire(board||$('[data-page-map]'));
 if(!board)return;
 if(event.target.closest('[data-map-arrange]')){
  arrangePageMap(board);
  return;
 }
 const linkTemplate=event.target.closest('[data-map-link-template]');
 if(linkTemplate){
  const source=pageMapSource;
  if(state.pageTemplates?.some(template=>template.kind==='charger'))
   void openWithEditorCatalogue(linkTemplate,()=>openPageMapTemplatePicker(source));
  else openPageMapTemplatePicker(source);
  return;
 }
 const node=event.target.closest('[data-map-page]');
 const id=node?.dataset.mapPage;
 const port=event.target.closest('[data-map-port]');
 const deviceEdit=event.target.closest('[data-map-devices]');
 if(event.target.closest('.page-map-remove'))return;
 if(deviceEdit){
  const target=panel().pages.find(item=>item.id===id);
  openWithEditorCatalogue(deviceEdit,()=>openPlacePageTemplate({templateId:target.templateId,existing:target}));
  return;
 }
 if(port){
  const source={panel:board.dataset.pageMap,page:id,button:port.dataset.mapPort};
  pageMapSource=pageMapSource?.page===id&&pageMapSource.button===source.button?null:source;
  paintPageMapSource(board);
 }else if(node&&event.target.closest('[data-map-heading]')){
  if(pageMapSource){
   if(!linkPageMap(pageMapSource,id))toast(studioT('Kies een actieve bestemmingspagina op hetzelfde paneel.'));
  }else selectPage(id);
 }else if(node&&!pageMapSource&&page().id!==id){
  selectPage(id);
 }
});

document.addEventListener('focusin',event=>{
 if(!selectedPageMapWire||event.target.closest('[data-map-wire-controls]'))return;
 const wire=event.target.closest('[data-map-wire-target][aria-pressed=true]');
 if(wire)return;
 const board=$('[data-page-map]');
 clearPageMapWire(board);
});

document.addEventListener('change',event=>{
 if(event.target.matches('[data-map-gesture]')&&DevicePages.navigationGestures.includes(event.target.value))
  updatePageMapWire(event.target.value);
});

document.addEventListener('keydown',event=>{
 const board=$('[data-page-map]');
 if(!board)return;
 const wire=event.target.closest('[data-map-wire-target]');
 if(wire&&['Enter',' '].includes(event.key)){
  event.preventDefault();
  selectPageMapWire(board,wire);
  board.querySelector('[data-map-edit-action]:not([hidden]),[data-map-gesture]:not(:disabled)')?.focus({preventScroll:true});
 }else if(wire?.matches('[data-map-wire][aria-pressed=true]')&&['Delete','Backspace'].includes(event.key)){
  event.preventDefault();
  updatePageMapWire();
 }else if(event.key==='Escape'&&(pageMapSource||selectedPageMapWire)){
  const restore=event.target.closest('[data-map-wire-controls]')&&board.querySelector('[data-map-wire-target][aria-pressed=true]');
  pageMapSource=null;
  selectedPageMapWire=null;
  paintPageMapSource(board);
  restore?.focus({preventScroll:true});
 }
});

document.addEventListener('pointerdown',event=>{
 const handle=event.target.closest('[data-map-port],[data-map-heading]');
 const node=handle?.closest('[data-map-page]');
 if(!node||event.button!==0||!event.isPrimary)return;
 const board=node.closest('[data-page-map]');
 clearPageMapWire(board);
 const pg=panel().pages.find(item=>item.id===node.dataset.mapPage);
 const port=handle.hasAttribute('data-map-port');
 const start={x:parseFloat(node.style.marginLeft),y:parseFloat(node.style.marginTop)};
 const startBounds=board.getBoundingClientRect();
 let moved=false,point=start,redraw;
 handle.setPointerCapture(event.pointerId);
 function move(next){
  if(next.pointerId!==event.pointerId||!board.isConnected)return;
  const bounds=board.getBoundingClientRect();
  const dx=next.clientX-event.clientX+startBounds.left-bounds.left;
  const dy=next.clientY-event.clientY+startBounds.top-bounds.top;
  if(!moved&&Math.hypot(dx,dy)<5)return;
  moved=true;
  if(port){
   const x=next.clientX,y=next.clientY;
   const target=document.elementFromPoint(x,y)?.closest('[data-map-page]');
   const validTarget=target!==node&&target?.dataset.mapEnabled==='true'&&board.contains(target);
   pageMapDraftWire(board,{port:handle,x,y,target:validTarget?target:null});
  }else{
   point={x:mapNumber(start.x+dx),y:mapNumber(start.y+dy)};
   node.style.marginLeft=point.x+'px';
   node.style.marginTop=point.y+'px';
   board.style.width=Math.max(board.offsetWidth,point.x+270)+'px';
   if(redraw===undefined)redraw=requestAnimationFrame(()=>{
    redraw=undefined;
    if(board.isConnected)pageMapWires(board,2);
   });
  }
 }
 function end(next){
  if(next.pointerId!==event.pointerId)return;
  if(redraw!==undefined)cancelAnimationFrame(redraw);
  document.removeEventListener('pointermove',move);
  document.removeEventListener('pointerup',end);
  document.removeEventListener('pointercancel',end);
  if(!moved||!board.isConnected)return;
  const stopClick=click=>{click.stopImmediatePropagation();click.preventDefault();};
  document.addEventListener('click',stopClick,{capture:true,once:true});
  setTimeout(()=>document.removeEventListener('click',stopClick,true),0);
  if(next.type==='pointerup'){
   if(port){
    const target=document.elementFromPoint(next.clientX,next.clientY)?.closest('[data-map-page]');
    if(linkPageMap({page:pg.id,button:handle.dataset.mapPort},target?.dataset.mapPage))return;
   }else{
    pg.canvasPosition=point;
    persist();
   }
  }else if(!port){
   node.style.marginLeft=start.x+'px';
   node.style.marginTop=start.y+'px';
  }
  pageMapDraftWire(board);
  pageMapWires(board);
  paintPageMapSource(board);
 }
 document.addEventListener('pointermove',move);
 document.addEventListener('pointerup',end);
 document.addEventListener('pointercancel',end);
});


/** Edits page-bound media destinations without loading live artwork into the editor. */
function editMediaImages(board,pg){
 const players=[...DevicePages.mediaDevices(catalog.devices,catalog.nativeHomeAssistant),...(catalog.localMedia||[])];
 const brokers=catalog.nativeHomeAssistant?[{brokerid:'home-assistant-mqtt',name:'Home Assistant'}]:
  (configuration?.brokers||[]).filter(b=>b.enabled&&!b.protected&&b.brokerid!=='homey');
 // Store only the exact topic and broker, never the received payload.
 const imageSource=(broker,topic)=>MqttModel.encode({broker,topic,type:'text',format:'plain',path:''});
 const rows=(pg.mediaImages||[]).map(item=>({...item}));
 const destinations=[['0','Hoofdscherm']];
 for(let i=0;i<board.count;i++)for(let side=0;side<2;side++)
  destinations.push([String(i*2+side+1),(i+1)+' · '+studioT(side?'Rechts':'Links')]);
 modal(studioT('Media-afbeelding'),pg.name,`<form id="media-images"><div data-rows></div>
  <button type="button" data-add>${studioT('Mediaspeler')}</button>
  <button type="button" data-add-image>${studioT('Dynamische afbeelding')} · MQTT</button>
  <p role="alert"></p></form>`,`<button data-action="close">${studioT('Annuleren')}</button>
  <button type="submit" class="primary" form="media-images">${studioT('Bewaren')}</button>`);
 const form=$('#media-images'),list=form.querySelector('[data-rows]'),error=form.querySelector('[role=alert]');
 const show=()=>{
  list.replaceChildren();
  rows.forEach((item,index)=>{
   const field=(title,key,choices)=>pageTemplateField(title,`<select required data-key="${key}">${choices.map(([id,label])=>
    `<option value="${esc(id)}" ${String(item[key])===id?'selected':''}>${esc(key==='source'?label:studioT(label))}</option>`).join('')}</select>`);
   const number=(title,key,max)=>pageTemplateField(title,`<input type="number" step="1" required min="${['width','height'].includes(key)?8:0}" max="${max}" data-key="${key}" value="${Number(item[key])}">`);
   const row=document.createElement('fieldset');
   const options=players.map(p=>[p.status,p.name]);
   if(!options.some(([id])=>id===item.source))options.unshift([item.source||'',studioT('Niet beschikbaar')]);
   const dynamic=item.preference==='mqtt';
   const config=dynamic?MqttModel.decode(item.source):null;
   const sourceFields=dynamic?
    pageTemplateField('MQTT-server',`<select required data-key="broker"><option value=""></option>${brokers.map(b=>
     `<option value="${esc(b.brokerid)}" ${b.brokerid===config.broker?'selected':''}>${esc(b.name||b.brokerid)}</option>`).join('')}</select>`)+
    pageTemplateField('Exact MQTT-topic',`<input required maxlength="500" data-key="topic" value="${esc(config.topic)}" placeholder="home/weather/image">`):
    field('Mediaspeler','source',options);
   row.innerHTML=`<legend>${dynamic?studioT('Dynamische afbeelding')+' · PNG / JPEG':studioT('Media-afbeelding')} ${index+1}</legend>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px">
    ${sourceFields}${field('Scherm','button',destinations)}
    ${number('X','x',319)}${number('Y','y',239)}${number('Breedte','width',320)}${number('Hoogte','height',240)}
    ${number('Hoekafronding','radius',120)}${field('Weergave','fit',[['fit','Passend'],['fill','Vullend']])}
    ${dynamic?'':field('Voorkeur','preference',[['auto','Automatisch'],['cover','Albumhoes'],['station','Zenderlogo']])}
    ${dynamic?'':field('Pauze','pause',[['true','Behouden'],['false','Verbergen']])}
    ${dynamic?'':field('Geen afbeelding','fallback',[['hide','Verbergen'],['music','Muziekicoon']])}</div>
    <label class="field"><span><input type="checkbox" data-lock ${item.width===item.height?'checked':''}> ${studioT('Vierkant')}</span></label>
    <div style="position:relative;background:#18222c;margin:12px auto;width:100%;max-width:320px;overflow:hidden" data-position><div style="position:absolute;background:#397488;border:1px solid white;box-sizing:border-box"></div></div>
    <button class="quiet danger" type="button">${studioT('Verwijderen')}</button>`;
   const preview=row.querySelector('[data-position]');
   const paint=()=>{
    const w=item.button?160:320,h=item.button?80:240;
    preview.style.aspectRatio=w+'/'+h;
    Object.assign(preview.firstChild.style,{left:item.x/w*100+'%',top:item.y/h*100+'%',width:item.width/w*100+'%',height:item.height/h*100+'%',borderRadius:item.radius*(item.button?2:1)+'px'});
   };
   row.querySelector('[data-lock]').onchange=e=>{
    if(e.target.checked){item.height=item.width;row.querySelector('[data-key=height]').value=item.width;paint();}
   };
   row.oninput=e=>{
    const key=e.target.dataset.key;
    if(!key)return;
    if(key==='broker'||key==='topic'){
     config[key]=e.target.value;
     item.source=imageSource(config.broker,config.topic);
     return;
    }
    item[key]=key==='pause'?e.target.value==='true':['source','preference','fit','fallback'].includes(key)?e.target.value:Number(e.target.value);
    if(['width','height'].includes(key)&&row.querySelector('[data-lock]').checked){
     const other=key==='width'?'height':'width';
     item[other]=item[key];row.querySelector('[data-key='+other+']').value=item[key];
    }
    if(key==='button'&&item.button&&(item.width+item.x>160||item.height+item.y>80)){
     Object.assign(item,{x:0,y:0,width:dynamic?160:80,height:80,radius:Math.min(item.radius,40)});
     show();
    }else paint();
   };
   row.querySelector('button').onclick=()=>{rows.splice(index,1);show();};
   list.append(row);
   paint();
  });
 };
 const add=form.querySelector('[data-add]');
 add.disabled=!players.length;
 const addImage=form.querySelector('[data-add-image]');
 addImage.onclick=()=>{
  if(!brokers.length){error.textContent=studioT('Kies een MQTT-server.');return;}
  rows.push({source:imageSource(brokers[0].brokerid,''),button:0,x:0,y:0,width:320,height:240,
   radius:0,fit:'fit',preference:'mqtt',pause:false,fallback:'hide'});
  show();
 };
 add.onclick=()=>{
  const player=players.find(p=>pg.devices?.some(d=>d.status===p.status&&d.actions?.length===7));
  const size=player?80:120;
  rows.push({source:(player||players[0]).status,button:0,x:player?120:0,y:player?43:0,width:size,height:size,radius:0,fit:'fit',preference:'auto',pause:true,fallback:'hide'});
  show();
 };
 show();
 form.onsubmit=e=>{
  e.preventDefault();
  if(new Set(rows.map(item=>JSON.stringify([item.source,item.preference,item.pause]))).size>4){
   error.textContent=studioT('Gebruik maximaal vier verschillende mediabronnen.');return;
  }
  if(rows.length>32||!rows.every(item=>DevicePages.validMediaImage(item,board.count))){
   error.textContent=studioT('Controleer de bron, positie en afmetingen.');return;
  }
  if(rows.length)pg.mediaImages=rows;else delete pg.mediaImages;
  closeModal();mark();render();
 };
}
