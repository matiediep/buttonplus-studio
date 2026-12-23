/* Vehicle capabilities and page layout shared by the picker, compiler and preview. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.CarTemplate=factory();
})(globalThis,function(){
 'use strict';
 const safe=id=>typeof id==='string'&&/^[a-zA-Z0-9_:.-]{1,160}$/.test(id);
 const patterns={
  battery:/^(measure_battery|measure_battery_soc|battery_level|battery_percentage|soc|state_of_charge|battery_soc|ev_battery_level)$/,
  range:/^(measure_distance_range|measure_range(_km|_electric)?|measure_battery_autonomy|fiat_vehicle_measurement_distance_to_empty|measure_polestar_range|electric_range|battery_range|range|range_electric|electric_range_km|ev_range|distance_to_empty|estimated_range|driving_range)$/,
  home:/^(measure_is_home|measure_polestar_at_home|at_home|is_home|vehicle_home)$/,
  location:/^(location|measure_location|measure_polestar_location|vehicle_location|car_location|location_name|address)$/,
  lock:/^(locked|is_locked|door_locked|doors_locked|central_lock|lock_status|door_lock|lock|car_lock)$/,
  driving:/^(driving|is_driving|vehicle_moving|moving|is_moving)$/,
  speed:/^(measure_speed|speed|vehicle_speed|measure_polestar_speed)$/,
  plug:/^(is_plug_connected|onoff_connector|measure_plug_status|fiat_vehicle_state_plugged_in|charging_cable(_connected)?|cable_connected|charger_connected|plugged_in|is_plugged_in|plug_connected|charging_plug|charge_cable(_connected)?|plug_status)$/,
  charging:/^(remote_battery_charge|onoff_charging|ev_charging_state|evcharger_charging|charging|is_charging|measure_charging_status|battery_charging|charge_status|charging_status|charging_state|text_charging_status|charger|charge)$/,
  power:/^(measure_power(_charge|_charging)?|measure_charge_power|measure_charging_power|charging_power|charge_power|charger_power|measure_polestar_power)$/,
  goal:/^(measure_charge_target_num|target_polestar_charge_limit|charge_limit|target_soc|charge_target|charging_target|battery_target|target_state_of_charge|charging_limit|measure_max_soc|charge_limit_soc)$/,
  remaining:/^(measure_remaining_charge_time|time_to_full_charge|measure_charging_remaining_time|remaining_charging_time|charging_time_remaining|remaining_charge_time|time_to_charge_limit|charge_time_remaining|charging_remaining_time|time_to_full|time_to_target_soc)$/,
  warning:/^(alarm_warning_light|alarm_generic|warning|vehicle_warning|warning_message|vehicle_warnings|vehicle_alert|warning_light|malfunction|check_control_messages)$/,
  tyre:/^(alarm_tire_pressure|alarm_polestar_tyre_pressure|tyre_pressure_warning|tire_pressure_warning|low_tire_pressure)$/,
  heat:/^(remote_climatisation_v3|is_climating|onoff_climate|onoff_precond|climate_control|preconditioning|precondition|preheat|preheating|parking_climate|climate|air_conditioning|climatization|climatisation|climate_active|hvac|climate_control_active)$/,
 };
 // Exact Homey IDs only. Never apply manufacturer aliases to HA entity suffixes.
 const homeyRoles={
  range:['byd_range','mg_range','measure_ev_range','measure_estimated_range'],
  home:['byd_at_home','mg_home','car_at_home'],
  location:['byd_location','mg_address','mg_location','porsche_location'],
  lock:['car_locked','porsche_locked'],driving:['in_motion'],speed:['mg_speed'],
  plug:['car_plugged','porsche_plug_connected'],
  charging:['car_charging','mg_charging','ev_charging_status','toggle_charging'],
  power:['mg_charge_power'],
  goal:['mg_target_soc','measure_target_soc','porsche_target_soc'],
  remaining:['byd_time_to_full','mg_charge_time_left','measure_remaining_charging_time','measure_charging_time_remaining','porsche_remaining_charge_time'],
  tyre:['alarm_mg_tyre','alarm_generic.tires','tpms_warning'],
  heat:['byd_climate','mg_climate','hvac_on_off','porsche_climate_on','toggle_air_conditioning','toggle_auxiliary_heating'],
 };
 const homeyRole=new Map(Object.entries(homeyRoles).flatMap(([role,ids])=>ids.map(id=>[id,role])));
 const actions={warm:/^((ev|hy)_start_climatisation|fiat_vehicle_flow_action_hvac|climate_start|start_precond|start_preconditioning|start_preheating|start_climate|climate_start_simple|start_airco|start_hvac|startairco_my(citroen|ds|opel|peugeot))$/,
  start:/^(charge_start|charging_start|direct_charge_start|charge_on|start_charging(_vehicle_[135])?|start_charge|startcharging_my(citroen|ds|opel|peugeot))$/,
  stop:/^(charge_stop|charging_stop|direct_charge_stop|charge_off|stop_charging(_vehicle_[135])?|stop_charge|stopcharging_my(citroen|ds|opel|peugeot))$/};
 /** Only unambiguous device cards with no parameters can be invoked. */
 function cardRole(id){
  return Object.keys(actions).find(key=>actions[key].test(id.replaceAll('-','_')));
 }
 /** Keep exact Homey keys and strip only the vehicle prefix of HA entity names. */
 function names(cap,ha){
  const key=cap.id.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
  if(!ha)return [key.replaceAll('.','_')];
  const parts=key.split('.');
  if(parts.length!==3)return [];
  const entity=parts[2].split('_');
  return entity.map((_,i)=>entity.slice(i).join('_'));
 }
 /** Classify only readings with compatible types and units. */
 function match(cap,ha){
  if(!safe(cap.id))return;
  const unit=String(cap.units||'').trim().toLowerCase();
  if(ha&&/^state\.device_tracker\./.test(cap.id))return 'location';
  const keys=names(cap,ha);
  if(ha&&cap.id.startsWith('onoff.switch.')&&/(?:^|_)(?:schedule|scheduled|timer|limit|auxiliary|smart|solar|steering|seat|battery|fast|delayed|remote_start)_/.test(keys[0]))return;
  if(ha&&/(^|_)(starter|12v|auxiliary|average|maximum|limit_speed|wheel|tyre|tire|key_fob)_/.test(keys[0]))return;
  if(ha&&cap.id.startsWith('measure_battery.sensor.')&&keys[0]?.endsWith('_battery'))keys.push('battery_level');
  for(const key of keys){
   const role=(!ha&&homeyRole.get(cap.id))||Object.keys(patterns).find(k=>patterns[k].test(key));
   if(!role)continue;
   if(['power','battery','speed','goal'].includes(role)&&cap.type!=='number')return;
   if(role==='power'&&!['w','kw'].includes(unit))return;
   if(['battery','goal'].includes(role)&&unit!=='%'&&unit)return;
   if(['range','remaining'].includes(role)&&!['number','string'].includes(cap.type))return;
   if(ha&&role==='charging'&&/(_plugged|_connected|_port|_limit|_target|_cable|_current|_mode|_speed|_schedule|_power)/.test(keys[0]))return;
   return role;
  }
 }
 // Preserve the stored order for older designs. Cycle in numeric order only at runtime.
 const presets=[80,100,70,90];
 /** Match only a known writable charge limit on the selected vehicle. */
 function targetSource(id,ha){
  if(!safe(id))return false;
  if(ha)return /^state\.number\./.test(id)&&names({id},true).some(key=>patterns.goal.test(key));
  return id==='measure_charge_target'||id==='porsche_target_soc_control'||homeyRole.get(id)==='goal'||patterns.goal.test(names({id},false)[0]);
 }
 /** Enforce advertised enum choices or numeric limits and increments. */
 function levelsFor(cap){
  if(cap.type==='enum')return presets.filter(n=>Array.isArray(cap.values)&&cap.values.some(value=>value?.id===String(n)));
  const {min,max,step=1}=cap;
  if(cap.type!=='number'||cap.units&&cap.units!=='%'||![min,max,step].every(Number.isFinite)||step<=0)return [];
  return presets.filter(n=>n>=min&&n<=max&&Math.abs((n-min)/step-Math.round((n-min)/step))<1e-7);
 }
 // Bind each supported card to the vehicle driver and its single percentage argument.
 const limitCards=new Map([
  ['be.mgismart:car',{source:'set_target_soc',name:'soc',type:'dropdown'}],
  ['be.functor.skoda:car',{source:'set_active_target_soc',name:'value',type:'range'}],
  ['nl.error404.porsche:cayenne-e4',{source:'set_target_soc',name:'target',type:'number'}],
  ['com.Coderax.Polestar:vehicle',{source:'set_target_soc',name:'level',type:'number'}],
  ['com.teslemetry:vehicle',{source:'set_charge_limit',name:'percentage',type:'range'}],
  ['eu.nissanconnect:ev',{source:'set_charge_limit',name:'value',type:'number'}],
  ['com.audi.etron:audi-ev',{source:'ev_set_charge_target_value',name:'target',type:'number'}],
  ['com.mercedes.mbapi:mercedes-vehicle',{source:'configure_max_soc',name:'max_soc',type:'number'}],
 ]);
 const limitNames=new Set([...limitCards.values()].map(({source})=>source));
 /** The planner, saved profiles and paired AC/DC limits must never be selected. */
 function limitCard(device){
  const driver=device.driverId;
  if(driver?.startsWith('homey:app:'))return limitCards.get(driver.slice('homey:app:'.length));
  if(!driver&&(device.capabilitiesObj?.measure_max_soc||device.capabilities?.some?.(c=>c.id==='measure_max_soc')))
   return limitCards.get('com.mercedes.mbapi:mercedes-vehicle');
 }
 /** Verify the current device card and expose only presets allowed by its argument. */
 function targetCard(card,device){
  const spec=limitCard(device);
  if(!spec||!card||card.deprecated||card.id!=='homey:device:'+device.id+':'+spec.source||
    !Array.isArray(card.args)||card.args.length!==1)return;
  const {source,name,type}=spec,arg=card.args[0];
  if(arg?.name!==name||arg.type!==type)return;
  const levels=levelsFor({...arg,type:type==='dropdown'?'enum':'number'});
  if(levels.length)return {source,levels};
 }
 /** Require a nonempty canonical subset to keep imported button assignments deterministic. */
 function validTarget(target,ha){
  return !!target&&(targetSource(target.source,ha)||!ha&&limitNames.has(target.source))&&
   Array.isArray(target.levels)&&target.levels.length>0&&target.levels.length<=presets.length&&
   target.levels.every((n,i,a)=>presets.includes(n)&&(!i||presets.indexOf(a[i-1])<presets.indexOf(n)));
 }
 /** Advance one or more clicks, starting at the lowest supported level if unknown. */
 function nextTarget(levels,current,steps=1){
  const first=levels.findIndex(level=>level>current);
  return levels[((first<0?0:first)+steps-1)%levels.length];
 }
 /** Bind to a real reading on this vehicle, never to a Flow card identifier. */
 function targetReading(t){
  const reported=t.fields?.goal;
  const fraction=reported==='@goal';
  const id=fraction?'charge_limit':reported||(
   targetSource(t.target?.source,t.device?.startsWith('ha-device:'))?t.target.source:null);
  return id?{carGoal:t.device+'|'+id,...(fraction?{carFraction:true}:{})}:{};
 }
 /** Normalise valid numeric readings and enum percentages. */
 function targetPercent(value,fraction){
  if(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value))value=Number(value);
  if(!Number.isFinite(value)||value<0||value>(fraction?1:100))return;
  return Math.round(value*(fraction?100:1));
 }
 /** Restore the measured target after the temporary selection expires. */
 function targetCaption(key,value){
  const goal=targetPercent(value,key.carFraction);
  return goal===undefined?key.carLabel:goal+'%';
 }
 /** Use the same reading as the confirmed button caption. */
 function currentTarget(t,read){
  const {carGoal,carFraction}=targetReading(t);
  if(carGoal)return targetPercent(read(carGoal.split('|')[1]),carFraction);
 }
 /** Identify the transient button caption in the confirmed layout. */
 const choiceSource=t=>'studio-car|choice:'+t.device;
 // The same artwork can represent different functions. Store each choice independently.
 const blue='#89D7FF';
 const icons={
  titleIcon:{heading:'Overzicht',name:'Paginatitel',icon:'car-color',color:blue},
  lockIcon:{name:'Afgesloten',icon:'lock',color:blue},
  drivingIcon:{name:'Rijdt',icon:'car-color',color:blue},
  plugIcon:{name:'Aangesloten',icon:'charging',color:blue},
  heatIcon:{name:'Klimaat',icon:'temperature',color:blue},
  chargeTitleIcon:{heading:'Laaddetails',name:'Laden',icon:'car-charging',color:blue},
  warmIcon:{heading:'Knoppen',name:'Voorverwarmen',icon:'car-heating',color:'#FFD284'},
  detailsIcon:{name:'Laaddetails',icon:'charging',color:blue},
  startIcon:{name:'Start laden',icon:'car-charging',color:'#8EE9BB'},
  stopIcon:{name:'Stop laden',icon:'pause',color:'#FF998E'},
  targetIcon:{name:'Laaddoel',icon:'battery-charging',color:'#FFD284'},
  backIcon:{name:'Terug',icon:'back',color:'#FFC38D'},
 };
 /** Resolve the saved artwork without changing the action or its colour. */
 const artwork=(t,key)=>t.appearance?.[key]||icons[key].icon;
 /** Use the same button face on the preview and the panel. */
 const face=(t,key)=>({icon:artwork(t,key),color:icons[key].color});
 /** Keep earlier placements aligned with their printed short and hold labels. */
 function targetKeys(slots,t){
  const target=t.target;
  if(!target||slots.length<3)return [];
  const buttons=slots.slice(2).flatMap(slot=>[slot*2+1,slot*2+2]).slice(0,-1);
  const levels=target.levels.slice(0,buttons.length+(buttons.length%2));
  const result=[];
  for(const [i,level] of levels.entries()){
   const held=i===buttons.length;
   const name=level+'%';
   const label=!held&&i===buttons.length-1&&levels[i+1]?name+' / '+levels[i+1]+'%':name;
   result.push({button:buttons[held?i-1:i],gesture:held?'longpress':'click',role:'target',level,
    name:label,...face(t,'targetIcon')});
  }
  return result;
 }
 /** Resolve one vehicle without saving live values, coordinates or credentials. */
 function describe(device){
  if(!safe(device?.id)||device.id.length>128||device.class==='evcharger')return null;
  const ha=device.id.startsWith('ha-device:');
  const caps=Array.isArray(device.capabilities)?device.capabilities:[];
  const known=['car','vehicle'].includes(device.class)||/^homey:app:(com\.mercedes\.mbapi|com\.audi\.etron|be\.mgismart|eu\.nissanconnect|com\.nissan\.connect|com\.hyundai|com\.kia|com\.smart\.hashtag|cz\.severa\.byd|be\.functor\.skoda|nl\.error404\.porsche):/.test(device.driverId||'');
  const fields={},rank={},controls={},candidates={heat:[],charge:[]};
  for(const c of caps){
   let role=match(c,ha);
   if(c.id==='toggle_auxiliary_heating'&&caps.some(other=>other.id==='toggle_air_conditioning'))continue;
   if(device.driverId==='homey:app:com.teslemetry:vehicle'){
    if(c.id==='alarm_presence'&&c.type==='boolean')role='home';
    if(c.id==='thermostat_mode'&&c.type==='enum')role='heat';
   }
   if(c.id==='onoff'&&device.driverId?.startsWith('homey:app:se.cohen.renaultze:'))role='heat';
   if(!role)continue;
   const control=c.type==='boolean'&&c.setable===true&&(!ha||c.id.startsWith('onoff.switch.'));
   if(control&&role==='heat')candidates.heat.push(c.id);
   if(control&&role==='charging'&&(c.getable||c.id==='remote_battery_charge'))candidates.charge.push(c.id);
   if(!c.getable)continue;
   // A remote command may retain its last request even when charging has ended.
   if(/^remote_/.test(c.id))continue;
   if(c.id==='charge_limit'&&c.max===1&&c.min>=0){fields.goal='@goal';continue;}
   const score=['ev_charging_state','is_climating','measure_range.electric','measure_range_electric','mg_address'].includes(c.id)?3:
    c.id==='measure_estimated_range'?0:control?2:1;
   if((rank[role]??-1)>=score)continue;
   fields[role]=c.id;rank[role]=score;
  }
  for(const [role,ids] of Object.entries(candidates))if(ids.length===1)controls[role]=ids[0];
  if(!ha){
   const has=id=>caps.some(c=>c.id===id&&c.getable);
   if(!fields.home&&!fields.location&&has('measure_latitude')&&has('measure_longitude'))fields.home='@home';
   if(!fields.remaining&&has('text_end_charge_time')&&has('onoff_charging')&&has('onoff_connector'))fields.remaining='@remaining';
  }
  if(!known&&!(fields.range&&(fields.battery||fields.charging||fields.plug)||
    fields.battery&&fields.plug&&(fields.goal||fields.charging||fields.lock)))return null;
  for(const card of device.carCards||[]){
   const role=cardRole(card);
   if(role&&!controls[role])controls[role]=card;
  }
  if(!Object.keys(fields).length&&!Object.keys(controls).length)return null;
  const targets=caps.filter(c=>c.setable===true&&targetSource(c.id,ha))
   .map(c=>({source:c.id,levels:levelsFor(c)})).filter(item=>item.levels.length);
  const target=targets.length===1?targets[0]:!targets.length&&!ha&&validTarget(device.carTarget,false)?device.carTarget:null;
  const warningText=fields.warning&&caps.some(c=>c.id===fields.warning&&c.type==='string');
  return {device:device.id,fields,controls,...(target?{target}:{}),...(warningText?{warningText:true}:{})};
 }
 /** Validate saved identifiers independently of current availability. */
 function valid(t){
  if(!safe(t.device)||t.device.length>128||![t.fields,t.controls].every(v=>v&&typeof v==='object'&&!Array.isArray(v)))return false;
  const ha=t.device.startsWith('ha-device:');
  if(t.target!==undefined&&!validTarget(t.target,ha))return false;
  return !!(Object.keys(t.fields).length||Object.keys(t.controls).length)&&
   Object.entries(t.fields).every(([k,v])=>{
    if(!Object.hasOwn(patterns,k))return false;
    if(!ha&&['home','remaining','goal'].includes(k)&&v==='@'+k)return true;
    if(!ha&&(k==='heat'&&['onoff','thermostat_mode'].includes(v)||k==='home'&&v==='alarm_presence'))return true;
    return match({id:v,type:'number',units:k==='power'?'W':''},ha)===k;
   })&&
   Object.entries(t.controls).every(([k,v])=>safe(v)&&(
    ['charge','heat'].includes(k)?(!ha||v.startsWith('onoff.switch.'))&&
     (match({id:v,type:'boolean'},ha)===(k==='heat'?'heat':'charging')||!ha&&k==='heat'&&v==='onoff'):
     !ha&&cardRole(v)===k));
 }
 /** Charge details exist independently of writable actions. */
 const detail=t=>!!(t.target||t.controls?.charge||t.controls?.start||t.controls?.stop||
  ['charging','power','goal','remaining','plug'].some(key=>t.fields?.[key]));
 /** Assign controls to the first bars and reserve the last right key for Back. */
 function keys(panel,t,legacy=false){
  const c=t.controls||{},slots=panel.barSlots?.length===panel.count?panel.barSlots:Array.from({length:panel.count},(_,i)=>i+1);
  const first=(slots[0]||0)*2,last=(slots.at(-1)||0)*2;
  const wide=slots.length>=3,nav=slots.length>=2?'click':'double';
  const list=[];
  if(c.heat||c.warm)list.push({button:first+1,gesture:'click',role:c.heat?'heat':'warm',name:'Voorverwarmen',...face(t,'warmIcon')});
  const split=c.charge&&c.charge!==t.fields?.charging;
  const charge=wide?slots[1]*2+1:first+2;
  if(c.charge||c.start||c.stop){
   const toggle=c.charge&&!wide&&!split;
   const stop=!c.charge&&!c.start;
   list.push({button:charge,gesture:'click',role:c.charge?'charge':stop?'stop':'start',
    name:toggle?'Laden aan/uit':stop?'Stop laden':'Start laden',...face(t,stop?'stopIcon':'startIcon'),
    command:toggle?'toggle':stop?'off':'on'});
   if(c.charge&&!toggle||!c.charge&&c.start&&c.stop)
    list.push({button:wide?charge+1:charge,gesture:wide?'click':'longpress',role:c.charge?'charge':'stop',
     command:'off',name:'Stop laden',...face(t,'stopIcon')});
  }
  if(detail(t))list.push({button:wide?first+2:last+1,gesture:nav,view:'charge',name:'Laaddetails',...face(t,'detailsIcon')});
  if(legacy)list.push(...targetKeys(slots,t));
  else if(wide&&t.target)list.push({button:slots[2]*2+1,gesture:'click',role:'target',
   levels:[...t.target.levels].sort((a,b)=>a-b),source:choiceSource(t),...targetReading(t),
   name:'Laaddoel',...face(t,'targetIcon')});
  list.push({button:last+2,gesture:nav,back:true,name:'Terug',...face(t,'backIcon')});
  for(const key of list)if(key.role==='heat'||key.role==='charge')
   key.action=[key.command||'on',t.device,c[key.role]].join('|');
  return list;
 }
 /** Build the two 320 × 240 screens from the same supported readings. */
 function elements(t,translate,charging,look,panel){
  const f=t.fields||{},out=[],yellow='#FFD284',green=look.on,white=look.text;
  const box=(x,y,w,h)=>({x:x/3.2,y:y/2.4,width:w/3.2,boxHeight:h});
  const label=(text,x,y,w,h,fontPixels=17,color=white,textAlign='left')=>({type:'text',text,fontPixels,fontFamily:'inter',color,textAlign,...box(x,y,w,h)});
  const icon=(icon,x,y,z)=>out.push({type:'icon',icon,iconColor:blue,...box(x,y,z,z)});
  const source=k=>f[k].startsWith('@')?'studio-car|'+k+':'+t.device:t.device+'|'+f[k];
  const value=(k,x,y,w,h,size,color=white,align='center',values)=>{
   if(!f[k])return;
   const base={...label('',x,y,w,h,size,color,align),source:source(k)};
   if(values)out.push({...base,type:'mediaMap',options:Object.entries(values).map(([value,text])=>({value,mode:'text',text:translate(text)})),fallback:{mode:'text',text:'—'}});
   else out.push({...base,type:'value',showLabel:false,showUnit:k!=='power',rounding:k==='remaining'?null:0,...(['battery','goal'].includes(k)?{unit:'%'}:{}),...(k==='power'?{valueFormat:charging?'battery-positive':'car-charge-power'}:{})});
  };
  const bool=(yes,no)=>({true:yes,false:no});
  const state={...bool('Laadt','Laadt niet'),charging:'Laadt',plugged_in_charging:'Laadt',plugged_in_paused:'Gepauzeerd',plugged_in_stopped:'Gestopt',plugged_out:f.plug?'Laadt niet':'Kabel los',plugged_in_discharging:'Ontladen',unplugged:'Kabel los',charging_paused:'Gepauzeerd',paused:'Gepauzeerd',plugged_in:f.plug?'Laadt niet':'Aangesloten',disconnected:'Kabel los',not_charging:'Laadt niet',fully_charged:'Volgeladen',charged:'Volgeladen',stopped:'Gestopt',idle:'Inactief'};
  const mapped={home:bool('Thuis','Weg'),lock:{...bool('Afgesloten','Open'),locked:'Afgesloten',unlocked:'Open'},driving:bool('Rijdt','Staat stil'),
   plug:{...bool('Aangesloten','Kabel los'),connected:'Aangesloten',disconnected:'Kabel los'},charging:state,heat:f.heat==='thermostat_mode'?
    {off:'Klimaat uit',auto:'Klimaat aan',defrost:'Klimaat aan',keep_mode:'Klimaat aan',dog_mode:'Klimaat aan',camp_mode:'Klimaat aan'}:bool('Klimaat aan','Klimaat uit'),
   tyre:f.tyre==='tpms_warning'?{off:'Bandenspanning OK',soft:'Bandenspanning laag',hard:'Bandenspanning laag'}:bool('Bandenspanning laag','Bandenspanning OK')};
  icon(artwork(t,charging?'chargeTitleIcon':'titleIcon'),10,3,33);
  out.push(label(charging?translate('Laden'):t.name,48,5,charging?130:153,30,22));
  if(charging)value('charging',166,8,144,26,17,green,'center',state);
  else if(f.home||f.location)value(f.home?'home':'location',204,7,111,28,16,blue,'center',f.home?mapped.home:null);
  const rows=(charging?['goal','power','remaining','plug']:['lock',f.driving?'driving':'speed','plug','heat']).filter(k=>f[k]);
  const ops=keys(panel,t),hold=ops.find(k=>k.gesture==='longpress');
  const stretch=charging&&panel.count>=2&&!hold;
  const cx=rows.length?77:160,cy=stretch?133:106;
  if(f.battery){
   out.push({type:'mediaMap',source:source('battery'),meter:{style:'ring',min:0,max:100,
    ring:{start:135,sweep:270,thickness:10,track:'#34434D',duration:600,gradient:true,goal:f.goal?source('goal'):undefined}},options:[],fallback:{hidden:true},color:green,...box(cx-66,cy-66,132,132)});
   value('battery',cx-50,cy-(f.range?30:20),100,39,32);
  }
  value('range',cx-50,cy+(f.battery?8:-22),100,27,19,blue);
  const titles={goal:'Laaddoel',power:'Vermogen',remaining:'Resterend',speed:'Snelheid'};
  const left=f.battery||f.range?149:16,width=308-left;
  const abovePower=!charging&&f.power&&!f.battery&&!f.range;
  const step=Math.min(48,(stretch?184:abovePower?112:132)/rows.length);
  rows.forEach((k,i)=>{
   const y=Math.round((abovePower?96:cy)+step*(i-rows.length/2));
   if(titles[k]){
    out.push(label(translate(titles[k]),left,y,width,15,13,look.off,'center'));
    value(k,left,y+14,width,step-13,Math.min(23,step-14),k==='goal'?yellow:green);
   }else{
    if(icons[k+'Icon'])icon(artwork(t,k+'Icon'),left+2,y+(step-22)/2,22);
    value(k,left+29,y,width-29,step,17,white,'left',mapped[k]);
   }
  });
  if(!charging){
   // The open arc ends above the power reading. Reserve the bottom row for key hints when needed.
   const compact=panel.count<2||hold;
   const center=f.battery||f.range?cx:160;
   value('power',center-70,compact?154:160,140,compact?22:31,compact?17:21,green);
   const status=f.warning?'warning':f.tyre?'tyre':null;
   if(status){
    const alarm=f.warning==='alarm_generic';
    const labels=status==='tyre'?mapped.tyre:t.warningText?null:bool(alarm?'Alarm actief':'Voertuigwaarschuwing',alarm?'Geen alarm':'Geen waarschuwingen');
    value(status,8,compact?176:200,304,compact?22:32,compact?15:17,yellow,'center',labels);
   }
  }
  if(panel.count){
   if(panel.count===1)out.push(label(ops.filter(k=>k.gesture==='double').map(k=>'2× '+translate(k.name)).join('         '),5,!charging&&hold?218:211,310,!charging&&hold?22:24,15,blue,'center'));
   if(hold)out.push(label(translate('Lang')+' '+translate(hold.name),145,charging?192:198,170,20,14,yellow,'center'));
   return out;
  }
  for(const side of [1,2]){
   const x=side===1?10:165,primary=ops.find(k=>k.button===side&&k.gesture==='click');
   const extra=ops.find(k=>k.button===side&&k.gesture==='double');
   const stacked=side===2&&hold;
   if(primary){
    icon(primary.icon,x,201,30);
    out.push(label(translate(primary.name),x+32,stacked?191:196,113,20,15,side===1?yellow:green,'center'));
   }
   if(stacked)out.push(label(translate('Lang')+' '+translate(hold.name),x,211,145,14,12,yellow,'center'));
   if(extra)out.push(label('2× '+translate(extra.name),x,stacked?224:216,145,16,14,look.off,'center'));
  }
  return out;
 }
 /** Expand vehicle-only derived sources to their exact Homey readings. */
 function dependencies(source){
  if(source?.startsWith('studio-car|choice:'))return [];
  const m=/^studio-car\|(home|remaining|goal):([a-zA-Z0-9_.-]{1,128})$/.exec(source);
  if(!m)return;
  return (m[1]==='goal'?['charge_limit']:m[1]==='home'?['measure_latitude','measure_longitude']:['text_end_charge_time','onoff_charging','onoff_connector'])
   .map(id=>m[2]+'|'+id);
 }
 return {icons,choiceSource,targetCaption,currentTarget,nextTarget,dependencies,describe,valid,cardRole,limitCard,targetCard,keys,elements,detail};
});
