'use strict';

const openStudioUsbDialog=desktopUsbDialog;
desktopUsbDialog=function(candidate,mode='install',...targetOptions){
 if(!['vendor','snapshot','restore'].includes(mode))return openStudioUsbDialog(candidate,mode,...targetOptions);
 if(StudioUsb.isBusy()){toast(studioT("Wait for USB to finish."));return;}
 const snapshot=mode==='snapshot',original=mode==='restore';
 modal(studioT(original?'Oorspronkelijke leveranciersback-up terugzetten':snapshot?"USB-paneelback-up terugzetten":"Terug naar de leveranciersversie"),studioT("Connect your Button+ panel with a USB data cable."),
  `<p>${studioT(original?"Kies de geverifieerde oorspronkelijke leveranciersback-up van dit paneel. Studio bewaart eerst de huidige toestand van het paneel.":snapshot?"Choose the full USB backup folder for this panel. Studio saves the current panel state first, then restores the firmware and configuration together.":"Studio downloads the latest stable Button+ V2 firmware and restores the factory flash layout. All settings and designs on the panel are erased.")}</p>
   <p id="desktop-usb-progress" role="status"></p>`,
  `<button type="button" data-action="close">${studioT("Close")}</button>
   <button type="button" class="primary" data-firmware-recovery-mode="${mode}">${studioT(snapshot||original?"Choose USB panel backup folder…":"Continue")}</button>`);
};

// Run USB recovery and use the same error treatment as the installation wizard.
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-firmware-recovery-mode]');
 if(!button||button.disabled)return;
 event.stopImmediatePropagation();
 if(StudioUsb.isBusy()){toast(studioT("Wait for USB to finish."));return;}
 const label=$('#desktop-usb-progress');
 const isOpen=()=>button.isConnected&&button.closest('dialog')?.open;
 button.disabled=true;
 label.classList.remove('desktop-usb-error');
 try{
  const mode=button.dataset.firmwareRecoveryMode;
  const snapshot=mode==='snapshot',original=mode==='restore';
  label.textContent=snapshot||original?'':studioT("Checking official releases and downloading…");
  const source=await (snapshot?window.desktopStudio.usbPickSnapshot():original?window.desktopStudio.usbPickOriginal():window.desktopStudio.usbVendorDownload());
  if(source.canceled||!isOpen())return;
  label.textContent=studioT("Connecting to the panel…");
  const options=snapshot?{mode,snapshotId:source.id}:original?{mode,sourceId:source.id,expectedMac:source.mac}:{mode,vendorReleaseId:source.id};
  await StudioUsb.connect(options);
  if(!isOpen())return;
  const result=await StudioUsb.install();
  if(result?.status)label.textContent=result.status;
  if(result?.success){
   button.hidden=true;
   await refreshPanelMetadata();
  }else await StudioUsb.disconnect();
 }catch(error){
  if(isOpen()){
   label.classList.add('desktop-usb-error');
   label.textContent=studioError(error.message);
  }
 }finally{
  button.disabled=button.hidden;
 }
},true);
