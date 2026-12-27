'use strict';
const {verifyPackage}=require('./firmware-package.cjs');

/** Build both Studio slots independently of any previous panel data. */
module.exports=function createStudioImage(table,packageFile){
 const {expandedTable}=require('./usb-layout-migration.cjs');
 const firmware=verifyPackage(packageFile);
 if(firmware.build<239)throw new Error('Choose firmware with Studio-only layout support.');
 const flash=Buffer.alloc(0x1000000,0xff);
 // Reuse the verified Studio bootloader from our installation bundle, even when the source ran vendor firmware.
 const {loadFiles}=require('./usb.cjs');
 loadFiles().find(file=>file.address===0).bytes.copy(flash);
 expandedTable(table).copy(flash,0x8000);
 firmware.image.copy(flash,0x10000);
 firmware.image.copy(flash,0x310000);
 return {flash,version:firmware.version};
};
