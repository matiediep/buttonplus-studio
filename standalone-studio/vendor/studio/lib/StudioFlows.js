'use strict';

const manifest=require('../app.json');
const {translate,localized}=require('./StudioLanguage');
const value=arg=>arg && typeof arg==='object' ? arg.id : arg;
const sides=arg=>arg==='any'||arg===undefined ? ['left','right'] : [arg];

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
  register() {
    for(const [kind,cards]of Object.entries(manifest.flow))for(const definition of cards) {
      const isApp=definition.id.endsWith('_app');
      const card=kind==='triggers' ? (isApp ? this.homey.flow.getTriggerCard(definition.id) : this.homey.flow.getDeviceTriggerCard(definition.id))
        : kind==='conditions' ? this.homey.flow.getConditionCard(definition.id) : this.homey.flow.getActionCard(definition.id);
      this.cards.set(definition.id,card);
      card.registerRunListener(kind==='triggers' ? (args,state)=>this.matches(args,state) :
        kind==='conditions' ? args=>localized(this.homey,()=>this.condition(definition.id,args)) : args=>localized(this.homey,()=>this.action(definition.id,args)));
      for(const arg of definition.args||[])if(arg.type==='autocomplete')card.registerArgumentAutocompleteListener(arg.name,
        (query,args)=>this.choices(arg.name,args).filter(choice=>choice.name.toLowerCase().includes(query.toLowerCase())));
    }
  }
  choices(name,args) {
    if(name==='device')return this.panels().map(p=>({id:p.getData().id,name:p.getName()}));
    const panel=this.panel(args.device),slots=this.slots(panel);
    if(name==='connector')return panel.connectors.map(c=>({id:String(c.id),name:String(c.id)}));
    if(name==='page')return [{id:'-1',name:translate(this.homey,'Alle pagina’s')},...Array.from({length:panel.bindings.compiled?.pageCount||0},(_,i)=>({id:String(i+1),name:String(i+1)}))];
    const display=args.display_button==='display';
    if(name==='config')return (display ? [slots?.display] : slots?.buttons||[]).filter(id=>id!==undefined).map(id=>({id:String(id),name:
      (display ? this.app.displayConfigurations[id]?.name : this.app.buttonConfigurations[id]?.[1]?.name)||String(id+1)}));
    return [];
  }
  matches(args,state) {
    if(!state)return false;
    if(args.device && value(args.device)!==state.device && args.device?.getData?.().id!==state.device)return false;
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
    const definition=manifest.flow.triggers.find(c=>c.id===id);
    tokens=Object.fromEntries((definition.tokens||[]).map(token=>[token.name,tokens[token.name]]));
    if(id.endsWith('_app'))await card.trigger(tokens,state);
    else await card.trigger(panel,tokens,state);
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
    const tokens={left_right:side==='left',connector,state:on,value:String(on),page:message.page,repeatCount};
    for(const id of ['button_event','connector_button_event','connector_button_event_app','config_button_change','config_name_button_change','config_name_button_change_app'])await this.fire(id,panel,tokens,state);
    const specific={long:'button_long_press',released:'button_release'}[event];
    if(specific)await this.fire(specific,panel,tokens,state);
  }
  async state(panel,side,connector,page,on) {
    const state={device:panel.getData().id,side,connector,page};
    const tokens={left_right:side==='left',connector,page,state:on};
    await this.fire('button_change',panel,tokens,state);
    await this.fire(on ? 'button_on':'button_off',panel,tokens,state);
  }
  condition(id,args) {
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
    const panel=this.panel(args.device);
    if(id.startsWith('upload_gonfigurations')) {const failure=await panel.uploadConfigurations();if(failure)throw new Error(failure);return true;}
    if(id==='set_display_page') {await panel.setPage(args.pageCommand==='index' ? Number(args.index) : args.pageCommand);return true;}
    if(id==='set_info') {await panel.safeSetCapabilityValue('info',args.info);return true;}
    if (id === 'set_dim') {
      for (const [key,screen] of [['large','main'],['mini','mini'],['led','led']]) {
        if (!Number.isFinite(args[key]) || args[key] < 0 || args[key] > 100)
          throw new Error('Helderheid moet tussen 0 en 100 liggen.');
        await this.app.runtime.native.command(panel.nativeId,`brightness/${screen}/set`,
          String(Math.round(args[key])),`brightness/${screen}/ack`);
      }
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
