/* Original Button+ Studio vectors, GPL-3.0. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WeatherIcons = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  const yellow = '#FFD35C', amber = '#FFAC39';
  const ice = '#C4EDFF', blue = '#61C1FF', pale = '#D7E4EF';
  const coral = '#FF8278', teal = '#93E8DD', violet = '#C6A5FF', dark = '#253253';
  const cloudShape = 'M 11 27 C 6 27 3 24 3 20 C 3 16 6 13 10 13 C 12 7 17 4 23 5 C 28 5 32 8 34 13 C 40 12 45 15 45 20 C 45 24 42 27 37 27 Z';
  const cloudBase = 'M 3 20 C 5 23 8 23 12 23 L 36 23 C 40 23 43 22 45 20 C 45 24 42 27 37 27 L 11 27 C 6 27 3 24 3 20 Z';
  function path(d, fill) {
    return '<path d="' + d + '" fill="' + fill + '"/>';
  }
  function stroke(d, color, width) {
    return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="round"/>';
  }
  function disc(x, y, radius, color) {
    const curve = radius * 0.55;
    return path(`M ${x+radius} ${y} C ${x+radius} ${y+curve} ${x+curve} ${y+radius} ${x} ${y+radius} C ${x-curve} ${y+radius} ${x-radius} ${y+curve} ${x-radius} ${y} C ${x-radius} ${y-curve} ${x-curve} ${y-radius} ${x} ${y-radius} C ${x+curve} ${y-radius} ${x+radius} ${y-curve} ${x+radius} ${y} Z`, color);
  }
  function group(parts, transform) {
    return '<g transform="' + transform + '">' + parts + '</g>';
  }
  const sun = stroke('M 24 4 L 24 10 M 24 38 L 24 44 M 4 24 L 10 24 M 38 24 L 44 24 M 10 10 L 14 14 M 34 34 L 38 38 M 10 38 L 14 34 M 34 14 L 38 10', amber, 3) +
    disc(24, 24, 10, yellow);
  const moon = path('M 32 4 C 25 7 21 14 22 21 C 23 28 30 33 38 32 C 34 39 25 43 17 39 C 8 35 5 24 9 16 C 13 8 22 3 32 4 Z', ice) +
    path('M 38 7 L 40 12 L 45 14 L 40 16 L 38 21 L 36 16 L 31 14 L 36 12 Z', yellow);
  const cloud = (color, shade) => path(cloudShape, color) + path(cloudBase, shade);
  const whiteCloud = cloud('#F4F8FC', '#C8D8E7');
  const greyCloud = cloud('#B3C3D3', '#899EB6');
  const rainCloud = cloud('#8099B6', '#5B7393');
  const stormCloud = cloud('#697D9E', '#455876');
  const lightning = path('M 25 25 L 16 36 L 23 36 L 20 46 L 33 32 L 26 32 L 30 25 Z', yellow);
  const rain = (d, weight = 2.6) => stroke(d, blue, weight);
  const flake = (x, y, radius, color = ice) => {
    const dx = radius * 0.86, dy = radius / 2;
    return stroke(`M ${x} ${y-radius} L ${x} ${y+radius} M ${x-dx} ${y-dy} L ${x+dx} ${y+dy} M ${x-dx} ${y+dy} L ${x+dx} ${y-dy}`, color, 2);
  };
  const item = (id, name, artwork, minFirmware) => Object.freeze({
    id: 'weather-' + id, name, category: 'Weer in kleur', artwork, minFirmware,
  });
  const reading = (id, name, artwork) => item(id, name, artwork, 129);
  const horizon = path('M 10 31 C 10 23 16 17 24 17 C 32 17 38 23 38 31 Z', yellow) +
    stroke('M 4 32 L 44 32 M 6 17 L 11 21 M 42 17 L 37 21', amber, 3);
  return Object.freeze([
    item('clear-day', 'Zonnig', sun),
    item('clear-night', 'Heldere nacht', moon),
    item('mostly-sunny', 'Overwegend zonnig', group(sun, 'translate(0 0) scale(0.86)') +
      group(whiteCloud, 'translate(15 22) scale(0.67)')),
    item('partly-cloudy', 'Halfbewolkt', group(sun, 'translate(0 0) scale(0.72)') +
      group(whiteCloud, 'translate(5 12) scale(0.94)')),
    item('partly-cloudy-night', 'Halfbewolkte nacht', group(moon, 'translate(2 0) scale(0.76)') +
      group(whiteCloud, 'translate(5 12) scale(0.94)')),
    item('mostly-cloudy', 'Overwegend bewolkt', group(greyCloud, 'translate(0 6) scale(0.84)') +
      group(whiteCloud, 'translate(8 14) scale(0.87)')),
    item('overcast', 'Zwaarbewolkt', group(greyCloud, 'translate(0 4) scale(0.87)') +
      group(stormCloud, 'translate(6 14) scale(0.92)')),
    item('drizzle', 'Motregen', whiteCloud + rain('M 16 33 L 15 35 M 27 33 L 26 35 M 37 33 L 36 35')),
    item('showers', 'Buien met opklaringen', group(sun, 'translate(0 0) scale(0.68)') +
      group(whiteCloud, 'translate(5 9) scale(0.94)') + rain('M 17 38 L 15 44 M 28 38 L 26 44 M 39 38 L 37 44')),
    item('rain', 'Regen', rainCloud + rain('M 14 32 L 11 39 M 25 32 L 22 39 M 36 32 L 33 39', 3)),
    item('heavy-rain', 'Zware regen', stormCloud + rain('M 13 31 L 7 45 M 22 31 L 16 45 M 31 31 L 25 45 M 40 31 L 34 45', 3.2)),
    item('freezing-rain', 'IJzel', greyCloud + rain('M 13 31 L 10 38 M 25 31 L 22 38 M 37 31 L 34 38') +
      stroke('M 7 44 L 39 44', ice, 2.6)),
    item('sleet', 'Natte sneeuw', greyCloud + rain('M 12 33 L 9 40 M 37 33 L 34 40') + flake(23, 37, 5)),
    item('snow', 'Sneeuw', greyCloud + flake(16, 36, 5) + flake(32, 36, 5)),
    item('heavy-snow', 'Zware sneeuwval', stormCloud + flake(10, 34, 4) + flake(24, 34, 4) +
      flake(38, 34, 4) + flake(17, 42, 4) + flake(31, 42, 4)),
    item('hail', 'Hagel', stormCloud + disc(12, 33, 2.5, ice) + disc(24, 33, 2.5, ice) +
      disc(36, 33, 2.5, ice) + disc(18, 42, 2.5, pale) + disc(30, 42, 2.5, pale)),
    item('thunderstorm', 'Onweer', stormCloud + lightning),
    item('thunderstorm-rain', 'Onweer met zware regen', stormCloud +
      rain('M 11 31 L 6 44 M 40 31 L 35 44', 3) + lightning),
    item('fog', 'Mist', group(greyCloud, 'translate(3 2) scale(0.88)') +
      stroke('M 7 30 L 41 30 M 4 37 L 36 37 M 12 44 L 43 44', pale, 2.8)),
    item('wind', 'Harde wind', stroke('M 5 17 L 30 17 C 38 17 38 7 32 7 C 29 7 27 9 27 11 M 3 25 L 39 25 C 46 25 46 34 39 34 C 36 34 34 32 34 30', '#93E8DD', 3) +
      stroke('M 8 33 L 22 33 C 29 33 29 42 22 42 C 20 42 18 40 18 38', '#6DBDDC', 3)),
    reading('uv-index', 'UV-index', group(sun, 'translate(10 0) scale(0.58)') +
      stroke('M 8 29 L 8 38 C 8 45 20 45 20 38 L 20 29 M 27 29 L 33 43 L 40 29', violet, 4)),
    reading('wind-speed', 'Windkracht', stroke('M 9 10 L 9 43 M 4 43 L 15 43', pale, 3.5) +
      path('M 12 11 L 44 17 L 43 23 L 12 30 Z', coral) +
      path('M 20 12.5 L 25 13.5 L 25 27 L 20 28 Z M 33 15 L 37 16 L 37 24 L 33 25 Z', ice)),
    reading('wind-direction', 'Windrichting', disc(24, 24, 20, pale) + disc(24, 24, 16, dark) +
      path('M 34 12 L 28 28 L 20 20 Z', coral) + path('M 14 36 L 20 20 L 28 28 Z', teal)),
    reading('wind-gusts', 'Windstoten', stroke('M 4 17 L 29 17 C 39 17 39 5 32 5 C 29 5 27 7 27 10 M 5 27 L 40 27', teal, 4) +
      stroke('M 13 38 L 43 38 M 35 32 L 43 38 L 35 44', amber, 4)),
    reading('humidity', 'Luchtvochtigheid',
      path('M 24 3 C 30 12 41 23 41 31 C 41 42 32 46 24 46 C 14 46 7 40 7 31 C 7 22 18 12 24 3 Z', blue) +
      stroke('M 18 36 L 30 22', dark, 3.2) + disc(18, 23, 3, dark) + disc(30, 35, 3, dark)),
    reading('pressure', 'Luchtdruk', disc(24, 25, 20, blue) + disc(24, 25, 16, dark) +
      stroke('M 12 29 L 12 27 M 16 18 L 18 20 M 24 14 L 24 17 M 31 16 L 30 18 M 36 26 L 36 29', pale, 2.7) +
      stroke('M 24 29 L 32 21', amber, 3.5) + disc(24, 29, 3, amber)),
    reading('visibility', 'Zichtafstand',
      path('M 2 24 C 7 15 15 10 24 10 C 33 10 41 15 46 24 C 41 33 33 38 24 38 C 15 38 7 33 2 24 Z', ice) +
      disc(24, 24, 11, teal) + disc(24, 24, 6, dark) + disc(27, 21, 2, ice)),
    reading('rain-chance', 'Neerslagkans',
      path('M 4 26 C 4 14 13 8 24 8 C 35 8 44 14 44 26 Z', blue) +
      path('M 13 26 C 13 16 18 8 24 8 C 30 8 35 16 35 26 Z', ice) +
      stroke('M 24 4 L 24 8 M 24 26 L 24 37 C 24 45 35 45 35 37', amber, 3.3)),
    reading('rainfall', 'Neerslaghoeveelheid',
      path('M 13 28 L 35 28 L 33 39 L 15 39 Z', blue) +
      stroke('M 9 21 L 13 43 L 35 43 L 39 21 M 28 25 L 35 25 M 27 34 L 34 34', ice, 3.4) +
      rain('M 20 6 L 17 12 M 30 9 L 27 15', 3.6)),
    reading('sunrise', 'Zonsopkomst', horizon +
      stroke('M 24 27 L 24 7 M 17 14 L 24 7 L 31 14', ice, 3.4)),
    reading('sunset', 'Zonsondergang', horizon +
      stroke('M 24 5 L 24 27 M 17 20 L 24 27 L 31 20', coral, 3.4)),
  ]);
});
