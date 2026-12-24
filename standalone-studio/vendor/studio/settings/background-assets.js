/* Image assets shared by Studio previews and the native compiler. */
(function(root,factory){
 const assets=factory();
 if(typeof module==='object'&&module.exports)module.exports=assets;
 else root.BackgroundAssets=assets;
})(globalThis,function(){
 const sizes={main:[320,240],button:[160,80]};
 const maxSvg=128*1024, maxImageSvg=40000;
 const get=(state,id,target)=>state?.backgroundAssets?.find(asset=>asset.id===id&&(!target||asset.target===target));
 const imageSvg=(state,element)=>element.imageAssetId===undefined?element.svg:get(state,element.imageAssetId,'image')?.data;
 function validSvg(svg,max=maxImageSvg){
  if(typeof svg!=='string'||svg.length>max||!/^\s*<svg[\s>]/.test(svg))return false;
  if(/<\?|<!\s*(?:doctype|entity)|<\s*(?:[\w.-]+:)?(?:script|foreignObject|image|set|animate\w*|discard)\b|\bon\w+\s*=|@import\b|&#|\\/i.test(svg))return false;
  const local=svg.replace(/\bhref\s*=\s*(["'])#[\w.:-]+\1/gi,'')
   .replace(/\burl\(\s*(["']?)#[\w.:-]+\1\s*\)/gi,'');
  return !/\bhref\s*=|\burl\s*\(/i.test(local);
 }
 const base64=bytes=>{
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
 };
 const pixels=asset=>Uint8Array.from(atob(asset.data),char=>char.charCodeAt(0));
 function valid(asset){
  return !!asset && typeof asset.id==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(asset.id) &&
   typeof asset.name==='string' && !!asset.name.trim() && asset.name.length<=80 &&
   (asset.target==='image'?asset.format==='svg' && validSvg(asset.data,maxImageSvg):
    Object.hasOwn(sizes,asset.target) &&
    (asset.format==='svg'?validSvg(asset.data,maxSvg):asset.format==='rgb565' && validPixels(asset)));
 }
 function validPixels(asset){
  const [width,height]=sizes[asset.target],bytes=width*height*2;
  if(typeof asset.data!=='string'||asset.data.length!==4*Math.ceil(bytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(asset.data))return false;
  return asset.data.length/4*3-(asset.data.endsWith('==')?2:asset.data.endsWith('=')?1:0)===bytes;
 }
 function raster(bytes,target,littleEndian=false){
  const [width,height]=sizes[target];
  if(bytes.length!==width*height*2)throw Error('Het RGB565-bestand past niet exact op dit scherm.');
  const result=bytes.slice();
  if(littleEndian)for(let i=0;i<result.length;i+=2)[result[i],result[i+1]]=[result[i+1],result[i]];
  return base64(result);
 }
 function fromRgba(bytes,target){
  const [width,height]=sizes[target];
  if(bytes.length!==width*height*4)throw Error('Ongeldig aantal pixels voor de achtergrond.');
  const result=new Uint8Array(width*height*2);
  for(let i=0,out=0;i<bytes.length;i+=4){
   const pixel=(bytes[i]&0xf8)<<8|(bytes[i+1]&0xfc)<<3|bytes[i+2]>>>3;
   result[out++]=pixel>>>8;
   result[out++]=pixel&0xff;
  }
  return raster(result,target);
 }
 function wire(asset){
  const [width,height]=sizes[asset.target],input=pixels(asset);
  const result=new Uint8Array(4+input.length);
  const header=new DataView(result.buffer);
  header.setUint16(0,width,true);
  header.setUint16(2,height,true);
  let offset=4;
  // The panel sends columns bottom to top, each word most significant byte first.
  for(let x=0;x<width;x++)for(let y=height-1;y>=0;y--){
   const i=(y*width+x)*2;
   result[offset++]=input[i];
   result[offset++]=input[i+1];
  }
  return result;
 }
 const concatenate=parts=>{
  const bytes=new Uint8Array(parts.reduce((sum,part)=>sum+part.length,0));
  let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  return bytes;
 };
 const uint32=value=>Uint8Array.of(value>>>24,value>>>16,value>>>8,value);
 const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
 });
 function pngChunk(name,data){
  const body=concatenate([new TextEncoder().encode(name),data]);
  let crc=0xffffffff;
  for(const byte of body)crc=(crc>>>8)^crcTable[(crc^byte)&255];
  return concatenate([uint32(data.length),body,uint32(crc^0xffffffff)]);
 }
 function storedDeflate(data){
  const blocks=[Uint8Array.of(0x78,0x01)];
  let a=1,b=0;
  for(let start=0;start<data.length;start+=65535){
   const block=data.subarray(start,start+65535);
   const size=block.length,inverse=size^0xffff;
   blocks.push(Uint8Array.of(start+size===data.length?1:0,size,size>>>8,inverse,inverse>>>8),block);
   for(const byte of block){a=(a+byte)%65521;b=(b+a)%65521;}
  }
  return concatenate([...blocks,uint32(b<<16|a)]);
 }
 const urls=new WeakMap();
 function pngUrl(asset){
  if(urls.has(asset))return urls.get(asset);
  const [width,height]=sizes[asset.target],input=pixels(asset);
  const rows=new Uint8Array(height*(1+width*3));
  let source=0;
  for(let y=0;y<height;y++){
   let at=y*(1+width*3)+1; // Zero filter byte.
   for(let x=0;x<width;x++){
    const word=(input[source++]<<8)|input[source++];
    const r=word>>>11,g=word>>>5&63,b=word&31;
    rows[at++]=r<<3|r>>>2;
    rows[at++]=g<<2|g>>>4;
    rows[at++]=b<<3|b>>>2;
   }
  }
  const png=concatenate([Uint8Array.of(137,80,78,71,13,10,26,10),
   pngChunk('IHDR',concatenate([uint32(width),uint32(height),Uint8Array.of(8,2,0,0,0)])),
   pngChunk('IDAT',storedDeflate(rows)),pngChunk('IEND',new Uint8Array())]);
  const url='data:image/png;base64,'+base64(png);
  urls.set(asset,url);
  return url;
 }
 function preview(asset){
  return asset.format==='rgb565'?pngUrl(asset):'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(asset.data);
 }
 function references(screens,modules,globalElements=[]){
  const imageIds=[...globalElements,...screens.flatMap(s=>s.elements||[])].map(e=>e.imageAssetId);
  return new Set([...screens.map(s=>s.backgroundId),...modules.flatMap(m=>m.backgroundIds||[]),...imageIds].filter(Boolean));
 }
 function shapeMarkup(shape,{x,y,width,height},color) {
  if(!/^#[0-9a-f]{6}$/i.test(color))throw new Error('Ongeldige vulkleur.');
  if(shape.type==='circle'){
   const diameter=Math.min(width,height);
   return `<circle cx="${x+width/2}" cy="${y+height/2}" r="${diameter/2}" fill="${color}"/>`;
  }
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${Math.min(shape.radius??0,width/2,height/2)}" fill="${color}"/>`;
 }
 function buttonShapeBackdrop(shapes,background,fill){
  const [width,height]=sizes.button;
  const backdrop=background?.format==='rgb565'
   ?`<image x="0" y="0" width="${width}" height="${height}" href="${preview(background)}"/>`
   :background?.data||'';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${backdrop}${shapes.map(shape=>shapeMarkup(shape,shape,fill(shape))).join('')}</svg>`;
 }
 return {shapeMarkup,buttonShapeBackdrop,sizes,maxSvg,maxImageSvg,get,imageSvg,valid,validSvg,raster,fromRgba,wire,preview,references};
});
