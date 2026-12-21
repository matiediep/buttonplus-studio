/* Per-panel page layout and button navigation. */
const pageMapLimit=4000;
const pageMapColumns=3;
const pageMapRowHeight=385;
const pageMapViewport=new Map();
let pageMapSource=null;
let selectedPageMapWire=null;
const pageMapGestureLabels={click:'1× indrukken',double:'2× indrukken',triple:'3× indrukken',longpress:'Lang indrukken'};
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
 const templates=(state.pageTemplates||[]).filter(template=>template.kind!=='pin'&&!modulePageKinds.includes(template.kind));
 const selected=page();
 const removable=DevicePages.removePage(p,selected.id,state);
 const removeLabel=studioT('Pagina verwijderen');
 const removeTitle=removable?removeLabel:studioT('Er moet een actieve pagina en een geldige terugkeerpagina overblijven.');
 return `<section class="box page-map" aria-labelledby="page-map-title">
  <div class="boxtitle"><h3 id="page-map-title">${studioT('Pagina’s en navigatie')}</h3>
   <p>${studioT('Sleep de kop om een pagina te verplaatsen. Trek vanaf een knop een pijl naar een andere pagina. Je kunt ook eerst de knop en daarna de paginakop aanklikken.')} ${studioT('Selecteer een pijl om het kliktype te wijzigen of de verbinding te verwijderen.')}</p>
   <p>${studioT('Kies één startpagina per paneel. Zonder keuze opent het paneel de eerste actieve pagina.')}</p>
   <div class="page-map-toolbar">
    ${templates.length?`<button type="button" data-action="place-page-template" ${p.pages.length>=15?'disabled':''}>${studioT('Pagina toevoegen')}</button>`:
     `<button type="button" data-action="library-help">${studioT('Bibliotheek openen')}</button>`}
    <button type="button" data-map-arrange ${p.pages.length<2?'disabled':''}>${studioT('Herschikken')}</button>
    <button type="button" data-map-link-template hidden>${studioT('Sjabloon koppelen')}</button>
    <span role="status" data-map-status></span>
   </div>
  </div>
  <div class="page-map-scroll" tabindex="0" aria-label="${esc(studioT('Pagina’s en navigatie'))}">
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
 const layout=template?.kind==='switch'?template:page;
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
 modal(title,subtitle,`<form id="wire-pin-form">
  ${pageTemplateField('PIN-scherm',`<select name="template">${pageTemplateOptions(templates,link.pin?.templateId)}</select>`)}
  <button type="button" data-new-pin>${studioT('Nieuw sjabloon')} · ${studioT('PIN-scherm')}</button>
  <div data-pin-connection-options>
   <p class="configuration-hint">${studioT('Beheer de namen en pincodes onder Paneelinstellingen. De naam van het volgende scherm verschijnt automatisch boven de invoer.')}</p>
   <div data-pin-connection-preview></div>
  </div>
  <p class="field-error" role="alert" hidden></p>
 </form>`,`<button data-action="close">${studioT('Annuleren')}</button>
 <button type="submit" class="primary" form="wire-pin-form">${studioT('Opslaan')}</button>`);
 const form=$('#wire-pin-form');
 const create=form.querySelector('[data-new-pin]');
 const panelId=panel().id;
 create.onclick=async()=>{
  await ensureVisualExamples().catch(()=>{});
  if(!create.isConnected)return;
  await openWithEditorCatalogue(create,()=>{
   openPageTemplate(undefined,{readyMade:true});
   const draft=$('#page-template-form'),kind=draft.elements.namedItem('kind');
   kind.value='pin';
   kind.dispatchEvent(new Event('change'));
   kind.disabled=true;
   draft.afterPinSave=template=>{
    const current=panel()?.pages.find(item=>item.id===page.id);
    if(panel()?.id!==panelId||template.kind!=='pin'||!current||DevicePages.navigationEntry(current,button)?.page!==link.page)return;
    selectedPageMapWire={panel:panelId,page:page.id,button};
    openPageMapPin();
    const picker=$('#wire-pin-form [name=template]');
    picker.value=template.id;
    picker.dispatchEvent(new Event('change'));
   };
  });
 };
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
  applyLinkPin(page,button,templateId);
  closeModal();
  mark();
  render();
 });
}

/** Use the same PIN assignment in the map and on the selected panel button. */
function applyLinkPin(pg,button,templateId){
 const link=DevicePages.navigationEntry(pg,button);
 if(!link||templateId&&!state.pageTemplates.some(t=>t.kind==='pin'&&t.id===templateId))return;
 const {pin,...route}=link;
 rememberPanelChange();
 pg.navigation[button]=templateId?{...route,pin:{...pin,templateId}}:route;
}

/** Edits or removes a direct navigation link through the existing save route. */
function updatePageMapWire(gesture){
 if(selectedPageMapWire?.gesture)return;
 const button=selectedPageMapWire?.button;
 const page=panel().pages.find(item=>item.id===selectedPageMapWire?.page);
 const link=DevicePages.navigationEntry(page,button);
 if(!link||gesture&&link.templateButton)return;
 const reset=gesture?undefined:prepareShortcutReset(panel(),page,button,link);
 if(reset===false)return;
 rememberPanelChange(reset?'button':'pages');
 if(gesture){
  page.navigation[button]={...link,gesture};
 }else{
  const local=link.localButton;
  if(reset)reset();
  delete page.navigation[button];
  if(local&&page.templateId)page.modules=DevicePages.applyFixed(state,panel()).pages.find(q=>q.id===page.id).modules;
  if(!Object.keys(page.navigation).length)delete page.navigation;
  selectedPageMapWire=null;
 }
 mark();
 render();
 const map=$('.page-map');
 map?.querySelector(gesture?'[data-map-gesture]':'.page-map-scroll').focus({preventScroll:true});
}

// Stage a one-sided copy. Never edit a shared bar or copy actions from the destination.
function prepareShortcutCopy(p,from,button,to,template){
 if(!to.defaultButton&&!template&&!DevicePages.shortcutSlot(state,p,from,button))return;
 return prepareShortcutBar(p,from,button,to,template);
}

/** Release a local button. Fixed menus return to their base bar after the last local link. */
function prepareShortcutReset(p,from,button,link){
 if(!link.localButton&&(from.templateId||link.templateButton||link.gesture!=='click'))return;
 return prepareShortcutBar(p,from,button);
}

/** Stage a one-sided change, isolating bars reused by another page or template. */
function prepareShortcutBar(p,from,button,to,template){
 const keys=DevicePages.navigationKeys(p);
 const index=keys.indexOf(Number(button));
 if(index<2||DevicePages.pageKind(state,from)!=='fixed'||from.deviceLinks?.[button-1])return;
 const slot=(index-2)>>1,side=index%2,original=moduleBy(from.modules[slot]??DevicePages.resolve(state,from.templateId)?.modules?.[slot]);
 if(!to&&(!original||from.templateId&&!from.navigation[keys[index^1]]?.localButton))return;
 const copied=DevicePages.navigationEntry(from,button)?.localButton;
 if(original&&(to||!copied)&&(original.nativeViews?.[side]||ButtonFaces.action(original,side)!=='none'))return;
 return stagePanelButton(p,from,slot,side,original,to,template);
}

/** Prepare a local bar for a one-sided change without mutating any shared design. */
function stagePanelButton(p,from,slot,side,original,to,template){
 const shared=original&&(state.panels.some(panel=>panel.pages.some(pg=>
  pg.modules.some((id,i)=>id===original.id&&(panel!==p||pg.id!==from.id||slot!==i))||Object.values(pg.parkedModules||{}).includes(original.id)))||
  state.pageTemplates?.some(t=>t.modules?.includes(original.id)));
 const append=!original||shared;
 if(append&&state.modules.length>=100){toast(studioT('Ongeldige ontwerpbibliotheek.'));return false;}
 const item=original?structuredClone(original):{name:from.name.slice(0,50),left:'',right:'',actions:['none','none'],topLabels:['','']};
 if(append)item.id=newStudioUuid();
 // A legacy bar can display a single label on both keys until the first individual layout.
 if(original&&!original.buttonLayouts?.some(Boolean))item.topLabels=DisplayModel.topLabels(original);
 if(to)copyButtonFields(defaultButtonDraft(to,template),0,item,side,true);
 else resetModuleSide(item,side);
 return ()=>{
  if(append)state.modules=[...state.modules,item];
  else state.modules=state.modules.map(module=>module===original?item:module);
  from.modules[slot]=item.id;
 };
}

/** Connect a key and apply its initial appearance in the same undo step. */
function linkPageMap(source,destination){
 const p=panel();
 const from=p.pages.find(item=>item.id===source?.page);
 const to=p.pages.find(item=>item.id===destination&&item.enabled);
 if(!DevicePages.canConnect(state,from,to))return false;
 const targetTemplate=DevicePages.resolve(state,to.templateId);
 const shortcut=targetTemplate&&DevicePages.shortcutSlot(state,p,from,source.button);
 const previous=DevicePages.navigationEntry(from,source.button);
 if(!shortcut&&!DevicePages.designTemplate(DevicePages.pageKind(state,from))&&(!previous||previous.templateButton))return false;
 const gesture=shortcut||previous?.templateButton?'click':previous?.gesture??source.gesture??'click';
 const appearance=gesture==='click'&&previous?.page!==to.id?prepareShortcutCopy(p,from,source.button,to,targetTemplate):undefined;
 if(appearance===false)return false;
 rememberPanelChange(appearance?'button':'pages');
 if(appearance)appearance();
 (from.navigation??={})[source.button]={page:to.id,gesture,...(previous?.pin&&!DevicePages.isSwitch(state,to)?{pin:previous.pin}:{}),...(appearance||previous?.page===to.id&&previous.localButton?{localButton:true}:shortcut?{templateButton:true}:{})};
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
  if(!changed)rememberPanelChange();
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
  template.kind!=='pin'&&!modulePageKinds.includes(template.kind)&&(!source||DevicePages.canConnect(state,source,{templateId:template.id,enabled:true}))&&
  (template.kind==='switch'?DevicePages.switchFits(template,target):
   template.kind!=='charger'||chargers.has(template.device)&&previewFirmwareSupports(target,DevicePages.CHARGER_BUILD)));
 if(!templates.length){toast(studioT('Geen passende sjablonen'));return;}
 const cards=templates.map(template=>`<div class="page-map-template-choice">
  <div class="page-map-template-preview" inert>${pageTemplatePreview(template)}</div>
  <strong aria-hidden="true">${esc(template.name)}</strong>
  <button type="button" data-map-template-choice="${esc(template.id)}" aria-label="${esc(template.name)}"></button>
 </div>`).join('');
 modal(studioT(source?'Sjabloon koppelen':'Pagina toevoegen'),target.name,`<div class="page-map-template-choices">${cards}</div>
  <p role="alert" data-map-template-error></p>`,
  `<button type="button" data-action="close">${studioT('Annuleren')}</button>`);
 const dialog=$('#modal');
 dialog.querySelector('.page-map-template-choices').addEventListener('click',async event=>{
  const button=event.target.closest('[data-map-template-choice]');
  if(!button||panel()!==target)return;
  const template=DevicePages.resolve(state,button.dataset.mapTemplateChoice);
  if(!template||!templates.includes(template))return;
  const board=$('[data-page-map]');
  const position=board?pageMapTemplatePosition(board):undefined;
  const place=()=>{
   try{placeTemplatePage(target,template,{position,shortcutSource});}
   catch(error){dialog.querySelector('[data-map-template-error]').textContent=studioError(error.message);}
  };
  if(['fixed','switch','weather','energy','charger'].includes(template.kind))place();
  else if(template.kind==='waste')await openWithEditorCatalogue(button,place);
  else await openWithEditorCatalogue(button,()=>openPlacePageTemplate({templateId:template.id,position,shortcutSource}));
 });
}

/** Show the effective start page, including the first eligible page on a new panel. */
function panelStartPageField(p){
 const current=DevicePages.startPage(p,state)?.id;
 const choices=DevicePages.navigable(state,p).map(pg=>actionOption(pg.id,pg.name,current));
 return `<label class="field"><span>${studioT('Startpagina')}</span>
  <select data-compose-start-page>${choices.join('')}</select></label>`;
}

/** Keep the current editor open and reset only the panel overview's preview history. */
function choosePanelStartPage(p,id){
 if(!p||DevicePages.startPage(p,state)?.id===id||!DevicePages.navigable(state,p).some(pg=>pg.id===id))return;
 rememberPanelChange();
 p.startPageId=id;
 panelPreviewPages.delete(p.id);
 resetPreviewHistory(p,true);
 mark();
}

document.addEventListener('change',event=>{
 const input=event.target.closest('[data-map-start] input');
 if(input?.checked&&!input.disabled)choosePanelStartPage(panel(),input.closest('[data-map-page]').dataset.mapPage);
});

document.addEventListener('click',event=>{
 // The editable screen handles its own clicks. Only the housing returns to Actions.
 if(event.target.closest('.compose-free-key')&&!event.target.closest('.mini-screen')){
  return leavePanelEditor(()=>inspectDesignKey(panelDesign.slot));
 }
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
    rememberPanelChange();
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

// The workspace keeps presentation state only. The selected panel and page remain Studio's.
let panelDesign={mode:'edit',slot:-1};

/** Keep a rollback point for this panel and shared designs until Studio accepts a save. */
let panelSession=null;
function trackPanelSession(){
 if(view!=='config'){panelSession=null;return;}
 if(panelSession?.id===panelId)return;
 panelSession={id:panelId,baseline:structuredClone(state),revision:lastSavedRevision};
}

/** Count staged changes and the open editor once, independently of placement status. */
function panelChangeCount(){
 if(!panelSession||view!=='config')return 0;
 const source=$('#app [data-compose-devices]');
 const name=$('#app [data-compose-title]');
 const renaming=name&&name.value.trim()!==name.defaultValue;
 return Math.max(0,designRevision-lastSavedRevision)+Number(Boolean(
  renaming||inlineDesignChanged()||panelDesign.draft||panelDesign.pending||source?.sourceChanged?.()));
}

/** Only a successfully written snapshot becomes the new discard point. */
function acceptPanelSnapshot(snapshot,revision){
 if(!panelSession||!snapshot.panels.some(p=>p.id===panelSession.id)||revision<panelSession.revision)return;
 panelSession.baseline=snapshot;
 panelSession.revision=revision;
}

/** Drop all edits to layouts and shared parts, leaving live controller metadata alone. */
function discardPanelSession(){
 state=panelSession.baseline;
 designRevision=lastSavedRevision;
 editor=null;
 panelUndo=null;
 panelDesign={mode:'edit',slot:-1};
 resetPreviewHistory(panel(),false);
 panelPreviewPages.delete(panelId);
 panelSession=null;
}

/** Transfer a valid inline draft to the in-memory design before switching context. */
async function stagePanelFields(keepEditor=false){
 const host=$('#app [data-compose-devices]');
 const form=(panelDesign.draft||host?.sourceChanged?.())?host?.querySelector('form'):
  panelDesign.pending?$('#app [data-compose-options]'):null;
 if(panelDesign.draft&&!form?.stagePanel)return false;
 if(form){
  if(!form.reportValidity())return false;
  if(host)host.staging=true;
  try{if(!await form.stagePanel())return false;}
  finally{if(host)host.staging=false;}
  delete panelDesign.pending;
  panelDesign={...panelDesign};
  render();
 }
 if(editor?.inlineKey){
  if(inlineDesignChanged()){
   if(!applyDesignEditor())return false;
   persist();
   if(keepEditor){
    editor.item=structuredClone(editor.item);
    editor.original=JSON.stringify(editor.item);
    editor.objectCopies=[];
    editor.isNew=false;
    editor.placement.previous=editor.item.id;
   }
  }
  if(!keepEditor)editor=null;
 }
 return true;
}

/** Ask once at the panel boundary. Cancel and Escape preserve even incomplete fields. */
function confirmPanelExit(button){
 const dialog=document.createElement('dialog');
 dialog.className='panel-exit';
 dialog.setAttribute('aria-labelledby','panel-exit-title');
 dialog.innerHTML=`<div class="modalhead"><h2 id="panel-exit-title">${studioT('Paneelontwerp verlaten?')}</h2></div>
  <div class="modalbody">${esc(studioT('Wil je de wijzigingen aan ⟦0⟧ opslaan?',{0:panel().name}))}</div>
  <form method="dialog" class="modalfoot">
   <button value="cancel" autofocus>${studioT('Verder bewerken')}</button>
   <button value="discard" class="danger">${studioT('Verwerpen')}</button>
   <button value="save" class="primary">${studioT('Opslaan')}</button>
  </form>`;
 const session=panelSession;
 dialog.onclose=async()=>{
  dialog.remove();
  if(session!==panelSession)return;
  if(dialog.returnValue==='discard')discardPanelSession();
  else if(dialog.returnValue==='save'){
   if(!await stagePanelFields(true)||!await savePanelDraft()||panelChangeCount())return;
  }else return;
  editor=null;
  resumePanelCommand(button);
 };
 document.body.append(dialog);
 dialog.showModal();
}

/** Resume a user gesture after validation, including a toolbar rebuilt while awaiting a save. */
function resumePanelCommand(button){
 const target=button.isConnected?button:[...document.querySelectorAll('#app button,#app [role="button"]')].find(item=>
  button.dataset.action?item.dataset.action===button.dataset.action&&item.dataset.value===button.dataset.value:
  button.hasAttribute('data-studio-update-firmware')?item.hasAttribute('data-studio-update-firmware'):
  button.hasAttribute('aria-label')&&item.getAttribute('aria-label')===button.getAttribute('aria-label'));
 target?.click();
}

/** Intercept navigation before controller-specific handlers or the preview consume it. */
async function guardPanelCommand(event){
 if(!panelSession||view!=='config')return;
 const button=event.target.closest?.('button,[role="button"]');
 if(!button||button.disabled||!button.closest('#app'))return;
 const action=button.dataset.action;
 const exit=['nav','controller-connection','open-quick-start','library-help','info-guide','open-panel','panel-firmware-open'].includes(action)||
  button.hasAttribute('data-studio-update-firmware')||button.hasAttribute('data-all-panel-libraries');
 const sharedPlacement=button.matches('[data-place-desktop-assistant-design],[data-place-peer-workspace]');
 if(sharedPlacement&&!panelChangeCount())return;
 const save=action==='save-panel-draft'||action==='prepare-panel-deploy'||sharedPlacement;
 const change=button.closest('[data-compose-canvas],.compose-top,.compose-picker')||action?.startsWith('compose-');
 if(panelDesign.draft&&action==='compose-back'&&!$('#app [data-compose-devices]')?.sourceChanged?.())return;
 if(!exit&&!save&&(!change||!panelDesign.draft&&!panelDesign.pending&&!$('#app [data-compose-devices]')?.sourceChanged?.()))return;
 if(!exit&&!save&&button.closest('[data-compose-devices],[data-compose-options]'))return;
 if(!exit&&!save&&action==='compose-module-tab'&&button.getAttribute('aria-pressed')==='true')return;
 event.preventDefault();
 event.stopImmediatePropagation();
 if(panelSession.busy||savingPanelDraft||preparingPanelId)return;
 if(exit){
  if(panelChangeCount())return confirmPanelExit(button);
  editor=null;
  panelSession=null;
  return button.click();
 }
 const session=panelSession;
 session.busy=true;
 try{
  if(!await stagePanelFields(save)||session!==panelSession)return;
  if(save){
   if(action==='save-panel-draft')return await savePanelDraft();
   if(action==='prepare-panel-deploy')return await preparePanelDeployment(panelId);
   if(await savePanelDraft()&&!panelChangeCount())$('.compose-top [data-place-desktop-assistant-design],.compose-top [data-place-peer-workspace]')?.click();
   return;
  }
  resumePanelCommand(button);
 }finally{session.busy=false;refreshPanelButtons();}
}
document.addEventListener('click',guardPanelCommand,true);

/** Combine inline validation and form errors without repeating messages or moving focus. */
function refreshPanelErrors(reveal=false,validatedMessage){
 const bar=$('#app .compose-errors');
 if(!bar)return;
 const messages=new Set();
 let validatedText;
 if(editor?.inlineKey&&editor.validateSettings){
  validatedText=validatedMessage??designSettingsError(editor).message;
  if(validatedText)messages.add(validatedText);
  else delete editor.validateSettings;
 }
 for(const field of document.querySelectorAll('#app .compose-inspector :is([data-scale-error],[data-panel-error])')){
  const message=field.dataset.panelError??field.textContent.trim();
  if(message&&!validatedText?.endsWith(' · '+message))messages.add(message);
 }
 const content=bar.firstElementChild;
 const text=[...messages].join('\n');
 if(content.textContent!==text)content.textContent=text;
 bar.classList.toggle('open',!!text);
 if(reveal&&text)bar.parentElement.scrollIntoView({block:'nearest'});
}

/** Keep submit feedback with its form until the next edit or context change. */
function panelFormError(form,message){
 if(!form?.isConnected)return;
 form.dataset.panelError=studioError(message);
 refreshPanelErrors(true);
}

/** Refresh the two actions after the editor has applied an input or finished a drag. */
function refreshPanelButtons(){
 if(!panelSession||view!=='config')return;
 refreshPanelErrors();
 const bar=$('#app .compose-top .panel-send');
 if(!bar)return;
 const count=panelChangeCount();
 const save=bar.querySelector('[data-action="save-panel-draft"]');
 const place=bar.querySelector('[data-action="prepare-panel-deploy"],[data-place-desktop-assistant-design],[data-place-peer-workspace]');
 save.disabled=!count||savingPanelDraft||!!preparingPanelId;
 save.classList.toggle('primary',!!count);
 const label=studioT('Opslaan')+(count?' ('+count+')':'');
 if(save.textContent!==label)save.textContent=label;
 if(place){
  const title=count?studioT('Opslaan + plaatsen op ⟦0⟧',{0:panel().name}):studioT('Op paneel plaatsen');
  if(place.textContent!==title)place.textContent=title;
  place.disabled=savingPanelDraft||!!preparingPanelId||!!publishingPanelId||
   (place.dataset.action==='prepare-panel-deploy'&&panelSendStatus(panel()).disabled);
 }
 const notice=bar.querySelector('[data-studio-draft]');
 if(notice)notice.textContent=studioT(count?'Nog niet opgeslagen':'Opgeslagen in Studio');
}
let panelRefreshQueued=false;
for(const type of ['input','change','click','pointerup','keyup','drop','source-update','template-look-change']){
 document.addEventListener(type,event=>{
  if(!panelSession||view!=='config')return;
  if(['input','change','drop','source-update','template-look-change'].includes(type)){
   const form=event.target.closest?.('form[data-panel-error]');
   if(form)delete form.dataset.panelError;
  }
  if(panelRefreshQueued)return;
  panelRefreshQueued=true;
  setTimeout(()=>{panelRefreshQueued=false;refreshPanelButtons();},0);
 },true);
}
globalThis.addEventListener?.('beforeunload',event=>{
 if(panelChangeCount()){event.preventDefault();event.returnValue=true;}
});


/** Select a workspace view without changing navigation or the saved panel. */
function showPanelDesign(mode,slot=-1){
 panelDesign={mode,slot};
 render();
}

/** Use the hardware key order, including panels with gaps between mounted bars. */
function panelPart(p,pg,index){
 const keys=DevicePages.navigationKeys(p);
 const slot=index<2?-1:Math.floor(index/2)-1;
 const button=keys[index];
 const kind=slot<0?'screens':'modules';
 const template=DevicePages.resolve(state,pg.templateId);
 const layout=template?.kind==='switch'?template:pg;
 const id=slot<0?layout.screen:layout.modules?.[slot];
 const design=kind==='screens'?screen(id):moduleBy(id);
 const title=slot<0?studioT('Hoofdscherm'):studioT('Knoppenbalk')+' '+(slot+1);
 return {kind,slot,button,id,design,title,template,side:index%2,index};
}

/** Render a button that cannot accidentally trigger the hardware in edit mode. */
function panelCommand(action,title,value='',css='',attrs=''){
 return `<button type="button" class="${css}" data-action="compose-${action}" data-value="${esc(value)}" ${attrs}>${esc(title)}</button>`;
}

/** Use the same settings symbol in both toolbars. */
function pageGear(){
 return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
    <path d="M10 1h4l.5 2.5 1.6.7 2.2-1.4 2.9 2.9-1.4 2.2.7 1.6L23 10v4l-2.5.5-.7 1.6 1.4 2.2-2.9 2.9-2.2-1.4-1.6.7L14 23h-4l-.5-2.5-1.6-.7-2.2 1.4-2.9-2.9 1.4-2.2-.7-1.6L1 14v-4l2.5-.5.7-1.6-1.4-2.2 2.9-2.9 2.2 1.4 1.6-.7Z"/>
    <circle cx="12" cy="12" r="3.5"/>
   </svg>`;
}

