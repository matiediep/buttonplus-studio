'use strict';

async function desktopReply(run) {
    try { return {ok:true,result:await run()}; }
    catch(error) {
        return {ok:false,error:error.message,code:error.code,statusCode:error.statusCode||400};
    }
}

module.exports = {
    async studioWeatherHome({homey}) {return homey.app.studio.weatherHome();},
    async studioWeatherSearch({homey,body}) {return homey.app.studio.weather.search(body.query,body.provider);},
    async studioWeatherSelect({homey,body}) {return homey.app.studio.weather.select(body.location);},
    async studioLive({homey}) {return homey.app.studio.catalogue();},
    /** Return the requested page picker without fetching the full editor catalogue. */
    async studioEditorDevices({homey,body}) {return homey.app.studio.editorDevices(body?.kind);},
    async studioEditorCatalogue({homey}) {return homey.app.studio.catalogue(true);},
    async studioEditor({homey}) {return homey.app.studio.bootstrap(false);},
    /** Preview artwork from the selected player. */
    async studioPreviewArtwork({homey,body}) {return homey.app.studio.previewArtwork(body);},
    /** Read or forget previously received field values for this Homey. */
    async studioRecentValues({homey,body}) {return require('./lib/RecentValues')(homey).request(body);},
    async studioPreviewValues({homey,body}) {return homey.app.studio.previewValues(body?.sources);},
    async studioDesktopAccess({homey,body}) {return body?.revoke ? homey.app.runtime.bridge.revoke() : homey.app.runtime.bridge.pairing();},
    async studioDesktopHello({homey}) { return homey.app.runtime.bridge.hello(); },
    async studioDesktopConnect({homey,body}) { return desktopReply(()=>homey.app.runtime.bridge.connect(body)); },
    /** Let existing authorised editors learn the hub ID without another pairing or request. */
    async studioDesktopRequest({homey,body}) {
        const reply=await desktopReply(()=>homey.app.runtime.bridge.request(body));
        if(reply.ok&&body?.method==='GET'&&['/studio','/studio/editor'].includes(body.route))
            reply.homeyId=homey.app.runtime.homeyId;
        return reply;
    },
    async studioSyncDraft({homey,body}) {return homey.settings.get('studioSyncDrafts')?.[body.panelId]||null;},
    async studioPanelHttpChallenge({homey,params}) {return homey.app.runtime.panelHttpCallback(params.id);},
    async studioPanelHttpEvent({homey,params,body}) {return homey.app.runtime.panelHttpCallback(params.id,body||{});},
    async studioPeerWorkspaces({homey,body}) {
        const peers=require('./lib/StudioPanelPeers');
        if(body?.method==='ALLOW_TEMPLATE_DEVICES')return peers.allowTemplateDevices(homey.app.studio,body.payload);
        if(body?.method==='GET'&&!body.payload?.peerId)return peers.index(homey.settings);
        if(!['GET','POST'].includes(body?.method))throw new Error('Ongeldige Studio-aanvraag.');
        return peers.request(homey.settings,body.method,body.payload);
    },
    async studioPanelTransport({homey,body}) {return homey.app.runtime.panelTransport(body);},
    async studioGetSonosAddresses({homey}) {return homey.app.studio.sonosAddresses();},
    async studioSetSonosAddress({homey,body}) {return homey.app.studio.sonosAddresses(body||{});},
    async studioTestMqttConnection({homey,body}) {return homey.app.studio.testMqttConnection(body);},
    async studioPreviewMqtt({homey,body}) {return homey.app.studio.previewMqtt(body?.source);},
    async studioDiagnostics({homey,body}) {
        if(body?.action==='panel-permanent-incidents')return homey.app.studio.incidents.permanentForPanel(homey.app.studio.device(body.panelId),body.key);
        if(body?.action==='panel-permanent-selection')return homey.app.studio.incidents.permanentForPanel(homey.app.studio.device(body.panelId),undefined,body);
        if(body?.action==='panel-restart')return require('./lib/features/panel-control/StudioPanelControls').restartPanel(homey.app.studio.device(body.panelId));
        if(body?.action==='panel-hardware')return homey.app.studio.panelHardware(body.panelId);
        if(body?.action==='migrate-layout')return homey.app.studio.migrateFirmwareLayout(body);
        if(['profile-heap','profile-heap-start','profile-memory','profile-collect','profile-cpu','profile-result'].includes(body?.action)){
            if(!homey.app.v8Profiler)throw Object.assign(new Error('Profiling unavailable.'),{statusCode:403});
            return homey.app.v8Profiler.run(body.action,body.token);
        }
        const diagnostics=homey.app.runtime.diagnostics;
        if(body?.action==='download')return homey.app.studio.backup.createDiagnosticsDownload(diagnostics.request({action:'report'}));
        const result=diagnostics.request(body);
        if(body?.action==='reset')homey.app.studio.backup.clearDiagnosticsDownloads();
        return result;
    },
    async studioBackupExport({homey,body}) {return homey.app.studio.backup.createDownload(body?.previous===true);},
    async studioBackupDownload({homey,params}) {
        try {return homey.app.studio.backup.download(params.token);}
        catch(error) {
            if(error.code!=='BACKUP_DOWNLOAD_UNAVAILABLE')throw error;
            return {ok:false,message:translate(homey,error.message)};
        }
    },
    async studioBackupPreview({homey,body}) {return homey.app.studio.backup.previewChecked(body.backup);},
    async studioBackupImport({homey,body}) {return homey.app.studio.backup.importChecked(body.backup);},
    async studioIconUpload({homey,body}) { return homey.app.studio.icons.upload(body); },
    async studioIconRemove({homey,body}) { return homey.app.studio.icons.remove(body?.id); },
    async studioIconSync({homey,body}) { return homey.app.studio.icons.sync(body?.panelId); },
    async studioConfiguration({ homey }) { return homey.app.studio.configuration(); },
    async studioRemovePanel({homey,body}) { return homey.app.studio.removePanel(body?.panelId,body?.expectedRevision); },
    async studioSaveConfiguration({ homey, body }) { return homey.app.studio.saveConfiguration(body); },
    async studioBootstrap({ homey }) { return homey.app.studio.bootstrap(); },
    async studioSave({ homey, body }) { return homey.app.studio.save(body.state,body.expectedRevision); },
    async studioDeploy({ homey, body }) { return homey.app.studio.deploy(body.panelId); },
    async studioStartDeployment({homey,body}) { homey.app.studio.sync.check(body.expectedRevision);return homey.app.studio.startDeployment(body.panelId,body.operationId,body.resetDefault===true); },
    async studioDeploymentStatus({homey,params}) { return homey.app.studio.deploymentStatus(params.operationId); },
    async studioRestore({ homey, body }) { return homey.app.studio.restore(body.panelId); },
    async studioTestButton({ homey, body }) { return homey.app.studio.testButtonAction(body?.action); },
    async studioFirmwareReleases({homey,body}) { return body?.action?.startsWith('upgrade-')?homey.app.studio.firmwareUpgrade.request(body):homey.app.studio.firmwareReleases.request(body); },
    async studioFirmwareUpload({homey,body}) { return homey.app.studio.firmwareUpdates.upload(body); },
    async studioFirmwareStart({homey,body}) { return homey.app.studio.firmwareUpdates.start(body.operationId); },
    async studioFirmwareStatus({homey,params}) { return homey.app.studio.firmwareUpdates.status(params.operationId); },
    async studioStatus({ homey }) { return homey.app.studio.status(); },
    async studioRevision({ homey }) { return {syncRevision:homey.app.studio.sync.revision()}; },
    async studioPanelBrightness({ homey, params }) {
        const device=homey.app.studio.device(params.panelId);
        const available=device.getAvailable?.()!==false;
        return {autoBrightness:available ? device.autoBrightness ?? null : null,
          rearBrightness:available ? device.rearLighting?.actual ?? null : null};
    },

};

const {localized,translate}=require('./lib/StudioLanguage');
for(const [name,handler]of Object.entries(module.exports)){
 module.exports[name]=function(request){return localized(request.homey,()=>handler.call(this,request));};
}

const editorOperations=new Set(['studioBootstrap','studioEditor','studioEditorCatalogue','studioEditorDevices','studioLive','studioSave']);
for(const [name,handle] of Object.entries(module.exports)) {
    module.exports[name]=function (input) {
        const runtime=input.homey?.app?.runtime;
        const work=()=>runtime?.diagnostics?runtime.diagnostics.api(name,()=>handle(input)):handle(input);
        return editorOperations.has(name)&&runtime?.editorWork?runtime.editorWork(work):work();
    };
}
