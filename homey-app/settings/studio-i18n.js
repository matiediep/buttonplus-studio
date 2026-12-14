'use strict';
let studioLanguage='en';
function setStudioLanguage(language){
 studioLanguage=StudioLanguage.normalize(language);
 document.documentElement.lang=studioLanguage;
}
function studioT(source,tokens={}){return StudioLanguage.text(source,studioLanguage,tokens);}
function studioError(message){return StudioLanguage.message(message,studioLanguage);}
