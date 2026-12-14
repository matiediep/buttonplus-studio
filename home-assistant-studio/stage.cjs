'use strict';
const fs = require('node:fs');
const path = require('node:path');

const source = path.join(__dirname, '../standalone-studio');
const app = path.join(__dirname, 'buttonplus_studio');
const destination = path.join(app, 'studio');
const version = '0.1.0';
fs.mkdirSync(destination, {recursive:true});
fs.copyFileSync(path.join(source,'../THIRD_PARTY_NOTICES.md'),path.join(destination,'THIRD_PARTY_NOTICES.md'));
fs.rmSync(path.join(destination,'vendor/studio'),{recursive:true,force:true});
for (const name of ['vendor/studio', 'vendor/firmware', 'vendor/parseuri-compat']) {
  fs.cpSync(path.join(source, name), path.join(destination, name), {recursive:true});
}
const trustImage = 'vendor/usb-0.3.89/bins/studio-app1.bin';
fs.mkdirSync(path.dirname(path.join(destination,trustImage)),{recursive:true});
fs.copyFileSync(path.join(source,trustImage),path.join(destination,trustImage));
fs.mkdirSync(path.join(destination, 'src'), {recursive:true});
for (const name of ['runtime','panels','discovery','controller-inspection','homey-connection','desktop-firmware','bundled-firmware','firmware-package','custom-icons']) {
  const filename = name+'.cjs';
  fs.copyFileSync(path.join(source,'src',filename),path.join(destination,'src',filename));
}
for (const name of ['package.json','package-lock.json']) {
  const data = JSON.parse(fs.readFileSync(path.join(source,name)));
  data.name = 'buttonplus-studio-home-assistant';
  data.version = version;
  if (data.build) delete data.build;
  if (data.packages) Object.assign(data.packages[''], {name:data.name,version});
  fs.writeFileSync(path.join(destination,name), JSON.stringify(data,null,2)+'\n');
}
function patch(relative, change) {
  const filename = path.join(destination, relative);
  fs.writeFileSync(filename, change(fs.readFileSync(filename,'utf8')));
}
function replaceOnce(source, needle, replacement) {
  if (source.split(needle).length !== 2) throw new Error('Studio baseline changed: '+needle);
  return source.replace(needle,replacement);
}
patch('src/panels.cjs', code => replaceOnce(code,'function interfaces(){return Object.entries',
  "function interfaces(){const address=process.env.BUTTONPLUS_PANEL_ADDRESS; if(address){const netmask=process.env.BUTTONPLUS_PANEL_NETMASK||'255.255.255.0';if(net.isIPv4(address)&&net.isIPv4(netmask))return [{name:'Docker host',address,netmask,prefix:address.split('.').slice(0,3).join('.')}];} return Object.entries"));
patch('vendor/studio/settings/index.html', code => replaceOnce(
  replaceOnce(code,"connect-src 'none'","connect-src 'self'"),
  '</head>','<script src="ha-browser-bridge.js"></script></head>').replace(
  '</body>','<script src="ha-editor.js"></script></body>'));
patch('vendor/studio/settings/desktop-ui.js', code => replaceOnce(code,
  String.raw`return html.replace(/<button role="tab" id="configuration-tab-icons"[\s\S]*?<\/button>/,'');`,
  'return html;'));
for (const name of ['ha-browser-bridge.js','ha-editor.js']) {
  fs.copyFileSync(path.join(app,name),path.join(destination,'vendor/studio/settings',name));
}
console.log('Staged the existing Studio editor and panel controller for Home Assistant '+version);
