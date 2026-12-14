// Rebuild the splash asset with Fira Sans ExtraBold, as used on button.plus.
const {readFileSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {Resvg, initWasm} = require('../../homey-app/node_modules/@resvg/resvg-wasm');

function writeWelcomeIcon() {
  const size = 64;
  const source = readFileSync(join(__dirname,'../../homey-app/assets/icon.svg'),'utf8');
  const icon = new Resvg(source,{fitTo:{mode:'width',value:size}});
  const bitmap = icon.render();
  const pixels = bitmap.pixels;
  const rgb565 = Buffer.alloc(size * size * 2);
  for (let i = 0; i < size * size; ++i) {
    const [r,g,b,a] = pixels.subarray(i*4,i*4+4);
    // Flatten the transparent edges against the panel's black background.
    const red = Math.round(r * a / 255);
    const green = Math.round(g * a / 255);
    const blue = Math.round(b * a / 255);
    rgb565.writeUInt16BE(((red&248)<<8)|((green&252)<<3)|(blue>>3),i*2);
  }
  writeFileSync(join(__dirname,'welcome_icon.rgb565'),rgb565);
  bitmap.free();
  icon.free();
}

async function main() {
  const fontPath = process.argv[2];
  if (!fontPath) throw new Error('Supply the Fira Sans ExtraBold TTF path or --welcome-icon.');
  await initWasm(readFileSync(require.resolve('../../homey-app/node_modules/@resvg/resvg-wasm/index_bg.wasm')));
  if (fontPath === '--welcome-icon') {
    writeWelcomeIcon();
    return;
  }
  const width = 176, height = 38;
  const options = {font:{fontBuffers:[readFileSync(fontPath)],defaultFontFamily:'Fira Sans'}};
  const wordmark = '<text x="12" y="100" font-family="Fira Sans" font-size="100" font-weight="800" fill="white">Button<tspan fill="#90EE90">+</tspan></text>';
  const source = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="520" height="120">${wordmark}</svg>`,options);
  const bounds = source.innerBBox();
  if (!bounds || bounds.width < 200 || bounds.height < 40) throw new Error('Wordmark font was not rendered.');
  const scale = Math.max((bounds.width+2)/width,(bounds.height+2)/height);
  const x = bounds.x+(bounds.width-width*scale)/2;
  const y = bounds.y+(bounds.height-height*scale)/2;
  const logo = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
    viewBox="${x} ${y} ${width*scale} ${height*scale}"><rect x="${x}" y="${y}"
    width="${width*scale}" height="${height*scale}" fill="#000"/>${wordmark}</svg>`,options);
  const bitmap = logo.render();
  const pixels = bitmap.pixels, wire = Buffer.alloc(width*height*2);
  // LCD rows run left to right across the logical x-axis, bottom to top within each row.
  for (let column=0; column<width; ++column) for (let row=0; row<height; ++row) {
    const i = ((height-1-row)*width+column)*4;
    const [r,g,b] = pixels.subarray(i,i+3);
    wire.writeUInt16BE(((r&248)<<8)|((g&252)<<3)|(b>>3),2*(column*height+row));
  }
  if (!wire.includes(Buffer.from([0x97,0x72])) || !wire.includes(Buffer.from([0xff,0xff])))
    throw new Error('Expected white lettering and light green plus.');
  writeFileSync(join(__dirname,'startup_logo.rgb565'),wire);
  if (process.argv[3]) writeFileSync(process.argv[3],bitmap.asPng());
  bitmap.free();
  logo.free();
  source.free();
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
