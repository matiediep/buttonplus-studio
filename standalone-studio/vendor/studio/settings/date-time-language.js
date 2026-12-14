'use strict';

(function (root) {
  // The order is the language byte of the panel's SNTP clock record.
  const choices = [
    {code:'en', name:'English'},
    {code:'nl', name:'Nederlands'},
    {code:'fr', name:'Français'},
  ];

  function base(value) {
    const code=String(value??'').trim().toLowerCase().split(/[-_]/)[0];
    return /^[a-z]{2}$/.test(code) ? code : 'en';
  }

  function standalone(value) {
    const code=base(value);
    return choices.some(choice=>choice.code===code) ? code : 'en';
  }

  function automatic(langCode,timeZone) {
    return {
      automatic:true,langCode,timeZone,
      timeFormat:'T24',weekdayFormat:'none',dateFormat:'2-digit',monthFormat:'2-digit',yearFormat:'numeric',
    };
  }

  const languages={choices,base,standalone,automatic};
  if (typeof module==='object' && module.exports) module.exports=languages;
  else root.StudioDateTimeLanguage=languages;
})(globalThis);
