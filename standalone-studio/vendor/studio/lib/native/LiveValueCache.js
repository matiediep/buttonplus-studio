'use strict';

class LiveValueCache {
  constructor({load,save,onError}) {
    Object.assign(this,{load,save,onError});
  }

  records() { return this.data ??= this.load() || {}; }

  get(panel,token,id) {
    const entry=this.records()[panel];
    return entry && entry.token===token ? entry.values[id] : undefined;
  }

  remember(panel,token,id,text) {
    if(!/^[a-f0-9]{8}$/.test(token||'') || !Number.isInteger(id)||id<1||id>255||
       typeof text!=='string'||!text.length||Buffer.byteLength(text)>48)return;
    const records=this.records();
    const entry=records[panel]?.token===token ? records[panel] : (records[panel]={token,values:{}});
    if(entry.values[id]===text)return;
    entry.values[id]=text;
    this.schedule();
  }

  remove(panel) {
    if(!Object.hasOwn(this.records(),panel))return;
    delete this.data[panel];
    this.schedule();
  }

  schedule() {
    this.dirty=true;
    if(this.timer)return;
    this.timer=setTimeout(()=>this.flush(),15000);
    this.timer.unref();
  }

  flush() {
    clearTimeout(this.timer);
    this.timer=null;
    if(!this.dirty)return;
    try {this.save(this.data);this.dirty=false;}
    catch(error){this.onError?.(error);}
  }
}

module.exports=LiveValueCache;
