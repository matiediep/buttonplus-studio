'use strict';
const {viewEncoders}=require('./display-text.cjs');
const OVERVIEW_STATUS_LEDS_BUILD = 199;
const LIVE_MEDIA_OVERVIEW_BUILD = 329;
const MEDIA_VOLUME_FEEDBACK_BUILD = 349;
const MEDIA_VOLUME_STEP_FLAG = 0x20;
const Pages=require('../../settings/device-pages');
const Faces=require('../../settings/button-faces');
const Display=require('../../settings/display-model');
const ValueLayouts=require('../../settings/value-layouts');

const MEDIA_PLAYBACK_BUTTON_BUILD=181;
const FAVORITE_COUNTER_BUILD=181;
const CONTEXT_FEEDBACK_BUILD=226;
const CONTEXT_SELECTION_VALUE=3;
const VOLUME_WAVES_BUILD=182;
const BLACK_DISPLAY_BACKGROUND_BUILD=184;
const labels={
 nl:['Apparaten','Aan','Uit','Aan / uit','Minder','Meer','Terug','Niveau'],
 en:['Devices','On','Off','On / off','Decrease','Increase','Back','Level'],
 fr:['Appareils','Marche','Arrêt','Marche / arrêt','Diminuer','Augmenter','Retour','Niveau'],
};
const white='#FFFFFF',accent='#9DE8C9',backColor='#FFC38D';
const text=(x,y,width,height,copy,color=white,valueId)=>({type:'text',x,y,width,height,size:'auto',
  color,text:copy,valueId});
