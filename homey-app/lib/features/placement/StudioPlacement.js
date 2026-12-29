'use strict';

const {randomBytes,randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const DevicePages=require('../../../settings/device-pages');
const DisplayModel=require('../../../settings/display-model');
const {MIN_BUILD: CUSTOM_ICON_BUILD}=require('../../../settings/custom-icons');
const AppliedDesigns=require('../../StudioAppliedDesigns');
const Configuration=require('../../StudioConfiguration');
const {hasRetiredDiagnostics,removeRetiredDiagnostics}=require('../../RetiredDiagnostics');
const PlacementSetup=require('./PlacementSetup');

const clone=value=>JSON.parse(JSON.stringify(value));

// This firmware understands the complete grouped audio layout.
const AUDIO_LAYOUT_BUILD=339;

/** Checks whether this panel has a placed audio page with devices. */
function hasAudioPage(state,id){
  return state?.panels.find(panel=>panel.id===id)?.pages.some(page=>page.enabled&&
    page.devices?.length&&DevicePages.resolve(state,page.templateId)?.kind==='media');
}

/** Copy only editable placement data. Old diagnostic pages require workspace-wide cleanup. */
function placementState(design,id){
  if(hasRetiredDiagnostics(design)){
    const state=structuredClone(design);
    removeRetiredDiagnostics(state);
    return state;
  }
  return {...design,panels:design.panels.map(panel=>panel.id===id?structuredClone(panel):panel)};
}

const Images=require('../../StudioImageStore');
class StudioPlacement {
  constructor(studio) {
    this.studio=studio;
    this.setup=new PlacementSetup(this);
    this.deploymentJobs=new Map();
    this.uploading=new Set();
    this.designConflicts=new Set();
  }

  /** Load archive handling only for a placement or a recovery request. */
  get archive(){
    return this.placementArchive??=new (require('./PlacementArchive'))(this);
  }

  deploymentInfo(job) {
    return {operationId:job.id,panelId:job.panelId,status:job.status,startedAt:job.startedAt,
      error:job.error,timings:job.timings,progress:job.progress};
  }
  startDeployment(id,operationId=randomUUID(),resetDefault=false,handover,expectedRevision) {
    const studio=this.studio;
    if(typeof operationId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(operationId))throw new Error('Ongeldige plaatsingsopdracht.');
    const previous=this.deploymentJobs.get(operationId);
    if(previous){if(previous.panelId!==id||previous.resetDefault!==resetDefault||previous.handover!==!!handover||previous.expectedRevision!==expectedRevision)throw new Error('Ongeldige plaatsingsopdracht.');return this.deploymentInfo(previous);}
    if(expectedRevision!==undefined)studio.sync.check(expectedRevision);
    const draft=AppliedDesigns.draft(studio.homey.settings);
    const draftRevision=studio.sync.revision(draft);
    const running=[...this.deploymentJobs.values()].find(job=>job.panelId===id&&job.status==='running');
    if(running&&(expectedRevision!==undefined||running.draftRevision!==draftRevision))throw new Error('Er loopt al een paneelbewerking.');
    if(running&&running.resetDefault===resetDefault&&running.handover===!!handover)return this.deploymentInfo(running);
    if(studio.busy||(resetDefault||handover)&&(studio.pairingPanels?.has(id)||
      ['uploading','running'].includes(studio.firmwareService?.job?.status)))throw new Error('Er loopt al een paneelbewerking.');
    studio.device(id);
    for(const [key,job]of this.deploymentJobs)if(job.status!=='running'&&this.deploymentJobs.size>=8){
      this.deploymentJobs.delete(key);
      job.storedResult?.close();
    }
    const job={id:operationId,panelId:id,resetDefault,handover:!!handover,expectedRevision,draftRevision,templateIds:DevicePages.templateIdsForPanel(draft,id),status:'running',startedAt:new Date().toISOString(),progress:{stage:'preparing'}};
    this.deploymentJobs.set(operationId,job);
    studio.deploy(id,{resetDefault,handover,expectedRevision,onProgress:progress=>{job.progress=progress;}}).then(result=>{
      if(studio.app.runtime?.closed)return;
      job.storedResult=require('./store-result')(result);
      job.timings=result.timings;job.status='succeeded';
      studio.app.runtime?.diagnostics?.limited('deployment-finish','panel-design');
    }).catch(error=>{
      studio.app.runtime?.diagnostics?.error('panel-design',error);
      job.status='failed';
      job.error=error.code==='PANEL_REPLY_TIMEOUT'
        ?'Het paneel reageerde niet op het plaatsen van de configuratie. Controleer de verbinding en probeer opnieuw.':error.message;
    });
    return this.deploymentInfo(job);
  }
  deploymentStatus(operationId) {
    const job=this.deploymentJobs.get(operationId);
    if(!job)throw new Error('Deze plaatsingsopdracht is niet meer beschikbaar. Open de configuratie opnieuw om de paneelstatus te controleren.');
    const info=this.deploymentInfo(job);
    if(job.status!=='succeeded')return info;
    const result=job.storedResult.read();
    this.studio.app.runtime?.schedulePlacementCleanup?.();
    return {...info,result};
  }
  /** Compiles and places either a saved draft or an explicitly selected confirmed design. */
  async deployNative(device, options) {
    const studio=this.studio;
    const runtime=studio.app.runtime;
    studio.busy = true;
    const started = Date.now();
    const timings = {};
    const id = device.getData().id;
    this.uploading.add(id);
    if(options.resetDefault)this.resettingPanel=id;
    try {
      device.bindings?.stopArtwork?.();
      await runtime?.preparePlacementMemory?.(id);
      const draft=AppliedDesigns.draft(studio.homey.settings);
      const revision=options.expectedRevision??(options.resetDefault||options.handover?studio.sync.revision(draft):undefined);
      const native = runtime.native;
      const hardware = await studio.readConfirmed(device);
      if(options.audioUpgradeToken&&options.audioUpgradeToken!==hardware.designToken)
        return;
      if(options.blankRecovery&&!this.setup.canPlaceStarter(hardware))
        throw new Error('Het paneel heeft al een ander ontwerp. Lees de configuratie eerst terug.');
      let design=options.state||draft;
      if(options.handover){
        const {mac,designToken}=options.handover;
        if(hardware.info.mac?.toLowerCase()!==mac)
          throw new Error('Het paneel of het ontwerp is gewijzigd sinds de overdracht.');
        const pending=AppliedDesigns.pending(studio.homey.settings,id);
        if(pending?.handover&&pending.handoverSource===designToken&&
           this.confirmPanelPlacement(device,hardware.designToken,hardware.designSize)){
          timings.confirmedMs=Date.now()-started;
          return this.placementResult(draft,[],timings);
        }
        if(hardware.designToken!==designToken)
          throw new Error('Het paneel of het ontwerp is gewijzigd sinds de overdracht.');
        const transfer=options.handover.design;
        const archive=hardware.designSize?await native.readConfiguration(device.nativeId):null;
        const Archive=require('../../native/ConfigurationArchive');
        if(hardware.designSize&&(!archive||archive.panelId!==device.nativeId||
           archive.controller.kind!=='desktop'||archive.controller.host))
          throw new Error('De actieve configuratie komt niet van Studio Desktop.');
        if(!hardware.designSize||transfer?.mode==='starter'&&
           archive?.starterFingerprint===transfer.fingerprint&&
           Archive.designFingerprint(transfer.saved,device.nativeId)===transfer.fingerprint){
          if(options.handover.newDevice||!draft?.panels.some(panel=>panel.id===id))
            design=await studio.createStarterDesign(device,hardware,()=>draft||studio.seed(),{handover:true,rebuild:true});
        }else{
          studio.icons.merge(archive.customIcons||[]);
          const active=archive.state;
          const saved=transfer?.saved;
          if(saved&&Archive.designFingerprint(saved,device.nativeId)!==Archive.designFingerprint(active,device.nativeId)){
            saved.panels[0].id=id;
            const retained={...Images.read(studio.homey.settings,'studioDesktopHandoverDrafts'),[id]:saved};
            Images.write(studio.homey.settings,'studioDesktopHandoverDrafts',retained);
          }
          active.panels[0].id=id;
          design=Archive.mergeState(draft||studio.seed(),active);
        }
      }
      if(options.resetDefault){
        const StarterDesign=require('../../../settings/starter-design');
        studio.verifyPanelIdentity(device,hardware);
        if(!(StarterDesign.firmwareBuild(hardware.info.firmware)>=StarterDesign.minimumFirmware))
          throw new Error('Voor het herstellen van de standaardconfiguratie is paneelfirmware 0.3.195 of hoger nodig. Werk het paneel bij en probeer opnieuw.');
        if(!draft?.panels.some(panel=>panel.id===id))throw new Error('Deze paneelconfiguratie bestaat niet meer.');
        design=await studio.createStarterDesign(device,hardware,()=>draft,{rebuild:true});
      }
      const state=placementState(design,id);
      const build = Number(/^0\.3\.(\d+)$/.exec(hardware.info.firmware || '')?.[1]);
      if (build >= CUSTOM_ICON_BUILD) {
        try { studio.icons.merge(await studio.icons.readPanel(device)); }
        catch (error) {
          if(error.code!=='PANEL_CUSTOM_ICONS_UNAVAILABLE') throw error;
          hardware.customIconsAvailable=false;
        }
      }
      const panel = state.panels.find(p => p.id === id);
      if(!panel)throw new Error('Paneel bestaat niet.');
      const warnings=[];
      const optional=async (read,feature)=>{
        try {return await read();}
        catch(error){warnings.push(`${feature}: ${error.message}`);}
      };
      for(const page of panel.pages)if(page.enabled&&DevicePages.resolve(state,page.templateId)?.kind==='cover')
        page.devices=page.devices.map(DevicePages.simpleShutter);
      if(build>=DevicePages.LAMP_SCENES_BUILD&&build<DevicePages.LAMP_SCENE_LAYOUT_BUILD)
        await optional(()=>require('../../StudioLightScenes').populate(studio,state,panel),'Scènes');
      let artwork;
      const audio=hasAudioPage(state,id);
      const energy=panel.pages.some(page=>page.enabled&&DevicePages.resolve(state,page.templateId)?.kind==='energy');
      // Drop the raw inventory before awaiting network calls to players.
      let players;
      if(audio&&build>=DevicePages.MEDIA_FAVORITES_BUILD){
        const readPlayers=async()=>{
          const devices=Object.values(await studio.app.api.devices.getDevices());
          if(energy)hardware.energyCharger=DevicePages.overviewCharger(devices);
          const {isPlayer}=require('../../BluOSVolume'),{isSonos}=require('../../StudioSonos');
          return devices.filter(device=>isPlayer(device)||isSonos(device));
        };
        players=options.audioUpgradeToken?await readPlayers():await optional(readPlayers,'Homey-apparaten');
      }
      if(energy&&!players)hardware.energyCharger=await optional(()=>studio.energyOverviewCharger(),'Laadpaal');
      if(players){
        const ids=new Set(panel.pages.filter(page=>page.enabled&&DevicePages.resolve(state,page.templateId)?.kind==='media')
          .flatMap(page=>page.devices.map(device=>device.status.split('|')[0])));
        if(ids.size){
          const includeArtwork=build>=DevicePages.FAVORITE_ART_BUILD&&Boolean(DevicePages.mediaKeys(panel)[1]);
          const favorites=await optional(()=>studio.mediaFavorites(ids,{includeArtwork,players}),'Mediafavorieten');
          if(favorites){
            DevicePages.applyMediaFavorites(state,id,favorites);
            if(includeArtwork && hardware.info.diagnostics?.favoriteCache===1)
              artwork=DevicePages.favoriteReferences(favorites);
            else if(includeArtwork)
              artwork=await require('../../StudioFavoriteArtwork').prepareInWorker(favorites,build>=DevicePages.FAVORITE_LARGE_ART_BUILD?
                DevicePages.FAVORITE_LARGE_ART_SIZE:DevicePages.FAVORITE_ART_SIZE);
          }
        }
      }
      let audioLayout;
      if(build>=DevicePages.MEDIA_GROUP_BUILD&&players){
        const readGroups=async()=>studio.mediaGroups.catalogue(players);
        const groups=options.audioUpgradeToken?await readGroups():await optional(readGroups,'Mediagroepen');
        if(groups){
          DevicePages.applyMediaGroups(state,id,groups);
          if(build>=AUDIO_LAYOUT_BUILD)audioLayout=AUDIO_LAYOUT_BUILD;
        }
      }
      players=undefined;
      const previous = AppliedDesigns.get(studio.homey.settings)[id];
      hardware.heatActivities=Object.fromEntries((previous?.native?.values||[]).filter(binding=>binding.heatTarget)
        .map(binding=>[binding.heatTarget,{source:binding.source,kind:binding.heatActivityKind}]));
      const thermostatTargets=new Set(panel.pages
        .filter(page=>page.enabled&&DevicePages.resolve(state,page.templateId)?.kind==='heat')
        .flatMap(page=>page.devices.map(device=>device.target)));
      const thermostatReads=new Map();
      await Promise.all([...thermostatTargets].map(async target=>{
        if(hardware.heatActivities[target]||DisplayModel.templateSourceController(target)==='Home Assistant')return;
        const deviceId=target.split('|')[0];
        if(!thermostatReads.has(deviceId))thermostatReads.set(deviceId,
          optional(()=>studio.app.api.devices.getDevice({id:deviceId}),'Verwarmingsstatus'));
        const device=await thermostatReads.get(deviceId);
        const activity=DevicePages.heatActivity(target,Object.values(device?.capabilitiesObj||{}));
        if(activity)hardware.heatActivities[target]=activity;
      }));
      await runtime?.preparePlacementMemory?.(id);
      timings.preflightMs = Date.now() - started;
      const slots = studio.homey.settings.get('studioSlots') || {};
      if (!slots[id]) {
        const occupied = new Set(Object.values(slots).map(slot => slot.display));
        const display = Array.from({length:13}, (_value, i) => i).find(i => !occupied.has(i));
        if (display === undefined) throw new Error('Studio ondersteunt maximaal 13 paneelconfiguraties.');
        slots[id] = {display,buttons:[display*3,display*3+1,display*3+2]};
      }
      const migration=studio.starterMigration(id);
      if(options.starter){
        const StarterDesign=require('../../../settings/starter-design');
        if(panel.starterBase!==hardware.designToken||
           !(StarterDesign.firmwareBuild(hardware.info.firmware)>=StarterDesign.minimumFirmware)||
           !(studio.canPlaceStarter(hardware)||migration&&!migration.completed&&migration.token===hardware.designToken&&
             await studio.ownsActiveDesign(device,hardware))) {
          throw new Error('Het paneel heeft al een ander ontwerp. Lees de configuratie eerst terug.');
        }
      }
      const base=options.starter||options.resetDefault||options.handover||options.blankRecovery?undefined:previous?.native;
      // Full placements also retain value IDs from the confirmed active design.
      const active=previous?.native;
      const previousValues=active&&active.token===hardware.designToken?active.values:base?.values;
      const compiler=require('../../native/CompileDesignInWorker');
      const compile=options.state||options.resetDefault||options.handover?compiler.compileDesign:compiler.compileSavedDesign;
      const observedSwitches=switches=>new Map(switches.map(({source})=>{
        const [deviceId,capabilityId]=source.split('|');
        return [source,studio.app.api?.devices?.getObservedCapability?.(deviceId,capabilityId)?.value];
      }));
      const compiled=await compile(state,id,{...hardware,sceneController:'Homey',temperatureOffset:device.getStoreValue?.('temperatureOffset')},
        previousValues,observedSwitches,Configuration.dateTime(studio.homey),artwork);
      artwork=undefined;
      const {values,switches,customIconIds,pageCount,warnings:designWarnings}=compiled;
      const peerValues=values.filter(row=>{
        const sources=DevicePages.templateBindingSources(row);
        return sources.length&&sources.every(source=>DisplayModel.templateSourceController(source)==='Home Assistant');
      }).sort((a,b)=>a.id-b.id);
      if(peerValues.length&&(build<222||peerValues.length>128||peerValues.some(row=>!row.item&&!row.devicePage&&!row.mediaArt)))
        throw new Error('Deze rechtstreekse Home Assistant-waarden vereisen paneelfirmware 0.3.222.');
      const peerWorkspaces=peerValues.length?require('../../StudioPanelPeers'):null;
      const peerId=peerWorkspaces&&await optional(()=>peerWorkspaces.livePeer(studio.homey.settings),'Home Assistant');
      const peerKey=peerId?randomBytes(32):null;
      const placedValues=peerId?values.map(row=>peerValues.includes(row)?{...row,peerId}:row):values;
      let peerGrant;
      if(peerId){
        const address=studio.app.runtime.panelHttp().records[device.nativeId]?.address;
        if(!address)throw new Error('Het lokale paneeladres ontbreekt.');
        peerGrant={panelId:device.nativeId,address,key:peerKey.toString('hex'),rows:peerValues};
      }
      let wire=await this.prepareArchive(device,state,hardware,compiled,options.handover);
      const installedSize=wire.length;
      artwork=undefined;
      let {sections,payload} = require('../../native/DesignDelta').prepareDesign(wire,base,hardware.designToken);
      compiled.wire=undefined;
      wire=undefined;
      await runtime.placementMemoryCheckpoint?.(id,'placement-before-upload');
      timings.compiledMs = Date.now() - started;
      if(panel.initialDeployPending!==undefined)panel.initialDeployPending=false;
      delete panel.initialDesignSignature;
      delete panel.starterBase;
      panel.dirty = false;
      panel.lastSave = new Date().toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',
        timeZone:studio.homey.clock.getTimezone()});
      let snapshot = {at:new Date().toISOString(),pageCount,state,active:true,verified:true,
        native:{values:placedValues,switches,sections,customIconIds,audioLayout,favoriteArtwork:compiled.favoriteArtwork,sortedCoverPresets:compiled.sortedCoverPresets,localPageRoutes:compiled.localPageRoutes,contextButtons:compiled.contextButtons,configurationRevision:compiled.configurationRevision}};
      let commitStarted = false, committedToken;
      const transferStarted = Date.now();
      timings.transferBytes = payload.length;
      try {
        await native.deploy(device.nativeId,payload,installedSize,progress=>{
          if (progress.stage === 'received') {
            timings.panelReceiveMs=progress.panelReceiveMs;
            payload=undefined;
            // Commit queues on the same panel after this checkpoint.
            if(runtime.placementMemoryCheckpoint)void native.serial(device.nativeId,()=>
              runtime.placementMemoryCheckpoint(id,'placement-after-upload')).catch(error=>
              runtime.diagnostics?.error('placement-memory',error));
          }
          if (progress.stage === 'confirming') timings.transferMs = Date.now() - transferStarted;
          options.onProgress?.(progress);
        },{
          beforeCommit:token=>{
            if(revision!==undefined)studio.sync.check(revision);
            AppliedDesigns.savePending(studio.homey.settings,id,{snapshot:{...snapshot,native:{...snapshot.native,token}},
              size:installedSize,slot:slots[id],starter:options.starter===true,
              resetRevision:options.resetDefault||options.handover?revision:undefined,handover:!!options.handover,
              handoverSource:options.handover?.designToken});
            snapshot=undefined;
            commitStarted = true;
            device.nativeDesignReady = false;
          },
          confirmed:token=>{
            if (!this.confirmPanelPlacement(device,token,installedSize))
              throw new Error('De plaatsing is bevestigd door het paneel. Studio kon de actieve indeling niet opslaan.');
            committedToken=token;
          },
        });
      } catch (error) {
        if (commitStarted) this.designConflicts.add(id);
        throw error;
      }
      if(peerId){
        const grant=Buffer.alloc(36+peerValues.length*2);
        Buffer.from(committedToken,'hex').copy(grant,0);
        peerKey.copy(grant,4);
        peerValues.forEach((value,index)=>grant.writeUInt16LE(value.id,36+index*2));
        await optional(async()=>{
          await studio.app.runtime.panelHttp().send(device.nativeId,'core/live/grant',grant);
          await peerWorkspaces.request(studio.homey.settings,'POST',{peerId},{...peerGrant,token:committedToken});
        },'Home Assistant');
      }
      timings.confirmedMs = Date.now() - started;
      if (timings.transferMs !== undefined) timings.activationMs = Date.now() - transferStarted - timings.transferMs;
      device.configuration = hardware;
      device.connectors = hardware.info.connectors;
      const messages = [...warnings,...designWarnings];
      studio.log('deployed',id,`${pageCount} pagina’s samen geactiveerd.`);
      return this.placementResult(state,messages,timings);
    } finally {
      this.uploading.delete(id);
      device.bindings?.syncArtwork?.();
      if(options.resetDefault)this.resettingPanel=null;
      studio.busy = false;
      // Activation can deliver the only switch-sync request while uploads block replies.
      if(device.startupSyncPending && device.switchSyncState)
        void device.syncVisibleSwitches().catch(error=>device.error(error));
      if (this.designConflicts.has(id)) device.refresh?.().catch(error=>studio.log('error',id,error.message));
      studio.app.runtime?.schedulePlacementCleanup?.();
    }
  }
  /** Returns the existing operation result after Homey records the confirmed design. */
  placementResult(state,warnings,timings) {
    const {studio}=this;
    const status=studio.status();
    const current=AppliedDesigns.draft(studio.homey.settings)||state;
    return {syncRevision:studio.sync.revision(),state:studio.placementDisplayState(current,status.publication),
      status:{...status,busy:false},warnings,timings};
  }

  /** Records the confirmed design and notifies the dependent panel features. */
  confirmPanelPlacement(device,token,size) {
    const studio=this.studio;
    const id=device.getData().id;
    const candidate=AppliedDesigns.pending(studio.homey.settings,id);
    if (!candidate || candidate.snapshot.native.token!==token || candidate.size!==size) return false;
    device.confirmedDesignToken=token;
    const snapshot=candidate.snapshot;
    const migration=studio.starterMigration(id);
    if((candidate.starter||candidate.resetRevision!==undefined)&&migration&&!migration.completed)studio.rememberStarterMigration(id,{...migration,completed:true});
    const previous=AppliedDesigns.runtime(studio.homey.settings)[id];
    AppliedDesigns.activatePending(studio.homey.settings,id);
    studio.sync.invalidate();
    const slots=studio.homey.settings.get('studioSlots')||{};
    if(JSON.stringify(slots[id])!==JSON.stringify(candidate.slot))
      studio.homey.settings.set('studioSlots',{...slots,[id]:candidate.slot});
    if(candidate.handover)studio.rememberDesktopHandover(id);
    this.designConflicts.delete(id);

    if(candidate.resetRevision!==undefined&&candidate.resetRevision===studio.sync.revision()){
      const drafts=Images.read(studio.homey.settings,'studioDesktopHandoverDrafts')||{};
      const incoming=candidate.handover&&drafts[id];
      if(incoming){
        incoming.panels[0].dirty=true;
        studio.sync.writeDraft(require('../../native/ConfigurationArchive').mergeState(snapshot.state,incoming));
        delete drafts[id];
        Images.write(studio.homey.settings,'studioDesktopHandoverDrafts',drafts);
      }else studio.sync.writeDraft(snapshot.state);
    }
    AppliedDesigns.clearPending(studio.homey.settings,id);
    for (const {page,index} of snapshot.native.switches) {
      const key=`${index%2?'right':'left'}_${Math.floor(index/2)}_${page}`;
      device.stateOverrides.delete(key);
      device.buttonValues.delete(key);
    }
    const reuse=!device.nativeBindingJob&&device.bindings.canReuse?.(previous,snapshot);
    if(reuse)studio.app.runtime?.diagnostics?.limited('placement-bindings-reused','panel-design');
    const stopping=reuse?undefined:device.bindings.stop();
    device.nativeDesignReady=true;
    studio.resumeNativeBindings(device,id,stopping,token,snapshot.pageCount,reuse);
    // Give visible values priority over a fresh Energy inventory.
    const refreshEnergy=()=>{
      if(!device.stopped&&device.nativeDesignReady&&device.confirmedDesignToken===token)
        return studio.energyLive?.selection.resync();
    };
    if(device.nativeBindingJob||studio.energyLive)void Promise.resolve(device.nativeBindingJob).then(refreshEnergy)
      .catch(error=>studio.app.runtime?.diagnostics?.error('placement-energy',error))
      .finally(()=>studio.app.runtime?.schedulePlacementCleanup?.());
    studio.incidentPages?.placementConfirmed(device);
    return true;
  }
  /** Uses size-verified readbacks to change the active design after a placement. */
  observePanelDesign(device,token,size) {
    const studio=this.studio;
    const id=device.getData().id;
    if (this.uploading.has(id)) return device.nativeDesignReady;
    const applied=AppliedDesigns.runtime(studio.homey.settings)[id];
    const expected=applied?.active && applied.native?.token;
    const matches=!!expected && expected===token;
    // A buffered switch event carries a token but no package size. The refresh that follows reads both.
    if(size===undefined&&!matches)return device.nativeDesignReady;
    device.confirmedDesignToken=token;
    if (this.confirmPanelPlacement(device,token,size)) return true;
    if (studio.desktopHandover(id)?.designToken===token) return false;
    if (matches || (!expected && (!token || token==='00000000'))) this.designConflicts.delete(id);
    else {
      this.designConflicts.add(id);
      this.recoverArchive(device,token,size).catch(error=>studio.log('error',id,`Configuratie teruglezen: ${error.message}`));
    }
    return matches;
  }
  prepareArchive(device,state,hardware,compiled,handover) {
    return this.archive.prepare(device,state,hardware,compiled,handover);
  }
  recoverArchive(device,token,size) {
    return this.archive.recover(device,token,size);
  }
  async deploy(id, options={}) {
    const studio=this.studio;
    if (studio.busy) throw new Error('Er loopt al een paneelbewerking.');
    return studio.deployNative(studio.device(id), options);
  }
  /** Refreshes an older active audio layout after a confirmed or externally initiated upgrade. */
  async upgradeAudioDesign(device,firmware,{verifyBoot=false}={}) {
    if(!(Number(/^0\.3\.(\d+)$/.exec(firmware||'')?.[1])>=AUDIO_LAYOUT_BUILD))return;
    const studio=this.studio;
    const id=device.getData().id,settings=studio.homey.settings;
    const current=AppliedDesigns.runtime(settings)[id],native=current?.native;
    if(!current?.active||!current.verified||!native?.token||native.foreignController||
        native.audioLayout>=AUDIO_LAYOUT_BUILD||!hasAudioPage(current.state,id))return;
    if(verifyBoot&&(studio.busy||!device.nativeDesignReady))return;
    const confirmed=AppliedDesigns.get(settings)[id];
    if(confirmed?.native?.token!==native.token||AppliedDesigns.pending(settings,id))return;
    if(verifyBoot)studio.busy=true;
    try{
      if(verifyBoot){
        const {inspectFirmware}=require('../../native/FirmwareUpdate');
        for(let attempt=0;;attempt++){
          const status=await inspectFirmware(studio.app.runtime.native,device.nativeId);
          if(status.firmware!==firmware)return;
          if(status.state===1)break;
          if(attempt===4)return;
          await delay(800);
        }
      }
      await this.deployNative(device,{state:confirmed.state,audioUpgradeToken:native.token});
    }catch(error){
      throw new Error('Firmware is geïnstalleerd. Het actieve audio-ontwerp kon niet worden bijgewerkt: '+error.message);
    }finally{
      if(verifyBoot)studio.busy=false;
    }
  }

  async retireDiagnosticsOnPanel(device) {
    const studio=this.studio;
    const id = device.getData().id;
    if (studio.busy || !device.nativeDesignReady || device.startupSyncPending) return;
    const applied = AppliedDesigns.runtime(studio.homey.settings)[id];
    if (!applied?.active || !applied.verified) return;
    this.checkedRetiredDesigns??=new WeakSet();
    if(this.checkedRetiredDesigns.has(applied))return;
    if (applied.retiredDiagnostics) {
      if(studio.starterRequired(device))return;
      const design = clone(AppliedDesigns.get(studio.homey.settings)[id].state);
      removeRetiredDiagnostics(design);
      await studio.deploy(id,{state:design});
    }
    this.checkedRetiredDesigns.add(applied);
  }
  async restore(id) {
    const previous = AppliedDesigns.previous(this.studio.homey.settings,id);
    if (!previous) throw new Error('Er is nog geen eerder toegepast Studio-ontwerp voor dit paneel.');
    await this.studio.deploy(id,{state:previous});
    return {restored:true};
  }
}

module.exports=StudioPlacement;
