'use strict';

const FULL_UTF8_BUILD=389;

// Adapt only the transmitted text. The editable design and original source stay intact.
function displayText(text,build) {
  return build>=FULL_UTF8_BUILD ? text : text.replace(/[\u{10000}-\u{10ffff}]/gu,'?');
}

// Adapt generated view fields and match keys on older panels, copying only changed branches.
function legacyView(view) {
  if(!view||typeof view!=='object'||Buffer.isBuffer(view))return view;
  let result=view;
  for(const key of Object.keys(view)){
    const value=view[key];
    if(typeof value!=='object'&&key!=='text'&&key!=='label'&&key!=='value')continue;
    const adapted=typeof value==='string'?displayText(value,0):legacyView(value);
    if(adapted===value)continue;
    if(result===view)result=Array.isArray(view)?view.slice():{...view};
    result[key]=adapted;
  }
  return result;
}

// Bind the existing view encoders to one target firmware, including generated device pages.
function viewEncoders(build) {
  const {encodeButtons,encodeMain}=require('./encode-views');
  if(build>=FULL_UTF8_BUILD)return {encodeButtons,encodeMain};
  return {
    encodeButtons:(page,views,...args)=>encodeButtons(page,legacyView(views),...args),
    encodeMain:(page,view,...args)=>encodeMain(page,legacyView(view),...args),
  };
}
module.exports={displayText,viewEncoders};
