'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const StudioPanelInput = require('../lib/features/panel-control/StudioPanelInput');
const {Panels} = require('../../standalone-studio/src/panels.cjs');

const home = {id:'home',name:'Home',screen:null,modules:[],enabled:true};
const panel = {id:'panel',name:'Test panel',room:'Home',count:3,pages:[home]};
const hardware = {info:{firmware:'0.3.159',connectors:[{id:0,type:2},...[1,2,3].map(id=>({id,type:1}))]}};
// Existing saved room pages must still compile after their old creation wizard is removed.
function design(root,mqtt=false) {
  const load = name => require(path.join(__dirname,root,name));
  const Palette=load('settings/color-palette');
  const Mqtt=load('settings/mqtt-model');
  const read=topic=>Mqtt.encode({broker:'heating',topic,type:'number',format:'plain',path:''});
  const keys=[['Living','room-living'],['Kitchen','room-kitchen'],null,null,null,['Home','back']];
  const moduleIds=['bar-one','bar-two','bar-three'];
  const modules=moduleIds.map((id,index)=>{
    const faces=keys.slice(index*2,index*2+2);
    return {id,name:'Rooms '+(index+1),left:'',right:'',topLabels:faces.map(key=>key?.[0]||''),
      icons:faces.map(key=>key?.[1]||null),actions:faces.map(key=>key?'page|'+key[0].toLowerCase():'none')};
  });
  const rooms=['living','kitchen'];
  const screens=rooms.map((id,index)=>{
    const suffix=index?'.zone':'';
    const source=(kind,topic)=>mqtt?read(`room/${index}/${topic}`):`${id}|${kind}_temperature${suffix}`;
    const measured=source('measure','temp'), target=source('target','target');
    const actions=[-0.5,0.5].map(step=>mqtt?
      Mqtt.encode({broker:'heating',topic:`room/${index}/adjust`,payload:String(step),event:'click'}):`adjust|${target}|${step}`);
    return {id:'screen-'+id,name:keys[index][0],elements:[
      {type:'value',source:measured,x:5,y:8,width:42,unit:'°C'},
      {type:'value',source:target,x:52,y:8,width:42,unit:'°C'},
    ],mainButtons:{actions}};
  });
  const pages=rooms.map((id,index)=>({id,name:keys[index][0],screen:'screen-'+id,modules:moduleIds.slice(),enabled:true}));
  return {version:1,palette:Palette.defaults(),screens,modules,panels:[{...panel,pages:[{...home},...pages]}]};
}

for (const root of ['..','../../standalone-studio/vendor/studio']) {
  test(root+' compiles existing room pages, distinct thermostat bindings and one active room LED per page',async()=>{
    const state=design(root);
    const {compileDesign}=require(path.join(__dirname,root,'lib/native/CompileDesign'));
    const compiler=await compileDesign(state,panel.id,hardware);
    assert.equal(compiler.pageCount,3);
    assert.deepEqual(state.screens.map(screen=>screen.mainButtons.actions),[
      ['adjust|living|target_temperature|-0.5','adjust|living|target_temperature|0.5'],
      ['adjust|kitchen|target_temperature.zone|-0.5','adjust|kitchen|target_temperature.zone|0.5'],
    ]);
    assert.equal(compiler.values.some(item=>item.source==='kitchen|measure_temperature.zone'),true);
    const core=compiler.wire.subarray(8);
    for(const [index,selected] of [[1,2],[2,3]]){
      for(const button of [2,3]){
        const offset=5+60*index+4+7*button;
        assert.equal(core.subarray(offset,offset+3).some(Boolean),button===selected);
      }
    }
    assert.equal(state.modules[2].actions[1],'page|home');
    assert.equal(state.modules[1].actions[0],'none');
  });
}

test('Homey resumes normal main-key adjustment after changing room by physical key',async()=>{
  const state=design('..');
  const pages=[],actions=[];
  const studio={homey:{settings:{get:()=>({panel:{active:true,state}})}},
    executeButtonAction:async action=>actions.push(action),log(){}};
  const physical={getData:()=>({id:'panel'}),getSettings:()=>({connect1Type:1,connect2Type:1,connect3Type:1}),
    connectors:hardware.info.connectors,setPage:async page=>pages.push(page)};
  const input=new StudioPanelInput(studio,studio);
  const press=(page,idx)=>input.handleButton(physical,{id:'panel',page,idx,event:'click'});
  await press(2,3);
  await press(3,1);
  await press(3,7);
  assert.deepEqual(pages,[3,1]);
  assert.deepEqual(actions,['adjust|kitchen|target_temperature.zone|0.5']);
});

test('standalone room keys switch the panel page and the main keys publish the chosen room’s MQTT step',async()=>{
  const state=design('../../standalone-studio/vendor/studio',true);
  const pages=[],messages=[];
  const applied={state,token:'aabbccdd',pageCount:3};
  const desktop=new Panels({
    data:{nativeApplied:{panel:applied}},
    mqtt:{sendAction:async action=>messages.push(action)},
  });
  desktop.native={
    serial:async(_id,cb)=>cb(),
    readDesign:async()=>Buffer.from(applied.token,'hex'),
    command:async(id,topic,payload)=>pages.push([id,topic,...payload]),
  };
  const press=(page,key,seq)=>desktop.handleInput('panel',Buffer.from([page,key,2,seq,0,0,0,0,0,0,0]));
  await press(2,4,1);
  await press(3,2,2);
  const Mqtt=require('../settings/mqtt-model');
  assert.deepEqual(pages,[['panel','page/set',3]]);
  assert.deepEqual(Mqtt.decode(messages[0]),{broker:'heating',topic:'room/1/adjust',payload:'0.5',event:'click'});
});

