'use strict';

const {createHash}=require('node:crypto');

const settingsKey='studioIncidentDelivery';
// Even when names and notes reach their wire limits, these batches fit in one frame.
const deltaBatchSize=16;

class StudioIncidentDelivery {
  constructor(settings) {
    this.settings=settings;
    this.checkpoints=settings.get(settingsKey)||{};
  }

  /** A baseline becomes active once the panel acknowledges the first snapshot. */
  hasBaseline(id,baseline) {
    const checkpoint=this.checkpoints[id];
    return checkpoint?.baseline===baseline&&!checkpoint.pendingInitial;
  }

  /** Saves the automatic incident IDs that may already be on the panel. */
  save(id,baseline,rows,pendingInitial=false) {
    const checkpoints={...this.checkpoints,[id]:{baseline,rows,...(pendingInitial?{pendingInitial}:{})}};
    this.settings.set(settingsKey,checkpoints);
    this.checkpoints=checkpoints;
  }

  /** Reconciles only Homey device rows, including after an interrupted first snapshot. */
  async send(id,baseline,categories,change,deliver) {
    const checkpoint=this.checkpoints[id];
    const previous=checkpoint?.baseline===baseline?checkpoint.rows:null;
    const initial=!previous||checkpoint.pendingInitial===true;
    const snapshot=change.syncComplete===true;
    if(initial&&!snapshot)return 0;

    const rows=snapshot?{}:{...previous};
    const updates=[];
    const removals=[];
    for(const row of change.observations){
      if(!categories.has(row.category))continue;
      const key=JSON.stringify([row.category,row.subject]);
      if(row.status==='active'){
        const fields=[row.name,row.detail,row.area,row.icon,Boolean(row.urgent),row.startedAt];
        if(row.stableSubject)fields.push(row.stableSubject);
        rows[key]=createHash('sha256').update(JSON.stringify(fields)).digest('base64url');
        if(initial||previous?.[key]!==rows[key])updates.push(row);
      }else if(row.status==='healthy'){
        delete rows[key];
        if(!snapshot&&Object.hasOwn(previous,key))removals.push(row);
      }else if(previous&&Object.hasOwn(previous,key)){
        rows[key]=previous[key];
      }
    }
    if(previous&&snapshot)for(const key of Object.keys(previous)){
      if(Object.hasOwn(rows,key))continue;
      const [category,subject]=JSON.parse(key);
      removals.push({category,subject,status:'healthy'});
    }

    let count=0;
    if(initial){
      // A category may already contain manual Flow rows. Remove only known automatic IDs.
      const pending={...previous};
      for(const row of updates)pending[JSON.stringify([row.category,row.subject])]=null;
      this.save(id,baseline,pending,true);
      for(let offset=0;offset<removals.length;offset+=deltaBatchSize){
        const sent=await deliver({observations:removals.slice(offset,offset+deltaBatchSize)});
        if(!sent)return 0;
        count+=sent;
      }
      const sent=await deliver({observations:updates,syncComplete:true});
      if(!sent)return 0;
      count+=sent;
    }else{
      const observations=[...removals,...updates];
      if(!observations.length)return 0;
      // Remember unconfirmed rows so an interrupted send can be reconciled in either direction.
      const pending={...previous};
      for(const row of observations)pending[JSON.stringify([row.category,row.subject])]=null;
      this.save(id,baseline,pending);
      for(let offset=0;offset<observations.length;offset+=deltaBatchSize){
        const sent=await deliver({observations:observations.slice(offset,offset+deltaBatchSize)});
        if(!sent)return count;
        count+=sent;
      }
    }
    if(count)this.save(id,baseline,rows);
    return count;
  }
}

module.exports=StudioIncidentDelivery;
