import usbInstaller from './usb.cjs';
import imageMessages from './usb-image-messages.cjs';
import {isIPv4} from 'node:net';
import {checkAbort} from './usb-read.mjs';
import {writeAndVerify} from './usb-transfer.mjs';
import StudioLanguage from '../vendor/studio/settings/studio-language.js';
/** Use the chosen controller for Add panel, independently of the previous firmware. */
function requestedSetup(selection,newPanel){
 const wifi=selection?.setup?.wifi;
 const pair=selection?.setup?.pair===true;
 const requestedTarget=selection?.setup?.target;
 const target=pair&&['homey','home-assistant','hue'].includes(requestedTarget)?requestedTarget:'desktop';
 if(target!=='desktop'&&!newPanel)
  throw new Error("Automatic controller pairing is available for a first installation. Use CONFIG to pair this panel.");
 if(wifi===undefined)return pair?{pair,target}:null;
 if(typeof wifi?.ssid!=='string'||typeof wifi.password!=='string')
  throw new Error("Enter the Wi-Fi network name and password.");
 const ssidLength=Buffer.byteLength(wifi.ssid),passwordLength=Buffer.byteLength(wifi.password);
 if(ssidLength>32)throw new Error("The Wi-Fi network name may be at most 32 bytes in UTF-8.");
 if(!ssidLength||wifi.ssid.includes('\0')||wifi.password.includes('\0')||
    (passwordLength!==0&&(passwordLength<8||passwordLength>64))||
    (passwordLength===64&&!/^[a-f0-9]{64}$/i.test(wifi.password)))
  throw new Error("Enter a valid Wi-Fi network name and password.");
 return {wifi:{ssid:wifi.ssid,password:wifi.password},pair,target};
}