test('removes retired group data without removing ordinary room pages',()=>{
  const {validateState}=require('../lib/StudioCompiler');
  const state=design('..'), selected=state.panels[0];
  selected.pageGroups=[{id:'retired'}];
  state.modules[0].doubleActions=['group|retired','page|home'];
  const cleaned=validateState(state);
  assert.equal(cleaned.panels[0].pageGroups,undefined);
  assert.deepEqual(cleaned.modules[0].doubleActions,['none','page|home']);
  assert.deepEqual(cleaned.panels[0].pages.map(page=>page.id),['home','living','kitchen']);
});

test('Homey does not echo a page jump already executed by the placed firmware design',async()=>{
  const state=design('..');
  const studio={homey:{settings:{get:()=>({panel:{active:true,state,native:{localPageRoutes:true}}})}},log(){}};
  const physical={getData:()=>({id:'panel'}),getSettings:()=>({connect1Type:1}),
    connectors:hardware.info.connectors,setPage:async()=>assert.fail('duplicate page command')};
  const input=new StudioPanelInput(studio,studio);
  assert.equal(await input.handleButton(physical,{id:'panel',page:2,idx:3,event:'click'}),true);
});

for (const root of ['..','../../standalone-studio/vendor/studio']) {
  test(root+' selects read-only activity for the matching thermostat channel',()=>{
    const Pages=require(path.join(__dirname,root,'settings/device-pages'));
    const capability=(id,values,setable=false)=>({id,values:values.map(id=>({id})),type:'enum',getable:true,setable});
    const caps=[
      capability('thermostat_mode',['heat','cool','off'],true),
      capability('room_activity.other',['heating','cooling','idle']),
      capability('room_activity.zone',['heating','cooling','idle']),
    ];
    assert.equal(Pages.heatActivity('device|target_temperature',caps),null);
    assert.deepEqual(Pages.heatActivity('device|target_temperature.zone',caps),
      {source:'device|room_activity.zone'});
    const ha=Pages.homeAssistantHeatActivity('ha-entity:climate.office|target_temperature.climate.office');
    assert.equal(ha.source,'ha-entity:climate.office|thermostat_activity.climate.office');
    assert.deepEqual(Pages.heatActivityChoices(ha).map(({value,icon})=>[value,icon]),
      [['heating','heat-waves'],['cooling','snow']]);
    const flag=Pages.heatActivity('device|target_temperature',[
      {id:'heating_active',type:'boolean',getable:true,setable:false},
    ]);
    assert.deepEqual(Pages.heatActivityChoices(flag).map(({value,icon})=>[value,icon]),[['true','heat-waves']]);
  });
}

for(const root of ['..','../../standalone-studio/vendor/studio']){
  test(root+' uses selected heat icons for readings, activity, preset and both side buttons',()=>{
    const Pages=require(path.join(__dirname,root,'settings/device-pages'));
    const {wireForList,lampCardImage}=require(path.join(__dirname,root,'lib/native/DeviceList'));
    const template={kind:'heat',appearance:{targetIcon:'snow',ecoModeIcon:'sun',coolingIcon:'bolt',
      minusIcon:'snow',plusIcon:'sun',iconOn:'power'}};
    const style=Pages.templateStyle(template);
    assert.equal(Pages.heatActivityChoices({},style)[1].icon,'bolt');
    assert.equal(Pages.heatActivityChoices({},style)[1].color,'#FFFFFF');
    assert.equal(Pages.heatActivityChoices({kind:'cooling'})[0].color,'#FFFFFF');
    for(const mode of ['cool','cooling']){
      assert.equal(Pages.heatModeFace(mode,true,style).color,'#FFFFFF');
      assert.equal(Pages.heatModeFace(mode,false,style).color,style.off);
      assert.equal(Pages.heatModeFace(mode,true,{...style,customOn:'#123456'}).color,'#123456');
    }
    assert.equal(Pages.heatModeFace('heat',true,style).color,style.on);
    assert.equal(Pages.heatModeFace('defrost',true,style).color,'#9BCDFF');
    assert.equal(Pages.heatModeFace('eco',true,style).icon,'sun');
    assert.equal(Pages.heatModeFace('auto',true,style).icon,'power');
    assert.match(lampCardImage(false,template,{}).svg,/path d=/);
    const device={name:'Room',measured:'room|measured',target:'room|target_temperature',unit:'°C',step:.5,
      modes:[{source:'room|thermostat_mode',value:'eco',label:'Eco'}]};
    const page={name:'Room',returnPage:'home',devices:[device]};
    let id=300;
    const compile=appearance=>wireForList({template:{kind:'heat',appearance},page,number:2,pages:[{id:'home'},page],
      bars:[{id:1},{id:2},{id:3}],wide:true,priorCount:0,language:'nl',firmwareBuild:370,cardImages:[128],
      heatArc:{options:[{value:'20',imageId:129}],fallback:{imageId:129}},binding:()=>id++});
    const base=compile({});
    for(const key of ['minusIcon','plusIcon','ecoModeIcon','detailIcon','roomIcon','backIcon']){
      id=300;
      assert.notDeepEqual(compile({[key]:'snow'}),base,key);
    }
  });
}
