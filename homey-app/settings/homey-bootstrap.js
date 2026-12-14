'use strict';

// Homey hides the settings webview until it receives ready.
window.onHomeyReady=function(homey){
 homey.ready();
 window.studioHomeyBridge=homey;
 if(typeof window.startStudioSettings==="function")window.startStudioSettings();
};
