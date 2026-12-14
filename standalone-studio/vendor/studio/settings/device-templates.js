/* Multi-source main-screen templates assembled from regular Studio objects. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./numeric-actions'));
 else root.DeviceTemplates=factory(root.NumericActions);
})(globalThis,function(Numeric){
 'use strict';
 const base=c=>String(c?.id||'').split('.')[0];
 const number=c=>c?.type==='number';
 const string=c=>c?.type==='string';
 const ids=(...names)=>c=>names.includes(base(c));
 const numeric=(...names)=>c=>number(c)&&ids(...names)(c);
 const power=c=>number(c)&&(/^(?:[kMGTm]?W|watt)$/i.test(String(c.units||'').trim())||
  !c.units&&numeric('measure_power')(c));
 const temperatureUnit=c=>c.units||'°C';
 const temperatureRange=unit=>unit==='°F'?[50,95]:unit==='K'?[283.15,308.15]:[10,35];
 const air=c=>number(c)&&/(?:^|_)co2(?:_|$)/i.test(base(c))&&(!c.units||/^ppm$/i.test(c.units));
 const isTrack=c=>string(c)&&ids('speaker_track','media_title','track_title')(c);
 const isElapsed=c=>numeric('speaker_position','speaker_track_position','media_position','track_position','playback_position')(c);
 const isDuration=c=>numeric('speaker_duration','speaker_track_duration','media_duration','track_duration','playback_duration')(c);
 const isProgress=c=>numeric('speaker_progress','media_progress','track_progress','playback_progress')(c)&&
  (c.units==='%'||c.min===0&&[1,100].includes(c.max));
 const titles={thermostat:'Thermostaat','energy-flow':'Energiestroom','shade-position':'Gordijnpositie',
  'air-quality':'Luchtkwaliteit','now-playing':'Nu speelt'};
 const layouts=Object.entries(titles).map(([id,name])=>({id,name}));
 const primaryLabels={thermostat:'Temperatuur','energy-flow':'Vermogen','shade-position':'Positie',
  'air-quality':'CO₂-meting','now-playing':'Tracktitel'};
 const primary={
  thermostat:numeric('measure_temperature','target_temperature'),
  'energy-flow':power,
  'shade-position':numeric('windowcoverings_set'),
  'air-quality':air,
  'now-playing':isTrack
 };
 const sameUnits=(a,b)=>temperatureUnit(a)===temperatureUnit(b);
 const slot=(key,label,accepts,{required=false,sibling=true}={})=>({key,label,accepts,required,sibling});
 function slots(id,c){
  if(id==='thermostat')return [
   base(c)==='target_temperature'
    ?slot('measured','Gemeten temperatuur',cap=>numeric('measure_temperature')(cap)&&sameUnits(cap,c),{required:true})
    :slot('target','Doeltemperatuur',cap=>numeric('target_temperature')(cap)&&sameUnits(cap,c),{required:true}),
   slot('heating','Verwarming actief',cap=>cap.type==='boolean'&&ids('heating','is_heating','heating_active','thermostat_heating','alarm_heating')(cap))
  ];
  if(id==='energy-flow')return [
   slot('first','Eerste meetpunt',power,{required:true,sibling:false}),
   slot('second','Tweede meetpunt',power,{sibling:false})
  ];
  if(id==='shade-position')return [slot('motion','Bewegingsstatus',c=>c.type==='enum'&&ids('windowcoverings_state')(c))];
  if(id==='air-quality')return [slot('humidity','Luchtvochtigheid',numeric('measure_humidity'))];
  if(id==='now-playing')return [
   slot('artist','Artiest',c=>string(c)&&ids('speaker_artist','media_artist','track_artist')(c)),
   slot('playing','Afspelen',c=>c.type==='boolean'&&ids('speaker_playing','media_playing')(c)),
   slot('elapsed','Afspeeltijd',isElapsed),slot('duration','Trackduur',isDuration),
   slot('progress','Afspeelvoortgang',isProgress)
  ];
  return [];
 }
 function choices(slot,devices,excluded){
  return devices.flatMap(device=>device.capabilities.flatMap(capability=>{
   const value=device.id+'|'+capability.id;
   return capability.getable&&value!==excluded&&slot.accepts(capability)?
    [{value,name:device.name,capability,title:capability.title||capability.id}]:[];
  }));
 }
 function primaryField(id,choice,devices,selected){
  const field=slot('primary',primaryLabels[id],primary[id],{required:true});
  const options=choices(field,devices);
  const value=selected!==undefined ? options.find(option=>option.value===selected)
   : options.find(option=>option.value===choice.value)||sibling(options,choice);
  return {...field,options,value:value||null};
 }
 function sibling(candidates,choice){
  const [device,id]=choice.value.split('|');
  const local=candidates.filter(candidate=>candidate.value.startsWith(device+'|'));
  const suffix=id.slice(base(choice.capability).length);
  const matching=local.filter(({capability})=>capability.id.slice(base(capability).length)===suffix);
  return matching.length===1?matching[0]:local.length===1?local[0]:null;
 }
 function fields(id,choice,devices,selected={}){
  return slots(id,choice.capability).map(field=>{
   const options=choices(field,devices,choice.value);
   const value=Object.hasOwn(selected,field.key)
    ? options.find(option=>option.value===selected[field.key])
    : field.sibling?sibling(options,choice):null;
   return {...field,options,value:value||null};
  });
 }
 function build(id,choice,config,t,helpers){
  const {label,reading,media,meter,icon,text,ranges,colors}=helpers;
  const sources=config.sources||{};
  const heading=label(choice.name,7);
  const glyph=(id,tone,x,y,width=9,boxHeight=27)=>({type:'icon',icon:id,x,y,width,boxHeight,iconColor:colors[tone]});
  const note=(key,y,x=7,width=86)=>label(t(key),y,x,width,1);
  const value=(source,x,y,width,height,options={})=>reading(source,{x,y,width,fontBoxHeight:height,...options});
  const status=(source,items,x,y,width,boxHeight,color=colors.muted)=>{
   const options=items.map(([key,caption])=>({value:key,...text(t(caption))}));
   return media(source,{options,fallback:{hidden:true}},{x,y,width,boxHeight,
    fontBoxHeight:boxHeight,textAlign:'left',color});
  };
  if(id==='thermostat'){
   const measured=sources.measured||choice,target=sources.target||choice;
   if(measured.value===target.value)return [heading,value(choice,7,34,86,57,{unit:temperatureUnit(choice.capability)})];
   const unit=temperatureUnit(choice.capability);
   const [min,max]=temperatureRange(unit);
   return [heading,note('Gemeten',21),value(measured,6,32,88,60,{unit,rounding:1,color:colors.amber}),
    meter(measured,{min,max,style:'temperature-track'},60,{color:colors.amber}),
    meter(target,{min,max,style:'target-marker'},67,{fontBoxHeight:11,color:'#FFFFFF'}),
    note('Doel',79,53,13),value(target,67,76,25,32,{unit,rounding:1,textAlign:'left'}),
    ...(sources.heating?[status(sources.heating,[['true','Verwarmt'],['false','Verwarming uit']],8,79,43,25,colors.amber)]:[])];
  }
  if(id==='energy-flow'){
   const legs=[
    {key:'first',source:sources.first,tone:'teal',symbol:'home',direction:['flow-down-left','flow-up-right']},
    {key:'second',source:sources.second,tone:'blue',symbol:'plug',direction:['flow-down-right','flow-up-left']}
   ].filter(leg=>leg.source);
   const powerValue=(source,x,y,width,height)=>value(source,x,y,width,height,{
    unit:source.capability.units||'W',rounding:(source.capability.units||'W').toLowerCase()==='w'?0:2
   });
   const nodes=legs.flatMap(({key,source,tone,symbol,direction},index)=>{
    const single=legs.length===1;
    const x=single?30:index===0?8:52;
    const arrowX=single?45:index===0?34:56;
    const [outgoing,incoming]=single?['flow-down','flow-up']:direction;
    const inverted=config.reverse?.[key];
    return [
     media(source,{sign:true,options:[
      {value:'positive',...icon(inverted?incoming:outgoing,tone)},{value:'negative',...icon(inverted?outgoing:incoming,tone)}
     ],fallback:{hidden:true}},{x:arrowX,y:49,width:10,boxHeight:32}),
     glyph(symbol,tone,x+16,64,8,25),
     powerValue(source,x,75,40,28)
    ];
   });
   return [glyph('bolt','muted',5,6,4,14),
    {...label(t('Stroom nu'),6,11,46,1),textAlign:'left'},
    glyph(config.icon||'sun','amber',46,18,8,25),powerValue(choice,22,29,56,33),...nodes];
  }
  if(id==='shade-position')return [heading,
   meter(choice,{min:0,max:100,style:'shade-position'},23,{x:13,width:29,fontBoxHeight:132,color:colors.blue}),
   value(choice,47,34,46,66,{unit:'%',rounding:0}),note('Open',62,47,46),
   ...(sources.motion?[status(sources.motion,[['up','Gaat open'],['down','Gaat dicht'],['idle','Staat stil']],13,82,73,26)]:[])];
  if(id==='air-quality'){
   const thresholds=config.thresholds||[800,1000,1400];
   const valid=validThresholds(thresholds);
   return [heading,note('CO₂',22),value(choice,6,33,88,56,{unit:'ppm',rounding:0}),
    ...(valid?[meter(choice,{min:0,max:2000,style:'air-quality',thresholds},61,{fontBoxHeight:23,color:colors.amber}),
     media(choice,ranges([null,...thresholds].map((min,index)=>[min,text(t(['Goed','Let op','Ventileren','Veel CO₂'][index]))])),
      {x:9,y:78,width:51,boxHeight:28,fontBoxHeight:28,textAlign:'left',color:colors.amber})]:[]),
    ...(sources.humidity?[value(sources.humidity,64,78,28,28,{unit:'%',rounding:0,textAlign:'right',valueIcon:'humidity'})]:[])];
  }
  if(id==='now-playing'){
   const timed=sources.elapsed&&sources.duration&&sources.elapsed.value!==sources.duration.value;
   const progress=sources.progress;
   const position=sources.elapsed;
   const length=sources.duration;
   const [min,max]=progress&&Numeric.scale(progress.capability)===1&&progress.capability.max===1?[0,1]:[0,100];
   return [heading,glyph(config.icon||'music','teal',8,31,19,57),
    value(choice,32,30,61,51,{textFit:{mode:'wrapShrink'},showUnit:false,textAlign:'left'}),
    ...(sources.artist?[value(sources.artist,32,54,61,29,{textFit:{mode:'wrapShrink'},showUnit:false,textAlign:'left',color:colors.muted})]:[]),
    ...(timed?[meter(position,{min:0,max:1,style:'track-progress',reference:length.value},72)]:progress?
     [meter(progress,{min,max,style:'track-progress'},72)]:[]),
    ...(position?[value(position,12,81,24,24,{showUnit:false,valueFormat:'media-time',textAlign:'left'})]:[]),
    ...(length?[value(length,64,81,24,24,{showUnit:false,valueFormat:'media-time',textAlign:'right'})]:[]),
    ...(sources.playing?[media(sources.playing,{options:[
     {value:'true',...icon('play','teal')},{value:'false',...icon('pause','muted')}
    ],fallback:{hidden:true}},{x:47,y:81,width:6,boxHeight:20})]:[])];
  }
  return [];
 }
 function energyFlowExample(){
  const reading=(id,value)=>({value:'example|'+id,capability:{id,type:'number',units:'kW',value}});
  return {
   choice:reading('solar',2.4),
   sources:{first:reading('home',1.7),second:reading('grid',0.7)}
  };
 }
 function validThresholds(thresholds){
  return Array.isArray(thresholds)&&thresholds.length===3&&thresholds.every((n,i)=>Number.isFinite(n)&&n>0&&(i===0||n>thresholds[i-1]));
 }
 const available=c=>layouts.filter(({id})=>primary[id](c));
 const supports=(id,c)=>Object.hasOwn(primary,id)&&primary[id](c);
 return {titles,layouts,available,supports,primaryField,fields,build,energyFlowExample,validThresholds,temperatureRange};
});
