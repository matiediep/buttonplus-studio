'use strict';

const {isHueSource}=require('../../hue-lights.cjs');
const DevicePages=require('../../../vendor/studio/settings/device-pages');
const Display=require('../../../vendor/studio/settings/display-model');
const MqttModel=require('../../../vendor/studio/settings/mqtt-model');
const Faces=require('../../../vendor/studio/settings/button-faces');
const {decodeInput}=require('../../../vendor/studio/lib/native/PanelActions');
const gestures={2:'click',3:'double',4:'triple',7:'longpress'};

/** Resolves authenticated Desktop button events against the confirmed panel design. */
class DesktopButtonActions {
 /** Tracks duplicate input and active repeat commands for the panel adapter. */
 constructor(runtime,adapter){
  this.runtime=runtime;
  this.adapter=adapter;
  this.inputs=new Set();
  this.mediaVolumeRepeats=new Set();
 }

 /** Executes the configured action once if the panel still runs the confirmed design. */
 async handleInput(id,bytes){
  if(this.runtime.firmware?.busy||this.runtime.usbBusy)return;
  const input=decodeInput(bytes);if(!input)return;
  const repeat=input.code===DevicePages.MEDIA_VOLUME_REPEAT||DevicePages.overviewAdjustment(input.code);
  if(repeat&&this.mediaVolumeRepeats.has(id))return;
  if(repeat)this.mediaVolumeRepeats.add(id);
  try{
   const applied=this.runtime.data.nativeApplied?.[id];if(!applied)return;
   const current=await this.adapter.native.serial(id,()=>this.adapter.native.readDesign(id));
   if(this.runtime.data.nativeApplied?.[id]!==applied||current.subarray(0,4).toString('hex')!==applied.token)return;
   const key=id+':'+bytes.subarray(3,11).toString('hex');if(this.inputs.has(key))return;this.inputs.add(key);if(this.inputs.size>256)this.inputs.delete(this.inputs.values().next().value);
   const {page:pageNumber,button,code,context}=input,gesture=gestures[code];
   const panel=applied.state.panels.find(p=>p.id===id),page=panel.pages.filter(p=>p.enabled)[pageNumber-1];if(!page||button<1||button>DevicePages.MAX_BUTTONS)return;
   if(DevicePages.isDeviceInput(context,button,code)){
    const item=DevicePages.deviceEntry(panel,context,pageNumber);
    if(!item)return;
    const template=DevicePages.resolve(applied.state,page.templateId);
    const custom=DevicePages.lampPressEvent(code);
    if(custom&&!DevicePages.lampPressAllowed(template,panel,button,code))return;
    // Keep controls aligned with the last placement until the next upload.
    const controls=item.coverType&&!applied.sortedCoverPresets?{...panel,sortedCoverPresets:false}:panel;
    const actions=custom?DevicePages.lampPressCommands(item,code):
     DevicePages.deviceCommands(item,controls,button,code,undefined,
      item.coverType?page.coverLayout:DevicePages.mediaFavoriteCode(code)&&template?.lampGestures?.includes('scenes')?undefined:template?.lampLayout);
    await Promise.all(actions.map(({action,device})=>{
     if(MqttModel.isMqtt(action))return this.runtime.mqtt.sendAction(action);
     if(isHueSource(device?.status)&&!applied.values?.some(v=>v.panelLocal==='hue'&&v.source===device.status)&&action.split('|')[1]===device.status.split('|')[0])
      return this.runtime.hue.control(action);
    }));
    return;
   }
   if(!gesture)return;
   const pageLink=!context&&DevicePages.navigationEntry(page,button);
   if(pageLink?.gesture===gesture)return;
   const side=(button-1)%2, slot=Math.floor((button-1)/2);
   const connectors=this.adapter.live?.get(id)?.connectors ?? this.adapter.data?.panels[id]?.connectors;
   const main=Array.isArray(connectors) ? Display.isMainDisplay(connectors.find(c=>c.id===slot)) : slot===0;
   const moduleIndex=panel.barSlots ? panel.barSlots.indexOf(slot) : slot-1;
   const object=context ? applied.contextButtons?.[context] : main ?
    applied.state.screens.find(s=>s.id===page.screen)?.mainButtons :
    applied.state.modules.find(m=>m.id===page.modules[moduleIndex]);
   if(!object)return;const action=Faces.action(object,side,gesture);
   if(pageLink&&gesture==='click'&&['next','previous'].includes(action))return;
   if(action?.startsWith('switch|'))return;
   const destination=Faces.pageNumber(panel,action);
   if(!applied.localPageRoutes&&destination&&destination!==pageNumber)await this.adapter.native.command(id,'page/set',Buffer.of(destination));
   if(MqttModel.isMqtt(action))await this.runtime.mqtt.sendAction(action);
   const switchesLocally=applied.localPageRoutes&&panel.pages.some(candidate=>candidate.enabled&&DevicePages.isSwitch(applied.state,candidate));
   if(!switchesLocally&&(action==='next'||action==='previous')&&(gesture!=='click'||Faces.defersNavigation(object,side))){
    const count=applied.pageCount;
    const direction=action==='next'?1:-1;
    const target=(pageNumber-1+direction+count)%count+1;
    await this.adapter.native.command(id,'page/set',Buffer.of(target));
   }
  }finally{if(repeat)this.mediaVolumeRepeats.delete(id);}
 }
}

module.exports=DesktopButtonActions;
