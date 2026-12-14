'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync,execFileSync}=require('node:child_process');
const {weatherRecord}=require('../src/weather-panel.cjs');
const OpenMeteo=require('../vendor/studio/lib/OpenMeteo');
const RainRadar=require('../vendor/studio/lib/RainRadar');
const DesktopLiveValues=require('../src/features/live-values/DesktopLiveValues.cjs');

const place=OpenMeteo.location({name:'Test',latitude:52.3676,longitude:4.9041,timeZone:'Europe/Amsterdam'});
const radar=OpenMeteo.location({...place,provider:'buienradar-gps'});

// Exercise custom labels, chart bindings and duplicate fields with different formatting.
function fixture(){
 const fields=['timestamp','expected_today_image','expected_today_max_temp','range_chart_0','expected_today_wind_force','daypart_15_temp'];
 const rain=['wet','next_shower','chart_series','chart_max','chart_mid','chart_time_0','chart_time_120'];
 const rows=fields.concat(rain).map((field,i)=>({id:i+1,source:(i<fields.length?place:radar).id+'|'+field}));
 rows[0].item={valueFormat:'weather-day-0-relative'};
 rows[2].item={unit:'°C',rounding:'0'};
 rows[6].valueMedia={text:{choices:[['rain','Nu'],['soon','Straks'],['dry','Droog']]}};
 return rows;
}

test('only enabled local providers claim matching bindings and Desktop stops polling them',()=>{
 const rows=fixture();
 const external={id:99,source:'studio-knmi-wms:52.3676,4.9041|wet'};
 const record=weatherRecord([...rows,external],[place,radar],{langCode:'nl'});
 assert.deepEqual([...record.subarray(0,3)],[27,0,0]);
 assert.equal(record.readUInt32LE(3),record.length-7);
 assert.equal(record[8],2);
 assert(rows.every(row=>row.panelLocal==='weather'));
 assert.equal(external.panelLocal,undefined);
 assert.equal(weatherRecord([external],[place,radar],{}),null);
 assert.throws(()=>weatherRecord(fixture(),[{...place,timeZone:'Europe/Amsterdam?redirect=x'}],{}));
 const live=new DesktopLiveValues({data:{nativeApplied:{test:{values:rows}}},weather:{readSources:assert.fail}},{});
 live.refreshWeather('test');
 assert.equal(live.weatherUpdates.size,0);
});

test('ESP weather parser matches Studio forecasts and rain, rejects stale, truncated and out-of-order input',
 {skip:!process.env.IDF_PATH&&'Requires ESP-IDF cJSON sources'},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'panel-weather-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const json=path.join(process.env.IDF_PATH,'components/json/cJSON'),bin=path.join(dir,'check');
 execFileSync('cc',['-std=gnu11','-O2','-I'+json,path.resolve(__dirname,'../../native-v2/tests/panel-weather.c'),path.join(json,'cJSON.c'),'-lm','-o',bin]);
 const record=weatherRecord(fixture(),[place,radar],{langCode:'nl'});
 const year=new Date().getUTCFullYear(),date=year+'-12-14',now=Date.parse(date+'T11:00:00Z');
 const data={utc_offset_seconds:3600,current:{time:date+'T12:00',weather_code:3},daily:{
  time:[14,15,16,17,18].map(day=>year+'-12-'+day),weather_code:[63,3,2,1,0],
  temperature_2m_min:[-2,1,0,1,3],temperature_2m_max:[4.5,6,7,9,10],wind_speed_10m_max:[21]},
  hourly:{time:[date+'T15:00'],temperature_2m:[5.5]}};
 const lines=Array.from({length:25},(_,i)=>(i===2?'109':'000')+'|'+new Date(now+3600000+i*300000).toISOString().slice(11,16));
 const text=lines.join('\r\n');
 fs.writeFileSync(path.join(dir,'record'),record.subarray(7));
 fs.writeFileSync(path.join(dir,'forecast'),JSON.stringify(data));
 // Run the same firmware translation unit with locally generated provider fixtures.
 function run(input,at=now){
  fs.writeFileSync(path.join(dir,'rain'),input);
  return spawnSync(bin,['record','forecast','rain',String(at/1000)],{cwd:dir,encoding:'utf8'});
 }
 const result=run(text);assert.equal(result.status,0,result.stderr);
 const values=result.stdout.trim().split('\n').map(line=>line.split('=')[1]);
 const day=Object.fromEntries(OpenMeteo.capabilities(data,place,now).map(v=>[v.id,v.value]));
 const rain=RainRadar.readings(RainRadar.gpsPoints(text,now),now,radar.timeZone);
 assert.deepEqual(values,['Vandaag','regen','5 °C',day.range_chart_0,day.expected_today_wind_force.toFixed(1),'5.5',
  'Straks','10 min · 12:10',rain.chart_series,'1.0','0.5','12:00','14:00']);
 assert.equal(run(text,now+3600000).status,2);
 assert.equal(run(text.replace('12:10','12:11')).status,2);
 assert.equal(run(text.replace('109','999')).status,2);
});
