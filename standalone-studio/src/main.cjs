// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const {app,autoUpdater:electronUpdater,BaseWindow,WebContentsView,ipcMain,dialog,Menu,clipboard,shell,safeStorage}=require('electron');
const path=require('node:path');
const {manualDesktopUpdates}=require('../package.json');
const fs=require('node:fs');
const temporaryFile=require('../vendor/studio/lib/StudioTemporaryFile');
const {isStudioEditorUrl,isStudioEditorSender,waitForEditor}=require('./editor-window.cjs');
const {DesktopHomes,InstallationConflict}=require('./features/homes/DesktopHomes.cjs');
const {HomeSessions}=require('./features/homes/HomeSessions.cjs');
const {DesktopAppUpdates,canInstallDesktopUpdates}=require('./features/app-updates/DesktopAppUpdates.cjs');
const {ControllerAppUpdates}=require('./features/app-updates/ControllerAppUpdates.cjs');
const {UsbInstaller}=require('./usb.cjs');
const {McpAccess}=require('./mcp-access.cjs');
const {McpDesigns}=require('./mcp-designs.cjs');
const {startLocalMcp}=require('./mcp-local.cjs');
const {createWifiScanner}=require('./wifi-networks.cjs');
const StudioLanguage=require('../vendor/studio/settings/studio-language.js');
const {DesktopMessages,desktopInterfaceLanguages}=require('../vendor/studio/settings/desktop-locales.js');
StudioLanguage.addMessages(DesktopMessages);
let interfaceLanguage='en';
const translate=(source,tokens)=>StudioLanguage.text(source,interfaceLanguage,tokens);
app.setName('Button+ Studio Desktop');
const renderer=path.join(__dirname,'../vendor/studio/settings/index.html');
const studioExternalLinks=new Set([
  'https://github.com/matiediep/buttonplus-studio/releases',
  'https://my.homey.app/',
  'https://my.home-assistant.io/redirect/updates/',
  'https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&repository=buttonplus-studio-home-assistant&category=integration',
  'https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/',
  'https://github.com/matiediep/buttonplus-studio/blob/main/Docs/INSTALLATIE.md#install-on-homey',
  'https://homey.app/apps/',
  'https://button.plus/',
  'https://github.com/matiediep/buttonplus-studio-home-assistant#install-and-update',
  'https://support.homey.app/hc/en-us/articles/360015784034-Submit-a-support-request',
  'https://github.com/yisibl/resvg-js/tree/v2.6.2',
  'mailto:info@tielemanbeheer.nl',
]);
let sessions,changingHome=false,loadingEditor=false,runtime,window,editorView,appUpdates,quitting=false,closing=false,installerReady=false,usbBusy=false,usb,nativeUsb,mcp,adoptingMcp=false;
const {parseHomeAssistantSetup,claimHomeAssistantSetup,claimLinkedHomeAssistantSetup,installHomeAssistantPanel}=require('./home-assistant-usb.cjs');
let pendingUsbSetup,homeAssistantUsbSetup,installedHomeAssistantOrigin;
function acceptUsbSetupLink(value){
  if(typeof value!=='string'||value.length>650)return false;
  try{
    const url=new URL(value);
    if(url.protocol!=='buttonplus-studio:')return false;
    if(url.hostname==='home-assistant')pendingUsbSetup=parseHomeAssistantSetup(url);
    else if(url.port==='443'&&!url.username&&!url.password&&require('node:net').isIP(url.hostname)===4&&
            /^\/[a-f0-9]{48}$/.test(url.pathname)&&url.searchParams.get('api')==='2'&&url.searchParams.get('setup')==='usb'){
      pendingUsbSetup={controller:'homey',origin:url.hostname,url};
    }else return false;
  }catch{return false;}
  return true;
}
function showUsbSetupLink(value){
  if(!acceptUsbSetupLink(value)||!window)return;
  if(window.isMinimized())window.restore();
  window.show();
  window.focus();
  if(process.platform==='darwin')app.focus({steal:true});
  editorView.webContents.send('studio:usb-setup-link');
}
if(!app.requestSingleInstanceLock())app.quit();
else {
  if(app.isPackaged&&process.platform==='win32')app.setAsDefaultProtocolClient('buttonplus-studio');
  for(const arg of process.argv)acceptUsbSetupLink(arg);
  app.on('open-url',(event,url)=>{
    event.preventDefault();
    showUsbSetupLink(url);
  });
  app.on('second-instance',(_event,argv)=>{
    for(const arg of argv)showUsbSetupLink(arg);
    if(window?.isMinimized())window.restore();window?.show();window?.focus();});
  app.whenReady().then(async()=>{
    const scanWifiNetworks=createWifiScanner(app.isPackaged);
    void scanWifiNetworks();
    const preferredLanguages=app.getPreferredSystemLanguages();
    interfaceLanguage=StudioLanguage.resolve([...preferredLanguages,app.getLocale()],desktopInterfaceLanguages);
    const secrets={
      async encrypt(value){
        if(process.platform!=='linux'&&await safeStorage.isAsyncEncryptionAvailable()){
          return (await safeStorage.encryptStringAsync(value)).toString('base64');
        }
      },
      async decrypt(value){
        const {result}=await safeStorage.decryptStringAsync(Buffer.from(value,'base64'));
        return result;
      },
    };
    const directory=process.env.BUTTONPLUS_DESKTOP_DATA||app.getPath('userData');
    const supportedUpdates=app.isPackaged && ['darwin','win32'].includes(process.platform);
    const downloadOnly=supportedUpdates && !(await canInstallDesktopUpdates({
      platform:process.platform,
      withoutDistributionCertificate:manualDesktopUpdates===true,
      portable:Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
      resourcesPath:process.resourcesPath,
    }));
    appUpdates=new DesktopAppUpdates({
      updater:supportedUpdates ? require('electron-updater').autoUpdater : null,
      downloadOnly,
      directory, version:app.getVersion(),
      notify:state=>{
        if(window&&!window.isDestroyed())editorView.webContents.send('studio:app-update-status',state);
      },
      log:message=>{if(runtime)runtime.log(message);else console.warn(message);}
    });
    if(supportedUpdates){
      const readyEvent=process.platform==='darwin'?'update-downloaded':'before-quit-for-update';
      electronUpdater.on(readyEvent,()=>{
        if(appUpdates.status().phase==='installing')installerReady=true;
      });
    }
    const homes=new DesktopHomes(directory,translate('Mijn huis'));
    sessions=new HomeSessions(homes,secrets);
    // Older profiles cannot prove that the Homey app was reinstalled on the same hub.
    sessions.confirmLegacyHomey=async(home,name,address)=>{
      const result=await dialog.showMessageBox(window,{type:'question',title:'Button+ Studio',
        message:translate('Is this the same Homey for ⟦0⟧?',{0:name?home+' · '+name:home}),
        detail:translate('The old link has no Homey ID. Only reconnect if you reinstalled Button+ Studio on this Homey (⟦0⟧).',{0:address}),
        buttons:[translate('Cancel'),translate('Reconnect Homey')],defaultId:0,cancelId:0,noLink:true});
      return result.response===1;
    };
    await sessions.start();
    runtime=sessions.current;
    await appUpdates.loadPreference();
    const controllerAppUpdates=new ControllerAppUpdates({
      homey:{connection:()=>runtime.data.homeyConnection,
        version:()=>runtime.homey.readAppVersion()},
      'home-assistant':{connection:()=>runtime.data.homeAssistantConnection,
        version:()=>runtime.homeAssistant.request('GET','/desktop/version',{})},
    });
    const {VendorFirmware}=require('./vendor-firmware.cjs');const vendorFirmware=new VendorFirmware();
    usb=new UsbInstaller(runtime.directory,{vendorRelease:id=>vendorFirmware.get(id)});
    /** Rejects requests that did not come from the bundled editor in this window. */
    function trusted(event) {
      if(changingHome)throw new Error("Wait for the current panel operation to finish.");
      if(!isStudioEditorSender(event,editorView?.webContents,renderer))throw new Error("Unknown Studio window.");
      if(appUpdates?.status().phase==='installing')throw new Error("Installing an app update.");
    }
    ipcMain.handle('studio:app-update',async(event,action,value)=>{
      trusted(event);
      switch(action){
        case 'status':return appUpdates.status();
        case 'controller-version':return controllerAppUpdates.installedVersion(value);
        case 'controller-status':return controllerAppUpdates.status(appUpdates.status().channel);
        case 'check':return appUpdates.checkAndStage();
        case 'startup':return appUpdates.setAutomaticAtStartup(value);
        case 'channel':return appUpdates.setChannel(value);
        case 'open-homey-beta':
          if(appUpdates.status().channel==='beta')await shell.openExternal('https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/');
          return;
        case 'open-ha-beta':
          if(appUpdates.status().channel==='beta')await shell.openExternal('https://my.home-assistant.io/redirect/updates/');
          return;
        case 'install': {
          const update=await appUpdates.download();
          if(update.phase==='ready')await prepareShutdown('manual');
          return;
        }
        default:throw new Error('Unknown Desktop update action.');
      }
    });
    ipcMain.handle('studio:usb-wifi-networks',(event,refresh)=>{
      trusted(event);
      return scanWifiNetworks(refresh===true);
    });
    ipcMain.handle('studio:usb-setup-target',event=>{
      trusted(event);
      return pendingUsbSetup?{controller:pendingUsbSetup.controller,origin:pendingUsbSetup.origin}:null;
    });
    ipcMain.handle('studio:usb-setup-import',(event,link)=>{
      trusted(event);
      if(usbBusy||runtime.operationBusy||runtime.firmware.busy)throw new Error("Wait for the current panel operation to finish.");
      if(!acceptUsbSetupLink(typeof link==='string'?link.trim():link))throw new Error("Invalid USB installation link.");
    });
    ipcMain.handle('studio:usb-setup-linked-ha',async event=>{
      trusted(event);
      if(usbBusy||runtime.operationBusy||runtime.firmware.busy)throw new Error("Wait for the current panel operation to finish.");
      homeAssistantUsbSetup={...await claimLinkedHomeAssistantSetup(runtime.homeAssistant),linked:true};
    });
    ipcMain.handle('studio:usb-setup-connect',async event=>{
      trusted(event);
      if(usbBusy||runtime.operationBusy||runtime.firmware.busy)throw new Error("Wait for the current panel operation to finish.");
      const link=pendingUsbSetup;
      if(!link)throw new Error("Open Studio Desktop from your controller's Quick Start guide again.");
      let result;
      if(link.controller==='home-assistant'){
        await claimHomeAssistantSetup(link);
        homeAssistantUsbSetup=link;
      }else result=await runtime.homey.connect(link.url.href);
      if(pendingUsbSetup===link)pendingUsbSetup=null;
      return {controller:link.controller,editor:result};
    });
    ipcMain.handle('studio:usb-setup-open-home-assistant',async event=>{
      trusted(event);
      if(!installedHomeAssistantOrigin)throw new Error("No Home Assistant panel has been added in this session.");
      await shell.openExternal(installedHomeAssistantOrigin+'/buttonplus-studio');
    });
    let pendingEditor,activeWrites=0;
    /** Change the editor only after save and USB completion. Old senders lose access on replacement. */
    async function changeHome(body){
      if(changingHome||loadingEditor||activeWrites||sessions.busy||adoptingMcp||usbBusy||nativeUsb.isBusy()||closing||quitting)
        throw new Error('Wait for the current panel operation to finish.');
      changingHome=true;
      try{
        const intent=require('./features/homes/SetupIntent.cjs').setupIntent(body.intent,homes,body);
        if(!['rename','rename-home'].includes(body.action))await nativeUsb.disconnect();
        const changed=await sessions.change(body);
        if(!changed)return {...homes.overview(sessions.sessions),canCancel:sessions.canCancel};
        runtime=sessions.current;
        pendingEditor=intent||{action:'overview'};
        homeAssistantUsbSetup=installedHomeAssistantOrigin=pendingUsbSetup=undefined;
        usb=new UsbInstaller(runtime.directory,{vendorRelease:id=>vendorFirmware.get(id)});
        designs=undefined;
        const opening=openEditor();
        changingHome=false;
        await opening;
      }finally{
        runtime=sessions.current||runtime;
        changingHome=false;
      }
    }
    ipcMain.handle('studio:request',async(event,method,route,body)=>{
      trusted(event);if(!['GET','POST'].includes(method)||typeof route!=='string'||!route.startsWith('/'))throw new Error("Invalid Studio request.");
      // Only a trusted Studio view may open this fixed system pane. Never accept a URL from the form.
      if(method==='POST'&&route==='/desktop/wifi/open-location-settings'){
        const target=process.platform==='darwin'
          ?'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_LocationServices'
          :process.platform==='win32'?'ms-settings:privacy-location':null;
        if(!target)throw new Error('Location settings unavailable.');
        return shell.openExternal(target);
      }
      // The private Desktop shortcut opens only the bundled extension, just like the native menu.
      if(method==='POST'&&route==='/desktop/claude/install')return installClaude();
      if(method==='POST'&&route==='/desktop/chatgpt/install')return installChatGpt();
      if(route==='/desktop/homes'){
        if(method==='POST')return changeHome(body);
        const result=homes.overview(sessions.sessions);
        result.canCancel=sessions.canCancel;
        if(pendingEditor){result.intent=pendingEditor;pendingEditor=null;}
        return result;
      }
      if(method==='GET'&&route==='/desktop/version')return app.getVersion();
      if(method==='GET'&&route==='/desktop/quick-start-languages')return [interfaceLanguage];
      if(method==='POST'&&route==='/desktop/ha/open'){
        const {url}=runtime.homeAssistant.status();
        if(url){
          const {websocketAddress}=require('./home-assistant-link.cjs');
          websocketAddress(url);
          await shell.openExternal(new URL('/buttonplus-studio',url).href);
        }
        return;
      }
      if(method==='POST'&&route==='/desktop/ha/open-token-page'){
        const {websocketAddress}=require('./home-assistant-link.cjs');
        const address=websocketAddress(body.url);
        address.protocol=address.protocol==='wss:'?'https:':'http:';
        await shell.openExternal(new URL('/profile/security',address).href);
        return;
      }
      if(method==='POST'&&route==='/studio/firmware/start'&&!runtime.data.homeyConnection){
        const update=runtime.firmware.describe(body.operationId);
        const result=await dialog.showMessageBox(window,{type:'question',title:translate("Update panel firmware"),message:translate("⟦0⟧ update to ⟦1⟧?", {0: update.name, 1: update.version}),detail:[translate("Panel: ⟦0⟧ · ⟦1⟧", {0:update.address,1:update.mac}),translate("Current version: ⟦0⟧", {0:update.currentVersion}),'',translate("Studio verifies the update. Keep the panel and computer on.")].join('\n'),buttons:[translate("Cancel"),translate("Update")],defaultId:0,cancelId:0,noLink:true});
        if(result.response!==1){runtime.firmware.cancel(body.operationId);throw new Error("Firmware update cancelled.");}
      }
      const writing=HomeSessions.blocksSwitch(method,route,body);
      if(writing)activeWrites++;
      try{
        const result=await runtime.dispatch(method,route,body);
        if(method==='POST'&&route==='/desktop/ha/disconnect'){
          homeAssistantUsbSetup=installedHomeAssistantOrigin=undefined;
          if(pendingUsbSetup?.controller==='home-assistant')pendingUsbSetup=undefined;
        }
        if(method==='POST'&&route==='/desktop/homey/disconnect'&&pendingUsbSetup?.controller==='homey')
          pendingUsbSetup=undefined;
        return result;
      }
      catch(error){
        // Only a user-initiated link can offer a switch. Background refreshes fail closed.
        if(method==='POST'&&error instanceof InstallationConflict&&error.match&&
           ['/desktop/ha/link','/desktop/homey/connect','/desktop/hue/link'].includes(route))
          return {savedInstallation:error.match};
        throw error;
      }
      finally{if(writing)activeWrites--;}
    });
    ipcMain.handle('studio:save-diagnostics',async event=>{
      trusted(event);
      const report=await runtime.dispatch('POST','/studio/diagnostics',{action:'report'});
      const filename='ButtonPlus-Diagnostics-'+report.exportedAt.slice(0,10)+'.json';
      return saveJsonDownload(report,{title:translate("Save Studio diagnostics"),
        defaultPath:filename,filters:[{name:translate('Button+ Studio diagnostics'),extensions:['json']}]},'diagnostics');
    });
    ipcMain.handle('studio:share-diagnostics',event=>{
      trusted(event);
      return shell.openExternal('mailto:info@tielemanbeheer.nl?subject=Button%2B%20Studio%20diagnostics');
    });
    async function saveJsonDownload(data,options,kind){
      const file=temporaryFile(Buffer.from(JSON.stringify(data,null,2)),{prefix:'buttonplus-download-'});
      data=null;
      try{
        const result=await dialog.showSaveDialog(window,options);
        if(result.canceled)return {canceled:true};
        fs.writeFileSync(result.filePath,file.read(),{mode:0o600});
        runtime.diagnostics.limited('download-saved',kind);
        return {saved:true};
      }finally{file.close();}
    }
    ipcMain.handle('studio:save-backup',async(event,previous)=>{
      trusted(event);
      return saveJsonDownload(runtime.data.homeyConnection?
        await runtime.homey.call('POST','/studio/backup/export',{previous:previous===true}):runtime.exportBackup(previous===true),
      {title:translate("Save Studio backup"),defaultPath:`ButtonPlus-Studio-${new Date().toISOString().slice(0,10)}.json`,
        filters:[{name:translate('Button+ Studio backup'),extensions:['json']}]},'backup');
    });
    function setUsbBusy(value){if(value===true&&runtime.operationBusy)throw new Error("Wait for the network or panel operation to finish.");usbBusy=value===true;runtime.usbBusy=usbBusy;if(!usbBusy)for(const id of Object.keys(runtime.data.hardware.panels))runtime.panels.verifyUsbBoot(id).catch(error=>runtime.log(error.message));}
    function reportUsbProgress(message){editorView?.webContents.send('studio:usb-progress',message);}
    /** Explain the actual write plan and recovery options before authorizing a USB write. */
    async function authorizeUsb(id,identity){
      const job=usb.jobs.get(id);if(!job)throw new Error("Create a backup first.");
      if(job.manifest.mode==='snapshot'||job.manifest.mode==='restore'&&job.manifest.snapshotMd5){
        const title=translate(job.manifest.mode==='restore'?"Oorspronkelijke leveranciersback-up terugzetten":"USB-paneelback-up terugzetten");
        const detail=[
          translate("The backup replaces the entire flash, including the firmware, design, Wi-Fi and pairing."),
          translate("Selected backup: ⟦0⟧",{0:job.manifest.snapshotSource}),
          translate("Keep USB connected until verification finishes.")
        ].join('\n');
        reportUsbProgress(translate("Waiting for confirmation to upload via USB…"));
        const answer=await dialog.showMessageBox(window,{type:'warning',title,detail,
          message:translate("⟦0⟧ on ⟦1⟧?",{0:title,1:job.manifest.mac}),
          buttons:[translate("Cancel"),title],defaultId:0,cancelId:0,noLink:true});
        return answer.response===1?usb.authorize(id,identity):{canceled:true};
      }
      const description=translate(job.manifest.reinstall?"Reinstall Button+ Studio firmware":job.manifest.resetData?"Erase panel data and write firmware":job.manifest.forced?"Force write firmware":job.manifest.mode==='vendor'?"Terug naar de leveranciersversie":job.manifest.mode==='restore'?"Restore vendor firmware":job.manifest.mode==='update'?"Write Studio firmware via USB":"Install Studio");
      const changes=translate(job.manifest.mode==='vendor'?"Studio installs the official bootloader, partition table and firmware from Button+.":job.bins.some(f=>f.address===0)?job.manifest.mode==='restore'?"Restores the original bootloader and partition table.":job.manifest.reinstall&&!job.bins.some(f=>f.address===0x8000)?"Repairs the Button+ Studio bootloader.":"Writes the Studio bootloader and partition table.":"Keeps the current bootloader and partition table.");
      const protection=job.manifest.mode==='vendor'
        ? translate("The entire panel flash will be erased, including Wi-Fi, pairing, panel designs and settings.")
        : job.manifest.forced
        ? translate("Confirm that the connected Button+ V2 panel is the one you want to recover. No new backup was made. This writes the bundled boot layout and can replace the currently bootable Studio slot.")+' '+
          translate(job.manifest.resetData
            ?"This permanently erases saved designs, Wi-Fi, pairings, icons and original Button+ settings from the panel. The original firmware image stays in flash."
            :"Vendor app and data regions are outside the write plan.")
        : job.manifest.mode==='install'&&job.manifest.snapshotMd5
        ? translate("The entire panel flash will be erased, including Wi-Fi, pairing, panel designs and settings.")
        : translate("The vendor app in app0 and its data are preserved and verified.");
      const detail=[
        translate("Target: ⟦0⟧",{0:job.manifest.version}),
        ...(job.manifest.downgrade?[translate("Downgrade selected. Check design compatibility before continuing.")]:[]),
        changes,protection,
        ...(job.manifest.firstInstallWithoutBackup?[translate("No backup will be made. You can reinstall official Button+ firmware with factory settings, but cannot restore your previous settings.")]:[]),
        '',translate("Keep USB connected until verification finishes."),
      ].join('\n');
      reportUsbProgress(translate("Waiting for confirmation to upload via USB…"));
      const message=job.manifest.reinstall?translate("Button+ Studio firmware is already installed. Reinstall it on this panel?"):translate("⟦0⟧ on ⟦1⟧?",{0:description,1:job.manifest.mac});
      const result=await dialog.showMessageBox(window,{type:'warning',title:description,message,detail,buttons:[translate("Cancel"),description],defaultId:0,cancelId:0,noLink:true});
      if(result.response!==1)return {canceled:true};return usb.authorize(id,identity);
    }
    /** Release obsolete live state when the verified image replaces the panel data. */
    function finishUsb(id,result){
      const outcome=usb.finish(id,result),{manifest}=usb.jobs.get(id);
      if(!result.success)return outcome;
      const snapshot=manifest.mode==='snapshot';
      const vendor=['restore','vendor'].includes(manifest.mode)||snapshot&&manifest.snapshotKind==='vendor';
      for(const [panelId,record] of Object.entries(runtime.data.hardware.panels)){
        if(record.mac?.toLowerCase()!==manifest.mac)continue;
        if(vendor||snapshot||manifest.newPanel){
          runtime.panels.releaseBindings(panelId);
          if(vendor)record.kind='vendor';
          else if(manifest.snapshotKind==='studio')record.kind='studio';
          delete record.pendingUsbVersion;
        }
        if(vendor)record.firmware=manifest.version;
        else if(manifest.version)record.pendingUsbVersion=manifest.version;
        record.usbBootWarning='';
        if(vendor||snapshot||manifest.resetData||manifest.newPanel){
          delete runtime.data.nativeApplied?.[panelId];
          delete runtime.data.applied[panelId];
          runtime.panels.live.set(panelId,{available:false,firmware:record.firmware});
        }
      }
      runtime.persist();
      return outcome;
    }
    const {createNativeUsbSession,listNativeUsbPorts}=await import('./usb-native.mjs');
    /** Send the verified panel to Homey for selection or recovery. */
    function pairUsbWithHomey(details,firstInstall=false){
      if(!firstInstall)reportUsbProgress(translate('Checking the panel in Homey…'));
      return runtime.homey.installPanel(details,()=>!firstInstall&&reportUsbProgress(translate('Refreshing the panel overview…')));
    }
    /** Route the verified USB identity to the chosen installation. */
    async function pairUsbPanel(details,target,firstInstall){
      runtime.usbSetupPanel={address:details.address,mac:details.mac};
      if(target==='homey')return pairUsbWithHomey(details,firstInstall);
      if(target!=='home-assistant'){
        if(!firstInstall&&runtime.data.homeyConnection){
          reportUsbProgress(translate('Checking which controller manages this panel…'));
          const editor=await runtime.homey.load(false,true);
          if(details.unpaired&&editor.paired?.some(panel=>panel.mac?.toLowerCase()===details.mac))
            return pairUsbWithHomey(details);
        }
        if(target==='hue')details={...details,starter:'hue'};
        if(!firstInstall)reportUsbProgress(translate('Pairing with ⟦0⟧…',{0:'Button+ Studio Desktop'}));
        return runtime.panels.pairFromUsb(details,()=>!firstInstall&&reportUsbProgress(translate('Installing the starter design…')));
      }
      if(!homeAssistantUsbSetup)throw new Error("Continue from the Home Assistant Quick Start guide first.");
      const setup=homeAssistantUsbSetup;
      const result=await installHomeAssistantPanel(setup,details);
      installedHomeAssistantOrigin=setup.origin;
      if(homeAssistantUsbSetup===setup)homeAssistantUsbSetup=null;
      if(setup.linked){
        if(!firstInstall)reportUsbProgress(translate('Installing the starter design…'));
        try{
          const {installHomeAssistantStarter}=require('./home-assistant-starter.cjs');
          await installHomeAssistantStarter(runtime.homeAssistant,setup.origin,result.id);
          return {...result,starterPlaced:true};
        }catch(error){
          return {...result,starterError:error.message,starterPlaced:false};
        }
      }
      return result;
    }
    nativeUsb=createNativeUsbSession({
      progress:reportUsbProgress,
      translate,
      localizeError:message=>StudioLanguage.message(message,interfaceLanguage),
      bridge:{usbBusy:setUsbBusy,usbPrepare:payload=>usb.prepare(payload),usbSelectFirmware:(id,selection)=>usb.selectFirmware(id,selection),usbAuthorize:authorizeUsb,usbFinish:finishUsb,usbPair:pairUsbPanel},
      requestPort:async()=>{
        const ports=await listNativeUsbPorts();if(!ports.length)throw new Error("No USB panel found. Connect your Button+ panel with a USB data cable.");
        if(ports.length===1)return ports[0];
        const selected=await dialog.showMessageBox(window,{title:translate("Select USB panel"),message:translate("Select your Button+ USB port."),detail:translate("Direct USB connection; no network needed."),buttons:[...ports.map(p=>p.friendlyName||p.path),translate("Cancel")],defaultId:ports.length,cancelId:ports.length,noLink:true});
        if(!ports[selected.response])throw new Error("No USB port selected.");return ports[selected.response];
      }
    });
    ipcMain.handle('studio:usb-vendor-download',event=>{trusted(event);if(nativeUsb.isBusy())throw new Error('Wait for USB to finish.');return runtime.diagnostics.trace('vendor-firmware-download',()=>vendorFirmware.download());});
    ipcMain.handle('studio:usb-connect',(event,options)=>{
      trusted(event);
      if(options?.mode==='snapshot')options={mode:'snapshot',snapshotId:options.snapshotId,expectedMac:usb.getSnapshotSource(options.snapshotId).mac};
      return nativeUsb.connect(options);
    });
    ipcMain.handle('studio:usb-install',async(event,selection)=>{
      trusted(event);
      const result=await runtime.diagnostics.trace('usb-install',()=>nativeUsb.install(selection));
      const panelId=result?.pairing?.panelId;
      if(panelId&&['desktop','hue'].includes(selection?.setup?.target))
        void runtime.panels.restoreBindings(panelId).catch(error=>runtime.log(error.message));
      return result;
    });
    ipcMain.handle('studio:usb-cancel',event=>{trusted(event);return nativeUsb.cancel();});
    ipcMain.handle('studio:usb-disconnect',event=>{trusted(event);return nativeUsb.disconnect();});
    ipcMain.handle('studio:usb-status',event=>{trusted(event);return {busy:nativeUsb.isBusy(),canCancel:nativeUsb.canCancel()};});
    ipcMain.handle('studio:usb-pick-snapshot',async event=>{
      trusted(event);
      if(nativeUsb.isBusy())throw new Error('Wait for USB to finish.');
      const selected=await dialog.showOpenDialog(window,{title:translate("Choose USB panel backup folder…"),
        defaultPath:path.join(runtime.directory,'usb-backups'),properties:['openDirectory']});
      if(selected.canceled)return {canceled:true};
      return usb.registerSnapshot(selected.filePaths[0]);
    });
    ipcMain.handle('studio:usb-pick-original',async event=>{
      trusted(event);const selected=await dialog.showOpenDialog(window,{title:translate("Select original vendor backup"),defaultPath:path.join(runtime.directory,'usb-backups'),properties:['openFile'],filters:[{name:translate('Backup'),extensions:['json','bin']}]});
      if(selected.canceled)return {canceled:true};return usb.registerOriginal(path.dirname(selected.filePaths[0]));
    });
    ipcMain.handle('studio:usb-export-backup',async(event,id,current)=>{
      trusted(event);const job=usb.jobs.get(id);if(!job)throw new Error("Create a backup first.");
      const selected=await dialog.showOpenDialog(window,{title:translate("Choose backup folder"),properties:['openDirectory','createDirectory']});if(selected.canceled)return {canceled:true};
      const source=current===true?job.directory:job.original?.directory||job.directory,destination=path.join(selected.filePaths[0],path.basename(source));
      if(destination===source)return {saved:true,directory:source};
      if(!path.relative(source,destination).startsWith('..')&&!path.isAbsolute(path.relative(source,destination)))throw new Error("Choose a folder outside the original backup.");
      if(fs.existsSync(destination))throw new Error("Backup folder already exists. Choose another location.");
      fs.cpSync(source,destination,{recursive:true,errorOnExist:true,force:false});return {saved:true,directory:destination};
    });
    let designs;
    const showMcpPreview=(draftId=null)=>editorView?.webContents.send('studio:mcp-preview',draftId);
    ipcMain.handle('studio:mcp-draft',(event,id)=>{trusted(event);return designs?.preview(id);});
    ipcMain.handle('studio:mcp-adopt',async(event,draft)=>{
      trusted(event);
      if (adoptingMcp) throw new Error('A Studio draft is already being adopted.');
      adoptingMcp=true;
      try { return await designs?.adopt(draft); }
      finally { adoptingMcp=false; }
    });
    // The local endpoint is shared across homes. Claude manages its own tool permissions.
    const chatAccess=new McpAccess(directory,async()=>{
      window.show();
      window.focus();
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Button+ Studio',
        message:translate('Allow local AI access?'),
        detail:translate('Local MCP clients on this account can read all homes, switch installations and save designs. Studio always asks before placing a design on a panel.'),
        buttons:[translate('Cancel'),translate('Allow access')],defaultId:0,cancelId:0,noLink:true});
      return answer.response===1;
    });
    /** Only the local user can grant access again after revocation. */
    async function enableChat(){
      try{return await chatAccess.authorize(true);}
      catch{dialog.showErrorBox('Button+ MCP',translate('Could not save AI permissions.'));return false;}
    }
    /** Manage the same grant for already installed extensions and copied configurations. */
    async function manageChat(){
      if(chatAccess.allowed!==true)return enableChat();
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Button+ Studio',
        message:translate('Local AI access is enabled'),
        detail:translate('Local MCP clients on this account can read all homes, switch installations and save designs. Studio always asks before placing a design on a panel.'),
        buttons:[translate('Cancel'),translate('Revoke access')],defaultId:0,cancelId:0,noLink:true});
      if(answer.response===1){
        try{chatAccess.revoke();}
        catch{dialog.showErrorBox('Button+ MCP',translate('Could not save AI permissions.'));}
      }
    }
    /** Open the bundled, token-free extension in Claude's registered installer. */
    async function installClaude(){
      if(!await enableChat())return;
      const file=path.join(process.resourcesPath,'ButtonPlus-Studio.mcpb');
      if(!app.isPackaged||!fs.existsSync(file)||await shell.openPath(file))
        dialog.showErrorBox('Claude Desktop',translate('Install Claude Desktop and open the extension from the installed Studio app.'));
    }
    /** Expose names and opaque IDs, keeping connection data inside the active runtime. */
    function chatHomes(){
      return {selected:homes.data.selected,homes:homes.data.homes.map(({id,name,profiles})=>({id,name,
        installations:profiles.map(({id,type,names})=>({id,type,names}))}))};
    }
    /** Refuse to replace an editor with pending local changes. No chat input enters renderer code. */
    async function checkChatEditor(){
      if(!chatAccess.allowed||changingHome||loadingEditor||activeWrites||sessions.busy||usbBusy||nativeUsb.isBusy()||closing||quitting||
        !await editorView.webContents.executeJavaScript(`homeyReady && !editor && designRevision===lastSavedRevision &&
          !configurationSaving && !publishingPanelId && !configurationEdits.size && !rearLightingDrafts.size &&
          !document.querySelector('dialog[open]:not(#modal)') && (!document.querySelector('#modal[open]') || !!mcpPreviewId)`))
        throw Error('Finish or save your pending changes in Studio first.');
    }
    /** The native application owns approval. A chat parameter can never stand in for consent. */
    async function approveChat(title,detail){
      await checkChatEditor();
      window.show();
      window.focus();
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Button+ Studio',message:translate(title),
        detail,buttons:[translate('Cancel'),translate(title)],defaultId:0,cancelId:0,noLink:true});
      if(answer.response!==1)return false;
      await checkChatEditor();
      return true;
    }
    /** Switch through the same revision-checked route as the home picker. */
    async function selectChatHome({id,expected}){
      if(id===homes.data.selected)return chatHomes();
      await checkChatEditor();
      await changeHome({action:'select',id,expected});
      return chatHomes();
    }
    /** Display the exact target and edits from the validated request. */
    function confirmPlacement({panel,changes,drafts}){
      const detail=[homes.locate().home.name+' · '+panel.name+' ('+panel.id+')',
        ...drafts.map(draft=>translate('Screen draft')+' · '+draft.pageName+' ('+draft.revision.slice(0,8)+')'),
        ...changes.map(change=>JSON.stringify(change))].join('\n');
      return approveChat('Save and place on panel',detail);
    }
    /** Keep real device commands and each camera frame behind a separate native decision. */
    function confirmChatOperation(name,detail){
      return approveChat(name==='camera_snapshot'?'Share one camera image with the AI chat':'Execute this action now',
        homes.locate().home.name+' · '+detail.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' '));
    }
    /** Open only the enumerated local workflow. The renderer owns the final confirmation. */
    async function openChatTask({task,panelId}){
      await checkChatEditor();
      window.show();
      window.focus();
      const input=JSON.stringify({task,panelId});
      const opened=await editorView.webContents.executeJavaScript(`openMcpTask(${input})`,true);
      if(!opened)throw Error('This task is unavailable in the active Studio editor.');
      return {task,opened:true,completed:false};
    }
    /** Capture only Studio-generated panel markup and recheck the grant before sharing the PNG. */
    async function previewChatPanel(input){
      const owner=editorView.webContents;
      const png=await require('./mcp-preview.cjs').capturePanel(owner,input);
      if(!chatAccess.allowed||owner!==editorView?.webContents||closing||quitting)throw Error('Studio preview expired.');
      return png;
    }
    /** Keep one listener across installations and serialize editor replacement with controller writes. */
    async function callChat(name,args){
      if(!await chatAccess.authorize())throw Error('Local AI access is off. Open MCP in Studio to allow access.');
      if(!designs||loadingEditor||changingHome||adoptingMcp||quitting||closing)throw Error('Studio is busy. Try again.');
      const current=designs;
      if(name==='select_home')return current.call(name,args);
      adoptingMcp=true;
      try{
        const result=await current.call(name,args);
        if(result.saved)editorView.webContents.reload();
        return result;
      }finally{adoptingMcp=false;}
    }
    /** Use one token-free launch configuration for native clients and the local plugin. */
    function localChatSpec(){
      const script=app.isPackaged ? path.join(process.resourcesPath,'app.asar.unpacked','src','mcp-client.cjs') : path.join(__dirname,'mcp-client.cjs');
      return {command:process.execPath,args:[script,mcp.endpoint],env:{ELECTRON_RUN_AS_NODE:'1'}};
    }
    let connectingChatGpt=false;
    /** Share Studio consent, but keep installation and plugin management local to the desktop user. */
    async function installChatGpt(){
      if(connectingChatGpt)return;
      connectingChatGpt=true;
      try{
        if(!mcp||!app.isPackaged)throw Error('Studio unavailable.');
        if(!await enableChat())return;
        await require('./chatgpt-plugin.cjs').connectChatGpt(directory,localChatSpec());
        await dialog.showMessageBox(window,{title:'ChatGPT',message:translate('Button+ Studio is connected to ChatGPT.'),
          detail:translate('Keep Studio open. Start a new local chat in the ChatGPT desktop app. If Button+ Studio is missing, restart ChatGPT.')});
      }catch{
        dialog.showErrorBox('ChatGPT',translate('Could not connect. Check the ChatGPT desktop installation and the existing Button+ connection, then try again.'));
      }finally{connectingChatGpt=false;}
    }
    /** Copy connection details only after local approval. */
    async function copyMcpConfiguration() {
      if(!await enableChat())return;
      if (!mcp) return dialog.showErrorBox('Button+ MCP',translate("The local connection is unavailable. See the Studio log."));
      const spec=localChatSpec();
      clipboard.writeText(JSON.stringify({mcpServers:{'buttonplus-studio':spec}},null,2));
      dialog.showMessageBox(window,{title:'Button+ MCP',message:translate("Local MCP configuration copied."),
        detail:translate("Use the command, arguments and environment variable in Codex, Claude Code or Claude Desktop.")});
    }
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform==='darwin'?[{label:app.name,submenu:[{role:'about',label:translate("About Studio")},{type:'separator'},{role:'hide',label:translate("Hide Studio")},{role:'hideOthers',label:translate("Hide Others")},{type:'separator'},{role:'quit',label:translate("Quit Studio")}]}]:[]),
      {label:translate("Edit"),submenu:[{role:'undo',label:translate("Undo")},{role:'redo',label:translate("Redo")},{type:'separator'},{role:'cut',label:translate("Cut")},{role:'copy',label:translate("Copy")},{role:'paste',label:translate("Paste")},{role:'selectAll',label:translate("Select All")}]},
      {label:translate("View"),submenu:[{label:translate('Reload'),accelerator:'CmdOrCtrl+R',click:()=>{if(!changingHome&&!loadingEditor)editorView?.webContents.reload();}},{role:'resetZoom',label:translate("Actual Size")},{role:'zoomIn',label:translate("Zoom In")},{role:'zoomOut',label:translate("Zoom Out")},{role:'togglefullscreen',label:translate("Toggle Full Screen")}]},
      {label:'MCP',submenu:[
        {label:translate('Connect Claude Desktop…'),click:installClaude},
        {label:translate('Connect ChatGPT…'),click:installChatGpt},
        {label:translate('Local AI access…'),click:manageChat},
        {label:translate("Open latest draft preview"),click:()=>showMcpPreview()},
        {label:translate("Copy local MCP configuration"),click:copyMcpConfiguration},
      ]}
    ]));
    // Keep the native window, its fullscreen state and the application menu across all installations.
    window=new BaseWindow({width:1440,height:1000,minWidth:1000,minHeight:720,title:app.name,backgroundColor:'#f5f7fa'});
    /** Fill the window for both editors while changing installations. */
    function resizeEditors(){
      const [width,height]=window.getContentSize();
      for(const view of window.contentView.children)view.setBounds({x:0,y:0,width,height});
    }
    window.on('resize',resizeEditors);
    window.on('closed',()=>{
      if(editorView&&!editorView.webContents.isDestroyed())editorView.webContents.close();
    });
    window.on('close',event=>{
      // Electron's Mac updater closes the windows before it emits before-quit.
      if(quitting||installerReady)return;
      event.preventDefault();
      void prepareShutdown(appUpdates?.shouldInstallOnQuit() ? 'automatic' : false);
    });
    /** Load a fresh, isolated document underneath the previous view, then release the old renderer. */
    async function openEditor(){
      const previous=editorView;
      const partition=homes.data.selected==='default'?{}:{partition:'persist:studio-'+homes.data.selected};
      editorView=new WebContentsView({webPreferences:{...partition,preload:path.join(__dirname,'preload.cjs'),
        nodeIntegration:false,contextIsolation:true,sandbox:true}});
      const contents=editorView.webContents;
      const owner=runtime;
      contents.on('page-title-updated',(_event,title)=>{
        if(contents===editorView.webContents&&!window.isDestroyed()&&title!==app.name)window.setTitle(title);
      });
      contents.setWindowOpenHandler(({url})=>{
        if(studioExternalLinks.has(url)){
          void shell.openExternal(url).catch(error=>owner.log('Studio external link: '+error.message));
        }
        return {action:'deny'};
      });
      contents.on('will-navigate',(event,url)=>{if(!isStudioEditorUrl(url,renderer))event.preventDefault();});
      contents.on('render-process-gone',(_event,{reason,exitCode})=>{
        owner.diagnostics.record('renderer-stopped',{reason,exitCode});
      });
      contents.on('console-message',(_event,...args)=>console.log('[renderer]',...args));
      window.contentView.addChildView(editorView,0);
      resizeEditors();
      loadingEditor=true;
      try{
        await contents.loadFile(renderer);
        if(previous)await waitForEditor(contents);
      }finally{
        loadingEditor=false;
        if(previous){
          if(!window.isDestroyed())window.contentView.removeChildView(previous);
          if(!previous.webContents.isDestroyed())previous.webContents.close();
        }
        if(!contents.isDestroyed())contents.focus();
      }
      try {
        designs=new McpDesigns(runtime,showMcpPreview,{homes:chatHomes,select:selectChatHome,checkEditor:checkChatEditor,confirmPlacement,confirm:confirmChatOperation,task:openChatTask,preview:previewChatPanel});
        mcp??=await startLocalMcp(directory,{call:callChat});
      } catch (error) { runtime.log('Local MCP: '+error.message);console.error('Local MCP:',error.message); }
    }
    await openEditor();
    appUpdates.start();
    console.log('Button+ Studio Desktop ready',runtime.directory);
  }).catch(async error=>{console.error(error);dialog.showErrorBox(translate("Studio could not start"),StudioLanguage.message(error.message,interfaceLanguage));await sessions?.close();app.exit(1);});
  /** Drains pending writes before quitting or handing a verified update to the native installer. */
  async function prepareShutdown(installUpdate){
    if(closing || quitting || appUpdates?.status().phase==='installing')return;
    if(adoptingMcp)return;
    const panelBusy=()=>changingHome||loadingEditor||usbBusy||sessions?.busy;
    if(panelBusy()){
      dialog.showErrorBox(translate("Firmware operation in progress"),translate("Wait for USB or network update to finish."));
      return;
    }
    closing=true;
    try {
      if(window&&!window.isDestroyed()){
        const ready=await editorView.webContents.executeJavaScript(`(async()=>{
          if(typeof queueSave!=="function")return true;
          if(${Boolean(installUpdate)} && (configurationSaving||publishingPanelId||studioRequests||configurationEdits.size||rearLightingDrafts.size))return false;
          if(designRevision!==lastSavedRevision)await queueSave();
          else await savePromise;
          return !${Boolean(installUpdate)} || (designRevision===lastSavedRevision && !configurationSaving && !publishingPanelId && !studioRequests);
        })()`);
        if(!ready){
          dialog.showErrorBox(translate("App updates"),translate("Finish or save your pending changes before installing the update."));
          return;
        }
      }
    } catch {
      if(installUpdate){
        dialog.showErrorBox(translate("App updates"),translate("Save your design before installing the update."));
        return;
      }
    } finally {closing=false;}
    if(panelBusy()||adoptingMcp)return;
    if(installUpdate){
      installerReady=false;
      if(installUpdate==='manual' || appUpdates.shouldInstallOnQuit()){
        appUpdates.install(installUpdate==='manual');
        return;
      }
    }
    quitting=true;
    app.quit();
  }

  app.on('before-quit',event=>{
    if(!quitting && !installerReady){
      event.preventDefault();
      void prepareShutdown(appUpdates?.shouldInstallOnQuit() ? 'automatic' : false);
      return;
    }
    if(!quitting && (adoptingMcp||changingHome||loadingEditor||usbBusy||sessions?.busy)){
      event.preventDefault();
      appUpdates.failed(new Error('Panel operation in progress'));
      return;
    }
    quitting=true;
    appUpdates?.stop();
    if(runtime&&!runtime.closed){
      event.preventDefault();runtime.closed=true;
      try { mcp?.close(); } catch (error) { console.error('Local MCP cleanup:',error.message); }
      Promise.resolve(nativeUsb?.disconnect()).catch(()=>{}).then(()=>sessions.close()).finally(()=>app.quit());
    }
  });
  app.on('window-all-closed',()=>{if(window)app.quit();});
}
