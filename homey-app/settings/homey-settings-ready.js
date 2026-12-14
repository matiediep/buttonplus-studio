'use strict';

window.startStudioSettings=function(){
 const homey=window.studioHomeyBridge;
 if(!homey)return;
 delete window.studioHomeyBridge;
 startStudio(homey);
};
window.startStudioSettings();