/** Give the two settings levels distinct names and a shared active appearance. */
function designSettingsButton(panelLevel){
 const label=esc(studioT(panelLevel?'Paneelinstellingen':'Pagina-instellingen'));
 const settings=editor?.defaultButton||panelDesign.mode==='template-settings';
 const action=panelLevel?'compose-manage':settings?'compose-close-settings':'compose-screen-settings';
 const status=panelLevel?`aria-expanded="${panelDesign.mode==='manage'}"`:`aria-pressed="${!!settings}"`;
 return `<button type="button" class="compose-settings" data-action="${action}" ${status} title="${label}" aria-label="${label}">${pageGear()}</button>`;
}

/** Both entry points use the same selected tab and editor navigation. */
function screenOverviewTabs(settings){
 return `<div class="compose-tabs">${panelCommand('screen-settings',studioT('Instellingen'),'','',`aria-pressed="${settings}"`)}
  ${panelCommand('object-list',studioT('Objectenlijst'),'','',`aria-pressed="${!settings}"`)}</div>`;
}

/** Keep the full page name when the 48-byte main line allows it, including accented characters. */
function defaultFaceText(name){
 const text=name.normalize('NFC').replace(/[^\u0020-\uD7FF\uE000-\uFFFD]/gu,'').trim();
 const bytes=new TextEncoder().encode(text);
 if(bytes.length<=48)return text||'→';
 return new TextDecoder().decode(bytes.subarray(0,45),{stream:true}).trimEnd()+'…';
}

/** Prefer a readable second row over tiny type. Keep a single word intact a little longer. */
function defaultFaceFit(text,layout){
 const single=autoValueFontSize(text,160,ButtonFaces.hasLabel(layout.type)?57:80,layout);
 const readable=/\s/u.test(text)?22:16;
 return single>=readable?{mode:'shrink',min:6}:{mode:'wrapShrink',lines:2,min:6};
}

/** Give generated labels the same single-line sizing for icons, text and values. */
function fitDefaultButtonLabel(layout){
 layout.labelSize??='auto';
 if(layout.labelSize==='auto')layout.labelFit??={mode:'shrink',min:6};
}

/** Populate the visible slots of a default key without replacing a user's text or typography. */
function prepareDefaultButtonLayout(layout,type){
 const {item,defaultName}=editor;
 const name=defaultFaceText(defaultName);
 if(type===1||type===4){
  if(!item.left?.trim())item.left=name;
  if(layout.size==='auto')layout.textFit??=defaultFaceFit(item.left,layout);
 }
 if(!ButtonFaces.hasLabel(type))return;
 const label=DevicePages.shortcutLabel(name)||'→';
 const existing=item.topLabels[0];
 if(!existing?.trim()||existing===editor.generatedTop){
  editor.generatedTop=type===4&&item.left===name?studioT('Bovenlabel'):label;
  item.topLabels[0]=editor.generatedTop;
 }
 if(!existing?.trim()&&layout.labelFit?.mode==='ellipsis'&&layout.labelSize===undefined)delete layout.labelFit;
 fitDefaultButtonLabel(layout);
}

/** Start with the existing template shortcut, or the page title on an ordinary screen. */
function defaultButtonDraft(pg,template){
 const name=template?.buttonName||pg.name||template?.name;
 const saved=template?.defaultButton||pg.defaultButton;
 if(saved){
  const copy=structuredClone(saved);
  const layout=copy.buttonLayouts?.[0];
  // Older drafts kept the default wrap setting even when the page name was hidden.
  if(layout?.size==='auto'&&copy.left===defaultFaceText(name)){
   const hidden=![1,4].includes(layout.type);
   if(!layout.textFit||hidden&&layout.textFit.mode==='wrap'&&Object.keys(layout.textFit).length===1)
    layout.textFit=defaultFaceFit(copy.left,layout);
  }
  return copy;
 }
 const label=template?DevicePages.shortcutLabel(name)||'→':defaultFaceText(name);
 const layout=ButtonFaces.newLayout(template?3:1);
 if(template)fitDefaultButtonLabel(layout);
 else layout.textFit=defaultFaceFit(label,layout);
 const item={id:'default',name:studioT('Paginaknop'),left:template?'':label,right:'',topLabels:[template?label:'',''],
  actions:['none','none'],buttonLayouts:[layout,null]};
 if(template)item.icons=[template.buttonIcon||DevicePages.shortcutIcons[template.kind]||'next',null];
 return item;
}

