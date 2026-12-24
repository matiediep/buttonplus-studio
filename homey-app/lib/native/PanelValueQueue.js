'use strict';

const {randomBytes}=require('node:crypto');
const {performance}=require('node:perf_hooks');

const MIN_BATCH_BUILD=223;
const MAX_FIELDS=100;
const MAX_BYTES=4096;
const HEADER_BYTES=13;
const QUIET_MS=5;
const MAX_WAIT_MS=100;
const INITIAL_WAIT_MS=1000;

function supportsValueBatches(firmware) {
  const version=/^0\.3\.(\d+)$/.exec(firmware||'');
  return !!version&&Number(version[1])>=MIN_BATCH_BUILD;
}

class PanelValueQueue {
  constructor(send) {
    this.send=send;
    this.panels=new Map();
    this.rejected=new Map();
  }

  // Suppress only an unchanged field refused for this exact design.
  add(panel,token,revision,id,bytes,initial=false) {
    const key=panel+':'+id;
    const rejected=this.rejected.get(key);
    if(rejected){
      if(rejected.token===token&&rejected.revision===revision&&rejected.until>performance.now()&&rejected.bytes.equals(bytes))
        return Promise.resolve(false);
      this.rejected.delete(key);
    }
    let queue=this.panels.get(panel);
    if(!queue) {
      queue={entries:new Map(),bytes:HEADER_BYTES};
      this.panels.set(panel,queue);
    }
    if(queue.token!==token||queue.revision!==revision) {
      for(const entry of queue.entries.values())entry.resolve(false);
      queue.entries.clear();
      queue.bytes=HEADER_BYTES;
      queue.token=token;
      queue.revision=revision;
    }
    const now=performance.now();
    if(!queue.entries.size) {
      queue.first=now;
      queue.initial=initial;
    }
    queue.last=now;
    const previous=queue.entries.get(id);
    if(previous) {
      previous.resolve(false);
      queue.bytes-=previous.bytes.length;
    }
    const promise=new Promise((resolve,reject)=>queue.entries.set(id,{bytes,resolve,reject,id}));
    queue.bytes+=bytes.length;
    this.schedule(panel,queue);
    return promise;
  }

  schedule(panel,queue) {
    clearTimeout(queue.timer);
    if(queue.sending)return;
    if(!queue.entries.size) {
      this.panels.delete(panel);
      return;
    }
    const deadline=queue.initial?queue.first+INITIAL_WAIT_MS:
      Math.min(queue.last+QUIET_MS,queue.first+MAX_WAIT_MS);
    const wait=deadline-performance.now();
    if(wait<=0||queue.entries.size>=MAX_FIELDS||queue.bytes>=MAX_BYTES) {
      void this.flush(panel,queue);
    } else queue.timer=setTimeout(()=>this.schedule(panel,queue),Math.ceil(wait));
  }

  prioritize(panel) {
    const queue=this.panels.get(panel);
    if(!queue?.initial)return;
    queue.initial=false;
    this.schedule(panel,queue);
  }

  // Retry only atomic value rejections, with a new receipt ID for each subset.
  async deliver(panel,token,revision,entries,budget) {
    const header=Buffer.concat([Buffer.from(token,'hex'),randomBytes(8),Buffer.of(entries.length)]);
    try {
      const sent=await this.send(panel,revision,Buffer.concat([header,...entries.map(({bytes})=>bytes)]));
      for(const entry of entries)entry.resolve(sent!==false);
    } catch(error) {
      if(error.status!==422)throw error;
      if(entries.length===1){
        const {id,bytes,reject}=entries[0];
        if(this.rejected.size>=MAX_FIELDS)this.rejected.delete(this.rejected.keys().next().value);
        this.rejected.set(panel+':'+id,{token,revision,bytes,until:performance.now()+120000});
        reject(new Error('HTTP 422: paneelwaarde '+id+' geweigerd ('+bytes[bytes[0]?1:3]+' bytes).'));
        return;
      }
      if(budget.remaining<=0){
        for(const entry of entries)entry.reject(error);
        return;
      }
      budget.remaining--;
      const mid=entries.length>>1;
      await this.deliver(panel,token,revision,entries.slice(0,mid),budget);
      await this.deliver(panel,token,revision,entries.slice(mid),budget);
    }
  }

  // Settle each field independently while serializing batches for a panel.
  async flush(panel,queue) {
    const {token,revision}=queue;
    const entries=[];
    let length=HEADER_BYTES;
    for(const [id,entry]of queue.entries) {
      if(entries.length>=MAX_FIELDS||length+entry.bytes.length>MAX_BYTES)break;
      length+=entry.bytes.length;
      entries.push(entry);
      queue.entries.delete(id);
    }
    queue.bytes-=length-HEADER_BYTES;
    queue.initial=false;
    queue.sending=true;
    try {
      await this.deliver(panel,token,revision,entries,{remaining:12});
    } catch(error) {
      for(const entry of entries)entry.reject(error);
    } finally {
      queue.sending=false;
      this.schedule(panel,queue);
    }
  }
}

module.exports={PanelValueQueue,supportsValueBatches};
