'use strict';

const DevicePages=require('../../../settings/device-pages');
const DisplayModel=require('../../../settings/display-model');
const Numeric=require('../../../settings/numeric-actions');
const MqttModel=require('../../../settings/mqtt-model');
const Configuration=require('../../StudioConfiguration');

/** Formats a bound display item using its reading and controller locale. */
function formatBoundItem(panel,values,item,reading) {
    const source=`${item.device}|${item.capability}`;
    const cap=reading??values.get(source);
    if(DevicePages.isEnergyValueFormat(item.valueFormat))
      return DisplayModel.value({type:'value',valueFormat:item.valueFormat},cap,Configuration.dateTime(panel.homey));
    let value=item.text||'';
    if(item.device!=='none') {
      const missingMqttValue=MqttModel.isMqtt(source) && cap?.value==null;
      if(missingMqttValue)value='?';
      else if(cap?.value===undefined || cap.value===null)value='—';
      else if(typeof cap.value==='number') {
        value=cap.value*Numeric.scale({...cap,id:item.capability});
        if(item.rounding!==null)value=Number(value.toFixed(Number(item.rounding ?? 1)));
      }else value=DisplayModel.value({type:'value'},cap);
      if(!missingMqttValue && item.valueFormat && item.valueFormat!=='raw')value=DisplayModel.value({type:'value',valueFormat:item.valueFormat},cap,Configuration.dateTime(panel.homey));
      const unit=item.hideUnit || cap?.type==='string' || cap?.type==='enum' || item.valueFormat==='grid-power' ? '' : DisplayModel.unit(item,cap?.units);
      if(unit) {
        if(typeof value==='number' && item.rounding!==null)value=value.toFixed(Number(item.rounding ?? 1));
        value+=DisplayModel.unitSuffix(unit);
      }
    }
    return value;
}

module.exports=formatBoundItem;