/** Share one presentation-only draft across library and panel settings. */
function buttonAppearanceEditor(item){
 return {inlineKey:true,defaultButton:true,kind:'modules',moduleSide:0,moduleGroup:'display',item,
  original:JSON.stringify(item),ledPreview:'auto'};
}

/** Track generated labels only during editing, outside the stored button. */
function defaultButtonEditor(pg,template){
 const item=defaultButtonDraft(pg,template);
 return {...buttonAppearanceEditor(item),defaultName:template?.buttonName||pg.name||template?.name,
  generatedTop:template&&!template.defaultButton&&!pg.defaultButton?item.topLabels[0]:undefined};
}

/** Edit only the appearance. Navigation belongs to each source page. */
function openDefaultButton(p,pg){
 const template=DevicePages.resolve(state,pg.templateId);
 editor={...defaultButtonEditor(pg,template),placement:{panel:p.id,page:pg.id,template:pg.templateId,slot:-1,defaultButton:true}};
 panelDesign={mode:'edit',slot:-1,moduleTab:panelDesign.moduleTab};
 render();
 focusDesignSettings();
}

/** Show the left hardware key beside either the editable canvas or the fixed display. */
function defaultButtonPreview(){
 const item=editor.item;
 const canvas=freeButtonEditorCanvas(item,0);
 const preview=canvas?`<div class="mini-button"><span class="button-led-preview" aria-hidden="true"></span>${canvas}</div>`:miniScreenHTML(item,0);
 return `<div class="default-button-preview">${preview}</div>`;
}

/** Keep the button's object list separate from the page's main display. */
function defaultButtonList(layout){
 return screenObjectList({elements:layout.objects,backgroundId:editor.item.backgroundIds?.[0]},true);
}

/** Switch panels without losing unsaved input or moving the preview during a pointer gesture. */
function showDefaultButtonTab(tab){
 if(!editor?.placement?.defaultButton||editor.defaultTab===tab)return;
 const root=$('#module-settings');
 if(!root)return;
 if(tab==='objects'&&!activeFreeButtonLayout(editor.item,0))return;
 editor.defaultTab=tab;
 for(const button of root.querySelectorAll('[data-default-tab]'))
  button.setAttribute('aria-pressed',String(button.dataset.defaultTab===tab));
 for(const section of root.querySelectorAll('[data-default-section]')){
  section.hidden=section.dataset.defaultSection!==tab;
  if(section.dataset.defaultSection==='objects')
   section.innerHTML=section.hidden?'':defaultButtonList(editor.item.buttonLayouts[0]);
 }
 syncFixedButtonSelection();
}

/** Show naming and appearance for every page, with a list only for freely placed button objects. */
function defaultButtonInspector(pg,template){
 const title=panelCaption(studioT('Pagina-instellingen'),pg.name,template,true);
 const settings=panelDesign.mode==='template-settings';
 const face=settings?template.defaultButton||pg.defaultButton:editor.item;
 const free=face&&activeFreeButtonLayout(face,0);
 const tabs=[['general','Algemeen'],['style','Paginaknop']];
 if(template&&modulePageKinds.includes(template.kind))tabs.push(['template','Sjablooninstellingen']);
 if(free)tabs.push(['objects','Objectenlijst']);
 const active=settings?'template':tabs.some(([id])=>id===editor.defaultTab)?editor.defaultTab:'general';
 const group=id=>`data-default-section="${id}" ${active===id?'':'hidden'}`;
 const heading=title+`<div class="compose-inline" id="module-settings">
   <div class="compose-tabs">${tabs.map(([id,label])=>panelCommand('settings-tab',studioT(label),id,'',
    `data-default-tab="${id}" aria-pressed="${active===id}"`)).join('')}</div>`;
 if(settings){
  const values=panelDesign.pending?.original===template?panelDesign.pending.values:template;
  const source=screenEditorSections('template',[['source',moduleSourceTitle(template),'<div data-module-source></div>']],{openFirst:false});
  return heading+source+moduleOptionsForm(template,values,moduleSettingsFields(values))+'</div>';
 }
 return heading+`<div ${group('general')}>
    <label class="field"><span>${studioT('Paginanaam')}</span><input data-compose-title maxlength="80" required value="${esc(pg.name)}"></label>
    ${screenEditorSections('default-layout',[['display','Indeling paginaknop',buttonLayoutChoice(editor.item,0)]])}
    <div class="compose-page-delete">
     <button type="button" data-action="remove-page" class="danger" data-value="${esc(pg.id)}" ${DevicePages.removePage(panel(),pg.id,state)?'':'disabled'}>${studioT('Pagina verwijderen')}</button>
    </div>
   </div>
   <div ${group('style')}>${moduleEditor(editor.item)}</div>
   ${free?`<div ${group('objects')}>${active==='objects'?defaultButtonList(free):''}</div>`:''}
  </div>`;
}

/** Keep the page button with this page's module when editing an older shared design. */
function saveDefaultButton(item){
 const pg=page(),template=DevicePages.resolve(state,pg.templateId);
 const defaultButton=structuredClone(item);
 if(template&&modulePageKinds.includes(template.kind)){
  const change=pageModuleChange(pg,template,{...template,defaultButton},message=>toast(studioError(message)));
  if(!change)return false;
  rememberPanelChange('template');
  state.pageTemplates=change.pageTemplates;
  pg.templateId=change.item.id;
  editor.placement.template=pg.templateId;
  panel().dirty=true;
  return true;
 }
 rememberPanelChange(template?'template':'pages');
 (template||pg).defaultButton=defaultButton;
 panel().dirty=true;
 if(template)for(const p of state.panels)if(p.pages.some(q=>q.templateId===template.id))p.dirty=true;
 return true;
}

/** Keep all display content and switch faces in their physical location. */
function panelCanvas(p,pg){
 if(editor?.defaultButton)return defaultButtonPreview();
 const main=panelPart(p,pg,0);
 const index=panelDesign.slot;
 const key=(i,body,css)=>`<button type="button" class="${css}" data-action="compose-select" data-value="${i}"
  aria-pressed="${index===i}" aria-label="${esc(panelPart(p,pg,i).title+' · '+studioT(i%2?'Rechterknop':'Linkerknop'))}">${body}</button>`;
 const inline=editor?.inlineKey?editor:null;
 const displayDesign=inline?.kind==='screens'?inline.item:main.design;
 const mainKey=(i,body,css)=>{
  const light=displayDesign?.mainButtons?.lights?.[i];
  const color=light?.frontColorId&&ColorPalette.resolve(state,light.frontColorId);
  return key(i,color?`<span class="button-led-preview is-lit" style="--button-led-color:${esc(color)}" aria-hidden="true"></span>`:body,css);
 };
 const display=screenHTML(displayDesign,undefined,inline?.inlineScreen&&panelDesign.mode==='edit'?{editing:true,mapKey:mainKey}:{mapKey:(i,body,css)=>mainKey(i,body,css)+(i?'':panelCommand('select',studioT('Hoofdscherm'),-1,'compose-display-hit')),content:displayDesign?'':`<span class="compose-empty">＋ ${studioT('Hoofdscherm')}</span>`});
 const bars=Array.from({length:p.count},(_,slot)=>`<div class="bar">${[0,1].map(side=>{
  const i=2+slot*2+side,part=panelPart(p,pg,i);
  const shortcut=DevicePages.shortcutFace(state,p,pg,part.button);
  const item=inline?.placement.slot===slot?inline.item:part.design;
  const editing=inline?.kind==='modules'&&inline.placement.slot===slot&&inline.moduleSide===side;
  if(editing&&inline.moduleGroup==='display'&&index===i){
   const canvas=freeButtonEditorCanvas(item,side);
   if(canvas){
    // Interactive fields and resize handles must not sit inside a key that reopens Actions.
    const color=pageKeyColor(item,side,pg.id)||moduleLedColor(item,side);
    return `<div class="preview-key compose-free-key" role="group" aria-label="${esc(part.title+' · '+studioT(side?'Rechterknop':'Linkerknop'))}">
     <div class="mini-button${side?' mini-button-right':''}">
      <span class="button-led-preview${color.toLowerCase()!=='#000000'?' is-lit':''}" style="--button-led-color:${esc(color)}" aria-hidden="true"></span>
      <div class="mini-screen">${canvas}</div>
     </div></div>`;
   }
  }
  const inspecting=editing&&inline.moduleGroup==='lighting';
  const body=miniScreenHTML(item,side,false,inspecting?undefined:pageKeyColor(item,side,pg.id),shortcut);
  return key(i,body,!item&&!shortcut?'preview-key compose-vacant':'preview-key');
 }).join('')}</div>`).join('');
 return `<div class="device compose-device${inline?.inlineScreen?' compose-screen':''}"${displayPreviewRgbAttribute(p)}>${display}${bars}</div>`;
}

/** Keep the real main screen and all other bars around the native editing canvas. */
function panelEditorContext(preview){
 if(!editor?.placement)return preview;
 const p=panel(),pg=page(),{slot}=editor.placement;
 const inactive=i=>barHTML(panelPart(p,pg,2+2*i).design,false,pg.id);
 const above=slot<0?'':screenHTML(panelPart(p,pg,0).design)+Array.from({length:slot},(_,i)=>inactive(i)).join('');
 const below=Array.from({length:p.count-slot-1},(_,i)=>inactive(slot+i+1)).join('');
 return `<div class="device compose-context"${displayPreviewRgbAttribute(p)}>${above}${preview}${below}</div>`;
}

/** Keep shortcuts and ordinary navigation subject to the existing eligibility rules. */
function panelLinkControls(p,pg,part){
 const link=DevicePages.navigationEntry(pg,part.button);
 const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
 const targets=p.pages.filter(q=>DevicePages.canConnect(state,pg,q)&&(fixed||
  (DevicePages.resolve(state,q.templateId)&&DevicePages.shortcutSlot(state,p,pg,part.button))));
 const create=fixed&&!DevicePages.isSwitch(state,pg)&&p.pages.length<15;
 if(!targets.length&&!link&&!create)return panelDesign.destination?panelCommand('cancel-link',studioT('Terug')):'';
 const pin=link&&!DevicePages.listFor(state,pg)&&!['switch','incidents'].includes(DevicePages.pageKind(state,pg))&&
  !DevicePages.isSwitch(state,p.pages.find(q=>q.id===link.page));
 const templates=pin?(state.pageTemplates||[]).filter(t=>t.kind==='pin'):[];
 const checked=!!link?.pin||panelDesign.pinOpen;
 const current=templates.find(t=>t.id===link?.pin?.templateId);
 const destination=p.pages.find(q=>q.id===link?.page);
 const choose=panelDesign.destination||!link;
 const cmd=panelCommand;
 return `<div class="compose-links">
  ${choose?`${targets.length?`<label class="field"><span>${studioT('Naar pagina')}</span>
   <select data-compose-link><option value="" disabled ${link?'':'selected'}>${studioT('Pagina kiezen')}</option>
   ${targets.map(q=>actionOption(q.id,q.name,link?.page)).join('')}</select></label>`:''}
   ${create?cmd('link-new',studioT('Nieuwe pagina koppelen')):''}
   ${link&&!link.templateButton?`<label class="field"><span>${studioT('Kliktype')}</span><select data-compose-gesture>
   ${DevicePages.navigationGestures.map(g=>actionOption(g,studioT(pageMapGestureLabels[g]),link.gesture)).join('')}</select></label>`:''}
   ${!link&&fixed&&part.design?cmd('choose-action',studioT('Bestemming voor alle exemplaren van deze knop'),'page','quiet'):''}
   ${link?cmd('cancel-link',studioT('Annuleren')):''}`:
   `${routeCard(p,link)}
   ${cmd('destination',studioT('Bestemming wijzigen'))}
   ${pin?`<label class="toggleline compose-pin-toggle"><input type="checkbox" data-compose-pin ${checked?'checked':''}>
   ${studioT('Pincode vragen')}</label>
   ${checked?`${templates.length?`<label class="field"><span>${studioT('PIN-scherm')}</span><select data-compose-pin-template>
    <option value="" disabled ${current?'':'selected'}>${studioT('Kiezen…')}</option>
    ${templates.map(t=>actionOption(t.id,t.name,current?.id)).join('')}</select></label>`:`<small>${studioT('Voeg eerst een PIN-scherm toe in de bibliotheek.')}</small>`}
    ${current?pinTemplatePreview(current,destination?.name,p.pinSettings?.instruction,DevicePages.panelPinLength(p.pinSettings)):''}
    ${cmd('codes',studioT('Pincodes beheren'),'','quiet')}`:''}`:''}`}</div>`;
}

/** Offer equally weighted page actions. Only built-in modules start a fresh design. */
function panelPageChoices(p){
 const label=studioT('Kant-en-klare module toevoegen');
 const actions=panelDesign.shortcutSource?'':`
  ${panelCommand('blank',studioT('Lege pagina'))}
  ${panelCommand('copy',studioT('Bestaande pagina kopiëren'),'','',p.pages.length>=15?'disabled':'')}
  `;
 return `<h2>${panelDesign.shortcutSource?esc(label):studioT('Pagina toevoegen')}</h2>
  ${actions}<div class="compose-module-choice">
   <select data-compose-module aria-label="${esc(label)}">
    <option value="">${esc(label)}</option>
    ${modulePageKinds.map(kind=>actionOption(kind,studioT(pageTemplateTitles[kind]))).join('')}
   </select>
  </div>`;
}

/** Keep a fresh module in the inspector until the source form validates it. */
function startModulePage(input,p,pg){
 const kind=input.value;
 if(!input.isConnected||panel()!==p||page()!==pg||panelDesign.mode!=='add'||p.pages.length>=15||!modulePageKinds.includes(kind))return;
 try{
  const used=new Set(p.pages.map(item=>DevicePages.templateNameKey(item.name)));
  const title=studioT(pageTemplateTitles[kind]);
  const name=DevicePages.uniqueTemplateName(title,used);
  for(const template of state.pageTemplates||[])used.add(DevicePages.templateNameKey(template.name));
  if(!p.count&&!moduleSourceKinds.includes(kind))throw Error('Kies verschillende apparaten en een paneel met minstens één knopmodule.');
  const template={id:newModuleSettingsId(),kind,name:DevicePages.uniqueTemplateName(title,used)};
  if(kind==='lamp')Object.assign(template,{overview:'status',controls:DevicePages.defaultLampControls,fields:DevicePages.defaultLampFields});
  if(kind==='media')template.volumeStep=DevicePages.defaultMediaVolumeStep;
  const next=newTemplatePage(template,null,name);
  if(!moduleSourceKinds.includes(kind)&&kind!=='incidents'){
   const destinations=DevicePages.navigable(state,p);
   next.returnPage=(destinations.includes(pg)?pg:destinations[0])?.id;
  }
  panelDesign={mode:'module',slot:-1,moduleTab:'source',draft:{page:next,template,shortcutSource:panelDesign.shortcutSource}};
  render();
  focusDesignSettings();
 }catch(error){toast(studioError(error.message));}
 finally{input.value='';}
}

