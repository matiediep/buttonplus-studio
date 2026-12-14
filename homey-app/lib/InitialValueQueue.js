'use strict';
const {setTimeout:pause}=require('node:timers/promises');

const MIN_GROUP_SIZE=6;
const MAX_GROUPS=10;
const GROUP_PAUSE_MS=250;
const controllers=new WeakMap();

function initialGroupSize(phases,maxGroups=MAX_GROUPS) {
  const active=phases.filter(size=>size>0);
  const items=active.reduce((total,size)=>total+size,0);
  // Rounding up in each phase can add at most one group per phase boundary.
  return Math.max(MIN_GROUP_SIZE,Math.ceil(items/(maxGroups-Math.max(0,active.length-1))));
}

class InitialValueQueue {
  constructor() {
    this.visible=[];
    this.background=[];
    this.running=false;
  }

  run(items,work,{visible=false,current=()=>true,size=initialGroupSize([items.length])}={}) {
    if(!items.length||!current())return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const queue=visible?this.visible:this.background;
      queue.push({items,work,current,resolve,reject,offset:0,size,queue});
      if(!this.running){
        this.running=true;
        queueMicrotask(()=>void this.drain());
      }
    });
  }

  async drain() {
    while(this.visible.length||this.background.length){
      const job=this.visible.shift()||this.background.shift();
      if(!job.current()){
        job.resolve();
        continue;
      }
      try {
        await job.work(job.items.slice(job.offset,job.offset+job.size));
        job.offset+=job.size;
        if(job.offset<job.items.length&&job.current())job.queue.push(job);
        else job.resolve();
      } catch(error) {
        job.reject(error);
      }
      // Promise continuations can enqueue the next visible step during this pause.
      await pause(GROUP_PAUSE_MS);
    }
    this.running=false;
  }
}

function initialValuesFor(controller) {
  let queue=controllers.get(controller);
  if(!queue){
    queue=new InitialValueQueue();
    controllers.set(controller,queue);
  }
  return queue;
}

module.exports={initialValuesFor,initialGroupSize};
