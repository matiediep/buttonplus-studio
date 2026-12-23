'use strict';

const AppliedDesigns=require('../../StudioAppliedDesigns');
const DesignModel=require('../../StudioDesignModel');
const DevicePages=require('../../../settings/device-pages');
const ColorPalette=require('../../../settings/color-palette');
const {removeRetiredDiagnostics}=require('../../RetiredDiagnostics');
const clone=value=>JSON.parse(JSON.stringify(value));

/** Owns Homey's editor draft updates and startup preparation. */
class StudioDesigns {
  /** Uses Studio's existing storage, panel registry and publication status. */
  constructor(studio) {
    this.studio=studio;
  }

  /** Reads the editor workspace and uses the revision of the saved snapshot. */
  readEditorDraft() {
    const {studio}=this;
    const draft=AppliedDesigns.draft(studio.homey.settings);
    return {state:draft||studio.seed(),syncRevision:studio.sync.revision(draft)};
  }

  /** Applies compatible legacy changes at startup and records them after the draft is written. */
  migrateDraft() {
    const {studio}=this;
    const settings=studio.homey.settings;
    const current=AppliedDesigns.draft(settings);
    const before=studio.sync.revision(current);
    let state=DesignModel.normalizeRetiredGroups(current?clone(current):studio.seed());
    removeRetiredDiagnostics(state);
    state.palette??=ColorPalette.defaults();
    DevicePages.normalizeTemplateNames(state,{preferredIds:state.panels.flatMap(panel=>studio.placedTemplateIds(panel.id))});
    const completed=[];
    if(!settings.get('studioBrightPaletteVersion')){
      ColorPalette.addBrightColors(state);
      completed.push('studioBrightPaletteVersion');
    }
    if(!settings.get('studioMediumPaletteVersion')){
      ColorPalette.addMediumColors(state);
      completed.push('studioMediumPaletteVersion');
    }
    ColorPalette.addTemplateColors(state);
    if(!settings.get('studioLibraryPresetsVersion')){
      for(const module of require('../../StudioPresets').modules(studio.homey,state.palette))
        if(!state.modules.some(item=>item.id===module.id))state.modules.push(module);
      completed.push('studioLibraryPresetsVersion');
    }
    DesignModel.normalizeEditorElements(state);
    const migration='studioIndependentPagesV1';
    const progress=settings.get(migration);
    if(progress!==1){
      if(current){
        try{
          const candidate=require('../../../settings/page-ownership').separate(state);
          if(candidate!==state)DesignModel.validateState(candidate);
          studio.sync.check(before);
          // A stopped process may already have written the replacement draft.
          if(progress?.destination!==before){
            const backup=studio.backup.export();
            studio.backup.prepare(backup);
            require('../../StudioImageStore').write(settings,'studioBeforeImport',backup);
            settings.set(migration,{destination:studio.sync.revision(candidate)});
          }
          state=candidate;
          completed.push(migration);
        }catch{
          studio.app.error?.('Studio kon het ontwerp nog niet omzetten naar zelfstandige pagina’s.');
        }
      }else completed.push(migration);
    }
    if(studio.sync.revision(state)!==before){
      studio.sync.check(before);
      try{studio.sync.writeDraft(state);}
      catch(error){
        if(!current||progress===1)throw error;
        studio.sync.invalidate();
        studio.app.error?.('Studio kon de zelfstandige pagina’s nog niet opslaan.');
        return;
      }
    }
    for(const key of completed)settings.set(key,1);
  }

  /** Updates the name recorded with the draft and the active design. */
  renamePanel(id,name) {
    const {studio}=this;
    if(typeof name!=='string'||!name.trim())return;
    const settings=studio.homey.settings;
    const draftPanel=AppliedDesigns.draft(settings,{layoutOnly:true})?.panels.find(panel=>panel.id===id);
    const rename=state=>({...state,panels:state.panels.map(panel=>panel.id===id?{...panel,name}:panel)});
    // Device initialization usually confirms an unchanged name. Only a write needs the images.
    if(draftPanel&&draftPanel.name!==name)studio.sync.writeDraft(rename(AppliedDesigns.draft(settings)));
    const placedPanel=AppliedDesigns.runtime(settings)[id]?.state?.panels.find(panel=>panel.id===id);
    if(placedPanel&&placedPanel.name!==name){
      const applied=AppliedDesigns.get(settings);
      const placed=applied[id];
      const state=rename(placed.state);
      AppliedDesigns.save(studio.homey.settings,{...applied,[id]:{...placed,state}});
      studio.sync.invalidate();
    }
  }

  /** Validates and writes an editor save against the expected revision. */
  save(incoming,expectedRevision) {
    const {studio}=this;
    if(studio.resettingPanel)throw new Error('Wacht tot de paneelbewerking klaar is.');
    studio.sync.check(expectedRevision);
    const next = incoming && clone(incoming);
    removeRetiredDiagnostics(next);
    const validated=DesignModel.validateState(next);
    validated.palette??=ColorPalette.defaults();
    DesignModel.normalizeEditorElements(validated);
    DevicePages.assertUniqueTemplateNames(validated);
    const old = AppliedDesigns.draft(studio.homey.settings);
    if((old?.pageTemplates||[]).some(template=>!DevicePages.resolve(validated,template.id))){
      const placed=new Set((old?.panels||[]).flatMap(panel=>studio.placedTemplateIds(panel.id)));
      DevicePages.checkTemplateRemoval(old,validated,placed);
    }
    const devices=validated.panels.length?studio.devices():undefined;
    const names=new Map((devices||[]).map(device=>[device.getData().id,device.getName?.()]));
    for (const p of validated.panels) {
      const before = old?.panels.find(x => x.id === p.id);
      if(!before)studio.device(p.id);
      const name=names.get(p.id);if(name)p.name=name;
      p.lastSave = before?.lastSave;
      p.dirty = studio.publication(validated,p.id).needsDeploy;
    }
    studio.sync.writeDraft(validated);
    const changedPrices=new Set((validated.pageTemplates||[]).filter(template=>template.kind==='energy'&&
      DevicePages.pricesChanged(DevicePages.resolve(old||{},template.id),template)).map(template=>template.id));
    if(changedPrices.size)for(const device of devices??studio.devices()){
      const applied=AppliedDesigns.runtime(studio.homey.settings)[device.getData().id];
      if(applied?.active&&applied.native?.values?.some(binding=>changedPrices.has(DevicePages.priceTemplateId(binding.source))))
        device.bindings?.refreshWeather(true);
    }
    return { saved: true,syncRevision:studio.sync.revision(),publication:validated.panels.map(p=>({id:p.id,...studio.publication(validated,p.id)})) };
  }
}

module.exports=StudioDesigns;