/** Shared panels expose the start page while the owner manages hardware settings. */
function panelOptions(p,remote){
 const options=remote?screenEditorSections('shared-panel',[['start','Startpagina',panelStartPageField(p)]],{openFirst:false}):panelSettingsView(p);
 return `<div class="compose-panel-options${remote?' compose-inline':''}">${options}</div>`;
}

/** Keep template settings separate from choices for one installed page. */
function panelInspector(p,pg,editable){
 const index=panelDesign.slot,part=panelPart(p,pg,Math.max(0,index));
 const {title,design,template}=part;
 const cmd=panelCommand;
 if(editor?.defaultButton||panelDesign.mode==='template-settings'&&template&&modulePageKinds.includes(template.kind))return defaultButtonInspector(pg,template);
 if(panelDesign.mode==='shelf')return designShelf(p,pg,part);
 if(panelDesign.mode==='sides')return copySideChoices(p,pg,part);
 if(panelDesign.mode==='add')return panelPageChoices(p);
 if(panelDesign.draft)return moduleInspector(p,panelDesign.draft.page,{template:panelDesign.draft.template});
 if(panelDesign.mode==='live')return `<h2>${esc(pg.name)}</h2>
  ${designGestures()}
  <p>${livePreviewHint()}</p>
  ${cmd('home',studioT('Startpagina'))}`;
 if(!editable)return moduleInspector(p,pg,part);
 const labels=index<0?title:title+' · '+studioT(index%2?'Rechterknop':'Linkerknop');
 const active=editor?.inlineScreen;
 return `${template?panelCaption(labels,template.name,template):`<div class="compose-caption"><small>${esc(design?.name||pg.name)}</small><h2>${esc(labels)}</h2></div>`}
  ${index>=0&&(design||!template)?inspectButton(p,pg,part):active?inlineScreenFields(editor.item):''}
  ${index>=0&&!design&&template?designGestures()+panelLinkControls(p,pg,part):''}`;
}

/** Page navigation belongs to the preview, including inside the two detailed editors. */
function designPagePicker(p,pg){
 const options=p.pages.map(q=>actionOption(q.id,q.name,pg.id)).join('');
 return `<div class="compose-picker">
  <label>${studioT('Pagina')}<select data-compose-page>${options}</select></label>
  ${['live','sample'].includes(panelDesign.mode)?'':`<button type="button" class="compose-add" data-action="compose-add"
   aria-label="${studioT('Pagina toevoegen')}" title="${studioT('Pagina toevoegen')}" ${p.pages.length>=15?'disabled':''}>
   <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9L13 2Zm0 0v7h7"/>
    <path d="M8.5 15h7M12 11.5v7" stroke-width="2.2"/>
   </svg></button>
   ${designSettingsButton(false)}`}
 </div>`;
}

/** Keep the title and save controls together. Preview actions belong below the panel. */
function panelDesignToolbar(p,pg,inside=false){
 const back=inside||!['edit','live','template-settings'].includes(panelDesign.mode)?panelCommand('back','← '+studioT('Terug')):'';
 return `<div class="compose-toolbar">
  <div class="compose-top"><div class="row">${back}<h2>${studioT('Paneel ontwerpen')}</h2>${designSettingsButton(true)}</div>
  ${!inside&&typeof panelSendControl==='function'?((typeof sharedPanelSaveControl==='function'&&sharedPanelSaveControl())||panelSendControl(p)):''}
 </div>
  ${inside?designPagePicker(p,pg):'<div class="compose-errors" role="alert" aria-atomic="true"><div></div></div>'}</div>`;
}

/** Switching the inspected gesture never changes the assigned route. */
function designGestures(){
 return `<div class="compose-gestures" role="group" aria-label="${studioT('Kliktype')}">${DevicePages.navigationGestures.map((g,i)=>
  panelCommand('gesture',i===3?studioT('Lang indrukken'):(i+1)+'×',g,'',`title="${esc(studioT(pageMapGestureLabels[g]))}" aria-pressed="${(panelDesign.gesture||'click')===g}"`)).join('')}</div>`;
}

/** Resolve one press from the selected physical key, including unsaved edits and page links. */
function selectedKeyTest(p,pg,gesture,extra){
 const index=panelDesign.slot;
 if(panelDesign.mode!=='edit'||!Number.isInteger(index)||index<0||!DevicePages.navigationGestures.includes(gesture))return;
 const part=panelPart(p,pg,index);
 if(!part.button)return;
 const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
 if(link?.gesture===gesture){
  const destination=p.pages.find(q=>q.id===link.page&&q.enabled);
  if(!destination)return;
  const prefix=DevicePages.switchConnection(state,pg,destination)?'switch|':'page|';
  return {action:prefix+destination.id,label:destination.name,link};
 }
 if(part.template&&!DevicePages.designTemplate(part.template.kind)){
  const key=extra.find(item=>item.button===part.button&&item.gesture===gesture);
  const device=pg.devices?.length&&DevicePages.overviewDevices(pg).find(item=>item.id===panelDesign.deviceId);
  if(!key&&!device&&(gesture!=='click'||!panelDesign.deviceId))return;
  const label=key?studioT(key.name):moduleKeySummary(p,pg,part.template,part,device,gesture);
  if(!label||label===studioT('Geen actie'))return;
  return {native:true,label};
 }
 const face=editor?.inlineKey?buttonActionDraft():part.slot<0?part.design?.mainButtons:part.design;
 const action=ButtonFaces.action(face,part.side,gesture);
 if(!action||action==='none'||studioActionLocked(action)||checkActionInput(action))return;
 return {action,label:actionLabel(action)};
}

/** Show executable gestures independently of the gesture being edited in the inspector. */
function panelTestBar(p,pg){
 const extra=panelDesign.slot>=0?fixedGestureKeys(p,pg):[];
 const buttons=DevicePages.navigationGestures.map((gesture,i)=>{
  const test=selectedKeyTest(p,pg,gesture,extra);
  const hint=[studioT('Knoptesten'),studioT(pageMapGestureLabels[gesture]),test?.label||studioT('Geen actie')].join(' · ');
  return panelCommand('test-key',i===3?studioT('Lang'):(i+1)+'×',gesture,'',
   `title="${esc(hint)}" aria-label="${esc(hint)}" ${test?'':'disabled'}`);
 });
 return `<div class="compose-tests" role="group" aria-label="${studioT('Knoptesten')}">
  <button type="button" class="compose-preview-start" data-action="compose-live">${studioT('Knoptesten')}<svg width="13" height="13" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2v12l11-6z"/></svg></button>
  ${buttons.join('')}</div>`;
}

/** Keep the test controls current for fields that edit an action without a full render. */
document.addEventListener('input',event=>{
 if(!editor?.inlineKey||!event.target.closest?.('.compose-inline')||!event.target.matches('[data-button-action-amount],[data-mqtt-target^="action"]'))return;
 const bar=$('.compose-tests');
 if(bar)bar.outerHTML=panelTestBar(panel(),page());
});

/** Run a single explicit test through the same preview handlers as the live panel. */
function testSelectedKey(p,pg,gesture,button){
 if(button.disabled||!button.isConnected||panelDesign.mode!=='edit')return;
 const test=selectedKeyTest(p,pg,gesture,fixedGestureKeys(p,pg));
 if(!test)return;
 const index=panelDesign.slot;
 const key=()=>panelKeyNodes($('[data-compose-canvas]'))[index];
 const {action,native}=test;
 const alternate=action&&(action.startsWith('switch|')||ButtonFaces.screenTarget(action));
 const navigating=native||alternate||ButtonFaces.pageTarget(action)||['back','next','previous'].includes(action);
 if(!navigating)return testPreviewButton(button,action);

 const follow=()=>{
  if(p!==panel()||pg!==page()||panelDesign.slot!==index)return;
  const current=selectedKeyTest(p,pg,gesture,fixedGestureKeys(p,pg));
  if(!current||current.action!==action||current.native!==native)return render();
  if(native||alternate){
   panelDesign={mode:'live',slot:-1,gesture};
   render();
  }
  const node=key();
  if(!node)return;
  if(native)return node.click();
  if(current.link?.pin)return testPanelPin(node,p,pg,current.link,action);
  return testPreviewButton(node,action);
 };
 // Rendering the source again would reopen its assigned action over the destination.
 if(editor?.inlineKey)return leavePanelEditor(follow);
 return follow();
}

/** Bring the active settings into view on stacked screens and after selecting a low key. */
function focusDesignSettings(){
 const box=document.querySelector?.('.compose-inspector');
 if(!box)return;
 box.focus({preventScroll:true});
 const bounds=box.getBoundingClientRect();
 if(bounds.top<0||bounds.top+Math.min(260,bounds.height)>window.innerHeight)box.scrollIntoView({block:'start'});
}

/** Resolve the clicked content before leaving the current editor replaces the preview. */
function panelButtonField(index,event){
 if(index<2||panelDesign.slot!==index)return null;
 const screen=event.target.closest('.mini-screen');
 if(!screen)return null;
 const layer=event.target.closest('[data-preview-object]');
 if(layer)return Number(layer.dataset.previewObject);
 const part=panelPart(panel(),page(),index);
 const {side,slot}=part;
 const item=editor?.inlineKey&&editor.kind==='modules'&&editor.placement.slot===slot?editor.item:part.design;
 if(!item)return null;
 const background=item.backgroundIds?.[side];
 if(activeFreeButtonLayout(item,side))return background?-1:null;
 const measurement=ButtonFaces.measurement(item,side);
 if(!background&&!measurement&&!screen.textContent.trim()&&!screen.querySelector('img'))return null;
 return fixedButtonHit(screen,event.clientX,event.clientY,background,measurement);
}

/** Open the clicked layer directly, keeping the key edge available for Actions. */
function openPanelButtonObject(index,field){
 if(view!=='config'||panelDesign.mode!=='edit'||index<2||panelDesign.slot!==index)return;
 const p=panel(),pg=page();
 const open=()=>{
  const part=panelPart(p,pg,index);
  const same=editor?.inlineKey&&editor.kind==='modules'&&editor.placement.slot===part.slot&&editor.moduleSide===part.side;
  const item=same?editor.item:part.design;
  const free=Number.isInteger(field);
  if(!item)return;
  if(free&&field>=0&&!activeFreeButtonLayout(item,part.side)?.objects[field])return;
  if(!same){
   const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
   panelDesign={mode:'edit',slot:index,pending:panelDesign.pending,gesture:link?.gesture||'click'};
   if(!preparePanelPart(p,pg,{...part,group:'display'},false))return;
  }
  editor.moduleGroup='display';
  if(!free){
   render();
   focusFixedButtonPart($('#app'),part.side,field);
   return;
  }
  editor.objectGroup=null;
  editor.freeSelectByTap=false;
  if(editor.freeMulti)editor.freeMulti[part.side]=null;
  (editor.buttonBackgroundOpen??=[false,false])[part.side]=field===-1;
  (editor.freeFields??=[-1,-1])[part.side]=field;
  // Focusing the field uses the same selection handler as keyboard navigation.
  render();
  const focus=field===-1?'[data-free-background-back]':`[data-compose-canvas] [data-free-field="${field}"]`;
  $(focus)?.focus({preventScroll:true});
 };
 if(editor?.inlineKey&&panelDesign.slot===index)return open();
 return leavePanelEditor(open);
}

/** Select a key from its face, physical edge or corresponding overview tile. */
function inspectDesignKey(index,face='',deviceId=''){

 const part=panelPart(panel(),page(),index);
 const link=DevicePages.activeNavigationEntry(state,panel(),page(),part.button);
 panelDesign={mode:'edit',slot:index,face,deviceId,pending:panelDesign.pending,gesture:link?.gesture||'click'};
 render();
 focusDesignSettings();
}


/** Open an assigned gesture in the regular draft without touching navigation, templates or empty keys. */
function prepareAssignedPanelAction(p,pg){
 if(editor||panelDesign.mode!=='edit'||panelDesign.slot<0||panelDesign.destination||panelDesign.draft)return;
 const part=panelPart(p,pg,panelDesign.slot);
 const {design,slot,side,button}=part;
 const gesture=panelDesign.gesture||'click';
 const face=slot<0?design?.mainButtons:design;
 if(!face||DevicePages.navigationEntry(pg,button)?.gesture===gesture||
    gesture==='longpress'&&!ButtonFaces.canAssignLongPress(face,side))return;
 const action=ButtonFaces.action(face,side,gesture);
 if(!action||action==='none'||!preparePanelPart(p,pg,part,false))return;
 void completePanelActionFields(editor,action,side,gesture);
}

/** Resolve one switch from live data. Numeric limits and Flow choices need the editor catalogue. */
async function completePanelActionFields(draft,action,side,gesture){
 if(!catalog.selectiveLive||catalog.complete||studioActionLocked(action))return;
 const [type,id,capability]=action.split('|');
 const toggle=['toggle','on','off'].includes(type);
 const flow=type==='flow'||type==='advancedflow';
 if(!flow&&!toggle&&!NumericActions.isType(type))return;
 if(toggle&&(!id||!capability||numericTarget(id,capability)))return;
 draft.loadingAction=action;
 try{
  if(toggle)await refreshControllerValues([id+'|'+capability]);
  else await ensureEditorCatalogue();
 }catch(error){
  if(editor===draft)toast(studioError(error.message));
 }finally{
  delete draft.loadingAction;
 }
 if(editor!==draft||draft.moduleGroup!=='actions'||(panelDesign.gesture||'click')!==gesture||
    ButtonFaces.action(buttonActionDraft(),side,gesture)!==action)return;
 const root=$('#app .compose-inline');
 const mode=root?.querySelector('[data-button-action-mode]');
 if(!mode)return;
 const fields=document.createElement('div');
 fields.innerHTML=buttonActionEditor(buttonActionDraft(),side,gesture);
 // Keep the active controls mounted, including a picker already opening on this button.
 const caption=root.querySelector('[data-device-picker] span');
 const nextCaption=fields.querySelector('[data-device-picker] span');
 if(caption&&nextCaption)caption.textContent=nextCaption.textContent;
 if(toggle)return;
 if(flow){
  const target=root.querySelector('[data-button-action-target]');
  const choices=fields.querySelector('[data-button-action-target]');
  if(target&&choices)target.replaceChildren(...choices.childNodes);
  return;
 }
 const current=root.querySelector('.device-choice-field');
 const next=fields.querySelector('.device-choice-field');
 if(!current||!next||root.querySelector('[data-button-action-amount]'))return;
 while(current.nextSibling)current.nextSibling.remove();
 while(next.nextSibling)root.append(next.nextSibling);
}

