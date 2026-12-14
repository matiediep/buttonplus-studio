'use strict';
const fs=require('node:fs');
const path=require('node:path');
const project=path.resolve(__dirname,'../..');
const studio=path.join(project,'standalone-studio');
const settings=path.join(studio,'vendor/studio/settings');
const output=path.join(__dirname,'custom_components/buttonplus_studio/www');
const {version}=require('./custom_components/buttonplus_studio/manifest.json');
const requireStudio = require('node:module').createRequire(path.join(studio,'package.json'));
fs.rmSync(output,{recursive:true,force:true});
fs.cpSync(settings,output,{recursive:true});
const index=path.join(output,'index.html');
let html=fs.readFileSync(index,'utf8').replace("<title>Button+ Studio Desktop</title>","<title>Button+ Studio voor Home Assistant</title>");
html=html.replace("connect-src 'none'","connect-src 'self'").replace("script-src 'self'","script-src 'self' 'wasm-unsafe-eval'");
html=html.replace('</head>','<script src="home-assistant-starter.js"></script><script src="native-browser.js"></script><script src="native-compiler.js"></script></head>');
html=html.replace('</body>','<script src="ha-editor.js"></script><script src="native-editor.js"></script></body>');
html=html.replace(/((?:src|href)="[^"?#]+\.(?:js|css))(?:\?[^"]*)?"/g,`$1?ha=${version}"`);
fs.writeFileSync(index,html);
for(const file of ['sidebar.js','native-browser.js','native-editor.js']){
 fs.copyFileSync(path.join(__dirname,'frontend',file),path.join(output,file));
}
const sidebar=path.join(output,'sidebar.js');
fs.writeFileSync(sidebar,fs.readFileSync(sidebar,'utf8').replace('index.html',`index.html?ha=${version}`));
fs.copyFileSync(path.join(__dirname,'../buttonplus_studio/ha-editor.js'),path.join(output,'ha-editor.js'));
const layouts=path.join(output,'value-layouts-ui.js');
const layoutEditor=fs.readFileSync(layouts,'utf8');
const desktopSourceFilter='catalog.homey===false?[]:catalog.devices';
const desktopCatalogueLoader='if(catalog.homey===false)pickLayoutSource(button,openValueLayouts);\n  else await openWithEditorCatalogue';
if(!layoutEditor.includes(desktopSourceFilter)||!layoutEditor.includes(desktopCatalogueLoader))
 throw new Error('Update the Home Assistant value layout adapter for the shared editor.');
fs.writeFileSync(layouts,layoutEditor.replace(desktopSourceFilter,'catalog.devices')
 .replace(desktopCatalogueLoader,'await openWithEditorCatalogue'));
const seed=requireStudio('./src/runtime.cjs').seed();
seed.screens[0].elements=seed.screens[0].elements.filter(item=>!String(item.source).startsWith('mqtt|'));
seed.modules[0].actions=['none','none'];
fs.writeFileSync(path.join(output,'seed.json'),JSON.stringify(seed));
const desktopUi=path.join(output,'desktop-ui.js');
fs.writeFileSync(desktopUi,fs.readFileSync(desktopUi,'utf8').replace(
 String.raw`return html.replace(/<button role="tab" id="configuration-tab-icons"[\s\S]*?<\/button>/,'');`,'return html;'));
const base=path.join(studio,'vendor/studio/lib/native');
fs.copyFileSync(path.join(base,'catalog.json'),path.join(output,'../panel_icon_catalog.json'));
const {icons,extendedIcons}=require(path.join(base,'catalog.json'));
const iconLibrary=require(path.join(settings,'icon-library.js'));
const language=require(path.join(settings,'studio-language.js'));
const iconNames=Object.fromEntries([...icons,...extendedIcons]
 .filter(id=>Buffer.byteLength(id)<=32)
 .map(id=>[id,Object.fromEntries(language.languages
  .map(locale=>[locale,language.message(iconLibrary.get(id).name,locale)]))]));
fs.writeFileSync(path.join(output,'pin-icon-names.json'),JSON.stringify(iconNames));
const entry=`
import {compileDesign,compileSavedDesign} from ${JSON.stringify(path.join(base,'CompileDesign.js'))};
import {validateState} from ${JSON.stringify(path.join(base,'../StudioDesignModel.js'))};
import SystemValues from ${JSON.stringify(path.join(settings,'system-values.js'))};
import Schema from ${JSON.stringify(path.join(settings,'config-schema.js'))};
import Icons from ${JSON.stringify(path.join(settings,'icon-library.js'))};
globalThis.buttonPlusCompiler={compileDesign,compileSavedDesign,validateState,system:SystemValues,schema:Schema,setCustomIcons:Icons.setCustom};
`;
const resolver={
 name:'browser-compiler',
 setup(build){
  build.onResolve({filter:/^\.\/SvgRasterizer$/},()=>({path:path.join(__dirname,'frontend/rasterizer.cjs')}));
  build.onResolve({filter:/^node:crypto$/},()=>({path:'unused-hash',namespace:'browser-compiler'}));
  build.onResolve({filter:/^node:assert\/strict$/},()=>({path:'assert',namespace:'browser-compiler'}));
  build.onResolve({filter:/^node:net$/},()=>({path:'net',namespace:'browser-compiler'}));
  build.onResolve({filter:/^@resvg\/resvg-wasm$/},()=>({path:requireStudio.resolve('@resvg/resvg-wasm')}));
  build.onResolve({filter:/^(?:buffer|ieee754|base64-js)$/},args=>({path:requireStudio.resolve(args.path+'/')}));
  build.onLoad({filter:/.*/,namespace:'browser-compiler'},({path})=>({contents:({
   'unused-hash':"exports.createHash=()=>{throw new Error('Use Home Assistant to store icons.');};",
   assert:"module.exports=(condition,message)=>{if(!condition)throw new Error(message||'Invalid design');};",
   net:"exports.isIPv4=value=>typeof value==='string'&&/^([0-9]{1,3}\\.){3}[0-9]{1,3}$/.test(value)&&value.split('.').every(item=>String(Number(item))===item&&Number(item)<=255);",
  })[path]}));
 },
};
const wasm=requireStudio.resolve('@resvg/resvg-wasm/index_bg.wasm');
fs.copyFileSync(wasm,path.join(output,'rasterizer.wasm'));
requireStudio('esbuild').build({
 stdin:{contents:entry,resolveDir:studio,sourcefile:'native-compiler.js'},
 bundle:true,platform:'browser',outfile:path.join(output,'native-compiler.js'),
 define:{global:'globalThis'},
 inject:[path.join(__dirname,'frontend/buffer.mjs')],plugins:[resolver],
}).catch(()=>process.exitCode=1);
