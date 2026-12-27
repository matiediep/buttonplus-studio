'use strict';
const AppliedDesigns=require('./StudioAppliedDesigns');
const Controls=require('./features/panel-control/StudioPanelControls');
const {operations:notificationOperations}=require('./native/PanelNotifications.cjs');

const {translate,localized}=require('./StudioLanguage');
const {detectedRgbConnectors}=require('../settings/display-model');
const Icons=require('../settings/icon-library');
const value=arg=>arg && typeof arg==='object' ? arg.id : arg;
const pinIconSuggestions=['lock','unlock','alarm'];
const sides=arg=>arg==='any'||arg===undefined ? ['left','right'] : [arg];

/** Resolve the event page in the applied, enabled page order even after navigation. */
function buttonPageTokens(settings,id,page) {
  const panel=AppliedDesigns.runtime(settings)[id]?.state?.panels[0];
  return {page,page_name:panel?.pages[page-1]?.name??''};
}

// Existing public card IDs are a compatibility boundary. Their implementations
// operate only on this panel's Studio slots; no group/configuration engine lives here.
class StudioFlows {
  constructor(app) {this.app=app;this.homey=app.homey;this.cards=new Map();}
  panels() {return this.app.studio.devices();}
  panel(arg) {
    if(arg?.getData)return arg;
    const panel=this.panels().find(p=>p.getData().id===value(arg));
    if(!panel)throw new Error('Het geselecteerde paneel is niet beschikbaar.');
    return panel;
  }
  slots(panel) {return this.homey.settings.get('studioSlots')?.[panel.getData().id];}
  configId(args) {return typeof args.config==='object' ? Number(args.config.id) : Number(args.config ?? args.configurationId)-1;}
  /** Reuse the installed SDK manifest instead of parsing another full app definition. */
  register() {
    this.definitions=this.homey.manifest?.flow??require('../app.json').flow;
    for(const [kind,cards]of Object.entries(this.definitions))for(const definition of cards) {
      const isApp=definition.id.endsWith('_app');
      const card=kind==='triggers' ? (isApp ? this.homey.flow.getTriggerCard(definition.id) : this.homey.flow.getDeviceTriggerCard(definition.id))
        : kind==='conditions' ? this.homey.flow.getConditionCard(definition.id) : this.homey.flow.getActionCard(definition.id);
      this.cards.set(definition.id,card);
      card.registerRunListener(kind==='triggers' ? (args,state)=>this.matches(args,state) :
        kind==='conditions' ? args=>localized(this.homey,()=>this.condition(definition.id,args)) : args=>localized(this.homey,()=>this.action(definition.id,args)));
      for(const arg of definition.args||[])if(arg.type==='autocomplete')card.registerArgumentAutocompleteListener(arg.name,
        (query,args)=>{
          if(definition.id==='open_pin_prompt' && arg.name==='icon')return this.pinIconChoices(query);
          const matches=this.choices(arg.name,args).filter(choice=>choice.name.toLowerCase().includes(query.toLowerCase()));
          return arg.name==='incident_icon'?matches.slice(0,20):matches;
        });
    }
  }
  /** Finds supported PIN icons by localized name and renders only the shown previews. */
  pinIconChoices(query) {
    const language=this.homey?.i18n?.getLanguage?.();
    if(!this.pinIcons || this.pinIcons.language!==language){
      const {customIconIds}=require('./StudioIncidents');
      const ids=[...pinIconSuggestions,...customIconIds.filter(id=>!pinIconSuggestions.includes(id))];
      this.pinIcons={language,choices:ids.map(id=>({id,name:translate(this.homey,Icons.get(id).name)}))};
    }
    const search=query.trim().toLowerCase();
    return this.pinIcons.choices.filter(({id,name})=>name.toLowerCase().includes(search)||id.includes(search))
      .slice(0,20)
      .map(choice=>({...choice,icon:'data:image/svg+xml;base64,'+Buffer.from(Icons.svg(choice.id)).toString('base64')}));
  }
  choices(name,args) {
    if(name==='device'||name==='rgb_panel')return this.panels()
      .filter(panel=>name==='device'||detectedRgbConnectors(panel.configuration?.info?.connectors)?.length)
      .map(panel=>({id:panel.getData().id,name:panel.getName()}));
    if(name==='incident_icon'){
      const {customIconIds}=require('./StudioIncidents');
      return customIconIds.map(id=>({id,name:`${translate(this.homey,Icons.get(id)?.name||id)} (${id})`}));
    }
    const panel=this.panel(args.device),slots=this.slots(panel);
    if(name==='connector')return panel.connectors.map(c=>({id:String(c.id),name:String(c.id)}));
    if(name==='page')return [{id:'-1',name:translate(this.homey,'Alle pagina’s')},...Array.from({length:panel.bindings.compiled?.pageCount||0},(_,i)=>({id:String(i+1),name:String(i+1)}))];
    const display=args.display_button==='display';
    if(name==='config'){
      const ids=(display ? [slots?.display] : slots?.buttons||[]).filter(id=>id!==undefined);
      if(!ids.length)return [];
      const configs=this.homey.settings.get(display?'displayConfigurations':'buttonConfigurations');
      return ids.map(id=>({id:String(id),name:(display?configs?.[id]?.name:configs?.[id]?.[1]?.name)||String(id+1)}));
    }
    return [];
  }
  matches(args,state) {
    if(!state)return false;
    if(args.device && value(args.device)!==state.device && args.device?.getData?.().id!==state.device)return false;
    if(args.target && value(args.target)!==state.target)return false;
    if(args.left_right && args.left_right!=='any' && args.left_right!==state.side)return false;
    if(args.connector!==undefined && Number(value(args.connector))!==state.connector)return false;
    if(args.page!==undefined && Number(value(args.page))!==-1 && Number(value(args.page))!==state.page)return false;
    if(args.state!==undefined && args.state!==state.event)return false;
    if(args.display_button!==undefined && args.display_button!==state.type)return false;
    if(args.config!==undefined && this.configId(args)!==state.config)return false;
    return true;
  }
  async fire(id,panel,tokens,state) {
    const card=this.cards.get(id);if(!card)return;
    const definition=this.definitions.triggers.find(c=>c.id===id);
    tokens=Object.fromEntries((definition.tokens||[]).map(token=>[token.name,tokens[token.name]]));
    if(id.endsWith('_app'))await card.trigger(tokens,state);
    else await card.trigger(panel,tokens,state);
  }
  /** Logs verified access and relays correlated requests to Homey Flows. */
  async pinResult(panel,payload) {
    const result=require('./native/PinPrompt').result(payload);
    if(!result)return;
    if(result.outcome==='accepted')
      this.app.studio?.log('pin-access',panel.getData().id,
        result.name ? `${result.name} → ${result.title}` : result.title);
    if(result.id)await this.fire('pin_prompt_result',panel,
      {request_id:result.id,outcome:result.outcome,name:result.name||'',title:result.title||''},{device:panel.getData().id});
  }
  async page(panel,page) {
    const state={device:panel.getData().id,page};
    await this.fire('page_change',panel,{page},state);
    await this.fire('page_change_app',panel,{page},state);
  }
  async button(panel,message,{event,repeatCount}) {
    const connector=Math.floor(message.idx/2),side=message.idx%2 ? 'right':'left';
    const slots=this.slots(panel),bars=panel.connectors.filter(c=>c.type===1),slot=bars.findIndex(c=>c.id===connector);
    const on=panel.buttonValues.get(`${side}_${connector}_${message.page}`)||false;
    const state={device:message.id,side,connector,page:message.page,event,type:slot<0 ? 'display':'button',config:slot<0 ? slots?.display : slots?.buttons[slot]};
    const tokens={left_right:side==='left',connector,state:on,value:String(on),repeatCount,
      ...buttonPageTokens(this.homey.settings,state.device,state.page)};
    for(const id of ['button_event','connector_button_event','connector_button_event_app','config_button_change','config_name_button_change','config_name_button_change_app'])await this.fire(id,panel,tokens,state);
    const specific={long:'button_long_press',released:'button_release'}[event];
    if(specific)await this.fire(specific,panel,tokens,state);
  }
  async state(panel,side,connector,page,on) {
    const state={device:panel.getData().id,side,connector,page};
    const tokens={left_right:side==='left',connector,state:on,...buttonPageTokens(this.homey.settings,state.device,page)};
    await this.fire('button_change',panel,tokens,state);
    await this.fire(on ? 'button_on':'button_off',panel,tokens,state);
  }
  condition(id,args) {
    if(id==='panel_is_sleeping'||id==='panel_sleep_automatic')return this.panel(args.device).readSleepState().then(state=>id==='panel_is_sleeping'?state.asleep:state.automatic);
    if(id==='panel_auto_dim')return Controls.autoBrightnessEnabled(this.panel(args.device));
    if(id==='panel_rear_lighting_mode')
      return Controls.readRearLighting(this.panel(args.device)).then(state=>state.mode===value(args.mode));
    const panel=this.panel(args.device),slots=this.slots(panel),connector=Number(value(args.connector));
    if(id.startsWith('is_display_config'))return slots?.display===this.configId(args);
    if(id.startsWith('is_button_config_on')) {
      const index=slots?.buttons.indexOf(this.configId(args));
      const c=panel.connectors.filter(c=>c.type===1)[index];
      return !!c && sides(args.left_right).some(side=>panel.buttonValues.get(`${side}_${c.id}_${panel.page-1}`)===true);
    }
    if(id.startsWith('is_button_config')) {
      const index=panel.connectors.filter(c=>c.type===1).findIndex(c=>c.id===connector);
      return index>=0 && slots?.buttons[index]===this.configId(args);
    }
    return sides(args.left_right).some(side=>panel.buttonValues.get(`${side}_${connector}_${panel.page-1}`)===true);
  }
  async action(id,args) {
    if(id==='report_incident'||id==='withdraw_incident'){
      const report=id==='report_incident'?{...args,category:value(args.category),
        severity:value(args.severity),icon:value(args.incident_icon)}:null;
      await this.app.studio.setCustomIncident(args.incident_id,report);
      return true;
    }
    const panel=this.panel(args.rgb_panel??args.device);
    if(id==='open_pin_prompt'){
      const firmwareBuild=Number(/^0\.3\.(\d+)$/.exec(panel.firmwareVersion)?.[1]);
      if(!(firmwareBuild>=require('./native/PinPrompt').MIN_BUILD))
        throw new Error('Werk de paneelfirmware bij voor PIN-schermen.');
      if(typeof args.codes!=='string')throw new Error('Vul de pincodes in.');
      let codes;
      const input=args.codes.trim();
      if(input.startsWith('[')){
        try{codes=JSON.parse(input);}catch{throw new Error('Voer een geldige JSON-lijst met name en code in.');}
      }else codes=input.split(',').map(code=>code.trim());
      await this.app.runtime.native.openPinPrompt(panel.nativeId,{
        id:args.request_id,title:args.title,instruction:args.instruction||undefined,icon:value(args.icon)??'',seconds:args.seconds,
        codes,attention:value(args.attention)==='yes',allowCancel:value(args.allow_cancel)!=='no',language:this.homey.i18n.getLanguage(),
        firmwareBuild,attempts:args.attempts,lockoutMinutes:args.lockout_minutes,
      });
      return true;
    }
    if(Object.hasOwn(notificationOperations,id)){
      await Controls.updateNotification(panel,id,{...args,color:value(args.color),
        display_mode:value(args.display_mode) || 'banner',duration_seconds:args.duration_seconds ?? 0});
      return true;
    }
    if(id==='panel_restart')return Controls.restartPanel(panel);
    const sleepModes={panel_sleep_once:'once',panel_sleep_auto:'auto',panel_sleep_wake:'wake',panel_sleep_awake:'awake'};
    if(sleepModes[id]){await panel.controlSleep(sleepModes[id]);return true;}
    if(id.startsWith('upload_gonfigurations')) {const failure=await panel.uploadConfigurations();if(failure)throw new Error(failure);return true;}
    if(id==='set_display_page') {await panel.setPage(args.pageCommand==='index' ? Number(args.index) : args.pageCommand);return true;}
    if(id==='set_info') {await panel.safeSetCapabilityValue('info',args.info);return true;}
    if(id==='set_dim') {
      await Controls.setBrightness(panel,{main:args.large,mini:args.mini,led:args.led});
      return true;
    }
    if(id==='set_panel_auto_dim') {
      await Controls.setBrightnessMode(panel,value(args.mode));
      return true;
    }
    if(id==='set_panel_rear_lighting'||id==='set_panel_rear_rgb') {
      await Controls.setRearLighting(panel,{mode:value(args.mode),color:args.color,percent:args.percent},{partial:true});
      return true;
    }
    if (/(?:led_rgb|_svg|_label|_text)/.test(id))
      throw new Error('Deze tijdelijke wijziging is nog niet beschikbaar voor de eigen paneelfirmware.');
    let connectors=[Number(value(args.connector))];
    if(id.includes('config') && !id.startsWith('switch_')) {
      const config=this.configId(args),slots=this.slots(panel);
      const slot=slots?.buttons.indexOf(config);
      const connector=panel.connectors.filter(c=>c.type===1)[slot];
      if(!connector)throw new Error('Deze configuratie hoort niet bij dit paneel.');
      connectors=[connector.id];
    }
    if(id.startsWith('switch_')) {
      // Studio owns complete page layouts. Retain these card IDs for saved Flows,
      // accepting the assigned layout and rejecting another panel's configuration.
      const slots=this.slots(panel),config=this.configId(args);
      if(id.includes('display')) {if(config!==slots?.display)throw new Error('Kies de Studio-indeling van dit paneel.');}
      else {
        const slot=panel.connectors.filter(c=>c.type===1).findIndex(c=>c.id===Number(args.connector));
        if(config!==slots?.buttons[slot])throw new Error('Kies de Studio-knopmodule van deze aansluiting.');
      }
      return true;
    }
    const requested=Number(value(args.page) ?? -1);
    const max=panel.bindings.compiled?.pageCount||0;
    const pages=requested<=0 ? Array.from({length:max},(_,i)=>i+1) : [requested];
    if(pages.some(page=>!Number.isInteger(page)||page<1||page>max))throw new Error('Ongeldige pagina.');
    for(const connector of connectors) {
      if(!panel.connectors.some(c=>c.id===connector && c.type===1))throw new Error('Selecteer een aangesloten knopmodule.');
      for(const side of sides(args.left_right)) {
        if(!['left','right'].includes(side))throw new Error('Ongeldige knopzijde.');
        if(id.startsWith('turn_')) {await panel.turnButtonOnOff(side,connector,requested<=0?-1:requested,id.startsWith('turn_on'));continue;}
        throw new Error('Deze actie is niet beschikbaar voor het paneel.');
      }
    }
    return true;
  }
}
module.exports=StudioFlows;
