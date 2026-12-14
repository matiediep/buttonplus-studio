'use strict';
const Language=require('../settings/studio-language');
function translate(homey,message){
 const language=homey?.i18n?.getLanguage?.();
 return language ? Language.message(message,language) : message;
}
function localizeError(homey,error){
 if(error && typeof error.message==='string')error.message=translate(homey,error.message);
 return error;
}
async function localized(homey,run){try{return await run();}catch(error){throw localizeError(homey,error);}}
module.exports={translate,localizeError,localized};
