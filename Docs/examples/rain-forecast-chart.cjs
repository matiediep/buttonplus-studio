'use strict';
// Rendering prototype: no network calls, panel writes, or automatic deployments.
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function rainChart(points,{now=Date.now(),timeZone='Europe/Amsterdam',credit='Buienradar.nl'}={}){
 const step=300000,width=320,height=96,left=28,right=316,top=19,bottom=73;
 const samples=Array.from({length:24},(_,i)=>{
  const at=now+i*step,p=points.find(([time,rate])=>time>=at&&time<at+step&&Number.isFinite(rate)&&rate>=0);
  return p ? p[1] : null;
 });
 const highest=Math.max(0,...samples.filter(v=>v!==null));
 const scale=[1,2,5,10,20,50,100,200,500,1000,10000].find(n=>n>=highest)||Math.ceil(highest);
 const clock=at=>new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
 const content=[`<rect width="320" height="96" fill="#08131d"/>`,
  `<g font-family="Roboto,Arial,sans-serif" fill="#c7deed"><text x="4" y="12" font-size="10">mm/h</text><text x="316" y="12" font-size="9" text-anchor="end">${escape(credit)}</text>`];
 for(const factor of [0,.5,1]){
  const y=bottom-factor*(bottom-top);content.push(`<path d="M${left} ${y}H${right}" stroke="#2c4252" stroke-width="1"/><text x="24" y="${y+3}" text-anchor="end" font-size="8">${scale*factor}</text>`);
 }
 samples.forEach((rate,i)=>{
  const x=left+i*12;
  if(rate===null)content.push(`<path d="M${x+3} ${bottom-3}l5 -5m-5 0l5 5" stroke="#8194a1"/>`);
  else if(rate>0){const h=Math.max(1,rate/scale*(bottom-top));content.push(`<rect x="${x+1}" y="${bottom-h}" width="10" height="${h}" fill="#40a9ff"/>`);}
 });
 for(const minutes of [0,30,60,90,120]){const x=left+minutes/120*(right-left);content.push(`<text x="${x}" y="88" text-anchor="${minutes===120?'end':minutes===0?'start':'middle'}" font-size="8">${clock(now+minutes*60000)}</text>`);}
 content.push('</g>');
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content.join('')}</svg>`,samples,scale,width,height};
}
function rgb565(pixels,width,height){
 if(pixels.length!==width*height*4)throw Error('Expected RGBA pixels');
 // Same layout as the main-screen image assets: rotated clockwise, high byte first.
 const bytes=Buffer.alloc(width*height*2);let index=0;
 for(let x=0;x<width;x++)for(let y=height-1;y>=0;y--){const i=(y*width+x)*4,n=((pixels[i]>>3)<<11)|((pixels[i+1]>>2)<<5)|(pixels[i+2]>>3);bytes.writeUInt16BE(n,index);index+=2;}
 return bytes;
}
module.exports={rainChart,rgb565};
