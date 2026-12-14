'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const root of ['..','../../standalone-studio/vendor/studio']){
 const dir=path.resolve(__dirname,root),W=require(dir+'/settings/weather-templates'),D=require(dir+'/settings/display-model');
 test(root+' rain status fits its own text box in all supported languages and live states',()=>{
  const source={id:'rain',provider:'Buienradar GPS',radar:true};
  const script=fs.readFileSync(dir+'/settings/studio.js','utf8');
  const functions=['previewMediaChoice','previewMediaFontSize','autoValueFontSize'].map(name=>{
   const start=script.indexOf('function '+name+'('),end=script.indexOf('\n}\n',start)+2;
   assert(start>=0&&end>start);return script.slice(start,end);
  }).join('\n');
  const context={DisplayModel:D,WeatherTemplates:W,document:{createElement:()=>null},valueFontContext:null};vm.createContext(context);vm.runInContext(functions,context);
  for(const langCode of ['nl','en','fr']){
   const elements=W.elements(source,'rain-next','relative',{langCode}),status=elements[0];
   const box=D.elementSize(status);assert.equal(box.height,44);assert(box.width>290);
   assert(status.y*2.4+box.height<elements[1].y*2.4,'status must not overlap onset captions');
   for(const value of ['dry','rain','soon',null]){
    const cap={value};const choice=context.previewMediaChoice(status.nativeMedia,cap);
    const pixels=context.previewMediaFontSize(status.nativeMedia,cap,status);
    assert(pixels>0&&pixels<=box.height*1.6);
    // The no-canvas fallback uses a conservative 0.61em glyph width.
    assert([...choice.text].length*0.61*pixels*D.fontFamily(status).em<=box.width);
   }
  }
  const icon={type:'value',width:30,fontBoxHeight:44,nativeMedia:{options:[],fallback:{icon:'rain'}}};
  assert.equal(D.elementSize(icon).height,96,'icon rules retain square sizing');
 });
}
