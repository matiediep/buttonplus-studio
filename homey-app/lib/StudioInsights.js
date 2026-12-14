'use strict';

const MINUTE=60000;
const MIB=1024*1024;
const SERIES={
  'studio-heap-used':{title:'Studio JavaScript heap',value:sample=>sample.heapUsed},
  'studio-external-memory':{title:'Studio external memory',value:sample=>sample.external},
  'studio-resident-memory':{title:'Studio resident memory',value:sample=>sample.rss},
};

class StudioInsights {
  constructor(manager,onError,now=Date.now) {
    Object.assign(this,{manager,onError,now});
    this.logs=new Map();
  }

  sample(sample) {
    const now=this.now();
    if(this.pending||now<(this.nextSample||0))return;
    this.nextSample=now+MINUTE;
    this.pending=this.write(sample).catch(this.onError).finally(()=>{this.pending=null;});
  }

  async write(sample) {
    for(const [id,{title,value}] of Object.entries(SERIES)){
      const bytes=value(sample);
      if(!Number.isFinite(bytes))continue;
      let log=this.logs.get(id);
      if(!log){
        log=await this.manager.getLog(id).catch(()=>null);
        log??=await this.manager.createLog(id,{title,type:'number',units:'MiB',decimals:2});
        this.logs.set(id,log);
      }
      try { await log.createEntry(bytes/MIB); }
      catch(error){this.logs.delete(id);throw error;}
    }
  }
}
module.exports=StudioInsights;
