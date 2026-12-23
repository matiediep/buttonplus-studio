/* Main-screen layouts build ordinary Studio elements and use existing panel media rules. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./numeric-actions'),require('./display-model'),require('./icon-library'),require('./device-templates'),require('./value-color-scale'));
 else root.ValueLayouts=factory(root.NumericActions,root.DisplayModel,root.IconLibrary,root.DeviceTemplates,root.ValueColorScale);
})(globalThis,function(Numeric,Display,Icons,Templates,ColorScale){
 'use strict';
 const colors={blue:'#70BFFF',teal:'#65D9D1',green:'#70DE9F',amber:'#FFC162',red:'#FF8177',muted:'#AABBC6'};
 const meterLayouts={
  'level-segments':{name:'Segmenten',style:'segments',box:{x:9,y:68,width:82,fontBoxHeight:34},reading:{y:29}},
  'level-arc':{name:'Halve boog',style:'arc',box:{x:22,y:23,width:56,fontBoxHeight:108},reading:{x:32,y:46,width:36,fontBoxHeight:38}},
  'level-bars':{name:'Oplopende balkjes',style:'bars',box:{x:43,y:31,width:49,fontBoxHeight:121},
   reading:{x:4,y:37,width:35,fontBoxHeight:94,valueIconPosition:'above',textAlign:'center'}},
  'volume-waves':{name:'Luidsprekergolven',style:'waves',volume:true,
   box:{x:31,y:24,width:38,fontBoxHeight:100},reading:{x:29,y:70,width:50,fontBoxHeight:44}},
  'volume-dial':{name:'Draaiknop',style:'dial',volume:true,
   box:{x:31,y:22,width:38,fontBoxHeight:109},reading:{x:29,y:70,width:50,fontBoxHeight:44}},
  'volume-ruler':{name:'Volumeliniaal',style:'ruler',volume:true,
   box:{x:7,y:55,width:86,fontBoxHeight:84},reading:{x:29,y:23,width:50,fontBoxHeight:52}}
 };
 const layouts=[
  ['temperature','Temperatuur'],['battery','Accuniveau'],['humidity','Luchtvochtigheid'],
  ['power','Vermogen'],['generic','Overige meetwaarde'],['level','Vulbalk'],
  ...Object.entries(meterLayouts).map(([id,{name}])=>[id,name]),
  ['status','Status'],
  ['traffic','Verkeerslicht'],['traffic-exact','Verkeerslicht op exacte waarden'],['countdown','Aftellen'],['trend','Trend']
 ].map(([id,name])=>({id,name}));
 const standard={
  measure_temperature:'temperature',target_temperature:'temperature',panel_temperature:'temperature',
  measure_battery:'battery',measure_humidity:'humidity',measure_power:'power',
  locked:'status',onoff:'status',alarm_contact:'status',alarm_motion:'status'
 };
 const unit=c=>String(c?.units||'').trim();
 const isPowerUnit=c=>/^(?:[kmgt]?w|watt)$/i.test(unit(c));
 const isEnergyUnit=c=>/^[kmgt]?(?:wh|j)$/i.test(unit(c));
 const base=c=>c?.id?.split('.')[0];
 const isVolume=c=>c?.type==='number'&&base(c)==='volume_set';
 const isTime=c=>['s','min','h','ms'].includes(unit(c));
 const finite=Number.isFinite;
 function recommend(c){
  const id=base(c);
  const named=Object.hasOwn(standard,id)?standard[id]:undefined;
  if(named&&(named==='status'||c.type==='number'))return named;
  if(c?.type==='boolean'||c?.type==='enum')return 'status';
  if(c?.type!=='number')return 'generic';
  if(id==='dim')return 'level-segments';
  if(isVolume(c))return 'volume-waves';
  if(['°C','°F','K'].includes(unit(c)))return 'temperature';
  if(['% RV','% RH'].includes(unit(c)))return 'humidity';
  if(isPowerUnit(c)||isEnergyUnit(c))return 'power';
  if(id==='measure_co2' || id==='measure_pm25')return 'traffic';
  return 'generic';
 }
 function available(c){
  const numerical=c?.type==='number';
  return layouts.filter(({id})=>meterLayouts[id]?.volume?isVolume(c):['generic','status','traffic-exact'].includes(id)||numerical);
 }
 function limits(c, fallback=[0,100]){
  const factor=Numeric.scale(c);
  const min=c.min*factor,max=c.max*factor;
  return finite(c.min)&&finite(c.max)&&min<max?[min,max]:fallback;
 }
 function defaults(id,c){
  if(id==='countdown')return {max:finite(c.max)&&c.max>0?c.max*Numeric.scale(c):null};
  if(id==='traffic'){
   if(base(c)==='measure_co2'||unit(c)==='ppm')return {min:800,max:1200};
   const [min,max]=limits(c);
   return {min:min+(max-min)/3,max:min+(max-min)*2/3};
  }
  const [min,max]=limits(c);
  return {min,max,...(id==='volume-ruler'?{marker:min+(max-min)*.75}:{})};
 }
 function powerBands(capability,custom=[]){
  const symbol=unit(capability),measure=symbol.toLowerCase();
  const prefix=symbol.startsWith('m')?1e-3:({k:1e3,m:1e6,g:1e9,t:1e12}[measure[0]]||1);
  const factor=isPowerUnit(capability)?prefix:isEnergyUnit(capability)?prefix/(measure.endsWith('wh')?1000:3.6e6):1;
  const fallback=isPowerUnit(capability)?[100,500,1500]:isEnergyUnit(capability)?[1,5,15]:[25,50,75];
  const normalizer=Numeric.scale(capability);
  const min=capability.min*normalizer,max=capability.max*normalizer;
  const limits=finite(capability.min)&&finite(capability.max)&&min<max
   ? [1,2,3].map(step=>Number((min+(max-min)*step/4).toPrecision(12)))
   : fallback.map(value=>value/factor);
  return [null,...limits].map((min,i)=>({
   min,...icon('bolt',['muted','teal','amber','red'][i]),...custom[i]
  }));
 }
 function trafficValues(capability){
  if(capability.type==='boolean')return ['true','false'];
  if(capability.type==='enum'&&Array.isArray(capability.values))return [...new Set(capability.values.map(value=>Display.iconValueKey(value.id)).filter(Boolean))];
  return [];
 }
 function trafficRows(capability,settings={},exact=false){
  const choices=trafficValues(capability);
  const count=exact?(settings.trafficCount??(choices.length>=3?3:2)):3;
  const initial=choices.length?choices:capability.type==='number'?['1','0','2']:['on','off','standby'];
  const tones=count===2?['green','red']:['green','amber','red'];
  return tones.map((tone,index)=>({
   value:initial[index]||'',color:colors[tone],...settings.trafficRows?.[index],
  }));
 }
 function trafficRules(capability,settings,exact){
  const rows=trafficRows(capability,settings,exact);
  const dot=({color,colorId})=>({icon:'status-dot',color,...(colorId?{colorId}:{})});
  if(!exact)return ranges([null,settings.min,settings.max].map((min,index)=>[min,dot(rows[index])]));
  return {options:rows.map(row=>({value:Display.iconValueKey(row.value),...dot(row)})),fallback:{hidden:true}};
 }
 function validPowerBands(bands){
  return bands.slice(1).every(({min},i)=>finite(min)&&(i===0||min>bands[i].min));
 }
 function batteryBands(custom=[],iconId,colorId){
  return [
   [null,'battery-0','red'],[20,'battery-25','amber'],
   [50,'battery-75','teal'],[80,'battery-100','green']
  ].map(([min,id,tone],index)=>({min,...icon(iconId||id,tone),colorId,...custom[index]}));
 }
 function validBatteryBands(bands){
  return validPowerBands(bands)&&bands[1].min>0&&bands.at(-1).min<=100;
 }
 const scale=(values,tones)=>({stops:values.map((value,i)=>({value,color:colors[tones[i]]}))});
 const barColorScale=()=>scale([0,25,50,75,100],['blue','teal','green','amber','red']);
 const icon=(id,tone)=>({icon:id,color:colors[tone]});
 const text=text=>({mode:'text',text});
 function ranges(entries){return {ranges:true,options:entries.map(([min,choice],i)=>({min,value:String(i+1),...choice})),fallback:{hidden:true}};}
 function bandRules(bands){
  return ranges(bands.map(({min,icon,color,colorId})=>[min,Icons.isMulticolor(icon)?{icon}:
   {icon,color,...(colorId?{colorId}:{})}]));
 }
 function reading(choice, options={}){
  const {value:source,capability:c}=choice;
  return {type:'value',source,text:'',x:7,y:34,width:86,fontPixels:'auto',fontBoxHeight:74,
   textAlign:'center',align:1,rounding:c.type==='number'?1:null,showUnit:true,...options};
 }
 function label(caption,y=8,x=7,width=86,fontSize=2){
  // The wire stores fixed labels in a 96-byte, single-line text field.
  const clean=[...String(caption||'—').normalize('NFC').replace(/[\u0000-\u001f\u007f\uD800-\uDFFF\u{10000}-\u{10ffff}]/gu,' ')].slice(0,32).join('').trim()||'—';
  return {type:'text',text:clean,x,y,width,fontSize,textAlign:'center',color:colors.muted};
 }
 function media(choice,nativeMedia,options={}){
  return reading(choice,{x:44,y:25,width:12,fontBoxHeight:48,showUnit:false,nativeMedia,...options});
 }
 const readingIcons={temperature:'temperature',humidity:'humidity',power:'bolt',countdown:'clock'};
 function withReadingIcon(object,id){
  return {...object,valueIcon:id,textAlign:object.valueIconPosition?'center':'left'};
 }
 const isMeterLayout=id=>id==='level'||Object.hasOwn(meterLayouts,id);
 function meter(choice,settings,y,box={}){
  return media(choice,{meter:settings,options:[],fallback:{hidden:true}},
   {x:12,y,width:76,fontBoxHeight:17,color:colors.teal,...box});
 }
 function batterySource(device, choice){
  if(!device || !choice || base(choice.capability)==='measure_battery')return null;
  const capabilities=device.capabilities.filter(c=>c.getable&&c.type==='number'&&base(c)==='measure_battery');
  const variant=choice.capability.id.slice(base(choice.capability).length);
  const capability=capabilities.find(c=>c.id==='measure_battery'+variant) ||
   capabilities.find(c=>c.id==='measure_battery') || (capabilities.length===1 ? capabilities[0] : null);
  return capability ? {value:device.id+'|'+capability.id,capability} : null;
 }
 function addBattery(objects,config){
  if(!config.battery)return objects;
  const top=205,gap=5,height=26;
  const boxes=objects.map(Display.mainBox);
  const bottom=Math.max(...boxes.map(box=>box.y+box.height));
  const factor=Math.min(1,(top-gap)/bottom);
  const layout=factor===1 ? objects : objects.map((object,index)=>{
   const box=boxes[index];
   const height=Math.max(1,Math.floor(box.height*factor));
   const heightField=object.trendChart?'fontBoxHeight':'boxHeight';
   return {...object,y:box.y*factor*100/Display.HEIGHT,[heightField]:height};
  });
  const y=top*100/Display.HEIGHT;
  const iconId=config.batteryIcon||'battery';
  const box={x:68,y,width:height*100/Display.WIDTH,boxHeight:height};
  const glyph=!config.batteryBands&&(config.batteryIcon||config.batteryColorId)
   ?{type:'icon',icon:iconId,...box,...(config.batteryColorId&&!Icons.isMulticolor(iconId)?{iconColorId:config.batteryColorId}:{})}
   :media(config.battery,bandRules(batteryBands(config.batteryBands)),box);
  return [...layout,
   glyph,
   reading(config.battery,{x:78,y,width:18,boxHeight:height,unit:'%',rounding:0,textAlign:'left'})];
 }
 function elements(id, choice, config={}, t=value=>value){
  if(Templates.supports(id,choice.capability))
   return Templates.build(id,choice,config,t,{label,reading,media,meter,icon,text,ranges,colors});
  return addBattery(baseElements(id,choice,config,t),config);
 }
 function baseElements(id, choice, config, t){
  const c=choice.capability,title=label(choice.title||choice.name),setting={...defaults(id,c),...config};
  const sameUnit=unit(c);
  const defaultIcon=(source,layout)=>{
   const capability=source.capability;
   const readingIcon=readingIcons[layout]||readingIcons[recommend(capability)];
   if(readingIcon)return readingIcon;
   if(capability.type==='number'&&(isPowerUnit(capability)||isEnergyUnit(capability)))return 'bolt';
   return ({dim:'sun',volume_set:'volume-up'}[base(capability)])||'info';
  };
  const raw=(options={})=>withReadingIcon(reading(choice,{x:20,width:73,...options}),config.icon||defaultIcon(choice,id));
  const near=(native,options)=>media(choice,native,options);
  const mediaRow=(rule,y,height,options={})=>{
   const selectedIcon=id==='power'||id==='battery'?undefined:config.icon;
   const paint=entry=>selectedIcon&&entry.icon?{...entry,icon:selectedIcon}:entry;
   const glyph=near({...rule,options:rule.options.map(paint),fallback:paint(rule.fallback)},
    {x:19,y,width:height*100/Display.WIDTH,boxHeight:height});
   const position={x:glyph.x+glyph.width+1,y,width:72-glyph.width,boxHeight:height,textAlign:'left'};
   const value=options.options?near(options,position):reading(choice,{...options,...position});
   return [glyph,value];
  };
  if(Object.hasOwn(meterLayouts,id)){
   const {style,box,reading:position}=meterLayouts[id];
   const percent=Numeric.scale(c)===100||sameUnit==='%';
   // Put the reading above the opaque raster layer when it sits inside the arc.
   const {min,max,marker}=setting;
   return [title,meter(choice,{min,max,style,...(style==='ruler'?{marker}:{})},box.y,
    style==='bars'?{...box,...(setting.barAppearance??{colorScale:barColorScale()})}:box),
    raw({...position,...(percent?{unit:'%',rounding:0}:{})})];
  }
  switch(id){
   case 'temperature': {
    const stops=sameUnit==='°F'?[32,68,95]:sameUnit==='K'?[273.15,293.15,308.15]:[0,20,35];
    return [title,raw({y:33,unit:sameUnit||'°C',rounding:1,colorScale:scale(stops,['blue','teal','red'])})];
   }
   case 'battery':
    return [title,...mediaRow(bandRules(batteryBands(config.batteryBands,config.batteryIcon||config.icon,
     config.batteryColorId)),34,58,{unit:'%',rounding:0})];
   case 'humidity':
    return [title,raw({unit:sameUnit||'%',rounding:0,
     colorScale:scale([30,50,70],['amber','green','blue'])})];
   case 'power':
    return [title,...mediaRow(bandRules(powerBands(c,config.powerBands)),34,58,{rounding:sameUnit.toLowerCase()==='w'?0:2})];
   case 'level': return [title,raw(),meter(choice,{min:setting.min,max:setting.max},73)];
   case 'status': {
    if(c.type!=='boolean'){
     const known={
      charging:['charging','teal'],running:['play','teal'],ready:['check','green'],done:['check','green'],
      error:['warning','red'],fault:['warning','red'],idle:['pause','muted'],off:['off','muted'],on:['on','green']
     };
     const options=(Array.isArray(c.values)?c.values:[]).slice(0,Display.MAX_ICON_VALUES).flatMap(item=>{
      const value=Display.iconValueKey(item.id);
      const id=value.toLowerCase();
      if(!value||!Object.hasOwn(known,id))return [];
      return [{value,...icon(...known[id])}];
     });
     return [title,...mediaRow({options,fallback:icon('info','blue')},36,54,{showUnit:false})];
    }
    const locked=base(c)==='locked',contact=base(c)==='alarm_contact';
    const icons=locked?['unlock','lock']:contact?['door-closed','door-open']:['off','on'];
    const names=locked?['Van het slot','Op slot']:contact?['Dicht','Open']:['Uit','Aan'];
    const choices=(build)=>['false','true'].map((value,i)=>({value,...build(i)}));
    return [title,...mediaRow({options:choices(i=>icon(icons[i],i&&!contact||!i&&contact?'green':'amber')),fallback:{hidden:true}},
     36,54,{options:choices(i=>text(t(names[i]))),fallback:text('—')})];
   }
   case 'traffic':
   case 'traffic-exact':
    return mediaRow(trafficRules(c,setting,id==='traffic-exact'),39,54,
     Numeric.scale(c)===100?{unit:'%',rounding:0}:{});
   case 'countdown':
    return [title,raw({...(!isTime(c)&&!sameUnit?{unit:'min'}:{}),y:30}),
     ...(finite(setting.max)&&setting.max>0?[meter(choice,{min:0,max:setting.max,invert:true},67)]:[]),
     label(t('Resterend'),79)];
   case 'trend':
    return [title,...mediaRow({trend:true,options:[{value:'up',...icon('up','green')},{value:'down',...icon('down','blue')},
     {value:'flat',...icon('minus','muted')}],fallback:{hidden:true}},29,54),
     reading(choice,{x:9,y:64,width:82,fontBoxHeight:58,showUnit:false,trendChart:true,color:colors.teal})];
   default: return [title,raw()];
  }
 }
 const METER_STEPS=10;
 const meterLevels=({style}={})=>style==='air-quality'?[0,1,2,3]:
  ['temperature-track','target-marker','shade-position','track-progress'].includes(style)?[0,2,4,6,8,10]:
   Array.from({length:METER_STEPS+1},(_,level)=>level);
 function volumeWaveLevel(percent){
  return Number.isFinite(percent)?Math.ceil(Math.min(100,Math.max(0,percent))/20)*2:0;
 }
 function meterFrame(level,style){
  // The arc is continuous. Ten images leave room for both ten-segment meters in one panel design.
  const steps=style==='arc'?9:style==='waves'?5:METER_STEPS;
  return Math.round(Number(level)/METER_STEPS*steps)/steps;
 }
 function rawNumber(capability){
  return typeof capability?.value==='number' && finite(capability.value) ? capability.value*Numeric.scale(capability) : null;
 }
 function meterPosition(meter,n,capability,reference){
  const {min,max,invert}=meter;
  if(n===null||!finite(min)||!finite(max)||max<=min)return null;
  const duration=meter.reference?Display.durationSeconds(reference):null;
  const elapsed=meter.reference?Display.durationSeconds(capability):null;
  if(meter.reference&&(!(duration>0)||elapsed===null))return null;
  const raw=meter.reference?elapsed/duration:(n-min)/(max-min);
  const ratio=Math.max(0,Math.min(1,raw));
  return invert?1-ratio:ratio;
 }
 function meterPreviewLevel(media,capability,reference){
  if(!['target-marker','ring'].includes(media.meter.style))return mediaKey(media,capability,capability?.value,reference);
  const ratio=meterPosition(media.meter,rawNumber(capability),capability,reference);
  return ratio===null?'—':Math.round(ratio*1000)*METER_STEPS/1000;
 }
 function mediaKey(media,capability,exactValue=capability?.value,reference){
  const n=rawNumber(capability);
  if(media.meter){
   const {thresholds}=media.meter;
   const ratio=meterPosition(media.meter,n,capability,reference);
   if(ratio===null)return '—';
   if(thresholds)return String(thresholds.filter(value=>n>=value).length);
   if(media.position)return String(Math.round(ratio*1000));
   const levels=meterLevels(media.meter);
   return String(levels[Math.round(ratio*(levels.length-1))]);
  }
  if(media.ranges)return n===null?'—':media.options.findLast(row=>row.min===null||n>=row.min)?.value||'—';
  if(media.sign)return n===null?'—':n<0?'negative':n>0?'positive':'zero';
  if(media.trend){
   const prev=capability?.previousValue;
   return n===null||!finite(prev)?'—':capability.value>prev?'up':capability.value<prev?'down':'flat';
  }
  return Display.iconValueKey(exactValue)||'—';
 }
 function bindingMedia(media,withText=false){
  const meter=media.meter;
  const selection=meter?{meter:{
   min:meter.min,max:meter.max,...(meter.invert===undefined?{}:{invert:meter.invert}),
   ...(meterLevels(meter).length===METER_STEPS+1?{}:{style:meter.style}),
   ...(meter.reference?{reference:meter.reference}:{}),...(meter.thresholds?{thresholds:meter.thresholds}:{})
  }}:media.ranges?{
   ranges:true,options:media.options.map(({min,value})=>({min,value}))
  }:media.sign?{sign:true}:media.trend?{trend:true}:undefined;
  if(!withText)return selection;
  const choices=media.options.map(({value,text,hidden})=>[value,hidden?' ':text]);
  return {...selection,text:{choices,fallback:media.fallback.hidden?' ':media.fallback.text}};
 }
 function bindingValue(media,capability,reference){
  const key=mediaKey(media,capability,capability?.value,reference);
  if(!media.text)return key;
  const entry=media.text.choices.find(([value])=>value===key);
  return (entry?entry[1]:media.text.fallback) || Display.iconValueKey(capability?.value) || '—';
 }
 /** Match the panel's RGB565 gradient between the same five colour stops. */
 function ringColor(ratio){
  const stops=[0xf986,0xfc03,0xff46,0x9f66,0x170c];
  const n=Math.min(1,ratio)*4,i=Math.min(3,Math.floor(n)),weight=Math.floor((n-i)*255);
  const channel=(shift,mask)=>Math.round(Math.round(((stops[i]>>shift&mask)*(255-weight)+
   (stops[i+1]>>shift&mask)*weight)/255)*255/mask);
  return 'rgb('+[channel(11,31),channel(5,63),channel(0,31)].join(',')+')';
 }
 /** Render the meter preview with an optional live goal on the same scale. */
 function meterSvg(level,width,height,color,meter={},colorScale,goalCapability){
  const {style,min,max,marker,ring}=meter;
  if(width<=0||height<=0)return '';
  const inactive='#34434D';
  const svg=content=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
  const fraction=meterFrame(level==='—'?0:level,style);
  if(style==='ring'){
   const x=width/2,y=height/2,r=Math.min(x,y)-ring.thickness/2-2;
   const stroke=(ratio,tint)=>{
    const length=ratio*ring.sweep/360;
    return length>0?`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${tint}" stroke-width="${ring.thickness}" stroke-linecap="round" stroke-dasharray="${2*Math.PI*r*length} ${2*Math.PI*r}" transform="rotate(${ring.start} ${x} ${y})"/>`:'';
   };
   const ratio=level==='—'?0:Number(level)/METER_STEPS;
   const goal=ring.gradient?meterPosition(meter,rawNumber(goalCapability),goalCapability):null;
   const tint=ring.gradient?ringColor(ratio/(goal||1)):color;
   const half=ring.thickness/2+2;
   const tick=goal>0?`<line x1="${x+r-half}" x2="${x+r+half}" y1="${y}" y2="${y}" transform="rotate(${ring.start+ring.sweep*goal} ${x} ${y})" stroke="white" stroke-width="3"/>`:'';
   return svg(stroke(1,ring.track)+stroke(ratio,tint)+tick);
  }
  if(style==='shade-position'){
   if(level==='—')return svg('');
   const line=Math.max(1,width*.035),w=width-line*2,h=height-line*2;
   const curtain=(1-fraction)*h;
   const folds=Array.from({length:6},(_,index)=>{
    const x=line+w*(index+1)/7;
    return `<path d="M ${x} ${line} v ${curtain}" stroke="#24485E" stroke-width="${line}"/>`;
   });
   return svg(`<rect x="${line}" y="${line}" width="${w}" height="${h}" fill="#192F3E"/>
    <rect x="${line}" y="${line}" width="${w}" height="${curtain}" fill="${color}"/>${folds.join('')}
    <rect x="${line}" y="${line}" width="${w}" height="${h}" fill="none" stroke="#AABBC6" stroke-width="${line}"/>`);
  }
  if(style==='target-marker'){
   if(level==='—')return svg('');
   const edge=width-1,margin=Math.round(edge/40);
   const x=margin+Math.round((edge-2*margin)*Number(level)/METER_STEPS)+.5;
   const half=Math.min(Math.round(height*.7),margin)+.5;
   return svg(`<path d="M ${x} 0 l ${half} ${height} h ${-half*2} Z" fill="${color}"/>`);
  }
  if(style==='air-quality'){
   const active=level==='—'?-1:Number(level),tones=[colors.green,colors.teal,colors.amber,colors.red];
   return svg(tones.map((tone,index)=>{
    const cell=width/4,x=cell*(index+.06),length=cell*.88;
    const marker=index===active?`<path d="M ${x+length/2} ${height*.14} v ${height*.7}" stroke="#FFFFFF" stroke-width="${Math.max(1,height*.1)}"/>`:'';
    return `<rect x="${x}" y="${height*.34}" width="${length}" height="${height*.34}" rx="${height*.13}" fill="${index===active?tone:inactive}"/>${marker}`;
   }).join(''));
  }
  if(style==='waves'){
   const step=Math.min(width,height)/11;
   const waves=Array.from({length:5},(_,index)=>{
    const x=width/2+(index-2)*step*1.8, reach=(index+2)*step*.65;
    const fill=index<Math.round(fraction*5)?color:inactive;
    return `<path d="M ${x} ${height/2-reach} Q ${x+reach} ${height/2} ${x} ${height/2+reach}" fill="none" stroke="${fill}" stroke-width="${step*.57}" stroke-linecap="round"/>`;
   });
   return svg(waves.join(''));
  }
  if(style==='dial'){
   const x=width/2,y=height/2;
   const radius=Math.min(width,height)*.44;
   const at=(degrees)=>`rotate(${degrees} ${x} ${y})`;
   const ticks=Array.from({length:21},(_,index)=>{
    const fill=fraction>0&&index/20<=fraction?color:inactive;
    return `<path d="M ${x} ${y-radius} v ${radius*(index%5===0 ? .19 : .11)}" fill="none" stroke="${fill}" stroke-width="${radius*.085}" stroke-linecap="round" transform="${at(-135+index*13.5)}"/>`;
   });
   const needle=`<path d="M ${x} ${y-radius*.61} v ${radius*.27}" stroke="${color}" stroke-width="${radius*.1}" stroke-linecap="round" transform="${at(-135+fraction*270)}"/>`;
   return svg(`<circle cx="${x}" cy="${y}" r="${radius*.7}" fill="${inactive}"/>${ticks.join('')}${needle}`);
  }
  if(style==='ruler'){
   const markerRatio=(marker-min)/(max-min);
   const padding=width*.09, span=width-padding*2;
   const y=height*.47, thickness=height*.13, font=height*.23;
   const guide=markerRatio>=0&&markerRatio<=1?(()=>{
    const x=padding+markerRatio*span;
    const anchor=markerRatio>.7?'end':'start', offset=font*(markerRatio>.7?-.24:.24);
    return `<path d="M ${x} ${height*.28} V ${y+thickness}" stroke="#AABBC6" stroke-width="${height*.035}"/><text x="${x+offset}" y="${height*.31}" text-anchor="${anchor}" fill="#AABBC6">${Number(marker.toFixed(2))}%</text>`;
   })():'';
   return svg(`<rect x="${padding}" y="${y}" width="${span}" height="${thickness}" rx="${thickness/2}" fill="${inactive}"/><rect x="${padding}" y="${y}" width="${span*fraction}" height="${thickness}" rx="${thickness/2}" fill="${color}"/><g font-family="Inter, sans-serif" font-size="${font}" fill="#AABBC6">${guide}<text x="${padding}" y="${height*.89}" text-anchor="middle">${Number(min.toFixed(2))}</text><text x="${padding+span}" y="${height*.89}" text-anchor="middle">${Number(max.toFixed(2))}</text></g>`);
  }
  if(style==='segments'||style==='bars'){
   const cell=width/METER_STEPS, rising=style==='bars';
   const segments=Array.from({length:METER_STEPS},(_,i)=>{
    const barHeight=height*(rising ? .24+.76*i/(METER_STEPS-1) : .8);
    const y=rising?height-barHeight:(height-barHeight)/2;
    const position=100*i/(METER_STEPS-1);
    const barColor=rising&&colorScale?.stops?ColorScale.colorAt(colorScale,position):'';
    const fill=i<Math.round(fraction*METER_STEPS)?barColor||color:inactive;
    return `<rect x="${cell*(i+.1)}" y="${y}" width="${cell*.8}" height="${barHeight}" rx="${cell*.15}" fill="${fill}"/>`;
   });
   return svg(segments.join(''));
  }
  if(style==='arc'){
   const stroke=Math.min(width,height)*.13;
   const radius=Math.min((width-stroke)/2,height-stroke);
   const center=width/2, bottom=(height+radius)/2;
   const path=(ratio,fill)=>{
    const angle=ratio*Math.PI;
    const x=center-radius*Math.cos(angle),y=bottom-radius*Math.sin(angle);
    return `<path d="M ${center-radius} ${bottom} A ${radius} ${radius} 0 0 1 ${x} ${y}" fill="none" stroke="${fill}" stroke-width="${stroke}" stroke-linecap="round"/>`;
   };
   const measuredColor=level!=='—'&&colorScale?ColorScale.colorAt(colorScale,fraction*100):null;
   // A coloured start point distinguishes the minimum from a missing reading.
   const fill=fraction>0?path(fraction,measuredColor||color):measuredColor?
    `<circle cx="${center-radius}" cy="${bottom}" r="${stroke/2}" fill="${measuredColor}"/>`:'';
   return svg(path(1,inactive)+fill);
  }
  const trackHeight=Math.max(1,Math.round(height*.55));
  const y=Math.floor((height-trackHeight)/2),radius=Math.floor(trackHeight/2);
  const fill=level==='—'?'':`<rect y="${y}" width="${Math.round(fraction*width)}" height="${trackHeight}" rx="${radius}" fill="${color}"/>`;
  return svg(`<rect y="${y}" width="${width}" height="${trackHeight}" rx="${radius}" fill="${inactive}"/>${fill}`);
 }
 function previous(cap,before){
  if(!finite(cap?.value))return cap;
  const old=before?.value;
  if(cap.value===old)return {...cap,previousValue:before.previousValue,history:before.history};
  const samples=before?.history||(finite(old)?[old]:[]);
  return {...cap,previousValue:finite(old)?old:undefined,history:[...samples.slice(-23),cap.value]};
 }
 function trendSeries(capability){
  const samples=capability?.history||[];
  if(samples.length<2)return '0'.repeat(24);
  const min=Math.min(...samples),max=Math.max(...samples);
  const alphabet='0123456789abcdefghijklmnopqrstuvwxyz';
  return samples.map(value=>alphabet[min===max?18:1+Math.round((value-min)/(max-min)*34)]).join('').padStart(24,'0');
 }
 return {layouts,available,recommend,defaults,barColorScale,powerBands,validPowerBands,batteryBands,validBatteryBands,trafficValues,trafficRows,elements,batterySource,isMeterLayout,mediaKey,bindingMedia,bindingValue,meterSvg,volumeWaveLevel,meterPreviewLevel,meterLevels,previous,trendSeries,METER_STEPS};
});