/** Use the hardware gesture order in the inspector and in live mode. */
function moduleKeySummary(p,pg,template,part,device,gesture){
 const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
 if(link?.gesture===gesture)return studioT('Naar pagina')+' · '+(p.pages.find(q=>q.id===link.page)?.name||'');
 const key=fixedGestureKeys(p,pg).find(item=>item.button===part.button&&item.gesture===gesture);
 if(key?.name)return studioT(key.name);
 const none=studioT('Geen actie');
 const direct=template.lampPress==='toggle'||template.deviceType==='socket';
 if(device&&['lamp','media','cover'].includes(template.kind)){
  if(gesture==='click')return direct?studioT('Direct aan/uit schakelen'):studioT('Detailpagina');
  if(direct)return none;
  const codes=DevicePages.overviewShortcuts;
  if(gesture==='double'&&DevicePages.overviewShortcutAction(device,codes.primary))
   return studioT(template.kind==='media'?'Afspelen / pauzeren':template.kind==='cover'?'Openen / sluiten':'Aan / uit');
  if(gesture==='longpress'&&DevicePages.overviewShortcutAction(device,codes.lower)&&DevicePages.overviewShortcutAction(device,codes.raise))
   return studioT(template.kind==='media'?'Volume':'Dimmen');
 }
 return gesture==='click'?panelDesign.face||none:none;
}

/** Give the source tab the name of the actual choice for this module. */
function moduleSourceTitle(template){
 if(template.kind==='lamp')return ({room:'Ruimtes',socket:'Stekkers'})[template.deviceType]||'Lampen';
 return ({media:'Spelers',heat:'Kamers',cover:'Raambekleding',waste:'Afvalapp',energy:'Bronnen',
  weather:'Weerbron',charger:'Laadpaal',incidents:'Storingen'})[template.kind]||'Apparaten';
}

/** Share the inspector heading and keep the settings back button beside the title. */
function panelCaption(title,subtitle,template,back=false){
 const badge=template?`<span class="module-badge"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4">
   <rect x="1.5" y="2" width="13" height="12" rx="2"/><path d="M2 6h12M7 6v8"/></svg>${studioT('Sjabloon')}</span>`:'';
 return `<div class="compose-caption module-caption"><div><small>${esc(subtitle)}</small><h2>${esc(title)}</h2></div>
  ${badge}${back?panelCommand('close-settings','← '+studioT('Terug'),'','small'):''}</div>`;
}

/** Keep assigned keys inspectable without exposing editable press selectors on built-in modules. */
function moduleInspector(p,pg,part){
 const template=part.template,kind=template.kind,cmd=panelCommand;
 const values=panelDesign.pending?.original===template?panelDesign.pending.values:template;
 const selected=panelDesign.slot>=0;
 const device=selected&&pg.devices?.length&&DevicePages.overviewDevices(pg).find(item=>item.id===panelDesign.deviceId);
 const heading=selected?part.title+' · '+studioT(part.side?'Rechterknop':'Linkerknop'):pg.name;
 const linkable=selected&&(DevicePages.shortcutSlot(state,p,pg,part.button)||DevicePages.navigationEntry(pg,part.button));
 const tab=panelDesign.moduleTab||'actions';
 const controls=tab==='actions'&&linkable?panelLinkControls(p,pg,part):'';
 const source=moduleSourceTitle(template);
 const subtitle=selected?pg.name:modulePageKinds.includes(kind)||template.name?.toLowerCase()===pg.name.toLowerCase()?studioT(pageTemplateTitles[kind]):template.name;
 const tabs=[['actions','Acties'],['source',source],['look','Weergave']];
 const header=panelCaption(heading,subtitle,template)+
  `<div class="compose-tabs" data-module-tabs>${tabs.map(([id,label])=>cmd('module-tab',studioT(label),id,'',`aria-pressed="${id===tab}"`)).join('')}</div>`;
 if(tab==='source')return header+`<div data-compose-devices="${esc(studioT(source))}" aria-busy="true"></div>`;
 const summary=tab==='actions'&&selected?moduleKeySummary(p,pg,values,part,device,'click'):'';
 const result=selected?`<div class="compose-result"><strong>${esc(device?.name||panelDesign.face||pg.name)}</strong>
  ${summary!==panelDesign.face&&!controls?`<span>${esc(summary)}</span>`:''}
  ${!controls||kind==='incidents'||device?`<small>${studioT('Vast in sjabloon')}</small>`:''}</div>${controls}`:
  '<div class="module-assignments" data-module-assignments></div>';
 const look=tab==='look';
 const fields=look?moduleAppearanceFields(values):moduleActionFields(values);
 const fallback=!look&&pg.returnPage?
  `<div class="page-appearance" data-compose-return>${returnPageField(DevicePages.navigable(state,p),pg,pg.returnPage)}</div>`:'';
 return header+(look?cmd('screen-settings',studioT('Paginaknop')):result)+fallback+moduleOptionsForm(template,values,fields);
}

/** Render the same controls for module shortcuts and page settings. */
function moduleOptionsForm(template,values,fields){
 return fields||panelDesign.pending?`<form data-compose-options>
 <input type="hidden" name="kind" value="${esc(template.kind)}">${fields}
 <div class="compose-apply" hidden>
 <strong data-layout-warning ${template.lampLayout&&values.lampPress==='toggle'?'':'hidden'}>${studioT('Direct schakelen verwijdert de aangepaste indeling van de detailpagina.')}</strong>
 <button type="submit" hidden>${studioT('Opslaan')}</button></div></form>`:'';
}

/** Read the real rendered button assignments, including custom labels and hardware gaps. */
function showModuleAssignments(p,pg,nodes,keys,extra){
 const list=document.querySelector('[data-module-assignments]');
 if(!list)return;
 const rows=[];
 nodes.forEach((node,i)=>{
  if(!node)return;
  const entry=DevicePages.activeNavigationEntry(state,p,pg,keys[i]);
  const destination=entry&&p.pages.find(q=>q.id===entry.page);
  const names=extra.filter(key=>key.button===keys[i]&&key.name).map(key=>studioT(key.name));
  const label=destination?.name||node.dataset.faceLabel||names.join(' · ')||node.textContent?.trim();
  if(!label||label===studioT('Geen actie'))return;
  const position=(i<2?studioT('Hoofdscherm'):studioT('Knoppenbalk')+' '+Math.floor(i/2))+' · '+studioT(i%2?'Rechterknop':'Linkerknop');
  rows.push(`<div><span>${esc(position)}</span><strong>${esc(label)}</strong></div>`);
 });
 list.innerHTML=rows.length?`<small>${studioT('Vast in sjabloon')}</small>${rows.join('')}`:'';
 list.hidden=!rows.length;
}

/** Keep the action list in the inspector and let the existing editor validate each choice. */
function panelKeyActions(p,pg,part,gesture,face,link){
 const main=part.slot<0,side=part.side;
 if(link?.gesture===gesture||panelDesign.destination)return panelLinkControls(p,pg,part);
 if(gesture==='longpress'&&face&&!ButtonFaces.canAssignLongPress(face,side))
  return `<p>${studioT('Stel herhalen in bij 1× indrukken.')}</p>`;
 if(editor?.inlineKey)return buttonActionEditor(buttonActionDraft(),side,gesture);
 return `<h3>${studioT('Actie kiezen')}</h3><div class="compose-action-list">${panelActionChoices(main,gesture,face,side,link)}</div>`;
}

/** Keep the same gesture choices in the inspector and the footer. */
function panelActionChoices(main,gesture,face,side,link){
 const modes=availableButtonModes(main,gesture).filter(([id])=>id!=='none'&&(link||id!=='page')&&
  !(id==='adjust'&&gesture==='click'&&face&&studioActionLocked(ButtonFaces.action(face,side,'longpress'))));
 return (!link?panelCommand('destination',studioT('Naar pagina')):'')+
  modes.map(([id,label])=>panelCommand('choose-action',studioT(label),id)).join('');
}

/** Show only the settings for the selected key, tab and press type. */
function inspectButton(p,pg,part){
 const gesture=panelDesign.gesture||'click';
 const link=DevicePages.navigationEntry(pg,part.button);
 const draft=editor?.inlineKey?editor:null;
 const face=draft?buttonActionDraft():part.slot<0?part.design?.mainButtons:part.design;
 const group=draft?.moduleGroup||'actions';
 const tabs=[['actions','Acties']];
 if(part.slot>=0)tabs.push(['display','Weergave'],['lighting','Statuslampje']);
 else if(mainButtonRgbAvailable())tabs.push(['lighting','Knopverlichting']);
 const fields=group==='actions'?designGestures()+panelKeyActions(p,pg,part,gesture,face,link):
  part.slot<0?mainKeyLighting(buttonActionDraft(),part.side,true):moduleEditor(draft.item);
 return `<div class="compose-tabs">${tabs.map(([id,label])=>panelCommand('properties',studioT(label),id,'',`aria-pressed="${id===group}"`)).join('')}</div>
  ${draft?`<div class="compose-inline" id="module-settings">${fields}
   </div>`:fields}`;
}

/** Refresh the panel illustration without replacing the input being edited. */
function refreshPanelKeyPreview(){
 const box=$(editor?.drawTemplateButton?'#modal [data-compose-canvas]':'[data-compose-canvas]');
 if(box&&editor?.inlineKey)box.innerHTML=panelCanvas(panel(),page());
}

/** Reuse the native change handler including defaults for MQTT and numeric values. */
function choosePanelAction(mode){
 const input=$('.compose-inline [data-button-action-mode]');
 if(!input||![...input.options].some(option=>option.value===mode))return;
 input.value=mode;
 input.dispatchEvent(new Event('change',{bubbles:true}));
}

/** Retain edits across keys, pages and live preview without committing to the controller. */
function leavePanelEditor(next){
 if(!editor?.placement)return next();
 if(inlineDesignChanged()){
  if(!applyDesignEditor())return;
  editor=null;
  persist();
 }else editor=null;
 return next();
}

/** Only a populated, editable bar key can be cleared as a whole. */
function selectedPanelButton(p,pg){
 if(panelDesign.mode!=='edit'||panelDesign.slot<2||pg.templateId||editor?.defaultButton||
    editor?.inlineScreen||editor?.moduleGroup==='display')return;
 const part=panelPart(p,pg,panelDesign.slot);
 const {button,side,design}=part;
 if(!button||pg.deviceLinks?.[button-1]||design?.nativeViews?.[side])return;
 const link=DevicePages.navigationEntry(pg,button);
 if(link?.templateButton)return;
 const draft=editor?.inlineKey&&editor.placement?.slot===part.slot&&editor.moduleSide===side?editor.item:null;
 const actions=DevicePages.navigationGestures.map(gesture=>ButtonFaces.action(draft||design,side,gesture)).filter(action=>action!=='none');
 if(actions.some(action=>studioActionLocked(action)))return;
 if(link||actions.length||design&&(!DevicePages.shortcutSlot(state,p,pg,button)||design.backgroundIds?.[side]||
    Object.values(design.ledColors?.[side]||{}).some(Boolean)))return part;
}

/** Restore the originating key when leaving a module wizard without creating the page. */
function restoreModuleKey(){
 const source=panelDesign.draft?.shortcutSource||panelDesign.shortcutSource;
 if(!source||source.page!==page().id)return false;
 inspectDesignKey(DevicePages.navigationKeys(panel()).indexOf(source.button));
 return true;
}

/** Reject occupied keys both when opening the menu and when committing the module. */
function vacantPanelKey(p,pg,index){
 if(index<0||pg.templateId||!pg.enabled)return;
 const part=panelPart(p,pg,index);
 const {button,side,design}=part;
 if(!button||pg.deviceLinks?.[button-1]||DevicePages.navigationEntry(pg,button))return;
 if(index<2){
  if(design?.mainButtons&&DevicePages.navigationGestures.some(g=>ButtonFaces.action(design.mainButtons,side,g)!=='none'))return;
 }else if(design?.nativeViews?.[side]||design?.backgroundIds?.[side]||Object.values(design?.ledColors?.[side]||{}).some(Boolean)||
    !DevicePages.shortcutSlot(state,p,pg,button))return;
 return part;
}

/** Clear one key and its route in one undoable change, preserving the adjacent key. */
function clearPanelButton(p,pg){
 const part=selectedPanelButton(p,pg);
 if(!part)return;
 const {slot,side,design,button,index}=part;
 const reset=design&&stagePanelButton(p,pg,slot,side,design);
 if(reset===false)return;
 rememberPanelChange(reset?'button':'pages');
 if(reset)reset();
 if(pg.navigation){
  delete pg.navigation[button];
  if(!Object.keys(pg.navigation).length)delete pg.navigation;
 }
 panelDesign={mode:'edit',slot:index,gesture:'click'};
 mark();
 render();
}

/** Use the link shown under Actions, including local shortcuts on a fixed module. */
function selectedPanelLink(p,pg){
 if(panelDesign.mode!=='edit'||panelDesign.slot<0||editor?.defaultButton||editor?.inlineScreen||
    (editor?.moduleGroup||'actions')!=='actions'||(panelDesign.moduleTab||'actions')!=='actions')return;
 const {button}=panelPart(p,pg,panelDesign.slot);
 const link=DevicePages.navigationEntry(pg,button);
 if(link&&(!DevicePages.designTemplate(DevicePages.pageKind(state,pg))||link.gesture===(panelDesign.gesture||'click')))return link;
}

/** Keep both the trash and the confirmation next to the panel, outside the inspector. */
function panelLinkTools(){
 if(panelDesign.removing)return panelCommand('unlink',studioT('Koppeling verwijderen'),'','danger')+
  panelCommand('cancel-link',studioT('Annuleren'));
 return studioTrashButton(1,'data-action="compose-remove-link"',studioT('Koppeling verwijderen'))+screenAddMenu('');
}

