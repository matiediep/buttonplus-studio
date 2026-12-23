'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {encode,encodeObject,update,patchButtons}=require('../tools/apply-main-view.cjs');
const object=(id=1)=>({id,type:'text',text:`V${String(id).padStart(2,'0')}`,x:0,y:0,width:320,height:240,size:'auto',color:'#FFFFFF'});
test('64 distinct objects and geometry past byte coordinates',()=>{
    const objects=Array.from({length:64},(_,i)=>object(i+1));
    assert.equal(encode(1,{objects})[5],64);
    assert.equal(encodeObject({...object(),x:300,width:20}).readUInt16LE(2),300);
    assert.throws(()=>encode(1,{objects:[...objects,object(65)]}));
    assert.throws(()=>encode(1,{objects:[object(),object()]}));
    for(const o of [{...object(),x:321},{...object(),height:241},{...object(),text:'a'.repeat(97)},
        {...object(),text:'\ud800'},{...object(),size:321},{...object(),type:'image'},{...object(),id:0}])
        assert.throws(()=>encode(1,{objects:[o]}));
    assert.equal(update(2,object())[0],2);
});
test('two physical main buttons preserve other settings and reject individual rear pixels',()=>{
    const config=Buffer.from([1,2,10,20,30,...Array(120).fill(0)]);
    const inventory=Buffer.from([1,15,2,1,1,1]);
    const result=patchButtons(config,2,{buttons:{left:{front:'#112233',rear:'#445566',action:'previous',flashRear:true},
        right:{rear:'#778899',action:'next'}}},inventory);
    assert.deepEqual(result.subarray(0,69),config.subarray(0,69));
    assert.deepEqual([...result.subarray(69,83)],[17,34,51,68,85,102,9,0,0,0,119,136,153,2]);
    assert.deepEqual(result.subarray(83),config.subarray(83));
    assert.throws(()=>patchButtons(config,2,{buttons:{left:{rear:['#FF0000','#00FF00','#0000FF']}}},inventory));
    assert.throws(()=>patchButtons(config,3,{buttons:{}},inventory));
});
const shared = {objects:[
    {...object(), valueId: 42, showOnPages: [1,3,16]},
    {...object(2), showOnPages: [2]},
    {...object(3), showOnPages: []},
]};
test('shared objects encode an explicit little-endian visibility mask', () => {
    const wire = encode(0, shared);
    assert.deepEqual([...wire.subarray(0,8)], [1,0,0,0,0,3,5,128]);
    assert.throws(() => encode(0, shared, 2));
    assert.throws(() => encode(0, {objects:[{...object(),showOnPages:[1,1]}]}));
    assert.throws(() => encode(0, {objects:[object()]}));
    assert.throws(() => encode(0, {...shared,background:'#FFFFFF'}));
    assert.throws(() => encode(1, shared));
});
if(process.argv[2]) {
    const fs=require('node:fs'),dir=process.argv[2];
    const {encodeMain}=require('../../homey-app/lib/native/encode-views');
    fs.writeFileSync(`${dir}/fonts.bin`,encodeMain(1,{objects:[{...object(),fontFamily:'roboto',verticalAlign:'top',size:20},{...object(2),fontFamily:'roboto-condensed',verticalAlign:'bottom',size:32,valueId:42}]}));
    const clock={...object(),valueId:42,clockBlink:true,text:'12:45',underline:true,textAlign:'center'};
    assert.equal(encodeObject(clock)[1] & 7, 6);
    assert.throws(()=>encodeObject({...clock,valueId:undefined}));
    const {encodeClock}=require('../../homey-app/lib/native/panel-clock');
    fs.writeFileSync(`${dir}/ntp.bin`,encodeClock({
      ntpServer:'time.cloudflare.com',timeZone:'Europe/Amsterdam',langCode:'nl',
      dateFormat:'2-digit',monthFormat:'short',yearFormat:'numeric',weekdayFormat:'none',
    },['time','date','date-day'].map((source,i)=>({id:42+i,source:'studio-system|'+source,item:{}})),new Date('2026-11-24')));
    fs.writeFileSync(`${dir}/clock.bin`,encodeMain(1,{objects:[clock]}));
    const withUnderline={...object(),fontFamily:'roboto',size:19,underline:true,underlineColor:'#123456'};
    const withSpan={...clock,id:2,x:40,y:20,width:140,height:60,underlineColor:'#000000',
        underlineSpan:{x:12,y:99,width:200}};
    const colored=encodeMain(1,{objects:[withUnderline,withSpan]});
    const desktop=require('../../standalone-studio/vendor/studio/lib/native/encode-views').encodeMain;
    assert.deepEqual(desktop(1,{objects:[withUnderline,withSpan]}),colored);
    assert.equal(colored.readUInt16LE(16),0x6013);
    assert.throws(()=>encodeMain(1,{objects:[{...withUnderline,underline:false}]}));
    assert.throws(()=>encodeMain(1,{objects:[{...withSpan,underlineSpan:{x:12,y:99,width:309}}]}));
    fs.writeFileSync(`${dir}/underline.bin`,colored);
    const arrow={...object(),type:'rainChart',chartStyle:'position',valueId:93,width:243,height:11};
    const marker=encodeMain(1,{objects:[arrow]});
    assert.deepEqual(marker,encode(1,{objects:[arrow]}));
    assert.equal(marker.readUInt16LE(16),2);
    fs.writeFileSync(`${dir}/position.bin`,marker);
    const guide={...arrow,chartStyle:'day-marker',width:260,height:97};
    const guideWire=encodeMain(1,{objects:[guide]});
    const desktopEncode=require('../../standalone-studio/vendor/studio/lib/native/encode-views').encodeMain;
    assert.deepEqual(guideWire,desktopEncode(1,{objects:[guide]}));
    assert.equal(guideWire.readUInt16LE(16),12);
    fs.writeFileSync(`${dir}/day-marker.bin`,guideWire);
    const ring={...arrow,chartStyle:'ring',width:132,height:132,
        ring:{start:135,sweep:270,thickness:10,track:'#34434D',duration:600}};
    const ringWire=encodeMain(1,{objects:[ring]});
    assert.deepEqual(ringWire,desktopEncode(1,{objects:[ring]}));
    assert.equal(ringWire.length,32);
    const goalRing={...ring,chartStyle:'goal-ring',goalId:94};
    const goalWire=encodeMain(1,{objects:[goalRing]});
    assert.deepEqual(goalWire,desktopEncode(1,{objects:[goalRing]}));
    assert.equal(goalWire.readUInt16LE(16),14);
    assert.equal(goalWire.readUInt16LE(32),94);
    assert.throws(()=>encodeMain(1,{objects:[{...goalRing,goalId:65536}]}));
    fs.writeFileSync(`${dir}/goal-ring.bin`,goalWire);
    for(const invalid of [{start:-1},{sweep:0},{sweep:361},{thickness:64},{duration:2001},{track:'invalid'}])
        assert.throws(()=>encodeMain(1,{objects:[{...ring,ring:{...ring.ring,...invalid}}]}));
    fs.writeFileSync(`${dir}/ring.bin`,ringWire);
    fs.writeFileSync(`${dir}/media-volume.bin`,encodeMain(1,{objects:[{...object(),valueId:3}]}));
    fs.writeFileSync(`${dir}/main.bin`,encode(1,{background:'#101820',objects:Array.from({length:64},(_,i)=>object(i+1))}));
    fs.writeFileSync(`${dir}/shared.bin`,encode(0,shared));
    const layer={objects:[{...object(),showOnPages:[17,33,64]}]};
    const extended=encode(0,layer,64);
    assert.deepEqual([...extended.slice(6,14)],[0,0,1,0,1,0,0,128]);
    assert.deepEqual(extended,require('../../homey-app/lib/native/encode-views').encodeMain(0,layer,64));
    fs.writeFileSync(`${dir}/wide.bin`,extended);
    fs.writeFileSync(`${dir}/update.bin`,update(1,{...object(),text:'Bijgewerkt',color:'#00FF00'}));
}
