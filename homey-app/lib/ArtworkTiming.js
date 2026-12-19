'use strict';
// Temporary test build. Keep only the latest numeric phase durations for one hour.
const events=[];
const start=performance.now();
/** Record relative times in milliseconds without payloads or addresses. */
function mark(phase,...numbers){
 const t=performance.now()-start;
 if(t>3600000)return;
 events.push({event:'art-timing',at:new Date().toISOString(),phase,ms:Math.round(t*10)/10,numbers});
 if(events.length>360)events.shift();
}
module.exports={events,mark};