/** Enable insertion for the editable surface, independently of the object selection. */
function panelObjectControls(){
 if(editor?.defaultButton)return freeButtonAddMenu(editor.item,0)||fixedButtonTrash();
 if(editor?.inlineScreen)return mainScreenTrashButton()+screenObjectToolbar(editor.item)+
  panelObjectListButton('data-action="screen-overview"')+screenMultiSelectButton()+screenLayerControls();
 if(editor?.inlineKey&&editor.kind==='modules'&&editor.moduleGroup==='display'){
  const tools=freeButtonAddMenu(editor.item,editor.moduleSide??0);
  return tools||fixedButtonTrash()+screenAddMenu('');
 }
 if(selectedPanelLink(panel(),page()))return panelLinkTools();
 const empty=!editor&&panelDesign.mode==='edit'&&vacantPanelKey(panel(),page(),panelDesign.slot);
 if(empty){
  const main=empty.slot<0;
  const full=panel().pages.length>=15;
  const items=panelCommand('link-module',studioT('Kant-en-klare module toevoegen'),'',full?'':'primary',full?'disabled':'')+
   panelActionChoices(main,panelDesign.gesture||'click',main?empty.design?.mainButtons:empty.design,empty.side);
  return screenTrashButton(0)+studioAddMenu(items,studioT('Actie kiezen'),true);
 }
 const selected=selectedPanelButton(panel(),page());
 return (selected?studioTrashButton(1,'data-action="compose-clear-button"',studioT('Knop leegmaken')):screenTrashButton(0))+screenAddMenu('');
}

/** Show only controls relevant to the selection below the shared toolbar. */
function panelDesignView(p,pg,remote){
 const mode=panelDesign.mode,cmd=panelCommand;
 const toolbar=panelDesignToolbar(p,pg);
 if(mode==='map')return toolbar+pageMapView(p);
 if(mode==='sample')return toolbar+panelSample(p,pg);
 const live=mode==='live',editable=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
 if(editable)prepareAssignedPanelAction(p,pg);
 const shown=mode==='shelf'&&panelDesign.candidate?withPanelPart(pg,panelPart(p,pg,Math.max(0,panelDesign.slot)).slot,panelDesign.candidate):pg;
 const draft=panelDesign.draft;
 const tools=!draft&&mode==='edit'?(editable||editor?.defaultButton?panelObjectControls():selectedPanelLink(p,pg)?panelLinkTools():''):'';
 const preview=editor?.defaultButton?defaultButtonPreview():draft?deviceHTML(p,draft.page):live||!editable?deviceHTML(p,pg,false,live):panelCanvas(p,shown);
 return `${toolbar}
  <div class="compose-work"><section class="box previewbox panel-page-preview">${draft?designPagePicker({...p,pages:[...p.pages,draft.page]},draft.page):designPagePicker(p,pg)}
   <div class="previewwrap" data-compose-canvas ${draft||mode==='template-settings'?'inert':''}>${preview}</div>
   ${shown!==pg?`<div class="compose-foot">${studioT('Voorbeeld')}</div>`:''}
   ${mode==='edit'&&!editor?.defaultButton?panelTestBar(p,pg):''}
   ${draft?'':live?`<div class="compose-foot">${cmd('edit','← '+studioT('Terug'))}</div>`:tools?`<div class="compose-foot">${tools}</div>`:''}
  </section><section class="box compose-inspector" tabindex="-1">
   ${mode==='manage'?panelOptions(p,remote):panelInspector(p,pg,editable)}
   </section></div>
  ${!live&&canUndoPanel()?`<div class="compose-nav">${cmd('undo','↶ '+studioT('Ongedaan maken'))}</div>`:''}`;
}

/** Validate changes with the same model used for placing a template, including shared incident pages. */
function commitPanelPages(p,pages,selected,layout={},applyAppearance){
 const candidate={...p,...layout,pages};
 const error=panelPagesError(p,candidate);
 if(error){toast(studioError(error));return false;}
 rememberPanelChange(applyAppearance?'button':'pages');
 if(applyAppearance)applyAppearance();
 Object.assign(p,candidate);
 panelDesign={mode:panelDesign.mode==='manage'&&layout.count!==undefined?'manage':'edit',slot:-1};
 mark();
 selectPage(selected);
 return true;
}

/** Name an empty or linked page, or rename the current page. */
function namePanelPage(p,pg,operation){
 const rename=operation==='rename',link=operation==='link-new';
 const origin=page(),button=DevicePages.navigationKeys(p)[panelDesign.slot];
 const title=studioT(rename?'Naam wijzigen':link?'Nieuwe pagina koppelen':'Lege pagina');
 const name=rename?pg.name:'';
 modal(title,p.name,`<form id="compose-name"><label class="field"><span>${studioT('Paginanaam')}</span>
  <input name="name" maxlength="80" required value="${esc(name)}"></label>
  </form>`,
  `<button data-action="close">${studioT('Annuleren')}</button><button type="submit" form="compose-name" class="primary">${studioT('Opslaan')}</button>`);
 const form=$('#compose-name');
 form.elements.namedItem('name').select();
 form.onsubmit=event=>{
  event.preventDefault();
  const nextName=form.elements.namedItem('name').value.trim();
  if(!nextName||panel()!==p||page()!==origin||!p.pages.includes(pg))return;
  const next=rename?{...pg}:{enabled:true,screen:null,modules:Array(p.count).fill(null)};
  if(!rename){next.id=newStudioUuid();delete next.canvasPosition;}
  next.name=nextName;
  const pages=link?linkedPageDraft(p,pg,next,button):rename?p.pages.map(q=>q===pg?next:q):[...p.pages,next];
  const from=link&&pages.find(q=>q.id===pg.id);
  const appearance=from&&from.navigation[button].gesture==='click'?prepareShortcutCopy(p,from,button,next):undefined;
  if(appearance===false)return;
  if(appearance)from.navigation[button].localButton=true;
  if(commitPanelPages(p,pages,next.id,{},appearance))closeModal();
 };
}

/** Return a new placement without mutating the previous page or any templates. */
function withPanelPart(pg,slot,id){
 if(slot<0)return {...pg,screen:id};
 const modules=pg.modules.slice();
 while(modules.length<=slot)modules.push(null);
 modules[slot]=id;
 return {...pg,modules};
}

/** Open the main display on the first render, without resetting a selection or an existing draft. */
function prepareDefaultPanelScreen(p,pg){
 if(editor||panelDesign.mode!=='edit'||panelDesign.slot!==-1||!DevicePages.designTemplate(DevicePages.pageKind(state,pg)))return;
 preparePanelPart(p,pg,{...panelPart(p,pg,0),index:-1},false);
}

/** Refresh source names without replacing the user's selected object or stealing focus. */
async function refreshPanelObjectNames(draft){
 if(!catalog.selectiveLive||catalog.complete||!draft.item.elements.some(element=>element.source))return;
 if(!await ensureEditorCatalogue()||editor!==draft||draft.screenSelection||draft.selectByTap)return;
 const props=$('.compose-screen .editorprops');
 if(props&&!props.contains(document.activeElement))props.innerHTML=screenSelectionProps(draft.item);
}

/** Attach the validated editor to the current panel without triggering another render. */
function preparePanelPart(p,pg,part,copy){
 const {design,slot,kind,side,index,template}=part;
 if(panel()!==p||page()!==pg||template&&(!design||copy))return;
 const fresh=copy||!design;
 // A new panel bar has no sample text on either physical key.
 const blank=kind==='modules'&&!design?{left:'',right:''}:null;
 prepareDesignDraft(design?.id,kind,fresh,blank);
 if(fresh){
  const id=editor.item.id;
  if(copy)editor.item=structuredClone({...design,id});
  if(copy&&kind==='modules'){editor.item.topLabels=DisplayModel.topLabels(design);delete editor.item.top;}
  editor.item.name=(pg.name+' · '+part.title).slice(0,50);
  editor.original=JSON.stringify(editor.item);
 }
 editor.placement={panel:p.id,page:pg.id,slot,previous:design?.id,template:pg.templateId};
 if(kind==='modules')editor.moduleSide=side;
 if(kind==='screens'&&index<0){
  editor.inlineKey=true;
  editor.inlineScreen=true;
  panelDesign={mode:'edit',slot:-1};
  void refreshPanelObjectNames(editor);
 }
 if(index>=0){
  editor.inlineKey=true;
  panelDesign.mode='edit';
  panelDesign.slot=index;
  const gesture=panelDesign.gesture||'click';
  editor.moduleGroup=part.group||'actions';
  editor.screenSections={...editor.screenSections,['module-actions-'+side]:gesture,keys:part.group==='lighting'?'lighting':gesture};
 }
 if(kind==='screens'&&index>=0){editor.editMainButtons=true;editor.mainButtonSide=side;}
 return true;
}

/** Render a part selected explicitly in the panel preview. */
function editPanelPart(p,pg,part,copy){
 if(preparePanelPart(p,pg,part,copy))editorRender();
}

/** Check the target again before committing a pending editor to a panel. */
function placementCurrent(placement){
 const p=panel(),pg=page();
 if(!p||p.id!==placement.panel||pg?.id!==placement.page||pg.templateId!==placement.template||placement.slot>=p.count)return false;
 if(placement.defaultButton)return true;
 return panelPart(p,pg,placement.slot<0?0:placement.slot*2+2).design?.id===placement.previous;
}

/** Bind only newly created designs, after the existing editor has validated the full draft. */
function attachPanelPart(placement,id){
 const p=panel(),pg=page();
 Object.assign(pg,withPanelPart(pg,placement.slot,id));
 p.dirty=true;
}

/** Handle only panel workspace commands. Direct device commands stay in the live preview. */
async function panelDesignAction(b,command,value){
 if(view!=='config'||!panel())return;
 const p=panel(),pg=page();
 if(panelDesign.removing&&command!=='unlink')panelDesign.removing=false;
 if(command==='settings-tab'){
  if(value==='template'){
   if(!editor?.defaultButton||!modulePageKinds.includes(DevicePages.resolve(state,pg.templateId)?.kind))return;
   return leavePanelEditor(()=>{
    panelDesign={mode:'template-settings',slot:-1,moduleTab:panelDesign.moduleTab};
    render();
    focusDesignSettings();
   });
  }
  if(panelDesign.mode==='template-settings')openDefaultButton(p,pg);
  if(value==='objects')return openFreeObjectList();
  const free=value==='style'&&activeFreeButtonLayout(editor.item,0);
  if(free?.objects?.length&&!editor.buttonBackgroundOpen?.[0]&&!freeIndices(0,free.objects.length).length)
   selectFreeField(0);
  return showDefaultButtonTab(value);
 }
 if(command==='screen-settings'){
  if(editor?.defaultButton)return;
  if(panelDesign.pending||$('#app [data-compose-devices]')?.sourceChanged?.()){
   if(!await stagePanelFields()||panel()?.id!==p.id||page()?.id!==pg.id)return;
  }
  return leavePanelEditor(()=>openDefaultButton(panel(),page()));
 }
 if(command==='object-list'||command==='close-settings'){
  if(editor?.inlineScreen)return;
  return leavePanelEditor(()=>{
   const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
   panelDesign={mode:'edit',slot:-1,moduleTab:panelDesign.moduleTab||'actions'};
   if(fixed)prepareDefaultPanelScreen(p,pg);
   render();
   focusDesignSettings();
  });
 }
 if(command==='test-key')return testSelectedKey(p,pg,value,b);
 // Tabs and press types share one draft. Only validate when leaving the key or saving.
 if(command==='gesture'){
  if(DevicePages.navigationGestures.includes(value)){
   panelDesign.gesture=value;
   panelDesign.destination=panelDesign.removing=panelDesign.pinOpen=false;
   render();
   document.querySelector?.('.compose-gestures [aria-pressed=true]')?.focus({preventScroll:true});
  }
  return;
 }
 if(editor?.inlineKey){
  // Let the user inspect settings and return to the same selection without closing the draft.
  if(editor.inlineScreen&&(command==='manage'||panelDesign.mode==='manage'&&
     (command==='back'||command==='edit'||command==='select'&&Number(value)<0))){
   showPanelDesign(panelDesign.mode==='manage'?'edit':'manage');
   focusDesignSettings();
   return;
  }
  if(command==='properties'){
   if(value===editor.moduleGroup)return;
   editor.moduleGroup=value;
   render();
   return;
  }
  if(command==='cancel-key'){
   editor=null;
   render();
   return;
  }
  return leavePanelEditor(()=>panelDesignAction(b,command,value));
 }
 if(editor?.placement){
  return leavePanelEditor(()=>{
   if(command!=='back'&&command!=='edit')showPanelDesign(command);
  });
 }
 const part=panelPart(p,pg,Math.max(0,panelDesign.slot));
 switch(command){
  case 'link-module':
   if(p.pages.length>=15||!vacantPanelKey(p,pg,panelDesign.slot))return;
   panelDesign={mode:'add',slot:-1,shortcutSource:{page:pg.id,button:part.button}};
   render();
   focusDesignSettings();
   break;
  case 'back':
   if(restoreModuleKey())break;
   showPanelDesign(panelDesign.mode==='sample'?'manage':panelDesign.draft?'add':'edit');break;
  case 'sample':panelDesign={mode:'sample',slot:-1,bars:panelDesign.bars??p.count};render();break;
  case 'exercise':panelDesign.exercise=!panelDesign.exercise;panelDesign.sheet=0;render();break;
  case 'previous-sheet':case 'more':stepPanelSheet(command==='more'?1:-1);break;
  case 'earlier':case 'later':moveDesignPage(p,pg,command==='earlier'?-1:1);break;
  case 'undo':undoPanelChange();break;
  case 'open':
   if(p.pages.some(q=>q.id===value)){
    panelDesign={mode:'edit',slot:-1};
    navigatePreviewTo(p,value,false);
   }
   break;
  case 'shelf':case 'sides':showPanelDesign(command,panelDesign.slot);break;
  case 'inspect':
   if(!part.template&&state[part.kind].some(item=>item.id===value)){panelDesign.candidate=value;render();}
   break;
  case 'apply':
   if(!part.template&&state[part.kind].some(item=>item.id===panelDesign.candidate))
    commitPanelPages(p,p.pages.map(q=>q===pg?withPanelPart(q,part.slot,panelDesign.candidate):q),pg.id);
   break;
  case 'take-side':
   takeDesignSide(p,pg,part,b.dataset.sourcePage,Number(value));break;
  case 'link-new':namePanelPage(p,pg,command);break;
  case 'manage':
   showPanelDesign(panelDesign.mode==='manage'?'edit':'manage',panelDesign.slot);
   focusDesignSettings();
   break;
  case 'destination':case 'cancel-link':case 'remove-link':
   panelDesign.destination=command==='destination';
   panelDesign.removing=command==='remove-link';
   render();break;
  case 'codes':
   showPanelDesign('manage');
   revealPanelPinSettings();break;
  case 'live':case 'edit':case 'add':case 'map':showPanelDesign(command);break;
  case 'select':
   if(Number(value)<0){
    if(!DevicePages.designTemplate(DevicePages.pageKind(state,pg)))return;
    editPanelPart(p,pg,{...panelPart(p,pg,0),index:-1},false);
    focusDesignSettings();
   }
   else inspectDesignKey(Number(value));
   break;
  case 'module-tab':{
   if(!part.template||!['actions','source','look'].includes(value)||value===(panelDesign.moduleTab||'actions'))return;
   if(panelDesign.pending?.error)return panelFormError($('#app [data-compose-options]'),panelDesign.pending.error);
   panelDesign={...panelDesign,moduleTab:value};
   render();
   break;
  }
  case 'properties':case 'choose-action':
   if(command==='properties'&&value==='actions'&&panelDesign.destination){
    panelDesign.destination=false;
    render();
    break;
   }
   panelDesign.destination=false;
   if(command==='properties'&&value==='actions'){
    const link=DevicePages.activeNavigationEntry(state,p,pg,part.button);
    if(link?.gesture===(panelDesign.gesture||'click')||b.getAttribute('aria-pressed')==='true')break;
   }
   {
    const open=()=>{
     editPanelPart(p,pg,{...part,group:command==='properties'?value:'actions'},false);
     if(command==='choose-action'&&editor?.inlineKey)choosePanelAction(value);
    };
    if(value==='choose-flow')await openWithEditorCatalogue(b,open);
    else open();
   }
   break;
  case 'copy':return openPageCopy(p);
  case 'blank':case 'rename':namePanelPage(p,pg,command);break;
  case 'home':selectPage(DevicePages.startPage(p,state).id);break;
  case 'clear-button':clearPanelButton(p,pg);break;
  case 'clear':
   if(!part.template)commitPanelPages(p,p.pages.map(q=>q===pg?withPanelPart(pg,part.slot,null):q),pg.id);
   break;
  case 'unlink':
   if(!selectedPanelLink(p,pg))return;
   panelDesign.destination=panelDesign.removing=panelDesign.pinOpen=false;
   selectedPageMapWire={panel:p.id,page:pg.id,button:part.button};
   updatePageMapWire(null);
   break;
 }
}

