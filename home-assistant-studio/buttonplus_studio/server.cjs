'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {timingSafeEqual} = require('node:crypto');
const {Runtime} = require('./studio/src/runtime.cjs');
const {discoverHomeAssistant} = require('./studio/src/discovery.cjs');
const Model = require('./studio/vendor/studio/settings/mqtt-model.js');
const {attach} = require('./home-assistant.cjs');
const {version} = require('./studio/package.json');

const assets = path.join(__dirname,'studio/vendor/studio/settings');
const port = Number(process.env.BUTTONPLUS_WEB_PORT || 8099);
const ingress = Boolean(process.env.SUPERVISOR_TOKEN);
const password = process.env.BUTTONPLUS_WEB_PASSWORD;
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg',
  '.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.json':'application/json'};
const desktopRoutes = /^\/desktop\/(version|firmware\/bundled(?:\/file)?|information|info|networks|discover(?:\/[a-z0-9-]+)?|inspect|sleep|pair|panels|configuration\/read|backup\/export)$/i;

function allowed(request) {
  if (ingress) return ['172.30.32.2','::ffff:172.30.32.2'].includes(request.socket.remoteAddress);
  const given=Buffer.from(request.headers.authorization||'');
  const expected=Buffer.from('Basic '+Buffer.from('studio:'+password).toString('base64'));
  return given.length===expected.length && timingSafeEqual(given,expected);
}
function respond(response, code, value) {
  response.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});
  response.end(JSON.stringify(value));
}
async function body(request) {
  const limit=16*1024*1024;
  let size=0;
  const parts=[];
  for await(const chunk of request) {
    size+=chunk.length;
    if(size>limit) throw Object.assign(new Error('Studio request exceeds 16 MiB.'),{statusCode:413});
    parts.push(chunk);
  }
  return size?JSON.parse(Buffer.concat(parts).toString('utf8')):{};
}

async function start() {
  if(!ingress && (!password || password.length<12)) throw new Error('Set a Studio web password (12 characters or more).');
  const runtime=new Runtime(process.env.BUTTONPLUS_DATA || '/data');
  const ha=attach(runtime,Model);
  await runtime.start();
  const handle=async(request,response)=>{
    response.setHeader('Cache-Control','no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    if (!allowed(request)) {
      if (!ingress) response.setHeader('WWW-Authenticate','Basic realm="Button+ Studio"');
      return respond(response,ingress?403:401,{error:'Studio sign-in required.'});
    }
    const route=new URL(request.url,'http://studio.invalid').pathname;
    if (route==='/api') {
      if (request.method!=='POST'||request.headers['x-studio-request']!=='1'||
          request.headers['content-type']!=='application/json') return respond(response,403,{error:'Invalid Studio request.'});
      const {method,route:command,body:input}=await body(request);
      if (!['GET','POST'].includes(method)||typeof command!=='string'||command.length>256||
          !/^\/[a-zA-Z0-9_/%.-]+$/.test(command)) return respond(response,400,{error:'Invalid Studio command.'});
      if (method==='GET'&&command==='/desktop/version') return respond(response,200,version);
      if (method==='GET'&&command==='/ha/status') return respond(response,200,await ha.status());
      if (method==='GET'&&command==='/ha/entities') return respond(response,200,await ha.catalogue());
      if (method==='POST'&&command==='/ha/connect') return respond(response,200,await ha.connect(input?.url,input?.token));
      if (method==='POST'&&command==='/ha/discover'&&!ha.managed)
        return respond(response,200,await discoverHomeAssistant(['http://host.docker.internal:8123']));
      if(!command.startsWith('/studio/')&&command!=='/studio'&&!desktopRoutes.test(command))
        return respond(response,404,{error:'This function is unavailable in the web edition.'});
      const result=await runtime.dispatch(method,command,input??{});
      return respond(response,200,result instanceof Uint8Array ? Array.from(result) : result ?? null);
    }

    if(request.method!=='GET') return respond(response,405,{error:'Method not allowed.'});
    const file=path.resolve(assets,'.'+(route==='/'?'/index.html':decodeURIComponent(route)));
    const type=mime[path.extname(file)];
    if(!file.startsWith(assets+path.sep)||!type||!fs.statSync(file,{throwIfNoEntry:false})?.isFile())
      return respond(response,404,{error:'Page not found.'});
    response.writeHead(200,{'Content-Type':type});
    fs.createReadStream(file).on('error',()=>response.destroy()).pipe(response);
  };
  const server=http.createServer((request,response)=>handle(request,response).catch(error=>{
    if(!response.headersSent)respond(response,error.statusCode>=400&&error.statusCode<500?error.statusCode:400,{error:error.message});
  }));
  server.listen(port,'0.0.0.0',()=>console.log('Button+ Studio for Home Assistant '+version+' listening on '+port));
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{
    ha.close();
    server.close(()=>runtime.close().finally(()=>process.exit()));
  });
}

start().catch(error=>{console.error(error.message);process.exitCode=1;});
