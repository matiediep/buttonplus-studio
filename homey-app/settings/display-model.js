/* Shared by the firmware compiler and every browser preview. */
(function(root, factory) {
  const model = factory(typeof module === 'object' && module.exports ? require('./weather-templates') : root.WeatherTemplates,
    typeof module === 'object' && module.exports ? require('./background-assets') : root.BackgroundAssets,
    typeof module === 'object' && module.exports ? require('./studio-language') : root.StudioLanguage);
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.DisplayModel = model;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(WeatherTemplates, BackgroundAssets, StudioLanguage) {
  'use strict';
  // Keep the order stable. These indices are the panel wire codes.
  const fitModes=['shrink','wrap','wrapShrink','ellipsis'];
  // Set defaults only on newly assigned fields. Saved designs keep legacy layout.
  function defaultTextFit(type) {
    return {mode:type==='number'?'shrink':type==='fixed'?'wrap':type==='label'?'ellipsis':'wrapShrink'};
  }
  // Validate imported designs before preview or placement.
  function validFit(fit) {
    return fit===undefined || Boolean(fit && fitModes.includes(fit.mode) &&
      [0,2,3,4].includes(fit.lines??0) && Number.isInteger(fit.min??12) &&
      (fit.min??12)>=1 && (fit.min??12)<=320);
  }
  // Mirror the panel's greedy word wrapping and bounded search for a uniform size.
  function fitTextRows(value,width,height,pixels,fit,measure) {
    if(width<1||height<1)return {size:1,lines:[],complete:false};
    const wrap=['wrap','wrapShrink'].includes(fit.mode);
    const available=width>4?width-4:width;
    const preferred=pixels==='auto'?(wrap?24:height):pixels;
    let high=Math.min(height,preferred);
    let low=['shrink','wrapShrink'].includes(fit.mode)?Math.min(high,fit.min??12):high;
    // Keep explicit line breaks and split only words too wide for an empty row.
    function arrange(size){
      const limit=wrap?Math.min(fit.lines||Infinity,Math.floor(height/size)):1;
      const lines=[];
      let rest=String(value);
      for(;;){
        const paragraph=rest.split('\n',1)[0];
        const chars=Array.from(paragraph);
        // Binary search over code points to keep long live values inexpensive.
        function prefix(dots,max){
          let a=0,b=max;
          while(a<b){
            const mid=Math.ceil((a+b)/2);
            const ink=measure(chars.slice(0,mid).join('')+dots,size);
            if(ink.width<=available&&ink.height<=size)a=mid;
            else b=mid-1;
          }
          return chars.slice(0,a).join('');
        }
        let line=prefix('',chars.length);
        if(line===rest)return {size,lines:[...lines,line],complete:true};
        if(lines.length+1>=limit||(!line&&paragraph))
          return {size,lines:[...lines,prefix('…',Array.from(line).length)+'…'],complete:false};
        if(line===paragraph)rest=rest.slice(line.length+1);
        else{
          if(rest[line.length]!==' '&&line.lastIndexOf(' ')>0)line=line.slice(0,line.lastIndexOf(' '));
          rest=rest.slice(line.length).replace(/^ +/,'');
          if(!rest)return {size,lines:[...lines,line],complete:true};
        }
        lines.push(line);
      }
    }
    while(low<high){
      const mid=Math.ceil((low+high)/2);
      if(arrange(mid).complete)low=mid;
      else high=mid-1;
    }
    return arrange(low);
  }
  const WIDTH = 320, HEIGHT = 240;
  // Discrete firmware choices, as exposed by the existing Homey configurator.
  // These preview metrics approximate the firmware's bitmap fonts; they are
  // scaled with the LCD, never with the surrounding webpage's font size.
  const FONTS = [
    {id:1,name:'1 · Klein',value:18,label:14,unit:10,wrap:true},
    {id:2,name:'2 · Normaal',value:35,label:14,unit:10,wrap:true},
    {id:3,name:'3 · Groot',value:45,label:14,unit:10,wrap:true},
    {id:4,name:'4 · Extra groot',value:66,label:14,unit:10,wrap:false},
    {id:5,name:'5 · Zeer groot',value:100,label:14,unit:10,wrap:false},
  ];
  const TEXT_ALIGNMENTS = [['left','Links'],['center','Midden'],['right','Rechts']];
  const VARIABLE_SOURCE_ID = 'studio-logic';
  const isReadableValue = capability => capability.getable && ['number','string','enum','boolean'].includes(capability.type);
  function sourceController(source) {
    if (typeof source !== 'string') return undefined;
    const [identifier, capability] = source.split('|', 2);
    if (!capability) return undefined;
    if (identifier === 'mqtt') return 'MQTT';
    if (identifier === 'studio-system') return 'Button+';
    if (identifier.startsWith('ha-device:') || identifier.startsWith('ha-entity:')) return 'Home Assistant';
    if (identifier === VARIABLE_SOURCE_ID || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(identifier)) return 'Homey';
    return undefined;
  }
  function templateSourceController(source) {
    if (typeof source !== 'string') return undefined;
    const [identifier] = source.split('|', 1);
    const room = /^studio-light-room:(.+)$/.exec(identifier);
    if (room) return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(room[1]) ? 'Homey' : 'Home Assistant';
    if (identifier === 'studio-homey-weather') return 'Homey';
    return sourceController(source.includes('|') ? source : source + '|state');
  }
  const MAX_ICON_VALUES = 16;
  function iconValueKey(value) {
    const key=String(value ?? '').normalize('NFC');
    if (!key || /[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(key)) return '';
    return encodeURIComponent(key).replace(/%[0-9A-F]{2}/g,'x').length<=48 ? key : '';
  }
  function validMediaChoice(choice, isImage) {
    if (!choice || (choice.hidden !== undefined && typeof choice.hidden !== 'boolean') ||
        (choice.mode !== undefined && !['icon','text'].includes(choice.mode))) return false;
    if (choice.hidden) return true;
    if (choice.mode === 'text') {
      const text = choice.text ?? '';
      return typeof text === 'string' && (!text || !!iconValueKey(text));
    }
    return isImage(choice);
  }
  function checkIconValues(media, isValidMedia) {
    if (!media) return '';
    if(media.weather!==undefined&&typeof media.weather!=='boolean')return 'Controleer de weergave van elke regel en van overige waarden.';
    if (!Array.isArray(media.options) || media.options.length>MAX_ICON_VALUES)
      return 'Gebruik maximaal zestien weergaveregels.';
    const keys=media.options.map(option=>typeof option?.value==='string' ? iconValueKey(option.value) : '');
    const modes=['ranges','sign','trend','meter'].filter(key=>media[key]!==undefined);
    if (modes.length>1 || modes.some(key=>key!=='meter' && media[key]!==true) || (modes.length && media.weather))
      return 'Ongeldige weergaveregel.';
    if (media.ranges && media.options.some((row,index)=>index===0 ? row?.min!==null :
      !Number.isFinite(row?.min) || (index>1 && row.min<=media.options[index-1].min)))
      return 'Gebruik oplopende ondergrenzen voor de waarderegels.';
    if (media.meter!==undefined) {
      const {min,max,invert,style,marker,reference,thresholds}=media.meter || {};
      if (style!==undefined && !['segments','arc','bars','waves','dial','ruler','temperature-track',
        'target-marker','shade-position','air-quality','track-progress'].includes(style)) return 'Ongeldige weergaveregel.';
      if (reference!==undefined && (style!=='track-progress' || typeof reference!=='string' ||
        !/^[^|]+\|[^|]+$/.test(reference))) return 'Ongeldige weergaveregel.';
      if (style==='air-quality' && (!Array.isArray(thresholds)||thresholds.length!==3||
        thresholds.some((threshold,i)=>!Number.isFinite(threshold)||threshold<=0||i>0&&threshold<=thresholds[i-1])))
        return 'Gebruik oplopende ondergrenzen voor de waarderegels.';
      if (!Number.isFinite(min) || !Number.isFinite(max) || min>=max || media.options.length ||
          (invert!==undefined && typeof invert!=='boolean')) return 'De bovengrens moet hoger zijn dan de ondergrens.';
      if (style==='ruler' && (!Number.isFinite(marker) || marker<min || marker>max))
        return 'De volumemarkering moet binnen de grenzen liggen.';
    }
    if (keys.some(key=>!key)) return 'Gebruik per icoonregel 1–48 UTF-8-bytes ondersteunde tekst.';
    if (new Set(keys).size!==keys.length) return 'Gebruik elke waarde maar één keer.';
    if (![...media.options,media.fallback].every(choice=>validMediaChoice(choice,isValidMedia))) return 'Controleer de weergave van elke regel en van overige waarden.';
    return '';
  }
  const VERTICAL_ALIGNMENTS = [['top','Boven'],['middle','Midden'],['bottom','Onder']];
  // Check both axes before saving a screen or free button.
  const validVerticalAlignment = value => value === undefined || VERTICAL_ALIGNMENTS.some(([id])=>id===value);
  const validTextAlignment = value => value === undefined || TEXT_ALIGNMENTS.some(([id])=>id===value);
  const INTER_TIGHT_BUILD = 376;
  const FONT_FAMILIES = [
    {id:'inter',name:'Inter SemiBold',code:0,family:'Panel Inter',em:2048/2478},
    {id:'inter-tight',name:'Inter Tight SemiBold',code:3,family:'Panel Inter Tight',em:2048/2478},
  ];
  // Missing and legacy families use the default of the destination display.
  function fontFamily(e,button=false) { return FONT_FAMILIES.find(f=>f.id===e?.fontFamily) || FONT_FAMILIES[button?1:0]; }
  // Older decoders reject code 3, so use their original Inter face.
  function buttonFontForBuild(build) { return build>=INTER_TIGHT_BUILD ? 'inter-tight' : 'inter'; }
  function validFontFamily(id) { return id === undefined || id==='roboto' || id==='roboto-condensed' || FONT_FAMILIES.some(f=>f.id===id); }
  function fontStyle(e,button=false) { const f=fontFamily(e,button); return `font-family:'${f.family}',Arial,sans-serif;--panel-font-em:${f.em}`; }
  function fontId(e) { return e.fontSize ?? (e.size >= 50 ? 3 : e.size >= 32 ? 2 : 1); }
  function font(e) { return FONTS.find(f => f.id === fontId(e)) || FONTS[0]; }
  function fontPixels(e) {
    return e.fontPixels ?? font(e).value;
  }
  function valueIconWidth({width,height}) {
    return Math.max(1,Math.min(height,Math.floor(width/4)));
  }
  function valueIconStackSize({width,height},position) {
    return (position === 'above' || position === 'below') && height > 1
      ? Math.min(width, Math.max(1, Math.floor(height * 0.45))) : 0;
  }
  const isShape = e => e.type === 'rectangle' || e.type === 'circle';
  function elementSize(e) {
    const width = Math.max(1, Math.min(WIDTH, Math.round((e.width ?? 90) * WIDTH / 100)));
    if (e.type === 'circle') {
      const diameter = Math.min(width, HEIGHT);
      return {width:diameter,height:diameter};
    }
    const media=e.nativeMedia || (e.type==='mediaMap' ? e : null);
    const choices=media ? [...(media.options || []),media.fallback] : [];
    const textOnly=choices.length>0 && choices.every(choice=>choice && (choice.hidden || choice.mode==='text'));
    const legacyHeight = (e.rainChart || e.trendChart || media?.meter || textOnly) && e.fontBoxHeight !== undefined ? e.fontBoxHeight :
      e.type === 'image' ? Math.round((e.height ?? e.width ?? 45) * HEIGHT / 100) :
      e.type === 'icon' || e.type === 'mediaMap' || e.nativeMedia ? Math.round((e.width ?? 20) * WIDTH / 100) :
      fontPixels(e) === 'auto' ? e.fontBoxHeight ?? font(e).value + 4 : fontPixels(e) + 4;
    const height = e.boxHeight ?? legacyHeight;
    return {width, height:Math.max(1, Math.min(HEIGHT, height))};
  }
  function normalize(e) {
    const align=e.align ?? 1;
    const x = Number(e.x) || 0, y = Number(e.y) || 0;
    const result = {...e,x,y,fontSize:fontId(e),align:1};
    if(result.width === undefined) result.width = e.type === 'image' ? 45 : 90;
    if (align !== 1) {
      // Convert legacy anchors using the old firmware rectangle before clipping.
      const {width,height}=elementSize(e);
      let left=Math.trunc(x)*(WIDTH/100), top=Math.trunc(y)*(HEIGHT/100);
      if ([2,5,9].includes(align)) left+=(WIDTH-width)/2;
      if ([3,6,8].includes(align)) left+=WIDTH-width;
      if ([7,8,9].includes(align)) top+=(HEIGHT-height)/2;
      if ([4,5,6].includes(align)) top+=HEIGHT-height;
      const percent=(pixel,total)=>Number(Math.max(-100,Math.min(100,Math.round(pixel)*100/total)).toFixed(4));
      result.x=percent(left,WIDTH);
      result.y=percent(top,HEIGHT);
    }
    return result;
  }
  // Editors work on a copy of local and shared items. Saving splits that copy
  // again, so cancelling never mutates the library or another screen.
  function visibleOn(e, screenId) {
    return e.allScreens !== true || !(e.hiddenOnScreens || []).includes(screenId);
  }
  function elements(state, screen, includeHidden = false) {
    if (!screen) return [];
    return [...(screen.elements || []), ...(state.globalElements || [])]
      .filter(e => includeHidden || visibleOn(e, screen.id));
  }
  function editScreen(state, screen) {
    return {...screen, elements: elements(state, screen, true).map(e => normalize({
      ...e, ...(e.dynamicStyle ? {dynamicStyle:structuredClone(e.dynamicStyle)} : {}),
      ...(e.hiddenOnScreens ? {hiddenOnScreens: [...e.hiddenOnScreens]} : {}),
    }))};
  }
  function setHiddenOn(e, screenId, hidden) {
    const ids = new Set(e.hiddenOnScreens || []);
    if (hidden) ids.add(screenId);
    else ids.delete(screenId);
    if (ids.size) e.hiddenOnScreens = [...ids];
    else delete e.hiddenOnScreens;
  }
  function saveScreen(state, screen) {
    const before = JSON.stringify(state.globalElements || []);
    state.globalElements = screen.elements.filter(e => e.allScreens === true);
    const local = {...screen, elements: screen.elements.filter(e => e.allScreens !== true).map(e => {
      const item = {...e};
      delete item.hiddenOnScreens;
      return item;
    })};
    const index = state.screens.findIndex(s => s.id === screen.id);
    if (index < 0) state.screens.push(local);
    else state.screens[index] = local;
    return before !== JSON.stringify(state.globalElements);
  }
  const validScreenSvg = BackgroundAssets.validSvg;
  function screenBackground(screen,state) {
    const asset=BackgroundAssets.get(state,screen?.backgroundId,'main');
    if(!asset&&!screen?.background)return null;
    return {type:'image',...(asset?.format==='rgb565'?{raster:asset}:{svg:asset?.data||screen.background}),
      x:0,y:0,width:100,height:100,align:1};
  }
  function pageElements(screen, common, exceptions, sharedShapes, fill, state) {
    const local = [...common, ...screen.elements.filter(e => !isShape(e)&&e.type!=='artwork'),
      ...exceptions.filter(e => visibleOn(e, screen.id))];
    const shapes = [...screen.elements, ...sharedShapes].filter(e => isShape(e) && visibleOn(e, screen.id));
    let background = screenBackground(screen,state);
    if (shapes.length) {
      const boxes = shapes.map(screenRectangle);
      const layers = shapes.map((shape,index)=>BackgroundAssets.shapeMarkup(shape,boxes[index],fill(shape))).join('');
      // Keep an imported background intact at rounded corners. Otherwise limit
      // the image to the area occupied by the shapes.
      const {x,y,width,height} = background ? {x:0,y:0,width:WIDTH,height:HEIGHT} : boundingRectangle(boxes);
      const backdrop = background?.raster
        ? `<image x="0" y="0" width="${WIDTH}" height="${HEIGHT}" href="${BackgroundAssets.preview(background.raster)}"/>`
        : background?.svg || '';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">${backdrop}${layers}</svg>`;
      background = {type:'image',svg,x:x*100/WIDTH,y:y*100/HEIGHT,width:width*100/WIDTH,boxHeight:height,align:1};
    }
    if (background) local.unshift(background);
    return local;
  }
  // Keep firmware item order in one place for compilation and icon repairs.
  function displayEntries(state, panel, alternateScreens = [], fill = e => e.color || '#27343C') {
    const sharedShapes = (state.globalElements || []).filter(isShape);
    const shared = (state.globalElements || []).filter(e => !isShape(e)&&e.type!=='artwork');
    const pages = panel.pages.filter(page => page.enabled);
    const common = shared.filter(e => !e.hiddenOnScreens?.length);
    const shownOnAllPages = pages.every(page => page.screen !== null);
    const entries = shownOnAllPages ? common.map(element => ({element, page: 0})) : [];
    const exceptions = shared.filter(e => e.hiddenOnScreens?.length);
    pages.forEach((pg, index) => {
      const screen = state.screens.find(s => s.id === pg.screen);
      if (!screen) return;
      const local = pageElements(screen, shownOnAllPages ? [] : common, exceptions, sharedShapes, fill, state);
      // Firmware discovers pages from display items and button assignments.
      // Keep an otherwise empty exception page reachable even without bars.
      if (!local.length && (exceptions.length || elements(state,screen).some(e=>e.type==='artwork')) && panel.count === 0) local.push({type: 'text', text: '', x: 0, y: 0});
      entries.push(...local.map(element => ({element, page: index + 1})));
    });
    for (const screen of alternateScreens) {
      const local = pageElements(screen, shownOnAllPages ? [] : common, exceptions, sharedShapes, fill, state);
      entries.push(...local.map(element=>({element,screenId:screen.id})));
    }
    return entries;
  }
  function mainBox(e) {
    const {x,y}=normalize(e);
    const {width,height}=elementSize(e);
    const left=Math.round(x*(WIDTH/100)),top=Math.round(y*(HEIGHT/100));
    const clippedX=Math.max(0,left),clippedY=Math.max(0,top);
    return {x:clippedX,y:clippedY,width:Math.max(0,Math.min(WIDTH,left+width)-clippedX),
      height:Math.max(0,Math.min(HEIGHT,top+height)-clippedY)};
  }
  function position(e) {
    const {x,y,width}=normalize(e);
    return {left:`${x}%`,top:`${y}%`,width:`${width}%`};
  }
  function screenDrag(element, neighbours) {
    const start=normalize(element);
    const bounds=neighbours.map(other=>({...normalize(other),...elementSize(other)}));
    const size=elementSize(element);
    const horizontal=dragAxis(screenPixel(start.x,WIDTH),size.width,WIDTH,
      bounds.map(b=>[screenPixel(b.x,WIDTH),b.width]));
    const vertical=dragAxis(screenPixel(start.y,HEIGHT),size.height,HEIGHT,
      bounds.map(b=>[screenPixel(b.y,HEIGHT),b.height]));
    return (dx,dy,viewport)=>{
      const x=horizontal(dx,viewport.width),y=vertical(dy,viewport.height);
      return {x:screenPercent(x.position,WIDTH),y:screenPercent(y.position,HEIGHT),
        guideX:guidePercent(x,WIDTH),guideY:guidePercent(y,HEIGHT)};
    };
  }
  function screenRectangle(element) {
    const {x,y}=normalize(element);
    return {x:screenPixel(x,WIDTH),y:screenPixel(y,HEIGHT),...elementSize(element)};
  }
  function screenTextSize(element, inkWidth, inkHeight) {
    // Match the text renderer's inset. Icons reserve their own part of the box.
    let width=inkWidth+4, height=inkHeight+4;
    if (element.textIcon) width+=height+2;
    if (element.valueIcon && ['above','below'].includes(element.valueIconPosition)) {
      while (height-valueIconStackSize({width,height},element.valueIconPosition)<inkHeight+4 && height<HEIGHT) height++;
    } else if (element.valueIcon) {
      while (width-valueIconWidth({width,height})<inkWidth+4 && width<WIDTH) width++;
    }
    return {width:Math.min(WIDTH,width),height:Math.min(HEIGHT,height)};
  }
  function fitScreenBox(element,{width,height}) {
    const box=screenRectangle(element);
    const alignment=element.textAlign;
    const shift=alignment==='right' ? box.width-width : alignment==='center' ? Math.round((box.width-width)/2) : 0;
    return {
      x:screenPercent(Math.max(0,Math.min(box.x+shift,WIDTH-width)),WIDTH),
      y:screenPercent(Math.max(0,Math.min(box.y,HEIGHT-height)),HEIGHT),
      width:screenPercent(width,WIDTH),boxHeight:height,
    };
  }
  function minimumScreenSize(element) {
    if(element.type==='artwork')return {width:8,height:8};
    return element.rainChart || element.trendChart ? {width:Math.ceil(WIDTH*.08),height:8} : {width:3,height:1};
  }
  function screenGeometry(element,original,box,fitted=false) {
    const geometry={};
    if (box.x!==original.x) geometry.x=screenPercent(box.x,WIDTH);
    if (box.y!==original.y) geometry.y=screenPercent(box.y,HEIGHT);
    if (box.width!==original.width) geometry.width=Math.max(1,screenPercent(box.width,WIDTH));
    if (element.type==='circle') return geometry;
    if (element.rainChart || element.trendChart) {
      if (box.height!==original.height) geometry.fontBoxHeight=box.height;
    } else if (box.width!==original.width || box.height!==original.height) {
      // Store height independently from width and font size once a box is resized.
      geometry.boxHeight=box.height;
      if (!fitted && !element.textFit && (element.type==='value' || element.type==='text')) {
        const size=fontPixels(element);
        const next=scaledFontSize(size,original,box,320);
        if (next!==size) geometry.fontPixels=next;
      }
    }
    return geometry;
  }
  function screenResize(element, neighbours, corner, snap=true, fitSize, fitText) {
    const original=screenRectangle(element);
    const minimum=minimumScreenSize(element);
    const circle=element.type==='circle';
    const track=resizeBox(original,neighbours.map(screenRectangle),corner,WIDTH,HEIGHT,
      {minWidth:minimum.width,minHeight:circle?minimum.width:minimum.height,maxWidth:circle?HEIGHT:WIDTH,inside:circle||element.type==='artwork',snap,fitSize});
    return (dx,dy,viewport)=>{
      if (circle) {
        const horizontal=dx*WIDTH/viewport.width*(corner.includes('w')?-1:1);
        const vertical=dy*HEIGHT/viewport.height*(corner.includes('n')?-1:1);
        const sizeChange=Math.abs(horizontal)>=Math.abs(vertical)?horizontal:vertical;
        dx=sizeChange*viewport.width/WIDTH*(corner.includes('w')?-1:1);
        dy=sizeChange*viewport.height/HEIGHT*(corner.includes('n')?-1:1);
      }
      const {geometry:box,guideX,guideY,fitted}=track(dx,dy,viewport);
      if (circle) {
        const diameter=Math.min(box.width,box.height);
        const square={width:diameter,height:diameter,x:box.x+(corner.includes('w')?box.width-diameter:0),
          y:box.y+(corner.includes('n')?box.height-diameter:0)};
        return {geometry:screenGeometry(element,original,square),
          guideX:box.width===diameter?guideX:null,guideY:box.height===diameter?guideY:null};
      }
      const requested={...box,width:dy===0?Math.min(box.width,original.width):box.width,
        height:dx===0?Math.min(box.height,original.height):box.height};
      const fit=fitText?.({...element,...screenGeometry(element,original,requested)});
      if(!fit)return {geometry:screenGeometry(element,original,box,fitted),guideX,guideY};
      const {width,height}=fit;
      const tight={width,height,x:box.x+(corner.includes('w')?box.width-width:0),
        y:box.y+(corner.includes('n')?box.height-height:0)};
      return {geometry:screenGeometry(element,original,tight),
        guideX:box.width===width?guideX:null,guideY:box.height===height?guideY:null};
    };
  }
  function boundingRectangle(rectangles) {
    const x=Math.min(...rectangles.map(box=>box.x)),y=Math.min(...rectangles.map(box=>box.y));
    return {x,y,width:Math.max(...rectangles.map(box=>box.x+box.width))-x,
      height:Math.max(...rectangles.map(box=>box.y+box.height))-y};
  }
  function screenSelectionBounds(elements) {
    const {x,y,width,height}=boundingRectangle(elements.map(screenRectangle));
    return {left:screenPercent(x,WIDTH)+'%',top:screenPercent(y,HEIGHT)+'%',
      width:screenPercent(width,WIDTH)+'%',height:screenPercent(height,HEIGHT)+'%'};
  }
  function screenSelectionGesture(elements,neighbours,corner,snap=true,fitSize,fitText) {
    if (elements.length===1) {
      const track=corner ? screenResize(elements[0],neighbours,corner,snap,fitSize,fitText) : screenDrag(elements[0],neighbours);
      return (dx,dy,viewport)=>{
        const {geometry,x,y,guideX,guideY}=track(dx,dy,viewport);
        return {changes:[geometry ?? {x,y}],guideX,guideY};
      };
    }
    const members=elements.map(screenRectangle);
    const bounds=boundingRectangle(members);
    const targets=neighbours.map(screenRectangle);
    if (corner) {
      // Round equal spans once, independently of each object's pixel origin.
      const uniform=members.every(m=>m.width===members[0].width&&m.height===members[0].height);
      const square=uniform&&elements.some(e=>e.type==='circle');
      const minimum=elements.map(minimumScreenSize);
      const range=(key,limit)=>{
        const minScale=Math.max(...members.map((box,i)=>Math.min(1,minimum[i][key]/box[key])));
        const maxScale=Math.min(...members.map(box=>limit/box[key]));
        return [Math.ceil(bounds[key]*minScale),Math.floor(bounds[key]*maxScale)];
      };
      const [minWidth,maxWidth]=range('width',WIDTH);
      const [minHeight,maxHeight]=range('height',HEIGHT);
      const track=resizeBox(bounds,targets,corner,WIDTH,HEIGHT,{minWidth,minHeight,maxWidth,maxHeight,inside:true,snap});
      return (dx,dy,viewport)=>{
        const {geometry,guideX,guideY}=track(dx,dy,viewport);
        const project=(offset,axis,dimension)=>Math.round(geometry[axis]+(offset-bounds[axis])*geometry[dimension]/bounds[dimension]);
        const changes=members.map((member,index)=>{
          const x=project(member.x,'x','width'),y=project(member.y,'y','height');
          let width=uniform?Math.round(member.width*geometry.width/bounds.width):project(member.x+member.width,'x','width')-x;
          let height=uniform?Math.round(member.height*geometry.height/bounds.height):project(member.y+member.height,'y','height')-y;
          if(square)width=height=Math.min(width,height);
          const element=elements[index];
          if (element.type==='circle') {
            const diameter=Math.min(width,height);
            return screenGeometry(element,member,{x:x+Math.floor((width-diameter)/2),
              y:y+Math.floor((height-diameter)/2),width:diameter,height:diameter});
          }
          return screenGeometry(element,member,{x,y,width,height});
        });
        return {changes,guideX,guideY};
      };
    }
    function groupDrag(axis,dimension,limit) {
      const start=bounds[axis],size=bounds[dimension];
      return dragAxis(start,size,limit,targets.map(box=>[box[axis],box[dimension]]),{
        min:Math.min(start,Math.min(0,limit-size)),
        max:Math.max(start,Math.max(0,limit-size)),
      });
    }
    const horizontal=groupDrag('x','width',WIDTH),vertical=groupDrag('y','height',HEIGHT);
    return (dx,dy,viewport)=>{
      const x=horizontal(dx,viewport.width),y=vertical(dy,viewport.height);
      const changes=members.map(member=>({
        x:screenPercent(member.x+x.position-bounds.x,WIDTH),
        y:screenPercent(member.y+y.position-bounds.y,HEIGHT),
      }));
      return {changes,guideX:guidePercent(x,WIDTH),guideY:guidePercent(y,HEIGHT)};
    };
  }
  function scaledFontSize(size,before,after,max) {
    if (!Number.isInteger(size)) return size;
    const horizontal=after.width/before.width,vertical=after.height/before.height;
    const scale=horizontal<1||vertical<1 ? Math.min(horizontal,vertical) : Math.max(horizontal,vertical);
    return Math.max(1,Math.min(max,Math.max(size,after.height),Math.round(size*scale)));
  }
  function buttonLayoutGesture(object, neighbours, corner, snap=true) {
    const width=160,height=80;
    if (corner) {
      const track=resizeBox(object,neighbours,corner,width,height,{inside:true,snap,...(object.type==='artwork'?{minWidth:8,minHeight:8}:{})});
      return (dx,dy,viewport)=>{
        const result=track(dx,dy,viewport);
        if (!object.textFit && Number.isInteger(object.size))
          result.geometry.size=scaledFontSize(object.size,object,result.geometry,160);
        return result;
      };
    }
    const horizontal=dragAxis(object.x,object.width,width,neighbours.map(other=>[other.x,other.width]));
    const vertical=dragAxis(object.y,object.height,height,neighbours.map(other=>[other.y,other.height]));
    return (dx,dy,viewport)=>{
      const x=horizontal(dx,viewport.width),y=vertical(dy,viewport.height);
      return {geometry:{x:x.position,y:y.position},guideX:guidePercent(x,width),guideY:guidePercent(y,height)};
    };
  }
  function resizeBox(box, neighbours, corner, width, height, {minWidth=1,minHeight=1,maxWidth=width,maxHeight=height,inside=false,snap,fitSize}) {
    const horizontal=axis(box.x,box.width,width,minWidth,maxWidth,corner.includes('w'),neighbours.map(b=>[b.x,b.width]),fitSize?.width);
    const vertical=axis(box.y,box.height,height,minHeight,maxHeight,corner.includes('n'),neighbours.map(b=>[b.y,b.height]),fitSize?.height);
    function axis(start,size,limit,minimum,maximum,leading,bounds,fit) {
      const fixed=leading?start+size:start;
      const edge=leading?start:start+size;
      const min=leading?Math.max(inside?Math.min(0,start):-limit,fixed-maximum):Math.max(1,fixed+minimum);
      const max=leading?Math.min(limit-1,fixed-minimum):Math.min(fixed+maximum,inside?Math.max(limit,start+size):Infinity);
      const guides=snap?[0,limit,...(inside?[limit/2]:[]),...neighbourGuides(limit,bounds)]:[];
      const targets=guides.map(guide=>({position:Math.round(guide),guide:Math.round(guide)}));
      if (snap && fit) {
        const position=fixed+(leading?-fit:fit);
        targets.unshift({position,guide:position,fitted:true});
      }
      const track=snapAxis(edge,limit,min,max,targets);
      return (movement,extent)=>{
        if (!movement) return {start,size,guide:null};
        const result=track(movement,extent);
        const position=result.position;
        return {start:leading?position:start,size:Math.abs(fixed-position),fitted:result.fitted,
          guide:result.guide ?? (inside && (position===0 || position===limit) ? position : null)};
      };
    }
    return (dx,dy,viewport)=>{
      const x=horizontal(dx,viewport.width),y=vertical(dy,viewport.height);
      return {geometry:{x:x.start,y:y.start,width:x.size,height:y.size},
        guideX:guidePercent(x,width),guideY:guidePercent(y,height),...(x.fitted||y.fitted?{fitted:true}:{})};
    };
  }
  const screenPixel=(percent,limit)=>Math.round(percent*limit/100);
  const screenPercent=(pixel,limit)=>Number((pixel*100/limit).toFixed(4));
  const guidePercent=(result,limit)=>result.guide===null?null:screenPercent(result.guide,limit);
  function neighbourGuides(limit,neighbours) {
    return neighbours.flatMap(([start,length])=>
      [start,start+length/2,start+length].filter(guide=>guide>=0&&guide<=limit));
  }
  // Index alignments once per gesture. Moving uses physical panel pixels, independent of preview zoom.
  function dragAxis(start,size,limit,neighbours,{min=0,max=limit-size}={}) {
    const end=limit-size;
    const offsets=[0,size/2,size];
    const guides=new Map();
    for (const guide of neighbourGuides(limit,neighbours)) {
      for (const offset of offsets) {
        const position=Math.round(guide-offset);
        if (!guides.has(position)||position===guide-offset) guides.set(position,guide);
      }
    }
    guides.set(end,limit);
    guides.set(0,0);
    guides.set(Math.round(end/2),limit/2);
    let position=start,previous=start;
    return (movement,extent)=>{
      const raw=movement ? Math.max(min,Math.min(max,start+movement*limit/extent)) : start;
      // Leave a guide as soon as the pointer has travelled one panel pixel.
      // A slow step across the release point must not skip the adjacent pixel.
      if (raw!==previous) {
        const delta=raw-position;
        if (!guides.has(position)||Math.abs(delta)>=1) {
          const next=Math.round(raw);
          position=Math.abs(raw-previous)<=1 && Math.abs(next-position)>1
            ? position+Math.sign(delta) : next;
        }
        previous=raw;
      }
      return {position,guide:guides.get(position)??null};
    };
  }
  // Resizing retains its larger capture area for corners and fitted text dimensions.
  function snapAxis(start,limit,min,max,targets) {
    const candidates=targets.filter(target=>target.position>=min&&target.position<=max);
    let held;
    return (movement,extent)=>{
      const raw=start+movement*limit/extent;
      const distance=target=>Math.abs(target.position-raw)*extent/limit;
      // The wider release radius keeps the guide steady during small pointer movements.
      if (held && distance(held)>10) held=undefined;
      if (!held) {
        let nearest=5;
        for (const target of candidates) {
          const gap=distance(target);
          if (gap<nearest) {held=target;nearest=gap;}
        }
      }
      return {
        position:Math.min(max,Math.max(min,Math.round(held?.position ?? raw))),
        guide:held?.guide ?? null,
        fitted:held?.fitted,
      };
    };
  }
  function unit(e, fallback='') { return e.showUnit === false || e.unitMode==='clock' ? '' : e.unit || fallback || ''; }
  function unitSuffix(unit,space=' ') {
    if(!unit)return '';
    return unit==='%' || unit.startsWith('% ') ? unit : space+unit;
  }
  function dateTimeOptions(settings, clock=false) {
    const options={timeZone:settings.timeZone};
    if(!clock) {
      Object.assign(options,{day:settings.dateFormat,month:settings.monthFormat,year:settings.yearFormat});
      if(settings.weekdayFormat!=='none')options.weekday=settings.weekdayFormat;
    }else Object.assign(options,{hour:'2-digit',minute:'2-digit',...(settings.timeFormat==='T12'?{hour12:true}:{hourCycle:'h23'})});
    return options;
  }
  function durationSeconds(capability) {
    const value=capability?.value;
    if (!Number.isFinite(value) || value<0) return null;
    const unit=String(capability.units||'').toLowerCase().trim();
    return value*({ms:.001,min:60,h:3600}[unit]||1);
  }
  const isChargingPlanFormat=format=>/^charger-plan-(?:(?:day-|time-|mode-|icon-)?[0-4]|more)$/.test(format||'');
  function chargingPlanRow(format, raw, settings) {
    const blank = '\u00a0';
    const row = format.at(-1);
    const column = format.split('-')[2];
    const lang = settings?.langCode;
    const translate = (key,tokens) => StudioLanguage.text(key, lang, tokens);
    let blocks;
    try { if (typeof raw === 'string') blocks = JSON.parse(raw); } catch { /* The reading is unavailable. */ }
    if (!Array.isArray(blocks)) return column === 'more' || column === '0' ? translate('Laadplanning niet beschikbaar') : blank;
    if (format === 'charger-plan-more') {
      if (!blocks.length) return translate('Geen laadplanning');
      const extra = blocks.length - 5;
      return extra > 0 ? translate('+⟦0⟧ verdere tijdvakken', {0: extra}) : blank;
    }
    const block = blocks[Number(row)];
    if (!block) return column === '0' ? translate('Geen laadplanning') : blank;
    if (!Array.isArray(block)) return blank;
    const [start,end,mode] = block;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end<=start) return blank;
    const timeZone = settings?.timeZone || 'UTC';
    const date = WeatherTemplates.formatter(lang || 'en', {timeZone, month:'numeric', day:'numeric'});
    const time = WeatherTemplates.formatter(lang || 'en', {timeZone, hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
    const day = date.format(start) === date.format(blocks[0]?.[0] ?? start) ? '' :
      WeatherTemplates.formatter(lang || 'en', {timeZone, weekday:'short'}).format(start)+' ';
    const labels = {net:'Netladen', solar:'Zonladen', forced:'Tijdelijk laden',
      peak_blocked:'Piekpauze', blocked:'Geen laden'};
    const label = translate(Object.hasOwn(labels,mode) ? labels[mode] : 'Onbekend');
    if (column === 'icon') return Object.hasOwn(labels,mode) ? mode : blank;
    if (column === 'day') return WeatherTemplates.formatter(lang || 'en', {timeZone, weekday:'long'}).format(start);
    if (column === 'time') return time.format(start)+' – '+time.format(end);
    if (column === 'mode') {
      if (mode === 'peak_blocked' && lang === 'fr') return translate('Piekpauze kort');
      return label;
    }
    return day+time.format(start)+'–'+time.format(end)+'  '+label;
  }
  function value(e, capability, dateTime) {
    if(e.type !== 'value') return e.text || '';
    if(isChargingPlanFormat(e.valueFormat))return chargingPlanRow(e.valueFormat,capability?.value,dateTime);
    if(!capability || capability.value === null || capability.value === undefined) return '—';
    const value = capability.value;
    if(e.valueFormat==='media-time'){
      const seconds=durationSeconds(capability);
      if(seconds===null)return '—';
      const total=Math.floor(seconds);
      return Math.floor(total/60)+':'+String(total%60).padStart(2,'0');
    }
    const weatherDay=/^weather-day-([0-4])-(short|long|relative)$/.exec(e.valueFormat||'');
    if(weatherDay){const dateOnly=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);const date=dateOnly?new Date(value+'T12:00:00Z'):new Date(Number(value)*1000);return Number.isFinite(date.getTime()) ? WeatherTemplates.dayLabel(date,Number(weatherDay[1]),weatherDay[2],dateOnly?{...dateTime,timeZone:'UTC'}:dateTime) : '—';}
    if(e.valueFormat==='local-time') {
      const date=new Date(value);
      const settings=dateTime||{langCode:'en',timeZone:'UTC',dateFormat:'2-digit',monthFormat:'short',yearFormat:'numeric',weekdayFormat:'long',timeFormat:'T24'};
      if(!Number.isFinite(date.getTime()))return String(value);
      const dateOptions=dateTimeOptions(settings),timeOptions=dateTimeOptions(settings,true);
      const format=options=>WeatherTemplates.formatter(settings.langCode,options).format(date);
      return settings.automatic ? `${format(dateOptions)} ${format(timeOptions)}` : format({...dateOptions,...timeOptions});
    }
    if(e.valueFormat==='battery-percent'){
      return Number.isFinite(value)&&value>=0&&value<=100&&String(capability.units||'').trim()==='%'?
        Math.round(value)+'%':'—';
    }
    if(e.valueFormat==='solar-today'){
      if(!Number.isFinite(value)||String(capability.units||'').toLowerCase()!=='kwh')return '—';
      const text=value.toFixed(2);
      return (['nl','fr'].includes(dateTime?.langCode)?text.replace('.',','):text)+' kWh';
    }
    if(e.valueFormat==='energy-flow-power'){
      if(!Number.isFinite(value)||value<0||capability.units!=='W')return '—';
      const watts=Math.round(value);
      if(watts<1000)return watts+' W';
      const text=(Math.round(watts/100)/10).toFixed(1);
      return (['nl','fr'].includes(dateTime?.langCode)?text.replace('.',','):text)+' kW';
    }
    if(e.valueFormat==='battery-positive'||e.valueFormat==='battery-negative'||e.valueFormat==='car-charge-power'){
      const factor={w:1,kw:1000,mw:1000000}[String(capability.units||'').trim().toLowerCase()];
      const sign=e.valueFormat==='battery-negative'?-1:1;
      const power=factor&&Number.isFinite(value)?sign*value*factor:NaN;
      if(!Number.isFinite(power))return '—';
      const text=Math.max(0,power/1000).toFixed(2);
      if(e.valueFormat==='car-charge-power'&&text==='0.00')return '—';
      return (['nl','fr'].includes(dateTime?.langCode)?text.replace('.',','):text)+' kW';
    }
    if(e.valueFormat==='grid-positive'||e.valueFormat==='grid-negative'){
      const factor={w:1,kw:1000,mw:1000000}[String(capability.units||'').toLowerCase()];
      if(typeof value!=='number'||!Number.isFinite(value)||!factor)return '—';
      const direction=e.valueFormat==='grid-positive'?1:-1;
      const power=direction*value*factor;
      if(!Number.isFinite(power))return '—';
      const watts=Math.max(0,Math.round(power));
      const locale={nl:'nl-NL',fr:'fr-FR',en:'en-US'}[dateTime?.langCode]||'en-US';
      if(watts<10000)return watts.toLocaleString(locale).replace(/\u202f/g,' ')+' W';
      const kilowatts=Math.round(watts/100)/10;
      const text=kilowatts.toLocaleString(locale,{minimumFractionDigits:1,maximumFractionDigits:1});
      return text.replace(/\u202f/g,' ')+' kW';
    }
    if(e.valueFormat==='grid-power' && typeof value==='number')return `${value<0?'Teruglevering':'Netafname'} ${(Math.abs(value)/1000).toFixed(2).replace('.',',')} kW`;
    if(typeof value === 'boolean') return value ? 'On' : 'Off';
    if(typeof value === 'number') return e.rounding === null ? String(value) : value.toFixed(e.rounding ?? 1);
    if(capability.type === 'enum') return capability.values?.find(v=>v.id===String(value))?.title || String(value);
    return String(value);
  }
  const UNIT_GROUPS = [
    ['Temperatuur', [['°C','Graden Celsius'],['°F','Graden Fahrenheit'],['K','Kelvin']]],
    ['Verhouding en luchtkwaliteit', [['%','Percentage'],['% RV','Relatieve luchtvochtigheid'],['ppm','Deeltjes per miljoen'],['ppb','Deeltjes per miljard']]],
    ['Vermogen en energie', [['W','Watt'],['watt','Watt uitgeschreven'],['kW','Kilowatt'],['MW','Megawatt'],['Wh','Wattuur'],['kWh','Kilowattuur'],['MWh','Megawattuur'],['J','Joule'],['kJ','Kilojoule'],['W/m²','Zonnestraling']]],
    ['Elektrisch', [['V','Volt'],['mV','Millivolt'],['A','Ampère'],['mA','Milliampère'],['Ω','Ohm'],['kΩ','Kilo-ohm'],['Hz','Hertz'],['kHz','Kilohertz']]],
    ['Druk', [['Pa','Pascal'],['hPa','Hectopascal'],['kPa','Kilopascal'],['bar','Bar'],['mbar','Millibar']]],
    ['Afstand en snelheid', [['mm','Millimeter'],['cm','Centimeter'],['m','Meter'],['km','Kilometer'],['m/s','Meter per seconde'],['km/h','Kilometer per uur'],['kn','Knopen'],['Bft','Beaufort']]],
    ['Volume en gewicht', [['mL','Milliliter'],['L','Liter'],['m³','Kubieke meter'],['L/min','Liter per minuut'],['m³/h','Kubieke meter per uur'],['g','Gram'],['kg','Kilogram'],['t','Ton']]],
    ['Tijd', [['ms','Milliseconden'],['s','Seconden'],['min','Minuten'],['h','Uren'],['dagen','Dagen']]],
    ['Geld', [['€','Euro'],['$','Dollar'],['£','Pond'],['€/kWh','Euro per kilowattuur'],['€/m³','Euro per kubieke meter'],['€/h','Euro per uur']]],
    ['Licht, geluid en overig', [['lx','Lux'],['lm','Lumen'],['dB','Decibel'],['dBm','Signaalsterkte'],['st.','Stuks'],['rpm','Omwentelingen per minuut']]],
  ];
  function topLabels(module) {
    const legacy = module?.top ?? '';
    const [left, right] = module?.topLabels ?? [legacy, legacy];
    const leftLabel = left.trim(), rightLabel = right.trim();
    // Only legacy bars without individual layouts share a single top label.
    if (module?.buttonLayouts?.[0] || module?.buttonLayouts?.[1]) return [leftLabel, rightLabel];
    return [leftLabel || rightLabel, rightLabel || leftLabel];
  }
  function isMainDisplay(connector) {
    return connector?.type === 2 || connector?.type === 3;
  }

  function hasMainDisplayRgb(connectors) {
    // A standalone library design or an offline panel without inventory can still target V2.
    return !Array.isArray(connectors) || connectors.some(connector => connector.type === 2 || connector.type === 4);
  }

  function hasPanelRgb(connectors) {
    return hasMainDisplayRgb(connectors) || connectors.some(connector => connector.type === 1);
  }

  function detectedRgbConnectors(connectors) {
    if (!Array.isArray(connectors)) return null;
    const rgb = connectors.filter(connector => connector.type === 1 || connector.type === 2);
    return rgb.length || connectors.every(connector => connector.type === 3)
      ? rgb.map(connector => connector.id) : null;
  }

  function syncPanelBars(panel, slots, previousSlots) {
    if (!Array.isArray(slots) || slots.length>5 ||
        slots.some((slot,i)=>!Number.isInteger(slot) || slot<1 || slot>5 || (i>0 && slots[i-1]>=slot)))
      return false;
    const previous = panel.barSlots ??
      (previousSlots?.length===panel.count ? previousSlots :
        slots.length===panel.count ? slots : Array.from({length:panel.count},(_,i)=>i+1));
    if (slots.length===previous.length && slots.every((slot,i)=>slot===previous[i])) {
      if (panel.barSlots) return false;
      panel.barSlots=[...slots];
      return true;
    }
    for (const page of panel.pages) {
      const bySlot = {...page.parkedModules};
      previous.forEach((slot,index)=>{
        if (page.modules[index]) bySlot[slot]=page.modules[index];
        else delete bySlot[slot];
      });
      page.modules=slots.map(slot=>{
        const module=bySlot[slot] ?? null;
        delete bySlot[slot];
        return module;
      });
      if (Object.keys(bySlot).length) page.parkedModules=bySlot;
      else delete page.parkedModules;
    }
    panel.barSlots=[...slots];
    panel.count=slots.length;
    return true;
  }

  return {screenRectangle,defaultTextFit,fitTextRows,fitModes,validFit,isChargingPlanFormat,INTER_TIGHT_BUILD,buttonFontForBuild,FONT_FAMILIES,fontFamily,validFontFamily,fontStyle,isMainDisplay,hasMainDisplayRgb,hasPanelRgb,detectedRgbConnectors,syncPanelBars,visibleOn,setHiddenOn,validScreenSvg,isShape,screenBackground,displayEntries,elements,editScreen,saveScreen,dateTimeOptions,topLabels,WIDTH,HEIGHT,FONTS,TEXT_ALIGNMENTS,validTextAlignment,VERTICAL_ALIGNMENTS,validVerticalAlignment,elementSize,mainBox,UNIT_GROUPS,VARIABLE_SOURCE_ID,isReadableValue,sourceController,templateSourceController,MAX_ICON_VALUES,iconValueKey,checkIconValues,fontId,font,fontPixels,valueIconWidth,valueIconStackSize,normalize,position,screenDrag,screenResize,screenTextSize,fitScreenBox,screenSelectionBounds,screenSelectionGesture,buttonLayoutGesture,unit,unitSuffix,value,durationSeconds};
});