/** Route selection changes through the existing page and wire handlers. */
function panelDesignChange(input){
 if(input.hasAttribute('data-compose-page')&&(panelDesign.draft||panelDesign.pending||$('#app [data-compose-devices]')?.sourceChanged?.())){
  const value=input.value;
  input.value=panelDesign.draft?.page.id||page().id;
  return stagePanelFields().then(ok=>{
   const picker=$('#app [data-compose-page]');
   if(ok&&picker){picker.value=value;panelDesignChange(picker);}
  });
 }
 const p=panel(),pg=page(),value=input.value;
 if(input.hasAttribute('data-compose-title')&&editor?.defaultButton){
  const name=value.trim();
  input.value=pg.name;
  if(!name||name===pg.name||name.length>80)return;
  const error=panelPagesError(p,{...p,pages:p.pages.map(q=>q===pg?{...q,name}:q)});
  if(error)return toast(studioError(error));
  rememberPanelChange();
  if(!pg.templateId)editor.defaultName=name;
  if(!pg.templateId&&!pg.defaultButton&&!inlineDesignChanged()){
   editor.item.left=defaultFaceText(name);
   const layout=editor.item.buttonLayouts[0];
   layout.textFit=defaultFaceFit(editor.item.left,layout);
   editor.original=JSON.stringify(editor.item);
   const label=$('[data-face-text]');
   if(label)label.value=editor.item.left;
   refreshPanelKeyPreview();
  }
  input.defaultValue=input.value=pg.name=name;
  const caption=$('#app .compose-inspector > .compose-caption small');
  if(caption)caption.textContent=name;
  const option=$('[data-compose-page]')?.selectedOptions?.[0];
  if(option)option.textContent=name;
  mark();
  return;
 }
 if(input.hasAttribute('data-compose-module'))return startModulePage(input,p,pg);
 if(input.hasAttribute('data-compose-start-page')){
  if(panelDesign.mode==='manage')choosePanelStartPage(p,value);
  input.value=DevicePages.startPage(p,state)?.id||'';
  return;
 }
 if(input.hasAttribute('data-compose-filter')){
  panelDesign.filter=value;panelDesign.candidate=null;render();return;
 }
 if(input.hasAttribute('data-compose-page')){
  input.value=pg.id;

  if(!p.pages.some(q=>q.id===value))return;
  return leavePanelEditor(()=>{
   panelDesign.slot=-1;
   if(panelDesign.mode==='sample'){panelDesign.sheet=0;panelDesign.exercise=false;}
   else if(panelDesign.mode!=='live')panelDesign={mode:'edit',slot:-1};
   if(panelDesign.mode==='sample'||value===pg.id)selectPage(value);
   else navigatePreviewTo(p,value,false);
  });
 }
 if(input.hasAttribute('data-compose-bars')){
  const count=Number(value);
  if(!Number.isInteger(count)||count<(p.count?1:0)||count>DevicePages.MAX_BARS)return;
  if(panelDesign.mode==='sample'){
   panelDesign.bars=count;panelDesign.sheet=0;render();return;
  }
  if(!p.demo)return;
  const sample={...p,pages:p.pages.map(item=>({...item}))};
  DisplayModel.syncPanelBars(sample,Array.from({length:count},(_,i)=>i+1));
  if(!commitPanelPages(p,sample.pages,pg.id,{count:sample.count,barSlots:sample.barSlots}))input.value=String(p.count);
  return;
 }
 const part=panelPart(p,pg,Math.max(0,panelDesign.slot));
 if(input.hasAttribute('data-compose-design')&&!part.template&&state[part.kind].some(d=>d.id===value)){
  commitPanelPages(p,p.pages.map(q=>q===pg?withPanelPart(pg,part.slot,value):q),pg.id);
 }else if(input.hasAttribute('data-compose-link')){
  panelDesign.destination=false;
  linkPageMap({page:pg.id,button:part.button,gesture:panelDesign.gesture},value);
 }else if(input.hasAttribute('data-compose-pin')||input.hasAttribute('data-compose-pin-template')){
  const toggle=input.hasAttribute('data-compose-pin');
  panelDesign.pinOpen=toggle?input.checked:!!value;
  if(!toggle||!input.checked){
   applyLinkPin(pg,part.button,toggle?'':value);
   mark();
  }
  render();
 }else if(input.hasAttribute('data-compose-gesture')){
  selectedPageMapWire={panel:p.id,page:pg.id,button:part.button};
  panelDesign.destination=false;
  panelDesign.gesture=value;
  updatePageMapWire(value);
 }
}

// An undo entry belongs to one workspace and expires on any intervening write.
let panelUndo=null;

/** Capture only the affected design collections. Controller credentials and hardware stay outside undo. */
function rememberPanelChange(scope='pages'){
 if(typeof view==='undefined'||view!=='config'||typeof designRevision==='undefined'||!panel())return;
 const fields=scope==='screen'?['screens','globalElements']:scope==='button'?['modules']:
  scope==='switch'?['screens','modules']:scope==='template'?['pageTemplates']:[];
 const panels=scope==='template'?state.panels:[panel()];
 const before=structuredClone({
  layouts:panels.map(({id,pages,startPageId,count,barSlots})=>({id,pages,startPageId,count,barSlots})),
  values:Object.fromEntries(fields.map(key=>[key,state[key]]))
 });
 // Page copies only append new items. Retain the original arrays without cloning image data.
 if(scope==='page-copy')for(const key of pageCopyFields)before.values[key]=state[key];
 panelUndo={before,panel:panel().id,page:page().id,revision:designRevision+1,workspace:sharedPanelEditor?new WeakRef(sharedPanelEditor):null};
}

/** Reject stale history after switching workspaces or replacing the underlying panel layout. */
function canUndoPanel(){
 return panelUndo&&panelUndo.panel===panel()?.id&&(panelUndo.workspace?panelUndo.workspace.deref()===sharedPanelEditor:!sharedPanelEditor)&&
  panelUndo.revision===designRevision&&panelUndo.before.layouts.every(layout=>state.panels.some(p=>p.id===layout.id&&
   (p.demo||p.count===layout.count&&String(p.barSlots)===String(layout.barSlots))));
}

/** Apply one validated inverse change through the usual Studio draft path. */
function undoPanelChange(){
 if(!canUndoPanel())return;
 const {before,page:id}=panelUndo;
 const candidate={...state,...before.values,panels:state.panels.map(p=>{
  const layout=before.layouts.find(old=>old.id===p.id);
  if(!layout)return p;
  const next={...p,...layout,dirty:true};
  for(const key of ['startPageId','barSlots'])if(next[key]===undefined)delete next[key];
  return next;
 })};
 const error=panelPagesError(panel(),candidate.panels.find(p=>p.id===panel().id),candidate);
 if(error){toast(studioError(error));return;}
 panelUndo=null;
 state=candidate;
 resetPreviewHistory(panel(),false);
 panelDesign={mode:'edit',slot:-1};
 mark();
 selectPage(panel().pages.some(p=>p.id===id)?id:DevicePages.startPage(panel(),state).id);
}

/** Change the order used by navigation, leaving IDs, links and map coordinates intact. */
function moveDesignPage(p,pg,step){
 const pages=p.pages.slice(),i=pages.indexOf(pg);
 if(i<0||!pages[i+step])return;
 pages.splice(i,1);
 pages.splice(i+step,0,pg);
 const startPageId=DevicePages.startPage(p,state).id;
 if(commitPanelPages(p,pages,pg.id,{startPageId}))showPanelDesign('manage');
}

/** Select a library design without changing the saved page until Apply. */
function designShelf(p,pg,part){
 const {kind}=part,groups=libraryGroups(kind);
 const items=state[kind].filter(item=>!panelDesign.filter||libraryGroupFor(kind,item.id)?.id===panelDesign.filter);
 const list=items.map(item=>panelCommand('inspect',item.name,item.id,'',`aria-pressed="${item.id===panelDesign.candidate}"`)).join('');
 const chosen=items.find(item=>item.id===panelDesign.candidate);
 return `<h2>${studioT(kind==='screens'?'Hoofdschermen':'Knopschermen')}</h2>
  <label class="field"><span>${studioT('Groep')}</span><select data-compose-filter>
  ${actionOption('',studioT('Alle groepen'),panelDesign.filter||'')}
  ${groups.map(group=>actionOption(group.id,group.name,panelDesign.filter)).join('')}</select></label>
  <div class="compose-list">${list}</div>
  ${chosen?panelCommand('apply',studioT('Toepassen')+' · '+chosen.name,'','primary'):''}
  ${panelCommand('edit',studioT('Annuleren'))}`;
}

/** Offer one side of another button pair, without copying unrelated routes or PIN settings. */
function copySideChoices(p,pg,part){
 const items=[];
 for(const from of p.pages){
  if(!DevicePages.designTemplate(DevicePages.pageKind(state,from)))continue;
  for(let i=2;i<(p.count+1)*2;i++){
   const source=panelPart(p,from,i);
   if(!source.design||from===pg&&i===part.index)continue;
   const title=from.name+' · '+source.title+' · '+studioT(source.side?'Rechterknop':'Linkerknop');
   items.push(panelCommand('take-side',title,i,'',`data-source-page="${esc(from.id)}"`));
  }
 }
 return `<h2>${studioT('Knop kopiëren')}</h2><p>${studioT('Paginakoppelingen blijven op hun plaats.')}</p>
 <div class="compose-list">${items.join('')||studioT('Geen resultaten')}</div>${panelCommand('edit',studioT('Annuleren'))}`;
}

/** Reuse the native button editor and save the copy as its own pair. */
function takeDesignSide(p,pg,part,fromId,index){
 const from=p.pages.find(q=>q.id===fromId);
 if(!from||part.template&&!part.design||part.slot<0||index<2||index>2*p.count+1||!Number.isInteger(index))return;
 const source=panelPart(p,from,index);
 if(!source.design||panel()!==p||page()!==pg)return;
 editPanelPart(p,pg,{...part,group:'display'},!!part.design&&!part.template);
 copyButtonFields(source.design,source.side,editor.item,part.side);
 editorRender();
}

/** Identify template destinations without repeating the page name. */
function routeCard(p,link){
 const target=p.pages.find(q=>q.id===link?.page);
 if(!target)return '';
 const template=DevicePages.resolve(state,target.templateId);
 const badge=template?` <small>${studioT('Sjabloon')}${template.name&&template.name!==target.name?' · '+esc(template.name):''}</small>`:'';
 return `<button class="compose-target" type="button" data-action="compose-open" data-value="${esc(target.id)}">
 <span inert aria-hidden="true">${deviceHTML(p,target,true,false)}</span><strong>${studioT('Open pagina')} · ${esc(target.name)}${badge}</strong><b aria-hidden="true">›</b></button>`;
}

/** Keep creating and connecting a new blank page atomic. */
function linkedPageDraft(p,pg,next,button){
 const previous=DevicePages.navigationEntry(pg,button);
 const navigation={...pg.navigation,[button]:{page:next.id,gesture:previous?.gesture||panelDesign.gesture||'click',...(previous?.pin?{pin:previous.pin}:{})}};
 return [...p.pages.map(item=>item===pg?{...item,modules:[...item.modules],navigation}:item),next];
}

