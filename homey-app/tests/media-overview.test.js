'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

for(const relative of ['..','../../standalone-studio/vendor/studio']){
 const root=path.resolve(__dirname,relative);
 const DevicePages=require(root+'/settings/device-pages');
 const context=vm.createContext({
  DevicePages,state:{},document:{addEventListener(){}},
  DisplayModel:require(root+'/settings/display-model'),
  esc:value=>String(value).replaceAll('<','&lt;').replaceAll('"','&quot;'),
  iconImage:(name,color)=>`<i data-icon="${name}" style="color:${color}"></i>`,
  studioT:(text,{0:number}={})=>text.replace('⟦0⟧',number),
 });
 vm.runInContext(fs.readFileSync(root+'/settings/device-pages-ui.js','utf8'),context);
 const render=vm.runInContext('lampOverviewMarkup',context);

 test(`${relative} shares the lighting button geometry and follows the player icon colour`,()=>{
  for(const name of ['TV','Woonkamer links','Slaapkamer ouders','É'.repeat(100)]){
   for(const position of [undefined,'top','bottom']){
    assert.deepEqual(DevicePages.deviceOverviewButtonLayout(name,'media',position),
     DevicePages.deviceOverviewButtonLayout(name,'lamp',position));
   }
  }
  const style=DevicePages.templateStyle({kind:'media',appearance:{on:'#123456',off:'#789ABC'}});
  for(const active of [true,false]){
   const {icon,color}=DevicePages.mediaOverviewButtonFace('speaker',active,style);
   const html=context.devicePageButtonFace('Woonkamer links',icon,color,active?style.keyTextOn:style.keyTextOff,'media-overview');
   assert.ok(html.includes('color:'+(active?'#123456':'#789ABC')+';'));
   assert.doesNotMatch(html,/text-align:(left|right)/);
   assert.ok(html.includes('<span>Woonkamer</span><span>links</span>'));
  }
 });
 test(`${relative} keeps player overrides and the badge independent on every overview size`,()=>{
  const legacy=DevicePages.templateStyle({kind:'media',appearance:{icon:'heart'}});
  assert.equal(DevicePages.mediaPlayerIcon('tv',legacy),'heart');
  const style=DevicePages.templateStyle({kind:'media',appearance:{icon:'heart',speakerIcon:'sun',tvIcon:'snow',
   groupIcon:'play',groupButtonIcon:'music',groupBadgeIcon:'pause'}});
  for(const slots of [4,8]){
   const html=render('Audio','1 / 1',[{name:'Music',icon:'speaker',group:1},{name:'Video',icon:'tv'}],false,'media',style,slots);
   assert.match(html,/data-icon="sun"/);
   assert.match(html,/data-icon="snow"/);
   if(slots===4)assert.match(html,/data-icon="pause"/);
   else assert.equal(html.match(/visual-extended-overview-card visual-player-card/g)?.length,2);
   assert.doesNotMatch(html,/data-icon="(heart|music|play)"/);
  }
 });
 test(`${relative} places one representative per live audio group before solo players`,()=>{
  const membership=[0,1,2,1,2,0,3,1];
  const players=membership.map((group,id)=>({group,id}));
  const entries=DevicePages.mediaOverviewEntries(players,player=>player.group);
  assert.deepEqual(entries.map(({device})=>device.id),[1,2,6,0,5]);
  assert.deepEqual(entries.map(({members})=>members.map(player=>player.id)),[[1,3,7],[2,4],[6],[],[]]);
  assert.deepEqual(players.map(player=>player.group),membership);
  assert.equal(DevicePages.mediaFavoriteName(' Radio  TWEE '),DevicePages.mediaFavoriteName('radio twee'));
 });
 test(`${relative} uses the five tile backgrounds and preserves the compact group badges`,()=>{
  const palette=['#A6422F','#287045','#794078','#8B6419','#97345C'];
  const rooms=palette.map((color,index)=>({name:'Audio <'+index,icon:'speaker',group:index+1}));
  for(const slots of [4,8]){
   const html=render('Audio','1 / 1',rooms,false,'media',DevicePages.templateStyle({kind:'media'}),slots);
   for(const [index,color] of palette.entries()){
    assert.ok(html.includes('background:'+color));
    assert.equal(html.includes(`aria-label="Groep ${index+1}"`),slots===4);
   }
   assert.ok(html.includes('Audio &lt;0'));
   assert.ok(!html.includes('box-shadow'));
  }
 });
 test(`${relative} previews a group detail and the individual player route`,()=>{
  const make=(id,name,level,favorites=[])=>({id,name,icon:'speaker',status:`${id}|speaker_playing`,
   level:`${id}|volume_set`,playback:true,playingStatus:true,favorites,
   groups:[{id:'peer',name:'Andere kamer'}],
   actions:[`toggle|${id}|speaker_playing`,null,`on|${id}|speaker_previous`,`on|${id}|speaker_next`,null,`adjust|${id}|volume_set|-5`,`adjust|${id}|volume_set|5`],
   reading:level});
  const living=make('a','Woonkamer',.2,[{id:'r',name:'Radio Twee'}]);
  const kitchen=make('b','Keuken',.6,[{id:'duplicate',name:' RADIO  TWEE '},{id:'j',name:'Jazz'}]);
  const solo=make('c','Kantoor',.1);
  const page={id:'audio',name:'Audio',enabled:true,devices:[solo,living,kitchen]};
  const panel={id:'p',count:3,pages:[page]};
  const template={kind:'media'};
  const values=new Map(page.devices.flatMap(device=>[[device.level,device.reading],[device.status,true]]));
  values.set(DevicePages.mediaGroupSource(living.status),[kitchen.id]);
  values.set(DevicePages.mediaGroupSource(kitchen.status),[living.id]);
  let controls,detail,detailButtons,favorites;
  Object.assign(context,{
   catalog:{homey:true,devices:[]},capabilityFor:({source})=>({value:values.get(source)}),
   previewFirmwareSupports:()=>true,displayPreviewRgbAttribute:()=>'',
   visualExamplesReady:()=>({
    mediaDeviceView:(view,buttons)=>(detail=view,detailButtons=buttons,''),
    mediaFavoritesView:(name,choice,position)=>(favorites={name,choice,position},''),
   }),
   screenHTML:(_,unused,{content})=>content,
   templateShortcutBars:(_panel,_page,options)=>(controls=Object.values(options),''),
  });
  const preview=vm.runInContext('mediaPagePreview',context);
  const active={sheet:0,selected:null};
  const overview=preview(panel,page,active,false,true,template);
  assert.equal(controls[0][4],'media-overview');
  assert.match(overview,/Woonkamer[\s\S]*Kantoor/);
  assert.doesNotMatch(overview,/Keuken/);
  assert.ok(overview.includes('background:#A6422F'));

  const appearance={keyText:'#111122',keyIcon:'#333344',keyTextOn:'#556677',keyIconOff:'#778899'};
  values.set(solo.status,false);
  preview(panel,page,active,false,true,{...template,appearance});
  const colors=id=>controls.find(entry=>entry[0]===id).filter((_,index)=>index===3||index===6);
  assert.deepEqual(Array.from(colors(living.id)),['#333344','#556677']);
  assert.deepEqual(Array.from(colors(solo.id)),['#778899','#111122']);
  const style=DevicePages.templateStyle({...template,appearance});
  assert.equal(style.text,DevicePages.templateStyle(template).text);
  const label=context.devicePageButtonFace('Woonkamer links','speaker',style.keyIcon,style.keyTextOn,'media-overview');
  assert.match(label,/color:#556677;/);
  assert.match(label,/color:#333344/);
  const iconsOnly=DevicePages.templateStyle({kind:'media',appearance:{keyIcon:'#123456'}});
  assert.equal(iconsOnly.keyTextOn,DevicePages.templateStyle(template).keyTextOn);
  assert.equal(DevicePages.mediaControlColor('heart',style),'#333344');
  values.set(solo.status,true);
  preview(panel,page,active,false,true,{...template,appearance});
  assert.deepEqual(Array.from(colors(solo.id)),['#333344','#556677']);

  const group={...active,mediaAnchor:living.id,selected:living.id};
  preview(panel,page,group,false,true,template);
  assert.deepEqual([detail.name,detail.volume,detail.grouped],['Woonkamer',40,true]);
  assert.deepEqual(Array.from(detailButtons.slice(2,5),button=>button[2]),['skip-back','skip-next','next']);
  assert.equal(detailButtons[4][0],'media-more');
  assert.ok(!detailButtons.some(button=>button?.[0]==='media-action-4'));
  preview(panel,page,{...group,favorite:1},false,true,template);
  assert.deepEqual(Object.values(favorites),['Woonkamer','Jazz','2/2']);
  preview(panel,page,{...group,mediaMembersOpen:true,mediaMemberSheet:0},false,true,template);
  assert.equal(controls[1][4],'media-overview');
  assert.deepEqual(Array.from(controls.slice(0,3),entry=>entry[0]),['media-member:a','media-member:b','media-groups']);
  preview(panel,page,{...group,mediaMembersOpen:true,mediaIndividual:true,selected:kitchen.id},false,true,template);
  assert.deepEqual([detail.name,detail.volume],['Keuken',60]);
 });
}
