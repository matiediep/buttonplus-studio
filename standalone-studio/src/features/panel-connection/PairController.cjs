'use strict';

/** Bind only the freshly inspected panel to the foreground installation after explicit confirmation. */
async function pairController(runtime,{type,id,address,mac,code,confirm}){
 if(runtime.operationBusy||runtime.usbBusy||runtime.firmware?.busy)throw new Error('Wait for the current panel operation to finish.');
 const homey=type==='homey';
 const connection=homey?runtime.data.homeyConnection:runtime.data.homeAssistantConnection;
 if(!connection||!['homey','home-assistant'].includes(type)||confirm!==true||
    typeof code!=='string'||!/^[a-zA-Z0-9]{5}$/.test(code)||typeof mac!=='string'||
    !/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/.test(mac)||id!==mac.replaceAll(':','').slice(-6))
  throw new Error('Confirm the selected panel and controller again.');
 runtime.operationBusy=true;
 try{
  const verified=await runtime.panels.inspectForPair(address,{verifyOwnership:true,newPanel:true});
  if(verified.kind!=='studio'||verified.id!==id||verified.mac?.toLowerCase()!==mac||verified.address!==address)
   throw new Error('Panel identity changed. Scan again.');
  if(!verified.pairingReady)throw new Error('Press CONFIG twice and check pairing mode before connecting.');
  if(verified.controller?.kind!=='unknown'||connection!==(homey?runtime.data.homeyConnection:runtime.data.homeAssistantConnection))
   throw new Error('This panel already has a controller. Use manual pairing or repair.');
  if(homey){
   const result=await runtime.homey.installPanel({address,mac,code});
   return {confirmationRequired:result.confirmationRequired===true};
  }
  await runtime.homeAssistant.request('POST','/desktop/pair',{address,code,expectedMac:mac,confirmStandalone:true});
  return {confirmationRequired:false};
 }finally{runtime.operationBusy=false;}
}
module.exports={pairController};
