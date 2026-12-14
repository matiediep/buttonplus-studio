/* MQTT sources and actions shared by Studio, validation and the runtime. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MqttModel=factory();
})(globalThis,function(){
  'use strict';
  const isMqtt=value=>typeof value==='string'&&value.startsWith('mqtt|');
  const encode=config=>'mqtt|'+encodeURIComponent(JSON.stringify(config));
  function decode(value){
    try{return isMqtt(value)&&value.length<=30000?JSON.parse(decodeURIComponent(value.slice(5))):null;}catch{return null;}
  }
  function check(config,action=false){
    if(!config||typeof config!=='object'||Array.isArray(config))return 'Ongeldige MQTT-koppeling.';
    if(typeof config.broker!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(config.broker))return 'Kies een MQTT-server.';
    if(typeof config.topic!=='string'||!config.topic.trim()||config.topic.length>500||/[\u0000+#]/.test(config.topic))return 'Vul een exact MQTT-topic in, zonder + of #.';
    if(action){
      if(typeof config.payload!=='string'||config.payload.length>2000)return 'Gebruik maximaal 2000 tekens voor het MQTT-bericht.';
      if(!['click','longpress'].includes(config.event))return 'Kies klikken of lang indrukken voor de MQTT-actie.';
    }else{
      if(config.format!==undefined&&!['plain','json'].includes(config.format))return 'Kies losse waarde of JSON-bericht.';
      if(config.format==='json'&&!config.path)return 'Vul een JSON-veld in.';
      if(config.format==='plain'&&config.path)return 'Kies JSON-bericht om een JSON-veld te gebruiken.';
      if(!['number','text'].includes(config.type))return 'Kies getal of tekst voor de MQTT-waarde.';
      if(typeof config.path!=='string'||config.path.length>200||config.path&&(!/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(config.path)||config.path.split('.').some(p=>['__proto__','prototype','constructor'].includes(p))))return 'Gebruik een JSON-veld zoals temperature of sensor.temperature.';
    }
    return '';
  }
  function extract(config,payload){
    let value=String(payload);
    if(config.path){
      try{
        value=JSON.parse(value);
        for(const key of config.path.split('.')){
          if(!value||typeof value!=='object'||!Object.hasOwn(value,key))throw new Error();
          value=value[key];
        }
      }catch{return {value:null,error:'Het JSON-veld ontbreekt of het bericht bevat geen geldige JSON.'};}
    }
    if(value===null||value===undefined||typeof value==='object')return {value:null,error:'Het MQTT-veld bevat geen losse waarde.'};
    if(config.type==='number'){
      const number=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;
      return Number.isFinite(number)?{value:number}:{value:null,error:'Het MQTT-bericht bevat geen geldig getal.'};
    }
    return {value:String(value).slice(0,250)};
  }
  return {isMqtt,encode,decode,check,extract};
});
