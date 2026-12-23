'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {encode} = require('../tools/apply-button-views.cjs');
const out = process.argv[2];
const types = [
    {type:1, size:'auto', color:'#FFFFFF', text:'UIT'},
    {type:2, size:'auto', color:'#FFFFFF', icon:'bulb'},
    {type:3, size:'auto', color:'#FFFFFF', icon:'bulb', label:'Lamp', labelColor:'#FFFFFF'},
    {type:4, size:'auto', color:'#FFFFFF', text:'UIT', label:'Poort', labelColor:'#FFFFFF'},
    {type:5, objects:[{type:'text',x:0,y:0,width:160,height:80,size:'auto',color:'#FFFFFF',text:'UIT'}]},
];
const views = Object.fromEntries(types.map((view,i) => [i+3, {
    initial: i===1,
    off: {...view, leds:{front:'#000000'}},
    on: {...view, color:'#00FF00', text: view.text ? 'AAN':undefined,
        icon: view.icon ? 'bulb-on':undefined,
        objects: view.type===5 ? [{...view.objects[0],text:'AAN'}]:undefined,
        leds:{front:'#00FF00',rear:'#0000FF'}},
}]));
views[8]={type:2,size:'auto',color:'#FFFFFF',icon:'next'};
for (const page of [1,2]) fs.writeFileSync(`${out}/p${page}.bin`,encode(page,views));
const simple = encode(1,{3:types[0]});
assert.equal(simple[0],1);
fs.writeFileSync(`${out}/legacy.bin`, simple);
const manyObjects = Array.from({length:255},(_,index)=>({...types[4].objects[0],text:String(index+1)}));
fs.writeFileSync(`${out}/many-objects.bin`,encode(1,{3:{type:5,objects:manyObjects}}));

const large = Object.fromEntries(Array.from({length:6},(_,i)=>[i+3,{
    off:{type:5,objects:Array.from({length:4},()=>({type:'text',x:0,y:0,width:160,height:80,size:'auto',color:'#FFFFFF',text:'a'.repeat(48)})),leds:{front:'#000000'}},
    on:{type:5,objects:Array.from({length:4},()=>({type:'text',x:0,y:0,width:160,height:80,size:'auto',color:'#FFFFFF',text:'b'.repeat(48)})),leds:{front:'#FFFFFF'}},
}]));
const long = encode(1,large);
assert(long.length > 965 && long.length <=4096);
fs.writeFileSync(`${out}/large.bin`,long);
assert.throws(()=>encode(1,{3:{off:views[3].off}}));
assert.throws(()=>encode(1,{3:{...views[3],initial:2}}));
assert.throws(()=>encode(1,{3:{off:{...types[0]},on:views[3].on}}));
fs.writeFileSync(`${out}/example.bin`,encode(1,require('../examples/button-views-toggle.json').pages[1]));
console.log('Encoder: five layouts, mixed actions, large dual layouts and invalid inputs passed');

const {encodeButtons}=require('../../homey-app/lib/native/encode-views');
fs.writeFileSync(`${out}/fonts.bin`,encodeButtons(1,{3:{type:5,objects:[
 {type:'text',text:'Roboto',verticalAlign:'top',fontFamily:'roboto',x:0,y:0,width:160,height:23,size:18,color:'#FFFFFF'},
 {type:'text',text:'12:34',valueId:42,fontFamily:'inter-tight',x:0,y:23,width:160,height:57,size:32,color:'#FFFFFF'}]}}));

const moreFace={type:'mediaMap',valueId:143,fallback:{hidden:true},x:4,width:152,color:'#B7C8D0'};
fs.writeFileSync(`${out}/conditional-more.bin`,encode(2,{3:{type:5,objects:[
 {...moreFace,y:0,height:23,size:20,options:[{value:'gft',mode:'text',text:'Meer'}]},
 {...moreFace,y:23,height:57,size:48,options:[{value:'gft',icon:'next'}]},
]}}));

const {wireForList}=require('../../homey-app/lib/native/DeviceList');
const devices=Array.from({length:10},(_,i)=>({id:'d'+i,name:'Lamp '+(i+1),status:`d${i}|onoff`,
 level:i?`d${i}|dim`:null,actions:['switch',i?'down':null,i?'up':null]}));
const listPage={name:'Lampen',returnPage:'home',devices};
let nextValue=30;
fs.writeFileSync(`${out}/device-list.bin`,wireForList({page:listPage,number:2,pages:[{id:'home'},listPage],
 bars:[{id:1},{id:2},{id:3}],priorCount:0,binding:()=>nextValue++,language:'nl',template:{kind:'list'}}));

