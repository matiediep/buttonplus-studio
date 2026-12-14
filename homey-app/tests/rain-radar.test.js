'use strict';

const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
for(const base of ['..','../../standalone-studio/vendor/studio']){
 const dir=path.join(__dirname,base);
 const Radar=require(path.join(dir,'lib/RainRadar'));
 const Weather=require(path.join(dir,'lib/OpenMeteo'));
 const Templates=require(path.join(dir,'settings/weather-templates'));
 const reference=Date.parse('2026-11-24T23:00:00Z');
 const points=Array.from({length:25},(_,index)=>[reference+index*300000,index===2?6:0]);
 const xml='<Dimension name="reference_time" default="2026-11-24T23:00:00Z">';
 const wms=JSON.stringify([{units:'mm/hr',data:{'2026-11-24T23:00:00Z':Object.fromEntries(points.map(([at,rain])=>[new Date(at).toISOString(),String(rain)]))}}]);
 const place=provider=>Weather.location({provider,name:'Utrecht',latitude:52.09,longitude:5.12,timeZone:'Europe/Amsterdam'});

 test(base+' parses GPS midnight, keeps missing totals distinct, and formats WMS forecasts',()=>{
  const gps=Radar.gpsPoints('000|23:55\n109|00:00\n000|00:05',reference-300000);
  assert.equal(gps[1][0],reference);
  assert.equal(gps[1][1],1);
  assert.throws(()=>Radar.gpsPoints('999|00:00',reference),/Invalid/);
  assert.equal(Radar.knmiReference(xml),reference);
  assert.deepEqual(Radar.knmiPoints(wms,reference),points);
  const values=Radar.readings(points,reference,'Europe/Amsterdam');
  assert.equal(values.wet,'soon');
  assert.equal(values.minutes,10);
  assert.equal(values.sum_30,.5);
  assert.equal(values.band_0,6);
  assert.equal(Radar.readings(points.slice(0,3),reference,'Europe/Amsterdam').sum_30,null);
  assert.deepEqual(Radar.readings(points,reference+130*60000,'Europe/Amsterdam'),{});
 });

 test(base+' requests the Buienradar grid coordinates without changing Deventer’s source ID',async()=>{
  const deventer=Weather.location({provider:'buienradar-gps',name:'Deventer',latitude:52.255,longitude:6.1639,timeZone:'Europe/Amsterdam'});
  const radar=new Radar({now:()=>reference,request:async url=>{
   assert.equal(url.searchParams.get('lat'),'52.26');
   assert.equal(url.searchParams.get('lon'),'6.16');
   return '000|00:00\n109|00:05';
  }});
  await radar.refresh(deventer,true);
  assert.equal(radar.device(deventer).id,'studio-buienradar-gps:52.255,6.1639');
  assert.equal(radar.device(deventer).capabilities.find(cap=>cap.id==='next_rain').value,'00:05');
 });

 test(base+' reads one German radar cell and converts five-minute amounts to mm/h',async()=>{
  const berlin=Weather.location({provider:'dwd-bright-sky',name:'Berlin',latitude:52.52,longitude:13.405,country_code:'DE',timeZone:'Europe/Berlin'});
  const radar=new Radar({now:()=>reference,request:async (url,{headers})=>{
   assert.equal(url.hostname,'api.brightsky.dev');
   assert.equal(headers['Accept-Encoding'],'gzip');
   assert.equal(url.searchParams.get('distance'),'1');
   assert.equal(Date.parse(url.searchParams.get('last_date')),reference+120*60000);
   return JSON.stringify({radar:points.map(([at,rain])=>({timestamp:new Date(at).toISOString(),precipitation_5:[[rain?50:0]]}))});
  }});
  await radar.refresh(berlin,true);
  const caps=radar.device(berlin).capabilities;
  assert.equal(caps.find(cap=>cap.id==='band_0').value,6);
  assert.equal(caps.find(cap=>cap.id==='sum_30').value,.5);
  await assert.rejects(radar.refresh(place('dwd-bright-sky'),true),/Germany/);
 });

 test(base+' rejects incomplete and oversized compressed radar downloads and allows a later refresh',{timeout:4000},async t=>{
  const http=require('node:http'),https=require('node:https'),{gzipSync}=require('node:zlib');
  const berlin=Weather.location({provider:'dwd-bright-sky',name:'Berlin',latitude:52.52,longitude:13.405,country_code:'DE',timeZone:'Europe/Berlin'});
  const valid=gzipSync(JSON.stringify({radar:points.map(([at,rain])=>({
   timestamp:new Date(at).toISOString(),precipitation_5:[[rain?50:0]],
  }))}));
  let body=valid;
  const server=http.createServer((_request,response)=>{
   response.writeHead(200,{'Content-Encoding':'gzip'});response.end(body);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{
   server.closeAllConnections();
   return new Promise(resolve=>server.close(resolve));
  });
  t.mock.method(https,'get',(_url,options,callback)=>http.get(
   `http://127.0.0.1:${server.address().port}`,{...options,agent:false},callback));

  let now=reference;
  const radar=new Radar({now:()=>now});
  await radar.refresh(berlin,true);
  const lastGood=radar.cache.get(berlin.id).points;
  now+=5*60000;
  body=valid.subarray(0,-7);
  await assert.rejects(radar.refresh(berlin,true),{code:'Z_BUF_ERROR'});
  assert.equal(radar.pending.size,0);
  assert.equal(radar.cache.get(berlin.id).points,lastGood);
  now+=5*60000;
  body=gzipSync(Buffer.alloc(256*1024+1,97));
  await assert.rejects(radar.refresh(berlin,true),/response too large/);
  assert.equal(radar.pending.size,0);
  now+=5*60000;
  body=valid;
  await radar.refresh(berlin,true);
  assert.equal(radar.cache.get(berlin.id).at,now);
 });

 test(base+' MET Norway respects expiry and conditional requests and distinguishes missing radar',async()=>{
  let now=reference;
  const modified=new Date(now).toUTCString(),requests=[];
  const payload=coverage=>JSON.stringify({properties:{meta:{radar_coverage:coverage},timeseries:points.map(([at,rain])=>(
   {time:new Date(at).toISOString(),data:{instant:{details:{precipitation_rate:rain}}}}
  ))}});
  const oslo=Weather.location({provider:'met-norway',name:'Oslo',latitude:59.9139,longitude:10.7522,timeZone:'Europe/Oslo'});
  const aalborg=Weather.location({...oslo,name:'Aalborg',latitude:57.0488,longitude:9.9217,timeZone:'Europe/Copenhagen'});
  const radar=new Radar({now:()=>now,request:async (url,{headers})=>{
   assert.equal(url.hostname,'api.met.no');
   assert.match(headers['User-Agent'],/ButtonPlus-Studio/);
   requests.push(headers);
   if(url.searchParams.get('lat')==='57.0488')return {status:200,headers:{},text:payload('no coverage')};
   if(headers['If-Modified-Since'])return {status:304,headers:{}};
   return {status:200,headers:{expires:new Date(now+9*60000).toUTCString(),'last-modified':modified},text:payload('ok')};
  }});
  await radar.refresh(oslo,true);
  now+=6*60000;
  await radar.refresh(oslo,true);
  assert.equal(requests.length,1);
  now+=3*60000;
  await radar.refresh(oslo,true);
  assert.equal(requests[1]['If-Modified-Since'],modified);
  assert.equal(radar.device(oslo).capabilities.find(cap=>cap.id==='wet').value,'soon');
  await assert.rejects(radar.refresh(aalborg,true),/No radar coverage/);
  assert.equal(radar.device(aalborg).capabilities.find(cap=>cap.id==='wet').value,null);
 });

 test(base+' restricts Nordic and German place searches to their supported countries',async()=>{
  const queries=[];
  const city=(code,name)=>({name,country_code:code,latitude:50,longitude:10});
  const weather=new Weather({request:async url=>{
   queries.push(url);
   return {results:[city('DE','Flensburg'),city('US','Flensburg'),city('DK','Flensborg')]};
  }});
  assert.deepEqual((await weather.search('Flensburg','dwd-bright-sky')).map(p=>p.countryCode),['DE']);
  assert.equal(queries[0].searchParams.get('countryCode'),'DE');
  assert.deepEqual((await weather.search('Flensburg','met-norway')).map(p=>p.countryCode),['DK']);
  assert.deepEqual((await weather.search('Flensburg')).map(p=>p.countryCode),['DE','US','DK']);
 });

 test(base+' coalesces KNMI requests, caches series and pauses all locations on HTTP 429',async()=>{
  let now=reference, limited=false;
  const requests=[];
  const radar=new Radar({now:()=>now,pause:async ms=>{now+=ms;},request:async url=>{
   requests.push([url.searchParams.get('REQUEST'),now]);
   if(limited)throw Object.assign(new Error('quota'),{status:429,retryAfter:'1200'});
   return requests.at(-1)[0]==='GetCapabilities'?xml:wms;
  }});
  const first=place('knmi-wms'),second=Weather.location({...first,longitude:5.2});
  await Promise.all([radar.refresh(first,true),radar.refresh(first,true),radar.refresh(second,true)]);
  assert.deepEqual(requests.map(([request])=>request),['GetCapabilities','GetFeatureInfo','GetFeatureInfo']);
  assert(requests[1][1]-requests[0][1]>=1250);
  assert(requests[2][1]-requests[1][1]>=1250);
  await radar.refresh(first,true);
  assert.equal(requests.length,3);
  now+=11*60000;limited=true;
  await assert.rejects(radar.refresh(first,true),/quota/);
  await radar.refresh(second);
  assert.equal(requests.length,4);
  assert.equal(radar.device(first).capabilities.find(cap=>cap.id==='wet').value,'rain');
  now+=22*60000;
  assert.equal(radar.device(first).capabilities.find(cap=>cap.id==='wet').value,null);
 });

 test(base+' persists four distinct rain sources and compiles all five radar templates',async()=>{
  const {compileDesign}=require(path.join(dir,'lib/native/CompileDesign'));
  const {validateState}=require(path.join(dir,'lib/StudioCompiler'));
  let saved=[];
  const weather=new Weather({load:()=>saved,save:next=>{saved=next;},radar:{
   refresh:async()=>{},device:location=>new Radar({now:()=>reference}).device(location),
  }});
  for(const provider of Object.keys(Radar.providers)){
   const choice=await weather.select(place(provider));
   assert(Weather.isSource(choice.sourceId+'|wet'));
   const [source]=Templates.sources({devices:[choice.device]});
   assert.equal(Templates.available(source).length,5);
   for(const {id} of Templates.available(source)){
    const screen={id:'screen',name:'Rain',elements:[]};
    assert.equal(Templates.insert({kind:'screens',item:screen},source,id,'relative',{langCode:'nl'}),screen.elements.length-1);
    const state={version:1,screens:[screen],modules:[],panels:[
     {id:'p',name:'Panel',count:0,pages:[{id:'page',name:'Page',enabled:true,screen:'screen',modules:[]}]},
    ]};
    const compiled=await compileDesign(validateState(state),'p',{info:{firmware:'0.3.130',connectors:[{id:0,type:2}]}});
    assert(compiled.values.length&&compiled.values.every(entry=>entry.source.startsWith(choice.sourceId+'|')));
   }
  }
  assert.equal(new Set(Weather.locations(saved).map(p=>p.id)).size,4);
 });
}
