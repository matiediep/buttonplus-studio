/* Original Button+ Studio vectors; bundled offline under the app GPL-3.0 license. */
(function(root,factory){
 if(typeof module==='object'&&module.exports){
  module.exports=factory(require('./custom-icons'),
   ()=>require('./icon-catalogue')(require('./weather-icons'),require('./bundled-icons')));
 }else{
  root.IconLibrary=factory(root.CustomIcons,
   ()=>root.buildStudioIconCatalogue(root.WeatherIcons,root.BundledIcons));
 }
})(typeof globalThis!=='undefined'?globalThis:this,function(CustomIcons,buildCatalogue){
'use strict';

let catalogue;
const builtins=()=>catalogue??=buildCatalogue();

const categories=['Verlichting','Meubels','Kamers','Weer','Weer in kleur','Klimaat','Deuren en ramen',
  'Huis en beveiliging','Tuin en water','Media','Stroom','Netwerk','Scènes en routines','Navigatie','Auto’s','Volle kleur','Wit met accent',CustomIcons?.CATEGORY??'Eigen iconen'];
let custom=[];
const setCustom=icons=>{custom=icons.map(icon=>({...icon,category:'Eigen iconen'}));};
const withCustom=(icons,work)=>{
 const previous=custom;
 setCustom(icons);
 try{return work();}
 finally{custom=previous;}
};
function all(){
 const {items,bundledAliases}=builtins();
 return [...items,...custom.filter(icon=>!bundledAliases.has(icon.id))];
}
function get(id){
 const {items,bundledAliases,statusDot,templateIcons,audioGroupLink,audioGroupUnlink}=builtins();
 if(id===audioGroupLink.id)return audioGroupLink;
 if(id===audioGroupUnlink.id)return audioGroupUnlink;
 if(id===statusDot.id)return statusDot;
 return items.find(icon=>icon.id===id)||templateIcons.find(icon=>icon.id===id)
  ||bundledAliases.get(id)||custom.find(icon=>icon.id===id);
}
// Set the SVG width in pixels for Studio previews and rasterization.
// BAR TFT: 160x80, with space reserved for its top label. 48px fits the label area.
const BUTTON_SIZE=48, BUTTON_WIDTH=160, BUTTON_HEIGHT=80, BUTTON_LABEL_HEIGHT=20;
function displaySize(width=20){return Math.max(1,Math.min(320,Math.round((Number.isFinite(width)?width:20)*320/100)))}
function svg(id,color='#ffffff',size=BUTTON_SIZE) {
 const icon=get(id);
 if(!icon)throw new Error('Onbekend icoon.');
 if(!/^#[0-9a-f]{6}$/i.test(color))throw new Error('Ongeldige icoonkleur.');
 if(!Number.isInteger(size)||size<1||size>320)throw new Error('Ongeldige icoongrootte.');
 if(icon.svg) {
  const sized=icon.svg.replace('width="96" height="96"',`width="${size}" height="${size}"`);
  return CustomIcons?.isColored?.(icon.svg)?sized:sized.replace(/#ffffff/g,color);
 }
 if(icon.artwork) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" viewBox="0 0 48 48">${icon.artwork}</svg>`;
 }
 const fill=icon.solid?color:'none',stroke=icon.solid?'none':color;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" viewBox="0 0 24 24"><path d="${icon.path}" fill="${fill}" stroke="${stroke}" stroke-width="${icon.strokeWidth ?? 1.8}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function buttonIcon(module, side, on) {
 const offIcon = module?.icons?.[side];
 return on ? module?.iconsOn?.[side] ?? offIcon : offIcon;
}
function buttonIconColor(module, side, on) {
 const offColor = module?.iconColors?.[side] || '#ffffff';
 return on ? module?.iconColorsOn?.[side] || offColor : offColor;
}
const isMulticolor=id=>{const icon=get(id);return Boolean(icon?.artwork||CustomIcons?.isColored?.(icon?.svg));};
const dimmerButtonSize = (id, labeled) =>
  id === 'dimmer-down' || id === 'brightness-up' ? (labeled ? 57 : 76) : undefined;
return {get items(){return builtins().items;},categories,setCustom,withCustom,all,get,svg,isMulticolor,dimmerButtonSize,buttonIcon,buttonIconColor,displaySize,BUTTON_SIZE,BUTTON_WIDTH,BUTTON_HEIGHT,BUTTON_LABEL_HEIGHT};
});
