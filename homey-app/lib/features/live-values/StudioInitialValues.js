'use strict';

const AppliedDesigns=require('../../StudioAppliedDesigns');
const {initialValuesFor,initialGroupSize}=require('../../InitialValueQueue');
const {initialPage}=require('../../InitialValuePage');
const panelClock=require('../../native/panel-clock');
const DisplayModel=require('../../../settings/display-model');
const SystemValues=require('../../../settings/system-values');
const OpenMeteo=require('../../OpenMeteo');
const {isClock,isEnergyValue,isMediaGroupSource,bindingSources}=require('./binding-sources');

/** Plans initial values and coordinates replay across paneled designs. */
class StudioInitialValues {
  /** Uses the panel binding lifecycle for reads and ordered writes. */
  constructor(bindings) {
    this.bindings=bindings;
  }

  /** Returns transient startup data only while its design token is valid. */
  primedFor(token) {
    const cached=this.primed;
    return cached?.token===token&&cached.expires>Date.now()?cached:null;
  }

  /** Hands off the short-lived startup reads to the subscription setup. */
  takePrimed() {
    const cached=this.primed;
    clearTimeout(cached?.timer);
    this.primed=null;
    return cached;
  }

  /** Selects initial bindings for the visible page and for background delivery. */
  plan(snapshot,panelId,pageNumber,firmware) {
    const {native,state}=snapshot;
    const cached=snapshot.initialPages?.[pageNumber]??snapshot.initialPages?.[0];
    const {page,kind,sources}=cached||initialPage(state,panelId,pageNumber);
    const visible=[],background=[],audioGroups=[];
    const localClock=panelClock.hasPanelClock(native,firmware);
    for(const binding of native.values){
      if(binding.mediaArt||binding.panelLocal||binding.peerId||localClock&&SystemValues.isPanelTimeSource(binding.source)||
        DisplayModel.sourceController(binding.source)==='Home Assistant')continue;
      if(isMediaGroupSource(binding.source)){audioGroups.push({binding});continue;}
      const matches=sources.has(binding.source)||bindingSources(binding).some(source=>sources.has(source));
      (!page||matches||isClock(binding)||isEnergyValue(binding)&&kind==='energy'||kind==='weather'&&OpenMeteo.isSource(binding.source)?visible:background).push({binding});
    }
    for(const entry of native.switches||[])
      (!page||entry.page===pageNumber?visible:background).push({entry});
    return {visible:audioGroups.concat(visible),background};
  }
  /** Deduplicates a boot or placement replay for the active design token. */
  claimInitialValueWindow(token) {
    const state=this.bindings.panel.switchSyncState;
    const boot=state?.subarray(4,8).toString('hex')===token?state.readUInt32LE(0):undefined;
    const previous=this.initialValueWindow;
    const alreadyStarted=previous?.token===token&&(!boot||!previous.boot||previous.boot===boot);
    this.initialValueWindow={token,boot:boot||(alreadyStarted?previous.boot:undefined)};
    return !alreadyStarted;
  }
  /** Queues visible startup values before the rest of the design. */
  async replayInitialValues(startup,recovering=false) {
    const {panel}=this.bindings;
    const snapshot=AppliedDesigns.runtime(panel.homey.settings)[panel.getData().id];
    if(!snapshot?.native)return;
    const generation=this.bindings.generation;
    const current=()=>generation===this.bindings.generation&&!panel.stopped&&!panel.disabled&&!panel.deleted&&
      AppliedDesigns.runtime(panel.homey.settings)[panel.getData().id]?.native?.token===snapshot.native.token&&
      (!startup||panel.switchSyncState?.subarray(0,9).equals(startup.subarray(0,9))&&
        snapshot.native.token===startup.subarray(4,8).toString('hex'));
    if(!current())return;
    const {visible,background}=this.plan(snapshot,panel.getData().id,startup?startup[8]:panel.page-1,panel.firmwareVersion);
    let size=initialGroupSize([visible.length,background.length]);
    let devices;
    if(startup){
      this.bindings.invalidateNativeValues();
      clearTimeout(this.primed?.timer);
      this.primed=null;
      devices=new Map();
      if(!this.bindings.compiled){
        const timer=setTimeout(()=>{this.primed=null;},10000);
        timer.unref();
        size=Math.max(size,visible.length);
        this.primed={token:snapshot.native.token,expires:Date.now()+10000,devices,timer,visibleSent:visible.length>0};
      }
    }
    const awaiting=({binding,entry})=>!this.bindings.nativeSent.has(binding?`value:${binding.id}`:
      `${entry.index%2?'right':'left'}_${Math.floor(entry.index/2)}_${entry.page}`);
    await this.renderInitialGroups(recovering?visible.filter(awaiting):visible,{visible:true,current,startup,devices,size});
    if(!startup)await this.renderInitialGroups(background,{current,size});
  }
  /** Reads and renders initial values in the shared controller queue. */
  renderInitialGroups(items,{visible=false,current,startup,devices,size}={}) {
    return initialValuesFor(this.bindings.panel.homey.app).run(items,async group=>{
      const selected={values:group.flatMap(({binding})=>binding?[binding]:[]),
        switches:group.flatMap(({entry})=>entry?[entry]:[])};
      if(startup){
        const reads=this.bindings.readStartupSources(selected.values,devices);
        await Promise.all([...reads].map(async ([source,pending])=>{
          const reading=await pending.read;
          if(current()&&this.bindings.values.get(source)===pending.before&&reading?.value!=null)this.bindings.setValue(source,reading);
        }));
      }
      if(!current())return;
      this.bindings.initialRenderDepth=(this.bindings.initialRenderDepth||0)+1;
      try {await this.bindings.enqueue(this.bindings.generation,false,false,startup,{initial:true,selected});}
      finally {this.bindings.initialRenderDepth--;}
    },{visible,current,size});
  }
}

module.exports=StudioInitialValues;
