'use strict';
const {translate}=require('./StudioLanguage');
const Palette=require('../settings/color-palette');
function modules(homey,palette=Palette.defaults()) {
 const t=value=>translate(homey,value),color=id=>palette.some(c=>c.id===id)?id:palette[0].id;
 const base=(id,name,left,right,icons,templates)=>({id:'example-'+id,name:t(name),top:t(name),left:t(left),right:t(right),
  topLabels:[t(name),t(name)],actions:['none','none'],actionTemplates:templates||[null,null],
  icons,iconsOn:[...icons],iconColors:['#81909e','#81909e'],iconColorsOn:['#ffd35f','#ffd35f'],
  faceColors:[color('slate'),color('slate')],faceColorsOn:[color('soft-yellow'),color('soft-yellow')],facePulseColors:[color('warm-white'),color('warm-white')],
  textsOn:[t(left),t(right)],measurements:[null,null],
  ledColors:[0,1].map(()=>({on:color('soft-yellow'),off:null,pulse:false,pulseColor:color('warm-white')}))});
 const toggle={type:'toggle',capability:'onoff'};
 const lamp=base('lamp','Lamp','Lamp links','Lamp rechts',['bulb','bulb'],[{...toggle},{...toggle}]);
 lamp.textsOn=[t('Aan'),t('Aan')];
 lamp.iconsOn=['bulb-on','bulb-on'];
 const volume=base('volume','Volume','Zachter','Harder',['volume-down','volume-up'],[-5,5].map(value=>({type:'adjust',capability:'volume_set',value})));
 const gate=base('gate','Poort','Open','Dicht',['door-open','door-closed']);
 const shutter=base('shutter','Shutter','Open','Dicht',['shutter-fully-open','shutter-closed'],[100,0].map(value=>({type:'set',capability:'windowcoverings_set',value})));
 const dimmer=base('dimmer','Dimmer','Dimmen','Feller',['dimmer-down','brightness-up'],[-10,10].map(value=>({type:'adjust',capability:'dim',value})));
 for(const m of [volume,shutter,dimmer]){
  m.faceColors=[color('soft-blue'),color('soft-blue')];
  m.ledColors=m.ledColors.map(c=>({...c,on:color('soft-blue'),pulse:true}));
 }
 dimmer.faceColors=[color('bright-white'),color('bright-white')];
 return [lamp,volume,gate,shutter,dimmer];
}
module.exports={modules};
