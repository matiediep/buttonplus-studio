'use strict';

const tools = require('./mcp-tools.cjs');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {randomBytes, timingSafeEqual} = require('node:crypto');

async function startLocalMcp(directory, designs) {
  const token = randomBytes(32).toString('hex');
  const endpoint = path.join(directory,'mcp-endpoint.json');
  const secret = Buffer.from('Bearer '+token);
  const server = http.createServer({requestTimeout:10000,headersTimeout:5000},async (request,response)=>{
    const auth = Buffer.from(request.headers.authorization||'');
    if (request.method!=='POST' || request.url!=='/call' || request.headers.origin ||
        request.headers.host!=='127.0.0.1:'+server.address().port ||
        auth.length!==secret.length || !timingSafeEqual(auth,secret)) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader('Content-Type','application/json');
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of request) {
        length+=chunk.length;
        if (length>65536) throw new Error('Studio MCP request is too large.');
        chunks.push(chunk);
      }
      const {name,args,acceptPng} = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(name==='preview_panel'&&acceptPng!==true)
        throw Error('Update the Studio extension via Claude Desktop → Connect and restart the chat client to display PNG previews.');
      response.end(JSON.stringify({value:name==='tools/list'?tools:await designs.call(name,args)}));
    } catch (error) {
      response.end(JSON.stringify({error:error.message}));
    }
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  try {
    const temp = endpoint+'.tmp';
    fs.writeFileSync(temp,JSON.stringify({port:server.address().port,token}),{mode:0o600});
    fs.chmodSync(temp,0o600);
    fs.renameSync(temp,endpoint);
  } catch (error) {
    server.close();
    throw error;
  }
  return {
    endpoint,
    close() {
      server.close();
      server.closeAllConnections();
      fs.rmSync(endpoint,{force:true});
    },
  };
}

module.exports = {startLocalMcp};
