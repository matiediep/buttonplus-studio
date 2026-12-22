'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {parentPort} = require('node:worker_threads');

const fontPath=path.join(__dirname,'../../settings/fonts/inter_text_semibold.ttf');
let Engine, backend, wasm, fontBuffer;
async function loadRenderer() {
  if (Engine) return;
  try {
    Engine=require('@resvg/resvg-js').Resvg;
    backend='native';
  } catch {
    const {Resvg,initWasm}=require('@resvg/resvg-wasm');
    wasm??=initWasm(fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
    await wasm;
    Engine=Resvg;
    backend='wasm';
  }
}

async function raster(svg, width, height, background, exactSize = false, alpha = false) {
  await loadRenderer();
  const font={loadSystemFonts:false};
  if (!exactSize) {
    font.defaultFontFamily='Inter';
    if (backend==='native') font.fontFiles=[fontPath];
    else font.fontBuffers=[fontBuffer??=fs.readFileSync(fontPath)];
  }
  const options={background,font};
  let fitTo;
  if (!exactSize) {
    const original = new Engine(svg, options);
    try {
      if (original.imagesToResolve().length) throw new Error('Gebruik een zelfstandige afbeelding.');
      fitTo = original.width * height >= original.height * width ?
        {mode:'width', value:width} : {mode:'height', value:height};
    } finally { original.free?.(); }
  }
  const renderer = new Engine(svg, fitTo ? {...options,fitTo} : options);
  let image;
  try {
    if (exactSize && renderer.imagesToResolve().length) throw new Error('Gebruik een zelfstandige afbeelding.');
    image = renderer.render();
    const {width:w,height:h,pixels} = image;
    if (!w || !h || w > width || h > height) throw new Error('De afbeelding past niet in het schermvak.');
    const data = Buffer.alloc(4 + (alpha?3:2)*w*h);
    data.writeUInt16LE(w);
    data.writeUInt16LE(h, 2);
    let offset = 4;
    // Convert premultiplied components to straight colour before quantisation.
    const channel=(value,a)=>a?Math.min(255,Math.round(value*255/a)):0;
    for (let x = 0; x < w; ++x) for (let y = h - 1; y >= 0; --y) {
      const i = (y*w+x)*4;
      // Resvg supplies premultiplied components. Undo multiplication before RGB565 quantisation.
      if(alpha){
        const a=pixels[i+3];
        data.writeUInt16BE((channel(pixels[i],a)>>3)<<11|(channel(pixels[i+1],a)>>2)<<5|(channel(pixels[i+2],a)>>3),offset);
        data[offset+2]=a;
        offset+=3;
        continue;
      }
      data.writeUInt16BE((pixels[i] >> 3) << 11 | (pixels[i+1] >> 2) << 5 | (pixels[i+2] >> 3), offset);
      offset += 2;
    }
    return data;
  } finally { image?.free?.(); renderer.free?.(); }
}

if(require.main===module)parentPort.on('message',async (args)=>{
  try {
    const data=await raster(...args);
    parentPort.postMessage({data,backend},[data.buffer]);
  } catch(error) {
    parentPort.postMessage({error:error.message,backend});
  }
});

module.exports={raster,get backend(){return backend;}};
