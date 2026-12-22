'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

// Render the actual template editor with a minimal catalogue and no connected hardware.
function editorContext(root){
 const source=readFileSync(join(__dirname,root,'settings/device-pages-ui.js'),'utf8');
 const context={
  DisplayModel:require(root+'/settings/display-model'),DevicePages:require(root+'/settings/device-pages'),document:{addEventListener(){}},
  studioT:(text,args)=>text.replace('⟦0⟧',args?.[0]),esc:String,
  IconLibrary:{svg:()=>''},configurationCard:(_,title,note,body)=>`<section><h3>${title}</h3>${note}${body}</section>`,
  actionOption:(_,label)=>label,screenHTML:(_id,_data,{content})=>content,
  iconImage:()=>'',state:{},studioLanguage:'nl',
 };
 vm.runInNewContext(source,context);
 return context;
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' reuses selection, drag, gaps and reset for seven covering controls',()=>{
  const ui=editorContext(root),events={},clicks={};
  const grid={querySelector:()=>null,addEventListener:(type,fn)=>{events[type]=fn;}};
  const button=choice=>({dataset:{layoutChoice:choice},addEventListener:(_,fn)=>{clicks[choice]=fn;},setAttribute(){}});
  const fields={'[data-layout-slots]':grid,'[name="lamp-start"]':{closest:()=>({}),addEventListener(){}},
   '[data-layout-reset]':button('reset'),'[data-layout-help]':{},'[data-layout-start-hint]':{}};
  const editor={querySelector:key=>fields[key],querySelectorAll:()=>[button('auto'),button('custom')]};
  const standard=['open','close','quarter','stop','tilt','half','threeQuarter'];
  const layout=ui.bindLampLayout(editor,null,()=>layout.draw(4),false,null,{device:{coverType:'blind'},standard,style:{}});
  layout.draw(4);
  assert.equal(layout.read(),undefined);
  assert.equal(grid.innerHTML.match(/data-lamp-slot=/g).length,7);
  clicks.custom();
  const select=(index,value)=>events.change({target:{dataset:{lampSlot:index},value,matches:()=>true}});
  select(0,'close');
  select(3,'');
  const drag=index=>({target:{closest:()=>({dataset:{position:index}})},preventDefault(){},dataTransfer:{setData(){}}});
  events.dragstart(drag(4));
  events.drop(drag(6));
  assert.deepEqual([...layout.read().slots],['close','open','quarter',null,'threeQuarter','half','tilt']);
  assert(!('start' in layout.read()));
  clicks.reset();
  assert.deepEqual([...layout.read().slots],standard);
  clicks.auto();
  assert.equal(layout.read(),undefined);
 });

 test(root+' shows consecutive overview and detail cards, keeping smart plugs overview-only',()=>{
  const {lampTemplateEditor}=editorContext(root);
  for(const item of [{},{deviceType:'room'}]){
   const html=lampTemplateEditor(item);
   assert.match(html,/Overzichtspagina[\s\S]*data-lamp-overview-preview[\s\S]*Detailpagina[\s\S]*data-lamp-preview/);
   assert.doesNotMatch(html,/role="tab|data-lamp-tab/);
   assert.equal(html.match(/data-lamp-press=/g).length,4);
   assert.doesNotMatch(html,/name="lamp-press"/);
  }
  const socket=lampTemplateEditor({deviceType:'socket'});
  assert.match(socket,/Overzichtspagina/);
  assert.doesNotMatch(socket,/Detailpagina|lamp-start/);
 });
 test(root+' uses the active and inactive icon colours for lamp names only',()=>{
  const ui=editorContext(root);
  const style=ui.DevicePages.templateStyle({kind:'lamp',appearance:{on:'#123456',off:'#789ABC'}},{});
  for(const on of [true,false]){
   const face=ui.DevicePages.lampOverviewIcon(on,style);
   const label=ui.devicePageButtonFace('Buiten Jasper',face.icon,face.color,'#FFFFFF','lamp-overview');
   assert(label.includes('color:'+face.color+';'));
   assert(label.includes('<span>Buiten</span><span>Jasper</span>'));
   const room={name:'Buiten Jasper',on,reading:on?'Aan':'Uit'};
   const tile=ui.lampOverviewMarkup('Lampen','1 / 1',[room],false,'tiles',style);
   assert(tile.includes('--lamp-status:'+face.color));
   assert(tile.includes('>Buiten Jasper</span>'));
   assert.deepEqual(ui.DevicePages.deviceOverviewButtonLayout('Buiten Jasper','cover'),ui.DevicePages.deviceOverviewButtonLayout('Buiten Jasper','lamp'));
  }
 });
 test(root+' previews common sizes including off-screen names and lines on sparse right buttons',()=>{
  const ui=editorContext(root),panel={count:2,barSlots:[2,4]};
  const entries={5:['a','Hal','bulb','#fff','lamp-overview'],6:['b','Overloop rechts','bulb','#fff','lamp-overview']};
  const devices=['Hal','Overloop rechts','Woonkamer links'].map(name=>({name}));
  const html=ui.devicePagePreviewBars(panel,entries,false,true,{},devices);
  const sizes=[...html.matchAll(/font-size:([.0-9]+)cqw/g)].map(match=>Number(match[1]));
  assert.deepEqual(sizes,[23,23].map(size=>size*ui.DisplayModel.fontFamily({},true).em/1.6));
  assert.match(html,/left:4\.375cqw/);
  assert.match(html,/left:75\.625cqw/);
  assert.deepEqual([...html.matchAll(/mini-device-overview-label" style="left:([.0-9]+)cqw/g)].map(match=>Number(match[1])),[45/1.6,5/1.6]);
  assert.doesNotMatch(html,/text-align:(left|right)/);
  const css=readFileSync(join(__dirname,root,'settings/studio.css'),'utf8');
  assert.match(css,/\.mini-device-overview-label\{[^}]*text-align:center/);
  assert.match(html,/<span>Overloop<\/span><span>rechts<\/span>/);
  const weather=ui.devicePagePreviewBars(panel,{5:['a','Nu','sun'],6:['b','Voorspelling','rain']});
  const captions=[...weather.matchAll(/--caption-size:([.0-9]+)cqw/g)].map(match=>Number(match[1]));
  assert.deepEqual(captions,[1,1].map(()=>ui.DevicePages.templateButtonLayout('Voorspelling').label.size/1.6));
 });
 test(root+' renders complete lamp overviews with physically matching button rows',()=>{
  const context=editorContext(root);
  const template={kind:'lamp',name:'Verlichting',overview:'status'};
  const style=context.DevicePages.templateStyle(template,{});
  for(const panel of [{count:1},{count:2,barSlots:[1,3]},{count:3},{count:4},{count:5}]){
   const html=context.lampOverviewPreview(template,panel,style);
   assert.equal(html.match(/class="bar"/g)?.length,panel.count);
   assert.equal(html.match(/class="mini-button/g)?.length,panel.count*2);
   assert.match(html,/Verlichting/);
   assert.match(html,/Lamp 1/i);
  }
 });
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
 test(root+' previews covering icons on the tile, detail scale, controls and navigation',()=>{
  const ui=editorContext(root),page=ui.coverPreviewExample('example','Raambekleding');
  const appearance={curtainPartialIcon:'snow',curtainClosedIcon:'sun',coverHalfIcon:'play',coverBackIcon:'pause'};
  ui.iconImage=id=>'['+id+']';
  ui.displayPreviewRgbAttribute=()=>'';
  ui.templateShortcutBars=(_panel,_page,options)=>Object.values(options).map(option=>option[2]).join(',');
  const render=selected=>ui.coverPagePreview({count:5},page,{sheet:0,selected},false,false,{kind:'cover',appearance});
  assert.match(render(),/\[snow\]/);
  const detail=render(page.devices[0].id);
  for(const face of ['[snow]','[sun]','play','pause'])assert.ok(detail.includes(face),face);
  assert.ok(!render(page.devices[1].id).includes('[snow]'));
 });

 test(root+' matches covering tiles and details on regular and extended displays',()=>{
  const ui=editorContext(root);
  ui.templateShortcutBars=ui.displayPreviewRgbAttribute=ui.setLampNavigation=()=>'';
  let buttons;
  ui.templateShortcutBars=(_p,_pg,options)=>{buttons=options;return '';};
  const page=ui.coverPreviewExample('example','Raambekleding');
  page.devices[0].name='Badkamer';
  for(const count of [3,5]){
   const preview=(overview,selected)=>ui.coverPagePreview({count},page,{sheet:0,selected},false,false,{kind:'cover',overview});
   assert.match(preview(),/>35%</);
   assert.equal(preview(),preview('percentage'));
   const labels=preview('status');
   assert.match(labels,/visual-overview-covers/);
   assert.match(labels,/>Badkamer</);
   const first=Object.values(buttons)[0];
   assert.equal(first[4],'lamp-overview');
   const button=ui.devicePageButtonFace(first[1],first[2],first[3],'#FFFFFF',first[4]);
   assert.ok(button.includes('color:'+first[3]+';'));
   page.buttonLabelPosition='top';
   preview('status');
   assert.equal(Object.values(buttons)[0][4],'lamp-stacked');
   delete page.buttonLabelPosition;
   for(const text of ['Half open','Dicht','Open'])assert.ok(labels.includes('>'+text+'<'),text);
   assert.doesNotMatch(labels,/>35%</);
   const device=page.devices[0];
   const detail=preview('status',device.id);
   assert.match(detail,/<strong>Half open<\/strong>/);
   assert.match(detail,/>Open<.*--position:35%.*>Dicht</);
   assert.doesNotMatch(detail,/>[0-9]+%</);
   assert.match(preview('percentage',device.id),/>35%<[\s\S]*>0%<.*>100%</);
   device.example[1]=.98;
   assert.match(preview('status',device.id),/<strong>Open<\/strong>/);
   assert.match(preview('percentage',device.id),/>2%</);
   device.example[1]=.65;
   const tilt=ui.coverPagePreview({count},page,{sheet:0,selected:page.devices[1].id,mode:'tilt'},false,false,{kind:'cover',overview:'status'});
   assert.match(tilt,/>30%</);
   assert.match(preview('percentage'),/>Open</);
  }
 });
 test(root+' renders heating room keys like lighting while retaining the configurable icon',()=>{
  const ui=editorContext(root);
  ui.catalog={devices:[]};
  ui.panelPresence=()=>({});
  ui.displayPreviewRgbAttribute=ui.setLampNavigation=()=>'';
  let first;
  ui.templateShortcutBars=(_p,_pg,options)=>{first=Object.values(options)[0];return '';};
  const page=ui.heatPreviewExample('example','Verwarming');
  page.devices[0].name='Woonkamer linkerzijde';
  for(const count of [3,5]){
   for(const position of [undefined,'top','bottom']){
    page.buttonLabelPosition=position;
    ui.heatPagePreview({count},page,{sheet:0},false,false,{kind:'heat',appearance:{icon:'sun'}});
    assert.equal(first.appearanceIcon,'icon');
    assert.equal(first[2],'sun');
    assert.equal(first[3],'#FFD84D');
    assert.equal(first[4],position?'lamp-stacked':'lamp-overview');
   }
  }
 });
 test(root+' uses stacked cards and confines the saved volume step to media',()=>{
  const context=editorContext(root);
  context.panel=()=>({count:2});
  for(const kind of ['heat','media','cover']){
   const html=context.deviceTemplateCards(kind,{volumeStep:7});
   assert.match(html,/Overzichtspagina[\s\S]*data-example-count[\s\S]*data-example-overview[\s\S]*Detailpagina[\s\S]*data-example-detail/);
   assert.doesNotMatch(html,/role="tab/);
   assert.equal(html.includes('name="media-default-volume-step"'),kind==='media');
   if(kind==='media')assert.match(html,/value="7"/);
  }
 });
 test(root+' matches both previews to the sample, sheet and module count',()=>{
  const context=editorContext(root);
  // Capture the input to each panel renderer without coupling the test to its markup.
  context.heatPagePreview=context.coverPagePreview=(p,demo,cursor)=>[p.count,cursor.sheet,cursor.selected];
  context.mediaTemplateOverview=(_name,p,_template,devices)=>[p.count,devices.length];
  context.mediaTemplateDetail=(p,_template,player)=>[p.count,player.name];
  for(const count of [1,2,3,4,5]){
   for(const kind of ['media','heat','cover']){
    const p={count},t={kind,id:'sample',name:'Demo'};
    const slots=context.DevicePages.layout(p).select.length;
    const {devices,selected,overview,detail}=context.deviceTemplateScreens(t,p,3);
    assert.equal(selected,devices[3]||devices[0]);
    assert.equal(overview[0],count);
    assert.equal(detail[0],count);
    if(kind==='media'){
     assert.equal(detail[1],selected.name);
     assert.equal(overview[1],Math.min(slots,4));
    }else{
     assert.equal(overview[1],Math.floor(devices.indexOf(selected)/slots));
     assert.equal(detail[1],overview[1]);
     assert.equal(detail[2],selected.id);
    }
    assert.ok(context.templateSampleFace(kind,selected).reading);
   }
  }
 });
}
