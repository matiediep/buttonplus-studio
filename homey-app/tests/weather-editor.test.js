'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const editions=['../settings','../../standalone-studio/vendor/studio/settings'];
if(process.env.TEST_STAGED_HA)editions.push('../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

// Exercise the form and the real catalogue lifecycle without writing a panel design.
for(const edition of editions)test(edition+' retains independent weather bindings across catalogue release',async()=>{
 const root=path.resolve(__dirname,edition);
 const WeatherTemplates=require(path.join(root,'weather-templates'));
 const caps=(...ids)=>ids.map(id=>({id,getable:true,type:id==='recap'?'string':'number'}));
 const devices=[
  {id:'knmi',name:'KNMI',driverId:'homey:app:nl.bochove.knmi:knmi',capabilities:caps('current_temp','recap','expected_today_max_temp','expected_tomorrow_max_temp')},
  {id:'station',name:'Station',capabilities:caps('measure_temperature','measure_wind_strength')}
 ];
 const catalog={devices,selectiveLive:true,complete:true,homey:true};
 const [forecast,localStation]=WeatherTemplates.sources(catalog).map(source=>WeatherTemplates.pageSource(source));
 const requests=[],dialog={showModal(){this.open=true;},close(){this.open=false;},addEventListener(){}};
 const context=vm.createContext({controllerConnections:{homey:{},'home-assistant':{}},catalog,WeatherTemplates,DevicePages:{overviewCharger(){}},state:{},editor:null,configuration:{},
  document:{addEventListener(){}},$:()=>dialog,Event,studioPoll(){},studioVisible:()=>true,previewSources:()=>[],
  studioT:String,esc:String,studioError:String,toast:assert.fail,studioSourceBadge:()=>'',studioEditingController:()=>'homey',
  studioSourceController:()=>undefined,panel:()=>({count:3}),
  api:async(method,url)=>{requests.push([method,url]);return {devices};}});
 const sync=fs.readFileSync(path.join(root,'controller-sync-ui.js'),'utf8');
 const start=sync.indexOf('function refreshEditorCatalogue(');
 vm.runInContext('let catalogueLoad;const catalogueReads=new WeakMap();'+
  sync.slice(start,sync.indexOf('\n}',sync.indexOf('async function openWithEditorCatalogue('))+2)+
  sync.slice(sync.indexOf('function releaseEditorCatalogue('),sync.indexOf('let controllerRefreshBusy')),context);
 for(const file of ['weather-templates-ui','device-pages-ui'])
  vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),context,{filename:file});
 context.weatherPagePreview=()=>'';
 const field=name=>({name,querySelectorAll:()=>[],value:name==='kind'?'weather':'',options:[],selectedOptions:[],parentElement:{},addEventListener(){}});
 const container={querySelector:field,querySelectorAll:()=>[],addEventListener(type,fn){this[type]=fn;}};
 const form={id:'compose-source-form',isConnected:true,elements:{namedItem:field},querySelector:()=>container,addEventListener(){},dispatchEvent(){}};
 const open=async key=>{
  const button={dataset:{weatherPageSource:key},isConnected:true,setAttribute(){},removeAttribute(){}};
  container.click({target:{closest:selector=>selector==='[data-weather-page-source]'?button:null}});
  await new Promise(setImmediate);
  assert.equal(dialog.open,true);
  return dialog.innerHTML;
 };
 const binding=context.bindWeatherTemplateEditor(form,{id:'copy',forecast,localStation,weatherPrimary:'local'},()=>({}));
 const radar={id:'studio-homey-buienalarm',name:'Homey-locatie',driverId:'homey:app:com.cyclone-software.buienalarm:forecast',capabilities:[]};
 const saved={id:'weather',forecast,localStation,radar,today:'weather-adaptive',forecastLayout:'weather-daily',weatherPrimary:'radar'};
 const fields=Object.fromEntries(['weather-today','weather-forecast','weather-primary'].map(name=>[name,field(name)]));
 const appearance={querySelector:()=>container,elements:{namedItem:name=>fields[name]}};
 const readMain=context.bindWeatherMain(appearance,saved,()=>({}));
 assert.equal(fields['weather-forecast'].value,'weather-daily');
 assert.equal(fields['weather-forecast'].disabled,false);
 const draft={...saved};
 for(const primary of ['local','today','radar']){
  fields['weather-primary'].value=primary;
  readMain(draft);
  assert.equal(WeatherTemplates.pageViews(draft)[0].id,primary);
  assert.equal(draft.localStation,localStation);
  assert.equal(draft.forecast,forecast);
  assert.equal(draft.radar,radar);
 }
 fields['weather-forecast'].value='';
 readMain(draft);
 assert.equal(draft.forecastLayout,undefined);
 const sources=context.bindWeatherTemplateEditor(form,saved,()=>({})).read();
 assert.equal(sources.weatherPrimary,'radar');
 assert.equal(sources.forecastLayout,'weather-daily');
 assert.equal(sources.localStation,localStation);
 context.bindWeatherTemplateEditor(form,{id:'copy',forecast,localStation,weatherPrimary:'local'},()=>({}));
 context.releaseEditorCatalogue();
 assert.equal(context.catalog.devices.length,0);
 const choices=await open('forecast');
 assert.match(choices,/value="knmi" selected/);
 assert.doesNotMatch(choices,/value="station"/);
 dialog.close();
 assert.match(await open('current'),/value="station" selected/);
 dialog.close();
 assert.equal(binding.read().forecast,forecast);
 assert.equal(binding.read().localStation,localStation);
 assert.equal(binding.read().weatherPrimary,'local');
 await open('forecast');
 dialog.onclick({target:{closest:()=>true}});
 assert.equal(dialog.open,false);
 assert.equal(binding.read().forecast.id,'knmi');
 assert.equal(binding.read().localStation,localStation);
 const confirmed=binding.read().forecast;
 context.catalog.devices=[];
 assert.doesNotMatch(await open('forecast'),/value="open-meteo" selected|data-use-weather-page-source/);
 assert.equal(binding.read().forecast,confirmed);
 dialog.close();
 const live=[];
 context.refreshControllerValues=async sources=>live.push([...sources]);
 context.capabilityFor=({source})=>source==='station|measure_temperature'?{value:0}:undefined;
 context.catalog.complete=false;
 const visible=['station|measure_temperature','station|measure_wind_strength','station|measure_wind_strength'];
 container.querySelector=selector=>selector==='details[open]'?{dataset:{screenSection:'current'}}:
  selector==='[data-weather-template-preview]'?{querySelectorAll:()=>visible.map(previewSource=>({dataset:{previewSource}}))}:field(selector);
 context.weatherPagePreview=(_p,_pg,_template,_compact,_interactive,view)=>{assert.equal(view,'local');return '';};
 context.bindWeatherTemplateEditor(form,{id:'existing',forecast,localStation},()=>({}));
 assert.deepEqual(live,[['station|measure_wind_strength']]);
 context.catalog.complete=true;
 context.weatherPagePreview=()=>'';
 const stationOnly=context.bindWeatherTemplateEditor(form,{id:'existing',localStation},()=>({}));
 assert.equal(stationOnly.read().forecast,null);
 assert.equal(stationOnly.read().localStation,localStation);
 assert.equal(stationOnly.problem(),null);
 assert.deepEqual(requests,[['GET','/studio/editor/catalogue']]);
});
