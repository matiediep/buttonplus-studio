'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {connectChatGpt}=require('../src/chatgpt-plugin.cjs');

/** Model the public CLI responses without touching real user profiles. */
async function fixture(t,server){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'studio plugin '));
  t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const spec={command:'/Applications/Button+ Studio Desktop',args:['script','endpoint'],env:{ELECTRON_RUN_AS_NODE:'1'}};
  const calls=[],marketplaces=[],installed=[];
  const root=path.join(directory,'chatgpt-plugin');
  const plugin=path.join(root,'plugins','buttonplus-studio');
  /** Record commands and fail on unplanned calls. */
  async function run(args){
    calls.push(args);
    switch(args.slice(0,2).join(' ')){
      case 'mcp get':
        if(!server)throw Object.assign(Error(),{code:1,stderr:"No MCP server named 'buttonplus-studio' found"});
        return JSON.stringify({enabled:true,transport:{type:'stdio',...spec,...server}});
      case 'plugin marketplace':
        if(args[2]==='add')marketplaces.push({name:'buttonplus-local',root:args[3]});
        return JSON.stringify({marketplaces});
      case 'plugin add':installed.push({pluginId:args[2],enabled:true});return '{}';
      case 'plugin list':return JSON.stringify({installed});
      default:throw Error('Unexpected command');
    }
  }
  return {connect:()=>connectChatGpt(directory,spec,run),plugin,root,spec,calls,marketplaces};
}

test('ChatGPT installs a token-free local plugin once, preserving spaces and user files',async t=>{
  const {connect,plugin,root,spec,calls}=await fixture(t);
  assert.ok((await connect()).connected);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(plugin,'.mcp.json'))),{mcpServers:{'buttonplus-studio':spec}});
  assert.deepEqual(calls[2],['plugin','marketplace','add',root]);
  assert.ok((await connect()).connected);
  assert.equal(calls.filter(args=>args[1]==='add').length,1);
  await fs.writeFile(path.join(plugin,'unrelated'),'keep');
  await assert.rejects(connect(),/Unexpected file/);
  assert.equal(await fs.readFile(path.join(plugin,'unrelated'),'utf8'),'keep');
});

test('ChatGPT reuses matching local tools and preserves conflicting registrations',async t=>{
  const {connect,plugin,marketplaces}=await fixture(t,{});
  await connect();
  await assert.rejects(fs.access(path.join(plugin,'.mcp.json')),{code:'ENOENT'});
  assert.match(await fs.readFile(path.join(plugin,'skills','buttonplus-studio','SKILL.md'),'utf8'),/set_page_camera/);
  marketplaces[0].root='other';
  await assert.rejects(connect(),/Conflicting marketplace/);
  const conflict=await fixture(t,{command:'different'});
  await assert.rejects(conflict.connect(),/Conflicting Button/);
  assert.equal(conflict.calls.length,1);
});
