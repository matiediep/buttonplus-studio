'use strict';
let desktopAppVersion='';
document.addEventListener('DOMContentLoaded',async ()=>{
  const [preferredLanguages]=await Promise.all([
    window.desktopStudio.request('GET','/desktop/quick-start-languages').catch(()=>[]),
    window.desktopStudio.request('GET','/desktop/version')
      .then(version=>{desktopAppVersion=version;})
      .catch(error=>console.error('Desktop version unavailable',error)),
    window.desktopStudio.request('GET','/desktop/firmware/bundled')
      .then(firmware=>{desktopBundledVersion=firmware.version;})
      .catch(error=>console.error('Bundled firmware unavailable',error))
  ]);
  const preferences=[...(Array.isArray(preferredLanguages)?preferredLanguages:[]),...(navigator.languages||[]),navigator.language];
  const language=StudioLanguage.resolve(preferences,window.desktopStudio.onUsbSetup?desktopInterfaceLanguages:undefined);
  startStudio({
    __:()=>language,ready(){},api(method,route,body,callback){
      window.desktopStudio.request(method,route,body).then(result=>callback(null,result),error=>{
        callback(new Error(desktopRequestErrorDetail(error.message)));
      });
    }
  });
});
