(function(root,factory){
 const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./button-faces'):root.ButtonFaces,common?require('./display-model'):root.DisplayModel);
 if(common)module.exports=api;else root.ScreenObjects=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(ButtonFaces,DisplayModel){
 'use strict';
 function localCopy(element){const copy=structuredClone(element);delete copy.allScreens;delete copy.hiddenOnScreens;return copy;}
 function nudgeCopy(copy){
  const {x,y}=DisplayModel.normalize(copy);
  const {width,height}=DisplayModel.elementSize(copy);
  const nudge=(percent,size,limit)=>{
   const start=Math.round(percent*limit/100);
   const max=limit-size;
   const step=12;
   const next=max-start>=step||max-start>start?start+step:start-step;
   return Number((100*Math.max(0,Math.min(max,next))/limit).toFixed(4));
  };
  if(copy.align&&copy.align!==1)copy.align=1;
  copy.x=nudge(x,width,DisplayModel.WIDTH);
  copy.y=nudge(y,height,DisplayModel.HEIGHT);
 }
 function duplicate(state,editor,index,targetId){
  if(editor?.kind!=='screens'||!Number.isInteger(index)||!editor.item.elements[index])throw Error('Selecteer een onderdeel.');
  const same=targetId===editor.item.id,target=same?editor.item:state.screens.find(s=>s.id===targetId);
  if(!target)throw Error('Het doelscherm bestaat niet meer.');
  const queued=(editor.objectCopies||[]).filter(c=>c.targetId===targetId).length;
  if((target.elements||[]).filter(e=>!e.allScreens).length+queued>=40)throw Error('Maximaal 40 onderdelen per hoofdscherm.');
  const copy=localCopy(editor.item.elements[index]);
  if(same){nudgeCopy(copy);editor.item.elements.push(copy);return editor.item.elements.length-1;}
  (editor.objectCopies||=[]).push({targetId,element:copy});return index;
 }
 function layer(element){
  // The backdrop is painted first. Shared live objects without exceptions
  // are compiled into a separate view from page-specific objects.
  if(DisplayModel.isShape(element))return element.allScreens===true?'shared-shape':'shape';
  if(element.allScreens!==true)return 'local';
  return element.hiddenOnScreens?.length?'shared-with-exceptions':'shared';
 }
 function previousLayerIndex(screen,index){
  const element=screen.elements[index];
  if(!element||!DisplayModel.visibleOn(element,screen.id))return -1;
  const group=layer(element);
  return screen.elements.findLastIndex((other,i)=>i<index&&layer(other)===group&&DisplayModel.visibleOn(other,screen.id));
 }
 function moveBack(screen,index){
  const previous=previousLayerIndex(screen,index);
  if(previous<0)return index;
  const {elements}=screen;
  [elements[previous],elements[index]]=[elements[index],elements[previous]];
  return previous;
 }
 function commit(state,editor){
  const changes=new Map();
  for(const entry of editor.objectCopies||[]){
   const target=changes.get(entry.targetId)||state.screens.find(s=>s.id===entry.targetId);
   if(!target)throw Error('Het doelscherm bestaat niet meer.');
   if((target.elements||[]).length>=40)throw Error('Maximaal 40 onderdelen per hoofdscherm.');
   changes.set(target.id,{...target,elements:[...(target.elements||[]),localCopy(entry.element)]});
  }
  for(const [id,screen]of changes){state.screens[state.screens.findIndex(s=>s.id===id)]=screen;}
  for(const panel of state.panels||[])if(panel.pages?.some(p=>ButtonFaces.pageScreenIds(state,p).some(id=>changes.has(id))))panel.dirty=true;
  editor.objectCopies=[];return [...changes.keys()];
 }
 // Positions and widths are percentages of the LCD. Value heights are panel pixels.
 const mint='#9DE8C9', blue='#A8CDFB', gold='#FFD38B', white='#FFFFFF';
 const value=(source,x,y,width,fontBoxHeight,{textAlign='center',color=white,underline=false}={})=>({
  type:'value',source:'studio-system|'+source,x,y,width,fontBoxHeight,fontPixels:'auto',
  align:1,textAlign,color,underline,showUnit:false,...(source==='time'?{unitMode:'clock'}:{}),
 });
 const icon=(id,x,y,width,iconColor)=>({type:'icon',icon:id,x,y,width,align:1,iconColor});
 const calendar=(x,y,width,color)=>({
  type:'image',x,y,width,height:width*4/3,align:1,
  svg:`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 5H21V22H3Z M7 2V8 M17 2V8 M3 10H21 M7 14H9 M12 14H14 M17 14H19 M7 18H9 M12 18H14" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
 });
 function dateTimeLine(kind, source, selectedIcon){
  const reading=value(source,7,39,86,54,{textAlign:'left'});
  if(kind==='time'||selectedIcon)return [{...reading,valueIcon:selectedIcon||'clock'}];
  return [calendar(9,42,12.5,white),{...reading,x:25,width:68}];
 }
 const templates = [
  {id:'top-left',name:'Klok linksboven',elements:[
   icon('clock',6,6,8,mint),value('time',17,4,27,29,{textAlign:'left'}),
   value('date-short',6,20,38,21,{textAlign:'left',color:mint})]},
  {id:'top-right',name:'Klok rechtsboven',elements:[
   icon('clock',86,6,8,blue),value('time',55,4,28,29,{textAlign:'right'}),
   value('date-short',55,20,39,21,{textAlign:'right',color:blue})]},
  {id:'bottom-left',name:'Kalender linksonder',elements:[
   calendar(6,62,10,gold),value('date-day',20,58,24,48,{textAlign:'left'}),
   value('date-month',6,80,38,23,{textAlign:'left',color:gold})]},
  {id:'bottom-right',name:'Kalender rechtsonder',elements:[
   calendar(84,62,10,mint),value('date-day',55,58,24,48,{textAlign:'right'}),
   value('date-month',55,80,39,23,{textAlign:'right',color:mint})]},
  {id:'full-clock',name:'Grote klok',elements:[
   value('time',5,16,90,114),value('date-named',7,68,86,41,{color:mint})]},
  {id:'calendar-page',name:'Kalenderblad',elements:[
   value('date-weekday',8,5,84,32,{color:gold}),value('date-day',10,21,80,106),
   value('date-month',8,68,84,35,{color:gold}),value('date-year',22,85,56,23,{color:blue})]},
  {id:'underlined',name:'Onderstreepte klok',elements:[
   value('time',8,26,84,78,{underline:true}),value('date-short',14,65,72,27,{color:blue})]},
  {id:'split',name:'Datum en tijd naast elkaar',elements:[
   calendar(16,22,13,mint),icon('clock',71,22,13,blue),
   value('date-short',4,48,42,37,{color:mint}),value('time',54,45,42,48)]},
  {id:'agenda',name:'Agenda met weekdag',elements:[
   calendar(8,11,13,blue),value('date-weekday',26,9,68,31,{textAlign:'left',color:blue}),
   value('date-named',8,38,84,46,{textAlign:'left'}),value('time',8,67,84,37,{textAlign:'left',color:mint})]},
  {id:'numeric',name:'Datum in cijfers',elements:[
   value('date-short',5,20,90,76),value('date-weekday',8,59,84,35,{color:gold})]},
  {id:'daylight',name:'Dag met zon',elements:[
   icon('sun',7,15,24,gold),value('time',37,15,56,60,{textAlign:'left'}),
   value('date-weekday',8,51,84,30,{textAlign:'left',color:gold}),
   value('date-named',8,68,84,37,{textAlign:'left'})]},
  {id:'evening',name:'Rustige nachtklok',elements:[
   icon('moon',44,9,12,blue),value('time',12,31,76,75,{color:blue}),
   value('date-named',12,69,76,31)]},
  {id:'quarter-date-top-left',name:'Datumblok linksboven',elements:[
   value('date-weekday',1,1,48,26,{color:gold}),
   value('date-day',1,12,48,59),
   value('date-month',1,37,48,29,{color:gold})]},
  {id:'quarter-clock-top-right',name:'Klokblok rechtsboven',elements:[
   icon('clock',70,1,10,mint),
   value('time',51,15,48,53),
   value('date-short',51,38,48,27,{color:mint})]},
  {id:'quarter-climate-bottom-left',name:'Klok en temperatuur linksonder',elements:[
   value('time',1,51,48,58,{color:blue}),
   icon('temperature',2,79,13,mint),
   value('panel_temperature',16,76,33,52,{textAlign:'left'})]},
  {id:'quarter-climate-bottom-right',name:'Datum en temperatuur rechtsonder',elements:[
   value('date-named',51,51,48,40,{color:gold}),
   icon('temperature',52,74,13,gold),
   value('panel_temperature',65,70,34,64,{textAlign:'right'})]},
  {id:'date-header',name:'Datumstrook bovenaan',elements:[
   calendar(3,4,11,mint),value('date-weekday',17,3,47,28,{textAlign:'left',color:mint}),
   value('date-short',64,3,33,28,{textAlign:'right'}),
   value('date-named',17,16,80,39,{textAlign:'left'})]},
  {id:'clock-footer',name:'Klokstrook onderaan',elements:[
   icon('clock',4,74,14,blue),value('time',20,71,45,55,{textAlign:'left'}),
   value('date-short',65,75,31,29,{textAlign:'right',color:blue}),
   value('date-year',65,88,31,21,{textAlign:'right',color:blue})]},
  {id:'clock-climate-split',name:'Tijd en temperatuur naast elkaar',elements:[
   icon('clock',19,20,11,blue),icon('temperature',70,20,11,mint),
   value('time',3,41,46,65,{color:blue}),value('panel_temperature',51,41,46,65,{color:mint}),
   value('date-named',4,75,92,30)]},
  {id:'climate-large',name:'Grote temperatuur met datum',elements:[
   icon('temperature',11,20,22,blue),
   value('panel_temperature',34,12,62,103,{textAlign:'left'}),
   value('date-weekday',5,61,90,30,{color:blue}),
   value('date-named',5,76,90,35)]},
  {id:'weekday-large',name:'Tijd met grote weekdag',elements:[
   value('time',22,6,56,43,{color:mint}),
   value('date-weekday',2,29,96,93),
   value('date-named',8,73,84,35,{color:mint})]},
  {id:'date-underlined',name:'Datum onderstreept',elements:[
   calendar(45,8,10,gold),value('date-named',5,28,90,77,{underline:true}),
   value('date-year',16,66,68,46,{color:gold})]},
  {id:'calendar-clock-columns',name:'Kalender en klok in twee kolommen',elements:[
   value('date-day',3,14,46,102),
   value('date-month',3,57,46,32,{color:gold}),
   // Centre the temperature's visible text under the day digits, allowing space for the thermometer.
   {...value('panel_temperature',2.8,77,38.4,40,{color:blue}),fontFamily:'roboto-condensed',valueIcon:'temperature',
    colorScale:{stops:[
     {value:0,color:'#4A86FF'},{value:10,color:'#51D8F3'},{value:17,color:'#64DE91'},
     {value:19,color:'#F9E65C'},{value:20,color:'#FFCB50'},{value:21,color:'#FFA447'},
     {value:22,color:'#F64A31'},{value:23,color:'#D53833'},
    ]}},
   icon('clock',68,16,13,blue),
   value('time',53,41,44,48,{color:blue}),
   value('date-weekday',53,67,44,28)]},
  {id:'date-time-climate-stack',name:'Datum, tijd en temperatuur in drie regels',elements:[
   calendar(7,11,12,gold),value('date-short',23,8,70,46,{textAlign:'left',color:gold}),
   icon('clock',7,39,12,blue),value('time',23,36,70,46,{textAlign:'left',color:blue}),
   icon('temperature',7,67,12,mint),value('panel_temperature',23,64,70,46,{textAlign:'left',color:mint})]},
 ];
 function insertTemplate(editor,id){
  const template=templates.find(entry=>entry.id===id);
  if(editor?.kind!=='screens'||!template)return;
  const {elements}=editor.item;
  const localCount=elements.filter(e=>!e.allScreens).length;
  if(localCount+template.elements.length>40)throw Error('Maximaal 40 onderdelen per hoofdscherm.');
  elements.push(...structuredClone(template.elements));
  return elements.length-1;
 }
 return {localCopy,duplicate,previousLayerIndex,moveBack,commit,templates,insertTemplate,dateTimeLine};
});
