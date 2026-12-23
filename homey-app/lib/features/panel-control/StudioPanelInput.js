'use strict';
const DevicePages=require('../../../settings/device-pages');
const AppliedDesigns=require('../../StudioAppliedDesigns');
const DisplayModel = require('../../../settings/display-model');
const ButtonFaces = require('../../../settings/button-faces');
const NumericActions = require('../../../settings/numeric-actions');
const BluOSVolume = require('../../BluOSVolume');
const MqttModel = require('../../../settings/mqtt-model');
const StudioPanelPeers=require('../../StudioPanelPeers');

/** Resolves physical panel input against the confirmed design. */
class StudioPanelInput {
  /** Connects gesture processing to the configured action executor. */
  constructor(studio,actions) {
    this.studio=studio;
    this.actions=actions;
    this.lastClicks=new Map();
    this.carTargets=new Map();
  }
  /** Runs a held adjustment while the gesture and placed design remain current. */
  runHeldStep(device, applied, buttons, side, message) {
    const version = Number(/^0\.3\.(\d+)$/.exec(device.firmwareVersion || '')?.[1]);
    if (!(version >= 80) || !message.stillHeld) return false;
    const adjustment = NumericActions.holdAdjustment(ButtonFaces.action(buttons,side),buttons?.holdSteps?.[side]);
    if (!adjustment) return false;

    this.heldWrites ??= new Set();
    const key = `${adjustment.deviceId}|${adjustment.capabilityId}`;
    const stillHeld = () => message.stillHeld() &&
      AppliedDesigns.runtime(this.studio.homey.settings)[message.id]?.native?.token === applied.native?.token;
    // A slow device can finish its current step; it never accumulates a backlog of repeat writes.
    if (!stillHeld() || this.heldWrites.has(key)) return true;
    this.heldWrites.add(key);
    this.actions.runNumericButtonAction(adjustment,stillHeld).catch(error=>{
      this.studio.log('error',message.id,`Knopwaarde aanpassen mislukt: ${error.message}`);
    }).finally(()=>this.heldWrites.delete(key));
    return true;
  }
  /** Executes a media control and refreshes the applicable on-panel values. */
  async runMediaGesture(panel,message,item,action) {
    const [type,id,capabilityId]=action.split('|');
    const numeric=NumericActions.parse(action);
    if((message.code===DevicePages.MEDIA_VOLUME_REPEAT||DevicePages.overviewAdjustment(message.code))&&this.actions.hasPendingWrite(id,capabilityId))return true;
    const trackStep=['speaker_next','speaker_prev'].includes(capabilityId);
    let succeeded=false;
    try {
      const response=numeric?await this.actions.runNumericButtonAction(numeric,()=>true,true):
        await this.actions.queueCapabilityAction(id,capabilityId,async(device,capability)=>{
          if(capability.type!=='boolean'||capability.setable!==true)
            throw new Error('Deze mediafunctie is niet beschikbaar.');
          if(BluOSVolume.isPlayer(device)&&(trackStep||capabilityId==='speaker_playing')){
            await BluOSVolume.controlPlayback(device,capabilityId,undefined,type);
            return;
          }
          if(type==='toggle'&&typeof capability.value!=='boolean')
            throw new Error('De actuele afspeelstand is niet beschikbaar.');
          return this.writeCapability(device,capability,id,capabilityId,type==='toggle'?!capability.value:type==='on');
        });
      if(numeric)panel.bindings?.confirmMediaVolume?.(item,response?.value);
      succeeded=true;
      this.studio.log('button',message.id,'Knopactie uitgevoerd.');
    } catch(error) {
      this.studio.log('error',message.id,`Knopactie mislukt: ${error.message}`);
      if(capabilityId==='speaker_playing')
        void panel.bindings?.resendMediaSource?.(item.status)?.catch(()=>{});
    }
    void panel.bindings?.refreshMedia?.(item,{afterCommand:true,waitFor:succeeded&&
      (trackStep?item.title:type==='toggle'?item.status:undefined)});
    return true;
  }
  /** Executes the action assigned to a physical button gesture. */
  async runGestureAction(device,message,action) {
    if (action==='none' || ButtonFaces.screenTarget(action)) return false;
    try {
      if (action==='next' || action==='previous') await device.setPage(action);
      else await this.actions.executeButtonAction(action);
      this.studio.log('button',message.id,'Knopactie uitgevoerd.');
    } catch (error) {
      this.studio.log('error',message.id,`Knopactie mislukt: ${error.message}`);
    }
    return true;
  }
  /** Selects the long-press action or continuous adjustment. */
  handleHeldButton(device,applied,buttons,side,message) {
    if (!ButtonFaces.canAssignLongPress(buttons,side))
      return this.runHeldStep(device,applied,buttons,side,message);
    if (message.event==='repeat') return false;
    const version = Number(/^0\.3\.(\d+)$/.exec(device.firmwareVersion || '')?.[1]);
    return version >= 80 && this.runGestureAction(device,message,ButtonFaces.action(buttons,side,'longpress'));
  }
  /** Sends a grouped gesture through each member's own authorized action route. */
  async runDeviceGroup(d,message,applied,panel,item,lampLayout) {
    const button=message.idx+1;
    const custom=DevicePages.lampPressEvent(message.code);
    const command=custom?null:DevicePages.deviceAction(item,panel,button,message.code,lampLayout);
    if(!custom&&!command)return false;
    this.deviceGroupWrites??=new Set();
    const key=message.id+'|'+item.id;
    if(this.deviceGroupWrites.has(key))return true;
    const current=()=>AppliedDesigns.runtime(this.studio.homey.settings)[message.id]===applied;
    const peerId=applied.native?.values.find(binding=>binding.peerId)?.peerId;
    const settings=this.studio.homey.settings;
    const peerRequest={peerId,panelId:d.nativeId,token:applied.native?.token};
    const remote=device=>DisplayModel.templateSourceController(device.id)==='Home Assistant';
    this.deviceGroupWrites.add(key);
    try {
      let on;
      if(message.code===240||DevicePages.groupLampToggle(item,command)){
        const local=item.groupMembers.filter(device=>!remote(device)).map(device=>device.status);
        const foreign=item.groupMembers.filter(remote).map(device=>device.status);
        const [own,peer]=await Promise.all([
          local.length?this.studio.previewValues(local):null,
          foreign.length?StudioPanelPeers.readTemplatePower(settings,{...peerRequest,sources:foreign}):[],
        ]);
        const readings=[...(own?.devices||[]).flatMap(device=>device.capabilities.map(capability=>capability.value)),...peer];
        if(readings.length!==item.groupMembers.length||
           readings.some(value=>![true,false,'true','false','on','off'].includes(value)))
          throw Error('De actuele schakelstand van de groep is niet beschikbaar.');
        on=readings.some(DevicePages.lampIsOn);
      }
      if(!current())return true;
      const commands=custom?DevicePages.lampPressCommands(item,message.code,on):DevicePages.groupCommands(item,command,on);
      const results=await Promise.allSettled(commands.map(({device,action})=>{
        if(remote(device))return StudioPanelPeers.templateAction(settings,{...peerRequest,action});
        if(device.actions?.length===7)return this.runMediaGesture(d,message,device,action);
        return this.actions.executeButtonAction(action);
      }));
      if(results.some(result=>result.status==='rejected'))
        throw Error('Een of meer apparaten hebben de groepsactie niet bevestigd.');
      this.studio.log('button',message.id,'Groepsactie uitgevoerd.');
    }catch(error){this.studio.log('error',message.id,`Groepsactie mislukt: ${error.message}`);}
    finally{this.deviceGroupWrites.delete(key);}
    return true;
  }