export function createUsbSession({requestPort,createTransport,createLoader,setupApplication,bridge,progress=()=>{},
 translate=(source,tokens)=>StudioLanguage.text(source,'en',tokens),localizeError=message=>message,
 stepTimeout=30000,cleanupTimeout=2500,recoveryTimeout=cleanupTimeout}){
 let active,connection,prepared,cleanupTail=Promise.resolve(true);
 function begin(phase){if(active)throw new Error("Wait for USB to finish.");const op={phase,controller:new AbortController()};op.done=new Promise(resolve=>op.finish=resolve);active=op;if(connection)connection.transport.signal=op.controller.signal;return op;}
 async function step(op,task,ms=stepTimeout){
  checkAbort(op.controller.signal);let timer,abort;
  const interrupted=new Promise((_,reject)=>{abort=()=>reject(op.controller.signal.reason);op.controller.signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{op.controller.abort(new Error("USB operation timed out. Reconnect the panel."));},ms);});
  try{return await Promise.race([Promise.resolve().then(task),interrupted]);}finally{clearTimeout(timer);op.controller.signal.removeEventListener('abort',abort);}
 }
 async function bounded(task,timeout=cleanupTimeout){let timer;try{return await Promise.race([Promise.resolve().then(task).then(()=>true,()=>false),new Promise(resolve=>timer=setTimeout(()=>resolve(false),timeout))]);}finally{clearTimeout(timer);}}
 function cleanup(reset,verifiedRecovery=false){const saved=connection;connection=null;prepared=null;
  cleanupTail=cleanupTail.catch(()=>false).then(async()=>{if(!saved)return true;
  // Reset uses control signals rather than issuing another command into a stalled read stream.
  let restarted=true;
  if(reset)restarted=await bounded(async()=>{if(saved.transport.resetToApplication)return saved.transport.resetToApplication(verifiedRecovery);await saved.transport.setDTR(false);await saved.transport.setRTS(true);await new Promise(r=>setTimeout(r,100));await saved.transport.setRTS(false);},verifiedRecovery?recoveryTimeout:cleanupTimeout);
  const closed=await bounded(()=>saved.transport.disconnect());return restarted&&closed;
  });return cleanupTail;
 }
 async function finish(op){if(active===op){try{await bridge.usbBusy(false);}finally{active=null;op.finish();}}else op.finish();}
 async function identity(op){const {loader}=connection;return {mac:await step(op,()=>loader.chip.readMac(loader)),security:await step(op,()=>loader.getSecurityInfo()),flashSize:await step(op,()=>loader.detectFlashSize()),chip:loader.chip.CHIP_NAME};}
 /** Check each partial read against the device before using it for an installation decision. */
 async function readRegion(op,address,size){
  const loader=connection.loader;
  const bytes=Buffer.from(await step(op,()=>loader.readFlash(address,size),120000));
  const checksum=await step(op,()=>loader.flashMd5sum(address,size),150000);
  if(bytes.length!==size||usbInstaller.md5(bytes)!==checksum.toLowerCase())throw new Error("Read checksum mismatch. Read the panel again.");
  return bytes;
 }
 /** Inspect a first installation before falling back to the full backup for other operations. */
 async function connect(options={}){
  const op=begin('backup');
  try{
   await bridge.usbBusy(true);await cleanup(true);checkAbort(op.controller.signal);
   const port=await step(op,requestPort,120000);checkAbort(op.controller.signal);
   const transport=createTransport(port);transport.signal=op.controller.signal;const loader=createLoader(transport);connection={transport,loader,port};
   await step(op,()=>loader.detectChip());const security=await step(op,()=>loader.getSecurityInfo());
   if(loader.chip.CHIP_NAME!=='ESP32-S3'||security.chipId!==9||security.parsedFlags.SECURE_BOOT_EN||security.parsedFlags.SECURE_DOWNLOAD_ENABLE||security.flashCryptCnt.toString(2).replace(/0/g,'').length%2)throw new Error("Unsupported chip or security settings. Nothing written.");
   await step(op,()=>loader.runStub());await step(op,()=>loader.changeBaud());const info=await identity(op);if(info.flashSize!=='16MB')throw new Error("Installation requires 16 MiB flash.");
   if(options.expectedMac&&info.mac.toLowerCase()!==options.expectedMac.toLowerCase())throw new Error("The connected USB panel is not the selected panel.");
   if(options.force===true){
    prepared=await step(op,()=>bridge.usbPrepare({...options,...info,flash:undefined,readMd5:undefined}));
    progress(translate('Panel ⟦0⟧ identified. Ready to write Studio ⟦1⟧ without a new backup.',{0:prepared.mac,1:prepared.version}));
    return prepared;
   }
   if(options.mode==='install'&&options.deferFirmware===true){
    progress(translate('Checking the USB connection and panel…'));
    prepared=await step(op,()=>bridge.usbPrepare({...options,...info,flash:undefined,readMd5:undefined,
     readRegion:(address,size)=>readRegion(op,address,size),
     checksum:(address,size)=>step(op,()=>loader.flashMd5sum(address,size),150000)}),300000);
    if(prepared){
     progress(translate('First installation without a backup. Choose the firmware to install.'));
     return prepared;
    }
   }
   const flash=new Uint8Array(0x1000000);let lastPercent=-1;
   const report=(offset,n)=>{const percent=Math.floor((offset+n)/flash.length*100);if(percent!==lastPercent){lastPercent=percent;progress(translate('USB backup · ⟦0⟧% · panel screen paused · safe to cancel',{0:percent}));}};
   if(loader.readFullFlash){flash.set(await step(op,()=>loader.readFullFlash(flash.length,(_packet,n)=>report(0,n)),300000));}
   else for(let offset=0;offset<flash.length;offset+=0x40000){
    const bytes=await step(op,()=>loader.readFlash(offset,0x40000,(_packet,n)=>report(offset,n)));
    flash.set(bytes,offset);checkAbort(op.controller.signal);
   }
   progress(translate("Checking backup…"));const readMd5=await step(op,()=>loader.flashMd5sum(0,flash.length),150000);
   prepared=await step(op,()=>bridge.usbPrepare({...options,...info,flash,readMd5}));
   if(prepared.awaitingFirmware){
    progress(translate(prepared.requirePackage?"Backup verified.":"Backup verified. Choose the firmware to install."));
    return prepared;
   }
   if(prepared.backupOnly){
    progress(localizeError(prepared.error));
   }else{
    const firmware=prepared.mode==='vendor'?translate('Official Button+ ⟦0⟧',{0:prepared.version}):
     prepared.mode==='snapshot'?translate('USB panel backup'):prepared.mode==='restore'?translate('Restore vendor firmware'):`Studio ${prepared.version}`;
    progress(translate('Backup verified for ⟦0⟧. ⟦1⟧ is ready.',{0:prepared.mac,1:firmware}));
   }
   return prepared;
  }catch(error){
   const recovered=await cleanup(true);
   if(error.name==='NotFoundError')throw new Error("No USB port selected.");
   const hint=translate(recovered?'Nothing written to flash.':'Nothing written. Press RESET if the panel does not restart. Check USB before reconnecting.');
   throw new Error(localizeError(error.message)+' '+hint);
  }
  finally{await finish(op);}
 }
 /** Validate setup support before writing, then pair only the verified USB panel. */
 async function install(selection){
  if(!connection||!prepared)throw new Error("Create a USB backup first.");if(prepared.backupOnly)throw new Error(prepared.error);
  const newPanel=prepared.mode==='install'||prepared.firstStudioInstall===true;
  let setup;
  try{setup=['install','update'].includes(prepared.mode)?requestedSetup(selection,newPanel):null;}
  catch(error){return {selectionError:error.message};}
  const op=begin('write');let session=prepared,authorized=false,verified=false;
  try{
   await bridge.usbBusy(true);
   progress(translate("Preparing firmware upload…"));
   if(session.awaitingFirmware){
    try{session=await step(op,()=>bridge.usbSelectFirmware(session.id,{package:selection?.package,sourceId:selection?.sourceId}));}
    catch(error){return {selectionError:error.message};}
   }
   const build=Number(/^0\.3\.(\d+)$/.exec(session.version)?.[1]);
   const supportsUsbSetup=build>=214;
   if(newPanel&&setup?.pair&&!supportsUsbSetup)
    return {selectionError:translate("Choose firmware 0.3.214 or later for automatic panel setup.")};
   progress(translate("Checking the USB connection and panel…"));
   const {loader,port}=connection,info=await identity(op);
   if(!session.forced)info.currentMd5=await step(op,()=>loader.flashMd5sum(0,0x1000000),150000);
   const plan=await step(op,()=>bridge.usbAuthorize(session.id,info),120000);
   if(plan.canceled)return {...plan,status:translate("Firmware upload canceled.")};
   authorized=true;
   const installation=plan.mode==='install'&&plan.snapshotMd5?imageMessages.install:null;
   const result=await step(op,()=>writeAndVerify(loader,plan,progress,translate),600000);await step(op,()=>bridge.usbFinish(session.id,{success:true,...result}));verified=true;
   progress(translate(installation?.restart??"Restarting the panel…"));
   const verifiedRecovery=['vendor','restore','snapshot'].includes(session.mode)||
    session.mode==='install'&&session.layout==='studio-expanded';
   const reset=await cleanup(true,verifiedRecovery);
   const version=session.mode==='snapshot'?translate('USB panel backup'):session.mode==='restore'?translate('Original Button+ firmware'):
    session.mode==='vendor'?translate('Official Button+ ⟦0⟧',{0:session.version}):`Button+ Studio ${session.version}`;
   const verifiedMessage=translate('⟦0⟧ written and verified.',{0:version});
   const complete=(status,pairing)=>{
    progress(status);
    return {success:true,reset,status,...(pairing?{pairing}:{})};
   };
   const checkManualUpdate=session.requirePackage===true&&build>=215;
   if(reset&&setupApplication&&(setup||((session.mode==='install'||session.reinstall)&&supportsUsbSetup)||checkManualUpdate)){
    if(!supportsUsbSetup){
     return complete(verifiedMessage+' '+translate('This firmware version does not support USB setup. Use the panel hotspot or CONFIG to continue.'));
    }
    const statuses=[verifiedMessage];
    let pairing;
    try{
     const detection=setup?.wifi?"Detecting the panel and setting up Wi-Fi…":"Detecting the panel over USB…";
     progress(translate(installation?(setup?.wifi?installation.wifi:installation.detect):detection));
     const outcome=await step(op,()=>setupApplication(port,session,setup||{},op.controller.signal),90000);
     if(!setup?.pair&&(outcome.detected||!outcome.error||outcome.wifiConnected))statuses[0]=translate('Installation successful. Panel detected · ⟦0⟧.',{0:version});
     if(outcome.wifiConnected&&isIPv4(outcome.address))statuses.push(translate('Wi-Fi connected · ⟦0⟧.',{0:outcome.address}));
     else if(isIPv4(outcome.address))statuses.push(translate('Panel IP address · ⟦0⟧.',{0:outcome.address}));
     if(outcome.error)statuses.push(localizeError(outcome.error));
     else if(setup?.pair){
      if(!isIPv4(outcome.address)||!/^[0-9A-HJKMNP-TV-Z]{5}$/.test(outcome.code))
       throw new Error("The panel did not return valid pairing details.");
      const controller={hue:'Philips Hue',homey:'Homey','home-assistant':'Home Assistant',desktop:'Button+ Studio Desktop'}[setup.target];
      if((newPanel||setup.target!=='desktop')&&outcome.unpaired!==true)throw new Error("This panel already has a controller. Use manual pairing or repair.");
      progress(installation?translate(installation.targets[setup.target]):translate('Pairing with ⟦0⟧…',{0:controller}));
      pairing=await bridge.usbPair({address:outcome.address,mac:session.mac,code:outcome.code,unpaired:outcome.unpaired===true},setup.target,newPanel);
      statuses.push(pairing?.confirmationRequired
       ?translate('Add a device in Homey via Devices → New device → Button+ Studio → Button+ panel. Select Button+ ⟦0⟧ · Button+ Studio Desktop within 110 seconds. Homey installs the starter design automatically.',{0:pairing.id})
       :translate('Paired with ⟦0⟧.',{0:pairing?.homeyConnected?'Homey':controller}));
      if(pairing?.starterPlaced)statuses.push(translate('Starter design installed.'));
      else if(pairing?.starterError)statuses.push(translate('Ontwerp opgeslagen. Plaatsen mislukt: ⟦0⟧',{0:localizeError(pairing.starterError)}));
     }
    }catch(error){statuses.push(translate('Setup could not finish: ⟦0⟧',{0:localizeError(error.message)}));}
    if(setup?.pair&&!pairing?.starterPlaced&&!pairing?.confirmationRequired&&!pairing?.starterError)
     statuses.push(pairing?.homeAssistant&&pairing.starterPlaced===undefined
      ?translate('Click Open Home Assistant and leave Button+ Studio open in the sidebar while it installs the starter design.')
      :translate('Starter design not confirmed. Check the panel in your installation before continuing.'));
    return complete(statuses.join(' '),pairing);
   }
   const resetHint=translate(reset?'Check the running version on the panel. If the screen stays black, press RESET.':
    'Press RESET, then check the running version on the panel.');
   return complete([verifiedMessage,...(session.resetData?[translate('Saved data erased. Set up Wi-Fi and pair the panel again.')]:[]),resetHint].join(' '));
  }catch(error){if(authorized&&!verified)await bounded(()=>bridge.usbFinish(session.id,{success:false,error:error.message}));await cleanup(!authorized);throw error;}
  finally{await finish(op);}
 }
 async function cancel(){if(!active)return disconnect();if(active.phase!=='backup')throw new Error("USB cannot be cancelled while writing or verifying.");const op=active;op.controller.abort(new Error("USB read cancelled."));await op.done;}
 async function disconnect(){if(active)throw new Error("Wait for USB to finish.");return cleanup(true);}
 return {connect,install,cancel,disconnect,isBusy:()=>!!active,canCancel:()=>active?.phase==='backup'};
}