/** Render the real number of slots in an isolated, non-commanding preview. */
function panelSample(p,pg){
 const count=panelDesign.bars??p.count;
 const sample={...p,id:'sample:'+p.id,pages:p.pages.map(item=>({...item}))};
 DisplayModel.syncPanelBars(sample,Array.from({length:count},(_,i)=>i+1));
 const selected=sample.pages.find(q=>q.id===pg.id);
 const layout=DevicePages.layout(sample);
 const slots=Math.max(1,layout.select.length);
 const exercise=count>0&&panelDesign.exercise;
 if(exercise)sample.exampleLights=9;
 const size=exercise?sample.exampleLights:selected.devices?.length?DevicePages.overviewPage(selected).devices.length:
  selected.incidentCategories?.length?selected.incidentCategories.length+1+Number(previewFirmwareSupports(p,incidentAllListBuild)):0;
 const sheets=Math.max(1,Math.ceil(size/slots));
 const sheet=Math.min(panelDesign.sheet||0,sheets-1);
 sample.previewSheet=sheet;
 const lights={id:'sample-lights',kind:'lamp',overview:'status',name:studioT('Verlichting')};
 const html=exercise?lampOverviewPreview(lights,sample,DevicePages.templateStyle(lights,state)):deviceHTML(sample,selected,false,false);
 const step=panelCommand;
 return `<div class="compose-work"><section class="box previewbox">
  ${designPagePicker(p,pg)}<div class="previewwrap compose-sample" data-sheets="${sheets}" data-next="${layout.next}" data-back="${layout.back}">${html}</div>
  <div class="compose-foot">
   ${step('previous-sheet',studioT('Vorige'),'','',sheet?'':'disabled')}
   <strong>${sheet+1} / ${sheets}</strong>
   ${step('more',studioT('Meer'),'','',sheets>1?'':'disabled')}</div></section>
  <section class="box compose-inspector" tabindex="-1"><h2>${studioT('Alleen voorbeeld')}</h2>
  ${barCountField(sample)}
  ${count?step('exercise',exercise?studioT('Huidige pagina'):studioT('Probeer Meer met 9 lampen'),'','',`aria-pressed="${!!exercise}"`):''}
  <p>${studioT('Paneelhardware')} · ${p.count}</p>
  ${step('manage',studioT('Gereed'),'','primary')}</section></div>`;
}

/** One selector for the hardware summary and the full-size simulator. */
function barCountField(p){
 const slots=Array.from({length:DevicePages.MAX_BARS},(_,i)=>i+1);
 if(!p.count)slots.unshift(0);
 return `<label class="field"><span>${studioT('Aantal knoppenbalken')}</span><select data-compose-bars>
 ${slots.map(n=>actionOption(String(n),String(n),String(p.count))).join('')}</select></label>`;
}

/** Inspect module keys using their existing rendered labels and the controller's layout. */
function panelKeyNodes(root){
 const keys=[...root.querySelectorAll('.display-housing > .display-key')];
 return [keys[0],keys[1],...root.querySelectorAll('.bar > :is(.mini-button,.preview-key,.barhalf)')];
}

/** Obtain extra gesture assignments from the native module model. */
function fixedGestureKeys(p,pg){
 const template=DevicePages.resolve(state,pg.templateId);
 if(template?.kind==='energy')return energyPreviewControls(p,pg,template).keys;
 if(template?.kind==='weather')return WeatherTemplates.pageKeys(p,template);
 if(template?.kind==='charger')return DevicePages.chargerKeys(p,template);
 return [];
}

/** Make a passive physical key keyboard accessible without turning its label into an action. */
function bindPanelKey(node,handler){
 if(node.tagName!=='BUTTON'){
  node.removeAttribute('aria-hidden');
  node.tabIndex=0;
  node.setAttribute('role','button');
  node.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();node.click();}
  };
 }
 node.style.cursor='pointer';
 node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();handler(event);},true);
}

/** Use the module's existing appearance fields without making built-in actions editable. */
function inspectTemplateButton(index,label,id,event){
 const target=event.target;
 if(index<2||panelDesign.slot!==index||!target?.closest('.mini-screen')){
  return inspectDesignKey(index,label,id);
 }
 const text=target.closest('.mini-top,.mini-device-overview-label');
 const icon=target.closest('img,.mini-bottom,.mini-device-overview-icon');
 const glyph=target.closest('.energy-price-glyph');
 const control=id?.split(':')[1];
 const iconKey=target.closest('[data-face-icon]')?.dataset.faceIcon||
  (id?.startsWith('weather:')||id?.startsWith('energy:')?(control==='overview'?'title':control)+'Icon':'');
 const tab=$('[data-module-tabs] [data-value="look"]');
 if(!tab)return;
 if(panelDesign.moduleTab!=='look')tab.click();
 const form=$('[data-compose-options] [data-template-appearance]');
 if(!form||panelDesign.moduleTab!=='look')return;
 const iconButton=icon&&iconKey&&Array.from(form.querySelectorAll('[data-appearance-icon]'))
  .find(button=>button.dataset.appearanceIcon===iconKey);
 const keys=text?['buttonText','text']:glyph?['prices']:icon?['buttonIcon']:['buttonBackground'];
 let field=iconButton;
 for(const key of keys){
  if(field)break;
  const color=form.querySelector(`[data-appearance-color="${key}"]`);
  field=color?.closest('.palette-select')?.querySelector('[data-palette-open]');
 }
 if(field){
  field.focus({preventScroll:true});
  field.scrollIntoView({block:'nearest',container:'nearest'});
 }
}

/** Bind only the central panel, never library thumbnails or the normal overview. */
function mountDesignKeys(){
 const root=document.querySelector?.('#app [data-compose-canvas],#app .compose-sample');
 if(!root||editor?.defaultButton||panelDesign.mode==='template-settings')return;
 const p=panel(),pg=page(),sample=root.classList.contains('compose-sample');
 // Incident keys already dispatch their current list, detail or confirmation action.
 if(!sample&&panelDesign.mode==='live'&&DevicePages.pageKind(state,pg)==='incidents')return;
 const keys=DevicePages.navigationKeys(p);
 const extra=fixedGestureKeys(p,pg);
 const gesture=panelDesign.gesture||'click';
 const nodes=panelKeyNodes(root);
 if(!sample&&panelDesign.mode==='edit')showModuleAssignments(p,pg,nodes,keys,extra);
 const passiveLamps=!sample&&panelDesign.mode!=='live'&&DevicePages.pageKind(state,pg)==='lamp';
 if(!sample&&panelDesign.mode!=='live'&&!passiveLamps){
  const layout=DevicePages.layout(p);
  const display=root.querySelector?.('.display-housing > .screen');
  if(display&&!DevicePages.designTemplate(DevicePages.pageKind(state,pg))){
   const showModule=()=>inspectDesignKey(-1);
   if(display.querySelector('.visual-light-room')){
    display.addEventListener('click',showModule);
   }else{
    display.setAttribute('aria-label',studioT('Hoofdscherm'));
    bindPanelKey(display,showModule);
   }
  }
  root.querySelectorAll('.visual-light-room').forEach((tile,index)=>{
   const key=nodes[keys.indexOf(layout.select[index])];
   if(!key)return;
   tile.style.pointerEvents='auto';
   tile.setAttribute('aria-label',key.dataset.faceLabel||tile.textContent.trim());
   bindPanelKey(tile,()=>key.click());
  });
 }
 nodes.forEach((node,i)=>{
  if(!node)return;
  if(sample){
   const next=Number(root.dataset.next),back=Number(root.dataset.back);
   if(Number(root.dataset.sheets)>1&&(i+1===next||i+1===back)){
    node.setAttribute('aria-label',studioT(i+1===next?'Meer':'Terug'));
    bindPanelKey(node,()=>stepPanelSheet(i+1===next?1:-1));
   }
   return;
  }
  if(panelDesign.mode==='live'){
   bindLiveDesignKey(node,p,pg,i,gesture,extra);
   return;
  }
  if(node.dataset.action==='compose-select'||node.classList?.contains('compose-free-key'))return;
  const key=keys[i],part=panelPart(p,pg,i);
  // Only a template's fixed return control navigates in edit mode.
  const back=['back','weather:back','incident:back'].includes(node.dataset.faceId)||
   extra.some(item=>item.button===key&&item.gesture==='click'&&(item.back||item.id==='back'));
  if(back&&part.template&&!DevicePages.designTemplate(part.template.kind)){
   node.setAttribute('aria-label',studioT('Terug'));
   bindPanelKey(node,()=>{
    if(p!==panel()||pg!==page())return;
    panelDesign={mode:'edit',slot:-1};
    if(!returnFromPreviewPage(p,false))render();
   });
   return;
  }
  const title=part.title+' · '+studioT(i%2?'Rechterknop':'Linkerknop');
  const label=node.dataset.faceLabel||node.getAttribute('aria-label')||node.textContent.trim()||
   extra.filter(item=>item.button===key).map(item=>studioT(item.name)).join(' · ')||studioT('Geen actie');
  node.setAttribute('aria-label',title+' · '+label);
  node.setAttribute('aria-pressed',String(panelDesign.slot===i));
  bindPanelKey(node,event=>inspectTemplateButton(i,label,node.dataset.faceId,event));
 });
}

/** Change only the mock sheet, never send a command from a hardware sample. */
function stepPanelSheet(delta){
 const field=document.querySelector('.compose-sample');
 if(!field)return;
 const total=Number(field.dataset.sheets)||1;
 panelDesign.sheet=((panelDesign.sheet||0)+delta+total)%total;
 render();
}

/** Follow the effective gesture for the part actually shown, including temporary replacements. */
function bindLiveDesignKey(node,p,pg,i,gesture,extra){
 const button=DevicePages.navigationKeys(p)[i];
 const fixed=DevicePages.designTemplate(DevicePages.pageKind(state,pg));
 const parts=fixed?previewPageParts(p,pg):null;
 const source=parts?(i<2?parts.main:parts.bars[Math.floor(i/2)-1]):pg;
 const origin=p.pages.find(q=>q.id===parts?.routes[button])||source;
 const route=DevicePages.activeNavigationEntry(state,p,origin,button);
 const link=route?.gesture===gesture?route:null;
 const target=link&&p.pages.find(q=>q.id===link.page&&q.enabled);
 const alternate=activePreviewSubview(p,pg);
 const screenOverride=i<2&&ButtonFaces.screenTarget(alternate)&&screen(ButtonFaces.screenTarget(alternate));
 const replaced=screenOverride&&ButtonFaces.usesScreenButtons(alternate,screenOverride);
 // Template keys may have their own click handler even when the page routes the same gesture.
 if(gesture==='click'&&(!target||replaced||!link.pin&&(fixed||node.dataset.action==='simulate-button')))return;
 const moduleKey=!target&&extra.find(item=>item.button===button&&item.gesture===gesture);
 if(node.tagName==='BUTTON'&&target)node.disabled=false;
 const face=fixed?(i<2?(replaced?screenOverride:screen(source.screen))?.mainButtons:moduleBy(source.modules[Math.floor(i/2)-1])):null;
 const action=target&&!replaced?(DevicePages.switchConnection(state,origin,target)?'switch|':'page|')+target.id:
  fixed?ButtonFaces.action(face,i%2,gesture):moduleKey?.action;
 const device=!fixed&&pg.devices?.length&&DevicePages.overviewDevices(pg).find(item=>item.id===node.dataset.value);
 const shortcut=device&&!target&&moduleKeySummary(p,pg,DevicePages.resolve(state,pg.templateId),panelPart(p,pg,i),device,gesture);
 const label=target?.name||(shortcut?device.name+' · '+shortcut:moduleKey?studioT(moduleKey.name):action&&action!=='none'?actionLabel(action):studioT('Geen actie'));
 node.setAttribute('aria-label',studioT(pageMapGestureLabels[gesture])+' · '+label);
 node.title=label;
 bindPanelKey(node,()=>{
  if(p!==panel()||pg!==page())return;
  if(target&&link.pin&&!replaced)return testPanelPin(node,p,pg,link,action);
  if(!target&&!fixed&&node.matches(overviewPreviewSelector)){
   const model=DevicePages.resolve(state,pg.templateId);
   if(device&&model?.lampPress!=='toggle'){
    const shortcut={device,button:node};
    if(gesture==='double')return previewOverviewPrimary(shortcut);
    const codes=DevicePages.overviewShortcuts;
    if(gesture==='longpress'&&DevicePages.overviewShortcutAction(device,codes.lower)&&DevicePages.overviewShortcutAction(device,codes.raise))
     return previewOverviewCommand(shortcut,codes.lower);
   }
  }
  if(moduleKey?.view)return navigateDevicePagePreview('energy:'+moduleKey.view,node);
  if(moduleKey?.target)return testPreviewButton(node,'page|'+moduleKey.target);
  if(moduleKey?.back||moduleKey?.id==='back')return testPreviewButton(node,'back');
  if(moduleKey?.cancel&&!node.closest('.device')?.querySelector('[data-charger-cancel]:not([hidden])'))return toast(studioT('Actie niet beschikbaar'));
  if(moduleKey?.id&&DevicePages.pageKind(state,pg)==='weather')return navigateDevicePagePreview('weather:'+moduleKey.id,node);
  if(moduleKey&&catalog.homey!==true)return toast(studioT('Geen actie'));
  if(!action||action==='none')return toast(studioT('Geen actie'));
  if(!target&&(studioActionLocked(action)||checkActionInput(action)))return toast(studioT('Actie niet beschikbaar'));
  return testPreviewButton(node,action);
 });
}

/** Demonstrate the PIN interstitial with a public test sequence, never a user's credential. */
function testPanelPin(node,p,pg,link,action){
 const template=DevicePages.resolve(state,link.pin.templateId);
 const target=p.pages.find(q=>q.id===link.page);
 if(!target||template?.kind!=='pin')return toast(studioT('PIN-scherm'));
 const length=DevicePages.panelPinLength(p.pinSettings)||4;
 const test='123456'.slice(0,length);
 modal(studioT('PIN-scherm'),target.name,`<div class="compose-pin">${pinTemplatePreview(template,target.name,p.pinSettings?.instruction,length)}
 <strong>${studioT('Testcode')} · ${test}</strong>
 <div class="compose-digits">${[1,2,3,4,5,6,7,8,9,0].map(n=>`<button type="button" data-test-digit="${n}">${n}</button>`).join('')}</div>
 <output aria-live="polite"></output></div>`,`<button data-action="close">${studioT('Annuleren')}</button>`);
 const box=$('.compose-pin'),digits=box.querySelectorAll('[data-pin-slot]');
 let entry='';
 const draw=()=>digits.forEach((slot,i)=>slot.dataset.pinSlot=i<entry.length?'filled':i===entry.length?'next':'empty');
 draw();
 box.onclick=event=>{
  const key=event.target.closest('[data-test-digit]');
  if(!key)return;
  entry+=key.dataset.testDigit;
  if(entry===test){
   closeModal();
   if(node.isConnected&&p===panel()&&pg===page())void testPreviewButton(node,action);
   return;
  }
  if(entry.length===1)box.querySelector('output').textContent='';
  if(entry.length===length){entry='';box.querySelector('output').textContent=studioT('Probeer opnieuw');}
  draw();
 };
}
