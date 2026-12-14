'use strict';

const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm');
const fixture=require('./placement.json');

const desktop=resolve(__dirname,'../../../standalone-studio/vendor/studio');
const homey=resolve(__dirname,'../../../homey-app');
const homeAssistant=resolve(__dirname,'../../../home-assistant-studio/native/custom_components/buttonplus_studio/www');

for(const [edition,root] of [['Desktop',desktop],['Homey',homey]]) {
  test(edition+' validates and compiles the shared design at its firmware boundary',async()=>{
    const {validateState}=require(join(root,'lib/StudioDesignModel'));
    const {compileSavedDesign}=require(join(root,'lib/native/CompileDesignInWorker'));
    const state=validateState(structuredClone(fixture.state));
    assert.throws(()=>validateState({...state,version:999}));
    const panelId=state.panels[0].id;

    const unsupported=structuredClone(fixture.hardware);
    unsupported.info.firmware=fixture.unsupportedFirmware;
    await assert.rejects(compileSavedDesign(state,panelId,unsupported),
      error=>error.message.includes(fixture.requiredFirmware));

    const minimum=structuredClone(fixture.hardware);
    minimum.info.firmware=fixture.requiredFirmware;
    assert.ok((await compileSavedDesign(state,panelId,minimum)).wire.length);
    const {wire}=await compileSavedDesign(state,panelId,fixture.hardware);
    assert.equal(createHash('sha256').update(wire).digest('hex'),fixture.wireSha256);
  });
}

for(const [edition,settings] of [
  ['Desktop',join(desktop,'settings')],['Homey',join(homey,'settings')],['Home Assistant',homeAssistant],
]) {
  test(edition+' previews the shared screen using its packaged editor',()=>{
    const context=vm.createContext({
      sample:structuredClone(fixture.state),
      document:{addEventListener(){},querySelector(selector){return selector==='#modal'?{addEventListener(){}}:null;}},
      window:{},configuration:{},studioT:value=>value,
    });
    for(const [name,file] of [
      ['DevicePages','device-pages'],['DisplayModel','display-model'],['ColorPalette','color-palette'],
      ['MqttModel','mqtt-model'],['SystemValues','system-values'],['BackgroundAssets','background-assets'],['IconLibrary','icon-library'],['ButtonFaces','button-faces'],
    ]) context[name]=require(join(settings,file+'.js'));
    for(const file of ['studio.js','background-library-ui.js']) {
      vm.runInContext(readFileSync(join(settings,file),'utf8'),context,{filename:file});
    }
    const preview=vm.runInContext("state=sample;screenHTML(state.screens[0],'#ffffff')",context);
    assert.ok(preview.includes(fixture.state.screens[0].elements[0].text));
    assert.match(preview,/firmware-display/);
    assert.match(preview,/font-family:'Panel Roboto'/);
  });
}