const {wireForList:desktopList}=require('../../standalone-studio/vendor/studio/lib/native/DeviceList');
const {icons}=require('../../homey-app/lib/native/catalog.json');
for (const kind of ['lamp','media']) {
    const media=kind==='media';
    const page={...listPage,devices:devices.slice(0,5).map(device=>({...device,
        icon:'speaker',playingStatus:media,temperature:null,hue:null,saturation:null}))};
    const template={kind,appearance:{on:media?'#2040FF':'#FFB020'}};
    const compile=(compiler,firmwareBuild)=>{
        let id=300;
        return compiler({page,number:2,pages:[{id:'home'},page],bars:[{id:1},{id:2},{id:3}],
            wide:true,priorCount:0,binding:source=>source?id++:0,language:'fr',template,
            firmwareBuild,cardImages:[128,129]});
    };
    if(!media){
        const basic={...page.devices[0],power:'toggle|d0|onoff',actions:Array(5).fill(null)};
        const color={...basic,id:'d1',level:'d1|dim',hue:'d1|light_hue'};
        page.devices[0]={...basic,groupMembers:[basic,color]};
        template.lampGestures=['on','off','hueUp','dim'];
        const gestures=compile(wireForList,369);
        assert.deepEqual(gestures,compile(desktopList,369));
        fs.writeFileSync(out+'/lamp-gestures.bin',gestures);
        delete template.lampGestures;
    }
    if(media){
        const original=page.devices;
        page.devices=[{id:'audio',name:'Player',icon:'speaker',status:'a|speaker_playing',level:'a|volume_set',
            playingStatus:true,playback:true,actions:['toggle|a|speaker_playing',null,'on|a|speaker_prev','on|a|speaker_next',
                null,'adjust|a|volume_set|-3','adjust|a|volume_set|3']}];
        template.mediaGestures=['detail','play','pause','volume'];
        template.mediaLayout={slots:['next','toggle',null,'previous','groups'],start:'last'};
        assert.throws(()=>compile(wireForList,369),/0.3.370/);
        const controls=compile(wireForList,370);
        assert.deepEqual(controls,compile(desktopList,370));
        fs.writeFileSync(out+'/media-controls.bin',controls);
        page.devices[0].groups=[{id:'one',name:'A'},{id:'two',name:'B'}];
        page.devices[0].favorites=[{id:'f',name:'Radio',category:'stations'}];
        page.devices[0].favoriteCategories=true;
        const appearance=template.appearance;
        template.appearance={...appearance,linkIcon:'snow',unlinkIcon:'sun',favoritePreviousIcon:'heart',
            favoriteNextIcon:'play',roomPreviousIcon:'previous',roomNextIcon:'next',volumeIcon:'music'};
        assert.throws(()=>compile(wireForList,370),/0.3.371/);
        // Exercise each new icon independently on a page with groups and categorised favourites.
        const choices=template.appearance;
        template.appearance=appearance;
        const standard=compile(wireForList,371);
        for(const key of ['speakerIcon','tvIcon','groupButtonIcon','groupBadgeIcon','groupTitleIcon','linkIcon',
            'unlinkIcon','roomPreviousIcon','roomNextIcon','favoritePreviousIcon','favoriteNextIcon','volumeIcon']){
            template.appearance={...appearance,[key]:'snow'};
            assert.notDeepEqual(compile(wireForList,371),standard,key);
        }
        template.appearance=choices;
        const rooms=compile(wireForList,371);
        assert.deepEqual(rooms,compile(desktopList,371));
        fs.writeFileSync(out+'/media-rooms.bin',rooms);
        template.appearance=appearance;
        page.devices=original;
        delete template.mediaGestures;
        delete template.mediaLayout;
    }
    const wire=compile(wireForList,199);
    assert.deepEqual(wire,compile(desktopList,199));
    if(media){
        const back=Buffer.of(5,1,2,4,0,152,80,60,255,195,141,icons.indexOf('back'));
        let count=0;
        for(let at=wire.indexOf(back);at!==-1;at=wire.indexOf(back,at+back.length))++count;
        assert.equal(count,4); // Two overview sheets and both device detail layouts.
    }
    fs.writeFileSync(`${out}/${kind}-leds.bin`,wire);
    fs.writeFileSync(`${out}/${kind}-legacy.bin`,compile(wireForList,198));
}

const heatDevice={id:'heater',name:'Heating',measured:'heater|measured',target:'heater|target',
    unit:'°C',min:5,max:30,step:.5,modes:[]};
const heatPage={name:'Heating',returnPage:'home',devices:[heatDevice]};
const heatArgs={page:heatPage,number:2,pages:[{id:'home'},heatPage],bars:[{id:1},{id:2},{id:3}],
    wide:true,priorCount:0,language:'nl',template:{kind:'heat'},firmwareBuild:201,cardImages:[128],
    heatArc:{options:[{value:'20',imageId:129}],fallback:{imageId:129}}};
