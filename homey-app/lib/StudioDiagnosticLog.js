'use strict';

const fs = require('node:fs');
const {createCipheriv,createDecipheriv,randomBytes} = require('node:crypto');
const {StringDecoder} = require('node:string_decoder');
const MAX_EVENTS = 600;
const SUMMARY_EVENTS = 25;
const MAX_FILE_BYTES = 512 * 1024;
// A full segment can hold the 600 report records even with a restart separator.
const MAX_LINE_BYTES = Math.floor(MAX_FILE_BYTES / MAX_EVENTS) - 1;
const STARTUP_TAIL_BYTES = 16 * 1024;
const boundedText=(value,length)=>String(value??'').slice(0,length).replace(/[^\x20-\x7e]/g,'?');

function emptySummary() {
  return {count:0,latest:[],sample:undefined,sampleIndex:0};
}

function addToSummary(summary,event) {
  summary.count++;
  summary.latest.push(event);
  if(summary.latest.length>SUMMARY_EVENTS)summary.latest.shift();
  if(event?.event==='process-sample'){
    summary.sample=event;
    summary.sampleIndex=summary.count;
  }
}

class StudioDiagnosticLog {
  constructor({file,key,loadLegacy,clearLegacy}) {
    Object.assign(this,{file,key,loadLegacy,clearLegacy});
    this.previous = file + '.1';
  }

  sizeOf(file) {
    return fs.statSync(file,{throwIfNoEntry:false})?.size || 0;
  }

  encode(line) {
    if(!this.key) return line + '\n';
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',this.key(),iv);
    const encrypted=Buffer.concat([cipher.update(line,'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64') + '\n';
  }

  decode(line) {
    if(!this.key) return JSON.parse(line);
    const data=Buffer.from(line,'base64');
    const cipher=createDecipheriv('aes-256-gcm',this.key(),data.subarray(0,12));
    cipher.setAuthTag(data.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8'));
  }

  boundedRecord(event) {
    let json=JSON.stringify(event);
    const line=this.encode(json);
    if(Buffer.byteLength(line)<=MAX_LINE_BYTES)return {line,json};
    json=JSON.stringify({
      at:boundedText(event.at,32),
      run:boundedText(event.run,40),
      event:boundedText(event.event,64),
      operation:boundedText(event.operation,96),
      runActive:event.runActive===false?false:undefined,
      truncated:true,
    });
    return {line:this.encode(json),json};
  }

  initialize() {
    if(this.initialized)return;
    this.bytes=this.sizeOf(this.file);
    // Leave an incomplete record from a hard stop on its own line.
    this.needsSeparator=this.bytes>0;
    const legacy=this.loadLegacy?.();
    if(Array.isArray(legacy?.events) && legacy.events.length){
      // An existing file may be from a migration that committed before legacy cleanup.
      if(!this.bytes && !this.sizeOf(this.previous)){
        const events=legacy.events.slice(-MAX_EVENTS);
        const last=events.at(-1);
        if(last.run===legacy.run?.id && legacy.run?.active===false)events[events.length-1]={...last,runActive:false};
        const tmp=this.file+'.tmp';
        fs.writeFileSync(tmp,events.map(event=>this.boundedRecord(event).line).join(''),{mode:0o600});
        fs.renameSync(tmp,this.file);
        this.bytes=this.sizeOf(this.file);
        this.needsSeparator=false;
      }
      this.clearLegacy?.();
    }
    this.initialized=true;
  }

  append(event) {
    this.initialize();
    const {line,json}=this.boundedRecord(event);
    const bytes=Buffer.byteLength(line);
    try {
      if(this.bytes && this.bytes+bytes+Number(this.needsSeparator)>MAX_FILE_BYTES){
        fs.renameSync(this.file,this.previous);
        this.bytes=0;
        this.needsSeparator=false;
        if(this.summaries)this.summaries={previous:this.summaries.current,current:emptySummary()};
      }
      fs.appendFileSync(this.file,(this.needsSeparator?'\n':'')+line,{mode:0o600});
      this.bytes+=bytes+Number(!!this.needsSeparator);
      this.needsSeparator=false;
      if(this.summaries&&json!==undefined)addToSummary(this.summaries.current,JSON.parse(json));
    } catch(error) {
      this.summaries=null;
      this.needsSeparator=true;
      this.bytes=this.sizeOf(this.file);
      throw error;
    }
  }

  last() {
    this.initialize();
    for(const file of [this.file,this.previous]){
      const size=this.sizeOf(file);
      if(!size)continue;
      const offset=Math.max(0,size-STARTUP_TAIL_BYTES);
      const tail=Buffer.alloc(size-offset);
      const fd=fs.openSync(file,'r');
      let bytes;
      try { bytes=fs.readSync(fd,tail,0,tail.length,offset); }
      finally { fs.closeSync(fd); }
      const lines=tail.toString('utf8',0,bytes).split('\n');
      if(offset)lines.shift();
      for(let index=lines.length-1;index>=0;index--){
        if(!lines[index])continue;
        try { return this.decode(lines[index]); }
        catch { /* Skip an incomplete record left by a hard stop. */ }
      }
    }
  }

  readEvents(file,accept) {
    const size=this.sizeOf(file);
    if(!size)return;
    const buffer=Buffer.allocUnsafe(Math.min(size,STARTUP_TAIL_BYTES));
    const decoder=new StringDecoder('utf8');
    let tail='';
    const acceptLine=line=>{
      if(!line)return;
      let event;
      try { event=this.decode(line); }
      catch { return; } // Skip incomplete records left by a hard stop.
      accept(event);
    };
    const fd=fs.openSync(file,'r');
    try {
      for(let offset=0;offset<size;){
        const bytes=fs.readSync(fd,buffer,0,Math.min(buffer.length,size-offset),offset);
        if(!bytes)break;
        offset+=bytes;
        const lines=(tail+decoder.write(buffer.subarray(0,bytes))).split('\n');
        tail=lines.pop();
        for(const line of lines)acceptLine(line);
      }
      acceptLine(tail+decoder.end());
    } finally {
      fs.closeSync(fd);
    }
  }

  read() {
    this.initialize();
    const events=[];
    for(const file of [this.previous,this.file])this.readEvents(file,event=>events.push(event));
    return events.slice(-MAX_EVENTS);
  }

  summary() {
    this.initialize();
    if(!this.summaries){
      const previous=emptySummary(),current=emptySummary();
      this.readEvents(this.previous,event=>addToSummary(previous,event));
      this.readEvents(this.file,event=>addToSummary(current,event));
      this.summaries={previous,current};
    }
    const {previous,current}=this.summaries;
    const count=previous.count+current.count;
    const sampleIndex=current.sampleIndex?previous.count+current.sampleIndex:previous.sampleIndex;
    const sample=sampleIndex&&count-sampleIndex<MAX_EVENTS?current.sample??previous.sample:undefined;
    return structuredClone({
      count:Math.min(count,MAX_EVENTS),
      sample,
      latest:[...previous.latest,...current.latest].slice(-SUMMARY_EVENTS).reverse(),
    });
  }

  clear() {
    this.initialize();
    this.summaries=null;
    fs.rmSync(this.previous,{force:true});
    fs.rmSync(this.file,{force:true});
    this.bytes=0;
    this.needsSeparator=false;
  }
}
module.exports=StudioDiagnosticLog;
