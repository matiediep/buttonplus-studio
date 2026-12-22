(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(()=>require('./custom-icon-font'));
 else root.CustomIcons=factory(()=>root.StudioIconFont);
})(typeof globalThis!=='undefined'?globalThis:this,function(getFont){
 'use strict';
 const CATEGORY='Eigen iconen',LEGACY_MAX_BYTES=4*1024,MAX_BYTES=16*1024,MAX_LIBRARY_BYTES=512*1024,
  MAX_LIBRARY=64,MAX_PANEL=16,FIRST_SLOT=224,MIN_BUILD=111,LARGE_ICON_BUILD=112,COLOR_BUILD=125;
 const SIZE_ERROR='Gebruik een SVG-bestand van maximaal 16 KiB.';
 const FORMAT_ERROR='De SVG bevat een ongeldige of niet-ondersteunde instelling. Exporteer het icoon opnieuw als statische SVG Tiny 1.2.';
 const XML_ERROR='De SVG-opmaak is ongeldig. Controleer of de tags en aanhalingstekens correct zijn afgesloten.';
 const animationTags=new Set(['animate','animateColor','animateMotion','animateTransform','animation','discard','mpath','set']);
 const TEXT_ERROR='SVG-tekst gebruikt Inter SemiBold. Zet andere lettertypen of niet-ondersteunde tekst naar vectorpaden om.';
 const idPattern=/^custom-[a-f0-9]{64}$/;
 const header='<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" width="96" height="96" viewBox="';
 const number='[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?',numeric=new RegExp('^'+number+'$');
 const fields={g:[],path:['d'],rect:['x','y','width','height','rx','ry'],circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry'],line:['x1','y1','x2','y2'],polyline:['points'],polygon:['points']};
 const titleParents=new Set(['svg','text','tspan',...Object.keys(fields)]);
 const paint=['fill','stroke','fill-opacity','stroke-opacity','opacity','stroke-width','stroke-linecap','stroke-linejoin','stroke-miterlimit','fill-rule'];
 const fontKeys=['font-family','font-size','font-weight','font-style','text-anchor'];
 const dimensions=new Set(['r','rx','ry','width','height','stroke-width','stroke-miterlimit']);
 const bytes=s=>new TextEncoder().encode(s).length,fail=(message=FORMAT_ERROR)=>{throw new Error(message);};
 const textFail=()=>{throw new Error(TEXT_ERROR);};
 const colorNames={"red":"#ff0000","green":"#008000","blue":"#0000ff","yellow":"#ffff00","cyan":"#00ffff","magenta":"#ff00ff","black":"#000000","grey":"#808080","gray":"#808080","white":"#ffffff","aliceblue":"#f0f8ff","antiquewhite":"#faebd7","aqua":"#00ffff","aquamarine":"#7fffd4","azure":"#f0ffff","beige":"#f5f5dc","bisque":"#ffe4c4","blanchedalmond":"#ffebcd","blueviolet":"#8a2be2","brown":"#a52a2a","burlywood":"#deb887","cadetblue":"#5f9ea0","chartreuse":"#7fff00","chocolate":"#d2691e","coral":"#ff7f50","cornflowerblue":"#6495ed","cornsilk":"#fff8dc","crimson":"#dc143c","darkblue":"#00008b","darkcyan":"#008b8b","darkgoldenrod":"#b8860b","darkgray":"#a9a9a9","darkgreen":"#006400","darkgrey":"#a9a9a9","darkkhaki":"#bdb76b","darkmagenta":"#8b008b","darkolivegreen":"#556b2f","darkorange":"#ff8c00","darkorchid":"#9932cc","darkred":"#8b0000","darksalmon":"#e9967a","darkseagreen":"#8fbc8f","darkslateblue":"#483d8b","darkslategray":"#2f4f4f","darkslategrey":"#2f4f4f","darkturquoise":"#00ced1","darkviolet":"#9400d3","deeppink":"#ff1493","deepskyblue":"#00bfff","dimgray":"#696969","dimgrey":"#696969","dodgerblue":"#1e90ff","firebrick":"#b22222","floralwhite":"#fffaf0","forestgreen":"#228b22","fuchsia":"#ff00ff","gainsboro":"#dcdcdc","ghostwhite":"#f8f8ff","gold":"#ffd700","goldenrod":"#daa520","greenyellow":"#adff2f","honeydew":"#f0fff0","hotpink":"#ff69b4","indianred":"#cd5c5c","indigo":"#4b0082","ivory":"#fffff0","khaki":"#f0e68c","lavender":"#e6e6fa","lavenderblush":"#fff0f5","lawngreen":"#7cfc00","lemonchiffon":"#fffacd","lightblue":"#add8e6","lightcoral":"#f08080","lightcyan":"#e0ffff","lightgoldenrodyellow":"#fafad2","lightgray":"#d3d3d3","lightgreen":"#90ee90","lightgrey":"#d3d3d3","lightpink":"#ffb6c1","lightsalmon":"#ffa07a","lightseagreen":"#20b2aa","lightskyblue":"#87cefa","lightslategray":"#778899","lightslategrey":"#778899","lightsteelblue":"#b0c4de","lightyellow":"#ffffe0","lime":"#00ff00","limegreen":"#32cd32","linen":"#faf0e6","maroon":"#800000","mediumaquamarine":"#66cdaa","mediumblue":"#0000cd","mediumorchid":"#ba55d3","mediumpurple":"#9370db","mediumseagreen":"#3cb371","mediumslateblue":"#7b68ee","mediumspringgreen":"#00fa9a","mediumturquoise":"#48d1cc","mediumvioletred":"#c71585","midnightblue":"#191970","mintcream":"#f5fffa","mistyrose":"#ffe4e1","moccasin":"#ffe4b5","navajowhite":"#ffdead","navy":"#000080","oldlace":"#fdf5e6","olive":"#808000","olivedrab":"#6b8e23","orange":"#ffa500","orangered":"#ff4500","orchid":"#da70d6","palegoldenrod":"#eee8aa","palegreen":"#98fb98","paleturquoise":"#afeeee","palevioletred":"#db7093","papayawhip":"#ffefd5","peachpuff":"#ffdab9","peru":"#cd853f","pink":"#ffc0cb","plum":"#dda0dd","powderblue":"#b0e0e6","purple":"#800080","rosybrown":"#bc8f8f","royalblue":"#4169e1","saddlebrown":"#8b4513","salmon":"#fa8072","sandybrown":"#f4a460","seagreen":"#2e8b57","seashell":"#fff5ee","sienna":"#a0522d","silver":"#c0c0c0","skyblue":"#87ceeb","slateblue":"#6a5acd","slategray":"#708090","slategrey":"#708090","snow":"#fffafa","springgreen":"#00ff7f","steelblue":"#4682b4","tan":"#d2b48c","teal":"#008080","thistle":"#d8bfd8","tomato":"#ff6347","turquoise":"#40e0d0","violet":"#ee82ee","wheat":"#f5deb3","whitesmoke":"#f5f5f5","yellowgreen":"#9acd32"};
 const isColored=svg=>typeof svg==='string'&&/^<svg[^>]* data-studio-color="1"(?: |$|>)/.test(svg);
 function scalar(value,percent=false){
  const v=percent&&value.endsWith('%')?value.slice(0,-1):value;
  if(!numeric.test(v)||!Number.isFinite(+v)||Math.abs(+v)>10000)fail();
  return String(+v)+(percent&&value.endsWith('%')?'%':'');
 }
 function numbers(value){
  if(/(?:^|,)\s*,|,\s*$/.test(value))fail();
  return value.trim().split(/[\s,]+/).map(v=>+scalar(v));
 }
 function pathData(value){
  const pathFail=()=>fail('Een SVG-pad is ongeldig, te lang of bevat niet-ondersteunde opdrachten. Zet het om naar eenvoudige vectorpaden.');
  if(/(?:^|[MLHVCSQTZ,])\s*,|,\s*(?:[MLHVCSQTZ]|$)/i.test(value))pathFail();
  const tokens=value.match(new RegExp('[MLHVCSQTZmlhvcsqtz]|'+number,'g'))||[];
  if(tokens.length>2000||value.replace(new RegExp('[MLHVCSQTZmlhvcsqtz]|'+number+'|[ ,\\t\\r\\n]','g'),'')||!/^[Mm]$/.test(tokens[0]||''))pathFail();
  const count={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,Z:0};
  for(let i=0;i<tokens.length;){const command=tokens[i++].toUpperCase(),step=count[command],start=i;
   if(step===undefined)pathFail();while(i<tokens.length&&numeric.test(tokens[i]))i++;
   if(step?i===start||(i-start)%step:i!==start)pathFail();for(let j=start;j<i;j++)scalar(tokens[j]);
  }
  return tokens.join(' ');
 }
 function attributes(source){
  const out=Object.create(null);
  while(source.trim()){
   const p=/^\s+([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/.exec(source);
   if(!p||Object.hasOwn(out,p[1]))fail(XML_ERROR);out[p[1]]=p[2]??p[3];source=source.slice(p[0].length);
  }
  if(out.style!==undefined){
   for(const part of out.style.split(';').filter(s=>s.trim())){
    const match=/^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(part);
    if(!match||![...paint,...fontKeys,'stop-color','stop-opacity'].includes(match[1])||Object.hasOwn(out,match[1]))fail();
    out[match[1]]=match[2];
   }
   delete out.style;
  }
  return out;
 }
 function color(value){
  value=value.toLowerCase();
  if(value==='currentcolor')return '#ffffff';
  if(/^#[a-f0-9]{6}$/.test(value))return value;
  if(/^#[a-f0-9]{3}$/.test(value))return '#'+[...value.slice(1)].map(c=>c+c).join('');
  if(Object.hasOwn(colorNames,value))return colorNames[value];
  const rgb=/^rgb\(\s*([^()]*)\s*\)$/.exec(value);
  if(rgb){const parts=rgb[1].split(/\s*,\s*/);if(parts.length!==3||parts.some(v=>v.endsWith('%')!==parts[0].endsWith('%')))fail();
   const values=parts.map(v=>{const n=parseFloat(scalar(v,true));if(n<0||n>(v.endsWith('%')?100:255))fail();return Math.round(v.endsWith('%')?n*255/100:n);});
   return '#'+values.map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  fail();
 }
 const attrText=attrs=>Object.entries(attrs).sort().map(([k,v])=>' '+k+'="'+v+'"').join('');
 function transform(value){
  const counts={matrix:[6],translate:[1,2],scale:[1,2],rotate:[1,3],skewX:[1],skewY:[1]},parts=[];
  while(value.trim()){
   const p=/^\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)\s*,?/.exec(value);
   if(!p||parts.length===4)fail();const args=numbers(p[2]);if(!counts[p[1]].includes(args.length)||args.some(n=>Math.abs(n)>1000))fail();
   parts.push(p[1]+'('+args.join(' ')+')');value=value.slice(p[0].length);
  }
  if(!parts.length)fail();return parts.join(' ');
 }
 function tree(source){
  const tokens=source.match(/<[^<>]*>|[^<]+/g)||[];
  if(tokens.join('')!==source)fail(XML_ERROR);
  if(tokens.length>900)fail('De SVG is te complex. Vereenvoudig het icoon en probeer opnieuw.');
  const root={children:[]},stack=[root];let nodes=0;
  for(const token of tokens){
   if(token[0]!=='<'){
    if(token.trim()||['text','tspan'].includes(stack.at(-1).tag))stack.at(-1).children.push(token);
    continue;
   }
   const close=/^<\/([a-zA-Z]+)\s*>$/.exec(token);
   if(close){if(stack.length===1||stack.pop().tag!==close[1])fail(XML_ERROR);continue;}
   const open=/^<([a-zA-Z]+)(\s[^<>]*?)?\s*(\/?)>$/.exec(token);
   if(!open)fail(XML_ERROR);
   if(++nodes>290||stack.length>12)fail('De SVG is te complex. Vereenvoudig het icoon en probeer opnieuw.');
   const node={tag:open[1],attrs:attributes(open[2]||''),children:[]};stack.at(-1).children.push(node);
   if(!open[3])stack.push(node);
  }
  if(stack.length!==1||root.children.length!==1||root.children[0].tag!=='svg')fail(XML_ERROR);return root.children[0];
 }
 function inspectElements(node, parent, details){
  if(animationTags.has(node.tag))fail('Dit SVG-bestand bevat animatie. Verwijder de animatie en probeer opnieuw.');
  if(node.tag==='script'||Object.keys(node.attrs).some(key=>/^on[a-z]/i.test(key)))
   fail('Dit SVG-bestand bevat een script of gebeurtenisactie. Verwijder die en probeer opnieuw.');
  for(const [key,value] of Object.entries(node.attrs)){
   if((key==='href'||key==='xlink:href')&&!value.startsWith('#')||
      /url\(\s*(?!#)[^\s)]/i.test(value))
    fail('Dit SVG-bestand verwijst naar een externe bron. Gebruik een zelfstandig icoon zonder externe verwijzingen.');
  }
  if(node.tag==='title'){
   if(!titleParents.has(parent)||node.children.some(child=>typeof child!=='string'))
    fail('Een SVG-titel mag alleen tekst bevatten en moet bij het icoon of een SVG-vorm staan.');
   details.titleRemoved=true;
   return false;
  }
  node.children=node.children.filter(child=>typeof child==='string'||inspectElements(child,node.tag,details));
  return true;
 }
 function validate(svg,details={}){
  if(typeof svg!=='string')fail(XML_ERROR);
  if(bytes(svg)>MAX_BYTES)throw new Error(SIZE_ERROR);
  const source=svg.replace(/<!--(?:(?!--)[\s\S])*-->/g,'').trim().replace(/^<\?xml\s+version=(?:"1\.0"|'1\.0')(?:\s+encoding=(?:"UTF-8"|'UTF-8'))?\s*\?>\s*/i,'');
  if(/<!|<\?/.test(source))fail('XML-declaraties buiten de kop en speciale XML-constructies worden niet ondersteund.');
  const root=tree(source),{xmlns,version,baseProfile,viewBox,...rootStyle}=root.attrs;
  if(xmlns!=='http://www.w3.org/2000/svg'||version!=='1.2'||baseProfile!=='tiny')
   fail('Het bestand is niet als SVG Tiny 1.2 aangeduid. Exporteer het icoon als SVG Tiny 1.2.');
  const viewBoxError='De SVG mist een geldige viewBox. Exporteer het icoon met een geldig tekengebied.';
  if(!viewBox)fail(viewBoxError);
  let box;
  try{box=numbers(viewBox);}catch{fail(viewBoxError);}
  if(box.length!==4||box[2]<1||box[3]<1)fail(viewBoxError);
  inspectElements(root,null,details);
  const gradients=new Map(),references=new Set();let colored=false,shapes=0,chars=0;
  function paintValue(k,v){
   if(k==='fill'||k==='stroke'){
    if(v==='none')return v;
    const ref=/^url\(#([A-Za-z_][\w.-]{0,63})\)$/.exec(v);
    if(ref){references.add(ref[1]);colored=true;return v;}
    const c=color(v);if(c!=='#ffffff')colored=true;return c;
   }
   if(k==='stroke-linecap'&&/^(butt|round|square)$/.test(v)||k==='stroke-linejoin'&&/^(miter|round|bevel)$/.test(v)||k==='fill-rule'&&/^(nonzero|evenodd)$/.test(v))return v;
   if(['stroke-width','stroke-miterlimit','fill-opacity','stroke-opacity','opacity'].includes(k)){
    const n=+scalar(v);if(n<0||n>(k==='stroke-width'||k==='stroke-miterlimit'?10000:1))fail();return String(n);
   }
   fail();
  }
  function fontStyle(attrs,inherited){
   const font={...inherited};for(const k of fontKeys)if(attrs[k]!==undefined)font[k]=attrs[k];
   if(font['font-family']!==undefined&&!/^((?:Inter|Roboto)(?: SemiBold)?|sans-serif)$/.test(font['font-family'])||font['font-weight']!==undefined&&!/^(normal|600)$/.test(font['font-weight'])||font['font-style']!==undefined&&font['font-style']!=='normal')textFail();
   if(font['font-size']!==undefined){const value=font['font-size'].replace(/px$/,'');if(!numeric.test(value)||+value<=0||+value>320)textFail();font['font-size']=String(+value);}
   if(font['text-anchor']!==undefined&&!/^(start|middle|end)$/.test(font['text-anchor']))textFail();return font;
  }
  function presentation(attrs){const out={};for(const [k,v]of Object.entries(attrs))if(paint.includes(k))out[k]=paintValue(k,v);else if(k==='transform')out[k]=transform(v);return out;}
  function textContent(value){
   return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(all,key)=>{
    if(key[0]!=='#')return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[key]??textFail();
    const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));if(!Number.isInteger(n)||n<32||n>0x10ffff||n>=0xd800&&n<=0xdfff)textFail();return String.fromCodePoint(n);
   });
  }
  function renderText(node,inherited){
   const font=getFont();if(!font)textFail();let cursor=0,y=0;const runs=[];
   function collect(n,parentFont,parentPaint){
    if(!['text','tspan'].includes(n.tag))textFail();
    const style=fontStyle(n.attrs,parentFont),paintAttrs={...parentPaint,...presentation(n.attrs)};
    if(n.attrs.transform!==undefined&&n.tag==='tspan')textFail();delete paintAttrs.transform;
    for(const k of Object.keys(n.attrs))if(![...fontKeys,...paint,'transform','x','y','dx','dy'].includes(k))textFail();
    if(n.attrs.x!==undefined)cursor=+scalar(n.attrs.x);if(n.attrs.y!==undefined)y=+scalar(n.attrs.y);
    if(n.attrs.dx!==undefined)cursor+=+scalar(n.attrs.dx);if(n.attrs.dy!==undefined)y+=+scalar(n.attrs.dy);
    for(const child of n.children){if(typeof child!=='string'){collect(child,style,paintAttrs);continue;}
     if(/&(?!#x[\da-f]+;|#\d+;|amp;|lt;|gt;|quot;|apos;)/i.test(child))textFail();
     const text=textContent(child).replace(/[\t\r\n ]+/g,' '),scale=Number(style['font-size']||16)/font.units;
     for(const character of text){if(++chars>128)textFail();const glyph=font.glyphs[character];if(!glyph)textFail();
      if(glyph[1])runs.push({x:cursor,y,scale,d:glyph[1],paint:paintAttrs});cursor+=glyph[0]*scale;
     }
    }
   }
   collect(node,inherited,{});const x=Number(node.attrs.x||0),anchor=node.attrs['text-anchor']||inherited['text-anchor']||'start',shift=(cursor-x)*(anchor==='middle'?0.5:anchor==='end'?1:0);
   const outer=node.attrs.transform?{transform:transform(node.attrs.transform)}:{};
   return '<g'+attrText(outer)+'>'+runs.map(r=>'<path'+attrText({...r.paint,d:pathData(r.d),transform:transform(`translate(${+(r.x-shift).toFixed(4)} ${r.y}) scale(${+r.scale.toFixed(7)})`)})+'/>').join('')+'</g>';
  }
  function gradient(node){
   const {tag,attrs,children}=node,coords=tag==='linearGradient'?['x1','y1','x2','y2']:['cx','cy','r','fx','fy'];
   if(!/^[A-Za-z_][\w.-]{0,63}$/.test(attrs.id||'')||gradients.has(attrs.id)||gradients.size>=16)fail();
   const out={};for(const [k,v]of Object.entries(attrs)){
    if(k==='id')out[k]=v;
    else if(coords.includes(k)){out[k]=scalar(v,true);if(k==='r'&&parseFloat(v)<0)fail();}
    else if(k==='gradientTransform')out[k]=transform(v);
    else if(k==='gradientUnits'&&/^(objectBoundingBox|userSpaceOnUse)$/.test(v)||k==='spreadMethod'&&/^(pad|reflect|repeat)$/.test(v))out[k]=v;
    else fail();
   }
   if(!children.length||children.length>32)fail();let last=-1;
   const stops=children.map(n=>{
    if(typeof n==='string'||n.tag!=='stop'||n.children.length)fail();const stop={};
    for(const[k,v]of Object.entries(n.attrs)){
     if(k==='offset'){const value=parseFloat(scalar(v,true))/(v.endsWith('%')?100:1);if(value<0||value>1||value<last)fail();last=value;stop[k]=String(value);}
     else if(k==='stop-color')stop[k]=color(v);
     else if(k==='stop-opacity'){const value=+scalar(v);if(value<0||value>1)fail();stop[k]=String(value);}
     else fail();
    }
    if(stop.offset===undefined)fail();stop['stop-color']??='#000000';return '<stop'+attrText(stop)+'/>';
   }).join('');
   gradients.set(attrs.id,true);colored=true;return '<'+tag+attrText(out)+'>'+stops+'</'+tag+'>';
  }
  function render(node,depth,font){
   if(typeof node==='string'||depth>9||node.tag==='g'&&depth>8)fail();const {tag,attrs,children}=node;
   if(tag==='defs'){
    if(Object.keys(attrs).length||depth!==1)fail();return '<defs>'+children.map(n=>{if(!['linearGradient','radialGradient'].includes(n.tag))fail();return gradient(n);}).join('')+'</defs>';
   }
   if(tag==='text')return renderText(node,font);
   if(!Object.hasOwn(fields,tag))fail(`Het SVG-element <${tag}> wordt niet ondersteund. Verwijder het of zet het om naar vectorpaden.`);
   const nextFont=fontStyle(attrs,font),out=presentation(attrs);
   for(const [k,v]of Object.entries(attrs)){
    if(paint.includes(k)||k==='transform'||fontKeys.includes(k))continue;
    if(!fields[tag].includes(k))fail(`Het SVG-kenmerk ${k} wordt niet ondersteund. Verwijder het en probeer opnieuw.`);
    if(k==='d')out[k]=pathData(v);
    else if(k==='points'){const points=numbers(v);if(points.length<4||points.length>256||points.length%2)fail();out[k]=points.join(' ');}
    else{out[k]=scalar(v);if(dimensions.has(k)&&+v<0)fail();}
   }
   if(tag==='g')return '<g'+attrText(out)+'>'+children.map(n=>render(n,depth+1,nextFont)).join('')+'</g>';
   if(children.length||++shapes>128)fail();
   const essential={path:['d'],rect:['width','height'],circle:['r'],ellipse:['rx','ry'],polygon:['points'],polyline:['points']}[tag]||[];
   if(essential.some(k=>out[k]===undefined))fail();return '<'+tag+attrText(out)+'/>';
  }
  const start={},font=fontStyle(rootStyle,{});
  for(const[k,v]of Object.entries(rootStyle)){
   if(k==='width'||k==='height'){if(!/^([0-9]+(?:\.[0-9]+)?)(px)?$/.test(v)||parseFloat(v)<=0)fail();}
   else if(k==='data-studio-color'){if(v!=='1')fail();colored=true;}
   else if(fontKeys.includes(k))continue;
   else if(paint.includes(k))start[k]=paintValue(k,v);
   else fail();
  }
  if(start.fill===undefined)start.fill=paintValue('fill','#000000');
  const body=root.children.map(n=>render(n,1,font)).join('');
  for(const ref of references)if(!gradients.has(ref))fail(`Het SVG-verloop #${ref} ontbreekt. Voeg de definitie toe of kies een vaste kleur.`);
  const hasText=/<(?:text|tspan)(?:\s|>)/.test(source);
  if(!shapes&&!hasText)fail('De SVG bevat geen tekenbare vormen of tekst.');if(colored)start['data-studio-color']='1';
  const clean=header+box.join(' ')+'"'+attrText(start)+'>'+body+'</svg>';
  if(bytes(clean)>MAX_BYTES)throw new Error(SIZE_ERROR);
  // Validate generated glyph geometry with exactly the same limits as imported paths.
  return hasText?validate(clean):clean;
 }
 return {CATEGORY,LEGACY_MAX_BYTES,MAX_BYTES,MAX_LIBRARY_BYTES,MAX_LIBRARY,MAX_PANEL,FIRST_SLOT,MIN_BUILD,LARGE_ICON_BUILD,COLOR_BUILD,idPattern,isColored,validate};
});
