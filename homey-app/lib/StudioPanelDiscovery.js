'use strict';

const {isIPv4}=require('node:net');
const mac=value=>String(value||'').replace(/[:-]/g,'').toLowerCase();

class StudioPanelDiscovery {
  constructor(strategy,panels,onError) {
    this.strategy=strategy;
    this.panels=panels;
    this.onError=onError;
    this.watches=new Map();
    this.onResult=result=>{
      for(const panel of this.panels.values())this.watch(panel,result);
    };
    strategy.on('result',this.onResult);
  }

  attach(panel) {
    for(const result of Object.values(this.strategy.getDiscoveryResults()))this.watch(panel,result);
  }

  watch(panel,result) {
    const known=mac(panel.getSetting('mac')||panel.homey.settings.get('studioPanelIdentities')?.[panel.getData().id]?.mac);
    if(known.length!==12||mac(result.id)!==known)return;
    const previous=this.watches.get(panel);
    if(previous?.result===result)return;
    this.detach(panel);
    const addressChanged=()=>{
      if(isIPv4(result.address))panel.updateDiscoveryAddress(result.address).catch(this.onError);
    };
    result.on('addressChanged',addressChanged);
    this.watches.set(panel,{result,addressChanged});
    addressChanged();
  }

  knows(panel) { return this.watches.has(panel); }

  detach(panel) {
    const watch=this.watches.get(panel);
    if(watch)watch.result.removeListener('addressChanged',watch.addressChanged);
    this.watches.delete(panel);
  }

  close() {
    this.strategy.removeListener('result',this.onResult);
    for(const panel of this.watches.keys())this.detach(panel);
  }
}

module.exports=StudioPanelDiscovery;
