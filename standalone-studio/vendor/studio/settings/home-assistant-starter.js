'use strict';
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.HomeAssistantStarter=factory();
})(globalThis,()=>{
 async function starterSources(call,snapshot,{StarterDesign,StudioLanguage}){
  const t=source=>StudioLanguage.message(source,snapshot.configuration.dateTime.langCode);
  const [catalog,weather]=await Promise.all([
   call('GET','/ha/starter/catalogue'),
   StarterDesign.weatherSources(()=>call('GET','/studio/weather/home'),
    location=>call('POST','/ha/starter/weather',{location}),t,
    error=>console.warn('Button+ weather setup',error)),
  ]);
  return {catalog:{...catalog,nativeHomeAssistant:true},weather,clock:snapshot.configuration.dateTime,t};
 }
 function starterDesign(StarterDesign,state,panel,info,sources){
  const slots=info.connectors.filter(connector=>connector.type===1).map(connector=>connector.id);
  return StarterDesign.create(state,{...panel,slots,firmware:info.firmware,...sources});
 }
 /** Build reset designs only in the placement snapshot so USB recovery keeps the saved draft. */
 async function preparePlacement(call,studio,inventory,body,placementRevision,{StarterDesign,StudioLanguage,validateState,DevicePages,DisplayModel,MqttModel,compileDesign,b64}){
   if(body.resetDefault){
    const target=studio.state.panels.find(item=>item.id===body.panelId&&!item.demo);
    if(!target||inventory.info.id!==target.id)throw new Error('Paneel kon niet betrouwbaar worden geïdentificeerd.');
    const retained=StarterDesign.withoutUnused(studio.state,target.id);
    studio.state=validateState(starterDesign(StarterDesign,studio.state,target,inventory.info,{...await starterSources(call,studio,{StarterDesign,StudioLanguage}),rebuild:true}));
    const panel=studio.state.panels.find(item=>item.id===target.id);
    delete panel.initialDeployPending;
    body={...body,resetFirmware:inventory.info.firmware,resetDesign:{panel,
     ...Object.fromEntries(['screens','modules','pageTemplates'].map(key=>[
      key,(studio.state[key]||[]).slice((retained[key]||[]).length),
     ]))}};
   }
   const build=StarterDesign.firmwareBuild(inventory.info?.firmware);
   const panel=studio.state.panels.find(item=>item.id===body.panelId);
   for(const page of panel?.pages||[])if(DevicePages.resolve(studio.state,page.templateId)?.kind==='cover'){
    page.devices=page.devices.map(DevicePages.simpleShutter);
   }
   const includeArtwork=build>=DevicePages.FAVORITE_ART_BUILD&&Boolean(panel&&DevicePages.mediaKeys(panel)[1]);
   const dynamic=includeArtwork&&inventory.info?.diagnostics?.favoriteCache===1;
   const favoritesResponse=await call('POST','/ha/media/favorites',{panelId:body.panelId,resetPanel:body.resetDesign?.panel,includeArtwork:includeArtwork&&!dynamic,largeArtwork:build>=DevicePages.FAVORITE_LARGE_ART_BUILD}).catch(()=>({}));
   const mediaFavorites=(includeArtwork&&!dynamic?favoritesResponse.favorites:favoritesResponse)||{};
   DevicePages.applyMediaFavorites(studio.state,body.panelId,mediaFavorites);
   const mediaGroups=await call('POST','/ha/media/groups',{panelId:body.panelId}).catch(()=>({}));
   DevicePages.applyMediaGroups(studio.state,body.panelId,mediaGroups);
   const compiled=await compileDesign(studio.state,body.panelId,{...inventory,sceneController:'Home Assistant'},inventory.previousValues,undefined,studio.configuration.dateTime,dynamic?DevicePages.favoriteReferences(mediaFavorites):favoritesResponse.artwork);
   if(compiled.values.flatMap(item=>DevicePages.derivedSources(item.source)).some(source=>
     !/^(?:studio-system|studio-media-group|studio-battery|studio-energy-prices)\|/.test(source)&&
     DisplayModel.templateSourceController(source)!=='Homey'&&
     !/^studio-waste-ha:[A-Za-z0-9_.:-]{1,100}\|waste-(?:status|(?:day|label|icon)-(?:[0-9]|1[0-3]))$/.test(source)&&
     !['ha-api','home-assistant-mqtt'].includes(MqttModel.decode(source)?.broker)&&!/^(?:ha-device|ha-entity|studio-light-room|studio-open-meteo|studio-buienradar-gps):/.test(source)))
    throw new Error('Kies een paneelwaarde, weerbron, Home Assistant-entiteit of MQTT-topic als schermbron.');
   return {...body,mediaFavorites,mediaGroups,...(dynamic?{favoriteArtwork:compiled.favoriteArtwork}:{}),wire:b64(compiled.wire),designToken:inventory.designToken,values:compiled.values,switches:compiled.switches,sortedCoverPresets:compiled.sortedCoverPresets,localPageRoutes:compiled.localPageRoutes,contextButtons:compiled.contextButtons,expectedRevision:placementRevision};
 }
 return {starterSources,starterDesign,preparePlacement};
});
