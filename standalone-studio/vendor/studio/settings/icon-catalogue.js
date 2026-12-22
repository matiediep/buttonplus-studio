/* Original Button+ Studio vectors; bundled offline under the app GPL-3.0 license. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory;
 else root.buildStudioIconCatalogue=factory;
})(typeof globalThis!=='undefined'?globalThis:this,function(weatherIcons,bundledIcons){
'use strict';
// All library paths use explicit absolute coordinates. Curves use C, never A/a,
// which SVG Tiny 1.2 does not support.
// Button+ additionally supports A, but explicit C curves avoid arc-parser differences.
// Filled outlines for the sun also avoid the
// panel renderer having to join a stroked circle and cap short ray segments.
// Build every part around (12,12); all eight rays have identical radial bounds.
function sunPath(){
  const point=(x,y)=>[x,y].map(n=>String(Number(n.toFixed(1)))).join(' ');
  const polygon=points=>points.map(([x,y],i)=>(i?'L ':'M ')+point(x,y)).join(' ')+' Z';
  const circle=(radius,direction)=>Array.from({length:32},(_,i)=>{
    const angle=direction*i*Math.PI/16;
    return [12+radius*Math.cos(angle),12+radius*Math.sin(angle)];
  });
  // Opposite winding leaves the centre transparent with the default fill rule.
  let path=polygon(circle(5.9,1))+' '+polygon(circle(4.1,-1));
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4,cos=Math.cos(angle),sin=Math.sin(angle),points=[];
    for(const [centre,start] of [[10.1,-Math.PI/2],[8.9,Math.PI/2]]){
      for(let j=0;j<=4;j++){
        const a=start+j*Math.PI/4,x=centre+0.9*Math.cos(a),y=0.9*Math.sin(a);
        points.push([12+x*cos-y*sin,12+x*sin+y*cos]);
      }
    }
    path+=' '+polygon(points);
  }
  return path;
}
const alignedSunPath=sunPath();
// Filled dial with an open, tapered scale and a readable mark at small sizes.
const dimmerDial =
 'M 12 0.5 C 18.35 0.5 23.5 5.65 23.5 12 C 23.5 18.35 18.35 23.5 12 23.5 C 5.65 23.5 0.5 18.35 0.5 12 C 0.5 5.65 5.65 0.5 12 0.5 Z ' +
 'M 12 3.25 C 7.17 3.25 3.25 7.17 3.25 12 C 3.25 16.83 7.17 20.75 12 20.75 C 16.83 20.75 20.75 16.83 20.75 12 C 20.75 7.17 16.83 3.25 12 3.25 Z ' +
 'M 4.8 11.65 C 5.4 7.37 8.45 4.65 12.15 4.65 C 16.04 4.65 18.98 7.07 19.5 10.83 L 17.17 11.3 C 16.7 8.36 14.77 6.28 11.85 6.28 C 8.53 6.28 6.17 8.46 4.8 11.65 Z ';
const dimmerMinus = 'M 8 13.65 L 16 13.65 L 16 15.65 L 8 15.65 Z';
const dimmerPlus = 'M 11 10.65 L 13 10.65 L 13 13.65 L 16 13.65 L 16 15.65 L 13 15.65 L 13 18.65 L 11 18.65 L 11 15.65 L 8 15.65 L 8 13.65 L 11 13.65 Z';
// Monochrome icons appended to the panel catalogue for firmware 0.3.97.
const interiorIcons=[
  {"id":"lamp-floor","name":"Staande lamp","category":"Verlichting","path":"M 8 3 L 16 3 L 20 11 L 4 11 Z M 12 11 L 12 21 M 7 21 L 17 21","minFirmware":97},
  {"id":"lamp-arc","name":"Booglamp","category":"Verlichting","path":"M 3 21 L 3 13 C 3 2 19 1 19 8 M 15 8 L 22 8 L 23 13 L 14 13 Z M 1 21 L 8 21","minFirmware":97},
  {"id":"lamp-tripod","name":"Driepootlamp","category":"Verlichting","path":"M 8 3 L 16 3 L 19 10 L 5 10 Z M 12 10 L 12 21 M 12 10 L 5 21 M 12 10 L 19 21","minFirmware":97},
  {"id":"lamp-uplighter","name":"Staande uplighter","category":"Verlichting","path":"M 3 4 L 21 4 C 20 8 16 10 12 10 C 8 10 4 8 3 4 Z M 12 10 L 12 21 M 7 21 L 17 21","minFirmware":97},
  {"id":"lamp-table","name":"Tafellamp","category":"Verlichting","path":"M 7 4 L 17 4 L 21 12 L 3 12 Z M 12 12 L 12 16 C 15 17 15 20 14 21 L 10 21 C 9 20 9 17 12 16 Z M 7 21 L 17 21","minFirmware":97},
  {"id":"lamp-desk","name":"Bureaulamp","category":"Verlichting","path":"M 3 21 L 13 21 M 7 21 L 5 13 L 12 6 M 12 6 L 15 3 L 21 9 L 18 12 Z M 13 13 L 11 16 M 19 15 L 19 18","minFirmware":97},
  {"id":"lamp-bedside","name":"Nachtlampje","category":"Verlichting","path":"M 7 13 L 7 9 C 7 2 17 2 17 9 L 17 13 Z M 12 13 L 12 18 M 8 18 L 16 18 L 18 21 L 6 21 Z","minFirmware":97},
  {"id":"lamp-mushroom","name":"Paddenstoellamp","category":"Verlichting","path":"M 3 12 C 3 0 21 0 21 12 Z M 10 12 L 10 18 L 7 21 L 17 21 L 14 18 L 14 12","minFirmware":97},
  {"id":"lamp-pendant","name":"Hanglamp met kap","category":"Verlichting","path":"M 9 2 L 15 2 M 12 2 L 12 7 M 8 7 L 16 7 L 21 15 L 3 15 Z M 9 16 C 9 20 15 20 15 16","minFirmware":97},
  {"id":"lamp-globe","name":"Hanglamp met bol","category":"Verlichting","path":"M 12 2 L 12 6 M 19 13 C 19 17 16 20 12 20 C 8 20 5 17 5 13 C 5 9 8 6 12 6 C 16 6 19 9 19 13 Z M 8 11 C 9 9 10 8 12 8","minFirmware":97},
  {"id":"lamp-pendant-trio","name":"Drie hanglampen","category":"Verlichting","path":"M 2 2 L 22 2 M 5 2 L 5 8 M 12 2 L 12 13 M 19 2 L 19 8 M 3 8 L 7 8 L 9 13 L 1 13 Z M 10 13 L 14 13 L 16 18 L 8 18 Z M 17 8 L 21 8 L 23 13 L 15 13 Z","minFirmware":97},
  {"id":"lamp-chandelier","name":"Kroonluchter","category":"Verlichting","path":"M 12 2 L 12 21 M 3 11 C 3 17 6 20 12 20 C 18 20 21 17 21 11 M 2 9 L 5 9 M 19 9 L 22 9 M 12 8 L 12 14 M 10 8 L 14 8","minFirmware":97},
  {"id":"lamp-ceiling","name":"Plafonnière","category":"Verlichting","path":"M 3 6 L 21 6 L 21 9 L 3 9 Z M 4 9 C 4 18 20 18 20 9 M 8 17 L 6 20 M 12 18 L 12 21 M 16 17 L 18 20","minFirmware":97},
  {"id":"lamp-recessed","name":"Inbouwspot","category":"Verlichting","path":"M 2 6 L 22 6 M 5 6 L 5 10 L 19 10 L 19 6 M 9 13 L 7 19 M 12 13 L 12 21 M 15 13 L 17 19","minFirmware":97},
  {"id":"lamp-track","name":"Railspots","category":"Verlichting","path":"M 2 5 L 22 5 M 6 5 L 6 9 M 18 5 L 18 9 M 3 9 L 7 9 L 10 14 L 5 17 L 2 13 Z M 17 9 L 21 9 L 22 13 L 19 17 L 14 14 Z","minFirmware":97},
  {"id":"lamp-wall","name":"Wandlamp","category":"Verlichting","path":"M 3 4 L 3 21 M 3 16 L 13 16 L 13 11 M 7 11 C 7 3 19 3 19 11 Z M 9 20 L 8 22 M 16 20 L 17 22","minFirmware":97},
  {"id":"lamp-picture","name":"Schilderijlamp","category":"Verlichting","path":"M 5 5 L 5 3 L 19 3 L 19 5 M 3 5 L 21 5 M 7 9 L 5 11 M 12 8 L 12 11 M 17 9 L 19 11 M 5 14 L 19 14 L 19 22 L 5 22 Z M 7 20 L 11 16 L 15 20","minFirmware":97},
  {"id":"lamp-led-strip","name":"Ledstrip","category":"Verlichting","path":"M 3 6 L 21 6 L 21 13 L 3 13 Z M 6.5 9.5 L 7 9.5 M 11.75 9.5 L 12.25 9.5 M 17 9.5 L 17.5 9.5 M 5 17 L 3 20 M 12 17 L 12 21 M 19 17 L 21 20","minFirmware":97},
  {"id":"lamp-lantern","name":"Lantaarn","category":"Verlichting","path":"M 9 6 L 9 3 L 15 3 L 15 6 M 6 8 L 9 6 L 15 6 L 18 8 L 18 19 L 15 21 L 9 21 L 6 19 Z M 12 7 L 12 20 M 6 12 L 18 12","minFirmware":97},
  {"id":"lamp-outdoor-post","name":"Tuinpaal met lamp","category":"Verlichting","path":"M 8 3 L 16 3 L 16 9 L 8 9 Z M 10 9 L 10 20 L 14 20 L 14 9 M 5 21 L 19 21 M 5 4 L 3 3 M 5 8 L 3 9 M 19 4 L 21 3 M 19 8 L 21 9","minFirmware":97},
  {"id":"sofa","name":"Bank","category":"Meubels","path":"M 5 12 L 5 8 C 5 6 7 5 9 5 L 15 5 C 17 5 19 6 19 8 L 19 12 M 8 14 L 16 14 M 8 14 L 8 11 C 8 8 3 8 3 11 L 3 18 L 21 18 L 21 11 C 21 8 16 8 16 11 L 16 14 M 5 18 L 5 21 M 19 18 L 19 21","minFirmware":97},
  {"id":"armchair","name":"Fauteuil","category":"Meubels","path":"M 8 11 L 8 6 C 8 3 16 3 16 6 L 16 11 M 7 14 L 17 14 M 7 14 L 7 10 L 3 10 L 3 18 L 21 18 L 21 10 L 17 10 L 17 14 M 6 18 L 5 21 M 18 18 L 19 21","minFirmware":97},
  {"id":"chair","name":"Stoel","category":"Meubels","path":"M 6 3 L 6 14 L 18 14 L 18 17 L 6 17 L 6 21 M 18 17 L 18 21 M 6 5 L 15 5 L 15 14","minFirmware":97},
  {"id":"bar-stool","name":"Barkruk","category":"Meubels","path":"M 5 5 L 19 5 L 19 8 L 5 8 Z M 8 8 L 5 21 M 16 8 L 19 21 M 7 15 L 17 15","minFirmware":97},
  {"id":"dining-table","name":"Eettafel","category":"Meubels","path":"M 2 7 L 22 7 L 22 10 L 2 10 Z M 5 10 L 5 21 M 19 10 L 19 21 M 8 4 L 9 4 M 15 4 L 16 4","minFirmware":97},
  {"id":"coffee-table","name":"Salontafel","category":"Meubels","path":"M 2 10 L 7 6 L 21 6 L 22 10 L 2 10 L 2 13 L 22 13 L 22 10 M 5 13 L 5 18 M 19 13 L 19 18","minFirmware":97},
  {"id":"desk","name":"Bureau","category":"Meubels","path":"M 2 7 L 22 7 L 22 10 L 2 10 Z M 4 10 L 4 21 M 15 10 L 15 21 L 20 21 L 20 10 M 15 15 L 20 15","minFirmware":97},
  {"id":"bed-single","name":"Eenpersoonsbed","category":"Meubels","path":"M 4 5 L 4 21 M 20 12 L 20 21 M 4 18 L 20 18 L 20 12 L 4 12 M 6 12 L 6 8 L 10 8 L 10 12","minFirmware":97},
  {"id":"bed-double","name":"Tweepersoonsbed","category":"Meubels","path":"M 3 20 L 3 5 L 21 5 L 21 20 M 3 13 L 21 13 M 3 18 L 21 18 M 6 13 L 6 9 L 11 9 L 11 13 M 13 13 L 13 9 L 18 9 L 18 13","minFirmware":97},
  {"id":"bunk-bed","name":"Stapelbed","category":"Meubels","path":"M 3 3 L 3 22 M 21 3 L 21 22 M 3 10 L 21 10 M 3 19 L 21 19 M 5 10 L 5 6 L 9 6 L 9 10 M 5 19 L 5 15 L 9 15 L 9 19 M 16 10 L 16 19 M 16 14.5 L 21 14.5","minFirmware":97},
  {"id":"wardrobe","name":"Kledingkast","category":"Meubels","path":"M 4 3 L 20 3 L 20 20 L 4 20 Z M 12 3 L 12 20 M 9 10 L 9 13 M 15 10 L 15 13 M 6 20 L 6 22 M 18 20 L 18 22","minFirmware":97},
  {"id":"bookcase","name":"Boekenkast","category":"Meubels","path":"M 3 3 L 21 3 L 21 21 L 3 21 Z M 3 12 L 21 12 M 7 6 L 7 12 M 12 5 L 12 12 M 17 6 L 17 12 M 8 16 L 8 21 M 14 15 L 16 21","minFirmware":97},
  {"id":"dresser","name":"Ladekast","category":"Meubels","path":"M 4 4 L 20 4 L 20 20 L 4 20 Z M 4 9 L 20 9 M 4 14.5 L 20 14.5 M 10.5 6.5 L 13.5 6.5 M 10.5 12 L 13.5 12 M 10.5 17 L 13.5 17","minFirmware":97},
  {"id":"tv-stand","name":"Tv-meubel","category":"Meubels","path":"M 5 3 L 19 3 L 19 11 L 5 11 Z M 12 11 L 12 14 M 3 14 L 21 14 L 21 20 L 3 20 Z M 12 14 L 12 20 M 5 20 L 5 22 M 19 20 L 19 22","minFirmware":97},
  {"id":"mirror","name":"Spiegel","category":"Meubels","path":"M 5 8 C 5 1 19 1 19 8 L 19 16 C 19 23 5 23 5 16 Z M 8 12 L 14 6 M 10 15 L 16 9","minFirmware":97},
  {"id":"coat-rack","name":"Kapstok","category":"Meubels","path":"M 12 3 L 12 21 M 7 21 L 17 21 M 5 5 C 5 9 9 10 12 10 M 19 5 C 19 9 15 10 12 10 M 7 12 C 7 15 10 16 12 16 M 17 12 C 17 15 14 16 12 16","minFirmware":97},
  {"id":"room-kitchen","name":"Keuken","category":"Kamers","path":"M 2 9 L 22 9 L 22 21 L 2 21 Z M 12 9 L 12 21 M 8 13 L 8 17 M 16 13 L 16 17 M 6 9 L 6 5 C 6 2 10 2 10 5 M 15 5 L 19 5","minFirmware":97},
  {"id":"room-living","name":"Woonkamer","category":"Kamers","path":"M 4 9 L 4 5 L 15 5 L 15 9 M 14 12 L 6 12 L 6 9 L 2 9 L 2 17 L 17 17 L 17 9 L 14 9 Z M 4 17 L 4 20 M 15 17 L 15 20 M 19 3 L 22 3 L 23 7 L 18 7 Z M 20.5 7 L 20.5 20","minFirmware":97},
  {"id":"room-bathroom","name":"Badkamer","category":"Kamers","path":"M 3 12 L 21 12 L 20 16 C 19 19 17 19 15 19 L 8 19 C 5 19 3 16 3 12 Z M 6 19 L 5 21 M 18 19 L 19 21 M 6 12 L 6 5 C 6 2 11 2 11 5 L 11 6 M 10 8 L 10 9 M 13 8 L 13 9","minFirmware":97},
  {"id":"room-toilet","name":"Toilet","category":"Kamers","path":"M 3 3 L 10 3 L 10 11 L 3 11 Z M 10 11 L 21 11 C 20 15 17 17 13 17 L 12 21 L 7 21 L 7 11 M 5 6 L 7 6","minFirmware":97},
  {"id":"room-laundry","name":"Wasruimte","category":"Kamers","path":"M 4 2 L 20 2 L 20 22 L 4 22 Z M 4 7 L 20 7 M 8 4.5 L 8.2 4.5 M 16 13.5 C 16 19 8 19 8 13.5 C 8 8 16 8 16 13.5 Z M 8 14 C 10 11 13 16 16 13","minFirmware":97},
  {"id":"room-office","name":"Werkkamer","category":"Kamers","path":"M 2 15 L 22 15 M 4 15 L 4 21 M 20 15 L 20 21 M 4 3 L 17 3 L 17 11 L 4 11 Z M 10.5 11 L 10.5 14 M 18 9 L 22 9 L 22 13 L 18 13 Z","minFirmware":97},
  {"id":"room-garage","name":"Garage","category":"Kamers","path":"M 2 9 L 12 3 L 22 9 L 22 21 L 2 21 Z M 5 21 L 5 10 L 19 10 L 19 21 M 5 13.5 L 19 13.5 M 5 17.5 L 19 17.5","minFirmware":97},
  {"id":"room-nursery","name":"Kinderkamer","category":"Kamers","path":"M 3 11 L 3 21 M 21 11 L 21 21 M 3 13 L 21 13 M 3 18 L 21 18 M 7 13 L 7 18 M 12 13 L 12 18 M 17 13 L 17 18 M 12 2 L 12 9 M 9 5.5 L 15 5.5","minFirmware":97}
].map(icon=>({...icon,strokeWidth:2}));
function filledDot(x,y,r,color) {
  const a = Math.round(r * 0.5523 * 100) / 100;
  const commands = [
    ['M',x,y-r],
    ['C',x+a,y-r,x+r,y-a,x+r,y],
    ['C',x+r,y+a,x+a,y+r,x,y+r],
    ['C',x-a,y+r,x-r,y+a,x-r,y],
    ['C',x-r,y-a,x-a,y-r,x,y-r],
    ['Z'],
  ];
  const path = commands.map(([op,...points]) => [op,...points.map(n=>Math.round(n*100)/100)].join(' ')).join(' ');
  return '<path d="'+path+'" fill="'+color+'"/>';
}
// Keep the saturation ramp visible on a dark display, independent of the palette tint.
const saturationDots = [
  [12,38,2.6,'#FFD0E8'],
  [7,28,3.5,'#FFA6D5'],
  [10,16,4.3,'#FF80C4'],
  [22,8.5,5.2,'#FF59B2'],
  [36.5,14,6.2,'#F6359E'],
  [37.5,34,8,'#DC187D'],
].map(dot=>filledDot(...dot)).join('');
function saturationIcon(id,name,command) {
  const mark = command ? '<path d="'+command+'" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round"/>' : '';
  return {id,name,category:'Verlichting',artwork:saturationDots+mark,minFirmware:155};
}
const items=[
{"id":"previous","name":"Vorige","category":"Navigatie","path":"M 15 4 L 7 12 L 15 20"},
{"id":"next","name":"Volgende","category":"Navigatie","path":"M 9 4 L 17 12 L 9 20"},
{"id":"up","name":"Omhoog","category":"Navigatie","path":"M 4 15 L 12 7 L 20 15"},
{"id":"down","name":"Omlaag","category":"Navigatie","path":"M 4 9 L 12 17 L 20 9"},
{"id":"home","name":"Huis","category":"Navigatie","path":"M 3 11 L 12 3 L 21 11 M 5 10 L 5 21 L 10 21 L 10 14 L 14 14 L 14 21 L 19 21 L 19 10"},
{"id":"back","name":"Terug","category":"Navigatie","path":"M 9 5 L 2 12 L 9 19 M 2 12 L 15 12 C 18.3137 12 21 14.6863 21 18"},
{"id":"menu","name":"Menu","category":"Navigatie","path":"M 3 5 L 21 5 M 3 12 L 21 12 M 3 19 L 21 19"},
{"id":"check","name":"Bevestigen","category":"Navigatie","path":"M 3 12 L 9 19 L 21 5"},
{"id":"close","name":"Sluiten","category":"Navigatie","path":"M 5 5 L 19 19 M 19 5 L 5 19"},
{"id":"plus","name":"Plus","category":"Navigatie","path":"M 12 3 L 12 21 M 3 12 L 21 12"},
{"id":"minus","name":"Min","category":"Navigatie","path":"M 3 12 L 21 12"},
{"id":"refresh","name":"Vernieuwen","category":"Navigatie","path":"M 20 8 C 18.166 4.131 13.8603 2.0897 9.7042 3.1188 C 5.548 4.148 2.6923 7.9626 2.8757 12.2403 C 3.059 16.518 6.2306 20.0744 10.4595 20.7442 C 14.6884 21.4139 18.8038 19.0117 20.3 15 M 20 2 L 20 8 L 14 8"},
{"id":"volume-up","name":"Volume hoger","category":"Media","path":"M 3 9 L 7 9 L 12 4 L 12 20 L 7 15 L 3 15 Z M 16 12 L 22 12 M 19 9 L 19 15"},
{"id":"volume-down","name":"Volume lager","category":"Media","path":"M 3 9 L 7 9 L 12 4 L 12 20 L 7 15 L 3 15 Z M 16 12 L 22 12"},
{"id":"mute","name":"Geluid uit","category":"Media","path":"M 3 9 L 7 9 L 12 4 L 12 20 L 7 15 L 3 15 Z M 16 9 L 22 15 M 22 9 L 16 15"},
{"id":"play","name":"Afspelen","category":"Media","path":"M 6 3 L 21 12 L 6 21 Z"},
{"id":"pause","name":"Pauze","category":"Media","path":"M 7 3 L 7 21 M 17 3 L 17 21"},
{"id":"stop","name":"Stop","category":"Media","path":"M 4 4 L 20 4 L 20 20 L 4 20 Z"},
{"id":"skip-back","name":"Vorig nummer","category":"Media","path":"M 4 3 L 4 21 M 20 4 L 7 12 L 20 20 Z"},
{"id":"skip-next","name":"Volgend nummer","category":"Media","path":"M 20 3 L 20 21 M 4 4 L 17 12 L 4 20 Z"},
{"id":"music","name":"Muziek","category":"Media","path":"M 9 17 L 9 5 L 21 3 L 21 15 M 9 5 L 9 10 L 21 8 M 9 17 C 9 21 2 21 2 18 C 2 15 9 14 9 17 M 21 15 C 21 19 14 19 14 16 C 14 13 21 12 21 15"},
{"id":"tv","name":"Televisie","category":"Media","path":"M 3 4 L 21 4 L 21 18 L 3 18 Z M 12 18 L 12 21 M 8 21 L 16 21"},
{"id":"power","name":"Aan / uit","category":"Stroom","path":"M 12 2 L 12 12 M 6 5 C 3.2187 7.4877 2.261 11.4337 3.5924 14.9196 C 4.9239 18.4055 8.2685 20.7082 12 20.7082 C 15.7315 20.7082 19.0761 18.4055 20.4076 14.9196 C 21.739 11.4337 20.7813 7.4877 18 5"},
{"id":"on","name":"Aan","category":"Stroom","path":"M 12 3 L 12 21"},
{"id":"off","name":"Uit","category":"Stroom","path":"M 12 3 C 16.9706 3 21 7.0294 21 12 C 21 16.9706 16.9706 21 12 21 C 7.0294 21 3 16.9706 3 12 C 3 7.0294 7.0294 3 12 3"},
{"id":"bulb","name":"Lamp uit","category":"Verlichting","path":"M 12 4.5 L 10.25 4.8 L 8.78 5.7 L 7.66 7.13 L 7.1 8.85 L 7.1 10.5 L 7.59 12 L 8.5 13.35 L 9.55 14.63 L 9.9 15.75 L 14.1 15.75 L 14.45 14.63 L 15.5 13.35 L 16.41 12 L 16.9 10.5 L 16.9 8.85 L 16.34 7.13 L 15.22 5.7 L 13.75 4.8 Z M 9.9 16.88 L 14.1 16.88 L 14.1 18.38 L 9.9 18.38 Z M 10.6 19.5 L 13.4 19.5 L 13.4 20.25 L 10.6 20.25 Z","solid":true},
{"id":"brightness-down","name":"Dimmer klassiek","category":"Verlichting","path":"M 16 14 C 16 16.21 14.21 18 12 18 C 9.79 18 8 16.21 8 14 C 8 11.79 9.79 10 12 10 C 14.21 10 16 11.79 16 14 Z M 12 14 L 14.2 11.8 M 5.66 16.96 L 4.75 17.38 M 5.11 12.78 L 3.83 12.56 M 7.05 9.05 L 5.92 7.92 M 10.78 7.11 L 10.45 5.24 M 14.96 7.66 L 15.89 5.66 M 18.06 10.5 L 20.23 9.25 M 18.97 14.61 L 21.76 14.85"},
{id:'dimmer-down',name:'Dimmer min',category:'Verlichting',solid:true,path:dimmerDial+dimmerMinus},
{id:'brightness-up',name:'Dimmer plus',category:'Verlichting',solid:true,path:dimmerDial+dimmerPlus},
{"id":"plug","name":"Stekker","category":"Stroom","path":"M 7 2 L 7 8 M 17 2 L 17 8 M 4 8 L 20 8 L 20 11 C 20 15.4183 16.4183 19 12 19 C 7.5817 19 4 15.4183 4 11 Z M 12 19 L 12 23"},
{"id":"bolt","name":"Energie","category":"Stroom","path":"M 14 1 L 3 14 L 11 14 L 10 23 L 21 9 L 13 9 Z"},
{"id":"battery","name":"Accu","category":"Stroom","path":"M 2 6 L 20 6 L 20 18 L 2 18 Z M 20 10 L 23 10 L 23 14 M 6 10 L 6 14 M 10 10 L 10 14 M 14 10 L 14 14"},
{"id":"charging","name":"Laadpaal","category":"Stroom","path":"M 3 22 L 3 3 L 15 3 L 15 22 M 2 22 L 16 22 M 6 6 L 12 6 L 12 11 L 6 11 Z M 15 12 L 18 12 L 18 18 C 18 19.1046 18.8954 20 20 20 C 21.1046 20 22 19.1046 22 18 L 22 8 L 18 4 M 19 5 L 19 9 L 22 9"},
{"id":"sun","name":"Zon","category":"Weer","path":alignedSunPath,"solid":true},
{"id":"moon","name":"Nacht","category":"Weer","path":"M 20 16 C 16.3307 18.301 11.543 17.6622 8.6053 14.4797 C 5.6676 11.2973 5.4133 6.4738 8 3 C 4.9365 4.9211 3.3202 8.4892 3.8965 12.0591 C 4.4728 15.629 7.1297 18.5073 10.6421 19.3668 C 14.1545 20.2264 17.8403 18.9003 20 16 Z"},
{"id":"cloud","name":"Bewolkt","category":"Weer","path":"M 6 19 C 3.2386 19 1 16.7614 1 14 C 1 11.2386 3.2386 9 6 9 C 7.416 6.422 10.2927 5.0042 13.1998 5.4514 C 16.1069 5.8987 18.4243 8.1156 19 11 C 21.2091 11 23 12.7909 23 15 C 23 17.2091 21.2091 19 19 19 Z"},
{"id":"rain","name":"Regen","category":"Weer","path":"M 6 15 C 3.7909 15 2 13.2091 2 11 C 2 8.7909 3.7909 7 6 7 C 7.416 4.422 10.2927 3.0042 13.1998 3.4514 C 16.1069 3.8987 18.4243 6.1156 19 9 C 20.6569 9 22 10.3431 22 12 C 22 13.6569 20.6569 15 19 15 Z M 7 18 L 6 22 M 12 18 L 11 22 M 17 18 L 16 22"},
{"id":"temperature","name":"Temperatuur","category":"Klimaat","path":"M 9 14 L 9 5 C 9 3.3431 10.3431 2 12 2 C 13.6569 2 15 3.3431 15 5 L 15 14 C 16.7217 15.2913 17.424 17.5394 16.7434 19.5811 C 16.0628 21.6228 14.1522 23 12 23 C 9.8478 23 7.9372 21.6228 7.2566 19.5811 C 6.576 17.5394 7.2783 15.2913 9 14 M 12 7 L 12 18"},
{"id":"humidity","name":"Vochtigheid","category":"Klimaat","path":"M 12 2 C 12 2 4 11 4 15 C 4 19.4183 7.5817 23 12 23 C 16.4183 23 20 19.4183 20 15 C 20 11 12 2 12 2 Z M 8 15 C 8 17.2091 9.7909 19 12 19"},
{"id":"wind","name":"Wind","category":"Weer","path":"M 2 7 L 16 7 C 17.6569 7 19 5.6569 19 4 C 19 2.3431 17.6569 1 16 1 C 14.3431 1 13 2.3431 13 4 M 2 12 L 20 12 C 21.6569 12 23 13.3431 23 15 C 23 16.6569 21.6569 18 20 18 C 18.3431 18 17 16.6569 17 15 M 2 17 L 9 17 C 10.6569 17 12 18.3431 12 20 C 12 21.6569 10.6569 23 9 23 C 7.3431 23 6 21.6569 6 20"},
{"id":"snow","name":"Sneeuw","category":"Weer","path":"M 12 1 L 12 23 M 2 6 L 22 18 M 2 18 L 22 6 M 9 3 L 12 6 L 15 3 M 9 21 L 12 18 L 15 21 M 2 10 L 6 9 L 5 5 M 19 19 L 18 15 L 22 14 M 2 14 L 6 15 L 5 19 M 19 5 L 18 9 L 22 10"},
{"id":"fan","name":"Ventilatie","category":"Klimaat","path":"M 12 10 C 6 -1 21 -1 15 10 M 14 13 C 26 11 18 24 13 16 M 10 14 C 5 25 -2 12 7 12 M 12 10 C 13.1046 10 14 10.8954 14 12 C 14 13.1046 13.1046 14 12 14 C 10.8954 14 10 13.1046 10 12 C 10 10.8954 10.8954 10 12 10"},
{"id":"heat","name":"Verwarming","category":"Klimaat","path":"M 4 21 L 4 7 L 20 7 L 20 21 Z M 8 7 L 8 21 M 12 7 L 12 21 M 16 7 L 16 21 M 7 2 L 7 4 M 12 1 L 12 4 M 17 2 L 17 4"},
{"id":"heat-waves","name":"Verwarmt","category":"Klimaat","minFirmware":203,"path":"M 5 22 C 8.5 18 1.5 15 5 11 C 8.5 7 1.5 4 5 1 M 12 22 C 15.5 18 8.5 15 12 11 C 15.5 7 8.5 4 12 1 M 19 22 C 22.5 18 15.5 15 19 11 C 22.5 7 15.5 4 19 1"},
{"id":"lock","name":"Op slot","category":"Huis en beveiliging","path":"M 5 10 L 19 10 L 19 22 L 5 22 Z M 8 10 L 8 6 C 8 3.7909 9.7909 2 12 2 C 14.2091 2 16 3.7909 16 6 L 16 10 M 12 15 L 12 18"},
{"id":"unlock","name":"Open slot","category":"Huis en beveiliging","path":"M 5 10 L 19 10 L 19 22 L 5 22 Z M 8 10 L 8 6 C 8 3.7909 9.7909 2 12 2 C 14.2091 2 16 3.7909 16 6 M 12 15 L 12 18"},
{"id":"door","name":"Deur","category":"Deuren en ramen","path":"M 4 22 L 4 2 L 19 2 L 19 22 M 2 22 L 22 22 M 14 12 L 15 12"},
{"id":"blinds","name":"Zonwering uit","category":"Deuren en ramen","path":"M 4 3 L 4 21 M 4 4 L 20 4 M 5 5 L 19 5 L 22 15 L 7 15 Z M 7 15 L 7 17 L 22 17 L 22 15 M 9 5 L 11 15 M 14 5 L 16 15 M 5 22 L 13 17"},
{"id":"alarm","name":"Alarm","category":"Huis en beveiliging","path":"M 5 17 L 19 17 L 17 13 L 17 8 C 17 5.2386 14.7614 3 12 3 C 9.2386 3 7 5.2386 7 8 L 7 13 Z M 10 21 L 14 21 M 12 1 L 12 3"},
{"id":"camera","name":"Camera","category":"Huis en beveiliging","path":"M 2 7 L 7 7 L 9 4 L 15 4 L 17 7 L 22 7 L 22 21 L 2 21 Z M 12 10 C 14.2091 10 16 11.7909 16 14 C 16 16.2091 14.2091 18 12 18 C 9.7909 18 8 16.2091 8 14 C 8 11.7909 9.7909 10 12 10"},
{"id":"car","name":"Auto","category":"Huis en beveiliging","path":"M 3 11 L 6 4 L 18 4 L 21 11 L 21 20 L 18 20 L 18 17 L 6 17 L 6 20 L 3 20 Z M 3 11 L 21 11 M 6 14 L 8 14 M 16 14 L 18 14"},
{"id":"settings","name":"Instellingen","category":"Huis en beveiliging","path":"M 3 5 L 21 5 M 3 12 L 21 12 M 3 19 L 21 19 M 8 2 L 8 8 M 16 9 L 16 15 M 9 16 L 9 22"},
{"id":"info","name":"Informatie","category":"Huis en beveiliging","path":"M 12 2 C 17.5228 2 22 6.4772 22 12 C 22 17.5228 17.5228 22 12 22 C 6.4772 22 2 17.5228 2 12 C 2 6.4772 6.4772 2 12 2 M 12 10 L 12 17 M 12 6 L 12 7"},
{"id":"warning","name":"Waarschuwing","category":"Huis en beveiliging","path":"M 12 2 L 1 22 L 23 22 Z M 12 9 L 12 15 M 12 18 L 12 19"},
{"id":"clock","name":"Tijd","category":"Huis en beveiliging","path":"M 12 2 C 17.5228 2 22 6.4772 22 12 C 22 17.5228 17.5228 22 12 22 C 6.4772 22 2 17.5228 2 12 C 2 6.4772 6.4772 2 12 2 M 12 5 L 12 12 L 17 15"},
{"id":"heart","name":"Favoriet","category":"Huis en beveiliging","path":"M 12 21 L 3 12 C -3 3 8 -1 12 6 C 16 -1 27 3 21 12 Z"},
{"id":"venetian-blind","minFirmware":209,"name":"Jaloezie","category":"Deuren en ramen","path":"M 2 4 L 22 4 M 4 7 L 20 7 L 22 10 L 2 10 Z M 4 13 L 20 13 L 22 16 L 2 16 Z M 4 19 L 20 19 L 22 22 L 2 22 Z"},
{"id":"venetian-blind-closed","minFirmware":209,"name":"Jaloezie dicht","category":"Deuren en ramen","path":"M 2 4 L 22 4 M 4 7 L 20 7 L 20 22 L 4 22 Z M 4 12 L 20 12 M 4 17 L 20 17"},
{"id":"roller-shade","minFirmware":209,"name":"Rolgordijn","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 20 3 L 20 15 L 4 15 Z M 3 15 L 21 15 M 12 15 L 12 19 M 11 20 C 11 18.7 13 18.7 13 20 C 13 21.3 11 21.3 11 20 Z"},
{"id":"roller-shade-closed","minFirmware":209,"name":"Rolgordijn dicht","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 20 3 L 20 20 L 4 20 Z M 3 20 L 21 20 M 12 20 L 12 22"},
{"id":"window-covering","minFirmware":209,"name":"Raambekleding","category":"Deuren en ramen","path":"M 3 3 L 21 3 L 21 21 L 3 21 Z M 3 11 L 21 11 M 12 11 L 12 21 M 6 6 L 18 6 M 6 8.5 L 18 8.5"},
{"id":"window-covering-closed","minFirmware":209,"name":"Raambekleding dicht","category":"Deuren en ramen","path":"M 3 3 L 21 3 L 21 21 L 3 21 Z M 6 6 L 18 6 M 6 9 L 18 9 M 6 12 L 18 12 M 6 15 L 18 15 M 6 18 L 18 18"},
{"id":"cover-half","minFirmware":209,"name":"Half open","category":"Deuren en ramen","path":"M 4 4 L 20 4 L 20 20 L 4 20 Z M 12 4 L 12 20 M 7 6.5 L 7 17.5 M 9.5 6.5 L 9.5 17.5"},
{"id":"door-open","name":"Deur open","category":"Deuren en ramen","path":"M 3 22 L 21 22 M 5 22 L 5 2 L 19 2 L 19 22 M 5 2 L 14 5 L 14 22 L 5 22 M 10 12 L 10 14"},
{"id":"door-closed","name":"Deur dicht","category":"Deuren en ramen","path":"M 3 22 L 21 22 M 5 22 L 5 2 L 19 2 L 19 22 M 8 5 L 16 5 L 16 19 L 8 19 Z M 13 12 L 14 12"},
{"id":"window-open","name":"Raam open","category":"Deuren en ramen","path":"M 3 4 L 21 4 L 21 20 L 3 20 Z M 6 6 L 15 9 L 15 17 L 6 18 Z M 6 12 L 15 13 M 12 14 L 12 15 M 1 22 L 23 22"},
{"id":"window-closed","name":"Raam dicht","category":"Deuren en ramen","path":"M 3 4 L 21 4 L 21 20 L 3 20 Z M 6 7 L 18 7 L 18 17 L 6 17 Z M 6 12 L 18 12 M 15 14 L 15 15 M 1 22 L 23 22"},
{"id":"shutter-fully-open","minFirmware":211,"legacyId":"window-open","name":"Rolluik volledig open","category":"Deuren en ramen","path":"M 3 22 L 3 2 L 21 2 L 21 22 M 2 22 L 22 22 M 3 5 L 21 5"},
{"id":"shutter-open","name":"Rolluik half open","category":"Deuren en ramen","path":"M 3 22 L 3 2 L 21 2 L 21 22 M 2 22 L 22 22 M 3 5 L 21 5 M 3 8 L 21 8 M 3 11 L 21 11 M 10 8 L 10 10 L 14 10 L 14 8"},
{"id":"shutter-closed","name":"Rolluik dicht / shutter dicht","category":"Deuren en ramen","path":"M 3 22 L 3 2 L 21 2 L 21 22 M 2 22 L 22 22 M 3 5 L 21 5 M 3 8 L 21 8 M 3 11 L 21 11 M 3 14 L 21 14 M 3 17 L 21 17 M 3 20 L 21 20 M 10 18 L 10 20 L 14 20 L 14 18"},
{"id":"curtains-quarter","minFirmware":374,"name":"Gordijnen kwart open","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 4 5 M 20 3 L 20 5 M 3 6 L 10 6 L 10 22 L 3 22 Z M 21 6 L 14 6 L 14 22 L 21 22 Z M 6 8 L 6 20 M 18 8 L 18 20"},
{"id":"curtains-half","minFirmware":374,"name":"Gordijnen half open","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 4 5 M 20 3 L 20 5 M 3 6 L 8 6 L 8 22 L 3 22 Z M 21 6 L 16 6 L 16 22 L 21 22 Z M 6 8 L 6 20 M 18 8 L 18 20"},
{"id":"curtains-three-quarter","minFirmware":374,"name":"Gordijnen driekwart open","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 4 5 M 20 3 L 20 5 M 3 6 L 5.5 6 L 5.5 22 L 3 22 Z M 21 6 L 18.5 6 L 18.5 22 L 21 22 Z"},
{"id":"shutter-quarter","minFirmware":374,"name":"Rolluik kwart open","category":"Deuren en ramen","path":"M 3 22 L 3 2 L 21 2 L 21 22 M 2 22 L 22 22 M 3 5 L 21 5 M 3 8 L 21 8 M 3 11 L 21 11 M 3 14 L 21 14 M 3 17 L 21 17 M 10 14 L 10 16 L 14 16 L 14 14"},
{"id":"awning-quarter","minFirmware":374,"name":"Zonwering kwart uit","category":"Deuren en ramen","path":"M 4 3 L 4 21 M 4 4 L 20 4 M 5 5 L 19 5 L 21 7.5 L 7 7.5 Z M 7 7.5 L 7 9.5 L 21 9.5 L 21 7.5 M 9 5 L 11 7.5 M 14 5 L 16 7.5 M 5 14.5 L 13 9.5"},
{"id":"roller-shade-quarter","minFirmware":374,"name":"Rolgordijn kwart open","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 20 3 L 20 17 L 4 17 Z M 3 17 L 21 17 M 12 17 L 12 20 M 11 21 C 11 19.7 13 19.7 13 21 C 13 22.3 11 22.3 11 21 Z"},
{"id":"shutter-three-quarter","minFirmware":374,"name":"Rolluik driekwart open","category":"Deuren en ramen","path":"M 3 22 L 3 2 L 21 2 L 21 22 M 2 22 L 22 22 M 3 7 L 21 7 M 10 4 L 10 6 L 14 6 L 14 4"},
{"id":"awning-three-quarter","minFirmware":374,"name":"Zonwering driekwart uit","category":"Deuren en ramen","path":"M 4 3 L 4 21 M 4 4 L 20 4 M 5 5 L 19 5 L 21 13 L 7 13 Z M 7 13 L 7 15 L 21 15 L 21 13 M 9 5 L 11 13 M 14 5 L 16 13 M 5 20 L 13 15"},
{"id":"roller-shade-three-quarter","minFirmware":374,"name":"Rolgordijn driekwart open","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 20 3 L 20 7 L 4 7 Z M 3 7 L 21 7 M 12 7 L 12 10 M 11 11 C 11 9.7 13 9.7 13 11 C 13 12.3 11 12.3 11 11 Z"},
{"id":"curtains-open","name":"Gordijnen open","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 4 5 M 20 3 L 20 5 M 3 6 L 10 6 C 10 10 9 12 6 14 L 8 22 L 3 22 Z M 21 6 L 14 6 C 14 10 15 12 18 14 L 16 22 L 21 22 Z M 3 14 L 6 14 M 18 14 L 21 14"},
{"id":"curtains-closed","name":"Gordijnen dicht","category":"Deuren en ramen","path":"M 2 3 L 22 3 M 4 3 L 4 5 M 20 3 L 20 5 M 3 6 L 21 6 L 21 22 L 3 22 Z M 12 6 L 12 22 M 6 8 L 6 20 M 9 8 L 9 20 M 15 8 L 15 20 M 18 8 L 18 20"},
{"id":"charging-start","name":"Laden starten","category":"Stroom","path":"M 2 22 L 2 3 L 12 3 L 12 22 M 1 22 L 13 22 M 5 6 L 9 6 L 9 10 L 5 10 Z M 5 14 L 7 12 L 6 16 L 9 16 L 7 19 M 16 10 L 22 15 L 16 20 Z"},
{"id":"charging-stop","name":"Laden stoppen","category":"Stroom","path":"M 2 22 L 2 3 L 12 3 L 12 22 M 1 22 L 13 22 M 5 6 L 9 6 L 9 10 L 5 10 Z M 5 14 L 7 12 L 6 16 L 9 16 L 7 19 M 16 11 L 22 11 L 22 19 L 16 19 Z"},
{"id":"music-off","name":"Muziek uit","category":"Media","path":"M 9 17 L 9 5 L 21 3 L 21 15 M 9 5 L 9 10 L 21 8 M 9 17 C 9 21 2 21 2 18 C 2 15 9 14 9 17 M 21 15 C 21 19 14 19 14 16 C 14 13 21 12 21 15 M 3 3 L 21 21"},
{"id":"bulb-on","name":"Lamp aan","category":"Verlichting","path":"M 12 4.5 L 10.25 4.8 L 8.78 5.7 L 7.66 7.13 L 7.1 8.85 L 7.1 10.5 L 7.59 12 L 8.5 13.35 L 9.55 14.63 L 9.9 15.75 L 14.1 15.75 L 14.45 14.63 L 15.5 13.35 L 16.41 12 L 16.9 10.5 L 16.9 8.85 L 16.34 7.13 L 15.22 5.7 L 13.75 4.8 Z M 9.9 16.88 L 14.1 16.88 L 14.1 18.38 L 9.9 18.38 Z M 10.6 19.5 L 13.4 19.5 L 13.4 20.25 L 10.6 20.25 Z M 11.2 1 L 12.8 1 L 12.8 3 L 11.2 3 Z M 3 3.5 L 4.2 2.4 L 6 4.2 L 4.9 5.3 Z M 19.8 2.4 L 21 3.5 L 19.1 5.3 L 18 4.2 Z M 1 8.2 L 4 8.2 L 4 9.8 L 1 9.8 Z M 20 8.2 L 23 8.2 L 23 9.8 L 20 9.8 Z","solid":true},
{"id":"awning-half","name":"Zonwering half uit","category":"Deuren en ramen","path":"M 4 3 L 4 21 M 4 4 L 20 4 M 5 5 L 19 5 L 21 10 L 7 10 Z M 7 10 L 7 12 L 21 12 L 21 10 M 9 5 L 11 10 M 14 5 L 16 10 M 5 17 L 13 12"},
{"id":"awning-retracted","name":"Zonwering ingetrokken","category":"Deuren en ramen","path":"M 4 3 L 4 21 M 4 4 L 20 4 M 5 5 L 20 5 M 5 7 L 20 7"},
{"id":"alarm-active","name":"Alarm actief","category":"Huis en beveiliging","path":"M 5 16 L 18 18 L 17 14 L 18 9 C 18.5 6 16.5 4 13.5 3.5 C 10.5 3 8 5 7.5 8 L 7 13 Z M 10 21 L 13 21 M 14 1 L 13.5 3.5 M 2 6 L 1 10 M 22 8 L 23 12 M 2 2 L 4 4 M 21 3 L 23 1"},
{"id":"thunderstorm","name":"Onweer","category":"Weer","path":"M 6 14 C 3.5 14 2 12.5 2 10 C 2 7.5 4 6 6.5 6 C 8 1 15 1 17 6 C 20 5.5 22 7.5 22 10 C 22 12.5 20 14 18 14 Z M 12 15 L 9 19 L 13 19 L 11 23 M 5 17 L 4 20 M 19 17 L 18 20"},
{"id":"cloud-snow","name":"Sneeuwbuien","category":"Weer","path":"M 6 14 C 3.5 14 2 12.5 2 10 C 2 7.5 4 6 6.5 6 C 8 1 15 1 17 6 C 20 5.5 22 7.5 22 10 C 22 12.5 20 14 18 14 Z M 5.4 19 L 8.6 19 M 6.2 17.6 L 7.8 20.4 M 6.2 20.4 L 7.8 17.6 M 15.4 19 L 18.6 19 M 16.2 17.6 L 17.8 20.4 M 16.2 20.4 L 17.8 17.6"},
{"id":"sleet","name":"Natte sneeuw","category":"Weer","path":"M 6 14 C 3.5 14 2 12.5 2 10 C 2 7.5 4 6 6.5 6 C 8 1 15 1 17 6 C 20 5.5 22 7.5 22 10 C 22 12.5 20 14 18 14 Z M 5.4 19 L 8.6 19 M 6.2 17.6 L 7.8 20.4 M 6.2 20.4 L 7.8 17.6 M 15 17 L 14 21 M 20 17 L 19 21"},
{"id":"hail","name":"Hagel","category":"Weer","path":"M 6 14 C 3.5 14 2 12.5 2 10 C 2 7.5 4 6 6.5 6 C 8 1 15 1 17 6 C 20 5.5 22 7.5 22 10 C 22 12.5 20 14 18 14 Z M 5 18 L 6 18 L 6 19 L 5 19 Z M 11 20 L 12 20 L 12 21 L 11 21 Z M 17 18 L 18 18 L 18 19 L 17 19 Z"},
{"id":"fog","name":"Mist","category":"Weer","path":"M 6 14 C 3.5 14 2 12.5 2 10 C 2 7.5 4 6 6.5 6 C 8 1 15 1 17 6 C 20 5.5 22 7.5 22 10 C 22 12.5 20 14 18 14 Z M 3 18 L 21 18 M 5 22 L 19 22"},
{"id":"partly-cloudy","name":"Halfbewolkt","category":"Weer","path":"M 4 10 C 1 5 6 1 10 3 C 12 4 13 6 12 8 M 7 1 L 7 2 M 1 3 L 2 4 M 1 9 L 2 9 M 13 2 L 12 3 M 8 20 C 3 20 3 13 8 13 C 9 7 17 7 19 13 C 24 13 24 20 19 20 Z"},
{"id":"rain-heavy","name":"Zware regen","category":"Weer","path":"M 6 14 C 3.5 14 2 12.5 2 10 C 2 7.5 4 6 6.5 6 C 8 1 15 1 17 6 C 20 5.5 22 7.5 22 10 C 22 12.5 20 14 18 14 Z M 6 17 L 4 22 M 11 17 L 9 22 M 16 17 L 14 22 M 21 17 L 19 22"},
{"id":"radio","name":"Radio aan","category":"Media","path":"M 3 7 L 21 7 L 21 21 L 3 21 Z M 5 4 L 18 2 M 6 10 L 18 10 M 10.5 16 C 10.5 17.38 9.38 18.5 8 18.5 C 6.62 18.5 5.5 17.38 5.5 16 C 5.5 14.62 6.62 13.5 8 13.5 C 9.38 13.5 10.5 14.62 10.5 16 Z M 15 14 L 18 14 M 15 17 L 18 17"},
{"id":"radio-off","name":"Radio uit","category":"Media","path":"M 3 7 L 21 7 L 21 21 L 3 21 Z M 5 4 L 18 2 M 6 10 L 18 10 M 10.5 16 C 10.5 17.38 9.38 18.5 8 18.5 C 6.62 18.5 5.5 17.38 5.5 16 C 5.5 14.62 6.62 13.5 8 13.5 C 9.38 13.5 10.5 14.62 10.5 16 Z M 15 14 L 18 14 M 15 17 L 18 17 M 3 3 L 21 21"},
{"id":"speaker","name":"Luidspreker aan","category":"Media","path":"M 5 2 L 19 2 L 19 22 L 5 22 Z M 16 15 C 16 17.21 14.21 19 12 19 C 9.79 19 8 17.21 8 15 C 8 12.79 9.79 11 12 11 C 14.21 11 16 12.79 16 15 Z M 13 6 C 13 6.55 12.55 7 12 7 C 11.45 7 11 6.55 11 6 C 11 5.45 11.45 5 12 5 C 12.55 5 13 5.45 13 6 Z"},
{"id":"speaker-off","name":"Luidspreker uit","category":"Media","path":"M 5 2 L 19 2 L 19 22 L 5 22 Z M 16 15 C 16 17.21 14.21 19 12 19 C 9.79 19 8 17.21 8 15 C 8 12.79 9.79 11 12 11 C 14.21 11 16 12.79 16 15 Z M 13 6 C 13 6.55 12.55 7 12 7 C 11.45 7 11 6.55 11 6 C 11 5.45 11.45 5 12 5 C 12.55 5 13 5.45 13 6 Z M 3 3 L 21 21"},
{"id":"airco","name":"Airco aan","category":"Klimaat","path":"M 3 3 L 21 3 L 21 12 L 3 12 Z M 3 9 L 21 9 M 6 6 L 7 6 M 17 12 L 17 14 C 17 16 20 16 20 18 M 7 12 L 7 14 C 7 16 4 16 4 18 M 12 12 L 12 21"},
{"id":"airco-off","name":"Airco uit","category":"Klimaat","path":"M 3 3 L 21 3 L 21 12 L 3 12 Z M 3 9 L 21 9 M 6 6 L 7 6 M 17 12 L 17 14 C 17 16 20 16 20 18 M 7 12 L 7 14 C 7 16 4 16 4 18 M 12 12 L 12 21 M 3 3 L 21 21"},
{"id":"christmas-tree","name":"Kerstboom","category":"Verlichting","path":"M 12 2 L 6 9 L 9 9 L 4 15 L 8 15 L 3 21 L 21 21 L 16 15 L 20 15 L 15 9 L 18 9 Z M 12 21 L 12 23"},
{"id":"string-lights","name":"Kerstverlichting aan","category":"Verlichting","path":"M 2 3 C 8 9 16 9 22 3 M 5 6 L 5 10 M 12 8 L 12 12 M 19 6 L 19 10 M 3.5 10 L 6.5 10 L 6.5 14 L 3.5 14 Z M 10.5 12 L 13.5 12 L 13.5 16 L 10.5 16 Z M 17.5 10 L 20.5 10 L 20.5 14 L 17.5 14 Z"},
{"id":"string-lights-off","name":"Kerstverlichting uit","category":"Verlichting","path":"M 2 3 C 8 9 16 9 22 3 M 5 6 L 5 10 M 12 8 L 12 12 M 19 6 L 19 10 M 3.5 10 L 6.5 10 L 6.5 14 L 3.5 14 Z M 10.5 12 L 13.5 12 L 13.5 16 L 10.5 16 Z M 17.5 10 L 20.5 10 L 20.5 14 L 17.5 14 Z M 3 3 L 21 21"},
{"id":"robot-vacuum","name":"Robotstofzuiger","category":"Huis en beveiliging","path":"M 21 12 C 21 16.97 16.97 21 12 21 C 7.03 21 3 16.97 3 12 C 3 7.03 7.03 3 12 3 C 16.97 3 21 7.03 21 12 Z M 4 9 L 20 9 M 10 5 L 14 5 M 10 12 L 14 12 L 14 15 L 10 15 Z M 17 19 L 21 22 M 18 19 L 22 19"},
{"id":"robot-vacuum-off","name":"Robotstofzuiger uit","category":"Huis en beveiliging","path":"M 21 12 C 21 16.97 16.97 21 12 21 C 7.03 21 3 16.97 3 12 C 3 7.03 7.03 3 12 3 C 16.97 3 21 7.03 21 12 Z M 4 9 L 20 9 M 10 5 L 14 5 M 10 12 L 14 12 L 14 15 L 10 15 Z M 17 19 L 21 22 M 18 19 L 22 19 M 3 3 L 21 21"},
{"id":"robot-mower","name":"Grasmaairobot","category":"Tuin en water","path":"M 5 6 L 18 6 L 21 11 L 21 19 L 3 19 L 3 11 Z M 8 6 L 8 3 L 16 3 L 16 6 M 8 10 L 16 10 L 16 14 L 8 14 Z M 2 13 L 2 17 M 22 13 L 22 17 M 7 22 L 9 20 M 14 22 L 16 20"},
{"id":"robot-mower-off","name":"Grasmaairobot uit","category":"Tuin en water","path":"M 5 6 L 18 6 L 21 11 L 21 19 L 3 19 L 3 11 Z M 8 6 L 8 3 L 16 3 L 16 6 M 8 10 L 16 10 L 16 14 L 8 14 Z M 2 13 L 2 17 M 22 13 L 22 17 M 7 22 L 9 20 M 14 22 L 16 20 M 3 3 L 21 21"},
{"id":"plant","name":"Plant","category":"Tuin en water","path":"M 7 15 L 17 15 L 16 22 L 8 22 Z M 12 15 L 12 7 C 6 7 4 4 4 2 C 10 2 12 5 12 9 C 12 4 16 2 21 3 C 21 8 17 11 12 11"},
{"id":"faucet","name":"Waterkraan aan","category":"Tuin en water","path":"M 3 12 L 3 19 M 3 14 L 8 14 L 8 8 L 17 8 C 20 8 21 10 21 12 L 21 14 L 17 14 L 17 12 L 12 12 L 12 18 L 3 18 M 12 8 L 12 4 M 8 4 L 16 4 M 19 18 L 19 22"},
{"id":"faucet-off","name":"Waterkraan uit","category":"Tuin en water","path":"M 3 12 L 3 19 M 3 14 L 8 14 L 8 8 L 17 8 C 20 8 21 10 21 12 L 21 14 L 17 14 L 17 12 L 12 12 L 12 18 L 3 18 M 12 8 L 12 4 M 8 4 L 16 4 M 3 3 L 21 21"},
{"id":"sprinkler","name":"Beregening aan","category":"Tuin en water","path":"M 3 22 L 21 22 M 9 22 L 9 18 L 15 18 L 15 22 M 12 18 L 12 14 M 10 11 C 6 5 3 6 2 10 M 14 11 C 18 5 21 6 22 10 M 12 10 L 12 3 M 7 13 L 5 11 M 17 13 L 19 11"},
{"id":"sprinkler-off","name":"Beregening uit","category":"Tuin en water","path":"M 3 22 L 21 22 M 9 22 L 9 18 L 15 18 L 15 22 M 12 18 L 12 14 M 10 11 C 6 5 3 6 2 10 M 14 11 C 18 5 21 6 22 10 M 12 10 L 12 3 M 7 13 L 5 11 M 17 13 L 19 11 M 3 3 L 21 21"},
{"id":"internet","name":"Internet","category":"Netwerk","path":"M 21 12 C 21 16.97 16.97 21 12 21 C 7.03 21 3 16.97 3 12 C 3 7.03 7.03 3 12 3 C 16.97 3 21 7.03 21 12 Z M 3 12 L 21 12 M 5 6 L 19 6 M 5 18 L 19 18 M 12 3 C 6 8 6 16 12 21 C 18 16 18 8 12 3 Z"},
{"id":"internet-off","name":"Internet uit","category":"Netwerk","path":"M 21 12 C 21 16.97 16.97 21 12 21 C 7.03 21 3 16.97 3 12 C 3 7.03 7.03 3 12 3 C 16.97 3 21 7.03 21 12 Z M 3 12 L 21 12 M 5 6 L 19 6 M 5 18 L 19 18 M 12 3 C 6 8 6 16 12 21 C 18 16 18 8 12 3 Z M 3 3 L 21 21"},
{"id":"wifi","name":"Wifi","category":"Netwerk","path":"M 2 7 C 7 2 17 2 22 7 M 5 11 C 9 7 15 7 19 11 M 8 15 C 10 13 14 13 16 15 M 11 19 L 12 20 L 13 19"},
{"id":"wifi-off","name":"Wifi uit","category":"Netwerk","path":"M 2 7 C 7 2 17 2 22 7 M 5 11 C 9 7 15 7 19 11 M 8 15 C 10 13 14 13 16 15 M 11 19 L 12 20 L 13 19 M 3 3 L 21 21"},
{"id":"arrive-home","name":"Thuiskomen","category":"Scènes en routines","path":"M 10 11 L 15.571 5.5 C 16.129 4.95 16.871 4.95 17.429 5.5 L 23 11 L 23 20 C 23 21.1 22.164 22 21.143 22 L 11.857 22 C 10.836 22 10 21.1 10 20 Z M 18.1 12 C 18.1 12.884 17.384 13.6 16.5 13.6 C 15.616 13.6 14.9 12.884 14.9 12 C 14.9 11.116 15.616 10.4 16.5 10.4 C 17.384 10.4 18.1 11.116 18.1 12 Z M 13.5 20 L 13.5 18 C 13.5 14.5 19.5 14.5 19.5 18 L 19.5 20"},
{"id":"leave-home","name":"Weggaan","category":"Scènes en routines","path":"M 10 11 L 15.571 5.5 C 16.129 4.95 16.871 4.95 17.429 5.5 L 23 11 L 23 20 C 23 21.1 22.164 22 21.143 22 L 11.857 22 C 10.836 22 10 21.1 10 20 Z M 5.6 12 C 5.6 12.884 4.884 13.6 4 13.6 C 3.116 13.6 2.4 12.884 2.4 12 C 2.4 11.116 3.116 10.4 4 10.4 C 4.884 10.4 5.6 11.116 5.6 12 Z M 1 20 L 1 18 C 1 14.5 7 14.5 7 18 L 7 20"},
{"id":"bedtime","name":"Naar bed","category":"Scènes en routines","path":"M 3 8 L 3 21 M 3 18 L 21 18 L 21 21 M 3 14 L 21 14 L 21 18 M 5 10 L 9 10 L 9 14 L 5 14 Z M 16 1.5 C 12 1.5 11 6 14 8 C 17 10 20 7 20 5 C 17 7 14 5 16 1.5 Z"},
{"id":"wake-up","name":"Opgestaan","category":"Scènes en routines","path":"M 10 10 C 10 11.38 8.88 12.5 7.5 12.5 C 6.12 12.5 5 11.38 5 10 C 5 8.62 6.12 7.5 7.5 7.5 C 8.88 7.5 10 8.62 10 10 Z M 2 22 L 2 19 C 2 14 13 14 13 19 L 13 22 M 20 6.5 C 20 7.88 18.88 9 17.5 9 C 16.12 9 15 7.88 15 6.5 C 15 5.12 16.12 4 17.5 4 C 18.88 4 20 5.12 20 6.5 Z M 17.5 1 L 17.5 2 M 17.5 11 L 17.5 12 M 12 6.5 L 13 6.5 M 22 6.5 L 23 6.5 M 13.6 2.6 L 14.3 3.3 M 20.7 9.7 L 21.4 10.4 M 13.6 10.4 L 14.3 9.7 M 20.7 3.3 L 21.4 2.6"},
{"id":"good-morning","name":"Goedemorgen","category":"Scènes en routines","path":"M 2 16 L 22 16 M 6 16 C 6 8 18 8 18 16 M 12 3 L 12 6 M 3 6 L 5 8 M 21 6 L 19 8 M 2 12 L 4 12 M 20 12 L 22 12 M 5 20 L 19 20"},
{"id":"vacation","name":"Vakantie","category":"Scènes en routines","path":"M 3 7 L 21 7 L 21 21 L 3 21 Z M 8 7 L 8 3 L 16 3 L 16 7 M 7 7 L 7 21 M 17 7 L 17 21 M 10 13 L 14 13"},
{"id":"dinner","name":"Etenstijd","category":"Scènes en routines","path":"M 2 3 L 2 8 C 2 11 6 11 6 8 L 6 3 M 4 3 L 4 21 M 21 3 C 17 7 17 12 21 12 L 21 21 M 21 3 L 21 12 M 16 12 C 16 15 14.2 17 12 17 C 9.8 17 8 15 8 12 C 8 9 9.8 7 12 7 C 14.2 7 16 9 16 12 Z"},
{"id":"guests","name":"Bezoek","category":"Scènes en routines","path":"M 11 7 C 11 9.2 9.7 11 8 11 C 6.3 11 5 9.2 5 7 C 5 4.8 6.3 3 8 3 C 9.7 3 11 4.8 11 7 Z M 2 21 L 2 18 C 2 12 14 12 14 18 L 14 21 Z M 16 4 C 21 4 21 11 16 11 M 17 14 C 20 14 22 16 22 19 L 22 21 L 18 21"},
{"id":"solar-panels","name":"Zonnepanelen aan","category":"Stroom","path":"M 4 10 L 19 10 L 22 20 L 2 20 Z M 3 15 L 20.5 15 M 9 10 L 8 20 M 14 10 L 15 20 M 12 20 L 12 23 M 8 23 L 16 23 M 4 7 C 4 2 12 2 12 7 M 8 1 L 8 2 M 1 3 L 2.5 4.5 M 13.5 4 L 15 2.5"},
{"id":"solar-panels-off","name":"Zonnepanelen uit","category":"Stroom","path":"M 4 10 L 19 10 L 22 20 L 2 20 Z M 3 15 L 20.5 15 M 9 10 L 8 20 M 14 10 L 15 20 M 12 20 L 12 23 M 8 23 L 16 23 M 4 7 C 4 2 12 2 12 7 M 8 1 L 8 2 M 1 3 L 2.5 4.5 M 13.5 4 L 15 2.5 M 2 2 L 22 22"},
{"id":"battery-0","name":"Accu leeg","category":"Stroom","path":"M 2 5 L 21 5 L 21 19 L 2 19 Z M 3.8 6.8 L 3.8 17.2 L 19.2 17.2 L 19.2 6.8 Z M 21 9 L 23 9 L 23 15 L 21 15 Z","solid":true},
{"id":"battery-25","name":"Accu 25%","category":"Stroom","path":"M 2 5 L 21 5 L 21 19 L 2 19 Z M 3.8 6.8 L 3.8 17.2 L 19.2 17.2 L 19.2 6.8 Z M 21 9 L 23 9 L 23 15 L 21 15 Z M 5 8.5 L 7.2 8.5 L 7.2 15.5 L 5 15.5 Z","solid":true},
{"id":"battery-50","name":"Accu 50%","category":"Stroom","path":"M 2 5 L 21 5 L 21 19 L 2 19 Z M 3.8 6.8 L 3.8 17.2 L 19.2 17.2 L 19.2 6.8 Z M 21 9 L 23 9 L 23 15 L 21 15 Z M 5 8.5 L 7.2 8.5 L 7.2 15.5 L 5 15.5 Z M 8.6 8.5 L 10.8 8.5 L 10.8 15.5 L 8.6 15.5 Z","solid":true},
{"id":"battery-75","name":"Accu 75%","category":"Stroom","path":"M 2 5 L 21 5 L 21 19 L 2 19 Z M 3.8 6.8 L 3.8 17.2 L 19.2 17.2 L 19.2 6.8 Z M 21 9 L 23 9 L 23 15 L 21 15 Z M 5 8.5 L 7.2 8.5 L 7.2 15.5 L 5 15.5 Z M 8.6 8.5 L 10.8 8.5 L 10.8 15.5 L 8.6 15.5 Z M 12.2 8.5 L 14.4 8.5 L 14.4 15.5 L 12.2 15.5 Z","solid":true},
{"id":"battery-100","name":"Accu vol","category":"Stroom","path":"M 2 5 L 21 5 L 21 19 L 2 19 Z M 3.8 6.8 L 3.8 17.2 L 19.2 17.2 L 19.2 6.8 Z M 21 9 L 23 9 L 23 15 L 21 15 Z M 5 8.5 L 7.2 8.5 L 7.2 15.5 L 5 15.5 Z M 8.6 8.5 L 10.8 8.5 L 10.8 15.5 L 8.6 15.5 Z M 12.2 8.5 L 14.4 8.5 L 14.4 15.5 L 12.2 15.5 Z M 15.8 8.5 L 18 8.5 L 18 15.5 L 15.8 15.5 Z","solid":true},
{"id":"battery-charging","name":"Accu opladen","category":"Stroom","path":"M 2 6 L 20 6 L 20 18 L 2 18 Z M 20 10 L 23 10 L 23 14 L 20 14 M 5 9 L 5 15 M 17 12 L 9 12 M 12 9 L 9 12 L 12 15"},
{"id":"battery-discharging","name":"Accu ontladen","category":"Stroom","path":"M 2 6 L 20 6 L 20 18 L 2 18 Z M 20 10 L 23 10 L 23 14 L 20 14 M 5 9 L 5 15 M 9 12 L 17 12 M 14 9 L 17 12 L 14 15"},
{"id":"battery-idle","name":"Accu in rust","category":"Stroom","path":"M 2 3 L 21 3 L 21 14 L 2 14 Z M 21 6 L 23 6 L 23 11 L 21 11 M 9 18 L 9 22 M 15 18 L 15 22"},
{"id":"battery-disabled","name":"Accu uitgeschakeld","category":"Stroom","path":"M 2 3 L 21 3 L 21 14 L 2 14 Z M 21 6 L 23 6 L 23 11 L 21 11 M 2 2 L 22 22"},
  saturationIcon('color-saturation', 'Kleurverzadiging'),
  saturationIcon('color-saturation-down', 'Minder kleurverzadiging', 'M 17.5 25 L 28.5 25'),
  saturationIcon('color-saturation-up', 'Meer kleurverzadiging', 'M 17.5 25 L 28.5 25 M 23 19.5 L 23 30.5'),
  {id:'color-hue',name:'Kleurtoon',category:'Verlichting',minFirmware:172,artwork:
    filledDot(10,24,6,'#FF5358')+filledDot(24,24,6,'#5BE37D')+filledDot(38,24,6,'#56A8FF')},
  ...weatherIcons, ...interiorIcons,
  {id:'sync',name:'Synchroniseren',category:'Navigatie',path:'M 3 11 C 3.6 6.7 7.2 4 11.8 4 C 15.5 4 18.5 6 20 9 M 20 4 L 20 9 L 15 9 M 21 13 C 20.4 17.3 16.8 20 12.2 20 C 8.5 20 5.5 18 4 15 M 4 20 L 4 15 L 9 15'},
  ...bundledIcons,
];
const bundledAliases=new Map(bundledIcons.map(icon=>[icon.legacyId,icon]));
// Keep the existing catalogue views backed by the same selectable entries.
const statusDot=items.find(icon=>icon.id==='status-dot');
const templateIcons=items.filter(icon=>icon.raster&&icon!==statusDot);
const audioGroupLink={id:'audio-link',name:'Audiogroep',category:'Media',path:'M 10 13.5 L 14 9.5 M 8.5 9.5 L 6 12 A 4 4 0 0 0 11.7 17.7 L 14.2 15.2 M 9.8 8.8 L 12.3 6.3 A 4 4 0 0 1 18 12 L 15.5 14.5'};
const audioGroupUnlink={...audioGroupLink,id:'audio-unlink',name:'Audiogroep ontkoppelen',
 legacyId:audioGroupLink.id,minFirmware:339,path:audioGroupLink.path+' M 4 4 L 20 20'};
items.push(audioGroupLink,audioGroupUnlink);
return {items,bundledAliases,statusDot,templateIcons,audioGroupLink,audioGroupUnlink};
});
