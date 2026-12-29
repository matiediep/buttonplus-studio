'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

/** One explicit grant for the authenticated loopback endpoint of this Desktop user. */
class McpAccess {
  /** Missing permission needs a decision. A damaged or revoked permission stays blocked. */
  constructor(directory,ask){
    this.file=path.join(directory,'mcp-access.json');
    this.ask=ask;
    try{
      const data=JSON.parse(fs.readFileSync(this.file,'utf8'));
      this.allowed=data.version===1&&data.allowed===true;
    }catch(error){
      this.allowed=error.code==='ENOENT'?undefined:false;
    }
  }

  /** Commit the decision before enabling access. Store no credentials or panel data. */
  persist(allowed){
    const temp=this.file+'.'+randomUUID();
    try{
      fs.writeFileSync(temp,JSON.stringify({version:1,allowed}),{mode:0o600,flag:'wx'});
      fs.renameSync(temp,this.file);
      this.allowed=allowed;
    }finally{fs.rmSync(temp,{force:true});}
  }

  /** Existing installations ask on first use. Only the local UI can retry a declined grant. */
  async authorize(fromStudio=false){
    if(this.allowed===true)return true;
    if(this.allowed===false&&!fromStudio)return false;
    if(!this.pending){
      this.pending=this.ask().then(answer=>{
        this.persist(answer===true);
        return this.allowed;
      }).finally(()=>{this.pending=undefined;});
    }
    return this.pending;
  }

  /** Block subsequent requests until the user explicitly pairs again. */
  revoke(){
    if(this.pending)throw Error('Finish the current authorization first.');
    this.persist(false);
  }
}
module.exports={McpAccess};
