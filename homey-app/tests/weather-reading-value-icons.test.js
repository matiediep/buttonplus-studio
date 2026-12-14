'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const directory=path.resolve(__dirname,base),Icons=require(directory+'/settings/icon-library');
 const state=elements=>({version:1,screens:[{id:'s',name:'Reading',elements}],modules:[],panels:[{id:'p',name:'Panel',count:1,pages:[{id:'pg',name:'Reading',screen:'s',modules:[],enabled:true}]}]});
 const scale={stops:[{value:0,color:'#FF0000'},{value:10,color:'#00FF00'}]};
 test(base+' coloured value icons keep their palette independently of numeric colour scales',async()=>{
  const filename=directory+'/lib/native/CompileDesign.js',local=createRequire(filename),captured=[],buttonViews=[];
  const context={Buffer,module:{exports:{}},__dirname:path.dirname(filename),require:id=>id==='./encode-views'?{...local(id),encodeMain(page,view,...args){captured.push(view);return local(id).encodeMain(page,view,...args);},encodeButtons(...args){buttonViews.push(...args);return local(id).encodeButtons(...args);}}:local(id)};
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),context,{filename});
  const data=state([{type:'value',source:'station|uv',valueIcon:'weather-uv-index',color:'#FF00FF',colorScale:scale,width:40,x:0,y:0},{type:'value',source:'station|wind',valueIcon:'wind',color:'#FF00FF',colorScale:scale,width:40,x:50,y:0}]);
  data.modules=[{id:'m',name:'Wind',actions:['none','none'],measurements:[{source:'station|wind',valueIcon:'weather-wind-speed',colorScale:scale,unit:'Bft',decimals:0},null]}];data.panels[0].pages[0].modules=['m'];
  const hardware=firmware=>({info:{firmware,connectors:[{id:0,type:2},{id:1,type:1}]}});
  await assert.rejects(context.module.exports.compileDesign(data,'p',hardware('0.3.128')),/0\.3\.129/);
  await context.module.exports.compileDesign(data,'p',hardware('0.3.129'));
  const objects=captured.flatMap(v=>v.objects),coloured=objects.find(o=>o.type==='icon'&&o.icon==='weather-uv-index'),mono=objects.find(o=>o.type==='icon'&&o.icon==='wind');
  assert.equal(coloured.color,'#FFFFFF');assert.equal(coloured.colorScale,undefined);assert.equal(mono.color,'#FF00FF');assert(mono.colorScale);assert(objects.some(o=>o.type==='text'&&o.colorScale));assert(buttonViews.length>0);
 });
 test(base+' previews render coloured artwork and retain masks for monochrome value icons',()=>{
  const context={IconLibrary:Icons,document:{addEventListener(){}},esc:s=>String(s)};vm.createContext(context);vm.runInContext(fs.readFileSync(directory+'/settings/value-color-scale-ui.js','utf8'),context);
  assert.match(vm.runInContext("previewValueIcon('weather-wind-speed')",context),/preview-value-icon-color/);assert.match(vm.runInContext("previewValueIcon('weather-wind-speed')",context),/mask-image:none/);
  assert.match(vm.runInContext("previewValueIcon('wind')",context),/mask-image:url/);
 });
 test(base+' weather templates bind metric-specific coloured icons',()=>{
  const W=require(directory+'/settings/weather-templates'),caps=[['expected_today_image','string','zonnig'],['expected_today_max_temp','number',10],['expected_today_min_temp','number',2],['expected_today_precipitation','number',30],['expected_today_wind_force','number',3],['expected_today_uv_index','number',1],['humidity','number',80],['gr_sun','number',100],['expected_today_precipitation_amount','number',2]].map(([id,type,value])=>({id,type,value,getable:true}));
  const source=W.sources({devices:[{id:'weather',driverId:'open-meteo:forecast',capabilities:caps}]})[0],elements=W.elements(source,'today-full','relative',{langCode:'nl'});
  for(const [field,icon]of [['expected_today_precipitation','weather-rain-chance'],['expected_today_wind_force','weather-wind-speed'],['expected_today_uv_index','weather-uv-index'],['humidity','weather-humidity'],['expected_today_precipitation_amount','weather-rainfall']]){assert.equal(elements.find(e=>e.source==='weather|'+field).valueIcon,icon);assert(Icons.isMulticolor(icon));}
 });
}
