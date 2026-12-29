'use strict';
const DevicePages=require('../settings/device-pages');
const Display=require('../settings/display-model');

function initialPage(state,panelId,pageNumber) {
  const layout=state?.panels?.find(panel=>panel.id===panelId);
  const panel=layout?.pages&&DevicePages.applyFixed(state,layout);
  const page=panel?.pages.filter(item=>item.enabled)[pageNumber-1]??(panel&&DevicePages.startPage(panel,state));
  const kind=page&&DevicePages.pageKind(state,page);
  const sources=new Set();
  function collect(value) {
    if(typeof value==='string'){
      if(value.includes('|'))sources.add(value);
    }else if(value&&typeof value==='object'){
      for(const item of Object.values(value))collect(item);
    }
  }
  if(page){
    const screen=state.screens?.find(item=>item.id===page.screen);
    collect(Display.elements(state,screen));
    collect(screen?.mainButtons);
    if(!page.mainSheetsPaused)for(const id of page.mainSheets||[])
      collect(Display.elements(state,state.screens.find(item=>item.id===id)));
    collect(state.modules?.filter(item=>page.modules?.includes(item.id)));
    collect(page.devices);
    const template=DevicePages.resolve(state,page.templateId);
    collect(template);
  }
  return {page,kind,sources};
}

module.exports={initialPage};