  /** Keep cover starts and releases ordered, even for slow peers and groups. */
  async handleButton(d,message){
    const code=message.code;
    if(code!==DevicePages.COVER_STOP&&code!==DevicePages.overviewShortcuts.primary&&code!==DevicePages.overviewShortcuts.close)
      return this.dispatchButton(d,message);
    const applied=AppliedDesigns.runtime(this.studio.homey.settings)[message.id];
    const panel=applied?.state?.panels.find(entry=>entry.id===message.id);
    const item=panel&&DevicePages.deviceEntry(panel,message.context,message.page);
    if(!item?.coverType)return this.dispatchButton(d,message);
    const key=JSON.stringify([message.id,message.page,item.id]);
    this.coverWrites??=new Map();
    const previous=this.coverWrites.get(key);
    const execute=()=>AppliedDesigns.runtime(this.studio.homey.settings)[message.id]===applied?
      this.dispatchButton(d,message):false;
    const pending=previous?previous.then(execute,execute):execute();
    this.coverWrites.set(key,pending);
    try{return await pending;}
    finally{if(this.coverWrites.get(key)===pending)this.coverWrites.delete(key);}
  }

  /** Coalesce presses per vehicle, including grouped events from the panel. */
  selectCarTarget(d,message,applied,t,key,steps){
    const car=DevicePages.car, id=t.device, previous=this.carTargets.get(id);
    clearTimeout(previous?.timer);
    const active=()=>AppliedDesigns.runtime(this.studio.homey.settings)[message.id]===applied&&!d.deleted&&!d.disabled&&!d.stopped;
    const show=value=>{
      if(!active()||!d.bindings)return;
      d.bindings.setValue(key.source,{type:'string',value});
      void d.bindings.enqueueSource(d.bindings.generation,key.source).catch(()=>{});
    };
    const fail=()=>this.studio.log('error',message.id,'Auto-opdracht mislukt.');
    const devices=this.studio.app.api.devices;
    const load=()=>devices.getDevice({id,$cache:false,$updateCache:false});
    const same=previous?.source===t.target.source;
    if(previous&&previous.panel!==message.id)previous.reset();
    // Only the first press reads Homey. Repeated presses continue the same pending selection.
    const start=same?previous.level:load().then(device=>{
      if(device.available===false)throw Error('Auto niet beschikbaar.');
      return car.currentTarget(t,cap=>device.capabilitiesObj?.[cap]?.value);
    });
    const level=start.then(value=>car.nextTarget(key.levels,value,steps));
    const pending={source:t.target.source,panel:message.id,level,reset:()=>show(key.name)};
    this.carTargets.set(id,pending);
    const current=()=>this.carTargets.get(id)===pending&&active();
    const finish=()=>{
      if(this.carTargets.get(id)!==pending)return;
      this.carTargets.delete(id);
      pending.reset();
    };
    level.then(value=>{if(current())show(value+'%');}).catch(()=>{finish();fail();});
    pending.timer=setTimeout(async()=>{
      try{
        const value=await level;
        if(!current())return;
        const device=await load();
        if(!current()||device.available===false||car.currentTarget(t,cap=>device.capabilitiesObj?.[cap]?.value)===value)return;
        await this.writeCarTarget(device,t.target.source,value,current);
      }catch{fail();}
      finally{finish();}
    },5000);
    return true;
  }

