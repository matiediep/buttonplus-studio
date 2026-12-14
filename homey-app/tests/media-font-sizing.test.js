'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
for(const directory of ['..','../../standalone-studio/vendor/studio']){
 const root=path.resolve(__dirname,directory),{compileDesign}=require(root+'/lib/native/CompileDesign'),{encodeMain}=require(root+'/lib/native/encode-views');
 const element=media=>({type:'value',source:'weather|summary',x:0,y:0,width:43,fontPixels:20,fontFamily:'roboto',nativeMedia:media,iconColor:'#FFFFFF'});
 const mainRecord=wire=>{for(let i=1;i<wire.length;){const kind=wire[i],page=wire[i+1],size=wire.readUInt32LE(i+3);if(kind===2&&page===1)return wire.subarray(i+7,i+7+size);i+=7+size;}throw Error('Main record missing');};
 const compiled=async media=>{const state={version:1,screens:[{id:'s',name:'Weather',elements:[element(media)]}],modules:[],panels:[{id:'p',name:'Panel',count:0,pages:[{id:'q',name:'Page',screen:'s',modules:[],enabled:true}]}]};return compileDesign(state,'p',{info:{firmware:'0.3.123',connectors:[{id:0,type:2}]}});};
 const object=(id,fields)=>({id,type:'mediaMap',x:0,y:0,width:138,height:138,valueId:1,color:'#FFFFFF',...fields});
 test(`${directory}: weather icons fill the 138px box rather than the 20px font size`,async()=>{
  const media={options:[{value:'Cloudy',icon:'weather-overcast'}],fallback:{icon:'weather-clear-day'}};
  const result=await compiled(media);
  assert.deepEqual(mainRecord(result.wire),encodeMain(1,{background:'#000000',objects:[object(1,{...media,size:'auto'})]}));
  assert.equal(result.values.length,1);
 });
 test(`${directory}: mixed icon and text rules keep independent sizes and one binding`,async()=>{
  const media={options:[{value:'Cloudy',icon:'weather-overcast'},{value:'Dry',mode:'text',text:'Dry'}],fallback:{icon:'weather-clear-day'}};
  const result=await compiled(media);
  const icons={options:[media.options[0],{value:'Dry',hidden:true}],fallback:media.fallback};
  const text={options:[{value:'Cloudy',hidden:true},media.options[1]],fallback:{hidden:true}};
  assert.deepEqual(mainRecord(result.wire),encodeMain(1,{background:'#000000',objects:[object(1,{...icons,size:'auto'}),object(2,{...text,size:20,fontFamily:'roboto'})]}));
  assert.equal(result.values.length,1);
 });
}
