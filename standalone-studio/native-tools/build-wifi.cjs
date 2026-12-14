'use strict';
const {execFileSync}=require('node:child_process');
const path=require('node:path');

module.exports=function buildWifi(destination,arch){
 const headers=path.join(path.dirname(require.resolve('node-api-headers/package.json')),'include');
 execFileSync('/usr/bin/xcrun',['clang','-O2','-fobjc-arc','-target',`${arch}-apple-macos11.0`,
  '-bundle','-undefined','dynamic_lookup','-I',headers,
  '-framework','AppKit','-framework','CoreLocation','-framework','CoreWLAN',
  path.join(__dirname,'wifi-networks.m'),'-o',destination],{stdio:'inherit'});
};
