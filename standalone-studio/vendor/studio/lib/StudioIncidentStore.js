'use strict';

const {randomUUID} = require('node:crypto');
const Incidents = require('./StudioIncidents');

class StudioIncidentStore {
  constructor({read,write,clock = Date.now,makeGeneration = randomUUID}) {
    this.read=read;
    this.write=write;
    this.clock=clock;
    this.makeGeneration=makeGeneration;
    this.revision=0;
  }

  update(mutate) {
    const current=this.read() || {};
    const updated={...current};
    const result=mutate(updated,this.clock());
    const keys=Object.keys(updated);
    if(keys.length!==Object.keys(current).length ||
      keys.some(key=>current[key]!==updated[key]&&JSON.stringify(current[key])!==JSON.stringify(updated[key]))){
      this.write(updated);
      this.revision++;
    }
    return result;
  }

  collect(snapshot,state) {
    this.update((records,now)=>Incidents.reconcile(records,snapshot,state,now,this.makeGeneration));
  }

  tick(state) {
    this.update((records,now)=>Incidents.expire(records,state,now));
  }

  dismiss(key,generation) {
    return this.update((records,now)=>Incidents.dismiss(records,key,generation,now));
  }

  forPage(page,urgent=false) {
    return Incidents.active(this.read() || {},page?.incidentCategories || [],urgent);
  }
}

module.exports=StudioIncidentStore;
