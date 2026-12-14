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
 test(root+' shows consecutive overview and detail cards, keeping smart plugs overview-only',()=>{
  const {lampTemplateEditor}=editorContext(root);
  for(const item of [{},{deviceType:'room'}]){
   const html=lampTemplateEditor(item);
   assert.match(html,/Overzichtspagina[\s\S]*data-lamp-overview-preview[\s\S]*Detailpagina[\s\S]*data-lamp-preview/);
   assert.doesNotMatch(html,/role="tab|data-lamp-tab/);
   assert.match(html,/data-lamp-direct hidden/);
  }
  const socket=lampTemplateEditor({deviceType:'socket'});
  assert.match(socket,/Overzichtspagina/);
  assert.doesNotMatch(socket,/Detailpagina|lamp-start/);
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