const compileHeat=compiler=>{
    let valueId=300;
    return compiler({...heatArgs,binding:()=>valueId++});
};
const heating=compileHeat(wireForList);
assert.deepEqual(heating,compileHeat(desktopList));
for (const [icon,x,color] of [['minus',19,'378fff'],['plus',267,'ff861f']]) {
    const object=Buffer.from([2,x&255,x>>8,202,0,34,0,34,0,34,0,...Buffer.from(color,'hex'),icons.indexOf(icon)]);
    assert(heating.includes(object));
}
fs.writeFileSync(`${out}/heat-controls.bin`,heating);

const heatActivityArgs={...heatArgs,firmwareBuild:203,
    heatActivities:{[heatDevice.target]:{source:'heater|thermostat_activity'}}};
let activityBinding;
let heatingValue=300;
const withStatus=wireForList({...heatActivityArgs,binding:(source,format)=>{
    if(source==='heater|thermostat_activity')activityBinding=format;
    return heatingValue++;
}});
assert.deepEqual(activityBinding,{raw:true,heatTarget:heatDevice.target,devicePage:true});
assert(withStatus.includes(Buffer.from('heating')));
assert(withStatus.includes(Buffer.from('cooling')));
assert(icons.includes('heat-waves') && icons.includes('snow'));
assert(!heating.includes(Buffer.from('heating')));

// Exercise the actual Studio shutter layout in the host firmware input test.
const shutterPage={name:'Shutter',returnPage:'home',devices:[{
 coverPress:['detail','toggle','none','move'],id:'door|windowcoverings_set',name:'Door',coverType:'shutter',status:'door|windowcoverings_set',
 level:'door|windowcoverings_set',tiltDirections:[null,null],
 actions:[100,0,50,null].map(n=>n==null?null:'set|door|windowcoverings_set|'+n),
}]};
/** Compile the same detail positions and repeat flags for both Studio compilers. */
function compileShutter(compiler,page=shutterPage,firmwareBuild=367){
 let id=320;
 return compiler({page,number:2,pages:[{id:'home'},page],bars:[{id:1},{id:2},{id:3}],
  wide:true,priorCount:0,language:'nl',template:{kind:'cover'},firmwareBuild,binding:()=>id++});
}
const shutterDetail=compileShutter(wireForList);
assert.deepEqual(shutterDetail,compileShutter(desktopList));
fs.writeFileSync(out+'/shutter-detail.bin',shutterDetail);

// Exercise both release contracts with real compiled overview records.
for(const direction of ['open','close'])for(const kind of ['steps','motor']){
 const device={...shutterPage.devices[0],coverPress:['detail','toggle','none',direction]};
 if(kind==='motor'){
  delete device.level;
  device.status=device.id='door|windowcoverings_state';
  device.actions=['up','down',null,'idle'].map(verb=>verb&&'cover|'+device.status+'|'+verb);
 }
 const page={...shutterPage,devices:[device]};
 const data=compileShutter(wireForList,page,368);
 assert.deepEqual(data,compileShutter(desktopList,page,368));
 fs.writeFileSync(out+'/'+kind+'-'+direction+'.bin',data);
}

// Extra keys are opt-in. Older firmware must never see the extension bit.
for(const count of [4,5]){
 const blind={...shutterPage.devices[0],coverPress:undefined,coverType:'blind',adjustPosition:true,adjustTilt:true,tiltSet:true,
  tilt:'door|windowcoverings_tilt_set',actions:[...shutterPage.devices[0].actions.slice(0,3),'cover|door|windowcoverings_state|idle']};
 const page={...shutterPage,devices:[blind]};
 const compile=(compiler,firmwareBuild)=>{
  let id=320;
  return compiler({page,number:2,pages:[{id:'home'},page],bars:Array.from({length:count},(_,i)=>({id:i+1})),
   wide:true,priorCount:0,language:'nl',template:{kind:'cover'},firmwareBuild,binding:()=>id++});
 };
 const extended=compile(wireForList,366);
 assert.deepEqual(extended,compile(desktopList,366));
 assert(!compile(wireForList,365).includes(Buffer.from('Kwart open')));
 assert(extended.includes(Buffer.from('Kwart open')));
 fs.writeFileSync(out+'/blind-'+count+'.bin',extended);
 page.coverLayout={slots:['half',null,'close','quarter',null,'tilt','open']};
 assert.throws(()=>compile(wireForList,374),/0\.3\.375/);
 const mapped=compile(wireForList,375);
 assert.deepEqual(mapped,compile(desktopList,375));
 assert.equal(mapped[0],18);
 fs.writeFileSync(out+'/mapped-blind-'+count+'.bin',mapped);
}

// A live player selector starts on the left and can move when groups are reordered.
fs.writeFileSync(`${out}/media-selector.bin`,encodeButtons(1,{5:{type:5,objects:[
 {type:'icon',icon:'bulb',color:'#ffffff',x:7,y:24,width:32,height:32,size:32},
 {type:'text',text:'Sonos',verticalAlign:'bottom',textAlign:'left',textFit:{mode:'ellipsis'},color:'#ffffff',x:45,y:28,width:110,height:24,size:23}
]}}));
