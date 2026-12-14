'use strict';
{
  async function request(method, route, body) {
    if (method==='POST'&&route==='/studio/firmware/start'&&
        !window.confirm('Install the signed firmware on the selected panel? Keep the panel powered during the update.'))
      throw new Error('Firmware update cancelled.');
    const response = await fetch(new URL('api',document.baseURI), {
      method:'POST', headers:{'Content-Type':'application/json','X-Studio-Request':'1'},
      body:JSON.stringify({method,route,body}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error||'Studio request failed.');
    if(route==='/desktop/firmware/bundled/file') return Uint8Array.from(result);
    return result;
  }
  async function download(route, body, name) {
    const data=await request('POST',route,body);
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    return {saved:true};
  }
  window.desktopStudio={
    request, web:true,
    saveBackup:previous=>download('/desktop/backup/export',{previous},'buttonplus-studio-backup.json'),
    saveDiagnostics:()=>download('/studio/diagnostics',{action:'report'},'buttonplus-studio-diagnostics.json'),
    shareDiagnostics:async()=>{location.href='mailto:info@tielemanbeheer.nl?subject=Button%2B%20Studio%20diagnostics';},
    onMcpPreview:()=>{},
    onUsbProgress:()=>{},
    usbStatus:async()=>({busy:false,canCancel:false}),
    usbDisconnect:async()=>{},
  };
}
