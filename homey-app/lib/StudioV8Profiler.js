'use strict';

const {Session} = require('node:inspector/promises');
const {getHeapStatistics,getHeapSpaceStatistics,getHeapCodeStatistics}=require('node:v8');
const {timingSafeEqual} = require('node:crypto');
const {setTimeout:sleep} = require('node:timers/promises');
const path = require('node:path');

function source({url, lineNumber}) {
  const local=String(url||'').replace(/^file:\/\//,'');
  const modules=local.lastIndexOf('/node_modules/');
  if(modules!==-1) return local.slice(modules+1)+':'+(lineNumber+1);
  if(local.startsWith('node:'))return local+':'+(lineNumber+1);
  return local?path.relative(path.join(__dirname,'..'),local).replace(/^(?:\.\.\/)+/,'')+':'+(lineNumber+1):'';
}

function group(frame) {
  const file=source(frame);
  if(file.startsWith('node_modules/')){
    const parts=file.split('/');
    return parts[1].startsWith('@')?parts.slice(1,3).join('/'):parts[1];
  }
  if(file.startsWith('node:'))return 'Node.js';
  if(file)return 'Studio';
  return frame.functionName==='(garbage collector)'?'Garbage collection':'V8 / native';
}

function aggregate(map, key, amount) { map.set(key,(map.get(key)||0)+amount); }
function top(map, count=20) {
  return [...map].sort((left,right)=>right[1]-left[1]).slice(0,count)
    .map(([name,value])=>({name,value:Math.round(value)}));
}
function label(frame) { return [frame.functionName||'(anonymous)',source(frame)].filter(Boolean).join(' '); }

class StudioV8Profiler {
  constructor(token) {
    this.token=Buffer.from(token);
    this.session=new Session();
    this.session.connect();
    this.expiry=setTimeout(()=>this.close(),120000);
    this.expiry.unref();
  }

  async startHeap() {
    await this.session.post('HeapProfiler.startSampling',{samplingInterval:16384});
    this.heapRunning=true;
  }

  memory() {
    const {used_heap_size, total_heap_size, total_physical_size, external_memory, malloced_memory}=getHeapStatistics();
    return {used_heap_size,total_heap_size,total_physical_size,external_memory,malloced_memory,
      spaces:getHeapSpaceStatistics(),code:getHeapCodeStatistics()};
  }

  async run(action, token) {
    const supplied=Buffer.from(typeof token==='string'&&token.length<=128?token:'');
    if(supplied.length!==this.token?.length||!timingSafeEqual(supplied,this.token))
      throw Object.assign(new Error('Profiling unavailable.'),{statusCode:403});
    if(action==='profile-result'){
      const result=this.cpuResult||{status:'idle'};
      if(result.status==='complete'||result.status==='failed')this.close();
      return result;
    }
    if(this.busy||this.cpuResult)throw new Error('A Studio profile is already running.');
    this.busy=true;
    try {
      if(action==='profile-memory') return this.memory();
      if(action==='profile-collect'){
        await this.session.post('HeapProfiler.collectGarbage');
        return this.memory();
      }
      if(action==='profile-heap-start'&&!this.heapRunning){
        await this.startHeap();
        return {status:'running'};
      }
      if(action==='profile-heap'&&this.heapRunning){
        const {profile}=await this.session.post('HeapProfiler.stopSampling');
        this.heapRunning=false;
        const totals=new Map(),frames=new Map();
        const stack=[profile.head];
        while(stack.length){
          const node=stack.pop();
          if(node.selfSize){
            aggregate(totals,group(node.callFrame),node.selfSize);
            aggregate(frames,label(node.callFrame),node.selfSize);
          }
          stack.push(...node.children);
        }
        return {unit:'estimated retained bytes',groups:top(totals),functions:top(frames)};
      }
      if(action!=='profile-cpu'||this.heapRunning)throw new Error('Retrieve the startup heap profile before profiling CPU.');
      this.cpuResult={status:'running'};
      this.collectCpu().then(
        profile=>{this.cpuResult={status:'complete',profile};},
        error=>{this.cpuResult={status:'failed',error:error.message};},
      );
      return this.cpuResult;
    } finally { this.busy=false; }
  }

  async collectCpu() {
    await this.session.post('Profiler.enable');
    try {
      await this.session.post('Profiler.start');
      const cpu=process.cpuUsage(), start=process.hrtime.bigint();
      await sleep(35000);
      const elapsedMs=Number(process.hrtime.bigint()-start)/1e6;
      const usage=process.cpuUsage(cpu);
      const {profile}=await this.session.post('Profiler.stop');
      const byId=new Map(profile.nodes.map(n=>[n.id,n.callFrame]));
      const parents=new Map();
      for(const node of profile.nodes)for(const child of node.children||[])parents.set(child,node.id);
      const totals=new Map(),frames=new Map(),studio=new Map();
      let idle=0;
      profile.samples.forEach((id,index)=>{
        const frame=byId.get(id);
        if(!frame)return;
        const time=profile.timeDeltas[index];
        if(frame.functionName==='(idle)'){idle+=time;return;}
        aggregate(totals,group(frame),time);
        aggregate(frames,label(frame),time);
        for(let caller=id;caller!==undefined;caller=parents.get(caller)){
          const candidate=byId.get(caller);
          if(candidate&&group(candidate)==='Studio'){
            aggregate(studio,label(candidate),time);
            break;
          }
        }
      });
      return {unit:'sampled microseconds',elapsedMs,cpuPercent:(usage.user+usage.system)/elapsedMs/10,
        usage,idle,groups:top(totals),functions:top(frames),studioCallers:top(studio)};
    } finally {
      if(this.token)await this.session.post('Profiler.disable');
    }
  }

  close() {
    clearTimeout(this.expiry);
    this.session.disconnect();
    this.token=null;
    this.cpuResult=null;
  }
}
module.exports=StudioV8Profiler;
