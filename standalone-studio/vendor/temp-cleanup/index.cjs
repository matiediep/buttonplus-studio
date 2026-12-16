'use strict';
const fs=require('node:fs');

// Map temp 0.9's retry count to Node's literal-path removal options.
function removalOptions({maxBusyTries}){
 return {recursive:true,force:true,maxRetries:maxBusyTries};
}

// Remove one tracked temporary path without interpreting wildcard characters.
function removeTrackedPath(target,options,done){
 fs.rm(target,removalOptions(options),done);
}

// temp also cleans tracked paths synchronously when the build process exits.
removeTrackedPath.sync=function removeTrackedPathSync(target,options){
 fs.rmSync(target,removalOptions(options));
};
module.exports=removeTrackedPath;
