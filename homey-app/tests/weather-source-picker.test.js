'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 test(base+' weather source selection gates place settings and follows available Homey sources',()=>{
  const WeatherTemplates=require(path.join(__dirname,base,'settings/weather-templates'));
  const cap=(id,type,value)=>({id,type,value,getable:true});
  const caps=[cap('current_temp','number',6),cap('recap','string','regen'),cap('image','string','regen'),...['today','tomorrow','day_after_tomorrow','day4','day5'].flatMap(d=>[cap('expected_'+d+'_image','string','regen'),cap('expected_'+d+'_recap','string','regen'),cap('expected_'+d+'_min_temp','number',1),cap('expected_'+d+'_max_temp','number',7)])];
  const knmi={id:'homey-knmi',name:'Homey KNMI',driverId:'homey:app:nl.bochove.knmi:knmi',capabilities:caps};
  const meteo={id:'studio-open-meteo:1,2',name:'Saved town',driverId:'open-meteo:forecast',capabilities:caps};
  const dialog={innerHTML:''};let requests=0;
  const context=vm.createContext({catalog:{devices:[knmi,meteo]},WeatherTemplates,configuration:{dateTime:{langCode:'en'}},studioT:v=>v,studioError:v=>v,esc:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),elementHTML:()=>'',document:{addEventListener(){}},$:()=>dialog,api(){requests++;}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,base,'settings/weather-templates-ui.js'),'utf8'),context);
  const html=code=>{vm.runInContext(code+';weatherTemplateContent()',context);return dialog.innerHTML;};
  let view=html('');assert(view.includes('data-weather-provider'));assert(view.includes('value="open-meteo"'));assert(view.includes('value="homey-knmi"'));assert(!view.includes('data-weather-query'));assert(!view.includes('data-weather-source'));assert(!view.includes('data-action="insert-weather-template"'));
  view=html("weatherTemplateProvider='open-meteo'");assert(view.includes('data-weather-query'));assert(view.includes('data-weather-source'));assert(view.includes('Saved town'));assert(view.includes('data-action="insert-weather-template"'));
  view=html("weatherTemplateProvider='homey-knmi'");assert(!view.includes('data-weather-query'));assert(!view.includes('data-weather-source'));assert(view.includes('data-action="insert-weather-template"'));assert(view.includes('value="homey-knmi" selected'));
  const alarm={id:'studio-homey-buienalarm',name:'Homey location',driverId:'homey:app:com.cyclone-software.buienalarm:forecast',capabilities:[]};
  context.catalog={homey:true,devices:[alarm,knmi,meteo]};view=html('');assert(view.includes('Weerapps en weerstations op Homey'));assert(view.includes('Buienalarm · Homey location'));assert(view.includes('Internet · Open-Meteo'));
  view=html("weatherTemplateProvider='studio-homey-buienalarm'");assert(view.includes('data-action="insert-weather-template"'));assert(!view.includes('data-weather-query'));assert(!view.includes('data-weather-source'));assert(view.includes('Standaardweer van Homey — geen weerdata beschikbaar'));
  context.studioSourceController=id=>id.startsWith('ha-entity:')?'home-assistant':undefined;
  context.catalog.devices.push({...knmi,id:'ha-entity:weather.home',name:'HA station'});
  view=html('');
  assert.match(view,/Weerapps en weerstations op Homey[^]*Homey KNMI[^]*Via Home Assistant[^]*HA station/);
  context.catalog.homey=false;view=html('');assert(view.includes('Via Home Assistant'));assert(!view.includes('studio-homey-buienalarm'));assert(!view.includes('homey-knmi'));assert(!view.includes('Weerapps en weerstations op Homey'));
  context.catalog.homey=true;context.configuration.homeyConnection={connected:false};view=html('');assert(!view.includes('studio-homey-buienalarm'));delete context.configuration.homeyConnection;
  const station={id:'measurements',name:'Outdoor',class:'weatherstation',capabilities:[cap('measure_temperature','number',11)]};
  const daily={...knmi,id:'daily',name:'Only days',capabilities:caps.slice(3)};
  context.catalog={homey:true,devices:[knmi,station,daily,meteo]};
  view=html("weatherPageSelection={radar:false,currentOnly:true};weatherTemplateProvider='open-meteo'");
  assert(view.includes('Outdoor')&&view.includes('Homey KNMI')&&view.includes('Saved town')&&!view.includes('Only days'));
  view=html("weatherPageSelection={radar:false,forecastOnly:true}");
  assert(!view.includes('Outdoor')&&view.includes('Homey KNMI')&&view.includes('Saved town')&&view.includes('Only days'));
  html('weatherPageSelection=null');
  const gps={id:'studio-buienradar-gps:52,5',name:'GPS Utrecht',driverId:'buienradar-gps:forecast',capabilities:[]};
  const wms={id:'studio-knmi-wms:52,5',name:'KNMI Utrecht',driverId:'knmi-wms:forecast',capabilities:[]};
  const dwd={id:'studio-dwd-bright-sky:52.52,13.405',name:'Berlin',driverId:'dwd-bright-sky:forecast',capabilities:[]};
  const nordic={id:'studio-met-norway:59.91,10.75',name:'Oslo',driverId:'met-norway:forecast',capabilities:[]};
  context.catalog={devices:[knmi,meteo,gps,wms,dwd,nordic]};
  for(const [provider,place,other] of [['buienradar-gps',gps,wms],['knmi-wms',wms,gps],['dwd-bright-sky',dwd,nordic],['met-norway',nordic,dwd]]){
   view=html('weatherTemplateProvider='+JSON.stringify(provider));
   assert(view.includes(place.name)&&!view.includes(other.name));
   assert(view.includes('data-weather-query')&&!view.includes('data-weather-days'));
   assert(view.includes('data-value="rain-next-chart"'));
   assert.equal((view.match(/data-action="insert-weather-template"/g)||[]).length,WeatherTemplates.available({radar:true}).length);
  }
  html("weatherTemplateProvider='homey-knmi'");
  context.catalog={devices:[meteo]};view=html('');assert(!view.includes('homey-knmi'));assert(!view.includes('data-weather-query'),'disconnect clears unavailable Homey selection without auto-selecting Meteo');
  view=html("weatherTemplateProvider='open-meteo'");assert(view.includes('data-weather-query'));assert(view.includes('Rechtstreeks van internet'));assert(!view.includes('Weerapps en weerstations op Homey'));assert.equal(requests,0,'opening or changing the source does not search or select places');
 });
}
