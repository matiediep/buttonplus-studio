'use strict';
const {Resvg,initWasm}=require('@resvg/resvg-wasm');
let ready;
module.exports=()=>{
 return {
  async render(svg,width,height,background) {
   ready??=Promise.all([
    fetch(new URL('rasterizer.wasm',document.baseURI)).then(response=>response.arrayBuffer()).then(initWasm),
    fetch(new URL('fonts/inter_text_semibold.ttf',document.baseURI)).then(response=>response.arrayBuffer()).then(data=>new Uint8Array(data)),
   ]);
   const [,font]=await ready;
   const options={background,font:{fontBuffers:[font],defaultFontFamily:'Inter',loadSystemFonts:false}};
   const original=new Resvg(svg,options);
   let fitTo;
   try {
    if(original.imagesToResolve().length)throw new Error('Gebruik een zelfstandige afbeelding.');
    fitTo=original.width*height>=original.height*width?{mode:'width',value:width}:{mode:'height',value:height};
   }finally {original.free();}
   const renderer=new Resvg(svg,{...options,fitTo});
   let image;
   try {
    image=renderer.render();
    const {width:w,height:h,pixels}=image;
    if(!w||!h||w>width||h>height)throw new Error('De afbeelding past niet in het schermvak.');
    const data=Buffer.alloc(4+2*w*h);
    data.writeUInt16LE(w);
    data.writeUInt16LE(h,2);
    let offset=4;
    for(let x=0;x<w;x++)for(let y=h-1;y>=0;y--){
     const i=(y*w+x)*4;
     data.writeUInt16BE((pixels[i]>>3)<<11|(pixels[i+1]>>2)<<5|(pixels[i+2]>>3),offset);
     offset+=2;
    }
    return data;
   }finally {image?.free();renderer.free();}
  },
  async close(){},
 };
};