  /** Revalidate the actual vehicle and its writable range immediately before sending. */
  async writeCarTarget(device,source,level,current){
    const car=DevicePages.car,api=this.studio.app.api,spec=car.limitCard(device);
    if(spec&&source===spec.source){
      const id='homey:device:'+device.id+':'+source;
      const card=await api.flow.getFlowCardAction({id});
      if(!car.targetCard(card,device)?.levels.includes(level)||!current())return false;
      if(await api.flow.runFlowCardAction({id,args:{[spec.name]:spec.type==='dropdown'?String(level):level}})===false)
        throw Error('Laaddoel geweigerd.');
    }else{
      const live=car.describe({id:device.id,driverId:device.driverId,class:device.class,
        capabilities:Object.values(device.capabilitiesObj||{})});
      if(live?.target?.source!==source||!live.target.levels.includes(level)||!current())return false;
      const value=device.capabilitiesObj[source].type==='enum'?String(level):level;
      await device.setCapabilityValue({capabilityId:source,value});
    }
    return true;
  }

  /** Routes physical input using the confirmed panel design. */
  async dispatchButton(d,message){
    if(message.id!==d.getData().id)return false;
    const a=AppliedDesigns.runtime(this.studio.homey.settings)[message.id];
    if(!a?.active)return false;
    const connector=Math.floor(message.idx/2),side=message.idx%2;
    const settings=d.getSettings();
    const multi = message.event==='double' || message.event==='triple';
    const held = message.event==='longpress' || message.event==='repeat';
    let deferredNavigation = false;
    let action;
    const mainConnector = d.connectors?.some(c => c.id===connector && DisplayModel.isMainDisplay(c)) ??
      [2,3].includes(settings[`connect${connector}Type`]);
    const panel = a.state.panels.find(panel=>panel.id===message.id);
    if(DevicePages.isDeviceInput(message.context,message.idx+1,message.code)){
      const direct=panel&&DevicePages.deviceEntry(panel,message.context,message.page);
      const group=!direct&&DevicePages.isMediaGroupContext(message.context);
      const item=direct||(group&&panel&&DevicePages.deviceEntry(panel,DevicePages.mediaGroupDeviceContext(message.context),message.page));
      if (!item || message.event!=='click') return false;
      if(DevicePages.mediaEvent(message.code)){
        const owner=panel.pages.filter(p=>p.enabled)[message.page-1];
        const template=DevicePages.resolve(a.state,owner?.templateId);
        if(template?.kind!=='media'||!DevicePages.layout(panel).select.includes(message.idx+1)||
          !(template.mediaGestures||template.mediaLayout)||
          !DevicePages.mediaGestures(template).some(id=>DevicePages.mediaPressCode(id)===message.code))return false;
      }
      if(group){
        if(item.actions?.length!==7||!item.groups?.length)return false;
        if(message.code===29){void d.bindings?.refreshMedia?.(item);return true;}
        const action=DevicePages.mediaGroupDeviceAction(item,panel,message.idx+1,message.code);
        if(!action)return false;
        try{
          if(DisplayModel.templateSourceController(item.id)==='Home Assistant'){
            const peerId=a.native?.values.find(binding=>binding.peerId)?.peerId;
            if(!peerId||!a.native?.token)return false;
            await StudioPanelPeers.templateAction(this.studio.homey.settings,{peerId,panelId:d.nativeId,token:a.native.token,action});
          }else{
            const {members}=await this.studio.controlMediaGroup(action);
            for(const player of DevicePages.entries(panel)){
              if(player.actions?.length===7&&members.includes(DevicePages.mediaPlayerId(player.status)))
                void d.bindings?.refreshMedia?.(player,{afterCommand:true});
            }
          }
        }catch(error){this.studio.log('error',message.id,`Groepsbediening mislukt: ${error.message}`);}
        return true;
      }
      const page=panel.pages.filter(p=>p.enabled)[message.page-1];
      const model=DevicePages.resolve(a.state,page?.templateId);
      const lampLayout=DevicePages.mediaFavoriteCode(message.code)&&model?.lampGestures?.includes('scenes')?
        undefined:model?.lampLayout;
      const custom=DevicePages.lampPressEvent(message.code);
      if(custom&&!DevicePages.lampPressAllowed(model,panel,message.idx+1,message.code))return false;
      if(message.sceneToken){
        if(message.sceneToken!==a.native?.token||item.groupMembers||item.actions?.length!==5||
           DevicePages.resolve(a.state,page?.templateId)?.kind!=='lamp'||message.idx+1!==DevicePages.lampKeys(panel)[0]||
           lampLayout&&!DevicePages.lampSceneKey(panel,lampLayout)&&!model.lampGestures?.includes('scenes'))return false;
        const remote=DisplayModel.templateSourceController(item.status)==='Home Assistant';
        const peerId=remote&&a.native.values.find(row=>row.peerId)?.peerId;
        if(remote&&!peerId)return false;
        const request=remote? action=>StudioPanelPeers.templateAction(this.studio.homey.settings,
          {peerId,panelId:d.nativeId,token:a.native.token,action}):null;
        await require('../../StudioLightScenes').handle(this.studio,d.nativeId,message,item.status,request);
        return true;
      }
      // Match the physical faces in the confirmed placement, including pre-sort designs.
      const controls=item.coverType&&!a.native?.sortedCoverPresets?{...panel,sortedCoverPresets:false}:panel;
      if(item.groupMembers)return this.runDeviceGroup(d,message,a,controls,item,item.coverType?page.coverLayout:lampLayout);
      if(message.code===30||DevicePages.mediaGroupCode(message.code)){
        if(item.actions?.length!==7||!item.groups?.length)return false;
        const button=message.idx+1;
        const keys=DevicePages.mediaKeys(panel);
        if(message.code===30&&button!==(keys[4]||keys[0])&&button!==keys[0])return false;
        const command=DevicePages.mediaGroupPress(panel,item,button,message.code);
        if(message.code!==30&&!command)return false;
        await d.bindings?.refreshMediaGrouping(item,{command});
        return true;
      }
      if(message.code===29){
        if(item.actions?.length!==7)return false;
        void d.bindings?.refreshMedia?.(item);
        return true;
      }
      const action=custom?DevicePages.lampPressCommands(item,message.code)[0]?.action:
        DevicePages.action(controls,message.context,message.idx+1,message.page,message.code,lampLayout);
      if(!action)return false;
      if(DisplayModel.templateSourceController(item.id)==='Home Assistant'){
        const peerId=a.native?.values.find(binding=>binding.peerId)?.peerId;
        if(!peerId||!a.native?.token)return false;
        this.remoteTemplateWrites??=new Set();
        const key=message.id+'|'+item.id;
        if(this.remoteTemplateWrites.has(key))return true;
        this.remoteTemplateWrites.add(key);
        try{
          await StudioPanelPeers.templateAction(this.studio.homey.settings,{peerId,panelId:d.nativeId,token:a.native.token,action});
        }catch(error){this.studio.log('error',message.id,`Knopactie mislukt: ${error.message}`);}
        finally{this.remoteTemplateWrites.delete(key);}
        return true;
      }
      if(action.startsWith('scene|')){
        await require('../../StudioLightScenes').activate(this.studio,action,item.scenes);
        return true;
      }
      if(item.actions?.length===7){
        if(!DevicePages.mediaFavoriteCode(message.code))return this.runMediaGesture(d,message,item,action);
        try {
          await this.actions.executeButtonAction(action);
          this.studio.log('button',message.id,'Knopactie uitgevoerd.');
          void d.bindings?.refreshMedia?.(item,{afterCommand:true,waitFor:item.title||item.status});
        } catch(error) {
          this.studio.log('error',message.id,`Knopactie mislukt: ${error.message}`);
          void d.bindings?.resendMediaSource?.(item.status)?.catch(()=>{});
        }
        return true;
      }
      if (DevicePages.lampRepeat(message.code) || DevicePages.overviewAdjustment(message.code)) {
        const [, id, capability] = action.split('|');
        if (this.actions.hasPendingWrite(id,capability)) return true;
      }
      return this.runGestureAction(d,message,action);
    }
    const page = panel?.pages.filter(page=>page.enabled)[message.page-1];
    if (!page) return false;
    const pageLink=!message.context&&DevicePages.activeNavigationEntry(a.state,panel,page,message.idx+1);
    if (pageLink&&(pageLink.gesture===message.event||pageLink.gesture==='longpress'&&message.event==='repeat')) return true;
    const template=DevicePages.resolve(a.state,page.templateId);
    if(!message.context&&template?.kind==='car'){
      const car=DevicePages.car;
      const choice=template.target&&a.native?.values?.find(row=>row.carLabel&&row.source===car.choiceSource(template));
      const keys=car.keys(panel,template,!choice);
      const cycle=keys.find(k=>k.levels&&k.button===message.idx+1);
      if(cycle){
        const steps=['click','double','triple'].indexOf(message.event)+1;
        return !!steps&&this.selectCarTarget(d,message,a,template,{...cycle,name:choice.carLabel},steps);
      }
      const key=keys.find(k=>k.button===message.idx+1&&k.gesture===message.event);
      if(!key?.role)return Boolean(key);
      const role=key.role, cap=template.controls[role], api=this.studio.app.api;
      try{
        const device=await api.devices.getDevice({id:template.device,$cache:false,$updateCache:false});
        if(device.available===false||AppliedDesigns.runtime(this.studio.homey.settings)[message.id]!==a)return false;
        if(role==='target')return await this.writeCarTarget(device,template.target.source,key.level,
          ()=>AppliedDesigns.runtime(this.studio.homey.settings)[message.id]===a);
        if(role==='heat'||role==='charge'){
          const live=DevicePages.car.describe({...device,id:device.id,driverId:device.driverId,class:device.class,
            capabilities:Object.values(device.capabilitiesObj||{})});
          if(live?.controls[role]!==cap||key.command==='toggle'&&typeof device.capabilitiesObj[cap]?.value!=='boolean')return false;
          return this.runGestureAction(d,message,key.action);
        }
        const id='homey:device:'+device.id+':'+cap;
        const card=await api.flow.getFlowCardAction({id});
        if(card.deprecated||card.id!==id||DevicePages.car.cardRole(cap)!==role||!Array.isArray(card.args)||card.args.length||
          AppliedDesigns.runtime(this.studio.homey.settings)[message.id]!==a)return false;
        await api.flow.runFlowCardAction({id,args:{}});
      }catch{
        this.studio.log('error',message.id,'Auto-opdracht mislukt.');
      }
      return true;
    }
    if(!message.context&&template?.kind==='charger'){
      const key=DevicePages.chargerKeys(panel,template).find(key=>key.button===message.idx+1&&key.gesture===message.event);
      if(key?.action)return this.runGestureAction(d,message,key.action);
      return Boolean(key);
    }
    const connectors=Array.from({length:8},(_,i)=>i).filter(i=>settings[`connect${i}Type`]===1);
    const contextual = message.context ? a.native?.contextButtons?.[message.context] : null;
    if (message.context && (!mainConnector || !contextual)) return false;
    const buttons = mainConnector ? contextual || a.state.screens.find(screen=>screen.id===page.screen)?.mainButtons :
      a.state.modules.find(module=>module.id===page.modules[connectors.indexOf(connector)]);
    const gestureAction=ButtonFaces.action(buttons,side,message.event);
    if (pageLink&&message.event==='click'&&['next','previous'].includes(gestureAction)) return true;
    if (gestureAction.startsWith('switch|')) return true;
    if (a.native?.localPageRoutes&&['next','previous'].includes(gestureAction)&&
        panel.pages.some(candidate=>candidate.enabled&&DevicePages.isSwitch(a.state,candidate))) return true;
    if (ButtonFaces.pageTarget(gestureAction)!==null) {
      const destination=ButtonFaces.pageNumber(panel,gestureAction);
      try {
        if (!a.native?.localPageRoutes && destination && destination!==message.page) await d.setPage(destination);
      } catch (error) {
        this.studio.log('error',message.id,`Pagina wisselen mislukt: ${error.message}`);
      }
      return true;
    }
    if (mainConnector) {
      if (!message.page || !held && !['click','double','triple'].includes(message.event)) return false;
      if (!buttons) return false;
      if (held) return this.handleHeldButton(d,a,buttons,side,message);
      if (multi) return this.runGestureAction(d,message,ButtonFaces.action(buttons,side,message.event));
      action = ButtonFaces.action(buttons,side,message.event);
      if (action==='none' || ButtonFaces.screenTarget(action)) return false;
      try {
        if (action==='next' || action==='previous') {
          // The panel handles navigation on contact only when no other gesture is configured.
          if (ButtonFaces.defersNavigation(buttons,side)) await d.setPage(action);
        } else await this.actions.executeButtonAction(action);
        this.studio.log('button',message.id,'Knopactie uitgevoerd.');
      } catch (error) {
        this.studio.log('error',message.id,`Knopactie mislukt: ${error.message}`);
      }
      return true;
    } else {
      const m=buttons;
      if (multi) return this.runGestureAction(d,message,ButtonFaces.action(m,side,message.event));
      action=m?.actions[side]||'none';
      deferredNavigation=ButtonFaces.defersNavigation(m,side);
      if (held && await this.handleHeldButton(d,a,m,side,message)) return true;
      if (ButtonFaces.isMeasurement(m, side)) {
        if (action==='none') return true;
        // A live value uses ordinary click events instead of an on/off view switch.
        if (action.startsWith('toggle|') && message.event==='click')
          return this.runGestureAction(d,message,action);
      }
    }
    const numeric = NumericActions.parse(action);
    if(MqttModel.isMqtt(action)){
      const config=this.studio.verifyMqtt(action,true);
      if(message.event!==config.event)return true;
      const key=`${message.id}:${message.idx}:mqtt:${message.event}`,now=Date.now();
      if(now-(this.lastClicks.get(key)||0)<350)return true;
      this.lastClicks.set(key,now);
      await (this.studio.app.runtime.mqtt || this.studio.app.runtime.externalMqtt()).sendAction(action);
      this.studio.log('button',message.id,'MQTT-bericht verstuurd.');
      return true;
    }
    if(!numeric&&!['next','previous'].includes(action)&&!/^(on|off|flow|advancedflow)\|/.test(action))return false;
    if(message.event!=='click'){return true;}
    const key=message.id+':'+message.idx,now=Date.now();if(now-(this.lastClicks.get(key)||0)<350)return true;this.lastClicks.set(key,now);
    if (numeric) {
      try {
        await this.actions.runNumericButtonAction(numeric);
        this.studio.log('button',message.id,'Waarde aangepast');
      } catch (error) {
        this.studio.log('error',message.id,`Knopwaarde aanpassen mislukt: ${error.message}`);
      }
      return true;
    }
    if(action==='next'||action==='previous') {
      if (deferredNavigation) await d.setPage(action);
      return true;
    }
    if (/^(on|off)\|/.test(action)) {
      await this.actions.executeButtonAction(action);
      return true;
    }
    const [type,id]=action.split('|');await this.actions.runButtonFlow(type,id);
    this.studio.log('button',message.id,'Flow gestart');
    return true;
  }
}

module.exports=StudioPanelInput;