const positionedText=({x,y,width,height,...style},copy,color,valueId)=>({...text(x,y,width,height,copy,color,valueId),...style});
const key=(icon,label,color=accent)=>({type:2,size:'auto',icon,label,labelColor:color,color});
function labelWithin(value,fallback,limit){
 // eslint-disable-next-line no-control-regex -- Panel labels cannot contain control characters.
 const safe=value.normalize('NFC').replace(/[\u0000-\u001f\u007f\uD800-\uDFFF]/gu,'').trim();
 let label='';
 for(const char of safe){
  if(Buffer.byteLength(label+char)>limit)break;
  label+=char;
 }
 return label||fallback;
}
function cardTitle(title,width,size=Pages.lampOverviewStyle.nameSize){
 // Fit the card title with the panel's Inter metrics only when rendering a card.
 const {inter:{glyphs,span}}=require('../../settings/panel-font-metrics');
 const budget=(width-6)*span/size;
 const advance=char=>(glyphs[char.codePointAt(0)]||glyphs[63])[0];
 let remaining=budget;
 for(const char of title)remaining-=advance(char);
 if(remaining>=0)return title;
 remaining=budget-advance('…');
 let clipped='';
 for(const char of title){
  remaining-=advance(char);
  if(remaining<0)break;
  clipped+=char;
 }
 return clipped.trimEnd()+'…';
}
function section(main,buttons){
 const lengths=Buffer.alloc(4);
 lengths.writeUInt16LE(main.length);
 lengths.writeUInt16LE(buttons.length,2);
 return Buffer.concat([lengths,main,buttons]);
}
function lampCardImage(on,template,state){
 const {width,height}=Pages.lampCard(0);
 const style=Pages.templateStyle(template,state);
 const {background,card,cardOn}=style;
 const readings=template?.kind==='heat'?Pages.heatCardReadings.map(reading=>
  Pages.heatCardIcon(reading,style[reading.color],style).replace(/^(<svg[^>]*?) height="[^"]+"/,'$1').replace('<svg ',
   `<svg x="${reading.x}" y="${reading.y}" height="${Pages.heatCardIconSize}" `)).join(''):'';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="${background}"/>
  <rect width="${width}" height="${height}" rx="5" fill="${on?cardOn:card}"/>${readings}</svg>`;
 return {svg,width,height};
}
// Compiles placed device entries and their main and button views for the target firmware.
function wireForList({sceneController,page,pages,number,bars,priorCount,wide,binding,language,template,detailTemplate,firmwareBuild,cardImages=[],heatArc,heatActivities={},overviewShortcut,favoriteArt=()=>0,state,wireIcon=icon=>icon}){
 const {encodeMain,encodeButtons:encodePanelButtons}=viewEncoders(firmwareBuild);
 const lang=language?.split('-')[0];
 const [title,on,off,toggle,less,more,back,level]=labels[lang]||labels.en;
 // All generated button layouts use the same firmware-dependent typeface.
 const captions=new WeakSet();
 const encodeButtons=(page,views,count)=>{
  const labels=Object.values(views).flatMap(view=>view?.objects?.filter(object=>captions.has(object))||[]);
  Pages.matchButtonLabels(labels);
  return encodePanelButtons(page,views,count,Display.buttonFontForBuild(firmwareBuild));
 };
 const panel={count:bars.length,barSlots:bars.map(connector=>connector.id),sortedCoverPresets:firmwareBuild>=366};
 const layout=Pages.layout(panel);
 const lamp=template.kind==='lamp',media=template.kind==='media',heat=template.kind==='heat',cover=template.kind==='cover';
 const localHeat=heat&&firmwareBuild>=Pages.HEAT_LOCAL_BUILD;
 // Extended layouts reserve bits 5 and 6 for side keys. Bit 7 enables the extra pair.
 const coverLayout=cover&&page.coverLayout;
 if(coverLayout&&(!wide||!(firmwareBuild>=375)))throw Error('Een eigen knopindeling voor raambekleding vereist paneelfirmware 0.3.375 of nieuwer.');
 const coverKeys=cover?page.devices.map(device=>Pages.coverButtons(device,panel,coverLayout)
  .filter(key=>key.slot<5||wide&&firmwareBuild>=366)):[];
 const shortcuts=wide&&firmwareBuild>=Pages.OVERVIEW_SHORTCUTS_BUILD&&(lamp||media||cover);
 if(cover&&page.devices.some(device=>device.coverPress)&&(!shortcuts||!(firmwareBuild>=Pages.COVER_GESTURE_BUILD)))
  throw Error('Aangepaste knopacties voor raambekleding vereisen paneelfirmware 0.3.365 of nieuwer.');
 if(cover&&!(firmwareBuild>=367)&&page.devices.some(device=>device.coverPress?.[3]==='move'))
  throw Error('Openen / sluiten bij lang indrukken vereist paneelfirmware 0.3.367 of nieuwer.');
 if(cover&&!(firmwareBuild>=368)&&page.devices.some(device=>['open','close'].includes(device.coverPress?.[3])))
  throw Error('Openen of sluiten tot loslaten vereist paneelfirmware 0.3.368 of nieuwer.');
 const gestures=lamp&&template.lampGestures;
 const direct=shortcuts&&lamp&&!gestures&&template.lampPress==='toggle';
 const overviewReading=lamp&&Pages.lampOverviewReadings[template.overview];
 const mediaKeys=media?Pages.mediaKeys(panel):[];
 const controls=media&&(template.mediaGestures||template.mediaLayout);
 if(controls&&(!shortcuts||!(firmwareBuild>=370)))throw Error('Aangepaste mediabediening vereist paneelfirmware 0.3.370 of nieuwer.');
 const presses=controls&&Pages.mediaGestures(template);
 const detailMediaKeys=controls?Pages.mediaDetailKeys(panel,template.mediaLayout):mediaKeys;
 // Store logical action IDs in physical order. Fixed subviews keep their original keys.
 const availableKeys=controls&&mediaKeys.slice(0,5).filter(Boolean);
 const mediaMap=controls&&Buffer.of(...presses.map(id=>Pages.mediaPressIds.indexOf(id)),
  ...Array.from({length:5},(_,i)=>{
   const key=availableKeys[i];
   return key?detailMediaKeys.indexOf(key):255;
  }),template.mediaLayout?.start==='last'?5:Pages.mediaSlots.indexOf(template.mediaLayout?.start||'toggle'));
 const allFavorites=firmwareBuild>=Pages.MEDIA_FAVORITES_ALL_BUILD;
 const categorized=device=>mediaKeys[1]&&Pages.showMediaFavoriteCategories(device.favorites,
  firmwareBuild>=Pages.MEDIA_FAVORITE_CATEGORIES_BUILD&&device.favoriteCategories===true,allFavorites);
 const favoriteCategories=page.devices.some(categorized);
 const showAll=device=>allFavorites&&categorized(device)&&device.favorites?.some(item=>!item.category);
 const showAllView=page.devices.some(showAll);
 const hasFavorites=device=>categorized(device)||device.favorites?.length;
 const mediaGroups=media&&firmwareBuild>=Pages.MEDIA_GROUP_BUILD&&page.devices.some(device=>device.groups?.length);
 const liveOverview=mediaGroups&&wide&&firmwareBuild>=LIVE_MEDIA_OVERVIEW_BUILD;
 const groupDetails=liveOverview&&firmwareBuild>=Pages.MEDIA_GROUP_DETAIL_BUILD;
 const mediaFavorites=media&&(controls||mediaKeys[1]||groupDetails)&&firmwareBuild>=Pages.MEDIA_FAVORITES_BUILD&&page.devices.some(hasFavorites);
 const moreKey=mediaKeys[3]||mediaKeys[2];
 const groupBadges=mediaGroups&&firmwareBuild>=Pages.MEDIA_GROUP_BADGE_BUILD;
 if(mediaGroups&&firmwareBuild<371&&(template.appearance?.linkIcon||template.appearance?.unlinkIcon))
  throw Error('Eigen iconen voor koppelen en ontkoppelen vereisen paneelfirmware 0.3.371 of nieuwer.');
 const groupValue=device=>device.groups?.length?mediaRaw(Pages.mediaGroupSource(device.status)):0;
 const groupBadge=(x,y,valueId)=>({type:'mediaGroupBadge',x,y,width:40,height:22,size:15,color:style.accent,
  valueId,textIcon:{icon:style.groupBadgeIcon||groupIcon,position:'before',color:style.accent}});
 const favoriteImages=mediaFavorites&&firmwareBuild>=Pages.FAVORITE_ART_BUILD?
  page.devices.map(device=>Pages.mediaFavorites(device.favorites).map(item=>favoriteArt(device,item))):[];
 const artwork=favoriteImages.some(images=>images.some(Boolean));
 const contextualFeedback=firmwareBuild>=CONTEXT_FEEDBACK_BUILD;
 const favoritePlayback=device=>contextualFeedback&&Boolean(device.playback&&device.actions[0]&&device.favorites?.length);
 const extendedFavorites=favoriteCategories||Boolean(mediaFavorites&&mediaKeys[1]&&page.devices.some(favoritePlayback));
 const custom=lamp&&!direct&&template.lampLayout;
 const sceneKey=custom&&Pages.lampSceneKey(panel,custom);
 const sceneShortcut=gestures&&gestures.includes('scenes');
 const scenes=lamp&&!direct&&(!custom||sceneKey||sceneShortcut)&&firmwareBuild>=Pages.LAMP_SCENES_BUILD?page.devices.map(Pages.lampScenes):[];
 // A controller-owned design can acquire its first scene after placement.
 const liveScenes=!!sceneController&&wide&&firmwareBuild>=Pages.LAMP_SCENE_LAYOUT_BUILD&&scenes.length>0&&
  page.devices.every(d=>sceneController==='Hue'?d.status?.startsWith('studio-light-room:hue-room-'):
   !d.status?.startsWith('studio-light-room:hue-room-')&&['Home Assistant','Homey'].includes(Display.templateSourceController(d.status)));
 const withScenes=liveScenes||scenes.some(items=>items.length);
 const sceneButtons=!custom&&withScenes&&panel.count>1&&firmwareBuild>=Pages.LAMP_SCENE_KEYS_BUILD;
 const roomKeys=[];
 const groupLayout=mediaGroups||artwork||extendedFavorites;
 const keys=lamp?Pages.lampKeys(panel):layout.actions;
 const pairedColours=lamp&&keys.length===5&&firmwareBuild>=Pages.LAMP_PAIRED_COLOURS_BUILD;
 const actionKeys=custom?Pages.lampModeKeys(panel,custom):pairedColours?Pages.lampDetailButtonOrder(keys):keys;
 const slots=layout.select.length;
 const extended=bars.some(connector=>connector.id>3);
 const extraKeys=extended?Buffer.from([...layout.select.slice(4),...Array(4).fill(0)].slice(0,4)):Buffer.alloc(0);
 const buttonCount=extended?Pages.MAX_BUTTONS:8;
 const dim=layout.actions.length>=3&&detailTemplate?.level!==false;
 const positions=[...layout.select.slice(0,4),...Array(Math.max(0,4-slots)).fill(0),layout.next,layout.back];
 const bind=(source,format)=>binding(source,{...format,devicePage:true});
 const status=source=>bind(source,{raw:true,valueMedia:{text:{choices:[['true',on],['false',off],['on',on],['off',off]],fallback:'—'}}});
 const numeric=(source,unit)=>{
  if(!source)return 0;
  const [device,capability]=source.split('|');
  return bind(source,{item:{device,capability,unit,rounding:'0',hideUnit:false}});
 };
 const color=source=>source?bind(source,source.includes('|onoff')?{lampColor:Faces.lampSources(source)}:{raw:true}):0;
 const reading=(source,mode)=>source?bind(source,{lampReading:mode}):0;
 const overviewValue=device=>reading(device[overviewReading.source],overviewReading.mode);
 const [playing,paused]=({nl:['Speelt','Gepauzeerd'],fr:['En cours','En pause']})[lang]||['Playing','Paused'];
 const mediaStatus=device=>bind(device.status,{raw:true,valueMedia:{text:{
  choices:[['playing',playing],['paused',paused],['idle',paused],['on',on],['off',off],['standby',off],
   ['true',device.playingStatus?playing:on],['false',device.playingStatus?paused:off]],fallback:'—'}}});
 const mediaRaw=source=>source?bind(source,{raw:true}):0;
 const style=Pages.templateStyle(template,state);
 for(const field of heat||media?Pages.appearanceIconFields(template.kind):Pages.appearanceIcons)if(style[field])style[field]=wireIcon(style[field]);
 const groupIcon=style.groupIcon||(firmwareBuild>=Pages.MEDIA_GROUP_BADGE_BUILD?Pages.MEDIA_GROUP_ICON:'sync');
 const mediaAccent=style.accent;
 const playbackIcons=[{value:playing,icon:style.iconOn||Pages.mediaPlaybackIcon('Speelt'),color:style.on},
  {value:paused,icon:style.iconOff||Pages.mediaPlaybackIcon('Gepauzeerd'),color:style.off}];
 const nonPlaybackStatus=[...playbackIcons.map(({value})=>({value,hidden:true})),
  ...[on,off].map(value=>({value,mode:'text',text:value}))];
 const playbackStatusIcon=(valueId,right,y)=>({
  type:'mediaMap',x:right-22,y,width:22,height:22,size:22,color:mediaAccent,valueId,
  fallback:{hidden:true},options:playbackIcons,
 });
 const playbackStatusText=(valueId,right,y)=>({
  type:'mediaMap',x:right-39,y:y-1,width:39,height:24,size:13,color:style.customOff||mediaAccent,valueId,
  fallback:{mode:'text',text:'—'},options:nonPlaybackStatus,
 });
 const coverLabels=Pages.coverLabels[lang]||Pages.coverLabels.en;
 const showCoverState=cover&&template.overview==='status';
 const tileLabels=showCoverState?coverLabels.tile:coverLabels;
 // A full-width level fill lets firmware colour each card without consuming an image slot.
 const fullCoverCard=cover?bind(Pages.coverStateSource(page.devices[0]),{
  valueMedia:{text:{choices:[],fallback:'100%'}},
 }):0;
 // Register only icons used by this panel, including live transitions.
 const coverInk=valueId=>({color:style.off,colorScale:{valueId,matches:Pages.coverStates.map(value=>({
  value,color:Pages.coverStateInk(value,style),
 }))}});
 const coverFace=(device,valueId)=>({type:'mediaMap',valueId,color:style.off,
  fallback:{icon:wireIcon(Pages.coverStateIcon(device,'closed',style))},
  options:Pages.coverStates.map(value=>({value,icon:wireIcon(Pages.coverStateIcon(device,value,style)),color:Pages.coverStateInk(value,style)}))});
 const heatKeys=heat?Pages.heatKeys(panel):[];
 const heatReading=(source,unit,precision=1)=>{
  const [device,capability]=source.split('|');
  return bind(source,{item:{device,capability,unit,rounding:String(precision),hideUnit:false}});
 };
 const heatSources=heat?page.devices.map(device=>{
  const milliStep=Math.round(device.step*1000);
  const precision=milliStep%10?3:milliStep%100?2:1;
  return [heatReading(device.measured,device.unit),heatReading(device.target,device.unit,localHeat?precision:1)];
 }):[];
 const heatLabels=({nl:['Gemeten','Doel'],fr:['Mesurée','Consigne']})[lang]||['Measured','Target'];
 const entry=(event,status,level,mask,references=[],options=[])=>{
  if(!wide)return Buffer.of(event,status,level,mask,...references,...options);
  // Keep the normal fields in order while extending only the value IDs.
  const header=Buffer.alloc(6+references.length*2+options.length);
  header[0]=event;
  header.writeUInt16LE(status,1);
  header.writeUInt16LE(level,3);
  header[5]=mask;
  references.forEach((id,index)=>header.writeUInt16LE(id,6+index*2));
  options.forEach((option,index)=>header[6+references.length*2+index]=option);
  return header;
 };
 const devices=page.devices.map((device,index)=>{
  const event=wide?0:Pages.contextFor(priorCount+index);
  // Peers authorize ordinary device commands against the active value bindings.
  for(const member of device.groupMembers?.slice(1)||[]){
   const source=member.status||member.target;
   if(Display.templateSourceController(source)==='Home Assistant')bind(source,{raw:true});
  }
  if(cover){
   const keys=coverKeys[index];
   const aside=slots===1?Number(Boolean(device.actions[0]))|Number(Boolean(device.actions[1]))<<1:
    device.adjustPosition?3:0;
   // The custom byte stores one-based endpoint positions and enables extra keys separately.
   let mask=aside<<5,mapping=0,tilt=0;
   for(const {id,key,slot} of keys){
    if(slot<5)mask|=1<<slot;
    else if(coverLayout)mapping|=1<<(slot+1);
    else mask|=128;
    if(id==='tilt')tilt=key;
    if(id==='open')mapping|=slot+1;
    if(id==='close')mapping|=(slot+1)<<3;
   }
   const steps=device.adjustPosition||firmwareBuild>=366&&device.level&&device.actions[2];
   const slats=device.tiltSet?3:Number(Boolean(device.tiltDirections[0]))|Number(Boolean(device.tiltDirections[1]))<<1;
   return entry(event,bind(Pages.coverStateSource(device),{raw:true}),
    reading(device.level,Pages.coverPositionReading(device)),mask,[reading(device.tilt,'cover')],[tilt|(steps?16:0)|(device.tiltSet?32:0)|(slats<<6),...(coverLayout?[mapping]:[])]);
  }
  if(heat){
   const mask=Pages.heatActions(device,panel).reduce((value,action,slot)=>action?value|1<<slot:value,0);
   const header=entry(event,...heatSources[index],mask);
   if(!localHeat)return header;
   const adjustment=Buffer.alloc(10);
   const bound=(value,otherwise)=>Number.isFinite(value)&&Math.abs(value)<2147483?Math.round(value*1000):otherwise;
   adjustment.writeUInt16LE(Math.round(device.step*1000),0);
   adjustment.writeInt32LE(bound(device.min,-2147483648),2);
   adjustment.writeInt32LE(bound(device.max,2147483647),6);
   return Buffer.concat([header,adjustment]);
  }
  if(media){
   const mask=device.actions.reduce((value,action,slot)=>action&&mediaKeys[slot]?value|1<<slot:value,0)|
    (mediaFavorites&&(controls||mediaKeys[1])&&hasFavorites(device)?2:0)|(mediaGroups&&(controls||mediaKeys[4])&&device.groups?.length?16:0);
   const volumeStep=(mask&0x60)&&firmwareBuild>=MEDIA_VOLUME_FEEDBACK_BUILD?Pages.mediaVolumeStep(device):undefined;
   const flags=(device.icon==='tv'?1:0)|(firmwareBuild>=Pages.MEDIA_VOLUME_HOLD_BUILD&&(mask&0x60)?2:0)|
    (categorized(device)?4:0)|(showAll(device)?16:0)|(favoritePlayback(device)&&mediaFavorites&&mediaKeys[1]?8:0);
   return entry(event,mediaStatus(device),reading(device.level,'dim'),mask,
    [mediaRaw(device.title),mediaRaw(device.artist),mediaRaw(device.input)],
    volumeStep?[flags|MEDIA_VOLUME_STEP_FLAG,volumeStep]:[flags]);
  }
  if(lamp){
   const mask=Pages.lampSupportedModes(device,panel,custom,actionKeys).reduce((value,mode,slot)=>mode?value|1<<slot:value,0);
   return entry(event,status(device.status),reading(device.level,'dim'),mask,
    [color(device.color||device.status),reading(device.temperature,'tint'),reading(device.hue,'hue'),reading(device.saturation,'saturation')]);
  }
  const actionMask=device.actions.reduce((mask,action,slot)=>action&&actionKeys[slot]&&(slot===0||dim)?mask|1<<slot:mask,0);
  return entry(event,status(device.status),numeric(device.level,'%'),actionMask);
 });
 const deviceValue=(index,field)=>wide?devices[index].readUInt16LE(field*2-1):devices[index][field];
 const name=labelWithin(page.name,title,96);
 const deviceNames=page.devices.map(device=>labelWithin(device.name,title,96));
 const geometry=objects=>objects.map((object,index)=>({...object,id:index+1}));
 // Use the same localized text binding in the centered tile and both detail modes.
 const coverLabelsByDevice=cover?page.devices.map(device=>bind(Pages.coverStateSource(device),{valueMedia:{text:{
  choices:Pages.coverStates.map(value=>[value,tileLabels[value]]),fallback:'—',
 }}})):null;
 const sheets=[];
 const statusChoices=(on,off)=>[{value:on.text,...on.choice},{value:off.text,...off.choice}];
 const lit=Pages.lampOverviewIcon(true,style),unlit=Pages.lampOverviewIcon(false,style);
 // Bind the foreground to the same localized status as the icon, including the off fallback.
 const lampInk=valueId=>({color:unlit.color,colorScale:{valueId,matches:[{value:on,color:lit.color}]}});
 const bulbOptions=statusChoices({text:on,choice:lit},{text:off,choice:unlit});
 // Reuse the same status mapping on both displays and in denser grids.
 const lampFace=valueId=>({type:'mediaMap',color:unlit.color,valueId,fallback:unlit,options:bulbOptions});
 const icon=(name,x,y,color)=>({type:'icon',icon:name,x,y,width:18,height:18,size:18,color});
 const labelBottom=page.buttonLabelPosition!=='top';
 // Keep generated control labels and their icons inside separate measured boxes.
 const lampKey=(label,face,labelColor=style.text)=>{
  const boxes=Pages.templateButtonLayout(label,page.buttonLabelPosition);
  const caption=positionedText(boxes.label,label,labelColor);
  captions.add(caption);
  return {type:5,objects:[caption,{...boxes.icon,...face}]};
 };
 const lampNav=(label,icon,color)=>lampKey(label,{type:'icon',icon,color});
 const selectionLed=(view,index,color)=>contextualFeedback?
  {...view,liveFront:{valueId:CONTEXT_SELECTION_VALUE,value:String(index+1),color}}:view;
 const iconKey=(face,{iconY,iconHeight,iconSize})=>({type:5,objects:[
  {x:4,y:iconY,width:152,height:iconHeight,size:iconSize,...face},
 ]});
 const navigationIcon=id=>heat||media?(id==='next'?style.pageNextIcon:style.pagePreviousIcon)||id:cover?wireIcon(Pages.coverControlIcon(id,style)):id;
 const sheetArrow=(id,color)=>{
  const icon=navigationIcon(id);
  return iconKey({type:'icon',icon,color},Pages.sheetArrowLayout(icon));
 };
 const backButton=media||heat?iconKey({type:'icon',icon:style.backIcon||'back',color:style.back},Pages.mediaControlLayout):
  lamp||cover?sheetArrow('back',style.back):key('back',back,backColor);
 const lampDeviceKey=(label,face)=>{
  const layout=Pages.lampButtonLabel(label,lamp);
  const lines=layout.lines.map((line,index)=>({...text(4,(labelBottom?79-layout.lines.length*layout.lineHeight:1)+index*layout.lineHeight,152,layout.lineHeight,line,style.text),size:layout.size}));
  for(const line of lines)captions.add(line);
  return {type:5,objects:[
   ...lines,
   {x:4,y:labelBottom?80-layout.iconY-layout.iconHeight:layout.iconY,width:152,height:layout.iconHeight,size:layout.iconSize,...face},
  ]};
 };
 // Change both lines of a player name with the same status binding as its icon.
 const mediaLabel=valueId=>({color:style.keyTextOff,...(style.keyTextOn!==style.keyTextOff&&{
  colorScale:{valueId,matches:[playing,on].map(value=>({value,color:style.keyTextOn}))},
 })});
 let shortcutKey;
 if(overviewShortcut){
  const {label,icon,color,labelColor}=overviewShortcut;
  if(page.buttonLabelPosition==='bottom'&&!(firmwareBuild>=372))throw Error('Deze labelpositie vereist paneelfirmware 0.3.372 of nieuwer.');
  shortcutKey=firmwareBuild>=372?lampKey(label,{type:'icon',icon:wireIcon(icon),color},labelColor):
   {type:3,size:'auto',icon:wireIcon(icon),color,label,labelColor};
 }
 const overviewLayouts=Pages.overviewButtonLayouts(page.devices.map(device=>device.name),template.kind,page.buttonLabelPosition,
  shortcutKey?.objects?[shortcutKey.objects[0]]:[]);
 const overviewDeviceKey=(button,name,face,ink)=>{
  // Movable media cards are composed on the panel after the group order is known.
  const right=!liveOverview&&button%2===0;
  const {icon,label,lines}=Pages.buttonSide(overviewLayouts.get(name),right);
  const horizontal=(lamp||media||cover||heat)&&!page.buttonLabelPosition;
  return {type:5,objects:[
   {...icon,...face},
   ...lines.map((line,index)=>({
    ...positionedText({...label,y:label.y+index*label.height},line,heat?face.color:style.text),
    ...(ink||(cover?coverInk(face.valueId):lamp&&lampInk(face.valueId))),
    ...(horizontal&&firmwareBuild>=350&&{textAlign:right?'right':'left',textFit:{mode:'ellipsis'}}),
   })),
  ]};
 };
 const mediaDeviceIcon=(device,valueId)=>{
  const fallback=Pages.mediaOverviewButtonFace(device.icon,false,style);
  const active=Pages.mediaOverviewButtonFace(device.icon,true,style);
  if(active.color===fallback.color)return {type:'icon',...fallback};
  return {type:'mediaMap',valueId,color:fallback.color,fallback:{icon:fallback.icon},
   options:[{value:playing,...active},{value:on,...active}]};
 };
 // Encodes the fixed heading and navigation independently of the live card placement.
 const overviewShell=(index,total)=>{
  const main=lamp||media||heat||cover?[
   {...text(19,16,215,25,name||title,style.text),size:21},
   {...text(247,17,54,20,`${index} / ${total}`,style.muted),size:14,textAlign:'right'},
  ]:[text(12,12,210,29,name||title,accent),text(245,14,62,22,`${index}/${total}`,style.muted)];
  const buttons={};
  const hint=total>1&&layout.next===2?{...icon(navigationIcon('next'),19,197,lamp||heat||cover?style.next:accent),size:22,width:22,height:22}:null;
  if(total>1&&layout.next!==2)
   buttons[layout.next]=sheetArrow(total===2&&index===2?'previous':'next',lamp||media||heat||cover||slots>4?style.next:accent);
  if(shortcutKey)buttons[layout.next]=shortcutKey;
  buttons[layout.back]=backButton;
  return {main,buttons,hint};
 };
 // Uses the same encoders for complete sheets, the fixed shells and movable cards.
 const overviewSection=({main,buttons,hint})=>section(
  encodeMain(1,{background:lamp||media||heat||cover?style.background:undefined,objects:geometry(hint?[...main,hint]:main)}),
  encodeButtons(number,buttons,buttonCount));
 const stride=liveOverview?1:slots;
 if(liveOverview)sheets.push(...[[1,1],[1,2],[2,2]].map(([index,total])=>overviewSection(overviewShell(index,total))));
 for(let offset=0;offset<devices.length;offset+=stride){
  const count=Math.min(stride,devices.length-offset);
  const {main,buttons,hint}=liveOverview?{main:[],buttons:{}}:overviewShell(offset/slots+1,Math.ceil(devices.length/slots));
  for(let slot=0;slot<count;slot++){
   const i=offset+slot,y=56+slot*43;
   const coverPosition=cover&&!showCoverState?deviceValue(i,2):0;
   const coverReading=cover&&(coverPosition||coverLabelsByDevice[i]);
   if(slots>4){
    const card=Pages.extendedOverviewCard(slot,slots),device=page.devices[i];
    const valueId=heat?heatSources[i][0]:cover?coverReading:overviewReading?.mode?overviewValue(device):deviceValue(i,1);
    const statusId=deviceValue(i,1);
    if(lamp||media)main.push({...card,type:'mediaMap',valueId:statusId,color:white,size:'auto',
     fallback:{imageId:cardImages[0]},options:[{value:lamp?on:playing,imageId:cardImages[1]}]});
    else if(heat)main.push({...card,type:'image',imageId:cardImages[0],color:white,size:'auto'});
    else if(cover)main.push({...card,type:'rainChart',chartStyle:'level-fill',size:'auto',color:style.card,valueId:fullCoverCard,
     colorScale:{valueId:statusId,matches:Pages.coverStates.map(value=>({value,color:Pages.coverStateColor(value,style)}))}});
    const symbolSize=media?19:15;
    main.push({...text(card.x+7,card.y+3,124,18,cardTitle(deviceNames[i],124,14),style.text),size:14,...(lamp&&lampInk(statusId)),...(cover&&{textAlign:'center'})},
     {...(lamp?lampFace(statusId):cover?coverFace(device,statusId):icon(media?Pages.mediaPlayerIcon(device.icon,style):style.icon||(heat?'temperature':'bulb'),0,0,style.accent)),
      x:card.x+7,y:card.y+(media?21:22),size:symbolSize,width:symbolSize,height:symbolSize});
    main.push({...text(card.x+12+symbolSize,card.y+21,cover?card.width-54:120-symbolSize,19,'—',style.text,valueId||undefined),size:14,
     ...(lamp&&lampInk(statusId)),...(cover&&{textAlign:'center',...coverInk(statusId)})});
   }else if(heat){
    const card=Pages.lampCard(slot);
    const [measured,target]=heatSources[i];
    const background={...card,size:'auto',color:white};
    const device=page.devices[i];
    const activity=heatActivities[device.target]||Pages.homeAssistantHeatActivity(device.target);
    const status=style.customCardOn&&Pages.heatAppearanceState(device);
    const titleWidth=card.width-(activity?63:37);
    main.push(status?{...background,type:'mediaMap',valueId:bind(status.source,{raw:true}),
     fallback:{imageId:cardImages[0]},options:status.active.map(value=>({value,imageId:cardImages[1]}))}:
     {...background,type:'image',imageId:cardImages[0]},
     icon(style.roomIcon||style.icon||'room-living',card.x+8,card.y+8,style.off),
     {...text(card.x+30,card.y+7,titleWidth,22,cardTitle(deviceNames[i],titleWidth),style.text),size:17},
     ...(activity?[{type:'mediaMap',valueId:bind(activity.source,{raw:true,heatTarget:device.target,
       ...(activity.kind?{heatActivityKind:activity.kind}:{})}),
      x:card.x+card.width-27,y:card.y+8,width:19,height:19,size:19,color:white,fallback:{hidden:true},
      options:Pages.heatActivityChoices(activity,style).map(({value,icon,color})=>({value,color,
       icon:icon==='heat-waves'&&!(firmwareBuild>=Pages.HEAT_ACTIVITY_WAVES_BUILD)?'heat':icon}))}]:[]),
     ...Pages.heatCardReadings.map((reading,index)=>({
      ...text(card.x+31,card.y+reading.y-3,card.width-39,24,'—',style[reading.color],[measured,target][index]),size:19,
     })));
   }else if(media){
    const card=Pages.lampCard(slot),device=page.devices[i],valueId=deviceValue(i,1);
    const {label,lines}=Pages.mediaOverviewCardLabel(device.name,style.nameSize);
    main.push({type:'mediaMap',...card,size:'auto',color:white,valueId,
     fallback:{imageId:cardImages[0]},options:[{value:playing,imageId:cardImages[1]},
      ...(style.customCardOn?[{value:on,imageId:cardImages[1]}]:[])]},
     {...icon(Pages.mediaPlayerIcon(device.icon,style),card.x+8,card.y+9,style.muted),size:28,width:28,height:28},
     playbackStatusIcon(valueId,card.x+card.width-8,card.y+12),
     playbackStatusText(valueId,card.x+card.width-8,card.y+12),
     ...lines.map((line,index)=>positionedText({...label,x:card.x+label.x,y:card.y+label.y+index*label.height},line,style.text)));
    if(groupBadges&&device.groups?.length)main.push(groupBadge(card.x+40,card.y+12,groupValue(device)));
   }else if(cover){
    const card=Pages.lampCard(slot),device=page.devices[i],valueId=deviceValue(i,1);
    const width=card.width-16;
    // Equal insets keep the reading on the title axis while the icon stays on the left.
    const readingBox={...text(card.x+30,card.y+40,card.width-60,29,'—',style.text,coverReading),
     size:coverPosition?19:17,textAlign:'center',...coverInk(valueId)};
    main.push({type:'rainChart',chartStyle:'level-fill',...card,size:'auto',color:style.card,valueId:fullCoverCard,
     colorScale:{valueId,matches:Pages.coverStates.map(value=>({value,color:Pages.coverStateColor(value,style)}))}},
     {...text(card.x+8,card.y+12,width,23,cardTitle(deviceNames[i],width,18),style.text),size:18,textAlign:'center'},
     {...coverFace(device,valueId),x:card.x+8,y:card.y+44,width:18,height:18,size:18},
     readingBox);
   }else if(lamp){
    const card=Pages.lampCard(slot);
    const statusId=deviceValue(i,1);
    main.push({type:'mediaMap',...card,size:'auto',color:white,valueId:statusId,
     fallback:{imageId:cardImages[0]},options:[{value:on,imageId:cardImages[1]}]},
     {...text(card.x+9,card.y+12,card.width-18,25,firmwareBuild>=350?deviceNames[i]:cardTitle(deviceNames[i],card.width-18)),
      ...lampInk(statusId),size:21,...(firmwareBuild>=350&&{textFit:{mode:'ellipsis'}})},
     {...lampFace(statusId),x:card.x+9,y:card.y+44,width:24,height:24,size:24});
    const reading={...text(card.x+39,card.y+43,card.width-48,26,'—',style.off),size:19};
    if(overviewReading?.mode){
     const valueId=overviewValue(page.devices[i]);
     if(valueId)main.push({...reading,valueId,...lampInk(statusId)});
    }else{
     main.push({...reading,...lampInk(statusId),type:'mediaMap',valueId:statusId,
      fallback:{mode:'text',text:'—'},options:[on,off].map(value=>({value,mode:'text',text:value}))});
    }
   }else{
    main.push(text(13,y,218,33,deviceNames[i]),text(233,y,72,33,'—',accent,deviceValue(i,1)));
   }
   const keyStatus=lamp||media||cover?deviceValue(i,1):0;
   buttons[layout.select[slot]]=lamp?overviewDeviceKey(layout.select[slot],page.devices[i].name,lampFace(keyStatus)):
    media?overviewDeviceKey(layout.select[slot],page.devices[i].name,mediaDeviceIcon(page.devices[i],keyStatus),mediaLabel(keyStatus)):
    heat?overviewDeviceKey(layout.select[slot],page.devices[i].name,{type:'icon',...Pages.heatOverviewButtonFace(style)}):
    cover?overviewDeviceKey(layout.select[slot],page.devices[i].name,coverFace(page.devices[i],keyStatus)):
    key('bulb',labelWithin(deviceNames[i],title,24));
   if(firmwareBuild>=OVERVIEW_STATUS_LEDS_BUILD&&(lamp||media)){
    buttons[layout.select[slot]].liveFront={valueId:keyStatus,value:lamp?on:playing,color:lamp?lit.color:style.on};
   }
  }
  sheets.push(overviewSection({main,buttons,hint}));
 }
 const detailKeys={[layout.back]:backButton};
 let detailViews;
 if(heat){
  detailViews=page.devices.map((device,index)=>{
   const [measured,target]=heatSources[index],buttons={...detailKeys};
   const meter=Pages.heatMeter(device.unit);
   const meterId=localHeat?target:bind(device.target,{raw:true,valueMedia:ValueLayouts.bindingMedia({meter})});
   const heatLayout=Pages.heatDetailLayout;
   const modes=(device.controls||device.modes).slice(0,heatKeys.length);
   modes.forEach((mode,slot)=>{
    const label=mode.power?off:labelWithin(mode.label,'—',80);
    const inactive=Pages.heatModeFace(mode.value,false,style);
    const active=Pages.heatModeFace(mode.value,true,style);
    const valueId=bind(mode.source,{raw:true});
    buttons[heatKeys[slot]]=lampDeviceKey(label,{
     type:'mediaMap',color:inactive.color,valueId,fallback:{icon:inactive.icon},
     options:[{value:mode.power?'false':mode.value,...active}],
    });
   });
   const main=geometry([
    icon(style.detailIcon||style.icon||'temperature',19,19,style.accent),
    {...text(44,13,254,31,cardTitle(deviceNames[index],254),style.text),size:22},
    {type:'mediaMap',...heatLayout.arc,...heatArc,valueId:meterId,size:'auto',color:white},
    positionedText(heatLayout.targetLabel,heatLabels[1],style.off),
    positionedText(heatLayout.target,'—',style.text,target),
    positionedText(heatLayout.measuredLabel,heatLabels[0],style.off),
    positionedText(heatLayout.measured,'—',style.text,measured),
    ...Pages.heatAdjustments.map(({icon,x,y,width,height,color})=>
     ({type:'icon',icon:style[icon+'Icon']||icon,x,y,width,height,size:width,color})),
   ]);
   return section(encodeMain(1,{background:style.background,objects:main}),encodeButtons(number,buttons,buttonCount));
  });
 }else if(cover){
  detailViews=page.devices.flatMap((device,index)=>{
   const [open,closed]=Pages.coverArtwork(device,style).map(wireIcon);
   const compact=slots===1;
   const valueId=deviceValue(index,1);
   return [false,true].map(tilt=>{
    const buttons={...detailKeys};
    for(const {id,key,percent} of coverKeys[index]){
     const chosen=Pages.coverControlIcon(id,style,device,firmwareBuild>=374);
     const face=lampKey(coverLabels[id],percent&&!chosen?
      {type:'text',text:percent+'%',size:40,color:style.accent}:
      {type:'icon',icon:wireIcon(chosen),color:id==='stop'||id==='tilt'&&tilt?style.back:style.accent});
     buttons[key]=id==='tilt'?selectionLed(face,0,style.back):face;
    }
    const source=tilt?device.tilt:device.level;
    const readId=reading(source,tilt?'cover':Pages.coverPositionReading(device));
    const statePosition=showCoverState&&!tilt;
    const labelId=coverLabelsByDevice[index];
    const status=box=>({...box,valueId:labelId,color:style.muted});
    const main=[
     {...icon(open,19,18,style.accent),...coverFace(device,valueId)},
     {...text(43,10,171,33,cardTitle(deviceNames[index],171,22),style.text),size:22},
     {...text(21,65,278,25,tilt?coverLabels.tilt:source?coverLabels.position:coverLabels.status,style.muted),size:17,textAlign:'center'},
    ];
    if(source){
     if(!statePosition)main.push(status({...text(215,12,87,28,'—'),size:13,textAlign:'right'}));
     main.push(
      {...text(16,90,288,52,'—',style.text,statePosition?labelId:readId),size:statePosition?32:43,textAlign:'center'},
      {type:'rainChart',chartStyle:'lamp-dim',valueId:readId,x:tilt?70:statePosition?92:79,y:153,width:tilt?180:statePosition?136:162,
       height:14,size:'auto',color:style.accent});
     if(!tilt)main.push(
      {...icon(open,13,148,style.accent),width:24,height:24,size:24},
      {...text(40,150,statePosition?48:29,20,statePosition?tileLabels.open:'0%',style.muted),size:14,textAlign:'center'},
      {...text(statePosition?232:250,150,statePosition?53:36,20,statePosition?tileLabels.closed:'100%',style.muted),size:14,textAlign:'center'},
      {...icon(closed,288,148,style.accent),width:24,height:24,size:24});
    }else main.push(status({...text(15,93,290,55,'—'),size:32,textAlign:'center'}));
    if(tilt?device.adjustTilt:!compact&&device.adjustPosition){
     if(!tilt||device.tiltSet||device.tiltDirections[0])main.push({...icon(wireIcon(Pages.coverControlIcon('minus',style)),17,200,'#79B9FF'),width:26,height:26,size:26});
     if(!tilt||device.tiltSet||device.tiltDirections[1])main.push({...icon(wireIcon(Pages.coverControlIcon('plus',style)),277,200,'#FF9B51'),width:26,height:26,size:26});
    }else if(compact&&!tilt){
     for(const [side,action] of device.actions.slice(0,2).entries())if(action){
      const id=side?'close':'open',color=side?'#FF9B51':'#79B9FF';
      const chosen=Pages.coverControlIcon(id,style);
      if(chosen)main.push({...icon(wireIcon(chosen),side?277:17,200,color),width:26,height:26,size:26});
      else main.push({...text(side?244:18,204,58,24,coverLabels[id],color),size:15,textAlign:side?'right':'left'});
     }
    }
    return section(encodeMain(1,{background:style.background,objects:geometry(main)}),encodeButtons(number,buttons,buttonCount));
   });
  });
 }else if(media){
  const names=Pages.mediaControlLabels[lang]||Pages.mediaControlLabels.en;
  const mediaKey=face=>iconKey({color:style.keyIcon||mediaAccent,...face},Pages.mediaControlLayout);
  const face=icon=>({play:style.playIcon,pause:style.pauseIcon,power:style.powerIcon,heart:style.favoriteIcon,
   'skip-back':style.previousIcon,'skip-next':style.nextIcon})[icon]||icon;
  const mediaNav=icon=>mediaKey({type:'icon',icon:face(icon),color:Pages.mediaControlColor(icon,style)});
  const playbackKey=icon=>mediaKey({type:'mediaMap',valueId:2,fallback:{icon:face(icon)},color:style.keyIconOff||mediaAccent,
   options:[{value:playing,icon:face('pause'),color:style.keyIconOn||style.on},{value:paused,icon:face('play'),color:style.keyIconOff||style.off},
    ...(icon==='power'&&style.keyIconOn?[{value:on,icon:face(icon),color:style.keyIconOn}]:[]),
    ...(contextualFeedback&&playing!=='Playing'?[{value:'Playing',icon:face('pause'),color:style.keyIconOn||style.on}]:[])],
  });
  const volumeWaves=firmwareBuild>=VOLUME_WAVES_BUILD;
  const detail=[
   {...text(groupBadges?84:43,16,groupBadges?147:188,27,'—',style.text,1),size:22},
   playbackStatusIcon(2,302,18),
   {...text(24,92,272,41,'—',style.text,4),size:30,textAlign:'center'},
   {...text(28,74,264,22,'—',style.muted,5),size:16,textAlign:'center'},
   {...text(volumeWaves||style.volumeIcon?167:94,196,volumeWaves||style.volumeIcon?69:132,37,'—',style.text,3),size:24,textAlign:volumeWaves?'left':'center'},
   style.volumeIcon?{...icon(style.volumeIcon,108,194,mediaAccent),width:40,height:40,size:40}:
   volumeWaves?{type:'rainChart',chartStyle:'volume-waves',valueId:3,x:96,y:193,width:64,height:42,size:'auto',color:mediaAccent}:
    {...icon('volume-up',101,205,mediaAccent),width:15,height:15},
   {...icon(style.lowerIcon||'minus',17,194,Pages.mediaVolumeDownColor),width:35,height:35,size:35},
   {...icon(style.raiseIcon||'plus',268,194,'#FFB979'),width:35,height:35,size:35},
   {...text(28,94,264,37,'—',style.text,6),size:30,textAlign:'center'},
  ];
  ['play','heart','skip-back','skip-next',style.groupButtonIcon||groupIcon].forEach((symbol,slot)=>{
   const key=detailMediaKeys[slot];
   if(key)detailKeys[key]=slot===4?mediaKey({type:'icon',icon:symbol}):mediaNav(symbol);
  });
  const mediaDetailView=(symbol,group)=>{
   const buttons={...detailKeys};
   if(detailMediaKeys[0]&&symbol==='tv')buttons[detailMediaKeys[0]]=mediaNav('power');
   if(detailMediaKeys[0]&&firmwareBuild>=MEDIA_PLAYBACK_BUTTON_BUILD)
    buttons[detailMediaKeys[0]]=playbackKey(symbol==='tv'?'power':'play');
   const main=geometry([...detail,icon(Pages.mediaPlayerIcon(symbol,style),19,18,mediaAccent),playbackStatusText(2,302,18),
    ...(groupBadges?[groupBadge(42,16,7)]:[]),
    ...(group&&firmwareBuild>=337?[{...text(36,162,248,22,({nl:'Groepsvolume',fr:'Volume du groupe',de:'Gruppenlautstärke',es:'Volumen del grupo'})[lang]||'Group volume',style.text),size:16,textAlign:'center'}]:[])]);
   if(group&&(controls?detailMediaKeys[4]:moreKey)){
    if(firmwareBuild>=338)buttons[detailMediaKeys[4]||moreKey]={...Pages.moreArrow,icon:style.moreIcon||Pages.moreArrow.icon,color:style.keyIcon||Pages.moreArrow.color};
    else buttons[moreKey]=firmwareBuild>=337?
     lampNav(({nl:'Meer',fr:'Plus',de:'Mehr',es:'Más'})[lang]||'More','menu',mediaAccent):mediaNav('menu');
   }
   return section(encodeMain(1,{background:style.background,objects:main}),encodeButtons(number,buttons,buttonCount));
  };
  detailViews=['speaker','tv'].map(symbol=>mediaDetailView(symbol,false));
  /** Keep empty categories hidden using the same context ID as the navigation labels. */
  const browseHints=(labels,previous,next,valueId)=>labels.flatMap((label,index)=>{
   const right=index===1,mark=right?next:previous,color=right?'#FFB979':Pages.mediaVolumeDownColor;
   const box={...text(right?166:16,197,138,31,label,color,valueId),size:16,...(right?{textAlign:'right'}:{})};
   if(!mark)return [box];
   box.text=label.replace(/^‹ | ›$/g,'');
   const image=icon(mark,right?286:16,203,color);
   if(valueId)Object.assign(image,{type:'mediaMap',valueId,fallback:{icon:mark},options:[]});
   return [image,{...box,x:right?166:40,width:114}];
  });
  const favoriteView=(category,selected,withAll=false)=>{
   const copy={
    nl:['‹ Vorige','Volgende ›'],
    en:['‹ Previous','Next ›'],
    fr:['‹ Précédent','Suivant ›'],
   }[lang]||['‹ Previous','Next ›'];
   const [heading,empty]=category?.labels[lang]||category?.labels.en||[names[1],'—'];
   const main=geometry([
    icon(style[category?.id+'CategoryIcon']||category?.icon&&category!==Pages.allMediaFavorites&&category.icon||style.favoriteIcon||'heart',19,18,mediaAccent),{...text(47,14,firmwareBuild>=FAVORITE_COUNTER_BUILD?168:247,32,heading,style.text),size:23},
    {...text(22,77,276,86,empty,style.text,1),size:27,textAlign:'center'},
    ...browseHints(copy,style.favoritePreviousIcon,style.favoriteNextIcon,category?3:undefined),
    ...(firmwareBuild>=FAVORITE_COUNTER_BUILD?[{...text(219,17,83,26,'—',style.muted,2),size:16,textAlign:'right'}]:[]),
   ]);
   const buttons={[mediaKeys[0]]:contextualFeedback?playbackKey('play'):mediaNav('play'),
    [layout.back]:detailKeys[layout.back]};
   if(category)Pages.mediaFavoriteCategories.forEach(({icon,id},index)=>{
    icon=style[id+'CategoryIcon']||icon;
    buttons[mediaKeys[index+1]]=selectionLed(mediaKey({type:'icon',icon,
     color:index===selected?style.keyIconOn||style.accent:style.keyIconOff||style.muted}),index,style.accent);
   });
   if(withAll)buttons[mediaKeys[4]]=selectionLed(mediaKey({type:'icon',icon:style.favoriteIcon||Pages.allMediaFavorites.icon,
    color:category===Pages.allMediaFavorites?style.keyIconOn||style.accent:style.keyIconOff||style.muted}),3,style.accent);
   return section(encodeMain(1,{background:style.background,objects:main}),encodeButtons(number,buttons,buttonCount));
  };
  if(mediaFavorites||groupLayout)detailViews.push(favoriteView(
   showAllView?Pages.allMediaFavorites:undefined,-1,showAllView));
  if(groupLayout){
   const [linked,unlinked,pending,previous,next]=({
    nl:['Gekoppeld','Los','Status ophalen…','‹ Vorige','Volgende ›'],
    en:['Grouped','Unlinked','Reading status…','‹ Previous','Next ›'],
    fr:['Groupée','Séparée','Lecture de l’état…','‹ Précédente','Suivante ›'],
   })[lang]||['Grouped','Unlinked','Reading status…','‹ Previous','Next ›'];
   const main=geometry([
    icon(style.groupTitleIcon||groupIcon,19,18,mediaAccent),{...text(47,14,247,32,names[4],style.text),size:23},
    {...text(22,65,276,65,'—',style.text,1),size:26,textAlign:'center'},
    {type:'mediaMap',x:48,y:135,width:224,height:36,size:22,valueId:2,color:mediaAccent,
     fallback:{mode:'text',text:pending},options:[{value:'1',mode:'text',text:linked,color:'#9DE8C9'},{value:'0',mode:'text',text:unlinked}]},
    ...browseHints([previous,next],style.roomPreviousIcon,style.roomNextIcon),
   ]);
   const link=style.linkIcon||groupIcon;
   const customLink=style.unlinkIcon||style.linkIcon||firmwareBuild>=371&&style.groupIcon;
   const buttons={[mediaKeys[0]]:customLink||style.keyIconOn!==style.keyIconOff?mediaKey({type:'mediaMap',valueId:2,fallback:{icon:link},color:style.keyIconOff||mediaAccent,
    options:[{value:'1',icon:customLink?style.unlinkIcon||'audio-unlink':link,color:style.keyIconOn||mediaAccent}]}):mediaNav(link),[layout.back]:detailKeys[layout.back]};
   detailViews.push(section(encodeMain(1,{background:style.background,objects:main}),encodeButtons(number,buttons,buttonCount)));
  }
  if(extendedFavorites)detailViews.push(...Pages.mediaFavoriteCategories.map((category,index)=>
   favoriteView(category,index,showAllView)));
  if(groupDetails)detailViews.push(mediaDetailView('speaker',true),favoriteView());
 }else if(lamp){
  const names=Pages.lampModeLabels[lang]||Pages.lampModeLabels.en;
  const valueIds={dim:3,hue:6,tint:5,saturation:7};
  const mediaBulb=(x,y,width)=>({type:'mediaMap',valueId:2,x,y,width,height:width,size:width,
   color:style.off,fallback:unlit,options:bulbOptions});
  const stateText=(x,y,width,height,size)=>[on,off].map(value=>{
   const active=value===on, hidden={hidden:true}, shown={mode:'text',text:value};
   return {...text(x,y,width,height,'—',active?style.on:style.off),type:'mediaMap',valueId:2,size,
    fallback:active?hidden:{mode:'text',text:'—'},options:[{value:on,...(active?shown:hidden)},{value:off,...(active?hidden:shown)}]};
  });
  const chart=(chartStyle,valueId,x,y,width,height)=>({type:'rainChart',chartStyle,valueId,x,y,width,height,size:'auto',color:style.on});
  // Keep the normal power view available for rooms without scenes on the same page.
  const lampView=(mode,index,sceneHint=false,readOnly=false)=>{
   const buttons={...detailKeys};
   const selected=style.on, hint=style.customOff||'#B6C9D4';
   for(const [slot,button] of actionKeys.entries()){
    if(!button)continue;
    const id=Pages.lampModeIds[slot];
    buttons[button]=selectionLed(lampNav(names[slot],Pages.lampModeIcon(id,firmwareBuild),
     slot===index?selected:style.customOff||style.next),slot,selected);
   }
   if(sceneKey)buttons[sceneKey]=lampNav(...Pages.lampSceneKeys(lang).scenes,style.next);
   const active=mode==='on';
   const hints=Pages.adjustmentHints.map(({text:label,color,...layout},side)=>{
    if(!active)return positionedText(layout,label,color);
    // Give translated words more width while keeping the side and size of the symbols.
    const width=125;
    const x=side?layout.x+layout.width-width:layout.x;
    return positionedText({...layout,x,width},side?on:off,color);
   });
   const main=[
    ...(firmwareBuild<BLACK_DISPLAY_BACKGROUND_BUILD&&style.background.toUpperCase()==='#000000'?[chart('lamp-background',4,0,0,320,240)]:[]),
    icon(style.icon||'room-living',19,18,style.off),
    {...text(44,14,179,27,'—',style.text,1),size:21},
    mediaBulb(228,18,19),...stateText(252,16,49,24,16),
    {...text(28,64,264,24,names[index],hint),size:17,textAlign:'center'},
    ...(readOnly?[]:hints),
   ];
   if(active){
    if(sceneHint)main.push({...text(8,157,304,29,Pages.lampSceneHint(lang),hint),size:16,textAlign:'center'});
    main.push(mediaBulb(111,104,32),...stateText(150,98,135,45,37));
   }else{
    main.push(mode==='dim'?{...icon('sun',83,102,selected),width:32,height:32,size:32}:
     chart('lamp-swatch',mode==='tint'?5:4,83,102,32,32),
     {...text(128,93,172,51,'—',style.text,valueIds[mode]),size:42},
     chart('lamp-'+mode,valueIds[mode],70,153,180,14));
   }
   return section(encodeMain(1,{background:style.background,objects:geometry(main)}),encodeButtons(number,buttons,buttonCount));
  };
  detailViews=Pages.lampModeIds.map((mode,index)=>lampView(mode,index));
  if(custom)detailViews.push(lampView('on',0,false,true));
  if(withScenes||sceneKey){
   const [heading,previous,next,apply]=({nl:['Scènes','‹ Vorige','Volgende ›','Activeren'],
    fr:['Scènes','‹ Précédent','Suivant ›','Activer']})[lang]||['Scenes','‹ Previous','Next ›','Activate'];
   const main=geometry([
    icon('room-living',19,18,style.on),{...text(47,14,168,32,heading,style.text),size:23},
    {...text(219,17,83,26,'—',style.muted,2),size:16,textAlign:'right'},
    {...text(22,77,276,86,'—',style.text,1),size:27,textAlign:'center'},
    {...text(16,197,138,31,previous,'#79B9FF'),size:16},
    {...text(166,197,138,31,next,'#FF9B51'),size:16,textAlign:'right'},
   ]);
   const buttons={[keys[0]]:lampNav(apply,'play',style.on),[layout.back]:detailKeys[layout.back]};
   if(!sceneButtons&&!custom)detailViews.push(lampView('on',0,true));
   detailViews.push(section(encodeMain(1,{background:style.background,objects:main}),
    encodeButtons(number,buttons,buttonCount)));
   if(sceneButtons){
    // Share button views between rooms with the same capabilities. The main view stays on the current mode.
    const layouts=new Map(),navigation=Pages.lampSceneKeys(lang);
    const physical=[...layout.select,layout.next];
    const empty=encodeMain(1,{background:style.background,objects:[]});
    for(const [index,device] of page.devices.entries()){
     const sheets=Pages.lampSceneSheets(device,panel,liveScenes?[true]:scenes[index]);
     if(!sheets.length){roomKeys.push(Buffer.alloc(6));continue;}
     const signature=JSON.stringify(sheets);
     if(!layouts.has(signature)){
      const map=Buffer.alloc(6);
      map[0]=detailViews.length;
      for(const [sheet,roles] of sheets.entries()){
       const controls={...detailKeys};
       for(const [i,role] of roles.entries()){
        if(!role)continue;
        const button=physical[i],mode=Pages.lampModeIds.indexOf(role);
        if(mode<0)controls[button]=lampNav(...navigation[role],style.next);
        else{
         map[mode+1]=button|(sheet<<7);
         controls[button]=selectionLed(lampNav(names[mode],Pages.lampModeIcon(role,firmwareBuild),style.next),mode,style.on);
        }
       }
       detailViews.push(section(empty,encodeButtons(number,controls,buttonCount)));
      }
      layouts.set(signature,map);
     }
     roomKeys.push(layouts.get(signature));
    }
   }
  }
 }else{
  const detail=[text(14,17,288,42,'—',accent,1),text(14,84,292,48,'—',white,2),
   ...(!dim?[]:[text(14,149,124,28,level,style.muted),text(14,180,292,34,'—',white,3)])];
  detailKeys[positions[0]]=key('power',toggle);
  if(dim){
   detailKeys[layout.actions[1]]=key('minus',less);
   detailKeys[layout.actions[2]]=key('plus',more);
  }
  detailViews=[section(encodeMain(1,{objects:geometry(detail)}),encodeButtons(number,detailKeys,buttonCount))];
 }
 const returnNumber=pages.findIndex(item=>item.id===page.returnPage)+1;
 const wireName=name=>{const bytes=Buffer.from(name);return Buffer.concat([Buffer.of(bytes.length),bytes,Buffer.of(0)]);};
 const names=deviceNames.map(wireName);
 const favoriteNames=new Map();
 // Gives equal favorite labels an identical key across players on the same page.
 const groupFavoriteKey=name=>{
  const normalized=Pages.mediaFavoriteName(name);
  if(!favoriteNames.has(normalized))favoriteNames.set(normalized,favoriteNames.size+1);
  const bytes=Buffer.alloc(2);
  bytes.writeUInt16LE(favoriteNames.get(normalized));
  return bytes;
 };
 const favorites=sceneKey||withScenes||mediaFavorites||groupLayout?page.devices.map((device,index)=>{
  const items=liveScenes?[]:withScenes?scenes[index]:mediaFavorites?Pages.mediaFavorites(device.favorites):[];
  return Buffer.concat([...(sceneButtons?[roomKeys[index]]:[]),Buffer.of(items.length),...items.flatMap((item,choice)=>[
   wireName(labelWithin(item.name,'—',96)),
   ...(artwork||extendedFavorites?[Buffer.of(favoriteImages[index]?.[choice]||0)]:[]),
   ...(extendedFavorites?[Buffer.of(Pages.mediaFavoriteCategories.findIndex(category=>category.id===item.category)+1)]:[]),
   ...(groupDetails?[groupFavoriteKey(item.name)]:[]),
  ])]);
 }):[];
 const groups=groupLayout?page.devices.map(device=>{
  const peers=mediaGroups?device.groups||[]:[];
  const value=peers.length?groupValue(device):0;
  const header=wide?Buffer.of(value&0xff,value>>>8,peers.length):Buffer.of(value,peers.length);
  return Buffer.concat([header,...peers.map(peer=>wireName(labelWithin(peer.name,'—',96)))]);
 }):[];
 const sceneLayout=sceneKey||custom&&sceneShortcut&&withScenes;
 const kind=sceneLayout?17:custom?16:sceneButtons?15:withScenes?14:coverLayout?18:cover?12:heat?(localHeat?11:10):media?(extendedFavorites?13:artwork?9:mediaGroups?8:mediaFavorites?7:6):lamp?(pairedColours?5:4):template.kind==='detail'?2:1;
 const counts=Buffer.alloc(wide?4:0);
 if(wide){
  counts.writeUInt16LE(devices.length,0);
  counts.writeUInt16LE(sheets.length,2);
 }
 return Buffer.concat([
  Buffer.of(kind,returnNumber,wide?0:devices.length,
   wide?((extended?0x80:0)|(shortcuts?0x40:0)|(direct?0x20:0)|(liveOverview?0x10:0)|(groupDetails?0x08:0)|(liveScenes?4:0)|(gestures?2:0)|(controls?1:0)):sheets.length,...positions),counts,extraKeys,
  ...(controls?[mediaMap]:[]),
  ...(gestures?[Buffer.from(gestures.map(id=>Pages.lampPressIds.indexOf(id)))]:[]),
  // Kind 16 adds five keys in protocol mode order and the start mode (5 = last).
  ...(custom?[Buffer.of(...actionKeys,custom.start==='last'?5:custom.start==='scenes'?(sceneKey?6:5):Pages.lampModeIds.indexOf(custom.start),...(sceneLayout?[sceneKey||0]:[]))]:[]),
  ...devices.map((tuple,index)=>Buffer.concat([tuple,
   ...(controls?[Buffer.of(presses.reduce((mask,id,i)=>Pages.mediaSupported(page.devices[index],id)?mask|1<<i:mask,0))]:
    gestures?[Buffer.of(gestures.reduce((mask,choice,slot)=>
    Pages.lampPressSupported(page.devices[index],choice,liveScenes)?mask|1<<slot:mask,0))]:
    cover&&page.devices[index].coverPress?[Buffer.from(Pages.coverGestureBytes(page.devices[index]))]:
    shortcuts?[Buffer.of(Object.values(Pages.overviewShortcuts).reduce((mask,code,bit)=>
    Pages.overviewShortcutAction(page.devices[index],code)?mask|1<<bit:mask,0))]:[]),names[index],...(favorites[index]?[favorites[index]]:[]),...(groups[index]?[groups[index]]:[])])),
  ...detailViews,...sheets,
 ]);
}
module.exports={wireForList,lampCardImage};
