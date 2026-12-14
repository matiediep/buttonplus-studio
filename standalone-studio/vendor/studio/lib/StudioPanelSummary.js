'use strict';

function panelSummary(controller,id,state,token,firmware) {
 const panel=state?.panels.find(item=>item.id===id);
 if(!panel||panel.demo||!token||token==='00000000')return null;
 return {
  id:id.replace(/^btn_/,''),controller,name:panel.name,token,firmware,
  pages:panel.pages.filter(page=>page.enabled).map(page=>({
   name:page.name,devices:(page.devices||[]).map(device=>device.name),
  })),
 };
}
module.exports=panelSummary;
