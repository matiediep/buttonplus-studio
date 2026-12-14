'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {separate,restore,isReference}=require('../vendor/studio/lib/StudioDesignVersion');

class DesignVersions {
  constructor(directory) {
    this.directory=path.join(directory,'design-versions');
  }
  map(data,convert) {
    const mapped={...data,state:convert(data.state)};
    for(const key of ['homeySnapshot','homeyDraft','homeyRetainedDraft'])
      if(data[key]?.state)mapped[key]={...data[key],state:convert(data[key].state)};
    for(const key of ['nativeApplied','nativePrevious'])if(data[key]){
      mapped[key]=Object.fromEntries(Object.entries(data[key]).map(([id,entry])=>
        [id,entry?.state?{...entry,state:convert(entry.state)}:entry]));
    }
    return mapped;
  }
  load(data) {
    const loaded=new Map();
    return this.map(data,value=>{
      if(!isReference(value))return value;
      if(!loaded.has(value.designVersion))
        loaded.set(value.designVersion,JSON.parse(fs.readFileSync(this.file(value),'utf8')));
      return restore(structuredClone(loaded.get(value.designVersion)),value);
    });
  }
  file(reference) {return path.join(this.directory,reference.designVersion+'.json');}
  prepare(data) {
    const retained=new Set();
    fs.mkdirSync(this.directory,{recursive:true,mode:0o700});
    const encoded=this.map(data,state=>{
      if(!state?.panels)return state;
      const {design,reference}=separate(state),file=this.file(reference);
      if(!fs.existsSync(file)){
        fs.writeFileSync(file+'.tmp',JSON.stringify(design),{mode:0o600});
        fs.renameSync(file+'.tmp',file);
      }
      retained.add(path.basename(file));
      return reference;
    });
    return {encoded,retained};
  }
  collect(retained) {
    for(const name of fs.readdirSync(this.directory))
      if(/^[a-f0-9]{64}\.json$/.test(name)&&!retained.has(name))fs.unlinkSync(path.join(this.directory,name));
  }
}

module.exports=DesignVersions;
